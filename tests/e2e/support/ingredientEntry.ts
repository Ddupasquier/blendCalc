import { expect, type Page } from "@playwright/test";

/** Open search through the same method chooser used by Ingredients. */
export const openIngredientSearch = async (page: Page) => {
	const search = page.getByRole("combobox", {
		name: "Search ingredients",
		exact: true,
	});
	if (await search.isVisible()) return;
	const method = page.getByRole("button", {
		name: "Search foods",
		exact: true,
	});
	const searchRouteOpen = /^\/ingredients\/(?:fridge|shopping)\/search$/.test(
		new URL(page.url()).pathname,
	);
	if (!searchRouteOpen)
		await page
			.getByRole("button", { name: "Add ingredient", exact: true })
			.click();
	await expect
		.poll(async () => (await search.isVisible()) || (await method.isVisible()))
		.toBe(true);
	if (await search.isVisible()) return;
	await method.click();
	await expect(search).toBeVisible();
};

/** Follow the same unified entry a user sees, including its routed search view. */
export const openManualIngredientEntry = async (page: Page) => {
	const method = page.getByRole("button", {
		name: "Enter from a label",
		exact: true,
	});
	if (!(await method.isVisible()))
		await page
			.getByRole("button", { name: "Add ingredient", exact: true })
			.click();
	await method.click();
};
