import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import ServingsStep from "$lib/components/ingredients/manual-entry/steps/ServingsStep/ServingsStep.svelte";

function createProps() {
	return {
		servingWeightGrams: 30,
		usesInternal100GramBasis: false,
		requiresServingMeasurement: true,
		useServingMeasure: false,
		servingLabel: "",
		servingMeasureQuantity: null,
		servingMeasureUnit: "tbsp" as const,
		servingMeasureOptions: [
			{ value: "tbsp", label: "tablespoons (tbsp)" },
			{ value: "item", label: "Items", shortLabel: "item" },
			{ value: "cup", label: "cups", shortLabel: "cup" },
		],
		regulatoryDisclosureProfiles: [],
		regulatoryDisclosureProfileError: "",
		regulatoryDisclosureProfileKey: "",
		alcoholByVolumePercent: null,
		requiresAlcoholByVolume: false,
		onServingWeightChange: vi.fn(),
		onServingLabelChange: vi.fn(),
		onUseServingMeasureChange: vi.fn(),
		onServingMeasureQuantityChange: vi.fn(),
		onServingMeasureUnitChange: vi.fn(),
		onRegulatoryDisclosureChange: vi.fn(),
		onAlcoholByVolumeChange: vi.fn(),
	};
}

describe("ServingsStep", () => {
	it("turns the package measure on when an amount is entered", async () => {
		const props = createProps();
		render(ServingsStep, { props });

		expect(screen.getByLabelText(/^grams/i)).toBeInTheDocument();
		expect(
			screen.getByText("BlendCalc will save one serving as 30g."),
		).toHaveAttribute("aria-live", "polite");
		expect(
			screen.queryByLabelText("Serving wording on the package (optional)"),
		).not.toBeInTheDocument();

		await fireEvent.input(screen.getByLabelText(/^amount/i), {
			target: { value: "2" },
		});
		expect(props.onUseServingMeasureChange).toHaveBeenCalledWith(true);
	});

	it("does not repeat a gram weight already printed in the package wording", () => {
		render(ServingsStep, {
			props: {
				...createProps(),
				servingWeightGrams: 28,
				servingLabel: "1 oz (28 g)",
			},
		});

		expect(
			screen.getByText("BlendCalc will save one serving as 1 oz (28 g)."),
		).toBeInTheDocument();
		expect(screen.queryByText(/28 g\) \(28g\)/i)).not.toBeInTheDocument();
	});

	it("does not claim an exact measure for a unit missing from the available controls", () => {
		render(ServingsStep, {
			props: {
				...createProps(),
				servingWeightGrams: 28,
				useServingMeasure: true,
				servingLabel: "1 oz (28 g)",
				servingMeasureQuantity: 1,
				servingMeasureUnit: "oz",
			},
		});

		expect(
			screen.getByText("BlendCalc will save one serving as 1 oz (28 g)."),
		).toBeInTheDocument();
		expect(
			screen.queryByText(/with an exact measure/i),
		).not.toBeInTheDocument();
	});

	it.each([
		[1, "cup", "1 cup (240g)"],
		[0.5, "cup", "0.5 cup (240g)"],
		[2, "cup", "2 cups (240g)"],
		[1, "item", "1 item (240g)"],
		[3, "item", "3 items (240g)"],
		[1, "tbsp", "1 tbsp (240g)"],
		[2, "tbsp", "2 tbsp (240g)"],
	])("words %s %s as %s", (quantity, unit, expected) => {
		render(ServingsStep, {
			props: {
				...createProps(),
				servingWeightGrams: 240,
				useServingMeasure: true,
				servingMeasureQuantity: quantity,
				servingMeasureUnit: unit,
			},
		});

		expect(
			screen.getByText(`BlendCalc will save one serving as ${expected}.`),
		).toBeInTheDocument();
	});
});
