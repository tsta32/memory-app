import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { test } from 'node:test';
import { publishErrors } from '../workers/chatgpt-refresh/error-library.mjs';
import { appendCatalog, catalogPath } from '../workers/chatgpt-refresh/error-catalog.mjs';
import { valid } from '../workers/chatgpt-refresh/error-library.mjs';
import relay from '../workers/chatgpt-refresh/index.mjs';

const reference = 'a'.repeat(40);
const record = () => ({ id: randomUUID(), cardId: 42, en: 'I am ready.', ko: '준비됐습니다.',
  answer: '  I ready.  ', at: 1750000000000, testType: 'practice', category: '업무' });

function repository() {
  let head = reference;
  const versions = new Map([[head, new Map()]]);
  const parents = new Map();
  let created = 0;
  let rejectAck = false;
  let race;
  const failure = code => Object.assign(Error('mock GitHub'), { upstreamStatus: code });
  const next = () => (++created).toString(16).padStart(40, '0');
  async function github(path, options = {}) {
    const body = options.body && JSON.parse(options.body);
    if (path === '/git/ref/heads/main') return { object: { sha: head } };
    if (path.startsWith('/contents/')) {
      const [key, revision] = path.slice(10).split('?ref=');
      const content = versions.get(revision).get(key);
      if (!content) throw failure(404);
      return { type: 'file', encoding: 'base64', content: Buffer.from(content).toString('base64') };
    }
    if (path.startsWith('/git/commits/') && !body) return { tree: { sha: path.split('/').at(-1) } };
    if (path === '/git/trees') {
      const sha = next(), tree = new Map(versions.get(body.base_tree));
      for (const item of body.tree) tree.set(item.path, item.content);
      versions.set(sha, tree);
      return { sha };
    }
    if (path === '/git/commits') {
      const sha = next();
      versions.set(sha, versions.get(body.tree));
      parents.set(sha, body.parents[0]);
      return { sha };
    }
    if (path === '/git/refs/heads/main') {
      assert.equal(body.force, false);
      if (race) {
        const compete = race;
        race = null;
        await compete();
      }
      if (parents.get(body.sha) !== head) throw failure(422);
      head = body.sha;
      if (rejectAck) { rejectAck = false; throw failure(502); }
      return { object: { sha: head } };
    }
    assert.fail(path);
  }

  return {
    send: records => publishErrors(records, github, async () => true),
    github,
    unknownOutcome: () => { rejectAck = true; },
    race: fn => { race = fn; },
    files: () => versions.get(head),
    head: () => head
  };
}

test('append-only batches, retries and competing devices retain every distinct answer', async () => {
  const repo = repository();
  const first = record(), second = record(), third = record();
  assert.deepEqual((await repo.send([first])).data.confirmed, [first.id]);
  const firstHead = repo.head();
  assert.equal((await repo.send([first])).status, 200);
  assert.equal(repo.head(), firstHead);
  assert.equal((await repo.send([{ ...first, answer: 'modified' }])).status, 409);
  assert.equal(repo.head(), firstHead);

  repo.race(() => repo.send([second]));
  assert.equal((await repo.send([third])).status, 409);
  assert.deepEqual((await repo.send([third])).data.confirmed, [third.id]);

  const fourth = record();
  repo.unknownOutcome();
  await assert.rejects(repo.send([fourth]), /mock GitHub/);
  assert.equal((await repo.send([fourth])).status, 200);
  const files = [...repo.files()].filter(([name]) => name.startsWith('error-library/records/'));
  assert.deepEqual(new Set(files.map(([, value]) => JSON.parse(value).id)),
    new Set([first.id, second.id, third.id, fourth.id]));
  assert.deepEqual(JSON.parse(files.find(([name]) => name.includes(first.id))[1]), first);
  assert.equal(JSON.parse(repo.files().get('error-library/status.json')).recordCount, 4);
  const catalog = JSON.parse(repo.files().get(catalogPath));
  assert.equal(catalog.recordCount, 4);
  assert.deepEqual(catalog.records, [first, second, third, fourth]);
});

test('large catalogs use bounded parts and append by reading only the last part', async () => {
  const records = Array.from({length: 5000}, (_, index) => ({
    ...record(), at: 1750000000000 + index, answer: '가나다'.repeat(20),
    en: null, ko: null, category: null, testType: null
  }));
  const entries = await appendCatalog(null, records, 0, undefined, valid);
  const files = new Map(entries.map(({path, content}) => [path, content]));
  const index = JSON.parse(files.get(catalogPath));
  assert.equal(index.recordCount, records.length);
  assert.ok(index.parts.length > 1);
  assert.deepEqual(index.parts.flatMap(part => {
    const content = files.get(part.path);
    assert.ok(Buffer.byteLength(content) <= 65536);
    const page = JSON.parse(content);
    assert.equal(page.records.length, part.recordCount);
    return page.records;
  }), records);

  const requests = [];
  const extra = record();
  const appended = await appendCatalog(index, [extra], records.length, path => {
    requests.push(path);
    return JSON.parse(files.get(path));
  }, valid);
  assert.deepEqual(requests, [index.parts.at(-1).path]);
  for (const {path, content} of appended) files.set(path, content);
  const updated = JSON.parse(files.get(catalogPath));
  assert.equal(updated.recordCount, 5001);
  assert.deepEqual(updated.parts.flatMap(part => JSON.parse(files.get(part.path)).records),
    [...records, extra]);
});

test('relay requires authentication, checks private visibility and bounds upload data', async () => {
  const key = 'b'.repeat(64);
  const origin = 'https://app.example';
  const env = { APP_ORIGIN: origin, ERROR_LIBRARY_GITHUB_TOKEN: 'fixture',
    REFRESH_KEY_SHA256: createHash('sha256').update(key).digest('hex'),
    REFRESH_LIMIT: { limit: async () => ({ success: true }) } };
  const send = (body, from = origin) => relay.fetch(new Request('https://relay.example/errors', {
    method: 'POST', headers: { Origin: from }, body: JSON.stringify(body)
  }), env);
  assert.equal((await send({ refreshKey: key, records: [record()] }, 'https://other.example')).status, 403);
  assert.equal((await send({ refreshKey: 'c'.repeat(64), records: [record()] })).status, 401);
  assert.equal((await send({ refreshKey: key, records: [{ ...record(), id: '../escape' }] })).status, 400);
  assert.equal((await send({ refreshKey: key, records: [{ ...record(), answer: '가'.repeat(180000) }] })).status, 413);
  const original = globalThis.fetch;
  try {
    let calls = 0;
    globalThis.fetch = async (url, options) => {
      calls++;
      assert.equal(options.method, undefined);
      assert.equal(url, 'https://api.github.com/repos/tsta32/memory-app-private');
      return Response.json({ private: false });
    };
    assert.equal((await send({ refreshKey: key, records: [record()] })).status, 409);
    assert.equal(calls, 1);
    delete env.ERROR_LIBRARY_GITHUB_TOKEN;
    env.GITHUB_TOKEN = 'existing-fixture';
    globalThis.fetch = async (url,options) => {
      assert.equal(options.headers.Authorization, 'Bearer existing-fixture');
      assert.equal(url, 'https://api.github.com/repos/tsta32/memory-app-private');
      return Response.json({ private: false });
    };
    assert.equal((await send({ refreshKey:key, records:[record()] })).status, 409);
  } finally {
    globalThis.fetch = original;
  }
});
