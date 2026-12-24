import { execFileSync, spawnSync } from "node:child_process";
import {
	copyFileSync,
	mkdtempSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { load } from "js-yaml";
import { afterEach, describe, expect, it } from "vitest";

const workflow = load(readFileSync(".github/workflows/verify.yml", "utf8"));
const planningShell = workflow.jobs["verification-plan"].steps.find(
	(step) => step.id === "plan",
).run;
const gateShell = workflow.jobs["browser-gate"].steps[0].run;
const selectorPath = "scripts/operations/quality/run_affected_tests.mjs";
const temporaryRepositories = [];

const git = (root, ...args) =>
	execFileSync("git", args, {
		cwd: root,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
	}).trim();

const createFixture = (changedPaths) => {
	const root = mkdtempSync(join(tmpdir(), "blendcalc-browser-routing-"));
	temporaryRepositories.push(root);
	mkdirSync(dirname(join(root, selectorPath)), { recursive: true });
	copyFileSync(resolve(selectorPath), join(root, selectorPath));
	for (const helper of [
		"verification_scope.mjs",
		"release_verification_receipt.mjs",
	]) {
		const path = `scripts/lib/quality/${helper}`;
		mkdirSync(dirname(join(root, path)), { recursive: true });
		copyFileSync(resolve(path), join(root, path));
	}
	const commandGuards = join(root, "command-guards");
	mkdirSync(commandGuards);
	for (const command of ["npm", "npx"]) {
		writeFileSync(join(commandGuards, command), "#!/bin/sh\nexit 97\n", {
			mode: 0o755,
		});
	}
	writeFileSync(join(root, ".gitignore"), "plan-output\ntest-results/\n");
	git(root, "init", "--quiet", "--initial-branch=staging");
	git(root, "config", "user.name", "Browser Routing Fixture");
	git(root, "config", "user.email", "routing@blendcalc.local");
	git(root, "config", "commit.gpgsign", "false");
	git(root, "config", "core.hooksPath", "/dev/null");
	git(root, "add", ".");
	git(root, "commit", "--quiet", "-m", "fixture baseline");
	git(root, "remote", "add", "origin", root);
	git(root, "switch", "--quiet", "-c", "fixture-change");
	for (const path of changedPaths) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), "fixture change\n");
	}
	return {
		root,
		env: {
			PATH: `${commandGuards}:${process.env.PATH}`,
			BEFORE_SHA: "",
			EVENT_NAME: "pull_request",
			PR_BASE_SHA: git(root, "rev-parse", "staging"),
			PR_HEAD_SHA: "",
			REF_NAME: "fixture-change",
			REQUESTED_SCOPE: "",
			GITHUB_OUTPUT: join(root, "plan-output"),
		},
	};
};

const readOutput = (fixture) =>
	Object.fromEntries(
		readFileSync(fixture.env.GITHUB_OUTPUT, "utf8")
			.trim()
			.split("\n")
			.map((line) => line.split("=")),
	);

const createSquashedFixture = () => {
	const fixture = createFixture([]);
	writeFileSync(
		join(fixture.root, "command-guards/gh"),
		`#!${process.execPath}
if (process.argv[2] !== "api") process.exit(8);
if (process.env.FIXTURE_DISCOVERY_ERROR === "true") process.exit(7);
const endpoint = new URL(process.argv[3], "https://fixture.invalid/");
const repository = process.env.GITHUB_REPOSITORY;
const verified = process.env.FIXTURE_VERIFIED_SHA;
if (endpoint.pathname.endsWith("/actions/workflows/verify.yml/runs")) {
    if (endpoint.searchParams.get("per_page") !== "20" || endpoint.searchParams.get("event") !== "workflow_dispatch") process.exit(8);
    const passed = endpoint.searchParams.get("head_sha") === verified && process.env.FIXTURE_FULL_PASSED === "true";
    console.log(JSON.stringify({workflow_runs: passed ? [{id: 1, head_sha: verified, repository: {full_name: repository}, event: "workflow_dispatch", display_title: "Verify (full)", status: "completed", conclusion: "success"}] : []}));
} else if (endpoint.pathname.endsWith("/check-runs")) {
    if (endpoint.pathname.split("/").at(-2)?.length !== 40 ||
        endpoint.searchParams.get("check_name") !== "Browser Matrix" ||
        endpoint.searchParams.get("filter") !== "all" ||
        endpoint.searchParams.get("per_page") !== "20") process.exit(8);
    console.log(JSON.stringify({check_runs: [], total_count: 0}));
} else if (endpoint.pathname.endsWith("/pulls")) {
    if (endpoint.searchParams.get("per_page") !== "10") process.exit(8);
    const commit = endpoint.pathname.split("/").at(-2);
    const advertised = commit === process.env.FIXTURE_PROMOTION_SHA && process.env.FIXTURE_ADVERTISE === "true";
    console.log(JSON.stringify(advertised ? [{merged_at: "2026-11-03T08:00:00Z", merge_commit_sha: commit, base: {repo: {full_name: repository}}, head: {sha: verified, repo: {full_name: repository}}}] : []));
} else process.exit(8);
`,
		{ mode: 0o755 },
	);
	git(fixture.root, "add", ".");
	git(fixture.root, "commit", "--quiet", "-m", "fixture planning support");
	git(fixture.root, "branch", "--force", "staging", "HEAD");
	const baseline = git(fixture.root, "rev-parse", "HEAD");
	writeFileSync(join(fixture.root, "candidate.txt"), "verified content\n");
	git(fixture.root, "add", "candidate.txt");
	git(fixture.root, "commit", "--quiet", "-m", "verified feature");
	const verified = git(fixture.root, "rev-parse", "HEAD");
	git(fixture.root, "switch", "--quiet", "staging");
	git(fixture.root, "merge", "--squash", "fixture-change");
	git(fixture.root, "commit", "--quiet", "-m", "squashed promotion");
	return {
		...fixture,
		verified,
		env: {
			...fixture.env,
			EVENT_NAME: "push",
			REF_NAME: "staging",
			BEFORE_SHA: baseline,
			GITHUB_REPOSITORY: "fixture/owned-repository",
			FIXTURE_VERIFIED_SHA: verified,
			FIXTURE_PROMOTION_SHA: git(fixture.root, "rev-parse", "HEAD"),
			FIXTURE_ADVERTISE: "true",
			FIXTURE_FULL_PASSED: "true",
		},
	};
};

const checkoutReleasePullRequest = (fixture) => {
	const head = git(fixture.root, "rev-parse", "HEAD");
	const base = fixture.env.BEFORE_SHA;
	const synthetic = git(
		fixture.root,
		"commit-tree",
		`${head}^{tree}`,
		"-p",
		base,
		"-p",
		head,
		"-m",
		"Synthetic release pull request merge",
	);
	git(fixture.root, "checkout", "--quiet", "--detach", synthetic);
	return {
		...fixture.env,
		EVENT_NAME: "pull_request",
		HEAD_REF: "release/fixture-candidate",
		REF_NAME: "130/merge",
		PR_BASE_SHA: base,
		PR_HEAD_SHA: head,
	};
};

afterEach(() => {
	for (const root of temporaryRepositories.splice(0)) {
		rmSync(root, { recursive: true, force: true });
	}
});

describe("real workflow browser routing", () => {
	it("keeps release candidates draft until their eligible PR reuse check", () => {
		expect(workflow.on.push.branches).toEqual([
			"staging",
			"main",
			"mock-staging",
		]);
		expect(workflow.on.pull_request.types).toContain("ready_for_review");
		expect(workflow.jobs["verification-plan"].if).toContain(
			"!github.event.pull_request.draft",
		);
		expect(workflow.jobs["verification-plan"].permissions).toEqual({
			actions: "read",
			checks: "read",
			contents: "read",
			"pull-requests": "read",
		});
		expect(
			workflow.jobs["verification-plan"].steps.find(
				(step) => step.id === "plan",
			).env.PR_HEAD_SHA,
		).toBe("${{ github.event.pull_request.head.sha }}");
	});

	it("makes release PR checks reuse a full dispatch without another matrix", () => {
		const fixture = createSquashedFixture();
		const result = spawnSync("bash", ["-e", "-c", planningShell], {
			cwd: fixture.root,
			env: checkoutReleasePullRequest(fixture),
			encoding: "utf8",
		});
		expect(result.status, result.stderr).toBe(0);
		expect(readOutput(fixture)).toMatchObject({
			mode: "reuse",
			dependencies: "true",
			"comparison-base": fixture.verified,
		});
	});

	it.each(["missing", "changed", "dirty"])(
		"refuses release review when its full proof is %s",
		(control) => {
			const fixture = createSquashedFixture();
			if (control === "missing") fixture.env.FIXTURE_FULL_PASSED = "false";
			if (control === "changed" || control === "dirty") {
				writeFileSync(join(fixture.root, "candidate.txt"), "changed content\n");
				if (control === "changed") {
					git(fixture.root, "add", "candidate.txt");
					git(fixture.root, "commit", "--quiet", "-m", "unverified later tree");
				}
			}
			const result = spawnSync("bash", ["-e", "-c", planningShell], {
				cwd: fixture.root,
				env: checkoutReleasePullRequest(fixture),
				encoding: "utf8",
			});
			expect(result.status).not.toBe(0);
			expect(result.stdout).toContain("Release review requires");
			expect(result.stderr).toContain(
				control === "dirty"
					? "pull-request-head-tree-or-cleanliness-mismatch"
					: "selected-pull-request-head=",
			);
		},
	);

	it("reuses a successful full candidate after squash without parent identity", () => {
		const fixture = createSquashedFixture();
		expect(git(fixture.root, "rev-parse", "HEAD")).not.toBe(fixture.verified);
		expect(
			git(fixture.root, "show", "-s", "--format=%P", "HEAD"),
		).not.toContain(fixture.verified);
		const result = spawnSync("bash", ["-e", "-c", planningShell], {
			cwd: fixture.root,
			env: fixture.env,
			encoding: "utf8",
		});
		expect(result.status, result.stderr).toBe(0);
		expect(readOutput(fixture)).toMatchObject({
			mode: "reuse",
			dependencies: "true",
			"comparison-base": fixture.verified,
		});
	});

	it.each(["changed", "dirty", "untracked", "missing", "unproven", "unknown"])(
		"does not reuse a %s squash candidate",
		(control) => {
			const fixture = createSquashedFixture();
			if (control === "changed" || control === "dirty") {
				writeFileSync(join(fixture.root, "candidate.txt"), "changed content\n");
				if (control === "changed") {
					git(fixture.root, "add", "candidate.txt");
					git(fixture.root, "commit", "--quiet", "-m", "later content");
				}
			}
			if (control === "untracked")
				writeFileSync(join(fixture.root, "unreviewed.txt"), "new content\n");
			if (control === "missing") fixture.env.FIXTURE_ADVERTISE = "false";
			if (control === "unproven") fixture.env.FIXTURE_FULL_PASSED = "false";
			if (control === "unknown")
				fixture.env.FIXTURE_VERIFIED_SHA = "0".repeat(40);
			const result = spawnSync("bash", ["-e", "-c", planningShell], {
				cwd: fixture.root,
				env: fixture.env,
				encoding: "utf8",
			});
			expect(result.status, result.stderr).toBe(0);
			expect(readOutput(fixture).mode).toBe("full");
		},
	);

	it("keeps full verification when candidate discovery is unavailable", () => {
		const fixture = createSquashedFixture();
		const result = spawnSync("bash", ["-e", "-c", planningShell], {
			cwd: fixture.root,
			env: { ...fixture.env, FIXTURE_DISCOVERY_ERROR: "true" },
			encoding: "utf8",
		});
		expect(result.status).toBe(0);
		expect(readOutput(fixture)).toMatchObject({
			mode: "full",
			dependencies: "true",
		});
		expect(result.stdout).not.toContain(
			"Reusing the successful full verification",
		);
	});

	it.each([
		[
			"src/lib/components/common/SegmentedControl/SegmentedControl.scss",
			"feature",
		],
		["src/routes/+layout.svelte", "feature"],
		["src/styles/_variables.scss", "feature"],
		["tests/e2e/support/browserTest.ts", "feature"],
		["playwright.config.ts", "feature"],
		["src/routes/profile/+page.svelte", "feature"],
		["src/routes/ingredients/+page.svelte", "feature"],
		["tests/e2e/nutritionServingSelector.spec.ts", "feature"],
		["docs/README.md", "feature"],
	])("routes %s to %s without installing or running tests", (path, mode) => {
		const fixture = createFixture([path]);
		const result = spawnSync("bash", ["-e", "-c", planningShell], {
			cwd: fixture.root,
			env: fixture.env,
			encoding: "utf8",
		});
		expect(result.status, result.stderr).toBe(0);
		expect(readOutput(fixture)).toMatchObject({
			mode,
			dependencies: mode === "full" ? "true" : "false",
		});
		execFileSync(process.execPath, [selectorPath, "browser", "--plan-only"], {
			cwd: fixture.root,
			env: { ...fixture.env, TEST_BASE_REF: "staging" },
		});
		const report = JSON.parse(
			readFileSync(
				join(fixture.root, "test-results/affected-test-selection.json"),
				"utf8",
			),
		);
		expect(report.changedFiles).toEqual([path]);
		expect(report.browserSelection.projects).toEqual(["desktop-chromium"]);
	});

	it("keeps an explicitly requested full run full without affected planning", () => {
		const fixture = createFixture(["docs/README.md"]);
		const result = spawnSync("bash", ["-e", "-c", planningShell], {
			cwd: fixture.root,
			env: {
				...fixture.env,
				EVENT_NAME: "workflow_dispatch",
				REQUESTED_SCOPE: "full",
			},
			encoding: "utf8",
		});
		expect(result.status, result.stderr).toBe(0);
		expect(readOutput(fixture)).toMatchObject({
			mode: "full",
			dependencies: "true",
		});
	});

	it.each(["all", "browser", "unit"])(
		"makes plan-only take precedence over preparation and installation in %s mode",
		(mode) => {
			const fixture = createFixture(["src/routes/profile/+page.svelte"]);
			const result = spawnSync(
				process.execPath,
				[selectorPath, mode, "--plan-only", "--prepare", "--install-browsers"],
				{
					cwd: fixture.root,
					env: { ...fixture.env, TEST_BASE_REF: "staging" },
					encoding: "utf8",
				},
			);
			expect(result.status, result.stderr).toBe(0);
			expect(
				JSON.parse(
					readFileSync(
						join(fixture.root, "test-results/affected-test-selection.json"),
						"utf8",
					),
				).browserSelection.reason,
			).toBe("domain owners changed");
		},
	);

	it("prepares affected Chromium flows exactly once through their owned wrapper", () => {
		const fixture = createFixture(["src/routes/profile/+page.svelte"]);
		const wrapper = "scripts/operations/quality/run_browser_verification.mjs";
		writeFileSync(
			join(fixture.root, wrapper),
			'import {writeFileSync} from "node:fs";writeFileSync(process.env.BROWSER_COMMAND,JSON.stringify(process.argv.slice(2)));',
		);
		const output = join(fixture.root, "browser-command");
		const result = spawnSync(
			process.execPath,
			[selectorPath, "browser", "--prepare"],
			{
				cwd: fixture.root,
				env: {
					...fixture.env,
					TEST_BASE_REF: "staging",
					BROWSER_COMMAND: output,
				},
				encoding: "utf8",
			},
		);
		expect(result.status, result.stderr).toBe(0);
		expect(JSON.parse(readFileSync(output, "utf8"))).toEqual([
			"tests/e2e/accountDataDeletion.spec.ts",
			"tests/e2e/profileInteractions.spec.ts",
			"--project=desktop-chromium",
		]);
	});

	it("leaves a changed documentation spec to the documentation suite", () => {
		const documentationSpec = "tests/e2e/documentation/documentation.spec.ts";
		const applicationSpec = "tests/e2e/nutritionServingSelector.spec.ts";
		const readSelection = (fixture) =>
			JSON.parse(
				readFileSync(
					join(fixture.root, "test-results/affected-test-selection.json"),
					"utf8",
				),
			).browserSelection;

		// Alone, it selects nothing, so no application browser run starts.
		const alone = createFixture([documentationSpec]);
		const result = spawnSync(
			process.execPath,
			[selectorPath, "browser", "--prepare"],
			{
				cwd: alone.root,
				env: { ...alone.env, TEST_BASE_REF: "staging" },
				encoding: "utf8",
			},
		);
		expect(result.status, result.stderr).toBe(0);
		expect(result.stdout).toContain("Playwright is not required");
		expect(readSelection(alone).specs).toEqual([]);

		// Beside an application spec, only the application spec is selected.
		const mixed = createFixture([documentationSpec, applicationSpec]);
		execFileSync(process.execPath, [selectorPath, "browser", "--plan-only"], {
			cwd: mixed.root,
			env: { ...mixed.env, TEST_BASE_REF: "staging" },
		});
		expect(readSelection(mixed).specs).toEqual([applicationSpec]);
	});

	it.each([
		["supabase/migrations/20261015000000_example.sql", true],
		["supabase/tests/database/example.test.sql", true],
		["scripts/lib/qa/local_qa_personas.mjs", true],
		["src/lib/types/database.types.ts", true],
		["src/routes/saved/+page.svelte", false],
		["docs/development/testing.md", false],
	])("verifies the database only for owned changes (%s)", (path, required) => {
		const fixture = createFixture([path]);
		const output = join(fixture.root, "database-command");
		writeFileSync(
			join(fixture.root, "command-guards/npm"),
			'#!/bin/sh\nprintf "%s\\n" "$@" > "$DATABASE_COMMAND"\n',
			{ mode: 0o755 },
		);
		const result = spawnSync(process.execPath, [selectorPath, "database"], {
			cwd: fixture.root,
			env: {
				...fixture.env,
				TEST_BASE_REF: "staging",
				DATABASE_COMMAND: output,
			},
			encoding: "utf8",
		});
		expect(result.status, result.stderr).toBe(0);
		const report = JSON.parse(
			readFileSync(
				join(fixture.root, "test-results/affected-test-selection.json"),
				"utf8",
			),
		);
		expect(report.databaseRequired).toBe(required);
		if (required)
			expect(readFileSync(output, "utf8").trim().split("\n")).toEqual([
				"run",
				"db:test",
				"--",
				"verify",
			]);
		else expect(result.stdout).toContain("pgTAP is not required");
	});

	it("keeps deleted and staged owners in the selected scope", () => {
		const path = "supabase/tests/database/removed.test.sql";
		const fixture = createFixture([path]);
		const removedSpec = "tests/e2e/removed.spec.ts";
		mkdirSync(dirname(join(fixture.root, removedSpec)), { recursive: true });
		writeFileSync(join(fixture.root, removedSpec), "removed test\n");
		git(fixture.root, "add", removedSpec);
		git(fixture.root, "add", path);
		git(fixture.root, "commit", "--quiet", "-m", "database baseline");
		git(fixture.root, "branch", "--force", "staging", "HEAD");
		git(fixture.root, "rm", path, removedSpec);
		execFileSync(process.execPath, [selectorPath, "database", "--plan-only"], {
			cwd: fixture.root,
			env: { ...fixture.env, TEST_BASE_REF: "staging" },
		});
		const report = JSON.parse(
			readFileSync(
				join(fixture.root, "test-results/affected-test-selection.json"),
				"utf8",
			),
		);
		expect(report.databaseRequired).toBe(true);
		expect(report.changedFiles).toContain(path);
		expect(report.changedFiles).toContain(removedSpec);
		expect(report.browserSelection.specs).not.toContain(removedSpec);
	});

	it("detects committed and working-tree shared owners together", () => {
		const fixture = createFixture(["docs/README.md"]);
		git(fixture.root, "add", "docs/README.md");
		git(fixture.root, "commit", "--quiet", "-m", "fixture docs change");
		mkdirSync(join(fixture.root, "src/styles"), { recursive: true });
		writeFileSync(join(fixture.root, "src/styles/_themes.scss"), "change\n");
		const result = spawnSync(
			process.execPath,
			[selectorPath, "browser", "--plan-only"],
			{
				cwd: fixture.root,
				env: { ...fixture.env, TEST_BASE_REF: "staging" },
				encoding: "utf8",
			},
		);
		expect(result.status, result.stderr).toBe(0);
		const report = JSON.parse(
			readFileSync(
				join(fixture.root, "test-results/affected-test-selection.json"),
				"utf8",
			),
		);
		expect(report.changedFiles).toEqual([
			"docs/README.md",
			"src/styles/_themes.scss",
		]);
		expect(report.browserSelection.projects).toEqual(["desktop-chromium"]);
	});

	it("fails planning before selection when its Git comparison is invalid", () => {
		const fixture = createFixture([]);
		const result = spawnSync(
			process.execPath,
			[selectorPath, "browser", "--plan-only"],
			{
				cwd: fixture.root,
				env: { ...fixture.env, TEST_BASE_REF: "missing-fixture-ref" },
				encoding: "utf8",
			},
		);
		expect(result.status).not.toBe(0);
		expect(result.stderr).toContain("missing-fixture-ref");
	});

	it.each([
		["workflow_dispatch", "desktop-webkit", "1", "1"],
		["workflow_dispatch", "desktop-webkit", "2", "2"],
		["workflow_dispatch", "desktop-webkit", "", "2"],
		["push", "desktop-webkit", "1", "2"],
		["pull_request", "desktop-webkit", "1", "2"],
		["workflow_dispatch", "mobile-webkit", "1", "2"],
		["workflow_dispatch", "desktop-chromium", "1", "2"],
	])(
		"limits the serial override to an explicit desktop WebKit dispatch (%s, %s, %s)",
		(eventName, project, requestedWorkers, expectedWorkers) => {
			const fixture = createFixture([]);
			const workerOutput = join(fixture.root, "worker-output");
			writeFileSync(
				join(fixture.root, "command-guards/npm"),
				'#!/bin/sh\nprintf "%s\\n" "$PLAYWRIGHT_WORKERS" "$@" > "$WORKER_OUTPUT"\n',
				{ mode: 0o755 },
			);
			const browserStep = workflow.jobs.browser.steps.find(
				(step) => step.name === "Run browser project",
			);
			const result = spawnSync("bash", ["-e", "-c", browserStep.run], {
				cwd: fixture.root,
				env: {
					...fixture.env,
					EVENT_NAME: eventName,
					PLAYWRIGHT_PROJECT: project,
					PLAYWRIGHT_SHARD: "",
					REQUESTED_DESKTOP_WEBKIT_WORKERS: requestedWorkers,
					PLAYWRIGHT_WORKERS: String(
						workflow.jobs.browser.env.PLAYWRIGHT_WORKERS,
					),
					WORKER_OUTPUT: workerOutput,
				},
				encoding: "utf8",
			});
			expect(result.status, result.stderr).toBe(0);
			expect(readFileSync(workerOutput, "utf8").trim().split("\n")).toEqual([
				expectedWorkers,
				"run",
				"test:e2e",
				"--",
				`--project=${project}`,
				"--grep=@smoke",
			]);
			expect(
				workflow.on.workflow_dispatch.inputs.desktop_webkit_workers.default,
			).toBe("2");
		},
	);

	it("runs only two isolated release smoke jobs with the existing worker limits", () => {
		const matrix = workflow.jobs.browser.strategy.matrix.include;
		expect(matrix.map(({ label }) => label)).toEqual([
			"desktop-chromium",
			"desktop-webkit",
		]);
		expect(workflow.jobs.browser.env.PLAYWRIGHT_WORKERS).toBe(2);
		expect(workflow.jobs["browser-affected"].env.PLAYWRIGHT_WORKERS).toBe(1);
		expect(workflow.jobs.browser["timeout-minutes"]).toBe(35);
		expect(workflow.jobs["browser-affected"]["timeout-minutes"]).toBe(35);
		expect(workflow.jobs.browser.needs).toContain("preflight");
		expect(workflow.jobs["browser-affected"].needs).toContain("preflight");
		expect(workflow.jobs.browser.if).toContain("mode == 'full'");
		expect(workflow.jobs["browser-affected"].if).toContain("mode == 'feature'");
	});

	it.each([
		["full", "success", "success", "skipped", 0],
		["full", "success", "failure", "skipped", 1],
		["full", "success", "cancelled", "skipped", 1],
		["full", "success", "skipped", "success", 1],
		["full", "failure", "success", "skipped", 1],
		["feature", "success", "skipped", "success", 0],
		["feature", "success", "skipped", "failure", 1],
		["feature", "success", "skipped", "cancelled", 1],
		["feature", "success", "success", "skipped", 1],
		["unknown", "success", "success", "success", 1],
	])(
		"enforces the real final gate for %s/%s/%s/%s",
		(mode, preflight, browser, affected, status) => {
			const result = spawnSync("bash", ["-e", "-c", gateShell], {
				env: {
					PATH: process.env.PATH,
					MODE: mode,
					PLAN_RESULT: "success",
					SOURCE_RESULT: "success",
					PREFLIGHT_RESULT: preflight,
					BROWSER_RESULT: browser,
					AFFECTED_RESULT: affected,
				},
				encoding: "utf8",
			});
			expect(result.status).toBe(status);
		},
	);
});
