import { existsSync } from "node:fs";
import { glob, readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const readSources = async (paths: string[]) => {
	const sources = new Array<string>(paths.length);
	let nextIndex = 0;
	await Promise.all(
		Array.from({ length: Math.min(8, paths.length) }, async () => {
			while (nextIndex < paths.length) {
				const index = nextIndex++;
				sources[index] = await readFile(paths[index], "utf8");
			}
		}),
	);
	return sources;
};

describe("progressive list architecture", () => {
	it("keeps numbered pagination out of the user-facing application", async () => {
		const sourceFiles: string[] = [];
		for await (const path of glob("src/**/*.svelte")) sourceFiles.push(path);
		const sources = await readSources(sourceFiles);
		const numberedPaginationConsumers = sourceFiles.filter((_, index) => {
			const source = sources[index];
			return (
				source.includes("components/common/lists/Pagination") ||
				source.includes("<Pagination")
			);
		});

		expect(numberedPaginationConsumers).toEqual([]);
		expect(existsSync("src/lib/components/common/lists/Pagination")).toBe(
			false,
		);
	});

	it("uses the shared explicit controls in both Mix ingredient lists", async () => {
		const componentPaths = [
			"src/lib/components/mix/ingredients/IngredientChooser/IngredientChooser.svelte",
			"src/lib/components/mix/ingredients/SelectedIngredientsPanel/SelectedIngredientsPanel.svelte",
		];

		for (const source of await readSources(componentPaths)) {
			expect(source).toContain("<PaginatedListControls");
			expect(source).not.toMatch(/currentPage|onPageChange|pageSize=/);
		}
	});

	it("lets Mix page scrolling continue past nested-list boundaries", async () => {
		const paths = [
			"src/lib/components/mix/ingredients/IngredientChooser/IngredientChooser.scss",
			"src/lib/components/mix/ingredients/SelectedIngredientsPanel/SelectedIngredientsPanel.scss",
		];
		const stylesheets = await readSources(paths);
		for (const [index, path] of paths.entries()) {
			const styles = stylesheets[index];
			expect(styles, path).toContain("overscroll-behavior-y: auto");
			expect(styles, path).not.toMatch(/overscroll-behavior(?:-y)?:\s*contain/);
		}
	});
});
