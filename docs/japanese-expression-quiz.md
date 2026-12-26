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
Typed and spoken grading share the local reading rule below. Review scheduling and the sync schema remain unchanged.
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
editor. Saving a request does not automatically approve or replace an expression.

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
before preparing approved edits. The existing editor (new ID, retained history)
remains the manual fallback. Do not treat status alone as proof of proposal delivery.
Update the actual private workflow's reviewed exporter pin and verify a
fresh production receipt before declaring private export available.

## Owner-approved automatic correction delivery

The owner approved extending the existing private proposal mailbox to deliver
approved Japanese corrections. No additional service, credential, snapshot
entry or polling interval is required. The private publisher accepts
`memory-library/japanese-corrections-YYYYMMDD-N.json` with kind
`memory-app-japanese-corrections`, version 1, entries containing the full
immutable `before` definition, the full `after` definition, and an array of
approved review request IDs for that source. Use one entry per source,
a fixed approval timestamp in after.createdAt, and the ID returned by
`await wordQuiz.japanese.correctionIdentity('definition', before.id)`
for both after.id and after.cardId. Preserve the effective current priority.
Review and approve the concrete before/after changes before publishing;
validate the complete fresh Worker snapshot, including all Japanese definitions.
Keep the same payload on retry. Only clients advertising
`japanese-corrections=1` receive these batches.

The existing device lock, delta merge, and mailbox are reused. A batch
preflights exact immutable baselines, request IDs, active duplicate signatures,
effective priority and retired identities, then appends the new definition,
old retirement and deterministic applied statuses in a single settings write.
A repeated identical delivery is a no-op. Competing automatic replacements
of the same source use the same definition ID and cannot silently merge;
a conflicting journal is held by the established integrity checks. Do not
queue competing edits or publish while a related offline edit is pending.
Concurrent offline manual edits cannot be excluded by KV; verify both devices
when a replacement conflicts or parity is required. Do not transfer attempts
or schedules to the new question. The private receipt includes the requested
baseline and, for a verified automatic application, the linked replacement
definition and retirement state. Question/answer conversations and attempts
remain excluded. No actual learner changes are used in public fixtures.

Enable delivery only after CI, isolated hosted mailbox validation, production
Worker release and current client compatibility are verified. Update the
actual private exporter and publisher pins to the reviewed commit and verify
a fresh production catalog and actual approved delivery. Until then use the
existing editor; no new recurring jobs or billing changes.

## Optional literal Korean displays (owner approved)

Keep the original Korean sentence, blank highlight, immutable definition ID,
attempts and schedule unchanged. The Japanese quiz displays an optional literal
Korean translation in parentheses below the existing Korean prompt before and
after grading. Missing annotations are hidden. English is unaffected.

Store independent immutable `japaneseLiteral.v1:<uuid>` events with only
`target` (definition UUID), `previous` (previous annotation UUID or null),
and `text` in the existing settings snapshot. Validate complete chains, reject
forks, stale baselines and conflicting event identities; retain retired
annotations with history but never display on a different or replacement ID.
No new credentials, storage key, service or polling interval.

The existing filtered private export additionally contains
`japaneseExpressions`: active definition ID, Japanese source, existing Korean
meaning and current literal text/annotation ID (null if missing). It includes
no attempts, questions, schedules or retired expressions in this field.
Use the existing private destination and fresh hash-verified catalog workflow.
The owner approved reviewing all active sources and adding literal renderings.
Check source meaning individually rather than mechanically rewriting the
existing Korean wording.

Deliver using the existing private proposal mailbox, file
`memory-library/japanese-literals-YYYYMMDD-N.json`, kind
`memory-app-japanese-literals`, version 1, entries with one stable UUID
`id`, `target`, prior annotation UUID `previous` (null initially), exact
`ja` and `ko` baselines, and `text`. Keep batches under the existing
100-entry and 32 KiB limits. A whole batch preflights against active source
texts and previous annotation identity; retry identical payloads safely.
Only clients advertising `japanese-literals=1` can list/read it. Do not queue
competing changes to a source. New literal revisions preserve the question ID.
Require CI, isolated hosted mailbox validation, production release and
reviewed private exporter/publisher pins, then verify complete actual delivery
via a fresh catalog receipt. Do not publish actual learning data publicly.

### Manual literal import fallback

The owner approved importing the same private literal JSON batches from the
existing Japanese management file picker. It accepts one or up to eight
literal JSON files together (unzip archives first). All selected literal
batches use the existing `applyLiterals` validation, in memory, before one
settings write; any conflict blocks the entire selection. Identical retries
are skipped. The normal settings capacity guard, editor-close sync and
existing journal/identity rules apply. Other proposal types remain single-file.
No Worker, credential, storage schema or polling changes are required.

### Editable Korean display meanings

A Korean wording or Korean highlight edit alone keeps the original definition,
literal chain, accepted answers, attempts and schedule. Use 의역만 저장 in the
Japanese editor. A change to the Japanese question or accepted answers still
uses the replacement flow. The original Korean remains the immutable source
for literal imports, review requests and duplicate delivery checks.

The manual Japanese importer accepts one private version 1 file of kind
`memory-app-japanese-meanings` with 1–100 entries. Each has a UUID id, target
definition UUID, exact original ja and ko, natural text, a UTF-16 range in
natural and a sorted parents array of current event IDs (empty initially).
All entries are validated before a single settings write. Replaying a file
does not revert later edits. The editor displays competing versions and saves
a resolution referencing every head. While unresolved, use the original text.
The immutable `japaneseMeaning.v1:` events share existing settings merge,
backup and validation. Older clients show original meanings. Use current
clients and keep a backup before rollback. No Worker, filtered catalog,
AI request status, credential, template or sync path changes. The private
catalog exposes the original ko and cannot prove display overlay delivery.

### Study hints, cause estimates and coordinated import

Toggle 직역 처음부터 표시 for the current Japanese session. English uses the
existing literal display preference. A first-letter cue follows the optional
literal cue. Hints leave the scheduling and grading rules intact.

Wrong word and expression attempts may carry one optional cause code for
on-device summaries. See causes in word-quiz.js. Legacy events remain valid.
No submitted word or expression is persisted by this feature. Totals exclude
word retries. Sentence estimates use existing dated error occurrences.

The Japanese file picker accepts a private memory-app-japanese-study-pack
version 1 JSON with grades (target, ja, ko, from, to), expressions and literals.
It checks original definitions and standard batches before one settings write.
Previously assigned priorities win. No change to mailbox or Worker routes.

### Mixed Japanese script answers

The blank followed by the first accepted answer, or a declared variant
immediately followed by its reading, can supply a spelling/reading pair.
Place the matching full reading directly after its spelling. Keep katakana,
particles, endings and punctuation intact. Each uninterrupted Han run
(including 々) is one unit. Only use pairs with one unambiguous alignment.
This is a local spelling rule, not a dictionary or semantic check. Exact
answers remain accepted even when inference is unavailable or exceeds its
work limit. Speech retains its existing space and punctuation tolerance.
There is no new journal data, network request or full-deck preprocessing.

### Japanese voice-only dictionary fallback

Keep independent recognition and pronunciation assessment unchanged. After an
ordinary spoken mismatch, compare complete kana readings on the device. An
explicit full kana reading after a spelling takes precedence for that pair.
This can accept homophones with different meanings. Longest-match segmentation
uses one common reading per entry and cannot resolve every proper noun or
accent. Unknown characters, unsupported browsers, a failed dictionary load
or differing readings leave the normal review buttons available. Typed input
and English use no dictionary. The UI keeps the original transcript visible.

The public static asset ja-readings-v1.bin is a gzip stream fetched on demand
via the same-origin static cache. No card, transcript or audio is part of this
request. No sync or quiz journal changes. To rebuild, run
`python3 scripts/build-ja-readings.py /path/to/ipadic-archive.tar.gz`.
The script pins the source archive and embeds the redistribution notice
(also in IPADIC-NOTICE.txt). When updating, version the filename and update
the row count in readingIndex. Keep the optional asset out of initial precache.
