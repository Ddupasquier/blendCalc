# Environment Configuration

## Purpose

This document owns environment-variable placement for local development, tests,
Vercel, privileged operations, and Supabase Edge Functions. Tracked key-name templates
live together under `config/environments/`, except for the Supabase-owned Edge Function
template. Each template contains only the variables consumed by that environment.
Secrets never belong in tracked files.

## Quick Navigation

| Need                        | Section                                                     |
| --------------------------- | ----------------------------------------------------------- |
| Choose an example file      | [Environment Files](#environment-files)                     |
| Configure local development | [Local Application](#local-application)                     |
| Build native app shells     | [Native Application](#native-application)                   |
| Run privileged scripts      | [Privileged Local Operations](#privileged-local-operations) |
| Operate the API database    | [blendCalcAPI Database](#blendcalcapi-database)             |
| Run tests                   | [Test Environment](#test-environment)                       |
| Run Rehearsal               | [Rehearsal Environment](#rehearsal-environment)             |
| Configure Vercel            | [Vercel](#vercel)                                           |
| Configure Edge Functions    | [Supabase Edge Functions](#supabase-edge-functions)         |
| Add or rotate a variable    | [Synchronization Workflow](#synchronization-workflow)       |

## Environment Files

| Tracked contract                                         | Ignored values                                                                  | Consumer                                          |
| -------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------- |
| `config/environments/production-development.example.env` | `.env`                                                                          | Production-connected app on port `5173`           |
| `config/environments/blendcalc-api-hosted.example.env`   | `.env.blendCalcAPI.hosted.local`                                                | Guarded hosted blendCalcAPI migration operations  |
| `config/environments/privileged-operations.example.env`  | `.env.moderation.local`                                                         | Privileged scripts and linked Supabase operations |
| None; the database manager generates the contract        | `.env.test.local`                                                               | Disposable local database and Playwright          |
| `config/environments/rehearsal-auth.example.env`         | `.rehearsal-native/primary/.rehearsal/runtime.env`, `.env.rehearsal-auth.local` | Local Rehearsal runtime and Google identity       |
| `config/environments/rehearsal-source.example.env`       | `.env.rehearsal-source.local`                                                   | Separately approved source readers                |
| `config/environments/vercel.example.env`                 | `.env.vercel.production.local` and `.env.vercel.preview.local`                  | Vercel Production and Preview deployments         |
| `supabase/functions/.env.example`                        | `supabase/functions/.env.local`                                                 | Supabase Edge Functions                           |

The ignored mirrors are local inventory and development inputs. Vercel and Supabase
remain authoritative for deployed values. Never copy a secret into a public variable,
command argument, issue, log, test fixture, or documentation example.

Vite never loads repository dotenv files automatically. Maintained launchers and
deployment providers pass an explicit allowlisted process environment. The 5173
launcher reads only the reviewed production-development keys from `.env`; automated
browser authentication runs only against disposable local Supabase and receives an
explicit empty Turnstile site key unless `npm run dev:test:auth` selects the official
local test key.

SvelteKit 3 reads the declared application variables from `src/env.ts` through
`$app/env/public` and `$app/env/private`. Only the four existing `PUBLIC_` keys are
browser-visible. The Supabase public URL/key remain static build inputs; the other
application variables remain runtime inputs. Optional variables remain absent until
their existing consumer requires them. This declaration does not load dotenv files,
change credentials or synchronize a deployment automatically. SvelteKit's separate
dotenv loader points at the ignored `.cache/process-only-environment` directory;
configuration creates this required empty directory and refuses redirected or
populated paths. Vite's independent loader remains disabled with `envDir: false`.
Do not put dotenv files or placeholders in this directory.

Both `build:test:e2e` and `preview:test:e2e` enter the hermetic TEST wrapper
independently. A standalone browser-server command must receive the same loopback
public build inputs and private runtime inputs as the maintained browser runner;
starting a preview later cannot repair missing static build inputs.

The SvelteKit 3 compatibility candidate pins `@vercel/analytics` to
`2.1.0-canary.5` and `@vercel/speed-insights` to `2.1.0-canary`: these published
versions declare SvelteKit 3 support, while the current stable versions do not.
Both SDKs use their `/sveltekit-next` entry points for SvelteKit 3. Their older
`/sveltekit` entry points subscribe to the removed `$app/stores` API and cannot
report pageviews or performance under SvelteKit 3. Mount reporting once in the root
layout so public landing, calculator, account and authenticated routes share the
same navigation-aware integration. Preserve production-host restrictions and URL
query/fragment redaction.

They remain prerelease SDKs. Local checks cannot establish hosted ingestion or
provider-dashboard behavior; those outcomes remain unverified by the local
compatibility suite.

The Svelte Vite plugin's `deepmerge` dependency has a temporary, plugin-scoped npm
override to exact `@oss-cve-patches/deepmerge` 4.3.2 for
[GHSA-gcqx-w48m-w2h4](https://github.com/advisories/GHSA-gcqx-w48m-w2h4).
This is a community security fork, not a release from the original maintainer.
Its reviewed MIT patch rejects `__proto__` in both merge loops, preserves the plugin's
array-replacement behavior, and adds no runtime dependencies or install hooks.
The lockfile pins its registry integrity; a registry signature does not establish
publisher trust or SLSA provenance. Remove the override when the official plugin
ships its [replacement](https://github.com/sveltejs/vite-plugin-svelte/pull/1415)
or another reviewed fix, then rerun the dependency and plugin/build checks.

The development tooling also has parent-scoped npm overrides for
[glob cancellation](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4),
[bounded ignore-pattern expansion](https://github.com/advisories/GHSA-qxr8-q827-836c),
[minimatch pattern amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249),
[literal escaping](https://github.com/advisories/GHSA-c859-jr93-m5j4),
[mergeRows recomputation](https://github.com/advisories/GHSA-p9q2-3w37-w9wr)
and glob's absolute and child-match ignore fixes
([GHSA-c2rc-mfgr-7g6v](https://github.com/advisories/GHSA-c2rc-mfgr-7g6v),
[GHSA-hp5p-9wvv-f553](https://github.com/advisories/GHSA-hp5p-9wvv-f553),
[GHSA-ph72-6qx5-m2gq](https://github.com/advisories/GHSA-ph72-6qx5-m2gq)).
NFT 1.10.2 and rimraf 6.1.3 each resolve their own glob 15.0.5 with minimatch 11.0.31;
ESLint 10.9.0, config-array 0.23.5 and typescript-estree 8.67.0 resolve the same
minimatch 11.0.31. npm treats each scoped glob pin as that copy's range, so every
minimatch pin names the release those copies resolve to and the lockfile keeps one
minimatch. Glob 15 removes the stream interfaces, which neither consumer uses: both
call `glob()` or `globSync()` for path strings.
The parent/framework versions and Node 24 floor stay unchanged. These major-version
repairs change matching internals and some edge semantics; their asset/ignore,
filesystem cleanup, lint-discovery and bounded cancellation checks belong in the
existing dependency supply-chain tests. They introduce no install-hook approval or
audit exception. Retire each override when its maintained parent accepts the fixed
major, then rerun those checks, the compiler/lint/build and current audits.

Capacitor CLI 8.4.3 and NFT's node-pre-gyp 2.0.3 have separate, exact tar 8.2.2
overrides, resolved to one shared copy, for the current
[archive security fixes](https://github.com/advisories/GHSA-7c32-79xj-j3jp) through the
[Windows symbolic-link extraction fix](https://github.com/advisories/GHSA-h4px-73qx-fmc4).
Node 24 satisfies tar 8's Node 22 minimum. This is a scoped consumer qualification:
Capacitor awaits file-based template extraction; NFT uses node-pre-gyp's binary-path,
versioning and N-API helpers. The supply-chain tests extract the bundled native project
templates and trace synthetic native bindings through those actual consumers.
[Tar 8 removes callbacks and Node streams](https://github.com/isaacs/node-tar/releases/tag/v8.0.0),
so node-pre-gyp's archive `install`, `package` and `testpackage` commands are incompatible
and are outside BlendCalc's supported use of that dependency. Do not infer full CLI
compatibility from successful tracing. Retire these overrides when the maintained
parents adopt a fixed compatible archive dependency, then repeat the consumer checks.

Capacitor CLI 8.4.3 also has an exact plist 5.2.2 override, which its `native-run`
dependency shares, for the
[binary property-list recursion fix](https://github.com/advisories/GHSA-rwwr-mcmf-whxp);
no Capacitor CLI release accepts a fixed plist yet. Plist 5 is published as an ES
module, which Node 24 loads through `require`. The supply-chain tests build and parse a
property list through both consumers, by default import and by named export. That does
not prove a device deployment through `native-run`, which BlendCalc does not use in a
maintained command. Retire the override when the Capacitor CLI requires a fixed plist.

ESLint and Ionic's subprocess helper have scoped cross-spawn 7.1.2 overrides for
[Windows argument escaping](https://github.com/advisories/GHSA-ghv9-86vm-4v8m). Retire
those overrides when their maintained parents require a fixed release. The direct
WebSocket dependency requires ws 8.23.2 or later on the 8.x line for
[bounded automatic pong responses](https://github.com/advisories/GHSA-37g9-w4hg-h9qr),
[memory held by retained buffers](https://github.com/advisories/GHSA-rx28-c24h-x234)
and [uncaught frame-parsing errors](https://github.com/advisories/GHSA-w7p6-25gg-jppr).
Stylelint's cosmiconfig resolves js-yaml 4.3.3 within its declared range for
[uncontrolled resource consumption](https://github.com/advisories/GHSA-2xrw-5p2q-h55j); the lockfile and
the supply-chain security floor keep it there without an override.
The focused tests exercise literal process arguments and bounded loopback WebSocket
messages, ping/pong and closure. The process test on a non-Windows host does not prove
Windows batch-file behavior. These updates add no install-script approval or audit
exception.

### Branches And Auxiliary Worktrees

Run ordinary branches from the primary repository checkout so its ignored environment
files remain available while switching branches. Do not copy environment files into a
new directory for routine work.

When an auxiliary Git worktree is genuinely necessary to preserve unrelated dirty work,
support explicitly requested simultaneous checkouts, or assemble a temporary integration
candidate, link only the ignored environment files required by that checkout back to the
primary repository. Verify each source with `git check-ignore`, refuse to overwrite an
existing target, and never print, copy, move, commit, or broaden access to secret values.
Remove those links with the auxiliary checkout after its work is safely integrated.

## Local Application

### Local temporary files and tool caches

`config/runtimeArtifactPaths.js` owns local artifact paths. Maintained application,
test, documentation and bounded verification launchers explicitly put `TMPDIR`, `TMP`
and `TEMP` in the checkout's ignored `.cache/tmp`. npm uses `.cache/npm`, Node's
compile cache uses `.cache/node-compile`, and browser installation/verification uses
`.cache/playwright-browsers`. Paths resolve the existing checkout before creation and
reject symlinked cache directories; a missing checkout has no fallback location.
Nutrition imports and recovery drills use the same temporary-directory owner.
Vite excludes `.cache` from watching so generated artifacts do not trigger reloads.
TEST launchers also supply `BLENDCALC_LOCAL_QA_AUTHENTICATOR_CACHE_DIRECTORY` for the
[private Quick QA authenticator state](authentication.md#local-qa-and-rehearsal-sign-in).
The server receives this runtime path without tracing cached records into its bundle.
Hosted CI retains its existing workflow-owned browser installation paths.

These are process-local settings, not machine-wide environment changes or VS Code
requirements. Existing processes keep their original environment until their normal
restart. Direct tool invocations outside maintained launchers may use host defaults.
The npm project configuration applies its cache setting to commands run from this
checkout. Use `npm run test:e2e:install` to populate its local browser directory when
browser verification is needed; do not move or delete other projects' shared browsers.

Local server OCR caches language assets under `.cache/tesseract-language-data`.
Vercel server execution retains its writable operating-system temporary directory;
it must not attempt to write into its deployed application bundle.

#### Local leftover retention

Keep only local state that current work or a maintained workflow still reads.
`npm run cleanup` previews BlendCalc's leftovers with their size, age and reason;
`npm run cleanup -- --write` removes exactly those items. `npm run cleanup:check`
lists them without measuring sizes and exits `1` while any remain, so the handoff
check blocks delivery until they are cleaned. A leftover is:

- a Docker volume of a `blendcalc*` local Supabase project whose ID no longer appears
  in any current Supabase or Rehearsal configuration and that no container uses;
- a `.cache/local-supabase/<project-id>` folder for such a project, unless a worktree
  or any container, running or stopped, still uses that ID;
- a `test-results` entry or `playwright-report` older than one day, except
  `affected-test-selection.json` and `playwright-slow-tests.json`, which the affected
  and slow-test tooling read;
- `.vercel/output`, `.vercel/node` or `.vercel/static-build` older than one day;
- a `.cache/tmp` entry older than seven days;
- a task backup older than seven days in the external Development directory's
  `.local-data/blendCalc/backups/`, which the command reaches through the
  `~/Development` link wherever the checkout lives. Protected hosted-database backups
  keep their own retention rule.

Removal uses exact volume names and resolved paths and refuses symlinks. Docker is
optional: when it is unavailable, volumes are skipped with a note, and an unplugged
external drive skips task backups with a note. The command does not cover Git
worktrees, branches, Docker images or anonymous volumes, which the global handoff
check owns, or Rehearsal-managed runtimes and snapshots, which `npx rehearsal cleanup`
owns. Environment links, keys and accepted baselines still
need their owning retention decision. Synthetic test directories must be registered
for cleanup immediately after creation, including when their assertions fail.

### Local HTTP headers

All maintained Vite development and preview commands use
`scripts/operations/environment/run_local_vite.mjs`, which starts Node with a
bounded 64 KiB HTTP-header budget. Browsers share `localhost` cookies across ports;
multiple local Supabase sessions can exceed Node's default 16 KiB and trigger HTTP
431 before application code runs. The local allowance avoids routine cookie clearing
or hostname switching; requests above the budget still receive 431. It changes no
cookies, authentication rules, environment allowlists or deployed server limits.
Restart an already-running local app to pick up a launcher change.

### Production-connected development

`npm run dev` aliases `npm run dev:local` and starts the application at
`http://localhost:5173` against the established hosted production application and API
projects. It does not start or use the local application Supabase stack. Google sign-in
therefore authenticates the real hosted account, and its profile, roles, saved foods,
images, preferences, and other owner data are the real production records.

This boundary is intentionally destructive: saves, edits, deletions, privileged
actions, provider requests, and configured email side effects from 5173 are real. Use
Rehearsal on port `5175` for production-shaped work that must remain isolated from
production.

The launcher reads the ignored repository-root `.env` through the exact key list in
`config/environments/production-development.example.env`, requires mode `600`, verifies
the two established hosted Supabase project hosts, forces the browser callback origin to
`http://localhost:5173`, and then passes only the reviewed values to Vite. It does not
restore ambient dotenv loading and will not accept another hosted project accidentally.
Google continues through hosted Supabase Auth and returns to `/auth/callback` on 5173;
the production Auth redirect allowlist must retain that exact local callback.

`npm run db:local -- start` still manages the independent local application database for
database tooling, but that database is not the default 5173 application target.
`npm run dev:test` and `npm run rehearsal -- open` remain isolated on ports `5174` and `5175`.
Only variables beginning with `PUBLIC_` may be read by browser code.

## Native Application

The Capacitor iOS and Android projects use the bundled local bootstrap in `mobile/web`.
Production native builds must not set Capacitor `server.url`, enable cleartext traffic,
or allow arbitrary navigation. The authenticated native client will connect through an
explicit app API and deep-link boundary rather than embedding the hosted SvelteKit site.

Install Xcode for iOS and Android Studio plus JDK 17 or newer for Android. On macOS with
Homebrew, select the installed JDK only for the current terminal before Android commands:

```bash
export JAVA_HOME="$(brew --prefix openjdk@21)/libexec/openjdk.jdk/Contents/Home"
npm run mobile:sync
npm run mobile:doctor
```

Use `npm run mobile:open -- ios` or `npm run mobile:open -- android` to continue in the native
IDE. The iOS project declares its camera usage message; Android declares camera access
and API 26 as its minimum SDK for the barcode scanner. OAuth deep links and live barcode
scanning remain physical-device verification gates.

## Privileged Local Operations

Copy `config/environments/privileged-operations.example.env` to `.env.moderation.local`. Use it for linked migrations,
role management, hosted audits, publication controls, provider-backed maintenance, and
other scripts that require elevated access.

```bash
cp config/environments/privileged-operations.example.env .env.moderation.local
```

Confirm the target project before every write. Local test-database commands do not use
these hosted credentials.

The hosted database password belongs in `SUPABASE_DB_PASSWORD`, with an optional macOS
Keychain copy used only when that variable is absent. The migration launchers and the
protected backup warn, without printing either value, when the two copies disagree.
After rotating the password, update both copies.

Hosted Auth settings are changed only through the maintained `auth:configure-hosted`
command, one explicit operation at a time: a dry run first, then the same operation
with the reported project confirmation. It updates only the selected fields and reports
status without printing values. Never rename a secret with a `PUBLIC_` prefix.

Command syntax is listed in the [script reference](../../scripts/README.md). The
credential storage and hosted configuration procedure is in the private
privileged-operations runbook described in
[`hosted-security.md`](hosted-security.md#private-runbooks).

## blendCalcAPI Database

Local blendCalcAPI lifecycle commands derive credentials from the isolated workdir and
receive a clean process environment. They do not require an environment file:

```bash
npm run blendCalcAPI:db -- start
npm run blendCalcAPI:db -- status
```

Guarded hosted migrations use `.env.blendCalcAPI.hosted.local`, copied from
`config/environments/blendcalc-api-hosted.example.env`. The root Supabase link remains attached to the
blendCalc application project. Hosted blendCalcAPI commands use
`infrastructure/blendCalcAPI` as their explicit workdir; local commands stage its public
inputs in an independent local-state root. A hosted write verifies
`BLENDCALC_API_SUPABASE_PROJECT_ID`. The database password may instead use the dedicated
`blendCalcAPI-supabase-db-password` macOS Keychain item, saved with the same prompted
command and checked the same way as the application copy in
[Privileged Local Operations](#privileged-local-operations). Do not reuse the
application database password or Keychain name.

## Test Environment

TEST application, compile, and unit-test commands keep generated SvelteKit modules in
`.svelte-kit-test/`. Normal production-connected development uses `.svelte-kit/`, and
the persistent sandbox uses `.svelte-kit-rehearsal/`. These directories include
environment-derived modules and must not be shared across those runtimes. Each dev
server ignores the other generated directories while retaining its own hot updates.
The paths remain ignored output, not configuration to edit or copy between runtimes.

The local database manager writes the complete private application-database contract
and seeded account credentials to `.env.test.local`. The launcher supplies the safe
runtime label, site URL, isolated API mode, and empty Turnstile setting directly. Do not
hand-maintain or commit the generated file.
The test application launcher adds local blendCalcAPI credentials directly from its
separate local workdir. Local CLI state lives under the primary checkout's ignored
`.cache/local-supabase/<project-id>/`, including when commands run from an auxiliary
checkout. Public inputs are staged from that command's source checkout; production-linked
`.temp` files and environment secrets never move into the local root. Config/template
changes require the owned stack to be stopped first. Generated inputs are checked
against their receipt and must not be edited directly.

Playwright uses port `5174`, the disposable local application Supabase stack, and the
isolated local blendCalcAPI stack. Its orchestrator discards the parent shell
environment, passes only approved test controls, rejects a non-loopback base URL, and
supplies generated local credentials. Test credentials must never point at production.

After `npm run db:test -- reset`, `npm run dev:test` serves the local test sign-in page with
a Quick QA login dropdown. The dropdown reads the maintained seeded persona catalog and
uses the generated password only on the server. Turn on **Test the real sign-in flow**
when the password, Google, registration, recovery, CAPTCHA, or MFA experience is the
subject of the test. The quick path is unavailable unless the app, database mode,
Supabase endpoint, and generated credential all match the isolated loopback test
environment.

Use `npm run dev:test:auth` when Turnstile itself is under direct review. It keeps the
same isolated database and port but supplies Cloudflare's official always-pass test site
key only to that process. The ordinary `dev:test` and automated Playwright runtime keep
the key cleared so provider UI cannot make unrelated browser tests nondeterministic.
Local Supabase does not prove hosted CAPTCHA enforcement; use this mode to verify the
visible widget and token-carrying form flow, then verify enforcement and real email
delivery on an approved hosted origin.

## Rehearsal Environment

Rehearsal owns the sandbox lifecycle through the installed package. It does not change
production-connected development on `5173` or synthetic QA on `5174`.

```bash
npm run rehearsal -- doctor
npm run rehearsal -- run
npm run rehearsal -- open
```

The application opens at **http://localhost:5175**. Ctrl+C or Ctrl+Z closes only the
application; database and Storage state persist. Both Rehearsal configurations explicitly
set `lifecycle.run` and `lifecycle.open` to `keep-until-stop`, preserving this workflow
across package upgrades. Use the package's `stop` and `start`
commands for a database restart, or `reset` to deliberately replace sandbox edits with
the approved baseline. Review the candidate digest before applying migrations.

### Configuration and saved data

The active `rehearsal.config.mjs` lives at the repository root, beside `package.json`.
The package discovers it automatically and preserves it during reinstallation. Its dependent
publication database is declared in
`infrastructure/rehearsal/publication/rehearsal.config.mjs`. Application services use
ports `58320`–`58329`; publication services use `59320`–`59329`. They do not use QA
or the ordinary local publication database.

The retained publication copy includes a schema-collision acceptance fixture. Its
configuration therefore restores the copy's exact immutable migration prefix, not
new publication migrations. A fresh reviewed publication baseline is required before
switching that target to the maintained publication migration directory. This does
not modify or replace `infrastructure/blendCalcAPI/supabase/migrations/`.

- Native application baseline and generated service variables: ignored
  `.rehearsal-native/primary/.rehearsal/`.
- Native publication baseline and generated service variables: ignored
  `.rehearsal-native/publication/.rehearsal/`.
- Retained publication copy whose migration prefix the publication config restores:
  ignored `.rehearsal-publication/`.
- Native privacy and source policy files: `application/privacy-policy.v2.json`,
  `application/source-access-policy.json` and their publication counterparts.
- Restore prerequisites and disabled scheduler: `application/runtime-policy.json`.
- Reviewed copied-account references and signup defaults: `application/identity-policy.json`.
- OAuth client secrets: ignored, owner-only `.env.rehearsal-auth.local`.

Paths to the JSON declarations above are relative to `infrastructure/rehearsal/`.
Rehearsal generates local service variables; do not hand-edit or commit them. They do
not contain a generated copied-owner password or callback-claim receipt. Vite receives
only explicitly mapped local service values, not the OAuth secret or hosted credentials.
Its generated SvelteKit state stays in `.svelte-kit-rehearsal/`. Local Auth cookies
remain namespaced by service port.

### Google sign-in and copied-account association

Use a dedicated Google Web client with the exact redirect
`http://127.0.0.1:58321/auth/v1/callback`. The value-free template is
`config/environments/rehearsal-auth.example.env`; the ignored credential file has mode
`600`. Do not reuse a hosted Supabase secret. Run `doctor` before starting.

1. Run `npm run rehearsal -- open`, open `http://localhost:5175/auth`, and use the
   ordinary Google sign-in button. BlendCalc requests account selection; a new Google
   session may show a login form rather than a saved-account list.
2. Dismiss the ordinary tutorial without editing the newly created account.
3. Close the application with Ctrl+C or Ctrl+Z after the callback completes.
4. Supply the approved email **server-only** as `REHEARSAL_APPROVED_OWNER_EMAIL` for
   the identity commands. Never put it in a public variable, command argument, tracked
   file, baseline, or report.
5. Run `npm run rehearsal -- identity plan --identity=approved-owner`. Review the
   proposed references, signup defaults, images and full digest.
6. Run `npm run rehearsal -- identity claim --identity=approved-owner --confirm-identity=<full-digest>`
   with the same server-only input. Unexpected account edits must refuse the claim,
   not be deleted or ignored.
7. Reopen the app, sign out, and complete a fresh Google sign-in to obtain current
   role claims. Check the copied profile, images and data.

The normal callback performs no Rehearsal claim or special refresh. Account association
belongs exclusively to the package. Its declaration transfers the reviewed ownership
graph and physical private images while preserving immutable reviewer history.
Nonmatching Google accounts remain independent local accounts. RLS, account blocks and
MFA remain enforced; Quick QA login and automatic QA MFA exist only on `5174`.

### Application proofs

During `run`, Rehearsal starts the application, waits for HTTP readiness, invokes
`scripts/operations/quality/prove_local_publication.mjs` and
`scripts/operations/quality/prove_local_application.mjs`, and owns shutdown.

These are ordinary BlendCalc tests, not launchers or runtime adapters. They read the
publication model and exercise purpose-created local Auth, role/refresh/RLS/MFA
boundaries, profile save/reload, three publication products and searches, negative API
controls, signed avatar/evidence rendering and rejected-session recovery in Chromium,
Firefox and WebKit. The negative session fixture has an altered expired JWT and an
invalid refresh token; it does not prove natural token expiration. Synthetic fixtures
are removed afterward. Genuine Google login
and copied-owner association remain separate observed checks.

### Package-owned source preparation

The package executes the reviewed v2 privacy declarations, including all 27 structured
fields. BlendCalc has no source-copy, sanitizer, Storage inventory or preparation runner.
Generic package verification belongs to Rehearsal Test Lab.

The active source policies are bound to approved loopback copies, exact external reader
groups/views and their reviewed columns. They do not grant hosted access. The source
provider supplies expiring read-only credentials and the bounded Storage-reader token;
no application service-role credential is accepted as the source reader.

`config/environments/rehearsal-source.example.env` lists only server-side inputs. Supply
them through an owner-only environment manager; merely creating the ignored source
dotenv file does not load it into the CLI. Never put a raw owner ID, email, key or token
in a tracked declaration or command argument. Owner bindings and targets are hashed.

Run `source plan`, `source apply --confirm-source-access=<full-digest>`, `baseline refresh`,
then preview and confirm `source retire`. Repeat with
`--config=infrastructure/rehearsal/publication/rehearsal.config.mjs` for publication.
State-changing commands run sequentially. The default command selects only the primary
source; dependent source preparation is not implicit.

Each target stores its credential/receipt and Base64 privacy key privately inside its
configured artifact root. `privacy key --write` is first-time creation only; it refuses
to replace an existing key. The native Base64 keys keep the approved original key's
bytes. Key changes require review
of account, relationship and asset mappings, not a compatibility loader.

`baseline refresh` activates a verified generation without resetting runtime edits or
pruning earlier generations. Reset and cleanup are separate deliberate operations.
External `source retire` removes local access state, not provider-owned roles or views;
the provider owns credential revocation and expiry. See the
[package documentation](https://ddupasquier.github.io/rehearsal-db/) for its public commands.

## Local Resource Safety

`npm run resources:check` is an optional, read-only report of disk space, RAM,
current memory pressure, retained swap and large development processes. Advisory
thresholds and unavailable measurements remain visible; they never block builds,
tests, browser runs or database verification. No override environment variable is needed.

Maintained runners retain the 4 GiB Node old-space limit, at most four Vitest workers
and one or two Playwright workers. The local database manager binds Colima ownership
to the process or verification run that started it, stops the VM only for that owner
and only while no other container is running, treats a marker whose owner has exited
as stale, and keeps its isolation and four-CPU/four-GiB Colima configuration. Browser
verification stops only the local stacks it started.
Resource reporting never deletes files, stops unrelated processes, or modifies databases.

## Vercel

`config/environments/vercel.example.env` lists only values consumed by the deployed SvelteKit app and
Vercel-owned operations. Configure each value in the narrowest required environment:

- Production credentials belong in Production only unless a Preview genuinely needs
  the same server capability.
- `BLENDCALC_API_SUPABASE_URL`, `BLENDCALC_API_SUPABASE_SERVICE_ROLE_KEY`, and
  `BLENDCALC_API_READ_MODE` belong only in deployments that run the isolated catalog
  reader or publication synchronization job.
- Preview uses its own `PUBLIC_SITE_URL` and must not receive privileged production
  credentials by default.
- Vercel automatically supplies system values such as `VERCEL_PROJECT_ID` when System
  Environment Variables are enabled.
- Nutrition-label OCR uses Vercel's request-scoped `waitUntil` background boundary so
  the job route returns without waiting for recognition. Local development schedules
  the same durable job processor asynchronously in the local Node process. The optional
  server-only `ANTHROPIC_API_KEY` turns on the hosted label reader and hosted photo
  placement in a deployment; without it label reading and newly stored provider photos
  use text recognition, uploaded photos keep the framing they arrived with, and nothing
  needs a secret. Preview and local test stacks leave it unset. Do not add a top-level
  Vercel `api/` function for this work because that deployment shape shadows
  parameterized SvelteKit API routes.
- Pulls into `.env.vercel.*.local` are snapshots for local verification, not a mechanism
  for changing Vercel.
- Vercel does not return the values of variables stored as Secret. Its pull command
  writes a `[SENSITIVE]` marker for those entries; replace that marker only from an
  existing trusted local copy or by intentionally rotating the secret.

The blendCalcAPI publication scheduler also uses GitHub Actions. Store the same
production `CRON_SECRET` as the repository Actions secret `CRON_SECRET`, and store the
public production synchronization endpoint as the Actions variable
`BLENDCALC_API_SYNC_URL`. The URL is configuration rather than a secret. Keep Vercel's
daily cron as an independent fallback; GitHub owns the 15-minute cadence because Vercel
Hobby supports only daily cron schedules.

The API operational-alert scheduler reuses `CRON_SECRET` and stores the public protected
route as the Actions variable `BLENDCALC_API_ALERT_URL`. The Vercel application owns
`RESEND_API_KEY`, `API_ALERT_EMAIL_FROM`, and secret `API_ALERT_EMAIL_TO`; the recipient
may contain a comma-separated owner list. The scheduled workflow receives neither the
email credential nor recipient addresses. Alert delivery and evaluation stay inside the
protected application route, and a delivery failure fails the workflow as a secondary
operator signal.

All application-owned Resend messages use the provider-verified
`noreply.blendcalc.food` transactional subdomain. Use
`moderation@noreply.blendcalc.food` for user moderation notices and
`operations@noreply.blendcalc.food` for internal API alerts. User-facing messages may
set `support@blendcalc.food` as Reply-To; credentials and recipients remain server-only.
Supabase Auth separately sends as `accounts@noreply.blendcalc.food` using the protected
SMTP settings in `.env.moderation.local`. Marketing or subscription mail must use a
separately reviewed future sending boundary rather than these transactional identities.

The daily `/api/internal/nutrition-label-ocr/cleanup` cron uses the existing
`CRON_SECRET` and removes expired temporary OCR objects and job rows. Background
recognition starts only from the authenticated job-creation route and receives only the
server-owned job identifier.

The daily `/api/internal/food-images/placement` cron uses the same `CRON_SECRET` and
places up to 30 catalog photos that nobody placed or approved. Without
`ANTHROPIC_API_KEY` it makes no hosted-model call and changes nothing.

The nightly `/api/internal/food-images/readings` cron (06:15 UTC) uses the same
`CRON_SECRET` and reads the Open Food Facts front, nutrition-label and ingredients
photos of products people have looked up, at most 150 photos a day for the whole app.
It shares the Open Food Facts request budget with people's scans and waits 10 seconds
after each lookup that needed a request. Without `ANTHROPIC_API_KEY` it reads nothing.

## Supabase Edge Functions

`supabase/functions/.env.example` lists custom secrets consumed by deployed Edge
Functions. Supabase automatically provides its platform URL and service credentials;
do not duplicate those platform-managed values in the example.

Set custom secrets through the Supabase secret manager. Keep the local mirror in
`supabase/functions/.env.local` when invoking functions locally. The catalog monitor
uses a dedicated cron secret, provider keys, and protected recall-relay credentials.

## Synchronization Workflow

When adding, removing, or rotating an environment variable:

1. Identify the exact consumer before naming the variable.
2. Add the empty name and plain-language purpose only to that consumer's tracked
   example file.
3. Update the ignored local value file used by that consumer, and any macOS Keychain
   copy of the same secret (see [Privileged Local Operations](#privileged-local-operations)).
4. Update Vercel or Supabase only when that deployed runtime consumes the variable.
5. Remove superseded aliases from source, examples, local files, and deployed settings
   after the replacement is confirmed.
6. Run the focused environment/configuration tests and the affected runtime check.
7. Review command output for accidental secret values before sharing logs or committing.

Never add a variable to every environment “just in case.” One concept may intentionally
use different names at a boundary—for example, the local app uses `FDC_API_KEY` while
the catalog-monitor Edge Function uses `USDA_API_KEY`—but that mapping must remain
explicit here and at the adapter boundary.

## Legacy Local File Cleanup

The maintained tools no longer read `.env`, `.env.local`, or
`.env.blendCalcAPI.local`. Older checkouts may still have one or more of these ignored
files. Do not delete them until their key names—not their values—have been compared with
the current owners:

1. Put privileged Supabase and provider values in `.env.moderation.local`, using
   `config/environments/privileged-operations.example.env` as the key-name checklist.
2. Put isolated hosted blendCalcAPI migration values in
   `.env.blendCalcAPI.hosted.local`, using
   `config/environments/blendcalc-api-hosted.example.env` as the checklist.
3. Confirm Vercel owns deployed application values; ignored `.env.vercel.*.local` files
   are inventory snapshots only.
4. Confirm `npm run dev`, `npm run check`, and the intended privileged dry run work
   without the legacy files.
5. Remove only the obsolete ignored files after that comparison. Never copy values into
   a tracked template or command line.

## Ownership Check

Before handoff, verify:

- every manually configured runtime variable appears in exactly the appropriate
  template;
- every example variable has a real consumer or documented platform purpose;
- production-connected 5173, TEST, and Rehearsal launchers construct explicit
  environments without ambient root dotenv layering;
- removed aliases no longer appear in source or deployed configuration;
- no tracked file contains a secret value; and
- local mirrors and deployed settings contain the names required by their consumers.

## Advertising Configuration

Advertising remains off in production unless `BLENDCALC_RUNTIME_ENVIRONMENT=production`,
`BLENDCALC_ADVERTISING_MODE=google` and `BLENDCALC_ADVERTISING_APPROVED=true` are deliberately
configured for both build and runtime. These are private deployment controls, not
browser preferences or permission to activate delivery. A fresh reviewed build is
required because CSP is compiled from the same settings. Defaults in the Vercel example
keep delivery disabled. Public publisher/unit identifiers live in the provider owner;
they are not credentials.

Before activation, apply and verify the additive access migration, publish the approved
privacy notice, complete certified consent/vendor settings, obtain AdSense site
approval, verify commercial hosting, and test the actual provider/CSP behavior. Google
supports nonce-based strict CSP; the app keeps its stricter origin restrictions and
never adds script `unsafe-inline` or general `unsafe-eval`. Unexpected provider domains
remain blocked pending review. Local simulation is not live-provider proof.

TEST defaults to network-free `preview` mode so ordinary routed tests cover placements,
server eligibility and browser refusal. `BLENDCALC_ADVERTISING_MODE=disabled` can disable
those previews for an explicit baseline diagnostic. The hermetic test wrapper passes
only the mode setting; no Google delivery is possible in TEST. Local production-connected
app development, staging and Rehearsal cannot enable Google delivery, regardless of
ambient activation flags. Neither configuration nor a checkout URL grants ad-free
membership.
