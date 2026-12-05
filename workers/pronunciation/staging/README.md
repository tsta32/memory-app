# Voice staging through GitHub Actions

GitHub Actions deploys two isolated Workers on Workers Free. The voice Worker
uses the existing API and SQLite Durable Object. A static-only Worker serves
the test PWA. Using Workers Static Assets avoids a Pages project and a Pages
permission. No GitHub connection in the Cloudflare creation wizard is needed.

The preparation branch runs full tests and Wrangler dry runs without
credentials. A deploy is accepted only for an exact current push on
**codex/voice-staging-deploy** in **tsta32/memory-app**, after the same commit
passes tests and has current main as an ancestor. Do not create or advance
that branch without live deployment approval. The job uses the protected
**voice-staging** environment. A new workflow confined to a branch cannot
rely on GitHub's default-branch workflow_dispatch discovery.

## One-time browser setup after approval

1. Use a **dedicated Cloudflare test account** with **Workers Free** and
   confirm its account ID and workers.dev subdomain. Create a new **Account →
   Workers Scripts → Edit** token for that account only, with a test-appropriate
   expiry. This permission can create or modify any Worker in that account;
   a name check in CI is not a token permission boundary. Do not scope it to
   the production account, all accounts, Pages, Zones, or billing. The
   workflow rejects the production subdomain, accounts with other scripts or
   unreadable/incomplete inventories, and existing targets without its
   staging ownership marker.
2. In **GitHub → Settings → Environments**, create **voice-staging**. Set
   **Selected branches and tags** to allow only the branch
   **codex/voice-staging-deploy**, and configure a required reviewer who can
   approve the deploy. Add environment variables **VOICE_STAGING_ACCOUNT_ID**
   (32 hexadecimal characters) and **VOICE_STAGING_SUBDOMAIN** (label only).
   Store the dedicated token in environment Secret
   **VOICE_STAGING_CLOUDFLARE_TOKEN**. Leave it out of repository-wide
   Secrets. No Azure credential is needed in GitHub.
3. After review and approval, Codex can advance the dedicated ref and monitor
   the run. The approval screen should show the reviewed SHA. Wrangler
   deploys only the two fixed Worker names, uses migration v1 to create
   **VoiceQuota** as a SQLite class, and checks the live PWA SHA, CSP and
   unauthenticated API rejection. The migration dry run verifies the bundle
   and configuration; it cannot prove the account can actually create it.
4. Once deployed, open
   **https://memory-app-voice-ui-test.&lt;subdomain&gt;.workers.dev/voice-token.html**.
   Generate a 256-bit key in the browser. The page has no network permission,
   makes no requests from the generator, and stores neither output. Put the
   original in a password manager. Under **Cloudflare → Workers & Pages →
   memory-app-pronunciation-test → Settings → Variables and Secrets** add:

   | Secret | Value |
   | --- | --- |
   | AZURE_SPEECH_KEY | Key from the dedicated Speech F0 resource |
   | AZURE_SPEECH_REGION | japaneast |
   | VOICE_TOKEN_SHA256 | SHA-256 shown on the generator page |

   Keep observability off. Put the Azure key only in that Worker Secret.
5. Open **https://memory-app-voice-ui-test.&lt;subdomain&gt;.workers.dev/index.html**.
   Use the synthetic cards and voice key. The site boots locally, and CSP
   restricts connections to the test site and test voice Worker. Do not
   enter a production code or import a real backup. The voice Worker itself
   accepts only that test origin and still requires the voice bearer.

## Updates, recovery and cost

- To update, incorporate current main, move only the dedicated deploy ref
  after review, and approve its exact tested run. Origins stay stable.
- After a partial failure, inspect the failed step and Cloudflare's current
  versions first. With confirmed ownership and migration state, rerun the same
  current SHA. Stop on an ownership mismatch or ambiguous migration state. For rollback use Cloudflare Deployments on the two test
  Workers only and select the last tested versions. Verify the PWA build
  SHA and authentication again. Keep the quota namespace during recovery;
  a migration is separate from a code rollback.
- Use at most one active deployment with the existing F0 key and
  four-hour rolling 31-day meter. Before reusing that Azure resource behind
  a fresh meter, remove the staging Azure key and wait 31 days from the
  last staging reservation, or separately review a quota-preserving cutover.
  Leave production voice inactive until approved.
- To end the trial, remove the staging Azure key and voice digest, revoke
  the dedicated deployment token, and remove only the two verified test
  Workers and the staging environment after approval. Uninstall only the
  test PWA. Do not reset the meter to regain allowance.
- Workers Free limits are account-wide. Static asset requests are free;
  SQLite Durable Objects have separate free limits. Public repositories'
  standard GitHub runners are free. A free Azure subscription may need
  explicit conversion to pay-as-you-go after its trial to retain always-free
  services. The Speech resource stays SKU F0. No part of this deployment
  upgrades a plan. Stop if the selected account cannot use free resources.

[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) ·
[Static Assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) ·
[Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) ·
[GitHub deployment approvals](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments) ·
[Azure free account](https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account)
