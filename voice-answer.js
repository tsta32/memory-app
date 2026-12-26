(function(root){
'use strict';
const seconds = 20;
const sampleRate = 16000;
const requestTimeoutMs = 25000;
// Set only to the reviewed pronunciation Worker HTTPS origin before deploying the PWA.
const endpoint = 'https://memory-app-pronunciation-test.memory-app-voice-test.workers.dev';

function wav(samples) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  function label(offset, text) {
    for (let i=0;i<text.length;i++) view.setUint8(offset+i,text.charCodeAt(i));
  }
  label(0,'RIFF');view.setUint32(4,buffer.byteLength-8,true);
  label(8,'WAVE');label(12,'fmt ');view.setUint32(16,16,true);
  view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);
  label(36,'data');view.setUint32(40,samples.length*2,true);
  samples.forEach((sample,i)=>{
    const clipped=Math.max(-1,Math.min(1,sample));
    view.setInt16(44+i*2,clipped*(clipped<0?32768:32767),true);
  });
  return new Blob([buffer],{type:'audio/wav'});
}

function capture(signal,onLimit) {
  const Audio = root.AudioContext || root.webkitAudioContext;
  const Offline = root.OfflineAudioContext || root.webkitOfflineAudioContext;
  const context = new Audio();
  let stream,source,processor,chunks=[],length=0,closed=false;
  function close() {
    if (closed) return;
    closed=true;
    if (processor) {processor.onaudioprocess=null;processor.disconnect();}
    source?.disconnect();
    stream?.getTracks().forEach(track=>track.stop());
    context.close().catch(()=>{});
  }
  signal.addEventListener('abort',()=>{
    chunks=[];close();
  },{once:true});
  const ready=context.resume();
  // Microphone permission and AudioContext activation both start in the button gesture.
  return Promise.all([ready,navigator.mediaDevices.getUserMedia({audio:{channelCount:1}}).then(value=>{
    stream=value;
    if (signal.aborted || closed) stream.getTracks().forEach(track=>track.stop());
  })]).then(()=>{
    if(signal.aborted)throw new DOMException('Cancelled','AbortError');
    source=context.createMediaStreamSource(stream);
    processor=context.createScriptProcessor(2048,1,1);
    processor.onaudioprocess=event=>{
      const data=event.inputBuffer.getChannelData(0);
      const count=Math.min(data.length,context.sampleRate*seconds-length);
      if(count>0){chunks.push(data.slice(0,count));length+=count;}
      if(length>=context.sampleRate*seconds)onLimit();
    };
    source.connect(processor);
    processor.connect(context.destination);
    return async ()=>{
      close();
      if(!length || signal.aborted)throw Error('empty');
      const inputRate=context.sampleRate;
      const samples=new Float32Array(length);
      let offset=0;
      for(const chunk of chunks){samples.set(chunk,offset);offset+=chunk.length;}
      chunks=[];
      const outputLength=Math.floor(length*sampleRate/inputRate);
      if(!outputLength)throw Error('empty');
      if(inputRate===sampleRate)return wav(samples);
      try{
        const offline=new Offline(1,outputLength,sampleRate);
        const buffer=offline.createBuffer(1,length,inputRate);
        buffer.getChannelData(0).set(samples);
        const node=offline.createBufferSource();
        node.buffer=buffer;node.connect(offline.destination);node.start();
        return wav((await offline.startRendering()).getChannelData(0));
      }catch{
        // Some mobile audio engines reject an offline context at 16 kHz.
        const output=new Float32Array(outputLength),ratio=inputRate/sampleRate;
        for(let i=0;i<output.length;i++){
          const begin=i*ratio,end=(i+1)*ratio;
          let total=0;
          for(let j=Math.floor(begin);j<Math.ceil(end)&&j<samples.length;j++){
            total+=samples[j]*(Math.min(end,j+1)-Math.max(begin,j));
          }
          output[i]=total/ratio;
        }
        return wav(output);
      }
    };
  }).catch(error=>{close();throw error;});
}

function mount({canAnswer,reference,compare,commit},options={}) {
  const at=id=>document.getElementById((options.idPrefix??'')+id);
  const mic=at('voiceMic'), stop=at('voiceStop'), cancel=at('voiceCancel'), key=at('voiceToken'), status=at('voiceStatus');
  const result=at('voiceResult'), audio=at('voiceAudio'), retry=at('voiceRetry'), review=at('voiceReview');
  const scores=at('voiceScores'), heard=at('voiceHeard'), expected=at('voiceExpected');
  const origin=options.endpoint??endpoint;
  const Audio=root.AudioContext||root.webkitAudioContext;
  const Offline=root.OfflineAudioContext||root.webkitOfflineAudioContext;
  if(!/^https:\/\/[a-z0-9.-]+$/i.test(origin)||!navigator.mediaDevices?.getUserMedia||!Audio||!Offline) return null;
  at('voiceControls').hidden=false;
  const tokenStorageKey='memory-app.voice-token:'+origin;
  function readSavedToken(){
    try {
      const saved=root.localStorage.getItem(tokenStorageKey);
      return /^[a-f0-9]{64}$/.test(saved??'')?saved:undefined;
    } catch { return undefined; }
  }
  function rememberToken(value){
    try {
      if(value)root.localStorage.setItem(tokenStorageKey,value);
      else root.localStorage.removeItem(tokenStorageKey);
    } catch { /* Continue with the current session if storage is unavailable. */ }
  }
  let job, audioURL, token, cooldownTimer, retryAt=0, retryReason;
  function release() {
    job?.controller.abort();
    clearTimeout(job?.timer);
    job=undefined;
    audio.pause();
    audio.removeAttribute('src');
    if(audioURL){audio.load();URL.revokeObjectURL(audioURL);audioURL=undefined;}
    mic.disabled=false;
    stop.hidden=true;
    cancel.hidden=true;
    result.hidden=true;
    review.hidden=true;
    retry.hidden=true;
    scores.replaceChildren();
    heard.textContent='';expected.textContent='';
    status.textContent='';
  }
  function showCooldown() {
    clearTimeout(cooldownTimer);
    const remaining=Math.ceil((retryAt-Date.now())/1000);
    if (remaining<=0) {
      mic.disabled=false;
      return false;
    }
    mic.disabled=true;
    status.textContent=(retryReason==='busy'?'다른 음성 요청을 처리 중입니다. ':'음성 요청 간격 제한입니다. ')+
      remaining+'초 뒤 다시 녹음할 수 있어요.';
    cooldownTimer=setTimeout(()=>{
      if(!showCooldown())status.textContent='다시 녹음하거나 타이핑으로 계속할 수 있어요.';
    },Math.min(1000,retryAt-Date.now()));
    return true;
  }
  function reset() {
    release();mic.hidden=false;key.hidden=true;key.value='';
    showCooldown();
  }
  function abandon() {
    reset();token=undefined;clearTimeout(cooldownTimer);
  }
  function interrupt(message) {
    if(job?.phase!=='processing')return;
    reset();status.textContent=message+' 다시 녹음하거나 타이핑으로 계속할 수 있어요.';
  }
  function handleLimit(response,payload) {
    const reason=payload?.error;
    const wait=Number(response.headers.get('Retry-After'));
    if((reason==='interval'||reason==='busy')&&Number.isSafeInteger(wait)&&wait>0&&wait<=30){
      retryAt=Date.now()+wait*1000;retryReason=reason;reset();return;
    }
    reset();
    status.textContent=reason==='monthly-quota'?'월간 음성 사용 한도를 넘었습니다. 타이핑으로 계속할 수 있어요.':
      '음성 서비스가 요청을 제한했습니다. 타이핑으로 계속할 수 있어요.';
  }
  function showScores(assessment,error) {
    const title=document.createElement('h3');
    title.className='voice-score-title';
    title.textContent='발음';
    scores.replaceChildren(title);
    if (!assessment) {
      scores.append(error==='upstream-limit'?'발음 평가 요청이 제한되어 점수를 받지 못했습니다.':
        '발음 점수를 받지 못했습니다.');
      return;
    }
    const summary=document.createElement('p');
    const display=value=>Number.isFinite(value)?Math.round(value)+'/100':'—';
    summary.textContent='발음 정확도 '+display(assessment.accuracy)+' · 유창성 '+display(assessment.fluency);
    scores.append(summary);
    for(const word of assessment.words??[]){
      const item=document.createElement('div');
      item.className='voice-score-word';
      const label=document.createElement('strong');
      const text=word.word+' '+display(word.accuracy);
      if(options.presentText)options.presentText(label,text);else label.textContent=text;
      if(Number.isFinite(word.accuracy)&&word.accuracy<70)label.className='voice-low';
      item.append(label);
      if(word.phonemes?.length){
        const detail=document.createElement('small');
        detail.textContent=word.phonemes.map(p=>p.symbol+' '+display(p.accuracy)).join(' · ');
        item.append(detail);
      }
      scores.append(item);
    }
  }
  async function finish() {
    const active=job;
    if (!active?.stop || active.phase!=='recording')return;
    active.phase='processing';clearTimeout(active.timer);stop.hidden=true;cancel.hidden=false;
    active.timer=setTimeout(()=>{
      if(job===active)interrupt('음성 요청 제한시간을 넘었습니다.');
    },requestTimeoutMs);
    status.textContent='음성 인식 및 발음 평가 중…';
    let failure='녹음 데이터를 만들지 못했습니다.';
    try {
      const blob=await active.stop();
      if(job!==active||!canAnswer(active.reference))return;
      audioURL=URL.createObjectURL(blob);audio.src=audioURL;
      failure='음성 서버에 연결하지 못했습니다.';
      const response=await fetch(origin+'/assess',{
        method:'POST',redirect:'error',cache:'no-store',credentials:'omit',
        headers:{Authorization:'Bearer '+token,'Content-Type':'audio/wav',
          'X-Pronunciation-Reference':encodeURIComponent(active.reference),
          ...(active.language==='ja-JP'?{'X-Pronunciation-Language':'ja-JP'}:{})},
        body:blob,signal:active.controller.signal
      });
      if(job!==active||!canAnswer(active.reference))return;
      const payload=await response.json().catch(()=>null);
      if(job!==active||!canAnswer(active.reference))return;
      if(response.status===429){handleLimit(response,payload);return;}
      if(!response.ok){
        if(response.status===401){token=undefined;rememberToken();}
        const serviceErrors={
          'speech-config':'음성 서비스의 키 또는 리전 설정이 누락됐습니다.',
          'quota-unavailable':'음성 사용량 확인 서비스에 연결하지 못했습니다.',
          'speech-auth':'Azure가 음성 서비스 키 또는 리전을 거부했습니다.',
          'speech-input':'Azure가 녹음 요청 형식을 거부했습니다.',
          'speech-connection':'음성 서버가 Azure에 연결하지 못했습니다.',
          'speech-timeout':'Azure 응답 제한시간을 넘었습니다.',
          'speech-response':'Azure 응답에서 음성 인식 결과를 읽지 못했습니다.',
          'speech-redirect':'Azure가 다른 주소로 요청을 보냈습니다.'
        };
        failure=response.status===503&&Object.hasOwn(serviceErrors,payload?.error)?serviceErrors[payload.error]:
          response.status===401?'음성 기능 인증에 실패했습니다.':
          response.status===422?(active.language==='ja-JP'?'일본어':'영어')+' 음성이 감지되지 않았습니다.':
          response.status===400?'서버가 녹음 형식을 받지 못했습니다.':
          '음성 서버가 요청을 처리하지 못했습니다 (HTTP '+response.status+').';
        throw Error('api');
      }
      failure='음성 서버에서 인식 결과를 받지 못했습니다.';
      if(!payload)throw Error('api');
      if(active.language==='ja-JP'&&payload.language!=='ja-JP'){
        failure='일본어 음성 기능이 아직 서버에 반영되지 않았습니다.';throw Error('api');
      }
      clearTimeout(active.timer);cancel.hidden=true;
      if(typeof payload.transcript!=='string'||!payload.transcript.trim())throw Error('api');
      rememberToken(token);
      active.transcript=payload.transcript;
      showScores(payload.assessment,payload.assessmentError);
      result.hidden=false;
      const comparison=compare(active.transcript,active.reference);
      let reading='';
      if(!comparison.pass&&active.language==='ja-JP'&&options.matchReading){
        status.textContent='일본어 읽기 비교 중…';cancel.hidden=false;
        reading=await options.matchReading(active.transcript);
        if(job!==active||!canAnswer(active.reference))return;
        cancel.hidden=true;
      }
      if(comparison.pass||reading){
        job=undefined;mic.hidden=true;
        status.textContent=reading?'읽기 일치 · '+active.transcript+' → '+reading:'음성 답변이 정답과 일치했습니다.';
        commit(active.transcript,'match');
        return;
      }
      if(options.plainComparison){
        if(options.presentText){options.presentText(heard,active.transcript);options.presentText(expected,active.reference);}
        else {heard.textContent=active.transcript;expected.textContent=active.reference;}
      }else{
        heard.innerHTML=comparison.y;
        expected.innerHTML=comparison.a;
      }
      at('voiceCorrect').hidden=options.allowManualCorrect?.()===false;
      active.phase='review';review.hidden=false;retry.hidden=false;
      status.textContent='인식 결과를 확인하고 판정해 주세요.';
    } catch(error){
      if(job!==active)return;
      reset();
      status.textContent=(error.message==='empty'?'녹음에서 음성 데이터가 들어오지 않았습니다.':failure)+
        ' 타이핑으로 계속할 수 있어요.';
    } finally {
      if(job===active && active.phase==='processing'){reset();}
    }
  }
  async function start(){
    if(job && job.phase!=='review')return;
    if(!canAnswer()||showCooldown())return;
    token??=readSavedToken();
    if(!token){
      if(!/^[a-f0-9]{64}$/.test(key.value.trim())){
        key.hidden=false;key.focus();
        status.textContent='음성 전용 키를 입력한 뒤 마이크를 누르세요. 인증에 성공하면 이 기기에 키를 저장합니다. 녹음과 발음 평가용 정답이 Azure로 전송됩니다.';
        return;
      }
      token=key.value.trim();key.value='';key.hidden=true;
    }
    release();
    const active={controller:new AbortController(),reference:reference(),language:options.language?.()??'en-US',phase:'opening'};
    job=active;mic.disabled=true;
    status.textContent='마이크 권한을 기다리는 중…';
    try{
      active.stop=await (options.capture??capture)(active.controller.signal,finish);
      if(job!==active)return;
      if(!canAnswer(active.reference)){reset();return;}
      active.phase='recording';stop.hidden=false;
      active.timer=setTimeout(finish,seconds*1000);
      status.textContent='녹음 중 · 최대 20초';
    }catch{
      if(job!==active)return;
      reset();status.textContent='마이크를 열 수 없습니다. 타이핑으로 계속할 수 있어요.';
    }
  }
  function decide(verdict){
    if(job?.phase!=='review'||!canAnswer(job.reference)||
        (verdict==='correct'&&options.allowManualCorrect?.()===false))return;
    const transcript=job.transcript;
    reset();commit(transcript,verdict);
  }
  mic.addEventListener('click',start);retry.addEventListener('click',start);
  stop.addEventListener('click',finish);
  cancel.addEventListener('click',()=>interrupt('음성 요청을 취소했습니다.'));
  at('voiceCorrect').addEventListener('click',()=>decide('correct'));
  at('voiceWrong').addEventListener('click',()=>decide('wrong'));
  root.addEventListener('pagehide',abandon);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)abandon();});
  return {reset,abandon};
}

root.MemoryVoiceAnswer={mount};
})(window);
