import { fireEvent, render, screen, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { describe, expect, it, vi } from "vitest";
import MixSectionOrganizer from "$lib/components/mix/layout/MixSectionOrganizer/MixSectionOrganizer.svelte";
import type { MixSectionId } from "$lib/utils/mix/ui/mixSectionOrder";

// Preserve the stored analysis order while ingredients remain the fixed workspace.
const storedOrder: MixSectionId[] = [
	"nutrient-shape",
	"goals",
	"selected-ingredients",
	"add-ingredients",
	"warnings",
	"suggested-adjustments",
	"nutrient-contributions",
];

const labels = () =>
	screen
		.getAllByRole("listitem")
		.map(
			(item) =>
				item.querySelector(".mix-section-organizer__label")?.textContent,
		);

describe("MixSectionOrganizer", () => {
	it("keeps ingredients fixed and emits the complete persisted order for analysis moves", async () => {
		const onOrderChange = vi.fn();
		const onOrderCommit = vi.fn();
		const onVisibilityChange = vi.fn();
		render(MixSectionOrganizer, {
			props: {
				order: [...storedOrder],
				onOrderChange,
				onOrderCommit,
				onVisibilityChange,
				onDone: vi.fn(),
			},
		});

		expect(labels()).toEqual([
			"Nutrient shape",
			"Goals",
			"Warnings",
			"Suggested adjustments",
			"Where the nutrition comes from",
		]);
		expect(
			screen.getByText(/Your ingredient workspace stays first/),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: /Selected ingredients/ }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("checkbox", { name: "Show Selected ingredients" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: /Add ingredients/ }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("checkbox", { name: "Show Add ingredients" }),
		).not.toBeInTheDocument();
		expect(onOrderChange).not.toHaveBeenCalled();
		expect(onOrderCommit).not.toHaveBeenCalled();
		expect(onVisibilityChange).not.toHaveBeenCalled();

		await fireEvent.click(
			screen.getByRole("button", { name: "Move Nutrient shape down" }),
		);

		expect(labels().slice(0, 2)).toEqual(["Goals", "Nutrient shape"]);
		expect(onOrderChange).toHaveBeenCalledOnce();
		expect(onOrderCommit).toHaveBeenCalledOnce();
		const expectedOrder = [
			"selected-ingredients",
			"goals",
			"nutrient-shape",
			"warnings",
			"suggested-adjustments",
			"nutrient-contributions",
			"add-ingredients",
		];
		expect(onOrderChange).toHaveBeenCalledWith(expectedOrder);
		expect(onOrderCommit).toHaveBeenCalledWith(expectedOrder);
	});

	it("keeps keyboard moves and announcements relative to the analysis panels", async () => {
		const onOrderCommit = vi.fn();
		render(MixSectionOrganizer, {
			props: {
				order: [...storedOrder],
				onOrderChange: vi.fn(),
				onOrderCommit,
				onDone: vi.fn(),
			},
		});
		const handle = screen.getByRole("button", {
			name: "Drag Nutrient shape to reorder",
		});
		await fireEvent.keyDown(handle, { key: "End" });
		expect(labels().at(-1)).toBe("Nutrient shape");
		expect(
			screen.getByText("Nutrient shape moved to position 5 of 5."),
		).toBeInTheDocument();
		expect(onOrderCommit).toHaveBeenLastCalledWith([
			"selected-ingredients",
			"goals",
			"warnings",
			"suggested-adjustments",
			"nutrient-contributions",
			"nutrient-shape",
			"add-ingredients",
		]);
		await fireEvent.keyDown(handle, { key: "Home" });
		expect(labels()[0]).toBe("Nutrient shape");
		expect(
			screen.getByText("Nutrient shape moved to position 1 of 5."),
		).toBeInTheDocument();
		expect(onOrderCommit).toHaveBeenCalledTimes(2);
	});

	it("keeps keyboard focus on the moved section while its order saves", async () => {
		let committedOrder: MixSectionId[] = [...storedOrder];
		const { rerender } = render(MixSectionOrganizer, {
			props: {
				order: [...storedOrder],
				onOrderChange: vi.fn(),
				onOrderCommit: (nextOrder: MixSectionId[]) => {
					committedOrder = nextOrder;
				},
				onVisibilityChange: vi.fn(),
				onDone: vi.fn(),
			},
		});
		const handle = screen.getByRole("button", {
			name: "Drag Nutrient shape to reorder",
		});
		handle.focus();
		await fireEvent.keyDown(handle, { key: "End" });
		// Like the page, pass back the committed order and mark its save as pending.
		await rerender({ order: committedOrder, busy: true });
		await tick();

		expect(labels().at(-1)).toBe("Nutrient shape");
		expect(handle).toBeEnabled();
		expect(handle).toHaveFocus();
		expect(
			screen.getByRole("checkbox", { name: "Show Nutrient shape" }),
		).toBeEnabled();

		await fireEvent.keyDown(handle, { key: "ArrowUp" });
		await tick();

		expect(labels().at(-2)).toBe("Nutrient shape");
		expect(handle).toHaveFocus();
	});

	it("keeps focus on the pressed move control or the handle at either end", async () => {
		render(MixSectionOrganizer, {
			props: {
				order: [...storedOrder],
				onOrderChange: vi.fn(),
				onOrderCommit: vi.fn(),
				onDone: vi.fn(),
			},
		});
		const moveDown = screen.getByRole("button", {
			name: "Move Goals down",
		});
		moveDown.focus();
		await fireEvent.click(moveDown);
		await tick();

		expect(labels().slice(1, 3)).toEqual(["Warnings", "Goals"]);
		expect(moveDown).toHaveFocus();

		const moveUp = screen.getByRole("button", { name: "Move Goals up" });
		moveUp.focus();
		await fireEvent.click(moveUp);
		await tick();
		await fireEvent.click(moveUp);
		await tick();

		expect(labels()[0]).toBe("Goals");
		expect(moveUp).toBeDisabled();
		expect(
			screen.getByRole("button", { name: "Drag Goals to reorder" }),
		).toHaveFocus();
	});

	it("offers visibility changes only for analysis panels", async () => {
		const onVisibilityChange = vi.fn();
		render(MixSectionOrganizer, {
			props: {
				order: [...storedOrder],
				hiddenSections: ["selected-ingredients", "warnings"],
				onVisibilityChange,
				onOrderChange: vi.fn(),
				onOrderCommit: vi.fn(),
				onDone: vi.fn(),
			},
		});
		expect(screen.getAllByRole("checkbox")).toHaveLength(5);
		expect(
			screen.getByRole("checkbox", { name: "Show Warnings" }),
		).not.toBeChecked();
		await fireEvent.click(screen.getByRole("checkbox", { name: "Show Goals" }));
		expect(onVisibilityChange).toHaveBeenCalledExactlyOnceWith("goals", false);
	});

	it("represents fixed ingredients and explains unavailable suggestions without offering inert moves", async () => {
		const onOrderChange = vi.fn();
		const onOrderCommit = vi.fn();
		const onVisibilityChange = vi.fn();
		render(MixSectionOrganizer, {
			props: {
				order: [
					"selected-ingredients",
					"add-ingredients",
					"goals",
					"nutrient-shape",
					"suggested-adjustments",
					"nutrient-contributions",
					"warnings",
				],
				fixedSections: ["selected-ingredients", "add-ingredients"],
				unavailableSections: {
					"suggested-adjustments":
						"No goal-safe adjustments are available for this recipe.",
				},
				onOrderChange,
				onOrderCommit,
				onVisibilityChange,
				onDone: vi.fn(),
			},
		});
		const fixed = within(
			screen.getByRole("list", { name: "Ingredient workspace" }),
		);
		expect(fixed.getByText("Selected ingredients")).toBeInTheDocument();
		expect(fixed.getByText("Add ingredients")).toBeInTheDocument();
		expect(fixed.queryByRole("button")).not.toBeInTheDocument();
		expect(fixed.queryByRole("checkbox")).not.toBeInTheDocument();
		const unavailable = within(
			screen.getByRole("list", { name: "Unavailable analysis sections" }),
		);
		expect(
			unavailable.getByText(
				"No goal-safe adjustments are available for this recipe.",
			),
		).toBeInTheDocument();
		expect(unavailable.queryByRole("button")).not.toBeInTheDocument();
		const futureVisibility = unavailable.getByRole("checkbox", {
			name: "Show when available Suggested adjustments",
		});
		expect(futureVisibility).toBeChecked();
		await fireEvent.click(futureVisibility);
		expect(onVisibilityChange).toHaveBeenCalledExactlyOnceWith(
			"suggested-adjustments",
			false,
		);
		expect(onOrderChange).not.toHaveBeenCalled();
		expect(onOrderCommit).not.toHaveBeenCalled();
		expect(
			screen.queryByRole("button", {
				name: "Drag Suggested adjustments to reorder",
			}),
		).not.toBeInTheDocument();
		const available = within(
			screen.getByRole("list", { name: "Available analysis sections" }),
		);
		await fireEvent.click(
			available.getByRole("button", { name: "Move Nutrient shape down" }),
		);
		expect(
			available
				.getAllByRole("listitem")
				.map(
					(item) =>
						item.querySelector(".mix-section-organizer__label")?.textContent,
				),
		).toEqual([
			"Goals",
			"Where the nutrition comes from",
			"Nutrient shape",
			"Warnings",
		]);
		const expectedOrder = [
			"selected-ingredients",
			"goals",
			"nutrient-contributions",
			"suggested-adjustments",
			"nutrient-shape",
			"warnings",
			"add-ingredients",
		];
		expect(onOrderChange).toHaveBeenCalledExactlyOnceWith(expectedOrder);
		expect(onOrderCommit).toHaveBeenCalledExactlyOnceWith(expectedOrder);
	});

	it("keeps a fast pointer drag captured by the stable organizer", async () => {
		const onOrderChange = vi.fn();
		const onOrderCommit = vi.fn();
		const { container } = render(MixSectionOrganizer, {
			props: {
				order: [...storedOrder],
				onOrderChange,
				onOrderCommit,
				onDone: vi.fn(),
			},
		});
		const organizer = container.querySelector<HTMLElement>(
			".mix-section-organizer",
		);
		if (!organizer) throw new Error("Organizer did not render");
		const setPointerCapture = vi.fn();
		const releasePointerCapture = vi.fn();
		Object.defineProperties(organizer, {
			setPointerCapture: { value: setPointerCapture },
			hasPointerCapture: { value: () => true },
			releasePointerCapture: { value: releasePointerCapture },
		});

		screen.getAllByRole("listitem").forEach((item, index) => {
			vi.spyOn(item, "getBoundingClientRect").mockReturnValue({
				x: 0,
				y: index * 60,
				top: index * 60,
				left: 0,
				right: 320,
				bottom: index * 60 + 50,
				width: 320,
				height: 50,
				toJSON: () => ({}),
			});
		});

		const handle = screen.getByRole("button", {
			name: "Drag Nutrient shape to reorder",
		});
		handle.focus();
		await fireEvent.pointerDown(handle, {
			button: 0,
			pointerId: 17,
			clientY: 25,
		});
		const draggedItem = container.querySelector<HTMLElement>(
			".mix-section-organizer__item--dragging",
		);
		expect(draggedItem).toHaveStyle({
			top: "0px",
			left: "0px",
			width: "320px",
			height: "50px",
		});
		await fireEvent.pointerMove(organizer, { pointerId: 17, clientY: 415 });

		expect(setPointerCapture).toHaveBeenCalledWith(17);
		expect(draggedItem).toHaveStyle({ top: "390px" });
		expect(
			container.querySelector<HTMLElement>("[data-mix-drag-preview]"),
		).toBe(draggedItem);
		expect(labels().at(-1)).toBe("Nutrient shape");
		expect(onOrderChange).toHaveBeenCalledOnce();

		await fireEvent.pointerUp(organizer, { pointerId: 17, clientY: 415 });

		expect(releasePointerCapture).toHaveBeenCalledWith(17);
		expect(onOrderCommit).toHaveBeenCalledOnce();
		await tick();
		expect(handle).toHaveFocus();
	});

	it("lets the active row follow the pointer before its insertion slot changes", async () => {
		const onOrderChange = vi.fn();
		const { container } = render(MixSectionOrganizer, {
			props: {
				order: [...storedOrder],
				onOrderChange,
				onOrderCommit: vi.fn(),
				onDone: vi.fn(),
			},
		});
		const organizer = container.querySelector<HTMLElement>(
			".mix-section-organizer",
		);
		if (!organizer) throw new Error("Organizer did not render");
		Object.defineProperties(organizer, {
			setPointerCapture: { value: vi.fn() },
			hasPointerCapture: { value: () => true },
			releasePointerCapture: { value: vi.fn() },
		});

		screen.getAllByRole("listitem").forEach((item, index) => {
			vi.spyOn(item, "getBoundingClientRect").mockReturnValue({
				x: 0,
				y: index * 60,
				top: index * 60,
				left: 0,
				right: 320,
				bottom: index * 60 + 50,
				width: 320,
				height: 50,
				toJSON: () => ({}),
			});
		});

		await fireEvent.pointerDown(
			screen.getByRole("button", { name: "Drag Nutrient shape to reorder" }),
			{ button: 0, pointerId: 23, clientY: 25 },
		);
		await fireEvent.pointerMove(organizer, { pointerId: 23, clientY: 70 });

		const draggedItem = container.querySelector<HTMLElement>(
			".mix-section-organizer__item--dragging",
		);
		expect(draggedItem).toHaveStyle({ top: "45px" });
		expect(labels().slice(0, 2)).toEqual(["Nutrient shape", "Goals"]);
		expect(onOrderChange).not.toHaveBeenCalled();

		await fireEvent.pointerMove(organizer, { pointerId: 23, clientY: 90 });

		expect(draggedItem).toHaveStyle({ top: "65px" });
		expect(
			container.querySelector<HTMLElement>("[data-mix-drag-preview]"),
		).toBe(draggedItem);
		expect(labels().slice(0, 2)).toEqual(["Goals", "Nutrient shape"]);
		expect(onOrderChange).toHaveBeenCalledOnce();
	});
});
