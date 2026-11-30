import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { appendCatalog } from '../workers/chatgpt-refresh/error-catalog.mjs';
import { pathFor, valid } from '../workers/chatgpt-refresh/error-library.mjs';

async function main() {
  if (process.argv.length !== 3) throw Error('Provide a private repository checkout');
  const directory = resolve(process.argv[2]);
  const git = (...args) => execFileSync('git', ['-C', directory, ...args], {encoding: 'utf8'});
  if (git('remote', 'get-url', 'origin').trim() !== 'https://github.com/tsta32/memory-app-private.git' ||
      git('rev-parse', '--show-toplevel').trim() !== directory ||
      git('status', '--porcelain', '--', 'error-library').trim()) {
    throw Error('A clean checkout of the private error repository is required');
  }
  const read = async path => JSON.parse(await readFile(resolve(directory, path), 'utf8'));
  const status = await read('error-library/status.json');
  const files = git('ls-files', '-z', '--', 'error-library/records/').split('\0').filter(Boolean);
  if (status.version !== 1 || status.recordCount !== files.length) throw Error('Archive count mismatch');
  const records = [];
  for (const path of files) {
    const record = await read(path);
    if (!valid(record) || pathFor(record.id) !== path) throw Error('Invalid archived record');
    records.push(record);
  }
  records.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  const entries = await appendCatalog(null, records, 0, undefined, valid);
  for (const {path, content} of entries) {
    const target = resolve(directory, path);
    await mkdir(dirname(target), {recursive: true, mode: 0o700});
    await writeFile(target, content, {mode: 0o600});
    if (await readFile(target, 'utf8') !== content) throw Error('Catalog readback failed');
  }
  console.log('Catalog verified: ' + records.length + ' records in ' + entries.length + ' files');
}

main().catch(() => {
  console.error('Error catalog backfill failed. No record contents were logged.');
  process.exitCode = 1;
});
