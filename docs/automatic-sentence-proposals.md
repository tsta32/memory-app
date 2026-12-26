# Automatic sentence proposals

## Approved operating path

The owner approved the authenticated mailbox, Worker API and storage keys,
PWA delivery, and the minimal private workflow changes as a permanent default
for approved sentence work. One approval of the proposed sentences is enough
to generate, queue, and verify them. Keep the existing manual Settings import
available during an outage.

1. Run `node scripts/refresh-sentence-task.cjs` and retain the current verified run ID.
2. Validate the IDs, old values and duplicates against that catalog. Save the
   approved proposal in the existing private repository.
3. Dispatch the private `Publish approved sentence proposal` workflow with the
   private commit SHA, proposal file path and current catalog run ID. The
   publisher verifies freshness, hash, count, completeness and absence of
   conflicts, then sends the immutable proposal. An already-applied proposal
   does not create a new delivery.
4. An updated enrolled PWA discovers proposals during normal foreground sync.
   Under the existing browser lock it verifies current data and the content
   hash, compares old values, skips conflicts and prepares approved entries
   through the shared importer. The owning device commits changes through the
   existing delta transport. Its study records, tombstones and non-proposal
   data stay in the established merge model.
5. Run a fresh private catalog refresh after the device has synced and verify
   each intended value and addition by stable identity. A queue receipt
   proves only delivery to the mailbox. If no eligible device has run,
   report pending delivery. Report device parity separately.

Do not recreate deleted cards or resolve new conflicts by guessing. A
baseline that has changed since approval or an identity conflict blocks the
affected entry. Automatic delivery can use existing chapters and unassigned
categories. A new chapter requires the manual fallback because two offline
devices can independently allocate the same numeric chapter ID. Later offline edits participate in the existing causal
conflict handling. The default remote verification cannot identify local edits
that have not been sent.

## Word grade delivery

Save approved grades as `memory-library/word-quiz-grades-YYYYMMDD-N.json`
on the private repository's approved publication branch before dispatch.
Each delivery uses the existing word grade document with an immutable
`at` timestamp in Unix milliseconds, up to 100 entries, and the 32 KiB
request limit. Keep the original timestamp when retrying. The publisher
validates the current Worker snapshot against the fresh catalog receipt.
The PWA applies entries with matching source hashes and grade baselines,
skips newer or conflicting edits, and uses the same immutable event IDs
on both devices. Use a fresh Worker read to verify every requested grade.
Older clients do not receive these batches. Manual grade import is still available.

## Japanese expression delivery

The [Japanese expression quiz](japanese-expression-quiz.md) uses the same
private publisher, authentication, queue, request limit and verification.
Compatible clients advertise the Japanese capability; older clients never
receive these batches. Update the reviewed publisher pin after the required
isolated hosted validation and production release. Approved Japanese replacements
use the separate japanese-corrections capability, deterministic new IDs and the
same private publisher, as described in the Japanese design. Verify the linked
replacement and retired baseline in a fresh private catalog; preserve old attempts.

## API and budget

The existing sync credential authenticates the mailbox. The private publisher
uses the existing Actions Secret and its workflow has read-only repository
permissions. Browser listing and reading require the enrolled device and
generation. Browser-origin requests cannot publish. A nonbrowser caller that
possesses the sync credential already has the corresponding sync authority.
No private GitHub credential is placed in the PWA.

Mailbox keys are scoped by sync profile and generation, with the SHA-256
of the canonical delivery as the suffix. Each delivery expires after seven
days. The serialized private publishing workflow uses a queue limit of eight
items and a 32 KiB request limit. Listing is bounded, and the PWA checks at
most once per five minutes of eligible foreground time, except after a
successful write. Cached contents are checked by hash, while unchanged
snapshots with the same listing need no additional proposal re-read. Empty
list checks cost one profile read and one KV list operation each. At
continuously eligible polling that is up to 288 such checks per device per
day before normal sync and active-delivery costs. Measure account headroom
before activation. No new service, scheduled workflow or paid SKU is needed.
The publisher is rate limited by the existing KV handling and serialized in
Actions. Parallel out-of-band publishers can race the advisory queue capacity
check, so don't bypass the private workflow.

## Release and recovery

Test the Worker and PWA on an isolated endpoint and KV binding. Confirm the
approved account, quota and existing Worker/KV bindings before cutover.
For initial activation, roll out the compatible PWA and Worker with the mailbox flag off.
For updates to the active Worker, use the [production release workflow](../workers/toeic-cloud-sync/README.md). Install
`docs/examples/private-sentence-publish.yml` as
`.github/workflows/private-sentence-publish.yml` in the private repository,
pinning its public checkout to the reviewed full commit. Set the existing
Worker's `SENTENCE_PROPOSALS_ENABLED` environment variable to `true` only
after the isolated check. No migration of the two delta slots is required.
Verify the approved initial proposal with a fresh catalog and keep it private.
If activation must be rolled back, turn off the mailbox flag and stop
publishing. Retain approved proposal files privately and allow normal device
sync to continue. The existing manual importer can still be used.

Initial activation requires synthetic Worker and browser fixtures, deployment
access and an isolated hosted canary before operating against the existing
profile. For subsequent changes, apply the risk-based release validation
rules in [AGENTS.md](../AGENTS.md). Reuse valid hosted evidence for unchanged
remote contracts and infrastructure; repeat hosted validation when the change
invalidates that evidence or introduces material remote-only risks. Preserve
required CI, integrity checks and post-deployment verification.
