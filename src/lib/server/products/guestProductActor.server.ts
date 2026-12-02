import { randomUUID } from "node:crypto";
import type { Cookies } from "@sveltejs/kit";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import { throwAppError } from "$lib/server/errors/appError.server";

const GUEST_PRODUCT_ACTOR_COOKIE = "blendcalc-guest-product-actor-v1";
const UUID_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type GuestRequestContext = { cookies: Cookies; url: URL };
export type GuestBarcodeTrialClaim = { actorId: string; claimToken: string };

/** Browser identity contains no profile, IP address, fingerprint or recipe state. */
const getGuestProductActorId = ({
	cookies,
	url,
}: GuestRequestContext): string => {
	const cookie = cookies.get(GUEST_PRODUCT_ACTOR_COOKIE);
	const actorId = cookie && UUID_PATTERN.test(cookie) ? cookie : randomUUID();
	if (actorId !== cookie) {
		cookies.set(GUEST_PRODUCT_ACTOR_COOKIE, actorId, {
			path: "/",
			httpOnly: true,
			sameSite: "lax",
			secure: url.protocol === "https:",
			maxAge: 365 * 24 * 60 * 60,
		});
	}
	return actorId;
};

/** Create a durable actor only behind the barcode/intake endpoint request limits. */
export const getOrCreateGuestProductActor = async (
	context: GuestRequestContext,
): Promise<string> => {
	const actorId = getGuestProductActorId(context);
	const { error } = await getSupabaseAdminClient()
		.from("guest_product_actors")
		.upsert({ id: actorId }, { onConflict: "id", ignoreDuplicates: true });
	if (error) throwAppError(503, "GUEST_PRODUCT_SERVICE_UNAVAILABLE");
	return actorId;
};

export const readGuestBarcodeTrialAvailable = async (
	context: GuestRequestContext,
): Promise<boolean> => {
	const actorId = getGuestProductActorId(context);
	const { data, error } = await getSupabaseAdminClient()
		.from("guest_product_actors")
		.select("barcode_trial_used_at")
		.eq("id", actorId)
		.maybeSingle();
	if (error) throwAppError(503, "GUEST_PRODUCT_SERVICE_UNAVAILABLE");
	return !data || data.barcode_trial_used_at === null;
};

/** A database lease serializes trial use across requests and browser tabs. */
export const claimGuestBarcodeTrial = async (
	context: GuestRequestContext,
): Promise<GuestBarcodeTrialClaim> => {
	const actorId = await getOrCreateGuestProductActor(context);
	const claimToken = randomUUID();
	const { data, error } = await getSupabaseAdminClient().rpc(
		"claim_guest_barcode_trial",
		{ p_guest_actor_id: actorId, p_claim_token: claimToken },
	);
	if (error) throwAppError(503, "GUEST_PRODUCT_SERVICE_UNAVAILABLE");
	if (data === "used") throwAppError(403, "GUEST_BARCODE_TRIAL_USED");
	if (data === "busy") throwAppError(409, "GUEST_BARCODE_TRIAL_BUSY");
	if (data !== "claimed")
		throwAppError(503, "GUEST_PRODUCT_SERVICE_UNAVAILABLE");
	return { actorId, claimToken };
};

export const finishGuestBarcodeTrial = async (
	claim: GuestBarcodeTrialClaim,
	success: boolean,
): Promise<boolean> => {
	const { data, error } = await getSupabaseAdminClient().rpc(
		"finish_guest_barcode_trial",
		{
			p_guest_actor_id: claim.actorId,
			p_claim_token: claim.claimToken,
			p_success: success,
		},
	);
	if (error) throwAppError(503, "GUEST_PRODUCT_SERVICE_UNAVAILABLE");
	return data === true;
};
