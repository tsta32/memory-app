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
