import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FullResult } from "@playwright/test/reporter";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExitWatchdogReporter, {
	describeOpenResources,
} from "../e2e/support/exitWatchdogReporter";

const passedRun = { status: "passed" } as FullResult;

const createWatchdog = () => {
	const exit = vi.fn();
	const report = vi.fn();
	const reporter = new ExitWatchdogReporter({
		boundMilliseconds: 1_000,
		exit,
		report,
		describeResources: () => "1 ProcessWrap",
	});
	return { exit, report, reporter };
};

describe("Playwright exit watchdog", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("stops a run that is still alive after the bound and names what is open", () => {
		const { exit, report, reporter } = createWatchdog();

		reporter.onEnd(passedRun);
		vi.advanceTimersByTime(999);
		expect(exit).not.toHaveBeenCalled();

		vi.advanceTimersByTime(1);
		expect(exit).toHaveBeenCalledWith(1);
		expect(report).toHaveBeenCalledWith(
			'Playwright reported "passed" but was still running 1 s later while finishing the reports. Still open: 1 ProcessWrap. Stopping it with a failure.',
		);
	});

	it("names the closing phase once every reporter has finished", async () => {
		const { exit, report, reporter } = createWatchdog();

		reporter.onEnd(passedRun);
		await reporter.onExit();
		vi.advanceTimersByTime(1_000);

		expect(exit).toHaveBeenCalledWith(1);
		expect(report.mock.calls[0]?.[0]).toContain(
			"while closing after the reports",
		);
	});

	it("waits for Playwright to report before arming", () => {
		const { exit } = createWatchdog();
		vi.advanceTimersByTime(10_000);
		expect(exit).not.toHaveBeenCalled();
	});

	it("marks that Playwright reported so the wrapper can bound its exit", () => {
		const directory = mkdtempSync(join(tmpdir(), "blendcalc-reported-"));
		const markerPath = join(directory, "reported.json");
		try {
			const reporter = new ExitWatchdogReporter({
				exit: vi.fn(),
				report: vi.fn(),
				markerPath,
			});
			reporter.onEnd(passedRun);
			expect(JSON.parse(readFileSync(markerPath, "utf8"))).toEqual({
				pid: process.pid,
				status: "passed",
			});
		} finally {
			rmSync(directory, { recursive: true, force: true });
		}
	});

	it("summarizes open resources by type, most common first", () => {
		expect(
			describeOpenResources(["Timeout", "ProcessWrap", "Timeout", "PipeWrap"]),
		).toBe("2 Timeout, 1 ProcessWrap, 1 PipeWrap");
		expect(describeOpenResources([])).toBe("nothing");
	});
});
