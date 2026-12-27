import { describe, expect, it } from "vitest";
import {
	formatCatalogEvidenceValue,
	formatCatalogReviewNumber,
} from "$lib/utils/moderation/catalogReviewWork";

describe("catalog review numbers", () => {
	it("rounds stored floats to label precision", () => {
		expect(formatCatalogReviewNumber(3.600000000000001)).toBe("3.6");
		expect(formatCatalogReviewNumber(536.0000000000001)).toBe("536");
		expect(formatCatalogReviewNumber(125.96342087162)).toBe("125.963");
		expect(formatCatalogReviewNumber(0.25)).toBe("0.25");
		expect(formatCatalogReviewNumber(-19)).toBe("-19");
	});

	it("reads a value that rounds to zero as 0, never -0", () => {
		expect(formatCatalogReviewNumber(-0.0001)).toBe("0");
		expect(formatCatalogReviewNumber(0.0004)).toBe("0");
		expect(formatCatalogReviewNumber(-0)).toBe("0");
		expect(formatCatalogReviewNumber(-0.0005)).toBe("-0.001");
	});

	it("never groups digits, so record IDs read as written", () => {
		expect(formatCatalogReviewNumber(1862061)).toBe("1862061");
		expect(formatCatalogEvidenceValue({ fdcId: 1862061 })).toBe(
			"fdcId: 1862061",
		);
	});

	it("rounds numbers inside evidence values", () => {
		expect(formatCatalogEvidenceValue(3.600000000000001)).toBe("3.6");
		expect(formatCatalogEvidenceValue({ value: 21.428571, unit: "g" })).toBe(
			"21.429 g",
		);
		expect(formatCatalogEvidenceValue([1.0000000001, 2])).toBe("1, 2");
		expect(formatCatalogEvidenceValue(true)).toBe("true");
		expect(formatCatalogEvidenceValue(null)).toBe("Not reported");
	});
});
