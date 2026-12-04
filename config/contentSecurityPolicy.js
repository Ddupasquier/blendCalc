const HOSTED_CONNECT_SOURCES = [
	"self",
	"https://api.nal.usda.gov",
	"https://world.openfoodfacts.org",
	"https://images.openfoodfacts.org",
	"https://cdn.jsdelivr.net",
	"https://challenges.cloudflare.com",
	"https://*.supabase.co",
	"wss://*.supabase.co",
	"https://vitals.vercel-insights.com",
];

const SAFE_LOCAL_MODES = new Set(["local", "test", "rehearsal"]);
const KNOWN_RUNTIME_MODES = new Set([
	...SAFE_LOCAL_MODES,
	"staging",
	"production",
]);

const LOCAL_APPLICATION_SUPABASE_PORTS = Object.freeze({
	local: 54321,
	test: 54321,
	rehearsal: 58321,
});

/** @typedef {keyof typeof LOCAL_APPLICATION_SUPABASE_PORTS} SafeLocalMode */

/** @param {string} mode */
const readLocalApplicationSupabasePort = (mode) => {
	if (!Object.hasOwn(LOCAL_APPLICATION_SUPABASE_PORTS, mode)) {
		throw new Error(`No local Supabase CSP target exists for ${mode}.`);
	}
	return LOCAL_APPLICATION_SUPABASE_PORTS[/** @type {SafeLocalMode} */ (mode)];
};

/** @param {string} value */
const localServiceOrigin = (value) => {
	try {
		const url = new URL(value);
		if (
			!["http:", "https:"].includes(url.protocol) ||
			!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
			url.username ||
			url.password
		)
			throw new Error();
		return url.origin;
	} catch {
		throw new Error(
			"Local CSP services must use credential-free loopback HTTP URLs.",
		);
	}
};

/** @param {string} origin */
const websocketOrigin = (origin) => origin.replace(/^http/u, "ws");

/** @param {string} mode @param {Record<string, string | undefined>} environment */
const localApplicationOrigin = (mode, environment) =>
	localServiceOrigin(
		environment.PUBLIC_SUPABASE_URL ??
			`http://127.0.0.1:${readLocalApplicationSupabasePort(mode)}`,
	);

/** @param {string} mode @param {Record<string, string | undefined>} environment */
const createLocalSupabaseSources = (mode, environment) => {
	const application = localApplicationOrigin(mode, environment);
	const publication = localServiceOrigin(
		environment.BLENDCALC_API_SUPABASE_URL ?? "http://127.0.0.1:55321",
	);
	return [
		"self",
		application,
		websocketOrigin(application),
		publication,
		websocketOrigin(publication),
		"https://images.openfoodfacts.org",
	];
};

export const readViteMode = (
	args = process.argv,
	environment = process.env,
) => {
	if (environment.BLENDCALC_RUNTIME_ENVIRONMENT) {
		const runtimeEnvironment = environment.BLENDCALC_RUNTIME_ENVIRONMENT;
		if (!KNOWN_RUNTIME_MODES.has(runtimeEnvironment)) {
			throw new Error("BLENDCALC_RUNTIME_ENVIRONMENT is invalid.");
		}
		return runtimeEnvironment;
	}
	const modeIndex = args.indexOf("--mode");
	return modeIndex >= 0 ? (args[modeIndex + 1] ?? "") : "";
};

/** @param {string} mode @param {Record<string, string | undefined>} environment */
const advertisingEnabled = (mode, environment) =>
	mode === "production" &&
	environment.BLENDCALC_ADVERTISING_MODE === "google" &&
	environment.BLENDCALC_ADVERTISING_APPROVED === "true";
const GOOGLE_AD_CONNECT_SOURCES = [
	"https://pagead2.googlesyndication.com",
	"https://googleads.g.doubleclick.net",
	"https://fundingchoicesmessages.google.com",
	"https://www.google.com",
];
const GOOGLE_AD_FRAME_SOURCES = [
	"https://googleads.g.doubleclick.net",
	"https://tpc.googlesyndication.com",
	"https://fundingchoicesmessages.google.com",
	"https://www.google.com",
];

export const createConnectSources = (
	mode = readViteMode(),
	environment = {},
) =>
	SAFE_LOCAL_MODES.has(mode)
		? createLocalSupabaseSources(mode, environment)
		: [
				...HOSTED_CONNECT_SOURCES,
				...(advertisingEnabled(mode, environment)
					? GOOGLE_AD_CONNECT_SOURCES
					: []),
			];

export const createImageSources = (mode = readViteMode(), environment = {}) =>
	SAFE_LOCAL_MODES.has(mode)
		? [
				"self",
				"data:",
				"blob:",
				localApplicationOrigin(mode, environment),
				"https://images.openfoodfacts.org",
			]
		: ["self", "data:", "blob:", "https:"];

export const createFrameSources = (
	mode = readViteMode(),
	environment = process.env,
) =>
	SAFE_LOCAL_MODES.has(mode)
		? ["self"]
		: [
				"self",
				"https://challenges.cloudflare.com",
				...(advertisingEnabled(mode, environment)
					? GOOGLE_AD_FRAME_SOURCES
					: []),
			];

export const createScriptSources = (
	mode = readViteMode(),
	environment = process.env,
) => [
	...(advertisingEnabled(mode, environment)
		? [
				"strict-dynamic",
				"https://pagead2.googlesyndication.com",
				"https://fundingchoicesmessages.google.com",
			]
		: []),
	"self",
	"wasm-unsafe-eval",
	...(SAFE_LOCAL_MODES.has(mode)
		? []
		: ["https://cdn.jsdelivr.net", "https://challenges.cloudflare.com"]),
];

export const createWorkerSources = (mode = readViteMode()) => [
	"self",
	"blob:",
	...(SAFE_LOCAL_MODES.has(mode) ? [] : ["https://cdn.jsdelivr.net"]),
];

const SVELTEKIT_OUTPUT_DIRECTORIES = [
	".svelte-kit",
	".svelte-kit-test",
	".svelte-kit-rehearsal",
];

export const createSvelteKitOutputDirectory = (mode = readViteMode()) => {
	if (mode === "test") return ".svelte-kit-test";
	return mode === "rehearsal" ? ".svelte-kit-rehearsal" : ".svelte-kit";
};

export const createInactiveSvelteKitOutputWatchPatterns = (
	mode = readViteMode(),
) =>
	SVELTEKIT_OUTPUT_DIRECTORIES.filter(
		(directory) => directory !== createSvelteKitOutputDirectory(mode),
	).map((directory) => `**/${directory}/**`);
