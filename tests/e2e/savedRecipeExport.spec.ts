import { readFile } from "node:fs/promises";
import type { Locator, TestInfo } from "@playwright/test";
import { expect, test } from "./support/browserTest";
import { readLocalQaSavedRecipesByNamePrefix } from "./support/localQaDatabase";
import {
	SHARE_LINK,
	activate,
	buildRecipeVariant,
	closeShareSheet,
	expectNoHorizontalOverflow,
	installShareStub,
	openRecipeCard,
	openShareSheet,
	readBaselineRecipe,
	useProteinOnly,
	withSeededRecipes,
} from "./support/savedRecipeSharing";

const PNG_SIGNATURE = Buffer.from([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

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
					const card = await openRecipeCard(page, testInfo, recipe.name);
					const sheet = await openShareSheet(page, testInfo, card);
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
			const card = await openRecipeCard(page, testInfo, recipe.name);
			const sheet = await openShareSheet(page, testInfo, card);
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
			const card = await openRecipeCard(page, testInfo, recipe.name);
			const sheet = await openShareSheet(page, testInfo, card);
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
			const card = await openRecipeCard(page, testInfo, recipe.name);
			const sheet = await openShareSheet(page, testInfo, card);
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
				card.getByRole("button", { name: "Share recipe", exact: true }),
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
	const card = await openRecipeCard(page, testInfo, "QA Export Berry Mix");
	const share = card.getByRole("button", { name: "Share recipe", exact: true });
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
	const card = await openRecipeCard(page, testInfo, "QA Export Berry Mix");
	const sheet = await openShareSheet(page, testInfo, card);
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
