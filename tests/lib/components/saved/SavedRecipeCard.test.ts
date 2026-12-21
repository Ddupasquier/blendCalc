import { fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SavedRecipeCard from "$lib/components/saved/SavedRecipeCard/SavedRecipeCard.svelte";
import { configureServingMeasureCatalog } from "$lib/utils/serving/servingMeasureCatalog";
import { NUTRIENT_IDS, type FoodItem } from "$lib/utils/food/types";
import type { FoodPreferenceWarning } from "$lib/utils/profile/foodPreferenceWarnings";
import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";

const food = (
	fdcId: number,
	description: string,
	foodNutrients: FoodItem["foodNutrients"] = [],
): FoodItem => ({ fdcId, description, foodNutrients });

const recipe: SavedRecipe = {
	id: "saved-1",
	name: "Morning Green",
	createdAt: new Date("2026-07-20T12:00:00Z").getTime(),
	foods: [
		food(1, "Banana", [
			{
				nutrientId: NUTRIENT_IDS.CALORIES,
				nutrientName: "Energy",
				nutrientNumber: "208",
				unitName: "KCAL",
				value: 100,
			},
			{
				nutrientId: NUTRIENT_IDS.PROTEIN,
				nutrientName: "Protein",
				nutrientNumber: "203",
				unitName: "G",
				value: 5,
			},
		]),
		food(2, "Spinach"),
		food(3, "Greek Yogurt"),
		food(4, "Chia Seeds"),
		food(5, "Blueberries"),
		food(6, "Almond Milk"),
		food(7, "Flax Seeds"),
		food(8, "Mango"),
		food(9, "Pineapple"),
		food(10, "Ginger"),
	],
	selected: [NUTRIENT_IDS.CALORIES, NUTRIENT_IDS.PROTEIN],
	options: [
		{ id: NUTRIENT_IDS.CALORIES, label: "Calories" },
		{ id: NUTRIENT_IDS.PROTEIN, label: "Protein" },
	],
	nutrientGoals: {
		[NUTRIENT_IDS.CALORIES]: {
			nutrientId: NUTRIENT_IDS.CALORIES,
			goalType: "exact",
			targetAmount: 100,
			upperAmount: null,
			toleranceRatio: 0.1,
			importanceWeight: 1,
			sortOrder: 1,
		},
		[NUTRIENT_IDS.PROTEIN]: {
			nutrientId: NUTRIENT_IDS.PROTEIN,
			goalType: "minimum",
			targetAmount: 10,
			upperAmount: null,
			toleranceRatio: 0.1,
			importanceWeight: 1,
			sortOrder: 2,
		},
	},
	goalBasis: "per_mix",
	servingGrams: Object.fromEntries(
		Array.from({ length: 10 }, (_, index) => [index + 1, 100]),
	),
	servingQuantities: { 1: 1, 2: 0.5, 3: 170, 4: 1 },
	servingUnits: { 1: "item", 2: "cup", 3: "g", 4: "tbsp" },
};

describe("SavedRecipeCard", () => {
	beforeEach(() => {
		configureServingMeasureCatalog({
			options: [
				{
					value: "item",
					label: "Items",
					shortLabel: "item",
					dimension: "weight",
					conversionToBase: 1,
					isDefault: false,
				},
				{
					value: "cup",
					label: "Cups",
					shortLabel: "cup",
					dimension: "volume",
					conversionToBase: 236.588,
					isDefault: false,
				},
				{
					value: "g",
					label: "Grams",
					shortLabel: "g",
					dimension: "weight",
					conversionToBase: 1,
					isDefault: true,
				},
				{
					value: "tbsp",
					label: "Tablespoons",
					shortLabel: "Tbsp",
					dimension: "volume",
					conversionToBase: 14.787,
					isDefault: false,
				},
			],
			aliases: {},
			aliasEntries: [],
		});
	});

	it("opens directly while details are closed and requires two delete activations", async () => {
		const onLoad = vi.fn();
		const onDelete = vi.fn();
		render(SavedRecipeCard, {
			props: { recipe, onLoad, onDelete },
		});

		expect(
			screen.getByText("Morning Green").closest("details"),
		).not.toHaveAttribute("open");
		expect(screen.getByText("10 ingredients")).toBeVisible();
		expect(screen.getByText("1 serving")).toBeVisible();
		expect(screen.getByText(/Goal match \d+%/)).toBeVisible();
		await fireEvent.click(
			screen.getByRole("button", { name: "Open Morning Green as your recipe" }),
		);
		expect(onLoad).toHaveBeenCalledWith(recipe);
		expect(
			screen.getByText("Morning Green").closest("details"),
		).not.toHaveAttribute("open");
		await fireEvent.click(
			screen.getByText("Morning Green").closest("summary")!,
		);
		await fireEvent.click(
			screen.getByRole("button", { name: "Delete Morning Green" }),
		);

		expect(onLoad).toHaveBeenCalledWith(recipe);
		expect(onDelete).not.toHaveBeenCalled();
		expect(
			screen.getByText("Tap or click delete again to confirm."),
		).toBeInTheDocument();
		await fireEvent.click(
			screen.getByRole("button", {
				name: "Confirm deletion of Morning Green",
			}),
		);
		expect(onDelete).toHaveBeenCalledWith(recipe);
	});

	it("summarizes conflicts with food settings across the whole recipe", async () => {
		const warning = (
			label: string,
			level: FoodPreferenceWarning["level"] = "warning",
		): FoodPreferenceWarning => ({
			id: `allergen-${label}`,
			level,
			category: "allergen",
			label,
			code: "FOOD_RESTRICTION_CONFLICT",
			params: {},
		});
		render(SavedRecipeCard, {
			props: {
				recipe: {
					...recipe,
					foods: recipe.foods.map((item) =>
						item.description === "Greek Yogurt"
							? { ...item, preferenceWarnings: [warning("Milk")] }
							: item.description === "Almond Milk"
								? {
										...item,
										preferenceWarnings: [warning("Tree Nut", "potential")],
									}
								: item,
					),
				},
				onLoad: vi.fn(),
				onDelete: vi.fn(),
			},
		});

		const summaryText = "Milk: Greek Yogurt. Tree Nut (possible): Almond Milk.";
		expect(screen.getByText("Milk, Tree Nut")).toBeVisible();
		expect(
			screen.getByLabelText(
				`Conflicts with your food settings: ${summaryText}`,
			),
		).toBeInTheDocument();

		await fireEvent.click(
			screen.getByText("Morning Green").closest("summary")!,
		);
		const status = screen
			.getByText("Conflicts with your food settings", {
				selector: "strong",
			})
			.closest("[role='status']");
		expect(status).toHaveTextContent(summaryText);
	});

	it("flags recalled ingredients on the closed row and in the expanded details", async () => {
		const recallAlert = {
			id: "4db4c85d-91d1-48c3-bd2f-fc777fc98d76",
			providerKey: "open-fda-food-enforcement",
			sourceName: "openFDA Food Enforcement",
			sourceAttribution: "U.S. Food and Drug Administration",
			alertType: "recall" as const,
			status: "Ongoing",
			productDescription: "Iceberg lettuce",
			reason: "Possible Cyclospora contamination",
			sourceUrl: "https://www.fda.gov/safety/recalls",
			matchType: "exact_gtin" as const,
			requiresPackageCheck: false,
			detectedAt: "2026-08-14T12:00:00.000Z",
		};
		const onRecallNoticeOpenChange = vi.fn();
		const recalledRecipe: SavedRecipe = {
			...recipe,
			foods: recipe.foods.map((item) =>
				item.description === "Spinach"
					? { ...item, safetyAlerts: [recallAlert] }
					: item,
			),
		};
		const { rerender } = render(SavedRecipeCard, {
			props: {
				recipe: recalledRecipe,
				onRecallNoticeOpenChange,
				onLoad: vi.fn(),
				onDelete: vi.fn(),
			},
		});

		const pill = screen.getByLabelText("Active recall: Spinach");
		expect(pill).toBeVisible();
		expect(pill).toHaveAttribute("data-tone", "danger");
		expect(
			screen.getByText("Morning Green").closest("details"),
		).not.toHaveAttribute("open");

		await fireEvent.click(
			screen.getByText("Morning Green").closest("summary")!,
		);
		const notice = screen.getByRole("region", {
			name: "Official food safety alerts",
		});
		expect(notice).toHaveTextContent("Active food safety recall");
		expect(notice).toHaveTextContent(
			"An ingredient in this recipe appears in an active official recall. Review the recall details before using it.",
		);
		expect(screen.getByText("Spinach", { selector: "p" })).toBeInTheDocument();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

		await fireEvent.click(
			screen.getByRole("button", { name: "View recall details" }),
		);
		expect(onRecallNoticeOpenChange).toHaveBeenCalledWith(true);

		await fireEvent.click(
			screen.getByText("Morning Green").closest("summary")!,
		);
		expect(
			screen.getByText("Morning Green").closest("details"),
		).not.toHaveAttribute("open");

		await rerender({
			recipe: recalledRecipe,
			recallNoticeOpen: true,
			onRecallNoticeOpenChange,
			onLoad: vi.fn(),
			onDelete: vi.fn(),
		});
		expect(
			screen.getByText("Morning Green").closest("details"),
		).toHaveAttribute("open");
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("shows no food-settings summary when no ingredient conflicts", () => {
		render(SavedRecipeCard, {
			props: { recipe, onLoad: vi.fn(), onDelete: vi.fn() },
		});

		expect(
			screen.queryByText("Conflicts with your food settings"),
		).not.toBeInTheDocument();
		expect(
			screen.queryByLabelText(/Conflicts with your food settings/),
		).not.toBeInTheDocument();
		expect(screen.queryByLabelText(/Active recall/)).not.toBeInTheDocument();
		expect(
			screen.queryByRole("region", { name: "Official food safety alerts" }),
		).not.toBeInTheDocument();
	});
});
