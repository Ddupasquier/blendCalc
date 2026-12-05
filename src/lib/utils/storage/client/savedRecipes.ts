import { getMixRuntimeConfiguration } from "$lib/utils/food/reference/appReferenceCatalog";
import type { ServingMeasureUnit } from "$lib/utils/serving/servingMeasureCatalog";
import { normalizeFoodForStorage } from "$lib/utils/food/records/foodRecords";
import {
	deleteCloudSavedRecipe,
	readCloudSavedRecipeById,
	readCloudMixRestoreState,
	saveCloudSavedRecipeWithResult,
	restoreCloudMixState,
} from "$lib/utils/storage/supabase";
import { NUTRIENT_IDS, type FoodItem } from "$lib/utils/food/types";
import { getScopedStorageKey } from "$lib/utils/storage/client/storageScope";
import {
	captureAccountRequestOwner,
	createAccountRequestContext,
	type AccountRequestOwner,
} from "./accountRequestContext";
import {
	readGuestMixDraft,
	clearGuestMixDraft,
	writeGuestMixDraft,
} from "$lib/utils/mix/state/guestMixDraft";
import {
	getDefaultMixState,
	MIX_STATE_STORAGE_VERSION,
	normalizeMixStateSnapshot,
	writeStoredMixState,
	type MixStateSnapshot,
} from "$lib/utils/mix/state/mixState";
import { getDefaultServingAmount } from "$lib/utils/mix/ui/mixUi";
import {
	hasLegacySodiumOption,
	LEGACY_SODIUM_NUTRIENT_ID,
	migrateLegacyNutrientIds,
	migrateLegacyNutrientOptions,
} from "$lib/utils/mix/nutrients/nutrientMappings";
import {
	isMixGoalBasis,
	normalizeMixGoalMap,
	type MixGoalBasis,
	type MixGoalMap,
} from "$lib/utils/mix/goals/types";

export const SAVED_RECIPES_CHANGED_EVENT = "blendcalc-saved-recipes-changed";
export const LOADED_SAVED_RECIPE_STORAGE_KEY = "blendcalc-loaded-saved-recipe";

export type SavedRecipeNutrientOption = {
	id: string | number;
	label: string;
};

export type SavedRecipe = {
	isFavorite?: boolean;
	id: string;
	name: string;
	createdAt: number;
	foods: FoodItem[];
	selected: (string | number)[];
	options: SavedRecipeNutrientOption[];
	nutrientGoals: MixGoalMap;
	goalBasis: MixGoalBasis;
	servingGrams: Record<number, number>;
	servingQuantities: Record<number, number>;
	servingUnits: Record<number, ServingMeasureUnit>;
	servingCount?: number;
};

export type SavedRecipeInput = Omit<SavedRecipe, "id" | "createdAt">;

export type SavedRecipeMutationResult =
	| { ok: true; recipe: SavedRecipe }
	| { ok: false; reason: "duplicate" | "missing" | "unavailable" };

export type SavedRecipeMutationOptions = {
	expectedStateToken?: string;
	notify?: boolean;
	isCurrent?: () => boolean;
	owner?: AccountRequestOwner;
};

const captureSavedRecipeOwner = (options: SavedRecipeMutationOptions) => {
	const captured =
		options.owner ?? captureAccountRequestOwner(undefined, options.isCurrent);
	return {
		...captured,
		isCurrent: () => captured.isCurrent() && (options.isCurrent?.() ?? true),
	};
};

export type LoadedSavedRecipe = {
	id: string;
	name: string;
	isDirty: boolean;
};

const dispatchSavedRecipesChanged = () => {
	if (typeof window === "undefined") return;
	window.dispatchEvent(new CustomEvent(SAVED_RECIPES_CHANGED_EVENT));
};

export const normalizeSavedRecipe = (value: SavedRecipe): SavedRecipe => {
	const rawOptions = Array.isArray(value.options) ? value.options : [];
	const shouldMigrateLegacySodium = hasLegacySodiumOption(rawOptions);
	const normalizedGoals = normalizeMixGoalMap(
		value.nutrientGoals,
		getMixRuntimeConfiguration().pointGoalTolerance,
	);
	if (
		shouldMigrateLegacySodium &&
		normalizedGoals[LEGACY_SODIUM_NUTRIENT_ID] &&
		!normalizedGoals[NUTRIENT_IDS.SODIUM]
	) {
		normalizedGoals[NUTRIENT_IDS.SODIUM] = {
			...normalizedGoals[LEGACY_SODIUM_NUTRIENT_ID],
			nutrientId: NUTRIENT_IDS.SODIUM,
		};
		delete normalizedGoals[LEGACY_SODIUM_NUTRIENT_ID];
	}
	const normalizedSelected = migrateLegacyNutrientIds(
		Array.isArray(value.selected) ? value.selected : [],
		shouldMigrateLegacySodium,
	);

	return {
		...value,
		foods: (value.foods ?? []).map(normalizeFoodForStorage),
		selected: normalizedSelected,
		options: migrateLegacyNutrientOptions(rawOptions),
		nutrientGoals: normalizedGoals,
		goalBasis: isMixGoalBasis(value.goalBasis) ? value.goalBasis : "per_mix",
		servingGrams: value.servingGrams ?? {},
		servingQuantities: value.servingQuantities ?? {},
		servingUnits: value.servingUnits ?? {},
		servingCount:
			Number.isInteger(value.servingCount) &&
			Number(value.servingCount) >= 1 &&
			Number(value.servingCount) <= 1000
				? Number(value.servingCount)
				: 1,
	};
};

export const readLoadedSavedRecipe = (): LoadedSavedRecipe | null => {
	try {
		const raw = sessionStorage.getItem(
			getScopedStorageKey(LOADED_SAVED_RECIPE_STORAGE_KEY),
		);
		if (!raw) return null;

		const value = JSON.parse(raw) as Partial<LoadedSavedRecipe>;
		if (typeof value.id !== "string" || typeof value.name !== "string") {
			return null;
		}

		return {
			id: value.id,
			name: value.name,
			isDirty: value.isDirty === true,
		};
	} catch {
		return null;
	}
};

export const writeLoadedSavedRecipe = (recipe: LoadedSavedRecipe) => {
	try {
		sessionStorage.setItem(
			getScopedStorageKey(LOADED_SAVED_RECIPE_STORAGE_KEY),
			JSON.stringify(recipe),
		);
	} catch {
		// Optional browser context must not turn a confirmed cloud save into failure.
	}
};

export const clearLoadedSavedRecipe = () => {
	try {
		sessionStorage.removeItem(
			getScopedStorageKey(LOADED_SAVED_RECIPE_STORAGE_KEY),
		);
	} catch {
		// The in-memory loaded recipe and server data remain authoritative.
	}
};

const createSavedRecipe = (input: SavedRecipeInput): SavedRecipe => {
	return {
		...input,
		id: crypto.randomUUID(),
		name: input.name.trim() || "Untitled recipe",
		createdAt: Date.now(),
		foods: input.foods.map(normalizeFoodForStorage),
	};
};

const createUpdatedSavedRecipe = (
	existingRecipe: SavedRecipe,
	input: SavedRecipeInput,
): SavedRecipe => {
	return normalizeSavedRecipe({
		...input,
		id: existingRecipe.id,
		name: input.name.trim() || existingRecipe.name,
		createdAt: existingRecipe.createdAt,
		foods: input.foods.map(normalizeFoodForStorage),
	});
};

export const saveNewSavedRecipe = async (
	input: SavedRecipeInput,
	options: SavedRecipeMutationOptions = {},
): Promise<SavedRecipeMutationResult> => {
	const owner = captureSavedRecipeOwner(options);
	const isCurrent = owner.isCurrent;
	const context = await createAccountRequestContext(owner);
	if (!context || !isCurrent()) return { ok: false, reason: "unavailable" };
	const recipe = createSavedRecipe(input);
	const cloudResult = await saveCloudSavedRecipeWithResult(recipe, context);
	if (!isCurrent()) return { ok: false, reason: "unavailable" };
	if (cloudResult === "duplicate") return { ok: false, reason: "duplicate" };
	if (cloudResult !== "saved") return { ok: false, reason: "unavailable" };

	dispatchSavedRecipesChanged();
	return { ok: true, recipe };
};

export const saveExistingSavedRecipe = async (
	id: string,
	input: SavedRecipeInput,
	options: SavedRecipeMutationOptions = {},
): Promise<SavedRecipeMutationResult> => {
	const owner = captureSavedRecipeOwner(options);
	const isCurrent = owner.isCurrent;
	const context = await createAccountRequestContext(owner);
	if (!context || !isCurrent()) return { ok: false, reason: "unavailable" };
	const cloudRecipe = await readCloudSavedRecipeById(id, context);
	if (!isCurrent()) return { ok: false, reason: "unavailable" };
	const existingRecipe = cloudRecipe ? normalizeSavedRecipe(cloudRecipe) : null;
	if (!existingRecipe) return { ok: false, reason: "missing" };

	const updatedRecipe = createUpdatedSavedRecipe(existingRecipe, input);
	const cloudResult = await saveCloudSavedRecipeWithResult(
		updatedRecipe,
		context,
	);
	if (!isCurrent()) return { ok: false, reason: "unavailable" };
	if (cloudResult === "duplicate") return { ok: false, reason: "duplicate" };
	if (cloudResult !== "saved") return { ok: false, reason: "unavailable" };

	dispatchSavedRecipesChanged();
	return { ok: true, recipe: updatedRecipe };
};

export const deleteSavedRecipe = async (
	id: string,
	options: SavedRecipeMutationOptions = {},
) => {
	const { notify = true } = options;
	const owner = captureSavedRecipeOwner(options);
	const context = await createAccountRequestContext(owner);
	if (!context || !owner.isCurrent()) return false;
	const initiatingScope = getScopedStorageKey(LOADED_SAVED_RECIPE_STORAGE_KEY);
	const deleted = await deleteCloudSavedRecipe(id, context);
	if (
		!deleted ||
		!owner.isCurrent() ||
		getScopedStorageKey(LOADED_SAVED_RECIPE_STORAGE_KEY) !== initiatingScope
	)
		return false;

	if (notify) dispatchSavedRecipesChanged();
	if (readLoadedSavedRecipe()?.id === id) clearLoadedSavedRecipe();
	return true;
};

const getSavedRecipeMixState = (
	normalizedRecipe: SavedRecipe,
): MixStateSnapshot => {
	const servingAmounts = normalizedRecipe.foods.map((food) => {
		const defaultServing = getDefaultServingAmount(food);
		return {
			foodId: food.fdcId,
			quantity:
				normalizedRecipe.servingQuantities[food.fdcId] ??
				normalizedRecipe.servingGrams[food.fdcId] ??
				defaultServing.quantity,
			unit:
				normalizedRecipe.servingUnits[food.fdcId] ??
				(normalizedRecipe.servingGrams[food.fdcId] !== undefined
					? "g"
					: defaultServing.unit),
		};
	});
	return {
		foods: normalizedRecipe.foods,
		servingCount: normalizedRecipe.servingCount ?? 1,
		selected: normalizedRecipe.selected,
		options: normalizedRecipe.options,
		selectedFoodIds: normalizedRecipe.foods.map((food) => food.fdcId),
		servingGrams: normalizedRecipe.servingGrams,
		servingQuantities: Object.fromEntries(
			servingAmounts.map(({ foodId, quantity }) => [foodId, quantity]),
		),
		servingUnits: Object.fromEntries(
			servingAmounts.map(({ foodId, unit }) => [foodId, unit]),
		),
	};
};

const getWorkingMixKey = (mixState: MixStateSnapshot) => ({
	foods: mixState.selectedFoodIds.map((id) => [
		id,
		mixState.servingQuantities[id],
		mixState.servingUnits[id],
	]),
	servingCount: mixState.servingCount ?? 1,
	selected: mixState.selected.map(String),
});

const getWorkingGoalKey = (goals: MixGoalMap, basis: MixGoalBasis) => ({
	basis,
	goals: Object.values(goals)
		.sort((first, second) => first.nutrientId - second.nutrientId)
		.map((goal) => [
			goal.nutrientId,
			goal.goalType,
			goal.targetAmount,
			goal.upperAmount,
			goal.toleranceRatio,
			goal.importanceWeight,
			goal.sortOrder,
		]),
});

export type SavedRecipeLoadGuard =
	| { status: "ready"; stateToken: string }
	| { status: "confirmation-required"; draftKey: string; stateToken: string }
	| { status: "unavailable" };

export const readSavedRecipeLoadGuard = async (
	options: SavedRecipeMutationOptions = {},
): Promise<SavedRecipeLoadGuard> => {
	const owner = captureSavedRecipeOwner(options);
	try {
		const context = await createAccountRequestContext(owner);
		if (!context || !owner.isCurrent()) return { status: "unavailable" };
		const current = await readCloudMixRestoreState(context);
		if (!current || !owner.isCurrent()) return { status: "unavailable" };
		const rawState = current.mixState ?? {};
		if (Object.keys(rawState).length === 0)
			return { status: "ready", stateToken: current.stateToken };
		if (
			rawState.version !== MIX_STATE_STORAGE_VERSION ||
			!Array.isArray(rawState.selectedFoodIds) ||
			!rawState.selectedFoodIds.every((id) => Number.isFinite(id))
		)
			return { status: "unavailable" };
		if (rawState.selectedFoodIds.length === 0)
			return { status: "ready", stateToken: current.stateToken };
		const mixState = normalizeMixStateSnapshot(
			rawState,
			getDefaultMixState(),
			[],
		);
		const draftKey = JSON.stringify({
			mix: getWorkingMixKey(mixState),
			goals: getWorkingGoalKey(
				current.nutrientGoals ?? {},
				current.goalBasis ?? "per_mix",
			),
		});
		const confirmation: SavedRecipeLoadGuard = {
			status: "confirmation-required",
			draftKey,
			stateToken: current.stateToken,
		};
		const loaded = readLoadedSavedRecipe();
		if (!loaded || loaded.isDirty) return confirmation;
		const saved = await readCloudSavedRecipeById(loaded.id, context);
		if (!owner.isCurrent()) return { status: "unavailable" };
		if (!saved) return { status: "unavailable" };
		const normalized = normalizeSavedRecipe(saved);
		const savedState = normalizeMixStateSnapshot(
			{
				version: MIX_STATE_STORAGE_VERSION,
				...getSavedRecipeMixState(normalized),
			},
			getDefaultMixState(),
			normalized.foods,
		);
		const savedKey = JSON.stringify({
			mix: getWorkingMixKey(savedState),
			goals: getWorkingGoalKey(normalized.nutrientGoals, normalized.goalBasis),
		});
		return draftKey === savedKey
			? { status: "ready", stateToken: current.stateToken }
			: confirmation;
	} catch {
		return { status: "unavailable" };
	}
};

export const restoreSavedRecipeToMix = async (
	recipe: SavedRecipe,
	options: SavedRecipeMutationOptions = {},
) => {
	if (!options.expectedStateToken) return false;
	const owner = captureSavedRecipeOwner(options);
	const initiatingScope = getScopedStorageKey(LOADED_SAVED_RECIPE_STORAGE_KEY);
	const isSameScope = () =>
		owner.isCurrent() &&
		getScopedStorageKey(LOADED_SAVED_RECIPE_STORAGE_KEY) === initiatingScope;
	const normalizedRecipe = normalizeSavedRecipe(recipe);
	const anonymousHandoff = readGuestMixDraft();
	const context = await createAccountRequestContext(owner);
	if (!context || !isSameScope()) return false;
	const userId = context.userId;
	const mixState = getSavedRecipeMixState(normalizedRecipe);

	const restored = await restoreCloudMixState(
		{
			mixState: { version: MIX_STATE_STORAGE_VERSION, ...mixState },
			nutrientGoals: normalizedRecipe.nutrientGoals,
			goalBasis: normalizedRecipe.goalBasis,
		},
		options.expectedStateToken,
		context,
	);
	if (!restored || !isSameScope()) return false;
	writeStoredMixState(mixState);
	writeLoadedSavedRecipe({
		id: normalizedRecipe.id,
		name: normalizedRecipe.name,
		isDirty: false,
	});
	// Loading a saved recipe is an explicit choice of working Mix. An older
	// sign-in handoff must not replace it on the following navigation.
	clearGuestMixDraft(undefined, userId);
	if (
		anonymousHandoff?.pendingSave &&
		readGuestMixDraft()?.expiresAt === anonymousHandoff.expiresAt
	)
		writeGuestMixDraft({ ...anonymousHandoff, pendingSave: false });
	return true;
};
