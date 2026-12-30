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
import {buildings,troops,equipment,towns,cost,income,recruit,power,found,act,settle,validate,migrate,pack,unpack} from './realm.mjs'

const root=document.createElement('div').attachShadow({mode:'open'})
document.body.append(root.host)
root.innerHTML='<link rel="stylesheet" href="rome/game.css"><dialog aria-label="로마 영지"><main></main></dialog>'
const modal=root.querySelector('dialog'),main=root.querySelector('main')
let state,rev=0,busy=false,tab=0,site=-1,unit=0,filter=-1
const entry=document.getElementById('openStrategy')
entry.hidden=false
entry.onclick=()=>{
 if(window.memoryStudySession?.isActive()||busy)return
 tab=0;site=-1;filter=-1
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
     const legacy=!Object.hasOwn(s,"war")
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
  if(restore){tab=0;site=-1;filter=-1}
  render()
 }catch(e){alert(e?.message||'저장 공간을 확인하세요.')}
 finally{busy=false}
}
const names=['금화','목재','철','식량','학습']
const fmt=a=>a.map((v,i)=>v?names[i]+' '+v:'').filter(Boolean).join(' · ')
const btn=(cmd,label,off=false,cls='')=>'<button class="'+cls+'" data-do="'+cmd+'" '+(off?'disabled':'')+'>'+label+'</button>'
const sprite=i=>'<i class="soldier s'+i+'"></i>'
const icon=i=>'<i class="icon b'+i+'"></i>'
const level=n=>['','Ⅰ','Ⅱ','Ⅲ'][n]
function village(s){
 let html='<div class="ground"><div class="scene">'
 for(const [i,n] of s.level.entries())if(n){
  html+=btn('site '+i,'<i class="structure b'+i+' tier'+n+'"></i><b>'+buildings[i]+' '+level(n)+'</b>',false,'building p'+i+(site===i?' chosen':''))
 }
 s.units.forEach((u,i)=>{
  if(!u.men||s.mission?.i===i)return
  const line=Array(Math.ceil(u.men/20)).fill(sprite(i)).join('')
  html+=btn('unit '+i,'<span aria-label="'+troops[i]+' '+u.men+'명">'+sprite(3)+line+'</span>',false,'line row'+i)
 })
 html+='</div></div><section class="panel">'
 if(site<0){
  if(s.units.filter(u=>u.men).length>1&&dominance(s))html+=btn('ranking 0','부관 · 군권 집중 경고 ›',false,'warning')
  html+='<div class="title">아르데아　·　건물 '+s.level.filter(Boolean).length+'개</div><nav>'
  for(let i=1;i<5;i++)html+=btn('site '+i,icon(i)+buildings[i]+(s.level[i]?' '+level(s.level[i]):''))
  return html+'</nav></section>'
 }
 const n=s.level[site],price=cost(s,site)
 html+='<div class="title">'+buildings[site]+' '+(level(n)||'건설 예정')+btn('site -1','목록')+'</div><small>'+
 ['매일 금화 +80 / 단계','모집 · 단계마다 훈련 한도 +1','특수 장비 · 단계마다 강화 한도 +1','매일 식량 +40 / 단계','원정 전력 +5 / 단계'][site]+'</small><nav>'
 if(n<3)html+=btn('build '+site,(n?'증축':'건설')+'<small>'+fmt(price)+'</small>',price.some((p,k)=>p>s.stock[k]))
 else html+='최고 단계'
 if(n)html+=site===1?btn('tab 1','모집 · 훈련'):site===2?btn('tab 1','장비 제작'):site===4?btn('tab 2','원정 준비'):btn('tab 3','수입 · 기록')
 return html+'</nav></section>'
}
function army(s){
 const u=s.units[unit],away=s.mission?.i===unit
 const price=10+10*u.gear
 return '<h2>주둔 부대</h2><nav>'+troops.map((t,i)=>btn('unit '+i,sprite(i)+t.slice(2),false,unit===i?'on':'')).join('')+'</nav><article><h3>'+troops[unit]+' · '+(away?'원정 중':u.men+' / 100명')+'</h3>'+
 '<p>'+(u.men?person(leader(s,unit))+' · '+u.wins+'승':'창설 대기')+' · 훈련 '+u.training+'단계</p>'+
 '<p>'+equipment[unit]+' · '+(u.gear?u.gear+'단계 장착':'미장착')+'</p>'+
 (!s.level[1]?btn('site 1','병영 건설하러 가기'):btn('raise '+unit,(u.men?'모집 +'+Math.min(20,100-u.men)+'명':'20명 창설')+' · 금화 '+recruit(s)+' / 식량 10',away||u.men===100||s.stock[0]<recruit(s)||s.stock[3]<10)+
 btn('train '+unit,u.training===s.level[1]?'훈련 한도 · 병영 '+s.level[1]+'단계':'훈련 +10 전력 · 금화 45 / 식량 15',away||!u.men||u.training>=s.level[1]||s.stock[0]<45||s.stock[3]<15))+
 (!s.level[2]?btn('site 2','대장간 건설하러 가기'):btn('gear '+unit,u.gear===s.level[2]?'장비 한도 · 대장간 '+s.level[2]+'단계':equipment[unit]+(u.gear?' 강화':' 제작')+' +15 전력 · 철 15 / '+price+' C',away||!u.men||u.gear>=s.level[2]||s.stock[2]<15||s.stock[4]<price))+
 btn('tab 2','원정 준비',!u.men)+btn('profile '+s.gens.jobs[unit],'지휘관 열전 · '+person(leader(s,unit)))+btn('bio '+unit,'부대 · 장교 연대기')+'</article>'
}
function expedition(s){return atlas(s,unit,focus,mapMode,btn)}
function records(s){
 const logs=s.history.filter(h=>filter===-1||h.i===filter)
 return '<nav>'+btn('people 0','인사국 · 인물 열전')+btn('ranking 0','유력 가문 순위')+'</nav><h2>아르데아 연대기</h2><p>매일 '+fmt(income(s))+'</p><p>창설 지원 10 C · 오늘 학습 '+s.paid+' / 90 C<br>영어·일본어 1문제당 1 C</p><nav>'+
 ['전체','중보병','궁병','창병'].map((t,i)=>btn('bio '+(i-1),t,false,i-1===filter?'on':'')).join('')+'</nav>'+
 (filter>=0?'<h3>'+person(leader(s,filter))+' · '+troops[filter]+'</h3>':'')+
 '<article id="history">'+(logs.length?'':'아직 기록이 없습니다.')+'</article><nav>'+btn('backup','백업')+btn('restore','복원')+'</nav><input type="file" accept=".json" hidden><h3>아카이브</h3>'+btn('archive','유럽 대전략 열기 ›')+'<small>기존 세이브를 열면 지난 시간도 진행됩니다.</small>'
}
function render(){
 const s=state,scroll=main.querySelector('.page')?.scrollTop||0
 main.innerHTML='<header>'+btn('close','‹ 학습')+s.stock.map((x,i)=>'<div>'+names[i]+'<b>'+x+(i===4?' C':'')+'</b></div>').join('')+'</header>'+
 (tab===0?village(s):'<section class="page">'+(tab===4?registry(s,view,target,category,btn):[null,army,expedition,records][tab](s))+'</section>')+
 '<nav class="tabs">'+['영지','부대',s.war.raid?'⚠ 원정':'원정','기록','인사'].map((x,i)=>btn('tab '+i,x,false,i===tab?'on':'')).join('')+'</nav>'
 const history=main.querySelector('#history')
 if(history)for(const h of s.history.slice().reverse()){
  if(filter!==-1&&filter!==h.i)continue
  const line=document.createElement('p')
  line.textContent=(h.at-s.origin+1)+'일 · '+h.msg
  history.append(line)
 }
 const page=main.querySelector('.page')
 if(page)page.scrollTop=scroll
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
 else if(op==='siteMap'){focus=i;mapMode=0}
 else if(op==='govern'){focus=capital(districts.findIndex(d=>d.r===i));mapMode=3}
 else if(op==='site'){site=i;tab=0}
 else if(['people','ranking','house','profile'].includes(op)){tab=4;view=op;target=i;if(op==='ranking')category=i}
 else if(op==='tab'){if(i===4){view='people';target=0}tab=i;site=-1;filter=-1;if(i===2){if(!state.units[unit].men)unit=0;if(state.mission)focus=state.mission.j;mapMode=0}}
 else if(op==='unit'){unit=i;tab=1}
 else if(op==='unitPick')unit=i
 else if(op==='bio'){tab=3;filter=i}
 else{
  if(op==='educate'&&!confirm(programs[+b][0]+' · '+programs[+b][1]+' C를 사용합니다. 진행할까요?'))return
  if(op==='appoint'){
   const old=leader(state,+b),from=state.gens.jobs.indexOf(i)
   const note=old?person(old)+' 이임 · 충성 −5':from>=0&&from<3?'후임 '+person(successor(state)):'공석 충원'
   if(!confirm(person(state.gens.people[i])+' · '+posts[+b]+' 임명을 확정할까요? '+note))return
  }
  if(op==='join'&&i===-1&&!confirm('독립 세력을 창설하면 연맹에 가입할 수 없습니다. 창설할까요?'))return
  if(op==='march'){
   const p=plan(state,i,+b,power(state,i,+b))
   if(!confirm(towns[+b][0]+' 선전포고 · 농민병 '+p.levy+'명 동행 · 식량 '+p.food+'을 사용합니다. 출정할까요?'))return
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
setInterval(()=>{if(modal.open&&state?.mission&&!document.hidden){if(Date.now()>=state.mission.end)update();else if(tab===2&&mapMode!==1)render()}},15000)
