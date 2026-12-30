import { normalizeBarcode } from "$lib/utils/barcode/barcode";
import type { PackagePhotoReadings } from "$lib/utils/food/ocr/packagePhotoReading";
import type { FoodSafetyAlertCheck } from "$lib/utils/food/types";
import type { BarcodeProductDraft } from "./barcodeProductMappers";
import { announceGuestBarcodeTrialAvailability } from "./guestBarcodeTrial";
import { getActiveStorageUserId } from "$lib/utils/storage/client/storageScope";

export type BarcodeLookupResult = (
	| {
			status: "found";
			draft: BarcodeProductDraft;
			safetyCheck?: FoodSafetyAlertCheck;
			/** What the package photos were read to show; checked again before use. */
			packagePhotoReadings?: PackagePhotoReadings;
	  }
	| {
			status: "not-found";
			barcode: string;
			safetyCheck?: FoodSafetyAlertCheck;
	  }
	| {
			status: "error";
			barcode: string;
			message: string;
			safetyCheck?: FoodSafetyAlertCheck;
	  }
) & { guestBarcodeTrialAvailable?: boolean };

const pendingBarcodeLookups = new Map<string, Promise<BarcodeLookupResult>>();

const changedOwnerResult = (barcode: string): BarcodeLookupResult => ({
	status: "error",
	barcode,
	message: "Your account changed during product lookup. Try again.",
});

const requestBarcodeProduct = async (
	canonicalBarcode: string,
	isCurrentOwner: () => boolean,
): Promise<BarcodeLookupResult> => {
	try {
		const response = await fetch(
			`/api/products/barcode/${encodeURIComponent(canonicalBarcode)}`,
			{
				headers: {
					accept: "application/json",
					"x-blendcalc-scanner-trial": "1",
				},
				cache: "no-store",
			},
		);
		if (!isCurrentOwner()) return changedOwnerResult(canonicalBarcode);
		if (response.status === 404) {
			return {
				status: "not-found",
				barcode: canonicalBarcode,
				safetyCheck: { status: "unavailable", alerts: [] },
			};
		}
		if (!response.ok) {
			const body: { code?: string } | null = await response
				.json()
				.catch(() => null);
			if (!isCurrentOwner()) return changedOwnerResult(canonicalBarcode);
			if (body?.code === "GUEST_BARCODE_TRIAL_USED") {
				announceGuestBarcodeTrialAvailability(false);
				return {
					status: "error",
					barcode: canonicalBarcode,
					guestBarcodeTrialAvailable: false,
					message:
						"Your guest scan has been used. Sign in to scan more products. You can keep using the product you already found.",
				};
			}
			if (body?.code === "GUEST_BARCODE_TRIAL_BUSY")
				return {
					status: "error",
					barcode: canonicalBarcode,
					message:
						"Another product lookup is still running. Wait for it to finish, then try again.",
				};
			throw new Error("Barcode lookup failed.");
		}
		const result = (await response.json()) as BarcodeLookupResult;
		if (!isCurrentOwner()) return changedOwnerResult(canonicalBarcode);
		if (typeof result.guestBarcodeTrialAvailable === "boolean")
			announceGuestBarcodeTrialAvailability(result.guestBarcodeTrialAvailable);
		return result;
	} catch {
		if (!isCurrentOwner()) return changedOwnerResult(canonicalBarcode);
		return {
			status: "error",
			barcode: canonicalBarcode,
			message:
				"Product lookup is temporarily unavailable. You can still enter the label manually.",
		};
	}
};

export const lookupBarcodeProduct = async (
	barcode: string,
): Promise<BarcodeLookupResult> => {
	const canonicalBarcode = normalizeBarcode(barcode);
	if (!canonicalBarcode) {
		return {
			status: "error",
			barcode,
			message: "This does not look like a valid UPC or EAN barcode.",
		};
	}

	const ownerId = getActiveStorageUserId();
	const isCurrentOwner = () => getActiveStorageUserId() === ownerId;
	const lookupKey = JSON.stringify([ownerId, canonicalBarcode]);
	const pendingLookup = pendingBarcodeLookups.get(lookupKey);
	if (pendingLookup) {
		const result = await pendingLookup;
		return isCurrentOwner() ? result : changedOwnerResult(canonicalBarcode);
	}

	const lookup = requestBarcodeProduct(canonicalBarcode, isCurrentOwner);
	pendingBarcodeLookups.set(lookupKey, lookup);
	try {
		const result = await lookup;
		return isCurrentOwner() ? result : changedOwnerResult(canonicalBarcode);
	} finally {
		if (pendingBarcodeLookups.get(lookupKey) === lookup) {
			pendingBarcodeLookups.delete(lookupKey);
		}
	}
};
