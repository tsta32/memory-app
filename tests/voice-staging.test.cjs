'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {createHash,webcrypto}=require('node:crypto');
const {prepare,targets,verifyInvocation,verifyCloudflare}=require('../workers/pronunciation/staging/prepare.cjs');

const sha='1'.repeat(40);
test('limits deployment to a push on the specific repository and staging branch',()=>{
  const event={GITHUB_REPOSITORY:'tsta32/memory-app',GITHUB_REF:'refs/heads/codex/voice-staging-deploy',
    GITHUB_EVENT_NAME:'push',GITHUB_SHA:sha};
  verifyInvocation(event);
  for(const delta of [{GITHUB_REF:'refs/heads/main'},{GITHUB_REPOSITORY:'someone/fork'},
    {GITHUB_EVENT_NAME:'pull_request'},{GITHUB_SHA:'main'}]){
    assert.throws(()=>verifyInvocation({...event,...delta}),/designated staging/);
  }
  assert.throws(()=>targets('tsta32.github.io'));
});

test('staging build pins origins, SQLite class, SHA, and keeps production network access outside CSP',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'memory-voice-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true}));
  const out=path.join(dir,'out');
  const {voiceOrigin,appOrigin}=prepare(out,'fixture',sha);
  const read=file=>fs.readFileSync(path.join(out,file),'utf8');
  const voice=JSON.parse(read('voice.json'));
  const pwa=JSON.parse(read('pwa.json'));
  assert.equal(voice.name,'memory-app-pronunciation-test');
  assert.deepEqual(voice.migrations,[{tag:'v1',new_sqlite_classes:['VoiceQuota']}]);
  assert.equal(voice.vars.PWA_ORIGIN,appOrigin);
  assert.equal(pwa.name,'memory-app-voice-ui-test');
  assert.equal(pwa.preview_urls,false);
  assert.ok(read('assets/_headers').includes("connect-src 'self' "+voiceOrigin+';'));
  assert.ok(read('assets/_headers').includes("connect-src 'none'"));
  assert.ok(read('assets/sync-bootstrap.js').includes("var syncCode='';"));
  assert.ok(read('assets/sync-bootstrap.js').includes('function start(){loadApp();}'));
  assert.ok(read('assets/index.html').includes('staging-fixture.js'));
  assert.equal(JSON.parse(read('assets/voice-staging-build.json')).sha,sha);
});

test('account and worker ownership guards fail closed before deployment',async()=>{
  const args={account:'1'.repeat(32),token:'synthetic',subdomain:'fixture'};
  const paths=[];
  await verifyCloudflare({...args,fetcher:async url=>{
    paths.push(new URL(url).pathname);
    if(url.endsWith('/subdomain'))return Response.json({result:{subdomain:'fixture'}});
    if(url.endsWith('/scripts'))return Response.json({result:[{id:'memory-app-pronunciation-test'}]});
    if(url.endsWith('/memory-app-pronunciation-test/settings')){
      return Response.json({result:{bindings:[{name:'VOICE_STAGING_OWNER',type:'plain_text',text:'memory-app-voice-staging-v1'}]}});
    }
    return Response.json({errors:[{code:10007}]},{status:404});
  }});
  assert.deepEqual(paths.map(path=>path.split('/workers/')[1]),[
    'subdomain','scripts','scripts/memory-app-pronunciation-test/settings','scripts/memory-app-voice-ui-test/settings']);
  await assert.rejects(verifyCloudflare({...args,fetcher:async()=>Response.json({result:{subdomain:'different'}})}),/subdomain/);
  await assert.rejects(verifyCloudflare({...args,subdomain:'tsta32',fetcher:async()=>assert.fail('production API call')}),/production/);
  const accountThen=(inventoryResponse, settingsResponse=Response.json({result:{bindings:[]}}))=>async url=>{
    if(url.endsWith('/subdomain'))return Response.json({result:{subdomain:'fixture'}});
    if(url.endsWith('/scripts'))return inventoryResponse;
    return settingsResponse;
  };
  await assert.rejects(verifyCloudflare({...args,fetcher:accountThen(
    Response.json({result:[{id:'toeic-cloud-sync'}]}))}),/dedicated account/);
  await assert.rejects(verifyCloudflare({...args,fetcher:accountThen(
    Response.json({result:[],result_info:{total_count:2,total_pages:2}}))}),/dedicated account/);
  await assert.rejects(verifyCloudflare({...args,fetcher:accountThen(
    Response.json({errors:[{code:10000}]},{status:403}))}),/inventory/);
  await assert.rejects(verifyCloudflare({...args,fetcher:accountThen(
    Response.json({result:[]}))}),/ownership marker/);
  await assert.rejects(verifyCloudflare({...args,fetcher:accountThen(
    Response.json({result:[]}),Response.json({errors:[{code:10000}]},{status:403}))}),/ownership marker/);
});

test('only the known static deployment can migrate to an ownership-marked UI Worker', async()=>{
  const subdomain='memory-app-voice-test', app='memory-app-voice-ui-test', worker='memory-app-pronunciation-test';
  const {appOrigin,voiceOrigin}=targets(subdomain);
  const sha='3cd3c88244fd016ca6ee0e825464144c344350ce';
  const check=(build,settingsStatus=200)=>verifyCloudflare({account:'1'.repeat(32),token:'synthetic',subdomain,
    fetcher:async (url,options)=>{
      if(url.endsWith('/subdomain'))return Response.json({result:{subdomain}});
      if(url.endsWith('/scripts'))return Response.json({result:[{id:app},{id:worker}]});
      if(url.endsWith('/'+worker+'/settings'))return Response.json({result:{bindings:[
        {name:'VOICE_STAGING_OWNER',type:'plain_text',text:'memory-app-voice-staging-v1'}]}});
      if(url.endsWith('/'+app+'/settings'))return Response.json({result:{bindings:[]}},{status:settingsStatus});
      assert.equal(url,appOrigin+'/voice-staging-build.json');
      assert.equal(new Headers(options.headers).has('Authorization'),false);
      return Response.json(build);
    }});
  const known={sha,app,worker,appOrigin,voiceOrigin};
  await check(known);
  await assert.rejects(check({...known,sha:'f'.repeat(40)}),/ownership marker/);
  await assert.rejects(check(known,403),/ownership marker/);
});

test('the browser generates and clears a 256-bit token and digest without network APIs',async()=>{
  const input=Object.fromEntries(['token','hash','generate','status'].map(id=>[id,{value:''}]));
  input.generate.addEventListener=(_event,callback)=>{input.generate.click=callback;};
  let clear;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../workers/pronunciation/staging/voice-token.js'),'utf8'),{
    document:{getElementById:id=>input[id]},
    window:{addEventListener:(_event,callback)=>{clear=callback;}},
    crypto:webcrypto,TextEncoder
  });
  await input.generate.click();
  assert.match(input.token.value,/^[a-f0-9]{64}$/);
  assert.equal(input.hash.value,createHash('sha256').update(input.token.value).digest('hex'));
  clear();
  assert.equal(input.token.value,'');
  assert.equal(input.hash.value,'');
});
