/**
 * Purpose: Start and inspect local-only Supabase workdirs without inheriting hosted
 * credentials. Do not run directly; this module is reusable script infrastructure.
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { createCleanProcessEnvironment } from "@rehearsal-db/core/process-environment";
import { localSupabaseCommandArguments } from "./local_supabase_workdir.mjs";

const requireFromScripts = createRequire(import.meta.url);

/**
 * Returns the entry point of the Supabase CLI locked in package.json. Local commands
 * run it with the current Node.js instead of resolving `supabase` through PATH, so a
 * separately installed CLI never starts a workdir with another version and image set.
 */
const resolvePinnedSupabaseCli = () => {
	let manifestPath;
	try {
		manifestPath = requireFromScripts.resolve("supabase/package.json");
	} catch (error) {
		if (error?.code !== "MODULE_NOT_FOUND") throw error;
		throw new Error(
			"The Supabase CLI locked in package.json is not installed. Run npm install, then rerun the command.",
			{ cause: error },
		);
	}
	const { bin } = JSON.parse(readFileSync(manifestPath, "utf8"));
	const entryPoint = typeof bin === "string" ? bin : bin?.supabase;
	if (!entryPoint)
		throw new Error(
			"The installed supabase package does not declare its CLI entry point.",
		);
	return join(dirname(manifestPath), entryPoint);
};

export const assertLocalConfigurationChangeSafe = (
	projectId,
	cwd,
	execute = spawnSync,
) => {
	const result = execute(
		"docker",
		[
			"ps",
			"--filter",
			`label=com.supabase.cli.project=${projectId}`,
			"--format",
			"{{.ID}}",
		],
		{
			cwd,
			encoding: "utf8",
			env: createCleanProcessEnvironment(),
			stdio: ["ignore", "pipe", "pipe"],
		},
	);
	if (result.error || result.status !== 0 || result.stdout.trim()) {
		throw new Error(
			"Stop the owned local stack before changing its config or email templates; no running state was changed.",
		);
	}
};

export const parseSupabaseStatusEnvironment = (output) => {
	const values = {};
	for (const line of output.split("\n")) {
		const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
		if (!match) continue;
		let value = match[2].trim();
		if (value.startsWith('"') && value.endsWith('"')) value = JSON.parse(value);
		values[match[1]] = value;
	}
	return values;
};

/**
 * Runs one local command in a clean environment and returns its stdout. Supabase
 * commands pass the hosted-link guard, then run the CLI locked in package.json from
 * the staged workdir. The CLI parses supabase/.env files under its working directory
 * whatever --workdir says, and staging never copies them, so environment files in
 * canonical source never reach a local stack. With `timeoutMs`, a command that is
 * still running at the limit is killed and reported instead of blocking forever.
 */
export const runLocalCommand = (
	command,
	args,
	{
		capture = false,
		cwd = process.cwd(),
		input,
		environment = {},
		maxBuffer = 16 * 1024 * 1024,
		timeoutMs,
	} = {},
) => {
	if (command === "supabase")
		args = localSupabaseCommandArguments(args, {
			cwd,
			assertConfigurationChangeSafe: (projectId) =>
				assertLocalConfigurationChangeSafe(projectId, cwd),
		});
	const [executable, executableArguments, workingDirectory] =
		command === "supabase"
			? [
					process.execPath,
					[resolvePinnedSupabaseCli(), ...args],
					args[args.indexOf("--workdir") + 1],
				]
			: [command, args, cwd];
	const shouldPipe = capture || input !== undefined;
	const result = spawnSync(executable, executableArguments, {
		cwd: workingDirectory,
		encoding: "utf8",
		env: createCleanProcessEnvironment({ overrides: environment }),
		input,
		maxBuffer,
		stdio: shouldPipe ? ["pipe", "pipe", "pipe"] : "inherit",
		...(timeoutMs ? { timeout: timeoutMs, killSignal: "SIGKILL" } : {}),
	});
	if (result.error?.code === "ETIMEDOUT")
		throw new Error(
			`${command} ${args.join(" ")} did not finish within ${Math.round(timeoutMs / 1000)} s and was stopped.`,
		);
	if (result.error) throw result.error;
	if (result.status !== 0) {
		const detail = [result.stdout, result.stderr]
			.filter(Boolean)
			.join("\n")
			.trim();
		throw new Error(
			`${command} ${args.join(" ")} failed${detail ? `:\n${detail}` : "."}`,
		);
	}
	return result.stdout ?? "";
};

const localCommandSucceeds = (
	command,
	args,
	{ cwd = process.cwd(), environment = {}, timeoutMs } = {},
) =>
	spawnSync(command, args, {
		cwd,
		env: createCleanProcessEnvironment({ overrides: environment }),
		stdio: "ignore",
		...(timeoutMs ? { timeout: timeoutMs, killSignal: "SIGKILL" } : {}),
	}).status === 0;

const ensureLocalContainerRuntime = ({ cwd = process.cwd() } = {}) => {
	if (localCommandSucceeds("docker", ["info"], { cwd })) return;
	if (localCommandSucceeds("colima", ["version"], { cwd })) {
		runLocalCommand(
			"colima",
			["start", "--cpu", "4", "--memory", "4", "--disk", "40"],
			{ cwd },
		);
	}
	if (!localCommandSucceeds("docker", ["info"], { cwd })) {
		throw new Error(
			"A local Docker-compatible runtime is required. Install Docker or Colima, then rerun the command.",
		);
	}
};

const withWorkdir = (args, workdir) =>
	workdir ? [...args, "--workdir", workdir] : args;

export const readLocalSupabaseEnvironment = ({
	cwd,
	workdir,
	environment = {},
} = {}) => {
	const output = runLocalCommand(
		"supabase",
		withWorkdir(["status", "-o", "env"], workdir),
		{ capture: true, cwd, environment },
	);
	const values = parseSupabaseStatusEnvironment(output);
	const localEnvironment = {
		apiUrl: values.API_URL,
		publishableKey: values.PUBLISHABLE_KEY ?? values.ANON_KEY,
		serviceRoleKey: values.SERVICE_ROLE_KEY ?? values.SECRET_KEY,
		studioUrl: values.STUDIO_URL,
	};
	for (const [label, value] of [
		["API URL", localEnvironment.apiUrl],
		["publishable key", localEnvironment.publishableKey],
		["service-role key", localEnvironment.serviceRoleKey],
	]) {
		if (!value) throw new Error(`Local Supabase status omitted its ${label}.`);
	}
	const hostname = new URL(localEnvironment.apiUrl).hostname;
	if (!["127.0.0.1", "::1", "localhost"].includes(hostname)) {
		throw new Error("Refusing to use a non-loopback Supabase status target.");
	}
	return localEnvironment;
};

/**
 * Image pulls on shared CI runners can hit the public registry's rate limit, and Docker
 * can still hold the ports of a stack that just stopped. Only these `supabase start`
 * failures are retried; any other failure is real and surfaces at once.
 */
const TRANSIENT_LOCAL_SUPABASE_START_FAILURE =
	/Rate exceeded|toomanyrequests|address already in use|port is already allocated|TLS handshake timeout|i\/o timeout|connection reset by peer/i;
export const LOCAL_SUPABASE_START_ATTEMPTS = 3;
/** The wait before the next attempt is this many seconds times the failed attempt. */
const LOCAL_SUPABASE_START_RETRY_DELAY_SECONDS = 30;

const waitSynchronously = (milliseconds) => {
	Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
};

/**
 * Runs `start`, retrying transient registry and port failures up to
 * LOCAL_SUPABASE_START_ATTEMPTS times in all. `stop` clears the partial stack before
 * each retry, because the containers a failed start leaves behind keep its ports bound.
 */
export const startLocalSupabaseStackWithRetry = ({
	start,
	stop,
	wait = waitSynchronously,
	warn = console.warn,
}) => {
	for (let attempt = 1; ; attempt += 1) {
		try {
			return start();
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			if (
				attempt >= LOCAL_SUPABASE_START_ATTEMPTS ||
				!TRANSIENT_LOCAL_SUPABASE_START_FAILURE.test(message)
			)
				throw error;
			const delaySeconds = LOCAL_SUPABASE_START_RETRY_DELAY_SECONDS * attempt;
			warn(
				`supabase start hit a transient registry or port failure (attempt ${attempt} of ${LOCAL_SUPABASE_START_ATTEMPTS}); retrying in ${delaySeconds}s.`,
			);
			try {
				stop();
			} catch {
				// Nothing was left running to stop.
			}
			wait(delaySeconds * 1000);
		}
	}
};

export const startLocalSupabase = ({
	cwd,
	workdir,
	exclude = [],
	environment = {},
	applyMigrations = true,
} = {}) => {
	ensureLocalContainerRuntime({ cwd });
	const startArguments = withWorkdir(
		["start", ...(exclude.length ? ["--exclude", exclude.join(",")] : [])],
		workdir,
	);
	startLocalSupabaseStackWithRetry({
		start: () =>
			runLocalCommand("supabase", startArguments, {
				capture: true,
				cwd,
				environment,
			}),
		stop: () =>
			runLocalCommand("supabase", withWorkdir(["stop"], workdir), {
				capture: true,
				cwd,
				environment,
			}),
	});
	if (applyMigrations) {
		runLocalCommand(
			"supabase",
			withWorkdir(["migration", "up", "--local"], workdir),
			{ capture: true, cwd, environment },
		);
	}
	return readLocalSupabaseEnvironment({ cwd, workdir, environment });
};

/** Stops one local stack. `timeoutMs` bounds both the Docker probe and the stop. */
export const stopLocalSupabase = ({
	cwd,
	workdir,
	environment = {},
	timeoutMs,
} = {}) => {
	if (!localCommandSucceeds("docker", ["info"], { cwd, timeoutMs })) return;
	runLocalCommand("supabase", withWorkdir(["stop"], workdir), {
		cwd,
		environment,
		timeoutMs,
	});
};

export const removeLocalSupabaseProjectResources = ({
	cwd = process.cwd(),
	projectId,
} = {}) => {
	if (!/^[a-z0-9][a-z0-9-]{1,62}$/u.test(projectId ?? "")) {
		throw new Error(
			"Refusing to remove local Supabase resources without an exact safe project id.",
		);
	}
	const label = `com.supabase.cli.project=${projectId}`;
	const list = (resource, format) =>
		runLocalCommand(
			"docker",
			[resource, "ls", "--filter", `label=${label}`, "--format", format],
			{ capture: true, cwd },
		)
			.split("\n")
			.map((value) => value.trim())
			.filter(Boolean);
	const containers = runLocalCommand(
		"docker",
		["ps", "--all", "--filter", `label=${label}`, "--format", "{{.ID}}"],
		{ capture: true, cwd },
	)
		.split("\n")
		.map((value) => value.trim())
		.filter(Boolean);
	if (containers.length) {
		runLocalCommand("docker", ["rm", "--force", ...containers], {
			capture: true,
			cwd,
		});
	}
	const volumes = list("volume", "{{.Name}}");
	if (volumes.length) {
		runLocalCommand("docker", ["volume", "rm", "--force", ...volumes], {
			capture: true,
			cwd,
		});
	}
	const networks = list("network", "{{.ID}}");
	if (networks.length) {
		runLocalCommand("docker", ["network", "rm", ...networks], {
			capture: true,
			cwd,
		});
	}
};
