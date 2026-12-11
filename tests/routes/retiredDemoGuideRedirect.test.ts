import { describe, expect, it } from "vitest";
import { load } from "../../src/routes/demo/+page.server";

describe("retired /demo guide address", () => {
	it("redirects permanently to the canonical homemade recipe nutrition guide", () => {
		let thrown: unknown;
		try {
			load({} as never);
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toMatchObject({
			status: 308,
			location: "/guides/homemade-recipe-nutrition",
		});
	});
});
