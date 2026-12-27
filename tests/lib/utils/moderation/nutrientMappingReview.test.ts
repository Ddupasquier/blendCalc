import { describe, expect, it } from "vitest";
import {
	getIdenticalSuggestedNutrient,
	parseNutrientMappingReviewDecisionResult,
	parseNutrientMappingReviewWorkspace,
} from "$lib/utils/moderation/nutrientMappingReview";
import {
	nutrientMappingReviewDecisionFixture,
	nutrientMappingReviewWorkspaceFixture,
} from "../../../fixtures/nutrientMappingReview";

const mappingFixture = nutrientMappingReviewWorkspaceFixture.mapping;

describe("nutrient mapping review contract", () => {
	it("parses the bounded review workspace and decision", () => {
		expect(
			parseNutrientMappingReviewWorkspace(
				nutrientMappingReviewWorkspaceFixture,
			),
		).toEqual(nutrientMappingReviewWorkspaceFixture);
		expect(
			parseNutrientMappingReviewDecisionResult(
				nutrientMappingReviewDecisionFixture,
			),
		).toEqual(nutrientMappingReviewDecisionFixture);
	});

	it("ignores the stored suggestion confidence the database still returns", () => {
		const parsed = parseNutrientMappingReviewWorkspace({
			...nutrientMappingReviewWorkspaceFixture,
			mapping: { ...mappingFixture, confidence: 1 },
		});

		expect(parsed.mapping).not.toHaveProperty("confidence");
	});

	it("rejects malformed lookup counts, candidates, and outcomes", () => {
		expect(() =>
			parseNutrientMappingReviewWorkspace({
				...nutrientMappingReviewWorkspaceFixture,
				mapping: { ...mappingFixture, observationCount: 1.5 },
			}),
		).toThrow(/mapping\.observationCount/u);
		expect(() =>
			parseNutrientMappingReviewWorkspace({
				...nutrientMappingReviewWorkspaceFixture,
				compatibleNutrients: [{}],
			}),
		).toThrow(/compatibleNutrients\[0\]/u);
		expect(() =>
			parseNutrientMappingReviewDecisionResult({
				...nutrientMappingReviewDecisionFixture,
				outcome: "guessed",
			}),
		).toThrow(/outcome/u);
	});
});

describe("getIdenticalSuggestedNutrient", () => {
	const vitaminK = {
		nutrientId: 1185,
		nutrientName: "Vitamin K",
		nutrientNumber: "430",
		defaultUnitName: "UG",
	};

	it("keeps a suggestion for an exact reviewed provider key", () => {
		expect(
			getIdenticalSuggestedNutrient({
				...mappingFixture,
				mappingMethod: "db_reviewed_api_key_match",
			}),
		).toEqual(mappingFixture.currentNutrient);
	});

	it("keeps a suggestion whose name matches the provider's name", () => {
		expect(
			getIdenticalSuggestedNutrient({
				...mappingFixture,
				sourceNutrientKey: "vitamin-k",
				sourceNutrientName: null,
				currentNutrient: vitaminK,
			}),
		).toEqual(vitaminK);
	});

	it("drops similar but different nutrients", () => {
		expect(getIdenticalSuggestedNutrient(mappingFixture)).toBeNull();
		expect(
			getIdenticalSuggestedNutrient({
				...mappingFixture,
				sourceNutrientKey: "beta-alanine",
				sourceNutrientName: "Beta Alanine",
				currentNutrient: {
					nutrientId: 1222,
					nutrientName: "Alanine",
					nutrientNumber: "513",
					defaultUnitName: "G",
				},
			}),
		).toBeNull();
		expect(
			getIdenticalSuggestedNutrient({
				...mappingFixture,
				sourceNutrientKey: "vitamin-k",
				sourceNutrientName: "Vitamin K",
				currentNutrient: {
					...vitaminK,
					nutrientId: 1184,
					nutrientName: "Vitamin K (Dihydrophylloquinone)",
				},
			}),
		).toBeNull();
	});
});
