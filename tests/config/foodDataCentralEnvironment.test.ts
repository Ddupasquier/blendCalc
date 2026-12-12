import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// git grep searches the tracked runtime and script sources present in the
// checkout in parallel and returns only the matching paths, instead of reading
// all of them in this process.
const trackedSourceFilesContaining = (text: string): string[] => {
	const search = spawnSync(
		"git",
		["grep", "--no-color", "-l", "-F", "-e", text, "--", "src", "scripts"],
		{ encoding: "utf8" },
	);
	// git grep exits 1 when nothing matches.
	if (search.status !== 0 && search.status !== 1)
		throw new Error(search.stderr || "git grep could not search the sources.");
	return search.stdout
		.split("\n")
		.filter((path) => /\.(?:ts|svelte|mjs)$/.test(path));
};

describe("FoodData Central environment configuration", () => {
	it("documents the server-owned key in each environment that uses USDA lookups", () => {
		for (const environmentExamplePath of [
			"config/environments/privileged-operations.example.env",
			"config/environments/vercel.example.env",
		]) {
			const environmentExample = readFileSync(environmentExamplePath, "utf8");
			expect(environmentExample, environmentExamplePath).toMatch(
				/^FDC_API_KEY=$/m,
			);
		}

		expect(readFileSync("supabase/functions/.env.example", "utf8")).toMatch(
			/^USDA_API_KEY=$/m,
		);
	});

	it("removes the retired browser-prefixed key from runtime and script readers", () => {
		const retiredKey = ["VITE", "FDC", "API", "KEY"].join("_");

		expect(trackedSourceFilesContaining(retiredKey)).toEqual([]);
		expect(trackedSourceFilesContaining("FDC_API_KEY")).not.toEqual([]);
	}, 15_000);
});
