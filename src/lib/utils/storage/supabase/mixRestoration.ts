import {
	resolveCloudDataContext,
	toJson,
	type CloudDataContext,
	type CloudMixPreferences,
} from "./shared";
import {
	isMixGoalBasis,
	normalizeMixGoalMap,
	serializeMixGoals,
	type MixGoalBasis,
	type MixGoalMap,
} from "$lib/utils/mix/goals/types";

export type CloudMixRestoreState = Required<
	Omit<CloudMixPreferences, "userGoalTemplates">
> & { userId: string; stateToken: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
	Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** One database snapshot; the token is ephemeral and never stored as draft data. */
export const readCloudMixRestoreState = async (
	context?: CloudDataContext,
): Promise<CloudMixRestoreState | null> => {
	const cloud = await resolveCloudDataContext(context);
	if (!cloud || cloud.isCurrent?.() === false) return null;
	const { data, error } = await cloud.supabase.rpc("read_mix_restore_state");
	if (error || cloud.isCurrent?.() === false || !isRecord(data)) return null;
	if (
		data.userId !== cloud.userId ||
		typeof data.stateToken !== "string" ||
		!/^[a-f0-9]{64}$/u.test(data.stateToken) ||
		!isRecord(data.mixState) ||
		!Array.isArray(data.nutrientGoals) ||
		!isMixGoalBasis(data.goalBasis) ||
		typeof data.hasGoalConfiguration !== "boolean" ||
		typeof data.goalTemplateCustomized !== "boolean" ||
		!Array.isArray(data.sectionOrder) ||
		!data.sectionOrder.every((id) => typeof id === "string") ||
		!isRecord(data.sectionDisclosureState) ||
		!Object.values(data.sectionDisclosureState).every(
			(value) => typeof value === "boolean",
		) ||
		![data.sourceGoalTemplateVersionId, data.sourceUserGoalTemplateId].every(
			(value) => value === null || typeof value === "string",
		)
	)
		return null;

	return {
		userId: cloud.userId,
		stateToken: data.stateToken,
		mixState: data.mixState,
		nutrientGoals: normalizeMixGoalMap(data.nutrientGoals, 0),
		goalBasis: data.goalBasis,
		hasGoalConfiguration: data.hasGoalConfiguration,
		goalTemplateCustomized: data.goalTemplateCustomized,
		sourceGoalTemplateVersionId: data.sourceGoalTemplateVersionId as
			string | null,
		sourceUserGoalTemplateId: data.sourceUserGoalTemplateId as string | null,
		sectionOrder: data.sectionOrder as string[],
		sectionDisclosureState: data.sectionDisclosureState as Record<
			string,
			boolean
		>,
	};
};

/** Never refresh a precondition here or fall back to independent writes. */
export const restoreCloudMixState = async (
	state: {
		mixState: Record<string, unknown>;
		nutrientGoals: MixGoalMap;
		goalBasis: MixGoalBasis;
	},
	expectedStateToken: string,
	context: CloudDataContext,
): Promise<boolean> => {
	if (!expectedStateToken || context.isCurrent?.() === false) return false;
	const { data, error } = await context.supabase.rpc("restore_mix_state", {
		p_mix_state: toJson(state.mixState),
		p_goals: toJson(serializeMixGoals(state.nutrientGoals)),
		p_goal_basis: state.goalBasis,
		p_expected_state_token: expectedStateToken,
	});
	return !error && data === true && context.isCurrent?.() !== false;
};
