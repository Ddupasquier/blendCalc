import { describe, expect, it, vi } from "vitest";
import {
	dismissGuestGuide,
	isGuestGuideDismissed,
} from "$lib/utils/tutorial/guestGuidePreference";

const createStorage = () => {
	let value: string | null = null;
	return {
		getItem: vi.fn(() => value),
		setItem: vi.fn((_key: string, next: string) => (value = next)),
		removeItem: vi.fn(() => (value = null)),
	};
};

describe("temporary guest guide choice", () => {
	it("remembers dismissal for less than24hours and expires at the boundary", () => {
		const storage = createStorage();
		const start = 1000;
		expect(isGuestGuideDismissed(storage, start)).toBe(false);
		expect(dismissGuestGuide(storage, start)).toBe(true);
		expect(
			isGuestGuideDismissed(storage, start + 24 * 60 * 60 * 1000 - 1),
		).toBe(true);
		expect(isGuestGuideDismissed(storage, start + 24 * 60 * 60 * 1000)).toBe(
			false,
		);
		expect(storage.removeItem).toHaveBeenCalledTimes(1);
	});
	it.each([
		"bad",
		"null",
		"[]",
		'{"dismissedAt":"1000"}',
		'{"dismissedAt":2000}',
	])("ignores corrupt or future preferences: %s", (value) => {
		const storage = createStorage();
		storage.setItem("irrelevant", value);
		expect(isGuestGuideDismissed(storage, 1000)).toBe(false);
	});
	it("degrades safely when browser preferences cannot be read or written", () => {
		const unavailable = () => {
			throw new Error("Storage unavailable");
		};
		const storage = {
			getItem: unavailable,
			setItem: unavailable,
			removeItem: unavailable,
		};
		expect(isGuestGuideDismissed(storage)).toBe(false);
		expect(dismissGuestGuide(storage)).toBe(false);
	});
});
