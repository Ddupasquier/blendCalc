import { crc32, inflateRawSync } from "node:zlib";

export type ReadZipEntry = {
	name: string;
	content: Buffer;
	modifiedAt: { time: number; date: number };
};

const END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;
const CENTRAL_DIRECTORY_HEADER_SIGNATURE = 0x02014b50;
const LOCAL_FILE_HEADER_SIGNATURE = 0x04034b50;
const STORED_METHOD = 0;
const DEFLATE_METHOD = 8;

/**
 * Reads a ZIP32 archive through its central directory and checks every entry's size
 * and CRC, so tests fail on a malformed archive rather than on missing content.
 */
export const readZipArchive = (archive: Buffer): ReadZipEntry[] => {
	let endOffset = archive.length - 22;
	while (
		endOffset >= 0 &&
		archive.readUInt32LE(endOffset) !== END_OF_CENTRAL_DIRECTORY_SIGNATURE
	) {
		endOffset -= 1;
	}
	if (endOffset < 0) throw new Error("No end-of-central-directory record.");
	const entryCount = archive.readUInt16LE(endOffset + 10);
	let offset = archive.readUInt32LE(endOffset + 16);
	const entries: ReadZipEntry[] = [];

	for (let index = 0; index < entryCount; index += 1) {
		if (archive.readUInt32LE(offset) !== CENTRAL_DIRECTORY_HEADER_SIGNATURE) {
			throw new Error(`Central directory entry ${index} is malformed.`);
		}
		const method = archive.readUInt16LE(offset + 10);
		const time = archive.readUInt16LE(offset + 12);
		const date = archive.readUInt16LE(offset + 14);
		const checksum = archive.readUInt32LE(offset + 16);
		const compressedSize = archive.readUInt32LE(offset + 20);
		const size = archive.readUInt32LE(offset + 24);
		const nameLength = archive.readUInt16LE(offset + 28);
		const extraLength = archive.readUInt16LE(offset + 30);
		const commentLength = archive.readUInt16LE(offset + 32);
		const localOffset = archive.readUInt32LE(offset + 42);
		const name = archive
			.subarray(offset + 46, offset + 46 + nameLength)
			.toString("utf8");

		if (archive.readUInt32LE(localOffset) !== LOCAL_FILE_HEADER_SIGNATURE) {
			throw new Error(`${name} has no local file header.`);
		}
		const dataOffset =
			localOffset +
			30 +
			archive.readUInt16LE(localOffset + 26) +
			archive.readUInt16LE(localOffset + 28);
		const stored = archive.subarray(dataOffset, dataOffset + compressedSize);
		const content =
			method === DEFLATE_METHOD
				? inflateRawSync(stored)
				: method === STORED_METHOD
					? Buffer.from(stored)
					: null;
		if (!content) throw new Error(`${name} uses unsupported method ${method}.`);
		if (content.length !== size) throw new Error(`${name} has the wrong size.`);
		if (crc32(content) !== checksum) throw new Error(`${name} fails its CRC.`);

		entries.push({ name, content, modifiedAt: { time, date } });
		offset += 46 + nameLength + extraLength + commentLength;
	}
	return entries;
};
