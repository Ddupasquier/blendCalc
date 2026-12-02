import type { FirstMixExampleMode } from "./firstMixExample";

export const FIRST_MIX_CONTEXT = Symbol("first-mix-progress");
export type FirstMixStep =
	"ingredients" | "amounts" | "nutrition" | "save" | "complete";

/** One layout/account owns this temporary guide; recipe data stays with Mix. */
export const createFirstMixProgress = () => {
	let exampleLoader: ((mode: FirstMixExampleMode) => Promise<boolean>) | null =
		null;
	let helpHandler: (() => boolean | Promise<boolean>) | null = null;
	const state = $state({
		active: false,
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
	return {
		state,
		reset({
			preserveIngredients = false,
		}: { preserveIngredients?: boolean } = {}) {
			state.exampleRequestId += 1;
			state.exampleBusy = false;
			state.step = "ingredients";
			if (!preserveIngredients) state.ingredientCount = 0;
			state.amountChanged = false;
			state.exampleError = "";
			state.exampleLoaded = false;
			state.exampleMode = null;
		},
		updateIngredients(count: number) {
			state.ingredientCount = count;
			if (count === 0 && state.step !== "complete") {
				state.step = "ingredients";
				state.amountChanged = false;
			}
		},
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
					state.exampleRequestId += 1;
					state.exampleBusy = false;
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
		cancelExample() {
			state.exampleRequestId += 1;
			state.exampleBusy = false;
			state.exampleError = "";
		},
		async loadExample(mode: FirstMixExampleMode) {
			if (state.exampleBusy || !exampleLoader) return false;
			const requestId = ++state.exampleRequestId;
			state.exampleBusy = true;
			state.exampleError = "";
			try {
				const loaded = await exampleLoader(mode);
				if (requestId !== state.exampleRequestId) return false;
				if (!loaded) {
					state.exampleError =
						"The example could not be added. Your Mix is unchanged. Try again or choose foods yourself.";
					return false;
				}
				state.exampleLoaded = true;
				state.exampleMode = mode;
				return true;
			} catch {
				if (requestId !== state.exampleRequestId) return false;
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
