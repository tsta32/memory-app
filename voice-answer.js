(function(root){
'use strict';
const seconds = 20;
const sampleRate = 16000;
// Set only to the reviewed pronunciation Worker HTTPS origin before deploying the PWA.
const endpoint = '';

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
      const offline=new Offline(1,Math.floor(length*sampleRate/context.sampleRate),sampleRate);
      const buffer=offline.createBuffer(1,length,context.sampleRate);
      let offset=0;
      for(const chunk of chunks){buffer.getChannelData(0).set(chunk,offset);offset+=chunk.length;}
      chunks=[];
      const node=offline.createBufferSource();
      node.buffer=buffer;node.connect(offline.destination);node.start();
      return wav((await offline.startRendering()).getChannelData(0));
    };
  }).catch(error=>{close();throw error;});
}

function mount({canAnswer,reference,compare,commit},options={}) {
  const at=id=>document.getElementById(id);
  const mic=at('voiceMic'), stop=at('voiceStop'), key=at('voiceToken'), status=at('voiceStatus');
  const result=at('voiceResult'), audio=at('voiceAudio'), retry=at('voiceRetry'), review=at('voiceReview');
  const scores=at('voiceScores'), heard=at('voiceHeard'), expected=at('voiceExpected');
  const origin=options.endpoint??endpoint;
  const Audio=root.AudioContext||root.webkitAudioContext;
  const Offline=root.OfflineAudioContext||root.webkitOfflineAudioContext;
  if(!/^https:\/\/[a-z0-9.-]+$/i.test(origin)||!navigator.mediaDevices?.getUserMedia||!Audio||!Offline) return null;
  at('voiceControls').hidden=false;
  let job, audioURL, token;
  function release() {
    job?.controller.abort();
    clearTimeout(job?.timer);
    job=undefined;
    audio.pause();
    audio.removeAttribute('src');
    if(audioURL){audio.load();URL.revokeObjectURL(audioURL);audioURL=undefined;}
    mic.disabled=false;
    stop.hidden=true;
    result.hidden=true;
    review.hidden=true;
    retry.hidden=true;
    scores.replaceChildren();
    heard.textContent='';expected.textContent='';
    status.textContent='';
  }
  function reset() {release();mic.hidden=false;key.hidden=true;key.value='';}
  function abandon() {reset();token=undefined;}
  function showScores(assessment) {
    scores.replaceChildren();
    if (!assessment) {scores.textContent='발음 점수를 받지 못했습니다.';return;}
    const summary=document.createElement('p');
    const display=value=>Number.isFinite(value)?Math.round(value)+'/100':'—';
    summary.textContent='발음 정확도 '+display(assessment.accuracy)+' · 유창성 '+display(assessment.fluency);
    scores.append(summary);
    for(const word of assessment.words??[]){
      const item=document.createElement('span');
      item.textContent=word.word+' '+display(word.accuracy)+' ';
      if(Number.isFinite(word.accuracy)&&word.accuracy<70)item.className='voice-low';
      if(word.phonemes?.length){
        const detail=document.createElement('small');
        detail.textContent='('+word.phonemes.map(p=>p.symbol+' '+display(p.accuracy)).join(', ')+') ';
        item.append(detail);
      }
      scores.append(item);
    }
  }
  async function finish() {
    const active=job;
    if (!active?.stop || active.phase!=='recording')return;
    active.phase='processing';clearTimeout(active.timer);stop.hidden=true;
    status.textContent='음성 인식 및 발음 평가 중…';
    try {
      const blob=await active.stop();
      if(job!==active||!canAnswer(active.reference))return;
      audioURL=URL.createObjectURL(blob);audio.src=audioURL;
      const response=await fetch(origin+'/assess',{
        method:'POST',redirect:'error',cache:'no-store',credentials:'omit',
        headers:{Authorization:'Bearer '+token,'Content-Type':'audio/wav',
          'X-Pronunciation-Reference':encodeURIComponent(active.reference)},
        body:blob,signal:active.controller.signal
      });
      if(job!==active||!canAnswer(active.reference))return;
      if(!response.ok){
        if(response.status===401)token=undefined;
        throw Error(response.status===429?'quota':response.status===401?'auth':'api');
      }
      const payload=await response.json();
      if(job!==active||!canAnswer(active.reference))return;
      if(typeof payload.transcript!=='string'||!payload.transcript.trim())throw Error('api');
      active.transcript=payload.transcript;
      showScores(payload.assessment);
      result.hidden=false;
      const comparison=compare(active.transcript,active.reference);
      if(comparison.pass){
        job=undefined;mic.hidden=true;
        status.textContent='음성 답변이 정답과 일치했습니다.';
        commit(active.transcript,'match');
        return;
      }
      heard.innerHTML=comparison.y;
      expected.innerHTML=comparison.a;
      active.phase='review';review.hidden=false;retry.hidden=false;
      status.textContent='인식 결과를 확인하고 판정해 주세요.';
    } catch(error){
      if(job!==active)return;
      reset();
      status.textContent=error.message==='quota'?'음성 사용 한도 또는 요청 간격 제한입니다. 타이핑으로 계속할 수 있어요.':
        error.message==='auth'?'음성 기능 인증에 실패했습니다. 타이핑으로 계속할 수 있어요.':
        '음성을 처리하지 못했습니다. 타이핑으로 계속할 수 있어요.';
    } finally {
      if(job===active && active.phase==='processing'){reset();}
    }
  }
  async function start(){
    if(job && job.phase!=='review')return;
    if(!canAnswer())return;
    if(!token){
      if(!/^[a-f0-9]{64}$/.test(key.value.trim())){
        key.hidden=false;key.focus();
        status.textContent='음성 전용 키를 입력한 뒤 마이크를 누르세요. 녹음과 발음 평가용 정답이 Azure로 전송됩니다.';
        return;
      }
      token=key.value.trim();key.value='';key.hidden=true;
    }
    release();
    const active={controller:new AbortController(),reference:reference(),phase:'opening'};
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
    if(job?.phase!=='review'||!canAnswer(job.reference))return;
    const transcript=job.transcript;
    reset();commit(transcript,verdict);
  }
  mic.addEventListener('click',start);retry.addEventListener('click',start);
  stop.addEventListener('click',finish);
  at('voiceCorrect').addEventListener('click',()=>decide('correct'));
  at('voiceWrong').addEventListener('click',()=>decide('wrong'));
  root.addEventListener('pagehide',abandon);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)abandon();});
  return {reset,abandon};
}

root.MemoryVoiceAnswer={mount};
})(window);
