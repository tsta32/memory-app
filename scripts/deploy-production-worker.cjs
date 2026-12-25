'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createHash} = require('node:crypto');
const {setTimeout: delay} = require('node:timers/promises');

const repository = 'tsta32/memory-app';
const worker = 'toeic-cloud-sync';
const endpoint = 'https://toeic-cloud-sync.tsta32.workers.dev/';
const hex = /^[a-f0-9]{32}$/;
const sha = /^[a-f0-9]{40}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function requireRelease(env) {
  assert.equal(env.GITHUB_REPOSITORY,repository,'Wrong repository');
  assert.equal(env.GITHUB_REF,'refs/heads/main','Main branch required');
  assert.equal(env.GITHUB_EVENT_NAME,'workflow_dispatch','Manual dispatch required');
  assert.ok(sha.test(env.RELEASE_SHA||'') && env.RELEASE_SHA===env.GITHUB_SHA,'Exact checked-out commit required');
}

async function request(url, options={}) {
  const response=await fetch(url,{redirect:'error',...options,signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error('Request rejected ('+response.status+') at '+new URL(url).pathname);
  return response;
}

async function preflight() {
  const release=process.env.RELEASE_SHA;
  requireRelease(process.env);
  const gh=async path=>(await request('https://api.github.com/repos/'+repository+'/'+path,{
    headers:{Authorization:'Bearer '+process.env.GH_TOKEN,Accept:'application/vnd.github+json'}
  })).json();
  const [branch,runs,environment,policies]=await Promise.all([
    gh('branches/main'),
    gh('actions/workflows/tests.yml/runs?branch=main&event=push&per_page=20&head_sha='+release),
    gh('environments/production-sync-worker'),
    gh('environments/production-sync-worker/deployment-branch-policies')
  ]);
  assert.equal(branch.commit.sha,release,'Production release must still be main HEAD');
  assert.ok(runs.workflow_runs.some(run=>run.head_sha===release&&run.head_branch==='main'&&
    run.event==='push'&&run.status==='completed'&&run.conclusion==='success'),'Main Tests must pass for this commit');
  assert.equal(environment.can_admins_bypass,false,'Production approval must prohibit administrator bypass');
  assert.ok(environment.protection_rules.some(rule=>rule.type==='required_reviewers'&&rule.reviewers?.length),
    'Production reviewer is required');
  assert.equal(environment.deployment_branch_policy.custom_branch_policies,true);
  assert.equal(policies.total_count,1);
  assert.equal(policies.branch_policies[0].name,'main');
  assert.equal(policies.branch_policies[0].type,'branch');
  if(process.env.RESTORE_VERSION){
    assert.ok(uuid.test(process.env.RESTORE_VERSION),'Invalid restore version');
  }else{
    const base=process.env.CHANGE_BASE_SHA;
    assert.ok(sha.test(base||'')&&base!==release,'Reviewed Worker baseline SHA required');
    const compare=await gh('compare/'+base+'...'+release);
    const workerFiles=['sentence-library.js','word-quiz.js','workers/toeic-cloud-sync/proposal-inbox.mjs','workers/toeic-cloud-sync/worker.mjs'];
    assert.ok(compare.status==='ahead'&&compare.files?.some(file=>workerFiles.includes(file.filename)),
      'No Worker source change against the reviewed baseline');
  }
  console.log('Exact main release, required CI and production approval rules verified.');
}

function replaceOnce(source,old,replacement='') {
  assert.equal(source.split(old).length,2,'Unexpected Worker module imports');
  return source.replace(old,replacement);
}
function bundle(read=path=>readFileSync(path,'utf8')) {
  const directory='workers/toeic-cloud-sync/';
  const common=(name,file)=>'const '+name+'=(()=>{const module={exports:{}};\n'+read(file)+'\nreturn module.exports;})();\n';
  let inbox=read(directory+'proposal-inbox.mjs');
  inbox=replaceOnce(inbox,"import library from '../../sentence-library.js';");
  inbox=replaceOnce(inbox,"import wordQuiz from '../../word-quiz.js';");
  inbox=replaceOnce(inbox,'export async function proposalInbox','async function proposalInbox');
  const entry=replaceOnce(read(directory+'worker.mjs'),"import { proposalInbox } from './proposal-inbox.mjs';");
  return common('library','sentence-library.js')+common('wordQuiz','word-quiz.js')+
    'const proposalInbox=(()=>{\n'+inbox+'\nreturn proposalInbox;})();\n'+entry;
}

function singleVersion(deployment) {
  const versions=deployment?.versions;
  assert.ok(versions?.length===1&&versions[0].percentage===100&&uuid.test(versions[0].version_id),
    'Expected a single active Worker version');
  return versions[0].version_id;
}
function bindingConfig(bindings,expectedNamespace) {
  assert.ok(Array.isArray(bindings)&&bindings.every(b=>['plain_text','secret_text','kv_namespace'].includes(b.type)),
    'Unsupported Worker bindings');
  const kv=bindings.filter(b=>b.type==='kv_namespace');
  assert.ok(kv.length===1&&kv[0].name==='TOEIC_SYNC_KV'&&kv[0].namespace_id===expectedNamespace,
    'Existing production KV binding does not match');
  assert.ok(bindings.some(b=>b.name==='SENTENCE_PROPOSALS_ENABLED'&&b.type==='plain_text'&&b.text==='true'),
    'Existing proposal mailbox is not enabled');
  const names=bindings.map(b=>b.name);
  assert.ok(names.every(name=>typeof name==='string'&&name)&&new Set(names).size===names.length,'Invalid binding names');
  return names.sort().map(name=>({type:'inherit',name}));
}
function runtimeConfig(version) {
  const runtime=version?.resources?.script_runtime;
  assert.match(runtime?.compatibility_date||'',/^\d{4}-\d{2}-\d{2}$/,'Existing compatibility date required');
  assert.ok(!runtime.migration_tag&&!runtime.limits&&
    Object.values(runtime.exports||{}).every(value=>value.type==='worker'&&!value.cache),
    'Unsupported version-specific runtime configuration');
  return {
    compatibility_date:runtime.compatibility_date,
    compatibility_flags:runtime.compatibility_flags||[],
    ...(runtime.usage_model?{usage_model:runtime.usage_model}:{})
  };
}
function sorts(value) {
  if(Array.isArray(value))return value.map(sorts);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorts(value[k])]));
  return value;
}
function settingsConfiguration(settings) {
  assert.ok(Array.isArray(settings.bindings),'Cloudflare settings bindings are unavailable');
  const normalized={...settings,bindings:[...settings.bindings].sort((a,b)=>a.name.localeCompare(b.name))};
  // /settings may describe the latest uploaded version, including its
  // descriptive metadata before promotion. Compare all actual settings and
  // unknown annotations; only ignore documented non-runtime version labels.
  const descriptive=new Set(['workers/message','workers/tag','workers/triggered_by','workers/commit_sha']);
  if(normalized.annotations&&typeof normalized.annotations==='object'&&!Array.isArray(normalized.annotations)){
    const remaining=Object.fromEntries(Object.entries(normalized.annotations)
      .filter(([key,value])=>!descriptive.has(key)||typeof value!=='string'));
    if(Object.keys(remaining).length)normalized.annotations=remaining;
    else delete normalized.annotations;
  }
  return sorts(normalized);
}
function verifySettings(expected, current) {
  const actual=settingsConfiguration(current);
  const fields=new Set([...Object.keys(expected),...Object.keys(actual)]);
  const changed=[...fields].filter(field=>JSON.stringify(expected[field])!==JSON.stringify(actual[field]));
  if(changed.length)throw Error('Worker settings changed in fields: '+changed.filter(field=>/^[a-z_]+$/.test(field)).join(', '));
}

function versionConfiguration(version) {
  const bindings=version.resources?.bindings;
  assert.ok(Array.isArray(bindings),'Cloudflare version bindings are unavailable');
  return sorts({runtime:runtimeConfig(version),bindings:[...bindings].sort((a,b)=>a.name.localeCompare(b.name))});
}

async function deploy() {
  const env=process.env;
  const release=env.RELEASE_SHA;
  requireRelease(env);
  assert.ok(hex.test(env.CLOUDFLARE_ACCOUNT_ID||'')&&hex.test(env.PRODUCTION_KV_NAMESPACE_ID||''),
    'Production environment variables are missing');
  assert.ok(env.CLOUDFLARE_API_TOKEN,'Production environment token is missing');
  const restore=env.RESTORE_VERSION;
  if(restore)assert.ok(uuid.test(restore),'Invalid restore version');
  const api='https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/workers/scripts/'+worker;
  async function cf(resource, method='GET',body) {
    const headers={Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN};
    if(body&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body);}
    const data=await (await request(api+resource,{method,headers,body})).json();
    if(!data.success)throw Error('Cloudflare refused '+method+' '+resource);
    return data.result;
  }
  const deployments=async()=> (await cf('/deployments')).deployments;
  const current=async()=> (await deployments())[0];
  const getVersion=id=>cf('/versions/'+id);
  const live=await current(), previous=singleVersion(live);
  assert.ok(live.id,'Missing active deployment identifier');
  const [settings,active]=await Promise.all([cf('/settings'),getVersion(previous)]);
  assert.equal(active.id,previous,'Unexpected Worker version');
  const bindings=bindingConfig(settings.bindings,env.PRODUCTION_KV_NAMESPACE_ID);
  const before=JSON.stringify(versionConfiguration(active));
  const settingsBefore=settingsConfiguration(settings);
  const code=bundle();
  const digest=createHash('sha256').update(code).digest('hex');
  const annotation='memory-app worker sha256 '+digest;
  const message=version=>version.annotations?.['workers/message']??version.metadata?.annotations?.['workers/message'];
  const versions=async()=>{
    const result=await cf('/versions?per_page=2');
    return Array.isArray(result)?result:result.items;
  };
  const stillCurrent=async()=>{
    const latest=await current();
    assert.ok(latest.id===live.id&&singleVersion(latest)===previous,'Active deployment changed externally');
    verifySettings(settingsBefore,await cf('/settings'));
  };
  let id;
  if(restore){
    const history=await deployments();
    assert.equal(restore,singleVersion(history[1]),'Restore must target the immediately previous deployment');
    id=restore;
  }else if(message(active)===annotation){
    console.log('The approved Worker source is already active at '+previous);
    return;
  }else{
    const [latest,prior]=await versions();
    if(latest?.id!==previous){
      assert.ok(uuid.test(latest?.id||''),'Missing latest uploaded version');
      const candidate=await getVersion(latest.id);
      assert.ok(message(candidate)===annotation&&prior?.id===previous,'An unrelated inactive Worker version exists');
      id=candidate.id;
    }else{
      const metadata={main_module:'worker.mjs',bindings,...runtimeConfig(active),
        annotations:{'workers/message':annotation,'workers/commit_sha':release}};
      const body=new FormData();
      body.set('metadata',new Blob([JSON.stringify(metadata)],{type:'application/json'}));
      body.set('worker.mjs',new Blob([code],{type:'application/javascript+module'}),'worker.mjs');
      await stillCurrent();
      id=(await cf('/versions?bindings_inherit=strict','POST',body)).id;
      const [uploaded,inheritanceSource]=await versions();
      assert.ok(uploaded?.id===id&&inheritanceSource?.id===previous,
        'Uploaded version does not immediately follow the active version');
    }
  }
  assert.ok(uuid.test(id||'')&&id!==previous,'Invalid candidate version');
  const candidate=await getVersion(id);
  assert.ok(candidate.id===id&&JSON.stringify(versionConfiguration(candidate))===before,
    'Candidate does not preserve active bindings and compatibility settings');
  await stillCurrent();
  const promote=version=>cf('/deployments','POST',{strategy:'percentage',versions:[{version_id:version,percentage:100}]});
  console.log('Production Worker version transition '+previous+' to '+id);
  try{
    await promote(id);
    let last;
    for(let i=0;i<6;i++){
      try{
        assert.equal(singleVersion(await current()),id,'Production version has not propagated');
        const result=await (await request(endpoint)).json();
        assert.equal(result.ok,true,'Production public health failed');
        const probe=await fetch(endpoint+'proposals/list?word-grades=1',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000)});
        assert.equal(probe.status,401,'Production mailbox availability check failed');
        verifySettings(settingsBefore,await cf('/settings'));
        console.log('Production version, settings, public health and mailbox verified.');
        return;
      }catch(error){last=error;if(i<5)await delay(8000);}
    }
    throw last;
  }catch(error){
    const observed=await current();
    if(singleVersion(observed)===id){
      await promote(previous);
      assert.equal(singleVersion(await current()),previous,'Automatic rollback failed');
      console.error('Previous production version restored: '+previous);
    }else assert.equal(observed.id,live.id,'Deployment changed externally; inspect before recovery');
    throw error;
  }
}

if(require.main===module){
  const steps={preflight,deploy};
  const step=steps[process.argv[2]];
  if(!step)throw Error('Expected preflight or deploy');
  step().catch(error=>{console.error(error.message);process.exitCode=1;});
}
module.exports={deploy,requireRelease,bundle,singleVersion,bindingConfig,runtimeConfig,versionConfiguration,settingsConfiguration,verifySettings};
