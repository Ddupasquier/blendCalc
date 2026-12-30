import * as env from "$app/env/private";

/**
 * The hosted model reader's key, or null when label reading stays on text
 * recognition and product photos are placed by text recognition alone.
 */
export const getModelReaderApiKey = () => env.ANTHROPIC_API_KEY?.trim() || null;
