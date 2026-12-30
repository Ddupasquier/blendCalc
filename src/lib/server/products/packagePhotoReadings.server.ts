import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import { normalizeBarcode } from "$lib/utils/barcode/barcode";
import {
	PACKAGE_PHOTO_ROLES,
	parsePackagePhotoFacts,
	type PackagePhotoFacts,
	type PackagePhotoReading,
	type PackagePhotoReadings,
	type PackagePhotoRole,
} from "$lib/utils/food/ocr/packagePhotoReading";

const READINGS_TABLE = "package_photo_readings";
/** Keeps one request's barcode list well inside the request line limit. */
const READINGS_BATCH_SIZE = 100;

export type StoredPackagePhotoReading = {
	[Role in PackagePhotoRole]: {
		barcode: string;
		role: Role;
		imageUrl: string;
		readerVersion: string;
		readAt: string;
		/** Null when the photo was unreadable or the stored facts do not fit their shape. */
		facts: PackagePhotoFacts[Role] | null;
	};
}[PackagePhotoRole];

type StoredReadingRow = {
	barcode: string;
	photo_role: string;
	image_url: string;
	reader_version: string;
	status: string;
	facts: unknown;
	read_at: string;
};

const isPackagePhotoRole = (value: string): value is PackagePhotoRole =>
	(PACKAGE_PHOTO_ROLES as readonly string[]).includes(value);

const toStoredReading = (
	row: StoredReadingRow,
): StoredPackagePhotoReading | null => {
	if (!isPackagePhotoRole(row.photo_role)) return null;
	const role = row.photo_role;
	return {
		barcode: row.barcode,
		role,
		imageUrl: row.image_url,
		readerVersion: row.reader_version,
		readAt: row.read_at,
		facts:
			row.status === "read" ? parsePackagePhotoFacts(role, row.facts) : null,
	} as StoredPackagePhotoReading;
};

/** The stored readings of the given products, by barcode and then by photo. */
export const listStoredPackagePhotoReadings = async (barcodes: string[]) => {
	const readings = new Map<
		string,
		Map<PackagePhotoRole, StoredPackagePhotoReading>
	>();
	const distinctBarcodes = [...new Set(barcodes)];
	for (
		let offset = 0;
		offset < distinctBarcodes.length;
		offset += READINGS_BATCH_SIZE
	) {
		const { data, error } = await getSupabaseAdminClient()
			.from(READINGS_TABLE)
			.select(
				"barcode,photo_role,image_url,reader_version,status,facts,read_at",
			)
			.in(
				"barcode",
				distinctBarcodes.slice(offset, offset + READINGS_BATCH_SIZE),
			);
		if (error) throw error;
		for (const row of data ?? []) {
			const reading = toStoredReading(row);
			if (!reading) continue;
			const byRole = readings.get(reading.barcode) ?? new Map();
			byRole.set(reading.role, reading);
			readings.set(reading.barcode, byRole);
		}
	}
	return readings;
};

/** Replaces the stored reading of one photo of a product. */
export const savePackagePhotoReading = async ({
	barcode,
	role,
	imageUrl,
	readerVersion,
	reading,
	readAt,
}: {
	barcode: string;
	role: PackagePhotoRole;
	imageUrl: string;
	readerVersion: string;
	reading: PackagePhotoReading;
	readAt: string;
}) => {
	const { error } = await getSupabaseAdminClient()
		.from(READINGS_TABLE)
		.upsert(
			{
				barcode,
				photo_role: role,
				image_url: imageUrl,
				reader_version: readerVersion,
				status: reading.status,
				facts: reading.status === "read" ? reading.facts : {},
				read_at: readAt,
			},
			{ onConflict: "barcode,photo_role" },
		);
	if (error) throw error;
};

/** Removes the readings of photos the provider no longer keeps. */
export const deletePackagePhotoReadings = async (
	barcode: string,
	roles: PackagePhotoRole[],
) => {
	if (!roles.length) return;
	const { error } = await getSupabaseAdminClient()
		.from(READINGS_TABLE)
		.delete()
		.eq("barcode", barcode)
		.in("photo_role", roles);
	if (error) throw error;
};

/**
 * What the stored photo readings show for one scanned barcode, or null when there is
 * nothing to offer. A reading only suggests values for the person to check, so a read
 * failure leaves the scan as it was.
 */
export const readPackagePhotoReadingsForScan = async (
	barcode: string,
): Promise<PackagePhotoReadings | null> => {
	const canonicalBarcode = normalizeBarcode(barcode);
	if (!canonicalBarcode) return null;
	try {
		const byRole = (
			await listStoredPackagePhotoReadings([canonicalBarcode])
		).get(canonicalBarcode);
		const readings: PackagePhotoReadings = {};
		for (const reading of byRole?.values() ?? []) {
			if (reading.facts) {
				Object.assign(readings, { [reading.role]: reading.facts });
			}
		}
		return Object.keys(readings).length ? readings : null;
	} catch {
		console.warn("[package photo readings] Stored readings unavailable", {
			reason: "readings-unavailable",
		});
		return null;
	}
};
