import type { FoodImageAsset } from "$lib/utils/food/types";
import type { PhotoUploadStatus } from "$lib/components/common/forms/PhotoUploadInput/types";

export type ProductImageEvidenceInputProps = {
	trustedImage?: FoodImageAsset;
	frontPhoto: File | null;
	required?: boolean;
	requireFreshPhoto?: boolean;
	description?: string;
	uploadStatus?: PhotoUploadStatus;
	uploadProgress?: number | null;
	onFrontPhotoChange: (file: File | null) => void;
	/** Reports the prepared preview of the chosen photo, or "" without one. */
	onPreviewUrlChange?: (url: string) => void;
};
