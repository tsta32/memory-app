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
  await page.locator('#quizPriorityMode').selectOption('all');
  await page.locator('#startWordBtn').click();
  await expect(page.locator('#englishWordTranslation')).toHaveText(pair.natural);
  await expect(page.locator('#wordQuizKorean .word-quiz-highlight')).toHaveText('시험합니다');
  await page.reload();
  await page.locator('#memory-sync-local').click();
  await expect(page.locator('#allCardsPane .fc-ko').first()).toContainText(pair.natural);
  await page.locator('#showEnglishLiteral').evaluate(el=>el.click());
  await page.locator('#quizPriorityMode').selectOption('all');
  await page.locator('#startBtn').click();
  await expect(page.locator('#koreanText')).toHaveText(pair.natural);
  await page.locator('#translationHint').click();
  await expect(page.locator('#koreanText')).toContainText(pair.literal);
  await page.locator('#translationHint').click();
  await expect(page.locator('#hintText')).toBeVisible();
});
