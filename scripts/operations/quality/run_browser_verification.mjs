/**
 * Purpose: Prepare, run, and always clean up a bounded Playwright verification pass.
 * The run records which local stacks were already running before it prepared and
 * stops only the services it started; Colima stops only through the same run.
 * Run: `npm run test:e2e` or another maintained `test:e2e*` npm command.
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "dotenv";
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
 * a binary missing from the clean PATH) reports why instead of exiting silently. */
export const runCommand = (command, args, environment) => {
	const result = spawnSync(command, args, {
		cwd: repositoryRoot,
		env: environment,
		stdio: "inherit",
	});
	if (result.error)
		console.error(`Could not run ${command}: ${result.error.message}`);
	return result.status ?? 1;
};

const main = (playwrightArguments = process.argv.slice(2)) => {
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
			const testEnvironment = parse(
				readFileSync(resolve(repositoryRoot, ".env.test.local")),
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
			exitCode = runCommand(
				"playwright",
				["test", ...playwrightArguments],
				environment,
			);
		}
	} finally {
		// Stop only the services this run started. A stack that was already serving
		// review or another session keeps running, and the database manager stops
		// Colima only when this run's start owned it.
		if (servicesToStop.api) {
			try {
				stopLocalSupabase({
					cwd: repositoryRoot,
					workdir: blendCalcAPIWorkdir,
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
			const cleanupExitCode = runCommand(
				"node",
				["scripts/operations/database/manage_test_database.mjs", "stop"],
				preparationEnvironment,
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

if (isMainModule) main();
