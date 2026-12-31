import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
	resolve(
		"supabase/migrations/20260829090000_provider_cache_observability.sql",
	),
	"utf8",
);

describe("provider cache observability migration", () => {
	it("adds privacy-safe cache outcomes and bounded maintenance", () => {
		expect(migration).toContain("cache_miss_count bigint");
		expect(migration).toContain("stale_fallback_count bigint");
		expect(migration).toContain("coalesced_request_count bigint");
		expect(migration).toContain("cleanup_expired_product_api_cache");
		expect(migration).toContain("limit p_limit");
		expect(migration).not.toContain("user_id");
	});
});
