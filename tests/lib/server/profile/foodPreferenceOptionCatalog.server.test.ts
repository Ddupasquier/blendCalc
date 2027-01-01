import { readShownFoodPreferenceOptions } from "$lib/server/profile/foodPreferenceOptionCatalog.server";
import type { Database } from "$lib/types/database.types";
import { getFoodPreferenceOptionSets } from "$lib/utils/profile/foodPreferenceOptions";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import {
	createRowLimitedSupabase,
	type RowLimitedTableRow,
} from "../../../fixtures/rowLimitedSupabase";

const option = (
	id: string,
	category: "allergen" | "dietary" | "ingredient",
	label: string,
	usageCount: number,
): RowLimitedTableRow => ({
	id,
	category,
	label,
	normalized_value: label.toLowerCase(),
	source_values: [label],
	tag_id: category === "ingredient" ? null : `tag-${id}`,
	usage_count: usageCount,
});

// Mirrors production on December 31, 2026: 1,656 ingredient options, most used
// more often than the rarest allergen and dietary options.
const catalog = [
	...Array.from({ length: 1656 }, (_, index) =>
		option(
			`i-${String(index).padStart(4, "0")}`,
			"ingredient",
			`Ingredient ${index}`,
			2000 - index,
		),
	),
	option("a-01", "allergen", "Milk", 82),
	option("a-02", "allergen", "Sulphites / Sulfites", 1),
	option("a-03", "allergen", "Mollusc", 1),
	option("d-01", "dietary", "Vegan", 69),
	option("d-02", "dietary", "Soy-free", 1),
];

describe("Profile food preference option reads", () => {
	it("offers every allergen and dietary option however rarely it is used", async () => {
		const supabase = createRowLimitedSupabase({
			food_preference_option_catalog: catalog,
		});

		const { data, error } = await readShownFoodPreferenceOptions(
			supabase.client as unknown as SupabaseClient<Database>,
		);
		const options = getFoodPreferenceOptionSets(data);

		expect(error).toBeNull();
		expect(options.allergens.map((allergen) => allergen.label)).toEqual([
			"Milk",
			"Mollusc",
			"Sulphites / Sulfites",
		]);
		expect(options.dietaryRestrictions.map((diet) => diet.label)).toEqual([
			"Vegan",
			"Soy-free",
		]);
		expect(options.ingredients).toHaveLength(48);
		expect(options.ingredients[0].label).toBe("Ingredient 0");
		expect(options.ingredients.at(-1)?.label).toBe("Ingredient 47");
		expect(data).toHaveLength(5 + 48);
	});

	it("returns the read error so the page can mark the options unavailable", async () => {
		const supabase = createRowLimitedSupabase(
			{},
			{
				failures: {
					food_preference_option_catalog: {
						code: "42P01",
						message: "missing relation food_preference_option_catalog",
					},
				},
			},
		);

		const { data, error } = await readShownFoodPreferenceOptions(
			supabase.client as unknown as SupabaseClient<Database>,
		);

		expect(data).toBeNull();
		expect(error).toMatchObject({ code: "42P01" });
	});
});
