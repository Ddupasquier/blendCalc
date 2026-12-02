/** Exact calculator surfaces; inventory, private presets and account pages stay protected. */
const GUEST_CALCULATOR_PATHS = new Set([
	"/mix",
	"/mix/new",
	"/mix/options",
	"/mix/reorganize",
	"/mix/save",
	"/mix/reset-goals",
	"/mix/clear-ingredients",
	"/mix/reset-all",
	"/mix/ingredients/add",
	"/mix/ingredients/barcode-scanner",
	"/mix/ingredients/manual-entry",
]);

export const isGuestCalculatorPath = (pathname: string): boolean => {
	if (GUEST_CALCULATOR_PATHS.has(pathname)) return true;
	const conversion = pathname.match(
		/^\/mix\/ingredients\/(-?\d+)\/conversion-details$/,
	);
	if (conversion) return Number.isSafeInteger(Number(conversion[1]));
	if (!/^\/mix\/warnings\/[^/]{1,200}$/.test(pathname)) return false;
	try {
		const warning = decodeURIComponent(pathname.slice("/mix/warnings/".length));
		return ![...warning].some(
			(character) =>
				character.charCodeAt(0) <= 31 ||
				character.charCodeAt(0) === 127 ||
				character === "\\" ||
				character === "/",
		);
	} catch {
		return false;
	}
};
