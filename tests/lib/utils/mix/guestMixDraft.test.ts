import { describe, expect, it } from "vitest";
import {
	GUEST_MIX_DRAFT_LIFETIME_MS,
	GUEST_MIX_DRAFT_STORAGE_KEY,
	MAX_GUEST_MIX_DRAFT_BYTES,
	clearGuestMixDraft,
	getGuestMixDraftStorageKey,
	readGuestMixDraft,
	writeGuestMixDraft,
	type GuestMixDraftInput,
} from "$lib/utils/mix/state/guestMixDraft";
import {
	DEFAULT_MIX_SECTION_DISCLOSURE_STATE,
	DEFAULT_MIX_SECTION_ORDER,
} from "$lib/utils/mix/ui/mixSectionOrder";

const createStorage = () => {
	const entries = new Map<string, string>();
	return {
		getItem: (key: string) => entries.get(key) ?? null,
		setItem: (key: string, value: string) => {
			entries.set(key, value);
		},
		removeItem: (key: string) => {
			entries.delete(key);
		},
	};
};
const draft = (): GuestMixDraftInput => ({
	mixState: {
		foods: [{ fdcId: 1, description: "Test Cucumber", foodNutrients: [] }],
		selected: [1003],
		options: [{ id: 1003, label: "Protein" }],
		selectedFoodIds: [1],
		servingGrams: { 1: 100 },
		servingQuantities: { 1: 100 },
		servingUnits: { 1: "g" },
		servingCount: 2,
		nutritionView: "per_serving",
		hiddenSections: ["goals"],
	},
	recipeName: "My first salad",
	sectionOrder: [...DEFAULT_MIX_SECTION_ORDER],
	sectionDisclosureState: { ...DEFAULT_MIX_SECTION_DISCLOSURE_STATE },
	pendingSave: false,
});

describe("temporary guest Mix recovery", () => {
	it("recovers food snapshots, quantities, name and requested save without inventing nutrients", () => {
		const storage = createStorage();
		const input = { ...draft(), pendingSave: true };
		expect(writeGuestMixDraft(input, storage, 1000)).toBe(true);
		expect(readGuestMixDraft(storage, 1001)).toMatchObject({
			...input,
			expiresAt: 1000 + GUEST_MIX_DRAFT_LIFETIME_MS,
		});
		expect(
			readGuestMixDraft(storage, 1001)?.mixState.foods?.[0].foodNutrients,
		).toEqual([]);
	});
	it("expires after 24 hours and removes expired recovery", () => {
		const storage = createStorage();
		writeGuestMixDraft(draft(), storage, 1000);
		expect(
			readGuestMixDraft(storage, 1000 + GUEST_MIX_DRAFT_LIFETIME_MS),
		).toBeNull();
		expect(storage.getItem(GUEST_MIX_DRAFT_STORAGE_KEY)).toBeNull();
	});
	it.each([
		"not JSON",
		JSON.stringify({ version: 2 }),
		JSON.stringify({ version: 1, expiresAt: Infinity }),
		JSON.stringify({ version: 1, expiresAt: 99999999999999 }),
	])("drops corrupt, obsolete or forged expiry input: %s", (raw) => {
		const storage = createStorage();
		storage.setItem(GUEST_MIX_DRAFT_STORAGE_KEY, raw);
		expect(readGuestMixDraft(storage, 1000)).toBeNull();
		expect(storage.getItem(GUEST_MIX_DRAFT_STORAGE_KEY)).toBeNull();
	});
	it("rejects invalid amounts and orphaned selected IDs while retaining valid previous recovery", () => {
		const storage = createStorage();
		writeGuestMixDraft(draft(), storage, 1000);
		const previous = storage.getItem(GUEST_MIX_DRAFT_STORAGE_KEY);
		const invalid = draft();
		invalid.mixState.servingGrams[1] = -1;
		expect(writeGuestMixDraft(invalid, storage, 1001)).toBe(false);
		const orphan = draft();
		orphan.mixState.selectedFoodIds = [99];
		expect(writeGuestMixDraft(orphan, storage, 1001)).toBe(false);
		expect(storage.getItem(GUEST_MIX_DRAFT_STORAGE_KEY)).toBe(previous);
	});
	it("bounds recovery size and tolerates unavailable storage", () => {
		const storage = createStorage();
		storage.setItem(
			GUEST_MIX_DRAFT_STORAGE_KEY,
			" ".repeat(MAX_GUEST_MIX_DRAFT_BYTES + 1),
		);
		expect(readGuestMixDraft(storage, 1000)).toBeNull();
		expect(writeGuestMixDraft(draft(), null, 1000)).toBe(false);
		expect(readGuestMixDraft(null, 1000)).toBeNull();
	});
	it("isolates authenticated handoff changes from guests and other accounts", () => {
		const storage = createStorage();
		writeGuestMixDraft(draft(), storage, 1000);
		const privateInput = draft();
		privateInput.recipeName = "Account-only preview";
		writeGuestMixDraft(privateInput, storage, 1000, "account-a");
		expect(readGuestMixDraft(storage, 1001)?.recipeName).toBe("My first salad");
		expect(readGuestMixDraft(storage, 1001, "account-b")).toBeNull();
		expect(readGuestMixDraft(storage, 1001, "account-a")?.recipeName).toBe(
			"Account-only preview",
		);
		clearGuestMixDraft(storage, "account-a");
		expect(storage.getItem(getGuestMixDraftStorageKey("account-a"))).toBeNull();
		expect(readGuestMixDraft(storage, 1001)?.recipeName).toBe("My first salad");
	});
	it("explicit Clear Mix removes guest recovery", () => {
		const storage = createStorage();
		writeGuestMixDraft(draft(), storage, 1000);
		clearGuestMixDraft(storage);
		expect(readGuestMixDraft(storage, 1001)).toBeNull();
	});
});
