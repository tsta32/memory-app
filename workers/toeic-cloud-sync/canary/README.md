# Hosted word range canary

The workflow runs from `codex/cloudflare-word-canary` and uploads a temporary
version of the existing `memory-sync-storage-canary` Worker. Its current
`TOEIC_SYNC_KV` binding must point to `MEMORY_SYNC_CAPACITY_TEST`. Look up both
in the same account. The version's fixture is synthesized outside Git. It
supplies initial manifests and blocks in memory, then uses the existing binding
for the proposal and the delta writes. Writes expire after one hour. The
temporary version rejects other hosts and sync profiles and stops taking
requests after 15 minutes.

## One-time setup

In the Cloudflare account that contains the existing sync canary, create an
Account API Token with **Specified Workers → memory-sync-storage-canary →
Editor** only. No account-wide Workers grant, Workers KV grant, zone grant,
or pronunciation account grant is needed. Use the account ID, the account's
workers.dev subdomain (the segment after the Worker name), and the namespace
ID shown beside `MEMORY_SYNC_CAPACITY_TEST`.

In the public application repository create the `word-range-canary` deployment
environment. Allow exactly the branch `codex/cloudflare-word-canary` and no tags.
Set the account owner as a required reviewer and disallow administrator bypass
where available. The reviewer must be able to approve the run. Set environment
variables `CLOUDFLARE_ACCOUNT_ID`, `CANARY_SUBDOMAIN`,
`CANARY_KV_NAMESPACE_ID`. Put the token in the new environment's
`CLOUDFLARE_API_TOKEN` secret. Keep the token out of messages, files and logs.
Leave existing environments and secrets as-is.

## Run and recover

A reviewed push with the exact commit message `Run approved word range canary`
requests one deployment. Routine pushes run only the credential-free fixture
test. The deploy job checks the existing binding, rejects split deployments
and other resource bindings, uploads a version without triggers, and uses the
current version as the rollback target. Run only while the existing canary is
idle. The job publishes one synthetic batch, retries reads during KV
propagation, applies one range through the regular device APIs, and reads it
through a second enrolled slot. This is a hosted API check, with separate
browser fixture evidence. It does not establish installed-device parity.

Before approval check the account's remaining Free usage in Cloudflare. The
fixture test caps persistent writes at eight. Free limits are 100,000 Worker
requests/day, 10 ms CPU/request, and 1,000 KV writes/day shared by the account.
After a hosted run check canary CPU/errors in Observability; the local test and
HTTP timings do not measure hosted CPU. The workflow changes no plan, route,
domain or production Worker.

The job restores the previous canary version on both success and failure if its
own version is still active. If the runner is interrupted, use the two version
IDs printed in the run. In the existing Worker Deployments screen, restore the
prior ID only if the active version is the test ID. Review an externally
changed or split deployment before overriding it. The fixture expires without
direct KV cleanup.
