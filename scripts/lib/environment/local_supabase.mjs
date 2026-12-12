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
 * canonical source never reach a local stack.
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
	});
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
	{ cwd = process.cwd(), environment = {} } = {},
) =>
	spawnSync(command, args, {
		cwd,
		env: createCleanProcessEnvironment({ overrides: environment }),
		stdio: "ignore",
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
	runLocalCommand("supabase", startArguments, {
		capture: true,
		cwd,
		environment,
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

export const stopLocalSupabase = ({ cwd, workdir, environment = {} } = {}) => {
	if (!localCommandSucceeds("docker", ["info"], { cwd })) return;
	runLocalCommand("supabase", withWorkdir(["stop"], workdir), {
		cwd,
		environment,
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
