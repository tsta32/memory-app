'use strict';

const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { catalog } = require('./sync-sentence-library.cjs');
const { validate, complete } = require('./sync-app-templates.cjs');
const { inspect, keys, validateUploadEvidence } = require('../sync-integrity');
const { transport } = require('../sync-delta');
const { create } = require('../sync-merge');
const overrides = require('../card-overrides');

const worker = new URL('https://toeic-cloud-sync.tsta32.workers.dev/');
const digestPattern = /^[a-f0-9]{64}$/;
const digest = value => createHash('sha256').update(value).digest('hex');
const heads = state => state.compactEdits.heads;
const cards = snapshot => JSON.parse(snapshot.srs_cards_v2);
const demand = (condition, reason) => {
  if (!condition) throw new Error(reason);
};

function verifyManifest(index) {
  demand(index?.delta === true && typeof index.profile?.generation === 'string' &&
    index.profile.generation && Array.isArray(index.slots) && index.slots.length === 2,
  'Expected two slots in a delta profile');
  for (const [position, slot] of index.slots.entries()) {
    demand(slot?.slot === position && Number.isSafeInteger(slot.sequence) && slot.sequence >= 0 &&
      slot.refs && slot.revisions && Object.hasOwn(slot.refs, 'card-meta') &&
      keys.filter(key => key !== 'srs_cards_v2').every(key => Object.hasOwn(slot.refs, key)),
    'Invalid slot manifest');
    for (const [group, hashes] of Object.entries(slot.refs)) {
      const validGroup = group === 'card-meta' || keys.slice(1).includes(group) ||
        /^(overlay-)?(cards|heads)-([0-9]|[1-5][0-9]|6[0-3])$/.test(group);
      demand(validGroup && Array.isArray(hashes) && hashes.length &&
        hashes.every(hash => typeof hash === 'string' && digestPattern.test(hash)),
      'Invalid block references');
    }
    for (const [key, revision] of Object.entries(slot.revisions)) {
      demand(keys.includes(key) && Array.isArray(revision) && revision.length === 2 &&
        Number.isSafeInteger(revision[0]) && revision[0] > 0 && [0, 1].includes(revision[1]),
      'Invalid slot revision');
    }
  }
}

function precedes(before, after) {
  return Object.entries(before).every(([actor, counter]) => (after[actor] ?? 0) >= counter) &&
    Object.entries(after).some(([actor, counter]) => counter > (before[actor] ?? 0));
}

function verifyHistory(states, merged, generation) {
  const priorHeads = new Map();
  for (const state of states) {
    demand(state.compactEdits?.generation === generation && Array.isArray(state.compactEdits.heads) &&
      !Object.hasOwn(state, 'editHistory'), 'Slot generation or history format mismatch');
    const identities = state.cards.map(overrides.key);
    demand(new Set(identities).size === identities.length &&
      new Set(state.cards.map(card => String(card.id))).size === state.cards.length,
    'Duplicate card identity in slot');
    for (const head of heads(state)) {
      demand(typeof head.id === 'string' && typeof head.entity === 'string' &&
        typeof head.field === 'string' && head.version && typeof head.version === 'object' &&
        !Array.isArray(head.version) &&
        Object.values(head.version).every(value => Number.isSafeInteger(value) && value >= 0),
      'Invalid causal history');
      demand(!priorHeads.has(head.id) || isDeepStrictEqual(priorHeads.get(head.id), head),
        'Conflicting versions of an edit record');
      priorHeads.set(head.id, head);
    }
  }
  const active = new Map(merged.cards.map(card => [overrides.key(card), card]));
  demand(active.size === merged.cards.length &&
    new Set(merged.cards.map(card => String(card.id))).size === merged.cards.length,
  'Duplicate card identity after merge');
  const mergedHeads = new Map(heads(merged).map(head => [head.id, head]));
  const deleted = new Set((merged.deletedCards ?? []).map(record => record.entity));
  for (const head of priorHeads.values()) {
    demand(isDeepStrictEqual(mergedHeads.get(head.id), head) || heads(merged).some(next =>
      head.entity === next.entity && head.field === next.field && precedes(head.version, next.version)),
    'A causal edit was lost');
  }
  for (const head of mergedHeads.values()) {
    const card = active.get(head.entity);
    if (head.field === '$presence' && head.value?.present === false) {
      demand(!card && deleted.has(head.entity), 'A deletion was lost');
    } else if (head.origin === 'user' && card && head.field !== '$presence') {
      demand(isDeepStrictEqual(card[head.field] ?? null, head.value ?? null), 'A user edit was lost');
    }
  }
}

async function refreshLocal(consume, { code = process.env.MEMORY_APP_SYNC_CODE, fetcher = fetch } = {}) {
  demand(typeof consume === 'function', 'An in-process consumer is required');
  validate(code);
  const startedAt = new Date().toISOString();
  async function readIndex() {
    const response = await fetcher(new URL('compact', worker), {
      method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'get', code }), signal: AbortSignal.timeout(20000)
    });
    demand(response.ok, 'Worker manifest request failed');
    return response.json();
  }
  const index = await readIndex();
  verifyManifest(index);
  const initial = structuredClone(index);
  const blockPaths = new Set(index.slots.flatMap(slot =>
    Object.values(slot.refs).flat().map(hash => '/delta/read/' + hash)));
  const readBlocks = new Set();
  await transport(worker, code, null, keys, async (url, options) => {
    demand(url.origin === worker.origin && blockPaths.has(url.pathname) && !url.search &&
      options.method === 'POST' && options.redirect === 'error' && !options.body,
    'Unexpected Worker operation');
    const response = await fetcher(url, options);
    if (response.ok) readBlocks.add(url.pathname);
    return response;
  }).resolve(index);
  demand(readBlocks.size === blockPaths.size, 'Incomplete block coverage');

  const states = index.slots.map(({ data }) => {
    inspect(data);
    return cards(data);
  });
  const snapshot = create(keys, overrides).compactSnapshots(index.slots);
  const details = inspect(snapshot);
  demand(complete(snapshot) && details.conflictCount === 0, 'Incomplete snapshot or unresolved conflicts');
  verifyHistory(states, cards(snapshot), index.profile.generation);
  const list = catalog(snapshot, [code]);
  demand(isDeepStrictEqual(initial, await readIndex()), 'Worker manifests changed during verification');

  const checkedAt = new Date().toISOString();
  const snapshotSha256 = digest(details.canonical);
  for (const source of [...index.slots.map(slot => slot.data), snapshot]) {
    const upload = source.__memorySyncSnapshotV1?.uploadEvidence;
    if (upload !== undefined) {
      demand(validateUploadEvidence(upload, digest(inspect(source).canonical), checkedAt),
        'Invalid upload evidence');
    }
  }
  const evidence = Object.freeze({
    source: 'worker-local-delta', startedAt, checkedAt, snapshotSha256, catalogSha256: list.sha256,
    verified: true, slots: index.slots.length, blocks: readBlocks.size,
    storageKeys: keys.length, conflicts: details.conflictCount
  });
  return consume({ snapshot, catalog: JSON.parse(list.output), evidence });
}

if (require.main === module) {
  refreshLocal(({ evidence }) => console.log(JSON.stringify(evidence))).catch(() => {
    console.error('Local sentence refresh failed verification; no catalog was accepted.');
    process.exitCode = 1;
  });
}

module.exports = { refreshLocal };
