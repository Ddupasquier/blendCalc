import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	createConnectSources,
	createFrameSources,
	createImageSources,
	createInactiveSvelteKitOutputWatchPatterns,
	createScriptSources,
	createSvelteKitOutputDirectory,
	createWorkerSources,
	readViteMode,
} from "../../config/contentSecurityPolicy.js";

describe("content security policy", () => {
	it("keeps advertising off unless an explicit production activation is approved", () => {
		const approved = {
			BLENDCALC_ADVERTISING_MODE: "google",
			BLENDCALC_ADVERTISING_APPROVED: "true",
		};
		for (const mode of ["test", "local", "rehearsal", "staging"]) {
			expect(createScriptSources(mode, approved)).not.toContain(
				"strict-dynamic",
			);
			expect(createFrameSources(mode, approved)).not.toContain(
				"https://googleads.g.doubleclick.net",
			);
		}
		expect(createScriptSources("production", approved)).toContain(
			"strict-dynamic",
		);
		expect(createScriptSources("production", approved)).not.toContain(
			"unsafe-inline",
		);
		expect(createScriptSources("production", approved)).not.toContain(
			"unsafe-eval",
		);
		expect(createConnectSources("production", approved)).toContain(
			"https://fundingchoicesmessages.google.com",
		);
		expect(createScriptSources("production", {})).not.toContain(
			"strict-dynamic",
		);
	});
	it("allows requests to the FoodData Central API", () => {
		expect(createConnectSources("production")).toContain(
			"https://api.nal.usda.gov",
		);
	});

	it("allows packaged-food lookups from Open Food Facts", () => {
		expect(createConnectSources("production")).toContain(
			"https://world.openfoodfacts.org",
		);
	});

	it("allows trusted Open Food Facts images to be read for on-device OCR", () => {
		expect(createConnectSources("production")).toContain(
			"https://images.openfoodfacts.org",
		);
	});

	it("allows local image previews without allowing another network origin", () => {
		expect(createImageSources("production")).toContain("blob:");
	});

	it.each(["production", "staging", "test"])(
		"allows no package CDN and no WebAssembly in %s",
		(mode) => {
			for (const sources of [
				createConnectSources(mode),
				createScriptSources(mode, {}),
				createWorkerSources(),
			]) {
				expect(sources).not.toContain("https://cdn.jsdelivr.net");
			}
			expect(createWorkerSources()).toContain("self");
			// Label reading runs on the server, so the browser compiles no WebAssembly.
			expect(createScriptSources(mode, {})).not.toContain("wasm-unsafe-eval");
			expect(
				createScriptSources(mode, {
					BLENDCALC_ADVERTISING_MODE: "google",
					BLENDCALC_ADVERTISING_APPROVED: "true",
				}),
			).not.toContain("wasm-unsafe-eval");
		},
	);

	it("allows only the official Turnstile origin for the Auth challenge", () => {
		expect(createConnectSources("production")).toContain(
			"https://challenges.cloudflare.com",
		);
		expect(createFrameSources("production")).toContain(
			"https://challenges.cloudflare.com",
		);
		expect(createScriptSources("production")).toContain(
			"https://challenges.cloudflare.com",
		);
		expect(createFrameSources("local")).not.toContain(
			"https://challenges.cloudflare.com",
		);
	});

	it("allows only local Supabase stacks in safe local modes", () => {
		expect(createConnectSources("local")).toContain("http://127.0.0.1:54321");
		expect(createConnectSources("test")).toContain("http://127.0.0.1:54321");
		expect(createConnectSources("test")).toContain("ws://127.0.0.1:54321");
		expect(createConnectSources("test")).toContain("http://127.0.0.1:55321");
		expect(createConnectSources("test")).toContain(
			"https://images.openfoodfacts.org",
		);
		expect(createConnectSources("test")).not.toContain(
			"https://api.nal.usda.gov",
		);
		expect(createConnectSources("production")).not.toContain(
			"http://127.0.0.1:54321",
		);
		expect(createConnectSources("production")).not.toContain(
			"ws://127.0.0.1:54321",
		);
		expect(createConnectSources("rehearsal")).toContain(
			"http://127.0.0.1:58321",
		);
		expect(createConnectSources("rehearsal")).toContain("ws://127.0.0.1:58321");
		expect(createConnectSources("rehearsal")).not.toContain(
			"http://127.0.0.1:54321",
		);
	});

	it("allows local storage and the read-only product image host in test mode", () => {
		expect(createImageSources("test")).toContain("http://127.0.0.1:54321");
		expect(createImageSources("test")).toContain(
			"https://images.openfoodfacts.org",
		);
		expect(createImageSources("test")).not.toContain("https:");
		expect(createImageSources("production")).not.toContain(
			"http://127.0.0.1:54321",
		);
		expect(createImageSources("rehearsal")).toContain("http://127.0.0.1:58321");
		expect(createImageSources("rehearsal")).not.toContain(
			"http://127.0.0.1:54321",
		);
	});

	it.each(["local", "test", "rehearsal"])(
		"uses only the configured local services in %s",
		(mode) => {
			const environment = {
				PUBLIC_SUPABASE_URL: "http://127.0.0.1:58321",
				BLENDCALC_API_SUPABASE_URL: "http://127.0.0.1:59321",
			};
			expect(createConnectSources(mode, environment)).toEqual([
				"self",
				"http://127.0.0.1:58321",
				"ws://127.0.0.1:58321",
				"http://127.0.0.1:59321",
				"ws://127.0.0.1:59321",
				"https://images.openfoodfacts.org",
			]);
			expect(createImageSources(mode, environment)).toEqual([
				"self",
				"data:",
				"blob:",
				"http://127.0.0.1:58321",
				"https://images.openfoodfacts.org",
			]);
		},
	);

	it.each([
		"https://hosted.example.invalid",
		"http://localhost.example.invalid",
		"http://user:password@127.0.0.1:58321",
		"file:///tmp/service",
		"not-a-url",
	])("refuses unsafe local service %s", (value) => {
		expect(() =>
			createConnectSources("test", { BLENDCALC_API_SUPABASE_URL: value }),
		).toThrow("credential-free loopback");
		expect(() =>
			createImageSources("test", { PUBLIC_SUPABASE_URL: value }),
		).toThrow("credential-free loopback");
	});

	it("keeps hosted policy independent of local environment mappings", () => {
		expect(
			createConnectSources("production", {
				PUBLIC_SUPABASE_URL: "https://hosted.example.invalid",
			}),
		).toEqual(createConnectSources("production"));
	});

	it("detects test-database mode before Vite loads mode-specific env files", () => {
		expect(readViteMode([], { BLENDCALC_RUNTIME_ENVIRONMENT: "test" })).toBe(
			"test",
		);
	});

	it("fails closed when the configured runtime mode is invalid", () => {
		expect(() =>
			readViteMode([], { BLENDCALC_RUNTIME_ENVIRONMENT: "prodution" }),
		).toThrow("BLENDCALC_RUNTIME_ENVIRONMENT is invalid.");
	});

	it("isolates TEST generated environment modules from other application runtimes", () => {
		const outputDirectories = ["production", "test", "rehearsal"].map((mode) =>
			createSvelteKitOutputDirectory(mode),
		);
		expect(outputDirectories).toEqual([
			".svelte-kit",
			".svelte-kit-test",
			".svelte-kit-rehearsal",
		]);
		expect(new Set(outputDirectories).size).toBe(3);
		for (const mode of ["local", "staging", ""]) {
			expect(createSvelteKitOutputDirectory(mode)).toBe(".svelte-kit");
		}
	});

	it.each([
		{
			mode: "production",
			activeDirectory: ".svelte-kit",
			inactivePatterns: [
				"**/.svelte-kit-test/**",
				"**/.svelte-kit-rehearsal/**",
			],
		},
		{
			mode: "test",
			activeDirectory: ".svelte-kit-test",
			inactivePatterns: ["**/.svelte-kit/**", "**/.svelte-kit-rehearsal/**"],
		},
		{
			mode: "rehearsal",
			activeDirectory: ".svelte-kit-rehearsal",
			inactivePatterns: ["**/.svelte-kit/**", "**/.svelte-kit-test/**"],
		},
	])(
		"ignores other generated namespaces while preserving $mode hot updates",
		({ mode, activeDirectory, inactivePatterns }) => {
			const patterns = createInactiveSvelteKitOutputWatchPatterns(mode);
			expect(patterns).toEqual(inactivePatterns);
			expect(patterns).not.toContain(`**/${activeDirectory}/**`);
		},
	);

	it("runs validation commands through the hermetic test environment", () => {
		const packageMetadata = JSON.parse(
			readFileSync("package.json", "utf8"),
		) as {
			scripts: Record<string, string>;
		};

		for (const command of ["check", "check:watch", "test", "test:watch"]) {
			expect(packageMetadata.scripts[command]).toContain(
				"scripts/operations/environment/run_test_command.mjs",
			);
		}
	});
});
