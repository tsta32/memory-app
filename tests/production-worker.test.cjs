'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const production=require('../scripts/deploy-production-worker.cjs');

const release='a'.repeat(40);
const context={GITHUB_REPOSITORY:'tsta32/memory-app',GITHUB_REF:'refs/heads/main',
  GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_SHA:release,RELEASE_SHA:release};
test('production release requires the exact main dispatch',()=>{
  production.requireRelease(context);
  for(const [field,value] of [['GITHUB_REPOSITORY','fork/memory-app'],['GITHUB_REF','refs/heads/codex/cloudflare-word-canary'],
    ['GITHUB_EVENT_NAME','pull_request'],['RELEASE_SHA','b'.repeat(40)]]){
    assert.throws(()=>production.requireRelease({...context,[field]:value}));
  }
});
test('the uploaded module serves the production Worker contract',async()=>{
  const code=production.bundle();
  const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  const endpoint='https://toeic-cloud-sync.tsta32.workers.dev/';
  assert.equal((await (await worker.fetch(new Request(endpoint),{})).json()).ok,true);
  const response=await worker.fetch(new Request(endpoint+'proposals/list?word-grades=1',{method:'POST'}),
    {TOEIC_SYNC_KV:{},SENTENCE_PROPOSALS_ENABLED:'true'});
  assert.equal(response.status,401);
});
for(const {fail,reuse,unrelated} of [{fail:false},{fail:true},{reuse:true},{reuse:true,unrelated:true}])
test('version-only deployment '+(unrelated?'rejects an unrelated inactive candidate':reuse?'reuses an identical inactive candidate':fail?'restores the prior version on rejection':'preserves settings and verifies public health'),async()=>{
  const namespace='c'.repeat(32), previous=randomUUID(), candidate=randomUUID();
  const bindings=[{type:'kv_namespace',name:'TOEIC_SYNC_KV',namespace_id:namespace},
    {type:'plain_text',name:'SENTENCE_PROPOSALS_ENABLED',text:'true'},{type:'secret_text',name:'FIXTURE_SECRET'}];
  const settings={bindings,observability:{enabled:false},annotations:{'workers/message':'previous version','workers/triggered_by':'upload'}};
  const baseline=production.settingsConfiguration(settings);
  const [binding,...others]=bindings;
  assert.doesNotThrow(()=>production.verifySettings(baseline,{...settings,
    annotations:{'workers/message':'candidate version','workers/commit_sha':release,'workers/tag':'release'}}));
  assert.throws(()=>production.verifySettings(baseline,{...settings,
    annotations:{'workers/message':'candidate version','workers/alias':'routing-alias'}}),/fields: annotations/);
  assert.throws(()=>production.verifySettings(baseline,{...settings,observability:{enabled:true}}),/fields: observability/);
  assert.throws(()=>production.verifySettings(baseline,{...settings,
    bindings:[{...binding,namespace_id:'d'.repeat(32)},...others]}),/fields: bindings/);
  const runtime={compatibility_date:'2025-03-01',compatibility_flags:[],usage_model:'standard'};
  assert.throws(()=>production.bindingConfig(bindings,'d'.repeat(32)));
  assert.throws(()=>production.singleVersion({versions:[{version_id:previous,percentage:50}]}));
  const oldEnvironment=process.env,oldFetch=global.fetch;
  try{
    process.env={...context,CLOUDFLARE_ACCOUNT_ID:'e'.repeat(32),PRODUCTION_KV_NAMESPACE_ID:namespace,
      CLOUDFLARE_API_TOKEN:'synthetic-test-token'};
    let active=previous,uploaded=!!reuse,settingsReads=0,uploads=0;
    const annotation='memory-app worker sha256 '+createHash('sha256').update(production.bundle()).digest('hex');
    const promoted=[];
    global.fetch=async(url,options={})=>{
      const path=new URL(url).pathname.split('/workers/scripts/toeic-cloud-sync')[1];
      const response=result=>Response.json({success:true,result});
      if(new URL(url).hostname==='toeic-cloud-sync.tsta32.workers.dev'){
        return options.method==='POST'?new Response(null,{status:401}):Response.json({ok:true});
      }
      if(path==='/deployments'&&options.method==='POST'){
        assert.equal(new URL(url).hostname,'api.cloudflare.com');
        active=JSON.parse(options.body).versions[0].version_id;
        promoted.push(active);
        if(fail&&active===candidate)throw Error('Synthetic acknowledgement loss');
        return response({});
      }
      if(path==='/deployments')return response({deployments:[{id:active,versions:[{version_id:active,percentage:100}]}]});
      if(path==='/settings')return response({...settings,bindings:settingsReads++%2?[...bindings].reverse():bindings,
        annotations:uploaded?{'workers/message':'candidate version','workers/commit_sha':release,'workers/triggered_by':'upload'}:settings.annotations});
      if(path==='/versions'&&options.method==='POST'){
        assert.equal(new URL(url).searchParams.get('bindings_inherit'),'strict');
        const metadata=JSON.parse(await options.body.get('metadata').text());
        assert.deepEqual(metadata.bindings,production.bindingConfig(bindings,namespace));
        assert.equal(metadata.compatibility_date,runtime.compatibility_date);
        assert.equal(metadata.annotations['workers/commit_sha'],release);
        uploads++;uploaded=true;
        return response({id:candidate});
      }
      if(path==='/versions')return response({items:uploaded?[{id:candidate},{id:previous}]:[{id:previous}]});
      if(['/versions/'+previous,'/versions/'+candidate].includes(path)){
        return response({id:path.split('/').at(-1),resources:{bindings,script_runtime:runtime},
          annotations:{'workers/message':path.endsWith(candidate)&&!unrelated?annotation:'other version'}});
      }
      throw Error('Unexpected endpoint in fixture');
    };
    if(unrelated)await assert.rejects(production.deploy(),/An unrelated inactive Worker version exists/);
    else if(fail)await assert.rejects(production.deploy(),/Synthetic acknowledgement loss/);
    else await production.deploy();
    assert.deepEqual(promoted,unrelated?[]:fail?[candidate,previous]:[candidate]);
    assert.equal(uploads,reuse?0:1);
  }finally{process.env=oldEnvironment;global.fetch=oldFetch;}
});
