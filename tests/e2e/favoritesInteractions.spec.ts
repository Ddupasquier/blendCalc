import {
	test,
	expect,
	scrollIntoViewAndSettle,
	waitForAppReady,
} from "./support/browserTest";
import { LIST_PAGE_LIMITS, LIST_PAGE_SIZES } from "$lib/config/listPagination";

test(
	"food favorites survive list moves and removal and are privately discoverable",
	{ tag: "@compatibility" },
	async ({ page, unexpectedBrowserErrors }, info) => {
		await page.goto("/ingredients/fridge");
		await waitForAppReady(page);
		const original = await (
			await page.request.get("/api/user-food-lists/fridge?limit=1")
		).json();
		const food = original.foods[0];
		expect(food).toBeTruthy();
		const originalFavoriteResponse = await page.request.get(
			`/api/favorites?kind=food&id=${food.fdcId}`,
		);
		expect(originalFavoriteResponse.ok()).toBeTruthy();
		const originalFavorite = (await originalFavoriteResponse.json()).state
			.favorite;
		const card = page.locator(
			`li[data-food-id="${food.fdcId}"] .saved-ingredient-card`,
		);
		const menu = page.getByRole("dialog", {
			name: food.description,
			exact: true,
		});
		const favorite = () =>
			menu.getByRole("button", {
				name: `Favorite: ${food.description}`,
				exact: true,
			});
		const removeFavorite = () =>
			menu.getByRole("button", {
				name: `Remove favorite: ${food.description}`,
				exact: true,
			});
		let releaseRead: (() => void) | undefined;
		let holdRead: Promise<void> | undefined;
		await page.request.post("/api/favorites", {
			data: { kind: "food", targetId: String(food.fdcId), favorite: false },
		});
		try {
			await page.reload();
			await waitForAppReady(page);
			await expect(card).not.toHaveAttribute("data-favorite", "true");
			const media = card.locator(".ingredient-card-media-lane");
			const ordinaryRing = await media.evaluate(
				(element) => getComputedStyle(element, "::after").borderTopColor,
			);
			expect(
				await media.evaluate(
					(element) => getComputedStyle(element, "::after").borderTopWidth,
				),
			).toBe("2px");
			expect(
				await media.evaluate(
					(element) => getComputedStyle(element, "::before").borderTopWidth,
				),
			).toBe("0px");
			await card
				.getByRole("button", {
					name: `Open actions for ${food.description}`,
					exact: true,
				})
				.press("Enter");
			await expect(menu).toBeVisible();
			await favorite().press("Enter");
			await expect(removeFavorite()).toHaveAttribute("aria-pressed", "true");
			await expect(removeFavorite()).toBeEnabled();
			await expect(card).toHaveAttribute("data-favorite", "true");
			await expect
				.poll(() =>
					media.evaluate(
						(element) => getComputedStyle(element, "::after").borderTopColor,
					),
				)
				.not.toBe(ordinaryRing);
			await expect(media).toHaveCSS("border-radius", "50%");
			expect(
				await media.evaluate(
					(element) => getComputedStyle(element, "::after").borderTopWidth,
				),
			).toBe("3px");
			expect(
				await media.evaluate(
					(element) => getComputedStyle(element, "::after").outlineWidth,
				),
			).toBe("1px");
			// In the light theme the ring's outer edge is darker than its bright band.
			const favoriteRing = await media.evaluate((element) => ({
				band: getComputedStyle(element, "::after").borderTopColor,
				edge: getComputedStyle(element, "::before").borderTopColor,
				edgeWidth: getComputedStyle(element, "::before").borderTopWidth,
			}));
			expect(favoriteRing.edgeWidth).toBe("1px");
			expect(favoriteRing.band).toBe("rgb(255, 214, 10)");
			expect(favoriteRing.edge).toBe("rgb(168, 119, 0)");
			await page.keyboard.press("Escape");
			await expect(menu).toBeHidden();
			await expect(
				card.getByRole("button", {
					name: `Open actions for ${food.description}`,
					exact: true,
				}),
			).toBeFocused();
			await page.reload();
			await waitForAppReady(page);
			await expect(card).toHaveAttribute("data-favorite", "true");
			await card
				.getByRole("button", {
					name: `Open actions for ${food.description}`,
					exact: true,
				})
				.press("Enter");
			await expect(removeFavorite()).toHaveAttribute("aria-pressed", "true");
			await page.keyboard.press("Escape");
			await expect(menu).toBeHidden();
			const moved = await page.request.post(
				"/api/user-food-lists/shopping-list",
				{ data: { food, allowMove: true } },
			);
			expect(moved.ok()).toBeTruthy();
			const state = await (
				await page.request.get(`/api/favorites?kind=food&id=${food.fdcId}`)
			).json();
			expect(state.state.favorite).toBe(true);
			expect(
				(
					await page.request.delete(
						`/api/user-food-lists/shopping-list?foodId=${food.fdcId}`,
						{ headers: { origin: new URL(page.url()).origin } },
					)
				).ok(),
			).toBeTruthy();
			await page.reload();
			await waitForAppReady(page);
			let refuseRead = true;
			await page.route("**/api/favorites?**", async (route) => {
				const url = new URL(route.request().url());
				if (
					refuseRead &&
					url.searchParams.get("kind") === "food" &&
					!url.searchParams.has("id")
				)
					await route.fulfill({
						status: 503,
						contentType: "application/json",
						body: '{"error":"synthetic favorite read refusal"}',
					});
				else {
					if (holdRead) await holdRead;
					await route.continue();
				}
			});
			await page
				.getByRole("button", {
					name: "Filter and sort saved ingredients",
					exact: true,
				})
				.click();
			const ingredientSheet = page.getByRole("dialog", {
				name: "Filter and sort",
				exact: true,
			});
			// Favorites applies at once; the sheet stays open until it is closed.
			await ingredientSheet
				.getByRole("button", { name: "Favorites", exact: true })
				.click();
			await ingredientSheet
				.getByRole("button", { name: "Close sheet", exact: true })
				.click();
			const collection = page.getByRole("region", {
				name: "Favorite foods",
				exact: true,
			});
			await expect(
				collection.getByText("Your favorite foods could not load. Try again.", {
					exact: true,
				}),
			).toBeVisible();
			for (const error of unexpectedBrowserErrors) {
				if (error.startsWith("response.503: GET ")) {
					const url = new URL(error.slice("response.503: GET ".length));
					expect(url.origin).toBe(new URL(page.url()).origin);
					expect(url.pathname).toBe("/api/favorites");
					expect(url.searchParams.get("kind")).toBe("food");
					expect(url.searchParams.has("id")).toBe(false);
				} else expect(error).toMatch(/^console\.error:.*503/);
			}
			unexpectedBrowserErrors.splice(0);
			refuseRead = false;
			holdRead = new Promise<void>((resolve) => {
				releaseRead = resolve;
			});
			await collection
				.getByRole("button", { name: "Retry favorites", exact: true })
				.click();
			await expect(collection.getByRole("status")).toHaveText(
				"Loading favorite foods",
			);
			await expect(
				collection.getByText("0 favorite foods", { exact: true }),
			).toHaveCount(0);
			await expect(collection.getByText(/No favorite foods match/)).toHaveCount(
				0,
			);
			await page.screenshot({
				path: info.outputPath("favorites-filter-loading.png"),
				animations: "disabled",
			});
			releaseRead?.();
			holdRead = undefined;
			await expect(
				collection.getByRole("button", {
					name: `Preview ${food.description}`,
					exact: true,
				}),
			).toBeVisible();
			const favoriteCard = collection
				.locator(".favorite-foods-list__card")
				.filter({ hasText: food.description });
			await expect(favoriteCard).toHaveAttribute("data-favorite", "true");
			await page.screenshot({
				path: info.outputPath("favorite-gold-ring.png"),
				animations: "disabled",
			});
			await favoriteCard
				.getByRole("button", {
					name: `Open actions for ${food.description}`,
					exact: true,
				})
				.press("Enter");
			await expect(removeFavorite()).toHaveAttribute("aria-pressed", "true");
			await removeFavorite().press("Enter");
			await expect(
				collection.getByRole("button", {
					name: `Preview ${food.description}`,
					exact: true,
				}),
			).toHaveCount(0);
			await expect(favorite()).toHaveAttribute("aria-pressed", "false");
			await page.keyboard.press("Escape");
			await expect(menu).toBeHidden();
			await expect(
				collection.getByRole("heading", {
					name: "Favorite foods",
					exact: true,
				}),
			).toBeFocused();
			await expect(
				collection.getByText(/No favorite foods match/),
			).toBeVisible();
		} finally {
			releaseRead?.();
			await page.unroute("**/api/favorites?**");
			expect(
				(
					await page.request.post("/api/favorites", {
						data: {
							kind: "food",
							targetId: String(food.fdcId),
							favorite: originalFavorite,
						},
					})
				).ok(),
			).toBeTruthy();
			expect(
				(
					await page.request.post("/api/user-food-lists/fridge", {
						data: { food, allowMove: true },
					})
				).ok(),
			).toBeTruthy();
		}
	},
);

test(
	"recipe favorites persist, filter and roll back failed persistence",
	{ tag: "@compatibility" },
	async ({ page, isMobile, unexpectedBrowserErrors }, testInfo) => {
		await page.goto("/saved");
		await waitForAppReady(page);
		const card = page
			.locator(".saved-recipe-card")
			.filter({ has: page.getByText("QA Morning Green", { exact: true }) });
		const recipeId = await card.getAttribute("aria-labelledby");
		expect(recipeId).toBeTruthy();
		const id = recipeId!.replace(/^saved-recipe-/, "").replace(/-title$/, "");
		await page.request.post("/api/favorites", {
			data: { kind: "recipe", targetId: id, favorite: false },
		});
		const panel = page.getByRole("dialog", {
			name: "QA Morning Green",
			exact: true,
		});
		const openDetails = async () => {
			await card
				.getByRole("button", {
					name: "Details for QA Morning Green",
					exact: true,
				})
				.click();
			await expect(panel).toBeVisible();
		};
		try {
			await page.reload();
			await waitForAppReady(page);
			await openDetails();
			const favorite = panel.getByRole("button", {
				name: "Favorite: QA Morning Green",
				exact: true,
			});
			if (isMobile) await favorite.tap();
			else await favorite.click();
			const remove = panel.getByRole("button", {
				name: "Remove favorite: QA Morning Green",
				exact: true,
			});
			await expect(remove).toBeEnabled();
			await expect(panel).toBeVisible();
			await expect(remove).toHaveAttribute("aria-pressed", "true");
			// The panel has its own address, so a reload opens it again.
			await page.reload();
			await waitForAppReady(page);
			await expect(panel).toBeVisible();
			await expect(remove).toHaveAttribute("aria-pressed", "true");
			await panel
				.getByRole("button", { name: "Close sheet", exact: true })
				.click();
			await expect(panel).toBeHidden();
			// On phones the Saved header hides while the list scrolls down; scrolling
			// back to the top reveals the filter control the way a person would.
			if (isMobile)
				await page
					.locator(".saved-page__scroll")
					.evaluate((list) => list.scrollTo({ top: 0, behavior: "auto" }));
			await page
				.getByRole("button", {
					name: "Filter and sort saved recipes",
					exact: true,
				})
				.click();
			const recipeSheet = page.getByRole("dialog", {
				name: "Filter and sort",
				exact: true,
			});
			await recipeSheet
				.getByRole("button", { name: "Favorites", exact: true })
				.click();
			await recipeSheet
				.getByRole("button", { name: "Close sheet", exact: true })
				.click();
			await expect(page.locator(".saved-recipe-card")).toHaveCount(1);
			await openDetails();
			await page.route("**/api/favorites", async (route) => {
				if (route.request().method() === "POST")
					await route.fulfill({
						status: 409,
						contentType: "application/json",
						body: '{"error":"synthetic persistence refusal"}',
					});
				else await route.continue();
			});
			// The panel's actions are docked below its details; let it finish
			// sliding in before clicking.
			await scrollIntoViewAndSettle(remove);
			await remove.click();
			await expect(panel.getByRole("alert")).toHaveText(
				"Favorite could not be saved. Try again.",
			);
			await expect(remove).toHaveAttribute("aria-pressed", "true");
			// The sole injected 409 may emit the browser's standard resource diagnostic.
			for (const error of unexpectedBrowserErrors)
				expect(error).toMatch(/^console\.error:.*409/);
			unexpectedBrowserErrors.splice(0);
			await page.unroute("**/api/favorites");
			await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
			await page
				.locator("html")
				.evaluate((element) => element.setAttribute("data-theme", "dark"));
			await remove.focus();
			// Establish keyboard modality, then focus the control without assuming Tab traversal settings.
			await page.keyboard.press("Tab");
			await remove.focus();
			await expect(remove).toBeFocused();
			await expect(remove).toHaveJSProperty("tabIndex", 0);
			expect(
				await remove.evaluate((element) => element.matches(":focus-visible")),
			).toBe(true);
			const bounds = await remove.boundingBox();
			expect(bounds!.width).toBeGreaterThanOrEqual(24);
			expect(bounds!.height).toBeGreaterThanOrEqual(24);
			await page.screenshot({
				path: testInfo.outputPath("favorites-recipe-dark-focus.png"),
			});
			await remove.press("Space");
			await expect(page.locator(".saved-recipe-card")).toHaveCount(0);
		} finally {
			await page.unroute("**/api/favorites");
			expect(
				(
					await page.request.post("/api/favorites", {
						data: { kind: "recipe", targetId: id, favorite: false },
					})
				).ok(),
			).toBeTruthy();
		}
	},
);

test(
	"favorite ingredients are available on the first Mix load and in empty-query search",
	{ tag: "@compatibility" },
	async ({ page }) => {
		await page.goto("/ingredients/fridge");
		await waitForAppReady(page);
		const inventoryResponse = await page.request.get(
			`/api/user-food-lists/fridge?limit=${LIST_PAGE_LIMITS.userFoodListRequest}&sort=recent`,
		);
		expect(inventoryResponse.ok()).toBeTruthy();
		const inventory = await inventoryResponse.json();
		expect(inventory.foods.length).toBeGreaterThan(LIST_PAGE_SIZES.mixChooser);
		const food = inventory.foods[LIST_PAGE_SIZES.mixChooser];
		expect(food).toBeTruthy();
		const original = await (
			await page.request.get(`/api/favorites?kind=food&id=${food.fdcId}`)
		).json();
		const setFavorite = async (favorite: boolean) => {
			const response = await page.request.post("/api/favorites", {
				data: { kind: "food", targetId: String(food.fdcId), favorite },
			});
			expect(response.ok()).toBeTruthy();
		};
		const announceFavorite = (favorite: boolean) =>
			page.evaluate(
				({ targetId, favorite }) => {
					window.dispatchEvent(
						new CustomEvent("blendcalc-favorites-changed", {
							detail: { kind: "food", targetId, favorite },
						}),
					);
				},
				{ targetId: String(food.fdcId), favorite },
			);
		try {
			await setFavorite(true);
			await page.goto("/mix/ingredients/add");
			await waitForAppReady(page);
			const chooser = page.locator(".ingredient-chooser");
			await expect(chooser).toBeVisible();
			await expect(chooser.locator(":scope > details")).toHaveAttribute(
				"open",
				"",
			);
			await expect(
				page.getByRole("dialog", { name: "Add ingredients", exact: true }),
			).toHaveCount(0);
			await expect(
				chooser.getByRole("tab", { name: "Search foods", exact: true }),
			).toHaveCount(0);
			await chooser.getByRole("tab", { name: /^Fridge\b/ }).click();
			const list = chooser.getByLabel("Recipe fridge ingredients", {
				exact: true,
			});
			await expect(list.locator(".mix-ingredient-option")).toHaveCount(
				LIST_PAGE_SIZES.mixChooser,
			);
			await expect(
				list.getByText(food.description, { exact: true }),
			).toHaveCount(0);
			await chooser
				.getByRole("button", {
					name: "Filter and sort ingredients",
					exact: true,
				})
				.click();
			const mixFilters = page.locator(
				'[role="dialog"][aria-labelledby="mix-ingredient-filter-sheet-title"]',
			);
			await expect(mixFilters).toBeVisible();
			await mixFilters
				.getByRole("button", { name: "Favorites", exact: true })
				.click();
			await mixFilters
				.getByRole("button", { name: "Close sheet", exact: true })
				.click();
			await expect(mixFilters).toBeHidden();
			// The favorite lies beyond the initial slice: filtering must precede pagination.
			await expect(
				list.getByText(food.description, { exact: true }),
			).toBeVisible();

			const inventoryRequests: string[] = [];
			page.on("request", (request) => {
				const pathname = new URL(request.url()).pathname;
				if (pathname.startsWith("/api/user-food-lists/"))
					inventoryRequests.push(pathname);
			});
			// Confirmed changes synchronize the mounted full inventory without reloading it.
			await setFavorite(false);
			await announceFavorite(false);
			await expect(
				list.getByText(food.description, { exact: true }),
			).toHaveCount(0);
			await setFavorite(true);
			await announceFavorite(true);
			await expect(
				list.getByText(food.description, { exact: true }),
			).toBeVisible();
			expect(inventoryRequests).toEqual([]);

			// Catalog/favorite discovery belongs to Ingredients, outside the account Mix.
			await page.goto("/ingredients/fridge/search");
			await waitForAppReady(page);
			await page
				.getByRole("button", {
					name: "Filter and sort ingredients",
					exact: true,
				})
				.click();
			const ingredientFilters = page.locator(
				'[role="dialog"][aria-labelledby="ingredient-filter-sheet-title"]',
			);
			await expect(ingredientFilters).toBeVisible();
			const favoriteResponse = page.waitForResponse((response) => {
				const url = new URL(response.url());
				return (
					response.request().method() === "GET" &&
					url.pathname === "/api/favorites" &&
					url.searchParams.get("kind") === "food" &&
					!url.searchParams.has("id") &&
					(url.searchParams.get("q") ?? "") === ""
				);
			});
			// Favorites applies at once, so the read starts with the choice.
			await ingredientFilters
				.getByRole("button", { name: "Favorites", exact: true })
				.click();
			expect((await favoriteResponse).ok()).toBeTruthy();
			await ingredientFilters
				.getByRole("button", { name: "Close sheet", exact: true })
				.click();
			await expect(ingredientFilters).toBeHidden();
			await expect(
				page.getByRole("combobox", {
					name: "Search favorite ingredients",
					exact: true,
				}),
			).toHaveValue("");
			await expect(
				page.locator(".ingredient-search-card").filter({
					has: page.getByText(food.description, { exact: true }),
				}),
			).toBeVisible();
		} finally {
			await setFavorite(original.state?.favorite === true);
		}
	},
);
