import {
	expect,
	expectCompactHeaderHidesAndRevealsWithScroll,
	scrollIntoViewAndSettle,
	signInLocalQaAccount,
	test,
	waitForAppReady,
} from "./support/browserTest";
import type { Locator, Page } from "@playwright/test";
import type { Json } from "$lib/types/database.types";
import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";
import {
	captureLocalQaMixGoalConfiguration,
	captureLocalQaMixSectionPreferences,
	readLocalQaSavedRecipesByNamePrefix,
	restoreLocalQaMixGoalConfiguration,
	restoreLocalQaMixSectionPreferences,
	saveLocalQaMixGoalConfiguration,
	saveLocalQaMixState,
} from "./support/localQaDatabase";

const readRestorePath = "/rest/v1/rpc/read_mix_restore_state";
const restorePath = "/rest/v1/rpc/restore_mix_state";
type MixConfiguration = Awaited<
	ReturnType<typeof captureLocalQaMixGoalConfiguration>
>;

const waitForRpcResponse = (page: Page, pathname: string) =>
	page.waitForResponse(
		(response) =>
			response.request().method() === "POST" &&
			new URL(response.url()).pathname === pathname,
	);

/** Capture Saved's restore operation before navigation to the live editor. */
const watchSavedRecipeWrites = (page: Page) => {
	const writes: string[] = [];
	page.on("request", (request) => {
		const pathname = new URL(request.url()).pathname;
		if (
			request.method() === "POST" &&
			new URL(page.url()).pathname.startsWith("/saved") &&
			(pathname === restorePath ||
				/\/rest\/v1\/rpc\/save_mix_(preferences|goal_configuration)$/.test(
					pathname,
				))
		)
			writes.push(pathname);
	});
	return writes;
};

const readBrowserDraftAndPointer = (page: Page) =>
	page.evaluate(() => ({
		drafts: Object.entries(localStorage).filter(([key]) =>
			key.startsWith("blendcalc-mix-state"),
		),
		loaded: Object.entries(sessionStorage).filter(([key]) =>
			key.startsWith("blendcalc-loaded-saved-recipe"),
		),
	}));

const withRestoredWorkingMix = async (
	page: Page,
	worker: number,
	run: (original: MixConfiguration) => Promise<void>,
	settleMutation: () => Promise<unknown> = () => Promise.resolve(),
) => {
	const original = await captureLocalQaMixGoalConfiguration(worker);
	const originalSections = await captureLocalQaMixSectionPreferences(worker);
	const errors: unknown[] = [];
	try {
		await run(original);
	} catch (error) {
		errors.push(error);
	} finally {
		try {
			if (!page.isClosed()) await page.close();
		} catch (error) {
			errors.push(error);
		}
		try {
			await settleMutation();
		} catch (error) {
			errors.push(error);
		}
		try {
			await restoreLocalQaMixGoalConfiguration(worker, original);
		} catch (error) {
			errors.push(error);
		}
		try {
			await restoreLocalQaMixSectionPreferences(worker, originalSections);
		} catch (error) {
			errors.push(error);
		}
	}
	if (errors.length)
		throw new AggregateError(
			errors,
			"Saved-recipe scenario or Mix restoration failed.",
		);
};

const setEmptyWorkingMix = (worker: number) =>
	saveLocalQaMixState(worker, {
		version: 1,
		foods: [],
		selectedFoodIds: [],
		selected: [],
		options: [],
		servingGrams: {},
		servingQuantities: {},
		servingUnits: {},
		servingCount: 1,
	});

const distinctGoals: MixConfiguration["goals"] = [
	{
		nutrient_id: 1008,
		goal_type: "exact",
		target_amount: 321,
		upper_amount: null,
		tolerance_ratio: 0.1,
		importance_weight: 1,
		sort_order: 1,
	},
];

test(
	"compact Saved Recipes header follows main-list scroll direction",
	{ tag: "@mobile" },
	async ({ page }, testInfo) => {
		test.skip(
			!testInfo.project.name.startsWith("mobile-"),
			"Compact header behavior is a phone-layout contract.",
		);

		await page.goto("/saved");
		await waitForAppReady(page);
		await expectCompactHeaderHidesAndRevealsWithScroll(
			page.locator(".saved-page__top"),
			page.locator(".saved-page__scroll"),
		);
	},
);

/** Waits until a sheet has finished sliding in, so its controls hold still. */
const settleAnimations = (locator: Locator) =>
	locator.evaluate(async (element) => {
		await Promise.all(
			element
				.getAnimations({ subtree: true })
				.map((animation) => animation.finished.catch(() => undefined)),
		);
	});

const openRecipeDetails = async (page: Page, name: string) => {
	// A search or sort moves cards into place; press Details once it holds still.
	const detailsButton = page.getByRole("button", {
		name: `Details for ${name}`,
		exact: true,
	});
	await scrollIntoViewAndSettle(detailsButton);
	await detailsButton.click();
	const panel = page.getByRole("dialog", { name, exact: true });
	await expect(panel).toBeVisible();
	await settleAnimations(panel);
	return panel;
};

test("saved recipe cards summarize each recipe and open its details panel @smoke @compatibility", async ({
	page,
}, testInfo) => {
	await page.goto("/saved");
	await waitForAppReady(page);

	const card = page
		.locator(".saved-recipe-card")
		.filter({ has: page.getByText("QA Morning Green", { exact: true }) });
	await expect(card.getByText(/609 kcal/)).toBeVisible();
	await expect(card.getByLabel(/Overall goal match/)).toBeVisible();
	await expect(card.getByText(/Goal match \d+%/)).toBeVisible();
	await expect(card.getByText(/10 ingredients/)).toBeVisible();
	await expect(
		card.getByRole("button", { name: "Open QA Morning Green as your recipe" }),
	).toBeVisible();
	if (testInfo.project.name.startsWith("desktop-")) {
		// Cards in one grid row share its height, so their footers line up.
		const boxes = await page
			.locator(".saved-recipe-card")
			.evaluateAll((cards) =>
				cards.map((element) => element.getBoundingClientRect()),
			);
		const firstRow = boxes.filter((box) => box.top === boxes[0].top);
		expect(firstRow.length).toBeGreaterThan(1);
		for (const box of firstRow) expect(box.height).toBe(firstRow[0].height);
	}

	const detailsButton = card.getByRole("button", {
		name: "Details for QA Morning Green",
	});
	const panel = await openRecipeDetails(page, "QA Morning Green");
	await expect(page).toHaveURL(/\/saved\/recipes\/[0-9a-f-]{36}$/);
	await expect(page).toHaveTitle("Saved Recipe Details · blendCalc");
	const ingredients = panel.getByRole("list", { name: "Ingredients" });
	await expect(ingredients.getByRole("listitem")).toHaveCount(10);
	await expect(panel.getByLabel("Saved recipe goal progress")).toBeVisible();
	await expect(
		panel.getByRole("button", { name: "Open QA Morning Green as your recipe" }),
	).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(panel).toBeHidden();
	await expect(page).toHaveURL(/\/saved$/);
	await expect(detailsButton).toBeFocused();

	// Browser Back closes the panel without clearing the search behind it. On a
	// short phone the last card's Details action scrolled the list, so the compact
	// header retracted; scrolling back up reveals the search again.
	await page
		.locator(".saved-page__scroll")
		.evaluate((element) => element.scrollTo({ top: 0 }));
	const search = page.getByRole("searchbox", {
		name: "Search saved recipes by name or ingredient",
	});
	await search.fill("Morning");
	await openRecipeDetails(page, "QA Morning Green");
	await page.goBack();
	await expect(panel).toBeHidden();
	await expect(page).toHaveURL(/\/saved$/);
	await expect(search).toHaveValue("Morning");
	await expect(page.locator(".saved-recipe-card")).toHaveCount(1);
});

test("saved recipe deletion requires two deliberate activations", async ({
	page,
}) => {
	await page.goto("/saved");
	await waitForAppReady(page);

	const panel = await openRecipeDetails(page, "QA Morning Green");
	const deleteButton = panel.getByRole("button", {
		name: "Delete QA Morning Green",
	});
	await expect(deleteButton).toBeVisible();
	await expect(deleteButton).toBeEnabled();
	await deleteButton.click();

	await expect(
		panel.getByText("Tap or click delete again to confirm."),
	).toBeVisible();
	await expect(
		panel.getByRole("button", { name: "Confirm deletion of QA Morning Green" }),
	).toBeVisible();
	await expect(page.locator(".saved-recipe-card")).toHaveCount(4);
	await expect(panel).toBeVisible();
});

test("opening a saved recipe protects an unsaved or unreadable working recipe before writes @mobile @compatibility", async ({
	page,
}, info) => {
	let malformedDraft = false;
	const writes = watchSavedRecipeWrites(page);
	await page.route(
		/\/rest\/v1\/rpc\/read_mix_restore_state$/,
		async (route) => {
			if (route.request().method() !== "POST") {
				await route.continue();
				return;
			}
			const response = await route.fetch();
			const current = await response.json();
			const row = {
				...current,
				mixState: {
					version: malformedDraft ? 999 : 1,
					selectedFoodIds: [12345],
					foods: [],
					selected: [],
					options: [],
					servingGrams: { 12345: 100 },
					servingQuantities: { 12345: 100 },
					servingUnits: { 12345: "g" },
				},
			};
			await route.fulfill({
				response,
				json: row,
			});
		},
	);
	await page.goto("/saved");
	await waitForAppReady(page);
	const before = await readBrowserDraftAndPointer(page);
	const open = page.getByRole("button", {
		name: "Open QA Morning Green as your recipe",
		exact: true,
	});
	await open.click();
	const confirmation = page.getByRole("alertdialog", {
		name: "Replace your current recipe?",
	});
	await expect(confirmation).toBeVisible();
	await expect(confirmation).toContainText("save it in Recipe first");
	await expect(
		confirmation.getByRole("button", {
			name: "Open saved recipe",
			exact: true,
		}),
	).toHaveAttribute("data-variant", "primary");
	await expect(
		confirmation.getByRole("button", {
			name: "Keep current recipe",
			exact: true,
		}),
	).toHaveAttribute("data-variant", "neutral");
	const initialViewport = page.viewportSize();
	const initialScheme = await page.evaluate(() =>
		matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
	);
	for (const [width, colorScheme] of [
		[1280, "light"],
		[320, "dark"],
	] as const) {
		await page.setViewportSize({ width, height: 740 });
		await page.emulateMedia({ colorScheme });
		const box = await confirmation.boundingBox();
		expect(box).not.toBeNull();
		expect(box!.x).toBeGreaterThanOrEqual(0);
		expect(box!.x + box!.width).toBeLessThanOrEqual(width);
		await confirmation.screenshot({
			path: info.outputPath(`replace-mix-${width}-${colorScheme}.png`),
			animations: "disabled",
		});
	}
	if (initialViewport) await page.setViewportSize(initialViewport);
	await page.emulateMedia({ colorScheme: initialScheme });
	await confirmation
		.getByRole("button", { name: "Keep current recipe" })
		.click();
	await expect(confirmation).toBeHidden();
	await expect(open).toBeFocused();
	await expect(page).toHaveURL(/\/saved$/);
	expect(writes).toEqual([]);
	expect(await readBrowserDraftAndPointer(page)).toEqual(before);

	malformedDraft = true;
	await open.click();
	await expect(
		page.getByText(
			"Your current recipe could not be checked. Open Recipe to review your work, then try again.",
		),
	).toBeVisible();
	await expect(confirmation).toBeHidden();
	expect(writes).toEqual([]);
	expect(await readBrowserDraftAndPointer(page)).toEqual(before);
});

test("saved recipe restoration opens an empty or clean Mix and persists its foods and goals @compatibility", async ({
	page,
}, info) => {
	await withRestoredWorkingMix(page, info.parallelIndex, async () => {
		const records = await readLocalQaSavedRecipesByNamePrefix(
			info.parallelIndex,
			"QA Morning Green",
		);
		expect(records).toHaveLength(1);
		const recipe = records[0].recipe as unknown as SavedRecipe;
		const expectedFoodIds = recipe.foods.map((food) => food.fdcId);
		const expectedTargets = Object.values(recipe.nutrientGoals)
			.map((goal) => [goal.nutrientId, goal.targetAmount])
			.sort((first, second) => first[0] - second[0]);
		expect(expectedFoodIds.length).toBeGreaterThan(0);
		expect(expectedTargets.length).toBeGreaterThan(0);
		await setEmptyWorkingMix(info.parallelIndex);
		await saveLocalQaMixGoalConfiguration(info.parallelIndex, distinctGoals);

		const writes = watchSavedRecipeWrites(page);
		await page.goto("/saved");
		await waitForAppReady(page);
		const guardResponse = waitForRpcResponse(page, readRestorePath);
		const restoreResponse = waitForRpcResponse(page, restorePath);
		await page
			.getByRole("button", {
				name: "Open QA Morning Green as your recipe",
				exact: true,
			})
			.click();
		const guard = await (await guardResponse).json();
		const restored = await restoreResponse;
		expect(restored.ok()).toBe(true);
		expect(await restored.json()).toBe(true);
		expect(guard.stateToken).toMatch(/^[a-f0-9]{64}$/u);
		expect(restored.request().postDataJSON().p_expected_state_token).toBe(
			guard.stateToken,
		);
		await expect(page).toHaveURL(/\/mix$/);
		await waitForAppReady(page);
		await expect(page.locator(".mix-header")).toContainText("QA Morning Green");
		await expect(
			page.getByRole("alertdialog", { name: "Replace your current recipe?" }),
		).toBeHidden();
		expect(writes).toEqual([restorePath]);

		const expectedState = {
			version: 1,
			foods: expectedFoodIds.map((fdcId) => expect.objectContaining({ fdcId })),
			selectedFoodIds: expectedFoodIds,
			selected: recipe.selected,
			options: recipe.options,
			servingGrams: recipe.servingGrams,
			servingQuantities: recipe.servingQuantities,
			servingUnits: recipe.servingUnits,
			servingCount: recipe.servingCount ?? 1,
		};
		const configuration = await captureLocalQaMixGoalConfiguration(
			info.parallelIndex,
		);
		expect(configuration.mixState).toMatchObject(expectedState);
		expect(configuration.goalBasis).toBe(recipe.goalBasis);
		expect(
			configuration.goals
				.map((goal) => [goal.nutrient_id, goal.target_amount])
				.sort((first, second) => first[0] - second[0]),
		).toEqual(expectedTargets);
		await page.reload();
		await waitForAppReady(page);
		await expect(page.locator(".mix-header")).toContainText("QA Morning Green");
		const persisted = await captureLocalQaMixGoalConfiguration(
			info.parallelIndex,
		);
		expect(persisted.mixState).toMatchObject(expectedState);
		expect(persisted.goals).toEqual(configuration.goals);
		expect(persisted.goalBasis).toBe(configuration.goalBasis);

		await page.goto("/saved");
		await waitForAppReady(page);
		const cleanRestore = waitForRpcResponse(page, restorePath);
		await page
			.getByRole("button", {
				name: "Open QA Morning Green as your recipe",
				exact: true,
			})
			.click();
		expect(await (await cleanRestore).json()).toBe(true);
		await expect(page).toHaveURL(/\/mix$/);
		await expect(
			page.getByRole("alertdialog", { name: "Replace your current recipe?" }),
		).toBeHidden();
		expect(writes).toEqual([restorePath, restorePath]);
	});
});

test("a real draft change after the guard prevents saved-recipe replacement @compatibility", async ({
	page,
}, info) => {
	let pendingMutation: Promise<unknown> = Promise.resolve();
	await withRestoredWorkingMix(
		page,
		info.parallelIndex,
		async (original) => {
			expect(original.mixState).toEqual(expect.any(Object));
			const dirtyState = {
				...(original.mixState as Record<string, Json>),
				servingCount: 7,
			};
			await saveLocalQaMixState(info.parallelIndex, dirtyState);
			await saveLocalQaMixGoalConfiguration(info.parallelIndex, distinctGoals);
			const dirty = await captureLocalQaMixGoalConfiguration(
				info.parallelIndex,
			);
			const writes = watchSavedRecipeWrites(page);
			await page.goto("/saved");
			await waitForAppReady(page);
			const beforeBrowser = await readBrowserDraftAndPointer(page);
			const open = page.getByRole("button", {
				name: "Open QA Morning Green as your recipe",
				exact: true,
			});
			const confirmation = page.getByRole("alertdialog", {
				name: "Replace your current recipe?",
				exact: true,
			});
			await open.click();
			await expect(confirmation).toBeVisible();
			await confirmation
				.getByRole("button", { name: "Keep current recipe", exact: true })
				.click();
			await expect(confirmation).toBeHidden();
			await expect(open).toBeFocused();
			expect(writes).toEqual([]);
			expect(
				await captureLocalQaMixGoalConfiguration(info.parallelIndex),
			).toEqual(dirty);
			expect(await readBrowserDraftAndPointer(page)).toEqual(beforeBrowser);

			let injected = false;
			let intervening: MixConfiguration | undefined;
			await page.route(/\/rest\/v1\/rpc\/restore_mix_state$/, async (route) => {
				if (route.request().method() !== "POST") {
					await route.continue();
					return;
				}
				if (!injected) {
					injected = true;
					// A genuine TEST-only database write occurs after the browser's guard,
					// before its unchanged restore request reaches the real RPC.
					pendingMutation = (async () => {
						await saveLocalQaMixState(info.parallelIndex, {
							...dirtyState,
							servingCount: 8,
						});
						intervening = await captureLocalQaMixGoalConfiguration(
							info.parallelIndex,
						);
					})();
					await pendingMutation;
				}
				await route.continue();
			});
			await open.click();
			await expect(confirmation).toBeVisible();
			const restoreResponse = waitForRpcResponse(page, restorePath);
			await confirmation
				.getByRole("button", { name: "Open saved recipe", exact: true })
				.click();
			const result = await restoreResponse;
			expect(result.ok()).toBe(true);
			expect(await result.json()).toBe(false);
			expect(injected).toBe(true);
			expect(intervening).toBeDefined();
			await expect(
				page.getByText(
					"We could not finish opening this recipe. Your saved recipes and ingredient lists are unchanged. Review your recipe before trying again.",
					{ exact: true },
				),
			).toBeVisible();
			await expect(confirmation).toBeHidden();
			await expect(page).toHaveURL(/\/saved$/);
			expect(writes).toEqual([restorePath]);
			expect(
				await captureLocalQaMixGoalConfiguration(info.parallelIndex),
			).toEqual(intervening);
			expect(await readBrowserDraftAndPointer(page)).toEqual(beforeBrowser);
		},
		() => pendingMutation,
	);
});

test("saved recipe search filters by recipe and ingredient text", async ({
	page,
}) => {
	await page.goto("/saved");
	await waitForAppReady(page);

	const search = page.getByRole("searchbox", {
		name: "Search saved recipes by name or ingredient",
	});
	await search.fill("Morning Green");
	await expect(
		page.getByText("QA Morning Green", { exact: true }),
	).toBeVisible();
	await expect(page.getByText("QA Berry Repeat", { exact: true })).toBeHidden();
	await search.fill("Mango");
	await expect(page.locator(".saved-recipe-card")).toHaveCount(1);
	await page
		.getByRole("button", {
			name: "Clear search saved recipes by name or ingredient",
		})
		.click();
	await expect(search).toHaveValue("");
	await expect(page.locator(".saved-recipe-card")).toHaveCount(4);
});

test("saved recipe controls expose warning and recall filters", async ({
	page,
}) => {
	await page.goto("/saved");
	await waitForAppReady(page);

	await page
		.getByRole("button", { name: "Filter and sort saved recipes" })
		.click();
	await expect(page).toHaveURL(/\/saved\/sort$/);
	const filterSheet = page.getByRole("dialog", {
		name: "Filter and sort",
	});
	await expect(
		filterSheet.getByRole("button", { name: "Recipes with warnings" }),
	).toBeVisible();
	await expect(
		filterSheet.getByRole("button", {
			name: "Recipes with active recalls",
		}),
	).toBeVisible();
});

test("saved recipes flag ingredients in an active recall and the recall filter matches exactly those recipes", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"The dedicated preference persona is read by one deterministic browser.",
	);

	await signInLocalQaAccount({
		page,
		email: "qa-preferences@blendcalc.local",
		nextPath: "/saved",
	});
	await waitForAppReady(page);

	const recalledCard = page
		.locator(".saved-recipe-card")
		.filter({ has: page.getByText("QA Recall Check", { exact: true }) });
	const cleanCard = page
		.locator(".saved-recipe-card")
		.filter({ has: page.getByText("QA Server Load", { exact: true }) });
	await expect(recalledCard).toHaveCount(1);
	await expect(cleanCard).toHaveCount(1);

	const recallPill = recalledCard.getByLabel(/^Active recall: /);
	await expect(recallPill).toBeVisible();
	await expect(recallPill).toHaveAttribute("data-tone", "danger");
	await expect(recallPill).toContainText(/iceberg/i);
	await expect(cleanCard.getByLabel(/^Active recall: /)).toHaveCount(0);
	await expect(
		recalledCard.getByRole("region", { name: "Official food safety alerts" }),
	).toHaveCount(0);

	const panel = await openRecipeDetails(page, "QA Recall Check");
	const notice = panel.getByRole("region", {
		name: "Official food safety alerts",
	});
	await expect(notice).toBeVisible();
	await expect(notice).toContainText("Check your package");
	await expect(notice).toContainText(
		"An ingredient in this recipe may be part of an active recall. Check the affected package details before using it.",
	);
	await expect(
		panel.locator(".saved-recipe-details__recall-foods"),
	).toContainText(/Active recall: .*iceberg/i);

	// The notice opens over the details and closes back to them.
	const detailsAction = notice.getByRole("button", {
		name: "View recall details",
	});
	await detailsAction.click();
	await expect(page).toHaveURL(
		/\/saved\/recipes\/[0-9a-f-]{36}\/recall-notice$/,
	);
	const sheet = page.getByRole("dialog", { name: "Official safety notice" });
	await expect(sheet).toBeVisible();
	await settleAnimations(sheet);
	// On desktop the notice docks in the panel's place rather than beside it.
	const [panelBox, sheetBox] = await Promise.all([
		panel.boundingBox(),
		sheet.boundingBox(),
	]);
	expect(sheetBox?.x).toBe(panelBox?.x);
	expect(sheetBox?.width).toBe(panelBox?.width);
	await expect(sheet).toContainText("Possible Cyclospora contamination");
	await expect(sheet).toContainText("Taylor Fresh Foods");
	await page.keyboard.press("Escape");
	await expect(sheet).toBeHidden();
	await expect(page).toHaveURL(/\/saved\/recipes\/[0-9a-f-]{36}$/);
	await expect(panel).toBeVisible();
	await expect(detailsAction).toBeFocused();

	// A link to the notice opens it over its recipe's details.
	await detailsAction.click();
	await expect(page).toHaveURL(
		/\/saved\/recipes\/[0-9a-f-]{36}\/recall-notice$/,
	);
	const noticeUrl = page.url();
	await page.goto(noticeUrl);
	await waitForAppReady(page);
	await expect(sheet).toBeVisible();
	await expect(panel).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(sheet).toBeHidden();
	await expect(page).toHaveURL(/\/saved\/recipes\/[0-9a-f-]{36}$/);
	await page.keyboard.press("Escape");
	await expect(panel).toBeHidden();
	await expect(page).toHaveURL(/\/saved$/);

	await page
		.getByRole("button", { name: "Filter and sort saved recipes" })
		.click();
	await expect(page).toHaveURL(/\/saved\/sort$/);
	const filterSheet = page.getByRole("dialog", { name: "Filter and sort" });
	await filterSheet
		.getByRole("button", { name: "Recipes with active recalls" })
		.click();
	// A choice applies at once; the sheet stays open until it is closed.
	await expect(page.locator(".saved-recipe-card")).toHaveCount(1);
	await filterSheet.getByRole("button", { name: "Close sheet" }).click();
	await expect(page).toHaveURL(/\/saved$/);
	await expect(page.locator(".saved-recipe-card")).toHaveCount(1);
	await expect(recalledCard).toHaveCount(1);
	await expect(cleanCard).toHaveCount(0);
});
