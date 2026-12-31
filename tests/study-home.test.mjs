import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import totals from '../civilization.js'
test('daily totals keep device and language boundaries at midnight',()=>{
 const midnight=Date.UTC(2026,11,30,15),d=totals.day(midnight)
 assert.equal(totals.day(midnight-1),d-1)
 const data={['civ1:en:'+d+':a']:3,['civ1:en:'+d+':b']:4,['civ1:ja:'+d+':b']:8,['civ1:en:'+(d+1)+':c']:10,['civ1:en:'+d+':d']:-10}
 assert.deepEqual([...totals.collect(data,'en',d)],[[d,7]])
 assert.deepEqual([...totals.collect(data,'ja',d)],[[d,8]])
})
test('study shell and offline cache exclude retired games and share versioned home files',()=>{
 const html=readFileSync('index.html','utf8'),sw=readFileSync('service-worker.js','utf8')
 assert.doesNotMatch(html+sw,/openStrategy|archiveStrategy|regalia-|rome\/|strategy\//)
 for(const name of ['memory-home.css','memory-home.js','memory-reactor.js','civilization.js']){
  const href=html.split('"').find(x=>x.startsWith(name+'?v='))
  assert.ok(href&&sw.includes("'./"+href+"'"))
 }
})

test('five combined answers earn one stamp per day, retained across gaps and midnight',()=>{
 const d=21000,a=new Map([[d,3],[d-3,20],[d-1,4]]),b=new Map([[d,1],[d-3,7]])
 assert.deepEqual(totals.stamps(a,b,d),{days:[d-3],count:4})
 b.set(d,2)
 assert.deepEqual(totals.stamps(a,b,d),{days:[d,d-3],count:5})
 b.set(d,180)
 assert.deepEqual(totals.stamps(b,a,d+1),{days:[d,d-3],count:0})
})
