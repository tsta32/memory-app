import { DurableObject } from 'cloudflare:workers';
import { permitSnapshotWrite } from '../error-history-fence/index.mjs';

const historyKey = 'srs_error_history_v1';
const keys = ['srs_cards_v2', 'srs_chapters_v1', 'srs_settings_v1', 'srs_notes_v1',
  'srs_trends_v1', 'srs_biz_sessions_v1', historyKey];
const expectedKeys = JSON.stringify(keys.slice().sort());
const encoder = new TextEncoder();
const fixture = {
  srs_cards_v2: JSON.stringify({ cards: [{ id: 1, en: 'Fixture sentence.',
    ko: '시험 문장입니다.', stage: 2, dueAt: 12, ngCount: 3 }], nextId: 2 }),
  srs_chapters_v1: '{"chapters":[]}',
  srs_settings_v1: '{}',
  srs_notes_v1: '{}',
  srs_trends_v1: '[]',
  srs_biz_sessions_v1: '[]',
  [historyKey]: JSON.stringify({ version: 1, records: [{ id: 'fixture-group', cardId: 1,
    errorType: 'article', count: 1, firstAt: 100, lastAt: 100, occurrences: [{
      id: 'fixture-answer', at: 100, referenceAnswer: 'Fixture sentence.',
      actualAnswer: 'Fixture input.', reason: 'Synthetic test only'
    }] }] }),
  __memorySyncSnapshotV1: { version: 1, keys: keys.slice().sort() }
};
const fixtureRaw = JSON.stringify(fixture);
const result = (value, status = 200) => Response.json(value, {
  status, headers: { 'Cache-Control': 'no-store' }
});
const conflict = () => result({ error: 'ERROR_HISTORY_WRITE_CONFLICT' }, 409);

async function hash(raw) {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(raw));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

function validSnapshot(data) {
  try {
    const marker = data?.__memorySyncSnapshotV1;
    return keys.every(key => typeof data[key] === 'string' && !!JSON.parse(data[key])) &&
      marker?.version === 1 && Array.isArray(marker.keys) &&
      JSON.stringify(marker.keys.slice().sort()) === expectedKeys &&
      encoder.encode(JSON.stringify(data)).byteLength <= 1_000_000;
  } catch { return false; }
}

export class TestProfile extends DurableObject {
  async fetch(request) {
    const body = await request.json();
    switch (body.action) {
      case 'get': {
        const entry = await this.ctx.storage.get('snapshot');
        return result({ data: entry ? JSON.parse(entry.raw) : null,
          revision: entry?.revision ?? null, errorHistoryProtocol: 2 });
      }
      case 'import-fixture':
        return this.initialize(body.source, body.sha256);
      case 'backup': {
        const entry = await this.ctx.storage.get('snapshot');
        if (!entry) return result({ error: 'EMPTY_PROFILE' }, 404);
        return result({ version: 1, raw: entry.raw, sha256: await hash(entry.raw) });
      }
      case 'restore':
        if (body.backup?.version !== 1) return result({ error: 'INVALID_BACKUP' }, 400);
        return this.initialize(body.backup.raw, body.backup.sha256);
      case 'set':
        return this.write(body);
      default:
        return result({ error: 'UNKNOWN_ACTION' }, 400);
    }
  }

  async initialize(raw, checksum) {
    if (typeof raw !== 'string' || typeof checksum !== 'string' || await hash(raw) !== checksum) {
      return result({ error: 'CHECKSUM_MISMATCH' }, 400);
    }
    let data;
    try { data = JSON.parse(raw); } catch { return result({ error: 'INVALID_SNAPSHOT' }, 400); }
    if (!validSnapshot(data)) return result({ error: 'INVALID_SNAPSHOT' }, 400);
    return this.ctx.storage.transaction(async tx => {
      const entry = await tx.get('snapshot');
      if (entry) return entry.raw === raw
        ? result({ ok: true, revision: entry.revision, unchanged: true }) : conflict();
      const revision = crypto.randomUUID();
      await tx.put('snapshot', { raw, revision });
      return result({ ok: true, revision });
    });
  }

  async write(body) {
    if (!validSnapshot(body.data)) return result({ error: 'INVALID_SNAPSHOT' }, 400);
    const raw = JSON.stringify(body.data);
    return this.ctx.storage.transaction(async tx => {
      const entry = await tx.get('snapshot');
      if (!entry || body.expectedRevision !== entry.revision || body.errorHistoryProtocol !== 2 ||
          !await permitSnapshotWrite({ current: JSON.parse(entry.raw), next: body.data,
            revision: entry.revision, request: body })) return conflict();
      const revision = crypto.randomUUID();
      await tx.put('snapshot', { raw, revision });
      return result({ ok: true, revision });
    });
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname !== '/') return result({ error: 'NOT_FOUND' }, 404);
    if (request.method === 'GET') return result({ service: 'memory-sync-storage-canary' });
    if (request.method !== 'POST') return result({ error: 'METHOD' }, 405);
    if (Number(request.headers.get('content-length')) > 1_150_000) {
      return result({ error: 'BODY_TOO_LARGE' }, 413);
    }
    let body;
    try {
      const reader = request.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true });
      let raw = '', total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > 1_150_000) {
          await reader.cancel();
          return result({ error: 'BODY_TOO_LARGE' }, 413);
        }
        raw += decoder.decode(value, { stream: true });
      }
      body = JSON.parse(raw + decoder.decode());
    } catch { return result({ error: 'INVALID_JSON' }, 400); }
    if (typeof body?.code !== 'string' || !/^canary_[a-f0-9]{32}$/.test(body.code)) {
      return result({ error: 'TEST_CODE_REQUIRED' }, 400);
    }
    if (body.action === 'fixture' || body.action === 'import-fixture') {
      const source = env.LOCAL_TEST_SOURCE ? await env.LOCAL_TEST_SOURCE.get('fixture') : fixtureRaw;
      if (source !== fixtureRaw) return result({ error: 'SYNTHETIC_FIXTURE_REQUIRED' }, 409);
      if (body.action === 'fixture') return result({ raw: source, sha256: await hash(source) });
      body.source = source;
    }
    const id = env.TEST_PROFILES.idFromName(await hash('test-profile:' + body.code));
    const { code, ...message } = body;
    return env.TEST_PROFILES.get(id).fetch('https://test-profile.invalid/', {
      method: 'POST', body: JSON.stringify(message)
    });
  }
};
