'use strict';
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { mkdtemp, mkdir, copyFile, readFile, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { prepareDelta } = require('../../../scripts/prepare-delta-sync.cjs');
const { transport } = require('../../../sync-delta.js');
const { keys } = require('../../../sync-integrity.js');
const word = require('../../../word-quiz.js');

const target = 'memory-sync-storage-canary';
const branch = 'refs/heads/codex/cloudflare-word-canary';
const root = path.resolve(__dirname,'../../..');
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const hex = /^[a-f0-9]{32}$/i;
const card = {id:1,chapterId:1,en:'Synthetic word test.',ko:'합성 단어 시험.',stage:2};
const snapshot = {
  __memorySyncSnapshotV1:{version:1,keys},
  srs_cards_v2:JSON.stringify({cards:[card],nextId:2}),
  srs_chapters_v1:JSON.stringify({chapters:[{id:1,name:'Synthetic'}],nextId:2}),
  srs_settings_v1:'{}',srs_notes_v1:'{}',srs_trends_v1:'[]',srs_biz_sessions_v1:'[]',
  srs_error_history_v1:'{"version":1,"records":[]}'
};

const source={...card,id:'id:number:1'};
const sources=new Map([[source.id,source]]);

async function createRun(host) {
  const code = 'canary_'+randomBytes(24).toString('hex');
  const generation = randomUUID();
  const devices = [randomUUID(),randomUUID()];
  const target=await word.define(source,{en:[10,14],ko:[3,5]});
  const edited=await word.define(source,{en:[0,9],ko:[0,2]});
  const settings=word.append({},[['definition',target.id,target],['definition',edited.id,edited],
    ['manage',randomUUID(),{target:edited.id,at:1,field:'priority',value:'essential'}]]);
  const data={...snapshot,srs_settings_v1:JSON.stringify(settings)};
  const {config,manifests,blocks} = await prepareDelta(data,generation,devices);
  const prefix = 'delta:'+code+':'+generation+':';
  const seed = Object.fromEntries([
    ['compact:'+code,JSON.stringify(config)],
    ...manifests.map(m=>[prefix+'slot:'+m.slot,JSON.stringify(m)]),
    ...Array.from(blocks,([hash,bytes])=>[prefix+'block:'+hash,Buffer.from(bytes).toString('utf8')])
  ]);
  return {host,code,generation,devices,seed,expiresAt:Date.now()+15*60*1000,revision:randomUUID(),target,edited};
}

async function smoke(run, send=fetch, attempts=6) {
  const base = 'https://'+run.host+'/';
  const {code,devices,generation,revision} = run;
  const auth = {Authorization:'Bearer '+code};
  const device = index=>({...auth,'X-Memory-Device':devices[index],'X-Memory-Generation':generation});
  async function post(endpoint,body,headers={},status=200) {
    const response = await send(base+endpoint,{method:'POST',headers,body:JSON.stringify(body)});
    assert.equal(response.headers.get('X-Canary-Revision'),revision,'Request did not reach the candidate version');
    const diagnostic=response.headers.get('X-Canary-Proposal-Check');
    if(endpoint==='proposals/publish'){
      assert.equal(diagnostic,status===400?'invalid':'valid','Synthetic runtime proposal validation');
    }
    assert.equal(response.status,status,'Canary '+endpoint.split('/').slice(0,2).join('/')+' HTTP status ('+diagnostic+')');
    return response.json();
  }
  async function retry(check) {
    let last;
    for (let attempt=0;attempt<attempts;attempt++) {
      try { return await check(); }
      catch (error) { last=error; if(attempt+1<attempts) await new Promise(resolve=>setTimeout(resolve,15000)); }
    }
    throw last;
  }
  await retry(async()=>{
    const response=await send(base+'__word_canary_version');
    assert.equal(response.status,200);
    assert.equal((await response.json()).revision,revision);
  });
  const japanese=word.japanese;
  const example=japanese.define({
    ja:'駅に着きました。',ko:'역에 도착했어요.',jaRange:[2,7],koRange:[3,8],
    answers:['着いた'],explanation:'Synthetic fixture',createdAt:1
  });
  const proposal={kind:japanese.proposalKind,version:1,entries:[example]};
  const batch={revision:'0'.repeat(40),proposal};
  await post('proposals/publish',{...batch,proposal:{...proposal,entries:[{...example,jaRange:[-1,7]}]}},auth,400);
  const {id}=await post('proposals/publish',batch,auth,201);
  await retry(async()=>{
    const current=await post('proposals/list?word-ranges=1&word-grades=1&japanese-expressions=1',{},device(0));
    assert.ok(current.batches.includes(id));
  });
  const legacy=await post('proposals/list?word-ranges=1&word-grades=1',{},device(0));
  assert.ok(!legacy.batches.includes(id));
  await post('proposals/read/'+id+'?word-grades=1',{},device(0),404);
  assert.equal((await post('proposals/publish',batch,auth)).id,id);
  const loaded=(await post('proposals/read/'+id+'?word-grades=1&japanese-expressions=1',{},device(0))).proposal;
  assert.deepEqual(loaded,proposal);
  const reader = index=>transport(base,code,devices[index],keys,send);
  const compact = index=>post('compact',{action:'get',code,device:devices[index]});
  const first=reader(0), second=reader(1), current=await compact(0);
  const before=(await first.resolve(current)).result.slots[0];
  const other=(await second.resolve(await compact(1))).result.slots[1];
  const apply=slot=>japanese.apply(JSON.parse(slot.data.srs_settings_v1),loaded);
  const applied=apply(before);
  assert.equal(applied.added,1);
  assert.equal(applied.blocked,0);
  assert.deepEqual(apply(other),applied);
  const priorEnglish=word.records(JSON.parse(before.data.srs_settings_v1));
  assert.deepEqual(word.records(applied.settings),priorEnglish);
  // Synthetic reading transfer via the actual candidate Worker; no user data.
  const pair=await post('reading/pair',{},device(0));
  assert.match(pair.token,/^rv1\.[a-f0-9]{64}$/);
  const sendAuth={Authorization:'Bearer '+pair.token};
  const transfer={version:1,id:randomUUID(),items:[{id:randomUUID(),at:Date.now(),expression:'repair',source:'They repair the device.'}]};
  await post('reading/list',{},sendAuth,401);
  await post('reading/send',transfer,auth,401);
  await post('reading/read/'+transfer.id,{},sendAuth,401);
  await post('reading/ack/'+transfer.id,{},sendAuth,401);
  await retry(async()=>{const response=await send(base+'reading/send',{method:'POST',headers:sendAuth,body:JSON.stringify(transfer)});assert.equal(response.headers.get('X-Canary-Revision'),revision);assert.ok([200,201].includes(response.status),'Reading send HTTP '+response.status);});
  await post('reading/send',transfer,sendAuth);
  await post('reading/send',{...transfer,items:[{...transfer.items[0],source:'They repair another device.'}]},sendAuth,409);
  await retry(async()=>assert.ok((await post('reading/list',{},device(1))).batches.includes(transfer.id)));
  const received=await post('reading/read/'+transfer.id,{},device(1));
  assert.deepEqual(received,transfer);
  const imported=await word.readingVocabulary.importTransfer(applied.settings,received);
  assert.equal(imported.added,1);
  assert.equal((await word.readingVocabulary.importTransfer(imported.settings,received)).added,0);
  await first.write({slot:0,sequence:1,revisions:{...before.revisions,srs_settings_v1:[1,0]},
    data:{...before.data,srs_settings_v1:JSON.stringify(imported.settings)}},generation,current.slots[0].refs);
  await retry(async()=>{
    const observed=(await second.resolve(await compact(1))).result.slots[0];
    assert.equal(observed.data.srs_cards_v2,before.data.srs_cards_v2);
    assert.deepEqual(JSON.parse(observed.data.srs_settings_v1),imported.settings);
    assert.deepEqual(word.records(JSON.parse(observed.data.srs_settings_v1)),priorEnglish);
    const result=apply(observed);
    assert.equal(result.added,0);
    assert.equal(result.blocked,0);
    assert.equal(result.skipped,1);
  });
  // ACK only after the other synthetic device verifies durable records.
  await post('reading/ack/'+transfer.id,{},device(0));
  await retry(async()=>assert.ok(!(await post('reading/list',{},device(1))).batches.includes(transfer.id)));
  await post('reading/revoke',{},device(0));
  await retry(async()=>await post('reading/send',{...transfer,id:randomUUID()},sendAuth,403));
}

async function build(dir,run,namespace) {
  for (const file of ['sentence-library.js','word-quiz.js','workers/toeic-cloud-sync/proposal-inbox.mjs','workers/toeic-cloud-sync/canary/fixture.mjs']) {
    const dest=path.join(dir,file);
    await mkdir(path.dirname(dest),{recursive:true});
    await copyFile(path.join(root,file),dest);
  }
  const file='workers/toeic-cloud-sync/worker.mjs';
  const source=await readFile(path.join(root,file),'utf8');
  const origin='const ALLOWED_ORIGIN = "https://tsta32.github.io";';
  assert.ok(source.includes(origin));
  await writeFile(path.join(dir,file),source.replace(origin,'const ALLOWED_ORIGIN = "http://127.0.0.1:4173";'));
  await writeFile(path.join(dir,'entry.mjs'),
    "import {createCanary} from './workers/toeic-cloud-sync/canary/fixture.mjs';\nexport default createCanary("+JSON.stringify(run)+');\n',
    {mode:0o600});
  const config=path.join(dir,'wrangler.json');
  await writeFile(config,JSON.stringify({name:target,main:'entry.mjs',compatibility_date:'2025-03-01',
    kv_namespaces:[{binding:'TOEIC_SYNC_KV',id:namespace}]}));
  return config;
}

async function dryRun() {
  const dir=await mkdtemp(path.join(tmpdir(),'sync-word-canary-check-'));
  try {
    const config=await build(dir,await createRun(target+'.fixture.workers.dev'),'0'.repeat(32));
    execFileSync('npx',['--yes','wrangler@4.171.0','deploy','--dry-run','--config',config],
      {stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false'},timeout:120000});
  } finally { await rm(dir,{recursive:true,force:true}); }
}

async function deploy() {
  const env = process.env;
  assert.equal(env.GITHUB_REPOSITORY,'tsta32/memory-app');
  assert.equal(env.GITHUB_REF,branch);
  assert.equal(env.GITHUB_EVENT_NAME,'push');
  assert.match(env.CLOUDFLARE_ACCOUNT_ID??'',hex);
  assert.match(env.CANARY_KV_NAMESPACE_ID??'',hex);
  assert.match(env.CANARY_SUBDOMAIN??'',/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/);
  assert.ok(env.CLOUDFLARE_API_TOKEN,'Canary environment secret is missing');
  assert.match(env.GITHUB_SHA??'',/^[a-f0-9]{40}$/);

  const api='https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/workers/scripts/'+target;
  async function cf(resource,body) {
    const response=await fetch(api+resource,{
      method:body?'POST':'GET',
      headers:{Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},
      body:body&&JSON.stringify(body),
      redirect:'error',signal:AbortSignal.timeout(20000)
    });
    assert.ok(response.ok,'Cloudflare '+resource+' HTTP '+response.status);
    const data=await response.json();
    assert.ok(data.success,'Cloudflare '+resource+' rejected the operation');
    return data.result;
  }
  const current = async()=> {
    const {deployments}=await cf('/deployments');
    assert.ok(deployments?.length,'No existing Worker deployment');
    return deployments[0];
  };
  const settings=await cf('/settings');
  const storage=settings.bindings?.filter(b=>b.type==='kv_namespace');
  assert.equal(storage?.length,1,'Expected one existing KV binding');
  assert.equal(storage[0].name,'TOEIC_SYNC_KV');
  assert.equal(storage[0].namespace_id,env.CANARY_KV_NAMESPACE_ID,'Canary KV namespace differs');
  assert.ok(settings.bindings.every(b=>['kv_namespace','plain_text','secret_text'].includes(b.type)),
    'Worker has other resources or migrations');
  const previous=await current();
  assert.equal(previous.versions?.length,1,'Canary already has a split deployment');
  assert.equal(previous.versions[0].percentage,100);
  assert.match(previous.versions[0].version_id,uuid);

  const dir=await mkdtemp(path.join(tmpdir(),'sync-word-canary-'));
  const run=await createRun(target+'.'+env.CANARY_SUBDOMAIN+'.workers.dev');
  let version, attempted=false;
  try {
    const config=await build(dir,run,env.CANARY_KV_NAMESPACE_ID);
    let uploaded;
    try {
      uploaded=execFileSync('npx',['--yes','wrangler@4.171.0','versions','upload','--config',config,'--keep-vars'],
        {encoding:'utf8',env:{...env,CI:'true',WRANGLER_SEND_METRICS:'false'},stdio:['ignore','pipe','pipe'],timeout:120000});
    } catch { throw Error('Wrangler version upload failed; no deployment was requested'); }
    version=uploaded.match(/Worker Version ID:\s*([a-f0-9-]+)/i)?.[1]??'';
    assert.match(version,uuid,'Wrangler did not return a version ID');
    assert.equal((await current()).id,previous.id,'Canary deployment changed during preparation');
    console.log('Previous canary version:',previous.versions[0].version_id);
    console.log('Test canary version:',version);
    attempted=true;
    await cf('/deployments',{strategy:'percentage',versions:[{version_id:version,percentage:100}]});
    // Reuse the preceding hosted API smoke; this run targets the remaining real browser path.
    let ready=false;
    for(let i=0;i<6;i++){
      try{const r=await fetch('https://'+run.host+'/__word_canary_version',{signal:AbortSignal.timeout(10000)});ready=r.ok&&(await r.json()).revision===run.revision;}catch{}
      if(ready)break;await new Promise(resolve=>setTimeout(resolve,15000));
    }
    assert.ok(ready,'Canary candidate not visible');
    // Browser child gets synthetic-only enrollment and a minimal environment; no deployment credentials.
    const safeEnv=Object.fromEntries(['PATH','HOME','LANG','LC_ALL','TMPDIR','PLAYWRIGHT_BROWSERS_PATH','NODE_PATH','CI'].filter(k=>env[k]!==undefined).map(k=>[k,env[k]]));
    execFileSync(process.execPath,[path.join(__dirname,'browser-smoke.cjs')],{cwd:root,env:safeEnv,input:JSON.stringify({host:run.host,code:run.code,devices:run.devices,generation:run.generation,revision:run.revision}),stdio:['pipe','inherit','inherit'],timeout:360000});
    console.log('Hosted cross-app browser canary passed.');
  } finally {
    try {
      if (attempted) {
        const active=await current();
        if (active.versions?.length===1 && active.versions[0].version_id===version) {
          await cf('/deployments',{strategy:'percentage',versions:previous.versions.map(({version_id,percentage})=>({version_id,percentage}))});
          assert.equal((await current()).versions[0].version_id,previous.versions[0].version_id);
          console.log('Previous canary version restored.');
        } else assert.equal(active.id,previous.id,'Canary changed externally; check versions before recovery');
      }
    } finally { await rm(dir,{recursive:true,force:true}); }
  }
}

if (require.main===module) (process.argv[2] === "--dry-run" ? dryRun() : deploy()).catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={createRun,smoke};
