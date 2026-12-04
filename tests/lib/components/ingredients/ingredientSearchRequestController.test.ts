import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FoodItem } from "$lib/utils/food/types";

const searchFoodPage = vi.hoisted(() => vi.fn());

vi.mock("$app/env", () => ({ browser: true }));
vi.mock("$lib/utils/food/sources/fdc", () => ({ searchFoodPage }));

import { createIngredientSearchRequestController } from "$lib/components/ingredients/search/IngredientSearch/ingredientSearchRequestController.svelte";

const food = (fdcId: number, description: string): FoodItem => ({
	fdcId,
	description,
	foodNutrients: [],
});

describe("createIngredientSearchRequestController", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.clearAllMocks();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("debounces a search and records its pagination state", async () => {
		searchFoodPage.mockResolvedValue({
			foods: [food(1, "Apple, raw")],
			hasMore: true,
			nextOffset: 1,
			total: 2,
		});
		const onResultsChanged = vi.fn();
		const controller = createIngredientSearchRequestController({
			getSourceFilter: () => "all",
			getTrustFilter: () => "any",
			getSafetyFilter: () => "warnings",
			onResultsChanged,
		});
		controller.activate();
		controller.state.query = "apple";
		controller.triggerSearch();

		expect(searchFoodPage).not.toHaveBeenCalled();
		expect(controller.state.loading).toBe(true);
		await vi.advanceTimersByTimeAsync(500);

		expect(searchFoodPage).toHaveBeenCalledWith(
			"apple",
			expect.objectContaining({
				offset: 0,
				sourceFilter: "all",
				trustFilter: "any",
				safetyFilter: "warnings",
			}),
		);
		expect(controller.state.results).toEqual([food(1, "Apple, raw")]);
		expect(controller.state.hasMoreResults).toBe(true);
		expect(controller.state.nextOffset).toBe(1);
		expect(controller.state.completedQuery).toBe("apple");
		expect(onResultsChanged).toHaveBeenCalledWith(
			[food(1, "Apple, raw")],
			"apple",
		);
		expect(controller.state.loading).toBe(false);
	});

	it("stays pending from the queued debounce through network settlement", async () => {
		let release!: (page: unknown) => void;
		const pending = new Promise((resolve) => {
			release = resolve;
		});
		searchFoodPage.mockReturnValueOnce(pending);
		const controller = createIngredientSearchRequestController({
			getSourceFilter: () => "all",
			getTrustFilter: () => "any",
			getFavoritesOnly: () => true,
			onResultsChanged: vi.fn(),
		});
		controller.activate();
		expect(controller.state.loading).toBe(true);
		await vi.advanceTimersByTimeAsync(499);
		expect(searchFoodPage).not.toHaveBeenCalled();
		expect(controller.state.loading).toBe(true);
		await vi.advanceTimersByTimeAsync(1);
		expect(searchFoodPage).toHaveBeenCalledTimes(1);
		expect(controller.state.loading).toBe(true);
		release({ foods: [], hasMore: false, nextOffset: null, total: 0 });
		await pending;
		await Promise.resolve();
		expect(controller.state.loading).toBe(false);
		expect(controller.state.completed).toBe(true);
		controller.destroy();
	});

	it("appends a later result page without replacing prior results", async () => {
		searchFoodPage
			.mockResolvedValueOnce({
				foods: [food(1, "Apple, raw")],
				hasMore: true,
				nextOffset: 1,
				total: 2,
			})
			.mockResolvedValueOnce({
				foods: [food(2, "Apple, dried")],
				hasMore: false,
				nextOffset: null,
				total: 2,
			});
		const controller = createIngredientSearchRequestController({
			getSourceFilter: () => "all",
			getTrustFilter: () => "any",
			onResultsChanged: vi.fn(),
		});
		controller.activate();
		controller.state.query = "apple";
		controller.triggerSearch();
		await vi.advanceTimersByTimeAsync(500);

		await controller.loadMoreResults();

		expect(searchFoodPage).toHaveBeenLastCalledWith(
			"apple",
			expect.objectContaining({ offset: 1 }),
		);
		expect(controller.state.results).toEqual([
			food(1, "Apple, raw"),
			food(2, "Apple, dried"),
		]);
		expect(controller.state.hasMoreResults).toBe(false);
	});

	it("reruns the active query when filters change", async () => {
		let sourceFilter = "all";
		let safetyFilter: "all" | "active-recalls" = "all";
		searchFoodPage.mockResolvedValue({
			foods: [],
			hasMore: false,
			nextOffset: null,
			total: 0,
		});
		const controller = createIngredientSearchRequestController({
			getSourceFilter: () => sourceFilter,
			getTrustFilter: () => "any",
			getSafetyFilter: () => safetyFilter,
			onResultsChanged: vi.fn(),
		});
		controller.synchronizeFilters("all:any:all");
		controller.activate();
		controller.state.query = "apple";
		controller.triggerSearch();
		await vi.advanceTimersByTimeAsync(500);

		sourceFilter = "shared";
		safetyFilter = "active-recalls";
		controller.synchronizeFilters("shared:any:active-recalls");
		await vi.advanceTimersByTimeAsync(500);

		expect(searchFoodPage).toHaveBeenCalledTimes(2);
		expect(searchFoodPage).toHaveBeenLastCalledWith(
			"apple",
			expect.objectContaining({
				sourceFilter: "shared",
				safetyFilter: "active-recalls",
			}),
		);
	});

	it("cancels pending work and clears all visible request state", async () => {
		searchFoodPage.mockResolvedValue({
			foods: [food(1, "Apple, raw")],
			hasMore: false,
			nextOffset: null,
			total: 1,
		});
		const controller = createIngredientSearchRequestController({
			getSourceFilter: () => "all",
			getTrustFilter: () => "any",
			onResultsChanged: vi.fn(),
		});
		controller.activate();
		controller.state.query = "apple";
		controller.triggerSearch();
		controller.clearSearch();
		await vi.advanceTimersByTimeAsync(500);

		expect(searchFoodPage).not.toHaveBeenCalled();
		expect(controller.state).toEqual(
			expect.objectContaining({
				query: "",
				results: [],
				loading: false,
				loadingMore: false,
				hasMoreResults: false,
				nextOffset: null,
				error: "",
				completedQuery: "",
			}),
		);
	});

	it("loads favorites on first activation without a query and appends the next server page", async () => {
		searchFoodPage
			.mockResolvedValueOnce({
				foods: [food(1, "Saved lentils")],
				hasMore: true,
				nextOffset: 1,
				total: 2,
			})
			.mockResolvedValueOnce({
				foods: [food(2, "Saved tofu")],
				hasMore: false,
				nextOffset: null,
				total: 2,
			});
		const controller = createIngredientSearchRequestController({
			getSourceFilter: () => "usda",
			getTrustFilter: () => "source-verified",
			getSafetyFilter: () => "warnings",
			getFavoritesOnly: () => true,
			getFavoriteSort: () => "name-asc",
			onResultsChanged: vi.fn(),
		});
		controller.activate();
		await vi.advanceTimersByTimeAsync(500);
		expect(searchFoodPage).toHaveBeenLastCalledWith(
			"",
			expect.objectContaining({
				favoritesOnly: true,
				favoriteSort: "name-asc",
				sourceFilter: "all",
				trustFilter: "any",
				safetyFilter: "warnings",
				offset: 0,
			}),
		);
		expect(controller.state.completed).toBe(true);
		await controller.loadMoreResults();
		expect(searchFoodPage).toHaveBeenLastCalledWith(
			"",
			expect.objectContaining({
				favoritesOnly: true,
				safetyFilter: "warnings",
				offset: 1,
			}),
		);
		expect(controller.state.results.map((item) => item.fdcId)).toEqual([1, 2]);
		expect(controller.state.hasMoreResults).toBe(false);
		controller.destroy();
	});

	it("cancels a stale favorite read and restores ordinary provenance preferences", async () => {
		let favoriteOnly = true;
		let release!: (value: unknown) => void;
		const pending = new Promise((resolve) => {
			release = resolve;
		});
		searchFoodPage.mockReturnValueOnce(pending).mockResolvedValueOnce({
			foods: [food(2, "Ordinary rice")],
			hasMore: false,
			nextOffset: null,
			total: 1,
		});
		const controller = createIngredientSearchRequestController({
			getSourceFilter: () => "usda",
			getTrustFilter: () => "source-verified",
			getFavoritesOnly: () => favoriteOnly,
			onResultsChanged: vi.fn(),
		});
		controller.synchronizeFilters("favorites");
		controller.activate();
		await vi.advanceTimersByTimeAsync(500);
		const favoriteSignal = searchFoodPage.mock.calls[0][1]
			.signal as AbortSignal;
		favoriteOnly = false;
		controller.state.query = "rice";
		controller.synchronizeFilters("usda:source-verified");
		expect(favoriteSignal.aborted).toBe(true);
		await vi.advanceTimersByTimeAsync(500);
		expect(searchFoodPage).toHaveBeenLastCalledWith(
			"rice",
			expect.objectContaining({
				favoritesOnly: false,
				sourceFilter: "usda",
				trustFilter: "source-verified",
			}),
		);
		release({
			foods: [food(1, "Stale favorite")],
			hasMore: false,
			nextOffset: null,
			total: 1,
		});
		await pending;
		await Promise.resolve();
		expect(controller.state.results).toEqual([food(2, "Ordinary rice")]);
		controller.destroy();
	});

	it("clearing a favorite query returns to browsing instead of leaving a blank collection", async () => {
		searchFoodPage.mockResolvedValue({
			foods: [],
			hasMore: false,
			nextOffset: null,
			total: 0,
		});
		const controller = createIngredientSearchRequestController({
			getSourceFilter: () => "all",
			getTrustFilter: () => "any",
			getFavoritesOnly: () => true,
			onResultsChanged: vi.fn(),
		});
		controller.activate();
		controller.state.query = "lentils";
		controller.triggerSearch();
		await vi.advanceTimersByTimeAsync(500);
		controller.clearSearch();
		await vi.advanceTimersByTimeAsync(500);
		expect(searchFoodPage).toHaveBeenLastCalledWith(
			"",
			expect.objectContaining({ favoritesOnly: true, offset: 0 }),
		);
		expect(controller.state.completed).toBe(true);
		controller.destroy();
	});
});
