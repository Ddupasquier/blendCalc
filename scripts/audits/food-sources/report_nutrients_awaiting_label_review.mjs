/**
 * Purpose: List the nutrients that a USDA or Open Food Facts record added under the
 * provider's own wording and that still wait for a reviewed label name
 * (`nutrient_definitions.label_reviewed` false), with how many stored values and shared
 * products use each one. Mix leaves these nutrients out of search and goals until a
 * forward migration gives them a label name and marks them reviewed.
 * This script is read-only and does not write database rows or local output files. It
 * prints counts only, never a private food.
 * Run: `npm run nutrients:label-review`
 * JSON: `npm run nutrients:label-review -- --json`
 */

import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";

config({ path: ".env.moderation.local", quiet: true });

const supabaseUrl = process.env.PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const jsonOutput = process.argv.includes("--json");
// Bounds the shared-product read per nutrient; a larger count is reported as a minimum.
const sharedProductReadLimit = 1000;

if (!supabaseUrl || !serviceRoleKey) {
	throw new Error(
		"PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.",
	);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
	auth: {
		autoRefreshToken: false,
		detectSessionInUrl: false,
		persistSession: false,
	},
	realtime: { transport: WebSocket },
});

const readResult = async (label, request) => {
	const result = await request;
	if (result.error) throw new Error(`${label}: ${result.error.message}`);
	return result;
};

const { data: waitingDefinitions } = await readResult(
	"nutrient definitions",
	supabase
		.from("nutrient_definitions")
		.select(
			"nutrient_id, nutrient_name, nutrient_number, default_unit_name, created_at",
		)
		.eq("label_reviewed", false)
		.order("created_at", { ascending: true }),
);

const nutrients = [];
for (const definition of waitingDefinitions ?? []) {
	const { count: storedValues } = await readResult(
		`stored values for nutrient ${definition.nutrient_id}`,
		supabase
			.from("food_nutrients")
			.select("id", { count: "exact", head: true })
			.eq("nutrient_id", definition.nutrient_id),
	);
	const { data: sharedRows } = await readResult(
		`shared products for nutrient ${definition.nutrient_id}`,
		supabase
			.from("food_nutrients")
			.select("shared_product_id, source")
			.eq("nutrient_id", definition.nutrient_id)
			.not("shared_product_id", "is", null)
			.limit(sharedProductReadLimit),
	);
	const sharedProducts = new Set(
		(sharedRows ?? []).map((row) => row.shared_product_id),
	);
	nutrients.push({
		nutrientId: definition.nutrient_id,
		providerName: definition.nutrient_name,
		nutrientNumber: definition.nutrient_number,
		unit: definition.default_unit_name,
		addedAt: definition.created_at,
		storedValues: storedValues ?? 0,
		sharedProducts: sharedProducts.size,
		sharedProductsAtLeast: (sharedRows ?? []).length === sharedProductReadLimit,
		sources: [...new Set((sharedRows ?? []).map((row) => row.source))].sort(),
	});
}

if (jsonOutput) {
	console.log(
		JSON.stringify({ waiting: nutrients.length, nutrients }, null, 2),
	);
} else if (nutrients.length === 0) {
	console.log("No nutrients are waiting for a label name.");
} else {
	console.log(`Nutrients waiting for a label name: ${nutrients.length}`);
	for (const nutrient of nutrients) {
		const number = nutrient.nutrientNumber
			? ` · number ${nutrient.nutrientNumber}`
			: "";
		const products = `${nutrient.sharedProductsAtLeast ? "at least " : ""}${nutrient.sharedProducts}`;
		const sources =
			nutrient.sources.length > 0
				? ` · from ${nutrient.sources.join(", ")}`
				: "";
		console.log(
			`\n  ${nutrient.providerName} (nutrient ${nutrient.nutrientId}${number}, ${nutrient.unit}), added ${nutrient.addedAt.slice(0, 10)}`,
		);
		console.log(
			`    ${nutrient.storedValues} stored values · ${products} shared products${sources}`,
		);
	}
	console.log(
		"\nGive each one a label name with a forward migration that sets label_reviewed to true.",
	);
}
