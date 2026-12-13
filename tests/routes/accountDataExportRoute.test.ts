import { beforeEach, describe, expect, it, vi } from "vitest";

const exportMocks = vi.hoisted(() => ({
	createAccountDataExport: vi.fn(),
	consumeRequestRateLimit: vi.fn(),
	releaseRequestRateLimit: vi.fn(),
}));

vi.mock("$lib/server/profile/accountDataExport.server", () => ({
	ACCOUNT_DATA_EXPORT_RATE_LIMIT_POLICY: {
		scope: "account-data-export",
		limit: 1,
		windowSeconds: 3600,
	},
	createAccountDataExport: exportMocks.createAccountDataExport,
}));
vi.mock("$lib/server/security/requestRateLimit.server", () => ({
	consumeRequestRateLimit: exportMocks.consumeRequestRateLimit,
	releaseRequestRateLimit: exportMocks.releaseRequestRateLimit,
}));

import { POST } from "../../src/routes/api/account-data-export/+server";

const expectedRateLimit = {
	policy: { scope: "account-data-export", limit: 1, windowSeconds: 3600 },
	subject: "user:session-owner",
};

const exportEvent = (signedIn = true) => ({
	locals: {
		getVerifiedUser: vi
			.fn()
			.mockResolvedValue(signedIn ? { id: "session-owner" } : null),
		supabase: { from: vi.fn() },
	},
	request: new Request("http://localhost/api/account-data-export", {
		method: "POST",
		body: JSON.stringify({ userId: "someone-else" }),
	}),
});

describe("account data export route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		exportMocks.consumeRequestRateLimit.mockResolvedValue({
			allowed: true,
			remaining: 0,
			retryAfterSeconds: 0,
		});
		exportMocks.releaseRequestRateLimit.mockResolvedValue(undefined);
		exportMocks.createAccountDataExport.mockResolvedValue({
			fileName: "blendcalc-account-data-2026-12-12.zip",
			archive: Buffer.from("PK-archive"),
		});
	});

	it("requires a verified session before spending the limit or reading data", async () => {
		const response = await POST(exportEvent(false) as never);

		expect(response.status).toBe(401);
		expect(await response.json()).toMatchObject({ code: "AUTH_REQUIRED" });
		expect(exportMocks.consumeRequestRateLimit).not.toHaveBeenCalled();
		expect(exportMocks.createAccountDataExport).not.toHaveBeenCalled();
	});

	it("exports only the verified session owner's data as a ZIP download", async () => {
		const event = exportEvent();
		const response = await POST(event as never);

		expect(response.status).toBe(200);
		expect(exportMocks.consumeRequestRateLimit).toHaveBeenCalledWith(
			expectedRateLimit,
		);
		expect(exportMocks.createAccountDataExport).toHaveBeenCalledWith({
			supabase: event.locals.supabase,
			userId: "session-owner",
		});
		expect(response.headers.get("content-type")).toBe("application/zip");
		expect(response.headers.get("content-disposition")).toBe(
			'attachment; filename="blendcalc-account-data-2026-12-12.zip"',
		);
		expect(response.headers.get("cache-control")).toBe("no-store");
		expect(Buffer.from(await response.arrayBuffer()).toString()).toBe(
			"PK-archive",
		);
	});

	it("refuses a second export inside the hour without building it", async () => {
		exportMocks.consumeRequestRateLimit.mockResolvedValue({
			allowed: false,
			remaining: 0,
			retryAfterSeconds: 61,
		});

		const response = await POST(exportEvent() as never);

		expect(response.status).toBe(429);
		expect(response.headers.get("retry-after")).toBe("61");
		expect(await response.json()).toEqual({
			code: "ACCOUNT_DATA_EXPORT_LIMITED",
			params: { retryAfterMinutes: 2 },
			message:
				"You can download your account data once an hour. Try again in 2 minutes.",
		});
		expect(exportMocks.createAccountDataExport).not.toHaveBeenCalled();
	});

	it("fails closed when the limit cannot be checked", async () => {
		exportMocks.consumeRequestRateLimit.mockRejectedValue(
			new Error("database unavailable"),
		);

		const response = await POST(exportEvent() as never);

		expect(response.status).toBe(503);
		expect(exportMocks.createAccountDataExport).not.toHaveBeenCalled();
	});

	it("returns the hour when the export cannot be built and hides the cause", async () => {
		exportMocks.createAccountDataExport.mockRejectedValue(
			new Error("private database detail"),
		);
		vi.spyOn(console, "error").mockImplementation(() => undefined);

		const response = await POST(exportEvent() as never);

		expect(response.status).toBe(500);
		const text = await response.text();
		expect(text).toContain("ACCOUNT_DATA_EXPORT_FAILED");
		expect(text).not.toContain("private database detail");
		expect(exportMocks.releaseRequestRateLimit).toHaveBeenCalledWith(
			expectedRateLimit,
		);
	});
});
