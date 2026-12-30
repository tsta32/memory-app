import {mandate,fronts,divisions,independent} from './organization.mjs'
import {roads} from './atlas.mjs'
import {templates,full} from './forces.mjs'
import {advance,day,start,postState} from './engine.mjs'
const invalid=()=>{throw Error('게임 백업 형식 또는 데이터가 올바르지 않습니다.')}
const integer=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max
function shape(sample,value){
 if(Array.isArray(sample)){
  if(!Array.isArray(value)||value.length!==sample.length)invalid()
  sample.forEach((s,i)=>shape(s,value[i]))
 }else if(typeof sample==='object'){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==Object.keys(sample).length)invalid()
  for(const k of Object.keys(sample))shape(sample[k],value[k])
 }else if(typeof value!==typeof sample||typeof value==='number'&&(!Number.isFinite(value)||value<0&&!(sample===-1&&value===-1)||value>Number.MAX_SAFE_INTEGER))invalid()
}
// Old v2 saves lack personal grades. Convert before any offline staff exchanges.
// For imported backups this runs only after checking the original checksum.
function withGrades(g){
 if(!Array.isArray(g?.countries)||g.countries.length!==6)return g
 if(!g.countries.every(c=>Array.isArray(c?.staff)&&c.staff.length<=88&&c.staff.every(h=>h&&typeof h==='object'&&!Object.hasOwn(h,'grade'))))return g
 for(const c of g.countries)for(const h of c.staff)h.grade=h.rank
 return g
}
function upgrade(g){
 withGrades(g)
 if(g?.version===2&&Array.isArray(g.countries)&&g.countries.length===6&&g.countries.every(c=>c&&!Object.hasOwn(c,'wear')&&Array.isArray(c.theaters)&&c.theaters.length<=8&&Array.isArray(c.units)&&c.units.length<=48)){
  for(const c of g.countries){
   c.wear=0
   for(const t of c.theaters){
    if(!t||Object.keys(postState(0)).some(k=>Object.hasOwn(t,k)))invalid()
    Object.assign(t,postState(g.time))
   }
   for(const u of c.units){
    if(!u||Object.hasOwn(u,'tradition'))invalid()
    u.tradition=0
   }
  }
 }
 // #81 and earlier campaigns have no district assignments.
 if(Array.isArray(g?.countries)&&g.countries.length===6&&g.countries.every(c=>
  Array.isArray(c?.theaters)&&c.theaters.length<=8&&c.theaters.every(t=>t&&!Object.hasOwn(t,'region')&&!Object.hasOwn(t,'rules'))&&
  Array.isArray(c.units)&&c.units.length<=48&&c.units.every(u=>u&&!Object.hasOwn(u,'free')))){
  g.countries.forEach((c,i)=>{
   c.theaters.forEach((t,j)=>Object.assign(t,{region:i===g.player||j===2?-1:0,rules:mandate()}))
   c.units.forEach(u=>{u.free=false})
  })
 }
 return g
}
export function validate(g){
 if(g?.version!==2||!integer(g.player,5)||!integer(g.time,8640000000000000)||g.origin>g.time||g.day!==day(g.time)||!Array.isArray(g.ops)||g.ops.length>17||!Array.isArray(g.log)||g.log.length>50)invalid()
 const sample=start(g.player,g.origin,new Map(),1)
 sample.ops=g.ops.map(()=>({origin:0,from:0,target:0,front:0,enemy:0,kind:'',begin:0,end:0,auto:true}))
 sample.log=g.log.map(()=>({at:0,msg:''}))
 if(!Array.isArray(g.countries)||g.countries.length!==sample.countries.length)invalid()
 for(const [i,c] of g.countries.entries()){
  if(!Array.isArray(c?.units)||!Array.isArray(c.staff)||!Array.isArray(c.theaters))invalid()
  const b=c.units.length,d=divisions(c),f=c.theaters.length
  if(b<12||b>48||d<5||d>24||f<3||f>fronts.length||new Set(c.staff.map(h=>h?.id)).size!==c.staff.length)invalid()
  const model=sample.countries[i]
  model.units=Array(b).fill(model.units[0])
  model.theaters=Array(f).fill({...model.theaters[0],region:-1})
  model.staff=Array.from({length:c.staff.length},(_,j)=>({...model.staff[0],rank:j<b?0:j<b+d?1:j<b+d+f?2:3}))
 }
 shape(sample,g)
 if(g.penalty>20||g.earned!==Math.min(100,10+g.answers)||g.log.some(l=>l.msg.length>300))invalid()
 g.wars.forEach((w,i)=>{if(w.a!==sample.wars[i].a||w.b!==sample.wars[i].b||!integer(w.state,3))invalid()})
 for(const o of g.ops)if(!integer(o.from,5)||!integer(o.enemy,5)||!integer(o.target,roads.length-1)||!integer(o.origin,roads.length-1)||!roads[o.target].includes(o.origin)||!integer(o.front,g.countries[o.from].theaters.length-1)||o.front===2||!['도시','교전','대규모'].includes(o.kind)||o.end<o.begin)invalid()
 for(const x of g.cities)if(!integer(x.owner,5)||!integer(x.focus,2)||x.anger>100||x.dev>100)invalid()
 for(const c of g.countries){
  const statuses=new Map()
  for(const u of c.units){
   if(u.division===independent&&u.free||statuses.has(u.division)&&statuses.get(u.division)!==u.free)invalid()
   statuses.set(u.division,u.free)
  }
  for(const [f,t] of c.theaters.entries()){
   if(t.region!==-1&&(f===2||!integer(t.region,c.theaters.length-1)))invalid()
   const r=t.rules
   if(![r.attack,r.relief,r.liability].every(n=>integer(n,2))||!integer(r.losses,10000000)||!integer(r.until,g.time+48*3600000))invalid()
  }
  if(c.wear>100||c.units.some(u=>!integer(u.tradition,30)))invalid()
  for(const t of c.theaters){
   if(!integer(t.stance,5)||![t.goal,t.seen].every(v=>v===-1||integer(v,roads.length-1))||
    !integer(t.next,8640000000000000)||t.dug>g.time||t.stamp>g.time||
    (t.goal===-1?t.next!==0:t.next<=g.time||t.goal===t.base)||
    !integer(t.confidence,100)||!integer(t.estimate,1000000)||
    !integer(t.battles,10000000)||!integer(t.victories,t.battles)||!integer(t.holds,t.victories))invalid()
  }
  if(!c.policy.every(v=>integer(v,2)))invalid()
  for(const t of c.theaters)if(!integer(t.base,roads.length-1)||!integer(t.recruit,2)||!integer(t.supply,2))invalid()
  for(const u of c.units)if(!integer(u.front,c.theaters.length-1)||(u.division!==independent&&!integer(u.division,divisions(c)-1))||!integer(u.type,templates.length-1)||u.count.some((n,k)=>!integer(n,full(u)[k]))||u.gear>100||u.morale>100||u.fatigue>100)invalid()
  c.staff.forEach((h,i)=>{if(!integer(h.grade,3)||h.rank!==sample.countries[g.countries.indexOf(c)].staff[i].rank||!integer(h.trait,3)||!integer(h.specialty,templates.length-1)||!integer(h.training,2)||!integer(h.id,g.serial))invalid()})
 }
 return g
}
async function digest(g){
 const bytes=new TextEncoder().encode(JSON.stringify(g))
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')
}
export async function backup(g){return JSON.stringify({format:'memory-strategy-2',game:g,checksum:await digest(g)})}
export async function unpack(raw){
 const x=JSON.parse(raw)
 if(x?.format==='memory-strategy-1')throw Error('18개 도시 버전은 호환되지 않습니다.')
 if(x?.format!=='memory-strategy-2'||await digest(x.game)!==x.checksum)invalid()
 return validate(upgrade(x.game))
}
// Single record transaction serializes all tabs. Abort without replacing the last good save.
export function commit(rev,counts,action){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('memory-strategy-local',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('campaign')
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction('campaign','readwrite'),store=tx.objectStore('campaign')
   const read=store.get('active-v2')
   let next,problem
   tx.oncomplete=()=>{db.close();resolve(next)}
   tx.onabort=()=>{db.close();reject(problem||tx.error||Error('저장 실패'))}
   read.onsuccess=()=>{
    try{
     const prev=read.result,now=Date.now()
     if(action&&rev!==(prev?.rev||0))throw Error('다른 창에서 변경됨 · 다시 열어주세요.')
     const game=prev?advance(upgrade(prev.game),now,counts):null
     const result=action?.(game,now)||game
     if(!result){next={rev:0,game:null};return}
     next={rev:(prev?.rev||0)+1,game:validate(result)}
     store.put(next,'active-v2')
    }catch(e){problem=e;tx.abort()}
   }
  }
 })
}
