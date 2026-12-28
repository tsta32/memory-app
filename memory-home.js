(function(root){
'use strict';
const model=root.MemoryCivilization;
const el=id=>document.getElementById(id);
const units={
  ja:['마을 수비대','고대 궁병','가마쿠라 무사','아시가루','철포대','메이지 보병','항만 경비대','육군 보병','육상자위대','현대 보병'],
  en:['개척 민병대','식민지 민병대','대륙군','기병 정찰대','북군','연방 보병','원정군','미 육군','기계화보병','현대 보병']
};
const support={
  ja:['보급 수레','방패진','기마무사','기마 사무라이','화포','야포','기관총','97식 전차','74식 전차','10식 전차'],
  en:['보급 마차','군마','야포','기병','야포','개틀링포','경전차','M4 셔먼','M60','M1 에이브럼스']
};
const weapons={
  ja:['창','활','활','장창','화승총','소총','소총','소총','자동소총','돌격소총'],
  en:['수렵총','머스킷','머스킷','기병총','강선총','소총','볼트액션 소총','반자동 소총','자동소총','돌격소총']
};
function itemName(lang,t,slot){
  return t?[units[lang][t-1]+' 군복',weapons[lang][t-1],support[lang][t-1]][slot]+' · '+t+'단계':['기본 복장','훈련용 무기','지원 없음'][slot];
}
function decorate(setup,s){
  const index=(s.lang==='en'?10:0)+s.level-1;
  const tile=(s.level-1)%2*2+Number(s.lang==='en');
  setup.dataset.era=s.level;
  setup.dataset.period=['wood','wood','crest','crest','crest','steam','steam','steel','radio','digital'][s.level-1];
  setup.style.setProperty('--town','url(field-'+Math.floor((s.level-1)/2)+'.webp)');
  setup.style.setProperty('--town-x',tile%2*100+'%');
  setup.style.setProperty('--town-y',Math.floor(tile/2)*100+'%');
  setup.style.setProperty('--art','url(regalia-'+Math.floor(index/5)+'.webp)');
  setup.style.setProperty('--row',index%5*25+'%');
  el('tabSettings').textContent='설정';
}
function sprite(lang,t,kind,x,y,size,i){
  const frame=(lang==='en'?10:0)+t-1;
  return '<span class="unit '+kind+'" data-tier="'+t+'" style="left:'+x+'%;top:'+y+'%;width:'+size+'%;--delay:-'+i*.17+'s;--pos:'+frame%5*25+'% '+Math.floor(frame/5)*100/3+'%"></span>';
}
function formation(s){
  let html='';
  for(let i=0;i<s.party;i++){
    const [uniform,weapon,vehicle]=s.gear.slice(i*3,i*3+3).map(model.top);
    const size=Math.min(24/s.party+2,s.strength<=4?17:s.strength<=6?13:10);
    const center=(i+.5)*100/s.party;
    if(vehicle)html+=sprite(s.lang,vehicle,'support',center,65,Math.min(28,78/s.party),i);
    for(let n=0;n<s.strength;n++){
      const column=n%2,row=Math.floor(n/2);
      const offset=(column-.5)*size*1.24+(row-(s.strength/2-1)/2)*1.6;
      const y=(vehicle?80:72)+row*(vehicle?16:23)/Math.max(1,s.strength/2-1)-column*1.3;
      html+=sprite(s.lang,weapon||uniform||1,'trooper',center+offset,y,size,i*2+n);
    }
  }
  return html;
}
function mount(record){
  if(!model||!el('quizPane')||!el('setupScreen'))return;
  const setup=el('setupScreen'),panel=el('quizPane'),heading=setup.querySelector('h1').parentNode;
  const scene=document.createElement('section');
  scene.id='memoryLandscape';
  scene.innerHTML=`<div class="sky"></div><div class="weather"></div>
    <button type="button" id="village"><span class="party"></span><span id="townName"></span><span id="troopCount"></span></button>
    <div class="drawer"><div class="today"><strong>오늘의 학습</strong><span id="todayCount"></span></div><div class="gauge"></div><button id="summary" type="button" aria-controls="quizPane"></button>
    <div class="launch"><button type="button" id="launchMain"></button><button type="button" id="launchWord">단어시험</button></div></div>`;
  const dialog=document.createElement('dialog');
  dialog.id='townDetails';
  dialog.setAttribute('aria-label','문명 현황');
  dialog.innerHTML='<form method="dialog"><button>닫기</button></form><article></article>';
  document.body.append(dialog);
  setup.insertBefore(scene,panel);
  // Keep the native exam control (with its existing handler) in the first viewport.
  const word=el('startWordBtn'),alternate=el('launchWord');
  word.before(alternate);
  scene.querySelector('.launch').append(word);
  alternate.textContent='설정한 범위로 단어시험 시작';
  if(!document.documentElement.dataset.studyLanguage)document.documentElement.dataset.studyLanguage='en';
  heading.classList.add('memoryBrand');
  const lang=()=>document.documentElement.dataset.studyLanguage==='ja'?'ja':'en';
  let current;
  function details(){
    const s=current;
    const lines=s.gear.map((stack,i)=>{
      const tier=model.top(stack);
      const name=itemName(s.lang,tier,i%3);
      return name+(stack.length>1?' (보관 '+(stack.length-1)+')':'');
    });
    dialog.querySelector('article').innerHTML=`<h2>Lv.${s.level} · ${s.name}</h2>
      <p>${s.streak}일 연속 · ${s.streak>=3?'번영 +10%':s.streak===2?'평상':s.total?'침체':'시작'} · ${s.party}개 부대 활동</p><p>최근 7일 ${s.week}문제 · 충원율 ${s.strength*10}% · 병력 ${s.party*s.strength}명</p>
      <h3>마을 발전 · ${s.progress}/9</h3>
      <p>${s.level===10?'최종 시대':'다음 시대 · '+model.country[s.lang][s.level]}<br>세 부대가 현 시대 장비 3종을 갖추면 발전해요. 하루 30문제는 표시용 목표예요.</p>
      <h3>${model.value(s.cash)} 보유</h3>
      <p>오늘 +${model.value(s.income)} · 내일 임대료 ${model.value(s.fee)}<br>다음 장비 ${model.value(model.prices[s.level])} · 현 시대 ${s.progress}/9</p>
      <p>첫 풀이로 매일 한 부대씩 합류해요. 문제당 부대 수만큼 벌고 다음 접속일에 유지비를 남겨 장비를 보급해요. 최근 7일간 1·50·100·200·350문제마다 부대당 2명씩 늘어요.</p>
      ${s.log.length?'<h3>오늘의 정산</h3>'+s.log.join('<br>'):''}
      ${['보병','화력지원','기동'].map((name,i)=>'<h3>'+(i+1)+'부대 · '+name+' · '+(i<s.party?s.strength+'명':'대기')+'</h3>'+lines.slice(i*3,i*3+3).join('<br>')).join('')}
      <h3>최고 Lv.${s.high} · 도감 ${s.catalog.size}/90</h3>
      ${model.country[s.lang].map((name,i)=>'<div>'+(s.level===i+1?'▶ ':'')+(i+1)+'. '+name+' · '+[...s.catalog].filter(k=>k.startsWith((i+1)+':')).length+'/9</div>').join('')}`;
    dialog.showModal();
  }
  el('village').onclick=details;
  function summary(){
    const ja=lang()==='ja',mode=el(ja?'jpStudyMode':'enStudyMode'),order=el(ja?'japaneseOrder':'englishOrder');
    const count=el(ja?'japaneseCount':'customCountInput').value;
    el('summary').textContent=count+'문제 · '+mode.selectedOptions[0].textContent.split(' ·')[0]+' · '+order.selectedOptions[0].textContent+'  ⌃';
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
    const s=current=model.replay(data,l),t=s.level;
    decorate(setup,s);
    banner.firstElementChild.textContent='Lv.'+t+'  ·  '+s.name;
    tabTitle();
    const hour=(new Date().getUTCHours()+9)%24;
    setup.dataset.night=hour<6||hour>=19?'yes':'no';
    setup.dataset.mood=s.streak>=3?'festival':s.streak===1&&s.total>s.answers?'storm':'calm';
    scene.querySelector('.party').innerHTML=formation(s);
    el('village').setAttribute('aria-label','문명 현황 · '+s.name+' · '+model.value(s.cash));
    el('todayCount').textContent=s.answers+' / 30';
    scene.style.setProperty('--completed',Math.min(100,s.answers*100/30)+'%');
    el('townName').innerHTML='<b>'+String(t).padStart(2,'0')+'</b> '+s.name+
      '<small>'+s.streak+'일 연속　·　'+model.value(s.cash)+(s.streak>=3?'　+10%':'')+'</small>';
    el('troopCount').textContent=s.party?s.party+'개 부대 · '+s.party*s.strength+'명　›':'첫 풀이로 부대 소집　›';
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
