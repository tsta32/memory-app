const {test,expect}=require('@playwright/test');
const path=require('node:path');
test('reading registration, explicit analysis, approval and quiz (isolated fixture)',async({page})=>{
  await page.route('**/reading-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html data-reading-vocab="enabled"><body><div><button id="tabAllWords">전체 단어</button></div></body></html>'}));
  await page.goto('/reading-fixture');
  for(const name of ['word-quiz.js','storage-capacity.js','reading-vocab-ui.js'])
    await page.addScriptTag({path:path.join(__dirname,'../..',name)});
  await page.evaluate(()=>{
    window.analysisCalls=0;window.credits=0;
    window.MemoryReadingVocabUI.mount({
      blocked:()=>false,count:()=>5,schedule:(s,v,t)=>({stage:1,dueAt:t+86400000,everAnswered:true}),
      credit:()=>window.credits++,close:()=>{},capacity:()=>true,
      analyze:async items=>{window.analysisCalls++;return items.map(p=>({id:p.id,base:'run',meaning:'운영하다',example:'They run a small repair shop.',translation:'그들은 작은 수리점을 운영한다.',highlight:'run'}));}
    });
  });
  await expect(page.getByRole('button',{name:'템플릿 단어'})).toBeVisible();
  await page.getByRole('button',{name:'독해 단어',exact:true}).click();
  await page.getByRole('button',{name:'직접 등록'}).click();
  await page.getByLabel('등록할 영어 표현').fill('run');
  await page.getByLabel('한국어 뜻 (직접 입력 시 필수)').fill('운영하다');
  await page.getByRole('button',{name:'등록 대기함에 추가'}).click();
  expect(await page.evaluate(()=>window.analysisCalls)).toBe(0);
  await page.getByLabel('run 선택').check();
  await page.getByRole('button',{name:'선택 일괄 AI 분석'}).click();
  await expect(page.getByLabel('기본형')).toHaveValue('run');
  expect(await page.evaluate(()=>window.analysisCalls)).toBe(1);
  await page.getByRole('button',{name:'승인',exact:true}).click();
  await page.getByRole('button',{name:'시험 시작'}).click();
  await page.getByLabel('한국어 뜻',{exact:true}).fill('운영 하다');
  await page.getByRole('button',{name:'정답 확인'}).click();
  await expect(page.getByRole('heading',{name:'정답',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>window.credits)).toBe(1);
  await page.getByRole('button',{name:'다음',exact:true}).click();
  await expect(page.getByRole('heading',{name:'시험 완료'})).toBeVisible();
});
