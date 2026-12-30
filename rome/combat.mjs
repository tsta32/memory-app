import {sum,templates} from './estate.mjs'
import {leader,commandBonus} from './gens.mjs'
import {towns} from './world.mjs'
export const matrix=[[100,130,110,90],[75,100,70,160],[80,140,100,50],[110,45,180,100]]
export const terrain=['평야','산악','숲','성곽']
export const command=(s,i)=>100+50*commandBonus(s,i)+100*s.level[0]
export const morale=s=>100-6*s.crisis
export function power(s,i){
 const u=s.units[i],p=leader(s,i)
 if(!u.men)return 0
 const bonus=sum(u.ranks.map((r,k)=>r.men*(10*r.training+15*r.gear+([0,2,1,3,0][p.trait]===k?4:0)+([0,2,1,3][p.skill]===k?2:0))))/u.men
 const excess=Math.max(0,u.men-command(s,i))
 return Math.round((u.men+bonus+commandBonus(s,i)-excess*.25)*morale(s)/100)
}
export function engagement(u,j,type,power,levy,porters){
 const land=type==='산길'?1:towns[j][4]===5?3:towns[j][4]===1?2:0
 const enemy=templates[j%templates.length]
 const a=u.ranks.map((r,k)=>r.men+(k===1?levy*.8:0))
 const weight=[1,1,[1,1.1,.85,.85][land],[1.15,.55,.65,.5][land]]
 const scale=Math.max(0,power+levy*.8-porters)/Math.max(1,sum(a))
 const hits=a.map((v,k)=>v*scale*weight[k]*sum(enemy.map((pct,b)=>pct*matrix[k][b]))/10000)
 const screen=Math.min(1,(a[0]+a[1])/Math.max(1,a[2]))
 const flank=Math.max(0,1-enemy[1]/40)
 const volley=hits[2]*(.65+.35*screen)
 const charge=hits[3]*.65
 const melee=hits[0]+hits[1]
 const sweep=hits[3]*.35*flank
 const attack=Math.round(volley+charge+melee+sweep)
 const risk=a.map((_,k)=>sum(enemy.map((pct,b)=>pct*matrix[b][k]))/10000*[1,1,1-.6*screen,1/weight[3]][k])
 return {land,enemy,attack,phases:[volley,charge,melee,sweep].map(Math.round),risk,pursuit:Math.floor(hits[3]*.12)}
}
