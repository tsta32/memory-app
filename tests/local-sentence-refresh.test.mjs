import assert from 'node:assert/strict';
import { test } from 'node:test';
import Delta from '../sync-delta.js';
import Integrity from '../sync-integrity.js';
import Local from '../scripts/refresh-sentence-task-local.cjs';

const code = 'SyntheticCode123';
const generation = 'test-generation';

async function fixture({ wrongGeneration = false, corrupt = false, missing = false,
  racing = false, duplicate = false, lostEdit = false } = {}) {
  const blocks = new Map();
  const slots = [];
  for (const slot of [0, 1]) {
    const activeCard = { id: 1, en: 'Synthetic sentence.', ko: '시험 문장', chapterId: 1 };
    const snapshot = Object.fromEntries(Integrity.keys.map(key => [key, '{}']));
    snapshot.srs_chapters_v1 = JSON.stringify({ chapters: [{ id: 1, name: 'Synthetic' }] });
    snapshot.srs_cards_v2 = JSON.stringify({
      cards: duplicate ? [activeCard, { ...activeCard, userCardKey: 'other' }] : [activeCard],
      compactEdits: {
        generation: wrongGeneration && slot ? 'another-generation' : generation,
        clock: { device: 2 },
        heads: [
          { id: 'edit', entity: 'id:number:1', field: 'ko', value: '시험 문장',
            version: { device: 1 }, origin: 'user', device: 'device' },
          { id: 'deleted', entity: 'id:number:2', cardId: 2, field: '$presence',
            value: { present: false, card: { id: 2 } }, version: { device: 2 }, device: 'device' }
        ]
      }
    });
    if (lostEdit && slot) {
      const state = JSON.parse(snapshot.srs_cards_v2);
      state.compactEdits.heads[0].value = 'Conflicting value under the same record ID';
      snapshot.srs_cards_v2 = JSON.stringify(state);
    }
    const packed = await Delta.pack(snapshot);
    for (const [hash, bytes] of packed.blocks) blocks.set(hash, bytes);
    slots.push({ slot, sequence: 0, revisions: {}, refs: packed.refs });
  }
  let reads = 0;
  return async (url, request) => {
    assert.equal(url.origin, 'https://toeic-cloud-sync.tsta32.workers.dev');
    assert.equal(request.method, 'POST');
    if (url.pathname === '/compact') {
      assert.deepEqual(JSON.parse(request.body), { action: 'get', code });
      reads++;
      if (racing && reads > 1) slots[0].sequence++;
      return Response.json({ profile: { generation }, slots, delta: true });
    }
    assert.match(url.pathname, /^\/delta\/read\/[0-9a-f]{64}$/);
    assert.equal(request.body, undefined);
    assert.equal(request.headers.Authorization, 'Bearer ' + code);
    if (missing) return new Response(null, { status: 404 });
    return new Response(corrupt ? 'incorrect data' : blocks.get(url.pathname.split('/').at(-1)));
  };
}

test('verifies a fresh delta catalog in process, including edit and deletion evidence', async () => {
  const evidence = await Local.refreshLocal(({ catalog, snapshot, evidence }) => {
    assert.equal(catalog.cards.length, 1);
    assert.equal(catalog.cards[0].id, 'id:number:1');
    assert.equal(JSON.parse(snapshot.srs_cards_v2).deletedCards.length, 1);
    return evidence;
  }, { code, fetcher: await fixture() });
  assert.equal(evidence.storageKeys, 7);
  assert.equal(evidence.slots, 2);
  assert.equal(evidence.verified, true);
  assert.match(evidence.catalogSha256, /^[a-f0-9]{64}$/);
  assert.match(evidence.snapshotSha256, /^[a-f0-9]{64}$/);
  assert.ok(Date.parse(evidence.checkedAt) >= Date.parse(evidence.startedAt));
});

for (const [condition, message] of Object.entries({
  wrongGeneration: /generation/i,
  corrupt: /block mismatch/i,
  missing: /sync|worker|read/i,
  racing: /changed during verification/,
  duplicate: /duplicate|conflict/i,
  lostEdit: /conflicting versions/i
})) {
  test('fails closed for ' + condition, async () => {
    const fetcher = await fixture({ [condition]: true });
    await assert.rejects(Local.refreshLocal(() => assert.fail('unverified consumer'), { code, fetcher }), message);
  });
}
