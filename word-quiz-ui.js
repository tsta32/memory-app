(function(root){
'use strict';
const settingsKey='srs_settings_v1';
const englishApi=root.MemoryWordQuiz;
const get=id=>document.getElementById(id);
const full=part=>part.before+part.target+part.after;
// Display only: preserve exact text, blank spans, grading and clipboard data.
function colorJapanese(container){
  for(const node of [...container.childNodes]){
    if(node.nodeType!==3){if(node.nodeType===1)colorJapanese(node);continue;}
    const text=node.textContent,parts=text.split(/((?:\p{Script=Han}\p{M}*)+|(?:\p{Script=Hiragana}\p{M}*)+)/gu);
    if(parts.length===1)continue;
    const fragment=container.ownerDocument.createDocumentFragment();
    for(const part of parts){
      if(!part)continue;
      if(/^[\p{Script=Han}\p{Script=Hiragana}]/u.test(part)){
        const span=container.ownerDocument.createElement('span');
        span.className=/^\p{Script=Han}/u.test(part)?'ja-kanji':'ja-hiragana';
        span.textContent=part;fragment.append(span);
      }else fragment.append(part);
    }
    node.replaceWith(fragment);
  }
}
function displayJapanese(container,text){container.textContent=text;colorJapanese(container);}
function mount(hooks){
  let japanese=false,api=englishApi;
  // Project only presentation reads. Writes still go through the original journal.
  const jp={...englishApi.japanese,records:englishApi.japanese.meaningView};
  let meaningParents=[];
  const dialog=get('wordQuizDialog'), start=get('startWordBtn'), manage=get('manageWordBtn');
  const exam=get('wordQuizExam'), editor=get('wordQuizEditor'), status=get('wordQuizStatus');
  const input=get('wordQuizInput'), check=get('wordQuizCheck'), manual=get('wordQuizManual');
  const wrong=get('wordQuizWrong'), next=get('wordQuizNext'), skip=get('wordQuizSkip');
  const review=get('wordQuizReview'), promptBox=get('wordQuizPrompt');
  const source=get('wordQuizSource'), list=get('wordQuizRanges');
  const en=get('wordQuizSourceEn'), ko=get('wordQuizSourceKo');
  const output={english:get('wordQuizEnglish'),korean:get('wordQuizKorean')};
  let epoch=0, dirty=false, checking=false, edit=null, current=null, queue=[], missed=[];
  let freeReview=false;
  let retest=false, completed=0, passed=0, total=0, streak=0, manualCount=0;
  let advanceTimer, advancePending=false, nextSelection=null;
  const checked=new Set();
  const nextGroup=get('wordQuizNextGroup'), quizGroup=get('wordQuizGroup');
  let sort='added';
  const wrongCounts=new Map(),displayFields={ko:true,en:true,sourceEn:true,sourceKo:true};
  const questionOverlay=get('wordQuestionOverlay');
  let listEpoch=0;
  const results=[];
  const done=get('wordQuizDone');
  const voiceHost=get('wordQuizVoice');
  const voiceControls=get('voiceControls')?.cloneNode(true);
  if(voiceControls){
    voiceControls.id='word-'+voiceControls.id;
    for(const element of voiceControls.querySelectorAll('[id]'))element.id='word-'+element.id;
    voiceHost.append(voiceControls);
  }
  const voice=voiceControls&&root.MemoryVoiceAnswer?.mount({
    canAnswer:reference=>dialog.open&&!exam.hidden&&current&&!current.saved&&!checking&&
      !check.hidden&&(reference===undefined||reference===current.prompt.en.target),
    reference:()=>current.prompt.en.target,
    compare:(answer,reference)=>({pass:japanese?jp.grade(answer,current.prompt,true):hooks.grade(answer,reference)}),
    commit:(answer,verdict)=>{if(current){delete current.typedAnswer;current.cause=englishApi.mistakeCause(current.prompt.en.target,answer,japanese);}return finish(verdict==='match'?'correct':verdict==='correct'?'manual':'wrong',verdict==='match');}
  },{idPrefix:'word-',plainComparison:true,
    matchReading:answer=>jp.matchSpeechReading(answer,current.prompt),language:()=>japanese?'ja-JP':'en-US',allowManualCorrect:()=>!current?.retest,
    presentText:(container,text)=>{if(japanese)displayJapanese(container,text);else container.textContent=text;}});
  function read(){return JSON.parse(localStorage.getItem(settingsKey)||'{}');}
  function write(changes){
    persist(api.append(read(),changes));
  }
  function persist(updated){
    const text=JSON.stringify(updated);
    const old=localStorage.getItem(settingsKey)||'{}';
    if(text===old)return;
    const room=root.MemoryStorageCapacity.local(localStorage).remaining;
    if(Math.max(0,text.length-old.length)*2+32768>room){
      throw Error('기기의 저장 공간이 부족합니다. 기존 기록은 보존됩니다.');
    }
    localStorage.setItem(settingsKey,text);dirty=true;
  }
  function announce(text){status.textContent=text;}
  function message(error){return error?.message?.startsWith('기')||error?.message?.startsWith('단어시험')||
    error?.message?.startsWith('현재')?error.message:'출제 범위 또는 저장 데이터를 확인해 주세요.';}
  function button(label,run){
    const el=document.createElement('button');
    el.type='button';el.textContent=label;el.addEventListener('click',run);return el;
  }
  function open(mode,continuing=false){
    if(continuing?(!dialog.open||done.hidden):(dialog.open||hooks.blocked()))return false;
    epoch++;checking=false;
    if(!continuing)dirty=false;
    dialog.dataset.mode=mode;
    done.hidden=true;
    get('wordQuizClose').parentElement.hidden=false;
    get('wordQuizClose').textContent=mode==='exam'?'← 취소하고 홈으로':'닫기';
    exam.hidden=mode!=='exam';editor.hidden=mode!=='editor';
    get('wordQuizTitle').textContent=japanese?(mode==='exam'?'표현시험':'일본어 표현 관리'):(mode==='exam'?'단어시험':'단어시험 출제 범위 관리');
    announce('');if(!continuing)dialog.showModal();return true;
  }
  function currentSources(){
    const cards=japanese?api.records(read()).definitions.map(jp.source):hooks.getCards();
    return new Map(cards.map(card=>[card.id,card]));
  }
  function refreshJapaneseEditor(){
    const data=jp.records(read()), entry=data.definitions.find(item=>item.id===source.value&&!data.retired.has(item.id));
    en.value=entry?.ja||'';ko.value=entry?.ko||'';
    const versions=data.heads.get(entry?.id)||[];
    meaningParents=versions.map(v=>v.id);
    const tip=get('japaneseMeaningHelp');
    tip.hidden=!entry;
    tip.textContent=versions.length>1?'의역 충돌 · 아래에서 고르거나 직접 수정한 뒤 강조할 구간을 선택해 저장하세요.':
      '의역만 바꿀 때는 한국어 강조 구간을 선택하고 의역만 저장을 누르세요. 직역과 학습 기록은 그대로 유지됩니다.';
    for(const v of versions.length>1?versions:[]){
      tip.append(button(v.natural,()=>{ko.value=v.natural;ko.focus();ko.setSelectionRange(...v.range);}));
    }
    if(entry)tip.append(button('의역만 저장',()=>{if(!checking)saveJapanese(true);}));
    get('japaneseAnswers').value=entry?.answers.join('\n')||'';
    const classification=jp.classification(entry?.explanation);
    get('japaneseEditorRegister').value=classification.register;
    get('japaneseEditorSituation').value=classification.situation;
    get('japaneseEditorSituation').disabled=classification.register==='unclassified';
    get('japaneseEditorExplanation').value=classification.text;
    get('japaneseEditorPriority').value=entry?jp.preferences(data.management).get(entry.id)?.priority||entry.priority:'important';
    get('japaneseDelete').hidden=!entry;
    get('wordQuizSave').textContent=entry?'수정 저장':'표현 추가';
    edit=entry?.id||null;list.replaceChildren();
    en.setSelectionRange(...(entry?.jaRange||[0,0]));
    ko.setSelectionRange(...(entry?.koRange||[0,0]));
  }
  function saveJapanese(meaningOnly=false){
    try{
      const state=read(),data=jp.records(state), old=data.definitions.find(item=>item.id===edit&&!data.retired.has(item.id));
      if(edit&&!old)throw Error('현재 원문 또는 범위가 변경되었습니다.');
      if(old&&ko.selectionStart===ko.selectionEnd){
        const left=old.ko.slice(0,old.koRange[0]),right=old.ko.slice(old.koRange[1]);
        if(ko.value.startsWith(left)&&ko.value.endsWith(right)&&ko.value.length>left.length+right.length)
          ko.setSelectionRange(left.length,ko.value.length-right.length);
        else throw Error('현재 의역에서 빈칸에 해당하는 한국어 부분을 선택해 주세요.');
      }
      const next=jp.define({ja:en.value,ko:ko.value,jaRange:meaningOnly&&old?old.jaRange:[en.selectionStart,en.selectionEnd],
        koRange:[ko.selectionStart,ko.selectionEnd],answers:get('japaneseAnswers').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean),
        explanation:jp.classifiedExplanation(get('japaneseEditorExplanation').value,get('japaneseEditorRegister').value,get('japaneseEditorSituation').value),priority:get('japaneseEditorPriority').value});
      if(old&&JSON.stringify((data.heads.get(edit)||[]).map(v=>v.id))!==JSON.stringify(meaningParents))
        throw Error('현재 의역이 변경되었습니다. 편집기를 다시 열어 주세요.');
      if(old&&['ja','jaRange','answers','explanation'].every(k=>JSON.stringify(old[k])===JSON.stringify(next[k]))){
        const original=data.originals.get(edit);
        const changed=old.ko!==next.ko||String(old.koRange)!==String(next.koRange)||meaningParents.length>1;
        let candidate=state;
        if(changed){
          const event={id:crypto.randomUUID(),target:edit,ja:original.ja,ko:original.ko,
            natural:next.ko,range:next.koRange,parents:meaningParents};
          candidate=jp.applyMeanings(state,{kind:jp.meaningKind,version:1,entries:[event]}).settings;
        }
        const prefs=jp.preferences(data.management).get(edit);
        if(meaningOnly&&(prefs?.priority||old.priority)!==next.priority)throw Error('현재 등급도 바뀌었습니다. 수정 저장을 이용해 주세요.');
        if((prefs?.priority||old.priority)!==next.priority)
          candidate=jp.append(candidate,[['manage',crypto.randomUUID(),{target:edit,at:Date.now(),field:'priority',value:next.priority}]]);
        if(candidate!==state)persist(candidate);
        loadEditor(edit);announce(changed?'의역 저장 완료 · 직역과 학습 기록을 유지했습니다.':'저장했습니다.');return;
      }
      if(meaningOnly)throw Error('현재 의역 외에 바뀐 항목이 있습니다. 원문과 허용 정답을 확인해 주세요.');
      if(data.definitions.some(item=>item.id!==edit&&!data.retired.has(item.id)&&jp.signature(item)===jp.signature(next))){
        announce('이미 등록된 표현입니다.');return;
      }
      write([['definition',next.id,next],...(old?[['retire',old.id,true]]:[])]);
      loadEditor(next.id);announce(old?'새 표현으로 저장했습니다. 이전 학습 기록은 보존됩니다.':'표현을 추가했습니다.');
    }catch(error){announce(error.message?.startsWith('현재')||error.message?.startsWith('기기')?error.message:'일본어와 한국어 출제 범위를 각각 선택하고 입력 내용을 확인해 주세요.');}
  }
  function selection(){
    return {en:[en.selectionStart,en.selectionEnd],ko:[ko.selectionStart,ko.selectionEnd]};
  }
  function refreshEditor(){
    if(japanese){refreshJapaneseEditor();return;}
    const card=currentSources().get(source.value);
    en.value=card?.en||'';ko.value=card?.ko||'';
    edit=null;get('wordQuizSave').textContent='선택한 범위 추가';
    en.setSelectionRange(0,0);ko.setSelectionRange(0,0);
    list.replaceChildren();
    const {definitions,retired}=api.records(read());
    for(const entry of definitions.filter(item=>item.cardId===card?.id&&!retired.has(item.id))){
      const row=document.createElement('li');
      const label=document.createElement('span');
      label.textContent='범위 '+(list.children.length+1)+' ';
      const editButton=button('선택 범위 수정',async()=>{
        const token=epoch;
        const active=await api.resolve(card,entry);
        if(!dialog.open||epoch!==token||source.value!==card.id)return;
        edit=entry.id;
        if(active){en.setSelectionRange(...entry.en);ko.setSelectionRange(...entry.ko);}
        else announce('원문이 바뀌었습니다. 새 범위를 선택하세요.');
        get('wordQuizSave').textContent='새 범위로 교체';
      });
      row.append(label,editButton,button('삭제',()=>{
        try{write([['retire',entry.id,true]]);refreshEditor();announce('출제에서 제외했습니다. 학습 기록은 보존됩니다.');}
        catch(error){announce(message(error));}
      }));
      list.append(row);
      const token=epoch;
      api.resolve(card,entry).then(active=>{
        if(epoch===token&&row.isConnected&&active)label.textContent=active.en.target+' · '+active.ko.target+' ';
        else if(row.isConnected)label.textContent='원문 변경으로 비활성 ';
      });
    }
  }
  async function editorCommit(){
    if(checking)return;
    if(japanese){saveJapanese();return;}
    const token=epoch;
    const card=currentSources().get(source.value), previous=edit;
    checking=true;
    try{
      const defined=await api.define(card,selection());
      if(!dialog.open||epoch!==token||source.value!==card.id||previous!==edit)return;
      const {definitions,retired}=api.records(read());
      const latest=currentSources().get(card.id);
      if(latest?.en!==card.en||latest?.ko!==card.ko)throw Error('Stale range');
      const signature=api.rangeSignature(card,defined);
      if(definitions.some(item=>!retired.has(item.id)&&item.cardId===defined.cardId&&
          api.rangeSignature(card,item)===signature)){
        announce('이미 등록된 범위입니다.');return;
      }
      const changes=[['definition',defined.id,defined]];
      if(previous)changes.push(['retire',previous,true]);
      write(changes);
      refreshEditor();announce(previous?'새 범위로 교체했습니다. 이전 학습 기록은 보존됩니다.':'범위를 추가했습니다.');
    }catch(error){announce(message(error));}
    finally{if(epoch===token)checking=false;}
  }
  async function importRanges(files){
    if(!files.length||checking)return;
    const token=epoch;
    checking=true;
    try{
      if(files.length>8||(!japanese&&files.length!==1))throw Error('현재 선택한 파일 수를 확인해 주세요.');
      const docs=[];
      for(const file of files){
        if(file.size>256*1024)throw Error('Invalid file size');
        docs.push(JSON.parse(await file.text()));
      }
      if(!dialog.open||epoch!==token)return;
      if(japanese&&docs.every(doc=>doc?.kind===jp.literalKind)){
        // Preflight every selected file against a single candidate. Persist only
        // after all batches pass, using the normal settings journal and sync.
        let candidate=read(),added=0,skipped=0;
        for(const doc of docs){
          const result=jp.applyLiterals(candidate,doc);
          if(result.blocked)throw Error('현재 등록된 표현 또는 직역과 충돌합니다. 아무 직역도 저장하지 않았습니다.');
          candidate=result.settings;added+=result.added;skipped+=result.skipped;
        }
        if(added)persist(candidate);
        announce('직역 '+added+'개를 가져왔습니다. 중복 '+skipped+'개를 제외했습니다.');
        return;
      }
      if(docs.length!==1)throw Error('현재 여러 파일은 일본어 직역만 함께 가져올 수 있습니다.');
      const doc=docs[0],file=files[0];
      if(japanese){
        if(!dialog.open||epoch!==token)return;
        if(doc?.kind===jp.studyPackKind){
          const r=jp.applyStudyPack(read(),doc);
          if(r.added||r.literals||r.graded){persist(r.settings);loadEditor();}
          announce('표현 '+r.added+'개 · 직역 '+r.literals+'개 · 등급 변경 '+r.graded+'개 · 기존 지정 등급 유지 '+r.kept+'개');return;
        }
        if(doc?.kind===jp.meaningKind){
          const result=jp.applyMeanings(read(),doc);
          if(result.added){persist(result.settings);loadEditor(source.value);}
          announce('의역 '+result.added+'개를 가져왔습니다. 중복 '+result.skipped+'개를 제외했습니다.');return;
        }
        const result=jp.apply(read(),doc);
        if(result.blocked)throw Error('현재 등록된 표현과 충돌합니다.');
        const known=new Set(jp.records(read()).definitions.map(d=>d.id));
        if(result.added)write(jp.proposal(doc).entries.filter(entry=>!known.has(entry.id)).map(entry=>['definition',entry.id,entry]));
        loadEditor();announce('표현 '+result.added+'개를 가져왔습니다.');return;
      }
      if(doc?.kind===api.gradeProposalKind){
        const baseline=read(), cards=currentSources();
        const changes=await api.reviewGrades(baseline,cards,doc);
        if(!dialog.open||epoch!==token)return;
        const latest=currentSources(), ids=new Set(doc.entries.map(entry=>entry.id));
        if(JSON.stringify(read())!==JSON.stringify(baseline)||
            api.records(baseline).definitions.some(({id,cardId})=>ids.has(id)&&
              (cards.get(cardId)?.en!==latest.get(cardId)?.en||cards.get(cardId)?.ko!==latest.get(cardId)?.ko)))throw Error('현재 원문 또는 저장 데이터가 변경되었습니다.');
        if(changes.length)write(changes);
        announce(changes.length?'검증된 단어 등급을 저장했습니다.':'이미 적용된 단어 등급입니다.');
        return;
      }
      if(file.size>64*1024)throw Error('Invalid file size');
      if(doc?.kind!=='memory-app-word-quiz-range-candidates'||doc.version!==1||!Array.isArray(doc.entries)||
          !doc.entries.length||doc.entries.length>300)throw Error('Invalid word proposal');
      const cards=currentSources(), changes=[];
      for(const raw of doc.entries){
        const card=cards.get(raw?.cardId);
        if(!await api.resolve(card,raw))throw Error('Stale range');
        // Construct the permitted metadata explicitly; no source strings from the file are saved.
        const {id,cardId,sourceSha256,en,ko}=raw;
        const entry={id,cardId,sourceSha256,en,ko};
        changes.push(['definition',entry.id,entry]);
      }
      if(!dialog.open||epoch!==token)return;
      const latest=currentSources();
      for(const [, , entry] of changes){
        const before=cards.get(entry.cardId), after=latest.get(entry.cardId);
        if(after?.en!==before.en||after?.ko!==before.ko)throw Error('Stale range');
      }
      const settings=read();
      api.append(settings,changes); // Reject conflicting UUIDs before filtering duplicates.
      const signature=entry=>api.rangeSignature(cards.get(entry.cardId),entry);
      const seen=new Set(api.records(settings).definitions.map(signature));
      const additions=changes.filter(([, , entry])=>{
        const key=signature(entry);
        if(seen.has(key))return false;
        seen.add(key);
        return true;
      });
      if(additions.length)write(additions);
      refreshEditor();
      announce('검증된 범위 '+additions.length+'개를 가져왔습니다. 중복 '+(changes.length-additions.length)+'개를 제외했습니다.');
    }catch(error){if(epoch===token)announce(message(error));}
    finally{if(epoch===token)checking=false;}
  }
  function updateStats(){
    get('wordQuizProgress').textContent=passed+'/'+total;
    get('wordQuizRemaining').textContent=retest?queue.length+(current&&!current.saved?1:0):total-completed;
    get('wordQuizStreak').textContent=streak;
    get('wordQuizManualCount').textContent=manualCount;
  }
  function manageWord(prompt,field,value,at=Date.now()){
    const card=currentSources().get(prompt.cardId);
    if(card?.en!==full(prompt.en)||card?.ko!==full(prompt.ko)||api.records(read()).retired.has(prompt.id)){
      throw Error('현재 원문 또는 범위가 변경되었습니다.');
    }
    const target=prompt.id;
    if(field==='grade'){
      const prefs=api.preferences(api.records(read()).management).get(target);
      write(api.gradeChanges(target,value,prefs,api.technicalRange(prompt),at));
    }else write([['manage',crypto.randomUUID(),{target,at,field,value}]]);
    if(!dialog.open){dirty=false;hooks.close();}
  }
  function favoriteButton(prompt,preferences,report,onChange){
    function paint(button,value){
      button.textContent=value?'★':'☆';
      button.classList.toggle('on',!!value);
      button.setAttribute('aria-pressed',String(!!value));
    }
    const el=button('',()=>{
      try{
        const value=!api.preferences(api.records(read()).management).get(prompt.id)?.favorite;
        manageWord(prompt,'favorite',value);
        for(const item of document.querySelectorAll('[data-word-favorite]')){
          if(item.dataset.wordFavorite===prompt.id)paint(item,value);
        }
        onChange?.();
      }catch(error){report(message(error));}
    });
    el.className='icon-btn bm';
    el.dataset.wordFavorite=prompt.id;
    el.setAttribute('aria-label','즐겨찾기');
    paint(el,preferences?.favorite);
    return el;
  }
  function expressions(body,prompt,fields){
    for(const [part,lang] of [[prompt.ko,'ko'],[prompt.en,'en']]){
      if(fields&&!fields[lang])continue;
      const text=document.createElement('div');
      text.lang=japanese&&lang==='en'?'ja':lang;text.className='fc-'+lang;text.textContent=part.target;if(japanese&&lang==='en')colorJapanese(text);body.append(text);
    }
    const caption=document.createElement('small');
    caption.className='muted word-source';
    caption.setAttribute('aria-label','원문 문장');
    for(const [part,lang,field] of [[prompt.en,'en','sourceEn'],[prompt.ko,'ko','sourceKo']]){
      if(fields&&!fields[field])continue;
      const text=document.createElement('span');
      text.lang=japanese&&lang==='en'?'ja':lang;
      text.textContent=fields&&!fields[lang]
        ?part.before.replaceAll(part.target,'…')+'…'+part.after.replaceAll(part.target,'…')
        :full(part);
      if(japanese&&lang==='en')colorJapanese(text);
      caption.append(text);
    }
    if(caption.childElementCount)body.append(caption);
    if(japanese&&prompt.explanation&&(!fields||fields.en)){const help=document.createElement('small');help.className='muted';help.textContent=[jp.classificationLabel(prompt.explanation),jp.classification(prompt.explanation).text].filter(Boolean).join(' · ');colorJapanese(help);body.append(help);}
  }
  const reviewLabels={meaning:'한국어 뜻 수정',answers:'일본어 허용 정답 수정',explanation:'해설 보완',other:'기타'};
  const stateLabels={pending:'미처리',reviewed:'검토 완료',applied:'반영 완료'};
  const reviewDialog=get('japaneseReviewDialog');
  const reviewContent=get('japaneseReviewContent');
  function reviewText(tag,text,parent=reviewContent){
    const element=document.createElement(tag);displayJapanese(element,text);parent.append(element);return element;
  }
  function reviewOpen(title){
    get('japaneseReviewTitle').textContent=title;
    reviewContent.replaceChildren();
    if(!reviewDialog.open)reviewDialog.showModal();
  }
  function reviewEntry(prompt){
    return jp.records(read()).definitions.find(d=>d.id===prompt.id);
  }
  function preview(entry,parent=reviewContent){
    reviewText('strong',entry.ja,parent).lang='ja';
    reviewText('p',entry.ko,parent);
  }
  function saveReview(type,value){
    persist(jp.appendReview(read(),type,value));
    // Like the existing list actions, flush immediately outside an exam.
    if(!dialog.open){dirty=false;hooks.close();}
    refreshReviewLabels();
  }
  function refreshReviewLabels(){
    const records=jp.reviews(read());
    for(const el of document.querySelectorAll('[data-japanese-review]')){
      const requests=records.requests.filter(r=>r.target===el.dataset.japaneseReview);
      const active=requests.find(r=>r.status!=='applied');
      el.textContent=active?'AI 수정 요청 · '+stateLabels[active.status]:requests.length?'AI 수정 요청 · 반영 완료':'AI 수정 요청';
    }
    const count=records.requests.filter(r=>r.status==='pending').length;
    get('japaneseReviewList').textContent='수정 요청 목록'+(count?' ('+count+')':'');
  }
  function requestReview(prompt){
    const entry=reviewEntry(prompt);if(!entry)return;
    reviewOpen('AI 수정 요청');preview(entry);
    const previous=jp.reviews(read()).requests.find(r=>r.target===entry.id&&r.status!=='applied');
    if(previous){reviewText('p','기존 요청: '+reviewLabels[previous.type]+' · '+stateLabels[previous.status]);if(previous.memo)reviewText('p',previous.memo);}
    const types=document.createElement('select');types.setAttribute('aria-label','수정 유형');
    for(const type of jp.reviewTypes)types.append(new Option(reviewLabels[type],type));
    reviewContent.append(types);
    reviewText('label','수정 요청 메모 (선택)').htmlFor='japaneseReviewMemo';
    const memo=document.createElement('textarea');memo.id='japaneseReviewMemo';memo.maxLength=1000;memo.rows=4;memo.placeholder='어떤 부분을 수정하면 좋을지 적어 주세요.';
    reviewContent.append(memo);
    const error=reviewText('p','');error.setAttribute('role','status');
    reviewContent.append(button(dialog.open?'저장하고 시험 계속하기':'저장',()=>{
      try{saveReview('request',{target:entry.id,type:types.value,memo:memo.value.trim(),at:Date.now()});reviewDialog.close();}
      catch(e){error.textContent=message(e);}
    }));
  }
  function showReviewList(){
    reviewOpen('AI 수정 요청 목록');
    const {definitions,retired}=jp.records(read()),{requests}=jp.reviews(read());
    if(!requests.length)reviewText('p','저장된 수정 요청이 없습니다.');
    for(const request of requests){
      const entry=definitions.find(d=>d.id===request.target),row=document.createElement('section');
      row.className='japanese-review-row';reviewContent.append(row);preview(entry,row);
      reviewText('strong',reviewLabels[request.type]+' · '+stateLabels[request.status],row);
      if(request.memo)reviewText('p',request.memo,row);
      if(retired.has(entry.id))reviewText('p','이전 문제 · 학습 이력 보존',row);
      const error=reviewText('p','',row);
      const change=status=>{
        try{saveReview('status',{request:request.id,status,at:Date.now()});showReviewList();}
        catch(e){error.textContent=message(e);}
      };
      if(request.status==='pending')row.append(button('검토 완료',()=>change('reviewed')));
      if(request.status==='reviewed'&&retired.has(entry.id))row.append(button('반영 완료',()=>{
        if(confirm('수정안이 실제로 반영되었는지 확인했나요?'))change('applied');
      }));
      if(!retired.has(entry.id)&&!dialog.open)row.append(button('표현 수정',()=>{reviewDialog.close();if(open('editor'))loadEditor(entry.id);}));
    }
  }
  function showJapaneseHistory(prompt){
    const entry=reviewEntry(prompt);if(!entry)return;
    reviewOpen('질문 이력');preview(entry);
    const questions=jp.reviews(read()).questions.filter(q=>q.target===entry.id);
    if(!questions.length)reviewText('p','저장된 질문이 없습니다.');
    for(const q of questions){
      const row=document.createElement('section');row.className='japanese-review-row';reviewContent.append(row);
      reviewText('small',new Date(q.at).toLocaleString('ko-KR'),row);
      reviewText('strong','Q. '+q.question,row);reviewText('p',q.answer,row);
    }
  }
  function askJapanese(prompt){
    const entry=reviewEntry(prompt);if(!entry)return;
    reviewOpen('일본어 질문');preview(entry);
    const input=document.createElement('textarea');input.maxLength=1000;input.rows=3;input.placeholder='일본어 표현에 대해 질문하세요';input.setAttribute('aria-label','질문');reviewContent.append(input);
    const result=reviewText('p','');result.setAttribute('role','status');
    const controller=new AbortController();
    reviewDialog.addEventListener('close',()=>controller.abort(),{once:true});
    const send=button('AI 질문하기',async()=>{
      const question=input.value.trim();if(!question||send.disabled)return;
      send.disabled=true;result.textContent='답변을 기다리는 중…';
      try{
        const answer=await hooks.askJapanese(entry,question,controller.signal);
        if(controller.signal.aborted)return;
        displayJapanese(result,answer);
        const save=button('질문·답변 저장',()=>{
          try{saveReview('question',{target:entry.id,question,answer,at:Date.now()});save.disabled=true;save.textContent='저장됨';}
          catch(e){displayJapanese(result,answer+'\n'+message(e));}
        });
        input.disabled=true;reviewContent.append(save);
      }catch(e){if(!controller.signal.aborted){result.textContent='AI 질문 실패: '+e.message;send.disabled=false;}}
    });
    reviewContent.append(send);
  }
  function japaneseActions(prompt,editAllowed=false,reviewRecords=jp.reviews(read())){
    const request=button('AI 수정 요청',()=>requestReview(prompt));request.dataset.japaneseReview=prompt.id;
    const requests=reviewRecords.requests.filter(r=>r.target===prompt.id);
    const active=requests.find(r=>r.status!=='applied');
    if(active||requests.length)request.textContent='AI 수정 요청 · '+stateLabels[active?.status||'applied'];
    const actions=[request,button('질문',()=>askJapanese(prompt)),button('이력',()=>showJapaneseHistory(prompt))];
    if(editAllowed)actions.push(button('수정',()=>{if(open('editor'))loadEditor(prompt.id);}));
    return actions;
  }
  get('japaneseReviewList').addEventListener('click',showReviewList);
  get('japaneseReviewClose').addEventListener('click',()=>reviewDialog.close());
  function appendQuestions(body,prompt,card,reviewRecords){
    const actions=document.createElement('div');
    actions.className='word-question-actions';
    actions.append(...(japanese?japaneseActions(prompt,!dialog.open,reviewRecords):hooks.questionButtons(prompt,card)));
    body.append(actions);
  }
  function wrongBadge(count=0){
    const badge=document.createElement('span');
    badge.className='due-tag ng-badge';
    badge.textContent='누적 오답 '+count+'회';
    return badge;
  }
  function resultRow({prompt,verdict},preferences,selectable=false,interactive=true){
    const row=document.createElement('div'),body=document.createElement('div');
    row.className='quiz-done-row';
    expressions(body,prompt);
    const label=document.createElement('small');
    label.className='muted';
    label.textContent=verdict==='wrong'?'오답':verdict==='manual'?'수동 정답':verdict==='pending'?'채점 확인 중':'정답';
    if(selectable){
      const checkbox=document.createElement('input');
      checkbox.type='checkbox';
      checkbox.setAttribute('aria-label',prompt.en.target+' 선택');
      row.append(checkbox);
    }
    body.append(label,wrongBadge(wrongCounts.get(prompt.id)));
    if(interactive){
      body.append(favoriteButton(prompt,preferences.get(prompt.id),announce));
      appendQuestions(body,prompt);
    }
    row.append(body);
    return row;
  }
  const wordStatus=get('allWordsStatus'),wordList=get('allWordsList');
  const favoriteFilter=get('filterWordFavorites'),notesFilter=get('filterWordNotes'),wordSearch=get('allWordsSearch');
  const reverse=get('sortWordsReverse'), groupFilter=get('wordGroupFilter'), gradeFilter=get('wordGradeFilter');
  const selectedQuiz=get('selectedWordQuiz');
  function updateSelection(){
    selectedQuiz.disabled=!checked.size;
    selectedQuiz.textContent=checked.size?'선택 카드 시험 ('+checked.size+')':'선택 카드 시험';
    get('deselectAllWords').disabled=!checked.size;
    get('selectAllWords').disabled=!visibleWords.length;
  }
  let visibleWords=[];
  const report=text=>{wordStatus.textContent=text;};
  function openWordRange(prompt){
    try{
      const card=currentSources().get(prompt.cardId);
      const {definitions,retired}=api.records(read());
      const entry=definitions.find(item=>item.id===prompt.id&&!retired.has(item.id));
      const matches=(range,part)=>range[0]===part.before.length&&range[1]===part.before.length+part.target.length;
      if(!entry||entry.cardId!==prompt.cardId||card?.en!==full(prompt.en)||card?.ko!==full(prompt.ko)||
          !matches(entry.en,prompt.en)||!matches(entry.ko,prompt.ko)){
        report('현재 원문 또는 범위가 변경되었습니다.');return;
      }
      if(!open('editor'))return;
      loadEditor(prompt.cardId);
      if(source.value!==entry.cardId||en.value!==card.en||ko.value!==card.ko){
        announce('현재 원문 또는 범위가 변경되었습니다.');return;
      }
      edit=entry.id;
      en.setSelectionRange(...entry.en);ko.setSelectionRange(...entry.ko);
      get('wordQuizSave').textContent='새 범위로 교체';
    }catch(error){report(message(error));}
  }
  function wordRow(prompt,state,preferences,card,grade,reviewRecords){
    const row=document.createElement('div'),body=document.createElement('div'),buttons=document.createElement('div');
    row.className='fc-row';body.className='fc-body';buttons.className='fc-btns';
    const content=document.createElement('div');
    content.className='word-expressions';
    expressions(content,prompt,displayFields);
    body.append(content);
    const checkbox=document.createElement('input');
    checkbox.type='checkbox';
    checkbox.checked=checked.has(prompt.id);
    checkbox.setAttribute('aria-label',displayFields.en?prompt.en.target+' 선택':'단어 카드 선택');
    checkbox.addEventListener('change',()=>{
      if(checkbox.checked)checked.add(prompt.id);else checked.delete(prompt.id);
      updateSelection();
    });
    const checkColumn=document.createElement('div');
    checkColumn.className='fc-cb';checkColumn.append(checkbox);
    const priority=document.createElement('select');
    priority.className='word-priority';
    priority.setAttribute('aria-label','중요도');
    priority.innerHTML=hooks.priorityOptions(grade==='work'?null:grade);
    if(!japanese)priority.append(new Option('업무','work'));
    priority.value=grade;
    priority.disabled=api.technicalRange(prompt)&&preferences?.work!==false;
    priority.addEventListener('change',()=>{
      try{manageWord(prompt,'grade',priority.value);renderWords();}
      catch(error){priority.value=grade;report(message(error));}
    });
    const {text,cls}=hooks.reviewStatus(state);
    const scheduleTag=document.createElement('span');
    scheduleTag.className='due-tag '+cls;
    scheduleTag.textContent=state.everAnswered?(state.stage===0?'Lv0 · ':'')+text:'Lv0 · 복습 예정 없음';
    if(state.everAnswered)scheduleTag.title=new Date(state.dueAt).toLocaleString('ko-KR');
    const meta=document.createElement('div');meta.className='fc-meta';
    meta.append(priority,scheduleTag,wrongBadge(state.wrongCount));body.append(meta);
    appendQuestions(body,prompt,card,reviewRecords);
    if(!japanese){
      const shortcut=button('출제 범위 편집',()=>openWordRange(prompt));
      body.querySelector('.word-question-actions').append(shortcut);
    }
    const schedule=button(state.stage?'Lv'+state.stage:'⏱',()=>{
      hooks.openSchedule({...state,en:prompt.en.target,ko:prompt.ko.target},(value,at)=>{
        try{manageWord(prompt,'schedule',value,at);renderWords();}
        catch(error){report(message(error));}
      });
    });
    schedule.className='icon-btn';schedule.setAttribute('aria-label','복습 스케줄 설정');
    buttons.append(favoriteButton(prompt,preferences,report,()=>{
      report('');
      if(favoriteFilter.getAttribute('aria-pressed')==='true')renderWords();
    }),schedule);
    row.append(checkColumn,body,buttons);
    return row;
  }
  async function renderWords(){
    const token=++listEpoch;
    report('');
    try{
      const settings=read();
      const {definitions,retired,attempts,management}=api.records(settings);
      const reviewRecords=japanese?jp.reviews(settings):undefined;
      const cards=currentSources(),preferences=api.preferences(management);
      const states=api.project(attempts,hooks.schedule,management);
      const prompts=await Promise.all(definitions.filter(entry=>!retired.has(entry.id))
        .map(entry=>api.resolve(cards.get(entry.cardId),entry)));
      if(token!==listEpoch)return;
      const active=prompts.filter(Boolean);
      get('allWordsCount').textContent=active.length;
      const grades=new Map(active.map(prompt=>[prompt.id,api.gradeFor(prompt,preferences.get(prompt.id))]));
      for(const id of checked){if(!grades.has(id))checked.delete(id);}
      const search=wordSearch.value.trim().toLowerCase();
      const onlyFavorites=favoriteFilter.getAttribute('aria-pressed')==='true';
      const onlyNotes=!japanese&&notesFilter.getAttribute('aria-pressed')==='true';
      visibleWords=active.filter(prompt=>{
        const grade=grades.get(prompt.id),group=grade==='work'?'work':'general';
        return (japanese?jp.matches(prompt.explanation,get('japaneseWordRegister').value,get('japaneseWordSituation').value):groupFilter.value==='all'||groupFilter.value===group)&&
        (gradeFilter.value==='all'||gradeFilter.value===grade)&&(!onlyFavorites||preferences.get(prompt.id)?.favorite)&&
        (!onlyNotes||hooks.hasNotes(cards.get(prompt.cardId)))&&
        [prompt.en.target,prompt.ko.target,...(japanese?[full(prompt.ko),full(prompt.en)]:[])].some(text=>text.toLowerCase().includes(search));
      });
      if(sort==='added')visibleWords.reverse();
      if(sort==='wrong')visibleWords.sort((a,b)=>(states.get(b.id)?.wrongCount||0)-(states.get(a.id)?.wrongCount||0));
      if(sort==='alpha')visibleWords.sort((a,b)=>a.en.target.localeCompare(b.en.target));
      if(sort==='recent')visibleWords.sort((a,b)=>(states.get(b.id)?.lastTestedAt||0)-(states.get(a.id)?.lastTestedAt||0));
      if(sort==='random')hooks.shuffle(visibleWords);
      if(reverse.getAttribute('aria-pressed')==='true')visibleWords.reverse();
      wordList.replaceChildren(...visibleWords.map(prompt=>
        wordRow(prompt,states.get(prompt.id)||{stage:0},preferences.get(prompt.id),cards.get(prompt.cardId),grades.get(prompt.id),reviewRecords)));
      updateSelection();
      if(japanese)refreshReviewLabels();
      if(!visibleWords.length)report(active.length?'검색 결과가 없어요':japanese?'등록된 표현이 없어요':'등록된 단어가 없어요');
    }catch(error){
      if(token!==listEpoch)return;
      visibleWords=[];checked.clear();updateSelection();wordList.replaceChildren();get('allWordsCount').textContent='0';report(message(error));
    }
  }
  get('tabAllWords').hidden=false;
  get('tabAllWords').addEventListener('click',renderWords);
  wordSearch.addEventListener('input',renderWords);
  for(const filter of [groupFilter,gradeFilter,get('japaneseWordRegister'),get('japaneseWordSituation')])filter.addEventListener('change',renderWords);
  get('selectAllWords').addEventListener('click',()=>{
    for(const prompt of visibleWords)checked.add(prompt.id);
    for(const box of wordList.querySelectorAll('input[type=checkbox]'))box.checked=true;
    updateSelection();
  });
  get('deselectAllWords').addEventListener('click',()=>{
    checked.clear();
    for(const box of wordList.querySelectorAll('input[type=checkbox]'))box.checked=false;
    updateSelection();
  });
  selectedQuiz.addEventListener('click',()=>startExam({selected:new Set(checked)}));
  updateSelection();
  function press(control,pressed){
    control.setAttribute('aria-pressed',String(pressed));
    control.classList.toggle('active',pressed);
  }
  for(const filter of [favoriteFilter,notesFilter]){
    filter.addEventListener('click',()=>{
      press(filter,filter.getAttribute('aria-pressed')!=='true');
      renderWords();
    });
  }
  reverse.addEventListener('click',()=>{
    press(reverse,reverse.getAttribute('aria-pressed')!=='true');
    visibleWords.reverse();
    wordList.replaceChildren(...Array.from(wordList.children).reverse());
  });
  const sorts=get('wordSortOptions').querySelectorAll('[data-sort]');
  for(const control of sorts){
    control.addEventListener('click',()=>{
      sort=control.dataset.sort;
      for(const item of sorts)press(item,item===control);
      renderWords();
    });
  }
  for(const control of get('wordDisplayOptions').querySelectorAll('[data-field]')){
    control.addEventListener('click',()=>{
      const field=control.dataset.field;
      displayFields[field]=!displayFields[field];
      press(control,displayFields[field]);
      wordList.querySelectorAll('.word-expressions').forEach((body,index)=>{
        body.replaceChildren();
        const prompt=visibleWords[index];
        expressions(body,prompt,displayFields);
        body.closest('.fc-row').querySelector('input[type=checkbox]')
          .setAttribute('aria-label',displayFields.en?prompt.en.target+' 선택':'단어 카드 선택');
      });
    });
  }
  document.addEventListener('question-notes-changed',()=>{
    if(get('allWordsPane').classList.contains('active'))renderWords();
  });
  root.addEventListener('storage',event=>{
    if((event.key===settingsKey||event.key==='srs_cards_v2')&&get('allWordsPane').classList.contains('active'))renderWords();
  });
  function showResults(){
    exam.hidden=true;
    get('wordQuizClose').parentElement.hidden=true;
    get('wordQuizDoneSummary').textContent=completed+'개 완료 · 정답 '+passed+' · 오답 '+(completed-passed)+
      (retest?' · 오답 재출제 완료':'');
    get('sessionMistakes').textContent='이번 시험 · 오답 원인 추정  '+englishApi.mistakeSummary(results);
    get('wordQuizDoneCount').textContent=results.length;
    const preferences=api.preferences(api.records(read()).management);
    get('wordQuizDoneList').replaceChildren(...results.map(entry=>resultRow(entry,preferences,true)));
    const mistakes=results.filter(entry=>entry.verdict==='wrong');
    get('wordQuizDoneMissed').hidden=!mistakes.length;
    get('wordQuizDoneMissedList').replaceChildren(...mistakes.map(entry=>resultRow(entry,preferences)));
    nextGroup.hidden=!nextSelection;
    done.hidden=false;
    announce(japanese?'표현시험을 마쳤습니다.':'단어시험을 마쳤습니다.');
    dialog.scrollTop=0;
    get('wordQuizDoneBack').focus();
  }
  function showTypedJapaneseAnswer(){
    const answer=get('japaneseTypedAnswer');
    if(!japanese||!current?.typedAnswer?.trim())return;
    displayJapanese(answer,'내 답변 · '+current.typedAnswer);answer.hidden=false;input.hidden=true;
  }
  // Match the saved Korean span on the display text without changing the quiz source.
  function literalSpan(ko,text){
    const {before,target,after}=ko;
    const pos=text.indexOf(target);
    if(text===full(ko))return ko;
    if(pos>=0&&pos===text.lastIndexOf(target)){
      return {before:text.slice(0,pos),target,after:text.slice(pos+target.length)};
    }
    // A single reworded phrase between unchanged neighboring words.
    let left=before.match(/\S+\s*$/u)?.[0]||'';
    const right=after.match(/^\s*\S+/u)?.[0]||'';
    const unique=key=>!key||(text.includes(key)&&text.indexOf(key)===text.lastIndexOf(key));
    // A rewritten verb can change the particle on the preceding noun.
    if(left&&!text.includes(left)){
      const noun=left.match(/^([가-힣]{2,}?)(?:으로|에서|에게|을|를|에|이|가|은|는|로)\s+$/u)?.[1];
      if(!noun||!unique(noun))return null;
      const neighbor=text.slice(text.indexOf(noun)).match(/^[가-힣]+?\s+/u)?.[0];
      if(!neighbor||!/^(?:으로|에서|에게|을|를|에|이|가|은|는|로)\s+$/u.test(neighbor.slice(noun.length)))return null;
      left=neighbor;
    }
    if(!unique(left)||!unique(right)||![left,right].some(x=>/[가-힣A-Za-z0-9]{2}/u.test(x)))return null;
    const start=left?text.indexOf(left)+left.length:0,end=right?text.indexOf(right):text.length;
    const middle=text.slice(start,end);
    if(!middle.trim()||middle.trim().split(/\s+/).length>target.trim().split(/\s+/).length+1||
       middle.length>target.length+8||target.includes(' ')&&middle.length<2)return null;
    return {before:text.slice(0,start),target:middle,after:text.slice(end)};
  }
  function renderQuestion(revealed,clue){
    const p=current.prompt;
    if(!current.pair){api.render(p,output,revealed,clue);return;}
    const {natural,literal}=current.pair;
    const line=get('japaneseLiteral');
    const span=literalSpan(p.ko,literal);
    api.render(p,output,revealed,clue);
    output.korean.textContent=natural;
    if(!line.hidden){
      if(!span){line.textContent='('+literal+')';return;}
      const mark=document.createElement('span');
      mark.className='word-quiz-highlight';
      mark.textContent=span.target;
      line.replaceChildren('('+span.before,mark,span.after+')');
    }
  }
  function showQuestion(){
    clearTimeout(advanceTimer);advancePending=false;
    if(!queue.length&&!retest&&missed.length){
      retest=true;queue=missed.map(item=>({...item,retest:1}));missed=[];
    }
    voice?.reset();
    voiceHost.hidden=!voice;
    get('japaneseExplanation').hidden=true;get('japanesePromptContext').hidden=true;
    get('japaneseLiteral').hidden=true;get('japaneseLiteral').textContent='';
    current=queue.shift()||null;
    promptBox.hidden=!current;review.hidden=true;
    input.disabled=false;input.hidden=false;input.value='';get('japaneseTypedAnswer').hidden=true;check.hidden=false;next.hidden=true;skip.hidden=true;
    output.korean.style.removeProperty('color');
    updateStats();
    if(!current){showResults();return;}
    current.saved=false;
    const hint=get('wordTranslationHint'),line=get('japaneseLiteral'),target=current.prompt.en.target;
    let literalText='';
    const p=current.prompt;
    current.pair=japanese?null:hooks.translation?.({id:p.cardId,en:full(p.en),ko:full(p.ko)});
    if(current.pair){
      if(current.pair.visible)line.hidden=false;
      else literalText=current.pair.literal;
    }
    if(japanese){
      const context=jp.classificationLabel(current.prompt.explanation);
      get('japanesePromptContext').textContent=context;
      get('japanesePromptContext').hidden=!context;
      const literal=jp.literals(read()).get(current.prompt.id);
      if(literal){
        if(get('jpLiteralStart').checked){line.textContent='('+literal.text+')';line.hidden=false;}
        else literalText=literal.text;
      }
    }
    hint.hidden=!!current.retest||(!literalText&&Array.from(target).length<2);
    hint.textContent=literalText?'직역 힌트':'첫 글자 힌트';
    hint.onclick=()=>{
      if(current.saved||check.hidden)return;
      if(literalText){
        line.hidden=false;
        if(japanese)line.textContent='('+literalText+')';
        else renderQuestion(false,hooks.silhouette(target,true));
        literalText='';
        hint.textContent='첫 글자 힌트';hint.hidden=Array.from(target).length<2;
      }else{
        hint.textContent=Array.from(target)[0]+'…';hint.disabled=true;
      }
      input.focus();
    };
    hint.disabled=false;
    const prefs=api.preferences(api.records(read()).management).get(current.prompt.id);
    get('wordQuizQuestions').replaceChildren(favoriteButton(current.prompt,prefs,announce),
      ...(japanese?japaneseActions(current.prompt):hooks.questionButtons(current.prompt)),wrongBadge(wrongCounts.get(current.prompt.id)));
    renderQuestion(false,japanese?'＿＿＿＿':hooks.silhouette(current.prompt.en.target,true));
    if(japanese)colorJapanese(output.english);
    announce(current.retest?'오답 재출제 · '+current.retest+'단계':'');
    input.focus();
  }
  async function finish(verdict,spokenMatch=false){
    if(!current||current.saved||checking)return;
    const active=current, token=epoch;
    checking=true;
    try{
      const {definitions,retired}=api.records(read());
      const definition=definitions.find(item=>item.id===active.prompt.id);
      const sourceCard=currentSources().get(active.prompt.cardId);
      const fresh=!retired.has(active.prompt.id)&&await api.resolve(sourceCard,definition);
      if(epoch!==token||current!==active||!dialog.open)return;
      const latest=currentSources().get(active.prompt.cardId);
      if(!fresh||(japanese&&JSON.stringify(fresh.ko)!==JSON.stringify(active.prompt.ko))||latest?.en!==sourceCard.en||latest?.ko!==sourceCard.ko||api.records(read()).retired.has(active.prompt.id)){
        voice?.reset();voiceHost.hidden=true;
        active.saved=true;input.disabled=true;check.hidden=true;review.hidden=true;skip.hidden=true;next.hidden=false;
        announce('문장 또는 범위가 변경되어 이 답을 기록하지 않았습니다.');return;
      }
      const attempt={target:active.prompt.id,at:Date.now(),verdict,retest:active.retest||0};
      if(verdict==='wrong')attempt.cause=active.cause||'u';
      if(!freeReview)write([['attempt',crypto.randomUUID(),attempt]]);
    }catch(error){if(epoch===token){voice?.reset();announce(message(error));}return;}
    finally{if(epoch===token)checking=false;}
    current.saved=true;
    hooks.recordCivilization?.(japanese?'ja':'en',true);
    if(!freeReview&&verdict==='wrong'){
      wrongCounts.set(active.prompt.id,(wrongCounts.get(active.prompt.id)||0)+1);
      get('wordQuizQuestions').lastElementChild.replaceWith(wrongBadge(wrongCounts.get(active.prompt.id)));
    }
    get('word-voiceMic')?.setAttribute('hidden','');
    if(!current.retest){
      results.push({prompt:active.prompt,verdict,cause:active.cause,at:Date.now()});
      completed++;
      if(verdict==='wrong'){streak=0;missed.push(current);}
      else{passed++;streak++;if(verdict==='manual')manualCount++;}
    }
    else if(verdict==='wrong')queue.push({...current,retest:1});
    else if(current.retest===1)queue.push({...current,retest:2});
    review.hidden=true;check.hidden=true;skip.hidden=true;input.disabled=true;
    showTypedJapaneseAnswer();
    get('wordTranslationHint').hidden=true;
    renderQuestion(true);
    if(japanese){colorJapanese(output.english);displayJapanese(get('japaneseExplanation'),[current.prompt.answers.length?'허용 정답 · '+current.prompt.answers.join(' / '):'',jp.classification(current.prompt.explanation).text].filter(Boolean).join(' · '));get('japaneseExplanation').hidden=!get('japaneseExplanation').textContent;}
    updateStats();
    if(verdict!=='wrong'){
      try{hooks.correctFeedback?.(streak,!!current.retest);}
      catch(error){console.warn('[Word quiz] Correct feedback failed.',error);}
    }
    announce(freeReview?(verdict==='wrong'?'오답':'정답')+' · 자유 복습 · 일정 유지':verdict==='wrong'?'오답으로 기록했습니다.':verdict==='manual'?'수동 정답으로 기록했습니다.':'정답입니다.');
    next.hidden=false;
    if(japanese||(current.retest&&verdict!=='wrong')){next.focus();return;}
    advanceTimer=setTimeout(()=>{
      if(!dialog.open||epoch!==token||current!==active)return;
      if(questionOverlay.open)advancePending=true;
      else showQuestion();
    },spokenMatch?5000:150);
  }
  function submit(){
    if(!current||current.saved||checking||check.hidden)return;
    voice?.reset();
    current.cause=englishApi.mistakeCause(current.prompt.en.target,input.value,japanese);
    if(japanese)current.typedAnswer=input.value;
    if(japanese?jp.grade(input.value,current.prompt):hooks.grade(input.value,current.prompt.en.target)){finish('correct');return;}
    voiceHost.hidden=true;
    check.hidden=true;input.disabled=true;review.hidden=false;
    showTypedJapaneseAnswer();
    manual.hidden=!!current.retest;skip.hidden=!current.retest;
    get('wordTranslationHint').hidden=true;
    renderQuestion(true);
    if(japanese){colorJapanese(output.english);displayJapanese(get('japaneseExplanation'),[current.prompt.answers.length?'허용 정답 · '+current.prompt.answers.join(' / '):'',jp.classification(current.prompt.explanation).text].filter(Boolean).join(' · '));get('japaneseExplanation').hidden=!get('japaneseExplanation').textContent;}
    announce(japanese?'입력한 답과 일본어 원문을 비교하고 판정을 선택하세요.':input.value.trim()?'입력한 답과 영어 원문을 비교하고 판정을 선택하세요.':
      '내 답변: (입력 없음) · 영어 원문을 확인하고 판정을 선택하세요.');
    (current.retest?wrong:manual).focus();
  }
  async function startExam({selected=null,continuing=false}={}){
    if(!open('exam',continuing))return;
    const mode=selected?'normal':get(japanese?'jpStudyMode':'enStudyMode').value;
    const dueOnly=mode==='due';
    freeReview=mode==='free';
    const token=epoch;
    let work=!japanese&&(continuing||quizGroup.value==='work');
    const pools={general:[],work:[]};
    nextSelection=null;
    results.length=0;
    promptBox.hidden=true;announce('출제 범위를 확인하는 중입니다.');
    try{
      const {definitions,retired,attempts,management}=api.records(read());
      const preferences=api.preferences(management);
      const studied=freeReview?new Set(attempts.filter(a=>!a.retest).map(a=>a.target)):null;
      const cards=currentSources(), stats=api.project(attempts,hooks.schedule,management);
      wrongCounts.clear();
      for(const [id,state] of stats)wrongCounts.set(id,state.wrongCount);
      const activeDefinitions=definitions.filter(definition=>!retired.has(definition.id));
      for(const definition of activeDefinitions){
        if(selected&&!selected.has(definition.id))continue;
        const card=cards.get(definition.cardId),state=stats.get(definition.id);
        if(!card||(dueOnly&&!hooks.reviewDue(state))||(studied&&!studied.has(definition.id)))continue;
        const prompt=await api.resolve(card,definition);
        if(!prompt)continue;
        const prefs=preferences.get(prompt.id),priority=api.gradeFor(prompt,prefs);
        const group=priority==='work'?'work':'general';
        if(!selected){
          if(japanese){
            if(get('jpFavorite').checked&&!prefs?.favorite)continue;
            if(get('jpRetry').checked&&(state?.ngCount||0)<Math.max(1,Number(get('jpRetryCount').value)||3))continue;
            if(!jp.matches(prompt.explanation,get('japaneseRegister').value,get('japaneseSituation').value))continue;
            const filter=get('japanesePriority').value;
            if(filter==='auto'?!freeReview&&priority==='supplementary':filter!=='all'&&priority!==filter)continue;
          }else if((group==='work')!==work||!hooks.scope({chapterId:card.chapterId,priority,bookmarked:prefs?.favorite},work))continue;
        }
        pools[group].push({id:prompt.id,sequence:card.sequence,chapterId:card.chapterId,priority,
          en:prompt.en.target,dueAt:0,stage:0,ngCount:0,everAnswered:false,firstCorrectAt:0,...state,prompt});
      }
      if(!dialog.open||epoch!==token)return;
      if(selected&&!continuing){
        work=!pools.general.length&&pools.work.length>0;
        if(!work&&pools.work.length)nextSelection=new Set(pools.work.map(card=>card.id));
      }
      const pool=pools[work?'work':'general'];
      queue=pool;
      if(!selected){
        const ids=new Set(api.deduplicate(pool.map(item=>item.prompt),root.SentenceLibrary.normalize).map(prompt=>prompt.id));
        queue=hooks.select(pool.filter(item=>ids.has(item.id)),work,japanese?{
          count:Math.max(1,Math.min(200,Number(get('japaneseCount').value)||5)),
          order:get('japaneseOrder').value,priority:get('japanesePriority').value
        }:null,freeReview);
      }
      total=queue.length;completed=0;passed=0;streak=0;manualCount=0;missed=[];retest=false;current=null;
      get('wordQuizTitle').textContent=freeReview?'자유 복습 · 일정 유지':japanese?'일본어 표현시험':work?'단어시험 · 업무':'단어시험 · 비업무';
      updateStats();
      if(!total){
        announce(freeReview?'조건에 맞는 학습 이력이 없습니다.':japanese?'현재 출제할 표현이 없습니다. 카드 관리 또는 출제 설정을 확인하세요.':selected?'현재 출제 가능한 선택 카드가 없습니다.':dueOnly?
          '현재 설정에서 복습할 단어가 없습니다.':activeDefinitions.length?
          '현재 설정에서 출제할 단어 범위가 없습니다. 원문 변경, 출제 설정과 복습 일정을 확인하세요.':
          '출제할 단어 범위가 없습니다. 출제 범위 관리에서 범위를 추가하거나 가져오세요.');
        return;
      }
      showQuestion();
    }catch(error){if(epoch===token)announce(message(error));}
  }
  start.hidden=false;manage.hidden=false;
  quizGroup.hidden=false;get('wordQuizGroupLabel').hidden=false;
  start.addEventListener('click',()=>startExam());
  nextGroup.addEventListener('click',()=>{if(nextSelection)startExam({selected:nextSelection,continuing:true});});
  get('wordQuizSolved').addEventListener('click',()=>{
    try{
      const prefs=api.preferences(api.records(read()).management);
      const submitted=results.slice();
      if(current&&!current.saved&&!review.hidden&&!submitted.some(entry=>entry.prompt.id===current.prompt.id)){
        submitted.push({prompt:current.prompt,verdict:'pending'});
      }
      const rows=submitted.map(entry=>resultRow(entry,prefs,false,false));
      if(!rows.length){
        const empty=document.createElement('p');
        empty.className='muted';empty.textContent='아직 답안을 제출한 문제가 없어요';
        rows.push(empty);
      }
      hooks.showSolved(rows);
    }catch(error){announce(message(error));}
  });
  function loadEditor(selectedId=''){
    const jpData=japanese?jp.records(read()):null;
    const options=japanese?[new Option('새 표현',''),...['polite','casual','unclassified'].map(register=>{
      const group=document.createElement('optgroup');
      group.label={polite:'존댓말',casual:'반말',unclassified:'미분류'}[register];
      for(const d of jpData.definitions.filter(entry=>!jpData.retired.has(entry.id)&&jp.matches(entry.explanation,register))){
        group.append(new Option(d.ko+' · '+d.ja,d.id));
      }
      return group;
    }).filter(group=>group.children.length)]:
      hooks.getCards().map(card=>new Option(card.ko+' · '+card.en,card.id));
    source.replaceChildren(...options);
    if(japanese||selectedId)source.value=selectedId;
    try{refreshEditor();}catch(error){announce(message(error));}
  }
  manage.addEventListener('click',()=>{
    if(open('editor'))loadEditor();
  });
  source.addEventListener('change',()=>{try{refreshEditor();}catch(error){announce(message(error));}});
  get('wordQuizSave').addEventListener('click',editorCommit);
  get('wordQuizImport').addEventListener('change',event=>{
    const files=Array.from(event.target.files);event.target.value='';importRanges(files);
  });
  check.addEventListener('click',submit);
  dialog.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&(event.repeat||event.isComposing||event.keyCode===229)&&event.target instanceof HTMLButtonElement){
      event.preventDefault();
      return;
    }
    if(event.key!=='Tab'||event.altKey||event.ctrlKey||event.metaKey||event.defaultPrevented||
        dialog.dataset.mode!=='exam'||event.target instanceof HTMLAudioElement)return;
    const controls=Array.from(dialog.querySelectorAll('button:enabled, input:enabled, select:enabled, textarea:enabled, audio[controls]'))
      .filter(control=>control.tabIndex>=0&&control.getClientRects().length&&getComputedStyle(control).visibility==='visible');
    if(!controls.length)return;
    const index=controls.indexOf(document.activeElement);
    const next=index<0?(event.shiftKey?controls.length-1:0):
      (index+(event.shiftKey?-1:1)+controls.length)%controls.length;
    event.preventDefault();
    controls[next].focus();
  });
  input.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&!event.isComposing&&event.keyCode!==229&&!event.repeat){event.preventDefault();submit();}
  });
  manual.addEventListener('click',()=>{if(!review.hidden&&!manual.hidden)finish('manual');});
  wrong.addEventListener('click',()=>{if(!review.hidden)finish('wrong');});
  next.addEventListener('click',()=>{if(current?.saved)showQuestion();});
  skip.addEventListener('click',()=>{
    if(review.hidden||!current||!current.retest||current.saved||checking)return;
    if(current.retest===1)queue.unshift({...current,retest:2});
    current.saved=true;showQuestion();
  });
  get('wordQuizClose').addEventListener('click',()=>dialog.close());
  function checkedResults(){
    const rows=get('wordQuizDoneList').children;
    return results.filter((_,index)=>rows[index].querySelector('input').checked);
  }
  get('wordQuizDoneCopy').addEventListener('click',()=>{
    const checked=checkedResults();
    const selected=checked.length?checked:results;
    hooks.copy(selected.map(({prompt})=>prompt.ko.target+'\t'+prompt.en.target).join('\n'),
      get('wordQuizDoneCopy'),selected.length,dialog);
  });
  get('wordQuizDoneBack').addEventListener('click',()=>dialog.close());
  questionOverlay.addEventListener('close',()=>{
    if(advancePending&&dialog.open&&!questionOverlay.open)showQuestion();
  });
  function refreshJapaneseUrgency(){
    let data;try{data=jp.records(read());}catch{get('overdueCount').textContent='—';get('dueSoonCount').textContent='—';return;}
    const states=jp.project(data.attempts,hooks.schedule,data.management), now=Date.now();
    const active=data.definitions.filter(d=>!data.retired.has(d.id)&&jp.matches(d.explanation,get('japaneseRegister').value,get('japaneseSituation').value)).map(d=>states.get(d.id)).filter(s=>s?.everAnswered);
    get('overdueCount').textContent=active.filter(s=>s.dueAt<=now).length;
    get('dueSoonCount').textContent=active.filter(s=>s.dueAt>now&&s.dueAt<=now+86400000).length;
  }
  function resetJapanese(){
    try{
      const data=jp.records(read()), active=data.definitions.filter(d=>!data.retired.has(d.id));
      if(!active.length){announce('삭제할 표현이 없습니다.');return;}
      if(!root.confirm('현재 일본어 표현 '+active.length+'개를 출제에서 제외할까요? 학습 기록과 영어 문제는 보존됩니다.'))return;
      write(active.map(d=>['retire',d.id,true]));loadEditor();
      announce('표현 '+active.length+'개를 삭제했습니다. 동기화하면 다른 기기에서도 제외됩니다.');
    }catch(error){announce(message(error));}
  }
  function setLanguage(value){
    if(dialog.open||hooks.blocked())return;
    ++listEpoch;japanese=value==='ja';api=japanese?jp:englishApi;
    document.documentElement.dataset.studyLanguage=japanese?'ja':'en';
    try{localStorage.setItem('memory-study-language',japanese?'ja':'en');}catch{}
    get('japaneseQuizHome').hidden=!japanese;get('japaneseManagePane').hidden=!japanese;get('japaneseWordFilters').hidden=!japanese;
    get('tabAllCards').hidden=japanese;get('tabAllWords').textContent=japanese?'전체 표현':'전체 단어';
    press(get('studyEnglish'),!japanese);press(get('studyJapanese'),japanese);
    get('japaneseEditorFields').hidden=!japanese;en.readOnly=ko.readOnly=!japanese;
    en.lang=output.english.lang=japanese?'ja':'en';
    input.placeholder=japanese?'빈칸에 들어갈 일본어를 입력하세요':'빈칸에 들어갈 영어를 입력하세요';
    document.querySelector('label[for="wordQuizSource"]').textContent=japanese?'표현 선택':'기존 문장';
    document.querySelector('label[for="wordQuizSourceEn"]').textContent=japanese?'일본어 원문 · 출제 범위 선택':'영어 출제 범위 선택';
    document.querySelector('label[for="wordQuizSourceKo"]').textContent=japanese?'한국어 의역 · 강조 구간 선택':'한국어 강조 범위 선택';
    document.querySelector('label[for="wordQuizImport"]').textContent=japanese?'비공개 일본어 표현·의역·직역 가져오기':'비공개 출제 범위·단어 등급 가져오기';
    get('wordQuizImport').multiple=japanese;
    for(const [field,label] of [['en','표현'],['sourceEn','원문']]){
      get('wordDisplayOptions').querySelector('[data-field="'+field+'"]').textContent=(japanese?'일본어 ':'영어 ')+label;
    }
    wordSearch.placeholder=japanese?'한국어 또는 일본어로 검색':'한국어 또는 영어로 검색';
    wordSearch.setAttribute('aria-label',japanese?'표현 검색':'단어 검색');
    checked.clear();visibleWords=[];wordList.replaceChildren();wordSearch.value='';groupFilter.value=gradeFilter.value='all';
    for(const filter of [favoriteFilter,notesFilter])press(filter,false);
    updateSelection();
    hooks.languageChanged?.(japanese);
    if(japanese){refreshJapaneseUrgency();refreshReviewLabels();}
  }
  if(document.documentElement.dataset.japaneseQuiz==='enabled'){
    get('studyLanguage').hidden=false;
    get('studyEnglish').addEventListener('click',()=>setLanguage('en'));
    get('studyJapanese').addEventListener('click',()=>setLanguage('ja'));
    get('startJapanese').addEventListener('click',()=>startExam());
    get('japaneseReset').addEventListener('click',resetJapanese);
    for(const id of ['japaneseRegister','japaneseSituation'])get(id).addEventListener('change',refreshJapaneseUrgency);
    get('japaneseEditorRegister').addEventListener('change',()=>{const unclassified=get('japaneseEditorRegister').value==='unclassified';get('japaneseEditorSituation').disabled=unclassified;if(unclassified)get('japaneseEditorSituation').value='unclassified';});
    get('jpStudyMode').addEventListener('change',event=>{
      get('japanesePriority').options[0].textContent=event.target.value==='free'?'자동 · 전체 등급':'자동 · 필수 → 중요 (보조 제외)';
    });
    get('manageJapanese').addEventListener('click',()=>{if(open('editor'))loadEditor();});
    get('japaneseDelete').addEventListener('click',()=>{
      if(!japanese||!edit)return;
      try{write([['retire',edit,true]]);loadEditor();announce('표현을 삭제했습니다. 이전 학습 기록은 보존됩니다.');}
      catch(error){announce(message(error));}
    });
    root.MemoryJapaneseQuizUI={refreshUrgency:()=>{if(japanese)refreshJapaneseUrgency();}};
    if(localStorage.getItem('memory-study-language')==='ja')setLanguage('ja');
  }
  dialog.addEventListener('close',()=>{
    clearTimeout(advanceTimer);advancePending=false;
    results.length=0;
    get('wordQuizDoneList').replaceChildren();
    get('wordQuizDoneMissedList').replaceChildren();
    voice?.abandon();
    epoch++;checking=false;current=null;queue=[];missed=[];nextSelection=null;en.value='';ko.value='';
    if(dirty){dirty=false;hooks.close();if(get('allWordsPane').classList.contains('active'))renderWords();}
    if(japanese)refreshJapaneseUrgency();
  });
}
root.MemoryWordQuizUI={mount};
})(window);
