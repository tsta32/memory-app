import sync from '../worker.mjs';
import wordQuiz from '../../../word-quiz.js';

export function createCanary({host, code, generation, seed, expiresAt, revision}) {
  const profileKey = 'compact:' + code;
  const delta = 'delta:' + code + ':' + generation + ':';
  const mailbox = 'proposal:' + code + ':' + generation + ':';
  const reading = 'reading:' + code + ':' + generation + ':';
  const tokenIndex = /^reading-token:[a-f0-9]{64}$/;
  const physical = key => tokenIndex.test(key) ? reading+'token-index:'+key.slice(14) : key;
  const allows = key => key === profileKey || key.startsWith(delta) || key.startsWith(mailbox) || key.startsWith(reading) || tokenIndex.test(key);
  return {async fetch(request, env) {
    const url = new URL(request.url);
    const refuse = status => new Response(null,{status});
    if (url.hostname !== host || Date.now() >= expiresAt || !env.TOEIC_SYNC_KV) return refuse(404);
    if (url.pathname === '/__word_canary_version' && request.method === 'GET') return Response.json({revision});
    if (!['/compact','/proposals/list','/proposals/publish'].includes(url.pathname) &&
        !/^\/reading\/(?:pair|send|revoke|list|(?:read|ack)\/[a-f0-9-]{36})$/.test(url.pathname) &&
        !/^\/(?:delta\/(?:(?:read\/|block\/)[a-f0-9]{64}|commit)|proposals\/read\/[a-f0-9]{64})$/.test(url.pathname)) return refuse(404);
    if (request.method !== 'OPTIONS') {
      if (request.method !== 'POST') return refuse(405);
      if (url.pathname === '/compact') {
        if (Number(request.headers.get('Content-Length')) > 1024) return refuse(413);
        const reader = request.clone().body?.getReader();
        if (!reader) return refuse(400);
        let body;
        try {
          const decoder = new TextDecoder();
          let bytes=0, text='';
          for (let part=await reader.read();!part.done;part=await reader.read()) {
            bytes+=part.value.length;
            if (bytes>1024) return refuse(413);
            text+=decoder.decode(part.value,{stream:true});
          }
          body = JSON.parse(text+decoder.decode());
        } catch { return refuse(400); }
        finally { reader.releaseLock(); }
        if (body?.action !== 'get' || body.code !== code) return refuse(403);
      } else if (request.headers.get('Authorization') !== 'Bearer ' + code &&
        !(url.pathname.startsWith('/reading/') && /^Bearer rv1\.[a-f0-9]{64}$/.test(request.headers.get('Authorization')||''))) return refuse(403);
    }
    // Report only synthetic validation categories, never request content or credentials.
    let proposalCheck='not-publish';
    if(url.pathname==='/proposals/publish' && request.method==='POST'){
      try{
        const bytes=await request.clone().arrayBuffer();
        if(bytes.byteLength>32768) return refuse(413);
        const batch=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
        proposalCheck='parsed';
        try{wordQuiz.japanese.proposal(batch.proposal);proposalCheck='valid';}
        catch{proposalCheck='invalid';}
      }catch{proposalCheck='decode-error';}
    }
    const kv = env.TOEIC_SYNC_KV;
    const seeded = (key,type) => {
      if (!Object.hasOwn(seed,key)) return null;
      const bytes = new TextEncoder().encode(seed[key]);
      if (type === 'arrayBuffer') return bytes.buffer;
      if (type === 'stream') return new Response(bytes).body;
      return type === 'json' ? JSON.parse(seed[key]) : seed[key];
    };
    const binding = {
      async get(key,type) {
        if (!allows(key)) throw Error('Unexpected test key');
        const encoding = typeof type === 'object' ? type.type : type;
        if (Object.hasOwn(seed,key) && !key.includes(':slot:')) return seeded(key,encoding);
        return (await kv.get(physical(key),type)) ?? seeded(key,encoding);
      },
      async getWithMetadata(key,options) {
        if (!key.startsWith(delta)) throw Error('Unexpected test key');
        const result = await kv.getWithMetadata(key,options);
        return result.value == null && Object.hasOwn(seed,key)
          ? {value:seeded(key,options.type),metadata:{sequence:0}} : result;
      },
      put(key,value,options) {
        if (!allows(key) || key === profileKey) throw Error('Unexpected test write');
        if(tokenIndex.test(key)) { const b=JSON.parse(value); if(b.code!==code||b.generation!==generation) throw Error('Unexpected token binding'); }
        return kv.put(physical(key),value,{...options,expirationTtl:3600});
      },
      delete(key) {
        if (!key.startsWith(reading) && !tokenIndex.test(key)) throw Error('Unexpected test deletion');
        return kv.delete(physical(key));
      },
      list(options) {
        if (options.prefix !== mailbox && options.prefix !== reading+'pending:') throw Error('Unexpected test listing');
        return kv.list(options);
      }
    };
    const response=await sync.fetch(request,{TOEIC_SYNC_KV:binding,SENTENCE_PROPOSALS_ENABLED:'true'});
    const headers=new Headers(response.headers);
    headers.set('X-Canary-Revision',revision);
    headers.set('X-Canary-Proposal-Check',proposalCheck);
    return new Response(response.body,{status:response.status,headers});
  }};
}
