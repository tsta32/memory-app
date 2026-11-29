'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { unpack } = require('../sync-delta');
const { keys, inspect } = require('../sync-integrity');

async function plan(config, manifests, inventory, directory, retained = []) {
  if (config?.mode !== 'delta' || config.paused !== true) throw Error('A paused delta profile export is required');
  if (!Array.isArray(manifests) || manifests.length !== 2 || manifests.some((value,index) => value.slot !== index)) {
    throw Error('Both current slot manifests are required');
  }
  if (!Array.isArray(inventory) || inventory.some(hash => !/^[a-f0-9]{64}$/.test(hash))) throw Error('Invalid block inventory');
  const present = new Set(inventory), referenced = new Set();
  for (const { refs } of [...manifests, ...retained]) {
    const data = await unpack(refs, hash => {
      if (!/^[a-f0-9]{64}$/.test(hash) || !present.has(hash)) throw Error('Missing live block in inventory');
      referenced.add(hash);
      return fs.readFileSync(path.join(directory,hash));
    }, keys);
    inspect(data);
    if (JSON.parse(data.srs_cards_v2).compactEdits.generation !== config.generation) throw Error('Generation mismatch');
  }
  return { generation: config.generation, manifestSha256: createHash('sha256').update(JSON.stringify(manifests)).digest('hex'),
    sequences: manifests.map(value => value.sequence), reachable: referenced.size,
    candidates: [...present].filter(hash => !referenced.has(hash)).sort() };
}

function agedCandidates(previous,current,observedAt=Date.now()){
  const hold=7*86400000;
  const comparable=previous?.generation===current.generation&&
    Number.isFinite(previous.observedAt)&&
    previous.observedAt<=observedAt&&Array.isArray(previous.candidates);
  const previousHashes=new Set(comparable?previous.candidates:[]);
  const firstSeen=Object.fromEntries(current.candidates.map(hash=>{
    const first=previousHashes.has(hash)?previous.firstSeen?.[hash]??previous.observedAt:observedAt;
    return [hash,Number.isFinite(first)&&first>=0&&first<=observedAt?first:observedAt];
  }));
  const eligible=current.candidates.filter(hash=>observedAt-firstSeen[hash]>=hold);
  return {...current,observedAt,firstSeen,eligible};
}

if (require.main === module) {
  const [profile, slot0, slot1, inventory, blocks, retained, earlier] = process.argv.slice(2);
  const read = file => JSON.parse(fs.readFileSync(file));
  plan(read(profile),[read(slot0),read(slot1)],read(inventory),blocks,retained?read(retained):[])
    .then(result => agedCandidates(earlier?read(earlier):null,result))
    .then(result => process.stdout.write(JSON.stringify(result)+'\n'))
    .catch(error => { console.error(error.message); process.exitCode=1; });
}
module.exports = { plan, agedCandidates };
