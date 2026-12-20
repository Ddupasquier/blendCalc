import { expect, test, waitForAppReady } from "./support/browserTest";
import type { Locator, Route } from "@playwright/test";
import { getAuthenticatedLocalQaDatabaseClient } from "./support/localQaDatabase";
import {
	readApprovedManualEntryNutrientCatalog,
	type ExpectedManualEntryNutrientGroup,
} from "./support/localManualEntryNutrientCatalog";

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

const cleanUpOptionalPhotoProduct = async (parallelWorkerIndex: number) => {
	const supabase =
		await getAuthenticatedLocalQaDatabaseClient(parallelWorkerIndex);
	const { data: customFoods, error: customFoodsError } = await supabase
		.from("custom_foods")
		.select("id, fdc_id")
		.eq("barcode", optionalPhotoProductBarcode);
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

test("manual entry defers required warnings until a forward attempt", async ({
	page,
}) => {
	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);

	const dialog = page.getByRole("dialog", { name: "Enter from a label" });
	await expect(dialog).toBeVisible();
	await expect(
		dialog.getByText("Name must be at least 3 characters"),
	).toHaveCount(0);

	await dialog.getByRole("button", { name: "Continue" }).click();
	await expect(
		dialog.getByText("Name must be at least 3 characters"),
	).toBeVisible();
});

test("manual-entry progress tabs perform the same forward validation", async ({
	page,
}) => {
	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);

	const dialog = page.getByRole("dialog", { name: "Enter from a label" });
	await dialog.getByRole("tab", { name: "Macros" }).click();

	await expect(dialog.getByRole("tab", { name: "Identity" })).toHaveAttribute(
		"aria-current",
		"step",
	);
	await expect(
		dialog.getByText("Name must be at least 3 characters"),
	).toBeVisible();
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
		const dialog = page.getByRole("dialog", { name: "Enter from a label" });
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
		await dialog.getByRole("button", { name: "Continue" }).click();
		await dialog.getByLabel("Gram weight (g)").fill("34");
		await dialog.getByRole("button", { name: "Continue" }).click();

		for (const nutrient of [
			{ label: /^Calories \(kcal\)/, value: "160" },
			{ label: /^Total Fat \(g\)/, value: "6" },
			{ label: /^Total Carbohydrates \(g\)/, value: "20" },
			{ label: /^Protein \(g\)/, value: "2" },
			{ label: /^Sodium.*\(mg\)/, value: "120" },
		]) {
			await dialog.getByLabel(nutrient.label).fill(nutrient.value);
		}
		await dialog.getByRole("button", { name: "Continue" }).click();
		await dialog.getByRole("button", { name: "Continue" }).click();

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
	const dialog = page.getByRole("dialog", { name: "Enter from a label" });
	const barcodeInput = dialog.getByLabel("UPC / Barcode");
	await barcodeInput.fill(reviewedUpdateTimingBarcode);
	await barcodeInput.press("Tab");
	await expect(
		dialog.getByText(/Roasted Onion & Garlic Pasta Sauce/i),
	).toBeVisible();
	await dialog.getByRole("button", { name: "Autofill" }).click();

	await dialog.getByRole("tab", { name: "Macros" }).click();
	await dialog.getByLabel(/^Total Fat \(g\)/).fill("0");
	await dialog.getByRole("tab", { name: "Share" }).click();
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

	const dialog = page.getByRole("dialog", { name: "Enter from a label" });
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
	await dialog.getByRole("button", { name: "Continue" }).click();
	await dialog.getByLabel("Gram weight (g)").fill("100");
	await dialog.getByRole("button", { name: "Continue" }).click();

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

	const dialog = page.getByRole("dialog", { name: "Enter from a label" });
	const barcodeInput = dialog.getByLabel("UPC / Barcode");
	const loadingFrame = barcodeInput.locator("xpath=parent::span");
	const continueButton = dialog.getByRole("button", { name: "Continue" });
	await barcodeInput.fill("4006381333931");

	await expect(loadingFrame).toHaveAttribute("aria-busy", "true");
	await expect(
		loadingFrame.getByRole("status", { name: "Checking barcode sources" }),
	).toBeVisible();
	await expect(continueButton).toBeDisabled();

	await lookupStarted;
	releaseLookup();
	await expect(loadingFrame).toHaveAttribute("aria-busy", "false");
	await expect(
		loadingFrame.getByRole("status", { name: "Checking barcode sources" }),
	).toHaveCount(0);
	await expect(continueButton).toBeEnabled();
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
	const dialog = page.getByRole("dialog", { name: "Enter from a label" });
	await dialog.getByLabel("UPC / Barcode").fill(barcode);
	await dialog.getByLabel("UPC / Barcode").press("Tab");
	await expect(
		dialog.getByText("Future Nutrient Example · Example", { exact: true }),
	).toBeVisible();
	await dialog.getByRole("button", { name: "Autofill" }).click();

	await expect(dialog).toContainText(
		"1 nutrition value was accepted and retained from the source",
	);
	await expect(dialog).toContainText("Review 1 in Macros");
	await expect(dialog).not.toContainText("mapping review");
	await expect(dialog).not.toContainText("nutrition calculations");
	await dialog.getByRole("tab", { name: "Macros" }).click();
	await expect(dialog.getByLabel("Calories (kcal)")).toHaveValue("100");
});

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
		const dialog = page.getByRole("dialog", { name: "Enter from a label" });
		const barcodeInput = dialog.getByLabel("UPC / Barcode");
		await barcodeInput.fill(optionalPhotoProductBarcode);
		await barcodeInput.press("Tab");
		await expect(
			dialog.getByText("Caramel Rice Crisps · Quaker", { exact: true }),
		).toBeVisible();
		await dialog.getByRole("button", { name: "Autofill" }).click();
		const shareTab = dialog.getByRole("tab", { name: "Share" });
		const relationshipRulesLoading = dialog.getByText(
			"Nutrition validation rules are still loading. Try again in a moment.",
		);
		if ((await shareTab.getAttribute("aria-selected")) !== "true") {
			await shareTab.click();
			if (await relationshipRulesLoading.isVisible()) {
				await expect(relationshipRulesLoading).toBeHidden();
				await shareTab.click();
			}
		}
		await expect(shareTab).toHaveAttribute("aria-selected", "true");
		await shareTab.click();
		if (await relationshipRulesLoading.isVisible()) {
			await expect(relationshipRulesLoading).toBeHidden();
			await shareTab.click();
		}
		await expect(shareTab).toHaveAttribute("aria-selected", "true");
		await expect(
			dialog.getByText("16 barcode nutrients filled", { exact: true }),
		).toBeVisible();
		// Calories is required for every save, so the summary names it on its own.
		await expect(
			dialog
				.getByRole("region", { name: "Ingredient summary" })
				.getByText("110.0kcal", { exact: true }),
		).toBeVisible();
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

		const addIngredient = dialog.getByRole("button", {
			name: "Add Ingredient",
		});
		const privateShareToggle = dialog.getByLabel("Share with community");
		// Sharing starts on by default after a barcode check that is held here;
		// adding must wait for its answer instead of saving under a choice it may
		// change.
		await expect(
			dialog.getByText("Checking this barcode before sharing").first(),
		).toBeVisible();
		await expect(addIngredient).toBeDisabled();
		releaseShareValidation();
		await expect(privateShareToggle).toBeChecked();
		await expect(addIngredient).toBeEnabled();

		await privateShareToggle.click();
		await expect(privateShareToggle).not.toBeChecked();
		await addIngredient.click();
		await expect(dialog).toBeHidden();

		const { data: privateFoods, error: privateFoodError } = await supabase
			.from("custom_foods")
			.select("food")
			.eq("barcode", optionalPhotoProductBarcode);
		if (privateFoodError) throw privateFoodError;
		expect(privateFoods).toHaveLength(1);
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
		const dialog = page.getByRole("dialog", { name: "Enter from a label" });
		const barcodeInput = dialog.getByLabel("UPC / Barcode");
		await barcodeInput.fill(optionalPhotoProductBarcode);
		await barcodeInput.press("Tab");
		await expect(
			dialog.getByText("Caramel Rice Crisps · Quaker", { exact: true }),
		).toBeVisible();
		await dialog.getByRole("button", { name: "Autofill" }).click();
		const shareTab = dialog.getByRole("tab", { name: "Share" });
		const relationshipRulesLoading = dialog.getByText(
			"Nutrition validation rules are still loading. Try again in a moment.",
		);
		await expect(async () => {
			if (await relationshipRulesLoading.isVisible()) {
				await expect(relationshipRulesLoading).toBeHidden();
			}
			if ((await shareTab.getAttribute("aria-selected")) !== "true") {
				await shareTab.click();
			}
			await expect(shareTab).toHaveAttribute("aria-selected", "true", {
				timeout: 1_000,
			});
		}).toPass({ timeout: 20_000 });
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
		const addButton = dialog.getByRole("button", { name: "Add Ingredient" });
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
	const dialog = page.getByRole("dialog", { name: "Enter from a label" });
	const barcodeInput = dialog.getByLabel("UPC / Barcode");
	await barcodeInput.fill(optionalPhotoProductBarcode);
	await barcodeInput.press("Tab");
	await expect(
		dialog.getByText("Caramel Rice Crisps · Quaker", { exact: true }),
	).toBeVisible();
	await dialog.getByRole("button", { name: "Autofill" }).click();
	const shareTab = dialog.getByRole("tab", { name: "Share" });
	await shareTab.click();
	const relationshipRulesLoading = dialog.getByText(
		"Nutrition validation rules are still loading. Try again in a moment.",
	);
	if (await relationshipRulesLoading.isVisible()) {
		await expect(relationshipRulesLoading).toBeHidden();
		await shareTab.click();
	}
	await expect(shareTab).toHaveAttribute("aria-selected", "true");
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
		dialog.getByRole("button", { name: "Add Ingredient" }),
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

	await dialog.getByRole("button", { name: "Back" }).click();
	await expect(dialog.getByRole("tab", { name: "Extended" })).toHaveAttribute(
		"aria-selected",
		"true",
	);
});

test("regulated alcohol lookup keeps sparse nutrition honest before Share", async ({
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

	const dialog = page.getByRole("dialog", { name: "Enter from a label" });
	const barcodeInput = dialog.getByLabel("UPC / Barcode");
	await barcodeInput.fill("850027056715");
	await barcodeInput.press("Tab");
	await expect(
		dialog.getByText("Straightaway Espresso Martini · Straightaway"),
	).toBeVisible();
	await dialog.getByRole("button", { name: "Autofill" }).click();
	await expect(
		dialog.getByText("Straightaway Espresso Martini", { exact: true }),
	).toBeVisible();
	await dialog.getByRole("tab", { name: "Servings" }).click();

	await expect(dialog.getByLabel("Label format optional")).toHaveText(
		"Alcohol beverage label",
	);
	await expect(dialog.getByLabel("Alcohol by volume (%) *")).toHaveValue("20");
	await expect(dialog.getByLabel("Gram weight (g) optional")).toHaveValue("");
	await expect(
		dialog.getByText("No package serving was reported"),
	).toBeVisible();

	await dialog.getByRole("button", { name: "Continue" }).click();
	await expect(
		dialog.getByText(/legally omit standard nutrition/i),
	).toBeVisible();
	await expect(dialog.getByLabel("Calories (kcal)")).not.toHaveAttribute(
		"aria-required",
		"true",
	);
	await dialog.getByRole("button", { name: "Continue" }).click();
	await dialog.getByRole("button", { name: "Continue" }).click();
	await expect(
		dialog.getByText(
			"No nutrition values were reported; missing values remain unknown",
		),
	).toBeVisible();
	await expect(
		dialog.getByText("Alcohol beverage label · 20% ABV · 100 mL"),
	).toBeVisible();
});

test("the DB-backed category picker searches, selects, and restores focus", async ({
	page,
}) => {
	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);

	const dialog = page.getByRole("dialog", { name: "Enter from a label" });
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

		const dialog = page.getByRole("dialog", { name: "Enter from a label" });
		const foodName = dialog.getByLabel("Food name");
		await foodName.fill("Chocolate Dough Protein Bar");
		await expect
			.poll(() => heldProductNames.has("Chocolate Dough Protein Bar"))
			.toBe(true);
		const brandInput = dialog.getByLabel("Brand");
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
		await brandInput.focus();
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
	const dialog = page.getByRole("dialog", { name: "Enter from a label" });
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
	await dialog.getByRole("button", { name: "Continue" }).click();
	await dialog.getByLabel("Gram weight (g)").fill("100");
	await expect(
		dialog.getByRole("switch", { name: "Volume or item amount" }),
	).not.toBeChecked();
	await dialog.getByRole("button", { name: "Continue" }).click();
	const privateMacroGroups = nutrientCatalog.macros.map((group) => ({
		...group,
		fields: group.fields.map((field) => ({
			...field,
			required: field.requiredForPrivateSave,
		})),
	}));
	expect(
		privateMacroGroups
			.flatMap((group) => group.fields)
			.filter((field) => field.required)
			.map((field) => field.label),
	).toEqual(["Calories (kcal)"]);

	await expectManualEntryNutrientGroupOpenStates(
		dialog,
		privateMacroGroups.map((_, index) => index === 0),
	);
	await expectRenderedManualEntryNutrientGroups(dialog, privateMacroGroups);
	for (const group of await dialog.locator(".manual-nutrients__group").all()) {
		await expect(group.locator(".manual-nutrients__group-count")).toHaveText(
			/^0 of \d+$/,
		);
	}
	await expect(
		dialog.locator(".manual-nutrients__group", { hasText: "Mineral details" }),
	).toHaveCount(0);
	await expect(dialog.getByLabel(/^Total Sugars \(g\)/)).toHaveCount(1);

	await dialog.getByRole("button", { name: "Continue" }).click();
	// The refusal is shown where the person is looking, not above the visible fields.
	await expect(dialog.getByText("Calories is required")).toBeInViewport();
	await expect(dialog.getByRole("tab", { name: "Macros" })).toHaveAttribute(
		"aria-current",
		"step",
	);
	await dialog.getByLabel(/^Calories \(kcal\)/).fill("120");
	await dialog.getByRole("button", { name: "Continue" }).click();
	await expect(dialog.getByRole("tab", { name: "Extended" })).toHaveAttribute(
		"aria-current",
		"step",
	);

	const extendedGroups = dialog.locator(".manual-nutrients__group");
	const allExtendedGroupsClosed = nutrientCatalog.extended.map(() => false);
	await expectManualEntryNutrientGroupOpenStates(
		dialog,
		allExtendedGroupsClosed,
	);
	for (let index = 0; index < nutrientCatalog.extended.length; index += 1) {
		await expect(
			extendedGroups.nth(index).locator("summary .text-badge"),
		).toHaveCount(1);
		await expect(
			extendedGroups.nth(index).locator("summary .text-badge"),
		).toHaveText("Optional");
	}
	await expect(
		dialog.locator(".manual-nutrients__fields .text-badge"),
	).toHaveCount(0);

	const vitaminsIndex = findNutrientGroupIndex(
		nutrientCatalog.extended,
		"vitamin",
	);
	const mineralsIndex = findNutrientGroupIndex(
		nutrientCatalog.extended,
		"mineral",
	);
	const aminoAcidsIndex = findNutrientGroupIndex(
		nutrientCatalog.extended,
		"amino",
	);
	const expectedOpenStates = [...allExtendedGroupsClosed];

	await extendedGroups.nth(vitaminsIndex).locator("summary").click();
	expectedOpenStates[vitaminsIndex] = true;
	await expectManualEntryNutrientGroupOpenStates(dialog, expectedOpenStates);
	const vitaminInput = extendedGroups
		.nth(vitaminsIndex)
		.locator(".manual-nutrients__fields input")
		.first();
	await vitaminInput.fill("1.25");
	await expect(
		extendedGroups.nth(vitaminsIndex).locator(".manual-nutrients__group-count"),
	).toHaveText(`1 of ${nutrientCatalog.extended[vitaminsIndex].fields.length}`);
	await vitaminInput.fill("0");
	await expect(
		extendedGroups.nth(vitaminsIndex).locator(".manual-nutrients__group-count"),
	).toHaveText(`1 of ${nutrientCatalog.extended[vitaminsIndex].fields.length}`);
	await vitaminInput.fill("");
	await expect(
		extendedGroups.nth(vitaminsIndex).locator(".manual-nutrients__group-count"),
	).toHaveText(`0 of ${nutrientCatalog.extended[vitaminsIndex].fields.length}`);
	await vitaminInput.fill("1.25");

	await extendedGroups.nth(mineralsIndex).locator("summary").click();
	expectedOpenStates[mineralsIndex] = true;
	await expectManualEntryNutrientGroupOpenStates(dialog, expectedOpenStates);

	await extendedGroups.nth(aminoAcidsIndex).locator("summary").click();
	expectedOpenStates[aminoAcidsIndex] = true;
	await expectManualEntryNutrientGroupOpenStates(dialog, expectedOpenStates);

	await extendedGroups.nth(mineralsIndex).locator("summary").click();
	expectedOpenStates[mineralsIndex] = false;
	await expectManualEntryNutrientGroupOpenStates(dialog, expectedOpenStates);

	await extendedGroups.nth(vitaminsIndex).locator("summary").click();
	expectedOpenStates[vitaminsIndex] = false;
	await expectManualEntryNutrientGroupOpenStates(dialog, expectedOpenStates);
	await extendedGroups.nth(vitaminsIndex).locator("summary").click();
	expectedOpenStates[vitaminsIndex] = true;
	await expectManualEntryNutrientGroupOpenStates(dialog, expectedOpenStates);
	await expect(vitaminInput).toHaveValue("1.25");

	await dialog.getByRole("button", { name: "Back", exact: true }).click();
	await expect(dialog.getByRole("tab", { name: "Macros" })).toHaveAttribute(
		"aria-current",
		"step",
	);
	await dialog.getByRole("button", { name: "Continue" }).click();
	await expect(dialog.getByRole("tab", { name: "Extended" })).toHaveAttribute(
		"aria-current",
		"step",
	);
	await expectManualEntryNutrientGroupOpenStates(
		dialog,
		allExtendedGroupsClosed,
	);
	await extendedGroups.nth(vitaminsIndex).locator("summary").click();
	await expect(
		extendedGroups
			.nth(vitaminsIndex)
			.locator(".manual-nutrients__fields input")
			.first(),
	).toHaveValue("1.25");

	await expectRenderedManualEntryNutrientGroups(
		dialog,
		nutrientCatalog.extended,
	);
	await expect(dialog.getByLabel(/^Total Sugars \(g\)/)).toHaveCount(0);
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
		const dialog = page.getByRole("dialog", { name: "Enter from a label" });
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
		await dialog.getByRole("button", { name: "Continue" }).click();
		await dialog.getByLabel("Gram weight (g)").fill("50");
		await dialog.getByRole("button", { name: "Continue" }).click();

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
		await dialog.getByRole("button", { name: "Continue" }).click();
		await dialog.getByRole("button", { name: "Continue" }).click();
		await dialog.getByRole("button", { name: "Add Ingredient" }).click();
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
