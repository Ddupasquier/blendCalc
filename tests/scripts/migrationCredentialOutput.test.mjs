import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import {
	formatKeychainPasswordSaveCommand,
	readKeychainPassword,
	resolveDatabasePassword,
} from "../../scripts/lib/environment/database_password.mjs";

const wrapperSources = Object.fromEntries(
	await Promise.all(
		[
			["application", "push_supabase_db.mjs"],
			["publication", "push_blendcalc_api_db.mjs"],
		].map(async ([kind, fileName]) => [
			kind,
			(
				await readFile(`scripts/operations/database/${fileName}`, "utf8")
			).replace(/^import\s+[\s\S]*?\s+from\s+"[^"]+";\n/gm, ""),
		]),
	),
);

// `keychainPassword: null` models a missing Keychain item; "" models an existing empty one.
function runWrapper({
	wrapper = "application",
	args = [],
	password,
	keychainPassword = null,
	failures = [],
	linkedProjectRef = "synthetic-publication",
}) {
	const calls = [];
	const output = { stdout: "", stderr: "" };
	let exitCode;
	const exit = new Error("Synthetic process exit");
	const context = {
		formatKeychainPasswordSaveCommand,
		readKeychainPassword,
		resolveDatabasePassword,
		loadEnvironmentFile: () => false,
		readTextFile: (filePath) => {
			calls.push({ kind: "link", filePath });
			return linkedProjectRef;
		},
		refreshRemoteMainReference: () => calls.push({ kind: "refresh" }),
		findMigrationsNotIdenticalToRemoteMain: () => {
			calls.push({ kind: "promotion" });
			return failures;
		},
		formatMigrationPromotionFailure: () => "Unreviewed migration refused.",
		execFileSync: (command, commandArgs) => {
			calls.push({ kind: "keychain", command, args: commandArgs });
			if (keychainPassword === null) throw new Error("Synthetic missing item");
			return `${keychainPassword}\n`;
		},
		spawn: (command, commandArgs, options) => {
			calls.push({ kind: "spawn", command, args: commandArgs, options });
			// Model npm's command notice from the exact arguments it receives.
			output.stdout += `npm notice run ${command} ${commandArgs.join(" ")}\n`;
			return { on: (_event, callback) => callback(0) };
		},
		console: {
			error: (message) => {
				output.stderr += `${message}\n`;
			},
		},
		process: {
			argv: ["node", "push_supabase_db.mjs", ...args],
			env: {
				USER: "synthetic-user",
				SUPABASE_DB_PASSWORD:
					wrapper === "application" ? password : "unrelated-app-credential",
				BLENDCALC_API_SUPABASE_DB_PASSWORD:
					wrapper === "publication" ? password : undefined,
				BLENDCALC_API_SUPABASE_PROJECT_ID: "synthetic-publication",
			},
			exit: (code) => {
				exitCode = code;
				throw exit;
			},
		},
	};
	try {
		runInNewContext(wrapperSources[wrapper], context);
	} catch (error) {
		if (error !== exit) throw error;
	}
	return { calls, output, exitCode };
}

describe("migration launcher credential boundary", () => {
	it("keeps an environment password out of child arguments and command output", () => {
		const password = "synthetic-environment-credential";
		const result = runWrapper({ args: ["--dry-run"], password });
		const child = result.calls.find((call) => call.kind === "spawn");

		expect(result.exitCode).toBe(0);
		expect(child.command).toBe("npx");
		expect(child.args).toEqual(["supabase", "db", "push", "--dry-run"]);
		expect(child.options.env.SUPABASE_DB_PASSWORD).toBe(password);
		// The Keychain is read only to compare an existing copy; a missing item is silent.
		expect(
			result.calls.filter((call) => call.kind === "keychain"),
		).toHaveLength(1);
		expect(JSON.stringify(child.args)).not.toContain(password);
		expect(result.output.stdout).not.toContain(password);
		expect(result.output.stderr).toBe("");
	});

	it.each([
		[
			"does not match SUPABASE_DB_PASSWORD",
			"synthetic-stale-keychain-credential",
		],
		["is empty", ""],
	])(
		"warns that the Keychain copy %s without printing either value",
		(message, keychainPassword) => {
			const password = "synthetic-rotated-credential";
			const result = runWrapper({
				args: ["--dry-run"],
				password,
				keychainPassword,
			});
			const child = result.calls.find((call) => call.kind === "spawn");

			expect(result.exitCode).toBe(0);
			expect(child.options.env.SUPABASE_DB_PASSWORD).toBe(password);
			expect(result.output.stderr).toContain(
				`The blendcalc-supabase-db-password Keychain item ${message}`,
			);
			expect(result.output.stderr).toContain(
				'security add-generic-password -U -a "$USER" -s blendcalc-supabase-db-password -w',
			);
			expect(result.output.stderr).not.toContain(password);
			if (keychainPassword) {
				expect(result.output.stderr).not.toContain(keychainPassword);
			}
		},
	);

	it("stays quiet when the Keychain copy matches the environment password", () => {
		const password = "synthetic-matching-credential";
		const result = runWrapper({
			args: ["--dry-run"],
			password,
			keychainPassword: password,
		});

		expect(result.exitCode).toBe(0);
		expect(result.output.stderr).toBe("");
	});

	it("checks promoted source before resolving a Keychain password", () => {
		const password = "synthetic-keychain-credential";
		const result = runWrapper({ args: ["--yes"], keychainPassword: password });
		const child = result.calls.find((call) => call.kind === "spawn");

		expect(result.exitCode).toBe(0);
		expect(result.calls.map((call) => call.kind)).toEqual([
			"refresh",
			"promotion",
			"keychain",
			"spawn",
		]);
		expect(child.args).toEqual(["supabase", "db", "push", "--yes"]);
		expect(child.options.env.SUPABASE_DB_PASSWORD).toBe(password);
		expect(result.output.stdout).not.toContain(password);
		expect(result.output.stderr).not.toContain(password);
	});

	it("refuses unpromoted migrations before credential lookup or child execution", () => {
		const result = runWrapper({ failures: [{ fileName: "unreviewed.sql" }] });

		expect(result.exitCode).toBe(1);
		expect(result.calls.map((call) => call.kind)).toEqual([
			"refresh",
			"promotion",
		]);
		expect(result.output.stderr).toContain("Unreviewed migration refused.");
	});

	it("does not start a child when both credential sources are empty", () => {
		const result = runWrapper({ args: ["--dry-run"] });

		expect(result.exitCode).toBe(1);
		expect(result.calls.map((call) => call.kind)).toEqual(["keychain"]);
		expect(result.output.stderr).toContain(
			"Missing Supabase database password.",
		);
		// The prompted save command works in zsh and keeps the password out of argv.
		expect(result.output.stderr).toContain(
			'security add-generic-password -U -a "$USER" -s blendcalc-supabase-db-password -w\n',
		);
		expect(result.output.stderr).not.toContain("read -s -p");
		expect(result.output.stderr).not.toMatch(/-w "\$/);
	});

	it("names an existing empty Keychain item when no environment password exists", () => {
		const result = runWrapper({ args: ["--dry-run"], keychainPassword: "" });

		expect(result.exitCode).toBe(1);
		expect(result.calls.some((call) => call.kind === "spawn")).toBe(false);
		expect(result.output.stderr).toContain(
			"The blendcalc-supabase-db-password Keychain item exists but is empty.",
		);
		expect(result.output.stderr).toContain(
			"Missing Supabase database password.",
		);
	});

	it.each(["--dry-run", "--yes"])(
		"passes the dedicated publication credential without exposing it (%s)",
		(flag) => {
			const password = "synthetic-publication-credential";
			const result = runWrapper({
				wrapper: "publication",
				args: [flag],
				keychainPassword: password,
			});
			const child = result.calls.find((call) => call.kind === "spawn");

			expect(result.exitCode).toBe(0);
			expect(child.args).toEqual([
				"supabase",
				"db",
				"push",
				"--workdir",
				"infrastructure/blendCalcAPI",
				flag,
			]);
			expect(child.options.env.SUPABASE_DB_PASSWORD).toBe(password);
			expect(result.output.stdout).not.toContain(password);
			expect(result.output.stderr).not.toContain(password);
			expect(
				result.calls.find((call) => call.kind === "keychain").args,
			).toContain("blendCalcAPI-supabase-db-password");
			if (flag === "--yes") {
				expect(result.calls.map((call) => call.kind)).toEqual([
					"link",
					"refresh",
					"promotion",
					"keychain",
					"spawn",
				]);
			}
		},
	);

	it("refuses a mismatched publication link before resolving credentials", () => {
		const result = runWrapper({
			wrapper: "publication",
			linkedProjectRef: "wrong-project",
		});

		expect(result.exitCode).toBe(1);
		expect(result.calls.map((call) => call.kind)).toEqual(["link"]);
		expect(result.output.stderr).toContain("link does not match");
	});

	it("prefers the publication environment credential over the application credential", () => {
		const password = "synthetic-publication-environment-credential";
		const result = runWrapper({
			wrapper: "publication",
			args: ["--dry-run"],
			password,
		});
		const child = result.calls.find((call) => call.kind === "spawn");

		expect(result.exitCode).toBe(0);
		expect(child.options.env.SUPABASE_DB_PASSWORD).toBe(password);
		const keychainReads = result.calls.filter(
			(call) => call.kind === "keychain",
		);
		expect(keychainReads).toHaveLength(1);
		expect(keychainReads[0].args).toContain(
			"blendCalcAPI-supabase-db-password",
		);
		expect(result.output.stdout).not.toContain(password);
		expect(result.output.stderr).toBe("");
	});

	it("gives the publication launcher the same prompted save command", () => {
		const result = runWrapper({ wrapper: "publication", args: ["--dry-run"] });

		expect(result.exitCode).toBe(1);
		expect(result.output.stderr).toContain(
			'security add-generic-password -U -a "$USER" -s blendCalcAPI-supabase-db-password -w',
		);
		expect(result.output.stderr).not.toMatch(/-w "\$/);
	});
});
