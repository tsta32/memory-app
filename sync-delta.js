(function(root){
'use strict';
const marker='__memorySyncSnapshotV1';
const cardKey='srs_cards_v2';
const chunkSize=16384;
const bucketCount=64;
const deviceHeader='X-Memory-Device';
const generationHeader='X-Memory-Generation';

function entity(card){
  return card.userCardKey||'id:'+typeof card.id+':'+card.id;
}
function bucket(key){
  let hash=2166136261;
  for(let i=0;i<key.length;i++)hash=Math.imul(hash^key.charCodeAt(i),16777619);
  return (hash>>>0)%bucketCount;
}
async function digest(bytes){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
    byte=>byte.toString(16).padStart(2,'0')).join('');
}
async function readGroup(hashes,read){
  const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  const blocks=await Promise.all(hashes.map(async hash=>{
    const bytes=await read(hash);
    if(await digest(bytes)!==hash)throw Error('Delta block mismatch');
    return bytes;
  }));
  return blocks.map(bytes=>decoder.decode(bytes,{stream:true})).join('')+decoder.decode();
}
const headKey=head=>head.id;
async function pack(data,previous={},read){
  const groups=new Map(Object.entries(data).filter(([key])=>key!==cardKey&&key!==marker));
  const cards=JSON.parse(data[cardKey]);
  const {cards:rows,compactEdits,...rest}=cards;
  if(!Array.isArray(rows)||!compactEdits||Object.hasOwn(cards,'editHistory'))throw Error('Invalid delta cards');
  const {heads,...editMeta}=compactEdits;
  groups.set('card-meta',JSON.stringify({rest,editMeta,cardOrder:rows.map(entity),headOrder:heads.map(head=>head.id)}));
  const bins=new Map();
  for(const [kind,items,keyOf] of [['cards',rows,entity],['heads',heads,head=>head.entity]]){
    for(const item of items){
      const key=kind+'-'+bucket(keyOf(item));
      if(!bins.has(key))bins.set(key,[]);
      bins.get(key).push(item);
    }
  }
  const known=new Set(Object.values(previous).flat()),blocks=new Map(),refs={};
  await Promise.all(Array.from(bins,async ([key,items])=>{
    const value=JSON.stringify(items);
    if(read&&previous[key]){
      const base=await readGroup(previous[key],read);
      if(base===value){
        refs[key]=previous[key];
        return;
      }
      const keyOf=key.startsWith('cards-')?entity:headKey;
      const before=new Map(JSON.parse(base).map(item=>[keyOf(item),JSON.stringify(item)]));
      const changed=[];
      for(const item of items){
        const id=keyOf(item);
        if(before.get(id)!==JSON.stringify(item))changed.push([id,item]);
        before.delete(id);
      }
      for(const id of before.keys())changed.push([id,null]);
      const overlay=JSON.stringify(changed);
      if(changed.length<=8&&overlay.length<value.length){
        refs[key]=previous[key];
        groups.set('overlay-'+key,overlay);
        return;
      }
    }
    groups.set(key,value);
  }));
  const encoder=new TextEncoder();
  await Promise.all(Array.from(groups,async ([key,value])=>{
    const bytes=encoder.encode(value);
    const pieces=[];
    for(let i=0;i<bytes.length;i+=chunkSize)pieces.push(bytes.subarray(i,i+chunkSize));
    refs[key]=await Promise.all(pieces.map(async piece=>{
      const hash=await digest(piece);
      if(!known.has(hash))blocks.set(hash,piece);
      return hash;
    }));
  }));
  return {refs:Object.fromEntries(Object.entries(refs).sort()),blocks};
}
async function unpack(refs,read,keys){
  const groups={};
  await Promise.all(Object.entries(refs).map(async ([key,hashes])=>{
    groups[key]=await readGroup(hashes,read);
  }));
  if(Object.keys(groups).some(key=>key.startsWith('overlay-')&&!Object.hasOwn(groups,key.slice(8))))throw Error('Missing delta overlay base');
  const {rest,editMeta,cardOrder,headOrder}=JSON.parse(groups['card-meta']);
  function materialize(kind,order,keyOf){
    const items=Object.keys(groups).filter(key=>key.startsWith(kind+'-'))
      .flatMap(key=>{
        const bucket=JSON.parse(groups[key]);
        const overlay=groups['overlay-'+key];
        if(!overlay)return bucket;
        const result=new Map(bucket.map(item=>[keyOf(item),item]));
        for(const [id,row] of JSON.parse(overlay)){
          if(row===null)result.delete(id);
          else if(keyOf(row)!==id)throw Error('Invalid delta overlay identity');
          else result.set(id,row);
        }
        return [...result.values()];
      });
    const byKey=new Map(items.map(item=>[keyOf(item),item]));
    if(items.length!==order.length||byKey.size!==items.length||new Set(order).size!==order.length||
      order.some(key=>!byKey.has(key)))throw Error('Invalid delta order');
    return order.map(key=>byKey.get(key));
  }
  const cards=materialize('cards',cardOrder,entity),heads=materialize('heads',headOrder,head=>head.id);
  const data=Object.fromEntries(keys.filter(key=>key!==cardKey).map(key=>{
    if(typeof groups[key]!=='string')throw Error('Missing delta storage key');
    return [key,groups[key]];
  }));
  data[cardKey]=JSON.stringify({...rest,cards,compactEdits:{...editMeta,heads}});
  data[marker]={version:1,keys:keys.slice().sort()};
  return data;
}

function transport(base,code,device,keys,fetcher=fetch,options={}){
  const retry=typeof module==='object'&&module.exports?require('./sync-retry'):root.MemorySyncRetry;
  const disk=options.cache;
  const blocks=new Map();
  async function call(path,body,generation,shouldContinue=()=>true){
    const operation=body?'write':'read';
    options.gate?.check(operation);
    if(path==='delta/commit'&&options.gate){
      try{options.gate.reserveCommit();}
      catch(error){
        if(!error.pacing)throw error;
        await new Promise(resolve=>setTimeout(resolve,Math.max(0,error.retryAt-Date.now())));
        if(!shouldContinue())throw Error('Delta save deferred');
        options.gate.reserveCommit();
      }
    }
    const headers={Authorization:'Bearer '+code};
    if(device)headers[deviceHeader]=device;
    if(generation)headers[generationHeader]=generation;
    if(body&&typeof body==='string')headers['Content-Type']='application/json';
    let response;
    try{
      response=await fetcher(new URL(path,base),{method:'POST',body,headers,redirect:'error',signal:AbortSignal.timeout(25000)});
    }finally{
      if(path==='delta/commit')options.gate?.finishCommit();
    }
    if(!response.ok){
      const error=retry.fromResponse(response,operation);
      options.gate?.remember(error);
      throw error;
    }
    return response;
  }
  function read(hash){
    if(!blocks.has(hash)){
      const value=(async ()=>{
        const cached=await disk?.get(hash);
        if(cached&&await digest(cached)===hash)return cached;
        const response=await call('delta/read/'+hash);
        const bytes=new Uint8Array(await response.arrayBuffer());
        if(await digest(bytes)!==hash)throw Error('Delta block mismatch');
        await disk?.put(hash,bytes);
        return bytes;
      })();
      blocks.set(hash,value);
      value.catch(()=>blocks.delete(hash));
      if(blocks.size>1024)blocks.delete(blocks.keys().next().value);
    }
    return blocks.get(hash);
  }
  let lastRefs;
  async function resolve(result){
    const sources=new Map();
    for(const slot of result.slots){
      const refs=slot.refs;
      const data=await unpack(refs,read,keys);
      sources.set(slot.slot,refs);
      delete slot.refs;
      slot.data=data;
    }
    const refs=JSON.stringify([...sources.values()]);
    if(disk&&refs!==lastRefs){
      lastRefs=refs;
      await disk.trim?.(new Set([...sources.values()].flatMap(index=>Object.values(index).flat())));
    }
    return {result,sources};
  }
  async function write(slot,generation,previous,shouldContinue=()=>true){
    const {data,...manifest}=slot;
    const {refs,blocks:pending}=await pack(data,previous,read);
    const entries=Array.from(pending);
    for(let i=0;i<entries.length;i+=8){
      if(!shouldContinue())throw Error('Delta save deferred');
      await Promise.all(entries.slice(i,i+8).map(async ([hash,bytes])=>{
        await call('delta/block/'+hash,bytes,generation);
        blocks.set(hash,Promise.resolve(bytes));
        await disk?.put(hash,bytes);
      }));
    }
    if(!shouldContinue())throw Error('Delta save deferred');
    await call('delta/commit',JSON.stringify({...manifest,refs}),generation,shouldContinue);
  }
  return {resolve,write};
}
function browserCache(storage,origin){
  const connection=Promise.resolve().then(()=>storage.open('memory-delta-blocks-v1')).catch(()=>null);
  const url=hash=>new URL('/__memory_delta_cache__/'+hash,origin).href;
  return {
    async get(hash){
      try{
        const result=await (await connection)?.match(url(hash));
        return result?new Uint8Array(await result.arrayBuffer()):null;
      }catch{return null;}
    },
    async put(hash,bytes){
      try{await (await connection)?.put(url(hash),new Response(bytes));}catch{/* The remote hash remains authoritative. */}
    },
    async trim(refs){
      try{
        const cache=await connection;
        if(!cache)return;
        const entries=await cache.keys();
        if(entries.length>512)await Promise.all(entries.filter(request=>!refs.has(request.url.split('/').at(-1)))
          .map(request=>cache.delete(request)));
      }catch{/* Cache cleanup can wait until the next successful read. */}
    }
  };
}
const api={pack,unpack,transport,digest,browserCache};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.MemorySyncDelta=api;
})(typeof window==='undefined'?globalThis:window);
