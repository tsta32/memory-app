(function(root){
'use strict';
const settingsKey='srs_settings_v1';
const api=root.MemoryWordQuiz;
const get=id=>document.getElementById(id);
const full=part=>part.before+part.target+part.after;
function mount(hooks){
  const dialog=get('wordQuizDialog'), start=get('startWordBtn'), dueStart=get('startWordReviewBtn'), manage=get('manageWordBtn');
  const exam=get('wordQuizExam'), editor=get('wordQuizEditor'), status=get('wordQuizStatus');
  const input=get('wordQuizInput'), check=get('wordQuizCheck'), manual=get('wordQuizManual');
  const wrong=get('wordQuizWrong'), next=get('wordQuizNext'), skip=get('wordQuizSkip');
  const review=get('wordQuizReview'), promptBox=get('wordQuizPrompt');
  const source=get('wordQuizSource'), list=get('wordQuizRanges');
  const en=get('wordQuizSourceEn'), ko=get('wordQuizSourceKo');
  const output={english:get('wordQuizEnglish'),korean:get('wordQuizKorean')};
  let epoch=0, dirty=false, checking=false, edit=null, current=null, queue=[], missed=[];
  let retest=false, completed=0, passed=0, total=0, streak=0, manualCount=0;
  let advanceTimer, advancePending=false, reviewOnly=false;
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
    compare:(answer,reference)=>({pass:hooks.grade(answer,reference)}),
    commit:(_,verdict)=>finish(verdict==='match'?'correct':verdict==='correct'?'manual':'wrong',verdict==='match')
  },{idPrefix:'word-',plainComparison:true,allowManualCorrect:()=>!current?.retest});
  function read(){return JSON.parse(localStorage.getItem(settingsKey)||'{}');}
  function write(changes){
    const before=read(), updated=api.append(before,changes);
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
  function open(mode){
    if(dialog.open||hooks.blocked())return false;
    epoch++;checking=false;dirty=false;
    dialog.dataset.mode=mode;
    done.hidden=true;
    get('wordQuizClose').parentElement.hidden=false;
    get('wordQuizClose').textContent=mode==='exam'?'← 취소하고 홈으로':'닫기';
    exam.hidden=mode!=='exam';editor.hidden=mode!=='editor';
    get('wordQuizTitle').textContent=mode==='exam'?'단어시험':'단어시험 출제 범위 관리';
    announce('');dialog.showModal();return true;
  }
  function currentSources(){return new Map(hooks.getCards().map(card=>[card.id,card]));}
  function selection(){
    return {en:[en.selectionStart,en.selectionEnd],ko:[ko.selectionStart,ko.selectionEnd]};
  }
  function refreshEditor(){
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
  async function importRanges(file){
    if(!file||checking)return;
    const token=epoch;
    checking=true;
    try{
      if(file.size>64*1024)throw Error('Invalid file size');
      const doc=JSON.parse(await file.text());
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
    write([['manage',crypto.randomUUID(),{target:prompt.id,at,field,value}]]);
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
      text.lang=lang;text.className='fc-'+lang;text.textContent=part.target;body.append(text);
    }
    const caption=document.createElement('small');
    caption.className='muted word-source';
    caption.setAttribute('aria-label','원문 문장');
    for(const [part,lang,field] of [[prompt.en,'en','sourceEn'],[prompt.ko,'ko','sourceKo']]){
      if(fields&&!fields[field])continue;
      const text=document.createElement('span');
      text.lang=lang;
      text.textContent=fields&&!fields[lang]
        ?part.before.replaceAll(part.target,'…')+'…'+part.after.replaceAll(part.target,'…')
        :full(part);
      caption.append(text);
    }
    if(caption.childElementCount)body.append(caption);
  }
  function appendQuestions(body,prompt,card){
    const actions=document.createElement('div');
    actions.className='word-question-actions';
    actions.append(...hooks.questionButtons(prompt,card));
    body.append(actions);
  }
  function wrongBadge(count=0){
    const badge=document.createElement('span');
    badge.className='due-tag ng-badge';
    badge.textContent='누적 오답 '+count+'회';
    return badge;
  }
  function resultRow({prompt,verdict},preferences,selectable=false){
    const row=document.createElement('div'),body=document.createElement('div');
    row.className='quiz-done-row';
    expressions(body,prompt);
    const label=document.createElement('small');
    label.className='muted';
    label.textContent=verdict==='wrong'?'오답':verdict==='manual'?'수동 정답':'정답';
    if(selectable){
      const checkbox=document.createElement('input');
      checkbox.type='checkbox';
      checkbox.setAttribute('aria-label',prompt.en.target+' 선택');
      row.append(checkbox);
    }
    body.append(label,favoriteButton(prompt,preferences.get(prompt.id),announce),wrongBadge(wrongCounts.get(prompt.id)));
    appendQuestions(body,prompt);
    row.append(body);
    return row;
  }
  const wordStatus=get('allWordsStatus'),wordList=get('allWordsList');
  const favoriteFilter=get('filterWordFavorites'),notesFilter=get('filterWordNotes'),wordSearch=get('allWordsSearch');
  const reverse=get('sortWordsReverse');
  let visibleWords=[];
  const report=text=>{wordStatus.textContent=text;};
  function wordRow(prompt,state,preferences,card){
    const row=document.createElement('div'),body=document.createElement('div'),buttons=document.createElement('div');
    row.className='fc-row';body.className='fc-body';buttons.className='fc-btns';
    const content=document.createElement('div');
    content.className='word-expressions';
    expressions(content,prompt,displayFields);
    body.append(content);
    const priority=document.createElement('select');
    priority.className='word-priority';
    priority.setAttribute('aria-label','중요도');
    priority.innerHTML=hooks.priorityOptions(preferences?.priority);
    priority.addEventListener('change',()=>{
      try{manageWord(prompt,'priority',priority.value);report('');}
      catch(error){priority.value=preferences?.priority||'';report(message(error));return;}
      preferences={...preferences,priority:priority.value};
    });
    const {text,cls}=hooks.reviewStatus(state);
    const scheduleTag=document.createElement('span');
    scheduleTag.className='due-tag '+cls;scheduleTag.textContent=text;
    const meta=document.createElement('div');meta.className='fc-meta';
    meta.append(priority,scheduleTag,wrongBadge(state.wrongCount));body.append(meta);
    appendQuestions(body,prompt,card);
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
    row.append(body,buttons);
    return row;
  }
  async function renderWords(){
    const token=++listEpoch;
    report('');
    try{
      const {definitions,retired,attempts,management}=api.records(read());
      const cards=currentSources(),preferences=api.preferences(management);
      const states=api.project(attempts,hooks.schedule,management);
      const prompts=await Promise.all(definitions.filter(entry=>!retired.has(entry.id))
        .map(entry=>api.resolve(cards.get(entry.cardId),entry)));
      if(token!==listEpoch)return;
      const active=prompts.filter(Boolean);
      get('allWordsCount').textContent=active.length;
      const search=wordSearch.value.trim().toLowerCase();
      const onlyFavorites=favoriteFilter.getAttribute('aria-pressed')==='true';
      const onlyNotes=notesFilter.getAttribute('aria-pressed')==='true';
      visibleWords=active.filter(prompt=>(!onlyFavorites||preferences.get(prompt.id)?.favorite)&&
        (!onlyNotes||hooks.hasNotes(cards.get(prompt.cardId)))&&
        [prompt.en.target,prompt.ko.target].some(text=>text.toLowerCase().includes(search)));
      if(sort==='added')visibleWords.reverse();
      if(sort==='wrong')visibleWords.sort((a,b)=>(states.get(b.id)?.wrongCount||0)-(states.get(a.id)?.wrongCount||0));
      if(sort==='alpha')visibleWords.sort((a,b)=>a.en.target.localeCompare(b.en.target));
      if(sort==='recent')visibleWords.sort((a,b)=>(states.get(b.id)?.lastTestedAt||0)-(states.get(a.id)?.lastTestedAt||0));
      if(sort==='random')hooks.shuffle(visibleWords);
      if(reverse.getAttribute('aria-pressed')==='true')visibleWords.reverse();
      wordList.replaceChildren(...visibleWords.map(prompt=>
        wordRow(prompt,states.get(prompt.id)||{stage:0},preferences.get(prompt.id),cards.get(prompt.cardId))));
      if(!visibleWords.length)report(active.length?'검색 결과가 없어요':'등록된 단어가 없어요');
    }catch(error){
      if(token!==listEpoch)return;
      visibleWords=[];wordList.replaceChildren();get('allWordsCount').textContent='0';report(message(error));
    }
  }
  get('tabAllWords').hidden=false;
  get('tabAllWords').addEventListener('click',renderWords);
  wordSearch.addEventListener('input',renderWords);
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
        expressions(body,visibleWords[index],displayFields);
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
    get('wordQuizDoneCount').textContent=results.length;
    const preferences=api.preferences(api.records(read()).management);
    get('wordQuizDoneList').replaceChildren(...results.map(entry=>resultRow(entry,preferences,true)));
    const mistakes=results.filter(entry=>entry.verdict==='wrong');
    get('wordQuizDoneMissed').hidden=!mistakes.length;
    get('wordQuizDoneMissedList').replaceChildren(...mistakes.map(entry=>resultRow(entry,preferences)));
    done.hidden=false;
    announce('단어시험을 마쳤습니다.');
    dialog.scrollTop=0;
    get('wordQuizDoneBack').focus();
  }
  function showQuestion(){
    clearTimeout(advanceTimer);advancePending=false;
    if(!queue.length&&!retest&&missed.length){
      retest=true;queue=missed.map(item=>({...item,retest:1}));missed=[];
    }
    voice?.reset();
    voiceHost.hidden=false;
    current=queue.shift()||null;
    promptBox.hidden=!current;review.hidden=true;
    input.disabled=false;input.value='';check.hidden=false;next.hidden=true;skip.hidden=true;
    updateStats();
    if(!current){showResults();return;}
    current.saved=false;
    get('wordQuizQuestions').replaceChildren(...hooks.questionButtons(current.prompt),wrongBadge(wrongCounts.get(current.prompt.id)));
    api.render(current.prompt,output,false,current.retest===1?hooks.silhouette(current.prompt.en.target):'');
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
      if(!fresh||latest?.en!==sourceCard.en||latest?.ko!==sourceCard.ko||api.records(read()).retired.has(active.prompt.id)){
        voice?.reset();voiceHost.hidden=true;
        active.saved=true;input.disabled=true;check.hidden=true;review.hidden=true;skip.hidden=true;next.hidden=false;
        announce('문장 또는 범위가 변경되어 이 답을 기록하지 않았습니다.');return;
      }
      const attempt={target:active.prompt.id,at:Date.now(),verdict,retest:active.retest||0};
      write([['attempt',crypto.randomUUID(),attempt]]);
    }catch(error){if(epoch===token){voice?.reset();announce(message(error));}return;}
    finally{if(epoch===token)checking=false;}
    current.saved=true;
    if(verdict==='wrong'){
      wrongCounts.set(active.prompt.id,(wrongCounts.get(active.prompt.id)||0)+1);
      get('wordQuizQuestions').lastElementChild.replaceWith(wrongBadge(wrongCounts.get(active.prompt.id)));
    }
    get('word-voiceMic')?.setAttribute('hidden','');
    if(!current.retest){
      results.push({prompt:active.prompt,verdict});
      completed++;
      if(verdict==='wrong'){streak=0;missed.push(current);}
      else{passed++;streak++;if(verdict==='manual')manualCount++;}
    }
    else if(verdict==='wrong')queue.push({...current,retest:1});
    else if(current.retest===1)queue.push({...current,retest:2});
    review.hidden=true;check.hidden=true;skip.hidden=true;input.disabled=true;
    api.render(current.prompt,output,true);
    updateStats();
    announce(verdict==='wrong'?'오답으로 기록했습니다.':verdict==='manual'?'수동 정답으로 기록했습니다.':'정답입니다.');
    next.hidden=false;
    if(current.retest&&verdict!=='wrong'){next.focus();return;}
    advanceTimer=setTimeout(()=>{
      if(!dialog.open||epoch!==token||current!==active)return;
      if(questionOverlay.open)advancePending=true;
      else showQuestion();
    },spokenMatch?5000:150);
  }
  function submit(){
    if(!current||current.saved||checking||check.hidden)return;
    voice?.reset();
    if(hooks.grade(input.value,current.prompt.en.target)){finish('correct');return;}
    voiceHost.hidden=true;
    check.hidden=true;input.disabled=true;review.hidden=false;
    manual.hidden=!!current.retest;skip.hidden=!current.retest;
    api.render(current.prompt,output,true);
    announce(input.value.trim()?'입력한 답과 영어 원문을 비교하고 판정을 선택하세요.':
      '내 답변: (입력 없음) · 영어 원문을 확인하고 판정을 선택하세요.');
    (current.retest?wrong:manual).focus();
  }
  async function startExam(dueOnly=false){
    if(!open('exam'))return;
    reviewOnly=dueOnly;
    const token=epoch;
    promptBox.hidden=true;announce('출제 범위를 확인하는 중입니다.');
    try{
      const {definitions,retired,attempts,management}=api.records(read());
      const preferences=api.preferences(management);
      const cards=currentSources(), stats=api.project(attempts,hooks.schedule,management), prompts=[];
      wrongCounts.clear();
      for(const [id,state] of stats)wrongCounts.set(id,state.wrongCount);
      const activeDefinitions=definitions.filter(definition=>!retired.has(definition.id));

      for(const definition of activeDefinitions){
        const card=cards.get(definition.cardId);
        const prefs=preferences.get(definition.id);
        if(!card||!hooks.scope({chapterId:card.chapterId,priority:prefs?.priority,bookmarked:prefs?.favorite})||(reviewOnly&&!hooks.reviewDue(stats.get(definition.id))))continue;
        const prompt=await api.resolve(card,definition);
        if(prompt)prompts.push(prompt);
      }
      if(!dialog.open||epoch!==token)return;
      const unique=api.deduplicate(prompts,root.SentenceLibrary.normalize);
      const pool=unique.map(prompt=>{
        const card=cards.get(prompt.cardId);
        return {id:prompt.id,sequence:card.sequence,chapterId:card.chapterId,priority:preferences.get(prompt.id)?.priority,
          en:prompt.en.target,dueAt:0,stage:0,ngCount:0,everAnswered:false,firstCorrectAt:0,
          ...stats.get(prompt.id),prompt};
      });
      queue=hooks.select(pool);total=queue.length;completed=0;passed=0;streak=0;manualCount=0;missed=[];retest=false;updateStats();
      if(!total){
        announce(reviewOnly?'현재 설정에서 복습할 단어가 없습니다.':activeDefinitions.length?
          '현재 설정에서 출제할 단어 범위가 없습니다. 원문 변경, 출제 설정과 복습 일정을 확인하세요.':
          '출제할 단어 범위가 없습니다. 출제 범위 관리에서 범위를 추가하거나 가져오세요.');
        return;
      }
      showQuestion();
    }catch(error){if(epoch===token)announce(message(error));}
  }
  start.hidden=false;dueStart.hidden=false;manage.hidden=false;
  start.addEventListener('click',()=>startExam());
  dueStart.addEventListener('click',()=>startExam(true));
  function loadEditor(){
    const options=hooks.getCards().map(card=>new Option(card.ko+' · '+card.en,card.id));
    source.replaceChildren(...options);
    try{refreshEditor();}catch(error){announce(message(error));}
  }
  manage.addEventListener('click',()=>{
    if(open('editor'))loadEditor();
  });
  source.addEventListener('change',()=>{try{refreshEditor();}catch(error){announce(message(error));}});
  get('wordQuizSave').addEventListener('click',editorCommit);
  get('wordQuizImport').addEventListener('change',event=>{
    const file=event.target.files[0];event.target.value='';importRanges(file);
  });
  check.addEventListener('click',submit);
  input.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&!event.isComposing&&!event.repeat){event.preventDefault();submit();}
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
  dialog.addEventListener('close',()=>{
    clearTimeout(advanceTimer);advancePending=false;
    results.length=0;
    get('wordQuizDoneList').replaceChildren();
    get('wordQuizDoneMissedList').replaceChildren();
    voice?.abandon();
    epoch++;checking=false;current=null;queue=[];missed=[];en.value='';ko.value='';
    if(dirty){dirty=false;hooks.close();}
  });
}
root.MemoryWordQuizUI={mount};
})(window);
