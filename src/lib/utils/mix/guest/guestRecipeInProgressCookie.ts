/**
 * A hint, never a source of truth: this cookie only says that a signed-out recipe is
 * in progress in this browser. The calculator's server load reads it so a returning
 * guest's first response holds the recipe's place instead of the start screen. Once
 * the page runs, the session's start choice (`guestRecipeStart.ts`) and the recovered
 * recipe (`guestMixDraft.ts`) decide what shows, and the page rewrites the hint.
 */
export const GUEST_RECIPE_IN_PROGRESS_COOKIE_NAME =
	"blendcalc-guest-recipe-in-progress-v1";
/** Only the calculator's own addresses receive the hint. */
export const GUEST_RECIPE_IN_PROGRESS_COOKIE_PATH = "/mix";
/**
 * Longer than the 24-hour recovery on purpose: a tab left open keeps its start choice
 * for the whole session, and the hint has to outlast it. A stale hint costs one
 * placeholder before the start screen; a missing one would flash the start screen.
 */
export const GUEST_RECIPE_IN_PROGRESS_COOKIE_MAX_AGE_SECONDS =
	30 * 24 * 60 * 60;

const IN_PROGRESS_VALUE = "1";

/** Whether a request's cookie value says a signed-out recipe is in progress. */
export const readGuestRecipeInProgressCookie = (
	value: string | undefined | null,
) => value === IN_PROGRESS_VALUE;

/** The `document.cookie` assignment that sets the hint, or removes it. */
export const serializeGuestRecipeInProgressCookie = (
	inProgress: boolean,
	secure: boolean,
) =>
	`${GUEST_RECIPE_IN_PROGRESS_COOKIE_NAME}=${inProgress ? IN_PROGRESS_VALUE : ""}; Path=${GUEST_RECIPE_IN_PROGRESS_COOKIE_PATH}; Max-Age=${inProgress ? GUEST_RECIPE_IN_PROGRESS_COOKIE_MAX_AGE_SECONDS : 0}; SameSite=Lax${secure ? "; Secure" : ""}`;

/** Sets or removes the hint from the browser; a refused cookie only costs the hint. */
export const writeGuestRecipeInProgressCookie = (inProgress: boolean) => {
	try {
		document.cookie = serializeGuestRecipeInProgressCookie(
			inProgress,
			location.protocol === "https:",
		);
	} catch {
		/* The calculator works the same without the hint. */
	}
};
