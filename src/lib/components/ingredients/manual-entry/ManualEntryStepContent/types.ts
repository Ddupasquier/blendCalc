import type { ManualEntryStepId } from "../formTypes";
import type { IdentityStepProps } from "../steps/IdentityStep/types";
import type { NutrientStepProps } from "../steps/NutrientStep/types";
import type { ServingsStepProps } from "../steps/ServingsStep/types";
import type { ListCardPreviewProps } from "../ListCardPreview/types";
import type { ShareStepProps } from "../steps/ShareStep/types";

export type ManualEntryStepContentProps = {
	identity: IdentityStepProps;
	servings: ServingsStepProps;
	macros: NutrientStepProps;
	extended: NutrientStepProps;
	share: ShareStepProps;
	/** The saved card, shown while the food is headed for a list. */
	preview?: ListCardPreviewProps | null;
	/** Whether the collapsed label details are open. */
	moreOpen: boolean;
	/** Names the first groups behind the collapsed row, from the database. */
	moreSummary: string;
	warningMessage?: string;
	warningStep?: ManualEntryStepId | null;
	onMoreOpenChange: (open: boolean) => void;
};
