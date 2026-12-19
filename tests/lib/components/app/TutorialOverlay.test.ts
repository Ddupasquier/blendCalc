import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import TutorialOverlay from "$lib/components/app/TutorialOverlay/TutorialOverlay.svelte";
import type { TutorialOverlayProps } from "$lib/components/app/TutorialOverlay/types";
import {
	createFirstMixProgress,
	type InventoryAvailability,
} from "$lib/utils/tutorial/firstMixProgress.svelte";

const setup = (
	onFinish = vi.fn(async () => true),
	props: Partial<TutorialOverlayProps> = {},
) => {
	const progress = createFirstMixProgress();
	progress.state.active = true;
	progress.state.lessonActive = props.mode !== "help";
	const onNavigate = vi.fn(async (_href: string) => {});
	const view = render(TutorialOverlay, {
		props: { open: true, ...props, progress, onNavigate, onFinish },
	});
	return { progress, onNavigate, onFinish, ...view };
};

describe("first Mix guide", () => {
	it("keeps real controls usable and opens the ordinary guest ingredient picker", async () => {
		const { container, onNavigate } = setup(undefined, { guest: true });
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(container.querySelector("[inert]")).toBeNull();
		expect(
			screen.queryByRole("button", { name: "Adjust amounts" }),
		).not.toBeInTheDocument();
		await fireEvent.click(
			screen.getByRole("button", { name: "Add ingredient" }),
		);
		expect(onNavigate).toHaveBeenCalledWith("/mix/ingredients/add");
	});
	it("starts an empty account on Ingredients without offering a catalog example on Mix", async () => {
		const { progress, onNavigate } = setup();
		progress.registerInventoryReader(() => "empty");
		const loader = vi.fn(async () => true);
		progress.registerExampleLoader(loader);
		expect(
			await screen.findByRole("heading", { name: "Add your first ingredient" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Try a sample salad" }),
		).not.toBeInTheDocument();
		await fireEvent.click(
			screen.getByRole("button", { name: "Add ingredient" }),
		);
		expect(onNavigate).toHaveBeenCalledWith("/ingredients/fridge/search");
		expect(loader).not.toHaveBeenCalled();
		expect(progress.state.ingredientCount).toBe(0);
	});
	it("offers the inline Mix chooser when the account has saved ingredients", async () => {
		const { progress, onNavigate } = setup();
		progress.registerInventoryReader(() => "available");
		await fireEvent.click(
			await screen.findByRole("button", { name: "Choose ingredients" }),
		);
		expect(onNavigate).toHaveBeenCalledWith("/mix/ingredients/add");
		expect(progress.state.step).toBe("ingredients");
	});
	it("opens Ingredients without claiming an unknown or failed inventory is empty", async () => {
		const { progress, onNavigate } = setup();
		progress.registerInventoryReader(() => "unknown");
		expect(
			screen.queryByRole("heading", { name: "Add your first ingredient" }),
		).not.toBeInTheDocument();
		await fireEvent.click(
			screen.getByRole("button", { name: "Open Ingredients" }),
		);
		expect(onNavigate).toHaveBeenCalledWith("/ingredients/fridge");
	});
	it("keeps an existing recipe editable even when its account inventory is empty", async () => {
		const { progress, onNavigate } = setup();
		progress.registerInventoryReader(() => "empty");
		progress.updateIngredients(2);
		await fireEvent.click(
			await screen.findByRole("button", { name: "Adjust amounts" }),
		);
		expect(onNavigate).toHaveBeenCalledWith("/mix");
		expect(progress.state.step).toBe("amounts");
		expect(progress.state.ingredientCount).toBe(2);
	});
	it("changes the guide's next action when its active inventory reader changes", async () => {
		const { progress } = setup();
		const unregisterEmpty = progress.registerInventoryReader(() => "empty");
		expect(
			await screen.findByRole("button", { name: "Add ingredient" }),
		).toBeInTheDocument();
		const unregisterAvailable = progress.registerInventoryReader(
			() => "available",
		);
		unregisterEmpty();
		expect(
			await screen.findByRole("button", { name: "Choose ingredients" }),
		).toBeInTheDocument();
		unregisterAvailable();
		expect(
			await screen.findByRole("button", { name: "Open Ingredients" }),
		).toBeInTheDocument();
	});
	it("advances through actual selection, amount editing and recipe saving", async () => {
		const { progress, onNavigate, onFinish } = setup();
		progress.updateIngredients(2);
		await fireEvent.click(
			await screen.findByRole("button", { name: "Adjust amounts" }),
		);
		const review = await screen.findByRole("button", {
			name: "Review nutrition",
		});
		expect(review).toBeDisabled();
		progress.amountChanged();
		await waitFor(() => expect(review).toBeEnabled());
		await fireEvent.click(review);
		await fireEvent.click(
			await screen.findByRole("button", { name: "Name and save Mix" }),
		);
		expect(onNavigate).toHaveBeenLastCalledWith("/mix/save");
		expect(
			screen.queryByRole("button", { name: "Finish" }),
		).not.toBeInTheDocument();
		progress.recipeSaved();
		await fireEvent.click(
			await screen.findByRole("button", { name: "Finish" }),
		);
		expect(onFinish).toHaveBeenCalledTimes(1);
	});
	it("lets users skip and retry a failed preference write", async () => {
		const onFinish = vi
			.fn()
			.mockResolvedValueOnce(false)
			.mockResolvedValueOnce(true);
		setup(onFinish);
		await fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
		expect(
			await screen.findByText("The guide could not close. Try again."),
		).toBeInTheDocument();
		await fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
		expect(onFinish).toHaveBeenCalledTimes(2);
	});
	it("requires ingredient selection again when the draft is cleared", async () => {
		const { progress } = setup(undefined, { guest: true });
		progress.updateIngredients(1);
		progress.state.step = "amounts";
		progress.amountChanged();
		progress.updateIngredients(0);
		expect(
			await screen.findByRole("button", { name: "Add ingredient" }),
		).toBeInTheDocument();
		expect(progress.state.amountChanged).toBe(false);
	});
	it("requests the sample salad through the registered real-Mix loader", async () => {
		const { progress } = setup(undefined, { guest: true });
		const loader = vi.fn(async () => false);
		progress.registerExampleLoader(loader);
		await fireEvent.click(
			screen.getByRole("button", { name: "Try a sample salad" }),
		);
		expect(loader).toHaveBeenCalledTimes(1);
		expect(
			await screen.findByText(/The example could not be added/),
		).toBeInTheDocument();
		expect(progress.state.exampleLoaded).toBe(false);
		expect(screen.getByRole("button", { name: "Skip for now" })).toBeEnabled();
	});
	it("starts over only through the confirmed clear-ingredients route", async () => {
		const { progress, onNavigate } = setup(undefined, { guest: true });
		progress.registerExampleLoader(async () => true);
		expect(await progress.loadExample()).toBe(true);
		progress.updateIngredients(10);
		expect(
			await screen.findByText(/The sample salad counts toward the totals/),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Try a sample salad" }),
		).not.toBeInTheDocument();
		await fireEvent.click(screen.getByRole("button", { name: "Start over" }));
		expect(onNavigate).toHaveBeenCalledWith("/mix/clear-ingredients");
		// Nothing is removed until the guest confirms the clear dialog.
		expect(progress.state.ingredientCount).toBe(10);
		expect(progress.state.exampleLoaded).toBe(true);
	});
	it("does not offer the sample salad or start over in contextual help", async () => {
		const { progress } = setup(undefined, { guest: true, mode: "help" });
		progress.updateIngredients(2);
		expect(
			await screen.findByRole("button", { name: "Adjust amounts" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Try a sample salad" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Start over" }),
		).not.toBeInTheDocument();
	});
	it("does not apply a stale example completion after cancellation", async () => {
		const { progress } = setup(undefined, { guest: true });
		let resolve!: (loaded: boolean) => void;
		progress.registerExampleLoader(
			() => new Promise<boolean>((done) => (resolve = done)),
		);
		const pending = progress.loadExample();
		expect(progress.state.exampleBusy).toBe(true);
		progress.cancelExample();
		resolve(true);
		expect(await pending).toBe(false);
		expect(progress.state.exampleLoaded).toBe(false);
		expect(progress.state.exampleError).toBe("");
		expect(progress.state.exampleBusy).toBe(false);
	});
	it("reopening help preserves the count of ingredients already in the Mix", () => {
		const { progress } = setup();
		progress.updateIngredients(4);
		progress.state.step = "nutrition";
		progress.reset({ preserveIngredients: true });
		expect(progress.state.ingredientCount).toBe(4);
		expect(progress.state.step).toBe("ingredients");
	});
	it("invalidates edited example ownership without clearing accepted amount progress", async () => {
		const { progress } = setup(undefined, { guest: true });
		progress.registerExampleLoader(async () => true);
		await progress.loadExample();
		progress.updateIngredients(10);
		expect(
			await screen.findByRole("heading", { name: "Make this salad your own" }),
		).toBeInTheDocument();
		progress.amountChanged();
		progress.invalidateExample();
		expect(progress.state.exampleLoaded).toBe(false);
		expect(progress.state.amountChanged).toBe(true);
		expect(
			await screen.findByRole("heading", { name: "Build your Mix" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Try a sample salad" }),
		).not.toBeInTheDocument();
	});
	it("clears example ownership when all ingredients are removed", async () => {
		const { progress } = setup(undefined, { guest: true });
		progress.registerExampleLoader(async () => true);
		await progress.loadExample();
		progress.updateIngredients(2);
		progress.state.step = "amounts";
		progress.amountChanged();
		progress.updateIngredients(0);
		expect(progress.state.exampleLoaded).toBe(false);
		expect(progress.state.step).toBe("ingredients");
		expect(progress.state.amountChanged).toBe(false);
	});
	it("ignores a late example after an accepted edit invalidates it", async () => {
		const { progress } = setup(undefined, { guest: true });
		let resolve!: (loaded: boolean) => void;
		progress.registerExampleLoader(
			() => new Promise<boolean>((done) => (resolve = done)),
		);
		const pending = progress.loadExample();
		progress.amountChanged();
		progress.invalidateExample();
		resolve(true);
		expect(await pending).toBe(false);
		expect(progress.state.amountChanged).toBe(true);
		expect(progress.state.exampleLoaded).toBe(false);
		expect(progress.state.exampleError).toBe("");
	});
	it("offers generic contextual help and an explicit replay without resetting progress", async () => {
		const onReplay = vi.fn(async () => {});
		const { progress, onFinish } = setup(undefined, { mode: "help", onReplay });
		progress.updateIngredients(3);
		progress.state.step = "amounts";
		const review = await screen.findByRole("button", {
			name: "Review nutrition",
		});
		expect(review).toBeEnabled();
		expect(screen.queryByText(/chickpeas|salad base/i)).not.toBeInTheDocument();
		await fireEvent.click(
			screen.getByRole("button", { name: "Replay first-Mix guide" }),
		);
		expect(onReplay).toHaveBeenCalledTimes(1);
		expect(progress.state.step).toBe("amounts");
		expect(progress.state.ingredientCount).toBe(3);
		await fireEvent.click(screen.getByRole("button", { name: "Close help" }));
		expect(onFinish).toHaveBeenCalledTimes(1);
	});
	it("keeps the current step when ordinary navigation fails", async () => {
		const { progress, onNavigate } = setup();
		onNavigate.mockRejectedValueOnce(new Error("Navigation unavailable"));
		progress.updateIngredients(1);
		await fireEvent.click(
			await screen.findByRole("button", { name: "Adjust amounts" }),
		);
		expect(progress.state.step).toBe("ingredients");
		expect(
			await screen.findByText(
				"That step could not open. Your Mix is still here. Try again.",
			),
		).toBeInTheDocument();
	});
	it("does not start example lookups from contextual help", async () => {
		const { progress } = setup(undefined, { guest: true, mode: "help" });
		const loader = vi.fn(async () => true);
		progress.registerExampleLoader(loader);
		expect(await progress.loadExample()).toBe(false);
		expect(loader).not.toHaveBeenCalled();
		expect(progress.state.exampleLoaded).toBe(false);
	});
	it("ignores an example completion after the lesson ends", async () => {
		const { progress } = setup(undefined, { guest: true });
		let resolve!: (loaded: boolean) => void;
		progress.registerExampleLoader(
			() => new Promise<boolean>((done) => (resolve = done)),
		);
		const pending = progress.loadExample();
		progress.state.lessonActive = false;
		resolve(true);
		expect(await pending).toBe(false);
		expect(progress.state.exampleLoaded).toBe(false);
		expect(progress.state.exampleError).toBe("");
		expect(progress.state.exampleBusy).toBe(false);
	});
});

describe("borrowed guide inventory", () => {
	it("reads the current owner's state without caching it across guide resets", () => {
		const progress = createFirstMixProgress();
		let availability: InventoryAvailability = "empty";
		const reader = vi.fn(() => availability);
		progress.registerInventoryReader(reader);
		expect(reader).not.toHaveBeenCalled();
		expect(progress.inventoryAvailability).toBe("empty");
		availability = "available";
		progress.reset();
		expect(progress.inventoryAvailability).toBe("available");
		expect(progress.state.ingredientCount).toBe(0);
	});
	it("lets only the registered page clear its inventory reader", () => {
		const progress = createFirstMixProgress();
		expect(progress.inventoryAvailability).toBe("unknown");
		const stopOldPage = progress.registerInventoryReader(() => "empty");
		const stopCurrentPage = progress.registerInventoryReader(() => "available");
		stopOldPage();
		expect(progress.inventoryAvailability).toBe("available");
		stopCurrentPage();
		expect(progress.inventoryAvailability).toBe("unknown");
	});
});
