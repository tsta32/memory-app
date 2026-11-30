import { appendCatalog, catalogPath } from './error-catalog.mjs';

const recordRoot = 'error-library/records';
const statusPath = 'error-library/status.json';
const idPattern = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|legacy-[0-9a-f]{64})$/;
const fields = ['id', 'cardId', 'en', 'ko', 'answer', 'at', 'testType', 'category'];
const testTypes = new Set(['regular', 'retry', 'practice', 'retest-1', 'retest-2', 'business']);
const shaPattern = /^[0-9a-f]{40}$/;

export function valid(record) {
  return record && Object.keys(record).length === fields.length && fields.every(key => Object.hasOwn(record, key)) &&
    typeof record.id === 'string' && idPattern.test(record.id) &&
    (record.cardId === null || Number.isSafeInteger(record.cardId) && record.cardId > 0) &&
    Number.isSafeInteger(record.at) && record.at > 0 && record.at <= 8640000000000000 &&
    typeof record.answer === 'string' &&
    ['en', 'ko', 'category'].every(key => record[key] === null || typeof record[key] === 'string') &&
    (record.testType === null || testTypes.has(record.testType));
}

function parse(entry) {
  if (entry.type !== 'file' || entry.encoding !== 'base64') throw Error('Unexpected private entry');
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(
    Uint8Array.from(atob(entry.content), char => char.charCodeAt(0))
  ));
}

export function pathFor(id) {
  return recordRoot + '/' + id.replace(/^legacy-/, '').slice(0, 2) + '/' + id + '.json';
}

export async function publishErrors(records, github, verifyDestination) {
  if (!Array.isArray(records) || records.length < 1 || records.length > 16 ||
      !records.every(valid) || new Set(records.map(record => record.id)).size !== records.length) {
    return { status: 400, data: { reason: 'invalid-records' } };
  }

  async function read(path, revision) {
    try { return await github('/contents/' + path + '?ref=' + revision); }
    catch (error) {
      if (error.upstreamStatus === 404) return null;
      throw error;
    }
  }

  if (!await verifyDestination()) return { status: 409, data: { reason: 'destination' } };
  const head = (await github('/git/ref/heads/main')).object.sha;
  if (!shaPattern.test(head)) throw Error('Invalid private head');
  const existing = await Promise.all(records.map(record => read(pathFor(record.id), head)));
  const next = [];
  for (const [index, record] of records.entries()) {
    if (!existing[index]) {
      next.push(record);
      continue;
    }
    const saved = parse(existing[index]);
    if (!valid(saved) || fields.some(key => saved[key] !== record[key])) {
      return { status: 409, data: { reason: 'record-conflict' } };
    }
  }

  const confirmed = records.map(record => record.id);
  const statusEntry = await read(statusPath, head);
  const previousStatus = statusEntry && parse(statusEntry);
  if (previousStatus) {
    if (previousStatus.version !== 1 || !Number.isSafeInteger(previousStatus.recordCount) ||
        previousStatus.recordCount < records.length - next.length) throw Error('Invalid private status');
  } else if (await read(recordRoot, head)) {
    throw Error('Missing private status');
  }
  const catalogEntry = await read(catalogPath, head);
  const catalog = catalogEntry && parse(catalogEntry);
  const previousCount = previousStatus?.recordCount || 0;
  if ((!catalog && previousCount) || (catalog && catalog.recordCount !== previousCount)) {
    return { status: 409, data: { reason: 'catalog-out-of-sync' } };
  }
  if (!next.length) return { status: 200, data: { confirmed } };
  const catalogEntries = await appendCatalog(catalog, next, previousCount, async path => {
    const entry = await read(path, head);
    return entry && parse(entry);
  }, valid);

  const status = { version: 1, updatedAt: new Date().toISOString(),
    recordCount: (previousStatus?.recordCount || 0) + next.length, lastBatchAdded: next.length };
  const base = await github('/git/commits/' + head);
  const tree = [
    ...next.map(record => ({ path: pathFor(record.id), content: JSON.stringify(record) + '\n' })),
    ...catalogEntries,
    { path: statusPath, content: JSON.stringify(status, null, 2) + '\n' }
  ].map(entry => ({ mode: '100644', type: 'blob', ...entry }));
  if (!await verifyDestination()) return { status: 409, data: { reason: 'destination' } };
  const createdTree = await github('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: base.tree.sha, tree }) });
  const commit = await github('/git/commits', { method: 'POST',
    body: JSON.stringify({ message: 'Append private error records', tree: createdTree.sha, parents: [head] }) });
  if (!shaPattern.test(commit.sha)) throw Error('Invalid private commit');
  if (!await verifyDestination()) return { status: 409, data: { reason: 'destination' } };
  try {
    const updated = await github('/git/refs/heads/main', { method: 'PATCH',
      body: JSON.stringify({ sha: commit.sha, force: false }) });
    if (updated.object.sha !== commit.sha) throw Error('Private commit not confirmed');
  } catch (error) {
    if ([409, 422].includes(error.upstreamStatus)) return { status: 409, data: { reason: 'retry' } };
    throw error;
  }
  return { status: 200, data: { confirmed } };
}
