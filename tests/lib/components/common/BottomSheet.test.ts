import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const componentPath = resolve(
	process.cwd(),
	"src/lib/components/common/sheets/BottomSheet/BottomSheet.svelte",
);
const componentStylesPath = resolve(
	process.cwd(),
	"src/lib/components/common/sheets/BottomSheet/BottomSheet.scss",
);
const manualEntrySheetPath = resolve(
	process.cwd(),
	"src/lib/components/ingredients/sheets/ManualEntrySheet/ManualEntrySheet.svelte",
);
const manualEntryOutcomeControllerPath = resolve(
	process.cwd(),
	"src/lib/components/ingredients/manual-entry/CustomIngredientForm/manualEntryOutcomeController.svelte.ts",
);

describe("BottomSheet shared chrome", () => {
	it("keeps the drag handle horizontally centered", () => {
		const source = readFileSync(componentStylesPath, "utf8");
		const handleRule = source.match(
			/\.bottom-sheet__handle\s*{(?<body>[^}]*)}/s,
		);

		expect(handleRule?.groups?.body).toContain("justify-self: center;");
		expect(handleRule?.groups?.body).toContain("place-items: center;");
	});

	it("starts focus on a visible title and keeps the handle out of the focus order", () => {
		const source = readFileSync(componentPath, "utf8");
		const styles = readFileSync(componentStylesPath, "utf8");
		const sheetRule = styles.match(/\.bottom-sheet\s*{(?<body>[\s\S]*?)\n\t}/);
		const titleFocusRule = styles.match(
			/\.bottom-sheet__header h2\s*{[\s\S]*?&:focus-visible\s*{(?<body>[^}]*)}/,
		);

		expect(source).toMatch(
			/class="bottom-sheet__handle"[\s\S]*?tabindex="-1"[\s\S]*?aria-hidden="true"/,
		);
		expect(source).toMatch(
			/<h2[^>]*tabindex="-1"[^>]*data-dialog-initial-focus/,
		);
		expect(sheetRule?.groups?.body).toContain("overflow: visible;");
		expect(titleFocusRule?.groups?.body).toContain(
			"outline-offset: $app-focus-outline-offset;",
		);
	});

	it("gives the handle a 44px pointer target without growing the chrome", () => {
		const styles = readFileSync(componentStylesPath, "utf8");

		expect(styles).toContain("$bottom-sheet-handle-target-size: 2.75rem;");
		expect(styles).toContain("$bottom-sheet-handle-row-height: 1.5rem;");
		expect(styles.replace(/\s+/g, " ")).toContain(
			"margin-block: calc( (#{$bottom-sheet-handle-row-height} - #{$bottom-sheet-handle-target-size}) / 2 );",
		);
	});

	it("reserves scroll clearance for focused content without changing alignment", () => {
		const source = readFileSync(componentStylesPath, "utf8");
		const contentRule = source.match(
			/\.bottom-sheet__content\s*{(?<body>[\s\S]*?)\n}/,
		);

		expect(source).toContain("$bottom-sheet-focus-clearance: $app-gap-2xs;");
		expect(contentRule?.groups?.body).toContain(
			"margin-inline: calc(0rem - #{$bottom-sheet-focus-clearance});",
		);
		expect(contentRule?.groups?.body).toContain(
			"padding-inline: $bottom-sheet-focus-clearance;",
		);
		expect(contentRule?.groups?.body).toContain(
			"scroll-padding: $bottom-sheet-focus-clearance;",
		);
	});

	it("does not duplicate close behavior with a back control", () => {
		const source = readFileSync(componentPath, "utf8");
		const manualEntrySource = readFileSync(manualEntrySheetPath, "utf8");

		expect(source).toContain('label="Close sheet"');
		expect(source).not.toContain("BackButton");
		expect(source).not.toContain("showBack");
		expect(source).not.toContain("backLabel");
		expect(manualEntrySource).not.toContain("showBack");
	});

	it("hides manual entry while forwarding successful creation to the routed owner", () => {
		const manualEntrySource = readFileSync(manualEntrySheetPath, "utf8");
		const manualEntryOutcomeSource = readFileSync(
			manualEntryOutcomeControllerPath,
			"utf8",
		);
		const completionHandler = manualEntrySource.match(
			/const handleCreate[\s\S]*?\n\t};/,
		)?.[0];
		const useIngredient = manualEntryOutcomeSource.match(
			/const useIngredient[\s\S]*?\n\t};/,
		)?.[0];

		expect(completionHandler).toContain("closingAfterSuccessfulCreate = true;");
		expect(completionHandler).toContain("clearManualEntryDraft();");
		expect(completionHandler).toContain("await onCreate(food, context);");
		expect(
			completionHandler?.indexOf("closingAfterSuccessfulCreate = true;"),
		).toBeLessThan(
			completionHandler?.indexOf("await onCreate(food, context);") ?? -1,
		);
		expect(completionHandler).not.toContain("onClose()");
		expect(useIngredient).not.toContain("onClose?.()");
	});
});
