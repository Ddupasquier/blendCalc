import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { readZipArchive } from "../fixtures/zipArchive";
import { expect, signInLocalQaAccount, test } from "./support/browserTest";
import {
	createLocalQaServiceRoleDatabaseClient,
	resetLocalQaAccountDataExportLimits,
} from "./support/localQaDatabase";
import { createLocalQaDisposableAccount } from "./support/localQaDisposableAccount";

// The populated QA persona holds every exported category, including seeded catalog
// submissions. The scenario only reads it; the export limit it spends is reset.
test.use({ storageState: { cookies: [], origins: [] } });

const populatedAccountEmail = "qa-user@blendcalc.local";

type ExportDocument = {
	profile: { displayName: string } | null;
	foodPreferences: object | null;
	savedRecipes: {
		name: string;
		ingredients: unknown[];
		nutritionTotals: unknown[];
	}[];
	customFoods: unknown[];
	fridge: unknown[];
	shoppingList: unknown[];
	catalogSubmissions: { productName: string; status: string }[];
	mixGoals: unknown[];
	emailPreferences: unknown[];
	mixGoalPresets: unknown[];
};

test("a person downloads their own account data once an hour", async ({
	page,
	unexpectedBrowserErrors,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One browser project owns the shared export limit for this persona.",
	);

	// Another account's private rows must never reach this export.
	const otherAccount = await createLocalQaDisposableAccount();
	const otherMarker = `Other account ${randomUUID()}`;
	const admin = await createLocalQaServiceRoleDatabaseClient();
	try {
		const otherProfile = await admin
			.from("profiles")
			.update({ bio: otherMarker })
			.eq("user_id", otherAccount.userId);
		expect(otherProfile.error).toBeNull();
		const otherRecipe = await admin.from("saved_drinks").insert({
			id: randomUUID(),
			user_id: otherAccount.userId,
			name: `${otherMarker} recipe`,
			drink: { name: `${otherMarker} recipe`, foods: [] },
		});
		expect(otherRecipe.error).toBeNull();
		await resetLocalQaAccountDataExportLimits();

		await signInLocalQaAccount({
			page,
			email: populatedAccountEmail,
			nextPath: "/profile",
		});
		const accountDataSection = page
			.locator(".profile-settings-section")
			.filter({ has: page.getByRole("heading", { name: "Account data" }) });
		await accountDataSection
			.getByRole("button", { name: /Download account data/ })
			.click();

		const sheet = page.getByRole("dialog", { name: "Download account data" });
		await expect(sheet).toBeVisible();
		await expect(page).toHaveURL(
			(url) => url.pathname === "/profile/download-account-data",
		);
		await expect(sheet.getByText("One ZIP file.")).toBeVisible();

		const downloadButton = sheet.getByRole("button", {
			name: "Download my data",
		});
		const downloadEvent = page.waitForEvent("download");
		await downloadButton.click();
		const download = await downloadEvent;
		expect(download.suggestedFilename()).toMatch(
			/^blendcalc-account-data-\d{4}-\d{2}-\d{2}\.zip$/,
		);
		await expect(sheet.getByText("Download started")).toBeVisible();

		const entries = readZipArchive(await readFile(await download.path()));
		const entryNames = entries.map((entry) => entry.name);
		expect(entryNames).toEqual(
			expect.arrayContaining([
				"README.txt",
				"account-data.json",
				"saved-recipe-ingredients.csv",
				"saved-recipe-nutrition.csv",
			]),
		);
		const readEntry = (name: string) =>
			entries.find((entry) => entry.name === name)?.content.toString("utf8") ??
			"";
		const documentText = readEntry("account-data.json");
		const exported = JSON.parse(documentText) as ExportDocument;

		expect(exported.profile?.displayName).toBeTruthy();
		expect(exported.foodPreferences).not.toBeNull();
		expect(exported.savedRecipes.length).toBeGreaterThan(0);
		expect(
			exported.savedRecipes.every(
				(recipe) =>
					recipe.ingredients.length > 0 &&
					Array.isArray(recipe.nutritionTotals),
			),
		).toBe(true);
		expect(exported.customFoods.length).toBeGreaterThan(0);
		expect(exported.fridge.length).toBeGreaterThan(0);
		expect(exported.shoppingList.length).toBeGreaterThan(0);
		expect(exported.mixGoals.length).toBeGreaterThan(0);
		expect(exported.catalogSubmissions).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					productName: "QA Reviewable Pantry Crisps",
					status: "pending",
				}),
			]),
		);
		expect(Array.isArray(exported.emailPreferences)).toBe(true);
		expect(Array.isArray(exported.mixGoalPresets)).toBe(true);

		const ingredientCsv = readEntry("saved-recipe-ingredients.csv");
		// The byte-order mark lets spreadsheet apps read the file as UTF-8.
		expect(ingredientCsv.startsWith("﻿")).toBe(true);
		const ingredientRows = ingredientCsv.slice(1).trimEnd().split("\r\n");
		expect(ingredientRows[0]).toBe(
			"Recipe ID,Recipe,Saved at,Servings,Ingredient,Brand,Amount,Grams",
		);
		expect(ingredientRows.length).toBeGreaterThan(1);
		expect(readEntry("saved-recipe-nutrition.csv")).toContain(
			"Recipe ID,Recipe,Nutrient,Total,Status",
		);

		for (const entry of entries) {
			const text = entry.content.toString("utf8");
			expect(text).not.toContain(otherMarker);
			expect(text).not.toContain(otherAccount.email);
			expect(text).not.toContain(otherAccount.userId);
		}

		// The server allows one export per account per hour.
		await downloadButton.click();
		await expect(
			sheet.getByText(/You can download your account data once an hour/),
		).toBeVisible();
		await expect(sheet.getByText("Download started")).toBeHidden();
		// Chromium logs the refused request; any other console or page error still fails.
		const refusedExportLogs = unexpectedBrowserErrors.filter((error) =>
			error.startsWith(
				"console.error: Failed to load resource: the server responded with a status of 429",
			),
		);
		expect(refusedExportLogs.length).toBeLessThanOrEqual(1);
		for (const error of refusedExportLogs) {
			unexpectedBrowserErrors.splice(unexpectedBrowserErrors.indexOf(error), 1);
		}
	} finally {
		await resetLocalQaAccountDataExportLimits();
		await otherAccount.cleanup();
	}
});

test("signed-out visitors cannot download account data", async ({
	page,
	baseURL,
}) => {
	// Production builds refuse a POST without the Origin header a browser always sends.
	expect(baseURL).toBeTruthy();
	const response = await page.request.post("/api/account-data-export", {
		headers: { origin: new URL(baseURL ?? "").origin },
	});
	expect(response.status()).toBe(401);
	expect(await response.json()).toMatchObject({ code: "AUTH_REQUIRED" });
});
