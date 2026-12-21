import { expect, type Page } from "@playwright/test";

/** Follow the ordinary recipe-open action and explicitly replace a dirty draft. */
export const openSavedRecipeInMix = async (page: Page, name: string) => {
	await page
		.getByRole("button", { name: `Open ${name} as your recipe`, exact: true })
		.click();
	const confirmation = page.getByRole("alertdialog", {
		name: "Replace your current recipe?",
		exact: true,
	});
	await expect
		.poll(
			async () =>
				/^\/mix(?:\/|$)/.test(new URL(page.url()).pathname) ||
				(await confirmation.isVisible()),
		)
		.toBe(true);
	if (await confirmation.isVisible()) {
		await confirmation
			.getByRole("button", { name: "Open saved recipe", exact: true })
			.click();
	}
	await expect(page).toHaveURL(/\/mix(?:[/?#]|$)/);
};
