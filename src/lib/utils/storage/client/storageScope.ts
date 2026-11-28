import { browser } from "$app/env";

const ACTIVE_STORAGE_USER_KEY = "blendcalc-active-storage-user";
const OBSOLETE_SERVER_BACKED_STORAGE_KEYS = [
	"smoothie-fridge",
	"smoothie-shopping-list",
	"smoothie-custom-foods",
	"smoothie-saved-drinks",
	"smoothie-loaded-saved-drink",
];
const LEGACY_UNSCOPED_TRANSIENT_STORAGE_KEYS = [
	"smoothie-nutrient-goals",
	"smoothie-mix-state",
];
const OBSOLETE_CACHE_PREFIX = "smoothie-cache:";

let activeStorageUserId = "";
let hasExplicitStorageIdentity = false;

/** Only the identity selected by verified layout data is request ownership evidence. */
export const getActiveStorageUserId = (): string | null =>
	browser && hasExplicitStorageIdentity ? activeStorageUserId || null : null;

export const setActiveStorageUserId = (userId: string | null) => {
	if (!browser) return;
	activeStorageUserId = userId ?? "";
	hasExplicitStorageIdentity = true;
	try {
		if (activeStorageUserId) {
			sessionStorage.setItem(ACTIVE_STORAGE_USER_KEY, activeStorageUserId);
		} else {
			sessionStorage.removeItem(ACTIVE_STORAGE_USER_KEY);
		}
	} catch {
		// The current verified identity remains authoritative when storage is blocked.
	}
};

export const getScopedStorageKey = (key: string) => {
	if (!browser) return key;
	if (hasExplicitStorageIdentity)
		return activeStorageUserId ? `${key}:user:${activeStorageUserId}` : key;
	try {
		const storedUserId = sessionStorage.getItem(ACTIVE_STORAGE_USER_KEY);
		return storedUserId ? `${key}:user:${storedUserId}` : key;
	} catch {
		return key;
	}
};

export const clearObsoleteAppStorage = () => {
	if (!browser) return;
	try {
		const keysToRemove: string[] = [];

		for (let index = 0; index < localStorage.length; index += 1) {
			const storageKey = localStorage.key(index);
			if (!storageKey) continue;
			if (
				storageKey.startsWith(OBSOLETE_CACHE_PREFIX) ||
				OBSOLETE_SERVER_BACKED_STORAGE_KEYS.some(
					(key) => storageKey === key || storageKey.startsWith(`${key}:user:`),
				)
			) {
				keysToRemove.push(storageKey);
			}
		}

		for (const storageKey of keysToRemove) localStorage.removeItem(storageKey);
		for (const storageKey of LEGACY_UNSCOPED_TRANSIENT_STORAGE_KEYS) {
			localStorage.removeItem(storageKey);
		}
	} catch {
		// Optional removal of old mirrors must not block the live account workspace.
	}
};
