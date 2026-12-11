import { describe, expect, it } from "vitest";
import {
	formatKeychainPasswordSaveCommand,
	readKeychainPassword,
	resolveDatabasePassword,
} from "../../scripts/lib/environment/database_password.mjs";

const service = "synthetic-db-password";
const environmentVariable = "SYNTHETIC_DB_PASSWORD";

describe("hosted database password lookup", () => {
	it("prompts for the Keychain password instead of taking it as an argument", () => {
		const command = formatKeychainPasswordSaveCommand(service);

		expect(command).toBe(
			`security add-generic-password -U -a "$USER" -s ${service} -w`,
		);
		expect(command.endsWith(" -w")).toBe(true);
		expect(command).not.toContain("read ");
	});

	it("reads one exact Keychain item and distinguishes empty from missing", () => {
		const calls = [];
		const run = (command, args, options) => {
			calls.push({ command, args, options });
			return "synthetic-stored-credential\n";
		};

		expect(
			readKeychainPassword({ service, account: "synthetic-user", run }),
		).toBe("synthetic-stored-credential");
		expect(calls).toEqual([
			{
				command: "security",
				args: [
					"find-generic-password",
					"-s",
					service,
					"-a",
					"synthetic-user",
					"-w",
				],
				options: { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
			},
		]);
		expect(
			readKeychainPassword({
				service,
				account: "synthetic-user",
				run: () => "\n",
			}),
		).toBe("");
		expect(
			readKeychainPassword({
				service,
				account: "synthetic-user",
				run: () => {
					throw new Error("The specified item could not be found.");
				},
			}),
		).toBeNull();
	});

	it("uses the environment value and stays quiet without a conflicting copy", () => {
		for (const keychainPassword of [null, "synthetic-same"]) {
			expect(
				resolveDatabasePassword({
					environmentPassword: " synthetic-same\n",
					environmentVariable,
					keychainPassword,
					service,
				}),
			).toEqual({ password: "synthetic-same", warning: null });
		}
	});

	it.each([
		["synthetic-stale", `The ${service} Keychain item does not match`],
		["", `The ${service} Keychain item is empty`],
	])(
		"warns about a %j Keychain copy without exposing either value",
		(keychainPassword, warningStart) => {
			const result = resolveDatabasePassword({
				environmentPassword: "synthetic-current",
				environmentVariable,
				keychainPassword,
				service,
			});

			expect(result.password).toBe("synthetic-current");
			expect(result.warning).toMatch(new RegExp(`^${warningStart}`));
			expect(result.warning).toContain(`this run uses ${environmentVariable}`);
			expect(result.warning).toContain(
				formatKeychainPasswordSaveCommand(service),
			);
			expect(result.warning).toContain(
				`security delete-generic-password -a "$USER" -s ${service}`,
			);
			expect(result.warning).not.toContain("synthetic-current");
			if (keychainPassword) {
				expect(result.warning).not.toContain(keychainPassword);
			}
		},
	);

	it("falls back to the Keychain copy and explains an empty one", () => {
		expect(
			resolveDatabasePassword({
				environmentPassword: undefined,
				environmentVariable,
				keychainPassword: "synthetic-keychain",
				service,
			}),
		).toEqual({ password: "synthetic-keychain", warning: null });
		expect(
			resolveDatabasePassword({
				environmentPassword: "  ",
				environmentVariable,
				keychainPassword: "",
				service,
			}),
		).toEqual({
			password: "",
			warning: `The ${service} Keychain item exists but is empty.`,
		});
		expect(
			resolveDatabasePassword({
				environmentPassword: "",
				environmentVariable,
				keychainPassword: null,
				service,
			}),
		).toEqual({ password: "", warning: null });
	});
});
