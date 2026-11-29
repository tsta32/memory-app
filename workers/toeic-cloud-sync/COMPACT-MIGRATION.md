# Compact sync release and rollback

The application still understands the existing service. The new Worker activates
compact sync for a code only after its private migration configuration exists
in the bound namespace. The migration preparer is offline and never contacts
Cloudflare. The existing sync code and GitHub refresh authentication are reused.
Installation IDs identify the two write slots within the authenticated profile.
Keep the configuration, IDs and KV keys private.

## Canary

Use the existing `memory-sync-storage-canary` Worker and confirm that
`TOEIC_SYNC_KV` points to `MEMORY_SYNC_CAPACITY_TEST`. Deploy the adjacent
`worker.mjs` as its entry script. Use a synthetic sync code and synthetic records.
Run `scripts/prepare-compact-sync.cjs` on the synthetic seven-entry snapshot and
initialize the three keys below. A same-origin app test build should use the
canary URL in `sync-bootstrap.js`; never enter a production sync code in it.
The automatic grading sync flow and Cloudflare Logs should show one compact GET
during a clean poll and a GET plus SET per pending batch while no quiz is active.
Capture request CPU and error counts separately for GET and SET and check
realistic snapshot sizes and the 1,000,000-character boundary. Local workerd
timing is useful for comparison but does not establish Cloudflare Free CPU headroom.

## Production cutover (after approval)

1. After production approval, publish the compatible app and catalog reader
   with the profile still in legacy mode. On both devices finish ongoing
   sessions, resolve conflicts, finish pending sync and pause learning and edits.
   Obtain matching seven-entry diagnostic receipts, then download each app backup
   including the local IndexedDB archive. Export the exact legacy Worker snapshot
   to a private location.
2. Use the two installation IDs shown in the app's sync diagnostics. Run
   `node scripts/prepare-compact-sync.cjs SOURCE NEW_PRIVATE_DIRECTORY ID1 ID2`.
   Keep the export, generated legacy copy and SHA-256 receipt outside Git.
   Preparation checks current projection, active cards including study fields,
   unresolved conflicts and slot size.
3. Deploy the tested Worker in the coordinated window.
   While the devices stay paused, seed `compact:<code>:<generation>:0` and
   `compact:<code>:<generation>:1` using the generated slot values and KV metadata `{"sequence":0}` for each slot. Verify both.
   Set `compact:<code>` to the generated configuration **last**. Keep the
   frozen `sync:<code>` value through the validation window. The KV dashboard
   or an existing authorized administrative path can provision these keys.
   Do not put codes, IDs, snapshots or KV values in logs, issues or Git.
4. Wait for the configuration to propagate. Reload both clients. Installation IDs
   and local baseline hash must match. Missing, differing or unsent device data
   blocks automatic migration. Review that device's backup separately before
   proceeding. Use normal single-instance PWA sessions on both devices and a
   browser that supports Web Locks.
5. Verify the seven entries, card counts, study progress, new deletions,
   cross-device revisions and the private catalog receipt. Verify the manual
   IndexedDB archive upload with the existing private relay. Cleanup of frozen
   legacy copies is a separate step after both clients and the backup are verified.

Compact restore merges same-generation backups with current data and preserves
newer card versions, deletion markers and current settings. Other generations
are rejected before the IndexedDB archive is modified. Restore a legacy backup
in a separate environment to reconcile any selected changes.

## Rollback

Pause both devices and export both compact slots and device backups first.
Reconcile any post-cutover study or sentence changes explicitly. Only after
profiling and recovery checks should the compact configuration be removed
and legacy reads and writes reopened. Removing the configuration alone does
not convert or carry over post-cutover data. Keep prior Worker and app build
identifiers and both exports until recovery is verified. No scheduled jobs,
Cloudflare plan changes, new credentials or new services are required.
