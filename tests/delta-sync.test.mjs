import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import Delta from '../sync-delta.js';
import Integrity from '../sync-integrity.js';
import Overrides from '../card-overrides.js';
import Merge from '../sync-merge.js';
import catalogExport from '../scripts/sync-sentence-library.cjs';
import rollback from '../scripts/prepare-delta-rollback.cjs';
import worker from '../workers/toeic-cloud-sync/worker.mjs';

const keys=Integrity.keys;
const endpoint='https://test.invalid/';
const encoder=new TextEncoder();
const decoder=new TextDecoder();

function memoryKv(){
  const values=new Map(),meta=new Map();
  return {
    values,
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
