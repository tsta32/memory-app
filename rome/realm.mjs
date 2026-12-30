import {seedGens,verifyGens,nextYear,commandBonus,revenue,person,leader,battle,personnel} from './gens.mjs'
import {day} from '../strategy/engine.mjs'
export const buildings=['본영','병영','대장간','곡창','마구간']
export const troops=['제1중보병대','제2궁병대','제3창병대']
export const officers=['마르쿠스','루키우스','가이우스']
export const equipment=['강화 방패','합성궁','강철 창']
export const towns=[
 ['아르데아','본거지',0,0],['라누비움','곡창 · 매일 식량 +60',55,1],
 ['투스쿨룸','인구 · 모집비 절반',78,0],['베이이','철광 · 매일 철 +50',106,2],
 ['오스티아','무역항 · 매일 금화 +100',138,1],['티부르','요새 · 매일 목재 +60',165,0]
]
const fees=[[180,90,40],[130,70,20],[170,80,65],[90,60,0],[150,90,30]]
export const cost=(s,i)=>fees[i].map(x=>x*(s.level[i]+1))
export const income=s=>[80*s.level[0]+revenue(s)+100*s.held[4],55+60*s.held[5],30+50*s.held[3],40+40*s.level[3]+60*s.held[1]]
export const recruit=s=>s.held[2]?15:30
export const power=(s,i,j)=>commandBonus(s,i)+s.units[i].men+10*s.units[i].training+15*s.units[i].gear+5*s.level[4]+(towns[j][3]===i?15:0)
const check=x=>{if(!x)throw Error('현재 상태에서 실행할 수 없습니다.')}
function log(s,msg,i=-1){s.history.push({at:s.date,msg,i,...(i>=0?{who:leader(s,i).id}:{})})}
export function found(date){
 return seedGens({date,origin:date,stock:[800,500,300,180,10],paid:0,level:[1,0,0,0,0],held:[1,0,0,0,0,0],
 units:troops.map((_,i)=>({men:i?0:40,training:0,gear:0,wins:0})),mission:null,
 history:[{at:date,msg:'아르데아 건국 · 본영 건설',i:-1},{at:date,msg:'마르쿠스 임관 · 제1중보병대 창설',i:0}]})
}
export function settle(s,now,counts){
 const today=day(now)
 check(today>=s.date&&today-s.date<=3650)
 function finish(t){
  const m=s.mission
  if(!m||m.end>t)return
  const u=s.units[m.i],loss=Math.min(u.men-1,m.win?6:14)
  u.men-=loss
  if(m.win){s.held[m.j]=1;u.wins++}
  battle(s,m.i,m.win)
  log(s,person(leader(s,m.i))+' · '+towns[m.j][0]+(m.win?' 점령':' 후퇴')+' · 손실 '+loss+'명',m.i)
  s.mission=null
 }
 for(;;){
  const solved=Math.min(90,counts.get(s.date)||0)
  if(solved>s.paid){s.stock[4]+=solved-s.paid;s.paid=solved}
  if(s.date===today)break
  finish(((s.date+1)*24-9)*3600000-1)
  income(s).forEach((v,i)=>s.stock[i]+=v)
  s.date++;s.paid=0
  if((s.date-s.gens.epoch)%7===0)nextYear(s)
 }
 finish(now)
}
export function act(s,now,[op,i,j]){
 if(['mentor','appoint','noble','educate'].includes(op))return personnel(s,[op,i,j])
 const u=s.units[i]
 function pay(...prices){
  check(prices.every((v,k)=>v<=s.stock[k]))
  prices.forEach((v,k)=>s.stock[k]-=v)
 }
 if(op==='build'){
  check(s.level[i]<3)
  pay(...cost(s,i))
  log(s,buildings[i]+' '+(++s.level[i])+'단계 완공')
  return
 }
 check(u&&s.mission?.i!==i)
 if(op==='raise'){
  check(s.level[1]&&u.men<100)
  pay(recruit(s),0,0,10)
  if(!u.men)log(s,person(leader(s,i))+' 임관 · '+troops[i]+' 창설',i)
  u.men=Math.min(100,u.men+20)
  return
 }
 check(u.men)
 if(op==='train'){
  check(u.training<s.level[1])
  pay(45,0,0,15)
  log(s,troops[i]+' 훈련 '+(++u.training)+'단계',i)
 }else if(op==='gear'){
  check(u.gear<s.level[2])
  pay(0,0,15,0,10+10*u.gear)
  log(s,troops[i]+' · '+equipment[i]+' '+(++u.gear)+'단계 장착',i)
 }else{
  check(op==='march'&&!s.mission&&towns[j]&&!s.held[j]&&u.men>=20)
  pay(0,0,0,20)
  s.mission={i,j,end:now+900000,win:power(s,i,j)>=towns[j][2]}
  log(s,person(leader(s,i))+' · '+troops[i]+' '+towns[j][0]+' 출정',i)
 }
}
export function validate(s,now){
 const n=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max
 const arr=(a,l,m)=>Array.isArray(a)&&a.length===l&&a.every(x=>n(x,m))
 check(n(s.date,day(now))&&n(s.origin,s.date)&&n(s.paid,90)&&arr(s.level,5,3)&&s.level[0]&&arr(s.stock,5,1e9)&&arr(s.held,6,1)&&s.held[0])
 check(Array.isArray(s.units)&&s.units.length===3&&s.units.every(u=>n(u.men,100)&&n(u.gear,s.level[2])&&n(u.training,s.level[1])&&n(u.wins,5)))
 check(Array.isArray(s.history)&&s.history.every(h=>typeof h.msg==='string'&&h.msg.length<=160&&n(h.at,s.date)&&n(h.i+1,3)&&Number.isInteger(h.i)))
 const m=s.mission
 check(m===null||m&&n(m.i,2)&&n(m.j,5)&&!s.held[m.j]&&s.units[m.i].men>=20&&n(m.end,now+900000)&&typeof m.win==='boolean')
 verifyGens(s)
 return s
}
export function migrate(s){
 if(!Object.hasOwn(s,'gens')){
  check(!s.history.some(h=>'who' in h||'other' in h))
  seedGens(s)
 }
 return s
}
async function hash(s){
 const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(s)))
 return Array.from(new Uint8Array(buf),x=>x.toString(16).padStart(2,'0')).join('')
}
export async function pack(s){return JSON.stringify({format:'ardea-v2',state:s,checksum:await hash(s)})}
export async function unpack(raw,now){
 const a=JSON.parse(raw)
 check(['ardea-v1','ardea-v2'].includes(a.format)&&Object.hasOwn(a.state,'gens')===(a.format==='ardea-v2')&&a.checksum===await hash(a.state))
 return validate(migrate(a.state),now)
}
