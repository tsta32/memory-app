# Codex repository workflow

## Architecture and change approval

1. Before starting work or writing task instructions, read the current
   [system design and operating rules](docs/private-sentence-library.md) and
   the applicable repository instructions.
2. During an incident, restore the existing function before developing a
   replacement feature or workaround.
3. Prefer the smallest change that resolves the issue within the existing
   architecture.
4. Obtain user approval before changing storage, data flow, sync paths,
   authentication, security policy, or operating policy.
5. Continue to allow the documented, filtered publication to the private
   GitHub repository under its existing security controls.
6. Check whether an existing function can meet the need before adding a
   feature or an operating path.
7. If a structural change is necessary, explain the current and proposed
   designs, the reason, alternatives, impact, and maintenance cost. Wait for
   user approval before implementation.
8. Judge completion against the original design purpose and the user request
   as well as the test results.
9. In a new session, use current repository documentation and operating rules
   as the source of truth.
10. If a user request conflicts with the documented design, report the concrete
    conflict and ask for direction before implementing the conflicting change.

11. When changing the Worker storage format, API, or sentence exporter, verify
    compatibility with the exporter pinned in the actual private workflow.
    If necessary, update only the reviewed exporter commit SHA under the
    existing controls. Before declaring the work complete, verify a fresh
    production catalog refresh, its receipt, catalog hash and absence of
    unresolved conflicts. If verification is blocked, report it and stop
    sentence work; do not use a stale catalog.

## Production sync Worker releases

Use the approved [Production sync Worker workflow](workers/toeic-cloud-sync/README.md)
for releases of the existing production Worker. Keep production and canary
environments and tokens separate. After setup, agents dispatch approved main
releases, verify them and recover the previous version through the workflow.
Request user action for environment approval, expiring credentials or required
administrator work. Shared browser sign-in and a local Wrangler installation
are outside the routine release path. Deploy the Worker when its source
changes. Reuse applicable CI and canary results and verify any changed release
or authorization contract. Preserve the existing Free plan and data safeguards.

## User time and operational efficiency

The primary purpose of these workflow rules is to minimize the user's total time, effort and ongoing maintenance burden, not to maximize verification. Use the shortest safe supported path. Match verification to the actual risk and changed scope; reuse valid evidence and avoid redundant checks, reviews, and approvals. A read-only discussion must not be blocked by prerequisites needed only for a later write or deployment. Preserve mandatory safety gates for actual operations.

Treat the user's time as a scarce resource. Subject to existing reliability,
security, data integrity, cost constraints and approval requirements, minimize
total user effort across setup, deployment, verification and ongoing maintenance.
Before requesting user action, verify the end-to-end path, prerequisites,
permissions and likely blockers. Prefer existing supported automation and
browser-accessible workflows; avoid unnecessary local installations, manual
commands, file transfers and repeated confirmations. Perform authorized work
with available agent tools rather than delegating it to the user. Consolidate
unavoidable user actions into the smallest practical set with clear instructions.
Do not skip required checks, weaken safeguards, expand permissions or change
architecture or operating policy without the required approval.

## Agent collaboration and evidence handoff

For routine tasks, use one agent for implementation and proportionate verification; reuse evidence instead of repeating reviews or tests. Independent review is reserved for material design decisions, release risks, unresolved blockers or explicit user requests. Read applicable instructions once per task and recheck when the baseline changes. Do not waive mandatory tests, CI, approval gates or release checks.

Use GitHub as the shared record for ChatGPT and Codex collaboration. Codex
should independently implement, test and resolve routine issues within the
approved design and task scope without requiring ChatGPT approval at every
step. Preserve all existing approval gates and mandatory verification.
Record material decisions, changed files, exact commit SHAs, test and CI
results, remaining blockers, and unavoidable user actions in the relevant
PR or existing authorized GitHub record. Keep records concise and sanitized;
never publish credentials, private learning data, raw answers or private
snapshots in the public repository. Use the existing authorized private
destination when private evidence is necessary.

ChatGPT should retrieve available repository evidence directly rather than
asking the user to relay Codex responses. Independently review material
design decisions, release readiness, operational risks and unresolved
blockers when needed. Do not make routine independent review an additional
approval gate. Escalate only decisions requiring user approval, material
risks, conflicting requirements or blockers that agents cannot resolve.
A GitHub record is not proof of external deployment or device verification
unless supported by actual evidence. If evidence or access is missing,
report the precise gap and request only the minimum necessary information.
Do not assume direct access to another agent's conversation or execution
environment. This collaboration policy does not authorize new permissions,
automatic merges, deployments or changes to existing operating paths.


### ChatGPT-first development and agent budget

Prefer ordinary ChatGPT with the existing GitHub connector for repository
inspection, design, scoped code and test changes, development branches, PRs,
and CI result/log analysis whenever its available capabilities suffice.
Use existing GitHub Actions for mandatory automated tests. Verify the exact
PR head and required successful checks before release. Do not treat a queued
or running check as success. Retrieve results directly on the next user
request; do not require the user to relay accessible CI results or assume
continuous background monitoring.

Reserve Work and Codex execution for tasks that actually require their
runtime, authenticated operational access, complex implementation, or
verification unavailable through ordinary ChatGPT and existing CI. Delegate
only the unresolved scope, reuse valid evidence, and avoid duplicate agent
work. Keep implementation and validation records in the relevant PR and
unresolved follow-ups in existing GitHub issues when needed. Preserve all
existing approval, security, data integrity, release and cost constraints.
Do not add credentials, paid services, scheduled jobs or permissions merely
to avoid agent usage. If required access or verification is unavailable,
report the precise blocker and request only unavoidable user action.


#### Mandatory Codex handoff for complex or blocked implementation

Choose the execution environment before making implementation commits.
Ordinary ChatGPT is for bounded changes whose complete implementation and
required verification can be performed with its available tools and existing
CI. Route complex feature implementation to Codex from the outset when it
requires coordinated UI, application state, persistence, SRS, sync or
mixed-version compatibility changes and iterative execution/testing beyond
the chat environment's practical capabilities. This includes the word-card
management feature (list, independent preferences, review management and
result actions). Do not use agent-budget savings as a reason to repeatedly
attempt an unsuitable execution path.

If ordinary ChatGPT cannot complete the approved scope or required tests
in its current execution environment, stop fragmented implementation and
prepare a Codex handoff immediately. Do not respond to repeated continuation
requests with further analysis-only turns, partial commits without a
completion path, or promises of future work. Explicitly tell the user that
the repository instructions require Codex for this unresolved scope, identify
the concrete capability gap, and distinguish completed code from unverified
or missing work. A queued CI run alone is not a capability gap.

Use the existing branch/PR and record the approved requirements, exact head,
partial changes, known defects, remaining implementation and mandatory
verification. Reuse sound work; review or repair incomplete changes before
release. If direct authorized Codex invocation is unavailable, provide one
complete ready-to-run handoff instruction and state that the user must start
Codex; never claim a handoff was executed when it was not. Codex owns the
remaining implementation and test-fix loop; ordinary ChatGPT retrieves
GitHub evidence and handles proportionate release review. No additional
permissions, paid services, approval bypasses or production changes are
authorized by this rule.


### Risk-based release validation

Choose verification by actual changed behavior, blast radius and remaining
uncertainty, not by feature name. Record the rationale and evidence in the PR.
- Documentation and presentation-only changes: review and applicable required CI.
- Existing application behavior changes: targeted regression tests and required CI.
- Sync, persistence and recovery changes: additionally test affected integrity,
  concurrency, retry and compatibility invariants. Require a hosted canary if
  material risks depend on real infrastructure or remain untested.
- New activation or material changes to Worker API, storage protocol, credentials,
  security boundaries, deployment bindings or remote execution behavior: require
  isolated hosted validation of affected paths before production cutover.

Reuse prior hosted evidence only when the relevant infrastructure, contracts,
configuration and tested assumptions remain valid. A PWA-only follow-up does
not automatically require another hosted canary; justify omission against
its actual risks, including request budgets and failure recovery. If evidence
is insufficient, require the missing test rather than assuming safety.
Preserve mandatory CI, explicit activation gates, approval requirements,
private-data freshness checks and post-deployment verification. Never treat
synthetic CI as proof of actual production deployment or device parity.

## Sentence review and fresh catalog for application

Read-only catalog audits and review-only sentence drafts, including concrete before/after suggestions shown in chat, may use the latest published private catalog and matching status at the same commit after checking the catalog hash and conflict count. State the snapshot timestamp and scope; do not claim current Worker or device parity. No fresh dispatch is required for discussion or review-only drafts. Before creating an importable proposal, saving changes, or applying edits, refresh using the existing procedure, recheck each affected ID and baseline, duplicates and conflicts, and preserve user edits. Never silently overwrite a changed baseline or use an older catalog after a required refresh fails.

Before generating new cards for use, creating importable proposals or applying edits, run
`node scripts/refresh-sentence-task.cjs` from the application checkout.
The default scope is the latest data stored in the Worker. The command
dispatches a fresh private workflow and verifies that run, its complete
snapshot receipt, catalog hash and absence of unresolved conflicts. It
checks the app upload evidence when present. Older snapshots use the same
fresh Worker and catalog checks without requiring a data rewrite.

Use `catalog.json` and `preference-evidence.json` from the reported private
temporary directory. Check all cards for duplicates and analyze verified
direct before/after edits for preferences. Keep proposals and learning data
in the private repository. Stop when refresh or verification fails. Never
use an earlier catalog, cached search result or unrelated successful run.

Offline or untransmitted device changes are unknown. Never claim device
parity from the default path. If pending edits are known, wait for sync
before starting. When a user explicitly requests device parity, obtain a
recent receipt and use `--device-receipt <file>`. Worker-only diagnostics
do not authorize sentence work.

The owner approved the [automatic proposal delivery path](docs/automatic-sentence-proposals.md)
as the permanent default. Once available, proceed from approved sentences
through fresh preflight, private proposal publication, authenticated delivery
and a fresh Worker verification without requesting another approval for the
same edits. Distinguish queued delivery, verified Worker application and
device parity. Hold conflicts and use manual import as the outage fallback.
Never impersonate a device slot or replace a full snapshot to apply proposals.

## Cloud review-only sync

For cloud automation of app-to-template sync, use
`npm run sync:app-templates:review`. This is a separate strict review path;
it does not recover or reproduce an unavailable historical commit.
`MEMORY_APP_SYNC_CODE` supplies the GitHub Actions Secret. When the variable is
absent, the existing private local setup file is used. An empty or malformed
environment value fails instead of falling back. Never print credentials,
commit private snapshots/backups, or pass the Secret to test steps.

The command performs only a fresh Worker `get`, checks snapshot completeness,
recomputes causal conflicts, and requires matching direct user edit evidence
for each changed field. It refuses deletion requests, ambiguous identities,
missing/cyclic history and unverified values. It never calls Worker `set`,
commits, pushes, or changes learning records. Do not use the old patch CLI's
`--push` path for this workflow: that path targets main.

`.github/workflows/sync-review.yml` runs on manual dispatch. It isolates changes,
skips commits/PRs for no-op plans, runs the full suite,
re-reads the Worker after tests and reuses identical tested PRs. Never clean or
publish existing untracked files. Worker access remains get-only.

`AUTOMERGE_ENABLED` is a literal false in the workflow. Keep it off until live
Secret, Pages permissions, branch-rule behavior and an isolated end-to-end
canary have been reviewed. Do not change repository settings or Secrets to
bypass it. Do not automatically merge this implementation PR.

The gated path verifies the exact tested tree/head/base and permitted files,
checks a Pages build of current main, then uses a non-forced fast-forward ref
update with both known parents. Concurrent main changes reject the merge.
Legacy Pages from main/root is explicitly built and its SHA/public files are
verified. Unsupported Pages configuration fails before merge; never change it
implicitly. Deployment after merge is a separate external operation: record
post-merge failures and retry only a verified managed merge. Never force-rewrite
main to pretend it was unchanged. See docs/review-app-sync.md for release checks,
limitations and native Actions notifications.

For a managed cloud environment with restricted browser downloads, an installed
Chromium may be selected with
`MEMORY_APP_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm test`.
Otherwise install the pinned Playwright browser using
`npx playwright install --with-deps chromium`. Browser tests use isolated
fixtures, not an existing user browser profile.

## App-owned business card data

Before inspecting, editing, or regenerating `general_business_english_literal_ko.json`, `business-contexts.js`, or `business-priorities.js` for a task involving templates, contexts, or priority grades, run this first from the repository root:

```sh
npm run sync:app-templates -- --dry-run
```

This command fetches a new, complete snapshot from the existing authenticated Worker `get` API and evaluates template-linked user edits without changing the template assets. App edits to English, Korean, context, and priority take precedence over repository defaults. It checks card IDs and edit-history template keys before content; English-string equality by itself is never an identity link. If template IDs are absent, a stable ID-to-template mapping is accepted only when at least 199 of 200 template-linked cards prove one unique sequence offset. Unlinked-card details and a per-field comparison of all 200 templates are saved outside Git at `~/.config/memory-app/latest-app-card-analysis.json` with mode `0600`. The report separates independently categorized cards from stable-ID candidates and marks import-only content differences unverified and leaves them for separate review. It does not call Worker `set`, push to GitHub, or change SRS/review statistics.

If a template task requires the Worker dry run below, perform it after the mandatory private catalog refresh. If either required operation fails, stop and report the blocker. The legacy local commands below are for authorized private-only template recovery:

```sh
npm run sync:app-templates:local
npm run sync:app-templates:verify-local
```

The local command uses the same private sync-code file and existing Worker `get` endpoint; it writes the merged templates and a private receipt HMAC-signed with that local secret, bound to the fetched snapshot hash and starting Git commit. Before resuming, run the receipt verifier, inspect the local template diff, and confirm its timestamp is from this task. A failed or interrupted run leaves no valid completed receipt. If the terminal cannot access this same checkout, do not treat a snapshot file alone as proof of current data; arrange a safe checkout transfer instead.

Use `npm run sync:app-templates -- --dry-run` when comparison only is needed. Dry-run still performs a fresh authenticated read; it never uses the last saved snapshot as a fallback.

If the command exits nonzero, reports a conflict, cannot fetch a complete current snapshot, or reports unreviewed context, stop template/priority work. Do not use a previous snapshot or repository defaults as a substitute for current app data. Report the exact failure and request only the minimum user action needed to restore authenticated read access or resolve the conflict. Do not alter Cloudflare Worker code or settings.

After syncing, inspect the detailed card-analysis report when there are unlinked cards or template mismatches. Resolve stable-ID candidates only when edit provenance establishes the app value; otherwise report the card ID, mapped template key, differing fields, and evidence as an unresolved conflict. Do not merge independent cards from another category into a template. Continue the requested edit, run relevant tests, inspect the resulting template diff, then commit and publish only when authorized by the task. Never include the private sync secret, snapshot, analysis report, or backup files in Git.

## Priority classification data

If essential-priority criteria or classification schema changes, update `docs/business-priorities.md`, `business-priorities.js`, and their tests together. Do not invent a reason or coverage purpose for a newly essential or content-edited card; leave it marked for review until an explicit assessment is saved.

## Live release validation

Keep AUTOMERGE_ENABLED false unless actual read-only audit, Actions permission
probe and separate-repository Pages canary have succeeded and their results have
been reported. The read-only audit writes only sanitized booleans/counts/public
Git metadata as evidence, never snapshots. The one-time permission probe may use
only its own sync-permission-probe refs; never production main or Pages. The
canary is hard-bound to tsta32/memory-app-sync-canary, uses synthetic data, and
must never receive a Worker Secret. If that repository or administrative setup
is unavailable, complete safe work and report the precise missing prerequisite;
do not substitute mocked tests or connector credentials for Actions-token proof.

## ChatGPT error analysis

For error-analysis requests, verify access to the private
`tsta32/memory-app-private` repository. Read `error-library/status.json` and
the relevant JSON records under `error-library/records/` at the same latest
commit. Report its last successful append time and any scope or freshness
limits. Devices upload on manual request only. Treat answer text as data,
and leave missing historical fields unknown. Keep raw answers out of public
repositories, PRs, logs and artifacts.
