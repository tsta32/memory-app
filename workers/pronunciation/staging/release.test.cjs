'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fixed,versionBody,verifyCandidate,historicalSafe,fixtureAudio,normalized,verifyLoggingDisabled}=require('./release.cjs');
const fs=require('node:fs');
const {verifyCloudflare}=require('./prepare.cjs');
const original='00000000-0000-0000-0000-000000000001';
const base={id:original,compatibility_date:'2025-05-01',compatibility_flags:[],migration_tag:'v1',
  bindings:[
    {name:'PWA_ORIGIN',type:'plain_text',text:fixed.origin},
    {name:'VOICE_STAGING_OWNER',type:'plain_text',text:'memory-app-voice-production-v1'},
    {name:'VOICE_QUOTA',type:'durable_object_namespace',class_name:'VoiceQuota',namespace_id:'fixture-namespace'},
    ...['AZURE_SPEECH_KEY','AZURE_SPEECH_REGION','VOICE_TOKEN_SHA256'].map(name=>({name,type:'secret_text'}))]};
const code=fs.readFileSync(process.env.VOICE_CODE_PATH||require('node:path').join(__dirname,'../index.mjs'));
test('test token stays candidate-only; release inherits all six bindings from original deployed ID',()=>{
  const test=versionBody(base,code,'test-digest'),release=versionBody(base,code);
  assert.equal(test.bindings.find(b=>b.name==='VOICE_TOKEN_SHA256').text,'test-digest');
  assert.equal(test.bindings.filter(b=>b.version_id===original).length,5);
  assert.equal(release.bindings.filter(b=>b.version_id===original&&b.type==='inherit').length,6);
  assert.equal(release.migrations,undefined);assert.equal(release.bindings.some(b=>b.text),false);
  assert.equal(Buffer.from(release.modules[0].content_base64,'base64').compare(code),0);
});
test('wrong origin, lost quota, wrong code, extra binding fail closed',()=>{
  assert.throws(()=>versionBody({...base,bindings:base.bindings.map(b=>b.name==='PWA_ORIGIN'?{...b,text:'wrong'}:b)},code));
  assert.throws(()=>versionBody({...base,bindings:base.bindings.map(b=>b.name==='VOICE_STAGING_OWNER'?{...b,text:'memory-app-voice-staging-v1'}:b)},code));
  const candidate={...base,modules:[{name:'index.mjs',content_base64:code.toString('base64')}]};
  verifyCandidate(base,candidate,code);
  assert.throws(()=>verifyCandidate(base,{...candidate,bindings:candidate.bindings.map(b=>b.name==='VOICE_QUOTA'?{...b,namespace_id:'other'}:b)},code));
  assert.throws(()=>verifyCandidate(base,candidate,Buffer.from('changed')));
  assert.throws(()=>versionBody({...base,bindings:[...base.bindings,{name:'unexpected',type:'secret_text'}]},code));
});
test('retained version must have credential and origin checks before previews are enabled',()=>{
  const version={...base,main_module:'index.mjs',modules:[{name:'index.mjs',content_base64:code.toString('base64')}]};
  assert.equal(historicalSafe(version),true);
  assert.equal(historicalSafe({...version,modules:[{name:'index.mjs',content_base64:Buffer.from('export default {fetch(){return new Response("unsafe")}}').toString('base64')}]}),false);
  assert.equal(historicalSafe({...version,bindings:version.bindings.filter(b=>b.name!=='VOICE_TOKEN_SHA256')}),false);
});
test('speech fixture conversion keeps correct format and short duration',()=>{
  fixtureAudio(process.env.RUNNER_TEMP);
  assert.equal(normalized(' こんにちは。 '),'こんにちは');
});

test('only the exact production marker and origin pass the dedicated release ownership guard',async()=>{
  const account='a'.repeat(32),subdomain=fixed.subdomain,token='fixture';
  const mock=(marker,origin=fixed.origin,type='plain_text')=>async url=>{
    const json=(result,status=200)=>({ok:status===200,status,json:async()=>result});
    if(url.endsWith('/subdomain'))return json({result:{subdomain}});
    if(url.endsWith('/scripts'))return json({result:[{id:fixed.name}]});
    if(url.endsWith('/'+fixed.name+'/settings'))return json({result:{bindings:[{name:'VOICE_STAGING_OWNER',type,text:marker},{name:'PWA_ORIGIN',type:'plain_text',text:origin}]}});
    if(url.endsWith('/memory-app-voice-ui-test/settings'))return json({errors:[{code:10007}]},404);
    throw Error('Unexpected test URL');
  };
  const check=(fetcher,productionVoiceRelease=true)=>verifyCloudflare({account,token,subdomain,fetcher,productionVoiceRelease});
  await check(mock('memory-app-voice-production-v1'));
  await assert.rejects(check(mock('memory-app-voice-staging-v1')));
  await assert.rejects(check(mock('memory-app-voice-production-v1','https://wrong.invalid')));
  await assert.rejects(check(mock('memory-app-voice-production-v1',fixed.origin,'secret_text')));
  await assert.rejects(check(mock('memory-app-voice-production-v1'),false));
  await check(mock('memory-app-voice-staging-v1'),false);
});

test('Worker-level logging uses explicit legacy or modern disabled fields and rejects unsafe or unknown configuration',()=>{
  const off={observability:{logs:{enabled:false,destinations:[]},traces:{enabled:false,destinations:[]},issues:{enabled:false}},logpush:false};
  verifyLoggingDisabled(off,{});
  verifyLoggingDisabled({...off,observability:{...off.observability,enabled:true}},{});
  verifyLoggingDisabled({}, {observability:{enabled:false},logpush:false,tail_consumers:[]});
  assert.throws(()=>verifyLoggingDisabled({},{}));
  assert.throws(()=>verifyLoggingDisabled(off,{logpush:true}));
  assert.throws(()=>verifyLoggingDisabled(off,{tail_consumers:[{}]}));
  assert.throws(()=>verifyLoggingDisabled(off,{observability:{traces:{enabled:true}}}));
  assert.throws(()=>verifyLoggingDisabled(off,{observability:{logs:{enabled:true}}}));
  assert.throws(()=>verifyLoggingDisabled(off,{observability:{issues:{enabled:true}}}));
  assert.throws(()=>verifyLoggingDisabled(off,{observability:{enabled:true}}));
  assert.throws(()=>verifyLoggingDisabled(off,{observability:{logs:{destinations:['unexpected']}}}));
});
