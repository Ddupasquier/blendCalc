import { act, fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import SavedIngredientCard from "$lib/components/ingredients/list/SavedIngredientCard/SavedIngredientCard.svelte";
import { FAVORITES_CHANGED_EVENT } from "$lib/utils/favorites/types";

const baseProps = {
	food: {
		fdcId: 1,
		description: "Ground Beef",
		foodCategory: "Meat",
		foodNutrients: [],
	},
	moveDirection: "right" as const,
	moveLabel: "Move to Shopping List",
	category: "Meat",
	onToggle: vi.fn(),
	onEnterSelection: vi.fn(),
	onPreview: vi.fn(),
	onMove: vi.fn(),
	onActions: vi.fn(),
	onRemove: vi.fn(),
};

describe("SavedIngredientCard warning treatment", () => {
	it("uses the shared semantic warning frame without a warning icon", () => {
		const { container } = render(SavedIngredientCard, {
			props: {
				...baseProps,
				warning: "Peanut may be present",
			},
		});

		expect(container.querySelector(".card-warning-frame")).toHaveAttribute(
			"data-tone",
			"warning",
		);
		expect(container.querySelector(".saved-ingredient-card")).toHaveClass(
			"saved-ingredient-card--warning",
		);
		expect(container.querySelector(".saved-ingredient-card")).toHaveAttribute(
			"data-warning-tone",
			"warning",
		);
		expect(
			screen.getByRole("button", {
				name: "Preview Ground Beef. Warning: Peanut may be present",
			}),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("img", {
				name: "Peanut may be present. Open ingredient for details.",
			}),
		).not.toBeInTheDocument();
	});

	it("does not change cards without warnings", () => {
		const { container } = render(SavedIngredientCard, {
			props: baseProps,
		});

		expect(
			container.querySelector(".card-warning-frame"),
		).not.toBeInTheDocument();
		expect(container.querySelector(".saved-ingredient-card")).not.toHaveClass(
			"saved-ingredient-card--warning",
		);
		expect(
			container.querySelector(".saved-ingredient-card"),
		).not.toHaveAttribute("data-warning-tone");
		expect(
			screen.getByRole("button", { name: "Preview Ground Beef" }),
		).toBeInTheDocument();
	});

	it("uses the danger frame for active official recalls", () => {
		const { container } = render(SavedIngredientCard, {
			props: {
				...baseProps,
				food: {
					...baseProps.food,
					safetyAlerts: [
						{
							id: "ea81b720-5e12-46a9-89cc-f6795aa68d08",
							providerKey: "open-fda-food-enforcement",
							sourceName: "FDA Food Safety Notices",
							sourceAttribution: "U.S. Food and Drug Administration",
							alertType: "recall" as const,
							status: "active",
							productDescription: "Recalled product",
							sourceUrl:
								"https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts",
							matchType: "exact_gtin" as const,
							requiresPackageCheck: false,
							detectedAt: "2026-08-14T12:00:00.000Z",
						},
					],
				},
				warning: "This product appears in an active official recall.",
			},
		});

		expect(container.querySelector(".card-warning-frame")).toHaveAttribute(
			"data-tone",
			"danger",
		);
		expect(container.querySelector(".saved-ingredient-card")).toHaveAttribute(
			"data-warning-tone",
			"danger",
		);
	});
});

describe("SavedIngredientCard move action", () => {
	it("keeps the named destination and move behavior in its compact action group", async () => {
		const props = { ...baseProps, onMove: vi.fn(), onPreview: vi.fn() };
		const { container, rerender } = render(SavedIngredientCard, { props });
		const move = screen.getByRole("button", {
			name: "Move to Shopping List: Ground Beef",
		});
		expect(move).toHaveClass("circle-icon-button");
		expect(
			container.querySelector(".saved-ingredient-card__actions"),
		).toContainElement(move);
		expect(
			container.querySelector('.ingredient-move-icon[data-direction="left"]'),
		).toBeInTheDocument();
		await fireEvent.click(move);
		expect(props.onMove).toHaveBeenCalledOnce();
		expect(props.onPreview).not.toHaveBeenCalled();
		await rerender({ ...props, moveDirection: "left" });
		expect(
			container.querySelector('.ingredient-move-icon[data-direction="right"]'),
		).toBeInTheDocument();
	});
});

describe("SavedIngredientCard action controls", () => {
	it("uses confirmed favorite state for its ring without a visible star or status requests", async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal("fetch", fetchMock);
		try {
			const { container } = render(SavedIngredientCard, {
				props: {
					...baseProps,
					food: { ...baseProps.food, favoriteState: { favorite: true } },
				},
			});
			const card = container.querySelector(".saved-ingredient-card");
			expect(card).toHaveAttribute("data-favorite", "true");
			expect(
				screen.queryByRole("button", { name: /Remove favorite:/ }),
			).not.toBeInTheDocument();
			await act(() => {
				window.dispatchEvent(
					new CustomEvent(FAVORITES_CHANGED_EVENT, {
						detail: { kind: "food", targetId: "1", favorite: false },
					}),
				);
			});
			expect(card).not.toHaveAttribute("data-favorite");
			expect(fetchMock).not.toHaveBeenCalled();
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("does not carry a favorite ring across a replacement food or unrelated confirmed event", async () => {
		const { container, rerender } = render(SavedIngredientCard, {
			props: {
				...baseProps,
				food: { ...baseProps.food, favoriteState: { favorite: true } },
			},
		});
		await rerender({ ...baseProps, food: { ...baseProps.food, fdcId: 2 } });
		const card = container.querySelector(".saved-ingredient-card");
		expect(card).not.toHaveAttribute("data-favorite");
		await act(() => {
			window.dispatchEvent(
				new CustomEvent(FAVORITES_CHANGED_EVENT, {
					detail: { kind: "food", targetId: "1", favorite: true },
				}),
			);
		});
		expect(card).not.toHaveAttribute("data-favorite");
		await act(() => {
			window.dispatchEvent(
				new CustomEvent(FAVORITES_CHANGED_EVENT, {
					detail: { kind: "food", targetId: "2", favorite: true },
				}),
			);
		});
		expect(card).toHaveAttribute("data-favorite", "true");
	});

	it("keeps card actions separate from the full-card primary target", async () => {
		const onPreview = vi.fn();
		const onMove = vi.fn();
		const onActions = vi.fn();
		render(SavedIngredientCard, {
			props: {
				...baseProps,
				onPreview,
				onMove,
				onActions,
			},
		});

		await fireEvent.click(
			screen.getByRole("button", {
				name: "Move to Shopping List: Ground Beef",
			}),
		);
		await fireEvent.click(
			screen.getByRole("button", { name: "Open actions for Ground Beef" }),
		);

		expect(onMove).toHaveBeenCalledOnce();
		expect(onActions).toHaveBeenCalledOnce();
		expect(onPreview).not.toHaveBeenCalled();
	});
});

describe("SavedIngredientCard selection mode", () => {
	it("uses one pressed card button and a non-color selected cue", () => {
		const { container } = render(SavedIngredientCard, {
			props: {
				...baseProps,
				selectionMode: true,
				checked: true,
			},
		});

		const selectionButton = screen.getByRole("button", {
			name: "Unselect Ground Beef",
		});

		expect(selectionButton).toHaveAttribute("aria-pressed", "true");
		expect(
			container.querySelector(".card-selection-indicator--selected svg"),
		).toBeInTheDocument();
		expect(
			container.querySelector(".saved-ingredient-card--checked"),
		).toBeInTheDocument();
		expect(screen.getAllByRole("button")).toHaveLength(1);
		expect(
			container.querySelector(".ingredient-bulk-toggle"),
		).not.toBeInTheDocument();
	});
});

describe("SavedIngredientCard verification metadata", () => {
	it("styles only detached private foods as custom", () => {
		const { container, rerender } = render(SavedIngredientCard, {
			props: {
				...baseProps,
				food: {
					...baseProps.food,
					description: "Purple Homebrew",
					customFood: true,
					sourceKey: "custom",
				},
			},
		});

		expect(
			container.querySelector(".saved-ingredient-card--custom"),
		).toBeInTheDocument();

		rerender({
			...baseProps,
			food: {
				...baseProps.food,
				customFood: true,
				sourceKey: "usda",
				sharedProductId: "catalog-product-id",
				trustStatus: "source-verified",
			},
		});

		expect(
			container.querySelector(".saved-ingredient-card--custom"),
		).not.toBeInTheDocument();
	});
});
