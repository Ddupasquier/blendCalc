import { describe, expect, it } from "vitest";
import type {
	CatalogConflictEvidence,
	CatalogCorrectionFinding,
} from "$lib/server/moderation/catalogCorrectionHandoff.server";
import {
	countCatalogConflictDecisions,
	findCatalogConflictBasisGroups,
} from "$lib/utils/moderation/catalogConflictBasisGroups";

const evidence = (
	index: number,
	sourceKey: string,
	amountPer100g: number | null,
	unit = "g",
): CatalogConflictEvidence => ({
	index,
	source: sourceKey,
	sourceKey,
	sourceName:
		sourceKey === "usda" ? "USDA FoodData Central" : "Open Food Facts",
	sourceReference: "00084114902047",
	value: `${amountPer100g} ${unit} · per 100 g`,
	amountPer100g,
	unit,
	observedAt: null,
	recordedAt: null,
	sourceType: null,
	recordUrl: null,
	redistributionAllowed: true,
});

const finding = (
	id: string,
	stored: number | null,
	observations: CatalogConflictEvidence[],
	unit = "g",
): CatalogCorrectionFinding => ({
	id,
	type: "catalog_conflict",
	label: "Open catalog conflict",
	fieldLabel: id,
	comparisonBasis: "per 100 g",
	affectedFieldPaths: [`nutrient:${id}`],
	currentValue:
		stored === null
			? null
			: {
					...evidence(0, "usda", stored, unit),
					index: null,
				},
	evidence: observations,
	status: "needs_correction",
	submissionId: null,
});

/** A 28 g serving reported as if it were 100 g, with label rounding. */
const kettle = [
	finding("Total lipid (fat)", 32.14, [evidence(0, "open-food-facts", 9)]),
	finding("Protein", 7.14, [evidence(0, "open-food-facts", 2)]),
	finding("Carbohydrate, by difference", 53.57, [
		evidence(0, "open-food-facts", 15),
	]),
	finding(
		"Sodium, Na",
		535.71,
		[evidence(0, "open-food-facts", 150, "mg")],
		"mg",
	),
	finding("Fiber, total dietary", 3.57, [evidence(0, "open-food-facts", 1)]),
	finding("Fatty acids, total saturated", 3.57, [
		evidence(0, "open-food-facts", 1),
	]),
	finding("Sugars, total", 1.79, [evidence(0, "open-food-facts", 0.5)]),
];

describe("catalog conflict basis groups", () => {
	it("groups every nutrient one provider reports at one multiple of the stored value", () => {
		const groups = findCatalogConflictBasisGroups(kettle);

		expect(groups).toHaveLength(1);
		expect(groups[0]).toMatchObject({
			key: "basis-open-food-facts",
			sourceKey: "open-food-facts",
			sourceName: "Open Food Facts",
		});
		expect(groups[0].factor).toBeCloseTo(0.28, 2);
		expect(groups[0].members.map((member) => member.findingId)).toEqual(
			kettle.map((item) => item.id),
		);
		expect(countCatalogConflictDecisions(kettle, kettle.length)).toBe(1);
	});

	it("keeps disagreements that do not share one factor separate", () => {
		const broken = [
			...kettle.slice(0, 3),
			finding("Sugars, total", 10, [evidence(0, "open-food-facts", 9)]),
		];

		expect(findCatalogConflictBasisGroups(broken)).toEqual([]);
		expect(findCatalogConflictBasisGroups(kettle.slice(0, 2))).toEqual([]);
		expect(
			findCatalogConflictBasisGroups([
				finding("Protein", 3.33, [evidence(0, "open-food-facts", 3.5)]),
				finding("Total lipid (fat)", 4.67, [
					evidence(0, "open-food-facts", 4.9),
				]),
				finding(
					"Sodium, Na",
					40,
					[evidence(0, "open-food-facts", 42, "mg")],
					"mg",
				),
			]),
		).toEqual([]);
	});

	it("needs a comparable value from the provider for each of its nutrients", () => {
		const unitMismatch = [
			...kettle.slice(0, 3),
			finding(
				"Sodium, Na",
				535.71,
				[evidence(0, "open-food-facts", 0.15, "g")],
				"mg",
			),
		];
		const twoObservations = [
			...kettle.slice(0, 3),
			finding("Fiber, total dietary", 3.57, [
				evidence(0, "open-food-facts", 1),
				evidence(1, "open-food-facts", 1.1),
			]),
		];

		expect(findCatalogConflictBasisGroups(unitMismatch)).toEqual([]);
		expect(findCatalogConflictBasisGroups(twoObservations)).toEqual([]);
	});

	it("leaves a person's label, unattributed values and other fields out", () => {
		const labelOnly = kettle.slice(0, 3).map((item) => ({
			...item,
			evidence: item.evidence.map((entry) => ({
				...entry,
				sourceKey: "user-label",
			})),
		}));
		const serving: CatalogCorrectionFinding = {
			...finding("Serving", null, [evidence(0, "open-food-facts", null)]),
			fieldLabel: "Serving information",
		};

		expect(findCatalogConflictBasisGroups(labelOnly)).toEqual([]);
		expect(countCatalogConflictDecisions([...kettle, serving], 8)).toBe(2);
	});

	it("puts a conflict in one group only", () => {
		const twoProviders = kettle.slice(0, 3).map((item) => ({
			...item,
			evidence: [
				...item.evidence,
				evidence(
					1,
					"usda",
					(item.currentValue?.amountPer100g ?? 0) * 3.5,
					item.currentValue?.unit ?? "g",
				),
			],
		}));

		const groups = findCatalogConflictBasisGroups(twoProviders);
		expect(groups.map((group) => group.sourceKey)).toEqual(["open-food-facts"]);
	});

	it("counts every conflict separately until all of them are loaded", () => {
		expect(countCatalogConflictDecisions(kettle, kettle.length + 1)).toBe(
			kettle.length + 1,
		);
	});
});
