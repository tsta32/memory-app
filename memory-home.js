(function(root){
'use strict';
const model=root.MemoryCivilization;
const el=id=>document.getElementById(id);
function mount(record){
  if(!model||!el('quizPane')||!el('setupScreen'))return;
  const setup=el('setupScreen'),panel=el('quizPane'),heading=setup.querySelector('h1').parentNode;
  const scene=document.createElement('section');
  scene.id='memoryLandscape';
  scene.innerHTML=`<div class="drawer"><div class="reactor">
      <canvas aria-hidden="true"></canvas>
      <div class="core"><strong>오늘의 학습</strong><div id="todayCount"></div></div>
    </div><div class="weekGlass">
    <div class="weekTitle">최근 7일<span id="weekTotal"></span></div><div id="studyWeek"></div></div>
    <div class="launch"><button type="button" id="examOptions" aria-label="시험 설정" aria-expanded="false" aria-controls="quizPane">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
        <path d="M19.39 8.94L20.17 10.04L22.46 10.26L22.46 13.74L20.17 13.96L19.39 15.06L19.16 16.39L20.62 18.16L18.16 20.62L16.39 19.16L15.06 19.39L13.96 20.17L13.74 22.46L10.26 22.46L10.04 20.17L8.94 19.39L7.61 19.16L5.84 20.62L3.38 18.16L4.84 16.39L4.61 15.06L3.83 13.96L1.54 13.74L1.54 10.26L3.83 10.04L4.61 8.94L4.84 7.61L3.38 5.84L5.84 3.38L7.61 4.84L8.94 4.61L10.04 3.83L10.26 1.54L13.74 1.54L13.96 3.83L15.06 4.61L16.39 4.84L18.16 3.38L20.62 5.84L19.16 7.61Z"/><circle cx="12" cy="12" r="3.6"/>
      </svg></button></div>
    <div id="optionsTitle"><strong>시험 설정</strong><button type="button" id="optionsDone">완료</button></div>
    <details id="stamps"><summary><span>학습 스탬프</span><span id="stampStatus"></span></summary><div id="stampStrip"></div><p>영어와 일본어 합산 5문제 이상이면 하루 한 개씩 쌓여요.</p><div id="stampDates"></div></details></div>`;
  setup.insertBefore(scene,panel);
  const energize=root.MemoryReactor?.mount(scene.querySelector('canvas'));
  let lastStamps='';
  function showStamps(today,ledger,other){
    const {days,count}=model.stamps(ledger,other,today);
    const signature=today+'/'+count+'/'+days.join(',');
    if(lastStamps===signature)return;
    lastStamps=signature;
    const earned=new Set(days);
    el('stampStatus').textContent=(count>=5?'오늘 획득':count+' / 5')+' · 누적 '+days.length+'개';
    el('stampStrip').innerHTML=Array.from({length:7},(_,i)=>{
      const d=today+i-6,ok=earned.has(d),label=i===6?'오늘':'일월화수목금토'[(d+4)%7];
      return '<div class="'+(ok?'earned':'')+'"><b aria-label="'+(ok?'획득':'미획득')+'">'+(ok?'✓':'·')+'</b>'+label+'</div>';
    }).join('');
    const months=new Map();
    for(const d of days){
      const date=new Date(d*86400000),k=date.getUTCFullYear()+'년 '+(date.getUTCMonth()+1)+'월';
      if(!months.has(k))months.set(k,[]);
      months.get(k).push(date.getUTCDate()+'일');
    }
    el('stampDates').innerHTML=Array.from(months,([k,dates])=>'<div><strong>'+k+' · '+dates.length+'개</strong><p>'+dates.join('  ')+'</p></div>').join('');
  }
  // No device identifier or shared flag. Deletion requires a local choice.
  const cleanup=el('oldSaveCleanup'),note=el('oldSaveNote'),erase=el('eraseOldSave');
  const titles=new Map([['ardea-local','로마 영지'],['memory-strategy-local','유럽 대전략']]);
  async function savedGames(){
    return (await indexedDB.databases()).filter(db=>titles.has(db.name)).map(db=>db.name);
  }
  async function offerCleanup(){
    if(!cleanup||!window.indexedDB?.databases)return;
    const ids=await savedGames();
    cleanup.hidden=!ids.length;
    note.textContent=ids.map(id=>titles.get(id)).join(' · ')+' 저장만 삭제합니다. 학습 기록은 유지됩니다.';
    erase.onclick=async()=>{
      if(!confirm(ids.map(id=>titles.get(id)).join(' · ')+'의 이 기기 저장을 삭제할까요? 되돌릴 수 없습니다.'))return;
      erase.disabled=true;
      try{
        await Promise.all(ids.map(id=>new Promise((resolve,reject)=>{
          const request=indexedDB.deleteDatabase(id);
          request.onsuccess=resolve;
          request.onerror=reject;
          request.onblocked=()=>{note.textContent='이전 게임이 열린 다른 창을 닫으면 삭제가 계속됩니다.';};
        })));
        await offerCleanup();
      }catch{
        note.textContent='삭제하지 못한 저장이 있습니다. 앱을 다시 열어 확인해 주세요.';
      }finally{erase.disabled=false;}
    };
  }
  offerCleanup().catch(()=>{});
  // Keep the original start controls, preference bindings and exam handlers.
  const gear=el('examOptions');
  gear.before(el('startBtn'),el('startJapanese'),el('startWordBtn'));
  gear.parentNode.after(el('customCountHint'));
  if(!document.documentElement.dataset.studyLanguage)document.documentElement.dataset.studyLanguage='en';
  heading.classList.add('memoryBrand');
  const lang=()=>document.documentElement.dataset.studyLanguage==='ja'?'ja':'en';
  function setOptions(open){
    setup.classList.toggle('editingExam',open);
    gear.setAttribute('aria-expanded',String(open));
    gear.setAttribute('aria-label',open?'시험 설정 닫기':'시험 설정');
  }
  gear.onclick=()=>{
    setOptions(!setup.classList.contains('editingExam'));
    window.scrollTo(0,0);
  };
  el('optionsDone').onclick=()=>{
    setOptions(false);
    gear.focus({preventScroll:true});
    window.scrollTo(0,0);
  };
  setup.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&setup.classList.contains('editingExam'))el('optionsDone').click();
  });
  const review=el('urgencyDetails');
  review.open=false;
  el('stamps').before(review);
  const reviewTitle=review.querySelector('summary span');
  function updateReview(){
    reviewTitle.textContent='복습 예정　'+el('dueSoonCount').textContent+'장';
  }
  new MutationObserver(updateReview).observe(el('dueSoonCount'),{childList:true,characterData:true,subtree:true});
  updateReview();
  const banner=document.createElement('div');
  banner.id='townBanner';
  banner.innerHTML='<span></span><strong></strong>';
  scene.before(banner);
  function tabTitle(){
    // Keep decorative glyphs out of accessible names after language changes.
    for(const tab of setup.querySelectorAll('.main-tab')){
      tab.setAttribute('aria-label',tab.textContent.trim());
    }
    banner.lastElementChild.textContent=setup.querySelector('.main-tab.active')?.textContent.trim()||'';
  }
  new MutationObserver(tabTitle).observe(setup.querySelector('.main-tabs'),{attributes:true,attributeFilter:['class'],childList:true,subtree:true});
  setup.querySelector('.main-tabs').addEventListener('click',()=>{
    setOptions(false);
    window.scrollTo(0,0);
  });
  el('studyLanguage').addEventListener('click',()=>setOptions(false));
  // Reset as the exam opens. A queued close event can arrive after a new gear click.
  const exam=el('wordQuizDialog');
  new MutationObserver(()=>{if(exam.open)setOptions(false);})
    .observe(exam,{attributes:true,attributeFilter:['open']});
  function render(){
    if(setup.style.display==='none'||document.hidden||root.memoryStudySession?.isActive())return;
    const l=lang();
    if(panel.classList.contains('active'))record(l,false);
    let data;
    try{data=JSON.parse(localStorage.getItem('srs_settings_v1')||'{}');}catch{return;}
    if(!data||typeof data!=='object')return;
    const today=model.day();
    const ledger=model.collect(data,l,today);
    const answers=ledger.get(today)||0;
    const week=Array.from({length:7},(_,i)=>ledger.get(today-6+i)||0);
    const peak=Math.max(30,...week);
    el('weekTotal').textContent=week.reduce((a,b)=>a+b,0).toLocaleString('ko-KR')+'문제';
    el('studyWeek').innerHTML=week.map((n,i)=>{
      const label=i===6?'오늘':'일월화수목금토'[(today-6+i+4)%7];
      return '<div aria-label="'+label+' '+n+'문제"><b>'+n+'</b><i style="height:'+Math.max(2,54*n/peak)+'px"></i>'+label+'</div>';
    }).join('');
    el('tabSettings').textContent='설정';
    banner.firstElementChild.textContent=l==='ja'?'일본어':'영어';
    tabTitle();
    el('todayCount').innerHTML='<b>'+answers+'</b> / 30';
    el('todayCount').classList.toggle('many',answers>=1000);

    energize?.(answers,l+today);
    showStamps(today,ledger,model.collect(data,l==='ja'?'en':'ja',today));

    setup.classList.add('memoryReady');
  }
  let timer;
  const later=root.MemoryHome.invalidate=()=>{clearTimeout(timer);timer=setTimeout(render,0);};
  new MutationObserver(later).observe(document.documentElement,{attributes:true,attributeFilter:['data-study-language']});
  let display=setup.style.display;
  const observer=new MutationObserver(changes=>{
    if(changes.some(change=>change.target!==setup)||display!==setup.style.display){
      display=setup.style.display;
      if(display==='none')setOptions(false);
      later();
    }
  });
  observer.observe(setup,{attributes:true,attributeFilter:['style']});
  observer.observe(panel,{attributes:true,attributeFilter:['class']});

  el('wordQuizDialog').addEventListener('close',later);
  document.addEventListener('visibilitychange',later);
  root.addEventListener('storage',e=>{if(e.key?.endsWith('srs_settings_v1'))later();});
  root.addEventListener('pageshow',later);
  let lastDay=model.day();
  setInterval(()=>{if(lastDay!==model.day()){lastDay=model.day();later();}},60000);
  render();
}
root.MemoryHome={mount,invalidate(){}};
})(window);
