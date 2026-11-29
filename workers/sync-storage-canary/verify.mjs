import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import summary from '../../error-history-summary.js';

const url = new URL(process.argv[2] || 'http://127.0.0.1:8792/');
const local = url.protocol === 'http:' && url.hostname === '127.0.0.1';
const hosted = url.protocol === 'https:' &&
  /^memory-sync-storage-canary\.[a-z0-9-]+\.workers\.dev$/.test(url.hostname);
assert((local || hosted) && url.pathname === '/' && !url.username && !url.password &&
  !url.search && !url.hash, 'Only a local or explicitly named Canary endpoint is supported');
const { service } = await fetch(url, { redirect: 'error' }).then(r => r.json());
assert.equal(service, 'memory-sync-storage-canary');

const code = () => 'canary_' + randomBytes(16).toString('hex');
const original = code(), restored = code(), empty = code();
const hash = raw => createHash('sha256').update(raw).digest('hex');
async function call(profile, action, fields = {}, expected = 200) {
  const response = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: profile, action, ...fields }) });
  const data = await response.json();
  assert.equal(response.status, expected, action + ' HTTP status · ' + (data.error || ''));
  return data;
}
const scope = await call(original, 'fixture');
assert.equal(scope.sha256, hash(scope.raw));
await call(original, 'import-fixture', { sha256: '0'.repeat(64) }, 400);
await call(original, 'import-fixture', { sha256: scope.sha256 });
const imported = await call(original, 'get');
assert.equal(JSON.stringify(imported.data), scope.raw);
assert.equal(imported.errorHistoryProtocol, 2);
assert.equal((await call(original, 'import-fixture', { sha256: scope.sha256 })).revision, imported.revision);
assert.equal((await call(empty, 'get')).data, null);

const raw = imported.data[summary.key];
const baseline = summary.string(summary.baseline(raw, hash(raw)));
const payload = (state, history) => ({ data: { ...state.data, [summary.key]: history },
  errorHistoryProtocol: 2, expectedRevision: state.revision });
const migration = { ...payload(imported, baseline), errorHistoryMigration: true };
const modified = structuredClone(migration);
modified.data.srs_notes_v1 = '{"changed":true}';
await call(original, 'set', modified, 409);
await call(original, 'set', migration);
const migrated = await call(original, 'get');
const { [summary.key]: removedBefore, ...unchangedBefore } = imported.data;
const { [summary.key]: removedAfter, ...unchangedAfter } = migrated.data;
assert.deepEqual(unchangedBefore, unchangedAfter);
assert.equal(removedAfter, baseline);
const first = '11111111-1111-4111-8111-111111111111';
const second = '22222222-2222-4222-8222-222222222222';
const candidates = [first, second].map(id => summary.increment(summary.parse(baseline), 1, ['article'], 101, id));
const competing = await Promise.all(candidates.map(async history => {
  const response = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      code: original, action: 'set', ...payload(migrated, history)
    }) });
  return { history, status: response.status };
}));
assert.deepEqual(competing.map(x => x.status).sort(), [200, 409]);
const winner = await call(original, 'get');
const stale = competing.find(x => x.status === 409).history;
await call(original, 'set', payload(migrated, stale), 409);
const combined = summary.merge(winner.data[summary.key], stale);
await call(original, 'set', payload(winner, combined));
const final = await call(original, 'get');
assert.equal(summary.counts(summary.parse(final.data[summary.key]))[0].count, 3);
await call(original, 'set', { data: imported.data }, 409);
await call(original, 'set', payload(final, imported.data[summary.key]), 409);
await call(original, 'set', payload(final, baseline), 409);
assert.deepEqual(await call(original, 'get'), final);
await call(original, 'import-fixture', { sha256: scope.sha256 }, 409);
assert.deepEqual(await call(original, 'fixture'), scope);

const backup = await call(original, 'backup');
assert.equal(backup.sha256, hash(backup.raw));
await call(restored, 'restore', { backup: { ...backup, raw: backup.raw + ' ' } }, 400);
assert.equal((await call(restored, 'get')).data, null);
await call(restored, 'restore', { backup });
const newProfile = await call(restored, 'get');
assert.deepEqual(newProfile.data, final.data);
assert.notEqual(newProfile.revision, final.revision);
assert.deepEqual(await call(restored, 'backup'), backup);
assert.equal((await call(restored, 'restore', { backup })).revision, newProfile.revision);
await call(restored, 'restore', { backup: { version: 1, ...scope } }, 409);
assert.deepEqual(await call(restored, 'get'), newProfile);
console.log('PASS: fixture import and checksum, simultaneous writers, stale revision and legacy rejection, merge, tamper rejection, immutable source, and byte-identical idempotent backup restore.');
