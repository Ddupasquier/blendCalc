import {
	expect,
	test,
	signInLocalQaAccount,
	waitForAppReady,
} from "./support/browserTest";
import { finishLocalQaAuthenticatorEnrollment } from "./support/localQaAuthenticator";
import { createLocalQaCatalogReviewer } from "./support/localQaCatalogReviewer";
import { retireLocalQaCatalogFixtureHealth } from "./support/localQaCatalogFixtureRetirement";
import { randomInt } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type { Page, TestInfo } from "@playwright/test";

// This corpus owns global catalog queues and one disposable MFA persona. Run serially.
test.describe.configure({ mode: "serial" });
const root = "/profile/privileged-tools/catalog-review-work";
// Keep each audited retirement transaction below the existing 40-second SQL limit.
// Sixteen targets exceeded that limit on the preserved TEST corpus.
const retirementBatchSize = 4;
// One namespace for each scenario below that seeds the catalog fixture.
const fixtureCapacity = 5;
const pendingFixtureHealthRetirements: string[] = [];
for (let fixtureIndex = 0; fixtureIndex < fixtureCapacity; fixtureIndex += 1) {
	for (let first = 1; first <= 61; first += retirementBatchSize) {
		test.afterAll(() => {
			const scope = pendingFixtureHealthRetirements[fixtureIndex];
			if (scope)
				retireLocalQaCatalogFixtureHealth(
					scope,
					localSql,
					first,
					Math.min(first + retirementBatchSize - 1, 61),
				);
		});
	}
}
const fixtureSql =
	"begin;\n" +
	readFileSync(
		"supabase/tests/database/catalog_review_cursor_pages.test.sql",
		"utf8",
	)
		.split(
			"-- Trusted synthetic fixture construction, not an application write bypass.",
		)[1]
		.split("select ok(not has_function_privilege")[0] +
	"\ncommit;";
const localProjectId = readFileSync("supabase/config.toml", "utf8").match(
	/^project_id\s*=\s*"([a-zA-Z0-9_-]+)"$/m,
)?.[1];
if (!localProjectId) throw new Error("Local test project ID is unavailable.");

const localSql = (sql: string) =>
	execFileSync(
		"docker",
		[
			"exec",
			"-e",
			"PGOPTIONS=-c statement_timeout=40000 -c idle_in_transaction_session_timeout=40000",
			"-i",
			`supabase_db_${localProjectId}`,
			"psql",
			"-U",
			"postgres",
			"-d",
			"postgres",
			"-v",
			"ON_ERROR_STOP=1",
			"--tuples-only",
			"--no-align",
		],
		{ input: sql, stdio: ["pipe", "pipe", "pipe"], timeout: 45_000 },
	);

test("independent catalog reviewers keep ordinary Auth and MFA sessions isolated @compatibility @mobile", async ({
	page,
}, testInfo) => {
	const failedRequests: Array<{ path: string; reason: string }> = [];
	page.on("requestfailed", (request) => {
		failedRequests.push({
			path: new URL(request.url()).pathname,
			reason: request.failure()?.errorText ?? "unknown",
		});
	});
	const firstReviewer = await createLocalQaCatalogReviewer();
	try {
		await signInLocalQaAccount({
			page,
			email: firstReviewer.email,
			nextPath: "/profile",
		});
		await page.goto(root);
		await expect(page).toHaveURL(/\/auth\/mfa\/enroll\?/u);
		// This isolation case owns session continuity; use genuine keyboard
		// submission so its pointer cannot start an unrelated product hover preload.
		await finishLocalQaAuthenticatorEnrollment(page, true);
		await expect(page).toHaveURL((url) => url.pathname === root);
		// The old enrollment page is already hydrated; wait for the actual
		// verified landing before invoking application-ready interactions.
		await waitForAppReady(page);
		await expect(
			page.getByRole("region", { name: "Products needing review" }),
		).toBeVisible();
		const secondReviewer = await createLocalQaCatalogReviewer();
		await secondReviewer.cleanup();
		await page.reload();
		await waitForAppReady(page);
		await expect(page).toHaveURL((url) => url.pathname === root);
		const response = await page.request.get(
			"/api/moderation/catalog-review-pages?queue=products",
		);
		expect(response.status()).toBe(200);
	} finally {
		await firstReviewer.cleanup();
		await testInfo.attach("safe-transport-failures", {
			body: JSON.stringify(failedRequests),
			contentType: "application/json",
		});
	}
});

const withCatalogReviewFixture = async (
	page: Page,
	testInfo: TestInfo,
	scenario: (fixture: { scope: string; productId: string }) => Promise<void>,
) => {
	const base = new URL(
		String(testInfo.project.use.baseURL ?? "http://localhost:5174"),
	);
	expect(["localhost", "127.0.0.1"]).toContain(base.hostname);
	expect(base.port).toBe("5174");
	const projectIndex = [
		"desktop-chromium",
		"desktop-firefox",
		"desktop-webkit",
		"mobile-chromium",
		"mobile-webkit",
	].indexOf(testInfo.project.name);
	expect(projectIndex).toBeGreaterThanOrEqual(0);
	// Every attempt owns a new namespace, preserving prior manual QA and retries.
	let scope = "";
	for (let attempt = 0; attempt < 5; attempt += 1) {
		const candidate = String(randomInt(40000, 80000));
		const existing = Number(
			localSql(
				`select count(*) from public.shared_products where id::text like '${candidate}000-%';`,
			)
				.toString()
				.trim(),
		);
		if (existing === 0) {
			scope = candidate;
			break;
		}
	}
	expect(scope).not.toBe("");
	const productId = `${scope}000-0000-4000-8000-000000000001`;
	const scopedSql = fixtureSql
		.replaceAll("99978", scope)
		.replaceAll("QA-pagination-", `QA-pagination-${scope}-`)
		.replaceAll("9790000000000", String(9790000000000 + Number(scope) * 1000))
		.replaceAll(
			"09790000000001",
			String(9790000000001 + Number(scope) * 1000).padStart(14, "0"),
		);
	// A rollback-safe database corpus owns terminal effects; this fixture is disposable
	// TEST-only. Never reset saved QA data or write directly to Auth tables.
	const reviewer = await createLocalQaCatalogReviewer();
	let seeded = false;
	try {
		localSql(scopedSql);
		seeded = true;
		if (pendingFixtureHealthRetirements.length >= fixtureCapacity) {
			throw new Error("Catalog fixture retirement capacity exceeded.");
		}
		pendingFixtureHealthRetirements.push(scope);
		await signInLocalQaAccount({
			page,
			email: reviewer.email,
			nextPath: "/profile",
		});
		await page.goto(root);
		await expect(page).toHaveURL(/\/auth\/mfa\/enroll\?/u);
		await finishLocalQaAuthenticatorEnrollment(page);
		await expect(page).toHaveURL((url) => url.pathname === root);
		await waitForAppReady(page);
		await scenario({ scope, productId });
	} finally {
		// Only purpose-created fixture rows: reviewed state is removed by the
		// final disposable reset, not by bypassing immutable-history safeguards here.
		// Publication work is finished as withheld through the audited review RPC.
		try {
			if (seeded)
				localSql(
					`update public.shared_product_conflicts set status='resolved', resolved_at=now(), resolution_note='QA fixture retired' where id::text like '${scope}100-%' or id::text like '${scope}200-%'; update public.catalog_provider_change_reviews set status='superseded', reviewed_at=now(), review_note='QA fixture retired' where id::text like '${scope}500-%' or id::text like '${scope}b00-%'; update public.official_food_safety_alert_matches set status='superseded' where id::text like '${scope}700-%';`,
				);
		} finally {
			await reviewer.cleanup();
		}
	}
};

const findCatalogReviewProductLink = async (page: Page, productId: string) => {
	// Finishing a product advances to the next one, not directly to the inbox.
	if (new URL(page.url()).pathname !== root) {
		await page
			.getByRole("dialog", { name: "Product readiness", exact: true })
			.getByRole("button", { name: "Back to privileged tools", exact: true })
			.click();
		await expect(page).toHaveURL((url) => url.pathname === root);
	}
	const inbox = page.getByRole("region", { name: "Products needing review" });
	const path = `${root}/products/${productId}`;
	const link = inbox.getByRole("link").and(page.locator(`[href="${path}"]`));
	// Reach the fixture through the real bounded inbox, preserving other QA work.
	// A forced document navigation would cancel unrelated in-flight hover preloads.
	for (let attempt = 0; attempt < 20 && (await link.count()) === 0; attempt++) {
		const loaded = await inbox.getByRole("link").count();
		await inbox
			.getByRole("button", { name: "Load more products", exact: true })
			.click();
		await expect
			.poll(() => inbox.getByRole("link").count())
			.toBeGreaterThan(loaded);
	}
	return link;
};

const openCatalogReviewProduct = async (page: Page, productId: string) => {
	await (await findCatalogReviewProductLink(page, productId)).click();
	await expect(page).toHaveURL(
		(url) => url.pathname === `${root}/products/${productId}`,
	);
};

/** The decision count in the inbox heading. */
const readInboxDecisionCount = async (page: Page) =>
	Number(
		(
			await page
				.getByText(/individual decisions? (?:is|are) grouped by product/u)
				.textContent()
		)?.match(/(\d+) individual/u)?.[1],
	);

test("catalog inbox appends, retries and preserves focus during routed navigation @compatibility @mobile", async ({
	page,
	unexpectedBrowserErrors,
}, testInfo) => {
	await withCatalogReviewFixture(page, testInfo, async ({ productId }) => {
		const inbox = page.locator(".catalog-review-inbox");
		const links = inbox.locator(".catalog-review-inbox__product");
		await expect(links).toHaveCount(20);
		let failOnce = true;
		await page.route(
			"**/api/moderation/catalog-review-pages?**",
			async (route) => {
				if (
					failOnce &&
					new URL(route.request().url()).searchParams.get("queue") ===
						"products"
				) {
					failOnce = false;
					await route.abort("failed");
				} else await route.continue();
			},
		);
		await inbox.getByRole("button", { name: "Load more products" }).click();
		await expect(
			inbox.getByRole("button", { name: "Retry products" }),
		).toBeVisible();
		await expect(links).toHaveCount(20);
		await inbox.getByRole("button", { name: "Retry products" }).click();
		await expect(links).toHaveCount(40);
		// The deliberately aborted request may emit Chromium's exact network error.
		// Keep every other browser error fatal; never suppress application failures.
		for (const error of unexpectedBrowserErrors.splice(0)) {
			expect(error).toBe(
				"console.error: Failed to load resource: net::ERR_FAILED",
			);
		}
		// The failure injection is complete. Restore ordinary browser networking
		// before testing link preloads and navigation.
		await page.unroute("**/api/moderation/catalog-review-pages?**");
		const loadProducts = inbox.getByRole("button", {
			name: "Load more products",
		});
		await loadProducts.scrollIntoViewIfNeeded();
		await loadProducts.focus();
		const inboxScroll = page
			.locator(".privileged-tool-right-sheet__body")
			.first();
		const position = await inboxScroll.evaluate((element) =>
			Math.round(element.scrollTop),
		);
		expect(position).toBeGreaterThan(0);
		await loadProducts.press("Enter");
		await expect(links).toHaveCount(60);
		await expect(loadProducts).toBeFocused();
		await expect
			.poll(() =>
				inboxScroll.evaluate((element) => Math.round(element.scrollTop)),
			)
			.toBe(position);
		const hrefs = await links.evaluateAll((elements) =>
			elements.map((element) => element.getAttribute("href")),
		);
		expect(new Set(hrefs).size).toBe(60);
		await expect(
			inbox.getByRole("button", { name: "Return to top" }),
		).toBeVisible();
		await inbox.getByRole("button", { name: "Return to top" }).click();
		await expect
			.poll(() =>
				inboxScroll.evaluate((element) => Math.round(element.scrollTop)),
			)
			.toBe(0);
		const documentEpoch = await page.evaluate(() => performance.timeOrigin);
		await inbox.locator(`a[href="${root}/products/${productId}"]`).click();
		await waitForAppReady(page);
		const product = page.getByRole("dialog", { name: "Product readiness" });
		await expect(product).toBeVisible();
		expect(await page.evaluate(() => performance.timeOrigin)).toBe(
			documentEpoch,
		);
	});
});

test("exact-product catalog queues preserve drafts and reconcile terminal recalls @compatibility @mobile", async ({
	page,
}, testInfo) => {
	await withCatalogReviewFixture(
		page,
		testInfo,
		async ({ scope, productId }) => {
			await openCatalogReviewProduct(page, productId);
			await waitForAppReady(page);
			const product = page.getByRole("dialog", { name: "Product readiness" });
			await expect(product).toBeVisible();
			const recallFooter = product.getByLabel("Recall matches pagination", {
				exact: true,
			});
			await expect(recallFooter).toContainText(
				"20 of 61 recall matches loaded",
			);
			await product
				.getByRole("button", { name: "Load more recall matches" })
				.click();
			await expect(recallFooter).toContainText(
				"40 of 61 recall matches loaded",
			);
			await product
				.getByRole("button", { name: "Load more recall matches" })
				.click();
			await expect(recallFooter).toContainText(
				"60 of 61 recall matches loaded",
			);
			const conflictFooter = product.getByLabel("Conflicts pagination", {
				exact: true,
			});
			await expect(conflictFooter).toContainText("20 of 61 conflicts loaded");
			await expect(
				product.getByRole("button", { name: "Finish product review" }),
			).toBeDisabled();
			await product
				.getByRole("button", { name: "Load more conflicts" })
				.click();
			await expect(conflictFooter).toContainText("40 of 61 conflicts loaded");
			await product
				.getByRole("button", { name: "Load more conflicts" })
				.click();
			await expect(conflictFooter).toContainText("60 of 61 conflicts loaded");
			await product
				.getByRole("button", { name: "Load more conflicts" })
				.click();
			await expect(conflictFooter).toContainText("61 of 61 conflicts loaded");
			await expect(
				product.getByRole("button", { name: "Load more conflicts" }),
			).toHaveCount(0);
			const recalls = product.locator("form:has(input[name=matchId])");
			expect(await recalls.count()).toBe(60);
			const firstConflict = product
				.locator(".catalog-conflict-workbench__finding")
				.filter({ has: page.getByText("Decision 1 of 61", { exact: true }) });
			await firstConflict.getByRole("combobox").click();
			await page
				.getByRole("option", {
					name: "Cannot determine from current evidence",
					exact: true,
				})
				.click();
			const decisionNote =
				"QA control: the exact ingredient evidence is insufficient for a correction.";
			await firstConflict.getByRole("textbox").fill(decisionNote);
			const first = product.locator(
				`form:has(input[value="${scope}700-0000-4000-8000-000000000001"])`,
			);
			await first.getByRole("combobox").click();
			await page
				.getByRole("option", { name: "No — this is a different product" })
				.click();
			await first
				.getByRole("textbox")
				.fill("QA control: the exact package code does not match this notice.");
			await first.getByRole("button", { name: "Dismiss recall match" }).click();
			await expect(first).toHaveCount(0);
			await expect(recallFooter).toContainText(
				"60 of 60 recall matches loaded",
			);
			await expect(firstConflict.getByRole("textbox")).toHaveValue(
				decisionNote,
			);
			const providerFooter = product.getByLabel("Provider changes pagination", {
				exact: true,
			});
			await product
				.locator("summary")
				.filter({ hasText: "Provider changes" })
				.click();
			await expect(providerFooter).toBeVisible();
			await expect(providerFooter).toContainText(
				"20 of 61 provider changes loaded",
			);
			for (const count of [40, 60, 61]) {
				await product
					.getByRole("button", { name: "Load more provider changes" })
					.click();
				await expect(providerFooter).toContainText(
					`${count} of 61 provider changes loaded`,
				);
			}
			await expect(
				product.getByRole("button", { name: "Load more provider changes" }),
			).toHaveCount(0);
		},
	);
});

test("loaded catalog queues retain readable responsive controls and enlarged text @compatibility @mobile", async ({
	page,
}, testInfo) => {
	await withCatalogReviewFixture(page, testInfo, async ({ productId }) => {
		await openCatalogReviewProduct(page, productId);
		await waitForAppReady(page);
		const product = page.getByRole("dialog", { name: "Product readiness" });
		const recallFooter = product.getByLabel("Recall matches pagination", {
			exact: true,
		});
		const conflictFooter = product.getByLabel("Conflicts pagination", {
			exact: true,
		});
		await product
			.locator("summary")
			.filter({ hasText: "Provider changes" })
			.click();
		// Exercise the dense, loaded layout, not only its first server page.
		for (const queue of [
			{
				name: "recall matches",
				label: "Recall matches pagination",
				counts: [40, 60],
			},
			{
				name: "conflicts",
				label: "Conflicts pagination",
				counts: [40, 60, 61],
			},
			{
				name: "provider changes",
				label: "Provider changes pagination",
				counts: [40, 60, 61],
			},
		]) {
			const button = product.getByRole("button", {
				name: `Load more ${queue.name}`,
				exact: true,
			});
			const footer = product.getByLabel(queue.label, { exact: true });
			for (const count of queue.counts) {
				await button.click();
				await expect(footer).toContainText(
					`${count} of 61 ${queue.name} loaded`,
				);
			}
		}
		for (const width of [1024, 390]) {
			await page.setViewportSize({ width, height: 844 });
			const decisionHeading = product
				.locator(
					'form:has(input[name="reviewId"]) header.catalog-review-work__decision-heading',
				)
				.first();
			const headingRows = await decisionHeading.evaluate((element) => ({
				titleBottom: element.querySelector("strong")!.getBoundingClientRect()
					.bottom,
				copyTop: element.querySelector("span")!.getBoundingClientRect().top,
			}));
			expect(headingRows.copyTop).toBeGreaterThanOrEqual(
				headingRows.titleBottom,
			);
			await decisionHeading.screenshot({
				path: testInfo.outputPath(`provider-decision-heading-${width}.png`),
			});
			const overflow = await page.evaluate(
				() =>
					document.documentElement.scrollWidth >
					document.documentElement.clientWidth + 1,
			);
			expect(overflow).toBe(false);
			await product.screenshot({
				path: testInfo.outputPath(`catalog-queues-${width}.png`),
			});
			for (const colorScheme of ["light", "dark"] as const) {
				await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
				await recallFooter.screenshot({
					path: testInfo.outputPath(
						`recall-footer-${width}-${colorScheme}.png`,
					),
				});
			}
		}
		await page.evaluate(() => {
			document.documentElement.style.fontSize = "200%";
		});
		await conflictFooter.screenshot({
			path: testInfo.outputPath("conflict-footer-390-text200.png"),
		});
		const footerBounds = await conflictFooter.boundingBox();
		expect(footerBounds).not.toBeNull();
		expect(footerBounds!.x + footerBounds!.width).toBeLessThanOrEqual(391);
		await page.evaluate(() => {
			document.documentElement.style.fontSize = "";
		});
	});
});

test("nutrients one provider reports at one multiple form one basis decision @compatibility @mobile", async ({
	page,
}, testInfo) => {
	await withCatalogReviewFixture(page, testInfo, async ({ scope }) => {
		// Product 2 holds only an ingredients conflict. Give it stored values and
		// Open Food Facts evidence at 0.28 of each; the fixture cleanup resolves
		// these conflicts with the rest of its namespace.
		const productId = `${scope}000-0000-4000-8000-000000000002`;
		const basisValues =
			"values (1,1008,536::numeric,'KCAL'),(2,1004,35.63,'G'),(3,1003,3.56,'G'),(4,1005,46.6,'G'),(5,1093,798,'MG')";
		const decisionsBefore = await readInboxDecisionCount(page);
		expect(decisionsBefore).toBeGreaterThan(0);
		localSql(`begin;
insert into public.food_nutrients(shared_product_id,source_observation_id,nutrient_id,amount_per_100g,unit_name,value_origin,source,confidence,mapping_status)
select '${productId}','${scope}300-0000-4000-8000-000000000002',stored.nutrient_id,stored.amount,stored.unit,'reported','usda','imported','canonical'
from (${basisValues}) as stored(position,nutrient_id,amount,unit);
insert into public.shared_product_conflicts(id,shared_product_id,barcode,field_path,observed_values,severity)
select ('${scope}200-0000-4000-8000-'||lpad((100+stored.position)::text,12,'0'))::uuid,product.id,product.barcode,'nutrient:'||stored.nutrient_id,
  jsonb_build_array(jsonb_build_object('source','open-food-facts','sourceReference',product.barcode,'value',round(stored.amount*0.28,2),'unitName',stored.unit,'basis','per 100 g')),'high'
from public.shared_products product cross join (${basisValues}) as stored(position,nutrient_id,amount,unit)
where product.id='${productId}';
commit;`);
		try {
			// The next page read sees the changed queue and reloads the visible pages.
			// The five nutrients count as one more decision, as on the product page.
			await page
				.getByRole("region", { name: "Products needing review" })
				.getByRole("button", { name: "Load more products", exact: true })
				.click();
			await expect
				.poll(() => readInboxDecisionCount(page))
				.toBe(decisionsBefore + 1);
			const row = await findCatalogReviewProductLink(page, productId);
			await expect(row).toContainText(
				"6 conflicts in 2 decisions · 1 provider change",
			);
			await expect(row).toContainText("3 decisions");
			await row.scrollIntoViewIfNeeded();
			await page.screenshot({ path: testInfo.outputPath("basis-inbox.png") });
			await openCatalogReviewProduct(page, productId);
			await waitForAppReady(page);
			const product = page.getByRole("dialog", { name: "Product readiness" });
			const workbench = product.locator(".catalog-conflict-workbench");
			const basis = workbench
				.locator(".catalog-conflict-workbench__finding")
				.filter({
					has: page.getByRole("heading", {
						name: "Nutrition basis",
						exact: true,
					}),
				});
			await expect(product).toContainText("Finish 2 conflict decisions");
			await expect(workbench).toContainText("0 of 2 decided");
			await expect(basis).toContainText("Decision 2 of 2");
			await expect(basis).toContainText(
				"Open Food Facts reports all 5 of these nutrients at 0.28× the stored value",
			);
			await expect(
				basis.getByText("223.44 mg (0.28×)", { exact: true }),
			).toBeVisible();
			for (const width of [1024, 390]) {
				await page.setViewportSize({ width, height: 844 });
				await expect
					.poll(() =>
						page.evaluate(
							() =>
								document.documentElement.scrollWidth >
								document.documentElement.clientWidth + 1,
						),
					)
					.toBe(false);
				for (const colorScheme of ["light", "dark"] as const) {
					await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
					await basis.screenshot({
						path: testInfo.outputPath(
							`basis-decision-${width}-${colorScheme}.png`,
						),
					});
				}
			}
			await basis.getByRole("combobox").click();
			await page
				.getByRole("option", { name: "Keep the stored values", exact: true })
				.click();
			const note =
				"QA control: the stored values match the package label per 100 g.";
			await basis.getByRole("textbox").fill(note);
			await expect(workbench).toContainText("1 of 2 decided");
			const decisions = JSON.parse(
				await workbench.locator('input[name="decisions"]').inputValue(),
			) as { outcome: string; note: string }[];
			expect(
				decisions.filter(
					(decision) =>
						decision.outcome === "keep_current" && decision.note === note,
				),
			).toHaveLength(5);
			await basis
				.getByRole("button", {
					name: "Decide each nutrient separately",
					exact: true,
				})
				.click();
			await expect(basis).toHaveCount(0);
			await expect(workbench).toContainText("5 of 6 decided");
			await expect(product).toContainText("Finish 6 conflict decisions");
			await expect(
				workbench.getByRole("heading", { name: "Sodium", exact: true }),
			).toBeVisible();
		} finally {
			// Product 2 had no stored nutrients; leave it as the fixture made it.
			localSql(
				`delete from public.food_nutrients where shared_product_id='${productId}';`,
			);
		}
	});
});

test("catalog conflict review and provider decisions complete atomically @compatibility @mobile", async ({
	page,
}, testInfo) => {
	await withCatalogReviewFixture(page, testInfo, async ({ scope }) => {
		const productId = `${scope}000-0000-4000-8000-000000000061`;
		await openCatalogReviewProduct(page, productId);
		await waitForAppReady(page);
		await expect(
			page.getByLabel("Provider changes pagination", { exact: true }),
		).toContainText("1 of 1 provider changes loaded");
		const workbench = page.locator(".catalog-conflict-workbench");
		await workbench.getByRole("combobox").click();
		await page
			.getByRole("option", {
				name: "Cannot determine from current evidence",
				exact: true,
			})
			.click();
		await workbench
			.getByRole("textbox")
			.fill(
				"QA control: no exact label supports changing this ingredient field.",
			);
		await workbench
			.getByRole("button", { name: "Finish product review", exact: true })
			.click();
		await expect(page).not.toHaveURL(
			new RegExp(`${scope}000-0000-4000-8000-000000000061$`, "u"),
		);
		await openCatalogReviewProduct(page, productId);
		await waitForAppReady(page);
		await expect(page.locator(".catalog-conflict-workbench")).toHaveCount(0);
		const provider = page.locator('form:has(input[name="reviewId"])');
		await expect(
			provider.getByRole("button", {
				name: "Keep current record",
				exact: true,
			}),
		).toBeDisabled();
		await provider
			.getByRole("textbox")
			.fill(
				"QA control: this observation lacks the exact package evidence needed for a correction.",
			);
		await provider
			.getByRole("button", { name: "Keep current record", exact: true })
			.click();
		await expect(provider).toHaveCount(0);
	});
});
