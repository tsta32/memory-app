'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const crypto=require('node:crypto');
const {gunzipSync}=require('node:zlib');
const path=require('node:path');
const {verifyInvocation,verifyCloudflare}=require('./prepare.cjs');
const fixed={repository:'tsta32/memory-app',branch:'refs/heads/codex/voice-staging-deploy',
  sha:'a86ebc3fd1c71671bc1fe4d48ead6981384d44d6',base:'e35217bc906619ee9b22a2637bd6248b61bc9acd',
  sha256:'2fb499108a8a812db57066cf2734c6fb9ad700872a706fe527830447847c68ba',
  name:'memory-app-pronunciation-test',subdomain:'memory-app-voice-test',origin:'https://tsta32.github.io'};
const live='https://'+fixed.name+'.'+fixed.subdomain+'.workers.dev';
const digest=buffer=>crypto.createHash('sha256').update(buffer).digest('hex');
const validId=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
const required={PWA_ORIGIN:'plain_text',VOICE_STAGING_OWNER:'plain_text',VOICE_QUOTA:'durable_object_namespace',
  AZURE_SPEECH_KEY:'secret_text',AZURE_SPEECH_REGION:'secret_text',VOICE_TOKEN_SHA256:'secret_text'};
const fixtures=[
  {locale:'ja-JP',name:'ja',reference:'こんにちは',url:'https://upload.wikimedia.org/wikipedia/commons/d/db/Ja-konnichiwa.ogg',sha:'46fa758104cd3e4f364d71dcff508d98378d3a8c9e695e38bbaebeb774f6751a',match:/^(こんにちは|こんにちわ|今日は)$/},
  {locale:'en-US',name:'en',reference:'hello',url:'https://upload.wikimedia.org/wikipedia/commons/5/52/En-us-hello.ogg',sha:'ade8485f1cfd454e27ec1bb93cc0234d3187b2507230f72e96f46ac686e82972',match:/^hello$/i}
];
function safe(condition,message){if(!condition)throw new Error(message);}
// Worker-level logging is independent of version bindings. Use the dedicated
// script-settings endpoint and current Worker API, not just legacy version settings.
// https://developers.cloudflare.com/api/workers/legacy/scripts/settings/methods/get/
// https://developers.cloudflare.com/api/workers/methods/get/
function verifyLoggingDisabled(worker,scriptSettings){
  const isRecord=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  safe(isRecord(worker)&&isRecord(scriptSettings),'Missing Worker-level logging metadata');
  const flags=[worker,scriptSettings].map(s=>({
    legacy:s.observability?.enabled,logs:s.observability?.logs?.enabled,
    traces:s.observability?.traces?.enabled,issues:s.observability?.issues?.enabled,
    logpush:s.logpush,tail:s.tail_consumers==null?0:Array.isArray(s.tail_consumers)?s.tail_consumers.length:'invalid',
    destinations:['logs','traces'].map(k=>s.observability?.[k]?.destinations).map(v=>v==null?0:Array.isArray(v)?v.length:'invalid')
  }));
  // Only booleans, counts, or the literal 'invalid'; never log settings/binding values.
  const normalizedFlags=flags.map(x=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,k==='tail'||k==='destinations'?v:v===undefined?'absent':typeof v==='boolean'?v:'invalid'])));
  // A nested logs.enabled is the actual Logs switch; the legacy flag is its
  // shorthand. An absent shorthand must not block an explicitly disabled switch.
  const goodFlags=flags.every(x=>['legacy','logs','traces','issues','logpush'].every(k=>x[k]===undefined||typeof x[k]==='boolean')&&
    (x.logs??x.legacy)!==true&&x.traces!==true&&x.issues!==true&&x.logpush!==true&&x.tail===0&&x.destinations.every(n=>n===0));
  const explicitOff=flags.some(x=>(x.logs??x.legacy)===false);
  safe(goodFlags&&explicitOff,'Worker logging mismatch (Worker API, script-level API): '+JSON.stringify(normalizedFlags));
}
function normalized(text){return text.normalize('NFKC').replace(/[\s、。.,!?！？]/gu,'').trim();}
function bindings(v){safe(Array.isArray(v.bindings),'Missing version bindings');
  const map=Object.fromEntries(v.bindings.map(b=>[b.name,b]));
  safe(v.bindings.length===Object.keys(required).length&&Object.entries(required).every(([n,t])=>map[n]?.type===t),'Unexpected binding inventory; stop');
  safe(map.PWA_ORIGIN.text===fixed.origin&&map.VOICE_STAGING_OWNER.text==='memory-app-voice-production-v1','Wrong Worker origin/ownership');
  const q=map.VOICE_QUOTA;
  safe(q.class_name==='VoiceQuota'&&(!q.script_name||q.script_name===fixed.name)&&typeof q.namespace_id==='string'&&q.namespace_id.length>0,'No verified existing quota namespace');
  return map;
}
function validateBase(v){
  const b=bindings(v);
  safe(validId(v.id)&&/^\d{4}-\d{2}-\d{2}$/.test(v.compatibility_date),'Invalid version metadata');
  // Only a single module, one existing SQLite class, no assets, no extra services.
  safe(!v.assets&&!v.containers?.length,'Unexpected assets or containers');
  safe(v.migration_tag==='v1','Unexpected quota migration tag');
  return b;
}
function versionBody(base,code,testDigest){
  validateBase(base);
  const result={main_module:'index.mjs',modules:[{name:'index.mjs',content_type:'application/javascript+module',content_base64:code.toString('base64')}],
    compatibility_date:base.compatibility_date,compatibility_flags:base.compatibility_flags??[],
    bindings:base.bindings.map(b=>b.name==='VOICE_TOKEN_SHA256'&&testDigest?{name:b.name,type:'secret_text',text:testDigest}:{name:b.name,type:'inherit',version_id:base.id}),
    annotations:{'workers/message':testDigest?'Japanese voice isolated canary; never deploy':'Japanese voice verified release','workers/commit_sha':fixed.sha}};
  for(const k of ['limits','cache_options'])if(base[k]!=null)result[k]=base[k];
  return result;
}
function verifyCandidate(base,version,code){
  const old=bindings(base),next=bindings(version);
  safe(next.VOICE_QUOTA.namespace_id===old.VOICE_QUOTA.namespace_id,'Quota namespace changed');
  safe(version.compatibility_date===base.compatibility_date&&JSON.stringify(version.compatibility_flags??[])===JSON.stringify(base.compatibility_flags??[]),'Compatibility changed');
  const mod=version.modules?.find(m=>m.name==='index.mjs');
  safe(mod&&digest(Buffer.from(mod.content_base64??'','base64'))===digest(code),'Uploaded code mismatch');
}
function historicalSafe(version){
  // Preview enablement can expose retained versions. Require the known existing guard in
  // every retained credential-bearing module, reject unexpected endpoints or resources.
  const b=version.bindings??[];
  if(!Array.isArray(version.bindings))return false;
  if(b.some(x=>!Object.hasOwn(required,x.name)))return false;
  if(!b.some(x=>x.name==='AZURE_SPEECH_KEY'))return true;
  if(!b.some(x=>x.name==='VOICE_TOKEN_SHA256'&&x.type==='secret_text'))return false;
  const origin=b.find(x=>x.name==='PWA_ORIGIN');
  if(!origin||![fixed.origin,'https://memory-app-voice-ui-test.memory-app-voice-test.workers.dev'].includes(origin.text))return false;
  const main=version.modules?.find(x=>x.name===version.main_module);
  if(!main||!main.content_base64)return false;
  const code=Buffer.from(main.content_base64,'base64').toString('utf8').replace(/\s+/g,'').replaceAll('"',"'");
  const originGuard="if(!origin||origin!==env.PWA_ORIGIN)returnnewResponse(null,{status:403})";
  const authGuard="if(!awaitauthorized(request.headers.get('Authorization'),env.VOICE_TOKEN_SHA256)){returnreply(401,{error:'unauthorized'})";
  return code.includes(originGuard)&&code.includes(authGuard)&&code.includes("crypto.subtle.digest('SHA-256'")&&code.includes("env.VOICE_QUOTA");
}
function makeClient(account,token,fetcher=fetch){
  safe(/^[a-f0-9]{32}$/.test(account??'')&&!!token,'Missing protected environment credentials');
  return async function api(route,method='GET',data){
    const response=await fetcher('https://api.cloudflare.com/client/v4/accounts/'+account+'/workers'+route,{method,redirect:'error',
      headers:{Authorization:'Bearer '+token,...(data?{'Content-Type':'application/json'}:{})},
      ...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(15000)});
    const json=await response.json().catch(()=>null);
    safe(response.ok&&json?.success===true,'Cloudflare API '+method+' '+route.split('?')[0].replace(/[0-9a-f-]{32,36}/gi,'[id]')+' failed HTTP '+response.status+' codes '+(json?.errors??[]).map(x=>x.code).join(','));
    return json;
  };
}
const script='/scripts/'+fixed.name;
async function active(api){
  const r=(await api(script+'/deployments')).result;
  const rows=r?.deployments??r?.items;
  safe(Array.isArray(rows)&&rows.length>0,'No deployment history');
  const dep=[...rows].sort((a,b)=>String(b.created_on).localeCompare(String(a.created_on)))[0];
  safe(dep?.versions?.length===1&&dep.versions[0].percentage===100&&validId(dep.versions[0].version_id),'No single verified active version');
  return dep.versions[0].version_id;
}
async function smoke(url,{ja,old=false}={}){
  const options={redirect:'error',signal:AbortSignal.timeout(15000)};
  const req=(method,origin)=>fetch(url+'/assess',{...options,method,headers:{Origin:origin}});
  const pre=await req('OPTIONS',fixed.origin);
  safe(pre.status===204&&pre.headers.get('access-control-allow-origin')===fixed.origin,'Origin preflight failed');
  const headers=pre.headers.get('access-control-allow-headers')?.toLowerCase()??'';
  safe(headers.includes('x-pronunciation-reference')&&headers.includes('authorization')&&headers.includes('content-type'),'English CORS regressed');
  if(ja)safe(headers.includes('x-pronunciation-language'),'Japanese CORS missing');
  if(old)safe(!headers.includes('x-pronunciation-language'),'Unexpected already-changed live Worker');
  safe((await req('POST',fixed.origin)).status===401,'Unauthenticated request not rejected');
  safe((await req('POST','https://fixture.invalid')).status===403,'Foreign origin not rejected');
}
function fixtureAudio(){
  const data=JSON.parse(fs.readFileSync(path.join(__dirname,'release-audio.json'),'utf8'));
  const expected={ja:'a124488d6e7b5e0eb5963d8da24eabf241c955fbfd470c808096e509cd7a9f26',en:'cd62318bba861b9e95e0a1f4fb4162fb01f0c3ee5d027d5209b6e9018c8edb2f'};
  for(const f of fixtures){
    f.wav=gunzipSync(Buffer.from(data[f.name].gzipBase64,'base64'),{maxOutputLength:128044});
    safe(digest(f.wav)===expected[f.name]&&f.wav.length>=364&&f.wav.length<=128044,'Pinned fixture invalid');
  }
}
async function speechSmoke(url,token){
  for(const f of fixtures){
    const headers={Origin:fixed.origin,Authorization:'Bearer '+token,'Content-Type':'audio/wav','X-Pronunciation-Reference':encodeURIComponent(f.reference)};
    if(f.locale==='ja-JP')headers['X-Pronunciation-Language']='ja-JP';
    const response=await fetch(url+'/assess',{method:'POST',headers,body:f.wav,redirect:'error',signal:AbortSignal.timeout(25000)});
    const data=await response.json().catch(()=>null);
    safe(response.status===200,'Speech '+f.locale+' failed HTTP '+response.status+' diagnostic '+(typeof data?.error==='string'&&/^[a-z-]+$/.test(data.error)?data.error:'unavailable'));
    safe(f.match.test(normalized(data.transcript??'')),'Unexpected independent transcript '+f.locale);
    safe(f.locale==='ja-JP'?data.language==='ja-JP':data.language===undefined,'Locale mismatch');
    safe(Number.isFinite(data.assessment?.accuracy)&&Number.isFinite(data.assessment?.fluency),'Pronunciation scores unavailable '+f.locale);
    console.log('Verified '+f.locale+' recognition and pronunciation assessment');
    await new Promise(r=>setTimeout(r,1100));
  }
}
async function release(env=process.env){
  verifyInvocation(env);safe(env.VOICE_STAGING_SUBDOMAIN===fixed.subdomain,'Wrong staging account');
  const account=env.CLOUDFLARE_ACCOUNT_ID,token=env.CLOUDFLARE_API_TOKEN;
  await verifyCloudflare({account,token,subdomain:fixed.subdomain,productionVoiceRelease:true});
  const api=makeClient(account,token);
  const list=await api('/workers?per_page=100');
  safe(Array.isArray(list.result)&&Number(list.result_info?.total_pages??1)===1&&list.result.every(w=>[fixed.name,'memory-app-voice-ui-test'].includes(w.name)),'Unknown Worker inventory');
  const w=list.result.find(w=>w.name===fixed.name);
  safe(w&&/^[0-9a-f-]{32,36}$/i.test(w.id),'Worker identity mismatch');
  const checkLogging=async()=>{
    const [workerInfo,scriptSettings]=await Promise.all([api('/workers/'+w.id),api(script+'/script-settings')]);
    safe(workerInfo.result?.id===w.id&&workerInfo.result?.name===fixed.name,'Worker identity changed');
    verifyLoggingDisabled(workerInfo.result,scriptSettings.result);
  };
  await checkLogging();
  console.log('Verified logging disabled and no log consumers');
  const versions='/workers/'+w.id+'/versions';
  const originalId=await active(api);
  const getVersion=async id=>(await api(versions+'/'+id+'?include=modules')).result;
  const base=await getVersion(originalId);validateBase(base);
  console.log('Verified original deployment bindings, quota and compatibility');
  const code=fs.readFileSync(path.join(__dirname,'../index.mjs'));
  safe(digest(code)===fixed.sha256,'Unexpected candidate source');
  fixtureAudio(env.RUNNER_TEMP);
  await smoke(live,{old:true});
  const sub=(await api(script+'/subdomain')).result;
  safe(sub.enabled===true&&typeof sub.previews_enabled==='boolean','Unverified existing route settings');
  if(!sub.previews_enabled){
    const history=await api(versions+'?per_page=100');
    const all=history.result?.items??history.result;
    safe(Array.isArray(all)&&all.length>0&&all.length<=40&&Number(history.result_info?.total_pages??1)===1,'Cannot verify retained versions before preview enablement');
    for(const v of all){safe(validId(v.id),'Invalid retained version ID');safe(historicalSafe(await getVersion(v.id)),'Retained version not confirmed safe; no preview enabled');}
  }
  console.log('Verified live route and candidate preview safety before upload');
  const temp=crypto.randomBytes(32).toString('hex'); // In-memory only, candidate-only digest.
  const upload=async testDigest=>{
    const version=(await api(versions,'POST',versionBody(base,code,testDigest))).result;
    safe(validId(version.id),'No version created');
    const uploaded=await getVersion(version.id);verifyCandidate(base,uploaded,code);
    return version.id;
  };
  const candidate=await upload(digest(temp));
  safe(await active(api)===originalId,'Active deployment changed during preparation');
  let changed=false,finalId;
  try{
    if(!sub.previews_enabled){
      // Write recovery marker BEFORE toggling; CI cleanup also executes if the main step fails.
      fs.writeFileSync(path.join(env.RUNNER_TEMP,'voice-preview-restore'),originalId,{mode:0o600});
      changed=true;
      await api(script+'/subdomain','POST',{enabled:true,previews_enabled:true});
      const now=(await api(script+'/subdomain')).result;
      safe(now.enabled===true&&now.previews_enabled===true,'Version URL activation not verified');
    }
    const url='https://'+candidate.slice(0,8)+'-'+fixed.name+'.'+fixed.subdomain+'.workers.dev';
    await smoke(url,{ja:true});
    await speechSmoke(url,temp);
    safe(await active(api)===originalId,'Active deployment changed before final upload');
    finalId=await upload();
    const finalUrl='https://'+finalId.slice(0,8)+'-'+fixed.name+'.'+fixed.subdomain+'.workers.dev';
    await smoke(finalUrl,{ja:true});
    // Test bearer must be rejected by final version: production credential inherited from original ID.
    const rejected=await fetch(finalUrl+'/assess',{method:'POST',headers:{Origin:fixed.origin,Authorization:'Bearer '+temp},redirect:'error',signal:AbortSignal.timeout(15000)});
    safe(rejected.status===401,'Candidate-only token escaped into final version');
  }finally{
    if(changed){
      await api(script+'/subdomain','POST',{enabled:true,previews_enabled:false});
      const restored=(await api(script+'/subdomain')).result;
      safe(restored.enabled===true&&restored.previews_enabled===false,'Preview restore failed');
      fs.rmSync(path.join(env.RUNNER_TEMP,'voice-preview-restore'),{force:true});
    }
  }
  await checkLogging();
  safe(finalId&&await active(api)===originalId,'Deployment changed before cutover');
  // Only the exact verified source, original production bindings, no migrations.
  const deploy=async version=>api(script+'/deployments','POST',{strategy:'percentage',versions:[{version_id:version,percentage:100}]});
  try{
    await deploy(finalId);
    safe(await active(api)===finalId,'Final version not active');
    await smoke(live,{ja:true});
    console.log('Release verified. Previous version '+originalId+'; current version '+finalId);
  }catch(error){
    const actual=await active(api);
    if(actual===finalId){await deploy(originalId);safe(await active(api)===originalId,'Rollback not verified');await smoke(live,{old:true});console.log('Original version restored');}
    else if(actual!==originalId)throw Error('Concurrent deployment detected; manual recovery required');
    throw error;
  }
}
async function restore(env=process.env){
  const marker=path.join(env.RUNNER_TEMP,'voice-preview-restore');
  if(!fs.existsSync(marker))return;
  verifyInvocation(env);safe(env.VOICE_STAGING_SUBDOMAIN===fixed.subdomain,'Wrong cleanup environment');
  const api=makeClient(env.CLOUDFLARE_ACCOUNT_ID,env.CLOUDFLARE_API_TOKEN);
  const current=(await api(script+'/subdomain')).result;
  safe(current.enabled===true,'Live route changed; manual recovery required');
  if(current.previews_enabled)await api(script+'/subdomain','POST',{enabled:true,previews_enabled:false});
  safe((await api(script+'/subdomain')).result.previews_enabled===false,'Preview cleanup failed');
  fs.rmSync(marker,{force:true});
  console.log('Preview setting restored by cleanup');
}
if(require.main===module)(process.argv[2]==='restore'?restore():release()).catch(error=>{
  // Do not print stack, API responses, bindings, transcripts or credentials.
  console.error(error instanceof Error?error.message:'Unknown release error');process.exitCode=1;
});
module.exports={fixed,bindings,validateBase,versionBody,verifyCandidate,historicalSafe,fixtureAudio,normalized,verifyLoggingDisabled};
