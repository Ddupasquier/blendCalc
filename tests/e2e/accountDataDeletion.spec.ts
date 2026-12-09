import {
	expect,
	signInLocalQaAccount,
	test,
	waitForAppReady,
} from "./support/browserTest";
import { createLocalQaDisposableAccount } from "./support/localQaDisposableAccount";

// Each scenario owns a disposable account so the shared QA personas stay intact.
test.use({ storageState: { cookies: [], origins: [] } });

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5174";

test("deleting account data wipes private rows, keeps the sign-in and lands on the signed-out notice", async ({
	page,
}) => {
	const account = await createLocalQaDisposableAccount();
	try {
		expect(await account.countRows("profiles")).toBe(1);
		expect(await account.countRows("user_shared_product_favorites")).toBe(1);

		await signInLocalQaAccount({
			page,
			email: account.email,
			nextPath: "/profile",
		});

		const accountDataSection = page
			.locator(".profile-settings-section")
			.filter({ has: page.getByRole("heading", { name: "Account data" }) });
		await accountDataSection
			.getByRole("button", { name: /Delete account data/ })
			.click();

		const sheet = page.getByRole("dialog", { name: "Delete account data" });
		await expect(sheet).toBeVisible();
		await expect(page).toHaveURL(
			(url) => url.pathname === "/profile/delete-account-data",
		);
		await expect(sheet.getByText("This cannot be undone")).toBeVisible();
		await expect(sheet.getByText("What stays.")).toBeVisible();

		const deleteButton = sheet.getByRole("button", {
			name: "Delete my account data",
		});
		await expect(deleteButton).toBeDisabled();

		const confirmation = sheet.getByLabel("Confirmation");
		await confirmation.fill("remove");
		await expect(deleteButton).toBeDisabled();
		await confirmation.fill("DELETE");
		await expect(deleteButton).toBeEnabled();

		await deleteButton.click();
		const confirmButton = sheet.getByRole("button", {
			name: "Confirm deletion",
		});
		await expect(confirmButton).toBeVisible();
		await expect(
			sheet.getByText(/Select confirm again to permanently delete/),
		).toBeVisible();
		await confirmButton.click();

		await expect(page).toHaveURL(
			(url) =>
				url.pathname === "/auth" &&
				url.searchParams.get("notice") === "account_data_deleted",
		);
		await expect(
			page.getByText("Your account data was deleted", { exact: true }),
		).toBeVisible();

		expect(await account.countRows("profiles")).toBe(0);
		expect(await account.countRows("user_shared_product_favorites")).toBe(0);
		expect(await account.countRows("user_tutorial_preferences")).toBe(0);
		expect(await account.authUserExists()).toBe(true);

		// The old session is gone: Profile is no longer reachable without signing in.
		await page.goto("/profile");
		await expect(page).toHaveURL(
			(url) =>
				url.pathname === "/" && url.searchParams.get("next") === "/profile",
		);

		// The same sign-in returns to an empty account.
		await signInLocalQaAccount({
			page,
			email: account.email,
			nextPath: "/profile",
		});
		await waitForAppReady(page);
		await expect(
			page.getByRole("heading", { name: "Your profile" }),
		).toBeVisible();
		await expect(
			page.locator(".profile-identity-summary__copy strong"),
		).not.toHaveText("Deletion Fixture");
	} finally {
		await account.cleanup();
	}
});

test("signed-out visitors cannot trigger account data deletion", async ({
	page,
}) => {
	// SvelteKit answers a JSON-accepting action request with the redirect as data.
	const response = await page.request.post("/profile?/deleteAccountData", {
		headers: { origin: baseURL, accept: "application/json" },
		form: { confirmation: "delete" },
	});
	expect(response.ok()).toBe(true);
	expect(await response.json()).toMatchObject({
		type: "redirect",
		status: 303,
		location: "/auth?next=%2Fprofile",
	});
});
