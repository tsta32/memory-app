'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { prepare } = require('./prepare-compact-sync.cjs');
const { pack, unpack } = require('../sync-delta');
const { inspect, keys } = require('../sync-integrity');

async function prepareDelta(snapshot, generation, devices) {
  const { config, slots } = prepare(snapshot, generation, devices, { delta: true });
  const { refs, blocks } = await pack(slots[0].data);
  const reconstructed = await unpack(refs, hash => blocks.get(hash), keys);
  if (inspect(reconstructed).canonical !== inspect(slots[0].data).canonical) throw Error('Delta round trip mismatch');
  const manifests = slots.map(({ slot, sequence, revisions }) => ({ slot, sequence, revisions, refs }));
  if (manifests.some(value => Buffer.byteLength(JSON.stringify(value)) > 65536)) throw Error('Delta manifest exceeds limit');
  return { config: { ...config, mode: 'delta' }, manifests, blocks };
}

async function main() {
  const [source, destination, first, second] = process.argv.slice(2);
  if (!source || !destination) throw Error('Usage: prepare-delta-sync.cjs SOURCE NEW_PRIVATE_DIRECTORY DEVICE_1 DEVICE_2');
  const directory = path.resolve(destination), repository = path.resolve(__dirname, '..');
  if (directory === repository || directory.startsWith(repository + path.sep)) throw Error('Keep snapshots outside the application checkout');
  const raw = await fs.readFile(source);
  const { config, manifests, blocks } = await prepareDelta(JSON.parse(raw), randomUUID(), [first, second]);
  await fs.mkdir(directory, { mode: 0o700 });
  await fs.mkdir(path.join(directory,'blocks'), { mode: 0o700 });
  const write = (name, value) => fs.writeFile(path.join(directory, name), value, { mode: 0o600, flag: 'wx' });
  await write('legacy.json', raw);
  await write('config.json', JSON.stringify(config));
  for (const manifest of manifests) await write('slot-' + manifest.slot + '.json', JSON.stringify(manifest));
  for (const [hash, bytes] of blocks) await write('blocks/' + hash, bytes);
  console.log(JSON.stringify({ blocks: blocks.size, manifests: manifests.length }));
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { prepareDelta };
