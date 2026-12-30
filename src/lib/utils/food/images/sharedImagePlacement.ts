import type { FoodImageAsset } from "$lib/utils/food/types";
import type { ImagePlacementValue } from "./types";
import { normalizeImagePlacement } from "./imagePlacement";
import {
	createUserFacingErrorFromResponse,
	createUserFacingIssueError,
} from "$lib/utils/errors/userFacingErrors";

/** Moderators only: changes how this photo is shown to everyone. */
export const publishImagePlacement = async (
	image: FoodImageAsset,
	placement: ImagePlacementValue,
): Promise<FoodImageAsset> => {
	const value = normalizeImagePlacement(placement);
	const response = await fetch("/api/food-images/crop", {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			source: image.source,
			sourceReference: image.sourceReference,
			role: image.role,
			baseRevision: image.placementRevision ?? 0,
			imageUrl: image.imageUrl,
			cropX: value.cropX,
			cropY: value.cropY,
			cropZoom: value.cropZoom,
			rotationDegrees: value.rotationDegrees,
			fitMode: value.fitMode,
			placementMethod: value.placementMethod,
			suggestionVersion: value.suggestionVersion,
			suggestionConfidence: value.suggestionConfidence,
		}),
	});
	if (!response.ok)
		throw await createUserFacingErrorFromResponse(
			response,
			"IMAGE_PLACEMENT_SAVE_UNCONFIRMED",
		);
	const data = (await response.json()) as { image?: FoodImageAsset };
	if (!data.image)
		throw createUserFacingIssueError("IMAGE_PLACEMENT_SAVE_UNCONFIRMED");
	return data.image;
};
