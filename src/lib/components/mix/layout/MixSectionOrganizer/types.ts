import type { MixSectionId } from "$lib/utils/mix/ui/mixSectionOrder";

export type MixSectionOrganizerProps = {
	order: MixSectionId[];
	fixedSections?: MixSectionId[];
	unavailableSections?: Partial<Record<MixSectionId, string>>;
	hiddenSections?: MixSectionId[];
	onVisibilityChange?: (sectionId: MixSectionId, visible: boolean) => void;
	busy?: boolean;
	error?: string;
	onOrderChange: (order: MixSectionId[]) => void;
	onOrderCommit: (order: MixSectionId[]) => void;
	onDone: () => void;
};

export type MixSectionDragPosition = {
	top: number;
	left: number;
	width: number;
	height: number;
	pointerOffsetY: number;
};

export type MixSectionDragTarget = {
	sectionId: MixSectionId;
	bounds: DOMRect;
	distance: number;
};

export type MixSectionRowControl =
	"handle" | "move-up" | "move-down" | "visibility";

export type MixSectionFocusedControl = {
	sectionId: MixSectionId;
	control: MixSectionRowControl;
};
