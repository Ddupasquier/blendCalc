export const LAST_WORKSPACE_COOKIE_NAME = "blendcalc-last-workspace-v1";
export const LAST_WORKSPACE_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

const primaryWorkspacePaths = new Set([
	"/mix",
	"/ingredients/fridge",
	"/ingredients/shopping",
	"/saved",
	"/profile",
]);
const accountIdPattern =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const serializeLastWorkspaceRoute = (
	userId: string,
	pathname: string,
): string | null => {
	if (!accountIdPattern.test(userId) || !primaryWorkspacePaths.has(pathname))
		return null;
	return encodeURIComponent(JSON.stringify({ version: 1, userId, pathname }));
};

export const readLastWorkspaceRoute = (
	value: string | undefined | null,
	userId: string,
): string | null => {
	if (!value || value.length > 300 || !accountIdPattern.test(userId))
		return null;
	try {
		const record: unknown = JSON.parse(decodeURIComponent(value));
		if (
			!record ||
			typeof record !== "object" ||
			!("version" in record) ||
			record.version !== 1 ||
			!("userId" in record) ||
			record.userId !== userId ||
			!("pathname" in record) ||
			typeof record.pathname !== "string" ||
			!primaryWorkspacePaths.has(record.pathname)
		)
			return null;
		return record.pathname;
	} catch {
		return null;
	}
};
