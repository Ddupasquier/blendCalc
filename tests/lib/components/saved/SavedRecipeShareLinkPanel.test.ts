import { fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SavedRecipeShareLinkPanel from "$lib/components/saved/SavedRecipeShareLinkPanel/SavedRecipeShareLinkPanel.svelte";

const links = vi.hoisted(() => ({
	readSharedRecipeLinkCode: vi.fn(),
	createSharedRecipeLink: vi.fn(),
	deleteSharedRecipeLink: vi.fn(),
}));

vi.mock("$app/state", () => ({
	page: { url: new URL("https://www.blendcalc.food/saved") },
}));
vi.mock("$lib/utils/storage/supabase/sharedRecipeLinks", () => links);

const recipe = { id: "recipe-1", name: "Morning Green" };
const linkUrl = "https://www.blendcalc.food/r/AbCdEf1234";

const stubPointer = (coarse: boolean) =>
	vi.stubGlobal("matchMedia", (media: string) => ({
		matches: coarse,
		media,
		onchange: null,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
		addListener: vi.fn(),
		removeListener: vi.fn(),
		dispatchEvent: vi.fn(),
	}));

describe("SavedRecipeShareLinkPanel", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		stubPointer(false);
		links.readSharedRecipeLinkCode.mockResolvedValue(null);
	});
	afterEach(() => vi.unstubAllGlobals());

	it("offers a retry when the link cannot be checked", async () => {
		links.readSharedRecipeLinkCode
			.mockRejectedValueOnce(new Error("offline"))
			.mockResolvedValueOnce(null);
		render(SavedRecipeShareLinkPanel, { props: { recipe } });

		expect(
			await screen.findByText("Recipe links are unavailable right now."),
		).toBeInTheDocument();
		await fireEvent.click(screen.getByRole("button", { name: "Try again" }));

		expect(
			await screen.findByRole("button", { name: /Create a recipe link/ }),
		).toBeInTheDocument();
		expect(links.readSharedRecipeLinkCode).toHaveBeenCalledTimes(2);
		expect(links.readSharedRecipeLinkCode).toHaveBeenCalledWith("recipe-1");
	});

	it("explains a recipe that was deleted before its link was made", async () => {
		links.createSharedRecipeLink.mockResolvedValue(null);
		render(SavedRecipeShareLinkPanel, { props: { recipe } });

		await fireEvent.click(
			await screen.findByRole("button", { name: /Create a recipe link/ }),
		);

		expect(
			await screen.findByText(
				"This recipe is no longer saved. Refresh Saved Recipes and try again.",
			),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("textbox", { name: "Link to Morning Green" }),
		).not.toBeInTheDocument();
	});

	it("keeps the create action after a failed request", async () => {
		links.createSharedRecipeLink.mockRejectedValue(new Error("offline"));
		render(SavedRecipeShareLinkPanel, { props: { recipe } });

		await fireEvent.click(
			await screen.findByRole("button", { name: /Create a recipe link/ }),
		);

		expect(
			await screen.findByText(
				"The link could not be created. Check your connection and try again.",
			),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: /Create a recipe link/ }),
		).toBeEnabled();
	});

	it("reports the active link to the sheet and clears it when turned off", async () => {
		links.readSharedRecipeLinkCode.mockResolvedValue("AbCdEf1234");
		links.deleteSharedRecipeLink.mockResolvedValue(true);
		const onLinkChange = vi.fn();
		render(SavedRecipeShareLinkPanel, { props: { recipe, onLinkChange } });

		expect(
			await screen.findByRole("textbox", { name: "Link to Morning Green" }),
		).toHaveValue(linkUrl);
		expect(onLinkChange).toHaveBeenLastCalledWith(linkUrl);

		await fireEvent.click(
			screen.getByRole("button", { name: "Turn off link" }),
		);
		await fireEvent.click(
			screen.getByRole("button", { name: "Confirm turning off the link" }),
		);

		expect(
			await screen.findByText(
				"Link turned off. The old link no longer opens this recipe.",
			),
		).toBeInTheDocument();
		expect(links.deleteSharedRecipeLink).toHaveBeenCalledWith("recipe-1");
		expect(onLinkChange).toHaveBeenLastCalledWith(null);
	});

	it("keeps a link that could not be turned off", async () => {
		links.readSharedRecipeLinkCode.mockResolvedValue("AbCdEf1234");
		links.deleteSharedRecipeLink.mockRejectedValue(new Error("offline"));
		render(SavedRecipeShareLinkPanel, { props: { recipe } });

		await fireEvent.click(
			await screen.findByRole("button", { name: "Turn off link" }),
		);
		await fireEvent.click(
			screen.getByRole("button", { name: "Confirm turning off the link" }),
		);

		expect(
			await screen.findByText(
				"The link could not be turned off. Check your connection and try again.",
			),
		).toBeInTheDocument();
		expect(
			screen.getByRole("textbox", { name: "Link to Morning Green" }),
		).toHaveValue(linkUrl);
	});

	it("offers Messenger only on touch phones", async () => {
		links.readSharedRecipeLinkCode.mockResolvedValue("AbCdEf1234");
		const { unmount } = render(SavedRecipeShareLinkPanel, {
			props: { recipe },
		});
		const list = await screen.findByRole("list", { name: "Share the link" });
		expect(list).not.toHaveTextContent("Messenger");
		unmount();

		stubPointer(true);
		render(SavedRecipeShareLinkPanel, { props: { recipe } });
		expect(
			await screen.findByRole("link", { name: "Messenger" }),
		).toHaveAttribute(
			"href",
			`fb-messenger://share/?link=${encodeURIComponent(linkUrl)}`,
		);
	});
});
