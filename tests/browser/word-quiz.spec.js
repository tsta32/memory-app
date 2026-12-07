const {test,expect}=require('@playwright/test');
const {define}=require('../../word-quiz');
const card={id:'id:number:901',en:'We identified the cause and followed up.',ko:'우리는 원인을 파악하고 후속 조치를 했다.'};
const span=(text,part)=>[text.indexOf(part),text.indexOf(part)+part.length];

async function fixture(page,enabled=true,transcript){
  await page.addInitScript(({card})=>{
    if(localStorage.getItem('word_quiz_test_seed'))return;
    localStorage.setItem('word_quiz_test_seed','1');
    localStorage.setItem('srs_cards_v2',JSON.stringify({cards:[
      {...card,id:901,chapterId:9,stage:3,dueAt:1,everAnswered:true,ngCount:7,lastTestedAt:11}
    ],nextId:902}));
    localStorage.setItem('srs_chapters_v1',JSON.stringify({chapters:[{id:9,name:'Word quiz fixture'}],nextId:10}));
    localStorage.setItem('srs_settings_v1',JSON.stringify({volume:0,manualCorrectTotal:5}));
  },{card});
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(transcript&&url.pathname.endsWith('/voice-answer.js')){
      const response=await route.fetch();
      const body=await response.text();
      return route.fulfill({response,body:body+`
        const mountVoice=MemoryVoiceAnswer.mount;
        MemoryVoiceAnswer.mount=(hooks,options)=>mountVoice(hooks,{
          ...options,endpoint:'https://word-voice.invalid',
          capture:async()=>async()=>new Blob(['fixture'],{type:'audio/wav'})
        });`});
    }
    if(url.hostname==='word-voice.invalid'){
      const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST,OPTIONS',
        'Access-Control-Allow-Headers':'Authorization,Content-Type,X-Pronunciation-Reference'};
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
      expect(route.request().headers().authorization).toBe('Bearer '+'a'.repeat(64));
      expect(decodeURIComponent(route.request().headers()['x-pronunciation-reference'])).toBe('followed up');
      return route.fulfill({headers,json:{transcript,assessment:{accuracy:80,fluency:90}}});
    }
    if(url.hostname.endsWith('workers.dev'))return route.abort();
    if(url.hostname.includes('google'))return route.fulfill({body:''});
    if(enabled&&(url.pathname==='/'||url.pathname.endsWith('/index.html'))){
      const response=await route.fetch();
      return route.fulfill({response,body:(await response.text()).replace('data-word-quiz="off"','data-word-quiz="enabled"')});
    }
    return route.continue();
  });
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  await expect(page.locator('#chapterSelectList')).toContainText('Word quiz fixture');
}
async function importRange(page,target,translation){
  const entry=await define(card,{en:span(card.en,target),ko:span(card.ko,translation)});
  await page.locator('#manageWordBtn').click();
  await page.locator('#wordQuizImport').setInputFiles({name:'synthetic.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({kind:'memory-app-word-quiz-range-candidates',version:1,entries:[entry]}))});
  await expect(page.locator('#wordQuizStatus')).toContainText('범위 1개');
  await page.locator('#wordQuizClose').click();
  return entry;
}
async function stored(page){
  return page.evaluate(()=>({cards:localStorage.getItem('srs_cards_v2'),
    history:localStorage.getItem('srs_error_history_v1'),settings:JSON.parse(localStorage.getItem('srs_settings_v1'))}));
}
function attempts(state){
  return Object.entries(state.settings).filter(([key])=>key.startsWith('wordQuiz.v1:attempt:')).map(([,value])=>value);
}

test('production HTML enables word quiz and leaves the sentence quiz available',async({page})=>{
  await fixture(page,false);
  await expect(page.locator('#startWordBtn')).toBeVisible();
  await expect(page.locator('#startBtn')).toBeEnabled();
});

for(const viewport of [{width:390,height:844},{width:1366,height:768}]){
  test('word attempt uses the original answer and keeps sentence schedules at '+viewport.width,async({page})=>{
    await page.setViewportSize(viewport);
    await page.emulateMedia({colorScheme:viewport.width===390?'dark':'light'});
    await fixture(page);
    await importRange(page,'followed up','후속 조치를 했다');
    const before=await stored(page);
    await page.locator('#startWordBtn').click();
    await expect(page.locator('#wordQuizEnglish')).toHaveText('We identified the cause and ________.');
    await expect(page.locator('#wordQuizKorean .word-quiz-highlight')).toHaveText('후속 조치를 했다');
    await expect(page.locator('.word-quiz-highlight')).toHaveCSS('color','rgb(112, 224, 212)');
    await page.locator('#wordQuizInput').evaluate((field,value)=>{field.value=value;},'follow up');
    await page.locator('#wordQuizCheck').click();
    await expect(page.locator('#wordQuizEnglish')).toHaveText(card.en);
    expect(attempts(await stored(page))).toHaveLength(0);
    await page.locator('#wordQuizManual').click();
    await expect(page.locator('#wordQuizStatus')).toHaveText('단어시험을 마쳤습니다.');
    const after=await stored(page);
    expect(attempts(after)).toHaveLength(1);
    expect(attempts(after)[0].verdict).toBe('manual');
    expect(after.cards).toBe(before.cards);
    expect(after.history).toBe(before.history);
    expect(after.settings.manualCorrectTotal).toBe(5);
  });
}

test('manual range edit retires the original and delete stops future questions',async({page})=>{
  await fixture(page);
  const entry=await importRange(page,'followed up','후속 조치를 했다');
  await page.locator('#manageWordBtn').click();
  await page.getByRole('button',{name:'선택 범위 수정'}).click();
  await expect(page.locator('#wordQuizSave')).toHaveText('새 범위로 교체');
  await page.locator('#wordQuizSourceEn').evaluate(el=>el.setSelectionRange(3,13));
  await page.locator('#wordQuizSourceKo').evaluate(el=>{
    const from=el.value.indexOf('파악하고');el.setSelectionRange(from,from+4);
  });
  await page.locator('#wordQuizSave').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('교체');
  expect((await stored(page)).settings['wordQuiz.v1:retire:'+entry.id]).toBe(true);
  await page.getByRole('button',{name:'삭제',exact:true}).click();
  await page.locator('#wordQuizClose').click();
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('출제할 단어 범위가 없습니다');
});


test('confirmed misses produce a word-only two-stage retest',async({page})=>{
  await fixture(page);
  await importRange(page,'identified','파악하고');
  await page.locator('#startWordBtn').click();
  await page.locator('#wordQuizInput').evaluate((field,value)=>{field.value=value;},'find');
  await page.locator('#wordQuizCheck').click();
  await page.locator('#wordQuizWrong').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('1단계');
  await expect(page.locator('#wordQuizEnglish .word-quiz-blank')).toHaveText('i_________');
  await expect(page.locator('#wordQuizClue')).toHaveCount(0);
  await page.locator('#wordQuizInput').evaluate((field,value)=>{field.value=value;},'identified');
  await page.locator('#wordQuizCheck').click();
  await page.locator('#wordQuizNext').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('2단계');
  await expect(page.locator('#wordQuizEnglish .word-quiz-blank')).toHaveText('________');
  await page.locator('#wordQuizInput').evaluate((field,value)=>{field.value=value;},'identified');
  await page.locator('#wordQuizCheck').click();
  await page.locator('#wordQuizNext').click();
  await expect(page.locator('#wordQuizStatus')).toHaveText('단어시험을 마쳤습니다.');
  expect(attempts(await stored(page)).map(a=>[a.verdict,a.retest])).toEqual([['wrong',0],['correct',1],['correct',2]]);
});

test('backup includes the word journal and legacy restore retains disjoint word records',async({page,browser})=>{
  await fixture(page);
  await importRange(page,'identified','파악하고');
  await page.locator('#startWordBtn').click();
  await page.locator('#wordQuizInput').evaluate((field,value)=>{field.value=value;},'identified');
  await page.locator('#wordQuizCheck').click();
  await expect(page.locator('#wordQuizStatus')).toHaveText('단어시험을 마쳤습니다.');
  await page.locator('#wordQuizDoneBack').click();
  await page.locator('#tabSettings').click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#backupBtn').click()]);
  const path=await download.path();
  const context=await browser.newContext({serviceWorkers:'block'});
  try{
    const receiver=await context.newPage();
    await fixture(receiver);
    const own=await importRange(receiver,'followed up','후속 조치를 했다');
    await receiver.locator('#tabSettings').click();
    receiver.once('dialog',dialog=>dialog.accept());
    await receiver.locator('#restoreFile').setInputFiles(path);
    await expect(receiver.locator('#memory-sync-local')).toBeVisible();
    await receiver.locator('#memory-sync-local').click();
    await expect(receiver.locator('#startWordBtn')).toBeVisible();
    const after=await stored(receiver);
    expect(after.settings['wordQuiz.v1:definition:'+own.id]).toBeTruthy();
    expect(attempts(after).map(record=>record.verdict)).toEqual(['correct']);
    expect(after.settings.manualCorrectTotal).toBe(5);
    expect(JSON.parse(after.cards).cards[0].stage).toBe(3);
  }finally{await context.close();}
});


test('a source edit from a second tab cannot record an earlier range attempt',async({page})=>{
  await fixture(page);
  await importRange(page,'identified','파악하고');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizEnglish')).toContainText('________');
  await page.evaluate(()=>{
    const value=JSON.parse(localStorage.srs_cards_v2);
    value.cards[0].en='The source was changed in another tab.';
    localStorage.setItem('srs_cards_v2',JSON.stringify(value));
  });
  await page.locator('#wordQuizInput').evaluate((field,value)=>{field.value=value;},'identified');
  await page.locator('#wordQuizCheck').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('기록하지 않았습니다');
  expect(attempts(await stored(page))).toHaveLength(0);
});

for(const transcript of ['“followed up!”','follow up']){
  test('word voice grades the blank and records only its verdict: '+transcript,async({page})=>{
    await fixture(page,true,transcript);
    await importRange(page,'followed up','후속 조치를 했다');
    const before=await stored(page);
    await page.evaluate(()=>localStorage.setItem('memory-app.voice-token:https://word-voice.invalid','a'.repeat(64)));
    await page.locator('#startWordBtn').click();
    await page.locator('#word-voiceMic').click();
    await expect(page.locator('#word-voiceToken')).toBeHidden();
    await page.locator('#word-voiceStop').click();
    await expect(page.locator('#word-voiceScores')).toContainText('발음 정확도 80');
    if(transcript==='follow up'){
      await expect(page.locator('#word-voiceHeard')).toHaveText('follow up');
      expect(attempts(await stored(page))).toHaveLength(0);
      await page.locator('#word-voiceCorrect').click();
    }
    await expect(page.locator('#wordQuizStatus')).toHaveText('단어시험을 마쳤습니다.');
    await expect(page.locator('#wordQuizDoneTitle')).toHaveText('세션 완료');
    await expect(page.locator('#wordQuizDoneList')).toContainText('followed up');
    await expect(page.locator('#wordQuizDoneCount')).toHaveText('1');
    const after=await stored(page);
    expect(attempts(after).map(event=>event.verdict)).toEqual([transcript==='“followed up!”'?'correct':'manual']);
    expect(after.cards).toBe(before.cards);
    expect(after.history).toBe(before.history);
    expect(after.settings.manualCorrectTotal).toBe(5);
  });
}

test('reimport skips equivalent ranges without changing existing records',async({page})=>{
  await fixture(page);
  await importRange(page,'identified','파악하고');
  const before=await stored(page);
  const duplicate=await define(card,{en:span(card.en,'identified'),ko:span(card.ko,'파악하고')});
  await page.locator('#manageWordBtn').click();
  await page.locator('#wordQuizImport').setInputFiles({name:'duplicate.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({kind:'memory-app-word-quiz-range-candidates',version:1,entries:[duplicate]}))});
  await expect(page.locator('#wordQuizStatus')).toContainText('중복 1개');
  expect(await stored(page)).toEqual(before);
});

test('word quiz uses a full-screen card and advances typed answers automatically',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await fixture(page);
  await importRange(page,'identified','파악하고');
  await importRange(page,'followed up','후속 조치를 했다');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizDialog')).toHaveCSS('width','390px');
  await expect(page.locator('#wordQuizEnglish')).toHaveText('We ________ the cause and followed up.');
  await page.locator('#wordQuizInput').evaluate(input=>{input.value='identified';});
  await page.locator('#wordQuizCheck').click();
  await expect(page.locator('#wordQuizEnglish')).toHaveText('We identified the cause and ________.');
  await expect(page.locator('#wordQuizProgress')).toHaveText('1/2');
  await expect(page.locator('#wordQuizInput')).toHaveValue('');
});

test('due-only review skips fresh and future targets and accepts punctuation in a typed answer',async({page})=>{
  await fixture(page);
  const target=await importRange(page,'followed up','후속 조치를 했다');
  await importRange(page,'identified','파악하고');
  await page.locator('#startWordReviewBtn').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('복습할 단어가 없습니다');
  await page.locator('#wordQuizClose').click();
  await page.evaluate(target=>{
    const settings=JSON.parse(localStorage.getItem('srs_settings_v1'));
    settings['wordQuiz.v1:attempt:'+crypto.randomUUID()]={target:target.id,at:Date.now()-3600000,verdict:'wrong',retest:0};
    localStorage.setItem('srs_settings_v1',JSON.stringify(settings));
  },target);
  await page.locator('#startWordReviewBtn').click();
  await expect(page.locator('#wordQuizEnglish')).toHaveText('We identified the cause and ________.');
  await page.locator('#wordQuizInput').evaluate((field,value)=>{field.value=value;},'“Ｆｏｌｌｏｗｅｄ up!”');
  await page.locator('#wordQuizCheck').click();
  await expect(page.locator('#wordQuizDone')).toBeVisible();
  expect(attempts(await stored(page)).map(a=>a.verdict)).toEqual(['wrong','correct']);
  await page.locator('#wordQuizDoneEdit').click();
  await expect(page.locator('#wordQuizSave')).toHaveText('새 범위로 교체');
  await page.locator('#wordQuizClose').click();
  await expect(page.locator('#wordQuizDone')).toBeVisible();
  await page.locator('#wordQuizDoneBack').click();
  await page.locator('#startWordReviewBtn').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('복습할 단어가 없습니다');
});
