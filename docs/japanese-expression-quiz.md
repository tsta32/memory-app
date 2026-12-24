# Japanese expression quiz

The language selector changes the existing study, all-words and card-management
views. Japanese mode hides the full-sentence tab and English-only controls.
English mode and its original records remain unchanged. The existing word
quiz renders a Japanese sentence with one contiguous blank and highlights the
matching Korean range using its original renderer and CSS (including in dark
mode). Japanese pronunciation remains out of scope. The AI practice mode is separate from deterministic blank review. Explicit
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


## AI situation practice

The Japanese study home offers a separate AI practice dialog. The built-in
bank contains 500 generic Korean prompts, categorized by relationship and
situation; it ships no fixed Japanese answers or private conversations.
Prompts are short, single Korean sentences, normally one clause and at most
two main meaning-bearing clauses (30 UTF-16 code units as a length guard).
Do not simplify away useful idioms, register or subtle pragmatic distinctions.
A session samples without replacement before recycling a category. Prompt
selection is local and offline. Free-text answers are sent only when the
learner requests assessment, using the existing AI Worker route, model and
request format. The request has a bounded response and a 30-second timeout;
no background calls or automatic API retries are added. Network or malformed
feedback failures leave the answer available to retry.

The coach evaluates native conversational idiom, collocation, word choice,
particles, endings, omission, register and intended nuance, not merely grammar
or intelligibility. Clearly awkward translationese is actionable even if
understandable. It accepts genuinely natural variants and treats style-only
choices and isolated spelling typos as non-registration outcomes. Corrected
examples are short, normally one clause and at most two main clauses in one
sentence; explanations focus on the key issue in one Korean sentence. An
already natural answer is retained without length-based rejection. The coach
omits uncertain alternative answers and requests at most two only after
checking the complete sentence formed by substituting each candidate into
the original blank. Before storing, the parser discards candidates that
repeat visible sentence context or introduce sentence-ending punctuation
outside the target, retains at most two candidates, and preserves the valid
primary correction. This guard cannot prove semantic equivalence; manual
review verdicts remain available. Existing stored definitions and schema are unchanged. If an explicit natural verdict contains
empty correction or explanation strings, display the original answer and a
neutral verdict message as fallbacks, without persisting the answer. Other
verdicts still require a nonempty correction and explanation. Only actionable unnatural usage can produce
a blank-review definition. Validate the corrected full sentence, unique Korean
and Japanese target substrings, acceptable answers, and the existing immutable
journal schema before writing. Save a new definition and wrong attempt together
using the existing capacity guard and identity/duplicate check. Do not store
the learner's raw answer or entire dialogue; the ordinary journal contains the
corrected Japanese, original Korean prompt, explanation and targets. The user
can undo an erroneous AI registration (retirement); a duplicate active
expression is not added or rescheduled. AI judgments are advisory; review uses
the existing deterministic grader and manual verdict. No schema, sync, Worker,
mailbox or credential changes are required. This does not imply the configured
AI API key is live; deployment verification includes a real user-authorized
assessment if it is available.

The owner requested retirement of the existing template expressions.
Management offers a deliberate bulk retirement of currently active Japanese
expressions with the count shown before confirmation, preserving definitions,
review history, English cards, and deletion records. Complete existing device
sync and take a backup first. An undelivered legacy mailbox batch may still
arrive; do not mark the reset verified until it is received/expired and both
devices match. Do not publish or import the original templates again.
