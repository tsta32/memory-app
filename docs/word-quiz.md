# Sentence-based word quiz

## Scope and current status

A word question hides one contiguous English span and highlights its counterpart
in the full Korean sentence. The answer is the exact source slice, including
tense, number and multiword spelling. The main-screen action is
**시작하기 (단어시험)** below the original start button, using the existing quiz
layout and a teal highlight in both themes.

The draft implements the quiz, management dialog, word-only study history,
and backup and sync integration. The checked-in HTML leaves the feature off.
Browser tests enable it in synthetic profiles. Private initial candidates may
be prepared separately from a verified catalog and must stay out of this repository.

## Range identity and editing

A definition contains a fresh target UUID, the existing stable sentence
identity, English and Korean half-open UTF-16 ranges, and SHA-256 of the exact
pair of source strings. Neither the source strings nor a generated
translation or answer is copied into the definition. Whole English words
may form a single span. Korean ranges are selected according to their
context in the source sentence. A source mismatch, invalid range, or deleted
sentence disables a question. Adjusting either range creates a new UUID and
retires the old one, so a different expression never receives its study
history. A sentence can have multiple independent targets. Duplicate active
English–Korean pairs are suppressed in the queue using existing English
normalization. Distinct meanings can remain separate.

The range editor opens from the home screen and lets the user select
spans in both source strings. A private proposal import can add range
metadata with the same stable sentence identity and source hash after the
existing sentence proposal is applied. Validate identity, ranges and source
hash against the importing device before activation. Keep actual range
proposals private. There is no inference service at quiz time.

## Approved persistence and activation gates

Extend the JSON object inside the existing synced and backed-up
`srs_settings_v1` entry with flat, versioned `wordQuiz.v1:` keys. Keep the
existing seven snapshot keys, Worker, KV, delta transport, authentication
and sentence IDs. Reserve distinct immutable keys with UUIDs for definitions,
retirements and individual study events. Study events contain only the target
UUID, verdict, timing and scheduling inputs. Do not store raw answers or
duplicate sentence text.

The deployed settings reader ignores unknown keys. Its settings saver reads
and changes known fields on the existing object, and the current slot merge
unions disjoint top-level keys. Thus a new and old reader can merge
independently created records without making an entire word profile a
last-writer-wins field. A restored backup can merge disjoint records as
well. The updated non-compact restore preserves disjoint journal keys and checks
immutable record collisions before writing. Older app builds may still replace
the settings object on legacy restore. Update both devices and take a verified
backup before syncing new word records. Disable word writes during a mixed
version rollback until round-trip and restore preservation have been
verified. Keep the backed-up records and do not overwrite them with an old
backup. No private catalog or exporter schema change is required.

The word queue projects word-only SRS and statistics from word events using
the existing grading, manual verdict, interval and retest rules. This
projection never updates sentence card schedules, error history,
manual-correct totals or trends. Same-target changes on two offline devices
retain both events. Order by timestamp and UUID for a deterministic replay;
deduplicate repeated delivery by UUID. A retirement hides its exact target
across devices and never transfers its history. A concurrent replacement
stays a separate UUID; equivalent active questions are deduplicated at
selection. Verify identical-ID/different-payload detection and stop on
malformed data. New writes stop at a 64 KiB word-journal ceiling or when the app reports
insufficient storage headroom. The ceiling is a local bound, independent of
Worker limits and account quotas. Validate expected long-term growth, the
combined snapshot, request usage and free-tier capacity before enabling.
The app keeps existing history when it reaches the ceiling.

Before activation verify seeded and old profiles, cross-version device
merge, offline concurrent edits and attempts, compact and legacy backup
restore, rollback, storage limits, private import and unchanged sentence
statistics. Then test the start button, theme contrast and mobile quiz
flow. The draft leaves activation, deployment and production data migration pending.
Validate installed iPhone and Chromebook clients, including mixed-version
restore and a rollback drill, before switching the HTML gate on. For rollback,
disable word writes first and preserve a current backup from an updated client.
If an older restore loses word records, restore that backup using the updated
client and verify the journal before reconnecting sync.
