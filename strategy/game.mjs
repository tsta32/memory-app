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
function render(){
 handlers=[]
 const c=g&&country()
 const date=g?new Date(Date.UTC(1939,8,1)+(g.day-day(g.origin))*86400000).toISOString().slice(0,10).replaceAll('-','.'):''
 const header='<header>'+button('‹ 학습',()=>modal.close())+'<b>'+(g?names[g.player]+' · '+date:'대전략')+'</b>'+button(g?'☰ 메뉴':'복원',()=>g?go(5):root.querySelector('input').click())+'</header><div id="note" role="status"></div>'
 if(!g){
  main.innerHTML=header+'<h1>국가 선택</h1><p>1939년 9월 · 가상 유럽 전역</p><div class="choices">'+names.map((n,i)=>button(flag(i)+'<small>'+n+' · '+['해협','서유럽','중부 유럽','동유럽','이베리아','지중해'][i]+'</small>',()=>choose(i))).join('')+'</div><p>현실 하루가 게임 하루입니다. 선택한 국가에 영어와 일본어 학습 보상을 합산합니다. 진행은 이 기기에만 저장됩니다.</p>'+restore()
 }else{
  const stats='<div class="stats">'+['국고','맨파워','크레딧','활력'].map((n,i)=>'<div><small>'+n+'</small>'+[c.cash.toLocaleString(),c.men.toLocaleString(),g.credits+' C',+(100-g.penalty).toFixed(1)+'%'][i]+'</div>').join('')+'</div>'
  const content=page===5?flag(g.player)+titles.slice(0,5).map((s,i)=>button(s+'<span>›</span>',()=>go(i),'menu')).join(''):[mapView,army,people,policy,records][page]()
  main.innerHTML=header+stats+content
  if(page===0)draw(root.querySelector('canvas'),g,city,i=>{city=i;render()})
 }
 const file=root.querySelector('input')
 if(file)file.onchange=()=>restoreFile(file.files[0])
}
const hours=t=>Math.max(0,Math.ceil((t-g.time)/hour))+'시간'
function mapView(){
 const x=g.cities[city],mine=x.owner===g.player,w=relation(g,g.player,x.owner)
 const attacks=g.ops.filter(o=>[o.from,o.enemy].includes(g.player)).map(o=>{
  const pending=o.begin>g.time
  return '<article><strong>'+names[o.from]+' → '+towns[o.target][0]+' · '+o.kind+'</strong><p>'+fronts[o.front]+'전역 · '+(pending?'개시까지 '+hours(o.begin):'작전 중 · 종료까지 '+hours(o.end))+'</p>'+
   (o.from===g.player?button(pending?'공세 중지':'철수',()=>edit(s=>{s.ops=s.ops.filter(a=>a.from!==o.from||a.front!==o.front||a.end!==o.end)})):'')+'</article>'
 }).join('')
 const action=mine?button('투자 정책',()=>go(3)):w.state===2&&adjacent(g,g.player,city)?
 '<nav>'+select(['서부전역','동부전역'],front%2,i=>{front=i})+['교전','도시','대규모'].map(k=>button(k,()=>{if(confirm(towns[city][0]+' · '+k+' 작전을 시작할까요?'))edit(s=>order(s,s.player,city,front%2,k))})).join('')+'</nav>':
 button(w.state===2?'인접한 도시에서만 작전 가능':'외교 · '+phases[w.state],()=>go(3))
 return '<div class="line"><h2>전황 지도</h2>'+button(zoom?'축소':'확대',()=>{zoom=!zoom;render()})+'</div><div class="'+(zoom?'zoom':'')+'"><canvas aria-label="도시별 전황"></canvas></div><small>모식도 · 금색 점은 아군, 점선은 작전 지역</small><article><div class="line">'+select(towns.map(t=>t[0]),city,i=>{city=i;render()})+'<b>'+names[x.owner]+' · '+['행정','산업','교통'][city%3]+'</b></div><p>발전 '+Math.round(x.dev)+' · 불만 '+Math.round(x.anger)+'</p>'+action+'</article><div class="line"><h2>전황 보고</h2>'+button('기록 보기',()=>go(4))+'</div>'+attacks+logs(3)
}
function logs(n){return g.log.slice(0,n).map(l=>'<div class="row"><small>'+Math.floor((g.time-l.at)/hour)+'시간 전</small>'+esc(l.msg)+'</div>').join('')}
const stage=(label,i,fn)=>'<div class="line row"><b>'+label+'</b>'+select(['낮음','보통','높음'],i,j=>edit((s,c)=>fn(c,j,s)))+'</div>'
function army(){
 const c=country(),t=c.theaters[front]
 return '<h1>군단 관리</h1><nav>'+fronts.map((n,i)=>button(n,()=>{front=i;render()},i===front?'on':'')).join('')+'</nav><article>제'+(front+1)+'군단 · 보급 '+t.ratio+'%'+(t.boost>g.time?' · 긴급 보급 '+hours(t.boost):'')+stage('보급 우선',t.supply,(a,j)=>a.theaters[front].supply=j)+stage('충원 우선',t.recruit,(a,j)=>a.theaters[front].recruit=j)+button('긴급 보급 · 150 C',()=>edit(s=>spend(s,2,front)))+'</article><p>추천 편제 · 보병과 포병은 방어, 기갑과 기계화는 기동 중심입니다. 전역 이동은 12시간이 걸립니다.</p>'+
 c.units.map((u,i)=>u.front!==front?'':'<article><div class="line"><b>제'+(u.division+1)+'사단 · '+(i+1)+'여단</b>'+select(types,u.type,j=>edit((s,a)=>{a.units[i].type=j}))+'</div><p>병력 '+Math.round(u.strength)+'% · 장비 '+Math.round(u.gear)+'% · 숙련 '+Math.round(u.xp)+'<br>사기 '+Math.round(u.morale)+' · 피로 '+Math.round(u.fatigue)+'</p>'+
 (u.arrival>g.time?'이동 중 · '+hours(u.arrival):'<div class="line">'+select(Array.from({length:6},(_,k)=>'제'+(k+1)+'사단'),u.division,k=>edit((s,a)=>{a.units[i].division=k}))+
 select(fronts.map(x=>x+' 배속'),u.front,k=>edit((s,a)=>{a.units[i].front=k;a.units[i].arrival=s.time+12*hour}))+'</div>')+'</article>').join('')
}
const position=j=>j<12?(j+1)+'여단':j<18?(j-11)+'사단':j<21?(j-17)+'군단':fronts[j-21]+'전역'
function people(){
 const c=country()
 return '<h1>인사국</h1><nav>'+['전체','관심','추천'].map((s,i)=>button(s,()=>{filter=i;render()},i===filter?'on':'')).join('')+'</nav><p>관심 장교는 자동 인사에서 제외됩니다. 전공 2회 이상이면 추천 명단에 오릅니다.</p>'+
 (c.staff.map((h,i)=>{
  if(filter===1&&!h.watch||filter===2&&h.merit<2)return ''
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
 return '<h1>국가 정책</h1><p>매일 자정에 점진적으로 반영됩니다. 높은 세율과 징병률은 도시 불만을 높입니다.</p>'+['세율','징병률','군비 지출','산업 투자'].map((label,i)=>stage(label,c.policy[i],(a,j)=>a.policy[i]=j)).join('')+
 '<h2>외교</h2>'+g.wars.filter(w=>[w.a,w.b].includes(g.player)).map(w=>{
  const k=g.wars.indexOf(w)
  return '<div class="line row">'+names[w.a===g.player?w.b:w.a]+' · '+phases[w.state]+(w.until>g.time?hours(w.until)+' 후 변경':button(w.state===2?'휴전':'선전포고',()=>{if(confirm('외교 상태를 변경할까요?'))edit(s=>diplomacy(s,s.wars[k],w.state===2?3:2))}))+'</div>'
 }).join('')+'<h2>집중 투자</h2>'+g.cities.map((x,i)=>x.owner!==g.player?'':'<article>'+stage(towns[i][0]+' · 발전 '+Math.round(x.dev),x.focus,(a,j,s)=>s.cities[i].focus=j)+'<nav>'+button('민생 100 C',()=>edit(s=>spend(s,1,i)))+button('산업 300 C',()=>edit(s=>spend(s,3,i)))+'</nav></article>').join('')+button('국가 특별지원 · 7일간 불만 완화 600 C',()=>edit(s=>spend(s,5)))
}
function records(){
 return '<h1>기록과 백업</h1><article>오늘 '+g.answers+'문제 · 획득 '+g.earned+' / 100 C<p>출석 10 C, 풀이당 1 C · 한국·일본 자정 기준<br>미학습 3일째부터 매일 효율 3%p 감소, 최대 20%p. 10문제당 3%p, 하루 최대 6%p 회복.</p></article><p>게임은 이 기기에만 저장됩니다. 기기 변경이나 삭제 전에 파일 앱의 iCloud Drive 등에 보관하세요. 학습 백업은 별도입니다.</p>'+button('게임 백업 내보내기',download)+restore()+'<h2>최근 보고</h2>'+logs(50)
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
   await save((_,now)=>advance(data,now,counts()),()=>{page=0;city=data.player*3})
 }catch(e){message('복원 실패 · '+e.message)}
}
document.getElementById('openStrategy').onclick=async()=>{
 if(window.memoryStudySession?.isActive())return
 modal.showModal();main.innerHTML='<button id="close">학습으로</button><p id="note">전황 확인 중…</p>'
 root.querySelector('#close').onclick=()=>modal.close()
 await save(null,()=>{page=0;city=(g?.player||0)*3})
}
document.addEventListener('visibilitychange',()=>{if(modal.open&&!document.hidden)save()})
document.getElementById('openStrategy').hidden=false
