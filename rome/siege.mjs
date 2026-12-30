// Read-only replay. All clocks are relative to the existing v5 expedition.
import {roads,routes,towns} from './world.mjs'
import {standings,owner,player,cover} from './frontier.mjs'
const minute=60000
const stages=['사격','돌격','백병전','우회','사기 판정','추격']
const bounds=[.15,.32,.6,.76,.9,1]
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))
export function siegeClock(m,now){
 const start=m.end-m.plan.siege*minute
 const fraction=(now-start)/(m.end-start)
 const done=bounds.filter(b=>b<=fraction).length
 return {start,done,stage:fraction<0?'접근':stages[done]||'종료',percent:clamp(Math.floor(fraction*100),0,100)}
}
// The initial forecast remains in the save. Neighbours can withdraw, or
// a stronger rival can step in as the line weakens. Only one joins the battle.
function dispatch(s,m,board,when,pressure){
 const target=owner(s,m.j),us=board.stats[player]
 const options=[]
 for(const {to,type} of roads[m.j]){
  const id=owner(s,to)
  if(!id||id===player||id===target)continue
  const rival=us.rival===id||board.stats[id].rival===player
  const initial=m.plan.aid?.from===to
  if(us.count===1&&!initial&&!rival)continue
  const delay=(routes[type][0]+10)*minute
  const at=when+delay
  if(at>m.end)continue
  const garrison=cover(s,to)
  const incentive=(rival?50:10)+(initial?45:0)+Math.min(20,us.count*2)+pressure-Math.min(80,garrison)
  const roll=(Math.floor(when/minute)+to*29+m.j*13)%100
  if(incentive<=roll)continue
  options.push({id,from:to,rival,force:rival?45:25,at})
 }
 return options.sort((a,b)=>b.force-a.force||a.at-b.at)[0]||null
}
export function siege(s,m,now){
 const p=m.plan,clock=siegeClock(m,now),f=p.fight,base=towns[m.j][2]
 const board=standings(s),rows=[]
 let defense=base,attack=0,spirit=100,enemy=100,wear=0,aid=null,arrived=false
 const scale=p.attack/Math.max(1,f.phases.reduce((a,b)=>a+b,0))
 const finish=k=>clock.start+Math.round(bounds[k]*(m.end-clock.start))
 for(let k=0;k<clock.done;k++){
  const at=finish(k)
  if(!aid&&(k===0||k===1||k===2)){
   const pressure=clamp(Math.round(30*(p.attack/base-1))+(100-enemy),-25,40)
   aid=dispatch(s,m,board,at,pressure)
  }
  if(aid&&!arrived&&aid.at<=at){
   arrived=true;defense+=aid.force;enemy=Math.min(100,enemy+12)
  }
  let impact=0
  if(k<4){
   const exposure=[f.enemy[2],f.enemy[1],f.enemy[0],f.enemy[3]][k]
   const opening=k===3?1+(100-enemy)/120:1
   impact=Math.round(f.phases[k]*scale*(spirit/100)*opening)
   attack+=impact
   enemy=Math.max(25,enemy-Math.round(impact*36/defense))
   const resistance=Math.ceil(exposure*enemy/100*Math.min(1.5,defense/Math.max(1,p.attack)))
   wear+=resistance
   spirit=Math.max(40,spirit-Math.ceil(resistance/7))
  }else if(k===4){
   attack=Math.round(attack*(1+(spirit-enemy)/450))
  }
  rows.push({name:stages[k],impact,attack,defense,spirit,enemy})
 }
 if(aid&&!arrived&&aid.at<=now){arrived=true;defense+=aid.force}
 const won=attack>=defense
 const pursuit=clock.done===6&&won?f.pursuit:0
 return {...clock,rows,attack,defense,won,aid,arrived,pursuit,attrition:Math.max(0,Math.floor((wear-70)/25))}
}
