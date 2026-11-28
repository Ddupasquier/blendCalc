import type { Page } from "@playwright/test";

/** Open search through the same method chooser used by Ingredients. */
export const openIngredientSearch = async (page: Page) => {
	if (
		await page
			.getByRole("combobox", { name: "Search ingredients", exact: true })
			.isVisible()
	)
		return;
	const method = page.getByRole("button", {
		name: "Search foods",
		exact: true,
	});
	if (!(await method.isVisible()))
		await page
			.getByRole("button", { name: "Add ingredient", exact: true })
			.click();
	await method.click();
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
