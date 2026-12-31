const {openExamOptions}=require('./exam-options');
const { test, expect } = require('@playwright/test');

async function localApp(page, legacy = []) {
  await page.route('**/*', async route => {
    if (new URL(route.request().url()).origin !== new URL(page.url()).origin && page.url() !== 'about:blank') {
      return route.fulfill({ status: 204 });
    }
    return route.continue();
  });
  await page.addInitScript(records => {
    if (localStorage.getItem('error-library-fixture')) return;
    localStorage.setItem('error-library-fixture', '1');
    localStorage.setItem('srs_cards_v2', JSON.stringify({ nextId: 42002, cards: [
      { id: 42001, en: 'I am ready.', ko: '준비됐습니다.', chapterId: 42, stage: 0, dueAt: 0 }
    ] }));
    localStorage.setItem('srs_chapters_v1', JSON.stringify({ chapters: [{ id: 42, name: '일반 업무' }], nextId: 43 }));
    localStorage.setItem('srs_error_history_v1', JSON.stringify({ version: 1, records }));
  }, legacy);
  await page.goto('./');
  await page.locator('#memory-sync-local').click();
  // The setup screen is visible before bootstrap finishes loading app.js.
  await page.waitForFunction(() => typeof window.memoryStudySession?.isActive === 'function');
  await openExamOptions(page);
  await expect(page.locator('#practiceBtn')).toBeVisible();
}

async function allRecords(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('memory-app-error-library', 1);
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('records')) { db.close(); resolve([]); return; }
      const query = db.transaction('records').objectStore('records').getAll();
      query.onsuccess = () => { db.close(); resolve(query.result); };
      query.onerror = () => { db.close(); reject(query.error); };
    };
    request.onupgradeneeded = () => {
      request.transaction.abort();
    };
    request.onerror = () => {
      if (request.error.name === 'AbortError') resolve([]);
      else reject(request.error);
    };
  }));
}

test('wrong attempts are incremental, offline and durable while correct answers and overrides are excluded', async ({ page, context }) => {
  await localApp(page);
  const extraRequests = [];
  page.on('request', request => {
    if (request.method() === 'POST') extraRequests.push(request.url());
  });
  await context.setOffline(true);
  await openExamOptions(page);
  await page.locator('#practiceBtn').click();
  await page.locator('#answerInput').fill('I am ready.');
  await page.locator('#checkBtn').click();
  await expect(page.locator('#doneScreen')).toBeVisible();
  expect(await allRecords(page)).toEqual([]);

  async function answer(input) {
    await page.locator('#answerInput').fill(input);
    await page.locator('#checkBtn').click();
  }
  await page.locator('#restartBtn').click();
  await openExamOptions(page);
  await page.locator('#practiceBtn').click();
  await answer('manual correction');
  await page.locator('#markCorrectBtn').click();
  await expect(page.locator('#doneScreen')).toBeVisible();
  expect(await allRecords(page)).toEqual([]);

  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    window.analysisAdds = 0;
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'records') window.analysisAdds++;
      return add.apply(this, args);
    };
  });
  await page.locator('#restartBtn').click();
  await openExamOptions(page);
  await page.locator('#practiceBtn').click();
  await answer('  I ready.  ');
  await page.locator('#nextBtn').click();
  await expect(page.locator('#boxBadge')).toContainText('1단계');
  await page.waitForTimeout(350);
  await answer('  I ready.  ');
  await page.locator('#skipRetestBtn').click();
  await expect.poll(async () => (await allRecords(page)).length).toBe(2);
  const records = await allRecords(page);
  expect(await page.evaluate(() => analysisAdds)).toBe(2);
  expect(new Set(records.map(record => record.id)).size).toBe(2);
  for (const record of records) {
    expect(record).toMatchObject({ cardId: 42001, en: 'I am ready.', ko: '준비됐습니다.',
      answer: '  I ready.  ', category: '일반 업무', pending: 1 });
    expect(record.at).toBeGreaterThan(0);
  }
  expect(records.map(record => record.testType).sort()).toEqual(['practice', 'retest-1']);
  expect(extraRequests).toEqual([]);

  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('srs_cards_v2'));
    state.cards[0].en = 'A new answer.';
    localStorage.setItem('srs_cards_v2', JSON.stringify(state));
  });
  expect(await allRecords(page)).toEqual(records);
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('srs_cards_v2'));
    state.cards = [];
    localStorage.setItem('srs_cards_v2', JSON.stringify(state));
  });
  await context.setOffline(false);
  await page.reload();
  if (await page.locator('#memory-sync-local').isVisible()) await page.locator('#memory-sync-local').click();
  await expect.poll(() => allRecords(page)).toEqual(records);
});

test('settings migrates only evidenced legacy rows and acknowledges successful batches only', async ({ page }) => {
  const legacy = Array.from({ length: 17 }, (_, i) => ({
    at: 1750000000000 + i, referenceAnswer: 'I am ready.', actualAnswer: 'legacy ' + i
  }));
  await localApp(page, [
    { cardId: 42001, errorType: 'tense', occurrences: legacy },
    { cardId: 42001, errorType: 'article', occurrences: [legacy[0], { ...legacy[0], at: legacy[0].at + 100, analysisCaptured: true }] },
    { cardId: 42001, errorType: 'word', count: 7, referenceAnswer: 'aggregate only' }
  ]);
  await page.locator('#tabSettings').click();
  const status = page.locator('#chatgptErrorRefreshStatus');
  await expect(status).toContainText('미반영 17건');
  expect((await allRecords(page))[0]).toMatchObject({ ko: null, testType: null, category: null });
  await page.evaluate(() => {
    window.sentIds = [];
    window.memoryUploadErrorRecords = async records => {
      sentIds.push(records.map(record => record.id));
      if (sentIds.length === 2) throw Error('synthetic outage');
      return { confirmed: records.map(record => record.id) };
    };
  });
  const button = page.locator('#chatgptErrorRefreshButton');
  await button.click();
  await expect(status).toContainText('갱신 실패');
  await expect(status).toContainText('미반영 1건');
  await button.click();
  await expect(status).toContainText('갱신 성공');
  await expect(status).toContainText('미반영 0건');
  await expect(status).toContainText('마지막 성공');
  await button.click();
  await expect(status).toContainText('갱신할 오답이 없습니다.');
  const batches = await page.evaluate(() => sentIds);
  expect(batches.map(ids => ids.length)).toEqual([16, 1, 1]);
  expect(batches[1]).toEqual(batches[2]);
});

test('a local storage failure is visible and never blocks advancement', async ({ page }) => {
  await localApp(page);
  await page.evaluate(() => {
    window.restoreOpen = indexedDB.open.bind(indexedDB);
    indexedDB.open = () => { throw Error('synthetic storage failure'); };
  });
  await openExamOptions(page);
  await page.locator('#practiceBtn').click();
  await page.locator('#answerInput').fill('I ready.');
  await page.locator('#checkBtn').click();
  await page.locator('#nextBtn').click();
  await expect(page.locator('#boxBadge')).toContainText('1단계');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('memory_error_library_storage_failure_v1'))).toBe('1');
  await page.evaluate(() => { indexedDB.open = restoreOpen; });
  for (const stage of [1, 2]) {
    await expect(page.locator('#boxBadge')).toContainText(stage + '단계');
    await page.waitForTimeout(350);
    await page.locator('#answerInput').fill('I ready.');
    await page.locator('#checkBtn').click();
    await page.locator('#skipRetestBtn').click();
  }
  await expect(page.locator('#doneScreen')).toBeVisible();
  await page.locator('#restartBtn').click();
  await page.locator('#tabSettings').click();
  await expect(page.locator('#chatgptErrorRefreshStatus')).toContainText('오답 저장 실패 기록');
  await expect(page.locator('#chatgptErrorRefreshStatus')).toContainText('미반영 3건');
});

test('backup download and restore preserve IndexedDB records without overwriting existing answers', async ({ page, browser }) => {
  const confirmed = { id:'11111111-1111-4111-8111-111111111111', cardId:42001, en:'I am ready.',
    ko:'준비됐습니다.', answer:'  I ready.  ', at:1750000000000, testType:'practice', category:'일반 업무', pending:0 };
  const queued = { ...confirmed, id:'22222222-2222-4222-8222-222222222222', answer:'Still learning.',
    at:1750000001000, pending:1 };
  const archive = { version:1, records:[confirmed,queued], lastSuccess:'2026-10-31T00:00:00.000Z' };
  await localApp(page);
  await page.evaluate(data => MemoryErrorLibrary.restore(data), archive);
  await page.locator('#tabSettings').click();
  const [download] = await Promise.all([page.waitForEvent('download'),page.locator('#backupBtn').click()]);
  const path = await download.path();

  const device = await browser.newContext();
  try {
    const receiver = await device.newPage();
    await localApp(receiver);
    await receiver.locator('#tabSettings').click();
    await expect(receiver.locator('#restoreBtn')).toBeVisible();
    receiver.once('dialog', dialog => dialog.accept());
    await receiver.locator('#restoreFile').setInputFiles(path);
    await expect(receiver.locator('#memory-sync-local')).toBeVisible();
    await receiver.locator('#memory-sync-local').click();
    await openExamOptions(receiver);
    await expect(receiver.locator('#practiceBtn')).toBeVisible();
    expect(await receiver.evaluate(() => MemoryErrorLibrary.backup())).toEqual(archive);
    await receiver.evaluate(data => MemoryErrorLibrary.restore(data), archive);
    expect(await receiver.evaluate(() => MemoryErrorLibrary.backup())).toEqual(archive);

    const conflict = { ...confirmed, answer:'Different answer' };
    const additional = { ...queued, id:'33333333-3333-4333-8333-333333333333' };
    const accepted = await receiver.evaluate(async records => {
      try { await MemoryErrorLibrary.restore({ version:1, records }); return true; }
      catch { return false; }
    }, [additional, conflict]);
    expect(accepted).toBe(false);
    expect(await receiver.evaluate(() => MemoryErrorLibrary.backup())).toEqual(archive);
  } finally {
    await device.close();
  }
});

test('learning can finish while the cloud KV quota is paused', async ({ page }) => {
  const syncRequests = [];
  await page.route('https://toeic-cloud-sync.tsta32.workers.dev/**',route=>route.abort());
  page.on('request', request => {
    if (new URL(request.url()).hostname === 'toeic-cloud-sync.tsta32.workers.dev') syncRequests.push(request.url());
  });
  await page.addInitScript(() => {
    localStorage.setItem('memory_sync_code_v1','quota_browser_fixture');
    localStorage.setItem('memory_sync_limits_v1',JSON.stringify({read:Date.now()+60000,write:Date.now()+60000}));
    localStorage.setItem('srs_cards_v2',JSON.stringify({nextId:42,cards:[
      {id:41,en:'I am ready.',ko:'준비됐습니다.',chapterId:42,stage:0,dueAt:0}
    ]}));
    localStorage.setItem('srs_chapters_v1',JSON.stringify({chapters:[{id:42,name:'일반 업무'}],nextId:43}));
  });
  await page.goto('./');
  await openExamOptions(page);
  await page.locator('#practiceBtn').click();
  await page.locator('#answerInput').fill('I am ready.');
  await page.locator('#checkBtn').click();
  await expect(page.locator('#doneScreen')).toBeVisible();
  expect(syncRequests).toEqual([]);
});
