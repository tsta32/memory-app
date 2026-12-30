import {plan} from './war.mjs'
import {atlas,nearest,results} from './atlas.mjs'
import {districts,capital} from './world.mjs'
import {successor} from './gens.mjs'
let focus=1,mapMode=0
import {registry} from './registry.mjs'
import {leader,person,programs,posts,dominance} from './gens.mjs'
let view='people',target=0,category=0
import '../strategy/game.mjs'
import {activity,day} from '../strategy/engine.mjs'
import {buildings,troops,towns,cost,income,recruit,power,found,act,settle,validate,migrate,pack,unpack} from './realm.mjs'

const root=document.createElement('div').attachShadow({mode:'open'})
document.body.append(root.host)
root.innerHTML='<link rel="stylesheet" href="rome/game.css"><dialog aria-label="로마 영지"><main></main></dialog>'
const modal=root.querySelector('dialog'),main=root.querySelector('main')
let state,rev=0,busy=false,tab=0,site=-1,unit=0,filter=-1
const entry=document.getElementById('openStrategy')
entry.hidden=false
entry.onclick=()=>{
 if(window.memoryStudySession?.isActive()||busy)return
 tab=2;mapMode=1;focus=0;unit=0;site=-1;filter=-1
 modal.showModal()
 main.innerHTML='<button data-do="close">학습으로</button>'
 update()
}
// A separate database avoids touching either of the European campaign slots.
function transact(command,restore){
 const counts=activity(localStorage.getItem('srs_settings_v1'))
 return new Promise((resolve,reject)=>{
  const open=indexedDB.open('ardea-local',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('realm')
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const db=open.result,tx=db.transaction('realm','readwrite'),store=tx.objectStore('realm'),req=store.get('v1')
   let next,problem
   tx.oncomplete=()=>{db.close();resolve(next)}
   tx.onabort=()=>{db.close();reject(problem||tx.error)}
   req.onsuccess=()=>{
    try{
     const now=Date.now(),old=req.result
     if((command||restore)&&rev!==(old?.rev||0))throw Error('다른 창에서 변경했습니다. 다시 열어주세요.')
     const s=restore||old?.state||found(day(now))
     const legacy=!Object.hasOwn(s,"copies")
     validate(migrate(s),now)
     // Opening a second tab must not invalidate a reader unless time or rewards advanced.
     const before=old&&!legacy&&!command&&!restore?JSON.stringify(s):null
     settle(s,now,counts)
     if(before!==null&&before===JSON.stringify(s)){next=old;return}
     if(command)act(s,now,command)
     next={state:validate(s,now),rev:(old?.rev||0)+1}
     store.put(next,'v1')
    }catch(e){problem=e;tx.abort()}
   }
  }
 })
}
async function update(command,restore){
 if(busy)return
 busy=true
 try{
  const result=await transact(command,restore)
  state=result.state;rev=result.rev
  if(command?.[0]==='educate'&&command[2]===6){view='profile';target=state.gens.people.length-1}
  if(command?.[0]==='noble'){view='house';target=state.gens.people[command[1]].house}
  if(command?.[0]==='build')site=command[1]
  if(restore){tab=2;mapMode=1;focus=0;site=-1;filter=-1}
  render()
 }catch(e){alert(e?.message||'저장 공간을 확인하세요.')}
 finally{busy=false}
}
const names=['금화','목재','철','식량','학습']
const fmt=a=>a.map((v,i)=>v?names[i]+' '+v:'').filter(Boolean).join(' · ')
const btn=(cmd,label,off=false,cls='')=>'<button class="'+cls+'" data-do="'+cmd+'" '+(off?'disabled':'')+'>'+label+'</button>'
const sprite=i=>'<i class="soldier s'+i+'"></i>'
import {kinds,roles,weapons,templates,plots,sum,repeat,ready,slots,block,cap,deal,pool,upkeep,unlock} from './estate.mjs'
import {morale,command,matrix} from './combat.mjs'
let zoom=1,buildingMode=false
const icon=(i,n=1)=>'<i class="structure '+(n<=(i?3:1)?'rural':n>=(i?7:4)?'imperial':'urban')+'" style="background-position:'+i%4*100/3+'% '+Math.floor(i/4)*50+'%;--tier:'+n+'"></i>'
const level=n=>['','Ⅰ','Ⅱ','Ⅲ','Ⅳ','Ⅴ','Ⅵ','Ⅶ','Ⅷ','Ⅸ','Ⅹ'][n]
const short=['세수 · 건물 해금','모집 · 훈련','장비 강화','군량 비축','기병 · 행군','식량 생산','목재 생산','철 생산','거래 · 금화','손실 감소','침공 방어','장교 성장']
function effect(i,n,c){
 return ['금화 +'+80*n+'/일 · 부지 '+(3+3*n)+'칸 · 시설 최대 '+2*n+'단계',
 '하루 '+c*(1+Math.floor(n/3))+'회 · 훈련 한도 '+n+' · 신병 훈련 '+Math.floor(n/3)+'단계 · 모집비 −'+4*Math.max(0,n-1)+'%',
 '장비 최대 '+n+'단계','식량 '+(1000+1500*n)+' 비축 · 수송 기준 +'+180*n+'명',
 '기병 모집 · 행군 시간 −'+2.5*n+'% · 수송 기준 +'+100*n+'명',
 '매일 식량 +'+40*n*c,'매일 목재 +'+35*n*c,'매일 철 +'+20*n*c,
 '금화 +'+40*n+'/일 · 자원 20당 '+(55-3*n)+'금','원정 사망 −'+4*n+'%','침공 방어 +'+15*n,'교육 성공률 +'+2*n+'%p (최대 92%)'][i]
}
function village(s){
 const used=sum(s.copies),l=s.level
 let html='<div class="ground"><div class="scene" style="--zoom:'+zoom+'">'
 const order=[6,0,7,1,11,2,9,8,4,5,10,3]
 order.forEach((i,p)=>{
  const n=l[i],c=s.copies[i]
  if(!n&&!buildingMode)return
  const label=buildings[i]+(n?' '+level(n)+(c>1?' ×'+c:''):' ＋')
  html+=btn('site '+i,(n?icon(i,n):'')+'<b>'+label+'</b>',false,(n?'building':'empty')+' pos'+p+(site===i?' chosen':''))
 })
 s.units.forEach((u,i)=>{
  if(!u.men||s.mission?.i===i||u.move||u.at>=0)return
  const line=u.ranks.map((r,k)=>sprite([0,2,1,0][k]).repeat(Math.ceil(r.men/Math.max(20,u.men/5)))).join('')
  html+=btn('unit '+i,'<span aria-label="'+troops[i]+' '+u.men+'명">'+sprite(3)+line+'</span><em>'+troops[i]+' · '+u.men+'</em>',false,'line row'+i)
 })
 html+='</div></div><section class="panel">'
 if(site<0){
  html+='<div class="title">아르데아 · '+used+'/'+plots(s)+'칸'+btn('zoom',zoom===1?'확대':'축소')+btn('plots',buildingMode?'부지 닫기':'건설 모드')+'</div>'
  if(s.units.filter(u=>u.men).length>1&&dominance(s))html+=btn('ranking 0','부관 · 군권 집중 경고 ›',false,'warning')
  return html+'<div class="catalog">'+buildings.map((name,i)=>btn('inspect '+i,icon(i,l[i]||1)+name+' '+(l[i]?level(l[i]):unlock[i]>l[0]?'· 본영 '+level(unlock[i]):'＋')+'<small>'+short[i]+'</small>')).join('')+'</div></section>'
 }
 const n=l[site],c=s.copies[site]
 html+='<div class="title">'+buildings[site]+' '+(n?level(n)+' · '+c+'채':'신축')+btn('site -1','전체 목록')+'</div>'
 if(n)html+='<small>외관　'+(n<=(site?3:1)?'초기 · '+(site?4:2)+'단계에서 발전':n>=(site?7:4)?'후기':'중기 · '+(site?7:4)+'단계에서 발전')+'</small>'
 if(n)html+='<small>현재　'+effect(site,n,c)+'</small>'
 if(site===0)html+='<small>'+ (n<5?'다음 해금 · '+(buildings.filter((_,k)=>unlock[k]===n+1).join(' · ')||'시설 10단계'):'모든 시설 해금')+'</small>'
 if(site===1)html+='<small>1회에 최대 20명 모집 또는 한 병종 훈련 · 오늘 '+ready(s)+'회 남음. 총병력은 인구와 보급에 달려 있습니다.</small>'
 function action(extra){
  const reason=block(s,site,extra),price=cost(s,site,extra),lack=fmt(price.map((v,k)=>Math.max(0,v-s.stock[k])))
  const label=extra?'추가 건설':n?'증축 '+level(n+1):'건설'
  const result=site===1&&extra?'병영 '+(c+1)+'채 · 하루 '+(c+1)*(1+Math.floor(n/3))+'회 · 훈련 한도 유지':effect(site,n+Number(!extra),extra?c+1:c||1)
  if(reason==='최고 단계')return '<small>최고 단계</small>'
  return btn((extra?'extra ':'build ')+site,label+' · '+result+'<small>'+fmt(price)+'</small>'+ (reason||lack?'<strong>'+(reason||lack+' 부족')+'</strong>':''),!!(reason||lack))
 }
 html+=action(false)
 if(n&&repeat.includes(site))html+=action(true)
 if(c>1)html+=btn('remove '+site,'한 채 철거 · 부지 회수',site===1&&s.used>(c-1)*(1+Math.floor(n/3)))
 if(n&&site===8)html+='<nav>'+[1,2,3].map(k=>btn('trade '+k,names[k]+' +20',s.stock[0]<deal(s)||k===3&&s.stock[3]+20>cap(s))).join('')+'</nav>'
 if(n)html+=site===1||site===2?btn('tab 1','군단 편제 · 모집 · 훈련'):site===11?btn('tab 4','인사 관리'):site===4?btn('tab 2','원정 준비'):btn('tab 3','수입 · 기록')
 return html+'</section>'
}
function army(s){
 const u=s.units[unit],away=s.mission?.i===unit||u.move||u.at>=0,goal=sum(u.ranks.map(r=>r.goal))
 const net=income(s),supply=upkeep(s),free=pool(s)
 let h='<nav>'+troops.map((t,i)=>btn('unit '+i,t,false,unit===i?'on':'')).join('')+'</nav><article><h3>'+person(leader(s,unit))+' · '+((away?(u.move?'이동 중':s.mission?.i===unit?'원정 중':'야영 중')+' · ':'')+u.men+' / '+goal+'명')+'</h3>'+
 '<p>'+u.wins+'승 · 사기 '+morale(s)+'% · 적정 지휘 '+command(s,unit)+'명</p>'+
 '<small>훈련·장비는 병종 비중에 따라 전력 +10·+15씩 반영<br>가용 인구 '+free+'명 · 오늘 모집·훈련 '+ready(s)+' / '+slots(s)+'회<br>상비군 유지비 · 매일 금화 '+supply.gold+' / 식량 '+supply.food+'<br>영지 순수지 · '+(fmt(net)||'0')+'</small>'
 if(net[0]<0||net[3]<0)h+='<aside>적자 · 비축분 소진 후 사기 하락, 부족 2일째부터 질병·탈영</aside>'
 if(u.men>command(s,unit))h+='<aside>적정 지휘 규모 초과 · 초과 인원의 전력 −25%</aside>'
 if(!s.level[1])h+=btn('site 1','병영 건설하러 가기')
 h+='<details><summary>편제 변경 · 병종별 정원</summary><select id="preset"><option value="">추천 편제 선택 (100명)</option>'+['표준','중장보병','방어','기동','징집형'].map((v,k)=>'<option value="'+k+'">'+v+'</option>').join('')+'</select>'+
 u.ranks.map((r,k)=>'<label>'+kinds[k]+' '+r.men+'명 / <input type="number" inputmode="numeric" min="'+r.men+'" max="10000" value="'+r.goal+'" aria-label="'+kinds[k]+' 정원"></label>').join('')+
 '<small>현원보다 줄이려면 먼저 전역하세요. 추천안은 현원을 보존합니다.</small>'+btn('formation '+unit,'정원 저장',away)+'</details>'+
 '<details><summary>농민병 배속 · 최대 '+u.levyLimit+'명</summary><small>원정의 농민 동원에서 소집한 인원 중 출정할 인원을 정합니다. 소집 대기 20명당 1분.</small><nav>'+[0,20,40,60,80].map(n=>btn('limit '+unit+' '+n,n+'명',away,u.levyLimit===n?'on':'')).join('')+'</details>'+
 '<details><summary>병종 상성 · 행이 아군</summary><table><tr><th>공격</th>'+kinds.map(t=>'<th>'+t+'</th>').join('')+'</tr>'+matrix.map((a,k)=>'<tr><th>'+kinds[k]+'</th>'+a.map(x=>'<td>'+x+'%</td>').join('')+'</tr>').join('')+'</table></details></article>'
 h+=u.ranks.map((r,k)=>{
  const n=Math.min(20,r.goal-r.men,free),fee=Math.ceil(recruit(s,k)*n/20),price=10+10*r.gear
  return '<article><h3>'+kinds[k]+'　'+r.men+' / '+r.goal+'명 · '+(r.goal?Math.round(r.men*100/r.goal)+'%':'미편성')+'</h3><small>'+roles[k]+'<br>훈련 '+r.training+' / '+s.level[1]+' · '+weapons[k]+' '+r.gear+' / '+s.level[2]+'</small>'+
  (k===3&&!s.level[4]?btn('site 4','마구간 필요'):btn('raise '+unit+' '+k,!n?(free?'정원 충족 · 편제에서 변경':'가용 인구 부족'):!ready(s)?'모집·훈련 횟수 부족':'모집 +'+n+'명 · 금화 '+fee+' / 식량 '+Math.ceil(n/2),away||!n||!ready(s)||s.stock[0]<fee||s.stock[3]<Math.ceil(n/2)))+
  (r.men?btn('train '+unit+' '+k,'훈련 +1 · 금화 45 / 식량 15',away||!ready(s)||r.training>=s.level[1]||s.stock[0]<45||s.stock[3]<15)+
  (!s.level[2]?btn('site 2','대장간 건설'):btn('gear '+unit+' '+k,'장비 강화 · 철 15 / '+price+' C',away||r.gear>=s.level[2]||s.stock[2]<15||s.stock[4]<price))+
  btn('release '+unit+' '+k,'전역 '+Math.min(20,r.men)+'명',away):'')+'</article>'
 }).join('')
 return h+btn('tab 2','원정 준비',!u.men)+btn('profile '+s.gens.jobs[unit],'지휘관 열전 · '+person(leader(s,unit)))+btn('bio '+unit,'부대 · 장교 연대기')
}
function expedition(s){return atlas(s,unit,focus,mapMode,btn)}
function records(s){
 const logs=s.history.filter(h=>filter===-1||h.i===filter)
 return '<nav>'+btn('people 0','인사국 · 인물 열전')+btn('ranking 0','유력 가문 순위')+'</nav><h2>아르데아 연대기</h2><p>매일 '+fmt(income(s))+'</p><p>창설 지원 10 C · 오늘 학습 '+s.paid+' / 90 C<br>영어·일본어 1문제당 1 C</p><nav>'+
 ['전체',...troops].map((t,i)=>btn('bio '+(i-1),t,false,i-1===filter?'on':'')).join('')+'</nav>'+
 (filter>=0?'<h3>'+person(leader(s,filter))+' · '+troops[filter]+'</h3>':'')+
 '<article id="history">'+(logs.length?'':'아직 기록이 없습니다.')+'</article><nav>'+btn('backup','백업')+btn('restore','복원')+'</nav><input type="file" accept=".json" hidden><h3>아카이브</h3>'+btn('archive','유럽 대전략 열기 ›')+'<small>기존 세이브를 열면 지난 시간도 진행됩니다.</small>'
}
function render(){
 const query=main.querySelector('input[type=search]')?.value
 const ground=main.querySelector('.ground'),s=state,scroll=main.querySelector('.page')?.scrollTop||0
 main.innerHTML='<header>'+btn('close','‹ 학습')+s.stock.map((x,i)=>'<div>'+names[i]+'<b>'+x+(i===4?' C':'')+'</b></div>').join('')+'</header>'+
 (tab===0?village(s):'<section class="page">'+(tab===4?registry(s,view,target,category,btn):[null,army,expedition,records][tab](s))+'</section>')+
 '<nav class="tabs">'+['영지','부대',s.war.raid?'⚠ 지도':'지도','기록','인사'].map((x,i)=>btn('tab '+i,x,false,i===tab?'on':'')).join('')+'</nav>'
 const history=main.querySelector('#history')
 if(history)for(const h of s.history.slice().reverse()){
  if(filter!==-1&&filter!==h.i)continue
  const line=document.createElement('p')
  line.textContent=(h.at-s.origin+1)+'일 · '+h.msg
  history.append(line)
 }
 const page=main.querySelector('.page')
 if(query&&main.querySelector('#matches')){
  main.querySelector('input[type=search]').value=query
  main.querySelector('#matches').innerHTML=results(state,query.trim(),btn)
 }
 if(page)page.scrollTop=scroll
 if(ground&&tab===0)main.querySelector('.ground').scrollTo(ground.scrollLeft,ground.scrollTop)
}
main.onclick=async e=>{
 const sea=e.target.closest('.sea')
 if(sea&&!busy){
  const b=sea.getBoundingClientRect()
  focus=nearest((e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height)
  mapMode=0;render()
  main.querySelector('.page').scrollTop=0
  return
 }
 const v=e.target.closest('button')?.dataset.do
 if(!v||busy)return
 const [op,a,b]=v.split(' '),i=Number(a)
 if(op==='close')return modal.close()
 if(op==='archive'){modal.close();document.getElementById('archiveStrategy').click();return}
 if(op==='backup'){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([await pack(state)],{type:'application/json'}))
  link.download='ardea-'+state.date+'.json';link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);return
 }
 if(op==='restore'){main.querySelector('input').click();return}
 if(op==='mapMode')mapMode=i
 else if(op==='locate'){unit=i;focus=Math.max(0,state.mission?.i===i?state.mission.j:state.units[i].move?.to??state.units[i].at);mapMode=0}
 else if(op==='siteMap'){focus=i;mapMode=0}
 else if(op==='govern'){focus=capital(districts.findIndex(d=>d.r===i));mapMode=3}
 else if(op==='plots')buildingMode=!buildingMode
 else if(op==='zoom')zoom=zoom===1?1.7:1
 else if(op==='formation'){
  const goals=Array.from(main.querySelectorAll('input[type=number]'),e=>e.valueAsNumber)
  await update([op,i,goals]);return
 }
 else if(op==='site'||op==='inspect'){site=i;tab=0}
 else if(['people','ranking','house','profile'].includes(op)){tab=4;view=op;target=i;if(op==='ranking')category=i}
 else if(op==='tab'){if(i===4){view='people';target=0}tab=i;site=-1;filter=-1;if(i===2){if(!state.units[unit].men)unit=Math.max(0,state.units.findIndex(u=>u.men));if(state.mission)focus=state.mission.j;mapMode=0}}
 else if(op==='unit'){unit=i;tab=1}
 else if(op==='unitPick')unit=i
 else if(op==='bio'){tab=3;filter=i}
 else{
  if(op==='remove'&&!confirm('한 채를 철거할까요? 건설 비용은 반환되지 않습니다.'))return
  if(op==='release'&&!confirm('선택한 병종을 최대 20명 전역시킬까요?'))return
  if(op==='educate'&&!confirm(programs[+b][0]+' · '+programs[+b][1]+' C를 사용합니다. 진행할까요?'))return
  if(op==='appoint'){
   const old=leader(state,+b),from=state.gens.jobs.indexOf(i)
   const note=old?person(old)+' 이임 · 충성 −5':from>=0&&from<3?'후임 '+person(successor(state)):'공석 충원'
   if(!confirm(person(state.gens.people[i])+' · '+posts[+b]+' 임명을 확정할까요? '+note))return
  }
  if(op==='march'){
   const p=plan(state,i,+b,power(state,i,+b))
   if(!confirm((p.strike?towns[p.strike.j][0]+' 역습 위험 · ':'')+towns[+b][0]+' 선전포고 · 농민병 '+p.levy+'명 동행 · 식량 '+p.food+'을 사용합니다. 출정할까요?'))return
  }
  await update([op,i,Number(b)]);return
 }
 render()
 const page=main.querySelector('.page')
 if(page)page.scrollTop=0
}
main.oninput=e=>{
 if(e.target.type==='search')main.querySelector('#matches').innerHTML=results(state,e.target.value.trim(),btn)
}
main.onchange=async e=>{
 if(e.target.id==='preset'&&e.target.value!==''){
  main.querySelectorAll('input[type=number]').forEach((el,k)=>el.value=Math.max(+el.min,templates[+e.target.value][k]))
  return
 }
 if(e.target.id==='prov'||e.target.id==='area'){
  const k=+e.target.value
  focus=capital(e.target.id==='area'?k:districts.findIndex(d=>d.r===k))
  render()
  return
 }
 const file=e.target.files?.[0]
 if(!file)return
 e.target.value=''
 try{
  if(file.size>5000000)throw Error()
  const restored=await unpack(await file.text(),Date.now())
  if(confirm('로마 영지의 현재 진행을 백업으로 교체할까요?'))await update(null,restored)
 }catch{alert('로마 영지 백업을 확인하세요.')}
}
document.addEventListener('visibilitychange',()=>{if(modal.open&&!document.hidden)update()})
setInterval(()=>{
 if(!modal.open||!state||document.hidden)return
 const moves=state.units.map(u=>u.move).concat(state.mission).filter(Boolean)
 if(moves.some(m=>Date.now()>=m.end))update()
 else if(moves.length&&tab===2&&(mapMode===0||mapMode===1&&!main.querySelector('input[type=search]:focus')))render()
},15000)
