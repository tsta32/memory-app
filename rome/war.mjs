import {towns,roads,routes,approach,province,provinces,count} from './world.mjs'
export const factions=['독립 마을',...provinces.map(v=>v+' 연맹')]
export const rates=[10,15,25], quotas=[0,10,25,50]
const check=v=>{if(!v)throw Error('동원 또는 세력전 상태를 확인하세요.')}
const home=j=>100+j*13%51+(towns[j][4]===9?50:0)
export const size=s=>s.held.reduce((a,b)=>a+b,0)
export function seedWar(s){
 s.war={side:0,tax:1,raid:null,next:s.date+7,
  villages:towns.map((_,j)=>({owner:j<3||j%7===0?0:province(j)+1,farmers:home(j),levy:0,dead:0,unrest:0}))}
 return s
}
export function faction(s,j){
 return s.held[j]?'아르데아':factions[s.war.villages[j].owner]
}
export function allied(s,j){
 return s.war.side>0&&s.war.side===s.war.villages[j].owner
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
export function recruitOpen(s,k){
 return k>0&&k<factions.length&&s.war.villages.some((v,j)=>!s.held[j]&&v.owner===k)&&(s.date-s.origin+k)%5!==0
}
export function decree(s,op,i,j,log){
 const w=s.war
 check(Number.isInteger(i))
 if(op==='tax'){
  check(rates[i]);w.tax=i;log(s,'농업 세율 '+rates[i]+'%')
 }else if(op==='levy'){
  check(s.held[i]&&!s.mission&&Number.isInteger(j)&&quotas[j]!=null)
  const a=mobilize(s,i,j)
  check(s.stock[0]>=a.fee)
  s.stock[0]-=a.fee;w.villages[i].levy=a.men
  log(s,towns[i][0]+' · 농민병 '+a.men+'명 배치')
 }else if(op==='join'){
  check(!s.mission&&!w.raid&&w.side!==-1)
  if(i===-1)check(!w.side&&size(s)>=5)
  else if(i)check(!w.side&&recruitOpen(s,i))
  else check(w.side>0)
  w.side=i;log(s,i===-1?'아르데아 독립 세력 창설':i?factions[i]+' 가입':'연맹 탈퇴')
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
export function plan(s,i,j,power){
 const via=approach(s,j)
 check(via)
 const [minutes,base]=routes[via.type],aid=relief(s,j),loads=[]
 let levy=0
 for(let k=0;k<s.held.length&&levy<80;k++){
  const n=Math.min(80-levy,s.war.villages[k].levy)
  if(n){loads.push([k,n]);levy+=n}
 }
 const total=s.units[i].men+levy,porters=Math.ceil(total*base/200)
 const attack=Math.max(0,power+Math.floor(levy*.8)-porters)
 const duration=attack>=towns[j][2]+30?Math.floor(minutes*.7):minutes
 const food=Math.ceil(base*Math.max(40,total)/40)
 return {power,trains:Math.ceil(porters/10),via:via.to,loads,levy,porters,food,attack,duration,aid}
}
export function resolve(s,m,log){
 const p=m.plan,w=s.war,aid=p.aid
 const arrived=aid&&m.reliefAt<=m.end&&!s.held[aid.from]&&w.villages[aid.from].owner===w.villages[m.j].owner
 const won=p.attack>=towns[m.j][2]+(arrived?25:0)
 let deaths=0
 for(const [j,n] of p.loads){
  const v=w.villages[j],lost=Math.ceil(n*(won?.08:.23))
  v.levy-=lost;v.farmers-=lost;v.dead+=lost;deaths+=lost
 }
 log(s,towns[m.j][0]+' · 수송 '+p.porters+'명 · 농민병 전사 '+deaths+'명'+(aid?arrived?' · 구원군 합류':won?' · 점령 후 구원군 회군':' · 구원군 미도착':''))
 return won
}
export function defense(s){
 const r=s.war.raid,v=s.war.villages[r.j]
 return 40+v.levy+Math.floor(s.units.reduce((a,u,i)=>a+(s.mission?.i===i?0:u.men),0)/2)+(r.guard?100:0)+(s.war.side?20:0)-Math.floor(v.unrest/3)
}
export const threat=r=>70+r.j%36
function borders(s,log){
 const w=s.war,vs=w.villages,r=w.raid
 if(r&&s.date>=r.due){
  const lost=defense(s)<threat(r)&&r.j!==s.mission?.plan?.via&&!s.mission?.plan?.loads.some(([k])=>k===r.j)
  if(lost){
   s.held[r.j]=0;vs[r.j].owner=r.enemy;vs[r.j].levy=0
   const region=province(r.j)
   if(count(s,region)<3)s.gens.jobs[4+region]=-1
  }
  log(s,towns[r.j][0]+(lost?' 함락 · '+factions[r.enemy]+' 점령':' 방어 성공'))
  w.raid=null;w.next=s.date+14
 }
 // One adjacent AI contest per day. Keep active expeditions and relief sources stable.
 const start=(s.date*317)%vs.length
 for(let x=0;x<vs.length;x++){
  const a=(start+x)%vs.length,f=vs[a].owner
  if(!f||s.held[a])continue
  const e=roads[a].find(({to:b})=>b>2&&!s.held[b]&&vs[b].owner!==f&&b!==s.mission?.j&&b!==s.mission?.plan?.aid?.from)
  if(!e)continue
  const b=e.to,help=relief(s,b)
  if(towns[a][2]+(s.date%5)*12>=towns[b][2]+(help&&help.minutes<=routes[e.type][0]?25:0)){
   vs[b].owner=f;log(s,factions[f]+' · '+towns[a][0]+'에서 '+towns[b][0]+' 점령')
  }
  break
 }
 if(!w.raid&&s.date>=w.next&&size(s)>=4){
  const targets=s.held.flatMap((h,j)=>h&&j?roads[j].filter(e=>!s.held[e.to]&&vs[e.to].owner&&!allied(s,e.to)).map(e=>({j,enemy:vs[e.to].owner})):[])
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
 check(r===null||r&&n(r.j,towns.length-1)&&r.j&&s.held[r.j]&&n(r.enemy,factions.length-1)&&r.enemy&&r.enemy!==w.side&&typeof r.guard==='boolean'&&n(r.due,s.date+3)&&r.due>s.date)
 if(!m)return
 if(!Object.hasOwn(m,'plan'))return check(typeof m.win==='boolean'&&!('start' in m||'reliefAt' in m))
 const p=m.plan
 check(!('win' in m)&&n(m.start,now)&&day(m.start)<=s.date&&day(m.start)>=s.date-1&&n(p.power,300)&&!allied(s,m.j))
 const expected=plan({...s,date:day(m.start)},m.i,m.j,p.power)
 check(JSON.stringify(p)===JSON.stringify(expected)&&m.end===m.start+p.duration*60000&&m.reliefAt===(p.aid?m.start+p.aid.minutes*60000:null))
}
