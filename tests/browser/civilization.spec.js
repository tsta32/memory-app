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
    expect(game.replay(data,'ja',today).answers).toBe(10);
    expect(game.replay(data,'en',today).answers).toBe(0);
    const slots=[left,right].map((obj,slot)=>({slot,data:snap(obj),revisions:{}}));
    expect(JSON.parse(api.compactSnapshots(slots)[key])).toEqual(data);
  }
});
test('income, upgrades, absence, equipment loss, collection and return',()=>{
  const data={ [id(today)]:2,[id(today+1)]:2,[id(today+2)]:2 };
  expect(game.replay(data,'ja',today+2)).toMatchObject({streak:3,party:3,income:66});
  for(let d=0;d<32;d++)data[id(today+d)]=100;
  const full=game.replay(data,'ja',today+31);
  expect(full).toMatchObject({level:10,progress:9,fee:630});
  expect(full.catalog.size).toBe(90);
  const absent=game.replay(data,'ja',today+34);
  expect(absent.party).toBe(0);
  expect(absent.cash).toBe(full.cash-3*630);
  expect(absent.gear).toEqual(full.gear);
  data[id(today+400)]=1;
  const back=game.replay(data,'ja',today+400);
  expect(back).toMatchObject({level:1,high:10,progress:0,party:1,streak:1});
  expect(back.catalog.size).toBe(90);
});
test('mobile study home opens original controls and keeps the two ledgers separate',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route('**/*.workers.dev/**',route=>route.abort());
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  await expect(page.locator('#launchMain')).toBeInViewport();
  await page.locator('#studyJapanese').click();
  await expect(page.locator('#launchMain')).toHaveText('표현시험 시작 →');
  await expect(page.locator('#village,#townDetails,#troopCount')).toHaveCount(0);
  await expect(page.locator('#openStrategy')).toBeInViewport();
  await page.locator('#summary').click();
  await expect(page.locator('#japaneseCount')).toBeInViewport();
  await page.locator('#backToTown').click();
  await page.locator('#studyEnglish').click();
  await expect(page.locator('#launchMain')).toHaveText('문장시험 시작 →');
  const keys=await page.evaluate(()=>Object.keys(JSON.parse(localStorage.srs_settings_v1)).filter(k=>k.startsWith('civ1:')));
  expect(keys.length).toBe(2);
});

test('mobile navigation keeps the language header and bottom tabs across both languages',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route('**/*.workers.dev/**',route=>route.abort());
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  await expect(page.locator('#launchMain')).toBeInViewport();
  for(const lang of ['English','Japanese']){
    if(lang==='Japanese')await page.locator('#studyJapanese').click();
    const tabs=lang==='English'?['AllCards','AllWords','Add','Settings']:['AllWords','Add','Settings'];
    for(const tab of tabs){
      const button=page.locator('#tab'+tab);
      await button.click();
      await expect(page.locator('#townBanner strong')).toHaveText((await button.textContent()).trim());
      await expect(page.locator('#townBanner')).toBeInViewport();
      await expect(page.locator('.main-tabs')).toHaveCSS('position','fixed');
      await expect(page.locator('#tabQuiz')).toBeInViewport();
      await expect(page.locator('#backToTown')).toBeHidden();
    }
    await page.locator('#tabQuiz').click();
    await expect(page.locator('#townBanner')).toBeHidden();
    await expect(page.locator('#launchMain')).toBeInViewport();
  }
});

test('seven day muster counts attempts per active formation and ages out',()=>{
  for(const [n,strength] of [[0,0],[1,2],[49,2],[50,4],[100,6],[200,8],[350,10]]){
    expect(game.replay({[id(today-7)]:400,[id(today-6)]:n,[id(today)]:0},'ja',today).strength).toBe(strength);
  }
});
test('archived assets remain intact and study works without replay',async({page})=>{
  await page.route('**/*.workers.dev/**',route=>route.abort());
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  await expect(page.locator('#launchMain')).toBeInViewport();
  await expect(page.locator('.unit')).toHaveCount(0);
  const sizes=await page.evaluate(async()=>{
    const urls=['troops','support',...Array.from({length:5},(_,i)=>'field-'+i),...Array.from({length:4},(_,i)=>'regalia-'+i)];
    return Promise.all(urls.map(async name=>{
      const img=new Image();img.src=name+'.webp';await img.decode();
      return [img.naturalWidth,img.naturalHeight];
    }));
  });
  expect(sizes).toEqual([...Array(2).fill([1120,896]),...Array(5).fill([1400,1400]),...Array(4).fill([960,720])]);
  await page.evaluate(()=>{
    MemoryCivilization.replay=()=>{throw Error('legacy game ran on study home')};
    MemoryHome.invalidate();
  });
  for(const width of [320,430]){
    await page.setViewportSize({width,height:740});
    await expect(page.locator('#launchMain')).toBeInViewport();
    await expect(page.locator('#openStrategy')).toBeInViewport();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.locator('#studyJapanese').click();
  await expect(page.locator('#launchMain')).toHaveText('표현시험 시작 →');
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
    await expect(page.locator('#memoryBoot .bootCity')).toHaveCSS('animation-name','none');
    await expect(page.locator('#setupScreen')).toBeHidden();
  }finally{release();}
  await expect(page.locator('#launchMain')).toBeInViewport();
  await expect(page.locator('#memoryBoot')).toHaveCount(0);
});
