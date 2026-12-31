/**
 * Purpose: Preview or push isolated blendCalcAPI migrations using a dedicated link and
 * credentials after every migration has identical reviewed source on remote main.
 * Preview: `npm run blendCalcAPI:db:push -- --dry-run`
 * Execute with confirmation: `npm run blendCalcAPI:db:push`
 * Execute without confirmation: `npm run blendCalcAPI:db:push -- --yes`
 */

import { execFileSync } from "node:child_process";
import { readFileSync as readTextFile } from "node:fs";
import { spawn } from "node:child_process";
import { loadEnvironmentFile } from "../../lib/environment/environment_files.mjs";
import {
	formatKeychainPasswordSaveCommand,
	readKeychainPassword,
	resolveDatabasePassword,
} from "../../lib/environment/database_password.mjs";
import {
	findMigrationsNotIdenticalToRemoteMain,
	formatMigrationPromotionFailure,
	refreshRemoteMainReference,
} from "../../lib/releases/databaseMigrationPromotion.mjs";

loadEnvironmentFile(".env.blendCalcAPI.hosted.local");

const workdir = "infrastructure/blendCalcAPI";
const migrationsDirectory = `${workdir}/supabase/migrations`;
const keychainService = "blendCalcAPI-supabase-db-password";
const isDryRun = process.argv.includes("--dry-run");
const shouldConfirmAutomatically = process.argv.includes("--yes");

const expectedProjectRef =
	process.env.BLENDCALC_API_SUPABASE_PROJECT_ID?.trim();
const linkedProjectRef = readTextFile(
	`${workdir}/supabase/.temp/project-ref`,
	"utf8",
).trim();

if (!expectedProjectRef || linkedProjectRef !== expectedProjectRef) {
	console.error(
		"The isolated Supabase link does not match BLENDCALC_API_SUPABASE_PROJECT_ID. No database change was attempted.",
	);
	process.exit(1);
}

if (!isDryRun) {
	try {
		refreshRemoteMainReference();
	} catch {
		console.error(
			"Unable to refresh origin/main. No isolated migration was applied.",
		);
		process.exit(1);
	}

	const migrationFailures = findMigrationsNotIdenticalToRemoteMain({
		migrationsDirectory,
	});
	if (migrationFailures.length > 0) {
		console.error(formatMigrationPromotionFailure(migrationFailures));
		process.exit(1);
	}
}

const { password: dbPassword, warning: keychainWarning } =
	resolveDatabasePassword({
		environmentPassword: process.env.BLENDCALC_API_SUPABASE_DB_PASSWORD,
		environmentVariable: "BLENDCALC_API_SUPABASE_DB_PASSWORD",
		keychainPassword: readKeychainPassword({
			service: keychainService,
			account: process.env.USER,
			run: execFileSync,
		}),
		service: keychainService,
	});
if (keychainWarning) console.error(keychainWarning);
if (!dbPassword) {
	console.error(
		[
			"Missing isolated database password. Add BLENDCALC_API_SUPABASE_DB_PASSWORD to .env.blendCalcAPI.hosted.local, or store it once in macOS Keychain:",
			formatKeychainPasswordSaveCommand(keychainService),
			"macOS asks for the password twice; paste it at each prompt.",
		].join("\n"),
	);
	process.exit(1);
}

const argumentsList = ["supabase", "db", "push", "--workdir", workdir];
if (shouldConfirmAutomatically) argumentsList.push("--yes");
if (isDryRun) argumentsList.push("--dry-run");

const child = spawn("npx", argumentsList, {
	stdio: "inherit",
	env: { ...process.env, SUPABASE_DB_PASSWORD: dbPassword },
});

child.on("exit", (code, signal) => {
	if (signal) {
		process.kill(process.pid, signal);
		return;
	}
	process.exit(code ?? 1);
});
