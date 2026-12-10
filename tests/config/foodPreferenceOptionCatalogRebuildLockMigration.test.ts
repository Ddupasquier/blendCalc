import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationsDirectory = resolve("supabase/migrations");
const lockMigrationName =
	"20261210223000_lock_food_preference_option_catalog_rebuild.sql";
const previousDefinitionMigrationName =
	"20260729150000_complete_food_compatibility_policy.sql";
const functionHeader =
	"create or replace function public.rebuild_food_preference_option_catalog()";
const lockStatement =
	"\tperform pg_advisory_xact_lock(hashtext('public.food_preference_option_catalog'));\n";
const lockBlock =
	/\n(\t-- [^\n]*\n)+\tperform pg_advisory_xact_lock\(hashtext\('public\.food_preference_option_catalog'\)\);\n\n/;

const readMigration = (name: string) =>
	readFileSync(resolve(migrationsDirectory, name), "utf8");

const extractDefinition = (source: string) => {
	const start = source.indexOf(functionHeader);
	const end = source.indexOf("\n$$;", start);
	expect(start).toBeGreaterThan(-1);
	expect(end).toBeGreaterThan(start);
	return source.slice(start, end + "\n$$;".length);
};

describe("food preference option catalog rebuild lock migration", () => {
	it("takes the transaction-level advisory lock before clearing the catalog", () => {
		const definition = extractDefinition(readMigration(lockMigrationName));
		const lockIndex = definition.indexOf(lockStatement);
		expect(lockIndex).toBeGreaterThan(definition.indexOf("\nbegin\n"));
		expect(lockIndex).toBeLessThan(
			definition.indexOf("delete from public.food_preference_option_catalog"),
		);
	});

	it("keeps the catalog query identical to the previous definition", () => {
		const withoutLock = extractDefinition(
			readMigration(lockMigrationName),
		).replace(lockBlock, "\n");
		expect(withoutLock).toBe(
			extractDefinition(readMigration(previousDefinitionMigrationName)),
		);
	});

	it("replaces the newest definition in the migration chain", () => {
		const definingMigrations = readdirSync(migrationsDirectory)
			.filter((name) => name.endsWith(".sql"))
			.sort()
			.filter((name) => readMigration(name).includes(functionHeader));
		expect(definingMigrations.slice(-2)).toEqual([
			previousDefinitionMigrationName,
			lockMigrationName,
		]);
	});
});
