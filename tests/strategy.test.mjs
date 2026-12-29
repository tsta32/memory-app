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
 assert.equal(relation(g,0,1).state,2)
 order(g,0,3,0,'도시',true)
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
  assert.equal(g.cities.filter(x=>x.owner===i).length,3)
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
import {brief,formations,readiness,transfer} from '../strategy/briefing.mjs'
test('division and detachment transfer keeps staff and blocks double orders',()=>{
 const g=start(2,t,new Map(),37),c=g.countries[2],staff=structuredClone(c.staff)
 const [d,group]=formations(c,0)[0]
 assert.equal(d,0);assert.equal(readiness(group.map(i=>c.units[i])),96)
 transfer(g,c,group,1)
 assert.equal(brief(g)[0].front,1)
 assert.equal(c.units[0].arrival,t+12*hour)
 assert.throws(()=>transfer(g,c,[4,0],2))
 assert.equal(c.units[4].front,1)
 assert.deepEqual(c.staff,staff)
 order(g,2,0,0)
 assert.throws(()=>transfer(g,c,[2,3],2))
 validate(g)
})
test('incoming report precedes low supply and promotions',()=>{
 const g=start(2,t,new Map(),7),c=g.countries[2]
 c.staff[0].merit=2;c.theaters[0].ratio=70
 order(g,0,7,1,'도시',true)
 assert.deepEqual(brief(g).map(x=>x.level),[0,1,2])
 assert.equal(brief(g)[0].op.target,7)
})
