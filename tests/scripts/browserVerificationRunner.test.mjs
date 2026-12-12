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
});
