// Replay in Seoul/Tokyo calendar days. All money is integer tenths of C.
// Keep v1 rules stable: changing prices retroactively would reprice old purchases.
(function(root){
'use strict';
const prices=[0,50,100,150,250,400,600,900,1300,1800,2500];
const rents=[0,1,3,5,10,15,20,30,40,50,70];
const day=(ms=Date.now())=>Math.floor((ms+32400000)/86400000);
const value=n=>(n/10).toLocaleString('ko-KR',{maximumFractionDigits:1})+' C';
const top=stack=>stack[stack.length-1]||0;
const fee=s=>s.gear.reduce((n,stack)=>n+rents[top(stack)],0);
const count=(s,tier)=>s.gear.filter(stack=>stack.includes(tier)).length;
const country={
  ja:['야요이 어촌','고대 도성','가마쿠라','성하마을','화승총 시대','메이지 철도','항구 도시','기갑 시대','고도 성장기','현대 도쿄'],
  en:['개척지','식민지 마을','독립 시대','서부 개척','남북전쟁','산업 도시','기계화 시대','기갑 시대','냉전 시대','현대 뉴욕']
};
function collect(data,lang,today){
  const days=new Map(), prefix='civ1:'+lang+':';
  for(const key of Object.keys(data)){
    if(!key.startsWith(prefix))continue;
    const d=Number(key.split(':')[2]),n=data[key];
    if(Number.isInteger(d)&&d>=20000&&d<=today&&Number.isSafeInteger(n)&&n>=0&&n<=1000000)
      days.set(d,(days.get(d)||0)+n);
  }
  return days;
}
function settle(s){
  // Retain paid slots; a fallback starts accruing rent on the next day.
  const bills=s.gear.map((stack,i)=>({i,cost:rents[top(stack)]})).sort((a,b)=>b.cost-a.cost);
  let due=fee(s);
  for(const {i,cost} of bills){
    if(due<=s.cash)break;
    due-=cost;
    s.log.push((1+Math.floor(i/3))+'번 '+s.gear[i].pop()+'단계 '+slots[i%3]+' 반납');
  }
  s.cash-=due;
  if(due)s.log.push('임대료 −'+value(due));
  while(s.level>1&&!count(s,s.level)&&!count(s,s.level-1))s.level--;
}
const slots=['군복','개인화기','지원장비'];
function shop(s,d){
  const tier=s.level;
  for(let who=0;who<s.party;who++){
    const choices=[0,1,2].map(i=>3*who+i).filter(i=>top(s.gear[i])<tier);
    if(!choices.length)continue;
    // Stateless draw so that replicas and backup restores agree.
    const index=choices[(Math.imul(d+who*13+tier*89,2654435761)>>>0)%choices.length];
    const reserve=fee(s)-rents[top(s.gear[index])]+rents[tier];
    if(s.cash<prices[tier]+reserve)continue;
    s.cash-=prices[tier];
    s.gear[index].push(tier);
    s.catalog.add(tier+':'+index);
    s.log.push((who+1)+'번 '+slots[index]+' 구매 −'+value(prices[tier]));
  }
  if(tier<10&&count(s,tier)===9){
    s.level++;
    s.high=Math.max(s.high,s.level);
    s.log.push(country[s.lang][s.level-1]+' 진입');
  }
}
function replay(data,lang,today=day()){
  const days=collect(data,lang,today);
  const s={lang,level:1,high:1,streak:0,party:0,cash:0,gear:Array.from({length:9},()=>[]),
    catalog:new Set(),log:[],total:0,answers:0,income:0};
  let first=today;
  for(const d of days.keys())first=Math.min(first,d);
  for(let d=first;d<=today;d++){
    const here=days.has(d);
    if(here)s.log=[];
    settle(s);
    s.streak=here?s.streak+1:0;
    if(!here){s.party=Math.max(0,s.party-1);continue;}
    s.answers=days.get(d);
    if(s.answers)s.party=Math.min(3,s.party+1);
    shop(s,d);
    s.income=s.answers*s.party*(s.streak>=3?11:10);
    s.cash+=s.income;
    s.total+=s.answers;
  }
  s.week=0;
  for(let i=0;i<7;i++)s.week+=days.get(today-i)||0;
  s.strength=[1,50,100,200,350].filter(n=>s.week>=n).length*2;
  s.name=country[lang][s.level-1];
  s.fee=fee(s);s.progress=count(s,s.level);
  return s;
}
const api={day,collect,replay,prices,rents,country,top,value,slots};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.MemoryCivilization=api;
})(globalThis);
