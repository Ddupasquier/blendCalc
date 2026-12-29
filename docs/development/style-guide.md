# blendCalc Style Guide

## Purpose And Scope

The Ingredients page sets the visual language for blendCalc. Its search,
forms, ingredient cards and nutrition details show how the shared typography,
spacing, controls and feedback work together.

## Maintenance Contract

Use the Ingredients page, ingredient search, manual entry and nutrition details
as the reference for all views, including empty, loading and error states. Follow
the [development rules](dev-rules/dev-rules.md) for accessibility and reuse.

All UI work must:

1. Read this guide and the development rules before changing a view.
2. Reuse the Ingredients components, tokens, and interaction patterns whenever the new
   requirement has the same purpose.
3. Keep a necessary view-specific difference local to the owning component; do not
   silently redefine a global pattern.
4. Update this guide when an approved Ingredients change alters a reusable visual
   expectation.
5. Suggest a development-rule update when a visual finding exposes a repeatable
   engineering or accessibility requirement.
6. Record intentional exceptions in the relevant component or feature documentation,
   including why the shared pattern does not fit and whether the difference should later
   become reusable.
7. Never derive a new global rule from unfinished Mix, Saved Recipes, Profile, or
   Moderation UI.
8. Compare every UI change with the closest approved Ingredients pattern before and
   after implementation. Review all applicable states and every consumer of a changed
   shared primitive; visual cohesion is required for handoff rather than deferred
   cleanup.

Keep this guide focused on current decisions. Remove superseded guidance when a pattern
changes; do not preserve competing generations of the same visual system.

## Guide Navigation

| Area                  | Sections                                                                                                                                                                     |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foundations           | [Visual direction](#visual-direction), [brand](#brand), [color](#color-system), and [typography](#typography)                                                                |
| Layout                | [Spacing and layout](#spacing-and-layout), [borders and focus](#borders-focus-and-depth), and responsive rules                                                               |
| Reusable UI           | [Component selection](#component-selection), [feedback](#feedback-and-user-facing-messages), [badges](#badges-and-privileged-actions), and [motion](#motion-and-interaction) |
| Ingredients reference | [Ingredients page patterns](#ingredients-page-patterns), including cards, media, search, manual entry, and nutrition details                                                 |
| Implementation        | [SCSS ownership](#scss-and-file-ownership), [applying the system](#applying-the-system-to-any-ui-change), and the [review checklist](#review-checklist)                      |

## Sources Of Truth

Use this order when implementing or reviewing styling:

1. [`dev-rules/dev-rules.md`](dev-rules/dev-rules.md) for mandatory rules.
2. This guide for the approved Ingredients visual language and component selection.
3. [`src/styles/_variables.scss`](../../src/styles/_variables.scss) for exact app-wide
   values.
4. The reusable component and its paired SCSS file for component behavior and local
   geometry.
5. [`project-structure.md`](project-structure.md) for file ownership.
6. [`ui-functionality.md`](ui-functionality.md) and its matching view contract for
   behavior that a redesign must preserve.

Do not copy a screenshot measurement into code when an existing component or semantic
token already owns the decision.

## Visual Direction

- Design a calm task-focused desktop workspace that collapses into a clear compact flow. Keep ingredient editing visible beside contextual nutrition when space permits.
- Use light neutral surfaces, dark navy text, muted blue-gray supporting text, and green
  for the primary action/active state.
- Reserve amber for warnings and privileged emphasis, and red for actual errors or
  destructive actions.
- Prefer spacing, surface contrast, and borders over decoration.
- Do not use box shadows.
- Keep accent colors intentional; an entire list does not need an accent-colored border
  or background to appear interactive.
- Use plain, helpful user-facing language. Do not expose provider errors, database
  wording, or internal validation terminology.
- Preserve complete focus outlines and useful touch targets even when the visual control
  is compact.

## Brand

The blendCalc logo is the brand kit's stained-glass leaf "b". It replaces the first
letter of the name, so the wordmark reads as one word: the logo, then `lendCalc`.

- In app pages, draw the logo with `BrandMark` followed by `APP_NAME.slice(1)`, as the
  header and the Story image do, never with an image file. Never place the logo beside
  the full word `blendCalc`.
- Keep the letter spacing even; the leaf may overlap the "l".
- At 48 px and under, use the simplified leaf, which `BrandMark` and the favicon draw.
  Larger artwork uses the kit's detailed leaf.
- Kit files marked on-light (navy "b") go on light backgrounds and on-dark files (cream
  "b") on dark ones. `BrandMark` takes the surrounding text color for its "b"; the leaf
  keeps its own colors and navy outline in both themes.
- Brand colors are green `#56AD7B`, navy `#1A1A2E`, cream `#F5F2EB` and pink `#F7A6A1`.
- The whole kit is stored unchanged in `docs/assets/brand-kit/`, including files nothing
  uses yet. Take kit files from there and copy them unchanged. Do not redraw, recolor or
  regenerate the logo, and do not add shadows to the splat artwork.
- The README banner and the documentation site read their files from the stored kit.
  Files that must live elsewhere are byte-for-byte copies: `src/lib/assets/favicon.svg`
  is the kit's web favicon (`3-app-icons/web/favicon.svg`), and the native app icons
  come from the kit's `3-app-icons` files. `tests/config/brandKit.test.ts` keeps each
  copy equal to its kit file.
- The favicon's address, `APP_FAVICON_URL`, ends in a version: the first eight
  characters of the icon's SHA-256. A changed icon therefore gets a new address, and
  browsers fetch it instead of keeping their cached copy. The favicon test fails until
  the version matches the icon.
- The tagline is "Know your food." and the site is blendcalc.food. The site's own link
  preview is `static/social-preview.png`; the kit's link-preview image is for links to
  other places.
- The smoothie cup is retired and does not return as the brand.

## Color System

### Theme Contract

The app supports `system`, `light`, and `dark` appearance preferences. `system` follows
the device color-scheme setting; explicit light or dark choices remain stable across
devices through the authenticated profile.

- Global semantic color roles are declared as CSS custom properties in
  `src/styles/_themes.scss`.
- Existing SCSS consumers continue to use the `$app-*` roles in
  `src/styles/_variables.scss`; those roles resolve to the runtime theme properties.
- New components must use semantic roles rather than branch their markup or styles by
  theme.
- Theme-sensitive page, surface, text, action, border, focus, status, and overlay
  colors must not be written as component literals. Add or reuse a semantic theme role.
- High-contrast data artifacts such as the Nutrition Facts label may intentionally
  remain black on white when that presentation is part of the artifact itself. Keep
  their fixed palette isolated inside the artifact rather than exposing fixed colors as
  app-wide theme roles.
- Fixed illustration, image-mask, camera-viewport, and theme-preview colors may remain
  component-local only when they describe the visual asset itself and remain legible
  independently of the surrounding theme.
- Product images, food symbols, warnings, errors, success states, focus indicators,
  disabled controls, overlays, and transparent media must remain legible in both themes.
- Theme previews in Profile communicate the choice but do not create a second palette or
  component system.

### Ingredients Shell Palette

These are the primary colors for new and rebuilt views.

| Role                   | Token                         | Value                 | Use                                                     |
| ---------------------- | ----------------------------- | --------------------- | ------------------------------------------------------- |
| Page                   | `$app-shell-surface-page`     | `#f8f8fb`             | App canvas, route and right-sheet background            |
| Panel                  | `$app-shell-surface-panel`    | `#fff`                | Cards, sheet panels, raised-by-contrast content         |
| Control                | `$app-shell-surface-control`  | `#e9e9ed`             | Quiet controls, inactive tabs, neutral inputs           |
| Soft surface           | `$app-shell-surface-soft`     | `#f8f7f5`             | Subtle active or grouped content surface                |
| Primary text           | `$app-shell-text-primary`     | `#1a1a2e`             | Titles, labels, important values                        |
| Muted text             | `$app-shell-text-muted`       | `#626779`             | Descriptions, metadata, helper text                     |
| Text on primary accent | `$app-shell-text-on-accent`   | `#11141c`             | Copy and icons on primary green actions                 |
| Text on custom accent  | `$app-shell-text-on-custom`   | `#fff`                | Copy and icons on custom/private accents                |
| Text on danger accent  | `$app-shell-text-on-danger`   | `#fff`                | Copy and icons on destructive accents                   |
| Text on media          | `$app-shell-text-on-media`    | `#fff`                | Copy over fixed dark camera or image media              |
| Accent text            | `$app-shell-text-accent`      | `#28653c`             | Legible green text on neutral and soft surfaces         |
| Primary accent         | `$app-shell-accent-primary`   | `#57a773`             | Primary action, active state, success emphasis          |
| Soft accent            | `$app-shell-accent-soft`      | `#e8f5ee`             | Active soft state, fallback-media lane, success surface |
| Informational accent   | `$app-shell-accent-info`      | `#327794`             | Informational icon or source treatment                  |
| Danger accent          | `$app-shell-accent-danger`    | `#cc3c3c`             | Destructive action                                      |
| Subtle border          | `$app-shell-border-subtle`    | `rgba(0, 0, 0, 0.08)` | Neutral control and panel boundaries                    |
| Overlay backdrop       | `$app-shell-overlay-backdrop` | `rgba(0, 0, 0, 0.42)` | Shared sheet, dialog, and tutorial scrim                |

The values above describe the light palette. The matching dark values live beside them
in `_themes.scss`; component code consumes the same semantic roles in either theme.
The Nutrition Facts artifact owns its fixed paper and ink locally and must not reuse a
theme surface as permanent black-label paper.

### Semantic Supporting Colors

| Role                  | Token                  | Value     | Use                                                         |
| --------------------- | ---------------------- | --------- | ----------------------------------------------------------- |
| Warning amber         | `$app-highlight`       | `#f4b942` | Ordinary ingredient-card warning frame and privileged crown |
| Warning hover/strong  | `$app-highlight-hover` | `#d99a24` | Strong warning emphasis, not ordinary copy                  |
| Error base            | `$app-danger-bg`       | `#e7b0b8` | Source color for error surfaces                             |
| Destructive brown-red | `$app-danger-action`   | `#9c5f46` | Destructive/strong error treatment                          |
| Warning base          | `$app-warning-bg`      | `#efc6a9` | Source color for warning surfaces                           |
| Custom base           | `$app-custom-bg`       | `#cbb8e8` | Private unmatched custom-food tint                          |
| Custom strong         | `$app-custom-strong`   | `#7b5fa3` | Custom-food text/accent where needed                        |

`StatusMessage` derives its final warning and danger surfaces from the semantic colors
above. Use the component rather than reproducing those surfaces.

Secondary text on a tinted status surface uses `$app-status-text-muted` (`#50556a`),
which is darker than `$app-shell-text-muted` in the light theme. Text on the error,
warning and success tints, and accent or danger text on the page surface, keeps WCAG
AA contrast (4.5:1) in both themes; `tests/config/themeArchitecture.test.ts` measures
those pairs.

### Compatibility Colors

Some shared Ingredients components still consume the older `$app-bg`, `$app-section-bg`,
`$app-border-color`, `$app-primary`, `$app-accent`, and `$app-btn-*` roles. They remain
supported so existing components render consistently, but they are **not** a second
palette for new views.

For new work:

- Prefer `$app-shell-*` and `$app-status-*`.
- Reuse the existing component if it owns a compatibility color.
- Do not manually reproduce a compatibility color in a new feature.
- Migrate a shared component deliberately rather than swapping one token in one caller.

## Typography

### Families

| Purpose   | Token                        | Use                                                                    |
| --------- | ---------------------------- | ---------------------------------------------------------------------- |
| Interface | `$app-font-family-interface` | Body copy, controls, labels, metadata                                  |
| Display   | `$app-font-family-display`   | Page titles, major sheet titles, prominent headings                    |
| Data      | `$app-font-family-data`      | Nutrition Facts and dense numeric data where narrow forms aid scanning |

Each family token is a system font stack. BlendCalc ships no web fonts, so text renders
in fonts the device already has, with no font download, font license or Content
Security Policy exception. Do not self-host or link DM Sans, Plus Jakarta Sans or any
other web font in the app. The separate documentation site keeps its own self-hosted
fonts.

- Interface, and buttons through `$app-button-font-family`:
  `"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif`
- Display:
  `"Avenir Next", "Segoe UI Variable Display", "Trebuchet MS", system-ui, sans-serif`
- Data: `"Arial Narrow", "Aptos Narrow", Arial, sans-serif`

Apple devices render interface text in San Francisco (`system-ui`) and display text in
Avenir Next. Windows renders Segoe UI. Android and Linux use their system sans-serif,
such as Roboto. Layout and visual checks measure these stacks; the Recipe Story image
draws with the same stacks.

### Weights

| Token                       | Value | Typical use                                     |
| --------------------------- | ----- | ----------------------------------------------- |
| `$app-font-weight-regular`  | `400` | Long-form/body copy                             |
| `$app-font-weight-medium`   | `600` | Helper text and supporting metadata             |
| `$app-font-weight-semibold` | `700` | Section emphasis                                |
| `$app-font-weight-bold`     | `800` | Buttons, labels, collapse headings              |
| `$app-font-weight-heavy`    | `900` | Ingredient-card names and page-display emphasis |

### Sizes

| Token                | Value     | Typical use                                 |
| -------------------- | --------- | ------------------------------------------- |
| `$app-font-size-2xs` | `0.68rem` | Dense secondary data only                   |
| `$app-font-size-xs`  | `0.76rem` | Badges, progress tabs, compact labels       |
| `$app-font-size-sm`  | `0.88rem` | Metadata, helper text, compact controls     |
| `$app-font-size-md`  | `1rem`    | Inputs, buttons, card names, normal UI      |
| `$app-font-size-lg`  | `1.08rem` | Sheet and section headings                  |
| `$app-font-size-xl`  | `1.25rem` | Prominent content and fallback food symbols |
| `$app-font-size-2xl` | `1.5rem`  | Compact page titles and major card emphasis |
| `$app-font-size-3xl` | `2.1rem`  | Large data headings such as Nutrition Facts |
| `$app-font-size-4xl` | `2.75rem` | Maximum landing-page display size           |

Page titles use `$app-font-size-page-title` (`clamp(1.5rem, 7vw, 2.1rem)`). The landing
hero uses `$app-font-size-hero-title` (`clamp(2.1rem, 7vw, 2.75rem)`). These semantic
roles preserve fluid scaling without allowing each route to invent a different clamp.

### Line Heights

| Token                      | Value  | Typical use                                       |
| -------------------------- | ------ | ------------------------------------------------- |
| `$app-line-height-none`    | `0`    | Inner wrappers that must contribute no text box   |
| `$app-line-height-tight`   | `1`    | Icons, badges, and single-line compact data       |
| `$app-line-height-heading` | `1.1`  | Display headings and compact multiline labels     |
| `$app-line-height-compact` | `1.2`  | Dense metadata and short supporting information   |
| `$app-line-height-ui`      | `1.35` | Standard interface copy, prompts, and form help   |
| `$app-line-height-body`    | `1.45` | Longer reading content and descriptive paragraphs |

### Tracking

| Token                        | Value     | Typical use                                  |
| ---------------------------- | --------- | -------------------------------------------- |
| `$app-letter-spacing-tight`  | `-0.04em` | Display-heading optical tightening           |
| `$app-letter-spacing-normal` | `0`       | Explicitly neutral tracking                  |
| `$app-letter-spacing-data`   | `0.01em`  | Numeric and Nutrition Facts data             |
| `$app-letter-spacing-label`  | `0.04em`  | Metadata labels                              |
| `$app-letter-spacing-wide`   | `0.08em`  | Uppercase eyebrow and status emphasis        |
| `$app-letter-spacing-wider`  | `0.1em`   | Rare high-emphasis uppercase section markers |

The root size is `$app-font-size-base` (`16px`). Do not invent nearby font sizes to make
one label fit. First use the existing scale, fix layout constraints, and allow safe
wrapping or truncation where the context requires it.

Every application `font-family`, `font-size`, `font-weight`, `line-height`, and
`letter-spacing` declaration uses this semantic scale. Components may explicitly
inherit typography, but they do not introduce raw substitute values. Buttons use the
shared button family, `800` weight, and `1.1` line height.

Underlined links and actions set `text-underline-offset` with
`$app-text-underline-offset` (`0.2em`), so every underline sits the same distance below
its text.

## Spacing And Layout

### Shared Spacing Scale

| Token                     | Value      | Use                                                               |
| ------------------------- | ---------- | ----------------------------------------------------------------- |
| `$app-gap-lg`             | `1.5rem`   | Major view or section separation                                  |
| `$app-gap-md`             | `0.75rem`  | Standard Ingredients rhythm between sections, cards, and controls |
| `$app-gap-sm`             | `0.5rem`   | Related controls and card actions                                 |
| `$app-gap-xs`             | `0.3rem`   | Tight label/icon and heading relationships                        |
| `$app-gap-2xs`            | `0.15rem`  | Card title-to-subtitle relationship                               |
| `$app-gap-micro`          | `0.06rem`  | Rare optical separation                                           |
| `$app-gap-inline-compact` | `0.2rem`   | Compact inline content                                            |
| `$app-gap-badge-inline`   | `0.176rem` | Badge-to-title relationship                                       |

`$app-gap-md` is the default repeated gap. Choose another value because the relationship
is semantically tighter or broader—not because a screenshot is a few pixels different.

Stacked ingredient cards sit one spacing token apart, measured between the visible card
bodies. Each card leaves a small inset above and below its body for the round image, so
a card list sets its row gap with the `stack-gap` mixin from the shared ingredient-card
layout, which subtracts that inset: `$app-gap-md` by default and `$app-gap-sm` in compact
lists. Do not set a raw `gap` on a list of ingredient cards.

Padding, margins, gaps and radii that match a shared decision use its token, such as
`$app-shell-control-padding-x` for control padding, `$app-text-badge-padding-*` for text
badges and `$app-callout-accent-width` (`0.3rem`) for the accent edge of a callout panel.
A literal stays only for geometry unique to one component, as Rule 3 allows.
`tests/config/scssArchitecture.test.ts` fails when a `padding`, `margin`, `gap` or
`border-radius` declaration writes a raw length equal to a `$app-gap-*` or shared radius
token. Name a measured value that only happens to match as a component-local variable.

### Shell Geometry

| Decision                       | Token                              | Value                   |
| ------------------------------ | ---------------------------------- | ----------------------- |
| Compact overall max width      | `$app-max-width`                   | `600px`                 |
| Compact content max width      | `$app-shell-content-max-width`     | `520px`                 |
| Header height                  | `$app-shell-header-height`         | `4rem`                  |
| Narrow-phone header height     | `$app-shell-header-height-compact` | `3.5rem`                |
| Bottom navigation height       | `$app-shell-nav-height`            | `4.85rem`               |
| Narrow-phone navigation height | `$app-shell-nav-height-compact`    | `4.25rem`               |
| Horizontal shell padding       | `$app-shell-padding-x`             | `1rem`                  |
| Vertical shell padding         | `$app-shell-padding-y`             | `1.2rem`                |
| Privileged desktop side gutter | `$app-privileged-desktop-gutter`   | Responsive to `15rem`   |
| Privileged queue-card width    | `$app-privileged-card-grid-*`      | `32rem`–`40rem`         |
| Width breakpoints              | `$app-breakpoint-xs/sm/md`         | `420px / 520px / 680px` |
| Desktop workspace breakpoint   | `$app-breakpoint-desktop`          | `64rem`                 |
| Desktop navigation width       | `$app-desktop-nav-width`           | `11rem`                 |
| Desktop content max width      | `$app-desktop-content-max-width`   | `88rem`                 |
| Desktop summary width cap      | `$app-desktop-summary-width`       | `21rem`                 |
| Compact-height breakpoint      | `$app-breakpoint-height-compact`   | `700px`                 |

Account for `env(safe-area-inset-*)`, keep a `vh` fallback before `dvh`, and do not
introduce horizontal overflow at narrow widths or 200% text zoom.

### App-Wide Responsive Contract

The visual language remains derived from the completed Ingredients experience, but its
responsive contract applies to every route and shared primitive.

| Trigger                                          | Intended response                                                                                                                   |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Up to `$app-breakpoint-xs` (`420px`)             | Compact phone geometry; stack crowded actions and narrow form columns; reduce repeated card/surface padding where documented        |
| Up to `$app-breakpoint-sm` (`520px`)             | Collapse layouts that need more than one comfortable phone column; keep overlays and popovers inside viewport edges                 |
| Up to `$app-breakpoint-md` (`680px`)             | Collapse tablet/desktop split panels and multi-column workflow regions                                                              |
| Up to `$app-breakpoint-height-compact` (`700px`) | Reduce fixed chrome, repeated vertical rhythm, and overlay padding without automatically treating a wide landscape screen as narrow |

Privileged-tool right sheets are the deliberate exception to the app shell's narrow
content cap. At widths above `$app-breakpoint-md`, the landing page and every focused
tool fill the available app workspace inside one shared responsive side gutter that
grows to `15rem`. At the desktop navigation breakpoint, that workspace starts beside
the persistent sidebar and ends at the viewport's right edge. Focused tools retain a
persistent instruction rail and a flexible work
column instead of adding an independent content-width cap. Repeated task and destination
cards stop growing at `40rem`; once another `32rem` card fits, the collection adds a
column rather than stretching buttons, borders, and short copy across empty space.
Cards in the same grid row stretch to the tallest card in that row so their surfaces
and action areas align.
Empty queue states and decision-only forms use the same `40rem` readable bound rather
than filling an otherwise empty work column. Repeated repair and catalog-review records
follow the same grid rule as queue cards. Repeated diagnostic disclosures also wrap at
those bounds, but align to the start while open so expanding one disclosure does not
manufacture empty height in its neighbors. Single comparison or correction workflows may
use more width only when their internal evidence uses that width to communicate a
meaningful relationship. At or below that breakpoint they keep the established
single-column mobile flow. Resizing reflows the same route in place without a mode
prompt, reload, or loss of entered form state; ordinary app right sheets retain their
existing width.

The privileged-tools route family owns one desktop-only utility toolbar in the
persistent left instruction rail. Its Product lookup action opens a bordered, movable
inspector without a backdrop or modal
focus trap, allowing the task underneath to remain readable. The inspector uses the
shared segmented control, actions, status messages, and checkbox primitives; it relies
on surfaces and borders rather than shadow for depth. Stored and live-provider scopes
remain visibly distinct, and comparison rows pair color with explicit difference,
missing, or incompatible-basis text. The inspector is absent at and below the shared
`680px` breakpoint rather than becoming another mobile overlay.

At the compact width or height tier, the fixed header/navigation, authenticated route
shell, shared sheets/dialogs/popovers, common controls, and feature-specific compact
layouts use coordinated geometry. This is a system change, not independent one-off
overrides. Primary controls remain at least `2.75rem` (`44px`), normal body text remains
readable, and safe-area insets remain part of every fixed or modal boundary. Documented
compact controls may be visually smaller only when they remain distinct, operable, and
at least the WCAG 2.2 minimum target size.

Compact density comes primarily from smaller repeated gaps, panel padding, headings,
metadata, and decorative frames—not from making primary tap targets unusable. Bottom
sheets hug short content by default, use their bounded internal scroller when content is
long, and occupy the larger fixed-height surface only when a workflow explicitly requests
the `fill` mode. Dialogs, popovers, upload controls, disclosures, card groups, and route
panels use the same compact tier rather than retaining desktop-sized internal spacing.

Use width and height queries for different jobs. Width queries may stack columns,
actions, and form fields. Compact-height queries reduce vertical gaps, padding, fixed
chrome, and overlay framing; do not stack a wide landscape layout merely because it is
short. Prefer fluid `min()`, `max()`, `clamp()`, bounded grids, and wrapping before
adding another breakpoint.

Every page and overlay must be checked at `320px × 568px`, `360px × 740px`,
`390px × 844px`, `420px × 844px`, `740px × 360px`, tablet, desktop, and 200% text
zoom. Content must remain reachable without horizontal page scrolling. Fixed controls,
dialogs, sheets, popovers, and notifications preserve safe areas and never cover their
own required actions.

Every account primary view—Ingredients, Mix, Saved Recipes, and Profile—uses the
shared `ViewFrame`, `ViewTop`, and `ViewBody` shell contract. The guest Mix uses the
same calculator frame and header/navigation dimensions, with Calculator, Help and
Sign in replacing private destinations. On compact layouts, only
that view's main content scroller controls header direction: deliberate downward movement
retracts its complete top region, and a short upward movement reveals it before returning
to the top. Ingredients retracts its title, Add ingredient, saved-list search and filters;
Mix retracts its title, supporting copy, status, and actions; Saved Recipes retracts its
title and search/sort controls; Profile retracts its title and supporting copy. Switching
an Ingredients list or changing a Saved filter restores the top region. Scrolling inside
Mix child lists, bottom sheets, or right sheets never changes the underlying header.
The shared tracker pauses and rebases while header geometry settles so it cannot shudder
or immediately reverse itself. Wider layouts keep every complete header visible, and
reduced motion preserves visibility behavior without animating the transition.

Top-level Mix sections place panel padding inside the animated disclosure body rather
than around the whole collapse. A closed section therefore occupies only the shared
summary control height and section border; opening it restores the normal tokenized body
inset without changing the summary target or introducing a second panel shell.

Ingredients keeps a green Add ingredient action separate from Search your ingredients
and its adjacent saved-list filter. Desktop places these controls in one toolbar;
compact layouts place Add ingredient above the search/filter row. Saved-list search
uses `ListControls`; catalog search stays inside the Add ingredient view alongside
Scan barcode and Type it in, with complete accessible labels. Mix opens its
picker directly and reuses the same search/form owners. Its desktop picker shares the
working canvas with the recipe and a compact live nutrition summary;
compact layouts retain the accessible sheet. Search and label entry stay available
to guests, while barcode entry clearly communicates the one-successful-lookup trial
and subsequent sign-in requirement. Cancellation, denied camera access and failed
lookups must not look like successful trial use.
The compact Fridge/Shopping List segmented control uses
shorter visual pills, smaller labels, and tighter count badges. The outer track uses
the same pill radius as its child tabs. Its outer padding and expanded hit area keep
each tab's combined touch target at least `44px`. Switching lists slides one shared
selected surface horizontally between the tabs. That surface first stretches across the
full inner track, retracts into the destination tab, and finishes with one small damped
jiggle. The liquid motion communicates the spatial change without moving or distorting
the labels, counts, focus targets, or tab semantics. Reduced motion keeps the state
change immediate.

Treat `360px × 740px` as the reference compact portrait viewport and continue supporting
`320px × 568px` phones plus short landscape windows. Widths between the shared
breakpoints remain fluid. At `64rem`, primary views expand into a desktop workspace
with persistent left navigation and responsive card grids. Mix uses an adaptive live
summary beside the editor from that same tier. Ingredient editing stays above the
customizable analysis panels, including when an older saved layout placed charts first.
Its picker takes the contextual column
while a compact overview stays with the editor; smaller layouts use the compact
overview above the editor. Summary grids wrap to their available width. Shared settings
live in `src/styles/_workspace.scss` and are exposed through
the CSS token layer in `app.scss`/`_variables.scss`: navigation width, content cap, summary
width and sheet/form caps. Keep form text readable inside the wider workspace and
Profile grid cards at their natural height. Do not add device-brand breakpoints;
add a content or height breakpoint only when the layout actually changes.

### Controls And Surfaces

| Decision                       | Token                               | Value     |
| ------------------------------ | ----------------------------------- | --------- |
| Standard control height        | `$app-shell-control-height`         | `2.95rem` |
| Narrow-phone control height    | `$app-shell-control-height-narrow`  | `2.75rem` |
| Compact control height         | `$app-shell-control-height-compact` | `2.15rem` |
| Standard horizontal padding    | `$app-shell-control-padding-x`      | `0.85rem` |
| Card radius                    | `$app-shell-radius-card`            | `1rem`    |
| Control radius                 | `$app-shell-radius-control`         | `1rem`    |
| Sheet radius                   | `$app-shell-radius-sheet`           | `1.35rem` |
| Pill radius                    | `$app-shell-radius-pill`            | `999px`   |
| Compact card padding           | `$app-shell-card-padding-compact`   | `0.85rem` |
| Ingredient card minimum height | `$app-shell-card-min-height`        | `5.25rem` |
| Circular action size           | `$app-shell-action-icon-size`       | `2.2rem`  |

Use a local SCSS value for unique geometry, such as an image-mask stop or OCR preview
measurement. Do not add it to `_variables.scss` unless independent components should
change together.

## Borders, Focus, And Depth

- Use surfaces and borders to create hierarchy. Do not use box shadows.
  The standalone documentation site is the approved, scoped exception: restrained
  shadows may separate its illustration and modal surfaces. App components remain
  shadow-free; documentation presentation stays under `config/documentation/`.
- Neutral boundaries use `$app-shell-border-subtle`.
- Ingredient cards keep a transparent `2px` border so selection can become visible
  without changing layout.
- The shared focus treatment is `$app-focus-outline` (`2px solid #4f4842`) with
  `$app-focus-outline-offset` (`2px`) unless a clipped internal control intentionally
  uses zero offset.
- Focus outlines must remain fully visible. Reserve space in sheet chrome and scroll
  containers rather than clipping them.
- Color must not be the only state signal. Preserve native state, accessible labels,
  text, or another non-color cue.
- Controls need practical touch targets even when the visible icon is smaller.

## Component Selection

Check the existing primitive before writing markup or SCSS.

| Need                                  | Use                                | Notes                                                                                                                                                                                                                                                                |
| ------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Main rectangular CTA                  | `RoundedActionButton`              | Current Ingredients action shape; supports primary, outline, quiet, soft, neutral, and dashed roles, plus danger only for the confirming step of a destructive action                                                                                                |
| Existing compact/general CTA contract | `ActionButton`                     | Reuse where already established; do not create a third rectangular button family                                                                                                                                                                                     |
| Circular icon action                  | `CircleIconButton`                 | Default for every icon-only action; owns size, loading, pressed/disabled state, and centering                                                                                                                                                                        |
| Clustered icon control                | `IconControlButton`                | Squarish exception for dense horizontal toolbar/input rows such as Search, Barcode, and Filters; a lone, floating, or inline icon action stays circular                                                                                                              |
| Compact chip/filter action            | `PillButton`                       | Selected state must also be exposed through `aria-pressed`                                                                                                                                                                                                           |
| Tabs                                  | `SegmentedControl`                 | Pill tabs for Fridge/Shopping; compact tabs inside dense panels                                                                                                                                                                                                      |
| Back or close                         | `BackButton` / `CloseButton`       | Do not recreate chevrons, circles, or hit areas                                                                                                                                                                                                                      |
| Collapse                              | `CollapsibleSection`               | Chevron stays left; badges/actions stay right; shared open/close motion preserves mounted content                                                                                                                                                                    |
| Specialized disclosure indicator      | `DisclosureChevron`                | Right when closed, animated down when open; use instead of local chevron rotation                                                                                                                                                                                    |
| Bottom overlay                        | `BottomSheet`                      | Owns the pointer handle, title, labelled Close sheet button, focus starting on the title, close behavior, safe area, and navigation clearance; no duplicate top Back control; an optional footer below the scrolling content holds actions docked with `sheetFooter` |
| Right-side data view                  | `RightSheet`                       | Search and full-content slide-in views; `desktopDialog` centers one as a modal dialog from the desktop breakpoint up; `BottomSheet` takes the same prop for a wider form dialog, and `compactDesktopDialog` keeps a short confirmation at the sheet's phone width    |
| Sheet action row                      | `BottomSheetAction`                | Owns row geometry and circular leading icon; the label stays on one line and a description wraps; menu-row Favorite uses it through `FavoriteButton`                                                                                                                 |
| Status feedback                       | `StatusMessage`                    | Info, success, warning, and danger; use approved friendly copy                                                                                                                                                                                                       |
| Optional delight copy                 | `SecondaryDelightMessage`          | One quiet DB-backed secondary line in an already successful, empty, or non-danger summary; never critical instructions                                                                                                                                               |
| Input-bound loading                   | `InputLoadingFrame`                | Spinner appears inside the related input/select                                                                                                                                                                                                                      |
| General loading                       | `LoadingSpinner`                   | Never draw a feature-local spinner                                                                                                                                                                                                                                   |
| Photo input                           | `PhotoUploadInput`                 | Single/multiple photo prompt, count, status, and validation                                                                                                                                                                                                          |
| Toggle                                | `ToggleSwitch`                     | Boolean settings; do not use a checkbox as an on/off switch                                                                                                                                                                                                          |
| Fixed-choice dropdown                 | `SelectField`                      | Accessible combobox and locally overlaid listbox with shared label, helper, keyboard/typeahead, focus, disabled, and responsive states; a hidden native select preserves required validation and form submission; `listRegion` opens the list in its owner's layout  |
| Compact metadata badge                | `TextBadge`                        | Owns centering, tone, padding, and truncation; shows its whole label and truncates only when its container is narrower than the label                                                                                                                                |
| Action-required count                 | `ActionRequiredCountBadge`         | Red circled count for pending privileged work; render only above zero                                                                                                                                                                                                |
| Structured metadata pill              | `MetadataPill`                     | Ingredient labels, kcal, goal progress, and other compact label/value or label/icon metadata; keeps the badge size `$app-font-size-xs` at every width                                                                                                                |
| Verified evidence                     | `VerifiedStatusBadge`              | Detail/search contexts where verification helps a decision                                                                                                                                                                                                           |
| Privileged group marker               | `PrivilegedActionBadge`            | One crown in the owning group header, not every child action                                                                                                                                                                                                         |
| Centered icon wrapper                 | `CenteredIcon`                     | Required inner alignment layer for icon controls                                                                                                                                                                                                                     |
| Noninteractive circular icon          | `CircularIconFrame`                | Compose through a focused component such as `StatusIconBadge`                                                                                                                                                                                                        |
| Circular image or avatar              | `CircularMediaFrame`               | Avatars, circular food symbols, and circular image previews; owns clipping and centering                                                                                                                                                                             |
| UI icon                               | `src/lib/assets/icons`             | No raw emoji, one-off inline SVG, or CSS-drawn glyph unless the symbol is text content; directional arrows use `Chevron` with a direction                                                                                                                            |
| Progressive list footer               | `PaginatedListControls`            | Load more appears only while another page exists and Return to top only when the list overflows; never numbered pages or scroll-triggered loading                                                                                                                    |
| List filter/sort sheet                | `ListSortSheet`                    | Route-backed bottom sheet; may combine optional `Show` filters with sorting                                                                                                                                                                                          |
| Confirmation modal                    | `ConfirmationDialog`               | Destructive or consequential decisions requiring explicit confirmation                                                                                                                                                                                               |
| Text-entry modal                      | `TextInputDialog`                  | Focused rename/edit prompt with shared validation and action layout                                                                                                                                                                                                  |
| Guided feature tour                   | `TutorialOverlay`                  | Compact checklist and recoverable contextual Help using real Mix controls; see [First-Mix Guidance](#first-mix-guidance)                                                                                                                                             |
| Sign-in entry surface                 | `GuestAccessPageShell`             | Shared floating-food background, responsive guest card, safe-area spacing, and light/dark surfaces                                                                                                                                                                   |
| Public page chrome                    | `PublicPageShell`                  | Public header with current-section navigation, footer links, and the landing cream or default plain canvas                                                                                                                                                           |
| Public long-form reading              | `PublicArticle`                    | Guides index, guides and About: heading, lead, prose sections, worked-example formula and the guide list under them                                                                                                                                                  |
| Public guide list                     | `PublicGuideList`                  | Titled list of guide links with one-line summaries, under a public article and under the guest calculator                                                                                                                                                            |
| Public policy reading                 | `LegalNoticeShell`                 | Shared readable privacy/terms content inside the public page shell; token-based heading, link, focus and section spacing                                                                                                                                             |
| Authenticated security surface        | `AccountSecurityPageShell`         | Shared responsive card and heading hierarchy for MFA, recovery, and password-security routes                                                                                                                                                                         |
| Repeated-tap safety                   | `TwoStepConfirmation`              | In-place deletion: the first activation only arms the control and updates its label; a distinct second one runs it; the guard expires, ignores a repeated event, and prevents double-tap zoom                                                                        |
| Privileged action container           | `PrivilegedActionGroup`            | Groups privileged moderator, admin, or developer actions and owns one crown                                                                                                                                                                                          |
| Moderator review list                 | `ModeratorReviewList`              | Shared queue count, record spacing, and calm empty state for privileged review work                                                                                                                                                                                  |
| Moderator review card                 | `ModeratorReviewCard`              | Identity/status header followed by evidence and decision content in one consistent card shell                                                                                                                                                                        |
| Privileged workspace start            | `PrivilegedWorkspaceGuide`         | Current waiting/clear/on-demand state, first step, and explicit completion condition before privileged records                                                                                                                                                       |
| Privileged tool help                  | `PrivilegedToolInformationSheet`   | Contextual usage trigger, review flow, completion condition, action effect, and guardrail opened from one circular info action                                                                                                                                       |
| Catalog review product inbox          | `CatalogReviewProductInbox`        | One compact destination per canonical product/UPC with a total badge and written category breakdown; individual findings stay in the product detail                                                                                                                  |
| Desktop product evidence lookup       | `PrivilegedProductLookup`          | Route-wide movable privileged inspector for separately attributed stored/provider search and evidence-safe two-product comparison; hidden at and below `680px`                                                                                                       |
| Catalog conflict decision workbench   | `CatalogConflictDecisionWorkbench` | Desktop-first one-row-per-field evidence comparison with one of four explicit outcomes, automatic nutrient basis conversions, one decision for nutrients a provider reports at one multiple, decision progress, and one sticky finish action                         |
| Catalog review product rail           | `CatalogReviewProductRail`         | Persistent product identity, availability, exact API withholding reasons, pending-correction handoff, and one grouped Data Operations diagnostic link                                                                                                                |
| Numeric amount                        | `NumberInput`                      | Shared number semantics and control styling                                                                                                                                                                                                                          |
| Text, credential, or multiline entry  | `TextField`                        | Shared label, helper, focus, disabled, text, search, email, password, and textarea presentation; `dialogInitialFocus` starts a search-first sheet in its field instead of on the title                                                                               |
| Single checkbox                       | `CheckboxField`                    | Full-row checkbox target with shared focus, disabled, and responsive behavior                                                                                                                                                                                        |
| Draggable numeric range               | `RangeInput`                       | Native range semantics with shared track, fill, thumb, focus, disabled, and semantic-tone states                                                                                                                                                                     |
| Accelerating amount control           | `AcceleratingStepButton`           | Tap-by-one and progressive hold for touch, mouse, and keyboard; stops on release or cancel and suppresses the click a browser fires after a hold                                                                                                                     |
| Full product image                    | `ProductImageFrame`                | Contained, non-stretched detailed image using any saved moderator orientation correction                                                                                                                                                                             |
| Image placement                       | `ImagePlacementEditor`             | Shared preview, presets, drag/zoom, and restore flow                                                                                                                                                                                                                 |

When a need does not fit this table, first decide whether an existing component should
gain a reusable variant. Do not copy it and rename the copy.

## Ingredients Page Patterns

### Transient And Hidden Interaction Surfaces

The visual baseline includes every state that appears after an Ingredients interaction,
not only the default page.

| Surface                    | Current Ingredients implementation              | Styling/behavior expectation                                                                                                                                                                       |
| -------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manual entry               | `ManualEntrySheet` → `BottomSheet`              | Full-height-capable bottom sheet, shared handle, no redundant top Back control, state preserved while open                                                                                         |
| Sort/filter                | `IngredientFilterSheet` → `BottomSheet`         | Compact grouped controls and pill selections that apply as they are chosen; a polite status announces the matching count; Close sheet, Escape, the handle or the backdrop closes it                |
| Ingredient actions         | `IngredientActionSheet` → `BottomSheet`         | Reusable action rows; ordinary actions first and privileged group last                                                                                                                             |
| Image placement            | `IngredientImagePlacementSheet` → `BottomSheet` | Shared editor and exact card preview; privileged treatment comes from the owning group                                                                                                             |
| Search                     | `RightSheet` + `IngredientSearchView`           | Full-content view below the desktop breakpoint and a centered modal dialog from it up, with shared shell and close behavior; `AddIngredientMethods` owns the other ways to add                     |
| Nutrition detail           | `RightSheet` + `NutritionDetailView`            | Full-content detail view using the same right-sheet bounds; static food information and list actions come first, every disclosure is grouped at the bottom, and privileged disclosures remain last |
| Rename                     | `TextInputDialog`                               | Focused dialog with label, helper text/error, cancel, and save actions                                                                                                                             |
| Destructive confirmation   | `TwoStepConfirmation` or `ConfirmationDialog`   | Explain the required confirmation and never rely on color alone                                                                                                                                    |
| Barcode scanner            | `BarcodeScannerDialog`                          | High-contrast modal camera surface, trapped/restored focus, Escape close, Enter barcode fallback beside a camera error that focuses the label form's barcode field                                 |
| Category selection         | `FoodCategoryPicker`                            | Searchable bounded panel; never a native select containing the entire catalog                                                                                                                      |
| Search suggestions/results | `SearchDropdown` / search cards                 | Bounded, readable result region with keyboard navigation and explicit loading/empty states                                                                                                         |
| Autofill conflict          | `BarcodeAutofillSuggestion`                     | Clear known-product summary and two direct choices; do not expose provider internals                                                                                                               |
| Successful manual entry    | `NutritionDetailView`                           | Close the entry sheet once, open the stable saved-food route, and do not repeat list actions in a post-save panel                                                                                  |

Major overlay states use readable path routes so reload, Back, and direct navigation are
predictable. Do not replace them with query-only state or an unaddressable local modal.

Overlay rules:

- A sheet/dialog is layered over the existing page and must not change the number,
  pagination, scroll height, or loaded state of cards underneath it.
- Opening an overlay does not trigger a background list refetch.
- Leaving and returning to the browser window does not close the overlay or clear form
  state.
- Backdrop dismissal requires an intentional press that begins and ends on the backdrop;
  Escape is supported where a keyboard exists. Leaving the window disarms backdrop
  dismissal, so the click that returns focus cannot close the sheet. When sheets are
  stacked, Escape closes only the one in front, even when focus has left every sheet.
- Modal focus moves inside, remains trapped, and returns to the opening control. When
  that control is gone, focus returns to the nearest remaining control in the same flow.
  A dialog opened from inside another sheet, such as Rename from an ingredient's
  actions, returns focus to that sheet's opener once the sheet has closed.
  A closing overlay never sends focus behind a modal that is still open; focus stays in,
  or moves to, that modal. `ConfirmationDialog` requires an explicit return target
  because Safari and WebKit focus a clicked button's container rather than the button.
- Bottom sheets use `BottomSheet`; right-side full-content views use `RightSheet`;
  focused modal questions use the dialog primitives. A details panel for one item of a
  list stays beside that list on desktop: `BottomSheet` with `desktopSidePanel` docks it
  at the right edge as a full-height panel from the desktop breakpoint up, without its
  handle, and keeps the ordinary bottom sheet below it. A bottom sheet opened from
  inside that panel docks in the same place and covers it until it closes.
- A bottom sheet has one visible title. Do not repeat that title as a body heading,
  fieldset legend, or action-group heading. Keep the semantic label available to
  assistive technology through a visually hidden label when the enclosed control still
  requires its own accessible name. Nested headings remain visible only when they
  distinguish multiple meaningful groups. A right sheet renders no title chrome, so
  its content owns one visible view heading.
- Do not use a modal when an inline status or ordinary navigation is sufficient.
- Do not put major navigation flows in an anchored popover. If a genuinely lightweight
  anchored popover is needed, use the common `Popover` primitive and keep focus,
  dismissal, viewport collision, and accessible naming consistent.
- A `SelectField` list overlays its own control at the control's width. The list of a
  content-width select takes the width of its longest choice instead, up to `16rem`, so
  a choice never breaks inside a word. Where a scroll area would cut the overlay off,
  or the choices need a full row to read, the owner binds a `listRegion` and renders
  the list in its own layout instead. There the list takes the region's width, moves
  the content after it down, hands scrolling on at its ends and is brought into view
  together with its button. Never measure or reposition a select list.
- Scroll belongs to the overlay content, not to the obscured page.
- Every overlay is bounded by the usable viewport with a `vh` fallback before `dvh`,
  safe-area-aware padding, and internally scrollable content. Compact-height layouts
  reduce overlay chrome and spacing before content becomes unreachable.
- Dialog action rows may stack at narrow widths. Anchored popovers must cap both width
  and height to the viewport and scroll internally instead of rendering off-screen.
- Backdrops use the shared sheet/dialog treatment; do not add shadows or feature-local
  opacity systems.
- Guided recipe help uses the inline presentation in
  [First-Mix Guidance](#first-mix-guidance), keeping the underlying workspace interactive.

### Loading, Empty, And Disabled States

- A loading action keeps its label/geometry stable and uses the component's `busy`
  state.
- Input-specific loading appears inside `InputLoadingFrame`.
- Page/list loading uses `LoadingSpinner` with an accessible label or a surrounding live
  status.
- An empty list uses `IngredientEmptyState`; an empty search explains what was searched
  and offers a useful next action when available.
- Truly empty Fridge and Shopping views name the ways to add and offer one Add your
  first ingredient button that opens the same Add ingredient view; the saved-list search
  and filter stay hidden until the list has something to search. They do not add a
  separate emphasized scanner.
  Filtered-empty views say No matching ingredients and suggest changing the search or
  clearing filters, without claiming the underlying list is empty.
- Disabled controls remain readable and expose the actual disabled state.
- Text, search, number, and textarea inputs carry a helpful placeholder that is never
  submitted. Required and numeric inputs start blank unless a real saved value exists, so
  typing never appends to a fake default.
- Loading must not replace valid existing content with a blank surface unless the
  content is no longer usable.
- A failed optional source lookup shows friendly reusable feedback and preserves any
  valid data already loaded.

### View Composition

- Route files own URL state, loaded data, and high-level composition.
- Use `ViewFrame`, `ViewHeader`, `ViewTop`, and `ViewBody` for the page shell rather than
  reconstructing max widths and scroll boundaries.
- Keep fixed app header and bottom navigation dimensions from the shell tokens.
- Open manual entry and filters through the path-backed sheet flow. An overlay must not
  resize or rerender the list beneath it.

The shared `FavoriteButton` owns Favorite/Remove favorite labels, `aria-pressed`, and
the existing bounded mutation, rollback, and retry behavior. Food cards place its
labeled action inside the meaningful `…` menu; Food check details keep the compact
outlined/filled star, and the Saved recipe Details panel uses the labelled Favorite
action. Favorite actions remain independent
of preview, selection, list movement, sharing, and publication. A bright gold media ring
supplements confirmed food-favorite state; it never replaces an accessible action or
status description and uses `$app-shell-favorite-ring` (`#ffd60a` in both themes),
separate from warning amber. Confirmed Favorites use a 3px ring plus a thin
surface-colored inset separator so product images cannot obscure the state. The ring's
outer 1px takes `$app-shell-favorite-ring-edge`: `#a87700` in the light theme, where it
keeps the ring at 3:1 against every light card surface, and the ring color in the dark
theme. Neutral rings remain 2px without layout shift.

### Ingredient Cards

Saved-ingredient and catalog-search cards share the `IngredientCardLayout` frame,
media and interaction layers. Each component owns its action layout because their
tasks differ; the shared frame's minimum height is not a fixed total card height.

Current card rules:

- A circular image or category symbol overlaps the left edge of an inset panel with
  the shared card radius. The shared frame reserves the media, copy, and action
  columns; its complete rectangular bounds remain the semantic hit area. A transparent
  `3px` border keeps warning and selection changes from shifting content.
- At `420px` and below—or at the compact-height breakpoint—the shared shell reduces
  the circle and spacing, uses the existing compact type, and keeps `2rem` visual card
  controls. At the narrower action-reflow breakpoint, trailing controls move to their
  own row instead of overlapping the name or amount controls.
- Compact card controls may be visually smaller than toolbar controls, but must remain
  distinct, operable, non-overlapping, and at least the WCAG minimum target size.
- No default green border or tinted search-card background.
- Ingredient names use heavy `1rem` interface type normally and the shared compact-card
  size on narrow or short screens, wrapping to at most two lines before an ellipsis in
  both states.
- Category/supporting copy uses muted `0.88rem` medium type and one-line ellipsis.
- A saved ingredient gives its name and category the full identity row above its
  inventory actions. Move uses a quiet `RoundedActionButton` with the visible
  destination, followed by one `…` menu that holds Favorite, Select item, Rename and
  the confirmed Remove.
  At narrow widths the move action and secondary controls use separate rows. Selection
  keeps those row tracks reserved, hides the actions and shows a non-color selection
  cue beside the identity.
- When a card has one dominant action, its native primary target covers the full card
  surface rather than only its title, image, or copy. Visible copy remains
  presentational, and explicit add, move, menu, delete, share, or disclosure controls
  stay in the foreground action layer and retain priority.
- Static cards and form cards with multiple equal controls do not receive a synthetic
  full-card action.
- Card actions reflect their context: inventory cards keep movement and one options menu
  holding two-step removal; Favorite foods keep details and options; selected Mix cards
  keep details, amount controls, and removal through the neutral soft ×. A menu appears
  only when it contains a real account action. Selection-only cards and guests do not
  receive empty menus.
- A custom-food tint indicates a private unmatched item; it is not selection.
- Selection mode uses the reserved card border and an honest selected state. Do not show
  always-present checkboxes outside selection mode.
- Compact food-card conflicts use the shared `3px` rounded semantic frame around the
  inset panel. Its amber or danger gradient is strongest on the right edge and fades
  toward the left, remaining distinct from the supplementary gold Favorite ring.
  They do not add a separate left fill, compact warning icon, or warning text. The
  card's accessible label includes the warning.

The card frame, media inset and shared primary-target interaction layers live in
`IngredientCardMediaLane/_IngredientCardLayout.scss`. Change those shared responsibilities
there; keep task-specific grid tracks and action arrangement with the owning card.

### Recipe Library Cards

`SavedRecipeCard` is a fixed-size summary on the panel surface rather than the
ingredient media frame, and it never expands. Its title can wrap beside the calorie
pill. Below sit the muted `meta-line` counts, the status pills, a decorative row of
category symbols with a `+N` count, and a footer separated by a subtle rule that holds
a quiet `Details` action and a soft `Open recipe` action. Cards stretch to the tallest
card in their grid row, with the footer pinned to the bottom edge.

`SavedRecipeDetailsSheet` is a `BottomSheet` with `desktopSidePanel`, so it docks at
the right edge on desktop and stays a bottom sheet with its handle below the desktop
breakpoint. It holds the saved date, the status pills, the recall notice, the full
ingredient list with category symbols, eyebrow-labelled Ingredients and Goals sections
and a sticky footer: the primary `Open recipe` action at full width above labelled
Favorite, Share and Delete actions with their icons in equal columns. Delete's
confirming step uses the danger role. Goal pills stay neutral unless the goal is met.
Share opens the shared bottom sheet with the text and Story image actions rather than
a feature-local menu; like the recall notice, it docks in the panel's place on
desktop.
[Saved Recipes](ui-functionality/saved-recipes.md#recipe-cards) owns the loading,
confirmation and recipe-state behavior.

### Shared Recipe Story Image

The Story image is an exported asset, not a themed view. It uses the fixed light brand
palette from the social preview and light theme (`#1a1a2e` ink, `#626779` muted text,
`#2d7143` accent text on an `#e8f5ee` accent surface, a white panel over the
`#f8f8fb` to `#eef6f1` gradient) and the display, interface and data font stacks from
the typography tokens, so it reads the same from every theme and keeps WCAG AA contrast
on its panel. Branding stays subtle: the wordmark at the top, with the logo as its "b"
(see [Brand](#brand)), then attribution and the readable link in the footer. Overflow
is always visible as an ellipsis or a `+ N more` row, never silently dropped content. `recipeStoryImageLayout.ts` owns the
geometry and text fitting; change the image there, not in the canvas renderer.

### Ingredient Card Media

`IngredientCardMedia` resolves the selected DB image, saved placement, alt text,
image-failure state, and category fallback. `IngredientCardMediaLane` owns the circular
clip, fallback surface, and border ring, without an image fade. Saved foods, search, Favorite
foods, Recipe options, selected amount cards, and image-placement previews reuse that
presentation while retaining their own behavior.
The shared placement editor offers full-image and fill-card presets, clockwise
90-degree rotation, direct manipulation, range controls, and restore. Rotation is part
of the saved placement and the preview must use the same rotated geometry as the
rendered card.
`Restore default` sets a draft back to the version 2 full image at centered `1×` and
`0°`; nothing persists until the surrounding save or approval completes. Any drag,
pinch, wheel, slider, zoom or rotation makes the placement version 2 custom. Positions
run from `0` (far left or top) through `50` (centered) to `100`, an axis without
measured overflow is disabled, and the range controls stay available for keyboard and
assistive technology. Smart placement for a newly chosen image is a non-blocking,
reversible draft applied only above the reviewed confidence threshold. It never
replaces a manual, moderator-approved or accepted placement, leaves the manual controls
and an explicit retry available, and stores its method, algorithm version and
confidence but never raw OCR text.

New unplaced images use a centered product fallback without stretching. Confident
product-label placement is reusable crop metadata; uncertain detection keeps the
product-centered fallback and manual adjustment available. The circle uses transparent
padding when the photo remains narrower than its viewport at the existing zoom limit.
The same padded geometry serves rendering, previews, manipulation and explicit saving,
so a narrow image does not require adjustment before Save. Padding changes the visual
position of some older underfilled version-2 crops; their crop values and rotation are
preserved. Other authoritative manual, moderator-approved, accepted automatic,
personal and unknown legacy placements retain their established coordinate meaning.

Resolve new fallback versus saved provenance in local display state; do not infer it
from an authoritative saved crop's coordinates. `CardImagePlacementValue` is ephemeral
card/editor state, while `ImagePlacementValue` contains only durable crop fields.
Never put display movement metadata or viewport-specific pixels in food snapshots,
moderation DTOs or request payloads.

The same editor serves personal placement and optional shared suggestions. Keep the
personal save primary, explain that it affects only this account, and keep sharing a
separate action. Ordinary placement controls have no privileged badge. Moderator
publishing and the review/history link stay inside one closed, badged Moderator
controls disclosure after the personal actions. Review queues compare current and
proposed placements with the existing measured card preview and stored attribution.

Current local geometry:

- Circle diameter: `4.75rem`, reduced to `3.75rem` at the shared narrow/short breakpoint.
- The inset panel begins halfway across the circle. The shared frame places copy after
  the complete circle plus the shared gap; card-specific copy adds no second inset.
- The circle clips the image and its fallback without a fading edge. The image stays
  fully opaque inside the circle and cannot expose rectangular corners beyond it.
- Images and fallback symbols preserve aspect ratio and never stretch.
- Fallback symbols are centered inside the same circular media owner.
- Confirmed Favorite state supplies the media ring through the card's `data-favorite`
  state and shared semantic token. Unknown public state adds no ring or per-card request.
- The shared warning frame follows the inset panel without changing image placement.
- The complete placement-preview card is the drag/pinch/wheel surface. Do not limit
  interaction to the circle or let presentational layers create dead zones.

These are intentionally component-local values in
`IngredientCardMediaLane.scss` and `_IngredientCardLayout.scss`. They are not app-wide
tokens. When tuning the circle or clipping, update the shared owner so every food-card
family and placement preview stays consistent. The placement editor reproduces the
saved card's circular identity viewport, independently of trailing action rows.

### Search Results

- Search cards use the shared ingredient-card frame and media treatment, with their own
  add/open action layout rather than the saved ingredient's inventory-action rows.
- Results already in Fridge or Shopping do not show an add button.
- Verification may appear before adding because it informs the user's choice.
- Preference conflicts use the shared rounded warning frame in search results and after
  the item is saved to Fridge or Shopping.
- Ranking, filtering, and pagination happen on the server; the client renders the
  ordered page.

### Manual Entry

- Use `BottomSheet` without a redundant top Back control. The form is one screen with
  no step tabs, Back or Continue.
- Keep the first screen short: name, category, one serving row, the core nutrition
  group, then one collapsed `More from the label` row whose summary names what it
  holds. Nutrition fields sit two to a row, three from the medium breakpoint.
- Dock the save actions in the sheet footer with `sheetFooter`, below the scrolling
  content, so they stay in view without covering a field. They stack on a phone and
  sit side by side from the small breakpoint, with the main action last.
- Do not show required-field errors until the user attempts to save.
- Use database/API reference data for fields, groups, units, categories, and rules.
- Required and optional treatment must use shared badges and field components.
- Use the standard `$app-gap-md` section rhythm and shared control heights.
- Group long optional nutrient sets in `CollapsibleSection`.
- Keep form state intact when the browser loses focus or the user returns from another
  window.
- Start preparing a bounded display preview immediately after a product photo is chosen
  in a dedicated browser worker, without mounting the full-resolution source or
  blocking any form control. Keep the source selection intact and show a clear
  nonblocking status until the complete preview frame is ready. Before catalog
  submission, prepare role-specific upload copies sequentially off the main interface;
  preserve the most detail for nutrition text, bound the combined request below the
  deployment limit, and retain independent server validation. Each photo input moves
  honestly through `Preparing photo`, `Ready`, `Uploading`, `Uploaded`, or
  `Needs attention`; show measured byte progress when the transport provides it and an
  indeterminate progress bar otherwise. Automatic
  image placement is opt-in, starts only after the user selects `Place automatically`,
  and remains cancelable background assistance. While it runs, progress and Stop stay
  visible, and no form, scrolling, evidence upload, navigation, or save control waits
  for recognition. Respect the photo's stored orientation, analyze only a small bounded
  copy, and leave sideways-package correction to the visible Rotate control instead of
  running a second automatic orientation pass that can starve mobile interaction.
- Keep expected OCR progress and engine chatter out of the error console. A genuine
  failure produces one privacy-safe phase and reason code without recognized package
  text, image contents, product identity, credentials, or duplicate worker errors.
- `SelectField`, `FoodCategoryPicker`, `PhotoUploadInput`, `NutritionLabelOcrInput`,
  `BarcodeAutofillSuggestion`, validation lists, toggles, and image placement are part
  of the baseline and must use their shared components rather than raw native styling.
- Package-evidence photo controls present separate `Take photo` and `Choose existing
photo` actions. Only the camera action carries the rear-camera hint; cancelling or
  denying that native camera chooser leaves the library action and current form intact.
- An eligible trusted catalog image satisfies front-image evidence when the product image
  itself is unchanged, including a nutrition-only correction. Show its saved placement
  and offer `Replace product image`; only a selected replacement unlocks the shared
  placement editor. Blocking evidence feedback names only the photo roles that are
  actually missing.
- Nutrition-label recognition starts when the photo is chosen; its photo control says
  so, and there is no crop step. Show real upload progress when available, an
  indeterminate queued/running state afterward, and a visible `Stop reading` action
  without locking the sheet, scrolling, or unrelated controls. Say in one success line
  how many values were filled. Values held back as implausible appear as unticked
  checkboxes with their reason and need `Use checked values` before changing the form.

### Nutrition Details

- The Weight/Servings switch uses the shared segmented control's compact variant:
  label-sized width, right alignment, nonanimated selection, and at least 44px touch
  targets. Let the amount heading wrap when enlarged text needs more room; never
  stretch the switch or override the shared control's internal styling.
- Nutrition Facts may use the high-contrast data treatment and data font; it is an
  intentional domain-specific exception to the soft card palette.
- Product name is not truncated in the detailed view.
- Place source, verification, ingredients, allergens, and preference conflicts where
  users can understand them without crowding the nutrient table.
- Treat the detail view as the complete user-facing food record: show every available
  useful product, serving, disclosure, and neutral source field; hide absent fields
  cleanly rather than adding empty rows or placeholders.
- Keep the default reading path focused on the product image, current official safety
  notice, current personalized warning, Nutrition Facts, ingredients, and explicit
  package disclosures. Group record history, information coverage, supporting data
  quality, product/source metadata, and user-reporting tools under one closed
  `Food passport` disclosure.
- Keep the closed Food passport compact: title, chevron, and one bounded status badge.
  Its open state uses a short summary and readable label/value rows before any nested
  technical disclosures. Do not put current recalls, personalized warnings, Ingredients,
  `Contains`, or `May contain` inside it.
- Present absent passport data as `Not provided` and explain once that this does not mean
  zero, none, allergen-free, or safe. Do not fill missing history with product update
  timestamps, provider fetch dates, inferred verification, or the current time.
- Group product, serving, and source metadata inside the shared `Product details`
  collapse within that supporting area and keep it closed by default.
- Show the shared `Data quality` collapse only when bounded source-record metadata has
  a useful caveat. Keep it closed by default, describe source-reported completeness or
  review notes in friendly language, and never expose raw provider quality tags or
  scores. This disclosure is separate from blendCalc field verification.
- Keep field sources, attribution, and licence details in `Product details`; do not
  duplicate that legal/source context inside `Data quality`.
- Show one server-computed compatibility status when available. Keep it visually
  separate from `Contains` and `May contain`, use the shared status-message treatment,
  and distinguish conflict, checked, incomplete, and not-checked states without
  presenting any state as a safety guarantee.
- When specific personalized warnings are available, show those concise reasons and do
  not repeat a generic conflict status directly below them. Keep evidence, policy
  context, and per-warning report controls in one closed `Review these warnings`
  disclosure inside the warning surface.
- A current exact or moderator-confirmed official recall uses the shared danger surface
  before personalized warnings. Keep one concise summary in the primary reading path;
  its explicit details action opens an app-standard information modal with
  classification, reason, package-check wording, source attribution, and the official
  link for each individual notice. Do not expose probable matches, raw source
  payloads, internal matching evidence, or language that claims an unmatched product is
  safe. Official-notice presentation never replaces medical advice or checking the
  current package.
- Compact cards use the danger-red warning frame for a current exact or confirmed
  official recall or similarly major safety alert. Ordinary dietary and preference
  conflicts use the amber frame.
- Ingredients, `Contains`, `May contain`, `Label claims`, source-backed dietary labels, and reviewed
  dietary considerations remain plain text against the app background unless
  interaction or status requires a surface. Do not expose internal match expressions,
  policy identifiers, or provider analysis jargon.
- Image-placement editing uses one primary Save action, an optional suggestion checkbox,
  and a quiet reset action. Moderator controls stay in the focused moderation workspace;
  the personal editor offers moderators only a small Review image link.
- Full product imagery and attribution may appear in detail; compact thumbnails may omit
  attribution only when the detailed view exposes it.

## First-Mix Guidance

The first-recipe guide is a compact inline region above a signed-in account's working
recipe. Its four-step checklist communicates Add foods, Adjust amounts, Review nutrition
and Save. Use the shared typography, buttons, status messages and loading indicator. The
current step and its primary action stay visible. At narrow widths or short heights, a
working Instructions disclosure reveals the checklist, longer explanation and replay
action; keep Skip or Close compact and available. Information actions need actual
relevant content and a working callback; omit an empty action. Ordinary Help is
contextual, while explicit Replay restarts the first-recipe lesson. Decorative status
icons remain noninteractive. The checklist wraps safely rather than
crowding the instruction or creating horizontal scrolling.

Guests never see this guide. The guest calculator shows its own three-step strip and
the "How the calculator works" sheet, described in
[the Mix contract](ui-functionality/mix.md#guest-calculator).

The header keeps its established height with either a profile control or the guest
links, help and sign-in actions. Navigation and information controls retain visible
focus and useful touch targets. At short heights the guide has a bounded internal
scroller, and the recipe stays reachable through the shared main scroll surface. Loading
and failure messages use the existing feedback components and their semantic tones.

[The app-shell behavior contract](ui-functionality/app-shell-and-authentication.md#guided-tutorial)
owns progress, identity, cancellation, recovery and completion.

## Feedback And User-Facing Messages

Use `StatusMessage` for visible status, validation, warning, and error content. Its text
keeps sentence case and normal letter spacing, even inside an uppercase form-label
container.

- **Info:** neutral guidance or non-blocking context.
- **Success:** completed action or confirmed state.
- **Warning:** a caution that does not represent invalid required input.
- **Danger:** missing required information, failed action, or blocking validation.

Business rules and evidence may come from the database, and server responses should use
stable safe codes. The client message catalog owns friendly wording. Never render raw
provider, database, stack, or network messages. Keep HTTP status numbers and internal
issue codes out of user-facing error labels; preserve them in responses and diagnostics.

Optional broad-audience humor uses the shared `SecondaryDelightMessage` component and
the database-backed delight catalog. Render no more than one line, keep it visually
quieter than the owning outcome, and omit it when no reviewed trigger matches. Food and
workout jokes plus a small number of widely recognizable gamer references are
appropriate. Deep developer references and jokes inside allergen, medical,
authentication, validation, warning, or failure instructions are not.

Playful messages are a separate database-backed tone that defaults on and remains
user-disableable. Keep them PG-13 and limited to approved successful food-add,
goal-match, and recipe-save moments. They never appear around allergens, recalls, alcohol safety,
medical guidance, authentication, validation, errors, body weight, or minors. Do not
infer playful triggers from unreviewed food names, density, texture, or other guessed
properties. Every food-added line is a food pun, so the setting turns all of them off
whatever their catalog tone.

Compact ingredient conflicts do not use `StatusMessage`; they use `CardWarningFrame` and
an accessible action label. The full warning appears in the detailed view.
Detailed ingredient preference conflicts use the shared `StatusMessage` top-end icon
layout so the warning icon sits in the top-right while the title and reasons remain
left-aligned. Keep the immediate reasons concise; exact evidence and correction controls
belong in the closed `Review these warnings` disclosure rather than repeating a full
reporting interface for every warning in the default view.

## Transactional Email

- Use one centered, bounded white message card on the light page surface. Preserve the
  current primary text, muted text, informational eyebrow, green action, border, and
  spacing hierarchy without importing application stylesheets or remote assets.
- Keep the `blendCalc` wordmark, one short purpose label, one clear heading, concise
  body copy, and one primary action. Security-only notifications omit an artificial
  action and use the destructive brown-red accent for the purpose label.
- Use table-based structure and inline styles for broad email-client resilience. Every
  action email includes its visible URL or one-time code as a fallback, and every send
  includes a useful plain-text body.
- Do not use remote fonts, remote images, tracking pixels, scripts, decorative motion,
  box shadows, marketing copy, or disclosures. Unsupported rounded corners and other
  enhancements must degrade to a readable rectangular message.
- Treat the source-controlled Auth templates and application email renderer as one
  visual family. Apply shared blendCalc brand changes consistently to both email
  owners, preserving their email-client compatibility and security requirements.

## Badges And Privileged Actions

- Use badges only when the state helps the current decision.
- Focused privileged tools use one crown and one circular information action in the view
  header. Do not repeat the crown on each review card or leave full workflow instructions
  permanently expanded in the action body.
- The privileged-tools launcher is a standard Profile link to a full landing page. Keep
  cross-workspace diagnostics and catalog/API reach on that landing page; focused right
  sheets contain the work itself, not a repeated health dashboard.
- Moderator review cards read from identity and status to key facts, supporting evidence,
  and finally the decision. Long evidence and technical details use shared closed
  disclosures; the decision itself stays easy to find after those disclosures.
- Compact ingredient cards do not show provider-origin badges.
- Saved Fridge and Shopping List cards do not show verification badges, including
  pending catalog review. Review status belongs in Food passport, not beside the food
  name or in the Nutrition Facts heading; current food-warning edges stay unchanged.
- Search may show verification because it affects whether a user adds a result.
- Nutrition detail may show accepted verification and neutral source attribution.
  Food passport explains whether a new catalog submission or an update awaits review.
- `Custom` means a private unmatched item the user deliberately kept; it does not mean
  every manual entry or every external-source record.
- Use one crown at the header of the nearest privileged action group. Do not add a
  crown to every control inside it.
- Pending privileged work uses `ActionRequiredCountBadge` in the action's top-right
  corner. Keep the written action label and disabled state so urgency never depends on
  the red color alone; do not render a zero badge.

## Motion And Interaction

- Import shared durations, easing curves, reduced-motion helpers, and reusable motion
  behaviors from `src/lib/utils/animation`. Equivalent state, press, feedback,
  disclosure, and layout motion must not use independently typed timing literals.
- Keep a genuinely unique sequence with the reusable component that owns it. Scanner
  sweeps, loading rotation, liquid segmented-control movement, chart geometry, and
  other single-purpose keyframes do not become one generic animation merely because
  they move. Name their local timing values so the sequence remains internally
  consistent.
- Motion should explain change: sheet entry, list movement, selection, or loading.
- Every disclosure animates both opening and closing through the shared
  `animatedDetails` behavior. Keep disclosure children mounted so closing a section
  never discards unsaved form or image-placement state.
- Animate the complete disclosure boundary rather than an arbitrary content child.
  Child margins and padding vary between disclosures; the shared boundary animation
  prevents delayed gaps, clipped content, and end-of-motion snapping.
- Rapidly reversing a disclosure must continue from its currently visible height.
  Do not add component-specific collapse transitions or opacity delays on top of the
  shared behavior.
- Disclosure expansion and collapse must not re-anchor the owning scroll surface or
  move users away from the summary they activated. Shared disclosure, route and admin
  sheet scroll containers disable browser scroll anchoring where animated height
  changes occur, so scrolling a control into view never moves the view away from it.
- Pair functional entrances with coherent exits. Status feedback may use a brief
  opacity/vertical transition, sheets use the shared directional transition, and
  removed list items must be followed by local reflow rather than a flashing reload.
- State changes such as chevrons, toggles, and scanner expansion transition in both
  directions. Keep both visual states mounted when removing one would make the reverse
  transition impossible.
- Shared collapse chevrons point right when closed and rotate downward when open. The
  rotation transitions in both directions and becomes immediate under the global
  reduced-motion preference.
- Keep transitions short and calm. Avoid decorative looping motion in task flows.
- Honor `prefers-reduced-motion`; CSS is covered globally and every Svelte or Web
  Animations API duration must use the shared motion helper or an equivalent explicit
  reduced-motion branch.
- Loading spinners, scanner sweeps, timers, and other process indicators may loop only
  while the process is active. They do not need a delayed outro that would make the UI
  feel slower.
- Use pointer events for touch/mouse parity and keyboard equivalents for every action.
- During pointer or touch reordering, keep the active surface continuously attached to
  the pointer. Move its reserved insertion slot only after crossing a neighboring
  surface's center, and animate displaced siblings rather than snapping the active
  surface into every candidate slot.
- Long press may enter ingredient selection mode, but the held card must also become
  selected and the interaction must not block normal navigation.
- Multi-item movement uses a short top-to-bottom stagger. Each selected card makes a
  subtle opposite-direction wind-up before exiting toward the destination, while the
  underlying bulk move remains one coordinated update.
- Moving ingredient cards render above the list's clipping boundary; do not expose the
  full list overflow or crop the card as it exits.
- Do not refetch or reset a view when the browser regains focus.

## Visual Regression Review

- Use the tracked Playwright snapshots described in
  [Browser Testing](browser-testing.md) for stable, approved view composition.
- Keep baselines narrow and intentional. Mask changing provider imagery when image pixels
  are not the visual contract, and never update a snapshot without reviewing its diff.
- Rendered browser checks complement this guide; they do not authorize changing approved
  tokens, spacing, typography, or component contracts merely to make a snapshot pass.

## SCSS And File Ownership

The canonical structure is:

```text
components/<domain>/<Component>/
├── <Component>.svelte
├── <Component>.scss
└── types.ts
```

Only create the SCSS or type file when the component needs it.

- `_variables.scss` owns values shared by independent components.
- [`src/styles/_patterns.scss`](../../src/styles/_patterns.scss) owns looks shared by
  independent components, as named mixins: `help-text`, `section-heading`, `text-link`,
  `eyebrow`, `truncate`, `empty-note`, `fact-value`, `step-mark`, `visually-hidden`,
  `quantity-input`, `split-row`, `wrap-row`, `meta-line`, `stack`, `plain-list` and
  `soft-card`. A sheet states what an element is with `@include patterns.<name>` and
  adds only what is particular to it.
- Quiet supporting text has one look, `help-text`: muted, `$app-font-size-sm`, medium
  weight, `$app-line-height-ui`. Small uppercase labels have one look, `eyebrow`: muted,
  `$app-font-size-xs`, bold, `$app-letter-spacing-label`. Do not write either out by
  hand or vary its weight, size, line height or letter spacing per component.
- Every style decision has one owner. Do not write out a look that a pattern already
  names, and do not copy a block of declarations into a second sheet: when a second
  component needs the same look, name it in `_patterns.scss` and include it from both.
  Changing a look then means editing one place.
- A sheet reads top to bottom: its `@use` lines, its own variables, the component root,
  then its parts in the order they appear in the markup, with size and input-mode
  overrides last. A selector is written once per sheet, never split across two blocks,
  and a class name is styled by one sheet only. Where two blocks set the same property
  on the same element, their order decides the result: keep that order even when it
  departs from markup order.
- A component's paired SCSS owns its unique colors, dimensions, masks, radii, motion
  sequence, and layout calculations. Shared motion timing and easing come from the
  animation catalog rather than local literals.
- A repeated value inside one component may be a clearly named local SCSS variable.
- Promote a local value only when multiple independent components should change
  together.
- Global tokens use stable semantic names and direct values; do not build alias chains
  or keep implementation-era names such as `figma` or `rebuild`.
- Use BEM-style selectors: `.component`, `.component__part`,
  `.component--state`.
- Load the paired stylesheet from the component's scoped `<style lang="scss">` block.
- Do not create feature-global stylesheets or empty folders/files.
- Use `:global(...)` only when the owning wrapper must style rendered child/native
  content that Svelte scoping cannot reach. Keep the selector narrow and document the
  component boundary through naming.
- Runtime-measured placement may use component-owned CSS custom properties. Static
  styling remains in SCSS.

## Applying The System To Any UI Change

This is the UI-specific application of the
[Canonical Change Lifecycle](dev-rules/dev-rules.md#canonical-change-lifecycle). Before
editing a view or component:

1. Map the complete affected state matrix, then list its surfaces, actions, statuses,
   forms, lists, overlays, and detailed data.
2. Classify the existing owners as keep, simplify, merge, replace, or delete before
   adding another wrapper or component.
3. Map each repeated need to the component-selection table.
4. Start with the Ingredients shell palette, typography, and `$app-gap-md` rhythm.
5. Reuse existing card, sheet, status, badge, loading, and control primitives.
6. Keep unique layout details in the owning component's paired SCSS and remove replaced
   styles in the same change.
7. Check narrow mobile width, 200% text zoom, keyboard focus, reduced motion, and
   touch targets at the complete app-wide viewport matrix.
8. Compare visual differences with the Ingredients baseline. Keep a difference only
   when the view's purpose requires it.
9. If the difference is likely to repeat, create or extend a reusable component and
   update this guide.
10. If the difference establishes a new mandatory practice, propose or update a
    development rule.

Do not copy unfinished Mix or Saved Recipes markup/styles into a new view simply because
they already exist.

## Review Checklist

- [ ] Ingredients is the visual baseline used for the change.
- [ ] The closest equivalent Ingredients pattern was compared before and after the
      change.
- [ ] Existing primitives were checked before creating UI.
- [ ] Resting, loading, empty, disabled, error, overlay, dialog, and confirmation states
      were reviewed—not only the default screenshot.
- [ ] Every affected consumer of a changed shared primitive was regression checked.
- [ ] Colors and type use semantic global tokens.
- [ ] Light, dark, and device-following themes preserve hierarchy, contrast, focus,
      statuses, overlays, and media legibility.
- [ ] Repeated spacing uses `$app-gap-*`; unique geometry remains local.
- [ ] No box shadow or unexplained one-off global token was added.
- [ ] Focus, keyboard, touch, reduced motion, and 200% text zoom remain usable.
- [ ] Warnings, errors, loading, badges, and privileged actions use shared components.
- [ ] Cards, media, and placement previews still share exact geometry where required.
- [ ] New component styles live beside the component.
- [ ] Any intentional visual exception is documented.
- [ ] This guide was updated if the approved Ingredients baseline changed.

## Documentation Ownership

- **This guide:** Ingredients-derived visual language, token usage, component selection,
  and approved reusable presentation.
- **Development rules:** Mandatory engineering, accessibility, reuse, security, and data
  requirements.
- **UI functionality brief:** Product behavior that must survive a visual redesign.
- **Project structure:** File and domain ownership.
- **QA files:** Concrete verification steps, not permanent style policy.

Do not duplicate the full style system in another document. Link here and keep
feature-specific behavior in the feature's own documentation.
