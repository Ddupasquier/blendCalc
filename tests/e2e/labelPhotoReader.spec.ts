import type { Page } from "@playwright/test";
import { expect, test, waitForAppReady } from "./support/browserTest";

const completedJob = {
	job: {
		id: "01234567-89ab-4cde-8f01-23456789abcd",
		status: "completed",
		result: {
			candidates: [
				{
					nutrientId: 1008,
					nutrientName: "Calories",
					value: 120,
					unitName: "KCAL",
				},
				{
					nutrientId: 1004,
					nutrientName: "Total Fat",
					value: 2,
					unitName: "G",
				},
				{
					nutrientId: 1005,
					nutrientName: "Carbohydrate",
					value: 20,
					unitName: "G",
				},
				{ nutrientId: 1003, nutrientName: "Protein", value: 5, unitName: "G" },
				// Heavier than the serving it is in, so it cannot be true as read.
				{ nutrientId: 1079, nutrientName: "Fiber", value: 300, unitName: "G" },
			],
			qualitativeFacts: [],
			serving: { label: "1 cup", gramWeight: 240 },
			confidence: 93,
		},
		errorCode: null,
		expiresAt: "2099-01-01T00:00:00.000Z",
	},
};

/** Stands in for the label reader, which needs a hosted model or minutes of OCR. */
const answerLabelReads = (page: Page) =>
	page.route("**/api/nutrition-label-ocr/jobs", (route) =>
		route.fulfill({ status: 201, json: completedJob }),
	);

test("a label photo is read when chosen and fills the form @compatibility @mobile", async ({
	page,
}) => {
	await answerLabelReads(page);
	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);
	const dialog = page.getByRole("dialog", { name: "Type it in" });

	await dialog
		.locator("summary")
		.filter({ hasText: "Fill in from a label photo" })
		.click();
	const reader = dialog.getByRole("region", { name: "Read a label photo" });
	await expect(
		reader.getByText(/It is read as soon as you choose it/),
	).toBeVisible();
	await expect(reader.getByRole("slider")).toHaveCount(0);

	const { default: sharp } = await import("sharp");
	const labelPhoto = await sharp({
		create: {
			width: 320,
			height: 480,
			channels: 3,
			background: { r: 250, g: 250, b: 250 },
		},
	})
		.jpeg({ quality: 80 })
		.toBuffer();
	await reader
		.getByLabel("Choose existing nutrition facts photo")
		.setInputFiles({
			name: "nutrition-label.jpg",
			mimeType: "image/jpeg",
			buffer: labelPhoto,
		});

	await expect(
		reader.getByText(
			"Filled in 5 values from your photo. Compare them with the package.",
		),
	).toBeVisible({ timeout: 30_000 });
	await expect(dialog.getByLabel(/^Calories \(kcal\)/)).toHaveValue("120");
	await expect(dialog.getByLabel(/^Total Fat \(g\)/)).toHaveValue("2");
	await expect(dialog.getByLabel(/^Protein \(g\)/)).toHaveValue("5");
	await expect(dialog.getByRole("spinbutton", { name: /^Grams/ })).toHaveValue(
		"240",
	);

	// The impossible value waits for the person and is never filled on its own.
	const held = reader.getByRole("checkbox", { name: /: 300 g \(more than / });
	await expect(held).not.toBeChecked();
	await expect(
		reader.getByRole("button", { name: "Use checked values", exact: true }),
	).toBeDisabled();
});
