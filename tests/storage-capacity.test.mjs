import assert from 'node:assert/strict';
import { test } from 'node:test';
import capacity from '../storage-capacity.js';
import worker from '../workers/toeic-cloud-sync/worker.mjs';

test('capacity accounts for UTF-8, UTF-16 and escaping, and warns at both boundaries',()=>{
  const data={cards:'{"ko":"한글"}',notes:'a\\b'};
  const measured=capacity.snapshot(data,['cards','notes','missing']);
  assert.equal(measured.chars,JSON.stringify(data).length);
  assert.equal(measured.bytes,Buffer.byteLength(JSON.stringify(data)));
  assert.equal(measured.entries[0].bytes,Buffer.byteLength(data.cards));
  assert.equal(measured.entries[0].share,Buffer.byteLength(JSON.stringify({cards:data.cards}).slice(1,-1))/measured.bytes);
  assert.equal(measured.entries[2].bytes,null);
  assert.deepEqual(capacity.limits(),{chars:1_000_000,bytes:null,advertised:false});
  const configured=capacity.limits(new Headers({'X-Memory-Sync-Max-Chars':'5000000','X-Memory-Sync-Max-Bytes':'8388608'}));
  assert.deepEqual(configured,{chars:5_000_000,bytes:8*1024*1024,advertised:true});
  assert.equal(capacity.utilization({chars:500_000,bytes:4*1024*1024},configured),0.5);
  assert.deepEqual([.799,.8,.8999,.9,1].map(capacity.warning),['','주의','주의','경고','경고']);
  const local=capacity.local({length:1,key:()=> 'a',getItem:()=> '한a'});
  assert.equal(local.bytes,6);
  assert.equal(local.remaining,5*1024*1024-6);
});

test('learning Worker accepts snapshots at the existing limit, rejects oversize inputs and preserves KV bytes on failure',async()=>{
  const saved=new Map();
  let writes=0;
  const env={TOEIC_SYNC_KV:{get:k=>saved.get(k),put:(k,v)=>{writes++;saved.set(k,v);}}};
  const call=(action,data,headers={})=>worker.fetch(new Request('https://worker.invalid/',{
    method:'POST',headers,body:JSON.stringify({code:' synthetic12 ',action,data})
  }),env);
  const origin='https://tsta32.github.io';
  assert.equal((await call('set',{dummy:'source'},{Origin:'https://other.invalid'})).status,403);
  const data={one:'x'.repeat(999_990)};
  assert.equal(JSON.stringify(data).length,1_000_000);
  const accepted=await call('set',data,{Origin:origin});
  assert.deepEqual(await accepted.json(),{ok:true,saved:true});
  assert.equal(accepted.headers.get('X-Memory-Sync-Max-Chars'),'1000000');
  assert.match(accepted.headers.get('Access-Control-Expose-Headers'),/X-Memory-Sync-Max-Bytes/);
  assert.equal(writes,1);
  assert.equal(saved.get('sync:synthetic12'),JSON.stringify(data));
  assert.deepEqual(await (await call('get')).json(),{ok:true,data});
  assert.equal((await call('set',{one:'x'.repeat(999_991)})).status,413);
  assert.equal((await call('set','한'.repeat(999_999))).status,413);
  assert.equal((await call('set','a',{'Content-Length':String(4*1024*1024+1)})).status,413);
  assert.equal((await call('set','a'.repeat(4*1024*1024))).status,413);
  assert.equal(writes,1);
  assert.equal(saved.get('sync:synthetic12'),JSON.stringify(data));
  const multibyte='한'.repeat(999_998);
  assert.equal(Buffer.byteLength(JSON.stringify(multibyte)),2_999_996);
  assert.equal((await call('set',multibyte)).status,200);
  assert.equal((await (await call('get')).json()).data,multibyte);
  const malformed=await worker.fetch(new Request('https://worker.invalid/',{method:'POST',body:'null'}),env);
  assert.equal(malformed.status,400);
  assert.equal(writes,2);
});
