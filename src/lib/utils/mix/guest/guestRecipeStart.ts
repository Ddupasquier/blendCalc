import { getScopedStorageKey } from "$lib/utils/storage/client/storageScope";

const GUEST_RECIPE_STARTED_KEY = "blendcalc-guest-recipe-started";

/** Whether this browser session already chose a starter or to start from scratch. */
export const readGuestRecipeStarted = () => {
	try {
		return (
			sessionStorage.getItem(getScopedStorageKey(GUEST_RECIPE_STARTED_KEY)) ===
			"1"
		);
	} catch {
		return false;
	}
};

/** Remembers the choice for this session; a blocked store only forgets it on reload. */
export const writeGuestRecipeStarted = (started: boolean) => {
	try {
		const key = getScopedStorageKey(GUEST_RECIPE_STARTED_KEY);
		if (started) sessionStorage.setItem(key, "1");
		else sessionStorage.removeItem(key);
	} catch {
		/* The calculator keeps working without the remembered choice. */
	}
};
