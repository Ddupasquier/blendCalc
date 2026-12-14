import {
	captureAccountRequestOwner,
	createAccountRequestContext,
	type AccountRequestOwner,
} from "$lib/utils/storage/client/accountRequestContext";
import type { CloudDataContext } from "$lib/utils/storage/supabase/shared";
import {
	getDefaultNutrientGoal,
	type NutrientMeta,
} from "$lib/utils/mix/calculations";
import {
	createExactMixGoal,
	withMixGoalTargetAmount,
	type MixGoalBasis,
	type MixGoalMap,
	type MixGoalTemplate,
	type MixGoalType,
} from "$lib/utils/mix/goals/types";
import { getNutrientMeta, type NutrientOption } from "$lib/utils/mix/ui/mixUi";
import { getMixRuntimeConfiguration } from "$lib/utils/food/reference/appReferenceCatalog";
import type { CloudMixPreferences } from "$lib/utils/storage/supabase/shared";
import {
	applyCloudMixGoalTemplate,
	applyCloudUserMixGoalTemplate,
	deleteCloudUserMixGoalTemplate,
	saveCloudMixGoalConfiguration,
	saveCloudUserMixGoalTemplate,
} from "$lib/utils/storage/supabase";

type MixGoalConfigurationControllerOptions = {
	initialPreferences?: CloudMixPreferences;
	initialSelectedNutrientIds: (string | number)[];
	initialNutrientOptions: NutrientOption[];
	startWithDefaultGoals?: boolean;
	isCurrent?: () => boolean;
	requestOwner?: AccountRequestOwner;
	defaultGoals: MixGoalMap;
	defaultTemplate: MixGoalTemplate | null;
	systemTemplates: MixGoalTemplate[];
	nutrientCatalog: NutrientMeta[];
	onGoalConfigurationChanged: () => void;
};

type SaveGoalConfigurationOptions = {
	nextGoalBasis?: MixGoalBasis;
	nextSourceTemplateVersionId?: string | null;
	nextSourceUserTemplateId?: string | null;
	nextTemplateCustomized?: boolean;
};

const getInitialTemplateSelectionId = (
	preferences: CloudMixPreferences | undefined,
	systemTemplates: MixGoalTemplate[],
	defaultTemplate: MixGoalTemplate | null,
) => {
	if (preferences?.sourceGoalTemplateVersionId) {
		return (
			systemTemplates.find(
				(template) =>
					template.versionId === preferences.sourceGoalTemplateVersionId,
			)?.selectionId ?? ""
		);
	}
	if (preferences?.sourceUserGoalTemplateId) {
		return `user:${preferences.sourceUserGoalTemplateId}`;
	}
	return preferences?.hasGoalConfiguration
		? ""
		: (defaultTemplate?.selectionId ?? "");
};

export const createMixGoalConfigurationController = ({
	initialPreferences,
	initialSelectedNutrientIds,
	initialNutrientOptions,
	startWithDefaultGoals = true,
	isCurrent = () => true,
	requestOwner = captureAccountRequestOwner(undefined, isCurrent),
	defaultGoals,
	defaultTemplate,
	systemTemplates,
	nutrientCatalog,
	onGoalConfigurationChanged,
}: MixGoalConfigurationControllerOptions) => {
	const hasInitialGoalConfiguration =
		initialPreferences?.hasGoalConfiguration ?? false;
	const state = $state({
		goals: {
			...(hasInitialGoalConfiguration
				? (initialPreferences?.nutrientGoals ?? {})
				: startWithDefaultGoals
					? defaultGoals
					: {}),
		} as MixGoalMap,
		goalBasis: (hasInitialGoalConfiguration
			? (initialPreferences?.goalBasis ?? "per_mix")
			: (defaultTemplate?.goalBasis ?? "per_mix")) as MixGoalBasis,
		sourceTemplateVersionId: hasInitialGoalConfiguration
			? (initialPreferences?.sourceGoalTemplateVersionId ?? null)
			: startWithDefaultGoals
				? (defaultTemplate?.versionId ?? null)
				: null,
		sourceUserTemplateId: hasInitialGoalConfiguration
			? (initialPreferences?.sourceUserGoalTemplateId ?? null)
			: null,
		templateCustomized: hasInitialGoalConfiguration
			? (initialPreferences?.goalTemplateCustomized ?? true)
			: !defaultTemplate,
		userTemplates: initialPreferences?.userGoalTemplates ?? [],
		selectedTemplateId: getInitialTemplateSelectionId(
			initialPreferences,
			systemTemplates,
			startWithDefaultGoals ? defaultTemplate : null,
		),
		keepExtraGoals: false,
		busy: false,
		error: "",
		dialogBusy: false,
		dialogError: "",
		selectedNutrientIds: initialSelectedNutrientIds,
		nutrientOptions: initialNutrientOptions,
	});
	let saveRequestId = 0;
	let saveQueue: Promise<void> = Promise.resolve();
	const templates = $derived([...systemTemplates, ...state.userTemplates]);

	const markGoalConfigurationChanged = () => {
		onGoalConfigurationChanged();
	};

	const replaceTrackedNutrients = (
		selectedNutrientIds: (string | number)[],
		nutrientOptions: NutrientOption[],
	) => {
		const knownNutrients = new Map(
			nutrientCatalog.map((nutrient) => [Number(nutrient.id), nutrient]),
		);
		const trackedIds = new Map<number, string | number>();
		for (const id of [
			...selectedNutrientIds,
			...Object.values(state.goals)
				.sort((left, right) => left.sortOrder - right.sortOrder)
				.map((goal) => goal.nutrientId),
		]) {
			const numericId = Number(id);
			if (knownNutrients.has(numericId) && !trackedIds.has(numericId))
				trackedIds.set(numericId, id);
		}
		state.selectedNutrientIds = [...trackedIds.values()];
		state.nutrientOptions = state.selectedNutrientIds.map((id) => {
			const option = nutrientOptions.find(
				(item) => Number(item.id) === Number(id),
			);
			return (
				option ?? {
					id,
					label: knownNutrients.get(Number(id))?.label ?? String(id),
				}
			);
		});
	};
	const includeConfiguredGoalsInTrackedNutrients = () =>
		replaceTrackedNutrients(state.selectedNutrientIds, state.nutrientOptions);
	includeConfiguredGoalsInTrackedNutrients();

	const saveGoals = async (
		nextGoals: MixGoalMap,
		{
			nextGoalBasis = state.goalBasis,
			nextSourceTemplateVersionId = state.sourceTemplateVersionId,
			nextSourceUserTemplateId = state.sourceUserTemplateId,
			nextTemplateCustomized = true,
		}: SaveGoalConfigurationOptions = {},
	) => {
		const requestId = ++saveRequestId;
		state.error = "";
		let savedGoals: MixGoalMap | null = null;
		const saveRequest = saveQueue.then(async () => {
			if (!isCurrent()) return;
			const context = await createAccountRequestContext(requestOwner);
			if (!context || !isCurrent()) return;
			savedGoals = await saveCloudMixGoalConfiguration(
				{
					goals: nextGoals,
					goalBasis: nextGoalBasis,
					sourceTemplateVersionId: nextSourceTemplateVersionId,
					sourceUserTemplateId: nextSourceUserTemplateId,
					templateCustomized: nextTemplateCustomized,
				},
				context,
			);
		});
		saveQueue = saveRequest.catch(() => undefined);
		await saveRequest;
		if (!savedGoals) {
			if (requestId === saveRequestId) {
				state.error =
					"Your nutrition goals could not be saved. Check your connection and try again.";
			}
			return false;
		}
		if (!isCurrent()) return false;
		if (requestId !== saveRequestId) return true;

		state.goals = savedGoals;
		includeConfiguredGoalsInTrackedNutrients();
		state.goalBasis = nextGoalBasis;
		state.sourceTemplateVersionId = nextSourceTemplateVersionId;
		state.sourceUserTemplateId = nextSourceUserTemplateId;
		state.templateCustomized = nextTemplateCustomized;
		return true;
	};

	const applyTemplate = async (
		template: MixGoalTemplate,
		keepExistingGoals: boolean,
		context?: CloudDataContext,
	) => {
		if (state.busy || !isCurrent()) return false;
		state.busy = true;
		state.error = "";
		let savedGoals: MixGoalMap | null = null;
		try {
			const requestContext =
				context ?? (await createAccountRequestContext(requestOwner));
			if (requestContext && isCurrent())
				savedGoals =
					template.scope === "system" && template.versionId
						? await applyCloudMixGoalTemplate(
								template.versionId,
								keepExistingGoals,
								requestContext,
							)
						: await applyCloudUserMixGoalTemplate(
								template.id,
								keepExistingGoals,
								requestContext,
							);
		} catch {
			savedGoals = null;
		} finally {
			state.busy = false;
		}
		if (!isCurrent()) return false;
		if (!savedGoals) {
			state.error =
				"That goal preset could not be applied. Check your connection and try again.";
			return false;
		}

		state.goals = savedGoals;
		includeConfiguredGoalsInTrackedNutrients();
		state.goalBasis = template.goalBasis;
		state.sourceTemplateVersionId =
			template.scope === "system" ? template.versionId : null;
		state.sourceUserTemplateId = template.scope === "user" ? template.id : null;
		state.templateCustomized = keepExistingGoals;
		state.selectedTemplateId = template.selectionId;
		markGoalConfigurationChanged();
		return true;
	};

	const resetToDefaults = async () => {
		if (defaultTemplate) return applyTemplate(defaultTemplate, false);
		const saved = await saveGoals(
			{ ...defaultGoals },
			{
				nextSourceTemplateVersionId: null,
				nextSourceUserTemplateId: null,
				nextTemplateCustomized: true,
			},
		);
		if (!saved) return false;
		state.selectedTemplateId = "";
		markGoalConfigurationChanged();
		return true;
	};

	const addNutrient = (nutrientId: string | number, targetAmount?: number) => {
		const nutrient = nutrientCatalog.find(
			(item) => String(item.id) === String(nutrientId),
		);
		if (!nutrient || state.goals[Number(nutrient.id)]) {
			return false;
		}

		let goal = getDefaultNutrientGoal(nutrient);
		if (!goal) {
			if (
				targetAmount === undefined ||
				!Number.isFinite(targetAmount) ||
				targetAmount < 0
			) {
				return false;
			}
			goal = createExactMixGoal({
				nutrientId: Number(nutrient.id),
				targetAmount,
				toleranceRatio: getMixRuntimeConfiguration().pointGoalTolerance,
				sortOrder: Object.keys(state.goals).length + 1,
			});
		}

		const nextGoals = {
			...state.goals,
			[nutrient.id]: {
				...goal,
				sortOrder: Object.keys(state.goals).length + 1,
			},
		};
		state.goals = nextGoals;
		includeConfiguredGoalsInTrackedNutrients();
		state.templateCustomized = true;
		markGoalConfigurationChanged();
		void saveGoals(nextGoals);
		return true;
	};

	const removeNutrient = (nutrientId: string | number) => {
		const numericNutrientId = Number(nutrientId);
		const nextGoals = { ...state.goals };
		delete nextGoals[numericNutrientId];
		state.goals = Object.fromEntries(
			Object.values(nextGoals)
				.sort((left, right) => left.sortOrder - right.sortOrder)
				.map((goal, index) => [
					goal.nutrientId,
					{ ...goal, sortOrder: index + 1 },
				]),
		);
		state.templateCustomized = true;
		markGoalConfigurationChanged();
		void saveGoals(state.goals);
	};

	/** Explicit removal of a tracked nutrient also removes its optional target. */
	const removeTrackedNutrient = (nutrientId: string | number) => {
		const numericNutrientId = Number(nutrientId);
		if (state.goals[numericNutrientId]) removeNutrient(nutrientId);
		replaceTrackedNutrients(
			state.selectedNutrientIds.filter(
				(id) => Number(id) !== numericNutrientId,
			),
			state.nutrientOptions.filter(
				(option) => Number(option.id) !== numericNutrientId,
			),
		);
	};

	/** Tracks a catalog nutrient without a goal; returns false when unknown or tracked. */
	const addTrackedNutrient = (nutrientId: string | number) => {
		const nutrient = getNutrientMeta(nutrientId, [nutrientCatalog]);
		if (
			!nutrient ||
			state.selectedNutrientIds.some((id) => Number(id) === Number(nutrientId))
		)
			return false;
		replaceTrackedNutrients(
			[...state.selectedNutrientIds, nutrientId],
			[
				...state.nutrientOptions,
				{ id: nutrientId, label: nutrient.label ?? String(nutrientId) },
			],
		);
		return true;
	};

	const previewGoal = (id: string | number, value: string) => {
		const nutrientId = Number(id);
		const existingGoal = state.goals[nutrientId];
		const parsedValue = Number(value);
		if (!existingGoal || value.trim() === "" || !Number.isFinite(parsedValue)) {
			return;
		}
		saveRequestId += 1;
		state.goals = {
			...state.goals,
			[nutrientId]: withMixGoalTargetAmount(existingGoal, parsedValue),
		};
		state.templateCustomized = true;
		markGoalConfigurationChanged();
	};

	const updateGoal = (id: string | number, value: string) => {
		previewGoal(id, value);
		const nextGoals = { ...state.goals };
		state.goals = nextGoals;
		markGoalConfigurationChanged();
		void saveGoals(nextGoals);
	};

	const previewUpperGoal = (id: string | number, value: string) => {
		const nutrientId = Number(id);
		const goal = state.goals[nutrientId];
		if (!goal || goal.goalType !== "range") return;
		const parsedValue = Number(value);
		if (value.trim() === "" || !Number.isFinite(parsedValue)) return;
		saveRequestId += 1;
		state.goals = {
			...state.goals,
			[nutrientId]: {
				...goal,
				upperAmount: Math.max(goal.targetAmount, parsedValue),
			},
		};
		state.templateCustomized = true;
		markGoalConfigurationChanged();
	};

	const updateUpperGoal = (id: string | number, value: string) => {
		previewUpperGoal(id, value);
		const nextGoals = { ...state.goals };
		state.goals = nextGoals;
		markGoalConfigurationChanged();
		void saveGoals(nextGoals);
	};

	const updateGoalType = (id: string | number, goalType: MixGoalType) => {
		const nutrientId = Number(id);
		const goal = state.goals[nutrientId];
		if (!goal) return;
		const nextGoals = {
			...state.goals,
			[nutrientId]: {
				...goal,
				goalType,
				upperAmount:
					goalType === "range"
						? Math.max(goal.upperAmount ?? goal.targetAmount, goal.targetAmount)
						: null,
			},
		};
		state.goals = nextGoals;
		state.templateCustomized = true;
		markGoalConfigurationChanged();
		void saveGoals(nextGoals);
	};

	const saveCurrentTemplate = async (displayName: string) => {
		if (!isCurrent()) return false;
		const normalizedName = displayName.trim();
		if (state.dialogBusy) return false;
		if (!normalizedName) {
			state.dialogError = "Give this goal preset a name first.";
			return false;
		}

		state.dialogBusy = true;
		state.dialogError = "";
		let templateId: string | null = null;
		let context: CloudDataContext | null = null;
		try {
			context = await createAccountRequestContext(requestOwner);
			if (context && isCurrent())
				templateId = await saveCloudUserMixGoalTemplate({
					context,
					displayName: normalizedName,
					description: "Your saved nutrition goals.",
					goalBasis: state.goalBasis,
					goals: state.goals,
					sourceTemplateVersionId: state.sourceTemplateVersionId,
				});
		} catch {
			templateId = null;
		} finally {
			state.dialogBusy = false;
		}
		if (!isCurrent()) return false;
		if (!templateId) {
			state.dialogError =
				"That goal preset could not be saved. Check your connection and try again.";
			return false;
		}

		const template: MixGoalTemplate = {
			id: templateId,
			selectionId: `user:${templateId}`,
			scope: "user",
			versionId: null,
			version: null,
			label: normalizedName,
			description: "Your saved nutrition goals.",
			goalBasis: state.goalBasis,
			// `state.goals` is a reactive proxy, which structuredClone rejects.
			goals: $state.snapshot(state.goals),
			sourceKey: null,
			sourceReference: null,
			reviewedAt: null,
			isDefault: false,
		};
		state.userTemplates = [
			template,
			...state.userTemplates.filter((item) => item.id !== templateId),
		];
		return applyTemplate(template, false, context ?? undefined);
	};

	const deleteTemplate = async (template: MixGoalTemplate | null) => {
		if (!template || state.dialogBusy || !isCurrent()) return false;
		state.dialogBusy = true;
		state.dialogError = "";
		let deleted = false;
		try {
			const context = await createAccountRequestContext(requestOwner);
			if (context && isCurrent())
				deleted = await deleteCloudUserMixGoalTemplate(template.id, context);
		} catch {
			deleted = false;
		} finally {
			state.dialogBusy = false;
		}
		if (!isCurrent()) return false;
		if (!deleted) {
			state.dialogError =
				"That goal preset could not be deleted. Check your connection and try again.";
			return false;
		}

		state.userTemplates = state.userTemplates.filter(
			(userTemplate) => userTemplate.id !== template.id,
		);
		if (state.sourceUserTemplateId === template.id) {
			state.sourceUserTemplateId = null;
			state.templateCustomized = true;
		}
		if (state.selectedTemplateId === template.selectionId) {
			state.selectedTemplateId = "";
		}
		return true;
	};

	const applySelectedTemplate = () => {
		const template = templates.find(
			(item) => item.selectionId === state.selectedTemplateId,
		);
		return template
			? applyTemplate(template, state.keepExtraGoals)
			: Promise.resolve(false);
	};

	return {
		state,
		get templates() {
			return templates;
		},
		findUserTemplate: (templateId: string | null) =>
			state.userTemplates.find((template) => template.id === templateId) ??
			null,
		replaceTrackedNutrients,
		resetToDefaults,
		addNutrient,
		removeNutrient,
		removeTrackedNutrient,
		addTrackedNutrient,
		previewGoal,
		updateGoal,
		previewUpperGoal,
		updateUpperGoal,
		updateGoalType,
		selectTemplate: (templateId: string) => {
			state.selectedTemplateId = templateId;
		},
		setKeepExtraGoals: (keepExtraGoals: boolean) => {
			state.keepExtraGoals = keepExtraGoals;
		},
		applySelectedTemplate,
		saveCurrentTemplate,
		deleteTemplate,
		clearDialogError: () => {
			state.dialogError = "";
		},
	};
};

export type MixGoalConfigurationController = ReturnType<
	typeof createMixGoalConfigurationController
>;
