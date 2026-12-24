const {test,expect}=require('@playwright/test');
const words=require('../../word-quiz');
const jp=words.japanese;
const ja='よく電話で話しています。',ko='자주 전화로 이야기하고 있어요.';
const span=(text,value)=>[text.indexOf(value),text.indexOf(value)+value.length];
const item=jp.define({ja,ko,jaRange:span(ja,'話しています'),koRange:span(ko,'이야기하고 있어요'),answers:['話してます','はなしています'],explanation:'회화에서는 い를 생략할 수 있다.',priority:'essential',createdAt:1});
async function fixture(page){
  await page.addInitScript(({item})=>{
    if(localStorage.getItem('japanese_test_seed'))return;
    localStorage.setItem('japanese_test_seed','1');
    localStorage.setItem('srs_cards_v2',JSON.stringify({cards:[{id:901,chapterId:9,en:'We test a circuit.',ko:'회로를 시험합니다.',stage:3,dueAt:1,everAnswered:true}],nextId:902}));
    localStorage.setItem('srs_chapters_v1',JSON.stringify({chapters:[{id:9,name:'Synthetic fixture'}],nextId:10}));
    localStorage.setItem('srs_settings_v1',JSON.stringify({volume:0,['japaneseQuiz.v1:definition:'+item.id]:item}));
  },{item});
  await page.route('**/*',route=>new URL(route.request().url()).hostname.endsWith('workers.dev')?route.abort():route.continue());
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
    await expect(page.locator('#tabAllCards')).toBeHidden();
    await expect(page.locator('#tabAllWords')).toHaveText('전체 표현');
    await page.locator('#tabAllWords').click();
    await expect(page.locator('#allWordsList')).toContainText('話しています');
    await page.locator('#tabQuiz').click();
    await page.locator('#startJapanese').click();
    await expect(page.locator('#wordQuizKorean .word-quiz-highlight')).toHaveText('이야기하고 있어요');
    await expect(page.locator('#wordQuizKorean .word-quiz-highlight')).toHaveCSS('color','rgb(112, 224, 212)');
    await expect(page.locator('#wordQuizEnglish')).toHaveText('よく電話で＿＿＿＿。');
    await expect(page.locator('#wordQuizVoice')).toBeHidden();
    await expect(page.locator('#wordQuizInput')).toBeEditable();
    await page.locator('#wordQuizInput').evaluate(el=>{el.value='話してます';});
    await page.locator('#wordQuizCheck').click();
    await expect(page.locator('#wordQuizStatus')).toContainText('정답입니다');
    await expect(page.locator('#wordQuizEnglish')).toHaveText(ja);
    await expect(page.locator('#japaneseExplanation')).toContainText(item.explanation);
    await page.locator('#wordQuizNext').click();
    await page.locator('#wordQuizDoneBack').click();
    expect(await page.evaluate(()=>localStorage.getItem('srs_cards_v2'))).toBe(before);
    const attempts=await page.evaluate(()=>Object.entries(JSON.parse(localStorage.getItem('srs_settings_v1'))).filter(([key])=>key.includes(':attempt:')));
    expect(attempts).toHaveLength(1);expect(attempts[0][0]).toMatch(/^japaneseQuiz.v1:/);
    await page.locator('#studyEnglish').click();
    await expect(page.locator('#tabAllCards')).toBeVisible();await expect(page.locator('#tabAllWords')).toHaveText('전체 단어');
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
    const state=await receiver.evaluate(()=>{const data=MemoryWordQuiz.japanese.records(JSON.parse(localStorage.getItem('srs_settings_v1')));return {ids:data.definitions.map(d=>d.id),attempts:data.attempts};});
    expect(state.ids.sort()).toEqual([item.id,independent.id].sort());
    expect(state.attempts.map(a=>[a.target,a.verdict])).toEqual([[item.id,'correct']]);
  }finally{await context.close();}
});

test('AI practice accepts natural variants, saves actionable blanks once, and can undo',async({page})=>{
  await fixture(page);
  const rawAnswer='私は独自の答えを使います。';
  let verdict='natural',calls=0;
  await page.route('https://lively-wave-a149.tsta32.workers.dev/',async route=>{
    calls++;
    const body=route.request().postDataJSON();
    const request=JSON.parse(body.messages.at(-1).content);
    expect(request.answer).toBe(rawAnswer);
    const feedback={verdict,corrected:'もう少し考えてから決めたいです。',reason:'柔らかい表現の例',jaTarget:'もう少し考えてから決めたい',koTarget:request.korean.slice(0,8).trim(),alternatives:[]};
    if(verdict==='natural'){feedback.corrected='';feedback.reason='';feedback.jaTarget='';feedback.koTarget='';}
    await route.fulfill({json:{content:[{text:JSON.stringify(feedback)}]}});
  });
  const before=await page.evaluate(()=>localStorage.getItem('srs_cards_v2'));
  await page.locator('#studyJapanese').click();
  await page.locator('#startJapanesePractice').click();
  await expect(page.locator('#japanesePracticePane')).toBeVisible();
  await expect(page.locator('#wordQuizExam')).toBeHidden();
  const q=await page.locator('#japanesePracticePrompt').textContent();
  await page.locator('#japanesePracticeAnswer').fill(rawAnswer);
  await page.locator('#japanesePracticeCheck').click();
  await expect(page.locator('#japanesePracticeVerdict')).toHaveText('자연스러움 · 정답');
  await expect(page.locator('#japanesePracticeCorrection')).toHaveText(rawAnswer);
  await expect(page.locator('#wordQuizStatus')).toContainText('추가하지 않았습니다');
  expect(calls).toBe(1);
  await page.locator('#japanesePracticeNext').click();
  await expect(page.locator('#japanesePracticePrompt')).not.toHaveText(q);
  verdict='unnatural';
  await page.locator('#japanesePracticeAnswer').fill(rawAnswer);
  await page.locator('#japanesePracticeCheck').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('복습에 추가했습니다');
  const state=await page.evaluate(()=>JSON.parse(localStorage.getItem('srs_settings_v1')));
  const data=jp.records(state);
  assertNoRaw(state,rawAnswer);
  expect(data.definitions).toHaveLength(2);
  expect(data.attempts).toHaveLength(1);expect(data.attempts[0].verdict).toBe('wrong');
  await page.locator('#japanesePracticeUndo').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('취소했습니다');
  const after=jp.records(await page.evaluate(()=>JSON.parse(localStorage.getItem('srs_settings_v1'))));
  expect(after.retired.size).toBe(1);expect(after.attempts).toHaveLength(1);
  await page.locator('#wordQuizClose').click();
  expect(await page.evaluate(()=>localStorage.getItem('srs_cards_v2'))).toBe(before);
  function assertNoRaw(s,answer){expect(JSON.stringify(s)).not.toContain(answer);}
});

test('failed AI assessment keeps answer; bulk Japanese retirement preserves English cards',async({page})=>{
  await fixture(page);
  await page.route('https://lively-wave-a149.tsta32.workers.dev/',route=>route.fulfill({status:503,json:{error:'synthetic service outage'}}));
  await page.locator('#studyJapanese').click();
  await page.locator('#startJapanesePractice').click();
  await page.locator('#japanesePracticeAnswer').fill('今日は忙しかったです。');
  await page.locator('#japanesePracticeCheck').click();
  await expect(page.locator('#wordQuizStatus')).toContainText('평가에 실패했습니다');
  await expect(page.locator('#japanesePracticeAnswer')).toHaveValue('今日は忙しかったです。');
  await expect(page.locator('#japanesePracticeAnswer')).toBeEditable();
  await page.locator('#wordQuizClose').click();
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
