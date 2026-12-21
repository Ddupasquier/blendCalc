import { mixHeaderSaveButton } from "./support/mixHeader";
import { openIngredientSearch } from "./support/ingredientEntry";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, waitForAppReady } from "./support/browserTest";

const accessibilityRoutes = [
	"/ingredients/fridge",
	"/ingredients/fridge/search",
	"/ingredients/fridge/manual-entry",
	"/ingredients/fridge/filters",
	"/ingredients/fridge/nutrition/9200001",
	"/mix",
	"/saved",
	"/profile",
] as const;

for (const route of accessibilityRoutes) {
	test(
		`${route} has no automatically detectable structural WCAG A or AA violations`,
		{ tag: "@mobile" },
		async ({ page }, testInfo) => {
			test.skip(
				!["desktop-chromium", "mobile-chromium"].includes(
					testInfo.project.name,
				),
				"Automated semantic scans run at desktop and phone sizes in Chromium.",
			);
			await page.goto(route);
			await waitForAppReady(page);
			if (route === "/ingredients/fridge/search")
				await openIngredientSearch(page);

			const results = await new AxeBuilder({ page })
				.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
				.disableRules(["color-contrast"])
				.analyze();

			expect(results.violations).toEqual([]);
		},
	);
}

test(
	"/mix names controls by their visible text and nests headings one level at a time",
	{ tag: "@mobile" },
	async ({ page }, testInfo) => {
		test.skip(
			!["desktop-chromium", "mobile-chromium"].includes(testInfo.project.name),
			"Automated semantic scans run at desktop and phone sizes in Chromium.",
		);
		await page.goto("/mix");
		await waitForAppReady(page);
		await expect(mixHeaderSaveButton(page)).toBeVisible();
		// The recipe title is the page h1, every section title is an h2 and the
		// summary's inner collapse is an h3, so the outline descends one level at a time.
		await expect(
			page.getByRole("heading", { level: 1, name: "New recipe" }),
		).toBeVisible();
		await expect(
			page.getByRole("heading", { level: 2, name: /^Selected ingredients/u }),
		).toBeVisible();
		await expect(
			page.getByRole("heading", {
				level: 3,
				name: "Servings and nutrition choices",
			}),
		).toBeVisible();

		const results = await new AxeBuilder({ page })
			.withRules(["label-content-name-mismatch", "heading-order"])
			.analyze();

		expect(results.violations).toEqual([]);
	},
);
