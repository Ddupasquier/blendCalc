import { afterEach, describe, expect, it } from "vitest";
import {
	chmodSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import {
	assertSafeLocalApplicationEnvironment,
	createCleanProcessEnvironment,
	createSafeLocalApplicationEnvironment,
} from "../../scripts/lib/environment/runtime_environment.mjs";
import {
	parseSupabaseStatusEnvironment,
	runLocalCommand,
} from "../../scripts/lib/environment/local_supabase.mjs";
import {
	productionDevelopmentEnvironmentKeys,
	readProductionDevelopmentEnvironment,
} from "../../scripts/lib/environment/production_development.mjs";
import { loadEnvironmentFile } from "../../scripts/lib/environment/environment_files.mjs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const fixtureRoots = [];
afterEach(() => {
	for (const root of fixtureRoots.splice(0))
		rmSync(root, { recursive: true, force: true });
});

const applicationSupabase = {
	apiUrl: "http://127.0.0.1:54321",
	publishableKey: "local-publishable",
	serviceRoleKey: "local-service-role",
};
const blendCalcAPISupabase = {
	apiUrl: "http://127.0.0.1:55321",
	publishableKey: "api-local-publishable",
	serviceRoleKey: "api-local-service-role",
};

describe("script runtime environments", () => {
	it("loads only the owner-protected production-development allowlist", () => {
		const repositoryRoot = mkdtempSync(join(tmpdir(), "blendcalc-prod-dev-"));
		fixtureRoots.push(repositoryRoot);
		const path = join(repositoryRoot, ".env");
		const values = Object.fromEntries(
			productionDevelopmentEnvironmentKeys.map((key) => [key, ""]),
		);
		Object.assign(values, {
			PUBLIC_SUPABASE_URL: "https://wbqsnipoiqjzppjuawpn.supabase.co",
			PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publishable",
			SUPABASE_SERVICE_ROLE_KEY: "service-role",
			BLENDCALC_API_SUPABASE_URL: "https://smmiqvjctelnuzxbzdar.supabase.co",
			BLENDCALC_API_SUPABASE_SERVICE_ROLE_KEY: "api-service-role",
			BLENDCALC_API_READ_MODE: "isolated",
		});
		writeFileSync(
			path,
			Object.entries(values)
				.map(([key, value]) => `${key}=${value}`)
				.join("\n"),
			{ mode: 0o600 },
		);

		const environment = readProductionDevelopmentEnvironment({
			repositoryRoot,
		});
		expect(environment).toMatchObject({
			BLENDCALC_RUNTIME_ENVIRONMENT: "production",
			PUBLIC_SITE_URL: "http://localhost:5173",
			PUBLIC_SUPABASE_URL: "https://wbqsnipoiqjzppjuawpn.supabase.co",
			BLENDCALC_API_READ_MODE: "isolated",
		});
		expect(environment).not.toHaveProperty(
			"SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET",
		);

		chmodSync(path, 0o644);
		expect(() =>
			readProductionDevelopmentEnvironment({ repositoryRoot }),
		).toThrow("owner-only");
	});

	it("drops ambient credentials and keeps only explicitly approved process values", () => {
		const environment = createCleanProcessEnvironment({
			inheritedEnvironment: {
				HOME: "/safe/home",
				PATH: "/safe/bin",
				RESEND_API_KEY: "must-not-survive",
				SUPABASE_ACCESS_TOKEN: "must-not-survive",
				PLAYWRIGHT_WORKERS: "2",
			},
			passthroughKeys: ["PLAYWRIGHT_WORKERS"],
		});
		expect(environment).toEqual({
			HOME: "/safe/home",
			PATH: "/safe/bin",
			PLAYWRIGHT_WORKERS: "2",
		});
	});

	it("constructs an isolated local application environment", () => {
		const environment = createSafeLocalApplicationEnvironment({
			runtimeEnvironment: "test",
			applicationUrl: "http://localhost:5174",
			applicationSupabase,
			blendCalcAPISupabase,
			inheritedEnvironment: {
				PATH: "/safe/bin",
				FDC_API_KEY: "must-not-survive",
			},
		});
		expect(environment).toMatchObject({
			BLENDCALC_RUNTIME_ENVIRONMENT: "test",
			BLENDCALC_API_READ_MODE: "isolated",
			PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
			BLENDCALC_API_SUPABASE_URL: "http://127.0.0.1:55321",
		});
		expect(environment).not.toHaveProperty("BLENDCALC_DISABLE_VITE_ENV_FILES");
		expect(environment).not.toHaveProperty("FDC_API_KEY");
		expect(environment.BLENDCALC_LOCAL_QA_AUTHENTICATOR_CACHE_DIRECTORY).toBe(
			join(process.cwd(), ".cache", "local-qa-authenticators"),
		);
	});

	it("does not allow caller additions to replace its local runtime boundary", () => {
		const environment = createSafeLocalApplicationEnvironment({
			runtimeEnvironment: "test",
			applicationUrl: "http://localhost:5174",
			applicationSupabase,
			blendCalcAPISupabase,
			additionalEnvironment: {
				BLENDCALC_LOCAL_QA_AUTHENTICATOR_CACHE_DIRECTORY: "/foreign/cache",
				BLENDCALC_RUNTIME_ENVIRONMENT: "production",
				PUBLIC_SUPABASE_URL: "https://example.supabase.co",
				BLENDCALC_API_READ_MODE: "source",
			},
		});
		expect(environment).toMatchObject({
			BLENDCALC_RUNTIME_ENVIRONMENT: "test",
			PUBLIC_SUPABASE_URL: applicationSupabase.apiUrl,
			BLENDCALC_API_READ_MODE: "isolated",
		});
		expect(environment.BLENDCALC_LOCAL_QA_AUTHENTICATOR_CACHE_DIRECTORY).toBe(
			join(process.cwd(), ".cache", "local-qa-authenticators"),
		);
	});

	it("rejects hosted targets and side-effect credentials", () => {
		expect(() =>
			assertSafeLocalApplicationEnvironment({
				BLENDCALC_RUNTIME_ENVIRONMENT: "local",
				PUBLIC_SITE_URL: "http://localhost:5173",
				PUBLIC_SUPABASE_URL: "https://example.supabase.co",
				BLENDCALC_API_SUPABASE_URL: "http://127.0.0.1:55321",
				BLENDCALC_API_READ_MODE: "isolated",
			}),
		).toThrow("PUBLIC_SUPABASE_URL must use a loopback URL");
		expect(() =>
			assertSafeLocalApplicationEnvironment({
				BLENDCALC_RUNTIME_ENVIRONMENT: "local",
				PUBLIC_SITE_URL: "http://localhost:5173",
				PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
				BLENDCALC_API_SUPABASE_URL: "http://127.0.0.1:55321",
				BLENDCALC_API_READ_MODE: "isolated",
				RESEND_API_KEY: "forbidden",
			}),
		).toThrow("RESEND_API_KEY is forbidden");
	});

	it("parses quoted Supabase status values without exposing unrelated output", () => {
		expect(
			parseSupabaseStatusEnvironment(
				'API_URL="http://127.0.0.1:54321"\nANON_KEY="local-key"\nStopped services: [x]\n',
			),
		).toEqual({
			API_URL: "http://127.0.0.1:54321",
			ANON_KEY: "local-key",
		});
	});

	it("keeps Rehearsal on isolated ports with local TOTP enrollment enabled", () => {
		const config = readFileSync(
			"infrastructure/rehearsal/application/supabase/config.toml",
			"utf8",
		);
		expect(config).toContain('project_id = "blendcalc-rehearsal-native"');
		expect(config).toContain("port = 58321");
		expect(config).toContain("port = 58322");
		expect(config).toContain('site_url = "http://localhost:5175"');
		expect(config).toContain("[auth.hook.custom_access_token]");
		expect(config).toContain(
			'uri = "pg-functions://postgres/public/custom_access_token_hook"',
		);
		expect(config).toMatch(
			/\[auth\.mfa\.totp\][\s\S]*enroll_enabled = true[\s\S]*verify_enabled = true/u,
		);
		expect(config).toContain("enable_signup = true");
		expect(config).toMatch(
			/\[auth\.external\.google\][\s\S]*enabled = true[\s\S]*SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID[\s\S]*SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET/u,
		);
		expect(config).toContain(
			'redirect_uri = "http://127.0.0.1:58321/auth/v1/callback"',
		);
	});

	it("stops and reports a local command that runs past its time limit", () => {
		const startedAt = Date.now();
		expect(() =>
			runLocalCommand(
				process.execPath,
				["-e", "setTimeout(() => {}, 30_000)"],
				{
					timeoutMs: 1_000,
				},
			),
		).toThrow("did not finish within 1 s and was stopped");
		expect(Date.now() - startedAt).toBeLessThan(10_000);
	});
});

describe("named environment files", () => {
	const fixtureKeys = ["BLENDCALC_ENV_FILE_SET", "BLENDCALC_ENV_FILE_NEW"];
	afterEach(() => {
		for (const key of fixtureKeys) delete process.env[key];
	});
	const createFixtureDirectory = () => {
		const root = mkdtempSync(join(tmpdir(), "blendcalc-env-file-"));
		fixtureRoots.push(root);
		return root;
	};
	const writeFixture = () => {
		const path = join(createFixtureDirectory(), ".env.fixture.local");
		writeFileSync(
			path,
			'BLENDCALC_ENV_FILE_SET=from-file\nBLENDCALC_ENV_FILE_NEW="quoted # kept"\n',
		);
		return path;
	};

	it("adds a named file's values and keeps the ones the shell already set", () => {
		process.env.BLENDCALC_ENV_FILE_SET = "from-shell";
		expect(loadEnvironmentFile(writeFixture())).toBe(true);
		expect(process.env.BLENDCALC_ENV_FILE_SET).toBe("from-shell");
		expect(process.env.BLENDCALC_ENV_FILE_NEW).toBe("quoted # kept");
	});

	it("replaces values the shell already set only when asked", () => {
		process.env.BLENDCALC_ENV_FILE_SET = "from-shell";
		expect(loadEnvironmentFile(writeFixture(), { override: true })).toBe(true);
		expect(process.env.BLENDCALC_ENV_FILE_SET).toBe("from-file");
	});

	it("skips a missing file without changing the environment", () => {
		const missing = join(createFixtureDirectory(), ".env.missing.local");
		expect(loadEnvironmentFile(missing)).toBe(false);
		expect(process.env.BLENDCALC_ENV_FILE_NEW).toBeUndefined();
	});
});
