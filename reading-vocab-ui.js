(function(root){
'use strict';
const key='srs_settings_v1',api=root.MemoryWordQuiz.readingVocabulary;
function mount(hooks){
  if(document.documentElement.dataset.readingVocab!=='enabled')return;
  const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
  const btn=(text,run)=>{const b=el('button',text);b.type='button';b.className='sort-btn';b.addEventListener('click',run);return b;};
  const field=(label,tag='input')=>{const wrap=el('label',label),input=el(tag);input.setAttribute('aria-label',label);wrap.append(input);return [wrap,input];};
  const read=()=>JSON.parse(localStorage.getItem(key)||'{}');
  const id=()=>crypto.randomUUID();
  const dialog=el('dialog');dialog.id='readingVocabDialog';dialog.className='card';
  dialog.style.cssText='width:min(92vw,540px);max-height:88dvh;overflow:auto;color:var(--text);background:var(--surface);padding:16px;';
  const nav=el('div');nav.className='word-toolbar';
  const title=el('h2','독해 단어');title.id='readingVocabTitle';dialog.setAttribute('aria-labelledby',title.id);
  const status=el('p');status.setAttribute('role','status');
  const body=el('div');let mode='list',busy=false,controller=null,queue=[],current=null,correct=0,total=0;
  const notice=value=>status.textContent=value;
  const save=updated=>{
    const before=localStorage.getItem(key)||'{}',after=JSON.stringify(updated);
    if(after===before)return;
    if(Math.max(0,after.length-before.length)*2+32768>root.MemoryStorageCapacity.local(localStorage).remaining)throw Error('기기의 저장 공간이 부족합니다.');
    if(hooks.capacity&&!hooks.capacity(after))throw Error('동기화 저장 한도에 도달했습니다.');
    localStorage.setItem(key,after);
  };
  function run(fn){try{fn();}catch(e){notice(e.message||'기록을 처리하지 못했습니다.');}}
  function change(next){if(busy)return;mode=next;notice('');paint();}
  nav.append(btn('목록',()=>change('list')),btn('등록 대기함',()=>change('inbox')),btn('직접 등록',()=>change('add')),btn('시험 시작',()=>start()),btn('닫기',()=>dialog.close()));
  dialog.append(title,nav,status,body);document.body.append(dialog);
  const launch=btn('독해 단어',()=>{if(hooks.blocked())return;mode='list';notice('');paint();dialog.showModal();});
  launch.id='tabReadingVocab';launch.className='main-tab';
  const tab=document.getElementById('tabAllWords');tab.after(launch);
  function language(){
    const ja=document.documentElement.dataset.studyLanguage==='ja';
    launch.hidden=ja;
    if(!ja)tab.textContent='템플릿 단어';
  }
  new MutationObserver(language).observe(document.documentElement,{attributes:true,attributeFilter:['data-study-language']});
  language();

  if(root.memoryReadingTransfer){
    const connect=btn('Loop 연결 코드',()=>change('pair'));
    const receive=btn('Loop에서 가져오기',async()=>{
      if(busy)return;
      dialog.close();launch.disabled=true;
      try{
        const result=await root.memoryReadingTransfer.receive();
        if(!hooks.blocked()){mode='inbox';paint();dialog.showModal();notice('Loop '+result.added+'개 추가 · '+result.received+'개 묶음 확인');}
        else root.alert('Loop '+result.added+'개를 등록 대기함에 추가했습니다.');
      }catch(e){
        if(!hooks.blocked()){mode='inbox';paint();dialog.showModal();notice('가져오기 실패: '+e.message);}
        else root.alert('Loop 가져오기 실패: '+e.message);
      }finally{launch.disabled=false;}
    });
    nav.insertBefore(connect,nav.lastChild);nav.insertBefore(receive,nav.lastChild);
  }
  function renderPair(){
    body.append(el('p','Loop 전용 전송 코드를 발급해 Loop 관리 화면에 입력하세요. 기존 동기화 코드는 공유하지 않습니다. 새 코드를 발급하면 이전 코드는 해제됩니다.'));
    const code=el('input');code.type='password';code.readOnly=true;code.setAttribute('aria-label','Loop 전송 코드');
    const issue=btn('새 전송 코드 발급',async()=>{
      if(!root.confirm('새 코드를 발급하면 이전 Loop 연결이 해제됩니다. 계속할까요?'))return;
      issue.disabled=true;
      try{code.value=await root.memoryReadingTransfer.pair();notice('코드를 복사해 Loop 관리 화면에 붙여넣으세요.');}
      catch(e){notice('발급 실패: '+e.message);}
      finally{issue.disabled=false;}
    });
    const copy=btn('코드 복사',async()=>{
      if(!code.value){notice('먼저 전송 코드를 발급하세요.');return;}
      try{await navigator.clipboard.writeText(code.value);notice('복사했습니다.');}
      catch{code.type='text';code.select();notice('선택된 코드를 직접 복사하세요.');}
    });
    const revoke=btn('Loop 연결 해제',async()=>{
      if(!root.confirm('현재 전송 코드의 권한을 해제할까요?'))return;
      try{await root.memoryReadingTransfer.revoke();code.value='';notice('연결을 해제했습니다. 이미 받은 항목은 유지됩니다.');}
      catch(e){notice('연결 해제 실패: '+e.message);}
    });
    body.append(issue,code,copy,revoke);
  }

  const sourceText=card=>{
    if(!card.source)return el('p','출처: 직접 입력');
    const details=el('details');details.append(el('summary',card.origin==='loop'?'Loop 참고 원문':'참고 원문'),el('p',card.source));return details;
  };
  function highlighted(card){
    const p=el('p'),[a,b]=card.range,mark=el('strong',card.example.slice(a,b));
    mark.className='word-quiz-highlight';p.append(card.example.slice(0,a),mark,card.example.slice(b));return p;
  }
  function paint(){
    body.replaceChildren();
    if(mode==='pair')return renderPair();
    if(mode==='add')return renderAdd();
    if(mode==='inbox')return renderInbox();
    if(mode==='exam')return question();
    const v=api.view(read()),stats=api.stats(read(),hooks.schedule);
    body.append(el('p','등록 '+v.cards.length+'개 · 대기 '+v.pending.length+'개'));
    for(const card of v.cards){
      const section=el('section');section.className='card';
      const s=stats.get(card.id),attempts=(s?.correct||0)+(s?.wrong||0);
      section.append(el('h3',card.base+' · '+card.meaning),highlighted(card),el('p',card.translation),el('p',s?.everAnswered?'Lv'+s.stage+' · 정답률 '+Math.round(s.correct/attempts*100)+'% · 복습 '+new Date(s.dueAt).toLocaleString('ko-KR'):'새 단어'),sourceText(card));body.append(section);
    }
    if(v.conflicts.length)body.append(el('p','동시 등록 충돌 '+v.conflicts.length+'개: 원본 기록은 보존되어 있으며 중복 출제하지 않습니다.'));
  }
  function renderAdd(){
    const [sourceLabel,source]=field('원문 (선택 사항)','textarea'),[wordLabel,word]=field('등록할 영어 표현'),[meaningLabel,meaning]=field('한국어 뜻 (직접 입력 시 필수)');
    source.rows=5;source.maxLength=2000;word.maxLength=120;meaning.maxLength=160;
    const choose=btn('선택한 표현 사용',()=>run(()=>{
      const a=source.selectionStart,b=source.selectionEnd,selected=source.value.slice(a,b).trim();
      if(!selected)throw Error('원문에서 표현을 먼저 선택해 주세요.');
      const parts=[...new Intl.Segmenter('en',{granularity:'sentence'}).segment(source.value)];
      const sentence=parts.find(p=>a>=p.index&&b<=p.index+p.segment.length);
      if(!sentence)throw Error('한 문장 안의 표현을 선택해 주세요.');
      word.value=selected;source.value=sentence.segment.trim();
    }));
    body.append(sourceLabel,choose,wordLabel,meaningLabel,btn('등록 대기함에 추가',()=>run(()=>{
      if(source.value.trim()&&[...new Intl.Segmenter('en',{granularity:'sentence'}).segment(source.value.trim())].length!==1)throw Error('표현이 포함된 원문 한 문장만 선택해 주세요.');
      const input={expression:word.value,source:source.value,meaning:meaning.value,origin:'memory'};
      let result=api.enqueue(read(),input,id);
      if(result.duplicate.length){
        if(!root.confirm('동일한 표현과 원문을 등록한 이력이 있습니다. 다시 추가할까요?'))return;
        result=api.enqueue(read(),{...input,allowRepeat:true},id);
      }
      save(result.settings);change('inbox');notice('등록 대기함에 추가했습니다. 분석 버튼을 누르기 전 AI는 호출되지 않습니다.');
    })));
  }
  function renderInbox(){
    const v=api.view(read()),selected=new Set();
    body.append(btn('선택 일괄 AI 분석',()=>analyze([...selected])),btn('선택 일괄 승인',()=>run(()=>{
      if(!selected.size)throw Error('승인할 항목을 선택해 주세요.');
      save(api.approve(read(),[...selected],id));paint();notice('승인했습니다.');
    })));
    for(const p of v.pending){
      const section=el('section');section.className='card';
      const cb=el('input');cb.type='checkbox';cb.setAttribute('aria-label',p.expression+' 선택');
      cb.addEventListener('change',()=>cb.checked?selected.add(p.id):selected.delete(p.id));
      section.append(cb,el('strong',p.expression),sourceText(p));
      if(p.draft){
        const d=p.draft;
        const [bl,base]=field('기본형'),[ml,meaning]=field('한국어 뜻'),[exl,example]=field('짧은 예문','textarea'),[tl,translation]=field('예문 해석'),[hl,highlight]=field('강조할 표현');
        base.value=d.base;meaning.value=d.meaning;meaning.readOnly=p.meaning!==null;
        example.value=d.example;translation.value=d.translation;highlight.value=d.example.slice(...d.range);
        const matches=v.cards.filter(c=>c.base.toLowerCase()===d.base.toLowerCase());
        if(matches.length)section.append(el('p','등록된 뜻: '+matches.map(c=>c.meaning).join(' / ')));
        section.append(bl,ml,exl,tl,hl,btn('수정 저장',()=>run(()=>{
          const proposal=makeProposal({base:base.value,meaning:meaning.value,example:example.value,translation:translation.value,highlight:highlight.value});
          save(api.addDraft(read(),p.id,proposal,id).settings);paint();notice('초안을 수정했습니다.');
        })),btn('승인',()=>run(()=>{save(api.approve(read(),[p.id],id));paint();notice('승인했습니다.');})));
      }else section.append(el('p','AI 분석 대기'));
      section.append(btn('삭제',()=>run(()=>{save(api.remove(read(),p.id,id));paint();notice('대기 항목을 삭제했습니다.');})));
      body.append(section);
    }
  }
  function makeProposal(response){
    const {base,meaning,example,translation,highlight}=response;
    if(![base,meaning,example,translation,highlight].every(v=>typeof v==='string'&&v.trim()))throw Error('AI 분석 형식 오류');
    const a=example.indexOf(highlight);
    if(a<0)throw Error('예문에서 강조할 표현을 찾지 못했습니다.');
    return {base:base.trim(),meaning:meaning.trim(),example,translation:translation.trim(),range:[a,a+highlight.length]};
  }
  async function analyze(targets){
    if(busy||!targets.length){notice('분석할 대기 항목을 선택해 주세요.');return;}
    if(targets.length>10){notice('한 번에 최대 10개를 분석할 수 있습니다.');return;}
    const pending=api.view(read()).pending.filter(p=>targets.includes(p.id)&&!p.draft);
    if(!pending.length){notice('이미 분석된 항목입니다.');return;}
    busy=true;controller=new AbortController();const timer=setTimeout(()=>controller.abort(),25000);
    for(const b of dialog.querySelectorAll('button'))b.disabled=true;
    notice('AI 분석 중…');
    const cancel=btn('분석 취소',()=>controller?.abort());body.prepend(cancel);
    try{
      const response=await hooks.analyze(pending.map(p=>({id:p.id,expression:p.expression,source:p.source,meaning:p.meaning})),controller.signal);
      if(!Array.isArray(response)||response.length!==pending.length||new Set(response.map(r=>r.id)).size!==pending.length)throw Error('AI 분석 결과 수가 일치하지 않습니다.');
      let after=read();
      for(const p of pending){
        const row=response.find(r=>r.id===p.id),latest=api.view(after).pending.find(q=>q.id===p.id);
        if(!row||!latest||latest.draft)throw Error('대기 항목이 변경되었습니다. 다시 확인해 주세요.');
        after=api.addDraft(after,p.id,makeProposal(row),id).settings;
      }
      save(after);notice('분석 완료. 뜻과 예문을 검토한 후 승인하세요.');
    }catch(e){notice('분석하지 못했습니다. 기존 항목은 보존됩니다. '+(e.name==='AbortError'?'시간 초과 또는 취소':e.message));}
    finally{clearTimeout(timer);controller=null;busy=false;for(const b of nav.querySelectorAll('button'))b.disabled=false;if(dialog.open)paint();}
  }
  function start(){
    if(busy)return;
    run(()=>{
      const s=read(),v=api.view(s),stats=api.stats(s,hooks.schedule),now=Date.now();
      queue=v.cards.filter(c=>!stats.get(c.id)?.everAnswered||stats.get(c.id).dueAt<=now).sort((a,b)=>(stats.get(a.id)?.dueAt||0)-(stats.get(b.id)?.dueAt||0)).slice(0,hooks.count());
      if(!queue.length){notice('현재 출제 가능한 카드가 없습니다.');return;}
      total=queue.length;correct=0;mode='exam';current=queue.shift();notice('');paint();
    });
  }
  function question(){
    if(!current){body.append(el('h3','시험 완료'),el('p','정답 '+correct+' / '+total),btn('목록으로',()=>change('list')));return;}
    const card=current,[label,input]=field('한국어 뜻');
    body.append(el('p',(total-queue.length)+' / '+total),el('h3',card.base),highlighted(card),label);
    const submit=btn('정답 확인',()=>run(()=>{
      const result=api.answer(read(),card.id,input.value,id);
      save(result.settings);
      hooks.credit();if(result.correct)correct++;
      input.disabled=submit.disabled=true;
      body.append(el('h3',result.correct?'정답':'오답'),el('p','정답: '+card.meaning),el('p','내 답: '+input.value),el('p',card.translation),sourceText(card),btn('다음',()=>{current=queue.shift();paint();}));
    }));
    body.append(submit);
    input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&!submit.disabled)submit.click();});
    input.focus();
  }
  dialog.addEventListener('cancel',e=>{if(busy){e.preventDefault();controller?.abort();}});
  dialog.addEventListener('close',()=>{controller?.abort();queue=[];current=null;hooks.close();});
}
root.MemoryReadingVocabUI={mount};
})(window);
