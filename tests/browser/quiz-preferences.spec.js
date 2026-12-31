const {openExamOptions}=require('./exam-options');
const {test,expect}=require('@playwright/test');

test('quiz preferences survive closing setup without starting either exam',async({page})=>{
  await page.route('**/*.workers.dev/**',r=>r.abort());
  await page.goto('/');
  await page.evaluate(()=>{
    localStorage.setItem('srs_chapters_v1',JSON.stringify({nextId:902,chapters:[{id:900,name:'First'},{id:901,name:'Second'}]}));
    localStorage.setItem('srs_settings_v1',JSON.stringify({volume:32,selectedChapterIds:[999],jpStudyMode:'unknown',japaneseCount:500}));
    localStorage.setItem('memory-study-language','en');
  });
  const enter=async()=>{
    await page.locator('#memory-sync-local').click();
    await expect(page.locator('#examOptions')).toBeVisible();
  };
  await enter();
  await expect(page.locator('#jpStudyMode')).toHaveValue('normal');
  await expect(page.locator('#japaneseCount')).toHaveValue('5');
  await expect(page.locator('#chapterSelectList input').first()).toBeChecked();
  const en={englishOrder:'reverse',customCountInput:'13',quizPriorityMode:'important',quizPromptMode:'context',
    wordQuizGroup:'work',enStudyMode:'due',showEnglishLiteral:false,bmFilterCheck:true,ngFilterCheck:true,ngFilterCount:'7'};
  const ja={japaneseRegister:'casual',japaneseSituation:'직장',japanesePriority:'essential',japaneseOrder:'random',
    japaneseCount:'12',jpStudyMode:'free',jpLiteralStart:false,jpFavorite:true,jpRetry:true,jpRetryCount:'4'};
  async function setValues(values){
    await page.evaluate(values=>{
      for(const [id,value] of Object.entries(values)){
        const el=document.getElementById(id);
        if(typeof value==='boolean')el.checked=value;else el.value=value;
        el.dispatchEvent(new Event(el.type==='number'?'input':'change',{bubbles:true}));
      }
    },values);
  }
  await page.locator('#englishQuizHome .study-options').evaluate(el=>el.open=true);
  await setValues(en);
  await page.locator('#chapterSelectList input').nth(1).evaluate(el=>el.click());
  await page.locator('#bizChapterSelectList input').first().evaluate(el=>el.click());
  await page.locator('#studyJapanese').click();
  await setValues(ja);
  await page.reload();
  await enter();
  await expect(page.locator('#quizPane')).toBeHidden();
  await openExamOptions(page);
  await expect(page.locator('#japaneseCount')).toHaveValue('12');
  for(const [id,value] of Object.entries({...en,...ja})){
    if(typeof value==='boolean')await expect(page.locator('#'+id)).toBeChecked({checked:value});
    else await expect(page.locator('#'+id)).toHaveValue(value);
  }
  await page.locator('#studyEnglish').click();
  await expect(page.locator('#quizPane')).toBeHidden();
  await openExamOptions(page);
  await expect(page.locator('#customCountInput')).toHaveValue('13');
  await expect(page.locator('#englishQuizHome .study-options')).toHaveJSProperty('open',true);
  await expect(page.locator('#chapterSelectList input').nth(1)).toBeChecked();
  await expect(page.locator('#bizChapterSelectList input').first()).not.toBeChecked();
  await expect(page.locator('#bizChapterSelectList input').nth(1)).toBeChecked();
  await page.locator('#chapterSelectList input').first().evaluate(el=>el.click());
  await openExamOptions(page);
  await page.locator('#enStudyMode').selectOption('normal');
  await page.reload();
  await enter();
  await expect(page.locator('#chapterSelectList input').first()).toBeChecked();
  await expect(page.locator('#enStudyMode')).toHaveValue('normal');
  await expect(page.locator('#jpStudyMode')).toHaveValue('free');
  expect(await page.evaluate(()=>JSON.parse(localStorage.srs_settings_v1).volume)).toBe(32);
});
