import { readFoodCategoryPickerData } from "$lib/server/products/categoryPicker.server";
import { getProductResolutionPolicyIfAvailable } from "$lib/server/products/productResolutionPolicy.server";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const MAX_QUERY_LENGTH = 120;
const MAX_SOURCE_CATEGORIES = 20;

const readSearchValue = (url: URL, key: string) =>
	(url.searchParams.get(key) ?? "").trim().slice(0, MAX_QUERY_LENGTH);

export const GET: RequestHandler = async ({ locals, url }) => {
	const user = await locals.getVerifiedUser();

	const sourceCategories = url.searchParams
		.getAll("sourceCategory")
		.map((category) => category.trim().slice(0, MAX_QUERY_LENGTH))
		.filter(Boolean)
		.slice(0, MAX_SOURCE_CATEGORIES);
	const data = await readFoodCategoryPickerData(
		user ? locals.supabase : getSupabaseAdminClient(),
		{
			productName: readSearchValue(url, "productName"),
			query: readSearchValue(url, "query"),
			sourceCategories,
		},
		await getProductResolutionPolicyIfAvailable(),
	);

	return json(data, {
		headers: {
			"cache-control": "private, max-age=60",
		},
	});
};
