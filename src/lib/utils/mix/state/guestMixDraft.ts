import type { MixStateSnapshot } from "$lib/utils/mix/state/mixState";
import { normalizeMixRecipeFoods } from "$lib/utils/mix/state/mixRecipeFoods";
import {
	isMixSectionId,
	normalizeMixSectionDisclosureState,
	normalizeMixSectionOrder,
	type MixSectionId,
	type MixSectionDisclosureState,
} from "$lib/utils/mix/ui/mixSectionOrder";

export const GUEST_MIX_DRAFT_STORAGE_KEY = "blendcalc-guest-mix-draft";
export const GUEST_MIX_DRAFT_VERSION = 1;
export const GUEST_MIX_DRAFT_LIFETIME_MS = 24 * 60 * 60 * 1000;
export const MAX_GUEST_MIX_DRAFT_BYTES = 1024 * 1024;

export type GuestMixDraftInput = {
	mixState: MixStateSnapshot;
	recipeName: string;
	sectionOrder: MixSectionId[];
	sectionDisclosureState: MixSectionDisclosureState;
	pendingSave: boolean;
	sourceGuestExpiresAt?: number;
};

export type GuestMixDraft = GuestMixDraftInput & {
	version: typeof GUEST_MIX_DRAFT_VERSION;
	expiresAt: number;
};

type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const getStorage = (): DraftStorage | null => {
	try {
		return typeof localStorage === "undefined" ? null : localStorage;
	} catch {
		return null;
	}
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
	Boolean(value) && typeof value === "object" && !Array.isArray(value);

const readNumberMap = (value: unknown) => {
	if (!isRecord(value) || Object.keys(value).length > 100) return null;
	const entries = Object.entries(value);
	if (
		entries.some(
			([id, amount]) =>
				!Number.isSafeInteger(Number(id)) ||
				typeof amount !== "number" ||
				!Number.isFinite(amount) ||
				amount < 0 ||
				amount > 100_000,
		)
	)
		return null;
	return Object.fromEntries(entries) as Record<number, number>;
};

const readMixState = (value: unknown): MixStateSnapshot | null => {
	if (!isRecord(value)) return null;
	const foods = normalizeMixRecipeFoods(value.foods);
	if (
		!foods ||
		!Array.isArray(value.selectedFoodIds) ||
		value.selectedFoodIds.length > 100 ||
		value.selectedFoodIds.some((id) => !Number.isSafeInteger(id)) ||
		!Array.isArray(value.selected) ||
		value.selected.length > 100 ||
		value.selected.some(
			(id) => !Number.isSafeInteger(Number(id)) || Number(id) <= 0,
		) ||
		!Array.isArray(value.options) ||
		value.options.length > 100 ||
		value.options.some(
			(option) =>
				!isRecord(option) ||
				!Number.isSafeInteger(Number(option.id)) ||
				typeof option.label !== "string" ||
				option.label.length > 200,
		) ||
		!isRecord(value.servingUnits) ||
		Object.keys(value.servingUnits).length > 100 ||
		Object.entries(value.servingUnits).some(
			([id, unit]) =>
				!Number.isSafeInteger(Number(id)) ||
				typeof unit !== "string" ||
				unit.length > 100,
		)
	)
		return null;
	const servingGrams = readNumberMap(value.servingGrams);
	const servingQuantities = readNumberMap(value.servingQuantities);
	if (!servingGrams || !servingQuantities) return null;
	const foodIds = new Set(foods.map((food) => food.fdcId));
	const selectedFoodIds = [...new Set(value.selectedFoodIds as number[])];
	if (selectedFoodIds.some((id) => !foodIds.has(id))) return null;
	const servingCount = value.servingCount ?? 1;
	if (
		!Number.isInteger(servingCount) ||
		Number(servingCount) < 1 ||
		Number(servingCount) > 1000
	)
		return null;
	return {
		foods: foods.filter((food) => selectedFoodIds.includes(food.fdcId)),
		selected: value.selected as (string | number)[],
		options: value.options as MixStateSnapshot["options"],
		selectedFoodIds,
		servingGrams,
		servingQuantities,
		servingUnits: value.servingUnits as MixStateSnapshot["servingUnits"],
		hiddenSections: Array.isArray(value.hiddenSections)
			? value.hiddenSections.filter(isMixSectionId)
			: [],
		servingCount: Number(servingCount),
		nutritionView:
			value.nutritionView === "per_serving" ? "per_serving" : "per_mix",
	};
};

export const getGuestMixDraftStorageKey = (accountId?: string) =>
	accountId
		? `${GUEST_MIX_DRAFT_STORAGE_KEY}:user:${encodeURIComponent(accountId)}`
		: GUEST_MIX_DRAFT_STORAGE_KEY;

export const clearGuestMixDraft = (
	storage: DraftStorage | null = getStorage(),
	accountId?: string,
) => {
	try {
		storage?.removeItem(getGuestMixDraftStorageKey(accountId));
	} catch {
		// Clearing temporary recovery must not interrupt the in-memory calculator.
	}
};

export const readGuestMixDraft = (
	storage: DraftStorage | null = getStorage(),
	now = Date.now(),
	accountId?: string,
): GuestMixDraft | null => {
	try {
		const raw = storage?.getItem(getGuestMixDraftStorageKey(accountId));
		if (!raw) return null;
		if (new TextEncoder().encode(raw).byteLength > MAX_GUEST_MIX_DRAFT_BYTES)
			throw new Error("Oversized guest draft");
		const value: unknown = JSON.parse(raw);
		if (
			!isRecord(value) ||
			value.version !== GUEST_MIX_DRAFT_VERSION ||
			typeof value.expiresAt !== "number" ||
			!Number.isFinite(value.expiresAt) ||
			value.expiresAt <= now ||
			value.expiresAt > now + GUEST_MIX_DRAFT_LIFETIME_MS ||
			typeof value.recipeName !== "string" ||
			value.recipeName.length > 200
		)
			throw new Error("Invalid guest draft");
		const mixState = readMixState(value.mixState);
		if (!mixState) throw new Error("Invalid guest Mix state");
		return {
			version: GUEST_MIX_DRAFT_VERSION,
			expiresAt: value.expiresAt,
			mixState,
			recipeName: value.recipeName,
			sectionOrder: normalizeMixSectionOrder(value.sectionOrder),
			sectionDisclosureState: normalizeMixSectionDisclosureState(
				value.sectionDisclosureState,
			),
			pendingSave: value.pendingSave === true,
			...(typeof value.sourceGuestExpiresAt === "number" &&
			Number.isFinite(value.sourceGuestExpiresAt)
				? { sourceGuestExpiresAt: value.sourceGuestExpiresAt }
				: {}),
		};
	} catch {
		clearGuestMixDraft(storage, accountId);
		return null;
	}
};

export const writeGuestMixDraft = (
	input: GuestMixDraftInput,
	storage: DraftStorage | null = getStorage(),
	now = Date.now(),
	accountId?: string,
): boolean => {
	if (!storage) return false;
	try {
		const mixState = readMixState(input.mixState);
		if (!mixState || input.recipeName.length > 200) return false;
		const draft: GuestMixDraft = {
			...input,
			mixState,
			version: GUEST_MIX_DRAFT_VERSION,
			expiresAt: now + GUEST_MIX_DRAFT_LIFETIME_MS,
		};
		const raw = JSON.stringify(draft);
		if (new TextEncoder().encode(raw).byteLength > MAX_GUEST_MIX_DRAFT_BYTES)
			return false;
		storage.setItem(getGuestMixDraftStorageKey(accountId), raw);
		return true;
	} catch {
		return false;
	}
};
