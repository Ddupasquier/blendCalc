import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import MixIngredientAmountCard from "$lib/components/mix/ingredients/MixIngredientAmountCard/MixIngredientAmountCard.svelte";
import { configureServingMeasureCatalog } from "$lib/utils/serving/servingMeasureCatalog";

afterEach(() => configureServingMeasureCatalog(null));

describe("MixIngredientAmountCard", () => {
	it("saves a recipe-only ingredient only on request and preserves the recipe after failure", async () => {
		const food = {
			fdcId: -1,
			description: "My Label",
			customFood: true,
			foodNutrients: [],
		};
		const onSaveIngredient = vi
			.fn()
			.mockResolvedValueOnce(false)
			.mockResolvedValueOnce(true);
		const onRemove = vi.fn();
		render(MixIngredientAmountCard, {
			props: {
				food,
				sourceListLabel: "Recipe only",
				onSaveIngredient,
				servingQuantity: 100,
				servingUnit: "g",
				convertedWeightLabel: null,
				onOpenConversionDetails: vi.fn(),
				onCloseConversionDetails: vi.fn(),
				onRemove,
				onServingChange: vi.fn(),
			},
		});
		expect(onSaveIngredient).not.toHaveBeenCalled();
		await fireEvent.click(
			screen.getByRole("button", { name: "Open actions for My Label" }),
		);
		await fireEvent.click(
			screen.getByRole("button", { name: "Save to Fridge" }),
		);
		expect(
			await screen.findByText(
				"This ingredient could not be saved to that list. Your recipe is unchanged. Try again.",
			),
		).toBeInTheDocument();
		expect(onRemove).not.toHaveBeenCalled();
		await fireEvent.click(
			screen.getByRole("button", { name: "Save to Fridge" }),
		);
		await waitFor(() => expect(onSaveIngredient).toHaveBeenCalledTimes(2));
		expect(onSaveIngredient).toHaveBeenLastCalledWith(food, "fridge");
	});
	it("uses compact unit labels and keeps secondary actions out of the amount row", async () => {
		configureServingMeasureCatalog({
			options: [
				{
					value: "g",
					label: "grams",
					shortLabel: "g",
					dimension: "weight",
					conversionToBase: 1,
					isDefault: true,
				},
			],
			aliases: { g: "g" },
			aliasEntries: [{ alias: "g", unit: "g" }],
		});

		const onServingChange = vi.fn();
		const { container } = render(MixIngredientAmountCard, {
			props: {
				food: {
					fdcId: 1,
					description: "Tomato, Roma",
					foodNutrients: [],
				},
				sourceListLabel: "Fridge",
				servingQuantity: 85,
				servingUnit: "g",
				convertedWeightLabel: "85g",
				onOpenConversionDetails: vi.fn(),
				onCloseConversionDetails: vi.fn(),
				onRemove: vi.fn(),
				onServingChange,
			},
		});

		await fireEvent.click(
			screen.getByRole("combobox", { name: "Measure for Tomato, Roma" }),
		);
		expect(screen.getByRole("option", { name: "g" })).toBeInTheDocument();
		expect(
			screen.queryByRole("option", { name: "grams" }),
		).not.toBeInTheDocument();
		expect(
			container.querySelector(".mix-ingredient-amount-card__actions"),
		).toContainElement(
			screen.getByRole("button", { name: "Remove Tomato, Roma" }),
		);

		await fireEvent.click(
			screen.getByRole("button", { name: "Use more Tomato, Roma" }),
		);
		expect(onServingChange).toHaveBeenLastCalledWith(
			expect.objectContaining({ fdcId: 1 }),
			"86",
			"g",
		);
	});

	it("keeps guest cards free of account menus while rendering shared ingredient media", () => {
		const { container } = render(MixIngredientAmountCard, {
			props: {
				food: {
					fdcId: 101,
					description: "Guest tomato",
					foodNutrients: [],
					favoriteState: { favorite: false },
				},
				sourceListLabel: "Recipe only",
				servingQuantity: 100,
				servingUnit: "g",
				convertedWeightLabel: null,
				onOpenConversionDetails: vi.fn(),
				onCloseConversionDetails: vi.fn(),
				onRemove: vi.fn(),
				onServingChange: vi.fn(),
			},
		});
		expect(
			container.querySelector(".ingredient-card-media-lane"),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Open actions for Guest tomato" }),
		).not.toBeInTheDocument();
	});

	it("offers the existing favorite action for a supported account ingredient", async () => {
		render(MixIngredientAmountCard, {
			props: {
				food: {
					fdcId: 101,
					description: "Saved tomato",
					foodNutrients: [],
					favoriteState: { favorite: false },
				},
				sourceListLabel: "Fridge",
				onSaveIngredient: vi.fn(async () => true),
				servingQuantity: 100,
				servingUnit: "g",
				convertedWeightLabel: null,
				onOpenConversionDetails: vi.fn(),
				onCloseConversionDetails: vi.fn(),
				onRemove: vi.fn(),
				onServingChange: vi.fn(),
			},
		});
		await fireEvent.click(
			screen.getByRole("button", { name: "Open actions for Saved tomato" }),
		);
		expect(
			screen.getByRole("button", { name: "Favorite: Saved tomato" }),
		).toHaveAttribute("aria-pressed", "false");
		expect(
			screen.queryByRole("button", { name: "Rename" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Save to Fridge" }),
		).not.toBeInTheDocument();
	});

	it("does not repeat a gram amount that is already editable in the amount row", () => {
		render(MixIngredientAmountCard, {
			props: {
				food: {
					fdcId: 3,
					description: "Kale, Raw",
					foodNutrients: [],
				},
				sourceListLabel: "Fridge",
				servingQuantity: 21,
				servingUnit: "g",
				convertedWeightLabel: null,
				onOpenConversionDetails: vi.fn(),
				onCloseConversionDetails: vi.fn(),
				onRemove: vi.fn(),
				onServingChange: vi.fn(),
			},
		});

		expect(
			screen.getByRole("spinbutton", { name: "Quantity for Kale, Raw" }),
		).toHaveValue(21);
		expect(screen.queryByText(/g equivalent/i)).not.toBeInTheDocument();
	});

	it("offers exact household servings and preserves grams when switching units", async () => {
		configureServingMeasureCatalog({
			options: [
				{
					value: "g",
					label: "grams",
					shortLabel: "g",
					dimension: "weight",
					conversionToBase: 1,
					isDefault: true,
				},
			],
			aliases: { g: "g" },
			aliasEntries: [{ alias: "g", unit: "g" }],
		});
		const onServingChange = vi.fn();
		render(MixIngredientAmountCard, {
			props: {
				food: {
					fdcId: 5,
					description: "Banana, Raw",
					foodNutrients: [],
					foodServings: [
						{
							label: "1 medium banana (118 g)",
							gramWeight: 118,
							isPrimary: true,
							gramWeightMethod: "source-reported",
						},
					],
				},
				sourceListLabel: "Fridge",
				servingQuantity: 118,
				servingUnit: "g",
				convertedWeightLabel: null,
				onOpenConversionDetails: vi.fn(),
				onCloseConversionDetails: vi.fn(),
				onRemove: vi.fn(),
				onServingChange,
			},
		});

		await fireEvent.click(
			screen.getByRole("combobox", { name: "Measure for Banana, Raw" }),
		);
		await fireEvent.click(
			screen.getByRole("option", { name: "medium banana" }),
		);

		expect(onServingChange).toHaveBeenCalledWith(
			expect.objectContaining({ fdcId: 5 }),
			"1",
			expect.stringMatching(/^source-serving:/),
		);
		expect(
			screen.queryByRole("option", { name: "cup" }),
		).not.toBeInTheDocument();
	});

	it("opens the measure list in a row of its own under the controls", async () => {
		configureServingMeasureCatalog({
			options: [
				{
					value: "g",
					label: "grams",
					shortLabel: "g",
					dimension: "weight",
					conversionToBase: 1,
					isDefault: true,
				},
			],
			aliases: { g: "g" },
			aliasEntries: [{ alias: "g", unit: "g" }],
		});
		const scrollIntoView = vi.fn();
		Object.defineProperty(Element.prototype, "scrollIntoView", {
			configurable: true,
			value: scrollIntoView,
		});
		const onServingChange = vi.fn();

		try {
			const { container } = render(MixIngredientAmountCard, {
				props: {
					food: {
						fdcId: 5,
						description: "Banana, Raw",
						foodNutrients: [],
						foodServings: [
							{
								label: "1 medium banana (118 g)",
								gramWeight: 118,
								isPrimary: true,
								gramWeightMethod: "source-reported",
							},
						],
					},
					sourceListLabel: "Fridge",
					servingQuantity: 118,
					servingUnit: "g",
					convertedWeightLabel: null,
					onOpenConversionDetails: vi.fn(),
					onCloseConversionDetails: vi.fn(),
					onRemove: vi.fn(),
					onServingChange,
				},
			});
			const expansion = container.querySelector<HTMLElement>(
				".mix-ingredient-amount-card__expansion",
			);
			const amount = container.querySelector<HTMLElement>(
				".mix-ingredient-amount-card__amount",
			);
			const measure = screen.getByRole("combobox", {
				name: "Measure for Banana, Raw",
			});
			// Details are open first, as when a person has just read a conversion.
			await fireEvent.click(
				screen.getByRole("button", { name: "Show details for Banana, Raw" }),
			);
			const details = container.querySelector<HTMLElement>(
				".mix-ingredient-amount-card__details",
			);
			expect(expansion).toContainElement(details);

			await fireEvent.click(measure);
			const listbox = await screen.findByRole("listbox", {
				name: "Measure for Banana, Raw",
			});

			// The list takes the card's width instead of the width of its short button,
			// and sits between the controls and the details.
			expect(expansion).toContainElement(listbox);
			expect(amount).not.toContainElement(listbox);
			expect(
				listbox.compareDocumentPosition(details as HTMLElement) &
					Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();
			expect(measure).toHaveAttribute("aria-controls", listbox.id);
			// It can open below the visible part of the scroll area, so it is brought
			// into view.
			await waitFor(() =>
				expect(scrollIntoView.mock.contexts).toContain(listbox),
			);

			// A press inside the list keeps it open, and a press elsewhere closes it.
			await fireEvent.pointerDown(
				screen.getByRole("option", { name: "medium banana" }),
			);
			expect(listbox).toHaveAttribute("data-open", "true");
			await fireEvent.pointerDown(document.body);
			expect(listbox).toHaveAttribute("data-open", "false");
			expect(measure).toHaveAttribute("aria-expanded", "false");

			// Choosing a measure from the row works as it did from the dropdown.
			await fireEvent.click(measure);
			await fireEvent.click(
				screen.getByRole("option", { name: "medium banana" }),
			);
			expect(onServingChange).toHaveBeenCalledWith(
				expect.objectContaining({ fdcId: 5 }),
				"1",
				expect.stringMatching(/^source-serving:/),
			);
			expect(listbox).toHaveAttribute("data-open", "false");
			expect(measure).toHaveFocus();
		} finally {
			Reflect.deleteProperty(Element.prototype, "scrollIntoView");
		}
	});

	it("does not label private foods with a compact custom badge", () => {
		configureServingMeasureCatalog({
			options: [
				{
					value: "g",
					label: "grams",
					shortLabel: "g",
					dimension: "weight",
					conversionToBase: 1,
					isDefault: true,
				},
			],
			aliases: { g: "g" },
			aliasEntries: [{ alias: "g", unit: "g" }],
		});

		render(MixIngredientAmountCard, {
			props: {
				food: {
					fdcId: 2,
					description: "Private recipe",
					foodNutrients: [],
					customFood: true,
				},
				sourceListLabel: "Fridge",
				servingQuantity: 25,
				servingUnit: "g",
				convertedWeightLabel: "25g",
				onOpenConversionDetails: vi.fn(),
				onCloseConversionDetails: vi.fn(),
				onRemove: vi.fn(),
				onServingChange: vi.fn(),
			},
		});

		expect(screen.queryByText("Custom")).not.toBeInTheDocument();
	});

	it("marks preference conflicts without crowding the resting card", async () => {
		const { container } = render(MixIngredientAmountCard, {
			props: {
				food: {
					fdcId: 4,
					description: "Pork Chorizo",
					foodNutrients: [],
					preferenceWarnings: [
						{
							id: "pork-warning",
							level: "warning",
							category: "restriction",
							label: "Pork",
							code: "FOOD_RESTRICTION_CONFLICT",
							params: {
								factLabel: "Pork",
								restrictionLabel: "Vegan",
								evidenceType: "intrinsic",
							},
						},
					],
				},
				sourceListLabel: "Fridge",
				servingQuantity: 100,
				servingUnit: "g",
				convertedWeightLabel: null,
				onOpenConversionDetails: vi.fn(),
				onCloseConversionDetails: vi.fn(),
				onRemove: vi.fn(),
				onServingChange: vi.fn(),
			},
		});

		expect(container.querySelector(".card-warning-frame")).toBeInTheDocument();
		const detailsButton = screen.getByRole("button", {
			name: "Show warning and details for Pork Chorizo",
		});
		expect(detailsButton).toHaveAttribute("aria-expanded", "false");

		await fireEvent.click(detailsButton);
		expect(screen.getByText("Check this ingredient")).toBeInTheDocument();
		expect(detailsButton).toHaveAttribute("aria-expanded", "true");
		expect(detailsButton).toHaveAttribute(
			"aria-controls",
			"mix-ingredient-4-details",
		);
	});

	it("shows an active recall notice in the resting card and asks the page for its details sheet", async () => {
		const onOpenRecallNotice = vi.fn();
		const food = {
			fdcId: 6,
			description: "Marketside Iceberg Salad",
			foodNutrients: [],
			safetyAlerts: [
				{
					id: "4db4c85d-91d1-48c3-bd2f-fc777fc98d76",
					providerKey: "open-fda-food-enforcement",
					sourceName: "openFDA Food Enforcement",
					sourceAttribution: "U.S. Food and Drug Administration",
					alertType: "recall" as const,
					status: "Ongoing",
					productDescription: "Iceberg lettuce",
					reason: "Possible Cyclospora contamination",
					sourceUrl: "https://www.fda.gov/safety/recalls",
					matchType: "exact_gtin" as const,
					requiresPackageCheck: true,
					detectedAt: "2026-08-14T12:00:00.000Z",
				},
			],
		};
		const { container } = render(MixIngredientAmountCard, {
			props: {
				food,
				sourceListLabel: "Fridge",
				servingQuantity: 85,
				servingUnit: "g",
				convertedWeightLabel: null,
				onOpenConversionDetails: vi.fn(),
				onCloseConversionDetails: vi.fn(),
				onOpenRecallNotice,
				onRemove: vi.fn(),
				onServingChange: vi.fn(),
			},
		});

		expect(container.querySelector(".card-warning-frame")).toBeInTheDocument();
		expect(
			container.querySelector(".mix-ingredient-amount-card"),
		).toHaveAttribute("data-warning-tone", "danger");
		const notice = screen.getByRole("region", {
			name: "Official food safety alerts",
		});
		expect(notice).toHaveTextContent("Check your package");
		expect(notice).toHaveTextContent(
			"This product may be part of an active recall. Check the affected package details before using it.",
		);
		expect(
			screen.getByRole("button", {
				name: "Show details for Marketside Iceberg Salad",
			}),
		).toHaveAttribute("aria-expanded", "false");
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

		await fireEvent.click(
			screen.getByRole("button", { name: "View recall details" }),
		);
		expect(onOpenRecallNotice).toHaveBeenCalledWith(6);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});
});
