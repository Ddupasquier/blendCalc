import { describe, expect, it } from "vitest";
import {
	getSharedRecipeLinkLabel,
	getSharedRecipePath,
	getSharedRecipeUrl,
	isSharedRecipeCode,
	isSharedRecipePath,
} from "$lib/utils/recipes/sharedRecipeLinks";

describe("shared recipe links", () => {
	it("accepts only the ten-character letter and digit codes the database draws", () => {
		expect(isSharedRecipeCode("AbCdEf1234")).toBe(true);
		for (const value of [
			"AbCdEf123",
			"AbCdEf12345",
			"AbCdEf-234",
			"AbCdEf 234",
			"",
			null,
			1234567890,
		]) {
			expect(isSharedRecipeCode(value), String(value)).toBe(false);
		}
	});

	it("recognizes the public page path, whatever the code", () => {
		expect(getSharedRecipePath("AbCdEf1234")).toBe("/r/AbCdEf1234");
		expect(isSharedRecipePath("/r/AbCdEf1234")).toBe(true);
		expect(isSharedRecipePath("/r/AbCdEf1234/")).toBe(true);
		expect(isSharedRecipePath("/r/unknown")).toBe(true);
		expect(isSharedRecipePath("/r")).toBe(false);
		expect(isSharedRecipePath("/r/")).toBe(false);
		expect(isSharedRecipePath("/r/AbCdEf1234/private")).toBe(false);
		expect(isSharedRecipePath("/recipes/AbCdEf1234")).toBe(false);
	});

	it("keeps the creating environment's web origin and falls back to production", () => {
		expect(getSharedRecipeUrl("AbCdEf1234", "https://www.blendcalc.food")).toBe(
			"https://www.blendcalc.food/r/AbCdEf1234",
		);
		expect(getSharedRecipeUrl("AbCdEf1234", "http://127.0.0.1:5174")).toBe(
			"http://127.0.0.1:5174/r/AbCdEf1234",
		);
		expect(getSharedRecipeUrl("AbCdEf1234", "capacitor://localhost")).toBe(
			"https://www.blendcalc.food/r/AbCdEf1234",
		);
		expect(getSharedRecipeUrl("AbCdEf1234", "null")).toBe(
			"https://www.blendcalc.food/r/AbCdEf1234",
		);
	});

	it("shows the link without its scheme", () => {
		expect(
			getSharedRecipeLinkLabel("https://www.blendcalc.food/r/AbCdEf1234"),
		).toBe("www.blendcalc.food/r/AbCdEf1234");
	});
});
