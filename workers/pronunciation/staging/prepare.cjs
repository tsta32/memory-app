'use strict';
const fs = require('node:fs');
const path = require('node:path');

const repository = 'tsta32/memory-app';
const stageRef = 'refs/heads/codex/voice-staging-deploy';
const worker = 'memory-app-pronunciation-test';
const app = 'memory-app-voice-ui-test';
const marker = 'memory-app-voice-staging-v1';
const legacyStaticSha = '3cd3c88244fd016ca6ee0e825464144c344350ce';
const root = path.resolve(__dirname, '../../..');

function targets(subdomain) {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain ?? '')) {
    throw Error('Expected the Cloudflare account workers.dev subdomain label');
  }
  return { voiceOrigin: `https://${worker}.${subdomain}.workers.dev`,
    appOrigin: `https://${app}.${subdomain}.workers.dev` };
}

function verifyInvocation(context) {
  if (context.GITHUB_REPOSITORY !== repository || context.GITHUB_REF !== stageRef ||
      context.GITHUB_EVENT_NAME !== 'push' || !/^[0-9a-f]{40}$/.test(context.GITHUB_SHA ?? '')) {
    throw Error('Only an exact commit on the designated staging push ref can deploy');
  }
}

async function verifyCloudflare({account,token,subdomain,fetcher=fetch,productionVoiceRelease=false}) {
  if (productionVoiceRelease && subdomain!=='memory-app-voice-test') throw Error('Wrong production voice account');
  targets(subdomain);
  if (subdomain==='tsta32') throw Error('The production workers.dev subdomain cannot be used for staging');
  if (!/^[0-9a-f]{32}$/.test(account ?? '') || !token) throw Error('Dedicated staging Cloudflare credentials are required');
  const api = `https://api.cloudflare.com/client/v4/accounts/${account}/workers`;
  const get = route => fetcher(api + route, {headers:{Authorization:'Bearer '+token},redirect:'error',
    signal:AbortSignal.timeout(12000)});
  const accountResponse=await get('/subdomain');
  if (!accountResponse.ok || (await accountResponse.json()).result?.subdomain !== subdomain) {
    throw Error('Cloudflare account/subdomain could not be verified');
  }
  const inventoryResponse=await get('/scripts');
  if (!inventoryResponse.ok) throw Error('The dedicated staging account inventory could not be read');
  const inventory=await inventoryResponse.json();
  const scripts=inventory.result;
  if (!Array.isArray(scripts) || (inventory.result_info?.total_count ?? 0)>scripts.length ||
      (inventory.result_info?.total_pages ?? 1)>1 ||
      scripts.some(script=>![worker,app].includes(script.id))) {
    throw Error('Use a dedicated account that contains only the staging Workers');
  }
  for (const name of [worker,app]) {
    const response=await get('/scripts/'+name+'/settings');
    const result=await response.json();
    if (response.status===404 && result.errors?.some(error=>error.code===10007) && !(productionVoiceRelease && name===worker)) continue;
    const bindings = result.result?.bindings;
    const expectedMarker=productionVoiceRelease && name===worker?'memory-app-voice-production-v1':marker;
    if (response.ok && bindings?.some(binding=>
      binding.type==='plain_text' && binding.name==='VOICE_STAGING_OWNER' && binding.text===expectedMarker) &&
      (!(productionVoiceRelease && name===worker) || bindings.some(binding=>
        binding.type==='plain_text' && binding.name==='PWA_ORIGIN' && binding.text==='https://tsta32.github.io'))) continue;
    // The previously deployed asset-only UI cannot hold runtime variables.
    // Recognize only that exact deployment on the already verified test account.
    if (response.ok && name===app && subdomain==='memory-app-voice-test' &&
        !bindings?.some(binding=>binding.name==='VOICE_STAGING_OWNER')) {
      const {appOrigin,voiceOrigin}=targets(subdomain);
      const hosted=await fetcher(appOrigin+'/voice-staging-build.json',
        {redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
      if(hosted.ok){
        const build=await hosted.json();
        if(build.sha===legacyStaticSha && build.app===app && build.worker===worker &&
            build.appOrigin===appOrigin && build.voiceOrigin===voiceOrigin) continue;
      }
    }
    throw Error('Destination ownership/origin not verified: '+name+' (settings HTTP '+response.status+')');
  }
}

function replace(file, old, next) {
  const contents=fs.readFileSync(file,'utf8');
  if (contents.split(old).length!==2) throw Error('Staging source changed: '+path.basename(file));
  fs.writeFileSync(file,contents.replace(old,next));
}

function prepare(output, subdomain, sha) {
  const {voiceOrigin,appOrigin}=targets(subdomain);
  if (!/^[0-9a-f]{40}$/.test(sha ?? '')) throw Error('An exact source SHA is required');
  fs.mkdirSync(output);
  const assets=path.join(output,'assets');
  fs.mkdirSync(assets);
  for (const name of ['index.html','app.js','business-contexts.js','business-priorities.js',
    'card-overrides.js','error-library.js','sentence-library.js','service-worker.js','storage-capacity.js',
    'word-quiz.js','word-quiz-ui.js','sentence-proposal.js','sync-bootstrap.js','sync-delta.js','sync-integrity.js','sync-merge.js','sync-retry.js','voice-answer.js',
    'manifest.json','general_business_english_literal_ko.json','chatgpt-refresh-config.js','icons','how-to-use']) {
    fs.cpSync(path.join(root,name),path.join(assets,name),{recursive:true});
  }
  fs.copyFileSync(path.join(root,'workers/pronunciation/index.mjs'),path.join(output,'voice.mjs'));
  replace(path.join(assets,'voice-answer.js'),"const endpoint = '';","const endpoint = '"+voiceOrigin+"';");
  replace(path.join(assets,'sync-bootstrap.js'),"var syncCode=localStorage.getItem(CODE_KEY)||'';","var syncCode='';");
  replace(path.join(assets,'sync-bootstrap.js'),
    "function start(){if(!syncCode){if(studyProtected()){loadApp();return;}showCodeEntry();return;}connectAndLoad();}",
    'function start(){loadApp();}');
  replace(path.join(assets,'index.html'),'data-word-quiz="enabled"','data-word-quiz="off"');
  replace(path.join(assets,'index.html'),'<body>',
    '<body><p role="status" style="text-align:center">음성 시험 전용 · 합성 카드만 사용하세요.</p>');
  replace(path.join(assets,'index.html'),'<script src="sync-bootstrap.js?v=99"></script>',
    '<script src="staging-fixture.js"></script>\n<script src="sync-bootstrap.js?v=99"></script>');
  const manifest=path.join(assets,'manifest.json');
  fs.writeFileSync(manifest,JSON.stringify({...JSON.parse(fs.readFileSync(manifest,'utf8')),
    name:'Memory Voice Test',short_name:'Voice Test'}));
  fs.copyFileSync(path.join(__dirname,'fixture.js'),path.join(assets,'staging-fixture.js'));
  replace(path.join(assets,'service-worker.js'),"  './voice-answer.js?v=6',",
    "  './voice-answer.js?v=6',\n  './staging-fixture.js',");
  for (const name of ['voice-token.html','voice-token.js']) {
    fs.copyFileSync(path.join(__dirname,name),path.join(assets,name));
  }
  fs.writeFileSync(path.join(assets,'voice-staging-build.json'),JSON.stringify({sha,worker,app,voiceOrigin,appOrigin}));
  fs.writeFileSync(path.join(assets,'_headers'),
    `/*\n  Content-Security-Policy: connect-src 'self' ${voiceOrigin}; form-action 'none'; frame-ancestors 'none'\n  X-Robots-Tag: noindex, nofollow\n/voice-token*\n  ! Content-Security-Policy\n  Content-Security-Policy: default-src 'none'; script-src 'self'; connect-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'\n  Cache-Control: no-store\n`);

  const config = name => ({name,compatibility_date:'2025-05-01',workers_dev:true,
    preview_urls:false,observability:{enabled:false},vars:{VOICE_STAGING_OWNER:marker}});
  const voice = {...config(worker),main:'voice.mjs',
    vars:{...config(worker).vars,PWA_ORIGIN:appOrigin},
    durable_objects:{bindings:[{name:'VOICE_QUOTA',class_name:'VoiceQuota'}]},
    migrations:[{tag:'v1',new_sqlite_classes:['VoiceQuota']}]};
  fs.writeFileSync(path.join(output,'ui.mjs'),'export default {fetch(request, env) { return env.ASSETS.fetch(request); }};\n');
  const pwa = {...config(app),main:'ui.mjs',assets:{directory:'./assets',binding:'ASSETS',html_handling:'none'}};
  for (const [name,value] of [['voice',voice],['pwa',pwa]]) {
    fs.writeFileSync(path.join(output,name+'.json'),JSON.stringify(value,null,2));
  }
  return {voiceOrigin,appOrigin};
}

if (require.main===module) {
  const [mode,output,subdomain,sha]=process.argv.slice(2);
  (async()=>{
    if (mode==='build') console.log(JSON.stringify(prepare(output,subdomain,sha)));
    else if (mode==='guard') {
      verifyInvocation(process.env);
      await verifyCloudflare({account:process.env.CLOUDFLARE_ACCOUNT_ID,
        token:process.env.CLOUDFLARE_API_TOKEN,subdomain:process.env.VOICE_STAGING_SUBDOMAIN});
      console.log('Verified account, staging branch and Worker names');
    } else throw Error('Expected build or guard');
  })().catch(error=>{console.error(error.message);process.exitCode=1;});
}

module.exports={prepare,targets,verifyInvocation,verifyCloudflare};
