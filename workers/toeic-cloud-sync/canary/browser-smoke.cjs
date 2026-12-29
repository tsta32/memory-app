'use strict';
// Actual candidate PWA pages against the isolated, hostname-bound Worker. No personal data.
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const memory=path.resolve('memory-candidate'),loop=path.resolve('loop-candidate/docs');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.pcm':'application/octet-stream','.woff2':'font/woff2'};
const expected='https://toeic-cloud-sync.tsta32.workers.dev';
function replaceExact(text,from,to){assert.equal(text.split(from).length,2,'Unexpected test-only replacement');return text.replace(from,to);}
async function main(){
  let input='';for await(const chunk of process.stdin)input+=chunk;
  const {host,code,devices,generation,revision}=JSON.parse(input);
  assert.match(host,/^memory-sync-storage-canary\.[a-z0-9-]+\.workers\.dev$/);
  const canary='https://'+host,local='http://127.0.0.1:4173';
  const server=http.createServer(async(req,res)=>{
    try{
      const u=new URL(req.url,local),isLoop=u.pathname.startsWith('/loop/');
      const dir=isLoop?loop:memory;
      const rel=decodeURIComponent(isLoop?u.pathname.slice(6):u.pathname.slice(1))||'index.html';
      const file=path.resolve(dir,rel);if(!file.startsWith(dir+path.sep))throw Error('path');
      let data=await fs.readFile(file);
      if(!isLoop&&rel==='index.html')data=replaceExact(data.toString(),'data-reading-vocab="disabled"','data-reading-vocab="enabled"');
      if(!isLoop&&rel==='sync-bootstrap.js'){
        data=replaceExact(data.toString(),expected+'/',canary+'/');
        data=replaceExact(data,'if(localIntegrity.conflictCount||remoteIntegrity.conflictCount||localIntegrity.canonical!==remoteIntegrity.canonical)throw Error',`if(localIntegrity.conflictCount||remoteIntegrity.conflictCount||localIntegrity.canonical!==remoteIntegrity.canonical){const l=JSON.parse(localIntegrity.canonical),r=JSON.parse(remoteIntegrity.canonical);console.log('Reading baseline mismatch fields: '+DATA_KEYS.filter((k,i)=>JSON.stringify(l[i])!==JSON.stringify(r[i])).join(',')+' counts '+localIntegrity.conflictCount+'/'+remoteIntegrity.conflictCount);}if(localIntegrity.conflictCount||remoteIntegrity.conflictCount||localIntegrity.canonical!==remoteIntegrity.canonical)throw Error`);
      }
      if(isLoop&&rel==='index.html')data=replaceExact(data.toString(),expected+' ',canary+' '); // test-only CSP host
      if(isLoop&&rel==='app.js')data=replaceExact(data.toString(),expected+'/reading/send',canary+'/reading/send');
      res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);
    }catch{res.writeHead(404);res.end();}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4173,'127.0.0.1',resolve);});
  let browser,stage='launch';
  try{
    browser=await chromium.launch({args:['--no-sandbox']});
    const contexts=[];
    async function context(slot){
      const ctx=await browser.newContext({viewport:{width:393,height:850},serviceWorkers:'block'});contexts.push(ctx);
      // Allow only localhost and the isolated worker; do not contact paid or production APIs.
      await ctx.route('**/*',async route=>{const u=new URL(route.request().url());return u.origin===local||u.origin===canary?route.continue():route.abort();});
      if(slot!==undefined)await ctx.addInitScript(({code,device,generation,slot})=>{
        if(!localStorage.getItem('memory_sync_code_v1')){
          localStorage.setItem('memory_sync_code_v1',code);localStorage.setItem('memory_edit_device_v1',device);
          localStorage.setItem('memory_compact_sync_v2',JSON.stringify({generation,slot,sequence:0,seen:[0,0],revisions:{}}));
        }
      },{code,device:devices[slot],generation,slot});
      const page=await ctx.newPage();page.setDefaultTimeout(12000);page.on('dialog',d=>d.accept());
      page.on('response',async r=>{const u=new URL(r.url());if(u.origin===canary&&u.pathname.startsWith('/reading/')){
        const endpoint=u.pathname.split('/').slice(0,3).join('/');let diagnostic='';
        if(r.status()>=400)try{const e=await r.json();diagnostic=String(e.error||'').replace(/[^a-zA-Z0-9 ;_-]/g,'').slice(0,80);}catch{}
        console.log('Reading HTTP',endpoint,r.status(),diagnostic);
      }});
      page.on('console',m=>{if(m.text().startsWith('Reading baseline mismatch fields:'))console.log(m.text());if(m.type()==='error'&&m.text().includes('Content Security Policy'))console.log('Browser CSP denied a request');});
      page.on('requestfailed',r=>{const u=new URL(r.url());if(u.origin===canary)console.log('Canary request failed',u.pathname.split('/').slice(0,3).join('/'),r.failure()?.errorText);});
      return page;
    }
    const btn=(p,name)=>p.getByRole('button',{name,exact:true});
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const retry=async(fn,attempts=7)=>{for(let i=0;i<attempts;i++){if(await fn())return;if(i+1<attempts)await wait(15000);}throw Error('KV propagation or UI operation did not settle');};
    async function openMemory(slot){const p=await context(slot);await p.goto(local+'/');await p.locator('#tabReadingVocab').waitFor({state:'visible',timeout:45000});return p;}
    stage='Memory pair UI';const first=await openMemory(0);
    await first.locator('#tabReadingVocab').click();await btn(first,'Loop 연결 코드').click();
    await btn(first,'새 전송 코드 발급').click();const codeField=first.getByLabel('Loop 전송 코드');
    await first.waitForFunction(()=>/^rv1\.[a-f0-9]{64}$/.test(document.querySelector('[aria-label="Loop 전송 코드"]')?.value||''));
    const token=await codeField.inputValue();assert.match(token,/^rv1\.[a-f0-9]{64}$/);await btn(first,'닫기').click();
    console.log('PASS Memory pairing UI');
    stage='Loop send UI';const sender=await context();await sender.goto(local+'/loop/');await sender.waitForFunction(()=>ready);
    await sender.locator('nav button:nth-child(4)').click();await sender.locator('#readingToken').fill(token);await sender.locator('#readingSaveToken').click();
    await sender.waitForFunction(async()=>/^rv1\.[a-f0-9]{64}$/.test(await io('reading-transfer-token')));
    await sender.locator('nav button:nth-child(1)').click();await sender.locator('#readingSelect').click();await sender.locator('#w0-1').click();
    await sender.locator('#readingSend').click();
    await retry(async()=>{await sender.locator('#readingConfirm').click();await sender.waitForFunction(()=>!readingBusy);const sent=await sender.evaluate(()=>readingData().sent.length===1);if(!sent)console.log('Loop result:',(await sender.locator('#toast').textContent()).slice(0,180));return sent;});
    const items=await sender.evaluate(()=>readingData().sent[0].items.map(({expression,source})=>({expression,source})));assert.equal(items.length,1);
    console.log('PASS Loop actual send UI');
    stage='Memory receive UI';await first.bringToFront();
    await first.locator('#tabReadingVocab').click();
    const received=()=>first.evaluate(()=>MemoryWordQuiz.readingVocabulary.view(JSON.parse(localStorage.getItem('srs_settings_v1'))).pending.filter(p=>p.origin==='loop').map(({expression,source})=>({expression,source})));
    await retry(async()=>{
      await btn(first,'Loop에서 가져오기').click();await first.locator('#readingVocabDialog').waitFor({state:'visible',timeout:45000});
      const found=await received();const status=await first.locator('#readingVocabDialog [role=status]').textContent();console.log('Receive result:',status.slice(0,180));return status.includes('묶음 확인')&&found.length===1&&found[0].expression===items[0].expression&&found[0].source===items[0].source;
    });
    assert.deepEqual(await received(),items);await first.getByLabel(items[0].expression+' 선택',{exact:true}).waitFor({state:'visible'});console.log('PASS Memory receive, durable journal and source UI');
    stage='second Memory device';const other=await openMemory(1);await other.locator('#tabReadingVocab').click();await btn(other,'등록 대기함').click();
    await retry(async()=>{const found=await other.evaluate(()=>MemoryWordQuiz.readingVocabulary.view(JSON.parse(localStorage.getItem('srs_settings_v1'))).pending.filter(p=>p.origin==='loop').map(({expression,source})=>({expression,source})));if(found.length===1){assert.deepEqual(found,items);return true;}await other.reload();await other.locator('#tabReadingVocab').waitFor({state:'visible',timeout:45000});await other.locator('#tabReadingVocab').click();await btn(other,'등록 대기함').click();return false;});
    stage='ACK and revoked sender';
    await other.bringToFront();await retry(async()=>{let r=await other.evaluate(()=>memoryReadingTransfer.list());return r.batches.length===0;});
    await first.bringToFront();await btn(first,'Loop 연결 코드').click();await btn(first,'Loop 연결 해제').click();
    await first.locator('#readingVocabDialog [role=status]').filter({hasText:'연결을 해제했습니다'}).waitFor();
    console.log('PASS second synthetic Memory device, ACK and revoke');
  }catch(e){throw Error('Browser canary failed at '+stage+' ('+e.name+'): '+String(e.message).replace(/rv1\.[a-f0-9]{64}|canary_[a-f0-9]+/g,'[synthetic-redacted]').slice(0,500));}
  finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
