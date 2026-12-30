import {
	claimGuestBarcodeTrial,
	finishGuestBarcodeTrial,
} from "$lib/server/products/guestProductActor.server";
import { lookupBarcodeProductDraft } from "$lib/server/products/barcodeProduct.server";
import { toPublicCalculatorImage } from "$lib/server/products/publicCalculatorImage.server";
import { persistFoodImageAsset } from "$lib/server/products/foodImages.server";
import { readActiveProductSafetyAlertsByBarcode } from "$lib/server/products/productSafetyAlerts.server";
import { readPackagePhotoReadingsForScan } from "$lib/server/products/packagePhotoReadings.server";
import {
	requireAppValue,
	throwAppError,
} from "$lib/server/errors/appError.server";
import { normalizeBarcode } from "$lib/utils/barcode/barcode";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import { completeServerBackgroundTask } from "$lib/server/runtime/backgroundTask.server";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({
	locals,
	params,
	cookies,
	url,
	request,
}) => {
	const user = await locals.getVerifiedUser();

	const barcode = requireAppValue(
		normalizeBarcode(params.barcode),
		400,
		"INVALID_BARCODE",
	);

	if (!user) {
		const origin = request.headers.get("origin");
		const fetchSite = request.headers.get("sec-fetch-site");
		if (
			request.headers.get("x-blendcalc-scanner-trial") !== "1" ||
			(origin !== null && origin !== url.origin) ||
			(fetchSite !== null && fetchSite !== "same-origin")
		) {
			throwAppError(403, "ACCESS_DENIED");
		}
	}
	const trial = user ? null : await claimGuestBarcodeTrial({ cookies, url });
	let trialFinished = false;
	try {
		const adminClient = getSupabaseAdminClient();
		const [draft, safetyCheck, packagePhotoReadings] = await Promise.all([
			lookupBarcodeProductDraft(adminClient, barcode),
			readActiveProductSafetyAlertsByBarcode(barcode, adminClient).catch(
				(error) => {
					console.warn(
						"Official food safety notices could not be checked during barcode lookup.",
						error instanceof Error ? error.message : error,
					);
					return { status: "unavailable" as const, alerts: [] };
				},
			),
			// Read the night after a product's first lookup; never read during a scan.
			readPackagePhotoReadingsForScan(barcode),
		]);
		if (!draft) {
			if (trial) {
				await finishGuestBarcodeTrial(trial, false);
				trialFinished = true;
			}
			return json(
				{
					status: "not-found",
					barcode,
					safetyCheck,
					...(trial ? { guestBarcodeTrialAvailable: true } : {}),
				},
				{ headers: { "cache-control": "private, no-store" } },
			);
		}
		await completeServerBackgroundTask(
			persistFoodImageAsset({
				image: draft.image,
				barcode: draft.barcode
					? (normalizeBarcode(draft.barcode) ?? barcode)
					: barcode,
				productName: draft.name,
				brandName: draft.brandOwner,
				sharedProductId:
					draft.source === "shared-catalog" ? draft.sourceReference : undefined,
			}).catch((error) => {
				console.warn(
					"Food image cache could not be updated after barcode lookup.",
					error instanceof Error ? error.message : error,
				);
			}),
		);
		if (trial) {
			if (!(await finishGuestBarcodeTrial(trial, true))) {
				throwAppError(503, "GUEST_PRODUCT_SERVICE_UNAVAILABLE");
			}
			trialFinished = true;
		}
		return json(
			{
				status: "found",
				draft: trial
					? { ...draft, image: toPublicCalculatorImage(draft.image) }
					: draft,
				safetyCheck,
				// Catalog products are never filled in from photos.
				...(packagePhotoReadings && draft.source !== "shared-catalog"
					? { packagePhotoReadings }
					: {}),
				...(trial ? { guestBarcodeTrialAvailable: false } : {}),
			},
			{ headers: { "cache-control": "private, no-store" } },
		);
	} finally {
		if (trial && !trialFinished) {
			await finishGuestBarcodeTrial(trial, false).catch(() => {
				console.warn(
					"[guest barcode] Trial claim could not be released; its short lease will expire.",
				);
			});
		}
	}
};
