import { render, screen } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { describe, expect, it } from "vitest";
import MixPanelSection from "$lib/components/mix/layout/MixPanelSection/MixPanelSection.svelte";

const children = createRawSnippet(() => ({
	render: () => "<p>Panel content.</p>",
}));

describe("MixPanelSection", () => {
	it("titles every Mix section with a level-two heading under the page title", () => {
		render(MixPanelSection, { props: { title: "Goals", children } });

		expect(
			screen.getByRole("heading", { level: 2, name: "Goals" }),
		).toBeInTheDocument();
	});

	it("lets an owner nest a section deeper in the outline", () => {
		render(MixPanelSection, {
			props: {
				title: "Where the nutrition comes from",
				headingLevel: 3,
				children,
			},
		});

		expect(
			screen.getByRole("heading", {
				level: 3,
				name: "Where the nutrition comes from",
			}),
		).toBeInTheDocument();
	});
});
