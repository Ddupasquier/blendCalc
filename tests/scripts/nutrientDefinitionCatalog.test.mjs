import { describe, expect, it } from "vitest";
import { createNutrientDefinitionCatalog } from "../../scripts/lib/reference-data/nutrientDefinitions.mjs";

describe("nutrient definition catalog", () => {
	it("reuses the canonical definition when a new source ID has the same nutrient number", () => {
		// USDA reports stigmasterol as nutrient 1285, number 638, which the Canadian
		// file's definition already holds.
		const catalog = createNutrientDefinitionCatalog([
			{
				nutrient_id: 700638,
				nutrient_name: "Stigmasterol",
				nutrient_number: "638",
				default_unit_name: "MG",
			},
		]);

		const definition =
			catalog.resolve(1285, "638") ??
			catalog.register({
				nutrient_id: 1285,
				nutrient_name: "Stigmasterol",
				nutrient_number: "638",
				default_unit_name: "MG",
			});

		expect(definition.nutrient_id).toBe(700638);
		expect([...catalog.values()]).toHaveLength(1);
	});

	it("registers a genuinely new nutrient exactly once", () => {
		const catalog = createNutrientDefinitionCatalog([]);
		const definition = {
			nutrient_id: 123456,
			nutrient_name: "Observed nutrient",
			nutrient_number: "X-123456",
			default_unit_name: "MG",
		};

		expect(catalog.register(definition)).toEqual(definition);
		expect(catalog.register(definition)).toEqual(definition);
		expect([...catalog.values()]).toHaveLength(1);
	});
});
