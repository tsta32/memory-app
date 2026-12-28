# Sentence-based word quiz

## Scope and current status

A word question hides one contiguous English span and highlights its counterpart
in the full Korean sentence. The answer is the exact source slice, including
tense, number and multiword spelling. Surrounding punctuation remains visible
in the source sentence. Typed answers and voice transcripts use the same
sentence grading normalization, including punctuation handling. The main-screen action is
**시작하기 (단어시험)** below the original start button, using the existing quiz
full-screen card layout and a teal highlight in both themes. Correct answers
advance automatically on the first pass. Correct retest answers wait for
confirmation. First attempts, both retest stages, and due reviews show the
selected expression's fully masked silhouette inside the English blank.
The silhouette preserves spaces so learners can see each word's length.
**복습 시작 (단어시험)** selects only due word targets. An exact speech match keeps the pronunciation results
visible for five seconds, as in the sentence quiz.

The app implements the quiz, management dialog, word-only study history,
and backup and sync integration. The production HTML enables the feature.
Browser tests enable it in synthetic profiles. The word quiz reuses the
sentence quiz microphone and securely scoped voice key. Pronunciation uses
the exact blank expression as the reference, and only the independent voice
transcript is graded. A mismatch waits for a verdict before journaling. Private initial candidates may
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

## Remote range delivery

Send approved range batches through the existing authenticated private proposal
workflow. A batch contains only stable sentence IDs, target UUIDs, exact
English and Korean offsets, and source hashes. An explicit replacement can
include the old target UUID. The sender checks the fresh catalog and reads the
current Worker journal privately to reject a stale source or conflict.
Keep batches to 100 entries and under the shared 32 KiB limit. No new secret,
service, scheduled job, or snapshot key is required.

The updated app requests range batches together with sentence batches in its
ordinary foreground sync. Older clients receive only sentence batches. The
device checks the source against its synchronized copy, appends definitions
to the existing word journal, and retires a replaced target without removing
its history. Duplicate ranges and repeated deliveries are skipped. The batch
does not change sentence text or write any study attempts. A source edit
invalidates the old range. Review the updated source and send replacement
offsets as a new target.

A queue receipt is pending delivery. To verify a delivered batch, refresh the
catalog and run the same private publisher for the same immutable file. Its
read-only preflight reports whether the Worker already has the ranges. Keep the
file importer available for recovery.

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
malformed data. Word records use the existing device storage and combined
snapshot limits. If the Worker rejects an upload, device records are retained
and the existing sync status reports the failure. Validate expected long-term
growth, the combined snapshot, request usage and free-tier capacity before
enabling.

Before activation verify seeded and old profiles, cross-version device
merge, offline concurrent edits and attempts, compact and legacy backup
restore, rollback, storage limits, private import and unchanged sentence
statistics. Then test the start button, theme contrast and mobile quiz
flow. The owner approved production activation before installed iPhone and
Chromebook validation, the mixed-version restore and rollback drill, and
review of actual account usage against free-tier limits. For rollback,
disable word writes first and preserve a current backup from an updated client.
If an older restore loses word records, restore that backup using the updated
client and verify the journal before reconnecting sync.

### 학습 화면에서 복습 선택

영어 문장·단어와 일본어 표현은 학습 방식을 선택한 뒤 같은 시험 시작 버튼을 사용한다.

- 일반 학습은 기존 출제 규칙과 일정을 따른다. 기한 복습은 복습 시점에 도달한 카드만 출제하고 일정을 갱신한다.
- 자유 복습은 선택한 범위에서 풀이 이력이 있는 카드만 기한과 관계없이 출제한다. 자동 등급은 이때 보조도 포함한다. 다음 복습일과 단계는 유지된다.
- 영어 문장은 기존 연습 처리로 최초 정답과 오류 통계를 유지한다. 영어 단어와 일본어 표현은 시도 기록으로 일정을 계산하므로 자유 복습 결과를 해당 회차에만 표시한다.
- 일본어 출제 필터에서 즐겨찾기와 누적 재도전 기준(기본 3회)을 동시에 적용할 수 있다. 재시험 오답은 기준에 중복 합산하지 않는다.

### 학습 설정 복원

영어·일본어 학습 화면의 마지막 선택은 시험 시작과 무관하게 기존 설정 객체에 보관한다. 출제 순서, 유효한 문제 수, 학습 등급과 방식, 직역 표시, 즐겨찾기, 재도전 필터와 횟수, 옵션 펼침 상태를 언어별로 복원한다. 영어는 문장 유형, 단어 대상, 선택 챕터와 실전 참조 챕터를, 일본어는 말투와 상황을 함께 복원한다. 일반 챕터의 빈 선택은 전체다. 삭제된 챕터와 유효하지 않은 옵션은 무시한다. 기존 설정 저장·병합·백업 규칙을 사용하며 복원 시 시험을 시작하거나 일정을 변경하지 않는다.
