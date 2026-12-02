const GUEST_GUIDE_PREFERENCE_KEY = "blendcalc-guest-guide-v1";
const GUEST_GUIDE_PREFERENCE_LIFETIME_MS = 24 * 60 * 60 * 1000;

type GuestGuidePreferenceStorage = Pick<
	Storage,
	"getItem" | "setItem" | "removeItem"
>;

export const isGuestGuideDismissed = (
	storage: GuestGuidePreferenceStorage,
	now = Date.now(),
) => {
	try {
		const raw = storage.getItem(GUEST_GUIDE_PREFERENCE_KEY);
		if (!raw) return false;
		const value: unknown = JSON.parse(raw);
		if (
			!value ||
			typeof value !== "object" ||
			!("dismissedAt" in value) ||
			typeof value.dismissedAt !== "number" ||
			!Number.isFinite(value.dismissedAt) ||
			value.dismissedAt > now ||
			now - value.dismissedAt >= GUEST_GUIDE_PREFERENCE_LIFETIME_MS
		) {
			storage.removeItem(GUEST_GUIDE_PREFERENCE_KEY);
			return false;
		}
		return true;
	} catch {
		return false;
	}
};

export const dismissGuestGuide = (
	storage: GuestGuidePreferenceStorage,
	now = Date.now(),
) => {
	try {
		storage.setItem(
			GUEST_GUIDE_PREFERENCE_KEY,
			JSON.stringify({ dismissedAt: now }),
		);
		return true;
	} catch {
		return false;
	}
};
