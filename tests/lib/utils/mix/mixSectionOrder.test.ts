import { describe, expect, it } from "vitest";
import {
	DEFAULT_MIX_SECTION_DISCLOSURE_STATE,
	DEFAULT_MIX_SECTION_ORDER,
	getMixAnalysisSectionOrder,
	getMixWorkspaceSectionOrder,
	mergeMixAnalysisSectionOrder,
	moveMixSection,
	moveMixSectionRelative,
	normalizeMixSectionDisclosureState,
	normalizeMixSectionOrder,
} from "$lib/utils/mix/ui/mixSectionOrder";

describe("Mix section order", () => {
	it("starts supporting insight sections closed", () => {
		expect(DEFAULT_MIX_SECTION_DISCLOSURE_STATE).toMatchObject({
			warnings: false,
			"suggested-adjustments": false,
			"nutrient-contributions": false,
		});
	});

	it("keeps valid saved order while appending new sections safely", () => {
		expect(normalizeMixSectionOrder(["goals", "nutrient-shape"])).toEqual([
			"goals",
			"nutrient-shape",
			"selected-ingredients",
			"add-ingredients",
			"warnings",
			"suggested-adjustments",
			"nutrient-contributions",
		]);
	});

	it("drops unknown and duplicate values without losing supported sections", () => {
		const normalized = normalizeMixSectionOrder([
			"warnings",
			"unknown",
			"warnings",
			null,
		]);

		expect(normalized[0]).toBe("warnings");
		expect(normalized).toHaveLength(DEFAULT_MIX_SECTION_ORDER.length);
		expect(new Set(normalized)).toEqual(new Set(DEFAULT_MIX_SECTION_ORDER));
	});

	it("moves sections by absolute and relative positions", () => {
		expect(moveMixSection(DEFAULT_MIX_SECTION_ORDER, "warnings", 0)[0]).toBe(
			"warnings",
		);
		const moved = moveMixSectionRelative(
			DEFAULT_MIX_SECTION_ORDER,
			"nutrient-shape",
			"goals",
			true,
		);
		expect(moved.indexOf("nutrient-shape")).toBe(moved.indexOf("goals") + 1);
		expect(moved.filter((id) => id !== "nutrient-shape")).toEqual(
			DEFAULT_MIX_SECTION_ORDER.filter((id) => id !== "nutrient-shape"),
		);
	});

	it("keeps unavailable analysis slots while moving only available panels", () => {
		const order = [
			"selected-ingredients",
			"goals",
			"nutrient-shape",
			"suggested-adjustments",
			"nutrient-contributions",
			"warnings",
			"add-ingredients",
		] as const;
		expect(
			mergeMixAnalysisSectionOrder(order, [
				"goals",
				"nutrient-contributions",
				"nutrient-shape",
				"warnings",
			]),
		).toEqual([
			"goals",
			"nutrient-contributions",
			"suggested-adjustments",
			"nutrient-shape",
			"warnings",
		]);
		expect(mergeMixAnalysisSectionOrder(order, [])).toEqual([
			"goals",
			"nutrient-shape",
			"suggested-adjustments",
			"nutrient-contributions",
			"warnings",
		]);
	});

	it("restores every disclosure while preserving valid saved booleans", () => {
		expect(
			normalizeMixSectionDisclosureState({
				goals: false,
				warnings: false,
				unknown: true,
				"add-ingredients": "closed",
			}),
		).toEqual({
			...DEFAULT_MIX_SECTION_DISCLOSURE_STATE,
			goals: false,
			warnings: false,
		});
	});

	it("keeps ingredients first while preserving the saved analysis order", () => {
		const savedOrder = moveMixSection(DEFAULT_MIX_SECTION_ORDER, "goals", 0);
		const original = [...savedOrder];

		const analysis = getMixAnalysisSectionOrder(savedOrder);
		expect(getMixWorkspaceSectionOrder(savedOrder, false)).toEqual([
			"add-ingredients",
			...analysis,
		]);
		const workspace = getMixWorkspaceSectionOrder(savedOrder, true);
		expect(workspace.slice(0, 2)).toEqual([
			"selected-ingredients",
			"add-ingredients",
		]);
		expect(workspace.slice(2)).toEqual(analysis);
		expect(savedOrder).toEqual(original);
		expect(getMixWorkspaceSectionOrder(savedOrder, false, false)).toEqual(
			analysis,
		);
		expect(getMixWorkspaceSectionOrder(savedOrder, true, false)).toEqual([
			"selected-ingredients",
			...analysis,
		]);
		expect(getMixAnalysisSectionOrder(savedOrder)).toEqual([
			"goals",
			"nutrient-shape",
			"warnings",
			"suggested-adjustments",
			"nutrient-contributions",
		]);
		expect(normalizeMixSectionOrder(workspace)).toHaveLength(7);
		expect(normalizeMixSectionOrder(workspace)).toContain("add-ingredients");
	});
});
