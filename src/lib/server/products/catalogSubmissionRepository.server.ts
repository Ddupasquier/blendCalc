import type { Database } from "$lib/types/database.types";
import { normalizeSourceManagedFoodForStorage } from "$lib/utils/food/records/foodRecords";
import type { FoodItem } from "$lib/utils/food/types";
import type { CatalogUpdateSummary } from "$lib/utils/products/catalogUpdateReview";
import type { CatalogSubmissionIntent } from "$lib/utils/products/catalog";
import { toRequiredJson } from "$lib/utils/storage/supabase/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CatalogUpdateTarget } from "./catalogUpdateReview.server";
import type { ProductEvidencePaths } from "./productEvidence.server";
import type { CatalogSubmissionValidationReport } from "./catalogSubmissionReview.server";

export const findPendingCatalogSubmission = async (
	supabase: SupabaseClient<Database>,
	input: {
		barcode: string;
		userId: string | null;
		guestActorId?: string;
		updateTarget: CatalogUpdateTarget | null;
	},
) => {
	let query = supabase
		.from("shared_product_submissions")
		.select("id")
		.eq("barcode", input.barcode)
		.eq("status", "pending")
		.order("created_at", { ascending: true })
		.limit(1);
	if (input.updateTarget) {
		query = query
			.eq("submission_kind", "product_update")
			.eq("base_revision_id", input.updateTarget.baseRevisionId);
		query = input.userId
			? query.eq("submitted_by", input.userId)
			: query.eq("guest_actor_id", input.guestActorId ?? "");
	} else query = query.eq("submission_kind", "new_product");
	const { data, error } = await query.maybeSingle();
	if (error) throw error;
	return data;
};

export const createCatalogSubmission = async (
	supabase: SupabaseClient<Database>,
	input: {
		userId: string | null;
		guestActorId?: string;
		barcode: string;
		categoryOptionId: string;
		food: FoodItem;
		updateTarget: CatalogUpdateTarget | null;
		updateSummary: CatalogUpdateSummary | null;
		labelObservedAt: string;
		hasExactSourceMatch: boolean;
		matchedSource: "usda" | "open-food-facts" | null;
		matchedReference?: string;
		report: CatalogSubmissionValidationReport;
		evidencePaths: ProductEvidencePaths;
		evidenceComplete: boolean;
		intent: CatalogSubmissionIntent;
	},
) => {
	const normalizedFood = normalizeSourceManagedFoodForStorage(input.food);
	const { data, error } = await supabase
		.from("shared_product_submissions")
		.insert({
			submitted_by: input.userId,
			...(input.guestActorId ? { guest_actor_id: input.guestActorId } : {}),
			barcode: input.barcode,
			category_option_id: input.categoryOptionId,
			product_name: normalizedFood.description,
			brand_owner: input.food.brandOwner?.trim() || null,
			food: toRequiredJson(normalizedFood),
			submission_kind: input.updateSummary ? "product_update" : "new_product",
			target_shared_product_id: input.updateTarget?.sharedProductId ?? null,
			base_revision_id: input.updateTarget?.baseRevisionId ?? null,
			change_summary: toRequiredJson(input.updateSummary ?? {}),
			submission_intent: input.intent,
			label_observed_at: input.labelObservedAt,
			consent_to_share: true,
			verification_status: input.hasExactSourceMatch
				? "exact_identity"
				: "manual_review",
			matched_source: input.matchedSource,
			matched_reference: input.matchedReference ?? null,
			validation_report: toRequiredJson(input.report),
			evidence_paths: toRequiredJson(input.evidencePaths),
			evidence_complete: input.evidenceComplete,
		})
		.select("id")
		.single();
	if (error?.code === "23505") return null;
	if (error || !data) {
		throw error ?? new Error("Product submission could not be saved.");
	}
	return data.id;
};
