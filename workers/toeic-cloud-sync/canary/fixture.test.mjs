import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createCanary} from './fixture.mjs';
import runner from './run.cjs';

test('canary smoke uses the bound KV only for the temporary synthetic profile',async()=>{
  const run=await runner.createRun('memory-sync-storage-canary.fixture.workers.dev');
  const writes=new Map();
  const kv={
    async get(key,type){
      const value=writes.get(key)?.value;
      if(value===undefined)return null;
      if(type==='stream')return new Response(value).body;
      if(type==='json')return JSON.parse(typeof value==='string'?value:new TextDecoder().decode(value));
      return value;
    },
    async getWithMetadata(key,{type}){
      return {value:await this.get(key,type),metadata:writes.get(key)?.options.metadata};
    },
    async put(key,value,options){writes.set(key,{value,options});},
    async delete(key){writes.delete(key);},
    async list({prefix}){
      return {list_complete:true,keys:Array.from(writes).filter(([key])=>key.startsWith(prefix))
        .map(([name,{options}])=>({name,metadata:options.metadata}))};
    }
  };
  const worker=createCanary(run);
  const send=(url,options)=>worker.fetch(new Request(url,options),{TOEIC_SYNC_KV:kv});
  await runner.smoke(run,send,1);
  assert.ok(writes.size>0&&writes.size<=12);
  for(const [key,{options}] of writes){
    assert.ok(key.includes(run.code)&&key.includes(run.generation));
    assert.equal(options.expirationTtl,3600);
  }
  assert.equal((await send('https://production.example/__word_canary_version')).status,404);
  assert.equal((await send('https://'+run.host+'/proposals/publish',{method:'POST'})).status,403);
  assert.equal((await createCanary({...run,expiresAt:0}).fetch(
    new Request('https://'+run.host+'/__word_canary_version'),{TOEIC_SYNC_KV:kv})).status,404);
});
