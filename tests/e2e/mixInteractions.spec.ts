import { mixHeaderSaveButton } from "./support/mixHeader";
import { openSavedRecipeInMix } from "./support/savedRecipeNavigation";
import {
	emulateWebKitClickFocus,
	expect,
	expectCompactHeaderHidesAndRevealsWithScroll,
	scrollIntoViewAndSettle,
	signInLocalQaAccount,
	test,
	waitForAppReady,
} from "./support/browserTest";
import {
	captureAndClearLocalQaIngredientLists,
	captureLocalQaIngredientLists,
	captureLocalQaMixGoalConfiguration,
	captureLocalQaMixSectionPreferences,
	deleteLocalQaGoalPresetsByNamePrefix,
	deleteLocalQaSavedRecipesByNamePrefix,
	readLocalQaCatalogFoodByBarcode,
	readLocalQaSavedRecipesByNamePrefix,
	removeLocalQaIngredientListFood,
	restoreLocalQaIngredientLists,
	restoreLocalQaMixGoalConfiguration,
	restoreLocalQaMixSectionPreferences,
	saveLocalQaMixGoalConfiguration,
	saveLocalQaMixState,
	saveLocalQaMixSectionPreferences,
	saveLocalQaSavedRecipe,
} from "./support/localQaDatabase";
import { getLocalQaAccountForWorker } from "./support/localQaAccounts";
import { openIngredientSearch } from "./support/ingredientEntry";
import type { Json } from "$lib/types/database.types";
import type { FoodItem } from "$lib/utils/food/types";
import { normalizeMixSectionDisclosureState } from "$lib/utils/mix/ui/mixSectionOrder";
import { randomUUID } from "node:crypto";

const escapeRegularExpression = (value: string) =>
	value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const openMixGoals = async (page: import("@playwright/test").Page) => {
	const goalsSection = page.locator(".goals-panel");
	const details = goalsSection.locator(":scope > details");
	const summary = details.locator(":scope > summary");
	if ((await details.getAttribute("open")) === null) await summary.click();
	await expect(details).toHaveAttribute("open", "");
	await expect
		.poll(() => details.evaluate((element) => element.getAnimations().length))
		.toBe(0);
	return { details, goalsSection, summary };
};

const selectGoalPreset = async (
	page: import("@playwright/test").Page,
	presetName: string,
) => {
	const preset = page.getByRole("combobox", { name: "Goal preset" });
	await preset.click();
	await page.getByRole("option", { name: presetName, exact: true }).click();
	await expect(preset).toContainText(presetName);
};

const openMixSection = async (
	page: import("@playwright/test").Page,
	selector: string,
) => {
	const section = page.locator(selector);
	const details = section.locator(":scope > details");
	if ((await details.getAttribute("open")) === null) {
		await details.locator(":scope > summary").click();
	}
	await expect(details).toHaveAttribute("open", "");
	await expect
		.poll(() => details.evaluate((element) => element.getAnimations().length))
		.toBe(0);
	await page.evaluate(
		() =>
			new Promise<void>((resolve) => {
				requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
			}),
	);
	await page
		.locator(".view-top")
		.first()
		.evaluate(async (element) => {
			await Promise.all(
				element
					.getAnimations({ subtree: true })
					.map((animation) => animation.finished.catch(() => undefined)),
			);
		});
	return section;
};

const openSavedRecipeCard = async (
	page: import("@playwright/test").Page,
	recipeName: string,
) => {
	const card = page
		.locator(".saved-recipe-card")
		.filter({ has: page.getByText(recipeName, { exact: true }) });
	await expect(card).toHaveCount(1);
	const details = card.locator(":scope > details");
	if ((await details.getAttribute("open")) === null) {
		await details.locator(":scope > summary").click();
	}
	await expect(details).toHaveAttribute("open", "");
	await details.evaluate(async (element) => {
		await Promise.all(
			element
				.getAnimations({ subtree: true })
				.map((animation) => animation.finished.catch(() => undefined)),
		);
	});
	return card;
};

const persistenceNutrientOptions = [
	{ id: 1008, label: "Calories" },
	{ id: 1003, label: "Protein" },
];

const persistenceGoals = [
	{
		goal_type: "exact",
		importance_weight: 1,
		nutrient_id: 1008,
		sort_order: 1,
		target_amount: 400,
		tolerance_ratio: 0.05,
		upper_amount: null,
	},
	{
		goal_type: "minimum",
		importance_weight: 1,
		nutrient_id: 1003,
		sort_order: 2,
		target_amount: 31,
		tolerance_ratio: 0.05,
		upper_amount: null,
	},
];

const persistenceMixState = {
	version: 1,
	selected: persistenceNutrientOptions.map((nutrient) => nutrient.id),
	options: persistenceNutrientOptions,
	selectedFoodIds: [9200001, 9200002, 9200003, 9200004],
	servingGrams: {
		9200001: 30,
		9200002: 118,
		9200003: 170,
		9200004: 28,
	},
	servingQuantities: {
		9200001: 30,
		9200002: 118,
		9200003: 170,
		9200004: 28,
	},
	servingUnits: {
		9200001: "g",
		9200002: "g",
		9200003: "g",
		9200004: "g",
	},
};

const saveCurrentMixAsNew = async (
	page: import("@playwright/test").Page,
	recipeName: string,
) => {
	await mixHeaderSaveButton(page).click();
	await expect(page).toHaveURL(/\/mix\/save$/);
	const dialog = page.getByRole("dialog", { name: "Review & Save Recipe" });
	await dialog.getByLabel("Recipe name").fill(recipeName);
	await dialog
		.getByRole("button", { name: "Save recipe", exact: true })
		.click();
	await expect(dialog).toBeHidden();
	await expect(page).toHaveURL(/\/mix$/);
};

const loadSavedRecipe = async (
	page: import("@playwright/test").Page,
	recipeName: string,
) => {
	await page.goto("/saved");
	await waitForAppReady(page);
	await openSavedRecipeCard(page, recipeName);
	await openSavedRecipeInMix(page, recipeName);
	await expect(page).toHaveURL(/\/mix$/);
	await expect(page.locator(".mix-header")).toContainText(recipeName);
};

const openMixOptions = async (page: import("@playwright/test").Page) => {
	await page.getByRole("button", { name: "Open recipe options" }).click();
	await expect(page).toHaveURL(/\/mix\/options$/);
	const dialog = page.getByRole("dialog", { name: "Recipe options" });
	await expect(dialog).toBeVisible();
	return dialog;
};

const expectInnerListScrollPassesToMixPage = async ({
	page,
	list,
	itemSelector,
	loadMoreLabel,
}: {
	page: import("@playwright/test").Page;
	list: import("@playwright/test").Locator;
	itemSelector: string;
	loadMoreLabel: string;
}) => {
	const mixPage = page.locator(".mix-page");
	const itemNamesBefore = await list.locator(itemSelector).allTextContents();
	expect(itemNamesBefore.length).toBeGreaterThan(0);

	await list.evaluate((element) => {
		element.scrollTop = element.scrollHeight;
	});
	await expect
		.poll(() =>
			list.evaluate(
				(element) =>
					Math.abs(
						element.scrollHeight - element.clientHeight - element.scrollTop,
					) <= 1,
			),
		)
		.toBe(true);
	await expect(list.getByRole("button", { name: loadMoreLabel })).toBeVisible();
	await expect(
		list.getByRole("button", { name: "Return to top" }),
	).toBeVisible();

	await list.evaluate((listElement) => {
		const mixPageElement = listElement.closest(".mix-page");
		if (!(mixPageElement instanceof HTMLElement)) {
			throw new Error("The Mix page scroll surface was unavailable.");
		}
		const mixPageBounds = mixPageElement.getBoundingClientRect();
		const listBounds = listElement.getBoundingClientRect();
		const maximumScroll =
			mixPageElement.scrollHeight - mixPageElement.clientHeight;
		const scrollWithRoomBelow = Math.max(0, maximumScroll - 500);
		const scrollThatPlacesListNearTop =
			mixPageElement.scrollTop + listBounds.top - mixPageBounds.top - 80;
		mixPageElement.scrollTop = Math.min(
			scrollWithRoomBelow,
			Math.max(0, scrollThatPlacesListNearTop),
		);
	});
	// Outer positioning and its layout can adjust a rounded inner endpoint.
	// Establish the actual browser-clamped bottom after that work has settled,
	// then measure one ordinary wheel gesture from this known boundary.
	const innerBottom = await list.evaluate(async (element) => {
		await document.fonts.ready;
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
		);
		element.scrollTop = element.scrollHeight;
		return element.scrollTop;
	});
	const pointer = await list.evaluate((element) => {
		const bounds = element.getBoundingClientRect();
		const outer = element.closest(".mix-page")!;
		const outerBounds = outer.getBoundingClientRect();
		const toolbar = outer
			.querySelector(".mix-entry-actions")
			?.getBoundingClientRect();
		const top = Math.max(bounds.top, outerBounds.top, toolbar?.bottom ?? 0, 0);
		const bottom = Math.min(bounds.bottom, outerBounds.bottom, innerHeight);
		const x = bounds.left + bounds.width / 2;
		const y = top + Math.min((bottom - top) / 2, 80);
		const hit = document.elementFromPoint(x, y);
		return {
			x,
			y,
			visible: bottom > top,
			insideList: hit !== null && element.contains(hit),
		};
	});
	expect(pointer.visible).toBe(true);
	expect(pointer.insideList).toBe(true);
	await page.mouse.move(pointer.x, pointer.y);
	expect(await list.evaluate((element) => element.scrollTop)).toBe(innerBottom);
	const mainScrollBefore = await mixPage.evaluate(
		(element) => element.scrollTop,
	);
	const mainMaximumScroll = await mixPage.evaluate(
		(element) => element.scrollHeight - element.clientHeight,
	);
	expect(mainScrollBefore).toBeLessThan(mainMaximumScroll);
	await page.mouse.wheel(0, 500);
	await expect
		.poll(() => mixPage.evaluate((element) => element.scrollTop))
		.toBeGreaterThan(mainScrollBefore);

	expect(await list.locator(itemSelector).allTextContents()).toEqual(
		itemNamesBefore,
	);
};

const readRenderedMixGoals = (
	goalsSection: import("@playwright/test").Locator,
) =>
	goalsSection.locator(".goal-input").evaluateAll((goalCards) =>
		goalCards.map((goalCard) => ({
			name: goalCard.querySelector(".goal-label")?.textContent?.trim() ?? "",
			rule:
				(
					goalCard.querySelector(
						".goal-input__type .select-field__native",
					) as HTMLSelectElement | null
				)?.value ?? "",
			target:
				(
					goalCard.querySelector(
						".goal-input__number",
					) as HTMLInputElement | null
				)?.value ?? "",
			unit: goalCard.querySelector(".goal-unit")?.textContent?.trim() ?? "",
		})),
	);

const addExplicitNutrientGoal = async ({
	goalsSection,
	search,
	searchTerm,
	nutrientLabel,
	unit,
	targetAmount,
}: {
	goalsSection: import("@playwright/test").Locator;
	search: import("@playwright/test").Locator;
	searchTerm: string;
	nutrientLabel: string;
	unit: string;
	targetAmount: string;
}) => {
	await search.fill(searchTerm);
	const result = goalsSection
		.locator(".nutrient-picker__results button")
		.filter({ hasText: nutrientLabel })
		.first();
	await expect(result).toBeVisible();
	await expect(result).toContainText(unit);
	await result.click();
	await expect(
		goalsSection.getByText(
			`There is no reviewed default for this nutrient. Enter the target you want your recipe to track.`,
		),
	).toBeVisible();
	const addGoal = goalsSection.getByRole("button", { name: "Add goal" });
	await expect(addGoal).toBeDisabled();
	const target = goalsSection.getByRole("spinbutton", {
		name: new RegExp(`Goal value for ${nutrientLabel} in ${unit}`, "i"),
	});
	await target.fill(targetAmount);
	await expect(target).toHaveValue(targetAmount);
	await expect(addGoal).toBeEnabled();
	await addGoal.click();
	await expect(
		goalsSection.getByRole("slider", {
			name: `Set ${nutrientLabel} goal`,
		}),
	).toBeVisible();
};

const selectGoalRule = async (
	goalsSection: import("@playwright/test").Locator,
	nutrientLabel: string,
	ruleLabel: string,
) => {
	const rule = goalsSection.getByRole("combobox", {
		name: `Goal rule for ${nutrientLabel}`,
	});
	await rule.click();
	await goalsSection
		.getByRole("option", { name: ruleLabel, exact: true })
		.click();
};

test(
	"compact Mix header follows main-page scroll direction",
	{ tag: "@mobile" },
	async ({ page }, testInfo) => {
		test.skip(
			!testInfo.project.name.startsWith("mobile-"),
			"Compact header behavior is a phone-layout contract.",
		);

		await page.goto("/mix");
		await waitForAppReady(page);
		await expectCompactHeaderHidesAndRevealsWithScroll(
			page.locator(".view-top").first(),
			page.locator(".mix-page"),
		);
	},
);

test("Mix disclosures expose animated open and closed state", async ({
	page,
}) => {
	await page.goto("/mix");
	await waitForAppReady(page);
	const { details, summary } = await openMixGoals(page);
	await expect(summary).toHaveAttribute("aria-expanded", "true");
	await expect(details).toHaveAttribute("data-surface", "panel");
	await expect(summary.locator(".disclosure-chevron")).toHaveCSS(
		"transform",
		"matrix(0, 1, -1, 0, 0, 0)",
	);
	await summary.focus();
	await summary.press("Enter");
	await expect(summary).toHaveAttribute("aria-expanded", "false");
	await details.evaluate((element) => {
		for (const animation of element.getAnimations({ subtree: true })) {
			animation.finish();
		}
	});
	await expect(details).not.toHaveAttribute("open", "");
	await expect(summary.locator(".disclosure-chevron")).toHaveCSS(
		"transform",
		"matrix(1, 0, 0, 1, 0, 0)",
	);
	await summary.press("Enter");
	await expect(details).toHaveAttribute("open", "");
});

test("the shared styled select supports keyboard navigation and Escape", async ({
	page,
}) => {
	await page.goto("/mix");
	await waitForAppReady(page);
	await openMixGoals(page);

	const preset = page.getByRole("combobox", { name: "Goal preset" });
	const nativePreset = page.locator('select[name="goal-template"]');
	await expect(nativePreset).toHaveValue("");
	await preset.focus();
	await preset.press("ArrowDown");
	await expect(preset).toHaveAttribute("aria-expanded", "true");
	await expect(page.getByRole("option", { name: "Balanced" })).toBeVisible();
	await preset.press("Escape");
	await expect(preset).toHaveAttribute("aria-expanded", "false");
	await expect(preset).toBeFocused();

	await preset.press("ArrowDown");
	await preset.press("ArrowDown");
	await preset.press("Enter");
	await expect(preset).toContainText("Balanced");
	await expect(nativePreset).not.toHaveValue("");
	expect(await nativePreset.locator("option:checked").textContent()).toContain(
		"Balanced",
	);
	await expect(
		page.getByText("Moderate calories, protein, carbs, fiber, and sugar."),
	).toBeVisible();
});

test("a select as wide as its value opens a list wide enough for its other choices @mobile @compatibility", async ({
	page,
}) => {
	await page.goto("/mix");
	await waitForAppReady(page);
	const { goalsSection } = await openMixGoals(page);

	// A goal rule select is only as wide as the rule it shows.
	const rule = goalsSection
		.getByRole("combobox", { name: /^Goal rule for / })
		.first();
	await scrollIntoViewAndSettle(rule);
	await rule.click();
	const list = goalsSection.getByRole("listbox", { name: /^Goal rule for / });
	await expect(list).toBeVisible();
	for (const choice of ["Target", "At least", "At most", "Range"]) {
		await expect(
			list.getByRole("option", { name: choice, exact: true }),
		).toBeVisible();
	}
	const geometry = await rule.evaluate((button) => {
		const listbox = document.getElementById(
			button.getAttribute("aria-controls") ?? "",
		)!;
		return {
			buttonWidth: button.getBoundingClientRect().width,
			listWidth: listbox.getBoundingClientRect().width,
			nameLines: Array.from(
				listbox.querySelectorAll<HTMLElement>(
					'[role="option"] > span:first-child',
				),
				(name) =>
					Math.round(
						name.getBoundingClientRect().height /
							Number.parseFloat(getComputedStyle(name).lineHeight),
					),
			),
		};
	});
	// The list is never narrower than its button and no rule breaks mid-word.
	expect(geometry.listWidth).toBeGreaterThanOrEqual(geometry.buttonWidth);
	expect(geometry.nameLines).toEqual([1, 1, 1, 1]);
	await rule.press("Escape");
	await expect(list).toBeHidden();
});

test("goal presets preserve explicit extras only when requested and survive a new session", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated browser worker owns this durable goal mutation.",
	);

	const originalGoalConfiguration = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	try {
		await page.goto("/mix");
		await waitForAppReady(page);
		const { goalsSection } = await openMixGoals(page);

		await selectGoalPreset(page, "Balanced");
		const balancedPreview = goalsSection.locator(".goal-template-preview");
		await expect(balancedPreview).toContainText(
			"Moderate calories, protein, carbs, fiber, and sugar.",
		);
		const balancedTargetPills = balancedPreview.locator(
			".goal-template-preview__goals .metadata-pill",
		);
		const balancedTargetCount = await balancedTargetPills.count();
		expect(balancedTargetCount).toBeGreaterThan(0);
		for (const targetText of await balancedTargetPills.allTextContents()) {
			expect(targetText).toMatch(/(?:=|≥|≤|–)/);
			expect(targetText).toMatch(/\b(?:kcal|g|mg|mcg|iu)\b/i);
		}
		await goalsSection
			.getByRole("button", { name: "Apply", exact: true })
			.click();
		await expect(balancedPreview).toBeHidden();
		const balancedGoals = await readRenderedMixGoals(goalsSection);
		expect(balancedGoals).toHaveLength(balancedTargetCount);
		for (const goal of balancedGoals) {
			expect(goal.name).not.toBe("");
			expect(goal.rule).toMatch(/^(?:exact|minimum|maximum|range)$/);
			expect(Number(goal.target)).toBeGreaterThanOrEqual(0);
			expect(goal.unit).toMatch(/^(?:kcal|g|mg|mcg|iu)$/i);
		}

		await goalsSection.getByText("Add nutrient", { exact: true }).click();
		const nutrientSearch = goalsSection.getByRole("searchbox", {
			name: "Find a nutrient",
		});
		await nutrientSearch.fill("potassium");
		await goalsSection
			.getByRole("button", { name: /Potassium.*MG/i })
			.first()
			.click();
		const potassiumGoalInput = goalsSection.getByRole("spinbutton", {
			name: /Goal value for Potassium.* in (?:MG|mg)/,
		});
		await potassiumGoalInput.fill("975");
		await expect(potassiumGoalInput).toHaveValue("975");
		await goalsSection.getByRole("button", { name: "Add goal" }).click();
		await expect(
			goalsSection.getByRole("slider", { name: /Set Potassium.* goal/ }),
		).toBeVisible();

		await selectGoalPreset(page, "Low Sugar");
		const keepOtherGoals = goalsSection.getByRole("switch", {
			name: "Keep goals not included in this preset",
		});
		await keepOtherGoals.check();
		await goalsSection
			.getByRole("button", { name: "Apply", exact: true })
			.click();
		await expect(
			goalsSection.getByRole("slider", { name: /Set Potassium.* goal/ }),
		).toBeVisible();

		await selectGoalPreset(page, "Low Sugar");
		await keepOtherGoals.uncheck();
		await goalsSection
			.getByRole("button", { name: "Apply", exact: true })
			.click();
		await expect(
			goalsSection.getByRole("slider", { name: /Set Potassium.* goal/ }),
		).toHaveCount(0);
		const replacementGoals = await readRenderedMixGoals(goalsSection);

		await page.reload();
		await waitForAppReady(page);
		let reopenedGoals = await openMixGoals(page);
		await expect(
			reopenedGoals.goalsSection.getByRole("combobox", {
				name: "Goal preset",
			}),
		).toContainText("Low Sugar");
		expect(await readRenderedMixGoals(reopenedGoals.goalsSection)).toEqual(
			replacementGoals,
		);

		const qaAccount = getLocalQaAccountForWorker(testInfo.parallelIndex);
		await signInLocalQaAccount({
			page,
			email: qaAccount.email,
			nextPath: "/mix",
		});
		reopenedGoals = await openMixGoals(page);
		await expect(
			reopenedGoals.goalsSection.getByRole("combobox", {
				name: "Goal preset",
			}),
		).toContainText("Low Sugar");
		expect(await readRenderedMixGoals(reopenedGoals.goalsSection)).toEqual(
			replacementGoals,
		);

		const persistedGoalConfiguration = await captureLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
		);
		expect(persistedGoalConfiguration.goalTemplateCustomized).toBe(false);
		expect(
			persistedGoalConfiguration.sourceGoalTemplateVersionId,
		).not.toBeNull();
		expect(
			persistedGoalConfiguration.goals.some(
				(goal) => goal.nutrient_id === 1092,
			),
		).toBe(false);
	} finally {
		await restoreLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			originalGoalConfiguration,
		);
	}
});

test("a goal preset saves from the current goals, survives reload and deletes through a confirmation that returns focus", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated browser worker owns this durable goal preset lifecycle.",
	);

	const presetPrefix = "QA Goal Preset Lifecycle";
	const presetName = `${presetPrefix} ${randomUUID().slice(0, 8)}`;
	const originalGoalConfiguration = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	try {
		await deleteLocalQaGoalPresetsByNamePrefix(
			testInfo.parallelIndex,
			presetPrefix,
		);
		await saveLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			persistenceGoals,
		);
		await page.goto("/mix");
		await waitForAppReady(page);
		let { goalsSection } = await openMixGoals(page);
		const savedGoals = await readRenderedMixGoals(goalsSection);
		expect(savedGoals.filter((goal) => goal.rule !== "")).toHaveLength(
			persistenceGoals.length,
		);

		await goalsSection
			.getByRole("button", {
				name: "Save current goals as a preset",
				exact: true,
			})
			.click();
		await expect(page).toHaveURL(/\/mix\/goals\/presets\/save$/);
		const saveDialog = page.getByRole("dialog", { name: "Save goal preset" });
		await saveDialog
			.getByRole("textbox", { name: "Preset name" })
			.fill(presetName);
		await saveDialog
			.getByRole("button", { name: "Save preset", exact: true })
			.click();
		await expect(saveDialog).toBeHidden();
		await expect(page).toHaveURL(/\/mix$/);
		await expect(
			goalsSection.getByRole("combobox", { name: "Goal preset" }),
		).toContainText(presetName);
		expect(await readRenderedMixGoals(goalsSection)).toEqual(savedGoals);

		await page.reload();
		await waitForAppReady(page);
		({ goalsSection } = await openMixGoals(page));
		await expect(
			goalsSection.getByRole("combobox", { name: "Goal preset" }),
		).toContainText(presetName);
		expect(await readRenderedMixGoals(goalsSection)).toEqual(savedGoals);

		await selectGoalPreset(page, "Balanced");
		await selectGoalPreset(page, `${presetName} · Yours`);
		const deletePreset = goalsSection.getByRole("button", {
			name: "Delete preset",
			exact: true,
		});
		const presetPicker = goalsSection.getByRole("combobox", {
			name: "Goal preset",
		});
		const confirmation = page.getByRole("alertdialog", {
			name: "Delete goal preset?",
		});
		await emulateWebKitClickFocus(page);
		await deletePreset.click();
		await expect(page).toHaveURL(/\/mix\/goals\/presets\/[^/]+\/delete$/);
		await expect(confirmation).toContainText(presetName);
		await confirmation
			.getByRole("button", { name: "Cancel", exact: true })
			.click();
		await expect(confirmation).toBeHidden();
		await expect(page).toHaveURL(/\/mix$/);
		await expect(deletePreset).toBeFocused();

		await deletePreset.click();
		await confirmation
			.getByRole("button", { name: "Delete preset", exact: true })
			.click();
		await expect(confirmation).toBeHidden();
		await expect(page).toHaveURL(/\/mix$/);
		await expect(deletePreset).toHaveCount(0);
		await expect(presetPicker).toBeFocused();
		await presetPicker.click();
		await expect(
			page.getByRole("option", { name: "Balanced", exact: true }),
		).toBeVisible();
		await expect(
			page.getByRole("option", {
				name: new RegExp(escapeRegularExpression(presetName)),
			}),
		).toHaveCount(0);
		await page.keyboard.press("Escape");
		expect(await readRenderedMixGoals(goalsSection)).toEqual(savedGoals);
	} finally {
		await deleteLocalQaGoalPresetsByNamePrefix(
			testInfo.parallelIndex,
			presetPrefix,
		);
		await restoreLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			originalGoalConfiguration,
		);
	}
});

test("goal sliders and number inputs stay synchronized", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"A single deterministic browser owns this temporary state mutation.",
	);

	await page.goto("/mix");
	await waitForAppReady(page);
	await openMixGoals(page);

	const slider = page.getByRole("slider", { name: "Set Calories goal" });
	const input = page.getByRole("spinbutton", {
		name: "Goal value for Calories in kcal",
	});
	const originalValue = await slider.inputValue();
	await expect(slider).toHaveAttribute("max", "700");
	await expect(slider).toHaveAttribute(
		"aria-valuetext",
		/=350 kcal goal; .* kcal current/,
	);
	const fillPercent = await slider
		.locator("xpath=..")
		.locator(".range-input__fill")
		.evaluate((element) =>
			Number.parseFloat((element as HTMLElement).style.width),
		);
	expect(fillPercent).toBeGreaterThan(0);
	expect(fillPercent).toBeLessThanOrEqual(100);
	await slider.focus();
	await slider.press("ArrowRight");
	await expect(input).not.toHaveValue(originalValue);
	await expect(slider).toHaveValue(await input.inputValue());
	await slider.press("ArrowLeft");
	await expect(input).toHaveValue(originalValue);
	await expect(slider).toHaveValue(originalValue);

	await input.click();
	await page.keyboard.type("475");
	await expect(input).toHaveValue("475");
	await expect(slider).toHaveValue("475");
	await input.blur();
	await input.fill(originalValue);
	await input.blur();
	await expect(slider).toHaveValue(originalValue);

	const proteinInput = page.getByRole("spinbutton", {
		name: "Goal value for Protein in g",
	});
	const originalProteinValue = await proteinInput.inputValue();
	await proteinInput.click();
	await page.keyboard.type("31");
	await expect(proteinInput).toHaveValue("31");
	await proteinInput.fill(originalProteinValue);
	await proteinInput.blur();
	await expect
		.poll(async () => {
			const configuration = await captureLocalQaMixGoalConfiguration(
				testInfo.parallelIndex,
			);
			return configuration.goals.find((goal) => goal.nutrient_id === 1008)
				?.target_amount;
		})
		.toBe(Number(originalValue));
});

test("closed Mix warnings retain visible severity and open on demand", async ({
	page,
}) => {
	await page.goto("/mix");
	await waitForAppReady(page);
	const warningsSection = page.locator(".mix-warnings");
	const details = warningsSection.locator(":scope > details");
	const summary = details.locator(":scope > summary");
	const initiallyOpen = (await details.getAttribute("open")) !== null;
	if (initiallyOpen) await summary.click();
	await expect(details).not.toHaveAttribute("open", "");
	await expect(details).toHaveAttribute("data-tone", "neutral");
	await expect(warningsSection).toHaveAttribute(
		"data-attention-tone",
		/warning|danger/,
	);
	await expect(summary).toHaveAttribute("aria-expanded", "false");
	await summary.click();
	await expect(details).toHaveAttribute("open", "");
	await summary.click();
	await expect(details).not.toHaveAttribute("open", "");
	await page.reload();
	await waitForAppReady(page);
	const persistedWarningsSection = page.locator(".mix-warnings");
	const persistedDetails = persistedWarningsSection.locator(":scope > details");
	const persistedSummary = persistedDetails.locator(":scope > summary");
	await expect(persistedDetails).not.toHaveAttribute("open", "");
	await expect(persistedWarningsSection).toHaveAttribute(
		"data-attention-tone",
		/warning|danger/,
	);
	await persistedSummary.click();
	await expect(persistedDetails).toHaveAttribute("open", "");
	if (!initiallyOpen) await persistedSummary.click();
});

test("Mix warning severity follows under-target and over-target goal states", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated browser worker owns this temporary goal and Mix state.",
	);

	const originalGoalConfiguration = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	try {
		await saveLocalQaMixState(testInfo.parallelIndex, {
			version: 1,
			selected: [1008, 1003, 1079, 1005, 1004],
			options: [
				{ id: 1008, label: "Calories" },
				{ id: 1003, label: "Protein" },
				{ id: 1079, label: "Dietary Fiber" },
				{ id: 1005, label: "Total Carbohydrates" },
				{ id: 1004, label: "Total Fat" },
			],
			selectedFoodIds: [9200001],
			servingGrams: { 9200001: 0.01 },
			servingQuantities: { 9200001: 0.01 },
			servingUnits: { 9200001: "g" },
		});

		await page.goto("/mix");
		await waitForAppReady(page);
		const { goalsSection } = await openMixGoals(page);
		await selectGoalRule(goalsSection, "Calories", "At least");
		const caloriesGoal = goalsSection.getByRole("spinbutton", {
			name: "Goal value for Calories in kcal",
		});
		await caloriesGoal.fill("350");
		await caloriesGoal.blur();

		let warningsSection = page.locator(".mix-warnings");
		await expect(warningsSection).toHaveAttribute(
			"data-attention-tone",
			"warning",
		);
		await expect(
			warningsSection.locator('[data-warning-id="under-1008"]'),
		).toHaveCount(1);
		await expect(warningsSection.locator('[role="status"]')).not.toContainText(
			"urgent",
		);

		await selectGoalRule(goalsSection, "Calories", "At most");
		await caloriesGoal.fill("0");
		await caloriesGoal.blur();

		warningsSection = page.locator(".mix-warnings");
		await expect(warningsSection).toHaveAttribute(
			"data-attention-tone",
			"danger",
		);
		await expect(
			warningsSection.locator('[data-warning-id="over-1008"]'),
		).toHaveCount(1);
		await expect(warningsSection.locator('[role="status"]')).toContainText(
			"urgent",
		);
		// The page writes each rule change and the Mix draft straight to the
		// database. Wait for the last write to land, then close the page before
		// restoring so no late save can overwrite the restored configuration.
		await expect
			.poll(async () => {
				const persisted = await captureLocalQaMixGoalConfiguration(
					testInfo.parallelIndex,
				);
				return persisted.goals.find((goal) => goal.nutrient_id === 1008);
			})
			.toMatchObject({ goal_type: "maximum", target_amount: 0 });
	} finally {
		if (!page.isClosed()) await page.close();
		await restoreLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			originalGoalConfiguration,
		);
	}
});

test("Mix preference warnings preserve evidence and clear independently", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"The dedicated preference persona is mutated by one deterministic browser.",
	);

	await signInLocalQaAccount({
		page,
		email: "qa-preferences@blendcalc.local",
		nextPath: "/mix",
	});
	const chooser = await openMixSection(page, ".ingredient-chooser");
	const search = chooser.getByRole("searchbox", { name: "Find ingredients" });
	const originalSelectionState = new Map<string, boolean>();
	const conflictCorpus = [
		{
			fdcId: 9200012,
			name: "Ground Beef, 85% Lean, Cooked",
			query: "ground beef",
			expectedExplanation: /vegan|meat|beef/i,
		},
		{
			fdcId: 9200013,
			name: "Shrimp, Cooked",
			query: "shrimp",
			expectedExplanation: /shellfish|vegan/i,
		},
		{
			fdcId: 1890854,
			name: "Creamy Peanut Butter, Peanut Butter",
			query: "creamy peanut butter",
			expectedExplanation: /peanut/i,
		},
		{
			fdcId: 9100003,
			name: "Gochu Jang Hot & Sweet Chili Sauce",
			query: "gochu jang",
			expectedExplanation: /gluten|wheat/i,
		},
		{
			fdcId: 9200003,
			name: "Greek Yogurt, Plain",
			query: "greek yogurt",
			expectedExplanation: /milk|dairy|vegan/i,
		},
	] as const;
	const negativeControl = {
		fdcId: 9200002,
		name: "Banana, Raw",
		query: "banana",
	} as const;
	const completeCorpus = [...conflictCorpus, negativeControl];

	const getSelectionAction = async (name: string, query: string) => {
		await openMixSection(page, ".ingredient-chooser");
		await search.fill(query);
		const action = chooser.getByRole("button", {
			name: new RegExp(
				`^(?:Add|Remove) ${escapeRegularExpression(name)} (?:to|from) this recipe`,
			),
		});
		await expect(action).toHaveCount(1);
		return action;
	};

	try {
		for (const food of completeCorpus) {
			const action = await getSelectionAction(food.name, food.query);
			const selected = (await action.getAttribute("aria-pressed")) === "true";
			originalSelectionState.set(food.name, selected);
			if (selected) {
				await action.click();
				await expect(action).toHaveAttribute("aria-pressed", "false");
			}
		}

		const retainedWarningSelectors: string[] = [];
		for (const food of conflictCorpus) {
			const action = await getSelectionAction(food.name, food.query);
			await action.click();
			await expect(action).toHaveAttribute("aria-pressed", "true");

			const warningsSection = await openMixSection(page, ".mix-warnings");
			const foodWarnings = warningsSection.locator(
				`[data-warning-id^="food-preference-${food.fdcId}-"]`,
			);
			await expect.poll(() => foodWarnings.count()).toBeGreaterThan(0);
			const firstWarning = foodWarnings
				.filter({ hasText: food.expectedExplanation })
				.first();
			await expect(firstWarning).toBeVisible();
			const warningId = await firstWarning.getAttribute("data-warning-id");
			expect(warningId).not.toBeNull();
			retainedWarningSelectors.push(`[data-warning-id="${warningId}"]`);

			await firstWarning.getByRole("button", { name: "Why?" }).click();
			await expect(page).toHaveURL(
				new RegExp(`/mix/warnings/${escapeRegularExpression(warningId!)}$`),
			);
			const explanation = page.getByRole("dialog", { name: food.name });
			await expect(explanation).toBeVisible();
			await expect(explanation).toContainText(food.expectedExplanation);
			await explanation
				.getByRole("button", { name: `Close ${food.name}` })
				.click();
			await expect(page).toHaveURL(/\/mix$/);

			for (const selector of retainedWarningSelectors) {
				await expect(page.locator(selector)).toHaveCount(1);
			}
		}

		const bananaAction = await getSelectionAction(
			negativeControl.name,
			negativeControl.query,
		);
		await bananaAction.click();
		await expect(bananaAction).toHaveAttribute("aria-pressed", "true");
		await expect(
			page.locator(
				`[data-warning-id^="food-preference-${negativeControl.fdcId}-"]`,
			),
		).toHaveCount(0);
		for (const selector of retainedWarningSelectors) {
			await expect(page.locator(selector)).toHaveCount(1);
		}

		for (const [index, food] of conflictCorpus.entries()) {
			const action = await getSelectionAction(food.name, food.query);
			await action.click();
			await expect(action).toHaveAttribute("aria-pressed", "false");
			await expect(
				page.locator(`[data-warning-id^="food-preference-${food.fdcId}-"]`),
			).toHaveCount(0);
			for (const selector of retainedWarningSelectors.slice(index + 1)) {
				await expect(page.locator(selector)).toHaveCount(1);
			}
		}
	} finally {
		for (const food of completeCorpus) {
			const originalSelected = originalSelectionState.get(food.name);
			if (originalSelected === undefined || page.isClosed()) continue;
			const action = await getSelectionAction(food.name, food.query);
			const selected = (await action.getAttribute("aria-pressed")) === "true";
			if (selected !== originalSelected) await action.click();
		}
	}
});

test("Mix shows the official recall notice on a recalled ingredient card as soon as it is added", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"The dedicated preference persona is mutated by one deterministic browser.",
	);

	await signInLocalQaAccount({
		page,
		email: "qa-preferences@blendcalc.local",
		nextPath: "/mix",
	});
	const chooser = await openMixSection(page, ".ingredient-chooser");
	const search = chooser.getByRole("searchbox", { name: "Find ingredients" });
	await search.fill("iceberg");
	const option = chooser
		.locator('.mix-ingredient-option[data-warning-tone="danger"]')
		.filter({ hasText: /iceberg/i })
		.first();
	await expect(option).toBeVisible();
	const foodName = (await option.locator("strong").textContent())?.trim() ?? "";
	expect(foodName).not.toBe("");
	const selectionAction = option.locator(".mix-ingredient-option__select");
	const originallySelected =
		(await selectionAction.getAttribute("aria-pressed")) === "true";
	const setSelected = async (selected: boolean) => {
		await openMixSection(page, ".ingredient-chooser");
		await search.fill("iceberg");
		if (
			((await selectionAction.getAttribute("aria-pressed")) === "true") !==
			selected
		) {
			await selectionAction.click();
		}
		await expect(selectionAction).toHaveAttribute(
			"aria-pressed",
			String(selected),
		);
	};

	try {
		await setSelected(false);
		await setSelected(true);

		const selectedPanel = await openMixSection(
			page,
			".selected-ingredients-panel",
		);
		const card = selectedPanel
			.locator('.mix-ingredient-amount-card[data-warning-tone="danger"]')
			.filter({
				has: page.getByRole("heading", { name: foodName, exact: true }),
			});
		await expect(card).toHaveCount(1);
		const notice = card.getByRole("region", {
			name: "Official food safety alerts",
		});
		await expect(notice).toBeVisible();
		await expect(notice).toContainText("Check your package");
		await expect(notice).toContainText(
			"This product may be part of an active recall. Check the affected package details before using it.",
		);
		await expect(
			card.getByRole("button", {
				name: new RegExp(
					`^Show .*details for ${escapeRegularExpression(foodName)}$`,
				),
			}),
		).toHaveAttribute("aria-expanded", "false");
		await expect(page.locator(".secondary-delight-message")).toHaveCount(0);

		const detailsAction = notice.getByRole("button", {
			name: "View recall details",
		});
		await detailsAction.click();
		await expect(page).toHaveURL(/\/mix\/ingredients\/-?\d+\/recall-notice$/);
		const sheet = page.getByRole("dialog", { name: "Official safety notice" });
		await expect(sheet).toBeVisible();
		await expect(sheet).toContainText("Possible Cyclospora contamination");
		await expect(sheet).toContainText("Taylor Fresh Foods");
		await expect(
			sheet.getByRole("link", { name: "Read the official notice" }),
		).toHaveAttribute("href", /fda\.gov/);
		await page.keyboard.press("Escape");
		await expect(sheet).toBeHidden();
		await expect(page).toHaveURL(/\/mix$/);
		await expect(detailsAction).toBeFocused();

		await detailsAction.click();
		await expect(page).toHaveURL(/\/mix\/ingredients\/-?\d+\/recall-notice$/);
		await page.goBack();
		await expect(sheet).toBeHidden();
		await expect(page).toHaveURL(/\/mix$/);
		await expect(card).toHaveCount(1);
	} finally {
		await setSelected(originallySelected);
	}
});

test("an empty inventory Mix links to Ingredients from its inline chooser", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"This authoritative empty-state workflow temporarily clears one local QA account; the deterministic layout contract needs one browser owner rather than concurrent database mutation.",
	);
	const originalConfiguration = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	const originalIngredientLists = await captureAndClearLocalQaIngredientLists(
		testInfo.parallelIndex,
	);
	try {
		const originalMixState =
			typeof originalConfiguration.mixState === "object" &&
			originalConfiguration.mixState !== null &&
			!Array.isArray(originalConfiguration.mixState)
				? (originalConfiguration.mixState as Record<string, Json | undefined>)
				: {};
		await saveLocalQaMixState(testInfo.parallelIndex, {
			...originalMixState,
			foods: [],
			selectedFoodIds: [],
			servingGrams: {},
			servingQuantities: {},
			servingUnits: {},
		});
		await page.goto("/mix");
		await waitForAppReady(page);

		await expect(page.locator("#mix-add-ingredients-title")).toHaveCount(0);
		await expect(
			page.getByRole("region", { name: "Add ingredients", exact: true }),
		).toBeVisible();
		await expect(page.locator(".selected-ingredients-panel")).toHaveCount(0);
		await expect(page.getByText("No ingredients selected")).toHaveCount(0);
		await page
			.locator(".mix-entry-actions")
			.getByRole("button", { name: "Add ingredient", exact: true })
			.click();
		await expect(page).toHaveURL(/\/mix$/);
		const chooser = page.locator(".ingredient-chooser");
		await expect(chooser.locator(":scope > details")).toHaveAttribute(
			"open",
			"",
		);
		await expect(
			page.getByRole("dialog", { name: "Add ingredients", exact: true }),
		).toHaveCount(0);
		await expect(
			chooser.getByRole("tab", { name: "Search foods", exact: true }),
		).toHaveCount(0);
		await expect(
			chooser.getByRole("combobox", { name: "Search ingredients" }),
		).toHaveCount(0);
		await chooser.getByRole("link", { name: /ingredients/i }).click();
		await expect(page).toHaveURL(/\/ingredients\/fridge$/);
	} finally {
		if (!page.isClosed()) await page.close();
		await Promise.all([
			restoreLocalQaMixGoalConfiguration(
				testInfo.parallelIndex,
				originalConfiguration,
			),
			restoreLocalQaIngredientLists(
				testInfo.parallelIndex,
				originalIngredientLists,
			),
		]);
	}
});

for (const viewport of [
	{ width: 1205, height: 900 },
	{ width: 390, height: 844 },
]) {
	test(`an opened saved Mix supports add, edit, save and reopen at ${viewport.width}px`, async ({
		page,
	}, info) => {
		test.skip(
			info.project.name !== "desktop-chromium",
			"One worker owns this saved-recipe draft and preference fixture.",
		);
		const originalDraft = await captureLocalQaMixGoalConfiguration(
			info.parallelIndex,
		);
		const originalSections = await captureLocalQaMixSectionPreferences(
			info.parallelIndex,
		);
		const originalInventory = await captureLocalQaIngredientLists(
			info.parallelIndex,
		);
		const recipeName = "QA Morning Green";
		const copyPrefix = `QA Saved Mix Continuity ${viewport.width}`;
		const copyName = `${copyPrefix} copy`;
		const originalRecipe = await readLocalQaSavedRecipesByNamePrefix(
			info.parallelIndex,
			recipeName,
		);
		expect(originalRecipe).toHaveLength(1);
		try {
			await deleteLocalQaSavedRecipesByNamePrefix(
				info.parallelIndex,
				copyPrefix,
			);
			await page.setViewportSize(viewport);
			await page.goto("/saved");
			await waitForAppReady(page);
			await openSavedRecipeInMix(page, recipeName);
			await expect(page.locator(".mix-header")).toContainText(recipeName);
			const add = page
				.locator(".mix-header")
				.getByRole("button", { name: "Add ingredient", exact: true });
			await expect(add).toBeVisible();
			await expect(add).toBeEnabled();
			await expect(add).toBeInViewport();
			const openedDraft = await captureLocalQaMixGoalConfiguration(
				info.parallelIndex,
			);
			const openedState = openedDraft.mixState as { selectedFoodIds: number[] };
			const originalFoodIds = [...openedState.selectedFoodIds];
			expect(originalFoodIds.length).toBeGreaterThan(0);
			const editingInventory = await captureLocalQaIngredientLists(
				info.parallelIndex,
			);
			const extraIngredient = editingInventory
				.map((item) => ({ ...item, food: item.food as unknown as FoodItem }))
				.find(
					(item) =>
						!originalFoodIds.includes(item.fdc_id) &&
						item.food.foodNutrients.some(
							(nutrient) => nutrient.nutrientId === 1008 && nutrient.value > 0,
						),
				);
			expect(
				extraIngredient,
				"The maintained inventory needs an additional food with reported calories",
			).toBeDefined();
			if (!extraIngredient)
				throw new Error("No additional inventory ingredient is available.");
			const foodName = extraIngredient.food.description;
			const nutrition = page
				.getByRole("complementary", {
					name: /^(?:Recipe summary|Live nutrition overview)$/,
				})
				.filter({ visible: true })
				.first();
			await nutrition
				.getByText("Servings and nutrition choices", { exact: true })
				.click();
			await nutrition
				.getByRole("tab", { name: "Whole recipe", exact: true })
				.click();
			await nutrition
				.getByText("Servings and nutrition choices", { exact: true })
				.click();
			const readCalories = async () => {
				const text = await nutrition
					.locator(".mix-summary__nutrients > div")
					.filter({ has: page.getByText("Calories", { exact: true }) })
					.locator("dd")
					.innerText();
				const amount = Number(text.match(/[\d,.]+/)?.[0].replaceAll(",", ""));
				expect(
					Number.isFinite(amount),
					`Expected reported calories: ${text}`,
				).toBe(true);
				return amount;
			};
			const caloriesBefore = await readCalories();
			const recipeScroll = page.locator(".mix-page");
			await recipeScroll.evaluate((element) => {
				element.scrollTop = element.scrollHeight;
			});
			await expect
				.poll(() => recipeScroll.evaluate((element) => element.scrollTop))
				.toBeGreaterThan(0);
			await expect(add).toBeInViewport();
			await add.click();
			await expect(page).toHaveURL(/\/mix$/);
			const chooser = await openMixSection(page, ".ingredient-chooser");
			await expect(
				page.getByRole("dialog", { name: "Add ingredients", exact: true }),
			).toHaveCount(0);
			await expect(
				chooser.getByRole("tab", { name: "Search foods", exact: true }),
			).toHaveCount(0);
			await chooser
				.getByRole("tab", {
					name:
						extraIngredient.list_type === "fridge"
							? /^Fridge\b/
							: /^Shopping List\b/,
				})
				.click();
			await chooser
				.getByRole("searchbox", { name: "Find ingredients", exact: true })
				.fill(foodName);
			const addResult = chooser.getByRole("button", {
				name: new RegExp(
					`^(?:Add|Remove) ${escapeRegularExpression(foodName)} (?:to|from) this recipe(?:\\. Warning:.*)?$`,
				),
			});
			await expect(addResult).toBeEnabled();
			await expect(addResult).toHaveAttribute("aria-pressed", "false");
			await addResult.click();
			await expect(addResult).toHaveAttribute("aria-pressed", "true");
			await expect(chooser).toBeVisible();
			expect(await captureLocalQaIngredientLists(info.parallelIndex)).toEqual(
				editingInventory,
			);
			await expect(nutrition).toContainText(
				`${originalFoodIds.length + 1} ingredients`,
			);
			await expect.poll(readCalories).toBeGreaterThan(caloriesBefore);
			await expect(page.locator(".mix-header")).toContainText(recipeName);
			await expect
				.poll(async () => {
					const current = await captureLocalQaMixGoalConfiguration(
						info.parallelIndex,
					);
					return (current.mixState as { selectedFoodIds: number[] })
						.selectedFoodIds.length;
				})
				.toBe(originalFoodIds.length + 1);
			const addedDraft = await captureLocalQaMixGoalConfiguration(
				info.parallelIndex,
			);
			const addedIds = (addedDraft.mixState as { selectedFoodIds: number[] })
				.selectedFoodIds;
			const newIds = addedIds.filter((id) => !originalFoodIds.includes(id));
			expect(newIds).toHaveLength(1);
			const addedFoodId = newIds[0];
			expect(addedFoodId).toBe(extraIngredient.fdc_id);
			await expect(page).toHaveURL(/\/mix$/);
			const selected = await openMixSection(
				page,
				".selected-ingredients-panel",
			);
			await selected
				.getByRole("searchbox", {
					name: "Find selected ingredients",
					exact: true,
				})
				.fill(foodName);
			const quantity = selected.getByRole("spinbutton", {
				name: `Quantity for ${foodName}`,
				exact: true,
			});
			await expect(quantity).toBeEditable();
			const nextQuantity = Number(await quantity.inputValue()) + 25;
			await quantity.fill(String(nextQuantity));
			await quantity.blur();
			await expect(quantity).toHaveValue(String(nextQuantity));
			await expect
				.poll(async () => {
					const current = await captureLocalQaMixGoalConfiguration(
						info.parallelIndex,
					);
					const state = current.mixState as {
						selectedFoodIds: number[];
						servingQuantities: Record<number, number>;
					};
					return {
						ids: state.selectedFoodIds,
						quantity: state.servingQuantities[addedFoodId],
					};
				})
				.toEqual({
					ids: [...originalFoodIds, addedFoodId],
					quantity: nextQuantity,
				});
			expect(
				await readLocalQaSavedRecipesByNamePrefix(
					info.parallelIndex,
					recipeName,
				),
			).toEqual(originalRecipe);

			await mixHeaderSaveButton(page).click();
			const save = page.getByRole("dialog", {
				name: "Review & Save Recipe",
				exact: true,
			});
			await save.getByLabel("Recipe name", { exact: true }).fill(copyName);
			await save
				.getByRole("button", { name: "Save as New", exact: true })
				.click();
			await expect(save).toBeHidden();
			await expect
				.poll(
					async () =>
						(
							await readLocalQaSavedRecipesByNamePrefix(
								info.parallelIndex,
								copyPrefix,
							)
						).length,
				)
				.toBe(1);
			expect(
				await readLocalQaSavedRecipesByNamePrefix(
					info.parallelIndex,
					recipeName,
				),
			).toEqual(originalRecipe);
			await page.goto("/saved");
			await waitForAppReady(page);
			await openSavedRecipeInMix(page, copyName);
			await expect(page.locator(".mix-header")).toContainText(copyName);
			await expect(add).toBeInViewport();
			const reopened = await openMixSection(
				page,
				".selected-ingredients-panel",
			);
			await reopened
				.getByRole("searchbox", {
					name: "Find selected ingredients",
					exact: true,
				})
				.fill(foodName);
			const reopenedAmount = reopened.getByRole("spinbutton", {
				name: `Quantity for ${foodName}`,
				exact: true,
			});
			await expect(reopenedAmount).toHaveValue(String(nextQuantity));
			await expect(reopenedAmount).toBeEditable();
			await reopenedAmount.scrollIntoViewIfNeeded();
			await expect(reopenedAmount).toBeInViewport();
			const reopenedDraft = await captureLocalQaMixGoalConfiguration(
				info.parallelIndex,
			);
			expect(
				(reopenedDraft.mixState as { selectedFoodIds: number[] })
					.selectedFoodIds,
			).toEqual([...originalFoodIds, addedFoodId]);
			expect(await captureLocalQaIngredientLists(info.parallelIndex)).toEqual(
				editingInventory,
			);
			await page.screenshot({
				path: info.outputPath(
					`saved-Mix-add-edit-save-reopen-${viewport.width}.png`,
				),
				animations: "disabled",
			});
		} finally {
			try {
				try {
					if (!page.isClosed()) await page.close();
				} finally {
					await deleteLocalQaSavedRecipesByNamePrefix(
						info.parallelIndex,
						copyPrefix,
					);
				}
			} finally {
				try {
					await restoreLocalQaMixGoalConfiguration(
						info.parallelIndex,
						originalDraft,
					);
				} finally {
					try {
						await restoreLocalQaMixSectionPreferences(
							info.parallelIndex,
							originalSections,
						);
					} finally {
						try {
							await captureAndClearLocalQaIngredientLists(info.parallelIndex);
						} finally {
							await restoreLocalQaIngredientLists(
								info.parallelIndex,
								originalInventory,
							);
						}
					}
				}
			}
		}
	});
}

test("selected lists hand scrolling to Mix while the inline chooser appends results", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name.startsWith("mobile-"),
		"Playwright's emulated phone projects cannot prove native touch scroll chaining; physical iOS Safari and Android Chrome own this gesture.",
	);
	await page.goto("/mix");
	await waitForAppReady(page);

	const selectedSection = await openMixSection(
		page,
		".selected-ingredients-panel",
	);
	await expectInnerListScrollPassesToMixPage({
		page,
		list: selectedSection.locator(".selected-ingredient-cards"),
		itemSelector: ".mix-ingredient-amount-card",
		loadMoreLabel: "Load more selected ingredients",
	});
	const wheelCorpus = await selectedSection
		.locator(".selected-ingredient-cards")
		.evaluate((list) => {
			const pane = list.closest<HTMLElement>(".mix-page")!;
			const original = { inner: list.scrollTop, outer: pane.scrollTop };
			const innerMax = list.scrollHeight - list.clientHeight,
				outerMax = pane.scrollHeight - pane.clientHeight;
			const outerStart = Math.min(100, outerMax / 2);
			const results: {
				name: string;
				actual: number;
				expected: number;
				prevented: boolean;
				expectedPrevented: boolean;
			}[] = [];
			const run = (
				name: string,
				inner: number,
				outer: number,
				options: WheelEventInit,
				expectedDelta: number,
				expectedPrevented: boolean,
				target: Element = list,
			) => {
				list.scrollTop = inner;
				pane.scrollTop = outer;
				const before = pane.scrollTop;
				const event = new WheelEvent("wheel", {
					bubbles: true,
					cancelable: true,
					deltaY: 120,
					...options,
				});
				target.dispatchEvent(event);
				results.push({
					name,
					actual: pane.scrollTop,
					expected: Math.max(0, Math.min(outerMax, before + expectedDelta)),
					prevented: event.defaultPrevented,
					expectedPrevented,
				});
			};
			try {
				run("bottom", innerMax, outerStart, {}, 120, true);
				run("fractional bottom", innerMax - 0.5, outerStart, {}, 120, true);
				run("top", 0, outerStart, { deltaY: -60 }, -60, true);
				run(
					"clamped outer",
					innerMax,
					Math.max(0, outerMax - 20),
					{},
					120,
					true,
				);
				const styles = getComputedStyle(list);
				const line =
					Number.parseFloat(styles.lineHeight) ||
					Number.parseFloat(styles.fontSize);
				run(
					"line units",
					innerMax,
					outerStart,
					{ deltaMode: 1, deltaY: 3 },
					line * 3,
					true,
				);
				run(
					"page units",
					innerMax,
					outerStart,
					{ deltaMode: 2, deltaY: 1 },
					list.clientHeight,
					true,
				);
				run("inner scrolling", innerMax / 2, outerStart, {}, 0, false);
				run("outer bottom", innerMax, outerMax, {}, 0, false);
				run("outer top", 0, 0, { deltaY: -60 }, 0, false);
				for (const [name, options] of Object.entries({
					ctrl: { ctrlKey: true },
					meta: { metaKey: true },
					shift: { shiftKey: true },
					horizontal: { deltaX: 140 },
					noncancelable: { cancelable: false },
				}))
					run(name, innerMax, outerStart, options, 0, false);
				const handled = (event: Event) => event.preventDefault();
				list.addEventListener("wheel", handled, { capture: true, once: true });
				run("already handled", innerMax, outerStart, {}, 0, true);
				const input =
					list.querySelector<HTMLInputElement>("input[type=number]")!;
				input.focus();
				run("focused amount", innerMax, outerStart, {}, 0, false, input);
				input.blur();
				for (const role of ["listbox", "dialog"]) {
					const overlay = document.createElement("div");
					overlay.setAttribute("role", role);
					list.append(overlay);
					try {
						run(role, innerMax, outerStart, {}, 0, false, overlay);
					} finally {
						overlay.remove();
					}
				}
				return { innerMax, outerMax, results };
			} finally {
				list.scrollTop = original.inner;
				pane.scrollTop = original.outer;
			}
		});
	expect(wheelCorpus.innerMax).toBeGreaterThan(2);
	expect(wheelCorpus.outerMax).toBeGreaterThan(20);
	for (const result of wheelCorpus.results) {
		// WebKit stores whole-pixel scroll offsets, so a fractional line delta may land
		// up to one pixel short of the computed target in that engine.
		expect(Math.abs(result.actual - result.expected), result.name).toBeLessThan(
			1,
		);
		expect(result.prevented, result.name).toBe(result.expectedPrevented);
	}

	const chooser = await openMixSection(page, ".ingredient-chooser");
	const loadMore = chooser.getByRole("button", {
		name: "Load more ingredients",
	});
	await loadMore.scrollIntoViewIfNeeded();
	const originalScroll = await page
		.locator(".mix-page")
		.evaluate((element) => element.scrollTop);
	const before = await chooser.locator(".mix-ingredient-option").count();
	await loadMore.click();
	await expect
		.poll(() => chooser.locator(".mix-ingredient-option").count())
		.toBeGreaterThan(before);
	await expect(chooser).toBeVisible();
	await expect(page).toHaveURL(/\/mix$/);
	expect(
		await page.locator(".mix-page").evaluate((element) => element.scrollTop),
	).toBe(originalScroll);
});

test("selected ingredients progressively load and can be filtered", async ({
	page,
}) => {
	await page.goto("/mix");
	await waitForAppReady(page);

	const selectedSection = page.locator(".selected-ingredients-panel");
	const details = selectedSection.locator(":scope > details");
	if ((await details.getAttribute("open")) === null) {
		await details.locator(":scope > summary").click();
	}
	await selectedSection.evaluate(async (element) => {
		await Promise.all(
			element
				.getAnimations({ subtree: true })
				.map((animation) => animation.finished.catch(() => undefined)),
		);
	});

	const cards = selectedSection.locator(".mix-ingredient-amount-card");
	const initialCardCount = await cards.count();
	const loadMore = selectedSection.getByRole("button", {
		name: "Load more selected ingredients",
	});
	await expect(loadMore).toBeVisible();
	await expect(loadMore).toBeEnabled();
	await loadMore.click();
	await expect.poll(() => cards.count()).toBeGreaterThan(initialCardCount);

	const search = selectedSection.getByRole("searchbox", {
		name: "Find selected ingredients",
	});
	await search.fill("Mango");
	await expect(selectedSection.getByText(/1 of 10 selected/i)).toBeVisible();
	await expect(cards).toHaveCount(1);
});

test("the reusable segmented control switches Mix ingredient sources by pointer and keyboard", async ({
	page,
}) => {
	await page.goto("/mix");
	await waitForAppReady(page);

	const chooser = await openMixSection(page, ".ingredient-chooser");
	const fridgeTab = chooser.getByRole("tab", { name: /Fridge/ });
	const shoppingTab = chooser.getByRole("tab", { name: /Shopping List/ });
	await expect(fridgeTab).toHaveAttribute("aria-selected", "true");
	await shoppingTab.click();
	await expect(shoppingTab).toHaveAttribute("aria-selected", "true");
	await shoppingTab.focus();
	await shoppingTab.press("ArrowLeft");
	await expect(fridgeTab).toHaveAttribute("aria-selected", "true");
});

test("Mix ingredient chooser preserves selection across search, sorting, pagination, and every card hit area", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"A single deterministic browser owns this temporary recipe-state mutation.",
	);

	await page.goto("/mix");
	await waitForAppReady(page);
	const chooser = page.locator(".ingredient-chooser");

	const selectedSection = page.locator(".selected-ingredients-panel");
	const selectedDetails = selectedSection.locator(":scope > details");
	if ((await selectedDetails.getAttribute("open")) === null) {
		await selectedDetails.locator(":scope > summary").click();
	}

	await openMixSection(page, ".ingredient-chooser");
	const chooserSearch = chooser.getByRole("searchbox", {
		name: "Find ingredients",
	});
	const selectedSearch = selectedSection.getByRole("searchbox", {
		name: "Find selected ingredients",
	});
	const selectionCorpus = [
		{ query: "spinach", name: "Spinach, Raw" },
		{ query: "beef", name: "Beef" },
		{ query: "strawberry", name: "Strawberry Jelly, Strawberry" },
	];

	for (const { query, name } of selectionCorpus) {
		await chooserSearch.fill(query);
		const selectionAction = chooser.getByRole("button", {
			name: new RegExp(
				`^(?:Add|Remove) ${escapeRegularExpression(name)} (?:to|from) this recipe`,
			),
		});
		const card = selectionAction.locator("..");
		await expect(card).toHaveCount(1);
		const originalSelected =
			(await selectionAction.getAttribute("aria-pressed")) === "true";
		const expectSynchronizedSelection = async (selected: boolean) => {
			await expect(selectionAction).toHaveAttribute(
				"aria-pressed",
				String(selected),
			);

			await selectedSearch.fill(name);
			await expect(
				selectedSection.getByRole("spinbutton", {
					name: `Quantity for ${name}`,
				}),
			).toHaveCount(selected ? 1 : 0);
			await openMixSection(page, ".ingredient-chooser");
			await chooserSearch.fill(query);
		};

		await card.scrollIntoViewIfNeeded();
		const nameBounds = await card
			.getByText(name, { exact: true })
			.boundingBox();
		expect(nameBounds).not.toBeNull();
		await page.mouse.click(
			nameBounds!.x + nameBounds!.width / 2,
			nameBounds!.y + nameBounds!.height / 2,
		);
		await expectSynchronizedSelection(!originalSelected);

		await card.scrollIntoViewIfNeeded();
		const cardBounds = await card.boundingBox();
		expect(cardBounds).not.toBeNull();
		await page.mouse.click(
			cardBounds!.x + cardBounds!.width * 0.72,
			cardBounds!.y + cardBounds!.height * 0.82,
		);
		await expectSynchronizedSelection(originalSelected);

		await card.scrollIntoViewIfNeeded();
		const selectionIndicatorBounds = await card
			.locator(".mix-ingredient-option__select-status")
			.boundingBox();
		expect(selectionIndicatorBounds).not.toBeNull();
		await page.mouse.click(
			selectionIndicatorBounds!.x + selectionIndicatorBounds!.width / 2,
			selectionIndicatorBounds!.y + selectionIndicatorBounds!.height / 2,
		);
		await expectSynchronizedSelection(!originalSelected);

		await selectionAction.scrollIntoViewIfNeeded();
		await selectionAction.click();
		await expectSynchronizedSelection(originalSelected);
	}

	await selectedSearch.fill("");
	await openMixSection(page, ".ingredient-chooser");
	await chooserSearch.fill("");

	const originalSelectedCount = Number.parseInt(
		(await chooser.locator(".result-count").textContent())?.match(
			/(\d+) selected/,
		)?.[1] ?? "-1",
		10,
	);
	expect(originalSelectedCount).toBeGreaterThan(0);
	await chooser
		.getByRole("button", { name: "Filter and sort ingredients" })
		.click();
	await expect(page).toHaveURL(/\/mix\/ingredients\/filters$/);
	let filterSheet = page.getByRole("dialog", {
		name: "Filter and sort ingredients",
	});
	await expect(
		filterSheet.getByRole("button", { name: "Warnings" }),
	).toBeVisible();
	await expect(
		filterSheet.getByRole("button", { name: "Active recalls" }),
	).toBeVisible();
	await filterSheet.getByRole("button", { name: "Selected only" }).click();
	await filterSheet.getByRole("button", { name: "A → Z" }).click();
	// Choices apply at once; the sheet stays open until it is closed.
	await filterSheet.getByRole("button", { name: "Close sheet" }).click();
	await expect(page).toHaveURL(/\/mix$/);
	const visibleSelectedCardCount = await chooser
		.locator(".mix-ingredient-option")
		.count();
	expect(visibleSelectedCardCount).toBeGreaterThan(0);
	expect(visibleSelectedCardCount).toBeLessThanOrEqual(originalSelectedCount);
	for (const selectedCardAction of await chooser
		.locator(".mix-ingredient-option__select")
		.all()) {
		await expect(selectedCardAction).toHaveAttribute("aria-pressed", "true");
	}
	await expect(chooser.locator(".result-count")).toContainText(
		`${originalSelectedCount} selected`,
	);

	await chooser
		.getByRole("button", { name: "Filter and sort ingredients" })
		.click();
	filterSheet = page.getByRole("dialog", {
		name: "Filter and sort ingredients",
	});
	await filterSheet.getByRole("button", { name: "All ingredients" }).click();
	await expect(
		filterSheet.getByRole("button", { name: "A → Z" }),
	).toHaveAttribute("aria-pressed", "true");
	await filterSheet.getByRole("button", { name: "Close sheet" }).click();
	await expect(page).toHaveURL(/\/mix$/);

	const chooserCards = chooser.locator(".mix-ingredient-option");
	const firstPageNames = await chooserCards
		.locator(".mix-ingredient-option__copy strong")
		.allTextContents();
	expect(firstPageNames.length).toBeGreaterThan(1);
	expect(firstPageNames).toEqual(
		[...firstPageNames].sort((first, second) => first.localeCompare(second)),
	);
	const firstPageCardIds = await chooserCards.evaluateAll((cards) =>
		cards.map((card) =>
			card.querySelector("button")?.getAttribute("aria-label"),
		),
	);
	const loadMore = chooser.getByRole("button", {
		name: "Load more ingredients",
	});
	await expect(loadMore).toBeVisible();
	await loadMore.click();
	await expect
		.poll(() => chooserCards.count())
		.toBeGreaterThan(firstPageNames.length);
	await expect
		.poll(() =>
			chooserCards.evaluateAll(
				(cards, originalCardCount) =>
					cards
						.slice(0, originalCardCount)
						.map((card) =>
							card.querySelector("button")?.getAttribute("aria-label"),
						),
				firstPageCardIds.length,
			),
		)
		.toEqual(firstPageCardIds);
	await expect(chooser.locator(".result-count")).toContainText(
		`${originalSelectedCount} selected`,
	);

	await chooser.getByRole("tab", { name: /Shopping List/ }).click();
	await expect(
		chooser.getByRole("tab", { name: /Shopping List/ }),
	).toHaveAttribute("aria-selected", "true");
	await chooserSearch.fill("broccoli");
	const shoppingSelection = chooser.getByRole("button", {
		name: /^(?:Add|Remove) Broccoli (?:to|from) this recipe/,
	});
	const shoppingCard = shoppingSelection.locator("..");
	await expect(shoppingCard).toHaveCount(1);
	const shoppingOriginallySelected =
		(await shoppingSelection.getAttribute("aria-pressed")) === "true";
	const shoppingNameBounds = await shoppingCard
		.getByText("Broccoli", { exact: true })
		.boundingBox();
	expect(shoppingNameBounds).not.toBeNull();
	await page.mouse.click(
		shoppingNameBounds!.x + shoppingNameBounds!.width / 2,
		shoppingNameBounds!.y + shoppingNameBounds!.height / 2,
	);
	await expect(shoppingSelection).toHaveAttribute(
		"aria-pressed",
		String(!shoppingOriginallySelected),
	);
	await shoppingSelection.click();
	await expect(shoppingSelection).toHaveAttribute(
		"aria-pressed",
		String(shoppingOriginallySelected),
	);
});

test(
	"compact Mix chooser cards keep long names clear of the selection control",
	{ tag: "@mobile" },
	async ({ page }, testInfo) => {
		test.skip(
			!testInfo.project.name.startsWith("mobile-"),
			"Compact geometry is owned by phone-layout projects.",
		);

		await page.goto("/mix");
		await waitForAppReady(page);
		const chooser = await openMixSection(page, ".ingredient-chooser");
		const details = chooser.locator(":scope > details");
		if ((await details.getAttribute("open")) === null) {
			await details.locator(":scope > summary").click();
		}
		await chooser
			.getByRole("searchbox", { name: "Find ingredients" })
			.fill("strawberry");
		const card = chooser
			.getByRole("button", {
				name: /^(?:Add|Remove) Strawberry Jelly, Strawberry (?:to|from) this recipe/,
			})
			.locator("..");
		await expect(card).toHaveCount(1);
		const [copyBounds, indicatorBounds] = await Promise.all([
			card.locator(".mix-ingredient-option__copy").boundingBox(),
			card.locator(".mix-ingredient-option__select-status").boundingBox(),
		]);
		expect(copyBounds).not.toBeNull();
		expect(indicatorBounds).not.toBeNull();
		expect(copyBounds!.x + copyBounds!.width).toBeLessThanOrEqual(
			indicatorBounds!.x,
		);
		await expect(card.getByText("Custom", { exact: true })).toHaveCount(0);
		await expect(card.locator(".ingredient-category-badge")).toHaveCount(0);
	},
);

test("selected ingredient amount typing and controls change once and restore the original value", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"A single deterministic browser owns this temporary recipe-state mutation.",
	);

	await page.goto("/mix");
	await waitForAppReady(page);
	const selectedSection = page.locator(".selected-ingredients-panel");
	const details = selectedSection.locator(":scope > details");
	if ((await details.getAttribute("open")) === null) {
		await details.locator(":scope > summary").click();
	}
	await selectedSection
		.getByRole("searchbox", { name: "Find selected ingredients" })
		.fill("Mango");
	const quantity = selectedSection.getByRole("spinbutton", {
		name: "Quantity for Mango, Raw",
	});
	const originalValue = await quantity.inputValue();
	await selectedSection
		.getByRole("searchbox", { name: "Find selected ingredients" })
		.fill("");
	const representativeQuantityInputs = selectedSection.locator(
		".mix-ingredient-amount-card__quantity-input",
	);
	expect(await representativeQuantityInputs.count()).toBeGreaterThanOrEqual(2);
	for (const [index, replacementValue] of ["37.5", "42.25"].entries()) {
		const representativeInput = representativeQuantityInputs.nth(index);
		const representativeOriginalValue = await representativeInput.inputValue();
		await representativeInput.click();
		await page.keyboard.type(replacementValue);
		await expect(representativeInput).toHaveValue(replacementValue);
		await representativeInput.fill(representativeOriginalValue);
		await representativeInput.blur();
	}
	await selectedSection
		.getByRole("searchbox", { name: "Find selected ingredients" })
		.fill("Mango");
	await selectedSection
		.getByRole("button", { name: "Use more Mango, Raw" })
		.click();
	await expect(quantity).not.toHaveValue(originalValue);
	await selectedSection
		.getByRole("button", { name: "Use less Mango, Raw" })
		.click();
	await expect(quantity).toHaveValue(originalValue);
});

test("recipe-only ingredient menus save to Fridge and Shopping without changing the Mix", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated browser worker owns this list and Mix fixture.",
	);
	const originalMix = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	const originalSections = await captureLocalQaMixSectionPreferences(
		testInfo.parallelIndex,
	);
	const originalLists = await captureAndClearLocalQaIngredientLists(
		testInfo.parallelIndex,
	);
	try {
		expect(originalLists.length).toBeGreaterThanOrEqual(2);
		const foods = originalLists
			.slice(0, 2)
			.map((item) => item.food as unknown as FoodItem);
		const state =
			originalMix.mixState &&
			typeof originalMix.mixState === "object" &&
			!Array.isArray(originalMix.mixState)
				? originalMix.mixState
				: {};
		const amounts = Object.fromEntries(
			foods.map((food, index) => [food.fdcId, 75 + index * 50]),
		);
		await saveLocalQaMixState(testInfo.parallelIndex, {
			...state,
			foods: foods as unknown as Json[],
			selectedFoodIds: foods.map((food) => food.fdcId),
			servingGrams: amounts,
			servingQuantities: amounts,
			servingUnits: Object.fromEntries(foods.map((food) => [food.fdcId, "g"])),
		});
		await page.goto("/mix");
		await waitForAppReady(page);
		const selected = await openMixSection(page, ".selected-ingredients-panel");
		const summary = page
			.locator(".mix-summary__nutrients")
			.filter({ visible: true })
			.first();
		await expect(summary).toBeVisible();
		const nutritionBefore = await summary.innerText();
		const configurationBefore = await captureLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
		);
		for (const [index, action] of [
			"Save to Fridge",
			"Add to Shopping",
		].entries()) {
			const food = foods[index];
			const card = selected.locator(".mix-ingredient-amount-card").filter({
				has: page.getByRole("heading", { name: food.description, exact: true }),
			});
			await expect(card).toHaveCount(1);
			await card
				.getByRole("button", {
					name: `Open actions for ${food.description}`,
					exact: true,
				})
				.press("Enter");
			const menu = page.getByRole("dialog", {
				name: food.description,
				exact: true,
			});
			await expect(menu).toBeVisible();
			await expect(
				menu.getByRole("button", { name: "Save to Fridge", exact: true }),
			).toBeVisible();
			await expect(
				menu.getByRole("button", { name: "Add to Shopping", exact: true }),
			).toBeVisible();
			await menu.getByRole("button", { name: action, exact: true }).click();
			const destination = index === 0 ? "fridge" : "shopping-list";
			await expect
				.poll(async () => {
					const response = await page.request.get(
						`/api/user-food-lists/${destination}?limit=15`,
					);
					expect(response.ok()).toBeTruthy();
					const list = await response.json();
					return list.foods.map((item: FoodItem) => item.fdcId);
				})
				.toEqual([food.fdcId]);
			await expect(
				menu.getByRole("button", { name: "Save to Fridge", exact: true }),
			).toHaveCount(0);
			if (await menu.isVisible()) await page.keyboard.press("Escape");
			await expect(menu).toBeHidden();
			const remainingMenu = card.getByRole("button", {
				name: `Open actions for ${food.description}`,
				exact: true,
			});
			await expect(
				(await remainingMenu.count())
					? remainingMenu
					: card.locator(".mix-ingredient-amount-card__details-toggle"),
			).toBeFocused();
			await expect(page).toHaveURL(/\/mix$/);
			await expect(
				card.getByRole("spinbutton", {
					name: `Quantity for ${food.description}`,
				}),
			).toHaveValue(String(amounts[food.fdcId]));
			await expect(summary).toHaveText(nutritionBefore);
			await expect
				.poll(() => captureLocalQaMixGoalConfiguration(testInfo.parallelIndex))
				.toEqual(configurationBefore);
		}
	} finally {
		if (!page.isClosed()) await page.close();
		try {
			await captureAndClearLocalQaIngredientLists(testInfo.parallelIndex);
			await restoreLocalQaIngredientLists(
				testInfo.parallelIndex,
				originalLists,
			);
		} finally {
			try {
				await restoreLocalQaMixGoalConfiguration(
					testInfo.parallelIndex,
					originalMix,
				);
			} finally {
				await restoreLocalQaMixSectionPreferences(
					testInfo.parallelIndex,
					originalSections,
				);
			}
		}
	}
});

test("safe Mix suggestions apply practical increases and reductions once and undo immediately", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated browser worker owns this temporary recipe-state mutation.",
	);

	const originalGoalConfiguration = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	const nutrientOptions = [
		{ id: 1008, label: "Calories" },
		{ id: 1003, label: "Protein" },
		{ id: 1079, label: "Dietary Fiber" },
		{ id: 2000, label: "Total Sugars" },
		{ id: 1004, label: "Total Fat" },
	];
	const makeExactGoals = (targets: Record<number, number>) =>
		nutrientOptions.map((nutrient, index) => ({
			goal_type: "exact",
			importance_weight: 1,
			nutrient_id: nutrient.id,
			sort_order: index + 1,
			target_amount: targets[nutrient.id] ?? 0,
			tolerance_ratio: 0.05,
			upper_amount: null,
		}));
	const saveSpinachScenario = async (
		grams: number,
		targets: Record<number, number>,
	) => {
		await saveLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			makeExactGoals(targets),
		);
		await saveLocalQaMixState(testInfo.parallelIndex, {
			version: 1,
			selected: nutrientOptions.map((nutrient) => nutrient.id),
			options: nutrientOptions,
			selectedFoodIds: [9200001],
			servingGrams: { 9200001: grams },
			servingQuantities: { 9200001: grams },
			servingUnits: { 9200001: "g" },
		});
	};
	const readSpinachQuantity = async () => {
		const selectedSection = await openMixSection(
			page,
			".selected-ingredients-panel",
		);
		return selectedSection.getByRole("spinbutton", {
			name: "Quantity for Spinach, Raw",
		});
	};
	const applySuggestionAndUndo = async ({
		direction,
		startingGrams,
		expectedGrams,
	}: {
		direction: "Increase" | "Reduce";
		startingGrams: number;
		expectedGrams: number;
	}) => {
		await page.goto("/mix");
		await waitForAppReady(page);
		const suggestionsSection = await openMixSection(
			page,
			".nutrient-adjustments",
		);
		const suggestion = suggestionsSection
			.locator(".nutrient-adjustment")
			.filter({ hasText: "Spinach, Raw" });
		await expect(suggestion).toHaveCount(1);
		await expect(suggestion).toContainText(
			`${direction} to ${expectedGrams.toLocaleString("en-US", { maximumFractionDigits: 3 })} g`,
		);
		await expect(suggestion).toContainText(
			"Uses one reported serving: 1 cup (30 g)",
		);
		await expect(
			suggestion.locator(".nutrient-adjustment__impacts .metadata-pill"),
		).not.toHaveCount(0);

		const quantity = await readSpinachQuantity();
		await expect(quantity).toHaveValue(String(startingGrams));
		await suggestion.getByRole("button", { name: "Apply" }).click();
		await expect(quantity).toHaveValue(String(expectedGrams));
		await expect(
			suggestionsSection.getByText("Spinach, Raw updated."),
		).toBeVisible();
		await suggestionsSection.getByRole("button", { name: "Undo" }).click();
		await expect(quantity).toHaveValue(String(startingGrams));
		await expect(
			suggestionsSection.getByRole("button", { name: "Undo" }),
		).toHaveCount(0);
	};

	try {
		await saveSpinachScenario(0.01, {
			1008: 350,
			1003: 25,
			1079: 10,
			2000: 25,
			1004: 15,
		});
		await applySuggestionAndUndo({
			direction: "Increase",
			startingGrams: 0.01,
			expectedGrams: 30.01,
		});

		await page.goto("about:blank");
		await saveSpinachScenario(3000, {
			1008: 100,
			1003: 5,
			1079: 2,
			2000: 1,
			1004: 1,
		});
		await applySuggestionAndUndo({
			direction: "Reduce",
			startingGrams: 3000,
			expectedGrams: 2970,
		});
	} finally {
		if (!page.isClosed()) await page.close();
		await restoreLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			originalGoalConfiguration,
		);
	}
});

test("Mix preserves exact grams across package, household, and weight-only serving controls", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated browser worker owns this temporary recipe-state mutation.",
	);

	const originalGoalConfiguration = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	try {
		await saveLocalQaMixState(testInfo.parallelIndex, {
			version: 1,
			selected: [1008, 1003, 1079, 1005, 1004],
			options: [
				{ id: 1008, label: "Calories" },
				{ id: 1003, label: "Protein" },
				{ id: 1079, label: "Dietary Fiber" },
				{ id: 1005, label: "Total Carbohydrates" },
				{ id: 1004, label: "Total Fat" },
			],
			selectedFoodIds: [2032704, 9200002, 9200012],
			servingGrams: { 2032704: 125, 9200002: 118, 9200012: 113 },
			servingQuantities: { 2032704: 125, 9200002: 118, 9200012: 113 },
			servingUnits: { 2032704: "g", 9200002: "g", 9200012: "g" },
		});

		await page.goto("/mix");
		await waitForAppReady(page);
		const selectedSection = await openMixSection(
			page,
			".selected-ingredients-panel",
		);
		const pastaCard = selectedSection
			.locator(".mix-ingredient-amount-card")
			.filter({ hasText: "Roasted Onion & Garlic Pasta Sauce" });
		const bananaCard = selectedSection
			.locator(".mix-ingredient-amount-card")
			.filter({ hasText: "Banana, Raw" });
		const beefCard = selectedSection
			.locator(".mix-ingredient-amount-card")
			.filter({ hasText: "Ground Beef, 85% Lean, Cooked" });

		const pastaQuantity = pastaCard.getByRole("spinbutton", {
			name: "Quantity for Roasted Onion & Garlic Pasta Sauce",
		});
		const pastaMeasure = pastaCard.getByRole("combobox", {
			name: "Measure for Roasted Onion & Garlic Pasta Sauce",
		});
		await pastaMeasure.click();
		await page.getByRole("option", { name: "cup", exact: true }).click();
		await expect(pastaQuantity).toHaveValue("0.5");
		await expect(pastaCard).toContainText(/125\s*g equivalent/i);
		await pastaCard
			.getByRole("button", {
				name: "Show details for Roasted Onion & Garlic Pasta Sauce",
			})
			.click();
		await expect(pastaCard).toContainText(/Calculated from 0\.5 cup/i);
		await expect(pastaCard).toContainText(/1\/2 cup \(125 g\) = 125g/i);

		const bananaQuantity = bananaCard.getByRole("spinbutton", {
			name: "Quantity for Banana, Raw",
		});
		const bananaMeasure = bananaCard.getByRole("combobox", {
			name: "Measure for Banana, Raw",
		});
		await bananaMeasure.click();
		await page
			.getByRole("option", { name: "medium banana", exact: true })
			.click();
		await expect(bananaQuantity).toHaveValue("1");
		await expect(bananaCard).toContainText(/118\s*g equivalent/i);

		await bananaCard
			.getByRole("button", { name: "Use more Banana, Raw" })
			.click();
		await expect(bananaQuantity).toHaveValue("2");
		await expect(bananaCard).toContainText(/236\s*g equivalent/i);
		await bananaQuantity.fill("1.5");
		await expect(bananaCard).toContainText(/177\s*g equivalent/i);
		await bananaCard
			.getByRole("button", { name: "Use less Banana, Raw" })
			.click();
		await expect(bananaQuantity).toHaveValue("0.5");
		await expect(bananaCard).toContainText(/59\s*g equivalent/i);

		await bananaMeasure.click();
		await page.getByRole("option", { name: "g", exact: true }).click();
		await expect(bananaQuantity).toHaveValue("59");
		await expect(bananaCard.getByText(/g equivalent/i)).toHaveCount(0);

		const beefMeasure = beefCard.getByRole("combobox", {
			name: "Measure for Ground Beef, 85% Lean, Cooked",
		});
		await beefMeasure.click();
		for (const volumeUnit of ["cup", "tbsp", "tsp", "ml", "floz"]) {
			await expect(
				page.getByRole("option", { name: volumeUnit, exact: true }),
			).toHaveCount(0);
		}

		await expect
			.poll(async () => {
				const configuration = await captureLocalQaMixGoalConfiguration(
					testInfo.parallelIndex,
				);
				return configuration.mixState;
			})
			.toMatchObject({
				servingGrams: { 2032704: 125, 9200002: 59, 9200012: 113 },
				servingQuantities: { 2032704: 0.5, 9200002: 59, 9200012: 113 },
				servingUnits: { 2032704: "cup", 9200002: "g", 9200012: "g" },
			});
	} finally {
		if (!page.isClosed()) await page.close();
		await restoreLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			originalGoalConfiguration,
		);
	}
});

test("Mix opens a national-dataset food on the portion its source reports", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated browser worker owns this list and Mix fixture.",
	);

	const originalMix = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	// The seeded dataset reports this food as 1 small (5 g), 1 medium (6 g),
	// 4 large (28 g) and 3 oz (85 g).
	const shrimp =
		"Crustaceans, Shrimp, Mixed Species, Raw (May Contain Additives To Retain Moisture)";
	await removeLocalQaIngredientListFood(testInfo.parallelIndex, shrimp);
	try {
		await saveLocalQaMixState(testInfo.parallelIndex, {
			version: 1,
			selected: [1008],
			options: [{ id: 1008, label: "Calories" }],
			selectedFoodIds: [],
			servingGrams: {},
			servingQuantities: {},
			servingUnits: {},
		});

		// The search adapter types the portions, the Fridge stores them and Mix reads
		// them back, so the food travels the whole way a person takes it.
		await page.goto("/ingredients/fridge/search");
		await waitForAppReady(page);
		await openIngredientSearch(page);
		await page
			.getByRole("combobox", { name: "Search ingredients" })
			.fill("Crustaceans, Shrimp");
		const result = page.getByRole("row", {
			name: new RegExp(`^${escapeRegularExpression(shrimp)},`),
		});
		await result
			.getByRole("button", { name: `Add ${shrimp} to Fridge`, exact: true })
			.click();
		await expect(result.getByText(/already in Fridge$/)).toBeVisible();
		const savedShrimp = (
			await captureLocalQaIngredientLists(testInfo.parallelIndex)
		).find((item) => (item.food as unknown as FoodItem).description === shrimp);
		expect(savedShrimp?.list_type).toBe("fridge");
		const shrimpId = savedShrimp!.fdc_id;

		await page.goto("/mix");
		await waitForAppReady(page);
		const chooser = await openMixSection(page, ".ingredient-chooser");
		await chooser
			.getByRole("searchbox", { name: "Find ingredients" })
			.fill("Crustaceans");
		const addToRecipe = chooser.getByRole("button", {
			name: new RegExp(
				`^(?:Add|Remove) ${escapeRegularExpression(shrimp)} (?:to|from) this recipe`,
			),
		});
		await addToRecipe.click();
		await expect(addToRecipe).toHaveAttribute("aria-pressed", "true");

		const selectedSection = await openMixSection(
			page,
			".selected-ingredients-panel",
		);
		const card = selectedSection.locator(".mix-ingredient-amount-card").filter({
			has: page.getByRole("heading", { name: shrimp, exact: true }),
		});
		const quantity = card.getByRole("spinbutton", {
			name: `Quantity for ${shrimp}`,
		});
		const measure = card.getByRole("combobox", {
			name: `Measure for ${shrimp}`,
		});

		// One medium shrimp is the portion a person reaches for, at its reported 6 g.
		await expect(quantity).toHaveValue("1");
		await expect(measure).toContainText("medium");
		await expect(card).toContainText(/6\s*g equivalent/i);

		// Every reported portion is offered as itself, and none as a count of items.
		await measure.click();
		for (const offered of ["small", "medium", "4 large serving", "g", "oz"]) {
			await expect(
				page.getByRole("option", { name: offered, exact: true }),
			).toHaveCount(1);
		}
		for (const withheld of ["item", "cup", "ml"]) {
			await expect(
				page.getByRole("option", { name: withheld, exact: true }),
			).toHaveCount(0);
		}
		await page
			.getByRole("option", { name: "4 large serving", exact: true })
			.click();
		await quantity.fill("1");
		await expect(card).toContainText(/28\s*g equivalent/i);
		await measure.click();
		await page.getByRole("option", { name: "small", exact: true }).click();
		await quantity.fill("2");
		await expect(card).toContainText(/10\s*g equivalent/i);
		await expect(card).not.toContainText("Gram conversion unavailable");

		await expect
			.poll(async () => {
				const configuration = await captureLocalQaMixGoalConfiguration(
					testInfo.parallelIndex,
				);
				return configuration.mixState;
			})
			.toMatchObject({
				servingGrams: { [shrimpId]: 10 },
				servingQuantities: { [shrimpId]: 2 },
				servingUnits: {
					[shrimpId]: expect.stringMatching(/^source-serving:/),
				},
			});
	} finally {
		if (!page.isClosed()) await page.close();
		await restoreLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			originalMix,
		);
		await removeLocalQaIngredientListFood(testInfo.parallelIndex, shrimp);
	}
});

test("the Mix measure list opens inside its ingredient card, whole and readable @mobile @compatibility", async ({
	page,
}, testInfo) => {
	const originalMix = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	// Recipe-only foods, so no ingredient list changes. Their portions carry the
	// longest names the national dataset reports for a banana.
	const foods = Array.from({ length: 6 }, (_, index) => ({
		fdcId: 9299101 + index,
		description: `Measure List Banana ${index + 1}`,
		foodNutrients: [
			{ nutrientId: 1008, nutrientName: "Energy", unitName: "KCAL", value: 89 },
		],
		foodServings: [
			{
				label: "1 medium (18cm to 20cm long)",
				gramWeight: 118,
				isPrimary: true,
			},
			{
				label: "1 extra small (less than 15cm long)",
				gramWeight: 81,
				isPrimary: false,
			},
			{
				label: "1 large (20cm to 23cm long)",
				gramWeight: 136,
				isPrimary: false,
			},
		],
	}));
	const openRecipe = async (recipeFoods: typeof foods) => {
		const grams = Object.fromEntries(
			recipeFoods.map((food) => [food.fdcId, 118]),
		);
		await saveLocalQaMixState(testInfo.parallelIndex, {
			version: 1,
			selected: [1008],
			options: [{ id: 1008, label: "Calories" }],
			foods: recipeFoods as unknown as Json[],
			selectedFoodIds: recipeFoods.map((food) => food.fdcId),
			servingGrams: grams,
			servingQuantities: grams,
			// Grams give the measure its shortest button, the narrowest place a list
			// could hang from.
			servingUnits: Object.fromEntries(
				recipeFoods.map((food) => [food.fdcId, "g"]),
			),
		});
		await page.goto("/mix");
		await waitForAppReady(page);
		return openMixSection(page, ".selected-ingredients-panel");
	};
	const readListGeometry = (card: import("@playwright/test").Locator) =>
		card.evaluate((element) => {
			const list = element.querySelector<HTMLElement>('[role="listbox"]')!;
			const scrollArea = element.closest<HTMLElement>(
				".selected-ingredient-cards",
			)!;
			const listBox = list.getBoundingClientRect();
			const areaBox = scrollArea.getBoundingClientRect();
			return {
				cardWidth: element.getBoundingClientRect().width,
				listWidth: listBox.width,
				buttonWidth: element
					.querySelector<HTMLElement>('[role="combobox"]')!
					.getBoundingClientRect().width,
				cutOffAbove: Math.max(0, areaBox.top - listBox.top),
				cutOffBelow: Math.max(0, listBox.bottom - areaBox.bottom),
				nameLines: Array.from(
					list.querySelectorAll<HTMLElement>(
						'[role="option"] > span:first-child',
					),
					(name) =>
						Math.round(
							name.getBoundingClientRect().height /
								Number.parseFloat(getComputedStyle(name).lineHeight),
						),
				),
			};
		});
	const expectWholeReadableList = async (
		card: import("@playwright/test").Locator,
	) => {
		const list = card.getByRole("listbox");
		await expect(list).toBeVisible();
		await expect(list).toBeInViewport({ ratio: 1 });
		const geometry = await readListGeometry(card);
		// Nothing of the list is cut off by the scroll area it opens in.
		expect(geometry.cutOffAbove).toBeLessThan(1);
		expect(geometry.cutOffBelow).toBeLessThan(1);
		// It takes the width of the card, not of its short button.
		expect(geometry.listWidth).toBeGreaterThan(geometry.cardWidth * 0.75);
		expect(geometry.listWidth).toBeGreaterThan(geometry.buttonWidth * 2);
		expect(geometry.nameLines.length).toBeGreaterThanOrEqual(5);
		for (const lines of geometry.nameLines)
			expect(lines).toBeLessThanOrEqual(2);
	};

	try {
		// A one-ingredient recipe has the shortest scroll area a list can open in.
		const single = foods[0].description;
		const shortRecipe = await openRecipe(foods.slice(0, 1));
		const singleCard = shortRecipe
			.locator(".mix-ingredient-amount-card")
			.filter({
				has: page.getByRole("heading", { name: single, exact: true }),
			});
		const singleMeasure = singleCard.getByRole("combobox", {
			name: `Measure for ${single}`,
		});
		await expect(singleMeasure).toHaveText("g");
		await singleMeasure.click();
		await expectWholeReadableList(singleCard);
		await expect(
			singleCard.getByRole("option", {
				name: "extra small (less than 15cm long)",
				exact: true,
			}),
		).toBeVisible();

		// The keyboard works the list as it does in every other select.
		await singleMeasure.press("Escape");
		await expect(singleMeasure).toHaveAttribute("aria-expanded", "false");
		await expect(singleCard.getByRole("listbox")).toBeHidden();
		await expect(singleMeasure).toBeFocused();
		await singleMeasure.press("ArrowDown");
		await expect(singleMeasure).toHaveAttribute("aria-expanded", "true");
		const activeOption = () =>
			singleMeasure.evaluate(
				(button) =>
					document
						.getElementById(button.getAttribute("aria-activedescendant") ?? "")
						?.textContent?.trim() ?? "",
			);
		await expect.poll(activeOption).toBe("g");
		await singleMeasure.press("e");
		await expect.poll(activeOption).toBe("extra small (less than 15cm long)");
		await singleMeasure.press("Enter");
		await expect(singleMeasure).toHaveAttribute("aria-expanded", "false");
		await expect(singleMeasure).toHaveText("extra small (less than 15cm long)");
		await expect(singleMeasure).toBeFocused();
		await expect(singleCard).toContainText(/118\s*g equivalent/i);

		// The last card of a long recipe opens its list below the visible part of the
		// scroll area, and the list is brought into view with its button.
		const longRecipe = await openRecipe(foods);
		const last = foods[foods.length - 1].description;
		const lastCard = longRecipe.locator(".mix-ingredient-amount-card").filter({
			has: page.getByRole("heading", { name: last, exact: true }),
		});
		const lastMeasure = lastCard.getByRole("combobox", {
			name: `Measure for ${last}`,
		});
		const scrollArea = longRecipe.locator(".selected-ingredient-cards");
		expect(
			await scrollArea.evaluate(
				(area) => area.scrollHeight - area.clientHeight,
			),
		).toBeGreaterThan(20);
		await scrollIntoViewAndSettle(lastMeasure);
		await lastMeasure.click();
		await expectWholeReadableList(lastCard);
		await expect(lastMeasure).toBeInViewport({ ratio: 1 });
		await lastCard
			.getByRole("option", { name: "large (20cm to 23cm long)", exact: true })
			.click();
		await expect(lastMeasure).toHaveText("large (20cm to 23cm long)");
		await expect(lastCard.getByRole("listbox")).toBeHidden();
		await expect(lastCard).toContainText(/118\s*g equivalent/i);
	} finally {
		if (!page.isClosed()) await page.close();
		await restoreLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			originalMix,
		);
	}
});

test("explicit nutrient goals preserve zero, units, independent rules, and synchronized controls", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated browser worker owns this durable goal mutation.",
	);

	const originalGoalConfiguration = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	try {
		await page.goto("/mix");
		await waitForAppReady(page);
		const { goalsSection } = await openMixGoals(page);
		await goalsSection.getByText("Add nutrient", { exact: true }).click();
		await expect(
			goalsSection.locator(".nutrient-picker .result-count"),
		).toHaveText(/^\d+(?: of \d+)? nutrients$/);
		const search = goalsSection.getByRole("searchbox", {
			name: "Find a nutrient",
		});

		await addExplicitNutrientGoal({
			goalsSection,
			search,
			searchTerm: "vitamin b12",
			nutrientLabel: "Vitamin B12",
			unit: "mcg",
			targetAmount: "2.4",
		});
		await addExplicitNutrientGoal({
			goalsSection,
			search,
			searchTerm: "magnesium",
			nutrientLabel: "Magnesium",
			unit: "mg",
			targetAmount: "125",
		});
		await addExplicitNutrientGoal({
			goalsSection,
			search,
			searchTerm: "added sugars",
			nutrientLabel: "Added Sugars",
			unit: "g",
			targetAmount: "0",
		});

		await selectGoalRule(goalsSection, "Vitamin B12", "At least");
		await selectGoalRule(goalsSection, "Added Sugars", "At most");

		const vitaminB12Input = goalsSection.getByRole("spinbutton", {
			name: "Goal value for Vitamin B12 in mcg",
		});
		const vitaminB12Slider = goalsSection.getByRole("slider", {
			name: "Set Vitamin B12 goal",
		});
		const magnesiumInput = goalsSection.getByRole("spinbutton", {
			name: "Goal value for Magnesium in mg",
		});
		const magnesiumSlider = goalsSection.getByRole("slider", {
			name: "Set Magnesium goal",
		});
		const addedSugarsInput = goalsSection.getByRole("spinbutton", {
			name: "Goal value for Added Sugars in g",
		});
		const addedSugarsSlider = goalsSection.getByRole("slider", {
			name: "Set Added Sugars goal",
		});

		await vitaminB12Slider.focus();
		await vitaminB12Slider.press("ArrowRight");
		await expect(vitaminB12Input).not.toHaveValue("2.4");
		await expect(magnesiumInput).toHaveValue("125");
		await expect(addedSugarsInput).toHaveValue("0");
		await vitaminB12Input.fill("2.4");
		await vitaminB12Input.blur();
		await expect(vitaminB12Slider).toHaveValue("2.4");

		await magnesiumSlider.focus();
		await magnesiumSlider.press("ArrowRight");
		await expect(magnesiumInput).toHaveValue("126");
		await expect(vitaminB12Input).toHaveValue("2.4");
		await expect(addedSugarsInput).toHaveValue("0");
		await magnesiumInput.fill("130");
		await magnesiumInput.blur();
		await expect(magnesiumSlider).toHaveValue("130");

		await addedSugarsSlider.focus();
		await addedSugarsSlider.press("ArrowRight");
		await expect(addedSugarsInput).toHaveValue("0.01");
		await expect(vitaminB12Input).toHaveValue("2.4");
		await expect(magnesiumInput).toHaveValue("130");
		await addedSugarsInput.fill("0");
		await addedSugarsInput.blur();
		await expect(addedSugarsSlider).toHaveValue("0");

		for (const [nutrientLabel, unit] of [
			["Vitamin B12", "mcg"],
			["Magnesium", "mg"],
			["Added Sugars", "g"],
		] as const) {
			await expect(
				goalsSection.locator(".goal-input").filter({ hasText: nutrientLabel }),
			).toContainText(unit);
		}

		await expect
			.poll(async () => {
				const configuration = await captureLocalQaMixGoalConfiguration(
					testInfo.parallelIndex,
				);
				return configuration.goals
					.filter((goal) => [1090, 1178, 1235].includes(goal.nutrient_id))
					.map((goal) => ({
						goalType: goal.goal_type,
						nutrientId: goal.nutrient_id,
						targetAmount: goal.target_amount,
					}))
					.sort((left, right) => left.nutrientId - right.nutrientId);
			})
			.toEqual([
				{ goalType: "exact", nutrientId: 1090, targetAmount: 130 },
				{ goalType: "minimum", nutrientId: 1178, targetAmount: 2.4 },
				{ goalType: "maximum", nutrientId: 1235, targetAmount: 0 },
			]);

		const expectedGoals = await readRenderedMixGoals(goalsSection);
		await page.reload();
		await waitForAppReady(page);
		const reopenedGoals = await openMixGoals(page);
		expect(await readRenderedMixGoals(reopenedGoals.goalsSection)).toEqual(
			expectedGoals,
		);
	} finally {
		await restoreLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			originalGoalConfiguration,
		);
	}
});

test("Mix goal values, units, trace precision, and statuses stay synchronized across every summary", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated browser worker owns this temporary recipe-state mutation.",
	);

	const originalGoalConfiguration = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	try {
		await saveLocalQaMixGoalConfiguration(testInfo.parallelIndex, [
			{
				goal_type: "exact",
				importance_weight: 1,
				nutrient_id: 1008,
				sort_order: 1,
				target_amount: 350,
				tolerance_ratio: 0.05,
				upper_amount: null,
			},
			{
				goal_type: "minimum",
				importance_weight: 1,
				nutrient_id: 1003,
				sort_order: 2,
				target_amount: 20,
				tolerance_ratio: 0.05,
				upper_amount: null,
			},
			{
				goal_type: "minimum",
				importance_weight: 1,
				nutrient_id: 1079,
				sort_order: 3,
				target_amount: 10,
				tolerance_ratio: 0.05,
				upper_amount: null,
			},
			{
				goal_type: "exact",
				importance_weight: 1,
				nutrient_id: 1005,
				sort_order: 4,
				target_amount: 60,
				tolerance_ratio: 0.05,
				upper_amount: null,
			},
			{
				goal_type: "maximum",
				importance_weight: 1,
				nutrient_id: 1004,
				sort_order: 5,
				target_amount: 20,
				tolerance_ratio: 0.05,
				upper_amount: null,
			},
		]);
		await saveLocalQaMixState(testInfo.parallelIndex, {
			version: 1,
			selected: [1008, 1003, 1079, 1005, 1004],
			options: [
				{ id: 1008, label: "Calories" },
				{ id: 1003, label: "Protein" },
				{ id: 1079, label: "Dietary Fiber" },
				{ id: 1005, label: "Total Carbohydrates" },
				{ id: 1004, label: "Total Fat" },
			],
			selectedFoodIds: [9200001],
			servingGrams: { 9200001: 0.01 },
			servingQuantities: { 9200001: 0.01 },
			servingUnits: { 9200001: "g" },
		});

		await page.goto("/mix");
		await waitForAppReady(page);
		const goalsSection = await openMixSection(page, ".goals-panel");
		const shapeSection = await openMixSection(page, ".nutrient-shape-panel");
		const contributionsSection = await openMixSection(
			page,
			".contribution-breakdown",
		);
		const suggestionsSection = await openMixSection(
			page,
			".nutrient-adjustments",
		);
		const selectedSection = await openMixSection(
			page,
			".selected-ingredients-panel",
		);

		const expectedTraceValues = new Map<
			string,
			{ currentValue: string; status: "under" | "met" }
		>([
			["Calories", { currentValue: "0.002 kcal", status: "under" }],
			["Protein", { currentValue: "<0.001 g", status: "under" }],
			["Dietary Fiber", { currentValue: "<0.001 g", status: "under" }],
			["Total Fat", { currentValue: "<0.001 g", status: "met" }],
		]);
		for (const [
			nutrientLabel,
			{ currentValue: expectedCurrentValue, status: expectedStatus },
		] of expectedTraceValues) {
			const goalCard = goalsSection.locator(
				`.goal-input[data-nutrient-label="${nutrientLabel}"]`,
			);
			await expect(goalCard.locator(".goal-current strong")).toHaveText(
				expectedCurrentValue,
			);
			await expect(goalCard).toHaveAttribute("data-status", expectedStatus);

			const shapeStatus = shapeSection.locator(
				`[data-nutrient-label="${nutrientLabel}"]`,
			);
			await expect(shapeStatus).toHaveAttribute(
				"data-goal-status",
				expectedStatus,
			);
			await expect(shapeStatus.locator(".metadata-pill__value")).toContainText(
				expectedCurrentValue,
			);

			const contribution = contributionsSection.locator(
				`.contribution-card[data-nutrient-label="${nutrientLabel}"]`,
			);
			await expect(
				contribution.locator(".contribution-card__title span"),
			).toHaveText(expectedCurrentValue);
		}

		const impactValues = await suggestionsSection
			.locator(".nutrient-adjustment__impacts .metadata-pill")
			.allTextContents();
		expect(impactValues.length).toBeGreaterThan(0);
		for (const impactValue of impactValues) {
			expect(impactValue).toMatch(
				/[+−](?:<0\.001|\d[\d,.]*)\s(?:kcal|g|mg|mcg|iu)/i,
			);
		}

		const readGoalStatus = async (nutrientLabel: string) => {
			const goalStatus = await goalsSection
				.locator(`.goal-input[data-nutrient-label="${nutrientLabel}"]`)
				.getAttribute("data-status");
			const shapeStatus = await shapeSection
				.locator(`[data-nutrient-label="${nutrientLabel}"]`)
				.getAttribute("data-goal-status");
			return { goalStatus, shapeStatus };
		};

		const inspectSaveReview = async (
			expectedCurrentValue: string,
			expectedStatus: "under" | "met" | "over",
		) => {
			await mixHeaderSaveButton(page).click();
			const dialog = page.getByRole("dialog", { name: "Review & Save Recipe" });
			await expect(dialog).toBeVisible();
			const caloriesRow = dialog.locator(
				'.save-goal-review__row[data-nutrient-label="Calories"]',
			);
			await expect(caloriesRow).toHaveAttribute(
				"data-goal-status",
				expectedStatus,
			);
			await expect(caloriesRow).toContainText(`Actual ${expectedCurrentValue}`);
			await expect(caloriesRow).toContainText("Goal =350 kcal");
			await dialog.getByRole("button", { name: "Cancel" }).click();
			await expect(dialog).toBeHidden();
		};

		expect(await readGoalStatus("Calories")).toEqual({
			goalStatus: "under",
			shapeStatus: "under",
		});
		await expect(page.locator('[data-warning-id="under-1008"]')).toHaveCount(1);
		await inspectSaveReview("0.002 kcal", "under");

		const spinachQuantity = selectedSection.getByRole("spinbutton", {
			name: "Quantity for Spinach, Raw",
		});
		await spinachQuantity.fill("1520");
		await expect(
			goalsSection.locator(
				'.goal-input[data-nutrient-label="Calories"] .goal-current strong',
			),
		).toHaveText("349.6 kcal");
		expect(await readGoalStatus("Calories")).toEqual({
			goalStatus: "met",
			shapeStatus: "met",
		});
		await expect(page.locator('[data-warning-id="under-1008"]')).toHaveCount(0);
		await expect(page.locator('[data-warning-id="over-1008"]')).toHaveCount(0);
		await inspectSaveReview("349.6 kcal", "met");

		await spinachQuantity.fill("3000");
		await expect(
			goalsSection.locator(
				'.goal-input[data-nutrient-label="Calories"] .goal-current strong',
			),
		).toHaveText("690 kcal");
		expect(await readGoalStatus("Calories")).toEqual({
			goalStatus: "over",
			shapeStatus: "over",
		});
		await expect(page.locator('[data-warning-id="over-1008"]')).toHaveCount(1);
		await inspectSaveReview("690 kcal", "over");
		await expect(spinachQuantity).toHaveValue("3000");
	} finally {
		if (!page.isClosed()) await page.close();
		await restoreLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			originalGoalConfiguration,
		);
	}
});

test("Mix shows available nutrition and ingredient-specific gaps across servings and reload @mobile @compatibility", async ({
	page,
}, info) => {
	const original = await captureLocalQaMixGoalConfiguration(info.parallelIndex);
	const originalSections = await captureLocalQaMixSectionPreferences(
		info.parallelIndex,
	);
	const failures: unknown[] = [];
	const foods: FoodItem[] = [
		{
			fdcId: -9874101,
			description: "QA reported protein",
			foodNutrients: [
				{
					nutrientId: 1003,
					nutrientName: "Protein",
					nutrientNumber: "203",
					unitName: "G",
					value: 4,
				},
				{
					nutrientId: 1004,
					nutrientName: "Total Fat",
					nutrientNumber: "204",
					unitName: "G",
					value: 0,
				},
			],
		},
		{
			fdcId: -9874102,
			description: "QA missing protein",
			foodNutrients: [
				{
					nutrientId: 1004,
					nutrientName: "Total Fat",
					nutrientNumber: "204",
					unitName: "G",
					value: 0,
				},
			],
		},
	];
	try {
		await saveLocalQaMixGoalConfiguration(info.parallelIndex, [
			{
				goal_type: "minimum",
				importance_weight: 1,
				nutrient_id: 1003,
				sort_order: 1,
				target_amount: 4,
				tolerance_ratio: 0.05,
				upper_amount: null,
			},
		]);
		await saveLocalQaMixState(info.parallelIndex, {
			version: 1,
			selected: [1003, 1004, 1079],
			options: [
				{ id: 1003, label: "Protein" },
				{ id: 1004, label: "Total Fat" },
				{ id: 1079, label: "Dietary Fiber" },
			],
			foods: foods as unknown as Json[],
			selectedFoodIds: foods.map((food) => food.fdcId),
			servingGrams: { [-9874101]: 100, [-9874102]: 100 },
			servingQuantities: { [-9874101]: 100, [-9874102]: 100 },
			servingUnits: { [-9874101]: "g", [-9874102]: "g" },
			servingCount: 2,
			nutritionView: "per_mix",
		});
		await saveLocalQaMixSectionPreferences(info.parallelIndex, {
			...originalSections,
			disclosureState: {
				...normalizeMixSectionDisclosureState(originalSections.disclosureState),
				"selected-ingredients": true,
				goals: true,
				"nutrient-shape": true,
			},
		});
		await page.goto("/mix");
		await waitForAppReady(page);
		const overview = page
			.locator(".mix-summary")
			.filter({ visible: true })
			.first();
		const row = (name: string) =>
			overview
				.locator(".mix-summary__nutrients > div")
				.filter({ has: page.getByText(name, { exact: true }) });
		await expect(row("Protein").locator("dd")).toHaveText(
			/4 g\s*Known subtotal/,
		);
		await expect(row("Total Fat").locator("dd")).toHaveText("0 g");
		await expect(row("Dietary Fiber").locator("dd")).toHaveText("Unknown");
		const missingContributions = row("Protein").getByText(
			"Missing contributions",
			{ exact: true },
		);
		if (await missingContributions.isVisible()) {
			await missingContributions.click();
			await expect(row("Protein")).toContainText("QA missing protein");
		} else {
			await overview
				.getByText("Review nutrition gaps", { exact: true })
				.click();
			await expect(
				overview.locator(".mix-summary__compact-gaps"),
			).toContainText("Protein: QA missing protein");
			await overview
				.getByText("Review nutrition gaps", { exact: true })
				.click();
		}
		// WebKit reports sub-pixel intersection ratios on 3x displays, so check the
		// box edges with a one-pixel allowance instead of asking for a ratio of 1.
		for (const label of ["Protein", "Total Fat", "Dietary Fiber"])
			await expect
				.poll(() =>
					row(label)
						.locator("dd")
						.evaluate((value) => {
							const box = value.getBoundingClientRect();
							return (
								box.top >= -1 &&
								box.left >= -1 &&
								box.bottom <= innerHeight + 1 &&
								box.right <= innerWidth + 1
							);
						}),
				)
				.toBe(true);
		const missing = page.locator(".mix-ingredient-amount-card").filter({
			has: page.getByRole("heading", {
				name: "QA missing protein",
				exact: true,
			}),
		});
		await expect(missing).toHaveAttribute("data-nutrition-gaps", "2");
		await missing
			.getByRole("button", {
				name: "Show nutrition gaps and details for QA missing protein",
			})
			.click();
		await expect(
			missing.locator(".mix-ingredient-amount-card__gap-details"),
		).toContainText("Protein: No numeric value");
		await expect(
			missing.locator(".mix-ingredient-amount-card__gap-details"),
		).not.toContainText("Total Fat:");
		const goals = page.locator(".goals-panel");
		await expect(goals).toContainText("No goal set");
		await expect(goals).toContainText("Known subtotal");
		const shape = page.locator(".nutrient-shape-panel");
		await expect(shape).toContainText("Tracked without a goal:");
		await expect(shape).toContainText("Full totals are unknown");
		await overview
			.getByText("Servings and nutrition choices", { exact: true })
			.click();
		await overview
			.getByRole("tab", { name: "Per serving", exact: true })
			.click();
		await expect(row("Protein").locator("dd")).toHaveText(
			/2 g\s*Known subtotal/,
		);
		await expect(row("Total Fat").locator("dd")).toHaveText("0 g");
		// The visible calculation updates before its queued cloud write completes.
		// Verify durable state before reload so navigation does not cancel that write.
		await expect
			.poll(async () => {
				const saved = await captureLocalQaMixGoalConfiguration(
					info.parallelIndex,
				);
				return saved.mixState;
			})
			.toMatchObject({ nutritionView: "per_serving", servingCount: 2 });
		await page.reload();
		await waitForAppReady(page);
		await expect(row("Protein").locator("dd")).toHaveText(
			/2 g\s*Known subtotal/,
		);
		await mixHeaderSaveButton(page).click();
		await expect(
			page.getByRole("dialog", { name: "Review & Save Recipe" }),
		).toContainText("Known subtotal 4 g");
		await expect(
			page.getByRole("dialog", { name: "Review & Save Recipe" }),
		).toContainText("Full total unknown");
		await page.keyboard.press("Escape");
		await expect(
			page.getByRole("dialog", { name: "Review & Save Recipe" }),
		).toBeHidden();
		await expect(page).toHaveURL(/\/mix$/);
		await page.screenshot({
			path: info.outputPath("known-subtotals-and-gaps.png"),
			animations: "disabled",
		});
		// Start new Mix lives in Mix options beside the other whole-Mix actions.
		await (
			await openMixOptions(page)
		)
			.getByRole("button", { name: "Start new recipe", exact: true })
			.click();
		const confirmation = page.getByRole("alertdialog", {
			name: "Start a new recipe?",
		});
		await expect(confirmation).toBeVisible();
		for (const [width, scheme] of [
			[1280, "light"],
			[320, "dark"],
		] as const) {
			await page.setViewportSize({ width, height: 740 });
			await page.emulateMedia({ colorScheme: scheme });
			const bounds = await confirmation.boundingBox();
			expect(bounds).not.toBeNull();
			expect(bounds!.x).toBeGreaterThanOrEqual(0);
			expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
			await expect(
				confirmation.getByRole("button", {
					name: "Start new recipe",
					exact: true,
				}),
			).toHaveAttribute("data-variant", "danger");
			await expect(confirmation.locator(".rounded-action-button")).toHaveCount(
				1,
			);
			await page.screenshot({
				path: info.outputPath(`confirmation-${width}-${scheme}.png`),
				animations: "disabled",
			});
		}
		await page.keyboard.press("Escape");
		await expect(confirmation).toBeHidden();
	} catch (error) {
		failures.push(error);
	} finally {
		try {
			if (!page.isClosed()) await page.close();
		} catch (error) {
			failures.push(error);
		}
		const outcomes = await Promise.allSettled([
			restoreLocalQaMixGoalConfiguration(info.parallelIndex, original),
			restoreLocalQaMixSectionPreferences(info.parallelIndex, originalSections),
		]);
		for (const outcome of outcomes)
			if (outcome.status === "rejected") failures.push(outcome.reason);
	}
	if (failures.length)
		throw new AggregateError(
			failures,
			"Nutrition scenario or fixture restoration failed",
		);
});

test("ingredient editing stays first above a saved chart-first layout without rewriting preferences", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One worker owns this layout fixture.",
	);
	const original = await captureLocalQaMixSectionPreferences(
		info.parallelIndex,
	);
	try {
		await saveLocalQaMixSectionPreferences(info.parallelIndex, {
			order: [
				...original.order.filter((id) => id !== "selected-ingredients"),
				"selected-ingredients",
			],
			disclosureState: {
				...normalizeMixSectionDisclosureState(original.disclosureState),
				"selected-ingredients": true,
			},
		});
		const saved = await captureLocalQaMixSectionPreferences(info.parallelIndex);
		await page.setViewportSize({ width: 1205, height: 900 });
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.goto("/mix");
		await waitForAppReady(page);
		await expect(page.locator(".mix-builder > :first-child")).toHaveClass(
			/selected-ingredients-panel/,
		);
		const amount = page
			.getByRole("spinbutton", { name: /^Quantity for / })
			.first();
		await expect(amount).toBeInViewport({ ratio: 1 });
		await amount.click();
		await expect(amount).toBeFocused();
		await expect
			.poll(() => captureLocalQaMixSectionPreferences(info.parallelIndex))
			.toEqual(saved);
		await page.screenshot({
			path: info.outputPath("account-fixed-editor-1205.png"),
			animations: "disabled",
		});
	} finally {
		if (!page.isClosed()) await page.close();
		await restoreLocalQaMixSectionPreferences(info.parallelIndex, original);
	}
});

test("Mix organizer applies keyboard, arrow and pointer moves through reload @mobile @compatibility", async ({
	page,
}, testInfo) => {
	const originalSections = await captureLocalQaMixSectionPreferences(
		testInfo.parallelIndex,
	);
	const originalGoals = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	const initialOrder = [
		"selected-ingredients",
		"add-ingredients",
		"goals",
		"nutrient-shape",
		"suggested-adjustments",
		"nutrient-contributions",
		"warnings",
	];
	const initialAllAnalysisOrder = initialOrder.slice(2);
	const movedAllAnalysisOrder = [
		"nutrient-shape",
		"goals",
		...initialAllAnalysisOrder.slice(2),
	];
	const persistedOrder = [
		"selected-ingredients",
		...movedAllAnalysisOrder,
		"add-ingredients",
	];
	const sectionLabels: Record<string, string> = {
		"selected-ingredients": "Selected ingredients",
		"add-ingredients": "Add ingredients",
		goals: "Goals",
		"nutrient-shape": "Nutrient shape",
		"suggested-adjustments": "Suggested adjustments",
		"nutrient-contributions": "Where the nutrition comes from",
		warnings: "Warnings",
	};
	// Read only the heading text: counts and warning badges are separate children.
	const readRenderedOrder = () =>
		page
			.locator(
				".mix-builder > .mix-panel-section > details > summary .collapsible-section__title",
			)
			.evaluateAll((titles) =>
				titles.map((title) =>
					Array.from(title.childNodes)
						.filter((node) => node.nodeType === Node.TEXT_NODE)
						.map((node) => node.textContent ?? "")
						.join("")
						.trim(),
				),
			);
	try {
		await saveLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			persistenceGoals.map((goal) => ({
				...goal,
				goal_type: "minimum",
				target_amount: 1,
			})),
		);
		await saveLocalQaMixState(testInfo.parallelIndex, persistenceMixState);
		await saveLocalQaMixSectionPreferences(testInfo.parallelIndex, {
			order: initialOrder,
			disclosureState: Object.fromEntries(
				initialOrder.map((id) => [id, false]),
			),
		});
		await page.goto("/mix");
		await waitForAppReady(page);
		await expect(page.locator(".selected-ingredients-panel")).toBeVisible();
		await expect(page.locator(".ingredient-chooser")).toBeVisible();
		await expect(page.locator(".goals-panel")).toBeVisible();
		await expect(page.locator(".nutrient-shape-panel")).toBeVisible();
		const originalRenderedOrder = await readRenderedOrder();
		expect(originalRenderedOrder.slice(0, 4)).toEqual([
			"Selected ingredients",
			"Add ingredients",
			"Goals",
			"Nutrient shape",
		]);
		const expectedRenderedOrder = [
			"selected-ingredients",
			"add-ingredients",
			...movedAllAnalysisOrder,
		]
			.map((id) => sectionLabels[id])
			.filter((label) => originalRenderedOrder.includes(label));
		const initialAnalysisOrder = initialAllAnalysisOrder.filter((id) =>
			originalRenderedOrder.includes(sectionLabels[id]),
		);
		const movedAnalysisOrder = movedAllAnalysisOrder.filter((id) =>
			originalRenderedOrder.includes(sectionLabels[id]),
		);
		await expect(page.locator(".nutrient-adjustments")).toHaveCount(0);
		await openMixOptions(page);
		await page.getByRole("button", { name: "Reorganize" }).click();
		await expect(page).toHaveURL(/\/mix\/reorganize$/);
		const organizer = page.getByRole("region", { name: "Reorganize sections" });
		const nutrientShapeHandle = organizer.getByRole("button", {
			name: "Drag Nutrient shape to reorder",
		});
		const readSectionOrder = () =>
			organizer
				.locator("[data-mix-section-id]")
				.evaluateAll((elements) =>
					elements.map((element) =>
						element.getAttribute("data-mix-section-id"),
					),
				);
		await expect.poll(readSectionOrder).toEqual(initialAnalysisOrder);
		await nutrientShapeHandle.focus();
		// The outgoing options sheet must not reclaim focus from the new workspace.
		await expect(
			page.getByRole("dialog", { name: "Recipe options" }),
		).toHaveCount(0);
		await expect(nutrientShapeHandle).toBeFocused();
		expect(
			await organizer
				.locator("[data-fixed-mix-section-id]")
				.evaluateAll((rows) =>
					rows.map((row) => row.getAttribute("data-fixed-mix-section-id")),
				),
		).toEqual(initialOrder.slice(0, 2));
		await expect(
			organizer.locator('[data-mix-section-id="suggested-adjustments"]'),
		).toHaveCount(0);
		const unavailableSuggestions = organizer.locator(
			'[data-unavailable-section-id="suggested-adjustments"]',
		);
		await expect(unavailableSuggestions).toContainText(
			"No ingredient amount adjustments are suggested for this recipe.",
		);
		await expect(
			unavailableSuggestions.getByRole("checkbox", {
				name: "Show when available Suggested adjustments",
				exact: true,
			}),
		).toBeChecked();
		await nutrientShapeHandle.press("Home");
		await expect(organizer.locator('[aria-live="polite"]')).toHaveText(
			`Nutrient shape moved to position 1 of ${initialAnalysisOrder.length}.`,
		);
		await expect.poll(readSectionOrder).toEqual(movedAnalysisOrder);
		await expect(nutrientShapeHandle).toBeEnabled();
		await organizer.getByRole("button", { name: "Move Goals up" }).click();
		await expect.poll(readSectionOrder).toEqual(initialAnalysisOrder);
		await expect(nutrientShapeHandle).toBeEnabled();

		const originalViewport = page.viewportSize();
		for (const width of [320, 390, 822, 1280]) {
			await page.setViewportSize({ width, height: 900 });
			await page.emulateMedia({
				colorScheme: width === 390 || width === 1280 ? "dark" : "light",
				reducedMotion:
					width === 390 || width === 1280 ? "reduce" : "no-preference",
			});
			const hiddenText = await organizer
				.locator(".visually-hidden")
				.evaluateAll(
					(elements) =>
						elements.length > 0 &&
						elements.every(
							(element) =>
								element.getBoundingClientRect().width <= 1 &&
								element.getBoundingClientRect().height <= 1,
						),
				);
			expect(hiddenText).toBe(true);
			const rows = await organizer
				.locator("[data-mix-section-id]")
				.evaluateAll((elements) =>
					elements.map((element) => {
						const handle = element.querySelector<HTMLButtonElement>(
							".mix-section-organizer__drag-handle",
						)!;
						const label = element.querySelector<HTMLElement>(
							".mix-section-organizer__label",
						)!;
						const actions = element.querySelector<HTMLElement>(
							".mix-section-organizer__actions",
						)!;
						return {
							id: element.getAttribute("data-mix-section-id"),
							labelFits: label.scrollWidth <= label.clientWidth + 1,
							separateActions:
								handle.getBoundingClientRect().right <=
									actions.getBoundingClientRect().left + 1 ||
								handle.getBoundingClientRect().bottom <=
									actions.getBoundingClientRect().top + 1,
							rowFits: element.scrollWidth <= element.clientWidth + 1,
						};
					}),
				);
			expect(rows, `Organizer controls at ${width}px`).toHaveLength(
				initialAnalysisOrder.length,
			);
			for (const row of rows)
				expect(row).toMatchObject({
					labelFits: true,
					separateActions: true,
					rowFits: true,
				});
			await page.screenshot({
				path: testInfo.outputPath(`organizer-${width}.png`),
				animations: "disabled",
			});
		}
		if (originalViewport) await page.setViewportSize(originalViewport);
		await expect(
			organizer.getByRole("checkbox", { name: "Show Goals", exact: true }),
		).toBeChecked();
		// Real pointer input on both visible drag targets must move the same row.
		for (const pointerTarget of ["name", "grip"] as const) {
			await page.emulateMedia({
				colorScheme: "dark",
				reducedMotion: pointerTarget === "name" ? "no-preference" : "reduce",
			});
			const sourceLocator = organizer
				.locator('[data-mix-section-id="nutrient-shape"]')
				.locator(
					pointerTarget === "name"
						? ".mix-section-organizer__label"
						: ".mix-section-organizer__drag-handle svg",
				);
			const goalsHandle = organizer.getByRole("button", {
				name: "Drag Goals to reorder",
			});
			await sourceLocator.scrollIntoViewIfNeeded();
			const source = await sourceLocator.boundingBox();
			const target = await goalsHandle.boundingBox();
			if (!source || !target)
				throw new Error("Organizer drag handles unavailable");
			await page.mouse.move(
				source.x + source.width / 2,
				source.y + source.height / 2,
			);
			await page.mouse.down();
			await page.mouse.move(
				target.x + target.width / 2,
				target.y + target.height / 4,
				{ steps: 10 },
			);
			await page.mouse.up();
			await expect.poll(readSectionOrder).toEqual(movedAnalysisOrder);
			await expect(nutrientShapeHandle).toBeEnabled();
			await page.screenshot({
				path: testInfo.outputPath(`organizer-${pointerTarget}-reordered.png`),
				animations: "disabled",
			});
			if (pointerTarget === "name") {
				await organizer.getByRole("button", { name: "Move Goals up" }).click();
				await expect.poll(readSectionOrder).toEqual(initialAnalysisOrder);
				await expect(nutrientShapeHandle).toBeEnabled();
			}
		}
		await expect
			.poll(
				async () =>
					(await captureLocalQaMixSectionPreferences(testInfo.parallelIndex))
						.order,
			)
			.toEqual(persistedOrder);
		await organizer.getByRole("button", { name: "Done" }).click();
		await expect(page).toHaveURL(/\/mix$/);
		await expect.poll(readRenderedOrder).toEqual(expectedRenderedOrder);
		await page.screenshot({
			path: testInfo.outputPath("mix-organizer-applied.png"),
			animations: "disabled",
		});
		await page.reload();
		await waitForAppReady(page);
		await expect.poll(readRenderedOrder).toEqual(expectedRenderedOrder);
		await page.screenshot({
			path: testInfo.outputPath("mix-organizer-after-reload.png"),
			animations: "disabled",
		});
		await expect
			.poll(
				async () =>
					(await captureLocalQaMixSectionPreferences(testInfo.parallelIndex))
						.order,
			)
			.toEqual(persistedOrder);
	} finally {
		if (!page.isClosed()) await page.close();
		try {
			await restoreLocalQaMixGoalConfiguration(
				testInfo.parallelIndex,
				originalGoals,
			);
		} finally {
			await restoreLocalQaMixSectionPreferences(
				testInfo.parallelIndex,
				originalSections,
			);
		}
	}
});

test("the Mix save dialog accepts text and cancels without saving", async ({
	page,
}) => {
	await page.goto("/mix");
	await waitForAppReady(page);
	await mixHeaderSaveButton(page).click();

	const dialog = page.getByRole("dialog", { name: /Save/i });
	await expect(dialog).toBeVisible();
	const nameInput = dialog.getByLabel("Recipe name");
	await nameInput.fill("Playwright draft recipe");
	await expect(nameInput).toHaveValue("Playwright draft recipe");
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await expect(dialog).toBeHidden();
});

test("Mix recipes save once, reject duplicate names, and preserve overwrite and save-as-new snapshots @smoke @compatibility", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated browser worker owns this saved-recipe persistence lifecycle.",
	);

	const recipePrefix = "QA Goal Persistence Mix";
	const originalGoalConfiguration = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	try {
		await deleteLocalQaSavedRecipesByNamePrefix(
			testInfo.parallelIndex,
			recipePrefix,
		);
		await saveLocalQaMixState(testInfo.parallelIndex, persistenceMixState);
		await saveLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			persistenceGoals,
		);

		await page.goto("/mix");
		await waitForAppReady(page);
		let selectedSection = await openMixSection(
			page,
			".selected-ingredients-panel",
		);
		const spinachQuantity = selectedSection.getByRole("spinbutton", {
			name: "Quantity for Spinach, Raw",
		});
		await spinachQuantity.fill("45");
		await expect(spinachQuantity).toHaveValue("45");

		let { goalsSection } = await openMixGoals(page);
		const proteinGoal = goalsSection.getByRole("spinbutton", {
			name: "Goal value for Protein in g",
		});
		await proteinGoal.fill("32");
		await proteinGoal.blur();
		await expect(
			page.getByText("Unsaved changes", { exact: true }),
		).toBeVisible();

		await mixHeaderSaveButton(page).click();
		await expect(page).toHaveURL(/\/mix\/save$/);
		let dialog = page.getByRole("dialog", { name: "Review & Save Recipe" });
		await expect(dialog.locator(".save-goal-review__row")).toHaveCount(2);
		await expect(
			dialog.locator('.save-goal-review__row[data-nutrient-label="Protein"]'),
		).toContainText("Goal ≥32 g");
		await dialog.getByLabel("Recipe name").fill(recipePrefix);
		await dialog.getByRole("button", { name: "Cancel" }).click();
		await expect(page).toHaveURL(/\/mix$/);
		await expect
			.poll(
				async () =>
					(
						await readLocalQaSavedRecipesByNamePrefix(
							testInfo.parallelIndex,
							recipePrefix,
						)
					).length,
			)
			.toBe(0);

		await saveCurrentMixAsNew(page, recipePrefix);
		await expect(page.locator(".mix-header")).toContainText(recipePrefix);
		await expect(mixHeaderSaveButton(page)).toBeDisabled();
		await expect(
			page.getByText("Unsaved changes", { exact: true }),
		).toHaveCount(0);
		await expect
			.poll(
				async () =>
					(
						await readLocalQaSavedRecipesByNamePrefix(
							testInfo.parallelIndex,
							recipePrefix,
						)
					).length,
			)
			.toBe(1);

		await page.reload();
		await waitForAppReady(page);
		await expect(page.locator(".mix-header")).toContainText(recipePrefix);
		await expect(mixHeaderSaveButton(page)).toBeDisabled();
		selectedSection = await openMixSection(page, ".selected-ingredients-panel");
		await expect(
			selectedSection.getByRole("spinbutton", {
				name: "Quantity for Spinach, Raw",
			}),
		).toHaveValue("45");
		({ goalsSection } = await openMixGoals(page));
		await expect(
			goalsSection.getByRole("spinbutton", {
				name: "Goal value for Protein in g",
			}),
		).toHaveValue("32");

		await selectedSection
			.getByRole("spinbutton", { name: "Quantity for Spinach, Raw" })
			.fill("46");
		await mixHeaderSaveButton(page).click();
		dialog = page.getByRole("dialog", { name: "Review & Save Recipe" });
		await expect(dialog.getByLabel("Recipe name")).toHaveValue(recipePrefix);
		await dialog.getByRole("button", { name: "Save as New" }).click();
		await expect(dialog.getByRole("alert")).toContainText(
			"You already have a saved recipe with this name.",
		);
		await expect
			.poll(
				async () =>
					(
						await readLocalQaSavedRecipesByNamePrefix(
							testInfo.parallelIndex,
							recipePrefix,
						)
					).length,
			)
			.toBe(1);
		await dialog.getByRole("button", { name: "Cancel" }).click();

		await page.goto("/saved");
		await waitForAppReady(page);
		let savedCard = await openSavedRecipeCard(page, recipePrefix);
		await openSavedRecipeInMix(page, recipePrefix);
		await expect(page).toHaveURL(/\/mix$/);
		await expect(page.locator(".mix-header")).toContainText(recipePrefix);
		await expect(mixHeaderSaveButton(page)).toBeDisabled();

		selectedSection = await openMixSection(page, ".selected-ingredients-panel");
		await selectedSection
			.getByRole("spinbutton", { name: "Quantity for Spinach, Raw" })
			.fill("52");
		await mixHeaderSaveButton(page).click();
		dialog = page.getByRole("dialog", { name: "Review & Save Recipe" });
		await dialog.getByRole("button", { name: "Overwrite Existing" }).click();
		await expect(dialog).toBeHidden();
		await expect(mixHeaderSaveButton(page)).toBeDisabled();

		await page.reload();
		await waitForAppReady(page);
		selectedSection = await openMixSection(page, ".selected-ingredients-panel");
		await expect(
			selectedSection.getByRole("spinbutton", {
				name: "Quantity for Spinach, Raw",
			}),
		).toHaveValue("52");

		const copiedRecipeName = `${recipePrefix} Copy`;
		await selectedSection
			.getByRole("spinbutton", { name: "Quantity for Spinach, Raw" })
			.fill("60");
		await mixHeaderSaveButton(page).click();
		dialog = page.getByRole("dialog", { name: "Review & Save Recipe" });
		await dialog.getByLabel("Recipe name").fill(copiedRecipeName);
		await dialog.getByRole("button", { name: "Save as New" }).click();
		await expect(dialog).toBeHidden();
		await expect(page.locator(".mix-header")).toContainText(copiedRecipeName);
		await expect
			.poll(async () =>
				(
					await readLocalQaSavedRecipesByNamePrefix(
						testInfo.parallelIndex,
						recipePrefix,
					)
				).map((recipe) => recipe.name),
			)
			.toEqual([recipePrefix, copiedRecipeName]);

		await page.reload();
		await waitForAppReady(page);
		selectedSection = await openMixSection(page, ".selected-ingredients-panel");
		await expect(
			selectedSection.getByRole("spinbutton", {
				name: "Quantity for Spinach, Raw",
			}),
		).toHaveValue("60");
		await page.goto("/saved");
		await waitForAppReady(page);
		savedCard = await openSavedRecipeCard(page, recipePrefix);
		await expect(savedCard).toBeVisible();
		await expect(
			await openSavedRecipeCard(page, copiedRecipeName),
		).toBeVisible();
	} finally {
		await deleteLocalQaSavedRecipesByNamePrefix(
			testInfo.parallelIndex,
			recipePrefix,
		);
		await restoreLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			originalGoalConfiguration,
		);
	}
});

test("Mix reset actions cancel safely, preserve their intended state, detach saved identity, and survive reload", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated browser worker owns this recipe reset persistence lifecycle.",
	);

	const recipeName = "QA Reset Persistence Mix";
	const originalGoalConfiguration = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	const persistenceGoalSignature = JSON.stringify(persistenceGoals);
	const currentGoalSignature = async () =>
		JSON.stringify(
			(await captureLocalQaMixGoalConfiguration(testInfo.parallelIndex)).goals,
		);
	const expectSelectedIngredientCount = async (count: number) => {
		if (count === 0) {
			await expect(page.locator(".selected-ingredients-panel")).toHaveCount(0);
			await expect(page.locator(".mix-ingredient-amount-card")).toHaveCount(0);
			return;
		}
		const selectedSection = await openMixSection(
			page,
			".selected-ingredients-panel",
		);
		await expect(
			selectedSection.getByRole("spinbutton", { name: /^Quantity for / }),
		).toHaveCount(count);
	};
	const cancelReset = async (
		actionLabel: string,
		dialogName: string,
		expectedPath: RegExp,
	) => {
		const options = await openMixOptions(page);
		await options
			.getByRole("button", { name: actionLabel, exact: true })
			.click();
		await expect(page).toHaveURL(expectedPath);
		const confirmation = page.getByRole("alertdialog", { name: dialogName });
		await expect(confirmation).toBeVisible();
		await confirmation
			.getByRole("button", { name: "Cancel", exact: true })
			.click();
		await expect(page).toHaveURL(/\/mix$/);
	};
	const confirmReset = async (
		actionLabel: string,
		dialogName: string,
		confirmLabel: string,
	) => {
		const options = await openMixOptions(page);
		await options
			.getByRole("button", { name: actionLabel, exact: true })
			.click();
		const confirmation = page.getByRole("alertdialog", { name: dialogName });
		await confirmation
			.getByRole("button", { name: confirmLabel, exact: true })
			.click();
		await expect(page).toHaveURL(/\/mix$/);
	};

	try {
		await deleteLocalQaSavedRecipesByNamePrefix(
			testInfo.parallelIndex,
			recipeName,
		);
		await saveLocalQaMixState(testInfo.parallelIndex, persistenceMixState);
		await saveLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			persistenceGoals,
		);
		await page.goto("/mix");
		await waitForAppReady(page);
		await saveCurrentMixAsNew(page, recipeName);

		const options = await openMixOptions(page);
		await options
			.getByRole("button", { name: "Reset goals to default", exact: true })
			.click();
		await expect(page).toHaveURL(/\/mix\/reset-goals$/);
		await expect(
			page.getByRole("alertdialog", { name: "Reset nutrition goals?" }),
		).toBeVisible();
		await page.goBack();
		await expect(page).toHaveURL(/\/mix\/options$/);
		await expect(
			page.getByRole("dialog", { name: "Recipe options" }),
		).toBeVisible();
		await page.goForward();
		await expect(page).toHaveURL(/\/mix\/reset-goals$/);
		await page.reload();
		await waitForAppReady(page);
		const resetGoalsConfirmation = page.getByRole("alertdialog", {
			name: "Reset nutrition goals?",
		});
		await expect(resetGoalsConfirmation).toBeVisible();
		await resetGoalsConfirmation
			.getByRole("button", { name: "Cancel", exact: true })
			.click();
		await expect(page.locator(".mix-header")).toContainText(recipeName);
		await expect.poll(currentGoalSignature).toBe(persistenceGoalSignature);
		await expectSelectedIngredientCount(4);

		await cancelReset(
			"Clear all ingredients",
			"Clear selected ingredients?",
			/\/mix\/clear-ingredients$/,
		);
		await cancelReset(
			"Reset everything",
			"Reset the entire recipe?",
			/\/mix\/reset-all$/,
		);
		await expect(page.locator(".mix-header")).toContainText(recipeName);
		await expectSelectedIngredientCount(4);

		await confirmReset(
			"Reset goals to default",
			"Reset nutrition goals?",
			"Reset goals",
		);
		await expect(page.locator(".mix-header")).not.toContainText(recipeName);
		await expectSelectedIngredientCount(4);
		await expect.poll(currentGoalSignature).not.toBe(persistenceGoalSignature);
		await page.reload();
		await waitForAppReady(page);
		await expect(page.locator(".mix-header")).not.toContainText(recipeName);
		await expectSelectedIngredientCount(4);

		await loadSavedRecipe(page, recipeName);
		await confirmReset(
			"Clear all ingredients",
			"Clear selected ingredients?",
			"Clear ingredients",
		);
		await expect(page.locator(".mix-header")).not.toContainText(recipeName);
		await expectSelectedIngredientCount(0);
		await expect.poll(currentGoalSignature).toBe(persistenceGoalSignature);
		await page.reload();
		await waitForAppReady(page);
		await expectSelectedIngredientCount(0);
		await expect.poll(currentGoalSignature).toBe(persistenceGoalSignature);

		await loadSavedRecipe(page, recipeName);
		await confirmReset(
			"Reset everything",
			"Reset the entire recipe?",
			"Reset all",
		);
		await expect(page.locator(".mix-header")).not.toContainText(recipeName);
		await expectSelectedIngredientCount(0);
		await expect.poll(currentGoalSignature).not.toBe(persistenceGoalSignature);
		const resetGoalSignature = await currentGoalSignature();
		await page.goBack();
		await expect(page).toHaveURL(/\/mix\/options$/);
		await expect(
			page.getByRole("dialog", { name: "Recipe options" }),
		).toBeVisible();
		await expectSelectedIngredientCount(0);
		await expect.poll(currentGoalSignature).toBe(resetGoalSignature);
		await page.goForward();
		await expect(page).toHaveURL(/\/mix$/);
		await expectSelectedIngredientCount(0);
		await expect.poll(currentGoalSignature).toBe(resetGoalSignature);
		await page.reload();
		await waitForAppReady(page);
		await expectSelectedIngredientCount(0);
		await expect.poll(currentGoalSignature).toBe(resetGoalSignature);
	} finally {
		await deleteLocalQaSavedRecipesByNamePrefix(
			testInfo.parallelIndex,
			recipeName,
		);
		await restoreLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			originalGoalConfiguration,
		);
	}
});

test("Mix reset confirmations keep focus while Recipe options closes and return it to the options launcher", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated browser worker owns this recipe state.",
	);

	const originalGoalConfiguration = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	try {
		await saveLocalQaMixState(testInfo.parallelIndex, persistenceMixState);
		await page.goto("/mix");
		await waitForAppReady(page);
		await emulateWebKitClickFocus(page);
		const launcher = page.getByRole("button", { name: "Open recipe options" });
		for (const [actionLabel, dialogName] of [
			["Clear all ingredients", "Clear selected ingredients?"],
			["Reset everything", "Reset the entire recipe?"],
		] as const) {
			const options = await openMixOptions(page);
			await options
				.getByRole("button", { name: actionLabel, exact: true })
				.click();
			const confirmation = page.getByRole("alertdialog", {
				name: dialogName,
			});
			const cancel = confirmation.getByRole("button", {
				name: "Cancel",
				exact: true,
			});
			await expect(cancel).toBeFocused();
			// Let the options sheet finish closing and run its focus restoration;
			// it must not pull focus behind the open confirmation.
			await expect(options).toHaveCount(0);
			await page.evaluate(
				() =>
					new Promise<void>((resolve) =>
						requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
					),
			);
			await expect(cancel).toBeFocused();
			await cancel.click();
			await expect(confirmation).toBeHidden();
			await expect(page).toHaveURL(/\/mix$/);
			await expect(launcher).toBeFocused();
		}
	} finally {
		await restoreLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			originalGoalConfiguration,
		);
	}
});

test("reopening a Mix draft or a saved recipe re-evaluates its foods against the current official recalls", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One worker owns this account's Mix draft and saved recipes.",
	);
	type StoredFood = Record<string, Json | undefined>;
	const originalGoalConfiguration = await captureLocalQaMixGoalConfiguration(
		testInfo.parallelIndex,
	);
	const [cleanRecord] = await readLocalQaSavedRecipesByNamePrefix(
		testInfo.parallelIndex,
		"QA Morning Green",
	);
	expect(cleanRecord).toBeDefined();
	const cleanRecipe = cleanRecord.recipe;
	const withoutSavedAlerts = ({ safetyAlerts: _saved, ...food }: StoredFood) =>
		food;
	// Marketside Iceberg Salad is covered by the seeded Taylor Fresh Foods recall.
	const recalledFood = withoutSavedAlerts(
		await readLocalQaCatalogFoodByBarcode("00681131328944"),
	);
	const headingFor = (food: StoredFood) =>
		new RegExp(`^${escapeRegularExpression(String(food.description))}$`, "i");
	const cleanFoods = ((cleanRecipe.foods ?? []) as StoredFood[]).map(
		withoutSavedAlerts,
	);
	expect(cleanFoods.length).toBeGreaterThan(1);
	const servingMaps = (foods: StoredFood[]) => ({
		servingGrams: Object.fromEntries(
			foods.map((food) => [Number(food.fdcId), 100]),
		),
		servingQuantities: Object.fromEntries(
			foods.map((food) => [Number(food.fdcId), 100]),
		),
		servingUnits: Object.fromEntries(
			foods.map((food) => [Number(food.fdcId), "g"]),
		),
	});
	const toDraft = (foods: StoredFood[]) =>
		({
			version: 1,
			foods,
			selectedFoodIds: foods.map((food) => food.fdcId),
			selected: cleanRecipe.selected,
			options: cleanRecipe.options,
			servingCount: 1,
			...servingMaps(foods),
		}) as Json;
	const resolvedAlert: Json = {
		id: "qa-resolved-recall",
		providerKey: "fda",
		sourceName: "QA fixture",
		sourceAttribution: "QA fixture",
		alertType: "recall",
		status: "ongoing",
		productDescription: "QA recall resolved after the draft was saved",
		sourceUrl: "https://www.fda.gov/",
		matchType: "exact_gtin",
		requiresPackageCheck: true,
		detectedAt: "2026-01-01T00:00:00.000Z",
	};
	const recipePrefix = "QA Recall Draft Check";
	const selectedCard = async (heading: RegExp) => {
		const panel = await openMixSection(page, ".selected-ingredients-panel");
		return panel.locator(".mix-ingredient-amount-card").filter({
			has: page.getByRole("heading", { name: heading }),
		});
	};
	const officialNotice = (card: ReturnType<typeof page.locator>) =>
		card.getByRole("region", { name: "Official food safety alerts" });

	try {
		await deleteLocalQaSavedRecipesByNamePrefix(
			testInfo.parallelIndex,
			recipePrefix,
		);
		// A draft saved before the recall was published stores the food without alerts.
		await saveLocalQaMixState(
			testInfo.parallelIndex,
			toDraft([recalledFood, cleanFoods[0]]),
		);
		const qaAccount = getLocalQaAccountForWorker(testInfo.parallelIndex);
		await signInLocalQaAccount({
			page,
			email: qaAccount.email,
			nextPath: "/mix",
		});
		const reopenedCard = await selectedCard(headingFor(recalledFood));
		await expect(reopenedCard).toHaveCount(1);
		await expect(reopenedCard).toHaveAttribute("data-warning-tone", "danger");
		await expect(officialNotice(reopenedCard)).toBeVisible();
		await expect(officialNotice(reopenedCard)).toContainText(
			"This product may be part of an active recall.",
		);

		// A stored alert that no current official notice matches is dropped.
		await saveLocalQaMixState(
			testInfo.parallelIndex,
			toDraft([
				{ ...cleanFoods[0], safetyAlerts: [resolvedAlert] },
				...cleanFoods.slice(1),
			]),
		);
		await page.goto("/mix");
		await waitForAppReady(page);
		const resolvedCard = await selectedCard(headingFor(cleanFoods[0]));
		await expect(resolvedCard).toHaveCount(1);
		await expect(officialNotice(resolvedCard)).toHaveCount(0);
		await expect(resolvedCard).not.toHaveAttribute(
			"data-warning-tone",
			"danger",
		);

		// Loading a saved recipe whose snapshot predates the recall applies the same evaluation.
		const recipeName = `${recipePrefix} ${randomUUID().slice(0, 8)}`;
		const recipeFoods = [recalledFood, cleanFoods[0]];
		await saveLocalQaSavedRecipe(testInfo.parallelIndex, {
			...cleanRecipe,
			id: randomUUID(),
			name: recipeName,
			createdAt: Date.now(),
			foods: recipeFoods,
			servingCount: 1,
			...servingMaps(recipeFoods),
		});
		await page.goto("/saved");
		await waitForAppReady(page);
		await openSavedRecipeInMix(page, recipeName);
		await waitForAppReady(page);
		await expect(page.locator(".mix-header")).toContainText(recipeName);
		const restoredCard = await selectedCard(headingFor(recalledFood));
		await expect(restoredCard).toHaveCount(1);
		await expect(officialNotice(restoredCard)).toBeVisible();
	} finally {
		await deleteLocalQaSavedRecipesByNamePrefix(
			testInfo.parallelIndex,
			recipePrefix,
		);
		await restoreLocalQaMixGoalConfiguration(
			testInfo.parallelIndex,
			originalGoalConfiguration,
		);
	}
});

test("phone nutrition keeps each number beside its unit for a large batch @mobile", async ({
	page,
}, info) => {
	const original = await captureLocalQaMixGoalConfiguration(info.parallelIndex);
	const nutrient = (
		nutrientId: number,
		nutrientName: string,
		value: number,
	) => ({
		nutrientId,
		nutrientName,
		nutrientNumber: String(nutrientId),
		unitName: nutrientId === 1008 ? "KCAL" : "G",
		value,
	});
	const food: FoodItem = {
		fdcId: -9874133,
		description: "QA large batch food",
		foodNutrients: [
			nutrient(1008, "Energy", 100),
			nutrient(1003, "Protein", 10),
			nutrient(1005, "Carbohydrate, by difference", 12),
			nutrient(1004, "Total Fat", 3),
			nutrient(1079, "Fiber, total dietary", 2),
		],
	};
	try {
		// Goals add their own tracked nutrients, so this account starts with none.
		await saveLocalQaMixGoalConfiguration(info.parallelIndex, []);
		// A large batch gives four-digit calories, the longest value a phone row holds.
		await saveLocalQaMixState(info.parallelIndex, {
			version: 1,
			selected: [1008, 1003, 1005, 1004],
			options: [
				{ id: 1008, label: "Calories" },
				{ id: 1003, label: "Protein" },
				{ id: 1005, label: "Carbohydrates" },
				{ id: 1004, label: "Total Fat" },
			],
			foods: [food] as unknown as Json[],
			selectedFoodIds: [food.fdcId],
			servingGrams: { [food.fdcId]: 7300 },
			servingQuantities: { [food.fdcId]: 7300 },
			servingUnits: { [food.fdcId]: "g" },
			servingCount: 1,
			nutritionView: "per_mix",
		});
		await page.goto("/mix");
		await waitForAppReady(page);
		const summary = page
			.getByRole("complementary", {
				name: /^(?:Recipe summary|Live nutrition overview)$/,
			})
			.filter({ visible: true })
			.first();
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
	} finally {
		if (!page.isClosed()) await page.close();
		await restoreLocalQaMixGoalConfiguration(info.parallelIndex, original);
	}
});
