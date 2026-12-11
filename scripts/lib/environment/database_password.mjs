/**
 * Purpose: Resolve a hosted Supabase database password from its privileged environment
 * variable or its optional macOS Keychain copy, and explain an empty or outdated Keychain
 * copy without ever including either value in a message. Do not run directly; the guarded
 * migration launchers and the protected backup share this lookup.
 */

/**
 * Save or replace a Keychain copy. With `-w` last, macOS prompts for the password twice,
 * so the value never enters a process argument or shell history, in zsh and bash alike.
 */
export const formatKeychainPasswordSaveCommand = (service) =>
	`security add-generic-password -U -a "$USER" -s ${service} -w`;

const formatKeychainPasswordDeleteCommand = (service) =>
	`security delete-generic-password -a "$USER" -s ${service}`;

/**
 * Read a Keychain copy through an injected `execFileSync`-compatible runner.
 * Returns the stored password, an empty string for an existing empty item, or `null`
 * when the item is absent or the platform has no `security` command.
 */
export const readKeychainPassword = ({ service, account, run }) => {
	try {
		return run(
			"security",
			["find-generic-password", "-s", service, "-a", account ?? "", "-w"],
			{ encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
		).trim();
	} catch {
		return null;
	}
};

/**
 * The environment value wins whenever it is present. An existing Keychain copy that is
 * empty or differs from it yields a warning naming the item and the fix, so a rotated
 * password cannot leave a stale fallback behind unnoticed.
 */
export const resolveDatabasePassword = ({
	environmentPassword,
	environmentVariable,
	keychainPassword,
	service,
}) => {
	const environmentValue = environmentPassword?.trim() ?? "";
	const repair = `Replace it with \`${formatKeychainPasswordSaveCommand(service)}\` (macOS asks for the password twice) or remove it with \`${formatKeychainPasswordDeleteCommand(service)}\`.`;

	if (environmentValue) {
		if (keychainPassword === "") {
			return {
				password: environmentValue,
				warning: `The ${service} Keychain item is empty; this run uses ${environmentVariable}. ${repair}`,
			};
		}
		if (keychainPassword && keychainPassword !== environmentValue) {
			return {
				password: environmentValue,
				warning: `The ${service} Keychain item does not match ${environmentVariable}; this run uses ${environmentVariable}. ${repair}`,
			};
		}
		return { password: environmentValue, warning: null };
	}
	if (keychainPassword) return { password: keychainPassword, warning: null };
	return {
		password: "",
		warning:
			keychainPassword === ""
				? `The ${service} Keychain item exists but is empty.`
				: null,
	};
};
