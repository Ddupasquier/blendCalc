type IntakeAttempt = { signature: string; key: string; formData: FormData };

// Retain only the current uncertain upload in memory, never in browser storage.
// Its exact body matters: a rebuilt manual food can acquire a different transient ID.
let uncertainAttempt: IntakeAttempt | null = null;

const sha256 = async (bytes: Uint8Array) => {
	const hash = await crypto.subtle.digest(
		"SHA-256",
		bytes as Uint8Array<ArrayBuffer>,
	);
	return [...new Uint8Array(hash)]
		.map((value) => value.toString(16).padStart(2, "0"))
		.join("");
};

const getAttemptSignature = async (formData: FormData) => {
	const fields = await Promise.all(
		[...formData.entries()].map(async ([name, value]) => {
			if (typeof value !== "string")
				return [
					name,
					"file",
					value.type,
					value.size,
					await sha256(new Uint8Array(await value.arrayBuffer())),
				];
			if (name === "food") {
				const food = JSON.parse(value) as { fdcId?: unknown };
				if (typeof food.fdcId === "number" && food.fdcId < 0) food.fdcId = -1;
				return [name, "text", JSON.stringify(food)];
			}
			return [name, "text", value];
		}),
	);
	fields.sort((left, right) =>
		JSON.stringify(left).localeCompare(JSON.stringify(right)),
	);
	return sha256(new TextEncoder().encode(JSON.stringify(fields)));
};

export const prepareCatalogIntakeAttempt = async (
	formData: FormData,
	explicitKey?: string,
): Promise<{ key: string; formData: FormData }> => {
	if (explicitKey !== undefined) return { key: explicitKey, formData };
	const signature = await getAttemptSignature(formData);
	if (uncertainAttempt?.signature === signature) return uncertainAttempt;
	uncertainAttempt = { signature, key: crypto.randomUUID(), formData };
	return uncertainAttempt;
};

export const settleCatalogIntakeAttempt = (key: string, response: Response) => {
	if (uncertainAttempt?.key !== key) return;
	if (
		response.ok ||
		response.headers.get("idempotency-completed") === "true" ||
		(response.status < 500 && response.status !== 409)
	)
		uncertainAttempt = null;
};
