# Learning Worker release candidate

`worker.mjs` is the replacement entry module for the existing Worker.
It reuses the `TOEIC_SYNC_KV` binding and existing sync code. Existing
profiles keep the original JSON GET/SET format until a compact configuration
is activated for that code. Compact profiles use isolated per-device keys
and client-side merge. See [compact migration and rollback](COMPACT-MIGRATION.md)
for preparation and deployment.

The existing 1,000,000 JavaScript UTF-16 code-unit limit is retained.
The UTF-8 upper bound is 3,000,000 bytes and the streamed POST body cap is
4 MiB. A size rejection returns 413 before writing to KV. The app displays
the larger stored device slot, per-item usage, 80%/90% warnings and a
localStorage estimate. It calculates capacity when Settings opens.

Only local tests are required to develop this candidate. Before production
approval, use the existing isolated canary and verify representative GET and
SET CPU times from Cloudflare invocation logs. Do not infer Free-plan CPU
headroom from local runtime or HTTP wall time.

For the optional bounded-block transport, see [delta sync trial](DELTA-SYNC.md).


## Approved production release

Use [Production sync Worker](https://github.com/tsta32/memory-app/actions/workflows/production-worker.yml).
Dispatch from main with the exact main HEAD and the previously reviewed commit
before the Worker change. A successful main push run of Tests is required.
GitHub must approve the deployment through `production-sync-worker`, with
only the main branch allowed, required reviewers and administrator bypass off.
The environment supplies `CLOUDFLARE_ACCOUNT_ID`, the existing bound
`PRODUCTION_KV_NAMESPACE_ID` and the `CLOUDFLARE_API_TOKEN` Secret.
Use a Cloudflare Account API Token with **Specified Workers / Editor** for
`toeic-cloud-sync` only. The token needs no direct KV access.

The workflow checks the live deployment, exact KV binding and current settings,
uploads an inactive version with strict inherited bindings and verifies its
runtime settings before switching traffic. Routes and script-level settings
stay on the existing Worker. Its public health and mailbox checks make no
application data writes. A mismatched deployment or unsupported settings
block promotion. The workflow restores the preceding version if verification
fails while the candidate is active. For an approved manual recovery, dispatch
the same workflow with `restore_version` set to the immediately previous
version. One workflow run can deploy or restore at a time.

After promotion, confirm the real Worker using the existing fresh private
catalog receipt. Do that before enabling a new feature in the private
publisher or dispatching actual changes. When an enrolled device processes
the queue, use a subsequent fresh receipt to verify application. Device
parity requires separate device evidence.
