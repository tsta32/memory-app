const catalogPath = 'error-library/catalog.json';
const pageLimit = 64 * 1024;
const encoder = new TextEncoder();
const serialize = value => JSON.stringify(value) + '\n';
const byteLength = value => encoder.encode(value).length;
const envelopeSize = count => byteLength(serialize({version: 1, recordCount: count, records: []}));
const pagePath = index => 'error-library/catalog/part-' + String(index).padStart(6, '0') + '.json';

async function appendCatalog(catalog, added, count, readPage, valid) {
  function validateRecords(records) {
    if (!Array.isArray(records) || !records.every(valid) ||
        new Set(records.map(record => record.id)).size !== records.length) {
      throw Error('Invalid error catalog records');
    }
  }
  if (!catalog && count !== 0) throw Error('Missing error catalog');
  if (catalog && (catalog.version !== 1 || catalog.recordCount !== count)) {
    throw Error('Error catalog count mismatch');
  }
  const inline = catalog?.records ?? [];
  if (!catalog?.parts) {
    validateRecords(inline);
    if (inline.length !== count) throw Error('Error catalog count mismatch');
    const records = [...inline, ...added];
    validateRecords(records);
    const content = serialize({version: 1, recordCount: records.length, records});
    if (byteLength(content) <= pageLimit) return [{path: catalogPath, content}];
  }

  const parts = catalog?.parts ? [...catalog.parts] : [];
  for (const [index, part] of parts.entries()) {
    if (part.path !== pagePath(index + 1) || !Number.isSafeInteger(part.recordCount) || part.recordCount < 1) {
      throw Error('Invalid error catalog index');
    }
  }
  if (parts.length && parts.reduce((sum, part) => sum + part.recordCount, 0) !== count) {
    throw Error('Error catalog index count mismatch');
  }

  const entries = [];
  let records = [];
  if (parts.length) {
    const tail = parts.pop();
    const page = await readPage(tail.path);
    records = page?.records;
    validateRecords(records);
    if (page.version !== 1 || records.length !== tail.recordCount || page.recordCount !== records.length) {
      throw Error('Invalid error catalog page');
    }
  }

  function flush() {
    const path = pagePath(parts.length + 1);
    parts.push({path, recordCount: records.length});
    entries.push({path, content: serialize({version: 1, recordCount: records.length, records})});
    records = [];
  }
  let recordBytes = records.reduce((sum, record) => sum + byteLength(JSON.stringify(record)), 0);
  for (const record of catalog?.parts ? added : [...inline, ...added]) {
    const size = byteLength(JSON.stringify(record));
    const nextCount = records.length + 1;
    if (records.length && envelopeSize(nextCount) + recordBytes + size + records.length > pageLimit) {
      flush();
      recordBytes = 0;
    }
    records.push(record);
    recordBytes += size;
  }
  if (records.length) flush();
  entries.push({path: catalogPath, content: serialize({version: 1, recordCount: count + added.length, parts})});
  return entries;
}

const recordRoot = 'error-library/records';
const statusPath = 'error-library/status.json';
const idPattern = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|legacy-[0-9a-f]{64})$/;
const fields = ['id', 'cardId', 'en', 'ko', 'answer', 'at', 'testType', 'category'];
const testTypes = new Set(['regular', 'retry', 'practice', 'retest-1', 'retest-2', 'business']);
const shaPattern = /^[0-9a-f]{40}$/;

function valid(record) {
  return record && Object.keys(record).length === fields.length && fields.every(key => Object.hasOwn(record, key)) &&
    typeof record.id === 'string' && idPattern.test(record.id) &&
    (record.cardId === null || Number.isSafeInteger(record.cardId) && record.cardId > 0) &&
    Number.isSafeInteger(record.at) && record.at > 0 && record.at <= 8640000000000000 &&
    typeof record.answer === 'string' &&
    ['en', 'ko', 'category'].every(key => record[key] === null || typeof record[key] === 'string') &&
    (record.testType === null || testTypes.has(record.testType));
}

function parse(entry) {
  if (entry.type !== 'file' || entry.encoding !== 'base64') throw Error('Unexpected private entry');
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(
    Uint8Array.from(atob(entry.content), char => char.charCodeAt(0))
  ));
}

function pathFor(id) {
  return recordRoot + '/' + id.replace(/^legacy-/, '').slice(0, 2) + '/' + id + '.json';
}

async function publishErrors(records, github, verifyDestination) {
  if (!Array.isArray(records) || records.length < 1 || records.length > 16 ||
      !records.every(valid) || new Set(records.map(record => record.id)).size !== records.length) {
    return { status: 400, data: { reason: 'invalid-records' } };
  }

  async function read(path, revision) {
    try { return await github('/contents/' + path + '?ref=' + revision); }
    catch (error) {
      if (error.upstreamStatus === 404) return null;
      throw error;
    }
  }

  if (!await verifyDestination()) return { status: 409, data: { reason: 'destination' } };
  const head = (await github('/git/ref/heads/main')).object.sha;
  if (!shaPattern.test(head)) throw Error('Invalid private head');
  const existing = await Promise.all(records.map(record => read(pathFor(record.id), head)));
  const next = [];
  for (const [index, record] of records.entries()) {
    if (!existing[index]) {
      next.push(record);
      continue;
    }
    const saved = parse(existing[index]);
    if (!valid(saved) || fields.some(key => saved[key] !== record[key])) {
      return { status: 409, data: { reason: 'record-conflict' } };
    }
  }

  const confirmed = records.map(record => record.id);
  const statusEntry = await read(statusPath, head);
  const previousStatus = statusEntry && parse(statusEntry);
  if (previousStatus) {
    if (previousStatus.version !== 1 || !Number.isSafeInteger(previousStatus.recordCount) ||
        previousStatus.recordCount < records.length - next.length) throw Error('Invalid private status');
  } else if (await read(recordRoot, head)) {
    throw Error('Missing private status');
  }
  const catalogEntry = await read(catalogPath, head);
  const catalog = catalogEntry && parse(catalogEntry);
  const previousCount = previousStatus?.recordCount || 0;
  if ((!catalog && previousCount) || (catalog && catalog.recordCount !== previousCount)) {
    return { status: 409, data: { reason: 'catalog-out-of-sync' } };
  }
  if (!next.length) return { status: 200, data: { confirmed } };
  const catalogEntries = await appendCatalog(catalog, next, previousCount, async path => {
    const entry = await read(path, head);
    return entry && parse(entry);
  }, valid);

  const status = { version: 1, updatedAt: new Date().toISOString(),
    recordCount: (previousStatus?.recordCount || 0) + next.length, lastBatchAdded: next.length };
  const base = await github('/git/commits/' + head);
  const tree = [
    ...next.map(record => ({ path: pathFor(record.id), content: JSON.stringify(record) + '\n' })),
    ...catalogEntries,
    { path: statusPath, content: JSON.stringify(status, null, 2) + '\n' }
  ].map(entry => ({ mode: '100644', type: 'blob', ...entry }));
  if (!await verifyDestination()) return { status: 409, data: { reason: 'destination' } };
  const createdTree = await github('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: base.tree.sha, tree }) });
  const commit = await github('/git/commits', { method: 'POST',
    body: JSON.stringify({ message: 'Append private error records', tree: createdTree.sha, parents: [head] }) });
  if (!shaPattern.test(commit.sha)) throw Error('Invalid private commit');
  if (!await verifyDestination()) return { status: 409, data: { reason: 'destination' } };
  try {
    const updated = await github('/git/refs/heads/main', { method: 'PATCH',
      body: JSON.stringify({ sha: commit.sha, force: false }) });
    if (updated.object.sha !== commit.sha) throw Error('Private commit not confirmed');
  } catch (error) {
    if ([409, 422].includes(error.upstreamStatus)) return { status: 409, data: { reason: 'retry' } };
    throw error;
  }
  return { status: 200, data: { confirmed } };
}

const repository = 'tsta32/memory-app-private';
const workflow = 'private-sentence-library.yml';
const apiRoot = 'https://api.github.com/repos/' + repository;
const validHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const verifyStep = 'Verify published bytes for ChatGPT Work';

function reply(origin, status, data) {
  return new Response(data === null ? null : JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      Vary: 'Origin'
    }
  });
}

async function authenticate(refreshKey, configuredHash) {
  if (!validHash(refreshKey) || !validHash(configuredHash)) return false;
  const actual = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(refreshKey)));
  let difference = 0;
  for (let i = 0; i < actual.length; i++) difference |= actual[i] ^ parseInt(configuredHash.slice(i * 2, i * 2 + 2), 16);
  return difference === 0;
}

async function github(token, path, options = {}) {
  const response = await fetch(apiRoot + path, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      'User-Agent': 'Memory-App-Private-Refresh',
      'X-GitHub-Api-Version': '2026-03-10'
    },
    // Workers supports manual redirects. The status check below rejects them.
    redirect: 'manual',
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) {
    throw Object.assign(Error('GitHub request failed'), { upstreamStatus: response.status });
  }
  return response.json();
}

async function status(token, runId, expectedHash) {
  const run = await github(token, '/actions/runs/' + runId);
  if (run.id !== runId || run.event !== 'workflow_dispatch' || run.head_branch !== 'main' ||
      ![ '.github/workflows/' + workflow, '.github/workflows/' + workflow + '@main' ].includes(run.path)) {
    return { state: 'failed', reason: 'invalid-run' };
  }
  if (run.status !== 'completed') return { state: 'pending' };
  if (run.conclusion !== 'success') return { state: 'failed', reason: 'workflow' };
  const { jobs } = await github(token, '/actions/runs/' + runId + '/attempts/' + run.run_attempt + '/jobs');
  if (!jobs.some(job => job.conclusion === 'success' &&
      job.steps?.some(step => step.name === verifyStep && step.conclusion === 'success'))) {
    return { state: 'failed', reason: 'verification' };
  }
  const head = await github(token, '/git/ref/heads/main');
  const entry = await github(token, '/contents/memory-library/status.json?ref=' + encodeURIComponent(head.object.sha));
  if (entry.encoding !== 'base64') return { state: 'failed', reason: 'verification' };
  const receipt = JSON.parse(atob(entry.content));
  if (receipt.workflowRunId !== String(runId) || receipt.workflowRunAttempt !== String(run.run_attempt) ||
      receipt.version !== 1 || receipt.source !== 'worker-get' || receipt.snapshotVersion !== 1 ||
      receipt.hashVersion !== 1 || receipt.storageKeyCount !== 7 || !validHash(receipt.catalogSha256) ||
      !(Date.parse(receipt.checkedAt) >= Date.parse(run.created_at) && Date.parse(receipt.checkedAt) <= Date.now()) ||
      !Number.isSafeInteger(receipt.conflictCount) || receipt.conflictCount < 0) {
    return { state: 'failed', reason: 'verification' };
  }
  if (receipt.conflictCount !== 0) return { state: 'failed', reason: 'conflicts' };
  if (receipt.snapshotSha256 !== expectedHash) return { state: 'failed', reason: 'snapshot-changed' };
  return { state: 'success', checkedAt: receipt.checkedAt, revision: head.object.sha };
}

async function privateDestination(token) {
  const repo = await github(token, '');
  return repo.full_name === repository && repo.private === true &&
    repo.visibility === 'private' && repo.default_branch === 'main';
}

async function readLimited(request, limit) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0, raw = '';
  for (;;) {
    const item = await reader.read();
    if (item.done) return raw + decoder.decode();
    bytes += item.value.byteLength;
    if (bytes > limit) { await reader.cancel(); return null; }
    raw += decoder.decode(item.value, { stream: true });
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (!origin || origin !== env.APP_ORIGIN) return new Response(null, { status: 403 });
    if (request.method === 'OPTIONS') return reply(origin, 204, null);
    if (request.method !== 'POST') return reply(origin, 405, { reason: 'method' });
    const path = new URL(request.url).pathname;
    if (path !== '/start' && path !== '/status' && path !== '/errors') return reply(origin, 404, { reason: 'path' });
    const token = path === '/errors' ? env.ERROR_LIBRARY_GITHUB_TOKEN || env.GITHUB_TOKEN : env.GITHUB_TOKEN;
    if (!token || !validHash(env.REFRESH_KEY_SHA256) || !env.REFRESH_LIMIT) {
      return reply(origin, 503, { reason: 'unconfigured' });
    }
    let stage = 'request';
    try {
      const allowed = await env.REFRESH_LIMIT.limit({ key: path + ':' + (request.headers.get('CF-Connecting-IP') || 'unknown') });
      if (!allowed.success) return reply(origin, 429, { reason: 'limited' });
      const limit = path === '/errors' ? 524288 : 1024;
      if (Number(request.headers.get('Content-Length')) > limit) return reply(origin, 413, { reason: 'invalid-request' });
      const raw = await readLimited(request, limit);
      if (raw === null) return reply(origin, 413, { reason: 'invalid-request' });
      let body;
      try { body = JSON.parse(raw); } catch { return reply(origin, 400, { reason: 'invalid-request' }); }
      if (!body || !await authenticate(body.refreshKey, env.REFRESH_KEY_SHA256)) {
        return reply(origin, 401, { reason: 'unauthorized' });
      }
      if (path === '/errors') {
        stage = 'error-library';
        const result = await publishErrors(body.records, (endpoint, options) => github(token, endpoint, options),
          () => privateDestination(token));
        return reply(origin, result.status, result.data);
      }
      if (!validHash(body.snapshotSha256)) return reply(origin, 400, { reason: 'invalid-request' });
      if (path === '/start') {
        stage = 'repository';
        if (!await privateDestination(token)) {
          return reply(origin, 409, { reason: 'destination' });
        }
        stage = 'dispatch';
        const run = await github(env.GITHUB_TOKEN, '/actions/workflows/' + workflow + '/dispatches', {
          method: 'POST',
          body: JSON.stringify({ ref: 'main' })
        });
        if (!Number.isSafeInteger(run.workflow_run_id) || run.workflow_run_id <= 0) throw Error('Missing run id');
        return reply(origin, 202, { runId: run.workflow_run_id });
      }
      if (!Number.isSafeInteger(body.runId) || body.runId <= 0) return reply(origin, 400, { reason: 'invalid-request' });
      stage = 'status';
      return reply(origin, 200, await status(env.GITHUB_TOKEN, body.runId, body.snapshotSha256));
    } catch (error) {
      return reply(origin, 502, {
        reason: 'github',
        stage,
        ...(Number.isInteger(error?.upstreamStatus) && { upstreamStatus: error.upstreamStatus })
      });
    }
  }
};
