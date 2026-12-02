import { json } from "@sveltejs/kit";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	beginCatalogIntakeRequest: vi.fn(),
	completeCatalogIntakeRequest: vi.fn(),
	assertCanSubmitSharedProduct: vi.fn(),
	assertCanSubmitGuestProduct: vi.fn(),
	getOrCreateGuestProductActor: vi.fn(),
	submitCatalogIntake: vi.fn(),
	uploadProductEvidence: vi.fn(),
}));

vi.mock("$lib/server/products/catalogIntakeRequest.server", () => ({
	beginCatalogIntakeRequest: mocks.beginCatalogIntakeRequest,
	completeCatalogIntakeRequest: mocks.completeCatalogIntakeRequest,
}));

vi.mock("$lib/server/products/guestProductActor.server", () => ({
	getOrCreateGuestProductActor: mocks.getOrCreateGuestProductActor,
}));

vi.mock("$lib/server/products/catalog.server", () => ({
	assertCanSubmitSharedProduct: mocks.assertCanSubmitSharedProduct,
	assertCanSubmitGuestProduct: mocks.assertCanSubmitGuestProduct,
	ProductSubmissionBlockedError: class ProductSubmissionBlockedError extends Error {},
}));

vi.mock("$lib/server/products/catalogIntake.server", () => ({
	submitCatalogIntake: mocks.submitCatalogIntake,
}));

vi.mock("$lib/server/products/productEvidence.server", () => ({
	uploadProductEvidence: mocks.uploadProductEvidence,
}));

import { POST } from "../../src/routes/api/intake/v1/product-observations/+server";
import { POST as legacySubmissionPOST } from "../../src/routes/api/products/submissions/+server";

const food = {
	fdcId: -1,
	description: "Trader Joe's Peanut Butter",
	barcode: "00000000119993",
	barcodeSource: "open-food-facts",
	foodNutrients: [],
};

const createEvent = ({
	consentToShare,
	apiKey,
	userId = "qa-user-id",
}: {
	consentToShare: boolean;
	apiKey?: string;
	userId?: string | null;
}) => {
	const formData = new FormData();
	formData.set("food", JSON.stringify(food));
	if (consentToShare) formData.set("consentToShare", "true");
	formData.set("submissionIntent", "catalog_share");

	return {
		url: new URL("http://localhost:5173/api/intake/v1/product-observations"),
		cookies: {},
		locals: {
			getVerifiedUser: vi
				.fn()
				.mockResolvedValue(userId ? { id: userId } : null),
		},
		request: new Request(
			"http://localhost:5173/api/intake/v1/product-observations",
			{
				method: "POST",
				headers: apiKey ? { "x-blendcalc-api-key": apiKey } : undefined,
				body: formData,
			},
		),
	};
};

describe("catalog submission route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.beginCatalogIntakeRequest.mockReset().mockResolvedValue({
			handle: {
				requestId: "ledger-request",
				fingerprint: "hash",
				userId: "qa-user-id",
			},
		});
		mocks.completeCatalogIntakeRequest.mockReset().mockResolvedValue(undefined);
		mocks.getOrCreateGuestProductActor.mockResolvedValue("opaque-guest-id");
		mocks.assertCanSubmitGuestProduct.mockResolvedValue(undefined);
		mocks.assertCanSubmitSharedProduct.mockResolvedValue(undefined);
		mocks.uploadProductEvidence.mockResolvedValue({});
		mocks.submitCatalogIntake.mockResolvedValue({
			status: "pending",
			message: "The product is waiting for review.",
			evidenceAccepted: true,
		});
	});

	it("keeps the legacy app endpoint as a compatibility alias", () => {
		expect(legacySubmissionPOST).toBe(POST);
	});

	it("creates exactly one submission after explicit sharing consent", async () => {
		const response = await POST(createEvent({ consentToShare: true }) as never);

		expect(response.status).toBe(201);
		expect(await response.json()).toEqual({
			status: "pending",
			message: "The product is waiting for review.",
			evidenceAccepted: true,
		});
		expect(mocks.submitCatalogIntake).toHaveBeenCalledOnce();
		expect(mocks.submitCatalogIntake).toHaveBeenCalledWith({
			actorUserId: "qa-user-id",
			food,
			evidencePaths: {},
			reviewFlags: [],
			frontImageCrop: null,
			intent: "catalog_share",
		});
	});

	it("rejects a request without explicit sharing consent", async () => {
		await expect(
			POST(createEvent({ consentToShare: false }) as never),
		).rejects.toMatchObject({ status: 400 });

		expect(mocks.uploadProductEvidence).not.toHaveBeenCalled();
		expect(mocks.assertCanSubmitSharedProduct).not.toHaveBeenCalled();
		expect(mocks.submitCatalogIntake).not.toHaveBeenCalled();
	});

	it("accepts explicit guest sharing through the same qualification pipeline without a private save", async () => {
		const response = await POST(
			createEvent({ consentToShare: true, userId: null }) as never,
		);
		expect(response.status).toBe(201);
		expect(mocks.assertCanSubmitSharedProduct).not.toHaveBeenCalled();
		expect(mocks.assertCanSubmitGuestProduct).toHaveBeenCalledWith(
			"opaque-guest-id",
		);
		expect(mocks.uploadProductEvidence).toHaveBeenCalledWith(
			null,
			{},
			"opaque-guest-id",
		);
		expect(mocks.submitCatalogIntake).toHaveBeenCalledWith(
			expect.objectContaining({
				actorUserId: null,
				actorGuestId: "opaque-guest-id",
				food,
			}),
		);
	});

	it("does not use an API key as a contribution identity or bypass consent", async () => {
		await expect(
			POST(
				createEvent({
					consentToShare: false,
					apiKey: `bc_test_${"A".repeat(43)}`,
					userId: null,
				}) as never,
			),
		).rejects.toMatchObject({ status: 400 });
		expect(mocks.getOrCreateGuestProductActor).not.toHaveBeenCalled();
		expect(mocks.submitCatalogIntake).not.toHaveBeenCalled();
	});

	it("rejects cross-site guest contributions before creating an actor or storing evidence", async () => {
		const event = createEvent({ consentToShare: true, userId: null });
		event.request.headers.set("origin", "https://attacker.example");
		await expect(POST(event as never)).rejects.toMatchObject({ status: 403 });
		expect(mocks.getOrCreateGuestProductActor).not.toHaveBeenCalled();
		expect(mocks.uploadProductEvidence).not.toHaveBeenCalled();
	});
	it("acquires the actor-scoped request before evidence and finalizes only after qualification", async () => {
		const response = await POST(createEvent({ consentToShare: true }) as never);
		expect(
			mocks.beginCatalogIntakeRequest.mock.invocationCallOrder[0],
		).toBeLessThan(mocks.uploadProductEvidence.mock.invocationCallOrder[0]);
		expect(mocks.submitCatalogIntake.mock.invocationCallOrder[0]).toBeLessThan(
			mocks.completeCatalogIntakeRequest.mock.invocationCallOrder[0],
		);
		expect(response.headers.get("idempotency-completed")).toBe("true");
	});
	it("replays a terminal response before new eligibility, evidence or catalog work", async () => {
		mocks.beginCatalogIntakeRequest.mockResolvedValue({
			replay: json(
				{ status: "pending", message: "Original response" },
				{ status: 201 },
			),
		});
		const response = await POST(createEvent({ consentToShare: true }) as never);
		expect(await response.json()).toEqual({
			status: "pending",
			message: "Original response",
		});
		expect(mocks.assertCanSubmitSharedProduct).not.toHaveBeenCalled();
		expect(mocks.uploadProductEvidence).not.toHaveBeenCalled();
		expect(mocks.submitCatalogIntake).not.toHaveBeenCalled();
		expect(mocks.completeCatalogIntakeRequest).not.toHaveBeenCalled();
	});
	it.each(["conflict", "in_progress"])(
		"does not mutate catalog or evidence when the key is %s",
		async () => {
			mocks.beginCatalogIntakeRequest.mockRejectedValue({ status: 409 });
			await expect(
				POST(createEvent({ consentToShare: true }) as never),
			).rejects.toMatchObject({ status: 409 });
			expect(mocks.uploadProductEvidence).not.toHaveBeenCalled();
			expect(mocks.submitCatalogIntake).not.toHaveBeenCalled();
		},
	);
	it("records a safe failed terminal response without raw pipeline details", async () => {
		mocks.submitCatalogIntake.mockRejectedValue(
			new Error("secret internal provider detail"),
		);
		const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
		const response = await POST(createEvent({ consentToShare: true }) as never);
		expect(response.status).toBe(500);
		expect(await response.clone().text()).not.toContain("secret internal");
		expect(mocks.completeCatalogIntakeRequest).toHaveBeenCalledWith(
			expect.any(Object),
			response,
		);
		errorLog.mockRestore();
	});
	it("does not record a contradictory failure when completion of a successful catalog operation is uncertain", async () => {
		mocks.completeCatalogIntakeRequest.mockRejectedValue({ status: 503 });
		await expect(
			POST(createEvent({ consentToShare: true }) as never),
		).rejects.toMatchObject({ status: 503 });
		expect(mocks.completeCatalogIntakeRequest).toHaveBeenCalledOnce();
		expect(mocks.submitCatalogIntake).toHaveBeenCalledOnce();
	});
});
