import { describe, expect, it } from "vitest";
import {
	cleanBarcode,
	expandUpcEBarcode,
	getBarcodeInputValidationMessage,
	getBarcodeLookupCandidates,
	hasValidGtinCheckDigit,
	normalizeBarcode,
} from "$lib/utils/barcode/barcode";

describe("barcode normalization", () => {
	it("keeps only barcode digits", () => {
		expect(cleanBarcode("4006 3813-3393 1")).toBe("4006381333931");
	});

	it("validates UPC and EAN check digits", () => {
		expect(hasValidGtinCheckDigit("012345678905")).toBe(true);
		expect(hasValidGtinCheckDigit("4006381333931")).toBe(true);
		expect(hasValidGtinCheckDigit("4006381333932")).toBe(false);
	});

	it("refuses an all-zero barcode of every supported length", () => {
		for (const length of [8, 12, 13, 14]) {
			const zeros = "0".repeat(length);
			expect(hasValidGtinCheckDigit(zeros)).toBe(false);
			expect(normalizeBarcode(zeros)).toBeNull();
			expect(getBarcodeLookupCandidates(zeros)).toEqual([]);
			expect(getBarcodeInputValidationMessage(zeros)).toBe(
				"A barcode of all zeros is not a product code. Check the digits before continuing.",
			);
		}
		expect(normalizeBarcode("00000000000017")).toBe("00000000000017");
		expect(normalizeBarcode("00000017")).toBe("00000000000017");
	});

	it("stores equivalent codes as a canonical GTIN-14", () => {
		expect(normalizeBarcode("4006381333931")).toBe("04006381333931");
		expect(normalizeBarcode("072360002031")).toBe("00072360002031");
		expect(getBarcodeLookupCandidates("4006381333931")).toEqual(
			expect.arrayContaining(["4006381333931", "04006381333931"]),
		);
	});

	it("tries the normal package barcode before padded equivalents", () => {
		expect(getBarcodeLookupCandidates("00021130493609")).toEqual([
			"021130493609",
			"0021130493609",
			"00021130493609",
		]);
	});

	it("expands UPC-E aliases without confusing their check digits", () => {
		expect(expandUpcEBarcode("03431209")).toBe("034000003129");
		expect(getBarcodeInputValidationMessage("03431209")).toBe("");
		expect(getBarcodeLookupCandidates("03431209")).toEqual(
			expect.arrayContaining(["03431209", "034000003129", "00034000003129"]),
		);
	});

	it("explains incomplete and invalid manually typed barcodes", () => {
		expect(getBarcodeInputValidationMessage("12345")).toMatch(
			/barcode is incomplete/i,
		);
		expect(getBarcodeInputValidationMessage("123456789012345")).toMatch(
			/barcode is too long/i,
		);
		expect(getBarcodeInputValidationMessage("4006381333932")).toMatch(
			/check digit/i,
		);
		expect(getBarcodeInputValidationMessage("4006381333931")).toBe("");
	});
});
