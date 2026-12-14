import type { FullResult, Reporter } from "@playwright/test/reporter";

// After printing its summary, Playwright finishes the remaining reports and exits.
// Hosted runs have sometimes stayed alive after the summary until the job limit
// (tk-112). This bound turns that idle time into a visible failure that names what
// still holds the process open, so the next occurrence shows the cause.
const defaultBoundMilliseconds = 3 * 60_000;

type ExitWatchdogOptions = {
	boundMilliseconds?: number;
	exit?: (code: number) => void;
	report?: (message: string) => void;
	describeResources?: () => string;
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

	constructor({
		boundMilliseconds = defaultBoundMilliseconds,
		exit = (code) => process.exit(code),
		report = (message) => console.error(message),
		describeResources = () => describeOpenResources(),
	}: ExitWatchdogOptions = {}) {
		this.boundMilliseconds = boundMilliseconds;
		this.exit = exit;
		this.report = report;
		this.describeResources = describeResources;
	}

	printsToStdio() {
		return false;
	}

	// Listed first, so this runs before the other reporters finish and its onExit
	// runs only after every reporter's onEnd has returned.
	onEnd(result: FullResult) {
		this.phase = "finishing the reports";
		const timer = setTimeout(() => {
			this.report(
				`Playwright reported "${result.status}" but was still running ${Math.round(this.boundMilliseconds / 1_000)} s later while ${this.phase}. Still open: ${this.describeResources()}. Stopping it with a failure.`,
			);
			this.exit(1);
		}, this.boundMilliseconds);
		// A normal exit never waits for the bound.
		timer.unref();
	}

	async onExit() {
		this.phase = "closing after the reports";
	}
}

export default ExitWatchdogReporter;
