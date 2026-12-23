import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_ISSUE_CODES } from "$lib/utils/errors/appIssues";

const migration = readFileSync(
	"supabase/migrations/20260726173000_app_issue_codes.sql",
	"utf8",
);
const correctiveMigration = readFileSync(
	"supabase/migrations/20260726180000_ingredient_evidence_only_compatibility.sql",
	"utf8",
);
const genericFoodMetadataMigration = readFileSync(
	"supabase/migrations/20260726200000_authoritative_generic_food_metadata.sql",
	"utf8",
);
const securityMigration = readFileSync(
	"supabase/migrations/20260729180000_security_least_privilege_and_rate_limits.sql",
	"utf8",
);
const mfaIssueCodeMigration = readFileSync(
	"supabase/migrations/20260811150000_register_mfa_required_issue_code.sql",
	"utf8",
);
const publicationConcernMigration = readFileSync(
	"supabase/migrations/20260812110000_api_publication_corrections_and_holds.sql",
	"utf8",
);
const guestProductIssueCodesMigration = readFileSync(
	"supabase/migrations/20261128182000_guest_product_issue_codes.sql",
	"utf8",
);
const accountDataExportIssueCodesMigration = readFileSync(
	"supabase/migrations/20261213051552_register_account_data_export_issue_codes.sql",
	"utf8",
);
const nutritionPlausibilityIssueCodesMigration = readFileSync(
	"supabase/migrations/20261222110000_refuse_impossible_nutrition.sql",
	"utf8",
);
const retiredIssueCodes = ["FOOD_IDENTITY_CONFIRMED", "FOOD_IDENTITY_POSSIBLE"];

describe("application issue code migration", () => {
	it("keeps the database registry synchronized with the application catalog", () => {
		const migrationCodes = new Set(
			[
				...migration.matchAll(/\('([A-Z][A-Z0-9_]*)', '(?:error|warning)'/g),
			].map((match) => match[1]),
		);

		for (const retiredCode of retiredIssueCodes) {
			migrationCodes.delete(retiredCode);
			expect(correctiveMigration).toContain(`'${retiredCode}'`);
		}
		expect(genericFoodMetadataMigration).toContain("'FOOD_INTRINSIC_ALLERGEN'");
		migrationCodes.add("FOOD_INTRINSIC_ALLERGEN");
		for (const match of securityMigration.matchAll(
			/'([A-Z][A-Z0-9_]*)',\s*'error',\s*'request'/g,
		)) {
			migrationCodes.add(match[1]);
		}
		expect(mfaIssueCodeMigration).toContain("'MFA_REQUIRED'");
		migrationCodes.add("MFA_REQUIRED");
		for (const code of [
			"PUBLICATION_CONCERN_INVALID",
			"PUBLICATION_CONCERN_FAILED",
		]) {
			expect(publicationConcernMigration).toContain(`'${code}'`);
			migrationCodes.add(code);
		}
		for (const registrationMigration of [
			guestProductIssueCodesMigration,
			accountDataExportIssueCodesMigration,
			nutritionPlausibilityIssueCodesMigration,
		]) {
			for (const match of registrationMigration.matchAll(
				/\('([A-Z][A-Z0-9_]*)', '(?:error|warning)'/g,
			)) {
				migrationCodes.add(match[1]);
			}
		}

		expect([...migrationCodes].sort()).toEqual([...APP_ISSUE_CODES].sort());
	});

	it("stores machine-readable codes instead of nutrient UI sentences", () => {
		expect(migration).toContain(
			"add constraint nutrient_relationship_rules_issue_code_fkey",
		);
		expect(migration).toContain("drop column message");
		expect(migration).toContain(
			"compatibility_rule_conflicts_warning_code_fkey",
		);
	});

	it("keeps the code registry private from browser clients", () => {
		expect(migration).toContain(
			"revoke all on table public.app_issue_codes from public, anon, authenticated",
		);
		expect(migration).toContain(
			"grant all on table public.app_issue_codes to service_role",
		);
	});
});
