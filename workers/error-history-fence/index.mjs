// Call inside the authenticated Worker's serialized per-profile transaction.
const key = 'srs_error_history_v1';
const protocol = 2;
const snapshotKeys = ['srs_cards_v2','srs_chapters_v1','srs_settings_v1','srs_notes_v1',
  'srs_trends_v1','srs_biz_sessions_v1',key];
const read = data => typeof data?.[key] === 'string' ? JSON.parse(data[key]) : null;
const natural = value => Number.isSafeInteger(value) && value >= 0;
const groupId = row => JSON.stringify([row.cardId,row.errorType]);

async function validBaseline(current,next,summary) {
  if (!snapshotKeys.every(name=>typeof next?.[name] === 'string' &&
      (name===key||next[name]===current?.[name]))) return false;
  const raw = current[key];
  if (typeof raw !== 'string') return false;
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
  const digest = Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  if (summary.baseline !== digest) return false;
  const history = read(current);
  const records = Array.isArray(history)?history:history?.records;
  if (!Array.isArray(records)||records.length!==Object.keys(summary.groups).length) return false;
  const ids = new Set();
  for (const record of records) {
    const id=groupId(record), row=summary.groups[id];
    if (ids.has(id)||!row||row.base!==(record.count??0)||row.firstAt!==(record.firstAt??0)||
        row.lastAt!==(record.lastAt??0)||Object.keys(row.replicas).length) return false;
    ids.add(id);
  }
  return true;
}

function valid(summary) {
  return Object.keys(summary).length===3&&/^[a-f0-9]{64}$/.test(summary.baseline) && summary.groups &&
    typeof summary.groups==='object' && !Array.isArray(summary.groups) &&
    Object.entries(summary.groups).every(([id,row])=>row&&Object.keys(row).length===6&&Number.isSafeInteger(row.cardId)&&row.cardId>0&&
      typeof row.errorType==='string'&&id===groupId(row)&&natural(row.base)&&natural(row.firstAt)&&natural(row.lastAt)&&
      row.replicas&&typeof row.replicas==='object'&&!Array.isArray(row.replicas)&&
      Object.entries(row.replicas).every(([id,count])=>/^[a-f0-9-]{36}$/.test(id)&&natural(count)));
}

export async function permitSnapshotWrite({ current, next, revision, request }) {
  try {
    const old = read(current), updated = read(next);
    if (old?.version!==2&&updated?.version!==2) return true;
    if (updated?.version!==2 || request.errorHistoryProtocol!==protocol ||
        request.expectedRevision!==revision || !valid(updated) ||
        !snapshotKeys.every(name=>typeof next[name]==='string')) return false;
    if (old?.version!==2) return request.errorHistoryMigration===true&&await validBaseline(current,next,updated);
    if (!valid(old)||old.baseline!==updated.baseline) return false;
    for (const [id,row] of Object.entries(updated.groups)) {
      if(!Object.hasOwn(old.groups,id)&&row.base!==0)return false;
    }
    for (const [id,previous] of Object.entries(old.groups)) {
      const row = updated.groups[id];
      if (!row || row.base!==previous.base ||
          previous.firstAt&&(!row.firstAt||row.firstAt>previous.firstAt) || row.lastAt<previous.lastAt) return false;
      for (const [replica,count] of Object.entries(previous.replicas)) {
        if (!(row.replicas[replica]>=count)) return false;
      }
    }
    return true;
  } catch { return false; }
}

// The supplied store must serialize read/validate/write for the authenticated
// profile across requests and replace the revision with every committed write.
export function fencedSnapshotStore(store, {allowMigration=false}={}) {
  return {
    async get() {
      const {data,revision}=await store.read();
      return {data,revision,errorHistoryProtocol:protocol};
    },
    async set(request) {
      return store.transaction(async tx=>{
        const {data,revision}=await tx.read();
        if(request.errorHistoryMigration&&!allowMigration)return {error:'ERROR_HISTORY_MIGRATION_NOT_AUTHORIZED'};
        if(!await permitSnapshotWrite({current:data,next:request.data,revision,request})) {
          return {error:'ERROR_HISTORY_WRITE_CONFLICT'};
        }
        await tx.replace(request.data,crypto.randomUUID());
        return {ok:true};
      });
    }
  };
}
