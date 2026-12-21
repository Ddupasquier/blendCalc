import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import TabNavigation from "$lib/components/app/TabNavigation/TabNavigation.svelte";

vi.mock("$app/state", () => ({
	page: { url: new URL("https://example.test/mix") },
}));

describe("account navigation", () => {
	it("names the recipe workspace Recipe and marks it current on /mix", () => {
		render(TabNavigation);
		expect(screen.getByRole("link", { name: "Recipe" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		expect(screen.queryByRole("link", { name: "Mix" })).not.toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Make your first recipe" }),
		).toHaveAttribute("href", "/profile/tutorial");
	});
	it("connects Recipe help to its supplied action", async () => {
		const onHelp = vi.fn();
		render(TabNavigation, { props: { onHelp } });
		await fireEvent.click(screen.getByRole("button", { name: "Recipe help" }));
		expect(onHelp).toHaveBeenCalledOnce();
	});
});
