import { createHash, randomUUID } from "node:crypto";
import { json } from "@sveltejs/kit";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import { throwAppError } from "$lib/server/errors/appError.server";
import { toJson } from "$lib/utils/storage/supabase/shared";

type IntakeActor = { userId: string | null; guestActorId?: string };
export type CatalogIntakeRequestHandle = IntakeActor & {
	requestId: string;
	fingerprint: string;
};

/** Hash parsed values and evidence bytes, never a random multipart boundary. */
export const fingerprintCatalogIntake = async (formData: FormData) => {
	const names = [
		"food",
		"consentToShare",
		"reviewFlags",
		"submissionIntent",
		"frontPhoto",
		"nutritionPhoto",
		"barcodePhoto",
		"frontImageCrop",
	];
	const entries = names.flatMap((name) => {
		const value = formData.get(name);
		return value === null ? [] : [[name, value] as const];
	});
	const fields = await Promise.all(
		entries.map(async ([name, value]) => {
			if (typeof value === "string") return [name, "text", value];
			const digest = createHash("sha256")
				.update(new Uint8Array(await value.arrayBuffer()))
				.digest("hex");
			return [name, "file", value.type, String(value.size), digest];
		}),
	);
	fields.sort((left, right) =>
		JSON.stringify(left).localeCompare(JSON.stringify(right)),
	);
	return createHash("sha256").update(JSON.stringify(fields)).digest("hex");
};

export const beginCatalogIntakeRequest = async (
	actor: IntakeActor,
	request: Request,
	formData: FormData,
): Promise<
	| { handle: CatalogIntakeRequestHandle; replay?: never }
	| { replay: Response; handle?: never }
> => {
	if (Boolean(actor.userId) === Boolean(actor.guestActorId))
		throw new Error("Intake requires exactly one actor.");
	// Older deployed clients did not send a key. They still acquire a unique ledger
	// request; current clients retain a stable key when retrying an uncertain upload.
	const key = request.headers.get("idempotency-key") ?? randomUUID();
	if (
		!key.length ||
		key.length > 200 ||
		[...key].some(
			(character) =>
				character.trim() === "" ||
				character.charCodeAt(0) < 32 ||
				character.charCodeAt(0) === 127,
		)
	) {
		throwAppError(400, "CATALOG_INTAKE_KEY_INVALID");
	}
	const fingerprint = await fingerprintCatalogIntake(formData);
	const admin = getSupabaseAdminClient();
	const { data, error } = actor.userId
		? await admin.rpc("begin_catalog_intake_request", {
				p_actor_user_id: actor.userId,
				p_idempotency_key: key,
				p_request_fingerprint: fingerprint,
			})
		: await admin.rpc("begin_guest_catalog_intake_request", {
				p_guest_actor_id: actor.guestActorId!,
				p_idempotency_key: key,
				p_request_fingerprint: fingerprint,
			});
	const row = data?.[0];
	if (error || !row)
		return throwAppError(503, "CATALOG_VALIDATION_UNAVAILABLE");
	if (row.outcome === "conflict") throwAppError(409, "CATALOG_INTAKE_CONFLICT");
	if (row.outcome === "in_progress")
		throwAppError(409, "CATALOG_INTAKE_IN_PROGRESS");
	if (row.outcome === "replay") {
		if (
			!row.response_body ||
			typeof row.response_body !== "object" ||
			Array.isArray(row.response_body) ||
			!row.response_status
		) {
			throwAppError(503, "CATALOG_VALIDATION_UNAVAILABLE");
		}
		return {
			replay: json(row.response_body, {
				status: row.response_status,
				headers: {
					"cache-control": "private, no-store",
					"idempotency-replayed": "true",
					"idempotency-completed": "true",
				},
			}),
		};
	}
	if (row.outcome !== "acquired")
		throwAppError(503, "CATALOG_VALIDATION_UNAVAILABLE");
	return { handle: { ...actor, requestId: row.request_id, fingerprint } };
};

export const completeCatalogIntakeRequest = async (
	handle: CatalogIntakeRequestHandle,
	response: Response,
) => {
	const body: unknown = await response.clone().json();
	if (!body || typeof body !== "object" || Array.isArray(body))
		throw new Error("Intake terminal response must be an object.");
	const common = {
		p_request_id: handle.requestId,
		p_request_fingerprint: handle.fingerprint,
		p_outcome: response.ok ? "succeeded" : "failed",
		p_response_status: response.status,
		p_response_body: toJson(body),
	};
	const admin = getSupabaseAdminClient();
	const { data, error } = handle.userId
		? await admin.rpc("complete_catalog_intake_request", {
				...common,
				p_actor_user_id: handle.userId,
			})
		: await admin.rpc("complete_guest_catalog_intake_request", {
				...common,
				p_guest_actor_id: handle.guestActorId!,
			});
	if (error || data !== true)
		throwAppError(503, "CATALOG_VALIDATION_UNAVAILABLE");
};
