import { beforeEach, describe, expect, it, vi } from "vitest";

const pinnedContext = vi.hoisted(() => ({ userId: "user-1", supabase: {} }));
vi.mock("$lib/utils/storage/client/accountRequestContext", () => ({
	captureAccountRequestOwner: (
		_id?: string | null,
		isCurrent: () => boolean = () => true,
	) => ({ userId: "user-1", isCurrent }),
	createAccountRequestContext: vi.fn(async (owner) =>
		owner.isCurrent() ? pinnedContext : null,
	),
}));

const mixGoalStorage = vi.hoisted(() => ({
	applyCloudMixGoalTemplate: vi.fn(),
	applyCloudUserMixGoalTemplate: vi.fn(),
	deleteCloudUserMixGoalTemplate: vi.fn(),
	saveCloudMixGoalConfiguration: vi.fn(),
	saveCloudUserMixGoalTemplate: vi.fn(),
}));

vi.mock("$lib/utils/storage/supabase", () => mixGoalStorage);

import { createMixGoalConfigurationController } from "$lib/utils/mix/state/mixGoalConfigurationController.svelte";
import type { MixGoalMap, MixGoalTemplate } from "$lib/utils/mix/goals/types";

const createGoal = (
	nutrientId: number,
	targetAmount: number,
	sortOrder = 1,
) => ({
	nutrientId,
	goalType: "exact" as const,
	targetAmount,
	upperAmount: null,
	toleranceRatio: 0.05,
	importanceWeight: 1,
	sortOrder,
});

const defaultGoals: MixGoalMap = {
	1008: createGoal(1008, 350),
};

const systemTemplate: MixGoalTemplate = {
	id: "balanced",
	selectionId: "system:balanced-v1",
	scope: "system",
	versionId: "balanced-v1",
	version: 1,
	label: "Balanced",
	description: "Balanced goals",
	goalBasis: "per_mix",
	goals: defaultGoals,
	sourceKey: "blendcalc",
	sourceReference: null,
	reviewedAt: "2026-08-26T00:00:00.000Z",
	isDefault: true,
};

const createController = (
	options: Partial<
		Parameters<typeof createMixGoalConfigurationController>[0]
	> = {},
) => {
	const onGoalConfigurationChanged = vi.fn();
	const controller = createMixGoalConfigurationController({
		initialSelectedNutrientIds: [1008],
		initialNutrientOptions: [{ id: 1008, label: "Calories" }],
		defaultGoals,
		defaultTemplate: systemTemplate,
		systemTemplates: [systemTemplate],
		nutrientCatalog: [
			{ id: 1008, label: "Calories", unit: "kcal" },
			{ id: 1003, label: "Protein", unit: "g" },
		],
		onGoalConfigurationChanged,
		...options,
	});
	return {
		controller,
		onGoalConfigurationChanged,
	};
};

describe("createMixGoalConfigurationController", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mixGoalStorage.saveCloudMixGoalConfiguration.mockImplementation(
			async (configuration) => configuration.goals,
		);
	});

	it("starts from the default template when the user has no saved configuration", () => {
		const { controller } = createController();

		expect(controller.state.goals).toEqual(defaultGoals);
		expect(controller.state.selectedTemplateId).toBe(
			systemTemplate.selectionId,
		);
		expect(controller.state.templateCustomized).toBe(false);
	});

	it("includes newly targeted nutrients when applying a preset and preserves chosen totals", async () => {
		const proteinGoals = { 1003: createGoal(1003, 25) };
		const proteinTemplate: MixGoalTemplate = {
			...systemTemplate,
			id: "protein",
			selectionId: "system:protein-v1",
			versionId: "protein-v1",
			label: "Protein",
			goals: proteinGoals,
		};
		mixGoalStorage.applyCloudMixGoalTemplate.mockResolvedValue(proteinGoals);
		const controller = createMixGoalConfigurationController({
			initialSelectedNutrientIds: [1008],
			initialNutrientOptions: [{ id: 1008, label: "Calories" }],
			defaultGoals,
			defaultTemplate: systemTemplate,
			systemTemplates: [systemTemplate, proteinTemplate],
			nutrientCatalog: [
				{ id: 1008, label: "Calories", unit: "kcal" },
				{ id: 1003, label: "Protein", unit: "g" },
			],
			onGoalConfigurationChanged: vi.fn(),
		});
		controller.selectTemplate(proteinTemplate.selectionId);

		const applied = await controller.applySelectedTemplate();

		expect(applied).toBe(true);
		expect(controller.state.goals).toEqual(proteinGoals);
		expect(controller.state.selectedNutrientIds).toEqual([1008, 1003]);
		expect(controller.state.nutrientOptions).toEqual([
			{ id: 1008, label: "Calories" },
			{ id: 1003, label: "Protein" },
		]);
	});

	it("keeps goals optional while showing chosen nutrition totals", () => {
		const { controller } = createController({ startWithDefaultGoals: false });
		expect(controller.state.goals).toEqual({});
		expect(controller.state.selectedTemplateId).toBe("");
		expect(controller.state.selectedNutrientIds).toEqual([1008]);
	});

	it("adds a goal to tracked nutrition and keeps its nutrient after clearing the target", async () => {
		const { controller } = createController({ startWithDefaultGoals: false });
		expect(controller.addNutrient(1003, 25)).toBe(true);
		expect(controller.state.goals[1003]).toBeDefined();
		expect(controller.state.selectedNutrientIds).toEqual([1008, 1003]);
		controller.removeNutrient(1003);
		expect(controller.state.goals).toEqual({});
		expect(controller.state.selectedNutrientIds).toEqual([1008, 1003]);
		await vi.waitFor(() =>
			expect(
				mixGoalStorage.saveCloudMixGoalConfiguration,
			).toHaveBeenCalledTimes(2),
		);
	});

	it("hydrates the union of saved totals and goals without duplicating numeric IDs", () => {
		const proteinGoals = { 1003: createGoal(1003, 25) };
		const { controller } = createController({
			initialSelectedNutrientIds: ["1008", 1008, 9999],
			initialPreferences: {
				hasGoalConfiguration: true,
				nutrientGoals: proteinGoals,
			},
		});
		expect(controller.state.selectedNutrientIds).toEqual(["1008", 1003]);
		expect(controller.state.nutrientOptions).toEqual([
			{ id: 1008, label: "Calories" },
			{ id: 1003, label: "Protein" },
		]);
		expect(controller.state.goals).toEqual(proteinGoals);
		controller.replaceTrackedNutrients([], []);
		expect(controller.state.selectedNutrientIds).toEqual([1003]);
		expect(controller.state.goals).toEqual(proteinGoals);
	});

	it("removes a tracked nutrient and its target only through the explicit removal action", async () => {
		mixGoalStorage.saveCloudMixGoalConfiguration.mockResolvedValue({});
		const { controller } = createController();
		controller.removeTrackedNutrient(1008);
		expect(controller.state.selectedNutrientIds).toEqual([]);
		expect(controller.state.nutrientOptions).toEqual([]);
		expect(controller.state.goals).toEqual({});
		await vi.waitFor(() =>
			expect(mixGoalStorage.saveCloudMixGoalConfiguration).toHaveBeenCalledWith(
				expect.objectContaining({ goals: {} }),
				pinnedContext,
			),
		);
		expect(controller.state.selectedNutrientIds).toEqual([]);
	});

	it("does not invent a target for a tracked nutrient with no reviewed goal", async () => {
		const { controller } = createController({
			startWithDefaultGoals: false,
			initialSelectedNutrientIds: [9999],
			initialNutrientOptions: [{ id: 9999, label: "Unreviewed nutrient" }],
			nutrientCatalog: [{ id: 9999, label: "Unreviewed nutrient", unit: "mg" }],
		});
		expect(controller.state.selectedNutrientIds).toEqual([9999]);
		expect(controller.addNutrient(9999)).toBe(false);
		expect(controller.state.goals).toEqual({});
		expect(controller.addNutrient(9999, 0)).toBe(true);
		expect(controller.state.goals[9999].targetAmount).toBe(0);
		expect(controller.state.selectedNutrientIds).toEqual([9999]);
		await vi.waitFor(() =>
			expect(mixGoalStorage.saveCloudMixGoalConfiguration).toHaveBeenCalledWith(
				expect.objectContaining({
					goals: expect.objectContaining({
						9999: expect.objectContaining({ targetAmount: 0 }),
					}),
				}),
				pinnedContext,
			),
		);
	});

	it("removes a tracked nutrient without creating or saving a goal", () => {
		const { controller } = createController({ startWithDefaultGoals: false });
		controller.removeTrackedNutrient(1008);
		expect(controller.state.selectedNutrientIds).toEqual([]);
		expect(controller.state.goals).toEqual({});
		expect(mixGoalStorage.saveCloudMixGoalConfiguration).not.toHaveBeenCalled();
	});

	it("tracks a catalog nutrient once without creating a goal", () => {
		const { controller } = createController({ startWithDefaultGoals: false });

		expect(controller.addTrackedNutrient(1003)).toBe(true);
		expect(controller.state.selectedNutrientIds).toEqual([1008, 1003]);
		expect(controller.state.nutrientOptions).toEqual([
			{ id: 1008, label: "Calories" },
			{ id: 1003, label: "Protein" },
		]);
		expect(controller.addTrackedNutrient("1003")).toBe(false);
		expect(controller.addTrackedNutrient(9999)).toBe(false);
		expect(controller.state.selectedNutrientIds).toEqual([1008, 1003]);
		expect(controller.state.goals).toEqual({});
		expect(mixGoalStorage.saveCloudMixGoalConfiguration).not.toHaveBeenCalled();
	});

	it("preserves both selected totals and saved goals when applying a preset fails", async () => {
		mixGoalStorage.applyCloudMixGoalTemplate.mockResolvedValue(null);
		const { controller } = createController({
			initialSelectedNutrientIds: [1003],
			initialNutrientOptions: [{ id: 1003, label: "Protein" }],
		});
		const beforeSelection = [...controller.state.selectedNutrientIds];
		controller.selectTemplate(systemTemplate.selectionId);
		expect(await controller.applySelectedTemplate()).toBe(false);
		expect(controller.state.selectedNutrientIds).toEqual(beforeSelection);
		expect(controller.state.goals).toEqual(defaultGoals);
	});

	it("does not start a queued goal write after the workspace owner changes", async () => {
		let current = true;
		const { controller } = createController({ isCurrent: () => current });
		controller.updateGoal(1008, "400");
		current = false;
		await Promise.resolve();
		await Promise.resolve();
		expect(mixGoalStorage.saveCloudMixGoalConfiguration).not.toHaveBeenCalled();
	});

	it("edits and persists a configured goal", async () => {
		const savedGoals = { 1008: createGoal(1008, 400) };
		mixGoalStorage.saveCloudMixGoalConfiguration.mockResolvedValue(savedGoals);
		const { controller, onGoalConfigurationChanged } = createController();

		controller.updateGoal(1008, "400");
		await vi.waitFor(() => {
			expect(mixGoalStorage.saveCloudMixGoalConfiguration).toHaveBeenCalledWith(
				expect.objectContaining({ goals: savedGoals }),
				pinnedContext,
			);
		});

		expect(controller.state.goals).toEqual(savedGoals);
		expect(controller.state.templateCustomized).toBe(true);
		expect(onGoalConfigurationChanged).toHaveBeenCalled();
	});

	it("saves and applies a reusable user template", async () => {
		mixGoalStorage.saveCloudUserMixGoalTemplate.mockResolvedValue("template-1");
		mixGoalStorage.applyCloudUserMixGoalTemplate.mockResolvedValue(
			defaultGoals,
		);
		const { controller } = createController();

		const saved = await controller.saveCurrentTemplate("Weekday goals");

		expect(saved).toBe(true);
		expect(controller.state.userTemplates[0]).toEqual(
			expect.objectContaining({
				id: "template-1",
				label: "Weekday goals",
			}),
		);
		expect(controller.state.selectedTemplateId).toBe("user:template-1");
	});

	it("removes a user template without changing active goal values", async () => {
		mixGoalStorage.saveCloudUserMixGoalTemplate.mockResolvedValue("template-1");
		mixGoalStorage.applyCloudUserMixGoalTemplate.mockResolvedValue(
			defaultGoals,
		);
		mixGoalStorage.deleteCloudUserMixGoalTemplate.mockResolvedValue(true);
		const { controller } = createController();
		await controller.saveCurrentTemplate("Temporary goals");
		const template = controller.state.userTemplates[0];

		const deleted = await controller.deleteTemplate(template);

		expect(deleted).toBe(true);
		expect(controller.state.userTemplates).toEqual([]);
		expect(controller.state.goals).toEqual(defaultGoals);
	});
});
