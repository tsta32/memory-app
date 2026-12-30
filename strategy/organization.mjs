import {templates,sum} from './forces.mjs'

export const independent=99
export const fronts=['제1군단','제2군단','전략예비대','제3군단','제4군단','제5군단','제6군단','제7군단']
export const divisions=c=>c.staff.length-c.units.length-2*c.theaters.length
export const slot=(c,rank,i)=>[0,c.units.length,c.staff.length-2*c.theaters.length,c.staff.length-c.theaters.length][rank]+i
export const leader=(c,rank,i)=>c.staff[slot(c,rank,i)]
export const field=c=>c.theaters.map((_,i)=>i).filter(i=>i!==2)
export const divisionPlans=[
 ['보병',[0,2],'보병선과 포병 지원'],['기동',[1,3],'기갑 돌파와 기계화 추격'],
 ['경보병',[4,4],'적은 인원으로 거점 확보'],['화력 강화',[0,5],'보병과 화력지원 합동'],
 ['기갑 돌파',[1,1],'전차 집중 · 장비 부담 큼'],['요새 방어',[0,0],'두 보병여단 · 방어 지속'],
 ['기동 예비',[3,4],'경보병과 기계화 혼성'],['포격 지원',[2,5],'야포 집중 · 보병 엄호 필요']
]
export const corpsPlans=[
 ['전선 방어',[0,3],'지속 방어 · 보병과 포병 중심'],
 ['기동 돌파',[1,1],'기갑 집중 · 장비 수요 높음'],
 ['신속 대응',[2,1],'경보병과 기계화 전력 혼성'],
 ['화력 집중',[3,3],'화력지원과 보병 합동']
]
export const plans=[templates.map(([n,,,,d],i)=>[n,[i],d]),divisionPlans,corpsPlans]
export function estimate(level,index){
 const plan=plans[level]?.[index]
 if(!plan||!Number.isInteger(level)||!Number.isInteger(index))throw Error('편제 선택을 확인하세요.')
 const groups=level===2?plan[1].map(i=>divisionPlans[i][1]):[plan[1]]
 const need=groups.flat().reduce((n,i)=>n+sum(templates[i][1]),0)
 return {groups,need,cost:Math.ceil(need/5),name:plan[0]+['여단','사단','군단'][level]}
}
export function concept(units){
 const types=units.map(u=>u.type)
 if(!types.length)return '재편 대기'
 const signature=types.slice().sort().join(',')
 const matching=corpsPlans.find((_,i)=>estimate(2,i).groups.flat().sort().join(',')===signature)
 if(matching)return matching[0]
 if(types.filter(i=>i===1||i===3).length>=types.length/2)return '기동 돌파'
 if(types.filter(i=>i===5||i===2).length>=types.length/2)return '화력 집중'
 if(types.includes(4))return '신속 대응'
 return '전선 방어'
}
export const callsigns=[
 '왕관 해협 수호자 백사자 창기병 철벽 북극성 참나무',
 '센강 라인 수호자 삼색기 알프스 로렌 청동방패 루아르',
 '독수리 흑림 수호자 엘베 강철방패 다뉴브 북풍 발트',
 '볼가 백야 수호자 우랄 드네프르 북풍 설원 여명',
 '태양 이베리아 수호자 카스티야 나바라 황금방패 에브로 산맥',
 '늑대 알프스 수호자 티베르 사보이 아드리아 청동창 베네토'
].map(row=>row.split(' '))
export const title=(player,f)=>fronts[f]+' · '+callsigns[player][f]

// Region numbers refer to command posts, never indexes in the growing staff list.
export const mandate=()=>({attack:1,relief:1,recall:true,liability:1,until:0,losses:0})
export const unassigned=c=>field(c).filter(f=>c.theaters[f].region===-1)
export const excess=(c,f)=>unassigned(c).slice(2).includes(f)
export const subordinate=(c,r)=>field(c).filter(f=>c.theaters[f].region===r)
export const regional=(c,f)=>c.theaters[f].region<0?null:leader(c,3,c.theaters[f].region)
export const detached=u=>u.division===independent||u.free
export const demand=(c,u)=>(detached(u)?1.2:1)*(excess(c,u.front)?1.25:1)
export const profile=h=>{
 const routes=['육군사관학교','전시 임관','지역 방위대','참모대학','기병학교','포병학교','공병대','철도수송대']
 const service=['산악 초소 지휘','항만 경비','야전 보급','기동훈련 교관','요새 수비','참모부 작전과','국경 정찰','동원 계획','후위대 지휘','예비대 훈련','합동 화력 훈련']
 const source=h.id*37+h.specialty*19+h.trait*11
 return {ambition:(source*71+13)%101,career:routes[source%routes.length]+' 출신 · '+service[(source*7+h.id)%service.length]}
}
