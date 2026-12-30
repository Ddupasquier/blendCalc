import {
	beginCatalogIntakeRequest,
	completeCatalogIntakeRequest,
} from "$lib/server/products/catalogIntakeRequest.server";
import { getOrCreateGuestProductActor } from "$lib/server/products/guestProductActor.server";
import {
	assertCanSubmitSharedProduct,
	assertCanSubmitGuestProduct,
	ProductSubmissionBlockedError,
} from "$lib/server/products/catalog.server";
import { submitCatalogIntake } from "$lib/server/products/catalogIntake.server";
import {
	uploadProductEvidence,
	type ProductEvidenceFiles,
} from "$lib/server/products/productEvidence.server";
import { placeProductImageAutomatically } from "$lib/server/products/automaticFoodImagePlacement.server";
import type { FoodItem } from "$lib/utils/food/types";
import type { CatalogSubmissionIntent } from "$lib/utils/products/catalog";
import {
	appIssueJson,
	requireAppValue,
	throwAppError,
} from "$lib/server/errors/appError.server";
import { readLimitedFormData } from "$lib/server/security/requestBody.server";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const PRODUCT_SUBMISSION_REQUEST_MAX_BYTES = 25 * 1024 * 1024;
/** The person waits for this, so there is no text recognition stand-in. */
const UPLOADED_PHOTO_PLACEMENT_TIMEOUT_MILLISECONDS = 8_000;

/** The moderator reviews this placement with the photo; null leaves the photo as sent. */
const placeUploadedFrontPhoto = async (photo: File, food: FoodItem) => {
	const productName = (
		food.canonicalDescription ||
		food.description ||
		""
	).trim();
	if (!productName) return null;
	const { placement } = await placeProductImageAutomatically({
		imageBytes: new Uint8Array(await photo.arrayBuffer()),
		productName,
		brandName: food.brandOwner?.trim(),
		textRecognitionStandIn: false,
		timeoutMilliseconds: UPLOADED_PHOTO_PLACEMENT_TIMEOUT_MILLISECONDS,
	});
	return placement;
};

export const POST: RequestHandler = async ({
	locals,
	request,
	cookies,
	url,
}) => {
	const user = await locals.getVerifiedUser();
	if (!user) {
		const origin = request.headers.get("origin");
		const fetchSite = request.headers.get("sec-fetch-site");
		if (
			(origin !== null && origin !== url.origin) ||
			(fetchSite !== null && fetchSite !== "same-origin")
		) {
			throwAppError(403, "ACCESS_DENIED");
		}
	}

	const formData = await readLimitedFormData(
		request,
		PRODUCT_SUBMISSION_REQUEST_MAX_BYTES,
	);
	const foodValue = formData.get("food");
	const consentToShare = formData.get("consentToShare") === "true";
	if (!consentToShare) throwAppError(400, "CATALOG_CONSENT_REQUIRED");

	let food: FoodItem | null = null;
	try {
		food = foodValue ? (JSON.parse(String(foodValue)) as FoodItem) : null;
	} catch {
		throwAppError(400, "CATALOG_SUBMISSION_INVALID");
	}
	const submissionFood = requireAppValue(
		food,
		400,
		"CATALOG_SUBMISSION_INVALID",
	);
	const guestActorId = user
		? undefined
		: await getOrCreateGuestProductActor({ cookies, url });

	const reviewFlagsValue = formData.get("reviewFlags");
	const submissionIntentValue = String(
		formData.get("submissionIntent") ?? "catalog_share",
	);
	const submissionIntent: CatalogSubmissionIntent =
		submissionIntentValue === "catalog_correction"
			? "catalog_correction"
			: submissionIntentValue === "catalog_share"
				? "catalog_share"
				: throwAppError(400, "CATALOG_SUBMISSION_INVALID");
	let reviewFlags: string[] = [];
	if (reviewFlagsValue) {
		try {
			const parsedFlags = JSON.parse(String(reviewFlagsValue));
			reviewFlags = Array.isArray(parsedFlags)
				? parsedFlags
						.filter((flag): flag is string => typeof flag === "string")
						.map((flag) => flag.trim())
						.filter(Boolean)
						.slice(0, 10)
				: [];
		} catch {
			throwAppError(400, "CATALOG_REVIEW_FLAGS_INVALID");
		}
	}

	const evidenceFiles = Object.fromEntries(
		(["front", "nutrition", "barcode"] as const).flatMap((role) => {
			const value = formData.get(`${role}Photo`);
			return value instanceof File && value.size > 0 ? [[role, value]] : [];
		}),
	) as ProductEvidenceFiles;
	const acquisition = await beginCatalogIntakeRequest(
		{ userId: user?.id ?? null, ...(guestActorId ? { guestActorId } : {}) },
		request,
		formData,
	);
	if (acquisition.replay) return acquisition.replay;
	let response: Response;
	let eligibilityChecked = false;
	try {
		if (user) await assertCanSubmitSharedProduct(user.id);
		else if (guestActorId) await assertCanSubmitGuestProduct(guestActorId);
		else throw new Error("A contribution actor is required.");
		eligibilityChecked = true;
		const [evidencePaths, frontImageCrop] = await Promise.all([
			user
				? uploadProductEvidence(user.id, evidenceFiles)
				: uploadProductEvidence(null, evidenceFiles, guestActorId),
			evidenceFiles.front
				? placeUploadedFrontPhoto(evidenceFiles.front, submissionFood)
				: null,
		]);
		const result = await submitCatalogIntake({
			actorUserId: user?.id ?? null,
			...(guestActorId ? { actorGuestId: guestActorId } : {}),
			food: submissionFood,
			evidencePaths,
			reviewFlags,
			frontImageCrop,
			intent: submissionIntent,
		});
		response = json(result, { status: 201 });
	} catch (submissionError) {
		if (submissionError instanceof ProductSubmissionBlockedError) {
			response = appIssueJson(
				submissionError.status,
				"CATALOG_SUBMISSION_BLOCKED",
				{ blockedUntil: submissionError.displayBlockedUntil },
			);
		} else {
			console.error(
				"[catalog submission] Product submission failed",
				submissionError,
			);
			response = eligibilityChecked
				? appIssueJson(500, "CATALOG_SUBMISSION_FAILED")
				: appIssueJson(503, "CATALOG_VALIDATION_UNAVAILABLE");
		}
	}
	// Completion stays outside the pipeline catch: a ledger outage must not replace
	// a successful catalog result with a contradictory recorded failure.
	await completeCatalogIntakeRequest(acquisition.handle, response);
	response.headers.set("idempotency-completed", "true");
	response.headers.set("cache-control", "private, no-store");
	return response;
};
