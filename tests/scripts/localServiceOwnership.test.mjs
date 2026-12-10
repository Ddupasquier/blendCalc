import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	RUNTIME_RUN_ID_VARIABLE,
	createRuntimeRunId,
	decideRuntimeShutdown,
	isLocalSupabaseProjectRunning,
	isProcessAlive,
	listRunningContainers,
	readLocalSupabaseProjectId,
	readRuntimeOwnership,
	selectServicesToStop,
	writeRuntimeOwnership,
} from "../../scripts/lib/environment/local_service_ownership.mjs";

const roots = [];
afterEach(() => {
	for (const root of roots.splice(0))
		rmSync(root, { recursive: true, force: true });
});
const createRoot = () => {
	const root = mkdtempSync(join(tmpdir(), "blendcalc-service-ownership-"));
	roots.push(root);
	return root;
};

const stubDocker = (responses) => (command, args, options) => {
	expect(command).toBe("docker");
	expect(options.stdio).toEqual(["ignore", "pipe", "ignore"]);
	const key = args.join(" ");
	const response = responses[key];
	if (response === undefined) return { status: 1, stdout: "" };
	return { status: 0, stdout: response };
};

describe("verification runs stop only the services they started", () => {
	it("stops both stacks when nothing was running before the run", () => {
		expect(
			selectServicesToStop({
				runningBefore: { application: false, api: false },
			}),
		).toEqual({ application: true, api: true });
	});

	it("leaves an already running stack alone and stops only the one it started", () => {
		expect(
			selectServicesToStop({
				runningBefore: { application: true, api: false },
			}),
		).toEqual({ application: false, api: true });
		expect(
			selectServicesToStop({
				runningBefore: { application: true, api: true },
			}),
		).toEqual({ application: false, api: false });
	});

	it("detects a running Supabase project through its CLI container label", () => {
		const execute = stubDocker({
			"ps --filter label=com.supabase.cli.project=blendcalc --format {{.ID}}":
				"abc123\n",
			"ps --filter label=com.supabase.cli.project=blendCalcAPI --format {{.ID}}":
				"\n",
		});
		expect(
			isLocalSupabaseProjectRunning("blendcalc", { cwd: "/tmp", execute }),
		).toBe(true);
		expect(
			isLocalSupabaseProjectRunning("blendCalcAPI", { cwd: "/tmp", execute }),
		).toBe(false);
	});

	it("treats an unavailable Docker runtime as nothing running", () => {
		const execute = () => ({ status: 1, stdout: "", error: new Error("down") });
		expect(isLocalSupabaseProjectRunning("blendcalc", { execute })).toBe(false);
		expect(listRunningContainers({ execute })).toEqual([]);
	});

	it("lists running containers by name", () => {
		const execute = stubDocker({
			"ps --format {{.Names}}": "supabase_db_blendcalc\nother_project_db\n",
		});
		expect(listRunningContainers({ execute })).toEqual([
			"supabase_db_blendcalc",
			"other_project_db",
		]);
	});

	it("reads the project id from a local Supabase config", () => {
		expect(
			readLocalSupabaseProjectId("config.toml", {
				read: () => '# comment\nproject_id = "blendCalcAPI"\n[api]\n',
			}),
		).toBe("blendCalcAPI");
		expect(() =>
			readLocalSupabaseProjectId("config.toml", { read: () => "[api]\n" }),
		).toThrow(/project ID/);
	});
});

describe("runtime ownership marker", () => {
	it("records the owning process and run id with owner-only permissions", () => {
		const root = createRoot();
		const path = join(root, ".cache", "test-database-runtime-owner");
		writeRuntimeOwnership(path, {
			pid: 4242,
			runId: "4242-abc",
			startedAt: "2026-12-10T22:00:00.000Z",
		});
		expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
			pid: 4242,
			runId: "4242-abc",
			startedAt: "2026-12-10T22:00:00.000Z",
		});
		expect(statSync(path).mode & 0o777).toBe(0o600);
		expect(readRuntimeOwnership(path)).toEqual({
			pid: 4242,
			runId: "4242-abc",
			startedAt: "2026-12-10T22:00:00.000Z",
		});
	});

	it("reports a missing marker as null and an older timestamp marker as legacy", () => {
		const root = createRoot();
		expect(readRuntimeOwnership(join(root, "absent"))).toBeNull();
		expect(
			readRuntimeOwnership("marker", {
				exists: () => true,
				read: () => "2026-12-05T13:17:56.000Z\n",
			}),
		).toEqual({ legacy: true });
		expect(
			readRuntimeOwnership("marker", {
				exists: () => true,
				read: () => '{"pid": "not-a-pid"}',
			}),
		).toEqual({ legacy: true });
	});

	it("builds run ids from the process and time and names the shared variable", () => {
		expect(createRuntimeRunId({ pid: 77, now: 1_000 })).toBe("77-rs");
		expect(RUNTIME_RUN_ID_VARIABLE).toBe("BLENDCALC_LOCAL_RUNTIME_RUN_ID");
	});

	it("knows the current process is alive and an impossible pid is not", () => {
		expect(isProcessAlive(process.pid)).toBe(true);
		expect(isProcessAlive(0)).toBe(false);
		expect(isProcessAlive(2 ** 22 - 1)).toBe(false);
	});
});

describe("shared container runtime shutdown", () => {
	const marker = {
		pid: 1000,
		runId: "1000-run",
		startedAt: "2026-12-10T22:00:00.000Z",
	};

	it("stops the runtime for the run that started it when nothing else runs", () => {
		expect(
			decideRuntimeShutdown({
				marker,
				currentPid: 2000,
				currentRunId: "1000-run",
				ownerAlive: false,
				runningContainers: [],
			}),
		).toMatchObject({ stopRuntime: true, removeMarker: true });
		expect(
			decideRuntimeShutdown({
				marker,
				currentPid: 1000,
				currentRunId: null,
				ownerAlive: true,
				runningContainers: [],
			}),
		).toMatchObject({ stopRuntime: true, removeMarker: true });
	});

	it("never stops the runtime while other containers are still running", () => {
		const decision = decideRuntimeShutdown({
			marker,
			currentPid: 2000,
			currentRunId: "1000-run",
			ownerAlive: false,
			runningContainers: ["supabase_db_blendCalcAPI", "other_project"],
		});
		expect(decision).toMatchObject({ stopRuntime: false, removeMarker: true });
		expect(decision.reason).toContain("other_project");
	});

	it("treats a marker whose owner has exited as stale instead of permission", () => {
		expect(
			decideRuntimeShutdown({
				marker,
				currentPid: 3000,
				currentRunId: "3000-other",
				ownerAlive: false,
				runningContainers: ["other_project"],
			}),
		).toMatchObject({ stopRuntime: false, removeMarker: true });
		expect(
			decideRuntimeShutdown({
				marker: { legacy: true },
				currentPid: 3000,
				currentRunId: null,
				ownerAlive: false,
				runningContainers: [],
			}),
		).toMatchObject({ stopRuntime: false, removeMarker: true });
	});

	it("leaves a runtime owned by another live run untouched", () => {
		expect(
			decideRuntimeShutdown({
				marker,
				currentPid: 3000,
				currentRunId: "3000-other",
				ownerAlive: true,
				runningContainers: [],
			}),
		).toMatchObject({ stopRuntime: false, removeMarker: false });
		expect(
			decideRuntimeShutdown({
				marker: null,
				currentPid: 3000,
				currentRunId: null,
			}),
		).toMatchObject({ stopRuntime: false, removeMarker: false });
	});
});

describe("maintained scripts use the shared ownership decisions", () => {
	const manager = readFileSync(
		"scripts/operations/database/manage_test_database.mjs",
		"utf8",
	);
	const runner = readFileSync(
		"scripts/operations/quality/run_browser_verification.mjs",
		"utf8",
	);

	it("binds the Colima marker to its starting run and decides every stop through it", () => {
		expect(manager).toContain("writeRuntimeOwnership(runtimeOwnershipPath, {");
		expect(manager).toContain(
			"runId: process.env[RUNTIME_RUN_ID_VARIABLE] || null,",
		);
		expect(manager).toContain("const decision = decideRuntimeShutdown({");
		expect(manager).toContain(
			"runningContainers: listRunningContainers({ cwd: repositoryRoot }),",
		);
		expect(manager).toContain("if (decision.stopRuntime) {");
		expect(manager).not.toContain("existsSync(runtimeOwnershipPath) &&");
	});

	it("records running stacks before preparing and stops only what it started", () => {
		const detectionIndex = runner.indexOf(
			"runningBefore: readRunningLocalStacks()",
		);
		const prepareIndex = runner.indexOf('["run", "test:e2e:prepare"]');
		expect(detectionIndex).toBeGreaterThan(-1);
		expect(detectionIndex).toBeLessThan(prepareIndex);
		expect(runner).toContain(
			"[RUNTIME_RUN_ID_VARIABLE]: createRuntimeRunId(),",
		);
		expect(runner).toContain("if (servicesToStop.api) {");
		expect(runner).toContain("if (servicesToStop.application) {");
		expect(runner.match(/stopLocalSupabase\(/g)).toHaveLength(1);
	});
});
