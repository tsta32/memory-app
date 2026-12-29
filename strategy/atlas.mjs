// Scenario coordinates on the illustrated relief. Roads stay within a country
// except for the explicit border passes and sea crossings below.
const regions=[
'런던115,178 리버풀84,145 에든버러86,99 글래스고69,100 애버딘94,69 뉴캐슬101,120 리즈102,137 맨체스터93,146 버밍엄97,161 노팅엄111,151 카디프71,173 브리스틀84,175 플리머스54,196 포츠머스99,190 도버133,181 노리치131,162',
'파리121,235 리옹145,283 마르세유144,324 칼레135,201 릴146,209 랭스144,228 메츠166,227 스트라스부르179,241 낭시160,241 디종147,260 루앙106,223 르아브르95,217 브레스트53,235 렌78,244 낭트85,260 오를레앙114,252 투르101,264 보르도93,295 툴루즈110,312 몽펠리에129,320 니스164,317 그르노블159,295',
'베를린240,166 에센178,188 빈266,239 함부르크211,150 브레멘196,158 하노버206,174 쾰른177,202 트리어175,216 프랑크푸르트199,208 슈투트가르트200,237 카를스루에191,227 뮌헨224,250 뉘른베르크225,224 라이프치히229,193 드레스덴246,197 마그데부르크223,177 로스토크232,147 슈테틴258,155 브레슬라우271,195 쾨니히스베르크299,142 잘츠부르크240,249 인스브루크217,266 그라츠261,261 린츠252,237 에르푸르트216,202 아우크스부르크213,244',
'모스크바428,100 레닌그라드371,58 키이우409,213 민스크356,163 스몰렌스크387,131 프스코프346,98 노브고로드383,79 칼리닌410,82 야로슬라블453,69 볼로그다438,44 고리키473,109 툴라434,125 랴잔461,132 브랸스크404,153 오룔427,153 쿠르스크431,174 보로네시467,170 하르키우449,202 스탈리노472,218 폴타바435,217 드니프로451,232 오데사400,258 미콜라이우422,250 지토미르386,211 르비우348,219 리우네365,202 브레스트리토프스크336,182 비테프스크368,131 고멜391,178 모길료프377,156 세바스토폴458,279 케르치485,262',
'마드리드57,371 빌바오65,330 바르셀로나116,354 비고18,335 오비에도39,324 바야돌리드48,352 사라고사90,351 발렌시아89,380 알리칸테84,399 무르시아70,404 말라가48,417 세비야28,409 코르도바44,397 살라망카32,366',
'로마245,356 밀라노190,292 제노바187,309 토리노173,299 베로나209,286 베네치아227,284 트리에스테244,281 볼로냐215,307 피렌체219,322 피사202,325 안코나249,325 페스카라263,345 나폴리266,375 바리288,368 타란토285,384 레조칼라브리아269,405'
]
export const sizes=regions.map(r=>r.split(' ').length)
export const towns=regions.flatMap((r,i)=>r.split(' ').map((s,k)=>{
 const [,name,x,y]=s.match(/^([^0-9]+)(\d+),(\d+)$/)
 return [name,i,+x,+y,k%3,k===0]
}))
export const capital=i=>towns.findIndex(t=>t[1]===i&&t[5])
export const distance=(a,b)=>Math.hypot(towns[a][2]-towns[b][2],towns[a][3]-towns[b][3])
export const roads=towns.map(()=>[])
export const links=[]
function link(a,b){
 if(roads[a].includes(b))return
 roads[a].push(b);roads[b].push(a);links.push([a,b])
}
for(let home=0;home<6;home++){
 const all=towns.map((_,i)=>i).filter(i=>towns[i][1]===home)
 const connected=new Set([all[0]])
 while(connected.size<all.length){
  let best=Infinity,edge
  for(const a of connected)for(const b of all)if(!connected.has(b)&&distance(a,b)<best){
   best=distance(a,b);edge=[a,b]
  }
  link(...edge);connected.add(edge[1])
 }
 for(const a of all)for(const b of all.filter(b=>b!==a).sort((u,v)=>distance(a,u)-distance(a,v)).slice(0,2))link(a,b)
}
const id=name=>towns.findIndex(t=>t[0]===name)
for(const path of ['도버 칼레 릴 랭스 메츠 트리어 쾰른','포츠머스 르아브르 루앙 파리 랭스','스트라스부르 카를스루에','니스 제노바','그르노블 토리노','툴루즈 사라고사','몽펠리에 바르셀로나','보르도 빌바오','인스브루크 베로나','그라츠 트리에스테','브레슬라우 르비우','쾨니히스베르크 브레스트리토프스크','쾨니히스베르크 프스코프','세바스토폴 미콜라이우']){
 const route=path.split(' ').map(id)
 route.slice(1).forEach((b,k)=>link(route[k],b))
}
export const role=i=>towns[i][5]?'수도':/^(도버|칼레|포츠머스|르아브르|마르세유|오데사|제노바|리버풀|함부르크|니스|바르셀로나|빌바오)$/.test(towns[i][0])?'항만':/^(메츠|스트라스부르|트리어|브레스트리토프스크|레닌그라드|그르노블)$/.test(towns[i][0])?'요새':towns[i][4]===1?'공업':roads[i].length>=4?'교통':'철도'
export function routes(g,i){
 const start=g.cities[capital(i)].owner===i?capital(i):g.cities.findIndex(x=>x.owner===i)
 const hops=new Map()
 if(start<0)return hops
 hops.set(start,0)
 for(const [a,n] of hops)for(const b of roads[a])if(g.cities[b].owner===i&&!hops.has(b))hops.set(b,n+1)
 return hops
}
export function zones(g,i){
 const list=[]
 for(const o of g.ops.filter(o=>o.begin<=g.time&&(o.from===i||o.enemy===i))){
  const hit=list.filter(z=>z.some(a=>a.target===o.target||roads[a.target].includes(o.target)))
  for(const z of hit)list.splice(list.indexOf(z),1)
  list.push([o,...hit.flat()])
 }
 return list.map(ops=>{
  const cities=[...new Set(ops.map(o=>o.target))]
  const name=cities.some(j=>['메츠','스트라스부르','낭시'].includes(towns[j][0]))?'알자스':
   cities.some(j=>['그르노블','토리노','인스브루크','베로나'].includes(towns[j][0]))?'알프스':towns[cities[0]][0]
  return {ops,cities,label:name+(cities.length>1?' 전선':' 국지전')}
 })
}
