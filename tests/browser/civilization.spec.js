const { test, expect } = require('@playwright/test');
const game = require('../../civilization.js');
const merge = require('../../sync-merge.js');
const key = 'srs_settings_v1';
const today = 21000;
const id = (d, device='a')=>'civ1:ja:'+d+':'+device;

test('daily totals survive offline replay, backup and device overlap',()=>{
  const a={ [id(today)]:7, [id(today-1)]:0 }, b={ [id(today)]:4,[id(today,'b')]:3 };
  const api=merge.create([key]);
  const snap=data=>({[key]:JSON.stringify(data)});
  for(const [left,right] of [[a,b],[b,a]]){
    const merged=api.mergeSnapshots(snap(left),snap(right),true,false);
    const restored=api.mergeSnapshots(merged,snap(b),false,false);
    const data=JSON.parse(restored[key]);
    expect(game.collect(data,'ja',today).get(today)).toBe(10);
    expect(game.collect(data,'en',today).get(today)||0).toBe(0);
    const slots=[left,right].map((obj,slot)=>({slot,data:snap(obj),revisions:{}}));
    expect(JSON.parse(api.compactSnapshots(slots)[key])).toEqual(data);
  }
});
test('mobile study home opens original controls and keeps the two ledgers separate',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route('**/*.workers.dev/**',route=>route.abort());
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  await expect(page.locator('#examOptions')).toBeInViewport();
  await page.locator('#studyJapanese').click();
  await expect(page.locator('#startJapanese')).toBeVisible();
  await expect(page.locator('#village,#townDetails,#troopCount')).toHaveCount(0);
  await expect(page.locator('#openStrategy')).toHaveCount(0);
  await expect(page.locator('#quizPane')).toBeHidden();
  await page.locator('#examOptions').click();
  await expect(page.locator('#japaneseCount')).toBeInViewport();
  await page.locator('#optionsDone').click();
  await page.locator('#studyEnglish').click();
  await expect(page.locator('#startBtn')).toBeVisible();
  const keys=await page.evaluate(()=>Object.keys(JSON.parse(localStorage.srs_settings_v1)).filter(k=>k.startsWith('civ1:')));
  expect(keys.length).toBe(2);
});

test('mobile navigation keeps the language header and bottom tabs across both languages',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route('**/*.workers.dev/**',route=>route.abort());
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  await expect(page.locator('#examOptions')).toBeInViewport();
  const icon=id=>page.locator(id).evaluate(node=>getComputedStyle(node,'::before').maskImage);
  const english=await icon('#tabAllWords');
  expect(english).toContain('svg');
  expect(await icon('#tabReadingVocab')).toContain('svg');
  expect(await icon('#tabReadingVocab')).not.toBe(english);
  for(const lang of ['English','Japanese']){
    if(lang==='Japanese')await page.locator('#studyJapanese').click();
    if(lang==='Japanese'){
      expect(await icon('#tabAllWords')).toContain('svg');
      expect(await icon('#tabAllWords')).not.toBe(english);
      await expect(page.locator('#tabReadingVocab')).toBeHidden();
    }
    const tabs=lang==='English'?['AllCards','AllWords','Add','Settings']:['AllWords','Add','Settings'];
    for(const tab of tabs){
      const button=page.locator('#tab'+tab);
      await button.click();
      await expect(page.locator('#townBanner strong')).toHaveText((await button.textContent()).trim());
      await expect(page.locator('#townBanner')).toBeInViewport();
      await expect(page.locator('.main-tabs')).toHaveCSS('position','fixed');
      await expect(page.locator('#tabQuiz')).toBeInViewport();
      await expect(page.locator('#optionsDone')).toBeHidden();
    }
    await page.locator('#tabQuiz').click();
    await expect(page.locator('#townBanner')).toBeHidden();
    await expect(page.locator('#examOptions')).toBeInViewport();
  }
});

test('study home has no game entry or game assets',async({page})=>{
  await page.route('**/*.workers.dev/**',route=>route.abort());
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  await expect(page.locator('#examOptions')).toBeInViewport();
  await expect(page.locator('.unit')).toHaveCount(0);
  await expect(page.locator('#studyWeek div')).toHaveCount(7);
  await expect(page.locator('#archiveStrategy, #openStrategy')).toHaveCount(0);
  expect(await page.evaluate(()=>performance.getEntriesByType('resource').some(v=>/\/(rome|strategy|regalia-)/.test(v.name)))).toBe(false);
  for(const width of [320,430]){
    await page.setViewportSize({width,height:740});
    await expect(page.locator('#examOptions')).toBeInViewport();
    await expect(page.locator('#openStrategy')).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.locator('#studyJapanese').click();
  await expect(page.locator('#startJapanese')).toBeVisible();
  await expect(page.locator('#todayCount')).toHaveText('0 / 30');
  await page.locator('#tabSettings').click();
  await expect(page.locator('#townBanner span')).toHaveText('일본어');
  await expect(page.locator('#openStrategy')).toBeHidden();
  await expect(page.locator('#tabSettings')).toBeInViewport();
});

test('startup keeps legacy setup hidden until study home is mounted',async({page})=>{
  await page.route('**/*.workers.dev/**',route=>route.abort());
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  await page.route('**/app.js*',async route=>{await gate;await route.continue();});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  try{
    await page.locator('#memory-sync-local').click();
    await expect(page.locator('#memoryBoot')).toBeVisible();
    await expect(page.locator('#memoryBoot img')).toHaveCSS('animation-name','none');
    await expect(page.locator('#setupScreen')).toBeHidden();
  }finally{release();}
  await expect(page.locator('#examOptions')).toBeInViewport();
  await expect(page.locator('#memoryBoot')).toHaveCount(0);
});

test('only a confirmed local cleanup removes retired campaigns',async({page})=>{
  test.skip(!!process.env.MEMORY_APP_TEST_URL,'local fixture only');
  await page.route('**/*.workers.dev/**',r=>r.abort());
  await page.goto('/');
  await page.evaluate(async()=>{
    for(const name of ['ardea-local','memory-strategy-local','other-db']){
      await new Promise((resolve,reject)=>{
        const r=indexedDB.open(name,1);
        r.onupgradeneeded=()=>r.result.createObjectStore('fixture');
        r.onsuccess=()=>{r.result.close();resolve();};
        r.onerror=reject;
      });
    }
  });
  await page.locator('#memory-sync-local').click();
  await page.locator('#tabSettings').click();
  const button=page.locator('#eraseOldSave');
  await expect(button).toBeVisible();
  const names=()=>page.evaluate(async()=>(await indexedDB.databases()).map(db=>db.name));
  const settings=await page.evaluate(()=>localStorage.srs_settings_v1);
  page.once('dialog',d=>d.dismiss());
  await button.click();
  expect(await names()).toEqual(expect.arrayContaining(['ardea-local','memory-strategy-local']));
  page.once('dialog',d=>d.accept());
  await button.click();
  await expect(button).toBeHidden();
  const remaining=await names();
  expect(remaining).toContain('other-db');
  expect(remaining).not.toContain('ardea-local');
  expect(remaining).not.toContain('memory-strategy-local');
  expect(await page.evaluate(()=>localStorage.srs_settings_v1)).toBe(settings);
});

test('glass dial uses active language and stamps combine both without a separate save',async({page})=>{
  test.skip(!!process.env.MEMORY_APP_TEST_URL,'local fixture only');
  await page.route('**/*.workers.dev/**',route=>route.abort());
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  await expect(page.locator('#examOptions')).toBeInViewport();
  const solve=async n=>page.evaluate(n=>{
    const d=MemoryCivilization.day(),data=JSON.parse(localStorage.srs_settings_v1||'{}');
    data['civ1:en:'+d+':sample']=n;
    data['civ1:ja:'+d+':sample']=2;
    localStorage.srs_settings_v1=JSON.stringify(data);
    MemoryHome.invalidate();
  },n);
  await solve(2);
  await expect(page.locator('#stampStatus')).toContainText('4 / 5');
  await solve(3);
  await expect(page.locator('#stampStatus')).toContainText('오늘 획득');
  await page.locator('#stamps summary').click();
  await expect(page.locator('#stampStrip .earned')).toHaveCount(1);
  await page.emulateMedia({reducedMotion:'reduce'});
  await solve(128);
  await expect(page.locator('#todayCount')).toHaveText('128 / 30');
  await expect(page.locator('#stampStatus')).toContainText('누적 1개');
  await expect.poll(()=>page.locator('.reactor canvas').evaluate(c=>{
    const ctx=c.getContext('2d');
    return ctx.getImageData(c.width*.786,c.height/2,1,1).data[1];
  })).toBeGreaterThan(150);
  await expect(page.locator('#outputMode')).toHaveCount(0);
  await page.locator('#urgencyDetails summary').click();
  await expect(page.locator('#dueSoonCount')).toBeVisible();
  await page.locator('#studyJapanese').click();
  await expect(page.locator('#todayCount')).toHaveText('2 / 30');
  await expect(page.locator('#stampStatus')).toContainText('오늘 획득');
});

test('one launch row and a square settings button per language, with aligned review labels',async({page})=>{
  await page.route('**/*.workers.dev/**',route=>route.abort());
  await page.setViewportSize({width:320,height:740});
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  for(const lang of ['English','Japanese']){
    await page.locator('#study'+lang).click();
    await expect(page.locator('#examOptions')).toBeVisible();
    await expect(page.locator('#quizPane')).toBeHidden();
    await expect(page.locator('.launch button:visible')).toHaveCount(lang==='English'?3:2);
    await expect(page.locator('#quizPane :is(#startBtn,#startJapanese,#startWordBtn),#launchWord,#launchMain')).toHaveCount(0);
    const gear=await page.locator('#examOptions').boundingBox();
    expect(gear.width).toEqual(gear.height);
    expect(gear.x+gear.width).toBeLessThanOrEqual(320);
    const xs=await page.locator('.weekTitle,#urgencyDetails summary span,#stamps summary span:first-child').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().left));
    expect(xs).toHaveLength(3);
    expect(Math.max(...xs)-Math.min(...xs)).toBeLessThan(1);
    await page.locator('#examOptions').click();
    await expect(page.locator(lang==='English'?'#englishQuizHome':'#japaneseQuizHome')).toBeVisible();
    await page.locator('#optionsDone').click();
    await expect(page.locator('#quizPane')).toBeHidden();
  }
});
