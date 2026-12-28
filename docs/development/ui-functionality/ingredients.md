# Ingredients

Routes: `/ingredients/fridge` and `/ingredients/shopping`

Ingredients owns food discovery, barcode scanning, manual food entry, nutrition details,
and Fridge/Shopping List management. Its completed interaction and visual patterns are
the baseline for other views.

## Quick Navigation

| Flow                  | Sections                                                                                                                   |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Discover food         | [Page Controls](#page-controls), [Food Search](#food-search), [Barcode Scanning](#barcode-scanning), and [Search](#search) |
| Enter food manually   | [Manual Entry](#manual-entry)                                                                                              |
| Understand food       | [Nutrition Details](#nutrition-details) and [Food-Preference Results](#food-preference-results)                            |
| Manage lists          | [Fridge And Shopping List](#fridge-and-shopping-list)                                                                      |
| Verify the experience | [Responsive And Accessibility Checks](#responsive-and-accessibility-checks)                                                |

## Page Controls

- Keep the subtitle to one short line, `Foods you have and foods you need.`, so the
  first saved food stays above the fold on a phone. Recipe experimentation does not
  require saving ingredients.
- Keep Search your ingredients and the saved-list filter together, separate from the prominent Add ingredient action. Saved-list search uses the existing server-owned query, with bounded debounce and stale-response suppression.
  A truly empty list hides that search and filter, because there is nothing to search yet.
  The opened Add ingredient view starts on the food search with its field focused.
  Before a search, `Not listed? Add it yourself` sits under the field with Scan the
  barcode first and Type it in second; once results show, the same two methods stay
  in one compact row pinned under the list. From the desktop breakpoint up the view
  is a centered modal dialog over the dimmed page that closes on Escape, the Back
  control or a click outside; narrower widths, including portrait tablets, keep the
  full-content view.
  Preserve the route's Fridge/Shopping destination for all methods.
- Keep Fridge/Shopping List tabs available, including their counts and at least a
  `44px` combined target. Do not add a competing floating creation button.
- Compact list scrolling retracts the title and controls; upward scrolling reveals them.
  Wider layouts keep them visible and arrange saved cards in a responsive grid.
- The list uses the available height. In short or enlarged layouts, the page can
  scroll its controls while retaining usable list space; neither the controls nor
  the ingredients may become unreachable.

## Food Search

- Search inherits its destination from the route that opened it: Fridge search places
  food in Fridge, and Shopping List search places food in Shopping List.
- A result outside both lists offers an explicit Add action for the destination. A
  result in the other list offers an explicit Move action. A result already in the
  destination shows that membership and offers no duplicate placement action.
- Adding or moving a result keeps search open and updates list membership immediately.
  Opening the card remains the separate path to Nutrition Details; it closes the search
  sheet, and browser Back to the search route reopens the search.
- A new add, whether from a search result, Nutrition Details, manual entry or a scan,
  may show the food's reviewed food-added line once, beneath the factual outcome, and
  announce it through a polite status. It appears only with Playful messages on, never
  after a duplicate, a move or a failed add, and never for a food with a recall, a
  preference warning or alcohol label details. In search it sits under the added
  result until another add starts or search closes.
- Fridge and Shopping List membership remains exclusive throughout search placement;
  never instruct users to open another view merely to complete a known list move.

## Barcode Scanning

- Open the shared scanner dialog and show a clear camera, loading, cancel, and close
  path.
- Use the browser-native detector when available and the supported scanner fallback
  otherwise.
- Look up the normalized identifier immediately after a valid scan.
- A read barcode leaves the scanner for one result card that stands in for Type it in,
  whichever screen the scan started from. The sheet title names the result. While the
  lookup runs the card shows one announced shared-spinner status.
- A found product shows its photo with attribution, name, brand, category, barcode,
  serving, the Calories, fat, carbohydrate and protein values under their database
  labels, one line naming the source, and a row that expands every reported value in
  place. Recall and safety notices stay on the card.
- The card's actions sit in the sheet footer: the save for the route's destination
  (`Add to Fridge`, `Add to Shopping List`, `Add to recipe`, or the move and already-saved
  wording the form uses), `Fix something`, and `Scan again`. The save waits for the
  default sharing check and saves in one tap when nothing else is needed. When the
  save still needs something, such as a photo for sharing or a confirmed move, the
  filled-in form opens with that request.
- A product missing a required detail offers `Finish it`, which opens the form at what
  is missing. When the missing detail is a serving or a nutrition value, the card also
  asks for one photo of the nutrition label directly under the product, in place of
  empty nutrition tiles, and `Finish it` becomes the secondary action: the photo is read at once, its values fill
  the product, values the scan gave per 100 g move to the label's serving, and the card
  returns to its one-tap save once nothing required is missing. A missing name or
  category never offers the label photo. A barcode with no match, or a failed lookup, keeps the barcode and offers
  `Type it in` and `Scan again`.
- `Fix something` opens the filled-in form with focus on the food name. Product
  corrections skip the card and keep the form in view with its own lookup status.
- When the camera cannot start or stops with an error, the scanner offers Enter barcode
  beside the error. It stops the camera, closes the scanner and focuses the barcode
  field of Type it in, which keeps the route's destination.
- Never leave the user in an error-only state.

Preserve every source-supported field that the application can legally retain:

- barcode/GTIN and format;
- product name, brand, category, package amount, labels, market, and language;
- serving label, gram weight, and evidence-backed volume equivalent;
- all reported nutrients and their units, basis, status, and provenance;
- ingredient text, structured ingredients, additives, explicit allergens, traces, and
  dietary metadata;
- product image source, licence, attribution, role, and approved placement;
- source record identifiers, dates, quality metadata, confidence, and field lineage;
- private package, nutrition-label, and barcode evidence when moderation requires it.

An unchanged exact provider match does not ask the user to duplicate source-supplied
product evidence with nutrition-label or barcode photos. Source licensing and automatic
publication eligibility remain independent server decisions. Unknown products,
identity conflicts, and user corrections still request the evidence required for their
actual uncertainty or changed field families.

Front-package evidence becomes usable as soon as the file is selected. Automatic card
placement is optional background assistance: it uses one bounded, downscaled recognition
pass, never enlarges the source photo, stops after a short time limit, and provides an
immediate Stop action. It must not disable form scrolling, evidence inputs,
placement controls, navigation, or submission. Replacing the photo, editing placement,
leaving the surface, or completing the submission cancels unfinished recognition and
late results never replace the user's newer choice.

Sparse labels remain honest. A nutrient omitted from an alcohol, kombucha, exempt, or
otherwise limited package disclosure stays unknown; it never becomes reported zero or
an estimated value. Users may save the available facts and complete only fields the
package actually reports. Reviewed database-backed disclosure profiles select the
applicable completeness behavior instead of assuming every packaged product follows the
same label requirements. Regulated alcohol labels require an explicit package ABV;
case-specific and unknown contexts remain reviewable rather than being declared
complete.

A moderator-approved rotation corrects both detailed and card images. Card crop, zoom,
and position remain card-only placement.

## Manual Entry

Manual entry stays closed until the user chooses it. Its route-backed form, titled
Type it in, preserves unfinished state until the user closes or completes it.

The form is one screen with no steps, in this order: food name; category; one serving
(amount, unit and the grams it equals); the collapsed label-photo reader; the core
nutrition group, which holds Calories; one collapsed `More from the label` row; then
a preview of the saved card; the share choice, the destination and the save actions,
which stay docked in the sheet footer below the scrolling form. From the desktop
breakpoint up the sheet is a centered dialog with two columns: the fields on the
left, and the card preview, share choice and destination on the right, where the
preview stays in view while the fields scroll. Phones and tablets keep the bottom
sheet in one column. The serving summary and the saved serving
label word the unit from the catalog: an abbreviation as it is, a spelled-out unit in
the singular for an amount of one or less and the plural above one (`1 cup`,
`2 cups`). `More from the label` holds brand, barcode, label format, the
package's serving wording and every other nutrient group. It opens by itself once it
holds a value, and its summary names what is inside. Every nutrient group title and
field label comes from the database.

A barcode product sold in the United Kingdom or the EU states carbohydrate without
fibre. Its form shows a `Carbohydrate` field, named from the database, in the place of
Total Carbohydrates, holding the figure the pack prints. The app adds fibre to it for
the Carbs figure on cards, Nutrition Details and recipe totals; the form never asks for
that total. A label read on such a product fills the same field. The rule is owned by
[carbohydrate with and without fibre](../normalized-food-nutrients.md#carbohydrate-with-and-without-fibre).

Required behavior:

- pick the category from the name after a short pause in typing when the catalog has a
  confident match and the person has not chosen one, say that it was picked from the
  name, and keep the picker as the way to change it. A category that came with a
  barcode product or that the person chose is never replaced;
- offer two saves. `Save just for me` saves privately in one tap from this screen.
  `Save and share` is the main action while sharing is on. Both saves show, each in
  the place it keeps, from the moment a product can be shared by default.
  `Save and share` waits there until the default sharing check allows it, and the
  answer makes that save ready or removes it: after an answer that leaves sharing off,
  or once the person turns sharing off, only `Save just for me` remains. No answer
  turns `Save just for me`, or the place it sits in, into a share save, so a press
  aimed at the private save cannot land on a share save. While a sharing check runs,
  both saves wait, as the sharing-check rule below requires. Without a barcode a product
  cannot be shared, so the main action is `Save just for me` and `Add a barcode to
share` opens `More from the label` on the barcode field. Mix-only labels, reviewed
  updates, moves and moderator corrections keep their own action names;
- preview the saved card under `How it will look in your Fridge` (or Shopping List,
  following the destination). The card updates as the name, category and Calories
  change, and shows the category symbol until there is a photo. A photo is optional
  and never blocks a save. It travels only with a shared food: while sharing is on
  and available, `Add a photo` opens the package photo slots; a chosen photo shows
  on the preview with a note that it appears after review; a food saved just for the
  person keeps its category symbol, and the preview says so. Mix-only labels and
  moderator corrections show no preview;
- keep what sharing needs out of the way until it is asked for. Sharing that is on by
  default shows the package photo slots only after `Save and share` is pressed or a
  photo is chosen; turning sharing on by hand shows them at once;

- collect food name, optional brand, category, DB-reviewed package-label context,
  source-backed serving data, reported nutrition, optional extended nutrients, and
  available ingredient/allergen metadata;
- select package-label context under `More from the label`. Standard labels
  retain the required serving fields, and their core nutrient fields are required only
  to share the label. A private save needs only Calories, which the form marks
  required and names when it is missing; a reported zero counts and every other
  nutrient may stay blank. Reviewed alcohol, kombucha, exempt, and case-specific
  profiles allow legal omissions, including Calories, to remain unknown, and the
  nutrition group says that the label may omit them; regulated alcohol still requires
  the explicit package ABV;
- refuse nutrition the serving cannot hold, naming the value: a gram, milligram or
  microgram amount heavier than the serving, protein, fat and carbohydrate that
  together outweigh it, or more Calories than pure fat holds. Warn, and still save,
  when Calories are far from what the macros give; an alcoholic drink may exceed
  them without a warning. The limits and their rounding slack are in the
  `Physically impossible values` section of the schema map;
- report a save the database refuses as details that need review, never as a
  connection problem;
- present one package serving as one row: amount, unit, then the grams it equals.
  Entering an amount uses the amount and unit; clearing it goes back to grams alone.
  Show a plain-language summary of the exact serving that will be saved under the row.
  The optional package wording sits under `More from the label` once an amount is
  used and explains that blank wording uses the entered amount and unit. A
  source-reported weight unit such as ounces remains package wording rather than
  becoming the amount and unit, and the summary never repeats a gram weight already
  present in that wording;
- keep a provider's technical per-100g normalization basis internal when no package
  serving was reported. Never display it as a package serving, and require an exact gram
  serving before normalizing any new user-entered nutrient value. When the person
  then types a serving weight, the per-100g values move to that serving and follow
  each later change of the weight, starting from the product's own values every time;
  a value the person corrects afterward stays as typed, and removing the weight
  brings the per-100g values back. The label-photo read uses the same conversion;
- keep volume conversion off unless an exact source or the user supplies both weight
  and volume;
- show no requirement message before a save is attempted. A refused save names every
  missing requirement beside the save actions, shows the first one beside its own
  section, scrolls that section into view and opens `More from the label` when the
  problem is inside it. A listed requirement disappears as soon as it is met;
- accept explicit reported zero without treating an empty field as zero;
- after accepted barcode autofill, label nutrient groups with returned values `From
barcode` and source-empty groups `Not provided`. Keep source omissions blank and
  explain that users may enter only values the package actually reports; do not present
  every barcode-backed nutrient group as optional or imply that identity supplies
  nutrients the source omitted;
- use the searchable DB-backed category picker when no canonical category is known. Its
  server-ranked `Suggested` group still needs the person's choice, `Common categories`
  stays bounded and typing searches the database. Save the canonical id and label with
  the raw source categories kept separately; a one-time choice never creates or promotes
  a global source mapping;
- show the shared spinner inside the barcode input as soon as a complete valid barcode
  queues a lookup and keep it visible through the request. Leaving the field starts the
  lookup at once, and a save waits for it. The lookup's result and any safety alert
  appear once, beside the save actions;
- claim one submit lock before the final barcode confirmation begins, keep that lock
  through the authoritative save, and recover with editable input after failure;
- show the selected trusted package image and its attribution above the share choice
  after barcode autofill is accepted, so the person can confirm the exact cached product
  image before saving without triggering another provider request; when the evidence
  flow already shows that image for comparison, do not show it twice; when a
  nutrition-only correction has an eligible trusted image, use that image and its saved
  placement by default while offering `Replace product image`; selecting a replacement
  exposes its editable card placement;
- allow destination choice between Fridge and Shopping List;
- start shared-catalog submission on for every shareable product (a valid barcode that
  is not an unchanged shared-catalog match), guests and Mix-only labels included. Keep
  an immediate opt-out that sticks: validation, edits and late barcode checks never turn
  it back on. The default check waits for a name of three characters and a short pause
  in typing, and runs again whenever an edit, a scan or a form reset clears its answer,
  even when the product returns to a state it already checked, so later edits leave the
  default on. An edit to an autofilled product re-checks it
  and asks for the package evidence a changed product needs. A verified-name mismatch
  leaves sharing off and shows the verified-product choices. A correction to an
  existing shared product remains the explicit `Update and share` choice, including
  when the default check is what finds the shared product. Treat submission
  consent separately from the server's canonical-publication and source-licensing
  decision;
- when `Save and share` is blocked only by sharing (missing package photos or core
  label nutrients), expand what is missing in place: mark the missing values, open the
  photo slots and keep `Save just for me` (`Add without sharing` for a Mix-only label)
  beside it. The private action turns sharing off and saves in one tap;
- show an accepted trusted product image beside the share choice with editable card-placement
  controls before submission. Persist the chosen placement even when the user keeps the
  source image instead of uploading a replacement;
- prepare a bounded display copy of each newly chosen product image in a dedicated
  browser worker without mounting the full-resolution source or blocking another
  interaction; keep the source selection intact, show preparation status until the
  complete frame is ready, and do not
  start OCR until the user selects `Place automatically`; when requested, frame the
  image only when OCR confidently matches its product or brand text, while keeping the
  exact card preview, manual controls, retry, and restore available before submission;
  otherwise keep the product-centered fallback for an unplaced draft without
  overwriting manual, moderator-approved or accepted automatic crop data. Unusually
  narrow photos use the shared padded circle, and adjustment remains optional;
  use the photo's stored orientation and a bounded analysis copy, with the visible
  Rotate control handling sideways package art without an expensive automatic
  orientation pass;
- before a catalog submission, prepare front-package, nutrition-label, and barcode
  upload copies one at a time in a worker so mobile image decoding cannot compete for
  memory; accept JPEG, PNG, and WebP sources only up to 20 MB and 40 megapixels, retain
  the largest detail budget for nutrition text, keep the combined multipart request
  below the deployment boundary, and let the server independently validate and
  normalize every result before private storage; show each selected input as
  `Preparing photo`, `Ready`, `Uploading`, `Uploaded`, or `Needs attention`, use real
  uploaded-byte progress when available, and never manufacture a percentage;
- keep expected OCR progress and engine chatter out of the error console; a genuine
  failure records one privacy-safe phase and reason code while leaving the complete
  image and manual controls usable;
- read a nutrition-label photo as soon as the person takes or chooses it (owner
  decision, December 20, 2026): prepare a bounded copy of the whole photo outside the
  main interface and upload it to an owner-scoped private background-recognition job.
  The control says the photo is read as soon as it is chosen; there is no crop step and
  no separate `Read label` action. Keep the form scrollable and interactive, show
  upload then queued/running state, and provide `Stop reading`. Values that pass the
  checks below fill the form at once with one line saying how many were filled and to
  compare them with the package; nothing is saved until the person saves. Raw
  recognized text and the temporary OCR copy are not retained;
- hold back a value that cannot be true as read instead of filling it: Calories that
  disagree with the label's own macros, a part larger than its total under the
  blocking DB-backed nutrient relationship rules (fibre above carbohydrate only warns,
  because UK and EU labels state carbohydrate without fibre), a part whose required total was not read, and
  an amount or an energy value the serving weight cannot hold (the limits in the
  `Physically impossible values` section of the schema map). Held values appear under `Check these on the
package`, each with its reason, unticked; only `Use checked values` applies the ones
  the person ticks. Name any of Calories, Total Fat, Total Carbohydrates and Protein
  the photo did not give so the person types them. An alcoholic drink's Calories may
  exceed its macros without being held;
- name each label suggestion as its form field is named and offer only nutrients the
  form has a field for. The daily-reference footnote (`2,000 calories a day`) is never
  a Calories suggestion. When the Calories read from a label differ from the energy of
  its fat, carbohydrate and protein (9, 4 and 4 kcal per gram) by more than the larger
  of 20 kcal and 25%, hold Calories back with the macro figure beside it so the person
  compares it with the package before using it;
- close the form after a successful add instead of opening another blank form, then open
  the new food's details with one status line naming the list it joined, such as
  `Added to Fridge.`; for a shared food the line first says it is being sent for
  community review, then shows the review's own message or its warning. A new add may
  carry the food-added line from Food Search inside that status, and a review warning
  removes it. The line clears once the person leaves those details and never returns
  after a reload;
- when an exact saved barcode matches a current shared product but meaningful entered
  package data differs, keep the existing list item and accepted catalog revision
  unchanged; before sharing is enabled, immediately explain that the saved entry has
  changed and that community sharing checks those changes for review, then offer one
  explicit `Update and share` correction after the authoritative catalog check; require
  nutrition-label and barcode evidence, reuse an eligible unchanged trusted front image,
  and require a current front-package photo when no eligible image exists or the image is
  being replaced; hide the save-destination choice and name the saved item's unchanged list in the status
  message; while sharing remains off, choosing the other destination may move the
  existing saved version but must explain that the edited package details are not
  applied; unchanged entries remain `Already saved`, cancellation changes nothing, and
  repeat submissions against the same revision remain deduplicated by the server;
- while the community-sharing check for a barcode runs, show its status in the share
  row and keep the final add or submit action disabled until the check answers, so a
  food is never saved under a sharing choice the check is about to change;
- confirm cross-list moves in place of the save actions rather than opening a nested dialog;
  name both the current and destination lists, focus Cancel first, keep Cancel and Move
  visible at compact heights, and change list membership exactly once only after Move;
  after success, close manual entry and its confirmation together; a late confirmation
  close callback must not reopen the completed form;
- offer separate native `Take photo` and `Choose existing photo` actions for package
  front, nutrition-label reading/evidence, barcode evidence, and package-warning
  evidence; only the camera action requests the rear camera, and neither choice uploads,
  analyzes, or persists the selection before its existing explicit action. The
  nutrition-label reader is the one exception: its control says the photo is read as
  soon as it is chosen, so choosing the photo is that action;
- keep nutrition-label reading separate from the lower-resolution package-placement
  analysis: prepare at most a 1600-pixel grayscale/contrast copy of the chosen photo
  in the existing image worker, and upload only that bounded copy to the private
  durable job. Process recognition serially in the background,
  reuse its Tesseract worker only briefly, then release it; cancellation or timeout
  releases resources and removes the temporary crop. Show honest preparation, upload,
  queued, and recognition progress, allow an immediate Stop action, retain the chosen
  photo and manual-entry fallback, and fill only values that pass the plausibility
  checks; a held value is applied only when the person ticks it. Do not add OpenCV, and add no further remote
  generative image analysis without a measured need and separate approval;
- read the label with the hosted AI model when the deployment has its key (owner
  approval, December 20, 2026): the server sends only the levelled, bounded crop, the
  answer may name only DB-approved label nutrients, a photo that is not a nutrition
  panel yields no suggestions, and no amount is accepted unless it is printed,
  non-negative and in a convertible unit. Text recognition is the reader without a
  key and the backup whenever the model is unavailable, declines or answers in a form
  that cannot be trusted. The form looks and reads the same whichever reader is
  active: no badge or point-of-use wording names the reader (owner decision, December
  20, 2026); the privacy notice states that a label photo can be sent to the AI
  service that reads it;
- for text recognition, use Tesseract sparse-text page segmentation for the bounded
  grayscale/contrast nutrition crop. Before recognition the server levels a crop whose print is tilted by
  up to 15 degrees and leaves a level crop unchanged. When a label prints a serving
  column beside a whole-package column and the two amounts arrive package first, the
  stated servings per container decide which amount is the serving's. On such a label,
  a name with one amount between rows that show both columns is not suggested, because
  the column it came from is unknown. Recognition is
  not guaranteed for every physical package; direct mobile review must still include
  clear, sideways, skewed, faint, low-contrast, dense, and partial labels;
- after a successful add, the food-added line follows the Food Search rule; unknown
  foods simply omit it;
- reuse an existing matching private food rather than ending in a duplicate-name error;
- keep private saving available after detaching a barcode that belongs to a different
  product.

## Search

Search combines the user's foods, the blendCalc catalog, and eligible external or
imported generic-food sources through the server-owned search flow.

- Search and manual entry do not compete for attention; starting search closes the
  manual-entry launcher state.
- Exact linked noncatalog records resolve useful fields and nutrients independently;
  similarly named foods remain separate, and a canonical catalog match remains the
  untouched result until accepted evidence creates a revision. A deliberately private,
  unmatched user food also remains separate even if a retained identifier resembles a
  provider record.
- Rank with current food-preference conflicts, data completeness, and name relevance
  without turning a provider name into blanket trust.
- Search real stored metadata as well as names. Direct product-name matches rank first,
  followed by brand or responsible organization, category, and supporting package or
  ingredient metadata. Partial fragments follow the same field order across canonical
  and alternate names, brands, categories, package and serving descriptions, structured
  ingredients, explicit allergen and precautionary statements, labels, markets, and
  retained source identifiers. Linked active official safety notices may supply an
  organization match without rewriting the product's canonical brand.
- Require every query word for the first result set. If that set is empty, use a wider
  partial-word fallback and keep those weaker matches below complete matches; never
  maintain hardcoded company or spelling correction lists.
- Names that start with the query rank first, then names whose first three words hold
  every query term, then later matches. Preference conflicts, nutrition completeness and
  alphabetical order break ties only after textual relevance.
- Keep saved/private results available when an external provider fails.
- Support keyboard result navigation and a separate Add action whose priority is higher
  than the card's nutrition/details action.
- Use progressive `Load more` and `Return to top`; never auto-load merely because the
  user reached the end.
- After a completed nonempty query returns no matches, show a quiet informational
  notice that repeats the query and suggests other searchable food fields. Do not show
  the notice before the request completes, while loading, or in place of an error.
- Show names, useful category or brand context, image or category symbol, actionable
  verification state, completeness state, and warning frame when available.
- Search filters can show only results with current preference or public-health warnings,
  or only results in an active recall. Recall results remain separate from the broader
  warning set and filtering occurs before result pagination.
- Keep provider hierarchy badges off compact cards. Private custom classification may
  support filtering and details but does not create a resting-card badge or border.
- Product details preserve all complete source and licence attributions represented by
  merged search data instead of showing only one provider notice.
- Long text reserves the trailing action column and never overlaps its control.

## Nutrition Details

The nutrition view is the food deep dive. Keep the first reading path focused on:

1. canonical food identity and image;
2. a current exact or confirmed official recall notice when present;
3. current personalized warnings;
4. Nutrition Facts and serving selection;
5. ingredient text;
6. explicit `Contains` and `May contain` statements, then `Label claims` for free-from
   wording such as `Free from milk and egg`, which never appears under `Contains`;
7. source-backed dietary labels and considerations;
8. Fridge/Shopping actions when applicable.

Display all useful accepted data without guessing or showing empty sections:

- the user-owned current name for a private custom food, or the canonical product name
  rather than a personal list alias for catalog-backed and external-source foods;
- brand, barcode, format, category, package quantity, labels, market, and food type;
- every normalized serving and its origin, source measure, gram-weight method,
  calculation basis, and confidence;
- ingredients, structured ingredient percentages only when reported, nested paths,
  additives, source analysis, explicit allergens, and precautionary statements;
- vitamins, minerals, fatty acids, and every other available normalized nutrient;
- field-level sources, source dates and versions, attribution, and licence links;
- bounded completeness, uncertainty, mapping, multi-source, and obsolescence notes.

Serving behavior:

- Default to an exact household, count, or package measure when one can display every
  nutrient without guessing. A verified `2 cups (100g)` measure therefore appears as
  `2 cups (100g)`, while 100g alone never creates an invented cup conversion. Offer a
  100g basis only when exact mass data or a measured conversion supports it.
- When a serving has a household label and weight, display the household label first
  and grams in trailing parentheses, as in `Serving Size 1/2 cup (125g)` above
  `Amount per serving`; an arbitrary viewing amount gets no serving statement. Preserve native volume and count labels such as
  `30mL`, `1 cookie`, `2 crackers`, or `1 bottle` when no gram weight is reported.
- When the selected serving has an exact gram weight, show an explicit `Weight` /
  `Servings` viewing mode. Default to `Weight`: minus and plus adjust by one gram and
  accelerate while held. `Servings` adjusts by complete serving multiples and shows the
  resulting total weight. Format the amount for the selected mode from its first render:
  `Weight` uses grams, while one complete serving uses
  `1 serving (household measure)` and larger multiples use the serving count plus total
  weight. The Nutrition Facts values and basis update with every step;
  a multiple keeps the package serving size and says `Amount for N servings`. Do not
  show the mode switch when only one basis is valid, and never let the same control
  silently change meaning.
- Never present 100g as a package serving unless the source reports it.
- Never infer density from food name, category, provider, or a water-like default.

Nutrition Facts behavior:

- Keep the main label readable on compact screens.
- Preserve primary calories, fat, carbohydrate, fiber, sugars, and protein rows.
- Hide zero-valued secondary nutrients while retaining meaningful primary zeroes.
- Scale values from the exact nutrient basis that matches the selected weight, volume,
  or source serving. Cross-dimension scaling requires a measured relationship;
  presentation rounding never changes the calculation.
- Keep source and basis visible without exposing provider errors or internal mapping
  terminology.
- Keep pending catalog review out of the Nutrition Facts heading. Accepted verification
  may retain its shield; pending review is explained in the supporting Food passport.

Official safety-notice behavior:

- An exact or moderator-confirmed active FDA/FSIS match takes visual priority over a
  preference warning without replacing it.
- The compact card edge is danger red for that current official notice and amber for an
  ordinary dietary or preference conflict.
- Show the official classification, reason, source attribution, source link, and
  package-check instruction. Keep lot, package, and date wording exact when available.
- Never describe an absent match as safe, expose a probable match before moderation,
  or present the notice as medical advice.
- Put the compact danger summary in the primary reading path. Its explicit details
  action opens an app-standard information modal containing the complete official
  notice. Every notice in that modal owns its direct issuing-agency link; multiple
  recalls never share one ambiguous destination.
- Recall-information modals use list-preserving paths such as
  `/ingredients/fridge/manual-entry/recall-notice` and
  `/ingredients/fridge/nutrition/123/recall-notice`. Dismissal and browser Back return
  to the underlying Manual Entry or Nutrition Details state without resetting it.
- Compact cards retain the danger edge and accessible warning text without adding a
  source-link control. Activating the card opens Nutrition details, where the same
  warning-to-summary-to-official-source path is available.

Supporting disclosures appear together at the bottom, in this order when present:

1. `Review these warnings`;
2. `Ingredient details`;
3. food-check details;
4. `Food passport`, containing the current record status, available catalog history,
   information-coverage summary, `Product details`, Data quality, correction, and
   missing-warning tools;
5. image placement, with personal controls for signed-in users and a small moderator-only
   link to the existing review workspace.

All supporting disclosures start closed. The closed Food passport shows only its title
and a bounded status such as `Verified`, `Shared record`, `Personal`, `Unverified`, or
`Review pending`. The open summary distinguishes an update to an accepted
catalog record from a new submission awaiting review; only an existing accepted record
is described as remaining in use. Saved Fridge and Shopping List cards omit these
verification badges entirely without suppressing current food warnings.
Opening it may show database-backed verification dates, accepted revision identity,
label-observation dates, and a concise inventory of available information. Missing
passport information remains `Not provided`; it never means zero, none, allergen-free,
or safe. Technical source, quality, and reporting details remain nested and closed so a
user can ignore them. Supporting disclosures must not interrupt Ingredients,
`Contains`, `May contain`, dietary labels, dietary considerations, current recalls, or
current personalized warnings. Privileged controls stay last and are absent for
ordinary users. Opening or closing a disclosure must preserve the current scroll
position. The shared image editor has one **Save** action and an initially unchecked
**Suggest this adjustment for everyone** checkbox. Save always writes this account’s
placement first, without an authenticator step; only an explicit checked choice sends
a separate suggestion. A suggestion failure never rolls back a successful personal
save: show a non-blocking warning and allow retry. Successful suggestions use a short
thank-you without explaining consensus machinery. Locked images disable only the
suggestion checkbox. **Reset to shared image** is a quiet action that removes the
account override; omit the shared editor’s separate draft-default button here.
Moderators see a **Review image** link to the existing focused workspace. Shared
publishing, trust, restrictions, locks and rollback stay in that workspace behind the
existing verified-authenticator boundary, separate from personal saving.

## Food-Preference Results

The server returns one result for the current account and food:

- `conflict`: reviewed evidence conflicts with at least one active preference;
- `checked`: the active policy covers every active setting and required evidence is
  available, with no conflict found in that information;
- `incomplete`: settings were applied but evidence or policy coverage is missing;
- `not_checked`: no active settings were applied.

No state is a safety guarantee. A card warning frame means `conflict`; no frame does not
mean `checked`. Product names, brands, and categories never provide packaged-food
allergen evidence.

An `incomplete` packaged label whose ingredient list was checked under fully covered
settings says so directly: `Only the ingredient list could be checked` when the allergen
declaration is missing, or `No cross-contact statement on this label` when only the
cross-contact statement is missing. The message names the missing statement and what it
leaves unknown, keeps the warning tone, and never implies the food is safe. Other
incomplete results, including private entries, missing ingredients, unknown identity
and settings without a reviewed rule, list exactly what is missing instead.

When a DB-backed regulated-alcohol disclosure profile applies, including when an
explicit positive ABV resolves that profile for an older record, and ingredient,
allergen, or cross-contact evidence is missing, Nutrition details show one explicit
alcohol-label gap warning even when the account has no saved food preferences. The
warning explains that federal alcohol-label rules may omit major-allergen disclosure,
identifies the unverified safety details, and directs the user to the current package
and manufacturer. Missing evidence remains `unknown`; it never creates a false
allergen-free claim or a compact-card conflict edge. Explicit package declarations
continue through the normal personalized warning path.

When warnings exist, show short plain-language reasons near the main content. Put exact
source text, policy context, and reporting actions in `Review these warnings`. Do not
repeat a generic conflict message when specific reasons are already present.

When an applicable saved preference has an exact reviewed mapping, `More about this
food` may offer `Missing a food warning?`. The report accepts one resolved setting, a
short explanation, optional package date, and optional current-label photo. It stays
private, is idempotent while pending, and does not change product data immediately.

Products with a barcode may offer `Report incorrect information`. The routed correction
sheet starts from the current canonical record, carries the changed field families from
the initiating review, and requests only the evidence roles needed to prove those
changes. An unchanged trusted catalog image continues to satisfy front-package evidence,
and the canonical GTIN continues to satisfy product identity. When every changed field
also has an eligible provider observation, the form explains that the existing
records cover the correction and requests no duplicate photos. If a field has no usable
provider evidence, the sheet requests only that field family's evidence role. The server
derives the required roles again from the submitted differences and provider matches and
does not trust the route hint. The flow creates no duplicate private food or list item,
and the active catalog record remains unchanged until review.

When the same correction sheet is launched from a privileged product workspace, it is
embedded over the current privileged route instead of navigating through Fridge or
another Ingredients list. That privileged entry point disables barcode/provider autofill
and preserves the canonical identity already under review; ordinary Ingredients manual
entry and correction routes retain their existing autofill behavior.

## Fridge And Shopping List

Both lists share the same card and list behavior:

- Search, filtering, DB-backed sorting, visible result count, progressive loading, and
  return-to-top controls. The shared filter sheet can show all items, items with current
  preference or public-health warnings, or items in an active recall. Safety filtering
  uses current server-annotated DB evidence before pagination so counts and pages stay
  accurate.
- The requested list is server-rendered for first paint. The inactive list and
  overlay-only supporting data load during idle time or on demand, while counts remain
  accurate and every food shown to the user retains current server-owned safety
  evaluation.
- Closed routed sheets, dialogs, scanners, and detail views stay outside the initial
  Fridge JavaScript and CSS graph. Opening one loads the shared popin bundle, with an
  accessible loading status if that network boundary is observable.
- Explicit Load more paints its busy state before list retrieval or reflow begins and
  records a bounded interaction diagnostic without changing pagination semantics.
- The full card performs its primary open/select action. Identity has its own readable row, clamped to two lines; a labelled Move to Fridge/Shopping List action and one `…` actions menu stay separate and take priority. The menu holds every other card action, including Favorite, Select item, Rename and Remove, so no separate remove button competes with the card. Selection preserves those action tracks without exposing unavailable actions.
- Long-press, or Select item in a card's menu, enters selection mode and selects that
  card; there is no separate selection entry above the list. Selection remains visible
  without permanent checkboxes in ordinary mode.
- The 500 ms hold in `longPress.ts` starts only on the card's main content, cancels when
  movement means scrolling and suppresses the follow-up click. In selection mode the
  card's native button toggles with `aria-pressed` and a `Select` or `Unselect` name;
  the selected border's width is always reserved, a shared check mark accompanies the
  color, and a polite status announces the mode and count. `Select all`, `Move` and
  `Cancel` replace unrelated actions; canceling, switching lists or moving clears the
  selection.
- Bulk moves are atomic. Selected cards leave together with the established staggered
  direction animation, then remaining cards close the gaps smoothly.
- Each moving card nudges away from its destination before exiting through a temporary
  noninteractive animation layer that the list's scroll container cannot clip; the real
  cards stay hidden until the one atomic write resolves. Reduced motion skips the nudge,
  slide and stagger without delaying the write. Never loop single-item writes.
- Fridge and Shopping List membership is exclusive; a move cannot leave duplicate
  copies in both lists.
- Cards show the accepted image or centered category symbol in the shared left circle,
  beside an inset body with title, category, and meaningful actions. Images stay fully
  opaque inside the circle. Warning frames are strongest on the right edge and fade
  toward the left, distinct from the bright gold Favorite ring; neither changes image
  placement or exposes provider rank.
- Missing-image symbols come from the shared database catalog. A reviewed category
  selects the broad symbol family, then the canonical food name may select a more
  specific symbol only inside that family. Recognizable prepared forms such as pizza,
  curry, or a sandwich may override the family because the prepared form is what users
  recognize. Missing or untrusted categories use bounded food-name rules before the
  honest generic fallback; Ingredients, search, Mix, and Saved do not maintain separate
  symbol guesses.
- The shared fallback catalog covers common ingredients and recognizable prepared-food
  forms across produce, proteins, seafood, drinks, pantry foods, meals, and desserts.
  Compound foods use the recognizable final form rather than an incidental ingredient.
- Renaming a private custom food changes its user-owned name across saved lists, search,
  manual editing, and Nutrition details. Renaming a catalog-backed or external-source
  food remains a personal list alias; Nutrition details continue to show that food's
  canonical source name. The rename dialog explains which behavior applies before the
  user saves the change.
- A saved Fridge or Shopping List item whose barcode matches an active catalog product
  shows that product's nutrition and servings on its card, in Nutrition details and in
  Mix, under the product's status. Numbers the person saved on the item stay in their
  record but are not shown while the product stays in the catalog.
- Remove uses the shared two-step confirmation inside the card's `…` menu. Rename and
  item actions use the shared routed overlays.
- A truly empty Fridge or Shopping List uses a quiet icon, a title, one line naming the
  ways to add (searching, scanning a barcode or entering a label) and an Add your first
  ingredient button that opens the same Add ingredient view. Search, scanning and label
  entry remain behind that single entry; there is no competing empty-state scanner
  action or emphasis. A filtered-empty result explains the current query/filter instead.
- A truly empty Fridge may show one optional DB-backed meal-prep line beneath the normal
  empty-state guidance. Shopping, filtered-empty, error, and safety states retain only
  their factual copy.

## Favorites

Saved food cards and Favorite foods expose a named Favorite/Remove favorite row in
their `…` menu; Food check details retain the compact outlined/filled star. Both use
the same pressed state and mutation owner. A confirmed Favorite adds a 3px bright gold ring, with a darker outer edge in the
light theme and a thin surface-colored separator, to the card's circular media. Selection-only search/chooser cards do not gain a menu;
known Favorite state may still provide the ring and an accessible status description.
Unknown public state creates no status request per card.

The action is independent of preview, selection, list movement, sharing and publication.
It appears only for supported stable shared-catalog, generic-dataset or private-food
identities. Guests and unsupported items do not receive empty menus. Pending updates
prevent repeats; failures restore state with retry guidance.

The filter sheet's one Show group offers Favorites right after All items, beside the
safety filters; one Show choice is active at a time. Choices apply as they are made, and
the sheet stays open, announcing the matching count or `Updating results…`, until it is
closed. Favorites opens the account's bounded Favorite foods collection, including foods
removed from both lists. Query/sort/safety matching and counts remain server-owned;
Load more preserves ordering. Preview opens the established food details and list actions.
Empty, loading and failed reads are explicit; failed reads offer Retry favorites.
Show the shared labelled spinner immediately while loading a filter result, including
queued/debounced search. Do not announce zero results or a stale count until the current
filter request succeeds. Inventory refreshes retain usable content with a loading indicator.
The collection's details and `…` controls stay independent of the full-card preview.
Closing a menu returns focus to its opener; if unfavoriting removed that row, focus
returns to the stable Favorite foods heading.
Deleting an underlying private food cleans up its favorite, while list removal retains it.

The Add ingredient search honors the same Favorites choice, safety filter and
favorite ordering. It can browse favorites without a search term, including foods no
longer in either inventory list. Favorite search reads the authenticated favorites
collection directly; it never filters an already paginated catalog page. Favorite mode
covers all sources and makes that scope visible; ordinary source/trust preferences are
retained for ordinary search. Guests do not receive private favorite browsing.

## Responsive And Accessibility Checks

- No nutrient column, image, name, badge, or action may leave the card or page bounds.
- Compact controls remain readable and operable at the shared minimum target size.
- Focus outlines remain visible inside nested scrollers and sheet chrome.
- Scanner, picker, dialog, and sheet focus enters, stays contained, and returns to the
  opener.
- Reduced motion keeps every state change and action functional without relying on the
  animation.
