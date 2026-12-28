import { describe, expect, it } from "vitest";
import { APP_DESCRIPTION } from "$lib/config/brand";
import { PUBLIC_INFORMATION_PAGES } from "$lib/config/publicPages";
import {
	formatDocumentTitle,
	getAppDocumentDescription,
	getAppDocumentTitle,
	getCanonicalAppUrl,
} from "$lib/config/pageMetadata";

const url = (path: string) => new URL(path, "https://blendcalc.test");

describe("page metadata", () => {
	it("names public consumer policy documents", () => {
		expect(getAppDocumentTitle(url("/privacy"))).toBe(
			"Privacy & Advertising · blendCalc",
		);
		expect(getAppDocumentTitle(url("/terms"))).toBe(
			"Terms of Service · blendCalc",
		);
	});

	it("names and describes the public recipe nutrition guide", () => {
		expect(getAppDocumentTitle(url("/guides/homemade-recipe-nutrition"))).toBe(
			"How to Calculate Nutrition for a Homemade Recipe · blendCalc",
		);
		expect(getAppDocumentDescription("/guides/homemade-recipe-nutrition")).toBe(
			"Work out calories, protein, carbohydrate, fat and fiber for a homemade recipe: scale each ingredient, add them up and divide by servings, with a worked example.",
		);
		expect(getAppDocumentDescription("/")).toBe(APP_DESCRIPTION);
		expect(getAppDocumentDescription("/mix")).toBe(
			"Add foods by search, barcode or label, set the servings and see calories, protein, carbs and fat per serving and for the whole recipe. No account needed.",
		);
		expect(getAppDocumentDescription("/mix/options")).toBe(APP_DESCRIPTION);
		expect(getAppDocumentTitle(url("/demo"))).toBe("blendCalc");
	});

	it("gives every public information page its own title and description", () => {
		expect(getAppDocumentTitle(url("/guides"))).toBe(
			"Food Label and Recipe Nutrition Guides · blendCalc",
		);
		expect(getAppDocumentTitle(url("/guides/raw-vs-cooked-weight"))).toBe(
			"Raw vs Cooked Weight: Which Nutrition Record to Use · blendCalc",
		);
		expect(getAppDocumentTitle(url("/about"))).toBe("About · blendCalc");
		for (const page of PUBLIC_INFORMATION_PAGES) {
			expect(getAppDocumentTitle(url(page.path))).toBe(
				formatDocumentTitle(page.title),
			);
			expect(getAppDocumentDescription(page.path)).toBe(page.description);
			expect(page.description).not.toBe(APP_DESCRIPTION);
		}
		expect(
			new Set(PUBLIC_INFORMATION_PAGES.map((page) => page.description)).size,
		).toBe(PUBLIC_INFORMATION_PAGES.length);
		expect(getAppDocumentTitle(url("/guides/unknown"))).toBe("blendCalc");
	});

	it("puts the useful view name before the app name", () => {
		expect(getAppDocumentTitle(url("/"))).toBe(
			"Recipe Nutrition & Label Calculator · blendCalc",
		);
		expect(formatDocumentTitle("Shopping List")).toBe(
			"Shopping List · blendCalc",
		);
		expect(getAppDocumentTitle(url("/mix"))).toBe(
			"Recipe Nutrition Calculator · blendCalc",
		);
		expect(getAppDocumentTitle(url("/mix/options"))).toBe(
			"Recipe Options · blendCalc",
		);
		expect(getAppDocumentTitle(url("/saved"))).toBe(
			"Saved Recipes · blendCalc",
		);
		expect(getAppDocumentTitle(url("/saved/sort"))).toBe(
			"Sort Saved Recipes · blendCalc",
		);
		expect(
			getAppDocumentTitle(
				url("/saved/recipes/00000000-0000-4000-8000-000000000042"),
			),
		).toBe("Saved Recipe Details · blendCalc");
		expect(
			getAppDocumentTitle(
				url(
					"/saved/recipes/00000000-0000-4000-8000-000000000042/recall-notice",
				),
			),
		).toBe("Saved Recipe Recall Notice · blendCalc");
		expect(getAppDocumentTitle(url("/mix/ingredients/42/recall-notice"))).toBe(
			"Ingredient Recall Notice · blendCalc",
		);
	});

	it("describes ingredient subviews and selected foods", () => {
		expect(getAppDocumentTitle(url("/ingredients/shopping"))).toBe(
			"Shopping List · blendCalc",
		);
		expect(
			getAppDocumentTitle(url("/ingredients/fridge/barcode-scanner")),
		).toBe("Scan a Barcode · blendCalc");
		expect(
			getAppDocumentTitle(
				url("/ingredients/fridge/nutrition/42"),
				"Roasted Tomato Soup",
			),
		).toBe("Roasted Tomato Soup Nutrition · blendCalc");
		expect(getAppDocumentTitle(url("/mix/save"))).toBe(
			"Save Recipe · blendCalc",
		);
		expect(getAppDocumentTitle(url("/mix/options"))).toBe(
			"Recipe Options · blendCalc",
		);
		expect(getAppDocumentTitle(url("/mix/reorganize"))).toBe(
			"Reorganize Recipe · blendCalc",
		);
		expect(getAppDocumentTitle(url("/profile/appearance"))).toBe(
			"Light/Dark Mode · blendCalc",
		);
		expect(getAppDocumentTitle(url("/profile/food-preferences"))).toBe(
			"Food Preferences · blendCalc",
		);
		expect(getAppDocumentTitle(url("/profile/privileged-tools"))).toBe(
			"Privileged tools · blendCalc",
		);
		expect(
			getAppDocumentTitle(
				url("/profile/privileged-tools/data-operations/products/product-id"),
			),
		).toBe("Product readiness · blendCalc");
	});

	it("uses readable paths without transient query parameters as canonicals", () => {
		expect(
			getCanonicalAppUrl(
				url("/ingredients/shopping?sort=recent#saved-ingredients"),
			),
		).toBe("https://www.blendcalc.food/ingredients/shopping");
	});

	it("gives error documents an honest browser title", () => {
		expect(getAppDocumentTitle(url("/missing-page"), null, 404)).toBe(
			"Page Not Found · blendCalc",
		);
		expect(getAppDocumentTitle(url("/ingredients/fridge"), null, 500)).toBe(
			"Something Went Wrong · blendCalc",
		);
	});
});
