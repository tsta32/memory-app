const {test,expect}=require('@playwright/test');
const voiceToken='a'.repeat(64);
const answer='We can finish today.';

async function open(page,{denied=false,transcript='unrelated speech',status=200,wait,responseLimit,
  second=false,ignoreAbort=false,assessmentError}={}){
  let requests=0;
  await page.addInitScript(({answer,second,ignoreAbort})=>{
    localStorage.setItem('srs_cards_v2',JSON.stringify({cards:[
      {id:901,en:answer,ko:'가상 음성 시험',chapterId:9,stage:0,dueAt:1,ngCount:0},
      ...(second?[{id:902,en:'This is another answer.',ko:'두 번째 문제',chapterId:9,stage:0,dueAt:1,ngCount:0}]:[])
    ],nextId:903}));
    localStorage.setItem('srs_chapters_v1',JSON.stringify({chapters:[{id:9,name:'Voice fixture'}],nextId:10}));
    localStorage.setItem('srs_settings_v1',JSON.stringify({volume:0}));
    window.voiceReleased=0;
    if(ignoreAbort){
      const fetcher=window.fetch;
      window.fetch=(url,init)=>String(url).startsWith('https://voice-fixture.invalid')?
        fetcher(url,{...init,signal:undefined}):fetcher(url,init);
    }
  },{answer,second,ignoreAbort});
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
        'Access-Control-Allow-Headers':'Authorization,Content-Type,X-Pronunciation-Reference',
        'Access-Control-Expose-Headers':'Retry-After'};
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
      expect(route.request().headers().authorization).toBe('Bearer '+voiceToken);
      requests++;
      if(wait)await wait(requests);
      if(requests===1&&responseLimit){
        if(responseLimit.retry)headers['Retry-After']=String(responseLimit.retry);
        return route.fulfill({status:429,headers,json:{error:responseLimit.reason}});
      }
      const heard=second?decodeURIComponent(route.request().headers()['x-pronunciation-reference']):transcript;
      return route.fulfill({status:typeof status==='function'?status(requests):status,headers,json:{transcript:heard,assessmentError,assessment:assessmentError?null:{accuracy:61,fluency:90,
        words:[{word:'example',accuracy:60,phonemes:[{symbol:'e',accuracy:60}]},{word:'word',accuracy:90}]}}}).catch(()=>{});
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
  await expect(page.locator('#voiceToken')).toBeVisible();
  await page.locator('#voiceToken').evaluate((input,value)=>{
    input.value=value;
    document.getElementById('voiceMic').click();
  },voiceToken);
}
async function card(page){return page.evaluate(()=>JSON.parse(localStorage.srs_cards_v2).cards[0]);}
async function stop(page){await page.locator('#voiceStop').click();}

test('matches independent transcript and scores pronunciation separately',async({page})=>{
  await open(page,{transcript:answer});await stop(page);
  await expect(page.locator('#voiceScores')).toContainText('발음 정확도 61');
  await expect(page.locator('#voiceScores').locator('h3')).toHaveText('발음');
  await expect(page.locator('#voiceScores .voice-score-word')).toHaveCount(2);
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
    await expect(page.locator('#voiceWrong')).toHaveCSS('background-color','rgb(240, 116, 131)');
    await expect(page.locator('#voiceCorrect')).toHaveCSS('background-color','rgb(183, 232, 106)');
    const left=await page.locator('#voiceWrong').boundingBox(),right=await page.locator('#voiceCorrect').boundingBox();
    expect(left.x).toBeLessThan(right.x);
    expect(Math.abs(left.width-left.height)).toBeLessThan(2);
    expect(Math.abs(right.width-right.height)).toBeLessThan(2);
    await page.locator('#voice'+verdict).evaluate(button=>{button.click();button.click();});
    await expect(page.locator('#progressCount')).toHaveText('1/1');
    expect((await card(page)).ngCount).toBe(verdict==='Wrong'?1:0);
  });
}

for(const fixture of [{denied:true},{status:429},{status:400,message:"녹음 형식"},{status:422,message:"감지되지"},{status:503,message:"HTTP 503"}]){
  test('typing remains available after '+JSON.stringify(fixture),async({page})=>{
    await open(page,fixture);
    if(!fixture.denied)await stop(page);
    await expect(page.locator('#voiceStatus')).toContainText('타이핑');
    if(fixture.message)await expect(page.locator('#voiceStatus')).toContainText(fixture.message);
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

test('consecutive questions accept speech without a 25-second wait',async({page})=>{
  await open(page,{second:true});await stop(page);
  await expect(page.locator('#progressCount')).toHaveText('1/2');
  await expect(page.locator('#answerInput')).toBeEnabled({timeout:7000});
  await page.locator('#voiceMic').click();await stop(page);
  await expect(page.locator('#progressCount')).toHaveText('2/2');
});

test('interval reports remaining time before recording again',async({page})=>{
  await open(page,{responseLimit:{reason:'interval',retry:2}});await stop(page);
  await expect(page.locator('#voiceStatus')).toContainText('초 뒤 다시 녹음');
  await expect(page.locator('#voiceMic')).toBeDisabled();
  await expect(page.locator('#answerInput')).toBeEnabled();
  await expect(page.locator('#voiceMic')).toBeEnabled();
  await page.locator('#voiceMic').click();await stop(page);
  await expect(page.locator('#voiceReview')).toBeVisible();
  expect((await card(page)).stage).toBe(0);
});

test('monthly quota does not show a short cooldown',async({page})=>{
  await open(page,{responseLimit:{reason:'monthly-quota'}});await stop(page);
  await expect(page.locator('#voiceStatus')).toContainText('월간');
  await expect(page.locator('#voiceMic')).toBeEnabled();
  await expect(page.locator('#answerInput')).toBeEnabled();
  expect((await card(page)).stage).toBe(0);
});

for(const action of ['cancel','timeout']){
  test(action+' allows retry, releases audio and ignores a late matching response',async({page})=>{
    let release,started;
    const pending=new Promise(resolve=>{release=resolve;});
    const begun=new Promise(resolve=>{started=resolve;});
    const completed=page.waitForResponse(res=>res.url()==='https://voice-fixture.invalid/assess'&&res.status()===200);
    await open(page,{ignoreAbort:true,transcript:answer,wait:attempt=>{
      if(attempt===1){started();return pending;}
    }});
    const before=await card(page);
    if(action==='timeout')await page.clock.install();
    await stop(page);await begun;
    await expect(page.locator('#voiceCancel')).toBeVisible();
    if(action==='cancel')await page.locator('#voiceCancel').click();
    else await page.clock.fastForward(25001);
    await expect(page.locator('#voiceStatus')).toContainText(action==='cancel'?'취소':'제한시간');
    await expect(page.locator('#voiceAudio')).not.toHaveAttribute('src',/blob:/);
    await expect(page.locator('#answerInput')).toBeEnabled();
    expect(await page.evaluate(()=>window.voiceReleased)).toBe(1);
    release();
    await completed;
    await expect(page.locator('#progressCount')).toHaveText('0/1');
    expect(await card(page)).toEqual(before);
    await page.locator('#voiceMic').click();await stop(page);
    await expect(page.locator('#progressCount')).toHaveText('1/1');
  });
}

test('matching recognition counts once without a pronunciation score after upstream 429',async({page})=>{
  await open(page,{transcript:answer,assessmentError:'upstream-limit'});
  await stop(page);
  await expect(page.locator('#voiceScores')).toContainText('요청이 제한');
  await expect(page.locator('#progressCount')).toHaveText('1/1');
  expect((await card(page)).ngCount).toBe(0);
});

test('recognition mismatch still waits for a verdict after assessment returns 503',async({page})=>{
  await open(page,{assessmentError:'unavailable'});
  const before=await card(page);
  await stop(page);
  await expect(page.locator('#voiceScores')).toContainText('점수를 받지 못했습니다');
  await expect(page.locator('#voiceHeard')).toHaveText('unrelated speech');
  await expect(page.locator('#progressCount')).toHaveText('0/1');
  expect(await card(page)).toEqual(before);
  await page.locator('#voiceCorrect').click();
  await expect(page.locator('#progressCount')).toHaveText('1/1');
  expect((await card(page)).ngCount).toBe(0);
});

test('remembers a verified voice key across reload and prompts again after rejection',async({page})=>{
  await open(page,{status:request=>request===1?200:401});
  await stop(page);
  await expect(page.locator('#voiceReview')).toBeVisible();
  await page.reload();
  await expect(page.locator('#voiceMic')).toBeVisible();
  await expect.poll(async()=>{
    if(await page.locator('#voiceMic').isEnabled())await page.locator('#voiceMic').click();
    return page.locator('#voiceStop').isVisible();
  }).toBe(true);
  await expect(page.locator('#voiceToken')).toBeHidden();
  await stop(page);
  await expect(page.locator('#voiceStatus')).toContainText('인증에 실패');
  await page.locator('#voiceMic').click();
  await expect(page.locator('#voiceToken')).toBeVisible();
});
