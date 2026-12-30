import { readFileSync } from "node:fs";
import { load } from "js-yaml";
import { describe, expect, it } from "vitest";
import {
	REQUIRED_MAIN_CHECKS,
	decideMainPromotion,
	matchesPathFilters,
	readPushPathFilters,
	runMainPromotion,
	summarizeRequiredChecks,
} from "../../scripts/lib/releases/mainPromotion.mjs";

const readWorkflow = (name) =>
	load(readFileSync(`.github/workflows/${name}.yml`, "utf8"));
const documentationSource = readFileSync(
	".github/workflows/documentation.yml",
	"utf8",
);
const MAIN = "a".repeat(40);
const STAGING = "b".repeat(40);
const OTHER = "c".repeat(40);

const checkRun = (name, overrides = {}) => ({
	id: 100,
	name,
	head_sha: STAGING,
	app: { slug: "github-actions" },
	status: "completed",
	conclusion: "success",
	...overrides,
});
const passingRuns = () => REQUIRED_MAIN_CHECKS.map((name) => checkRun(name));

const gitError = (status, stderr = "") =>
	Object.assign(new Error(`git exited ${status}`), { status, stderr });

/** A scripted repository: `ancestry` lists `ancestor>descendant` pairs that hold. */
const createRepository = ({
	staging = STAGING,
	main = MAIN,
	known = [MAIN, STAGING],
	ancestry = [`${MAIN}>${STAGING}`, `${STAGING}>origin/staging`],
	changedFiles = ["src/routes/+page.svelte"],
	checkRuns = passingRuns(),
	pushError,
	dispatchError,
} = {}) => {
	const calls = { git: [], gh: [] };
	const runGit = (args) => {
		calls.git.push(args.join(" "));
		const [command, ...rest] = args;
		if (command === "fetch") return "";
		if (command === "rev-parse") {
			return rest[0] === "origin/staging" ? staging : main;
		}
		if (command === "cat-file") {
			if (known.includes(rest[1].replace("^{commit}", ""))) return "";
			throw gitError(128);
		}
		if (command === "merge-base") {
			const [, ancestor, descendant] = rest;
			if (ancestor === descendant) return "";
			if (ancestry.includes(`${ancestor}>${descendant}`)) return "";
			throw gitError(1);
		}
		if (command === "push") {
			if (pushError) throw gitError(1, pushError);
			return "";
		}
		if (command === "show") return documentationSource;
		if (command === "diff") return changedFiles.join("\n");
		throw new Error(`Unexpected git call: ${args.join(" ")}`);
	};
	const runGh = (args) => {
		calls.gh.push(args.join(" "));
		if (args[0] === "workflow") {
			if (dispatchError) throw gitError(1, dispatchError);
			return "";
		}
		const name = decodeURIComponent(
			new URL(args[1], "https://api.invalid/").searchParams.get("check_name"),
		);
		return JSON.stringify({
			check_runs: checkRuns.filter((run) => run.name === name),
		});
	};
	return { calls, runGh, runGit };
};

const promote = (repository, options = {}) => {
	const lines = [];
	const result = runMainPromotion({
		repository: "Fixture/repository",
		log: (line) => lines.push(line),
		runGh: repository.runGh,
		runGit: repository.runGit,
		...options,
	});
	return { ...result, output: lines.join("\n") };
};
const pushes = (repository) =>
	repository.calls.git.filter((call) => call.startsWith("push"));

describe("Promote Main workflow contract", () => {
	const workflow = readWorkflow("promote-main");
	const job = workflow.jobs.promote;

	it("runs after each staging check workflow finishes", () => {
		expect(workflow.on.workflow_run.workflows).toEqual([
			readWorkflow("verify").name,
			readWorkflow("database-verification").name,
			readWorkflow("hosted-auth-verification").name,
		]);
		expect(workflow.on.workflow_run.types).toEqual(["completed"]);
		expect(workflow.on.workflow_run.branches).toEqual(["staging"]);
		expect(workflow.concurrency).toEqual({
			group: "promote-main",
			"cancel-in-progress": false,
		});
	});

	it("acts only on successful staging pushes in this repository", () => {
		for (const condition of [
			"github.event.workflow_run.conclusion == 'success'",
			"github.event.workflow_run.event == 'push'",
			"github.event.workflow_run.head_branch == 'staging'",
			"github.event.workflow_run.head_repository.full_name == github.repository",
		]) {
			expect(job.if).toContain(condition);
		}
	});

	it("runs main's own script with only the access the promotion needs", () => {
		expect(workflow.permissions).toEqual({ contents: "read" });
		expect(job.permissions).toEqual({
			actions: "write",
			checks: "read",
			contents: "write",
		});
		expect(job.steps[0].with).toEqual({ ref: "main", "fetch-depth": 0 });
		const promotion = job.steps.at(-1);
		expect(promotion.env.CANDIDATE_SHA).toBe(
			"${{ github.event.workflow_run.head_sha }}",
		);
		expect(promotion.run).toContain(
			'scripts/operations/releases/promote_staging_to_main.mjs --candidate "$CANDIDATE_SHA" --dispatch-documentation',
		);
	});

	it("waits for exactly the gate jobs that branch protection requires", () => {
		const verify = readWorkflow("verify").jobs;
		expect(REQUIRED_MAIN_CHECKS).toEqual([
			verify.preflight.name,
			verify.source.name,
			verify["browser-gate"].name,
			readWorkflow("database-verification").jobs["database-gate"].name,
			readWorkflow("hosted-auth-verification").jobs["hosted-auth-gate"].name,
		]);
	});
});

describe("required check summary", () => {
	it("accepts the conclusions GitHub accepts, including a skipped preflight", () => {
		const runs = passingRuns();
		runs[0].conclusion = "skipped";
		runs[1].conclusion = "neutral";
		expect(summarizeRequiredChecks(runs, STAGING)).toEqual({
			passed: [...REQUIRED_MAIN_CHECKS],
			pending: [],
			failed: [],
			missing: [],
		});
	});

	it("ignores other apps, other commits and unrelated check names", () => {
		const runs = [
			checkRun("Browser Matrix", { app: { slug: "other-app" } }),
			checkRun("Source, Tests, And Build", { head_sha: OTHER }),
			checkRun("Choose Verification Scope"),
		];
		expect(summarizeRequiredChecks(runs, STAGING).missing).toEqual([
			...REQUIRED_MAIN_CHECKS,
		]);
	});

	it("judges each check by its latest run", () => {
		const rerunPassed = [
			checkRun("Browser Matrix", { id: 10, conclusion: "failure" }),
			checkRun("Browser Matrix", { id: 11 }),
		];
		expect(summarizeRequiredChecks(rerunPassed, STAGING).passed).toContain(
			"Browser Matrix",
		);
		const rerunFailed = [
			checkRun("Browser Matrix", { id: 10 }),
			checkRun("Browser Matrix", { id: 11, conclusion: "cancelled" }),
		];
		expect(summarizeRequiredChecks(rerunFailed, STAGING).failed).toEqual([
			"Browser Matrix (cancelled)",
		]);
	});

	it.each(["failure", "cancelled", "timed_out", "action_required", "stale"])(
		"counts a %s conclusion as failed",
		(conclusion) => {
			const runs = passingRuns();
			runs[3].conclusion = conclusion;
			expect(summarizeRequiredChecks(runs, STAGING).failed).toEqual([
				`Database Verification (${conclusion})`,
			]);
		},
	);

	it("separates unfinished checks from missing ones", () => {
		const runs = passingRuns().slice(0, 4);
		runs[2].status = "in_progress";
		runs[2].conclusion = null;
		const summary = summarizeRequiredChecks(runs, STAGING);
		expect(summary.pending).toEqual(["Browser Matrix"]);
		expect(summary.missing).toEqual(["Hosted Auth Health"]);
	});
});

describe("promotion decision", () => {
	const passed = summarizeRequiredChecks(passingRuns(), STAGING);
	const ready = {
		candidate: STAGING,
		mainHead: MAIN,
		candidateOnStaging: true,
		mainContainsCandidate: false,
		candidateContainsMain: true,
		checks: passed,
	};

	it("promotes a staging commit whose checks all passed", () => {
		expect(decideMainPromotion(ready).action).toBe("promote");
	});

	it.each([
		["refuse", { candidate: "HEAD" }],
		["refuse", { mainHead: MAIN.slice(0, 12) }],
		["current", { candidate: MAIN }],
		["current", { mainContainsCandidate: true }],
		["skip", { candidateOnStaging: false }],
		["refuse", { candidateContainsMain: false }],
		["stop", { checks: { ...passed, failed: ["Browser Matrix (failure)"] } }],
		["wait", { checks: { ...passed, pending: ["Hosted Auth Health"] } }],
		["wait", { checks: { ...passed, missing: ["Database Verification"] } }],
	])("answers %s for %j", (action, change) => {
		expect(decideMainPromotion({ ...ready, ...change }).action).toBe(action);
	});

	it("stops on a failed check even while another is still running", () => {
		const decision = decideMainPromotion({
			...ready,
			checks: {
				...passed,
				pending: ["Hosted Auth Health"],
				failed: ["Browser Matrix (failure)"],
			},
		});
		expect(decision).toEqual({
			action: "stop",
			reason: "a required check did not pass: Browser Matrix (failure)",
		});
	});
});

describe("documentation publish paths", () => {
	const filters = readPushPathFilters(documentationSource);

	it("reads the documentation workflow's push paths exactly", () => {
		expect(filters).toEqual(load(documentationSource).on.push.paths);
		expect(() => readPushPathFilters("on:\n  workflow_dispatch:\n")).toThrow(
			"lists no push paths",
		);
	});

	it.each([
		"docs/development/testing.md",
		"docs/README.md",
		"README.md",
		"package-lock.json",
		".nvmrc",
		"scripts/README.md",
		"tests/config/documentationSite.test.ts",
		"docs/assets/brand-kit/2-small-sizes/blendCalc-small-mark-on-green.svg",
	])("publishes after a change to %s", (file) => {
		expect(matchesPathFilters(file, filters)).toBe(true);
	});

	it.each([
		"src/routes/+page.svelte",
		"src/README.md",
		"scripts/lib/releases/mainPromotion.mjs",
		"tests/config/documentation/nested.test.ts",
		"docs/assets/brand-kit/1-logo/tile/blendCalc-tile-white.svg",
	])("does not publish after a change to %s", (file) => {
		expect(matchesPathFilters(file, filters)).toBe(false);
	});

	it("treats a negated filter as a match so the site still publishes", () => {
		expect(matchesPathFilters("src/app.css", ["!src/**"])).toBe(true);
	});
});

describe("main promotion run", () => {
	it("fast-forwards main to the verified staging head", () => {
		const repository = createRepository();
		const result = promote(repository);
		expect(result).toMatchObject({ action: "promoted", exitCode: 0 });
		expect(pushes(repository)).toEqual([
			`push --quiet origin ${STAGING}:refs/heads/main`,
		]);
		expect(repository.calls.gh).toEqual(
			REQUIRED_MAIN_CHECKS.map(
				(name) =>
					`api repos/Fixture/repository/commits/${STAGING}/check-runs?check_name=${encodeURIComponent(name)}&filter=latest&per_page=20`,
			),
		);
	});

	it("leaves main unchanged when a staging check failed", () => {
		const checkRuns = passingRuns();
		checkRuns[2].conclusion = "failure";
		const repository = createRepository({ checkRuns });
		const result = promote(repository);
		expect(result).toMatchObject({ action: "stop", exitCode: 1 });
		expect(result.output).toContain("Browser Matrix (failure)");
		expect(pushes(repository)).toEqual([]);
	});

	it("waits without failing while a check is still running", () => {
		const checkRuns = passingRuns();
		checkRuns[4].status = "queued";
		const repository = createRepository({ checkRuns });
		expect(promote(repository)).toMatchObject({ action: "wait", exitCode: 0 });
		expect(pushes(repository)).toEqual([]);
	});

	it.each([
		["current", { staging: MAIN }, 0],
		[
			"current",
			{ ancestry: [`${STAGING}>${MAIN}`, `${STAGING}>origin/staging`] },
			0,
		],
		["skip", { ancestry: [`${MAIN}>${STAGING}`] }, 0],
		["skip", { known: [MAIN] }, 0],
		["refuse", { ancestry: [`${STAGING}>origin/staging`] }, 1],
	])(
		"answers %s without reading checks or pushing for %j",
		(action, setup, exitCode) => {
			const repository = createRepository(setup);
			expect(promote(repository)).toMatchObject({ action, exitCode });
			expect(repository.calls.gh).toEqual([]);
			expect(pushes(repository)).toEqual([]);
		},
	);

	it("promotes a named staging commit behind the head", () => {
		const repository = createRepository({
			staging: OTHER,
			known: [MAIN, STAGING, OTHER],
			ancestry: [`${MAIN}>${STAGING}`, `${STAGING}>origin/staging`],
		});
		expect(promote(repository, { candidate: STAGING })).toMatchObject({
			action: "promoted",
		});
		expect(pushes(repository)).toEqual([
			`push --quiet origin ${STAGING}:refs/heads/main`,
		]);
	});

	it("previews without pushing", () => {
		const repository = createRepository();
		const result = promote(repository, { dryRun: true });
		expect(result).toMatchObject({ action: "promote", exitCode: 0 });
		expect(result.output).toContain("Dry run: main was not changed.");
		expect(pushes(repository)).toEqual([]);
	});

	it("explains a refused push and the hand promotion", () => {
		const repository = createRepository({
			pushError: "refusing to allow a GitHub App to create or update workflow",
		});
		const result = promote(repository);
		expect(result).toMatchObject({ action: "refuse", exitCode: 1 });
		expect(result.output).toContain("npm run release:promote");
		expect(result.output).toContain("refusing to allow a GitHub App");
	});

	it("starts the documentation publish only for documentation changes", () => {
		const changedDocs = createRepository({
			changedFiles: ["docs/development/testing.md"],
		});
		expect(promote(changedDocs, { dispatchDocumentation: true })).toMatchObject(
			{ action: "promoted", exitCode: 0 },
		);
		expect(changedDocs.calls.gh.at(-1)).toBe(
			"workflow run documentation.yml --ref main",
		);
		expect(changedDocs.calls.git).toContain(
			`show ${STAGING}:.github/workflows/documentation.yml`,
		);

		const sourceOnly = createRepository();
		promote(sourceOnly, { dispatchDocumentation: true });
		expect(
			sourceOnly.calls.gh.some((call) => call.startsWith("workflow")),
		).toBe(false);

		const pushTriggersWorkflows = createRepository({
			changedFiles: ["docs/development/testing.md"],
		});
		promote(pushTriggersWorkflows);
		expect(
			pushTriggersWorkflows.calls.gh.some((call) =>
				call.startsWith("workflow"),
			),
		).toBe(false);
	});

	it("reports a documentation publish that did not start", () => {
		const repository = createRepository({
			changedFiles: ["README.md"],
			dispatchError: "HTTP 403",
		});
		const result = promote(repository, { dispatchDocumentation: true });
		expect(result).toMatchObject({ action: "promoted", exitCode: 1 });
		expect(result.output).toContain(
			"gh workflow run documentation.yml --ref main",
		);
		expect(pushes(repository)).toHaveLength(1);
	});
});
