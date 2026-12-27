(function(root){
'use strict';
const model=root.MemoryCivilization;
const el=id=>document.getElementById(id);
const ink='#151935',gold='#ffcc44';
const path=(d,c=ink)=>'<path d="'+d+'" fill="'+c+'"/>';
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
  const shade=jp?'#151931':'#502837',light=jp?'#716996':'#ffb568';
  const P=(d,fill,stroke=ink,width=3)=>`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
  const oval=(x,y,w,r,color)=>`<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${r}" fill="${color}"/>`;
  const hat=cap===10?P('M14 65Q9 9 61 9T110 65L97 74V48Q59 33 25 48V74Z','#eaf7ff')+P('M23 42Q60 25 100 42L95 31Q60 15 28 31Z','#65d5ef'):
    cap===1||cap===2||cap===4&&(!jp||i===1)?
      (jp?P('M5 53L60 13L118 53Q64 38 5 53Z',cap===4?'#d84040':'#edb654')+P('M38 43L60 17L84 44M60 21V41','none','#874331',2):
      P('M23 44L30 15Q40 9 57 17Q83 7 90 16L98 45Z','#b06a34')+P('M24 33Q59 41 96 33L99 45H22Z',h)+P('M4 34Q66 58 118 33Q119 63 62 53Q5 60 4 34Z','#e2a04c')+P('M61 33L68 40L61 47L54 40Z',gold)) :
    jp&&(cap===3||cap===4&&!ninja)?P('M10 68L18 37Q58 -8 103 35L113 69L97 60L91 46H31L25 62Z',h)+P('M23 9Q59 53 99 8Q88 38 61 45Q31 36 23 9Z',gold):
    cap?P('M16 49Q15 13 58 14T106 49Z',h)+P('M24 41Q49 34 98 40L112 49Q95 56 24 46Z',ninja?'#cbd8df':h)+oval(61,31,6,6,gold):'';
  const held=!tool?'':tool<=2?P('M97 142L111 71L116 73L103 144Z','#b46c37')+
    P(jp?'M94 77L127 82L128 74L97 68Z':'M99 63L126 70L125 87L96 76Z','#ebca82'):
    tool===10||tool<5&&jp?P('M102 111L118 44L125 33Q127 65 110 114Z',tool===10?'#68fff8':'#f8ffff')+
    P('M96 102L118 108L116 114L94 108Z',gold)+P('M103 111L96 138','none',ink,7):
    tool<5?P('M97 126L104 87H123V96H112L107 127Z','#8396b5'):
    tool===7?P('M97 136L105 93Q92 84 106 70L107 83L116 85L122 73Q132 92 113 96L105 139Z','#b8d3eb'):
    P('M92 130V120H106V130M80 128H123V155H80Z',cloth(tool))+P('M80 137L101 142L123 137','none',gold);
  const face=[-1,1].map(side=>{
    const x=61+side*18;
    return oval(x+side*6,80,7,3,'#df655570')+P(`M${x-6} 58l12 ${-side*2}`,'none',shade,3)+
      (!s.party&&s.total?P(`M${x-6} 70q6 6 12 0`,'none'):
      oval(x,70,5.6,9,ink)+oval(x,74,3.3,3.6,jp?'#896348':'#4d8db8')+oval(x-1,66,2.3,2.6,'white'));
  }).join('');
  const boots=[0,1].map(n=>`<g transform="${n?'translate(122 0) scale(-1 1)':''}">`+
    P('M33 128H60L56 152H34Z','#485574')+P('M33 142L56 144V160H22Q19 150 32 148Z','#763f2b')+
    P('M36 148L48 149M23 156H54','none','#e8a864',2)+'</g>').join('');
  return '<svg viewBox="0 0 130 168" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+
    oval(62,159,57,7,'#10183866')+boots+
    P('M37 89Q17 93 15 119L31 125L36 116L31 137Q61 142 91 137L86 115L92 124L109 118Q103 92 85 89Z',c)+
    path('M38 99L48 122H82L87 104L85 123H35Z','#19184033')+
    P(jp?'M37 94L61 117L84 94L72 94L61 104L48 94Z':'M35 92L61 116L87 92Z',jp?'#fff0c9':coat?accent:'#d54a38')+
    P('M34 120Q61 124 88 120L89 130Q61 133 33 130Z','#603338')+P('M54 121H69V131H54Z',gold,ink,2)+
    (coat?P('M40 109L45 104L50 109L45 115Z',gold,ink,1.6):P('M35 104L47 108L42 118L32 115Z','#886052','#f2d699',1.5))+
    P('M14 117Q11 132 23 132Q35 133 31 120Z',skin)+held+P('M91 119Q88 132 101 131Q113 130 107 116Z',skin)+
    P('M13 111L32 116L30 123L12 119ZM91 114L108 109L111 117L93 122Z',accent)+
    P('M22 60Q5 56 12 74Q16 81 25 79Q35 97 62 96Q89 96 98 78Q115 79 111 63Q108 58 100 60L93 38L32 37Z',skin)+
    path('M26 51L27 75Q21 86 58 94Q96 93 98 70Q86 97 47 87Q31 82 32 52Z','#9f3e3930')+
    face+P('M55 82Q61 88 67 81','none',shade,2.5)+
    P('M18 62L9 53L16 51Q10 30 35 24L29 18L49 21Q58 8 81 13L74 18Q105 18 108 45L114 43L103 65L97 70L90 47L94 56Q74 50 69 39Q66 51 47 55L51 44Q42 54 32 54L32 49L23 70Z',hair)+
    path('M21 43Q27 25 48 27L43 31L64 23Q49 36 37 37L39 33Z',light+'99')+
    path('M80 28Q95 28 99 41L90 35L92 40Z',light+'99')+
    hat+(ninja?P('M25 74Q62 81 97 74Q89 97 61 96Q32 95 25 74Z',h):'')+'</svg>';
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
