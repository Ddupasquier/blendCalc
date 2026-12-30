import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";

const customFoodMocks = vi.hoisted(() => ({
	saveCustomFood: vi.fn().mockResolvedValue("saved"),
	findCustomFoodByBarcode: vi.fn().mockReturnValue(null),
	findCustomFoodByName: vi.fn().mockReturnValue(null),
}));

vi.mock("$lib/utils/food/custom/customFoods", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("$lib/utils/food/custom/customFoods")>();
	return {
		...actual,
		saveCustomFood: customFoodMocks.saveCustomFood,
		findCustomFoodByBarcode: customFoodMocks.findCustomFoodByBarcode,
		findCustomFoodByName: customFoodMocks.findCustomFoodByName,
	};
});

const ingredientListMocks = vi.hoisted(() => ({
	addFoodToIngredientList: vi.fn().mockResolvedValue("added"),
	moveFoodToIngredientList: vi.fn().mockResolvedValue("moved"),
	moveIngredientListItemById: vi.fn().mockResolvedValue("moved"),
	removeFoodFromIngredientList: vi.fn().mockResolvedValue("removed"),
}));

vi.mock("$lib/utils/storage/client/ingredientLists", async (importOriginal) => {
	const actual =
		await importOriginal<
			typeof import("$lib/utils/storage/client/ingredientLists")
		>();
	return {
		...actual,
		addFoodToIngredientList: ingredientListMocks.addFoodToIngredientList,
		moveFoodToIngredientList: ingredientListMocks.moveFoodToIngredientList,
		moveIngredientListItemById: ingredientListMocks.moveIngredientListItemById,
		removeFoodFromIngredientList:
			ingredientListMocks.removeFoodFromIngredientList,
	};
});

const { submitSharedProduct, validateBarcodeProductForSharing } = vi.hoisted(
	() => ({
		submitSharedProduct: vi.fn().mockResolvedValue({
			status: "pending",
			message: "Waiting for review.",
		}),
		validateBarcodeProductForSharing: vi.fn().mockResolvedValue({
			status: "not-found",
			barcode: "04006381333931",
			requiresCatalogEvidence: true,
		}),
	}),
);

vi.mock("$lib/utils/products/catalog", () => ({
	submitSharedProduct,
	validateBarcodeProductForSharing,
}));

const barcodeLookupMocks = vi.hoisted(() => ({
	lookupBarcodeProduct: vi.fn().mockResolvedValue({
		status: "not-found",
		barcode: "04006381333931",
	}),
}));

vi.mock("$lib/utils/barcode/productLookup", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("$lib/utils/barcode/productLookup")>();
	return {
		...actual,
		lookupBarcodeProduct: barcodeLookupMocks.lookupBarcodeProduct,
	};
});

const barcodeScannerMocks = vi.hoisted(() => ({
	isNativeBarcodePlatform: vi.fn().mockResolvedValue(false),
	scanNativeBarcode: vi.fn().mockResolvedValue(null),
	startWebBarcodeScanner: vi.fn().mockResolvedValue(vi.fn()),
}));

vi.mock("$lib/utils/barcode/scanner", () => barcodeScannerMocks);

const nutrientRelationshipMocks = vi.hoisted(() => ({
	readNutrientRelationshipRules: vi.fn().mockResolvedValue([
		{
			id: "total-sugars-lte-carbs",
			parentNutrientId: 1005,
			childNutrientId: 2000,
			parentLabel: "Total Carbohydrates",
			childLabel: "Total Sugars",
			relationship: "child_must_not_exceed_parent",
			severity: "error",
			issueCode: "NUTRIENT_CHILD_EXCEEDS_PARENT",
			requiresParent: true,
			tolerance: 0,
		},
		{
			id: "added-sugars-lte-total-sugars",
			parentNutrientId: 2000,
			childNutrientId: 1235,
			parentLabel: "Total Sugars",
			childLabel: "Added Sugars",
			relationship: "child_must_not_exceed_parent",
			severity: "error",
			issueCode: "NUTRIENT_CHILD_EXCEEDS_PARENT",
			requiresParent: true,
			tolerance: 0,
		},
	]),
}));

vi.mock(
	"$lib/utils/food/nutrients/nutrientRelationshipRules",
	async (importOriginal) => {
		const actual =
			await importOriginal<
				typeof import("$lib/utils/food/nutrients/nutrientRelationshipRules")
			>();
		return {
			...actual,
			readNutrientRelationshipRules:
				nutrientRelationshipMocks.readNutrientRelationshipRules,
		};
	},
);

const foodMetadataMocks = vi.hoisted(() => {
	const macros = [
		{
			dedupeKey: "macros:required-basics:calories-kcal",
			nutrientId: 1008,
			nutrientName: "Calories",
			nutrientNumber: "208",
			unitName: "kcal",
			nutrientType: "macro",
			step: "macros" as const,
			group: "Macros",
			groupSort: 10,
			sort: 10,
			label: "Calories (kcal)",
			requiredForManualEntry: true,
			requiredForPrivateSave: true,
		},
		{
			dedupeKey: "macros:required-basics:total-fat-g",
			nutrientId: 1004,
			nutrientName: "Total Fat",
			nutrientNumber: "204",
			unitName: "g",
			nutrientType: "macro",
			step: "macros" as const,
			group: "Macros",
			groupSort: 10,
			sort: 20,
			label: "Total Fat (g)",
			requiredForManualEntry: true,
			requiredForPrivateSave: false,
		},
		{
			dedupeKey: "macros:required-basics:total-carbohydrates-g",
			nutrientId: 1005,
			nutrientName: "Total Carbohydrates",
			nutrientNumber: "205",
			unitName: "g",
			nutrientType: "macro",
			step: "macros" as const,
			group: "Macros",
			groupSort: 10,
			sort: 30,
			label: "Total Carbohydrates (g)",
			requiredForManualEntry: true,
			requiredForPrivateSave: false,
		},
		{
			dedupeKey: "macros:carbohydrate-details:dietary-fiber-g",
			nutrientId: 1079,
			nutrientName: "Dietary Fiber",
			nutrientNumber: "291",
			unitName: "g",
			nutrientType: "macro",
			step: "macros" as const,
			group: "Macros",
			groupSort: 10,
			sort: 40,
			label: "Dietary Fiber (g)",
			requiredForManualEntry: false,
			requiredForPrivateSave: false,
		},
		{
			dedupeKey: "macros:carbohydrate-details:total-sugars-g",
			nutrientId: 2000,
			nutrientName: "Total Sugars",
			nutrientNumber: "269",
			unitName: "g",
			nutrientType: "macro",
			step: "macros" as const,
			group: "Macros",
			groupSort: 10,
			sort: 50,
			label: "Total Sugars (g)",
			requiredForManualEntry: false,
			requiredForPrivateSave: false,
		},
		{
			dedupeKey: "macros:carbohydrate-details:added-sugars-g",
			nutrientId: 1235,
			nutrientName: "Sugars, added",
			nutrientNumber: "539",
			unitName: "g",
			nutrientType: "macro",
			step: "macros" as const,
			group: "Macros",
			groupSort: 10,
			sort: 55,
			label: "Sugars, added (g)",
			requiredForManualEntry: false,
			requiredForPrivateSave: false,
		},
		{
			dedupeKey: "macros:required-basics:protein-g",
			nutrientId: 1003,
			nutrientName: "Protein",
			nutrientNumber: "203",
			unitName: "g",
			nutrientType: "macro",
			step: "macros" as const,
			group: "Macros",
			groupSort: 10,
			sort: 60,
			label: "Protein (g)",
			requiredForManualEntry: true,
			requiredForPrivateSave: false,
		},
		{
			dedupeKey: "macros:required-basics:sodium-mg",
			nutrientId: 1093,
			nutrientName: "Sodium",
			nutrientNumber: "307",
			unitName: "mg",
			nutrientType: "mineral",
			step: "macros" as const,
			group: "Macros",
			groupSort: 10,
			sort: 70,
			label: "Sodium (mg)",
			requiredForManualEntry: true,
			requiredForPrivateSave: false,
		},
	];

	return {
		readManualEntryNutrientGroups: vi.fn().mockResolvedValue({
			macros: [{ title: "Macros", fields: macros }],
			extended: [],
		}),
	};
});

vi.mock(
	"$lib/utils/food/nutrients/nutrientDefinitions",
	async (importOriginal) => {
		const actual =
			await importOriginal<
				typeof import("$lib/utils/food/nutrients/nutrientDefinitions")
			>();
		return {
			...actual,
			readManualEntryNutrientGroups:
				foodMetadataMocks.readManualEntryNutrientGroups,
		};
	},
);

const nutritionLabelOcrMappingMocks = vi.hoisted(() => ({
	readNutritionLabelOcrMappings: vi.fn().mockResolvedValue([
		{
			alias: "calories",
			sourceUnitName: "kcal",
			nutrientId: 1008,
			nutrientName: "Calories",
			targetUnitName: "kcal",
			priority: 1,
			conversionMultiplier: null,
		},
	]),
}));

vi.mock(
	"$lib/utils/food/ocr/nutritionLabelOcrMappings",
	() => nutritionLabelOcrMappingMocks,
);

const nutritionLabelOcrJobMocks = vi.hoisted(() => ({
	runNutritionLabelOcrJob: vi.fn(),
	cancelNutritionLabelOcrJob: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("$lib/utils/food/ocr/nutritionLabelOcrJobs.client", () => ({
	...nutritionLabelOcrJobMocks,
}));

const regulatoryDisclosureMocks = vi.hoisted(() => ({
	readProductRegulatoryDisclosureProfiles: vi.fn().mockResolvedValue([
		{
			key: "us-standard-nutrition-facts-v1",
			displayName: "Standard Nutrition Facts",
			userDescription: "The package uses standard U.S. nutrition labeling.",
			disclosureKind: "standard-nutrition",
			nutritionEvaluationMode: "profile",
			nutritionProfileKey: "us-packaged-label-v1",
			regionCode: "US",
			authorityName: "U.S. Food and Drug Administration",
			requiresAlcoholByVolume: false,
			requiresModeratorReview: false,
			userSelectable: true,
			sourceReference: "test",
			sortOrder: 10,
			isDefault: true,
		},
		{
			key: "us-ttb-alcohol-beverage-v1",
			displayName: "Alcohol beverage label",
			userDescription: "This package uses U.S. alcohol-beverage labeling.",
			disclosureKind: "regulated-alcohol",
			nutritionEvaluationMode: "sparse-accepted",
			nutritionProfileKey: null,
			regionCode: "US",
			authorityName: "U.S. Alcohol and Tobacco Tax and Trade Bureau",
			requiresAlcoholByVolume: true,
			requiresModeratorReview: true,
			userSelectable: true,
			sourceReference: "test",
			sortOrder: 20,
			isDefault: false,
		},
	]),
}));

vi.mock(
	"$lib/utils/food/quality/productRegulatoryDisclosureProfiles",
	() => regulatoryDisclosureMocks,
);

const manualEntryReferenceDataMocks = vi.hoisted(() => ({
	loadManualEntryReferenceData: vi.fn(),
}));

vi.mock(
	"$lib/utils/food/nutrients/manualEntryReferenceData",
	async (importOriginal) => {
		const actual =
			await importOriginal<
				typeof import("$lib/utils/food/nutrients/manualEntryReferenceData")
			>();
		return {
			...actual,
			loadManualEntryReferenceData:
				manualEntryReferenceDataMocks.loadManualEntryReferenceData,
		};
	},
);

const categoryPickerMocks = vi.hoisted(() => ({
	loadFoodCategoryPickerData: vi.fn().mockResolvedValue({
		suggestions: [],
		common: [
			{
				id: "other",
				label: "Other",
				observationCount: 1,
				sourceCount: 1,
				verificationStatus: "single_source",
			},
			{
				id: "jams",
				label: "Jams",
				observationCount: 1,
				sourceCount: 1,
				verificationStatus: "single_source",
			},
		],
		results: [],
	}),
}));

vi.mock("$lib/utils/food/categories/categoryPicker", async (importOriginal) => {
	const actual =
		await importOriginal<
			typeof import("$lib/utils/food/categories/categoryPicker")
		>();
	return {
		...actual,
		loadFoodCategoryPickerData: categoryPickerMocks.loadFoodCategoryPickerData,
	};
});

import CustomIngredientForm from "$lib/components/ingredients/manual-entry/CustomIngredientForm/CustomIngredientForm.svelte";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
import { createCustomFood } from "$lib/utils/food/custom/customFoods";
import type { FoodNutrient } from "$lib/utils/food/types";
import type { BarcodeLookupResult } from "$lib/utils/barcode/productLookup";
import type {
	BarcodeScanResult,
	BarcodeScannerCallbacks,
} from "$lib/utils/barcode/types";

type TestNutrition = {
	calories: number;
	fat: number;
	carbs: number;
	fiber: number;
	sugar: number;
	protein: number;
	sodium?: number;
};

const makeTestNutrients = (nutrition: TestNutrition): FoodNutrient[] => [
	{
		nutrientId: 1008,
		nutrientName: "Calories",
		nutrientNumber: "208",
		unitName: "kcal",
		value: nutrition.calories,
	},
	{
		nutrientId: 1004,
		nutrientName: "Total Fat",
		nutrientNumber: "204",
		unitName: "g",
		value: nutrition.fat,
	},
	{
		nutrientId: 1005,
		nutrientName: "Total Carbohydrates",
		nutrientNumber: "205",
		unitName: "g",
		value: nutrition.carbs,
	},
	{
		nutrientId: 1079,
		nutrientName: "Dietary Fiber",
		nutrientNumber: "291",
		unitName: "g",
		value: nutrition.fiber,
	},
	{
		nutrientId: 2000,
		nutrientName: "Total Sugars",
		nutrientNumber: "269",
		unitName: "g",
		value: nutrition.sugar,
	},
	{
		nutrientId: 1003,
		nutrientName: "Protein",
		nutrientNumber: "203",
		unitName: "g",
		value: nutrition.protein,
	},
	{
		nutrientId: 1093,
		nutrientName: "Sodium",
		nutrientNumber: "307",
		unitName: "mg",
		value: nutrition.sodium ?? 100,
	},
];

// The main save button: Save and share while sharing is on, Save just for me
// otherwise.
const getSaveButton = () =>
	screen.queryByRole("button", { name: "Save and share" }) ??
	screen.getByRole("button", { name: "Save just for me" });

const chooseCategory = async (label = "Other") => {
	const trigger = await screen.findByRole("button", { name: "Category" });
	await waitFor(() => expect(trigger).not.toBeDisabled());
	await fireEvent.click(trigger);
	await fireEvent.click(await screen.findByRole("button", { name: label }));
};

const createTestCategoryResolution = (id: string, label: string) => ({
	categoryOptionId: id,
	label,
	sourceValue: label,
	confidence: "exact",
});

const fillIdentityStep = async (name = "Test ingredient") => {
	await fireEvent.input(screen.getByLabelText(/food name/i), {
		target: { value: name },
	});
	await chooseCategory();
};

const openEmptyMacrosStep = async () => {
	await fillIdentityStep();
	await fireEvent.input(screen.getByLabelText(/^grams/i), {
		target: { value: "34" },
	});
	await waitFor(() =>
		expect(screen.getByLabelText(/calories/i)).toBeInTheDocument(),
	);
};

const fillRequiredCustomIngredient = async (
	name: string,
	options: {
		barcode?: string;
		destination?: string;
		calories?: string;
		fat?: string;
		carbs?: string;
		protein?: string;
		sodium?: string | null;
	} = {},
) => {
	await fireEvent.input(screen.getByLabelText(/food name/i), {
		target: { value: name },
	});
	await chooseCategory();
	if (options.barcode) {
		const barcodeField = screen.getByLabelText(/upc \/ barcode/i);
		await fireEvent.input(barcodeField, {
			target: { value: options.barcode },
		});
		// Leaving the field starts the product check at once.
		await fireEvent.blur(barcodeField);
	}
	await waitFor(() =>
		expect(screen.getByLabelText(/^grams/i)).toBeInTheDocument(),
	);
	await fireEvent.input(screen.getByLabelText(/^grams/i), {
		target: { value: "34" },
	});
	await waitFor(() =>
		expect(screen.getByLabelText(/calories/i)).toBeInTheDocument(),
	);
	await fireEvent.input(screen.getByLabelText(/calories/i), {
		target: { value: options.calories ?? "160" },
	});
	await fireEvent.input(screen.getByLabelText(/total fat/i), {
		target: { value: options.fat ?? "6" },
	});
	await fireEvent.input(screen.getByLabelText(/total carbohydrates/i), {
		target: { value: options.carbs ?? "20" },
	});
	await fireEvent.input(screen.getByLabelText(/protein/i), {
		target: { value: options.protein ?? "2" },
	});
	if (options.sodium !== null) {
		await fireEvent.input(screen.getByLabelText(/sodium/i), {
			target: { value: options.sodium ?? "120" },
		});
	}
	if (options.destination) {
		await fireEvent.click(
			screen.getByRole("combobox", { name: /add after saving/i }),
		);
		await fireEvent.click(
			screen.getByRole("option", {
				name:
					options.destination === MIX_STORAGE_KEYS.shoppingList
						? "Shopping List"
						: "Fridge",
			}),
		);
	}
};

describe("CustomIngredientForm", () => {
	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		vi.clearAllMocks();
		categoryPickerMocks.loadFoodCategoryPickerData.mockResolvedValue({
			suggestions: [],
			common: [
				{
					id: "other",
					label: "Other",
					observationCount: 1,
					sourceCount: 1,
					verificationStatus: "single_source",
				},
				{
					id: "jams",
					label: "Jams",
					observationCount: 1,
					sourceCount: 1,
					verificationStatus: "single_source",
				},
			],
			results: [],
		});
		customFoodMocks.saveCustomFood.mockResolvedValue("saved");
		customFoodMocks.findCustomFoodByBarcode.mockReturnValue(null);
		customFoodMocks.findCustomFoodByName.mockReturnValue(null);
		ingredientListMocks.addFoodToIngredientList.mockResolvedValue("added");
		ingredientListMocks.moveFoodToIngredientList.mockResolvedValue("moved");
		ingredientListMocks.moveIngredientListItemById.mockResolvedValue("moved");
		ingredientListMocks.removeFoodFromIngredientList.mockResolvedValue(
			"removed",
		);
		submitSharedProduct.mockResolvedValue({
			status: "pending",
			message: "Waiting for review.",
		});
		validateBarcodeProductForSharing.mockResolvedValue({
			status: "not-found",
			barcode: "04006381333931",
			requiresCatalogEvidence: true,
		});
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "not-found",
			barcode: "04006381333931",
		});
		nutrientRelationshipMocks.readNutrientRelationshipRules.mockResolvedValue([
			{
				id: "total-sugars-lte-carbs",
				parentNutrientId: 1005,
				childNutrientId: 2000,
				parentLabel: "Total Carbohydrates",
				childLabel: "Total Sugars",
				relationship: "child_must_not_exceed_parent",
				severity: "error",
				issueCode: "NUTRIENT_CHILD_EXCEEDS_PARENT",
				requiresParent: true,
				tolerance: 0,
			},
			{
				id: "added-sugars-lte-total-sugars",
				parentNutrientId: 2000,
				childNutrientId: 1235,
				parentLabel: "Total Sugars",
				childLabel: "Added Sugars",
				relationship: "child_must_not_exceed_parent",
				severity: "error",
				issueCode: "NUTRIENT_CHILD_EXCEEDS_PARENT",
				requiresParent: true,
				tolerance: 0,
			},
		]);
		manualEntryReferenceDataMocks.loadManualEntryReferenceData.mockImplementation(
			async () => ({
				nutrientGroups: await foodMetadataMocks.readManualEntryNutrientGroups(),
				nutrientRelationshipRules:
					await nutrientRelationshipMocks.readNutrientRelationshipRules(),
				nutritionLabelOcrMappings:
					await nutritionLabelOcrMappingMocks.readNutritionLabelOcrMappings(),
				regulatoryDisclosureProfiles:
					await regulatoryDisclosureMocks.readProductRegulatoryDisclosureProfiles(),
			}),
		);
	});

	it("requires an ingredient name before saving", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, {
			props: {
				onCreate,
			},
		});

		expect(
			screen.queryByText("Name must be at least 3 characters"),
		).not.toBeInTheDocument();
		await fireEvent.click(getSaveButton());

		expect(
			screen.getAllByText("Name must be at least 3 characters").length,
		).toBeGreaterThan(0);
		expect(onCreate).not.toHaveBeenCalled();
	});

	it("closes the routed barcode scanner when its signal resets", async () => {
		const view = render(CustomIngredientForm, {
			props: {
				onCreate: vi.fn(),
				scanSignal: 1,
			},
		});

		expect(
			await screen.findByRole("dialog", { name: "Scan barcode" }),
		).toBeInTheDocument();

		await view.rerender({ onCreate: vi.fn(), scanSignal: 0 });

		await waitFor(() =>
			expect(
				screen.queryByRole("dialog", { name: "Scan barcode" }),
			).not.toBeInTheDocument(),
		);
	});

	const scannedBarcode: BarcodeScanResult = {
		value: "4006381333931",
		canonicalValue: "04006381333931",
		format: "ean_13",
		platform: "web-zxing",
		captureMethod: "linear-scan",
	};
	const scannedProductDraft = {
		barcode: scannedBarcode.canonicalValue,
		name: "Reference tomato product",
		nameProvenance: "source" as const,
		brandOwner: "Reference brand",
		servingLabel: "100g serving",
		servingWeightGrams: 100,
		nutrients: makeTestNutrients({
			calories: 18,
			fat: 0.2,
			carbs: 3.9,
			fiber: 1.2,
			sugar: 2.6,
			protein: 0.9,
			sodium: 5,
		}),
		reportedNutrientIds: [1008, 1004, 1005, 1079, 2000, 1003, 1093],
		categories: ["Other"],
		resolvedCategory: "Other",
		categoryResolution: createTestCategoryResolution("other", "Other"),
		source: "usda" as const,
		sourceLabel: "USDA FDC",
		sourceReference: "12345",
	};

	const scanBarcodeInForm = async (
		lookup: BarcodeLookupResult | Promise<BarcodeLookupResult>,
		props: Record<string, unknown> = {},
	) => {
		Object.defineProperty(Element.prototype, "scrollIntoView", {
			configurable: true,
			value: vi.fn(),
		});
		let scannerCallbacks: BarcodeScannerCallbacks | undefined;
		barcodeScannerMocks.startWebBarcodeScanner.mockImplementation(
			async (_video: HTMLVideoElement, callbacks: BarcodeScannerCallbacks) => {
				scannerCallbacks = callbacks;
				return vi.fn();
			},
		);
		barcodeLookupMocks.lookupBarcodeProduct.mockReturnValueOnce(
			Promise.resolve(lookup),
		);
		const onCreate = vi.fn();
		const view = render(CustomIngredientForm, {
			props: { onCreate, scanSignal: 1, ...props },
		});
		await waitFor(() =>
			expect(barcodeScannerMocks.startWebBarcodeScanner).toHaveBeenCalledOnce(),
		);
		scannerCallbacks?.onDetected(scannedBarcode);
		return {
			onCreate,
			view,
			detectAgain: () => scannerCallbacks?.onDetected(scannedBarcode),
		};
	};

	it("shows lookup progress, then one confirmation card for a scanned product", async () => {
		let resolveLookup!: (result: BarcodeLookupResult) => void;
		const lookupPromise = new Promise<BarcodeLookupResult>((resolve) => {
			resolveLookup = resolve;
		});
		await scanBarcodeInForm(lookupPromise);

		expect(
			await screen.findByRole("region", { name: "Finding your product" }),
		).toBeInTheDocument();
		expect(screen.getByLabelText(/food name/i)).not.toBeVisible();
		expect(
			screen.queryByRole("button", { name: /add to fridge/i }),
		).not.toBeInTheDocument();

		resolveLookup({ status: "found", draft: scannedProductDraft });

		const region = await screen.findByRole("region", {
			name: "Is this your product?",
		});
		await waitFor(() => expect(region).toHaveFocus());
		const card = within(region);
		expect(card.getByText("Reference tomato product")).toBeInTheDocument();
		expect(card.getByText("Reference brand · Other")).toBeInTheDocument();
		expect(card.getByText("Barcode 04006381333931")).toBeInTheDocument();
		expect(card.getByText(/^per serving · /i)).toBeInTheDocument();
		expect(
			card.getByText(/filled in from USDA FDC, with 3 more values/i),
		).toBeInTheDocument();
		expect(screen.getByLabelText(/food name/i)).not.toBeVisible();
		// The form's own save button stays out of the way of the card's actions.
		expect(
			screen.getAllByRole("button", { name: /add to fridge/i }),
		).toHaveLength(1);

		await fireEvent.click(
			card.getByRole("button", { name: /see all 7 values/i }),
		);
		expect(
			within(
				document.getElementById("scan-review-values") as HTMLElement,
			).getByText(/sodium/i),
		).toBeInTheDocument();
	});

	it("opens the filled-in form from Fix something", async () => {
		await scanBarcodeInForm({ status: "found", draft: scannedProductDraft });

		await fireEvent.click(
			await screen.findByRole("button", { name: "Fix something" }),
		);

		await waitFor(() =>
			expect(
				screen.queryByRole("region", { name: "Is this your product?" }),
			).not.toBeInTheDocument(),
		);
		expect(screen.getByLabelText(/food name/i)).toBeVisible();
		expect(screen.getByLabelText(/food name/i)).toHaveValue(
			"Reference tomato product",
		);
	});

	it("saves a complete scanned product from the card in one tap", async () => {
		validateBarcodeProductForSharing.mockResolvedValue({
			status: "matched",
			barcode: scannedProductDraft.barcode,
			draft: scannedProductDraft,
			defaultSharingAllowed: true,
		});
		const { onCreate } = await scanBarcodeInForm({
			status: "found",
			draft: scannedProductDraft,
		});

		await fireEvent.click(
			await screen.findByRole("button", { name: /add to fridge/i }),
		);

		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(ingredientListMocks.addFoodToIngredientList).toHaveBeenCalledWith(
			MIX_STORAGE_KEYS.fridge,
			expect.objectContaining({ description: "Reference Tomato Product" }),
		);
		// The default sharing check finished before the save, so the product was
		// shared as the default asks.
		expect(validateBarcodeProductForSharing).toHaveBeenCalled();
	});

	it("asks in the form for what a scanned product still needs to be shared", async () => {
		const { onCreate } = await scanBarcodeInForm({
			status: "found",
			draft: scannedProductDraft,
		});

		await fireEvent.click(
			await screen.findByRole("button", { name: /add to fridge/i }),
		);

		await waitFor(() =>
			expect(screen.getByLabelText(/food name/i)).toBeVisible(),
		);
		expect(onCreate).not.toHaveBeenCalled();
		expect(
			screen.getByRole("button", { name: /save just for me/i }),
		).toBeInTheDocument();
	});

	it("offers Finish it when a scanned product is missing a required detail", async () => {
		await scanBarcodeInForm({
			status: "found",
			draft: {
				...scannedProductDraft,
				categories: [],
				resolvedCategory: undefined,
				categoryResolution: undefined,
			},
		});

		const finish = await screen.findByRole("button", { name: "Finish it" });
		expect(
			screen.queryByRole("button", { name: /add to fridge/i }),
		).not.toBeInTheDocument();
		expect(screen.getByText(/a few details are still missing/i)).toBeVisible();

		await fireEvent.click(finish);
		await waitFor(() =>
			expect(screen.getByLabelText(/food name/i)).toBeVisible(),
		);
	});

	it("fills a thin scan from one label photo and returns to the one-tap card", async () => {
		nutritionLabelOcrJobMocks.runNutritionLabelOcrJob.mockResolvedValueOnce({
			jobId: "01234567-89ab-4cde-8f01-23456789abcd",
			result: {
				candidates: [
					{
						nutrientId: 1008,
						nutrientName: "Calories",
						value: 10,
						unitName: "KCAL",
					},
					{
						nutrientId: 1004,
						nutrientName: "Total Fat",
						value: 0,
						unitName: "G",
					},
					{ nutrientId: 1005, nutrientName: "Carbs", value: 2, unitName: "G" },
					{
						nutrientId: 1003,
						nutrientName: "Protein",
						value: 0,
						unitName: "G",
					},
				],
				qualitativeFacts: [],
				serving: { label: "1 can", gramWeight: 355 },
				confidence: 95,
			},
		});
		const { onCreate } = await scanBarcodeInForm({
			status: "found",
			draft: {
				...scannedProductDraft,
				servingLabel: "",
				servingWeightGrams: null,
				hasSourceServing: false,
				nutrients: scannedProductDraft.nutrients.filter(
					(nutrient) => nutrient.nutrientId === 1093,
				),
				reportedNutrientIds: [1093],
			},
		});

		const region = await screen.findByRole("region", {
			name: "Is this your product?",
		});
		const card = within(region);
		expect(
			card.getByText(/take one photo of the nutrition label/i),
		).toBeVisible();
		expect(
			card.queryByRole("button", { name: /add to fridge/i }),
		).not.toBeInTheDocument();

		await fireEvent.change(
			card.getByLabelText("Choose existing nutrition facts photo"),
			{
				target: {
					files: [new File(["label"], "label.png", { type: "image/png" })],
				},
			},
		);

		expect(
			await card.findByText(
				"Filled in 5 values from your photo. Compare them with the package.",
			),
		).toBeVisible();
		const add = await card.findByRole("button", { name: /add to fridge/i });
		expect(card.getByText(/^per serving · /i)).toBeInTheDocument();
		// The scan's per-100 g sodium moves to the label's 355 g serving.
		await fireEvent.click(
			card.getByRole("button", { name: /see all \d+ values/i }),
		);
		expect(
			within(
				document.getElementById("scan-review-values") as HTMLElement,
			).getByText("17.8 mg"),
		).toBeInTheDocument();

		// Values typed or read by the person need photos to be shared, so the
		// form asks; saving privately needs nothing more.
		await fireEvent.click(add);
		await fireEvent.click(
			await screen.findByRole("button", { name: /save just for me/i }),
		);
		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		const saved = onCreate.mock.calls[0][0] as {
			foodNutrients: { nutrientId: number; value: number }[];
		};
		const savedValue = (nutrientId: number) =>
			saved.foodNutrients.find((item) => item.nutrientId === nutrientId)?.value;
		expect(savedValue(1093)).toBeCloseTo(5, 2);
		expect(savedValue(1008)).toBeCloseTo(10 / 3.55, 2);
	});

	it("keeps the label photo off the card when only a non-label detail is missing", async () => {
		await scanBarcodeInForm({
			status: "found",
			draft: {
				...scannedProductDraft,
				categories: [],
				resolvedCategory: undefined,
				categoryResolution: undefined,
			},
		});

		const region = await screen.findByRole("region", {
			name: "Is this your product?",
		});
		expect(
			within(region).getByText(/finish them from your package/i),
		).toBeVisible();
		expect(
			within(region).queryByLabelText("Choose existing nutrition facts photo"),
		).not.toBeInTheDocument();
	});

	const packagePhotoReadings = {
		front: {
			productName: "Photo tomato product",
			brand: "Photo brand",
			packageQuantity: {
				label: "NET WT 14.5 OZ (411g)",
				amount: 411,
				unit: "g" as const,
			},
			frontClaims: ["Organic"],
		},
		nutrition: {
			basis: "100g" as const,
			serving: null,
			nutrients: [
				{
					nutrientId: 1079,
					nutrientName: "Dietary Fiber",
					value: 1.5,
					unitName: "G",
				},
			],
			notSignificantSourceOf: [],
		},
		ingredient: {
			ingredients: "Tomatoes, salt",
			contains: [],
			mayContain: ["Celery"],
		},
	};
	const providerDraftWithGaps = {
		...scannedProductDraft,
		brandOwner: "",
		source: "open-food-facts" as const,
		sourceLabel: "Open Food Facts",
		sourceReference: scannedProductDraft.barcode,
		nutrients: scannedProductDraft.nutrients.filter(
			(nutrient) => nutrient.nutrientId !== 1079,
		),
		reportedNutrientIds: scannedProductDraft.reportedNutrientIds.filter(
			(nutrientId) => nutrientId !== 1079,
		),
	};

	it("offers what the package photos add on the card and fills it in only on request", async () => {
		const { onCreate } = await scanBarcodeInForm({
			status: "found",
			draft: providerDraftWithGaps,
			packagePhotoReadings,
		});

		const region = await screen.findByRole("region", {
			name: "Is this your product?",
		});
		const card = within(region);
		const offer = within(
			card.getByRole("group", { name: "Also on the package photos" }),
		);
		expect(offer.getByText("Photo brand")).toBeInTheDocument();
		expect(offer.getByText("NET WT 14.5 OZ (411g)")).toBeInTheDocument();
		expect(offer.getByText("Tomatoes, salt")).toBeInTheDocument();
		expect(offer.getByText("Celery")).toBeInTheDocument();
		expect(offer.getByText("1.5 g")).toBeInTheDocument();
		// The provider named the product, and front claims are never offered.
		expect(offer.queryByText("Photo tomato product")).not.toBeInTheDocument();
		expect(offer.queryByText("Organic")).not.toBeInTheDocument();
		// Nothing changes until the person asks.
		expect(card.queryByText("Photo brand · Other")).not.toBeInTheDocument();
		const sourceLineBeforeFill = card.getByText(/^Filled in from /).textContent;

		await fireEvent.click(offer.getByRole("button", { name: "Fill these in" }));

		expect(
			await card.findByText(
				"Filled in 5 details from the package photos. Compare them with the package.",
			),
		).toBeVisible();
		expect(
			card.queryByRole("group", { name: "Also on the package photos" }),
		).not.toBeInTheDocument();
		expect(card.getByText("Photo brand · Other")).toBeInTheDocument();
		// The provider is not credited with what the photos filled in.
		expect(card.getByText(/^Filled in from /).textContent).toBe(
			sourceLineBeforeFill,
		);

		// Details read from photos need label photos to be shared, as typed ones
		// do; saving privately needs nothing more.
		await fireEvent.click(card.getByRole("button", { name: /add to fridge/i }));
		await fireEvent.click(
			await screen.findByRole("button", { name: /save just for me/i }),
		);
		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		const saved = onCreate.mock.calls[0][0] as {
			brandOwner?: string;
			ingredients?: string;
			traces?: string[];
			packageQuantity?: unknown;
			fieldProvenance?: Record<string, { source: string }>;
			foodNutrients: { nutrientId: number; value: number }[];
		};
		expect(saved).toMatchObject({
			brandOwner: "Photo brand",
			ingredients: "Tomatoes, salt",
			traces: ["Celery"],
			packageQuantity: {
				label: "NET WT 14.5 OZ (411g)",
				amount: 411,
				unit: "g",
			},
		});
		expect(saved.fieldProvenance?.brandOwner?.source).toBe("user-label");
		expect(saved.fieldProvenance?.ingredients?.source).toBe("user-label");
		expect(
			saved.foodNutrients.find((item) => item.nutrientId === 1079)?.value,
		).toBeCloseTo(1.5, 3);
	});

	it("never offers package photo details for a catalog product", async () => {
		await scanBarcodeInForm({
			status: "found",
			draft: {
				...providerDraftWithGaps,
				source: "shared-catalog" as const,
				sourceLabel: "blendCalc",
				sourceReference: "shared-product-id",
			},
			packagePhotoReadings,
		});

		const region = await screen.findByRole("region", {
			name: "Is this your product?",
		});
		expect(
			within(region).queryByRole("group", {
				name: "Also on the package photos",
			}),
		).not.toBeInTheDocument();
		expect(
			within(region).queryByRole("button", { name: "Fill these in" }),
		).not.toBeInTheDocument();
	});

	it("shows one card with Type it in when a scanned barcode is not found", async () => {
		await scanBarcodeInForm({
			status: "not-found",
			barcode: scannedBarcode.canonicalValue,
		});

		expect(
			await screen.findByRole("region", {
				name: "We don't have this one yet",
			}),
		).toBeInTheDocument();
		expect(screen.getByText("Barcode 04006381333931")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Scan again" })).toBeVisible();

		await fireEvent.click(screen.getByRole("button", { name: "Type it in" }));
		await waitFor(() =>
			expect(screen.getByLabelText(/food name/i)).toBeVisible(),
		);
		expect(screen.getByLabelText(/upc \/ barcode/i)).toHaveValue(
			"04006381333931",
		);
	});

	it("reopens the scanner from Scan again", async () => {
		const onScanAgain = vi.fn();
		await scanBarcodeInForm(
			{ status: "found", draft: scannedProductDraft },
			{ onScanAgain },
		);

		await fireEvent.click(
			await screen.findByRole("button", { name: "Scan again" }),
		);

		expect(onScanAgain).toHaveBeenCalledOnce();
	});

	it("turns default sharing on again when the same product is scanned again", async () => {
		const { view, detectAgain } = await scanBarcodeInForm({
			status: "found",
			draft: scannedProductDraft,
		});
		await screen.findByRole("region", { name: "Is this your product?" });
		await waitFor(() =>
			expect(validateBarcodeProductForSharing).toHaveBeenCalled(),
		);
		const checksBeforeRescan =
			validateBarcodeProductForSharing.mock.calls.length;

		barcodeLookupMocks.lookupBarcodeProduct.mockReturnValueOnce(
			Promise.resolve({ status: "found", draft: scannedProductDraft }),
		);
		await view.rerender({ scanSignal: 2 });
		await waitFor(() =>
			expect(barcodeScannerMocks.startWebBarcodeScanner).toHaveBeenCalledTimes(
				2,
			),
		);
		detectAgain();

		// The scan cleared the answer, so the same product is checked again.
		await waitFor(() =>
			expect(validateBarcodeProductForSharing).toHaveBeenCalledTimes(
				checksBeforeRescan + 1,
			),
		);
		await fireEvent.click(
			await screen.findByRole("button", { name: "Fix something" }),
		);
		await waitFor(() =>
			expect(screen.getByLabelText(/share with community/i)).toBeChecked(),
		);
	});

	it("requires explicit package ABV for a regulated alcohol label", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		await fillIdentityStep("Test hard lemonade");
		const labelFormat = await screen.findByRole("combobox", {
			name: "Label format optional",
		});
		await fireEvent.click(labelFormat);
		await fireEvent.click(
			screen.getByRole("option", { name: "Alcohol beverage label" }),
		);

		expect(screen.getByLabelText(/alcohol by volume/i)).toBeRequired();
		await fireEvent.click(getSaveButton());
		expect(
			screen.getAllByText("Add the alcohol percentage shown on the package")
				.length,
		).toBeGreaterThan(0);
		expect(onCreate).not.toHaveBeenCalled();

		await fireEvent.input(screen.getByLabelText(/alcohol by volume/i), {
			target: { value: "6.5" },
		});
		expect(
			screen.getByText(/legally omit standard nutrition/i),
		).toBeInTheDocument();
		expect(screen.getByLabelText(/calories/i)).not.toBeRequired();
		expect(screen.queryByText("Calories is required")).not.toBeInTheDocument();
		await fireEvent.click(getSaveButton());

		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(onCreate.mock.calls[0][0]).toMatchObject({
			alcoholByVolume: {
				percent: 6.5,
				valueStatus: "reported",
				basis: "volume-percent",
			},
			regulatoryDisclosure: {
				profileKey: "us-ttb-alcohol-beverage-v1",
				evidenceStatus: "user-reported",
			},
			hasSourceServing: false,
			foodNutrients: [],
		});
	});

	it("restores an unsaved draft after the form remounts", async () => {
		const firstRender = render(CustomIngredientForm, {
			props: { onCreate: vi.fn() },
		});

		await fireEvent.input(screen.getByLabelText(/food name/i), {
			target: { value: "QA Recovery Ingredient" },
		});
		await waitFor(() =>
			expect(
				Object.keys(sessionStorage).some((key) =>
					key.includes("blendcalc-manual-entry-draft-v1"),
				),
			).toBe(true),
		);
		firstRender.unmount();

		render(CustomIngredientForm, {
			props: { onCreate: vi.fn() },
		});

		await waitFor(() =>
			expect(screen.getByLabelText(/food name/i)).toHaveValue(
				"QA Recovery Ingredient",
			),
		);
	});

	it("lets a private save continue without the sharing-only nutrients but not without Calories", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		await openEmptyMacrosStep();
		expect(screen.getByLabelText(/calories/i)).toBeRequired();
		expect(screen.getByLabelText(/total fat/i)).not.toBeRequired();
		for (const [label, value] of [
			[/calories/i, "50"],
			[/total fat/i, "0"],
			[/total carbohydrates/i, "13"],
			[/protein/i, "0"],
			[/sodium/i, "0"],
		] as const) {
			await fireEvent.input(screen.getByLabelText(label), {
				target: { value },
			});
		}
		await fireEvent.input(screen.getByLabelText(/total fat/i), {
			target: { value: "" },
		});
		await fireEvent.input(screen.getByLabelText(/calories/i), {
			target: { value: "" },
		});
		await fireEvent.click(getSaveButton());

		expect(screen.queryByText("Total fat is required")).not.toBeInTheDocument();
		expect(screen.getAllByText("Calories is required").length).toBeGreaterThan(
			0,
		);
		expect(onCreate).not.toHaveBeenCalled();

		await fireEvent.input(screen.getByLabelText(/calories/i), {
			target: { value: "50" },
		});
		await fireEvent.click(getSaveButton());
		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
	});

	it("accepts a reported zero as the Calories value of a private save", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		await openEmptyMacrosStep();
		await fireEvent.click(getSaveButton());
		expect(screen.getAllByText("Calories is required").length).toBeGreaterThan(
			0,
		);

		await fireEvent.input(screen.getByLabelText(/calories/i), {
			target: { value: "0" },
		});
		expect(screen.queryByText("Calories is required")).not.toBeInTheDocument();
		await fireEvent.click(getSaveButton());
		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
	});

	it("only offers real list destinations after saving", async () => {
		render(CustomIngredientForm, {
			props: {
				onCreate: vi.fn(),
			},
		});

		await fillRequiredCustomIngredient("List destination snack");

		await fireEvent.click(
			screen.getByRole("combobox", { name: /add after saving/i }),
		);
		expect(screen.getByRole("option", { name: "Fridge" })).toBeInTheDocument();
		expect(
			screen.getByRole("option", { name: "Shopping List" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("option", { name: /save only/i }),
		).not.toBeInTheDocument();
	});

	it("creates a custom ingredient from label nutrition values", async () => {
		const onCreate = vi.fn();
		const onClose = vi.fn();
		render(CustomIngredientForm, {
			props: {
				onCreate,
				onClose,
			},
		});

		await fillRequiredCustomIngredient("Chocolate cookies");

		await fireEvent.click(getSaveButton());

		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(onCreate.mock.calls[0][0]).toMatchObject({
			description: "Chocolate cookies",
			customFood: true,
			customServingLabel: "34g serving",
			customServingWeightGrams: 34,
		});
		expect(ingredientListMocks.addFoodToIngredientList).toHaveBeenCalledWith(
			MIX_STORAGE_KEYS.fridge,
			expect.objectContaining({ description: "Chocolate cookies" }),
		);
		await waitFor(() =>
			expect(screen.getByLabelText(/food name/i)).toHaveValue(""),
		);
		expect(onClose).not.toHaveBeenCalled();
	});

	it("saves a private ingredient when a catalog-required nutrient is unknown", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		await fillRequiredCustomIngredient("Unsalted test label", {
			sodium: null,
		});

		await fireEvent.click(getSaveButton());

		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(onCreate.mock.calls[0][0].foodNutrients).not.toEqual(
			expect.arrayContaining([expect.objectContaining({ nutrientId: 1093 })]),
		);
	});

	it("accepts typed zero values for required manual nutrients", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		await fillRequiredCustomIngredient("Zero fat label", {
			fat: "0",
			protein: "0",
			sodium: "0",
		});
		await fireEvent.click(getSaveButton());

		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		const savedNutrients = onCreate.mock.calls[0][0].foodNutrients;
		expect(savedNutrients).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ nutrientId: 1004, value: 0 }),
				expect.objectContaining({ nutrientId: 1003, value: 0 }),
				expect.objectContaining({ nutrientId: 1093, value: 0 }),
			]),
		);
	});

	it("requires choosing a real category instead of the placeholder", async () => {
		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });

		const categoryTrigger = await screen.findByRole("button", {
			name: "Category",
		});
		expect(categoryTrigger).toHaveTextContent("Choose a category");

		await chooseCategory();
		expect(categoryTrigger).toHaveTextContent("Other");
	});

	it("blocks a stale selected category when the category catalog is unavailable", async () => {
		categoryPickerMocks.loadFoodCategoryPickerData.mockResolvedValue({
			suggestions: [],
			common: [],
			results: [],
		});
		const initialFood = createCustomFood({
			name: "QA Missing Reference Data",
			servingWeightGrams: 100,
			nutrients: makeTestNutrients({
				calories: 100,
				fat: 1,
				carbs: 20,
				fiber: 0,
				sugar: 0,
				protein: 2,
				sodium: 10,
			}),
			categories: ["Jams"],
			categoryOptionId: "jams",
			customFood: true,
		});

		const onCreate = vi.fn();
		render(CustomIngredientForm, {
			props: { initialFood, onCreate },
		});

		await waitFor(() =>
			expect(categoryPickerMocks.loadFoodCategoryPickerData).toHaveBeenCalled(),
		);

		await fireEvent.click(getSaveButton());

		expect(
			screen.getAllByText(
				"Food categories are unavailable. Try again after categories finish syncing.",
			).length,
		).toBeGreaterThan(0);
		expect(onCreate).not.toHaveBeenCalled();
	});

	it("can add a saved custom ingredient directly to the shopping list", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, {
			props: {
				onCreate,
			},
		});

		await fillRequiredCustomIngredient("Shelf stable snack", {
			destination: MIX_STORAGE_KEYS.shoppingList,
		});
		await fireEvent.click(getSaveButton());

		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(ingredientListMocks.addFoodToIngredientList).toHaveBeenCalledWith(
			MIX_STORAGE_KEYS.shoppingList,
			expect.objectContaining({ description: "Shelf stable snack" }),
		);
	});

	it("disables saving when the selected list already contains the barcode", async () => {
		const onCreate = vi.fn();
		const identityKey = "barcode:04006381333931";
		render(CustomIngredientForm, {
			props: {
				onCreate,
				ingredientListIndex: {
					[MIX_STORAGE_KEYS.fridge]: {
						foodIds: [41],
						foodIdentityKeys: [identityKey],
					},
					[MIX_STORAGE_KEYS.shoppingList]: {
						foodIds: [],
						foodIdentityKeys: [],
					},
				},
			},
		});

		await fillRequiredCustomIngredient("Existing barcode snack", {
			barcode: "4006381333931",
		});

		const alreadySaved = screen.getByRole("button", {
			name: "Already saved",
		});
		expect(alreadySaved).toBeDisabled();
		expect(screen.getByText(/already saved in Fridge/i)).toBeInTheDocument();
		await fireEvent.click(alreadySaved);
		expect(customFoodMocks.saveCustomFood).not.toHaveBeenCalled();
		expect(onCreate).not.toHaveBeenCalled();
	});

	it("offers and confirms moving an existing barcode to the selected list", async () => {
		const onCreate = vi.fn();
		const onClose = vi.fn();
		const identityKey = "barcode:04006381333931";
		const existingFoodId = -9_280_001;
		render(CustomIngredientForm, {
			props: {
				onCreate,
				onClose,
				moveConfirmationRouteOpen: true,
				ingredientListIndex: {
					[MIX_STORAGE_KEYS.fridge]: {
						foodIds: [existingFoodId],
						foodIdentityKeys: [identityKey],
					},
					[MIX_STORAGE_KEYS.shoppingList]: {
						foodIds: [],
						foodIdentityKeys: [],
					},
				},
			},
		});

		await fillRequiredCustomIngredient("Existing barcode snack", {
			barcode: "4006381333931",
			destination: MIX_STORAGE_KEYS.shoppingList,
		});
		await fireEvent.click(
			screen.getByRole("button", { name: "Move to Shopping List" }),
		);
		expect(
			await screen.findByRole("region", { name: "Move this ingredient?" }),
		).toHaveTextContent(
			"Existing barcode snack is currently in Fridge. Move it to Shopping List?",
		);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		const cancel = screen.getByRole("button", { name: "Cancel" });
		await waitFor(() => expect(cancel).toHaveFocus());
		await fireEvent.click(cancel);
		expect(
			screen.getByRole("button", { name: "Move to Shopping List" }),
		).toBeInTheDocument();
		expect(
			ingredientListMocks.moveIngredientListItemById,
		).not.toHaveBeenCalled();

		await fireEvent.click(
			screen.getByRole("button", { name: "Move to Shopping List" }),
		);
		expect(customFoodMocks.saveCustomFood).not.toHaveBeenCalled();
		await fireEvent.click(screen.getByRole("button", { name: "Move" }));

		await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
		expect(ingredientListMocks.moveIngredientListItemById).toHaveBeenCalledWith(
			MIX_STORAGE_KEYS.fridge,
			MIX_STORAGE_KEYS.shoppingList,
			existingFoodId,
		);
		expect(customFoodMocks.saveCustomFood).not.toHaveBeenCalled();
		expect(ingredientListMocks.moveFoodToIngredientList).not.toHaveBeenCalled();
		expect(onCreate).not.toHaveBeenCalled();
	});

	it("confirms the reverse Shopping List to Fridge move inline", async () => {
		const identityKey = "barcode:04006381333931";
		render(CustomIngredientForm, {
			props: {
				onCreate: vi.fn(),
				moveConfirmationRouteOpen: true,
				ingredientListIndex: {
					[MIX_STORAGE_KEYS.fridge]: {
						foodIds: [],
						foodIdentityKeys: [],
					},
					[MIX_STORAGE_KEYS.shoppingList]: {
						foodIds: [72],
						foodIdentityKeys: [identityKey],
					},
				},
			},
		});

		await fillRequiredCustomIngredient("Existing barcode snack", {
			barcode: "4006381333931",
		});
		await fireEvent.click(
			screen.getByRole("button", { name: "Move to Fridge" }),
		);
		expect(
			await screen.findByRole("region", { name: "Move this ingredient?" }),
		).toHaveTextContent(
			"Existing barcode snack is currently in Shopping List. Move it to Fridge?",
		);
		await fireEvent.click(screen.getByRole("button", { name: "Move" }));

		await waitFor(() =>
			expect(
				ingredientListMocks.moveIngredientListItemById,
			).toHaveBeenCalledWith(
				MIX_STORAGE_KEYS.shoppingList,
				MIX_STORAGE_KEYS.fridge,
				72,
			),
		);
	});

	it("cancels the inline move when browser navigation closes its route", async () => {
		const identityKey = "barcode:04006381333931";
		const ingredientListIndex = {
			[MIX_STORAGE_KEYS.fridge]: {
				foodIds: [81],
				foodIdentityKeys: [identityKey],
			},
			[MIX_STORAGE_KEYS.shoppingList]: {
				foodIds: [],
				foodIdentityKeys: [],
			},
		};
		const props = {
			onCreate: vi.fn(),
			moveConfirmationRouteOpen: true,
			ingredientListIndex,
		};
		const view = render(CustomIngredientForm, { props });

		await fillRequiredCustomIngredient("Existing barcode snack", {
			barcode: "4006381333931",
			destination: MIX_STORAGE_KEYS.shoppingList,
		});
		await fireEvent.click(
			screen.getByRole("button", { name: "Move to Shopping List" }),
		);
		expect(
			await screen.findByRole("region", { name: "Move this ingredient?" }),
		).toBeInTheDocument();

		await view.rerender({ ...props, moveConfirmationRouteOpen: false });
		await waitFor(() =>
			expect(
				screen.queryByRole("region", { name: "Move this ingredient?" }),
			).not.toBeInTheDocument(),
		);
		expect(
			ingredientListMocks.moveIngredientListItemById,
		).not.toHaveBeenCalled();
	});

	it("asks before moving an existing fridge item to shopping", async () => {
		const onCreate = vi.fn();
		ingredientListMocks.addFoodToIngredientList.mockResolvedValue(
			"move-required:fridge",
		);
		render(CustomIngredientForm, {
			props: { onCreate, moveConfirmationRouteOpen: true },
		});

		await fillRequiredCustomIngredient("Existing list snack", {
			destination: MIX_STORAGE_KEYS.shoppingList,
		});
		await fireEvent.click(getSaveButton());

		expect(
			await screen.findByRole("region", { name: "Move this ingredient?" }),
		).toHaveTextContent("currently in Fridge");
		expect(screen.getByRole("button", { name: "Move" })).toBeInTheDocument();
		expect(onCreate).not.toHaveBeenCalled();
	});

	it("moves a confirmed manual-entry item without leaving the old list copy", async () => {
		const onCreate = vi.fn();
		ingredientListMocks.addFoodToIngredientList.mockResolvedValue(
			"move-required:fridge",
		);
		render(CustomIngredientForm, {
			props: { onCreate, moveConfirmationRouteOpen: true },
		});

		await fillRequiredCustomIngredient("Confirmed list move", {
			destination: MIX_STORAGE_KEYS.shoppingList,
		});
		await fireEvent.click(getSaveButton());
		await fireEvent.click(await screen.findByRole("button", { name: "Move" }));

		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(ingredientListMocks.moveFoodToIngredientList).toHaveBeenCalledWith(
			MIX_STORAGE_KEYS.shoppingList,
			expect.objectContaining({ description: "Confirmed list move" }),
		);
		expect(
			ingredientListMocks.removeFoodFromIngredientList,
		).not.toHaveBeenCalled();
	});

	it("normalizes a manually entered barcode before saving", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		await fillRequiredCustomIngredient("Packaged snack", {
			barcode: "4006381333931",
		});
		await fireEvent.click(getSaveButton());
		await fireEvent.click(
			await screen.findByRole("button", { name: "Save just for me" }),
		);

		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(onCreate.mock.calls[0][0]).toMatchObject({
			description: "Packaged Snack",
			nameProvenance: "barcode",
			barcode: "04006381333931",
			barcodeSource: "manual",
		});
	});

	it("preserves the name casing for a barcode-free manual item", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		await fillRequiredCustomIngredient("MY PRIVATE TEST FOOD");
		await fireEvent.click(getSaveButton());

		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(onCreate.mock.calls[0][0]).toMatchObject({
			description: "MY PRIVATE TEST FOOD",
			nameProvenance: "user",
		});
	});

	it("shows an incomplete barcode warning before lookup", async () => {
		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });

		const barcodeInput = screen.getByLabelText(/upc \/ barcode/i);
		await fireEvent.input(barcodeInput, {
			target: { value: "12345" },
		});
		await fireEvent.blur(barcodeInput);

		expect(screen.getByText(/barcode is incomplete/i)).toBeInTheDocument();
		expect(barcodeLookupMocks.lookupBarcodeProduct).not.toHaveBeenCalled();
	});

	it("shows an exact official recall summary when product details are unavailable", async () => {
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "not-found",
			barcode: "00860014523120",
			safetyCheck: {
				status: "checked",
				alerts: [
					{
						id: "recall-1",
						providerKey: "fda-recalls",
						sourceName: "FDA Recalls",
						sourceAttribution: "U.S. Food and Drug Administration",
						alertType: "recall",
						status: "ongoing",
						productDescription: "Everything Sprouts Alfalfa Sprouts",
						reason: "Potential Salmonella and E. coli contamination.",
						sourceUrl: "https://www.fda.gov/example-recall",
						matchType: "exact_gtin",
						requiresPackageCheck: true,
						detectedAt: "2026-08-25T00:00:00.000Z",
					},
				],
			},
		});

		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });

		const barcodeInput = screen.getByLabelText(/upc \/ barcode/i);
		await fireEvent.input(barcodeInput, {
			target: { value: "860014523120" },
		});
		await fireEvent.blur(barcodeInput);

		expect(
			await screen.findByText(/this product may be part of an active recall/i),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: /view recall details/i }),
		).toBeInTheDocument();
		expect(screen.queryByText("Everything Sprouts Alfalfa Sprouts")).toBeNull();
		expect(screen.queryByText(/potential salmonella and e\. coli/i)).toBeNull();
		expect(
			screen.queryByRole("link", { name: /read the official notice/i }),
		).toBeNull();
	});

	it("checks a manually entered barcode without overwriting the typed label", async () => {
		const onCreate = vi.fn();
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "found",
			draft: {
				barcode: "04006381333931",
				name: "Reference tomato product",
				brandOwner: "Reference brand",
				servingLabel: "100g serving",
				servingWeightGrams: 100,
				nutrients: makeTestNutrients({
					calories: 18,
					fat: 0.2,
					carbs: 3.9,
					fiber: 1.2,
					sugar: 2.6,
					protein: 0.9,
					sodium: 5,
				}),
				reportedNutrientIds: [1008, 1004, 1005, 1003],
				categories: ["Other"],
				resolvedCategory: "Other",
				categoryResolution: createTestCategoryResolution("other", "Other"),
				source: "usda",
				sourceLabel: "USDA FDC",
				sourceReference: "12345",
			},
		});

		render(CustomIngredientForm, { props: { onCreate } });

		await fillRequiredCustomIngredient("Typed tomato label", {
			barcode: "4006381333931",
			calories: "120",
			fat: "3",
			carbs: "14",
			protein: "8",
		});

		expect(barcodeLookupMocks.lookupBarcodeProduct).toHaveBeenCalledWith(
			"04006381333931",
		);
		expect(screen.getByText(/barcode matched USDA FDC/i)).toBeInTheDocument();
		expect(
			screen.getByText(/reviewers can compare it with your typed label/i),
		).toBeInTheDocument();

		await fireEvent.click(getSaveButton());
		await fireEvent.click(
			await screen.findByRole("button", { name: "Save just for me" }),
		);

		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(onCreate.mock.calls[0][0]).toMatchObject({
			description: "Typed Tomato Label",
			nameProvenance: "barcode",
			barcode: "04006381333931",
			barcodeSource: "manual",
		});
	});

	it("offers optional autofill from a matched manual barcode", async () => {
		const onCreate = vi.fn();
		const draft = {
			barcode: "04006381333931",
			name: "Source tomato product",
			nameProvenance: "source" as const,
			brandOwner: "Source brand",
			servingLabel: "100g serving",
			servingWeightGrams: 100,
			nutrients: makeTestNutrients({
				calories: 18,
				fat: 0.2,
				carbs: 3.9,
				fiber: 1.2,
				sugar: 2.6,
				protein: 0.9,
				sodium: 5,
			}),
			reportedNutrientIds: [1008, 1004, 1005, 1003],
			categories: ["Other"],
			resolvedCategory: "Other",
			categoryResolution: createTestCategoryResolution("other", "Other"),
			source: "usda" as const,
			sourceLabel: "USDA FDC",
			sourceReference: "12345",
			image: {
				source: "open-food-facts" as const,
				sourceReference: "04006381333931",
				role: "front" as const,
				imageUrl: "https://images.example.test/source-tomato.jpg",
				licenseName: "CC BY-SA 3.0",
				licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
				attributionText: "Open Food Facts contributors",
				confidence: "source-verified" as const,
			},
		};
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "found",
			draft,
		});
		validateBarcodeProductForSharing.mockResolvedValue({
			status: "matched",
			barcode: draft.barcode,
			draft,
			defaultSharingAllowed: true,
		});

		render(CustomIngredientForm, { props: { onCreate } });

		await fireEvent.input(screen.getByLabelText(/food name/i), {
			target: { value: "Typed tomato label" },
		});
		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "4006381333931" },
		});

		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: /autofill/i }),
			).toBeInTheDocument(),
		);

		await fireEvent.click(screen.getByRole("button", { name: /autofill/i }));

		expect(screen.getByText("Share with community")).toBeInTheDocument();
		await waitFor(() =>
			expect(screen.getByLabelText(/share with community/i)).toBeChecked(),
		);
		const trustedProductImage = screen.getByRole("img", {
			name: "Full product package preview",
		});
		expect(trustedProductImage).toHaveAttribute(
			"src",
			"https://images.example.test/source-tomato.jpg",
		);
		expect(
			screen.getByText("Image: Open Food Facts contributors"),
		).toBeInTheDocument();
		expect(
			screen.getByText(/sharing is on so other people can find this product/i),
		).toBeInTheDocument();
		expect(
			screen.queryByLabelText(/nutrition facts label/i),
		).not.toBeInTheDocument();
		expect(screen.queryByLabelText(/^barcode$/i)).not.toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Replace product image" }),
		).toBeEnabled();
		expect(
			screen.queryByRole("button", { name: "Rotate 90° clockwise" }),
		).not.toBeInTheDocument();
		expect(screen.getByLabelText(/food name/i)).toHaveValue(
			"Source tomato product",
		);
		expect(screen.getByLabelText(/brand/i)).toHaveValue("Source brand");
		expect(screen.getByText(/autofilled from USDA FDC/i)).toBeInTheDocument();
		await fireEvent.click(getSaveButton());
		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(submitSharedProduct).toHaveBeenCalledOnce();
		expect(submitSharedProduct.mock.calls[0][1]).toEqual({
			frontPhoto: null,
			nutritionPhoto: null,
			barcodePhoto: null,
		});
		expect(onCreate.mock.calls[0][0]).toMatchObject({
			customFood: false,
			sourceKey: "usda",
			image: expect.objectContaining({
				imageUrl: "https://images.example.test/source-tomato.jpg",
			}),
		});
	});

	it("re-checks an edited autofilled product and keeps default sharing on", async () => {
		const draft = {
			barcode: "04006381333931",
			name: "Source tomato product",
			nameProvenance: "source" as const,
			brandOwner: "Source brand",
			servingLabel: "100g serving",
			servingWeightGrams: 100,
			nutrients: makeTestNutrients({
				calories: 18,
				fat: 0.2,
				carbs: 3.9,
				fiber: 1.2,
				sugar: 2.6,
				protein: 0.9,
				sodium: 5,
			}),
			reportedNutrientIds: [1008, 1004, 1005, 1003],
			categories: ["Other"],
			resolvedCategory: "Other",
			categoryResolution: createTestCategoryResolution("other", "Other"),
			source: "usda" as const,
			sourceLabel: "USDA FDC",
			sourceReference: "12345",
		};
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "found",
			draft,
		});
		validateBarcodeProductForSharing.mockResolvedValue({
			status: "matched",
			barcode: draft.barcode,
			draft,
			defaultSharingAllowed: true,
		});

		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });
		await fireEvent.input(screen.getByLabelText(/food name/i), {
			target: { value: "Typed tomato label" },
		});
		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "4006381333931" },
		});
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: /autofill/i }),
			).toBeInTheDocument(),
		);
		await fireEvent.click(screen.getByRole("button", { name: /autofill/i }));
		await waitFor(() =>
			expect(screen.getByLabelText(/share with community/i)).toBeChecked(),
		);

		const checksBeforeEdit = validateBarcodeProductForSharing.mock.calls.length;

		await fireEvent.input(screen.getByLabelText(/brand/i), {
			target: { value: "User corrected brand" },
		});

		await waitFor(() =>
			expect(validateBarcodeProductForSharing).toHaveBeenCalledTimes(
				checksBeforeEdit + 1,
			),
		);
		await waitFor(() =>
			expect(screen.getByLabelText(/share with community/i)).toBeChecked(),
		);
	});

	it("autofills an exact Open Food Facts product without unrelated provider values", async () => {
		const nutrients = makeTestNutrients({
			calories: 539,
			fat: 30.9,
			carbs: 57.5,
			fiber: 0,
			sugar: 56.3,
			protein: 6.3,
			sodium: 0.107,
		}).map((nutrient) => ({
			...nutrient,
			source: "open-food-facts" as const,
			sourceReference: "03017620422003",
			confidence: "unknown" as const,
		}));
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "found",
			draft: {
				barcode: "03017620422003",
				name: "Nutella",
				nameProvenance: "source",
				brandOwner: "Ferrero",
				servingLabel: "100g serving",
				servingWeightGrams: 100,
				nutrients,
				reportedNutrientIds: nutrients.map((nutrient) => nutrient.nutrientId),
				categories: ["Other"],
				resolvedCategory: "Other",
				categoryResolution: createTestCategoryResolution("other", "Other"),
				source: "open-food-facts",
				sourceKey: "open-food-facts",
				sourceLabel: "Open Food Facts",
				sourceReference: "03017620422003",
				fieldProvenance: {
					nutrition: {
						source: "open-food-facts",
						sourceReference: "03017620422003",
						confidence: "unknown",
					},
				},
			},
		});

		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });
		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "03017620422003" },
		});
		await fireEvent.click(
			await screen.findByRole("button", { name: /autofill/i }),
		);

		expect(screen.getByLabelText(/food name/i)).toHaveValue("Nutella");
		expect(
			await screen.findByText(/autofilled from Open Food Facts/i),
		).toBeInTheDocument();
		expect(screen.queryByText(/USDA/i)).not.toBeInTheDocument();
		expect(screen.queryByText(/Imported/i)).not.toBeInTheDocument();
		expect(screen.getByLabelText(/calories/i)).toHaveValue(539);
		expect(screen.getByLabelText(/total fat/i)).toHaveValue(30.9);
		expect(screen.getByLabelText(/total carbohydrates/i)).toHaveValue(57.5);
		expect(screen.getByLabelText(/protein/i)).toHaveValue(6.3);
		expect(screen.getByLabelText(/sodium/i)).toHaveValue(0.107);
		expect(screen.queryByDisplayValue("18")).not.toBeInTheDocument();
		expect(
			screen.getByText(/Not provided means that source did not report/i),
		).toBeInTheDocument();
	});

	it("requires complete image evidence before sharing an Open Food Facts-only match", async () => {
		const onLookupStateChange = vi.fn();
		const nutrients = makeTestNutrients({
			calories: 200,
			fat: 20,
			carbs: 6.7,
			fiber: 0,
			sugar: 3.3,
			protein: 0,
			sodium: 733,
		}).map((nutrient) => ({
			...nutrient,
			source: "open-food-facts" as const,
			sourceReference: "00051497279929",
			confidence: "unknown" as const,
		}));
		const draft = {
			barcode: "00051497279929",
			name: "Alabama White Sauce",
			nameProvenance: "source" as const,
			brandOwner: "OMC",
			servingLabel: "2 tbsp (30 g)",
			servingWeightGrams: 30,
			nutrients,
			reportedNutrientIds: nutrients.map((nutrient) => nutrient.nutrientId),
			categories: ["Sauces"],
			resolvedCategory: "Sauces",
			categoryResolution: createTestCategoryResolution("sauces", "Sauces"),
			source: "open-food-facts" as const,
			sourceKey: "open-food-facts",
			sourceLabel: "Open Food Facts",
			sourceReference: "00051497279929",
		};
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "found",
			draft,
		});
		validateBarcodeProductForSharing.mockResolvedValue({
			status: "matched",
			barcode: draft.barcode,
			draft,
			requiresCatalogEvidence: true,
		});

		render(CustomIngredientForm, {
			props: { onCreate: vi.fn(), onLookupStateChange },
		});
		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "00051497279929" },
		});
		await fireEvent.click(
			await screen.findByRole("button", { name: /autofill/i }),
		);
		onLookupStateChange.mockClear();
		await waitFor(() =>
			expect(screen.getByLabelText(/share with community/i)).toBeChecked(),
		);
		// The photo slots stay out of the way until sharing is asked for.
		expect(
			screen.queryByText(/photos for catalog review/i),
		).not.toBeInTheDocument();
		await fireEvent.click(
			screen.getByRole("button", { name: "Save and share" }),
		);

		await waitFor(() =>
			expect(
				screen.getByText(/photos for catalog review/i),
			).toBeInTheDocument(),
		);
		for (const label of [
			"Take front of package",
			"Choose existing front of package",
			"Take nutrition facts label",
			"Choose existing nutrition facts label",
			"Take barcode",
			"Choose existing barcode",
		]) {
			expect(screen.getByLabelText(label)).toHaveAttribute(
				"aria-required",
				"true",
			);
		}
		expect(onLookupStateChange).not.toHaveBeenCalledWith(true);
	});

	it("uses an exact catalog category when a matching product is autofilled", async () => {
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "found",
			draft: {
				barcode: "00021130462506",
				name: "Strawberry Jelly, Strawberry",
				nameProvenance: "source",
				brandOwner: "QA Pantry",
				servingLabel: "1 tbsp (20 g)",
				servingWeightGrams: 20,
				nutrients: makeTestNutrients({
					calories: 250,
					fat: 0,
					carbs: 65,
					fiber: 0,
					sugar: 60,
					protein: 0,
					sodium: 10,
				}),
				reportedNutrientIds: [1008, 1004, 1005, 1003, 1093],
				categories: ["Jams"],
				resolvedCategory: "Jams",
				categoryResolution: createTestCategoryResolution("jams", "Jams"),
				source: "shared-catalog",
				sourceLabel: "blendCalc catalog",
				sourceReference: "00021130462506",
			},
		});

		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });
		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "00021130462506" },
		});
		await fireEvent.click(
			await screen.findByRole("button", { name: /autofill/i }),
		);

		expect(
			await screen.findByText(
				/already exists in blendCalc with matching data/i,
			),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Category" })).toHaveTextContent(
			"Jams",
		);
	});

	it("detaches provider authority when an autofilled barcode is cleared", async () => {
		const onCreate = vi.fn();
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "found",
			draft: {
				barcode: "04006381333931",
				name: "Source tomato product",
				nameProvenance: "source",
				brandOwner: "Source brand",
				servingLabel: "100g serving",
				servingWeightGrams: 100,
				serving: {
					label: "100g serving",
					gramWeight: 100,
					isPrimary: true,
					origin: "package-label",
					gramWeightMethod: "source-reported",
					source: "usda",
					sourceReference: "12345",
					confidence: "imported",
				},
				nutrients: makeTestNutrients({
					calories: 18,
					fat: 0.2,
					carbs: 3.9,
					fiber: 1.2,
					sugar: 2.6,
					protein: 0.9,
					sodium: 5,
				}).map((nutrient) => ({
					...nutrient,
					source: "usda" as const,
					sourceReference: "12345",
					confidence: "imported" as const,
				})),
				reportedNutrientIds: [1008, 1004, 1005, 1003, 1093],
				categories: ["Other"],
				resolvedCategory: "Other",
				categoryResolution: createTestCategoryResolution("other", "Other"),
				ingredients: "Tomatoes",
				ingredientList: ["Tomatoes"],
				sourceMetadata: { language: "en", revision: 2 },
				fieldProvenance: {
					nutrition: {
						source: "usda",
						sourceReference: "12345",
						confidence: "imported",
					},
					ingredients: {
						source: "usda",
						sourceReference: "12345",
						confidence: "imported",
					},
				},
				source: "usda",
				sourceKey: "usda",
				sourceLabel: "USDA FDC",
				sourceReference: "12345",
				hasSourceServing: true,
			},
		});

		render(CustomIngredientForm, { props: { onCreate } });
		await fireEvent.input(screen.getByLabelText(/food name/i), {
			target: { value: "Typed tomato label" },
		});
		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "4006381333931" },
		});
		await fireEvent.click(
			await screen.findByRole("button", { name: /autofill/i }),
		);

		expect(
			await screen.findByText(/autofilled from USDA FDC/i),
		).toBeInTheDocument();
		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "" },
		});
		expect(
			screen.queryByText(/autofilled from USDA FDC/i),
		).not.toBeInTheDocument();

		await fireEvent.click(getSaveButton());
		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());

		const savedFood = onCreate.mock.calls[0][0];
		expect(savedFood).toMatchObject({
			customFood: true,
			foodIdentityType: "private-custom",
			hasSourceServing: true,
			ingredients: "Tomatoes",
		});
		expect(savedFood.foodServings).toEqual([
			expect.objectContaining({
				label: "100g serving",
				gramWeight: 100,
				isPrimary: true,
				origin: "user-entered",
				gramWeightMethod: "user-reported",
				source: "user-label",
				confidence: "user-reported",
			}),
		]);
		expect(savedFood.barcode).toBeUndefined();
		expect(savedFood.sourceKey).toBeUndefined();
		expect(savedFood.sourceMetadata).toBeUndefined();
		expect(savedFood.fieldProvenance).toBeUndefined();
		expect(savedFood.foodNutrients).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					nutrientId: 1008,
					source: "user-label",
					confidence: "user-reported",
				}),
			]),
		);
		expect(
			savedFood.foodNutrients.every(
				(nutrient: { sourceReference?: string }) =>
					nutrient.sourceReference === undefined,
			),
		).toBe(true);
		expect(submitSharedProduct).not.toHaveBeenCalled();
	});

	it("detaches the previous source before a replacement barcode is revalidated", async () => {
		const onCreate = vi.fn();
		barcodeLookupMocks.lookupBarcodeProduct
			.mockResolvedValueOnce({
				status: "found",
				draft: {
					barcode: "04006381333931",
					name: "Source tomato product",
					nameProvenance: "source",
					brandOwner: "Source brand",
					servingLabel: "100g serving",
					servingWeightGrams: 100,
					nutrients: makeTestNutrients({
						calories: 18,
						fat: 0.2,
						carbs: 3.9,
						fiber: 1.2,
						sugar: 2.6,
						protein: 0.9,
						sodium: 5,
					}).map((nutrient) => ({
						...nutrient,
						source: "usda" as const,
						sourceReference: "12345",
						confidence: "imported" as const,
					})),
					reportedNutrientIds: [1008, 1004, 1005, 1003, 1093],
					categories: ["Other"],
					resolvedCategory: "Other",
					categoryResolution: createTestCategoryResolution("other", "Other"),
					sourceMetadata: { language: "en", revision: 2 },
					fieldProvenance: {
						nutrition: {
							source: "usda",
							sourceReference: "12345",
							confidence: "imported",
						},
					},
					source: "usda",
					sourceKey: "usda",
					sourceLabel: "USDA FDC",
					sourceReference: "12345",
				},
			})
			.mockResolvedValue({
				status: "not-found",
				barcode: "00021130462506",
			});

		render(CustomIngredientForm, { props: { onCreate } });
		await fireEvent.input(screen.getByLabelText(/food name/i), {
			target: { value: "Typed tomato label" },
		});
		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "4006381333931" },
		});
		await fireEvent.click(
			await screen.findByRole("button", { name: /autofill/i }),
		);

		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "00021130462506" },
		});
		await fireEvent.blur(screen.getByLabelText(/upc \/ barcode/i));
		await waitFor(() =>
			expect(
				screen.getByText(/no source match found for this barcode/i),
			).toBeInTheDocument(),
		);

		await fireEvent.click(getSaveButton());
		await fireEvent.click(
			await screen.findByRole("button", { name: "Save just for me" }),
		);
		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());

		const savedFood = onCreate.mock.calls[0][0];
		expect(savedFood).toMatchObject({
			barcode: "00021130462506",
			barcodeSource: "manual",
			customFood: true,
			foodIdentityType: "private-custom",
		});
		expect(savedFood.sourceKey).toBeUndefined();
		expect(savedFood.sourceMetadata).toBeUndefined();
		expect(savedFood.fieldProvenance).toBeUndefined();
		expect(submitSharedProduct).not.toHaveBeenCalled();
	});

	it("keeps unresolved barcode autofill on Identity until a canonical category is chosen", async () => {
		categoryPickerMocks.loadFoodCategoryPickerData.mockResolvedValue({
			suggestions: [
				{
					id: "protein-bars",
					label: "Protein Bars",
					observationCount: 47,
					sourceCount: 1,
					verificationStatus: "single_source",
				},
			],
			common: [],
			results: [],
		});
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "found",
			draft: {
				barcode: "00850000487260",
				name: "Barebells Chocolate Dough Protein Bar",
				nameProvenance: "source",
				brandOwner: "Barebells",
				servingLabel: "1 bar",
				servingWeightGrams: 55,
				nutrients: makeTestNutrients({
					calories: 200,
					fat: 7,
					carbs: 20,
					fiber: 3,
					sugar: 2,
					protein: 20,
					sodium: 180,
				}),
				reportedNutrientIds: [1008, 1004, 1005, 1003, 1093],
				categories: [],
				source: "usda",
				sourceLabel: "USDA FDC",
				sourceReference: "test-protein-bar",
			},
		});

		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });
		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "00850000487260" },
		});
		await fireEvent.click(
			await screen.findByRole("button", { name: /autofill/i }),
		);

		expect(screen.getByLabelText(/food name/i)).toHaveValue(
			"Barebells Chocolate Dough Protein Bar",
		);
		expect(
			screen.getByText(/barcode found, but.*trusted category/i),
		).toBeInTheDocument();
		expect(
			screen.queryByText(/^please select a category/i),
		).not.toBeInTheDocument();
		await fireEvent.click(screen.getByRole("button", { name: "Category" }));
		await fireEvent.click(
			await screen.findByRole("button", { name: "Protein Bars" }),
		);
		expect(screen.getByRole("button", { name: "Category" })).toHaveTextContent(
			"Protein Bars",
		);

		expect(screen.getByLabelText(/^grams/i)).toHaveValue(55);
	});

	it("does not offer community sharing when an autofilled catalog product is unchanged", async () => {
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "found",
			draft: {
				barcode: "00021130462506",
				name: "Strawberry Jelly, Strawberry",
				nameProvenance: "source",
				brandOwner: "Safeway, Inc.",
				servingLabel: "50g serving",
				servingWeightGrams: 50,
				nutrients: makeTestNutrients({
					calories: 50,
					fat: 0,
					carbs: 13,
					fiber: 0,
					sugar: 9,
					protein: 0,
					sodium: 0,
				}),
				reportedNutrientIds: [1008, 1004, 1005, 1003, 1093],
				categories: ["Jams"],
				resolvedCategory: "Jams",
				categoryResolution: createTestCategoryResolution("jams", "Jams"),
				source: "shared-catalog",
				sourceLabel: "blendCalc verified catalog",
				sourceReference: "shared-product-1",
			},
		});

		render(CustomIngredientForm, {
			props: {
				onCreate: vi.fn(),
				ingredientListIndex: {
					[MIX_STORAGE_KEYS.fridge]: {
						foodIds: [91],
						foodIdentityKeys: ["barcode:00021130462506"],
					},
					[MIX_STORAGE_KEYS.shoppingList]: {
						foodIds: [],
						foodIdentityKeys: [],
					},
				},
			},
		});

		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "00021130462506" },
		});
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: /autofill/i }),
			).toBeInTheDocument(),
		);
		await fireEvent.click(screen.getByRole("button", { name: /autofill/i }));

		expect(
			screen.getByText(/already exists in blendCalc with matching data/i),
		).toBeInTheDocument();
		expect(
			screen.queryByLabelText(/share with community/i),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Already saved" }),
		).toBeDisabled();
	});

	it("submits one reviewed update without changing an existing list item", async () => {
		const onCreate = vi.fn();
		const sourceDraft = {
			barcode: "00021130493609",
			name: "Roasted Onion & Garlic Pasta Sauce",
			nameProvenance: "source" as const,
			brandOwner: "Safeway, Inc.",
			servingLabel: "50g serving",
			servingWeightGrams: 50,
			nutrients: makeTestNutrients({
				calories: 50,
				fat: 1,
				carbs: 13,
				fiber: 0,
				sugar: 9,
				protein: 0,
				sodium: 0,
			}),
			reportedNutrientIds: [1008, 1004, 1005, 1003, 1093],
			categories: ["Prepared Pasta And Pizza Sauces"],
			resolvedCategory: "Prepared Pasta And Pizza Sauces",
			categoryResolution: createTestCategoryResolution(
				"prepared-pasta-and-pizza-sauces",
				"Prepared Pasta And Pizza Sauces",
			),
			image: {
				source: "open-food-facts" as const,
				sourceReference: "00021130493609",
				role: "front" as const,
				imageUrl: "https://images.example.test/pasta-sauce.jpg",
				licenseName: "CC BY-SA 3.0",
				licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
				attributionText: "Open Food Facts contributors",
				confidence: "source-verified" as const,
			},
			source: "usda",
			sourceLabel: "USDA FoodData Central",
			sourceReference: "usda-food-1",
		};
		const catalogDraft = {
			...sourceDraft,
			source: "shared-catalog" as const,
			sourceLabel: "blendCalc verified catalog",
			sourceReference: "shared-product-1",
		};
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "found",
			draft: sourceDraft,
		});
		validateBarcodeProductForSharing.mockResolvedValue({
			status: "matched",
			barcode: catalogDraft.barcode,
			draft: catalogDraft,
		});

		render(CustomIngredientForm, {
			props: {
				onCreate,
				ingredientListIndex: {
					[MIX_STORAGE_KEYS.fridge]: {
						foodIds: [],
						foodIdentityKeys: [],
					},
					[MIX_STORAGE_KEYS.shoppingList]: {
						foodIds: [91],
						foodIdentityKeys: ["barcode:00021130493609"],
					},
				},
			},
		});

		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "00021130493609" },
		});
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: /autofill/i }),
			).toBeInTheDocument(),
		);
		await fireEvent.click(screen.getByRole("button", { name: /autofill/i }));
		await fireEvent.input(screen.getByLabelText(/total fat/i), {
			target: { value: "0" },
		});

		expect(
			await screen.findByText(
				/changed package details for this saved ingredient/i,
			),
		).toBeInTheDocument();
		// The default check finds the shared product and leaves the correction
		// as an explicit choice.
		await waitFor(() =>
			expect(validateBarcodeProductForSharing).toHaveBeenCalledOnce(),
		);
		const shareToggle = await screen.findByLabelText(/share with community/i);
		await waitFor(() => expect(shareToggle).not.toBeDisabled());
		expect(shareToggle).not.toBeChecked();
		expect(
			screen.getByRole("button", { name: "Move to Fridge" }),
		).toBeEnabled();
		expect(
			screen.getByText(/moving it uses the saved version only/i),
		).toBeInTheDocument();
		await fireEvent.click(shareToggle);
		expect(validateBarcodeProductForSharing).toHaveBeenCalledOnce();
		expect(
			await screen.findByText(/photos for catalog review/i),
		).toBeInTheDocument();
		expect(shareToggle).toBeChecked();
		expect(
			screen.getByRole("button", { name: /update and share/i }),
		).toBeEnabled();
		expect(
			screen.getByText(
				/saved ingredient will stay in Shopping List unchanged/i,
			),
		).toBeInTheDocument();
		expect(
			screen.queryByLabelText(/add after saving/i),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Replace product image" }),
		).toBeEnabled();
		expect(
			screen.queryByLabelText("Choose existing front of package"),
		).not.toBeInTheDocument();

		const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], "label.jpg", {
			type: "image/jpeg",
		});
		for (const label of [
			"Choose existing nutrition facts label",
			"Choose existing barcode",
		]) {
			await fireEvent.change(screen.getByLabelText(label), {
				target: { files: [photo] },
			});
		}
		await fireEvent.click(
			screen.getByRole("button", { name: /update and share/i }),
		);

		await waitFor(() => expect(submitSharedProduct).toHaveBeenCalledOnce());
		expect(submitSharedProduct.mock.calls[0][2]).toMatchObject({
			intent: "catalog_correction",
			reviewFlags: expect.arrayContaining([
				expect.stringContaining("current shared or source"),
			]),
		});
		expect(customFoodMocks.saveCustomFood).not.toHaveBeenCalled();
		expect(ingredientListMocks.addFoodToIngredientList).not.toHaveBeenCalled();
		expect(
			ingredientListMocks.moveIngredientListItemById,
		).not.toHaveBeenCalled();
		expect(onCreate).not.toHaveBeenCalled();
		expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
	});

	it("blocks sharing when a verified barcode belongs to a different product name", async () => {
		const onCreate = vi.fn();
		const draft = {
			barcode: "00021130462506",
			name: "Strawberry Jelly, Strawberry",
			nameProvenance: "source" as const,
			brandOwner: "Safeway, Inc.",
			servingLabel: "50g serving",
			servingWeightGrams: 50,
			nutrients: makeTestNutrients({
				calories: 50,
				fat: 0,
				carbs: 13,
				fiber: 0,
				sugar: 9,
				protein: 0,
				sodium: 0,
			}),
			reportedNutrientIds: [1008, 1004, 1005, 1003, 1093],
			categories: ["Jams"],
			resolvedCategory: "Jams",
			categoryResolution: createTestCategoryResolution("jams", "Jams"),
			source: "shared-catalog" as const,
			sourceLabel: "blendCalc verified catalog",
			sourceReference: "shared-product-1",
		};
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "found",
			draft,
		});
		validateBarcodeProductForSharing.mockResolvedValue({
			status: "name-mismatch",
			barcode: draft.barcode,
			draft,
			message:
				"This barcode belongs to “Strawberry Jelly, Strawberry”. Use the verified information to share it, or remove the barcode and save your current entry only to your account.",
		});

		render(CustomIngredientForm, { props: { onCreate } });

		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: draft.barcode },
		});
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: /autofill/i }),
			).toBeInTheDocument(),
		);
		await fireEvent.click(screen.getByRole("button", { name: /autofill/i }));
		await fireEvent.input(screen.getByLabelText(/food name/i), {
			target: { value: "Purple Homebrew" },
		});
		await fireEvent.click(screen.getByLabelText(/share with community/i));

		await waitFor(() =>
			expect(
				screen.getByText(/product name does not match this barcode/i),
			).toBeInTheDocument(),
		);
		expect(
			screen.queryByText(/photos for catalog review/i),
		).not.toBeInTheDocument();
		expect(screen.getByLabelText(/share with community/i)).not.toBeChecked();

		await fireEvent.click(
			screen.getByRole("button", { name: /remove barcode.*keep private/i }),
		);
		expect(screen.getByText(/barcode removed/i)).toBeInTheDocument();
		expect(screen.getByLabelText(/share with community/i)).toBeDisabled();
		expect(screen.getByLabelText(/food name/i)).toHaveValue("Purple Homebrew");
		expect(screen.getByLabelText(/upc \/ barcode/i)).toHaveValue("");
		await fireEvent.click(getSaveButton());
		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(customFoodMocks.saveCustomFood).toHaveBeenCalledOnce();
		expect(customFoodMocks.saveCustomFood.mock.calls[0][0]).toMatchObject({
			description: "Purple Homebrew",
			foodIdentityType: "private-custom",
			customFood: true,
		});
		expect(
			customFoodMocks.saveCustomFood.mock.calls[0][0].barcode,
		).toBeUndefined();
		expect(
			customFoodMocks.saveCustomFood.mock.calls[0][0].barcodeProvenance,
		).toBeUndefined();
		expect(onCreate.mock.calls[0][0]).toMatchObject({
			description: "Purple Homebrew",
			foodIdentityType: "private-custom",
			customFood: true,
		});
		expect(onCreate.mock.calls[0][0].barcode).toBeUndefined();
		expect(submitSharedProduct).not.toHaveBeenCalled();
	});

	it("replaces a mismatched name with verified barcode information", async () => {
		const draft = {
			barcode: "04006381333931",
			name: "Reference tomato product",
			nameProvenance: "source" as const,
			brandOwner: "Reference brand",
			servingLabel: "100g serving",
			servingWeightGrams: 100,
			nutrients: makeTestNutrients({
				calories: 18,
				fat: 0.2,
				carbs: 3.9,
				fiber: 1.2,
				sugar: 2.6,
				protein: 0.9,
				sodium: 5,
			}),
			reportedNutrientIds: [1008, 1004, 1005, 1003, 1093],
			categories: ["Other"],
			resolvedCategory: "Other",
			categoryResolution: createTestCategoryResolution("other", "Other"),
			source: "usda" as const,
			sourceLabel: "USDA FDC",
			sourceReference: "12345",
		};
		validateBarcodeProductForSharing.mockResolvedValue({
			status: "name-mismatch",
			barcode: draft.barcode,
			draft,
			message: `This barcode belongs to “${draft.name}”.`,
		});

		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });
		await fillRequiredCustomIngredient("Motor oil", {
			barcode: "4006381333931",
		});
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: /use verified information/i }),
			).toBeInTheDocument(),
		);
		await fireEvent.click(
			screen.getByRole("button", { name: /use verified information/i }),
		);

		expect(screen.getByLabelText(/food name/i)).toHaveValue(draft.name);
	});

	it("clears required nutrient warnings when barcode autofill fills reported zero values", async () => {
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "found",
			draft: {
				barcode: "04006381333931",
				name: "Zero macro source product",
				nameProvenance: "source",
				brandOwner: "Source brand",
				servingLabel: "100g serving",
				servingWeightGrams: 100,
				nutrients: makeTestNutrients({
					calories: 50,
					fat: 0,
					carbs: 13,
					fiber: 0,
					sugar: 0,
					protein: 0,
					sodium: 0,
				}),
				reportedNutrientIds: [1008, 1004, 1005, 1003, 1093],
				categories: ["Other"],
				resolvedCategory: "Other",
				categoryResolution: createTestCategoryResolution("other", "Other"),
				source: "usda",
				sourceLabel: "USDA FDC",
				sourceReference: "12345",
			},
		});

		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });

		await fillIdentityStep("Typed zero macro label");
		await fireEvent.input(screen.getByLabelText(/^grams/i), {
			target: { value: "100" },
		});
		await waitFor(() =>
			expect(screen.getByLabelText(/calories/i)).toBeInTheDocument(),
		);
		expect(screen.queryByText("Total Fat is required")).not.toBeInTheDocument();
		expect(screen.queryByText("Protein is required")).not.toBeInTheDocument();
		expect(screen.queryByText(/sodium.*is required/i)).not.toBeInTheDocument();

		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "4006381333931" },
		});
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: /autofill/i }),
			).toBeInTheDocument(),
		);
		await fireEvent.click(screen.getByRole("button", { name: /autofill/i }));

		await waitFor(() => {
			expect(
				screen.queryByText("Total Fat is required"),
			).not.toBeInTheDocument();
			expect(screen.queryByText("Protein is required")).not.toBeInTheDocument();
			expect(
				screen.queryByText(/sodium.*is required/i),
			).not.toBeInTheDocument();
		});
		expect(screen.getByLabelText(/total fat/i)).toHaveValue(0);
		expect(screen.getByLabelText(/protein/i)).toHaveValue(0);
		expect(screen.getByLabelText(/sodium/i)).toHaveValue(0);
	});

	it("passes a moderator review flag when shared manual barcode data ignores a source match", async () => {
		const onCreate = vi.fn();
		barcodeLookupMocks.lookupBarcodeProduct.mockResolvedValue({
			status: "found",
			draft: {
				barcode: "04006381333931",
				name: "Reference tomato product",
				nameProvenance: "source",
				brandOwner: "Reference brand",
				servingLabel: "100g serving",
				servingWeightGrams: 100,
				nutrients: makeTestNutrients({
					calories: 18,
					fat: 0.2,
					carbs: 3.9,
					fiber: 1.2,
					sugar: 2.6,
					protein: 0.9,
					sodium: 5,
				}),
				reportedNutrientIds: [1008, 1004, 1005, 1003],
				source: "usda",
				sourceLabel: "USDA FDC",
				sourceReference: "12345",
			},
		});

		render(CustomIngredientForm, { props: { onCreate } });

		await fillRequiredCustomIngredient("Typed tomato label", {
			barcode: "4006381333931",
			calories: "120",
			fat: "3",
			carbs: "14",
			protein: "8",
		});
		await waitFor(() =>
			expect(screen.getByLabelText(/share with community/i)).toBeChecked(),
		);
		// Save and share opens the photo slots sharing still needs.
		await fireEvent.click(
			screen.getByRole("button", { name: "Save and share" }),
		);
		const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], "label.jpg", {
			type: "image/jpeg",
		});
		await screen.findByLabelText("Choose existing front of package");
		for (const label of [
			"Choose existing front of package",
			"Choose existing nutrition facts label",
			"Choose existing barcode",
		]) {
			await fireEvent.change(screen.getByLabelText(label), {
				target: { files: [photo] },
			});
		}

		await fireEvent.click(getSaveButton());

		await waitFor(() => expect(submitSharedProduct).toHaveBeenCalledOnce());
		expect(submitSharedProduct.mock.calls[0][2]).toMatchObject({
			reviewFlags: [
				expect.stringContaining(
					"User chose to share manually entered product data instead of autofilling from USDA FDC",
				),
			],
		});
		expect(onCreate).toHaveBeenCalledOnce();
	});

	it("uses a package amount and unit only once an amount is entered", async () => {
		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });

		await fillIdentityStep("Volume test food");
		const amount = screen.getByLabelText(/^amount/i);
		const unit = screen.getByRole("combobox", { name: "Unit" });
		expect(
			screen.queryByLabelText("Serving wording on the package (optional)"),
		).not.toBeInTheDocument();
		expect(
			screen.getByText(
				"Enter the grams, the amount and unit, or both, as printed on the package.",
			),
		).toBeInTheDocument();

		await fireEvent.click(unit);
		await fireEvent.click(
			screen.getByRole("option", { name: "tablespoons (tbsp)" }),
		);
		await fireEvent.input(amount, { target: { value: "2" } });
		await waitFor(() =>
			expect(
				screen.getByText(
					/^BlendCalc will save one serving as 2 tbsp\. Nutrition will stay/,
				),
			).toBeInTheDocument(),
		);
		expect(
			screen.getByText(/leave blank to use “2 tbsp.”/i),
		).toBeInTheDocument();
		expect(
			screen.getByLabelText("Serving wording on the package (optional)"),
		).toBeInTheDocument();

		await fireEvent.input(amount, { target: { value: "" } });
		await waitFor(() =>
			expect(
				screen.queryByLabelText("Serving wording on the package (optional)"),
			).not.toBeInTheDocument(),
		);
	});

	it("saves an explicit weight and volume pair as one user-reported serving", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		await fillIdentityStep("QA Serving Test");
		await fireEvent.input(screen.getByLabelText(/^grams/i), {
			target: { value: "32" },
		});
		await fireEvent.input(screen.getByLabelText(/^amount/i), {
			target: { value: "2" },
		});
		await fireEvent.click(screen.getByRole("combobox", { name: "Unit" }));
		await fireEvent.click(
			screen.getByRole("option", { name: "tablespoons (tbsp)" }),
		);
		await fireEvent.input(
			screen.getByLabelText("Serving wording on the package (optional)"),
			{ target: { value: "2 tbsp" } },
		);

		await fireEvent.input(screen.getByLabelText(/calories/i), {
			target: { value: "0" },
		});
		await fireEvent.input(screen.getByLabelText(/total fat/i), {
			target: { value: "0" },
		});
		await fireEvent.input(screen.getByLabelText(/total carbohydrates/i), {
			target: { value: "0" },
		});
		await fireEvent.input(screen.getByLabelText(/protein/i), {
			target: { value: "0" },
		});
		await fireEvent.input(screen.getByLabelText(/sodium/i), {
			target: { value: "0" },
		});
		await fireEvent.click(getSaveButton());

		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		const savedFood = onCreate.mock.calls[0][0];
		expect(savedFood).toMatchObject({
			description: "QA Serving Test",
			hasSourceServing: true,
			customServingLabel: "2 tbsp",
			customServingWeightGrams: 32,
		});
		expect(savedFood.foodServings).toEqual([
			expect.objectContaining({
				label: "2 tbsp",
				gramWeight: 32,
				amount: 2,
				unitKey: "tbsp",
				isPrimary: true,
				origin: "user-entered",
				gramWeightMethod: "user-reported",
				source: "user-label",
				confidence: "user-reported",
			}),
		]);
	});

	it("blocks impossible nutrient relationships from DB-backed rules", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		await fillRequiredCustomIngredient("Too sweet label", {
			carbs: "20",
		});
		await fireEvent.input(screen.getByLabelText(/^total sugars/i), {
			target: { value: "6" },
		});
		await fireEvent.input(screen.getByLabelText(/sugars, added/i), {
			target: { value: "9" },
		});
		await fireEvent.click(getSaveButton());

		expect(onCreate).not.toHaveBeenCalled();
		expect(
			screen.getAllByText("Added sugars cannot exceed total sugars.").length,
		).toBeGreaterThan(0);
	});

	it("blocks a nutrient heavier than its serving and names the value", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		// The helper enters a 34 g serving.
		await fillRequiredCustomIngredient("Heavier than its serving", {
			carbs: "40",
		});
		await fireEvent.click(getSaveButton());

		expect(onCreate).not.toHaveBeenCalled();
		expect(
			screen.getAllByText(
				"Total carbohydrates is 40 g, which cannot fit in a 34 g serving. Check the amount and the serving weight.",
			).length,
		).toBeGreaterThan(0);
	});

	it("saves calories that disagree with the macros", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		// 6 g fat, 20 g carbohydrate and 2 g protein give about 142 kcal.
		await fillRequiredCustomIngredient("Calories far from macros", {
			calories: "300",
		});
		await fireEvent.click(getSaveButton());

		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
	});

	it("allows a corrected total-sugars value after blocking an invalid one", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		await fillRequiredCustomIngredient("Backend QA Sugar Rule", {
			carbs: "5",
		});
		await fireEvent.input(screen.getByLabelText(/^total sugars/i), {
			target: { value: "8" },
		});
		await fireEvent.click(getSaveButton());

		expect(onCreate).not.toHaveBeenCalled();
		expect(
			screen.getAllByText("Total sugars cannot exceed total carbohydrates.")
				.length,
		).toBeGreaterThan(0);

		await fireEvent.input(screen.getByLabelText(/^total sugars/i), {
			target: { value: "4" },
		});
		await fireEvent.click(getSaveButton());

		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		const savedNutrients = onCreate.mock.calls[0][0].foodNutrients;
		expect(
			savedNutrients.find(
				(nutrient: FoodNutrient) => nutrient.nutrientId === 1005,
			)?.value,
		).toBeCloseTo((5 / 34) * 100);
		expect(
			savedNutrients.find(
				(nutrient: FoodNutrient) => nutrient.nutrientId === 2000,
			)?.value,
		).toBeCloseTo((4 / 34) * 100);
	});

	it("names every missing requirement when an incomplete form is saved", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		await fillIdentityStep("Step guard food");
		await fireEvent.input(screen.getByLabelText(/^grams/i), {
			target: { value: "0" },
		});
		await fireEvent.click(getSaveButton());

		expect(
			screen.getAllByText(
				"Add the package's exact serving weight, volume, or item amount",
			).length,
		).toBeGreaterThan(0);
		expect(screen.getAllByText("Calories is required").length).toBeGreaterThan(
			0,
		);
		expect(onCreate).not.toHaveBeenCalled();
	});

	it("shares a barcoded label by default once its photos are added", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		await fillRequiredCustomIngredient("New packaged food", {
			barcode: "4006381333931",
		});

		expect(submitSharedProduct).not.toHaveBeenCalled();
		await waitFor(() =>
			expect(screen.getByLabelText(/share with community/i)).toBeChecked(),
		);
		// Save and share opens the photo slots sharing still needs.
		await fireEvent.click(
			screen.getByRole("button", { name: "Save and share" }),
		);
		const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], "label.jpg", {
			type: "image/jpeg",
		});
		await screen.findByLabelText("Choose existing front of package");
		for (const label of [
			"Choose existing front of package",
			"Choose existing nutrition facts label",
			"Choose existing barcode",
		]) {
			await fireEvent.change(screen.getByLabelText(label), {
				target: { files: [photo] },
			});
		}
		await fireEvent.click(getSaveButton());

		await waitFor(() => expect(submitSharedProduct).toHaveBeenCalledOnce());
		expect(onCreate).toHaveBeenCalledOnce();
		expect(onCreate.mock.calls[0][0]).toMatchObject({
			barcode: "04006381333931",
			customFood: false,
		});
	});

	it("requires package evidence before sharing an unknown product", async () => {
		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });

		await fillRequiredCustomIngredient("Unknown packaged food", {
			barcode: "4006381333931",
		});
		await waitFor(() =>
			expect(screen.getByLabelText(/share with community/i)).toBeChecked(),
		);
		await fireEvent.click(getSaveButton());

		expect(
			screen.getByText(
				"Add front package, nutrition label, and barcode photos before sharing this product.",
			),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Save just for me" }),
		).toBeInTheDocument();

		const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], "label.jpg", {
			type: "image/jpeg",
		});
		await fireEvent.change(
			screen.getByLabelText("Choose existing front of package"),
			{ target: { files: [photo] } },
		);
		await fireEvent.click(getSaveButton());
		expect(
			screen.getByText(
				"Add nutrition label and barcode photos before sharing this product.",
			),
		).toBeInTheDocument();

		await fireEvent.change(
			screen.getByLabelText("Choose existing nutrition facts label"),
			{ target: { files: [photo] } },
		);
		await fireEvent.click(getSaveButton());
		expect(
			screen.getByText("Add barcode photo before sharing this product."),
		).toBeInTheDocument();
		expect(submitSharedProduct).not.toHaveBeenCalled();
	});

	it("saves just for the user from the sharing request without submitting anything", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		await fillRequiredCustomIngredient("Typed granola", {
			barcode: "4006381333931",
		});
		await waitFor(() =>
			expect(screen.getByLabelText(/share with community/i)).toBeChecked(),
		);
		await fireEvent.click(getSaveButton());
		expect(onCreate).not.toHaveBeenCalled();
		await fireEvent.click(
			await screen.findByRole("button", { name: "Save just for me" }),
		);

		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(onCreate.mock.calls[0][0]).toMatchObject({
			barcode: "04006381333931",
			customFood: true,
		});
		expect(submitSharedProduct).not.toHaveBeenCalled();
	});

	it("never turns sharing back on after the user turns it off", async () => {
		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });

		await fillRequiredCustomIngredient("Typed granola", {
			barcode: "4006381333931",
		});
		await waitFor(() =>
			expect(screen.getByLabelText(/share with community/i)).toBeChecked(),
		);
		await fireEvent.click(screen.getByLabelText(/share with community/i));
		expect(screen.getByLabelText(/share with community/i)).not.toBeChecked();
		const checksBeforeEdits =
			validateBarcodeProductForSharing.mock.calls.length;

		await fireEvent.input(screen.getByLabelText(/brand/i), {
			target: { value: "Edited brand" },
		});
		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "00021130462506" },
		});
		await fireEvent.input(screen.getByLabelText(/food name/i), {
			target: { value: "Typed granolas" },
		});
		await fireEvent.input(screen.getByLabelText(/food name/i), {
			target: { value: "Typed granola" },
		});
		await new Promise((resolve) => setTimeout(resolve, 400));

		expect(screen.getByLabelText(/share with community/i)).not.toBeChecked();
		expect(validateBarcodeProductForSharing).toHaveBeenCalledTimes(
			checksBeforeEdits,
		);
	});

	it("turns default sharing back on when a name edit is undone before the check runs", async () => {
		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });
		const share = () => screen.getByLabelText(/share with community/i);

		await fillRequiredCustomIngredient("Typed granola", {
			barcode: "4006381333931",
		});
		await waitFor(() => expect(share()).toBeChecked());
		const checksBeforeEdit = validateBarcodeProductForSharing.mock.calls.length;

		const name = screen.getByLabelText(/food name/i);
		await fireEvent.input(name, { target: { value: "Typed granolas" } });
		await fireEvent.input(name, { target: { value: "Typed granola" } });
		// The edit cleared the answer for the product as it stood.
		expect(share()).not.toBeChecked();

		await waitFor(() => expect(share()).toBeChecked());
		// Only the product as it stands is checked again, never the undone edit.
		expect(validateBarcodeProductForSharing).toHaveBeenCalledTimes(
			checksBeforeEdit + 1,
		);
	});

	it("turns default sharing back on when the same barcode is typed again", async () => {
		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });
		const share = () => screen.getByLabelText(/share with community/i);

		await fillRequiredCustomIngredient("Typed granola", {
			barcode: "4006381333931",
		});
		await waitFor(() => expect(share()).toBeChecked());
		const checksBeforeEdit = validateBarcodeProductForSharing.mock.calls.length;

		const barcodeField = screen.getByLabelText(/upc \/ barcode/i);
		await fireEvent.input(barcodeField, { target: { value: "400638133393" } });
		await fireEvent.input(barcodeField, {
			target: { value: "4006381333931" },
		});
		expect(share()).not.toBeChecked();

		await waitFor(() => expect(share()).toBeChecked());
		expect(validateBarcodeProductForSharing).toHaveBeenCalledTimes(
			checksBeforeEdit + 1,
		);
	});

	it("turns default sharing on again for the same product after a save", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });
		const share = () => screen.getByLabelText(/share with community/i);

		await fillRequiredCustomIngredient("Typed granola", {
			barcode: "4006381333931",
		});
		await waitFor(() => expect(share()).toBeChecked());
		await fireEvent.click(
			screen.getByRole("button", { name: "Save just for me" }),
		);
		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		await waitFor(() =>
			expect(screen.getByLabelText(/food name/i)).toHaveValue(""),
		);
		const checksBeforeReentry =
			validateBarcodeProductForSharing.mock.calls.length;

		await fillRequiredCustomIngredient("Typed granola", {
			barcode: "4006381333931",
		});

		await waitFor(() => expect(share()).toBeChecked());
		expect(validateBarcodeProductForSharing).toHaveBeenCalledTimes(
			checksBeforeReentry + 1,
		);
	});

	it("shows both saves as soon as a typed barcode can be shared", async () => {
		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });

		// Without a barcode there is nothing to share.
		expect(
			screen.queryByRole("button", { name: "Save and share" }),
		).not.toBeInTheDocument();

		await fireEvent.input(screen.getByLabelText(/upc \/ barcode/i), {
			target: { value: "4006381333931" },
		});

		// The name is still too short for the sharing check, so the share save
		// waits in its place and the private save is already beside it.
		expect(
			screen.getByRole("button", { name: "Save and share" }),
		).toBeDisabled();
		expect(
			screen.getByRole("button", { name: "Save just for me" }),
		).not.toBeDisabled();
		expect(validateBarcodeProductForSharing).not.toHaveBeenCalled();
	});

	it("makes both saves wait while the default sharing check runs", async () => {
		const onCreate = vi.fn();
		let answerSharingCheck: (answer: unknown) => void = () => {};
		validateBarcodeProductForSharing.mockImplementation(
			() =>
				new Promise((resolve) => {
					answerSharingCheck = resolve;
				}),
		);
		render(CustomIngredientForm, { props: { onCreate } });

		await fillRequiredCustomIngredient("Typed granola", {
			barcode: "4006381333931",
		});
		await waitFor(() =>
			expect(
				screen.getAllByText("Checking this barcode before sharing").length,
			).toBeGreaterThan(0),
		);

		// Neither save can be pressed under a choice the check may still change.
		const shareSave = screen.getByRole("button", { name: "Save and share" });
		const privateSave = screen.getByRole("button", {
			name: "Save just for me",
		});
		expect(shareSave).toBeDisabled();
		expect(privateSave).toBeDisabled();
		await fireEvent.click(privateSave);
		expect(onCreate).not.toHaveBeenCalled();

		answerSharingCheck({
			status: "not-found",
			barcode: "04006381333931",
			requiresCatalogEvidence: true,
		});
		await waitFor(() => expect(privateSave).not.toBeDisabled());
		expect(shareSave).not.toBeDisabled();

		// The private save is still the private save once the check has answered.
		await fireEvent.click(privateSave);
		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(onCreate.mock.calls[0][0]).toMatchObject({
			barcode: "04006381333931",
			customFood: true,
		});
		expect(submitSharedProduct).not.toHaveBeenCalled();
	});

	it("makes the share save ready in place when the default check answers", async () => {
		let answerSharingCheck: (answer: unknown) => void = () => {};
		validateBarcodeProductForSharing.mockImplementation(
			() =>
				new Promise((resolve) => {
					answerSharingCheck = resolve;
				}),
		);
		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });

		await fillRequiredCustomIngredient("Typed granola", {
			barcode: "4006381333931",
		});
		await waitFor(() =>
			expect(
				screen.getAllByText("Checking this barcode before sharing").length,
			).toBeGreaterThan(0),
		);
		const shareSave = screen.getByRole("button", { name: "Save and share" });
		const privateSave = screen.getByRole("button", {
			name: "Save just for me",
		});

		answerSharingCheck({
			status: "not-found",
			barcode: "04006381333931",
			requiresCatalogEvidence: true,
		});

		await waitFor(() =>
			expect(screen.getByLabelText(/share with community/i)).toBeChecked(),
		);
		// The same two buttons: neither was replaced or renamed by the answer.
		expect(screen.getByRole("button", { name: "Save and share" })).toBe(
			shareSave,
		);
		expect(screen.getByRole("button", { name: "Save just for me" })).toBe(
			privateSave,
		);
		expect(shareSave).not.toBeDisabled();
	});

	it("leaves only the private save when the default check keeps sharing off", async () => {
		const draft = {
			barcode: "04006381333931",
			name: "Reference tomato product",
			nameProvenance: "source" as const,
			brandOwner: "Reference brand",
			servingLabel: "100g serving",
			servingWeightGrams: 100,
			nutrients: makeTestNutrients({
				calories: 18,
				fat: 0.2,
				carbs: 3.9,
				fiber: 1.2,
				sugar: 2.6,
				protein: 0.9,
				sodium: 5,
			}),
			reportedNutrientIds: [1008, 1004, 1005, 1003, 1093],
			categories: ["Other"],
			resolvedCategory: "Other",
			categoryResolution: createTestCategoryResolution("other", "Other"),
			source: "usda" as const,
			sourceLabel: "USDA FDC",
			sourceReference: "12345",
		};
		validateBarcodeProductForSharing.mockResolvedValue({
			status: "name-mismatch",
			barcode: draft.barcode,
			draft,
			message: `This barcode belongs to “${draft.name}”.`,
		});
		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });

		await fillRequiredCustomIngredient("Motor oil", {
			barcode: "4006381333931",
		});
		await waitFor(() =>
			expect(
				screen.getByText(/product name does not match this barcode/i),
			).toBeInTheDocument(),
		);

		await waitFor(() =>
			expect(
				screen.queryByRole("button", { name: "Save and share" }),
			).not.toBeInTheDocument(),
		);
		expect(
			screen.getByRole("button", { name: "Save just for me" }),
		).not.toBeDisabled();
		expect(screen.getByLabelText(/share with community/i)).not.toBeChecked();
	});

	it("makes both saves wait for a sharing check the person started", async () => {
		render(CustomIngredientForm, { props: { onCreate: vi.fn() } });

		await fillRequiredCustomIngredient("Typed granola", {
			barcode: "4006381333931",
		});
		await waitFor(() =>
			expect(screen.getByLabelText(/share with community/i)).toBeChecked(),
		);
		await fireEvent.click(screen.getByLabelText(/share with community/i));
		expect(
			screen.queryByRole("button", { name: "Save and share" }),
		).not.toBeInTheDocument();

		let answerSharingCheck: (answer: unknown) => void = () => {};
		validateBarcodeProductForSharing.mockImplementation(
			() =>
				new Promise((resolve) => {
					answerSharingCheck = resolve;
				}),
		);
		await fireEvent.click(screen.getByLabelText(/share with community/i));

		expect(
			screen.getByRole("button", { name: "Save and share" }),
		).toBeDisabled();
		expect(
			screen.getByRole("button", { name: "Save just for me" }),
		).toBeDisabled();

		answerSharingCheck({
			status: "not-found",
			barcode: "04006381333931",
			requiresCatalogEvidence: true,
		});
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Save and share" }),
			).not.toBeDisabled(),
		);
		expect(
			screen.getByRole("button", { name: "Save just for me" }),
		).not.toBeDisabled();
	});

	it("makes both recipe-only actions wait while the label is checked", async () => {
		const onUseFood = vi.fn();
		let answerSharingCheck: (answer: unknown) => void = () => {};
		validateBarcodeProductForSharing.mockImplementation(
			() =>
				new Promise((resolve) => {
					answerSharingCheck = resolve;
				}),
		);
		render(CustomIngredientForm, {
			props: { onCreate: vi.fn(), onUseFood },
		});

		await fillRequiredCustomIngredient("Recipe granola", {
			barcode: "4006381333931",
		});
		await waitFor(() =>
			expect(
				screen.getAllByText("Checking this barcode before sharing").length,
			).toBeGreaterThan(0),
		);

		// Add to recipe would submit the label for review, so it waits, and the
		// private action waits beside it.
		const privateAdd = screen.getByRole("button", {
			name: "Add without sharing",
		});
		expect(
			screen.getByRole("button", { name: /add to recipe/i }),
		).toBeDisabled();
		expect(privateAdd).toBeDisabled();

		answerSharingCheck({
			status: "not-found",
			barcode: "04006381333931",
			requiresCatalogEvidence: true,
		});
		await waitFor(() => expect(privateAdd).not.toBeDisabled());
		await fireEvent.click(privateAdd);

		await waitFor(() => expect(onUseFood).toHaveBeenCalledOnce());
		expect(submitSharedProduct).not.toHaveBeenCalled();
	});

	it("offers the private save when sharing needs a missing core nutrient", async () => {
		const onCreate = vi.fn();
		render(CustomIngredientForm, { props: { onCreate } });

		await fillRequiredCustomIngredient("Typed granola", {
			barcode: "4006381333931",
			sodium: null,
		});
		await waitFor(() =>
			expect(screen.getByLabelText(/share with community/i)).toBeChecked(),
		);
		await fireEvent.click(
			screen.getByRole("button", { name: "Save and share" }),
		);

		// The missing value is named in place and nothing is saved yet.
		await waitFor(() =>
			expect(
				screen.getAllByText(/sodium.*is required/i).length,
			).toBeGreaterThan(0),
		);
		expect(onCreate).not.toHaveBeenCalled();

		await fireEvent.click(
			screen.getByRole("button", { name: "Save just for me" }),
		);
		await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(submitSharedProduct).not.toHaveBeenCalled();
	});

	it("starts sharing on for a guest label without the protected barcode check", async () => {
		const onUseFood = vi.fn();
		render(CustomIngredientForm, {
			props: { onCreate: vi.fn(), onUseFood, isGuest: true },
		});

		await fillRequiredCustomIngredient("Guest granola", {
			barcode: "4006381333931",
		});
		await waitFor(() =>
			expect(screen.getByLabelText(/submit product for review/i)).toBeChecked(),
		);
		expect(validateBarcodeProductForSharing).not.toHaveBeenCalled();

		await fireEvent.click(
			screen.getByRole("button", { name: /add to recipe/i }),
		);
		await fireEvent.click(
			await screen.findByRole("button", { name: "Add without sharing" }),
		);
		await waitFor(() => expect(onUseFood).toHaveBeenCalledOnce());
		expect(submitSharedProduct).not.toHaveBeenCalled();
	});

	it("uses an existing custom ingredient instead of failing duplicate names", async () => {
		const existingFood = createCustomFood({
			name: "Honey greek yogurt",
			servingWeightGrams: 170,
			nutrients: makeTestNutrients({
				calories: 140,
				fat: 2,
				carbs: 18,
				fiber: 0,
				sugar: 14,
				protein: 15,
			}),
		});
		const onCreate = vi.fn();
		customFoodMocks.saveCustomFood.mockResolvedValue("duplicate-name");
		customFoodMocks.findCustomFoodByName.mockReturnValue(existingFood);

		render(CustomIngredientForm, { props: { onCreate } });

		await fillRequiredCustomIngredient("Honey greek yogurt");
		await fireEvent.click(getSaveButton());

		await waitFor(() =>
			expect(onCreate).toHaveBeenCalledWith(existingFood, {
				addedToList: true,
				destination: MIX_STORAGE_KEYS.fridge,
				source: "manual-entry",
				listResult: "added",
				confirmation: "Already saved. Added to Fridge.",
				review: null,
			}),
		);
		expect(ingredientListMocks.addFoodToIngredientList).toHaveBeenCalledWith(
			MIX_STORAGE_KEYS.fridge,
			existingFood,
		);
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		await waitFor(() =>
			expect(screen.getByLabelText(/food name/i)).toHaveValue(""),
		);
	});

	it("submits a catalog correction without creating another private ingredient", async () => {
		const onCreate = vi.fn();
		const initialFood = createCustomFood({
			name: "Current catalog cereal",
			servingWeightGrams: 30,
			nutrients: makeTestNutrients({
				calories: 120,
				fat: 2,
				carbs: 24,
				fiber: 3,
				sugar: 6,
				protein: 4,
			}),
			barcode: "04006381333931",
			barcodeSource: "community",
			categories: ["Jams"],
			categoryOptionId: "jams",
			customFood: false,
		});

		render(CustomIngredientForm, {
			props: {
				onCreate,
				initialFood,
				submissionIntent: "catalog_correction",
				catalogSubmissionOnly: true,
				catalogCorrectionEvidenceRoles: [],
				allowBarcodeAutofill: false,
			},
		});

		await waitFor(() =>
			expect(screen.getByLabelText(/food name/i)).toHaveValue(
				"Current Catalog Cereal",
			),
		);
		expect(
			screen.getByText(
				"This correction keeps the existing catalog identity. Provider autofill is disabled during privileged review.",
			),
		).toBeVisible();
		await fireEvent.blur(screen.getByLabelText(/upc \/ barcode/i));
		expect(barcodeLookupMocks.lookupBarcodeProduct).not.toHaveBeenCalled();
		expect(
			screen.queryByText(/autofill available from/i),
		).not.toBeInTheDocument();

		expect(
			screen.queryByLabelText(/share with community/i),
		).not.toBeInTheDocument();
		expect(
			screen.queryByLabelText(/add after saving/i),
		).not.toBeInTheDocument();

		expect(
			screen.queryByLabelText("Choose existing front of package"),
		).not.toBeInTheDocument();
		expect(
			screen.queryByLabelText("Choose existing nutrition facts label"),
		).not.toBeInTheDocument();
		expect(
			screen.queryByLabelText("Choose existing barcode"),
		).not.toBeInTheDocument();
		expect(
			screen.getByText(
				"The existing provider records already cover these fields. No new photos are required.",
			),
		).toBeVisible();

		await fireEvent.click(
			screen.getByRole("button", { name: /submit correction/i }),
		);

		await waitFor(() => expect(submitSharedProduct).toHaveBeenCalledOnce());
		expect(submitSharedProduct.mock.calls[0][2]).toMatchObject({
			intent: "catalog_correction",
		});
		expect(customFoodMocks.saveCustomFood).not.toHaveBeenCalled();
		expect(ingredientListMocks.addFoodToIngredientList).not.toHaveBeenCalled();
		expect(onCreate).not.toHaveBeenCalled();
		expect(screen.getByRole("button", { name: /done/i })).toBeInTheDocument();
	});
});
