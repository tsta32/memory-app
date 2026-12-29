import {independent,divisions,slot,leader,field,concept,plans,estimate,title} from './organization.mjs'
import {raise} from './engine.mjs'
import {capital,roads,role,zones,routes} from './atlas.mjs'
import {arms,templates,fill,full,sum,missing,allocate,refit,strength} from './forces.mjs'
import {forecast,growthFor,share,defender,headquarters} from './engine.mjs'
import {brief,readiness,transfer,formations} from './briefing.mjs'
let political=true,cityOpen=false,listing=false,rows
import {officerName,names,towns,fronts,grades,changeGrade,traits,types,phases,activity,start,advance,hour,day,adjacent,relation,diplomacy,order,exchange,spend} from './engine.mjs'
import {commit,backup,unpack} from './save.mjs'
import {draw,stations} from './map.mjs'
const root=document.createElement('div').attachShadow({mode:'open'})
document.body.append(root.host)
root.innerHTML='<link rel="stylesheet" href="strategy/game.css"><dialog aria-label="대전략"><main></main></dialog>'
const modal=root.querySelector('dialog'),main=root.querySelector('main')
let g=null,rev=0,busy=false,page=0,city=0,front=0,filter=0,zoom=false,handlers=[]
const counts=()=>activity(localStorage.getItem('srs_settings_v1'))
const message=s=>{const note=root.querySelector('#note');if(note){note.textContent=s;modal.scrollTop=0}else alert(s)}
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const button=(s,f,cls='',attr='')=>'<button '+attr+' class="'+cls+'" data-id="'+(handlers.push(f)-1)+'">'+s+'</button>'
const select=(list,i,f)=>'<select aria-label="선택" data-change="'+(handlers.push(f)-1)+'">'+list.map((x,j)=>'<option '+(i===j?'selected':'')+'>'+x+'</option>').join('')+'</select>'
main.onclick=e=>{const b=e.target.closest('[data-id]');if(b&&!busy)handlers[b.dataset.id]()}
main.onchange=e=>{if(e.target.dataset.change&&!busy)handlers[e.target.dataset.change](e.target.selectedIndex)}
const country=()=>g.countries[g.player]
const officerLabel=h=>officerName(g.player,h.id)+' '+grades[h.grade]
async function save(action,success){
 if(busy)return
 busy=true
 try{
  const state=await commit(rev,counts(),action)
  g=state.game;rev=state.rev
  if(success)success()
  render()
 }catch(e){message(e.message||'기기 저장 공간을 확인하세요.')}
 finally{busy=false}
}
const edit=fn=>save(x=>{fn(x,x.countries[x.player])})
function go(i){listing=false;page=i;render();modal.scrollTop=0}
const flag=i=>'<div class="flag" style="--x:'+([0,50,100][i%3])+'%;--y:'+(i<3?0:63)+'%"></div>'
function choose(i){
 if(confirm(names[i]+'으로 시작할까요? 오늘은 시작 이후 풀이부터 계산합니다.'))
 save((_,now)=>start(i,now,counts(),crypto.getRandomValues(new Uint32Array(1))[0]),()=>{city=capital(i);page=0})
}
const titles=['전황 지도','군단 관리','인사국','국가 정책','기록과 백업','최고사령부']
const icons=[
 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15M15 6v15',
 'M2 5h13v12H2z M15 9h4l3 5v3h-7M5 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0M16 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
 'M9 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M6 20v-2a6 6 0 0 1 12 0v2z M5 6a3 3 0 0 0 0 6M19 6a3 3 0 0 1 0 6M2 19v-2q0-3 3-3M22 19v-2q0-3-3-3',
 'M2 8l10-5 10 5z M5 11v7m5-7v7m4-7v7m5-7v7M2 21h20',
 'M2 5h20v14H2z M2 5l10 8 10-8'
]
const icon=i=>'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+icons[i]+'"/></svg>'
function tabs(){
 return '<nav class="tabs" aria-label="사령부">'+['전황','군단','인사','정책'].map((label,i)=>
  button(icon(i)+label,()=>i===1?openArmy(0,"list"):go(i),page===i?'current':'')).join('')+'</nav>'
}
function render(){
 const expanded=[...main.querySelectorAll(".division[open]")].map(el=>el.dataset.group)
 handlers=[]
 main.dataset.nation=g?g.player:''
 const c=g&&country()
 const date=g?new Date(Date.UTC(1939,8,1)+(g.day-day(g.origin))*86400000).toISOString().slice(0,10).replaceAll('-','.'):''
 const header='<header>'+button('‹ 학습',()=>modal.close())+'<b>'+(g?names[g.player]+' · '+date:'대전략')+'</b>'+button(g?'☰ 메뉴':'복원',()=>g?go(5):root.querySelector('input').click())+'</header><div id="note" role="status"></div>'
 if(!g){
  main.innerHTML=header+'<h1>국가 선택</h1><p>126개 도시 캠페인 · 이전 18개 도시 저장과 별도로 시작합니다.</p><p>1939년 9월 · 가상 유럽 전역</p><div class="choices">'+names.map((n,i)=>button(flag(i)+'<small>'+n+' · '+['해협','서유럽','중부 유럽','동유럽','이베리아','지중해'][i]+'</small>',()=>choose(i))).join('')+'</div><p>현실 하루가 게임 하루입니다. 선택한 국가에 영어와 일본어 학습 보상을 합산합니다. 진행은 이 기기에만 저장됩니다.</p>'+restore()
 }else{
  const stats='<div class="stats">'+['국고','맨파워','크레딧','활력'].map((n,i)=>'<div><small>'+n+'</small>'+[c.cash.toLocaleString(),c.men.toLocaleString(),g.credits+' C',+(100-g.penalty).toFixed(1)+'%'][i]+'</div>').join('')+'</div>'
  const content=page===5?button('‹ 학습으로 돌아가기',()=>modal.close(),'menu')+button('기록과 백업',()=>go(4),'menu'):[mapView,army,people,policy,records][page]()
  const banner=page>0&&page<5?'<div class="panorama" style="--row:'+((page-1)*100/3)+'%" aria-hidden="true"></div>':''
  const heading='<header>'+button('☰',()=>go(page===5?0:5),'options')+
   '<div><b>'+(page===0?'최고사령부':titles[page])+'</b><small>'+names[g.player]+' · '+date+'</small></div>'+
   button(icon(4),()=>go(4),'inbox')+'</header>'
  main.innerHTML='<div class="mast">'+stats+heading+'</div><div id="note" role="status"></div>'+banner+content+tabs()
  root.querySelector('.options').setAttribute('aria-label',page===5?'전황 복귀':'메뉴')
  root.querySelector('.inbox').setAttribute('aria-label','기록과 백업')
  root.querySelector('.current')?.setAttribute('aria-current','page')
  for(const el of main.querySelectorAll(".division"))el.open=expanded.includes(el.dataset.group)
  const treasury=main.querySelector('.stats div')
  treasury.innerHTML=button(treasury.innerHTML,()=>go(3),'treasury')
  if(page===0){
   if(listing)bindDirectory()
   else draw(root.querySelector('canvas'),g,city,focusCity,rows,political)
  }
 }
 const file=root.querySelector('input[type=file]')
 if(file)file.onchange=()=>restoreFile(file.files[0])
}
const hours=t=>Math.max(0,Math.ceil((t-g.time)/hour))+'시간'
function reportCard(r){
 const visit=()=>{
  if(r.op){city=r.op.target;cityOpen=true;go(0)}
  else if(r.personnel){filter=2;go(2)}
  else if(r.policy)go(3)
  else{openArmy(r.front)}
 }
 const open=button('<span class="thumb" style="--row:'+r.art*100/3+'%"></span><span><small>'+['긴급','주의','보고'][r.level]+'</small><b>'+r.title+'</b><small>'+r.detail+'</small></span><span>›</span>',visit,'dispatch priority'+r.level)
 const o=r.op
 if(!o||o.from!==g.player)return open
 return open+button(o.begin>g.time?'공세 중지':'철수',()=>{
  if(confirm(towns[o.target][0]+' 작전을 중단할까요?'))edit(s=>{
   s.ops=s.ops.filter(a=>a.from!==o.from||a.front!==o.front||a.end!==o.end)
  })
 },'recall')
}
function focusCity(i){
 city=i;cityOpen=true;listing=false;zoom=true;go(0)
}
function directory(){
 return '<section class="directory"><div class="line"><h2>도시 목록</h2>'+button('지도 복귀',()=>go(0))+'</div>'+
 '<input type="search" aria-label="도시 검색" placeholder="도시명 · 국가 · 군단명 검색">'+
 '<nav>'+['전체','아군 주둔','적군 주둔','교전'].map((s,i)=>button(s,()=>main.querySelector(".directory").filterRows(i),i?'':'on')).join('')+'</nav>'+
 '<div class="line"><select aria-label="점령 국가"><option>모든 국가</option>'+names.map(n=>'<option>'+n+'</option>').join('')+'</select><small role="status"></small></div>'+
 '<div class="places">'+towns.map((t,i)=>({i,rank:rows[i].length?0:g.cities[i].owner===g.player?1:2})).sort((a,b)=>a.rank-b.rank||g.cities[a.i].owner-g.cities[b.i].owner||towns[a.i][0].localeCompare(towns[b.i][0],'ko')).map(({i})=>{
  const active=g.ops.some(o=>o.target===i||o.origin===i)
  return button('<span><b>'+towns[i][0]+'</b> · '+names[g.cities[i].owner]+'<small>'+role(i)+(active?' · 작전':'')+'</small></span><span>'+rows[i].map(a=>'<small class="'+(a.nation===g.player?'ally':'foe')+'">'+names[a.nation]+' '+fronts[a.f]+(a.here.length?'':' 이동·편성 중')+'</small>').join('')+'</span>›',()=>focusCity(i),'place','data-city="'+i+'"')
 }).join('')+'</div></section>'
}
function bindDirectory(){
 const box=main.querySelector('.directory'),search=box.querySelector('input'),owner=box.querySelector('select')
 const buttons=[...box.querySelectorAll('nav button')]
 const entries=[...box.querySelectorAll('.place')].map(el=>[el,+el.dataset.city,el.textContent.replace(/\s/g,'')])
 let filter=0
 function apply(){
  const q=search.value.replace(/\s/g,'')
  let count=0
  for(const [el,i,name] of entries){
   const match=filter===0|| (filter===3?g.ops.some(o=>(o.target===i||o.origin===i)&&o.begin<=g.time):rows[i].some(a=>a.here.length&&(a.nation===g.player)===(filter===1)))
   el.hidden=!match||!name.includes(q)||!!owner.selectedIndex&&g.cities[i].owner!==owner.selectedIndex-1
   if(!el.hidden)count++
  }
  box.querySelector('[role=status]').textContent=count?count+'개 도시':'해당 도시 없음'
  box.querySelector('.places').scrollTop=0
 }
 box.filterRows=i=>{filter=i;buttons.forEach((b,j)=>b.classList.toggle('on',i===j));apply()}
 search.oninput=owner.onchange=apply
 apply()
}
function garrison(){
 return rows[city].map(({nation,f,here,incoming})=>{
  const mine=nation===g.player
  const label=names[nation]+' '+fronts[f]
  const info=here.length?'주둔 '+here.length+'개 여단'+(mine?' · '+num(here.reduce((n,u)=>n+sum(u.count),0))+'명':''):'주둔 없음'
  const detail='<small>'+info+(incoming?' · 이동·편성 중 '+incoming+'개 여단':'')+'</small>'
  return mine?button(label+' ›'+detail,()=>openArmy(f),'station ally'):'<div class="station foe">'+label+detail+'</div>'
 }).join('')||'<small>확인된 주둔 부대 없음</small>'
}
function mapView(){
 rows=stations(g)
 if(listing)return directory()
 const x=g.cities[city],mine=x.owner===g.player,w=relation(g,g.player,x.owner)
 const reports=brief(g),options=field(country())
 let chosen=options.includes(front)?front:0
 const action=mine?button('투자 정책',()=>go(3)):w.state===2&&adjacent(g,g.player,city)?
 '<nav>'+select(options.map(j=>fronts[j]),options.indexOf(chosen),i=>{chosen=options[i];front=chosen})+['교전','도시','대규모'].map(k=>button(k,()=>{if(confirm(towns[city][0]+' · '+k+' 작전을 시작할까요?'))edit(s=>order(s,s.player,city,chosen,k))})).join('')+'</nav>':
 button(w.state===2?'작전 불가 · 비인접 도시':'외교 · '+phases[w.state],()=>go(3))
 const inspector=cityOpen?'<article><div class="line">'+select(towns.map(t=>t[0]),city,focusCity)+'<b>'+names[x.owner]+' · '+role(city)+'</b>'+button('닫기',()=>{cityOpen=false;render()})+'</div><p>발전 '+Math.round(x.dev)+' · 불만 '+Math.round(x.anger)+'</p>'+garrison()+'<small>연결 도시 · 눌러서 이동</small><div class="assign">'+roads[city].map(j=>button(towns[j][0]+' · '+names[g.cities[j].owner],()=>focusCity(j))).join('')+'</div>'+action+'</article>':''
 const warnings=reports.filter(r=>r.front!=null&&r.level<2)
 return (warnings.length?button('군단 위험 보고 '+warnings.length+'건　'+warnings[0].title+' ›',()=>go(4),'alarm'):'')+
 '<section class="chart">'+button(political?'작전도':'지형도',()=>{political=!political;render()},'layers')+button(zoom?'축소':'확대',()=>{zoom=!zoom;render()},'magnify')+
 '<div class="'+(zoom?'zoom':'')+'"><canvas aria-label="도시별 전황"></canvas></div></section>'+
 '<div class="line mapkey"><small><span class="ally">■ 아군</span>　<span class="foe">■ 적군</span>　숫자 = 군단</small>'+button('도시 목록',()=>{listing=true;render();modal.scrollTop=0})+'</div>'+inspector+
 (cityOpen?'':'<div class="stationList">'+rows.flatMap((list,i)=>list.map(a=>button('<b>'+towns[i][0]+'</b><small>'+names[a.nation]+' '+fronts[a.f]+(!a.here.length?' · 이동 중':'')+'</small>',()=>focusCity(i),a.nation===g.player?'ally':'foe'))).join('')+'</div>')+frontList()+
 reports.slice(0,3).map(reportCard).join('')+
 (!reports.length?logs(2):'')+button('전체 보고 및 기록 ›',()=>go(4),'menu')
}
function logs(n){
 return g.log.slice(0,n).map(l=>{
  const art=/인사|교육/.test(l.msg)?1:/정산/.test(l.msg)?2:3
  return '<div class="dispatch"><span class="thumb" style="--row:'+art*100/3+'%"></span><span><small>'+Math.floor((g.time-l.at)/hour)+'시간 전</small>'+esc(l.msg)+'</span></div>'
 }).join('')
}
const stage=(label,i,fn)=>'<div class="line row"><b>'+label+'</b><nav class="levels" aria-label="'+label+'">'+
 ['낮음','보통','높음'].map((v,j)=>button(v,()=>edit((s,c)=>fn(c,j,s)),j===i?'on':'')).join('')+'</nav></div>'
function send(indices,label){
 return select(fronts.slice(0,country().theaters.length).map((x,i)=>i===front?'배속 변경':x+'으로'),front,k=>{
  if(confirm(label+' 이동에 12시간이 걸립니다. '+fronts[k]+'에 배속할까요?'))edit((s,a)=>transfer(s,a,indices,k))
  else render()
 })
}
const num=n=>n.toLocaleString('ko-KR')
function ledger(group,t){
 const {stats,total:[now,max],score,risk}=strength(group,t.ratio,g.time)
 return '<div class="roster"><div class="line"><b>가용전투력</b><strong>평시 대비 '+score+'%</strong></div><progress value="'+score+'" max="100"></progress>'+
 '<div class="line"><b>'+num(now)+' / '+num(max)+'명</b><small>결원 '+num(max-now)+'명</small></div>'+
 (risk?'<div class="danger">정원 70% 미만 · '+risk+'개 여단 전투력 저하</div>':'')+
 '<div class="counts">'+stats.map(([n,m],i)=>m?'<div><small>'+arms[i]+' · '+(i<4?'명':i===4?'대':'문')+'</small><b class="'+(n<m*.7?'danger':'')+'">'+num(n)+' / '+num(m)+'</b></div>':'').join('')+'</div></div>'
}
function reinforce(indices,k=-1){
 const c=country()
 if(!routes(g,g.player).has(c.theaters[front].base))return ''
 const need=indices.reduce((n,i)=>n+(k<0?missing(c.units[i]):full(c.units[i])[k]-c.units[i].count[k]),0)
 const limit=Math.min(need,c.men)
 if(!limit)return ''
 return button((k<0?'인원 배정':arms[k]+' 보충')+' · 최대 '+num(limit)+'명',()=>{
  const n=Number(prompt('대기 인원 '+num(c.men)+'명 · 배정할 인원 (1~'+limit+')',limit))
  if(!n)return
  if(!Number.isInteger(n)||n<1||n>limit)return message('배정 가능 인원을 확인하세요.')
  edit((s,a)=>{
   let left=n
   for(const u of indices.map(i=>a.units[i]).sort((a,b)=>fill(a)-fill(b))){
    if(u.arrival<=s.time)left-=allocate(a,u,left,k)
   }
   if(left)throw Error('가용 인원이 변경됐습니다.')
  })
 })
}
function manual(actions){
 return actions?'<details><summary>수동 충원</summary><div class="assign">'+actions+'</div></details>':''
}
function brigade(c,i){
 const u=c.units[i],moving=u.arrival>g.time
 const active=g.ops.some(o=>o.from===g.player&&o.front===front)
 return '<div class="brigade" data-brigade="'+i+'"><b>제'+(i+1)+'여단 · '+types[u.type]+'</b><small>여단장 '+officerLabel(c.staff[i])+' · '+templates[u.type][4]+'</small>'+
 ledger([u],c.theaters[front])+'<p>정비 '+Math.round(u.gear)+' · 숙련 '+Math.round(u.xp)+' · 사기 '+Math.round(u.morale)+' · 피로 '+Math.round(u.fatigue)+'</p>'+
 (moving?'이동 중 · '+hours(u.arrival):
 manual([0,1,2,3].map(k=>reinforce([i],k)).join(''))+
 (active?'<p>작전 중 편제 변경 불가</p>':'<details><summary>여단 편제 변경</summary>'+templates.map(([name,a,,,desc],j)=>
 button('<b>'+name+'여단'+(j===u.type?' · 현재':'')+'</b><small>'+desc+' · '+num(sum(a))+'명<br>전차 '+a[4]+'대 · 야포 '+a[5]+'문</small>',()=>{
 if(j===u.type)return
 const kept=a.map((v,k)=>Math.min(v,u.count[k]))
 if(confirm(name+'여단으로 개편할까요? 남는 '+num(sum(u.count)-sum(kept))+'명은 대기 인원으로 돌아갑니다. 결원 '+num(sum(a)-sum(kept))+'명. 초과 장비는 반납하며 새 장비는 보급으로 채웁니다.'))edit((s,b)=>refit(b,b.units[i],j))
 },'template')).join('')+'</details>')+
 '<div class="line">'+select(['독립여단',...Array.from({length:divisions(c)},(_,k)=>'제'+(k+1)+'사단')],u.division===independent?0:u.division+1,k=>edit((s,a)=>{a.units[i].division=k?k-1:independent}))+send([i],'제'+(i+1)+'여단')+'</div>')+'</div>'
}
function frontList(){
 const all=zones(g,g.player)
 return (headquarters(g,g.player)?'<h3>통합 전역사령부 가동</h3>':'')+(all.map(z=>'<article><b>'+z.label+'</b><p>'+z.cities.map(i=>towns[i][0]).join(' · ')+'</p>'+z.ops.map(o=>names[o.from===g.player?o.enemy:o.from]+' 상대 · '+(o.from===g.player?fronts[o.front]+' 공세':fronts[defender(g,g.player,o.target)]+' 방어')).join('<br>')+'</article>').join('')||'<p>형성된 전선 없음 · 군단별 주둔 중</p>')
}
function distribution(c,k){
 return '<small>낮음 / 보통 / 높음 기준 배분율　'+[0,1,2].map(v=>Math.round(100*share(c,front,k,v))+'%').join(' / ')+'</small>'
}
function presets(indices){
 if(indices.length!==2||g.ops.some(o=>o.from===g.player&&o.front===front))return ''
 return '<details><summary>사단 편제 템플릿</summary>'+[['보병',0,2],['기동',1,3],['경보병',4,4],['화력 강화',0,5]].map(([label,a,b])=>
 button('<b>'+label+'사단</b><small>'+types[a]+' + '+types[b]+' · 정원 '+num(sum(templates[a][1])+sum(templates[b][1]))+'명</small>',()=>{
  if(confirm(label+'사단으로 재편할까요? 초과 인원과 장비는 반납하고 결원과 부족 장비는 따로 보충합니다.'))edit((s,c)=>{
   indices.forEach((i,k)=>{const type=[a,b][k];if(c.units[i].type!==type)refit(c,c.units[i],type)})
  })
 },'template')).join('')+'</details>'
}
function division(c,[d,indices]){
 if(d===independent)return '<h3>직할 독립여단</h3>'+indices.map(i=>brigade(c,i)).join('')
 const group=indices.map(i=>c.units[i]),{score,total}=strength(group,c.theaters[front].ratio,g.time)
 const moving=group.some(u=>u.arrival>g.time)
 const detached=c.units.some(u=>u.division===d&&u.front!==front)
 const label='제'+(d+1)+'사단'
 const advice=group.some(u=>u.type===2)&&!group.some(u=>u.type===0)?'포병과 보병을 함께 편성하면 방어에 유리합니다.':
  group.some(u=>u.type===1)&&!group.some(u=>u.type===3)?'기갑과 기계화 여단을 함께 편성해 기동 전력을 보강하세요.':'군단이 매일 충원과 정비를 담당합니다.'
 return '<details class="division" data-group="'+d+'"><summary><span><b>'+label+(detached?' · 분견대':'')+'</b><small>'+total.map(num).join(' / ')+'명'+(moving?' · 이동 중':'')+'</small></span><span><small>가용전투력 '+score+'%</small><progress aria-label="가용전투력" max="100" value="'+score+'"></progress></span></summary>'+
 '<div class="command"><div class="line"><b>'+officerLabel(leader(c,1,d))+'</b>'+(moving?'이동 중':send(indices,label+(detached?' 현 전역 분견대':'')))+'</div><p>'+advice+'</p>'+(moving||detached?'':presets(indices))+'</div>'+
 indices.map(i=>brigade(c,i)).join('')+'</details>'
}
let view='list',level=2,plan=0,base=0
const badges=['M9 16L20 7 31 16 20 13Z M20 12V32 M14 26L20 32 26 26','M10 24L19 9 18 20 30 16 19 33 22 22Z','M20 8V31 M10 18H30 M12 26L20 32 28 26','M10 13L29 29M30 13L11 29M15 10H25','M10 26L20 10 30 26Z M14 26H26','M10 15H30L20 29Z M15 21H25','M10 24L20 14 30 24M10 17L20 7 30 17','M13 12H27V24L20 30 13 24Z']
function insignia(f){
 return '<svg class="patch" viewBox="0 0 40 44" aria-hidden="true"><path d="M3 4L20 1 37 4V23Q37 34 20 42Q3 34 3 23Z" fill="'+['#394e54','#684439','#494d36','#50435a','#634f39','#385249','#44495e','#5c3943'][f]+'" stroke="#c2ad7f"/><path d="M6 7L20 4 34 7V23Q34 32 20 38Q6 32 6 23Z" fill="none" stroke="#fff4ca55"/><path d="'+badges[f]+'" stroke="#eed6a6" stroke-width="2.2" fill="none" stroke-linejoin="round"/></svg>'
}
function openArmy(f,mode='detail'){
 front=f;view=mode;go(1)
}
const rosterInfo=(c,f)=>{
 const units=c.units.filter(u=>u.front===f)
 const count=new Set(units.map(u=>u.division).filter(d=>d!==independent)).size
 const free=units.filter(u=>u.division===independent).length
 return {units,description:count+'개 사단 · '+units.length+'개 여단'+(free?' (독립 '+free+')':'')}
}
function cardFor(f){
 const c=country(),t=c.theaters[f],{units,description}=rosterInfo(c,f)
 const {total,score,risk}=strength(units,t.ratio,g.time)
 const alert=readiness(g,f)
 const moving=units.filter(u=>u.arrival>g.time).length
 return button(insignia(f)+'<span><b>'+title(g.player,f)+'</b><small>'+towns[t.base][0]+' · '+concept(units)+' · '+officerLabel(leader(c,2,f))+'</small><small>'+description+'</small><span class="line">'+total.map(num).join(' / ')+'명<strong>'+score+'%</strong></span><progress max="100" value="'+score+'"></progress>'+(alert?'<small class="danger">'+alert.title+'</small>':'')+(moving?'<small>이동·편성 중 '+moving+'개 여단</small>':'')+'</span><span>›</span>',()=>openArmy(f),'corps')
}
function catalog(){
 const c=country()
 return '<div class="line"><h2>군단 일람</h2>'+button('＋ 부대 창설',()=>createMenu(0,2))+'</div><p>충원·정비 자동 관리 · 위험 시 군단 보고<br>현원 / 정원 · 평시 대비 가용전투력</p>'+
 field(c).map(cardFor).join('')+'<h3>예비 전력</h3>'+cardFor(2)+'<h3>독립여단</h3>'+
 (c.units.map((u,i)=>u.division!==independent?'':button('제'+(i+1)+'여단 · '+types[u.type]+'<small>'+fronts[u.front]+' · '+towns[c.theaters[u.front].base][0]+' · '+num(sum(u.count))+'명</small>',()=>{openArmy(u.front);main.querySelector('[data-brigade="'+i+'"]')?.scrollIntoView({block:'center'})},'menu')).join('')||'<p>독립여단 없음</p>')
}
function deployment(c,f){
 const t=c.theaters[f],op=g.ops.find(o=>o.from===g.player&&o.front===f)
 const [name,,x,y]=towns[t.base],points=roads[t.base]
 const list=formations(c,f)
 const rows=list.map(([d,ids])=>'<div class="position"><b>'+(d===independent?'독립여단':'제'+(d+1)+'사단')+'</b>'+ids.map(i=>{
  const u=c.units[i]
  return '<small>제'+(i+1)+'여단 · '+types[u.type]+' · '+num(sum(u.count))+'명 · '+(u.arrival>g.time?name+' 도착·편성까지 '+hours(u.arrival):name+' 주둔')+'</small>'
 }).join('')+'</div>').join('')
 const history=g.log.filter(l=>l.msg.startsWith(fronts[f]+' 전적 · ')).slice(0,5)
 const vx=Math.min(380,Math.max(0,x-60)),vy=Math.min(440,Math.max(0,y-30))
 return '<article><div class="line">'+insignia(f)+'<div><h2>'+title(g.player,f)+'</h2><small>'+concept(rosterInfo(c,f).units)+' · '+rosterInfo(c,f).description+'</small></div></div>'+
 '<h3>배치도 · '+name+'</h3><svg class="deployment" viewBox="'+[vx,vy,120,60].join(' ')+'"><image href="strategy/terrain.webp" width="500" height="500" opacity=".6"/>'+
 points.map(j=>'<path d="M'+x+' '+y+'L'+towns[j][2]+' '+towns[j][3]+'" stroke="'+(op?.target===j?'#f8b05e':'#dfd0af99')+'" stroke-width=".7"/><circle cx="'+towns[j][2]+'" cy="'+towns[j][3]+'" r="1.6" fill="'+(g.cities[j].owner===g.player?'#c6d0ad':'#dc8875')+'"/>').join('')+
 '<circle cx="'+x+'" cy="'+y+'" r="3" fill="#ffe2a2" stroke="#332513"/><text x="'+x+'" y="'+(y-5)+'" font-size="5" fill="white" stroke="black" stroke-width="1" paint-order="stroke" text-anchor="middle">'+name+'</text></svg>'+
 button(op?name+' → '+towns[op.target][0]+' · '+op.kind+' 작전 ›':'전황 지도에서 보기 ›',()=>{city=op?.target??t.base;zoom=true;cityOpen=true;go(0)},'menu')+rows+
 '<h3>최근 전적</h3>'+(history.map(l=>'<p>'+Math.floor((g.time-l.at)/hour)+'시간 전 · '+esc(l.msg.split(' · ').slice(1).join(' · '))+'</p>').join('')||'<small>최근 기록에 교전 결과가 없습니다.</small>')+'</article>'
}
function createMenu(f,k){
 level=k;plan=0;base=country().theaters[f].base;openArmy(f,'create')
}
function builder(){
 const c=country(),{groups,need,cost,name}=estimate(level,plan)
 const cities=[...routes(g,g.player).keys()]
 const names=['독립여단','사단','군단']
 const menu=plans[level]
 const ok=c.men>=need&&c.cash>=cost&&cities.includes(level===2?base:c.theaters[front].base)
 return button('‹ 군단 일람',()=>openArmy(front,'list'),'menu')+'<h2>부대 창설</h2><nav>'+names.map((n,k)=>button(n,()=>createMenu(front,k),level===k?'on':'')).join('')+'</nav>'+
 '<div class="line">'+(level===2?'주둔지 '+select(cities.map(i=>towns[i][0]),cities.indexOf(base),j=>{base=cities[j];render()}):'배속 '+select(fronts.slice(0,c.theaters.length),front,j=>{front=j;render()}))+'</div>'+
 menu.map(([n,,desc],j)=>button('<b>'+n+['여단','사단','군단'][level]+'</b><small>'+desc+'</small>',()=>{plan=j;render()},'template '+(plan===j?'on':''))).join('')+
 '<article><h2>'+name+'</h2>'+groups.map((group,j)=>'<p>'+(level===2?'제'+(divisions(c)+1+j)+'사단 · ':'')+group.map(k=>types[k]+'여단').join(' + ')+'</p>').join('')+
 '<div>인원 '+num(need)+' / '+num(c.men)+'명</div><div>국고 '+num(cost)+' / '+num(c.cash)+'</div><p>편성 24시간 · 지휘관 자동 임명 · 전차와 야포는 이후 보급</p>'+
 (ok?button(name+' 창설',()=>{
 if(confirm(name+' 창설에 '+num(need)+'명과 국고 '+num(cost)+'을 사용합니다. 진행할까요?')){
 let dest
 save(s=>{dest=raise(s,level,plan,front,base)},()=>{front=dest;view='detail';modal.scrollTop=0})
 }
 },'on'):'<p class="danger">인원·국고 또는 보급로가 부족합니다.</p>')+'</article>'
}
function army(){
 if(view==='list')return catalog()
 if(view==='create')return builder()
 const c=country(),t=c.theaters[front],groups=formations(c,front)
 const alert=readiness(g,front)
 const indices=groups.flatMap(e=>e[1]),ready=indices.filter(i=>c.units[i].arrival<=g.time)
 return '<div class="line">'+button('‹ 군단 일람',()=>openArmy(front,'list'))+button('＋ 예하 부대 창설',()=>createMenu(front,1))+'</div>'+deployment(c,front)+
 (alert?'<p class="danger">'+alert.title+' · '+alert.detail+'</p>':'')+'<article><div class="line"><h2>'+fronts[front]+' · '+towns[t.base][0]+'</h2><b>'+groups.filter(([d])=>d!==independent).length+'개 사단 · 보급 '+t.ratio+'%</b></div><small>'+(headquarters(g,g.player)?'전역사령관 '+officerLabel(leader(c,3,front))+'　':'')+'군단장 '+officerLabel(leader(c,2,front))+'</small>'+
 ledger(indices.map(i=>c.units[i]),t)+'<small>평시 정원·장비·사기·보급 충족 기준. 이동 중인 여단은 제외됩니다. 지휘관과 지형 효과는 별도입니다.</small><p>매일 자동 충원 · 결원율 높은 순 · 대기 '+num(c.men)+'명</p>'+manual(reinforce(ready))+
 '<div class="tree">'+groups.map(entry=>division(c,entry)).join('')+'</div>'+
 (front!==2?button('＋ 예비전력 배속',()=>openArmy(2),'menu'):'<p>사단을 열어 지원할 군단을 선택하세요.</p>')+'</article>'+
 '<article><b>군수 지원</b>'+(t.boost>g.time?' · 긴급 보급 '+hours(t.boost):'')+stage('보급 우선',t.supply,(a,j)=>a.theaters[front].supply=j)+distribution(c,'supply')+stage('충원 우선',t.recruit,(a,j)=>a.theaters[front].recruit=j)+distribution(c,'recruit')+button('긴급 보급 · 150 C',()=>edit(s=>spend(s,2,front)))+'</article>'
}
const position=j=>{
 const c=country(),rank=c.staff[j].rank,n=j-slot(c,rank,0)
 if(rank===0)return '제'+(n+1)+'여단장'
 if(rank===1)return c.units.some(u=>u.division===n)?'제'+(n+1)+'사단장':'보직 대기'
 if(rank===2)return n===2?'전략예비대장':fronts[n]+'장'
 return headquarters(g,g.player)?'전역사령관 · '+fronts[n]+' 담당':'보직 대기'
}
function gradeMenu(h,i){
 const choices=[1,-1].filter(d=>grades[h.grade+d]).map(d=>{
  const label=grades[h.grade+d]+' '+(d>0?'진급':'강등')
  return button(label,()=>{
   if(confirm(officerLabel(h)+' → '+label+' · 보직은 유지됩니다.'))edit(s=>changeGrade(s,i,d))
  })
 })
 return '<details><summary>계급 변경 · '+grades[h.grade]+'</summary><nav>'+choices.join('')+'</nav></details>'
}
function people(){
 const c=country()
 return '<nav>'+['전체','관심','추천'].map((s,i)=>button(s,()=>{filter=i;render()},i===filter?'on':'')).join('')+'</nav><p>관심 장교는 자동 인사에서 제외됩니다. 전공 2회 이상이면 추천 명단에 오릅니다.</p>'+
 (c.staff.map((h,i)=>{
  if(filter===1&&!h.watch||filter===2&&(h.merit<2||h.grade===3))return ''
  const n=h.id%16
  return '<article><div class="person"><div class="face" style="--face:'+n%4*100/3+'% '+Math.floor(n/4)*100/3+'%"></div><div><b>'+officerLabel(h)+'</b><small>'+position(i)+' · '+h.age+'세 · '+traits[h.trait]+'</small>'+h.fights+'전 '+h.wins+'승 · 전공 '+h.merit+'회<small>'+(h.fights>=3?types[h.specialty]+' 특화':'특성 관찰 중')+'</small></div></div><nav>'+button(h.watch?'★ 관심 해제':'☆ 관심 등록',()=>edit((s,a)=>{a.staff[i].watch=!h.watch}))+button('교육 '+h.training+'/2 · 400 C',()=>edit(s=>spend(s,4,i)))+'</nav>'+
 gradeMenu(h,i)+(h.ready>g.time?'인수인계 중 · '+hours(h.ready):'<details><summary>보직 교환 · 계급 유지</summary><p>최대 두 단계 · 일반 교체 24시간, 긴급 즉시</p>'+swap(i,c)+'</details>')+'</article>'
 }).reverse().join('')||'<p>대상자가 없습니다.</p>')
}
function swap(i,c){
 let target=i
 return select(c.staff.map((h,j)=>position(j)+' · '+officerLabel(h)),i,j=>{target=j})+'<nav>'+[false,true].map(v=>button(v?'긴급 80 C':'일반 교체',()=>edit((s,a)=>exchange(s,a,i,target,v)))).join('')+'</nav>'
}
function policy(){
 const c=country()
 return budget()+'<p>매일 자정에 점진적으로 반영됩니다. 높은 세율과 징병률은 도시 불만을 높입니다.</p>'+['세율','징병률','군비 지출','산업 투자'].map((label,i)=>stage(label,c.policy[i],(a,j)=>a.policy[i]=j)+preview(c,i)).join('')+
 '<h2>외교</h2>'+g.wars.filter(w=>[w.a,w.b].includes(g.player)).map(w=>{
  const k=g.wars.indexOf(w)
  return '<div class="line row">'+names[w.a===g.player?w.b:w.a]+' · '+phases[w.state]+(w.until>g.time?hours(w.until)+' 후 변경':button(w.state===2?'휴전':'선전포고',()=>{if(confirm('외교 상태를 변경할까요?'))edit(s=>diplomacy(s,s.wars[k],w.state===2?3:2))}))+'</div>'
 }).join('')+investments()+button('국가 특별지원 · 7일간 불만 완화 600 C',()=>edit(s=>spend(s,5)))
}
function records(){
 return '<article>오늘 '+g.answers+'문제 · 획득 '+g.earned+' / 100 C<p>출석 10 C, 풀이당 1 C · 한국·일본 자정 기준<br>미학습 3일째부터 매일 효율 3%p 감소, 최대 20%p. 10문제당 3%p, 하루 최대 6%p 회복.</p></article><p>게임은 이 기기에만 저장됩니다. 기기 변경이나 삭제 전에 파일 앱의 iCloud Drive 등에 보관하세요. 학습 백업은 별도입니다.</p>'+button('게임 백업 내보내기',download)+restore()+'<h2>전황 보고</h2>'+brief(g).map(reportCard).join('')+'<h2>최근 기록</h2>'+logs(50)
}
function restore(){return '<label class="file">게임 백업 복원<input type="file" hidden accept=".json,application/json"></label>'}
async function download(){
 try{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([await backup(g)],{type:'application/json'}))
  a.download='strategy-'+g.day+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 }catch(e){message(e.message)}
}
async function restoreFile(file){
 if(!file)return
 try{
  if(file.size>2000000)throw Error('파일 크기 초과')
  const data=await unpack(await file.text())
  if(confirm(names[data.player]+' 게임으로 교체합니다. 현재 진행은 사라집니다. 학습 데이터는 유지됩니다.'))
   await save((_,now)=>advance(data,now,counts()),()=>{page=0;listing=false;cityOpen=false;zoom=false;city=capital(data.player)})
 }catch(e){message('복원 실패 · '+e.message)}
}
document.getElementById('openStrategy').onclick=async()=>{
 if(window.memoryStudySession?.isActive())return
 modal.showModal();main.innerHTML='<button id="close">학습으로</button><p id="note">전황 확인 중…</p>'
 root.querySelector('#close').onclick=()=>modal.close()
 await save(null,()=>{page=0;listing=false;cityOpen=false;zoom=false;city=capital(g?.player||0)})
}
document.addEventListener('visibilitychange',()=>{if(modal.open&&!document.hidden)save()})
document.getElementById('openStrategy').hidden=false
function budget(){
 const q=forecast(g,g.player)
 return '<article><h2>내일 국고 예상</h2><div class="line"><b>세입 +'+num(q.income)+'</b><strong>순수지 '+(q.net>=0?'+':'')+num(q.net)+'</strong></div><p>행정 '+num(q.admin)+' · 군비 '+num(q.military)+' · 산업 '+num(q.industry)+' · 도시 개발 '+num(q.cost)+'</p><small>국고 잔액 '+num(Math.min(999999,Math.max(0,country().cash+q.net)))+' · 집중 투자 '+q.owned.filter(x=>x.focus===2).length+'곳</small></article>'
}
function preview(c,i){
 return '<small>'+[0,1,2].map(v=>{
  const p=c.policy.slice();p[i]=v
  const q=forecast(g,g.player,p)
  return ['낮음','보통','높음'][v]+'　'+['세입 '+num(q.income)+' · 불만 '+q.anger.toFixed(2),'징병 '+num(q.men)+'명 · 불만 '+q.anger.toFixed(2),'국고 −'+num(q.military)+' · 생산 '+Math.round(q.production*100)+'%','국고 −'+num(q.industry)+' · 기본 발전 '+q.growth.toFixed(2)][i]
 }).join('<br>')+'</small>'
}
function investments(){
 const q=forecast(g,g.player)
 return '<h2>도시 개발 계획</h2><p>모든 도시를 집중 투자로 설정할 수 있습니다. 비용은 매일 국고에서 차감됩니다. 국고가 바닥나면 발전도가 하락합니다.</p>'+
 g.cities.map((x,i)=>{
 if(x.owner!==g.player)return ''
 const delta=growthFor(q,x)
 return '<article><b>'+towns[i][0]+' · '+role(i)+'</b><small>발전 '+x.dev.toFixed(2)+' / 100 · 불만 '+x.anger.toFixed(1)+'</small><progress max="100" value="'+x.dev+'"></progress><nav class="levels">'+['유지','일반 투자','집중 투자'].map((label,j)=>button(label+'<br>'+j*100+' / 일',()=>edit(s=>{s.cities[i].focus=j}),x.focus===j?'on':'')).join('')+'</nav><p>내일 발전 '+(delta>=0?'+':'')+delta.toFixed(2)+(delta>0?' · 현 속도로 약 '+Math.ceil((100-x.dev)/delta)+'일 후 완료':'')+'</p><nav>'+button('불만 −20<br>100 C',()=>edit(s=>spend(s,1,i)))+button('발전 +5<br>300 C',()=>edit(s=>spend(s,3,i)))+'</nav></article>'
 }).join('')
}
