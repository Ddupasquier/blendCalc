import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readSource = (path: string) => readFileSync(path, "utf8");

describe("Playwright browser-testing architecture", () => {
	it("keeps seeded MFA sign-ins with their factor-reset test owner", () => {
		const profile = readSource("tests/e2e/profileInteractions.spec.ts");
		const catalog = readSource(
			"tests/e2e/catalogSubmissionEnforcement.spec.ts",
		);
		for (const source of [profile, catalog]) {
			expect(source).toContain('test.describe.configure({ mode: "default" })');
			expect(source).toContain("deleteLocalQaAuthenticatorFactorsForEmail");
		}
		expect(profile).toContain(
			'registerQuickQaMfaTests(["Moderator", "Admin"])',
		);
		expect(profile).toContain("registerOrdinaryQuickQaTest()");
		expect(catalog).toContain('registerQuickQaMfaTests(["Developer"])');
		expect(catalog).toContain("registerManualQaMfaTest()");
		expect(existsSync("tests/e2e/quickQaMfaInteractions.spec.ts")).toBe(false);
	});

	it("keeps browser tests isolated from Vitest", () => {
		const viteConfig = readSource("vite.config.ts");
		expect(viteConfig).toMatch(/exclude:\s*\[\s*["']tests\/e2e\/\*\*["']\s*\]/);
		expect(viteConfig).toContain('name: "node"');
		expect(viteConfig).toContain('environment: "node"');
		expect(viteConfig).toContain('name: "dom"');
		expect(viteConfig).toContain('environment: "jsdom"');
		expect(viteConfig).toContain('name: "dom-svelte-runtime"');
		expect(viteConfig).not.toContain('pool: "vmThreads"');
	});

	it("runs authenticated desktop and mobile projects with isolated parallel workers", () => {
		const playwrightConfig = readSource("playwright.config.ts");
		const browserTestSupport = readSource("tests/e2e/support/browserTest.ts");
		const serverHooks = readSource("src/hooks.server.ts");
		const localQaAccounts = readSource("tests/e2e/support/localQaAccounts.ts");
		const localQaPersonas = readSource("scripts/lib/qa/local_qa_personas.mjs");
		for (const project of [
			"desktop-chromium",
			"desktop-firefox",
			"desktop-webkit",
			"mobile-chromium",
			"mobile-webkit",
		]) {
			expect(playwrightConfig).toContain(`name: "${project}"`);
		}
		expect(playwrightConfig).toContain('command: "npm run test:e2e:server"');
		expect(playwrightConfig).toContain('"http://localhost:5174"');
		expect(playwrightConfig).toContain("reuseExistingServer: !process.env.CI");
		expect(playwrightConfig).toContain('process.env.PLAYWRIGHT_WORKERS ?? "2"');
		expect(playwrightConfig).toContain("workers: localPlaywrightWorkerCount");
		expect(playwrightConfig).toContain("fullyParallel: true");
		expect(playwrightConfig).toContain("retries: process.env.CI ? 1 : 0");
		expect(playwrightConfig).toContain("PLAYWRIGHT_EXHAUSTIVE_MATRIX");
		expect(playwrightConfig).toContain("compatibilityTestPattern");
		expect(playwrightConfig).toContain("mobileTestPattern");
		expect(playwrightConfig).toContain("slowTestReporter.ts");
		expect(browserTestSupport).toContain('scope: "worker"');
		expect(browserTestSupport).toContain("workerInfo.parallelIndex");
		expect(browserTestSupport).toContain("playwrightRequest.newContext");
		expect(browserTestSupport).toContain(
			"isStoredBrowserSessionStillAuthenticated",
		);
		expect(browserTestSupport).toContain(
			"cookie.expires > minimumReusableExpirySeconds",
		);
		expect(browserTestSupport).toContain(
			'name: "blendcalc-local-qa-browser-partition"',
		);
		expect(browserTestSupport).toContain("context.addCookies");
		expect(browserTestSupport).toContain(
			'cookie.name === "blendcalc-local-qa-browser-partition"',
		);
		expect(
			browserTestSupport.match(/getLocalQaBrowserRateLimitPartition/g),
		).toHaveLength(3);
		expect(serverHooks).toContain("getLocalQaBrowserRateLimitClientAddress");
		expect(browserTestSupport).toContain(
			'"/api/user-food-lists/fridge?limit=1&offset=0&sort=recent&source=all&trust=any"',
		);
		expect(browserTestSupport).not.toContain("browser.newPage");
		expect(localQaAccounts).toContain("PLAYWRIGHT_QA_EMAILS");
		expect(localQaPersonas).toContain(
			"const browserWorkerPersonas = [1, 2, 3]",
		);
		expect(localQaPersonas).toContain(
			"email: `qa-browser-${workerNumber}@blendcalc.local`",
		);
		expect(existsSync("tests/e2e/authentication.setup.ts")).toBe(false);
	});

	it("exposes maintained local-database browser commands and documentation", () => {
		const packageSource = readSource("package.json");
		const testingStrategy = readSource("docs/development/testing.md");
		const browserTestingGuide = readSource(
			"docs/development/browser-testing.md",
		);
		const developmentRules = readSource(
			"docs/development/dev-rules/dev-rules.md",
		);

		for (const command of [
			'test:e2e"',
			'test:e2e:affected"',
			'test:e2e:headed"',
			'test:e2e:ui"',
			'test:e2e:update"',
		]) {
			expect(packageSource).toContain(command);
		}
		expect(browserTestingGuide).toContain(
			"npm run test:e2e -- --project=desktop-chromium --project=mobile-chromium",
		);
		expect(browserTestingGuide).toContain(
			"npm run test:e2e -- --grep @compatibility",
		);
		expect(browserTestingGuide).toContain(
			"PLAYWRIGHT_EXHAUSTIVE_MATRIX=true npm run test:e2e",
		);
		expect(packageSource).toContain("npm run db:test -- start");
		expect(packageSource).toContain("npm run free:test-port");
		expect(packageSource).toContain("--port 5174 --strictPort");
		expect(testingStrategy).toContain("## Ownership");
		expect(testingStrategy).toContain("## Parallelism");
		expect(testingStrategy).toContain("Migrating every test into Playwright");
		expect(browserTestingGuide).toContain("## QA Evidence");
		expect(developmentRules).toContain("[Testing Strategy](../testing.md)");
	});

	it("owns rendered accessibility and responsive behavior in browser tests", () => {
		const accessibilitySuite = readSource("tests/e2e/accessibility.spec.ts");
		const responsiveSuite = readSource("tests/e2e/responsiveLayouts.spec.ts");
		const applicationVisualSuite = readSource(
			"tests/e2e/applicationVisualRegression.spec.ts",
		);
		expect(accessibilitySuite).toContain("@axe-core/playwright");
		expect(accessibilitySuite).toContain('disableRules(["color-contrast"])');
		expect(responsiveSuite).toContain("document.documentElement.scrollWidth");
		expect(responsiveSuite).toContain('reducedMotion: "reduce"');
		expect(applicationVisualSuite).toContain('route: "/mix"');
		expect(applicationVisualSuite).toContain('route: "/saved"');
		expect(applicationVisualSuite).not.toContain('route: "/profile"');
	});

	it("keeps generated test and build artifacts out of source control", () => {
		const localQaAccounts = readSource("tests/e2e/support/localQaAccounts.ts");
		const gitignore = readSource(".gitignore");
		expect(localQaAccounts).toContain(
			"test-results/authenticated-browser-state/",
		);
		expect(gitignore).toContain("/playwright-report/");
		expect(gitignore).toContain("/test-results/");
		expect(gitignore).toContain("/blob-report/");
		expect(gitignore).toContain("/coverage/");
		expect(gitignore).toContain("/dist/");
		expect(gitignore).toContain("*.tsbuildinfo");
	});

	it("retains only scoped nutrition and public privacy images after successful desktop review runs", () => {
		const workflow = readSource(".github/workflows/verify.yml");
		const reviewUpload = workflow
			.split("name: Upload nutrition-switch review images")[1]
			?.split("- name: Upload failure evidence")[0];
		expect(reviewUpload).toContain(
			"if: success() && matrix.project == 'desktop-chromium'",
		);
		const retainedPaths = (
			reviewUpload?.split("path: |")[1]?.split("if-no-files-found:")[0] ?? ""
		)
			.trim()
			.split(/\r?\n/)
			.map((path) => path.trim())
			.filter(Boolean);
		expect(retainedPaths).toEqual([
			"test-results/playwright/**/nutrition-viewing-switch-*.png",
			"test-results/playwright/**/privacy-controls-desktop-light.png",
			"test-results/playwright/**/privacy-controls-compact-light.png",
			"test-results/playwright/**/privacy-controls-compact-dark-enlarged.png",
		]);
		expect(reviewUpload).toContain("retention-days: 7");
		expect(reviewUpload).not.toContain("playwright-report/");
		expect(reviewUpload).not.toContain("authenticated-browser-state");
	});

	it("prevents inherited terminal color settings from conflicting with Playwright", () => {
		const playwrightConfig = readSource("playwright.config.ts");
		expect(playwrightConfig).toContain("delete process.env.NO_COLOR");
	});

	it("runs remote browser projects and database verification in isolated jobs", () => {
		const verificationWorkflow = readSource(".github/workflows/verify.yml");
		const nightlyWorkflow = readSource(
			".github/workflows/nightly-browser-matrix.yml",
		);
		const databaseWorkflow = readSource(
			".github/workflows/database-verification.yml",
		);
		const hostedAuthWorkflow = readSource(
			".github/workflows/hosted-auth-verification.yml",
		);
		const dependencyAuditWorkflow = readSource(
			".github/workflows/dependency-audit.yml",
		);
		const viteConfig = readSource("vite.config.ts");

		expect(verificationWorkflow).toContain("matrix:");
		for (const project of ["desktop-chromium", "desktop-webkit"]) {
			expect(verificationWorkflow).toContain(`project: ${project}`);
		}
		for (const project of [
			"desktop-chromium",
			"desktop-firefox",
			"desktop-webkit",
			"mobile-chromium",
			"mobile-webkit",
		]) {
			expect(nightlyWorkflow).toContain(`project: ${project}`);
		}
		expect(verificationWorkflow).toContain(
			"node scripts/operations/quality/audit_dependencies.mjs",
		);
		expect(verificationWorkflow).toContain(
			"PUBLIC_SUPABASE_URL: http://127.0.0.1:54321",
		);
		expect(verificationWorkflow).toContain(
			"PUBLIC_SUPABASE_PUBLISHABLE_KEY: sb_publishable_ci_compile_only",
		);
		expect(verificationWorkflow).toContain("npm run check");
		expect(verificationWorkflow).not.toContain("run: npm test");
		expect(verificationWorkflow).toContain("npm run test:affected");
		expect(verificationWorkflow).toContain("npm run build");
		expect(verificationWorkflow).toContain("name: Choose Verification Scope");
		expect(verificationWorkflow).toContain(
			"name: Security And Repository Policy Preflight",
		);
		expect(verificationWorkflow).toContain(
			"Audit dependencies before expensive browser work",
		);
		expect(verificationWorkflow).toContain("workflow_dispatch:");
		expect(verificationWorkflow).toContain("Verify (full)");
		expect(verificationWorkflow).toContain(
			"Reusing the successful full verification for identical candidate",
		);
		expect(verificationWorkflow).toContain("name: Browser Matrix");
		expect(verificationWorkflow).toContain("name: Affected Browser Flows");
		const affectedBrowserJob = verificationWorkflow
			.split("  browser-affected:")[1]
			?.split("  browser-gate:")[0];
		expect(affectedBrowserJob).toContain("PLAYWRIGHT_WORKERS: 1");
		expect(verificationWorkflow).not.toContain("needs: source");
		expect(verificationWorkflow).toContain("--grep=@smoke");
		expect(verificationWorkflow).not.toContain('shard: "2/2"');
		expect(verificationWorkflow).toContain('npm run test:e2e -- "${args[@]}"');
		expect(nightlyWorkflow).toContain(
			"npm run test:e2e -- --project=${{ matrix.project }}",
		);
		expect(verificationWorkflow).not.toContain("run: npx playwright test");
		expect(nightlyWorkflow).not.toContain("run: npx playwright test");
		for (const workflow of [verificationWorkflow, nightlyWorkflow]) {
			expect(workflow).not.toContain("run: npm run test:e2e:prepare");
		}
		expect(verificationWorkflow).toContain(
			"if: needs.verification-plan.outputs.mode == 'full'",
		);
		expect(verificationWorkflow).toContain(
			"if: needs.verification-plan.outputs.mode == 'feature'",
		);
		expect(verificationWorkflow).toContain('REF_NAME" == "mock-staging"');
		expect(verificationWorkflow).toContain("same_tree origin/mock-staging");
		expect(verificationWorkflow).toContain("same_tree origin/staging");
		expect(verificationWorkflow).toContain(
			"No identical fully verified candidate; running the full staging checks.",
		);
		expect(verificationWorkflow).toContain(
			"PLAYWRIGHT_ENFORCE_DURATION_BUDGETS: true",
		);
		expect(nightlyWorkflow).toContain("PLAYWRIGHT_EXHAUSTIVE_MATRIX: true");
		expect(nightlyWorkflow).toContain('cron: "0 10 * * 1"');
		for (const workflow of [
			verificationWorkflow,
			nightlyWorkflow,
			databaseWorkflow,
			hostedAuthWorkflow,
			dependencyAuditWorkflow,
		]) {
			expect(workflow).not.toMatch(/actions\/(?:checkout|setup-node)@v[1-4]\b/);
		}
		expect(databaseWorkflow).toContain("npm run db:test -- verify");
		expect(databaseWorkflow).toContain("name: Database Verification");
		expect(databaseWorkflow).toContain(
			"verifyMatchingGitTrees(process.cwd(), process.argv[1]);' origin/mock-staging",
		);
		expect(databaseWorkflow).toContain(
			"verifyMatchingGitTrees(process.cwd(), process.argv[1]);' origin/staging",
		);
		expect(databaseWorkflow).not.toMatch(/pull_request:\s*\n\s+paths:/);
		expect(hostedAuthWorkflow).toContain("name: Hosted Auth Health");
		expect(hostedAuthWorkflow).toContain("name: Detect Authentication Changes");
		expect(hostedAuthWorkflow).toContain("npm run check:auth");
		expect(hostedAuthWorkflow).toContain('cron: "30 10 * * *"');
		expect(hostedAuthWorkflow).toContain("src/lib/server/auth");
		expect(hostedAuthWorkflow).toContain(
			"verifyMatchingGitTrees(process.cwd(), process.argv[1]);' origin/staging",
		);
		expect(hostedAuthWorkflow).toContain(
			"verifyMatchingGitTrees(process.cwd(), process.argv[1]);' origin/mock-staging",
		);
		expect(hostedAuthWorkflow).toContain("vars.BLENDCALC_HOSTED_SUPABASE_URL");
		expect(hostedAuthWorkflow).not.toContain("secrets.");
		expect(dependencyAuditWorkflow).toContain('cron: "15 10 * * *"');
		expect(dependencyAuditWorkflow).toContain(
			"node scripts/operations/quality/audit_dependencies.mjs",
		);
		expect(viteConfig).toContain("maxWorkers: 4");
	});

	it("exposes one deterministic client-readiness signal before browser interaction", () => {
		const rootLayout = readSource("src/routes/+layout.svelte");
		expect(rootLayout).toContain('dataset.appReady = "true"');
		expect(rootLayout).toContain(
			"delete document.documentElement.dataset.appReady",
		);
	});

	it("keeps single-sample wall-clock measurements out of blocking browser assertions", () => {
		const browserTestSource = readdirSync("tests/e2e", {
			recursive: true,
			withFileTypes: true,
		})
			.filter((entry) => entry.isFile() && entry.name.endsWith(".spec.ts"))
			.map((entry) => readSource(`${entry.parentPath}/${entry.name}`))
			.join("\n");

		expect(browserTestSource).not.toMatch(/expect\(\s*Date\.now\(\)\s*-/u);
		expect(browserTestSource).not.toMatch(
			/expect\([^)]*Milliseconds\)\.toBeLessThan(?:OrEqual)?\(/u,
		);
	});

	it("does not duplicate migrated browser interactions in jsdom component tests", () => {
		for (const migratedTestPath of [
			"tests/lib/components/common/CollapsibleSection.test.ts",
			"tests/lib/components/common/SegmentedControl.test.ts",
			"tests/lib/components/mix/NutrientPicker.test.ts",
			"tests/lib/components/mix/SelectedIngredientsPanel.test.ts",
		]) {
			expect(existsSync(migratedTestPath), migratedTestPath).toBe(false);
		}
	});
});
