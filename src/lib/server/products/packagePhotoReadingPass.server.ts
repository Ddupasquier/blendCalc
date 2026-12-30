import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import { getModelReaderApiKey } from "$lib/server/ocr/modelReaderConfiguration.server";
import { readPackagePhotoWithModel } from "$lib/server/ocr/packagePhotoModelReader.server";
import { recordPackagePhotoNutrientConflicts } from "$lib/server/products/packagePhotoReadingConflicts.server";
import {
	deletePackagePhotoReadings,
	listStoredPackagePhotoReadings,
	savePackagePhotoReading,
	type StoredPackagePhotoReading,
} from "$lib/server/products/packagePhotoReadings.server";
import {
	downloadOpenFoodFactsPhoto,
	lookupOpenFoodFactsPackagePhotos,
	type OpenFoodFactsPackagePhotos,
} from "$lib/server/products/sources/openFoodFactsPackagePhotos.server";
import { createProductSourceRequestTrace } from "$lib/server/products/sourceMetrics.server";
import {
	consumeRequestRateLimit,
	type RequestRateLimitPolicy,
} from "$lib/server/security/requestRateLimit.server";
import type { NutritionLabelOcrMapping } from "$lib/utils/food/ocr/nutritionLabelOcr";
import { readNutritionLabelOcrMappings } from "$lib/utils/food/ocr/nutritionLabelOcrMappings";
import {
	PACKAGE_PHOTO_READER_VERSION,
	PACKAGE_PHOTO_ROLES,
	type PackageNutritionFacts,
	type PackagePhotoRole,
} from "$lib/utils/food/ocr/packagePhotoReading";

/**
 * Photos read a day for the whole app. At about a twentieth of a cent a photo this caps
 * the cost near eight cents a day.
 */
export const PACKAGE_PHOTO_READING_DAILY_POLICY: RequestRateLimitPolicy = {
	scope: "package-photo-reading:model:daily",
	limit: 150,
	windowSeconds: 24 * 60 * 60,
};
const PACKAGE_PHOTO_READING_SUBJECT = "app:package-photo-reading";
/** Bounds each candidate query; the pass reaches only as many as time allows. */
const CANDIDATE_QUERY_LIMIT = 1000;
const PASS_CONCURRENCY = 3;
/**
 * The route may run for five minutes. A photo still downloading or being read here is
 * stopped and read on a later night, which leaves time to write what was read.
 */
const PASS_TIME_LIMIT_MILLISECONDS = 270_000;
/** No product starts after this, so most of those started finish before the limit. */
const PASS_START_BUDGET_MILLISECONDS = 180_000;
/**
 * No photo starts once this many came back unavailable (the daily ceiling is spent or
 * the model keeps failing), or once this many lookups failed.
 */
const PASS_UNAVAILABLE_STOP_COUNT = 3;
/**
 * Open Food Facts allows the whole app 12 product requests a minute. The pass waits
 * this long after each lookup that needed a request, so it takes half at most and
 * people's scans keep the rest; a lookup answered from the cache costs nothing.
 */
const LOOKUP_SPACING_MILLISECONDS = 10_000;
/** Open Food Facts can send a photo very slowly, so the whole download has a limit. */
const PHOTO_DOWNLOAD_MILLISECONDS = 60_000;

type Candidate = { barcode: string; inCatalog: boolean };

export type PackagePhotoReadingPassSummary = {
	candidates: number;
	"products-checked": number;
	"no-provider-product": number;
	"lookup-failed": number;
	"photos-read": number;
	"photos-unreadable": number;
	"photos-current": number;
	"photos-removed": number;
	"reader-unavailable": number;
	"read-failed": number;
	"stopped-at-time-limit": number;
	"conflicts-opened": number;
	failed: number;
	/** Photos of checked products left for a later night once the pass stopped. */
	"photos-not-started": number;
	/** Products the pass did not reach. */
	"not-started": number;
};

const createSummary = (candidates: number): PackagePhotoReadingPassSummary => ({
	candidates,
	"products-checked": 0,
	"no-provider-product": 0,
	"lookup-failed": 0,
	"photos-read": 0,
	"photos-unreadable": 0,
	"photos-current": 0,
	"photos-removed": 0,
	"reader-unavailable": 0,
	"read-failed": 0,
	"stopped-at-time-limit": 0,
	"conflicts-opened": 0,
	failed: 0,
	"photos-not-started": 0,
	"not-started": 0,
});

/**
 * Products people have looked up: active catalog products, and products whose Open
 * Food Facts front photo the app keeps. Never-read products come first, catalog
 * products next, then those read longest ago.
 */
const listCandidates = async (
	storedReadings: (
		barcodes: string[],
	) => Promise<Map<string, Map<PackagePhotoRole, StoredPackagePhotoReading>>>,
) => {
	const admin = getSupabaseAdminClient();
	const [catalogResult, imageResult] = await Promise.all([
		admin
			.from("shared_products")
			.select("barcode")
			.eq("status", "active")
			.order("updated_at", { ascending: false })
			.limit(CANDIDATE_QUERY_LIMIT),
		admin
			.from("food_image_assets")
			.select("barcode")
			.eq("source", "open-food-facts")
			.eq("image_role", "front")
			.eq("status", "active")
			.not("barcode", "is", null)
			.order("updated_at", { ascending: false })
			.limit(CANDIDATE_QUERY_LIMIT),
	]);
	if (catalogResult.error) throw catalogResult.error;
	if (imageResult.error) throw imageResult.error;

	const candidates = new Map<string, Candidate>();
	for (const { barcode } of catalogResult.data ?? []) {
		candidates.set(barcode, { barcode, inCatalog: true });
	}
	for (const { barcode } of imageResult.data ?? []) {
		if (barcode && !candidates.has(barcode)) {
			candidates.set(barcode, { barcode, inCatalog: false });
		}
	}
	const readings = await storedReadings([...candidates.keys()]);
	const oldestReadAt = (barcode: string) => {
		const times = [...(readings.get(barcode)?.values() ?? [])].map((reading) =>
			Date.parse(reading.readAt),
		);
		return times.length ? Math.min(...times) : null;
	};
	const ordered = [...candidates.values()].sort((left, right) => {
		const leftReadAt = oldestReadAt(left.barcode);
		const rightReadAt = oldestReadAt(right.barcode);
		if ((leftReadAt === null) !== (rightReadAt === null)) {
			return leftReadAt === null ? -1 : 1;
		}
		if (left.inCatalog !== right.inCatalog) return left.inCatalog ? -1 : 1;
		return (leftReadAt ?? 0) - (rightReadAt ?? 0);
	});
	return { candidates: ordered, readings };
};

/** Resolves after `milliseconds`, or at once when `signal` aborts. */
const wait = (milliseconds: number, signal: AbortSignal) =>
	new Promise<void>((resolve) => {
		if (signal.aborted) return resolve();
		const timer = setTimeout(done, milliseconds);
		function done() {
			clearTimeout(timer);
			signal.removeEventListener("abort", done);
			resolve();
		}
		signal.addEventListener("abort", done, { once: true });
	});

/**
 * Runs lookups one at a time, waiting after each one that needed a request. A lookup
 * still waiting when the pass stops is skipped and answers undefined.
 */
const createPacedLookup = (signal: AbortSignal, shouldStop: () => boolean) => {
	let queue = Promise.resolve();
	return (barcode: string) => {
		const lookup = queue.then(async () => {
			if (shouldStop()) return { photos: undefined, requested: false };
			const trace = createProductSourceRequestTrace();
			try {
				return {
					photos: await lookupOpenFoodFactsPackagePhotos(barcode, { trace }),
					requested: trace.apiRequestCount > 0,
				};
			} catch (error) {
				throw Object.assign(new Error("package-photo-lookup-failed"), {
					cause: error,
					requested: trace.apiRequestCount > 0,
				});
			}
		});
		queue = lookup.then(
			({ requested }) =>
				requested ? wait(LOOKUP_SPACING_MILLISECONDS, signal) : undefined,
			(error: { requested?: boolean }) =>
				error.requested ? wait(LOOKUP_SPACING_MILLISECONDS, signal) : undefined,
		);
		return lookup.then(({ photos }) => photos);
	};
};

const reservePhotoReading = async () => {
	try {
		const result = await consumeRequestRateLimit({
			policy: PACKAGE_PHOTO_READING_DAILY_POLICY,
			subject: PACKAGE_PHOTO_READING_SUBJECT,
		});
		return result.allowed;
	} catch {
		console.warn("[package photo reading] Daily ceiling unavailable", {
			reason: "ceiling-unavailable",
		});
		return false;
	}
};

/**
 * The nightly pass over package photos: for each product people looked up, it reads
 * the front, nutrition-label and ingredients photos Open Food Facts keeps and stores
 * what they show, for later scans to suggest. A photo is read again only when its
 * address or the reader version changes. Nutrition readings of catalog products open
 * moderator conflicts where they clearly disagree. Nothing is read during a scan.
 */
export const runPackagePhotoReadingPass = async ({
	now = Date.now,
}: { now?: () => number } = {}): Promise<PackagePhotoReadingPassSummary> => {
	const apiKey = getModelReaderApiKey();
	if (!apiKey) {
		return { ...createSummary(0), "reader-unavailable": 1 };
	}
	const startedAt = now();
	const timeLimit = new AbortController();
	const timeLimitTimer = setTimeout(
		() => timeLimit.abort(),
		PASS_TIME_LIMIT_MILLISECONDS,
	);
	try {
		const [{ candidates, readings }, mappings] = await Promise.all([
			listCandidates(listStoredPackagePhotoReadings),
			readNutritionLabelOcrMappings(getSupabaseAdminClient()),
		]);
		const nutritionMappings: NutritionLabelOcrMapping[] | null =
			mappings?.length ? mappings : null;
		if (!nutritionMappings) {
			console.warn("[package photo reading] Label mappings unavailable", {
				reason: "mappings-unavailable",
			});
		}
		const summary = createSummary(candidates.length);
		let nextIndex = 0;

		const shouldStop = () =>
			timeLimit.signal.aborted ||
			summary["reader-unavailable"] >= PASS_UNAVAILABLE_STOP_COUNT ||
			summary["lookup-failed"] >= PASS_UNAVAILABLE_STOP_COUNT;
		const lookUpPhotos = createPacedLookup(timeLimit.signal, shouldStop);

		const readPhoto = async (
			candidate: Candidate,
			role: PackagePhotoRole,
			imageUrl: string,
		) => {
			let imageBytes: Uint8Array;
			try {
				imageBytes = await downloadOpenFoodFactsPhoto(
					imageUrl,
					AbortSignal.any([
						timeLimit.signal,
						AbortSignal.timeout(PHOTO_DOWNLOAD_MILLISECONDS),
					]),
				);
			} catch {
				summary[
					timeLimit.signal.aborted ? "stopped-at-time-limit" : "read-failed"
				] += 1;
				return;
			}
			if (shouldStop()) {
				summary["photos-not-started"] += 1;
				return;
			}
			if (!(await reservePhotoReading())) {
				summary["reader-unavailable"] += 1;
				return;
			}
			let result: Awaited<ReturnType<typeof readPackagePhotoWithModel>>;
			try {
				result = await readPackagePhotoWithModel({
					apiKey,
					imageBytes,
					role,
					mappings: nutritionMappings ?? [],
					signal: timeLimit.signal,
				});
			} catch (error) {
				if (timeLimit.signal.aborted) {
					summary["stopped-at-time-limit"] += 1;
				} else if (
					error instanceof Error &&
					error.message === "model-reading-invalid"
				) {
					summary["read-failed"] += 1;
				} else {
					summary["reader-unavailable"] += 1;
				}
				return;
			}
			const readAt = new Date(now()).toISOString();
			await savePackagePhotoReading({
				barcode: candidate.barcode,
				role,
				imageUrl,
				readerVersion: PACKAGE_PHOTO_READER_VERSION,
				reading: result.reading,
				readAt,
			});
			if (result.reading.status === "unreadable") {
				summary["photos-unreadable"] += 1;
				return;
			}
			summary["photos-read"] += 1;
			if (candidate.inCatalog && role === "nutrition") {
				// The nutrition reader answers with nutrition facts.
				await recordConflicts(
					candidate,
					imageUrl,
					result.reading.facts as PackageNutritionFacts,
					readAt,
				);
			}
		};

		/** Compares every nutrition reading each night, so a changed catalog value is too. */
		const recordConflicts = async (
			candidate: Candidate,
			imageUrl: string,
			facts: PackageNutritionFacts,
			observedAt: string,
		) => {
			try {
				summary["conflicts-opened"] +=
					await recordPackagePhotoNutrientConflicts({
						barcode: candidate.barcode,
						imageUrl,
						readerVersion: PACKAGE_PHOTO_READER_VERSION,
						facts,
						observedAt,
					});
			} catch {
				console.warn("[package photo reading] Conflicts not recorded", {
					reason: "conflicts-unavailable",
				});
			}
		};

		const checkProduct = async (
			candidate: Candidate,
			photos: OpenFoodFactsPackagePhotos,
		) => {
			const stored = readings.get(candidate.barcode);
			const removedRoles = PACKAGE_PHOTO_ROLES.filter(
				(role) => !photos[role] && stored?.has(role),
			);
			if (removedRoles.length) {
				await deletePackagePhotoReadings(candidate.barcode, removedRoles);
				summary["photos-removed"] += removedRoles.length;
			}
			for (const role of PACKAGE_PHOTO_ROLES) {
				const imageUrl = photos[role];
				if (!imageUrl) continue;
				const reading = stored?.get(role);
				if (
					reading?.imageUrl === imageUrl &&
					reading.readerVersion === PACKAGE_PHOTO_READER_VERSION
				) {
					summary["photos-current"] += 1;
					if (
						candidate.inCatalog &&
						reading.role === "nutrition" &&
						reading.facts
					) {
						await recordConflicts(
							candidate,
							imageUrl,
							reading.facts,
							reading.readAt,
						);
					}
					continue;
				}
				// Without the approved label mappings no nutrient could be named.
				if (role === "nutrition" && !nutritionMappings) continue;
				if (shouldStop()) {
					summary["photos-not-started"] += 1;
					continue;
				}
				await readPhoto(candidate, role, imageUrl);
			}
		};

		const checkNextProducts = async () => {
			while (nextIndex < candidates.length) {
				if (
					shouldStop() ||
					now() - startedAt > PASS_START_BUDGET_MILLISECONDS
				) {
					return;
				}
				const candidate = candidates[nextIndex];
				nextIndex += 1;
				let photos: OpenFoodFactsPackagePhotos | null | undefined;
				try {
					photos = await lookUpPhotos(candidate.barcode);
				} catch {
					summary["lookup-failed"] += 1;
					continue;
				}
				if (photos === undefined) {
					// The pass stopped while this lookup waited its turn.
					summary["not-started"] += 1;
					continue;
				}
				summary["products-checked"] += 1;
				if (!photos) {
					summary["no-provider-product"] += 1;
					continue;
				}
				try {
					await checkProduct(candidate, photos);
				} catch {
					// A stored reading could not be written or removed; the next night retries.
					summary.failed += 1;
					console.warn("[package photo reading] Product not finished", {
						reason: "storage-unavailable",
					});
				}
			}
		};

		await Promise.all(
			Array.from({ length: PASS_CONCURRENCY }, () => checkNextProducts()),
		);
		summary["not-started"] += candidates.length - nextIndex;
		return summary;
	} finally {
		clearTimeout(timeLimitTimer);
		// Ends the spacing wait after the last lookup, which nothing still needs.
		timeLimit.abort();
	}
};
