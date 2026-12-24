# Japanese expression quiz

The language selector changes the existing study, all-words and card-management
views. Japanese mode hides the full-sentence tab and English-only controls.
English mode and its original records remain unchanged. The existing word
quiz renders a Japanese sentence with one contiguous blank and highlights the
matching Korean range using its original renderer and CSS (including in dark
mode). Japanese pronunciation and AI scoring are out of scope. Explicit
equivalent answers plus NFKC and trimming handle ordinary written variants;
there is no automatic reading conversion. The learner may use the existing
manual verdict and two-stage retest. The revealed answer and explanation
remain visible until the next button is used.

## Data, sync, and recovery

Add flat immutable `japaneseQuiz.v1:` properties to the existing
`srs_settings_v1` snapshot entry. No new snapshot key, KV namespace, credential,
service or polling interval. Each definition includes a stable UUID, two
source strings and validated UTF-16 ranges, explicit acceptable answers, an
explanation, grade and creation time. Definitions own their source text
because Japanese does not enter the English catalog. The existing renderer
uses the same before/target/after shape. Attempts and management events reuse
the existing word scheduling and projection, with a separate namespace.
Priority edits preserve identity. Editing the sentence, ranges, equivalents
or explanation retires the old definition and creates a new UUID. The old
study history remains available in the journal and is never transferred to a
different question. Retirement never removes history.

The merge and restore verifier checks both journals and rejects conflicting
immutable record identities. Preserve the existing seven-key snapshot and
delta slot semantics. Older builds ignore the new prefix but cannot validate
it; update both clients, verify backup/restore and mixed-version rollback
before activation. Disable Japanese writes by setting data-japanese-quiz to
off before rolling back; retain a backup from the compatible client. Never
restore an older backup using an older app into a live shared profile.

## Private delivery

Use memory-library/japanese-expressions-YYYYMMDD-N.json in the existing
private proposal repository. Each batch is version 1 with kind
memory-app-japanese-expressions and up to 100 immutable entries under the
existing 32 KiB mailbox limit. Use stable UUIDs for retry. Reject invalid
ranges, identity differences, retired IDs and duplicate active expressions;
a conflicting batch is not applied. The manual importer uses the same
validation. Only clients advertising japanese-expressions=1 can list/read
Japanese batches. The existing publisher requires a fresh catalog receipt
and checks the Japanese journal in the corresponding Worker snapshot, both
before queueing and when verifying delivery. No raw study answers are saved.

Keep learning content private. Generate initial candidates from frequent
expressions and actual corrected examples only after a verified fresh
snapshot; anonymize personal conversations, compare existing Japanese and
English data and use the existing approved private delivery workflow. The
public repository includes only synthetic fixtures. A queue receipt is not
proof of application.

## Release

Before production, run the full unit and browser CI, including both language
modes and the identical highlight class/color, answer variants, retests,
editing, import, backup/restore, and independent concurrent attempts.
The Worker mailbox capability and payload validation change requires the
existing isolated hosted Worker canary and review of actual free-tier headroom.
Do not publish private Japanese batches until the production Worker and both
clients are compatible and a fresh private snapshot has been verified.
Update the private publisher's reviewed checkout pin using the existing
workflow only; do not change its credentials or permissions. Verify actual
delivery with a fresh receipt. No new recurring automation is needed.
