const {test}=require('node:test');
const assert=require('node:assert/strict');
const words=require('../word-quiz');
const merge=require('../sync-merge');
const jp=words.japanese;
const span=(text,value)=>[text.indexOf(value),text.indexOf(value)+value.length];
function example(ja='よく電話で話しています。',ko='자주 전화로 이야기하고 있어요.'){
  return jp.define({ja,ko,jaRange:span(ja,'話しています'),koRange:span(ko,'이야기하고 있어요'),
    answers:['話してます','はなしています'],explanation:'회화에서 い를 생략할 수 있다.',priority:'essential',createdAt:1});
}
const proposal=entries=>({kind:jp.proposalKind,version:1,entries});
test('Japanese ranges allow contiguous suffixes without English word boundaries, with explicit equivalents',()=>{
  const entry=example(),prompt=jp.resolve(jp.source(entry),entry);
  assert.equal(prompt.en.target,'話しています');assert.equal(prompt.ko.target,'이야기하고 있어요');
  for(const answer of ['話しています','話してます','はなしています',' 話してます '])assert.ok(jp.grade(answer,prompt));
  for(const answer of ['話した','話していません','話す',''])assert.equal(jp.grade(answer,prompt),false);
  assert.throws(()=>jp.define({...entry,jaRange:[2,2]}));
  assert.throws(()=>jp.define({...entry,answers:['話してます','話してます']}));
});
test('Japanese journal merges independent offline attempts without touching English records',async()=>{
  const entry=example();
  const english={id:'id:number:7',en:'A test',ko:'시험'};
  const enDef=await words.define(english,{en:[2,6],ko:[0,2]});
  const base=words.append({},[['definition',enDef.id,enDef]]);
  const synced=jp.apply(base,proposal([entry])).settings;
  const left=jp.append(synced,[['attempt',crypto.randomUUID(),{target:entry.id,at:2,verdict:'correct',retest:0}]]);
  const right=jp.append(synced,[['attempt',crypto.randomUUID(),{target:entry.id,at:3,verdict:'wrong',retest:0}]]);
  merge.verifyWordJournal(left,right);
  const union={...left,...right};
  assert.equal(jp.records(union).attempts.length,2);
  assert.deepEqual(words.records(union),words.records(base));
  const key='japaneseQuiz.v1:definition:'+entry.id;
  assert.throws(()=>merge.verifyWordJournal(left,{...right,[key]:{...entry,explanation:'different'}}),/Conflicting/);
  assert.throws(()=>merge.verifyWordJournal({}, {[key]:{...entry,jaRange:[-1,2]}}));
});
test('private Japanese batches are idempotent and reject duplicates or deleted IDs atomically',()=>{
  const entry=example(),doc=proposal([entry]);
  const first=jp.apply({},doc);assert.equal(first.added,1);
  const replay=jp.apply(first.settings,doc);assert.equal(replay.added,0);assert.equal(replay.skipped,1);
  const duplicate=jp.define(entry);
  assert.equal(jp.apply(first.settings,proposal([duplicate])).blocked,1);
  const retired=jp.append(first.settings,[['retire',entry.id,true]]);
  assert.equal(jp.apply(retired,doc).blocked,1);
  assert.equal(jp.records(retired).retired.has(entry.id),true);
});

test('register and situation are optional tags in the unchanged explanation field',()=>{
 const legacy=example(),tagged=jp.classifiedExplanation('회화 표현','polite','직장');
 const casual=jp.classifiedExplanation('','casual','일상');
 assert.deepEqual(jp.classification(legacy.explanation),{register:'unclassified',situation:'unclassified',text:legacy.explanation});
 assert.deepEqual(jp.classification(tagged),{register:'polite',situation:'직장',text:'회화 표현'});
 assert.ok(jp.matches(tagged,'polite','직장'));assert.ok(!jp.matches(tagged,'casual','all'));assert.ok(!jp.matches(tagged,'polite','일상'));
 assert.ok(jp.matches(casual,'casual','일상'));assert.ok(jp.matches(legacy.explanation,'all','all'));assert.ok(!jp.matches(legacy.explanation,'polite','all'));
 const partial=jp.classifiedExplanation('','polite','unclassified');assert.equal(jp.classification(partial).situation,'unclassified');
 assert.equal(jp.classificationLabel(tagged),'존댓말 · 직장');
 const entry=jp.define({...legacy,explanation:tagged});
 assert.deepEqual(Object.keys(entry).sort(),Object.keys(legacy).sort());assert.equal(jp.apply({},proposal([entry])).added,1);
});
test('explicit mixed-script readings do not erase meaningful register distinctions',()=>{
 const entry=example(),prompt=jp.resolve(jp.source(entry),entry);
 assert.ok(jp.grade('はなしています',prompt));assert.ok(!jp.grade('はなしてる',prompt));
});

test('deferred review events merge without changing Japanese definitions or attempts',()=>{
  const entry=example(),base=jp.apply({},proposal([entry])).settings;
  const request={target:entry.id,type:'meaning',memo:'synthetic memo',at:2};
  const rid=crypto.randomUUID(),left=jp.appendReview(base,'request',request,rid);
  const right=jp.appendReview(base,'request',{...request,type:'answers',memo:''});
  merge.verifyWordJournal(left,right);
  const sync=merge.create(['srs_settings_v1']);
  const wrap=settings=>({srs_settings_v1:JSON.stringify(settings)});
  const union=JSON.parse(sync.mergeSnapshots(wrap(left),wrap(right),true,false).srs_settings_v1);
  assert.equal(jp.reviews(union).requests.length,2);
  const retry=JSON.parse(sync.mergeSnapshots(wrap(union),wrap(left),false,false).srs_settings_v1);
  assert.deepEqual(jp.reviews(retry),jp.reviews(union));
  assert.deepEqual(jp.reviews(JSON.parse(sync.compactSnapshots([{slot:0,data:wrap(left),revisions:{srs_settings_v1:[1,0]}},{slot:1,data:wrap(right),revisions:{srs_settings_v1:[2,0]}}]).srs_settings_v1)),jp.reviews(union));
  assert.deepEqual(jp.records(union),jp.records(base));
  const checked=jp.appendReview(union,'status',{request:rid,status:'reviewed',at:3});
  const applied=jp.appendReview(checked,'status',{request:rid,status:'applied',at:4});
  assert.equal(jp.reviews({...applied,...checked}).requests.find(r=>r.id===rid).status,'applied');
  const question=jp.appendReview(applied,'question',{target:entry.id,question:'synthetic question',answer:'synthetic response',at:5});
  assert.equal(jp.reviews(question).questions.length,1);
  assert.deepEqual(jp.records(question),jp.records(base));
  assert.throws(()=>jp.appendReview(base,'request',{...request,target:crypto.randomUUID()}));
  assert.throws(()=>jp.appendReview(base,'request',{...request,memo:'x'.repeat(1001)}));
  assert.throws(()=>jp.appendReview(base,'status',{request:rid,status:'reviewed',at:2}));
  assert.throws(()=>merge.verifyWordJournal(left,jp.appendReview(base,'request',{...request,memo:'changed'},rid)),/Conflicting/);
  assert.equal(jp.appendReview(left,'request',request,rid)['japaneseReview.v1:request:'+rid].memo,request.memo);
});

test('approved corrections atomically retire the source and preserve attempts, apply status, and retry on either device',async()=>{
  const before=example(), r1=crypto.randomUUID(),r2=crypto.randomUUID();
  let base=jp.apply({},proposal([before])).settings;
  for(const id of [r1,r2])base=jp.appendReview(base,'request',{target:before.id,type:'meaning',memo:'fixture',at:2},id);
  base=jp.append(base,[['attempt',crypto.randomUUID(),{target:before.id,at:3,verdict:'wrong',retest:0}]]);
  const after=jp.define({...before,explanation:'Corrected explanation',createdAt:4},await jp.correctionIdentity('definition',before.id));
  const row={before,after,requests:[r1,r2]};
  const doc={kind:jp.correctionKind,version:1,entries:[row]};
  const left=await jp.applyCorrections(base,doc),right=await jp.applyCorrections(base,doc);
  assert.equal(left.added,1);assert.deepEqual(left,right);
  merge.verifyWordJournal(left.settings,right.settings);
  const journal=jp.records(left.settings);
  assert.ok(journal.retired.has(before.id));assert.ok(!journal.retired.has(after.id));
  assert.equal(journal.definitions.length,2);assert.deepEqual(journal.attempts,jp.records(base).attempts);
  assert.ok(jp.reviews(left.settings).requests.every(r=>r.status==='applied'));
  const replay=await jp.applyCorrections(left.settings,doc);
  assert.equal(replay.skipped,1);assert.equal(replay.added,0);assert.equal(replay.blocked,0);
  assert.deepEqual(replay.settings,left.settings);
  const stale=await jp.applyCorrections(jp.append(base,[['retire',before.id,true]]),doc);
  assert.equal(stale.blocked,1);
  const changed=await jp.applyCorrections(base,{...doc,entries:[{...row,before:{...before,explanation:'Other baseline'}}]});
  assert.equal(changed.blocked,1);assert.equal(changed.settings,base);
  const wrongRequest=await jp.applyCorrections(base,{...doc,entries:[{...row,requests:[crypto.randomUUID()]}]});
  assert.equal(wrongRequest.blocked,1);
  const competing={...doc,entries:[{...row,after:{...after,explanation:'Competing revision'}}]};
  assert.equal((await jp.applyCorrections(left.settings,competing)).blocked,1);
  const alternate=await jp.applyCorrections(base,competing);
  assert.throws(()=>merge.verifyWordJournal(left.settings,alternate.settings),/Conflicting/);
  const changedGrade=jp.append(base,[['manage',crypto.randomUUID(),{target:before.id,field:'priority',value:'supplementary',at:3}]]);
  assert.equal((await jp.applyCorrections(changedGrade,doc)).blocked,1);
  const duplicate=jp.define({...before,createdAt:2});
  const duplicateBase=jp.append(base,[['definition',duplicate.id,duplicate]]);
  assert.equal((await jp.applyCorrections(duplicateBase,doc)).blocked,1);
  const before2=example(),after2=jp.define({...before2,explanation:'another',createdAt:4},await jp.correctionIdentity('definition',before2.id));
  const batch={...doc,entries:[row,{before:before2,after:after2,requests:[crypto.randomUUID()]}]};
  assert.equal((await jp.applyCorrections(base,batch)).settings,base);
  await assert.rejects(jp.correctionProposal({...doc,entries:[{...row,after:{...after,id:before.id,cardId:before.id}}]}),/Invalid/);
});

test('Literal annotations preserve definitions, review history and merge safely',()=>{
  const entry=example(), second=jp.define({ja:'毎日休んでいます。',ko:'매일 쉬고 있어요.',jaRange:[2,8],koRange:[3,8],createdAt:1});
  const initial=jp.apply({},proposal([entry,second])).settings;
  const base=jp.append(initial,[['attempt',crypto.randomUUID(),{target:entry.id,at:2,verdict:'correct',retest:0}]]);
  const row={id:crypto.randomUUID(),target:entry.id,previous:null,ja:entry.ja,ko:entry.ko,text:'자주 전화로 이야기를 하고 있습니다.'};
  const make=entries=>({kind:jp.literalKind,version:1,entries});
  const first=jp.applyLiterals(base,make([row]));
  assert.equal(first.added,1);
  assert.deepEqual(jp.records(first.settings),jp.records(base));
  assert.equal(jp.literals(first.settings).get(entry.id).text,row.text);
  assert.equal(jp.applyLiterals(first.settings,make([row])).skipped,1);
  assert.equal(jp.applyLiterals(base,make([{...row,ja:'stale source'}])).blocked,1);
  assert.equal(jp.applyLiterals(jp.append(base,[['retire',entry.id,true]]),make([row])).blocked,1);
  const later={...row,id:crypto.randomUUID(),previous:row.id,text:'자주 전화로 이야기하고 있습니다.'};
  const revised=jp.applyLiterals(first.settings,make([later]));
  assert.equal(jp.literals(revised.settings).get(entry.id).text,later.text);
  assert.equal(jp.applyLiterals(revised.settings,make([{...row,id:crypto.randomUUID()}])).blocked,1);
  const other={id:crypto.randomUUID(),target:second.id,previous:null,ja:second.ja,ko:second.ko,text:'매일 쉬고 있습니다.'};
  const independent=jp.applyLiterals(base,make([other])).settings;
  merge.verifyWordJournal(first.settings,independent);
  assert.equal(jp.literals({...first.settings,...independent}).size,2);
  const competing=jp.applyLiterals(base,make([{...row,id:crypto.randomUUID(),text:'다른 직역'}])).settings;
  assert.throws(()=>merge.verifyWordJournal(first.settings,competing),/Conflicting Japanese literal/);
  assert.throws(()=>words.validateJournals({...base,['japaneseLiteral.v1:'+row.id]:{target:entry.id,previous:later.id,text:row.text}}),/Incomplete/);
  const invalid=jp.applyLiterals(base,make([row,{...other,ko:'stale'}]));
  assert.equal(invalid.settings,base);
});

test('Japanese display meanings preserve immutable definitions, literals and progress on import, edit and restore',()=>{
  const d=example(),id=()=>crypto.randomUUID();
  const original=jp.apply({},proposal([d])).settings;
  const literal={id:id(),target:d.id,previous:null,ja:d.ja,ko:d.ko,text:'자주 전화로 이야기하고 있습니다.'};
  const initial=jp.applyLiterals(original,{kind:jp.literalKind,version:1,entries:[literal]}).settings;
  const base=jp.append(initial,[['attempt',id(),{target:d.id,at:3,retest:0,verdict:'correct'}],
    ['manage',id(),{target:d.id,field:'favorite',at:4,value:true}]]);
  const row={id:id(),target:d.id,ja:d.ja,ko:d.ko,parents:[],natural:'자주 통화해요.',range:[3,7]};
  const doc=(...entries)=>({kind:jp.meaningKind,version:1,entries});
  const updated=jp.applyMeanings(base,doc(row)).settings;
  const view=jp.meaningView(updated);
  assert.equal(view.definitions[0].ko,row.natural);
  assert.equal(jp.literals(updated).get(d.id).text,literal.text);
  assert.deepEqual(jp.records(updated),jp.records(base));
  assert.deepEqual(jp.applyMeanings(updated,doc(row)).settings,updated);
  assert.throws(()=>jp.applyMeanings(base,doc(row,{...row,id:id()})));
  for(const patch of [{ja:'変更'},{ko:'수정'},{range:[1,33]},{parents:[id()]},{target:id()}])
    assert.throws(()=>jp.applyMeanings(base,doc({...row,...patch})));
  const retired=jp.append(updated,[['retire',d.id,true]]);
  assert.throws(()=>jp.applyMeanings(retired,doc(row)));
  words.validateJournals(retired);
  const edit={...row,id:id(),parents:[row.id],natural:'자주 전화해요.'};
  const left=jp.applyMeanings(updated,doc(edit)).settings;
  assert.equal(jp.applyMeanings(left,doc(row)).settings,left);
  const right=jp.applyMeanings(updated,doc({...edit,id:id(),natural:'자주 얘기해요.'})).settings;
  merge.verifyWordJournal(left,right);
  const both={...left,...right},conflict=jp.meaningView(both);
  assert.equal(conflict.definitions[0].ko,d.ko);
  assert.throws(()=>jp.applyMeanings(both,doc({...edit,id:id()})));
  const resolved=jp.applyMeanings(both,doc({...edit,id:id(),parents:conflict.heads.get(d.id).map(e=>e.id)})).settings;
  assert.equal(jp.meaningView(resolved).definitions[0].ko,edit.natural);
  const key='japaneseMeaning.v1:'+row.id;
  assert.throws(()=>merge.verifyWordJournal(updated,{[key]:{...row,natural:'변경'}}));
  assert.throws(()=>words.validateJournals({...base,[key]:{...row,parents:[row.id]}}));
  merge.verifyWordJournal(resolved,base);
});

test('Japanese mixed spellings keep compounds, kana anchors and variant boundaries',()=>{
  const p={en:{target:'今日の朝に行く'},answers:['きょうのあさにいく','明日の夜に帰る','あしたのよるにかえる']};
  for(const a of ['今日のあさに行く','きょうの朝にいく','今日の朝にいく','あしたの夜に帰る'])assert.ok(jp.grade(a,p),a);
  for(const a of ['今ょうの朝に行く','今日のあさへ行く','今日のあさに帰る','今日のよるに行く','きょうの朝にいった','きょうの 朝にいく。'])assert.equal(jp.grade(a,p),false,a);
  assert.ok(jp.grade('きょうの 朝にいく。',p,true));
  assert.ok(jp.grade('コーヒーをのんで帰る',{en:{target:'コーヒーを飲んで帰る'},answers:['コーヒーをのんでかえる']}));
});
test('ambiguous, unpaired and oversized readings fall back to explicit answers',()=>{
  const p={en:{target:'花の色'},answers:['はなののいろ']};
  assert.equal(jp.grade('花のいろ',p),false);
  assert.ok(jp.grade('はなののいろ',p));
  assert.equal(jp.grade('はなの色',{...p,answers:[]}),false);
  const many={en:{target:'木の'.repeat(60)},answers:['の'.repeat(190)]};
  assert.equal(jp.grade('きの木の',many),false);
  assert.ok(jp.grade(many.answers[0],many));
});

test('speech-only readings load once, fail closed and leave explicit grading unchanged',async t=>{
  const prompt={en:{target:'公園です'},answers:['こうえんです']};
  const raw=require('node:fs').readFileSync(require.resolve('../ja-readings-v1.bin'));
  let calls=0;
  t.mock.method(globalThis,'fetch',async path=>{
    calls++;
    assert.equal(path,'./ja-readings-v1.bin');
    if(calls===1)throw Error('offline');
    return new Response(raw);
  });
  assert.equal(jp.grade('講演です',prompt),false);
  assert.equal(jp.grade('公園です',prompt,true),true);
  assert.equal(calls,0);
  assert.equal(await jp.matchSpeechReading('講演です',prompt),'');
  assert.equal(await jp.matchSpeechReading('講演 です。',prompt),'こうえんです');
  assert.equal(await jp.matchSpeechReading('講演でした',prompt),'');
  assert.equal(await jp.matchSpeechReading('講演で',prompt),'');
  assert.equal(await jp.matchSpeechReading('講演です',{en:{target:'公園です'},answers:[]}),'こうえんです');
  assert.equal(await jp.matchSpeechReading('橋を渡る',{en:{target:'箸を渡る'},answers:[]}),'はしをわたる');
  assert.equal(await jp.matchSpeechReading('☃',{en:{target:'☂'},answers:[]}),'');
  assert.equal(calls,2);
});
