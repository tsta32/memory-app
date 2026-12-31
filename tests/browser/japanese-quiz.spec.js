const {openExamOptions}=require('./exam-options');
const {test,expect}=require('@playwright/test');
const words=require('../../word-quiz');
const jp=words.japanese;
const ja='よく電話で話しています。',ko='자주 전화로 이야기하고 있어요.';
const span=(text,value)=>[text.indexOf(value),text.indexOf(value)+value.length];
const item=jp.define({ja,ko,jaRange:span(ja,'話しています'),koRange:span(ko,'이야기하고 있어요'),answers:['話してます','はなしています'],explanation:'회화에서는 い를 생략할 수 있다.',priority:'essential',createdAt:1});
// All independent replicas start with the same immutable annotation event.
const literal={id:crypto.randomUUID(),target:item.id,previous:null,text:'자주 전화로 이야기하고 있습니다.'};
async function fixture(page,voiceResponse,seed=item){
  await page.addInitScript(({item,literal})=>{
    if(localStorage.getItem('japanese_test_seed'))return;
    localStorage.setItem('japanese_test_seed','1');
    localStorage.setItem('srs_cards_v2',JSON.stringify({cards:[{id:901,chapterId:9,en:'We test a circuit.',ko:'회로를 시험합니다.',stage:3,dueAt:1,everAnswered:true}],nextId:902}));
    localStorage.setItem('srs_chapters_v1',JSON.stringify({chapters:[{id:9,name:'Synthetic fixture'}],nextId:10}));
    localStorage.setItem('srs_settings_v1',JSON.stringify({volume:0,['japaneseQuiz.v1:definition:'+item.id]:item,['japaneseLiteral.v1:'+literal.id]:{target:literal.target,previous:literal.previous,text:literal.text}}));
  },{item:seed,literal:{...literal,target:seed.id}});
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(voiceResponse&&url.pathname.endsWith('/voice-answer.js')){
      const response=await route.fetch();
      return route.fulfill({response,body:(await response.text())+`
        const mountVoice=MemoryVoiceAnswer.mount;
        MemoryVoiceAnswer.mount=(hooks,options)=>mountVoice(hooks,{
          ...options,endpoint:'https://ja-voice.invalid',
          capture:async()=>async()=>new Blob(['fixture'],{type:'audio/wav'})
        });`});
    }
    if(url.hostname==='ja-voice.invalid'){
      const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST,OPTIONS',
        'Access-Control-Allow-Headers':'Authorization,Content-Type,X-Pronunciation-Reference,X-Pronunciation-Language'};
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
      expect(route.request().headers()['x-pronunciation-language']).toBe('ja-JP');
      expect(decodeURIComponent(route.request().headers()['x-pronunciation-reference'])).toBe(seed.ja.slice(...seed.jaRange));
      return route.fulfill({headers,json:voiceResponse});
    }
    return url.hostname.endsWith('workers.dev')?route.abort():route.continue();
  });
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  await expect(page.locator('#studyLanguage')).toBeVisible();
  // The toolbar can be visible before app initialization normalizes the seeded cards.
  // Wait for hydration before taking the byte-for-byte isolation baseline.
  await expect.poll(()=>page.evaluate(()=>{const data=JSON.parse(localStorage.getItem('srs_cards_v2'));return Array.isArray(data.editHistory)&&data.cards[0].ngCount===0;})).toBe(true);
}
for(const viewport of [{width:390,height:844},{width:1366,height:768}]){
  test('reuses exact Korean word highlight and isolates Japanese quiz at '+viewport.width,async({page})=>{
    await page.setViewportSize(viewport);
    await page.emulateMedia({colorScheme:viewport.width===390?'dark':'light'});
    await fixture(page);
    const before=await page.evaluate(()=>localStorage.getItem('srs_cards_v2'));
    await page.locator('#studyJapanese').click();
    await expect(page.locator('#japaneseCount')).toHaveValue('5');
    await expect(page.locator('#tabAllCards')).toBeHidden();
    await expect(page.locator('#tabAllWords')).toHaveText('전체 표현');
    await expect(page.locator('#tabReadingVocab')).toBeHidden();
    await page.locator('#tabAllWords').click();
    await expect(page.locator('#allWordsList')).toContainText('話しています');
    // Search must keep colored Japanese runs inline inside the source sentence.
    await page.locator('#allWordsSearch').fill('이야기');
    const source=page.locator('#allWordsList .word-source > span[lang="ja"]');
    await expect(source).toHaveText(ja);
    await expect(source).toHaveCSS('display','block');
    for(const run of await source.locator('.ja-kanji,.ja-hiragana').all()){
      await expect(run).toHaveCSS('display','inline');
    }
    await expect(source.locator('.ja-kanji').first()).toBeVisible();
    await page.locator('#allWordsSearch').fill('');
    await page.locator('#tabQuiz').click();
    await page.locator('#startJapanese').click();
    await expect(page.locator('#wordQuizKorean .word-quiz-highlight')).toHaveText('이야기하고 있어요');
    await expect(page.locator('#japaneseLiteral')).toHaveText('(자주 전화로 이야기하고 있습니다.)');
    await expect(page.locator('#japaneseLiteral')).toBeVisible();
    await expect(page.locator('#wordQuizKorean .word-quiz-highlight')).toHaveCSS('color','rgb(112, 224, 212)');
    await expect(page.locator('#wordQuizEnglish')).toHaveText('よく電話で＿＿＿＿。');
    await expect(page.locator('#wordQuizEnglish .ja-kanji').first()).toHaveCSS('color','rgb(128, 216, 255)');
    await expect(page.locator('#wordQuizEnglish .ja-hiragana').first()).toHaveCSS('color','rgb(255, 209, 122)');
    await expect(page.locator('#word-voiceMic')).toBeVisible();
    await expect(page.locator('#wordQuizInput')).toBeEditable();
    await page.locator('#wordQuizInput').evaluate(el=>{el.value='話してます';});
    await page.locator('#wordQuizCheck').click();
    await expect(page.locator('#wordQuizStatus')).toContainText('정답입니다');
    await expect(page.locator('#wordQuizEnglish')).toHaveText(ja);
    await expect(page.locator('#japaneseLiteral')).toBeVisible();
    await expect(page.locator('#japaneseExplanation')).toContainText(item.explanation);
    await expect(page.locator('#japaneseExplanation .ja-hiragana').first()).toBeVisible();
    await expect(page.locator('#japaneseTypedAnswer')).toHaveText('내 답변 · 話してます');
    await page.locator('#wordQuizNext').click();
    await page.locator('#wordQuizDoneBack').click();
    expect(await page.evaluate(()=>localStorage.getItem('srs_cards_v2'))).toBe(before);
    const attempts=await page.evaluate(()=>Object.entries(JSON.parse(localStorage.getItem('srs_settings_v1'))).filter(([key])=>key.includes(':attempt:')));
    expect(attempts).toHaveLength(1);expect(attempts[0][0]).toMatch(/^japaneseQuiz.v1:/);
    await page.locator('#studyEnglish').click();
    await expect(page.locator('#tabAllCards')).toBeVisible();await expect(page.locator('#tabAllWords')).toHaveText('템플릿 단어');
    await expect(page.locator('#tabReadingVocab')).toBeVisible();
    await expect(page.locator('#startBtn')).toBeVisible();
  });
}
test('Japanese management imports approved entries and retires without touching original card',async({page})=>{
  await fixture(page);
  await page.locator('#studyJapanese').click();await page.locator('#tabAdd').click();
  await expect(page.locator('#bulkAddBtn')).toBeHidden();
  await page.locator('#manageJapanese').click();
  const second=jp.define({ja:'少し休んでいます。',ko:'조금 쉬고 있어요.',jaRange:[2,8],koRange:[3,8],priority:'important',createdAt:2});
  await page.locator('#wordQuizImport').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({kind:jp.proposalKind,version:1,entries:[second]}))});
  await expect(page.locator('#wordQuizStatus')).toContainText('표현 1개');
  await page.locator('#wordQuizSource').selectOption(second.id);
  await page.locator('#japaneseDelete').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('삭제했습니다');
  await page.locator('#wordQuizClose').click();
  await page.locator('#tabAllWords').click();
  await expect(page.locator('#allWordsCount')).toHaveText('1');
});

test('Japanese card editor selects both ranges and stores new definition, then uses explicit answers',async({page})=>{
  await fixture(page);
  await page.locator('#studyJapanese').click();
  await page.locator('#tabAdd').click();
  await page.locator('#manageJapanese').click();
  const j='駅まで歩くのが好きです。',k='역까지 걷는 걸 좋아해요.';
  await expect(page.locator('#wordQuizSourceEn')).toBeEditable();
  await expect(page.locator('#wordQuizSourceKo')).toBeEditable();
  // The fixture uses DOM assignment (as the existing word-quiz tests do)
  // to avoid depending on headless OS IME/clipboard insertion.
  await page.locator('#wordQuizSourceEn').evaluate((el,value)=>{el.value=value;},j);
  await page.locator('#wordQuizSourceKo').evaluate((el,value)=>{el.value=value;},k);
  await page.locator('#wordQuizSourceEn').evaluate((el,range)=>el.setSelectionRange(...range),span(j,'歩くのが好き'));
  await page.locator('#wordQuizSourceKo').evaluate((el,range)=>el.setSelectionRange(...range),span(k,'걷는 걸 좋아'));
  await page.locator('#japaneseAnswers').evaluate(el=>{el.value='歩くのがすき';});
  await page.locator('#japaneseEditorExplanation').evaluate(el=>{el.value='취향을 나타내는 표현';});
  await page.locator('#wordQuizSave').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('표현을 추가했습니다');
  await page.locator('#wordQuizClose').click();
  await page.locator('#tabAllWords').click();
  await expect(page.locator('#allWordsCount')).toHaveText('2');
  await page.reload();
  await page.locator('#memory-sync-local').click();
  await expect(page.locator('#studyJapanese')).toHaveAttribute('aria-pressed','true');
  await page.locator('#tabAllWords').click();
  await expect(page.locator('#allWordsCount')).toHaveText('2');
});

test('Japanese backup restores an offline Japanese attempt while retaining an independent definition',async({page,browser})=>{
  await fixture(page);
  await page.locator('#studyJapanese').click();
  await page.locator('#startJapanese').click();
  await page.locator('#wordQuizInput').evaluate(el=>{el.value='はなしています';});
  await page.locator('#wordQuizCheck').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('정답입니다');
  await page.locator('#wordQuizNext').click();
  await page.locator('#wordQuizDoneBack').click();
  await page.locator('#tabSettings').click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#backupBtn').click()]);
  const file=await download.path();
  const context=await browser.newContext({serviceWorkers:'block'});
  try{
    const receiver=await context.newPage();
    await fixture(receiver);
    const independent=jp.define({ja:'駅に着きました。',ko:'역에 도착했어요.',jaRange:[2,7],koRange:[3,8],createdAt:2});
    await receiver.evaluate(entry=>{
      const key='srs_settings_v1',data=JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key,JSON.stringify(MemoryWordQuiz.japanese.append(data,[['definition',entry.id,entry]])));
    },independent);
    await receiver.locator('#tabSettings').click();
    receiver.once('dialog',dialog=>dialog.accept());
    await receiver.locator('#restoreFile').setInputFiles(file);
    await expect(receiver.locator('#memory-sync-local')).toBeVisible();
    await receiver.locator('#memory-sync-local').click();
    await expect(receiver.locator('#startWordBtn')).toBeVisible();
    const state=await receiver.evaluate(()=>{const data=MemoryWordQuiz.japanese.records(JSON.parse(localStorage.getItem('srs_settings_v1')));return {ids:data.definitions.map(d=>d.id),attempts:data.attempts,literals:[...MemoryWordQuiz.japanese.literals(JSON.parse(localStorage.getItem('srs_settings_v1'))).values()]};});
    expect(state.ids.sort()).toEqual([item.id,independent.id].sort());
    expect(state.attempts.map(a=>[a.target,a.verdict])).toEqual([[item.id,'correct']]);
    expect(state.literals).toEqual([literal]);
  }finally{await context.close();}
});

test('Japanese practice is deterministic, filtered by register and situation, with no AI requests',async({page})=>{
  await fixture(page);
  let calls=0;
  await page.route('https://lively-wave-a149.tsta32.workers.dev/',route=>{calls++;return route.abort();});
  const polite=jp.define({ja:'少し休ませてください。',ko:'잠시 쉬게 해 주세요.',jaRange:span('少し休ませてください。','休ませてください'),koRange:span('잠시 쉬게 해 주세요.','쉬게 해 주세요'),answers:['やすませてください'],explanation:jp.classifiedExplanation('허락 요청','polite','직장'),createdAt:2});
  const casual=jp.define({ja:'先に帰るね。',ko:'먼저 갈게.',jaRange:span('先に帰るね。','帰るね'),koRange:span('먼저 갈게.','갈게'),answers:['かえるね'],explanation:jp.classifiedExplanation('가벼운 알림','casual','일상'),createdAt:3});
  await page.evaluate(entries=>{
    const key='srs_settings_v1',data=JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key,JSON.stringify(MemoryWordQuiz.japanese.append(data,entries.map(entry=>['definition',entry.id,entry]))));
  },[polite,casual]);
  await page.locator('#studyJapanese').click();
  await expect(page.locator('#startJapanesePractice')).toHaveCount(0);
  await expect(page.locator('#japanesePracticePane')).toHaveCount(0);
  await page.locator('#tabAllWords').click();
  await page.locator('#japaneseWordRegister').selectOption('casual');
  await expect(page.locator('#allWordsList')).toContainText('帰るね');
  await expect(page.locator('#allWordsList')).not.toContainText('休ませてください');
  await page.locator('#tabQuiz').click();
  await openExamOptions(page);
  await page.locator('#japaneseRegister').selectOption('polite');
  await page.locator('#japaneseSituation').selectOption('직장');
  await page.locator('#startJapanese').click();
  await expect(page.locator('#japanesePromptContext')).toHaveText('존댓말 · 직장');
  await page.locator('#wordQuizInput').evaluate(el=>{el.value='やすませてください';});
  await page.locator('#wordQuizCheck').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('정답입니다');
  await page.locator('#wordQuizNext').click();
  await page.locator('#wordQuizDoneBack').click();
  expect(calls).toBe(0);
  const data=jp.records(await page.evaluate(()=>JSON.parse(localStorage.getItem('srs_settings_v1'))));
  expect(data.definitions).toHaveLength(3);expect(data.attempts.map(a=>[a.target,a.verdict])).toEqual([[polite.id,'correct']]);
});

test('bulk Japanese retirement preserves English cards without AI mode',async({page})=>{
  await fixture(page);
  await page.locator('#studyJapanese').click();
  await page.locator('#tabAdd').click();await page.locator('#manageJapanese').click();
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#japaneseReset').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('표현 1개를 삭제했습니다');
  const data=jp.records(await page.evaluate(()=>JSON.parse(localStorage.getItem('srs_settings_v1'))));
  expect(data.definitions).toHaveLength(1);expect(data.retired.has(item.id)).toBe(true);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('srs_cards_v2')).cards.some(c=>c.id===901))).toBe(true);
  await page.locator('#wordQuizClose').click();await page.locator('#tabAllWords').click();
  await expect(page.locator('#allWordsCount')).toHaveText('0');
});


for(const [label,voiceResponse,verdict] of [
  ['declared kana variant',{language:'ja-JP',transcript:'はな しています。',assessment:{accuracy:81,fluency:90}},'correct'],
  ['different expression',{language:'ja-JP',transcript:'話していました。',assessment:{accuracy:100,fluency:100}},'wrong'],
  ['incompatible Worker',{transcript:'話しています',assessment:{accuracy:100,fluency:100}},null]
]){
  test('Japanese voice: '+label,async({page})=>{
    await fixture(page,voiceResponse);
    await page.evaluate(()=>localStorage.setItem('memory-app.voice-token:https://ja-voice.invalid','a'.repeat(64)));
    await page.locator('#studyJapanese').click();
    await page.locator('#startJapanese').click();
    await page.locator('#word-voiceMic').click();
    await page.locator('#word-voiceStop').click();
    if(verdict==='correct'){
      await expect(page.locator('#word-voiceScores')).toContainText('발음 정확도 81');
      await expect(page.locator('#wordQuizStatus')).toContainText('정답입니다');
    }else if(verdict==='wrong'){
      await expect(page.locator('#word-voiceHeard')).toHaveText(voiceResponse.transcript);
      await expect(page.locator('#word-voiceHeard .ja-kanji').first()).toHaveCSS('color','rgb(128, 216, 255)');
      await expect(page.locator('#word-voiceExpected .ja-hiragana').first()).toHaveCSS('color','rgb(255, 209, 122)');
      await expect(page.locator('#word-voiceWrong')).toHaveCSS('background-color','rgb(240, 116, 131)');
      await expect(page.locator('#word-voiceCorrect')).toHaveCSS('background-color','rgb(183, 232, 106)');
      await page.locator('#word-voiceWrong').click();
      await expect(page.locator('#wordQuizStatus')).toContainText('오답으로 기록');
    }else{
      await expect(page.locator('#word-voiceStatus')).toContainText('아직 서버에 반영되지 않았습니다');
      await expect(page.locator('#wordQuizInput')).toBeEditable();
    }
    const attempts=await page.evaluate(()=>Object.entries(JSON.parse(localStorage.getItem('srs_settings_v1'))).filter(([key])=>key.includes(':attempt:')));
    expect(attempts).toHaveLength(verdict?1:0);
    if(verdict){expect(attempts[0][0]).toMatch(/^japaneseQuiz.v1:/);expect(attempts[0][1].verdict).toBe(verdict);}
  });
}

test('Japanese typed verdicts are large squares with wrong left and correct right',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await fixture(page);
  await page.locator('#studyJapanese').click();
  await page.locator('#startJapanese').click();
  await page.locator('#wordQuizInput').fill('間違い');
  await page.locator('#wordQuizCheck').click();
  const wrong=page.locator('#wordQuizWrong'),correct=page.locator('#wordQuizManual');
  await expect(wrong).toHaveCSS('background-color','rgb(240, 116, 131)');
  await expect(correct).toHaveCSS('background-color','rgb(183, 232, 106)');
  const l=await wrong.boundingBox(),r=await correct.boundingBox();
  expect(l.x).toBeLessThan(r.x);
  expect(Math.abs(l.width-l.height)).toBeLessThan(2);
  expect(Math.abs(r.width-r.height)).toBeLessThan(2);
  expect(l.width).toBeGreaterThan(100);
  await expect(page.locator('#japaneseTypedAnswer')).toHaveText('내 답변 · 間違い');
  await correct.click();
  await expect(page.locator('#wordQuizStatus')).toContainText('수동 정답');
});

test('manual Japanese literal import is atomic, idempotent and preserves non-literal settings',async({page})=>{
  await fixture(page);
  await page.locator('#studyJapanese').click();
  await page.locator('#tabAdd').click();
  await page.locator('#manageJapanese').click();
  const second=jp.define({ja:'少し休んでいます。',ko:'조금 쉬고 있어요.',jaRange:[2,8],koRange:[3,8],priority:'important',createdAt:2});
  const input=page.locator('#wordQuizImport');
  const payload=(name,doc)=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
  await input.setInputFiles(payload('expression.json',{kind:jp.proposalKind,version:1,entries:[second]}));
  await expect(page.locator('#wordQuizStatus')).toContainText('표현 1개');
  const snapshot=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('srs_settings_v1')));
  const baseline=await snapshot();
  const row1={id:crypto.randomUUID(),target:item.id,previous:literal.id,ja:item.ja,ko:item.ko,text:'자주 전화로 말을 하고 있어요.'};
  const row2={id:crypto.randomUUID(),target:second.id,previous:null,ja:second.ja,ko:second.ko,text:'조금 쉬고 있습니다.'};
  const batch=(name,row)=>payload(name,{kind:jp.literalKind,version:1,entries:[row]});
  await input.setInputFiles([batch('first.json',row1),batch('stale.json',{...row2,ko:'changed baseline'})]);
  await expect(page.locator('#wordQuizStatus')).toContainText('아무 직역도 저장하지 않았습니다');
  expect(await snapshot()).toEqual(baseline);
  const files=[batch('first.json',row1),batch('second.json',row2)];
  await input.setInputFiles(files);
  await expect(page.locator('#wordQuizStatus')).toContainText('직역 2개');
  const imported=await snapshot();
  expect(Object.fromEntries(Object.entries(imported).filter(([k])=>!k.startsWith('japaneseLiteral.v1:')))).toEqual(Object.fromEntries(Object.entries(baseline).filter(([k])=>!k.startsWith('japaneseLiteral.v1:'))));
  expect(jp.literals(imported).get(item.id).text).toBe(row1.text);
  expect(jp.literals(imported).get(second.id).text).toBe(row2.text);
  await input.setInputFiles(files);
  await expect(page.locator('#wordQuizStatus')).toContainText('중복 2개');
  expect(await snapshot()).toEqual(imported);
  await page.locator('#wordQuizClose').click();
  await page.locator('#tabQuiz').click();
  await page.locator('#startJapanese').click();
  await expect(page.locator('#japaneseLiteral')).toBeVisible();
});

test('Japanese natural meaning import and editing retain highlights and the original literal',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await fixture(page);
  await page.locator('#studyJapanese').click();
  await page.locator('#tabAdd').click();
  await page.locator('#manageJapanese').click();
  const natural='자주 통화해요.';
  const row={id:crypto.randomUUID(),target:item.id,ja,ko,natural,range:span(natural,'통화해요'),parents:[]};
  const doc={kind:jp.meaningKind,version:1,entries:[row]};
  const file={name:'meaning.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))};
  await page.locator('#wordQuizImport').setInputFiles(file);
  await expect(page.locator('#wordQuizStatus')).toContainText('의역 1개');
  await page.locator('#wordQuizSource').selectOption(item.id);
  const field=page.locator('#wordQuizSourceKo');
  await expect(field).toHaveValue(natural);
  await field.fill('자주 전화해요.');
  await page.getByRole('button',{name:'의역만 저장',exact:true}).click();
  await expect(page.locator('#wordQuizStatus')).toContainText('의역 저장 완료');
  await page.locator('#wordQuizImport').setInputFiles(file);
  await expect(page.locator('#wordQuizStatus')).toContainText('중복 1개');
  await page.locator('#wordQuizClose').click();
  await page.locator('#tabAllWords').click();
  await page.locator('#allWordsSearch').fill('전화해요');
  await expect(page.locator('#allWordsList')).toContainText('자주 전화해요.');
  await page.locator('#tabQuiz').click();
  await page.locator('#startJapanese').click();
  await expect(page.locator('#wordQuizKorean .word-quiz-highlight')).toHaveText('전화해요');
  await expect(page.locator('#japaneseLiteral')).toHaveText('('+literal.text+')');
  const state=await page.evaluate(()=>JSON.parse(localStorage.getItem('srs_settings_v1')));
  expect(jp.records(state).definitions).toEqual([item]);
  expect(jp.records(state).retired.size).toBe(0);
});

test('Japanese optional hint and first error summary keep only a cause code',async({page})=>{
  await fixture(page);
  await page.locator('#studyJapanese').click();
  await openExamOptions(page);
  await page.locator('#jpLiteralStart').uncheck();
  await page.locator('#startJapanese').click();
  await expect(page.locator('#japaneseLiteral')).toBeHidden();
  await page.locator('#wordTranslationHint').click();
  await expect(page.locator('#japaneseLiteral')).toBeVisible();
  await page.locator('#wordTranslationHint').click();
  await expect(page.locator('#wordTranslationHint')).toHaveText('話…');
  await page.locator('#wordQuizInput').fill('話していました');
  await page.locator('#wordQuizCheck').click();
  await page.locator('#wordQuizWrong').click();
  await expect.poll(()=>page.evaluate(()=>Object.entries(JSON.parse(localStorage.getItem('srs_settings_v1'))).find(([k])=>k.includes(':attempt:'))?.[1]?.cause)).toBe('f');
  await page.evaluate(()=>document.querySelector('#recentMistakes').open=true);
  await expect(page.locator('#causeSummary')).toContainText('활용·문장 끝 1회');
});

for(const spoken of [false,true])test('mixed Japanese blank via '+(spoken?'voice':'keyboard'),async({page})=>{
  const text='朝に本を読む';
  const seed=jp.define({ja:text,ko:'아침에 책을 읽다',jaRange:[0,text.length],koRange:[0,9],answers:['あさにほんをよむ'],priority:'essential'});
  await fixture(page,spoken?{language:'ja-JP',transcript:'朝に ほんを読む。',assessment:{accuracy:88,fluency:90}}:null,seed);
  await page.evaluate(()=>{
    localStorage.setItem('memory-app.voice-token:https://ja-voice.invalid','a'.repeat(64));
  });
  await page.locator('#studyJapanese').click();
  await page.locator('#startJapanese').click();
  if(spoken){
    await page.locator('#word-voiceMic').click();
    await page.locator('#word-voiceStop').click();
  }else{
    await page.locator('#wordQuizInput').fill('あさに本をよむ');
    await page.locator('#wordQuizCheck').click();
  }
  await expect(page.locator('#wordQuizStatus')).toContainText('정답입니다');
  const data=await page.evaluate(()=>JSON.parse(localStorage.getItem('srs_settings_v1')));
  expect(jp.records(data).attempts.map(a=>[a.target,a.verdict])).toEqual([[seed.id,'correct']]);
});

test('Japanese voice fallback matches readings and displays the original recognition',async({page})=>{
  const seed=jp.define({ja:'公園です',ko:'공원입니다',jaRange:[0,4],koRange:[0,5],answers:['こうえんです'],priority:'essential'});
  let downloads=0;
  page.on('request',req=>{if(req.url().endsWith('/ja-readings-v1.bin'))downloads++;});
  await fixture(page,{language:'ja-JP',transcript:'講演です',assessment:{accuracy:81,fluency:90}},seed);
  await page.evaluate(()=>localStorage.setItem('memory-app.voice-token:https://ja-voice.invalid','a'.repeat(64)));
  await page.locator('#studyJapanese').click();
  await page.locator('#startJapanese').click();
  expect(downloads).toBe(0);
  await page.locator('#word-voiceMic').click();
  await page.locator('#word-voiceStop').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('정답입니다');
  await expect(page.locator('#word-voiceStatus')).toContainText('講演です → こうえんです');
  await expect(page.locator('#word-voiceScores')).toContainText('발음 정확도 81');
  expect(downloads).toBe(1);
  const data=await page.evaluate(()=>JSON.parse(localStorage.getItem('srs_settings_v1')));
  expect(jp.records(data).attempts.map(a=>[a.target,a.verdict])).toEqual([[seed.id,'correct']]);
});

test('Japanese replay combines favorite and retry filters and preserves attempts',async({page})=>{
  await fixture(page);
  await page.evaluate(target=>{
    const key='srs_settings_v1',s=JSON.parse(localStorage.getItem(key));
    const events=[['manage',crypto.randomUUID(),{target,field:'favorite',value:true,at:Date.now()}]];
    for(let i=0;i<3;i++)events.push(['attempt',crypto.randomUUID(),{target,at:Date.now()-100+i,verdict:'wrong',retest:0}]);
    localStorage.setItem(key,JSON.stringify(MemoryWordQuiz.japanese.append(s,events)));
  },item.id);
  await page.locator('#studyJapanese').click();
  await openExamOptions(page);
  await page.locator('#jpStudyMode').selectOption('free');
  await openExamOptions(page);
  await page.locator('#japaneseQuizHome summary').click();
  await page.locator('#jpFavorite').check();
  await page.locator('#jpRetry').check();
  await openExamOptions(page);
  await page.locator('#jpRetryCount').fill('4');
  await page.locator('#startJapanese').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('조건에 맞는 학습 이력이 없습니다');
  await page.locator('#wordQuizClose').click();
  await openExamOptions(page);
  await page.locator('#jpRetryCount').fill('3');
  await page.locator('#startJapanese').click();
  await page.locator('#wordQuizInput').fill('話しています');
  await page.locator('#wordQuizCheck').click();
  await page.locator('#wordQuizNext').click();
  expect(await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('srs_settings_v1'))).filter(k=>k.startsWith('japaneseQuiz.v1:attempt:')).length)).toBe(3);
});
