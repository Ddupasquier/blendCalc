export const FIRST_MIX_CONTEXT = Symbol("first-mix-progress");
export type FirstMixStep =
	"ingredients" | "amounts" | "nutrition" | "save" | "complete";
export type InventoryAvailability = "available" | "empty" | "unknown";

/** One layout/account owns this temporary guide; recipe data stays with Mix. */
export const createFirstMixProgress = () => {
	let helpHandler: (() => boolean | Promise<boolean>) | null = null;
	let inventoryReader = $state<(() => InventoryAvailability) | null>(null);
	const state = $state({
		active: false,
		lessonActive: false,
		step: "ingredients" as FirstMixStep,
		ingredientCount: 0,
		amountChanged: false,
		focusRequest: 0,
		/** The guide could not open the recipe workspace. */
		guideError: "",
	});
	return {
		state,
		get inventoryAvailability(): InventoryAvailability {
			return inventoryReader?.() ?? "unknown";
		},
		registerInventoryReader(reader: () => InventoryAvailability) {
			inventoryReader = reader;
			return () => {
				if (inventoryReader === reader) inventoryReader = null;
			};
		},
		reset({
			preserveIngredients = false,
		}: { preserveIngredients?: boolean } = {}) {
			state.guideError = "";
			state.step = "ingredients";
			if (!preserveIngredients) state.ingredientCount = 0;
			state.amountChanged = false;
		},
		updateIngredients(count: number) {
			state.ingredientCount = count;
			if (count === 0 && state.step !== "complete") {
				state.step = "ingredients";
				state.amountChanged = false;
			}
		},
		// The Mix controller emits this only after accepting a changed amount.
		amountChanged() {
			if (state.active) state.amountChanged = true;
		},
		recipeSaved() {
			if (state.active && state.ingredientCount > 0) state.step = "complete";
		},
		requestFocus() {
			state.focusRequest += 1;
		},
		registerHelpHandler(handler: () => boolean | Promise<boolean>) {
			helpHandler = handler;
			return () => {
				if (helpHandler === handler) helpHandler = null;
			};
		},
		async requestHelp() {
			try {
				return (await helpHandler?.()) === true;
			} catch {
				return false;
			}
		},
	};
};
export type FirstMixProgress = ReturnType<typeof createFirstMixProgress>;
