import type { Snippet } from "svelte";
import type { FoodImageAsset, FoodSafetyAlert } from "$lib/utils/food/types";

export type BarcodeScanReviewStatus =
	"pending" | "found" | "incomplete" | "not-found" | "error";

export type BarcodeScanReviewValue = {
	label: string;
	/** `null` when the source reported no value. */
	value: number | null;
	unit: string;
};

/** A detail the package photos add, as the card lists it. */
export type BarcodeScanReviewDetail = { label: string; value: string };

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
	/** Reads a nutrition label photo to fill what the scan left out. */
	labelReader?: Snippet;
	/** What the package photos show that the scan left empty, offered to fill in. */
	photoDetails?: BarcodeScanReviewDetail[];
	/** Says what the package photos filled in, once they have. */
	photoFillMessage?: string;
	/** Labels of the values filled in from the photos, not credited to the source. */
	photoFilledValueLabels?: string[];
	onFillFromPhotos?: () => void;
	onAdd: () => void;
	onFix: () => void;
	onScanAgain: () => void;
};
