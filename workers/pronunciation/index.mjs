const maxSeconds = 20;
const bytesPerSecond = 32000;
const maxBytes = 44 + maxSeconds * bytesPerSecond;
const monthlySeconds = 4 * 3600;
const quotaIntervalMs = 25000;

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
      'Access-Control-Allow-Headers':'Authorization, Content-Type, X-Pronunciation-Reference',
      'Cache-Control':'no-store','Vary':'Origin'
    };
    const reply = (status,body) => Response.json(body,{status,headers});
    if (new URL(request.url).pathname !== '/assess') return reply(404,{error:'route'});
    if (request.method === 'OPTIONS') return new Response(null,{status:204,headers});
    if (request.method !== 'POST') return reply(405,{error:'method'});
    try {
      if (!await authorized(request.headers.get('Authorization'),env.VOICE_TOKEN_SHA256)) {
        return reply(401,{error:'unauthorized'});
      }
      if (!env.AZURE_SPEECH_KEY || !/^[a-z0-9]+$/.test(env.AZURE_SPEECH_REGION ?? '') || !env.VOICE_QUOTA) {
        return reply(503,{error:'unavailable'});
      }
      let reference;
      try { reference = decodeURIComponent(request.headers.get('X-Pronunciation-Reference') ?? '').trim(); }
      catch { return reply(400,{error:'reference'}); }
      if (!reference || reference.length > 500 || request.headers.get('Content-Type') !== 'audio/wav') {
        return reply(400,{error:'input'});
      }
      const audio = await readAudio(request);
      if (!validAudio(audio)) return reply(400,{error:'audio'});
      const reservation = await env.VOICE_QUOTA.get(env.VOICE_QUOTA.idFromName('speech')).fetch('https://quota/reserve',{
        method:'POST',body:String(2 * Math.ceil((audio.length - 44) / bytesPerSecond))
      });
      if (reservation.status === 429) return reply(429,{error:'quota'});
      if (!reservation.ok) return reply(503,{error:'unavailable'});
      const endpoint = 'https://' + env.AZURE_SPEECH_REGION +
        '.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US&format=detailed';
      const azureHeaders = {'Ocp-Apim-Subscription-Key':env.AZURE_SPEECH_KEY,'Content-Type':'audio/wav; codecs=audio/pcm; samplerate=16000'};
      const recognize = async extra => {
        const upstream = await fetcher(endpoint,{
          method:'POST',headers:{...azureHeaders,...extra},body:audio,redirect:'error',signal:AbortSignal.timeout(10000)
        });
        if (!upstream.ok) return {error:upstream.status === 429 || upstream.status === 403 ? 'quota' : 'unavailable'};
        const body = await upstream.json();
        return {recognized:body.RecognitionStatus === 'Success',candidate:body.NBest?.[0]};
      };
      const raw = await recognize({});
      if (raw.error) return reply(raw.error === 'quota' ? 429 : 503,{error:raw.error});
      const transcript = raw.recognized ? raw.candidate?.Lexical?.trim() : '';
      if (!transcript) return reply(422,{error:'no-speech'});
      const settings = {ReferenceText:reference,GradingSystem:'HundredMark',Granularity:'Phoneme',Dimension:'Comprehensive'};
      const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(settings))));
      const graded = await recognize({'Pronunciation-Assessment':encoded}).catch(() => ({error:'unavailable'}));
      return reply(200,{transcript:transcript.slice(0,2000),assessment:graded.recognized ? assessment(graded.candidate) : null,
        assessmentError:graded.error ?? null});
    } catch {
      return reply(503,{error:'unavailable'});
    }
  };
}

export class VoiceQuota {
  constructor(state) { this.storage = state.storage; }
  async fetch(request) {
    const seconds = Number(await request.text());
    if (request.method !== 'POST' || !Number.isSafeInteger(seconds) || seconds < 2 || seconds > 2 * maxSeconds) {
      return new Response(null,{status:400});
    }
    const now = Date.now();
    // Keep a rolling 31-day budget independent of the provider's billing boundary.
    const windowMs = 31 * 86400000;
    const accepted = await this.storage.transaction(async txn => {
      const prior = await txn.get('budget') ?? [];
      const live = prior.filter(entry => entry.time > now - windowMs);
      if (now - (live.at(-1)?.time ?? 0) < quotaIntervalMs ||
          live.reduce((total,entry) => total + entry.seconds,0) + seconds > monthlySeconds) return false;
      await txn.put('budget',[...live,{time:now,seconds}]);
      return true;
    });
    return new Response(null,{status:accepted ? 204 : 429});
  }
}

export default {fetch:createHandler()};
