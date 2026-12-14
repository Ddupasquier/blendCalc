import { describe, expect, it, vi } from "vitest";
import {
	canCopyRecipeText,
	canShareRecipeImage,
	canShareRecipeText,
	copyRecipeLink,
	deliverRecipeImage,
	deliverRecipeText,
	isShareCancellation,
	type RecipeShareNavigator,
} from "$lib/utils/recipes/recipeShareDelivery";

const payload = { title: "Berry Test", text: "Berry Test\n\nIngredients" };
const file = new File(["png"], "berry-test-blendcalc-story.png", {
	type: "image/png",
});
const cancellation = () => new DOMException("Share canceled", "AbortError");

describe("recipe share delivery", () => {
	it("prefers the device share sheet for text and reports a completed share", async () => {
		const share = vi.fn(async () => undefined);
		const navigatorLike: RecipeShareNavigator = {
			share,
			clipboard: { writeText: vi.fn(async () => undefined) },
		};

		expect(canShareRecipeText(navigatorLike)).toBe(true);
		await expect(deliverRecipeText(payload, navigatorLike)).resolves.toBe(
			"shared",
		);
		expect(share).toHaveBeenCalledWith(payload);
		expect(navigatorLike.clipboard?.writeText).not.toHaveBeenCalled();
	});

	it("treats a closed share sheet as cancellation, not failure", async () => {
		expect(isShareCancellation(cancellation())).toBe(true);
		expect(isShareCancellation(new Error("boom"))).toBe(false);
		await expect(
			deliverRecipeText(payload, {
				share: async () => {
					throw cancellation();
				},
			}),
		).resolves.toBe("cancelled");
	});

	it("reports a share that the browser refused without silently copying instead", async () => {
		const writeText = vi.fn(async () => undefined);
		await expect(
			deliverRecipeText(payload, {
				share: async () => {
					throw new DOMException("Not allowed", "NotAllowedError");
				},
				clipboard: { writeText },
			}),
		).resolves.toBe("failed");
		expect(writeText).not.toHaveBeenCalled();
	});

	it("copies readable text when the share sheet is unavailable", async () => {
		const writeText = vi.fn(async () => undefined);
		const navigatorLike: RecipeShareNavigator = { clipboard: { writeText } };

		expect(canShareRecipeText(navigatorLike)).toBe(false);
		expect(canCopyRecipeText(navigatorLike)).toBe(true);
		await expect(deliverRecipeText(payload, navigatorLike)).resolves.toBe(
			"copied",
		);
		expect(writeText).toHaveBeenCalledWith(payload.text);
	});

	it("reports a clipboard that refuses the write", async () => {
		await expect(
			deliverRecipeText(payload, {
				clipboard: {
					writeText: async () => {
						throw new DOMException("Denied", "NotAllowedError");
					},
				},
			}),
		).resolves.toBe("failed");
	});

	it("reports when neither sharing nor copying exists", async () => {
		await expect(deliverRecipeText(payload, {})).resolves.toBe("unavailable");
		await expect(deliverRecipeText(payload, undefined)).resolves.toBe(
			"unavailable",
		);
	});

	it("shares an image only when the browser confirms file sharing", async () => {
		const share = vi.fn(async () => undefined);
		const navigatorLike: RecipeShareNavigator = {
			share,
			canShare: (data) => Array.isArray(data.files) && data.files.length === 1,
		};

		expect(canShareRecipeImage(file, navigatorLike)).toBe(true);
		await expect(
			deliverRecipeImage({ ...payload, file }, navigatorLike),
		).resolves.toBe("shared");
		expect(share).toHaveBeenCalledWith({ files: [file], ...payload });
	});

	it("reports unsupported image sharing without calling share", async () => {
		const share = vi.fn(async () => undefined);
		expect(canShareRecipeImage(file, { share })).toBe(false);
		expect(canShareRecipeImage(file, { share, canShare: () => false })).toBe(
			false,
		);
		expect(
			canShareRecipeImage(file, {
				share,
				canShare: () => {
					throw new TypeError("files unsupported");
				},
			}),
		).toBe(false);
		await expect(
			deliverRecipeImage({ ...payload, file }, { share }),
		).resolves.toBe("unsupported");
		expect(share).not.toHaveBeenCalled();
	});

	it("distinguishes a cancelled image share from a failed one", async () => {
		await expect(
			deliverRecipeImage(
				{ ...payload, file },
				{
					canShare: () => true,
					share: async () => {
						throw cancellation();
					},
				},
			),
		).resolves.toBe("cancelled");
		await expect(
			deliverRecipeImage(
				{ ...payload, file },
				{
					canShare: () => true,
					share: async () => {
						throw new Error("Share target crashed");
					},
				},
			),
		).resolves.toBe("failed");
	});

	it("copies a recipe link and reports a missing or refusing clipboard", async () => {
		const writeText = vi.fn(async () => undefined);
		const link = "https://www.blendcalc.food/r/AbCdEf1234";
		await expect(
			copyRecipeLink(link, { clipboard: { writeText } }),
		).resolves.toBe(true);
		expect(writeText).toHaveBeenCalledWith(link);
		await expect(copyRecipeLink(link, {})).resolves.toBe(false);
		await expect(
			copyRecipeLink(link, {
				clipboard: {
					writeText: async () => {
						throw new Error("Permission denied");
					},
				},
			}),
		).resolves.toBe(false);
	});
});
