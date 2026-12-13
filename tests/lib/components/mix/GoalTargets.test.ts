import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import GoalTargets from "$lib/components/mix/controls/GoalTargets/GoalTargets.svelte";
import type { GoalTargetsProps } from "$lib/components/mix/controls/GoalTargets/types";

const calorieGoal = {
	nutrientId: 1008,
	goalType: "exact" as const,
	targetAmount: 350,
	upperAmount: null,
	toleranceRatio: 0.1,
	importanceWeight: 1,
	sortOrder: 1,
};

const proteinGoal = {
	nutrientId: 1003,
	goalType: "minimum" as const,
	targetAmount: 25,
	upperAmount: null,
	toleranceRatio: 0.1,
	importanceWeight: 1,
	sortOrder: 2,
};

const createProps = (
	overrides: Partial<GoalTargetsProps> = {},
): GoalTargetsProps => ({
	selectedNutrients: [
		{ id: 1008, label: "Calories", unit: "kcal" },
		{ id: 1003, label: "Protein", unit: "g" },
	],
	nutrientGoals: {},
	goalTemplates: [],
	selectedGoalTemplateId: "",
	templateCustomized: false,
	keepExtraGoals: false,
	onTemplateChange: vi.fn(),
	onKeepExtraGoalsChange: vi.fn(),
	onApplyTemplate: vi.fn().mockResolvedValue(true),
	onSaveCurrentTemplate: vi.fn(),
	onDeleteTemplate: vi.fn(),
	onPreviewGoal: vi.fn(),
	onPreviewUpperGoal: vi.fn(),
	onUpdateGoal: vi.fn(),
	onUpdateUpperGoal: vi.fn(),
	onUpdateGoalType: vi.fn(),
	onAddNutrient: vi.fn(),
	onRemoveNutrient: vi.fn(),
	onRemoveTrackedNutrient: vi.fn(),
	getGoal: () => null,
	getTotal: () => 5,
	open: true,
	onOpenChange: vi.fn(),
	...overrides,
});

describe("GoalTargets", () => {
	it("distinguishes clearing a target from removing a tracked nutrient", async () => {
		const props = createProps({
			nutrientGoals: { 1008: calorieGoal },
			getGoal: () => proteinGoal,
		});
		render(GoalTargets, { props });
		expect(screen.getByText("No goal set")).toBeInTheDocument();
		await fireEvent.click(
			screen.getByRole("button", {
				name: "Clear Calories goal; keep nutrient tracked",
			}),
		);
		expect(props.onRemoveNutrient).toHaveBeenCalledWith(1008);
		expect(props.onRemoveTrackedNutrient).not.toHaveBeenCalled();
		await fireEvent.click(
			screen.getByRole("button", {
				name: "Remove Protein from tracked nutrients",
			}),
		);
		expect(props.onRemoveTrackedNutrient).toHaveBeenCalledWith(1003);
		await fireEvent.click(
			screen.getByRole("button", { name: "Set Protein goal" }),
		);
		expect(props.onAddNutrient).toHaveBeenCalledWith(1003);
	});

	it("requires an explicit valid target when a tracked nutrient has no reviewed goal", async () => {
		const props = createProps({
			selectedNutrients: [
				{ id: 9999, label: "Unreviewed nutrient", unit: "mg" },
			],
			onAddNutrient: vi.fn().mockReturnValue(true),
		});
		render(GoalTargets, { props });
		expect(
			screen.getByRole("button", { name: "Save current goals as a preset" }),
		).toBeDisabled();
		await fireEvent.click(
			screen.getByRole("button", { name: "Set Unreviewed nutrient goal" }),
		);
		const input = screen.getByRole("spinbutton", {
			name: "Goal value for Unreviewed nutrient in mg",
		});
		const submit = screen.getByRole("button", {
			name: "Set goal",
		});
		expect(submit).toBeDisabled();
		await fireEvent.input(input, { target: { value: "-1" } });
		await fireEvent.submit(input.closest("form")!);
		expect(props.onAddNutrient).not.toHaveBeenCalled();
		await fireEvent.input(input, { target: { value: "0" } });
		expect(submit).toBeEnabled();
		await fireEvent.submit(input.closest("form")!);
		expect(props.onAddNutrient).toHaveBeenCalledWith(9999, 0);
	});

	it("labels partial amounts and unknown totals without claiming goals are met", () => {
		render(GoalTargets, {
			props: createProps({
				nutrientGoals: { 1008: calorieGoal, 1003: proteinGoal },
				isTotalIncomplete: () => true,
				isTotalUnknown: (id) => id === 1008,
			}),
		});
		expect(screen.getByText("Unknown")).toBeInTheDocument();
		expect(screen.getByText("Known subtotal")).toBeInTheDocument();
		expect(screen.getAllByText("Full total unknown")).toHaveLength(2);
		expect(
			document.querySelectorAll('.goal-input[data-status="incomplete"]'),
		).toHaveLength(2);
		expect(
			document.querySelector('.goal-input[data-status="met"]'),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("slider", { name: "Set Calories goal" }),
		).toHaveAttribute(
			"aria-valuetext",
			expect.stringContaining("current amount unknown"),
		);
	});

	it("applies, explains, and manages DB-backed personal presets", async () => {
		const onTemplateChange = vi.fn();
		const onApplyTemplate = vi.fn().mockResolvedValue(true);
		const onDeleteTemplate = vi.fn();
		const onUpdateGoalType = vi.fn();
		const personalTemplate = {
			id: "00000000-0000-4000-8000-000000000002",
			selectionId: "user:00000000-0000-4000-8000-000000000002",
			scope: "user" as const,
			versionId: null,
			version: null,
			label: "Weekday lunch",
			description: "Your saved nutrition goals.",
			goalBasis: "per_mix" as const,
			goals: { 1008: calorieGoal, 1003: proteinGoal },
			sourceKey: null,
			sourceReference: null,
			reviewedAt: null,
			isDefault: false,
		};

		render(GoalTargets, {
			props: {
				selectedNutrients: [{ id: 1008, label: "Calories", unit: "kcal" }],
				nutrientGoals: { 1008: calorieGoal },
				goalTemplates: [personalTemplate],
				selectedGoalTemplateId: personalTemplate.selectionId,
				templateCustomized: true,
				keepExtraGoals: false,
				onTemplateChange,
				onKeepExtraGoalsChange: vi.fn(),
				onApplyTemplate,
				onSaveCurrentTemplate: vi.fn(),
				onDeleteTemplate,
				onPreviewGoal: vi.fn(),
				onPreviewUpperGoal: vi.fn(),
				onUpdateGoal: vi.fn(),
				onUpdateUpperGoal: vi.fn(),
				onUpdateGoalType,
				onAddNutrient: vi.fn(),
				onRemoveNutrient: vi.fn(),
				getGoal: () => calorieGoal,
				getTotal: () => 350,
				open: true,
				onOpenChange: vi.fn(),
			},
		});

		expect(
			screen.queryByText("Your saved nutrition goals."),
		).not.toBeInTheDocument();

		await fireEvent.click(
			screen.getByRole("combobox", { name: "Goal preset" }),
		);
		await fireEvent.click(
			screen.getByRole("option", { name: "Weekday lunch · Yours" }),
		);
		expect(onTemplateChange).toHaveBeenCalledWith(personalTemplate.selectionId);
		expect(screen.getByText("Your saved nutrition goals.")).toBeInTheDocument();
		expect(screen.getByText("Customized")).toBeInTheDocument();
		expect(screen.getByText("=350 kcal")).toBeInTheDocument();
		expect(screen.getByText("≥25 g")).toBeInTheDocument();

		await fireEvent.click(screen.getByRole("button", { name: "Apply" }));
		expect(onApplyTemplate).toHaveBeenCalledOnce();
		expect(
			screen.queryByText("Your saved nutrition goals."),
		).not.toBeInTheDocument();

		await fireEvent.click(
			screen.getByRole("combobox", { name: "Goal rule for Calories" }),
		);
		await fireEvent.click(screen.getByRole("option", { name: "At least" }));
		expect(onUpdateGoalType).toHaveBeenCalledWith(1008, "minimum");

		await fireEvent.click(
			screen.getByRole("combobox", { name: "Goal preset" }),
		);
		await fireEvent.click(
			screen.getByRole("option", { name: "Weekday lunch · Yours" }),
		);
		const deletePreset = screen.getByRole("button", { name: "Delete preset" });
		await fireEvent.click(deletePreset);
		// The pressed button is the opener that the confirmation returns focus to.
		expect(onDeleteTemplate).toHaveBeenCalledWith(
			personalTemplate.id,
			deletePreset,
		);
	});

	it("keeps the preset preview available when applying fails", async () => {
		const template = {
			id: "00000000-0000-4000-8000-000000000003",
			selectionId: "system:00000000-0000-4000-8000-000000000003",
			scope: "system" as const,
			versionId: "00000000-0000-4000-8000-000000000003",
			version: 1,
			label: "Balanced",
			description: "Moderate calories, protein, carbs, fiber, and sugar.",
			goalBasis: "per_mix" as const,
			goals: { 1008: calorieGoal },
			sourceKey: null,
			sourceReference: null,
			reviewedAt: null,
			isDefault: true,
		};

		render(GoalTargets, {
			props: {
				selectedNutrients: [{ id: 1008, label: "Calories", unit: "kcal" }],
				nutrientGoals: { 1008: calorieGoal },
				goalTemplates: [template],
				selectedGoalTemplateId: template.selectionId,
				templateCustomized: false,
				keepExtraGoals: false,
				onTemplateChange: vi.fn(),
				onKeepExtraGoalsChange: vi.fn(),
				onApplyTemplate: vi.fn().mockResolvedValue(false),
				onSaveCurrentTemplate: vi.fn(),
				onDeleteTemplate: vi.fn(),
				onPreviewGoal: vi.fn(),
				onPreviewUpperGoal: vi.fn(),
				onUpdateGoal: vi.fn(),
				onUpdateUpperGoal: vi.fn(),
				onUpdateGoalType: vi.fn(),
				onAddNutrient: vi.fn(),
				onRemoveNutrient: vi.fn(),
				getGoal: () => calorieGoal,
				getTotal: () => 350,
				open: true,
				onOpenChange: vi.fn(),
			},
		});

		await fireEvent.click(
			screen.getByRole("combobox", { name: "Goal preset" }),
		);
		await fireEvent.click(screen.getByRole("option", { name: "Balanced" }));
		expect(screen.getByText(template.description)).toBeInTheDocument();

		await fireEvent.click(screen.getByRole("button", { name: "Apply" }));
		expect(screen.getByText(template.description)).toBeInTheDocument();
	});
});
