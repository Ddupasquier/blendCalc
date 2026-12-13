import { describe, expect, it, vi } from "vitest";
import {
	LOCAL_SUPABASE_START_ATTEMPTS,
	startLocalSupabaseStackWithRetry,
} from "../../scripts/lib/environment/local_supabase.mjs";

const portInUse = () =>
	new Error(
		'supabase start failed:\nfailed to start docker container "supabase_db_blendCalcAPI": failed to bind host port 0.0.0.0:55322/tcp: address already in use',
	);

const createSteps = (outcomes) => {
	const start = vi.fn(() => {
		const outcome = outcomes.shift();
		if (outcome instanceof Error) throw outcome;
		return outcome;
	});
	return { start, stop: vi.fn(), wait: vi.fn(), warn: vi.fn() };
};

describe("local Supabase start retry", () => {
	it("returns the first successful start without stopping or waiting", () => {
		const steps = createSteps(["started"]);

		expect(startLocalSupabaseStackWithRetry(steps)).toBe("started");
		expect(steps.start).toHaveBeenCalledTimes(1);
		expect(steps.stop).not.toHaveBeenCalled();
		expect(steps.wait).not.toHaveBeenCalled();
	});

	it("stops the partial stack and retries when a port is still bound", () => {
		const steps = createSteps([portInUse(), "started"]);

		expect(startLocalSupabaseStackWithRetry(steps)).toBe("started");
		expect(steps.start).toHaveBeenCalledTimes(2);
		expect(steps.stop).toHaveBeenCalledTimes(1);
		expect(steps.wait).toHaveBeenCalledWith(30_000);
		expect(steps.warn).toHaveBeenCalledWith(
			`supabase start hit a transient registry or port failure (attempt 1 of ${LOCAL_SUPABASE_START_ATTEMPTS}); retrying in 30s.`,
		);
	});

	it("retries a registry rate limit with a growing wait, then gives up", () => {
		const failures = Array.from(
			{ length: LOCAL_SUPABASE_START_ATTEMPTS },
			(_, index) => new Error(`toomanyrequests: attempt ${index + 1}`),
		);
		const steps = createSteps([...failures]);

		expect(() => startLocalSupabaseStackWithRetry(steps)).toThrow(
			failures.at(-1),
		);
		expect(steps.start).toHaveBeenCalledTimes(LOCAL_SUPABASE_START_ATTEMPTS);
		expect(steps.stop).toHaveBeenCalledTimes(LOCAL_SUPABASE_START_ATTEMPTS - 1);
		expect(steps.wait.mock.calls).toEqual([[30_000], [60_000]]);
	});

	it("throws any other failure at once", () => {
		const failure = new Error("supabase start failed: invalid config.toml");
		const steps = createSteps([failure, "started"]);

		expect(() => startLocalSupabaseStackWithRetry(steps)).toThrow(failure);
		expect(steps.start).toHaveBeenCalledTimes(1);
		expect(steps.stop).not.toHaveBeenCalled();
		expect(steps.wait).not.toHaveBeenCalled();
	});

	it("keeps retrying when the partial stack has nothing left to stop", () => {
		const steps = createSteps([portInUse(), "started"]);
		steps.stop.mockImplementation(() => {
			throw new Error("supabase stop failed: no running containers");
		});

		expect(startLocalSupabaseStackWithRetry(steps)).toBe("started");
		expect(steps.start).toHaveBeenCalledTimes(2);
	});
});
