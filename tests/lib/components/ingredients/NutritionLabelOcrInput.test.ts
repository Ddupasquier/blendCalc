import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import NutritionLabelOcrInput from "$lib/components/ingredients/manual-entry/NutritionLabelOcrInput/NutritionLabelOcrInput.svelte";
import type { NutritionLabelOcrJobRunner } from "$lib/components/ingredients/manual-entry/NutritionLabelOcrInput/types";
import type { ManualEntryNutrientDefinition } from "$lib/utils/food/nutrients/nutrientDefinitions";
import type { NutrientRelationshipRule } from "$lib/utils/food/nutrients/nutrientRelationshipRules";
import type { NutritionLabelOcrMapping } from "$lib/utils/food/ocr/nutritionLabelOcr";

const mappings: NutritionLabelOcrMapping[] = [
	{
		alias: "calories",
		sourceUnitName: "KCAL",
		nutrientId: 1008,
		nutrientName: "Calories",
		targetUnitName: "KCAL",
		priority: 10,
		conversionMultiplier: null,
	},
	{
		alias: "total fat",
		sourceUnitName: "G",
		nutrientId: 1004,
		nutrientName: "Total Fat",
		targetUnitName: "G",
		priority: 10,
		conversionMultiplier: null,
	},
];

const nutrientField = (
	nutrientId: number,
	label: string,
	unitName: string,
): ManualEntryNutrientDefinition => ({
	dedupeKey: `macros:${nutrientId}`,
	nutrientId,
	nutrientName: label,
	nutrientNumber: String(nutrientId),
	unitName,
	nutrientType: null,
	step: "macros",
	group: "Core nutrition",
	groupSort: 1,
	sort: nutrientId,
	label,
	requiredForManualEntry: false,
	requiredForPrivateSave: false,
});

const nutrientFields = [
	nutrientField(1008, "Calories (kcal)", "KCAL"),
	nutrientField(1004, "Total Fat (g)", "G"),
	nutrientField(1005, "Total Carbohydrates (g)", "G"),
	nutrientField(1003, "Protein (g)", "G"),
	nutrientField(1258, "Saturated Fat (g)", "G"),
	nutrientField(1114, "Vitamin D (D2 + D3) (mcg)", "UG"),
];

const photo = new File(["label"], "nutrition-label.png", {
	type: "image/png",
});

const saturatedFatRule: NutrientRelationshipRule = {
	id: "saturated-fat-within-total-fat",
	parentNutrientId: 1004,
	childNutrientId: 1258,
	parentLabel: "Total Fat",
	childLabel: "Saturated Fat",
	relationship: "child_must_not_exceed_parent",
	severity: "error",
	issueCode: "NUTRIENT_CHILD_EXCEEDS_PARENT",
	requiresParent: false,
	tolerance: 0,
};

const amount = (nutrientId: number, value: number, unitName = "G") => ({
	nutrientId,
	nutrientName: String(nutrientId),
	value,
	unitName,
});

const completedJob = (
	candidates: ReturnType<typeof amount>[],
	serving: { label: string; gramWeight: number } | null = {
		label: "1 cup",
		gramWeight: 240,
	},
) => ({
	jobId: "01234567-89ab-4cde-8f01-23456789abcd",
	result: { candidates, qualitativeFacts: [], serving, confidence: 91 },
});

const choosePhoto = () =>
	fireEvent.change(
		screen.getByLabelText("Choose existing nutrition facts photo"),
		{ target: { files: [photo] } },
	);

const renderReader = (
	runJob: NutritionLabelOcrJobRunner,
	relationshipRules: NutrientRelationshipRule[] = [],
) => {
	const onPhotoChange = vi.fn();
	const onApply = vi.fn();
	render(NutritionLabelOcrInput, {
		props: {
			mappings,
			nutrientFields,
			relationshipRules,
			photo: null,
			runJob,
			onPhotoChange,
			onApply,
		},
	});
	return { onPhotoChange, onApply };
};

describe("NutritionLabelOcrInput", () => {
	it("reads the whole photo as soon as it is chosen and fills the form", async () => {
		const runJob = vi
			.fn()
			.mockResolvedValue(
				completedJob([
					amount(1008, 120, "KCAL"),
					amount(1004, 2),
					amount(1005, 20),
					amount(1003, 5),
				]),
			);
		const { onPhotoChange, onApply } = renderReader(runJob);

		await choosePhoto();

		expect(onPhotoChange).toHaveBeenCalledWith(photo);
		await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
		expect(runJob).toHaveBeenCalledWith(
			expect.objectContaining({
				file: photo,
				crop: { left: 0, top: 0, right: 1, bottom: 1 },
			}),
		);
		expect(onApply).toHaveBeenCalledWith({
			candidates: [
				amount(1008, 120, "KCAL"),
				amount(1004, 2),
				amount(1005, 20),
				amount(1003, 5),
			],
			qualitativeFacts: [],
			serving: { label: "1 cup", gramWeight: 240 },
		});
		expect(
			screen.getByText(
				"Filled in 5 values from your photo. Compare them with the package.",
			),
		).toBeInTheDocument();
		expect(screen.queryByText("Check these on the package")).toBeNull();
		expect(screen.queryByRole("button", { name: "Read label" })).toBeNull();
		expect(screen.queryByLabelText("Left edge")).toBeNull();
	});

	it("holds back a part larger than its total until the person ticks it", async () => {
		const runJob = vi
			.fn()
			.mockResolvedValue(
				completedJob([
					amount(1008, 120, "KCAL"),
					amount(1004, 2),
					amount(1005, 20),
					amount(1003, 5),
					amount(1258, 9),
				]),
			);
		const { onApply } = renderReader(runJob, [saturatedFatRule]);

		await choosePhoto();

		await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
		expect(
			onApply.mock.calls[0][0].candidates.map(
				(candidate: { nutrientId: number }) => candidate.nutrientId,
			),
		).toEqual([1008, 1004, 1005, 1003]);
		const held = screen.getByRole("checkbox", {
			name: "Saturated Fat: 9 g (more than Total Fat, 2 g)",
		});
		expect(held).not.toBeChecked();
		const useChecked = screen.getByRole("button", {
			name: "Use checked values",
		});
		expect(useChecked).toBeDisabled();

		await fireEvent.click(held);
		await fireEvent.click(useChecked);

		expect(onApply).toHaveBeenLastCalledWith({
			candidates: [amount(1258, 9)],
			qualitativeFacts: [],
			serving: null,
		});
		expect(
			screen.getByText("Added 1 more value you checked."),
		).toBeInTheDocument();
	});

	it("holds back Calories that disagree with the label's own macros", async () => {
		const runJob = vi
			.fn()
			.mockResolvedValue(
				completedJob([
					amount(1008, 900, "KCAL"),
					amount(1004, 2),
					amount(1005, 20),
					amount(1003, 5),
				]),
			);
		const { onApply } = renderReader(runJob);

		await choosePhoto();

		await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
		expect(
			onApply.mock.calls[0][0].candidates.map(
				(candidate: { nutrientId: number }) => candidate.nutrientId,
			),
		).toEqual([1004, 1005, 1003]);
		expect(
			screen.getByRole("checkbox", { name: /^Calories: 900 kcal \(/ }),
		).not.toBeChecked();
	});

	it("names the core values the photo did not give", async () => {
		const runJob = vi
			.fn()
			.mockResolvedValue(
				completedJob([amount(1008, 120, "KCAL"), amount(1004, 2)], null),
			);
		renderReader(runJob);

		await choosePhoto();

		await waitFor(() =>
			expect(
				screen.getByText(
					"Not read from the photo: Total Carbohydrates, Protein. Type them from the package.",
				),
			).toBeInTheDocument(),
		);
		expect(
			screen.getByText(
				"Filled in 2 values from your photo. Compare them with the package.",
			),
		).toBeInTheDocument();
	});

	it("says so and changes nothing when the photo gives no values", async () => {
		const runJob = vi.fn().mockResolvedValue(completedJob([], null));
		const { onApply } = renderReader(runJob);

		await choosePhoto();

		await waitFor(() =>
			expect(
				screen.getByText(
					"No nutrition values could be read from this photo. Retake it, or type the values below.",
				),
			).toBeInTheDocument(),
		);
		expect(onApply).not.toHaveBeenCalled();
	});

	it("stops a read in progress without changing the form", async () => {
		const runJob: NutritionLabelOcrJobRunner = vi.fn(
			({ signal }) =>
				new Promise<never>((_resolve, reject) => {
					signal?.addEventListener("abort", () => reject(signal.reason), {
						once: true,
					});
				}),
		);
		const { onApply } = renderReader(runJob);

		await choosePhoto();
		await fireEvent.click(
			await screen.findByRole("button", { name: "Stop reading" }),
		);

		await waitFor(() =>
			expect(screen.queryByRole("button", { name: "Stop reading" })).toBeNull(),
		);
		expect(onApply).not.toHaveBeenCalled();
		expect(screen.queryByText("Label photo needs attention")).toBeNull();
	});

	it("keeps typing available after a timeout", async () => {
		const runJob = vi
			.fn()
			.mockRejectedValue(new DOMException("Timed out", "TimeoutError"));
		const { onApply } = renderReader(runJob);

		await choosePhoto();

		await waitFor(() =>
			expect(
				screen.getByText(
					"Reading the label took too long and was stopped. Retake the photo, or type the values below.",
				),
			).toBeInTheDocument(),
		);
		expect(onApply).not.toHaveBeenCalled();
	});
});
