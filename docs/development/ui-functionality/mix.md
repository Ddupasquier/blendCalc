# Mix

Route: `/mix`

Mix combines selected foods, amount and serving controls, explicit nutrient goals, the
nutrient shape, warnings, practical adjustments, contribution details, and recipe
saving.

## Quick Navigation

| Flow                  | Sections                                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Understand Mix state  | [Routes And Page State](#routes-and-page-state), [Header](#header), and [Section Organization](#section-organization)     |
| Configure nutrition   | [Nutrient Goals](#nutrient-goals) and [Nutrient Shape](#nutrient-shape)                                                   |
| Build the combination | [Add Ingredients](#add-ingredients) and [Selected Ingredients](#selected-ingredients)                                     |
| Review outcomes       | [Warnings](#warnings), [Suggested Adjustments](#suggested-adjustments), and [Contribution Details](#contribution-details) |
| Save the result       | [Loaded Recipe State](#loaded-recipe-state) and [Save Review](#save-review)                                               |

## Routes And Page State

Meaningful overlays and modes use child routes with shallow history so the Mix stays
mounted:

- `/mix/new`
- `/mix/ingredients/add`
- `/mix/ingredients/barcode-scanner`
- `/mix/ingredients/manual-entry`
- `/mix/ingredients/manual-entry/move`
- `/mix/save`
- `/mix/options`
- `/mix/reorganize`
- `/mix/reset-goals`
- `/mix/clear-ingredients`
- `/mix/reset-all`
- `/mix/warnings/{warningId}`
- `/mix/ingredients/{foodId}/conversion-details`
- `/mix/ingredients/{foodId}/recall-notice`
- `/mix/ingredients/filters`
- `/mix/goals/presets/save`
- `/mix/goals/presets/{templateId}/delete`

An unfinished, account-scoped Mix draft may survive navigation through the approved
temporary-state boundary. Durable goals, section preferences, and saved recipes remain
database-owned.

Guests use the same builder, public food search, amounts and nutrition controls. They
cannot open private inventory, goal presets or Saved. One successful barcode product
lookup is available per browser; cancel, denied camera access, not-found and failed
lookups do not spend it. Subsequent scans require an account. An accepted result stays
editable after the trial is spent. An unavailable trial service leaves search and label
entry usable.

Guest recovery is bounded browser-local state with a 24-hour expiry. Clear Mix removes
it; blocked or full storage leaves the current in-memory Mix usable with an honest
recovery warning. Only an explicit guest Save request carries the recipe and its name
through authentication. Show an unsaved preview and require explicit Save afterward;
preserve the account's existing draft, inventory, goals and presentation preferences.
Keep that preview recoverable in an account-scoped temporary handoff until saved or
explicitly cleared. Ordinary sign-in does not silently import a guest draft.

Mix draft saves are serialized in edit order so a slower older request cannot replace a
newer change. A failed latest save remains visible without discarding the open draft.
Goal-preset, reset, and recipe actions expose one pending state, reject duplicate
triggers, preserve recoverable input, and keep their dialog open when the authoritative
write fails. A Start new Mix or reset confirmation opened from Mix options keeps focus
while the options sheet finishes closing, then returns focus to Open mix options. The goal-preset delete
confirmation returns focus to Delete preset, or to the preset picker once the preset is
gone.

## Desktop Workspace

At `64rem`, use persistent navigation and an adaptive editor/nutrition split. Size the
summary from the available workspace rather than introducing a second later desktop
breakpoint. Ingredient amounts stay the primary working surface. The account inventory chooser stays inline after the amount editor. The guest
public picker uses the contextual column; the editor retains a compact live overview while
picking. Smaller windows use that same compact overview above the editor. Summary grids
wrap to their own available width and grow to show every tracked value. On wider
layouts each nutrient's label, value and note share rows with its neighbours, so values
line up across the grid.

The overview starts with energy, protein, carbohydrate and fat. Overview, nutrition
choices and Goals share one tracked nutrient list; targets remain optional.
On compact phones, the normalized Total Carbohydrates overview label is shortened to
Carbs; its full accessible name and title, desktop label and settings name remain
Total Carbohydrates. Keep the four default values aligned in one row.
Serving count, Whole Mix/Per serving and additional nutrient choices live in the
labelled nutrition settings disclosure; recipe serving count is a positive integer.
Common choices use the existing reviewed display profiles before the searchable full
catalog. Scientific names and units remain available and wrap instead of disappearing
behind ellipses. There is one prominent Save action in the recipe header. While the
first-Mix lesson leads, Save recipe and Add ingredient use the outline style so the
lesson's own action is the only filled primary action.

Show available numeric nutrition immediately. If a selected food lacks a nutrient
value, compatible unit or exact serving conversion, label the displayed sum Known
subtotal and explain its missing contributions. Entirely unknown totals show Unknown;
reported zero stays numeric. Flag affected selected ingredient cards and list the
specific nutrient gaps and reasons in their details. A gap for one nutrient does not
exclude the food's other calculable nutrients. Contributions state their whole-recipe
basis and mark partial known subtotals. On compact phones, align nutrient values first
and collect missing-contribution explanations in one Review nutrition gaps disclosure
outside the numeric grid, so tall explanations cannot hide another value. The compact
grid never scrolls, cuts off a value or splits a number from its unit: a long value
widens its cell while its neighbours narrow, and a fifth tracked nutrient starts a
second row. On the narrowest phones, a value too long to fit beside the others also
starts the next row.
Keep calculation precision separate from restrained, shared display precision.

## Header

- Show the recipe name or `New Mix`, concise supporting copy, unsaved/loaded state, one circular options
  action, and a Save action whose accessible name is its visible text, `Save recipe`. Guest recovery uses a short header line directing Save through the explicit account handoff, not a persistent alert or a duplicate sign-in action. Add ingredient sits in the header beside Save recipe, so it stays in reach on wide layouts
  without anything pinned over the scrolling workspace, and on compact phones it retracts and returns with the header; it leads while the recipe cannot be saved and steps back to the outline style once Save recipe can lead. It is left out while sections are reorganized. Start new Mix and Open saved
  recipe are the first actions in Mix options, beside the other whole-Mix actions.
- When enlarged text leaves no room beside the title, status and supporting copy, the
  options and Save actions wrap below the copy, and Save moves below the options action
  if the row is still too narrow. Header actions never cover the copy or leave the
  screen; normal text sizes keep the actions beside the copy.
- On short windows, omit the repeated header paragraph while retaining the recipe,
  temporary draft/24-hour label and Save action. Contextual Help retains the detailed
  recovery lifetime and account benefit.
- Nothing is pinned over the Mix scroll surface; the recipe actions live in the header. Mix owns
  its scrolling pane; the surrounding document stays within the viewport while Mix is mounted.
- On compact phones and short screens, only the main Mix scroll surface controls header
  retraction. Downward scrolling hides it; a short upward scroll reveals it before the
  page reaches the top.
- Scrolling inside Add Ingredients or Selected Ingredients never changes header
  visibility.
- Wider layouts keep the header visible. Reduced motion removes the transition without
  changing the visibility state.

## Section Organization

Ingredient editing is the fixed first workspace when the recipe contains foods. Its
collapse state remains available, but it cannot be moved below analysis or hidden in
the organizer. An empty recipe leads with Add ingredient and omits an empty editor.
Analysis panels retain their saved order and visibility. Stored order payloads keep
the complete existing set of stable identifiers for compatibility; opening the page
does not rewrite those preferences. The account Add ingredients section contains the live Fridge/Shopping chooser, follows
the selected editor and stays above analysis. Its stable identifier and disclosure
preference are retained. The organizer represents both as fixed workspace rows above
the movable analysis panels.
The guest uses the header Add ingredient action instead of a duplicate empty panel.
Every visible section uses the shared collapse. Section titles are level-two headings,
so Mix headings descend one level at a time: the recipe title is the page `h1`, each
section title is an `h2`, and ingredient cards and the summary's inner collapse are `h3`.

- `Warnings`, `Suggested adjustments`, and `Where the nutrition comes from` default closed.
- Other established sections default open unless the account has saved another state.
- Later open/closed choices persist across sessions.
- Users may hide optional information sections and reveal them again in the organizer.
  A current danger warning remains visible even when Warnings was hidden.
- The first-Mix guide temporarily reveals amount/nutrition sections without changing
  their saved disclosure preferences; ordinary user choices retain their owner. Account
  guidance uses existing inventory and does not seed catalog examples. The guest
  calculator retains the editable example.
- Empty conditional warning, suggestion, and contribution sections stay absent from the
  normal view.
- A closed section occupies only the shared summary height and boundary. Body padding
  appears only while expanded.
- Warning severity belongs to the complete Warnings section boundary: yellow for low
  severity and red when any high-severity warning exists. The summary still carries
  non-color urgency text.

`Reorganize` in the options sheet opens the route-backed organizer:

- Show the current ingredient workspace first as read-only rows in the same sequence
  as Mix. Ingredient drag and visibility controls are absent.
- List currently available analysis sections in their page order. Keep unavailable
  panels in a separate `Not currently shown` group with the reason and a `Show when
available` preference; a checked preference must not imply that an empty panel is
  currently on Mix. Do not add empty panels to the normal page to fill the organizer.
- Available-panel checkboxes show only `Shown` or `Hidden` beside the section name.
  Keep the complete section label available to assistive technology without repeating
  it visually.
- Reordering available panels replaces only their saved analysis slots. Keep unavailable
  panel positions and visibility preferences for when their content becomes available.
- Pointer and touch users drag from the section name or its adjacent grip, which form
  one dedicated handle. Visibility and arrow controls remain separate. The active row follows the
  pointer freely and keeps capture during fast movement; sibling rows move aside only
  when the active row's center crosses them.
- Keyboard users reorder with Arrow Up, Arrow Down, Home, and End. Visible move-up and
  move-down controls remain available.
- After a reorder, focus returns to the control the user was on in that section. When a
  move control becomes unavailable at the top or bottom, focus moves to that section's
  handle.
- A pending order save never disables the reorder or visibility controls. Saves run in
  sequence and the last one stores the final order; `Done` shows the pending save.
- Opening the organizer from Mix options transfers focus into its controls. The closing
  options sheet must not reclaim focus from an organizer control the user has chosen.
- Announce the new position in one polite live region.
- Persist the complete validated set with the fixed ingredient identifier first when
  the user changes analysis order. Failed saves keep the user in organize mode with
  useful feedback.
- Append newly introduced sections to older saved orders.
- Reduced motion keeps all reordering controls functional without sibling animation.

## Loaded Recipe State

When a Saved Recipe is loaded:

- show its name;
- disable Save until something changes;
- never mutate the stored recipe until the user explicitly saves;
- support Save as new and Overwrite existing;
- enforce recipe-name uniqueness per account;
- clear or reset actions detach the loaded recipe before starting over.

Loading uses the recipe's own food snapshots and never changes Fridge or Shopping.
Legacy recipes without snapshots may resolve foods from existing inventory. Explain
unavailable legacy items without inventing nutrition or adding inventory records.

## Shared Quantity Formatting

Every Mix section uses one unit-aware formatter:

- retain reported zero;
- show nonzero values below `0.001` as `<0.001` rather than zero;
- use the shared magnitude-aware precision rule everywhere: up to three decimals below one, two from one to below one hundred, and one for larger values or percentages;
- display the canonical unit with the value;
- keep calculation precision separate from display rounding.

## Nutrient Goals

- Preserve the union of existing displayed nutrients and configured goals when loading.
  Adding or applying a goal includes its nutrient in the tracked list. Clear goal keeps
  that nutrient visible; explicitly removing a tracked nutrient removes its optional
  target too, with that effect named in the action. Presets preserve chosen totals and
  include their newly targeted nutrients. Do not invent targets for untargeted nutrients.
- Goals and shape comparisons use whole-Mix amounts. Per-serving overview presentation
  does not silently rescale configured per-Mix targets. Partial amounts have neutral
  comparison status, and cannot establish goal satisfaction or justify adjustment advice.

- Account goals are optional. Nutrition totals work without a goal; adding a goal
  requires a reviewed default or explicit user target. The guest calculator presents
  nutrition totals without private goal tools.
- Let users search the complete DB-backed nutrient catalog without rendering one giant
  raw list.
- A nutrient joins the active goal set only when a reviewed default supplies its target
  or the user enters an explicit target. A unit-wide or invented generic target is not
  valid.
- Removing or adding a nutrient updates goals, the nutrient shape, warnings,
  suggestions, contributions, and Saved Recipe state together.
- Each goal has one meaning: exact target, at least, at most, or range. Every evaluation
  uses that same meaning.
- Show the nutrient name, current amount, goal rule, editable target and unit, one
  synchronized range control, and one circular remove action without repeating the same
  value in multiple controls.
- Slider changes provide quick adjustment; the numeric input preserves exact entry.
- Keep labels and controls readable at compact widths and 200% text zoom.

### Goal Presets

Goal presets are DB-backed, versioned, and immutable after review.

- System presets include the current reviewed Balanced, High Protein, Low Sugar,
  Calorie Dense, and Fiber Focused templates.
- Selecting a preset shows its plain-language description and target preview, including
  units.
- Applying a preset copies a snapshot into the user's active goals. Later template
  revisions do not silently change that Mix.
- Applying replaces the active set by default. `Keep my other goals` retains nutrients
  not defined by the selected preset.
- Successful Apply closes the preview while keeping the selected preset name visible.
  Failure leaves the preview open with actionable feedback.
- Users may save and delete private reusable presets. Deleting a preset does not remove
  goals already copied into a Mix.
- Direct goal changes and preset application use authoritative authenticated RPCs;
  browser storage is not a fallback.

## Nutrient Shape

The nutrient shape remains a prominent summary, not a health score. Plot target-backed
tracked nutrients in their shared selection order. Explicitly list tracked nutrients
without a goal and explain how to include them; never invent a chart scale or target.
Use known amounts for incomplete nutrients, name their missing full totals, and keep
point/status presentation neutral. Entirely unknown values remain labelled Unknown.

Render three layers:

1. the containing boundary;
2. one dotted goal outline;
3. the current Mix shape.

The containing boundary stays visually distinct from the interior grid. The dotted goal
outline is a unit-safe target silhouette: each configured nutrient target is divided by
that same nutrient's reviewed target in the active default template, then all resulting
values are normalized by the largest configured-goal ratio. The highest relative goal
therefore touches the containing boundary and the remaining points preserve the shape
of the user's goals. If a tracked nutrient has no reviewed default, its own configured
target is its reference rather than borrowing a value from another nutrient or unit.
The goal outline is equilateral only when every configured target is proportionally
identical to its same-nutrient reviewed reference.

The current Mix uses the same per-nutrient references and the same shared scale. A
current point meets the dotted point exactly when its measured amount reaches that
configured goal. Values above the visible boundary remain communicated through point
color, status summaries, warnings, and the accessible chart description rather than
rescaling the target silhouette. Changing ingredients or amounts must never reshape,
resize, or otherwise alter the goal outline; only a goal change may do that. Never
compare raw kcal, gram, milligram, or other incompatible goal amounts directly.

The shape uses one point as a circle, two as a thick line, three as a triangle, and more
as a polygon. Goal and current values respond immediately to goal, food, and amount
changes. Each point keeps its own under/near/over status color; lines and fill blend the
connected statuses.

The Nutrient Shape summary may show one quiet, DB-backed secondary line for a reviewed
non-safety state such as all tracked goals being met, a very small or large total
serving, or an intentionally simple water/ice recipe. Composition messages outrank goal
and serving messages, and the lowest-priority matching row wins. Any danger warning
or any selected food with an official recall or similar safety alert suppresses the
line completely; jokes never alter math or appear inside Warnings.
When the account allows Playful messages, an eligible reviewed goal-match row may
replace the standard line. Saving a recipe may likewise show one quiet reviewed line in
the Mix header until the next edit, but only when the Mix has no warning and no selected
food has a recall or similar safety alert. Both remain absent when the preference is
off, and no texture or viscosity state is guessed from serving amounts.

Assign axes deterministically by label space so long names use the wider top and bottom
positions. Keep each nutrient's value, goal, status, and accessible summary attached
when its axis moves. Labels must remain readable at all supported point counts. At
compact width or height, keep nutrient names but hide the tiny value line; exact values
remain in status summaries and accessible text.

## Add Ingredients

- Account Mix shows the existing ingredient chooser inline: choose Fridge or Shopping,
  find/filter saved foods locally, and select or unselect them without leaving the recipe.
  Add ingredient reveals and focuses that chooser. An empty chooser links to Ingredients,
  which owns catalog search, barcode scanning and manual food creation for accounts.
- Account scan/manual-entry deep links return to the inline chooser before those controls
  mount. The guest calculator retains its separate public picker, catalog search, barcode
  trial and label entry; the public guides under `/guides`
  continues to link to that calculator.
- Adding any food selects a recipe-owned snapshot immediately without saving or moving
  inventory. Search text and results stay open for multiple additions. Editing recipe
  amounts does not edit a saved ingredient. Saving a food to Fridge or Shopping is a
  separate explicit account action; Fridge means HAVE and Shopping means NEED.
- Guest calculator label entry's Add to Mix uses the same temporary path. Sharing a valid barcoded product
  is a separate unchecked Submit product for review choice, with retained evidence
  disclosed. A failed submission keeps editable input and offers retry or use without
  sharing; the server independently qualifies every submission.
- Start new Mix confirms before clearing an existing draft's foods/amounts, keeps goals
  and saved recipes, and reveals the inline chooser after successful persistence. The
  guest calculator opens its public picker. Open saved recipe, offered to accounts only,
  replaces the Mix options history entry with Saved and `next=add-ingredients`, so
  browser Back returns to Mix rather than the sheet; loading a recipe then reveals the
  same inline Mix chooser.
- Keep the inline account chooser's stable disclosure ID and persisted section identifier and current controls.
  Its open state follows the saved preference; Add ingredient can reveal it. The guest
  calculator keeps its header Add ingredient action and public picker. The following collection controls apply to
  the inline inventory chooser:

- Switch between Fridge and Shopping List with the shared animated segmented control.
- Use one full-width search control and one adjacent filter/sort trigger. The routed
  filter sheet owns Show and Sort choices, including separate views for items with
  current warnings, items in active recalls and Favorites.
- Use progressive `Load more` and `Return to top`; keep earlier results mounted.
- At either inner-scroll boundary, continued wheel or touch scrolling passes to the
  main Mix page instead of trapping the user.
- Use selectable cards with the shared Ingredients identity/media treatment, image
  placement, circular clipping, warning frame and selection state. Keep picker actions compact
  rather than reserving unrelated inventory-action rows. Category and
  private-custom status remain searchable but are not repeated as resting-card metadata
  or badges.
- The full card selects. The selection control remains a separate accessible state
  indicator and long text reserves its column.
- Do not show an edit action in this chooser.
- If both account lists are empty, explain that foods must first be saved on Ingredients
  and offer Go to Ingredients. The guest calculator receives public search and makes no
  private inventory requests.
- Guest manual and barcode sheets receive keyboard focus while open. Closing a sheet keeps
  the picker and draft in place and returns focus to its launcher. Direct manual-entry
  links use the connected label-entry button as their return target. Closing the
  barcode scanner leaves label entry open with focus inside it.

## Selected Ingredients

- Hide this section when no foods are selected, preserving its stored section ID,
  order and disclosure preference. Its organizer row has no move or visibility controls.
- List selected foods, and the Fridge and Shopping List foods offered to add, newest
  first: the order the Ingredients page uses by default. The order is the same on
  every load.
- Show one amount card per selected food with identity, normalized gram amount, amount
  input, unit selector, details action, remove action, and warning frame when needed.
  Remove uses the neutral soft circular × shared with Ingredients; red stays reserved for
  confirmation steps.
- Reuse the shared circular image/category media and inset card body. Keep amount
  controls independent of details, options, and removal. The `…` menu offers Favorite
  only for a supported known account identity; recipe-only foods also offer the explicit
  Save to Fridge and Add to Shopping actions there. Saving to either inventory leaves
  recipe foods, amounts, and nutrition unchanged. Guests and cards without meaningful
  menu actions omit the menu. A confirmed Favorite uses the shared gold media ring.
- Do not repeat a gram value under the name when that same gram value is already the
  editable amount.
- Weight is primary. Volume is available only with explicit, evidence-backed conversion
  data; estimated conversion must remain clearly identified.
- Exact household servings remain selectable when a source reports their gram weight
  without a reusable unit conversion. The selector represents one complete reported
  serving, such as one medium banana at 118 grams; it must not invent a generic item,
  density, or volume unit.
- Nutrition math uses each value's exact compatible mass, volume or reported serving
  basis. Do not invent mass conversions. Missing contributions remain visible as
  ingredient-specific nutrition gaps while other available contributions still count.
- Use one identity row followed by one amount-control row on compact cards. When the
  selected-ingredients list is at least `40rem` wide, as on a 1280px desktop, the amount
  controls sit on the name row between the copy and the actions instead. Names, actions,
  units, and inputs must not compete for the same space.
- Step controls use the shared accelerating circular buttons and the numeric input uses
  the shared focus treatment.
- Keep complete preference wording in expanded details rather than crowding resting
  cards.
- A selected food in a current official recall keeps the danger frame and shows the
  same recall notice Ingredients shows (identical title, summary and
  `View recall details` action) in the resting card directly below the amount row,
  never inside the details disclosure. Its details action opens the shared
  official-notice sheet at `/mix/ingredients/{foodId}/recall-notice`; dismissal and
  browser Back return to `/mix`, and the sheet closes when that food leaves the Mix.
  Adding a recalled food is never blocked, the notice appears as soon as the card
  renders, and no playful copy appears while a recalled food is selected. Recall state
  comes from the food's existing server-owned safety evaluation; Mix makes no provider
  call. The Mix page load re-evaluates the stored draft snapshot's foods against the
  current official alert data before rendering, so reopening a draft or loading a saved
  recipe shows a recall published after the snapshot was saved and drops one resolved
  since; the stored identity, amounts and serving data stay unchanged.
- Search and progressively load long selected-food lists. Show the total selected count
  once; show a filtered result count only while search narrows the list.
- At either inner-scroll boundary, continued wheel or touch scrolling passes to the
  main page.

## Warnings

Warnings are concise, evidence-based, and practical. Cover tracked-goal overages and
shortfalls, incomplete or estimated conversion data, and food-preference conflicts.

- Start closed when present and expose visible severity on the complete section.
- Expanded cards use the normal panel background with their border carrying severity.
- Keep one clear reason in the card and route detailed `Why` or reporting information
  through the shared disclosure/overlay pattern.
- Do not present missing evidence as safe or turn one provider's text into an unchecked
  client warning.
- When a selected food conflicts with a saved food setting, the nutrition overview
  (compact and desktop) leads with one `Conflicts with your food settings` warning. It
  groups foods by setting, such as `Milk: Whole milk, Butter.`, lists each food once in
  recipe order, puts definite conflicts first and marks settings matched only as
  possible. It summarizes the per-food warnings; the ingredient cards and Warnings
  section keep the reasons.

## Suggested Adjustments

Suggestions start closed and operate only on foods already selected in the Mix until
versioned recipe context and reviewed pairing evidence support trustworthy additions.

- Evaluate every explicit goal, not one nutrient in isolation.
- Recommend only changes that improve the overall Mix without worsening another tracked
  goal.
- Reject foods with incomplete relevant nutrition or a known preference conflict.
- Prefer source-reported serving increments. Otherwise use the reviewed Mix default
  amount; do not invent a precise quantity merely to hit one target.
- Combine increase and reduce suggestions without repeating the same food.
- Show concise impact information, one Apply action, and immediate Undo.
- Keep unsafe, incomplete, or goal-regressing candidates absent rather than asking the
  user to judge a recommendation already known to be unsuitable.

New-food suggestions remain disabled until the database owns versioned recipe context,
ingredient roles, reviewed pairing evidence, and outcome measurement. Never hardcode
taste pairings from names or categories in the client.

## Contribution Details

`Where the nutrition comes from` starts closed outside the guide's nutrition step. For each active nutrient, show the leading
food contributors, their amount, and their share of the total. Keep this explanation
compact and do not repeat warning wording.

## Save Review

- Open the route-backed review dialog from Save.
- Show the ingredient and recipe-serving counts, with ingredient amounts available in a labelled disclosure. For a guest or a Mix without goals, show the chosen nutrition totals with their whole-Mix/per-serving basis and estimates label; omit the empty goals introduction. Keep the existing bounded desktop sheet and editable name.
- On direct `/mix/save` entry, recover the recipe name and amounts before opening the
  dialog. Keep edits made after it opens.
- Compare each current nutrient total with its goal and label the result honestly.
- Let the user name the recipe, save as new, overwrite the loaded recipe, cancel, or
  confirm despite goal differences.
- Validate duplicate names per account.
- Disable duplicate submissions and show a clear pending state.
- Preserve the Mix and dialog input after a recoverable failure.
