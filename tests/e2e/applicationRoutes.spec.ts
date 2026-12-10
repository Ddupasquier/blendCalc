import { expect, test, waitForAppReady } from "./support/browserTest";

const authenticatedRoutes = [
	{
		path: "/ingredients/fridge",
		heading: "Ingredients",
		title: /Fridge · blendCalc$/,
		supportingCopy:
			"Fridge is what you have. Shopping is what you need. Reuse foods to see what your recipes provide.",
	},
	{
		path: "/mix",
		heading: "New Mix",
		title: /Mix · blendCalc$/,
	},
	{
		path: "/saved",
		heading: "Saved Recipes",
		title: /Saved Recipes · blendCalc$/,
	},
	{
		path: "/profile",
		heading: "Your profile",
		title: /Profile · blendCalc$/,
	},
] as const;

for (const route of authenticatedRoutes) {
	test(
		`${route.path} renders its authenticated route shell without browser errors`,
		{ tag: "@compatibility" },
		async ({ page }) => {
			const response = await page.goto(route.path);
			expect(response?.status()).toBeLessThan(400);
			await waitForAppReady(page);
			await expect(
				page.getByRole("heading", { name: route.heading, exact: true }),
			).toBeVisible();
			await expect(page).toHaveTitle(route.title);
			if ("supportingCopy" in route) {
				await expect(page.getByText(route.supportingCopy)).toBeVisible();
			}
		},
	);
}

test(
	"Fridge and Shopping List preserve browser Back and Forward history",
	{ tag: "@compatibility" },
	async ({ page }) => {
		await page.goto("/ingredients/fridge");
		await waitForAppReady(page);

		await page.getByRole("tab", { name: /Shopping List/ }).click();
		await expect(page).toHaveURL(/\/ingredients\/shopping$/);
		await page.goBack();
		await expect(page).toHaveURL(/\/ingredients\/fridge$/);
		await expect(page.getByRole("tab", { name: /Fridge/ })).toHaveAttribute(
			"aria-selected",
			"true",
		);

		await page.goForward();
		await expect(page).toHaveURL(/\/ingredients\/shopping$/);
		await expect(
			page.getByRole("tab", { name: /Shopping List/ }),
		).toHaveAttribute("aria-selected", "true");
	},
);

test(
	"signed-out visitors are redirected away from protected routes",
	{ tag: "@compatibility" },
	async ({ context, page }, testInfo) => {
		test.skip(
			testInfo.project.name !== "desktop-chromium",
			"Server-enforced route protection is covered once in Chromium.",
		);
		await context.clearCookies();
		await page.goto("/ingredients/fridge");

		await expect(page).toHaveURL(/\/\?next=%2Fingredients%2Ffridge$/);
		await expect(
			page.getByRole("heading", {
				name: "What’s in the food you make?",
			}),
		).toBeVisible();
		await expect(
			page.getByText(
				"A food label tells you about one ingredient. blendCalc helps you see the whole recipe. Add what you use, adjust the amounts, and see the calories, protein, and other nutrients without adding it all up yourself.",
			),
		).toBeVisible();
		await expect(
			page.getByRole("link", {
				name: "Sign in or create an account",
				exact: true,
			}),
		).toHaveAttribute("href", "/auth?next=%2Fingredients%2Ffridge");
	},
);
