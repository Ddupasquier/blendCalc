import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "$lib/types/database.types";
import { fetchWithExternalRequestPolicy } from "$lib/server/http/externalRequest.server";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import { completeServerBackgroundTask } from "$lib/server/runtime/backgroundTask.server";
import { normalizeImageUpload } from "$lib/server/uploads/normalizeImageUpload.server";
import {
	constrainCardImagePlacement,
	normalizeImageRotationDegrees,
} from "$lib/utils/food/images/imagePlacement";
import type { ImagePlacementValue } from "$lib/utils/food/images/types";
import type { FoodImageAsset } from "$lib/utils/food/types";
import {
	isProfileAvatarType,
	matchesAvatarFileSignature,
} from "$lib/utils/profile/profileValidation";
import {
	PRODUCT_EVIDENCE_BUCKET,
	PRODUCT_EVIDENCE_MAX_BYTES,
} from "./productEvidence.server";
import { placeProductImageAutomatically } from "./automaticFoodImagePlacement.server";
import { MODEL_IMAGE_PLACEMENT_VERSION } from "$lib/utils/food/images/modelImagePlacement";

const PUBLIC_FOOD_IMAGE_BUCKET = "food-image-assets";
const PUBLIC_FOOD_IMAGE_MAX_DIMENSION = 4096;
const AUTOMATIC_PLACEMENT_MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const AUTOMATIC_PLACEMENT_TIMEOUT_MILLISECONDS = 20_000;
/**
 * The request timeout ends when the headers arrive, and Open Food Facts can send a
 * photo very slowly, so the whole download has its own limit.
 */
const AUTOMATIC_PLACEMENT_DOWNLOAD_MILLISECONDS = 60_000;
/** Covers the model's one or two looks; the text recognition stand-in has no deadline. */
const MODEL_PLACEMENT_TIMEOUT_MILLISECONDS = 45_000;
const FOOD_IMAGE_PLACEMENT_STATE_COLUMNS =
	"source,source_reference,image_role,image_url,status,barcode,shared_product_id,crop_x,crop_y,crop_zoom,rotation_degrees,fit_mode,placement_version,placement_method,placement_suggestion_version,placement_revision,crop_source,approved_by,approved_at";

type FoodImageAssetRow =
	Database["public"]["Tables"]["food_image_assets"]["Row"];
export type FoodImagePlacementState = Pick<
	FoodImageAssetRow,
	| "source"
	| "source_reference"
	| "image_role"
	| "image_url"
	| "status"
	| "barcode"
	| "shared_product_id"
	| "crop_x"
	| "crop_y"
	| "crop_zoom"
	| "rotation_degrees"
	| "fit_mode"
	| "placement_version"
	| "placement_method"
	| "placement_suggestion_version"
	| "placement_revision"
	| "crop_source"
	| "approved_by"
	| "approved_at"
>;

export type FoodImagePlacementValues = Partial<ImagePlacementValue> & {
	cropSource?: FoodImageAsset["cropSource"] | null;
	suggestionAcceptedAt?: string | null;
};

const normalizePlacement = (
	value: FoodImagePlacementValues = {},
	suggestionAcceptedAt?: string | null,
) => {
	const placement = constrainCardImagePlacement(value);
	const usesSmartSuggestion =
		placement.placementMethod === "automatic-ocr" ||
		placement.placementMethod === "smart-ocr" ||
		placement.placementMethod === "smart-ocr-adjusted";
	return {
		crop_x: placement.cropX,
		crop_y: placement.cropY,
		crop_zoom: placement.cropZoom,
		rotation_degrees: placement.rotationDegrees,
		fit_mode: placement.fitMode,
		placement_version: placement.placementVersion,
		crop_source: value.cropSource ?? "auto",
		placement_method: placement.placementMethod ?? "manual",
		placement_suggestion_version: usesSmartSuggestion
			? (placement.suggestionVersion ?? null)
			: null,
		placement_suggestion_confidence: usesSmartSuggestion
			? (placement.suggestionConfidence ?? null)
			: null,
		placement_suggestion_accepted_at: usesSmartSuggestion
			? (suggestionAcceptedAt ?? value.suggestionAcceptedAt ?? null)
			: null,
	};
};

const getOpenFoodFactsFullImageUrl = (imageUrl: string) => {
	const parsedUrl = new URL(imageUrl);
	if (parsedUrl.hostname !== "images.openfoodfacts.org") {
		throw new Error("Open Food Facts image host was not recognized.");
	}
	parsedUrl.pathname = parsedUrl.pathname.replace(
		/\.(?:100|200|400)\.jpg$/i,
		".full.jpg",
	);
	return parsedUrl.toString();
};

/** Reads the photo until it ends, passes the size limit or `signal` aborts. */
const readAutomaticPlacementImageBody = async (
	response: Response,
	signal: AbortSignal,
) => {
	if (!response.body) throw new Error("Image response had no body.");
	const reader = response.body.getReader();
	const stopReading = () => void reader.cancel().catch(() => undefined);
	signal.addEventListener("abort", stopReading, { once: true });
	const chunks: Uint8Array[] = [];
	let byteLength = 0;
	let finished = false;
	try {
		while (!signal.aborted) {
			const { done, value } = await reader.read();
			if (done) {
				finished = true;
				break;
			}
			byteLength += value.byteLength;
			if (byteLength > AUTOMATIC_PLACEMENT_MAX_IMAGE_BYTES) {
				throw new Error("Image exceeds the automatic-placement size limit.");
			}
			chunks.push(value);
		}
		// A cancelled read ends like a finished one, so the signal decides.
		signal.throwIfAborted();
	} finally {
		signal.removeEventListener("abort", stopReading);
		if (!finished || signal.aborted) stopReading();
	}
	const imageBytes = new Uint8Array(byteLength);
	let offset = 0;
	for (const chunk of chunks) {
		imageBytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return imageBytes;
};

const fetchAutomaticPlacementImage = async (
	imageUrl: string,
	signal: AbortSignal,
) => {
	const response = await fetchWithExternalRequestPolicy(
		getOpenFoodFactsFullImageUrl(imageUrl),
		{
			redirect: "follow",
			timeoutMilliseconds: AUTOMATIC_PLACEMENT_TIMEOUT_MILLISECONDS,
			signal,
		},
	);
	if (!response.ok) {
		throw new Error(`Image request failed with ${response.status}.`);
	}
	const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
	if (!contentType.startsWith("image/")) {
		throw new Error("Image URL did not return an image.");
	}
	const contentLength = Number(response.headers.get("content-length"));
	if (
		Number.isFinite(contentLength) &&
		contentLength > AUTOMATIC_PLACEMENT_MAX_IMAGE_BYTES
	) {
		throw new Error("Image exceeds the automatic-placement size limit.");
	}
	return readAutomaticPlacementImageBody(response, signal);
};

/** Nobody placed or approved the photo, so the server may choose how it is shown. */
const isServerPlacementCandidate = (row: FoodImagePlacementState) =>
	row.source === "open-food-facts" &&
	row.image_role === "front" &&
	Boolean(row.source_reference) &&
	row.status === "active" &&
	row.crop_source === "auto" &&
	!row.approved_by &&
	!row.approved_at;

/** The placement every Open Food Facts photo arrives with. */
const hasArrivalPlacement = (row: FoodImagePlacementState) =>
	row.placement_method === "default" &&
	Number(row.placement_version) === 2 &&
	row.fit_mode === "contain" &&
	Number(row.crop_x) === 50 &&
	Number(row.crop_y) === 50 &&
	Number(row.crop_zoom) === 1 &&
	Number(row.rotation_degrees) === 0;

/**
 * Also true for placements text recognition chose, or an older model version, so a
 * later pass can let the current model decide.
 */
export const canReplaceFoodImagePlacement = (row: FoodImagePlacementState) =>
	isServerPlacementCandidate(row) &&
	(hasArrivalPlacement(row) ||
		(row.placement_method === "automatic-ocr" &&
			row.placement_suggestion_version !== MODEL_IMAGE_PLACEMENT_VERSION));

export type StoredFoodImagePlacementOutcome =
	| "placed-by-model"
	| "placed-by-text-recognition"
	| "left-as-is"
	| "reader-unavailable"
	| "changed-meanwhile"
	| "stopped-at-time-limit"
	| "failed";

/**
 * Places a stored photo and writes the result only when nobody changed or approved
 * it meanwhile: the trigger raises `placement_revision` on every placement change.
 */
export const placeStoredFoodImage = async ({
	row,
	productName,
	brandName,
	textRecognitionStandIn,
	signal,
}: {
	row: FoodImagePlacementState;
	productName: string;
	brandName?: string;
	textRecognitionStandIn: boolean;
	/**
	 * The caller's time limit, such as the daily pass's. It stops the download and the
	 * model's looks; a placement already chosen is still written.
	 */
	signal?: AbortSignal;
}): Promise<StoredFoodImagePlacementOutcome> => {
	try {
		const downloadLimit = AbortSignal.timeout(
			AUTOMATIC_PLACEMENT_DOWNLOAD_MILLISECONDS,
		);
		const imageBytes = await fetchAutomaticPlacementImage(
			row.image_url,
			signal ? AbortSignal.any([signal, downloadLimit]) : downloadLimit,
		);
		const { reader, placement } = await placeProductImageAutomatically({
			imageBytes,
			productName,
			brandName,
			textRecognitionStandIn,
			timeoutMilliseconds: MODEL_PLACEMENT_TIMEOUT_MILLISECONDS,
			signal,
		});
		if (!placement) {
			if (signal?.aborted) return "stopped-at-time-limit";
			return reader === "none" ? "reader-unavailable" : "left-as-is";
		}
		const { data, error } = await getSupabaseAdminClient()
			.from("food_image_assets")
			.update(normalizePlacement({ ...placement, cropSource: "auto" }))
			.eq("source", row.source)
			.eq("source_reference", row.source_reference ?? "")
			.eq("image_role", row.image_role)
			.eq("status", "active")
			.eq("placement_revision", row.placement_revision)
			.eq("crop_source", "auto")
			.is("approved_by", null)
			.is("approved_at", null)
			.select("source_reference");
		if (error) throw error;
		if (!data?.length) return "changed-meanwhile";
		return reader === "model"
			? "placed-by-model"
			: "placed-by-text-recognition";
	} catch (error) {
		if (signal?.aborted) return "stopped-at-time-limit";
		console.warn("[product image placement] Placement could not be completed", {
			reason: "placement-failed",
			errorType: error instanceof Error ? error.name : typeof error,
		});
		return "failed";
	}
};

/** Newest first: photos the server may still place, for the daily catalog pass. */
export const listReplaceableFoodImagePlacements = async (limit: number) => {
	const { data, error } = await getSupabaseAdminClient()
		.from("food_image_assets")
		.select(FOOD_IMAGE_PLACEMENT_STATE_COLUMNS)
		.eq("source", "open-food-facts")
		.eq("image_role", "front")
		.eq("status", "active")
		.eq("crop_source", "auto")
		.is("approved_by", null)
		.is("approved_at", null)
		.or(
			`placement_method.eq.default,and(placement_method.eq.automatic-ocr,placement_suggestion_version.neq.${MODEL_IMAGE_PLACEMENT_VERSION})`,
		)
		.order("fetched_at", { ascending: false })
		.limit(limit);
	if (error) throw error;
	return (data ?? []).filter(canReplaceFoodImagePlacement);
};

export const persistFoodImageAsset = async ({
	image,
	barcode,
	sharedProductId,
	productName,
	brandName,
}: {
	image?: FoodImageAsset | null;
	barcode?: string | null;
	sharedProductId?: string | null;
	productName?: string;
	brandName?: string;
}) => {
	if (!image?.imageUrl || !image.sourceReference) return;

	const admin = getSupabaseAdminClient();
	const payload = {
		barcode: barcode || null,
		shared_product_id: sharedProductId || null,
		source: image.source,
		source_reference: image.sourceReference,
		image_role: image.role,
		image_url: image.imageUrl,
		thumbnail_url: image.thumbnailUrl ?? null,
		storage_path: image.storagePath ?? null,
		license_name: image.licenseName,
		license_url: image.licenseUrl ?? null,
		attribution_text: image.attributionText ?? null,
		confidence: image.confidence,
		...normalizePlacement({
			...image,
			cropSource: image.cropSource ?? "auto",
		}),
		approved_by: image.approvedBy ?? null,
		approved_at: image.approvedAt ?? null,
		status: "active",
		fetched_at: image.fetchedAt ?? new Date().toISOString(),
	};

	const { data: storedImage, error } = await admin
		.from("food_image_assets")
		.upsert(payload, {
			onConflict: "source,source_reference,image_role",
		})
		.select(FOOD_IMAGE_PLACEMENT_STATE_COLUMNS)
		.single();

	if (error) throw error;

	if (
		productName?.trim() &&
		isServerPlacementCandidate(storedImage) &&
		hasArrivalPlacement(storedImage)
	) {
		void completeServerBackgroundTask(
			placeStoredFoodImage({
				row: storedImage,
				productName: productName.trim(),
				brandName: brandName?.trim(),
				textRecognitionStandIn: true,
			}),
		);
	}
};

export const publishModeratedFoodImageAsset = async ({
	barcode,
	sharedProductId,
	evidencePath,
	moderatorId,
	crop,
}: {
	barcode?: string | null;
	sharedProductId?: string | null;
	evidencePath: string;
	moderatorId: string;
	crop?: FoodImagePlacementValues;
}) => {
	if (!evidencePath || (!barcode && !sharedProductId)) return null;

	const admin = getSupabaseAdminClient();
	const { data: evidence, error: downloadError } = await admin.storage
		.from(PRODUCT_EVIDENCE_BUCKET)
		.download(evidencePath);
	if (downloadError || !evidence) {
		throw (
			downloadError ?? new Error("Product image evidence could not be loaded.")
		);
	}

	if (!isProfileAvatarType(evidence.type)) {
		throw new Error("Product image evidence has an unsupported file type.");
	}
	const evidenceBytes = new Uint8Array(await evidence.arrayBuffer());
	if (!matchesAvatarFileSignature(evidenceBytes, evidence.type)) {
		throw new Error("Product image evidence does not match its file type.");
	}
	const normalizedImage = await normalizeImageUpload({
		bytes: evidenceBytes,
		maximumOutputBytes: PRODUCT_EVIDENCE_MAX_BYTES,
		maximumWidth: PUBLIC_FOOD_IMAGE_MAX_DIMENSION,
		maximumHeight: PUBLIC_FOOD_IMAGE_MAX_DIMENSION,
	});
	const safeBarcode = barcode ?? "shared-product";
	const storagePath = `${safeBarcode}/${sharedProductId ?? randomUUID()}/front.${normalizedImage.extension}`;
	const { error: uploadError } = await admin.storage
		.from(PUBLIC_FOOD_IMAGE_BUCKET)
		.upload(storagePath, normalizedImage.bytes, {
			contentType: normalizedImage.contentType,
			upsert: true,
		});
	if (uploadError) throw uploadError;

	const { data: publicUrlData } = admin.storage
		.from(PUBLIC_FOOD_IMAGE_BUCKET)
		.getPublicUrl(storagePath);
	const imageUrl = publicUrlData.publicUrl;
	const now = new Date().toISOString();

	const payload = {
		barcode: barcode || null,
		shared_product_id: sharedProductId || null,
		source: "community-reviewed" as const,
		source_reference: storagePath,
		image_role: "front" as const,
		image_url: imageUrl,
		thumbnail_url: imageUrl,
		storage_path: storagePath,
		license_name: "Community submitted product image",
		license_url: null,
		attribution_text: "blendCalc community submission",
		confidence: "moderator-reviewed" as const,
		...normalizePlacement(
			{
				...crop,
				cropSource: crop?.cropSource ?? "moderator",
			},
			now,
		),
		approved_by: moderatorId,
		approved_at: now,
		status: "active",
		fetched_at: now,
	};

	const { error: upsertError } = await admin
		.from("food_image_assets")
		.upsert(payload, {
			onConflict: "source,source_reference,image_role",
		});
	if (upsertError) throw upsertError;

	return {
		source: payload.source,
		sourceReference: payload.source_reference,
		role: payload.image_role,
		imageUrl,
		thumbnailUrl: imageUrl,
		storagePath,
		licenseName: payload.license_name,
		attributionText: payload.attribution_text,
		confidence: payload.confidence,
		cropX: payload.crop_x,
		cropY: payload.crop_y,
		cropZoom: payload.crop_zoom,
		rotationDegrees: payload.rotation_degrees,
		fitMode: payload.fit_mode,
		placementVersion: payload.placement_version,
		cropSource: payload.crop_source,
		placementMethod: payload.placement_method,
		suggestionVersion: payload.placement_suggestion_version ?? undefined,
		suggestionConfidence: payload.placement_suggestion_confidence ?? undefined,
		suggestionAcceptedAt: payload.placement_suggestion_accepted_at ?? undefined,
		approvedBy: moderatorId,
		approvedAt: now,
		fetchedAt: now,
	} satisfies FoodImageAsset;
};

export const updateFoodImageAssetPlacement = async ({
	source,
	sourceReference,
	role,
	client,
	crop,
	baseRevision,
	imageUrl,
}: {
	source: FoodImageAsset["source"];
	sourceReference: string;
	role: FoodImageAsset["role"];
	client: SupabaseClient<Database>;
	crop: FoodImagePlacementValues;
	baseRevision: number;
	imageUrl: string;
}) => {
	const target = await client
		.from("food_image_assets")
		.select("id")
		.eq("source", source)
		.eq("source_reference", sourceReference)
		.eq("image_role", role)
		.eq("status", "active")
		.maybeSingle();
	if (target.error) throw target.error;
	if (!target.data) return null;
	const published = await client.rpc("publish_food_image_placement", {
		p_image_id: target.data.id,
		p_image_url: imageUrl,
		p_revision: baseRevision,
		p_placement: constrainCardImagePlacement(crop) as unknown as Json,
	});
	if (published.error) throw published.error;
	const { data, error } = await client
		.from("food_image_assets")
		.select(
			"id, placement_revision, source, source_reference, image_role, image_url, thumbnail_url, storage_path, license_name, license_url, attribution_text, confidence, canonical_status, canonical_selection_method, canonical_selected_at, crop_x, crop_y, crop_zoom, rotation_degrees, fit_mode, placement_version, crop_source, placement_method, placement_suggestion_version, placement_suggestion_confidence, placement_suggestion_accepted_at, approved_by, approved_at, fetched_at",
		)
		.eq("id", target.data.id)
		.maybeSingle();
	if (error) throw error;
	if (!data) return null;

	return {
		assetId: data.id,
		placementRevision: data.placement_revision,
		source: data.source as FoodImageAsset["source"],
		sourceReference: data.source_reference ?? undefined,
		role: data.image_role as FoodImageAsset["role"],
		imageUrl: data.image_url,
		thumbnailUrl: data.thumbnail_url ?? undefined,
		storagePath: data.storage_path ?? undefined,
		licenseName: data.license_name,
		licenseUrl: data.license_url ?? undefined,
		attributionText: data.attribution_text ?? undefined,
		confidence: data.confidence as FoodImageAsset["confidence"],
		canonicalStatus: data.canonical_status as NonNullable<
			FoodImageAsset["canonicalStatus"]
		>,
		canonicalSelectionMethod:
			(data.canonical_selection_method as FoodImageAsset["canonicalSelectionMethod"]) ??
			undefined,
		canonicalSelectedAt: data.canonical_selected_at ?? undefined,
		cropX: data.crop_x,
		cropY: data.crop_y,
		cropZoom: data.crop_zoom,
		rotationDegrees: normalizeImageRotationDegrees(data.rotation_degrees),
		fitMode: data.fit_mode as FoodImageAsset["fitMode"],
		placementVersion: data.placement_version,
		cropSource: data.crop_source as FoodImageAsset["cropSource"],
		placementMethod: data.placement_method as FoodImageAsset["placementMethod"],
		suggestionVersion: data.placement_suggestion_version ?? undefined,
		suggestionConfidence:
			data.placement_suggestion_confidence === null
				? undefined
				: Number(data.placement_suggestion_confidence),
		suggestionAcceptedAt: data.placement_suggestion_accepted_at ?? undefined,
		approvedBy: data.approved_by ?? undefined,
		approvedAt: data.approved_at ?? undefined,
		fetchedAt: data.fetched_at,
	} satisfies FoodImageAsset;
};
