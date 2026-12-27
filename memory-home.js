(function(root){
'use strict';
const model=root.MemoryCivilization;
const el=id=>document.getElementById(id);
const ink='#151935',gold='#ffcc44';
const path=(d,c=ink)=>'<path d="'+d+'" fill="'+c+'"/>';
const box=(x,y,w,h,c=ink)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"/>';
const outfit={
  ja:['일꾼','어부','농부','무사','성하 경비대','상인','기관사','정비사','기술자','회사원','로봇 조종사'],
  en:['개척민','사냥꾼','목장주','독립군','서부 보안관','기관사','공장장','정비사','뱅커','개발자','우주인']
};
function role(lang,t,i){
  if(t===4)return (lang==='ja'?['닌자','낭인','사무라이']:['카우보이','보안관','추적자'])[i];
  return outfit[lang][t];
}
// Each paper doll has three independent equipment layers. Only tier and
// position select art, never raw learner input.
function hero(s,i){
  const jp=s.lang==='ja';
  const [coat,cap,tool]=s.gear.slice(3*i,3*i+3).map(model.top);
  const skin=(jp?['#ffc280','#ffdbab','#eba976']:['#da935d','#ffdab2','#a86542'])[i];
  const hair=(jp?['#292446','#423052','#343458']:['#853d27','#f4b744','#453042'])[i];
  function cloth(t){
    return ['#b49a76',jp?'#167eb3':'#bb573e','#6b9c44',jp?'#af2924':'#164398',
      (jp?['#33327b','#ed4545','#27355c']:['#93532e','#2361a9','#ad3f26'])[i],
      jp?'#247563':'#475782','#2f4a77','#ee8127',jp?'#369994':'#303d67','#5261ae','#8e4fdb'][t];
  }
  const c=cloth(coat),h=cloth(cap),accent=coat?['#ee4752',gold,'#65d5ef'][i]:'#ecd6aa';
  const ninja=jp&&cap===4&&i===0;
  let head='';
  if(cap===10)head=box(5,3,21,15)+box(6,4,19,13,'#c2ebff')+box(8,7,15,9,'#4268a6');
  else if(cap===1||cap===2||(!jp&&cap===4)||(jp&&cap===4&&i===1)){
    head=path(jp?'M2 12L15 3 29 12V14H2Z':'M2 10H7V4H22V10H29V14H2Z')+
      path(jp?'M5 12L15 5 26 12Z':'M4 11H9V6H20V11H27V13H4Z',cap===4&&jp?'#e63835':'#daa049')+box(11,10,8,2,h);
  }else if(jp&&(cap===3||cap===4&&!ninja)){
    head=path('M3 16L6 6H9V4H22V6H25L28 16H23V12H8V16Z')+box(8,7,15,4,h)+path('M5 1L12 7H18L25 1L22 7L17 10H13L8 7Z',gold);
  }else if(cap){
    head=box(5,5,20,7)+box(7,6,16,4,h)+box(12,7,6,3,ninja?'#dbe9ff':gold)+box(7,10,17,1,accent);
  }
  const held=!tool?'':tool<3?path('M26 31V13H27V31Z','#864626')+box(23,13,7,2,gold):
    tool===10?box(25,11,3,19)+box(26,10,2,15,'#39ffec'):
    tool<5?(jp?path('M24 29L27 10L30 7L28 24Z','#fef4db')+box(23,23,7,2,gold):box(24,18,6,4)+box(25,19,5,2,'#c6ccd8')+box(24,21,2,7)):
    tool===7?path('M24 15V20H30V15H28V18H26V15ZM26 20V31H28V20Z','#b0d6ef'):
    box(21,26,10,7)+box(22,27,8,5,cloth(tool))+box(25,27,2,2,gold);
  return '<svg viewBox="0 0 32 38" shape-rendering="crispEdges" aria-hidden="true">'+
    '<ellipse cx="16" cy="35" rx="14" ry="2" fill="#15244255"/>'+
    path('M8 18H22V20H25V23H27V29H23V34H25V36H16V31H14V36H5V33H7V29H3V23H5V20H8Z')+
    box(8,28,5,5,hair)+box(17,28,5,5,hair)+box(7,33,6,2,coat?c:skin)+box(17,33,6,2,coat?c:skin)+
    box(6,21,18,5,c)+box(8,24,14,6,c)+box(5,25,4,3,skin)+box(22,25,4,3,skin)+
    box(9,26,12,2)+box(14,26,3,2,accent)+path('M9 20H22L16 25H13Z',accent)+
    (coat>0?box(10,28,2,2,gold)+box(19,28,2,2,gold):box(9,22,3,3,'#765448'))+
    path('M4 17V9H6V6H9V4H21V6H24V9H26V17H24V20H21V22H9V20H6V17Z')+
    box(6,9,18,8,hair)+box(8,7,14,3,hair)+box(11,5,9,2,hair)+box(8,13,15,6,skin)+box(10,19,11,2,skin)+
    path('M8 13H13L10 16L15 13H18L21 15V12H8Z',hair)+head+
    (s.party?box(11,14,2,4)+box(19,14,2,4):box(10,16,4,1)+box(18,16,4,1))+
    (ninja?box(8,18,15,3,h):box(15,19,2,1,'#ae513b'))+held+'</svg>';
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
  panel.after(el('urgencyDetails'));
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
    const size=special?2:4;
    const tile=special?Number(t!==4)+(j?0:2):[1,2,3,5,6,7,j?8:9,10].indexOf(t)+(j?0:8);
    const sky=scene.querySelector('.sky');
    sky.style.backgroundImage='url('+(special?'coast':'eras')+'.webp)';
    sky.style.backgroundSize=size*100+'% '+size*100+'%';
    sky.style.backgroundPosition=(tile%size*100/(size-1))+'% '+(Math.floor(tile/size)*100/(size-1))+'%';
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
  const observer=new MutationObserver(later);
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
