import type { Locator, Page } from "@playwright/test";

/**
 * The Mix header's Save action. Its accessible name is its visible text, which the
 * Review & Save sheet's confirm button shares while that sheet is open, so tests
 * address the header control through the header.
 */
export const mixHeaderSaveButton = (page: Page): Locator =>
	page
		.locator(".mix-header")
		.getByRole("button", { name: "Save recipe", exact: true });
