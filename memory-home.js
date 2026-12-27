(function(root){
'use strict';
const model=root.MemoryCivilization;
const el=id=>document.getElementById(id);
const outfit={
  ja:['일꾼','어부','농부','무사','성하 경비대','상인','기관사','정비사','기술자','회사원','로봇 조종사'],
  en:['개척민','사냥꾼','목장주','독립군','서부 보안관','기관사','공장장','정비사','뱅커','개발자','우주인']
};
function role(lang,t,i){
  if(t===4)return (lang==='ja'?['닌자','낭인','사무라이']:['카우보이','보안관','추적자'])[i];
  return outfit[lang][t];
}
// Six cells per atlas. A shared neckline splits each 480x640 cell in half.
// Each equipment slot still reads its own stack, including after a downgrade.
const frames={
  ja:[0,6,7,8,[2,8,1],9,10,11,18,19,20],
  en:[3,12,13,14,[4,23,4],15,16,17,5,21,22]
};
const soles=[252,250,242,271,280,271,288,291,290,319,319,317,290,290,290,290,290,290,270,270,270,318,288,316];
function layer(id,head){
  const row=(id%6>=3?2:0)+(head?0:1);
  return '<span class="crew-part" data-frame="'+id+'" style="background-image:url(crew-'+Math.floor(id/6)+'.webp);background-position:'+id%3*50+'% '+row*100/3+'%"></span>';
}
// Small equipment sprites are drawn over the glove. The coordinates below
// use a 60x80 pixel grid and are independent of screen pixel density.
function item(t,jp,body){
  if(!t)return '';
  const hands=[[18,54],[15,52],[16,54],[18,55],[20,53],[16,56]];
  const [x,y]=hands[body]||[body===20?16:18,59];
  let art;
  if(t===1||t===2){
    art='<path fill="#ab6238" d="M-2 16V-21H1V16Z"/><path fill="#ffdc8a" d="M-2 -17V-21H1V-17Z"/>'+
      (t===1&&jp?'<path fill="none" stroke="#fff4cd" d="M-1 -21H-5V-5H-7V-7"/>':
      '<path fill="#bac8df" d="M-9 -22H3V-19H-3V-15H-9Z"/><path fill="#fff6e1" stroke="none" d="M-8 -17H-4V-16H-8Z"/>');
  }else if(t===10||jp&&(t===3||t===4)){
    art='<path fill="'+(t===10?'#4bfaff':'#bbcbea')+'" d="M-1 1H2V18L-1 22Z"/><path stroke="none" fill="white" d="M0 3H1V19H0Z"/><path fill="#623251" d="M-1 -8H2V1H-1Z"/><path fill="#ffcd51" d="M-4 0H5V2H-4ZM-1 -9H2V-7H-1Z"/>';
  }else if(t===3||t===4){
    art='<path fill="#65392e" d="M-3 -3H1V4H-3Z"/><path fill="#8892a9" d="M-12 -5H1V-1H-4V-2H-12Z"/><path stroke="none" fill="white" d="M-11 -4H-3V-3H-11Z"/><path fill="#ffd373" d="M-5 -4H-2V-1H-5Z"/>';
  }else if(t===7||jp&&t===8){
    art='<path fill="#a0bbd5" d="M-2 9V-7L-5 -10V-14L-2 -17V-12H2V-17L5 -14V-10L2 -7V9Z"/><path stroke="white" d="M-1 -7V7"/>';
  }else{
    art='<path fill="none" stroke-width="2" d="M-4 5V1H3V5"/><path fill="'+(t===9?'#384d83':t===8?'#88412b':'#99562c')+'" d="M-10 4H8V16H-10Z"/><path fill="#eda754" d="M-9 6H7V8H-9Z"/><path fill="#ffdf83" d="M-3 7H1V10H-3Z"/>';
  }
  const angle=t===10||jp&&(t===3||t===4)?34:t<=2||t===7?-13:0;
  return '<svg viewBox="0 0 60 80" class="crew-item" shape-rendering="crispEdges"><g stroke="#23152d" transform="translate('+x+' '+y+') rotate('+angle+')">'+art+'</g></svg>';
}
function hero(s,i){
  const [coat,cap,tool]=s.gear.slice(i*3,i*3+3).map(model.top);
  const frame=t=>t===4?frames[s.lang][t][i]:frames[s.lang][t];
  const body=frame(coat),head=frame(cap);
  const resting=!s.party&&s.total?' resting':'';
  return '<span class="crew crew-'+i+resting+'" aria-hidden="true" style="--foot:'+((320-soles[body])*100/640)+'%">'+
    layer(head,true)+layer(body,false)+item(tool,s.lang==='ja',body)+'</span>';
}
const badges={
 ja:['🌊','🌾','⛩️','🏯','🏮','🚂','🚗','📺','🗼','🚄'],
 en:['🪵','🐎','🦅','🤠','🚂','🏭','🚙','🗽','💻','🚀']
};
function decorate(s){
  const t=s.level,j=s.lang==='ja',modern=t>=6;
  const tint=['#9d623c','#498231','#c52d32','#213c85','#d03933','#30617a','#c85422','#477caa','#875bb3','#018b89'][t-1];
  const names={tabQuiz:badges[s.lang][t-1],tabAllCards:modern?'⌨️':'📜',tabAllWords:j?'字':'Aa',tabAdd:j?'●':'★',tabSettings:modern?'⚙':'✿'};
  for(const [id,glyph] of Object.entries(names)){
    const btn=el(id);
    btn.dataset.symbol=glyph;
    btn.style.setProperty('--tint',tint);
    btn.style.setProperty('--turn',(t-5)*2+'deg');
    btn.dataset.style=modern?'modern':'classic';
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
      ${[0,1,2].map(i=>'<h3>'+(i+1)+'번 · '+(i<s.party?'활동 중':'휴식 중')+'</h3>'+lines.slice(i*3,i*3+3).join(' · ')).join('')}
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
    setup.style.setProperty('--town','url(town-'+sheet+'.webp)');
    setup.style.setProperty('--town-x',tile%2*100+'%');
    setup.style.setProperty('--town-y',Math.floor(tile/2)%2*100+'%');
    banner.firstElementChild.textContent='Lv.'+t+'  ·  '+s.name;
    tabTitle();
    const hour=(new Date().getUTCHours()+9)%24;
    setup.dataset.night=hour<6||hour>=19?'yes':'no';
    setup.dataset.mood=s.streak>=3?'festival':s.streak===1&&s.total>s.answers?'storm':'calm';
    scene.querySelector('.party').innerHTML=Array.from({length:s.party||1},(_,i)=>hero(s,i)).join('');
    el('todayCount').textContent='오늘 '+s.answers+'문제'+(s.streak>=3?'  ✦ +10%':'');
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
