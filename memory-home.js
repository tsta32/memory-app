(function(root){
'use strict';
const model=root.MemoryCivilization;
const el=id=>document.getElementById(id);
function mount(record){
  if(!model||!el('quizPane')||!el('setupScreen'))return;
  const setup=el('setupScreen'),panel=el('quizPane'),heading=setup.querySelector('h1').parentNode;
  const scene=document.createElement('section');
  scene.id='memoryLandscape';
  scene.innerHTML=`<div class="drawer"><div class="today"><strong>오늘의 학습</strong><span id="todayCount"></span></div><div class="gauge"></div>
    <div class="weekTitle">최근 7일<span id="weekTotal"></span></div><div id="studyWeek"></div><button id="summary" type="button" aria-controls="quizPane"></button>
    <div class="launch"><button type="button" id="launchMain"></button><button type="button" id="launchWord">단어시험</button></div></div>`;
  setup.insertBefore(scene,panel);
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
  // Keep the native exam control (with its existing handler) in the first viewport.
  const word=el('startWordBtn'),alternate=el('launchWord');
  word.before(alternate);
  scene.querySelector('.launch').append(word);
  alternate.textContent='설정한 범위로 단어시험 시작';
  if(!document.documentElement.dataset.studyLanguage)document.documentElement.dataset.studyLanguage='en';
  heading.classList.add('memoryBrand');
  const lang=()=>document.documentElement.dataset.studyLanguage==='ja'?'ja':'en';
  function summary(){
    const ja=lang()==='ja',mode=el(ja?'jpStudyMode':'enStudyMode'),order=el(ja?'japaneseOrder':'englishOrder');
    const count=el(ja?'japaneseCount':'customCountInput').value;
    el('summary').textContent=count+'문제 · '+mode.selectedOptions[0].textContent.split(' ·')[0]+' · '+order.selectedOptions[0].textContent+'  ⌄';
    el('launchMain').textContent=ja?'표현시험 시작 →':'문장시험 시작 →';
    alternate.hidden=ja||word.hidden;
  }
  function showOptions(){
    panel.scrollIntoView({block:'start'});
  }
  el('summary').onclick=showOptions;
  el('launchMain').onclick=()=>{
    const btn=el(lang()==='ja'?'startJapanese':'startBtn');
    if(btn.disabled)showOptions();else btn.click();
  };
  el('launchWord').onclick=()=>el('startWordBtn').disabled?showOptions():el('startWordBtn').click();
  panel.addEventListener('input',summary);
  panel.addEventListener('change',summary);
  let y;
  scene.querySelector('.drawer').addEventListener('touchstart',e=>{y=e.touches[0].clientY;},{passive:true});
  scene.querySelector('.drawer').addEventListener('touchend',e=>{if(y-e.changedTouches[0].clientY>42)showOptions();},{passive:true});
  const back=document.createElement('button');
  back.type='button';back.id='backToTown';back.textContent='↑ 학습 홈';
  setup.insertBefore(back,panel);
  setup.append(el('urgencyDetails'));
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
  back.onclick=()=>{window.scrollTo(0,0);};
  setup.querySelector('.main-tabs').addEventListener('click',back.onclick);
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
      return '<div aria-label="'+label+' '+n+'문제"><b>'+n+'</b><i style="height:'+Math.max(2,34*n/peak)+'px"></i>'+label+'</div>';
    }).join('');
    el('tabSettings').textContent='설정';
    banner.firstElementChild.textContent=l==='ja'?'일본어':'영어';
    tabTitle();
    el('todayCount').textContent=answers+' / 30';
    scene.style.setProperty('--completed',Math.min(100,answers*100/30)+'%');
    summary();
    setup.classList.add('memoryReady');
  }
  let timer;
  const later=root.MemoryHome.invalidate=()=>{clearTimeout(timer);timer=setTimeout(render,0);};
  new MutationObserver(later).observe(document.documentElement,{attributes:true,attributeFilter:['data-study-language']});
  let display=setup.style.display;
  const observer=new MutationObserver(changes=>{
    if(changes.some(change=>change.target!==setup)||display!==setup.style.display){
      display=setup.style.display;later();
    }
  });
  observer.observe(setup,{attributes:true,attributeFilter:['style']});
  observer.observe(panel,{attributes:true,attributeFilter:['class']});
  observer.observe(el('startWordBtn'),{attributes:true,attributeFilter:['hidden']});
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
