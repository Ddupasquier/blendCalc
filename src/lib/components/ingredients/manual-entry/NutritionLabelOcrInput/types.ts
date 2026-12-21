import type { ManualEntryNutrientDefinition } from "$lib/utils/food/nutrients/nutrientDefinitions";
import type { NutrientRelationshipRule } from "$lib/utils/food/nutrients/nutrientRelationshipRules";
import type { NutritionLabelOcrMapping } from "$lib/utils/food/ocr/nutritionLabelOcr";
import type { NormalizedImageCrop } from "$lib/utils/food/images/selectedImagePreview";
import type { NutritionLabelOcrApplyPayload } from "../formTypes";
import type {
	NutritionLabelOcrJobResult,
	NutritionLabelOcrJobStatus,
} from "$lib/utils/food/ocr/nutritionLabelOcrJobs";

export type NutritionLabelOcrJobRunner = (options: {
	file: File;
	crop: NormalizedImageCrop;
	onPrepared?: () => void;
	onJobId?: (jobId: string) => void;
	onStatus?: (status: NutritionLabelOcrJobStatus) => void;
	onUploadProgress?: (progress: number | null) => void;
	signal?: AbortSignal;
}) => Promise<{ jobId: string; result: NutritionLabelOcrJobResult }>;

export type NutritionLabelOcrInputProps = {
	mappings: NutritionLabelOcrMapping[];
	/** Every nutrient field of the form: suggestions use its names and skip nutrients it lacks. */
	nutrientFields: ManualEntryNutrientDefinition[];
	photo: File | null;
	/** Part-of-total rules from the catalog; a read value that breaks one is held back. */
	relationshipRules?: NutrientRelationshipRule[];
	/** Keeps element ids apart when the reader appears twice, as on the scan card. */
	idPrefix?: string;
	/** Leave the heading out where the surrounding card already asks for the photo. */
	hideHeading?: boolean;
	/** True for an alcoholic drink, whose Calories exceed what its macros explain. */
	caloriesMayExceedMacros?: boolean;
	runJob?: NutritionLabelOcrJobRunner;
	onPhotoChange: (file: File | null) => void;
	onApply: (payload: NutritionLabelOcrApplyPayload) => void;
};
