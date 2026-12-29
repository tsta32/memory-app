'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const root='https://toeic-cloud-sync.tsta32.workers.dev/';
function fixture(){
  const values=new Map(),code='synthetic_owner_code',generation=randomUUID(),device=randomUUID(),second=randomUUID();
  values.set('compact:'+code,JSON.stringify({generation,legacySha256:'0'.repeat(64),devices:[device,second],mode:'delta'}));
  const kv={
    get:async(k,type)=>{const v=values.get(k)??null;return type==='json'&&v!==null?JSON.parse(v):v;},
    put:async(k,v)=>values.set(k,v),
    delete:async k=>values.delete(k),
    list:async({prefix,limit})=>{const keys=[...values.keys()].filter(k=>k.startsWith(prefix));return {keys:keys.slice(0,limit).map(name=>({name})),list_complete:keys.length<=limit};}
  };
  const headers={Authorization:'Bearer '+code,'X-Memory-Generation':generation,'X-Memory-Device':device};
  const call=async(path,auth=headers,body={})=>{
    const {default:worker}=await import('../workers/toeic-cloud-sync/worker.mjs');
    const res=await worker.fetch(new Request(root+path,{method:'POST',headers:{'Content-Type':'application/json',...auth},body:JSON.stringify(body)}),{TOEIC_SYNC_KV:kv});
    return {status:res.status,body:await res.json()};
  };
  return {call,headers,values,code,generation,device,second};
}
const batch=()=>({version:1,id:randomUUID(),items:[{id:randomUUID(),at:Date.now(),expression:'run',source:'They run a repair shop.'}]});
test('scoped token only sends, enrolled owner may receive and acknowledge; retries are idempotent',async()=>{
  const f=fixture(),p=await f.call('reading/pair');
  assert.equal(p.status,200);assert.match(p.body.token,/^rv1\.[a-f0-9]{64}$/);
  const send={Authorization:'Bearer '+p.body.token},b=batch();
  assert.equal((await f.call('reading/list',send)).status,401);
  assert.equal((await f.call('reading/pair',send)).status,401);
  assert.equal((await f.call('reading/send',f.headers,b)).status,401);
  assert.equal((await f.call('delta/read/'+'0'.repeat(64),send)).status,400);
  assert.equal((await f.call('',send,{action:'get',code:p.body.token})).status,400);
  assert.equal((await f.call('reading/send',send,b)).status,201);
  assert.equal((await f.call('reading/send',send,b)).status,200);
  assert.equal((await f.call('reading/send',send,{...b,items:[{...b.items[0],expression:'repair'}]})).status,409);
  assert.deepEqual((await f.call('reading/list')).body.batches,[b.id]);
  assert.equal((await f.call('reading/read/'+b.id,{...f.headers,'X-Memory-Device':randomUUID()})).status,403);
  assert.deepEqual((await f.call('reading/read/'+b.id,{...f.headers,'X-Memory-Device':f.second})).body,b);
  assert.equal((await f.call('reading/ack/'+b.id,send)).status,401);
  assert.equal((await f.call('reading/ack/'+b.id)).status,200);
  assert.deepEqual((await f.call('reading/list')).body.batches,[]);
  assert.equal((await f.call('reading/send',send,b)).status,201);
  assert.equal((await f.call('reading/revoke')).status,200);
  assert.equal((await f.call('reading/send',send,batch())).status,403);
  assert.deepEqual((await f.call('reading/list')).body.batches,[b.id]);
});
test('malformed input, unrelated fields, invalid source and queue pressure do not write',async()=>{
  const f=fixture(),p=await f.call('reading/pair'),send={Authorization:'Bearer '+p.body.token};
  const b=batch();
  for(const invalid of [{...b,audio:'forbidden'},{...b,items:[{...b.items[0],source:'Different text.'}]},{...b,items:[{...b.items[0],at:-1}]}])
    assert.equal((await f.call('reading/send',send,invalid)).status,400);
  assert.equal((await f.call('reading/list')).body.batches.length,0);
  for(let i=0;i<16;i++)assert.equal((await f.call('reading/send',send,batch())).status,201);
  assert.equal((await f.call('reading/send',send,batch())).status,409);
  assert.equal((await f.call('reading/list')).body.batches.length,16);
});
