/**
 * Delivery of a shared recipe through the device share sheet or the clipboard. The
 * browser capabilities are injected so every outcome can be proven without a browser.
 */
type RecipeTextDeliveryOutcome =
	"shared" | "copied" | "cancelled" | "unavailable" | "failed";

type RecipeImageDeliveryOutcome =
	"shared" | "cancelled" | "unsupported" | "failed";

export type RecipeShareNavigator = {
	share?: (data: ShareData) => Promise<void>;
	canShare?: (data: ShareData) => boolean;
	clipboard?: { writeText?: (text: string) => Promise<void> };
};

type RecipeTextDelivery = { title: string; text: string };
type RecipeImageDelivery = RecipeTextDelivery & { file: File };

const getBrowserNavigator = (): RecipeShareNavigator | undefined =>
	typeof navigator === "undefined"
		? undefined
		: (navigator as RecipeShareNavigator);

/** A user closing the share sheet is not a failure. */
export const isShareCancellation = (error: unknown) =>
	error instanceof DOMException && error.name === "AbortError";

export const canShareRecipeText = (browserNavigator = getBrowserNavigator()) =>
	typeof browserNavigator?.share === "function";

export const canCopyRecipeText = (browserNavigator = getBrowserNavigator()) =>
	typeof browserNavigator?.clipboard?.writeText === "function";

export const deliverRecipeText = async (
	{ title, text }: RecipeTextDelivery,
	browserNavigator = getBrowserNavigator(),
): Promise<RecipeTextDeliveryOutcome> => {
	if (typeof browserNavigator?.share === "function") {
		try {
			await browserNavigator.share({ title, text });
			return "shared";
		} catch (error) {
			return isShareCancellation(error) ? "cancelled" : "failed";
		}
	}
	const writeText = browserNavigator?.clipboard?.writeText;
	if (typeof writeText === "function") {
		try {
			await writeText.call(browserNavigator?.clipboard, text);
			return "copied";
		} catch {
			return "failed";
		}
	}
	return "unavailable";
};

/** Copies a recipe link; false when the clipboard is missing or refuses. */
export const copyRecipeLink = async (
	url: string,
	browserNavigator = getBrowserNavigator(),
): Promise<boolean> => {
	const writeText = browserNavigator?.clipboard?.writeText;
	if (typeof writeText !== "function") return false;
	try {
		await writeText.call(browserNavigator?.clipboard, url);
		return true;
	} catch {
		return false;
	}
};

export const canShareRecipeImage = (
	file: File,
	browserNavigator = getBrowserNavigator(),
) => {
	if (
		typeof browserNavigator?.share !== "function" ||
		typeof browserNavigator.canShare !== "function"
	)
		return false;
	try {
		return browserNavigator.canShare({ files: [file] }) === true;
	} catch {
		return false;
	}
};

export const deliverRecipeImage = async (
	{ file, title, text }: RecipeImageDelivery,
	browserNavigator = getBrowserNavigator(),
): Promise<RecipeImageDeliveryOutcome> => {
	const share = browserNavigator?.share;
	if (
		typeof share !== "function" ||
		!canShareRecipeImage(file, browserNavigator)
	)
		return "unsupported";
	try {
		await share.call(browserNavigator, { files: [file], title, text });
		return "shared";
	} catch (error) {
		return isShareCancellation(error) ? "cancelled" : "failed";
	}
};
