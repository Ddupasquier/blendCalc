import type { FirstMixExampleMode } from "./firstMixExample";

export const FIRST_MIX_CONTEXT = Symbol("first-mix-progress");
export type FirstMixStep =
	"ingredients" | "amounts" | "nutrition" | "save" | "complete";
export type InventoryAvailability = "available" | "empty" | "unknown";

/** One layout/account owns this temporary guide; recipe data stays with Mix. */
export const createFirstMixProgress = () => {
	let exampleLoader: ((mode: FirstMixExampleMode) => Promise<boolean>) | null =
		null;
	let helpHandler: (() => boolean | Promise<boolean>) | null = null;
	let inventoryReader = $state<(() => InventoryAvailability) | null>(null);
	const state = $state({
		active: false,
		lessonActive: false,
		step: "ingredients" as FirstMixStep,
		ingredientCount: 0,
		amountChanged: false,
		focusRequest: 0,
		exampleBusy: false,
		exampleError: "",
		exampleLoaded: false,
		exampleMode: null as FirstMixExampleMode | null,
		exampleRequestId: 0,
	});
	const invalidateExample = () => {
		state.exampleRequestId += 1;
		state.exampleBusy = false;
		state.exampleError = "";
		state.exampleLoaded = false;
		state.exampleMode = null;
	};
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
			invalidateExample();
			state.step = "ingredients";
			if (!preserveIngredients) state.ingredientCount = 0;
			state.amountChanged = false;
		},
		updateIngredients(count: number) {
			if (count === 0 && state.ingredientCount > 0) invalidateExample();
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
		registerExampleLoader(
			loader: (mode: FirstMixExampleMode) => Promise<boolean>,
		) {
			exampleLoader = loader;
			return () => {
				if (exampleLoader === loader) {
					exampleLoader = null;
					invalidateExample();
				}
			};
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
		invalidateExample,
		cancelExample: invalidateExample,
		async loadExample(mode: FirstMixExampleMode) {
			if (!state.lessonActive || state.exampleBusy || !exampleLoader)
				return false;
			const requestId = ++state.exampleRequestId;
			state.exampleBusy = true;
			state.exampleError = "";
			try {
				const loaded = await exampleLoader(mode);
				if (!state.lessonActive || requestId !== state.exampleRequestId)
					return false;
				if (!loaded) {
					state.exampleError =
						"The example could not be added. Your Mix is unchanged. Try again or choose foods yourself.";
					return false;
				}
				state.exampleLoaded = true;
				state.exampleMode = mode;
				return true;
			} catch {
				if (!state.lessonActive || requestId !== state.exampleRequestId)
					return false;
				state.exampleError =
					"The example could not be added. Your Mix is unchanged. Try again or choose foods yourself.";
				return false;
			} finally {
				if (requestId === state.exampleRequestId) state.exampleBusy = false;
			}
		},
	};
};
export type FirstMixProgress = ReturnType<typeof createFirstMixProgress>;
