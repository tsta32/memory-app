# Automatic sentence proposals

## Current implementation

The proposal planner runs against the freshly verified catalog. It returns an
outcome for each stable card ID and checks current values, normalized English
duplicates, and identity conflicts. With a complete local card replica it can
stage the accepted subset using the same importer as manual PWA import. It
checks tombstones and prior additions, returns an in-memory result and leaves
persistence to the owning client. The planner and tests do not contact a
production Worker, create an additional sync participant, or change the
manual import flow.

A catalog shows active cards and does not carry the full tombstone or causal
metadata required for application. Treat catalog outcomes as preflight only.
Use the current catalog receipt and exact private proposal revision for any
approved work.

## Production boundary

Delta manifests belong to the two enrolled devices. The current Worker checks
the previous slot sequence before a KV write. KV has no atomic compare-and-set,
and the browser's Web Locks cover only the device's own origin. A Codex runner
using either enrolled device identity would bypass that lock. It could race the
device even after a second fresh read. Registering a third writer would also
change the current protocol. The existing Actions secret authenticates sync;
it does not provide a safe independent write lease. Keep production writes
disabled until an approved design avoids this race. Keep the existing Settings
import available as the fallback.

## Proposed delivery for design approval

Deliver immutable proposals through a bounded, authenticated Worker mailbox.
The private workflow would submit an approved proposal pinned by private
commit and content hash. A current PWA would discover the mailbox during
its existing foreground sync and stage a proposal under its existing device
lock after a verified pull. Perform baseline and conflict checks again on
the device's merged current state. Apply through the existing importer and
normal device Delta Sync write intent. Preserve offline edits: known
conflicts are held without mutation, and edits arriving later participate in
existing causal conflict handling.

Use the content hash as delivery identity, stable addition UUIDs, and per-entry
outcomes. Retry identical submissions and safely recover lost responses.
Verify durable results by reading a fresh Worker snapshot, not from mailbox
receipt alone. Report device parity separately. If both apps are offline,
delivery can wait for either app to open normally. A result that precedes that
step is queued, not applied.

This changes proposal data flow, the Worker API and its storage keyspace.
Approve those changes before implementation. Reuse the existing sync
credential in the private workflow if the threat model permits treating the
same credential as authority for mailbox operations. Public app code never
receives private GitHub credentials. Verify bounds on pending items, expiry,
retry and quota using isolated synthetic data. Align discovery with existing
foreground checks and bound writes per task. Confirm actual headroom on the
existing free account before enabling. No account, scheduled job or paid
service is required by the planner.

Compared with a server-side transactional writer, client delivery can reuse the
existing causal writer and avoids migrating the two-slot profile. A
transactional writer could support application with neither device online but
would need a coordinator for all writers and a reviewed migration. A direct
Codex slot write with the existing API cannot supply equivalent safety.

After approval, stage the Worker extension and PWA in an isolated environment.
Test offline devices, concurrent edits and deletes, stale baselines, duplicate
delivery, lost responses, queue bounds, and eventual verification. Roll out
compatible PWA support before enabling dispatch. For rollback, disable dispatch
and discovery, retain pending proposals privately and leave current sync and
the manual importer available. Never replace a current profile with an older
backup to undo a proposal.
