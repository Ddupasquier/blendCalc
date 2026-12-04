import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import FavoriteFoodsList from "$lib/components/ingredients/list/FavoriteFoodsList/FavoriteFoodsList.svelte";
import type { FoodItem } from "$lib/utils/food/types";

const food: FoodItem = {
	fdcId: 101,
	description: "Favorite spinach",
	foodNutrients: [],
	favoriteState: { favorite: true },
};

const renderList = () =>
	render(FavoriteFoodsList, {
		props: { query: "", sort: "recent", safety: "all", onPreview: vi.fn() },
	});

const deferredResponse = () => {
	let resolve!: (response: Response) => void;
	const promise = new Promise<Response>((finish) => {
		resolve = finish;
	});
	return { promise, resolve };
};

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe("FavoriteFoodsList request states", () => {
	it("shows a shared loader without an empty result or zero count before the first response", async () => {
		const pending = deferredResponse();
		vi.stubGlobal("fetch", vi.fn().mockReturnValue(pending.promise));
		renderList();

		expect(screen.getByRole("status")).toHaveTextContent(
			"Loading favorite foods",
		);
		expect(
			screen.queryByText(/No favorite foods match/),
		).not.toBeInTheDocument();
		expect(screen.queryByText("0 favorite foods")).not.toBeInTheDocument();
		expect(
			screen.getByRole("region", { name: "Favorite foods" }),
		).toHaveAttribute("aria-busy", "true");

		pending.resolve(Response.json({ foods: [food], totalCount: 1 }));
		await screen.findByRole("button", { name: "Preview Favorite spinach" });
		expect(screen.getByRole("status")).toHaveTextContent("1 favorite food");
		expect(
			screen.queryByText("Loading favorite foods"),
		).not.toBeInTheDocument();
	});

	it("waits for the changed query and filters before presenting their result count", async () => {
		const pending = deferredResponse();
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(Response.json({ foods: [food], totalCount: 1 }))
			.mockReturnValueOnce(pending.promise);
		vi.stubGlobal("fetch", fetchMock);
		const view = renderList();
		await screen.findByText("1 favorite food");

		await view.rerender({
			query: "tofu",
			sort: "name-asc",
			safety: "warnings",
			onPreview: vi.fn(),
		});
		expect(screen.getByRole("status")).toHaveTextContent(
			"Loading favorite foods",
		);
		expect(screen.queryByText("1 favorite food")).not.toBeInTheDocument();
		expect(screen.queryByText("0 favorite foods")).not.toBeInTheDocument();
		expect(
			screen.queryByText(/No favorite foods match/),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Preview Favorite spinach" }),
		).not.toBeInTheDocument();
		const requestUrl = new URL(fetchMock.mock.calls[1][0], "http://localhost");
		expect(requestUrl.searchParams.get("q")).toBe("tofu");
		expect(requestUrl.searchParams.get("sort")).toBe("name-asc");
		expect(requestUrl.searchParams.get("safety")).toBe("warnings");

		pending.resolve(Response.json({ foods: [], totalCount: 0 }));
		await screen.findByText(/No favorite foods match/);
		expect(screen.getByRole("status")).toHaveTextContent("0 favorite foods");
	});

	it("presents a genuine empty result only after a successful response", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(Response.json({ foods: [], totalCount: 0 })),
		);
		renderList();
		await screen.findByText(/No favorite foods match/);
		expect(screen.getByRole("status")).toHaveTextContent("0 favorite foods");
		expect(
			screen.getByRole("region", { name: "Favorite foods" }),
		).toHaveAttribute("aria-busy", "false");
	});

	it("keeps failed loading distinct from an empty collection and permits a pending retry", async () => {
		const retry = deferredResponse();
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValueOnce(new Response(null, { status: 503 }))
				.mockReturnValueOnce(retry.promise),
		);
		renderList();
		const retryButton = await screen.findByRole("button", {
			name: "Retry favorites",
		});
		expect(screen.queryByText("0 favorite foods")).not.toBeInTheDocument();
		expect(
			screen.queryByText(/No favorite foods match/),
		).not.toBeInTheDocument();

		await fireEvent.click(retryButton);
		expect(screen.getByRole("status")).toHaveTextContent(
			"Loading favorite foods",
		);
		expect(
			screen.queryByRole("button", { name: "Retry favorites" }),
		).not.toBeInTheDocument();
		retry.resolve(Response.json({ foods: [food], totalCount: 1 }));
		await screen.findByText("1 favorite food");
		expect(
			screen.queryByText("Your favorite foods could not load. Try again."),
		).not.toBeInTheDocument();
	});

	it("ignores a stale response without replacing the newest filter result", async () => {
		const first = deferredResponse();
		const latest = deferredResponse();
		const fetchMock = vi
			.fn()
			.mockReturnValueOnce(first.promise)
			.mockReturnValueOnce(latest.promise);
		vi.stubGlobal("fetch", fetchMock);
		const view = renderList();
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
		const firstSignal = fetchMock.mock.calls[0][1].signal as AbortSignal;
		await view.rerender({
			query: "tofu",
			sort: "recent",
			safety: "all",
			onPreview: vi.fn(),
		});
		expect(firstSignal.aborted).toBe(true);

		const tofu = { ...food, fdcId: 102, description: "Favorite tofu" };
		latest.resolve(Response.json({ foods: [tofu], totalCount: 1 }));
		await screen.findByRole("button", { name: "Preview Favorite tofu" });
		await act(async () => {
			first.resolve(Response.json({ foods: [food], totalCount: 8 }));
			await first.promise;
			await Promise.resolve();
		});
		await waitFor(() => {
			expect(screen.getByRole("status")).toHaveTextContent("1 favorite food");
			expect(
				screen.queryByRole("button", { name: "Preview Favorite spinach" }),
			).not.toBeInTheDocument();
		});
	});
});

describe("FavoriteFoodsList menu return focus", () => {
	it("returns to the original menu trigger when its card remains", async () => {
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValue(Response.json({ foods: [food], totalCount: 1 })),
		);
		renderList();
		const trigger = await screen.findByRole("button", {
			name: "Open actions for Favorite spinach",
		});
		trigger.focus();
		await fireEvent.click(trigger);
		await fireEvent.click(
			await screen.findByRole("button", { name: "Close sheet" }),
		);
		await waitFor(() => expect(trigger).toHaveFocus());
	});

	it("returns to the collection heading when successful unfavorite removes the trigger", async () => {
		let favorited = true;
		vi.stubGlobal(
			"fetch",
			vi.fn(async (_input: RequestInfo | URL, options?: RequestInit) => {
				if (options?.method === "POST") {
					favorited = false;
					return Response.json({ favorite: false });
				}
				return Response.json({
					foods: favorited ? [food] : [],
					totalCount: favorited ? 1 : 0,
				});
			}),
		);
		renderList();
		const trigger = await screen.findByRole("button", {
			name: "Open actions for Favorite spinach",
		});
		const heading = screen.getByRole("heading", { name: "Favorite foods" });
		trigger.focus();
		await fireEvent.click(trigger);
		await fireEvent.click(
			await screen.findByRole("button", {
				name: "Remove favorite: Favorite spinach",
			}),
		);
		await waitFor(() => expect(trigger).not.toBeInTheDocument());
		await fireEvent.click(screen.getByRole("button", { name: "Close sheet" }));
		await waitFor(() => expect(heading).toHaveFocus());
	});
});
