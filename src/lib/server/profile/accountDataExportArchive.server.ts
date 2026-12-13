import { crc32, deflateRawSync } from "node:zlib";

export type ZipArchiveEntry = {
	/** Path inside the archive, with forward slashes. */
	name: string;
	content: string | Uint8Array;
};

const LOCAL_FILE_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_DIRECTORY_HEADER_SIGNATURE = 0x02014b50;
const END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;
const ZIP_VERSION_DEFLATE = 20;
const UTF8_FILE_NAME_FLAG = 0x0800;
const DEFLATE_COMPRESSION_METHOD = 8;
const ZIP32_MAXIMUM_SIZE_BYTES = 0xffffffff;
const ZIP32_MAXIMUM_ENTRY_COUNT = 0xffff;

/** MS-DOS date and time fields, in UTC so the same input yields the same bytes. */
const toDosDateTime = (date: Date) => ({
	time:
		(date.getUTCHours() << 11) |
		(date.getUTCMinutes() << 5) |
		Math.floor(date.getUTCSeconds() / 2),
	date:
		((Math.max(date.getUTCFullYear(), 1980) - 1980) << 9) |
		((date.getUTCMonth() + 1) << 5) |
		date.getUTCDate(),
});

/**
 * Builds a deflate-compressed ZIP archive in memory. It covers the small exports this
 * domain produces: no ZIP64, no encryption and no streaming.
 */
export const createZipArchive = (
	entries: ZipArchiveEntry[],
	modifiedAt: Date,
): Buffer => {
	if (entries.length > ZIP32_MAXIMUM_ENTRY_COUNT) {
		throw new Error("The archive has too many entries for a ZIP32 file.");
	}
	const { time, date } = toDosDateTime(modifiedAt);
	const localParts: Buffer[] = [];
	const centralParts: Buffer[] = [];
	let offset = 0;

	for (const entry of entries) {
		const name = Buffer.from(entry.name, "utf8");
		const content =
			typeof entry.content === "string"
				? Buffer.from(entry.content, "utf8")
				: Buffer.from(entry.content);
		const compressed = deflateRawSync(content);
		if (
			content.length > ZIP32_MAXIMUM_SIZE_BYTES ||
			compressed.length > ZIP32_MAXIMUM_SIZE_BYTES
		) {
			throw new Error(`${entry.name} is too large for a ZIP32 archive.`);
		}
		const checksum = crc32(content);

		const localHeader = Buffer.alloc(30);
		localHeader.writeUInt32LE(LOCAL_FILE_HEADER_SIGNATURE, 0);
		localHeader.writeUInt16LE(ZIP_VERSION_DEFLATE, 4);
		localHeader.writeUInt16LE(UTF8_FILE_NAME_FLAG, 6);
		localHeader.writeUInt16LE(DEFLATE_COMPRESSION_METHOD, 8);
		localHeader.writeUInt16LE(time, 10);
		localHeader.writeUInt16LE(date, 12);
		localHeader.writeUInt32LE(checksum, 14);
		localHeader.writeUInt32LE(compressed.length, 18);
		localHeader.writeUInt32LE(content.length, 22);
		localHeader.writeUInt16LE(name.length, 26);
		localHeader.writeUInt16LE(0, 28);

		const centralHeader = Buffer.alloc(46);
		centralHeader.writeUInt32LE(CENTRAL_DIRECTORY_HEADER_SIGNATURE, 0);
		centralHeader.writeUInt16LE(ZIP_VERSION_DEFLATE, 4);
		centralHeader.writeUInt16LE(ZIP_VERSION_DEFLATE, 6);
		centralHeader.writeUInt16LE(UTF8_FILE_NAME_FLAG, 8);
		centralHeader.writeUInt16LE(DEFLATE_COMPRESSION_METHOD, 10);
		centralHeader.writeUInt16LE(time, 12);
		centralHeader.writeUInt16LE(date, 14);
		centralHeader.writeUInt32LE(checksum, 16);
		centralHeader.writeUInt32LE(compressed.length, 20);
		centralHeader.writeUInt32LE(content.length, 24);
		centralHeader.writeUInt16LE(name.length, 28);
		// Extra field, comment, disk number and file attributes stay zero.
		centralHeader.writeUInt32LE(offset, 42);

		localParts.push(localHeader, name, compressed);
		centralParts.push(centralHeader, name);
		offset += localHeader.length + name.length + compressed.length;
	}

	const centralDirectory = Buffer.concat(centralParts);
	if (
		offset > ZIP32_MAXIMUM_SIZE_BYTES ||
		centralDirectory.length > ZIP32_MAXIMUM_SIZE_BYTES
	) {
		throw new Error("The archive is too large for a ZIP32 file.");
	}
	const end = Buffer.alloc(22);
	end.writeUInt32LE(END_OF_CENTRAL_DIRECTORY_SIGNATURE, 0);
	end.writeUInt16LE(entries.length, 8);
	end.writeUInt16LE(entries.length, 10);
	end.writeUInt32LE(centralDirectory.length, 12);
	end.writeUInt32LE(offset, 16);

	return Buffer.concat([...localParts, centralDirectory, end]);
};
