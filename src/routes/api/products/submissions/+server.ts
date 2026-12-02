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
import type { FoodItem } from "$lib/utils/food/types";
import type { CatalogSubmissionIntent } from "$lib/utils/products/catalog";
import {
	CURRENT_IMAGE_PLACEMENT_VERSION,
	constrainCardImagePlacement,
	isImageFitMode,
	isImagePlacementMethod,
	isImageRotationDegrees,
} from "$lib/utils/food/images/imagePlacement";
import type { ImagePlacementValue } from "$lib/utils/food/images/types";
import {
	appIssueJson,
	requireAppValue,
	throwAppError,
} from "$lib/server/errors/appError.server";
import { readLimitedFormData } from "$lib/server/security/requestBody.server";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const PRODUCT_SUBMISSION_REQUEST_MAX_BYTES = 25 * 1024 * 1024;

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
	const frontImageCropValue = formData.get("frontImageCrop");
	let frontImageCrop: ImagePlacementValue | null = null;
	if (frontImageCropValue) {
		try {
			const parsedCrop = JSON.parse(String(frontImageCropValue)) as {
				cropX?: unknown;
				cropY?: unknown;
				cropZoom?: unknown;
				rotationDegrees?: unknown;
				fitMode?: unknown;
				placementMethod?: unknown;
				suggestionVersion?: unknown;
				suggestionConfidence?: unknown;
			};
			const placementMethod = isImagePlacementMethod(parsedCrop.placementMethod)
				? parsedCrop.placementMethod
				: "manual";
			const usesSmartSuggestion =
				placementMethod === "automatic-ocr" ||
				placementMethod === "smart-ocr" ||
				placementMethod === "smart-ocr-adjusted";
			const suggestionVersion =
				typeof parsedCrop.suggestionVersion === "string"
					? parsedCrop.suggestionVersion.trim()
					: "";
			const suggestionConfidence = Number(parsedCrop.suggestionConfidence);
			if (
				![parsedCrop.cropX, parsedCrop.cropY, parsedCrop.cropZoom].every(
					(value) => Number.isFinite(Number(value)),
				) ||
				!isImageRotationDegrees(Number(parsedCrop.rotationDegrees ?? 0)) ||
				!isImageFitMode(parsedCrop.fitMode) ||
				(usesSmartSuggestion &&
					(!suggestionVersion || !Number.isFinite(suggestionConfidence)))
			) {
				throw new Error("Invalid image placement");
			}
			frontImageCrop = constrainCardImagePlacement({
				cropX: Number(parsedCrop.cropX),
				cropY: Number(parsedCrop.cropY),
				cropZoom: Number(parsedCrop.cropZoom),
				rotationDegrees: Number(
					parsedCrop.rotationDegrees ?? 0,
				) as ImagePlacementValue["rotationDegrees"],
				fitMode: parsedCrop.fitMode,
				placementVersion: CURRENT_IMAGE_PLACEMENT_VERSION,
				placementMethod,
				...(usesSmartSuggestion
					? {
							suggestionVersion,
							suggestionConfidence,
						}
					: {}),
			});
		} catch {
			throwAppError(400, "IMAGE_PLACEMENT_INVALID");
		}
	}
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
		const evidencePaths = user
			? await uploadProductEvidence(user.id, evidenceFiles)
			: await uploadProductEvidence(null, evidenceFiles, guestActorId);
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
