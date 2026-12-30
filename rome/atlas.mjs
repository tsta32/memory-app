import {districts,provinces,towns,district,capital,province,roads,gates,approach,itinerary,routes,policies,yields,count} from './world.mjs'
import {leader,person,assignable,skills} from './gens.mjs'
import {power,troops} from './realm.mjs'

const colors={가도:'#b7aa85',강교:'#9ccfca',산길:'#d29a66',항로:'#7fb5e4',사막길:'#dfbd62'}
const names=['금화','목재','철','식량']
const local=[[49,39],[19,18],[79,18],[18,45],[50,12],[81,48],[20,72],[45,68],[48,91],[80,82]]
const standard=[[50,12],[21,24],[79,24],[23,44],[77,44],[39,59],[72,64],[17,74],[79,87],[46,87]]
const mapLine=(a,b,t,w)=>'<line x1="'+a[0]+'" y1="'+a[1]+'" x2="'+b[0]+'" y2="'+b[1]+'" stroke="'+colors[t]+'" stroke-width="'+w+'" '+(t==='항로'?'stroke-dasharray="3 2"':'')+'/>'
const badge=(s,i)=>s.held[i]?'점령':approach(s,i)?'인접':'미확보'
const mark=(s,i)=>s.held[i]?'held':approach(s,i)?'near':''
const pos=(x,y)=>'style="left:'+x+'%;top:'+y+'%"'
function detail(s,j){
 const d=district(j),points=d===0?local:standard
 let lanes='',pins=''
 for(const [n,[x,y]] of points.entries()){
  const id=d*10+n
  for(const e of roads[id])if(e.to>id&&district(e.to)===d)lanes+=mapLine([x,y],points[e.to%10],e.type,.65)
  const title=towns[id][0]
  const cross=roads[id].some(e=>district(e.to)!==d)
  pins+='<button data-do="siteMap '+id+'" class="pin '+mark(s,id)+(j===id?' focus':'')+'" '+pos(x,y)+' aria-label="'+title+' '+badge(s,id)+'">'+(cross?'◆ ':'')+title.split(' ').at(-1)+'</button>'
 }
 return '<div class="localMap"><svg viewBox="0 0 100 100" preserveAspectRatio="none">'+lanes+'</svg>'+pins+'</div><small>◆ 권역 통로　녹색 점령　금색 진격 가능</small>'
}
// Hand-drawn schematic coastline in longitude / latitude space.
const land='M-12 60H48V22H-12V35L-6 36 -9 39 -9 43 -2 43 -1 46 -5 48 2 51 8 54 9 57 12 57 11 54 17 55 23 54 24 57 30 60Z M-12 36L-5 35 0 35 10 37 11 34 17 31 21 33 25 31 32 31 35 34 36 36 31 36 29 37 27 37 26 40 29 41 25 41 24 39 23 37 21 37 20 40 19 42 14 45 12 45 13 43 16 42 18 40 16 40 15 38 14 41 12 42 9 44.5 7 44 4 43 3 42 0 40 -1 37 -5 36Z M28 41L29 44 32 46 35 45 37 47 42 42 36 41 33 42Z'
const islands='M-5 50L-3 52 -5 53 -3 55 -5 58 -2 59 0 56 0 53 2 52 1 51Z M-10 51L-10 54 -7 55 -6 53 -7 51Z M8 41L9 43 10 40 9 39 8 39Z M12 38L15.5 38 15 36.5Z'
function overview(s,j){
 const d=district(j),region=districts[d].r
 const xy=i=>[(districts[i].x+12)*10,(60-districts[i].y)*13]
 const labels=provinces.map((name,r)=>{
  const i=districts.findIndex(v=>v.r===r),[x,y]=xy(i)
  return '<text x="'+x+'" y="'+(y-12)+'" text-anchor="middle" style="fill:#fff0cd;font-size:15px;paint-order:stroke;stroke:#171915;stroke-width:3">'+name+'</text>'
 }).join('')
 const edges=gates.map(([a,b,t])=>mapLine(xy(district(a)),xy(district(b)),t,1.5)).join('')
 const pins=districts.map((v,i)=>{
  const [x,y]=xy(i)
  const held=s.held.slice(10*i,10*i+10).some(Boolean)
  return '<circle cx="'+x+'" cy="'+y+'" r="'+(i===d?6:v.r===region?4:2.6)+'" fill="'+(i===d?'#ffcf6c':held?'#93d596':v.r===region?'#ffe9b3':'#aba38b')+'" stroke="#282218"/>'
 }).join('')
 return '<svg class="sea" viewBox="0 0 600 494" role="img" aria-label="지중해 세계지도"><g transform="translate(120 780) scale(10 -13)" fill="#454734" stroke="#9b8961" stroke-width=".15"><path fill-rule="evenodd" d="'+land+'"/><path d="'+islands+'"/></g>'+edges+pins+labels+
 '<text x="136" y="313">지 중 해</text><text x="418" y="215">흑 해</text></svg><small>녹색 점은 점령지 보유 · 청색 점선은 항로 · 지도를 누르면 가까운 권역으로 이동</small>'
}
export function nearest(x,y){
 let best=Infinity,index=0
 districts.forEach((d,i)=>{
  const dist=((d.x+12)*10-x*600)**2+((60-d.y)*13-y*494)**2
  if(dist<best){index=i;best=dist}
 })
 return capital(index)
}
export function results(s,query,btn){
 const ids=towns.map((_,i)=>i).filter(i=>towns[i][0].includes(query))
 return '<small>'+ids.length+'개 검색 · 최대 30개 표시</small>'+ids.slice(0,30).map(i=>btn('siteMap '+i,towns[i][0]+' · '+badge(s,i))).join('')
}
function government(s,r,btn){
 const n=count(s,r),p=leader(s,r+4),post=r+4
 const daily=yields(s,r).map((v,i)=>v?names[i]+' +'+v:'').filter(Boolean).join(' · ')
 let html='<article><b>'+provinces[r]+' · '+n+' / '+districts.filter(v=>v.r===r).length*10+'곳</b><small>속주 일일 생산 · '+(daily||'없음')+'</small>'
 if(n<3)return html+'<p>거점 '+(3-n)+'개를 더 확보하면 총독을 임명할 수 있습니다.</p></article>'
 if(p)html+=btn('profile '+p.id,'총독 '+person(p)+' · '+skills[p.skill])+'<p>자동 통치 방침</p><nav>'+policies.map((name,k)=>btn('policy '+r+' '+k,name,false,k===s.policy[r]?'on':'')).join('')+'</nav><small>균형 외 방침은 해당 생산 +35%, 나머지 −15% · 군수는 철</small>'
 const list=s.gens.people.filter(q=>assignable(s,q).includes(post))
 return html+'<details '+(!p?'open':'')+'><summary>총독 '+(p?'교체':'임명')+'</summary><small>거점당 금화 +2, 총독 역량에 따라 생산 증가 · 매년 복무와 가문 공적 자동 기록</small>'+
 (list.map(q=>btn('appoint '+q.id+' '+post,person(q)+' · '+skills[q.skill]+' · '+q.wins+'승')).join('')||'후보 없음')+'</details></article>'
}
export function atlas(s,unit,j,mode,btn){
 const d=district(j),r=province(j),m=s.mission
 const opts=(items,k)=>items.map(([i,v])=>'<option value="'+i+'" '+(i===k?'selected':'')+'>'+v+'</option>').join('')
 const front=towns.map((_,i)=>i).filter(i=>!s.held[i]&&approach(s,i))
 const select='<div class="choose"><select aria-label="속주 선택" id="prov">'+opts(provinces.map((v,i)=>[i,v+' '+count(s,i)]),r)+'</select><select aria-label="권역 선택" id="area">'+opts(districts.flatMap((v,i)=>v.r===r?[[i,v.name]]:[]),d)+'</select></div>'
 let html='<nav>'+['권역','세계지도','진격로','총독'].map((v,i)=>btn('mapMode '+i,v,false,mode===i?'on':'')).join('')+'</nav>'+select+
 (m?'<h3>'+troops[m.i]+' → '+towns[m.j][0]+' · '+Math.max(0,Math.ceil((m.end-Date.now())/60000))+'분 남음</h3>':'')
 if(mode===3)return html+government(s,r,btn)+'<h3>관할 속주</h3>'+provinces.map((v,k)=>count(s,k)?btn('govern '+k,v+' · '+count(s,k)+'곳 · '+(leader(s,4+k)?person(leader(s,4+k)):'미임명')):'').join('')
 if(mode===1)return html+overview(s,j)+'<h3>'+districts[d].name+' 권역</h3>'+btn('siteMap '+j,'권역 열기')+'<input type="search" placeholder="전체 1,080개 거점 검색" aria-label="거점 검색"><div id="matches"></div>'+districts.map((v,i)=>v.r===r?btn('siteMap '+capital(i),v.name+' · '+s.held.slice(10*i,10*i+10).filter(Boolean).length+' / 10'):'').join('')
 if(mode===2)return html+'<h3>진격 가능 · '+front.length+'곳</h3>'+front.sort((a,b)=>(province(a)!==r)-(province(b)!==r)).map(i=>btn('siteMap '+i,towns[i][0]+' · '+approach(s,i).type+' · 방어 '+towns[i][2])).join('')
 const [name,bonus,def,best]=towns[j],via=approach(s,j)
 html+=detail(s,j)+'<article><b>'+name+' · '+(s.held[j]?'점령':('방어 '+def))+'</b><small>'+bonus+'</small>'
 if(!s.held[j]&&via){
  const [minutes,food]=routes[via.type]
  html+='<nav>'+troops.map((t,i)=>btn('unitPick '+i,t.slice(2),!s.units[i].men,unit===i?'on':'')).join('')+'</nav>'+
  '<small>'+towns[via.to][0]+' → '+via.type+' · '+minutes+'분 · 식량 '+food+'<br>'+troops[best].slice(2)+' 우세 +15 · 현재 전력 '+power(s,unit,j)+'</small>'+
  btn('march '+unit+' '+j,power(s,unit,j)>=def?'출정 · 돌파 가능':'출정 · 패배 예상',!!m||s.stock[3]<food||s.units[unit].men<20)+
  '<small>최소 20명 · 승리 시 6명, 패배 시 14명 손실</small>'
 }else if(!s.held[j]){
  const path=itinerary(s,j)
  html+='<p>길목 '+(path.length-2)+'곳을 먼저 확보하세요.</p><small>'+path.map(k=>towns[k][0]).join(' → ')+'</small>'+btn('siteMap '+path[1],'첫 목표 · '+towns[path[1]][0])
 }
 return html+'</article><b>연결 거점</b>'+roads[j].map(e=>btn('siteMap '+e.to,towns[e.to][0]+' · '+e.type+' · '+badge(s,e.to))).join('')
}
