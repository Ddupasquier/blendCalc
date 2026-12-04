import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import TabNavigation from "$lib/components/app/TabNavigation/TabNavigation.svelte";

vi.mock("$app/state", () => ({
	page: { url: new URL("https://example.test/mix") },
}));

describe("navigation help availability", () => {
	it("omits the guest help button when no action can provide information", () => {
		render(TabNavigation, { props: { guest: true } });
		expect(
			screen.queryByRole("button", { name: /^Help$/ }),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: /^Calculator$/ }),
		).toBeInTheDocument();
	});
	it("connects a visible help button to its supplied action", async () => {
		const onHelp = vi.fn();
		render(TabNavigation, { props: { guest: true, onHelp } });
		await fireEvent.click(screen.getByRole("button", { name: /^Help$/ }));
		expect(onHelp).toHaveBeenCalledOnce();
	});
});
