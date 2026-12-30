import {leader,person,age,year,family,teachers,pupils,occupied,eligible,assignable,posts,skills,traits,programs,ranks,dominance,revenue} from './gens.mjs'
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const bands=v=>v>=80?'매우 높음':v>=60?'높음':v>=40?'보통':'낮음'
const categories=['종합','군사','행정','신흥','몰락']
export function registry(s,view,id,mode,btn){
 const g=s.gens,roster=g.people
 const name=i=>person(roster[i])
 const link=i=>btn('profile '+i,name(i),false,'ref')
 const clan=k=>k<0?'평민':btn('house '+k,family(k),false,'ref')
 const line=(label,ids)=>ids.length?'<div class="kin">'+label+' '+ids.map(link).join(' ')+'</div>':''
 const role=p=>age(s,p)===80?'故':age(s,p)>=65?'은퇴':age(s,p)<18?'유소년':occupied(s,p.id)?posts[g.jobs.indexOf(p.id)]:g.jobs.includes(p.id)?'창설 대기':'보직 대기'
 const records=ids=>'<details><summary>주요 이력 · 연대기</summary>'+s.history.filter(h=>ids.includes(h.who)||ids.includes(h.other)).reverse().map(h=>'<p>'+(h.at-s.origin+1)+'일 · '+esc(h.msg)+'</p>').join('')+'</details>'
 const d=dominance(s)
 let html='<nav>'+btn('people 0','인물 열전',false,view==='people'?'on':'')+btn('ranking 0','가문 순위',false,view==='ranking'?'on':'')+btn('tab 3','기록관')+'</nav>'
 html+='<small>인사력 '+(year(s)+1)+'년 · 현실 7일마다 한 살 · 행정 순수입 '+revenue(s)+' / 일</small>'
 if(d)html+='<aside>부관 보고 · '+family(d.k)+' 가문이 현역 '+d.army+'개 부대를 지휘합니다. 금화 5 / 일 누수 · 타 가문 충성 연 −3. 지휘관을 분산하십시오.</aside>'
 if(view==='people'){
  const head=leader(s,3)
  html+='<h2>인사국</h2><p>행정관 '+(head?link(head.id):'공석 · 대기 인물을 선택해 임명')+'</p>'+
   btn('educate 0 6','평민 인재 발굴 · 20 C',s.stock[4]<20||g.scouts>=24)+
   '<nav>'+['전체','현역','대기','은퇴·故'].map((v,j)=>btn('people '+j,v,false,id===j?'on':'')).join('')+'</nav>'
  return html+roster.slice().reverse().filter(p=>[true,occupied(s,p.id),!occupied(s,p.id)&&age(s,p)<65,age(s,p)>=65][id]).map(p=>
   btn('profile '+p.id,'<b>'+person(p)+' · '+role(p)+'</b><small>'+family(p.house)+'　'+age(s,p)+'세 · '+skills[p.skill]+' · '+p.wins+'승</small>',false,'entry')).join('')
 }
 if(view==='profile'){
  const p=roster[id],a=age(s,p),q=roster[p.teacher]
  const ids=f=>roster.filter(f).map(x=>x.id)
  const children=ids(v=>v.father===id||v.mother===id)
  const kin=ids(v=>v!==p&&(p.father>=0&&p.father===v.father||p.mother>=0&&p.mother===v.mother))
  const links=p.links.slice().sort((a,b)=>b[1]-a[1])
  const wish=p.skill===4||p.skill===5?'행정관':posts[p.skill%3]
  const mood=a===80?'생애 마감':p.wound>s.date?'부상 요양 중':a>=65?'후진 양성':a<18?'수학 중':p.loyal<40?'인사에 불만':!occupied(s,id)&&p.ambition>60?'기용을 희망':role(p)===wish?'보직에 만족':'맡은 일에 전념'
  html+='<h2>'+person(p)+' · '+role(p)+'</h2>'+clan(p.house)+'　'+a+'세 · '+(p.common?'평민':'귀족')+' 출신'+
   '<p>아르데아 · '+traits[p.trait]+' · '+skills[p.skill]+' 특기<br>권력욕 '+bands(p.ambition)+' · 충성 '+bands(p.loyal)+'<br>희망 '+wish+' · '+mood+'</p>'+
   '<small>복무 '+p.service+'년 · '+p.wins+'승 · 참모 평가 '+(p.service+p.wins<2?'관찰 중':p.ability>=65?'중책 추천':p.ability>=40?'안정적':'추가 지도 권장')+'</small>'+
   '<article><b>가족과 인맥</b>'+line('아버지',p.father<0?[]:[p.father])+line('어머니',p.mother<0?[]:[p.mother])+line('배우자',p.spouse<0?[]:[p.spouse])+line('아들',children)+line('형제',kin)+
   line('존경',links.filter(v=>v[1]>=35).map(v=>v[0]))+line('전우·친분',links.filter(v=>v[1]>0&&v[1]<35).map(v=>v[0]))+line('싫어하는 인물',links.filter(v=>v[1]<0).map(v=>v[0]))+
   line('스승',q?[q.id]:[])+line('역대 스승',p.former)+line('제자',ids(x=>x.teacher===id))+line('문하 출신',ids(x=>x.former.includes(id)))+line('동문',ids(x=>q&&x!==p&&x.teacher===q.id))+'</article>'+records([id])
  if(a>=65)return html
  const note=s.history.slice().reverse().find(h=>h.who===id)
  if(note)html+='<small>최근 · '+esc(note.msg)+'</small>'
  const jobs=assignable(s,p)
  if(eligible(s,p))html+='<details><summary>보직 임명 · 가문 창건</summary><small>현직끼리는 교환합니다. 출정 중 교체 불가 · 총독 영전 시 후임을 확인하세요. 속주 내 거점 3개 확보 시 총독직이 열립니다.</small>'+
   jobs.map(j=>btn('appoint '+id+' '+j,posts[j]+' 임명 · '+(leader(s,j)?person(leader(s,j))+' 이임':'공석'))).join('')+
   (p.house<0?btn('noble '+id,'가문 창건 · 1승 또는 복무 2년',!p.wins&&p.service<2):'')+'</details>'
  html+='<details><summary>스승 지정 · '+(q?name(q.id):'미지정')+'</summary><small>제자 최대 3명. 함께 복무하면 성장에 유리합니다. 매년 특기와 성향도 전수될 수 있습니다.</small>'+
   (q?btn('mentor '+id+' -1','사사 종료'):'')+teachers(s,p).map(x=>btn('mentor '+id+' '+x.id,person(x)+' · '+skills[x.skill]+' / '+traits[x.trait]+' · '+pupils(s,x.id).length+'/3')).join('')+'</details>'
  return html+'<details><summary>교육과 후원 · '+p.lessons+'/2회</summary><small>성장은 확률제입니다. 치료는 별도이며 유자녀 후원은 부친 사망 후 가능합니다.</small>'+
   programs.slice(0,6).map(([t,c],j)=>btn('educate '+id+' '+j,t+' · '+c+' C',s.stock[4]<c||(j===4?p.wound<=s.date:p.lessons>=2)||j===5&&(p.father<0||age(s,roster[p.father])<80))).join('')+'</details>'
 }
 const board=ranks(s)
 if(view==='ranking'){
  const list=board.filter((r,i)=>[true,r.army>0,g.jobs.slice(3).some(id=>roster[id]?.house===r.k),g.houses[r.k].founder>=0&&g.houses[r.k].ranks.length<10,g.houses[r.k].ranks.some(n=>n<i+1)][mode])
  return html+'<h2>유력 가문</h2><nav>'+categories.map((v,j)=>btn('ranking '+j,v,false,mode===j?'on':'')).join('')+
   '<small>종합 순위 · 영향력 / 10,000 · 전년 대비</small>'+(list.map(r=>{
    const i=board.indexOf(r)+1,prev=g.houses[r.k].ranks.at(-1)
    const arrow=!prev?'신규':prev===i?'—':(prev>i?'▲':'▼')+Math.abs(prev-i)
    return btn('house '+r.k,i+'위　'+family(r.k)+'　'+r.score+'　'+arrow+'<small>현역 '+r.seats+'명 · 임관 가능 연령 '+r.live+'명</small>',false,'entry')
   }).join('')||'<p>해당 가문이 없습니다.</p>')
 }
 const h=g.houses[id],r=board.find(v=>v.k===id),rank=board.indexOf(r)+1
 const members=roster.filter(p=>p.house===id)
 const trend=h.ranks.slice(-19).concat(rank)
 const head=members.filter(p=>age(s,p)<80&&age(s,p)>=18).sort((a,b)=>a.born-b.born)[0]
 return html+'<h2>'+family(id)+' · '+rank+'위</h2>'+line('시조',h.founder<0?[]:[h.founder])+line('가주',head?[head.id]:[])+
 '<p>최고 '+Math.min(rank,...h.ranks)+'위 · 통산 '+members.reduce((n,p)=>n+p.wins,0)+'승 · 영향력 '+r.score+'</p>'+
 '<small>최근 순위 · 왼쪽부터 과거 → 현재</small><div class="chart">'+trend.map(n=>'<b style="height:'+Math.round(100-70*(n-1)/g.houses.length)+'%">'+n+'</b>').join('')+'</div>'+
 '<details><summary>영향력 구성</summary>'+['최근 10년 공적 30','현직 25','가산 15','인재 15','혼인 및 문하 10','역사적 명예 5'].map((v,i)=>'<p>'+v+'% · '+Math.round(r.values[i])+'/100</p>').join('')+'</details>'+
 '<h3>가계도</h3>'+members.map(p=>'<div class="kin">'+link(p.id)+' '+role(p)+(p.father>=0?' · 부 '+link(p.father):'')+(p.mother>=0?' · 모 '+link(p.mother):'')+'</div>').join('')+records(members.map(p=>p.id))
}