'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalize}=require('../sentence-library');
const {define,resolve,deduplicate,render}=require('../word-quiz');

const card={id:'id:number:1',en:'We identified the cause and followed up.',ko:'우리는 원인을 파악하고 후속 조치를 했다.'};
const indices=(text,part)=>[text.indexOf(part),text.indexOf(part)+part.length];
const ranges=(card,en,ko)=>({en:indices(card.en,en),ko:indices(card.ko,ko)});

test('original tense and multiword spelling are taken directly from the selected source',async()=>{
  const verb=await define(card,ranges(card,'identified','파악하고'));
  const phrase=await define(card,ranges(card,'followed up','후속 조치를 했다'));
  assert.notEqual(verb.id,phrase.id);
  assert.equal((await resolve(card,verb)).en.target,'identified');
  const prompt=await resolve(card,phrase);
  assert.equal(prompt.en.target,'followed up');
  assert.equal(prompt.ko.target,'후속 조치를 했다');
  assert.equal(prompt.en.before+prompt.en.target+prompt.en.after,card.en);
  assert.equal(prompt.ko.before+prompt.ko.target+prompt.ko.after,card.ko);
  assert.deepEqual(Object.keys(phrase).sort(),['cardId','en','id','ko','sourceSha256']);
  assert.ok(!JSON.stringify(phrase).includes('followed'));
});

test('edited text and deleted or replaced identities cannot use an earlier range',async()=>{
  const entry=await define(card,ranges(card,'identified','파악하고'));
  assert.equal(await resolve({...card,en:card.en+' Now.'},entry),null);
  assert.equal(await resolve({...card,ko:card.ko+' 이제.'},entry),null);
  assert.equal(await resolve({...card,id:'id:number:2'},entry),null);
  assert.equal(await resolve(null,entry),null);
  await assert.rejects(define(card,ranges(card,'dentified','파악하고')),/Invalid/);
  const emoji={...card,ko:'📚 공부했다.'};
  await assert.rejects(define(emoji,{en:indices(card.en,'identified'),ko:[1,5]}),/Invalid/);
});

test('duplicate surface and meaning are suppressed but different meanings remain',async()=>{
  async function prompt(card,en,ko){return resolve(card,await define(card,ranges(card,en,ko)));}
  const one=await prompt(card,'identified','파악하고');
  const two=await prompt({...card,id:'id:number:2'},'identified','파악하고');
  const distinct=await prompt({...card,id:'id:number:3',ko:'확인했다.'},'identified','확인했다');
  assert.deepEqual(deduplicate([one,two,distinct],normalize),[one,distinct]);
});

test('render preserves both lines and inserts highlight and restored answer as text',async()=>{
  const prompt=await resolve(card,await define(card,ranges(card,'followed up','후속 조치를 했다')));
  const container=()=>({
    ownerDocument:{createElement:()=>({setAttribute(name,value){this[name]=value;}})},
    replaceChildren(...children){this.children=children;}
  });
  const nodes={english:container(),korean:container()};
  render(prompt,nodes);
  assert.equal(nodes.english.children[1].textContent,'________');
  assert.equal(nodes.korean.children[1].className,'word-quiz-highlight');
  assert.equal(nodes.korean.children[1].textContent,'후속 조치를 했다');
  render(prompt,nodes,true);
  assert.equal(nodes.english.children[1].textContent,'followed up');
});

test('two device journals and a prior backup form a union with an idempotent retirement',async()=>{
  const {create,verifyWordJournal}=require('../sync-merge');
  const {append,records,project}=require('../word-quiz');
  const {randomUUID}=require('node:crypto');
  const entry=await define(card,ranges(card,'identified','파악하고'));
  const settings='srs_settings_v1';
  const base=append({volume:42},[['definition',entry.id,entry]]);
  const attempt=(at,verdict)=>['attempt',randomUUID(),{target:entry.id,at,verdict,retest:0}];
  const left=append(base,[attempt(100,'wrong'),['retire',entry.id,true]]);
  const right=append(base,[attempt(200,'correct')]);
  const merge=create([settings]);
  const combine=(a,b)=>JSON.parse(merge.mergeSnapshots(
    {[settings]:JSON.stringify(a)},{[settings]:JSON.stringify(b)},true,false)[settings]);
  const merged=combine(left,right);
  assert.deepEqual(records(combine(merged,base)).attempts,records(merged).attempts);
  assert.ok(records(merged).retired.has(entry.id));
  assert.equal(merged.volume,42);
  const stats=project(records(merged).attempts,(_state,verdict,at)=>({dueAt:at+(verdict==='wrong'?15:30)}));
  assert.equal(stats.get(entry.id).wrong,1);
  assert.equal(stats.get(entry.id).correct,1);
  assert.equal(stats.get(entry.id).dueAt,230);
  assert.throws(()=>verifyWordJournal(left,{...left,['wordQuiz.v1:definition:'+entry.id]:{...entry,en:[0,2]}}),/Conflicting/);
  const many=append(base,Array.from({length:1000},(_,index)=>attempt(1000+index,'correct')));
  assert.ok(Buffer.byteLength(JSON.stringify(many))>64*1024);
  assert.equal(records(combine(many,right)).attempts.length,1001);
});

test('punctuation edges stay visible for old and new ranges without changing the legacy UUID',async()=>{
  const selection=ranges(card,'followed up.','후속 조치를 했다.');
  const current=await define(card,selection);
  const legacy={...current,...selection};
  assert.equal(current.en[1],selection.en[1]-1);
  assert.equal(current.ko[1],selection.ko[1]-1);
  assert.deepEqual(await resolve(card,legacy),await resolve(card,current));
  const prompt=await resolve(card,legacy);
  assert.equal(prompt.en.target,'followed up');
  assert.equal(prompt.en.after,'.');
  assert.equal(prompt.ko.after,'.');
  assert.equal(prompt.id,legacy.id);
});

test('remote range replacement retains old history and blocks stale definitions',async()=>{
  const api=require('../word-quiz');
  const source={id:'id:number:32',en:'Please follow up.',ko:'후속 조치를 해주세요.'};
  const old=await api.define(source,{en:[7,16],ko:[0,5]});
  const next=await api.define(source,{en:[0,6],ko:[7,11]});
  const journal=api.append({volume:3},[['definition',old.id,old],['attempt',crypto.randomUUID(),
    {target:old.id,at:1,verdict:'correct',retest:0}]]);
  const proposal={kind:api.rangeProposalKind,version:1,entries:[{...next,replaces:old.id}]};
  const sources=new Map([[source.id,source]]);
  const result=await api.applyRanges(journal,sources,proposal);
  assert.equal(result.added,1);
  assert.equal(result.settings.volume,3);
  assert.equal(api.records(result.settings).attempts[0].target,old.id);
  assert.ok(api.records(result.settings).retired.has(old.id));
  assert.equal((await api.applyRanges(result.settings,sources,proposal)).skipped,1);
  const stale=new Map([[source.id,{...source,en:'Please follow up promptly.'}]]);
  const blocked=await api.applyRanges(journal,stale,proposal);
  assert.equal(blocked.blocked,1);
  assert.equal(blocked.settings,journal);
});

test('word management merges offline with old preferences and replays scheduling alongside attempts',async()=>{
  const api=require('../word-quiz');
  const settings='srs_settings_v1';
  const {create,verifyWordJournal}=require('../sync-merge');
  const entry=await define(card,ranges(card,'identified','파악하고'));
  const target=entry.id;
  const base=api.append({volume:8},[['definition',target,entry]]);
  const legacy='wordQuizPrefs.v1:'+crypto.randomUUID();
  const left={...base,[legacy]:{target,at:1,field:'priority',value:'normal'}};
  const favorite=crypto.randomUUID();
  const right=api.append(base,[
    ['manage',favorite,{target,at:2,field:'favorite',value:true}],
    ['manage',crypto.randomUUID(),{target,at:10,field:'schedule',value:{stage:3,dueAt:50}}],
    ['attempt',crypto.randomUUID(),{target,at:20,verdict:'correct',retest:0}]
  ]);
  const merge=create([settings]);
  const combine=(a,b)=>JSON.parse(merge.mergeSnapshots(
    {[settings]:JSON.stringify(a)},{[settings]:JSON.stringify(b)},true,false)[settings]);
  const journal=combine(left,right);
  const parsed=api.records(journal);
  assert.deepEqual(api.records(combine(right,journal)),parsed);
  assert.deepEqual(api.preferences(parsed.management).get(target),{priority:'supplementary',favorite:true});
  const state=api.project(parsed.attempts,(prior,_,at)=>({stage:prior.stage+1,dueAt:at+100}),parsed.management).get(target);
  assert.equal(state.stage,4);
  assert.equal(state.dueAt,120);
  assert.equal(state.correct,1);
  assert.throws(()=>verifyWordJournal(left,{...left,[legacy]:{...left[legacy],value:'essential'}}),/Conflicting/);
  const key='wordQuiz.v1:manage:'+favorite;
  assert.throws(()=>combine(right,{...right,[key]:{...right[key],value:false}}),/Conflicting/);
  assert.throws(()=>combine(left,{...base,[key]:{target:crypto.randomUUID(),at:2,field:'favorite',value:true}}),/Incomplete/);
  assert.throws(()=>api.records({...base,[key]:{target,at:0,field:'favorite',value:true}}),/Invalid/);
  assert.throws(()=>api.records({...base,[key]:{target,at:2,field:'schedule',value:{stage:10,dueAt:3}}}),/Invalid/);
  assert.equal(api.records(api.append(journal,[['retire',target,true]])).management.length,3);
});

test('word grades use the selected range and preserve the strict legacy journal',async()=>{
  const api=require('../word-quiz');
  const source={id:'id:number:25',en:'Check the output voltage and follow up.',ko:'출력 전압을 확인하고 후속 조치를 하세요.'};
  const tech=await api.define(source,ranges(source,'output voltage','출력 전압'));
  const general=await api.define(source,ranges(source,'follow up','후속 조치를 하세요'));
  const base=api.append({},[['definition',tech.id,tech],['definition',general.id,general],
    ['manage',crypto.randomUUID(),{target:general.id,at:1,field:'priority',value:'essential'}]]);
  const gradeEvent=crypto.randomUUID();
  const work=api.append(base,[['grade',gradeEvent,{target:general.id,at:2,work:true}]]);
  const legacyKeys=Object.keys(work).filter(key=>key.startsWith('wordQuiz.v1:')||key.startsWith('wordQuizPrefs.v1:'));
  assert.deepEqual(Object.fromEntries(legacyKeys.map(key=>[key,work[key]])),base);
  const techRange=await api.resolve(source,tech),generalRange=await api.resolve(source,general);
  const grades=settings=>api.preferences(api.records(settings).management);
  assert.equal(api.gradeFor(techRange,{priority:'supplementary'}),'work');
  assert.equal(api.gradeFor(generalRange,grades(base).get(general.id)),'essential');
  assert.equal(api.gradeFor(generalRange,grades(work).get(general.id)),'work');
  const restored=api.append(work,[['grade',crypto.randomUUID(),{target:general.id,at:3,work:false}]]);
  assert.equal(api.gradeFor(generalRange,grades(restored).get(general.id)),'essential');
  const {verifyWordJournal}=require('../sync-merge');
  assert.throws(()=>verifyWordJournal(work,{...work,['wordQuizGrade.v1:'+gradeEvent]:{
    target:general.id,at:2,work:false}}),/Conflicting/);
  assert.throws(()=>api.append(base,[['grade',crypto.randomUUID(),{target:crypto.randomUUID(),at:2,work:true}]]),/Incomplete/);
});

test('private grade batches apply atomically against source and preference baselines',async()=>{
  const api=require('../word-quiz');
  const entry=await define(card,ranges(card,'identified','파악하고'));
  const settings=api.append({volume:4},[['definition',entry.id,entry],
    ['manage',crypto.randomUUID(),{target:entry.id,at:1,field:'favorite',value:true}]]);
  const cards=new Map([[card.id,card]]);
  const row={id:entry.id,sourceSha256:entry.sourceSha256,grade:'supplementary',work:null,priority:null};
  const file={kind:api.gradeProposalKind,version:1,entries:[row]};
  const changes=await api.reviewGrades(settings,cards,file);
  const updated=api.append(settings,changes);
  assert.deepEqual(api.preferences(api.records(updated).management).get(entry.id),
    {favorite:true,priority:'supplementary'});
  assert.deepEqual(await api.reviewGrades(updated,cards,file),[]);
  await assert.rejects(api.reviewGrades(updated,cards,{...file,entries:[{...row,grade:'essential'}]}),/Stale/);
  await assert.rejects(api.reviewGrades(settings,new Map([[card.id,{...card,en:card.en+' Today.'}]]),file),/Stale/);
  await assert.rejects(api.reviewGrades(settings,cards,{...file,entries:[row,row]}),/Invalid/);
});

test('automatic grades produce identical records across replicas and preserve later edits',async()=>{
  const words=require('../word-quiz');
  const target=await define(card,ranges(card,'identified','파악하고'));
  const base=words.append({},[['definition',target.id,target]]);
  const sources=new Map([[card.id,card]]);
  const row={id:target.id,sourceSha256:target.sourceSha256,priority:null,work:null,grade:'work'};
  const doc={kind:words.gradeProposalKind,version:1,at:10,entries:[row]};
  const first=await words.applyGrades(base,sources,doc);
  const second=await words.applyGrades(base,sources,doc);
  assert.deepEqual(first,second);
  assert.equal((await words.applyGrades(first.settings,sources,doc)).changed,false);
  const override=words.append(first.settings,[['grade',crypto.randomUUID(),{target:target.id,at:11,work:false}]]);
  assert.equal((await words.applyGrades(override,sources,doc)).blocked,1);
  const conflict=words.append(base,[['manage',crypto.randomUUID(),{target:target.id,at:9,field:'priority',value:'essential'}]]);
  assert.equal((await words.applyGrades(conflict,sources,doc)).blocked,1);
  assert.equal((await words.applyGrades(base,new Map(),doc)).blocked,1);
  assert.throws(()=>words.gradeProposal({...doc,entries:[row,row]},true),/Invalid/);
});

test('display translations preserve word sources and fail closed on stale imports',async()=>{
  const {translations:t,validateJournals}=require('../word-quiz');
  const {verifyWordJournal}=require('../sync-merge');
  const wrap=(...entries)=>({kind:t.kind,version:1,entries});
  const row={id:crypto.randomUUID(),target:card.id,en:card.en,ko:card.ko,natural:'원인을 찾아 후속 조치를 했습니다.',literal:card.ko,parents:[]};
  const first=t.apply({volume:42},[card],wrap(row)).settings;
  assert.equal(first.volume,42);
  assert.deepEqual(t.index(first)(card),[row]);
  assert.equal(t.apply(first,[card],wrap(row)).added,0);
  assert.throws(()=>t.apply({},[card],wrap(row,row)));
  assert.throws(()=>t.apply({},[card],wrap({...row,ko:'다름'})));
  assert.throws(()=>t.apply({},[card],wrap({...row,natural:' '})));
  assert.deepEqual(t.index(first)({...card,en:'Edited'}),[]);
  const edit={...row,id:crypto.randomUUID(),parents:[row.id],natural:'수정안'};
  const left=t.apply(first,[card],wrap(edit)).settings;
  const right=t.apply(first,[card],wrap({...edit,id:crypto.randomUUID(),natural:'다른 수정안'})).settings;
  verifyWordJournal(left,right);
  const both={...left,...right},versions=t.index(both)(card);
  assert.equal(versions.length,2);
  assert.throws(()=>t.apply(both,[card],wrap({...edit,id:crypto.randomUUID()})));
  const merged=t.apply(both,[card],wrap({...row,id:crypto.randomUUID(),parents:versions.map(v=>v.id)})).settings;
  assert.equal(t.index(merged)(card).length,1);
  const key=Object.keys(first).find(k=>k.endsWith(row.id));
  assert.throws(()=>verifyWordJournal(first,{[key]:{...row,natural:'충돌'}}));
  assert.throws(()=>validateJournals({[key]:{...row,parents:[row.id]}}));
  const range=await define(card,ranges(card,'identified','파악하고'));
  assert.equal((await resolve(card,range)).ko.target,'파악하고');
});

test('estimated causes use wrong first attempts only and preserve legacy unknowns',()=>{
  const {mistakeCause:c,mistakeSummary:summary}=require('../word-quiz');
  for(const [a,b,k] of [['in','at','p'],['the car','car','a'],['tested','test','t'],['checks','check','n'],['my test','test my','o'],['write','wirte','s']])assert.equal(c(a,b),k);
  assert.equal(c('町に行く','町へ行く',true),'j');
  assert.equal(c('町に行く','まちに行く',true),'k');
  assert.equal(c('行きます','行きました',true),'f');
  const e={verdict:'wrong',at:1,cause:'p'};
  assert.equal(summary([e,{...e,cause:null},{...e,verdict:'manual'},{...e,retest:1},{...e,at:0}],30*86400000+1),'전치사 1회 · 원인 기록 없음 1회');
});
test('Japanese study pack is atomic, repeatable and respects device priorities and previous attempts',()=>{
  const j=require('../word-quiz').japanese;
  const make=ja=>j.define({ja,ko:'도시',jaRange:[0,1],koRange:[0,2]});
  const d=make('町'),n=make('街'),id=()=>crypto.randomUUID();
  const before=j.append({},[['definition',d.id,d],['attempt',id(),{at:1,target:d.id,retest:0,verdict:'wrong',cause:'k'}]]);
  const pack={kind:j.studyPackKind,version:1,grades:[{target:d.id,ja:d.ja,ko:d.ko,from:'important',to:'essential'}],
    expressions:{kind:j.proposalKind,version:1,entries:[n]},literals:{kind:j.literalKind,version:1,entries:[{target:n.id,ja:n.ja,ko:n.ko,id:id(),previous:null,text:'거리'}]}};
  const result=j.applyStudyPack(before,pack);
  assert.equal(result.graded,1);
  assert.deepEqual(j.records(result.settings).attempts,j.records(before).attempts);
  assert.deepEqual(j.applyStudyPack(result.settings,pack).settings,result.settings);
  const custom=j.append(before,[['manage',id(),{target:d.id,at:2,field:'priority',value:'supplementary'}]]);
  assert.equal(j.applyStudyPack(custom,pack).graded,0);
  pack.grades[0].ko='다름';
  assert.throws(()=>j.applyStudyPack(before,pack));
  assert.equal(j.records(before).definitions.length,1);
});
