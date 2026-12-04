import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import TutorialOverlay from "$lib/components/app/TutorialOverlay/TutorialOverlay.svelte";
import { createFirstMixProgress } from "$lib/utils/tutorial/firstMixProgress.svelte";

const setup = (onFinish = vi.fn(async () => true), guest = true) => {
	const progress = createFirstMixProgress();
	progress.state.active = true;
	const onNavigate = vi.fn(async (_href: string) => {});
	const view = render(TutorialOverlay, {
		props: { open: true, guest, progress, onNavigate, onFinish },
	});
	return { progress, onNavigate, onFinish, ...view };
};

describe("first Mix guide", () => {
	it("keeps real controls usable and opens the ordinary ingredient picker", async () => {
		const { container, onNavigate } = setup();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(container.querySelector("[inert]")).toBeNull();
		expect(
			screen.queryByRole("button", { name: "Use these ingredients" }),
		).not.toBeInTheDocument();
		await fireEvent.click(
			screen.getByRole("button", { name: "Add salad ingredients" }),
		);
		expect(onNavigate).toHaveBeenCalledWith("/mix/ingredients/add");
	});
	it("advances through actual selection, amount editing and recipe saving", async () => {
		const { progress, onNavigate, onFinish } = setup();
		progress.updateIngredients(2);
		await fireEvent.click(
			await screen.findByRole("button", { name: "Use these ingredients" }),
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
			await screen.findByText(
				"Your guide preference could not be saved. Try again.",
			),
		).toBeInTheDocument();
		await fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
		expect(onFinish).toHaveBeenCalledTimes(2);
	});
	it("requires ingredient selection again when the draft is cleared", async () => {
		const { progress } = setup();
		progress.updateIngredients(1);
		progress.state.step = "amounts";
		progress.amountChanged();
		progress.updateIngredients(0);
		expect(
			await screen.findByRole("button", { name: "Add salad ingredients" }),
		).toBeInTheDocument();
		expect(progress.state.amountChanged).toBe(false);
	});
	it("requests the complete example through the registered real-Mix loader", async () => {
		const { progress } = setup();
		const loader = vi.fn(async (_mode: "base" | "complete") => false);
		progress.registerExampleLoader(loader);
		await fireEvent.click(
			screen.getByRole("button", { name: "Load complete example" }),
		);
		expect(loader).toHaveBeenCalledWith("complete");
		expect(
			await screen.findByText(/The example could not be added/),
		).toBeInTheDocument();
		expect(progress.state.exampleLoaded).toBe(false);
		expect(screen.getByRole("button", { name: "Skip for now" })).toBeEnabled();
	});
	it("does not apply a stale example completion after cancellation", async () => {
		const { progress } = setup();
		let resolve!: (loaded: boolean) => void;
		progress.registerExampleLoader(
			() => new Promise<boolean>((done) => (resolve = done)),
		);
		const pending = progress.loadExample("complete");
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
	it("guides account users to existing ingredients without offering or loading a catalog example", async () => {
		const { progress, onNavigate } = setup(
			vi.fn(async () => true),
			false,
		);
		const loader = vi.fn(async () => true);
		progress.registerExampleLoader(loader);
		expect(
			screen.getByText("Choose ingredients for your Mix"),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Load complete example" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Add salad ingredients" }),
		).not.toBeInTheDocument();
		await fireEvent.click(
			screen.getByRole("button", { name: "Choose ingredients" }),
		);
		expect(onNavigate).toHaveBeenCalledWith("/mix/ingredients/add");
		expect(loader).not.toHaveBeenCalled();
	});
});
