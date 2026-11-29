(function(root, factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.MemoryStorageCapacity=api;
})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const encoder=new TextEncoder();
  const bytes=text=>encoder.encode(text).byteLength;
  const legacyChars=1_000_000;
  const estimatedLocalBytes=5*1024*1024;
  function limits(headers){
    const chars=Number(headers?.get('X-Memory-Sync-Max-Chars'));
    const maxBytes=Number(headers?.get('X-Memory-Sync-Max-Bytes'));
    const advertised=Number.isSafeInteger(chars)&&chars>0;
    return {chars:advertised?chars:legacyChars,
      bytes:advertised&&Number.isSafeInteger(maxBytes)&&maxBytes>0?maxBytes:null,advertised};
  }
  function snapshot(data,keys){
    const raw=JSON.stringify(data);
    const total=bytes(raw);
    const entries=keys.map(key=>{
      const value=data[key];
      if(typeof value!=='string')return {key,bytes:null,share:0};
      const encoded=bytes(JSON.stringify(key))+1+bytes(JSON.stringify(value));
      return {key,bytes:bytes(value),share:encoded/total};
    });
    return {chars:raw.length,bytes:total,entries};
  }
  function local(storage){
    let chars=0;
    for(let i=0;i<storage.length;i++){
      const key=storage.key(i);
      if(key!==null)chars+=key.length+(storage.getItem(key)||'').length;
    }
    const used=chars*2;
    return {bytes:used,remaining:Math.max(0,estimatedLocalBytes-used),ratio:used/estimatedLocalBytes};
  }
  const utilization=(data,limit)=>Math.max(data.chars/limit.chars,limit.bytes?data.bytes/limit.bytes:0);
  const warning=ratio=>ratio>=0.9?'경고':ratio>=0.8?'주의':'';
  return {limits,snapshot,local,utilization,warning,estimatedLocalBytes};
});
