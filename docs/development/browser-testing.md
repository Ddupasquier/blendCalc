# Browser Testing

Playwright owns deterministic browser behavior and visual regression coverage. It runs
the application against the disposable local Supabase test database so authenticated
tests never depend on production data or external food providers. The
[Testing Strategy](testing.md) decides which layer owns a test; this guide covers
Playwright setup and authoring.

## Quick Navigation

| Need                                   | Sections                                                                    |
| -------------------------------------- | --------------------------------------------------------------------------- |
| Decide what Playwright owns            | [Ownership](#ownership)                                                     |
| Start the isolated browser environment | [Local Test Environment](#local-test-environment) and [Commands](#commands) |
| Add stable browser coverage            | [Writing Tests](#writing-tests)                                             |
| Record browser evidence honestly       | [QA Evidence](#qa-evidence)                                                 |

## Ownership

Use Playwright when correctness depends on a real browser rendering and interaction
model, including:

- client-side route changes and URL-backed overlays;
- focus, keyboard, pointer, and touch behavior across rendered components;
- browser-window focus changes and draft persistence;
- compact responsive layout and horizontal-overflow checks;
- cross-engine behavior in Chromium, Firefox, and WebKit;
- automated WCAG structure checks through `@axe-core/playwright`;
- approved, deterministic visual snapshots.

Do not keep a source-string or jsdom interaction assertion after Playwright covers the
same rendered behavior unless the source boundary is itself a contract. When a
Playwright flow expands, keep only the isolated calculation, callback,
failure-injection and data-policy tests the route cannot create deterministically.
Keep non-browser behavior in the layer assigned by the [Testing Strategy](testing.md).

Supported environments are the current and previous two stable desktop browser
releases, iOS Safari, Android Chrome, portrait and landscape, and assistive technology.
Check the ones the changed behavior depends on; they are not a full matrix for every
handoff. Name the environments not directly verified instead of claiming
certification.

For navigation that preserves focus and scroll, SvelteKit 3 uses `reset: false`
with `goto` and `data-sveltekit-reset="false"` on links. The old
`data-sveltekit-keepfocus` and `data-sveltekit-noscroll` attributes no longer apply.

Playwright does not replace physical-device camera and permission checks, VoiceOver,
TalkBack, named installed-browser sign-off, or subjective visual approval. Those stay
open on the owning tracker item until directly observed in the required environment.

The ingredient corner corpus emulates 200% layout and painting in an ordinary tracked
page fixture: a 195×450 CSS viewport and 2× pixel density represent a 390×900 display.
Device-pixel captures preserve the physical corner samples and the same zero-escape
assertion. Root CSS zoom is unsuitable for this corpus because viewport-height panes
can remain too tall to scroll the selected card above fixed navigation. This emulation
does not prove native browser zoom, pinch zoom, or a physical device.

The automated accessibility gate currently owns structural WCAG A/AA rules. Existing
shared-token color-contrast debt remains explicit in QA and is not hidden by presenting
the structural scan as complete accessibility certification.

## Local Test Environment

Every public Playwright command first runs the shared E2E preparation command, which
frees the dedicated test-app port `5174`, starts the isolated local Supabase stack, and
repairs deterministic QA personas and fixtures. Playwright then builds the application
in test mode and serves that fixed build at `http://localhost:5174`. A local run waits
up to 10 minutes for that build and preview to start, because on the development Mac
they share the machine with both local stacks; CI keeps a 3-minute limit. Release browser
checks never use the hot-reloading development server, so a long cross-browser run
cannot invalidate modules underneath active tests. The normal development app remains
available on `http://localhost:5173`; Playwright never reuses or stops that server.

Three populated `qa-browser-*` personas isolate local browser workers. Each project and
worker validates and reuses its browser state beneath ignored `test-results/`, signing
in only when that state is missing or no longer authentic. This prevents worker restarts
and immediate matrix reruns from wasting Auth capacity. Two workers run by default: the
broader diagnostic matrix completed in 3.7 minutes with two workers and 4.2 minutes with three on
the current development machine. CI defaults to two workers per isolated job. With
explicit release approval, a Verify dispatch may select `desktop_webkit_workers=1` for
that invocation's desktop WebKit job; all other jobs and assertions remain unchanged.
Override the local accounts only when a deliberate hosted test run requires it:

```bash
PLAYWRIGHT_QA_EMAILS="first@example.test,second@example.test" \
PLAYWRIGHT_QA_PASSWORD="..." PLAYWRIGHT_WORKERS=2 npm run test:e2e
```

Set `PLAYWRIGHT_BASE_URL` and `PLAYWRIGHT_SKIP_WEB_SERVER=1` only for an explicitly
prepared hosted test environment. Never point destructive or mutating browser tests at
production.

Workers never share an account or browser state. Tests that mutate durable data must
still restore it before finishing because later files may reuse that worker's account.
The local Auth emulator permits a larger sign-in burst so repeated full matrices do not
trip a five-minute test-only rate limit; hosted Auth keeps its independently configured
and audited production limits. Requests from each Playwright project and worker on the
exact isolated local test runtime also use a separate app-level quota partition tied to
its validated maintained QA persona. Each scenario attempt adds a fresh bounded
32-character hexadecimal token, so unrelated cases and retries cannot consume one
another's budget or the worker-bootstrap budget. Every request within one scenario
retains the same partition, including explicit account switches. No rate-limit rows are
cleared by this fixture. The exact TEST runtime guard rejects malformed tokens and
ignores all partition hints outside the supported local environment.
Every endpoint retains its configured bounded
quota, fixture sign-in still performs real password authentication, and localhost
development, previews, and production keep the unpartitioned client and account limits.
The complete remote matrix runs each browser project in a separate job with its own
local Supabase stack. See [Testing Strategy: Parallelism](testing.md#parallelism).

## Commands

```bash
npm run test:e2e:install
npm run test:e2e
npm run test:e2e:affected
npm run test:e2e -- --grep @compatibility
PLAYWRIGHT_EXHAUSTIVE_MATRIX=true npm run test:e2e
npm run test:e2e:prepare && npm run test:e2e:server
npm run test:e2e -- --project=desktop-chromium --project=mobile-chromium
npm run test:e2e:headed
npm run test:e2e:ui
npm run test:e2e:update
```

- `test:e2e` runs the optional broader diagnostic tiers: every interaction in desktop Chromium,
  mobile-tagged coverage in mobile Chromium, and compatibility-tagged smoke coverage in
  Firefox, WebKit, and mobile WebKit.
- `test:e2e:affected` selects desktop Chromium specs from changed application ownership
  and prepares the environment. Run the browser selector directly after manual preparation when reusing
  an existing session.
- `npm run test:e2e -- --project=desktop-chromium --project=desktop-webkit --grep=@smoke`
  runs the short release smoke suite.
- `npm run test:e2e -- --grep @compatibility` runs only the tagged cross-engine
  compatibility contract.
- `PLAYWRIGHT_EXHAUSTIVE_MATRIX=true npm run test:e2e` runs every scenario in all five
  projects.
- `npm run test:e2e:prepare && npm run test:e2e:server` prepares Supabase and one
  production test build, then keeps the app available on port `5174` for repeated direct
  Playwright commands.
- `npm run test:e2e -- --project=desktop-chromium --project=mobile-chromium` is the
  focused local pass for desktop and 360×740 phone layouts.
- `test:e2e:headed` shows the desktop Chromium run.
- `test:e2e:ui` opens Playwright's test explorer.
- `test:e2e:update` deliberately refreshes tracked Chromium visual baselines.

Reviewed image snapshots are macOS baselines and run locally. Remote Linux jobs own
structural layout, responsive bounds, accessibility, and interaction checks; they skip
platform-specific pixel comparisons rather than approving unreviewed Linux images.

Tracked visual baselines currently cover the approved Ingredients composition, the
current recipe and Saved Recipes compositions, the Profile food and email preference
panels, the password update card, and the signed-out landing hero and sign-in card in
both themes, at desktop Chromium and the shared 360×740 phone viewport. Other Profile
views and Moderation remain outside snapshot approval until their planned visual
rebuilds are complete.

After `npm run test:e2e:prepare && npm run test:e2e:server` prepares the database, build, and preview server,
use another terminal for focused iteration without repeating setup:

```bash
PLAYWRIGHT_SKIP_WEB_SERVER=1 node scripts/operations/quality/run_affected_tests.mjs browser
PLAYWRIGHT_SKIP_WEB_SERVER=1 npx playwright test --project=desktop-chromium
npx playwright test tests/e2e/affectedInteractions.spec.ts --project=desktop-chromium
npx playwright test --last-failed
```

Install browser binaries after a fresh dependency install or Playwright upgrade.
Generated reports, traces, videos, authentication state, and failure screenshots remain
under ignored `playwright-report/` and `test-results/`. Approved snapshot baselines live
beside their test files and are tracked.

Every run writes `test-results/playwright-slow-tests.json`. Blocking release and CI
checks fail when a passing test exceeds the maintained 60-second per-test duration
budget, preventing slow polling or accidental sleeps from quietly rebuilding a long
suite while allowing normal hosted-runner variance. Set `PLAYWRIGHT_TEST_BUDGET_MS`
explicitly only when diagnosing a narrower temporary threshold.

CI runs also bound Playwright's exit. If the process is still running three minutes
after it reports, `tests/e2e/support/exitWatchdogReporter.ts` prints whether the
reports were still finishing or closing, lists the handles still open, and stops the
run with a failure instead of letting the job idle until its time limit. A hang that
blocks Playwright's event loop also stops that timer, so the reporter marks when
Playwright reported and `scripts/operations/quality/run_browser_verification.mjs`
bounds the exit from outside the process. Five minutes after the mark it prints the
process state, where each thread waits in the kernel, its open handles and its child
processes from `/proc`, then stops Playwright with a failure.

The wrapper starts Playwright on the same Node with `--no-concurrent-sparkplug` and
`--no-concurrent-recompilation`. Without them, Node 24 can stall inside
`process.exit()` when a background compile job waits for a garbage collection while
Node joins its worker threads (Node.js issue 64274). Hosted WebKit runs stalled this
way after reporting, with only the main thread, one V8 worker and the inspector signal
thread left. `NODE_OPTIONS` rejects these V8 flags, so they stay on the wrapper's
command line; remove them once a Node 24 release includes the upstream fix.

`fridgePerformanceObservability.spec.ts` is the repeatable Fridge diagnostic. It proves
that the authenticated response exposes only the fixed server phases and that hydration
and explicit Load more publish browser timing events. The run attaches measured values
to the Playwright result instead of failing normal traffic or a release because of one
noisy local sample. Production p75 acceptance remains owned by Vercel Speed Insights on
both approved production hostnames against the budgets in
`src/lib/config/performanceBudgets.ts`.

## Writing Tests

- Prefer role, label, and visible-name locators over internal selectors.
- Before adding a jsdom interaction test, confirm the behavior cannot be exercised more
  honestly through a routed Playwright scenario. Before adding a Playwright scenario,
  remove any component interaction assertion it fully supersedes.
- Use a component selector only when measuring a visual boundary that has no user-facing
  semantic equivalent.
- Fail on unexpected browser console errors and uncaught page errors.
- Treat same-origin `5xx` responses as browser-test failures even when the page catches
  them; expected domain outcomes such as a handled product-not-found `404` need an
  explicit behavioral assertion instead of a blanket network exception.
  SvelteKit 3 also preserves handled action failure statuses. The bad-credentials
  case asserts its `400` response and visible rejection, and accounts for at most one
  native resource-error message scoped to that exact sign-in action. Other browser
  errors remain failures.
- After an enhanced form action, assert its completed return route before reloading or
  navigating again. A submitted MFA code or completed click does not prove that the
  client has applied its authenticated redirect.
- Import `test` from `tests/e2e/support/browserTest.ts` in every spec, and opt a
  signed-out spec out of the worker session with an empty `storageState`. The shared
  fixture also guards Firefox navigation: Playwright's Firefox driver occasionally never
  reports a navigation the browser completed (microsoft/playwright#42183), so on Firefox
  a `page.goto` that reports nothing within 15 seconds is issued once more to the same
  URL. The guard changes no assertion and applies to every page of the context,
  including pages a test opens itself.
- Before clicking a control that a phone layout must scroll to, or a card control that
  a search has just moved into place, use `scrollIntoViewAndSettle` from the same
  support file. Scrolling collapses or reveals the scroll-aware header, and a filtered
  list slides its remaining cards into their new places; either motion moves the control
  while Playwright is choosing its click point. The helper waits until the control has
  stopped moving.
- A test that changes durable Mix state through the page must let that write land
  before restoring the account: wait for the persisted configuration to reflect the
  last change, then close the page, then restore. The page saves straight to the
  database, so a restore issued while its save is in flight is overwritten.
- After a form submission that answers with a full document load, call
  `waitForAppReady` before navigating elsewhere. Leaving during startup cancels the
  app's own module and stylesheet loads, which WebKit reports as a page error.
- WebKit also reports a fetch that a navigation cancels as a page error, even when the
  app handles the rejection. Before a test navigates away from a page that may still be
  waiting on its own background requests, let them answer with `trackPageRequests` from
  the same support file: start it before the page loads and call `settle` before
  leaving. An Ingredients page sends its other list and supporting data at once when an
  overlay is open, otherwise when the browser is idle, or after five seconds in WebKit,
  which has no idle callback. Pass `/api/ingredients/supporting-data` to `settle` there
  so the wait also covers a request that has not been sent yet.
- macOS Safari and WebKit leave a clicked button unfocused and focus its nearest
  focusable container instead, such as the app's `main` (`tabindex="-1"`). A test of
  focus returning to a clicked opener reproduces that on every engine with a capture
  `mousedown` handler that focuses the container, so Chromium runs catch the regression
  too. `emulateWebKitClickFocus` in `tests/e2e/support/browserTest.ts` installs it until
  the next navigation; the Profile settings routed-sheet focus test uses a one-shot
  version for its launcher click.
- Read geometry that one assertion compares, such as a control's box and the boundary
  that clips it, in a single synchronous `evaluate`. Separate `boundingBox` calls land
  in different frames while a sheet is still sliding in, and the parts then appear to
  have moved apart although they travel together.
- Keep database mutations serial and deterministic; restore the local baseline when a
  scenario changes durable state.
- Do not assume a shared QA queue is empty or delete existing records to make an
  empty-state rendering test pass. Keep real authorization and aggregate-count checks
  against ordinary data. For a deliberately controlled display state, fetch the genuine
  authorized loopback response first, validate its role and available summary, replace
  only the declared count and its consistent aggregate, and remove the fixture after
  the assertion. `privilegedQueueRendering.ts` owns this narrow dashboard fixture; it
  does not replace database, RLS, MFA or real queue-pagination evidence.
- Keep manual and automatic MFA checks for each maintained privileged persona in the
  same default-mode spec. Factor-reset fixtures invalidate that persona's sessions and
  must not overlap another worker's sign-in: Profile owns Moderator/Admin, and catalog
  submission enforcement owns Developer. Other specs retain parallel execution.
- Catalog pagination creates an ordinary Auth reviewer per attempt and owns only that
  reviewer's MFA factors. Retire its role and sign-in access after the scenario without
  resetting shared personas or erasing immutable review history.
- Test representative positive, negative, and boundary cases rather than one example.
- Limit screenshot baselines to stable content and mask externally sourced image pixels
  when the image itself is not the contract.
- Do not approve a snapshot for a view whose visual rebuild is knowingly incomplete;
  doing so preserves debt instead of protecting an accepted design.
- Update snapshots only after reviewing the rendered diff.
- Use compact output for unattended successful runs. Open the retained HTML report,
  trace, screenshot, or video only when a failure needs investigation.
- Tag only the critical release journeys listed in [Testing Strategy](testing.md#browser-matrix)
  with `@smoke` alongside `@compatibility`. Keep their existing assertions and cleanup.
- Tag engine-sensitive route, focus, hydration, and shared-control diagnostic tests with
  `@compatibility`. Tag compact/touch-only contracts with `@mobile`. Do not tag ordinary
  desktop Chromium ownership merely to multiply it across projects.

## QA Evidence

When a Playwright test proves part or all of an existing QA task, update that task in the
same change. Evidence must identify the project or engine, viewport, route, and complete
representative input corpus. Archive the task immediately only when automation proves
every stated repro step and expected outcome. Keep any installed-browser, physical
device, operating-system permission, assistive-technology, or subjective visual portion
active and state exactly what remains.

Do not add a manual QA task for deterministic browser behavior that Playwright can own
reliably. Add or extend the browser suite instead, then leave manual QA only for the
observable boundary automation cannot honestly prove.
