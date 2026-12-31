// Daily study totals. Keep the existing key format and app bridge for sync compatibility.
(function(root){
'use strict';
const day=(ms=Date.now())=>Math.floor((ms+32400000)/86400000);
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
const api={day,collect};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.MemoryCivilization=api;
})(globalThis);
