import { describe, expect, it } from "vitest";
import {
	buildSavedRecipesRouteHref,
	getActiveSavedRecipesRouteUrl,
	getSavedRecipeDetailsRecipeId,
	getSavedRecipesRouteState,
	getSavedRecipesRouteTitle,
	SAVED_RECIPES_ROUTE_OVERLAYS,
} from "$lib/utils/recipes/savedRecipesRouteState";

const url = (path: string) => new URL(path, "https://blendcalc.test");
const recipeId = "00000000-0000-4000-8000-000000000042";

describe("saved recipes route state", () => {
	it("parses the base view, the sort sheet, recipe details and a recall notice", () => {
		expect(getSavedRecipesRouteState(url("/saved"))).toEqual({
			overlay: null,
			recipeId: null,
		});
		expect(getSavedRecipesRouteState(url("/saved/sort"))).toEqual({
			overlay: SAVED_RECIPES_ROUTE_OVERLAYS.sort,
			recipeId: null,
		});
		expect(
			getSavedRecipesRouteState(url(`/saved/recipes/${recipeId}`)),
		).toEqual({ overlay: SAVED_RECIPES_ROUTE_OVERLAYS.details, recipeId });
		expect(
			getSavedRecipesRouteState(
				url(`/saved/recipes/${recipeId}/recall-notice`),
			),
		).toEqual({
			overlay: SAVED_RECIPES_ROUTE_OVERLAYS.recallNotice,
			recipeId,
		});
	});

	it("keeps a recipe's details open beneath its recall notice", () => {
		expect(
			getSavedRecipeDetailsRecipeId(
				getSavedRecipesRouteState(url(`/saved/recipes/${recipeId}`)),
			),
		).toBe(recipeId);
		expect(
			getSavedRecipeDetailsRecipeId(
				getSavedRecipesRouteState(
					url(`/saved/recipes/${recipeId}/recall-notice`),
				),
			),
		).toBe(recipeId);
		for (const path of ["/saved", "/saved/sort"]) {
			expect(
				getSavedRecipeDetailsRecipeId(getSavedRecipesRouteState(url(path))),
				path,
			).toBeNull();
		}
	});

	it("treats unknown or incomplete saved paths as the base view", () => {
		for (const path of [
			"/saved/recipes",
			`/saved/recipes/${recipeId}/notes`,
			`/saved/recipes/${recipeId}/recall-notice/extra`,
			"/saved/sort/extra",
			"/mix/save",
		]) {
			expect(getSavedRecipesRouteState(url(path)).overlay, path).toBeNull();
		}
	});

	it("builds overlay paths without discarding query modifiers", () => {
		expect(
			buildSavedRecipesRouteHref(url("/saved?next=add-ingredients"), {
				overlay: SAVED_RECIPES_ROUTE_OVERLAYS.recallNotice,
				recipeId,
			}),
		).toBe(`/saved/recipes/${recipeId}/recall-notice?next=add-ingredients`);
		expect(
			buildSavedRecipesRouteHref(url("/saved/sort?next=add-ingredients"), {
				overlay: null,
			}),
		).toBe("/saved?next=add-ingredients");
		expect(
			buildSavedRecipesRouteHref(url("/saved"), {
				overlay: SAVED_RECIPES_ROUTE_OVERLAYS.sort,
			}),
		).toBe("/saved/sort");
		expect(
			buildSavedRecipesRouteHref(url("/saved?next=add-ingredients"), {
				overlay: SAVED_RECIPES_ROUTE_OVERLAYS.details,
				recipeId,
			}),
		).toBe(`/saved/recipes/${recipeId}?next=add-ingredients`);
	});

	it("prefers shallow navigation state over the loaded URL", () => {
		expect(
			getActiveSavedRecipesRouteUrl(
				url("/saved"),
				`/saved/recipes/${recipeId}/recall-notice`,
			).pathname,
		).toBe(`/saved/recipes/${recipeId}/recall-notice`);
		expect(getActiveSavedRecipesRouteUrl(url("/saved/sort")).pathname).toBe(
			"/saved/sort",
		);
	});

	it("provides descriptive titles for overlay routes", () => {
		expect(getSavedRecipesRouteTitle(url("/saved"))).toBe("Saved Recipes");
		expect(getSavedRecipesRouteTitle(url("/saved/sort"))).toBe(
			"Sort Saved Recipes",
		);
		expect(getSavedRecipesRouteTitle(url(`/saved/recipes/${recipeId}`))).toBe(
			"Saved Recipe Details",
		);
		expect(
			getSavedRecipesRouteTitle(
				url(`/saved/recipes/${recipeId}/recall-notice`),
			),
		).toBe("Saved Recipe Recall Notice");
	});
});
