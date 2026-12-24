/**
 * Purpose: Select affected unit/browser checks and conditional local database
 * verification from files changed
 * against staging plus current working-tree edits. Unit selection always adds the
 * whole tests/config guard project, whose tests read files instead of importing
 * them. Browser selection maps application ownership to its routed Chromium specs
 * and checks all Chromium flows when shared browser infrastructure changes.
 * Run: `npm run test:affected`, `npm run test:e2e:affected`, or
 * `node scripts/operations/quality/run_affected_tests.mjs browser --prepare`. CI may
 * preinstall the selected engines with the `browser --install-browsers` mode.
 * Use `database` to verify pgTAP only for database-owned changes. Add `--plan-only`
 * to write the ignored selection report without installing browsers,
 * preparing databases, or running tests. Writes an ignored selection report; maintained
 * database/browser wrappers own fixture changes and cleanup.
 */

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const repositoryRoot = fileURLToPath(new URL("../../..", import.meta.url));
const reportPath = fileURLToPath(
	new URL(
		"../../../test-results/affected-test-selection.json",
		import.meta.url,
	),
);
const mode = process.argv[2] ?? "all";
const shouldPrepareBrowserEnvironment = process.argv.includes("--prepare");
const shouldInstallBrowserDependencies =
	process.argv.includes("--install-browsers");
const shouldOnlyPlan = process.argv.includes("--plan-only");

const runCommand = (command, args, { capture = false } = {}) => {
	const result = spawnSync(command, args, {
		cwd: repositoryRoot,
		encoding: "utf8",
		stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
	});
	if (result.status !== 0) {
		if (capture) {
			process.stderr.write(result.stdout ?? "");
			process.stderr.write(result.stderr ?? "");
		}
		process.exit(result.status ?? 1);
	}
	return result.stdout ?? "";
};

const readLines = (command, args) =>
	runCommand(command, args, { capture: true })
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean);

const runCommandWithInheritedOutput = (command, args) =>
	spawnSync(command, args, {
		cwd: repositoryRoot,
		stdio: "inherit",
	}).status ?? 1;

const getComparisonBase = () => {
	if (process.env.TEST_BASE_REF) return process.env.TEST_BASE_REF;
	const remoteStagingExists = spawnSync(
		"git",
		["rev-parse", "--verify", "origin/staging"],
		{ cwd: repositoryRoot, stdio: "ignore" },
	).status;
	return remoteStagingExists === 0 ? "origin/staging" : "staging";
};

const getChangedFiles = () => {
	const comparisonBase = getComparisonBase();
	const mergeBase = readLines("git", ["merge-base", comparisonBase, "HEAD"])[0];
	const changedFiles = new Set([
		...readLines("git", [
			"diff",
			"--name-only",
			"--diff-filter=ACDMR",
			"--no-renames",
			`${mergeBase}...HEAD`,
		]),
		...readLines("git", [
			"diff",
			"HEAD",
			"--name-only",
			"--diff-filter=ACDMR",
			"--no-renames",
		]),
		...readLines("git", ["ls-files", "--others", "--exclude-standard"]),
	]);
	return [...changedFiles].sort();
};

const browserDomainMappings = [
	{
		owners: ["/mix/", "src/routes/mix", "src/lib/utils/mix"],
		specs: [
			"tests/e2e/mixInteractions.spec.ts",
			"tests/e2e/applicationVisualRegression.spec.ts",
		],
	},
	{
		owners: [
			"/ingredients/",
			"src/routes/ingredients",
			"src/lib/utils/ingredients",
			"src/lib/utils/barcode",
			"src/lib/server/products",
		],
		specs: [
			"tests/e2e/ingredientsInteractions.spec.ts",
			"tests/e2e/ingredientOverlays.spec.ts",
			"tests/e2e/manualEntryInteractions.spec.ts",
			"tests/e2e/barcodeProviderExperience.spec.ts",
		],
	},
	{
		owners: ["/profile/", "src/routes/profile", "src/lib/utils/profile"],
		specs: [
			"tests/e2e/profileInteractions.spec.ts",
			"tests/e2e/accountDataDeletion.spec.ts",
		],
	},
	{
		owners: ["/saved/", "src/routes/saved", "src/lib/utils/recipes"],
		specs: [
			"tests/e2e/savedRecipeInteractions.spec.ts",
			"tests/e2e/savedRecipeExport.spec.ts",
		],
	},
	{
		owners: ["/auth/", "src/routes/auth", "src/lib/server/auth"],
		specs: [
			"tests/e2e/authenticationInteractions.spec.ts",
			"tests/e2e/authenticatedNavigation.spec.ts",
		],
	},
];
const globalBrowserOwners = [
	"playwright.config.ts",
	"tests/e2e/support/",
	"src/routes/+layout",
	"src/lib/components/common/",
	"src/styles/",
	"vite.config.ts",
];
const globalUnitOwners = [
	"package.json",
	"vite.config.ts",
	"tests/test-setup.ts",
	"tests/test-reference-catalog-setup.ts",
	"scripts/operations/quality/run_affected_tests.mjs",
];

// The documentation suite runs these specs through `npm run docs -- test` with its own
// Playwright configuration; the application configuration ignores them.
const documentationSpecDirectory = "tests/e2e/documentation/";

const getBrowserSelection = (changedFiles) => {
	const directlyChangedSpecs = changedFiles.filter(
		(file) =>
			file.startsWith("tests/e2e/") &&
			!file.startsWith(documentationSpecDirectory) &&
			file.endsWith(".spec.ts") &&
			existsSync(resolve(repositoryRoot, file)),
	);
	const runBoundedMatrix = changedFiles.some((file) =>
		globalBrowserOwners.some((owner) => file.includes(owner)),
	);
	if (runBoundedMatrix) {
		return {
			projects: ["desktop-chromium"],
			allSpecs: true,
			reason: "shared browser ownership changed",
			specs: [],
		};
	}

	const specs = new Set(directlyChangedSpecs);
	for (const mapping of browserDomainMappings) {
		if (
			changedFiles.some((file) =>
				mapping.owners.some((owner) => file.includes(owner)),
			)
		) {
			for (const spec of mapping.specs) specs.add(spec);
		}
	}
	return {
		projects: ["desktop-chromium"],
		allSpecs: false,
		reason:
			specs.size > 0 ? "domain owners changed" : "no browser owner changed",
		specs: [...specs].sort(),
	};
};

const runAffectedUnitTests = (changedFiles) => {
	if (changedFiles.length === 0) {
		console.log("No changed files; affected Vitest selection is empty.");
		return;
	}
	if (
		changedFiles.some((file) =>
			globalUnitOwners.some((owner) => file.includes(owner)),
		)
	) {
		console.log(
			"Shared unit-test ownership changed; running every Vitest project.",
		);
		runCommand("npm", ["run", "test"]);
		return;
	}
	// Import tracing cannot see the source, style and documentation files the
	// tests/config guards read, so related selection skips that project and the
	// whole guard group runs after it.
	runCommand("npx", [
		"vitest",
		"related",
		"--run",
		"--passWithNoTests",
		"--reporter=dot",
		"--project=!config",
		...changedFiles,
	]);
	console.log("Running every architecture guard in tests/config.");
	runCommand("npx", ["vitest", "run", "--project=config", "--reporter=dot"]);
};

const runAffectedBrowserTests = (selection) => {
	if (!selection.allSpecs && selection.specs.length === 0) {
		console.log("No browser-owned files changed; Playwright is not required.");
		return;
	}
	if (shouldInstallBrowserDependencies) {
		const engines = [
			...new Set(
				selection.projects.map((project) => project.split("-").at(-1)),
			),
		];
		runCommand("npx", ["playwright", "install", "--with-deps", ...engines]);
		return;
	}
	const projectArguments = selection.projects.flatMap((project) => [
		`--project=${project}`,
	]);
	if (shouldPrepareBrowserEnvironment) {
		const browserTestStatus = runCommandWithInheritedOutput("node", [
			"scripts/operations/quality/run_browser_verification.mjs",
			...selection.specs,
			...projectArguments,
		]);
		if (browserTestStatus !== 0) process.exit(browserTestStatus);
		return;
	}
	let browserTestStatus;
	browserTestStatus = runCommandWithInheritedOutput("npx", [
		"playwright",
		"test",
		...selection.specs,
		...projectArguments,
	]);
	if (browserTestStatus !== 0) process.exit(browserTestStatus);
};

if (!new Set(["all", "browser", "unit", "database"]).has(mode)) {
	throw new Error(`Unknown affected-test mode ${JSON.stringify(mode)}.`);
}

const changedFiles = getChangedFiles();
const browserSelection = getBrowserSelection(changedFiles);
const databaseRequired = changedFiles.some((file) =>
	[
		"supabase/",
		"scripts/operations/database/manage_test_database.mjs",
		"scripts/lib/qa/local_qa_personas.mjs",
		"src/lib/types/database.types.ts",
		".github/workflows/database-verification.yml",
	].some((owner) => file.startsWith(owner)),
);
await mkdir(fileURLToPath(new URL("../../../test-results/", import.meta.url)), {
	recursive: true,
});
await writeFile(
	reportPath,
	`${JSON.stringify({ browserSelection, databaseRequired, changedFiles, generatedAt: new Date().toISOString() }, null, 2)}\n`,
);
console.log(
	`Affected-test selection: ${changedFiles.length} changed file${changedFiles.length === 1 ? "" : "s"}; ${browserSelection.reason}.`,
);

if (!shouldOnlyPlan && (mode === "all" || mode === "unit")) {
	runAffectedUnitTests(changedFiles);
}
if (!shouldOnlyPlan && (mode === "all" || mode === "browser")) {
	runAffectedBrowserTests(browserSelection);
}

if (!shouldOnlyPlan && mode === "database") {
	if (databaseRequired) runCommand("npm", ["run", "db:test", "--", "verify"]);
	else console.log("No database-owned files changed; pgTAP is not required.");
}
