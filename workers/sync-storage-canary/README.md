# Durable Object storage canary

Deploy only as `memory-sync-storage-canary` using this directory's Wrangler
configuration. It has its own SQLite Durable Object namespace, no production
KV binding, no production credentials and no scheduled trigger. Its legacy
source is a fixed synthetic fixture. The local test can bind an isolated
`LOCAL_TEST_SOURCE` KV populated with the exact fixture bytes.

With Wrangler 4.169.0, run the isolated Worker locally from the repository root:

```sh
npx --yes wrangler@4.169.0 dev --config workers/sync-storage-canary/wrangler.toml --local --ip 127.0.0.1 --port 8792
node workers/sync-storage-canary/verify.mjs
```

The verifier uses three fresh random test codes. It checks source and backup
hashes, exact preservation of the other snapshot fields on migration,
concurrent writes to the same revision, stale and old-client writes, merge and
retry, tampered backups, and identical non-overwriting restore. The restore
target is a fresh test profile. Replaying an identical restore is idempotent.

For a Cloudflare Workers Builds deployment, connect the app repository to a
**new** Worker named `memory-sync-storage-canary` and use the
`canary/durable-object-sync` branch, repository root, and the deploy command
below. The configuration registers the SQLite class through migration
`v1`. No Secrets or manual storage bindings are required.

```sh
npx --yes wrangler@4.169.0 deploy --config workers/sync-storage-canary/wrangler.toml
```

Run the same verifier against the canary's HTTPS workers.dev URL. It refuses
other remote hostnames and validates the endpoint identity before sending any
test data. Per-profile test codes are unguessable random values. Use only
synthetic test data and keep the canary separate from the app and the live
learning Worker.
