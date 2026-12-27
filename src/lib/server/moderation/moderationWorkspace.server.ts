import { createHash } from "node:crypto";
import { fail, type RequestEvent } from "@sveltejs/kit";
import type { User } from "@supabase/supabase-js";
import {
	getModerationEmailConfigurationError,
	sendAccountBlockedEmail,
	type ModerationReason,
} from "$lib/server/email/moderationEmail.server";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import {
	canModerateTargetRole,
	type AppPermission,
	type AppRole,
} from "$lib/utils/moderation/moderation";
import { PROFILE_AVATAR_BUCKET } from "$lib/utils/profile/profile";
import { getDefaultDisplayName } from "$lib/utils/profile/profileValidation";
import {
	approveCommunityProductSubmission,
	listPendingProductSubmissions,
	ProductApprovalRefusedError,
	rejectProductSubmission,
} from "$lib/server/products/catalog.server";
import {
	getProductSubmissionApprovalPath,
	type ProductEvidencePaths,
} from "$lib/server/products/productEvidence.server";
import {
	describeProductSubmissionApproval,
	getCatalogSourceName,
	loadMatchedRecordReviews,
} from "$lib/server/moderation/productSubmissionApproval.server";
import type { ProductEvidenceRole } from "$lib/utils/products/productEvidenceRequirements";
import type { FoodItem } from "$lib/utils/food/types";
import { mapWithConcurrency } from "$lib/server/concurrency/mapWithConcurrency";
import {
	constrainCardImagePlacement,
	getStoredImagePlacement,
	isImageFitMode,
	isImagePlacementMethod,
	isImageRotationDegrees,
} from "$lib/utils/food/images/imagePlacement";
import type {
	ImageFitMode,
	ImagePlacementValue,
} from "$lib/utils/food/images/types";
import {
	formatCatalogChangeValue,
	getCatalogChangeLabel,
	readCatalogUpdateSummary,
} from "$lib/utils/products/catalogUpdateReview";
import {
	requireAppValue,
	throwAppError,
} from "$lib/server/errors/appError.server";
import { reviewFoodCompatibilityFeedback } from "$lib/server/food-safety/foodCompatibilityFeedback.server";
import { readFoodWarningQueuePage } from "$lib/server/moderation/foodWarningQueues.server";
import {
	emptyFoodWarningQueuePage,
	type FoodWarningQueueRows,
} from "$lib/utils/moderation/foodWarningQueuePagination";
import { readLimitedFormData } from "$lib/server/security/requestBody.server";
import {
	requireModeratorAccess,
	requireModeratorPermission,
} from "$lib/server/moderation/moderationAccess.server";
import { readAppRolePermissions } from "$lib/server/moderation/appRolePermissions.server";
import { hasAppPermission } from "$lib/utils/moderation/profilePrivilegedTools";
import {
	listPendingProfileImageReports,
	reviewProfileImageReport,
} from "$lib/server/moderation/profileImageReports.server";
import { runPrivilegedQueueAdmission } from "$lib/server/moderation/privilegedQueueAdmission.server";
import { getNutrientDefinitionCatalog } from "$lib/server/nutrition/nutrientDefinitionCatalog.server";

const PERMANENT_BAN_DURATION = "876000h";
const MODERATION_FORM_MAX_BYTES = 512 * 1024;
const MODERATION_PAGE_SIZE = 100;
const MODERATION_MAX_PAGES = 100;
const MODERATION_DATABASE_BATCH_CONCURRENCY = 4;
const ALLOWED_REASONS = new Set<ModerationReason>([
	"profile_image_policy_violation",
	"harassment_or_abuse",
	"fraud_or_spam",
	"terms_violation",
]);
const isPresent = <Value>(value: Value | null): value is Value =>
	value !== null;

type ModerationLoadEvent = Pick<RequestEvent, "locals" | "url">;
type ModerationAction = (
	event: Pick<RequestEvent, "locals" | "request">,
) => Promise<unknown>;
type ModerationWorkspaceDataScope =
	| "product-submissions"
	| "food-warning-reports"
	| "profile-images"
	| "account-access";

const MODERATION_SCOPE_PERMISSIONS = {
	"account-access": "moderation.accounts.manage",
	"food-warning-reports": "moderation.warnings.review",
	"product-submissions": "moderation.catalog.review",
	"profile-images": "moderation.accounts.manage",
} as const satisfies Record<ModerationWorkspaceDataScope, AppPermission>;

const getReason = (formData: FormData) => {
	const reason = String(formData.get("reason") ?? "") as ModerationReason;
	return ALLOWED_REASONS.has(reason) ? reason : null;
};

const hashEmail = (email: string) => {
	return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
};

const listAuthUsers = async () => {
	const admin = getSupabaseAdminClient();
	const users: User[] = [];

	for (let page = 1; page <= MODERATION_MAX_PAGES; page += 1) {
		const { data, error: listError } = await admin.auth.admin.listUsers({
			page,
			perPage: MODERATION_PAGE_SIZE,
		});

		if (listError) throwAppError(502, "MODERATION_DATA_UNAVAILABLE");

		users.push(...data.users);
		if (data.users.length < MODERATION_PAGE_SIZE) break;
	}

	return { admin, users };
};

const matchesSearch = (
	user: {
		id: string;
		displayName: string;
		email: string;
		role: AppRole | null;
		status: string;
		avatarModerationStatus: string;
	},
	query: string,
) => {
	if (!query) return true;

	const searchableValues = [
		user.displayName,
		user.email,
		user.id,
		user.role ?? "user",
		user.status,
		user.avatarModerationStatus,
	];

	return searchableValues.some((value) =>
		value.toLocaleLowerCase().includes(query),
	);
};

const getTargetContext = async (
	actorUserId: string,
	actorRole: AppRole,
	targetUserId: string,
) => {
	if (!targetUserId || targetUserId === actorUserId) {
		throwAppError(400, "MODERATION_SELF_ACTION_FORBIDDEN");
	}

	const admin = getSupabaseAdminClient();
	const [
		{ data: targetAuth, error: targetAuthError },
		{ data: roleRecord },
		{ data: profile },
	] = await Promise.all([
		admin.auth.admin.getUserById(targetUserId),
		admin
			.from("app_role_assignments")
			.select("role")
			.eq("user_id", targetUserId)
			.maybeSingle(),
		admin
			.from("profiles")
			.select("display_name")
			.eq("user_id", targetUserId)
			.maybeSingle(),
	]);

	if (targetAuthError) {
		throwAppError(404, "MODERATION_TARGET_NOT_FOUND");
	}
	const targetUser = requireAppValue(
		targetAuth.user,
		404,
		"MODERATION_TARGET_NOT_FOUND",
	);

	const targetRole = (roleRecord?.role as AppRole | undefined) ?? null;
	if (!canModerateTargetRole(actorRole, targetRole)) {
		throwAppError(403, "MODERATION_TARGET_FORBIDDEN");
	}

	return {
		admin,
		targetUser,
		displayName: profile?.display_name ?? getDefaultDisplayName(targetUser.id),
	};
};

export const loadModerationWorkspaceData = async (
	{ locals, url }: ModerationLoadEvent,
	returnPath: string,
	scope: ModerationWorkspaceDataScope,
) => {
	const { user: viewer, role } = await requireModeratorAccess(
		locals,
		returnPath,
	);
	const permissions = await readAppRolePermissions(role);
	if (!hasAppPermission(permissions, MODERATION_SCOPE_PERMISSIONS[scope])) {
		throwAppError(403, "ACCESS_DENIED");
	}
	const query = url.searchParams.get("q")?.trim().toLocaleLowerCase() ?? "";
	const includesAccounts =
		scope === "account-access" &&
		hasAppPermission(permissions, "moderation.accounts.manage");
	const includesProductSubmissions =
		scope === "product-submissions" &&
		hasAppPermission(permissions, "moderation.catalog.review");
	const includesFoodWarningReports =
		scope === "food-warning-reports" &&
		hasAppPermission(permissions, "moderation.warnings.review");
	const includesProfileImageReports =
		scope === "profile-images" &&
		hasAppPermission(permissions, "moderation.accounts.manage");
	if (includesProductSubmissions) {
		await runPrivilegedQueueAdmission(locals.supabase, ["product_submissions"]);
	}
	const [
		{ admin, users: authUsers },
		pendingProductSubmissions,
		pendingCompatibilityFeedback,
		productCorrectionPage,
		policyReviewPage,
		pendingProfileImageReports,
	] = await Promise.all([
		includesAccounts
			? listAuthUsers()
			: Promise.resolve({ admin: getSupabaseAdminClient(), users: [] }),
		includesProductSubmissions
			? listPendingProductSubmissions()
			: Promise.resolve([]),
		includesFoodWarningReports
			? readFoodWarningQueuePage(
					{ supabase: getSupabaseAdminClient() },
					"reports",
				)
			: Promise.resolve(
					emptyFoodWarningQueuePage<FoodWarningQueueRows["reports"]>(),
				),
		includesFoodWarningReports
			? readFoodWarningQueuePage(
					{ supabase: getSupabaseAdminClient() },
					"productCorrections",
				)
			: Promise.resolve(
					emptyFoodWarningQueuePage<
						FoodWarningQueueRows["productCorrections"]
					>(),
				),
		includesFoodWarningReports
			? readFoodWarningQueuePage(
					{ supabase: getSupabaseAdminClient() },
					"policyReviews",
				)
			: Promise.resolve(
					emptyFoodWarningQueuePage<FoodWarningQueueRows["policyReviews"]>(),
				),
		includesProfileImageReports
			? listPendingProfileImageReports()
			: Promise.resolve([]),
	]);
	const userIds = authUsers.map((user) => user.id);
	const userIdBatches = Array.from(
		{ length: Math.ceil(userIds.length / MODERATION_PAGE_SIZE) },
		(_, index) =>
			userIds.slice(
				index * MODERATION_PAGE_SIZE,
				(index + 1) * MODERATION_PAGE_SIZE,
			),
	);
	const relatedRecordBatches = await mapWithConcurrency(
		userIdBatches,
		MODERATION_DATABASE_BATCH_CONCURRENCY,
		async (batch) => {
			const [
				profileResult,
				moderationResult,
				roleResult,
				catalogEnforcementResult,
			] = await Promise.all([
				admin
					.from("profiles")
					.select(
						"user_id, display_name, avatar_path, avatar_moderation_status",
					)
					.in("user_id", batch),
				admin
					.from("account_moderation")
					.select("user_id, status, public_reason, updated_at")
					.in("user_id", batch),
				admin
					.from("app_role_assignments")
					.select("user_id, role")
					.in("user_id", batch),
				admin
					.from("user_catalog_submission_enforcement")
					.select("user_id, moderator_rejection_count, sharing_suspended_until")
					.in("user_id", batch),
			]);

			if (
				profileResult.error ||
				moderationResult.error ||
				roleResult.error ||
				catalogEnforcementResult.error
			) {
				throwAppError(502, "MODERATION_DATA_UNAVAILABLE");
			}

			return {
				profiles: (profileResult.data ?? []).filter(isPresent),
				moderation: (moderationResult.data ?? []).filter(isPresent),
				roles: (roleResult.data ?? []).filter(isPresent),
				catalogEnforcement: (catalogEnforcementResult.data ?? []).filter(
					isPresent,
				),
			};
		},
	);
	const profiles = relatedRecordBatches.flatMap((batch) => batch.profiles);
	const moderation = relatedRecordBatches.flatMap((batch) => batch.moderation);
	const roles = relatedRecordBatches.flatMap((batch) => batch.roles);
	const catalogEnforcement = relatedRecordBatches.flatMap(
		(batch) => batch.catalogEnforcement,
	);

	const profileByUserId = new Map(
		(profiles ?? []).map((profile) => [profile.user_id, profile]),
	);
	const moderationByUserId = new Map(
		(moderation ?? []).map((record) => [record.user_id, record]),
	);
	const roleByUserId = new Map(
		(roles ?? []).map((record) => [record.user_id, record.role]),
	);
	const catalogEnforcementByUserId = new Map(
		catalogEnforcement.map((record) => [record.user_id, record]),
	);
	const avatarPaths = (profiles ?? [])
		.map((profile) => profile.avatar_path)
		.filter((path): path is string => Boolean(path));
	const signedAvatarByPath = new Map<string, string>();

	if (avatarPaths.length > 0) {
		const { data: signedAvatars } = await admin.storage
			.from(PROFILE_AVATAR_BUCKET)
			.createSignedUrls(avatarPaths, 10 * 60);
		for (const avatar of signedAvatars ?? []) {
			if (avatar.path && avatar.signedUrl) {
				signedAvatarByPath.set(avatar.path, avatar.signedUrl);
			}
		}
	}

	const users = authUsers.map((user) => {
		const profile = profileByUserId.get(user.id);
		const moderationRecord = moderationByUserId.get(user.id);
		const userRole = (roleByUserId.get(user.id) as AppRole | undefined) ?? null;
		const catalogEnforcementRecord = catalogEnforcementByUserId.get(user.id);
		const catalogSharingSuspendedUntil =
			catalogEnforcementRecord?.sharing_suspended_until &&
			new Date(catalogEnforcementRecord.sharing_suspended_until).getTime() >
				Date.now()
				? catalogEnforcementRecord.sharing_suspended_until
				: null;

		return {
			id: user.id,
			displayName: profile?.display_name ?? getDefaultDisplayName(user.id),
			email: user.email ?? "No email available",
			createdAt: user.created_at,
			role: userRole,
			status: moderationRecord?.status ?? "active",
			publicReason: moderationRecord?.public_reason ?? null,
			avatarModerationStatus: profile?.avatar_moderation_status ?? "none",
			avatarUrl: profile?.avatar_path
				? (signedAvatarByPath.get(profile.avatar_path) ?? null)
				: null,
			moderatorRejectedSubmissionCount:
				catalogEnforcementRecord?.moderator_rejection_count ?? 0,
			catalogSharingSuspendedUntil,
		};
	});

	const approvalPathBySubmissionId = new Map(
		pendingProductSubmissions.map((submission) => {
			const report = submission.validation_report as {
				sourceAutoPublishEligible?: boolean;
				requiredEvidenceRoles?: ProductEvidenceRole[];
			};
			return [
				submission.id,
				getProductSubmissionApprovalPath({
					evidenceComplete: submission.evidence_complete,
					evidencePaths: submission.evidence_paths as ProductEvidencePaths,
					verificationStatus: submission.verification_status,
					matchedSource: submission.matched_source,
					sourceAutoPublishEligible: report.sourceAutoPublishEligible,
					requiredEvidenceRoles: report.requiredEvidenceRoles,
				}),
			] as const;
		}),
	);
	const matchedRecordReviews = await loadMatchedRecordReviews(
		admin,
		pendingProductSubmissions
			.filter(
				(submission) =>
					approvalPathBySubmissionId.get(submission.id) === "matched-record",
			)
			.map((submission) => ({
				submissionId: submission.id,
				barcode: submission.barcode,
				matchedReference: submission.matched_reference,
				sharedFood: submission.food as unknown as FoodItem,
			})),
	);

	// A submitted food keeps its provider's nutrient names, such as "Sodium, Na";
	// reviewers read the label names BlendCalc's nutrient definitions hold.
	const nutrientNames = new Map(
		pendingProductSubmissions.length > 0
			? (await getNutrientDefinitionCatalog()).map(
					(definition) =>
						[definition.nutrient_id, definition.nutrient_name] as const,
				)
			: [],
	);
	const productSubmissions = pendingProductSubmissions.map((submission) => {
		const food = submission.food as unknown as FoodItem;
		const validationReport = submission.validation_report as {
			valid?: boolean;
			trustDisposition?:
				| "source-aligned"
				| "unverified"
				| "conflicts-with-trusted-evidence"
				| "trusted-evidence-check-incomplete";
			issues?: unknown;
			evidenceComplete?: boolean;
			conflictCount?: number;
			externalLookupFailed?: boolean;
			qaSeed?: boolean;
			imageCrop?: {
				cropX?: number;
				cropY?: number;
				cropZoom?: number;
				rotationDegrees?: ImagePlacementValue["rotationDegrees"];
				fitMode?: ImageFitMode;
				placementVersion?: number;
				placementMethod?: ImagePlacementValue["placementMethod"];
				suggestionVersion?: string;
				suggestionConfidence?: number;
			} | null;
		};
		const validationIssues = Array.isArray(validationReport.issues)
			? validationReport.issues.filter(
					(issue): issue is string =>
						typeof issue === "string" && Boolean(issue.trim()),
				)
			: [];
		const updateSummary = readCatalogUpdateSummary(submission.change_summary);
		const isQaFixture = validationReport.qaSeed === true;
		const matchedRecord = matchedRecordReviews.get(submission.id) ?? null;
		const matchedRecordReview =
			matchedRecord?.status === "compared"
				? {
						...matchedRecord,
						differences: matchedRecord.differences.map((difference) => ({
							...difference,
							label: getCatalogChangeLabel(difference, nutrientNames),
						})),
					}
				: matchedRecord;
		const approval = describeProductSubmissionApproval({
			approvalPath: approvalPathBySubmissionId.get(submission.id) ?? null,
			evidencePaths: submission.evidence_paths as ProductEvidencePaths,
			matchedSource: submission.matched_source,
			conflictCount: validationReport.conflictCount ?? 0,
			externalLookupFailed: validationReport.externalLookupFailed ?? false,
			isQaFixture,
			matchedRecordReview,
		});
		return {
			id: submission.id,
			barcode: submission.barcode,
			productName: submission.product_name,
			brandOwner: submission.brand_owner,
			matchedReference: submission.matched_reference,
			createdAt: submission.created_at,
			...approval,
			matchedRecordReview,
			evidence: [
				{
					key: "front",
					label: "Front of package",
					url: submission.evidenceUrls.front,
				},
				{
					key: "nutrition",
					label: "Nutrition facts",
					url: submission.evidenceUrls.nutrition,
				},
				{
					key: "barcode",
					label: "Barcode",
					url: submission.evidenceUrls.barcode,
				},
			].filter((item) => Boolean(item.url)),
			frontEvidenceUrl: submission.evidenceUrls.front ?? null,
			imageCrop: getStoredImagePlacement({
				cropX: validationReport.imageCrop?.cropX,
				cropY: validationReport.imageCrop?.cropY,
				cropZoom: validationReport.imageCrop?.cropZoom,
				rotationDegrees: validationReport.imageCrop?.rotationDegrees,
				fitMode: validationReport.imageCrop?.fitMode,
				placementVersion: validationReport.imageCrop?.placementVersion,
				placementMethod: validationReport.imageCrop?.placementMethod,
				suggestionVersion: validationReport.imageCrop?.suggestionVersion,
				suggestionConfidence: validationReport.imageCrop?.suggestionConfidence,
			}),
			externalLookupFailed: validationReport.externalLookupFailed ?? false,
			validationIssues,
			trustDisposition:
				validationReport.trustDisposition ??
				(validationReport.valid === false ? "unverified" : "source-aligned"),
			isQaFixture,
			submissionKind: submission.submission_kind,
			submissionIntent: submission.submission_intent,
			labelObservedAt: submission.label_observed_at,
			labelObservedDate: submission.label_observed_at.slice(0, 10),
			updateReview: updateSummary
				? {
						baseRevisionNumber: updateSummary.baseRevisionNumber,
						changes: updateSummary.changes.map((change) => ({
							field: change.field,
							label: getCatalogChangeLabel(change, nutrientNames),
							changeType: change.changeType,
							previousValue: formatCatalogChangeValue(change.previousValue),
							submittedValue: formatCatalogChangeValue(change.submittedValue),
						})),
						sourceChecks: updateSummary.sourceChecks.map((sourceCheck) => ({
							source: getCatalogSourceName(sourceCheck.source),
							status:
								sourceCheck.status === "error"
									? "Check failed"
									: sourceCheck.status === "not-found"
										? "No exact barcode match"
										: sourceCheck.supportsSubmittedValues
											? "Matches proposed label"
											: sourceCheck.supportsCurrentValues
												? "Matches current catalog"
												: "Exact barcode found; values differ",
							sourceReference: sourceCheck.sourceReference,
						})),
					}
				: null,
			nutrients: (food.foodNutrients ?? []).map((nutrient) => ({
				name: nutrientNames.get(nutrient.nutrientId) ?? nutrient.nutrientName,
				amount: formatCatalogChangeValue({
					value: nutrient.value,
					unit: nutrient.unitName,
				}),
			})),
		};
	});

	return {
		viewerRole: role,
		viewerUserId: viewer.id,
		query: url.searchParams.get("q")?.trim() ?? "",
		resultCount: users.filter((user) => matchesSearch(user, query)).length,
		totalCount: users.length,
		users: users.filter((user) => matchesSearch(user, query)),
		productSubmissions,
		profileImageReports: pendingProfileImageReports,
		foodWarningQueues: {
			reports: pendingCompatibilityFeedback,
			productCorrections: productCorrectionPage,
			policyReviews: policyReviewPage,
		},
	};
};

export const moderationWorkspaceActions = {
	reviewProfileImageReport: async ({ locals, request }) => {
		const { user } = await requireModeratorPermission(
			locals,
			"moderation.accounts.manage",
			"/profile/privileged-tools/profile-images",
		);
		const formData = await readLimitedFormData(
			request,
			MODERATION_FORM_MAX_BYTES,
		);
		const reportId = String(formData.get("reportId") ?? "");
		const decision = String(formData.get("decision") ?? "");
		const reviewNote = String(formData.get("reviewNote") ?? "").trim();

		if (
			!reportId ||
			(decision !== "dismissed" && decision !== "removed") ||
			!reviewNote ||
			reviewNote.length > 2000
		) {
			return fail(400, {
				profileImageReviewError:
					"Choose whether to keep or remove the image, then add a short review note.",
			});
		}

		try {
			const result = await reviewProfileImageReport({
				reportId,
				reviewedBy: user.id,
				decision,
				reviewNote,
			});

			if (result === "already-reviewed") {
				return fail(409, {
					profileImageReviewError:
						"That report was already reviewed. Refresh the page.",
				});
			}
			if (result === "reports-unavailable") {
				return fail(503, {
					profileImageReviewError:
						"Profile image reports are temporarily unavailable. Try again shortly.",
				});
			}
			if (result === "image-changed") {
				return {
					profileImageReviewSuccess:
						"The user already replaced that image, so the old report was closed.",
				};
			}

			return {
				profileImageReviewSuccess:
					decision === "removed"
						? "The reported image was removed."
						: "The report was dismissed and the image remains available.",
			};
		} catch {
			return fail(500, {
				profileImageReviewError: "We couldn’t save that profile image review.",
			});
		}
	},
	reviewCompatibilityFeedback: async ({ locals, request }) => {
		await requireModeratorPermission(
			locals,
			"moderation.warnings.review",
			"/profile/privileged-tools/food-warning-reports",
		);
		const formData = await readLimitedFormData(
			request,
			MODERATION_FORM_MAX_BYTES,
		);
		const feedbackId = String(formData.get("feedbackId") ?? "");
		const status = String(formData.get("status") ?? "");
		const requestedResolutionAction = String(
			formData.get("resolutionAction") ?? "none",
		);
		const resolutionAction =
			status === "dismissed" ? "none" : requestedResolutionAction;
		const reviewNote = String(formData.get("reviewNote") ?? "").trim();

		if (
			!feedbackId ||
			(status !== "confirmed" && status !== "dismissed") ||
			![
				"none",
				"rule_review",
				"source_correction",
				"product_correction",
				"duplicate",
			].includes(resolutionAction) ||
			!reviewNote
		) {
			return fail(400, {
				compatibilityReviewError:
					"Choose the supported outcome, record the evidence you checked, and select a correction owner when the user’s report is correct.",
			});
		}

		try {
			const reviewed = await reviewFoodCompatibilityFeedback(locals.supabase, {
				id: feedbackId,
				status,
				resolutionAction: resolutionAction as
					| "none"
					| "rule_review"
					| "source_correction"
					| "product_correction"
					| "duplicate",
				reviewNote,
			});
			return reviewed.reviewed
				? {
						compatibilityReviewSuccess:
							reviewed.followUpStatus === "open"
								? "Report reviewed and its follow-up work is now tracked."
								: "Compatibility report reviewed.",
					}
				: fail(409, {
						compatibilityReviewError:
							"That report was already reviewed. Refresh the page.",
					});
		} catch {
			return fail(500, {
				compatibilityReviewError: "We couldn’t save that compatibility review.",
			});
		}
	},
	approveProduct: async ({ locals, request }) => {
		const { user } = await requireModeratorPermission(
			locals,
			"moderation.catalog.review",
			"/profile/privileged-tools/product-submissions",
		);
		const formData = await readLimitedFormData(
			request,
			MODERATION_FORM_MAX_BYTES,
		);
		const submissionId = String(formData.get("submissionId") ?? "");
		const fitModeValue = String(formData.get("imageFitMode") ?? "");
		const placementMethodValue = String(
			formData.get("imagePlacementMethod") ?? "manual",
		);
		if (!isImageFitMode(fitModeValue)) {
			return fail(400, {
				productReviewError: "Choose a valid image placement.",
			});
		}
		if (!isImagePlacementMethod(placementMethodValue)) {
			return fail(400, {
				productReviewError: "Choose a valid image placement method.",
			});
		}
		const usesSmartSuggestion =
			placementMethodValue === "automatic-ocr" ||
			placementMethodValue === "smart-ocr" ||
			placementMethodValue === "smart-ocr-adjusted";
		const suggestionVersion = String(
			formData.get("imageSuggestionVersion") ?? "",
		).trim();
		const suggestionConfidence = Number(
			formData.get("imageSuggestionConfidence"),
		);
		const rotationDegrees = Number(formData.get("imageRotationDegrees") ?? 0);
		if (!isImageRotationDegrees(rotationDegrees)) {
			return fail(400, {
				productReviewError: "Choose a supported image rotation.",
			});
		}
		if (
			usesSmartSuggestion &&
			(!suggestionVersion || !Number.isFinite(suggestionConfidence))
		) {
			return fail(400, {
				productReviewError: "Smart image placement provenance is incomplete.",
			});
		}
		const imageCrop = constrainCardImagePlacement({
			cropX: Number(formData.get("imageCropX") ?? 50),
			cropY: Number(formData.get("imageCropY") ?? 50),
			cropZoom: Number(formData.get("imageCropZoom") ?? 1),
			rotationDegrees,
			fitMode: fitModeValue,
			placementVersion: Number(formData.get("imagePlacementVersion") ?? 1),
			placementMethod: placementMethodValue,
			...(usesSmartSuggestion
				? {
						suggestionVersion,
						suggestionConfidence,
					}
				: {}),
		});
		if (!submissionId) {
			return fail(400, { productReviewError: "Choose a product submission." });
		}

		try {
			await approveCommunityProductSubmission(
				submissionId,
				user.id,
				imageCrop,
				{
					matchedRecordCompared:
						formData.get("matchedRecordCompared") === "yes",
				},
			);
			return { productReviewSuccess: "Product approved for shared search." };
		} catch (error) {
			if (error instanceof ProductApprovalRefusedError) {
				return fail(400, {
					productReviewError:
						error.reason === "matched-record-not-compared"
							? "Confirm that you compared the shared values with the Open Food Facts record, then approve."
							: "This submission needs its package photos before it can be approved.",
				});
			}
			return fail(500, {
				productReviewError: "The product could not be approved.",
			});
		}
	},
	rejectProduct: async ({ locals, request }) => {
		const { user } = await requireModeratorPermission(
			locals,
			"moderation.catalog.review",
			"/profile/privileged-tools/product-submissions",
		);
		const formData = await readLimitedFormData(
			request,
			MODERATION_FORM_MAX_BYTES,
		);
		const submissionId = String(formData.get("submissionId") ?? "");
		const reviewNote = String(formData.get("reviewNote") ?? "").trim();
		if (!submissionId || !reviewNote) {
			return fail(400, {
				productReviewError: "Add a short rejection reason.",
			});
		}

		try {
			await rejectProductSubmission(submissionId, user.id, reviewNote);
			return { productReviewSuccess: "Product submission rejected." };
		} catch {
			return fail(500, {
				productReviewError: "The product could not be rejected.",
			});
		}
	},
	ban: async ({ locals, request }) => {
		const { user: actor, role: actorRole } = await requireModeratorPermission(
			locals,
			"moderation.accounts.manage",
			"/profile/privileged-tools/account-access",
		);
		const formData = await readLimitedFormData(
			request,
			MODERATION_FORM_MAX_BYTES,
		);
		const targetUserId = String(formData.get("targetUserId") ?? "");
		const reason = getReason(formData);

		if (!reason)
			return fail(400, { moderationError: "Choose a valid block reason." });

		const { admin, targetUser, displayName } = await getTargetContext(
			actor.id,
			actorRole,
			targetUserId,
		);
		const { data: currentModeration, error: moderationLookupError } =
			await admin
				.from("account_moderation")
				.select("status")
				.eq("user_id", targetUserId)
				.maybeSingle();
		if (moderationLookupError) {
			return fail(500, {
				moderationError: "The account status could not be checked.",
			});
		}
		if (currentModeration?.status === "banned") {
			return { moderationWarning: "That account is already blocked." };
		}
		const emailConfigurationError = getModerationEmailConfigurationError();
		if (emailConfigurationError) {
			return fail(503, {
				moderationError:
					"Account not blocked. Configure the moderation email service before blocking users.",
			});
		}
		if (!targetUser.email) {
			return fail(400, {
				moderationError:
					"Account not blocked because it has no email address for the required notice.",
			});
		}

		const { error: authBanError } = await admin.auth.admin.updateUserById(
			targetUserId,
			{
				ban_duration: PERMANENT_BAN_DURATION,
			},
		);

		if (authBanError) {
			return fail(502, {
				moderationError: "Supabase Auth did not block that account.",
			});
		}

		const publicReason =
			"This account was blocked for violating the community rules.";
		const { error: moderationError } = await admin
			.from("account_moderation")
			.upsert({
				user_id: targetUserId,
				status: "banned",
				public_reason: publicReason,
				expires_at: null,
				moderated_by: actor.id,
			});

		if (moderationError) {
			return fail(500, {
				moderationError:
					"The login was blocked, but the moderation record could not be saved.",
			});
		}

		if (targetUser.email) {
			const { error: blocklistError } = await admin
				.from("blocked_signup_emails")
				.upsert({
					email_hash: hashEmail(targetUser.email),
					source_user_id: targetUserId,
					blocked_by: actor.id,
					reason,
					expires_at: null,
				});

			if (blocklistError) {
				return fail(500, {
					moderationError:
						"The account was blocked, but its email could not be added to the signup blocklist.",
				});
			}
		}

		const { data: moderationAction, error: actionError } = await admin
			.from("moderation_actions")
			.insert({
				target_user_id: targetUserId,
				actor_user_id: actor.id,
				action: "ban",
				reason_code: reason,
			})
			.select("id")
			.single();

		if (actionError || !moderationAction) {
			return fail(500, {
				moderationError:
					"The account was blocked, but the moderation audit record could not be saved.",
			});
		}

		if (reason === "profile_image_policy_violation") {
			await admin
				.from("profiles")
				.update({ avatar_moderation_status: "rejected" })
				.eq("user_id", targetUserId);
		}

		const recipientEmailHash = hashEmail(targetUser.email);
		const { data: delivery, error: deliveryInsertError } = await admin
			.from("moderation_email_deliveries")
			.insert({
				moderation_action_id: moderationAction.id,
				target_user_id: targetUserId,
				recipient_email_hash: recipientEmailHash,
				template: "account_blocked",
				provider: "resend",
				status: "pending",
			})
			.select("id")
			.single();

		if (deliveryInsertError || !delivery) {
			return {
				moderationWarning:
					"Account blocked, but the notification email could not be queued for delivery.",
			};
		}

		const emailResult = await sendAccountBlockedEmail({
			email: targetUser.email,
			displayName,
			moderationActionId: moderationAction.id,
			reason,
		});
		const attemptedAt = new Date().toISOString();

		if (emailResult.status === "failed") {
			await admin
				.from("moderation_email_deliveries")
				.update({
					status: "failed",
					error_code: emailResult.errorCode.slice(0, 120),
					error_message: emailResult.errorMessage.slice(0, 1000),
					attempted_at: attemptedAt,
				})
				.eq("id", delivery.id);

			return {
				moderationWarning:
					"Account blocked, but the notification email failed. Check the delivery ledger before retrying.",
			};
		}

		const { error: deliveryUpdateError } = await admin
			.from("moderation_email_deliveries")
			.update({
				status: "sent",
				provider_message_id: emailResult.providerMessageId,
				attempted_at: attemptedAt,
				sent_at: attemptedAt,
			})
			.eq("id", delivery.id);

		if (deliveryUpdateError) {
			return {
				moderationWarning:
					"Account blocked and the email provider accepted the notice, but the delivery ledger could not be updated.",
			};
		}

		return {
			moderationSuccess:
				"Account blocked and notification email accepted for delivery.",
		};
	},
	unban: async ({ locals, request }) => {
		const { user: actor, role: actorRole } = await requireModeratorPermission(
			locals,
			"moderation.accounts.manage",
			"/profile/privileged-tools/account-access",
		);
		const formData = await readLimitedFormData(
			request,
			MODERATION_FORM_MAX_BYTES,
		);
		const targetUserId = String(formData.get("targetUserId") ?? "");
		const { admin } = await getTargetContext(actor.id, actorRole, targetUserId);
		const { data: currentModeration, error: moderationLookupError } =
			await admin
				.from("account_moderation")
				.select("status")
				.eq("user_id", targetUserId)
				.maybeSingle();
		if (moderationLookupError) {
			return fail(500, {
				moderationError: "The account status could not be checked.",
			});
		}
		if (!currentModeration || currentModeration.status !== "banned") {
			return { moderationWarning: "That account already has access." };
		}
		const { error: authError } = await admin.auth.admin.updateUserById(
			targetUserId,
			{
				ban_duration: "none",
			},
		);

		if (authError) {
			return fail(502, {
				moderationError: "Supabase Auth did not restore that account.",
			});
		}

		const { error: moderationError } = await admin
			.from("account_moderation")
			.upsert({
				user_id: targetUserId,
				status: "active",
				public_reason: null,
				expires_at: null,
				moderated_by: actor.id,
			});

		if (moderationError) {
			return fail(500, {
				moderationError:
					"The login was restored, but the moderation record could not be saved.",
			});
		}

		await Promise.all([
			admin
				.from("blocked_signup_emails")
				.delete()
				.eq("source_user_id", targetUserId),
			admin.from("moderation_actions").insert({
				target_user_id: targetUserId,
				actor_user_id: actor.id,
				action: "unban",
				reason_code: "moderator_reversal",
			}),
		]);

		return { moderationSuccess: "Account access restored." };
	},
} satisfies Record<string, ModerationAction>;

export type ModerationWorkspaceData = Awaited<
	ReturnType<typeof loadModerationWorkspaceData>
>;
