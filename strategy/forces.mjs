// Fictional game establishments. The last two columns are equipment, not personnel.
export const arms=['보병','기갑병','포병','지원병','전차','야포']
export const templates=[
 ['보병', [3200,0,400,600,0,24],1,1.1,'진지 방어'],
 ['기갑',[700,1200,300,800,120,18],1.28,.93,'돌파'],
 ['포병',[400,0,1600,600,0,96],1.08,1.12,'포격'],
 ['기계화',[2100,650,350,700,60,24],1.15,1,'기동전'],
 ['경보병',[2100,0,120,280,0,8],.95,1.05,'소규모 신속 대응'],
 ['화력지원',[600,300,1300,600,24,84],1.13,1.12,'보병과 합동 시 화력 +15%']
]
export const types=templates.map(t=>t[0])
export const sum=a=>a.slice(0,4).reduce((n,v)=>n+v,0)
export const full=u=>templates[u.type][1]
export const fill=u=>sum(u.count)/sum(full(u))
export const missing=u=>sum(full(u))-sum(u.count)
export function allocate(c,u,n,branch=-1){
 if(!Number.isInteger(n)||n<0||branch< -1||branch>3||!Number.isInteger(branch))throw Error('배정 인원 확인')
 const old=sum(u.count)
 let left=Math.min(c.men,n),added=0
 for(const i of [0,1,2,3]){
  if(branch!==-1&&branch!==i)continue
  const add=Math.min(left,full(u)[i]-u.count[i])
  u.count[i]+=add;added+=add;left-=add
 }
 c.men-=added
 if(added)u.xp*=old/(old+added)
 return added
}
export function refit(c,u,type){
 if(!templates[type]||!Number.isInteger(type)||type===u.type)throw Error('편제 확인')
 const before=sum(u.count)
 u.type=type
 u.count=u.count.map((v,i)=>Math.min(v,full(u)[i]))
 c.men+=before-sum(u.count)
}
export function available(u,ratio,time){
 if(u.arrival>time)return 0
 const weight=[1,1,1,1,15,12]
 const points=a=>a.reduce((s,v,i)=>s+v*weight[i],0)
 return points(u.count)/points(full(u))*Math.min(1,fill(u)/.7)*
  (.5+u.gear/200)*(.6+u.morale/250)*(1-u.fatigue/200)*(.4+Math.min(100,ratio)*.006)
}
export const nominal=u=>sum(full(u))+full(u)[4]*15+full(u)[5]*12
export function strength(group,ratio,time){
 const stats=arms.map((_,i)=>group.reduce(([n,m],u)=>[n+u.count[i],m+full(u)[i]],[0,0]))
 const total=stats.slice(0,4).reduce(([a,b],[n,m])=>[a+n,b+m],[0,0])
 const power=group.reduce((n,u)=>n+nominal(u)*available(u,ratio,time),0)
 const base=group.reduce((n,u)=>n+nominal(u),0)
 return {stats,total,score:Math.round(power*100/(base||1)),risk:group.filter(u=>fill(u)<.7).length}
}
