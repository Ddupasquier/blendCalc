import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	queries: [] as Array<{ table: string; calls: Array<[string, unknown[]]> }>,
	results: [] as unknown[],
}));

vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({
		from: (table: string) => {
			const calls: Array<[string, unknown[]]> = [];
			mocks.queries.push({ table, calls });
			const result = mocks.results.shift() ?? { data: null, error: null };
			const builder: Record<string, unknown> = {
				then: (
					resolve: (value: unknown) => unknown,
					reject: (reason: unknown) => unknown,
				) => Promise.resolve(result).then(resolve, reject),
			};
			for (const method of ["select", "upsert", "delete", "eq", "in"]) {
				builder[method] = (...args: unknown[]) => {
					calls.push([method, args]);
					return builder;
				};
			}
			return builder;
		},
	}),
}));

import {
	deletePackagePhotoReadings,
	listStoredPackagePhotoReadings,
	readPackagePhotoReadingsForScan,
	savePackagePhotoReading,
} from "$lib/server/products/packagePhotoReadings.server";

const BARCODE = "04006381333931";
const frontFacts = {
	productName: "Tomato soup",
	brand: "Reference Kitchen",
	packageQuantity: null,
	frontClaims: [],
};
const row = (overrides: Record<string, unknown> = {}) => ({
	barcode: BARCODE,
	photo_role: "front",
	image_url: "https://images.openfoodfacts.org/images/products/front.full.jpg",
	reader_version: "package-photo-v1",
	status: "read",
	facts: frontFacts,
	read_at: "2026-12-30T06:20:00.000Z",
	...overrides,
});

describe("package photo readings store", () => {
	beforeEach(() => {
		mocks.queries.length = 0;
		mocks.results.length = 0;
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("lists stored readings by barcode and photo in bounded batches", async () => {
		const barcodes = Array.from({ length: 150 }, (_, index) =>
			String(index).padStart(14, "0"),
		);
		mocks.results.push(
			{
				data: [
					row(),
					row({ photo_role: "nutrition", status: "unreadable", facts: {} }),
					row({ photo_role: "label" }),
					row({ photo_role: "ingredient", facts: { ingredients: 5 } }),
				],
				error: null,
			},
			{ data: [], error: null },
		);

		const readings = await listStoredPackagePhotoReadings([
			...barcodes,
			barcodes[0],
		]);

		expect(mocks.queries.map((query) => query.table)).toEqual([
			"package_photo_readings",
			"package_photo_readings",
		]);
		const batchSizes = mocks.queries.map(
			(query) =>
				(query.calls.find(([method]) => method === "in")?.[1][1] as string[])
					.length,
		);
		expect(batchSizes).toEqual([100, 50]);
		const byRole = readings.get(BARCODE);
		expect([...(byRole?.keys() ?? [])]).toEqual([
			"front",
			"nutrition",
			"ingredient",
		]);
		expect(byRole?.get("front")).toEqual({
			barcode: BARCODE,
			role: "front",
			imageUrl: row().image_url,
			readerVersion: "package-photo-v1",
			readAt: "2026-12-30T06:20:00.000Z",
			facts: frontFacts,
		});
		// An unreadable photo and damaged facts both leave nothing to use.
		expect(byRole?.get("nutrition")?.facts).toBeNull();
		expect(byRole?.get("ingredient")?.facts).toBeNull();
	});

	it("replaces one photo's reading, storing no facts for an unreadable photo", async () => {
		mocks.results.push(
			{ data: null, error: null },
			{ data: null, error: null },
		);

		await savePackagePhotoReading({
			barcode: BARCODE,
			role: "front",
			imageUrl: row().image_url,
			readerVersion: "package-photo-v1",
			reading: { status: "read", facts: frontFacts },
			readAt: "2026-12-30T06:20:00.000Z",
		});
		await savePackagePhotoReading({
			barcode: BARCODE,
			role: "nutrition",
			imageUrl: row().image_url,
			readerVersion: "package-photo-v1",
			reading: { status: "unreadable" },
			readAt: "2026-12-30T06:20:00.000Z",
		});

		expect(mocks.queries[0].calls).toEqual([
			[
				"upsert",
				[
					{
						barcode: BARCODE,
						photo_role: "front",
						image_url: row().image_url,
						reader_version: "package-photo-v1",
						status: "read",
						facts: frontFacts,
						read_at: "2026-12-30T06:20:00.000Z",
					},
					{ onConflict: "barcode,photo_role" },
				],
			],
		]);
		expect(mocks.queries[1].calls[0][1][0]).toMatchObject({
			status: "unreadable",
			facts: {},
		});
	});

	it("removes only the named photos' readings and skips an empty request", async () => {
		await deletePackagePhotoReadings(BARCODE, []);
		expect(mocks.queries).toHaveLength(0);

		await deletePackagePhotoReadings(BARCODE, ["front", "ingredient"]);
		expect(mocks.queries[0].calls).toEqual([
			["delete", []],
			["eq", ["barcode", BARCODE]],
			["in", ["photo_role", ["front", "ingredient"]]],
		]);
	});

	it("passes up a storage failure", async () => {
		mocks.results.push({ data: null, error: new Error("storage down") });

		await expect(
			deletePackagePhotoReadings(BARCODE, ["front"]),
		).rejects.toThrow("storage down");
	});

	it("gives a scan the usable facts by photo under the canonical barcode", async () => {
		mocks.results.push({
			data: [
				row(),
				row({ photo_role: "nutrition", status: "unreadable", facts: {} }),
			],
			error: null,
		});

		await expect(
			readPackagePhotoReadingsForScan("4006381333931"),
		).resolves.toEqual({ front: frontFacts });
		expect(mocks.queries[0].calls).toContainEqual([
			"in",
			["barcode", [BARCODE]],
		]);
	});

	it("leaves a scan as it was when there is nothing to offer or storage fails", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		await expect(readPackagePhotoReadingsForScan("123")).resolves.toBeNull();
		expect(mocks.queries).toHaveLength(0);

		mocks.results.push({ data: [], error: null });
		await expect(readPackagePhotoReadingsForScan(BARCODE)).resolves.toBeNull();

		mocks.results.push({ data: null, error: new Error("storage down") });
		await expect(readPackagePhotoReadingsForScan(BARCODE)).resolves.toBeNull();
		expect(warn).toHaveBeenCalledWith(
			"[package photo readings] Stored readings unavailable",
			{ reason: "readings-unavailable" },
		);
	});
});
