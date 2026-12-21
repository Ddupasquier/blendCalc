import { mixHeaderSaveButton } from "./support/mixHeader";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { expect, test, waitForAppReady } from "./support/browserTest";
import {
	captureAndClearLocalQaIngredientLists,
	captureLocalQaIngredientLists,
	captureLocalQaMixGoalConfiguration,
	captureLocalQaMixSectionPreferences,
	deleteLocalQaSavedRecipesByNamePrefix,
	readLocalQaSavedRecipesByNamePrefix,
	restoreLocalQaIngredientLists,
	restoreLocalQaMixGoalConfiguration,
	restoreLocalQaMixSectionPreferences,
	saveLocalQaMixState,
} from "./support/localQaDatabase";
import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";
import type { Json } from "$lib/types/database.types";
import { openSavedRecipeInMix } from "./support/savedRecipeNavigation";

type InventorySnapshot = Awaited<
	ReturnType<typeof captureLocalQaIngredientLists>
>;
const baseRecipeName = "QA Morning Green";
const viewports = [
	{ name: "desktop", width: 1205, height: 900 },
	{ name: "phone", width: 390, height: 844 },
] as const;

const canonicalInventory = (items: InventorySnapshot) =>
	[...items].sort(
		(first, second) =>
			first.list_type.localeCompare(second.list_type) ||
			first.fdc_id - second.fdc_id,
	);

const withRestoredQaState = async (
	page: Page,
	worker: number,
	ownedRecipePrefix: string,
	run: (inventory: InventorySnapshot, mixState: Json) => Promise<void>,
) => {
	const mix = await captureLocalQaMixGoalConfiguration(worker);
	const sections = await captureLocalQaMixSectionPreferences(worker);
	const inventory = await captureLocalQaIngredientLists(worker);
	const errors: unknown[] = [];
	try {
		await run(inventory, mix.mixState);
	} catch (error) {
		errors.push(error);
	} finally {
		try {
			if (!page.isClosed()) await page.close();
		} catch (error) {
			errors.push(error);
		}
		// Closing the page first prevents delayed draft writes from racing restoration.
		for (const restore of [
			() => restoreLocalQaMixGoalConfiguration(worker, mix),
			() => restoreLocalQaMixSectionPreferences(worker, sections),
			async () => {
				try {
					await captureAndClearLocalQaIngredientLists(worker);
				} finally {
					await restoreLocalQaIngredientLists(worker, inventory);
				}
			},
			() => deleteLocalQaSavedRecipesByNamePrefix(worker, ownedRecipePrefix),
		]) {
			try {
				await restore();
			} catch (error) {
				errors.push(error);
			}
		}
	}
	if (errors.length)
		throw new AggregateError(
			errors,
			"Mix ingredient scenario or QA restoration failed.",
		);
};

const visibleSummary = (page: Page) =>
	page
		.getByRole("complementary", {
			name: /^(?:Recipe summary|Live nutrition overview)$/,
		})
		.filter({ visible: true })
		.first();

const nutrition = async (page: Page) => {
	const summary = visibleSummary(page);
	const totals = await summary.locator(".mix-summary__nutrients").innerText();
	expect(totals).toMatch(/\d/);
	return totals;
};

const selectedIngredients = async (page: Page) => {
	const section = page.locator(".selected-ingredients-panel");
	const disclosure = section.locator(":scope > details");
	if ((await disclosure.getAttribute("open")) === null)
		await disclosure.locator(":scope > summary").click();
	const loadMore = section.getByRole("button", {
		name: "Load more selected ingredients",
		exact: true,
	});
	while (await loadMore.isVisible()) await loadMore.click();
	return section;
};

const renderedFoodIds = async (section: Locator) =>
	(
		await section
			.getByRole("spinbutton", {
				name: /^Quantity for /,
			})
			.evaluateAll((inputs) =>
				inputs.map((input) =>
					Number(input.id.slice("ingredient-".length, -"-quantity".length)),
				),
			)
	).sort((a, b) => a - b);

const loadSavedRecipe = async (page: Page, name: string) => {
	await page.goto("/saved");
	await waitForAppReady(page);
	const card = page
		.locator(".saved-recipe-card")
		.filter({ has: page.getByText(name, { exact: true }) });
	await expect(card).toHaveCount(1);
	const disclosure = card.locator(":scope > details");
	if ((await disclosure.getAttribute("open")) === null)
		await disclosure.locator(":scope > summary").click();
	await expect(disclosure).toHaveAttribute("open", "");
	await disclosure.evaluate(async (element) => {
		await Promise.all(
			element
				.getAnimations({ subtree: true })
				.map((animation) => animation.finished.catch(() => undefined)),
		);
	});
	await openSavedRecipeInMix(page, name);
	await expect(page).toHaveURL(/\/mix$/);
	await waitForAppReady(page);
};

const openUsableAdd = async (page: Page) => {
	const originalUrl = page.url();
	const outerScrollPositions = () =>
		page.locator(".mix-page").evaluate((element) => {
			const positions: Array<{ top: number; left: number }> = [];
			for (
				let ancestor = element.parentElement;
				ancestor;
				ancestor = ancestor.parentElement
			)
				positions.push({ top: ancestor.scrollTop, left: ancestor.scrollLeft });
			return positions;
		});
	const originalOuterScroll = await outerScrollPositions();
	const add = page
		.locator(".mix-entry-actions")
		.getByRole("button", { name: "Add ingredient", exact: true });
	// On phones the header retracts on the way down; scrolling back up returns
	// it, as a person would.
	await page.locator(".mix-page").evaluate((element) => {
		element.scrollTo({ top: 0, behavior: "instant" });
	});
	await expect(add).toBeEnabled();
	await expect(add).toBeInViewport({ ratio: 1 });
	await expect
		.poll(() =>
			add.evaluate((button) => {
				const bounds = button.getBoundingClientRect();
				const hit = document.elementFromPoint(
					bounds.left + bounds.width / 2,
					bounds.top + bounds.height / 2,
				);
				return hit === button || (hit !== null && button.contains(hit));
			}),
		)
		.toBe(true);
	await add.click();
	const chooser = page.locator(".ingredient-chooser");
	await expect(page).toHaveURL(originalUrl);
	await expect(chooser).toBeVisible();
	await expect(chooser.locator(":scope > details")).toHaveAttribute("open", "");
	const find = chooser.getByRole("searchbox", {
		name: "Find ingredients",
		exact: true,
	});
	if (await find.count()) await expect(find).toBeFocused();
	else
		await expect(chooser.locator(":scope > details > summary")).toBeFocused();
	await expect(
		page.getByRole("dialog", { name: "Add ingredients", exact: true }),
	).toHaveCount(0);
	// The header keeps Add ingredient in view on wide layouts; on phones it
	// retracts with the header once the page scrolls to the chooser.
	if ((page.viewportSize()?.width ?? 0) >= 1024)
		await expect(add).toBeInViewport({ ratio: 1 });
	await expect
		.poll(
			async () => {
				const current = await outerScrollPositions();
				return (
					current.length === originalOuterScroll.length &&
					current.every(
						(position, index) =>
							Math.abs(position.top - originalOuterScroll[index].top) <= 1 &&
							Math.abs(position.left - originalOuterScroll[index].left) <= 1,
					)
				);
			},
			{
				message:
					"Revealing ingredients must scroll only the Mix pane, keeping its header in place.",
			},
		)
		.toBe(true);
	return chooser;
};

type InventoryChoice = {
	foodId: number;
	name: string;
	listType: "fridge" | "shopping";
};

const inventoryChoice = (
	inventory: InventorySnapshot,
	listType: InventoryChoice["listType"],
	excludedIds: ReadonlySet<number> = new Set(),
): InventoryChoice => {
	const item = inventory.find(
		(candidate) =>
			candidate.list_type === listType && !excludedIds.has(candidate.fdc_id),
	);
	expect(
		item,
		`Expected a disposable ${listType} ingredient outside this recipe`,
	).toBeDefined();
	if (
		!item ||
		!item.food ||
		typeof item.food !== "object" ||
		Array.isArray(item.food) ||
		typeof item.food.description !== "string"
	) {
		throw new Error(
			"The disposable inventory fixture has no usable food identity.",
		);
	}
	return { foodId: item.fdc_id, name: item.food.description, listType };
};

const forbiddenFoodRequests = (page: Page) => {
	const requests: string[] = [];
	page.on("request", (request) => {
		const url = new URL(request.url());
		if (
			/^\/api\/(?:foods\/search|products\/(?:search|barcode))(?:\/|$)/.test(
				url.pathname,
			)
		) {
			requests.push(`${request.method()} ${url.pathname}`);
		}
	});
	return requests;
};

const expectInventoryOnly = async (chooser: Locator) => {
	await expect(
		chooser.getByRole("tab", { name: "Search foods", exact: true }),
	).toHaveCount(0);
	await expect(
		chooser.getByRole("button", {
			name: /^(?:Scan barcode|Type it in|Search foods|Find foods)$/,
		}),
	).toHaveCount(0);
	await expect(
		chooser.getByRole("combobox", { name: "Search ingredients", exact: true }),
	).toHaveCount(0);
};

const expectInventoryLists = async (chooser: Locator) => {
	await expectInventoryOnly(chooser);
	for (const name of [/^Fridge\b/, /^Shopping List\b/]) {
		const tab = chooser.getByRole("tab", { name });
		await tab.click();
		await expect(tab).toHaveAttribute("aria-selected", "true");
	}
};

const addInventoryFood = async (
	page: Page,
	chooser: Locator,
	choice: InventoryChoice,
) => {
	await expectInventoryOnly(chooser);
	await chooser
		.getByRole("tab", {
			name: choice.listType === "fridge" ? /^Fridge\b/ : /^Shopping List\b/,
		})
		.click();
	await chooser
		.getByRole("searchbox", { name: "Find ingredients", exact: true })
		.fill(choice.name);
	const action = chooser.getByRole("button", {
		name: new RegExp(
			`^(?:Add|Remove) ${choice.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} (?:to|from) this recipe(?:\\. Warning:.*)?$`,
		),
	});
	await expect(action).toHaveAttribute("aria-pressed", "false");
	await action.click();
	await expect(action).toHaveAttribute("aria-pressed", "true");
	await expect(page).toHaveURL(/\/mix$/);
	return choice;
};

const attachThemes = async (page: Page, info: TestInfo, name: string) => {
	try {
		for (const colorScheme of ["light", "dark"] as const) {
			await page.emulateMedia({ colorScheme });
			await page.evaluate(
				() =>
					new Promise<void>((resolve) =>
						requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
					),
			);
			await info.attach(`${name}-${colorScheme}`, {
				body: await page.screenshot({ animations: "disabled" }),
				contentType: "image/png",
			});
		}
	} finally {
		await page.emulateMedia({ colorScheme: null });
	}
};

for (const viewport of viewports) {
	test.describe(`Mix ingredient hotfix ${viewport.name}`, () => {
		test.use({ viewport: { width: viewport.width, height: viewport.height } });

		test("Saved recipe adds at the top and bottom, edits, removes and saves a distinct copy", async ({
			page,
		}, info) => {
			const prefix = `QA Mix ingredient hotfix ${info.project.name} ${viewport.name} ${Date.now()}`;
			await withRestoredQaState(page, info.parallelIndex, prefix, async () => {
				const original = await readLocalQaSavedRecipesByNamePrefix(
					info.parallelIndex,
					baseRecipeName,
				);
				expect(original).toHaveLength(1);
				const base = original[0].recipe as unknown as SavedRecipe;
				expect(base.foods.length).toBeGreaterThan(1);
				const forbidden = forbiddenFoodRequests(page);
				await loadSavedRecipe(page, baseRecipeName);
				// Isolate the Add/edit/save inventory boundary from opening the original recipe.
				const editingInventory = await captureLocalQaIngredientLists(
					info.parallelIndex,
				);
				const choice = inventoryChoice(
					editingInventory,
					"fridge",
					new Set(base.foods.map((food) => food.fdcId)),
				);
				let chooser = await openUsableAdd(page);
				await expectInventoryLists(chooser);
				await selectedIngredients(page);
				const scroller = page.locator(".mix-page");
				await scroller.evaluate(async (element) => {
					element.scrollTop = element.scrollHeight;
					await new Promise<void>((resolve) =>
						requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
					);
				});
				await expect
					.poll(() => scroller.evaluate((element) => element.scrollTop))
					.toBeGreaterThan(0);
				chooser = await openUsableAdd(page);
				const added = await addInventoryFood(page, chooser, choice);
				await attachThemes(page, info, "populated-inline-chooser");
				expect(base.foods.map((food) => food.fdcId)).not.toContain(
					added.foodId,
				);
				expect(
					canonicalInventory(
						await captureLocalQaIngredientLists(info.parallelIndex),
					),
				).toEqual(canonicalInventory(editingInventory));
				let selected = await selectedIngredients(page);
				const quantity = selected.getByRole("spinbutton", {
					name: `Quantity for ${added.name}`,
					exact: true,
				});
				await expect(quantity).toHaveAttribute(
					"id",
					`ingredient-${added.foodId}-quantity`,
				);
				await selected
					.getByRole("combobox", {
						name: `Measure for ${added.name}`,
						exact: true,
					})
					.click();
				await page.getByRole("option", { name: "g", exact: true }).click();
				const beforeEdit = await nutrition(page);
				await quantity.fill("77");
				await quantity.blur();
				await expect(quantity).toHaveValue("77");
				await attachThemes(page, info, "edited-selected-ingredient");
				await expect.poll(() => nutrition(page)).not.toBe(beforeEdit);
				const removed = base.foods[0];
				await selected
					.getByRole("button", {
						name: `Remove ${removed.description}`,
						exact: true,
					})
					.click();
				const expectedIds = [
					...base.foods
						.filter((food) => food.fdcId !== removed.fdcId)
						.map((food) => food.fdcId),
					added.foodId,
				].sort((a, b) => a - b);
				await expect.poll(() => renderedFoodIds(selected)).toEqual(expectedIds);
				const expectedNutrition = await nutrition(page);
				await mixHeaderSaveButton(page).click();
				const save = page.getByRole("dialog", {
					name: "Review & Save Recipe",
					exact: true,
				});
				await save.getByLabel("Recipe name", { exact: true }).fill(prefix);
				await save
					.getByRole("button", { name: "Save as New", exact: true })
					.click();
				await expect(save).toBeHidden();
				await expect(page).toHaveURL(/\/mix$/);
				const copies = await readLocalQaSavedRecipesByNamePrefix(
					info.parallelIndex,
					prefix,
				);
				expect(copies).toHaveLength(1);
				expect(copies[0].id).not.toBe(original[0].id);
				const copy = copies[0].recipe as unknown as SavedRecipe;
				expect(
					copy.foods.map((food) => food.fdcId).sort((a, b) => a - b),
				).toEqual(expectedIds);
				expect(
					copy.servingQuantities[added.foodId] ??
						copy.servingGrams[added.foodId],
				).toBe(77);
				expect(copy.servingUnits[added.foodId] ?? "g").toBe("g");
				expect(
					canonicalInventory(
						await captureLocalQaIngredientLists(info.parallelIndex),
					),
				).toEqual(canonicalInventory(editingInventory));
				await loadSavedRecipe(page, prefix);
				selected = await selectedIngredients(page);
				await expect.poll(() => renderedFoodIds(selected)).toEqual(expectedIds);
				await expect(
					selected.getByRole("spinbutton", {
						name: `Quantity for ${added.name}`,
						exact: true,
					}),
				).toHaveValue("77");
				expect(await nutrition(page)).toBe(expectedNutrition);
				expect(
					await readLocalQaSavedRecipesByNamePrefix(
						info.parallelIndex,
						baseRecipeName,
					),
				).toEqual(original);
				expect(forbidden).toEqual([]);
			});
		});

		test("last ingredient removal leaves Add usable through empty and add-again", async ({
			page,
		}, info) => {
			const prefix = `QA Mix empty hotfix ${info.project.name} ${viewport.name} ${Date.now()}`;
			await withRestoredQaState(
				page,
				info.parallelIndex,
				prefix,
				async (inventory, mixState) => {
					await saveLocalQaMixState(info.parallelIndex, {
						...(mixState as Record<string, Json>),
						foods: [],
						selectedFoodIds: [],
						servingGrams: {},
						servingQuantities: {},
						servingUnits: {},
					});
					await page.goto("/mix");
					await waitForAppReady(page);
					const forbidden = forbiddenFoodRequests(page);
					const choice = inventoryChoice(inventory, "shopping");
					let added = await addInventoryFood(
						page,
						await openUsableAdd(page),
						choice,
					);
					const firstAddedId = added.foodId;
					let selected = await selectedIngredients(page);
					await expect
						.poll(() => renderedFoodIds(selected))
						.toEqual([added.foodId]);
					await selected
						.getByRole("button", { name: `Remove ${added.name}`, exact: true })
						.click();
					await expect(
						page.getByRole("spinbutton", { name: /^Quantity for / }),
					).toHaveCount(0);
					added = await addInventoryFood(
						page,
						await openUsableAdd(page),
						choice,
					);
					expect(added.foodId).toBe(firstAddedId);
					selected = await selectedIngredients(page);
					await expect
						.poll(() => renderedFoodIds(selected))
						.toEqual([added.foodId]);
					expect(
						canonicalInventory(
							await captureLocalQaIngredientLists(info.parallelIndex),
						),
					).toEqual(canonicalInventory(inventory));
					expect(forbidden).toEqual([]);
				},
			);
		});

		test("account history routes and empty inventory cannot open new-food entry", async ({
			page,
		}, info) => {
			const prefix = `QA Mix route hotfix ${info.project.name} ${viewport.name} ${Date.now()}`;
			await withRestoredQaState(
				page,
				info.parallelIndex,
				prefix,
				async (inventory) => {
					const forbidden = forbiddenFoodRequests(page);
					for (const route of [
						"/mix/ingredients/add",
						"/mix/ingredients/barcode-scanner",
						"/mix/ingredients/manual-entry",
						"/mix/ingredients/manual-entry/move",
					]) {
						await page.goto(route);
						await waitForAppReady(page);
						await expect(page).toHaveURL(/\/mix\/ingredients\/add$/);
						const chooser = await openUsableAdd(page);
						await expectInventoryLists(chooser);
					}
					expect(
						canonicalInventory(
							await captureLocalQaIngredientLists(info.parallelIndex),
						),
					).toEqual(canonicalInventory(inventory));
					await page.goto("/saved");
					await waitForAppReady(page);
					await captureAndClearLocalQaIngredientLists(info.parallelIndex);
					await page.goto("/mix");
					await waitForAppReady(page);
					const emptyChooser = await openUsableAdd(page);
					await expectInventoryOnly(emptyChooser);
					await expect(
						emptyChooser.getByRole("link", { name: /ingredients/i }),
					).toBeVisible();
					await expect(
						emptyChooser.getByRole("button", {
							name: /^(?:Add|Remove) .+ (?:to|from) this recipe/,
						}),
					).toHaveCount(0);
					expect(
						await captureLocalQaIngredientLists(info.parallelIndex),
					).toEqual([]);
					expect(forbidden).toEqual([]);
					await attachThemes(page, info, "empty-inline-chooser");
					await emptyChooser
						.getByRole("link", { name: /ingredients/i })
						.click();
					await expect(page).toHaveURL(/\/ingredients\/fridge$/);
					await page.goto("/guides/homemade-recipe-nutrition");
					await waitForAppReady(page);
					await expect(
						page.getByRole("heading", {
							name: "How to calculate nutrition for a homemade recipe",
							exact: true,
						}),
					).toBeVisible();
					await expect
						.poll(() =>
							page.evaluate(
								() =>
									document.documentElement.scrollHeight > window.innerHeight,
							),
						)
						.toBe(true);
					await page.evaluate(() => window.scrollTo(0, 200));
					await expect
						.poll(() => page.evaluate(() => window.scrollY))
						.toBeGreaterThan(0);
				},
			);
		});
	});
}
