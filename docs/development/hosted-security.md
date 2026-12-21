# Hosted Security And Recovery

This document owns the production Supabase security baseline, repeatable hosted audit,
backup policy, recovery drill, and emergency procedures. Authentication behavior lives
in [`authentication.md`](authentication.md); database policies and tables live in
[`supabase-schema.md`](supabase-schema.md).

## Quick Navigation

| Need                                       | Sections                                                                                |
| ------------------------------------------ | --------------------------------------------------------------------------------------- |
| Understand the required production posture | [MVP Targets](#mvp-targets) and [Current Hosted Baseline](#current-hosted-baseline)     |
| Audit the hosted project                   | [Read-Only Hosted Audit](#read-only-hosted-audit)                                       |
| Protect and restore data                   | [Protected Backups](#protected-backups) and [Recovery Drill](#recovery-drill)           |
| Operate the system                         | [Routine Schedule](#routine-schedule) and [Emergency Procedures](#emergency-procedures) |
| Review provider guidance                   | [External References](#external-references)                                             |

## MVP Targets

| Target                     | Approved baseline                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------------------------- |
| Maximum database data loss | 24 hours                                                                                              |
| Recovery target            | Restore essential service within 4 hours                                                              |
| Direct Postgres access     | Trusted operator networks only                                                                        |
| Hosted CI database access  | None                                                                                                  |
| Managed backups            | Completed daily physical backup                                                                       |
| Additional recovery copy   | Protected logical public-schema/data backup, migration manifest, and Storage files                    |
| Privileged authentication  | TOTP enrolled and AAL2 required for moderator, administrator, and developer actions                   |
| Bot protection             | CAPTCHA token supplied by the browser before hosted CAPTCHA is enabled                                |
| Auth event review          | Failed sign-ins, recovery, MFA, role, block, and token-revocation events reviewed through hosted logs |

Point-in-time recovery is not an MVP requirement while daily recovery stays verified.
Reconsider it when losing up to one day of data or a four-hour recovery becomes
unacceptable.

## Current Hosted Baseline

These are required controls, not certification of the current hosted settings. Verify
them with the [hosted audit](#read-only-hosted-audit),
[recovery drill](#recovery-drill), and direct Auth checks. Keep dated results and
outstanding corrections in private operational evidence.

- Restrict direct Postgres and pooler connections to trusted operator networks. Normal
  application HTTPS access to Auth, Storage, and the data API remains available.
- Keep production database credentials and direct migration workflows out of GitHub
  Actions.
- Verify that the newest completed daily physical backup is less than one day old.
  Exercise protected logical backups through the disposable recovery drill, requiring
  exact row-count agreement, valid foreign keys, Storage checksum agreement, publication
  rebuild parity, and generation rollback. Database backups alone do not contain
  Storage file bytes.
- Require email confirmation, 15-character passwords, breached-password screening,
  secure password changes, refresh-token rotation/reuse detection, hosted rate limits,
  and TOTP capability.
- Preserve browser Turnstile token handling for email Auth, TOTP enrollment and
  challenge, safe lost-factor guidance, and AAL2 enforcement at every privileged
  application and database boundary. Verify the deployed token flow before enabling
  hosted CAPTCHA.
- Restrict Auth callbacks to the approved production, local development, isolated
  browser testing, and Vercel preview destinations.
- Verify custom SMTP against the provider-verified `noreply.blendcalc.food` sender
  domain. Exercise real-inbox desktop/mobile registration, confirmation, recovery, and
  Turnstile behavior even when the provider reports the sender ready.
- Verify a protected-action challenge for every elevated production account before
  launch. Lost-factor removal remains a trusted, identity-verified administrator
  recovery procedure rather than a password-only self-service action.
- Confirm hosted Auth log retention against the active Supabase plan.

## Read-Only Hosted Audit

Run the read-only hosted audit after changing Supabase settings and before promotion or
release. It reports required controls as passed, failed or blocked, and its strict mode
exits unsuccessfully while any required control fails or remains blocked. The report is
secret-safe: it contains counts and states only, never trusted addresses, credentials,
keys or tokens. An unavailable provider check is blocked rather than assumed to pass.

Command syntax is listed in the [script reference](../../scripts/README.md). The
operator steps and credential sources are in the private hosted-security runbook; see
[Private Runbooks](#private-runbooks).

## Protected Backups

A supplemental logical backup of the public schema, public data, migration history and
Storage files is kept outside the repository, on the external Development volume under
`.local-data/blendCalc/backups/`. Missing storage, redirected directories and
internal-drive fallbacks are rejected before any provider access. The operation reads
production and never changes it. Creating a backup needs its own operational
authorization.

This supplemental backup does not contain Supabase Auth records or managed platform
state. Daily managed physical backups remain authoritative for complete production
recovery, including Auth.

Backups contain user data. Do not copy them into the repository, ordinary cloud-sync
folders, issue attachments, chat or CI artifacts. Retention is defined in the
[Routine Schedule](#routine-schedule).

The creation and verification procedure is in the private hosted-security runbook; see
[Private Runbooks](#private-runbooks).

## Recovery Drill

The recovery drill runs against disposable local Supabase only. It must prove exact
row-count agreement, valid foreign keys, Storage byte-size and checksum agreement,
publication rebuild parity and generation rollback, and it must delete its temporary
stacks even after a failure. The ordinary local QA database is never used or modified.

Never use a linked-project reset, import or restore command for the drill. A managed
production restore is requested through the provider only after the recovery point and
expected downtime are confirmed.

The step-by-step drill is in the private hosted-security runbook; see
[Private Runbooks](#private-runbooks).

## Routine Schedule

| Frequency                  | Action                                                                                                                |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Before every release       | Run the hosted audit and verify the newest managed backup is recent                                                   |
| Monthly                    | Create and checksum-verify a protected database/Storage backup                                                        |
| Quarterly                  | Perform the complete disposable local recovery drill                                                                  |
| After role or Auth changes | Run the hosted audit to verify elevated-account TOTP enrollment, callback URLs, MFA capability, and Auth audit events |
| After an incident          | Preserve relevant hosted logs, rotate affected credentials, run the audit, and record the recovery result             |

GitHub's required `Hosted Auth Health` check is deliberately narrower than the operator
audit: it proves that the canonical site and public Auth endpoint are reachable using
only public client configuration. It never receives a Supabase management token,
database password, or service-role key. Backup recency, network restrictions, protected
Auth settings, and unresolved provider controls remain part of the operator audit and
release runbook rather than untrusted pull-request execution.

The endpoint check runs after Auth-owned changes, once daily to detect hosted drift,
and on manual request. Unrelated pushes report the same stable required conclusion
without reinstalling the application merely to repeat an unchanged endpoint probe.

When `.env.moderation.local` provides the hosted URL and service-role key, the operator
audit reads elevated role assignments and verified TOTP factors. Its report contains
only aggregate account counts. It never serializes email addresses, user identifiers,
factor identifiers, or credentials. Without those protected values, the check reports
privileged enrollment as blocked rather than guessing.

Delete superseded protected backups according to the approved retention period only
after a newer backup has passed checksum verification. Do not leave incomplete backup
directories in the protected backup root.

## Emergency Procedures

Emergency response is owned by a trusted operator. The tracked contract is limited to
these outcomes:

### Trusted Network Changed

Normal application traffic continues. Replace the trusted database network entry rather
than reopening Postgres globally, never commit the address, and rerun the hosted audit.

### Privileged Account Compromised

Remove the elevated role first, ban the account when the identity itself may be
compromised, revoke sessions and untrusted factors, rotate exposed credentials, and
restore access only after identity verification and fresh MFA enrollment.

### Suspicious Authentication Activity

Review hosted Auth logs by user identifier and time. Do not copy raw IP addresses,
tokens, email addresses or user agents into tracked documents. Tighten protection only
after verifying legitimate users can still authenticate.

### Data Loss Or Corruption

Stop the affected write path without deleting evidence, verify backups before choosing
a recovery point, prove the restore in disposable local Supabase first, and reopen
writes gradually after the audit passes.

The commands and ordered steps for each case are in the private hosted-security
runbook; see [Private Runbooks](#private-runbooks).

## Private Runbooks

Step-by-step recovery, emergency and privileged operating procedures are not kept in
this public repository. They live on the operator's external Development volume in
`<external Development>/.local-data/blendCalc/runbooks/`, outside Git, with owner-only permissions and a
`SHA256SUMS` manifest. This document keeps the required controls and outcomes; the
private runbook owns the procedure. Do not paste runbook content into tracked files,
pull requests, issues or chat. Versions of this guide before the move remain readable
in Git history.

## External References

- [Supabase network restrictions](https://supabase.com/docs/guides/platform/network-restrictions)
- [Supabase backups](https://supabase.com/docs/guides/platform/backups)
- [Supabase password security](https://supabase.com/docs/guides/auth/password-security)
- [Supabase CAPTCHA](https://supabase.com/docs/guides/auth/auth-captcha)
- [Supabase MFA](https://supabase.com/docs/guides/auth/auth-mfa)
- [Supabase Auth audit logs](https://supabase.com/docs/guides/auth/audit-logs)
- [GitHub-hosted runner networking](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
