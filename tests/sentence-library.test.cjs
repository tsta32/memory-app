'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { catalog, checkDestination, run } = require('../scripts/sync-sentence-library.cjs');
const library = require('../sentence-library');
const overrides = require('../card-overrides');
const confusableCode = 'synthetic_sync_12345';
const newCardId = 'bc17a3e5-74d8-470b-80ae-ebe43e5ef06b';
const keys = ['srs_cards_v2','srs_chapters_v1','srs_settings_v1','srs_notes_v1','srs_trends_v1','srs_biz_sessions_v1','srs_error_history_v1'];
const chapters = [{ id: 4, name: 'Team category' }];
const cards = [
 { id: 1, en: 'A fictional project.', ko: '이전 한국어', context: '가상 문맥', priority: 'important', chapterId: 4, stage: 5, dueAt: 1200, ngCount: 3 },
 { id: 2, en: 'Sample standalone card.', ko: '별도 카드', chapterId: 4, userCardKey: '2107ec5d-1e14-4d44-a12c-2ff72de2edea' }
];
const baseline = { cards, nextId: 3 };
const current = structuredClone(baseline);
current.cards[0].ko = '변경한 한국어';
const edited = overrides.track(baseline, current, 'private-device-marker');
const snapshot = {
  __memorySyncSnapshotV1: { version: 1, keys }, srs_cards_v2: JSON.stringify(edited),
  srs_chapters_v1: JSON.stringify({ chapters }), srs_error_history_v1: '{"answer":"private-wrong-answer"}',
  srs_settings_v1: '{"key":"private-settings"}', srs_notes_v1: '{"note":"private-note"}'
};
snapshot.srs_trends_v1='[]';
snapshot.srs_biz_sessions_v1='[]';
const exported = catalog(snapshot, [confusableCode]);
const parsed = JSON.parse(exported.output);
assert.equal(parsed.cards.length, 2);
assert.equal(parsed.cards.find(card => card.id === 'id:number:1').category, 'Team category');
assert.deepEqual(parsed.cards.find(card => card.id === 'id:number:1').history.map(({field,before,after,userEdited})=>({field,before,after,userEdited})), [
  {field:'ko', before:'이전 한국어', after:'변경한 한국어', userEdited:true}
]);
for (const omitted of ['private-device-marker','private-wrong-answer','private-settings','private-note','dueAt','ngCount','stage']) {
  assert.equal(exported.output.includes(omitted),false);
}
const jp=require('../word-quiz').japanese;
const entry=jp.define({ja:'電話する。',ko:'전화한다.',jaRange:[0,4],koRange:[0,4],createdAt:1});
let reviewSettings=jp.append({},[['definition',entry.id,entry]]);
reviewSettings=jp.appendReview(reviewSettings,'request',{target:entry.id,type:'meaning',memo:'synthetic memo',at:2});
reviewSettings=jp.appendReview(reviewSettings,'question',{target:entry.id,question:'private question',answer:'private response',at:3});
const literal={id:require('node:crypto').randomUUID(),target:entry.id,previous:null,ja:entry.ja,ko:entry.ko,text:'전화를 한다.'};
reviewSettings=jp.applyLiterals(reviewSettings,{kind:jp.literalKind,version:1,entries:[literal]}).settings;
const reviewSnapshot={...snapshot,srs_settings_v1:JSON.stringify(reviewSettings)};
const reviewExport=catalog(reviewSnapshot);
assert.deepEqual(JSON.parse(reviewExport.output).japaneseExpressions,[{id:entry.id,ja:entry.ja,ko:entry.ko,literal:literal.text,literalId:literal.id}]);
assert.deepEqual(JSON.parse(catalog({...snapshot,srs_settings_v1:JSON.stringify(jp.append(reviewSettings,[['retire',entry.id,true]]))}).output).japaneseExpressions,[]);
assert.equal(JSON.parse(reviewExport.output).japaneseReviewRequests[0].memo,'synthetic memo');
assert.equal(JSON.parse(reviewExport.output).japaneseReviewRequests[0].definition.id,entry.id);
assert.equal(reviewExport.output.includes('private response'),false);
assert.equal(reviewExport.output.includes('private question'),false);
assert.throws(()=>catalog(reviewSnapshot,['synthetic memo']),/Possible credential/);
const compact = overrides.compact(edited, 'synthetic-generation');
const compactExport = catalog({ ...snapshot, srs_cards_v2: JSON.stringify(compact) });
const compactHistory = JSON.parse(compactExport.output).cards.find(card => card.id === 'id:number:1').history;
assert.deepEqual(compactHistory.map(({ field, beforeKnown, before, after, userEdited }) =>
  ({ field, beforeKnown, before, after, userEdited })), [
  { field: 'ko', beforeKnown: false, before: null, after: '변경한 한국어', userEdited: true }
]);
assert.equal(compactExport.output.includes('private-device-marker'), false);
assert.equal(compactExport.output.includes('synthetic-generation'), false);
const injected = {...snapshot, srs_cards_v2: JSON.stringify({cards:[{...cards[0],en:confusableCode}]})};
assert.throws(() => catalog(injected,[confusableCode]), /Possible credential/);
const document = { kind: 'memory-app-sentence-proposals', version: 1, changes: [
  {id:'id:number:1',before:{ko:'이전 한국어'},after:{ko:'저장소 한국어'}},
  {id:newCardId,before:null,after:{en:'A synthetic addition.',ko:'새 가상 문장',category:'New category'}}
]};
const imported = library.importChanges(edited,chapters,document,overrides,100,9);
assert.equal(imported.state.cards.length,3);
assert.equal(imported.state.cards[0].ko,'변경한 한국어');
assert.equal(imported.state.cards[0].dueAt,1200);
assert.equal(imported.state.cards[0].ngCount,3);
assert.equal(imported.state.editConflicts[0].field,'ko');
assert.deepEqual(imported.state.editConflicts[0].variants.map(v=>v.value).sort(),['변경한 한국어','저장소 한국어'].sort());
assert.equal(imported.chapters[1].id,9);
assert.equal(library.importChanges(imported.state,imported.chapters,document,overrides,200).changed,false);
const duplicate = { ...document, changes:[{...document.changes[1],after:{...document.changes[1].after,en:' A FICTIONAL PROJECT! '}}] };
assert.equal(library.importChanges(baseline,chapters,duplicate,overrides,200).duplicates,1);
assert.equal(library.importChanges(baseline,chapters,document,overrides,100).state.cards[0].ko,'저장소 한국어');

(async()=>{
  const request=jp.reviews(reviewSettings).requests[0];
  const replacement=jp.define({...entry,explanation:'synthetic revised',createdAt:4},await jp.correctionIdentity('definition',entry.id));
  const applied=await jp.applyCorrections(reviewSettings,{kind:jp.correctionKind,version:1,entries:[{before:entry,after:replacement,requests:[request.id]}]});
  assert.equal(applied.added,1);
  const correctionExport=JSON.parse(catalog({...reviewSnapshot,srs_settings_v1:JSON.stringify(applied.settings)}).output).japaneseReviewRequests[0];
  assert.deepEqual(correctionExport.replacement,replacement);
  assert.equal(correctionExport.replacementRetired,false);
  assert.equal(correctionExport.retired,true);
  assert.equal(correctionExport.status,'applied');
  const repo = fs.mkdtempSync(path.join(os.tmpdir(),'private-catalog-fixture-'));
  const env = {GH_TOKEN:'synthetic-github-token',MEMORY_APP_SYNC_CODE:confusableCode};
  try {
    const remote=()=> 'https://github.com/example/private-memory.git';
    const verify = visibility => (url,{headers}) => {
      assert.equal(url,'https://api.github.com/repos/example/private-memory');
      assert.equal(headers.Authorization,'Bearer '+env.GH_TOKEN);
      return {ok:true,json:async()=>({private:visibility==='private',visibility,full_name:'example/private-memory'})};
    };
    let reads=0;
    await assert.rejects(run(repo,{env,assertPrivate:(r,t)=>checkDestination(r,t,verify('public'),remote),
      fetcher:async()=>{reads++;return snapshot;}}), /private GitHub/);
    assert.equal(reads,0);
    const access=(r,t)=>checkDestination(r,t,verify('private'),remote);
    const fetcher=async(code)=>{assert.equal(code,confusableCode);reads++;return snapshot;};
    assert.equal(await run(repo,{env,assertPrivate:access,fetcher}),2);
    const statusPath=path.join(repo,'memory-library/status.json');
    const lastStatus=fs.readFileSync(statusPath,'utf8');
    assert.equal(JSON.parse(lastStatus).catalogSha256,exported.sha256);
    await assert.rejects(run(repo,{env,assertPrivate:access,fetcher:async()=>{throw Error('offline');}}),/offline/);
    assert.equal(fs.readFileSync(statusPath,'utf8'),lastStatus);
    assert.equal(reads,1);
    const status=JSON.parse(lastStatus);
    assert.equal(status.uploadEvidence,null);
    const evidence={version:1,scope:'worker-stored-snapshot',snapshotSha256:status.snapshotSha256,clientUploadAt:status.checkedAt};
    const withEvidence={...snapshot,__memorySyncSnapshotV1:{...snapshot.__memorySyncSnapshotV1,uploadEvidence:evidence}};
    assert.equal(await run(repo,{env,assertPrivate:access,fetcher:async()=>withEvidence}),2);
    const savedWithEvidence=fs.readFileSync(statusPath,'utf8');
    assert.deepEqual(JSON.parse(savedWithEvidence).uploadEvidence,evidence);
    withEvidence.__memorySyncSnapshotV1.uploadEvidence={...evidence,snapshotSha256:'0'.repeat(64)};
    await assert.rejects(run(repo,{env,assertPrivate:access,fetcher:async()=>withEvidence}),/does not match/);
    assert.equal(fs.readFileSync(statusPath,'utf8'),savedWithEvidence);

  }finally{fs.rmSync(repo,{recursive:true,force:true});}
  console.log('Passed private destination, allowlisted export, preference history, fresh status and conflict-safe imports.');
})().catch(error=>{console.error(error);process.exitCode=1;});
