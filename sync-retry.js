(function(root){
'use strict';
const day=86400000;
const storageKey='memory_sync_limits_v1';
function fromResponse(response,operation){
  const label=response.headers.get('X-Memory-KV-Limit');
  const raw=response.headers.get('Retry-After');
  const seconds=raw&&/^\d+$/.test(raw)?Number(raw):null;
  const retryAt=seconds!==null?Date.now()+seconds*1000:raw?Date.parse(raw):0;
  return Object.assign(Error('Sync request failed (HTTP '+response.status+')'),{
    operation:/^(read|write)-(daily|throttled)$/.test(label)?label.split('-')[0]:operation,
    daily:/^(read|write)-daily$/.test(label),
    throttled:response.status===429,
    retryAt:Number.isFinite(retryAt)?retryAt:0,
    capacityFailed:response.status===413
  });
}
function gate(storage,now=()=>Date.now()){
  let memory={};
  function state(){
    let persisted={};
    try{persisted=JSON.parse(storage.getItem(storageKey))||{};}catch{/* Keep the current tab's deadline. */}
    return Object.fromEntries(['read','write','commit'].map(key=>[key,Math.max(persisted[key]||0,memory[key]||0)]));
  }
  function save(changes){
    memory={...state(),...changes};
    try{storage.setItem(storageKey,JSON.stringify(memory));}catch{/* Local storage itself may be full. */}
  }
  function until(operation){
    const values=state();
    return Math.max(values.read||0,operation==='write'?(values.write||0):0);
  }
  function remember(error){
    if(error.waiting||(!error.daily&&!error.throttled&&!error.retryAt))return;
    const op=error.operation==='write'?'write':'read';
    const time=now();
    const deadline=error.daily?(Math.floor(time/day)+1)*day+1000:time+5000;
    save({[op]:Math.max(state()[op]||0,deadline,error.retryAt||0)});
  }
  function check(operation){
    const retryAt=until(operation);
    if(retryAt>now())throw Object.assign(Error('Sync quota wait'),{waiting:true,retryAt,operation});
  }
  function reserveCommit(){
    check('write');
    const retryAt=state().commit||0;
    if(retryAt>now())throw Object.assign(Error('Sync commit wait'),{waiting:true,pacing:true,retryAt,operation:'write'});
    save({commit:now()+1250});
  }
  function finishCommit(){save({commit:Math.max(state().commit||0,now()+1250)});}
  return {until,check,remember,reserveCommit,finishCommit};
}
const api={fromResponse,gate};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.MemorySyncRetry=api;
})(typeof window==='undefined'?globalThis:window);
