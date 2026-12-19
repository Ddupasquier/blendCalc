import { mixHeaderSaveButton } from "./support/mixHeader";
import { openSavedRecipeInMix } from "./support/savedRecipeNavigation";
import type { Locator, Page } from "@playwright/test";
import {
	emulateWebKitClickFocus,
	expect,
	test,
	waitForAppReady,
} from "./support/browserTest";
import { getLocalQaAccountForWorker } from "./support/localQaAccounts";
import { createLocalQaRegistration } from "./support/localQaRegistration";
import {
	captureLocalQaMixGoalConfiguration,
	createLocalQaServiceRoleDatabaseClient,
	captureLocalQaMixSectionPreferences,
	deleteLocalQaSavedRecipesByNamePrefix,
	getAuthenticatedLocalQaDatabaseClient,
	readLocalQaSavedRecipesByNamePrefix,
	restoreLocalQaMixGoalConfiguration,
	restoreLocalQaMixSectionPreferences,
	saveLocalQaMixState,
} from "./support/localQaDatabase";
import {
	GUEST_MIX_DRAFT_LIFETIME_MS,
	GUEST_MIX_DRAFT_STORAGE_KEY,
} from "$lib/utils/mix/state/guestMixDraft";

// Keep quota partitioning and browser error enforcement; omit account bootstrapping.
test.use({ storageState: { cookies: [], origins: [] } });

const excludeAutomaticGuide = async (page: Page) => {
	await page.addInitScript(() => {
		sessionStorage.setItem(
			"blendcalc-guest-guide-v1",
			JSON.stringify({ dismissedAt: Date.now() }),
		);
	});
};

const trackPrivateRequests = (page: Page) => {
	const requests: string[] = [];
	page.on("request", (request) => {
		if (
			/^\/api\/(?:user-food-lists|custom-foods|saved-recipes|mix-preferences|profile)(?:\/|$)/.test(
				new URL(request.url()).pathname,
			) ||
			new URL(request.url()).pathname.startsWith("/rest/v1/")
		)
			requests.push(`${request.method()} ${request.url()}`);
	});
	return requests;
};

const addCatalogFood = async (page: Page) => {
	await page.goto("/mix/ingredients/add");
	await waitForAppReady(page);
	const picker = page.getByRole("dialog", {
		name: "Add ingredients",
		exact: true,
	});
	await picker
		.getByRole("combobox", { name: "Search ingredients" })
		.fill("romaine");
	const result = picker
		.getByRole("row")
		.filter({
			has: page.getByRole("button", { name: /^Add to Mix:.*romaine/i }),
		})
		.first();
	const name = (await result.locator("strong").first().innerText()).trim();
	await result.getByRole("button", { name: /^Add to Mix:/ }).click();
	await expect(
		picker.getByText(`${name} is in your Mix.`, { exact: true }),
	).toBeVisible();
	await picker
		.getByRole("button", { name: "Done · 1 ingredient", exact: true })
		.click();
	await expect(page).toHaveURL(/\/mix$/);
	return name;
};

const visibleSummary = (page: Page) =>
	page
		.getByRole("complementary", {
			name: /^(?:Recipe summary|Live nutrition overview)$/,
		})
		.filter({ visible: true })
		.first();

const firstNutrientAmount = async (summary: Locator) => {
	const text = await summary
		.locator(".mix-summary__nutrients dd")
		.first()
		.innerText();
	const value = Number(text.match(/[\d,.]+/)?.[0].replaceAll(",", ""));
	expect(
		Number.isFinite(value),
		`Expected a numeric nutrition total: ${text}`,
	).toBe(true);
	return value;
};

const quantityFor = (page: Page, name: string) =>
	page.getByRole("spinbutton", {
		name: `Quantity for ${name}`,
		exact: true,
	});

test("guest search changes live nutrition without touching private account features @mobile @compatibility", async ({
	page,
}) => {
	await excludeAutomaticGuide(page);
	const privateRequests = trackPrivateRequests(page);
	const name = await addCatalogFood(page);
	await expect(
		page.getByRole("link", { name: "Profile", exact: true }),
	).toHaveCount(0);
	await expect(
		page.getByRole("link", { name: "Saved", exact: true }),
	).toHaveCount(0);
	await expect(
		page.getByRole("tab", { name: "Your ingredients", exact: true }),
	).toHaveCount(0);
	const summary = visibleSummary(page);
	const initialAmount = await firstNutrientAmount(summary);
	expect(initialAmount).toBeGreaterThan(0);
	const quantity = quantityFor(page, name);
	const initialQuantity = Number(await quantity.inputValue());
	await quantity.fill(String(initialQuantity * 2));
	await quantity.blur();
	await expect
		.poll(() => firstNutrientAmount(summary))
		.toBeCloseTo(initialAmount * 2, 0);
	await expect(
		page.getByRole("button", { name: "Open mix options", exact: true }),
	).toBeVisible();
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth + 1,
		),
	).toBe(true);
	expect(privateRequests).toEqual([]);
});

test("phone nutrition keeps each number beside its unit for a large batch @mobile", async ({
	page,
}) => {
	await excludeAutomaticGuide(page);
	const name = await addCatalogFood(page);
	const quantity = quantityFor(page, name);
	// A large batch gives four-digit calories, the longest value a phone row holds.
	await quantity.fill("7300");
	await quantity.blur();
	const summary = visibleSummary(page);
	const grid = summary.locator(".mix-summary__nutrients");
	const values = grid.locator(".mix-summary__value-text");
	await expect(values.first()).toHaveText(
		/^\d{1,3}(?:,\d{3})+(?:\.\d+)? kcal$/,
	);
	// Each value must keep one line inside the grid; `top` tells which row it is in.
	const readLayout = () =>
		grid.evaluate((element) => {
			const bounds = element.getBoundingClientRect();
			return [...element.querySelectorAll(".mix-summary__value-text")].map(
				(value) => {
					const box = value.getBoundingClientRect();
					return {
						value: value.textContent,
						top: Math.round(
							value
								.closest(".mix-summary__nutrients > div")!
								.getBoundingClientRect().top,
						),
						lines: value.getClientRects().length,
						inside:
							box.left >= bounds.left - 1 &&
							box.right <= bounds.right + 1 &&
							box.right <= innerWidth + 1,
					};
				},
			);
		});
	const expectWholeValues = (
		layout: Awaited<ReturnType<typeof readLayout>>,
		width: number,
	) => {
		for (const { value, lines, inside } of layout)
			expect({ lines, inside }, `${value} at ${width}px`).toEqual({
				lines: 1,
				inside: true,
			});
	};
	for (const width of [320, 360, 412]) {
		await page.setViewportSize({ width, height: 740 });
		await expect(values).toHaveCount(4);
		const layout = await readLayout();
		expectWholeValues(layout, width);
		// The narrowest phones may move a value that cannot fit to a second row.
		if (width >= 360)
			expect(
				new Set(layout.map(({ top }) => top)).size,
				`The four default values share one row at ${width}px`,
			).toBe(1);
	}
	// A fifth tracked nutrient starts a second row instead of squeezing the first.
	const choices = summary.getByText("Servings and nutrition choices", {
		exact: true,
	});
	await choices.click();
	await summary.getByText("Add nutrient", { exact: true }).click();
	await summary
		.getByRole("searchbox", { name: "Find a nutrient" })
		.fill("dietary fiber");
	await summary
		.getByRole("button", { name: /^Dietary Fiber\b/ })
		.first()
		.click();
	await choices.click();
	await expect(values).toHaveCount(5);
	const layout = await readLayout();
	expectWholeValues(layout, 412);
	expect(new Set(layout.slice(0, 4).map(({ top }) => top)).size).toBe(1);
	expect(layout[4].top).toBeGreaterThan(layout[0].top);
});

test("a new guest recipe starts empty and the sample salad is optional @mobile", async ({
	page,
}) => {
	await page.goto("/mix");
	await waitForAppReady(page);
	const guide = page.locator(".first-mix-guide");
	await expect(
		guide.getByRole("heading", { name: "Build your Mix", exact: true }),
	).toBeVisible();
	const amounts = page.getByRole("spinbutton", { name: /^Quantity for / });
	await expect(amounts).toHaveCount(0);
	// Skip closes the guide without adding the sample to the guest's recipe.
	await guide
		.getByRole("button", { name: "Skip for now", exact: true })
		.click();
	await expect(guide).toHaveCount(0);
	await expect(amounts).toHaveCount(0);
	await page.reload();
	await waitForAppReady(page);
	await expect(amounts).toHaveCount(0);
	// One chosen food is the only food counted.
	const name = await addCatalogFood(page);
	await expect(amounts).toHaveCount(1);
	await expect(quantityFor(page, name)).toBeVisible();
	await expect(visibleSummary(page)).toContainText("1 ingredient");
});

test("the sample salad starts over only after the guest confirms", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One desktop scenario owns the sample salad start-over flow.",
	);
	await page.goto("/mix");
	await waitForAppReady(page);
	const guide = page.locator(".first-mix-guide");
	await guide
		.getByRole("button", { name: "Try a sample salad", exact: true })
		.click();
	const summary = visibleSummary(page);
	await expect(summary).toContainText("10 ingredients");
	await guide.getByRole("button", { name: "Start over", exact: true }).click();
	const confirmation = page.getByRole("alertdialog", {
		name: "Clear selected ingredients?",
		exact: true,
	});
	await expect(confirmation).toBeVisible();
	await confirmation
		.getByRole("button", { name: "Cancel", exact: true })
		.click();
	await expect(summary).toContainText("10 ingredients");
	await guide.getByRole("button", { name: "Start over", exact: true }).click();
	await confirmation
		.getByRole("button", { name: "Clear ingredients", exact: true })
		.click();
	await expect(
		page.getByRole("spinbutton", { name: /^Quantity for / }),
	).toHaveCount(0);
	await expect(
		guide.getByRole("button", { name: "Try a sample salad", exact: true }),
	).toBeVisible();
});

test("the editable vegan example loads ten catalog foods including its dressing", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One desktop scenario owns the full lesson corpus.",
	);
	const privateRequests = trackPrivateRequests(page);
	await page.goto("/mix");
	await waitForAppReady(page);
	const guide = page.getByRole("region", {
		name: /Make this salad your own|Build your Mix/,
	});
	await expect(guide).toBeVisible();
	await guide
		.getByRole("button", { name: "Try a sample salad", exact: true })
		.click();
	const summary = visibleSummary(page);
	await expect(summary).toContainText("10 ingredients");
	await expect(summary).toContainText("Vegan chopped salad");
	await guide
		.getByRole("button", { name: "Adjust amounts", exact: true })
		.click();
	const ingredients = page.getByRole("region", {
		name: "Selected ingredients",
		exact: true,
	});
	const selectedSearch = ingredients.getByRole("searchbox", {
		name: "Find selected ingredients",
	});
	for (const food of ["Tahini", "Lemon juice, raw", "Olive oil", "Water"]) {
		await selectedSearch.fill(food);
		await expect(
			ingredients.getByText(new RegExp(`^${food}$`, "i")),
		).toBeVisible();
	}
	await selectedSearch.fill("");
	const quantity = ingredients
		.getByRole("spinbutton", { name: /^Quantity for / })
		.first();
	await quantity.fill("125");
	await quantity.blur();
	await expect(quantity).toHaveValue("125");
	const wholeAmount = await firstNutrientAmount(summary);
	expect(wholeAmount).toBeGreaterThan(0);
	await summary
		.getByText("Servings and nutrition choices", { exact: true })
		.click();
	await summary
		.getByRole("spinbutton", { name: "Number of recipe servings" })
		.fill("2");
	await summary.getByRole("tab", { name: "Per serving", exact: true }).click();
	await expect(summary.getByText(/Per serving · 2 servings/)).toBeVisible();
	await expect
		.poll(() => firstNutrientAmount(summary))
		.toBeCloseTo(wholeAmount / 2, 0);
	await summary.getByRole("tab", { name: "Whole Mix", exact: true }).click();
	await expect
		.poll(() => firstNutrientAmount(summary))
		.toBeCloseTo(wholeAmount, 0);
	expect(privateRequests).toEqual([]);
});

test("guest label entry adds directly to the Mix without private saving or product submission", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One desktop scenario owns the manual wizard journey.",
	);
	await excludeAutomaticGuide(page);
	const privateRequests = trackPrivateRequests(page);
	const submissions: string[] = [];
	page.on("request", (request) => {
		if (
			/\/api\/(?:products\/submissions|intake\/v1\/product-observations)$/.test(
				new URL(request.url()).pathname,
			)
		)
			submissions.push(request.url());
	});
	await page.goto("/mix/ingredients/manual-entry");
	await waitForAppReady(page);
	const dialog = page.getByRole("dialog", {
		name: "Enter from a label",
		exact: true,
	});
	const close = dialog.getByRole("button", {
		name: "Close sheet",
		exact: true,
	});
	const continueButton = dialog.getByRole("button", {
		name: "Continue",
		exact: true,
	});
	// Focus starts on the sheet title, so no phone keyboard opens over the form.
	const title = dialog.getByRole("heading", {
		name: "Enter from a label",
		exact: true,
	});
	await expect(title).toBeFocused();
	await continueButton.focus();
	await page.keyboard.press("Tab");
	await expect(close).toBeFocused();
	await page.keyboard.press("Shift+Tab");
	await expect(continueButton).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(page).toHaveURL(/\/mix\/ingredients\/add$/);
	await expect(dialog).toBeHidden();
	const picker = page.getByRole("dialog", {
		name: "Add ingredients",
		exact: true,
	});
	const labelEntry = picker.getByRole("button", {
		name: "Enter from a label",
		exact: true,
	});
	await expect(picker).toBeVisible();
	await expect(labelEntry).toBeFocused();
	await labelEntry.click();
	await expect(page).toHaveURL(/\/mix\/ingredients\/manual-entry$/);
	await expect(title).toBeFocused();
	const name = "QA Guest label experiment";
	await dialog
		.getByRole("textbox", { name: "Food name", exact: true })
		.fill(name);
	await dialog.getByRole("button", { name: "Category", exact: true }).click();
	await dialog
		.getByRole("searchbox", { name: "Search categories" })
		.fill("protein bar");
	await dialog
		.getByRole("button", { name: "Protein Bars", exact: true })
		.first()
		.click();
	await dialog.getByRole("button", { name: "Continue", exact: true }).click();
	await dialog
		.getByRole("spinbutton", { name: /^Gram weight \(g\)/ })
		.fill("100");
	await dialog.getByRole("button", { name: "Continue", exact: true }).click();
	await expect(
		dialog.getByRole("region", { name: "Scan nutrition label", exact: true }),
	).toHaveCount(0);
	await expect(
		dialog.getByRole("button", { name: "Read label", exact: true }),
	).toHaveCount(0);
	await dialog
		.getByRole("spinbutton", { name: /calories|energy/i })
		.first()
		.fill("200");
	await dialog
		.getByRole("spinbutton", { name: /protein/i })
		.first()
		.fill("10");
	await dialog.getByRole("button", { name: "Continue", exact: true }).click();
	await dialog.getByRole("button", { name: "Continue", exact: true }).click();
	await expect(
		dialog.getByRole("switch", {
			name: "Submit product for review",
			exact: true,
		}),
	).not.toBeChecked();
	await dialog.getByRole("button", { name: "Add to Mix", exact: true }).click();
	await expect(page).toHaveURL(/\/mix\/ingredients\/add$/);
	await expect(labelEntry).toBeFocused();
	await page
		.getByRole("button", { name: "Done · 1 ingredient", exact: true })
		.click();
	await expect(quantityFor(page, name)).toBeVisible();
	await expect(visibleSummary(page)).toContainText("200");
	expect(privateRequests).toEqual([]);
	expect(submissions).toEqual([]);
});

test("temporary Mix recovery survives refresh and a second tab, then Clear Mix removes it @compatibility", async ({
	page,
	context,
}) => {
	await excludeAutomaticGuide(page);
	const name = await addCatalogFood(page);
	await quantityFor(page, name).fill("137");
	await quantityFor(page, name).blur();
	await page.reload();
	await waitForAppReady(page);
	await expect(quantityFor(page, name)).toHaveValue("137");
	const secondTab = await context.newPage();
	try {
		await secondTab.goto("/mix");
		await waitForAppReady(secondTab);
		await expect(quantityFor(secondTab, name)).toHaveValue("137");
	} finally {
		await secondTab.close();
	}
	await page
		.getByRole("button", { name: "Open mix options", exact: true })
		.click();
	await page
		.getByRole("button", { name: "Clear all ingredients", exact: true })
		.click();
	const confirmation = page.getByRole("alertdialog", {
		name: "Clear selected ingredients?",
		exact: true,
	});
	await confirmation
		.getByRole("button", { name: "Clear ingredients", exact: true })
		.click();
	await expect(quantityFor(page, name)).toHaveCount(0);
	await page.reload();
	await waitForAppReady(page);
	await expect(quantityFor(page, name)).toHaveCount(0);
});

test("expired, future-dated and corrupt temporary drafts are discarded without a broken workspace", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One desktop scenario owns persisted-state invalidation.",
	);
	await excludeAutomaticGuide(page);
	const name = await addCatalogFood(page);
	const original = await page.evaluate(
		(key) => localStorage.getItem(key),
		GUEST_MIX_DRAFT_STORAGE_KEY,
	);
	expect(original).not.toBeNull();
	for (const variant of ["expired", "future", "corrupt"] as const) {
		await page.evaluate(
			({ key, original, variant, lifetime }) => {
				const value = JSON.parse(original!);
				value.expiresAt =
					variant === "expired"
						? Date.now() - 1
						: Date.now() + lifetime + 60_000;
				localStorage.setItem(
					key,
					variant === "corrupt" ? "{incomplete-json" : JSON.stringify(value),
				);
			},
			{
				key: GUEST_MIX_DRAFT_STORAGE_KEY,
				original,
				variant,
				lifetime: GUEST_MIX_DRAFT_LIFETIME_MS,
			},
		);
		await page.reload();
		await waitForAppReady(page);
		await expect(quantityFor(page, name)).toHaveCount(0);
		await expect(
			page
				.locator(".mix-entry-actions")
				.getByRole("button", { name: "Add ingredient", exact: true }),
		).toBeVisible();
	}
});

test("blocked browser storage keeps the guest calculator usable in memory", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One desktop scenario owns the storage-getter failure.",
	);
	await page.addInitScript(() => {
		for (const name of ["localStorage", "sessionStorage"])
			Object.defineProperty(window, name, {
				configurable: true,
				get: () => {
					throw new DOMException("Storage blocked", "SecurityError");
				},
			});
	});
	await page.goto("/mix");
	await waitForAppReady(page);
	const guide = page.getByRole("region", {
		name: /Make this salad your own|Build your Mix/,
	});
	await guide
		.getByRole("button", { name: "Try a sample salad", exact: true })
		.click();
	await expect(visibleSummary(page)).toContainText("10 ingredients");
	await guide
		.getByRole("button", { name: "Adjust amounts", exact: true })
		.click();
	await expect(
		page.getByText("Temporary recovery unavailable", { exact: true }),
	).toBeVisible();
	const quantity = page
		.getByRole("spinbutton", { name: /^Quantity for / })
		.first();
	await quantity.fill("135");
	await quantity.blur();
	await expect(quantity).toHaveValue("135");
	await page
		.getByRole("region", { name: "Adjust ingredient amounts", exact: true })
		.getByRole("button", { name: "Skip for now", exact: true })
		.click();
	await expect(page.locator(".first-mix-guide")).toHaveCount(0);
	await expect(quantity).toHaveValue("135");
});

test("guest Save returns through real email sign-in for explicit saving while preserving the account draft and lists", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One isolated worker owns this account recipe lifecycle.",
	);
	const account = getLocalQaAccountForWorker(info.parallelIndex);
	const database = await getAuthenticatedLocalQaDatabaseClient(
		info.parallelIndex,
	);
	const originalMix = await captureLocalQaMixGoalConfiguration(
		info.parallelIndex,
	);
	const originalSections = await captureLocalQaMixSectionPreferences(
		info.parallelIndex,
	);
	const readLists = async () => {
		const { data, error } = await database
			.from("user_food_list_items")
			.select("fdc_id,food,list_type")
			.order("fdc_id")
			.order("list_type");
		if (error) throw error;
		return data;
	};
	const originalLists = await readLists();
	const prefix = "QA Guest Handoff";
	const recipeName = `${prefix} recipe`;
	try {
		await deleteLocalQaSavedRecipesByNamePrefix(info.parallelIndex, prefix);
		await excludeAutomaticGuide(page);
		const name = await addCatalogFood(page);
		await quantityFor(page, name).fill("137");
		await quantityFor(page, name).blur();
		const guestState = await page.evaluate(
			(key) => JSON.parse(localStorage.getItem(key)!).mixState,
			GUEST_MIX_DRAFT_STORAGE_KEY,
		);
		const accountFoodId = guestState.selectedFoodIds[0];
		await saveLocalQaMixState(info.parallelIndex, {
			...guestState,
			version: 1,
			servingQuantities: { [accountFoodId]: 83 },
			servingGrams: { [accountFoodId]: 83 },
			servingUnits: { [accountFoodId]: "g" },
		});
		const preservedAccountMix = await captureLocalQaMixGoalConfiguration(
			info.parallelIndex,
		);
		await mixHeaderSaveButton(page).click();
		const save = page.getByRole("dialog", {
			name: "Review & Save Mix",
			exact: true,
		});
		await expect(
			save.getByText("Whole Mix nutrition · estimates", { exact: true }),
		).toBeVisible();
		await save.getByText("Review ingredient amounts", { exact: true }).click();
		await expect(save.getByText(name, { exact: true })).toBeVisible();
		await expect(save.getByText("137 g", { exact: true })).toBeVisible();
		await expect(
			save.getByText(
				"Current ingredients compared with your selected nutrient goals:",
				{ exact: true },
			),
		).toHaveCount(0);
		await save.getByLabel("Mix name", { exact: true }).fill(recipeName);
		await save
			.getByRole("button", { name: "Sign in to save", exact: true })
			.click();
		await expect(page).toHaveURL(/\/auth\?next=%2Fmix%2Fsave$/i);
		await waitForAppReady(page);
		await page
			.getByRole("switch", { name: "Test the real sign-in flow", exact: true })
			.click();
		await page.getByLabel("Email", { exact: true }).fill(account.email);
		await page.getByLabel("Password", { exact: true }).fill(account.password);
		await page.getByRole("button", { name: "Sign in", exact: true }).click();
		await expect(page).toHaveURL(/\/mix\/save$/);
		await expect(save).toBeVisible();
		await expect(save.getByLabel("Mix name", { exact: true })).toHaveValue(
			recipeName,
		);
		await expect(
			page.getByText("Your guest Mix is ready to save", { exact: true }),
		).toBeVisible();
		expect(
			await readLocalQaSavedRecipesByNamePrefix(info.parallelIndex, prefix),
		).toEqual([]);
		expect(
			await captureLocalQaMixGoalConfiguration(info.parallelIndex),
		).toEqual(preservedAccountMix);
		expect(await readLists()).toEqual(originalLists);
		await save
			.getByRole("button", { name: "Save recipe", exact: true })
			.click();
		await expect(page).toHaveURL(/\/saved$/);
		await waitForAppReady(page);
		expect(
			await captureLocalQaMixGoalConfiguration(info.parallelIndex),
		).toEqual(preservedAccountMix);
		expect(
			await captureLocalQaMixSectionPreferences(info.parallelIndex),
		).toEqual(originalSections);
		expect(await readLists()).toEqual(originalLists);
		await page.goto("/mix");
		await waitForAppReady(page);
		await expect(quantityFor(page, name)).toHaveValue("83");
		await page.goto("/saved");
		await waitForAppReady(page);
		const card = page
			.locator(".saved-recipe-card")
			.filter({ has: page.getByText(recipeName, { exact: true }) });
		await card.locator("summary").first().click();
		await openSavedRecipeInMix(page, recipeName);
		await expect(page).toHaveURL(/\/mix$/);
		await expect(quantityFor(page, name)).toHaveValue("137");
		expect(await readLists()).toEqual(originalLists);
	} finally {
		await deleteLocalQaSavedRecipesByNamePrefix(info.parallelIndex, prefix);
		await restoreLocalQaMixGoalConfiguration(info.parallelIndex, originalMix);
		await restoreLocalQaMixSectionPreferences(
			info.parallelIndex,
			originalSections,
		);
	}
});

test("fresh registration confirms in a new tab and returns to the guest Mix for explicit saving", async ({
	page,
	context,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One local scenario owns signup, captured mail and its disposable account.",
	);
	await excludeAutomaticGuide(page);
	const foodName = await addCatalogFood(page);
	await quantityFor(page, foodName).fill("149");
	await quantityFor(page, foodName).blur();
	const registration = await createLocalQaRegistration(
		new URL(page.url()).origin,
	);
	const admin = await createLocalQaServiceRoleDatabaseClient();
	const recipeName = "QA New Account Guest Mix";
	let confirmationTab: Page | null = null;
	try {
		await mixHeaderSaveButton(page).click();
		const save = page.getByRole("dialog", {
			name: "Review & Save Mix",
			exact: true,
		});
		await save.getByLabel("Mix name", { exact: true }).fill(recipeName);
		await save
			.getByRole("button", { name: "Sign in to save", exact: true })
			.click();
		await expect(page).toHaveURL(/\/auth\?next=%2Fmix%2Fsave$/i);
		await page
			.getByRole("switch", { name: "Test the real sign-in flow", exact: true })
			.click();
		await page
			.getByRole("button", { name: "Create account", exact: true })
			.click();
		await page.getByLabel("Email", { exact: true }).fill(registration.email);
		await page
			.getByLabel("Password", { exact: true })
			.fill(registration.password);
		await page
			.getByLabel("Confirm password", { exact: true })
			.fill(registration.password);
		await page
			.getByRole("button", { name: "Create account", exact: true })
			.click();
		await expect(
			page.getByText(
				"Account created. Check your email to confirm it, then come back and sign in.",
				{ exact: true },
			),
		).toBeVisible();
		const user = await registration.readUser();
		expect(
			user,
			"The actual signup must create its own local account.",
		).not.toBeNull();
		expect(Boolean(user!.email_confirmed_at)).toBe(false);
		const returnContextCookies = (await context.cookies()).filter((cookie) =>
			[
				"blendcalc-auth-next",
				"blendcalc-auth-origin",
				"blendcalc-auth-flow-id",
			].includes(cookie.name),
		);
		expect(returnContextCookies).toHaveLength(3);
		const nowSeconds = Date.now() / 1_000;
		for (const cookie of returnContextCookies) {
			expect(cookie.httpOnly).toBe(true);
			expect(cookie.sameSite).toBe("Lax");
			expect(cookie.expires).toBeGreaterThan(nowSeconds + 23 * 60 * 60);
			expect(cookie.expires).toBeLessThanOrEqual(nowSeconds + 24 * 60 * 60);
		}
		const readRecipes = async () => {
			const { data, error } = await admin
				.from("saved_drinks")
				.select("id,drink")
				.eq("user_id", user!.id);
			if (error)
				throw new Error("The new account's recipes could not be inspected.");
			return data ?? [];
		};
		expect(await readRecipes()).toEqual([]);
		const confirmationUrl = await registration.waitForConfirmationUrl();
		confirmationTab = await context.newPage();
		const confirmationErrors: string[] = [];
		confirmationTab.on("pageerror", () =>
			confirmationErrors.push("Uncaught confirmation-tab error"),
		);
		confirmationTab.on("console", (message) => {
			if (message.type() === "error")
				confirmationErrors.push("Confirmation-tab console error");
		});
		confirmationTab.on("response", (response) => {
			if (
				response.status() >= 500 &&
				new URL(response.url()).origin === new URL(page.url()).origin
			)
				confirmationErrors.push(`Confirmation-tab HTTP ${response.status()}`);
		});
		// Use the real captured confirmation link and shared browser cookies; never
		// log, attach or synthesize its token, or confirm through an admin API.
		try {
			await confirmationTab.goto(confirmationUrl);
		} catch {
			throw new Error(
				"The local email-confirmation navigation did not complete.",
			);
		}
		await expect(confirmationTab).toHaveURL(/\/mix\/save$/);
		await waitForAppReady(confirmationTab);
		expect(Boolean((await registration.readUser())?.email_confirmed_at)).toBe(
			true,
		);
		const returnedSave = confirmationTab.getByRole("dialog", {
			name: "Review & Save Mix",
			exact: true,
		});
		await expect(
			returnedSave.getByLabel("Mix name", { exact: true }),
		).toHaveValue(recipeName);
		expect(await readRecipes()).toEqual([]);
		await returnedSave
			.getByRole("button", { name: "Cancel", exact: true })
			.click();
		await expect(confirmationTab).toHaveURL(/\/mix$/);
		await expect(quantityFor(confirmationTab, foodName)).toHaveValue("149");
		await mixHeaderSaveButton(confirmationTab).click();
		await returnedSave
			.getByRole("button", { name: "Save recipe", exact: true })
			.click();
		await expect(confirmationTab).toHaveURL(/\/saved$/);
		await waitForAppReady(confirmationTab);
		const card = confirmationTab
			.locator(".saved-recipe-card")
			.filter({ has: confirmationTab.getByText(recipeName, { exact: true }) });
		await expect(card).toBeVisible();
		expect(await readRecipes()).toHaveLength(1);
		await card.locator("summary").first().click();
		await openSavedRecipeInMix(confirmationTab, recipeName);
		await expect(confirmationTab).toHaveURL(/\/mix$/);
		await expect(quantityFor(confirmationTab, foodName)).toHaveValue("149");
		expect(confirmationErrors).toEqual([]);
	} finally {
		try {
			await confirmationTab?.close();
		} finally {
			await registration.cleanup();
		}
	}
});

test("closing the guest barcode scanner moves focus into manual entry, not behind it", async ({
	page,
}) => {
	await excludeAutomaticGuide(page);
	await page.goto("/mix/ingredients/add");
	await waitForAppReady(page);
	const picker = page.getByRole("dialog", {
		name: "Add ingredients",
		exact: true,
	});
	await expect(picker).toBeVisible();
	await emulateWebKitClickFocus(page);
	await picker
		.getByRole("button", { name: "Scan barcode", exact: true })
		.click();
	const scanner = page.getByRole("dialog", { name: "Scan barcode" });
	const closeScanner = scanner.getByRole("button", {
		name: "Close barcode scanner",
	});
	await expect(closeScanner).toBeFocused();
	await closeScanner.click();
	await expect(scanner).toBeHidden();
	await expect(page).toHaveURL(/\/mix\/ingredients\/manual-entry$/);
	const manualEntry = page.getByRole("dialog", {
		name: "Enter from a label",
		exact: true,
	});
	await expect(manualEntry).toBeVisible();
	await expect
		.poll(() =>
			manualEntry.evaluate((dialog) => dialog.contains(document.activeElement)),
		)
		.toBe(true);
});

test("the real guest barcode API allows one successful lookup and then requires an account", async ({
	page,
}) => {
	await excludeAutomaticGuide(page);
	await page.goto("/mix");
	await waitForAppReady(page);
	const endpoint = "/api/products/barcode/00021130462506";
	const origin = new URL(page.url()).origin;
	const missingIntent = await page.request.get(endpoint, {
		headers: { origin },
	});
	expect(missingIntent.status()).toBe(403);
	const success = await page.request.get(endpoint, {
		headers: { origin, "x-blendcalc-scanner-trial": "1" },
	});
	expect(success.status()).toBe(200);
	expect(await success.json()).toMatchObject({
		status: "found",
		guestBarcodeTrialAvailable: false,
	});
	const repeated = await page.request.get(endpoint, {
		headers: { origin, "x-blendcalc-scanner-trial": "1" },
	});
	expect(repeated.status()).toBe(403);
	expect(await repeated.json()).toMatchObject({
		code: "GUEST_BARCODE_TRIAL_USED",
	});
	await page.goto("/mix/ingredients/barcode-scanner");
	await expect(page).toHaveURL(
		/\/auth\?next=%2Fmix%2Fingredients%2Fbarcode-scanner$/i,
	);
	await expect(
		page.getByRole("dialog", { name: "Scan barcode", exact: true }),
	).toHaveCount(0);
});
