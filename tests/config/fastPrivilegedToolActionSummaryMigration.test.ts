import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationsDirectory = resolve("supabase/migrations");
const fastSummaryMigrationName =
	"20261211001500_fast_privileged_tool_action_summary.sql";
const previousBodyMigrationName =
	"20260812100000_preserve_api_v1_attribution_metadata.sql";
const renameMigrationName =
	"20260830220000_qualitative_nutrient_label_evidence.sql";
const previousViewMigrationName =
	"20261014203000_product_review_fingerprint_evaluation.sql";
const numericEvidenceHeader =
	"create or replace function public.blendcalc_api_v1_product_readiness_reasons_numeric_evidence(";
const previousHeader =
	"create or replace function public.blendcalc_api_v1_product_readiness_reasons(";
const viewHeader =
	"create or replace view public.catalog_health_actionable_issue_occurrences";
const bodyStart = "as $function_body$\n";
const bodyEnd = "\n$function_body$;";

const previousFieldCheck = [
	"\tif exists (",
	"\t\tselect 1",
	"\t\tfrom public.shared_product_field_provenance provenance",
	"\t\tjoin public.shared_product_observations observation on observation.id = provenance.observation_id",
	"\t\twhere provenance.shared_product_id = v_product.id and provenance.selected",
	"\t\t\tand (",
	"\t\t\t\tnullif(btrim(observation.source_reference), '') is null",
	"\t\t\t\tor not public.blendcalc_api_v1_source_attribution_is_complete(",
	"\t\t\t\t\tobservation.source, observation.source_reference",
	"\t\t\t\t)",
	"\t\t\t)",
	"\t) then",
	"",
].join("\n");
const distinctFieldCheck = [
	"\t-- Attribution completeness depends only on the source and reference pair, so",
	"\t-- evaluate it once per distinct pair instead of once per selected field. The",
	"\t-- materialized CTE keeps the planner from pushing the check beneath the distinct.",
	"\tif exists (",
	"\t\twith source_pair as materialized (",
	"\t\t\tselect distinct observation.source, observation.source_reference",
	"\t\t\tfrom public.shared_product_field_provenance provenance",
	"\t\t\tjoin public.shared_product_observations observation on observation.id = provenance.observation_id",
	"\t\t\twhere provenance.shared_product_id = v_product.id and provenance.selected",
	"\t\t)",
	"\t\tselect 1",
	"\t\tfrom source_pair",
	"\t\twhere nullif(btrim(source_pair.source_reference), '') is null",
	"\t\t\tor not public.blendcalc_api_v1_source_attribution_is_complete(",
	"\t\t\t\tsource_pair.source, source_pair.source_reference",
	"\t\t\t)",
	"\t) then",
	"",
].join("\n");
const previousNutrientCheck = [
	"\t\tif exists (",
	"\t\t\tselect 1 from public.food_nutrients nutrient",
	"\t\t\twhere nutrient.shared_product_id = v_product.id and (",
	"\t\t\t\tnullif(btrim(nutrient.source_reference), '') is null",
	"\t\t\t\tor nullif(btrim(nutrient.confidence), '') is null",
	"\t\t\t\tor not public.blendcalc_api_v1_source_attribution_is_complete(nutrient.source, nutrient.source_reference)",
	"\t\t\t)",
	"\t\t) then v_reasons := array_append(v_reasons, 'nutrient_source_not_redistributable'); end if;",
	"",
].join("\n");
const distinctNutrientCheck = [
	"\t\t-- Row-level reference and confidence checks stay per nutrient; attribution",
	"\t\t-- completeness is evaluated once per distinct source and reference pair behind",
	"\t\t-- a materialized CTE so the planner cannot push the check beneath the distinct.",
	"\t\tif exists (",
	"\t\t\tselect 1 from public.food_nutrients nutrient",
	"\t\t\twhere nutrient.shared_product_id = v_product.id and (",
	"\t\t\t\tnullif(btrim(nutrient.source_reference), '') is null",
	"\t\t\t\tor nullif(btrim(nutrient.confidence), '') is null",
	"\t\t\t)",
	"\t\t) or exists (",
	"\t\t\twith source_pair as materialized (",
	"\t\t\t\tselect distinct nutrient.source, nutrient.source_reference",
	"\t\t\t\tfrom public.food_nutrients nutrient",
	"\t\t\t\twhere nutrient.shared_product_id = v_product.id",
	"\t\t\t)",
	"\t\t\tselect 1",
	"\t\t\tfrom source_pair",
	"\t\t\twhere not public.blendcalc_api_v1_source_attribution_is_complete(source_pair.source, source_pair.source_reference)",
	"\t\t) then v_reasons := array_append(v_reasons, 'nutrient_source_not_redistributable'); end if;",
	"",
].join("\n");

const readMigration = (name: string) =>
	readFileSync(resolve(migrationsDirectory, name), "utf8");

const extractBody = (source: string, header: string) => {
	const headerIndex = source.indexOf(header);
	expect(headerIndex).toBeGreaterThan(-1);
	const start = source.indexOf(bodyStart, headerIndex);
	const end = source.indexOf(bodyEnd, start);
	expect(start).toBeGreaterThan(headerIndex);
	expect(end).toBeGreaterThan(start);
	return source.slice(start + bodyStart.length, end);
};

const extractView = (source: string) => {
	const start = source.indexOf(viewHeader);
	const end = source.indexOf(";\n", start);
	expect(start).toBeGreaterThan(-1);
	expect(end).toBeGreaterThan(start);
	return source.slice(start, end + 1);
};

const definingMigrations = (header: string) =>
	readdirSync(migrationsDirectory)
		.filter((name) => name.endsWith(".sql"))
		.sort()
		.filter((name) => readMigration(name).includes(header));

describe("fast privileged tool action summary migration", () => {
	const migration = readMigration(fastSummaryMigrationName);
	const body = extractBody(migration, numericEvidenceHeader);

	it("evaluates source attribution once per distinct pair behind materialized fences", () => {
		expect(body).toContain(distinctFieldCheck);
		expect(body).toContain(distinctNutrientCheck);
		expect(body.match(/with source_pair as materialized/g)).toHaveLength(2);
		expect(
			body.match(/public\.blendcalc_api_v1_source_attribution_is_complete\(/g),
		).toHaveLength(3);
	});

	it("keeps every other readiness statement identical to the previous definition", () => {
		const restored = body
			.replace(distinctFieldCheck, previousFieldCheck)
			.replace(distinctNutrientCheck, previousNutrientCheck);
		expect(restored).toBe(
			extractBody(readMigration(previousBodyMigrationName), previousHeader),
		);
	});

	it("replaces the renamed numeric-evidence layer without redefining the wrapper", () => {
		expect(definingMigrations(numericEvidenceHeader)).toEqual([
			fastSummaryMigrationName,
		]);
		expect(definingMigrations(previousHeader).at(-1)).toBe(
			previousBodyMigrationName,
		);
		expect(readMigration(renameMigrationName)).toContain(
			"rename to blendcalc_api_v1_product_readiness_reasons_numeric_evidence;",
		);
		expect(renameMigrationName > previousBodyMigrationName).toBe(true);
	});

	it("computes each disposed product's fingerprints once per query", () => {
		const view = extractView(migration);
		expect(view).toContain("with (security_invoker = true)");
		expect(view).toContain("publication_fingerprints as materialized (");
		expect(view).toContain("diagnostic_fingerprints as materialized (");
		expect(view).toContain(
			"private.catalog_health_product_issue_fingerprint(disposed.shared_product_id)",
		);
		expect(view).toContain(
			"private.catalog_health_product_diagnostic_fingerprint(disposed.shared_product_id)",
		);
		expect(view).not.toMatch(/lateral/i);
		expect(view).toContain(
			"left join accepted on accepted.shared_product_id = occurrence.shared_product_id",
		);
		expect(migration).toContain(
			"comment on view public.catalog_health_actionable_issue_occurrences is",
		);
	});

	it("replaces the newest actionable view definition in the migration chain", () => {
		expect(definingMigrations(viewHeader).slice(-2)).toEqual([
			previousViewMigrationName,
			fastSummaryMigrationName,
		]);
	});
});
