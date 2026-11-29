const ALLOWED_ORIGIN = "https://tsta32.github.io";
const MAX_SNAPSHOT_CHARS = 5_000_000;
const MAX_SNAPSHOT_BYTES = 8 * 1024 * 1024;
const MAX_REQUEST_BYTES = 9 * 1024 * 1024;
const encoder = new TextEncoder();
const oversized = Symbol("oversized payload");

async function readRequest(request) {
  if (Number(request.headers.get("Content-Length")) > MAX_REQUEST_BYTES) return oversized;
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body");
  let buffer = new Uint8Array(64 * 1024);
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const needed = total + value.byteLength;
    if (needed > MAX_REQUEST_BYTES) {
      await reader.cancel();
      return oversized;
    }
    if (needed > buffer.byteLength) {
      const grown = new Uint8Array(Math.min(MAX_REQUEST_BYTES, Math.max(needed, buffer.byteLength * 2)));
      grown.set(buffer.subarray(0, total));
      buffer = grown;
    }
    buffer.set(value, total);
    total = needed;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, total)));
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = {
      "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Expose-Headers": "X-Memory-Sync-Max-Chars, X-Memory-Sync-Max-Bytes",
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

    let body;
    try {
      body = await readRequest(request);
    } catch {
      return reply({ error: "Invalid JSON" }, 400);
    }
    if (body === oversized) return reply({ error: "Data too large" }, 413);
    if (!body || typeof body !== "object") return reply({ error: "Invalid JSON" }, 400);
    const code = String(body.code || "").trim();
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(code)) return reply({ error: "Invalid sync code" }, 400);

    const key = `sync:${code}`;
    if (body.action === "get") {
      const value = await env.TOEIC_SYNC_KV.get(key);
      // All stored values were serialized by SET. Preserve the envelope without
      // parsing and re-encoding another copy of the snapshot on each GET.
      return new Response('{"ok":true,"data":' + (value || "null") + "}", { headers });
    }

    if (body.action === "set") {
      if (body.data === undefined) return reply({ error: "Missing data" }, 400);
      const value = JSON.stringify(body.data);
      if (value.length > MAX_SNAPSHOT_CHARS || encoder.encode(value).byteLength > MAX_SNAPSHOT_BYTES) {
        return reply({ error: "Data too large" }, 413);
      }
      await env.TOEIC_SYNC_KV.put(key, value);
      return reply({ ok: true, saved: true });
    }

    return reply({ error: "Unknown action" }, 400);
  }
};
