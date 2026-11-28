export const FIRST_MIX_CONTEXT = Symbol("first-mix-progress");
export type FirstMixStep =
	"ingredients" | "amounts" | "nutrition" | "save" | "complete";

/** One layout/account owns this temporary guide; recipe data stays with Mix. */
export const createFirstMixProgress = () => {
	const state = $state({
		active: false,
		step: "ingredients" as FirstMixStep,
		ingredientCount: 0,
		amountChanged: false,
		focusRequest: 0,
	});
	return {
		state,
		reset() {
			state.step = "ingredients";
			state.ingredientCount = 0;
			state.amountChanged = false;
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
	};
};
export type FirstMixProgress = ReturnType<typeof createFirstMixProgress>;
