import {provinces,count,towns} from './world.mjs'
// Stable roster indexes, including the dead. Only numeric references enter the UI.
export const posts=['중보병대장','궁병대장','창병대장','아르데아 행정관',...provinces.map(x=>x+' 총독')]
export const skills=['공성','사격','수비','병참','재무','외교']
export const traits=['신중함','야심가','강직함','성급함','온화함']
export const programs=[['장학금',10],['사관학교',25],['노장 초빙',30],['해외 유학',40],['부상 치료',15],['유자녀 후원',10],['평민 인재 발굴',20]]
const clans='율리우스 코르넬리우스 발레리우스 클라우디우스 카시우스 파비우스 아틸리우스 세르기우스 플라비우스 아우렐리우스 리비우스'.split(' ')
const names='마르쿠스 루키우스 가이우스 티투스 퀸투스 폼페이우스 세베루스 율리아 가이아 펠릭스 데키무스 아피우스 루푸스 레굴루스 옥타비우스 카토 브루투스 누마 세르비우스 레오 막시무스'.split(' ')
export const year=s=>Math.floor((s.date-s.gens.epoch)/7)
export const age=(s,p)=>Math.min(80,year(s)-p.born)
export const eligible=(s,p)=>age(s,p)>=18&&age(s,p)<65
export const person=p=>names[p.id%names.length]+(p.id>=names.length?' '+(1+Math.floor(p.id/names.length))+'세':'')
export const family=i=>i<0?'평민':clans[i%clans.length]+(i>=clans.length?' 분가 '+(i+1):'')
export const leader=(s,i)=>s.gens.people[s.gens.jobs[i]]
const check=(ok,msg='인사 기록을 확인하세요.')=>{if(!ok)throw Error(msg)}
const limit=x=>Math.max(0,Math.min(100,x))
function roll(g,n){
 g.seed=(Math.imul(1664525,g.seed)+1013904223)>>>0
 return Math.floor(g.seed/4294967296*n)
}
function create(s,house,years,father=-1,mother=-1){
 const g=s.gens,id=g.people.length
 const p={id,house,born:year(s)-years,father,mother,spouse:-1,teacher:-1,former:[],trait:roll(g,5),skill:id%6,
  talent:roll(g,100),ability:25+roll(g,50),loyal:70,ambition:roll(g,101),wins:0,service:0,wound:0,lessons:0,links:[],common:house<0}
 g.people.push(p)
 return p
}
function event(s,p,msg,other=-1,points=0){
 s.history.push({at:s.date,msg:person(p)+' · '+msg,i:s.gens.jobs.indexOf(p.id)>=3?-1:s.gens.jobs.indexOf(p.id),who:p.id,other})
 if(p.house>=0&&points){
  const h=s.gens.houses[p.house]
  h.glory+=points;h.wealth=limit(h.wealth+points)
  h.recent[0]+=points
 }
}
function house(founder=-1){
 return {founder,wealth:25,glory:0,recent:Array(10).fill(0),ranks:[]}
}
function bond(a,b,value){
 if(!a||!b||a===b)return
 let x=a.links.find(v=>v[0]===b.id)
 if(!x){x=[b.id,0];a.links.push(x)}
 x[1]=Math.max(-100,Math.min(100,x[1]+value))
}
export function seedGens(s){
 const g=s.gens={epoch:s.date,seed:(s.origin*3571+827)>>>0,people:[],houses:Array.from({length:5},()=>house()),jobs:[0,1,2,-1,...provinces.map(()=>-1)],scouts:0}
 const initial=[[0,34],[1,29],[2,26],[3,51],[4,45],[-1,19],[0,62],[3,57],[1,31],[0,12],[-1,23],[2,39]]
 initial.forEach(([h,a],i)=>create(s,h,a,i===0?6:i===9?0:-1,i===0?7:i===9?8:-1))
 const p=g.people
 for(const [x,y] of [[6,7],[0,8]]){p[x].spouse=y;p[y].spouse=x}
 bond(p[0],p[6],80);bond(p[0],p[4],-50);bond(p[1],p[3],65)
 s.units.forEach((u,i)=>{
  p[i].wins=u.wins
  g.houses[i].glory=u.wins*5
  for(const h of s.history)if(h.i===i)h.who=i
 })
 return s
}
export function pupils(s,id){return s.gens.people.filter(p=>p.teacher===id)}
export function occupied(s,id){
 const j=s.gens.jobs.indexOf(id)
 return j>=3||j>=0&&!!s.units[j].men
}
export function teachers(s,p){
 return s.gens.people.filter(q=>q.id!==p.teacher&&age(s,q)>=age(s,p)+5&&age(s,q)>=25&&age(s,q)<80&&pupils(s,q.id).length<3)
}
const influence=(s,k)=>{
 const g=s.gens,h=g.houses[k],all=g.people.filter(p=>p.house===k),live=all.filter(p=>eligible(s,p))
 const seats=live.filter(p=>occupied(s,p.id)).length
 const recent=h.recent.reduce((n,v,i)=>n+v*(10-i)/10,0)
 const network=all.filter(p=>age(s,p)<80).reduce((n,p)=>n+(p.spouse>=0&&age(s,g.people[p.spouse])<80?1:0)+pupils(s,p.id).length,0)
 const values=[Math.min(100,4*recent),Math.min(100,seats*34),h.wealth,Math.min(100,live.length*9+live.reduce((v,p)=>v+p.wins*6+p.lessons*2,0)),Math.min(100,network*20),Math.min(100,h.glory)]
 const score=Math.round(values.reduce((v,x,i)=>v+x*[30,25,15,15,10,5][i],0))
 return {k,score,values,seats,live:live.length,army:live.filter(p=>g.jobs.slice(0,3).includes(p.id)&&occupied(s,p.id)).length}
}
export const ranks=s=>s.gens.houses.map((_,k)=>influence(s,k)).sort((a,b)=>b.score-a.score||a.k-b.k)
export function dominance(s){
 const active=s.units.filter(u=>u.men).length
 return active>=2?ranks(s).find(r=>r.army>active/2):null
}
export function revenue(s){
 const a=leader(s,3),d=dominance(s)
 return (a?5+Math.floor(a.ability/10)+(a.skill===4?8:0):0)-(d?5:0)
}
export function commandBonus(s,i){
 const p=leader(s,i),a=leader(s,3)
 const tie=a&&p.links.find(x=>x[0]===a.id)?.[1]||0
 const team=s.gens.jobs.some(id=>id>=0&&id!==p.id&&occupied(s,id)&&p.house>=0&&s.gens.people[id].house===p.house)?2:0
 return Math.max(0,Math.floor(p.ability/15)+(p.skill===i?2:0)+team+Math.trunc(tie/(p.trait===2?60:30))-(p.wound>s.date?4:0)-(p.loyal<40?2:0))
}
function study(s,p,master,intensity){
 const g=s.gens,team=master&&occupied(s,p.id)&&occupied(s,master.id)
 const compatible=master&&master.trait===p.trait
 const success=roll(g,100)<Math.min(92,20+p.talent*.4+intensity+(team?12:0)+(compatible?8:0))
 if(!success||p.ability===100)return '뚜렷한 변화 없음'
 p.ability=limit(p.ability+1+roll(g,6))
 let msg='실무 역량 향상'
 if(master&&roll(g,100)<25){p.skill=master.skill;msg+=' · '+skills[p.skill]+' 전수'}
 if(master&&roll(g,100)<12){p.trait=master.trait;msg+=' · '+traits[p.trait]+' 성향 계승'}
 return msg
}
export function battle(s,i,won){
 const g=s.gens,p=leader(s,i),a=leader(s,3)
 if(won){
  p.wins++;p.loyal=limit(p.loyal+3)
  event(s,p,'전공 인정 · 통산 '+p.wins+'승',-1,6)
 }else if(roll(g,3)===0){p.wound=s.date+3;event(s,p,'부상 · 3일 요양')}
 if(a){bond(p,a,won?12:-9);bond(a,p,won?8:-5)}
 if(p.teacher>=0)bond(p,g.people[p.teacher],won?12:3)
 for(const j of g.jobs.slice(0,3)){
  const q=g.people[j]
  if(q===p||!occupied(s,j))continue
  bond(q,p,won?8:-4)
  if(won&&q.ambition>85&&q.wins<p.wins)bond(q,p,-20)
 }
}
export function successor(s){
 return s.gens.people.find(p=>eligible(s,p)&&!s.gens.jobs.includes(p.id))
}
export function assignable(s,p){
 if(!eligible(s,p)||s.mission&&leader(s,s.mission.i)===p)return []
 const from=s.gens.jobs.indexOf(p.id)
 return posts.map((_,i)=>i).filter(i=>i!==from&&!(i>=3&&from>=0&&from<3&&s.gens.jobs[i]<0&&(i===3||!successor(s)))&&s.mission?.i!==i&&
  (i<3?s.units[i].men:i===3||count(s,i-4)>=3))
}
export function personnel(s,[op,i,j]){
 const g=s.gens,p=g.people[i]
 check(p)
 if(op==='mentor'){
  check(age(s,p)<65&&(j===-1?p.teacher>=0:teachers(s,p).some(q=>q.id===j)))
  if(p.teacher>=0&&!p.former.includes(p.teacher))p.former.push(p.teacher)
  p.teacher=j
  if(j>=0){
   const q=g.people[j]
   if(p.former.includes(j))p.former=p.former.filter(x=>x!==j)
   else {bond(p,q,35);bond(q,p,15)}
   event(s,p,person(q)+' 문하 입문',j)
  }else event(s,p,'사사 종료')
 }else if(op==='appoint'){
  check(assignable(s,p).includes(j))
  const from=g.jobs.indexOf(i),old=leader(s,j)
  const replacement=from>=0&&from<3&&!old?successor(s):old
  if(old){
   old.loyal=limit(old.loyal-5);bond(old,p,-25)
   event(s,old,posts[j]+' 이임 · '+(from<0?'대기':posts[from]),i)
  }
  if(from>=0)g.jobs[from]=replacement?.id??-1
  g.jobs[j]=i
  if(replacement&&!old)event(s,replacement,person(p)+' 후임 · '+posts[from],i)
  if(p.teacher>=0&&from<0){const q=g.people[p.teacher];q.loyal=limit(q.loyal+3)}
  event(s,p,posts[j]+' 취임',old?.id??-1)
 }else if(op==='noble'){
  check(p.house<0&&eligible(s,p)&&(p.wins>=1||p.service>=2))
  p.house=g.houses.length;g.houses.push(house(i))
  for(const child of g.people)if(child.father===i&&child.house<0)child.house=p.house
  event(s,p,family(p.house)+' 가문 창건',-1,10)
 }else{
  check(op==='educate'&&Number.isInteger(j)&&programs[j])
  const [title,cost]=programs[j]
  check(s.stock[4]>=cost,'학습 크레딧 부족')
  if(j===6){
   check(g.scouts<24,'발굴 한도 24명')
   g.scouts++
   const rookie=create(s,-1,18+roll(g,7))
   event(s,rookie,'평민 출신 인재 발탁')
  }else if(j===4){
   check(p.wound>s.date);p.wound=0;event(s,p,'치료 후 복귀')
  }else{
   check(age(s,p)<65&&p.lessons<2,'개인 교육은 평생 두 번입니다.')
   if(j===5)check(p.father>=0&&age(s,g.people[p.father])===80,'부친을 잃은 인물만 후원할 수 있습니다.')
   const master=j===2?g.people.find(q=>age(s,q)>=55&&age(s,q)<80&&q!==p):g.people[p.teacher]
   if(j===2)check(master,'초빙할 노장이 없습니다.')
   p.lessons++;p.loyal=limit(p.loyal+5)
   event(s,p,title+' · '+study(s,p,master,[5,18,20,30,0,15][j]),master?.id??-1)
  }
  s.stock[4]-=cost
 }
}
export function nextYear(s){
 const g=s.gens
 for(const [i,r] of ranks(s).entries()){
  const h=g.houses[r.k]
  h.ranks.push(i+1)
  h.recent.pop();h.recent.unshift(0)
  h.wealth=limit(h.wealth+(r.seats?4:-2))
 }
 const d=dominance(s)
 if(d){
  event(s,leader(s,g.jobs.findIndex((id,j)=>j<3&&s.units[j].men&&g.people[id].house===d.k)),family(d.k)+' 군권 집중 · 매일 금화 5 누수')
  for(const p of g.people)if(eligible(s,p)&&p.house!==d.k)p.loyal=limit(p.loyal-3)
 }
 for(const p of g.people.slice()){
  const years=year(s)-p.born
  if(years>80)continue
  if(years===80)event(s,p,'향년 80세로 별세')
  if(years===18)event(s,p,'성년 · 임관 가능')
  if(years===65)event(s,p,'은퇴 · 후진 양성')
  if(p.teacher>=0){
   const q=g.people[p.teacher]
   if(years>=65||age(s,q)>=80){
    p.former.push(p.teacher);p.teacher=-1
    event(s,p,person(q)+' 사사 종료',q.id)
   }else{
    bond(p,q,10)
    for(const mate of pupils(s,q.id))bond(p,mate,6)
    const result=study(s,p,q,0)
    if(!result.startsWith('뚜렷'))event(s,p,person(q)+' 지도 · '+result,q.id)
   }
  }
  if(occupied(s,p.id)&&years<=65){
   p.service++
   const admin=g.jobs.indexOf(p.id)>=3
   event(s,p,posts[g.jobs.indexOf(p.id)]+' · 누적 복무 '+p.service+'년',-1,admin?3:1)
   for(const j of g.jobs)if(j>=0&&occupied(s,j))bond(p,g.people[j],5)
  }
  const parent=g.people.some(q=>q.father===p.id||q.mother===p.id)
  const second=years===38&&p.spouse>=0&&g.people.some(q=>q.father===p.id)&&!g.people.some(q=>q.father===p.id&&year(s)-q.born<4)
  if((years===34&&!parent)||second){
   // One recorded heir per line. Existing marriages have priority.
   let spouse=g.people[p.spouse]
   if(!spouse){
    spouse=g.people.find(q=>q!==p&&q.spouse<0&&age(s,q)>=24&&age(s,q)<34&&q.house!==p.house&&
     ![p.father,p.mother].some(x=>x>=0&&(q.father===x||q.mother===x)))
    if(spouse){
     spouse.spouse=p.id;p.spouse=spouse.id;bond(p,spouse,45);bond(spouse,p,45)
     event(s,p,person(spouse)+'와 혼인',spouse.id)
    }
   }
   const child=create(s,p.house,0,p.id,spouse?.id??-1)
   if(roll(g,2))child.trait=p.trait
   event(s,p,(second?'차남 ':'후계자 ')+person(child)+' 출생',child.id)
  }
 }
 for(const [j,id] of g.jobs.entries()){
  if(id<0||age(s,g.people[id])<65||s.mission?.i===j)continue
  const p=g.people[id]
  const avail=g.people.filter(q=>eligible(s,q)&&!g.jobs.includes(q.id))
  const q=avail.find(q=>q.father===id)||avail[0]||create(s,-1,23)
  g.jobs[j]=q.id
  event(s,q,person(p)+' 후임 · '+posts[j],id)
 }
}
export function verifyGens(s){
 const {people,epoch,seed,jobs,houses,scouts}=s.gens
 const n=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max
 check(n(epoch,s.date)&&epoch>=s.origin&&n(seed,4294967295)&&n(scouts,24))
 check(Array.isArray(people)&&people.length>=12&&people.length<=5000&&Array.isArray(houses)&&houses.length>=5&&houses.length<=people.length+5)
 const id=x=>n(x,people.length-1),ref=x=>x===-1||id(x)
 check(Array.isArray(jobs)&&jobs.length===posts.length&&new Set(jobs.filter(x=>x>=0)).size===jobs.filter(x=>x>=0).length&&jobs.every((v,k)=>id(v)&&(k<4||count(s,k-4)>=3)||k>=3&&v===-1))
 people.forEach((p,i)=>{
  check(p.id===i&&Number.isSafeInteger(p.born)&&p.born>=-80&&p.born<=year(s)&&typeof p.common==='boolean')
  check(p.house===-1||n(p.house,houses.length-1))
  check(n(p.skill,5)&&n(p.trait,4)&&[p.ability,p.loyal,p.ambition,p.talent].every(x=>n(x,100)))
  check(n(p.wins,towns.length-1)&&n(p.service,year(s))&&n(p.lessons,2)&&n(p.wound,s.date+3))
  for(const k of [p.father,p.mother])check(ref(k)&&(k===-1||people[k].born<=p.born-18))
  check(p.father===-1||p.father!==p.mother)
  check(ref(p.spouse)&&p.spouse!==i&&(p.spouse===-1||people[p.spouse].spouse===i))
  check(Array.isArray(p.former)&&Array.isArray(p.links)&&new Set(p.former).size===p.former.length&&ref(p.teacher))
  for(const x of [...p.former,p.teacher])check(x===-1||id(x)&&people[x].born<=p.born-5)
  check(!p.former.includes(-1)&&!p.former.includes(p.teacher)&&pupils(s,i).length<=3)
  check(p.links.length<=people.length&&new Set(p.links.map(l=>l[0])).size===p.links.length)
  check(p.links.every(l=>Array.isArray(l)&&l.length===2&&id(l[0])&&l[0]!==i&&Number.isInteger(l[1])&&Math.abs(l[1])<=100))
 })
 houses.forEach((h,k)=>{
  check(ref(h.founder)&&(h.founder<0||people[h.founder].house===k)&&n(h.wealth,100)&&n(h.glory,1e8))
  check(Array.isArray(h.recent)&&h.recent.length===10&&h.recent.every(x=>n(x,1e6)))
  check(Array.isArray(h.ranks)&&h.ranks.length<=year(s)&&h.ranks.every(x=>n(x,houses.length)&&x>0))
 })
 check(s.history.every(h=>(h.who===undefined||id(h.who))&&(h.other===undefined||ref(h.other))))
}
