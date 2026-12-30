/**
 * Purpose: Decide and perform the fast-forward of `main` to a verified `staging` commit:
 * every check that protects `main` must have passed on that exact commit, the commit
 * must still be on `staging`, and `main` must already be one of its ancestors. A
 * successful promotion can also republish the documentation site, because GitHub
 * starts no push workflows for a push made with the automatic Actions token.
 * Do not run directly; `scripts/operations/releases/promote_staging_to_main.mjs` uses it.
 */

/** The status checks that branch protection requires on `main` and `staging`. */
export const REQUIRED_MAIN_CHECKS = Object.freeze([
	"Security And Repository Policy Preflight",
	"Source, Tests, And Build",
	"Browser Matrix",
	"Database Verification",
	"Hosted Auth Health",
]);

export const DOCUMENTATION_WORKFLOW = ".github/workflows/documentation.yml";

// Branch protection treats these conclusions as a passed required check.
const PASSING_CONCLUSIONS = new Set(["success", "neutral", "skipped"]);
const CHECK_APP = "github-actions";
const COMMIT_PATTERN = /^[0-9a-f]{40}$/u;

export const isCommitId = (value) =>
	typeof value === "string" && COMMIT_PATTERN.test(value);

/** Groups the latest GitHub Actions run of each required check on one commit. */
export const summarizeRequiredChecks = (
	checkRuns,
	commit,
	requiredChecks = REQUIRED_MAIN_CHECKS,
) => {
	const latest = new Map();
	for (const checkRun of checkRuns) {
		if (
			checkRun?.app?.slug !== CHECK_APP ||
			checkRun.head_sha !== commit ||
			!requiredChecks.includes(checkRun.name) ||
			!Number.isSafeInteger(checkRun.id)
		) {
			continue;
		}
		const current = latest.get(checkRun.name);
		if (!current || checkRun.id > current.id) {
			latest.set(checkRun.name, checkRun);
		}
	}
	const summary = { passed: [], pending: [], failed: [], missing: [] };
	for (const name of requiredChecks) {
		const checkRun = latest.get(name);
		if (!checkRun) summary.missing.push(name);
		else if (checkRun.status !== "completed") summary.pending.push(name);
		else if (PASSING_CONCLUSIONS.has(checkRun.conclusion)) {
			summary.passed.push(name);
		} else summary.failed.push(`${name} (${checkRun.conclusion})`);
	}
	return summary;
};

/**
 * Returns `promote`, `current` (main already has it), `wait` (checks still running),
 * `skip` (no longer on staging), `stop` (a check failed) or `refuse` (needs a person).
 */
export const decideMainPromotion = ({
	candidate,
	mainHead,
	candidateOnStaging,
	mainContainsCandidate,
	candidateContainsMain,
	checks,
}) => {
	if (!isCommitId(candidate) || !isCommitId(mainHead)) {
		return {
			action: "refuse",
			reason: "a commit ID is not a full Git commit ID",
		};
	}
	if (candidate === mainHead || mainContainsCandidate) {
		return { action: "current", reason: "main already contains this commit" };
	}
	if (!candidateOnStaging) {
		return { action: "skip", reason: "this commit is no longer on staging" };
	}
	if (!candidateContainsMain) {
		return {
			action: "refuse",
			reason:
				"main has commits that this staging commit lacks, so main cannot fast-forward",
		};
	}
	if (checks.failed.length > 0) {
		return {
			action: "stop",
			reason: `a required check did not pass: ${checks.failed.join(", ")}`,
		};
	}
	const unfinished = [...checks.pending, ...checks.missing];
	if (unfinished.length > 0) {
		return {
			action: "wait",
			reason: `waiting for ${unfinished.join(", ")}`,
		};
	}
	return {
		action: "promote",
		reason: "every check that protects main passed on this commit",
	};
};

/** Reads the quoted `on.push.paths` list of a workflow file. */
export const readPushPathFilters = (workflowSource) => {
	const lines = workflowSource.split(/\r?\n/u);
	const start = lines.indexOf("  push:");
	const filters = [];
	let inPaths = false;
	for (const line of start < 0 ? [] : lines.slice(start + 1)) {
		if (line.trim() === "") continue;
		if (!line.startsWith("    ")) break;
		if (/^ {4}\S/u.test(line)) {
			inPaths = line.trim() === "paths:";
			continue;
		}
		const item = inPaths ? line.match(/^ {6}- "([^"]+)"$/u) : null;
		if (item) filters.push(item[1]);
	}
	if (filters.length === 0) {
		throw new Error("The documentation workflow lists no push paths.");
	}
	return filters;
};

const escapeLiteral = (text) => text.replace(/[.+^${}()|[\]\\]/gu, "\\$&");

const toPathPattern = (filter) =>
	new RegExp(
		`^${filter
			.split(/(\*\*|\*|\?)/u)
			.map((part) => {
				if (part === "**") return ".*";
				if (part === "*") return "[^/]*";
				if (part === "?") return "[^/]";
				return escapeLiteral(part);
			})
			.join("")}$`,
		"u",
	);

/** Matches GitHub's `*`, `**` and `?` path-filter rules; negated filters always match. */
export const matchesPathFilters = (filePath, filters) =>
	filters.some((filter) =>
		filter.startsWith("!") ? true : toPathPattern(filter).test(filePath),
	);

const isAncestor = (runGit, ancestor, descendant) => {
	try {
		runGit(["merge-base", "--is-ancestor", ancestor, descendant]);
		return true;
	} catch (error) {
		if (error?.status === 1) return false;
		throw error;
	}
};

const hasCommit = (runGit, commit) => {
	try {
		runGit(["cat-file", "-e", `${commit}^{commit}`]);
		return true;
	} catch {
		return false;
	}
};

const readCheckRuns = (runGh, repository, commit) =>
	REQUIRED_MAIN_CHECKS.flatMap((name) => {
		const response = JSON.parse(
			runGh([
				"api",
				`repos/${repository}/commits/${commit}/check-runs?check_name=${encodeURIComponent(name)}&filter=latest&per_page=20`,
			]),
		);
		if (!Array.isArray(response?.check_runs)) {
			throw new Error(`GitHub returned no check list for ${name}.`);
		}
		return response.check_runs;
	});

const errorText = (error) =>
	String(error?.stderr || error?.message || error).trim();

const changesDocumentation = (runGit, from, to) => {
	const filters = readPushPathFilters(
		runGit(["show", `${to}:${DOCUMENTATION_WORKFLOW}`]),
	);
	return runGit(["diff", "--name-only", from, to])
		.split("\n")
		.filter(Boolean)
		.some((file) => matchesPathFilters(file, filters));
};

/**
 * Promotes the requested staging commit, or the current staging head, and reports
 * `{ action, reason, exitCode }`. Waiting and already-promoted results succeed.
 * Pass `dispatchDocumentation` only for a push whose token starts no workflows.
 */
export const runMainPromotion = ({
	candidate: requestedCandidate,
	dispatchDocumentation = false,
	dryRun = false,
	log = console.log,
	repository,
	runGh,
	runGit,
}) => {
	runGit([
		"fetch",
		"--quiet",
		"origin",
		"+refs/heads/staging:refs/remotes/origin/staging",
		"+refs/heads/main:refs/remotes/origin/main",
	]);
	const candidate =
		requestedCandidate ?? runGit(["rev-parse", "origin/staging"]);
	const mainHead = runGit(["rev-parse", "origin/main"]);
	const known = isCommitId(candidate) && hasCommit(runGit, candidate);
	const state = {
		candidate,
		mainHead,
		candidateOnStaging:
			known && isAncestor(runGit, candidate, "origin/staging"),
		mainContainsCandidate: known && isAncestor(runGit, candidate, mainHead),
		candidateContainsMain: known && isAncestor(runGit, mainHead, candidate),
	};
	const needsChecks =
		known &&
		candidate !== mainHead &&
		state.candidateOnStaging &&
		state.candidateContainsMain &&
		!state.mainContainsCandidate;
	const decision = decideMainPromotion({
		...state,
		checks: needsChecks
			? summarizeRequiredChecks(
					readCheckRuns(runGh, repository, candidate),
					candidate,
				)
			: // Unread checks can never qualify a promotion.
				{
					passed: [],
					pending: [],
					failed: [],
					missing: [...REQUIRED_MAIN_CHECKS],
				},
	});
	log(`${decision.action}: ${candidate}: ${decision.reason}.`);
	if (decision.action !== "promote") {
		const exitCode = ["stop", "refuse"].includes(decision.action) ? 1 : 0;
		return { ...decision, exitCode };
	}
	if (dryRun) {
		log("Dry run: main was not changed.");
		return { ...decision, exitCode: 0 };
	}
	try {
		runGit(["push", "--quiet", "origin", `${candidate}:refs/heads/main`]);
	} catch (error) {
		log(
			"GitHub refused the push to main. The automatic Actions token may not " +
				"publish workflow-file changes; promote those from a checkout with " +
				"`npm run release:promote`.",
		);
		log(errorText(error));
		return { action: "refuse", reason: "GitHub refused the push", exitCode: 1 };
	}
	log(`Promoted ${candidate} to main.`);
	if (
		!dispatchDocumentation ||
		!changesDocumentation(runGit, mainHead, candidate)
	) {
		return { action: "promoted", reason: decision.reason, exitCode: 0 };
	}
	try {
		runGh(["workflow", "run", "documentation.yml", "--ref", "main"]);
	} catch (error) {
		log(
			"main was promoted, but the documentation publish did not start; run " +
				"`gh workflow run documentation.yml --ref main`.",
		);
		log(errorText(error));
		return {
			action: "promoted",
			reason: "the documentation publish did not start",
			exitCode: 1,
		};
	}
	log("Started the documentation publish for main.");
	return { action: "promoted", reason: decision.reason, exitCode: 0 };
};
