import {brief,transfer,formations,readiness} from './briefing.mjs'
let cityOpen=false
import {officerName,names,towns,fronts,ranks,traits,types,phases,activity,start,advance,hour,day,adjacent,relation,diplomacy,order,exchange,spend} from './engine.mjs'
import {commit,backup,unpack} from './save.mjs'
import {draw} from './map.mjs'
const root=document.createElement('div').attachShadow({mode:'open'})
document.body.append(root.host)
root.innerHTML='<link rel="stylesheet" href="strategy/game.css"><dialog aria-label="대전략"><main></main></dialog>'
const modal=root.querySelector('dialog'),main=root.querySelector('main')
let g=null,rev=0,busy=false,page=0,city=0,front=0,filter=0,zoom=false,handlers=[]
const counts=()=>activity(localStorage.getItem('srs_settings_v1'))
const message=s=>{const note=root.querySelector('#note');if(note){note.textContent=s;modal.scrollTop=0}else alert(s)}
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const button=(s,f,cls='')=>'<button class="'+cls+'" data-id="'+(handlers.push(f)-1)+'">'+s+'</button>'
const select=(list,i,f)=>'<select aria-label="선택" data-change="'+(handlers.push(f)-1)+'">'+list.map((x,j)=>'<option '+(i===j?'selected':'')+'>'+x+'</option>').join('')+'</select>'
main.onclick=e=>{const b=e.target.closest('[data-id]');if(b&&!busy)handlers[b.dataset.id]()}
main.onchange=e=>{if(e.target.dataset.change&&!busy)handlers[e.target.dataset.change](e.target.selectedIndex)}
const country=()=>g.countries[g.player]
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
function go(i){page=i;render();modal.scrollTop=0}
const flag=i=>'<div class="flag" style="--x:'+([0,50,100][i%3])+'%;--y:'+(i<3?0:63)+'%"></div>'
function choose(i){
 if(confirm(names[i]+'으로 시작할까요? 오늘은 시작 이후 풀이부터 계산합니다.'))
 save((_,now)=>start(i,now,counts(),crypto.getRandomValues(new Uint32Array(1))[0]),()=>{city=i*3;page=0})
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
  button(icon(i)+label,()=>go(i),page===i?'current':'')).join('')+'</nav>'
}
function render(){
 const expanded=[...main.querySelectorAll(".division[open]")].map(el=>el.dataset.group)
 handlers=[]
 main.dataset.nation=g?g.player:''
 const c=g&&country()
 const date=g?new Date(Date.UTC(1939,8,1)+(g.day-day(g.origin))*86400000).toISOString().slice(0,10).replaceAll('-','.'):''
 const header='<header>'+button('‹ 학습',()=>modal.close())+'<b>'+(g?names[g.player]+' · '+date:'대전략')+'</b>'+button(g?'☰ 메뉴':'복원',()=>g?go(5):root.querySelector('input').click())+'</header><div id="note" role="status"></div>'
 if(!g){
  main.innerHTML=header+'<h1>국가 선택</h1><p>1939년 9월 · 가상 유럽 전역</p><div class="choices">'+names.map((n,i)=>button(flag(i)+'<small>'+n+' · '+['해협','서유럽','중부 유럽','동유럽','이베리아','지중해'][i]+'</small>',()=>choose(i))).join('')+'</div><p>현실 하루가 게임 하루입니다. 선택한 국가에 영어와 일본어 학습 보상을 합산합니다. 진행은 이 기기에만 저장됩니다.</p>'+restore()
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
  if(page===0)draw(root.querySelector('canvas'),g,city,i=>{city=i;cityOpen=true;render()})
 }
 const file=root.querySelector('input')
 if(file)file.onchange=()=>restoreFile(file.files[0])
}
const hours=t=>Math.max(0,Math.ceil((t-g.time)/hour))+'시간'
function reportCard(r){
 const visit=()=>{
  if(r.op){city=r.op.target;cityOpen=true;go(0)}
  else if(r.personnel){filter=2;go(2)}
  else if(r.policy)go(3)
  else{front=r.front;go(1)}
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
function mapView(){
 const x=g.cities[city],mine=x.owner===g.player,w=relation(g,g.player,x.owner)
 const reports=brief(g)
 const action=mine?button('투자 정책',()=>go(3)):w.state===2&&adjacent(g,g.player,city)?
 '<nav>'+select(['서부전역','동부전역'],front%2,i=>{front=i})+['교전','도시','대규모'].map(k=>button(k,()=>{if(confirm(towns[city][0]+' · '+k+' 작전을 시작할까요?'))edit(s=>order(s,s.player,city,front%2,k))})).join('')+'</nav>':
 button(w.state===2?'작전 불가 · 비인접 도시':'외교 · '+phases[w.state],()=>go(3))
 const inspector=cityOpen?'<article><div class="line">'+select(towns.map(t=>t[0]),city,i=>{city=i;render()})+'<b>'+names[x.owner]+' · '+['행정','산업','교통'][city%3]+'</b>'+button('닫기',()=>{cityOpen=false;render()})+'</div><p>발전 '+Math.round(x.dev)+' · 불만 '+Math.round(x.anger)+'</p>'+action+'</article>':''
 return '<section class="chart">'+button(zoom?'축소':'확대',()=>{zoom=!zoom;render()},'magnify')+
 '<div class="'+(zoom?'zoom':'')+'"><canvas aria-label="도시별 전황"></canvas></div></section>'+
 '<div class="line mapkey"><small>◆ 아군　○ 타국　┄ 공세 예정</small>'+button('도시 목록',()=>{cityOpen=true;render()})+'</div>'+inspector+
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
 return select(fronts.map((x,i)=>i===front?'배속 변경':x+' 전역으로'),front,k=>{
  if(confirm(label+' 이동에 12시간이 걸립니다. '+fronts[k]+' 전역에 배속할까요?'))edit((s,a)=>transfer(s,a,indices,k))
  else render()
 })
}
function brigade(c,i){
 const u=c.units[i]
 return '<div class="brigade"><div class="line"><b>제'+(i+1)+'여단</b>'+select(types,u.type,j=>edit((s,a)=>{a.units[i].type=j}))+'</div>'+
 '<small>여단장 '+officerName(g.player,c.staff[i].id)+'</small><p>병력 '+Math.round(u.strength)+'% · 장비 '+Math.round(u.gear)+'% · 숙련 '+Math.round(u.xp)+'<br>사기 '+Math.round(u.morale)+' · 피로 '+Math.round(u.fatigue)+'</p>'+
 (u.arrival>g.time?'이동 중 · '+hours(u.arrival):'<div class="line">'+select(Array.from({length:6},(_,k)=>'제'+(k+1)+'사단'),u.division,k=>edit((s,a)=>{a.units[i].division=k}))+send([i],'제'+(i+1)+'여단')+'</div>')+'</div>'
}
function division(c,[d,indices]){
 const group=indices.map(i=>c.units[i]),score=readiness(group)
 const moving=group.some(u=>u.arrival>g.time)
 const detached=c.units.some(u=>u.division===d&&u.front!==front)
 const label='제'+(d+1)+'사단'
 const advice=group.some(u=>u.type===2)&&!group.some(u=>u.type===0)?'포병과 보병을 함께 편성하면 방어에 유리합니다.':
  group.some(u=>u.type===1)&&!group.some(u=>u.type===3)?'기갑과 기계화 여단을 함께 편성해 기동 전력을 보강하세요.':'병력과 장비를 확인한 뒤 부족한 여단을 보충하세요.'
 return '<details class="division" data-group="'+d+'"><summary><span><b>'+label+(detached?' · 분견대':'')+'</b><small>'+indices.map(i=>(i+1)+'여단').join(' · ')+(moving?' · 이동 중':'')+'</small></span><span><small>준비태세 '+score+'%</small><progress aria-label="준비태세" max="100" value="'+score+'"></progress></span></summary>'+
 '<div class="command"><div class="line"><b>'+officerName(g.player,c.staff[12+d].id)+'</b>'+(moving?'이동 중':send(indices,label+(detached?' 현 전역 분견대':'')))+'</div><p>'+advice+'</p></div>'+
 indices.map(i=>brigade(c,i)).join('')+'</details>'
}
function army(){
 const c=country(),t=c.theaters[front],groups=formations(c,front)
 return '<nav>'+fronts.map((n,i)=>button(n+(i===2?'전력':'전역'),()=>{front=i;render()},i===front?'on':'')).join('')+'</nav>'+
 '<article><div class="line"><h2>제'+(front+1)+'군단</h2><b>'+groups.length+'개 사단 · 보급 '+t.ratio+'%</b></div><small>사령관 '+officerName(g.player,c.staff[21+front].id)+'　군단장 '+officerName(g.player,c.staff[18+front].id)+'</small>'+
 '<div class="tree">'+groups.map(entry=>division(c,entry)).join('')+'</div>'+
 (front!==2?button('＋ 예비전력 배속',()=>{front=2;render()},'menu'):'<p>사단을 열어 지원할 전역을 선택하세요.</p>')+'</article>'+
 '<article><b>군수 지원</b>'+(t.boost>g.time?' · 긴급 보급 '+hours(t.boost):'')+stage('보급 우선',t.supply,(a,j)=>a.theaters[front].supply=j)+stage('충원 우선',t.recruit,(a,j)=>a.theaters[front].recruit=j)+button('긴급 보급 · 150 C',()=>edit(s=>spend(s,2,front)))+'</article>'
}
const position=j=>j<12?(j+1)+'여단':j<18?(j-11)+'사단':j<21?(j-17)+'군단':fronts[j-21]+'전역'
function people(){
 const c=country()
 return '<nav>'+['전체','관심','추천'].map((s,i)=>button(s,()=>{filter=i;render()},i===filter?'on':'')).join('')+'</nav><p>관심 장교는 자동 인사에서 제외됩니다. 전공 2회 이상이면 추천 명단에 오릅니다.</p>'+
 (c.staff.map((h,i)=>{
  if(filter===1&&!h.watch||filter===2&&(h.merit<2||h.rank===3))return ''
  const n=h.id%16
  return '<article><div class="person"><div class="face" style="--face:'+n%4*100/3+'% '+Math.floor(n/4)*100/3+'%"></div><div><b>'+officerName(g.player,h.id)+'</b><small>'+position(i)+' · '+ranks[h.rank]+' · '+h.age+'세 · '+traits[h.trait]+'</small>'+h.fights+'전 '+h.wins+'승 · 전공 '+h.merit+'회<small>'+(h.fights>=3?types[h.specialty]+' 특화':'특성 관찰 중')+'</small></div></div><nav>'+button(h.watch?'★ 관심 해제':'☆ 관심 등록',()=>edit((s,a)=>{a.staff[i].watch=!h.watch}))+button('교육 '+h.training+'/2 · 400 C',()=>edit(s=>spend(s,4,i)))+'</nav>'+
 (h.ready>g.time?'복귀까지 '+hours(h.ready):'<details><summary>보직 교환 · 진급 / 강등</summary><p>최대 두 단계 · 일반 교체 24시간, 긴급 즉시</p>'+swap(i,c)+'</details>')+'</article>'
 }).reverse().join('')||'<p>대상자가 없습니다.</p>')
}
function swap(i,c){
 let target=i
 return select(c.staff.map((h,j)=>position(j)+' · '+officerName(g.player,h.id)),i,j=>{target=j})+'<nav>'+[false,true].map(v=>button(v?'긴급 80 C':'일반 교체',()=>edit((s,a)=>exchange(s,a,i,target,v)))).join('')+'</nav>'
}
function policy(){
 const c=country()
 return '<p>매일 자정에 점진적으로 반영됩니다. 높은 세율과 징병률은 도시 불만을 높입니다.</p>'+['세율','징병률','군비 지출','산업 투자'].map((label,i)=>stage(label,c.policy[i],(a,j)=>a.policy[i]=j)).join('')+
 '<h2>외교</h2>'+g.wars.filter(w=>[w.a,w.b].includes(g.player)).map(w=>{
  const k=g.wars.indexOf(w)
  return '<div class="line row">'+names[w.a===g.player?w.b:w.a]+' · '+phases[w.state]+(w.until>g.time?hours(w.until)+' 후 변경':button(w.state===2?'휴전':'선전포고',()=>{if(confirm('외교 상태를 변경할까요?'))edit(s=>diplomacy(s,s.wars[k],w.state===2?3:2))}))+'</div>'
 }).join('')+'<h2>집중 투자</h2>'+g.cities.map((x,i)=>x.owner!==g.player?'':'<article>'+stage(towns[i][0]+' · 발전 '+Math.round(x.dev),x.focus,(a,j,s)=>s.cities[i].focus=j)+'<nav>'+button('민생 100 C',()=>edit(s=>spend(s,1,i)))+button('산업 300 C',()=>edit(s=>spend(s,3,i)))+'</nav></article>').join('')+button('국가 특별지원 · 7일간 불만 완화 600 C',()=>edit(s=>spend(s,5)))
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
   await save((_,now)=>advance(data,now,counts()),()=>{page=0;cityOpen=false;zoom=false;city=data.player*3})
 }catch(e){message('복원 실패 · '+e.message)}
}
document.getElementById('openStrategy').onclick=async()=>{
 if(window.memoryStudySession?.isActive())return
 modal.showModal();main.innerHTML='<button id="close">학습으로</button><p id="note">전황 확인 중…</p>'
 root.querySelector('#close').onclick=()=>modal.close()
 await save(null,()=>{page=0;cityOpen=false;zoom=false;city=(g?.player||0)*3})
}
document.addEventListener('visibilitychange',()=>{if(modal.open&&!document.hidden)save()})
document.getElementById('openStrategy').hidden=false
