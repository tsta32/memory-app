import {towns,roads,approach,districts,provinces,routes} from './world.mjs'
export const powers=['독립 마을',...provinces.map(x=>x+' 세력'),...districts.map(x=>x.name)]
export const player=powers.length
export const title=f=>f===player?'아르데아':powers[f]
export const owner=(s,j)=>s.held[j]?player:s.war.villages[j].owner
export const location=(s,i)=>s.mission?.i===i?s.mission.j:s.units[i].move?.to??s.units[i].at
export const locked=(s,i)=>s.mission?.i===i||!!s.units[i].move
export function standings(s){
 const stats=Array.from({length:player+1},(_,id)=>({id,count:0,score:0,near:new Set(),rival:0}))
 s.held.forEach((_,j)=>{
  const a=stats[owner(s,j)]
  if(!a.id)return
  a.count++;a.score+=towns[j][2]+40
  for(const {to} of roads[j]){
   const b=owner(s,to)
   if(b&&a.id!==b)a.near.add(b)
  }
 })
 const ranked=stats.filter(a=>a.count).sort((a,b)=>b.score-a.score||a.id-b.id)
 for(const a of ranked){
  const gap=f=>Math.abs(stats[f].score-a.score)
  a.rival=[...a.near].filter(f=>Math.min(stats[f].score,a.score)*2>=Math.max(stats[f].score,a.score)).sort((x,y)=>gap(x)-gap(y)||x-y)[0]||0
 }
 return {stats,ranked}
}
export function intervention(s,j,attacker,board){
 const target=owner(s,j),a=board.stats[attacker]
 const nearby=roads[j].flatMap(({to,type})=>{
  const id=owner(s,to),b=board.stats[id]
  if(!id||id===target||id===attacker||id===player)return []
  const rival=b.rival===attacker||a.rival===id
  const pressure=rival?85:a.score>b.score?60:Math.min(40,5*a.count)
  if((s.date*37+j*13+to*29)%100>=pressure)return []
  return [{from:to,id,rival,minutes:routes[type][0]+10,force:rival?45:25}]
 })
 return nearby.sort((a,b)=>b.force-a.force||a.minutes-b.minutes)[0]||null
}
export function cover(s,j){
 return s.units.reduce((n,u,i)=>{
  if(locked(s,i))return n
  const at=Math.max(0,u.at)
  return n+(at===j?u.men:roads[j].some(e=>e.to===at)?Math.floor(u.men/2):0)
 },0)
}
export function counter(s,i,via,loads,board){
 const us=board.stats[player]
 if(us.count<3)return null
 const targets=[]
 s.held.forEach((h,j)=>{
  if(!h||!j||loads.some(([k])=>k===j)||s.war.raid?.j===j)return
  const guard=cover({...s,mission:{i}},j)
  for(const {to} of roads[j]){
   const id=owner(s,to)
   if(!id||id===player)continue
   const rival=board.stats[id].rival===player||us.rival===id
   if((j*23+s.date*17+to)%100>=(rival?85:Math.min(65,us.count*6)))continue
   const force=65+(rival?35:0)+Math.min(60,us.count*2)
   targets.push({j,id,from:to,force,rival,holdings:us.count,priority:force-guard+(via===j?10:0)})
  }
 })
 return targets.sort((a,b)=>b.priority-a.priority)[0]||null
}
// A camp is outside the settlement. Only the endpoints may be unoccupied.
export function route(s,i,to){
 const u=s.units[i],start=Math.max(0,u.at),end=Math.max(0,to)
 if(!towns[end]||u.at===to||(!s.held[end]&&!approach(s,end)))return null
 const q=[start],dist=new Map([[start,0]])
 for(const j of q){
  if(j===end)break
  for(const e of roads[j]){
   if(dist.has(e.to)||(!s.held[e.to]&&e.to!==end))continue
   dist.set(e.to,dist.get(j)+routes[e.type][0]);q.push(e.to)
  }
 }
 if(!dist.has(end)&&to!==-1)return null
 const minutes=Math.max(5,Math.ceil((dist.get(end)??120)/2))
 return {minutes,food:to===-1?0:Math.ceil(minutes*u.men/100)}
}
export function settleMoves(s,t,log){
 s.units.forEach((u,i)=>{
  if(!u.move||u.move.end>t)return
  u.at=u.move.to;u.move=null
  log(s,'제'+(i+1)+'군단 · '+(u.at<0?'본영 복귀':towns[u.at][0]+' 외곽 야영'),i)
 })
}
export function verifyMoves(s,now,n,check){
 s.units.forEach((u,i)=>{
  check(n(u.at+1,towns.length)&&Number.isInteger(u.at)&&(u.men||u.at===-1))
  const m=u.move
  if(m===null)return
  check(m&&u.men&&s.mission?.i!==i&&Number.isInteger(m.to)&&n(m.to+1,towns.length)&&m.to!==u.at&&n(m.start,now)&&n(m.minutes,35*towns.length)&&m.minutes>=5&&m.end===m.start+m.minutes*60000)
 })
}
