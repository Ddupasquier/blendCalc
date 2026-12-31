/**
 * Purpose: Prepare, run, and always clean up a bounded Playwright verification pass.
 * The run records which local stacks were already running before it prepared and
 * stops only the services it started; Colima stops only through the same run.
 * Run: `npm run test:e2e` or another maintained `test:e2e*` npm command.
 */

import { spawn, spawnSync } from "node:child_process";
import {
	existsSync,
	readFileSync,
	readdirSync,
	readlinkSync,
	rmSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import {
	assertLoopbackUrl,
	createCleanProcessEnvironment,
	createSafeLocalApplicationEnvironment,
} from "../../lib/environment/runtime_environment.mjs";
import {
	readLocalSupabaseEnvironment,
	startLocalSupabase,
	stopLocalSupabase,
} from "../../lib/environment/local_supabase.mjs";
import {
	RUNTIME_RUN_ID_VARIABLE,
	createRuntimeRunId,
	isLocalSupabaseProjectRunning,
	readLocalSupabaseProjectId,
	selectServicesToStop,
} from "../../lib/environment/local_service_ownership.mjs";
import { withNodeHeapLimit } from "./run_with_resource_limits.mjs";
import { createLocalArtifactEnvironment } from "../../../config/runtimeArtifactPaths.js";

const repositoryRoot = fileURLToPath(new URL("../../..", import.meta.url));
const applicationWorkdir = "";
const blendCalcAPIWorkdir = "infrastructure/blendCalcAPI";
// Stopping a stack normally takes under a minute. The bound turns a hung Docker or
// Supabase stop into a visible failure instead of an idle job.
const stackStopTimeoutMs = 5 * 60_000;
// Playwright reports its results and then exits. A hosted run once stayed alive after
// reporting until the job limit with its event loop blocked, which also stops any
// timer inside it (tk-112). This bound runs outside Playwright and starts only once
// the exit watchdog reporter marks that it reported; building a large HTML report
// stays well inside it.
const reportedExitBoundMs = 5 * 60_000;
export const REPORTED_MARKER_VARIABLE = "PLAYWRIGHT_REPORTED_MARKER";
// Node 24 can stop inside process.exit() when a background compile job waits for a
// garbage collection while Node joins its worker threads (Node.js issue 64274, fixed
// upstream by pull request 66171, which no Node 24 release includes yet). Playwright
// ends its run with process.exit(), and hosted runs stalled there with only the main
// thread, one V8 worker and the inspector signal thread left (tk-112). These flags
// keep baseline and optimizing compilation on the main thread, so no compile job is
// waiting at exit. NODE_OPTIONS rejects them, so they go on the command line. Remove
// them once the Node 24 line includes the fix.
export const PLAYWRIGHT_NODE_FLAGS = Object.freeze([
	"--no-concurrent-sparkplug",
	"--no-concurrent-recompilation",
]);
const playwrightCliPath = createRequire(import.meta.url).resolve(
	"@playwright/test/cli",
);

/** Runs Playwright's test command on this Node with the exit-hang flags; the label
 * names the run in messages. */
export const createPlaywrightCommand = (playwrightArguments) => ({
	command: process.execPath,
	args: [
		...PLAYWRIGHT_NODE_FLAGS,
		playwrightCliPath,
		"test",
		...playwrightArguments,
	],
	label: ["playwright", "test", ...playwrightArguments].join(" "),
});

/** Which local stacks already have running containers before this run prepares. */
const readRunningLocalStacks = ({
	isRunning = isLocalSupabaseProjectRunning,
	readProjectId = readLocalSupabaseProjectId,
} = {}) => ({
	application: isRunning(
		readProjectId(
			resolve(repositoryRoot, applicationWorkdir, "supabase/config.toml"),
		),
		{ cwd: repositoryRoot },
	),
	api: isRunning(
		readProjectId(
			resolve(repositoryRoot, blendCalcAPIWorkdir, "supabase/config.toml"),
		),
		{ cwd: repositoryRoot },
	),
});

/** Runs one step and returns its exit code. A command that cannot start (for example,
 * a binary missing from the clean PATH) reports why instead of exiting silently, and a
 * step given `timeoutMs` is killed and reported once it runs past the limit. */
export const runCommand = (command, args, environment, { timeoutMs } = {}) => {
	const result = spawnSync(command, args, {
		cwd: repositoryRoot,
		env: environment,
		stdio: "inherit",
		...(timeoutMs ? { timeout: timeoutMs, killSignal: "SIGKILL" } : {}),
	});
	if (result.error?.code === "ETIMEDOUT")
		console.error(
			`${command} ${args.join(" ")} did not finish within ${Math.round(timeoutMs / 1000)} s and was stopped.`,
		);
	else if (result.error)
		console.error(`Could not run ${command}: ${result.error.message}`);
	return result.status ?? 1;
};

const readProcessText = (path) => {
	try {
		return readFileSync(path, "utf8").trim();
	} catch {
		return "";
	}
};

const listEntries = (path) => {
	try {
		return readdirSync(path).sort(
			(left, right) => Number(left) - Number(right),
		);
	} catch {
		return [];
	}
};

const describeOpenFile = (target) =>
	target.match(/^anon_inode:\[?([^\]]+)\]?$/)?.[1] ??
	target.match(/^(pipe|socket):/)?.[1] ??
	(target.startsWith("/") ? "file" : "unknown");

/** Summarizes what a running process is waiting on: its state, where each thread
 * sleeps in the kernel, its open handles by kind and its child processes. Reads
 * Linux /proc, which hosted runners provide. */
export const describeStuckProcess = (pid, { procRoot = "/proc" } = {}) => {
	const processRoot = join(procRoot, String(pid));
	if (!existsSync(processRoot))
		return "No /proc details are available for it on this system.";
	const state =
		readProcessText(join(processRoot, "status"))
			.split("\n")
			.find((line) => line.startsWith("State:"))
			?.replace("State:", "")
			.trim() || "unknown";
	const threads = listEntries(join(processRoot, "task")).map((threadId) => {
		const threadRoot = join(processRoot, "task", threadId);
		const name = readProcessText(join(threadRoot, "comm")) || threadId;
		const waitPoint = readProcessText(join(threadRoot, "wchan"));
		return `${name} ${waitPoint && waitPoint !== "0" ? `in ${waitPoint}` : "running"}`;
	});
	const openFiles = new Map();
	for (const descriptor of listEntries(join(processRoot, "fd"))) {
		let target = "";
		try {
			target = readlinkSync(join(processRoot, "fd", descriptor));
		} catch {}
		const kind = describeOpenFile(target);
		openFiles.set(kind, (openFiles.get(kind) ?? 0) + 1);
	}
	const openSummary = [...openFiles]
		.sort(
			([leftKind, leftCount], [rightKind, rightCount]) =>
				rightCount - leftCount || leftKind.localeCompare(rightKind),
		)
		.map(([kind, count]) => `${count} ${kind}`)
		.join(", ");
	const children = readProcessText(
		join(processRoot, "task", String(pid), "children"),
	)
		.split(/\s+/)
		.filter(Boolean)
		.map((childId) => {
			const name = readProcessText(join(procRoot, childId, "comm"));
			return name ? `${childId} (${name})` : childId;
		});
	return `State ${state}. Threads: ${threads.join("; ") || "unknown"}. Open: ${openSummary || "unknown"}. Child processes: ${children.join(", ") || "none"}.`;
};

/** Runs a command whose output goes straight to this process's output. Once it marks
 * that it reported, it must exit within `boundMs`; otherwise this records what it is
 * waiting on and stops it with a failure. A command that never reports is not bounded
 * here. */
export const runReportedCommand = (
	command,
	args,
	environment,
	{
		markerPath,
		label = [command, ...args].join(" "),
		boundMs = reportedExitBoundMs,
		pollMs = 5_000,
		describe = describeStuckProcess,
	},
) =>
	new Promise((resolveExitCode) => {
		rmSync(markerPath, { force: true });
		let reportedAt = null;
		let stopped = false;
		const child = spawn(command, args, {
			cwd: repositoryRoot,
			env: { ...environment, [REPORTED_MARKER_VARIABLE]: markerPath },
			stdio: "inherit",
		});
		const watch = setInterval(() => {
			if (reportedAt === null) {
				if (existsSync(markerPath)) reportedAt = Date.now();
				return;
			}
			if (Date.now() - reportedAt < boundMs) return;
			clearInterval(watch);
			stopped = true;
			console.error(
				`${label} reported its results but was still running ${Math.round(boundMs / 1000)} s later. ${describe(child.pid)} Stopping it with a failure.`,
			);
			child.kill("SIGKILL");
		}, pollMs);
		const finish = (exitCode) => {
			clearInterval(watch);
			rmSync(markerPath, { force: true });
			resolveExitCode(exitCode);
		};
		child.on("error", (error) => {
			console.error(`Could not run ${label}: ${error.message}`);
			finish(1);
		});
		child.on("exit", (code) => finish(stopped ? 1 : (code ?? 1)));
	});

const main = async (playwrightArguments = process.argv.slice(2)) => {
	const servicesToStop = selectServicesToStop({
		runningBefore: readRunningLocalStacks(),
	});
	const preparationEnvironment = createCleanProcessEnvironment({
		passthroughKeys: [],
		overrides: {
			...createLocalArtifactEnvironment(repositoryRoot, {}),
			BLENDCALC_RUNTIME_ENVIRONMENT: "test",
			NODE_OPTIONS: withNodeHeapLimit(process.env.NODE_OPTIONS),
			[RUNTIME_RUN_ID_VARIABLE]: createRuntimeRunId(),
		},
	});
	let exitCode = runCommand(
		"npm",
		["run", "test:e2e:prepare"],
		preparationEnvironment,
	);
	try {
		if (exitCode === 0) {
			const applicationSupabase = readLocalSupabaseEnvironment({
				cwd: repositoryRoot,
			});
			const blendCalcAPISupabase = startLocalSupabase({
				cwd: repositoryRoot,
				workdir: blendCalcAPIWorkdir,
			});
			const testEnvironment = parseEnv(
				readFileSync(resolve(repositoryRoot, ".env.test.local"), "utf8"),
			);
			const playwrightBaseUrl =
				process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5174";
			assertLoopbackUrl("PLAYWRIGHT_BASE_URL", playwrightBaseUrl);
			const environment = createSafeLocalApplicationEnvironment({
				runtimeEnvironment: "test",
				applicationUrl: "http://localhost:5174",
				applicationSupabase,
				blendCalcAPISupabase,
				additionalEnvironment: {
					...testEnvironment,
					BLENDCALC_RUNTIME_ENVIRONMENT: "test",
					PLAYWRIGHT_BASE_URL: playwrightBaseUrl,
					NODE_OPTIONS: withNodeHeapLimit(process.env.NODE_OPTIONS),
				},
				inheritedEnvironment: process.env,
				passthroughKeys: [
					"PLAYWRIGHT_ENFORCE_DURATION_BUDGETS",
					"PLAYWRIGHT_EXHAUSTIVE_MATRIX",
					"PLAYWRIGHT_PROGRESS_REPORTER",
					"PLAYWRIGHT_SKIP_WEB_SERVER",
					"PLAYWRIGHT_WORKERS",
				],
			});
			const playwright = createPlaywrightCommand(playwrightArguments);
			exitCode = await runReportedCommand(
				playwright.command,
				playwright.args,
				environment,
				{
					label: playwright.label,
					markerPath: join(
						tmpdir(),
						`blendcalc-playwright-reported-${process.pid}.json`,
					),
				},
			);
			// Marks the handoff from Playwright to teardown, so a run that stops making
			// progress shows whether Playwright or a stack stop is still running.
			console.log(`Playwright exited with code ${exitCode}.`);
		}
	} finally {
		// Stop only the services this run started. A stack that was already serving
		// review or another session keeps running, and the database manager stops
		// Colima only when this run's start owned it.
		if (servicesToStop.api) {
			console.log("Stopping the local blendCalcAPI stack this run started.");
			try {
				stopLocalSupabase({
					cwd: repositoryRoot,
					workdir: blendCalcAPIWorkdir,
					timeoutMs: stackStopTimeoutMs,
				});
			} catch (error) {
				console.error(error instanceof Error ? error.message : error);
				if (exitCode === 0) exitCode = 1;
			}
		} else {
			console.log(
				"Leaving the local blendCalcAPI stack running; it was already running before this verification run.",
			);
		}
		if (servicesToStop.application) {
			console.log(
				"Stopping the local application test stack this run started.",
			);
			const cleanupExitCode = runCommand(
				"node",
				["scripts/operations/database/manage_test_database.mjs", "stop"],
				preparationEnvironment,
				{ timeoutMs: stackStopTimeoutMs },
			);
			if (exitCode === 0 && cleanupExitCode !== 0) exitCode = cleanupExitCode;
		} else {
			console.log(
				"Leaving the local application test stack running; it was already running before this verification run.",
			);
		}
	}
	process.exitCode = exitCode;
};

const isMainModule = process.argv[1]
	? fileURLToPath(import.meta.url) === resolve(process.argv[1])
	: false;

if (isMainModule) await main();
