import type { Snippet } from "svelte";
import type {
	ImagePlacementGeometry,
	CardImagePlacementValue,
} from "$lib/utils/food/images/types";
import type { CardWarningFrameTone } from "$lib/components/common/display/CardWarningFrame/types";

export type ImagePlacementCardPreviewProps = {
	imageUrl: string;
	alt: string;
	value: CardImagePlacementValue;
	foodName?: string;
	category?: string;
	ariaLabel?: string;
	warningFrameTone?: CardWarningFrameTone | null;
	interactive?: boolean;
	/** Shown in the image lane while there is no image. */
	fallback?: Snippet;
	instructionsId?: string;
	onChange?: (value: CardImagePlacementValue) => void;
	onGeometryChange?: (geometry: ImagePlacementGeometry) => void;
	onError?: () => void;
};
