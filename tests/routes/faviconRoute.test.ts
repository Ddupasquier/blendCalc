import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { APP_FAVICON_URL } from "$lib/config/brand";
import { GET } from "../../src/routes/favicon.ico/+server";

describe("favicon route", () => {
	it("serves the blendCalc icon for conventional browser requests", async () => {
		const response = GET();
		const body = await response.text();

		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toContain("image/svg+xml");
		expect(body).toContain("<title>blendCalc</title>");
		expect(body).not.toContain("svelte-logo");
	});

	it("versions the icon address by the icon's bytes, so browsers replace a cached icon", () => {
		const digest = createHash("sha256")
			.update(readFileSync("src/lib/assets/favicon.svg"))
			.digest("hex");

		expect(APP_FAVICON_URL).toBe(`/favicon.ico?v=${digest.slice(0, 8)}`);
	});

	it("uses the blendCalc favicon for browser tabs", () => {
		const layout = readFileSync("src/routes/+layout.svelte", "utf8");

		expect(layout).not.toContain(
			'import favicon from "$lib/assets/favicon.svg";',
		);
		expect(layout).toContain(
			'<link rel="icon" type="image/svg+xml" sizes="any" href={APP_FAVICON_URL} />',
		);
		expect(layout).toContain(
			'<link rel="shortcut icon" href={APP_FAVICON_URL} />',
		);
	});
});
