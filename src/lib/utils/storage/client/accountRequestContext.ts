import { createClient } from "@supabase/supabase-js";
import {
	PUBLIC_SUPABASE_PUBLISHABLE_KEY,
	PUBLIC_SUPABASE_URL,
} from "$app/env/public";
import { getSupabaseBrowserClient } from "$lib/supabase/client";
import type { Database } from "$lib/types/database.types";
import type { CloudDataContext } from "$lib/utils/storage/supabase/shared";
import { getActiveStorageUserId } from "./storageScope";

export type AccountRequestOwner = Readonly<{
	userId: string | null;
	isCurrent: () => boolean;
}>;

/** Capture before asynchronous work; the mutable Auth session never chooses the owner. */
export const captureAccountRequestOwner = (
	userId = getActiveStorageUserId(),
	isCurrent: () => boolean = () => true,
): AccountRequestOwner => ({
	userId,
	isCurrent: () =>
		Boolean(userId) && getActiveStorageUserId() === userId && isCurrent(),
});

/** One logical operation owns this ephemeral client and its fixed, verified token. */
export const createAccountRequestContext = async (
	owner: AccountRequestOwner = captureAccountRequestOwner(),
): Promise<CloudDataContext | null> => {
	const userId = owner.userId;
	if (!userId || !owner.isCurrent()) return null;
	try {
		const authentication = getSupabaseBrowserClient();
		if (!authentication) return null;
		const { data: sessionData, error: sessionError } =
			await authentication.auth.getSession();
		const token = sessionData.session?.access_token;
		if (sessionError || !token || !owner.isCurrent()) return null;
		const { data, error } = await authentication.auth.getClaims(token);
		if (error || data?.claims.sub !== userId || !owner.isCurrent()) return null;
		const assertOwner = () => {
			if (!owner.isCurrent())
				throw new DOMException("Account request cancelled", "AbortError");
		};
		const supabase = createClient<Database>(
			PUBLIC_SUPABASE_URL,
			PUBLIC_SUPABASE_PUBLISHABLE_KEY,
			{
				accessToken: async () => {
					assertOwner();
					return token;
				},
				global: {
					fetch: (input, init) => {
						assertOwner();
						return globalThis.fetch(input, init);
					},
				},
			},
		);
		return { supabase, userId, isCurrent: owner.isCurrent };
	} catch {
		return null;
	}
};
