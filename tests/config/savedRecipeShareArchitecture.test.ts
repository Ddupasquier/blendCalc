import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

const normalizeFontStack = (value: string) =>
	value
		.replace(/\s+/g, " ")
		.replace(/\s*,\s*/g, ", ")
		.trim();

const readScssFontToken = (variables: string, token: string) => {
	const match = variables.match(new RegExp(`\\$${token}:\\s*([^;]+);`));
	if (!match) throw new Error(`Missing SCSS token $${token}`);
	return normalizeFontStack(match[1]);
};

const readLayoutFontStack = (layout: string, role: string) => {
	const match = layout.match(new RegExp(`${role}:\\s*'([^']+)'`));
	if (!match) throw new Error(`Missing Story image font role ${role}`);
	return normalizeFontStack(match[1]);
};

describe("saved recipe sharing architecture", () => {
	it("draws the Story image with the shared typography tokens", () => {
		const variables = read("src/styles/_variables.scss");
		const layout = read("src/lib/utils/recipes/recipeStoryImageLayout.ts");

		expect(readLayoutFontStack(layout, "display")).toBe(
			readScssFontToken(variables, "app-font-family-display"),
		);
		expect(readLayoutFontStack(layout, "interface")).toBe(
			readScssFontToken(variables, "app-font-family-interface"),
		);
		expect(readLayoutFontStack(layout, "data")).toBe(
			readScssFontToken(variables, "app-font-family-data"),
		);
	});

	it("keeps layout pure and browser drawing in the client module", () => {
		const layout = read("src/lib/utils/recipes/recipeStoryImageLayout.ts");
		const client = read("src/lib/utils/recipes/recipeStoryImage.client.ts");
		const exportText = read("src/lib/utils/recipes/recipeExport.ts");

		for (const browserGlobal of [
			"document.",
			"window.",
			"navigator.",
			"getContext(",
			"createElement(",
		])
			expect(layout).not.toContain(browserGlobal);
		expect(client).toContain("layoutSavedRecipeStoryImage(");
		expect(client).toContain("getSavedRecipeShareSnapshot(");
		expect(exportText).toContain("APP_PRODUCTION_ORIGIN");
		expect(exportText).not.toMatch(/https:\/\/[a-z.]*blendcalc/);
	});

	it("composes sharing from the shared sheet, action and button primitives", () => {
		const action = read(
			"src/lib/components/saved/SavedRecipeExportAction/SavedRecipeExportAction.svelte",
		);
		const sheet = read(
			"src/lib/components/saved/SavedRecipeShareSheet/SavedRecipeShareSheet.svelte",
		);
		const panel = read(
			"src/lib/components/saved/SavedRecipeStoryImagePanel/SavedRecipeStoryImagePanel.svelte",
		);

		expect(action).toContain("<SavedRecipeShareSheet");
		expect(action).toContain("<RoundedActionButton");
		expect(action).not.toContain("navigator.");
		expect(sheet).toContain("<BottomSheet");
		expect(sheet).toContain("<BottomSheetAction");
		expect(sheet).toContain("<SavedRecipeStoryImagePanel");
		expect(sheet).toContain("deliverRecipeText(");
		expect(panel).toContain("<RoundedActionButton");
		expect(panel).toContain("<StatusMessage");
		expect(panel).toContain("URL.revokeObjectURL(");
		for (const source of [action, sheet, panel]) {
			expect(source).not.toContain("<button");
			expect(source).not.toContain("box-shadow");
		}
	});

	it("selects the sharing browser spec for Saved and recipe utility changes", () => {
		const selector = read("scripts/operations/quality/run_affected_tests.mjs");
		const savedMapping = selector.slice(
			selector.indexOf('owners: ["/saved/"'),
			selector.indexOf(
				"]",
				selector.indexOf("specs", selector.indexOf('owners: ["/saved/"')),
			),
		);
		expect(savedMapping).toContain("src/lib/utils/recipes");
		expect(savedMapping).toContain("tests/e2e/savedRecipeExport.spec.ts");
	});
});
