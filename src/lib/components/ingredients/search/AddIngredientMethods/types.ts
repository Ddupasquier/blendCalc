export type AddIngredientMethodsProps = {
	/** A barcode lookup is running; the scan card shows progress and cannot start another. */
	scanning?: boolean;
	/** One quiet row of buttons instead of cards, for when search results need the room. */
	compact?: boolean;
	onScan?: (event?: MouseEvent) => void;
	onManualEntry?: () => void;
};
