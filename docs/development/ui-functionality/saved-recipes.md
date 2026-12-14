# Saved Recipes

Routes: `/saved`, `/saved/sort` and `/saved/recipes/{recipeId}/recall-notice`; public
recipe links open `/r/{code}`.

Saved Recipes lets users find, inspect, load, share, and remove reusable food
combinations.

## Quick Navigation

| Flow                | Sections                                                                          |
| ------------------- | --------------------------------------------------------------------------------- |
| Find recipes        | [Collection Controls](#collection-controls)                                       |
| Inspect and open    | [Recipe Cards](#recipe-cards)                                                     |
| Share a recipe      | [Sharing And Copying](#sharing-and-copying) and [Recipe Links](#recipe-links)     |
| Empty and favorites | [Empty And Loading States](#empty-and-loading-states) and [Favorites](#favorites) |

## Collection Controls

- Search by recipe name or ingredient name.
- Filter recipes by current ingredient warnings or active recalls, then sort by Newest
  first, Oldest first, or Name A–Z through the shared route-backed filter-and-sort
  sheet. A recipe matches when at least one ingredient matches the selected safety
  filter. Choices apply as they are made; the sheet stays open, announcing the matching
  count, until it is closed. Do not use a native select in the toolbar.
- Use progressive `Load more` and `Return to top`; do not use numbered pagination.
- On compact screens, downward list scrolling retracts the title and search/sort
  controls. A short upward scroll reveals them before the list reaches the top.
- Reduced motion removes the movement without changing visibility behavior.

## Recipe Cards

Each recipe uses the shared animated collapse and starts closed.

The summary leads the card whether it is open or closed. It shows:

- recipe name;
- total calories when supported by the saved data;
- ingredient and recipe-serving counts;
- a danger `Active recall` pill naming each ingredient in a current official recall,
  whose accessible name lists those foods; it appears for exactly the recipes the
  `Recipes with active recalls` filter matches;
- a warning pill naming each saved food setting the recipe's ingredients conflict with,
  whose accessible name lists the foods for each setting;
- one explicitly labelled overall Goal match percentage built from every goal with nutrient evidence; deficits and overages both lower the result.

Below the disclosure, a compact soft Open in Mix action stays visible at the card's end
edge, separate from the detail disclosure.

The expanded body shows:

- the saved date;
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
- every supported goal percentage in neutral pills, omitting nutrients with no
  reported or derived evidence rather than displaying zero; only a met goal keeps the
  success tone, because progress is not a warning;
- labelled Favorite, Share and Delete actions with their icons. Favorite keeps its
  visible word and shows its state through the filled star and pressed state. Delete
  becomes a red Confirm step through the shared two-step confirmation.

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

The card's Share control opens the `Share recipe` bottom sheet, which names the
recipe and offers a recipe link and two user-initiated deliveries:

- **Recipe link**. Until the owner creates one, the sheet offers
  `Create a recipe link` and says that anyone with the link can see the recipe's name,
  ingredients and nutrition. Once a link exists the sheet shows its full address in a
  read-only field, `Copy link`, a `Share the link` list (Text message, Email, WhatsApp,
  Facebook, Messenger on touch phones only, X, Threads, Bluesky, Reddit, Pinterest,
  LinkedIn and Telegram, each prefilled with the recipe name and link, the web
  destinations opening in a new tab) and a two-step `Turn off link`. Checking, creating,
  copying and turning off each report focused progress, success and retryable errors.
  See [Recipe Links](#recipe-links).
- **Share recipe text**, labelled **Copy recipe text** when the device has no share
  sheet. The text holds the recipe name, `Makes N servings` when the recipe makes more
  than one serving, saved ingredient amounts, selected nutrition totals, the
  incompleteness note when it applies, `Created with blendCalc` and, as its last line,
  the recipe's own link when one is on, otherwise the canonical HTTPS blendCalc link
  from the brand configuration.
- **Create Story image**, an optional 1080×1920 PNG drawn in the browser from the same
  share snapshot. It shows the blendCalc cup and wordmark, the recipe name on up to
  three lines, the ingredient and serving counts, the ingredient list, a `Nutrition`
  block labelled `Estimates · whole recipe`, the incompleteness note when it applies,
  `Created with blendCalc` and the readable link `www.blendcalc.food`, all inside the
  Story safe area. The preview carries alternative text describing its contents.
  `Share Story image` appears only when the browser confirms it can share files;
  `Download Story image` is always offered and names the file after the recipe. When
  the browser cannot draw images the action stays visible but disabled with an
  explanation, and text sharing remains available.

Text and image render one snapshot under the same serving conversion and nutrition
rules. A nutrition total is complete only when every ingredient has a usable numeric
amount on its saved serving basis. Missing data or an unavailable exact serving
conversion produces a labelled known subtotal (`known; total incomplete (1 of 2
ingredients)` in text, `Known subtotal · 1 of 2 ingredients` in the image) and the
incompleteness note. If no ingredient has calculable data, the selected nutrient is
unknown rather than zero. A reported zero remains zero; incompatible units never form
one total. Nutrition is always whole-recipe and labelled as estimates. This export rule
does not change Mix calculation fallback or stored food data.

Overflow is explicit, never silent: a name longer than three lines ends with an
ellipsis, a row that does not fit its column is shortened with an ellipsis, and
ingredients or nutrients that do not fit become `+ N more ingredients` and
`+ N more nutrients` rows. The preview caption and alternative text repeat those counts
and point to the recipe text, which always lists everything.

Sharing text or an image, copying, downloading, closing the device share sheet, an
unsupported image share and a failed creation or share never modify the recipe or
publish it. Only `Create a recipe link` makes a page, readable by whoever has its
address. Closing the sheet discards the preview and returns focus to the Share control.

### Recipe Links

A recipe has at most one link, `/r/<code>`, where the code is 10 random letters and
digits. Creating a link again returns the same code. `Turn off link` deletes it at once,
and a later link gets a new code, so an old address never reopens the recipe. Deleting
the recipe deletes its link. Only the signed-in owner can create, see or turn off a
recipe's link; the server derives the owner from the session.

The public page reads the recipe as it is saved now, so renaming or editing it changes
what the link shows. Anyone, signed in or not, sees the recipe name, the ingredient and
serving counts, saved ingredient amounts, the selected whole-recipe nutrition estimates
with the same complete, known-subtotal and unknown rules as the recipe text, the
incompleteness note, and an `Active recall` notice with the official alert details
when an ingredient matches a current recall. It never shows the owner's name, account,
notes, food preferences, warnings or product identifiers. A signed-out visitor is
invited to `Sign in or create an account` or `Try the calculator`; a signed-in visitor
is offered `Open Mix`.

An unknown, malformed or turned-off code, or one whose owner is banned or suspended,
shows `This recipe link isn’t available` with a route back to blendCalc. A database
failure shows the service-unavailable page instead, never the missing-link page.
Recipe pages are not indexed or cached. Each visitor may open 60 recipe pages a minute,
counting their data requests, before the shared rate-limit response. Link previews use
the recipe name and the standard blendCalc preview image.

## Empty And Loading States

Use the quiet open-page presentation and shared circular icon framing established by
Ingredients. Do not wrap simple loading, no-results, or empty-library copy in an extra
bordered card. A filtered empty state clears the search; an empty library routes to Mix.

## Favorites

The expanded card's labelled Favorite action uses the shared outlined/filled star and
accessible pressed state. Favoriting is private and does not load, share or modify the
recipe. The filter sheet's Show group offers Favorites right after All recipes, beside
the warning/recall filters; one Show choice is active at a time. The server owns
favorite matching, deterministic sorting, counts and pagination. Unfavoriting removes a
recipe from that selected view; empty/error states allow clearing filters or retrying.
Deleting the recipe cascades its favorite. Refresh restores account state; failed writes
restore the prior visible state and retain retry guidance.
