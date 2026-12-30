import {unassigned,excess,regional,subordinate,profile,divisionPlans,demand,independent,divisions,slot,leader,field,concept,plans,estimate,title} from './organization.mjs'
import {assignRegion,setDivisionStatus,joinDivision,raise,stance,entrench,modifiers,doctrines,relocate,itinerary,leg,cancel} from './engine.mjs'
import {capital,roads,role,zones,routes} from './atlas.mjs'
import {arms,templates,fill,full,sum,missing,allocate,refit,strength} from './forces.mjs'
import {forecast,growthFor,share,defender,headquarters} from './engine.mjs'
import {appointment,brief,readiness,transferHours,transfer,formations} from './briefing.mjs'
let political=true,cityOpen=false,listing=false,rows
import {officerName,names,towns,fronts,grades,changeGrade,traits,types,phases,activity,start,advance,hour,day,adjacent,relation,diplomacy,order,exchange,spend} from './engine.mjs'
import {commit,backup,unpack} from './save.mjs'
import {draw,stations} from './map.mjs'
const root=document.createElement('div').attachShadow({mode:'open'})
document.body.append(root.host)
root.innerHTML='<link rel="stylesheet" href="strategy/game.css"><dialog aria-label="대전략"><main></main></dialog>'
const modal=root.querySelector('dialog'),main=root.querySelector('main')
let g=null,rev=0,busy=false,page=0,city=0,front=0,filter=0,zoom=false,handlers=[]
const counts=()=>activity(localStorage.getItem('srs_settings_v1'))
const message=s=>{const note=root.querySelector('#note');if(note){note.textContent=s;modal.scrollTop=0}else alert(s)}
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const button=(s,f,cls='',attr='')=>'<button '+attr+' class="'+cls+'" data-id="'+(handlers.push(f)-1)+'">'+s+'</button>'
const select=(list,i,f)=>'<select aria-label="선택" data-change="'+(handlers.push(f)-1)+'">'+list.map((x,j)=>'<option '+(i===j?'selected':'')+'>'+x+'</option>').join('')+'</select>'
main.onclick=e=>{const b=e.target.closest('[data-id]');if(b&&!busy)handlers[b.dataset.id]()}
main.onchange=e=>{if(e.target.dataset.change&&!busy)handlers[e.target.dataset.change](e.target.selectedIndex)}
const country=()=>g.countries[g.player]
const officerLabel=h=>officerName(g.player,h.id)+' '+grades[h.grade]
const counsel={
 '권역 지휘':'같은 권역을 고른 군단은 한 사령관의 지휘를 받습니다. 보직 교환으로 사령관을 바꿀 수 있습니다. 독립군단은 두 개까지 추가 부담이 없으며 세 번째부터 물자가 25% 더 필요합니다. 예비대는 제외합니다.',
 '재량권':'공세 확대는 기회를 늘리지만 권력욕이 높은 지휘관은 손실을 감수하기 쉽습니다. 엄격한 책임은 공세를 신중하게 만듭니다. 자체 공격 실패나 도시 방어 패전 시 권역의 독자 공세만 정지합니다. 직접 명령과 방어는 유지됩니다.',
 '독립편제':'독립사단·여단은 배속 이동과 창설 시간이 약 25% 짧습니다. 대신 물자 수요가 20% 늘고 군단장과 권역사령관 보정 없이 싸웁니다. 위치와 보급은 배속 거점을 공유합니다. 초과 독립군단과 결합하면 물자 +50%입니다.',
 '작전 지도':'파란 표식은 아군, 붉은 표식은 적군의 최종 관측 위치입니다. 추정 병력에는 오차가 있습니다. 보급로를 끊으면 적의 진지 효과가 사라지고 충원이 멎습니다. 우회할 때는 아군 연결 도시도 지키십시오.',
 '군단 관리':'충원·장비·정비는 매일 군단이 처리합니다. 자율 지휘관은 가까운 위협에만 대응합니다. 전략예비대를 옮기면 한쪽이 안전해지는 대신 다른 전선의 지원은 늦어집니다.',
 '인사국':'보직이 지휘 범위를 정합니다. 계급만 바꾸면 전투력은 그대로입니다. 전공과 여러 전투의 성과를 함께 보고, 직접 키울 장교는 관심 등록으로 자동 인사에서 제외하십시오.',
 '국가 정책':'오늘의 설정은 매일 절반씩 반영됩니다. 고세율·고징병은 병력과 예산을 늘리지만 점령지 불만이 빠르게 오릅니다. 전쟁 피로가 높으면 휴전도 검토하십시오.',
 '전황 보고':'긴급부터 봅니다. 상시 보고는 결재할 필요가 없습니다. 전면 공세·타 군단 차출·주요 인사만 직접 판단하십시오. 백업 복원은 이 기기의 캠페인을 교체합니다.',
 '국가 선택':'영국은 해협, 프랑스와 독일은 여러 국경이 핵심입니다. 어느 국가를 택하든 두 언어의 학습 보상이 합산됩니다. 게임은 이 기기에만 저장됩니다.',
 '보직 교환':'일반 교체는 24시간 동안 지휘 보정이 비고 긴급 교체는 80 C가 듭니다. 방어전이 임박했다면 인수인계 공백을 피하십시오.',
 '교육':'교육은 400 C에 총 두 번만 시도합니다. 성장이 보장되지 않으니 긴급 보급에 쓸 여유를 남기십시오.',
 '부대 창설':'창설하면 국고와 대기 인원이 즉시 소모됩니다. 일반 24시간, 독립사단·여단 18시간은 전투에 참여할 수 없고 전차·야포는 나중에 보급됩니다. 당장 막아야 한다면 예비대가 빠릅니다.',
 '재편·배속':'재편은 정원 초과 장비를 반납하고 결원을 남길 수 있습니다. 배속 중인 여단은 도착 전까지 양쪽 전투에서 빠집니다. 수동 충원은 빠르지만 숙련이 희석됩니다.',
 '보급 우선':'배분량은 한정돼 있습니다. 이 군단의 몫을 늘리면 다른 군단 몫이 줄어듭니다. 고립됐다면 먼저 연결 도시를 되찾으십시오.',
 '충원 우선':'결원이 큰 여단부터 자동 충원합니다. 지금 병력을 집중하면 다른 권역의 회복과 새 부대 창설이 늦어집니다.',
 '세율':'세수를 늘리면 국고 회복이 빨라지지만 불만이 쌓입니다. 순수지가 흑자라면 점령지 안정에 무게를 두십시오.',
 '징병률':'징병 확대는 대기 병력을 늘리지만 불만도 올립니다. 대기 인원이 충분하면 충원 우선순위부터 조정하십시오.',
 '군비 지출':'장비 생산과 보급을 늘리는 대신 매일 국고가 줄어듭니다. 고립은 지출만으로 해결할 수 없습니다.',
 '산업 투자':'전국의 기본 성장 속도가 빨라지지만 비용이 매일 듭니다. 적자라면 핵심 도시만 선별 투자하십시오.',
 '도시 개발':'일반은 하루 100, 집중은 200입니다. 고불만 도시는 민생 안정이 우선입니다. 특별 지출은 학습 크레딧을 소모합니다.',
 '외교':'새 전쟁은 상대의 빈틈을 노릴 기회지만 아군의 빈 국경도 다른 국가의 표적이 됩니다. 모든 전쟁이 끝나면 피로가 하루 3씩 줄어듭니다.',
 '방침':'자율은 성향에 따라 제한 공세와 근거리 방어 이동을 결정합니다. 적극 방어·철벽방어는 독자 공세를 멈추고 현 위치를 유지합니다. 진지는 1·3·7·14일에 5·15·30·45%까지 강화되며 이동·출격 시 초기화됩니다.',
 '이동':'아군 도시를 경유합니다. 철도 구간은 최소 4시간, 일반 구간은 최소 6시간입니다. 행군 중 방어력이 낮아지며 보급로가 끊기면 공세를 이어갈 수 없습니다.',
 '공세':'교전은 정찰과 소모전이며 도시를 점령하지 않습니다. 대규모 공세는 전투력이 15% 높지만 피해와 소요 시간도 늘어납니다. 출격 군단의 본토 방어 기여는 25%로 줄어듭니다.'
}
const assistant=document.createElement('dialog')
assistant.className='adviser'
assistant.setAttribute('aria-label','부관 조언')
root.append(assistant)
function advise(topic,context=''){
 assistant.innerHTML='<small>최고사령부　/　부관 조언</small><h2>'+esc(topic)+'</h2><p>'+esc(context)+'</p><p>'+esc(counsel[topic]||'')+'</p><button>확인</button>'
 assistant.querySelector('button').onclick=()=>assistant.close()
 assistant.showModal()
}
const hint=(topic,info='')=>button('?',()=>advise(topic,typeof info==='function'?info():info),'hint','aria-label="'+topic+' 부관 조언"')
function situation(reports){
 const c=country(),urgent=reports.filter(r=>r.level===0)
 const lead=urgent.find(r=>r.front!=null&&!routes(g,g.player).has(c.theaters[r.front].base))||urgent[0]||reports.find(r=>r.level===1)
 const advice=!lead?'긴급 지시 없음 · 군단이 관할 구역을 관리합니다.':
  lead.op?.enemy===g.player?'방어 우선. 인접 군단은 자율 대응합니다. 예비대를 보내면 다른 국경 지원이 늦어집니다.':
  lead.op?'계속 공격하면 돌파 기회를 얻지만 본거지 방어가 약해집니다.':
  lead.policy?'민생 지원은 빠르지만 크레딧이 듭니다. 장기적으로 세율·징병률을 점검하십시오.':
  !routes(g,g.player).has(c.theaters[lead.front].base)?'연결 도시 확보가 먼저입니다. 보급 우선순위만 올려서는 충원되지 않습니다.':
  '공세를 줄이고 정비를 권합니다. 충원을 집중하면 다른 군단 회복이 늦어집니다.'
 const vote=f=>{
  const h=leader(c,2,f),t=c.theaters[f]
  const push=t.ratio>=75&&(t.stance<2||t.stance===5&&[0,3].includes(h.trait))
  const reason=t.ratio<75?'보급 안정이 우선입니다.':push?'지금 압박하면 적의 증원 준비를 늦출 수 있습니다.':'현 위치에서 진지를 유지해야 반격을 막을 수 있습니다.'
  return '<small>'+officerLabel(h)+' · '+fronts[f]+'　'+reason+'</small>'
 }
 return '<aside class="sitrep"><div class="line"><b>부관 요약 · 긴급 '+urgent.length+'건</b>'+hint('전황 보고',advice)+'</div>'+
 (lead?button(lead.title+' ›',()=>lead.op?focusCity(lead.op.target):lead.policy?go(3):openArmy(lead.front),'lead'):'')+
 '<p>'+advice+'</p>'+(lead?'<details><summary>지휘관 의견 · 전쟁 피로 '+Math.round(c.wear)+'</summary>'+field(c).map(vote).join('')+'</details>':'')+'</aside>'
}
function regionName(c,f){
 const r=c.theaters[f].region
 return f===2?'최고사령부 직속':r<0?'독립군단'+(excess(c,f)?' · 물자 +25%':''):'제'+(r+1)+'권역 · '+officerLabel(regional(c,f))
}
function regionPanel(c,f){
 if(f===2)return ''
 const t=c.theaters[f],r=t.region,chief=regional(c,f)
 const options=c.theaters.map((_,n)=>'제'+(n+1)+'권역 · '+officerLabel(leader(c,3,n))+' · 권력욕 '+profile(leader(c,3,n)).ambition)
 const pick=select(['독립군단',...options],r+1,k=>edit(s=>assignRegion(s,f,k-1)))
 const heading='<article class="district"><div class="line"><b>권역사령관</b>'+hint('권역 지휘')+'</div>'+pick
 if(!chief)return heading+'<p>'+regionName(c,f)+' · 독립 '+unassigned(c).length+'개 / 기본 2개</p><small>전략예비대 제외 · 세 번째부터 군단 번호순 물자 +25%</small></article>'
 const rules=c.theaters[r].rules,staff=profile(chief)
 function setting(key,label,options){
  return '<div class="line"><span>'+label+'</span>'+select(options,+rules[key],v=>edit((s,a)=>{
   a.theaters[r].rules[key]=key==='recall'?!!v:v
  }))+'</div>'
 }
 return heading+'<p>'+subordinate(c,r).map(j=>fronts[j]).join(' · ')+' 공동 지휘</p>'+
 '<small>'+traits[chief.trait]+' · 권력욕 '+staff.ambition+' / 100<br>'+staff.career+'</small>'+
 '<div class="line"><b>권역 재량권</b>'+hint('재량권','제'+(r+1)+'권역의 모든 예하 군단에 적용됩니다.')+'</div>'+
 setting('attack','독자 공세',['금지','관할 내 18시간','확대 36시간'])+
 setting('relief','방어 지원',['현지 방어','근거리 24시간','권역 내 48시간'])+
 setting('recall','자체 공세 취소',['유지','위협 시 중지'])+
 setting('liability','패전 책임',['보고만','24시간 정지','48시간 정지'])+
 '<small>권역 패전 '+rules.losses+'회 · '+(rules.until>g.time?'독자 공세 정지 '+hours(rules.until):'제재 없음')+'</small></article>'
}
function appointmentCard(){
 const r=appointment(g)
 return r?button('<b>'+r.title+'</b> ›<small>'+r.detail+'</small>',()=>openArmy(unassigned(country())[2]??unassigned(country())[0]),'menu petition'):''
}

function marchPanel(c,f){
 const t=c.theaters[f],mode=stance(g,g.player,f),[attack,defense]=modifiers[mode]
 const pct=m=>(m>=1?'+':'')+Math.round((m-1)*100)+'%'
 const active=g.ops.some(o=>o.from===g.player&&o.front===f)
 const destinations=[...routes(g,g.player).keys()].filter(i=>i!==t.base)
 const r=t.goal>=0?itinerary(g,g.player,t.base,[t.goal]):null
 const eta=r&&r.path.length>1?t.next+(r.hours-leg(t.base,r.path[1]))*hour:0
 return '<article><div class="line"><b>군단 방침</b>'+hint('방침')+select(doctrines,t.stance,k=>edit((s,a)=>{a.theaters[f].stance=k}))+'</div>'+
 '<p>'+doctrines[mode]+' · 공격 '+pct(attack)+' · 방어 '+pct(defense)+'</p>'+
 '<small>진지 +'+(active||!routes(g,g.player).has(t.base)?0:Math.round(entrench(g,t)*100))+'% · 본거지 방어 시</small>'+
 '<div class="line"><b>주둔지 이동</b>'+hint('이동')+'</div>'+
 (r?'<p>'+r.path.map(i=>towns[i][0]).join(' → ')+' · '+hours(eta)+' 후 도착</p>':active?'작전 수행 중':
 select(['목적지 선택',...destinations.map(i=>towns[i][0])],0,k=>{
  const dest=destinations[k-1],route=itinerary(g,g.player,t.base,[dest])
  if(route&&confirm(route.path.map(i=>towns[i][0]).join(' → ')+' · '+route.hours+'시간 · 진지 초기화. 이동할까요?'))edit(s=>relocate(s,f,dest))
  else render()
 }))+'<p>부대 전통 · '+t.battles+'전 '+t.victories+'승 · 방어 '+t.holds+'승</p><small>공격 +'+Math.min(10,t.victories-t.holds)+'% · 방어 +'+Math.min(10,t.holds)+'% · 지휘관 교체 후 유지</small></article>'
}

async function save(action,success){
 if(busy)return
 busy=true
 try{
  const state=await commit(rev,counts(),action)
  g=state.game;rev=state.rev
  if(success)success()
  render()
 }catch(e){message(e.message||'기기 저장 공간을 확인하세요.')}
 finally{busy=false}
}
const edit=fn=>save(x=>{fn(x,x.countries[x.player])})
function go(i){listing=false;page=i;render();modal.scrollTop=0}
const flag=i=>'<div class="flag" style="--x:'+([0,50,100][i%3])+'%;--y:'+(i<3?0:63)+'%"></div>'
function choose(i){
 if(confirm(names[i]+'으로 시작할까요? 오늘은 시작 이후 풀이부터 계산합니다.'))
 save((_,now)=>start(i,now,counts(),crypto.getRandomValues(new Uint32Array(1))[0]),()=>{city=capital(i);page=0})
}
const titles=['전황 지도','군단 관리','인사국','국가 정책','기록과 백업','최고사령부']
const icons=[
 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15M15 6v15',
 'M2 5h13v12H2z M15 9h4l3 5v3h-7M5 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0M16 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
 'M9 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M6 20v-2a6 6 0 0 1 12 0v2z M5 6a3 3 0 0 0 0 6M19 6a3 3 0 0 1 0 6M2 19v-2q0-3 3-3M22 19v-2q0-3-3-3',
 'M2 8l10-5 10 5z M5 11v7m5-7v7m4-7v7m5-7v7M2 21h20',
 'M2 5h20v14H2z M2 5l10 8 10-8'
]
const icon=i=>'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+icons[i]+'"/></svg>'
function tabs(){
 return '<nav class="tabs" aria-label="사령부">'+['전황','군단','인사','정책'].map((label,i)=>
  button(icon(i)+label,()=>i===1?openArmy(0,"list"):go(i),page===i?'current':'')).join('')+'</nav>'
}
function render(){
 const expanded=[...main.querySelectorAll(".division[open]")].map(el=>el.dataset.group)
 handlers=[]
 main.dataset.nation=g?g.player:''
 const c=g&&country()
 const date=g?new Date(Date.UTC(1939,8,1)+(g.day-day(g.origin))*86400000).toISOString().slice(0,10).replaceAll('-','.'):''
 const header='<header>'+button('‹ 학습',()=>modal.close())+'<b>'+(g?names[g.player]+' · '+date:'대전략')+'</b>'+button(g?'☰ 메뉴':'복원',()=>g?go(5):root.querySelector('input').click())+'</header><div id="note" role="status"></div>'
 if(!g){
  main.innerHTML=header+'<h1>국가 선택 '+hint('국가 선택')+'</h1><p>126개 도시 캠페인 · 이전 18개 도시 저장과 별도로 시작합니다.</p><p>1939년 9월 · 가상 유럽 전역</p><div class="choices">'+names.map((n,i)=>button(flag(i)+'<small>'+n+' · '+['해협','서유럽','중부 유럽','동유럽','이베리아','지중해'][i]+'</small>',()=>choose(i))).join('')+'</div><p>현실 하루가 게임 하루입니다. 선택한 국가에 영어와 일본어 학습 보상을 합산합니다. 진행은 이 기기에만 저장됩니다.</p>'+restore()
 }else{
  const stats='<div class="stats">'+['국고','맨파워','크레딧','활력'].map((n,i)=>'<div><small>'+n+'</small>'+[c.cash.toLocaleString(),c.men.toLocaleString(),g.credits+' C',+(100-g.penalty).toFixed(1)+'%'][i]+'</div>').join('')+'</div>'
  const content=page===5?button('‹ 학습으로 돌아가기',()=>modal.close(),'menu')+button('기록과 백업',()=>go(4),'menu'):[mapView,army,people,policy,records][page]()
  const banner=page>0&&page<5?'<div class="panorama" style="--row:'+((page-1)*100/3)+'%" aria-hidden="true"></div>':''
  const heading='<header>'+button('☰',()=>go(page===5?0:5),'options')+
   '<div><b>'+(page===0?'최고사령부':titles[page])+'</b><small>'+names[g.player]+' · '+date+'</small></div>'+hint(['작전 지도','군단 관리','인사국','국가 정책','전황 보고','전황 보고'][page])+
   button(icon(4),()=>go(4),'inbox')+'</header>'
  main.innerHTML='<div class="mast">'+stats+heading+'</div><div id="note" role="status"></div>'+banner+content+tabs()
  root.querySelector('.options').setAttribute('aria-label',page===5?'전황 복귀':'메뉴')
  root.querySelector('.inbox').setAttribute('aria-label','기록과 백업')
  root.querySelector('.current')?.setAttribute('aria-current','page')
  for(const el of main.querySelectorAll(".division"))el.open=expanded.includes(el.dataset.group)
  const treasury=main.querySelector('.stats div')
  treasury.innerHTML=button(treasury.innerHTML,()=>go(3),'treasury')
  if(page===0){
   if(listing)bindDirectory()
   else draw(root.querySelector('canvas'),g,city,focusCity,rows,political)
  }
 }
 const file=root.querySelector('input[type=file]')
 if(file)file.onchange=()=>restoreFile(file.files[0])
}
const hours=t=>Math.max(0,Math.ceil((t-g.time)/hour))+'시간'
function reportCard(r){
 const visit=()=>{
  if(r.op){city=r.op.target;cityOpen=true;go(0)}
  else if(r.personnel){filter=2;go(2)}
  else if(r.policy)go(3)
  else{openArmy(r.front)}
 }
 const open=button('<span class="thumb" style="--row:'+r.art*100/3+'%"></span><span><small>'+['긴급','주의','보고'][r.level]+'</small><b>'+r.title+'</b><small>'+r.detail+'</small></span><span>›</span>',visit,'dispatch priority'+r.level)
 const o=r.op
 if(!o||o.from!==g.player)return open
 return open+button(o.begin>g.time?'공세 중지':'철수',()=>{
  if(confirm(towns[o.target][0]+' 작전을 중단할까요?'))edit(s=>{
   cancel(s,s.ops.find(a=>a.from===o.from&&a.front===o.front&&a.end===o.end))
  })
 },'recall')
}
function focusCity(i){
 city=i;cityOpen=true;listing=false;zoom=true;go(0)
}
function directory(){
 return '<section class="directory"><div class="line"><h2>도시 목록</h2>'+button('지도 복귀',()=>go(0))+'</div>'+
 '<input type="search" aria-label="도시 검색" placeholder="도시명 · 국가 · 군단명 검색">'+
 '<nav>'+['전체','아군 주둔','적군 주둔','교전'].map((s,i)=>button(s,()=>main.querySelector(".directory").filterRows(i),i?'':'on')).join('')+'</nav>'+
 '<div class="line"><select aria-label="점령 국가"><option>모든 국가</option>'+names.map(n=>'<option>'+n+'</option>').join('')+'</select><small role="status"></small></div>'+
 '<div class="places">'+towns.map((t,i)=>({i,rank:rows[i].length?0:g.cities[i].owner===g.player?1:2})).sort((a,b)=>a.rank-b.rank||g.cities[a.i].owner-g.cities[b.i].owner||towns[a.i][0].localeCompare(towns[b.i][0],'ko')).map(({i})=>{
  const active=g.ops.some(o=>o.target===i||o.origin===i)
  return button('<span><b>'+towns[i][0]+'</b> · '+names[g.cities[i].owner]+'<small>'+role(i)+(active?' · 작전':'')+'</small></span><span>'+rows[i].map(a=>'<small class="'+(a.nation===g.player?'ally':'foe')+'">'+names[a.nation]+' '+fronts[a.f]+(a.here.length?'':' 이동·편성 중')+'</small>').join('')+'</span>›',()=>focusCity(i),'place','data-city="'+i+'"')
 }).join('')+'</div></section>'
}
function bindDirectory(){
 const box=main.querySelector('.directory'),search=box.querySelector('input'),owner=box.querySelector('select')
 const buttons=[...box.querySelectorAll('nav button')]
 const entries=[...box.querySelectorAll('.place')].map(el=>[el,+el.dataset.city,el.textContent.replace(/\s/g,'')])
 let filter=0
 function apply(){
  const q=search.value.replace(/\s/g,'')
  let count=0
  for(const [el,i,name] of entries){
   const match=filter===0|| (filter===3?g.ops.some(o=>(o.target===i||o.origin===i)&&o.begin<=g.time):rows[i].some(a=>a.here.length&&(a.nation===g.player)===(filter===1)))
   el.hidden=!match||!name.includes(q)||!!owner.selectedIndex&&g.cities[i].owner!==owner.selectedIndex-1
   if(!el.hidden)count++
  }
  box.querySelector('[role=status]').textContent=count?count+'개 도시':'해당 도시 없음'
  box.querySelector('.places').scrollTop=0
 }
 box.filterRows=i=>{filter=i;buttons.forEach((b,j)=>b.classList.toggle('on',i===j));apply()}
 search.oninput=owner.onchange=apply
 apply()
}
function garrison(){
 return rows[city].map(({nation,f,here,incoming})=>{
  const mine=nation===g.player
  const label=names[nation]+' '+fronts[f]
  if(!mine){
   const t=g.countries[nation].theaters[f],age=Math.max(0,Math.floor((g.time-t.stamp)/hour))
   const confidence=Math.max(10,t.confidence-Math.floor(age/2)),error=(100-confidence)/100
   const estimate=v=>num(100*Math.round(t.estimate*v/100))
   return '<div class="station foe">'+label+' · 최종 관측<small>추정 '+estimate(1-error)+'~'+estimate(1+error)+'명 · 신뢰도 '+confidence+'% · '+age+'시간 전</small></div>'
  }
  const post=country().theaters[f]
  const info=post.goal>=0?'행군 중 → '+towns[post.goal][0]:here.length?'주둔 '+here.length+'개 여단'+(mine?' · '+num(here.reduce((n,u)=>n+sum(u.count),0))+'명':''):'주둔 없음'
  const detail='<small>'+info+(incoming?' · 이동·편성 중 '+incoming+'개 여단':'')+'</small>'
  return button(label+' ›'+detail,()=>openArmy(f),'station ally')
 }).join('')||'<small>확인된 주둔 부대 없음</small>'
}
function mapView(){
 rows=stations(g)
 if(listing)return directory()
 const x=g.cities[city],mine=x.owner===g.player,w=relation(g,g.player,x.owner)
 const reports=brief(g),options=field(country())
 let chosen=options.includes(front)?front:0
 const action=mine?button('투자 정책',()=>go(3)):w.state===2&&adjacent(g,g.player,city)?
 hint('공세',()=>{const t=country().theaters[chosen];return fronts[chosen]+' · 보급 '+t.ratio+'% · '+(t.ratio<75?'보급 회복을 먼저 권합니다.':'진지 포기와 반격 위험을 확인하십시오.')})+'<nav>'+select(options.map(j=>fronts[j]),options.indexOf(chosen),i=>{chosen=options[i];front=chosen})+['교전','도시','대규모'].map(k=>button(k,()=>{const r=itinerary(g,g.player,country().theaters[chosen].base,roads[city]);if(confirm(towns[city][0]+' · '+k+' · 행군 '+(r?.hours??0)+'시간 · 진지 초기화. 시작할까요?'))edit(s=>order(s,s.player,city,chosen,k))})).join('')+'</nav>':
 button(w.state===2?'작전 불가 · 비인접 도시':'외교 · '+phases[w.state],()=>go(3))
 const inspector=cityOpen?'<article><div class="line">'+select(towns.map(t=>t[0]),city,focusCity)+'<b>'+names[x.owner]+' · '+role(city)+'</b>'+button('닫기',()=>{cityOpen=false;render()})+'</div><p>발전 '+Math.round(x.dev)+' · 불만 '+Math.round(x.anger)+'</p>'+(x.guard>g.time?'<small>재정비 보호 · '+hours(x.guard)+' 후 점령 가능</small>':'')+garrison()+'<small>연결 도시 · 눌러서 이동</small><div class="assign">'+roads[city].map(j=>button(towns[j][0]+' · '+names[g.cities[j].owner],()=>focusCity(j))).join('')+'</div>'+action+'</article>':''
 const warnings=reports.filter(r=>r.front!=null&&r.level<2)
 const sightings=rows.flatMap((list,i)=>list.filter(a=>a.nation!==g.player).map(a=>button(names[a.nation]+' '+fronts[a.f]+' · '+towns[i][0]+' ›',()=>focusCity(i),'menu foe')))
 return situation(reports)+(warnings.length>1?button('군단 위험 보고 '+warnings.length+'건　'+warnings[0].title+' ›',()=>go(4),'alarm'):'')+
 '<section class="chart">'+button(political?'작전도':'지형도',()=>{political=!political;render()},'layers')+button(zoom?'축소':'확대',()=>{zoom=!zoom;render()},'magnify')+
 '<div class="'+(zoom?'zoom':'')+'"><canvas aria-label="도시별 전황"></canvas></div></section>'+
 '<div class="line mapkey"><small><span class="ally">■ 아군</span>　<span class="foe">■ 적군</span>　숫자 = 군단</small>'+button('도시 목록',()=>{listing=true;render();modal.scrollTop=0})+'</div>'+inspector+
 (cityOpen?'':'<div class="stationList">'+rows.flatMap((list,i)=>list.map(a=>button('<b>'+towns[i][0]+'</b><small>'+names[a.nation]+' '+fronts[a.f]+(!a.here.length?' · 이동 중':'')+'</small>',()=>focusCity(i),a.nation===g.player?'ally':'foe'))).join('')+'</div>')+(sightings.length?'<details><summary>정보국 · 적군 최종 관측 '+sightings.length+'건</summary>'+sightings.join('')+'</details>':'')+frontList()+
 reports.slice(0,3).map(reportCard).join('')+appointmentCard()+
 (!reports.length?logs(2):'')+button('전체 보고 및 기록 ›',()=>go(4),'menu')
}
function logs(n){
 return g.log.slice(0,n).map(l=>{
  const art=/인사|교육/.test(l.msg)?1:/정산/.test(l.msg)?2:3
  return '<div class="dispatch"><span class="thumb" style="--row:'+art*100/3+'%"></span><span><small>'+Math.floor((g.time-l.at)/hour)+'시간 전</small>'+esc(l.msg)+'</span></div>'
 }).join('')
}
function policyAdvice(label){
 const c=country(),k=['세율','징병률','군비 지출','산업 투자'].indexOf(label)
 if(k<0){
  const key=label==='보급 우선'?'supply':'recruit'
  return fronts[front]+' · 현재 '+Math.round(share(c,front,key)*100)+'% → 높음 '+Math.round(share(c,front,key,2)*100)+'%'
 }
 const plan=forecast(g,g.player)
 const changes=[0,2].map((v,j)=>{
  const p=c.policy.slice();p[k]=v
  const q=forecast(g,g.player,p)
  return (j?'높음':'낮음')+' · 순수지 '+num(q.net)+' / 불만 '+q.anger.toFixed(2)+' / 징병 '+num(q.men)+'명'
 })
 return '현재 예상 순수지 '+num(plan.net)+'\n'+changes.join('\n')
}
const stage=(label,i,fn)=>'<div class="line row"><b>'+label+'</b>'+hint(label,()=>policyAdvice(label))+'<nav class="levels" aria-label="'+label+'">'+
 ['낮음','보통','높음'].map((v,j)=>button(v,()=>edit((s,c)=>fn(c,j,s)),j===i?'on':'')).join('')+'</nav></div>'
function send(indices,label){
 return select(fronts.slice(0,country().theaters.length).map((x,i)=>i===front?'배속 변경':x+'으로'),front,k=>{
  const travel=transferHours(g,country(),front,k,indices)
  if(!travel){render();return message('연결된 이동 경로가 없습니다.')}
  if(confirm(label+' 이동에 '+travel+'시간이 걸립니다. '+fronts[k]+'에 배속할까요?'))edit((s,a)=>transfer(s,a,indices,k))
  else render()
 })
}
const num=n=>n.toLocaleString('ko-KR')
function ledger(group,t){
 const {stats,total:[now,max],score,risk}=strength(group,t.ratio,g.time)
 return '<div class="roster"><div class="line"><b>가용전투력</b><strong>평시 대비 '+score+'%</strong></div><progress value="'+score+'" max="100"></progress>'+
 '<div class="line"><b>'+num(now)+' / '+num(max)+'명</b><small>결원 '+num(max-now)+'명</small></div>'+
 (risk?'<div class="danger">정원 70% 미만 · '+risk+'개 여단 전투력 저하</div>':'')+
 '<div class="counts">'+stats.map(([n,m],i)=>m?'<div><small>'+arms[i]+' · '+(i<4?'명':i===4?'대':'문')+'</small><b class="'+(n<m*.7?'danger':'')+'">'+num(n)+' / '+num(m)+'</b></div>':'').join('')+'</div></div>'
}
function reinforce(indices,k=-1){
 const c=country()
 if(!routes(g,g.player).has(c.theaters[front].base))return ''
 const need=indices.reduce((n,i)=>n+(k<0?missing(c.units[i]):full(c.units[i])[k]-c.units[i].count[k]),0)
 const limit=Math.min(need,c.men)
 if(!limit)return ''
 return button((k<0?'인원 배정':arms[k]+' 보충')+' · 최대 '+num(limit)+'명',()=>{
  const n=Number(prompt('대기 인원 '+num(c.men)+'명 · 배정할 인원 (1~'+limit+')',limit))
  if(!n)return
  if(!Number.isInteger(n)||n<1||n>limit)return message('배정 가능 인원을 확인하세요.')
  edit((s,a)=>{
   let left=n
   for(const u of indices.map(i=>a.units[i]).sort((a,b)=>fill(a)-fill(b))){
    if(u.arrival<=s.time)left-=allocate(a,u,left,k)
   }
   if(left)throw Error('가용 인원이 변경됐습니다.')
  })
 })
}
function manual(actions){
 return actions?'<details><summary>수동 충원</summary><div class="assign">'+actions+'</div></details>':''
}
function brigade(c,i){
 const u=c.units[i],moving=u.arrival>g.time
 const active=g.ops.some(o=>o.from===g.player&&o.front===front)
 return '<div class="brigade" data-brigade="'+i+'"><b>제'+(i+1)+'여단 · '+types[u.type]+'</b><small>'+ (u.division===independent?'독립여단':u.free?'독립사단 예하':'사단 예하')+' · 물자 '+Math.round(demand(c,u)*100)+'% · 전통 '+u.tradition+' / 30 · 여단장 '+officerLabel(c.staff[i])+' · '+templates[u.type][4]+'</small>'+
 ledger([u],c.theaters[front])+'<p>정비 '+Math.round(u.gear)+' · 숙련 '+Math.round(u.xp)+' · 사기 '+Math.round(u.morale)+' · 피로 '+Math.round(u.fatigue)+'</p>'+
 (moving?'이동 중 · '+hours(u.arrival):
 manual([0,1,2,3].map(k=>reinforce([i],k)).join(''))+
 (active?'<p>작전 중 편제 변경 불가</p>':'<details><summary>여단 편제 변경</summary>'+templates.map(([name,a,,,desc],j)=>
 button('<b>'+name+'여단'+(j===u.type?' · 현재':'')+'</b><small>'+desc+' · '+num(sum(a))+'명<br>전차 '+a[4]+'대 · 야포 '+a[5]+'문</small>',()=>{
 if(j===u.type)return
 const kept=a.map((v,k)=>Math.min(v,u.count[k]))
 if(confirm(name+'여단으로 개편할까요? 남는 '+num(sum(u.count)-sum(kept))+'명은 대기 인원으로 돌아갑니다. 결원 '+num(sum(a)-sum(kept))+'명. 초과 장비는 반납하며 새 장비는 보급으로 채웁니다.'))edit((s,b)=>refit(b,b.units[i],j))
 },'template')).join('')+'</details>')+
 '<div class="line">'+select(['독립여단',...Array.from({length:divisions(c)},(_,k)=>'제'+(k+1)+'사단')],u.division===independent?0:u.division+1,k=>edit((s,a)=>{joinDivision(s,i,k?k-1:independent)}))+send([i],'제'+(i+1)+'여단')+'</div>')+'</div>'
}
function frontList(){
 const all=zones(g,g.player)
 return (headquarters(g,g.player)?'<h3>복수 전선 · 권역별 지휘</h3>':'')+(all.map(z=>'<article><b>'+z.label+'</b><p>'+z.cities.map(i=>towns[i][0]).join(' · ')+'</p>'+z.ops.map(o=>names[o.from===g.player?o.enemy:o.from]+' 상대 · '+(o.from===g.player?fronts[o.front]+' 공세':fronts[defender(g,g.player,o.target)]+' 방어')).join('<br>')+'</article>').join('')||'<p>형성된 전선 없음 · 군단별 주둔 중</p>')
}
function distribution(c,k){
 return '<small>낮음 / 보통 / 높음 기준 배분율　'+[0,1,2].map(v=>Math.round(100*share(c,front,k,v))+'%').join(' / ')+'</small>'
}
function presets(indices){
 if(indices.length!==2||g.ops.some(o=>o.from===g.player&&o.front===front))return ''
 return '<details><summary>사단 편제 템플릿</summary>'+divisionPlans.map(([label,[a,b]])=>
 button('<b>'+label+'사단</b><small>'+types[a]+' + '+types[b]+' · 정원 '+num(sum(templates[a][1])+sum(templates[b][1]))+'명</small>',()=>{
  if(confirm(label+'사단으로 재편할까요? 초과 인원과 장비는 반납하고 결원과 부족 장비는 따로 보충합니다.'))edit((s,c)=>{
   indices.forEach((i,k)=>{const type=[a,b][k];if(c.units[i].type!==type)refit(c,c.units[i],type)})
  })
 },'template')).join('')+'</details>'
}
function division(c,[d,indices]){
 if(d===independent)return '<h3>직할 독립여단 '+hint('독립편제')+'</h3>'+indices.map(i=>brigade(c,i)).join('')
 const group=indices.map(i=>c.units[i]),{score,total}=strength(group,c.theaters[front].ratio,g.time)
 const moving=group.some(u=>u.arrival>g.time)
 const detached=c.units.some(u=>u.division===d&&u.front!==front)
 const label='제'+(d+1)+(group[0].free?'독립사단':'사단')
 const status=moving||detached?'':'<div class="line">'+button(group[0].free?'군단 예하 복귀':'독립사단 전환',()=>edit(s=>setDivisionStatus(s,d,!group[0].free)))+hint('독립편제')+'</div>'
 const advice=group.some(u=>u.type===2)&&!group.some(u=>u.type===0)?'포병과 보병을 함께 편성하면 방어에 유리합니다.':
  group.some(u=>u.type===1)&&!group.some(u=>u.type===3)?'기갑과 기계화 여단을 함께 편성해 기동 전력을 보강하세요.':'군단이 매일 충원과 정비를 담당합니다.'
 return '<details class="division" data-group="'+d+'"><summary><span><b>'+label+(detached?' · 분견대':'')+'</b><small>'+total.map(num).join(' / ')+'명'+(moving?' · 이동 중':'')+'</small></span><span><small>가용전투력 '+score+'%</small><progress aria-label="가용전투력" max="100" value="'+score+'"></progress></span></summary>'+
 '<div class="command"><div class="line"><b>'+officerLabel(leader(c,1,d))+'</b>'+(moving?'이동 중':send(indices,label+(detached?' 현 전역 분견대':'')))+'</div><p>'+advice+'</p>'+status+(moving||detached?'':presets(indices))+'</div>'+
 indices.map(i=>brigade(c,i)).join('')+'</details>'
}
let view='list',level=2,plan=0,base=0
const badges=['M9 16L20 7 31 16 20 13Z M20 12V32 M14 26L20 32 26 26','M10 24L19 9 18 20 30 16 19 33 22 22Z','M20 8V31 M10 18H30 M12 26L20 32 28 26','M10 13L29 29M30 13L11 29M15 10H25','M10 26L20 10 30 26Z M14 26H26','M10 15H30L20 29Z M15 21H25','M10 24L20 14 30 24M10 17L20 7 30 17','M13 12H27V24L20 30 13 24Z']
function insignia(f){
 return '<svg class="patch" viewBox="0 0 40 44" aria-hidden="true"><path d="M3 4L20 1 37 4V23Q37 34 20 42Q3 34 3 23Z" fill="'+['#394e54','#684439','#494d36','#50435a','#634f39','#385249','#44495e','#5c3943'][f]+'" stroke="#c2ad7f"/><path d="M6 7L20 4 34 7V23Q34 32 20 38Q6 32 6 23Z" fill="none" stroke="#fff4ca55"/><path d="'+badges[f]+'" stroke="#eed6a6" stroke-width="2.2" fill="none" stroke-linejoin="round"/></svg>'
}
function openArmy(f,mode='detail'){
 front=f;view=mode;go(1)
}
const rosterInfo=(c,f)=>{
 const units=c.units.filter(u=>u.front===f)
 const count=new Set(units.map(u=>u.division).filter(d=>d!==independent)).size
 const free=units.filter(u=>u.division===independent).length
 return {units,description:count+'개 사단 · '+units.length+'개 여단'+(free?' (독립 '+free+')':'')}
}
function cardFor(f){
 const c=country(),t=c.theaters[f],{units,description}=rosterInfo(c,f)
 const {total,score,risk}=strength(units,t.ratio,g.time)
 const alert=readiness(g,f)
 const moving=units.filter(u=>u.arrival>g.time).length
 return button(insignia(f)+'<span><b>'+title(g.player,f)+'</b><small>'+towns[t.base][0]+' · '+concept(units)+' · '+officerLabel(leader(c,2,f))+'</small><small>'+regionName(c,f)+'</small><small>'+description+'</small><span class="line">'+total.map(num).join(' / ')+'명<strong>'+score+'%</strong></span><progress max="100" value="'+score+'"></progress>'+(alert?'<small class="danger">'+alert.title+'</small>':'')+(moving?'<small>이동·편성 중 '+moving+'개 여단</small>':'')+'</span><span>›</span>',()=>openArmy(f),'corps')
}
function catalog(){
 const c=country()
 return '<div class="line"><h2>군단 일람</h2>'+button('＋ 부대 창설',()=>createMenu(0,2))+'</div><p>충원·정비 자동 관리 · 위험 시 군단 보고<br>현원 / 정원 · 평시 대비 가용전투력</p>'+
 appointmentCard()+field(c).map(cardFor).join('')+'<h3>예비 전력</h3>'+cardFor(2)+'<h3>독립여단</h3>'+
 (c.units.map((u,i)=>u.division!==independent?'':button('제'+(i+1)+'여단 · '+types[u.type]+'<small>'+fronts[u.front]+' · '+towns[c.theaters[u.front].base][0]+' · '+num(sum(u.count))+'명</small>',()=>{openArmy(u.front);main.querySelector('[data-brigade="'+i+'"]')?.scrollIntoView({block:'center'})},'menu')).join('')||'<p>독립여단 없음</p>')
}
function deployment(c,f){
 const t=c.theaters[f],op=g.ops.find(o=>o.from===g.player&&o.front===f)
 const [name,,x,y]=towns[t.base],points=roads[t.base]
 const list=formations(c,f)
 const rows=list.map(([d,ids])=>'<div class="position"><b>'+(d===independent?'독립여단':'제'+(d+1)+'사단')+'</b>'+ids.map(i=>{
  const u=c.units[i]
  return '<small>제'+(i+1)+'여단 · '+types[u.type]+' · '+num(sum(u.count))+'명 · '+(u.arrival>g.time?name+' 도착·편성까지 '+hours(u.arrival):name+' 주둔')+'</small>'
 }).join('')+'</div>').join('')
 const history=g.log.filter(l=>l.msg.startsWith(fronts[f]+' 전적 · ')).slice(0,5)
 const vx=Math.min(380,Math.max(0,x-60)),vy=Math.min(440,Math.max(0,y-30))
 return '<article><div class="line">'+insignia(f)+'<div><h2>'+title(g.player,f)+'</h2><small>'+concept(rosterInfo(c,f).units)+' · '+rosterInfo(c,f).description+'</small></div></div>'+
 '<h3>배치도 · '+name+'</h3><svg class="deployment" viewBox="'+[vx,vy,120,60].join(' ')+'"><image href="strategy/terrain.webp" width="500" height="500" opacity=".6"/>'+
 points.map(j=>'<path d="M'+x+' '+y+'L'+towns[j][2]+' '+towns[j][3]+'" stroke="'+(op?.target===j?'#f8b05e':'#dfd0af99')+'" stroke-width=".7"/><circle cx="'+towns[j][2]+'" cy="'+towns[j][3]+'" r="1.6" fill="'+(g.cities[j].owner===g.player?'#c6d0ad':'#dc8875')+'"/>').join('')+
 '<circle cx="'+x+'" cy="'+y+'" r="3" fill="#ffe2a2" stroke="#332513"/><text x="'+x+'" y="'+(y-5)+'" font-size="5" fill="white" stroke="black" stroke-width="1" paint-order="stroke" text-anchor="middle">'+name+'</text></svg>'+
 button(op?name+' → '+towns[op.target][0]+' · '+op.kind+' 작전 ›':'전황 지도에서 보기 ›',()=>{city=op?.target??t.base;zoom=true;cityOpen=true;go(0)},'menu')+rows+
 '<h3>최근 전적</h3>'+(history.map(l=>'<p>'+Math.floor((g.time-l.at)/hour)+'시간 전 · '+esc(l.msg.split(' · ').slice(1).join(' · '))+'</p>').join('')||'<small>최근 기록에 교전 결과가 없습니다.</small>')+'</article>'
}
let freeDivision=false,parentDivision=independent
function createMenu(f,k){
 freeDivision=false;parentDivision=independent
 level=k;plan=0;base=country().theaters[f].base;openArmy(f,'create')
}
function builder(){
 const c=country(),{groups,need,cost,name}=estimate(level,plan)
 const cities=[...routes(g,g.player).keys()]
 const names=['여단','사단','군단']
 const parents=formations(c,front).map(([d])=>d).filter(d=>d!==independent)
 const quick=level===0&&parentDivision===independent||level===1&&freeDivision
 const status=level===2?'':level===1?select(['군단 예하 사단','독립사단'],+freeDivision,j=>{freeDivision=!!j;render()}):
  select(['독립여단',...parents.map(d=>'제'+(d+1)+'사단 예하')],parents.indexOf(parentDivision)+1,j=>{parentDivision=parents[j-1]??independent;render()})
 const menu=plans[level]
 const ok=c.men>=need&&c.cash>=cost&&cities.includes(level===2?base:c.theaters[front].base)
 return button('‹ 군단 일람',()=>openArmy(front,'list'),'menu')+'<h2>부대 창설 '+hint('부대 창설')+'</h2><nav>'+names.map((n,k)=>button(n,()=>createMenu(front,k),level===k?'on':'')).join('')+'</nav>'+
 '<div class="line">'+(level===2?'주둔지 '+select(cities.map(i=>towns[i][0]),cities.indexOf(base),j=>{base=cities[j];render()}):'배속 '+select(fronts.slice(0,c.theaters.length),front,j=>{front=j;parentDivision=independent;render()}))+'</div>'+(level===2?'':'<div class="line">'+status+hint('독립편제')+'</div>')+
 menu.map(([n,,desc],j)=>button('<b>'+n+['여단','사단','군단'][level]+'</b><small>'+desc+'</small>',()=>{plan=j;render()},'template '+(plan===j?'on':''))).join('')+
 '<article><h2>'+name+'</h2>'+groups.map((group,j)=>'<p>'+(level===2?'제'+(divisions(c)+1+j)+'사단 · ':'')+group.map(k=>types[k]+'여단').join(' + ')+'</p>').join('')+
 '<div>인원 '+num(need)+' / '+num(c.men)+'명</div><div>국고 '+num(cost)+' / '+num(c.cash)+'</div><p>편성 '+(quick?'18시간 · 물자 +20%':'24시간')+' · 지휘관 자동 임명 · 전차와 야포는 이후 보급</p>'+
 (ok?button(name+' 창설',()=>{
 if(confirm(name+' 창설에 '+num(need)+'명과 국고 '+num(cost)+'을 사용합니다. 진행할까요?')){
 let dest
 save(s=>{dest=raise(s,level,plan,front,base,freeDivision,parentDivision)},()=>{front=dest;view='detail';modal.scrollTop=0})
 }
 },'on'):'<p class="danger">인원·국고 또는 보급로가 부족합니다.</p>')+'</article>'
}
function army(){
 if(view==='list')return catalog()
 if(view==='create')return builder()
 const c=country(),t=c.theaters[front],groups=formations(c,front)
 const alert=readiness(g,front)
 const indices=groups.flatMap(e=>e[1]),ready=indices.filter(i=>c.units[i].arrival<=g.time)
 return '<div class="line">'+button('‹ 군단 일람',()=>openArmy(front,'list'))+button('＋ 예하 부대 창설',()=>createMenu(front,1))+'</div>'+marchPanel(c,front)+regionPanel(c,front)+deployment(c,front)+
 (alert?'<p class="danger">'+alert.title+' · '+alert.detail+'</p>':'')+'<article><div class="line"><h2>'+fronts[front]+' · '+towns[t.base][0]+'</h2><b>'+groups.filter(([d])=>d!==independent).length+'개 사단 · 보급 '+t.ratio+'%</b></div><small>'+(regional(c,front)?'권역사령관 '+officerLabel(regional(c,front))+'　':'')+'군단장 '+officerLabel(leader(c,2,front))+'</small>'+
 ledger(indices.map(i=>c.units[i]),t)+'<small>평시 정원·장비·사기·보급 충족 기준. 이동 중인 여단은 제외됩니다. 지휘관과 지형 효과는 별도입니다.</small><p>매일 자동 충원 · 결원율 높은 순 · 대기 '+num(c.men)+'명</p>'+manual(reinforce(ready))+
 '<div class="line"><b>예하 편제</b>'+hint('재편·배속')+'</div><div class="tree">'+groups.map(entry=>division(c,entry)).join('')+'</div>'+
 (front!==2?button('＋ 예비전력 배속',()=>openArmy(2),'menu'):'<p>사단을 열어 지원할 군단을 선택하세요.</p>')+'</article>'+
 '<article><b>군수 지원</b>'+(t.boost>g.time?' · 긴급 보급 '+hours(t.boost):'')+stage('보급 우선',t.supply,(a,j)=>a.theaters[front].supply=j)+distribution(c,'supply')+stage('충원 우선',t.recruit,(a,j)=>a.theaters[front].recruit=j)+distribution(c,'recruit')+button('긴급 보급 · 150 C',()=>edit(s=>spend(s,2,front)))+'</article>'
}
const position=j=>{
 const c=country(),rank=c.staff[j].rank,n=j-slot(c,rank,0)
 if(rank===0)return '제'+(n+1)+'여단장'
 if(rank===1){const u=c.units.find(u=>u.division===n);return u?'제'+(n+1)+(u.free?'독립사단장':'사단장'):'보직 대기'}
 if(rank===2)return n===2?'전략예비대장':fronts[n]+'장'
 const members=subordinate(c,n)
 return members.length?'제'+(n+1)+'권역사령관 · '+members.map(f=>fronts[f]).join(' / '):'보직 대기'
}
function gradeMenu(h,i){
 const choices=[1,-1].filter(d=>grades[h.grade+d]).map(d=>{
  const label=grades[h.grade+d]+' '+(d>0?'진급':'강등')
  return button(label,()=>{
   if(confirm(officerLabel(h)+' → '+label+' · 보직은 유지됩니다.'))edit(s=>changeGrade(s,i,d))
  })
 })
 return '<details><summary>계급 변경 · '+grades[h.grade]+'</summary>'+hint('인사국')+'<nav>'+choices.join('')+'</nav></details>'
}
function people(){
 const c=country()
 return '<nav>'+['전체','관심','추천'].map((s,i)=>button(s,()=>{filter=i;render()},i===filter?'on':'')).join('')+'</nav><div class="line">교육 '+hint('교육')+' 보직 교환 '+hint('보직 교환')+'</div><p>관심 장교는 자동 인사에서 제외됩니다. 전공 2회 이상이면 추천 명단에 오릅니다.</p>'+
 (c.staff.map((h,i)=>{
  if(filter===1&&!h.watch||filter===2&&(h.merit<2||h.grade===3))return ''
  const n=h.id%16
  return '<article><div class="person"><div class="face" style="--face:'+n%4*100/3+'% '+Math.floor(n/4)*100/3+'%"></div><div><b>'+officerLabel(h)+'</b><small>'+position(i)+' · '+h.age+'세 · '+traits[h.trait]+'</small><small>권력욕 '+profile(h).ambition+' / 100 · '+profile(h).career+'</small>'+h.fights+'전 '+h.wins+'승 · 전공 '+h.merit+'회<small>'+(h.fights>=3?types[h.specialty]+' 특화':'특성 관찰 중')+'</small></div></div><nav>'+button(h.watch?'★ 관심 해제':'☆ 관심 등록',()=>edit((s,a)=>{a.staff[i].watch=!h.watch}))+button('교육 '+h.training+'/2 · 400 C',()=>edit(s=>spend(s,4,i)))+'</nav>'+
 gradeMenu(h,i)+(h.ready>g.time?'인수인계 중 · '+hours(h.ready):'<details><summary>보직 교환 · 계급 유지</summary><p>최대 두 단계 · 일반 교체 24시간, 긴급 즉시</p>'+swap(i,c)+'</details>')+'</article>'
 }).reverse().join('')||'<p>대상자가 없습니다.</p>')
}
function swap(i,c){
 let target=i
 return select(c.staff.map((h,j)=>position(j)+' · '+officerLabel(h)),i,j=>{target=j})+'<nav>'+[false,true].map(v=>button(v?'긴급 80 C':'일반 교체',()=>edit((s,a)=>exchange(s,a,i,target,v)))).join('')+'</nav>'
}
function policy(){
 const c=country()
 return budget()+'<p>매일 자정에 점진적으로 반영됩니다. 높은 세율과 징병률은 도시 불만을 높입니다.</p>'+['세율','징병률','군비 지출','산업 투자'].map((label,i)=>stage(label,c.policy[i],(a,j)=>a.policy[i]=j)+preview(c,i)).join('')+
 '<h2>외교 '+hint('외교')+'</h2><p>전쟁 피로 '+Math.round(c.wear)+' / 100 · 생산·세수·징병 효율 −'+(c.wear*.3).toFixed(1)+'%</p>'+g.wars.filter(w=>[w.a,w.b].includes(g.player)).map(w=>{
  const k=g.wars.indexOf(w)
  return '<div class="line row">'+names[w.a===g.player?w.b:w.a]+' · '+phases[w.state]+(w.until>g.time?hours(w.until)+' 후 변경':button(w.state===2?'휴전':'선전포고',()=>{if(confirm('외교 상태를 변경할까요?'))edit(s=>diplomacy(s,s.wars[k],w.state===2?3:2))}))+'</div>'
 }).join('')+investments()+button('국가 특별지원 · 7일간 불만 완화 600 C',()=>edit(s=>spend(s,5)))
}
function records(){
 return situation(brief(g))+appointmentCard()+'<article>오늘 '+g.answers+'문제 · 획득 '+g.earned+' / 100 C<p>출석 10 C, 풀이당 1 C · 한국·일본 자정 기준<br>미학습 3일째부터 매일 효율 3%p 감소, 최대 20%p. 10문제당 3%p, 하루 최대 6%p 회복.</p></article><p>게임은 이 기기에만 저장됩니다. 기기 변경이나 삭제 전에 파일 앱의 iCloud Drive 등에 보관하세요. 학습 백업은 별도입니다.</p>'+button('게임 백업 내보내기',download)+restore()+'<h2>전황 보고</h2>'+brief(g).map(reportCard).join('')+'<h2>최근 기록</h2>'+logs(50)
}
function restore(){return '<label class="file">게임 백업 복원<input type="file" hidden accept=".json,application/json"></label>'}
async function download(){
 try{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([await backup(g)],{type:'application/json'}))
  a.download='strategy-'+g.day+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 }catch(e){message(e.message)}
}
async function restoreFile(file){
 if(!file)return
 try{
  if(file.size>2000000)throw Error('파일 크기 초과')
  const data=await unpack(await file.text())
  if(confirm(names[data.player]+' 게임으로 교체합니다. 현재 진행은 사라집니다. 학습 데이터는 유지됩니다.'))
   await save((_,now)=>advance(data,now,counts()),()=>{page=0;listing=false;cityOpen=false;zoom=false;city=capital(data.player)})
 }catch(e){message('복원 실패 · '+e.message)}
}
const archive=document.getElementById('archiveStrategy')
;(archive||document.getElementById('openStrategy')).onclick=async()=>{
 if(window.memoryStudySession?.isActive())return
 modal.showModal();main.innerHTML='<button id="close">학습으로</button><p id="note">전황 확인 중…</p>'
 root.querySelector('#close').onclick=()=>modal.close()
 await save(null,()=>{page=0;listing=false;cityOpen=false;zoom=false;city=capital(g?.player||0)})
}
document.addEventListener('visibilitychange',()=>{if(modal.open&&!document.hidden)save()})
if(!archive)document.getElementById('openStrategy').hidden=false
function budget(){
 const q=forecast(g,g.player)
 return '<article><h2>내일 국고 예상</h2><div class="line"><b>세입 +'+num(q.income)+'</b><strong>순수지 '+(q.net>=0?'+':'')+num(q.net)+'</strong></div><p>행정 '+num(q.admin)+' · 군비 '+num(q.military)+' · 산업 '+num(q.industry)+' · 도시 개발 '+num(q.cost)+'</p><small>국고 잔액 '+num(Math.min(999999,Math.max(0,country().cash+q.net)))+' · 집중 투자 '+q.owned.filter(x=>x.focus===2).length+'곳</small></article>'
}
function preview(c,i){
 return '<small>'+[0,1,2].map(v=>{
  const p=c.policy.slice();p[i]=v
  const q=forecast(g,g.player,p)
  return ['낮음','보통','높음'][v]+'　'+['세입 '+num(q.income)+' · 불만 '+q.anger.toFixed(2),'징병 '+num(q.men)+'명 · 불만 '+q.anger.toFixed(2),'국고 −'+num(q.military)+' · 생산 '+Math.round(q.production*100)+'%','국고 −'+num(q.industry)+' · 기본 발전 '+q.growth.toFixed(2)][i]
 }).join('<br>')+'</small>'
}
function investments(){
 const q=forecast(g,g.player)
 return '<h2>도시 개발 계획 '+hint('도시 개발','내일 개발비 '+num(q.cost)+' · 예상 순수지 '+num(q.net))+'</h2><p>모든 도시를 집중 투자로 설정할 수 있습니다. 비용은 매일 국고에서 차감됩니다. 국고가 바닥나면 발전도가 하락합니다.</p>'+
 g.cities.map((x,i)=>{
 if(x.owner!==g.player)return ''
 const delta=growthFor(q,x)
 return '<article><b>'+towns[i][0]+' · '+role(i)+'</b><small>발전 '+x.dev.toFixed(2)+' / 100 · 불만 '+x.anger.toFixed(1)+'</small><progress max="100" value="'+x.dev+'"></progress><nav class="levels">'+['유지','일반 투자','집중 투자'].map((label,j)=>button(label+'<br>'+j*100+' / 일',()=>edit(s=>{s.cities[i].focus=j}),x.focus===j?'on':'')).join('')+'</nav><p>내일 발전 '+(delta>=0?'+':'')+delta.toFixed(2)+(delta>0?' · 현 속도로 약 '+Math.ceil((100-x.dev)/delta)+'일 후 완료':'')+'</p><nav>'+button('불만 −20<br>100 C',()=>edit(s=>spend(s,1,i)))+button('발전 +5<br>300 C',()=>edit(s=>spend(s,3,i)))+'</nav></article>'
 }).join('')
}
