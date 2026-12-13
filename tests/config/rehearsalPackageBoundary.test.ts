import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type PackageMetadata = {
	scripts?: Record<string, string>;
};

const packageMetadata = JSON.parse(
	readFileSync("package.json", "utf8"),
) as PackageMetadata;

// Build the complete on-disk fixture inventory once, including uncommitted additions
// and excluding deleted files. Disk discovery is setup, not a timed assertion.
const packageImportInventory = execFileSync(
	"git",
	[
		"ls-files",
		"--cached",
		"--others",
		"--exclude-standard",
		"--",
		"rehearsal.config.mjs",
		"scripts",
		"infrastructure",
		"src",
		"tests",
	],
	{ encoding: "utf8" },
)
	.trim()
	.split("\n")
	.filter(
		(file) => /\.(?:cjs|js|mjs|ts|svelte)$/u.test(file) && existsSync(file),
	)
	.flatMap((file) => {
		const source = readFileSync(file, "utf8");
		if (!source.includes("@rehearsal-db/core")) return [];
		return [
			...source.matchAll(
				/(?:from\s+|import\s*\()\s*["'](@rehearsal-db\/core(?:\/[^"']*)?)["']/gu,
			),
		].map((match) => ({ file, entryPoint: match[1] }));
	});

describe("Rehearsal package consumer boundary", () => {
	it("preserves explicit hands-on lifecycle settings across package upgrades", async () => {
		for (const path of [
			"../../rehearsal.config.mjs",
			"../../infrastructure/rehearsal/publication/rehearsal.config.mjs",
		]) {
			const { default: configuration } = await import(
				new URL(path, import.meta.url).href
			);
			expect(configuration.lifecycle).toEqual({
				run: "keep-until-stop",
				open: "keep-until-stop",
			});
		}
	});

	it("imports only public package entry points", () => {
		const allowedPackageImports = new Set([
			"@rehearsal-db/core",
			"@rehearsal-db/core/baseline",
			"@rehearsal-db/core/baseline-builder",
			"@rehearsal-db/core/diagnostics",
			"@rehearsal-db/core/migrations",
			"@rehearsal-db/core/process-environment",
			"@rehearsal-db/core/schema",
			"@rehearsal-db/core/service-environment",
			"@rehearsal-db/core/source-access",
			"@rehearsal-db/core/privacy",
		]);
		for (const { file, entryPoint } of packageImportInventory) {
			expect(allowedPackageImports, `${file}: ${entryPoint}`).toContain(
				entryPoint,
			);
		}
	});

	it("delegates the argument-based lifecycle command directly to the package CLI", () => {
		expect(packageMetadata.scripts?.rehearsal).toBe("rehearsal");
	});

	it("uses declarations and public package-owned application orchestration", async () => {
		const { default: config } = await import("../../rehearsal.config.mjs");
		expect(config.application.startCommand).toContain(
			"node scripts/operations/environment/run_local_vite.mjs dev --mode rehearsal",
		);
		expect(config.application.proofCommand).toBe(
			"node scripts/operations/quality/prove_local_application.mjs",
		);
		expect(
			config.application.environmentVariables.BLENDCALC_API_SUPABASE_URL,
		).toBe("publication-api:SUPABASE_URL");
		expect(config.application.readiness.url).toBe("http://localhost:5175/auth");
		expect(config.dependentTargets).toHaveLength(1);
		expect(config.preparation.sourcePolicy).toBe(
			"infrastructure/rehearsal/application/source-access-policy.json",
		);
		const identity = JSON.parse(readFileSync(config.identityPolicy, "utf8"))
			.identities[0];
		expect(identity.matcher.emailEnvironmentVariable).toBe(
			"REHEARSAL_APPROVED_OWNER_EMAIL",
		);
		expect(identity.matcher.approvedEmailSha256).toMatch(/^[a-f0-9]{64}$/u);
		expect(identity.references).toHaveLength(69);
		expect(
			identity.references.find(
				(reference: { table: string; column: string }) =>
					reference.table === "food_compatibility_feedback" &&
					reference.column === "reviewed_by",
			).strategy,
		).toBe("preserve-audit");
		expect(identity.signupDefaults).toHaveLength(2);
		expect(identity.assets).toHaveLength(2);
		expect(identity.pathReferences).toHaveLength(5);
	});

	it("discovers the active config beside package.json", async () => {
		const { loadRehearsalConfig } = await import("@rehearsal-db/core");
		const loaded = await loadRehearsalConfig({ projectRoot: process.cwd() });
		expect(loaded).toMatchObject({
			configPath: join(process.cwd(), "rehearsal.config.mjs"),
		});
	});

	it("refuses to launch Rehearsal through the QA launcher before touching a database", () => {
		expect(() =>
			execFileSync(
				process.execPath,
				[
					"scripts/operations/environment/run_application_environment.mjs",
					"rehearsal",
				],
				{ encoding: "utf8", stdio: "pipe" },
			),
		).toThrow("The QA application launcher accepts only test");
	});
});
