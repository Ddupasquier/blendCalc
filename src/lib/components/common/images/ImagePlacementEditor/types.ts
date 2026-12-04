import type {
	CardImagePlacementValue,
	ImagePlacementGeometry,
} from "$lib/utils/food/images/types";
import type { CardWarningFrameTone } from "$lib/components/common/display/CardWarningFrame/types";

export type ImagePlacementEditorProps = {
	imageUrl: string;
	alt: string;
	value: CardImagePlacementValue;
	foodName?: string;
	brandName?: string;
	category?: string;
	title?: string;
	description?: string;
	showIntro?: boolean;
	editable?: boolean;
	showRestoreDefault?: boolean;
	warningFrameTone?: CardWarningFrameTone | null;
	smartPlacementSource?: Blob | string;
	automaticallyPlaceNewImage?: boolean;
	onPlacementProcessingStateChange?: (busy: boolean) => void;
	onChange?: (value: CardImagePlacementValue) => void;
	onGeometryChange?: (geometry: ImagePlacementGeometry) => void;
};
