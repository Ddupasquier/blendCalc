import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readText = (filePath: string) => readFileSync(filePath, "utf8");
const packageConfiguration = JSON.parse(readText("package.json"));

describe("code quality tooling", () => {
	it("runs code and style linting through one blocking command", () => {
		expect(packageConfiguration.scripts.lint).toContain("eslint .");
		expect(packageConfiguration.scripts.lint).toContain("stylelint");
		expect(packageConfiguration.scripts.lint).not.toContain("npm run lint");
	});

	it("checks new files without concealing the full formatting audit", () => {
		expect(packageConfiguration.scripts["format:check"]).toContain(
			"check_new_file_formatting.mjs",
		);
		expect(packageConfiguration.scripts["format:check:all"]).toBe(
			"prettier --check .",
		);
	});

	it("keeps generated output outside maintained lint ownership", () => {
		const eslintConfiguration = readText("eslint.config.js");
		const gitIgnore = readText(".gitignore");
		const prettierIgnore = readText(".prettierignore");
		const stylelintConfiguration = readText("stylelint.config.js");

		expect(eslintConfiguration).toContain('".vercel/**"');
		expect(eslintConfiguration).toContain('"supabase/.temp/**"');
		expect(stylelintConfiguration).toContain('".vercel/**"');
		expect(stylelintConfiguration).toContain('"supabase/.temp/**"');
		for (const directory of [
			".svelte-kit",
			".svelte-kit-test",
			".svelte-kit-rehearsal",
		]) {
			expect(eslintConfiguration).toContain(`"${directory}/**"`);
			expect(stylelintConfiguration).toContain(`"${directory}/**"`);
			expect(prettierIgnore).toContain(`${directory}/`);
			expect(gitIgnore).toContain(`/${directory}\n`);
		}
	});

	it("enforces lint and new-file formatting in source verification", () => {
		const workflow = readText(".github/workflows/verify.yml");

		expect(workflow).toContain("run: npm run lint");
		expect(workflow).toContain("run: npm run format:check");
		expect(workflow).toContain("FORMAT_BASE_REF:");
	});

	it("fails fast on security and repository-policy regressions", () => {
		const workflow = readText(".github/workflows/verify.yml");

		expect(workflow).toContain("Security And Repository Policy Preflight");
		expect(workflow).toContain("tests/scripts/scriptHeaders.test.mjs");
		expect(workflow).toContain(
			"tests/config/developmentRulesStructure.test.ts",
		);
		expect(workflow.indexOf("preflight:")).toBeLessThan(
			workflow.indexOf("browser:"),
		);
		expect(workflow).toContain("- preflight");
	});
});
