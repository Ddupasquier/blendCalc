import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";

import ListCardPreview from "$lib/components/ingredients/manual-entry/ListCardPreview/ListCardPreview.svelte";
import { createDefaultCardImagePlacement } from "$lib/utils/food/images/imagePlacement";

const baseProps = {
	listLabel: "Fridge",
	name: "",
	category: "",
	calories: null,
	caloriesBasis: "serving",
	imageUrl: "",
	placement: createDefaultCardImagePlacement(),
	photoPendingReview: false,
	canAddPhoto: false,
	onAddPhoto: () => {},
};

describe("ListCardPreview", () => {
	it("holds the card's place before anything is entered", () => {
		render(ListCardPreview, { props: baseProps });

		expect(
			screen.getByRole("heading", { name: "How it will look in your Fridge" }),
		).toBeInTheDocument();
		const card = screen.getByRole("group", { name: "Fridge card preview" });
		expect(card).toHaveTextContent("Your food's name");
		expect(card).toHaveTextContent("Category and Calories");
		expect(card.querySelector("img")).toBeNull();
		expect(
			screen.getByText("A food saved just for you shows its category symbol."),
		).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Add a photo" })).toBeNull();
	});

	it("shows the name, category and Calories, and follows the list", () => {
		render(ListCardPreview, {
			props: {
				...baseProps,
				listLabel: "Shopping List",
				name: "Oat Bar",
				category: "Protein bars",
				calories: 1210.4,
			},
		});

		const card = screen.getByRole("group", {
			name: "Shopping List card preview",
		});
		expect(card).toHaveTextContent("Oat Bar");
		expect(card).toHaveTextContent("Protein bars · 1,210 kcal per serving");
	});

	it("shows zero Calories and leaves out a missing category", () => {
		render(ListCardPreview, {
			props: {
				...baseProps,
				name: "Water",
				calories: 0,
				caloriesBasis: "100 g",
			},
		});

		expect(
			screen.getByRole("group", { name: "Fridge card preview" }),
		).toHaveTextContent("0 kcal per 100 g");
	});

	it("offers an optional photo while the food can be shared", async () => {
		const onAddPhoto = vi.fn();
		render(ListCardPreview, {
			props: { ...baseProps, canAddPhoto: true, onAddPhoto },
		});

		await fireEvent.click(screen.getByRole("button", { name: "Add a photo" }));
		expect(onAddPhoto).toHaveBeenCalledOnce();
		expect(
			screen.getByText("Optional. A shared food shows its photo after review."),
		).toBeInTheDocument();
	});

	it("says a chosen photo waits for review", () => {
		render(ListCardPreview, {
			props: {
				...baseProps,
				name: "Oat Bar",
				imageUrl: "blob:preview",
				photoPendingReview: true,
				canAddPhoto: true,
			},
		});

		expect(document.querySelector("img")).toHaveAttribute(
			"src",
			"blob:preview",
		);
		expect(screen.queryByRole("button", { name: "Add a photo" })).toBeNull();
		expect(
			screen.getByText(/Your photo shows on the card after review/),
		).toBeInTheDocument();
	});
});
