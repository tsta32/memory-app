# Japanese expression quiz

The language selector changes the existing study, all-words and card-management
views. Japanese mode hides the full-sentence tab and English-only controls.
English mode and its original records remain unchanged. The existing word
quiz renders a Japanese sentence with one contiguous blank and highlights the
matching Korean range using its original renderer and CSS (including in dark
mode). Japanese practice uses deterministic blank review with typed or spoken answers. Explicit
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


## Curated situation practice (no AI assessment)

The Japanese home and all-expressions list filter first by register (polite
존댓말, casual 반말, or all), then by situation (일상, 데이트·인간관계,
감정·뉘앙스, 직장, 친구·농담, 돌발 상황). Previously stored untagged
definitions remain available under all or unclassified without guessing their
register or editing them. The quiz shows register and situation before the
answer. Selected-card exams and existing spaced repetition remain unchanged.
No Japanese answer is sent to the AI endpoint, and no AI-generated entries or
attempts are created. Existing English AI features are unaffected.

New curated definitions use the existing immutable schema and private mailbox.
For compatibility, prefix the existing explanation field with explicit
`[존댓말][일상]` or `[반말][친구·농담]` tags and a space, then the
short explanation. An optional unknown situation is `[미분류]`. The UI
shows the labels and allows the owner to choose them in the editor.
Editing a definition's tags follows the same existing retirement and new-ID
policy as editing its explanation; history is retained. Old untagged
definitions remain unchanged. No Worker, schema, credential, or sync change.

Curate short, useful, native conversational sentences, normally one clause,
at most two main meaning-bearing clauses. Use Korean source and Japanese
reference with one focused blank. Include explicit genuinely equivalent
native phrasings, kanji/kana readings and ordinary spelling variants in
answers (up to 20 existing schema limit); never automatically accept
different register, meaning or tense. NFKC and trim, existing deterministic
grading and manual verdict remain in place. Before authoring and importing
new cards, complete the required fresh private catalog refresh, compare
existing and retired definitions, and use the approved private publisher.
Do not put the user's real learning content in the public repository.

The owner requested retirement of the existing template expressions.
Management offers a deliberate bulk retirement of currently active Japanese
expressions with the count shown before confirmation, preserving definitions,
review history, English cards, and deletion records. Complete existing device
sync and take a backup first. An undelivered legacy mailbox batch may still
arrive; do not mark the reset verified until it is received/expired and both
devices match. Do not publish or import the original templates again.

## Japanese voice answers

Reuse the English microphone, replay and manual verdict UI for the Japanese
blank. Send the existing voice Worker a strictly permitted ja-JP locale;
use independent recognition for deterministic matching against the canonical
blank and declared variants, ignoring recognition-inserted whitespace and
ordinary punctuation only. Do not send answers to the AI evaluation endpoint.
Pronunciation accuracy and fluency are separate feedback, not correctness;
no pitch-accent or naturalness score is promised. The existing voice token,
shared four-hour budget, timeout and fallback apply to both languages.
Typed grading, review scheduling, and the sync schema remain unchanged.
Activate only after the voice Worker is verified and approved for deployment.

## Deferred AI correction requests and questions

The all-expressions list and quiz offer AI correction requests (meaning,
acceptable answers, explanation or other) with an optional memo. Saving
only appends an immutable event in the existing srs_settings_v1 settings;
it never invokes AI or changes the expression, grading or attempt history.
Separate japaneseReview.v1: event keys keep older Japanese quiz readers
compatible. New readers validate event identities and references during
merge/restore. Independent device requests survive union; status advances
monotonically from pending to reviewed to applied. The latter is available
after the old expression is retired and the owner confirms actual application.
The list includes retired baselines; direct editing uses the existing new-ID
editor. No automatic approval or replacement is implied.

The explicit Question button uses the existing AI Worker (not the correction
request button). Only the chosen expression and submitted question are sent;
no quiz answer is sent. Saving the response appends a private question event
without a further AI call. History is tied to the original expression ID.
No new credentials, services, polling, or snapshot entries are introduced.

The existing private catalog exporter includes only review request metadata
and the corresponding immutable Japanese definition in an optional
japaneseReviewRequests field of the hash-verified catalog. It does not
export question/answer conversations or attempt history. The existing
credential filters and private destination check apply. Refresh the catalog
before preparing approved edits and apply via the existing editor (new ID,
retained history). Do not treat status as proof of proposal delivery.
Update the actual private workflow's reviewed exporter pin and verify a
fresh production receipt before declaring private export available.
