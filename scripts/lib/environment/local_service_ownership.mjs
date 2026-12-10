/**
 * Purpose: Decide which local services a verification run may stop. Records which
 * local Supabase projects were already running, binds the Colima ownership marker to
 * the process or run that started the VM, treats a marker whose owner has exited as
 * stale, and refuses to stop the VM while other containers run. Do not run directly;
 * this module is reusable script infrastructure.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createCleanProcessEnvironment } from "@rehearsal-db/core/process-environment";

/** Environment variable that ties a run's start and stop children together. */
export const RUNTIME_RUN_ID_VARIABLE = "BLENDCALC_LOCAL_RUNTIME_RUN_ID";

export const createRuntimeRunId = ({
	pid = process.pid,
	now = Date.now(),
} = {}) => `${pid}-${now.toString(36)}`;

const runDocker = (args, { cwd = process.cwd(), execute = spawnSync } = {}) => {
	const result = execute("docker", args, {
		cwd,
		encoding: "utf8",
		env: createCleanProcessEnvironment(),
		stdio: ["ignore", "pipe", "ignore"],
	});
	if (!result || result.error || result.status !== 0) return null;
	return String(result.stdout ?? "")
		.split("\n")
		.map((value) => value.trim())
		.filter(Boolean);
};

/** Names of every running container; empty when Docker is unavailable. */
export const listRunningContainers = (options = {}) =>
	runDocker(["ps", "--format", "{{.Names}}"], options) ?? [];

/** Whether the local Supabase CLI project currently has a running container. */
export const isLocalSupabaseProjectRunning = (projectId, options = {}) =>
	(
		runDocker(
			[
				"ps",
				"--filter",
				`label=com.supabase.cli.project=${projectId}`,
				"--format",
				"{{.ID}}",
			],
			options,
		) ?? []
	).length > 0;

/** The `project_id` of a local Supabase config file. */
export const readLocalSupabaseProjectId = (
	configPath,
	{ read = readFileSync } = {},
) => {
	const match = read(configPath, "utf8").match(
		/^\s*project_id\s*=\s*"([^"]+)"/m,
	);
	if (!match) {
		throw new Error(
			`Unable to determine the local Supabase project ID in ${configPath}.`,
		);
	}
	return match[1];
};

/**
 * Read the runtime ownership marker. A JSON marker names the owning process and run;
 * an older timestamp-only marker is reported as legacy so callers treat it as stale.
 */
export const readRuntimeOwnership = (
	path,
	{ read = readFileSync, exists = existsSync } = {},
) => {
	if (!exists(path)) return null;
	const text = read(path, "utf8").trim();
	if (text.startsWith("{")) {
		try {
			const parsed = JSON.parse(text);
			if (parsed && Number.isInteger(parsed.pid) && parsed.pid > 0) {
				return {
					pid: parsed.pid,
					runId:
						typeof parsed.runId === "string" && parsed.runId
							? parsed.runId
							: null,
					startedAt:
						typeof parsed.startedAt === "string" ? parsed.startedAt : null,
				};
			}
		} catch {
			// Fall through: an unreadable marker is stale.
		}
	}
	return { legacy: true };
};

export const writeRuntimeOwnership = (
	path,
	{ pid, runId = null, startedAt = new Date().toISOString() },
	{ write = writeFileSync, makeDirectory = mkdirSync } = {},
) => {
	makeDirectory(dirname(path), { recursive: true });
	write(path, `${JSON.stringify({ pid, runId, startedAt })}\n`, {
		mode: 0o600,
	});
};

export const isProcessAlive = (pid) => {
	if (!Number.isInteger(pid) || pid <= 0) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return error?.code === "EPERM";
	}
};

/**
 * Decide whether the current process may stop the shared container runtime. Only the
 * process or run that started Colima may stop it, and never while other containers
 * are still running. A marker whose owner is gone is stale: it is removed, and the VM
 * is left alone.
 */
export const decideRuntimeShutdown = ({
	marker,
	currentPid,
	currentRunId = null,
	ownerAlive = false,
	runningContainers = [],
}) => {
	if (!marker) {
		return {
			stopRuntime: false,
			removeMarker: false,
			reason: "no ownership marker exists",
		};
	}
	if (marker.legacy) {
		return {
			stopRuntime: false,
			removeMarker: true,
			reason: "the ownership marker predates run binding and is stale",
		};
	}
	const ownedByRun = Boolean(currentRunId) && marker.runId === currentRunId;
	const ownedByProcess = marker.pid === currentPid;
	if (!ownedByRun && !ownedByProcess) {
		if (ownerAlive) {
			return {
				stopRuntime: false,
				removeMarker: false,
				reason: `the runtime belongs to running process ${marker.pid}`,
			};
		}
		return {
			stopRuntime: false,
			removeMarker: true,
			reason: `the owning process ${marker.pid} has exited, so the marker is stale`,
		};
	}
	if (runningContainers.length > 0) {
		return {
			stopRuntime: false,
			removeMarker: true,
			reason: `other containers are still running (${runningContainers.join(", ")})`,
		};
	}
	return {
		stopRuntime: true,
		removeMarker: true,
		reason: "this run started the runtime and nothing else is using it",
	};
};

/** A verification run stops only the local services it started. */
export const selectServicesToStop = ({ runningBefore }) => ({
	application: !runningBefore.application,
	api: !runningBefore.api,
});
