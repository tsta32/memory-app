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
 assert.equal(c.units[0].arrival,t+12*hour)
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
 assert.equal(towns.length,126)
 sizes.forEach((n,i)=>assert.equal(routes(g,i).size,n))
 assert.equal(zones(g,1).length,0)
 diplomacy(g,relation(g,1,0),2)
 assert.throws(()=>order(g,1,id('런던'),0))
 assert.equal(defender(g,1,id('스트라스부르')),1)
 order(g,1,id('도버'),0)
 assert.throws(()=>order(g,1,id('도버'),1))
 assert.match(zones(g,1)[0].label,/국지전/)
 g.cities[id('칼레')].owner=0
 advance(g,t+hour,new Map())
 assert.equal(g.ops.length,0)
 diplomacy(g,relation(g,1,2),2)
 order(g,1,id('트리어'),0)
 order(g,1,id('카를스루에'),1)
 assert.equal(zones(g,1).length,1)
 g.time=t+D+hour
 diplomacy(g,relation(g,1,2),3)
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
 order(g,1,id('도버'),3,'교전')
 assert.deepEqual(await unpack(await backup(g)),g)
 advance(g,t+D+13*hour,new Map())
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
