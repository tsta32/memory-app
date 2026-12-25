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
// Cloudflare's documented 0%-traffic version override: no Version URLs required.
// https://developers.cloudflare.com/workers/versions-and-deployments/version-overrides/
function deploymentRows(original,candidate){
  safe(validId(original)&&(!candidate||validId(candidate)&&candidate!==original),'Invalid deployment version IDs');
  return [{version_id:original,percentage:100},...(candidate?[{version_id:candidate,percentage:0}]:[])];
}
function sameDeployment(a,b){
  return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&
    a.every(x=>b.some(y=>x.version_id===y.version_id&&x.percentage===y.percentage));
}
async function activeRows(api){
  const r=(await api(script+'/deployments')).result;
  const rows=r?.deployments??r?.items;
  safe(Array.isArray(rows)&&rows.length>0,'No deployment history');
  const dep=[...rows].sort((a,b)=>String(b.created_on).localeCompare(String(a.created_on)))[0];
  const v=dep?.versions;
  safe(Array.isArray(v)&&v.length>=1&&v.length<=2&&v.every(x=>validId(x.version_id)&&[0,100].includes(x.percentage))&&
    v.filter(x=>x.percentage===100).length===1&&new Set(v.map(x=>x.version_id)).size===v.length,'Unverified deployment percentages');
  return v;
}
async function transition(api,expected,next){
  safe(sameDeployment(await activeRows(api),expected),'Concurrent deployment detected; no changes made');
  await api(script+'/deployments','POST',{strategy:'percentage',versions:next});
  safe(sameDeployment(await activeRows(api),next),'Deployment transition not verified');
}
function versionHeaders(version){
  if(!version)return {};
  safe(validId(version),'Invalid override version');
  return {'Cloudflare-Workers-Version-Overrides':fixed.name+'="'+version+'"'};
}
async function waitForRoute(url,{version,ja},fetcher=fetch){
  // Network propagation can briefly ignore an override. Retry only unauthenticated OPTIONS.
  for(let attempt=0;attempt<8;attempt++){
    const pre=await fetcher(url+'/assess',{method:'OPTIONS',headers:{Origin:fixed.origin,...versionHeaders(version)},redirect:'error',signal:AbortSignal.timeout(10000)});
    const h=pre.headers.get('access-control-allow-headers')?.toLowerCase()??'';
    if(pre.status===204&&pre.headers.get('access-control-allow-origin')===fixed.origin&&h.includes('x-pronunciation-language')===ja)return;
    if(attempt<7)await new Promise(resolve=>setTimeout(resolve,1500));
  }
  throw Error('Version route did not propagate; no speech retry');
}
async function smoke(url,{ja,old=false,version}={}){
  const options={redirect:'error',signal:AbortSignal.timeout(15000)};
  const req=(method,origin)=>fetch(url+'/assess',{...options,method,headers:{Origin:origin,...versionHeaders(version)}});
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
async function speechSmoke(url,token,version){
  for(const f of fixtures){
    const headers={Origin:fixed.origin,Authorization:'Bearer '+token,'Content-Type':'audio/wav','X-Pronunciation-Reference':encodeURIComponent(f.reference),...versionHeaders(version)};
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
  const initial=await activeRows(api);
  safe(initial.length===1&&initial[0].percentage===100,'Expected one original 100% version');
  const originalId=initial[0].version_id;
  const getVersion=async id=>(await api(versions+'/'+id+'?include=modules')).result;
  const base=await getVersion(originalId);validateBase(base);
  console.log('Verified original deployment bindings, quota and compatibility');
  const code=fs.readFileSync(path.join(__dirname,'../index.mjs'));
  safe(digest(code)===fixed.sha256,'Unexpected candidate source');
  fixtureAudio(env.RUNNER_TEMP);
  await smoke(live,{old:true});
  const verifyRouteSettings=async()=>{
    const sub=(await api(script+'/subdomain')).result;
    safe(sub.enabled===true&&sub.previews_enabled===false,'Expected live route on and Version URLs off; no settings changed');
  };
  await verifyRouteSettings();
  console.log('Verified live route; Version URLs remain disabled');
  const temp=crypto.randomBytes(32).toString('hex'); // In-memory only, candidate-only digest.
  const upload=async testDigest=>{
    const version=(await api(versions,'POST',versionBody(base,code,testDigest))).result;
    safe(validId(version.id),'No version created');
    const uploaded=await getVersion(version.id);verifyCandidate(base,uploaded,code);
    return version.id;
  };
  const candidate=await upload(digest(temp));
  const state={original:originalId,candidate};
  const marker=path.join(env.RUNNER_TEMP,'voice-deployment-restore');
  const writeMarker=()=>fs.writeFileSync(marker,JSON.stringify(state),{mode:0o600});
  // Always save recovery metadata before any production deployment mutation.
  writeMarker();
  try{
    await transition(api,initial,deploymentRows(originalId,candidate));
    await waitForRoute(live,{version:candidate,ja:true});
    await smoke(live,{old:true}); // Default traffic still selects original.
    await smoke(live,{ja:true,version:candidate});
    await speechSmoke(live,temp,candidate); // Candidate secret proves an actual version override.
    safe(sameDeployment(await activeRows(api),deploymentRows(originalId,candidate)),'Deployment changed before final upload');
    state.final=await upload();
    writeMarker();
    await transition(api,deploymentRows(originalId,candidate),deploymentRows(originalId,state.final));
    await waitForRoute(live,{version:state.final,ja:true});
    await smoke(live,{old:true});
    await smoke(live,{ja:true,version:state.final});
    const rejected=await fetch(live+'/assess',{method:'POST',headers:{Origin:fixed.origin,Authorization:'Bearer '+temp,...versionHeaders(state.final)},redirect:'error',signal:AbortSignal.timeout(15000)});
    safe(rejected.status===401,'Candidate-only token escaped into final version');
    await checkLogging();await verifyRouteSettings();
    await transition(api,deploymentRows(originalId,state.final),deploymentRows(state.final));
    await waitForRoute(live,{ja:true});
    await smoke(live,{ja:true});
    await verifyRouteSettings();
    fs.rmSync(marker,{force:true});
    console.log('Release verified. Previous version '+originalId+'; current version '+state.final);
  }catch(error){
    // Restore only exact deployments owned by this run, never an unrelated change.
    await rollbackOwned(api,state);
    await waitForRoute(live,{ja:false});await smoke(live,{old:true});
    fs.rmSync(marker,{force:true});
    console.log('Original version restored; release did not complete');
    throw error;
  }
}
async function rollbackOwned(api,state){
  safe(validId(state.original)&&validId(state.candidate)&&state.original!==state.candidate&&
    (!state.final||validId(state.final)&&state.final!==state.original&&state.final!==state.candidate),'Invalid recovery state');
  const original=deploymentRows(state.original);
  const current=await activeRows(api);
  if(sameDeployment(current,original))return;
  const owned=[deploymentRows(state.original,state.candidate),...(state.final?[deploymentRows(state.original,state.final),deploymentRows(state.final)]:[])];
  safe(owned.some(v=>sameDeployment(current,v)),'Concurrent deployment detected; manual recovery required');
  await transition(api,current,original); // Never force a deployment.
}
async function restore(env=process.env){
  const marker=path.join(env.RUNNER_TEMP,'voice-deployment-restore');
  if(!fs.existsSync(marker))return;
  verifyInvocation(env);safe(env.VOICE_STAGING_SUBDOMAIN===fixed.subdomain,'Wrong cleanup environment');
  const api=makeClient(env.CLOUDFLARE_ACCOUNT_ID,env.CLOUDFLARE_API_TOKEN);
  const state=JSON.parse(fs.readFileSync(marker,'utf8'));
  await rollbackOwned(api,state);
  await waitForRoute(live,{ja:false});await smoke(live,{old:true});
  fs.rmSync(marker,{force:true});
  console.log('Original deployment restored by cleanup');
}
if(require.main===module)(process.argv[2]==='restore'?restore():release()).catch(error=>{
  // Do not print stack, API responses, bindings, transcripts or credentials.
  console.error(error instanceof Error?error.message:'Unknown release error');process.exitCode=1;
});
module.exports={fixed,bindings,validateBase,versionBody,verifyCandidate,historicalSafe,fixtureAudio,normalized,verifyLoggingDisabled,deploymentRows,sameDeployment,transition,rollbackOwned,versionHeaders,waitForRoute};
