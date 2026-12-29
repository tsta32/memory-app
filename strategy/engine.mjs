import {fronts,slot,leader,independent,divisions,field,estimate} from './organization.mjs'
export {fronts} from './organization.mjs'
// Pure simulation. Time and daily aggregate counts are supplied by the host.
export const names=['영국','프랑스','독일','소련','스페인','이탈리아']
import {towns,capital,roads,distance,routes,sizes,role,zones} from './atlas.mjs'
import {templates,fill,full,allocate,available,nominal,missing} from './forces.mjs'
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
  cash:[44000,39000,42000,30000,22000,31000][i],men:[15000,21000,23000,45000,12000,17000][i],
  policy:[1,1,1,1],effective:[1,1,1,1],support:0,
  theaters:ids(3,j=>({base:capital(i)+(i===1?[0,7,1]:[0,1,2])[j],supply:1,recruit:1,boost:0,ratio:100})),
  units:ids(12,j=>({front:Math.floor(j/4),division:j>=10?independent:Math.floor(j/2),type:j%6,count:templates[j%6][1].map(v=>Math.floor(v*(j<8?.92:.8))),gear:95,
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
 return c.theaters.map((_,j)=>j).filter(f=>present(g,c,f).length).sort((a,b)=>distance(c.theaters[a].base,target)-distance(c.theaters[b].base,target))[0]??0
}
export function diplomacy(g,w,state){
 if(!w||g.time<w.until)throw Error('협정 유지 기간입니다.')
 w.state=state;w.until=g.time+(state===3?120:24)*hour
 if([w.a,w.b].includes(g.player))report(g,names[w.a]+' · '+names[w.b]+' — '+phases[state])
 if(state!==2)g.ops=g.ops.filter(o=>relation(g,o.from,g.cities[o.target].owner)!==w)
}
const present=(g,c,f)=>c.units.filter(u=>u.front===f&&u.arrival<=g.time)
export function forecast(g,i,policy=g.countries[i].policy){
 const c=g.countries[i],owned=g.cities.filter(x=>x.owner===i)
 const effective=c.effective.map((x,k)=>(x+policy[k])/2)
 const [tax,draft,budget,invest]=effective
 const eff=i===g.player?1-g.penalty/100:1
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
 const anger=tax+draft-2.35+Math.max(0,owned.length-sizes[i]-2)*.3-(c.support>(g.day+1)*24*hour-9*hour?2:0)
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
  if(g.cities[t.base].owner!==i&&hops.size)t.base=hops.keys().next().value
  const group=present(g,c,f).sort((a,b)=>fill(a)-fill(b))
  const depth=hops.get(t.base)
  const reach=depth===undefined?0:1/(1+depth*.035)
  t.ratio=Math.round(cap(transport*production*share(c,f,'supply')*reach/Math.max(1,group.length)+(t.boost>g.time?35:0),135))
  let pool=Math.min(c.men,Math.floor(2100*eff*reach*share(c,f,'recruit')))
  for(const u of group){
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
 const origin=roads[target].filter(j=>hops.has(j)).sort((a,b)=>distance(a,c.theaters[front].base)-distance(b,c.theaters[front].base))[0]
 if(origin===undefined||!hops.has(c.theaters[front].base))throw Error('보급로가 끊겼습니다.')
 c.theaters[front].base=origin
 const begin=g.time+(auto?24:0)*hour
 const duration={'교전':[3,10],'도시':[24,49],'대규모':[72,97]}[kind]
 const end=begin+(duration[0]+Math.floor(roll(g)*duration[1]))*hour
 g.ops.push({origin,from,enemy,target,front,kind,begin,end,auto})
 if([from,enemy].includes(g.player))report(g,names[from]+' · '+towns[target][0]+' '+kind+(auto?' 공세 준비 · 24시간 후':' 작전 개시'))
}
function power(g,c,f,attack){
 const group=present(g,c,f),t=c.theaters[f],cmd=leader(c,3,f)
 return group.reduce((n,u)=>{
  const staff=[headquarters(g,g.countries.indexOf(c))?cmd:null,leader(c,2,f),u.division===independent?null:leader(c,1,u.division),c.staff[c.units.indexOf(u)]]
  const bonus=staff.reduce((s,a,k)=>{
   if(!a)return s
   const [off,def,jud,log,lead,crisis,scale]=a.skill
   return s+(a.ready>g.time?0:((attack?off:def)+jud+log+lead+(fill(u)<.65?crisis:55)+(k<2?scale:55)-330)/900+(a.specialty===u.type?0.025:0))
  },1)
  const joint=u.type===5&&u.division!==independent&&group.some(v=>v.division===u.division&&[0,4].includes(v.type))
  return n+templates[u.type][attack?2:3]*nominal(u)*available(u,t.ratio,g.time)*(.6+u.xp/150)*bonus*(joint?1.15:1)
 },0)
}
function fight(g,o){
 const city=g.cities[o.target],a=g.countries[o.from],b=g.countries[o.enemy]
 if(o.cancelled||city.owner!==o.enemy||!adjacent(g,o.from,o.target)||relation(g,o.from,o.enemy)?.state!==2)return
 const f=o.front,d=defender(g,o.enemy,o.target)
 const x=power(g,a,f,true)/(1+.04*(routes(g,o.from).get(o.origin)??100))*(o.kind==='대규모'?1.15:1),y=power(g,b,d,false)*(1+city.dev/550)*(role(o.target)==='요새'?1.25:1)
 const won=x>0&&roll(g)<x*x/Math.max(1,x*x+y*y)
 for(const [c,k,success,p,q] of [[a,f,won,x,y],[b,d,!won,y,x]]){
  const troops=present(g,c,k),involved=new Set([slot(c,2,k)])
  if(headquarters(g,g.countries.indexOf(c)))involved.add(slot(c,3,k))
  for(const u of troops){
   involved.add(c.units.indexOf(u));if(u.division!==independent)involved.add(slot(c,1,u.division))
   const loss=Math.ceil((success?5:12)*(o.kind==='교전'?0.4:o.kind==='대규모'?1.4:1)*(0.6+roll(g)))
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
 if(taken)a.theaters[f].base=o.target
 if(taken)Object.assign(city,{owner:o.from,anger:45,dev:city.dev*0.92,focus:0,guard:g.time+72*hour})
 if([o.from,o.enemy].includes(g.player))report(g,fronts[g.player===o.from?f:d]+' 전적 · '+towns[o.target][0]+' · '+(g.player===o.from?'공격':'방어')+' · '+((g.player===o.from)===won?'승리':'패배')+(taken?' · '+names[o.from]+' 점령':''))
}
function grow(g,h){const k=Math.floor(roll(g)*7);h.skill[k]=cap(h.skill[k]+1+Math.floor(roll(g)*6))}
function daily(g){
 for(const w of g.wars){
  if(w.until>g.time)continue
  if(w.state===3)diplomacy(g,w,0)
  else if(roll(g)<[0.09,0.13,0.06][w.state])diplomacy(g,w,w.state+1)
 }
 for(const [i,c] of g.countries.entries()){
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
  for(const f of field(c)){
   const h=leader(c,headquarters(g,i)?3:2,f),t=c.theaters[f]
   if(g.ops.some(o=>o.from===i&&o.front===f)||!present(g,c,f).length||h.ready>g.time)continue
   const hops=routes(g,i)
   if(!hops.has(t.base))continue
   const targets=g.cities.flatMap((x,j)=>x.owner!==i&&roads[j].some(k=>hops.has(k))&&!g.ops.some(o=>o.from===i&&o.target===j)&&relation(g,i,x.owner)?.state===2&&x.guard<=g.time?[j]:[])
   if(!targets.length||roll(g)>[0.66,0.28,0.33,0.42][h.trait])continue
   if(t.ratio<60&&roll(g)<h.skill[2]/100)continue
   order(g,i,targets[Math.floor(roll(g)*targets.length)],f,roll(g)<0.35?'교전':'도시',true)
  }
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
  g.time=o.end
  if(valid(o)&&g.ops.includes(o))fight(g,o)
  retreat(g)
  g.ops=g.ops.filter(x=>x!==o)
  for(const other of due)if(!valid(other))other.cancelled=true
  g.ops=g.ops.filter(valid)
 }
 g.time=now
 g.ops=g.ops.filter(valid)
 retreat(g)
}
function retreat(g){
 for(const [i,c] of g.countries.entries())for(const t of c.theaters){
  if(g.cities[t.base].owner===i)continue
  const fallback=[...routes(g,i).keys()].sort((a,b)=>distance(t.base,a)-distance(t.base,b))[0]
  if(fallback!==undefined)t.base=fallback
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
export function raise(g,level,index,front,base){
 const c=g.countries[g.player],{groups,need,cost,name}=estimate(level,index)
 if(c.men<need||c.cash<cost)throw Error('대기 인원 또는 국고 부족')
 if(!Number.isInteger(front)||!c.theaters[front])throw Error('배속을 확인하세요.')
 if(level!==2)base=c.theaters[front].base
 if(!routes(g,g.player).has(base))throw Error('보급이 연결된 아군 도시를 선택하세요.')
 if(level===2&&c.theaters.length>=fronts.length||c.units.length+groups.flat().length>48||
    divisions(c)+(level?groups.length:0)>24)throw Error('편제 상한 · 예비대 포함 8군단 규모, 24사단, 48여단')
 const append=rank=>c.staff.splice(slot(c,rank+1,0),0,officer(g,rank,g.serial++))
 if(level===2){
  front=c.theaters.length
  append(2)
  c.staff.push(officer(g,3,g.serial++))
  c.theaters.push({base,supply:1,recruit:1,boost:0,ratio:100})
 }
 for(const group of groups){
  const division=level?divisions(c):independent
  if(level)append(1)
  for(const type of group){
   append(0)
   c.units.push({front,division,type,count:templates[type][1].map((n,i)=>i<4?n:0),
    gear:50,xp:12,morale:80,fatigue:0,arrival:g.time+24*hour})
  }
 }
 c.cash-=cost;c.men-=need
 report(g,fronts[front]+' · '+name+' 창설 · '+towns[base][0]+' · 24시간 편성')
 return front
}
