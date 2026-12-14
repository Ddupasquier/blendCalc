/** The selection bar; selection starts from a card's long press or its actions menu. */
export type IngredientBulkActionsProps = {
	selectedCount: number;
	selectableCount: number;
	moveTargetLabel: string;
	moving?: boolean;
	onSelectAll: () => void;
	onCancel: () => void;
	onMove: () => void;
};
