import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { configureAppReferenceCatalog } from "$lib/utils/food/reference/appReferenceCatalog";
import {
	ACCOUNT_DATA_EXPORT_FORMAT_VERSION,
	buildAccountDataExportDocument,
	buildSavedRecipeIngredientCsv,
	buildSavedRecipeNutritionCsv,
	formatAccountDataExportCsv,
	getAccountDataExportFileName,
	getLocalAccountDataExportFileName,
	summarizeAccountDataExportFood,
	type AccountDataExportSource,
} from "$lib/utils/profile/accountDataExport";
import { configureServingMeasureCatalog } from "$lib/utils/serving/servingMeasureCatalog";
import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";
import {
	appReferenceCatalogFixture,
	servingMeasureCatalogFixture,
} from "../../../fixtures/referenceCatalogs";

const EXPORTED_AT = new Date("2026-12-12T18:30:00.000Z");

const strawberries = {
	fdcId: 1,
	description: "Strawberries",
	brandOwner: "Berry Farm",
	foodNutrients: [
		{
			nutrientId: 1008,
			nutrientName: "Energy",
			nutrientNumber: "208",
			unitName: "KCAL",
			value: 32,
		},
	],
};

const recipe: SavedRecipe = {
	id: "recipe-1",
	name: "Berry Test",
	createdAt: Date.parse("2026-12-01T08:00:00.000Z"),
	isFavorite: true,
	foods: [strawberries],
	selected: [1008],
	options: [{ id: 1008, label: "Calories" }],
	nutrientGoals: {},
	goalBasis: "per_mix",
	servingGrams: { 1: 50 },
	servingQuantities: { 1: 0.5 },
	servingUnits: { 1: "cup" },
};

const customFood = {
	description: "Morning Oats",
	brandOwner: "Home",
	gtinUpc: "0123456789012",
	foodCategory: "Grains",
	servingSize: 40,
	servingSizeUnit: "g",
	householdServingFullText: "1/2 cup",
	ingredients: "Oats",
	allergens: ["Gluten"],
	foodNutrients: [
		{
			nutrientId: 1003,
			nutrientName: "Protein",
			nutrientNumber: "203",
			unitName: "G",
			value: 5,
			measurementBasis: {
				kind: "serving",
				quantity: 1,
				unitKey: "serving",
				servingLabel: "1/2 cup",
			},
		},
		{
			nutrientId: 1008,
			nutrientName: "Energy",
			nutrientNumber: "208",
			unitName: "KCAL",
			value: 380,
		},
	],
	// Provenance and image records describe catalog work, not this account.
	fieldProvenance: { description: { reviewer: "someone-else" } },
	image: { path: "shared/oats.webp", contributor: "someone-else" },
	sourceEnrichmentDecisions: [{ decidedBy: "someone-else" }],
};

const source: AccountDataExportSource = {
	profile: {
		display_name: "Sam",
		bio: "Smoothies daily",
		appearance_theme: "dark",
		cheeky_messages_enabled: false,
		avatar_path: "owner/avatar.webp",
		avatar_alt_text: "Sam smiling",
		avatar_moderation_status: "active",
		created_at: "2026-01-01T00:00:00Z",
		updated_at: "2026-02-01T00:00:00Z",
	},
	profileImageFileName: "profile-image.webp",
	foodPreferences: {
		allergens: ["Peanuts"],
		dietary_restrictions: ["Vegetarian"],
		prioritized_nutrient_ids: [1008, 9999],
		unit_system: "metric",
		default_smoothie_serving_grams: 120,
		regulatory_region_code: "US",
		regulatory_region_source: "account",
		sensitive_acknowledged_at: "2026-03-01T00:00:00Z",
		updated_at: "2026-03-01T00:00:00Z",
	},
	emailPreferences: [
		{
			topic_key: "product_updates",
			is_subscribed: true,
			updated_at: "2026-04-01T00:00:00Z",
		},
	],
	savedRecipes: [recipe],
	customFoods: [
		{
			food: customFood,
			barcode: null,
			created_at: "2026-05-01T00:00:00Z",
			updated_at: "2026-05-02T00:00:00Z",
		},
	],
	foodListItems: [
		{
			list_type: "fridge",
			food: { description: "Greek Yogurt", foodNutrients: [] },
			created_at: "2026-06-01T00:00:00Z",
		},
		{
			list_type: "shopping",
			food: { description: "Bananas", foodNutrients: [] },
			created_at: "2026-06-02T00:00:00Z",
		},
	],
	catalogSubmissions: [
		{
			product_name: "Oat Bar",
			brand_owner: "Snack Co",
			barcode: "0098765432109",
			submission_kind: "new_product",
			submission_intent: "share",
			status: "pending",
			verification_status: "unverified",
			label_observed_at: "2026-07-01T00:00:00Z",
			created_at: "2026-07-02T00:00:00Z",
			reviewed_at: null,
			food: { description: "Oat Bar", foodNutrients: [] },
		},
	],
	mixGoals: [
		{
			nutrient_id: 1003,
			goal_type: "minimum",
			target_amount: 20,
			upper_amount: null,
			tolerance_ratio: 0.1,
			importance_weight: 1,
			sort_order: 2,
		},
		{
			nutrient_id: 1008,
			goal_type: "range",
			target_amount: 300,
			upper_amount: 450,
			tolerance_ratio: 0.05,
			importance_weight: 2,
			sort_order: 1,
		},
	],
	mixGoalPresets: [
		{
			display_name: "Light breakfast",
			description: "Lower calories",
			goal_basis: "per_mix",
			created_at: "2026-08-01T00:00:00Z",
			updated_at: "2026-08-02T00:00:00Z",
			targets: [
				{
					nutrient_id: 1008,
					goal_type: "maximum",
					target_amount: 350,
					upper_amount: null,
					tolerance_ratio: 0.05,
					importance_weight: 1,
					sort_order: 1,
				},
			],
		},
	],
};

describe("account data export document", () => {
	beforeEach(() => {
		configureServingMeasureCatalog({
			options: [
				{
					value: "cup",
					label: "Cups",
					shortLabel: "cup",
					dimension: "volume",
					conversionToBase: 236.588,
					isDefault: false,
				},
			],
			aliases: {},
			aliasEntries: [],
		});
		configureAppReferenceCatalog({
			nutrients: [
				{ id: 1003, label: "Protein", unit: "g", nutrientNumber: "203" },
				{ id: 1008, label: "Calories", unit: "kcal", nutrientNumber: "208" },
			],
			nutrientDisplayProfiles: [],
			nutrientEquivalences: [],
			mixGoalTemplates: [],
			mixRuntime: {
				progressThresholds: { atGoal: 0, barelyOver: 0, midwayOver: 0 },
				pointGoalTolerance: 0,
				defaultServingGrams: 0,
			},
			foodSymbols: [],
			foodSymbolResolutionRules: [],
			delightMessages: [],
		});
	});

	afterEach(() => {
		configureAppReferenceCatalog(appReferenceCatalogFixture);
		configureServingMeasureCatalog(servingMeasureCatalogFixture);
	});

	it("carries every exported category from the owner's rows", () => {
		const document = buildAccountDataExportDocument(source, EXPORTED_AT);

		expect(document).toMatchObject({
			formatVersion: ACCOUNT_DATA_EXPORT_FORMAT_VERSION,
			exportedAt: "2026-12-12T18:30:00.000Z",
			profile: {
				displayName: "Sam",
				bio: "Smoothies daily",
				appearanceTheme: "dark",
				playfulMessagesEnabled: false,
				profileImage: {
					description: "Sam smiling",
					status: "active",
					fileName: "profile-image.webp",
				},
			},
			emailPreferences: [{ topic: "product_updates", subscribed: true }],
			foodPreferences: {
				allergens: ["Peanuts"],
				dietaryRestrictions: ["Vegetarian"],
				prioritizedNutrients: ["Calories", "Nutrient 9999"],
				defaultStartingAmountGrams: 120,
				labelRegion: "US",
			},
		});
		expect(document.savedRecipes).toEqual([
			{
				id: "recipe-1",
				name: "Berry Test",
				savedAt: "2026-12-01T08:00:00.000Z",
				favorite: true,
				servingCount: 1,
				ingredients: [
					{
						name: "Strawberries",
						brand: "Berry Farm",
						amount: "0.5 cup",
						grams: 50,
					},
				],
				nutritionTotals: [
					{
						nutrient: "Calories",
						total: "16 kcal",
						status: "complete",
						ingredientsWithData: 1,
						ingredientCount: 1,
					},
				],
			},
		]);
		expect(document.customFoods.map((food) => food.name)).toEqual([
			"Morning Oats",
		]);
		expect(document.fridge.map((food) => food.name)).toEqual(["Greek Yogurt"]);
		expect(document.shoppingList.map((food) => food.name)).toEqual(["Bananas"]);
		expect(document.catalogSubmissions).toEqual([
			expect.objectContaining({
				productName: "Oat Bar",
				status: "pending",
				verificationStatus: "unverified",
				reviewedAt: null,
			}),
		]);
		expect(document.mixGoals.map((goal) => goal.nutrient)).toEqual([
			"Calories",
			"Protein",
		]);
		expect(document.mixGoalPresets[0]).toMatchObject({
			name: "Light breakfast",
			goals: [{ nutrient: "Calories", unit: "kcal", targetAmount: 350 }],
		});
	});

	it("leaves review notes and other people's provenance out of the file", () => {
		const text = JSON.stringify(
			buildAccountDataExportDocument(source, EXPORTED_AT),
		);
		expect(text).not.toContain("someone-else");
		expect(text).not.toContain("review_note");
		expect(text).not.toContain("validation_report");
		expect(text).not.toContain("evidence_paths");
	});

	it("keeps an account without a profile, preferences or data valid", () => {
		const document = buildAccountDataExportDocument(
			{
				...source,
				profile: null,
				profileImageFileName: null,
				foodPreferences: null,
				emailPreferences: [],
				savedRecipes: [],
				customFoods: [],
				foodListItems: [],
				catalogSubmissions: [],
				mixGoals: [],
				mixGoalPresets: [],
			},
			EXPORTED_AT,
		);
		expect(document.profile).toBeNull();
		expect(document.foodPreferences).toBeNull();
		expect(document.savedRecipes).toEqual([]);
		expect(document.fridge).toEqual([]);
	});
});

describe("exported food summaries", () => {
	it("names each nutrient value's basis and the serving", () => {
		expect(summarizeAccountDataExportFood(customFood)).toEqual({
			name: "Morning Oats",
			brand: "Home",
			barcode: "0123456789012",
			category: "Grains",
			servingSize: "1/2 cup (40 g)",
			ingredients: "Oats",
			allergens: ["Gluten"],
			nutrients: [
				{
					nutrient: "Protein",
					amount: 5,
					unit: "g",
					per: "1 serving (1/2 cup)",
				},
				{ nutrient: "Energy", amount: 380, unit: "kcal", per: "100 g" },
			],
		});
	});

	it("writes micrograms stored with a capital Greek Mu as mcg, not mg", () => {
		expect(
			summarizeAccountDataExportFood({
				description: "Fortified milk",
				foodNutrients: [
					{ nutrientName: "Vitamin D", unitName: "\u039cG", value: 2.5 },
					{ nutrientName: "Calcium", unitName: "MG", value: 120 },
				],
			}).nutrients,
		).toEqual([
			{ nutrient: "Vitamin D", amount: 2.5, unit: "mcg", per: "100 g" },
			{ nutrient: "Calcium", amount: 120, unit: "mg", per: "100 g" },
		]);
	});

	it("tolerates malformed stored snapshots", () => {
		expect(summarizeAccountDataExportFood(null)).toMatchObject({
			name: "Unnamed food",
			nutrients: [],
			allergens: [],
		});
		expect(
			summarizeAccountDataExportFood({
				description: "Odd",
				foodNutrients: [{ nutrientName: "Fat", value: "high" }, "bad"],
				allergens: "Milk",
			}),
		).toMatchObject({ name: "Odd", nutrients: [], allergens: [] });
	});
});

describe("account data export CSV", () => {
	it("quotes separators and neutralizes spreadsheet formulas", () => {
		const csv = formatAccountDataExportCsv([
			["Name", "Amount"],
			['Berry "Blast", large', 2.5],
			["=HYPERLINK(1)", null],
			["-2 cups", -2],
			["line\nbreak", 0],
		]);
		expect(csv.startsWith("﻿")).toBe(true);
		expect(csv.slice(1).split("\r\n")).toEqual([
			"Name,Amount",
			'"Berry ""Blast"", large",2.5',
			"'=HYPERLINK(1),",
			"'-2 cups,-2",
			'"line\nbreak",0',
			"",
		]);
	});

	it("writes one ingredient row and one nutrition row per saved value", () => {
		configureServingMeasureCatalog({
			options: [
				{
					value: "cup",
					label: "Cups",
					shortLabel: "cup",
					dimension: "volume",
					conversionToBase: 236.588,
					isDefault: false,
				},
			],
			aliases: {},
			aliasEntries: [],
		});
		const { savedRecipes } = buildAccountDataExportDocument(
			{ ...source, savedRecipes: [recipe] },
			EXPORTED_AT,
		);
		expect(
			buildSavedRecipeIngredientCsv(savedRecipes).slice(1).split("\r\n"),
		).toEqual([
			"Recipe ID,Recipe,Saved at,Servings,Ingredient,Brand,Amount,Grams",
			"recipe-1,Berry Test,2026-12-01T08:00:00.000Z,1,Strawberries,Berry Farm,0.5 cup,50",
			"",
		]);
		expect(
			buildSavedRecipeNutritionCsv(savedRecipes).slice(1).split("\r\n"),
		).toEqual([
			"Recipe ID,Recipe,Nutrient,Total,Status,Ingredients with data,Ingredients",
			"recipe-1,Berry Test,Calories,16 kcal,complete,1,1",
			"",
		]);
	});

	it("dates the server attachment in UTC", () => {
		expect(getAccountDataExportFileName(EXPORTED_AT)).toBe(
			"blendcalc-account-data-2026-12-12.zip",
		);
		expect(
			getAccountDataExportFileName(new Date("2027-01-05T00:30:00.000Z")),
		).toBe("blendcalc-account-data-2027-01-05.zip");
	});

	it("dates the saved file by the person's own calendar", () => {
		// Local late evening stays on that day even where UTC is already tomorrow.
		expect(
			getLocalAccountDataExportFileName(new Date(2026, 11, 12, 23, 45)),
		).toBe("blendcalc-account-data-2026-12-12.zip");
		expect(getLocalAccountDataExportFileName(new Date(2027, 0, 5, 0, 5))).toBe(
			"blendcalc-account-data-2027-01-05.zip",
		);
	});
});
