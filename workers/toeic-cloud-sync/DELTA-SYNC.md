# Incremental synchronization trial

The delta protocol is opt-in through the profile configuration. Existing
profiles retain compact snapshot sync. A delta profile rejects the older
application's write routes. Keep the existing Worker and KV namespace.

Each device publishes one ordered manifest for a complete, recoverable view
of its replica. Hashes identify immutable UTF-8 blocks shared across both
replicas. Cards and their field-version heads are split into stable buckets.
A normal edit uploads only the changed rows in a bucket overlay. When an
overlay grows past eight rows or costs more than the bucket, the client
checkpoints that bucket into new base blocks and drops the old overlay. Logical storage entries other than
cards have separate blocks. Byte pieces are at most 16 KiB, including for
initial import, a large individual field or bulk edits. A manifest is capped
at 64 KiB. The application transfers changed blocks and the manifest. The
existing merge logic takes fully reconstructed replicas and continues to
handle study versions, tombstones and conflicts.

The reference set published after every save is that replica's latest
checkpoint. It replaces its previous reference set. No event replay or
global epoch rollover is needed after bulk edits or offline returns. Workers
validate block digests, write identity, generation and sequence. Readers
validate hashes and complete reconstruction before applying a snapshot.
A manifest may be visible before a referenced block in eventually consistent
KV. Readers stop and retry rather than applying a partial replica. Same-slot
serialization still relies on client Web Locks and unique enrolled device
identities, since KV does not provide compare-and-swap.

## Test deployment

Use the generated, hostname-bound canary entry module with the existing
canary Worker and synthetic KV binding. The separate test runner covers 386,
500, 1000, 2000 and 5000 cards. It labels log URLs with run and stage. The
useful CPU samples are both block and manifest requests during study-save,
offline-return and bulk-checkpoint. First load and cold cache generate more
individual requests. Record the maximum and over-limit count, including
near-limit manifests, and account for the account's existing KV write quota.
Local workerd results are not evidence of production Cloudflare CPU headroom.

## Activation and cleanup

After deployment approval, build a private bundle with
`node scripts/prepare-delta-sync.cjs SOURCE NEW_PRIVATE_DIRECTORY ID1 ID2`.
Use the existing preflight receipts, full backups from both devices (including
IndexedDB), migration hash match and stopped legacy writes. Provision the
immutable blocks at `delta:<code>:<generation>:block:<hash>`, then the two
`delta:<code>:<generation>:slot:<index>` manifests with KV metadata
`{"sequence":0}`. Verify reconstruction and hashes before activating the
profile through the `compact:<code>` configuration key, written last. Retain the
original snapshot and the generated private bundle.

Current manifests contain only current references. Old immutable blocks stay
in KV until separately reviewed cleanup. To plan physical reclamation, stop both
devices, set the profile's `paused` flag, wait for propagation and export both
stable manifests and all block names. Keep the backup private. Run
`scripts/plan-delta-prune.cjs` against the paused configuration, both
manifest exports, the block inventory (JSON array of hashes) and the exported
block directory. It reconstructs and verifies each live view and lists
unreferenced candidates. Check current sequences and hashes again before
any deletion, keep a recovery backup, then remove only the validated candidates
while writes remain paused. The planner never deletes KV data. Scheduled or
automatic reclamation is outside this trial.

Rollback requires pausing devices and exporting both newest replicas and local
backups first. A legacy snapshot alone cannot carry forward later study or
card edits. Restore or reconcile the latest state before reopening the older
write path.

## Quota and retry before production

The existing foreground sync timer checks every 20 seconds. Hidden tabs and
active study sessions skip polling. Each manifest check reads the profile and
two slot manifests from KV. Content-addressed blocks are cached in memory and
in browser Cache Storage between reloads. Hashes are checked before use. An
evicted or corrupt cache entry is fetched again by its hash and checked before
use. The cache is derived data and stays out of application backups.

Budget per account, with two devices and H total eligible device-hours:
approximately `540 × H` KV reads for polling, plus startup, foreground,
retries and explicit refresh. Two devices at eight eligible hours each
generate 8,640 baseline reads, and two continuously eligible devices generate
25,920. Add two KV reads per uncached block fetch (profile and block). An
ordinary save with one new block needs about seven reads including its
manifest check and two writes. At 100 such saves per day this adds about
700 reads and 200 writes. Bulk changes, bootstrap and other Workers consume
the same account quota. These are modeled counts, not account telemetry.

The device persists its write intent locally before committing, applies a
1.25 s minimum between delta manifest writes, and honors structured quota
responses across app reloads. Confirmed daily-limit responses are retried
after the next 00:00 UTC reset. Ambiguous throttling uses a cooldown and the
existing exponential retry. After a lost response, an equal canonical snapshot
at the reserved sequence confirms that the commit reached KV without another
commit. Local quiz and backup operations remain available while cloud
requests are delayed. Local browser capacity is separate from KV quota.

## Non-interactive cleanup plan

The planner can record a candidate inventory and later select hashes that are
still unreferenced after a seven-day hold. Supply all retained recovery
manifests that still depend on online blocks as an optional JSON array, plus
the previous planner output. It verifies block hashes and materializes both
current replicas and each retained recovery view before emitting candidates.
Candidates and eligible hashes are not deletion authorization. A production
maintenance job must fence writes for the profile, drain outstanding requests,
wait for KV propagation, and verify current manifest digests immediately before
deleting. If it cannot establish the fence or verify a retained view, it skips
deletion and emits an alert. Retained off-KV recovery copies must include the
blocks they reference. Use an existing authorized maintenance runner after
approval and test deletion and restoration in the canary namespace first.
No timer or deletion job is enabled by this release.

## Cutover fence and rollback without dropping post-cutover study

Publish a compatible build while legacy reads still work. After both devices
have completed sync and produced independent full app/IndexedDB backups,
prepare a profile configuration with `mode: "legacy-frozen"`. This preserves
legacy reads while rejecting old writes. Wait for propagation and confirm the
fence and stable account snapshot before making the final server backup. Use
the exact backed-up state and its verified migration hash when activating the
delta profile. Require both devices to prove parity or stop the migration.

For a rollback, pause the delta profile and both devices. Export both latest
manifests and all their referenced blocks, and take fresh local/IndexedDB
backups of both devices, including any changes still pending locally.
`node scripts/prepare-delta-rollback.cjs PROFILE SLOT_0 SLOT_1 BLOCK_DIRECTORY NEW_PRIVATE_DIRECTORY`
materializes and verifies both current views into ordinary compact slots,
preserving each device's generation, sequence and revisions. It fails if the
compact size limit would be exceeded. Provision both replacement slots and
verify them while writes remain fenced. Switch only the transport mode after
verification, keeping the same generation and compatible app. Then reopen
writes and confirm each device's pending changes converge. If verification or
size checks fail, remain on the frozen delta data and preserve both local
backups until reconciliation. Do not restore the original pre-cutover archive
over post-cutover learning records.
