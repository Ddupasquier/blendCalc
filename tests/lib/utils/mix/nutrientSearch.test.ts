import { describe, expect, it } from "vitest";
import { searchNutrientCatalog } from "$lib/utils/mix/nutrients/nutrientSearch";
import { getNutrientCatalog } from "$lib/utils/food/reference/appReferenceCatalog";
import { appReferenceCatalogFixture } from "../../../fixtures/referenceCatalogs";

describe("nutrient catalog search", () => {
	it("includes the expanded FDC nutrient catalog without duplicate IDs", () => {
		const nutrientCatalog = getNutrientCatalog();
		const ids = nutrientCatalog.map((nutrient) => nutrient.id);

		expect(nutrientCatalog.length).toBeGreaterThan(10);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it("offers one carbohydrate: a nutrient that is only another basis is left out", () => {
		const withoutFibre = {
			id: 799001,
			label: "Carbohydrate",
			unit: "g",
			nutrientNumber: "CHOAVL",
		};
		const catalog = {
			...appReferenceCatalogFixture,
			nutrients: [...appReferenceCatalogFixture.nutrients, withoutFibre],
		};

		const offered = getNutrientCatalog(catalog);
		expect(offered.some((nutrient) => nutrient.id === 799001)).toBe(false);
		expect(offered).toHaveLength(appReferenceCatalogFixture.nutrients.length);
		expect(searchNutrientCatalog(offered, "carbohydrate")).not.toContainEqual(
			expect.objectContaining({ id: 799001 }),
		);
		expect(offered.some((nutrient) => nutrient.id === 1005)).toBe(true);

		// Without the alternate-basis relation the nutrient stays listed.
		expect(
			getNutrientCatalog({ ...catalog, nutrientEquivalences: [] }).some(
				(nutrient) => nutrient.id === 799001,
			),
		).toBe(true);
	});

	it("leaves out a nutrient a provider record added until its label name is reviewed", () => {
		const waiting = {
			id: 987650021,
			label: "Fluoride, F",
			unit: "µg",
			nutrientNumber: "313",
			labelReviewed: false,
		};
		const catalog = {
			...appReferenceCatalogFixture,
			nutrients: [...appReferenceCatalogFixture.nutrients, waiting],
		};

		const offered = getNutrientCatalog(catalog);
		expect(offered.some((nutrient) => nutrient.id === 987650021)).toBe(false);
		expect(offered).toHaveLength(appReferenceCatalogFixture.nutrients.length);
		expect(searchNutrientCatalog(offered, "fluoride")).not.toContainEqual(
			expect.objectContaining({ id: 987650021 }),
		);

		// Once a migration reviews its label name, the nutrient is offered.
		const reviewed = getNutrientCatalog({
			...catalog,
			nutrients: [
				...appReferenceCatalogFixture.nutrients,
				{ ...waiting, label: "Fluoride", labelReviewed: true },
			],
		});
		expect(searchNutrientCatalog(reviewed, "fluoride")).toContainEqual(
			expect.objectContaining({ id: 987650021, label: "Fluoride" }),
		);
	});

	it("ranks direct nutrient-name matches before broader matches", () => {
		const results = searchNutrientCatalog(getNutrientCatalog(), "magnesium");

		expect(results[0]).toMatchObject({
			id: 1090,
			label: "Magnesium",
			unit: "mg",
		});
	});

	it("searches by unit and FDC nutrient ID", () => {
		expect(
			searchNutrientCatalog(getNutrientCatalog(), "1235")[0],
		).toMatchObject({
			id: 1235,
			label: "Added Sugars",
		});
	});

	it("matches familiar nutrient wording across punctuation differences", () => {
		expect(
			searchNutrientCatalog(
				[{ id: 1178, label: "Vitamin B-12", unit: "mcg" }],
				"Vitamin B12",
			),
		).toEqual([{ id: 1178, label: "Vitamin B-12", unit: "mcg" }]);
	});
});
