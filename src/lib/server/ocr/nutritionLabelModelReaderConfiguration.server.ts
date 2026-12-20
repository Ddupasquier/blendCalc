import * as env from "$app/env/private";

/** The hosted reader's key, or null when label reading stays on text recognition. */
export const getNutritionLabelModelReaderApiKey = () =>
	env.ANTHROPIC_API_KEY?.trim() || null;
