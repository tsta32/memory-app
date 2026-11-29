import assert from 'node:assert/strict';
import {test} from 'node:test';
import Retry from '../sync-retry.js';
import worker from '../workers/toeic-cloud-sync/worker.mjs';

test('daily KV backoff survives reload, and write limits leave reads available',()=>{
  const values=new Map(),storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
  let now=Date.UTC(2026,10,29,23,59,0);
  const newGate=()=>Retry.gate(storage,()=>now);
  newGate().remember(Retry.fromResponse(new Response(null,{status:429,headers:{'X-Memory-KV-Limit':'write-daily'}}),'write'));
  assert.throws(()=>newGate().check('write'),/quota wait/);
  assert.doesNotThrow(()=>newGate().check('read'));
  now=Date.UTC(2026,10,30,0,0,1);
  assert.doesNotThrow(()=>newGate().reserveCommit());
  assert.throws(()=>newGate().reserveCommit(),/commit wait/);
  now+=1250;
  assert.doesNotThrow(()=>newGate().reserveCommit());
  newGate().remember({operation:'read',daily:true});
  assert.throws(()=>newGate().check('read'),/quota wait/);
  assert.throws(()=>newGate().check('write'),/quota wait/);
});
test('Worker emits structured quota scope without exposing raw KV errors',async()=>{
  const request=new Request('https://test.invalid/compact',{method:'POST',body:JSON.stringify({action:'get',code:'quota_fixture'})});
  const result=await worker.fetch(request,{TOEIC_SYNC_KV:{async get(){throw Error('KV daily read limit exceeded - private context');}}});
  assert.equal(result.status,429);
  assert.equal(result.headers.get('X-Memory-KV-Limit'),'read-daily');
  assert(Number(result.headers.get('Retry-After'))>0);
  assert(!((await result.text()).includes('private context')));
  const write=await worker.fetch(new Request('https://test.invalid/',{method:'POST',
    body:JSON.stringify({action:'set',code:'quota_fixture',data:{ok:true}})}),
  {TOEIC_SYNC_KV:{async get(){return null;},async put(){throw Error('KV 429 Too Many Requests');}}});
  assert.equal(write.status,429);
  assert.equal(write.headers.get('X-Memory-KV-Limit'),'write-throttled');
});

test('legacy migration freeze preserves reads and fences old writes',async()=>{
  const configuration=JSON.stringify({generation:'00000000-0000-4000-8000-000000000000',legacySha256:'a'.repeat(64),
    devices:['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'],mode:'legacy-frozen'});
  const env={TOEIC_SYNC_KV:{async get(key){return key.startsWith('compact:')?configuration:'{"old":true}';},
    async put(){assert.fail('frozen write');}}};
  const send=(path,action)=>worker.fetch(new Request('https://test.invalid'+path,{method:'POST',
    body:JSON.stringify({action,code:'quota_fixture',data:{late:true}})}),env);
  assert.deepEqual(await (await send('/','get')).json(),{ok:true,data:{old:true}});
  assert.deepEqual(await (await send('/compact','get')).json(),{ok:true,data:{old:true}});
  assert.equal((await send('/','set')).status,409);
});
