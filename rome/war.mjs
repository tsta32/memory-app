import {powers as factions,player,standings,intervention,counter,cover,owner} from './frontier.mjs'
export {factions}
import {pool} from './estate.mjs'
import {engagement} from './combat.mjs'
import {towns,roads,routes,approach,province,district,provinces,count} from './world.mjs'

export const rates=[10,15,25], quotas=[0,10,25,50]
const check=v=>{if(!v)throw Error('동원 또는 세력전 상태를 확인하세요.')}
const home=j=>100+j*13%51+(towns[j][4]===9?50:0)
export const size=s=>s.held.reduce((a,b)=>a+b,0)
export function seedWar(s){
 s.war={side:0,tax:1,raid:null,next:s.date+7,
  villages:towns.map((_,j)=>({owner:j<3||j%7===0?0:provinces.length+1+district(j),farmers:home(j),levy:0,dead:0,unrest:0}))}
 return s
}
export function faction(s,j){
 return s.held[j]?'아르데아':factions[s.war.villages[j].owner]
}
export function farm(s,j,levy=s.war.villages[j].levy,tax=s.war.tax){
 const {farmers,unrest}=s.war.villages[j],fertile=towns[j][4]===3?180:130+j%5*6
 const harvest=Math.floor((farmers-levy)*fertile/100*(unrest>=65?.75:1))
 const revenue=Math.floor(harvest*rates[tax]/100)
 return {fertile,harvest,revenue,gold:revenue-levy,food:harvest-home(j)-levy,levy,farmers}
}
export function budget(s,tax=s.war.tax){
 const sum={gold:0,food:0,levy:0,farmers:0,revenue:0}
 s.held.forEach((held,j)=>{
  if(!held)return
  const a=farm(s,j,undefined,tax)
  for(const k in sum)sum[k]+=a[k]
 })
 return sum
}
export function mobilize(s,j,k){
 const v=s.war.villages[j],men=Math.floor(v.farmers*quotas[k]/100)
 return {men,fee:2*Math.max(0,men-v.levy),...farm(s,j,men)}
}
export function decree(s,op,i,j,log){
 const w=s.war
 check(Number.isInteger(i))
 if(op==='tax'){
  check(rates[i]);w.tax=i;log(s,'농업 세율 '+rates[i]+'%')
 }else if(op==='levy'){
  check(s.held[i]&&!s.mission&&Number.isInteger(j)&&quotas[j]!=null)
  const a=mobilize(s,i,j)
  check(s.stock[0]>=a.fee&&a.men-w.villages[i].levy<=pool(s))
  s.stock[0]-=a.fee;w.villages[i].levy=a.men
  log(s,towns[i][0]+' · 농민병 '+a.men+'명 배치')
 }else{
  check(op==='guard'&&w.raid?.j===i&&!w.raid.guard&&s.stock[0]>=90)
  s.stock[0]-=90;w.raid.guard=true;log(s,towns[i][0]+' · 방어 공사 완료')
 }
}
function relief(s,j){
 const w=s.war,owner=w.villages[j].owner
 if(!owner||(s.date+j)%4===0)return null
 const edge=roads[j].filter(e=>!s.held[e.to]&&w.villages[e.to].owner===owner)
  .sort((a,b)=>routes[a.type][0]-routes[b.type][0])[0]
 if(!edge)return null
 return {from:edge.to,minutes:routes[edge.type][0]+(j%3-1)*4}
}
export function plan(s,i,j,power,config={stable:s.level[4],hospital:s.level[9],store:s.level[3]}){
 const via=approach(s,j)
 check(via)
 const [minutes,base]=routes[via.type],loads=[]
 const max=config?s.units[i].levyLimit:80
 let levy=0
 for(let k=0;k<s.held.length&&levy<max;k++){
  const n=Math.min(max-levy,s.war.villages[k].levy)
  if(n){loads.push([k,n]);levy+=n}
 }
 const total=s.units[i].men+levy,porters=Math.ceil(total*base/200)
 if(config){
  const {stable,hospital,store}=config
  const fight=engagement(s.units[i],j,via.type,power,levy,porters)
  const limit=Math.floor((200+store*180+stable*100)*20/base)
  const attack=Math.round(fight.attack*Math.min(1,limit/Math.max(1,total)))
  const speed=stable*.025+.15*s.units[i].ranks[3].men/Math.max(1,s.units[i].men)
  const board=config.frozen?null:standings(s)
  const aid=board?intervention(s,j,player,board):config.frozen.aid
  const strike=board?counter(s,i,via.to,loads,board):config.frozen.strike
  const fortified=towns[j][4]===5
  const siege=(fortified?180:45)+Math.floor(towns[j][2]/4)
  const staged=s.units[i].at===j
  const travel=staged?0:Math.max(1,Math.floor(minutes*(attack>=towns[j][2]+30?.7:1)*(1-speed)))
  const duration=Math.ceil(levy/20)+travel+siege
  const food=Math.ceil(base*Math.max(40,total)/40)
  return {power,trains:Math.ceil(porters/10),via:via.to,loads,levy,porters,food,attack,duration,aid,config:{stable,hospital,store},limit,fight,strike,siege,travel}
 }
 const aid=relief(s,j)
 const attack=Math.max(0,power+Math.floor(levy*.8)-porters)
 const duration=attack>=towns[j][2]+30?Math.floor(minutes*.7):minutes
 const food=Math.ceil(base*Math.max(40,total)/40)
 return {power,trains:Math.ceil(porters/10),via:via.to,loads,levy,porters,food,attack,duration,aid}
}
export function resolve(s,m,log,result){
 const p=m.plan,w=s.war,aid=result?result.aid:p.aid
 const arrived=result?result.arrived:aid&&m.reliefAt<=m.end&&!s.held[aid.from]&&w.villages[aid.from].owner===(aid.id??w.villages[m.j].owner)
 const won=result?result.won:p.attack>=towns[m.j][2]+(arrived?(aid.force??25):0)
 if(p.strike){
  const {j,id,force,from}=p.strike
  const defense=40+15*s.level[10]+w.villages[j].levy+cover(s,j)
  const lost=s.held[j]&&owner(s,from)===id&&defense<force
  if(lost)capture(s,j,id)
  log(s,factions[id]+' 역습 · '+towns[j][0]+(lost?' 함락':' 방어')+' · 수비 '+defense+' / 적 '+force,m.i)
 }
 let deaths=0
 for(const [j,n] of p.loads){
  const v=w.villages[j],lost=Math.ceil(n*(won?.08:.23)*(1-(p.config?.hospital||0)*.04))
  v.levy-=lost;v.farmers-=lost;v.dead+=lost;deaths+=lost
 }
 log(s,towns[m.j][0]+' · 수송 '+p.porters+'명 · 농민병 전사 '+deaths+'명'+(aid?arrived?' · '+(aid.id?factions[aid.id]+' 개입':'구원군 합류'):won?' · 점령 후 구원군 회군':' · 구원군 미도착':''))
 if(result){
  const [v,c,b,f,last]=result.rows
  log(s,'사격 '+v.impact+' · 돌격 '+c.impact+' · 백병 '+b.impact+' · 우회 '+f.impact+' · 사기 '+last.spirit+' 대 '+last.enemy+' · '+(won?'추격 '+result.pursuit:'후퇴')+' · 최종 전력 '+result.attack+' / 방어 '+result.defense,m.i)
 }
 return won
}
function capture(s,j,id){
 s.held[j]=0
 const v=s.war.villages[j]
 v.owner=id;v.levy=0
 const region=province(j)
 if(count(s,region)<3)s.gens.jobs[4+region]=-1
 if(s.war.raid?.j===j)s.war.raid=null
}
export function defense(s){
 const r=s.war.raid,v=s.war.villages[r.j]
 return 40+15*s.level[10]+v.levy+cover(s,r.j)+(r.guard?100:0)-Math.floor(v.unrest/3)
}
export const threat=r=>70+r.j%36
function borders(s,log){
 const w=s.war,vs=w.villages,r=w.raid
 if(r&&s.date>=r.due){
  const lost=defense(s)<threat(r)&&r.j!==s.mission?.plan?.via&&!s.mission?.plan?.loads.some(([k])=>k===r.j)
  if(lost)capture(s,r.j,r.enemy)
  log(s,towns[r.j][0]+(lost?' 함락 · '+factions[r.enemy]+' 점령':' 방어 성공'))
  w.raid=null;w.next=s.date+14
 }
 // A limited frontier contest every third day. Small powers keep a final stronghold.
 if(s.date-s.origin>=7&&(s.date-s.origin)%3===0){
  const board=standings(s),start=s.date*317%vs.length
  for(let x=0;x<vs.length;x++){
   const a=(start+x)%vs.length,f=vs[a].owner
   if(!f||s.held[a])continue
   const p=s.mission?.plan
   const e=roads[a].find(({to:b})=>b>2&&!s.held[b]&&vs[b].owner!==f&&(!vs[b].owner||board.stats[vs[b].owner].count>1||s.date-s.origin>=180)&&![s.mission?.j,p?.aid?.from,p?.strike?.from].includes(b))
   if(!e)continue
   const b=e.to,help=intervention(s,b,f,board)
   const strain=Math.min(65,Math.max(0,board.stats[f].count-10)*2)
   if(towns[a][2]+(s.date%5)*12-strain>=towns[b][2]+(help?.force||0)){
    vs[b].owner=f;log(s,factions[f]+' · '+towns[a][0]+'에서 '+towns[b][0]+' 점령')
   }else if(help)log(s,factions[help.id]+' 개입 · '+factions[f]+'의 '+towns[b][0]+' 진격 저지')
   break
  }
 }
 if(!w.raid&&s.date>=w.next&&size(s)>=4){
  const targets=s.held.flatMap((h,j)=>h&&j?roads[j].filter(e=>!s.held[e.to]&&vs[e.to].owner&&j!==s.mission?.plan?.strike?.j).map(e=>({j,enemy:vs[e.to].owner})):[])
  if(targets.length){
   w.raid={...targets[s.date%targets.length],due:s.date+3,guard:false}
   log(s,towns[w.raid.j][0]+' 침공 경보 · 3일 후 자동 방어')
  }
 }
}
export function daily(s,log){
 const w=s.war,crisis=!s.stock[3]||!s.stock[0]
 let released=0
 s.held.forEach((h,j)=>{
  if(!h)return
  const v=w.villages[j],a=farm(s,j)
  v.unrest=Math.max(0,v.unrest+[-5,-2,4][w.tax]+(a.food<0?3:0)+(crisis?5:0))
  if(v.unrest>=90){
   const loss=Math.min(40,Math.floor(s.stock[0]/10))
   s.stock[0]-=loss;v.unrest=40
   log(s,towns[j][0]+' 농민 봉기 · 진정 비용 '+loss+'금')
  }
  if(crisis&&!s.mission){released+=v.levy;v.levy=0}
  if(v.farmers<home(j)&&!v.levy&&s.date%3===0)v.farmers++
 })
 if(released)log(s,'재정·식량 위기 · 농민병 '+released+'명 자동 귀농')
 borders(s,log)
}

export function verifyWar(s,now,n,day){
 const w=s.war,r=w.raid,m=s.mission
 check((w.side===-1||n(w.side,factions.length-1))&&n(w.tax,2)&&n(w.next,s.date+14))
 check(Array.isArray(w.villages)&&w.villages.length===towns.length&&w.villages.every((v,j)=>
  n(v.owner,factions.length-1)&&n(v.farmers,home(j))&&v.farmers&&n(v.dead,1e9)&&v.dead+v.farmers>=home(j)&&
  n(v.levy,s.held[j]?Math.floor(v.farmers/2):0)&&n(v.unrest,89)))
 check(r===null||r&&n(r.j,towns.length-1)&&r.j&&s.held[r.j]&&n(r.enemy,factions.length-1)&&r.enemy&&typeof r.guard==='boolean'&&n(r.due,s.date+3)&&r.due>s.date)
 if(!m)return
 if(!Object.hasOwn(m,'plan'))return check(typeof m.win==='boolean'&&!('start' in m||'reliefAt' in m))
 const p=m.plan
 check(!('win' in m)&&n(m.start,now)&&day(m.start)<=s.date&&day(m.start)>=s.date-1&&n(p.power,p.config?50000:300))
 if('config' in p)check(p.config&&n(p.config.stable,s.level[4])&&n(p.config.hospital,s.level[9])&&n(p.config.store,s.level[3]))
 if(p.config){
  const valid=(a,j)=>n(a.id,player-1)&&a.id&&n(a.from,towns.length-1)&&owner(s,a.from)===a.id&&typeof a.rival==='boolean'&&roads[j].some(e=>e.to===a.from)
  const a=p.aid,b=p.strike
  check(a===null||valid(a,m.j)&&a.id!==owner(s,m.j)&&a.force===(a.rival?45:25)&&a.minutes===routes[roads[m.j].find(e=>e.to===a.from).type][0]+10)
  check(b===null||n(b.j,towns.length-1)&&b.j&&s.held[b.j]&&valid(b,b.j)&&b.force===65+(b.rival?35:0)+Math.min(60,b.holdings*2)&&n(b.holdings,towns.length)&&b.holdings>=3&&Number.isInteger(b.priority)&&!p.loads.some(([k])=>k===b.j))
 }
 const expected=plan({...s,date:day(m.start)},m.i,m.j,p.power,p.config?{...p.config,frozen:p}:null)
 check(JSON.stringify(p)===JSON.stringify(expected)&&m.end===m.start+p.duration*60000&&m.reliefAt===(p.aid?m.start+p.aid.minutes*60000:null))
}
