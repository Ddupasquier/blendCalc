import { randomInt, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "$lib/types/database.types";
import { hasValidGtinCheckDigit } from "$lib/utils/barcode/barcode";
import { expect, test, waitForAppReady } from "./support/browserTest";
import { createLocalQaServiceRoleDatabaseClient } from "./support/localQaDatabase";

test.use({ storageState: { cookies: [], origins: [] } });

const intakePath = "/api/intake/v1/product-observations";
const evidenceBucket = "product-submission-evidence";
const guestCookieName = "blendcalc-guest-product-actor-v1";
const uuidPattern = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

const requireFreshBarcode = async (admin: SupabaseClient<Database>) => {
	for (let attempt = 0; attempt < 20; attempt += 1) {
		// The maintained catalog QA seeders use the same synthetic 099999 prefix.
		const body = `099999${String(randomInt(10_000_000)).padStart(7, "0")}`;
		const barcode = Array.from(
			{ length: 10 },
			(_, digit) => `${body}${digit}`,
		).find(hasValidGtinCheckDigit);
		if (!barcode) throw new Error("A checksum-valid QA barcode is required.");
		const [products, submissions] = await Promise.all([
			admin
				.from("shared_products")
				.select("id")
				.eq("barcode", barcode)
				.limit(1),
			admin
				.from("shared_product_submissions")
				.select("id")
				.eq("barcode", barcode)
				.limit(1),
		]);
		if (
			products.error ||
			submissions.error ||
			!products.data ||
			!submissions.data
		)
			throw new Error("The local QA barcode ownership check failed.");
		if (!products.data.length && !submissions.data.length) return barcode;
	}
	throw new Error("The bounded fresh QA barcode search was exhausted.");
};

const cleanupOwnedContribution = async (
	admin: SupabaseClient<Database>,
	actorId: string,
) => {
	const { data: submissions, error: readError } = await admin
		.from("shared_product_submissions")
		.select("id")
		.eq("guest_actor_id", actorId);
	if (readError || !submissions)
		throw new Error(
			"Owned guest submission cleanup could not inspect its rows.",
		);
	if (submissions.length) {
		const { error } = await admin
			.from("shared_product_submissions")
			.delete()
			.in(
				"id",
				submissions.map(({ id }) => id),
			)
			.eq("guest_actor_id", actorId);
		if (error) throw new Error("Owned guest submissions could not be removed.");
	}
	// Include an interrupted upload whose submission was never written. Only this
	// previously absent actor's exact private prefix and the three owned roles qualify.
	const prefix = `guest/${actorId}`;
	const { data: folders, error: foldersError } = await admin.storage
		.from(evidenceBucket)
		.list(prefix, { limit: 10 });
	if (foldersError || !folders)
		throw new Error(
			"Owned guest evidence cleanup could not inspect its prefix.",
		);
	const paths: string[] = [];
	for (const folder of folders ?? []) {
		if (!uuidPattern.test(folder.name))
			throw new Error(
				"An unexpected owned evidence folder requires inspection.",
			);
		const { data: files, error } = await admin.storage
			.from(evidenceBucket)
			.list(`${prefix}/${folder.name}`, { limit: 10 });
		if (error || !files)
			throw new Error(
				"Owned guest evidence cleanup could not inspect its files.",
			);
		for (const file of files ?? []) {
			if (!/^(?:front|nutrition|barcode)\.webp$/.test(file.name))
				throw new Error(
					"An unexpected owned evidence file requires inspection.",
				);
			paths.push(`${prefix}/${folder.name}/${file.name}`);
		}
	}
	if (paths.length) {
		const { error } = await admin.storage.from(evidenceBucket).remove(paths);
		if (error) throw new Error("Owned guest evidence could not be removed.");
	}
	// The actor was absent before this scenario and its cookies are exclusive to
	// this context. Include an interrupted attempt whose request header was not seen.
	const { error: ledgerError } = await admin
		.from("catalog_intake_requests")
		.delete()
		.eq("guest_actor_id", actorId);
	if (ledgerError)
		throw new Error("Owned guest intake requests could not be removed.");
	const { error } = await admin
		.from("guest_product_actors")
		.delete()
		.eq("id", actorId);
	if (error)
		throw new Error(`Owned guest actor cleanup failed (${error.code}).`);
	const [remainingSubmissions, remainingRequests, remainingActor] =
		await Promise.all([
			admin
				.from("shared_product_submissions")
				.select("id")
				.eq("guest_actor_id", actorId),
			admin
				.from("catalog_intake_requests")
				.select("id")
				.eq("guest_actor_id", actorId),
			admin
				.from("guest_product_actors")
				.select("id")
				.eq("id", actorId)
				.maybeSingle(),
		]);
	for (const result of [remainingSubmissions, remainingRequests]) {
		expect(result.error).toBeNull();
		expect(result.data).toEqual([]);
	}
	expect(remainingActor.error).toBeNull();
	expect(remainingActor.data).toBeNull();
};

test("guest product review uses real qualification, private evidence and an actor-owned ledger", async ({
	page,
	context,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One local desktop scenario owns this contribution.",
	);
	const origin = new URL(
		String(info.project.use.baseURL ?? "http://localhost:5174"),
	);
	if (
		origin.protocol !== "http:" ||
		!["localhost", "127.0.0.1"].includes(origin.hostname) ||
		origin.port !== "5174"
	)
		throw new Error(
			"Guest contribution mutations require the maintained loopback TEST app.",
		);
	const admin = await createLocalQaServiceRoleDatabaseClient();
	const barcode = await requireFreshBarcode(admin);
	const productName = `QA Guest Review ${randomInt(1_000_000_000)}`;
	const privateRequests: string[] = [];
	let browserIntakes = 0;
	let successfulKey: string | null = null;
	let actorId: string | null = null;
	let ownsActor = false;
	let scenarioError: unknown = null;
	page.on("request", (request) => {
		const path = new URL(request.url()).pathname;
		if (
			/^\/api\/(?:user-food-lists|custom-foods|saved-recipes|mix-preferences|profile)(?:\/|$)/.test(
				path,
			)
		)
			privateRequests.push(`${request.method()} ${path}`);
		if (path === intakePath && request.method() === "POST") {
			browserIntakes += 1;
			const key = request.headers()["idempotency-key"];
			if (key) successfulKey = key;
		}
	});
	await page.addInitScript(() =>
		sessionStorage.setItem(
			"blendcalc-guest-guide-v1",
			JSON.stringify({ dismissedAt: Date.now() }),
		),
	);
	try {
		await page.goto("/mix/ingredients/manual-entry");
		await waitForAppReady(page);
		actorId =
			(await context.cookies(origin.origin)).find(
				({ name }) => name === guestCookieName,
			)?.value ?? null;
		if (!actorId || !uuidPattern.test(actorId))
			throw new Error("The real guest cookie was not established.");
		const before = await admin
			.from("guest_product_actors")
			.select("id")
			.eq("id", actorId)
			.maybeSingle();
		expect(before.error).toBeNull();
		expect(
			before.data,
			"This scenario must own a previously absent guest actor.",
		).toBeNull();
		ownsActor = true;
		const refusedKey = randomUUID();
		const refused = await page.request.post(intakePath, {
			headers: { origin: origin.origin, "idempotency-key": refusedKey },
			multipart: { consentToShare: "false", food: "{}" },
		});
		expect(refused.status()).toBe(400);
		expect(await refused.json()).toMatchObject({
			code: "CATALOG_CONSENT_REQUIRED",
		});
		const afterRefusal = await admin
			.from("guest_product_actors")
			.select("id")
			.eq("id", actorId)
			.maybeSingle();
		expect(afterRefusal.error).toBeNull();
		expect(afterRefusal.data).toBeNull();

		const rejectedKey = randomUUID();
		const rejected = await page.request.post(intakePath, {
			headers: { origin: origin.origin, "idempotency-key": rejectedKey },
			multipart: {
				consentToShare: "true",
				food: "{",
			},
		});
		expect(rejected.status()).toBe(400);
		expect(await rejected.json()).toMatchObject({
			code: "CATALOG_SUBMISSION_INVALID",
		});
		const rejectedLedger = await admin
			.from("catalog_intake_requests")
			.select("id")
			.eq("guest_actor_id", actorId)
			.eq("idempotency_key", rejectedKey);
		expect(rejectedLedger.error).toBeNull();
		expect(rejectedLedger.data).toEqual([]);
		const afterRejection = await admin
			.from("guest_product_actors")
			.select("id")
			.eq("id", actorId)
			.maybeSingle();
		expect(afterRejection.error).toBeNull();
		expect(afterRejection.data).toBeNull();
		const rejectedSubmissions = await admin
			.from("shared_product_submissions")
			.select("id")
			.eq("guest_actor_id", actorId);
		expect(rejectedSubmissions.error).toBeNull();
		expect(rejectedSubmissions.data).toEqual([]);

		const dialog = page.getByRole("dialog", {
			name: "Enter from a label",
			exact: true,
		});
		await dialog
			.getByRole("textbox", { name: "Food name", exact: true })
			.fill(productName);
		await dialog
			.getByRole("textbox", { name: /^UPC \/ Barcode/ })
			.fill(barcode);
		await dialog.getByRole("button", { name: "Category", exact: true }).click();
		await dialog
			.getByRole("searchbox", { name: "Search categories" })
			.fill("protein bar");
		await dialog
			.getByRole("button", { name: "Protein Bars", exact: true })
			.first()
			.click();
		await dialog.getByRole("button", { name: "Continue", exact: true }).click();
		await dialog
			.getByRole("spinbutton", { name: /^Gram weight \(g\)/ })
			.fill("100");
		await dialog.getByRole("button", { name: "Continue", exact: true }).click();
		for (const { label, value } of [
			{ label: /^Calories \(kcal\)/, value: "185" },
			{ label: /^Total Fat \(g\)/, value: "5" },
			{ label: /^Total Carbohydrates \(g\)/, value: "25" },
			{ label: /^Protein \(g\)/, value: "10" },
			{ label: /^Sodium.*\(mg\)/, value: "100" },
		])
			await dialog.getByLabel(label).fill(value);
		await dialog.getByRole("button", { name: "Continue", exact: true }).click();
		await dialog.getByRole("button", { name: "Continue", exact: true }).click();
		const share = dialog.getByRole("switch", {
			name: "Submit product for review",
			exact: true,
		});
		// Community sharing starts on; the guest only has to leave it that way.
		await expect(share).toBeChecked();
		await dialog
			.getByRole("button", { name: "Add to Mix", exact: true })
			.click();
		await expect(
			dialog.getByText(/Add .*before sharing this product\./).first(),
		).toBeVisible();
		expect(browserIntakes).toBe(0);
		// These are the maintained moderation fixture's synthetic bytes, not a real
		// package or evidence of verified nutritional truth. The product stays pending.
		const image = await readFile("static/social-preview.png");
		for (const [prompt, role] of [
			["front of package", "front"],
			["nutrition facts label", "nutrition"],
			["barcode", "barcode"],
		]) {
			await dialog
				.getByLabel(`Choose existing ${prompt}`, { exact: true })
				.setInputFiles({
					name: `qa-guest-${role}.png`,
					mimeType: "image/png",
					buffer: image,
				});
		}
		const intakeResponse = page.waitForResponse(
			(response) =>
				new URL(response.url()).pathname === intakePath &&
				response.request().method() === "POST",
		);
		await dialog
			.getByRole("button", { name: "Add to Mix", exact: true })
			.click();
		const response = await intakeResponse;
		expect(response.status()).toBe(201);
		expect(await response.json()).toMatchObject({
			status: "pending",
			evidenceAccepted: true,
		});
		expect(browserIntakes).toBe(1);
		expect(successfulKey).not.toBeNull();
		await expect(page).toHaveURL(/\/mix\/ingredients\/add$/);
		const submission = await admin
			.from("shared_product_submissions")
			.select(
				"id,submitted_by,guest_actor_id,status,verification_status,evidence_complete,evidence_paths,validation_report,food",
			)
			.eq("guest_actor_id", actorId)
			.eq("barcode", barcode)
			.eq("product_name", productName)
			.single();
		expect(submission.error).toBeNull();
		expect(submission.data).toMatchObject({
			submitted_by: null,
			guest_actor_id: actorId,
			status: "pending",
			verification_status: "manual_review",
			evidence_complete: true,
		});
		expect(submission.data!.validation_report).toMatchObject({
			trustDisposition: "unverified",
			usdaMatch: false,
			openFoodFactsMatch: false,
			evidenceComplete: true,
		});
		const food = submission.data!.food as { fdcId?: number };
		const temporaryFoodId = food.fdcId ?? null;
		expect(Number.isSafeInteger(temporaryFoodId)).toBe(true);
		const ledger = await admin
			.from("catalog_intake_requests")
			.select("status,actor_user_id,response_status,response_body")
			.eq("guest_actor_id", actorId)
			.eq("idempotency_key", successfulKey!)
			.single();
		expect(ledger.error).toBeNull();
		expect(ledger.data).toMatchObject({
			status: "succeeded",
			actor_user_id: null,
			response_status: 201,
			response_body: { status: "pending", evidenceAccepted: true },
		});
		const evidence = submission.data!.evidence_paths as Record<string, string>;
		expect(Object.keys(evidence).sort()).toEqual([
			"barcode",
			"front",
			"nutrition",
		]);
		for (const [role, path] of Object.entries(evidence)) {
			expect(path).toMatch(
				new RegExp(`^guest/${actorId}/[a-f\\d-]+/${role}\\.webp$`, "i"),
			);
			const download = await admin.storage.from(evidenceBucket).download(path);
			expect(download.error).toBeNull();
			expect(download.data!.size).toBeGreaterThan(0);
			const header = Buffer.from(
				await download.data!.slice(0, 12).arrayBuffer(),
			);
			expect(header.subarray(0, 4).toString()).toBe("RIFF");
			expect(header.subarray(8, 12).toString()).toBe("WEBP");
			const { data } = admin.storage.from(evidenceBucket).getPublicUrl(path);
			expect(
				(await page.request.get(data.publicUrl)).status(),
			).toBeGreaterThanOrEqual(400);
		}
		const [canonical, privateFood, privateList] = await Promise.all([
			admin.from("shared_products").select("id").eq("barcode", barcode),
			admin.from("custom_foods").select("id").eq("barcode", barcode),
			admin
				.from("user_food_list_items")
				.select("id")
				.eq("fdc_id", temporaryFoodId!),
		]);
		for (const result of [canonical, privateFood, privateList]) {
			expect(result.error).toBeNull();
			expect(result.data).toEqual([]);
		}
		expect(privateRequests).toEqual([]);
		expect(
			(await context.cookies(origin.origin)).some(
				({ name }) => name.startsWith("sb-") && name.includes("auth-token"),
			),
		).toBe(false);
	} catch (error) {
		scenarioError = error;
	}
	let cleanupError: unknown = null;
	if (ownsActor && actorId) {
		try {
			await cleanupOwnedContribution(admin, actorId);
		} catch (error) {
			cleanupError = error;
		}
	}
	if (scenarioError && cleanupError)
		throw new AggregateError(
			[scenarioError, cleanupError],
			"Guest contribution assertions and owned cleanup failed.",
			{ cause: scenarioError },
		);
	if (scenarioError) throw scenarioError;
	if (cleanupError) throw cleanupError;
});
