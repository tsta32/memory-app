const { test, expect } = require('@playwright/test');
const { prepare } = require('../../scripts/prepare-compact-sync.cjs');
const { pack } = require('../../sync-delta');
const { keys } = require('../../sync-integrity');
const wordQuiz = require('../../word-quiz');

const generation = '00000000-0000-4000-8000-000000000000';
const devices = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
const code = 'compact_browser_fixture';

for (const mode of ['compact','delta']) test(mode+' browser profiles use separate slots and reject legacy restores', async ({ browser, baseURL }) => {
  test.setTimeout(60000);
  const legacy = {
    srs_cards_v2: JSON.stringify({ nextId: 24, cards: [{ id: 23, en: 'I am ready.', ko: '준비됐습니다.',
      context: '준비 상태', chapterId: 8, stage: 2, dueAt: 123, ngCount: 1, lastTestedAt: 8, everAnswered: true }] }),
    srs_chapters_v1: '{"chapters":[{"id":8,"name":"Fixture"}],"nextId":9}',
    srs_settings_v1: '{"volume":0}',
    srs_notes_v1: '{}',
    srs_trends_v1: '[]',
    srs_biz_sessions_v1: '[]',
    srs_error_history_v1: '{"version":1,"records":[]}',
    __memorySyncSnapshotV1: { version: 1, keys: keys.slice().sort() },
  };
  const source={...JSON.parse(legacy.srs_cards_v2).cards[0],id:'id:number:23'};
  const target=await wordQuiz.define(source,{en:[5,10],ko:[0,6]});
  const base=wordQuiz.append(JSON.parse(legacy.srs_settings_v1),[['definition',target.id,target]]);
  legacy.srs_settings_v1=JSON.stringify(base);
  const { slots, config } = prepare(legacy, generation, devices);
  const { default: worker } = await import('../../workers/toeic-cloud-sync/worker.mjs');
  const stored = new Map([
    ['compact:' + code, JSON.stringify(config)],
    ...slots.map(slot => [`compact:${code}:${generation}:${slot.slot}`, JSON.stringify(slot)]),
  ]);
  const metadata=new Map();
  if(mode==='delta'){
    const {refs,blocks}=await pack(slots[0].data);
    const prefix=`delta:${code}:${generation}`;
    stored.set('compact:'+code,JSON.stringify({...config,mode}));
    for(const [hash,bytes] of blocks) stored.set(prefix+':block:'+hash,Buffer.from(bytes));
    for(const slot of [0,1]){
      const key=prefix+':slot:'+slot;
      stored.set(key,JSON.stringify({slot,sequence:0,revisions:{},refs}));
      metadata.set(key,{sequence:0});
    }
  }
  const kv = {
    async list({prefix,limit}){
      const names=[...stored.keys()].filter(name=>name.startsWith(prefix));
      return {list_complete:names.length<=limit,keys:names.slice(0,limit).map(name=>({name,metadata:metadata.get(name)}))};
    },
    async get(name,type){
      if(!stored.has(name))return null;
      const bytes=Buffer.from(stored.get(name));
      if(type==='arrayBuffer')return bytes;
      if(type==='stream')return new Response(bytes).body;
      const text=bytes.toString();
      return type==='json'?JSON.parse(text):text;
    },
    async getWithMetadata(name,{type}){return { value:await this.get(name,type),metadata:metadata.get(name) };},
    async put(name,value,options){stored.set(name,Buffer.from(value));metadata.set(name,options?.metadata);}
  };
  const env = {TOEIC_SYNC_KV:kv};
  const contextList = [];
  const reach = [true, true];
  const blockReads=[0,0];
  let rejectCommit=false,quotaHits=0,dropAck=false,acceptedCommits=0;
  let rejectProposalCommit=false, proposalFailures=0;
  try {
    const routeFor=index=>async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.hostname !== 'toeic-cloud-sync.tsta32.workers.dev') {
          return url.origin === new URL(baseURL).origin ? route.continue() : route.fulfill({ body: '' });
        }
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS',
          'access-control-expose-headers': 'x-memory-kv-limit, retry-after',
          'access-control-allow-headers': 'content-type, authorization, x-memory-device, x-memory-generation' };
        if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        if (!reach[index]) return route.fulfill({ status: 503, json: { error: 'Offline fixture' }, headers: cors });
        if(url.pathname.startsWith('/delta/read/'))blockReads[index]++;
        if(index===1&&url.pathname==='/delta/commit'&&rejectProposalCommit){
          proposalFailures++;
          return route.fulfill({status:503,json:{error:'Proposal commit fixture failure'},headers:cors});
        }
        if(index===0&&url.pathname==='/delta/commit'&&rejectCommit){
          quotaHits++;
          return route.fulfill({status:429,json:{error:'daily quota'},headers:{...cors,'x-memory-kv-limit':'write-daily'}});
        }
        const browserHeaders = await request.allHeaders();
        const headers = { Origin: 'https://tsta32.github.io' };
        for (const name of ['authorization', 'x-memory-device', 'x-memory-generation']) {
          if (browserHeaders[name]) headers[name] = browserHeaders[name];
        }
        const result = await worker.fetch(new Request(url, { method: 'POST', body: request.postDataBuffer(), headers }),
          env);
        if(index===0&&url.pathname==='/delta/commit'&&result.ok){
          acceptedCommits++;
          if(dropAck){dropAck=false;return route.abort('failed');}
        }
        return route.fulfill({ status: result.status, headers: cors, body: Buffer.from(await result.arrayBuffer()),
          contentType: result.headers.get('Content-Type') });
      };
    for (const [index, device] of devices.entries()) {
      const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
      contextList.push(context);
      await context.addInitScript(({ device, code, legacy, keys }) => {
        if (localStorage.getItem('compact-fixture')) return;
        localStorage.setItem('compact-fixture', '1');
        localStorage.setItem('memory_sync_code_v1', code);
        localStorage.setItem('memory_edit_device_v1', device);
        keys.forEach(key => localStorage.setItem(key, legacy[key]));
      }, { device, code, legacy, keys });
      await context.route('**/*',routeFor(index));
      const page = await context.newPage();
      await page.goto('./');
      await expect(page.locator('#chapterSelectList')).toContainText('Fixture');
    }
    const [original, chromebook] = contextList.map(context => context.pages()[0]);
    const fresh=await browser.newContext({baseURL,serviceWorkers:'block'});
    contextList.push(fresh);
    await fresh.route('**/*',routeFor(0));
    await fresh.addInitScript(value=>localStorage.setItem('memory_sync_code_v1',value),code);
    const next=await fresh.newPage();
    await next.goto('./');
    const challenge=await next.locator('main textarea[readonly]').inputValue({timeout:7000});
    const submit=async(page,label,value)=>{
      const alerts=[];
      const handler=d=>{
        if(d.type()==='alert')alerts.push(d.message());
        return d.type()==='prompt'?d.accept(value):d.accept();
      };
      page.on('dialog',handler);
      try{
        await page.getByRole('button',{name:label,exact:true,includeHidden:true}).evaluate(b=>b.onclick());
      }catch(e){if(!/context was destroyed|navigation|closed/.test(e.message))throw e;}
      finally{page.off('dialog',handler);}
      return alerts;
    };
    async function ready(){
      await original.bringToFront();
      await original.locator('#tabSettings').click();
      await expect.poll(()=>original.evaluate(async()=> (await window.memorySyncFlush()).ok)).toBe(true);
      await original.locator('#memory-sync-diagnostic-button').click();
      await original.getByText('기기·Worker 데이터 일치 검사',{exact:true}).click();
      await expect(original.locator('#memory-sync-diagnostic-panel')).toContainText('일치 · 저장 항목 7개');
    }
    await chromebook.evaluate(()=>window.memorySyncFlush());
    await original.evaluate(()=>window.memorySyncFlush());
    await original.reload();
    await expect(original.locator('#chapterSelectList')).toContainText('Fixture');
    await ready();
    await submit(original,'기기 교체',challenge+'x');
    expect(await original.evaluate(()=>localStorage.getItem('memory_transfer_sent_v1'))).toBeNull();
    expect(await submit(original,'기기 교체',challenge)).toEqual([]);
    let approval=await original.locator('main textarea[readonly]').inputValue({timeout:7000});
    if(mode==='compact'){
      await submit(next,'교체 취소',approval);
      await expect(next.getByText('요청 취소됨',{exact:true})).toBeVisible();
      const undo=await next.locator('main textarea[readonly]').inputValue();
      await submit(original,'기존 앱 다시 사용',undo);
      await expect(original.locator('#chapterSelectList')).toContainText('Fixture');
      await submit(next,'새 요청 만들기','');
      await expect(next.getByText('새 앱 · 기기 교체',{exact:true})).toBeVisible();
      await submit(next,'교체 완료',approval);
      expect(await next.evaluate(()=>localStorage.getItem('memory_compact_sync_v2'))).toBeNull();
      const replacement=await next.locator('main textarea[readonly]').inputValue();
      await ready();
      expect(await submit(original,'기기 교체',replacement)).toEqual([]);
      approval=await original.locator('main textarea[readonly]').inputValue({timeout:7000});
    }
    expect(approval).not.toContain(devices[0]);
    await submit(next,'교체 완료',approval+'x');
    expect(await next.evaluate(()=>localStorage.getItem('memory_compact_sync_v2'))).toBeNull();
    reach[0]=false;
    await submit(next,'교체 완료',approval);
    reach[0]=true;
    expect(await next.evaluate(()=>localStorage.getItem('memory_compact_sync_v2'))).toBeNull();
    await submit(next,'교체 완료',approval);
    await expect(next.locator('#chapterSelectList')).toContainText('Fixture');
    expect(await next.evaluate(()=>localStorage.getItem('memory_edit_device_v1'))).toBe(devices[0]);
    expect(await chromebook.evaluate(()=>localStorage.getItem('memory_edit_device_v1'))).toBe(devices[1]);
    await original.reload();
    await expect(original.locator('main textarea[readonly]')).toHaveValue(approval);
    const phone=next;
    const state = page => page.evaluate(() => JSON.parse(localStorage.getItem('srs_cards_v2')));
    for (const page of [phone, chromebook]) {
      expect((await state(page)).compactEdits.generation).toBe(generation);
      expect(await page.evaluate(() => JSON.parse(localStorage['srs_cards_v2']||'{}').compactEdits)).toBeUndefined();
    }
    if(mode==='delta'){
      const before=blockReads[0];
      expect(before).toBeGreaterThan(0);
      await phone.reload();
      await expect(phone.locator('#chapterSelectList')).toContainText('Fixture');
      expect(blockReads[0]).toBe(before);
    }
    const offlineEdit = (page, changes) => page.evaluate(changed => {
      const previous = JSON.parse(localStorage.getItem('srs_cards_v2')), next = structuredClone(previous);
      Object.assign(next.cards[0], changed);
      const tracked = window.CardOverrides.track(previous, next, localStorage.getItem('memory_edit_device_v1'));
      localStorage.setItem('srs_cards_v2', JSON.stringify(tracked));
    }, changes);
    const offlinePreference=(page,field,value)=>page.evaluate(({target,field,value})=>{
      const key='srs_settings_v1',settings=JSON.parse(localStorage.getItem(key));
      const updated=MemoryWordQuiz.append(settings,[['manage',crypto.randomUUID(),{target,at:Date.now(),field,value}]]);
      localStorage.setItem(key,JSON.stringify(updated));
    },{target:target.id,field,value});
    const preferences=page=>page.evaluate(target=>MemoryWordQuiz.preferences(
      MemoryWordQuiz.records(JSON.parse(localStorage.getItem('srs_settings_v1'))).management).get(target),target.id);
    reach.fill(false);
    await Promise.all([offlineEdit(phone, { ko: '휴대전화 번역' }), offlineEdit(chromebook, { ko: '크롬북 번역' }),
      offlinePreference(phone,'favorite',true),offlinePreference(chromebook,'priority','important')]);
    reach.fill(true);
    await Promise.all([phone, chromebook].map(async page => expect(await page.evaluate(async () =>
      (await window.memorySyncFlush()).ok)).toBe(true)));
    await phone.reload();
    await expect(phone.locator('#chapterSelectList')).toContainText('Fixture');
    expect(await preferences(phone)).toEqual({favorite:true,priority:'important'});
    await phone.locator('#tabSettings').click();
    await expect(phone.locator('#cardEditConflicts')).toContainText('수정 충돌');
    await phone.locator('#cardEditConflicts').getByRole('button', { name: /크롬북 번역/ }).click();
    expect(await phone.evaluate(async () => (await window.memorySyncFlush()).ok)).toBe(true);
    await chromebook.reload();
    await expect(chromebook.locator('#chapterSelectList')).toContainText('Fixture');
    expect((await state(chromebook)).cards[0]).toMatchObject({ ko: '크롬북 번역', ngCount: 1, stage: 2, dueAt: 123 });
    expect((await state(chromebook)).editConflicts).toHaveLength(0);
    if(mode==='delta'){
      rejectCommit=true;
      await offlineEdit(phone,{en:'Pending during KV quota'});
      await offlinePreference(phone,'favorite',false);
      await expect.poll(()=>quotaHits).toBe(1);
      await expect.poll(()=>phone.evaluate(()=>JSON.parse(localStorage.getItem('memory_sync_limits_v1')||'{}').write))
        .toBeGreaterThan(Date.now());
      await phone.reload();
      await expect(phone.locator('#chapterSelectList')).toContainText('Fixture');
      expect((await state(phone)).cards[0].en).toBe('Pending during KV quota');
      expect(await preferences(phone)).toEqual({favorite:false,priority:'important'});
      expect(quotaHits).toBe(1);
      // Reset the test clock to the persisted retry deadline and deliver a normal online event.
      const retryAt=await phone.evaluate(()=>JSON.parse(localStorage.getItem('memory_sync_limits_v1')).write);
      const before=acceptedCommits;
      rejectCommit=false;
      dropAck=true;
      await phone.clock.setFixedTime(new Date(retryAt+5000));
      await phone.bringToFront();
      await phone.evaluate(()=>{
        Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});
        dispatchEvent(new Event('online'));
      });
      await expect.poll(()=>acceptedCommits).toBe(before+1);
      await expect.poll(()=>phone.evaluate(()=>JSON.parse(localStorage.getItem('memory_sync_dirty_v1')||'[]').length),
        {timeout:12000}).toBe(0);
      expect(acceptedCommits).toBe(before+1);
      // setFixedTime freezes Date.now even while retry timers run. Pass the
      // real commit pacing deadline after verifying that retrying the lost
      // acknowledgement did not duplicate a write. The next reload can
      // legitimately save a new Seoul-day visit after the UTC quota reset.
      const nextCommit=await phone.evaluate(()=>JSON.parse(localStorage.getItem('memory_sync_limits_v1')).commit);
      expect(nextCommit).toBeGreaterThan(retryAt+5000);
      await phone.clock.setFixedTime(new Date(nextCommit+1));
      await chromebook.reload();
      await expect(chromebook.locator('#chapterSelectList')).toContainText('Fixture');
      expect((await state(chromebook)).cards[0].en).toBe('Pending during KV quota');
      expect(await preferences(chromebook)).toEqual({favorite:false,priority:'important'});
    }
    if(mode==='delta'){
      env.SENTENCE_PROPOSALS_ENABLED='true';
      const proposal={kind:'memory-app-sentence-proposals',version:1,changes:[{
        id:'id:number:23',before:{en:'Pending during KV quota'},after:{en:'The approved browser proposal.'}
      }]};
      const queued=await worker.fetch(new Request('https://toeic-cloud-sync.tsta32.workers.dev/proposals/publish',{
        method:'POST',headers:{Authorization:'Bearer '+code},body:JSON.stringify({revision:'1'.repeat(40),proposal})
      }),env);
      expect(queued.status).toBe(201);
      rejectProposalCommit=true;
      await chromebook.bringToFront();
      await chromebook.evaluate(()=>{
        Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});
        dispatchEvent(new Event('online'));
      });
      await expect.poll(()=>proposalFailures,{timeout:15000}).toBeGreaterThan(0);
      expect(await chromebook.evaluate(()=>sessionStorage.getItem('memory-proposal-continuation'))).toBeNull();
      expect((await state(chromebook)).cards[0].en).toBe('Pending during KV quota');
      expect(await preferences(chromebook)).toEqual({favorite:false,priority:'important'});
      rejectProposalCommit=false;
      await chromebook.reload();
      await expect(chromebook.locator('#chapterSelectList')).toContainText('Fixture');
      await chromebook.bringToFront();
      await chromebook.evaluate(()=>dispatchEvent(new Event('online')));
      await expect.poll(async()=>{
        try{return (await state(chromebook)).cards[0].en;}
        catch(error){if(error.message.includes('Execution context was destroyed'))return null;throw error;}
      },{timeout:15000}).toBe('The approved browser proposal.');
      await phone.reload();
      await expect(phone.locator('#chapterSelectList')).toContainText('Fixture');
      expect((await state(phone)).cards[0]).toMatchObject({
        en:'The approved browser proposal.',ko:'크롬북 번역',ngCount:1,stage:2,dueAt:123
      });
      // Wait for the simulated day's automatic visit write before publishing.
      // Otherwise the foreground pull can receive a new snapshot during the
      // proposal check and correctly postpone the batch until its next poll.
      await expect.poll(()=>phone.evaluate(()=>{
        const key='civ1:en:'+window.MemoryCivilization.day()+':'+localStorage.getItem('memory_edit_device_v1');
        return {
          visit:JSON.parse(localStorage.getItem('srs_settings_v1')||'{}')[key],
          pending:JSON.parse(localStorage.getItem('memory_sync_dirty_v1')||'[]')
        };
      })).toEqual({visit:0,pending:[]});
      const source={id:'id:number:23',en:'The approved browser proposal.',ko:'크롬북 번역'};
      const start=source.en.indexOf('browser');
      const target=await wordQuiz.define(source,{en:[start,start+7],ko:[0,3]});
      const wordBatch={revision:'2'.repeat(40),proposal:{kind:wordQuiz.rangeProposalKind,version:1,entries:[target]}};
      const published=await worker.fetch(new Request('https://toeic-cloud-sync.tsta32.workers.dev/proposals/publish',{
        method:'POST',headers:{Authorization:'Bearer '+code},body:JSON.stringify(wordBatch)
      }),env);
      expect(published.status).toBe(201);
      const secondTarget=await wordQuiz.define(source,{en:[4,12],ko:[4,6]});
      const secondBatch={revision:'3'.repeat(40),proposal:{kind:wordQuiz.rangeProposalKind,version:1,entries:[secondTarget]}};
      const secondPublished=await worker.fetch(new Request('https://toeic-cloud-sync.tsta32.workers.dev/proposals/publish',{
        method:'POST',headers:{Authorization:'Bearer '+code},body:JSON.stringify(secondBatch)
      }),env);
      expect(secondPublished.status).toBe(201);
      // A fresh foreground session drains both batches without waiting out its polling interval.
      await chromebook.reload();
      await expect(chromebook.locator('#chapterSelectList')).toContainText('Fixture');
      await chromebook.bringToFront();
      await chromebook.evaluate(()=>{
        Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});
        dispatchEvent(new Event('online'));
      });
      const savedRange=page=>page.evaluate(id=>JSON.parse(localStorage.getItem('srs_settings_v1'))?.['wordQuiz.v1:definition:'+id],target.id)
        .catch(error=>{if(error.message.includes('Execution context was destroyed'))return null;throw error;});
      await expect.poll(()=>savedRange(chromebook),{timeout:15000}).toEqual(target);
      await expect.poll(()=>chromebook.evaluate(id=>JSON.parse(localStorage.getItem('srs_settings_v1'))?.['wordQuiz.v1:definition:'+id],secondTarget.id)
        .catch(error=>{if(error.message.includes('Execution context was destroyed'))return null;throw error;}),{timeout:15000}).toEqual(secondTarget);
      // A reload with pending device writes deliberately boots from local data.
      // Check the clean-start pull only after the previous session has settled.
      await expect.poll(()=>phone.evaluate(()=>JSON.parse(localStorage.getItem('memory_sync_dirty_v1')||'[]').length)).toBe(0);
      await phone.bringToFront();
      await phone.reload();
      await expect(phone.locator('#chapterSelectList')).toContainText('Fixture');
      await expect.poll(()=>savedRange(phone)).toEqual(target);
      expect((await state(phone)).cards[0]).toMatchObject({en:source.en,ko:source.ko,ngCount:1,stage:2,dueAt:123});
      expect(await phone.evaluate(id=>JSON.parse(localStorage.getItem('srs_settings_v1'))?.['wordQuiz.v1:definition:'+id],secondTarget.id)).toEqual(secondTarget);
      const grades={kind:wordQuiz.gradeProposalKind,version:1,at:Date.now(),entries:[
        {id:target.id,sourceSha256:target.sourceSha256,priority:null,work:null,grade:'work'},
        {id:secondTarget.id,sourceSha256:secondTarget.sourceSha256,priority:'essential',work:null,grade:'supplementary'}
      ]};
      const gradePublished=await worker.fetch(new Request('https://toeic-cloud-sync.tsta32.workers.dev/proposals/publish',{
        method:'POST',headers:{Authorization:'Bearer '+code},body:JSON.stringify({revision:'4'.repeat(40),proposal:grades})
      }),env);
      expect(gradePublished.status).toBe(201);
      const wordGrades=page=>page.evaluate(({id,blocked})=>{
        // A foreground sync can reload the document between poll samples.
        // Retry until the actual quiz script and journal have loaded; the
        // unchanged deep equality assertion still requires the correct data.
        const raw=localStorage.getItem('srs_settings_v1');
        if(!window.MemoryWordQuiz||!raw)return null;
        const state=MemoryWordQuiz.records(JSON.parse(raw));
        const prefs=MemoryWordQuiz.preferences(state.management);
        return {grade:prefs.get(id),blocked:prefs.get(blocked),attempts:state.attempts.length,
          records:state.management.filter(event=>event.target===id).length};
      },{id:target.id,blocked:secondTarget.id})
        .catch(error=>{if(error.message.includes('Execution context was destroyed'))return null;throw error;});
      await chromebook.reload();
      await expect(chromebook.locator('#chapterSelectList')).toContainText('Fixture');
      await chromebook.bringToFront();
      await chromebook.evaluate(()=>{
        Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});
        dispatchEvent(new Event('online'));
      });
      const expectedGrade={grade:{work:true},blocked:undefined,attempts:0,records:1};
      await expect.poll(()=>wordGrades(chromebook),{timeout:15000}).toEqual(expectedGrade);
      await phone.reload();
      await expect(phone.locator('#chapterSelectList')).toContainText('Fixture');
      await expect.poll(()=>wordGrades(phone)).toEqual(expectedGrade);
      expect(await chromebook.evaluate(()=>sessionStorage.getItem('memory-proposal-continuation'))).toBeNull();
    }
    await chromebook.locator('#restoreFile').setInputFiles({ name: 'legacy.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ cards: legacy.srs_cards_v2 })) });
    await expect(chromebook.locator('#backupStatus')).toContainText('다른 동기화 세대');
    expect((await state(chromebook)).cards[0].ko).toBe('크롬북 번역');
    const archived=wordQuiz.append(base,[['manage',crypto.randomUUID(),{
      target:target.id,at:1,field:'schedule',value:{stage:2,dueAt:2}
    }]]);
    chromebook.once('dialog', dialog => dialog.accept());
    await chromebook.locator('#restoreFile').setInputFiles({ name: 'same-generation.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ cards: slots[0].data.srs_cards_v2,settings:JSON.stringify(archived) })) });
    await expect.poll(()=>chromebook.evaluate(id=>MemoryWordQuiz.records(
      JSON.parse(localStorage.getItem('srs_settings_v1'))).management.some(event=>event.target===id&&event.field==='schedule'),target.id)
      .catch(error=>{if(error.message.includes('Execution context was destroyed'))return false;throw error;})).toBe(true);
    await expect(chromebook.locator('#chapterSelectList')).toContainText('Fixture');
    await expect.poll(async () => {
      try{return (await state(chromebook)).cards[0].ko;}catch(error){
        if(error.message.includes('Execution context was destroyed'))return null;
        throw error;
      }
    }).toBe('크롬북 번역');
  } finally {
    await Promise.all(contextList.map(context => context.close()));
  }
});
