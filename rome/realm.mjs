import {siege} from './siege.mjs'
import {route,settleMoves,verifyMoves} from './frontier.mjs'
import {seedGens,verifyGens,nextYear,revenue,person,leader,battle,personnel} from './gens.mjs'
import {day} from '../strategy/engine.mjs'
import {buildings,kinds,weapons,sum,cost,block,deal,cap,upkeep,ready,slots,recruit,pool,expand,verifyEstate,casualties} from './estate.mjs'
import {power} from './combat.mjs'
export {buildings,cost,recruit,power}
export const troops=['제1군단','제2군단','제3군단']
import {towns,provinces,approach,yields,policies,count} from './world.mjs'
export {towns}
import {seedWar,budget,plan,resolve,daily,decree,verifyWar} from './war.mjs'
export function income(s){
 const a=budget(s),b=upkeep(s),l=s.level,c=s.copies
 return provinces.reduce((total,_,r)=>{const a=yields(s,r);return total.map((v,i)=>v+a[i])},[80*l[0]+40*l[8]+revenue(s)+a.gold-b.gold,55+35*l[6]*c[6],30+20*l[7]*c[7],40+40*l[5]*c[5]+a.food-b.food])
}
const check=x=>{if(!x)throw Error('현재 상태에서 실행할 수 없습니다.')}
function log(s,msg,i=-1){s.history.push({at:s.date,msg,i,...(i>=0?{who:leader(s,i).id}:{})})}
export function found(date){
 const game=expand(seedWar(seedGens({date,origin:date,stock:[800,500,300,180,10],paid:0,level:[1,0,0,0,0],held:towns.map((_,j)=>+(j===0)),policy:provinces.map(()=>0),
 units:troops.map((_,i)=>({men:i?0:40,training:0,gear:0,wins:0})),mission:null,
 history:[{at:date,msg:'아르데아 건국 · 본영 건설',i:-1},{at:date,msg:'마르쿠스 임관 · 제1군단 창설',i:0}]})))
 for(const u of game.units)u.ranks.forEach((r,k)=>r.goal=[50,20,20,10][k])
 return game
}
export function settle(s,now,counts){
 const today=day(now)
 check(today>=s.date&&today-s.date<=3650)
 function finish(t){
  const m=s.mission
  if(!m||m.end>t)return settleMoves(s,t,log)
  // A reserve arriving after the siege cannot defend it during offline catch-up.
  settleMoves(s,m.end,log)
  const result=m.plan?.fight?siege(s,m,m.end):null
  const win=m.plan?resolve(s,m,log,result):m.win
  const u=s.units[m.i],loss=Math.min(u.men-1,win?6:14)
  const f=m.plan?.fight
  const amount=f?Math.ceil(Math.max(1,loss+result.attrition+Math.floor(u.men/50)-Math.floor(result.pursuit/3))*(1-m.plan.config.hospital*.04)):loss
  const lost=casualties(u,amount,f?.risk||[1,1,1,1])
  if(f)log(s,'병종별 손실 · '+lost.map((n,k)=>kinds[k]+' '+n).join(' / '),m.i)
  if(win){s.held[m.j]=1;u.wins++}
  battle(s,m.i,win)
  log(s,person(leader(s,m.i))+' · '+towns[m.j][0]+(win?' 점령':' 후퇴')+' · 손실 '+sum(lost)+'명',m.i)
  s.mission=null
  settleMoves(s,t,log)
 }
 for(;;){
  const solved=Math.min(90,counts.get(s.date)||0)
  if(solved>s.paid){s.stock[4]+=solved-s.paid;s.paid=solved}
  if(s.date===today)break
  finish(((s.date+1)*24-9)*3600000-1)
  const net=income(s)
  s.crisis=net[0]+s.stock[0]<0||net[3]+s.stock[3]<0?Math.min(10,s.crisis+1):0
  net.forEach((v,i)=>s.stock[i]=Math.max(0,Math.min(i===3?Math.max(cap(s),s.stock[i]):1e9,s.stock[i]+v)))
  s.used=0
  if(s.crisis>=2)s.units.forEach((u,i)=>{
   if(u.men<2||s.mission?.i===i)return
   const lost=casualties(u,Math.ceil(u.men*s.crisis/100),[1,1,1,1])
   log(s,'보급난 · 질병 및 탈영 '+sum(lost)+'명',i)
  })
  s.date++;s.paid=0
  daily(s,log)
  if((s.date-s.gens.epoch)%7===0)nextYear(s)
 }
 finish(now)
}
export function act(s,now,[op,i,j]){
 if(['tax','levy','guard'].includes(op))return decree(s,op,i,j,log)
 if(['mentor','appoint','noble','educate'].includes(op))return personnel(s,[op,i,j])
 if(op==='policy'){
  check(Number.isInteger(i)&&provinces[i]&&Number.isInteger(j)&&policies[j]&&s.gens.jobs[4+i]>=0)
  s.policy[i]=j
  log(s,provinces[i]+' 통치 방침 · '+policies[j])
  return
 }
 const u=s.units[i]
 function pay(...prices){
  check(prices.every((v,k)=>v<=s.stock[k]))
  prices.forEach((v,k)=>s.stock[k]-=v)
 }
 if(op==='build'||op==='extra'){
  const extra=op==='extra'
  check(Number.isInteger(i)&&buildings[i]&&!block(s,i,extra))
  pay(...cost(s,i,extra))
  if(extra||!s.level[i])s.copies[i]++
  if(!extra)s.level[i]++
  log(s,buildings[i]+' '+s.level[i]+'단계 · '+s.copies[i]+'채 완공')
  return
 }
 if(op==='remove'){
  check(s.copies[i]>1&&(i!==1||s.used<=slots(s)-slots(s)/s.copies[i]))
  s.copies[i]--
  log(s,buildings[i]+' 한 채 철거')
  return
 }
 if(op==='trade'){
  check(s.level[8]&&[1,2,3].includes(i)&&(i!==3||s.stock[3]+20<=cap(s)))
  pay(deal(s));s.stock[i]+=20
  log(s,'시장 · '+['','목재','철','식량'][i]+' 20 구매')
  return
 }
 check(u&&s.mission?.i!==i&&!u.move)
 if(op==='camp'){
  check(u.men&&Number.isInteger(j)&&j>=-1)
  const trip=route(s,i,j)
  check(trip);pay(0,0,0,trip.food)
  u.move={to:j,start:now,minutes:trip.minutes,end:now+trip.minutes*60000}
  log(s,troops[i]+' 이동 · '+(j<0?'본영':towns[j][0]+' 외곽'),i)
  return
 }
 check(u.at===-1||op==='limit'||op==='march')
 if(op==='limit'){
  check([0,20,40,60,80].includes(j))
  u.levyLimit=j;return
 }
 if(op==='formation'){
  check(Array.isArray(j)&&j.length===4&&j.every((x,k)=>Number.isInteger(x)&&x>=u.ranks[k].men&&x<=10000))
  u.ranks.forEach((r,k)=>r.goal=j[k])
  log(s,troops[i]+' 정원 '+sum(j)+'명',i)
  return
 }
 const k=Number.isNaN(j)||j===undefined?0:j,r=u.ranks[k]
 if(op==='raise'){
  const count=Math.min(20,r.goal-r.men,pool(s))
  check(ready(s)>0&&count>0&&(k!==3||s.level[4]))
  pay(Math.ceil(recruit(s,k)*count/20),0,0,Math.ceil(count/2))
  if(!u.men)log(s,person(leader(s,i))+' 임관 · '+troops[i]+' 창설',i)
  s.used++;u.men+=count;r.men+=count
  r.training=Math.max(r.training,Math.floor(s.level[1]/3))
  log(s,troops[i]+' '+kinds[k]+' 모집 '+count+'명',i)
  return
 }
 check(u.men)
 if(op==='train'){
  check(r.men&&ready(s)>0&&r.training<s.level[1])
  pay(45,0,0,15);s.used++
  log(s,kinds[k]+' 훈련 '+(++r.training)+'단계',i)
 }else if(op==='gear'){
  check(r.men&&r.gear<s.level[2])
  pay(0,0,15,0,10+10*r.gear)
  log(s,troops[i]+' · '+weapons[k]+' '+(++r.gear)+'단계 장착',i)
 }else if(op==='release'){
  check(r.men)
  const n=Math.min(r.men,20)
  r.men-=n;u.men-=n
  log(s,kinds[k]+' 전역 '+n+'명',i)
 }else{
  check(op==='march'&&!s.mission&&towns[j]&&!s.held[j]&&u.men>=20)
  const via=approach(s,j)
  check(via&&(u.at<0||u.at===j||s.held[u.at]&&via.to===u.at))
  const p=plan(s,i,j,power(s,i,j))
  pay(0,0,0,p.food)
  s.mission={i,j,start:now,end:now+p.duration*60000,plan:p,reliefAt:p.aid?now+p.aid.minutes*60000:null}
  log(s,person(leader(s,i))+' · '+troops[i]+' '+towns[j][0]+' 출정 · '+towns[via.to][0]+' '+via.type,i)
 }
}
export function validate(s,now){
 const n=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max
 const arr=(a,l,m)=>Array.isArray(a)&&a.length===l&&a.every(x=>n(x,m))
 check(n(s.date,day(now))&&n(s.origin,s.date)&&n(s.paid,90)&&arr(s.stock,5,1e9)&&arr(s.held,towns.length,1)&&arr(s.policy,provinces.length,policies.length-1)&&s.held[0])
 verifyEstate(s,n,check)
 check(Array.isArray(s.history)&&s.history.every(h=>typeof h.msg==='string'&&h.msg.length<=160&&n(h.at,s.date)&&n(h.i+1,3)&&Number.isInteger(h.i)))
 const m=s.mission
 check(m===null||m&&n(m.i,2)&&n(m.j,towns.length-1)&&m.j>0&&!s.held[m.j]&&s.units[m.i].men>=20&&n(m.end,now+(m.plan?.config?300:35)*60000))
 verifyMoves(s,now,n,check)
 verifyWar(s,now,n,day)
 verifyGens(s)
 return s
}
export function migrate(s){
 if(!Object.hasOwn(s,'war'))seedWar(s)
 const legacy=!Object.hasOwn(s,'policy')
 if(legacy){
  check(s.held.length===6&&(!s.mission||s.mission.j<6)&&(!s.gens||s.gens.jobs.length===4))
  s.held.push(...Array(towns.length-6).fill(0))
  s.policy=provinces.map(()=>0)
  if(s.gens)s.gens.jobs.push(...provinces.map(()=>-1))
 }
 if(!Object.hasOwn(s,'gens')){
  check(legacy)
  check(!s.history.some(h=>'who' in h||'other' in h))
  seedGens(s)
 }
 return expand(s)
}
async function hash(s){
 const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(s)))
 return Array.from(new Uint8Array(buf),x=>x.toString(16).padStart(2,'0')).join('')
}
export async function pack(s){return JSON.stringify({format:'ardea-v5',state:s,checksum:await hash(s)})}
export async function unpack(raw,now){
 const a=JSON.parse(raw)
 check(['ardea-v1','ardea-v2','ardea-v3','ardea-v4','ardea-v5'].includes(a.format)&&Object.hasOwn(a.state,'copies')===(a.format==='ardea-v5')&&Object.hasOwn(a.state,'war')===['ardea-v4','ardea-v5'].includes(a.format)&&Object.hasOwn(a.state,'policy')===['ardea-v3','ardea-v4','ardea-v5'].includes(a.format)&&Object.hasOwn(a.state,'gens')===(a.format!=='ardea-v1')&&a.checksum===await hash(a.state))
 return validate(migrate(a.state),now)
}
