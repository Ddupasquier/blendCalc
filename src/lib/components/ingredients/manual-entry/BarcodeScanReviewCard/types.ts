import type { FoodImageAsset, FoodSafetyAlert } from "$lib/utils/food/types";

export type BarcodeScanReviewStatus =
	"pending" | "found" | "incomplete" | "not-found" | "error";

export type BarcodeScanReviewValue = {
	label: string;
	/** `null` when the source reported no value. */
	value: number | null;
	unit: string;
};

export type BarcodeScanReviewCardProps = {
	status: BarcodeScanReviewStatus;
	name: string;
	brandOwner: string;
	category: string;
	barcode: string;
	image?: FoodImageAsset;
	servingSummary: string;
	coreValues: BarcodeScanReviewValue[];
	allValues: BarcodeScanReviewValue[];
	sourceLabel: string;
	/** What a failed or empty lookup said. */
	message: string;
	safetyAlerts: FoodSafetyAlert[];
	actionLabel: string;
	actionDisabled: boolean;
	actionMessage: string;
	error: string;
	saving: boolean;
	canScanAgain: boolean;
	onAdd: () => void;
	onFix: () => void;
	onScanAgain: () => void;
};
