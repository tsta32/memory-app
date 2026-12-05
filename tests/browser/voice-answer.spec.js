const {test,expect}=require('@playwright/test');
const voiceToken='a'.repeat(64);
const answer='We can finish today.';

async function open(page,{denied=false,transcript='unrelated speech',status=200,wait}={}){
  await page.addInitScript(({answer})=>{
    localStorage.setItem('srs_cards_v2',JSON.stringify({cards:[
      {id:901,en:answer,ko:'가상 음성 시험',chapterId:9,stage:0,dueAt:1,ngCount:0}
    ],nextId:902}));
    localStorage.setItem('srs_chapters_v1',JSON.stringify({chapters:[{id:9,name:'Voice fixture'}],nextId:10}));
    localStorage.setItem('srs_settings_v1',JSON.stringify({volume:0}));
    window.voiceReleased=0;
  },{answer});
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.pathname.endsWith('/voice-answer.js')){
      const response=await route.fetch();
      const body=await response.text();
      return route.fulfill({response,body:body+`
        const originalMount=MemoryVoiceAnswer.mount;
        MemoryVoiceAnswer.mount=hooks=>originalMount(hooks,{
          endpoint:'https://voice-fixture.invalid',
          capture:async signal=>{
            if(${denied})throw new Error('permission');
            signal.addEventListener('abort',()=>window.voiceReleased++,{once:true});
            return async()=>new Blob(['fixture'],{type:'audio/wav'});
          }
        });`});
    }
    if(url.origin==='https://voice-fixture.invalid'){
      const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST,OPTIONS',
        'Access-Control-Allow-Headers':'Authorization,Content-Type,X-Pronunciation-Reference'};
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
      expect(route.request().headers().authorization).toBe('Bearer '+voiceToken);
      if(wait)await wait();
      return route.fulfill({status,headers,json:{transcript,assessment:{accuracy:61,fluency:90,
        words:[{word:'example',accuracy:60,phonemes:[{symbol:'e',accuracy:60}]}]}}}).catch(()=>{});
    }
    if(url.hostname.endsWith('workers.dev'))return route.abort();
    if(url.hostname.includes('google'))return route.fulfill({body:''});
    return route.continue();
  });
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  await expect(page.locator('#chapterSelectList')).toContainText('Voice fixture');
  await page.locator('#startBtn').click();
  await expect(page.locator('#answerInput')).toBeFocused();
  await page.locator('#voiceMic').click();
  await page.locator('#voiceToken').fill(voiceToken);
  await page.locator('#voiceMic').click();
}
async function card(page){return page.evaluate(()=>JSON.parse(localStorage.srs_cards_v2).cards[0]);}
async function stop(page){await page.locator('#voiceStop').click();}

test('matches independent transcript and scores pronunciation separately',async({page})=>{
  await open(page,{transcript:answer});await stop(page);
  await expect(page.locator('#voiceScores')).toContainText('발음 정확도 61');
  await expect(page.locator('.voice-low')).toContainText('example');
  await expect(page.locator('#progressCount')).toHaveText('1/1');
  expect((await card(page)).ngCount).toBe(0);
});

for(const verdict of ['Correct','Wrong']){
  test('mismatch waits for explicit '+verdict+' and permits replay and retry',async({page})=>{
    await open(page);const before=await card(page);await stop(page);
    await expect(page.locator('#voiceHeard')).toHaveText('unrelated speech');
    await expect(page.locator('#voiceExpected')).toHaveText(answer);
    await expect(page.locator('#voiceAudio')).toHaveAttribute('src',/^blob:/);
    expect(await card(page)).toEqual(before);
    await page.locator('#voiceRetry').click();await expect(page.locator('#voiceAudio')).not.toHaveAttribute('src',/blob:/);
    expect(await page.evaluate(()=>window.voiceReleased)).toBe(1);
    await stop(page);
    await expect(page.locator('#voiceReview')).toBeVisible();
    await page.locator('#voice'+verdict).evaluate(button=>{button.click();button.click();});
    await expect(page.locator('#progressCount')).toHaveText('1/1');
    expect((await card(page)).ngCount).toBe(verdict==='Wrong'?1:0);
  });
}

for(const fixture of [{denied:true},{status:429},{status:503}]){
  test('typing remains available after '+JSON.stringify(fixture),async({page})=>{
    await open(page,fixture);
    if(!fixture.denied)await stop(page);
    await expect(page.locator('#voiceStatus')).toContainText('타이핑');
    await expect(page.locator('#answerInput')).toBeEnabled();
    expect((await card(page)).ngCount).toBe(0);
  });
}
test('a delayed response cannot commit after the quiz is cancelled',async({page})=>{
  let reply,started;
  const pending=new Promise(resolve=>{reply=resolve;});
  const begun=new Promise(resolve=>{started=resolve;});
  await open(page,{transcript:answer,wait:()=>{started();return pending;}});
  await stop(page);await begun;
  await page.locator('#cancelSessionBtn').click();
  await page.locator('#cancelModalConfirm').click();
  reply();
  await expect(page.locator('#quizScreen')).toBeHidden();
  expect(await page.evaluate(()=>window.voiceReleased)).toBe(1);
  expect((await card(page)).stage).toBe(0);
});
