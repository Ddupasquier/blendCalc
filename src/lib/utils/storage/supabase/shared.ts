import { getSupabaseBrowserClient } from "$lib/supabase/client";
import type { Database } from "$lib/types/database.types";
import type { Json } from "$lib/types/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
	MixGoalBasis,
	MixGoalMap,
	MixGoalTemplate,
} from "$lib/utils/mix/goals/types";

export type CloudMixPreferences = {
	nutrientGoals?: MixGoalMap;
	hasGoalConfiguration?: boolean;
	goalBasis?: MixGoalBasis;
	sourceGoalTemplateVersionId?: string | null;
	sourceUserGoalTemplateId?: string | null;
	goalTemplateCustomized?: boolean;
	userGoalTemplates?: MixGoalTemplate[];
	mixState?: Record<string, unknown>;
	sectionOrder?: string[];
	sectionDisclosureState?: Record<string, boolean>;
};

export const CLOUD_CURSOR_PAGE_SIZE = 500;

export type CloudDataContext = {
	isCurrent?: () => boolean;
	supabase: SupabaseClient<Database>;
	userId: string;
};

type CursorPage<Row> = {
	data: Row[] | null;
	error: unknown;
};

/**
 * Reads every page of rows ordered by `id`. `CursorId` is `number` for tables
 * keyed by a generated whole-number ID and defaults to `string` for UUID keys.
 */
export const readAllCursorPages = async <
	Row extends { id: CursorId },
	CursorId extends string | number = string,
>(
	readPage: (cursorId: CursorId | null) => Promise<CursorPage<Row>>,
) => {
	const rows: Row[] = [];
	let cursorId: CursorId | null = null;

	while (true) {
		const { data, error } = await readPage(cursorId);
		if (error || !data) {
			throw error ?? new Error("Cloud data page could not be loaded.");
		}

		rows.push(...data);
		if (data.length < CLOUD_CURSOR_PAGE_SIZE) return rows;

		cursorId = data[data.length - 1].id;
	}
};

const getCurrentUserId = async () => {
	const supabase = getSupabaseBrowserClient();
	if (!supabase) return null;

	const { data, error } = await supabase.auth.getClaims();
	if (error) throw error;
	if (!data?.claims.sub) return null;
	return data.claims.sub;
};

export const resolveCloudDataContext = async (
	context?: CloudDataContext,
): Promise<CloudDataContext | null> => {
	if (context) return context;

	const supabase = getSupabaseBrowserClient();
	if (!supabase) return null;
	const userId = await getCurrentUserId();
	return userId ? { supabase, userId } : null;
};

export const resolveCloudClient = (
	context?: Pick<CloudDataContext, "supabase">,
) => context?.supabase ?? getSupabaseBrowserClient();

export const toJson = (value: unknown): Json => {
	return JSON.parse(JSON.stringify(value)) as Json;
};

export const toRequiredJson = (value: unknown): NonNullable<Json> => {
	const json = toJson(value);
	if (json === null) throw new Error("A required JSON value cannot be null.");
	return json;
};
