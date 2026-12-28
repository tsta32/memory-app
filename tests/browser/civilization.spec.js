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
  await page.locator('#village').click();
  await expect(page.locator('#townDetails')).toContainText('어촌');
  await page.locator('#townDetails button').click();
  await page.locator('#summary').click();
  await expect(page.locator('#japaneseCount')).toBeInViewport();
  await page.locator('#backToTown').click();
  await page.locator('#studyEnglish').click();
  await expect(page.locator('#launchMain')).toHaveText('문장시험 시작 →');
  const keys=await page.evaluate(()=>Object.keys(JSON.parse(localStorage.srs_settings_v1)).filter(k=>k.startsWith('civ1:')));
  expect(keys.length).toBe(2);
});

test('mobile navigation keeps the era header and bottom tabs across both languages',async({page})=>{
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

test('Ink portraits load at native resolution and fit solo and mixed parties',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route('**/*.workers.dev/**',route=>route.abort());
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  const crew=page.locator('#village .crew');
  await expect(crew).toHaveCount(1);
  await expect(crew).toBeInViewport({ratio:1});
  expect((await crew.boundingBox()).height).toBeGreaterThan(345);
  await page.evaluate(()=>{
    const replay=MemoryCivilization.replay;
    MemoryCivilization.replay=(...args)=>({...replay(...args),party:3,
      gear:[[4],[4],[4],[2],[3],[2],[10],[8],[7]]});
    MemoryHome.invalidate();
  });
  await expect(crew).toHaveCount(3);
  await expect(page.locator('.crew-item')).toHaveCount(3);
  for(const width of [320,430]){
    await page.setViewportSize({width,height:740});
    for(let i=0;i<3;i++)await expect(crew.nth(i)).toBeInViewport({ratio:.99});
    await expect(page.locator('#launchMain')).toBeInViewport();
  }
  await crew.nth(1).click({position:{x:28,y:120}});
  await expect(crew.nth(1)).toHaveClass(/place-0/);
  await page.locator('#townName').click();
  await page.locator('#townDetails [data-lead="0"]').click();
  await expect(crew.first()).toHaveClass(/place-0/);
  const readSheets=()=>page.locator('.crew-part').evaluateAll(async nodes=>{
    const urls=new Set(nodes.map(node=>getComputedStyle(node).backgroundImage.slice(5,-2)));
    return Promise.all([...urls].map(async url=>{
      const img=new Image();img.src=url;await img.decode();
      return [img.naturalWidth,img.naturalHeight];
    }));
  });
  expect(await readSheets()).toEqual(Array(3).fill([1440,1536]));
  await page.locator('#studyJapanese').click();
  await expect(crew.first().locator('.crew-part').first()).toHaveAttribute('data-frame','1');
  expect(await readSheets()).toEqual(Array(3).fill([1440,1536]));
});
