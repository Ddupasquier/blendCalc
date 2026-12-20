import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import NutritionLabelOcrInput from "$lib/components/ingredients/manual-entry/NutritionLabelOcrInput/NutritionLabelOcrInput.svelte";
import type { NutritionLabelOcrJobRunner } from "$lib/components/ingredients/manual-entry/NutritionLabelOcrInput/types";
import type { ManualEntryNutrientDefinition } from "$lib/utils/food/nutrients/nutrientDefinitions";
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
	nutrientField(1114, "Vitamin D (D2 + D3) (mcg)", "UG"),
];

const photo = new File(["label"], "nutrition-label.png", {
	type: "image/png",
});

describe("NutritionLabelOcrInput", () => {
	it("sends the adjusted crop to background recognition and waits for explicit review", async () => {
		const onPhotoChange = vi.fn();
		const onApply = vi.fn();
		const runJob = vi.fn().mockResolvedValue({
			jobId: "01234567-89ab-4cde-8f01-23456789abcd",
			result: {
				candidates: [
					{
						nutrientId: 1008,
						nutrientName: "Calories",
						value: 120,
						unitName: "KCAL",
					},
					{
						nutrientId: 1004,
						nutrientName: "Total Fat",
						value: 2,
						unitName: "G",
					},
				],
				qualitativeFacts: [],
				serving: { label: "1 cup", gramWeight: 240 },
				confidence: 91,
			},
		});

		const { rerender } = render(NutritionLabelOcrInput, {
			props: {
				mappings,
				nutrientFields,
				photo: null,
				runJob,
				onPhotoChange,
				onApply,
			},
		});
		await fireEvent.change(
			screen.getByLabelText("Choose existing nutrition facts photo"),
			{ target: { files: [photo] } },
		);
		expect(onPhotoChange).toHaveBeenCalledWith(photo);

		await rerender({
			mappings,
			nutrientFields,
			photo,
			runJob,
			onPhotoChange,
			onApply,
		});
		await fireEvent.input(screen.getByLabelText("Left edge"), {
			target: { value: "20" },
		});
		await fireEvent.click(screen.getByRole("button", { name: "Read label" }));

		await waitFor(() => {
			expect(screen.getByText("Calories: 120 kcal")).toBeInTheDocument();
		});
		expect(onApply).not.toHaveBeenCalled();
		expect(runJob).toHaveBeenCalledWith(
			expect.objectContaining({
				file: photo,
				crop: { left: 0.2, top: 0, right: 1, bottom: 1 },
			}),
		);

		await fireEvent.click(
			screen.getByRole("button", { name: "Use selected values" }),
		);
		expect(onApply).toHaveBeenCalledWith({
			candidates: [
				expect.objectContaining({ nutrientId: 1008, value: 120 }),
				expect.objectContaining({ nutrientId: 1004, value: 2 }),
			],
			qualitativeFacts: [],
			serving: { label: "1 cup", gramWeight: 240 },
		});
	});

	it("keeps the crop and form available while background recognition is cancelled", async () => {
		const runJob: NutritionLabelOcrJobRunner = ({
			onPrepared,
			onJobId,
			onStatus,
			onUploadProgress,
			signal,
		}) =>
			new Promise<Awaited<ReturnType<NutritionLabelOcrJobRunner>>>(
				(_resolve, reject) => {
					onPrepared?.();
					onUploadProgress?.(0.5);
					onJobId?.("01234567-89ab-4cde-8f01-23456789abcd");
					onStatus?.("running");
					signal?.addEventListener("abort", () => reject(signal.reason), {
						once: true,
					});
				},
			);
		render(NutritionLabelOcrInput, {
			props: {
				mappings,
				nutrientFields,
				photo,
				runJob,
				onPhotoChange: vi.fn(),
				onApply: vi.fn(),
			},
		});

		await fireEvent.click(screen.getByRole("button", { name: "Read label" }));
		expect(
			await screen.findByText("Reading the label in the background…"),
		).toBeInTheDocument();
		expect(screen.getByRole("progressbar")).not.toHaveAttribute("value");

		await fireEvent.click(
			screen.getByRole("button", { name: "Stop label scan" }),
		);
		await waitFor(() =>
			expect(screen.getByRole("button", { name: "Read label" })).toBeEnabled(),
		);
		expect(
			screen.getByAltText("Selected nutrition label crop preview"),
		).toBeInTheDocument();
		expect(screen.queryByText(/could not be read/i)).not.toBeInTheDocument();
	});

	it("keeps manual entry and the selected crop available after a timeout", async () => {
		const runJob = vi
			.fn()
			.mockRejectedValue(
				new DOMException("Recognition timed out", "TimeoutError"),
			);
		render(NutritionLabelOcrInput, {
			props: {
				mappings,
				nutrientFields,
				photo,
				runJob,
				onPhotoChange: vi.fn(),
				onApply: vi.fn(),
			},
		});

		await fireEvent.click(screen.getByRole("button", { name: "Read label" }));
		await screen.findByText(/The label scan took too long and was stopped/i);
		expect(screen.getByRole("button", { name: "Read label" })).toBeEnabled();
		expect(
			screen.getByAltText("Selected nutrition label crop preview"),
		).toBeInTheDocument();
	});

	it("names suggestions as the form does and leaves disagreeing calories unchecked", async () => {
		const onApply = vi.fn();
		const runJob = vi.fn().mockResolvedValue({
			jobId: "01234567-89ab-4cde-8f01-23456789abcd",
			result: {
				candidates: [
					{
						nutrientId: 1008,
						nutrientName: "Energy",
						value: 2,
						unitName: "KCAL",
					},
					{
						nutrientId: 1004,
						nutrientName: "Total lipid (fat)",
						value: 8,
						unitName: "G",
					},
					{
						nutrientId: 1005,
						nutrientName: "Carbohydrate, by difference",
						value: 37,
						unitName: "G",
					},
					{
						nutrientId: 1003,
						nutrientName: "Protein",
						value: 3,
						unitName: "G",
					},
					{
						nutrientId: 1114,
						nutrientName: "Vitamin D (D2 + D3)",
						value: 2,
						unitName: "UG",
					},
					{
						nutrientId: 1092,
						nutrientName: "Potassium, K",
						value: 235,
						unitName: "MG",
					},
				],
				qualitativeFacts: [],
				serving: null,
				confidence: 91,
			},
		});
		render(NutritionLabelOcrInput, {
			props: {
				mappings,
				nutrientFields,
				photo,
				runJob,
				onPhotoChange: vi.fn(),
				onApply,
			},
		});

		await fireEvent.click(screen.getByRole("button", { name: "Read label" }));

		expect(
			await screen.findByRole("checkbox", { name: "Calories: 2 kcal" }),
		).not.toBeChecked();
		expect(
			screen.getByRole("checkbox", { name: "Total Fat: 8 g" }),
		).toBeChecked();
		expect(
			screen.getByRole("checkbox", { name: "Total Carbohydrates: 37 g" }),
		).toBeChecked();
		expect(
			screen.getByRole("checkbox", { name: "Vitamin D (D2 + D3): 2 mcg" }),
		).toBeChecked();
		// The form has no potassium field here, so the value could not be applied.
		expect(screen.queryByText(/235/)).not.toBeInTheDocument();
		expect(
			screen.queryByText(/Energy|lipid|by difference/),
		).not.toBeInTheDocument();
		expect(screen.getByText("Check the calories")).toBeInTheDocument();
		expect(
			screen.getByText(
				/Calories read as 2 kcal, but the fat, carbohydrate and protein read from this label add up to about 232 kcal\./,
			),
		).toBeInTheDocument();

		await fireEvent.click(
			screen.getByRole("button", { name: "Use selected values" }),
		);
		expect(onApply).toHaveBeenCalledWith({
			candidates: [
				expect.objectContaining({ nutrientId: 1004, value: 8 }),
				expect.objectContaining({ nutrientId: 1005, value: 37 }),
				expect.objectContaining({ nutrientId: 1003, value: 3 }),
				expect.objectContaining({ nutrientId: 1114, value: 2 }),
			],
			qualitativeFacts: [],
			serving: null,
		});
	});

	it("keeps agreeing calories checked without a warning", async () => {
		const runJob = vi.fn().mockResolvedValue({
			jobId: "01234567-89ab-4cde-8f01-23456789abcd",
			result: {
				candidates: [
					{
						nutrientId: 1008,
						nutrientName: "Energy",
						value: 230,
						unitName: "KCAL",
					},
					{ nutrientId: 1004, nutrientName: "Fat", value: 8, unitName: "G" },
					{
						nutrientId: 1005,
						nutrientName: "Carbohydrate",
						value: 37,
						unitName: "G",
					},
					{
						nutrientId: 1003,
						nutrientName: "Protein",
						value: 3,
						unitName: "G",
					},
				],
				qualitativeFacts: [],
				serving: null,
				confidence: 91,
			},
		});
		render(NutritionLabelOcrInput, {
			props: {
				mappings,
				nutrientFields,
				photo,
				runJob,
				onPhotoChange: vi.fn(),
				onApply: vi.fn(),
			},
		});

		await fireEvent.click(screen.getByRole("button", { name: "Read label" }));

		expect(
			await screen.findByRole("checkbox", { name: "Calories: 230 kcal" }),
		).toBeChecked();
		expect(screen.queryByText("Check the calories")).not.toBeInTheDocument();
	});
});
