import { proposalInbox } from './proposal-inbox.mjs';

const ALLOWED_ORIGIN = "https://tsta32.github.io";
// Compact sync retains the deployed one-million character limit.
const MAX_SNAPSHOT_CHARS = 1_000_000;
const MAX_SNAPSHOT_BYTES = 3 * MAX_SNAPSHOT_CHARS;
const MAX_REQUEST_BYTES = 4 * 1024 * 1024;
const identifier = /^[0-9a-f-]{36}$/;
const hash = /^[0-9a-f]{64}$/;
const storageKeys = ['srs_cards_v2', 'srs_chapters_v1', 'srs_settings_v1', 'srs_notes_v1',
  'srs_trends_v1', 'srs_biz_sessions_v1', 'srs_error_history_v1'];
function compactConfig(value) {
  if (!value || !identifier.test(value.generation) || !hash.test(value.legacySha256) ||
      !Array.isArray(value.devices) || value.devices.length !== 2 ||
      !value.devices.every(device => identifier.test(device)) || value.devices[0] === value.devices[1]) {
    throw new Error("Invalid compact profile");
  }
  return value;
}

const oversized = Symbol("oversized payload");
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const encoder = new TextEncoder();
function bytesEqual(left, right) {
  return left.byteLength === right.byteLength && new Uint8Array(left).every((byte, index) => byte === right[index]);
}

async function readRequest(request, maxBytes) {
  const declaredLength = Number(request.headers.get("Content-Length"));
  if (declaredLength > maxBytes) return oversized;
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body");
  let buffer = new Uint8Array(
    Number.isSafeInteger(declaredLength) && declaredLength > 0 ? declaredLength : 64 * 1024
  );
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const needed = total + value.byteLength;
    if (needed > maxBytes) {
      await reader.cancel();
      return oversized;
    }
    if (needed > buffer.byteLength) {
      const grown = new Uint8Array(Math.min(maxBytes, Math.max(needed, buffer.byteLength * 2)));
      grown.set(buffer.subarray(0, total));
      buffer = grown;
    }
    buffer.set(value, total);
    total = needed;
  }
  return buffer.subarray(0, total);
}

const MAX_DELTA_BLOCK = 16384;
const MAX_DELTA_MANIFEST = 65536;

async function handleDelta(request, kv, pathname, reply, headers) {
  const code = request.headers.get("Authorization")?.match(/^Bearer ([A-Za-z0-9_-]{8,80})$/)?.[1];
  if (!code) return reply({ error: "Invalid sync code" }, 400);
  let config;
  try {
    const raw = await kv.get(`compact:${code}`);
    if (!raw) return reply({ error: "Delta profile unavailable" }, 404);
    config = compactConfig(JSON.parse(raw));
  } catch (error) {
    if (error.kvLimit) throw error;
    return reply({ error: "Delta profile unavailable" }, 503);
  }
  if (config.mode !== "delta") return reply({ error: "Delta profile inactive" }, 409);
  const slot = config.devices.indexOf(request.headers.get("X-Memory-Device"));
  const prefix = `delta:${code}:${config.generation}`;
  const readHash = pathname.match(/^\/delta\/read\/([a-f0-9]{64})$/)?.[1];
  const hash = pathname.match(/^\/delta\/block\/([a-f0-9]{64})$/)?.[1];
  if (readHash) {
    const block = await kv.get(`${prefix}:block:${readHash}`, "stream");
    if (!block) return reply({ error: "Delta block not yet available" }, 503);
    return new Response(block, { headers: { ...headers, "Content-Type": "application/octet-stream" } });
  }
  if (config.paused === true) return reply({ error: "Delta writes paused" }, 503);
  if (slot < 0 || request.headers.get("X-Memory-Generation") !== config.generation) {
    return reply({ error: "Delta writer or generation not accepted" }, 409);
  }
  if (!hash && pathname !== "/delta/commit") return reply({ error: "Unknown delta route" }, 404);
  let bytes;
  try { bytes = await readRequest(request, hash ? MAX_DELTA_BLOCK : MAX_DELTA_MANIFEST); }
  catch { return reply({ error: "Invalid delta body" }, 400); }
  if (bytes === oversized) return reply({ error: "Delta payload too large" }, 413);
  if (hash) {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const actual = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
    if (actual !== hash) return reply({ error: "Delta checksum mismatch" }, 400);
    const key = `${prefix}:block:${hash}`;
    // Blocks are immutable and shared by the two devices.
    const existing = await kv.get(key, "stream");
    if (existing) await existing.cancel();
    else await kv.put(key, bytes);
    return reply({ ok: true });
  }
  let manifest;
  try { manifest = JSON.parse(decoder.decode(bytes)); }
  catch { return reply({ error: "Invalid delta manifest" }, 400); }
  if (!manifest || manifest.slot !== slot || !Number.isSafeInteger(manifest.sequence) || manifest.sequence < 1 ||
    !manifest.refs || !manifest.revisions || !Array.isArray(manifest.refs["card-meta"]) ||
    !storageKeys.filter(key => key !== "srs_cards_v2").every(key => Array.isArray(manifest.refs[key])) ||
    Object.entries(manifest.refs).some(([key, refs]) =>
      !(key === "card-meta" || storageKeys.includes(key) || /^(overlay-)?(cards|heads)-([0-9]|[1-5][0-9]|6[0-3])$/.test(key)) ||
      !Array.isArray(refs) || !refs.length || refs.some(ref => typeof ref !== "string" || !/^[a-f0-9]{64}$/.test(ref))) ||
    Object.entries(manifest.revisions).some(([key, rev]) =>
      !storageKeys.includes(key) || !Array.isArray(rev) || rev.length !== 2 ||
      !Number.isSafeInteger(rev[0]) || rev[0] < 1 || ![0, 1].includes(rev[1]))) {
    return reply({ error: "Invalid delta manifest" }, 400);
  }
  const key = `${prefix}:slot:${slot}`;
  const previous = await kv.getWithMetadata(key, { type: "arrayBuffer" });
  if (!previous.value || !Number.isSafeInteger(previous.metadata?.sequence)) {
    return reply({ error: "Delta manifest unavailable" }, 503);
  }
  if (manifest.sequence <= previous.metadata.sequence) {
    return manifest.sequence === previous.metadata.sequence && bytesEqual(previous.value, bytes)
      ? reply({ ok: true }) : reply({ error: "Stale delta write" }, 409);
  }
  await kv.put(key, bytes, { metadata: { sequence: manifest.sequence } });
  return reply({ ok: true });
}


const readingTokenPattern=/^rv1\.[a-f0-9]{64}$/;
const readingId=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const readingDigest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
const readingMaxOpen=16;
const readingText=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&v===v.trim()&&!/[\r\n]/.test(v);
const readingNormal=v=>v.normalize('NFC').toLowerCase().replace(/\s+/gu,' ');
function readingBatch(value){
  if(!value||Object.keys(value).sort().join(',')!=='id,items,version'||value.version!==1||!readingId.test(value.id)||
    !Array.isArray(value.items)||!value.items.length||value.items.length>10)throw Error('Invalid reading batch');
  const ids=new Set();
  return {version:1,id:value.id,items:value.items.map(item=>{
    if(!item||Object.keys(item).sort().join(',')!=='at,expression,id,source'||!readingId.test(item.id)||ids.has(item.id)||
      !Number.isSafeInteger(item.at)||item.at<=0||item.at>Date.now()+300000||
      !readingText(item.expression,120)||!readingText(item.source,2000)||
      !readingNormal(item.source).includes(readingNormal(item.expression)))throw Error('Invalid reading item');
    ids.add(item.id);return {id:item.id,at:item.at,expression:item.expression,source:item.source};
  })};
}
async function readingTransfer(request,kv,path,reply){
  const credential=request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1]||'';
  const config=async code=>{
    const value=await kv.get('compact:'+code,'json');
    if(!value)return null;
    try{return compactConfig(value);}catch{return null;}
  };
  const scope=(code,generation)=>'reading:'+code+':'+generation+':';
  if(path==='/reading/send'){
    if(!readingTokenPattern.test(credential))return reply({error:'Transfer token required'},401);
    const digest=await readingDigest(credential);
    const binding=await kv.get('reading-token:'+digest,'json');
    if(!binding||typeof binding.code!=='string')return reply({error:'Transfer token unavailable'},403);
    const profile=await config(binding.code);
    if(!profile||profile.mode!=='delta'||profile.paused||profile.generation!==binding.generation)return reply({error:'Transfer unavailable'},403);
    const prefix=scope(binding.code,binding.generation);
    if(await kv.get(prefix+'pair')!==digest)return reply({error:'Transfer token unavailable'},403);
    let batch;
    try{const bytes=await readRequest(request,32768);if(bytes===oversized)return reply({error:'Transfer too large'},413);batch=readingBatch(JSON.parse(decoder.decode(bytes)));}
    catch{return reply({error:'Invalid reading batch'},400);}
    const key=prefix+'pending:'+batch.id,text=JSON.stringify(batch);
    const previous=await kv.get(key);
    if(previous!==null)return previous===text?reply({id:batch.id}):reply({error:'Transfer ID conflict'},409);
    const list=await kv.list({prefix:prefix+'pending:',limit:readingMaxOpen});
    if(!list.list_complete||list.keys.length>=readingMaxOpen)return reply({error:'Reading inbox full; receive items in Memory'},409);
    await kv.put(key,text);
    return reply({id:batch.id},201);
  }
  if(!/^[A-Za-z0-9_-]{12,80}$/.test(credential))return reply({error:'Owner authentication required'},401);
  const profile=await config(credential);
  if(!profile||profile.mode!=='delta'||profile.paused)return reply({error:'Transfer unavailable'},404);
  if(request.headers.get('X-Memory-Generation')!==profile.generation||
    !profile.devices.includes(request.headers.get('X-Memory-Device')))return reply({error:'Enrolled owner required'},403);
  const prefix=scope(credential,profile.generation);
  if(path==='/reading/pair'){
    const secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
    const token='rv1.'+secret,digest=await readingDigest(token);
    const prior=await kv.get(prefix+'pair');
    await kv.put('reading-token:'+digest,JSON.stringify({code:credential,generation:profile.generation}));
    await kv.put(prefix+'pair',digest);
    if(prior&&/^[a-f0-9]{64}$/.test(prior)&&prior!==digest)await kv.delete('reading-token:'+prior);
    return reply({token});
  }
  if(path==='/reading/revoke'){
    const prior=await kv.get(prefix+'pair');
    await kv.delete(prefix+'pair');
    if(prior&&/^[a-f0-9]{64}$/.test(prior))await kv.delete('reading-token:'+prior);
    return reply({ok:true});
  }
  if(path==='/reading/list'){
    const list=await kv.list({prefix:prefix+'pending:',limit:readingMaxOpen});
    return reply({batches:list.keys.map(k=>k.name.slice((prefix+'pending:').length)).filter(k=>readingId.test(k))});
  }
  const read=path.match(/^\/reading\/read\/([a-f0-9-]{36})$/i)?.[1];
  if(read&&readingId.test(read)){
    const value=await kv.get(prefix+'pending:'+read,'json');
    return value?reply(value):reply({error:'Reading batch unavailable'},404);
  }
  const ack=path.match(/^\/reading\/ack\/([a-f0-9-]{36})$/i)?.[1];
  if(ack&&readingId.test(ack)){await kv.delete(prefix+'pending:'+ack);return reply({ok:true});}
  return reply({error:'Unknown reading route'},404);
}

const worker = {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = {
      "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Memory-Device, X-Memory-Generation",
      "Access-Control-Max-Age": "600",
      "Access-Control-Expose-Headers": "X-Memory-Sync-Max-Chars, X-Memory-Sync-Max-Bytes, X-Memory-KV-Limit, Retry-After",
      "X-Memory-Sync-Max-Chars": String(MAX_SNAPSHOT_CHARS),
      "X-Memory-Sync-Max-Bytes": String(MAX_SNAPSHOT_BYTES),
      "Content-Type": "application/json; charset=utf-8",
      "Vary": "Origin"
    };
    const reply = (data, status = 200) =>
      new Response(JSON.stringify(data), { status, headers });

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (origin && origin !== ALLOWED_ORIGIN) return reply({ error: "Origin not allowed" }, 403);
    if (request.method === "GET") return reply({ ok: true, message: "TOEIC sync worker is running" });
    if (request.method !== "POST") return reply({ error: "POST required" }, 405);
    if (!env.TOEIC_SYNC_KV) return reply({ error: "TOEIC_SYNC_KV binding is missing" }, 500);

    const pathname = new URL(request.url).pathname;
    if (pathname.startsWith("/reading/")) return readingTransfer(request,env.TOEIC_SYNC_KV,pathname,reply);
    if (pathname.startsWith("/proposals/")) {
      return proposalInbox(request, env, pathname, reply, readRequest, oversized, async code => {
        const config = await env.TOEIC_SYNC_KV.get(`compact:${code}`, "json");
        return config && compactConfig(config);
      });
    }
    if (pathname.startsWith("/delta/")) {
      return handleDelta(request, env.TOEIC_SYNC_KV, pathname, reply, headers);
    }
    const compactWrite = pathname === "/compact/write";
    const compactRequest = compactWrite || pathname === "/compact";
    let body, raw, bytes;
    const authorization = request.headers.get("Authorization") || "";
    const submittedCode = compactWrite ? authorization.match(/^Bearer ([A-Za-z0-9_-]{8,80})$/)?.[1] : null;
    if (compactWrite && !submittedCode) return reply({ error: "Invalid sync code" }, 400);
    try {
      bytes = await readRequest(request, MAX_REQUEST_BYTES);
      if (bytes !== oversized) {
        raw = decoder.decode(bytes);
        if (compactWrite && raw.length > MAX_SNAPSHOT_CHARS) return reply({ error: "Data too large" }, 413);
        body = JSON.parse(raw);
      }
    } catch {
      return reply({ error: "Invalid JSON" }, 400);
    }
    if (bytes === oversized) return reply({ error: "Data too large" }, 413);
    if (!body || typeof body !== "object") return reply({ error: "Invalid JSON" }, 400);
    const code = submittedCode || String(body.code || "").trim();
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(code)) return reply({ error: "Invalid sync code" }, 400);

    const kv = env.TOEIC_SYNC_KV;
    // The migration config is read only after provisioning both isolated slots.
    async function configuration() {
      const raw = await kv.get(`compact:${code}`);
      return raw == null ? null : compactConfig(JSON.parse(raw));
    }
    const key = `sync:${code}`;
    if (compactRequest) {
      let config;
      try { config = await configuration(); } catch (error) { if (error.kvLimit) throw error; return reply({ error: "Compact profile unavailable" }, 503); }
      if (!config || config.mode === "legacy-frozen") {
        if (config && compactWrite) return reply({ error: "Migration writes paused" }, 409);
        if (compactWrite || body.action !== "get") return reply({ active: false }, 404);
        const value = await kv.get(key);
        return new Response('{"ok":true,"data":' + (value || "null") + "}", { headers });
      }
      const slot = config.devices.indexOf(compactWrite ? request.headers.get("X-Memory-Device") : body.device);
      const slotKey = index => `compact:${code}:${config.generation}:${index}`;
      if (config.mode === "delta") {
        if (compactWrite) return reply({ error: "Delta client required" }, 409);
        if (body.action !== "get") return reply({ error: "Unknown action" }, 400);
        const slots = await Promise.all([0, 1].map(index => kv.get(`delta:${code}:${config.generation}:slot:${index}`, "json")));
        if (slots.some(value => !value)) return reply({ error: "Delta manifest unavailable" }, 503);
        return reply({ profile: { generation: config.generation, legacySha256: config.legacySha256, slot }, slots, delta: true, ...(env.SENTENCE_PROPOSALS_ENABLED === "true" ? { proposalInbox: true } : {}) });
      }
      if (!compactWrite && body.action === "get") {
        const slots = await Promise.all([kv.get(slotKey(0), "arrayBuffer"), kv.get(slotKey(1), "arrayBuffer")]);
        if (slots.some(value => !value)) return reply({ error: "Compact slots unavailable" }, 503);
        const profile = JSON.stringify({ generation: config.generation, legacySha256: config.legacySha256, slot });
        const body = new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode('{"profile":' + profile + ',"slots":['));
            controller.enqueue(new Uint8Array(slots[0]));
            controller.enqueue(encoder.encode(","));
            controller.enqueue(new Uint8Array(slots[1]));
            controller.enqueue(encoder.encode("]}"));
            controller.close();
          }
        });
        return new Response(body, { headers });
      }
      if (compactWrite && config.paused === true) return reply({ error: "Compact writes paused" }, 503);
      if (!compactWrite || slot < 0 || body.slot !== slot || request.headers.get("X-Memory-Generation") !== config.generation) {
        return reply({ error: "Compact writer or generation not accepted" }, 409);
      }
      const { sequence, revisions, data } = body;
      if (!Number.isSafeInteger(sequence) || sequence < 1 || !revisions || !data ||
          Object.keys(body).length !== 4 || storageKeys.some(name => !Object.hasOwn(data, name)) ||
          !storageKeys.every(name => typeof data[name] === "string") ||
          Object.keys(revisions).some(name => !storageKeys.includes(name) ||
            !Array.isArray(revisions[name]) || revisions[name].length !== 2 ||
            !Number.isSafeInteger(revisions[name][0]) || revisions[name][0] < 1 ||
            ![0, 1].includes(revisions[name][1]))) return reply({ error: "Invalid compact snapshot" }, 400);
      let cards;
      try { cards = JSON.parse(data.srs_cards_v2); }
      catch { return reply({ error: "Invalid card storage" }, 400); }
      if (cards?.compactEdits?.generation !== config.generation || Object.hasOwn(cards, "editHistory")) {
        return reply({ error: "Invalid compact card generation" }, 409);
      }
      // Each enrolled device serializes its own writes. This read is a rollback
      // check, and does not provide compare-and-swap on eventually consistent KV.
      const { value: previous, metadata } = await kv.getWithMetadata(slotKey(slot), { type: "stream" });
      if (!previous) return reply({ error: "Compact slot unavailable" }, 503);
      let previousSequence = metadata?.sequence;
      let previousBytes;
      if (!Number.isSafeInteger(previousSequence) || previousSequence < 0) {
        try {
          previousBytes = await new Response(previous).arrayBuffer();
          previousSequence = JSON.parse(decoder.decode(previousBytes)).sequence;
          if (!Number.isSafeInteger(previousSequence) || previousSequence < 0) throw Error("Invalid sequence");
        } catch {
          return reply({ error: "Compact slot unavailable" }, 503);
        }
      }
      if (sequence === previousSequence) {
        previousBytes ??= await new Response(previous).arrayBuffer();
        if (bytesEqual(previousBytes, bytes)) return reply({ ok: true, saved: true });
      } else if (!previousBytes) {
        await previous.cancel();
      }
      if (sequence <= previousSequence) return reply({ error: "Stale compact write" }, 409);
      await kv.put(slotKey(slot), bytes, { metadata: { sequence } });
      return reply({ ok: true, saved: true });
    }
    if (body.action === "get") {
      try {
        const profile = await configuration();
        if (profile && profile.mode !== "legacy-frozen") return reply({ error: "Upgrade required for cloud reads" }, 409);
      } catch (error) { if (error.kvLimit) throw error; return reply({ error: "Compact profile unavailable" }, 503); }
      const value = await env.TOEIC_SYNC_KV.get(key);
      // All stored values were serialized by SET. Preserve the envelope without
      // parsing and re-encoding another copy of the snapshot on each GET.
      return new Response('{"ok":true,"data":' + (value || "null") + "}", { headers });
    }

    if (body.action === "set") {
      try {
        if (await configuration()) return reply({ error: "Upgrade required for cloud writes" }, 409);
      } catch (error) { if (error.kvLimit) throw error; return reply({ error: "Compact profile unavailable" }, 503); }
      if (body.data === undefined) return reply({ error: "Missing data" }, 400);
      const value = JSON.stringify(body.data);
      if (value.length > MAX_SNAPSHOT_CHARS) {
        return reply({ error: "Data too large" }, 413);
      }
      await env.TOEIC_SYNC_KV.put(key, value);
      return reply({ ok: true, saved: true });
    }

    return reply({ error: "Unknown action" }, 400);
  }
};

export default {
  async fetch(request, env) {
    const binding = env.TOEIC_SYNC_KV;
    if (!binding) return worker.fetch(request, env);
    function operation(name, kind) {
      return async (...args) => {
        try { return await binding[name](...args); }
        catch (error) {
          const message = String(error?.message || "");
          const limited = /daily.{0,32}(limit|quota)|(limit|quota).{0,32}(per day|for the day|daily)|too many.{0,40}(per day|for the day|daily)/i.test(message);
          if (limited) throw Object.assign(Error("KV daily quota"), { kvLimit: kind + "-daily" });
          if (/\b429\b|rate limit|too many requests/i.test(message)) {
            throw Object.assign(Error("KV throttled"), { kvLimit: kind + "-throttled" });
          }
          throw error;
        }
      };
    }
    const kv = { list: operation("list", "read"), get: operation("get", "read"), getWithMetadata: operation("getWithMetadata", "read"), put: operation("put", "write"), delete: operation("delete", "write") };
    try { return await worker.fetch(request, { ...env, TOEIC_SYNC_KV: kv }); }
    catch (error) {
      if (!error.kvLimit) throw error;
      const now = Date.now(), day = 86400000;
      const delay = error.kvLimit.endsWith("-daily") ? Math.ceil(((Math.floor(now / day) + 1) * day - now) / 1000) : 5;
      return Response.json({ error: "Sync quota reached" }, { status: 429, headers: {
        "Access-Control-Allow-Origin": ALLOWED_ORIGIN, "Access-Control-Expose-Headers": "X-Memory-KV-Limit, Retry-After",
        "X-Memory-KV-Limit": error.kvLimit, "Retry-After": String(delay), "Vary": "Origin"
      } });
    }
  }
};
