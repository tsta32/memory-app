# Learning Worker capacity release candidate

`worker.mjs` is the single-module replacement for the existing
`toeic-cloud-sync` Worker source supplied by the owner. There is intentionally no
Wrangler deployment configuration here. The authentication, `TOEIC_SYNC_KV`
binding, key name and JSON request and response formats stay compatible.
Two CORS-exposed response headers advertise limits to the app.

- Snapshot length: 5,000,000 JavaScript UTF-16 code units
- Snapshot UTF-8 size: 8 MiB
- POST request body: 9 MiB, enforced during the streamed read even without
  Content-Length

A rejected request receives 413 before the KV put. The encoded snapshot cap
is below the Workers KV 25 MiB value limit. The body cap is below Cloudflare's
documented request body caps. Both limits leave space below the Worker isolate
128 MB memory cap for parsing and serialization, but a local test cannot
establish a production isolate's memory or CPU margin. Workers Free has a
10 ms CPU limit. Confirm the account plan and available CPU budget before
using the 5,000,000 limit. If on Free, hold the increase until a representative
large-request budget has been verified for that plan. A successful local KV
test alone is insufficient.

The app measures the saved Worker snapshot with a read-only GET when Settings
opens. Its per-item value size uses UTF-8. A share includes the JSON key and
escaped value, divided by the entire stored snapshot size, so envelope bytes
can make the shares sum to less than 100%. The localStorage estimate uses
the length of all keys and values times two and a 5 MiB reference, without
test writes. Both estimators run outside problem solving. A reported 413
or an observed browser quota error is shown separately from estimates.

## After deployment approval

1. Record the existing Worker deployment version and obtain a verified private
   backup of the complete Worker snapshot. Confirm no pending device edits.
2. In the Cloudflare dashboard, open the **existing** `toeic-cloud-sync` Worker.
   Confirm its account plan. In **Edit code**, use the contents of
   `worker.mjs` as the entry module and keep the current binding. Review then
   deploy this Worker only. Verify the existing profile via a read-only GET
   and compare all seven values to the backup. Check the response headers and
   Worker errors. Validate larger synthetic requests only against an approved
   isolated test profile and never overwrite active data.
3. Apply the generated single-module error refresh bundle to the existing
   `memory-app-chatgpt-refresh` Worker. Keep its origin, rate limit binding
   and GitHub secrets. The existing repository-scoped GitHub token must
   allow write access to private repository contents for the manual upload.
4. Publish the reviewed app changes after both Worker checks succeed. In
   Settings confirm the current limits, existing catalog refresh, automatic
   sync, and the manual error button. Review the private archive only from a
   manually requested error upload. No periodic trigger is needed.
