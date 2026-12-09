import { randomUUID } from "node:crypto";
import { CURRENT_TUTORIAL_VERSION } from "../../../src/lib/utils/tutorial/tutorial";
import { createLocalQaServiceRoleDatabaseClient } from "./localQaDatabase";

/**
 * One ordinary confirmed account with a few private rows, owned only by the
 * calling browser scenario. Exists so destructive account flows never touch the
 * shared QA personas.
 */
export const createLocalQaDisposableAccount = async () => {
	const admin = await createLocalQaServiceRoleDatabaseClient();
	const email = `qa-account-data-${randomUUID()}@blendcalc.local`;
	const { data, error } = await admin.auth.admin.createUser({
		email,
		password: process.env.PLAYWRIGHT_QA_PASSWORD ?? "BlendCalc-Local-QA-2026!",
		email_confirm: true,
	});
	if (error || !data.user)
		throw new Error("Could not create the disposable local account.");
	const userId = data.user.id;

	try {
		const profile = await admin
			.from("profiles")
			.upsert({
				user_id: userId,
				display_name: "Deletion Fixture",
				bio: "Temporary browser fixture.",
			})
			.eq("user_id", userId);
		if (profile.error)
			throw new Error("Could not prepare the fixture profile.");
		const product = await admin
			.from("shared_products")
			.select("id")
			.eq("status", "active")
			.order("created_at", { ascending: true })
			.limit(1)
			.maybeSingle();
		if (product.error || !product.data)
			throw new Error("The fixture needs one active catalog product.");
		const favorite = await admin
			.from("user_shared_product_favorites")
			.upsert({ user_id: userId, product_id: product.data.id });
		if (favorite.error)
			throw new Error("Could not prepare the fixture favorite.");
		const tutorial = await admin.from("user_tutorial_preferences").upsert({
			user_id: userId,
			tutorial_version: CURRENT_TUTORIAL_VERSION,
			do_not_show_again: true,
		});
		if (tutorial.error)
			throw new Error("Could not prepare the fixture onboarding state.");
	} catch (error) {
		await admin.auth.admin.deleteUser(userId);
		throw error;
	}

	const countRows = async (
		table:
			| "profiles"
			| "user_shared_product_favorites"
			| "user_tutorial_preferences",
	) => {
		const { count, error: countError } = await admin
			.from(table)
			.select("user_id", { count: "exact", head: true })
			.eq("user_id", userId);
		if (countError) throw new Error(`Could not count ${table} rows.`);
		return count ?? 0;
	};

	return {
		email,
		userId,
		countRows,
		async authUserExists() {
			const { data: lookup, error: lookupError } =
				await admin.auth.admin.getUserById(userId);
			if (lookupError) return false;
			return lookup.user?.email === email;
		},
		async cleanup() {
			await admin.auth.admin.deleteUser(userId);
		},
	};
};
