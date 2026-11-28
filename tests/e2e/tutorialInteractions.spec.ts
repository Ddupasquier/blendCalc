import type { Tables } from "$lib/types/database.types";
import { CURRENT_TUTORIAL_VERSION } from "$lib/utils/tutorial/tutorial";
import { expect, test, waitForAppReady } from "./support/browserTest";
import {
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
			name: "Let’s make your first Mix",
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
	const prefix = "QA First Mix Guide";
	const guideSections = {
		order: [...originalSections.order].reverse(),
		disclosureState: Object.fromEntries(
			originalSections.order.map((id) => [id, false]),
		),
	};
	try {
		await deleteLocalQaSavedRecipesByNamePrefix(info.parallelIndex, prefix);
		await saveLocalQaMixSectionPreferences(info.parallelIndex, guideSections);
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto("/profile");
		await waitForAppReady(page);
		await page
			.getByRole("link", { name: "Make a Mix together", exact: true })
			.click();
		await page
			.getByRole("button", { name: "Choose ingredients", exact: true })
			.click();
		await expect(page).toHaveURL(/\/mix\/ingredients\/add$/);
		const picker = page.getByRole("dialog", {
			name: "Add ingredients",
			exact: true,
		});
		// A slow cloud write must not discard the live draft on the next guide step.
		await page.route("**/rest/v1/rpc/save_mix_preferences", async (route) => {
			await new Promise((resolve) => setTimeout(resolve, 1000));
			await route.continue();
		});
		await picker
			.getByRole("button", { name: /^Add .+ to this mix/ })
			.first()
			.click();
		await picker.getByRole("button", { name: /^Done ·/ }).click();
		await page.getByRole("button", { name: "Use these ingredients" }).click();
		const quantity = page
			.getByRole("spinbutton", { name: /^Quantity for/ })
			.first();
		await expect(quantity).toBeFocused();
		await quantity.fill("123");
		await quantity.blur();
		await page.getByRole("button", { name: "Review nutrition" }).click();
		await expect(
			page.locator(".nutrient-shape-panel > details > summary"),
		).toBeFocused();
		await expect(page.locator(".nutrient-shape-panel")).toBeVisible();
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
			.getByRole("button", { name: "Save Recipe", exact: true })
			.click();
		await expect(save).toBeHidden();
		await expect(
			page.getByRole("heading", { name: "Your Mix is ready to make again" }),
		).toBeVisible();
		await page.getByRole("button", { name: "Finish", exact: true }).click();
		await expect(page).toHaveURL(/\/profile$/);
		expect(await fixture.read()).toEqual(fixture.original);
		expect(
			await captureLocalQaMixSectionPreferences(info.parallelIndex),
		).toEqual(guideSections);
		await page.goto("/saved");
		await waitForAppReady(page);
		await expect(
			page.getByText(`${prefix} recipe`, { exact: true }),
		).toBeVisible();
		await page.getByRole("link", { name: "Mix", exact: true }).click();
		await page
			.getByRole("link", { name: "Open saved recipe", exact: true })
			.click();
		await expect(page).toHaveURL(/\/saved\?next=add-ingredients$/);
		const card = page
			.locator(".saved-recipe-card")
			.filter({ has: page.getByText(`${prefix} recipe`, { exact: true }) });
		await card.locator("summary").first().click();
		await card
			.getByRole("button", { name: `Load ${prefix} recipe`, exact: true })
			.click();
		await expect(page).toHaveURL(/\/mix\/ingredients\/add$/);
		await page.getByRole("button", { name: /^Done ·/ }).click();
		await page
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
			.getByRole("button", { name: "Start new Mix", exact: true })
			.click();
		await confirmation
			.getByRole("button", { name: "Start new Mix", exact: true })
			.click();
		await expect(
			page.getByRole("button", { name: "Done · 0 ingredients", exact: true }),
		).toBeVisible();
	} finally {
		await page.unrouteAll({ behavior: "wait" });
		await deleteLocalQaSavedRecipesByNamePrefix(info.parallelIndex, prefix);
		await restoreLocalQaMixGoalConfiguration(info.parallelIndex, originalMix);
		await restoreLocalQaMixSectionPreferences(
			info.parallelIndex,
			originalSections,
		);
		await fixture.write(fixture.original);
	}
});

test("Mix finds a new catalog food, recovers a failed add and retains it through scanner/manual cancellation", async ({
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
	const originalLists = await captureAndClearLocalQaIngredientLists(
		info.parallelIndex,
	);
	const database = await getAuthenticatedLocalQaDatabaseClient(
		info.parallelIndex,
	);
	try {
		const state =
			originalMix.mixState &&
			typeof originalMix.mixState === "object" &&
			!Array.isArray(originalMix.mixState)
				? originalMix.mixState
				: {};
		await saveLocalQaMixState(info.parallelIndex, {
			...state,
			selectedFoodIds: [],
			servingGrams: {},
			servingQuantities: {},
			servingUnits: {},
		});
		await page.goto("/mix/ingredients/add");
		await waitForAppReady(page);
		const picker = page.getByRole("dialog", {
			name: "Add ingredients",
			exact: true,
		});
		await picker
			.getByRole("combobox", { name: "Search ingredients" })
			.fill("banana");
		const result = picker
			.getByRole("row")
			.filter({
				has: page.getByRole("button", { name: /^Add to Mix:.*banana/i }),
			})
			.first();
		const add = result.getByRole("button", { name: /^Add to Mix:/ });
		await expect(add).toBeVisible();
		const foodName = (
			await result.locator("strong").first().innerText()
		).trim();
		let refused = false;
		await page.route("**/api/user-food-lists/fridge", async (route) => {
			if (route.request().method() === "POST" && !refused) {
				refused = true;
				await route.fulfill({
					status: 503,
					contentType: "application/json",
					body: JSON.stringify({ error: "Temporary QA failure" }),
				});
			} else await route.continue();
		});
		await add.click();
		await expect(
			picker.getByText(
				"This ingredient could not be added. Your Mix is still here. Try again.",
			),
		).toBeVisible();
		await expect(
			picker.getByRole("button", { name: "Done · 0 ingredients", exact: true }),
		).toBeVisible();
		// Account for this one injected failure; all other browser errors stay fatal.
		const expectedResponse = `response.503: POST ${new URL("/api/user-food-lists/fridge", page.url()).href}`;
		const responseIndex = unexpectedBrowserErrors.indexOf(expectedResponse);
		expect(responseIndex).toBeGreaterThanOrEqual(0);
		unexpectedBrowserErrors.splice(responseIndex, 1);
		const consoleIndex = unexpectedBrowserErrors.indexOf(
			"console.error: Failed to load resource: the server responded with a status of 503 (Service Unavailable)",
		);
		if (consoleIndex >= 0) unexpectedBrowserErrors.splice(consoleIndex, 1);
		await add.click();
		await expect(
			picker.getByText(`${foodName} is in your Mix.`, { exact: true }),
		).toBeVisible();
		await expect(
			picker.getByRole("button", { name: "Done · 1 ingredient", exact: true }),
		).toBeVisible();
		await expect
			.poll(async () => {
				const { data, error } = await database
					.from("user_food_list_items")
					.select("fdc_id,list_type");
				if (error) throw error;
				return data?.length;
			})
			.toBe(1);
		const { data: foods, error } = await database
			.from("user_food_list_items")
			.select("fdc_id,list_type")
			.single();
		if (error) throw error;
		expect(foods.list_type).toBe("fridge");
		await expect
			.poll(async () => {
				const { data, error } = await database
					.from("mix_preferences")
					.select("mix_state")
					.single();
				if (error) throw error;
				return (data.mix_state as { selectedFoodIds?: number[] })
					.selectedFoodIds;
			})
			.toEqual([foods.fdc_id]);
		await picker
			.getByRole("button", { name: "Scan barcode", exact: true })
			.click();
		await expect(page).toHaveURL(/\/mix\/ingredients\/barcode-scanner$/);
		await expect(
			page.getByRole("dialog", { name: "Scan Barcode", exact: true }),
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
	} finally {
		await captureAndClearLocalQaIngredientLists(info.parallelIndex);
		await restoreLocalQaIngredientLists(info.parallelIndex, originalLists);
		await restoreLocalQaMixGoalConfiguration(info.parallelIndex, originalMix);
	}
});
