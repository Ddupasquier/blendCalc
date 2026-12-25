import { expect, test, waitForAppReady } from "./support/browserTest";
import type { Locator, Route } from "@playwright/test";
import { getAuthenticatedLocalQaDatabaseClient } from "./support/localQaDatabase";
import {
	readApprovedManualEntryNutrientCatalog,
	type ExpectedManualEntryNutrientGroup,
} from "./support/localManualEntryNutrientCatalog";
import { openMoreFromLabel } from "./support/ingredientEntry";

const canonicalCategoryDisplayTestName = "Canonical Category Display Test";
const canonicalCategoryDisplayTestNameKey =
	canonicalCategoryDisplayTestName.toLocaleLowerCase("en-US");
const expectedManualEntryReferenceDataUnavailableMessage =
	"Nutrition tools couldn’t load. Refresh and try again before continuing.";
const listMembershipTestBarcode = "04006381333931";
const listMembershipTestFoodId = -9_280_001;
const reviewedUpdateTimingBarcode = "00021130493609";
const optionalPhotoProductBarcode = "00030000581728";
const optionalPhotoProductLookupResponse = {
	status: "found",
	draft: {
		barcode: optionalPhotoProductBarcode,
		name: "Caramel Rice Crisps",
		nameProvenance: "source",
		brandOwner: "Quaker",
		servingLabel: "16 crisps (28 g)",
		servingWeightGrams: 28,
		hasSourceServing: true,
		serving: {
			label: "16 crisps (28 g)",
			gramWeight: 28,
			amount: 16,
			unitKey: "item",
			isHouseholdMeasure: true,
		},
		nutrients: [
			{
				nutrientId: 1008,
				nutrientName: "Calories",
				nutrientNumber: "208",
				unitName: "KCAL",
				value: 110,
			},
			{
				nutrientId: 1004,
				nutrientName: "Total fat",
				nutrientNumber: "204",
				unitName: "G",
				value: 1,
			},
			{
				nutrientId: 1005,
				nutrientName: "Carbohydrate",
				nutrientNumber: "205",
				unitName: "G",
				value: 24,
			},
			{
				nutrientId: 1003,
				nutrientName: "Protein",
				nutrientNumber: "203",
				unitName: "G",
				value: 2,
			},
			{
				nutrientId: 1093,
				nutrientName: "Sodium",
				nutrientNumber: "307",
				unitName: "MG",
				value: 190,
			},
		],
		reportedNutrientIds: [1008, 1004, 1005, 1003, 1093],
		categories: ["cereal grains and pasta"],
		categoryOptionId: "qa-grains",
		resolvedCategory: "Cereal Grains and Pasta",
		categoryResolution: {
			categoryOptionId: "qa-grains",
			label: "Cereal Grains and Pasta",
			sourceValue: "cereal grains and pasta",
			confidence: "exact",
		},
		source: "open-food-facts",
		sourceLabel: "Open Food Facts",
		sourceReference: optionalPhotoProductBarcode,
	},
};

const removeListMembershipTestFood = async (parallelWorkerIndex: number) => {
	const supabase =
		await getAuthenticatedLocalQaDatabaseClient(parallelWorkerIndex);
	for (const listType of ["fridge", "shopping"] as const) {
		const { error } = await supabase.rpc("remove_user_food_list_item", {
			p_fdc_id: listMembershipTestFoodId,
			p_list_type: listType,
		});
		if (error) throw error;
	}
};

const seedListMembershipTestFood = async (parallelWorkerIndex: number) => {
	const supabase =
		await getAuthenticatedLocalQaDatabaseClient(parallelWorkerIndex);
	await removeListMembershipTestFood(parallelWorkerIndex);
	const food = {
		fdcId: listMembershipTestFoodId,
		description: "Manual Entry Membership Product",
		foodCategory: "Other",
		barcode: listMembershipTestBarcode,
		barcodeSource: "manual",
		customFood: true,
		servingSize: 34,
		servingSizeUnit: "g",
		foodNutrients: [],
	};
	const { data, error } = await supabase.rpc("place_user_food_list_item", {
		p_allow_move: false,
		p_fdc_id: food.fdcId,
		p_food: food,
		p_list_type: "shopping",
	});
	if (error) throw error;
	if (data !== "added") {
		throw new Error(`Could not seed manual-entry list membership: ${data}`);
	}
};

const cleanUpOptionalPhotoProduct = async (
	parallelWorkerIndex: number,
	barcode = optionalPhotoProductBarcode,
) => {
	const supabase =
		await getAuthenticatedLocalQaDatabaseClient(parallelWorkerIndex);
	const { data: customFoods, error: customFoodsError } = await supabase
		.from("custom_foods")
		.select("id, fdc_id")
		.eq("barcode", barcode);
	if (customFoodsError) throw customFoodsError;

	for (const customFood of customFoods ?? []) {
		for (const listType of ["fridge", "shopping"] as const) {
			const { error } = await supabase.rpc("remove_user_food_list_item", {
				p_fdc_id: customFood.fdc_id,
				p_list_type: listType,
			});
			if (error) throw error;
		}
	}

	if ((customFoods ?? []).length === 0) return;
	const { error: deleteError } = await supabase
		.from("custom_foods")
		.delete()
		.in(
			"id",
			(customFoods ?? []).map((customFood) => customFood.id),
		);
	if (deleteError) throw deleteError;
};
const cleanUpCanonicalCategoryDisplayTestFood = async (
	parallelWorkerIndex: number,
) => {
	const supabase =
		await getAuthenticatedLocalQaDatabaseClient(parallelWorkerIndex);

	const { data: customFoods, error: customFoodsError } = await supabase
		.from("custom_foods")
		.select("id, fdc_id")
		.eq("name_key", canonicalCategoryDisplayTestNameKey);
	if (customFoodsError) throw customFoodsError;

	for (const customFood of customFoods ?? []) {
		for (const listType of ["fridge", "shopping"] as const) {
			const { error: listRemovalError } = await supabase.rpc(
				"remove_user_food_list_item",
				{ p_list_type: listType, p_fdc_id: customFood.fdc_id },
			);
			if (listRemovalError) throw listRemovalError;
		}
	}

	if ((customFoods ?? []).length > 0) {
		const { error: customFoodRemovalError } = await supabase
			.from("custom_foods")
			.delete()
			.in(
				"id",
				(customFoods ?? []).map((customFood) => customFood.id),
			);
		if (customFoodRemovalError) throw customFoodRemovalError;
	}
};

const readRenderedManualEntryNutrientGroups = async (dialog: Locator) =>
	dialog.locator(".manual-nutrients__group").evaluateAll((groupElements) =>
		groupElements.map((groupElement) => {
			const titleElement = groupElement.querySelector(
				".collapsible-section__title",
			);
			const title = Array.from(titleElement?.childNodes ?? [])
				.find((node) => node.nodeType === Node.TEXT_NODE)
				?.textContent?.trim();
			const fields = Array.from(
				groupElement.querySelectorAll<HTMLLabelElement>(
					".manual-nutrients__fields label",
				),
			).map((labelElement) => {
				const input = labelElement.querySelector("input");
				const label = labelElement
					.querySelector("span")
					?.textContent?.replace(/\s*\*\s*$/, "")
					.replace(/\s+/g, " ")
					.trim();
				return {
					label: label ?? "",
					required: input?.getAttribute("aria-required") === "true",
				};
			});

			return { title: title ?? "", fields };
		}),
	);

const expectRenderedManualEntryNutrientGroups = async (
	dialog: Locator,
	expectedGroups: ExpectedManualEntryNutrientGroup[],
) => {
	const renderedGroups = dialog.locator(".manual-nutrients__group");
	await expect(renderedGroups).toHaveCount(expectedGroups.length);

	for (let index = 0; index < expectedGroups.length; index += 1) {
		const renderedGroup = renderedGroups.nth(index);
		const isOpen = await renderedGroup.evaluate(
			(element) => (element as HTMLDetailsElement).open,
		);
		if (!isOpen) {
			await renderedGroup.locator("summary").click();
			await expect(renderedGroup).toHaveAttribute("open", "");
		}
	}

	await expect
		.poll(() => readRenderedManualEntryNutrientGroups(dialog))
		.toEqual(
			expectedGroups.map((group) => ({
				title: group.title,
				fields: group.fields.map(({ label, required }) => ({
					label,
					required,
				})),
			})),
		);
};

const expectManualEntryNutrientGroupOpenStates = async (
	dialog: Locator,
	expectedOpenStates: boolean[],
) => {
	const renderedGroups = dialog.locator(".manual-nutrients__group");
	await expect(renderedGroups).toHaveCount(expectedOpenStates.length);
	await expect
		.poll(() =>
			renderedGroups.evaluateAll((groupElements) =>
				groupElements.map(
					(groupElement) => (groupElement as HTMLDetailsElement).open,
				),
			),
		)
		.toEqual(expectedOpenStates);
};

const findNutrientGroupIndex = (
	groups: ExpectedManualEntryNutrientGroup[],
	titleFragment: string,
) => {
	const groupIndex = groups.findIndex((group) =>
		group.title.toLocaleLowerCase("en-US").includes(titleFragment),
	);
	expect(groupIndex).toBeGreaterThanOrEqual(0);
	return groupIndex;
};

const findSavedIngredientCard = async (
	page: Parameters<typeof waitForAppReady>[0],
	foodId: number,
) => {
	const card = page.locator(`li[data-food-id="${foodId}"]`);
	for (let attempt = 0; attempt < 10; attempt += 1) {
		if (await card.isVisible().catch(() => false)) return card;
		const loadMoreButton = page.getByRole("button", { name: "Load more" });
		if (!(await loadMoreButton.isVisible().catch(() => false))) break;
		await loadMoreButton.click();
		await expect
			.poll(
				async () =>
					(await card.isVisible().catch(() => false)) ||
					(await loadMoreButton.evaluateAll(
						(buttons) =>
							buttons.length === 0 ||
							buttons.some(
								(button) => button.getAttribute("aria-busy") !== "true",
							),
					)),
			)
			.toBe(true);
	}
	await expect(card).toBeVisible();
	return card;
};

const expectNutritionCategory = async (
	page: Parameters<typeof waitForAppReady>[0],
	expectedCategory: string,
) => {
	const foodPassportSummary = page
		.locator("summary")
		.filter({ hasText: "Food passport" });
	await expect(foodPassportSummary).toBeVisible();
	await foodPassportSummary.click();
	const productDetailsSummary = page
		.locator("summary")
		.filter({ hasText: "Product details" });
	await expect(productDetailsSummary).toBeVisible();
	await productDetailsSummary.click();
	const categoryValue = page
		.locator("dt")
		.filter({ hasText: /^Category$/ })
		.locator("xpath=following-sibling::dd[1]");
	await expect(categoryValue).toContainText(expectedCategory);
	await expect(categoryValue).not.toContainText("Custom Ingredient");
};

test("manual entry defers required warnings until a save attempt", async ({
	page,
}) => {
	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);

	const dialog = page.getByRole("dialog", { name: "Type it in" });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole("tab")).toHaveCount(0);
	await expect(
		dialog.getByText("Name must be at least 3 characters"),
	).toHaveCount(0);

	await dialog.getByRole("button", { name: "Save just for me" }).click();
	await expect(
		dialog.getByText("Name must be at least 3 characters").first(),
	).toBeVisible();
	await expect(dialog.getByText("Calories is required").first()).toBeVisible();
	await expect(page).toHaveURL(/\/ingredients\/fridge\/manual-entry$/);
});

test("manual entry refuses nutrition the serving cannot hold and warns about odd calories", async ({
	page,
}, testInfo) => {
	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);

	const dialog = page.getByRole("dialog", { name: "Type it in" });
	await openMoreFromLabel(dialog);
	await dialog.getByLabel("Food name").fill("Impossible Nutrition Check");
	await dialog.getByLabel("Grams").fill("30");
	await dialog.getByLabel(/^Calories \(kcal\)/).fill("160");
	await dialog.getByLabel(/^Total Fat \(g\)/).fill("6");
	await dialog.getByLabel(/^Total Carbohydrates? \(g\)/).fill("40");
	await dialog.getByLabel(/^Protein \(g\)/).fill("2");

	await dialog.getByRole("button", { name: "Save just for me" }).click();
	const refusal = dialog
		.getByText(
			/Total carbohydrates? is 40 g, which cannot fit in a 30 g serving\./,
		)
		.first();
	await expect(refusal).toBeVisible();
	await refusal.scrollIntoViewIfNeeded();
	await page.screenshot({
		path: testInfo.outputPath("impossible-nutrition-refusal.png"),
	});
	await expect(page).toHaveURL(/\/ingredients\/fridge\/manual-entry$/);

	// A value the serving can hold clears the refusal; calories far from the
	// macros only warn.
	await dialog.getByLabel(/^Total Carbohydrates? \(g\)/).fill("20");
	await expect(refusal).toHaveCount(0);
	await dialog.getByLabel(/^Calories \(kcal\)/).fill("250");
	const warning = dialog
		.getByText(
			"Calories are 250, but the fat, carbohydrate and protein add up to about 142. Check them against the label.",
		)
		.first();
	await expect(warning).toBeVisible();
	await warning.scrollIntoViewIfNeeded();
	await page.screenshot({
		path: testInfo.outputPath("impossible-nutrition-warning.png"),
	});
});

test("manual entry shows duplicate and move actions for the selected list", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"The disposable list-membership corpus runs once in Chromium.",
	);
	const baseUrl = new URL(
		String(testInfo.project.use.baseURL ?? "http://localhost:5174"),
	);
	test.skip(
		!["127.0.0.1", "localhost"].includes(baseUrl.hostname),
		"The list-membership corpus is restricted to disposable local infrastructure.",
	);
	await page.route(
		`**/api/products/barcode/${listMembershipTestBarcode}`,
		async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					status: "not-found",
					barcode: listMembershipTestBarcode,
				}),
			});
		},
	);
	await seedListMembershipTestFood(testInfo.parallelIndex);

	try {
		await page.goto("/ingredients/fridge/manual-entry");
		await waitForAppReady(page);
		const dialog = page.getByRole("dialog", { name: "Type it in" });
		await openMoreFromLabel(dialog);
		await dialog
			.getByLabel("Food name")
			.fill("Manual Entry Membership Product");
		await dialog.getByLabel("UPC / Barcode").fill("4006381333931");
		await dialog.getByLabel("UPC / Barcode").press("Tab");
		await expect(dialog.getByText(/No source match found/i)).toBeVisible();
		await dialog.getByRole("button", { name: "Category" }).click();
		await dialog
			.getByRole("searchbox", { name: "Search categories" })
			.fill("Jams");
		await dialog.getByRole("button", { name: "Jams", exact: true }).click();
		await dialog.getByLabel("Grams").fill("34");

		for (const nutrient of [
			{ label: /^Calories \(kcal\)/, value: "160" },
			{ label: /^Total Fat \(g\)/, value: "6" },
			{ label: /^Total Carbohydrates \(g\)/, value: "20" },
			{ label: /^Protein \(g\)/, value: "2" },
			{ label: /^Sodium.*\(mg\)/, value: "120" },
		]) {
			await dialog.getByLabel(nutrient.label).fill(nutrient.value);
		}

		await expect(
			dialog.getByRole("button", { name: "Move to Fridge" }),
		).toBeEnabled();
		await expect(
			dialog.getByText(/already saved in Shopping List/i),
		).toBeVisible();
		await dialog.getByRole("combobox", { name: "Add after saving" }).click();
		await dialog
			.getByRole("option", { name: "Shopping List", exact: true })
			.click();
		await expect(
			dialog.getByRole("button", { name: "Already saved" }),
		).toBeDisabled();
		await expect(
			dialog.getByText(/already saved in Shopping List/i),
		).toBeVisible();
		await dialog.getByRole("combobox", { name: "Add after saving" }).click();
		await dialog.getByRole("option", { name: "Fridge", exact: true }).click();
		await dialog.getByRole("button", { name: "Move to Fridge" }).click();
		const moveConfirmation = dialog.locator(
			'section[aria-labelledby="manual-entry-move-title"]',
		);
		await expect(moveConfirmation).toContainText(
			/currently in\s+Shopping List/i,
		);
		await expect(
			moveConfirmation.getByRole("button", { name: "Cancel", exact: true }),
		).toBeFocused();
		const moveResponse = page.waitForResponse((response) =>
			new URL(response.url()).pathname.endsWith(
				"/rest/v1/rpc/move_user_food_list_items",
			),
		);
		await moveConfirmation
			.getByRole("button", { name: "Move", exact: true })
			.click();
		const moved = await moveResponse;
		const moveResult: unknown = await moved.json();
		expect({
			status: moved.status(),
			count: typeof moveResult === "number" ? moveResult : null,
			errorCode:
				moveResult && typeof moveResult === "object" && "code" in moveResult
					? moveResult.code
					: null,
		}).toEqual({ status: 200, count: 1, errorCode: null });
		await expect
			.poll(async () => ({
				pathname: new URL(page.url()).pathname,
				dialogVisible: await dialog.isVisible(),
			}))
			.toEqual({ pathname: "/ingredients/fridge", dialogVisible: false });

		const supabase = await getAuthenticatedLocalQaDatabaseClient(
			testInfo.parallelIndex,
		);
		await expect
			.poll(async () => {
				const { data, error } = await supabase
					.from("user_food_list_items")
					.select("fdc_id, food, list_type")
					.eq("fdc_id", listMembershipTestFoodId);
				if (error) throw error;
				return data.map((row) => ({
					fdcId: row.fdc_id,
					listType: row.list_type,
					description: (row.food as { description?: unknown }).description,
				}));
			})
			.toEqual([
				{
					fdcId: listMembershipTestFoodId,
					listType: "fridge",
					description: "Manual Entry Membership Product",
				},
			]);
		const { count: customFoodCount, error: customFoodError } = await supabase
			.from("custom_foods")
			.select("id", { count: "exact", head: true })
			.eq("barcode", listMembershipTestBarcode);
		if (customFoodError) throw customFoodError;
		expect(customFoodCount).toBe(0);
	} finally {
		await removeListMembershipTestFood(testInfo.parallelIndex);
	}
});

test("@mobile a reviewed product correction reveals sharing evidence without a validation request", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "mobile-chromium",
		"One phone-sized Chromium project owns the reviewed-update interaction corpus.",
	);
	const baseUrl = new URL(
		String(testInfo.project.use.baseURL ?? "http://localhost:5174"),
	);
	test.skip(
		!["127.0.0.1", "localhost"].includes(baseUrl.hostname),
		"The reviewed-update interaction corpus is restricted to disposable local infrastructure.",
	);

	let shareValidationRequestCount = 0;
	await page.route(
		`**/api/products/barcode/${reviewedUpdateTimingBarcode}/share-validation`,
		async (route) => {
			shareValidationRequestCount += 1;
			await route.continue();
		},
	);

	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);
	const dialog = page.getByRole("dialog", { name: "Type it in" });
	await openMoreFromLabel(dialog);
	const barcodeInput = dialog.getByLabel("UPC / Barcode");
	await barcodeInput.fill(reviewedUpdateTimingBarcode);
	await barcodeInput.press("Tab");
	await expect(
		dialog.getByText(/Roasted Onion & Garlic Pasta Sauce/i),
	).toBeVisible();
	await dialog.getByRole("button", { name: "Autofill" }).click();

	await dialog.getByLabel(/^Total Fat \(g\)/).fill("0");
	await expect(
		dialog.getByText(/You changed package details for this saved ingredient/i),
	).toBeVisible();

	const destination = dialog.getByRole("combobox", {
		name: "Add after saving",
	});
	const destinationListbox = dialog.locator(
		"#custom-ingredient-save-destination-listbox",
	);
	const expectClosedDestination = async () => {
		await expect(destination).toHaveAttribute("aria-expanded", "false");
		await expect(destinationListbox).toHaveAttribute("hidden", "");
		await expect(destinationListbox).toHaveCSS("display", "none");
		expect(
			await destinationListbox.evaluate(
				(element) => element.getClientRects().length,
			),
		).toBe(0);
	};
	await expectClosedDestination();
	await destination.click();
	await expect(destinationListbox).toBeVisible();
	expect(
		await destinationListbox.evaluate(
			(element) => element.getClientRects().length,
		),
	).toBeGreaterThan(0);
	const shoppingOption = destinationListbox.getByRole("option", {
		name: "Shopping List",
		exact: true,
	});
	await expect(shoppingOption).toBeVisible();
	await shoppingOption.click();
	await expect(destination).toContainText("Shopping List");
	await expect(destination).toBeFocused();
	await expectClosedDestination();
	await destination.press("ArrowDown");
	await expect(destinationListbox).toBeVisible();
	await expect(shoppingOption).toHaveAttribute("aria-selected", "true");
	await destination.press("Escape");
	await expectClosedDestination();
	await expect(destination).toBeFocused();
	await expect(dialog).toBeVisible();
	await expect(
		dialog.getByRole("button", { name: "Move to Shopping List" }),
	).toBeEnabled();
	await expect(
		dialog.getByText(/moving it uses the saved version only/i),
	).toBeVisible();

	const shareToggle = dialog.getByLabel("Share with community");
	await shareToggle.click();
	await expect(
		dialog.getByRole("button", { name: "Replace product image" }),
	).toBeVisible();
	await expect(
		dialog.getByLabel("Choose existing front of package"),
	).toHaveCount(0);
	await dialog.getByRole("button", { name: "Replace product image" }).click();
	await expect(
		dialog.getByLabel("Choose existing front of package"),
	).toBeVisible();
	await dialog
		.getByRole("button", { name: "Use existing product image" })
		.click();
	await expect(
		dialog.getByLabel("Choose existing front of package"),
	).toHaveCount(0);
	await expect(
		dialog.getByLabel("Choose existing nutrition facts label"),
	).toBeVisible();
	expect(shareValidationRequestCount).toBe(0);
	await expect(shareToggle).toBeChecked();
	await expect(
		dialog.getByRole("button", { name: "Update and share" }),
	).toBeEnabled();
	await expect(destination).toHaveCount(0);
});

test("manual entry shows one message when its reference catalog response is unavailable", async ({
	page,
}) => {
	const directReferenceTableRequests: string[] = [];
	page.on("request", (request) => {
		if (
			/nutrient_(?:relationship_rules|source_mappings)/u.test(request.url())
		) {
			directReferenceTableRequests.push(request.url());
		}
	});
	await page.route("**/api/manual-entry/reference-data", async (route) => {
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({}),
		});
	});

	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);

	const dialog = page.getByRole("dialog", { name: "Type it in" });
	await dialog.getByLabel("Food name").fill("Reference data regression food");
	await dialog.getByRole("button", { name: "Category" }).click();
	const categorySearch = dialog.getByRole("searchbox", {
		name: "Search categories",
	});
	await categorySearch.fill("protein bar");
	await expect(
		dialog.getByRole("status", { name: "Searching categories" }),
	).toBeHidden({ timeout: 20_000 });
	await dialog
		.getByRole("button", { name: "Protein Bars", exact: true })
		.first()
		.click();
	await dialog.getByLabel("Grams").fill("100");

	await expect(
		dialog.getByText(expectedManualEntryReferenceDataUnavailableMessage),
	).toHaveCount(1);
	await expect(
		dialog.getByText("Nutrition label scanning is unavailable.", {
			exact: false,
		}),
	).toHaveCount(0);
	await expect(
		dialog.getByText("Nutrition validation rules could not be loaded.", {
			exact: false,
		}),
	).toHaveCount(0);
	expect(directReferenceTableRequests).toEqual([]);
});

test("manual barcode entry shows input-bound progress until lookup finishes", async ({
	page,
}) => {
	let markLookupStarted = () => {};
	const lookupStarted = new Promise<void>((resolve) => {
		markLookupStarted = resolve;
	});
	let releaseLookup = () => {};
	const lookupMayFinish = new Promise<void>((resolve) => {
		releaseLookup = resolve;
	});
	await page.route("**/api/products/barcode/04006381333931", async (route) => {
		markLookupStarted();
		await lookupMayFinish;
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({
				status: "not-found",
				barcode: "04006381333931",
			}),
		});
	});

	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);

	const dialog = page.getByRole("dialog", { name: "Type it in" });
	await openMoreFromLabel(dialog);
	const barcodeInput = dialog.getByLabel("UPC / Barcode");
	const loadingFrame = barcodeInput.locator("xpath=parent::span");
	await barcodeInput.fill("4006381333931");

	await expect(loadingFrame).toHaveAttribute("aria-busy", "true");
	await expect(
		loadingFrame.getByRole("status", { name: "Checking barcode sources" }),
	).toBeVisible();

	await lookupStarted;
	releaseLookup();
	await expect(loadingFrame).toHaveAttribute("aria-busy", "false");
	await expect(
		loadingFrame.getByRole("status", { name: "Checking barcode sources" }),
	).toHaveCount(0);
});

test("barcode autofill keeps internal unmapped source nutrition out of user copy and calculations", async ({
	page,
}) => {
	const barcode = "00000000000123";
	await page.route(`**/api/products/barcode/${barcode}`, async (route) => {
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({
				status: "found",
				draft: {
					barcode,
					name: "Future Nutrient Example",
					nameProvenance: "source",
					brandOwner: "Example",
					servingLabel: "100 g reference",
					servingWeightGrams: 100,
					hasSourceServing: false,
					nutrients: [
						{
							nutrientId: 1008,
							nutrientName: "Energy",
							nutrientNumber: "208",
							unitName: "KCAL",
							value: 100,
						},
					],
					nutrientSourceReview: [
						{
							nutrientName: "Future nutrient",
							unitName: "MG",
							amount: 2,
							measurementBasis: {
								kind: "mass",
								quantity: 100,
								unitKey: "g",
							},
							amountPer100g: 2,
							valueStatus: "reported",
							mappingStatus: "unmapped",
							sourceNutrientKey: "future-nutrient",
						},
					],
					reportedNutrientIds: [1008],
					categories: ["Other"],
					resolvedCategory: "Other",
					categoryResolution: {
						categoryOptionId: "other",
						label: "Other",
						sourceValue: "Other",
						confidence: "reviewed",
					},
					source: "open-food-facts",
					sourceKey: "open-food-facts",
					sourceLabel: "Open Food Facts",
					sourceReference: barcode,
				},
			}),
		});
	});

	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);
	const dialog = page.getByRole("dialog", { name: "Type it in" });
	await openMoreFromLabel(dialog);
	await dialog.getByLabel("UPC / Barcode").fill(barcode);
	await dialog.getByLabel("UPC / Barcode").press("Tab");
	await expect(
		dialog.getByText("Future Nutrient Example · Example", { exact: true }),
	).toBeVisible();
	await dialog.getByRole("button", { name: "Autofill" }).click();

	await expect(dialog).toContainText(
		"1 nutrition value was accepted and retained from the source",
	);
	await expect(dialog).not.toContainText("mapping review");
	await expect(dialog).not.toContainText("nutrition calculations");
	await expect(dialog.getByLabel("Calories (kcal)")).toHaveValue("100");
});

const typedServingProducts = [
	{
		name: "Per-100 Granola",
		calories: 250,
		hasSourceServing: false,
		expectedCalories: "75",
	},
	{
		name: "Per-100 Peanut Butter",
		calories: 588,
		hasSourceServing: false,
		expectedCalories: "176.4",
	},
	{
		name: "Per-100 Tomato Sauce",
		calories: 18,
		hasSourceServing: false,
		expectedCalories: "5.4",
	},
	{
		// The control already has a serving, so its values are per serving
		// and typing the same weight again changes nothing.
		name: "Served Crackers",
		calories: 120,
		hasSourceServing: true,
		expectedCalories: "120",
	},
];

const typedServingBarcodes = [
	"00000000040006",
	"00000000040013",
	"00000000040020",
	"00000000040037",
];

for (const [index, product] of typedServingProducts.entries()) {
	test(`a typed 30 g serving ${product.hasSourceServing ? "leaves" : "scales"} ${product.name}`, async ({
		page,
	}) => {
		const barcode = typedServingBarcodes[index];
		await page.route(`**/api/products/barcode/${barcode}`, async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					status: "found",
					draft: {
						barcode,
						name: product.name,
						nameProvenance: "source",
						brandOwner: "Example",
						servingLabel: product.hasSourceServing ? "30 g" : "100 g reference",
						servingWeightGrams: product.hasSourceServing ? 30 : 100,
						hasSourceServing: product.hasSourceServing,
						nutrients: [
							{
								nutrientId: 1008,
								nutrientName: "Energy",
								nutrientNumber: "208",
								unitName: "KCAL",
								value: product.calories,
							},
						],
						reportedNutrientIds: [1008],
						categories: ["Other"],
						resolvedCategory: "Other",
						categoryResolution: {
							categoryOptionId: "other",
							label: "Other",
							sourceValue: "Other",
							confidence: "reviewed",
						},
						source: "open-food-facts",
						sourceKey: "open-food-facts",
						sourceLabel: "Open Food Facts",
						sourceReference: barcode,
					},
				}),
			});
		});

		await page.goto("/ingredients/fridge/manual-entry");
		await waitForAppReady(page);
		const dialog = page.getByRole("dialog", { name: "Type it in" });
		await openMoreFromLabel(dialog);
		await dialog.getByLabel("UPC / Barcode").fill(barcode);
		await dialog.getByLabel("UPC / Barcode").press("Tab");
		await dialog.getByRole("button", { name: "Autofill" }).click();
		const calories = dialog.getByLabel(/^Calories \(kcal\)/);
		await expect(calories).toHaveValue(String(product.calories));

		// Typed one key at a time, as a person would.
		const grams = dialog.getByLabel("Grams");
		await grams.fill("");
		await grams.pressSequentially("30");
		await expect(calories).toHaveValue(product.expectedCalories);

		// A changed weight starts from the product's own values again.
		await grams.fill("60");
		await expect(calories).toHaveValue(
			product.hasSourceServing
				? product.expectedCalories
				: String((product.calories * 60) / 100),
		);
	});
}

test("a source product can save privately without optional photos", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated local Chromium project owns the optional-photo save corpus.",
	);
	const baseUrl = new URL(
		String(testInfo.project.use.baseURL ?? "http://localhost:5174"),
	);
	test.skip(
		!["127.0.0.1", "localhost"].includes(baseUrl.hostname),
		"The optional-photo save corpus is restricted to disposable local infrastructure.",
	);
	const supabase = await getAuthenticatedLocalQaDatabaseClient(
		testInfo.parallelIndex,
	);
	let sharedSubmissionCount = 0;
	await page.route("**/api/intake/v1/product-observations", async (route) => {
		sharedSubmissionCount += 1;
		await route.abort();
	});

	let releaseShareValidation!: () => void;
	const shareValidationReleased = new Promise<void>((resolve) => {
		releaseShareValidation = resolve;
	});
	await page.route(
		`**/api/products/barcode/${optionalPhotoProductBarcode}/share-validation`,
		async (route) => {
			await shareValidationReleased;
			const response = await route.fetch();
			const result = (await response.json()) as Record<string, unknown>;
			await route.fulfill({
				response,
				contentType: "application/json",
				body: JSON.stringify({
					...result,
					defaultSharingAllowed: true,
					requiresCatalogEvidence: false,
				}),
			});
		},
	);
	const openProductAtShare = async () => {
		await page.goto("/ingredients/fridge/manual-entry");
		await waitForAppReady(page);
		const dialog = page.getByRole("dialog", { name: "Type it in" });
		await openMoreFromLabel(dialog);
		const barcodeInput = dialog.getByLabel("UPC / Barcode");
		await barcodeInput.fill(optionalPhotoProductBarcode);
		await barcodeInput.press("Tab");
		await expect(
			dialog.getByText("Caramel Rice Crisps · Quaker", { exact: true }),
		).toBeVisible();
		await dialog.getByRole("button", { name: "Autofill" }).click();
		// Calories is required for every save, and the product fills it in.
		await expect(dialog.getByLabel(/^Calories \(kcal\)/)).toHaveValue(/^110/);
		return dialog;
	};

	await cleanUpOptionalPhotoProduct(testInfo.parallelIndex);
	try {
		const dialog = await openProductAtShare();
		const frontPhotoInput = dialog.getByLabel(
			"Choose existing front of package",
		);
		await expect(frontPhotoInput).toBeVisible();
		await expect(frontPhotoInput).not.toHaveAttribute("required", "");
		await expect(dialog.getByLabel("Nutrition facts label")).toHaveCount(0);
		await expect(dialog.getByLabel("Barcode", { exact: true })).toHaveCount(0);

		const savePrivately = dialog.getByRole("button", {
			name: "Save just for me",
		});
		const saveAndShare = dialog.getByRole("button", {
			name: "Save and share",
		});
		const privateShareToggle = dialog.getByLabel("Share with community");
		// Sharing starts on by default after a barcode check that is held here;
		// saving must wait for its answer instead of saving under a choice it may
		// change. Both saves already sit in their places, and both wait.
		await expect(
			dialog.getByText("Checking this barcode before sharing").first(),
		).toBeVisible();
		await expect(savePrivately).toBeDisabled();
		await expect(saveAndShare).toBeDisabled();
		releaseShareValidation();
		await expect(privateShareToggle).toBeChecked();
		await expect(saveAndShare).toBeEnabled();

		// A private save stays one tap while sharing is on.
		await savePrivately.click();
		await expect(dialog).toBeHidden();

		const { data: privateFoods, error: privateFoodError } = await supabase
			.from("custom_foods")
			.select("food")
			.eq("barcode", optionalPhotoProductBarcode);
		if (privateFoodError) throw privateFoodError;
		expect(privateFoods).toHaveLength(1);
		expect(sharedSubmissionCount).toBe(0);
		const savedNutrients =
			(
				privateFoods?.[0]?.food as {
					foodNutrients?: { nutrientId: number; value: number }[];
				}
			).foodNutrients ?? [];
		expect(savedNutrients).toHaveLength(17);
		const savedValuesByNutrientId = new Map(
			savedNutrients.map((nutrient) => [nutrient.nutrientId, nutrient.value]),
		);
		expect(savedValuesByNutrientId.get(1087)).toBeCloseTo((10 / 28) * 100);
		expect(savedValuesByNutrientId.get(1089)).toBeCloseTo((0.4 / 28) * 100);
		expect(savedValuesByNutrientId.get(1092)).toBeCloseTo((60 / 28) * 100);
		expect(savedValuesByNutrientId.get(1114)).toBe(0);
	} finally {
		await cleanUpOptionalPhotoProduct(testInfo.parallelIndex);
	}
});

test("both saves keep their names and places when the sharing check answers", async ({
	page,
}) => {
	await page.route(
		`**/api/products/barcode/${optionalPhotoProductBarcode}`,
		async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify(optionalPhotoProductLookupResponse),
			});
		},
	);
	// The default sharing check is held, so the test decides when it answers.
	let answerSharingCheck!: () => void;
	const sharingCheckAnswered = new Promise<void>((resolve) => {
		answerSharingCheck = resolve;
	});
	await page.route(
		`**/api/products/barcode/${optionalPhotoProductBarcode}/share-validation`,
		async (route) => {
			await sharingCheckAnswered;
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					...optionalPhotoProductLookupResponse,
					status: "matched",
					defaultSharingAllowed: true,
					requiresCatalogEvidence: false,
				}),
			});
		},
	);

	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);
	const dialog = page.getByRole("dialog", { name: "Type it in" });
	await openMoreFromLabel(dialog);
	const barcodeInput = dialog.getByLabel("UPC / Barcode");
	await barcodeInput.fill(optionalPhotoProductBarcode);
	await barcodeInput.press("Tab");
	await expect(
		dialog.getByText("Caramel Rice Crisps · Quaker", { exact: true }),
	).toBeVisible();
	await dialog.getByRole("button", { name: "Autofill" }).click();
	await expect(dialog.getByLabel(/^Calories \(kcal\)/)).toHaveValue(/^110/);
	await expect(
		dialog.getByText("Checking this barcode before sharing").first(),
	).toBeVisible();

	const saveAndShare = dialog.getByRole("button", { name: "Save and share" });
	const savePrivately = dialog.getByRole("button", {
		name: "Save just for me",
	});
	const readSavePlaces = async () => ({
		share: await saveAndShare.boundingBox(),
		private: await savePrivately.boundingBox(),
	});

	// While the answer is held, both saves wait in the places they keep.
	await expect(saveAndShare).toBeDisabled();
	await expect(savePrivately).toBeDisabled();
	const placesWhileChecking = await readSavePlaces();
	expect(placesWhileChecking.share).not.toBeNull();
	expect(placesWhileChecking.private).not.toBeNull();

	answerSharingCheck();
	await expect(dialog.getByLabel("Share with community")).toBeChecked();
	await expect(saveAndShare).toBeEnabled();
	await expect(savePrivately).toBeEnabled();
	// The answer made both saves ready. It renamed and moved nothing, so a
	// press aimed at either save lands on the same save.
	expect(await readSavePlaces()).toEqual(placesWhileChecking);
});

test("a UK pack's carbohydrate is entered as printed and saved with the total worked out", async ({
	page,
}, testInfo) => {
	const barcode = "05000168001142";
	const nutrient = (
		nutrientId: number,
		nutrientName: string,
		nutrientNumber: string,
		value: number,
		extra: Record<string, string> = {},
	) => ({
		nutrientId,
		nutrientName,
		nutrientNumber,
		unitName: nutrientId === 1008 ? "KCAL" : nutrientId === 1093 ? "MG" : "G",
		value,
		...extra,
	});
	await page.route(`**/api/products/barcode/${barcode}`, async (route) => {
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({
				status: "found",
				draft: {
					barcode,
					name: "Oat Biscuits",
					nameProvenance: "source",
					brandOwner: "Example",
					servingLabel: "100 g",
					servingWeightGrams: 100,
					hasSourceServing: true,
					// What the lookup returns for a product sold in the United Kingdom:
					// the pack's carbohydrate without fibre, and the total derived from it.
					nutrients: [
						nutrient(1008, "Calories", "208", 335),
						nutrient(1004, "Total Fat", "204", 5),
						nutrient(799001, "Carbohydrate", "CHOAVL", 60),
						nutrient(1079, "Dietary Fiber", "291", 8),
						nutrient(1003, "Protein", "203", 7),
						nutrient(1093, "Sodium", "307", 300),
						nutrient(1005, "Total Carbohydrate", "205", 68, {
							valueOrigin: "derived",
							valueStatus: "derived",
							derivationMethod: "available-carbohydrate-plus-fibre",
						}),
					],
					reportedNutrientIds: [1008, 1004, 799001, 1079, 1003, 1093],
					categories: ["cereal grains and pasta"],
					categoryOptionId: "qa-grains",
					resolvedCategory: "Cereal Grains and Pasta",
					categoryResolution: {
						categoryOptionId: "qa-grains",
						label: "Cereal Grains and Pasta",
						sourceValue: "cereal grains and pasta",
						confidence: "exact",
					},
					source: "open-food-facts",
					sourceKey: "open-food-facts",
					sourceLabel: "Open Food Facts",
					sourceReference: barcode,
					sourceMetadata: { carbohydrateLabelBasis: "without-fibre" },
				},
			}),
		});
	});

	// The share check looks the barcode up with the live providers; the answer is
	// fixed here so the save never waits on them.
	await page.route(
		`**/api/products/barcode/${barcode}/share-validation`,
		async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					status: "not-found",
					barcode,
					requiresCatalogEvidence: true,
				}),
			});
		},
	);

	const savesTheProduct = testInfo.project.name === "desktop-chromium";
	if (savesTheProduct)
		await cleanUpOptionalPhotoProduct(testInfo.parallelIndex, barcode);
	try {
		await page.goto("/ingredients/fridge/manual-entry");
		await waitForAppReady(page);
		const dialog = page.getByRole("dialog", { name: "Type it in" });
		await openMoreFromLabel(dialog);
		const barcodeInput = dialog.getByLabel("UPC / Barcode");
		await barcodeInput.fill(barcode);
		await barcodeInput.press("Tab");
		await expect(
			dialog.getByText("Oat Biscuits · Example", { exact: true }),
		).toBeVisible();
		await dialog.getByRole("button", { name: "Autofill" }).click();

		// The form reads as the pack does: one carbohydrate field, holding the
		// printed figure, where Total Carbohydrates would be.
		const carbohydrate = dialog.getByLabel(/^Carbohydrate \(g\)/);
		await expect(carbohydrate).toHaveValue("60");
		await expect(dialog.getByLabel(/^Total Carbohydrates/)).toHaveCount(0);
		await expect(dialog.getByLabel(/^Calories \(kcal\)/)).toHaveValue("335");

		// Sugars are checked against the printed figure, not the total with fibre.
		await dialog
			.locator("summary")
			.filter({ hasText: /^\s*Carbohydrate details/ })
			.click();
		const sugars = dialog.getByLabel(/^Total Sugars \(g\)/);
		const sugarsAboveCarbohydrate = dialog.getByText(
			/sugars cannot exceed carbohydrate/i,
		);
		const savePrivately = dialog.getByRole("button", {
			name: "Save just for me",
		});
		await sugars.fill("65");
		await sugars.press("Tab");
		// The check speaks when the person tries to save, and the save is refused.
		await savePrivately.click();
		await expect(sugarsAboveCarbohydrate.first()).toBeVisible();
		await expect(dialog).toBeVisible();
		await sugars.fill("20");
		await sugars.press("Tab");
		await expect(sugarsAboveCarbohydrate).toHaveCount(0);

		if (!savesTheProduct) return;
		await carbohydrate.fill("55");
		await carbohydrate.press("Tab");
		await savePrivately.click();
		await expect(dialog).toBeHidden();

		const supabase = await getAuthenticatedLocalQaDatabaseClient(
			testInfo.parallelIndex,
		);
		const { data: savedFoods, error } = await supabase
			.from("custom_foods")
			.select("food")
			.eq("barcode", barcode);
		if (error) throw error;
		expect(savedFoods).toHaveLength(1);
		const saved = new Map(
			(
				(
					savedFoods?.[0]?.food as {
						foodNutrients?: {
							nutrientId: number;
							value: number;
							valueStatus?: string;
						}[];
					}
				).foodNutrients ?? []
			).map((item) => [item.nutrientId, item]),
		);
		expect(saved.get(799001)?.value).toBe(55);
		expect(saved.get(1079)?.value).toBe(8);
		expect(saved.get(1005)).toMatchObject({
			value: 63,
			valueStatus: "derived",
		});
	} finally {
		if (savesTheProduct)
			await cleanUpOptionalPhotoProduct(testInfo.parallelIndex, barcode);
	}
});

test("an optional source product photo enters moderation", async ({
	page,
}, testInfo) => {
	testInfo.setTimeout(75_000);
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated local Chromium project owns the optional-photo moderation corpus.",
	);
	const baseUrl = new URL(
		String(testInfo.project.use.baseURL ?? "http://localhost:5174"),
	);
	test.skip(
		!["127.0.0.1", "localhost"].includes(baseUrl.hostname),
		"The optional-photo moderation corpus is restricted to disposable local infrastructure.",
	);
	let intakeRequestBody: Buffer | null = null;
	let intakeRequestCount = 0;
	await page.route(
		`**/api/products/barcode/${optionalPhotoProductBarcode}`,
		async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify(optionalPhotoProductLookupResponse),
			});
		},
	);
	await page.route(
		`**/api/products/barcode/${optionalPhotoProductBarcode}/share-validation`,
		async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					...optionalPhotoProductLookupResponse,
					status: "matched",
					defaultSharingAllowed: true,
					requiresCatalogEvidence: false,
				}),
			});
		},
	);
	await page.route("**/api/intake/v1/product-observations", async (route) => {
		intakeRequestCount += 1;
		intakeRequestBody = route.request().postDataBuffer();
		await route.fulfill({
			status: 201,
			contentType: "application/json",
			body: JSON.stringify({
				status: "pending",
				message:
					"The ingredient was saved privately. The product image is waiting for moderator review before it can be shared.",
				evidenceAccepted: true,
			}),
		});
	});

	await cleanUpOptionalPhotoProduct(testInfo.parallelIndex);
	try {
		await page.goto("/ingredients/fridge/manual-entry");
		await waitForAppReady(page);
		const dialog = page.getByRole("dialog", { name: "Type it in" });
		await openMoreFromLabel(dialog);
		const barcodeInput = dialog.getByLabel("UPC / Barcode");
		await barcodeInput.fill(optionalPhotoProductBarcode);
		await barcodeInput.press("Tab");
		await expect(
			dialog.getByText("Caramel Rice Crisps · Quaker", { exact: true }),
		).toBeVisible();
		await dialog.getByRole("button", { name: "Autofill" }).click();
		const publicShareToggle = dialog.getByLabel("Share with community");
		await expect(publicShareToggle).toBeChecked({ timeout: 30_000 });

		const { default: sharp } = await import("sharp");
		const responsivePlacementPhoto = await sharp({
			create: {
				width: 128,
				height: 128,
				channels: 3,
				background: { r: 224, g: 235, b: 218 },
			},
		})
			.jpeg({ quality: 80 })
			.toBuffer();
		await dialog.getByLabel("Choose existing front of package").setInputFiles({
			name: "caramel-rice-crisps-front.jpg",
			mimeType: "image/jpeg",
			buffer: responsivePlacementPhoto,
		});
		await expect(
			dialog.getByText(/caramel-rice-crisps-front\.jpg/),
		).toBeVisible();
		await expect(publicShareToggle).toBeChecked();
		const addButton = dialog.getByRole("button", { name: "Save and share" });
		await expect(addButton).toBeEnabled({ timeout: 2_000 });
		await addButton.click();
		await expect.poll(() => intakeRequestCount).toBe(1);

		expect(intakeRequestBody).not.toBeNull();
		const multipartBody = intakeRequestBody!.toString("latin1");
		expect(multipartBody).toContain(
			'name="frontPhoto"; filename="caramel-rice-crisps-front.jpg"',
		);
		expect(multipartBody).not.toContain('name="nutritionPhoto"');
		expect(multipartBody).not.toContain('name="barcodePhoto"');
		expect(multipartBody).not.toContain('name="reviewFlags"');

		const publicProductResponse = await page.request.get(
			`/api/v1/products/${optionalPhotoProductBarcode}`,
		);
		expect(publicProductResponse.status()).toBe(404);
	} finally {
		await cleanUpOptionalPhotoProduct(testInfo.parallelIndex);
	}
});

test("@desktop @mobile @compatibility front-photo upload stays responsive before optional placement", async ({
	page,
}, testInfo) => {
	test.skip(
		![
			"desktop-chromium",
			"desktop-firefox",
			"desktop-webkit",
			"mobile-chromium",
			"mobile-webkit",
		].includes(testInfo.project.name),
		"Maintained desktop and phone-sized projects own this responsiveness check.",
	);
	await page.route(
		`**/api/products/barcode/${optionalPhotoProductBarcode}/share-validation`,
		async (route) => {
			const response = await route.fetch();
			const result = (await response.json()) as Record<string, unknown>;
			await route.fulfill({
				response,
				contentType: "application/json",
				body: JSON.stringify({
					...result,
					defaultSharingAllowed: true,
					requiresCatalogEvidence: false,
				}),
			});
		},
	);

	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);
	const dialog = page.getByRole("dialog", { name: "Type it in" });
	await openMoreFromLabel(dialog);
	const barcodeInput = dialog.getByLabel("UPC / Barcode");
	await barcodeInput.fill(optionalPhotoProductBarcode);
	await barcodeInput.press("Tab");
	await expect(
		dialog.getByText("Caramel Rice Crisps · Quaker", { exact: true }),
	).toBeVisible();
	await dialog.getByRole("button", { name: "Autofill" }).click();
	const shareToggle = dialog.getByLabel("Share with community");
	await expect(shareToggle).toBeChecked({ timeout: 30_000 });

	const { default: sharp } = await import("sharp");
	const responsivePlacementPhoto = await sharp({
		create: {
			width: 4032,
			height: 3024,
			channels: 3,
			background: { r: 224, g: 235, b: 218 },
			noise: { type: "gaussian", mean: 128, sigma: 32 },
		},
	})
		.jpeg({ quality: 85, chromaSubsampling: "4:2:0" })
		.toBuffer();
	expect(responsivePlacementPhoto.byteLength).toBeGreaterThan(5_000_000);
	const destinationResponsiveness = page.evaluate(
		() =>
			new Promise<{
				destinationOpenMilliseconds: number;
				maximumFrameGapMilliseconds: number;
			}>((resolve, reject) => {
				const input = document.querySelector<HTMLInputElement>(
					'#custom-product-front-photo-library[type="file"]',
				);
				if (!input) {
					reject(new Error("Share photo or destination control was not found"));
					return;
				}
				input.addEventListener(
					"change",
					() => {
						const startedAt = performance.now();
						let lastFrameAt = startedAt;
						let maximumFrameGapMilliseconds = 0;
						let destinationOpenMilliseconds: number | null = null;
						let destinationClickAt: number | null = null;
						let previewFinished = false;
						const finishIfReady = () => {
							if (!previewFinished || destinationOpenMilliseconds === null)
								return;
							resolve({
								destinationOpenMilliseconds,
								maximumFrameGapMilliseconds,
							});
						};
						const observeFrames = (now: number) => {
							maximumFrameGapMilliseconds = Math.max(
								maximumFrameGapMilliseconds,
								now - lastFrameAt,
							);
							lastFrameAt = now;
							previewFinished = Array.from(
								document.querySelectorAll("button"),
							).some((button) =>
								button.textContent?.includes("Place automatically"),
							);
							if (destinationClickAt === null && now - startedAt >= 500) {
								const destination = document.getElementById(
									"custom-ingredient-save-destination",
								) as HTMLButtonElement | null;
								if (!destination) {
									reject(
										new Error(
											"Destination control was unavailable after upload",
										),
									);
									return;
								}
								destinationClickAt = now;
								destination.click();
							}
							if (destinationClickAt !== null) {
								const listbox = document.getElementById(
									"custom-ingredient-save-destination-listbox",
								);
								const listboxStyle = listbox ? getComputedStyle(listbox) : null;
								if (
									destinationOpenMilliseconds === null &&
									listbox?.getAttribute("aria-hidden") === "false" &&
									listboxStyle?.display !== "none" &&
									listboxStyle?.visibility !== "hidden" &&
									listboxStyle?.opacity !== "0"
								) {
									destinationOpenMilliseconds = now - destinationClickAt;
								}
							}
							finishIfReady();
							if (!previewFinished || destinationOpenMilliseconds === null)
								requestAnimationFrame(observeFrames);
						};
						requestAnimationFrame(observeFrames);
					},
					{ capture: true, once: true },
				);
			}),
	);
	await dialog.getByLabel("Choose existing front of package").setInputFiles({
		name: "mobile-front-photo.jpg",
		mimeType: "image/jpeg",
		buffer: responsivePlacementPhoto,
	});
	const responsiveness = await destinationResponsiveness;
	await expect(
		dialog.getByRole("button", { name: "Save and share" }),
	).toBeEnabled();
	await expect(
		dialog.getByRole("button", { name: "Place automatically" }),
	).toBeEnabled();
	await expect(
		dialog.getByRole("button", { name: "Stop automatic placement" }),
	).toHaveCount(0);
	const destination = dialog.getByRole("combobox", {
		name: "Add after saving",
	});
	const fridgeOption = page.getByRole("option", { name: "Fridge" });
	await expect(fridgeOption).toBeVisible();
	await testInfo.attach("manual-entry-large-photo-responsiveness", {
		body: JSON.stringify(responsiveness, null, 2),
		contentType: "application/json",
	});
	await fridgeOption.evaluate((element) =>
		(element as HTMLButtonElement).click(),
	);
	await expect(destination).toHaveAttribute("aria-expanded", "false");
	const scrollRegion = dialog.locator(".bottom-sheet__content");
	await scrollRegion.evaluate((element) =>
		element.scrollTo(0, element.scrollHeight),
	);
	await expect
		.poll(() => scrollRegion.evaluate((element) => element.scrollTop))
		.toBeGreaterThan(0);

	// Both saves stay reachable under the long photo section.
	await expect(
		dialog.getByRole("button", { name: "Save just for me" }),
	).toBeInViewport();
});

test("@compatibility Place automatically frames a fresh front photo with the reader BlendCalc serves", async ({
	page,
}) => {
	await page.addInitScript(() => {
		const violations: string[] = [];
		Object.defineProperty(window, "__policyViolations", { value: violations });
		document.addEventListener("securitypolicyviolation", (event) => {
			violations.push(`${event.effectiveDirective} ${event.blockedURI}`);
		});
	});
	await page.route(
		`**/api/products/barcode/${optionalPhotoProductBarcode}/share-validation`,
		async (route) => {
			const response = await route.fetch();
			const result = (await response.json()) as Record<string, unknown>;
			await route.fulfill({
				response,
				contentType: "application/json",
				body: JSON.stringify({
					...result,
					defaultSharingAllowed: true,
					requiresCatalogEvidence: false,
				}),
			});
		},
	);

	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);
	const dialog = page.getByRole("dialog", { name: "Type it in" });
	await openMoreFromLabel(dialog);
	const barcodeInput = dialog.getByLabel("UPC / Barcode");
	await barcodeInput.fill(optionalPhotoProductBarcode);
	await barcodeInput.press("Tab");
	await expect(
		dialog.getByText("Caramel Rice Crisps · Quaker", { exact: true }),
	).toBeVisible();
	await dialog.getByRole("button", { name: "Autofill" }).click();
	await expect(dialog.getByLabel("Share with community")).toBeChecked({
		timeout: 30_000,
	});

	// A package front drawn by the browser under test, with the product's own name.
	const frontPhoto = await page.evaluate(async () => {
		const canvas = document.createElement("canvas");
		canvas.width = 1200;
		canvas.height = 900;
		const context = canvas.getContext("2d");
		if (!context) throw new Error("Canvas drawing is unavailable.");
		context.fillStyle = "#f4efe3";
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.fillStyle = "#1f2933";
		context.textAlign = "center";
		context.textBaseline = "middle";
		context.font = "bold 72px sans-serif";
		context.fillText("QUAKER", 600, 300);
		context.font = "bold 88px sans-serif";
		context.fillText("Caramel Rice Crisps", 600, 480);
		const photo = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, "image/jpeg", 0.92),
		);
		if (!photo) throw new Error("The photo could not be encoded.");
		return Array.from(new Uint8Array(await photo.arrayBuffer()));
	});
	await dialog.getByLabel("Choose existing front of package").setInputFiles({
		name: "caramel-rice-crisps-front.jpg",
		mimeType: "image/jpeg",
		buffer: Buffer.from(frontPhoto),
	});
	const placeAutomatically = dialog.getByRole("button", {
		name: "Place automatically",
	});
	await expect(placeAutomatically).toBeEnabled({ timeout: 15_000 });

	await placeAutomatically.click();

	await expect(
		dialog.getByText(
			"We found the product label and placed it in the card. You can fine-tune it before saving.",
		),
	).toBeVisible({ timeout: 20_000 });
	await expect(
		dialog.getByText(/couldn't load this photo for automatic placement/),
	).toHaveCount(0);
	expect(
		await page.evaluate(
			() =>
				(window as unknown as { __policyViolations: string[] })
					.__policyViolations,
		),
	).toEqual([]);
});

test("regulated alcohol lookup keeps sparse nutrition honest", async ({
	page,
}) => {
	await page.route(
		/\/api\/products\/barcode\/(?:850027056715|00850027056715)$/,
		async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					status: "found",
					draft: {
						barcode: "00850027056715",
						name: "Straightaway Espresso Martini",
						nameProvenance: "source",
						brandOwner: "Straightaway",
						servingLabel: "100 g",
						servingWeightGrams: 100,
						hasSourceServing: false,
						nutrients: [],
						reportedNutrientIds: [],
						categories: ["Cocktails"],
						resolvedCategory: "Other",
						categoryResolution: {
							categoryOptionId: "other",
							label: "Other",
							sourceValue: "Cocktails",
							confidence: "reviewed",
						},
						packageQuantity: {
							label: "100 mL",
							amount: 100,
							unit: "mL",
						},
						alcoholByVolume: {
							percent: 20,
							valueStatus: "reported",
							basis: "volume-percent",
							sourceUnit: "% ABV",
						},
						regulatoryDisclosure: {
							profileKey: "us-ttb-alcohol-beverage-v1",
							evidenceStatus: "source-reported",
						},
						source: "cola-cloud",
						sourceLabel: "COLA Cloud",
						sourceReference: "24134001000441",
					},
				}),
			});
		},
	);

	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);

	const dialog = page.getByRole("dialog", { name: "Type it in" });
	await openMoreFromLabel(dialog);
	const barcodeInput = dialog.getByLabel("UPC / Barcode");
	await barcodeInput.fill("850027056715");
	await barcodeInput.press("Tab");
	await expect(
		dialog.getByText("Straightaway Espresso Martini · Straightaway"),
	).toBeVisible();
	await dialog.getByRole("button", { name: "Autofill" }).click();
	await expect(dialog.getByLabel("Food name")).toHaveValue(
		"Straightaway Espresso Martini",
	);

	await expect(dialog.getByLabel("Label format optional")).toHaveText(
		"Alcohol beverage label",
	);
	await expect(dialog.getByLabel("Alcohol by volume (%) *")).toHaveValue("20");
	await expect(dialog.getByLabel("Grams")).toHaveValue("");
	await expect(
		dialog.getByText("No package serving was reported"),
	).toBeVisible();

	await expect(
		dialog.getByText(/legally omit standard nutrition/i),
	).toBeVisible();
	await expect(dialog.getByLabel("Calories (kcal)")).not.toHaveAttribute(
		"aria-required",
		"true",
	);
	// Nothing was reported, so nothing is filled in as a zero.
	await expect(dialog.getByLabel("Calories (kcal)")).toHaveValue("");
});

test("the DB-backed category picker searches, selects, and restores focus", async ({
	page,
}) => {
	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);

	const dialog = page.getByRole("dialog", { name: "Type it in" });
	await dialog.getByLabel("Food name").fill("Playwright lentil bowl");
	const categoryTrigger = dialog.getByRole("button", { name: "Category" });
	await expect(categoryTrigger).toBeEnabled();
	await categoryTrigger.click();

	const categorySearch = dialog.getByRole("searchbox", {
		name: "Search categories",
	});
	await expect(categorySearch).toBeFocused();
	await categorySearch.fill("legume");
	await expect(
		dialog.getByRole("status", { name: "Searching categories" }),
	).toBeHidden({ timeout: 20_000 });
	const categoryResult = dialog
		.getByRole("button", { name: /Legumes and Legume Products/i })
		.first();
	await expect(categoryResult).toBeVisible();
	await categoryResult.click();
	await expect(categoryTrigger).toContainText(/Legumes and Legume Products/i);
	await expect(categoryTrigger).toBeFocused();

	await categoryTrigger.click();
	await page.keyboard.press("Escape");
	await expect(categoryTrigger).toHaveAttribute("aria-expanded", "false");
	await expect(categoryTrigger).toBeFocused();
});

test("the category picker remains keyboard-operable and unclipped at 200% zoom", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"The deterministic 200%-zoom reflow check runs once in Chromium.",
	);
	let releaseCategoryRequests = () => {};
	const categoryRequestsMayContinue = new Promise<void>((resolve) => {
		releaseCategoryRequests = resolve;
	});
	const heldProductNames = new Set<string>();
	const pendingRoutes = new Set<Promise<void>>();
	const categoryRoutePattern = "**/api/food-categories?**";
	const holdCategoryLookup = async (route: Route) => {
		let finishRoute = () => {};
		const finished = new Promise<void>((resolve) => {
			finishRoute = resolve;
		});
		pendingRoutes.add(finished);
		try {
			const parameters = new URL(route.request().url()).searchParams;
			// Changing the food name cancels the initial lookup. Keep every
			// replacement lookup pending too, until the assertion releases it.
			if (!parameters.get("query")) {
				heldProductNames.add(parameters.get("productName") ?? "");
				await categoryRequestsMayContinue;
			}
			await route.continue();
		} finally {
			finishRoute();
			pendingRoutes.delete(finished);
		}
	};
	await page.route(categoryRoutePattern, holdCategoryLookup);
	try {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto("/ingredients/fridge/manual-entry");
		await waitForAppReady(page);
		await page.evaluate(() => {
			document.documentElement.style.zoom = "2";
		});

		const dialog = page.getByRole("dialog", { name: "Type it in" });
		await openMoreFromLabel(dialog);
		const foodName = dialog.getByLabel("Food name");
		await foodName.fill("Chocolate Dough Protein Bar");
		await expect
			.poll(() => heldProductNames.has("Chocolate Dough Protein Bar"))
			.toBe(true);
		const categoryTrigger = dialog.getByRole("button", { name: "Category" });
		await expect(categoryTrigger).toHaveCount(1);
		await expect(categoryTrigger).toHaveAttribute("aria-busy", "true");
		await expect(categoryTrigger.locator(".loading-spinner")).toHaveCount(1);
		await expect(categoryTrigger).toBeDisabled();
		// A second replacement must not escape the fixture's pending-request gate.
		await foodName.fill("Chocolate Dough Protein Bar Vanilla");
		await expect
			.poll(() => heldProductNames.has("Chocolate Dough Protein Bar Vanilla"))
			.toBe(true);
		await expect(categoryTrigger).toHaveAttribute("aria-busy", "true");
		await expect(categoryTrigger.locator(".loading-spinner")).toHaveCount(1);
		await expect(categoryTrigger).toBeDisabled();
		releaseCategoryRequests();
		await expect(categoryTrigger).toBeEnabled();
		await expect(categoryTrigger).toHaveAttribute("aria-expanded", "false");
		await foodName.focus();
		await page.keyboard.press("Tab");
		await expect(categoryTrigger).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(categoryTrigger).toHaveAttribute("aria-expanded", "true");

		const categorySearch = dialog.getByRole("searchbox", {
			name: "Search categories",
		});
		await expect(categorySearch).toBeFocused();
		await categorySearch.fill("protein bar");
		await expect(
			dialog.getByRole("status", { name: "Searching categories" }),
		).toBeHidden({ timeout: 20_000 });
		const categoryResult = dialog
			.getByRole("button", { name: "Protein Bars", exact: true })
			.first();
		await expect(categoryResult).toBeVisible();
		await page.keyboard.press("Tab");
		await expect(categoryResult).toBeFocused();
		const categoryResultBounds = await categoryResult.boundingBox();
		expect(categoryResultBounds).not.toBeNull();
		expect(categoryResultBounds!.height).toBeGreaterThanOrEqual(88);
		await page.keyboard.press("Enter");
		await expect(categoryTrigger).toContainText("Protein Bars");
		await expect(categoryTrigger).toBeFocused();

		await page.keyboard.press("Enter");
		await page.keyboard.press("Escape");
		await expect(categoryTrigger).toHaveAttribute("aria-expanded", "false");
		await expect(categoryTrigger).toBeFocused();

		await page.keyboard.press("Enter");
		await expect(categorySearch).toBeFocused();
		const pickerPanel = dialog.locator(".food-category-picker__panel");
		const pickerControls = [categoryTrigger, categorySearch];
		for (const control of pickerControls) {
			const bounds = await control.boundingBox();
			expect(bounds).not.toBeNull();
			expect(bounds!.height).toBeGreaterThanOrEqual(88);
		}
		const pickerLayout = await pickerPanel.evaluate((panel) => {
			const panelBounds = panel.getBoundingClientRect();
			const controls = Array.from(
				panel.querySelectorAll<HTMLElement>("input, button"),
			).map((control) => {
				const bounds = control.getBoundingClientRect();
				return {
					left: bounds.left,
					right: bounds.right,
				};
			});
			const textBlocks = Array.from(
				panel.querySelectorAll<HTMLElement>("h3, small, p, button"),
			)
				.filter(
					(element) =>
						!element.classList.contains("sr-only") &&
						element.getClientRects().length > 0 &&
						element.clientWidth > 1,
				)
				.map((element) => ({
					clientWidth: element.clientWidth,
					scrollWidth: element.scrollWidth,
				}));
			return {
				controls,
				documentClientWidth: document.documentElement.clientWidth,
				documentScrollWidth: document.documentElement.scrollWidth,
				panelLeft: panelBounds.left,
				panelRight: panelBounds.right,
				textBlocks,
			};
		});
		expect(pickerLayout.documentScrollWidth).toBeLessThanOrEqual(
			pickerLayout.documentClientWidth,
		);
		for (const control of pickerLayout.controls) {
			expect(control.left).toBeGreaterThanOrEqual(pickerLayout.panelLeft - 1);
			expect(control.right).toBeLessThanOrEqual(pickerLayout.panelRight + 1);
		}
		for (const textBlock of pickerLayout.textBlocks) {
			expect(textBlock.scrollWidth).toBeLessThanOrEqual(
				textBlock.clientWidth + 1,
			);
		}
	} finally {
		releaseCategoryRequests();
		await Promise.all(pendingRoutes);
		await page.unroute(categoryRoutePattern, holdCategoryLookup);
	}
});

test("manual entry renders every approved DB nutrient group and field", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"The complete DB-to-browser nutrient catalog comparison runs once in Chromium.",
	);
	const baseUrl = new URL(
		String(testInfo.project.use.baseURL ?? "http://localhost:5174"),
	);
	test.skip(
		!["127.0.0.1", "localhost"].includes(baseUrl.hostname),
		"The authoritative catalog comparison is restricted to disposable local infrastructure.",
	);

	const supabase = await getAuthenticatedLocalQaDatabaseClient(
		testInfo.parallelIndex,
	);
	const nutrientCatalog =
		await readApprovedManualEntryNutrientCatalog(supabase);

	expect(nutrientCatalog.macros).toHaveLength(3);
	expect(nutrientCatalog.extended).toHaveLength(7);
	expect(nutrientCatalog.macros.flatMap((group) => group.fields)).toHaveLength(
		13,
	);
	expect(
		nutrientCatalog.extended.flatMap((group) => group.fields),
	).toHaveLength(55);

	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);
	const dialog = page.getByRole("dialog", { name: "Type it in" });
	await dialog.getByLabel("Food name").fill("DB Nutrient Group Test");
	await dialog.getByRole("button", { name: "Category" }).click();
	const categorySearch = dialog.getByRole("searchbox", {
		name: "Search categories",
	});
	await categorySearch.fill("protein bar");
	await expect(
		dialog.getByRole("status", { name: "Searching categories" }),
	).toBeHidden({ timeout: 20_000 });
	await dialog
		.getByRole("button", { name: "Protein Bars", exact: true })
		.first()
		.click();
	await dialog.getByLabel("Grams").fill("100");
	// The first screen holds only the group a save depends on; the rest of the
	// label waits, collapsed, under More from the label.
	const isCoreGroup = (group: (typeof nutrientCatalog.macros)[number]) =>
		group.fields.some(
			(field) => field.required || field.requiredForPrivateSave,
		);
	const coreGroups = nutrientCatalog.macros
		.filter(isCoreGroup)
		.map((group) => ({
			// A single always-open group needs no heading of its own.
			title: "",
			fields: group.fields.map((field) => ({
				...field,
				required: field.requiredForPrivateSave,
			})),
		}));
	const moreGroups = [
		...nutrientCatalog.macros.filter((group) => !isCoreGroup(group)),
		...nutrientCatalog.extended,
	].map((group) => ({
		...group,
		fields: group.fields.map((field) => ({ ...field, required: false })),
	}));
	expect(coreGroups).toHaveLength(1);
	expect(
		coreGroups
			.flatMap((group) => group.fields)
			.filter((field) => field.required)
			.map((field) => field.label),
	).toEqual(["Calories (kcal)"]);

	const coreSection = dialog.locator('[data-manual-entry-section="macros"]');
	const moreSection = dialog.locator('[data-manual-entry-section="extended"]');
	await expect
		.poll(() => readRenderedManualEntryNutrientGroups(coreSection))
		.toEqual(
			coreGroups.map((group) => ({
				title: group.title,
				fields: group.fields.map(({ label, required }) => ({
					label,
					required,
				})),
			})),
		);
	await expect(dialog.getByLabel(/^Calories \(kcal\)/)).toBeVisible();
	await expect(
		dialog.locator("summary").filter({ hasText: "More from the label" }),
	).toBeVisible();
	await expect(dialog.getByLabel("UPC / Barcode")).toBeHidden();

	// The refusal is shown where the person is looking, not above the visible fields.
	await dialog.getByRole("button", { name: "Save just for me" }).click();
	await expect(
		dialog.getByText("Calories is required").first(),
	).toBeInViewport();
	await dialog.getByLabel(/^Calories \(kcal\)/).fill("120");
	await expect(dialog.getByText("Calories is required")).toHaveCount(0);

	await openMoreFromLabel(dialog);
	await expect(dialog.getByLabel("UPC / Barcode")).toBeVisible();
	const moreNutrientGroups = moreSection.locator(".manual-nutrients__group");
	const allMoreGroupsClosed = moreGroups.map(() => false);
	await expectManualEntryNutrientGroupOpenStates(
		moreSection,
		allMoreGroupsClosed,
	);
	for (let index = 0; index < moreGroups.length; index += 1) {
		await expect(
			moreNutrientGroups.nth(index).locator("summary .text-badge"),
		).toHaveText("Optional");
		await expect(
			moreNutrientGroups.nth(index).locator(".manual-nutrients__group-count"),
		).toHaveText(/^0 of \d+$/);
	}
	await expect(
		moreSection.locator(".manual-nutrients__fields .text-badge"),
	).toHaveCount(0);
	await expect(
		dialog.locator(".manual-nutrients__group", { hasText: "Mineral details" }),
	).toHaveCount(0);

	const vitaminsIndex = findNutrientGroupIndex(moreGroups, "vitamin");
	const mineralsIndex = findNutrientGroupIndex(moreGroups, "mineral");
	const aminoAcidsIndex = findNutrientGroupIndex(moreGroups, "amino");
	const expectedOpenStates = [...allMoreGroupsClosed];

	await moreNutrientGroups.nth(vitaminsIndex).locator("summary").click();
	expectedOpenStates[vitaminsIndex] = true;
	await expectManualEntryNutrientGroupOpenStates(
		moreSection,
		expectedOpenStates,
	);
	const vitaminInput = moreNutrientGroups
		.nth(vitaminsIndex)
		.locator(".manual-nutrients__fields input")
		.first();
	const vitaminCount = moreNutrientGroups
		.nth(vitaminsIndex)
		.locator(".manual-nutrients__group-count");
	const vitaminFieldCount = moreGroups[vitaminsIndex].fields.length;
	await vitaminInput.fill("1.25");
	await expect(vitaminCount).toHaveText(`1 of ${vitaminFieldCount}`);
	await vitaminInput.fill("0");
	await expect(vitaminCount).toHaveText(`1 of ${vitaminFieldCount}`);
	await vitaminInput.fill("");
	await expect(vitaminCount).toHaveText(`0 of ${vitaminFieldCount}`);
	await vitaminInput.fill("1.25");

	await moreNutrientGroups.nth(mineralsIndex).locator("summary").click();
	expectedOpenStates[mineralsIndex] = true;
	await expectManualEntryNutrientGroupOpenStates(
		moreSection,
		expectedOpenStates,
	);

	await moreNutrientGroups.nth(aminoAcidsIndex).locator("summary").click();
	expectedOpenStates[aminoAcidsIndex] = true;
	await expectManualEntryNutrientGroupOpenStates(
		moreSection,
		expectedOpenStates,
	);

	await moreNutrientGroups.nth(mineralsIndex).locator("summary").click();
	expectedOpenStates[mineralsIndex] = false;
	await expectManualEntryNutrientGroupOpenStates(
		moreSection,
		expectedOpenStates,
	);
	await expect(vitaminInput).toHaveValue("1.25");

	// Every group and field label comes from the database, in its order.
	await expectRenderedManualEntryNutrientGroups(moreSection, moreGroups);
});

test("canonical categories persist across saved cards and nutrition details", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"The disposable write-and-cleanup corpus runs once in Chromium.",
	);
	const baseUrl = new URL(
		String(testInfo.project.use.baseURL ?? "http://localhost:5174"),
	);
	test.skip(
		!["127.0.0.1", "localhost"].includes(baseUrl.hostname),
		"The write-and-cleanup corpus is restricted to disposable local infrastructure.",
	);
	test.slow();
	await cleanUpCanonicalCategoryDisplayTestFood(testInfo.parallelIndex);

	try {
		await page.goto("/ingredients/fridge");
		await waitForAppReady(page);
		const existingFoods = [
			{
				fdcId: 9_100_001,
				name: "Strawberry Jelly, Strawberry",
				category: "Jams",
			},
			{
				fdcId: 9_100_003,
				name: "Gochu Jang Hot & Sweet Chili Sauce",
				category: "Gochujang",
			},
		];

		for (const existingFood of existingFoods) {
			const card = await findSavedIngredientCard(page, existingFood.fdcId);
			await expect(card.locator("small")).toHaveText(existingFood.category);
			await card
				.getByRole("button", { name: `Preview ${existingFood.name}` })
				.click();
			await expect(page).toHaveURL(
				new RegExp(
					`/ingredients/fridge/nutrition/${existingFood.fdcId}(?:\\?actions=hide)?$`,
				),
			);
			await expectNutritionCategory(page, existingFood.category);
			await page.getByRole("button", { name: "Back to ingredients" }).click();
			await expect(page).toHaveURL(/\/ingredients\/fridge$/);
		}

		await page.goto("/ingredients/fridge/manual-entry");
		await waitForAppReady(page);
		const dialog = page.getByRole("dialog", { name: "Type it in" });
		await dialog.getByLabel("Food name").fill(canonicalCategoryDisplayTestName);
		await dialog.getByRole("button", { name: "Category" }).click();
		const categorySearch = dialog.getByRole("searchbox", {
			name: "Search categories",
		});
		await categorySearch.fill("protein bar");
		await expect(
			dialog.getByRole("status", { name: "Searching categories" }),
		).toBeHidden({ timeout: 20_000 });
		await dialog
			.getByRole("button", { name: "Protein Bars", exact: true })
			.first()
			.click();
		await dialog.getByLabel("Grams").fill("50");

		const requiredNutrients = [
			{ label: /^Calories \(kcal\)/, value: "200" },
			{ label: /^Total Fat \(g\)/, value: "5" },
			{ label: /^Total Carbohydrates \(g\)/, value: "20" },
			{ label: /^Protein \(g\)/, value: "10" },
			{ label: /^Sodium.*\(mg\)/, value: "100" },
		];
		for (const nutrient of requiredNutrients) {
			await dialog.getByLabel(nutrient.label).fill(nutrient.value);
		}
		await dialog.getByRole("button", { name: "Save just for me" }).click();
		await expect(page).toHaveURL(
			/\/ingredients\/fridge\/nutrition\/-\d+(?:\?actions=hide)?$/,
		);
		await expect(
			page.getByRole("heading", {
				name: canonicalCategoryDisplayTestName,
				exact: true,
			}),
		).toBeVisible();
		await expect(dialog).toBeHidden();

		await page.reload();
		await waitForAppReady(page);
		await expectNutritionCategory(page, "Protein Bars");
		await page.getByRole("button", { name: "Back to ingredients" }).click();
		await expect(page).toHaveURL(/\/ingredients\/fridge$/);
		const savedCard = page
			.locator("li[data-food-id]")
			.filter({ hasText: canonicalCategoryDisplayTestName })
			.first();
		await expect(savedCard).toBeVisible();
		await expect(savedCard.locator("small")).toHaveText("Protein Bars");
		await expect(savedCard).not.toContainText("Custom Ingredient");
	} finally {
		await cleanUpCanonicalCategoryDisplayTestFood(testInfo.parallelIndex);
	}
});
