import type { Page } from "@playwright/test";
import { expect, test, waitForAppReady } from "./support/browserTest";
import { getAuthenticatedLocalQaDatabaseClient } from "./support/localQaDatabase";
import {
	activate,
	buildRecipeVariant,
	closeShareSheet,
	expectNoHorizontalOverflow,
	installShareStub,
	openRecipeCard,
	openShareSheet,
	readBaselineRecipe,
	useProteinOnly,
	withSeededRecipes,
} from "./support/savedRecipeSharing";

const UNAVAILABLE_TITLE = "This recipe link isn’t available";
const NOT_FOUND_LOG =
	"console.error: Failed to load resource: the server responded with a status of 404 (Not Found)";

const expectUnavailableLink = async (
	page: Page,
	unexpectedBrowserErrors: string[],
	path: string,
) => {
	const response = await page.goto(path);
	expect(response?.status()).toBe(404);
	expect(response?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
	await expect(
		page.getByRole("heading", { level: 1, name: UNAVAILABLE_TITLE }),
	).toBeVisible();
	// Some engines log the intended 404 document once; every other error still fails.
	const notFoundLog = unexpectedBrowserErrors.indexOf(NOT_FOUND_LOG);
	if (notFoundLog >= 0) unexpectedBrowserErrors.splice(notFoundLog, 1);
};

test(
	"an owner creates a recipe link, shares it everywhere and turns it off",
	{ tag: ["@compatibility", "@mobile"] },
	async ({ page, unexpectedBrowserErrors }, testInfo) => {
		const baseline = await readBaselineRecipe(testInfo);
		const captured = await installShareStub(page, "clipboard");
		const recipe = buildRecipeVariant(baseline, (variant) => {
			variant.name = `QA Link ${variant.id.slice(0, 8)} & friends`;
			useProteinOnly(variant, () => 10);
		});
		await withSeededRecipes(testInfo, [recipe], async () => {
			let card = await openRecipeCard(page, testInfo, recipe.name);
			let sheet = await openShareSheet(page, testInfo, card);
			await activate(
				sheet.getByRole("button", { name: /Create a recipe link/ }),
				testInfo,
			);
			await expect(
				sheet.getByText("Link ready. Anyone with it can view this recipe.", {
					exact: true,
				}),
			).toBeVisible();
			const field = sheet.getByRole("textbox", {
				name: `Link to ${recipe.name}`,
			});
			await expect(field).toHaveValue(/\/r\/[A-Za-z0-9]{10}$/);
			const url = await field.inputValue();
			const path = new URL(url).pathname;
			expect(new URL(url).origin).toBe(new URL(page.url()).origin);

			// Every destination carries the link; web destinations open a new tab.
			const destinations = sheet
				.getByRole("list", { name: "Share the link" })
				.getByRole("link");
			const labels = await destinations.allTextContents();
			for (const label of [
				"Text message",
				"Email",
				"WhatsApp",
				"Facebook",
				"X",
				"Threads",
				"Bluesky",
				"Reddit",
				"Pinterest",
				"LinkedIn",
				"Telegram",
			]) {
				expect(labels.some((text) => text.startsWith(label))).toBe(true);
			}
			for (const destination of await destinations.all()) {
				const href = (await destination.getAttribute("href")) ?? "";
				expect(href).toContain(encodeURIComponent(url));
				if (href.startsWith("https:")) {
					await expect(destination).toHaveAttribute("target", "_blank");
					await expect(destination).toHaveAttribute(
						"rel",
						"noopener noreferrer",
					);
				}
			}

			await activate(
				sheet.getByRole("button", { name: "Copy link" }),
				testInfo,
			);
			await expect(
				sheet.getByText("Link copied.", { exact: true }),
			).toBeVisible();
			expect(captured.text).toBe(url);

			await activate(
				sheet.getByRole("button", { name: "Copy recipe text" }),
				testInfo,
			);
			await expect(
				sheet.getByText("Recipe copied to your clipboard.", { exact: true }),
			).toBeVisible();
			expect(captured.text.endsWith(`\nCreated with blendCalc\n${url}`)).toBe(
				true,
			);
			await expectNoHorizontalOverflow(page);
			await closeShareSheet(page, testInfo, sheet);

			// A signed-in visitor reads the same public page.
			const response = await page.goto(path);
			expect(response?.status()).toBe(200);
			await expect(
				page.getByRole("heading", { level: 1, name: recipe.name }),
			).toBeVisible();
			await expect(
				page
					.getByRole("complementary", { name: "Make a recipe of your own" })
					.getByRole("link", { name: "Open Mix" }),
			).toHaveAttribute("href", "/mix");

			// Opening the sheet again shows the same link, and turning it off ends it.
			card = await openRecipeCard(page, testInfo, recipe.name);
			sheet = await openShareSheet(page, testInfo, card);
			await expect(field).toHaveValue(url);
			await activate(
				sheet.getByRole("button", { name: "Turn off link" }),
				testInfo,
			);
			await activate(
				sheet.getByRole("button", { name: "Confirm turning off the link" }),
				testInfo,
			);
			await expect(
				sheet.getByText(
					"Link turned off. The old link no longer opens this recipe.",
					{ exact: true },
				),
			).toBeVisible();
			await expect(
				sheet.getByRole("button", { name: /Create a recipe link/ }),
			).toBeVisible();
			await closeShareSheet(page, testInfo, sheet);
			await expectUnavailableLink(page, unexpectedBrowserErrors, path);
		});
	},
);

test.describe("signed-out visitors", () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test(
		"a visitor reads a shared recipe without account details and is invited to make their own",
		{ tag: ["@compatibility", "@mobile"] },
		async ({ page, unexpectedBrowserErrors }, testInfo) => {
			const client = await getAuthenticatedLocalQaDatabaseClient(
				testInfo.parallelIndex,
			);
			const {
				data: { user },
			} = await client.auth.getUser();
			expect(user).not.toBeNull();
			const baseline = await readBaselineRecipe(testInfo);
			const recipe = buildRecipeVariant(baseline, (variant) => {
				variant.name = `QA Shared ${variant.id.slice(0, 8)}`;
				useProteinOnly(variant, (index) => (index === 1 ? null : 10));
				variant.servingCount = 2;
			});
			await withSeededRecipes(testInfo, [recipe], async () => {
				const { data: code, error } = await client.rpc(
					"create_shared_recipe_link",
					{ p_recipe_id: recipe.id },
				);
				expect(error).toBeNull();
				expect(code).toMatch(/^[A-Za-z0-9]{10}$/);
				const path = `/r/${code}`;

				const response = await page.goto(path);
				expect(response?.status()).toBe(200);
				expect(response?.headers()["cache-control"]).toBe("private, no-store");
				expect(response?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
				await waitForAppReady(page);
				await expect(page).toHaveTitle(new RegExp(`^${recipe.name}`));
				await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
					"content",
					recipe.name,
				);

				await expect(
					page.getByRole("heading", { level: 1, name: recipe.name }),
				).toBeVisible();
				await expect(
					page.getByText("2 ingredients · Makes 2 servings", { exact: true }),
				).toBeVisible();
				await expect(
					page
						.getByRole("region", { name: "Ingredients" })
						.getByRole("listitem"),
				).toHaveCount(2);
				const nutrition = page.getByRole("region", { name: "Nutrition" });
				await expect(
					nutrition.getByText("Estimates for the whole recipe"),
				).toBeVisible();
				await expect(nutrition.getByRole("term")).toHaveText(["Protein"]);
				await expect(nutrition.getByRole("definition")).toHaveText([
					"10 g",
					"Known for 1 of 2 ingredients",
				]);

				const html = await page.content();
				expect(html.includes(user?.id ?? "missing")).toBe(false);
				expect(html.includes(user?.email ?? "missing")).toBe(false);
				expect(html.includes(recipe.id)).toBe(false);

				const prompt = page.getByRole("complementary", {
					name: "Make recipes of your own",
				});
				const signIn = prompt.getByRole("link", {
					name: "Sign in or create an account",
				});
				await expect(signIn).toHaveAttribute("href", "/auth?next=%2Fmix");
				await expect(
					prompt.getByRole("link", { name: "Try the calculator" }),
				).toHaveAttribute("href", "/mix");
				await expectNoHorizontalOverflow(page);

				if (!testInfo.project.use.hasTouch) {
					await signIn.focus();
					await expect(signIn).toBeFocused();
					await page.keyboard.press("Enter");
					await expect(page).toHaveURL(/\/auth\?next=%2Fmix$/);
				}

				const { data: removed, error: removeError } = await client.rpc(
					"delete_shared_recipe_link",
					{ p_recipe_id: recipe.id },
				);
				expect(removeError).toBeNull();
				expect(removed).toBe(true);
				await expectUnavailableLink(page, unexpectedBrowserErrors, path);
			});
			await expectUnavailableLink(
				page,
				unexpectedBrowserErrors,
				"/r/AbCdEf1234",
			);
			await expectUnavailableLink(
				page,
				unexpectedBrowserErrors,
				"/r/not-a-code",
			);
		},
	);
});
