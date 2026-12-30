export const buildings=['본영','병영','대장간','곡창','마구간','농장','벌목장','철광산','시장','치료소','성벽','사관학교']
export const unlock=[1,1,2,2,3,1,1,1,2,3,4,4]
export const repeat=[1,5,6,7]
export const kinds=['중보병','창병','궁병','기병']
export const weapons=['강화 방패','강철 창','합성궁','기병창']
export const roles=['전선을 유지하고 창병을 제압 · 기동전 취약','기병 돌격 저지 · 사격에 취약','선제 사격으로 창병 견제 · 우회 돌격에 취약','평야 돌격·우회·추격 · 창병과 험지에 취약']
export const templates=[[50,20,20,10],[70,10,15,5],[25,40,30,5],[20,10,20,50],[10,65,25,0]]
export const sum=a=>a.reduce((x,y)=>x+y,0)
export const plots=s=>3+3*s.level[0]
export const cap=s=>1000+1500*s.level[3]
export const slots=s=>s.copies[1]*(1+Math.floor(s.level[1]/3))
export const ready=s=>slots(s)-s.used
export const total=s=>s.units.reduce((a,u)=>a+u.men,0)
export const pool=s=>Math.max(0,s.war.villages.reduce((a,v,j)=>a+(s.held[j]?v.farmers-v.levy:0),0)-total(s))
export const fees=[[180,90,40],[130,70,20],[170,80,65],[90,60,0],[150,90,30],[90,60,0],[95,30,10],[110,70,5],[150,80,20],[160,90,25],[180,120,60],[200,100,50]]
export const cost=(s,i,extra=false)=>fees[i].map(x=>x*(extra?s.level[i]:(s.level[i]+1)*Math.max(1,s.copies[i])))
export function block(s,i,extra=false){
 const l=s.level[i]
 if(extra&&(!l||!repeat.includes(i)))return '추가 건설 불가'
 if(!l&&unlock[i]>s.level[0])return '본영 '+unlock[i]+'단계 필요'
 if((extra||!l)&&sum(s.copies)>=plots(s))return '부지 부족'
 if(!extra&&l>=(i?2*s.level[0]:5))return l===(i?10:5)?'최고 단계':'본영 증축 필요'
 return ''
}
export const recruit=(s,k=0)=>Math.ceil((s.held[2]?15:30)*[1,.7,.9,1.7][k]*(1-.04*Math.max(0,s.level[1]-1)))
export const deal=s=>55-3*s.level[8]
export function upkeep(s){
 let food=0,gold=0
 for(const u of s.units)u.ranks.forEach((r,k)=>{
  food+=r.men*(k===3?2:1)
  gold+=r.men*[1,.5,.75,2][k]
 })
 return {food,gold:Math.ceil(gold)}
}
export const rank=(men=0,goal=0,training=0,gear=0)=>({men,goal,training,gear})
export function expand(s){
 if(Object.hasOwn(s,'copies'))return s
 if(s.level.length!==5||!s.level[0]||!s.level.every(x=>Number.isInteger(x)&&x>=0&&x<=3))throw Error('기존 시설 오류')
 for(const [i,u] of s.units.entries()){
  if(![u.men,u.training,u.gear].every((x,k)=>Number.isInteger(x)&&x>=0&&x<=[100,s.level[1],s.level[2]][k])||'ranks' in u||'levyLimit' in u)throw Error('기존 병력 오류')
  const old=[0,2,1][i]
  u.at=-1;u.move=null;u.levyLimit=80
  u.ranks=kinds.map((_,k)=>k===old?rank(u.men,100,u.training,u.gear):rank())
  delete u.training;delete u.gear
 }
 s.level.push(s.level[3],0,0,0,0,0,0)
 s.level[0]=Math.max(s.level[0],...s.level.map((l,i)=>l?Math.max(unlock[i],Math.ceil(l/2)):0))
 s.copies=s.level.map(l=>+!!l)
 s.used=s.crisis=0
 return s
}
export function verifyEstate(s,n,check){
 check(Array.isArray(s.level)&&Array.isArray(s.copies)&&s.level.length===12&&s.copies.length===12&&s.level[0]&&sum(s.copies)<=plots(s))
 check(s.level.every((l,i)=>n(l,i?2*s.level[0]:5)&&n(s.copies[i],repeat.includes(i)?18:1)&&!!l===!!s.copies[i]&&(!l||unlock[i]<=s.level[0])))
 check(n(s.used,slots(s))&&n(s.crisis,10))
 check(Array.isArray(s.units)&&s.units.length===3&&s.units.every(u=>[0,20,40,60,80].includes(u.levyLimit)&&n(u.wins,1e9)&&Array.isArray(u.ranks)&&u.ranks.length===4&&
 u.ranks.every(r=>n(r.goal,10000)&&n(r.men,r.goal)&&n(r.training,s.level[1])&&n(r.gear,s.level[2]))&&u.men===sum(u.ranks.map(r=>r.men))))
}
export function casualties(u,count,weights){
 const losses=[0,0,0,0]
 count=Math.min(count,Math.max(0,u.men-1))
 const score=u.ranks.map((r,k)=>r.men*weights[k])
 while(count-->0){
  let best=-1
  for(let k=0;k<4;k++)if(u.ranks[k].men&&(best<0||score[k]/(losses[k]+1)>score[best]/(losses[best]+1)))best=k
  losses[best]++;u.ranks[best].men--;u.men--
 }
 return losses
}
