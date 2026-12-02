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
