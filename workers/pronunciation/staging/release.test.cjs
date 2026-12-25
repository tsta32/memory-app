'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fixed,versionBody,verifyCandidate,historicalSafe,fixtureAudio,normalized}=require('./release.cjs');
const fs=require('node:fs');
const original='00000000-0000-0000-0000-000000000001';
const base={id:original,compatibility_date:'2025-05-01',compatibility_flags:[],migration_tag:'v1',
  bindings:[
    {name:'PWA_ORIGIN',type:'plain_text',text:fixed.origin},
    {name:'VOICE_STAGING_OWNER',type:'plain_text',text:'memory-app-voice-staging-v1'},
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
