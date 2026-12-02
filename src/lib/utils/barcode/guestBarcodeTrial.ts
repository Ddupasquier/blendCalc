export const GUEST_BARCODE_TRIAL_CHANGED_EVENT =
	"blendcalc:guest-barcode-trial";

/** UI projection only: the server owns and enforces the actual browser allowance. */
export const announceGuestBarcodeTrialAvailability = (available: boolean) => {
	if (typeof window === "undefined") return;
	window.dispatchEvent(
		new CustomEvent(GUEST_BARCODE_TRIAL_CHANGED_EVENT, {
			detail: { available },
		}),
	);
};

export const readGuestBarcodeTrialAvailability = (
	event: Event,
): boolean | null => {
	const available: unknown = (event as CustomEvent<{ available?: unknown }>)
		.detail?.available;
	return typeof available === "boolean" ? available : null;
};
