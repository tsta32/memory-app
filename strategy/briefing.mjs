import {detached,unassigned} from './organization.mjs'
import {routes} from './atlas.mjs'
import {fill,full,strength} from './forces.mjs'
import {names,towns,fronts,hour,officerName,itinerary} from './engine.mjs'

// A division can have detached brigades. List each only under its current corps.
export function formations(c,front){
 const groups=new Map()
 c.units.forEach((unit,index)=>{
  if(unit.front!==front)return
  if(!groups.has(unit.division))groups.set(unit.division,[])
  groups.get(unit.division).push(index)
 })
 return [...groups.entries()].sort(([a],[b])=>a-b)
}
export function transferHours(g,c,from,to,indices=[]){
 const a=c.theaters[from],b=c.theaters[to]
 const route=itinerary(g,g.player,a.base,[b.base])
 if(!route)return 0
 return Math.ceil(Math.max(12,route.hours)*(indices.length&&indices.every(i=>detached(c.units[i]))?.75:1))
}
export function transfer(g,c,indices,to){
 if(!Number.isInteger(to)||to<0||to>=c.theaters.length||!indices.length)throw Error('배속 군단을 확인하세요.')
 const units=indices.map(i=>c.units[i])
 if(units.some(u=>!u||u.arrival>g.time||u.front===to))throw Error('이동 중이거나 이미 배속된 부대입니다.')
 const from=units[0].front
 if(units.some(u=>u.front!==from))throw Error('원 소속을 다시 확인하세요.')
 if(g.ops.some(o=>o.from===g.player&&o.front===from)&&
   !c.units.some(u=>u.front===from&&u.arrival<=g.time&&!units.includes(u)))
  throw Error('작전 중인 군단의 마지막 부대입니다. 먼저 작전을 중지하세요.')
 const travel=transferHours(g,c,from,to,indices)
 if(!travel)throw Error('아군 연결 경로가 없습니다.')
 for(const unit of units){unit.front=to;unit.arrival=g.time+travel*hour}
}
// One current readiness report per corps. No persistent alerts or duplicate logs.
export function readiness(g,f,network=routes(g,g.player)){
 const c=g.countries[g.player],t=c.theaters[f]
 const assigned=c.units.filter(u=>u.front===f)
 const ready=assigned.filter(u=>u.arrival<=g.time)
 const base={front:f,art:0,level:0}
 const risk=assigned.filter(u=>fill(u)<.7).length
 if(!ready.length&&!risk){
  if(f===2||assigned.length&&assigned.every(u=>u.arrival>g.time)&&!g.ops.some(o=>o.from===g.player&&o.front===f))return
  return {...base,title:fronts[f]+' · 주둔 병력 없음',detail:towns[t.base][0]+' · 예비전력 배속 검토'}
 }
 const {score}=strength(ready,t.ratio,g.time)
 const reasons=[]
 const isolated=!network.has(t.base)
 if(isolated)reasons.push('보급로 단절')
 if(risk)reasons.push(risk+'개 여단 정원 70% 미만')
 if(t.ratio<75)reasons.push('보급 '+t.ratio+'%')
 if(assigned.some(u=>[4,5].some(k=>u.count[k]<full(u)[k]*.5)))reasons.push('중장비 50% 미만')
 if(assigned.some(u=>u.gear<60))reasons.push('정비 불량')
 if(assigned.some(u=>u.morale<55))reasons.push('사기 저하')
 if(assigned.some(u=>u.fatigue>=65))reasons.push('피로 누적')
 if(score>=65&&!reasons.length)return
 const urgent=isolated||risk||score<45||t.ratio<45
 return {...base,level:urgent?0:1,title:fronts[f]+' · '+(risk?'병력 위험':isolated?'군단 고립':t.ratio<75?'보급 부족':'전투력 저하'),
  detail:[towns[t.base][0],'주둔 전투력 '+score+'%',...reasons,isolated?'보급로 확보 필요':risk&&!c.men?'충원 대기 인원 없음':'군단 자동 관리 중'].join(' · ')}
}
export function appointment(g){
 const missing=unassigned(g.countries[g.player])
 if(!missing.length)return null
 return {level:missing.length>2?1:2,title:'인사국 · 권역사령관 지정 요청',detail:missing.map(f=>fronts[f]).join(' · ')+(missing.length>2?' / 초과 '+(missing.length-2)+'개 군단 물자 +25%':' / 추가 물자 부담 없음'),district:true,art:1}
}
export function brief(g){
 const c=g.countries[g.player],reports=[]
 for(const o of g.ops){
  if(o.from!==g.player&&o.enemy!==g.player)continue
  const incoming=o.enemy===g.player, pending=o.begin>g.time
  const eta=Math.ceil(((pending?o.begin:o.end)-g.time)/hour)
  reports.push({level:incoming&&o.kind!=='교전'?0:1,title:towns[o.target][0]+' · '+(incoming?'적군 공세':'아군 '+o.kind+' 작전'),
   detail:names[o.from]+' '+fronts[o.front]+' · '+eta+'시간 후 '+(pending?'개시 예정':'종료 예정'),op:o,art:0})
 }
 const network=routes(g,g.player)
 c.theaters.forEach((t,f)=>{
  if(t.goal>=0)reports.push({level:2,title:fronts[f]+' · 행군 중',detail:towns[t.base][0]+' → '+towns[t.goal][0]+' · 다음 거점까지 '+Math.ceil((t.next-g.time)/hour)+'시간',front:f,art:0})
  const units=c.units.filter(u=>u.front===f)
  const alert=readiness(g,f,network)
  if(alert)reports.push(alert)
  const moving=units.filter(u=>u.arrival>g.time)
  if(moving.length)reports.push({level:2,title:fronts[f]+' · 증원 이동 중',detail:moving.length+'개 여단 · 첫 도착까지 '+Math.ceil((Math.min(...moving.map(u=>u.arrival))-g.time)/hour)+'시간',front:f,art:0})
 })
 g.cities.forEach((city,id)=>{
  if(city.owner===g.player&&city.anger>=65)reports.push({level:city.anger>=85?0:1,title:towns[id][0]+' · 민심 악화',detail:'불만 '+Math.round(city.anger)+' · 민생 지원 검토',policy:true,art:2})
 })
 const candidates=c.staff.filter(h=>h.merit>=2&&h.grade<3).sort((a,b)=>b.merit-a.merit)
 if(candidates.length)reports.push({level:2,title:'인사국 · 진급 검토 '+candidates.length+'명',detail:officerName(g.player,candidates[0].id)+' 외 후보 명단 확인',personnel:true,art:1})
 return reports.sort((a,b)=>a.level-b.level)
}
