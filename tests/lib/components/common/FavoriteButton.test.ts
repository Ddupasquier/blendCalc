import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import FavoriteButton from "$lib/components/common/actions/FavoriteButton/FavoriteButton.svelte";
import {
	FAVORITES_CHANGED_EVENT,
	type FavoriteChange,
} from "$lib/utils/favorites/types";

const deferredResponse = () => {
	let resolve!: (response: Response) => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<Response>((resolvePromise, rejectPromise) => {
		resolve = resolvePromise;
		reject = rejectPromise;
	});
	return { promise, resolve, reject };
};

const firstTarget = {
	kind: "food" as const,
	targetId: "101",
	name: "First food",
	initialState: { favorite: false },
};

// These are isolated asynchronous callback failures, not routed browser coverage.
describe("FavoriteButton pending request ownership", () => {
	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
	});

	it("keeps late successful persistence attributed to its original target", async () => {
		const pending = deferredResponse();
		const fetchMock = vi.fn().mockReturnValue(pending.promise);
		vi.stubGlobal("fetch", fetchMock);
		const events: FavoriteChange[] = [];
		const changed = (event: Event) =>
			events.push((event as CustomEvent<FavoriteChange>).detail);
		window.addEventListener(FAVORITES_CHANGED_EVENT, changed);
		try {
			const { rerender } = render(FavoriteButton, { props: firstTarget });
			await fireEvent.click(
				screen.getByRole("button", { name: "Favorite: First food" }),
			);
			expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
				kind: "food",
				targetId: "101",
				favorite: true,
			});
			await rerender({
				...firstTarget,
				targetId: "202",
				name: "Second food",
				initialState: { favorite: false },
			});
			await act(async () => {
				// Deliberately ignore abort: completion can already be queued.
				pending.resolve(Response.json({ favorite: true }));
				await pending.promise;
				await Promise.resolve();
			});
			expect(
				screen.getByRole("button", { name: "Favorite: Second food" }),
			).toHaveAttribute("aria-pressed", "false");
			for (const event of events)
				expect(event).toEqual({
					kind: "food",
					targetId: "101",
					favorite: true,
				});
			expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		} finally {
			window.removeEventListener(FAVORITES_CHANGED_EVENT, changed);
		}
	});

	it("does not roll a replacement target back when the previous request fails", async () => {
		const pending = deferredResponse();
		vi.stubGlobal("fetch", vi.fn().mockReturnValue(pending.promise));
		const { rerender } = render(FavoriteButton, { props: firstTarget });
		await fireEvent.click(
			screen.getByRole("button", { name: "Favorite: First food" }),
		);
		await rerender({
			...firstTarget,
			targetId: "202",
			name: "Second food",
			initialState: { favorite: true },
		});
		await act(async () => {
			pending.reject(new Error("synthetic persistence failure"));
			await pending.promise.catch(() => undefined);
		});
		expect(
			screen.getByRole("button", { name: "Remove favorite: Second food" }),
		).toHaveAttribute("aria-pressed", "true");
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	it("excludes duplicate pending updates and rolls back a refused write", async () => {
		const pending = deferredResponse();
		const fetchMock = vi.fn().mockReturnValue(pending.promise);
		vi.stubGlobal("fetch", fetchMock);
		render(FavoriteButton, { props: firstTarget });
		const button = screen.getByRole("button", { name: "Favorite: First food" });
		await fireEvent.click(button);
		await fireEvent.click(button);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(button).toBeDisabled();
		await act(async () => {
			pending.resolve(new Response(null, { status: 503 }));
			await pending.promise;
		});
		expect(button).toBeEnabled();
		expect(button).toHaveAttribute("aria-pressed", "false");
		expect(screen.getByRole("alert")).toHaveTextContent(
			"Favorite could not be saved. Try again.",
		);
	});

	it("aborts the owned request when its component is disposed", async () => {
		const pending = deferredResponse();
		const fetchMock = vi.fn().mockReturnValue(pending.promise);
		vi.stubGlobal("fetch", fetchMock);
		const { unmount } = render(FavoriteButton, { props: firstTarget });
		await fireEvent.click(
			screen.getByRole("button", { name: "Favorite: First food" }),
		);
		const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;
		await unmount();
		expect(signal.aborted).toBe(true);
		await act(async () => {
			pending.reject(new Error("synthetic aborted request"));
			await pending.promise.catch(() => undefined);
		});
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	it("uses the same pending and rollback contract for a named menu action", async () => {
		const pending = deferredResponse();
		const fetchMock = vi.fn().mockReturnValue(pending.promise);
		vi.stubGlobal("fetch", fetchMock);
		render(FavoriteButton, { props: { ...firstTarget, presentation: "menu" } });
		const action = screen.getByRole("button", { name: "Favorite: First food" });
		expect(action).toHaveTextContent("Favorite");
		// In a menu, Favorite is a row like the sheet's other actions.
		expect(action).toHaveClass("bottom-sheet-action");
		await fireEvent.click(action);
		await fireEvent.click(action);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(action).toHaveAttribute("aria-pressed", "true");
		expect(action).toBeDisabled();
		await act(async () => {
			pending.resolve(new Response(null, { status: 503 }));
			await pending.promise;
		});
		expect(action).toHaveAttribute("aria-pressed", "false");
		expect(action).toBeEnabled();
		expect(screen.getByRole("alert")).toHaveTextContent(
			"Favorite could not be saved. Try again.",
		);
	});

	it("keeps a pending favorite when the parent rebuilds its item with the old value", async () => {
		const pending = deferredResponse();
		// Like a browser, an aborted request settles as a failure.
		const fetchMock = vi.fn((_url: string, init: RequestInit) => {
			init.signal?.addEventListener("abort", () =>
				pending.reject(new DOMException("Aborted", "AbortError")),
			);
			return pending.promise;
		});
		vi.stubGlobal("fetch", fetchMock);
		const { rerender } = render(FavoriteButton, { props: firstTarget });
		await fireEvent.click(
			screen.getByRole("button", { name: "Favorite: First food" }),
		);
		const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;
		// A list refresh that read the favorite before this write lands mid-request.
		await rerender({ ...firstTarget, initialState: { favorite: false } });
		expect(signal.aborted).toBe(false);
		expect(
			screen.getByRole("button", { name: "Remove favorite: First food" }),
		).toHaveAttribute("aria-pressed", "true");
		await act(async () => {
			pending.resolve(Response.json({ favorite: true }));
			await pending.promise;
		});
		const saved = screen.getByRole("button", {
			name: "Remove favorite: First food",
		});
		// Reading the response body finishes a few ticks after the response arrives.
		await waitFor(() => expect(saved).toBeEnabled());
		expect(saved).toHaveAttribute("aria-pressed", "true");
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	it("keeps a saved favorite when an older parent read arrives after the save", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(Response.json({ favorite: true })),
		);
		const { rerender } = render(FavoriteButton, { props: firstTarget });
		await fireEvent.click(
			screen.getByRole("button", { name: "Favorite: First food" }),
		);
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Remove favorite: First food" }),
			).toBeEnabled(),
		);
		// The parent first applies the saved change, then a read it started earlier lands.
		await rerender({ ...firstTarget, initialState: { favorite: true } });
		await rerender({ ...firstTarget, initialState: { favorite: false } });
		expect(
			screen.getByRole("button", { name: "Remove favorite: First food" }),
		).toHaveAttribute("aria-pressed", "true");
	});

	it("keeps a value another control saved over an older parent read", async () => {
		vi.stubGlobal("fetch", vi.fn());
		const { rerender } = render(FavoriteButton, { props: firstTarget });
		await act(() =>
			window.dispatchEvent(
				new CustomEvent<FavoriteChange>(FAVORITES_CHANGED_EVENT, {
					detail: { kind: "food", targetId: "101", favorite: true },
				}),
			),
		);
		await rerender({ ...firstTarget, initialState: { favorite: true } });
		await rerender({ ...firstTarget, initialState: { favorite: false } });
		expect(
			screen.getByRole("button", { name: "Remove favorite: First food" }),
		).toHaveAttribute("aria-pressed", "true");
	});

	it("follows parent data until this page sets the favorite", async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValue(new Response(null, { status: 503 }));
		vi.stubGlobal("fetch", fetchMock);
		const { rerender } = render(FavoriteButton, { props: firstTarget });
		await rerender({ ...firstTarget, initialState: { favorite: true } });
		expect(
			screen.getByRole("button", { name: "Remove favorite: First food" }),
		).toHaveAttribute("aria-pressed", "true");
		expect(fetchMock).not.toHaveBeenCalled();
		// A refused write leaves no saved value, so newer parent data still applies.
		await fireEvent.click(
			screen.getByRole("button", { name: "Remove favorite: First food" }),
		);
		await screen.findByRole("alert");
		await rerender({ ...firstTarget, initialState: { favorite: false } });
		expect(
			screen.getByRole("button", { name: "Favorite: First food" }),
		).toHaveAttribute("aria-pressed", "false");
	});

	it("omits an unsupported target in menu presentation without a status request", () => {
		const fetchMock = vi.fn();
		vi.stubGlobal("fetch", fetchMock);
		render(FavoriteButton, {
			props: { ...firstTarget, initialState: null, presentation: "menu" },
		});
		expect(screen.queryByRole("button")).not.toBeInTheDocument();
		expect(fetchMock).not.toHaveBeenCalled();
	});
});
