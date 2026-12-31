/**
 * Purpose: Load one named, ignored environment file into the process environment with
 * Node's own parser. Callers always name the exact file; nothing here falls back to an
 * ambient `.env`. Do not run directly; maintained scripts share this loader.
 */

import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

/**
 * Load `path` when it exists and report whether it did. Values the shell already set
 * win unless `override` is true, so an explicit variable can redirect a single run.
 */
export const loadEnvironmentFile = (path, { override = false } = {}) => {
	if (!existsSync(path)) return false;
	if (override) {
		Object.assign(process.env, parseEnv(readFileSync(path, "utf8")));
	} else {
		process.loadEnvFile(path);
	}
	return true;
};
