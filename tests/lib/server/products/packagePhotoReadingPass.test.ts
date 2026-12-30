import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductSourceRequestTrace } from "$lib/server/products/sourceMetrics.server";

const mocks = vi.hoisted(() => ({
	apiKey: vi.fn(),
	mappings: vi.fn(),
	listStored: vi.fn(),
	save: vi.fn(),
	remove: vi.fn(),
	lookup: vi.fn(),
	download: vi.fn(),
	read: vi.fn(),
	reserve: vi.fn(),
	conflicts: vi.fn(),
	rows: { shared_products: [], food_image_assets: [] } as Record<
		string,
		Array<{ barcode: string | null }>
	>,
	queries: [] as Array<{ table: string; calls: Array<[string, unknown[]]> }>,
}));

vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({
		from: (table: string) => {
			const calls: Array<[string, unknown[]]> = [];
			mocks.queries.push({ table, calls });
			const builder: Record<string, unknown> = {
				then: (resolve: (value: unknown) => unknown) =>
					Promise.resolve({ data: mocks.rows[table] ?? [], error: null }).then(
						resolve,
					),
			};
			for (const method of ["select", "eq", "not", "order", "limit"]) {
				builder[method] = (...args: unknown[]) => {
					calls.push([method, args]);
					return builder;
				};
			}
			return builder;
		},
	}),
}));
vi.mock("$lib/server/ocr/modelReaderConfiguration.server", () => ({
	getModelReaderApiKey: mocks.apiKey,
}));
vi.mock("$lib/server/ocr/packagePhotoModelReader.server", () => ({
	readPackagePhotoWithModel: mocks.read,
}));
vi.mock("$lib/server/products/packagePhotoReadingConflicts.server", () => ({
	recordPackagePhotoNutrientConflicts: mocks.conflicts,
}));
vi.mock("$lib/server/products/packagePhotoReadings.server", () => ({
	listStoredPackagePhotoReadings: mocks.listStored,
	savePackagePhotoReading: mocks.save,
	deletePackagePhotoReadings: mocks.remove,
}));
vi.mock(
	"$lib/server/products/sources/openFoodFactsPackagePhotos.server",
	() => ({
		lookupOpenFoodFactsPackagePhotos: mocks.lookup,
		downloadOpenFoodFactsPhoto: mocks.download,
	}),
);
vi.mock("$lib/server/security/requestRateLimit.server", () => ({
	consumeRequestRateLimit: mocks.reserve,
}));
vi.mock("$lib/utils/food/ocr/nutritionLabelOcrMappings", () => ({
	readNutritionLabelOcrMappings: mocks.mappings,
}));

import {
	PACKAGE_PHOTO_READING_DAILY_POLICY,
	runPackagePhotoReadingPass,
} from "$lib/server/products/packagePhotoReadingPass.server";

type Role = "front" | "nutrition" | "ingredient";

const NOW = Date.parse("2026-12-30T06:15:00.000Z");
const barcode = (index: number) => String(index).padStart(14, "0");
const photoUrl = (code: string, role: Role, revision = 1) =>
	`https://images.openfoodfacts.org/images/products/${code}/${role}_en.${revision}.full.jpg`;
const allPhotos = (code: string) => ({
	front: photoUrl(code, "front"),
	nutrition: photoUrl(code, "nutrition"),
	ingredient: photoUrl(code, "ingredient"),
});
const facts = {
	front: {
		productName: "Oat bites",
		brand: "Reference Mill",
		packageQuantity: null,
		frontClaims: [],
	},
	nutrition: {
		basis: "100g",
		serving: null,
		nutrients: [
			{
				nutrientId: 1004,
				nutrientName: "Total lipid (fat)",
				value: 10,
				unitName: "G",
			},
		],
		notSignificantSourceOf: [],
	},
	ingredient: { ingredients: "Oats, salt", contains: [], mayContain: [] },
};
const stored = (
	code: string,
	role: Role,
	overrides: Record<string, unknown> = {},
) => ({
	barcode: code,
	role,
	imageUrl: photoUrl(code, role),
	readerVersion: "package-photo-v1",
	readAt: "2026-12-29T06:20:00.000Z",
	facts: facts[role],
	...overrides,
});
const storedReadings = (
	entries: Array<ReturnType<typeof stored>>,
): Map<string, Map<Role, ReturnType<typeof stored>>> => {
	const readings = new Map<string, Map<Role, ReturnType<typeof stored>>>();
	for (const entry of entries) {
		const byRole = readings.get(entry.barcode) ?? new Map();
		byRole.set(entry.role, entry);
		readings.set(entry.barcode, byRole);
	}
	return readings;
};

const run = (now: () => number = () => NOW) =>
	runPackagePhotoReadingPass({ now });

describe("package photo reading pass", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.rows.shared_products = [];
		mocks.rows.food_image_assets = [];
		mocks.queries.length = 0;
		mocks.apiKey.mockReturnValue("test-key");
		mocks.mappings.mockResolvedValue([{ alias: "total fat" }]);
		mocks.listStored.mockResolvedValue(new Map());
		mocks.save.mockResolvedValue(undefined);
		mocks.remove.mockResolvedValue(undefined);
		mocks.lookup.mockImplementation(async (code: string) => allPhotos(code));
		mocks.download.mockResolvedValue(new Uint8Array([1]));
		mocks.reserve.mockResolvedValue({ allowed: true });
		mocks.read.mockImplementation(async ({ role }: { role: Role }) => ({
			reading: { status: "read", facts: facts[role] },
			usage: { inputTokens: 1000, outputTokens: 50 },
		}));
		mocks.conflicts.mockResolvedValue(0);
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it("does nothing without a reader key", async () => {
		mocks.apiKey.mockReturnValue(null);

		await expect(run()).resolves.toMatchObject({
			candidates: 0,
			"reader-unavailable": 1,
		});
		expect(mocks.queries).toHaveLength(0);
		expect(mocks.lookup).not.toHaveBeenCalled();
	});

	it("reads every photo of products people looked up and compares catalog nutrition", async () => {
		const [catalogCode, imageCode] = [barcode(1), barcode(2)];
		mocks.rows.shared_products = [{ barcode: catalogCode }];
		mocks.rows.food_image_assets = [
			{ barcode: catalogCode },
			{ barcode: imageCode },
			{ barcode: null },
		];
		mocks.lookup.mockImplementation(async (code: string) =>
			code === catalogCode
				? allPhotos(code)
				: { front: photoUrl(code, "front"), nutrition: null, ingredient: null },
		);
		mocks.conflicts.mockResolvedValue(1);

		const summary = await run();

		expect(summary).toMatchObject({
			candidates: 2,
			"products-checked": 2,
			"photos-read": 4,
			"conflicts-opened": 1,
			"not-started": 0,
			"photos-not-started": 0,
		});
		expect(
			mocks.queries.find((query) => query.table === "food_image_assets")?.calls,
		).toEqual(
			expect.arrayContaining([
				["eq", ["source", "open-food-facts"]],
				["eq", ["image_role", "front"]],
				["eq", ["status", "active"]],
				["not", ["barcode", "is", null]],
			]),
		);
		expect(mocks.reserve).toHaveBeenCalledTimes(4);
		expect(mocks.reserve).toHaveBeenCalledWith({
			policy: PACKAGE_PHOTO_READING_DAILY_POLICY,
			subject: "app:package-photo-reading",
		});
		expect(mocks.read).toHaveBeenCalledWith(
			expect.objectContaining({ apiKey: "test-key", role: "nutrition" }),
		);
		expect(mocks.save).toHaveBeenCalledWith({
			barcode: catalogCode,
			role: "nutrition",
			imageUrl: photoUrl(catalogCode, "nutrition"),
			readerVersion: "package-photo-v1",
			reading: { status: "read", facts: facts.nutrition },
			readAt: "2026-12-30T06:15:00.000Z",
		});
		// Only a catalog product's nutrition reading goes to moderators.
		expect(mocks.conflicts).toHaveBeenCalledOnce();
		expect(mocks.conflicts).toHaveBeenCalledWith({
			barcode: catalogCode,
			imageUrl: photoUrl(catalogCode, "nutrition"),
			readerVersion: "package-photo-v1",
			facts: facts.nutrition,
			observedAt: "2026-12-30T06:15:00.000Z",
		});
	});

	it("checks never-read products first, then catalog products, then the longest-read", async () => {
		const [catalogOld, catalogNew, imageNew, imageOld, catalogRecent] = [
			barcode(1),
			barcode(2),
			barcode(3),
			barcode(4),
			barcode(5),
		];
		mocks.rows.shared_products = [
			{ barcode: catalogOld },
			{ barcode: catalogNew },
			{ barcode: catalogRecent },
		];
		mocks.rows.food_image_assets = [
			{ barcode: imageNew },
			{ barcode: imageOld },
		];
		mocks.listStored.mockResolvedValue(
			storedReadings([
				stored(catalogOld, "front", { readAt: "2026-12-01T06:20:00.000Z" }),
				stored(imageOld, "front", { readAt: "2026-11-01T06:20:00.000Z" }),
				stored(catalogRecent, "front", { readAt: "2026-12-25T06:20:00.000Z" }),
			]),
		);
		mocks.lookup.mockResolvedValue(null);

		const summary = await run();

		expect(mocks.lookup.mock.calls.map(([code]) => code)).toEqual([
			catalogNew,
			imageNew,
			catalogOld,
			catalogRecent,
			imageOld,
		]);
		expect(summary).toMatchObject({
			"products-checked": 5,
			"no-provider-product": 5,
		});
	});

	it("keeps current readings, compares current nutrition again and forgets removed photos", async () => {
		const code = barcode(1);
		mocks.rows.shared_products = [{ barcode: code }];
		mocks.listStored.mockResolvedValue(
			storedReadings([
				stored(code, "front"),
				stored(code, "nutrition"),
				stored(code, "ingredient"),
			]),
		);
		mocks.lookup.mockResolvedValue({ ...allPhotos(code), ingredient: null });

		const summary = await run();

		expect(mocks.download).not.toHaveBeenCalled();
		expect(mocks.read).not.toHaveBeenCalled();
		expect(mocks.remove).toHaveBeenCalledWith(code, ["ingredient"]);
		expect(mocks.conflicts).toHaveBeenCalledWith({
			barcode: code,
			imageUrl: photoUrl(code, "nutrition"),
			readerVersion: "package-photo-v1",
			facts: facts.nutrition,
			observedAt: "2026-12-29T06:20:00.000Z",
		});
		expect(summary).toMatchObject({
			"photos-current": 2,
			"photos-removed": 1,
			"photos-read": 0,
		});
	});

	it("reads a photo again when its address or the reader changes", async () => {
		const code = barcode(1);
		mocks.rows.food_image_assets = [{ barcode: code }];
		mocks.listStored.mockResolvedValue(
			storedReadings([
				stored(code, "front"),
				stored(code, "nutrition", { readerVersion: "package-photo-v0" }),
			]),
		);
		mocks.lookup.mockResolvedValue({
			front: photoUrl(code, "front", 2),
			nutrition: photoUrl(code, "nutrition"),
			ingredient: null,
		});

		await expect(run()).resolves.toMatchObject({ "photos-read": 2 });
		expect(mocks.download.mock.calls.map(([url]) => url)).toEqual([
			photoUrl(code, "front", 2),
			photoUrl(code, "nutrition"),
		]);
	});

	it("leaves nutrition photos for later while the label mappings are unavailable", async () => {
		mocks.rows.food_image_assets = [{ barcode: barcode(1) }];
		mocks.mappings.mockResolvedValue([]);

		await expect(run()).resolves.toMatchObject({ "photos-read": 2 });
		expect(mocks.read.mock.calls.map(([request]) => request.role)).toEqual([
			"front",
			"ingredient",
		]);
		expect(console.warn).toHaveBeenCalledWith(
			"[package photo reading] Label mappings unavailable",
			{ reason: "mappings-unavailable" },
		);
	});

	it("stops reading once the daily ceiling is spent", async () => {
		mocks.rows.food_image_assets = Array.from({ length: 6 }, (_, index) => ({
			barcode: barcode(index + 1),
		}));
		mocks.reserve.mockResolvedValue({ allowed: false });

		const summary = await run();

		expect(mocks.read).not.toHaveBeenCalled();
		expect(summary["reader-unavailable"]).toBeGreaterThanOrEqual(3);
		expect(summary["photos-read"]).toBe(0);
		expect(
			summary["photos-not-started"] + summary["not-started"],
		).toBeGreaterThan(0);
	});

	it("counts unreadable photos and failed reads, and keeps the unreadable result", async () => {
		const [first, second] = [barcode(1), barcode(2)];
		mocks.rows.shared_products = [{ barcode: first }, { barcode: second }];
		mocks.lookup.mockImplementation(async (code: string) =>
			code === first
				? allPhotos(code)
				: { front: photoUrl(code, "front"), nutrition: null, ingredient: null },
		);
		mocks.download.mockImplementation(async (url: string) => {
			if (url === photoUrl(first, "front")) throw new Error("download failed");
			return new Uint8Array([1]);
		});
		mocks.read.mockImplementation(async ({ role }: { role: Role }) => {
			if (role === "nutrition") throw new Error("model-reading-invalid");
			if (role === "ingredient") {
				return {
					reading: { status: "unreadable" },
					usage: { inputTokens: 1, outputTokens: 1 },
				};
			}
			throw new Error("service unavailable");
		});

		const summary = await run();

		expect(summary).toMatchObject({
			"read-failed": 2,
			"photos-unreadable": 1,
			"reader-unavailable": 1,
			"photos-read": 0,
		});
		expect(mocks.save).toHaveBeenCalledOnce();
		expect(mocks.save).toHaveBeenCalledWith(
			expect.objectContaining({
				barcode: first,
				role: "ingredient",
				reading: { status: "unreadable" },
			}),
		);
	});

	it("counts a product whose readings could not be stored and goes on", async () => {
		const [first, second] = [barcode(1), barcode(2)];
		mocks.rows.shared_products = [{ barcode: first }, { barcode: second }];
		mocks.save.mockImplementation(
			async ({ barcode: code }: { barcode: string }) => {
				if (code === first) throw new Error("storage down");
			},
		);

		const summary = await run();

		expect(summary.failed).toBe(1);
		expect(summary["photos-read"]).toBe(3);
		expect(console.warn).toHaveBeenCalledWith(
			"[package photo reading] Product not finished",
			{ reason: "storage-unavailable" },
		);
	});

	it("stops looking products up after repeated lookup failures", async () => {
		mocks.rows.food_image_assets = Array.from({ length: 8 }, (_, index) => ({
			barcode: barcode(index + 1),
		}));
		mocks.lookup.mockRejectedValue(new Error("provider down"));

		const summary = await run();

		expect(summary["lookup-failed"]).toBeGreaterThanOrEqual(3);
		expect(mocks.lookup.mock.calls.length).toBeLessThan(8);
		expect(summary["lookup-failed"] + summary["not-started"]).toBe(8);
		expect(summary["products-checked"]).toBe(0);
	});

	it("starts no product once its start budget is spent", async () => {
		mocks.rows.food_image_assets = Array.from({ length: 5 }, (_, index) => ({
			barcode: barcode(index + 1),
		}));
		let clock = NOW;
		mocks.lookup.mockImplementation(async () => {
			clock = NOW + 181_000;
			return null;
		});

		const summary = await run(() => clock);

		expect(summary).toMatchObject({
			"products-checked": 3,
			"not-started": 2,
		});
	});

	it("waits ten seconds after each lookup that needed a request", async () => {
		vi.useFakeTimers();
		mocks.rows.food_image_assets = [
			{ barcode: barcode(1) },
			{ barcode: barcode(2) },
		];
		mocks.lookup.mockImplementation(
			async (
				_code: string,
				{ trace }: { trace: ProductSourceRequestTrace },
			) => {
				trace.apiRequestCount += 1;
				return null;
			},
		);

		const settle = async (milliseconds: number) => {
			await vi.advanceTimersByTimeAsync(milliseconds);
			for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
		};

		const pass = run();
		await settle(0);
		expect(mocks.lookup).toHaveBeenCalledTimes(1);
		await settle(9_999);
		expect(mocks.lookup).toHaveBeenCalledTimes(1);
		await settle(1);
		expect(mocks.lookup).toHaveBeenCalledTimes(2);

		await expect(pass).resolves.toMatchObject({ "products-checked": 2 });
	});
});
