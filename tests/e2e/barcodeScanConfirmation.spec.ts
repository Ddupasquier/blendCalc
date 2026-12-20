import type { Page } from "@playwright/test";
import { expect, test, waitForAppReady } from "./support/browserTest";
import { getLocalQaAccountForWorker } from "./support/localQaAccounts";

const sharedProduct = {
	name: "Jalapeno Sauce, Jalapeno",
	barcode: "00072360002031",
	scannedValue: "072360002031",
};
const unknownBarcode = "04006381333931";

/** Stands in for the camera: every frame reads the barcode set on the page. */
const installScannerStandIn = (page: Page) =>
	page.addInitScript(() => {
		const scanWindow = window as typeof window & {
			scanStandInValue?: string;
			BarcodeDetector?: unknown;
		};
		scanWindow.BarcodeDetector = class {
			detect() {
				return Promise.resolve(
					scanWindow.scanStandInValue
						? [{ rawValue: scanWindow.scanStandInValue, format: "upc_a" }]
						: [],
				);
			}
		};
		Object.defineProperty(navigator, "mediaDevices", {
			configurable: true,
			value: {
				getUserMedia: () => {
					const canvas = document.createElement("canvas");
					canvas.width = 64;
					canvas.height = 64;
					const context = canvas.getContext("2d");
					// A stream only starts playing once frames arrive.
					let frame = 0;
					const paint = () => {
						frame += 1;
						if (context) {
							context.fillStyle = frame % 2 ? "#222" : "#333";
							context.fillRect(0, 0, 64, 64);
						}
					};
					paint();
					setInterval(paint, 100);
					return Promise.resolve(canvas.captureStream());
				},
			},
		});
	});

const setScannedValue = (page: Page, value: string) =>
	page.evaluate((nextValue) => {
		(window as typeof window & { scanStandInValue?: string }).scanStandInValue =
			nextValue;
	}, value);

const scan = async (page: Page, value: string) => {
	await setScannedValue(page, value);
	await page
		.getByRole("button", { name: "Add ingredient", exact: true })
		.click();
	await page
		.getByRole("button", { name: "Scan the barcode", exact: true })
		.click();
};

test("a scanned barcode shows one confirmation card @compatibility @mobile", async ({
	page,
}, testInfo) => {
	const account = getLocalQaAccountForWorker(testInfo.parallelIndex);
	testInfo.annotations.push({
		type: "QA account",
		description: account.email,
	});
	await installScannerStandIn(page);
	await page.goto("/ingredients/fridge");
	await waitForAppReady(page);

	await scan(page, sharedProduct.scannedValue);

	const dialog = page.getByRole("dialog", { name: "Is this your product?" });
	await expect(dialog).toBeVisible();
	await expect(
		dialog.getByText(`Barcode ${sharedProduct.barcode}`),
	).toBeVisible();
	await expect(dialog.getByText(/^Filled in from /)).toBeVisible();
	await expect(dialog.getByLabel("Food name")).toBeHidden();
	await expect(
		dialog.getByRole("button", { name: "Fix something", exact: true }),
	).toBeVisible();
	await expect(
		dialog.getByRole("button", {
			name: /^(Add to Fridge|Already saved|Move to Fridge)$/,
		}),
	).toBeVisible();

	await dialog.getByRole("button", { name: /^See all \d+ values?$/ }).click();
	await expect(
		dialog.getByRole("button", { name: /^Hide all \d+ values?$/ }),
	).toHaveAttribute("aria-expanded", "true");

	await dialog
		.getByRole("button", { name: "Fix something", exact: true })
		.click();
	const form = page.getByRole("dialog", { name: "Type it in" });
	await expect(form.getByLabel("Food name")).toBeVisible();
	await expect(form.getByLabel("Food name")).not.toHaveValue("");
});

/** Leave the worker's Fridge as it was found. */
const removeSavedProduct = async (page: Page) => {
	await page.goto("/ingredients/fridge");
	await waitForAppReady(page);
	const actions = page.getByRole("button", {
		name: `Open actions for ${sharedProduct.name}`,
		exact: true,
	});
	if (!(await actions.isVisible())) return;
	await actions.click();
	const sheet = page.getByRole("dialog").filter({
		has: page.getByRole("button", { name: /Remove from Fridge$/ }),
	});
	await sheet.getByRole("button", { name: "Remove from Fridge" }).click();
	await sheet
		.getByRole("button", { name: "Tap again: Remove from Fridge" })
		.click();
	await expect(actions).toHaveCount(0);
};

test("a complete scanned product is saved to the Fridge in one tap @compatibility @mobile", async ({
	page,
}) => {
	await installScannerStandIn(page);
	await removeSavedProduct(page);

	await scan(page, sharedProduct.scannedValue);
	const dialog = page.getByRole("dialog", { name: "Is this your product?" });
	await dialog
		.getByRole("button", { name: "Add to Fridge", exact: true })
		.click();

	try {
		await expect(dialog).toBeHidden();
		await expect(page.getByText("Added to Fridge.")).toBeVisible();
	} finally {
		await removeSavedProduct(page);
	}
});

test("an unknown scanned barcode offers Type it in and Scan again @compatibility @mobile", async ({
	page,
}) => {
	await installScannerStandIn(page);
	await page.route(`**/api/products/barcode/${unknownBarcode}`, (route) =>
		route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({ status: "not-found", barcode: unknownBarcode }),
		}),
	);
	await page.goto("/ingredients/fridge");
	await waitForAppReady(page);

	await scan(page, "4006381333931");

	const dialog = page.getByRole("dialog", {
		name: "We don't have this one yet",
	});
	await expect(dialog).toBeVisible();
	await expect(dialog.getByText(`Barcode ${unknownBarcode}`)).toBeVisible();

	// Nothing is in view this time, so the scanner stays open.
	await setScannedValue(page, "");
	await dialog.getByRole("button", { name: "Scan again", exact: true }).click();
	await expect(
		page.getByRole("dialog", { name: "Scan barcode" }),
	).toBeVisible();
	await expect(page.getByLabel("Live camera preview")).toBeVisible();
});
