import type { Snippet } from "svelte";
import type {
	ImagePlacementGeometry,
	CardImagePlacementValue,
} from "$lib/utils/food/images/types";

export type IngredientCardMediaLaneProps = {
	imageUrl?: string;
	alt?: string;
	value?: CardImagePlacementValue;
	fallback?: Snippet;
	decorative?: boolean;
	loading?: "eager" | "lazy";
	onGeometryChange?: (geometry: ImagePlacementGeometry) => void;
	onError?: () => void;
};
