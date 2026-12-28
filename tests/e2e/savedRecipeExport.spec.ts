import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Locator, Page, TestInfo } from "@playwright/test";
import {
	expect,
	scrollIntoViewAndSettle,
	test,
	waitForAppReady,
} from "./support/browserTest";
import {
	getAuthenticatedLocalQaDatabaseClient,
	readLocalQaSavedRecipesByNamePrefix,
} from "./support/localQaDatabase";
import type { Json } from "$lib/types/database.types";
import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";

const SHARE_LINK = "https://www.blendcalc.food";
const PNG_SIGNATURE = Buffer.from([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

/**
 * How the stubbed browser behaves:
 * - clipboard: no share sheet, text is copied;
 * - share: a share sheet for text only, so image sharing is unsupported;
 * - share-files: a share sheet that also accepts files;
 * - share-cancel: a share sheet the person closes without sharing.
 */
type ShareStubMode = "clipboard" | "share" | "share-files" | "share-cancel";

type CapturedImageShare = { name: string; type: string; size: number };

const installShareStub = async (page: Page, mode: ShareStubMode) => {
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

const activate = async (locator: Locator, testInfo: TestInfo) => {
	if (testInfo.project.use.hasTouch) await locator.tap();
	else await locator.click();
};

const buildRecipeVariant = (
	baseline: SavedRecipe,
	mutate: (recipe: SavedRecipe) => void,
) => {
	const recipe = structuredClone(baseline);
	recipe.id = randomUUID();
	recipe.createdAt = Date.now();
	mutate(recipe);
	return recipe;
};

const useProteinOnly = (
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

const withSeededRecipes = async (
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

const readBaselineRecipe = async (testInfo: TestInfo) => {
	const [baseline] = await readLocalQaSavedRecipesByNamePrefix(
		testInfo.parallelIndex,
		"QA Export Berry Mix",
	);
	expect(baseline).toBeDefined();
	return baseline.recipe as unknown as SavedRecipe;
};

const openRecipeDetails = async (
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
	// The search moves the matching card into place; press it once it holds still.
	const detailsButton = page.getByRole("button", {
		name: `Details for ${recipeName}`,
		exact: true,
	});
	await scrollIntoViewAndSettle(detailsButton);
	await activate(detailsButton, testInfo);
	const details = page.getByRole("dialog", { name: recipeName, exact: true });
	await expect(details).toBeVisible();
	// Sharing starts after the panel's motion; touch projects exercise the same
	// input a phone user actually uses.
	await details.evaluate(async (element) => {
		await Promise.all(
			element
				.getAnimations({ subtree: true })
				.map((animation) => animation.finished.catch(() => undefined)),
		);
	});
	return details;
};

const openShareSheet = async (
	page: Page,
	testInfo: TestInfo,
	details: Locator,
) => {
	await activate(
		details.getByRole("button", { name: "Share recipe", exact: true }),
		testInfo,
	);
	const sheet = page.getByRole("dialog", { name: "Share recipe" });
	await expect(sheet).toBeVisible();
	return sheet;
};

const closeShareSheet = async (
	page: Page,
	testInfo: TestInfo,
	sheet: Locator,
) => {
	if (testInfo.project.use.hasTouch)
		await sheet.getByRole("button", { name: "Close sheet" }).tap();
	else await page.keyboard.press("Escape");
	await expect(sheet).toBeHidden();
};

const createStoryImage = async (sheet: Locator, testInfo: TestInfo) => {
	await activate(
		sheet.getByRole("button", { name: "Create Story image" }),
		testInfo,
	);
	const image = sheet.getByRole("img", { name: /^Story image of / });
	await expect(image).toBeVisible();
	await expect
		.poll(() =>
			image.evaluate((element) => {
				const img = element as HTMLImageElement;
				return img.complete && img.naturalWidth > 0
					? [img.naturalWidth, img.naturalHeight]
					: null;
			}),
		)
		.toEqual([1080, 1920]);
	await expect(sheet.getByText("1080 × 1920 PNG")).toBeVisible();
	return image;
};

const expectNoHorizontalOverflow = async (page: Page) => {
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= window.innerWidth,
		),
	).toBe(true);
};

for (const transport of ["clipboard", "share"] as const) {
	test(
		`saved recipe ${transport} keeps the link and distinguishes complete, partial, missing and zero nutrition`,
		{ tag: ["@compatibility", "@mobile"] },
		async ({ page }, testInfo) => {
			const baseline = await readBaselineRecipe(testInfo);
			const captured = await installShareStub(page, transport);
			const scenarios = ["complete", "partial", "unknown", "zero"] as const;
			const recipes = scenarios.map((scenario) =>
				buildRecipeVariant(baseline, (recipe) => {
					recipe.name = `QA Export ${scenario} ${recipe.id.slice(0, 8)}`;
					useProteinOnly(recipe, (index) =>
						scenario === "unknown" || (scenario === "partial" && index === 1)
							? null
							: scenario === "zero" || index === 1
								? 0
								: 10,
					);
					if (scenario === "complete") recipe.servingCount = 3;
				}),
			);
			await withSeededRecipes(testInfo, recipes, async () => {
				for (const [index, scenario] of scenarios.entries()) {
					const recipe = recipes[index];
					const before = await readLocalQaSavedRecipesByNamePrefix(
						testInfo.parallelIndex,
						recipe.name,
					);
					const details = await openRecipeDetails(page, testInfo, recipe.name);
					const sheet = await openShareSheet(page, testInfo, details);
					await activate(
						sheet.getByRole("button", {
							name:
								transport === "clipboard"
									? "Copy recipe text"
									: "Share recipe text",
						}),
						testInfo,
					);
					await expect(
						sheet.getByText(
							transport === "clipboard"
								? "Recipe copied to your clipboard."
								: "Recipe shared.",
							{ exact: true },
						),
					).toBeVisible();
					const exportedText = captured.text;
					expect(exportedText.startsWith(`${recipe.name}\n`)).toBe(true);
					expect(exportedText).toContain("Ingredients\n- 100 g");
					expect(
						exportedText.endsWith(`\nCreated with blendCalc\n${SHARE_LINK}`),
					).toBe(true);
					expect(exportedText.includes("Makes 3 servings")).toBe(
						scenario === "complete",
					);
					const expected =
						scenario === "partial"
							? "Protein: 10 g known; total incomplete (1 of 2 ingredients)"
							: scenario === "unknown"
								? "Protein: Unknown (no calculable nutrient data)"
								: scenario === "zero"
									? "Protein: 0 g"
									: "Protein: 10 g";
					expect(exportedText).toContain(expected);
					expect(exportedText.includes("Nutrition is incomplete")).toBe(
						scenario === "partial" || scenario === "unknown",
					);
					expect(
						await readLocalQaSavedRecipesByNamePrefix(
							testInfo.parallelIndex,
							recipe.name,
						),
					).toEqual(before);
					await expectNoHorizontalOverflow(page);
					await closeShareSheet(page, testInfo, sheet);
				}
			});
		},
	);
}

test(
	"saved recipe Story image shares a 1080×1920 PNG and counts what it cannot list",
	{ tag: ["@mobile"] },
	async ({ page }, testInfo) => {
		const baseline = await readBaselineRecipe(testInfo);
		const captured = await installShareStub(page, "share-files");
		const recipe = buildRecipeVariant(baseline, (variant) => {
			variant.name = `QA Story ${variant.id.slice(0, 8)} overnight tropical mango pineapple coconut chia smoothie bowl with toasted almonds, lime and a very long name`;
			useProteinOnly(variant, (index) => (index === 1 ? null : 10));
			const [first] = variant.foods;
			variant.foods = Array.from({ length: 30 }, (_, index) => ({
				...first,
				fdcId: 910001 + index,
				description: `Long ingredient ${index + 1} with a descriptive name that runs past the column`,
			}));
			variant.servingGrams = Object.fromEntries(
				variant.foods.map((food) => [food.fdcId, 100]),
			);
			variant.servingQuantities = { ...variant.servingGrams };
			variant.servingUnits = Object.fromEntries(
				variant.foods.map((food) => [food.fdcId, "g"]),
			);
			variant.servingCount = 2;
		});
		await withSeededRecipes(testInfo, [recipe], async () => {
			const before = await readLocalQaSavedRecipesByNamePrefix(
				testInfo.parallelIndex,
				recipe.name,
			);
			const details = await openRecipeDetails(page, testInfo, recipe.name);
			const sheet = await openShareSheet(page, testInfo, details);
			const image = await createStoryImage(sheet, testInfo);
			const alt = await image.getAttribute("alt");
			expect(alt).toContain(recipe.name);
			expect(alt).toContain("30 ingredients");
			expect(alt).toContain("whole-recipe nutrition estimates for 1 nutrient");
			expect(alt).toContain("www.blendcalc.food");
			expect(alt).toMatch(/\d+ ingredients counted but not listed/);
			await expect(
				sheet.getByText(
					/counts the remaining \d+; the recipe text includes every ingredient/,
				),
			).toBeVisible();
			await activate(
				sheet.getByRole("button", { name: "Share Story image" }),
				testInfo,
			);
			await expect(
				sheet.getByText("Story image shared.", { exact: true }),
			).toBeVisible();
			expect(captured.image).not.toBeNull();
			expect(captured.image?.name).toMatch(
				/^qa-story-[a-z0-9]+-overnight.*-blendcalc-story\.png$/,
			);
			expect(captured.image?.type).toBe("image/png");
			expect(captured.image?.size ?? 0).toBeGreaterThan(20_000);
			const downloadPromise = page.waitForEvent("download");
			await activate(
				sheet.getByRole("button", { name: "Download Story image" }),
				testInfo,
			);
			const download = await downloadPromise;
			const savedPath = testInfo.outputPath("long-recipe-story-image.png");
			await download.saveAs(savedPath);
			await testInfo.attach("long-recipe-story-image", {
				path: savedPath,
				contentType: "image/png",
			});
			expect(
				await readLocalQaSavedRecipesByNamePrefix(
					testInfo.parallelIndex,
					recipe.name,
				),
			).toEqual(before);
			await expectNoHorizontalOverflow(page);
			await closeShareSheet(page, testInfo, sheet);
		});
	},
);

test(
	"saved recipe Story image falls back to a PNG download when the browser cannot share files",
	{ tag: ["@mobile"] },
	async ({ page }, testInfo) => {
		const baseline = await readBaselineRecipe(testInfo);
		await installShareStub(page, "share");
		const recipe = buildRecipeVariant(baseline, (variant) => {
			variant.name = `QA Story download ${variant.id.slice(0, 8)}`;
			useProteinOnly(variant, () => 10);
		});
		await withSeededRecipes(testInfo, [recipe], async () => {
			const details = await openRecipeDetails(page, testInfo, recipe.name);
			const sheet = await openShareSheet(page, testInfo, details);
			await createStoryImage(sheet, testInfo);
			await expect(
				sheet.getByRole("button", { name: "Share Story image" }),
			).toHaveCount(0);
			await expect(
				sheet.getByText(/cannot share images directly/),
			).toBeVisible();
			const downloadPromise = page.waitForEvent("download");
			await activate(
				sheet.getByRole("button", { name: "Download Story image" }),
				testInfo,
			);
			const download = await downloadPromise;
			expect(download.suggestedFilename()).toBe(
				`qa-story-download-${recipe.id.slice(0, 8)}-blendcalc-story.png`,
			);
			const savedPath = testInfo.outputPath("story-image.png");
			await download.saveAs(savedPath);
			const bytes = await readFile(savedPath);
			expect(bytes.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
			expect(bytes.length).toBeGreaterThan(20_000);
			await testInfo.attach("story-image", {
				path: savedPath,
				contentType: "image/png",
			});
			await expect(sheet.getByText(/Story image downloaded\./)).toBeVisible();
			await closeShareSheet(page, testInfo, sheet);
		});
	},
);

test(
	"saved recipe sharing treats a closed share sheet as cancellation and keeps the recipe",
	{ tag: ["@compatibility", "@mobile"] },
	async ({ page }, testInfo) => {
		const baseline = await readBaselineRecipe(testInfo);
		await installShareStub(page, "share-cancel");
		const recipe = buildRecipeVariant(baseline, (variant) => {
			variant.name = `QA Story cancel ${variant.id.slice(0, 8)}`;
			useProteinOnly(variant, () => 10);
		});
		await withSeededRecipes(testInfo, [recipe], async () => {
			const before = await readLocalQaSavedRecipesByNamePrefix(
				testInfo.parallelIndex,
				recipe.name,
			);
			const details = await openRecipeDetails(page, testInfo, recipe.name);
			const sheet = await openShareSheet(page, testInfo, details);
			await activate(
				sheet.getByRole("button", { name: "Share recipe text" }),
				testInfo,
			);
			await createStoryImage(sheet, testInfo);
			await activate(
				sheet.getByRole("button", { name: "Share Story image" }),
				testInfo,
			);
			await expect(
				sheet.getByRole("button", { name: "Share Story image" }),
			).toBeEnabled();
			await expect(sheet.getByText(/could not be shared/)).toHaveCount(0);
			await expect(sheet.getByText(/shared\./)).toHaveCount(0);
			await expect(sheet).toBeVisible();
			expect(
				await readLocalQaSavedRecipesByNamePrefix(
					testInfo.parallelIndex,
					recipe.name,
				),
			).toEqual(before);
			await closeShareSheet(page, testInfo, sheet);
			await expect(
				details.getByRole("button", { name: "Share recipe", exact: true }),
			).toBeVisible();
		});
	},
);

test("saved recipe sharing works from the keyboard and returns focus to the Share control", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"Keyboard operation is covered in desktop Chromium.",
	);
	await installShareStub(page, "share-files");
	const details = await openRecipeDetails(
		page,
		testInfo,
		"QA Export Berry Mix",
	);
	const share = details.getByRole("button", {
		name: "Share recipe",
		exact: true,
	});
	await share.focus();
	await page.keyboard.press("Enter");
	const sheet = page.getByRole("dialog", { name: "Share recipe" });
	await expect(sheet).toBeVisible();
	await sheet.getByRole("button", { name: "Create Story image" }).focus();
	await page.keyboard.press("Enter");
	await expect(
		sheet.getByRole("img", { name: /^Story image of QA Export Berry Mix/ }),
	).toBeVisible();
	await sheet.getByRole("button", { name: "Download Story image" }).focus();
	await expect(
		sheet.getByRole("button", { name: "Download Story image" }),
	).toBeFocused();
	const downloadPromise = page.waitForEvent("download");
	await page.keyboard.press("Enter");
	const download = await downloadPromise;
	expect(download.suggestedFilename()).toBe(
		"qa-export-berry-mix-blendcalc-story.png",
	);
	const savedPath = testInfo.outputPath("berry-mix-story-image.png");
	await download.saveAs(savedPath);
	await testInfo.attach("berry-mix-story-image", {
		path: savedPath,
		contentType: "image/png",
	});
	await expect(sheet.getByText(/Story image downloaded\./)).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(sheet).toBeHidden();
	await expect(share).toBeFocused();
});

test("saved recipe fallback writes readable text with the link to the real Chromium clipboard", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"Native clipboard permissions are covered in desktop Chromium.",
	);
	await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
	await page.addInitScript(() =>
		Object.defineProperty(navigator, "share", {
			configurable: true,
			value: undefined,
		}),
	);
	const details = await openRecipeDetails(
		page,
		testInfo,
		"QA Export Berry Mix",
	);
	const sheet = await openShareSheet(page, testInfo, details);
	await sheet.getByRole("button", { name: "Copy recipe text" }).click();
	await expect(
		sheet.getByText("Recipe copied to your clipboard.", { exact: true }),
	).toBeVisible();
	const text = await page.evaluate(() => navigator.clipboard.readText());
	expect(text).toContain("QA Export Berry Mix\n\nIngredients\n");
	expect(text).toContain("- 100 g");
	expect(text).toContain("- 170 g");
	expect(text).toContain("\n\nNutrition totals\n");
	expect(text.endsWith(`\nCreated with blendCalc\n${SHARE_LINK}`)).toBe(true);
});
