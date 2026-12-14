import { writeFileSync } from "node:fs";
import type { FullResult, Reporter } from "@playwright/test/reporter";

// After printing its summary, Playwright finishes the remaining reports and exits.
// Hosted runs have sometimes stayed alive after the summary until the job limit
// (tk-112). This bound turns that idle time into a visible failure that names what
// still holds the process open, so the next occurrence shows the cause. A hang that
// blocks the event loop also stops this timer, so the reporter also marks when
// Playwright reported, and the browser verification wrapper bounds the exit from
// outside the process.
const defaultBoundMilliseconds = 3 * 60_000;

type ExitWatchdogOptions = {
	boundMilliseconds?: number;
	exit?: (code: number) => void;
	report?: (message: string) => void;
	describeResources?: () => string;
	/** Where to mark that Playwright reported; set by the verification wrapper. */
	markerPath?: string;
};

/** Counts the handles and requests still keeping the event loop alive, by type. */
export const describeOpenResources = (
	resources: readonly string[] = process.getActiveResourcesInfo(),
) => {
	const counts = new Map<string, number>();
	for (const resource of resources)
		counts.set(resource, (counts.get(resource) ?? 0) + 1);
	return (
		[...counts]
			.sort(([, left], [, right]) => right - left)
			.map(([resource, count]) => `${count} ${resource}`)
			.join(", ") || "nothing"
	);
};

class ExitWatchdogReporter implements Reporter {
	private phase = "running tests";
	private readonly boundMilliseconds: number;
	private readonly exit: (code: number) => void;
	private readonly report: (message: string) => void;
	private readonly describeResources: () => string;
	private readonly markerPath: string | undefined;

	constructor({
		boundMilliseconds = defaultBoundMilliseconds,
		exit = (code) => process.exit(code),
		report = (message) => console.error(message),
		describeResources = () => describeOpenResources(),
		markerPath = process.env.PLAYWRIGHT_REPORTED_MARKER,
	}: ExitWatchdogOptions = {}) {
		this.boundMilliseconds = boundMilliseconds;
		this.exit = exit;
		this.report = report;
		this.describeResources = describeResources;
		this.markerPath = markerPath;
	}

	printsToStdio() {
		return false;
	}

	// Listed first, so this runs before the other reporters finish and its onExit
	// runs only after every reporter's onEnd has returned.
	onEnd(result: FullResult) {
		this.phase = "finishing the reports";
		this.markReported(result);
		const timer = setTimeout(() => {
			this.report(
				`Playwright reported "${result.status}" but was still running ${Math.round(this.boundMilliseconds / 1_000)} s later while ${this.phase}. Still open: ${this.describeResources()}. Stopping it with a failure.`,
			);
			this.exit(1);
		}, this.boundMilliseconds);
		// A normal exit never waits for the bound.
		timer.unref();
	}

	private markReported(result: FullResult) {
		if (!this.markerPath) return;
		try {
			writeFileSync(
				this.markerPath,
				JSON.stringify({ pid: process.pid, status: result.status }),
			);
		} catch (error) {
			this.report(
				`Could not mark that Playwright reported: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	}

	async onExit() {
		this.phase = "closing after the reports";
	}
}

export default ExitWatchdogReporter;
