import { fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ goto: vi.fn() }));

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));

import CatalogProductDeletion from "$lib/components/moderation/CatalogProductDeletion/CatalogProductDeletion.svelte";

const product = { productName: "Test yogurt", barcode: "00076808006568" };

const jsonResponse = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

const openDialog = async () => {
	render(CatalogProductDeletion, product);
	await fireEvent.click(
		screen.getByRole("button", { name: "Delete product…" }),
	);
	return screen.getByRole("dialog", { name: "Delete Test yogurt?" });
};

const confirmationField = () =>
	screen.getByLabelText("Paste or type the barcode to confirm");

const stubClipboard = (writeText: (text: string) => Promise<void>) => {
	Object.defineProperty(window.navigator, "clipboard", {
		value: { writeText },
		configurable: true,
	});
};

describe("CatalogProductDeletion", () => {
	beforeEach(() => {
		mocks.goto.mockReset();
		mocks.goto.mockResolvedValue(undefined);
	});

	afterEach(() => {
		Reflect.deleteProperty(window.navigator, "clipboard");
		vi.unstubAllGlobals();
	});

	it("explains what is removed and what stays, with the product's own barcode", async () => {
		render(CatalogProductDeletion, product);
		expect(
			screen.getByRole("heading", { name: "Remove from the catalog" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

		await fireEvent.click(
			screen.getByRole("button", { name: "Delete product…" }),
		);
		const dialog = screen.getByRole("dialog", { name: "Delete Test yogurt?" });

		expect(dialog).toHaveTextContent("It can’t be undone.");
		expect(dialog).toHaveTextContent(
			"People’s own foods, lists and saved recipes keep their copies.",
		);
		expect(dialog).toHaveTextContent(
			"Scanning this barcode will look it up again as a new product.",
		);
		expect(dialog).toHaveTextContent("00076808006568");
		expect(dialog).not.toHaveTextContent(/example/i);
		expect(dialog).not.toHaveTextContent(/supabase/i);
	});

	it("unlocks Delete product only for the product's barcode, typed or pasted", async () => {
		await openDialog();
		const deleteButton = screen.getByRole("button", {
			name: "Delete product",
		});
		expect(deleteButton).toBeDisabled();

		await fireEvent.input(confirmationField(), {
			target: { value: "00076808006575" },
		});
		expect(deleteButton).toBeDisabled();

		await fireEvent.input(confirmationField(), {
			target: { value: "0007680800656" },
		});
		expect(deleteButton).toBeDisabled();

		// A pasted UPC-A with spaces is the same product barcode.
		await fireEvent.input(confirmationField(), {
			target: { value: "0 76808 00656 8" },
		});
		expect(deleteButton).toBeEnabled();
	});

	it("copies the barcode and says so", async () => {
		const writeText = vi.fn(async () => undefined);
		stubClipboard(writeText);
		await openDialog();

		await fireEvent.click(screen.getByRole("button", { name: "Copy barcode" }));

		expect(writeText).toHaveBeenCalledWith("00076808006568");
		expect(
			await screen.findByRole("button", { name: "Barcode copied" }),
		).toBeInTheDocument();
		expect(screen.getByRole("status")).toHaveTextContent("Barcode copied.");
	});

	it("tells the operator to select or type the barcode when copying is refused", async () => {
		const writeText = vi.fn(async () => {
			throw new DOMException("Denied", "NotAllowedError");
		});
		stubClipboard(writeText);
		await openDialog();

		await fireEvent.click(screen.getByRole("button", { name: "Copy barcode" }));

		expect(
			await screen.findByText(
				"Copying didn’t work here. Select the barcode, or type it below.",
			),
		).toBeInTheDocument();
	});

	it("deletes through the route and returns to Data operations", async () => {
		const fetchMock = vi.fn(async () =>
			jsonResponse({
				result: {
					purgeId: "purge-id",
					normalizedBarcode: "00076808006568",
					deleted: true,
					counts: {},
					storageObjectsDeleted: 1,
				},
			}),
		);
		vi.stubGlobal("fetch", fetchMock);
		await openDialog();

		await fireEvent.input(confirmationField(), {
			target: { value: "00076808006568" },
		});
		await fireEvent.click(
			screen.getByRole("button", { name: "Delete product" }),
		);

		await vi.waitFor(() =>
			expect(mocks.goto).toHaveBeenCalledWith(
				"/profile/privileged-tools/data-operations?productDeleted=recorded",
				{ replace: true },
			),
		);
		expect(fetchMock).toHaveBeenCalledWith(
			"/api/moderation/product-purge",
			expect.objectContaining({ method: "POST" }),
		);
		const [, init] = fetchMock.mock.calls[0] as unknown as [
			string,
			RequestInit,
		];
		expect(JSON.parse(String(init.body))).toEqual({
			barcode: "00076808006568",
			confirmationBarcode: "00076808006568",
		});
	});

	it("stays open with the server's plain message when the deletion fails", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				jsonResponse(
					{
						message:
							"This product is no longer in the catalog. Go back to Data operations.",
					},
					404,
				),
			),
		);
		await openDialog();

		await fireEvent.input(confirmationField(), {
			target: { value: "00076808006568" },
		});
		await fireEvent.click(
			screen.getByRole("button", { name: "Delete product" }),
		);

		expect(
			await screen.findByText(
				"This product is no longer in the catalog. Go back to Data operations.",
			),
		).toBeInTheDocument();
		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(mocks.goto).not.toHaveBeenCalled();
	});
});
