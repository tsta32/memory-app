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
