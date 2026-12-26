import { randomUUID } from "node:crypto";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import {
	normalizePrivateImageEvidence,
	PRIVATE_PRODUCT_EVIDENCE_BUCKET,
} from "$lib/server/uploads/privateImageEvidence.server";
import {
	PRODUCT_EVIDENCE_ROLES,
	type ProductEvidenceRole,
} from "$lib/utils/products/productEvidenceRequirements";

export const PRODUCT_EVIDENCE_BUCKET = PRIVATE_PRODUCT_EVIDENCE_BUCKET;
export const PRODUCT_EVIDENCE_MAX_BYTES = 8 * 1024 * 1024;
export type ProductEvidencePaths = Partial<Record<ProductEvidenceRole, string>>;
export type ProductEvidenceFiles = Partial<Record<ProductEvidenceRole, File>>;

export const hasCompleteProductEvidence = (paths: ProductEvidencePaths) =>
	PRODUCT_EVIDENCE_ROLES.every((role) => Boolean(paths[role]));

/**
 * How a moderator may approve a shared product: "standard" (from its package photos,
 * or a submission that needs none), "matched-record" (no photos, but an exact
 * Open Food Facts barcode match that the moderator compares with that record; owner
 * decision, December 25, 2026), or null when it can only be rejected.
 */
export type ProductSubmissionApprovalPath = "standard" | "matched-record";

export const getProductSubmissionApprovalPath = (submission: {
	evidenceComplete: boolean;
	evidencePaths: ProductEvidencePaths;
	verificationStatus: string;
	matchedSource: string | null;
	sourceAutoPublishEligible?: boolean;
	requiredEvidenceRoles?: readonly ProductEvidenceRole[];
}): ProductSubmissionApprovalPath | null => {
	if (!submission.evidenceComplete) return null;
	const needsPackagePhotos =
		submission.sourceAutoPublishEligible === false &&
		submission.requiredEvidenceRoles === undefined;
	if (
		!needsPackagePhotos ||
		hasCompleteProductEvidence(submission.evidencePaths)
	)
		return "standard";
	return submission.verificationStatus === "exact_identity" &&
		submission.matchedSource === "open-food-facts"
		? "matched-record"
		: null;
};

const validateEvidenceFile = async (file: File, role: ProductEvidenceRole) => {
	if (!file.size) throw new Error(`Add the ${role} photo.`);
	return normalizePrivateImageEvidence(file, PRODUCT_EVIDENCE_MAX_BYTES);
};

export const uploadProductEvidence = async (
	userId: string | null,
	files: ProductEvidenceFiles,
	guestActorId?: string,
): Promise<ProductEvidencePaths> => {
	if ((!userId && !guestActorId) || (userId && guestActorId)) {
		throw new Error("Evidence must have exactly one contribution actor.");
	}
	const actorPrefix = userId ?? `guest/${guestActorId}`;
	const entries = PRODUCT_EVIDENCE_ROLES.flatMap((role) => {
		const file = files[role];
		return file ? [[role, file] as const] : [];
	});
	if (entries.length === 0) return {};

	const admin = getSupabaseAdminClient();
	const uploadId = randomUUID();
	const paths: ProductEvidencePaths = {};

	const validatedEntries: Array<{
		role: ProductEvidenceRole;
		image: Awaited<ReturnType<typeof validateEvidenceFile>>;
	}> = [];
	for (const [role, file] of entries) {
		validatedEntries.push({
			role,
			image: await validateEvidenceFile(file, role),
		});
	}
	const uploadResults = await Promise.all(
		validatedEntries.map(async ({ role, image }) => {
			const path = `${actorPrefix}/${uploadId}/${role}.${image.extension}`;
			try {
				const { error } = await admin.storage
					.from(PRODUCT_EVIDENCE_BUCKET)
					.upload(path, image.bytes, {
						contentType: image.contentType,
						upsert: false,
					});
				return { role, path, error };
			} catch (error) {
				return { role, path, error };
			}
		}),
	);

	for (const result of uploadResults) {
		if (!result.error) paths[result.role] = result.path;
	}
	const failedUpload = uploadResults.find((result) => result.error);
	if (failedUpload) {
		await deleteProductEvidence(paths);
		throw failedUpload.error;
	}
	return paths;
};

export const deleteProductEvidence = async (paths: ProductEvidencePaths) => {
	const values = Object.values(paths).filter((path): path is string =>
		Boolean(path),
	);
	if (values.length === 0) return;
	await getSupabaseAdminClient()
		.storage.from(PRODUCT_EVIDENCE_BUCKET)
		.remove(values);
};

export const createProductEvidenceSignedUrlBatches = async (
	pathGroups: ProductEvidencePaths[],
): Promise<Array<Partial<Record<ProductEvidenceRole, string | null>>>> => {
	const uniquePaths = [
		...new Set(
			pathGroups.flatMap((paths) =>
				Object.values(paths).filter((path): path is string => Boolean(path)),
			),
		),
	];
	if (uniquePaths.length === 0) {
		return pathGroups.map(
			() => ({}) as Partial<Record<ProductEvidenceRole, string | null>>,
		);
	}

	const { data, error } = await getSupabaseAdminClient()
		.storage.from(PRODUCT_EVIDENCE_BUCKET)
		.createSignedUrls(uniquePaths, 10 * 60);
	if (error) throw error;
	const signedUrlByPath = new Map(
		(data ?? []).map((item) => [item.path, item.signedUrl ?? null]),
	);

	return pathGroups.map(
		(paths) =>
			Object.fromEntries(
				Object.entries(paths).flatMap(([role, path]) =>
					path ? [[role, signedUrlByPath.get(path) ?? null]] : [],
				),
			) as Partial<Record<ProductEvidenceRole, string | null>>,
	);
};
