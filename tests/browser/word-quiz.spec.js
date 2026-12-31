const {openExamOptions}=require('./exam-options');
const {test,expect}=require('@playwright/test');
const {define}=require('../../word-quiz');
const card={id:'id:number:901',en:'We identified the cause and followed up.',ko:'우리는 원인을 파악하고 후속 조치를 했다.'};
const span=(text,part)=>[text.indexOf(part),text.indexOf(part)+part.length];

async function fixture(page,enabled=true,transcript,extra){
  await page.addInitScript(({card,extra})=>{
    if(localStorage.getItem('word_quiz_test_seed'))return;
    localStorage.setItem('word_quiz_test_seed','1');
    const cards=[{...card,id:901,chapterId:9,stage:3,dueAt:1,everAnswered:true,ngCount:7,lastTestedAt:11}];
    if(extra)cards.push({...extra,id:902,chapterId:9,stage:0,dueAt:0,everAnswered:false,ngCount:0});
    localStorage.setItem('srs_cards_v2',JSON.stringify({cards,nextId:extra?903:902}));
    localStorage.setItem('srs_chapters_v1',JSON.stringify({chapters:[{id:9,name:'Word quiz fixture'}],nextId:10}));
    localStorage.setItem('srs_settings_v1',JSON.stringify({volume:0,manualCorrectTotal:5}));
  },{card,extra});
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
async function importRange(page,target,translation,source=card){
  const entry=await define(source,{en:span(source.en,target),ko:span(source.ko,translation)});
  await page.locator('#tabAdd').click();
  await page.locator('#addPane > #manageWordBtn:last-child').click();
  await page.locator('#wordQuizImport').setInputFiles({name:'synthetic.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({kind:'memory-app-word-quiz-range-candidates',version:1,entries:[entry]}))});
  await expect(page.locator('#wordQuizStatus')).toContainText('범위 1개');
  await page.locator('#wordQuizClose').click();
  await page.locator('#tabQuiz').click();
  return entry;
}
async function enterAnswer(page,value){
  const input=page.locator('#wordQuizInput');
  await expect(input).toBeVisible();
  await expect(input).toBeEnabled();
  await input.evaluate((field,answer)=>{field.value=answer;},value);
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
    await expect(page.locator('#wordQuizEnglish')).toHaveText('We identified the cause and ________ __.');
    await expect(page.locator('#wordQuizKorean .word-quiz-highlight')).toHaveText('후속 조치를 했다');
    await expect(page.locator('.word-quiz-highlight')).toHaveCSS('color','rgb(112, 224, 212)');
    await enterAnswer(page,'follow up');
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
  await page.locator('#tabAdd').click();
  await page.locator('#addPane > #manageWordBtn:last-child').click();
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
  await page.locator('#tabQuiz').click();
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('출제할 단어 범위가 없습니다');
});


test('word list range shortcut selects the exact target and source, without writing until save',async({page})=>{
  const second={id:'id:number:902',en:'We checked the board and measured the voltage.',ko:'기판을 확인하고 전압을 측정했다.'};
  await fixture(page,true,undefined,second);
  const first=await importRange(page,'identified','파악하고');
  const other=await importRange(page,'checked','확인하고',second);
  const target=await importRange(page,'measured','측정했다',second);
  const before=await stored(page);
  await page.locator('#tabAllWords').click();
  const row=page.locator('#allWordsList .fc-row').filter({has:page.locator('.fc-en',{hasText:'measured'})});
  await row.getByRole('button',{name:'출제 범위 편집'}).click();
  await expect(page.locator('#wordQuizSource')).toHaveValue(second.id);
  await expect(page.locator('#wordQuizSourceEn')).toHaveValue(second.en);
  await expect(page.locator('#wordQuizSourceKo')).toHaveValue(second.ko);
  await expect(page.locator('#wordQuizSave')).toHaveText('새 범위로 교체');
  expect(await page.locator('#wordQuizSourceEn').evaluate(el=>[el.selectionStart,el.selectionEnd])).toEqual(target.en);
  expect(await page.locator('#wordQuizSourceKo').evaluate(el=>[el.selectionStart,el.selectionEnd])).toEqual(target.ko);
  expect(await stored(page)).toEqual(before);
  await page.locator('#wordQuizClose').click();
  expect(await stored(page)).toEqual(before);
  await row.getByRole('button',{name:'출제 범위 편집'}).click();
  await page.locator('#wordQuizSourceEn').evaluate((el,range)=>el.setSelectionRange(...range),span(second.en,'the voltage'));
  await page.locator('#wordQuizSourceKo').evaluate((el,range)=>el.setSelectionRange(...range),span(second.ko,'전압을'));
  await page.locator('#wordQuizSave').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('교체');
  const after=await stored(page);
  expect(after.settings['wordQuiz.v1:retire:'+target.id]).toBe(true);
  expect(after.settings['wordQuiz.v1:retire:'+first.id]).toBeUndefined();
  expect(after.settings['wordQuiz.v1:retire:'+other.id]).toBeUndefined();
  expect(after.cards).toBe(before.cards);
  await page.locator('#wordQuizClose').click();
  await expect(row).toHaveCount(0);
  await expect(page.locator('#allWordsList .fc-row').filter({has:page.locator('.fc-en',{hasText:'the voltage'})})).toHaveCount(1);
});

test('confirmed misses produce a word-only two-stage retest',async({page})=>{
  await fixture(page);
  await importRange(page,'followed up','후속 조치를 했다');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizEnglish .word-quiz-blank')).toHaveText('________ __');
  await enterAnswer(page,'find');
  await page.locator('#wordQuizCheck').click();
  await page.locator('#wordQuizWrong').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('1단계');
  await expect(page.locator('#wordQuizEnglish .word-quiz-blank')).toHaveText('________ __');
  await expect(page.locator('#wordQuizClue')).toHaveCount(0);
  await enterAnswer(page,'followed up');
  await page.locator('#wordQuizCheck').click();
  await page.locator('#wordQuizNext').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('2단계');
  await expect(page.locator('#wordQuizEnglish .word-quiz-blank')).toHaveText('________ __');
  await enterAnswer(page,'followed up');
  await page.locator('#wordQuizCheck').click();
  await page.locator('#wordQuizNext').click();
  await expect(page.locator('#wordQuizStatus')).toHaveText('단어시험을 마쳤습니다.');
  expect(attempts(await stored(page)).map(a=>[a.verdict,a.retest])).toEqual([['wrong',0],['correct',1],['correct',2]]);
});

test('backup includes the word journal and legacy restore retains disjoint word records',async({page,browser})=>{
  await fixture(page);
  const saved=await importRange(page,'identified','파악하고');
  await page.locator('#startWordBtn').click();
  await enterAnswer(page,'identified');
  await page.locator('#wordQuizCheck').click();
  await expect(page.locator('#wordQuizStatus')).toHaveText('단어시험을 마쳤습니다.');
  await page.locator('#wordQuizDoneList').getByRole('button',{name:'즐겨찾기'}).click();
  await page.locator('#wordQuizDoneBack').click();
  await page.locator('#tabSettings').click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#backupBtn').click()]);
  const path=await download.path();
  const context=await browser.newContext({serviceWorkers:'block'});
  try{
    const receiver=await context.newPage();
    await fixture(receiver);
    const own=await importRange(receiver,'followed up','후속 조치를 했다');
    await receiver.locator('#tabAllWords').click();
    await receiver.locator('#allWordsList').getByLabel('중요도').selectOption('important');
    await receiver.locator('#tabSettings').click();
    const before=await stored(receiver);
    await receiver.evaluate(()=>{
      const original=MemoryStorageCapacity.local;
      MemoryStorageCapacity.local=()=>{MemoryStorageCapacity.local=original;return {remaining:0};};
    });
    receiver.once('dialog',dialog=>dialog.accept());
    await receiver.locator('#restoreFile').setInputFiles(path);
    await expect(receiver.locator('#backupStatus')).toContainText('저장 공간이 부족합니다');
    expect(await stored(receiver)).toEqual(before);
    await receiver.locator('#restoreFile').setInputFiles([]);
    receiver.once('dialog',dialog=>dialog.accept());
    await receiver.locator('#restoreFile').setInputFiles(path);
    await expect(receiver.locator('#memory-sync-local')).toBeVisible();
    await receiver.locator('#memory-sync-local').click();
    await expect(receiver.locator('#startWordBtn')).toBeVisible();
    const after=await stored(receiver);
    expect(after.settings['wordQuiz.v1:definition:'+own.id]).toBeTruthy();
    // Upgrading a legacy profile, restoring and restarting must preserve both
    // the learner's old manual count and exactly one credited word answer.
    expect(after.settings.manualCorrectTotal).toBe(5);
    const scores=Object.entries(after.settings).filter(([name])=>name.startsWith('civ1:en:'));
    expect(scores.reduce((sum,[,n])=>sum+n,0)).toBe(1);
    expect(scores.some(([,n])=>n===0)).toBe(true);
    expect(attempts(after).map(record=>record.verdict)).toEqual(['correct']);
    expect(after.settings.manualCorrectTotal).toBe(5);
    const {records,preferences}=require('../../word-quiz');
    const prefs=preferences(records(after.settings).management);
    expect(prefs.get(saved.id)).toEqual({favorite:true});
    expect(prefs.get(own.id)).toEqual({priority:'important'});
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
  await enterAnswer(page,'identified');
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
  await page.locator('#tabAdd').click();
  await page.locator('#addPane > #manageWordBtn:last-child').click();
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
  await expect(page.locator('#wordQuizEnglish')).toHaveText('We __________ the cause and followed up.');
  await page.locator('#wordQuizInput').evaluate(input=>{input.value='identified';});
  await page.locator('#wordQuizCheck').click();
  await expect(page.locator('#wordQuizEnglish')).toHaveText('We identified the cause and ________ __.');
  await expect(page.locator('#wordQuizProgress')).toHaveText('1/2');
  await expect(page.locator('#wordQuizInput')).toHaveValue('');
});

test('due-only review skips fresh and future targets and accepts punctuation in a typed answer',async({page})=>{
  await fixture(page);
  const target=await importRange(page,'followed up','후속 조치를 했다');
  await importRange(page,'identified','파악하고');
  await openExamOptions(page);
  await page.locator('#enStudyMode').selectOption('due');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('복습할 단어가 없습니다');
  await page.locator('#wordQuizClose').click();
  await page.evaluate(target=>{
    const settings=JSON.parse(localStorage.getItem('srs_settings_v1'));
    settings['wordQuiz.v1:attempt:'+crypto.randomUUID()]={target:target.id,at:Date.now()-3600000,verdict:'wrong',retest:0};
    localStorage.setItem('srs_settings_v1',JSON.stringify(settings));
  },target);
  await openExamOptions(page);
  await page.locator('#enStudyMode').selectOption('due');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizEnglish')).toHaveText('We identified the cause and ________ __.');
  await enterAnswer(page,'“Ｆｏｌｌｏｗｅｄ up!”');
  await page.locator('#wordQuizCheck').click();
  await expect(page.locator('#wordQuizDone')).toBeVisible();
  expect(attempts(await stored(page)).map(a=>a.verdict)).toEqual(['wrong','correct']);
  const row=page.locator('#wordQuizDoneList .quiz-done-row');
  await expect(row.locator('.fc-en')).toHaveText('followed up');
  await expect(row.locator('.fc-ko')).toHaveText('후속 조치를 했다');
  await expect(row.locator('.word-source [lang=en]')).toHaveText(card.en);
  await expect(page.locator('#wordQuizDone').getByRole('button',{name:/편집/})).toHaveCount(0);
  await page.locator('#wordQuizDoneBack').click();
  await openExamOptions(page);
  await page.locator('#enStudyMode').selectOption('due');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('복습할 단어가 없습니다');
});

test('word management drives quiz scope and review without altering its source card',async({page})=>{
  await fixture(page);
  await importRange(page,'identified','파악하고');
  await importRange(page,'followed up','후속 조치를 했다');
  const before=await stored(page);
  await page.getByRole('button',{name:'템플릿 단어',exact:true}).click();
  const rows=page.locator('#allWordsList .fc-row');
  await expect(rows).toHaveCount(2);
  const row=rows.filter({has:page.locator('.fc-en',{hasText:'followed up'})});
  await expect(row.locator('.word-source [lang=en]')).toHaveText(card.en);
  await row.getByLabel('중요도').selectOption('essential');
  await row.getByRole('button',{name:'즐겨찾기'}).click();
  await expect(row.getByRole('button',{name:'즐겨찾기'})).toHaveAttribute('aria-pressed','true');
  await page.locator('#tabQuiz').click();
  await openExamOptions(page);
  await page.locator('#quizPriorityMode').selectOption('essential');
  await page.locator('summary').filter({hasText:'추가 옵션'}).click();
  await openExamOptions(page);
  await page.locator('#bmFilterCheck').check();
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizEnglish')).toHaveText('We identified the cause and ________ __.');
  await page.locator('#wordQuizClose').click();
  await openExamOptions(page);
  await page.locator('#quizPriorityMode').selectOption('all');
  await openExamOptions(page);
  await page.locator('#bmFilterCheck').uncheck();
  await page.locator('#tabAllWords').click();
  await row.getByRole('button',{name:'복습 스케줄 설정'}).click();
  await page.locator('#scheduleSelect').selectOption('2');
  await page.locator('#scheduleConfirm').click();
  await expect(row.locator('.due-tag:not(.ng-badge)')).toContainText('Lv2');
  await page.locator('#filterWordFavorites').click();
  await expect(rows).toHaveCount(1);
  expect((await stored(page)).cards).toBe(before.cards);
  await page.locator('#tabQuiz').click();
  await openExamOptions(page);
  await page.locator('#enStudyMode').selectOption('due');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('복습할 단어가 없습니다');
  await page.locator('#wordQuizClose').click();
  await openExamOptions(page);
  await page.locator('#enStudyMode').selectOption('normal');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizEnglish')).toHaveText('We __________ the cause and followed up.');
});

test('blank answer follows manual verdict and a missed word can be favorited',async({page})=>{
  await fixture(page);
  await importRange(page,'identified','파악하고');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizEnglish')).toHaveText('We __________ the cause and followed up.');
  await page.locator('#wordQuizCheck').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('입력 없음');
  await expect(page.locator('#wordQuizManual')).toBeVisible();
  expect(attempts(await stored(page))).toHaveLength(0);
  await page.locator('#wordQuizWrong').click();
  for(const stage of [1,2]){
    await expect(page.locator('#wordQuizStatus')).toContainText('오답 재출제 · '+stage);
    await page.locator('#wordQuizCheck').click();
    await page.locator('#wordQuizSkip').click();
  }
  const missed=page.locator('#wordQuizDoneMissedList').getByRole('button',{name:'즐겨찾기'});
  await missed.click();
  await expect(page.locator('#wordQuizDoneList').getByRole('button',{name:'즐겨찾기'})).toHaveAttribute('aria-pressed','true');
  expect(attempts(await stored(page)).map(a=>a.verdict)).toEqual(['wrong']);
});

test('a word preference cannot bypass the storage capacity check',async({page})=>{
  await fixture(page);
  await importRange(page,'identified','파악하고');
  await page.locator('#tabAllWords').click();
  const favorite=page.locator('#allWordsList').getByRole('button',{name:'즐겨찾기'});
  await expect(favorite).toBeVisible();
  const before=await stored(page);
  await page.evaluate(()=>{MemoryStorageCapacity.local=()=>({remaining:0});});
  await favorite.click();
  await expect(page.locator('#allWordsStatus')).toContainText('저장 공간이 부족합니다');
  await expect(favorite).toHaveAttribute('aria-pressed','false');
  expect(await stored(page)).toEqual(before);
});


test('question overlays preserve the word exam and share saved history by source sentence',async({page})=>{
  const other={id:'id:number:902',en:'Please check again.',ko:'다시 확인해 주세요.'};
  await fixture(page,true,undefined,other);
  await importRange(page,'identified','파악하고');
  await importRange(page,'followed up','후속 조치를 했다');
  await importRange(page,'check','확인해',other);
  const requests=[];
  await page.route('https://lively-wave-a149.tsta32.workers.dev/**',route=>{
    const payload=route.request().postDataJSON();
    requests.push(payload);
    const text=payload.max_tokens===300?JSON.stringify({question:'표현의 뜻'}):'이 문맥에서는 파악했다는 뜻입니다.';
    return route.fulfill({json:{content:[{text}]}});
  });
  await openExamOptions(page);
  await page.locator('#customCountInput').fill('1');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizEnglish')).toHaveText('We __________ the cause and followed up.');
  await enterAnswer(page,'identify');
  await page.locator('#wordQuizCheck').click();
  await page.locator('#wordQuizQuestions').getByTitle('질문하기').click();
  await expect(page.locator('#wordQuestionOverlay')).toBeVisible();
  await expect(page.locator('#askInput')).toBeFocused();
  expect(requests).toHaveLength(0);
  await page.locator('#askInput').fill('이 표현의 뜻은 무엇인가요?');
  await page.locator('#askSendBtn').click();
  await expect(page.locator('#askAnswer')).toContainText('파악했다는 뜻');
  expect(requests[0].messages[0].content).toContain('영어 표현: identified');
  expect(requests[0].messages[0].content).toContain(card.en);
  expect(requests[0].messages[0].content).toContain(card.ko);
  await page.locator('#askSaveBtn').click();
  await expect(page.locator('#askSaveBtn')).toContainText('저장됨');
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('srs_notes_v1')));
  expect(Object.keys(saved)).toEqual(['901']);
  expect(saved[901][0]).toMatchObject({cardEn:card.en,cardKo:card.ko,turns:1});
  await page.locator('#askModalClose').click();
  await expect(page.locator('#wordQuizDialog')).toBeVisible();
  await expect(page.locator('#wordQuizInput')).toHaveValue('identify');
  await expect(page.locator('#wordQuizManual')).toBeVisible();
  await expect(page.locator('#wordQuizProgress')).toHaveText('0/1');
  await page.locator('#wordQuizManual').click();

  const result=page.locator('#wordQuizDoneList .quiz-done-row');
  await result.getByTitle('질문하기').click();
  await expect(page.locator('#askCardPreview')).toContainText('identified');
  await page.keyboard.press('Escape');
  await expect(page.locator('#wordQuestionOverlay')).toBeHidden();
  await expect(page.locator('#wordQuizDone')).toBeVisible();
  await result.getByTitle('질문 이력').click();
  await expect(page.locator('#notesList')).toContainText('표현의 뜻');
  await page.locator('#notesModalClose').click();
  await page.locator('#wordQuizDoneBack').click();

  await page.locator('#tabAllWords').click();
  const rows=page.locator('#allWordsList .fc-row');
  await expect(rows).toHaveCount(3);
  await page.locator('#filterWordNotes').click();
  await expect(rows.locator('.fc-en')).toHaveText(['followed up','identified']);
  const sibling=rows.first();
  await sibling.getByTitle('질문하기').click();
  await expect(page.locator('#askCardPreview')).toContainText('영어 표현: followed up');
  await page.locator('#askModalClose2').click();
  await sibling.getByTitle('질문 이력').click();
  await expect(page.locator('#notesList')).toContainText('표현의 뜻');
  await page.locator('#notesModalClose').click();
  await page.locator('#tabAllCards').click();
  await page.locator('#allCardsList .fc-row').filter({hasText:card.en}).getByTitle('질문 이력').click();
  await expect(page.locator('#notesList')).toContainText('표현의 뜻');
  expect(requests).toHaveLength(2);
});

test('word list can sort by its own attempts and mask each displayed field independently',async({page})=>{
  await fixture(page);
  const identified=await importRange(page,'identified','파악하고');
  const cause=await importRange(page,'cause','원인을');
  await importRange(page,'followed up','후속 조치를 했다');
  await page.evaluate(({identified,cause})=>{
    const key='srs_settings_v1',saved=JSON.parse(localStorage.getItem(key));
    const attempts=[[identified.id,1,'wrong',0],[identified.id,2,'wrong',1],[cause.id,3,'correct',0]];
    const changes=attempts.map(([target,at,verdict,retest])=>
      ['attempt',crypto.randomUUID(),{target,at,verdict,retest}]);
    localStorage.setItem(key,JSON.stringify(MemoryWordQuiz.append(saved,changes)));
  },{identified,cause});
  await page.locator('#tabAllWords').click();
  const pane=page.locator('#allWordsPane'), english=pane.locator('.fc-en');
  await expect(english).toHaveText(['followed up','cause','identified']);
  await pane.getByRole('button',{name:'오답순'}).click();
  await expect(english.first()).toHaveText('identified');
  await expect(pane.locator('.fc-row').first()).toContainText('누적 오답 2회');
  await expect(pane.locator('.fc-row').filter({has:page.locator('.fc-ko',{hasText:'후속 조치를 했다'})})).toContainText('누적 오답 0회');
  await pane.getByRole('button',{name:'최근 테스트순'}).click();
  await expect(english).toHaveText(['cause','identified','followed up']);
  await pane.getByRole('button',{name:'알파벳순'}).click();
  await expect(english).toHaveText(['cause','followed up','identified']);
  await pane.getByRole('button',{name:'역순'}).click();
  await expect(english).toHaveText(['identified','followed up','cause']);
  await pane.getByRole('button',{name:'랜덤'}).click();
  await expect(pane.getByRole('button',{name:'랜덤'})).toHaveAttribute('aria-pressed','true');
  await expect(english).toHaveCount(3);
  expect((await english.allTextContents()).sort()).toEqual(['cause','followed up','identified']);
  await pane.getByRole('searchbox').fill('followed up');
  const row=pane.locator('.fc-row'),caption=row.locator('.word-source');
  await expect(row).toHaveCount(1);
  await pane.getByRole('button',{name:'영어 표현',exact:true}).click();
  await expect(row.locator('.fc-en')).toHaveCount(0);
  await expect(caption.locator('[lang=en]')).toHaveText('We identified the cause and ….');
  await expect(row.locator('.fc-ko')).toHaveText('후속 조치를 했다');
  await pane.getByRole('button',{name:'한국어 뜻',exact:true}).click();
  await expect(row.locator('.fc-ko')).toHaveCount(0);
  await expect(caption.locator('[lang=ko]')).toHaveText('우리는 원인을 파악하고 ….');
  await pane.getByRole('button',{name:'영어 원문',exact:true}).click();
  await expect(caption.locator('[lang=en]')).toHaveCount(0);
  await expect(caption.locator('[lang=ko]')).toBeVisible();
  await pane.getByRole('button',{name:'원문 한국어 해석',exact:true}).click();
  await expect(caption).toHaveCount(0);
  await pane.getByRole('button',{name:'영어 표현',exact:true}).click();
  await expect(row.locator('.fc-en')).toHaveText('followed up');
  await expect(caption).toHaveCount(0);
  await pane.getByRole('button',{name:'한국어 뜻',exact:true}).click();
  await expect(row.locator('.fc-ko')).toHaveText('후속 조치를 했다');
  await pane.getByRole('button',{name:'영어 원문',exact:true}).click();
  await expect(caption.locator('[lang=en]')).toHaveText(card.en);
  await expect(caption.locator('[lang=ko]')).toHaveCount(0);
});

test('word grades combine filters and keep regular, review and selected sessions separate',async({page})=>{
  const source={id:'id:number:902',en:'Check the output voltage and follow up.',ko:'출력 전압을 확인하고 후속 조치를 하세요.'};
  await fixture(page,true,undefined,source);
  const technical=await importRange(page,'output voltage','출력 전압',source);
  const general=await importRange(page,'follow up','후속 조치를 하세요',source);
  await importRange(page,'identified','파악하고');
  await page.evaluate(({technical,general})=>{
    const key='srs_settings_v1',at=Date.now()-3600000;
    const changes=[technical,general].map(({id})=>['attempt',crypto.randomUUID(),{target:id,at,verdict:'wrong',retest:0}]);
    changes.push(['manage',crypto.randomUUID(),{target:general.id,at,field:'priority',value:'essential'}]);
    localStorage.setItem(key,JSON.stringify(MemoryWordQuiz.append(JSON.parse(localStorage.getItem(key)),changes)));
  },{technical,general});
  await openExamOptions(page);
  await page.locator('#quizPriorityMode').selectOption('essential');
  for(const mode of ['normal','due']){
    await openExamOptions(page);
    await page.locator('#enStudyMode').selectOption(mode);
    await page.locator('#startWordBtn').click();
    await expect(page.locator('#wordQuizEnglish')).toHaveText('Check the output voltage and ______ __.');
    await page.locator('#wordQuizClose').click();
  }
  await page.locator('#tabAllWords').click();
  const pane=page.locator('#allWordsPane'),rows=pane.locator('.fc-row');
  await expect(rows).toHaveCount(3);
  const tech=rows.filter({has:page.locator('.fc-en',{hasText:'output voltage'})});
  await expect(tech.getByLabel('중요도')).toHaveValue('work');
  await expect(tech.locator('.due-tag:not(.ng-badge)')).toHaveText(/Lv0 · .*지금 복습/);
  await page.locator('#wordGroupFilter').selectOption('general');
  await page.locator('#wordGradeFilter').selectOption('work');
  await expect(rows).toHaveCount(0);
  await page.locator('#wordGradeFilter').selectOption('essential');
  await expect(rows.locator('.fc-en')).toHaveText(['follow up']);
  await page.locator('#selectAllWords').click();
  await expect(rows.getByRole('checkbox')).toBeChecked();
  await page.locator('#deselectAllWords').click();
  await expect(rows.getByRole('checkbox')).not.toBeChecked();
  await page.locator('#selectAllWords').click();
  await page.locator('#wordGroupFilter').selectOption('work');
  await page.locator('#wordGradeFilter').selectOption('work');
  await expect(rows.locator('.fc-en')).toHaveText(['output voltage']);
  await rows.getByRole('checkbox').check();
  await page.locator('#selectedWordQuiz').click();
  await expect(page.locator('#wordQuizTitle')).toHaveText('단어시험 · 비업무');
  await expect(page.locator('#wordQuizEnglish')).toHaveText('Check the output voltage and ______ __.');
  await enterAnswer(page,'follow up');
  await page.locator('#wordQuizCheck').click();
  await expect(page.locator('#wordQuizDoneCount')).toHaveText('1');
  await page.locator('#wordQuizNextGroup').click();
  await expect(page.locator('#wordQuizTitle')).toHaveText('단어시험 · 업무');
  await expect(page.locator('#wordQuizEnglish')).toHaveText('Check the ______ _______ and follow up.');
  await expect(page.locator('#wordQuizProgress')).toHaveText('0/1');
  await page.locator('#wordQuizClose').click();

  await page.locator('#tabQuiz').click();
  await openExamOptions(page);
  await page.locator('#quizPriorityMode').selectOption('essential');
  for(const mode of ['normal','due']){
    await openExamOptions(page);
    await page.locator('#enStudyMode').selectOption(mode);
    await openExamOptions(page);
    await page.locator('#wordQuizGroup').selectOption('general');
    await page.locator('#startWordBtn').click();
    if(mode==='due'){
      await expect(page.locator('#wordQuizStatus')).toContainText('복습할 단어가 없습니다');
    }else{
      // The selected session already scheduled the only essential general card.
      await expect(page.locator('#wordQuizStatus')).toContainText('출제할 단어 범위가 없습니다');
    }
    await page.locator('#wordQuizClose').click();
    await openExamOptions(page);
    await page.locator('#wordQuizGroup').selectOption('work');
    await page.locator('#startWordBtn').click();
    await expect(page.locator('#wordQuizEnglish')).toHaveText('Check the ______ _______ and follow up.');
    await page.locator('#wordQuizClose').click();
  }
});

test('mobile dark word exam keeps a pending verdict when viewing solved questions',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({colorScheme:'dark'});
  await fixture(page);
  await importRange(page,'identified','파악하고');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizEnglish')).toHaveText('We __________ the cause and followed up.');
  const header=page.locator('#wordQuizTitle'),close=page.locator('#wordQuizClose');
  for(const control of [header,close]){
    expect((await control.boundingBox()).y).toBeGreaterThanOrEqual(24);
    const colors=await control.evaluate(node=>{
      const style=getComputedStyle(node);
      return [style.color,style.backgroundColor].map(value=>value.match(/\d+/g).slice(0,3).map(Number));
    });
    const luminance=rgb=>rgb.map(x=>x/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4)
      .reduce((sum,x,i)=>sum+x*[0.2126,0.7152,0.0722][i],0);
    expect((luminance(colors[0])+0.05)/(luminance(colors[1])+0.05)).toBeGreaterThanOrEqual(4.5);
  }
  const favorite=page.locator('#wordQuizQuestions').getByRole('button',{name:'즐겨찾기'});
  await favorite.click();
  await expect(favorite).toHaveAttribute('aria-pressed','true');
  await favorite.click();
  await expect(favorite).toHaveAttribute('aria-pressed','false');
  await page.locator('#wordQuizSolved').click();
  await expect(page.locator('#testStatusContent')).toContainText('아직 답안을 제출한 문제가 없어요');
  await page.locator('#testStatusClose').click();
  await enterAnswer(page,'identify');
  await page.locator('#wordQuizCheck').click();
  await page.locator('#wordQuizSolved').click();
  await expect(page.locator('#testStatusContent')).toContainText('채점 확인 중');
  await expect(page.locator('#testStatusFailAll')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#wordQuizInput')).toHaveValue('identify');
  await expect(page.locator('#wordQuizManual')).toBeVisible();
  expect(attempts(await stored(page))).toHaveLength(0);
});

test('the existing private import applies word grades without changing study or sentence data',async({page})=>{
  await fixture(page);
  const entry=await importRange(page,'identified','파악하고');
  const before=await stored(page);
  const file={name:'grades.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({
    kind:'memory-app-word-quiz-grades',version:1,entries:[{
      id:entry.id,sourceSha256:entry.sourceSha256,priority:null,work:null,grade:'supplementary'
    }]
  }))};
  await page.locator('#tabAdd').click();
  await page.locator('#addPane > #manageWordBtn:last-child').click();
  await page.locator('#wordQuizImport').setInputFiles(file);
  await expect(page.locator('#wordQuizStatus')).toHaveText('검증된 단어 등급을 저장했습니다.');
  await page.locator('#wordQuizImport').setInputFiles(file);
  await expect(page.locator('#wordQuizStatus')).toHaveText('이미 적용된 단어 등급입니다.');
  await page.locator('#wordQuizClose').click();
  await page.locator('#tabAllWords').click();
  await expect(page.locator('#allWordsList').getByLabel('중요도')).toHaveValue('supplementary');
  const after=await stored(page);
  expect(after.cards).toBe(before.cards);
  expect(attempts(after)).toEqual(attempts(before));
});

for(const theme of ['light','dark']){
  test('word exam keyboard focus and verdict buttons work in '+theme,async({page})=>{
    await page.emulateMedia({colorScheme:theme});
    await fixture(page);
    await importRange(page,'identified','파악하고');
    await page.locator('#startWordBtn').click();
    const k=page.keyboard, input=page.locator('#wordQuizInput'), actions=page.locator('#wordQuizQuestions');
    const favorite=actions.getByRole('button',{name:'즐겨찾기'});
    await expect(input).toBeFocused();
    for(const control of [actions.getByTitle('질문 이력'),actions.getByTitle('질문하기'),favorite,page.locator('#wordQuizSolved'),page.locator('#wordQuizClose')]){
      await k.press('Shift+Tab');
      await expect(control).toBeFocused();
    }
    await k.press('Tab');
    await expect(page.locator('#wordQuizSolved')).toBeFocused();
    await k.press('Enter');
    await expect(page.locator('#testStatusContent')).toContainText('아직 답안을 제출한 문제가 없어요');
    await k.press('Escape');
    await expect(page.locator('#wordQuizSolved')).toBeFocused();
    await k.press('Tab');
    await expect(favorite).toBeFocused();
    await k.press('Enter');
    await expect(favorite).toHaveAttribute('aria-pressed','true');
    await enterAnswer(page,'identify');
    await input.focus();
    await k.press('Enter');
    const manual=page.locator('#wordQuizManual'), wrong=page.locator('#wordQuizWrong');
    await expect(manual).toBeFocused();
    await expect(manual).toHaveCSS('background-color','rgb(183, 232, 106)');
    await expect(wrong).toHaveCSS('background-color','rgb(240, 116, 131)');
    const l=await wrong.boundingBox(),r=await manual.boundingBox();
    expect(l.x).toBeLessThan(r.x);
    expect(Math.abs(l.width-l.height)).toBeLessThan(2);
    expect(Math.abs(r.width-r.height)).toBeLessThan(2);
    await k.press('Shift+Tab');
    await expect(wrong).toBeFocused();
    await expect(wrong).toHaveCSS('outline-style','solid');
    await expect(wrong).toHaveCSS('outline-width','3px');
    await k.press('Tab');
    await expect(manual).toBeFocused();
    await k.press('Shift+Tab');
    await k.press('Enter');
    await expect(page.locator('#wordQuizStatus')).toContainText('오답 재출제 · 1단계');
    expect(attempts(await stored(page)).map(record=>record.verdict)).toEqual(['wrong']);
    await enterAnswer(page,'identified');
    await k.press('Enter');
    await expect(page.locator('#wordQuizNext')).toBeFocused();
    await k.press('Enter');
    await expect(page.locator('#wordQuizStatus')).toContainText('오답 재출제 · 2단계');
  });
}

for(const language of ['en','ja'])test('shared correct feedback fires once after the '+language+' verdict commits',async({page})=>{
  await fixture(page);
  if(language==='en')await importRange(page,'followed up','후속 조치를 했다');
  else{
    const jp=require('../../word-quiz').japanese;
    const entry=jp.define({ja:'電話する。',ko:'전화한다.',jaRange:[0,4],koRange:[0,4]});
    await page.evaluate(entry=>{
      const settings=JSON.parse(localStorage.getItem('srs_settings_v1'));
      localStorage.setItem('srs_settings_v1',JSON.stringify(MemoryWordQuiz.japanese.append(settings,[['definition',entry.id,entry]])));
    },entry);
    await page.locator('#studyJapanese').click();
  }
  await page.evaluate(()=>{
    // app.js is an IIFE: observe real Web Audio output and modal SVG rather
    // than replacing nonexistent global functions.
    window.feedbackCalls={tones:[],ok:0,balloons:0};
    const layer=document.getElementById('wordQuizFxLayer');
    new MutationObserver(records=>{
      for(const record of records) for(const node of record.addedNodes){
        if(node.nodeName.toLowerCase()==='text'&&node.textContent==='OK')window.feedbackCalls.ok++;
        if(node.nodeName.toLowerCase()==='g')window.feedbackCalls.balloons++;
      }
    }).observe(layer,{childList:true});
    const proto=(window.AudioContext||window.webkitAudioContext).prototype;
    const oscillator=proto.createOscillator;
    proto.createOscillator=function(){
      const node=oscillator.call(this),start=node.start.bind(node);
      node.start=(...args)=>{
        window.feedbackCalls.tones.push({frequency:node.frequency.value,
          ok:!![...layer.querySelectorAll('text')].find(t=>t.textContent==='OK'),
          inDialog:layer.parentElement.id==='wordQuizDialog'});
        return start(...args);
      };
      return node;
    };
    const slider=document.getElementById('volumeSlider');
    slider.value='50';slider.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await page.locator(language==='en'?'#startWordBtn':'#startJapanese').click();
  await enterAnswer(page,language==='en'?'incorrect':'電話する');
  await page.locator('#wordQuizCheck').click();
  if(language==='en'){
    await expect(page.locator('#wordQuizManual')).toBeVisible();
    expect(await page.evaluate(()=>window.feedbackCalls)).toEqual({tones:[],ok:0,balloons:0});
    await page.locator('#wordQuizManual').click();
  }
  await expect.poll(()=>page.evaluate(()=>window.feedbackCalls.tones)).toHaveLength(6);
  const tones=await page.evaluate(()=>window.feedbackCalls.tones);
  expect(tones[0].frequency).toBe(1318.5);
  expect(tones[3].frequency).toBe(1046.5);
  expect(tones.every(t=>t.ok&&t.inDialog)).toBe(true);
  await expect.poll(()=>page.evaluate(()=>window.feedbackCalls.ok)).toBe(1);
  await expect.poll(()=>page.evaluate(()=>window.feedbackCalls.balloons)).toBeGreaterThan(0);
  const after=await stored(page);
  const events=Object.entries(after.settings).filter(([key])=>key.startsWith(language==='en'?'wordQuiz.v1:attempt:':'japaneseQuiz.v1:attempt:'));
  expect(events).toHaveLength(1);expect(events[0][1].verdict).toBe(language==='en'?'manual':'correct');
  if(language==='ja')await expect(page.locator('#wordQuizNext')).toBeVisible();
});

test('free word review includes future attempts and skips unseen words without scheduling',async({page})=>{
  await fixture(page);
  const target=await importRange(page,'followed up','후속 조치를 했다');
  await importRange(page,'identified','파악하고');
  await page.evaluate(id=>{
    const key='srs_settings_v1',settings=JSON.parse(localStorage.getItem(key));
    settings['wordQuiz.v1:attempt:'+crypto.randomUUID()]={target:id,at:Date.now(),verdict:'correct',retest:0};
    localStorage.setItem(key,JSON.stringify(settings));
  },target.id);
  await openExamOptions(page);
  await page.locator('#enStudyMode').selectOption('free');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizEnglish')).toHaveText('We identified the cause and ________ __.');
  await enterAnswer(page,'followed up');
  await page.locator('#wordQuizCheck').click();
  await expect(page.locator('#wordQuizDone')).toBeVisible();
  expect(attempts(await stored(page))).toHaveLength(1);
});
