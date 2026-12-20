import { expect, type Locator, type Page } from "@playwright/test";

/** Open Add ingredient, which starts on its search field. */
export const openIngredientSearch = async (page: Page) => {
	const search = page.getByRole("combobox", {
		name: "Search ingredients",
		exact: true,
	});
	if (await search.isVisible()) return;
	const searchRouteOpen = /^\/ingredients\/(?:fridge|shopping)\/search$/.test(
		new URL(page.url()).pathname,
	);
	if (!searchRouteOpen)
		await page
			.getByRole("button", { name: "Add ingredient", exact: true })
			.click();
	await expect(search).toBeVisible();
};

/** Follow the same unified entry a user sees, including its routed search view. */
export const openManualIngredientEntry = async (page: Page) => {
	const method = page.getByRole("button", {
		name: "Type it in",
		exact: true,
	});
	if (!(await method.isVisible()))
		await page
			.getByRole("button", { name: "Add ingredient", exact: true })
			.click();
	await method.click();
};

/** Open the form's collapsed row for brand, barcode, label format and the other nutrients. */
export const openMoreFromLabel = async (dialog: Locator) => {
	const summary = dialog
		.locator("summary")
		.filter({ hasText: "More from the label" });
	const details = summary.locator("xpath=..");
	if ((await details.getAttribute("open")) === null) await summary.click();
	await expect(details).toHaveAttribute("open", "");
};

/**
 * Start selection the way a user does without a long press: open a card's
 * actions and choose Select item. The card starts selected.
 */
export const startIngredientSelection = async (page: Page, card: Locator) => {
	await card.scrollIntoViewIfNeeded();
	await card.getByRole("button", { name: /^Open actions for / }).click();
	const select = page
		.getByRole("dialog")
		.getByRole("button", { name: "Select item", exact: true });
	await select.click();
	await expect(select).toBeHidden();
	await expect(
		page.getByRole("button", { name: "Select all", exact: true }),
	).toBeVisible();
	await expect(card.locator(".saved-ingredient-card__select")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
};
