import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	clearObsoleteAppStorage,
	setActiveStorageUserId,
	getScopedStorageKey,
	getActiveStorageUserId,
} from "$lib/utils/storage/client/storageScope";

describe("browser storage scope", () => {
	afterEach(() => vi.restoreAllMocks());
	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		setActiveStorageUserId("user-1");
	});

	it("removes obsolete database mirrors without deleting transient Mix state", () => {
		localStorage.setItem("smoothie-fridge:user:user-1", "[]");
		localStorage.setItem("smoothie-shopping-list:user:user-2", "[]");
		localStorage.setItem("smoothie-custom-foods", "[]");
		localStorage.setItem("smoothie-saved-drinks:user:user-1", "[]");
		localStorage.setItem("smoothie-loaded-saved-drink:user:user-1", "{}");
		localStorage.setItem("smoothie-cache:old-search", "{}");
		localStorage.setItem("smoothie-mix-state:user:user-1", "{}");
		localStorage.setItem("smoothie-nutrient-goals:user:user-1", "{}");
		localStorage.setItem("unrelated-app-key", "keep");

		clearObsoleteAppStorage();

		expect(localStorage.getItem("smoothie-fridge:user:user-1")).toBeNull();
		expect(
			localStorage.getItem("smoothie-shopping-list:user:user-2"),
		).toBeNull();
		expect(localStorage.getItem("smoothie-custom-foods")).toBeNull();
		expect(
			localStorage.getItem("smoothie-saved-drinks:user:user-1"),
		).toBeNull();
		expect(localStorage.getItem("smoothie-cache:old-search")).toBeNull();
		expect(localStorage.getItem("smoothie-mix-state:user:user-1")).toBe("{}");
		expect(localStorage.getItem("smoothie-nutrient-goals:user:user-1")).toBe(
			"{}",
		);
		expect(localStorage.getItem("unrelated-app-key")).toBe("keep");
	});
	it("does not reuse the previous account marker after an explicit guest transition when removal fails", () => {
		vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
			throw new Error("Storage is read-only");
		});
		expect(() => setActiveStorageUserId(null)).not.toThrow();
		expect(sessionStorage.getItem("blendcalc-active-storage-user")).toBe(
			"user-1",
		);
		expect(getScopedStorageKey("smoothie-mix-state")).toBe(
			"smoothie-mix-state",
		);
		expect(getActiveStorageUserId()).toBeNull();
	});
	it("uses the new verified account when updating its browser marker fails", () => {
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new Error("Storage is read-only");
		});
		expect(() => setActiveStorageUserId("user-2")).not.toThrow();
		expect(sessionStorage.getItem("blendcalc-active-storage-user")).toBe(
			"user-1",
		);
		expect(getScopedStorageKey("smoothie-mix-state")).toBe(
			"smoothie-mix-state:user:user-2",
		);
		expect(getActiveStorageUserId()).toBe("user-2");
	});
	it("does not block the workspace when old local mirrors cannot be inspected", () => {
		vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
			throw new Error("Storage is unavailable");
		});
		expect(() => clearObsoleteAppStorage()).not.toThrow();
	});
});
