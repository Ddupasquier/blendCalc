import { describe, expect, it } from "vitest";
import { createZipArchive } from "$lib/server/profile/accountDataExportArchive.server";
import { readZipArchive } from "../../../fixtures/zipArchive";

describe("account data export archive", () => {
	it("round-trips text and binary entries with valid sizes and CRCs", () => {
		const image = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 1, 2]);
		const archive = createZipArchive(
			[
				{ name: "README.txt", content: "Café smoothies\r\n" },
				{ name: "account-data.json", content: JSON.stringify({ a: 1 }) },
				{ name: "profile-image.png", content: image },
			],
			new Date("2026-12-12T18:30:44.000Z"),
		);

		const entries = readZipArchive(archive);
		expect(entries.map((entry) => entry.name)).toEqual([
			"README.txt",
			"account-data.json",
			"profile-image.png",
		]);
		expect(entries[0].content.toString("utf8")).toBe("Café smoothies\r\n");
		expect(JSON.parse(entries[1].content.toString("utf8"))).toEqual({ a: 1 });
		expect([...entries[2].content]).toEqual([...image]);
	});

	it("stamps entries with the export time in MS-DOS UTC fields", () => {
		const [entry] = readZipArchive(
			createZipArchive(
				[{ name: "a.txt", content: "a" }],
				new Date("2026-12-12T18:30:44.000Z"),
			),
		);
		expect(entry.modifiedAt).toEqual({
			time: (18 << 11) | (30 << 5) | 22,
			date: ((2026 - 1980) << 9) | (12 << 5) | 12,
		});
	});

	it("produces a valid empty archive", () => {
		expect(readZipArchive(createZipArchive([], new Date()))).toEqual([]);
	});
});
