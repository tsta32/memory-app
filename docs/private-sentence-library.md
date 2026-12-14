# Private sentence library

The PWA keeps the existing Worker as the shared device store. Open the PWA with
the same sync code on both devices. Before switching, check **설정 → 동기화 진단**
for the last successful sync and wait for pending changes to save. The PWA
refreshes on launch, when returning to the foreground, and periodically while
idle. An active study session or open editor postpones refresh. Offline edits
are saved locally and retried with backoff.

The application repository is public. Keep the sentence catalog and proposals
in a separate **private** GitHub repository. Give access only to the people and
connectors that need the sentences. Keep its visibility private as old Git
commits can contain earlier sentences and corrections. Check text and category
names for personal details before enabling export. The exporter omits learner
profile metadata and rejects known credentials, but cannot identify personal
details typed into arbitrary sentence text.

## System design and operating policy

The system gives the learner one study profile across iPhone and Chromebook
and gives ChatGPT and Codex a fresh view of the cards before changes are prepared for import or applied, while allowing review-only work from a verified published catalog. The device-to-device sync and the on-demand sentence catalog serve
different purposes and share the same Worker source.

- **PWA and Worker.** Devices persist local study data and sync with the
  Cloudflare Worker using the same existing sync code. An enrolled delta
  profile stores two device slots in the existing KV namespace. The app
  restores manifests and hash-verified blocks, merges card identities,
  causal edits and tombstones, and retains study progress. See
  [the delta protocol](../workers/toeic-cloud-sync/DELTA-SYNC.md).
- **On-demand sentence tasks.** Refresh the private catalog through the
  existing dispatch-only workflow. Its pinned exporter uses the existing
  Actions secret for a read-only Worker request. The delta-aware exporter
  reads `/compact`, reconstructs the two slots using the app's merge code,
  and validates completeness. The refresh helper verifies the exact dispatch,
  published receipt and catalog bytes, then checks conflicts and upload
  evidence. Compare the full catalog for duplicates and use verified direct
  edits for expression preferences. Use the existing PWA proposal import
  to apply approved changes, then let normal device sync propagate them.
- **Public and private GitHub.** The public repository contains app code,
  public templates, synthetic tests and documentation. The private repository
  may contain the filtered sentence catalog, necessary edit history,
  verification metadata and approved proposals. Sync codes, tokens, full
  snapshots and unnecessary study history stay outside both repositories.
  Verify private destination and use scoped credentials and the existing
  secret bindings. Keep temporary private material access-restricted.
- **Operating cadence.** Refresh the catalog for new cards for use, importable proposals and edits; read-only audits and review-only drafts may use a verified published snapshot. Device sync remains
  independent of GitHub catalog refresh. Preserve existing edits, study and
  review history, and deletion records. Keep untransmitted device changes
  outside any Worker-only freshness claim.
- **Approvals.** Before changing architecture or policy, record the current
  and proposed flows, reason, alternatives, impact and maintenance cost.
  Wait for explicit user approval for changes to storage, data paths,
  authentication, security or operating policy.

### User time and operational efficiency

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

### Agent collaboration and evidence handoff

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

### Production Worker deployment

The approved [GitHub Actions release](../workers/toeic-cloud-sync/README.md)
deploys the existing sync Worker from tested main. Its protected production
environment uses a Worker-scoped account token, separate from the canary.
After setup, the agent handles dispatch, verification and recovery. User
action is reserved for release approval, credential expiry and administrator
tasks. The workflow preserves the active binding and compatibility settings
and uses the existing Free plan. PWA-only releases need no Worker deployment.
Reuse current evidence for unchanged contracts and verify new authorization
and deployment behavior before relying on it.

### Exporter compatibility and release checks

When changing the Worker storage format, API, or sentence exporter, inspect
the actual private workflow's pinned exporter and verify compatibility.
If needed, update only the reviewed commit SHA while preserving existing
Secrets, permissions and dispatch conditions. Verify a fresh production
catalog refresh, its receipt, catalog hash and absence of unresolved
conflicts before declaring completion. If blocked, report the failure and
stop sentence work rather than using a stale catalog.

### Implemented paths and limits

The existing sentence exporter supports the legacy response shape and
compact or delta profiles through `/compact`. The older template CLI, template
review planner and live audit use the legacy root reader. An active delta
profile can return HTTP 409 to those callers. A root response with
`data: null` cannot establish current profile contents. Investigate the
configured reader and credential source before proposing secret changes or
starting sentence work. Keep sentence requests on the established private
catalog path.

Device parity is available through the existing receipt flow. The PWA can
request a catalog refresh via the existing relay. Its button first flushes
pending device changes, so it is a normal operational action rather than a
read-only diagnostic. The PWA can receive proposals via the approved authenticated Worker mailbox
when enabled. It uses no private GitHub token. Manual import remains available. Pending offline edits remain
unverified. See the delta protocol notes for KV consistency limitations.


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


## Optional quiz voice answer

The approved draft keeps quiz grading and study records in the PWA. Its
separate pronunciation Worker takes a short WAV recording and the English
reference sentence. It asks Azure first for ordinary English recognition
without a reference, then for basic pronunciation assessment against the
reference. Only the ordinary transcript reaches the existing quiz grader.
A mismatch remains uncommitted until the learner chooses a verdict. Scores
and recordings are temporary. Neither the approved voice path nor the
normal quiz needs any change to device sync, catalog refresh, or saved schema.

The voice Worker implementation and test fixtures are in source. Production
activation requires a reviewed HTTPS origin, dedicated free-tier resource,
separate access key distribution and device verification. See the
[voice deployment checklist](../workers/pronunciation/README.md).

## One-time GitHub setup

1. Create a private repository with a default branch. Copy
   [private-sentence-library.yml](examples/private-sentence-library.yml) into its
   `.github/workflows/private-sentence-library.yml`.
2. Pin the exporter to a full, reviewed commit SHA from the application
   repository. The existing production private workflow uses a literal checkout
   `ref`; the example workflow uses the `MEMORY_APP_EXPORTER_REF` variable for
   new setups. Do not add a variable or change the existing pin mechanism
   merely to match the example. Set the Actions secret
   `MEMORY_APP_SYNC_CODE` privately. Give that workflow permission to write
   contents of the private repository. If branch rules require a PR, run the
   local command below in a private branch and open a private PR.
3. Keep the workflow dispatch-only. It reads Worker data and verifies the
   private destination before publishing the filtered catalog.
4. Connect the private repository to ChatGPT's GitHub connection and give Codex
   authorized read access. Confirm that both can read the two files below.

## Before creating importable proposals, new cards for use or applying edits

Read-only catalog audits and review-only sentence drafts, including concrete before/after suggestions shown in chat, may use the latest published private catalog and matching status at the same commit after checking the catalog hash and conflict count. State the snapshot timestamp and scope; do not claim current Worker or device parity. No fresh dispatch is required for discussion or review-only drafts. Before creating an importable proposal, saving changes, or applying edits, refresh using the existing procedure, recheck each affected ID and baseline, duplicates and conflicts, and preserve user edits. Never silently overwrite a changed baseline or use an older catalog after a required refresh fails.

On the device with the latest edits, open Settings → Sync diagnostics and run
the device–Worker data match check. Copy its receipt into a private temporary
file. The receipt carries only a hash, schema versions and timestamps.
Run `node scripts/refresh-sentence-task.cjs --device-receipt <file>` from the application checkout
using GitHub credentials with Actions write and private contents read access.
The workflow reuses the existing Worker secret. The helper waits for the
exact run and verifies the published receipt and catalog hash at one private
commit. Stop the sentence task on failure. Earlier catalogs cannot be used.

The standard GitHub app in ChatGPT offers read access. For dispatch from chat,
use Codex, or configure the GitHub Enterprise app template where available.
A private GPT Action can also call the GitHub API directly with scoped
credentials. These options require setup and may ask for user approval.

### Default scope for sentence tasks

Run `node scripts/refresh-sentence-task.cjs` with no arguments. This verifies
the latest uploaded Worker snapshot and analyzes direct before/after edits
into a protected temporary `preference-evidence.json` file. It does not need
a manually copied device receipt. A normal app upload includes a versioned
hash and client upload time with no extra Worker requests. The export rejects
invalid evidence; a complete older snapshot without evidence is accepted only
after the same fresh Worker read and catalog verification.

Offline pending edits remain unknown. For device parity, use the separate
`--device-receipt <file>` procedure. If pending edits are known, wait for sync.

## Files to reference

- `memory-library/status.json` records the last successful Worker fetch as
  `checkedAt`, the catalog SHA-256, the count, and the workflow run identity.
  For operations requiring refresh, use the receipt from the current run; for review-only work use the matching published status.
- `memory-library/catalog.json` lists active linked and independent cards.
  Each contains a stable `id`, English `en`, Korean `ko`, `context`,
  `priority`, `category`, and optionally a public `templateKey`.
  Use the entire list for duplicate checks. In `history`, use
  `userEdited: true` and `beforeKnown: true` for before/after preference
  analysis. Delta snapshots retain current causal edit heads. A head without
  an explicit earlier value can show the user's current edit but cannot prove
  a before/after preference. Keep unknown baselines and automated changes out of that
  analysis. Conflicting variants can appear in history and do not prove a
  preference. The current card value is the app's current projection.
  Device IDs, full card snapshots, review timing, answer history, statistics,
  settings, and credentials are outside the export schema.

## Proposals from ChatGPT or Codex

Keep proposed sentences in the private repository, for example
`memory-library/proposals.json`. Use the current catalog as the proposal
baseline. In the PWA choose **설정 → 비공개 문장 변경 가져오기**, select the file,
and review any conflict in Settings. Import on one device and allow it to
sync before switching. The public PWA has no GitHub credential and cannot
pull the private repository automatically.

The update schema uses `id`, `before`, and `after`. For an addition, use `before: null` and supply the new English and Korean fields in `after`.

Use a fresh UUID for each proposed addition and reuse it for retries. Include
only changed fields in an update, with both the old and proposed values.
Supported fields are `en`, `ko`, `context`, `priority`, and `category`.
An empty category means unassigned. Import does not delete cards or include
any study data. It suppresses duplicate normalized English and preserves
existing IDs and schedules. If a current app value and proposal both changed
from the baseline, Settings shows both variants for manual resolution.

The [automatic proposal workflow](automatic-sentence-proposals.md) is the
approved default after activation. Use the mailbox and a verified Worker
read to close a sentence task.

## Sentence-based word quiz

The [word quiz design](word-quiz.md) describes the independent
learning records, range metadata and compatibility gates. Actual word
ranges remain private and are derived only after a verified catalog refresh.

## Backup and remaining limits

Before changing devices or applying a large batch, download an encrypted or
device-protected backup via **설정 → 데이터 백업 / 복원**. Keep it separately
from GitHub. Restore from that screen only after confirming the backup date
and taking a new backup. Use local-only mode to inspect an older backup
before reconnecting it to a shared Worker profile.

The legacy path replaces snapshots through get/set. The delta path uses
slot manifests and hash-verified blocks. Cloudflare KV does not guarantee
atomic multi-device writes. The approved path delegates proposal application to the enrolled device
under its normal lock and uses the same causal merge. Cloudflare KV does not
provide a compare-and-set transaction for a separate writer.
