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

## 독해 단어장 설계 결정

### 메뉴와 학습 단위

- 영어의 기존 ‘전체 단어’는 ‘템플릿 단어’로 표시할 계획이다. 원문 범위, 정답 표기, 학습 기록과 기존 문장 빈칸 시험을 유지한다. ‘독해 단어’는 별도의 목록과 복습 기록을 갖는다.
- 독해 카드는 기본형과 해당 문맥의 한국어 뜻 하나를 한 쌍으로 한다. 다의어는 뜻별 카드로 관리한다. 복습 간격은 기존 규칙을 따르고 정답률과 다음 복습일은 카드별로 관리한다. Memory 안의 문명 크레딧은 공통 지급하며 Loop 육성 기록은 합치지 않는다.

### 등록과 검토

- Loop 연습에서 선택한 표현과 해당 원문을 등록 대기함으로 받는 방안을 우선한다. 대기 중인 항목은 출제하지 않는다. AI 일괄 분석 후 개별 수정·삭제와 일괄 승인을 지원할 계획이다.
- Memory에서도 원문을 붙여넣고 표현을 선택하거나 단어와 뜻을 함께 직접 입력한다. 직접 입력에는 원문이 필요 없다. 뜻과 원문이 모두 없으면 등록할 수 없다.
- AI는 활용형을 기본형으로 바꾸고 원문 용법에 맞는 한국어 뜻 하나를 짧은 사전형으로 제시한다. 직접 입력한 뜻은 유지한다. 모든 등록 경로에서 해당 의미를 분명히 보여주는 짧은 영어 예문(권장 5~9단어)과 해석을 생성하고 대상 표현을 표시한다.
- 기존 기본형과 일치하면 등록한 뜻 목록과 새 뜻을 나란히 보여준다. 중복이면 취소하고 다른 의미는 별도 카드로 추가할 수 있다. 기존 기록을 덮어쓰지 않는다.

### 시험과 참고 자료

- 첫 버전은 영어 기본형과 대상 표현을 강조한 짧은 영어 예문을 함께 보여주고 한국어 뜻을 직접 입력받는다. 공백을 제외한 등록 정답과 일치해야 한다. 유의어와 다른 문맥의 뜻은 오답이다. 역방향·빈칸·자가 채점은 제외한다.
- 제출 후 정답, 예문 해석, 출처와 펼쳐보는 참고 원문을 제공한다. 참고 원문은 대상 표현이 쓰인 문장만 보관하고 중복 저장을 피한다. 전체 대화와 음성은 복제하지 않는다.
- 이 절은 제품 설계 기록이다. 앱 간 전달, 저장소와 동기화·백업 확장, AI 호출과 비용은 용량·보안·호환성 검토와 별도 승인 후 구현한다. 현재 운영 경로와 데이터에는 변경이 없다.

### 전송 구현 및 안전장치

- 기존 delta 동기화에 등록된 Memory 기기가 전송 전용 난수 코드(rv1 형식)를 발급·폐기한다. 새 발급은 이전 연결을 해제한다. Loop에는 전송 전용 코드만 입력하며 백업에는 포함하지 않는다. Worker는 해시만 보관하며, 전송 코드로 기존 동기화·제안함·독해 수신/삭제/발급을 사용할 수 없다. 같은 github.io origin 내 앱의 브라우저 저장소 자체를 격리하는 것은 아니다.
- 한 번에 최대 10개, 32 KiB, 미수신 묶음 최대 16개를 기존 KV의 별도 namespace prefix에 보관한다. 만료로 분실시키지 않는다. 묶음/항목 UUID로 재시도를 멱등 처리하고, 수신 완료는 기존 동기화의 Worker 재조회에서 기록을 확인한 뒤에만 ACK한다. 수신 전 기기/Worker 일치는 기존 canonical 무결성 검사(키 순서 및 사용하지 않는 이전 문법 기본값 정규화)로 판별하고 로컬 변경·dirty·충돌 검사는 유지한다. 전송에 실패하면 Loop의 동일 UUID 재시도 기록을 보존한다. 성공 이력과 대기 기록은 기존 Loop ZIP에 포함한다.
- AI와 전송은 자동 실행하지 않는다. Memory에서 가져오기 버튼을 누르면 대기함으로만 받아온다. AI는 선택한 최대 10개에서 명시적으로 호출하고 25초 제한을 둔다. 기존 API 및 Free plan을 유지한다.
- data-reading-vocab은 enabled. UI를 중단하려면 disabled로 되돌리고 서비스 워커 캐시를 갱신한다. 기존 기록을 삭제하지 않는다. 실제 활성화 전 기존 필수 CI, 격리 Worker canary, 기존 동기화·복구·혼합 버전·계정 용량과 실제 Loop 연동을 확인한다. Worker 운영 배포는 승인된 workflow를 사용한다.
