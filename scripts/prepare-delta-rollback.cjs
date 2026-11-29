'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { unpack } = require('../sync-delta');
const { keys, inspect } = require('../sync-integrity');

async function prepareRollback(config, manifests, readBlock) {
  if (config?.mode !== 'delta' || config.paused !== true) throw Error('A frozen delta profile is required');
  if (!Array.isArray(manifests) || manifests.length !== 2 || manifests.some((slot,index) =>
    slot?.slot !== index || !Number.isSafeInteger(slot.sequence) || slot.sequence < 0 || !slot.revisions)) {
    throw Error('Both current device manifests are required');
  }
  const slots = await Promise.all(manifests.map(async ({slot,sequence,revisions,refs}) => {
    const data = await unpack(refs, hash => {
      if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) throw Error('Invalid block identifier');
      return readBlock(hash);
    }, keys);
    inspect(data);
    if (JSON.parse(data.srs_cards_v2).compactEdits?.generation !== config.generation) throw Error('Generation mismatch');
    const result = {slot,sequence,revisions,data};
    if (JSON.stringify(result).length > 1000000) throw Error('Current data exceeds the compact rollback limit');
    return result;
  }));
  // Use the same generation and sequence numbers so pending device edits can rejoin.
  return { config: {...config,mode:'compact'}, slots };
}
async function main(){
  const [profile,left,right,blockDirectory,output]=process.argv.slice(2);
  if(!output)throw Error('Usage: prepare-delta-rollback.cjs PROFILE SLOT_0 SLOT_1 BLOCK_DIRECTORY NEW_PRIVATE_DIRECTORY');
  const directory=path.resolve(output),repository=path.resolve(__dirname,'..');
  if(directory===repository||directory.startsWith(repository+path.sep))throw Error('Keep backups outside the checkout');
  const read=async file=>JSON.parse(await fs.readFile(file));
  const result=await prepareRollback(await read(profile),[await read(left),await read(right)],
    hash=>fs.readFile(path.join(blockDirectory,hash)));
  await fs.mkdir(directory,{mode:0o700});
  const write=(name,value)=>fs.writeFile(path.join(directory,name),JSON.stringify(value),{mode:0o600,flag:'wx'});
  await write('config.json',result.config);
  for(const slot of result.slots)await write('slot-'+slot.slot+'.json',slot);
  console.log(JSON.stringify({slots:result.slots.length,sequences:result.slots.map(slot=>slot.sequence)}));
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={prepareRollback};
