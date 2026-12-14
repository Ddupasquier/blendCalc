import { isSharedRecipeCode } from "$lib/utils/recipes/sharedRecipeLinks";
import {
	type CloudDataContext,
	resolveCloudClient,
	resolveCloudDataContext,
} from "./shared";

/**
 * Owner-side public recipe links. Reads go through the owner's RLS policy; creating
 * and turning off a link go through the RPCs that derive the owner from the session.
 * Each function throws when the account or the database is unavailable.
 */
export const readSharedRecipeLinkCode = async (
	recipeId: string,
	context?: CloudDataContext,
): Promise<string | null> => {
	const cloud = await resolveCloudDataContext(context);
	if (!cloud) throw new Error("Recipe links need a signed-in account.");
	const { data, error } = await cloud.supabase
		.from("shared_recipe_links")
		.select("code")
		.eq("user_id", cloud.userId)
		.eq("recipe_id", recipeId)
		.maybeSingle();
	if (error) throw error;
	return isSharedRecipeCode(data?.code) ? data.code : null;
};

/** Returns the recipe's link code, creating one on first use; null if not owned. */
export const createSharedRecipeLink = async (
	recipeId: string,
	context?: CloudDataContext,
): Promise<string | null> => {
	const supabase = resolveCloudClient(context);
	if (!supabase) throw new Error("Recipe links need a signed-in account.");
	const { data, error } = await supabase.rpc("create_shared_recipe_link", {
		p_recipe_id: recipeId,
	});
	if (error) throw error;
	return isSharedRecipeCode(data) ? data : null;
};

/** Turns the recipe's link off. False means there was no link to turn off. */
export const deleteSharedRecipeLink = async (
	recipeId: string,
	context?: CloudDataContext,
): Promise<boolean> => {
	const supabase = resolveCloudClient(context);
	if (!supabase) throw new Error("Recipe links need a signed-in account.");
	const { data, error } = await supabase.rpc("delete_shared_recipe_link", {
		p_recipe_id: recipeId,
	});
	if (error) throw error;
	return data === true;
};
