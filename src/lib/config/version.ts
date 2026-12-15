import { version as buildVersion } from "$app/env";

const semanticVersion = buildVersion.split("+")[0] ?? "";
const versionMatch = semanticVersion.match(
	/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/,
);

if (!versionMatch) {
	throw new Error(`Invalid blendCalc app version: ${buildVersion}`);
}

export const APP_VERSION = semanticVersion;
export const APP_BUILD_VERSION = buildVersion;
