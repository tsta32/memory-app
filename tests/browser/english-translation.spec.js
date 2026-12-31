const {openExamOptions}=require('./exam-options');
const {test,expect}=require('@playwright/test');
const words=require('../../word-quiz');
test('private translations overlay sentence and word prompts without changing the source',async({page})=>{
  const source={id:'id:number:901',en:'We test a circuit.',ko:'우리는 회로를 시험합니다.'};
  const entry=await words.define(source,{en:[3,7],ko:[8,13]});
  const pair={id:crypto.randomUUID(),target:source.id,en:source.en,ko:source.ko,
    natural:'회로를 테스트합니다.',literal:source.ko,parents:[]};
  await page.route('**/*',r=>new URL(r.request().url()).hostname.endsWith('workers.dev')?r.abort():r.continue());
  await page.addInitScript(({source,entry})=>{
    if(localStorage.getItem('srs_cards_v2'))return;
    localStorage.setItem('srs_cards_v2',JSON.stringify({cards:[{...source,id:901,chapterId:9,priority:'important',stage:0,dueAt:1}],nextId:902}));
    localStorage.setItem('srs_chapters_v1',JSON.stringify({chapters:[{id:9,name:'Fixture'}],nextId:10}));
    localStorage.setItem('srs_settings_v1',JSON.stringify({volume:0,['wordQuiz.v1:definition:'+entry.id]:entry}));
  },{source,entry});
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  await expect(page.locator('#allCardsPane .fc-ko').first()).toContainText(source.ko);
  await page.locator('#sentenceProposalFile').setInputFiles({name:'fixture.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({kind:words.translations.kind,version:1,entries:[pair]}))});
  await expect(page.locator('#sentenceProposalStatus')).toContainText('번역 1개 저장');
  await expect(page.locator('#allCardsPane .fc-ko').first()).toContainText(pair.natural);
  await openExamOptions(page);
  await page.locator('#quizPriorityMode').selectOption('all');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizKorean')).toHaveText(pair.natural);
  await expect(page.locator('#wordQuizKorean')).toHaveCSS('font-size','20px');
  await expect(page.locator('#japaneseLiteral')).toHaveText('('+pair.literal+')');
  await expect(page.locator('#japaneseLiteral')).toHaveCSS('font-size','16px');
  await expect(page.locator('#wordQuizKorean .word-quiz-highlight')).toHaveCount(0);
  await expect(page.locator('#japaneseLiteral .word-quiz-highlight')).toHaveText('시험합니다');
  await page.locator('#wordQuizInput').fill('wrong');
  await page.locator('#wordQuizCheck').click();
  await expect(page.locator('#wordQuizKorean .word-quiz-highlight')).toHaveCount(0);
  await expect(page.locator('#japaneseLiteral .word-quiz-highlight')).toHaveText('시험합니다');
  await page.reload();
  await page.locator('#memory-sync-local').click();
  await expect(page.locator('#allCardsPane .fc-ko').first()).toContainText(pair.natural);
  await openExamOptions(page);
  await page.locator('#englishQuizHome #showEnglishLiteral').uncheck();
  await openExamOptions(page);
  await page.locator('#quizPriorityMode').selectOption('all');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#japaneseLiteral')).toBeHidden();
  await page.locator('#wordTranslationHint').click();
  await expect(page.locator('#japaneseLiteral')).toHaveText('('+pair.literal+')');
  await expect(page.locator('#japaneseLiteral .word-quiz-highlight')).toHaveText('시험합니다');
  await page.locator('#wordQuizClose').click();
  await openExamOptions(page);
  await page.locator('#quizPriorityMode').selectOption('all');
  await page.locator('#startBtn').click();
  await expect(page.locator('#koreanText')).toHaveText(pair.natural);
  await page.locator('#translationHint').click();
  await expect(page.locator('#koreanText .quiz-literal')).toHaveText('('+pair.literal+')');
  await expect(page.locator('#koreanText .quiz-literal')).toHaveCSS('font-size','16px');
  await page.locator('#translationHint').click();
  await expect(page.locator('#hintText')).toBeVisible();
});

test('Japanese setup keeps controls on separate rows at phone widths',async({page})=>{
  await page.route('**/*',r=>new URL(r.request().url()).hostname.endsWith('workers.dev')?r.abort():r.continue());
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  await page.setViewportSize({width:402,height:874});
  await expect(page.locator('#startWordBtn')).toBeInViewport({ratio:1});
  await page.locator('#studyJapanese').click();
  for(const width of [320,402]){
    await page.setViewportSize({width,height:874});
    await openExamOptions(page);
    const fields=page.locator('#japaneseQuizHome');
    await expect(fields).toBeVisible();
    await expect(fields.locator('select').first()).toHaveCSS('font-size','16px');
    expect(await fields.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    const [first,second,priority,order,count]=await fields.locator('.jp-field').evaluateAll(items=>items.map(el=>el.getBoundingClientRect().top));
    expect(first).toBe(second);
    expect(priority).toBeGreaterThan(first);
    expect(order).toBeGreaterThan(priority);
    expect(order).toBe(count);
  }
});

test('sentence replay excludes unseen cards and keeps future schedules',async({page})=>{
  const dueAt=Date.now()+86400000;
  await page.route('**/*',r=>new URL(r.request().url()).hostname.endsWith('workers.dev')?r.abort():r.continue());
  await page.addInitScript(dueAt=>{
    localStorage.setItem('srs_cards_v2',JSON.stringify({cards:[
      {id:900,chapterId:9,en:'New.',ko:'새 문장',stage:0,dueAt:1},
      {id:901,chapterId:9,en:'We test a circuit.',ko:'회로를 시험합니다.',stage:3,dueAt,everAnswered:true}
    ],nextId:902}));
    localStorage.setItem('srs_chapters_v1',JSON.stringify({chapters:[{id:9,name:'Fixture'}],nextId:10}));
  },dueAt);
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  await openExamOptions(page);
  await page.locator('#enStudyMode').selectOption('free');
  await page.locator('#startBtn').click();
  await expect(page.locator('#koreanText')).toHaveText('회로를 시험합니다.');
  await page.locator('#answerInput').fill('We test a circuit.');
  await page.locator('#checkBtn').click();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('srs_cards_v2')).cards.find(c=>c.id===901))).toMatchObject({stage:3,dueAt});
});

test('word prompt highlights a rephrased literal after a changed particle',async({page})=>{
  const source={id:'id:number:901',en:'We inspect the circuit.',ko:'회로를 검사합니다.'};
  const entry=await words.define(source,{en:[3,10],ko:[4,9]});
  const pair={id:crypto.randomUUID(),target:source.id,en:source.en,ko:source.ko,
    natural:'회로 상태를 살펴봐요.',literal:'우리는 회로에 검사를 실시합니다.',parents:[]};
  await page.route('**/*',r=>new URL(r.request().url()).hostname.endsWith('workers.dev')?r.abort():r.continue());
  await page.addInitScript(({source,entry,pair})=>{
    localStorage.setItem('srs_cards_v2',JSON.stringify({cards:[{...source,id:901,chapterId:9,stage:0,dueAt:1}],nextId:902}));
    localStorage.setItem('srs_chapters_v1',JSON.stringify({chapters:[{id:9,name:'Fixture'}],nextId:10}));
    localStorage.setItem('srs_settings_v1',JSON.stringify({volume:0,['wordQuiz.v1:definition:'+entry.id]:entry,['englishTranslation.v1:'+pair.id]:pair}));
  },{source,entry,pair});
  await page.goto('/');
  await page.locator('#memory-sync-local').click();
  await openExamOptions(page);
  await page.locator('#quizPriorityMode').selectOption('all');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#wordQuizKorean')).toHaveText(pair.natural);
  await expect(page.locator('#wordQuizPrompt')).not.toContainText('출제 뜻');
  await expect(page.locator('#japaneseLiteral .word-quiz-highlight')).toHaveText('검사를 실시합니다');
});
