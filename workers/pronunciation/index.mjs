const maxSeconds = 20;
const bytesPerSecond = 32000;
const maxBytes = 44 + maxSeconds * bytesPerSecond;
const monthlySeconds = 4 * 3600;
const quotaIntervalMs = 1000;
const leaseMs = 30000; // Longer than the two sequential Azure timeouts.
const budgetWindowMs = 31 * 86400000;

async function authorized(header, expected) {
  const token = header?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token || !/^[a-f0-9]{64}$/.test(expected ?? '')) return false;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  let difference = 0;
  for (let i = 0; i < hash.length; i++) difference |= hash[i] ^ parseInt(expected.slice(i * 2, i * 2 + 2), 16);
  return difference === 0;
}

async function readAudio(request) {
  if (!request.body || Number(request.headers.get('Content-Length')) > maxBytes) return null;
  const reader = request.body.getReader();
  const output = new Uint8Array(maxBytes);
  let size = 0;
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    if (size + value.length > maxBytes) {
      await reader.cancel();
      return null;
    }
    output.set(value,size);
    size += value.length;
  }
  return output.subarray(0,size);
}

function validAudio(bytes) {
  if (!bytes || bytes.length < 364 || bytes.length % 2) return false;
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const u32 = offset => view.getUint32(offset,true);
  const u16 = offset => view.getUint16(offset,true);
  const tag = (offset,text) => text.split('').every((c,i) => c.charCodeAt(0) === bytes[offset+i]);
  return tag(0,'RIFF') && u32(4) === bytes.length-8 && tag(8,'WAVE') && tag(12,'fmt ') &&
    u32(16) === 16 && u16(20) === 1 && u16(22) === 1 && u32(24) === 16000 &&
    u32(28) === bytesPerSecond && u16(32) === 2 && u16(34) === 16 &&
    tag(36,'data') && u32(40) === bytes.length-44;
}

function score(value) {
  return typeof value === 'number' && value >= 0 && value <= 100 ? value : null;
}

function assessment(candidate) {
  if (!candidate) return null;
  const accuracy = score(candidate.AccuracyScore);
  const fluency = score(candidate.FluencyScore);
  if (accuracy === null && fluency === null) return null;
  return {accuracy,fluency,words:(candidate.Words ?? []).slice(0,100).map(word => ({
    word:String(word.Word ?? '').slice(0,100),accuracy:score(word.AccuracyScore),
    phonemes:(word.Phonemes ?? []).slice(0,50).map(phoneme => ({
      symbol:String(phoneme.Phoneme ?? '').slice(0,20),accuracy:score(phoneme.AccuracyScore)
    }))
  }))};
}

export function createHandler(fetcher = fetch) {
  return async (request,env) => {
    const origin = request.headers.get('Origin');
    if (!origin || origin !== env.PWA_ORIGIN) return new Response(null,{status:403});
    const headers = {
      'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
      'Access-Control-Allow-Headers':'Authorization, Content-Type, X-Pronunciation-Reference, X-Pronunciation-Language',
      'Access-Control-Expose-Headers':'Retry-After','Cache-Control':'no-store','Vary':'Origin'
    };
    const reply = (status,body,extra) => Response.json(body,{status,headers:{...headers,...extra}});
    if (new URL(request.url).pathname !== '/assess') return reply(404,{error:'route'});
    if (request.method === 'OPTIONS') return new Response(null,{status:204,headers});
    if (request.method !== 'POST') return reply(405,{error:'method'});
    let quota, lease, releaseSafe = true, phase = 'worker-unavailable';
    try {
      if (!await authorized(request.headers.get('Authorization'),env.VOICE_TOKEN_SHA256)) {
        return reply(401,{error:'unauthorized'});
      }
      if (!env.AZURE_SPEECH_KEY?.trim() || !/^[a-z0-9]+$/.test(env.AZURE_SPEECH_REGION?.trim() ?? '')) {
        return reply(503,{error:'speech-config'});
      }
      if (!env.VOICE_QUOTA) return reply(503,{error:'quota-unavailable'});
      const language = request.headers.get('X-Pronunciation-Language') ?? 'en-US';
      if (language !== 'en-US' && language !== 'ja-JP') return reply(400,{error:'language'});
      let reference;
      try { reference = decodeURIComponent(request.headers.get('X-Pronunciation-Reference') ?? '').trim(); }
      catch { return reply(400,{error:'reference'}); }
      if (!reference || reference.length > 500 || request.headers.get('Content-Type') !== 'audio/wav') {
        return reply(400,{error:'input'});
      }
      const audio = await readAudio(request);
      if (!validAudio(audio)) return reply(400,{error:'audio'});
      phase = 'quota-unavailable';
      quota = env.VOICE_QUOTA.get(env.VOICE_QUOTA.idFromName('speech'));
      lease = crypto.randomUUID();
      const reservation = await quota.fetch('https://quota/reserve',{
        method:'POST',body:JSON.stringify({lease,seconds:2 * Math.ceil((audio.length - 44) / bytesPerSecond)})
      });
      if (reservation.status === 429) {
        lease = undefined;
        const retryAfter = reservation.headers.get('Retry-After');
        return reply(429,await reservation.json(),retryAfter ? {'Retry-After':retryAfter} : undefined);
      }
      if (!reservation.ok) return reply(503,{error:'quota-unavailable'});
      phase = 'speech-connection';
      const endpoint = 'https://' + env.AZURE_SPEECH_REGION.trim() +
        '.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=' + language + '&format=detailed';
      const azureHeaders = {'Ocp-Apim-Subscription-Key':env.AZURE_SPEECH_KEY.trim(),'Content-Type':'audio/wav; codecs=audio/pcm; samplerate=16000'};
      const recognize = async extra => {
        releaseSafe = false;
        const signal = AbortSignal.timeout(10000);
        let upstream;
        try {
          upstream = await fetcher(endpoint,{
            method:'POST',headers:{...azureHeaders,...extra,Accept:'application/json'},body:audio,redirect:'manual',signal
          });
        } catch (error) {
          return {error:signal.aborted || error?.name==='TimeoutError' ? 'speech-timeout' : 'speech-connection'};
        }
        if (upstream.status===204) {
          releaseSafe=true;
          return {recognized:false};
        }
        if (!upstream.ok) {
          releaseSafe = true;
          const error = upstream.status === 429 ? 'upstream-limit' :
            upstream.status === 401 || upstream.status === 403 ? 'speech-auth' :
            upstream.status === 400 || upstream.status === 415 ? 'speech-input' :
            upstream.status >= 300 && upstream.status < 400 ? 'speech-redirect' : 'unavailable';
          return {error};
        }
        let body;
        try { body = await upstream.json(); }
        catch {
          releaseSafe = !signal.aborted;
          return {error:signal.aborted ? 'speech-timeout' : 'speech-response'};
        }
        releaseSafe = true;
        if (!body || typeof body.RecognitionStatus!=='string') return {error:'speech-response'};
        return {recognized:body.RecognitionStatus === 'Success',candidate:body.NBest?.[0]};
      };
      const raw = await recognize({});
      if (raw.error) return reply(raw.error === 'upstream-limit' ? 429 : 503,{error:raw.error});
      const transcript = raw.recognized ? raw.candidate?.Lexical?.trim() : '';
      if (!transcript) return reply(422,{error:'no-speech'});
      const settings = {ReferenceText:reference,GradingSystem:'HundredMark',Granularity:'Phoneme',Dimension:'Comprehensive'};
      const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(settings))));
      const graded = await recognize({'Pronunciation-Assessment':encoded}).catch(() => ({error:'unavailable'}));
      return reply(200,{transcript:transcript.slice(0,2000),assessment:graded.recognized ? assessment(graded.candidate) : null,
        assessmentError:graded.error ?? null,...(language==='ja-JP'?{language}:{})});
    } catch {
      return reply(503,{error:phase});
    } finally {
      // After a network timeout Azure may still be processing; let the lease expire.
      if (lease && releaseSafe) {
        try { await quota.fetch('https://quota/release',{method:'POST',body:lease}); }
        catch { /* The lease expires if this release cannot reach the quota object. */ }
      }
    }
  };
}

export class VoiceQuota {
  constructor(state) { this.storage = state.storage; }
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (request.method !== 'POST') return new Response(null,{status:405});
    if (path === '/release') {
      const lease = await request.text();
      await this.storage.transaction(async txn => {
        if ((await txn.get('lease'))?.id === lease) await txn.delete('lease');
      });
      return new Response(null,{status:204});
    }
    if (path !== '/reserve') return new Response(null,{status:404});
    const {lease,seconds} = await request.json();
    if (typeof lease !== 'string' || !lease || !Number.isSafeInteger(seconds) ||
        seconds < 2 || seconds > 2 * maxSeconds) return new Response(null,{status:400});
    const now = Date.now();
    const denial = await this.storage.transaction(async txn => {
      const live = (await txn.get('budget') ?? []).filter(entry => entry.time > now - budgetWindowMs);
      if (live.reduce((total,entry) => total + entry.seconds,0) + seconds > monthlySeconds) {
        return {error:'monthly-quota'};
      }
      const active = await txn.get('lease');
      if (active?.expires > now) {
        // The active job can finish early, so allow a new attempt after a short wait.
        return {error:'busy',retry:Math.min(2,Math.ceil((active.expires - now)/1000))};
      }
      const remaining = (live.at(-1)?.time ?? 0) + quotaIntervalMs - now;
      if (remaining > 0) return {error:'interval',retry:Math.ceil(remaining/1000)};
      await txn.put('budget',[...live,{time:now,seconds}]);
      await txn.put('lease',{id:lease,expires:now+leaseMs});
      return null;
    });
    if (!denial) return new Response(null,{status:204});
    const headers = denial.retry ? {'Retry-After':String(denial.retry)} : undefined;
    return Response.json({error:denial.error},{status:429,headers});
  }
}

export default {fetch:createHandler()};
