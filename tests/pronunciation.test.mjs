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
function environment(error, onRelease=()=>{}) {
  return {PWA_ORIGIN:origin,VOICE_TOKEN_SHA256:hash,AZURE_SPEECH_KEY:'synthetic',
    AZURE_SPEECH_REGION:'eastus',VOICE_QUOTA:{
      idFromName: name => name, get: () => ({fetch: async (url,{body}) => {
        if(url.endsWith('/release')){onRelease(body);return new Response(null,{status:204});}
        assert.equal(JSON.parse(body).seconds,2);
        return error ? Response.json({error},{status:429,headers:{'Retry-After':'1'}}) :
          new Response(null,{status:204});
      }})
    }};
}
test('rejects missing credentials, incorrect origin, invalid audio and exhausted quota before Azure',async()=>{
  const handle=createHandler(()=>assert.fail('unexpected Azure call'));
  assert.equal((await handle(post(''),environment())).status,401);
  assert.equal((await handle(post('Bearer '+token,wave(),'https://other.invalid'),environment())).status,403);
  assert.equal((await handle(post('Bearer '+token,Buffer.alloc(400)),environment())).status,400);
  assert.equal((await handle(post('Bearer '+token),environment('monthly-quota'))).status,429);
  const limited=await handle(post('Bearer '+token),environment('interval'));
  assert.equal(limited.headers.get('Retry-After'),'1');
  assert.equal(limited.headers.get('Access-Control-Expose-Headers'),'Retry-After');
  assert.deepEqual(await limited.json(),{error:'interval'});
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
  let released;
  const response=await handle(post('Bearer '+token),environment(undefined,id=>{released=id;}));
  assert.match(released,/^[0-9a-f-]{36}$/);
  assert.deepEqual(await response.json(),{transcript:'different words',assessment:{accuracy:60,fluency:90,
    words:[{word:'Expected',accuracy:60,phonemes:[{symbol:'e',accuracy:54}]}]},assessmentError:null});
  assert.equal(calls,2);
});

function quotaFixture() {
  const values = new Map();
  const quota = new VoiceQuota({storage:{transaction:fn=>fn({
    get:key=>values.get(key),put:(key,value)=>values.set(key,value),delete:key=>values.delete(key)
  })}});
  const call=(path,body)=>quota.fetch(new Request('https://quota/'+path,{method:'POST',body}));
  return {values,reserve:(lease,seconds=2)=>call('reserve',JSON.stringify({lease,seconds})),
    release:lease=>call('release',lease)};
}

test('blocks overlap, releases completed requests and admits the next recording after one second',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,0,1)});
  const {reserve,release,values}=quotaFixture();
  assert.equal((await reserve('first')).status,204);
  const busy=await reserve('second');
  assert.deepEqual(await busy.json(),{error:'busy'});
  assert.equal(busy.headers.get('Retry-After'),'2');
  await release('unrelated');
  assert.equal((await reserve('second')).status,429);
  await release('first');
  const interval=await reserve('second');
  assert.deepEqual(await interval.json(),{error:'interval'});
  assert.equal(interval.headers.get('Retry-After'),'1');
  t.mock.timers.tick(1000);
  assert.equal((await reserve('second')).status,204);
  assert.deepEqual(values.get('budget').map(row=>row.seconds),[2,2]);
  assert.deepEqual(Object.keys(values.get('budget')[0]).sort(),['seconds','time']);
});

test('expired leases recover without bypassing the rolling four-hour cap',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,0,1)});
  const {reserve,release,values}=quotaFixture();
  values.set('budget',[{time:Date.now()-10000,seconds:4*3600-4}]);
  assert.equal((await reserve('lost')).status,204);
  t.mock.timers.tick(30000);
  assert.equal((await reserve('next')).status,204);
  await release('lost');
  assert.equal(values.get('lease').id,'next');
  const monthly=await reserve('over-budget');
  assert.deepEqual(await monthly.json(),{error:'monthly-quota'});
  assert.equal(monthly.headers.get('Retry-After'),null);
  t.mock.timers.tick(31*86400000);
  assert.equal((await reserve('new-window')).status,204);
});

test('keeps the lease when Azure times out after accepting a connection',async()=>{
  const handle=createHandler(async()=>{throw new DOMException('timed out','TimeoutError');});
  let released=false;
  const response=await handle(post('Bearer '+token),environment(undefined,()=>{released=true;}));
  assert.equal(response.status,503);
  assert.deepEqual(await response.json(),{error:"speech-timeout"});
  assert.equal(released,false);
});


for (const [status, assessmentError] of [[429,'upstream-limit'],[503,'unavailable']]) {
  test('keeps independent recognition when assessment returns '+status,async()=>{
    let calls=0;
    const handle=createHandler(async()=>{
      if (++calls === 1) return Response.json({RecognitionStatus:'Success',NBest:[{Lexical:'independent result'}]});
      return new Response(null,{status});
    });
    const response=await handle(post('Bearer '+token),environment());
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{transcript:'independent result',assessment:null,assessmentError});
  });

  test('recognition failure still refuses grading and skips assessment for '+status,async()=>{
    let calls=0;
    const handle=createHandler(async()=>{
      calls++;
      return new Response(null,{status});
    });
    const response=await handle(post('Bearer '+token),environment());
    assert.equal(response.status,status);
    assert.equal((await response.json()).transcript,undefined);
    assert.equal(calls,1);
  });
}

test('classifies unexpected Azure responses without following redirects or disclosing body content',async()=>{
  for (const [status,body,error] of [[302,null,'speech-redirect'],[200,'invalid private response','speech-response']]) {
    const handle=createHandler(async(_url,options)=>{
      assert.equal(options.redirect,'manual');
      assert.equal(options.headers.Accept,'application/json');
      return new Response(body,{status});
    });
    const response=await handle(post('Bearer '+token),environment());
    assert.equal(response.status,503);
    assert.deepEqual(await response.json(),{error});
  }
});

test('Japanese uses the same reserved quota, independent transcript and explicit locale',async()=>{
  let calls=0;
  const reference='話しています';
  const handle=createHandler(async(url,request)=>{
    assert.equal(new URL(url).searchParams.get('language'),'ja-JP');
    const header=request.headers['Pronunciation-Assessment'];
    if(++calls===1){
      assert.equal(header,undefined);
      return Response.json({RecognitionStatus:'Success',NBest:[{Lexical:'はなしています'}]});
    }
    assert.equal(JSON.parse(Buffer.from(header,'base64').toString('utf8')).ReferenceText,reference);
    return Response.json({RecognitionStatus:'Success',NBest:[{Lexical:reference,AccuracyScore:80,FluencyScore:90}]});
  });
  const request=language=>new Request('https://speech.invalid/assess',{method:'POST',
    headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'audio/wav',
      'X-Pronunciation-Reference':encodeURIComponent(reference),'X-Pronunciation-Language':language},body:wave()});
  assert.equal((await handle(request('fr-FR'),environment())).status,400);
  assert.equal(calls,0);
  const response=await handle(request('ja-JP'),environment());
  assert.equal(response.status,200);
  assert.match(response.headers.get('Access-Control-Allow-Headers'),/X-Pronunciation-Language/);
  const payload=await response.json();
  assert.equal(payload.language,'ja-JP');
  assert.equal(payload.transcript,'はなしています');
  assert.equal(payload.assessment.accuracy,80);
  assert.equal(calls,2);
});
