import { expect, test, waitForAppReady } from "./support/browserTest";

test("Type it in previews the saved card as it is filled in @compatibility @mobile", async ({
	page,
}) => {
	await page.goto("/ingredients/fridge/manual-entry");
	await waitForAppReady(page);

	const dialog = page.getByRole("dialog", { name: "Type it in" });
	const preview = dialog.getByRole("group", { name: "Fridge card preview" });
	await expect(
		dialog.getByRole("heading", { name: "How it will look in your Fridge" }),
	).toBeVisible();
	await expect(preview).toContainText("Your food's name");
	await expect(preview).toContainText("Category and Calories");

	await dialog.getByLabel("Food name").fill("Preview Protein Bar");
	await expect(preview).toContainText("Preview Protein Bar");

	await dialog.getByRole("button", { name: "Category" }).click();
	await dialog
		.getByRole("searchbox", { name: "Search categories" })
		.fill("Jams");
	await dialog.getByRole("button", { name: "Jams", exact: true }).click();
	await expect(preview).toContainText("Jams");

	await dialog.getByLabel(/^Calories \(kcal\)/).fill("210");
	await expect(preview).toContainText("Jams · 210 kcal per serving");

	// The card names the list the food is headed for.
	await dialog.getByRole("combobox", { name: "Add after saving" }).click();
	await page
		.getByRole("option", { name: "Shopping List", exact: true })
		.click();
	await expect(
		dialog.getByRole("heading", {
			name: "How it will look in your Shopping List",
		}),
	).toBeVisible();
	await dialog.getByRole("combobox", { name: "Add after saving" }).click();
	await page.getByRole("option", { name: "Fridge", exact: true }).click();

	// A photo is never required: without a barcode the card keeps its symbol.
	await expect(
		dialog.getByText("A food saved just for you shows its category symbol."),
	).toBeVisible();
	await expect(dialog.getByRole("button", { name: "Add a photo" })).toHaveCount(
		0,
	);

	const viewport = page.viewportSize();
	const fields = await dialog.getByLabel("Food name").boundingBox();
	const card = await preview.boundingBox();
	expect(fields).not.toBeNull();
	expect(card).not.toBeNull();
	if (viewport && viewport.width >= 1024) {
		// Desktop: a centered dialog with the card beside the fields.
		expect(card!.x).toBeGreaterThan(fields!.x + fields!.width);
		const box = await dialog.locator(".sheet-base__panel").boundingBox();
		expect(box).not.toBeNull();
		const leftGap = box!.x;
		const rightGap = viewport.width - (box!.x + box!.width);
		expect(Math.abs(leftGap - rightGap)).toBeLessThanOrEqual(2);
	} else {
		// Phones: one column, the card after the fields.
		expect(card!.y).toBeGreaterThan(fields!.y + fields!.height);
	}
});
