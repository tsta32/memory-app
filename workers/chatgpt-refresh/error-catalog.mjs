export const catalogPath = 'error-library/catalog.json';
const pageLimit = 64 * 1024;
const encoder = new TextEncoder();
const serialize = value => JSON.stringify(value) + '\n';
const byteLength = value => encoder.encode(value).length;
const envelopeSize = count => byteLength(serialize({version: 1, recordCount: count, records: []}));
const pagePath = index => 'error-library/catalog/part-' + String(index).padStart(6, '0') + '.json';

export async function appendCatalog(catalog, added, count, readPage, valid) {
  function validateRecords(records) {
    if (!Array.isArray(records) || !records.every(valid) ||
        new Set(records.map(record => record.id)).size !== records.length) {
      throw Error('Invalid error catalog records');
    }
  }
  if (!catalog && count !== 0) throw Error('Missing error catalog');
  if (catalog && (catalog.version !== 1 || catalog.recordCount !== count)) {
    throw Error('Error catalog count mismatch');
  }
  const inline = catalog?.records ?? [];
  if (!catalog?.parts) {
    validateRecords(inline);
    if (inline.length !== count) throw Error('Error catalog count mismatch');
    const records = [...inline, ...added];
    validateRecords(records);
    const content = serialize({version: 1, recordCount: records.length, records});
    if (byteLength(content) <= pageLimit) return [{path: catalogPath, content}];
  }

  const parts = catalog?.parts ? [...catalog.parts] : [];
  for (const [index, part] of parts.entries()) {
    if (part.path !== pagePath(index + 1) || !Number.isSafeInteger(part.recordCount) || part.recordCount < 1) {
      throw Error('Invalid error catalog index');
    }
  }
  if (parts.length && parts.reduce((sum, part) => sum + part.recordCount, 0) !== count) {
    throw Error('Error catalog index count mismatch');
  }

  const entries = [];
  let records = [];
  if (parts.length) {
    const tail = parts.pop();
    const page = await readPage(tail.path);
    records = page?.records;
    validateRecords(records);
    if (page.version !== 1 || records.length !== tail.recordCount || page.recordCount !== records.length) {
      throw Error('Invalid error catalog page');
    }
  }

  function flush() {
    const path = pagePath(parts.length + 1);
    parts.push({path, recordCount: records.length});
    entries.push({path, content: serialize({version: 1, recordCount: records.length, records})});
    records = [];
  }
  let recordBytes = records.reduce((sum, record) => sum + byteLength(JSON.stringify(record)), 0);
  for (const record of catalog?.parts ? added : [...inline, ...added]) {
    const size = byteLength(JSON.stringify(record));
    const nextCount = records.length + 1;
    if (records.length && envelopeSize(nextCount) + recordBytes + size + records.length > pageLimit) {
      flush();
      recordBytes = 0;
    }
    records.push(record);
    recordBytes += size;
  }
  if (records.length) flush();
  entries.push({path: catalogPath, content: serialize({version: 1, recordCount: count + added.length, parts})});
  return entries;
}
