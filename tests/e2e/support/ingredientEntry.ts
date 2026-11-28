import type { Page } from "@playwright/test";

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
