import {mandate,regional,detached,demand,profile,fronts,slot,leader,independent,divisions,field,estimate} from './organization.mjs'
export {fronts} from './organization.mjs'
// Pure simulation. Time and daily aggregate counts are supplied by the host.
export const names=['영국','프랑스','독일','소련','스페인','이탈리아']
import {towns,links,capital,roads,distance,routes,sizes,role,zones} from './atlas.mjs'
import {sum,templates,fill,full,allocate,available,nominal,missing} from './forces.mjs'
export {towns,links} from './atlas.mjs'
export {types} from './forces.mjs'
export const costs=[80,100,150,300,400,600]
export const traits=['공격적','신중함','병력 중시','계획적']
// rank is the legacy post tier. grade belongs to the officer, independent of the slot.
export const grades=['준장','소장','중장','대장']
export function changeGrade(g,j,delta){
 const h=g.countries[g.player].staff[j]
 if(!h||![-1,1].includes(delta)||!grades[h.grade+delta])throw Error('계급 범위를 확인하세요.')
 const old=h.grade
 h.grade+=delta
 report(g,'인사국 · '+officerName(g.player,h.id)+' '+grades[old]+' → '+grades[h.grade]+' · 보직 유지')
}
export const phases=['평화','긴장','전쟁','휴전']
export const hour=3600000
export const day=t=>Math.floor((t+9*hour)/(24*hour))
const cap=(v,max=100)=>Math.max(0,Math.min(max,v))
const ids=(n,fn)=>Array.from({length:n},(_,i)=>fn(i))
function roll(g){g.seed=(Math.imul(1664525,g.seed)+1013904223)>>>0;return g.seed/4294967296}
export function activity(raw){
 const result=new Map()
 for(const [key,n] of Object.entries(JSON.parse(raw||'{}'))){
  const m=/^civ1:(?:en|ja):(\d+):.+$/.exec(key)
  if(m&&Number.isSafeInteger(n)&&n>=0&&n<=1000000)result.set(+m[1],(result.get(+m[1])||0)+n)
 }
 return result
}
// Command state stays in the local campaign. Dates are simulation timestamps.
export const doctrines=['총공세','적극 공세','균형','적극 방어','철벽방어','자율']
export const modifiers=[[1.25,.8],[1.12,.9],[1,1],[.85,1.2],[.6,1.4]]
export function postState(now){
 return {stance:5,goal:-1,next:0,dug:now,battles:0,victories:0,holds:0,seen:-1,stamp:0,estimate:0,confidence:0}
}
export function stance(g,i,f){
 const c=g.countries[i],t=c.theaters[f]
 if(t.stance!==5)return t.stance
 if(t.ratio<65||g.ops.some(o=>o.enemy===i&&o.target===t.base))return 4
 return [1,4,3,2][leader(c,2,f).trait]
}
export function entrench(g,t){
 if(t.goal>=0)return 0
 const days=Math.floor((g.time-t.dug)/(24*hour))
 return days>=14?.45:days>=7?.30:days>=3?.15:days>=1?.05:0
}
export const leg=(a,b)=>towns[a][1]!==towns[b][1]&&role(a)==='항만'&&role(b)==='항만'?12:
 Math.max(role(a)==='철도'||role(b)==='철도'?4:6,Math.ceil(distance(a,b)/6))
// Shortest friendly route by travel time, including captured rail junctions.
export function itinerary(g,i,base,goals){
 const costs=new Map([[base,0]]),via=new Map(),pending=new Set([base])
 if(g.cities[base]?.owner!==i)return null
 while(pending.size){
  let a
  for(const j of pending)if(a===undefined||costs.get(j)<costs.get(a))a=j
  if(goals.includes(a)){
   const path=[a]
   while(via.has(path[0]))path.unshift(via.get(path[0]))
   return {path,hours:costs.get(a)}
  }
  pending.delete(a)
  for(const b of roads[a]){
   if(g.cities[b].owner!==i)continue
   const cost=costs.get(a)+leg(a,b)
   if(cost<(costs.get(b)??Infinity)){pending.add(b);via.set(b,a);costs.set(b,cost)}
  }
 }
 return null
}
function march(t,path,now){
 t.dug=now;t.goal=path.length>1?path.at(-1):-1
 t.next=t.goal<0?0:now+hour*leg(path[0],path[1])
}
export function relocate(g,f,dest){
 const i=g.player,c=g.countries[i],t=c.theaters[f]
 if(!t||t.goal>=0||t.base===dest||g.ops.some(o=>o.from===i&&o.front===f)||!present(g,c,f).length)throw Error('현재 군단은 이동할 수 없습니다.')
 const route=itinerary(g,i,t.base,[dest])
 if(!route)throw Error('연결된 아군 도시만 이동 가능')
 march(t,route.path,g.time)
 report(g,fronts[f]+' · '+towns[dest][0]+' 이동 · '+route.hours+'시간')
}
function marches(g){
 for(const [i,c] of g.countries.entries())for(const [f,t] of c.theaters.entries()){
  while(t.goal>=0){
   const route=itinerary(g,i,t.base,[t.goal])
   if(!route||route.path.length<2){
    march(t,[t.base],g.time)
    g.ops=g.ops.filter(o=>o.from!==i||o.front!==f)
    if(i===g.player)report(g,fronts[f]+' · 경로 단절로 이동 중단')
    break
   }
   if(t.next>g.time)break
   t.base=route.path[1];march(t,route.path.slice(1),t.next)
  }
 }
}
export function cancel(g,o){
 if(!o||o.from!==g.player)return
 const t=g.countries[o.from].theaters[o.front]
 if(t.goal>=0)march(t,[t.base],g.time)
 g.ops=g.ops.filter(a=>a!==o)
}
function observe(g,i,force=false){
 if(i===g.player||relation(g,i,g.player)?.state!==2)return
 const observer=g.countries[g.player],skill=leader(observer,2,0).skill[2]
 for(const [f,t] of g.countries[i].theaters.entries()){
  const near=roads[t.base].some(a=>g.cities[a].owner===g.player)
  if(!force&&t.stamp&&!near&&g.time-t.stamp<48*hour)continue
  const n=present(g,g.countries[i],f).reduce((s,u)=>s+sum(u.count),0)
  t.seen=n?t.base:-1;t.stamp=g.time
  t.confidence=Math.round(35+skill*.3+(near?29:0))
  t.estimate=Math.round(n*(1+(roll(g)-.5)*(1-t.confidence/100))/100)*100
 }
}
function activeWars(g,i){return g.wars.filter(w=>w.state===2&&(w.a===i||w.b===i)).length}
function coverage(g,i,id){
 const c=g.countries[i]
 return c.theaters.reduce((total,t,f)=>{
  const reach=1/(1+distance(t.base,id)/27)
  const tied=t.goal>=0||g.ops.some(o=>o.from===i&&o.front===f)
  return total+present(g,c,f).reduce((n,u)=>n+available(u,t.ratio,g.time)*nominal(u),0)*reach*(tied?.25:1)
 },0)
}
function opportunity(g,i,j,id){
 const other=g.countries[j],judgment=leader(g.countries[i],2,0).skill[2]
 const mobilized=other.theaters.some(t=>t.goal>=0)||g.ops.some(o=>o.from===j)
 const fort=other.theaters.find(t=>t.base===id)
 const defense=coverage(g,j,id)*(role(id)==='요새'?1.25:1)*(fort?1+entrench(g,fort):1)
 const odds=(coverage(g,i,id)+1800)/(defense+1800)
 const disorder=other.theaters.some(t=>t.ratio<55)? .35:0
 return Math.min(2,odds)+activeWars(g,j)*.22+disorder+(mobilized?.2:0)
  -activeWars(g,i)*.43-g.countries[i].wear/110+(roll(g)-.5)*(1-judgment/110)
}
function politics(g,w){
 if(w.until>g.time)return
 if(w.state===3)return diplomacy(g,w,0)
 if(w.state===2){
  const tired=Math.max(g.countries[w.a].wear,g.countries[w.b].wear)
  if(roll(g)<.035+tired*.0025)diplomacy(g,w,3)
  return
 }
 let score=-Infinity
 for(const [a,b] of links){
  const x=g.cities[a].owner,y=g.cities[b].owner
  if(Math.min(x,y)!==w.a||Math.max(x,y)!==w.b)continue
  if(x!==g.player)score=Math.max(score,opportunity(g,x,y,b))
  if(y!==g.player)score=Math.max(score,opportunity(g,y,x,a))
 }
 if(score>0&&roll(g)<Math.min(.55,.013+.082*score**2))diplomacy(g,w,w.state+1)
}

export function assignRegion(g,f,r){
 const c=g.countries[g.player],t=c.theaters[f]
 if(!field(c).includes(f)||!Number.isInteger(r)||r< -1||r>=c.theaters.length)throw Error('권역을 확인하세요.')
 if(g.ops.some(o=>o.from===g.player&&o.front===f))throw Error('작전 종료 후 배속을 변경하세요.')
 t.region=r
 report(g,fronts[f]+' · '+(r<0?'독립군단 전환':'제'+(r+1)+'권역 배속 · '+officerName(g.player,leader(c,3,r).id)))
}
export function setDivisionStatus(g,d,free){
 const c=g.countries[g.player],units=c.units.filter(u=>u.division===d)
 if(d===independent||!units.length||units.some(u=>u.arrival>g.time||g.ops.some(o=>o.from===g.player&&o.front===u.front)))throw Error('이동·작전 종료 후 변경하세요.')
 for(const u of units)u.free=free
}
export function joinDivision(g,i,d){
 const c=g.countries[g.player],u=c.units[i]
 if(!u||u.arrival>g.time||g.ops.some(o=>o.from===g.player&&o.front===u.front))throw Error('작전·이동 중 편제 변경 불가')
 if(d!==independent&&(!Number.isInteger(d)||d<0||d>=divisions(c)))throw Error('사단을 확인하세요.')
 const member=c.units.find(v=>v.division===d)
 u.division=d;u.free=d!==independent&&!!member?.free
}
export function discretion(g,i,f){
 const c=g.countries[i],r=c.theaters[f].region
 const commander=regional(c,f)
 const appointed=commander&&commander.ready<=g.time
 const h=appointed?commander:leader(c,2,f)
 const rules=r<0?null:c.theaters[r].rules
 const caution=rules?[0,.09,.23][rules.liability]:0
 const ambition=appointed?(profile(h).ambition-50)/280:0
 const attack=rules?.attack??1
 const chance=Math.max(.01,[.66,.28,.33,.42][h.trait]+ambition-caution+(attack===2?.14:0))
 return {h,r,rules,attack,relief:[0,24,48][rules?.relief??1],recall:rules?.recall??true,
  chance:attack===0||rules?.until>g.time?0:chance,reach:attack===2?36:18,
  threshold:(h.trait===0?.05:.3)+caution-ambition}
}
export function accountability(g,i,f){
 const c=g.countries[i],r=c.theaters[f].region
 if(r<0)return
 const rules=c.theaters[r].rules,duration=[0,24,48][rules.liability]
 rules.losses++
 rules.until=Math.max(rules.until,g.time+duration*hour)
 if(i===g.player)report(g,'제'+(r+1)+'권역 · '+fronts[f]+' 패전 · '+(duration?duration+'시간 독자 공세 정지':'경과 보고'))
}

function officer(g,rank,id){
 return {id,rank,grade:rank,age:30+rank*6+Math.floor(roll(g)*8),watch:false,wins:0,fights:0,
  skill:ids(7,()=>40+Math.floor(roll(g)*49)),potential:roll(g),trait:Math.floor(roll(g)*4),
  training:0,ready:0,merit:0,specialty:Math.floor(roll(g)*templates.length)}
}
export function start(player,now,counts,seed){
 const g={version:2,player,seed,origin:now,time:now,day:day(now),miss:0,penalty:0,credits:0,
  earned:0,base:counts.get(day(now))||0,answers:0,log:[],wars:[],ops:[],cities:[],countries:[],serial:0}
 g.cities=towns.map(([,home],i)=>({owner:home,dev:[81,72,62][i%3],anger:8,focus:0,guard:0}))
 g.countries=names.map((_,i)=>({
  wear:0,cash:[44000,39000,42000,30000,22000,31000][i],men:[15000,21000,23000,45000,12000,17000][i],
  policy:[1,1,1,1],effective:[1,1,1,1],support:0,
  theaters:ids(3,j=>({...postState(now),region:i===player||j===2?-1:0,rules:mandate(),base:capital(i)+(i===1?[0,7,1]:[0,1,2])[j],supply:1,recruit:1,boost:0,ratio:100})),
  units:ids(12,j=>({free:false,tradition:0,front:Math.floor(j/4),division:j>=10?independent:Math.floor(j/2),type:j%6,count:templates[j%6][1].map(v=>Math.floor(v*(j<8?.92:.8))),gear:95,
   xp:42,morale:90,fatigue:0,arrival:0})),
  staff:ids(23,j=>officer(g,j<12?0:j<17?1:j<20?2:3,g.serial++))
 }))
 for(let a=0;a<6;a++)for(let b=a+1;b<6;b++)g.wars.push({a,b,state:1,until:0})

 report(g,'최고사령부 출범 · 국경 도시를 선택해 전황을 확인하세요.')
 return advance(g,now,counts)
}
const report=(g,msg)=>{g.log.unshift({at:g.time,msg});g.log.length=Math.min(50,g.log.length)}
export const relation=(g,a,b)=>g.wars.find(w=>w.a===Math.min(a,b)&&w.b===Math.max(a,b))
export function adjacent(g,who,id){
 return roads[id].some(k=>g.cities[k].owner===who)
}
export const headquarters=(g,i)=>zones(g,i).filter(z=>z.cities.length>1).length>=2
export function defender(g,i,target){
 const c=g.countries[i]
 let best=Infinity,index=0
 c.theaters.forEach((t,f)=>{
  if(!present(g,c,f).length)return
  const route=itinerary(g,i,t.base,[target])
  if(!route)return
  const cost=route.hours+(t.goal>=0?6:0)+(g.ops.some(o=>o.from===i&&o.front===f)?12:0)
  if(cost<best){best=cost;index=f}
 })
 return index
}
export function diplomacy(g,w,state){
 if(!w||g.time<w.until)throw Error('협정 유지 기간입니다.')
 w.state=state;w.until=g.time+(state===3?120:24)*hour
 if([w.a,w.b].includes(g.player))report(g,names[w.a]+' · '+names[w.b]+' — '+phases[state])
 if(state===2){
  if(w.a===g.player||w.b===g.player)observe(g,w.a===g.player?w.b:w.a,true)
 }else g.ops=g.ops.filter(o=>{
  if(relation(g,o.from,o.enemy)!==w)return true
  const t=g.countries[o.from].theaters[o.front]
  if(t.goal>=0)march(t,[t.base],g.time)
  return false
 })
}
const present=(g,c,f)=>c.units.filter(u=>u.front===f&&u.arrival<=g.time)
export function forecast(g,i,policy=g.countries[i].policy){
 const c=g.countries[i],owned=g.cities.filter(x=>x.owner===i)
 const effective=c.effective.map((x,k)=>(x+policy[k])/2)
 const [tax,draft,budget,invest]=effective
 const eff=(i===g.player?1-g.penalty/100:1)*(1-c.wear*.003)
 const scale=3/sizes[i]
 const output=owned.reduce((n,x)=>n+x.dev*(1-x.anger/150),0)*eff*scale
 const development=k=>g.cities.reduce((n,x,j)=>n+(x.owner===i&&role(j)===k?x.dev:0),0)*scale
 const cost=owned.reduce((s,x)=>s+100*x.focus,0),admin=650+10*Math.max(0,owned.length-sizes[i])**2
 const income=Math.round(output*(9+tax*4)+(g.cities[capital(i)].owner===i?240*eff:0))
 const military=Math.round(700*budget),industry=Math.round(400*invest)
 const net=income-cost-admin-military-industry
 const men=Math.round(output*(1+draft)*[1,1.1,1.2,2,.8,1][i])
 const growth=c.cash+net>0?.09+invest*.1:-.2
 const production=(c.cash+net>0?1:.5)*(.7+budget*.3)*(output+development('공업')*eff*.25)/220
 const transport=1100+development('철도')+development('교통')
 const anger=tax+draft-2.35+c.wear*.012+Math.max(0,owned.length-sizes[i]-2)*.3-(c.support>(g.day+1)*24*hour-9*hour?2:0)
 return {owned,effective,eff,production,transport,cost,admin,income,military,industry,net,men,growth,anger}
}
export const growthFor=(plan,x)=>Math.min(100-x.dev,plan.growth<0?Math.max(-x.dev,plan.growth):plan.growth+x.focus*.25)
export const share=(c,f,k,v=c.theaters[f][k])=>(1+v)/c.theaters.reduce((s,t,j)=>s+1+(j===f?v:t[k]),0)
function economy(g,i){
 const c=g.countries[i],plan=forecast(g,i)
 const {owned,eff,production,transport}=plan
 c.effective=plan.effective
 c.cash=cap(c.cash+plan.net,999999)
 c.men=cap(c.men+plan.men,150000)
 for(const x of owned){
  const id=g.cities.indexOf(x),home=towns[id][1]
  x.dev=cap(x.dev+growthFor(plan,x))
  x.anger=cap(x.anger+plan.anger+(home===i?0:1.5))
  if(home!==i&&x.anger>90&&x.guard<g.time){
   x.owner=home;x.anger=35;x.focus=0;x.guard=g.time+72*hour
   if([home,i].includes(g.player))report(g,towns[id][0]+' 독립 · 통치권 변동')
  }
 }
 const hops=routes(g,i)
 for(const [f,t] of c.theaters.entries()){
  if(g.cities[t.base].owner!==i&&hops.size){t.base=hops.keys().next().value;march(t,[t.base],g.time)}
  const group=present(g,c,f).sort((a,b)=>fill(a)-fill(b))
  const depth=hops.get(t.base)
  const occupation=owned.filter(x=>towns[g.cities.indexOf(x)][1]!==i).length
  const reach=depth===undefined?0:1/(1+depth*.035+occupation*.025)
  if(!reach){t.dug=g.time;for(const u of group){u.morale=cap(u.morale-6);u.fatigue=cap(u.fatigue+6)}}
  t.ratio=Math.round(cap(transport*production*share(c,f,'supply')*reach/Math.max(1,group.reduce((n,u)=>n+demand(c,u),0))+(t.boost>g.time?35:0),135))
  let pool=Math.min(c.men,Math.floor(2100*eff*reach*share(c,f,'recruit')))
  for(const u of group){
   if(!reach)continue
   pool-=allocate(c,u,Math.min(pool,250))
   for(const k of [4,5])u.count[k]=Math.min(full(u)[k],u.count[k]+Math.floor(t.ratio/15))
   u.gear=cap(u.gear+t.ratio/20);u.morale=cap(u.morale+(g.cities[capital(i)].owner===i?6:2));u.fatigue=cap(u.fatigue-12)
  }
 }
 if(i===g.player)report(g,'일일 정산 · 도시 '+owned.length+'개 · 국고 '+c.cash+' · 충원 대기 '+c.men)
}
export function order(g,from,target,front,kind='도시',auto=false){
 if(!field(g.countries[from]).includes(front))throw Error('군단을 확인하세요.')
 const c=g.countries[from],enemy=g.cities[target].owner
 if(enemy===from||relation(g,from,enemy)?.state!==2||!adjacent(g,from,target))throw Error('교전 중인 인접 도시만 선택하세요.')
 if(g.cities[target].guard>g.time&&kind!=='교전')throw Error('점령 보호 기간에는 교전만 가능합니다.')
 if(!auto&&kind==='도시'&&g.cities.filter(x=>x.owner===enemy).length===1)throw Error('마지막 거점은 대규모 작전이 필요합니다.')
 if(!present(g,c,front).length||front===2||g.ops.some(o=>o.from===from&&o.front===front))throw Error('가용 군단이 없습니다.')
 if(g.ops.some(o=>o.from===from&&o.target===target))throw Error('이미 작전 중인 도시입니다.')
 const hops=routes(g,from)
 const t=c.theaters[front]
 if(t.goal>=0)throw Error('행군 중인 군단입니다.')
 const path=itinerary(g,from,t.base,roads[target].filter(j=>hops.has(j)))
 if(!path||!hops.has(t.base))throw Error('보급로가 끊겼습니다.')
 const origin=path.path.at(-1)
 march(t,path.path,g.time)
 const begin=g.time+Math.max(path.hours,auto?24:0)*hour
 const duration={'교전':[3,10],'도시':[24,49],'대규모':[72,97]}[kind]
 const end=begin+(duration[0]+Math.floor(roll(g)*duration[1]))*hour
 g.ops.push({origin,from,enemy,target,front,kind,begin,end,auto})
 if([from,enemy].includes(g.player))report(g,names[from]+' · '+towns[target][0]+' '+kind+(begin>g.time?' 준비 · '+((begin-g.time)/hour)+'시간 후':' 작전 개시'))
}
function power(g,c,f,attack){
 const group=present(g,c,f),t=c.theaters[f],cmd=regional(c,f)
 return group.reduce((n,u)=>{
  const staff=[detached(u)?null:cmd,detached(u)?null:leader(c,2,f),u.division===independent?null:leader(c,1,u.division),c.staff[c.units.indexOf(u)]]
  const bonus=staff.reduce((s,a,k)=>{
   if(!a)return s
   const [off,def,jud,log,lead,crisis,scale]=a.skill
   return s+(a.ready>g.time?0:((attack?off:def)+jud+log+lead+(fill(u)<.65?crisis:55)+(k<2?scale:55)-330)/900+(a.specialty===u.type?0.025:0))
  },1)
  const joint=u.type===5&&u.division!==independent&&group.some(v=>v.division===u.division&&[0,4].includes(v.type))
  return n+templates[u.type][attack?2:3]*nominal(u)*available(u,t.ratio,g.time)*(.6+u.xp/150)*bonus*(joint?1.15:1)*(1+u.tradition*.003)
 },0)*modifiers[stance(g,g.countries.indexOf(c),f)][attack?0:1]*(1+Math.min(.1,(attack?t.victories-t.holds:t.holds)*.01))
}
export function defenseFactor(g,i,f,id){
 const t=g.countries[i].theaters[f],path=itinerary(g,i,t.base,[id])
 if(!path)return 0
 const supplied=routes(g,i).has(t.base)
 const busy=g.ops.some(o=>o.from===i&&o.front===f)
 const simultaneous=g.ops.filter(o=>o.enemy===i&&o.target!==id&&defender(g,i,o.target)===f).length
 const dug=t.base===id&&supplied&&!busy?entrench(g,t):0
 return (1+dug)*(supplied?1:.45)*(busy?.25:t.goal>=0?.5:1)/(1+path.hours/12+simultaneous*.7)
}
function fight(g,o){
 const city=g.cities[o.target],a=g.countries[o.from],b=g.countries[o.enemy]
 if(o.cancelled||city.owner!==o.enemy||!adjacent(g,o.from,o.target)||relation(g,o.from,o.enemy)?.state!==2)return
 const f=o.front,d=defender(g,o.enemy,o.target)
 if(a.theaters[f].base!==o.origin)return
 const x=power(g,a,f,true)/(1+.04*(routes(g,o.from).get(o.origin)??100))*(o.kind==='대규모'?1.15:1),y=power(g,b,d,false)*defenseFactor(g,o.enemy,d,o.target)*(1+city.dev/550)*(role(o.target)==='요새'?1.25:1)
 const won=x>0&&roll(g)<x*x/Math.max(1,x*x+y*y)
 for(const [c,k,success,p,q] of [[a,f,won,x,y],[b,d,!won,y,x]]){
  const troops=c===b&&!y?[]:present(g,c,k),involved=new Set()
  if(troops.some(u=>!detached(u))){
   involved.add(slot(c,2,k))
   if(regional(c,k))involved.add(slot(c,3,c.theaters[k].region))
  }
  if(!success&&((c===a&&o.auto)||(c===b&&o.kind!=='교전')))accountability(g,c===a?o.from:o.enemy,k)
  const t=c.theaters[k]
  if(troops.length){
   t.battles++
   if(success){t.victories++;if(c===b)t.holds++}
  }
  for(const u of troops){
   involved.add(c.units.indexOf(u));if(u.division!==independent)involved.add(slot(c,1,u.division))
   const loss=Math.ceil((success?5:12)*(o.kind==='교전'?0.4:o.kind==='대규모'?1.4:1)*(0.6+roll(g)))
   c.wear=cap(c.wear+loss*.045)
   u.tradition=cap(u.tradition+(success?2:1),30)
   u.count=u.count.map((v,j)=>Math.max(0,v-Math.ceil(full(u)[j]*loss/100)));u.gear=cap(u.gear-loss);u.morale=cap(u.morale+(success?5:-12))
   u.fatigue=cap(u.fatigue+18);u.xp=cap(u.xp+2)
  }
  if(troops.length)for(const j of involved){
   const h=c.staff[j];if(h.ready>g.time)continue;h.fights++;if(success)h.wins++
   if((success&&q>p*0.85)||(!success&&q>p*1.6&&roll(g)<h.skill[5]/200)){
    h.merit++
    if(roll(g)<0.12+h.potential*0.5)grow(g,h)
    if(c===g.countries[g.player]&&(h.watch||h.merit===1))report(g,'인사국 · '+officerName(g.player,h.id)+' 전공 인정')
   }
  }
 }
 // Local commanders cannot eliminate a nation on their own.
 const last=g.cities.filter(x=>x.owner===o.enemy).length===1
 const approved=o.from===g.player&&!o.auto&&o.kind==='대규모'
 const taken=won&&o.kind!=='교전'&&city.guard<=g.time&&(!last||approved)
 if(taken){
  a.theaters[f].base=o.target;a.theaters[f].dug=g.time
  // Allow local commanders to regroup on the next line, even while offline.
  for(const id of roads[o.target]){
   const neighbor=g.cities[id]
   if(neighbor.owner===o.enemy)neighbor.guard=Math.max(neighbor.guard,g.time+36*hour)
  }
 }
 if(taken)Object.assign(city,{owner:o.from,anger:45,dev:city.dev*0.92,focus:0,guard:g.time+72*hour})
 if([o.from,o.enemy].includes(g.player))report(g,fronts[g.player===o.from?f:d]+' 전적 · '+towns[o.target][0]+' · '+(g.player===o.from?'공격':'방어')+' · '+((g.player===o.from)===won?'승리':'패배')+(taken?' · '+names[o.from]+' 점령':''))
}
function grow(g,h){const k=Math.floor(roll(g)*7);h.skill[k]=cap(h.skill[k]+1+Math.floor(roll(g)*6))}
function daily(g){
 for(const w of g.wars)politics(g,w)
 for(const [i,c] of g.countries.entries()){
  c.wear=cap(c.wear+(activeWars(g,i)? .22*activeWars(g,i):-3))
  economy(g,i)
  if((g.day-day(g.origin))%365===0)c.staff.forEach((h,j)=>{
   if(++h.age>=68){
    if(i===g.player)report(g,'인사국 · 장교 '+(h.id+1)+'호 정년 퇴임')
    c.staff[j]=officer(g,h.rank,g.serial++)
   }
  })
  for(let k=0;k<divisions(c);k++){
   const j=c.units.findIndex(u=>u.division===k)
   if(j<0)continue
   const h=c.staff[j],boss=c.staff[slot(c,1,k)]
   if(h.merit>=3&&h.merit>boss.merit+1&&!h.watch&&!boss.watch&&h.ready<=g.time&&boss.ready<=g.time){
    exchange(g,c,j,slot(c,1,k),false)
    if(i===g.player)report(g,'인사국 · 장교 '+(h.id+1)+'호 사단장 발탁')
   }
  }
  const hops=routes(g,i)
  // A locally commanded attack can be recalled to defend its district.
  for(const o of [...g.ops]){
   if(!o.auto||o.from!==i)continue
   const t=c.theaters[o.front]
   if(discretion(g,i,o.front).recall&&t.stance===5&&g.ops.some(x=>x.enemy===i&&x.kind!=='교전'&&x.end<o.end&&(x.target===t.base||roads[t.base].includes(x.target)))){
    g.ops=g.ops.filter(a=>a!==o)
    march(t,[t.base],g.time)
    if(i===g.player)report(g,fronts[o.front]+' · 적 공세에 대비해 자체 공세 중단')
   }
  }
  for(const f of field(c)){
   const rules=discretion(g,i,f),h=rules.h,t=c.theaters[f]
   const group=present(g,c,f)
   if(t.goal>=0||g.ops.some(o=>o.from===i&&o.front===f)||!group.length||h.ready>g.time||!hops.has(t.base))continue
   // Respond within the nearest corps' district. Never requisition another corps.
   const local=id=>{
    const owner=defender(g,i,id)
    return owner===f||(rules.r>=0&&owner!==2&&c.theaters[owner].region===rules.r&&rules.relief===48)
   }
   const threat=g.ops.find(o=>o.enemy===i&&hops.has(o.target)&&local(o.target))
   if(threat){
    if(t.base!==threat.target&&t.stance===5){
     const r=itinerary(g,i,t.base,[threat.target])
     if(r&&r.hours<=rules.relief&&g.time+r.hours*hour<threat.end)march(t,r.path,g.time)
    }
    continue
   }
   if(t.stance>=3&&t.stance!==5||t.ratio<45||group.some(u=>fill(u)<.55||u.fatigue>=70))continue
   if(!rules.chance||roll(g)>rules.chance*(i===g.player?.6:1))continue
   const targets=[]
   for(const [j,x] of g.cities.entries()){
    if(x.owner===i||x.guard>g.time||relation(g,i,x.owner)?.state!==2||g.ops.some(o=>o.from===i&&o.target===j))continue
    const origins=roads[j].filter(k=>hops.has(k))
    if(!origins.length)continue
    const r=itinerary(g,i,t.base,origins)
    if(!r||i===g.player&&(r.hours>rules.reach||!local(r.path.at(-1))))continue
    const risk=opportunity(g,i,x.owner,j)
    // A distant offensive exposes other approaches to the same garrison.
    const exposed=roads[t.base].some(n=>g.cities[n].owner!==i&&g.cities[n].owner!==x.owner)
    const score=risk-(exposed?.65:0)-r.hours/55+(towns[j][5]?.4:role(j)==='철도'?.15:0)+(roll(g)-.5)*(1-h.skill[2]/100)
    targets.push({j,score})
   }
   const best=targets.sort((a,b)=>b.score-a.score)[0]
   if(!best||best.score<rules.threshold)continue
   const probe=g.ops.some(o=>o.enemy===g.cities[best.j].owner&&o.kind!=='교전'&&o.from===i)||best.score<.8||t.ratio<70||roll(g)<.23
   order(g,i,best.j,f,probe?'교전':'도시',true)
  }
  observe(g,i)

 }
}
export function exchange(g,c,j,k,instant){
 const a=c.staff[j],b=c.staff[k]
 if(a===b||Math.abs(a.rank-b.rank)>2||Math.max(a.ready,b.ready)>g.time)throw Error('인수인계 중이거나 두 단계 초과입니다.')
 if(instant)spend(g,0)
 ;[a.rank,b.rank]=[b.rank,a.rank];c.staff[j]=b;c.staff[k]=a
 a.ready=b.ready=g.time+(instant?0:24*hour)
}
export function spend(g,index,id){
 const c=g.countries[g.player],price=costs[index]
 if(g.credits<price)throw Error('크레딧이 부족합니다.')
 const h=c.staff[id]
 if(index===4){
  if(h.training>=2||h.ready>g.time)throw Error('교육 불가')
  h.training++;h.ready=g.time+72*hour
  if(roll(g)<0.35+h.potential*0.5)grow(g,h)
  report(g,'특별교육 등록 · 3일간 지휘 공백')
 }
 if(index===1&&civic(g,id).anger===0||index===3&&civic(g,id).dev>=100)throw Error('지원이 필요하지 않습니다.')
 if(index===1)civic(g,id).anger=cap(g.cities[id].anger-20)
 if(index===2){
  const theater=c.theaters[id]
  if(theater.boost>g.time)throw Error('이미 긴급 보급 중입니다.')
  theater.boost=g.time+72*hour
  theater.ratio=cap(theater.ratio+35,135)
 }
 if(index===3)civic(g,id).dev=cap(g.cities[id].dev+5)
 if(index===5)c.support=Math.max(c.support,g.time)+7*24*hour
 g.credits-=price
}
function civic(g,id){
 if(g.cities[id]?.owner!==g.player)throw Error('소유 도시가 아닙니다.')
 return g.cities[id]
}
function reward(g,n){
 const solved=Math.max(g.answers,n-g.base)
 const gain=Math.min(100,10+solved)
 g.credits+=gain-g.earned;g.earned=gain
 g.penalty=cap(Math.round((g.penalty-0.3*(Math.min(20,solved)-Math.min(20,g.answers)))*10)/10,20)
 g.answers=solved
}
export function advance(g,now,counts){
 if(now<g.time)throw Error('기기 시각을 확인하세요.')
 if(day(now)-g.day>3650)throw Error('기기 날짜를 확인하세요.')
 while(g.day<day(now)){
  if(counts.has(g.day))reward(g,counts.get(g.day))
  g.miss=g.answers?0:g.miss+1
  if(g.miss>=3)g.penalty=cap(g.penalty+3,20)
  g.time=(++g.day*24-9)*hour
  g.answers=g.earned=g.base=0
  resolve(g);daily(g);resolve(g)
 }
 g.time=now;resolve(g);reward(g,counts.get(g.day)||0)
 return g
}
function resolve(g){
 const due=g.ops.filter(o=>o.end<=g.time).sort((a,b)=>a.end-b.end)

 const now=g.time
 const valid=o=>g.cities[o.target].owner===o.enemy&&g.cities[o.origin].owner===o.from&&routes(g,o.from).has(o.origin)
 for(const o of due){
  g.time=o.end;marches(g)
  if(valid(o)&&g.ops.includes(o))fight(g,o)
  retreat(g)
  g.ops=g.ops.filter(x=>x!==o)
  for(const other of due)if(!valid(other))other.cancelled=true
  g.ops=g.ops.filter(valid)
 }
 g.time=now; marches(g)
 g.ops=g.ops.filter(valid)
 retreat(g)
}
function retreat(g){
 for(const [i,c] of g.countries.entries())for(const t of c.theaters){
  if(g.cities[t.base].owner===i)continue
  const fallback=[...routes(g,i).keys()].sort((a,b)=>distance(t.base,a)-distance(t.base,b))[0]
  if(fallback!==undefined){t.base=fallback;march(t,[fallback],g.time)}
 }
}

const roster=[
 ['아서 휴 에드먼드 조지','리드 콜린스 워드 벨 헤일 카터'],
 ['루이 앙리 폴 장','페랭 뒤발 모렐 로랑 베르네 포레'],
 ['카를 오토 에밀 프리츠','바우어 베르너 슐츠 리히터 호프만 뮐러'],
 ['이반 레프 유리 알렉세이','볼코프 오를로프 모로조프 페트로프 레빈 소콜로프'],
 ['루이스 미겔 하비에르 라울','로하스 비달 루이스 산토스 레온 베가'],
 ['마르코 루카 카를로 엔초','리치 코스타 폰타나 로시 비안키 로마노']
]
export function officerName(country,id){
 const [given,surname]=roster[country]
 return given.split(' ')[Math.floor(id/6)%4]+' '+surname.split(' ')[id%6]+(id>=138?' '+(id-137)+'기':'')
}
export function raise(g,level,index,front,base,free=false,parent=independent){
 const c=g.countries[g.player],{groups,need,cost,name}=estimate(level,index)
 if(c.men<need||c.cash<cost)throw Error('대기 인원 또는 국고 부족')
 if(!Number.isInteger(front)||!c.theaters[front])throw Error('배속을 확인하세요.')
 if(level===0&&parent!==independent&&(!Number.isInteger(parent)||parent<0||parent>=divisions(c)||!c.units.some(u=>u.front===front&&u.division===parent)))throw Error('상위 사단을 확인하세요.')
 const duration=level===0&&parent===independent||level===1&&free?18:24
 if(level!==2)base=c.theaters[front].base
 if(!routes(g,g.player).has(base))throw Error('보급이 연결된 아군 도시를 선택하세요.')
 if(level===2&&c.theaters.length>=fronts.length||c.units.length+groups.flat().length>48||
    divisions(c)+(level?groups.length:0)>24)throw Error('편제 상한 · 예비대 포함 8군단 규모, 24사단, 48여단')
 const append=rank=>c.staff.splice(slot(c,rank+1,0),0,officer(g,rank,g.serial++))
 if(level===2){
  front=c.theaters.length
  append(2)
  c.staff.push(officer(g,3,g.serial++))
  c.theaters.push({...postState(g.time),region:-1,rules:mandate(),base,supply:1,recruit:1,boost:0,ratio:100})
 }
 for(const group of groups){
  const division=level?divisions(c):parent
  if(level)append(1)
  for(const type of group){
   append(0)
   c.units.push({free:level===0&&parent!==independent?!!c.units.find(u=>u.division===parent)?.free:level===1&&free,tradition:0,front,division,type,count:templates[type][1].map((n,i)=>i<4?n:0),
    gear:50,xp:12,morale:80,fatigue:0,arrival:g.time+duration*hour})
  }
 }
 c.cash-=cost;c.men-=need
 report(g,fronts[front]+' · '+name+' 창설 · '+towns[base][0]+' · 24시간 편성')
 return front
}
