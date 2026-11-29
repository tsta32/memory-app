(function(root, factory){
  const api = factory();
  if(typeof module === 'object' && module.exports) module.exports = api;
  else root.MemoryErrorSummary = api;
})(typeof window === 'undefined' ? globalThis : window, function(){
  'use strict';
  const key = 'srs_error_history_v1';
  const groupId = (cardId, type) => JSON.stringify([cardId, type]);
  const minDate = (a,b) => a && b ? Math.min(a,b) : a || b || 0;
  const natural = n => Number.isSafeInteger(n) && n >= 0;
  const hash = /^[a-f0-9]{64}$/;
  const replicaId = /^[a-f0-9-]{36}$/;
  const ordered = object => Object.fromEntries(Object.entries(object).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0));

  function legacy(raw){
    const data = raw === null || raw === undefined ? [] : JSON.parse(raw);
    const records = Array.isArray(data) ? data : data?.version !== 2 && data?.records;
    if(!Array.isArray(records)) throw Error('Invalid legacy error history');
    return records;
  }

  function statistics(records){
    const types = new Map();
    let occurrences = 0;
    for(const row of records){
      if(!row || typeof row.errorType !== 'string' || !natural(row.count ?? 0) ||
         (row.occurrences !== undefined && !Array.isArray(row.occurrences))) throw Error('Invalid legacy error group');
      const n = row.occurrences?.length || 0;
      occurrences += n;
      const totals = types.get(row.errorType) || {count:0,occurrences:0};
      totals.count += row.count ?? 0;
      totals.occurrences += n;
      types.set(row.errorType,totals);
    }
    return {groups:records.length,occurrences,types:ordered(Object.fromEntries(types))};
  }

  function baseline(raw, sourceHash){
    if(!hash.test(sourceHash)) throw Error('Invalid source hash');
    const records = legacy(raw);
    statistics(records);
    const groups = new Map();
    for(const row of records){
      if(!Number.isSafeInteger(row.cardId) || row.cardId <= 0 ||
         !natural(row.firstAt ?? 0) || !natural(row.lastAt ?? 0)) throw Error('Invalid legacy group identity');
      const id = groupId(row.cardId,row.errorType);
      if(groups.has(id)) throw Error('Ambiguous legacy groups require review');
      groups.set(id,{cardId:row.cardId,errorType:row.errorType,base:row.count ?? 0,
        firstAt:row.firstAt ?? 0,lastAt:row.lastAt ?? 0,replicas:{}});
    }
    return {version:2,baseline:sourceHash,groups:ordered(Object.fromEntries(groups))};
  }

  function parse(raw){
    const state = JSON.parse(raw);
    if(state?.version !== 2) return null;
    if(!hash.test(state.baseline) || !state.groups || Array.isArray(state.groups) ||
        typeof state.groups !== 'object') throw Error('Invalid error summary');
    for(const [id,row] of Object.entries(state.groups)){
      if(!row || !Number.isSafeInteger(row.cardId) || row.cardId <= 0 || typeof row.errorType !== 'string' ||
         id !== groupId(row.cardId,row.errorType) || !natural(row.base) || !natural(row.firstAt) ||
         !natural(row.lastAt) || !row.replicas || Array.isArray(row.replicas) || typeof row.replicas !== 'object' ||
         Object.entries(row.replicas).some(([replica,count])=>!replicaId.test(replica)||!natural(count))) {
        throw Error('Invalid error summary group');
      }
    }
    return state;
  }

  function isSummary(raw){
    return typeof raw === 'string' && raw.startsWith('{"version":2,');
  }

  function string(state){
    const groups = Object.entries(ordered(state.groups)).map(([id,row])=>[id,{
      cardId:row.cardId,errorType:row.errorType,base:row.base,firstAt:row.firstAt,lastAt:row.lastAt,
      replicas:ordered(row.replicas)
    }]);
    return JSON.stringify({version:2,baseline:state.baseline,groups:Object.fromEntries(groups)});
  }

  function increment(state, cardId, types, at, replica){
    if(!replicaId.test(replica) || !Number.isSafeInteger(cardId) || cardId <= 0 || !natural(at)) throw Error('Invalid increment');
    for(const type of new Set(types)){
      const id = groupId(cardId,type);
      const row = state.groups[id] ||= {cardId,errorType:type,base:0,firstAt:0,lastAt:0,replicas:{}};
      row.replicas[replica] = (row.replicas[replica] || 0) + 1;
      row.firstAt = minDate(row.firstAt,at);
      row.lastAt = Math.max(row.lastAt,at);
    }
    return string(state);
  }

  function counts(state){
    return Object.values(state.groups).map(({cardId,errorType,base,firstAt,lastAt,replicas})=>({
      cardId,errorType,firstAt,lastAt,count:base+Object.values(replicas).reduce((a,b)=>a+b,0)
    }));
  }

  function merge(left,right){
    if(left === right) return left;
    if(!left || !right) return left || right;
    const a = parse(left), b = parse(right);
    if(!a || !b || a.baseline !== b.baseline) throw Error('Error history versions or baselines differ');
    for(const [key,row] of Object.entries(b.groups)){
      const previous = a.groups[key];
      if(!previous){
        if(row.base) throw Error('Missing baseline group');
        a.groups[key]=row;
        continue;
      }
      if(previous.base !== row.base) throw Error('Baseline counts differ');
      for(const [replica,count] of Object.entries(row.replicas)){
        previous.replicas[replica]=Math.max(previous.replicas[replica]||0,count);
      }
      previous.replicas=ordered(previous.replicas);
      previous.firstAt=minDate(previous.firstAt,row.firstAt);
      previous.lastAt=Math.max(previous.lastAt,row.lastAt);
    }
    for(const [key,row] of Object.entries(a.groups)){
      if(row.base && !Object.hasOwn(b.groups,key)) throw Error('Missing baseline group');
    }
    return string(a);
  }

  async function digest(raw){
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  }

  return {key,groupId,legacy,statistics,baseline,parse,isSummary,string,increment,counts,merge,digest};
});
