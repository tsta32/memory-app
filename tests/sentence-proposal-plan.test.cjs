'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { plan, applyToReplica } = require('../scripts/plan-sentence-proposal.cjs');

const id = 'id:number:1';
const newId = 'e0a5eedf-d239-4c45-81c7-f200dea83868';
const proposal = {
  kind: 'memory-app-sentence-proposals', version: 1,
  changes: [
    { id, before: { en: 'A baseline.' }, after: { en: 'A revision.' } },
    { id: newId, before: null, after: { en: 'A new card.', ko: '새 카드' } }
  ]
};
const source = { cards: [{ id: 1, en: 'A baseline.', ko: '기준', stage: 4, dueAt: 987 }], nextId: 2 };
const statuses = result => result.map(row => row.status);

test('prepare only approved fields and replay without duplicates', () => {
  const result = applyToReplica(source, [], proposal, 123, 1);
  assert.deepEqual(statuses(result.results), ['ready', 'ready']);
  assert.deepEqual(result.state.cards[0], { ...source.cards[0], en: 'A revision.' });
  assert.equal(source.cards.length, 1);
  assert.equal(result.state.cards.length, 2);
  const retry = applyToReplica(result.state, result.chapters, proposal, 124, 1);
  assert.deepEqual(statuses(retry.results), ['already-applied', 'already-applied']);
  assert.equal(retry.changed, false);
});

test('stale baseline, existing conflict, and deleted additions remain untouched', () => {
  const newer = [{ id, en: 'A device edit.' }];
  assert.deepEqual(statuses(plan(proposal, newer)), ['blocked-baseline', 'ready']);
  assert.deepEqual(statuses(plan(proposal, [{ id, en: 'A baseline.' }], {
    conflicts: [id], deletedIds: [newId]
  })), ['blocked-identity', 'blocked-identity']);
  assert.deepEqual(statuses(plan(proposal, newer, { importedIds: [newId] })), ['blocked-baseline', 'blocked-identity']);
});

test('a duplicate after normalization blocks only the conflicting change', () => {
  assert.deepEqual(statuses(plan(proposal, [{ id, en: 'A baseline.' }, {
    id: 'id:number:2', en: ' A REVISION! '
  }])), ['blocked-duplicate', 'ready']);
  assert.throws(() => plan(proposal, [{ id }, { id }]), /Duplicate catalog identities/);
});

test('a concurrent offline card edit remains a conflict after replica merge', () => {
  const overrides = require('../card-overrides.js');
  const base = overrides.compact(source, 'synthetic-generation');
  const proposed = applyToReplica(base, [], proposal, 123, 1);
  const offline = structuredClone(base);
  offline.cards[0].en = 'An offline revision.';
  const edited = overrides.track(base, offline, 'offline-device');
  const combined = overrides.merge(proposed.state, edited, true);
  const conflict = combined.editConflicts.find(entry => entry.entity === id && entry.field === 'en');
  assert.ok(conflict);
  assert.deepEqual(conflict.variants.map(variant => variant.value).sort(), ['A revision.', 'An offline revision.']);
  assert.equal(combined.cards.find(card => overrides.key(card) === id).dueAt, 987);
  assert.deepEqual(statuses(applyToReplica(combined, [], proposal, 124, 1).results),
    ['blocked-identity', 'already-applied']);
});

test('automatic import defers creation of a chapter that could race an offline chapter ID', () => {
  const withCategory = structuredClone(proposal);
  withCategory.changes[1].after.category = 'New fixture chapter';
  const result = applyToReplica(source, [], withCategory, 123, 1);
  assert.deepEqual(statuses(result.results), ['ready', 'blocked-category']);
  assert.equal(result.state.cards.length, 1);
  assert.deepEqual(result.chapters, []);
});
