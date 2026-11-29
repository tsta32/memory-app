(function (root) {
  'use strict';

  const databaseName = 'memory-app-error-library';
  let opened;
  let failures = [];
  const warningKey = 'memory_error_library_storage_failure_v1';
  let storageFailed = false;
  try { storageFailed = localStorage.getItem(warningKey) === '1'; } catch {}

  function warnStorage() {
    storageFailed = true;
    try { localStorage.setItem(warningKey, '1'); } catch {}
  }
  let migration;
  const maxBatch = 16;

  function open() {
    if (opened) return opened;
    opened = new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('records', { keyPath: 'id' });
        store.createIndex('pending', 'pending');
        request.result.createObjectStore('metadata');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); opened = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => { opened = null; throw error; });
    return opened;
  }

  async function transaction(names, mode, execute) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode);
      const result = execute(tx);
      tx.oncomplete = () => resolve(result());
      tx.onabort = () => reject(tx.error || Error('storage'));
    });
  }

  function add(records) {
    return transaction(['records'], 'readwrite', tx => {
      const store = tx.objectStore('records');
      for (const record of records) {
        const request = store.add({ ...record, pending: 1 });
        request.onerror = event => {
          if (request.error.name === 'ConstraintError') {
            event.preventDefault();
            event.stopPropagation();
          }
        };
      }
      return () => undefined;
    });
  }

  function capture(details) {
    try {
      const record = { ...details, id: details.id || crypto.randomUUID() };
      void add([record]).catch(() => {
        failures.push(record);
        warnStorage();
      });
      return true;
    } catch {
      warnStorage();
      return false;
    }
  }

  async function importLegacy(history) {
    const distinct = new Set();
    let batch = [];
    for (const group of history) {
      if (typeof group?.cardId !== 'number' || !Number.isSafeInteger(group.cardId)) continue;
      for (const item of Array.isArray(group.occurrences) ? group.occurrences : []) {
        if (!item || item.analysisCaptured || !Number.isFinite(item.at) || item.at <= 0 ||
            typeof item.referenceAnswer !== 'string' || typeof item.actualAnswer !== 'string') continue;
        const occurrence = JSON.stringify([group.cardId, item.at, item.referenceAnswer, item.actualAnswer]);
        if (distinct.has(occurrence)) continue;
        distinct.add(occurrence);
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(occurrence));
        const id = 'legacy-' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
        batch.push({ id, cardId: group.cardId, at: item.at, en: item.referenceAnswer,
          answer: item.actualAnswer, ko: null, testType: null, category: null });
        if (batch.length === 64) {
          await add(batch);
          batch = [];
        }
      }
    }
    if (batch.length) await add(batch);
  }

  function migrate(history) {
    if (!migration) migration = importLegacy(history).catch(error => { migration = null; throw error; });
    return migration;
  }

  function counts() {
    return transaction(['records', 'metadata'], 'readonly', tx => {
      const store = tx.objectStore('records');
      const total = store.count();
      const pending = store.index('pending').count(1);
      const last = tx.objectStore('metadata').get('lastSuccess');
      return () => ({ total: total.result, pending: pending.result, last: last.result });
    });
  }

  function pendingBatch() {
    return transaction(['records'], 'readonly', tx => {
      const request = tx.objectStore('records').index('pending').getAll(1, maxBatch);
      return () => request.result.map(({ pending, ...record }) => record);
    });
  }

  function acknowledge(records) {
    return transaction(['records'], 'readwrite', tx => {
      const store = tx.objectStore('records');
      for (const record of records) store.put({ ...record, pending: 0 });
      return () => undefined;
    });
  }

  function markSuccess(at) {
    return transaction(['metadata'], 'readwrite', tx => {
      tx.objectStore('metadata').put(at, 'lastSuccess');
      return () => undefined;
    });
  }

  function install({ history, send }) {
    const button = document.getElementById('chatgptErrorRefreshButton');
    const status = document.getElementById('chatgptErrorRefreshStatus');
    if (!button || !status) return;
    let busy = false;

    async function show(message) {
      try {
        const { total, pending, last } = await counts();
        status.textContent = message + ' · 이 기기 ' + total + '건 · 미반영 ' + pending + '건' +
          (last ? ' · 마지막 성공 ' + new Date(last).toLocaleString() : ' · 마지막 성공 없음') +
          (storageFailed ? ' · 오답 저장 실패 기록이 있습니다.' : '');
      } catch {
        status.textContent = message + ' · 이 기기의 오답 저장소를 읽을 수 없습니다.';
      }
    }

    async function prepare() {
      if (failures.length) {
        const retry = failures.slice();
        await add(retry);
        failures = failures.slice(retry.length);
      }
      await migrate(history());
    }

    document.getElementById('tabSettings')?.addEventListener('click', async () => {
      if (busy) return;
      try { await prepare(); if (!busy) await show('갱신 대기'); }
      catch { warnStorage(); await show('오답 기록을 읽거나 저장하지 못했습니다.'); }
    });

    button.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      button.disabled = true;
      let committed = 0;
      try {
        await show('갱신 중');
        await prepare();
        for (;;) {
          let records = await pendingBatch();
          if (!records.length) break;
          const encoder = new TextEncoder();
          while (records.length > 1 && encoder.encode(JSON.stringify(records)).length > 400000) {
            records = records.slice(0, Math.ceil(records.length / 2));
          }
          const result = await send(records);
          if (!Array.isArray(result.confirmed) || result.confirmed.length !== records.length ||
              new Set(result.confirmed).size !== records.length ||
              !records.every(record => result.confirmed.includes(record.id))) throw Error('receipt');
          await acknowledge(records);
          committed += records.length;
          await show('갱신 중 · ' + committed + '건 확인');
        }
        if (committed) await markSuccess(new Date().toISOString());
        await show(committed ? '갱신 성공 · ' + committed + '건 확인' : '갱신할 오답이 없습니다.');
      } catch {
        await show('갱신 실패 · ' + committed + '건 확인 · 남은 기록은 다시 시도할 수 있습니다.');
      } finally {
        busy = false;
        button.disabled = false;
      }
    });
  }

  root.MemoryErrorLibrary = { capture, install };
})(window);
