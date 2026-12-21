# blendCalc Documentation

Use this index when changing or operating blendCalc. Choose your task below, then read
the guide that owns that subject. Each subject has one owner; supporting documents link
to that owner instead of repeating its content. For everyday app help, use the
[User Guide](../user/README.md).

## Quick Navigation

| Task                          | Reference                                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------- |
| Set up the project            | [Install and run locally](../../README.md#start-developing) · [Environments](#development-environments) |
| Find a command or source file | [Command guide](#command-guide) · [Repository map](#repository-map)                                     |
| Plan a change                 | [Start here](#start-here) · [UI and behavior](#development-and-product-contracts)                       |
| Review data or operations     | [Catalog and API](#data-catalog-and-api) · [Accounts and operations](#accounts-security-and-operations) |
| Update a guide                | [Documentation maintenance](#documentation-maintenance)                                                 |

## Start Here

| If you are...                            | Read first                                                                                                                                                                              |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Starting any change                      | Create or enter its dedicated [feature branch](project-structure.md#feature-branches), read [Development Rules](dev-rules/dev-rules.md), then read the matching subject documents below |
| Adding or moving files                   | [Project Structure](project-structure.md)                                                                                                                                               |
| Changing UI or behavior                  | [Style Guide](style-guide.md), [UI Functionality](ui-functionality.md), and the matching view contract                                                                                  |
| Changing durable data                    | [Data Architecture](data-architecture.md), [Supabase Schema](supabase-schema.md), and [Database Testing](database-testing.md)                                                           |
| Changing food, catalog, or provider data | [Shared Product Catalog](shared-product-catalog.md), [Source Data Inventory](api-structures/source-data-inventory.md), and [Data Source Licensing](data-source-licensing.md)            |
| Changing blendCalcAPI v1                 | [blendCalcAPI](blendCalcAPI/README.md), [Catalog Field Lineage](blendCalcAPI/catalog-field-lineage.md), OpenAPI, and versioned TypeScript contracts                                     |
| Adding or changing tests                 | [Testing Strategy](testing.md) plus the browser or database guide when applicable                                                                                                       |
| Changing environment values              | [Environment Configuration](environment.md)                                                                                                                                             |
| Adding or running automated QA           | [Testing Strategy](testing.md), plus the browser or database guide when applicable                                                                                                      |

## Authority

Use the most direct source of truth for the question being answered:

1. **Executable contracts** own what the application can actually run: migrations and
   generated database types, route and API types, OpenAPI, `package.json`, and source
   code.
2. **Development Rules** own mandatory engineering requirements and the change
   lifecycle.
3. **The subject document** owns the maintained explanation of one domain.
4. **The Development Rules Audit** owns the repeatable audit procedure, but not an
   active findings list.

If implementation and documentation disagree, do not invent a compromise. Verify the
intended contract, then update the owning source and its maintained explanation together.

## Development And Product Contracts

| Document                                                                            | Responsibility                                                                                                 |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [Development Rules](dev-rules/dev-rules.md)                                         | Mandatory workflow, safety, quality, naming, styling, database, API, testing, documentation, and handoff rules |
| [Development Rules Audit](dev-rules/dev-rules-audit.md)                             | Repeatable audit method; not a second backlog                                                                  |
| [Project Structure](project-structure.md)                                           | File, folder, component, route, test, script, and documentation ownership                                      |
| [Style Guide](style-guide.md)                                                       | Ingredients-derived visual language, semantic tokens, responsive behavior, motion, and component presentation  |
| [UI Functionality](ui-functionality.md)                                             | Short index for view and shared-flow behavior contracts                                                        |
| [App Shell And Authentication UI](ui-functionality/app-shell-and-authentication.md) | Navigation shell, authentication screens, error pages, and guided-tour behavior                                |
| [Ingredients UI](ui-functionality/ingredients.md)                                   | Fridge, Shopping List, search, manual entry, barcode, nutrition details, and ingredient overlays               |
| [Mix UI](ui-functionality/mix.md)                                                   | Mix composition, goals, selected foods, warnings, suggestions, and reorganization                              |
| [Saved Recipes UI](ui-functionality/saved-recipes.md)                               | Recipe search, sort, disclosure, load, share, and delete behavior                                              |
| [Profile UI](ui-functionality/profile.md)                                           | Profile overview, appearance, details, food preferences, tutorial, and elevated actions                        |
| [Moderation UI](ui-functionality/moderation.md)                                     | Moderator routes, review surfaces, and privileged interaction behavior                                         |

## Data, Catalog, And API

| Document                                                         | Responsibility                                                                                                     |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| [Data Architecture](data-architecture.md)                        | Runtime reads, writes, caching, browser state, server boundaries, source intake, analytics, and durable-data rules |
| [Supabase Schema](supabase-schema.md)                            | Navigable map of tables, columns, relationships, functions, policies, and Storage                                  |
| [Shared Product Catalog](shared-product-catalog.md)              | Product intake, observations, canonical fields, revisions, verification, moderation, and publication lifecycle     |
| [Normalized Food Nutrients](normalized-food-nutrients.md)        | Nutrient normalization, synchronization, read semantics, and query examples                                        |
| [Barcode Scanning](barcode-scanning.md)                          | Supported codes, scanner behavior, scan privacy, and native-scanner direction                                      |
| [Data Source Licensing](data-source-licensing.md)                | Source-specific licence, attribution, storage, rendering, and redistribution requirements                          |
| [Source Data Inventory](api-structures/source-data-inventory.md) | Provider capabilities, preserved fields, and intake ownership                                                      |
| [Catalog Field Lineage](blendCalcAPI/catalog-field-lineage.md)   | blendCalcAPI v1 field population, publication readiness, and public lineage                                        |
| [blendCalcAPI](blendCalcAPI/README.md)                           | blendCalcAPI v1 status and endpoints plus generated provider-reference guidance                                    |
| [Public blendCalcAPI Release](blendCalcAPI/public-release.md)    | Terms-review packet, approval evidence, release requirements, and public-access procedure                          |

## Accounts, Security, And Operations

| Document                                                      | Responsibility                                                                                                                      |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| [Authentication](authentication.md)                           | Origins, callbacks, OAuth, password policy, MFA, Auth configuration, and verification                                               |
| [Hosted Security](hosted-security.md)                         | Production network controls, backups, recovery drills, hosted Auth baseline, incident outcomes, and where the private runbooks live |
| [User Profiles](user-profiles.md)                             | Profile identity, appearance, avatars, privacy, and food-preference persistence                                                     |
| [Moderation](moderation.md)                                   | Roles, account controls, review workflows, notifications, and privileged boundaries                                                 |
| [Versioning](versioning.md)                                   | Independent app, API, build, schema, catalog, image-placement, and browser-state versions                                           |
| [Environment Configuration](environment.md)                   | Local, test, Vercel, privileged-operation, and Edge Function variable ownership                                                     |
| [Rehearsal environment](environment.md#rehearsal-environment) | BlendCalc-owned configuration, source authorization, refresh, identity, and application proof                                       |
| [Google Discovery Strategy](google-discovery-strategy.md)     | Google Search, Discover, and Play eligibility, quality, measurement, and experiment order                                           |

## Testing

| Document                                | Responsibility                                                                           |
| --------------------------------------- | ---------------------------------------------------------------------------------------- |
| [Testing Strategy](testing.md)          | Test ownership, execution stages, parallelism, and efficient verification                |
| [Browser Testing](browser-testing.md)   | Playwright projects, authenticated setup, visual snapshots, and browser-test conventions |
| [Database Testing](database-testing.md) | Disposable local Supabase, seeded personas, safety boundaries, and pgTAP workflows       |

## Development Environments

[Install the dependencies](../../README.md#start-developing) before choosing a target.
Use the [environment guide](environment.md) to configure it. Get TEST credentials
from local services. Never copy production credentials into TEST, commit secrets or
give a server secret a public prefix such as `PUBLIC_` or `VITE_`.

| Environment                                    | Use and setup                                                                                                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| TEST · port `5174`                             | Disposable local data and Quick QA login. Follow [Database Testing](database-testing.md) before `npm run dev:test`.                      |
| Rehearsal · port `5175`                        | Persistent local sandbox. Follow the [Rehearsal environment](environment.md#rehearsal-environment) setup and source-access requirements. |
| Production-connected development · port `5173` | Real hosted accounts and data. Use only with the owner-only reviewed environment in [Environment Configuration](environment.md).         |
| Documentation · port `4178`                    | Run `npm run docs` without app credentials or a database.                                                                                |

Use the [authentication guide](authentication.md) for hosted sign-in and the
[schema guide](supabase-schema.md#catalog-monitoring-and-food-safety) for scheduled
catalog monitoring. For device builds, see [Native application](environment.md#native-application).

## Command Guide

`package.json` owns executable commands. Start with these routine entry points, then
follow the task-specific guide before running database or privileged operations.

### Development And Verification

| Command                              | Purpose                                                                                       |
| ------------------------------------ | --------------------------------------------------------------------------------------------- |
| `npm run dev:test`                   | Start the isolated TEST application after local setup.                                        |
| `npm run docs -- [dev\|build\|test]` | Preview, build, or test the documentation site.                                               |
| `npm run check`                      | Run TypeScript and Svelte diagnostics.                                                        |
| `npm run lint`                       | Check TypeScript, Svelte, and SCSS.                                                           |
| `npm run test:focused -- <path>`     | Run the Vitest coverage for a selected file or directory.                                     |
| `npm run test:affected`              | Run Vitest coverage affected by the branch and working tree, plus every `tests/config` guard. |
| `npm run build`                      | Create the production application build.                                                      |
| `npm run format -- <paths...>`       | Format selected source or documentation files.                                                |
| `npm run cleanup [-- --write]`       | Preview, or remove, local leftovers from finished work.                                       |

Use [Testing Strategy](testing.md) to select checks and
[Browser Testing](browser-testing.md) for browser coverage. Release
profiles and their evidence requirements stay in those guides.

### Database And QA

Read [Database Testing](database-testing.md) for local services,
fixtures, resets, and verification. [Repository Scripts](../../scripts/README.md#linked-migration-delivery)
owns linked migration execution. Never reset a linked or production database. Real
migration pushes require the exact reviewed migration source on remote `main`.

Local Supabase generated inputs and CLI state live separately from hosted links in
the primary checkout's ignored `.cache/local-supabase/<project-id>/`. Preserve project
IDs, ports, and persistent volumes. Edit the canonical configuration. Local services
regenerate their own files.

### Data, Catalog, And Operations

Use [Repository Scripts](../../scripts/README.md) for imports, audits, backfills, native
commands, privileged actions, and release helpers. Read each executable's target and
write behavior before running it. A preview or dry run does not authorize a write.

## Repository Map

| Path                   | Responsibility                                                       |
| ---------------------- | -------------------------------------------------------------------- |
| `src/routes/`          | SvelteKit pages, layouts, endpoints, and route orchestration         |
| `src/lib/components/`  | Reusable and feature-owned UI components                             |
| `src/lib/utils/`       | Pure, browser-safe domain logic                                      |
| `src/lib/server/`      | Server-only persistence, policy, and external-source orchestration   |
| `src/styles/`          | App-wide semantic themes and design tokens                           |
| `supabase/migrations/` | Immutable migration history and forward-only schema changes          |
| `tests/`               | Vitest, Playwright, architecture, route, and database tests          |
| `scripts/`             | Audits, imports, seeds, backfills, QA data, and protected operations |
| `mobile/web/`          | Bundled local bootstrap for the native application shells            |
| `ios/` and `android/`  | Capacitor-managed native Xcode and Gradle projects                   |
| `capacitor.config.ts`  | Shared native application identifier and secure webview config       |
| `docs/user/`           | Product-facing help and feature guidance                             |
| `docs/development/`    | Tracked engineering rules, contracts, architecture, and operations   |

[Project Structure](project-structure.md) owns exact file placement and
naming. [Data Architecture](data-architecture.md) owns read, write,
cache, and external source boundaries.

## Documentation Maintenance

The [documentation site guide](documentation-site.md) explains local preview, centralized
page metadata, link checks and static hosting. Its presentation does not replace any
subject owner listed here.

When a subject changes:

1. Update the implementation or executable contract that owns the behavior.
2. Update the one document that explains that subject.
3. Replace duplicate explanations elsewhere with a link and only the local context
   needed by that file.
4. Keep schema, API, provider, command, QA, and policy details out of unrelated docs.
5. Remove superseded instructions instead of keeping contradictory history in active
   documentation.
6. Keep private credentials, private user data, temporary output, and personal workflow
   material out of tracked documentation.

Long documents should split only when their sections have genuinely independent owners.
An established parent path should remain as the short index for any child documents.

## Readability Standard

- Start every document with a plain-language purpose and ownership boundary.
- Give maintained documents of roughly 150 lines or more a compact navigation table
  near the top. Link to meaningful sections, not every heading.
- Use real Markdown headings for independently searchable topics so editor outlines and
  rendered page navigation remain useful.
- Use tables for directories, commands, comparisons, status summaries, and long sets of
  related links. Keep procedural steps as ordered lists and requirements as short
  bullets.
- Prefer direct, human wording. Define an acronym at first use when its meaning is not
  obvious from the surrounding domain.
- Keep dynamic counts, temporary status, private workflow, and completion history out
  of tracked subject guides unless that exact state is part of the durable contract.
- Remove stale instructions instead of labeling them as legacy unless compatibility
  still exists and readers must understand it.
