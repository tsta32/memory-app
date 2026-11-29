# ChatGPT catalog refresh from the PWA

This optional relay lets the app run the existing private GitHub workflow on
demand. The app flushes pending writes and compares its seven data entries
against a fresh Worker read before dispatch. The relay submits only to the
fixed private repository and workflow. It checks the exact run and its
post-publish verification step, then compares the committed receipt with the
app snapshot hash. It sends no catalog data to the browser.

Until the trusted relay origin is set in `chatgpt-refresh-config.js`, the
button is disabled. Existing app sync and the Codex workflow operate as before.

## One-time deployment

1. In [GitHub token settings](https://github.com/settings/personal-access-tokens/new)
   create a fine-grained token restricted to `tsta32/memory-app-private`.
   Give it **Actions: Read and write** and **Contents: Read-only**. Use an
   expiration and rotate it before expiration.
2. Sign in to the authorized [Cloudflare Workers account](https://dash.cloudflare.com/)
   with Wrangler. In this directory, deploy using the checked-in
   `wrangler.toml`. Its allowlist is the production app's origin. The rate
   limiting binding is required. Keep the token in the relay's
   `GITHUB_TOKEN` secret. The existing Worker secret stays in GitHub Actions.
3. Set `REFRESH_KEY_SHA256` in the relay's secrets. This is the SHA-256 hex of
   the lowercase SHA-256 hex of `memory-app:chatgpt-refresh:v1:` concatenated
   with the existing app sync code. Here is one way to set it without
   echoing the code or placing it in command-line arguments:

   ```bash
   read -rsp 'App sync code: ' memory_refresh_code
   printf '\n'
   printf %s "$memory_refresh_code" |
     node -e 'const c=require("node:crypto"),f=require("node:fs"),h=s=>c.createHash("sha256").update(s).digest("hex");process.stdout.write(h(h("memory-app:chatgpt-refresh:v1:"+f.readFileSync(0,"utf8")))+"\n")' |
     npx wrangler secret put REFRESH_KEY_SHA256
   unset memory_refresh_code
   ```

   Set `GITHUB_TOKEN` through [Cloudflare Worker secrets settings](https://dash.cloudflare.com/)
   or with `npx wrangler secret put GITHUB_TOKEN` and its hidden input.
   Never place these values in source files, the ChatGPT conversation or
   browser configuration.
4. Set the public HTTPS relay origin, without a trailing slash, in
   `chatgpt-refresh-config.js`. Review and deploy the app. On the iPhone
   press **설정 → ChatGPT용 문장 목록 갱신** and wait for success.

The browser sends a derived refresh credential, scoped by the relay to the
refresh operation. It sends the original sync code only to the existing
learning Worker. The derived credential is still sensitive. The relay keeps
no persistent storage. There is no GitHub schedule. Status polling occurs
only for a request the user starts from the button.

## Reading in ChatGPT after a refresh

Use the read-only GitHub app with access to the private repository. Ask it to
read the newest `memory-library/status.json` and `catalog.json` together from
the same verified commit, and to analyze verified user before/after edits.
The latest successful time shown by the app corresponds to the receipt's
`checkedAt`. If ChatGPT cannot retrieve that revision, it should report the
access or freshness failure before proceeding. A read-only connector may lag
a new commit. No device can establish the state of unsent edits on other devices.

## Manual error archive upload

The app adds one immutable attempt to IndexedDB after the learner confirms an
incorrect study answer or skips an incorrect retest. A manually corrected
answer does not count as an error. The business test uses its existing grading
result and the original input. There are no extra grading calls. IndexedDB is
outside the learning Worker snapshot and the app's legacy backup format.
Closing the browser after a transaction completes preserves the local record.
Clearing browser site data removes the local copy.

The first settings visit per app load imports usable occurrences from the
existing grammar error history. Matching card, timestamp, reference and input
are treated as the same attempt because the previous recorder stored a row per
error category. Rows produced by the new collector carry a compatibility
marker in the legacy history and are skipped. Missing historical Korean text,
category and test type remain null. Aggregate-only entries and old business
session summaries cannot reliably identify individual attempts and are
excluded. The legacy grammar history is still saved and synced by the app as
before. It has no explicit retention cap, and the settings screen shows only
the most recent 20 groups. The existing business history caps saved sessions
at 100.

For a separately approved deployment, set `ERROR_LIBRARY_GITHUB_TOKEN` on
this relay using a fine-grained token scoped only to
`tsta32/memory-app-private` with **Contents: Read and write**. Keep the existing
`GITHUB_TOKEN` for catalog dispatch and readback. The browser derives the same
refresh credential as the catalog button, and the relay shares the origin
allowlist and rate limiter with a distinct route key. Keep production request
body logging off. The relay logs no answer text or credentials and returns
only status and record IDs. No GitHub Actions schedule or dispatch is involved
in the error archive.

The relay appends one JSON file per record ID under
`error-library/records/<id-prefix>/<id>.json` and updates
`error-library/status.json` in the same commit. It reads at an exact commit,
checks private repository visibility and updates `main` without force. A
concurrent writer wins only one branch update. The other device can retry
without losing its queued records. An existing ID is acknowledged only if its
content matches. A response lost after a commit can be safely retried. Each
batch is limited to 16 records and 512 KiB on the wire. A batch conflict or rate
limit leaves the local queue available for another manual attempt. The repo
must allow non-forced direct updates of the private archive branch by the
dedicated token. Review this before deploying.

After approval, verify the upload against the private repository with
synthetic answers before uploading a device's real records. For analysis at
one pinned latest commit, use `error-library/status.json` for the global
confirmed count and last append date, and read the relevant files under
`error-library/records/`. Local pending records are only visible on each device.
