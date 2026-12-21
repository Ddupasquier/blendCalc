import { fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

import AppHeader from "$lib/components/app/AppHeader/AppHeader.svelte";

describe("AppHeader", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("publishes its real height for sheets and removes it when it unmounts", async () => {
		let notifyResize = () => {};
		vi.stubGlobal(
			"ResizeObserver",
			class {
				constructor(callback: () => void) {
					notifyResize = callback;
				}
				observe() {}
				disconnect() {}
			},
		);
		let height = 56;
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
			() => ({ height }) as DOMRect,
		);
		const rootStyle = document.documentElement.style;

		const { unmount } = render(AppHeader, {
			props: { displayName: "Ada Lovelace" },
		});
		await tick();
		expect(rootStyle.getPropertyValue("--app-header-height")).toBe("56px");

		height = 112;
		notifyResize();
		expect(rootStyle.getPropertyValue("--app-header-height")).toBe("112px");

		unmount();
		expect(rootStyle.getPropertyValue("--app-header-height")).toBe("");
	});

	it("uses a circular profile frame and standalone moderator crown", () => {
		render(AppHeader, {
			props: {
				displayName: "QA Moderator",
				role: "moderator",
			},
		});

		const profileLink = screen.getByRole("link", {
			name: "QM, open profile for QA Moderator",
		});

		expect(
			profileLink.querySelector(".circular-media-frame"),
		).toBeInTheDocument();
		const crown = profileLink.querySelector(".privileged-action-badge");
		expect(crown).toBeInTheDocument();
		expect(crown).not.toHaveClass("circular-icon-frame");
		expect(crown?.querySelector("svg")).toHaveAttribute("fill", "currentColor");
		expect(
			profileLink.querySelectorAll(".centered-icon").length,
		).toBeGreaterThanOrEqual(2);
	});

	it.each([
		["moderator", "Moderator account"],
		["admin", "Admin account"],
		["developer", "Developer account"],
	] as const)("names the %s role in the crown's hover text", (role, label) => {
		render(AppHeader, { props: { displayName: "QA Staff", role } });

		const crown = screen
			.getByRole("link", { name: "QS, open profile for QA Staff" })
			.querySelector(".privileged-action-badge");
		expect(crown).toHaveAttribute("title", label);
		expect(crown).toHaveAttribute("aria-hidden", "true");
	});

	it("shows no crown for an ordinary account", () => {
		render(AppHeader, { props: { displayName: "Ada Lovelace", role: null } });

		expect(
			screen
				.getByRole("link", { name: "AL, open profile for Ada Lovelace" })
				.querySelector(".privileged-action-badge"),
		).toBeNull();
	});

	it("gives guests Calculator, Guides, help and Sign in", async () => {
		const onHelp = vi.fn();
		render(AppHeader, {
			props: { displayName: "Guest", guest: true, onHelp },
		});

		expect(
			screen.getByRole("link", { name: "Open blendCalc home" }),
		).toHaveAttribute("href", "/");
		expect(screen.getByRole("link", { name: "Calculator" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		expect(screen.getByRole("link", { name: "Guides" })).toHaveAttribute(
			"href",
			"/guides",
		);
		expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
			"href",
			"/auth?next=%2Fmix",
		);
		expect(screen.queryByRole("button", { name: "Recipe help" })).toBeNull();
		await fireEvent.click(
			screen.getByRole("button", { name: "How the calculator works" }),
		);
		expect(onHelp).toHaveBeenCalledOnce();
	});

	it("keeps Help beside the profile for account users", () => {
		render(AppHeader, {
			props: { displayName: "Ada Lovelace", onHelp: vi.fn() },
		});

		expect(
			screen.getByRole("button", { name: "Recipe help" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "AL, open profile for Ada Lovelace" }),
		).toHaveAttribute("href", "/profile");
	});
});
