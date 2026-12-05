import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createHandler, VoiceQuota } from '../workers/pronunciation/index.mjs';

const origin = 'https://fixture.invalid';
const token = 'a'.repeat(64);
const hash = createHash('sha256').update(token).digest('hex');
function wave() {
  const b = Buffer.alloc(32044);
  b.write('RIFF'); b.writeUInt32LE(b.length-8,4);
  b.write('WAVEfmt ',8); b.writeUInt32LE(16,16); b.writeUInt16LE(1,20);
  b.writeUInt16LE(1,22); b.writeUInt32LE(16000,24); b.writeUInt32LE(32000,28);
  b.writeUInt16LE(2,32); b.writeUInt16LE(16,34);
  b.write('data',36); b.writeUInt32LE(b.length-44,40);
  return b;
}
const post = (authorization, body=wave(), host=origin) => new Request('https://speech.invalid/assess',{
  method:'POST',headers:{Origin:host,Authorization:authorization,'Content-Type':'audio/wav',
    'X-Pronunciation-Reference':encodeURIComponent('Expected sentence.')},body
});
function environment(status=204) {
  return {PWA_ORIGIN:origin,VOICE_TOKEN_SHA256:hash,AZURE_SPEECH_KEY:'synthetic',
    AZURE_SPEECH_REGION:'eastus',VOICE_QUOTA:{
      idFromName: name => name, get: () => ({fetch: async (_url,{body}) => {
        assert.equal(body,'2'); return new Response(null,{status});
      }})
    }};
}
test('rejects missing credentials, incorrect origin, invalid audio and exhausted quota before Azure',async()=>{
  const handle=createHandler(()=>assert.fail('unexpected Azure call'));
  assert.equal((await handle(post(''),environment())).status,401);
  assert.equal((await handle(post('Bearer '+token,wave(),'https://other.invalid'),environment())).status,403);
  assert.equal((await handle(post('Bearer '+token,Buffer.alloc(400)),environment())).status,400);
  assert.equal((await handle(post('Bearer '+token),environment(429))).status,429);
});
test('transcript only comes from unprompted recognition, and assessment excludes add-ons',async()=>{
  let calls=0;
  const handle=createHandler(async(_url,request)=>{
    calls++;
    const header=request.headers['Pronunciation-Assessment'];
    if(calls===1){
      assert.equal(header,undefined);
      return Response.json({RecognitionStatus:'Success',NBest:[{Lexical:'different words'}]});
    }
    assert.deepEqual(JSON.parse(atob(header)),{ReferenceText:'Expected sentence.',GradingSystem:'HundredMark',
      Granularity:'Phoneme',Dimension:'Comprehensive'});
    return Response.json({RecognitionStatus:'Success',NBest:[{Lexical:'expected sentence',AccuracyScore:60,
      FluencyScore:90,Words:[{Word:'Expected',AccuracyScore:60,Phonemes:[{Phoneme:'e',AccuracyScore:54}]}]}]});
  });
  const response=await handle(post('Bearer '+token),environment());
  assert.deepEqual(await response.json(),{transcript:'different words',assessment:{accuracy:60,fluency:90,
    words:[{word:'Expected',accuracy:60,phonemes:[{symbol:'e',accuracy:54}]}]},assessmentError:null});
  assert.equal(calls,2);
});
test('only numeric budget metadata is retained and repeat requests are limited',async()=>{
  let budget;
  const quota=new VoiceQuota({storage:{transaction:fn=>fn({get:()=>budget,put:(_key,value)=>{budget=value;}})}});
  const request=()=>new Request('https://quota/reserve',{method:'POST',body:'2'});
  assert.equal((await quota.fetch(request())).status,204);
  assert.equal((await quota.fetch(request())).status,429);
  assert.deepEqual(Object.keys(budget[0]).sort(),['seconds','time']);
});
