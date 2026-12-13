import { beforeEach, describe, expect, it, vi } from "vitest";

const adminMocks = vi.hoisted(() => {
	const filters: [string, string][] = [];
	const result = { error: null as unknown };
	const builder = {
		delete: vi.fn(() => builder),
		eq: vi.fn((column: string, value: string) => {
			filters.push([column, value]);
			return builder;
		}),
		then: (resolve: (value: { error: unknown }) => unknown) =>
			resolve({ error: result.error }),
	};
	return {
		builder,
		filters,
		result,
		from: vi.fn(() => builder),
	};
});

vi.mock("$app/env/private", () => ({
	SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
}));
vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({ from: adminMocks.from }),
}));

import { releaseRequestRateLimit } from "$lib/server/security/requestRateLimit.server";

const policy = { scope: "account-data-export", limit: 1, windowSeconds: 3600 };

describe("releasing a request rate limit", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		adminMocks.filters.length = 0;
		adminMocks.result.error = null;
	});

	it("deletes only the scope's row for the hashed subject", async () => {
		await releaseRequestRateLimit({ policy, subject: "user:owner" });

		expect(adminMocks.from).toHaveBeenCalledWith("request_rate_limits");
		expect(adminMocks.builder.delete).toHaveBeenCalledTimes(1);
		expect(adminMocks.filters[0]).toEqual(["scope", "account-data-export"]);
		const [column, subjectHash] = adminMocks.filters[1];
		expect(column).toBe("subject_hash");
		expect(subjectHash).toMatch(/^[0-9a-f]{64}$/);
		expect(subjectHash).not.toContain("owner");
	});

	it("hashes each subject to its own row", async () => {
		await releaseRequestRateLimit({ policy, subject: "user:first" });
		await releaseRequestRateLimit({ policy, subject: "user:second" });

		expect(adminMocks.filters[1][1]).not.toBe(adminMocks.filters[3][1]);
	});

	it("reports a failed release to the caller", async () => {
		adminMocks.result.error = new Error("delete failed");

		await expect(
			releaseRequestRateLimit({ policy, subject: "user:owner" }),
		).rejects.toThrow("delete failed");
	});
});
