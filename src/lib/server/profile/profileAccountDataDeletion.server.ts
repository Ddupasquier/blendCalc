import { fail, redirect, type RequestEvent } from "@sveltejs/kit";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "$lib/types/database.types";
import { deleteCurrentUserAccountData } from "$lib/server/profile/profileOwnerSettings.server";
import { readLimitedFormData } from "$lib/server/security/requestBody.server";
import { NUTRITION_LABEL_OCR_TEMPORARY_BUCKET } from "$lib/server/ocr/nutritionLabelOcrProcessor.server";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import { clearPasswordUpgrade } from "$lib/utils/auth/passwordUpgrade";
import {
	ACCOUNT_DATA_DELETED_NOTICE,
	ACCOUNT_DATA_DELETION_CONFIRMATION_WORD,
	hasRecentAuthentication,
	isAccountDataDeletionConfirmed,
	readLatestAuthenticationTime,
} from "$lib/utils/profile/accountDataDeletion";
import { PROFILE_AVATAR_BUCKET } from "$lib/utils/profile/profile";
import {
	getProfileSettingsRouteHref,
	PROFILE_SETTINGS_ROUTES,
} from "$lib/utils/profile/profileRouteState";
import { requireAuthenticatedProfileUser } from "./profileActionAuthentication.server";

const ACCOUNT_DATA_DELETION_FORM_MAX_BYTES = 16 * 1024;
const STORAGE_LIST_PAGE_SIZE = 1000;

type AccountDataDeletionActionEvent = Pick<
	RequestEvent,
	"locals" | "request" | "cookies"
>;
type ReauthenticationActionEvent = Pick<RequestEvent, "locals" | "cookies">;

export const REAUTHENTICATION_REDIRECT = `/auth?next=${encodeURIComponent(
	getProfileSettingsRouteHref(PROFILE_SETTINGS_ROUTES.deleteAccountData),
)}`;

const endLocalSession = async (
	locals: App.Locals,
	cookies: RequestEvent["cookies"],
) => {
	const { error } = await locals.supabase.auth.signOut({ scope: "local" });
	clearPasswordUpgrade(cookies);
	if (error) {
		console.warn("[profile] Sign out after account data deletion failed", {
			code: error.code,
			status: error.status,
		});
	}
};

/** Removes every object stored under the account's own folder in one private bucket. */
const removeAccountStorageObjects = async (
	admin: SupabaseClient<Database>,
	bucket: string,
	userId: string,
) => {
	const bucketClient = admin.storage.from(bucket);
	for (;;) {
		const { data: objects, error } = await bucketClient.list(userId, {
			limit: STORAGE_LIST_PAGE_SIZE,
		});
		if (error) throw error;
		const paths = (objects ?? [])
			.filter((object) => object.id !== null)
			.map((object) => `${userId}/${object.name}`);
		if (paths.length === 0) return;
		const { error: removeError } = await bucketClient.remove(paths);
		if (removeError) throw removeError;
		if (paths.length < STORAGE_LIST_PAGE_SIZE) return;
	}
};

const readRecentAuthentication = async (supabase: SupabaseClient<Database>) => {
	const { data, error } = await supabase.auth.getClaims();
	if (error || !data) return false;
	return hasRecentAuthentication(readLatestAuthenticationTime(data.claims.amr));
};

export const deleteAccountData = async ({
	locals,
	request,
	cookies,
}: AccountDataDeletionActionEvent) => {
	const user = await requireAuthenticatedProfileUser(locals);
	const formData = await readLimitedFormData(
		request,
		ACCOUNT_DATA_DELETION_FORM_MAX_BYTES,
	);
	if (!isAccountDataDeletionConfirmed(formData.get("confirmation"))) {
		return fail(400, {
			accountDataDeletionError: `Type “${ACCOUNT_DATA_DELETION_CONFIRMATION_WORD}” to confirm.`,
		});
	}

	if (!(await readRecentAuthentication(locals.supabase))) {
		return fail(403, {
			accountDataDeletionError:
				"Sign in again before deleting your account data. Your current sign-in is older than 24 hours.",
			accountDataDeletionReauthenticationRequired: true,
		});
	}

	// Storage first: a failure here changes nothing in the database and the
	// request can simply be repeated.
	const admin = getSupabaseAdminClient();
	try {
		await removeAccountStorageObjects(admin, PROFILE_AVATAR_BUCKET, user.id);
		await removeAccountStorageObjects(
			admin,
			NUTRITION_LABEL_OCR_TEMPORARY_BUCKET,
			user.id,
		);
	} catch {
		return fail(500, {
			accountDataDeletionError:
				"Your stored images could not be removed. Nothing was deleted; try again.",
		});
	}

	const { error } = await deleteCurrentUserAccountData(locals.supabase);
	if (error) {
		return fail(500, {
			accountDataDeletionError:
				"Your account data could not be deleted. Try again.",
		});
	}

	await endLocalSession(locals, cookies);
	throw redirect(303, `/auth?notice=${ACCOUNT_DATA_DELETED_NOTICE}`);
};

/** Ends the current session so the person can sign in again and return to the sheet. */
export const signOutToReauthenticate = async ({
	locals,
	cookies,
}: ReauthenticationActionEvent) => {
	await requireAuthenticatedProfileUser(locals);
	await endLocalSession(locals, cookies);
	throw redirect(303, REAUTHENTICATION_REDIRECT);
};
