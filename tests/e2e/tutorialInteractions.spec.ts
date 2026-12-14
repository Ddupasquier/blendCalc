import { openSavedRecipeInMix } from "./support/savedRecipeNavigation";
import { openIngredientSearch } from "./support/ingredientEntry";
import type { Tables } from "$lib/types/database.types";
import { GUEST_MIX_DRAFT_STORAGE_KEY } from "$lib/utils/mix/state/guestMixDraft";
import { CURRENT_TUTORIAL_VERSION } from "$lib/utils/tutorial/tutorial";
import { expect, test, waitForAppReady } from "./support/browserTest";
import {
	captureLocalQaIngredientLists,
	captureAndClearLocalQaIngredientLists,
	restoreLocalQaIngredientLists,
	saveLocalQaMixState,
	captureLocalQaMixGoalConfiguration,
	restoreLocalQaMixGoalConfiguration,
	saveLocalQaMixSectionPreferences,
	captureLocalQaMixSectionPreferences,
	restoreLocalQaMixSectionPreferences,
	deleteLocalQaSavedRecipesByNamePrefix,
	getAuthenticatedLocalQaDatabaseClient,
} from "./support/localQaDatabase";

const tutorialFixture = async (worker: number) => {
	const database = await getAuthenticatedLocalQaDatabaseClient(worker);
	const {
		data: { user },
		error,
	} = await database.auth.getUser();
	if (error || !user) throw error ?? new Error("Missing local QA user");
	const read = async () => {
		const { data, error } = await database
			.from("user_tutorial_preferences")
			.select("*")
			.eq("user_id", user.id)
			.single();
		if (error) throw error;
		return data;
	};
	const write = async (preference: Tables<"user_tutorial_preferences">) => {
		const { error } = await database
			.from("user_tutorial_preferences")
			.upsert(preference, { onConflict: "user_id" });
		if (error) throw error;
	};
	return { read, write, original: await read() };
};

test("first-Mix onboarding can be skipped with a durable preference", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One isolated worker owns preference writes.",
	);
	const fixture = await tutorialFixture(info.parallelIndex);
	try {
		await fixture.write({
			...fixture.original,
			tutorial_version: CURRENT_TUTORIAL_VERSION,
			do_not_show_again: false,
			remind_after: null,
			completed_at: null,
		});
		await page.goto("/ingredients/fridge");
		await waitForAppReady(page);
		const guide = page.getByRole("region", {
			name: /^(?:Build your Mix|Choose ingredients for your Mix|Add your first ingredient|Start with Ingredients)$/,
		});
		await expect(guide).toBeVisible();
		await expect(page.locator(".app-main")).not.toHaveAttribute("inert", "");
		await guide.getByRole("button", { name: "Skip for now" }).click();
		await expect(guide).toBeHidden();
		await expect
			.poll(async () => Boolean((await fixture.read()).completed_at))
			.toBe(true);
		await page.reload();
		await waitForAppReady(page);
		await expect(page.locator(".first-mix-guide")).toHaveCount(0);
	} finally {
		await fixture.write(fixture.original);
	}
});

test("replay builds and saves a real Mix with usable desktop and phone layouts", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One isolated worker owns this recipe lifecycle.",
	);
	const fixture = await tutorialFixture(info.parallelIndex);
	const originalMix = await captureLocalQaMixGoalConfiguration(
		info.parallelIndex,
	);
	const originalSections = await captureLocalQaMixSectionPreferences(
		info.parallelIndex,
	);
	const originalLists = await captureLocalQaIngredientLists(info.parallelIndex);
	const prefix = "QA First Mix Guide";
	const guideSections = {
		order: [...originalSections.order].reverse(),
		disclosureState: Object.fromEntries(
			originalSections.order.map((id) => [id, false]),
		),
	};
	const errors: unknown[] = [];
	try {
		await info.attach("tutorial-fixture-before", {
			body: JSON.stringify({
				mix: originalMix,
				sections: originalSections,
				ingredientLists: originalLists,
				tutorialPreference: fixture.original,
			}),
			contentType: "application/json",
		});
		await captureAndClearLocalQaIngredientLists(info.parallelIndex);
		await deleteLocalQaSavedRecipesByNamePrefix(info.parallelIndex, prefix);
		await saveLocalQaMixSectionPreferences(info.parallelIndex, guideSections);
		await saveLocalQaMixState(info.parallelIndex, {
			foods: [],
			selectedFoodIds: [],
			servingGrams: {},
			servingQuantities: {},
			servingUnits: {},
		});
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto("/profile");
		await waitForAppReady(page);
		await page
			.getByRole("link", { name: "Make a Mix together", exact: true })
			.click();
		const guide = page.locator(".first-mix-guide");
		// An empty account creates its first saved ingredient on Ingredients,
		// then chooses it in Mix using the same inventory controls used afterward.
		await expect(
			guide.getByRole("heading", {
				name: "Add your first ingredient",
				exact: true,
			}),
		).toBeVisible();
		await expect(
			guide.getByRole("button", { name: "Load complete example", exact: true }),
		).toHaveCount(0);
		await guide
			.getByRole("button", { name: "Add ingredient", exact: true })
			.click();
		await expect(page).toHaveURL(/\/ingredients\/fridge\/search$/);
		await openIngredientSearch(page);
		await page
			.getByRole("combobox", { name: "Search ingredients" })
			.fill("spinach");
		const result = page.locator(".ingredient-search-card").first();
		await expect(result).toBeVisible();
		const foodName = (await result.locator("strong").innerText()).trim();
		await result
			.getByRole("button", { name: `Add ${foodName} to Fridge`, exact: true })
			.click();
		await expect(result.getByText(/already in Fridge$/)).toBeVisible();
		const editingInventory = await captureLocalQaIngredientLists(
			info.parallelIndex,
		);
		expect(editingInventory).toHaveLength(1);
		expect(editingInventory[0].list_type).toBe("fridge");
		await expect(page.locator(".selected-ingredients-panel")).toHaveCount(0);
		await page
			.getByRole("button", { name: "Back to ingredients", exact: true })
			.click();
		await expect(
			page.getByRole("combobox", { name: "Search ingredients" }),
		).toBeHidden();
		await expect(page).toHaveURL(/\/ingredients\/fridge$/);
		await guide
			.getByRole("button", { name: "Choose ingredients", exact: true })
			.click();
		await expect(page).toHaveURL(/\/mix\/ingredients\/add$/);
		const chooser = page.locator(".ingredient-chooser");
		await expect(chooser).toBeVisible();
		await expect(
			chooser.getByLabel("Find ingredients", { exact: true }),
		).toBeVisible();
		// A slow cloud write must not discard the live draft on the next guide step.
		await page.route("**/rest/v1/rpc/save_mix_preferences", async (route) => {
			await new Promise((resolve) => setTimeout(resolve, 1000));
			await route.continue();
		});
		await chooser
			.getByRole("button", { name: /^Add .+ to this mix/ })
			.first()
			.click();
		await expect(
			chooser
				.locator(".mix-ingredient-option")
				.filter({ has: page.getByText(foodName, { exact: true }) })
				.getByRole("button", { name: /^Remove .+ from this mix/ }),
		).toHaveAttribute("aria-pressed", "true");
		await page
			.getByRole("button", { name: "Adjust amounts", exact: true })
			.click();
		const quantity = page
			.getByRole("spinbutton", { name: /^Quantity for/ })
			.first();
		await expect(quantity).toBeFocused();
		await quantity.fill("123");
		await quantity.blur();
		await page.getByRole("button", { name: "Review nutrition" }).click();
		const nutritionTarget =
			originalMix.goals.length > 0
				? page.locator(".nutrient-shape-panel > details > summary")
				: page
						.getByRole("complementary", {
							name: /^(?:Recipe summary|Live nutrition overview)$/,
						})
						.filter({ visible: true })
						.first();
		await expect(nutritionTarget).toBeFocused();
		await expect(nutritionTarget).toBeVisible();
		await expect(
			page.getByRole("complementary", { name: "Recipe summary" }),
		).toBeVisible();
		await page.screenshot({
			path: info.outputPath("desktop-mix.png"),
			animations: "disabled",
		});
		for (const viewport of [
			{ width: 390, height: 844 },
			{ width: 320, height: 568 },
			{ width: 1440, height: 500 },
		]) {
			await page.setViewportSize(viewport);
			await expect
				.poll(() =>
					page.evaluate(
						() => document.documentElement.scrollWidth <= innerWidth + 1,
					),
				)
				.toBe(true);
			await expect(
				page.getByRole("button", { name: "Name and save Mix" }),
			).toBeVisible();
			await page.screenshot({
				path: info.outputPath(`mix-${viewport.width}-${viewport.height}.png`),
				animations: "disabled",
			});
		}
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.getByRole("button", { name: "Name and save Mix" }).click();
		const save = page.getByRole("dialog", { name: "Review & Save Mix" });
		await save.getByLabel("Mix name").fill(`${prefix} recipe`);
		await save
			.getByRole("button", { name: "Save recipe", exact: true })
			.click();
		await expect(save).toBeHidden();
		await expect(
			page.getByRole("heading", { name: "Your recipe is saved" }),
		).toBeVisible();
		await page.getByRole("button", { name: "Finish", exact: true }).click();
		await expect(page).toHaveURL(/\/mix$/);
		expect(await fixture.read()).toEqual(fixture.original);
		expect(
			await captureLocalQaMixSectionPreferences(info.parallelIndex),
		).toEqual({
			...guideSections,
			disclosureState: {
				...guideSections.disclosureState,
				"add-ingredients": true,
			},
		});
		expect(await captureLocalQaIngredientLists(info.parallelIndex)).toEqual(
			editingInventory,
		);
		await page.goto("/saved");
		await waitForAppReady(page);
		await expect(
			page.getByText(`${prefix} recipe`, { exact: true }),
		).toBeVisible();
		await page.getByRole("link", { name: "Mix", exact: true }).click();
		// Open saved recipe and Start new Mix live in Mix options.
		const mixOptions = page.getByRole("dialog", {
			name: "Mix options",
			exact: true,
		});
		await page
			.getByRole("button", { name: "Open mix options", exact: true })
			.click();
		await mixOptions
			.getByRole("button", { name: "Open saved recipe", exact: true })
			.click();
		await expect(page).toHaveURL(/\/saved\?next=add-ingredients$/);
		await openSavedRecipeInMix(page, `${prefix} recipe`);
		await expect(page).toHaveURL(/\/mix\/ingredients\/add$/);
		await expect(page.locator(".ingredient-chooser")).toBeVisible();
		await expect(
			page.getByRole("dialog", { name: "Add ingredients", exact: true }),
		).toHaveCount(0);
		await page
			.getByRole("button", { name: "Open mix options", exact: true })
			.click();
		await mixOptions
			.getByRole("button", { name: "Start new Mix", exact: true })
			.click();
		const confirmation = page.getByRole("alertdialog", {
			name: "Start a new Mix?",
			exact: true,
		});
		await expect(
			confirmation.getByRole("button", { name: "Cancel", exact: true }),
		).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(confirmation).toBeHidden();
		await expect(page.locator(".mix-header")).toContainText(`${prefix} recipe`);
		await page
			.getByRole("button", { name: "Open mix options", exact: true })
			.click();
		await mixOptions
			.getByRole("button", { name: "Start new Mix", exact: true })
			.click();
		await confirmation
			.getByRole("button", { name: "Start new Mix", exact: true })
			.click();
		await expect(page.locator(".ingredient-chooser")).toBeVisible();
		await expect(page.locator(".selected-ingredients-panel")).toHaveCount(0);
		await expect(
			page
				.locator(".ingredient-chooser")
				.getByRole("button", { name: /^Remove .+ from this mix/ }),
		).toHaveCount(0);
		expect(await captureLocalQaIngredientLists(info.parallelIndex)).toEqual(
			editingInventory,
		);
	} catch (error) {
		errors.push(error);
	} finally {
		// Attempt every independent restore, even when timeout already closed the
		// page. Closing first prevents delayed browser writes from racing recovery.
		for (const restore of [
			async () => {
				if (!page.isClosed()) await page.unrouteAll({ behavior: "wait" });
			},
			async () => {
				if (!page.isClosed()) await page.close();
			},
			() => deleteLocalQaSavedRecipesByNamePrefix(info.parallelIndex, prefix),
			async () => {
				try {
					await captureAndClearLocalQaIngredientLists(info.parallelIndex);
				} finally {
					await restoreLocalQaIngredientLists(
						info.parallelIndex,
						originalLists,
					);
				}
			},
			() => restoreLocalQaMixGoalConfiguration(info.parallelIndex, originalMix),
			() =>
				restoreLocalQaMixSectionPreferences(
					info.parallelIndex,
					originalSections,
				),
			() => fixture.write(fixture.original),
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
			"First-Mix replay or QA fixture restoration failed.",
		);
});

test.describe("guest calculator ingredient entry", () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test("Mix retries public search and keeps catalog foods through scanner cancellation without inventory writes", async ({
		page,
		unexpectedBrowserErrors,
	}, info) => {
		test.skip(
			info.project.name !== "desktop-chromium",
			"One local worker owns this list and draft fixture.",
		);
		const originalMix = await captureLocalQaMixGoalConfiguration(
			info.parallelIndex,
		);
		const originalLists = await captureLocalQaIngredientLists(
			info.parallelIndex,
		);
		const privateRequests: string[] = [];
		await page.addInitScript(() => {
			sessionStorage.setItem(
				"blendcalc-guest-guide-v1",
				JSON.stringify({ dismissedAt: Date.now() }),
			);
		});
		page.on("request", (request) => {
			const path = new URL(request.url()).pathname;
			if (
				/^\/api\/(?:user-food-lists|custom-foods|saved-recipes|mix-preferences|profile)(?:\/|$)/.test(
					path,
				) ||
				path.startsWith("/rest/v1/")
			)
				privateRequests.push(`${request.method()} ${request.url()}`);
		});
		const searchPattern = "**/api/foods/search?**";
		let refusedSearchUrl = "";
		try {
			await page.route(searchPattern, async (route) => {
				if (
					!refusedSearchUrl &&
					new URL(route.request().url()).searchParams.get("q") === "banana"
				) {
					refusedSearchUrl = route.request().url();
					await route.fulfill({
						status: 503,
						contentType: "application/json",
						body: JSON.stringify({ code: "FOOD_SEARCH_UNAVAILABLE" }),
					});
				} else await route.continue();
			});
			await page.goto("/mix/ingredients/add");
			await waitForAppReady(page);
			const picker = page.getByRole("dialog", {
				name: "Add ingredients",
				exact: true,
			});
			const search = picker.getByRole("combobox", {
				name: "Search ingredients",
			});
			await search.fill("banana");
			await expect(
				picker.getByText(
					"We couldn't search foods right now. Wait a moment and try again.",
					{ exact: true },
				),
			).toBeVisible();
			await expect(
				picker.getByRole("button", {
					name: "Done · 0 ingredients",
					exact: true,
				}),
			).toBeVisible();

			// Account for exactly this injected response and its search error. All other
			// response, page and console errors remain fatal in the shared fixture.
			const expectedResponse = `response.503: GET ${refusedSearchUrl}`;
			const responseIndex = unexpectedBrowserErrors.indexOf(expectedResponse);
			expect(responseIndex).toBeGreaterThanOrEqual(0);
			unexpectedBrowserErrors.splice(responseIndex, 1);
			const searchErrors = unexpectedBrowserErrors.filter((message) =>
				message.startsWith("console.error: [ingredient search] Search failed"),
			);
			expect(searchErrors).toHaveLength(1);
			unexpectedBrowserErrors.splice(
				unexpectedBrowserErrors.indexOf(searchErrors[0]),
				1,
			);
			const resourceError =
				"console.error: Failed to load resource: the server responded with a status of 503 (Service Unavailable)";
			expect(
				unexpectedBrowserErrors.filter((message) => message === resourceError)
					.length,
			).toBeLessThanOrEqual(1);
			const resourceIndex = unexpectedBrowserErrors.indexOf(resourceError);
			if (resourceIndex >= 0) unexpectedBrowserErrors.splice(resourceIndex, 1);

			await search.fill("");
			await search.fill("banana");
			const result = picker
				.getByRole("row")
				.filter({
					has: page.getByRole("button", { name: /^Add to Mix:.*banana/i }),
				})
				.first();
			const foodName = (
				await result.locator("strong").first().innerText()
			).trim();
			await result.getByRole("button", { name: /^Add to Mix:/ }).click();
			await expect(
				picker.getByText(`${foodName} is in your Mix.`, { exact: true }),
			).toBeVisible();
			await expect(
				picker.getByRole("button", {
					name: "Done · 1 ingredient",
					exact: true,
				}),
			).toBeVisible();
			await expect
				.poll(async () =>
					page.evaluate((key) => {
						const draft = JSON.parse(localStorage.getItem(key) ?? "null");
						return {
							selectedCount: draft?.mixState?.selectedFoodIds?.length,
							foods: draft?.mixState?.foods?.map(
								(food: { description?: string }) => food.description,
							),
						};
					}, GUEST_MIX_DRAFT_STORAGE_KEY),
				)
				.toEqual({ selectedCount: 1, foods: [foodName] });

			await picker
				.getByRole("button", { name: "Scan barcode", exact: true })
				.click();
			await expect(page).toHaveURL(/\/mix\/ingredients\/barcode-scanner$/);
			await expect(
				page.getByRole("dialog", { name: "Scan barcode", exact: true }),
			).toBeVisible();
			await page
				.getByRole("button", { name: "Close barcode scanner", exact: true })
				.click();
			await expect(page).toHaveURL(/\/mix\/ingredients\/manual-entry$/);
			await expect(page.locator(".barcode-scanner-backdrop")).toHaveCount(0);
			await expect(
				page.getByRole("textbox", { name: "Food name", exact: true }),
			).toBeVisible();
			await page
				.getByRole("button", { name: "Close sheet", exact: true })
				.click();
			await expect(page).toHaveURL(/\/mix\/ingredients\/add$/);
			await picker
				.getByRole("button", { name: "Done · 1 ingredient", exact: true })
				.click();
			await page.reload();
			await waitForAppReady(page);
			await expect(
				page
					.locator(".selected-ingredients-panel")
					.getByText(foodName, { exact: true }),
			).toBeVisible();
			expect(await captureLocalQaIngredientLists(info.parallelIndex)).toEqual(
				originalLists,
			);
			expect(
				await captureLocalQaMixGoalConfiguration(info.parallelIndex),
			).toEqual(originalMix);
			expect(privateRequests).toEqual([]);
		} finally {
			await page.unroute(searchPattern);
		}
	});
});
