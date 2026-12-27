import { describe, expect, it } from "vitest";
import {
	getProductSourceTypeLabel,
	getProductSourceUseLabel,
} from "$lib/utils/moderation/catalogHealthMessages";

const datasetSourceKeys = new Set(["uk-cofid", "fsanz-afcd"]);
const source = (key: string, sourceType: string, enabled = true) => ({
	key,
	sourceType,
	enabled,
});

describe("product source type labels", () => {
	it("names each source type in plain words", () => {
		expect(getProductSourceTypeLabel("external_api")).toBe("Provider API");
		expect(getProductSourceTypeLabel("internal_catalog")).toBe(
			"BlendCalc data",
		);
		expect(getProductSourceTypeLabel("standards_api")).toBe(
			"Standard or dataset",
		);
		expect(getProductSourceTypeLabel("something_new")).toBe("Other source");
		expect(getProductSourceTypeLabel(null)).toBe("Source type not recorded");
	});
});

describe("product source use labels", () => {
	it("says lookups only for lookup providers", () => {
		expect(
			getProductSourceUseLabel(
				source("usda", "external_api"),
				datasetSourceKeys,
			),
		).toBe("Available for lookups");
		expect(
			getProductSourceUseLabel(
				source("foodrepo", "external_api", false),
				datasetSourceKeys,
			),
		).toBe("Not used for lookups");
	});

	it("names recall feeds, the label reader and reference policies", () => {
		expect(
			getProductSourceUseLabel(
				source("open-fda-food-enforcement", "external_api"),
				datasetSourceKeys,
			),
		).toBe("Checked for recalls");
		expect(
			getProductSourceUseLabel(
				source("usda-fsis-recalls", "external_api", false),
				datasetSourceKeys,
			),
		).toBe("Not checked for recalls");
		expect(
			getProductSourceUseLabel(
				source("nutrition-label-ocr", "internal_catalog"),
				datasetSourceKeys,
			),
		).toBe("Reads nutrition labels");
		expect(
			getProductSourceUseLabel(
				source("blendcalc-nutrition-policy", "internal_catalog"),
				datasetSourceKeys,
			),
		).toBe("Reference standard or policy");
	});

	it("names generic food datasets and other standards", () => {
		expect(
			getProductSourceUseLabel(
				source("uk-cofid", "standards_api"),
				datasetSourceKeys,
			),
		).toBe("Generic food dataset");
		expect(
			getProductSourceUseLabel(
				source("ucum-standard", "standards_api"),
				datasetSourceKeys,
			),
		).toBe("Reference standard or policy");
	});

	it("falls back to the source type for a source it does not know", () => {
		expect(
			getProductSourceUseLabel(
				source("new-provider", "external_api"),
				datasetSourceKeys,
			),
		).toBe("Provider API");
	});
});
