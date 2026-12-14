# App Shell, Authentication, And Tutorial

This contract covers the application shell, account entry, shared navigation, daily
welcome, and guided tutorial. Auth configuration and security details remain in
[Authentication](../authentication.md).

## Quick Navigation

| Need                | Section                                                                                                                            |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Public entry        | [Landing page](#signed-out-landing-page), [calculator](#guest-recipe-calculator), and [guides and About](#public-guides-and-about) |
| Account access      | [Sign-in](#sign-in) and [privileged verification](#privileged-identity-verification)                                               |
| App navigation      | [Authenticated shell](#authenticated-shell)                                                                                        |
| Privacy controls    | [Privacy and advertising choices](#privacy-and-advertising-choices)                                                                |
| Ad presentation     | [Advertising foundation](#advertising-design-foundation)                                                                           |
| Publisher ownership | [AdSense verification](#adsense-site-verification)                                                                                 |
| Onboarding          | [Daily welcome](#daily-welcome) and [guided tutorial](#guided-tutorial)                                                            |

## Signed-Out Landing Page

- The public root explains, in plain language, adding ingredients, trying changes and
  saving recipes, and keeps information limits, privacy, optional email preferences and
  owner-configured donations quiet. Keep account creation optional for using the public
  recipe calculator. Authenticated root visits restore the last meaningful primary
  workspace when its account-scoped route hint is valid; otherwise they open Mix. An
  explicit safe return destination keeps priority.
- Use the established cream/navy/green palette, existing food illustrations, a sample
  Mix preview, and clear calculator and account-entry links. The public marketing canvas has
  a local 68rem maximum width; at the existing compact breakpoint its columns stack.
  This does not change the authenticated app's content cap or authentication shell.
- Keep the landing calm and concise, in this order: a recipe-focused hero with an
  original vector breakfast-bowl illustration and calculated sample Mix totals; three
  short steps (add ingredients, try a change, save the good ones); the guide titles with
  a link to all guides; one quiet information-limits and privacy note; and who makes
  blendCalc. Avoid app-only nouns a first-time visitor cannot place. The landing has its
  own shell variant, with stronger supporting ink derived from the existing
  primary/surface colors for contrast on cream; other public pages keep the default
  illustrated background.
- “Who makes blendCalc” names ModernCraft LLC, Oregon, and mentions Rehearsal and
  Rehearsal for VS Code naturally in one sentence, linking their official project
  documentation. It carries the approved optional Buy Me a Coffee support link, which is
  not a subscription, required payment or purchase of ad-free access, and a quiet
  Instagram link that displays the Instagram mark and `@blendcalc`, linking directly to
  `https://www.instagram.com/blendcalc/` without an embed or tracker. Keep BlendCalc's
  recipe calculator and account entry as the page's primary actions.

## Guest Recipe Calculator

- `/mix` is the working recipe calculator for guests and account users. Reuse the same
  picker, amounts, nutrition, serving controls and save review. Guest admission is an
  explicit set of calculator routes, not a blanket permission for every `/mix/*` path.
  Public availability does not make private workspace routes indexable.
- Guests can search permitted catalog foods, enter label facts and experiment without
  creating a cloud recipe, personal food collection, profile or hidden account. Public
  reads hydrate only the allowed food/reference projection; Fridge, Shopping, Saved,
  account preferences and privileged features remain authenticated.
- One successful barcode product lookup is available per guest browser. Camera
  cancellation, denied permission, an unknown product or a failed lookup does not use
  the trial. The server serializes claims across requests and tabs. After success,
  ongoing scanning requires sign-in; search and temporary label entry remain available.
  Clearing browser data can reset this browser-based trial; do not imply person-level
  enforcement or introduce fingerprinting.
- Add to Mix changes the recipe independently of inventory. Signed-in users can choose
  explicit Fridge or Shopping actions; guests do not see personal-list controls.
- A bounded, versioned browser-local draft provides temporary recovery for up to 24 hours
  after its last write. It retains the recipe foods, amounts, name and calculator
  display state, with honest disclosure and Clear Mix. Invalid, oversized or expired
  records are discarded. Clearing browser data removes recovery; tab closure alone
  must not be described as guaranteed deletion.
- Guest Save explains the account benefit and offers registration/sign-in. Preserve the
  current Mix and entered name, return to its review after authentication and require
  the explicit recipe Save. Existing account work remains separate from the temporary
  imported recipe. Cancellation or failure must not discard the pending work.
- Guest-entered food values remain visibly unverified. Submit product for review is a
  separate explicit sharing choice: product facts/evidence may be retained through the
  ordinary validation, licensing, qualification and moderation pipeline even though
  the guest recipe is not saved. A submission or successful barcode match does not
  imply an accepted public record or a food-safety guarantee.
- Guest chrome exposes Calculator, Help and Sign in once, in the calculator navigation;
  the guest header shows only the brand link home. Account users retain their ordinary
  Ingredients, Mix, Saved and Profile navigation. Identity changes remount route-owned
  state after selecting the new browser storage scope, preventing old private foods or
  loaded-recipe context from appearing under a guest or another account.

## Public Guides And About

- Public information pages share one public shell. Its header links the brand home,
  Calculator, Guides, About and, for signed-out visitors, Sign in, and marks the current
  section. Its footer links About, Guides, Contact (`/about#contact`), Privacy &
  advertising and Terms of service, with the ModernCraft LLC, Oregon credit. Its page
  background stays still; the moving fruit background belongs to the sign-in surface.
- `/guides` lists five short guides in reading order: reading a Nutrition Facts label,
  per serving versus per 100 g, raw versus cooked weight, homemade recipe nutrition and
  batch cooking for meal prep. Each guide stays brief, shows the arithmetic of a worked
  example, ends with the recipe calculator and lists the other guides. `/about` explains
  who makes blendCalc, where its numbers come from and their limits, how the service is
  paid for, and how to get in touch. About, the privacy notice, the terms and the guide
  corrections line all show `contact@moderncraft.build`.
- The landing page, `/guides`, the five guides and `/about` are the indexable routes in
  the canonical sitemap. The retired `/demo` address answers with a permanent `308`
  redirect to the homemade recipe guide. Nested or similarly prefixed paths of these
  addresses do not inherit public admission.
- `/guides/homemade-recipe-nutrition` is the canonical guide for calculating the
  nutrition of a homemade recipe. It explains the method (weigh, choose a matching record, scale, add, divide), a
  worked breakfast-bowl example with its arithmetic shown, what changes when an amount or
  ingredient changes, missing-value semantics (reported zero versus missing, known
  subtotals, unsupported conversions), limitations and corrections. Its primary action
  opens `/mix` and states that experimenting needs no account, one successful barcode
  lookup is available before signing in, and saving a recipe requires an account.
- The worked example quotes USDA FoodData Central SR Legacy reference values with their
  FDC IDs, dataset release, retrieval date and CC0 attribution.
  `utils/guides/homemadeRecipeExample.ts` owns those values and the arithmetic, which
  render in server HTML on the guide and in the landing sample. They are quoted reference
  values, never catalog records, label evidence or a second interactive calculator; the
  guide performs no catalog/provider/account request, persistence or advertising.
- The raw-versus-cooked guide quotes the same dataset's rice and chicken breast records
  with the same citation details. The label, per-100 g and batch figures are labelled
  illustrative. `utils/guides/guideExamples.ts` owns those figures and their arithmetic;
  like the homemade guide, the shorter guides make no catalog, provider or account request.
- Each page carries its own browser title and meta description through `pageMetadata`;
  canonical, robots and social metadata follow the shared indexable-page rules.
- Signed-in visitors see the same public explanation without private profile or food
  hydration; the public header omits Sign in for them.
- A shared recipe page, `/r/{code}`, is a public reading page in the same shell for every
  visitor and stays readable during a required password upgrade. Only that
  single-segment address is admitted; `/r` and deeper paths stay protected. It is never
  indexed or listed in the sitemap, and its missing-link page appears in the public
  shell for every visitor. [Saved Recipes](saved-recipes.md#recipe-links) owns its
  content and availability.
- Signed-out visitors outside the calculator see a missing or failed page inside the
  public shell, with the plain-language issue text and links home, to the calculator and
  to the guides. The HTTP status is preserved. Account users and the guest calculator
  keep the app error view inside the app chrome.
- Calculation examples never imply laboratory accuracy, suitability, safety or medical
  personalization. Missing values stay incomplete and are never shown as zero; explicit
  zeros remain distinct. No volume-to-mass or cooked weight conversion is assumed without
  documented evidence.

## Sign-In

- Support Google OAuth and email/password sign-in and registration.
- Use Google's standard full-color `G` inside the Google action boundary; do not
  substitute an app-colored letter or a monochrome approximation.
- Ask Google to show its account chooser for every OAuth attempt so the user controls
  which Google profile is connected.
- Return authentication to the origin that started it: localhost, production, or the
  exact preview deployment.
- Use `/auth/callback` for the callback route.
- Password-recovery emails must return to the exact allow-listed `/auth/callback` URL;
  keep the subsequent `/auth/update-password` destination in the protected auth-flow
  context rather than adding it to the provider redirect URL.
- Every password and password-confirmation field provides an adjacent eye control that
  toggles only that field between concealed and visible text without clearing its value.
  The control must expose its current `Show` or `Hide` action to assistive technology.
- Account-creation and password-update confirmations validate against their paired
  password immediately. A mismatch is visibly and accessibly identified, and the
  submit action remains unavailable until the values match and the password policy is
  satisfied; the server repeats the same validation.
- Show password requirements during registration and route legacy weak-password
  accounts through the required update flow.
- Disable duplicate submissions while a request is pending.
- Translate failures into clear, nontechnical guidance.
- Present password recovery as a compact link directly beneath the password field,
  separate from the primary sign-in and account-creation actions.
- Use the established guest shell, shared fields, buttons, status messages, spacing
  tokens, and responsive tiers. Keep the provider action, divider, credentials,
  challenge, primary actions, and privacy note in an even readable sequence without
  empty reserved challenge space.
- Keep account existence private, but do not report that a recovery email is on the way
  when CAPTCHA, rate limiting, SMTP, or another provider boundary rejected the request.
- Render the explicit Cloudflare Turnstile challenge before the email actions whenever
  its public site key is configured. Do not hide the required control until after a
  failed submission or add redundant prose explaining that automated sign-ins are
  blocked. Submit its one-time token with supported Supabase email Auth calls.
- Keep account-owned routes unavailable to signed-out visitors; admit only the
  explicitly supported guest calculator surfaces and public information routes.
- Only the isolated TEST app on `5174` defaults to a server-owned easy-auth account
  picker for the maintained QA personas, with an explicit toggle back to ordinary
  sign-in. Never serialize the QA password or expose this shortcut in ordinary
  development, Rehearsal or any hosted environment. Rehearsal on `5175` opens the
  ordinary Google and email/password controls directly, without a quick-login toggle.
- Rehearsal's real sign-in flow must be real, not decorative: Google uses its normal
  account chooser and returns through the isolated local Auth callback. The authenticated
  identity and all subsequent writes remain in the disposable Rehearsal database. Do
  not perform copied-account association in the application callback. That operation
  belongs to the installed Rehearsal package and requires its reviewed identity plan
  and confirmed claim. Only the fixed source owner may receive the copied data;
  nonmatching accounts remain fresh local users. See
  [Authentication](../authentication.md#local-qa-and-rehearsal-sign-in) for the policy
  and post-association session refresh requirements.

## Privileged Identity Verification

- Require moderator, administrator, and developer sessions to reach AAL2 before any
  protected page, server action, JSON endpoint, review count, or database permission is
  available.
- Quick QA login on isolated TEST port 5174 performs genuine server-side TOTP
  verification for the maintained privileged personas without a manual prompt.
  The real sign-in mode, Rehearsal, and production keep their manual MFA flow.
- Send an elevated user without a verified TOTP factor to authenticator enrollment;
  send an enrolled AAL1 user to the six-digit challenge.
- Accept the current six-digit authenticator code as plain digits or with the display
  spacing used by authenticator apps. Normalize harmless separators before server
  verification instead of relying on browser pattern validation.
- Keep the active setup QR code and setup key visible after an incorrect or expired
  code so the user can enter a fresh code without restarting enrollment.
- Return the user to the originally requested internal route after successful
  verification. Never accept an external return URL.
- Keep setup QR codes, setup secrets, and verification responses private and
  non-cacheable. Do not log them.
- Explain lost-factor recovery honestly: a password reset does not remove MFA, and an
  administrator must verify identity before removing an inaccessible factor.

## Authenticated Shell

- Show the blendCalc identity, profile access, tutorial access, role-appropriate
  moderation access, and primary navigation for Ingredients, Mix, and Saved.
- Use a current, accessible link preview that represents ingredient exploration,
  nutrition comparison, and saved recipes without reviving retired smoothie or drink
  terminology.
- Do not show the full account email in ordinary app chrome. Prefer a display name or
  generated username.
- The profile link's accessible name starts with the visible initials so people who say
  what they see can activate it, as in `QB, open profile for …`; when an avatar image
  replaces the initials the name is `Open profile for …`.
- A moderator, admin or developer account shows one decorative crown on the profile
  link. Its hover text names that role (`Moderator account`, `Admin account` or
  `Developer account`), and it stays hidden from assistive technology. Ordinary
  accounts show no crown.
- Keep the active navigation state obvious and the header readable at compact widths.
  When enlarged text leaves no room beside the full wordmark, Help and the profile link
  wrap to a second header row instead of covering it, and sheets start below the
  header's measured height.
- Keep app release and API version metadata out of normal navigation and product views.

## Advertising Design Foundation

`AppAdvertising` owns one clearly labeled, in-flow placement through `AdPlacement`.
It lives inside the existing Ingredients list, Mix page or Saved collection scroll
surface. It never covers navigation, blocks access, captures focus, plays media or
requires a countdown. The larger usage-based placement is immediately dismissible.
Profile/settings, authentication, privileged routes, empty results, tutorials, editors,
scanners, nutrition/warning overlays, pending writes and error states have no placement.
The caller supplies the actual shallow route and content/interaction state.

The first larger placement requires ten completed list/recipe actions and a five-minute
grace period; later attempts require thirty minutes and ten more actions. These are
conservative attempt caps, not impression counts. No clock timer refreshes creatives.
A real Google placement is requested once for its mounted visit; an unsafe transition
removes it without automatic re-request. Unknown/ad-free eligibility, browser refusal,
missing certified consent or a hidden document suppress delivery. The server checks
current account access before the SDK and before requesting a creative.

TEST uses explicitly labeled previews without contacting advertisers; staging, local
production-connected development and Rehearsal keep Google delivery disabled. Google
uses a responsive manual display unit; Auto ads and custom vignette triggers are not
part of this implementation. Site approval, privacy review, separate production
activation and live CSP/provider proof remain independent of local engineering checks.
The [data architecture](../data-architecture.md#advertising-boundary) owns consent,
provider and access boundaries; [environment configuration](../environment.md) owns
activation settings.

## Privacy And Advertising Choices

- `/privacy` and `/terms` are readable without signing in and use the public page shell, shared tokens and
  descriptive page metadata. Its root-layout response omits profile and reference data while preserving the
  verified account ID for existing draft-storage scoping;
  a required password upgrade does not prevent reading this information. Protected app
  routes retain their existing admission checks.
- The public shell footer, the sign-in surface and Profile session settings link to both
  pages through `PublicPolicyLinks`. `LegalNoticeShell` owns their shared readable
  content layout.
- The consumer terms identify ModernCraft LLC, Oregon, and describe current service,
  accounts, information limits, submissions, acceptable use, support and the absence of
  a paid offer. Operator signoff is the consumer publication gate; it does not assert
  independent legal review. API review remains separate.
- The notice describes current account, food, upload, service-provider, storage and
  analytics behavior. Google ads remain disabled; future-use disclosures do not assert
  that an ad network or certified consent platform has been activated. The advertising
  section links Google's ad personalization controls and the `www.aboutads.info`
  opt-out for third-party vendors' personalized-advertising cookies.
- The browser-wide advertising opt-out remains separate from accounts,
  and honors a supported Global Privacy Control signal. Unavailable or malformed
  preference storage fails closed. No stored preference leaves initial consent to the
  certified CMP; consent itself still starts ungranted. Changes in another tab update the displayed choice.
- Turning the block off only permits a future consent request. It cannot grant consent,
  bypass an authoritative ad-free membership or authorize a provider request. Any
  network owner must resolve this current block as well as provider consent and paid
  eligibility before every new ad request and stop requests when refusal changes.
- Google's certified Privacy & messaging CMP is the intended consent owner; this local
  refusal control is not a replacement. Production activation, provider approval and policy review remain separate from local implementation.
- When the certified provider is already available, privacy offers Google's supported
  consent-review control and explains the Google-managed Do Not Sell or Share link
  on applicable pages. The app preserves AdSense's default US link rather than hiding
  it or offering an Ad Manager-only custom dialog. App consent review pauses ads;
  framework changes require a fresh app document before ads can resume. Browser
  refusal always remains independently available.

## AdSense Site Verification

`static/ads.txt` declares Google as the direct authorized seller for the same public
publisher account. It is a plain-text discovery file and does not enable ad delivery.

`src/app.html` declares the public AdSense publisher identifier through the
`google-adsense-account` meta tag for site-ownership verification. This metadata does
not load advertising scripts, request ads or establish site approval. Provider loading
requires a separate privacy, consent and account-eligibility integration.

## Daily Welcome

- Show the welcome once per account per day.
- Use the display name or generated username.
- Allow dismissal and auto-dismiss after the established short delay.
- Do not recreate it on every route load.

## Guided Tutorial

- First-time calculator users receive a short, hands-on guide immediately above the
  real Mix workspace. Keep the existing account completion version; completed account
  users are not automatically prompted again. Guests may dismiss guidance for their
  temporary browser session, and Help always makes it available again.
- The introductory recipe is an editable, fully vegan chopped salad with protein foods and
  its dressing ingredients. Its template owns search terms and gram quantities only.
  Resolve actual canonical generic food records before loading an example, preferring usable common nutrient data among suitable matches; never
  invent nutrient facts or substitute an unrelated branded result. If suitable records
  are unavailable, keep the Mix unchanged and offer retry or ordinary food selection.
- Name the initial two-food example Salad base. Start with that base, then guide adding foods such as chickpeas or tofu,
  setting amounts, reviewing the combined nutrition and saving the recipe. Load
  complete example provides a faster exploration path. Existing or edited work is not
  replaced automatically; an untouched guide-owned base may expand atomically into
  the complete recipe, while other drafts retain the explicit new-Mix decision.
- The compact checklist reads Add foods, Adjust amounts, Review nutrition and Save.
  Use the ordinary picker, amount controls, nutrition summary and save review. Real
  selection, amount editing and successful recipe saving drive progress; opening a
  save form alone never counts as completion.
- Use short useful instructions beside the task. Information controls render only with actual content or a working help action; do not show placeholder buttons. Explain food contributions, incomplete values,
  optional goals and warning limits. After a successful save, explain how foods kept
  in Fridge appear in Your ingredients to make the next recipe quicker.
- Keep the page interactive. The guide is an inline region without a backdrop, focus
  trap or inert application. Amount/nutrition steps bring the real control into view;
  temporary section reveals do not overwrite saved disclosure preferences.
- While the lesson leads (not ordinary Help), its own action is the only filled primary
  action: Mix's Add ingredient and the header Save recipe use the outline style until
  the lesson closes. Both stay available.
- Closing an ordinary nonmodal picker restores its remembered trigger unless the user
  has deliberately focused another control. Late sheet transitions must not steal the
  guide's amount focus. Modal and explicit nested return targets retain their existing
  restoration behavior.
- Skip for now remains available at every unfinished stage, including pending example
  lookup. Cancellation, navigation, replay, reset and identity changes invalidate late
  example results. A failed lookup preserves the Mix with retry or ordinary selection. Failed
  account completion writes keep retryable guidance; unavailable guest preference
  storage permits dismissal in memory rather than trapping the user.
- Help is consistently labelled: account users find it in the header and navigation,
  and guests find it once, in the calculator navigation. Ordinary Help uses contextual recipe guidance without resetting the lesson or loading example foods. Explicit Replay first-Mix guide restarts the lesson, also available through Profile. Reopening help preserves the current recipe;
  closing help stays in the working Mix. Replay does not change the stored account
  completion preference. Account Skip and Finish keep the ordinary authoritative
  completion write; guest dismissal is temporary browser preference state.
- Progress belongs to the active layout/identity. Ordinary guide navigation uses Mix
  shallow routes so pending writes cannot replace the draft. A guest-to-account save
  handoff may continue its active lesson; unrelated identity changes reset it. Route
  children still remount so private recipe state never crosses identities.
- Narrow or short windows keep the current step and primary action visible, with
  checklist, fuller instructions and example/replay actions behind Instructions.
  Expanded guidance remains internally scrollable. Skip or Close remains available;
  amount progression focuses and reveals the actual input in the workspace. Guest
  Help explains the 24-hour recovery lifetime; short headers retain its temporary
  draft label without a repeated recovery paragraph.
  Preserve ordinary keyboard focus, theme, text zoom and reduced-motion behavior.
