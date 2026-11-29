'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const CardOverrides = require('../card-overrides');
const { inspect, keys } = require('../sync-integrity');

function prepare(snapshot, generation, devices, { delta = false } = {}) {
  if (devices.length !== 2 || devices[0] === devices[1] ||
      !devices.every(id => /^[0-9a-f-]{36}$/.test(id))) throw Error('Two distinct existing device IDs are required');
  const marker = snapshot?.__memorySyncSnapshotV1;
  if (marker?.version !== 1 || !Array.isArray(marker.keys) ||
      JSON.stringify(marker.keys.slice().sort()) !== JSON.stringify(keys.slice().sort())) {
    throw Error('A complete seven-entry Worker backup is required');
  }
  const legacy = inspect(snapshot);
  if (legacy.conflictCount) throw Error('Resolve snapshot conflicts first');
  const cards = JSON.parse(snapshot.srs_cards_v2);
  const compact = CardOverrides.compact(cards, generation);
  const serializeCards = state => JSON.stringify(state.cards);
  if (serializeCards(cards) !== serializeCards(compact)) throw Error('Card parity check failed');
  const data = Object.fromEntries(keys.map(key => [key, snapshot[key]]));
  data.srs_cards_v2 = JSON.stringify(compact);
  data.__memorySyncSnapshotV1 = { version: 1, keys: keys.slice().sort() };
  inspect(data);
  const config = { generation, devices, legacySha256: createHash('sha256').update(legacy.canonical).digest('hex') };
  const slots = devices.map((_, slot) => ({ slot, sequence: 0, revisions: {}, data }));
  if (!delta && slots.some(value => JSON.stringify(value).length > 1_000_000)) throw Error('Compact slot exceeds the Worker limit');
  return { config, slots };
}

if (require.main === module) {
  const [source, destination, firstDevice, secondDevice] = process.argv.slice(2);
  if (!source || !destination) throw Error('Usage: node scripts/prepare-compact-sync.cjs SOURCE NEW_PRIVATE_DIRECTORY DEVICE_1 DEVICE_2');
  const resolved = path.resolve(destination), repo = path.resolve(__dirname, '..');
  if (resolved === repo || resolved.startsWith(repo + path.sep)) throw Error('Keep snapshots outside the application checkout');
  const raw = fs.readFileSync(source);
  const { config, slots } = prepare(JSON.parse(raw), randomUUID(), [firstDevice, secondDevice]);
  fs.mkdirSync(resolved, { mode: 0o700 });
  fs.writeFileSync(path.join(resolved, 'legacy.json'), raw, { mode: 0o600, flag: 'wx' });
  for (const [name, value] of [['config', config], ['slot-0', slots[0]], ['slot-1', slots[1]]]) {
    fs.writeFileSync(path.join(resolved, name + '.json'), JSON.stringify(value), { mode: 0o600, flag: 'wx' });
  }
  console.log(JSON.stringify({ legacyBytes: raw.length, legacyFileSha256: createHash('sha256').update(raw).digest('hex'),
    slotSizes: slots.map(slot => ({ chars: JSON.stringify(slot).length, bytes: Buffer.byteLength(JSON.stringify(slot)) })) }));
}

module.exports = { prepare };
