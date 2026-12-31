/**
 * Purpose: Preview or push linked Supabase migrations using protected local credentials.
 * A real push fails closed unless every local migration exactly matches origin/main so
 * unfinished branch-only schema cannot change the production database.
 * Preview: `npm run db:push:dry`
 * Execute with confirmation: `npm run db:push`
 * Execute without confirmation: `npm run db:push:auto`
 */

import { execFileSync, spawn } from "node:child_process";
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

loadEnvironmentFile(".env.moderation.local");

const isDryRun = process.argv.includes("--dry-run");
const shouldConfirmAutomatically = process.argv.includes("--yes");
const args = ["supabase", "db", "push"];
if (shouldConfirmAutomatically) args.push("--yes");
if (isDryRun) args.push("--dry-run");
const keychainService = "blendcalc-supabase-db-password";

if (!isDryRun) {
	try {
		refreshRemoteMainReference();
	} catch {
		console.error(
			"Unable to refresh origin/main. No linked migration was applied. Check the Git remote connection and try again.",
		);
		process.exit(1);
	}

	const migrationFailures = findMigrationsNotIdenticalToRemoteMain();
	if (migrationFailures.length > 0) {
		console.error(formatMigrationPromotionFailure(migrationFailures));
		process.exit(1);
	}
}

const { password: dbPassword, warning: keychainWarning } =
	resolveDatabasePassword({
		environmentPassword: process.env.SUPABASE_DB_PASSWORD,
		environmentVariable: "SUPABASE_DB_PASSWORD",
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
			"Missing Supabase database password.",
			"Copy config/environments/privileged-operations.example.env to .env.moderation.local and add SUPABASE_DB_PASSWORD, or store it once in macOS Keychain:",
			formatKeychainPasswordSaveCommand(keychainService),
			"macOS asks for the password twice; paste it at each prompt. It never appears in the command or shell history.",
			"Then run npm run db:push:auto again.",
		].join("\n"),
	);
	process.exit(1);
}

const child = spawn("npx", args, {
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
