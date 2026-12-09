# Saved Recipes

Routes: `/saved`, `/saved/sort` and `/saved/recipes/{recipeId}/recall-notice`

Saved Recipes lets users find, inspect, load, share, and remove reusable food
combinations.

## Collection Controls

- Search by recipe name or ingredient name.
- Filter recipes by current ingredient warnings or active recalls, then sort by Newest
  first, Oldest first, or Name A–Z through the shared route-backed filter-and-sort
  sheet. A recipe matches when at least one ingredient matches the selected safety
  filter. Do not use a native select in the toolbar.
- Use progressive `Load more` and `Return to top`; do not use numbered pagination.
- On compact screens, downward list scrolling retracts the title and search/sort
  controls. A short upward scroll reveals them before the list reaches the top.
- Reduced motion removes the movement without changing visibility behavior.

## Recipe Cards

Each recipe uses the shared animated collapse and starts closed.

The closed header shows:

- recipe name;
- total calories when supported by the saved data;
- ingredient and recipe-serving counts;
- a danger `Active recall` pill naming each ingredient in a current official recall,
  whose accessible name lists those foods; it appears for exactly the recipes the
  `Recipes with active recalls` filter matches;
- a warning pill naming each saved food setting the recipe's ingredients conflict with,
  whose accessible name lists the foods for each setting;
- one explicitly labelled overall Goal match percentage built from every goal with nutrient evidence; deficits and overages both lower the result;
- an immediately visible Open in Mix action, separate from the detail disclosure.

The expanded body shows:

- creation date and ingredient count;
- when any ingredient is in a current official recall, the same recall notice
  Ingredients shows (identical title and `View recall details` action, with the
  summary written for a recipe's ingredient) followed by the recalled ingredient
  names, before any food-settings summary. Its details action opens the shared
  official-notice sheet, listing every notice once, at
  `/saved/recipes/{recipeId}/recall-notice`; dismissal and browser Back return to
  `/saved` without resetting search, filter or sort, and the sheet closes when the
  recipe is no longer listed with a recall;
- when ingredients conflict with saved food settings, the same
  `Conflicts with your food settings` summary Mix shows, grouped by setting with each
  food listed once;
- up to eight compact ingredient pills using category symbols rather than product
  photos;
- pills packed into bounded rows so no label leaves the card;
- a disclosure for the remaining ingredients instead of an inner scrolling list;
- every supported goal percentage, omitting nutrients with no reported or derived
  evidence rather than displaying zero;
- compact Favorite, Share and confirmed Delete actions.

Recall state is the server's current evaluation of each saved ingredient's shared
product or barcode against the synchronized official-alert data at load time, shared
by the page and `/api/saved-recipes`; it is not the snapshot saved with the recipe and
makes no provider call. While that monitoring data is unavailable, the saved snapshot's
alerts stay visible rather than disappearing.

Before opening, read the current account draft and goals together through the captured
account context. Empty or verified unchanged loaded drafts open directly; new unsaved
or changed drafts require an explicit replacement decision. Recheck the draft snapshot
before confirmed replacement, preserve cancel without writes and return focus to the
opener. Pass the exact checked state token into the atomic restoration boundary; a
changed draft or account prevents that replacement, and the client never silently
refreshes the token to overwrite newer work. Confirmed success updates the temporary
browser draft and loaded-recipe pointer. Read, stale-state and transport failures keep
actionable retry/review guidance; a lost response does not establish whether a commit
occurred, so do not promise unchanged cloud state from a network failure. Ordinary later
autosaves are outside this operation's optimistic concurrency boundary.

Loading a recipe restores its selected nutrients, goals, foods, serving amounts, and
units from the saved recipe snapshot, then navigates to Mix. It never adds or moves
Fridge or Shopping items. Legacy recipes may resolve missing snapshots from inventory;
unavailable foods receive an explanation rather than fabricated nutrition.
When opened from Mix with `?next=add-ingredients`, successful loading opens the
Mix ingredient picker immediately. Only that exact modifier is accepted; it never becomes
an arbitrary redirect. Loading or deleting shows focused pending and error states. Delete uses the shared
two-step confirmation.

## Sharing And Copying

Share uses the device share sheet when supported and otherwise copies readable text.
Both paths include the recipe name, saved ingredient amounts, selected nutrition and
`Created with blendCalc`. Sharing or cancelling does not modify the recipe.

A nutrition total is complete only when every ingredient has a usable numeric amount
on its saved serving basis. Missing data or an unavailable exact serving conversion
produces a labeled known subtotal and an incomplete-total explanation. If no ingredient
has calculable data, the selected nutrient is unknown rather than zero. A reported zero
remains zero; incompatible units never form one total. This export rule does not change
Mix calculation fallback or stored food data.

## Empty And Loading States

Use the quiet open-page presentation and shared circular icon framing established by
Ingredients. Do not wrap simple loading, no-results, or empty-library copy in an extra
bordered card. A filtered empty state clears the search; an empty library routes to Mix.

## Favorites

The expanded card uses the shared outlined/filled star and accessible pressed state.
Favoriting is private and does not load, share or modify the recipe. The existing filter
sheet offers Favorites only independently of warning/recall filters. The server owns
favorite matching, deterministic sorting, counts and pagination. Unfavoriting removes a
recipe from that selected view; empty/error states allow clearing filters or retrying.
Deleting the recipe cascades its favorite. Refresh restores account state; failed writes
restore the prior visible state and retain retry guidance.
