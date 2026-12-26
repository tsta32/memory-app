import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import Delta from '../sync-delta.js';
import Integrity from '../sync-integrity.js';
import Overrides from '../card-overrides.js';
import Merge from '../sync-merge.js';
import catalogExport from '../scripts/sync-sentence-library.cjs';
import rollback from '../scripts/prepare-delta-rollback.cjs';
import Proposal from '../sentence-proposal.js';
import WordQuiz from '../word-quiz.js';
import worker from '../workers/toeic-cloud-sync/worker.mjs';

const keys=Integrity.keys;
const endpoint='https://test.invalid/';
const encoder=new TextEncoder();
const decoder=new TextDecoder();

function memoryKv(){
  const values=new Map(),meta=new Map();
  return {
    values,
    async list({prefix,limit}){
      const names=[...values.keys()].filter(key=>key.startsWith(prefix)).sort();
      return {list_complete:names.length<=limit,keys:names.slice(0,limit).map(name=>({name,metadata:meta.get(name)}))};
    },
    async put(key,value,options){
      values.set(key,typeof value==='string'?encoder.encode(value):new Uint8Array(value));
      meta.set(key,options?.metadata);
    },
    async get(key,type){
      const bytes=values.get(key);
      if(!bytes)return null;
      if(type==='stream')return new Response(bytes).body;
      if(type==='arrayBuffer')return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
      const text=decoder.decode(bytes);
      return type==='json'?JSON.parse(text):text;
    },
    async getWithMetadata(key,options){return {value:await this.get(key,options.type),metadata:meta.get(key)};}
  };
}

function profile(count,generation){
  return {
    srs_cards_v2:JSON.stringify({
      cards:Array.from({length:count},(_,i)=>({id:i+1,en:'Synthetic card '+(i+1),ko:'시험 문장',chapterId:1,stage:1,dueAt:1,ngCount:0})),
      nextId:count+1,deletedCards:[],editConflicts:[],identityConflicts:[],templateConflicts:[],
      compactEdits:{generation,clock:{},heads:[]}
    }),
    srs_chapters_v1:'{"chapters":[{"id":1,"name":"시험"}]}',srs_settings_v1:'{}',
    srs_notes_v1:JSON.stringify({fixture:'한'.repeat(18000)}),srs_trends_v1:'[]',
    srs_biz_sessions_v1:'[]',srs_error_history_v1:'{"version":1,"records":[]}'
  };
}

for(const count of [386,500,1000,2000,5000])test('delta round trip and offline merge at '+count,async()=>{
  const generation=randomUUID(),devices=[randomUUID(),randomUUID()],code='canary_'+generation.replaceAll('-','');
  const kv=memoryKv(),prefix=`delta:${code}:${generation}`, sent=[];
  const send=(url,options)=>{
    sent.push({path:new URL(url).pathname,bodyBytes:options.body?.byteLength||0});
    return worker.fetch(new Request(url,options),{TOEIC_SYNC_KV:kv});
  };
  const get=async()=>{
    const response=await send(endpoint+'compact',{method:'POST',body:JSON.stringify({code,action:'get'})});
    assert.equal(response.status,200);
    return response.json();
  };
  const baseline=profile(count,generation),initial=await Delta.pack(baseline);
  for(const [hash,bytes] of initial.blocks)await kv.put(prefix+':block:'+hash,bytes);
  for(const slot of [0,1])await kv.put(prefix+':slot:'+slot,JSON.stringify({slot,sequence:0,revisions:{},refs:initial.refs}),{metadata:{sequence:0}});
  await kv.put('compact:'+code,JSON.stringify({generation,devices,legacySha256:'a'.repeat(64),mode:'delta'}));
  const a=Delta.transport(endpoint,code,devices[0],keys,send),b=Delta.transport(endpoint,code,devices[1],keys,send);
  const first=await a.resolve(await get());
  assert.equal(Integrity.inspect(first.result.slots[0].data).canonical,Integrity.inspect(baseline).canonical);
  function edit(data,slot,field,value){
    const old=JSON.parse(data.srs_cards_v2),next=structuredClone(old);
    next.cards[0][field]=value;
    Overrides.trackStudy(old,next,false);
    return {...data,srs_cards_v2:JSON.stringify(Overrides.track(old,next,devices[slot]))};
  }
  const one=edit(baseline,0,'stage',3);
  sent.length=0;
  const local0={slot:0,sequence:1,revisions:{srs_cards_v2:[1,0]},data:one};
  await a.write(local0,generation,initial.refs);
  const blocks=sent.filter(request=>request.path.startsWith('/delta/block/'));
  assert.equal(blocks.length,1);
  assert(blocks[0].bodyBytes<1024);
  const overlay=JSON.parse(decoder.decode(kv.values.get(prefix+':block:'+blocks[0].path.split('/').at(-1))));
  assert.equal(overlay.length,1);
  assert.equal(overlay[0][1].stage,3);
  // Replay the same manifest and simulate an older offline replica returning.
  await a.write(local0,generation,initial.refs);
  const two=edit(baseline,1,'ko','오프라인에서 변경');
  await b.write({slot:1,sequence:1,revisions:{srs_cards_v2:[1,1]},data:two},generation,initial.refs);
  let read=await a.resolve(await get());
  let merged=Merge.create(keys,Overrides).compactSnapshots(read.result.slots);
  let cards=JSON.parse(merged.srs_cards_v2).cards;
  assert.equal(cards[0].ko,'오프라인에서 변경');
  assert.equal(cards[0].stage,3);
  assert.equal(cards.length,count);
  // Publish a complete new reference set after a bulk edit.
  const bulk=JSON.parse(merged.srs_cards_v2);
  bulk.cards.forEach(row=>{row.stage=4;});
  await a.write({slot:0,sequence:2,revisions:{srs_cards_v2:[2,0]},data:{...merged,srs_cards_v2:JSON.stringify(bulk)}},
    generation,read.sources.get(0));
  await assert.rejects(a.write(local0,generation,initial.refs),/409/);
  read=await a.resolve(await get());
  assert.equal(JSON.parse(read.result.slots[0].data.srs_cards_v2).cards.at(-1).stage,4);
  const delayed=edit(two,1,'bookmarked',true);
  await b.write({slot:1,sequence:2,revisions:{srs_cards_v2:[3,1]},data:delayed},generation,
    read.sources.get(1));
  const rejoined=await a.resolve(await get());
  const caughtUp=JSON.parse(Merge.create(keys,Overrides).compactSnapshots(rejoined.result.slots).srs_cards_v2);
  assert.equal(caughtUp.cards[0].bookmarked,true);
  assert.equal(caughtUp.cards[0].ko,'오프라인에서 변경');
  const rawManifests=await get();
  const cloud=await catalogExport.getSnapshot(code,send);
  assert.equal(Integrity.inspect(cloud).canonical,Integrity.inspect(
    Merge.create(keys,Overrides).compactSnapshots(rejoined.result.slots)).canonical);
  const frozen={mode:'delta',generation,paused:true};
  const restored=await rollback.prepareRollback(frozen,rawManifests.slots,
    async hash=>kv.values.get(prefix+':block:'+hash));
  assert.deepEqual(restored.slots.map(slot=>slot.sequence),[2,2]);
  assert.equal(Integrity.inspect(Merge.create(keys,Overrides).compactSnapshots(restored.slots)).canonical,
    Integrity.inspect(cloud).canonical);
  const broken=await get();
  const missing=broken.slots[0].refs['card-meta'][0];
  kv.values.delete(prefix+':block:'+missing);
  const fresh=Delta.transport(endpoint,code,devices[0],keys,send);
  await assert.rejects(fresh.resolve(broken),/503/);
});

test('prune planner verifies both replicas and refuses an active profile',async()=>{
  const fs=await import('node:fs/promises'),os=await import('node:os'),path=await import('node:path');
  const {default: planner}=await import('../scripts/plan-delta-prune.cjs');
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'memory-delta-prune-'));
  try{
    const generation=randomUUID(),{refs,blocks}=await Delta.pack(profile(386,generation));
    for(const [hash,bytes] of blocks)await fs.writeFile(path.join(folder,hash),bytes);
    const obsolete='a'.repeat(64);
    const manifests=[0,1].map(slot=>({slot,sequence:3,refs}));
    const inventory=[...blocks.keys(),obsolete];
    const active={generation,mode:'delta'};
    await assert.rejects(planner.plan(active,manifests,inventory,folder),/paused/);
    const config={...active,paused:true};
    const planned=await planner.plan(config,manifests,inventory,folder);
    assert.deepEqual(planned.candidates,[obsolete]);
    const first=planner.agedCandidates(null,planned,1000);
    const later=1000+7*86400000;
    const interim=planner.agedCandidates(first,planned,2000);
    assert.deepEqual(planner.agedCandidates(interim,planned,later).eligible,[obsolete]);
    assert.deepEqual(planner.agedCandidates(first,{...planned,generation:randomUUID()},later).eligible,[]);
    await assert.rejects(planner.plan(config,manifests,inventory.slice(1),folder),/Missing live block/);
    for(const hash of blocks.keys())assert((await fs.stat(path.join(folder,hash))).isFile());
  }finally{
    await fs.rm(folder,{recursive:true,force:true});
  }
});

test('proposal mailbox stays separate from Delta slots; enrolled device commits and safely retries', async()=>{
  const kv=memoryKv(),generation=randomUUID(),devices=[randomUUID(),randomUUID()];
  const code='synthetic_proposal_profile', prefix=`delta:${code}:${generation}`;
  const initial=profile(4,generation),packed=await Delta.pack(initial);
  await kv.put('compact:'+code,JSON.stringify({generation,devices,legacySha256:'a'.repeat(64),mode:'delta'}));
  for(const [hash,bytes] of packed.blocks)await kv.put(prefix+':block:'+hash,bytes);
  for(const slot of [0,1])await kv.put(prefix+':slot:'+slot,JSON.stringify({slot,sequence:0,revisions:{},refs:packed.refs}),{metadata:{sequence:0}});

  const env={TOEIC_SYNC_KV:kv,SENTENCE_PROPOSALS_ENABLED:'true'};
  const send=(url,options)=>worker.fetch(new Request(url,options),env);
  const revision='b'.repeat(40),id='id:number:1';
  const proposal={kind:'memory-app-sentence-proposals',version:1,changes:[
    {id,before:{en:'Synthetic card 1'},after:{en:'An approved synthetic revision.'}},
    {id:randomUUID(),before:null,after:{en:'Another synthetic card.',ko:'추가 예문',category:'시험'}}
  ]};
  const auth={Authorization:'Bearer '+code};
  const post=(route,headers,body)=>send(endpoint+route,{method:'POST',headers,body});
  const batch=JSON.stringify({revision,proposal});
  assert.equal((await post('proposals/publish',{},batch)).status,401);
  assert.equal((await post('proposals/publish',{...auth,Origin:'https://tsta32.github.io'},batch)).status,403);
  const submitted=await post('proposals/publish',auth,batch);
  assert.equal(submitted.status,201);
  const {id:digest}=await submitted.json();
  assert.match(digest,/^[a-f0-9]{64}$/);
  assert.deepEqual(await (await post('proposals/publish',auth,batch)).json(),{id:digest});
  assert.equal((await kv.get(prefix+':slot:0','json')).sequence,0);
  assert.equal((await kv.get(prefix+':slot:1','json')).sequence,0);

  const device={...auth,'X-Memory-Device':devices[0],'X-Memory-Generation':generation};
  assert.equal((await post('proposals/list',{...device,'X-Memory-Generation':randomUUID()})).status,409);
  assert.equal((await post('proposals/list',{...device,'X-Memory-Device':randomUUID()})).status,403);
  assert.deepEqual(await (await post('proposals/list',device)).json(),{batches:[digest]});
  const loaded=await (await post('proposals/read/'+digest,device)).json();
  const wordCard={id:'id:number:2',en:'Synthetic card 2',ko:'시험 문장'};
  const entry=await WordQuiz.define(wordCard,{en:[10,14],ko:[3,5]});
  const wordBatch={revision,proposal:{kind:WordQuiz.rangeProposalKind,version:1,entries:[{...entry,discarded:'fixture'}]}};
  const wordResponse=await post('proposals/publish',auth,JSON.stringify(wordBatch));
  assert.equal(wordResponse.status,201);
  const {id:wordDigest}=await wordResponse.json();
  assert.deepEqual(await (await post('proposals/list',device)).json(),{batches:[digest]});
  assert.deepEqual((await (await post('proposals/list?word-ranges=1',device)).json()).batches.sort(),[digest,wordDigest].sort());
  const loadedWords=await (await post('proposals/read/'+wordDigest,device)).json();
  assert.deepEqual(loadedWords.proposal.entries,[entry]);
  const gradeRow={id:entry.id,sourceSha256:entry.sourceSha256,priority:null,work:null,grade:'work'};
  const gradeProposal={kind:WordQuiz.gradeProposalKind,version:1,at:Date.now(),entries:[{...gradeRow,unrelated:'fixture'}]};
  const gradeBody=JSON.stringify({revision,proposal:gradeProposal});
  const gradeResponse=await post('proposals/publish',auth,gradeBody);
  assert.equal(gradeResponse.status,201);
  const {id:gradeDigest}=await gradeResponse.json();
  assert.deepEqual(await (await post('proposals/publish',auth,gradeBody)).json(),{id:gradeDigest});
  assert.equal((await post('proposals/read/'+gradeDigest,device)).status,404);
  assert.equal((await post('proposals/list?word-ranges=1',device)).status,200);
  assert.ok(!(await (await post('proposals/list?word-ranges=1',device)).json()).batches.includes(gradeDigest));
  assert.ok((await (await post('proposals/list?word-ranges=1&word-grades=1',device)).json()).batches.includes(gradeDigest));
  const grades=await (await post('proposals/read/'+gradeDigest+'?word-grades=1',device)).json();
  assert.deepEqual(grades.proposal.entries,[gradeRow]);
  assert.equal((await post('proposals/publish',auth,JSON.stringify({revision,proposal:{
    ...gradeProposal,entries:[gradeRow,gradeRow]
  }}))).status,400);

  const jp=WordQuiz.japanese;
  const jpEntry=jp.define({ja:'話しています。',ko:'이야기하고 있어요.',jaRange:[0,6],koRange:[0,8],answers:['話してます'],createdAt:1});
  const jpBatch={revision,proposal:{kind:jp.proposalKind,version:1,entries:[jpEntry]}};
  const jpResponse=await post('proposals/publish',auth,JSON.stringify(jpBatch));
  assert.equal(jpResponse.status,201);
  const {id:jpDigest}=await jpResponse.json();
  assert.ok(!(await (await post('proposals/list?word-ranges=1&word-grades=1',device)).json()).batches.includes(jpDigest));
  assert.ok((await (await post('proposals/list?japanese-expressions=1',device)).json()).batches.includes(jpDigest));
  assert.equal((await post('proposals/read/'+jpDigest,device)).status,404);
  const loadedJapanese=await (await post('proposals/read/'+jpDigest+'?japanese-expressions=1',device)).json();
  assert.deepEqual(loadedJapanese,jpBatch);
  assert.equal((await post('proposals/publish',auth,JSON.stringify({revision,proposal:{...jpBatch.proposal,entries:[{...jpEntry,jaRange:[-1,2]}]}}))).status,400);
  const corrected=jp.define({...jpEntry,explanation:'synthetic correction',createdAt:3},await jp.correctionIdentity('definition',jpEntry.id));
  const requestId=randomUUID();
  const correction={revision,proposal:{kind:jp.correctionKind,version:1,entries:[{before:jpEntry,after:corrected,requests:[requestId]}]}};
  const correctionResponse=await post('proposals/publish',auth,JSON.stringify(correction));
  assert.equal(correctionResponse.status,201);
  const {id:correctionDigest}=await correctionResponse.json();
  assert.ok(!(await (await post('proposals/list?japanese-expressions=1',device)).json()).batches.includes(correctionDigest));
  assert.equal((await post('proposals/read/'+correctionDigest+'?japanese-expressions=1',device)).status,404);
  assert.ok((await (await post('proposals/list?japanese-corrections=1',device)).json()).batches.includes(correctionDigest));
  const loadedCorrection=await (await post('proposals/read/'+correctionDigest+'?japanese-corrections=1',device)).json();
  assert.deepEqual(loadedCorrection,correction);
  assert.deepEqual(await (await post('proposals/publish',auth,JSON.stringify(correction))).json(),{id:correctionDigest});
  const literalRow={id:randomUUID(),target:jpEntry.id,previous:null,ja:jpEntry.ja,ko:jpEntry.ko,text:'이야기를 하고 있습니다.'};
  const literalBatch={revision,proposal:{kind:jp.literalKind,version:1,entries:[literalRow]}};
  const literalResponse=await post('proposals/publish',auth,JSON.stringify(literalBatch));
  assert.equal(literalResponse.status,201);
  const {id:literalDigest}=await literalResponse.json();
  assert.ok(!(await (await post('proposals/list?japanese-expressions=1&japanese-corrections=1',device)).json()).batches.includes(literalDigest));
  assert.equal((await post('proposals/read/'+literalDigest,device)).status,404);
  assert.ok((await (await post('proposals/list?japanese-literals=1',device)).json()).batches.includes(literalDigest));
  const loadedLiteral=await (await post('proposals/read/'+literalDigest+'?japanese-literals=1',device)).json();
  assert.deepEqual(loadedLiteral,literalBatch);
  const transport=Delta.transport(endpoint,code,devices[0],keys,send);
  const get=async()=> (await post('compact',{},JSON.stringify({code,action:'get',device:devices[0]}))).json();
  async function attempt(writeAllowed){
    const view=await transport.resolve(await get());
    const local=Merge.create(keys,Overrides).compactSnapshots(view.result.slots);
    const cardState=JSON.parse(local.srs_cards_v2);
    const next=Proposal.applyToReplica(cardState,JSON.parse(local.srs_chapters_v1).chapters,loaded.proposal,100);
    if(!next.changed)return;
    await transport.write({slot:0,sequence:view.result.slots[0].sequence+1,revisions:{srs_cards_v2:[1,0]},
      data:{...local,srs_cards_v2:JSON.stringify(next.state)}},generation,view.sources.get(0),()=>writeAllowed);
  }
  await assert.rejects(attempt(false),/deferred/);
  assert.equal((await kv.get(prefix+':slot:0','json')).sequence,0);
  await attempt(true);
  await attempt(true);
  assert.equal((await kv.get(prefix+':slot:0','json')).sequence,1);
  assert.equal((await kv.get(prefix+':slot:1','json')).sequence,0);
  const other=Delta.transport(endpoint,code,devices[1],keys,send);
  const otherGet=async()=>other.resolve(await (await post('compact',{},JSON.stringify({code,action:'get',device:devices[1]}))).json());
  const view=await otherGet();
  const local=Merge.create(keys,Overrides).compactSnapshots(view.result.slots);
  const sources=new Map([[wordCard.id,wordCard]]);
  const words=await WordQuiz.applyRanges(JSON.parse(local.srs_settings_v1),sources,loadedWords.proposal);
  assert.equal(words.added,1);
  const withLiteral=jp.applyLiterals(jp.apply(words.settings,loadedJapanese.proposal).settings,loadedLiteral.proposal);
  assert.equal(withLiteral.added,1);
  await other.write({slot:1,sequence:1,revisions:{srs_settings_v1:[2,1]},
    data:{...local,srs_settings_v1:JSON.stringify(withLiteral.settings)}},generation,view.sources.get(1),()=>true);
  const saved=await catalogExport.getSnapshot(code,send);
  const settings=JSON.parse(saved.srs_settings_v1);
  assert.equal(jp.literals(settings).get(jpEntry.id).text,literalRow.text);
  assert.equal(JSON.parse(catalogExport.catalog(saved).output).japaneseExpressions[0].literal,literalRow.text);
  const withRequest=jp.appendReview(settings,'request',{target:jpEntry.id,type:'explanation',memo:'fixture',at:2},requestId);
  const appliedCorrection=await jp.applyCorrections(withRequest,loadedCorrection.proposal);
  assert.equal(appliedCorrection.added,1);
  assert.ok(jp.records(appliedCorrection.settings).retired.has(jpEntry.id));
  assert.equal(jp.reviews(appliedCorrection.settings).requests[0].status,'applied');
  assert.deepEqual(WordQuiz.records(JSON.parse(saved.srs_settings_v1)).definitions,[entry]);
  assert.deepEqual(jp.records(JSON.parse(saved.srs_settings_v1)).definitions,[jpEntry]);
  assert.equal((await WordQuiz.applyRanges(JSON.parse(saved.srs_settings_v1),sources,loadedWords.proposal)).added,0);
  const cards=JSON.parse(saved.srs_cards_v2).cards;
  assert.equal(cards.length,5);
  assert.equal(cards[0].en,proposal.changes[0].after.en);
  assert.equal(cards[0].dueAt,1);
  assert.equal(saved.srs_notes_v1,initial.srs_notes_v1);
  // Commit the user's request first, then apply on the other enrolled slot.
  const requestView=await otherGet();
  await other.write({slot:1,sequence:2,revisions:{srs_settings_v1:[3,1]},
    data:{...saved,srs_settings_v1:JSON.stringify(withRequest)}},generation,requestView.sources.get(1),()=>true);
  const correctionView=await transport.resolve(await get());
  const correctionLocal=Merge.create(keys,Overrides).compactSnapshots(correctionView.result.slots);
  const correctionResult=await jp.applyCorrections(JSON.parse(correctionLocal.srs_settings_v1),loadedCorrection.proposal);
  assert.equal(correctionResult.added,1);
  await transport.write({slot:0,sequence:2,revisions:{srs_settings_v1:[4,0]},
    data:{...correctionLocal,srs_settings_v1:JSON.stringify(correctionResult.settings)}},generation,correctionView.sources.get(0),()=>true);
  const refreshed=await catalogExport.getSnapshot(code,send);
  const receipt=JSON.parse(catalogExport.catalog(refreshed).output).japaneseReviewRequests[0];
  assert.deepEqual(receipt.replacement,corrected);
  assert.equal(receipt.status,'applied');
  assert.equal(receipt.retired,true);
  assert.equal((await jp.applyCorrections(JSON.parse(refreshed.srs_settings_v1),loadedCorrection.proposal)).skipped,1);
});
