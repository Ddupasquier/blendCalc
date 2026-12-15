import { spawnSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	createPlaywrightCommand,
	describeStuckProcess,
	runCommand,
	runReportedCommand,
} from "../../scripts/operations/quality/run_browser_verification.mjs";

const temporaryDirectories = [];
const createTemporaryDirectory = (prefix) => {
	const directory = mkdtempSync(join(tmpdir(), prefix));
	temporaryDirectories.push(directory);
	return directory;
};
const markReported =
	'require("node:fs").writeFileSync(process.env.PLAYWRIGHT_REPORTED_MARKER, "{}");';

afterEach(() => {
	vi.restoreAllMocks();
	for (const directory of temporaryDirectories.splice(0))
		rmSync(directory, { recursive: true, force: true });
});

describe("browser verification runner commands", () => {
	it("reports a command that cannot start and returns a failing exit code", () => {
		const report = vi.spyOn(console, "error").mockImplementation(() => {});

		const exitCode = runCommand("blendcalc-missing-command", ["test"], {
			PATH: "",
		});

		expect(exitCode).not.toBe(0);
		expect(report).toHaveBeenCalledTimes(1);
		const [message] = report.mock.calls[0];
		expect(message).toContain("blendcalc-missing-command");
		expect(message).toContain("ENOENT");
	});

	it("returns the exit code of a command that starts", () => {
		const report = vi.spyOn(console, "error").mockImplementation(() => {});

		expect(
			runCommand(process.execPath, ["-e", "process.exitCode = 3"], {}),
		).toBe(3);
		expect(runCommand(process.execPath, ["-e", ""], {})).toBe(0);
		expect(report).not.toHaveBeenCalled();
	});

	it("stops and reports a step that runs past its time limit", () => {
		const report = vi.spyOn(console, "error").mockImplementation(() => {});
		const startedAt = Date.now();

		const exitCode = runCommand(
			process.execPath,
			["-e", "setTimeout(() => {}, 30_000)"],
			{},
			{ timeoutMs: 1_000 },
		);

		expect(exitCode).not.toBe(0);
		expect(Date.now() - startedAt).toBeLessThan(10_000);
		expect(report).toHaveBeenCalledTimes(1);
		expect(report.mock.calls[0][0]).toContain(
			"did not finish within 1 s and was stopped",
		);
	});
});

describe("Playwright command", () => {
	it("runs the Playwright CLI on this Node with background compilation off", () => {
		const { command, args, label } = createPlaywrightCommand([
			"--project=desktop-webkit",
			"--grep=@smoke",
		]);

		expect(command).toBe(process.execPath);
		expect(args.slice(0, 2)).toEqual([
			"--no-concurrent-sparkplug",
			"--no-concurrent-recompilation",
		]);
		expect(args[2]).toMatch(/@playwright[\\/]test[\\/]cli\.js$/);
		expect(args.slice(3)).toEqual([
			"test",
			"--project=desktop-webkit",
			"--grep=@smoke",
		]);
		expect(label).toBe(
			"playwright test --project=desktop-webkit --grep=@smoke",
		);
	});

	it("starts Playwright with flags this Node accepts", () => {
		const { command, args } = createPlaywrightCommand([]);

		// Node refuses an unknown V8 flag before running anything, so printing the
		// version proves the flags and the CLI path without starting a test run.
		const result = spawnSync(command, [...args.slice(0, 3), "--version"], {
			encoding: "utf8",
		});

		expect(result.status, result.stderr).toBe(0);
		expect(result.stdout).toMatch(/^Version \d+\.\d+\.\d+/);
	});
});

describe("reported Playwright exit bound", () => {
	const runScript = (script, options = {}) =>
		runReportedCommand(
			process.execPath,
			["-e", script],
			{},
			{
				markerPath: join(
					createTemporaryDirectory("blendcalc-reported-"),
					"reported.json",
				),
				boundMs: 1_000,
				pollMs: 50,
				describe: () => "State S (sleeping).",
				...options,
			},
		);

	it("stops a command that is still running after it reports and says what it waits on", async () => {
		const report = vi.spyOn(console, "error").mockImplementation(() => {});
		const startedAt = Date.now();

		const exitCode = await runScript(
			`${markReported} setInterval(() => {}, 1_000);`,
			{ label: "playwright test --grep=@smoke" },
		);

		expect(exitCode).toBe(1);
		expect(Date.now() - startedAt).toBeLessThan(10_000);
		expect(report).toHaveBeenCalledTimes(1);
		expect(report.mock.calls[0][0]).toBe(
			"playwright test --grep=@smoke reported its results but was still running 1 s later. State S (sleeping). Stopping it with a failure.",
		);
	});

	it("returns the exit code of a command that exits after it reports", async () => {
		const report = vi.spyOn(console, "error").mockImplementation(() => {});

		expect(await runScript(`${markReported} process.exitCode = 3;`)).toBe(3);
		expect(await runScript(markReported)).toBe(0);
		expect(report).not.toHaveBeenCalled();
	});

	it("leaves a command that has not reported to its own limits", async () => {
		const report = vi.spyOn(console, "error").mockImplementation(() => {});

		expect(await runScript("setTimeout(() => {}, 1_500);")).toBe(0);
		expect(report).not.toHaveBeenCalled();
	});

	it("reports a command that cannot start", async () => {
		const report = vi.spyOn(console, "error").mockImplementation(() => {});

		const exitCode = await runReportedCommand(
			"blendcalc-missing-command",
			[],
			{ PATH: "" },
			{
				markerPath: join(
					createTemporaryDirectory("blendcalc-reported-"),
					"reported.json",
				),
				pollMs: 50,
			},
		);

		expect(exitCode).toBe(1);
		expect(report.mock.calls[0][0]).toContain("blendcalc-missing-command");
	});
});

describe("stuck process summary", () => {
	it("names the state, each thread's wait point, open handles and children", () => {
		const procRoot = createTemporaryDirectory("blendcalc-proc-");
		const processRoot = join(procRoot, "4242");
		for (const threadId of ["4242", "4250"])
			mkdirSync(join(processRoot, "task", threadId), { recursive: true });
		mkdirSync(join(processRoot, "fd"), { recursive: true });
		mkdirSync(join(procRoot, "4300"), { recursive: true });
		writeFileSync(
			join(processRoot, "status"),
			"Name:\tnode\nState:\tS (sleeping)\n",
		);
		writeFileSync(join(processRoot, "task", "4242", "comm"), "MainThread\n");
		writeFileSync(join(processRoot, "task", "4242", "wchan"), "pipe_write");
		writeFileSync(join(processRoot, "task", "4242", "children"), "4300 ");
		writeFileSync(join(processRoot, "task", "4250", "comm"), "libuv-worker\n");
		writeFileSync(join(processRoot, "task", "4250", "wchan"), "0");
		writeFileSync(join(procRoot, "4300", "comm"), "chrome\n");
		symlinkSync("/dev/null", join(processRoot, "fd", "0"));
		symlinkSync("pipe:[123]", join(processRoot, "fd", "1"));
		symlinkSync("pipe:[124]", join(processRoot, "fd", "2"));
		symlinkSync("anon_inode:[eventpoll]", join(processRoot, "fd", "3"));

		expect(describeStuckProcess(4242, { procRoot })).toBe(
			"State S (sleeping). Threads: MainThread in pipe_write; libuv-worker running. Open: 2 pipe, 1 eventpoll, 1 file. Child processes: 4300 (chrome).",
		);
	});

	it("says when /proc details are unavailable", () => {
		expect(
			describeStuckProcess(4242, {
				procRoot: join(tmpdir(), "blendcalc-missing-proc"),
			}),
		).toBe("No /proc details are available for it on this system.");
	});
});
