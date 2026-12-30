import test from 'node:test'
import assert from 'node:assert/strict'
import {start,advance,activity,day,hour,order,exchange,spend,relation} from '../strategy/engine.mjs'
import {backup,unpack,validate} from '../strategy/save.mjs'
const t=Date.UTC(2026,11,29),d=day(t),D=hour*24
test('combined counters, baseline, attendance cap and missed days',()=>{
 const settings=JSON.stringify({['civ1:en:'+d+':one']:10,['civ1:ja:'+d+':two']:9,unrelated:999})
 const counts=activity(settings)
 assert.equal(counts.get(d),19)
 const g=start(0,t,counts,83)
 assert.equal(g.credits,10)
 counts.set(d,24)
 advance(g,t,counts);advance(g,t,counts)
 assert.equal(g.credits,15)
 counts.set(d,290);advance(g,t,counts)
 assert.equal(g.credits,100)
 advance(g,t+4*D,counts)
 assert.equal(g.penalty,3);assert.equal(g.credits,110)
 advance(g,t+15*D,counts);assert.equal(g.penalty,20)
 counts.set(d+15,10);advance(g,t+15*D,counts);assert.equal(g.penalty,17)
 counts.set(d+15,99);advance(g,t+15*D,counts);assert.equal(g.penalty,14)
})
test('local backup integrity and elapsed time',async()=>{
 const g=start(0,t,new Map(),4)
 const raw=await backup(g)
 assert.deepEqual(await unpack(raw),g)
 await assert.rejects(unpack(raw.replace('"credits":10','"credits":500')))
 assert.throws(()=>advance(g,t-1,new Map()))
 assert.throws(()=>validate({...g,player:6}))
})
test('campaign orders, appointments and education',()=>{
 const g=start(0,t,new Map(),4),c=g.countries[0]
 assert.equal(relation(g,0,1).state,1);diplomacy(g,relation(g,0,1),2)
 order(g,0,id('칼레'),0,'도시',true)
 assert.equal(g.ops[0].begin,t+D);assert.equal(g.credits,10)
 assert.throws(()=>exchange(g,c,0,21,false))
 exchange(g,c,0,12,false)
 assert.equal(c.staff[12].ready,t+D)
 g.credits=1000
 spend(g,4,1);assert.throws(()=>spend(g,4,1))
 advance(g,t+3*D,new Map());spend(g,4,1)
 advance(g,t+6*D,new Map());assert.throws(()=>spend(g,4,1))
})
test('six powers, deterministic long absence, no first-day collapse',()=>{
 for(let i=0;i<6;i++){
  const g=start(i,t,new Map(),i+10),copy=structuredClone(g)
  advance(g,t+D,new Map())
  assert.equal(g.cities.filter(x=>x.owner===i).length,sizes[i])
  for(let n=2;n<=365;n++)validate(advance(g,t+n*D,new Map()))
  validate(advance(copy,t+365*D,new Map()))
  assert.deepEqual(copy.cities,g.cities)
  assert.deepEqual(copy.countries,g.countries)
 }
})
test('automatic operations cannot eliminate the last city while away',()=>{
 for(let p=0;p<6;p++)for(let i=0;i<20;i++){
  const g=start(p,t,new Map(),i*1031+42)
  advance(g,t+30*D,new Map())
  assert.equal(new Set(g.cities.map(c=>c.owner)).size,6)
 }
})
import {brief,formations,transfer} from '../strategy/briefing.mjs'
test('division and detachment transfer keeps staff and blocks double orders',()=>{
 const g=start(2,t,new Map(),37),c=g.countries[2],staff=structuredClone(c.staff)
 const [d,group]=formations(c,0)[0]
 assert.equal(d,0);assert.ok(strength(group.map(i=>c.units[i]),100,t).score<100)
 transfer(g,c,group,1)
 assert.equal(brief(g)[0].front,1)
 assert.equal(c.units[0].arrival,t+itinerary(g,2,c.theaters[0].base,[c.theaters[1].base]).hours*hour)
 assert.throws(()=>transfer(g,c,[4,0],2))
 assert.equal(c.units[4].front,1)
 assert.deepEqual(c.staff,staff)
 diplomacy(g,relation(g,2,1),2);order(g,2,id('메츠'),0)
 assert.throws(()=>transfer(g,c,[2,3],2))
 validate(g)
})
test('incoming report precedes low supply and promotions',()=>{
 const g=start(2,t,new Map(),7),c=g.countries[2]
 c.staff[0].merit=2;c.theaters[0].ratio=70
 diplomacy(g,relation(g,1,2),2);order(g,1,id('트리어'),1,'도시',true)
 assert.deepEqual(brief(g).map(x=>x.level),[0,1,2])
 assert.equal(brief(g)[0].op.target,id('트리어'))
})
import {diplomacy,forecast,growthFor,defender} from '../strategy/engine.mjs'
import {strength,allocate,refit,sum,missing} from '../strategy/forces.mjs'
import {towns,roads,sizes,zones,routes} from '../strategy/atlas.mjs'
const id=name=>towns.findIndex(x=>x[0]===name)
test('supply paths, fronts and armistice',()=>{
 const g=start(1,t,new Map(),3)
 for(const w of g.wars)if(w.a!==1&&w.b!==1||![0,2].includes(w.a===1?w.b:w.a))w.until=t+10*D
 assert.equal(towns.length,126)
 sizes.forEach((n,i)=>assert.equal(routes(g,i).size,n))
 assert.equal(zones(g,1).length,0)
 diplomacy(g,relation(g,1,0),2)
 assert.throws(()=>order(g,1,id('런던'),0))
 assert.equal(defender(g,1,id('스트라스부르')),1)
 order(g,1,id('도버'),0)
 assert.throws(()=>order(g,1,id('도버'),1))
 assert.equal(zones(g,1).length,0)
 assert.equal(g.countries[1].theaters[0].base,id('파리'))
 advance(g,g.ops[0].begin,new Map())
 assert.match(zones(g,1)[0].label,/국지전/)
 g.cities[id('칼레')].owner=0
 advance(g,g.time+hour,new Map())
 assert.equal(g.ops.length,0)
 diplomacy(g,relation(g,1,2),2)
 order(g,1,id('트리어'),0)
 order(g,1,id('카를스루에'),1)
 advance(g,Math.max(...g.ops.map(o=>o.begin)),new Map())
 assert.equal(zones(g,1).length,1)
 g.time+=D+hour
 diplomacy(g,relation(g,1,2),3)
 assert.ok(!g.ops.some(o=>[o.from,o.enemy].includes(2)&&[o.from,o.enemy].includes(1)))
 if(relation(g,1,0).state===2)diplomacy(g,relation(g,1,0),3)
 assert.equal(zones(g,1).length,0)
})
test('refit conserves people, equipment does not appear, deficits affect combat',()=>{
 const g=start(1,t,new Map(),1),c=g.countries[1],u=c.units[0]
 const all=()=>sum(u.count)+c.men,before=all()
 refit(c,u,1)
 assert.equal(u.count[4],0)
 assert.equal(all(),before)
 assert.equal(strength([u],100,t).risk,1)
 assert.equal(allocate(c,u,500,1),500)
 assert.equal(all(),before)
 allocate(c,u,99999)
 assert.equal(missing(u),0)
 assert.equal(all(),before)
 validate(g)
 u.count[4]=121;assert.throws(()=>validate(g))
})
test('budget projection and daily city debit match settlement',()=>{
 const g=start(1,t,new Map(),9),c=g.countries[1],x=g.cities[id('파리')]
 const before=forecast(g,1)
 x.focus=2
 const plan=forecast(g,1),money=c.cash,dev=x.dev
 assert.equal(plan.net,before.net-200)
 assert.equal(growthFor(plan,x),.69)
 advance(g,t+D,new Map())
 assert.equal(c.cash,money+plan.net)
 assert.equal(x.dev,dev+.69)
})
import {raise} from '../strategy/engine.mjs'
import {leader,divisions,independent,estimate} from '../strategy/organization.mjs'
test('all levels raise without renumbering command assignments, survive restore and enter field',async()=>{
 const g=start(1,t,new Map(),88),c=g.countries[1]
 const commanders=[0,1,2,3].map(r=>leader(c,r,0).id)
 assert.equal(c.units.filter(u=>u.division===independent).length,2)
 c.cash=60000;c.men=60000
 for(const [level,plan] of [[2,1],[1,0],[0,5]]){
  const {need,cost}=estimate(level,plan),before=[c.men,c.cash]
  assert.equal(raise(g,level,plan,3===c.theaters.length?0:3,id('파리')),3)
  assert.deepEqual([c.men,c.cash],[before[0]-need,before[1]-cost])
  assert.deepEqual([0,1,2,3].map(r=>leader(c,r,0).id),commanders)
  validate(g)
 }
 assert.equal(divisions(c),8)
 assert.equal(c.units.length,19)
 assert.equal(c.units.at(-1).division,independent)
 assert.equal(c.units.at(-1).count[5],0)
 diplomacy(g,relation(g,1,0),2)
 assert.throws(()=>order(g,1,id('도버'),3))
 advance(g,t+D,new Map())
 g.ops=[]
 relation(g,1,0).until=g.time+2*D // Keep AI truce decisions outside the combat record fixture.
 order(g,1,id('도버'),3,'교전')
 assert.deepEqual(await unpack(await backup(g)),g)
 advance(g,g.ops.find(o=>o.from===1&&o.front===3).end,new Map())
 assert.ok(g.log.some(l=>l.msg.startsWith('제3군단 전적')))
 validate(g)
})
test('insufficient manpower or hostile base cannot create a corps',()=>{
 const g=start(1,t,new Map(),7)
 g.countries[1].men=0
 const original=structuredClone(g)
 assert.throws(()=>raise(g,2,0,0,id('파리')))
 assert.deepEqual(g,original)
 g.countries[1].men=30000
 assert.throws(()=>raise(g,2,0,0,id('런던')))
 assert.equal(g.countries[1].men,30000)
})
test('corps reports consolidate active readiness risks and clear on recovery',()=>{
 const g=start(0,t,new Map(),9),c=g.countries[0],u=c.units[0]
 assert.equal(brief(g).length,0)
 const old=structuredClone(u)
 u.fatigue=80;u.morale=40;u.gear=45;u.count[0]=300;u.count[5]=0
 const reports=brief(g)
 assert.equal(reports.length,1)
 assert.match(reports[0].title,/병력 위험/)
 assert.match(reports[0].detail,/중장비.*정비.*사기.*피로/)
 Object.assign(u,old)
 assert.equal(brief(g).length,0)
})
import {changeGrade} from '../strategy/engine.mjs'
test('personal grades survive swaps, old backups upgrade and corrupt grades fail closed',async()=>{
 const old=start(0,t,new Map(),13)
 for(const c of old.countries)for(const h of c.staff)delete h.grade
 const g=await unpack(await backup(old)),c=g.countries[0]
 const h=c.staff[0]
 assert.equal(h.grade,0)
 exchange(g,c,0,12,false)
 assert.equal(c.staff[12].grade,0)
 assert.equal(c.staff[0].grade,1)
 changeGrade(g,12,1)
 assert.equal(h.grade,1)
 assert.equal(h.rank,1)
 changeGrade(g,12,-1)
 assert.equal((await unpack(await backup(g))).countries[0].staff[12].grade,0)
 assert.throws(()=>changeGrade(g,12,-1))
 h.grade=4
 await assert.rejects(unpack(await backup(g)))
 delete h.grade
 await assert.rejects(unpack(await backup(g)))
})
import {postState,relocate,entrench,defenseFactor,itinerary,modifiers,stance} from '../strategy/engine.mjs'
test('march time, defensive tradeoffs, reserve autonomy and recovery',async()=>{
 const g=start(1,t,new Map(),48),c=g.countries[1],a=c.theaters[0]
 a.stance=4
 const goal=id('칼레'),base=a.base
 const route=itinerary(g,1,base,[goal])
 assert.ok(route.hours>0)
 assert.equal(stance(g,1,0),4)
 assert.deepEqual(modifiers[4],[.6,1.4])
 assert.equal(entrench({...g,time:t+14*D},a),.45)
 assert.equal(defenseFactor({...g,time:t+14*D},1,0,base),1.45)
 relocate(g,0,goal)
 assert.equal(a.base,base)
 assert.equal(entrench(g,a),0)
 assert.deepEqual(await unpack(await backup(g)),g)
 advance(g,t+route.hours*hour,new Map())
 assert.equal(a.base,goal)
 assert.equal(a.goal,-1)
 const reserve=c.theaters[2].base
 advance(g,g.time+2*D,new Map())
 assert.equal(c.theaters[2].base,reserve)
 assert.equal(g.penalty,0)
 assert.ok(!g.ops.some(o=>o.from===1&&(o.kind==='대규모'||o.front===0)))
})
test('legacy campaign initializes command fields, partial or invalid state rejected',async()=>{
 const old=start(1,t,new Map(),45)
 for(const c of old.countries){
  delete c.wear
  for(const u of c.units)delete u.tradition
  for(const a of c.theaters)for(const k in postState(0))delete a[k]
 }
 const g=await unpack(await backup(old))
 assert.equal(g.countries[1].theaters[0].stance,5)
 g.countries[1].theaters[0].goal=200
 await assert.rejects(unpack(await backup(g)))
 old.countries[0].wear=0
 await assert.rejects(unpack(await backup(old)))
})
test('observations, war wear and battle honors persist independently from staff',async()=>{
 const g=start(0,t,new Map(),13),c=g.countries[0]
 diplomacy(g,relation(g,0,1),2)
 assert.equal(g.countries[1].theaters[0].seen,id('파리'))
 order(g,0,id('칼레'),0,'교전')
 advance(g,g.ops[0].end,new Map())
 assert.equal(c.theaters[0].battles,1)
 assert.ok(c.wear>0&&c.units[0].tradition>0)
 assert.deepEqual(await unpack(await backup(g)),g)
})
import {assignRegion,accountability,discretion,setDivisionStatus,joinDivision} from '../strategy/engine.mjs'
import {unassigned,regional,excess,demand,profile,divisionPlans} from '../strategy/organization.mjs'
import {appointment,transferHours} from '../strategy/briefing.mjs'
test('regional chain, reserve exclusion, extra independent corps and delegated caution',async()=>{
 const g=start(2,t,new Map(),91),c=g.countries[2]
 assert.deepEqual(unassigned(c),[0,1])
 assert.equal(appointment(g).level,2)
 c.men=60000
 const f=raise(g,2,0,0,id('베를린'))
 assert.equal(appointment(g).level,1)
 assert.equal(excess(c,f),true)
 assert.equal(demand(c,c.units.at(-1)),1.25)
 assert.throws(()=>assignRegion(g,2,0))
 assignRegion(g,0,0);assignRegion(g,1,0)
 assert.equal(excess(c,f),false)
 assert.equal(regional(c,0),regional(c,1))
 assignRegion(g,f,1)
 assert.equal(appointment(g),null)
 const rules=c.theaters[0].rules
 rules.liability=0
 const free=discretion(g,2,1).chance
 rules.liability=2
 assert.ok(discretion(g,2,1).chance<free)
 accountability(g,2,0)
 assert.equal(discretion(g,2,1).chance,0)
 assert.ok(discretion(g,2,f).chance>0)
 assert.equal(rules.until,t+48*hour)
 assert.deepEqual(await unpack(await backup(g)),g)
 assert.ok(new Set(c.staff.map(h=>profile(h).career)).size>8)
})
test('independent divisions and brigades trade speed for higher material demand',()=>{
 const g=start(1,t,new Map(),55),c=g.countries[1]
 const normal=transferHours(g,c,0,1,[0,1])
 setDivisionStatus(g,0,true)
 assert.equal(transferHours(g,c,0,1,[0,1]),Math.ceil(.75*normal))
 assert.equal(demand(c,c.units[0]),1.2)
 joinDivision(g,1,independent)
 assert.equal(c.units[1].free,false)
 assert.equal(demand(c,c.units[1]),1.2)
 c.men=80000
 raise(g,1,divisionPlans.length-1,0,0,true)
 assert.equal(c.units.at(-1).arrival,t+18*hour)
 raise(g,0,0,0,0,false,1)
 assert.equal(c.units.at(-1).division,1)
 assert.equal(c.units.at(-1).arrival,t+24*hour)
 validate(g)
})
test('v169 conversion does not alter grades or accept partial district fields',async()=>{
 const old=start(0,t,new Map(),6)
 for(const c of old.countries){
  for(const a of c.theaters){delete a.region;delete a.rules}
  for(const u of c.units)delete u.free
 }
 const g=await unpack(await backup(old))
 assert.equal(g.countries[0].staff[0].grade,0)
 assert.deepEqual(unassigned(g.countries[0]),[0,1])
 g.countries[0].theaters[0].region=88
 await assert.rejects(unpack(await backup(g)))
 old.countries[0].units[0].free=true
 await assert.rejects(unpack(await backup(old)))
})

import * as rome from '../rome/realm.mjs'
function oldRealm(){
 const s=rome.found(d)
 delete s.copies;delete s.used;delete s.crisis
 s.level.length=5
 for(const u of s.units){delete u.ranks;delete u.levyLimit;delete u.at;delete u.move;u.training=u.gear=0}
 return s
}
test('Roman campaign uses daily totals once, persists return and rejects altered backups',async()=>{
 const s=rome.found(d),counts=new Map([[d,200]])
 rome.settle(s,t,counts);rome.settle(s,t,counts)
 assert.equal(s.stock[4],100)
 assert.throws(()=>rome.act(s,t,['gear',0]))
 rome.act(s,t,['build',0]);rome.act(s,t,['build',2])
 rome.act(s,t,['gear',0])
 assert.equal(s.stock[4],90)
 rome.act(s,t,['march',0,1])
 const raw=await rome.pack(s)
 assert.deepEqual(await rome.unpack(raw,t),s)
 await assert.rejects(rome.unpack(raw.replace('아르데아','오스티아'),t))
 await assert.rejects(rome.unpack(await backup(start(1,t,new Map(),55)),t))
 rome.settle(s,t+D,counts)
 assert.equal(s.held[1],1)
 assert.equal(s.units[0].wins,1)
 assert.equal(s.stock[3],260+30+90-s.units[0].men)
 assert.equal(s.stock[4],90)
 assert.equal(s.mission,null)
})

import {leader as officer,ranks,pupils,dominance,revenue,age} from '../rome/gens.mjs'
import {createHash} from 'node:crypto'
test('Ardea legacy backup retains campaign and initializes personnel once, rejects broken kinship',async()=>{
 const s=oldRealm()
 s.units[0].wins=2;s.stock[4]=88
 delete s.gens;delete s.war;delete s.policy;s.held=s.held.slice(0,6)
 for(const h of s.history)delete h.who
 const checksum=createHash('sha256').update(JSON.stringify(s)).digest('hex')
 const v=await rome.unpack(JSON.stringify({format:'ardea-v1',state:s,checksum}),t)
 assert.equal(officer(v,0).wins,2)
 assert.equal(v.stock[4],88)
 assert.deepEqual(v.history.map(h=>h.msg),s.history.map(h=>h.msg))
 assert.deepEqual(await rome.unpack(await rome.pack(v),t),v)
 for(const corrupt of [g=>g.jobs[1]=0,g=>g.people[0].father=0,g=>g.people[0].teacher=0,g=>g.people[0].spouse=2,g=>g.houses[2].wealth=101]){
  const x=structuredClone(v)
  corrupt(x.gens)
  await assert.rejects(rome.unpack(await rome.pack(x),t))
 }
})
test('Ardea patronage, graduate history, personal education cap and founding a new house',async()=>{
 const s=rome.found(d),p=s.gens.people[5]
 for(const i of [0,1,5])rome.act(s,t,['mentor',i,3])
 assert.equal(pupils(s,3).length,3)
 assert.throws(()=>rome.act(s,t,['mentor',2,3]))
 rome.act(s,t,['mentor',0,-1])
 assert.deepEqual(s.gens.people[0].former,[3])
 s.stock[4]=100
 rome.act(s,t,['educate',5,0]);rome.act(s,t,['educate',5,1])
 assert.throws(()=>rome.act(s,t,['educate',5,3]))
 assert.equal(s.stock[4],65)
 rome.act(s,t,['appoint',5,3])
 assert.ok(revenue(s)>0)
 assert.throws(()=>rome.act(s,t,['noble',5]))
 rome.settle(s,t+14*D,new Map())
 rome.act(s,t+14*D,['noble',5])
 assert.equal(s.gens.houses[p.house].founder,5)
 assert.equal(ranks(s).length,6)
 assert.equal(age(s,p),21)
 assert.deepEqual(await rome.unpack(await rome.pack(s),t+14*D),s)
})
test('Ardea concentration follows active posts and influence changes with service and succession',()=>{
 const s=rome.found(d)
 rome.act(s,t,['build',1]);rome.act(s,t,['raise',1,2])
 const first=ranks(s).find(r=>r.k===0).score
 rome.act(s,t,['appoint',6,1])
 assert.equal(dominance(s).k,0)
 assert.equal(revenue(s),-5)
 assert.ok(ranks(s).find(r=>r.k===0).score>first)
 rome.settle(s,t+7*3*D,new Map())
 assert.equal(dominance(s),undefined)
 assert.notEqual(officer(s,1).id,6)
 rome.settle(s,t+7*60*D,new Map())
 assert.equal(age(s,s.gens.people[0]),80)
 assert.ok(s.gens.houses[0].ranks.length===60)
 rome.validate(s,t+7*60*D)
})

import {roads as imperialRoads,provinces,districts,itinerary as imperialPath,approach,province,gates,yields} from '../rome/world.mjs'
test('imperial atlas has 1080 distinct reachable sites, reciprocal corridors and port-only shipping',()=>{
 assert.equal(rome.towns.length,1080)
 assert.equal(new Set(rome.towns.map(v=>v[0])).size,1080)
 assert.deepEqual(provinces.map((v,r)=>districts.filter(d=>d.r===r).length*10),[120,130,110,70,100,110,100,60,90,100,90])
 const reached=new Set([0])
 for(const j of reached){
  const edges=imperialRoads[j]
  assert.equal(new Set(edges.map(e=>e.to)).size,edges.length)
  for(const {to,type} of edges){
   assert.ok(to!==j&&imperialRoads[to].some(e=>e.to===j&&e.type===type))
   if(type==='항로')assert.ok(rome.towns[j][4]===4&&rome.towns[to][4]===4)
   reached.add(to)
  }
 }
 assert.equal(reached.size,1080)
 const s=rome.found(d)
 assert.throws(()=>rome.act(s,t,['march',0,3]))
 assert.throws(()=>rome.act(s,t,['march',0,1079]))
 const path=imperialPath(s,1079)
 assert.equal(path[0],0)
 for(const j of path.slice(1)){assert.ok(approach(s,j));s.held[j]=1}
 const [a,b]=gates.find(([a,b,k])=>k==='항로')
 const fleet=rome.found(d)
 fleet.held[a]=1
 rome.act(fleet,t,['march',0,b])
 assert.equal(fleet.mission.end,t+(35+fleet.mission.plan.siege)*60000)
 assert.equal(fleet.stock[3],140)
})
test('v2 backup carries ongoing expedition into a sixth victory, governor succession and working policies',async()=>{
 const s=oldRealm()
 s.gens.jobs.length=4;delete s.war;delete s.policy
 s.held=[1,1,1,1,1,0]
 s.units[0].wins=4;officer(s,0).wins=4
 s.mission={i:0,j:5,end:t+900000,win:true}
 const checksum=createHash('sha256').update(JSON.stringify(s)).digest('hex')
 const v=await rome.unpack(JSON.stringify({format:'ardea-v2',state:s,checksum}),t)
 assert.deepEqual(v.mission,s.mission)
 rome.settle(v,t+900000,new Map())
 v.units[0].men=v.units[0].ranks[0].men=100;v.level[0]=2;v.level[1]=v.level[2]=3;v.copies[1]=v.copies[2]=1;v.units[0].ranks[0].gear=v.units[0].ranks[0].training=3
 rome.act(v,t+900000,['march',0,6])
 rome.settle(v,v.mission.end,new Map())
 assert.equal(officer(v,0).wins,6)
 assert.equal(v.units[0].wins,6)
 assert.equal(v.held[6],1)
 assert.throws(()=>rome.act(v,t+3600000,['appoint',0,5]))
 const before=yields(v,0)
 rome.act(v,t+3600000,['appoint',0,4])
 assert.equal(officer(v,4).id,0)
 assert.notEqual(officer(v,0).id,0)
 assert.ok(yields(v,0)[0]>before[0])
 const normal=yields(v,0)
 rome.act(v,t+3600000,['policy',0,3])
 assert.ok(yields(v,0)[3]>normal[3]&&yields(v,0)[0]<normal[0])
 assert.deepEqual(await rome.unpack(await rome.pack(v),t+3600000),v)
 const bad=structuredClone(v)
 bad.gens.jobs[5]=bad.gens.jobs[4]
 assert.throws(()=>rome.validate(bad,t+3600000))
 rome.settle(v,t+7*32*D,new Map())
 assert.notEqual(officer(v,4).id,0)
 assert.ok(v.history.some(x=>x.msg.includes('이탈리아 총독')&&x.msg.includes('복무')))
 rome.validate(v,t+7*32*D)
})

import {farm,budget} from '../rome/war.mjs'
test('Ardea v3 verifies first and keeps legacy result, new supply and relief plans are durable',async()=>{
 const old=oldRealm()
 delete old.war
 old.mission={i:0,j:1,end:t+900000,win:true}
 const checksum=createHash('sha256').update(JSON.stringify(old)).digest('hex')
 const v=await rome.unpack(JSON.stringify({format:'ardea-v3',state:old,checksum}),t)
 rome.settle(v,t+900000,new Map())
 assert.equal(v.held[1],1)
 assert.equal(v.units[0].wins,1)
 for(const fast of [false,true]){
  const s=rome.found(d)
  s.held[1]=1;s.units[0].men=s.units[0].ranks[0].men=s.units[0].ranks[0].goal=100;s.level[0]=2;s.level[2]=3;s.copies[2]=1;s.units[0].ranks[0].gear=fast?3:0
  rome.act(s,t,['march',0,3])
  const m=s.mission
  assert.equal(m.plan.porters,10)
  assert.equal(m.plan.food,50)
  assert.ok(m.reliefAt<m.end&&m.plan.aid.id!==s.war.villages[3].owner)
  assert.ok(m.plan.siege>=45)
  assert.equal('win' in m,false)
  for(const change of [x=>x.mission.reliefAt++,x=>x.mission.plan.food++,x=>x.war.villages[5].levy=1,x=>x.war.villages.pop()]){
   const bad=structuredClone(s);change(bad)
   await assert.rejects(rome.unpack(await rome.pack(bad),t))
  }
  const x=await rome.unpack(await rome.pack(s),t)
  rome.settle(x,t+D,new Map())
  rome.settle(x,t+D,new Map())
  assert.equal(!!x.held[3],fast)
  assert.equal(x.units[0].wins,+fast)
  assert.ok(x.history.some(h=>h.msg.includes('백병')))
 }
})
test('Farm losses survive discharge, high taxes trigger unrest and depleted reserves release levies',()=>{
 const s=rome.found(d),a=farm(s,0)
 rome.act(s,t,['levy',0,3])
 assert.equal(s.stock[0],700)
 assert.ok(farm(s,0).revenue<a.revenue&&rome.income(s)[3]<0)
 rome.act(s,t,['march',0,1])
 assert.throws(()=>rome.act(s,t,['levy',0,0]))
 rome.settle(s,t+2*hour,new Map())
 rome.act(s,t+2*hour,['levy',0,0])
 assert.equal(farm(s,0).farmers,96)
 assert.equal(s.war.villages[0].dead,4)
 rome.act(s,t+2*hour,['tax',2])
 rome.settle(s,t+26*D,new Map())
 assert.ok(s.history.some(h=>h.msg.includes('봉기')))
 const x=rome.found(d)
 x.stock[0]=99
 assert.throws(()=>rome.act(x,t,['levy',0,3]))
 x.stock[0]=100
 rome.act(x,t,['levy',0,3])
 rome.settle(x,t+5*D,new Map())
 assert.equal(budget(x).levy,0)
 assert.ok(x.stock.every(v=>v>=0))
})
test('Sovereign powers and automatic border defense remain consistent in daily and offline settlement',()=>{
 const s=rome.found(d)
 s.held[1]=1
 assert.throws(()=>rome.act(s,t,['join',1]))
 s.held.fill(1,0,5)
 const other=structuredClone(s)
 rome.settle(s,t+7*D,new Map())
 assert.equal(s.war.raid.due,d+10)
 assert.deepEqual(s.war.villages.map(v=>v.owner),other.war.villages.map(v=>v.owner))
 const guarded=structuredClone(s)
 rome.act(guarded,t+7*D,['guard',guarded.war.raid.j])
 rome.settle(guarded,t+10*D,new Map())
 assert.equal(guarded.held.filter(Boolean).length,5)
 for(let i=1;i<=50;i++)rome.settle(other,t+i*D,new Map())
 rome.settle(s,t+50*D,new Map())
 assert.deepEqual(rome.validate(s,t+50*D),other)
 assert.ok(s.held[0]&&s.held.filter(Boolean).length>=3)
})

import {standings,player,cover,route} from '../rome/frontier.mjs'
import {plan as sortie} from '../rome/war.mjs'
import {ready,pool} from '../rome/estate.mjs'
test('Ardea v4 preserves a marching party, production, officers and stock; v5 rejects damaged ledgers',async()=>{
 const s=oldRealm()
 s.level=[1,2,1,3,2]
 s.stock[3]=9000
 s.units[1].men=20;s.units[1].training=2
 for(const v of s.war.villages)if(v.owner)v.owner=1
 const plan=sortie(s,0,1,90,null)
 s.mission={i:0,j:1,start:t,end:t+plan.duration*60000,plan,reliefAt:null}
 const checksum=createHash('sha256').update(JSON.stringify(s)).digest('hex')
 const x=await rome.unpack(JSON.stringify({format:'ardea-v4',state:s,checksum}),t)
 assert.deepEqual(x.mission,s.mission)
 assert.equal(x.level[5],3);assert.equal(x.units[1].ranks[2].training,2)
 assert.equal(x.stock[3],9000);assert.deepEqual(x.gens.jobs,s.gens.jobs)
 for(const change of [v=>v.units[0].men++,v=>v.copies[0]++,v=>v.units[0].at=1080,v=>v.used=1000,v=>v.units[0].ranks.pop()]){
  const bad=structuredClone(x);change(bad)
  await assert.rejects(rome.unpack(await rome.pack(bad),t))
 }
 rome.settle(x,t+D,new Map());assert.equal(x.held[1],1);assert.equal(x.stock[3],9000)
})
test('Ardea barracks share daily training slots, not army size, and cannot duplicate manpower',async()=>{
 const s=rome.found(d)
 assert.throws(()=>rome.act(s,t,['build',4]))
 rome.act(s,t,['build',1]);rome.act(s,t,['extra',1])
 assert.equal(ready(s),2);assert.equal(pool(s),60)
 rome.act(s,t,['raise',0,1]);rome.act(s,t,['raise',0,2])
 assert.equal(ready(s),0);assert.equal(pool(s),20)
 assert.throws(()=>rome.act(s,t,['levy',0,3]))
 assert.throws(()=>rome.act(s,t,['train',0,1]))
 assert.throws(()=>rome.act(s,t,['formation',0,[0,0,0,0]]))
 assert.deepEqual(await rome.unpack(await rome.pack(s),t),s)
 s.stock[3]=0
 rome.settle(s,t+2*D,new Map())
 assert.ok(s.units[0].men<80&&s.crisis===2)
 assert.equal(ready(s),2)
})
test('Ardea camp outside an unoccupied target shortens siege approach without occupation',async()=>{
 const s=rome.found(d)
 const before=sortie(s,0,1,80)
 assert.ok(before.travel>0)
 assert.equal(route(s,0,1079),null)
 rome.act(s,t,['camp',0,1])
 assert.equal(cover(s,0),0)
 assert.throws(()=>rome.act(s,t,['march',0,1]))
 const x=await rome.unpack(await rome.pack(s),t)
 const end=x.units[0].move.end
 rome.settle(x,end,new Map())
 assert.equal(x.held[1],0);assert.equal(x.units[0].at,1);assert.equal(cover(x,1),40)
 rome.act(x,end,['march',0,1])
 assert.equal(x.mission.plan.travel,0);assert.equal(x.mission.plan.siege,before.siege)
 assert.deepEqual(await rome.unpack(await rome.pack(x),end),x)
})
test('Ardea peer rivals contest an exposed border during a long siege; nearby reserve averts loss',async()=>{
 const s=rome.found(d)
 s.held.fill(1,0,5)
 const board=standings(s)
 assert.ok(board.ranked.length>=20&&board.stats[player].rival)
 for(let k=0;k<100&&!sortie(s,0,5,90).strike;k++)s.date++
 const now=t+(s.date-d)*D
 rome.act(s,now,['march',0,5])
 const p=s.mission.plan
 assert.ok(p.siege>=180&&p.strike)
 const x=await rome.unpack(await rome.pack(s),now)
 const j=p.strike.j
 x.units[1].at=j;x.units[1].men=x.units[1].ranks[1].goal=x.units[1].ranks[1].men=180
 const end=s.mission.end
 for(const v of [s,x]){rome.settle(v,end,new Map());rome.validate(v,end)}
 assert.equal(s.held[j],0);assert.equal(x.held[j],1)
})

import {siege as replay} from '../rome/siege.mjs'
test('Ardea v5 clock replays a contested siege through reload and midnight without changing the save',async()=>{
 const now=t+14*hour,s=rome.found(day(now))
 s.held[1]=1
 rome.act(s,now,['march',0,3])
 const m=s.mission,raw=await rome.pack(s),begin=m.end-m.plan.siege*60000
 assert.equal(JSON.parse(raw).format,'ardea-v5')
 assert.equal(replay(s,m,now).stage,'접근')
 assert.equal(replay(s,m,begin).stage,'사격')
 assert.equal(replay(s,m,begin).aid,null)
 const mid=replay(s,m,begin+Math.floor(m.plan.siege*.61*60000))
 assert.equal(mid.stage,'우회')
 assert.ok(mid.rows[2].spirit<100&&mid.rows[2].attack>0)
 assert.equal(await rome.pack(s),raw)
 const x=await rome.unpack(raw,now)
 for(let at=now;at<m.end;at+=300000)rome.settle(x,at,new Map())
 const y=await rome.unpack(await rome.pack(x),m.end)
 for(const state of [s,x,y])rome.settle(state,m.end+hour,new Map())
 assert.deepEqual(s,x);assert.deepEqual(s,y)
 assert.equal(s.history.filter(h=>h.msg.includes('최종 전력')).length,1)
})
test('Ardea v5 intervention depends on the siege clock and support on the approach',()=>{
 const s=rome.found(d)
 s.held[1]=s.held[60]=1
 s.units[0].men=s.units[0].ranks[0].men=s.units[0].ranks[0].goal=120
 rome.act(s,t+55*60000,['march',0,3])
 const m=s.mission,r=replay(s,m,m.end)
 assert.ok(r.aid&&r.arrived&&r.aid.at>m.start)
 const u=s.units[1]
 u.at=r.aid.from;u.men=u.ranks[1].men=u.ranks[1].goal=100
 const screened=replay(s,m,m.end)
 assert.ok(screened.defense<r.defense)
})
test('Ardea annual balance: no early unification, active borders and identical offline outcomes',()=>{
 const s=rome.found(d),other=structuredClone(s),initial=standings(s).ranked.length
 for(let n=1;n<=365;n++){
  rome.settle(other,t+n*D,new Map())
  if(n===90)assert.ok(standings(other).ranked.length>=initial*.9)
 }
 rome.settle(s,t+365*D,new Map())
 assert.deepEqual(rome.validate(s,t+365*D),other)
 assert.ok(s.history.some(h=>h.msg.includes('에서')&&h.msg.includes('점령')))
 assert.ok(standings(s).ranked[0].count<s.held.length/4)
})
