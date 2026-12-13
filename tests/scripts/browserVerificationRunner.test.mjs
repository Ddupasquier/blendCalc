import { afterEach, describe, expect, it, vi } from "vitest";
import { runCommand } from "../../scripts/operations/quality/run_browser_verification.mjs";

afterEach(() => {
	vi.restoreAllMocks();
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
