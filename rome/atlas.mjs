import {siege} from './siege.mjs'
import {standings,location,player,title as factionName,route,locked} from './frontier.mjs'
import {terrain} from './combat.mjs'
import {pool} from './estate.mjs'
import {plan,faction,factions,defense,threat,mobilize,quotas,rates,budget,farm} from './war.mjs'
import {income} from './realm.mjs'
const sign=x=>x>0?'+'+x:String(x)
function council(s,btn){
 const {raid}=s.war,{ranked,stats}=standings(s)
 const us=stats[player]
 let h='<h3>열강 순위 · 아르데아 '+(ranked.indexOf(us)+1)+'위 / '+ranked.length+'</h3>'
 if(raid)h+='<article><b>'+factions[raid.enemy]+' · '+towns[raid.j][0]+' 침공</b><p>자동 방어까지 '+(raid.due-s.date)+'일 · 방어 '+defense(s)+' / 적 '+threat(raid)+'</p>'+btn('guard '+raid.j,raid.guard?'방비 완료':'방어 +100 · 금화 90',raid.guard||s.stock[0]<90)+'</article>'
 h+='<p>거점당 40점 + 방어력 · 인접 세력 중 국력이 절반~두 배인 가장 가까운 상대를 라이벌로 지정합니다.</p><small>주변 세력은 국경과 위협도에 따라 개입합니다. 라이벌은 더 자주, 더 강하게 견제합니다.</small>'
 const row=a=>'<article><b>'+(ranked.indexOf(a)+1)+'위　'+factionName(a.id)+'</b> · '+a.count+'곳 / '+a.score+'점<small>라이벌　'+(a.rival?factionName(a.rival):'없음')+'</small></article>'
 return h+'<h3>우리 국경</h3>'+row(us)+ranked.filter(a=>us.near.has(a.id)).map(row).join('')+'<h3>상위 20세력</h3>'+ranked.slice(0,20).map(row).join('')
}
function battlePanel(s,m){
 const r=siege(s,m,Date.now())
 const last=r.rows.at(-1)
 const aid=r.aid?factions[r.aid.id]+(r.arrived?' 참전 · 방어 +'+r.aid.force:' 이동 중 · '+Math.max(0,Math.ceil((r.aid.at-Date.now())/60000))+'분 후 도착'):r.done>=3?'외부 개입 없음':'참전 미확정'
 return '<div class="battle"><b>'+r.stage+' · 공성 '+r.percent+'%</b><progress max="100" value="'+r.percent+'"></progress>'+
 '<small>'+aid+' · 농민병 '+m.plan.levy+'명<br>누적 공격 '+r.attack+' / 방어 '+r.defense+' · 사기 '+(last?.spirit??100)+' 대 '+(last?.enemy??100)+'</small>'+
 r.rows.map(x=>'<span>'+x.name+' '+(x.impact?'+'+x.impact:'완료')+'</span>').join('')+'</div>'
}
function markers(s,j,world=false){
 return s.units.flatMap((u,i)=>u.men&&(world?district(Math.max(0,location(s,i)))===j:Math.max(0,location(s,i))===j)?[i+1]:[]).join('·')
}
function positions(s,btn){
 return '<div class="forces">'+s.units.map((u,i)=>{
  if(!u.men)return ''
  const j=location(s,i),end=s.mission?.i===i?s.mission.end:u.move?.end
  const action=s.mission?.i===i?(s.mission.plan?.siege&&end-Date.now()<=s.mission.plan.siege*60000?'공성':'진군'):u.move?'이동':j<0?'본영':'외곽 야영'
  return btn('locate '+i,troops[i]+' · '+u.men+'명　'+towns[Math.max(0,j)][0]+' '+action+(end?' · '+Math.max(0,Math.ceil((end-Date.now())/60000))+'분':''))
 }).join('')+'</div>'
}
function campsite(s,unit,j,btn){
 const u=s.units[unit],trip=route(s,unit,j),back=route(s,unit,-1)
 if(!s.held[j]&&!approach(s,j))return ''
 return '<nav>'+troops.map((t,i)=>btn('unitPick '+i,t,!s.units[i].men,unit===i?'on':'')).join('')+'</nav>'+
 (locked(s,unit)||!u.men?'':(trip?btn('camp '+unit+' '+j,'외곽 야영 · '+trip.minutes+'분 / 식량 '+trip.food,s.stock[3]<trip.food):'')+
 (back?btn('camp '+unit+' -1','본영 복귀 · '+back.minutes+'분'):'')+
 '<small>야영은 점령 없이 가능 · 현지 전원, 인접 거점 절반 방어 · 모집·훈련은 본영에서</small>')
}
function muster(s,btn){
 const a=budget(s),net=income(s),w=s.war,available=pool(s)
 let h='<h3>농민병 '+a.levy+' / 농민 '+a.farmers+'명</h3><p>하루 순증감 · 금화 '+sign(net[0])+' · 식량 '+sign(net[3])+'</p><small>군단별 설정에 따라 마을 번호순 최대 80명 동행 · 20명당 소집 1분 · 동원 1명당 즉시 2금, 매일 1금과 식량 1 추가 소모 · 원정 중 변경 불가 · 고갈 시 귀환 후 다음 정산에 자동 해산</small>'
 h+='<h3>농업 세율 · 하루 세수와 기본 불만</h3><nav>'+rates.map((rate,i)=>btn('tax '+i,rate+'%<small>'+budget(s,i).revenue+'금<br>불만 '+[-5,-2,'+4'][i]+'</small>',false,i===w.tax?'on':'')).join('')+'</nav><small>마을 식량 적자 시 불만 +3 · 65부터 감산 · 90에 봉기</small>'
 return h+s.held.flatMap((held,j)=>{
  if(!held)return []
  const v=w.villages[j],b=farm(s,j)
  return '<article><b>'+towns[j][0]+' · 동원 '+b.levy+'명</b><p>경작 '+(v.farmers-b.levy)+'명 · 전사 누계 '+v.dead+'명 · 불만 '+v.unrest+'</p><small>비옥도 '+b.fertile+'% · 수확 '+b.harvest+' · 세금 '+b.revenue+'금<br>즉시 비용과 변경 후 마을 농업 일일 수지</small><nav>'+quotas.map((q,k)=>{
   const c=mobilize(s,j,k)
   return btn('levy '+j+' '+k,(q?q+'%':'해산')+'<small>'+c.men+'명<br>'+c.fee+'금<br>금 '+sign(c.gold)+'<br>식 '+sign(c.food)+'</small>',!!s.mission||c.men-v.levy>available||c.fee>s.stock[0]||c.men===v.levy,c.men===v.levy?'on':'')
  }).join('')+'</nav></article>'
 }).join('')
}
import {districts,provinces,towns,district,capital,province,roads,gates,approach,itinerary,routes,policies,yields,count} from './world.mjs'
import {leader,person,assignable,skills} from './gens.mjs'
import {power,troops} from './realm.mjs'

const colors={가도:'#b7aa85',강교:'#9ccfca',산길:'#d29a66',항로:'#7fb5e4',사막길:'#dfbd62'}
const names=['금화','목재','철','식량']
const local=[[49,39],[19,18],[79,18],[18,45],[50,12],[81,48],[20,72],[45,68],[48,91],[80,82]]
const standard=[[50,12],[21,24],[79,24],[23,44],[77,44],[39,59],[72,64],[17,74],[79,87],[46,87]]
const mapLine=(a,b,t,w)=>'<line x1="'+a[0]+'" y1="'+a[1]+'" x2="'+b[0]+'" y2="'+b[1]+'" stroke="'+colors[t]+'" stroke-width="'+w+'" '+(t==='항로'?'stroke-dasharray="3 2"':'')+'/>'
const badge=(s,i)=>s.held[i]?'점령':approach(s,i)?'인접':'미확보'
const mark=(s,i)=>s.held[i]?'held':approach(s,i)?'near':''
const pos=(x,y)=>'style="left:'+x+'%;top:'+y+'%"'
function detail(s,j){
 const d=district(j),points=d===0?local:standard
 let lanes='',pins=''
 for(const [n,[x,y]] of points.entries()){
  const id=d*10+n
  for(const e of roads[id])if(e.to>id&&district(e.to)===d)lanes+=mapLine([x,y],points[e.to%10],e.type,.65)
  const title=towns[id][0]
  const cross=roads[id].some(e=>district(e.to)!==d)
  pins+='<button data-do="siteMap '+id+'" class="pin '+mark(s,id)+(j===id?' focus':'')+'" '+pos(x,y)+' aria-label="'+title+' '+badge(s,id)+'">'+(markers(s,id)?'⚑'+markers(s,id)+' ':'')+(cross?'◆ ':'')+title.split(' ').at(-1)+'</button>'
 }
 return '<div class="localMap"><svg viewBox="0 0 100 100" preserveAspectRatio="none">'+lanes+'</svg>'+pins+'</div><small>◆ 권역 통로　녹색 점령　금색 진격 가능</small>'
}
// Hand-drawn schematic coastline in longitude / latitude space.
const land='M-12 60H48V22H-12V35L-6 36 -9 39 -9 43 -2 43 -1 46 -5 48 2 51 8 54 9 57 12 57 11 54 17 55 23 54 24 57 30 60Z M-12 36L-5 35 0 35 10 37 11 34 17 31 21 33 25 31 32 31 35 34 36 36 31 36 29 37 27 37 26 40 29 41 25 41 24 39 23 37 21 37 20 40 19 42 14 45 12 45 13 43 16 42 18 40 16 40 15 38 14 41 12 42 9 44.5 7 44 4 43 3 42 0 40 -1 37 -5 36Z M28 41L29 44 32 46 35 45 37 47 42 42 36 41 33 42Z'
const islands='M-5 50L-3 52 -5 53 -3 55 -5 58 -2 59 0 56 0 53 2 52 1 51Z M-10 51L-10 54 -7 55 -6 53 -7 51Z M8 41L9 43 10 40 9 39 8 39Z M12 38L15.5 38 15 36.5Z'
function overview(s,j){
 const d=district(j),region=districts[d].r
 const xy=i=>[(districts[i].x+12)*10,(60-districts[i].y)*13]
 const labels=provinces.map((name,r)=>{
  const [x,y]=[[231,232],[130,167],[86,236],[102,90],[236,123],[327,235],[435,257],[427,383],[168,338],[503,318],[376,147]][r]
  return '<text x="'+x+'" y="'+(y-12)+'" text-anchor="middle" style="fill:#fff0cd;font-size:17px;paint-order:stroke;stroke:#171915;stroke-width:3">'+name+'</text>'
 }).join('')
 const edges=gates.map(([a,b,t])=>mapLine(xy(district(a)),xy(district(b)),t,1.5)).join('')
 const pins=districts.map((v,i)=>{
  const [x,y]=xy(i)
  const held=s.held.slice(10*i,10*i+10).some(Boolean)
  const mark=markers(s,i,true)
  return (mark?'<text x="'+(x+5)+'" y="'+(y+20)+'" style="fill:#ffdf83;font:bold 22px serif;stroke:#111;stroke-width:4;paint-order:stroke">⚑'+mark+'</text>':'')+'<circle cx="'+x+'" cy="'+y+'" r="'+(i===d?6:v.r===region?4:2.6)+'" fill="'+(i===d?'#ffcf6c':held?'#93d596':v.r===region?'#ffe9b3':'#aba38b')+'" stroke="#282218"/>'
 }).join('')
 return '<svg class="sea" viewBox="0 0 600 494" role="img" aria-label="지중해 세계지도"><g transform="translate(120 780) scale(10 -13)" fill="#454734" stroke="#9b8961" stroke-width=".15"><path fill-rule="evenodd" d="'+land+'"/><path d="'+islands+'"/></g>'+edges+pins+labels+
 '<text x="136" y="313">지 중 해</text><text x="418" y="215">흑 해</text></svg><small>⚑ 군단 위치·목표　녹색 점령　점선 항로 · 지도를 눌러 권역 이동</small>'
}
export function nearest(x,y){
 let best=Infinity,index=0
 districts.forEach((d,i)=>{
  const dist=((d.x+12)*10-x*600)**2+((60-d.y)*13-y*494)**2
  if(dist<best){index=i;best=dist}
 })
 return capital(index)
}
export function results(s,query,btn){
 const ids=towns.map((_,i)=>i).filter(i=>towns[i][0].includes(query))
 return '<small>'+ids.length+'개 검색 · 최대 30개 표시</small>'+ids.slice(0,30).map(i=>btn('siteMap '+i,towns[i][0]+' · '+badge(s,i))).join('')
}
function government(s,r,btn){
 const n=count(s,r),p=leader(s,r+4),post=r+4
 const daily=yields(s,r).map((v,i)=>v?names[i]+' +'+v:'').filter(Boolean).join(' · ')
 let html='<article><b>'+provinces[r]+' · '+n+' / '+districts.filter(v=>v.r===r).length*10+'곳</b><small>속주 일일 생산 · '+(daily||'없음')+'</small>'
 if(n<3)return html+'<p>거점 '+(3-n)+'개를 더 확보하면 총독을 임명할 수 있습니다.</p></article>'
 if(p)html+=btn('profile '+p.id,'총독 '+person(p)+' · '+skills[p.skill])+'<p>자동 통치 방침</p><nav>'+policies.map((name,k)=>btn('policy '+r+' '+k,name,false,k===s.policy[r]?'on':'')).join('')+'</nav><small>균형 외 방침은 해당 생산 +35%, 나머지 −15% · 군수는 철</small>'
 const list=s.gens.people.filter(q=>assignable(s,q).includes(post))
 return html+'<details '+(!p?'open':'')+'><summary>총독 '+(p?'교체':'임명')+'</summary><small>거점당 금화 +2, 총독 역량에 따라 생산 증가 · 매년 복무와 가문 공적 자동 기록</small>'+
 (list.map(q=>btn('appoint '+q.id+' '+post,person(q)+' · '+skills[q.skill]+' · '+q.wins+'승')).join('')||'후보 없음')+'</details></article>'
}
export function atlas(s,unit,j,mode,btn){
 const d=district(j),r=province(j),m=s.mission
 const opts=(items,k)=>items.map(([i,v])=>'<option value="'+i+'" '+(i===k?'selected':'')+'>'+v+'</option>').join('')
 const front=towns.map((_,i)=>i).filter(i=>!s.held[i]&&approach(s,i))
 const select='<div class="choose"><select aria-label="속주 선택" id="prov">'+opts(provinces.map((v,i)=>[i,v+' '+count(s,i)]),r)+'</select><select aria-label="권역 선택" id="area">'+opts(districts.flatMap((v,i)=>v.r===r?[[i,v.name]]:[]),d)+'</select></div>'
 let html='<nav>'+['권역','유럽 지도','진격로','총독'].map((v,i)=>btn('mapMode '+i,v,false,mode===i?'on':'')).join('')+'</nav><nav>'+btn('mapMode 4',s.war.raid?'⚠ 침공 · 순위':'세력 순위',false,mode===4?'on':'')+btn('mapMode 5','농민 동원',false,mode===5?'on':'')+'</nav>'+(mode<4?select:'')+
 (m?'<h3>'+troops[m.i]+' → '+towns[m.j][0]+' · '+Math.max(0,Math.ceil((m.end-Date.now())/60000))+'분 남음</h3>':'')
 if(m?.plan?.strike)html+='<aside>'+factions[m.plan.strike.id]+' 역습 · '+towns[m.plan.strike.j][0]+' 방어 필요 '+m.plan.strike.force+btn('siteMap '+m.plan.strike.j,'방어 거점 보기')+'</aside>'
 if(m?.plan?.fight)html+=battlePanel(s,m)
 else if(m?.plan)html+='<small>농민병 '+m.plan.levy+'명 포함 · 수송 '+m.plan.trains+'개 조 '+m.plan.porters+'명 · 식량 '+m.plan.food+(m.plan.aid?'<br>'+towns[m.plan.aid.from][0]+' 참전 · '+(Date.now()>=m.reliefAt?'합류':Math.ceil((m.reliefAt-Date.now())/60000)+'분 후 도착'):'')+'</small>'
 if(mode===4)return html+council(s,btn)
 if(mode===5)return html+muster(s,btn)
 if(mode===3)return html+government(s,r,btn)+'<h3>관할 속주</h3>'+provinces.map((v,k)=>count(s,k)?btn('govern '+k,v+' · '+count(s,k)+'곳 · '+(leader(s,4+k)?person(leader(s,4+k)):'미임명')):'').join('')
 if(mode===1)return html+overview(s,j)+btn('tab 0','아르데아 영지 열기 ›',false,'capital')+positions(s,btn)+'<h3>'+districts[d].name+' 권역</h3>'+btn('siteMap '+j,'권역 열기')+'<input type="search" placeholder="전체 1,080개 거점 검색" aria-label="거점 검색"><div id="matches"></div>'+districts.map((v,i)=>v.r===r?btn('siteMap '+capital(i),v.name+' · '+s.held.slice(10*i,10*i+10).filter(Boolean).length+' / 10'):'').join('')
 if(mode===2)return html+'<h3>진격 가능 · '+front.length+'곳</h3>'+front.sort((a,b)=>(province(a)!==r)-(province(b)!==r)).map(i=>btn('siteMap '+i,towns[i][0]+' · '+approach(s,i).type+' · 방어 '+towns[i][2])).join('')
 const [name,bonus,def]=towns[j],via=approach(s,j)
 html+=detail(s,j)+'<article><b>'+name+' · '+(s.held[j]?'점령':('방어 '+def))+'</b><small>'+faction(s,j)+' · '+bonus+'</small>'
 if(!j)html+=btn('tab 0','아르데아 영지 열기 ›')
 html+=positions(s,btn)+campsite(s,unit,j,btn)
 if(m?.j===j)html+='<small>교전 중 · 주변 세력과 수비 상황에 따라 종료 시 결과가 달라집니다.</small>'
 else if(!s.held[j]&&via){
  const {duration:minutes,food,attack,porters,trains,levy,aid,limit,fight,siege,strike}=plan(s,unit,j,power(s,unit,j))
  const required=def+(aid&&aid.minutes<=minutes?aid.force:0)
  const at=s.units[unit].at,wrong=at>=0&&at!==j&&at!==via.to
  html+=(wrong?'<aside>먼저 목표 외곽으로 이동하거나 본영에 복귀하세요.</aside>':'')+
  (strike?'<aside>'+factions[strike.id]+' 역습 예상 · '+towns[strike.j][0]+' / 적 '+strike.force+' · 야영군으로 방어 가능</aside>':'')+
  '<small>'+towns[via.to][0]+' → '+via.type+' · '+minutes+'분 (공성 '+siege+'분 포함) · 식량 '+food+'<br>'+terrain[fight.land]+' · 보급 적정 '+limit+'명<br>적 중보 / 창 / 궁 / 기병 비율 '+fight.enemy.join('/')+'<br>예상 전력 '+attack+' / 필요 '+required+'<br>농민병 '+levy+'명 동행 · 수송 '+trains+'개 조 '+porters+'명 전투 제외<br>'+(aid?factions[aid.id]+(aid.rival?' 라이벌':'')+' 개입 가능 · 방어 +'+aid.force:'주변 세력 개입 가능')+'</small>'+
  btn('march '+unit+' '+j,attack>=required?'우세 예상 · 출정':'출정 · 패배 예상',!!m||wrong||locked(s,unit)||s.stock[3]<food||s.units[unit].men<20)+
  '<small>상비군 최소 20명 · 적정 규모 초과 시 전력 감소 · 병종·치료소에 따라 손실 변동</small>'
 }else if(!s.held[j]){
  const path=itinerary(s,j)
  html+='<p>길목 '+(path.length-2)+'곳을 먼저 확보하세요.</p><small>'+path.map(k=>towns[k][0]).join(' → ')+'</small>'+btn('siteMap '+path[1],'첫 목표 · '+towns[path[1]][0])
 }
 return html+'</article><b>연결 거점</b>'+roads[j].map(e=>btn('siteMap '+e.to,towns[e.to][0]+' · '+e.type+' · '+badge(s,e.to))).join('')
}
