import { describe, expect, it } from "vitest";
import { createDatasetNutrientMappingRegistry } from "../../scripts/lib/nutrition/dataset_nutrient_mappings.mjs";

const normalizeUnit = (unit) =>
	({ GRAM: "G", MICROGRAM: "UG" })[
		String(unit ?? "")
			.trim()
			.toUpperCase()
	] ??
	String(unit ?? "")
		.trim()
		.toUpperCase();

const definitions = [
	// USDA number 859 is trans-vaccenic acid; Canadian code 859 is 24:1.
	{ nutrient_id: 1412, nutrient_number: "859", default_unit_name: "G" },
	{ nutrient_id: 700859, nutrient_number: null, default_unit_name: "G" },
	{ nutrient_id: 1003, nutrient_number: "203", default_unit_name: "G" },
	{ nutrient_id: 1093, nutrient_number: "307", default_unit_name: "MG" },
];

const approved = (sourceNutrientKey, nutrientId, overrides = {}) => ({
	source_nutrient_key: sourceNutrientKey,
	source_unit_name: "Gram",
	nutrient_id: nutrientId,
	enabled: true,
	review_status: "approved",
	...overrides,
});

describe("dataset nutrient mapping registry", () => {
	it("maps a value through its reviewed mapping, not through a matching number", () => {
		const registry = createDatasetNutrientMappingRegistry({
			mappingRows: [approved("859", 700859)],
			definitions,
			normalizeUnit,
		});

		expect(registry.nutrientIdFor("859", "Gram")).toBe(700859);
		expect(registry.proposalFor("859", "Gram")).toBeNull();
	});

	it("leaves a value unmapped until its mapping is approved and enabled", () => {
		const registry = createDatasetNutrientMappingRegistry({
			mappingRows: [
				approved("203", 1003, {
					review_status: "pending_review",
					enabled: false,
				}),
				approved("859", 1412, { enabled: false }),
			],
			definitions,
			normalizeUnit,
		});

		expect(registry.nutrientIdFor("203", "Gram")).toBeNull();
		expect(registry.nutrientIdFor("859", "Gram")).toBeNull();
		// A pending or disabled row is still a decision a reviewer owns.
		expect(registry.proposalFor("203", "Gram")).toBeNull();
		expect(registry.proposalFor("859", "Gram")).toBeNull();
	});

	it("only proposes a number match for a code that has no mapping yet", () => {
		const registry = createDatasetNutrientMappingRegistry({
			mappingRows: [],
			definitions,
			normalizeUnit,
		});

		expect(registry.nutrientIdFor("203", "Gram")).toBeNull();
		expect(registry.proposalFor("203", "Gram")).toEqual({
			nutrientId: 1003,
			unitCompatible: true,
		});
		expect(registry.proposalFor("307", "Gram")).toEqual({
			nutrientId: 1093,
			unitCompatible: false,
		});
		expect(registry.proposalFor("9999", "Gram")).toBeNull();
	});

	it("keys a mapping by code and unit, and the first approved row wins", () => {
		const registry = createDatasetNutrientMappingRegistry({
			mappingRows: [
				approved("329", 1113, { source_unit_name: "Microgram" }),
				approved("329", 700329, { source_unit_name: "Microgram" }),
			],
			definitions,
			normalizeUnit,
		});

		expect(registry.nutrientIdFor("329", "Microgram")).toBe(1113);
		expect(registry.nutrientIdFor("329", "Gram")).toBeNull();
	});
});
