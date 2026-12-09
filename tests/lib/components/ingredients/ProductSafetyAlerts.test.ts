import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import ProductSafetyAlerts from "$lib/components/ingredients/nutrition/ProductSafetyAlerts/ProductSafetyAlerts.svelte";
import type { FoodSafetyAlert } from "$lib/utils/food/types";

const alert = (id: string, requiresPackageCheck = false): FoodSafetyAlert => ({
	id,
	providerKey: "open-fda-food-enforcement",
	sourceName: "openFDA Food Enforcement",
	sourceAttribution: "U.S. Food and Drug Administration",
	alertType: "recall",
	status: "Ongoing",
	productDescription: `Product ${id}`,
	reason: "Possible contamination",
	sourceUrl: "https://www.fda.gov/safety/recalls",
	matchType: "exact_gtin",
	requiresPackageCheck,
	detectedAt: "2026-08-14T12:00:00.000Z",
});

describe("ProductSafetyAlerts", () => {
	it("renders nothing without alerts", () => {
		const { container } = render(ProductSafetyAlerts, {
			props: {
				food: { fdcId: 1, description: "Rice", foodNutrients: [] },
				informationSheetOpen: false,
				onInformationSheetOpenChange: vi.fn(),
			},
		});

		expect(container.querySelector(".product-safety-alerts")).toBeNull();
	});

	it("keeps the product wording and asks its owner to open the details sheet", async () => {
		const onInformationSheetOpenChange = vi.fn();
		render(ProductSafetyAlerts, {
			props: {
				food: {
					fdcId: 1,
					description: "Iceberg salad",
					foodNutrients: [],
					safetyAlerts: [alert("recall-1")],
				},
				informationSheetOpen: false,
				onInformationSheetOpenChange,
			},
		});

		expect(
			screen.getByRole("region", { name: "Official food safety alerts" }),
		).toBeInTheDocument();
		expect(screen.getByText("Active food safety recall")).toBeInTheDocument();
		expect(
			screen.getByText(
				"This product appears in an active official recall. Review the recall details before using it.",
			),
		).toBeInTheDocument();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

		await fireEvent.click(
			screen.getByRole("button", { name: "View recall details" }),
		);
		expect(onInformationSheetOpenChange).toHaveBeenCalledWith(true);
	});

	it("leaves the details sheet to its owner when the page renders it", async () => {
		const onInformationSheetOpenChange = vi.fn();
		render(ProductSafetyAlerts, {
			props: {
				alerts: [alert("recall-1", true)],
				renderInformationSheet: false,
				informationSheetOpen: true,
				onInformationSheetOpenChange,
			},
		});

		expect(screen.getByText("Check your package")).toBeInTheDocument();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

		await fireEvent.click(
			screen.getByRole("button", { name: "View recall details" }),
		);
		expect(onInformationSheetOpenChange).toHaveBeenCalledWith(true);
	});

	it("describes a recipe's recalled ingredients and shows every notice while open", async () => {
		const onInformationSheetOpenChange = vi.fn();
		render(ProductSafetyAlerts, {
			props: {
				alerts: [alert("recall-1", true), alert("recall-2")],
				subject: "recipe",
				informationSheetOpen: true,
				onInformationSheetOpenChange,
			},
		});

		const notice = screen.getByRole("region", {
			name: "Official food safety alerts",
		});
		expect(notice).toHaveTextContent("Check your package");
		expect(notice).toHaveTextContent(
			"An ingredient in this recipe may be part of an active recall. Check the affected package details before using it.",
		);
		expect(
			screen.getByRole("button", { name: "View recall notices" }),
		).toBeInTheDocument();
		const sheet = screen.getByRole("dialog", {
			name: "Official safety notices",
		});
		expect(sheet).toHaveTextContent("Product recall-1");
		expect(sheet).toHaveTextContent("Product recall-2");

		await fireEvent.keyDown(sheet, { key: "Escape" });
		expect(onInformationSheetOpenChange).toHaveBeenCalledWith(false);
	});
});
