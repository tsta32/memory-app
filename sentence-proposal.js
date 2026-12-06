(function(root){
'use strict';

const library = typeof module === 'object' && module.exports ? require('./sentence-library.js') : root.SentenceLibrary;
const { importChanges, normalize, proposalEntries } = library;
const overrides = typeof module === 'object' && module.exports ? require('./card-overrides.js') : root.CardOverrides;

const defaults = { context: '', category: '', priority: 'supplementary' };

function plan(proposal, cards, { conflicts = [], deletedIds = [], importedIds = [], categoryNames } = {}) {
  const entries = proposalEntries(proposal);
  const byId = new Map(cards.map(card => [card.id, card]));
  if (byId.size !== cards.length) throw new Error('Duplicate catalog identities');
  const pending = new Map();
  const status = new Map();
  const deleted = new Set(deletedIds);
  const imported = new Set(importedIds);
  const blockedIds = new Set(conflicts);
  const value = (card, field) => card[field] ?? defaults[field];

  for (const entry of entries) {
    const { id, before, after } = entry;
    const card = byId.get(id);
    const fields = Object.keys(after);
    if (blockedIds.has(id) || deleted.has(id) || !card && imported.has(id)) {
      status.set(id, 'blocked-identity');
    } else if (card && fields.every(field => value(card, field) === after[field])) {
      status.set(id, 'already-applied');
    } else if (after.category && categoryNames && !categoryNames.has(after.category)) {
      status.set(id, 'blocked-category');
    } else if ((before === null && card) || (before !== null && !card)) {
      status.set(id, 'blocked-identity');
    } else if (before !== null && fields.some(field => value(card, field) !== before[field] &&
                                                        value(card, field) !== after[field])) {
      status.set(id, 'blocked-baseline');
    } else {
      pending.set(id, entry);
    }
  }

  // Match the importer's sequential duplicate rules. The projected names include
  // earlier accepted changes, while a blocked update leaves its old name occupied.
  for (const [id, entry] of pending) {
    const { after } = entry;
    if (Object.hasOwn(after, 'en') && value(byId.get(id) || {}, 'en') !== after.en &&
        [...byId.values()].some(card => card.id !== id && normalize(card.en) === normalize(after.en))) {
      status.set(id, 'blocked-duplicate');
      continue;
    }
    byId.set(id, { ...byId.get(id), ...after, id });
    status.set(id, 'ready');
  }

  return entries.map(({ id }) => ({ id, status: status.get(id) }));
}

function applyToReplica(state, chapters, proposal, now, chapterSequence) {
  const names = new Map(chapters.map(chapter => [chapter.id, chapter.name]));
  const cards = state.cards.map(card => ({
    ...card, id: overrides.key(card), category: names.get(card.chapterId) || ''
  }));
  const conflicts = (state.editConflicts || []).map(conflict => conflict.entity);
  for (const conflict of state.identityConflicts || []) {
    for (const card of state.cards) {
      if (card.id === conflict.cardId) conflicts.push(overrides.key(card));
    }
  }
  const results = plan(proposal, cards, {
    conflicts,
    deletedIds: (state.deletedCards || []).map(entry => entry.entity),
    importedIds: state.sentenceProposalIds,
    categoryNames: new Set(names.values())
  });
  const ready = new Set(results.filter(row => row.status === 'ready').map(row => row.id));
  if (!ready.size) return { state, chapters, changed: false, results };
  const filtered = { ...proposal, changes: proposal.changes.filter(entry => ready.has(entry.id)) };
  const applied = importChanges(state, chapters, filtered, overrides, now, chapterSequence);
  if (applied.duplicates || applied.applied !== ready.size) throw new Error('Proposal changed after planning');
  return { ...applied, results };
}

const api = { plan, applyToReplica };
if (typeof module === 'object' && module.exports) module.exports = api;
else root.MemorySentenceProposal = api;
})(globalThis);
