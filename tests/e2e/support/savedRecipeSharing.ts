import { randomUUID } from "node:crypto";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { expect, waitForAppReady } from "./browserTest";
import {
	getAuthenticatedLocalQaDatabaseClient,
	readLocalQaSavedRecipesByNamePrefix,
} from "./localQaDatabase";
import type { Json } from "$lib/types/database.types";
import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";

/** The canonical brand link that ends recipe text when a recipe has no link. */
export const SHARE_LINK = "https://www.blendcalc.food";

/**
 * How the stubbed browser behaves:
 * - clipboard: no share sheet, text is copied;
 * - share: a share sheet for text only, so image sharing is unsupported;
 * - share-files: a share sheet that also accepts files;
 * - share-cancel: a share sheet the person closes without sharing.
 */
type ShareStubMode = "clipboard" | "share" | "share-files" | "share-cancel";

type CapturedImageShare = { name: string; type: string; size: number };

/** Replace the browser share sheet and clipboard, capturing what they receive. */
export const installShareStub = async (page: Page, mode: ShareStubMode) => {
	const captured = { text: "", image: null as CapturedImageShare | null };
	await page.exposeFunction("captureRecipeExport", (text: string) => {
		captured.text = text;
	});
	await page.exposeFunction(
		"captureRecipeImageShare",
		(image: CapturedImageShare) => {
			captured.image = image;
		},
	);
	await page.addInitScript((stubMode) => {
		const bridge = window as unknown as {
			captureRecipeExport: (text: string) => Promise<void>;
			captureRecipeImageShare: (image: CapturedImageShare) => Promise<void>;
		};
		const share = async (data: ShareData) => {
			if (stubMode === "share-cancel")
				throw new DOMException("Share canceled", "AbortError");
			const [file] = data.files ?? [];
			if (file) {
				await bridge.captureRecipeImageShare({
					name: file.name,
					type: file.type,
					size: file.size,
				});
				return;
			}
			await bridge.captureRecipeExport(data.text ?? "");
		};
		Object.defineProperty(navigator, "share", {
			configurable: true,
			value: stubMode === "clipboard" ? undefined : share,
		});
		Object.defineProperty(navigator, "canShare", {
			configurable: true,
			value:
				stubMode === "share-files" || stubMode === "share-cancel"
					? (data?: ShareData) =>
							Array.isArray(data?.files) && data.files.length > 0
					: undefined,
		});
		Object.defineProperty(navigator, "clipboard", {
			configurable: true,
			value: {
				writeText: (text: string) => bridge.captureRecipeExport(text),
			},
		});
	}, mode);
	return captured;
};

/** Tap in touch projects and click elsewhere, as a person on that device would. */
export const activate = async (locator: Locator, testInfo: TestInfo) => {
	if (testInfo.project.use.hasTouch) await locator.tap();
	else await locator.click();
};

export const buildRecipeVariant = (
	baseline: SavedRecipe,
	mutate: (recipe: SavedRecipe) => void,
) => {
	const recipe = structuredClone(baseline);
	recipe.id = randomUUID();
	recipe.createdAt = Date.now();
	mutate(recipe);
	return recipe;
};

/** Keep the first two foods with one protein value each, or none for null. */
export const useProteinOnly = (
	recipe: SavedRecipe,
	valueFor: (index: number) => number | null,
) => {
	recipe.foods = recipe.foods.slice(0, 2).map((food, index) => {
		const value = valueFor(index);
		return {
			...food,
			foodNutrients:
				value === null
					? []
					: [
							{
								nutrientId: 1003,
								nutrientName: "Protein",
								nutrientNumber: "203",
								unitName: "G",
								value,
								valueStatus: "reported" as const,
							},
						],
		};
	});
	recipe.selected = [1003];
	recipe.options = [{ id: 1003, label: "Protein" }];
	recipe.nutrientGoals = { 1003: recipe.nutrientGoals[1003] };
	recipe.servingGrams = Object.fromEntries(
		recipe.foods.map((food) => [food.fdcId, 100]),
	);
	recipe.servingQuantities = { ...recipe.servingGrams };
	recipe.servingUnits = Object.fromEntries(
		recipe.foods.map((food) => [food.fdcId, "g"]),
	);
};

/** Save recipes to the worker's account for one scenario, then delete them. */
export const withSeededRecipes = async (
	testInfo: TestInfo,
	recipes: SavedRecipe[],
	run: () => Promise<void>,
) => {
	const client = await getAuthenticatedLocalQaDatabaseClient(
		testInfo.parallelIndex,
	);
	const ownedIds: string[] = [];
	try {
		for (const recipe of recipes) {
			const { data, error } = await client.rpc("save_saved_drink", {
				p_id: recipe.id,
				p_name: recipe.name,
				p_created_at: new Date(recipe.createdAt).toISOString(),
				p_drink: recipe as unknown as Json,
			});
			expect(error).toBeNull();
			expect(data).toBe("saved");
			ownedIds.push(recipe.id);
		}
		await run();
	} finally {
		for (const id of ownedIds) {
			const { data, error } = await client.rpc("delete_saved_drink", {
				p_id: id,
			});
			expect(error).toBeNull();
			expect(data).toBe(true);
		}
	}
};

export const readBaselineRecipe = async (testInfo: TestInfo) => {
	const [baseline] = await readLocalQaSavedRecipesByNamePrefix(
		testInfo.parallelIndex,
		"QA Export Berry Mix",
	);
	expect(baseline).toBeDefined();
	return baseline.recipe as unknown as SavedRecipe;
};

export const openRecipeCard = async (
	page: Page,
	testInfo: TestInfo,
	recipeName: string,
) => {
	await page.goto("/saved");
	await waitForAppReady(page);
	await page
		.getByRole("searchbox", {
			name: "Search saved recipes by name or ingredient",
		})
		.fill(recipeName);
	const card = page
		.locator(".saved-recipe-card")
		.filter({ has: page.getByText(recipeName, { exact: true }) });
	await activate(card.locator("summary").first(), testInfo);
	await expect(card.locator("details").first()).toHaveAttribute("open", "");
	// Sharing starts after disclosure motion; touch projects exercise the same
	// input a phone user actually uses.
	await card.evaluate(async (element) => {
		await Promise.all(
			element
				.getAnimations({ subtree: true })
				.map((animation) => animation.finished.catch(() => undefined)),
		);
	});
	return card;
};

export const openShareSheet = async (
	page: Page,
	testInfo: TestInfo,
	card: Locator,
) => {
	await activate(
		card.getByRole("button", { name: "Share recipe", exact: true }),
		testInfo,
	);
	const sheet = page.getByRole("dialog", { name: "Share recipe" });
	await expect(sheet).toBeVisible();
	return sheet;
};

export const closeShareSheet = async (
	page: Page,
	testInfo: TestInfo,
	sheet: Locator,
) => {
	if (testInfo.project.use.hasTouch)
		await sheet.getByRole("button", { name: "Close sheet" }).tap();
	else await page.keyboard.press("Escape");
	await expect(sheet).toBeHidden();
};

export const expectNoHorizontalOverflow = async (page: Page) => {
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= window.innerWidth,
		),
	).toBe(true);
};
