(function(root){
'use strict';
const model=root.MemoryCivilization;
const el=id=>document.getElementById(id);
const outfit={
  ja:['일꾼','어부','농부','무사','성하 경비대','상인','기관사','정비사','기술자','회사원','로봇 조종사'],
  en:['개척민','사냥꾼','목장주','독립군','서부 보안관','기관사','공장장','정비사','뱅커','개발자','우주인']
};
function role(lang,t,i){
  if(t===4)return (lang==='ja'?['낭인','닌자','사무라이']:['카우보이','보안관','추적자'])[i];
  return outfit[lang][t];
}
// The neck is 144px from the top of each 480×768 cell. Clip both layers
// around the face to keep trailing fabric and raised arms with the coat.
const frames={
  ja:[0,6,7,8,[1,2,8],9,10,11,18,19,20],
  en:[3,12,13,14,[4,23,12],15,16,17,5,21,22]
};
// Cuts are measured in the source cell. Keep the hand tipping the hat and
// the blade on the shoulder with the pose when swapping headwear.
function seam(id,head){
  const lines={
    0:[[103,245],[130,197],[202,154],[226,151],[258,152],[282,125]],
    1:[[62,238],[90,201],[163,168],[202,151],[226,151],[258,141],[282,132],[317,122]],
    4:[[157,104],[190,129],[216,145],[247,148],[277,143],[297,117],[315,100],[302,74],[306,56]],
    6:[[110,225],[160,163],[210,155],[257,152],[296,143],[358,134]],
    7:[[129,197],[170,163],[209,151],[262,150],[288,134]],
    8:[[121,198],[147,156],[191,141],[205,141],[257,152],[306,151]],
    12:[[72,128],[155,127],[204,143],[258,149],[286,132]]
  };
  const path=lines[id]||[[139,101],[182,127],[208,142],[226,148],[260,148],[289,132]];
  const top=head?0:100,edge=x=>head?x+1:x;
  const points=[[0,path[0][1]],...path,[480,path.at(-1)[1]]];
  return 'polygon(0 '+top+'%,'+points.map(([x,y])=>x/4.8+'% '+edge(y)/7.68+'%').join(',')+',100% '+top+'%)';
}
function layer(id,head,mixed){
  const clip=mixed?';clip-path:'+seam(id,head):'';
  return '<span class="crew-part" data-frame="'+id+'" style="background-image:url(ink-'+Math.floor(id/6)+'.webp);background-position:'+id%3*50+'% '+(id%6>=3?100:0)+'%'+clip+'"></span>';
}
const grips=[[118,379],[135,362],[125,381],[159,387],[119,408],[165,336],
  [156,401],[143,394],[142,390],[153,381],[163,380],[135,385],
  [160,410],[168,401],[162,398],[163,403],[159,405],[167,408],
  [169,391],[173,391],[170,390],[178,404],[177,406],[163,402]];
function item(t,jp,body){
  if(!t)return '';
  const [x,y]=grips[body];
  const sword=jp&&(t===3||t===4)||t===10;
  let art;
  if(body===1&&t===4){
    // The ronin carries the scabbard on his shoulder. Add a braided tassel.
    return '<svg class="crew-item" viewBox="0 0 480 768"><path d="M403 137Q434 178 412 211" fill="none" stroke="#26131b" stroke-width="5"/><path fill="#b91418" stroke="#26131b" stroke-width="3" d="M412 194L400 236L419 231Z"/><circle cx="404" cy="138" r="7" fill="#e8b951"/></svg>';
  }
  if(sword){
    art='<path fill="'+(t===10?'#63ddea':'#d8e1e5')+'" d="M-8 12H9Q8 169 -26 232Q-10 137 -8 12Z"/><path fill="none" stroke="#fff" stroke-width="3" d="M-2 22Q-2 135 -21 214"/><path fill="#332036" d="M-7 -52H7V11H-7Z"/><path fill="#dfa549" d="M-25 6Q0 -2 25 6V14H-25ZM-9 -56H9V-48H-9Z"/>';
  }else if(t<3){
    art='<path fill="#985330" d="M-5 -158H6V122H-5Z"/><path fill="#e1aa62" d="M-6 -124H7V-103H-6Z"/>'+
      (jp&&t===1?'<path fill="none" stroke="#392421" stroke-width="3" d="M0 -156L-45 49q0 24 -9 0"/>':
      '<path fill="#9ba7b0" d="M-55 -155H17V-136Q-25 -142 -41 -104L-66 -110Z"/><path fill="#ece2cd" d="M-55 -155L-66 -110L-57 -108L-47 -155Z"/>');
  }else if(t<5){
    art='<path fill="#844728" d="M-12 -8L9 -5Q19 22 5 28L-5 23Z"/><path fill="#777883" d="M-94 -15H-90V-20H-84V-15H-36L-32 -21H-12L-4 -16H6V-2H-39V-6H-94Z"/><path fill="#d8a95a" d="M-37 -16H-18V-3H-37Z"/><path d="M-86 -11H-43M-26 -14V-6M-24 0Q-21 19 -9 9"/>';
  }else if(t===7||jp&&t===8){
    art='<path fill="#a0bbd5" d="M-9 75V-51Q-49 -75 -13 -102V-76H13V-102Q49 -75 9 -51V75Z"/><path stroke="#eae0cf" d="M-2 -46V66"/>';
  }else{
    art='<path fill="none" stroke-width="10" d="M-23 30V4H21V30"/><rect x="-68" y="24" width="136" height="99" rx="7" fill="'+(t===9?'#344262':'#81442b')+'"/><path fill="#ae6940" d="M-68 28H68V56L0 68L-68 56Z"/><path fill="#ffd578" d="M-10 55H10V76H-10Z"/><path d="M-54 33V118M54 33V118"/>';
  }
  return '<svg viewBox="0 0 480 768" class="crew-item"><g stroke="#1d131a" stroke-width="4" stroke-linejoin="round" transform="translate('+x+' '+y+') rotate('+(sword?22:t<=2||t===7?-12:t===3||t===4?-54:0)+')">'+art+'</g></svg>';
}
function hero(s,i,position){
  const [coat,cap,tool]=s.gear.slice(i*3,i*3+3).map(model.top);
  const frame=t=>t===4?frames[s.lang][t][i]:frames[s.lang][t];
  const body=frame(coat),head=frame(cap);
  const resting=!s.party&&s.total?' resting':'';
  return '<span class="crew crew-'+i+' place-'+position+resting+(head===body?'':' mixed')+'" data-person="'+i+'" aria-hidden="true">'+
    layer(head,true,head!==body)+layer(body,false,head!==body)+item(tool,s.lang==='ja',body)+'</span>';
}
const symbols={
  tabQuiz:'M12 6Q7 2 2 4V19Q7 17 12 21Q17 17 22 19V4Q17 2 12 6V21',
  tabAllCards:'M4 18L3 22L9 20A10 9 0 1 0 4 18ZM8 12H8.2M12 12H12.2M16 12H16.2',
  tabAllWords:'M2 19L8 4L14 19M4 14H12M22 19V11M22 14A4 4 0 1 0 22 16',
  tabAdd:'M6 3L22 7L18 21L2 17ZM10 2L23 5M5 13L19 16',
  tabSettings:'M10 2H14L15 5L18 4L21 7L20 10L23 11V14L20 15L21 18L18 21L15 20L14 23H10L9 20L6 21L3 18L4 15L1 14V11L4 10L3 7L6 4L9 5ZM16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12'
};
function decorate(s){
  const modern=s.level>=6;
  for(const [id,shape] of Object.entries(symbols)){
    const btn=el(id);
    let d=shape;
    if(modern&&id==='tabQuiz')d='M2 4H22V17H2ZM8 21H16M12 17V21M10 8L15 11L10 14Z';
    if(s.lang==='ja'&&id==='tabAllWords')d='M12 2V5M3 9V5H21V9M7 10H17L12 14V22H8M3 15H21';
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-linejoin="round" stroke-linecap="round" stroke-width="'+(modern?1.8:1.55)+'"><path d="'+d+'"/></svg>';
    btn.style.setProperty('--glyph','url("data:image/svg+xml,'+encodeURIComponent(svg)+'")');
    btn.style.setProperty('--angle',(s.level-4)*1.5+'deg');
    if(id==='tabSettings')btn.textContent='설정';
    btn.setAttribute('aria-label',btn.textContent.trim());
  }
}
function mount(record){
  if(!model||!el('quizPane')||!el('setupScreen'))return;
  const setup=el('setupScreen'),panel=el('quizPane'),heading=setup.querySelector('h1').parentNode;
  const scene=document.createElement('section');
  scene.id='memoryLandscape';
  scene.innerHTML=`<div class="sky"></div><div class="weather"></div>
    <div class="today"><strong>오늘의 학습</strong><span id="todayCount"></span></div>
    <button type="button" id="village"><span class="party"></span><span id="townName"></span></button>
    <div class="drawer"><button id="summary" type="button" aria-controls="quizPane"></button>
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
      const name=tier?role(s.lang,tier,Math.floor(i/3))+' '+model.slots[i%3]:['평상복','모자 없음','빈손'][i%3];
      return name+(stack.length>1?' (보관 '+(stack.length-1)+')':'');
    });
    dialog.querySelector('article').innerHTML=`<h2>Lv.${s.level} · ${s.name}</h2>
      <p>${s.streak}일 연속 · ${s.streak>=3?'번영 +10%':s.streak===2?'평상':s.total?'침체':'시작'} · ${s.party}명 활동</p>
      <h3>${model.value(s.cash)} 보유</h3>
      <p>오늘 +${model.value(s.income)} · 내일 임대료 ${model.value(s.fee)}<br>다음 장비 ${model.value(model.prices[s.level])} · 현 시대 ${s.progress}/9</p>
      <p>매일 첫 풀이에 한 명씩 합류해요. 정답과 오답 모두 인원수만큼 벌어요. 다음 접속일에는 임대료를 남겨 두고 자동으로 쇼핑해요.</p>
      ${s.log.length?'<h3>오늘의 정산</h3>'+s.log.join('<br>'):''}
      ${[0,1,2].map(i=>'<h3>'+(i+1)+'번 · '+(i<s.party?'<button type="button" data-lead="'+i+'">대표로 보기</button>':'휴식 중')+'</h3>'+lines.slice(i*3,i*3+3).join(' · ')).join('')}
      <h3>최고 Lv.${s.high} · 도감 ${s.catalog.size}/90</h3>
      ${model.country[s.lang].map((name,i)=>'<div>'+(s.level===i+1?'▶ ':'')+(i+1)+'. '+name+' · '+[...s.catalog].filter(k=>k.startsWith((i+1)+':')).length+'/9</div>').join('')}`;
    dialog.showModal();
  }
  const leaders={ja:0,en:0};
  function paintParty(s){
    const lead=leaders[s.lang]<s.party?leaders[s.lang]:0;
    const party=scene.querySelector('.party');
    party.innerHTML=Array.from({length:s.party||1},(_,i)=>hero(s,i,(i-lead+s.party)%Math.max(1,s.party))).join('');
    el('village').setAttribute('aria-label','문명 현황 · '+s.name+' · '+model.value(s.cash));
  }
  el('village').onclick=e=>{
    const person=e.target.closest('.crew');
    if(!person||person.classList.contains('place-0'))return details();
    leaders[current.lang]=Number(person.dataset.person);
    paintParty(current);
  };
  dialog.querySelector('article').onclick=e=>{
    const button=e.target.closest('[data-lead]');
    if(button){
      leaders[current.lang]=Number(button.dataset.lead);
      paintParty(current);
      dialog.close();
    }
  };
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
    banner.lastElementChild.textContent=setup.querySelector('.main-tab.active')?.textContent.trim()||'';
  }
  new MutationObserver(tabTitle).observe(setup.querySelector('.main-tabs'),{attributes:true,attributeFilter:['class'],childList:true,subtree:true});
  back.onclick=()=>{window.scrollTo(0,0);};
  setup.querySelector('.main-tabs').addEventListener('click',back.onclick);
  function render(){
    if(setup.style.display==='none'||!panel.classList.contains('active')||document.hidden||root.memoryStudySession?.isActive())return;
    const l=lang(),j=l==='ja';
    record(l,false);
    let data;
    try{data=JSON.parse(localStorage.getItem('srs_settings_v1')||'{}');}catch{return;}
    if(!data||typeof data!=='object')return;
    const s=current=model.replay(data,l),t=s.level;
    const special=t===4||t===(j?9:8);

    const tile=special?Number(t!==4)+(j?0:2):[1,2,3,5,6,7,j?8:9,10].indexOf(t)+(j?0:8);
    const sheet=special?4:Math.floor(tile/4);
    setup.style.setProperty('--town','url(scene-'+sheet+'.webp)');
    setup.style.setProperty('--town-x',tile%2*100+'%');
    setup.style.setProperty('--town-y',Math.floor(tile/2)%2*100+'%');
    banner.firstElementChild.textContent='Lv.'+t+'  ·  '+s.name;
    tabTitle();
    const hour=(new Date().getUTCHours()+9)%24;
    setup.dataset.night=hour<6||hour>=19?'yes':'no';
    setup.dataset.mood=s.streak>=3?'festival':s.streak===1&&s.total>s.answers?'storm':'calm';
    paintParty(s);
    el('todayCount').textContent='오늘 '+s.answers+'문제 · '+s.streak+'일 연속'+(s.streak>=3?' +10%':'');
    el('townName').textContent='Lv.'+t+' '+s.name+'  ·  '+model.value(s.cash)+'  ›';
    decorate(s);summary();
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
