'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readingVocabulary:r,isJournalKey,validateJournals}=require('../word-quiz');
const {verifyWordJournal}=require('../sync-merge');
const makeIds=()=>{let n=0;return ()=>('00000000-0000-4000-8000-'+String(++n).padStart(12,'0'));};
const proposal={base:'run',meaning:'운영하다',example:'They run a small repair shop.',translation:'그들은 작은 수리점을 운영한다.',range:[5,8]};
function pending(settings,ids,extra={}){
  return r.enqueue(settings,{expression:'run',source:'They run a small repair shop.',origin:'loop',...extra},ids,100);
}
test('pending, draft, explicit approval and grading are separate',()=>{
  const ids=makeIds(), original={volume:50};
  const p=pending(original,ids);
  assert.deepEqual(original,{volume:50});
  assert.equal(r.view(p.settings).cards.length,0);
  const d=r.addDraft(p.settings,p.id,proposal,ids,110);
  assert.equal(r.view(d.settings).cards.length,0);
  const approved=r.approve(d.settings,[p.id],ids,120);
  const [card]=r.view(approved).cards;
  assert.equal(card.source,'They run a small repair shop.');
  assert.equal(r.view(approved).pending.length,0);
  const result=r.answer(approved,card.id,'운영 하다',ids,130);
  assert.equal(result.correct,true);
  assert.equal(r.answer(result.settings,card.id,'관리하다',ids,140).correct,false);
  assert.equal(r.stats(result.settings,(s,v,t)=>({stage:1,dueAt:t+86400000,everAnswered:true})).get(card.id).correct,1);
  assert.equal(result.settings.volume,50);
  validateJournals(result.settings);
});
test('manual meaning preserved, missing source and meaning rejected',()=>{
  const ids=makeIds();
  assert.throws(()=>r.enqueue({}, {expression:'run'},ids,100),/Invalid reading record/);
  const p=r.enqueue({}, {expression:'run',meaning:'달리다'},ids,100);
  const d=r.addDraft(p.settings,p.id,{...proposal,example:'They run around the park daily.',translation:'그들은 매일 공원을 달린다.'},ids,110);
  assert.equal(r.view(d.settings).pending[0].draft.meaning,'달리다');
});
test('duplicate source storage and warning; exact sense rejected, other sense allowed',()=>{
  const ids=makeIds(),p=pending({},ids);
  assert.deepEqual(pending(p.settings,ids).duplicate,[p.id]);
  const q=pending(p.settings,ids,{allowRepeat:true});
  assert.equal(r.records(q.settings).source.size,1);
  let s=r.addDraft(q.settings,p.id,proposal,ids,110).settings;
  s=r.addDraft(s,q.id,proposal,ids,110).settings;
  assert.throws(()=>r.approve(s,[p.id,q.id],ids,120),/Duplicate reading meaning/);
  s=r.approve(s,[p.id],ids,120);
  s=r.addDraft(s,q.id,{...proposal,meaning:'달리다',example:'They run around the park daily.',translation:'그들은 매일 공원을 달린다.'},ids,130).settings;
  s=r.approve(s,[q.id],ids,140);
  assert.equal(r.view(s).cards.length,2);
});
test('delete remains tombstoned and unapproved items cannot be answered',()=>{
  const ids=makeIds(),p=pending({},ids);
  assert.throws(()=>r.answer(p.settings,p.id,'운영하다',ids),/unavailable/);
  const removed=r.remove(p.settings,p.id,ids,110);
  assert.equal(r.view({...removed,...p.settings}).pending.length,0);
});
test('journal key participates in existing sync and backup conflict guard',()=>{
  const ids=makeIds(),p=pending({},ids),key=Object.keys(p.settings).find(k=>k.includes(':pending:'));
  assert.equal(isJournalKey(key),true);
  assert.throws(()=>verifyWordJournal(p.settings,{...p.settings,[key]:{...p.settings[key],at:101}}),/Conflicting word quiz record/);
  assert.throws(()=>validateJournals({[key]:p.settings[key]}),/Missing reading source/);
  verifyWordJournal(p.settings,p.settings);
});
test('concurrent same-meaning approvals preserve both records and report conflict',()=>{
  const ids=makeIds(),p=pending({},ids),q=pending(p.settings,ids,{allowRepeat:true});
  let s=r.addDraft(q.settings,p.id,proposal,ids,110).settings;
  s=r.addDraft(s,q.id,proposal,ids,110).settings;
  const left=r.approve(s,[p.id],ids,120),right=r.approve(s,[q.id],ids,121);
  verifyWordJournal(left,right);
  const merged={...left,...right},v=r.view(merged);
  assert.equal(r.records(merged).approve.size,2);
  assert.equal(v.cards.length,1);
  assert.equal(v.conflicts.length,1);
});

test('Loop stable import replays on either device and preserves original card IDs after deletion',async()=>{
  const ids=makeIds(),batch={version:1,id:ids(),items:[{id:ids(),at:100,expression:'run',source:'They run a small repair shop.'},{id:ids(),at:101,expression:'shop',source:'They run a small repair shop.'}]};
  const a=await r.importTransfer({},batch),b=await r.importTransfer({volume:20},batch);
  assert.equal(a.added,2);assert.equal(r.records(a.settings).source.size,1);
  verifyWordJournal(a.settings,b.settings);
  const again=await r.importTransfer(a.settings,batch);
  assert.equal(again.added,0);assert.deepEqual(a.settings,again.settings);
  const removed=r.remove(a.settings,batch.items[0].id,ids,120);
  const retry=await r.importTransfer(removed,batch);
  assert.equal(r.view(retry.settings).pending.length,1);
  await assert.rejects(r.importTransfer(a.settings,{...batch,items:[{...batch.items[0],expression:'small'}]}),/Conflicting reading record/);
});

test('canonical receive baseline permits only verified semantic equivalence',()=>{
  const {inspect}=require('../sync-integrity');
  const seed={srs_cards_v2:'{"cards":[]}',srs_chapters_v1:'{"chapters":[]}',srs_notes_v1:'{}',srs_trends_v1:'[]',srs_biz_sessions_v1:'[]',srs_error_history_v1:'{"version":1,"records":[]}'};
  const a={...seed,srs_settings_v1:JSON.stringify({volume:50,grammarOptions:{article:true}})};
  const b={...seed,srs_settings_v1:JSON.stringify({grammarOptions:{tense:true,number:true,modal:true,article:true,preposition:true},volume:50})};
  assert.notEqual(a.srs_settings_v1,b.srs_settings_v1);
  assert.equal(inspect(a).canonical,inspect(b).canonical);
  const changed={...b,srs_settings_v1:JSON.stringify({volume:51,grammarOptions:{article:true}})};
  assert.notEqual(inspect(a).canonical,inspect(changed).canonical);
});
