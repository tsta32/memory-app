# English display translations

The original English and Korean strings stay authoritative for grading, ranges,
history, exports and AI context. The sentence prompt (including speech), list
and editor can display natural and literal translations. Context mode never
reveals translations. The word quiz retains its original highlighted Korean
source even if the optional extra literal line is off. The editor saves the
two display fields together independently of the original sentence editor.

Use the existing private sentence import in Settings with version 1 kind
`memory-app-english-translations`. Import any new sentence proposals first.
Each entry contains a UUID id, stable target, exact en and ko, natural and
literal single-line strings and a sorted parents array (empty on first import).
The whole batch must match, including any existing heads. Identical retries
preserve later edits. A changed source hides old annotations. Concurrent
siblings are retained. Until resolved in the editor, the original wording
is shown. Saving after comparing versions references all current heads.

Immutable englishTranslation.v1: events and showEnglishLiteral use the existing
settings transport, storage limits and backup. No new endpoint, polling,
credential or template change. The filtered Worker catalog does not include
annotations, so it cannot authorize automatic replacement of edited meanings.
Use manual import on one current client and wait for normal sync. Update both
clients before use. Older builds ignore these fields. Preserve a current backup
before rollback. Never commit private batches to this repository.
