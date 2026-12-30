// Schematic campaign coordinates, not a historical survey. Keep IDs stable across saves.
// Each district has ten sites. The first six IDs are the original Ardea campaign.
const regions=[
 ['이탈리아','로마:12.5,42 네아폴리스:14.3,40.8 브룬디시움:18,40 타렌툼:17,40.5 시라쿠사:15.3,37 카랄리스:9,39 피사:10.4,43.7 게누아:9,44.4 메디올라눔:9.2,45.5 베로나:11,45.4 아퀼레이아:13.4,45.8 아리미눔:12.6,44'],
 ['갈리아','마실리아:5.4,43.3 아렐라테:4.6,43.7 나르보:3,43 톨로사:1.4,43.6 부르디갈라:-.6,44.8 루그두눔:4.8,45.8 게르고비아:3,45.7 아바리쿰:2.4,47 루테티아:2.3,48.9 게소리아쿰:1.6,50.7 두로코르토룸:4,49.3 아르겐토라툼:7.7,48.6 콘다테:-1.7,48.1'],
 ['히스파니아','타라코:1.3,41 카이사라우구스타:-.9,41.7 폼파일로:-1.6,42.8 톨레툼:-4,39.9 카르타고노바:-1,37.6 코르두바:-4.8,37.9 가데스:-6.3,36.5 에메리타:-6.3,38.9 올리시포:-9,38.7 브라카라:-8.4,41.5 레기오:-5.6,42.6'],
 ['브리타니아','두브리스:1.3,51 론디니움:-.1,51.5 카물로두눔:.9,51.9 아쿠아이:-2.4,51.4 데바:-2.9,53.2 에보라쿰:-1.1,54 루구발리움:-2.9,55'],
 ['게르마니아','콜로니아:7,51 모군티아쿰:8.3,50 아우구스타:10.9,48.4 카스트라레기나:12.1,49 카르눈툼:16.9,48 빈도보나:16.4,48.2 로포두눔:8.6,49.5 알리소:8,51.8 루푸르둠:13.7,51 투리숨:10,53'],
 ['그리스·발칸','살로나:16.5,43.5 디라키움:19.5,41.3 아폴로니아:19.5,40.7 코린토스:22.9,37.9 아테네:23.7,38 테살로니카:23,40.6 필리피:24.3,41 비잔티온:29,41 세르디카:23.3,42.7 싱기두눔:20.5,44.8 시르미움:19.6,45'],
 ['소아시아','니코메디아:29.9,40.8 페르가몬:27.2,39.1 에페소스:27.3,37.9 할리카르나소스:27.4,37 아탈레이아:30.7,36.9 이코니움:32.5,37.9 안키라:32.9,39.9 시노페:35.2,42 카이사레이아:35.5,38.7 타르소스:34.9,36.9'],
 ['이집트','알렉산드리아:29.9,31.2 펠루시움:32.5,31 멤피스:31.3,29.8 헤르모폴리스:30.8,27.8 테베:32.6,25.7 시에네:32.9,24.1'],
 ['북아프리카','팅기스:-5.8,35.7 볼루빌리스:-5.6,34.1 카이사레아:2.2,36.6 키르타:6.6,36.4 카르타고:10.3,36.9 하드루메툼:10.6,35.8 렙티스:14.3,32.6 키레네:21.9,32.8 파라이토니온:27.2,31.3'],
 ['레반트·메소포타미아','안티오키아:36.2,36.2 티로스:35.2,33.3 예루살렘:35.2,31.8 페트라:35.4,30.3 다마스쿠스:36.3,33.5 팔미라:38.3,34.5 에데사:38.8,37.1 니네베:43.2,36.4 바빌론:44.4,32.5 크테시폰:44.6,33.1'],
 ['동유럽·흑해','사르미제게투사:23.3,45.6 아풀룸:23.6,46 토미스:28.7,44.2 티라스:30.4,46.2 올비아:31.9,46.7 케르소네소스:33.5,44.6 판티카파이온:36.5,45.4 타나이스:39.3,47.3 파시스:41.7,42.2']
]
export const provinces=regions.map(r=>r[0])
export const districts=regions.flatMap(([,row],r)=>row.split(' ').map(item=>{
 const [name,xy]=item.split(':'),[x,y]=xy.split(',').map(Number)
 return {name,r,x,y}
}))
const kinds=['상업','산림','철광','곡창','항만','요새','학문','목축','문화','병영']
const labels=['금화','목재','철','식량']
export const output=[[0,6],[1,6],[2,5],[3,8],[0,7],[1,4],[0,5],[3,6],[0,4],[2,4]]
const original=[
 ['아르데아','본거지',0,0],['라누비움','곡창 · 매일 식량 +60',55,1],
 ['투스쿨룸','인구 · 모집비 절반',78,0],['베이이','철광 · 매일 철 +50',106,2],
 ['오스티아','항만 · 매일 금화 +100',138,1],['티부르','요새 · 매일 목재 +60',165,0]
]
const stems='아우렐 발레르 세베르 클라우드 가브 실바 포르트 타베르 알브 카스트 루키 벨 사비 팔라 콜 마르 루크'.split(' ')
const endings='리아 라눔 리카 키움 니아 티나 두눔 엘라 오나 비아 리스 베라 바 아나 로스'.split(' ')
export const district=j=>Math.floor(j/10)
export const province=j=>districts[district(j)].r
export const capital=d=>d===0?6:d*10
export const roads=Array.from({length:districts.length*10},()=>[])
export const gates=[]
const kind=roads.map((_,j)=>(j%10+district(j)*7)%10)
function edge(a,b,type){
 roads[a].push({to:b,type});roads[b].push({to:a,type})
 if(district(a)!==district(b))gates.push([a,b,type])
 if(type==='항로')kind[a]=kind[b]=4
}
// Corridor notation connects district IDs through a specific pass, bridge or port.
const corridors={
 '가도':'0-1 1-3 2-3 6-7 7-8 8-9 9-10 9-11 12-13 13-14 14-15 15-16 13-17 17-18 18-19 19-20 20-21 20-22 22-21 22-23 24-20 24-16 25-26 26-27 26-28 25-29 29-30 30-31 30-32 32-33 33-34 34-35 35-27 36-37 37-38 37-39 39-40 40-41 41-42 43-50 44-49 45-46 46-48 48-47 50-52 54-55 56-57 58-59 59-60 61-62 63-64 65-66 66-67 67-68 69-70 70-71 68-73 74-75 77-78 78-79 80-81 81-82 82-83 83-84 84-85 89-90 90-91 91-92 91-93 93-89 95-96 99-100 101-102 102-103 104-105 105-106',
 '산길':'0-6 0-11 1-2 7-12 8-17 9-45 10-53 10-48 14-25 15-27 17-23 28-30 28-35 43-44 44-45 49-45 51-46 51-47 53-54 55-56 55-58 59-61 61-60 64-65 65-69 67-69 68-69 69-71 70-72 72-73 73-89 99-101 107-72 71-72 64-70',
 '강교':'6-11 8-11 17-19 16-18 21-43 23-44 28-32 37-41 46-47 47-63 48-63 52-51 62-63 62-99 60-101 73-71 75-76 76-77 96-97 97-98 98-94 100-102 103-104 106-107',
 '항로':'3-4 0-5 5-6 5-84 4-84 2-54 12-25 21-36 31-80 60-64 59-65 58-66 67-74 71-104 71-107 74-90',
 '사막길':'85-86 86-87 87-88 88-74 75-91 92-93 93-94 94-95 89-95'
}
for(const [type,row] of Object.entries(corridors)){
 for(const pair of row.split(' ')){
  const [a,b]=pair.split('-').map(Number)
  const gate=(d,other)=>d===0?(type==='항로'?4:other===11?5:other===6?3:1):d*10+(type==='항로'?4:other<d?1:8)
  edge(gate(a,b),gate(b,a),type)
 }
}
const layouts=['01 02 13 24 35 45 46 67 78 89 59 37','01 02 13 23 24 35 46 57 68 79 89','01 02 13 24 34 35 46 56 57 68 78 89']
for(let d=0;d<districts.length;d++){
 const local=d===0?'01 02 13 23 04 25 36 56 67 78 89 59':layouts[d%3]
 for(const pair of local.split(' ')){
  const a=d*10+Number(pair[0]),b=d*10+Number(pair[1])
  edge(a,b,d&&pair==='35'?'강교':d&&pair==='46'?'산길':'가도')
 }
}
export const towns=roads.map((_,j)=>{
 const d=district(j),hub=districts[d].name
 if(j<6)return [...original[j],[0,3,9,2,4,5][j]]
 const name=j===capital(d)?hub:hub+' '+stems[j%17]+endings[(j*7)%15]
 const k=kind[j]===4&&!roads[j].some(e=>e.type==='항로')?0:kind[j],[index,v]=output[k]
 return [name,kinds[k]+' · 매일 '+labels[index]+' +'+v,70+(j*47%76)+(k===5?18:0),j%3,k]
})
export const count=(s,r)=>s.held.reduce((v,h,j)=>v+(h&&province(j)===r?1:0),0)
export const policies=['균형','세수','군수','식량']
export function yields(s,r){
 const out=r===0?[100*s.held[4],60*s.held[5],50*s.held[3],60*s.held[1]]:[0,0,0,0],p=s.gens.people[s.gens.jobs[4+r]]
 for(let j=6;j<s.held.length;j++)if(s.held[j]&&province(j)===r){
  const [i,n]=output[towns[j][4]]
  out[i]+=n
 }
 if(p){
  out[0]+=count(s,r)*2
  const bonus=1.1+p.ability/500+(p.skill===4?.06:0)
  const target=[-1,0,2,3][s.policy[r]]
  return out.map((n,i)=>Math.floor(n*bonus*(target<0?1:target===i?1.35:.85)))
 }
 return out
}
export const routes={가도:[15,20],강교:[19,24],산길:[25,30],사막길:[30,35],항로:[35,40]}
export function approach(s,j){
 return roads[j]?.filter(e=>s.held[e.to]).sort((a,b)=>routes[a.type][1]-routes[b.type][1])[0]
}
export function itinerary(s,j){
 const queue=[j],prev=new Map([[j,-1]])
 for(const a of queue){
  if(s.held[a]){
   const path=[]
   for(let x=a;x>=0;x=prev.get(x))path.push(x)
   return path
  }
  for(const {to} of roads[a])if(!prev.has(to)){prev.set(to,a);queue.push(to)}
 }
 return []
}
