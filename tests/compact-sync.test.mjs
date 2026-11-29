import assert from 'node:assert/strict';
import { test } from 'node:test';
import Overrides from '../card-overrides.js';
import Integrity from '../sync-integrity.js';
import SyncMerge from '../sync-merge.js';
import preparation from '../scripts/prepare-compact-sync.cjs';
import worker from '../workers/toeic-cloud-sync/worker.mjs';

const generation = '00000000-0000-4000-8000-000000000000';
const devices = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
const code = 'synthetic-compact-profile';
const copy = value => JSON.parse(JSON.stringify(value));
const merger = SyncMerge.create(Integrity.keys, Overrides);
const primary = { id: 23, en: 'Fixture', ko: '시험', context: '시험 중', stage: 2, dueAt: 4, ngCount: 1, chapterId: 8 };
const deleted = { id: 24, en: 'Deleted', ko: '삭제' };

function legacyFixture() {
  let state = { cards: [copy(primary), copy(deleted)], nextId: 25 };
  Overrides.seed(state, []);
  state = edit(state, devices[0], cards => cards.pop());
  return {
    srs_cards_v2: JSON.stringify(state),
    srs_chapters_v1: '{"chapters":[{"id":8,"name":"Fixture"}]}',
    srs_settings_v1: '{}',
    srs_notes_v1: '{"23":[]}',
    srs_trends_v1: '[]',
    srs_biz_sessions_v1: '[]',
    srs_error_history_v1: '{"version":1,"records":[]}',
    __memorySyncSnapshotV1: { version: 1, keys: Integrity.keys.slice().sort() },
  };
}
const edit = (state, device, change) => {
  const next = copy(state);
  change(next.cards);
  Overrides.trackStudy(state, next, false);
  return Overrides.track(state, next, device);
};

test('migration preserves materialized cards and keeps only tombstones and current revisions', () => {
  const legacy = legacyFixture();
  const { slots } = preparation.prepare(legacy, generation, devices);
  const state = JSON.parse(slots[0].data.srs_cards_v2);
  assert.deepEqual(state.cards, [primary]);
  assert.deepEqual(state.deletedCards.map(entry => entry.card.id), [24]);
  assert.equal(state.deletedCards[0].card.en, undefined);
  assert(!Object.hasOwn(state, 'editHistory'));
  assert(!state.compactEdits.heads.some(head => Object.hasOwn(head, 'parents')));
  for (const key of Integrity.keys.slice(1)) assert.equal(slots[0].data[key], legacy[key]);
  assert.throws(() => Overrides.merge(state, JSON.parse(legacy.srs_cards_v2)), /Incompatible/);
  const mismatched = copy(legacy);
  const invalid = JSON.parse(mismatched.srs_cards_v2);
  invalid.cards[0].en = 'Inconsistent projection';
  mismatched.srs_cards_v2 = JSON.stringify(invalid);
  assert.throws(() => preparation.prepare(mismatched, generation, devices), /does not match/);
});

test('offline disjoint edits and study merge, same-field conflicts resolve without historical append', () => {
  const { slots } = preparation.prepare(legacyFixture(), generation, devices);
  const base = JSON.parse(slots[0].data.srs_cards_v2);
  const left = edit(base, devices[0], cards => { cards[0].en = 'iPhone'; cards[0].ngCount++; });
  const right = edit(base, devices[1], cards => { cards[0].ko = '크롬북'; cards[0].ngCount++; });
  const mixed = Overrides.merge(left, right, true);
  assert.equal(mixed.cards[0].en, 'iPhone');
  assert.equal(mixed.cards[0].ko, '크롬북');
  assert.equal(mixed.cards[0].ngCount, 3);
  const old = edit(base, devices[1], cards => { cards[0].en = 'Chromebook'; });
  const conflicted = Overrides.merge(left, old, true);
  assert.deepEqual(new Set(conflicted.editConflicts[0].variants.map(head => head.value)), new Set(['iPhone', 'Chromebook']));
  let resolved = Overrides.resolve(conflicted, Overrides.key(primary), 'en', 'Resolved', devices[0]);
  for (let i = 0; i < 50; i++) resolved = edit(resolved, devices[0], cards => { cards[0].en = 'Revision ' + i; });
  assert.equal(resolved.compactEdits.heads.filter(head => head.field === 'en').length, 1);
  assert.equal(Overrides.merge(resolved, old, true).editConflicts.length, 0);
  assert.equal(Overrides.merge(resolved, old, true).cards[0].en, 'Revision 49');
  const removed = edit(base, devices[0], cards => cards.pop());
  assert.equal(Overrides.merge(removed, base, true).cards.length, 0);
  const concurrent = Overrides.merge(removed, old, true);
  assert.equal(concurrent.cards.length, 0);
  assert.equal(concurrent.editConflicts[0].field, '$presence');
  const restored = Overrides.resolve(concurrent, Overrides.key(primary), '$presence', true, devices[0]);
  assert.equal(restored.cards[0].ko, primary.ko);
  assert.equal(Overrides.merge(restored, removed, true).cards.length, 1);
});

test('two concurrently written Worker slots are isolated and legacy, stale and invalid writes are refused', async () => {
  const initial = legacyFixture();
  const { config, slots } = preparation.prepare(initial, generation, devices);
  const slotKey = index => `compact:${code}:${generation}:${index}`;
  const store = new Map([[slotKey(0), JSON.stringify(slots[0])], [slotKey(1), JSON.stringify(slots[1])],
    ['compact:' + code, JSON.stringify(config)], ['sync:' + code, JSON.stringify(initial)]]);
  const meta = new Map([[slotKey(0), { sequence: 0 }]]);
  const cancelled = new Set();
  const env = { TOEIC_SYNC_KV: {
    get: async (key, type) => type === 'arrayBuffer' ? Buffer.from(store.get(key)) : store.get(key) ?? null,
    getWithMetadata: async (key, options) => {
      assert.equal(options.type, 'stream');
      const value = store.has(key) ? new ReadableStream({
        pull(controller) {
          controller.enqueue(new TextEncoder().encode(store.get(key)));
          controller.close();
        },
        cancel() { cancelled.add(key); },
      }, { highWaterMark: 0 }) : null;
      return { value, metadata: meta.get(key) };
    },
    put: async (key, raw, opts) => { store.set(key, Buffer.from(raw).toString()); meta.set(key, opts?.metadata); },
  } };
  const request = (path, body) => {
    if (path === '/compact' && body.action === 'set') {
      const { device, generation, sequence, revisions, data } = body;
      return worker.fetch(new Request('https://test.invalid/compact/write', { method: 'POST',
        headers: { Authorization: 'Bearer ' + code, 'X-Memory-Device': device, 'X-Memory-Generation': generation },
        body: JSON.stringify({ slot: devices.indexOf(device), sequence, revisions, data }) }), env);
    }
    return worker.fetch(new Request('https://test.invalid' + path,
      { method: 'POST', body: JSON.stringify({ code, ...body }) }), env);
  };
  const changed = slots.map((slot, index) => {
    const data = copy(slot.data);
    data.srs_cards_v2 = JSON.stringify(edit(JSON.parse(data.srs_cards_v2), devices[index], cards => {
      if (index === 0) cards[0].context = 'Updated context';
      else cards[0].ko = '변경';
    }));
    return { action: 'set', generation, device: devices[index], sequence: 1, revisions: { srs_cards_v2: [1, index] }, data };
  });
  assert.deepEqual((await Promise.all(changed.map(body => request('/compact', body)))).map(response => response.status), [200, 200]);
  assert(cancelled.has(slotKey(0)));
  assert(!cancelled.has(slotKey(1)));
  assert.equal((await request('/compact', changed[0])).status, 200);
  assert.equal((await request('/compact', { ...changed[0], data: slots[0].data })).status, 409);
  assert.equal((await request('/compact', { ...changed[0], device: generation })).status, 409);
  assert.equal((await request('/compact', { ...changed[0], generation: devices[1] })).status, 409);
  assert.equal((await request('/', { action: 'set', data: initial })).status, 409);
  assert.equal((await request('/', { action: 'get' })).status, 409);
  assert.equal(store.get('sync:' + code), JSON.stringify(initial));
  const before = store.get(slotKey(0));
  assert.equal((await request('/compact', { ...changed[0], sequence: 2,
    data: { ...changed[0].data, srs_notes_v1: JSON.stringify({ large: 'x'.repeat(1_000_000) }) } })).status, 413);
  assert.equal(store.get(slotKey(0)), before);
  const read = await request('/compact', { action: 'get', device: devices[0] });
  assert.equal(read.headers.get('X-Memory-Sync-Max-Chars'), '1000000');
  const result = await read.json();
  assert.equal(result.profile.slot, 0);
  assert.equal(result.slots.length, 2);
  const merged = merger.compactSnapshots(result.slots);
  const state = JSON.parse(merged.srs_cards_v2);
  assert.equal(state.cards[0].context, 'Updated context');
  assert.equal(state.cards[0].ko, '변경');
  assert.equal(state.editConflicts.length, 0);
  assert.deepEqual(state.deletedCards.map(entry => entry.card.id), [24]);
  assert.equal(Integrity.inspect(merged).conflictCount, 0);
  const remote = await request('/compact', { action: 'get' });
  assert.deepEqual(merger.compactSnapshots((await remote.json()).slots), merged);
});
