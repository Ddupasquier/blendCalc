import { render, screen } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { describe, expect, it } from "vitest";
import CollapsibleSection from "$lib/components/common/disclosure/CollapsibleSection/CollapsibleSection.svelte";

const children = createRawSnippet(() => ({
	render: () => "<p>Section content.</p>",
}));

describe("CollapsibleSection", () => {
	it("keeps the title as plain summary text when no heading level is given", () => {
		render(CollapsibleSection, {
			props: { title: "Servings and nutrition choices", children },
		});

		expect(screen.queryByRole("heading")).toBeNull();
		expect(
			screen.getByText("Servings and nutrition choices"),
		).toBeInTheDocument();
	});

	it("renders the title as a heading of the requested level with the title id", () => {
		render(CollapsibleSection, {
			props: {
				title: "Selected ingredients",
				titleId: "selected-ingredients-title",
				headingLevel: 2,
				children,
			},
		});

		const heading = screen.getByRole("heading", {
			level: 2,
			name: "Selected ingredients",
		});

		expect(heading).toHaveAttribute("id", "selected-ingredients-title");
		expect(heading.closest("summary")).not.toBeNull();
	});

	it("keeps the attention text inside the heading name for warning sections", () => {
		render(CollapsibleSection, {
			props: { title: "Warnings", tone: "warning", headingLevel: 3, children },
		});

		expect(
			screen.getByRole("heading", {
				level: 3,
				name: "Warnings Attention needed.",
			}),
		).toBeInTheDocument();
	});
});
