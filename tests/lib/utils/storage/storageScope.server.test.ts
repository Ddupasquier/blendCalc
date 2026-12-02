import { describe, expect, it, vi } from "vitest";

vi.mock("$app/env", () => ({ browser: false, dev: false }));

import {
	getScopedStorageKey,
	getActiveStorageUserId,
	setActiveStorageUserId,
} from "$lib/utils/storage/client/storageScope";

describe("server rendering never owns a shared browser identity", () => {
	it("does not retain one request's identity for another request", () => {
		setActiveStorageUserId("first-account");
		expect(getActiveStorageUserId()).toBeNull();
		expect(getScopedStorageKey("draft")).toBe("draft");
		setActiveStorageUserId("second-account");
		expect(getScopedStorageKey("draft")).toBe("draft");
		setActiveStorageUserId(null);
		expect(getScopedStorageKey("draft")).toBe("draft");
	});
});
