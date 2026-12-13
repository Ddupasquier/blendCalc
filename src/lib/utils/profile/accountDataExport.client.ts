import { createUserFacingErrorFromResponse } from "$lib/utils/errors/userFacingErrors";
import {
	ACCOUNT_DATA_EXPORT_ENDPOINT,
	getLocalAccountDataExportFileName,
} from "./accountDataExport";

/** How long the archive's object URL outlives the click that starts its download. */
const ACCOUNT_DATA_EXPORT_OBJECT_URL_LIFETIME_MS = 60_000;

/**
 * Asks the server for the signed-in owner's archive and hands it to the browser's
 * download flow. Throws a user-facing error when the server refuses or fails.
 */
export const downloadAccountDataExport = async (
	fetcher: typeof fetch = fetch,
) => {
	const response = await fetcher(ACCOUNT_DATA_EXPORT_ENDPOINT, {
		method: "POST",
		credentials: "same-origin",
		headers: { accept: "application/zip" },
	});
	if (!response.ok) {
		throw await createUserFacingErrorFromResponse(
			response,
			"ACCOUNT_DATA_EXPORT_FAILED",
		);
	}

	// The server dates its attachment in UTC; the saved file carries the local date.
	const fileName = getLocalAccountDataExportFileName(new Date());
	const objectUrl = URL.createObjectURL(await response.blob());
	const anchor = document.createElement("a");
	anchor.href = objectUrl;
	anchor.download = fileName;
	anchor.rel = "noopener";
	anchor.hidden = true;
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	setTimeout(
		() => URL.revokeObjectURL(objectUrl),
		ACCOUNT_DATA_EXPORT_OBJECT_URL_LIFETIME_MS,
	);
	return { fileName };
};
