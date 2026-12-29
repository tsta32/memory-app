(function(){
'use strict';
var API='https://toeic-cloud-sync.tsta32.workers.dev/';
var CODE_KEY='memory_sync_code_v1';
var DIRTY_KEY='memory_sync_dirty_v1',STATUS_KEY='memory_sync_status_v1';
function readLocal(key,fallback){try{return JSON.parse(localStorage.getItem(key))||fallback;}catch(e){return fallback;}}
var COMPACT_STATE='memory_compact_sync_v2',DEVICE_KEY='memory_edit_device_v1';
var compactState=readLocal(COMPACT_STATE,null);
var dirtyKeys=new Set(readLocal(compactState?'compact:'+compactState.generation+':'+DIRTY_KEY:DIRTY_KEY,[])),retryDelay=2000,pulling=false;
var syncStatus=readLocal(STATUS_KEY,{});
function showSyncStatus(){
  var node=document.getElementById('memory-sync-status');
  if(!node)return;
  var labels={pending:'저장 대기',ok:'동기화 성공',error:'동기화 실패 · 재시도 대기'};
  node.textContent=(labels[syncStatus.result]||'아직 동기화하지 않음')+
    (syncStatus.lastSuccessAt?' · 마지막 성공 '+new Date(syncStatus.lastSuccessAt).toLocaleString():'')+
    (syncLimits.until('write')>Date.now()?' · 다음 시도 '+new Date(syncLimits.until('write')).toLocaleString():'')+
    (syncStatus.capacityFailed?' · Worker 용량 한도로 저장하지 못했습니다.':'')+
    (syncStatus.result==='error'&&syncStatus.lastAttemptAt?' · 실패 시각 '+new Date(syncStatus.lastAttemptAt).toLocaleString():'');
}
function setSyncStatus(result){
  syncStatus.result=result;
  syncStatus.lastAttemptAt=new Date().toISOString();
  if(result==='ok'){syncStatus.lastSuccessAt=syncStatus.lastAttemptAt;delete syncStatus.capacityFailed;}
  try{localStorage.setItem(STATUS_KEY,JSON.stringify(syncStatus));}catch(e){}
  showSyncStatus();
}
function saveDirtyKeys(){try{localStorage.setItem(DIRTY_KEY,JSON.stringify(Array.from(dirtyKeys)));}catch(e){}}
var SNAPSHOT_META_KEY='__memorySyncSnapshotV1';
var DATA_KEYS=window.SyncIntegrity.keys;
var applyingRemote=false, localDirty=dirtyKeys.size>0, pushTimer=null, lastSnapshot='',syncWriteQueue=Promise.resolve();
var syncCode=localStorage.getItem(CODE_KEY)||'';
var syncLimits=window.MemorySyncRetry.gate(localStorage);

function validCode(v){return /^[A-Za-z0-9_-]{12,80}$/.test(v);}
function snapshot(){var d={};DATA_KEYS.forEach(function(k){var v=localStorage.getItem(k);if(v!==null)d[k]=v;});return d;}
function snapshotData(d){var out={};DATA_KEYS.forEach(function(k){if(Object.prototype.hasOwnProperty.call(d||{},k))out[k]=d[k];});return out;}
function completeSnapshot(d){
  var meta=d&&d[SNAPSHOT_META_KEY],expected=DATA_KEYS.slice().sort();
  if(!meta||meta.version!==1||!Array.isArray(meta.keys)||meta.keys.length!==expected.length)return false;
  var keys=meta.keys.slice().sort();return expected.every(function(k,i){return keys[i]===k;});
}
function snapshotPayload(d){var out=snapshotData(d);out[SNAPSHOT_META_KEY]={version:1,keys:DATA_KEYS.slice().sort()};return out;}
function signature(d){return JSON.stringify(snapshotData(d));}
function hasData(d){return Object.keys(snapshotData(d)).length>0;}
var merger=window.MemorySyncMerge.create(DATA_KEYS,window.CardOverrides,window.BusinessPriority.items,window.BusinessContexts.isDefault);
var mergeSnapshots=merger.mergeSnapshots;
function syncDevice(){
  var device=localStorage.getItem(DEVICE_KEY);
  if(!device){device=crypto.randomUUID();localStorage.setItem(DEVICE_KEY,device);}
  return device;
}
function persistCompact(value){
  localStorage.setItem(COMPACT_STATE,JSON.stringify(value));
  compactState=value;
}
async function verifyLegacy(profile){
  var local=snapshot();
  if(!hasData(local))return;
  if(dirtyKeys.size)throw Error('Pending changes need a migration backup');
  var canonical=window.SyncIntegrity.inspect(local).canonical;
  var bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical));
  var digest=Array.from(new Uint8Array(bytes),function(byte){return byte.toString(16).padStart(2,'0');}).join('');
  if(digest!==profile.legacySha256||signature(snapshot())!==signature(local))throw Error('Local data differs from migration backup');
}
function currentRevisions(slots){
  var revisions={};
  DATA_KEYS.forEach(function(key){
    var a=slots[0].revisions[key],b=slots[1].revisions[key];
    var latest=!a?b:!b||a[0]>b[0]||a[0]===b[0]&&a[1]>b[1]?a:b;
    if(latest)revisions[key]=latest;
  });
  return revisions;
}
var deltaTransport=null,deltaCode=null;
function deltaClient(device){
  if(device)return window.MemorySyncDelta.transport(API,syncCode,device,DATA_KEYS,fetch,{gate:syncLimits});
  if(deltaCode!==syncCode){
    deltaCode=syncCode;
    deltaTransport=window.MemorySyncDelta.transport(API,syncCode,syncDevice(),DATA_KEYS,fetch,{
      gate:syncLimits,cache:window.MemorySyncDelta.browserCache(window.caches,window.location.origin)
    });
  }
  return deltaTransport;
}
async function request(action,data,observeHeaders,transfer){
  assertLive();
  var payload={action:action,code:syncCode},url=API,headers={'Content-Type':'application/json'};
  if(data?.compactWrite){
    url=new URL('compact/write',API).href;
    headers.Authorization='Bearer '+syncCode;
    headers['X-Memory-Device']=syncDevice();
    headers['X-Memory-Generation']=data.generation;
    payload=data.compactWrite;
  }else if(action==='get'){
    url=new URL('compact',API).href;
    if(transfer)payload.device=transfer.device;
    else if(compactState||localStorage.getItem(DEVICE_KEY))payload.device=syncDevice();
  }else if(action==='set')payload.data=data;
  var direction=action==='get'?'read':'write';
  syncLimits.check(direction);
  var r=await fetch(url,{method:'POST',headers:headers,body:JSON.stringify(payload),redirect:'error',
    signal:AbortSignal.timeout?AbortSignal.timeout(20000):undefined});
  if(action==='set'&&r.status===413)throw Object.assign(Error('Worker 저장 한도를 초과했습니다.'),{capacityFailed:true});
  if(observeHeaders)observeHeaders(r.headers);
  if(!r.ok){
    var error=window.MemorySyncRetry.fromResponse(r,direction);
    syncLimits.remember(error);
    throw error;
  }
  var result=await r.json();
  if(result.error)throw Error(result.error);
  if(action==='get'){
    if(!result.profile){
      if(compactState||JSON.parse(localStorage.getItem('srs_cards_v2')||'null')?.compactEdits)throw Error('Compact profile unavailable');
      return result;
    }
    var profile=result.profile,slots=result.slots,deltaSources=null;
    if(profile.slot===-1&&!compactState&&!transfer)throw Object.assign(Error('Unregistered installation'),{unregistered:profile.generation});
    if(result.delta&&profile.slot>=0){
      var resolved=await deltaClient(transfer?.device).resolve(result);
      deltaSources=resolved.sources;
    }
    if(profile.slot<0||!Array.isArray(slots)||slots.length!==2||
      slots.some(function(slot,index){return slot.slot!==index||!Number.isSafeInteger(slot.sequence)||
        JSON.parse(slot.data.srs_cards_v2).compactEdits?.generation!==profile.generation;}))throw Error('Invalid compact profile');
    var state=readLocal(COMPACT_STATE,null);
    if(state&&(state.generation!==profile.generation||state.slot!==profile.slot))throw Error('Compact device changed');
    if(state&&slots.some(function(slot,index){return slot.sequence<(state.seen[index]||0);}))throw Error('Waiting for current KV revision');
    if(!state&&!transfer)await verifyLegacy(profile);
    var revisions=currentRevisions(slots);
    var own=slots[profile.slot];
    return {data:merger.compactSnapshots(slots),compact:{profile:profile,slots:slots,revisions:revisions,deltaSources:deltaSources,proposalInbox:result.proposalInbox===true,
      state:state||{generation:profile.generation,slot:profile.slot,sequence:own.sequence,seen:[0,0],revisions:{}}}};
  }
  return result;
}
async function writeCompact(current,local,changedKeys,shouldContinue){
  var info=current.compact,state=info.state,own=info.slots[state.slot];
  if(!compactState||JSON.parse(local.srs_cards_v2||'null')?.compactEdits?.generation!==state.generation){
    throw Error('Reload to complete compact migration');
  }
  if(!changedKeys.size)return;
  window.MemorySyncMerge.verifyWordJournal(JSON.parse(local.srs_settings_v1||'{}'),
    JSON.parse(current.data.srs_settings_v1||'{}'));
  if(info.deltaSources&&state.sequence===own.sequence&&
    window.SyncIntegrity.inspect(own.data).canonical===window.SyncIntegrity.inspect(local).canonical){
    var confirmed=info.slots.map(function(slot){return slot.sequence;});
    persistCompact(Object.assign({},state,{seen:confirmed,revisions:own.revisions}));
    return;
  }
  var revisions=Object.assign({},state.revisions);
  var revision=Math.max(0,...Object.values(info.revisions).concat(Object.values(revisions)).map(function(v){return v[0];}))+1;
  changedKeys.forEach(function(key){revisions[key]=[revision,state.slot];});
  var sequence=Math.max(state.sequence,own.sequence)+1;
  // Reserve the sequence before sending, including requests whose response is lost.
  persistCompact(Object.assign({},state,{sequence:sequence}));
  var payload={slot:state.slot,sequence:sequence,revisions:revisions,data:snapshotPayload(local)};
  assertLive();
  if(info.deltaSources)await deltaClient().write(payload,state.generation,info.deltaSources.get(state.slot),function(){return !retired()&&(shouldContinue?shouldContinue():!studyProtected());});
  else await request('set',{generation:state.generation,compactWrite:payload});
  var seen=info.slots.map(function(slot){return slot.sequence;});seen[state.slot]=sequence;
  persistCompact(Object.assign({},compactState,{revisions:revisions,seen:seen}));
}
async function addUploadEvidence(data){
  try{
    var canonical=window.SyncIntegrity.inspect(data).canonical;
    var digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical));
    data[SNAPSHOT_META_KEY].uploadEvidence={version:1,scope:'worker-stored-snapshot',
      clientUploadAt:new Date().toISOString(),
      snapshotSha256:Array.from(new Uint8Array(digest),function(byte){return byte.toString(16).padStart(2,'0');}).join('')};
  }catch(e){/* Evidence is optional for older or incomplete profiles. */}
}
function enqueueSyncWrite(){
  async function write(){
    syncLimits.check('write');
    var local=snapshot(),localSignature=signature(local),changedKeys=new Set(dirtyKeys);
    for(var attempt=0;attempt<3;attempt++){
      var received=await request('get');
      if(received.compact){
        if(studyProtected())return {ok:true,dirty:true,deferred:true};
        await writeCompact(received,local,changedKeys);
        lastSnapshot='';localDirty=signature(snapshot())!==localSignature;
        if(!localDirty){dirtyKeys.clear();saveDirtyKeys();setSyncStatus('ok');}
        retryDelay=2000;
        return {ok:true,dirty:localDirty};
      }
      var current=received.data;
      var data=snapshotPayload(mergeSnapshots(local,snapshotData(current),true,!completeSnapshot(current),completeSnapshot(current)?changedKeys:null));
      if(signature(data)!==signature(current)||!completeSnapshot(current)){
        await addUploadEvidence(data);
        // The deployed API offers snapshot get/set. Recheck before writing and verify afterward.
        var latest=(await request('get')).data;
        if(signature(latest)!==signature(current)||completeSnapshot(latest)!==completeSnapshot(current))continue;
        await request('set',data);
        var confirmed=(await request('get')).data;
        if(signature(confirmed)!==signature(data)||!completeSnapshot(confirmed)){
          local=mergeSnapshots(data,snapshotData(confirmed),true,!completeSnapshot(confirmed));
          continue;
        }
      }
      lastSnapshot=localSignature;localDirty=signature(snapshot())!==localSignature;
      if(!localDirty){dirtyKeys.clear();saveDirtyKeys();setSyncStatus('ok');}
      retryDelay=2000;
      return {ok:true,dirty:localDirty};
    }
    throw new Error('Concurrent sync could not be verified');
  }
  var job=syncWriteQueue.then(function(){
    if(compactState&&!navigator.locks)throw Error('Safe compact writes require browser storage locks');
    return navigator.locks?navigator.locks.request('memory-app-sync-write',write):write();
  });
  syncWriteQueue=job.then(function(){},function(){});
  return job;
}
function scheduleSyncRetry(delay){
  clearTimeout(pushTimer);
  delay=Math.max(delay,syncLimits.until('write')-Date.now());
  pushTimer=setTimeout(function(){
    pushTimer=null;
    if(studyProtected())return;
    enqueueSyncWrite().then(function(result){if(result.dirty)scheduleSyncRetry(250);}).catch(function(e){
      localDirty=true;retrySync(e);
    });
  },delay);
}
function retrySync(error){
  if(error?.capacityFailed)syncStatus.capacityFailed=true;
  if(error)syncLimits.remember(error);
  setSyncStatus('error');scheduleSyncRetry(Math.max(retryDelay,(error?.retryAt||0)-Date.now()));retryDelay=Math.min(60000,retryDelay*2);
}
function pushLocal(key){
  if(applyingRemote||!syncCode)return;
  dirtyKeys.add(key);saveDirtyKeys();
  localDirty=true;setSyncStatus('pending');scheduleSyncRetry(250);
}

// 백업 복원처럼 즉시 재시작해야 하는 작업을 위한 강제 저장
window.memorySyncFlush=function(){
  clearTimeout(pushTimer);pushTimer=null;

  if(!syncCode){
    return Promise.resolve({ok:true,localOnly:true});
  }

  if(compactState&&hasSettledSync())return Promise.resolve({ok:true});
  localDirty=true;
  function flushUntilClean(){return enqueueSyncWrite().then(function(result){
    if(result.deferred)return {ok:false,error:Error('Sync deferred during study')};
    return result.dirty?flushUntilClean():{ok:true};
  });}
  return flushUntilClean().catch(function(e){
    console.warn('[Memory sync] Explicit save failed.',e);
    localDirty=true;retrySync(e);
    return {ok:false,error:e};
  });
};
var rawGet=Storage.prototype.getItem,rawSet=Storage.prototype.setItem,rawRemove=Storage.prototype.removeItem;
function compactStorageKey(generation,key){return 'compact:'+generation+':'+key;}
function installStorageHooks(){
  function physicalKey(storage,key){
    return compactState&&(key==='memory_study_session_v1'||storage===localStorage&&
      (key===DIRTY_KEY||DATA_KEYS.includes(key)))?compactStorageKey(compactState.generation,key):key;
  }
  Storage.prototype.getItem=function(key){return rawGet.call(this,physicalKey(this,String(key)));};
  Storage.prototype.setItem=function(k,v){
    var key=String(k),tracked=this===localStorage&&DATA_KEYS.includes(key),previous=tracked?this.getItem(key):null;
    if(tracked&&previous!==String(v))pushLocal(key);
    try{rawSet.call(this,physicalKey(this,key),v);}catch(e){window.memoryReportStorageFailure(e);throw e;}
  };
  Storage.prototype.removeItem=function(k){
    var key=String(k);
    if(this===localStorage&&DATA_KEYS.includes(key))pushLocal(key);
    rawRemove.call(this,physicalKey(this,key));
  };
}
function loadApp(){
  var s=document.createElement('script');s.src='app.js?v=116';
  s.onerror=function(){console.error('[Memory sync] Could not load app.js');};
  document.body.appendChild(s);
}
function applyRemote(d,info){
  if(info){
    if(dirtyKeys.size)throw Error('Pending local compact changes');
    var merged=snapshotData(d);
    applyingRemote=true;
    try{
      window.SyncIntegrity.inspect(d);
      DATA_KEYS.forEach(function(key){
        var physical=compactStorageKey(info.state.generation,key);
        if(rawGet.call(localStorage,physical)!==merged[key])rawSet.call(localStorage,physical,merged[key]);
      });
      persistCompact(Object.assign({},info.state,{seen:info.slots.map(function(slot){return slot.sequence;}),revisions:info.revisions}));
    }catch(e){window.memoryReportStorageFailure(e);throw e;}
    finally{applyingRemote=false;}
    lastSnapshot=signature(merged);localDirty=false;setSyncStatus('ok');
    return;
  }
  var remote=snapshotData(d),isComplete=completeSnapshot(d),current=snapshot();
  // Old/unknown snapshots cannot prove completeness: preserve local values on conflicts.
  var merged=mergeSnapshots(current,remote,!isComplete||dirtyKeys.size>0,!isComplete,isComplete?dirtyKeys:null);
  // Preserve locally edited contexts when an older complete snapshot carries defaults.
  if(!window.CardOverrides&&window.BusinessContexts&&merged.srs_cards_v2&&current.srs_cards_v2){
    try{
      var incomingCards=JSON.parse(merged.srs_cards_v2),localCards=JSON.parse(current.srs_cards_v2);
      var scopedChapters=JSON.parse(merged.srs_chapters_v1||'{"chapters":[]}');
      if(Array.isArray(incomingCards.cards)&&Array.isArray(localCards.cards)&&Array.isArray(scopedChapters.chapters)){
        window.BusinessContexts.preserveUserContexts(incomingCards.cards,localCards.cards,scopedChapters.chapters);
        merged.srs_cards_v2=JSON.stringify(incomingCards);
      }
    }catch(e){/* Existing validation and storage behavior handles malformed snapshots. */}
  }
  applyingRemote=true;
  try{DATA_KEYS.forEach(function(k){
    if(Object.prototype.hasOwnProperty.call(merged,k))localStorage.setItem(k,merged[k]);
  });}
  finally{applyingRemote=false;}
  var localNow=snapshot(),needsRepair=signature(localNow)!==signature(remote);
  lastSnapshot=signature(localNow);localDirty=false;
  if(needsRepair&&syncCode){localDirty=true;scheduleSyncRetry(250);}
  else if(isComplete){dirtyKeys.clear();saveDirtyKeys();setSyncStatus('ok');}
}
function studyProtected(){
  if(window.memoryStudySession&&window.memoryStudySession.isActive())return true;
  var latest=null;
  [localStorage,sessionStorage].forEach(function(storage){try{var s=JSON.parse(storage.getItem('memory_study_session_v1'));
    if(s&&s.version===1&&typeof s.revision==='number'&&(!latest||s.revision>latest.revision))latest=s;
  }catch(e){}});
  return !!(latest&&latest.status==='active'&&latest.state&&latest.state.currentId!=null);
}
function canRefresh(){
  return document.visibilityState!=='hidden'&&!localDirty&&!studyProtected()&&
    !document.querySelector('.modal.show, .modal-overlay.show');
}
var proposalContinuationKey='memory-proposal-continuation';
var proposalCheckAt=0, proposalCache=new Map(), proposalScope='', proposalInspection=null;
async function proposalRequest(path, generation){
  var response=await fetch(new URL('proposals/'+path,API),{method:'POST',redirect:'error',
    headers:{Authorization:'Bearer '+syncCode,'X-Memory-Device':syncDevice(),'X-Memory-Generation':generation},
    signal:AbortSignal.timeout?AbortSignal.timeout(10000):undefined});
  if(!response.ok)throw window.MemorySyncRetry.fromResponse(response,'read');
  return response.json();
}
async function checkProposals(received, expected){
  var info=received.compact;
  if(!info?.proposalInbox||!info.deltaSources||!navigator.locks||Date.now()<proposalCheckAt)return;
  await navigator.locks.request('memory-app-sync-write',{ifAvailable:true},async function(lock){
    function settled(){
      return canRefresh()&&!readLocal(DIRTY_KEY,[]).length&&signature(snapshot())===expected;
    }
    if(!lock||!settled())return;
    proposalCheckAt=Date.now()+5*60*1000;
    var generation=info.state.generation, scope=syncCode+':'+generation;
    if(proposalScope!==scope){proposalScope=scope;proposalCache.clear();proposalInspection=null;}
    var japaneseEnabled=document.documentElement.dataset.japaneseQuiz==='enabled';
    var jpQuery=japaneseEnabled?'&japanese-expressions=1':'';
    if(japaneseEnabled&&window.MemoryWordQuiz?.japanese?.correctionKind)jpQuery+='&japanese-corrections=1';
    if(japaneseEnabled&&window.MemoryWordQuiz?.japanese?.literalKind)jpQuery+='&japanese-literals=1';
    var listing=await proposalRequest('list?word-ranges=1&word-grades=1'+jpQuery,generation);
    if(!Array.isArray(listing.batches)||listing.batches.length>8||
      listing.batches.some(function(id){return !/^[a-f0-9]{64}$/.test(id);}))throw Error('Invalid proposal inbox');
    proposalCache.forEach(function(value,key){if(!listing.batches.includes(key))proposalCache.delete(key);});
    if(!listing.batches.length)return;
    var batchIds=listing.batches.join(',');
    if(proposalInspection?.snapshot===expected&&proposalInspection.batches===batchIds)return;
    // The request must be inside the same lock as the eventual device commit.
    var current=await request('get');
    if(!settled()||!current.compact?.deltaSources||!current.compact.proposalInbox||
       current.compact.state.generation!==generation||signature(current.data)!==expected)return;
    for(var id of listing.batches){
      if(!settled())return;
      var batch=proposalCache.get(id);
      if(!batch){
        batch=await proposalRequest('read/'+id+'?word-grades=1'+jpQuery,generation);
        var hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
          new TextEncoder().encode(JSON.stringify(batch)))),function(byte){return byte.toString(16).padStart(2,'0');}).join('');
        if(hash!==id)throw Error('Proposal digest mismatch');
        proposalCache.set(id,batch);
      }
      if(!settled())return;
      var candidate=snapshotData(current.data);
      var cards=JSON.parse(candidate.srs_cards_v2), changedKey, updated;
      var wordQuiz=window.MemoryWordQuiz;
      if(japaneseEnabled&&[wordQuiz?.japanese?.proposalKind,wordQuiz?.japanese?.correctionKind,wordQuiz?.japanese?.literalKind].includes(batch.proposal.kind)){
        var jpResult=batch.proposal.kind===wordQuiz.japanese.literalKind
          ?wordQuiz.japanese.applyLiterals(JSON.parse(candidate.srs_settings_v1),batch.proposal)
          :batch.proposal.kind===wordQuiz.japanese.correctionKind
          ?await wordQuiz.japanese.applyCorrections(JSON.parse(candidate.srs_settings_v1),batch.proposal)
          :wordQuiz.japanese.apply(JSON.parse(candidate.srs_settings_v1),batch.proposal);
        if(jpResult.blocked||!jpResult.added)continue;
        changedKey='srs_settings_v1';updated=jpResult.settings;
      }else if(batch.proposal.kind===wordQuiz?.rangeProposalKind||batch.proposal.kind===wordQuiz?.gradeProposalKind){
        var sources=new Map(cards.cards.map(function(card){
          var cardId=window.CardOverrides.key(card);
          return [cardId,{id:cardId,en:card.en,ko:card.ko}];
        }));
        var settings=JSON.parse(candidate.srs_settings_v1);
        var wordResult=batch.proposal.kind===wordQuiz.gradeProposalKind
          ?await wordQuiz.applyGrades(settings,sources,batch.proposal)
          :await wordQuiz.applyRanges(settings,sources,batch.proposal);
        if(!wordResult.changed&&!wordResult.added)continue;
        changedKey='srs_settings_v1';updated=wordResult.settings;
      }else{
        var chapterState=JSON.parse(candidate.srs_chapters_v1);
        var applied=window.MemorySentenceProposal.applyToReplica(cards,chapterState.chapters,batch.proposal,Date.now(),chapterState.nextId);
        if(!applied.changed)continue;
        changedKey='srs_cards_v2';updated=applied.state;
      }
      if(!settled())return;
      candidate[changedKey]=JSON.stringify(updated);
      await writeCompact(current,candidate,new Set([changedKey]),settled);
      proposalCheckAt=0;
      // Confirm through the ordinary pull. Local changes during a commit keep
      // their own write intent, rather than being replaced by the candidate.
      if(settled()){
        var confirmed=await request('get');
        if(settled()&&confirmed.compact&&signature(confirmed.data)!==expected){
          applyRemote(confirmed.data,confirmed.compact);
          try{sessionStorage.setItem(proposalContinuationKey,String(Date.now()+60000));}catch(e){}
          window.location.reload();
        }
      }
      return;
    }
    proposalInspection={snapshot:expected,batches:batchIds};
  });
}

async function readingRequest(path,body){
  if(!syncCode||!compactState)throw Error('등록된 Memory 동기화 기기에서만 사용할 수 있습니다.');
  var direction=path==='list'||path.startsWith('read/')?'read':'write';
  syncLimits.check(direction);
  var response=await fetch(new URL('reading/'+path,API),{method:'POST',redirect:'error',
    headers:{Authorization:'Bearer '+syncCode,'X-Memory-Device':syncDevice(),'X-Memory-Generation':compactState.generation,'Content-Type':'application/json'},
    body:JSON.stringify(body||{}),signal:AbortSignal.timeout?AbortSignal.timeout(15000):undefined});
  if(!response.ok){var error=window.MemorySyncRetry.fromResponse(response,direction);syncLimits.remember(error);throw error;}
  return response.json();
}
window.memoryReadingTransfer={
  pair:async function(){
    var response=await readingRequest('pair');
    if(!/^rv1\.[a-f0-9]{64}$/.test(response.token))throw Error('전송 코드 발급 실패');
    return response.token;
  },
  revoke:async function(){return readingRequest('revoke');},
  list:async function(){return readingRequest('list');},
  receive:async function(){
    if(!navigator.locks||!compactState||studyProtected())throw Error('학습을 종료한 후 다시 시도해 주세요.');
    var flushed=await window.memorySyncFlush();
    if(!flushed.ok)throw Error('기존 동기화 먼저 완료해 주세요.');
    return navigator.locks.request('memory-app-sync-write',async function(){
      var baselineData=snapshot(),baseline=signature(baselineData);
      function settled(){return canRefresh()&&!readLocal(DIRTY_KEY,[]).length&&signature(snapshot())===baseline;}
      if(!settled())throw Error('동기화 진행 중입니다. 다시 시도해 주세요.');
      var current=await request('get');
      if(!settled())throw Error('동기화 진행 중입니다. 다시 시도해 주세요.');
      if(!current.compact?.deltaSources)throw Error('등록된 delta 동기화가 필요합니다.');
      // The ordinary slot merge materializes legacy grammar defaults and can reorder
      // JSON keys. Use the existing canonical integrity comparison for the remote
      // baseline, while retaining the exact local signature and dirty checks above.
      var localIntegrity=window.SyncIntegrity.inspect(baselineData),remoteIntegrity=window.SyncIntegrity.inspect(current.data);
      if(localIntegrity.conflictCount||remoteIntegrity.conflictCount||localIntegrity.canonical!==remoteIntegrity.canonical)throw Error('최신 동기화가 필요합니다.');
      var listing=await readingRequest('list');
      if(!Array.isArray(listing.batches)||listing.batches.length>16||
        listing.batches.some(id=>!/^[0-9a-f-]{36}$/i.test(id)))throw Error('등록 대기함 응답 오류');
      var candidate=snapshotData(current.data),settings=JSON.parse(candidate.srs_settings_v1),keys=new Set(),ack=[],added=0;
      for(var id of listing.batches){
        var batch;
        try{batch=await readingRequest('read/'+id);}catch(e){throw Error('대기 항목을 읽지 못했습니다. 다시 시도해 주세요.');}
        if(batch.id!==id)throw Error('전송 ID 불일치');
        var result=await window.MemoryWordQuiz.readingVocabulary.importTransfer(settings,batch);
        settings=result.settings;added+=result.added;result.keys.forEach(k=>keys.add(k));ack.push(id);
      }
      if(!ack.length)return {added:0,received:0};
      candidate.srs_settings_v1=JSON.stringify(settings);
      var measured=window.MemoryStorageCapacity.snapshot(candidate,DATA_KEYS);
      if(measured.chars>=980000||measured.bytes>=2940000||
          Math.max(0,candidate.srs_settings_v1.length-(snapshot().srs_settings_v1||'').length)*2+32768>window.MemoryStorageCapacity.local(localStorage).remaining)
        throw Error('저장 공간이 부족합니다. Loop 전송 항목은 유지됩니다.');
      if(!settled())throw Error('기록이 변경되었습니다. 다시 시도해 주세요.');
      if(added)await writeCompact(current,candidate,new Set(['srs_settings_v1']),settled);
      var confirmed=await request('get'),stored=JSON.parse(confirmed.data.srs_settings_v1);
      if(!settled()||!confirmed.compact||[...keys].some(k=>JSON.stringify(stored[k])!==JSON.stringify(settings[k])))
        throw Error('동기화 확인 전입니다. 대기 항목은 유지됩니다.');
      applyRemote(confirmed.data,confirmed.compact);
      // ACK only after ordinary Worker pull verifies every immutable entry.
      for(var id of ack)await readingRequest('ack/'+id);
      return {added,received:ack.length};
    });
  }
};

function refreshRemote(){
  if(pulling||!canRefresh()||syncLimits.until('read')>Date.now())return;
  pulling=true;
  var requestedSignature=signature(snapshot());
  request('get').then(async function(r){
    if(!canRefresh()||signature(snapshot())!==requestedSignature)return;
    if(!hasData(r.data)&&!completeSnapshot(r.data))return;
    var remoteSignature=signature(r.data);
    if(r.compact||remoteSignature!==requestedSignature&&remoteSignature!==lastSnapshot){
      applyRemote(r.data,r.compact);
      if(signature(snapshot())!==requestedSignature){window.location.reload();return;}
    }else if(completeSnapshot(r.data))setSyncStatus('ok');
    try{await checkProposals(r,requestedSignature);}catch(error){syncLimits.remember(error);}
  }).catch(function(){setSyncStatus('error');}).finally(function(){pulling=false;});
}
function startPolling(){
  function resume(immediate){
    if(document.visibilityState==='hidden'||studyProtected())return;
    if(localDirty){
      if(immediate||!pushTimer)scheduleSyncRetry(0);
    }else refreshRemote();
  }
  window.setInterval(function(){resume(false);},20000);
  function foreground(){resume(true);}
  document.addEventListener('visibilitychange',foreground);
  window.addEventListener('pageshow',foreground);
  window.addEventListener('focus',foreground);
  window.addEventListener('online',foreground);
}
function showCodeEntry(){
  var overlay=document.createElement('div');
  overlay.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#1E1C1A;color:#F0EDE8;display:flex;align-items:center;justify-content:center;padding:24px;font-family:Arial,sans-serif;';
  overlay.innerHTML='<div style="width:100%;max-width:420px;background:#2A2724;border:1px solid #514942;border-radius:20px;padding:24px;box-sizing:border-box;">'+
  '<h2 style="margin:0 0 12px;font-size:22px;">Memory クラウド同期</h2>'+
  '<p style="font-size:14px;line-height:1.6;color:#D0C8BE;">最初の端末で決めた同期コードを入力してください。初めての場合は新しいコード（英数字など12文字以上）を決めてください。他の端末にも同じコードを入力します。</p>'+
  '<input id="memory-sync-code" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="同期コード（12文字以上）" style="width:100%;height:46px;padding:0 12px;border-radius:10px;border:1px solid #6E6560;background:#1E1C1A;color:#fff;font-size:16px;box-sizing:border-box;">'+
  '<button id="memory-sync-start" style="margin-top:14px;width:100%;height:46px;border:0;border-radius:12px;background:#2A9D8F;color:#fff;font-weight:bold;font-size:16px;">同期して開く</button>'+
  '<button id="memory-sync-local" style="margin-top:8px;width:100%;height:42px;border:1px solid #6E6560;border-radius:12px;background:transparent;color:#D0C8BE;font-size:14px;">同期せずに開く</button>'+
  '<p id="memory-sync-error" style="color:#FF7070;font-size:13px;min-height:18px;"></p>'+
  '<p style="color:#B0A89E;font-size:12px;line-height:1.5;">同期コードはパスワードのように扱い、他人に共有しないでください。</p></div>';
  document.body.appendChild(overlay);
  var input=overlay.querySelector('#memory-sync-code'),err=overlay.querySelector('#memory-sync-error');
  overlay.querySelector('#memory-sync-start').addEventListener('click',function(){
    var v=input.value.trim();
    if(!validCode(v)){err.textContent='12〜80文字で、英字・数字・_・- を使用してください。';return;}
    syncCode=v;localStorage.setItem(CODE_KEY,syncCode);overlay.remove();connectAndLoad();
  });
  overlay.querySelector('#memory-sync-local').addEventListener('click',function(){overlay.remove();loadApp();});
  input.addEventListener('keydown',function(e){if(e.key==='Enter')overlay.querySelector('#memory-sync-start').click();});
}
function connectAndLoad(){
  var continueProposals=false;
  try{continueProposals=Number(sessionStorage.getItem(proposalContinuationKey))>Date.now();sessionStorage.removeItem(proposalContinuationKey);}catch(e){}
  installStorageHooks();
  if(!compactState&&readLocal(WAIT,null)){receiveScreen(readLocal(WAIT,null).generation);return;}
  // Restore local session/card journal before any remote snapshot can replace it.
  if(studyProtected()){loadApp();startPolling();return;}
  request('get').then(function(r){
    if(r.compact&&compactState&&dirtyKeys.size){loadApp();startPolling();scheduleSyncRetry(0);return;}
    if(hasData(r.data)||completeSnapshot(r.data)){
      applyRemote(r.data,r.compact);loadApp();startPolling();
      // Reuse the initial pull to continue queued batches after a confirmed reload.
      if(continueProposals&&canRefresh()&&syncLimits.until('read')<=Date.now()&&signature(snapshot())===signature(r.data)){
        pulling=true;
        checkProposals(r,signature(snapshot())).catch(function(error){syncLimits.remember(error);})
          .finally(function(){pulling=false;});
      }
    }
    else{return enqueueSyncWrite().then(function(){loadApp();startPolling();});}
  }).catch(function(e){setSyncStatus('error');
    if(e.unregistered&&!syncStatus.lastSuccessAt&&!studyProtected())return receiveScreen(e.unregistered).catch(function(){alert('교체 요청을 만들지 못했습니다. 저장 공간을 확인하세요.');});
    loadApp();startPolling();if(localDirty)scheduleSyncRetry(2000);});
}

/* Read-only sync diagnostics: never reveal codes or snapshot contents. */
function hasSettledSync(){
  return !localDirty&&!dirtyKeys.size&&!readLocal(DIRTY_KEY,[]).length&&
    syncStatus.result==='ok'&&!!syncStatus.lastSuccessAt;
}
window.memoryUploadErrorRecords=async function(records){
  if(!syncCode||studyProtected())throw Error('sync');
  var origin=window.MemoryChatGPTRefreshOrigin;
  var url=new URL(origin);
  if(url.protocol!=='https:'||url.origin!==origin)throw Error('configuration');
  var bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('memory-app:chatgpt-refresh:v1:'+syncCode));
  var refreshKey=Array.from(new Uint8Array(bytes),function(byte){return byte.toString(16).padStart(2,'0');}).join('');
  var response=await fetch(origin+'/errors',{
    method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',redirect:'error',
    body:JSON.stringify({refreshKey:refreshKey,records:records}),
    signal:AbortSignal.timeout?AbortSignal.timeout(60000):undefined
  });
  if(!response.ok)throw Error('upload');
  return response.json();
};
function installChatGPTRefresh(){
  var button=document.getElementById('chatgptRefreshButton'),status=document.getElementById('chatgptRefreshStatus');
  if(!button||!status)return;
  var key='memory_chatgpt_refresh_success_v1';
  var last=localStorage.getItem(key);
  var rawOrigin=window.MemoryChatGPTRefreshOrigin,origin;
  try{
    var url=new URL(rawOrigin);
    if(url.protocol==='https:'&&url.origin===rawOrigin)origin=url.origin;
  }catch(e){}
  function show(message){
    status.textContent=message+(last&&Number.isFinite(Date.parse(last))?
      ' · 마지막 성공 '+new Date(last).toLocaleString():'');
  }
  show(origin?'갱신 대기':'갱신 서버 연결 설정이 필요합니다.');
  if(!origin){button.disabled=true;return;}
  var reasons={conflicts:'해결되지 않은 수정 충돌이 있습니다.', 'snapshot-changed':'갱신 중 Worker 데이터가 바뀌었습니다.',
    workflow:'비공개 GitHub 갱신이 실패했습니다.',verification:'게시된 카탈로그 검증에 실패했습니다.'};
  async function send(route,body){
    var result=await fetch(origin+route,{
      method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',redirect:'error',
      body:JSON.stringify(body),signal:AbortSignal.timeout?AbortSignal.timeout(20000):undefined
    });
    if(route==='/status'&&result.status===502)return {state:'pending'};
    if(!result.ok)throw Error('request');
    return result.json();
  }
  button.addEventListener('click',async function(){
    if(button.disabled)return;
    if(!syncCode||studyProtected()){
      show('갱신 실패 · 학습을 마치고 동기화 설정을 확인하세요.');return;
    }
    button.disabled=true;
    try{
      show('갱신 중 · Worker에 저장 중');
      var flushed=await window.memorySyncFlush();
      if(!flushed.ok||flushed.localOnly||!hasSettledSync())throw Error('sync');
      var signatureAtStart=signature(snapshot());
      var result=await request('get');
      if(!completeSnapshot(result.data))throw Error('sync');
      var local=window.SyncIntegrity.inspect(snapshot()),remote=window.SyncIntegrity.inspect(result.data);
      if(!result.compact&&local.canonical!==remote.canonical)throw Error('sync');
      if(remote.conflictCount)throw Error('conflicts');
      function sha256(value){
        return crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)).then(function(bytes){
          return Array.from(new Uint8Array(bytes),function(b){return b.toString(16).padStart(2,'0');}).join('');
        });
      }
      var hashes=await Promise.all([sha256(remote.canonical),sha256('memory-app:chatgpt-refresh:v1:'+syncCode)]);
      function unchanged(){return hasSettledSync()&&signature(snapshot())===signatureAtStart;}
      if(!unchanged())throw Error('snapshot-changed');
      var body={refreshKey:hashes[1],snapshotSha256:hashes[0]};
      show('갱신 중 · 비공개 GitHub 실행 요청');
      var start=await send('/start',body);
      if(!Number.isSafeInteger(start.runId)||start.runId<=0)throw Error('request');
      body.runId=start.runId;
      show('갱신 중 · 카탈로그 및 해시 검증 대기');
      var deadline=Date.now()+180000;
      while(Date.now()<deadline){
        await new Promise(function(resolve){setTimeout(resolve,4000);});
        var check=await send('/status',body);
        if(check.state==='pending')continue;
        if(check.state!=='success'||!Number.isFinite(Date.parse(check.checkedAt)))throw Error(check.reason||'verification');
        if(!unchanged())throw Error('snapshot-changed');
        last=check.checkedAt;
        try{localStorage.setItem(key,last);}catch(e){}
        show('갱신 성공 · 문장 목록이 확인됐습니다.');
        return;
      }
      throw Error('timeout');
    }catch(e){
      var messages=Object.assign({sync:'Worker 저장 또는 기기 일치를 확인할 수 없습니다.',timeout:'시간 내에 게시를 확인하지 못했습니다.'},reasons);
      show('갱신 실패 · '+(messages[e.message]||'연결 또는 실행 상태를 확인할 수 없습니다.'));
    }finally{button.disabled=false;}
  });
}
function installSyncDiagnostics(){
  if(document.getElementById('memory-sync-diagnostic-button'))return;
  var button=document.createElement('button');
  button.id='memory-sync-diagnostic-button';
  button.type='button';
  button.textContent='☁ 동기화 진단';
  button.setAttribute('aria-controls','memory-sync-diagnostic-panel');
  button.setAttribute('aria-expanded','false');
  var panel=document.createElement('section');
  panel.id='memory-sync-diagnostic-panel';
  panel.setAttribute('role','region');
  panel.setAttribute('aria-label','동기화 진단');
  panel.style.cssText='display:none;margin-top:12px;padding:12px;border:1px solid var(--border);border-radius:12px';
  var title=document.createElement('strong');title.textContent='동기화 진단 (읽기 전용)';
  var status=document.createElement('div');status.style.cssText='margin:12px 0;white-space:pre-line;overflow-wrap:anywhere';
  var check=document.createElement('button');check.type='button';check.textContent='기기·Worker 데이터 일치 검사';
  var receiptButton=document.createElement('button');
  receiptButton.type='button';receiptButton.textContent='검증 영수증 복사';receiptButton.hidden=true;
  var receipt=null,receiptSignature=null;
  receiptButton.addEventListener('click',async function(){
    if(!receipt||!hasSettledSync()||receiptSignature!==signature(snapshot())){
      receipt=null;receiptButton.hidden=true;
      status.textContent='검증 중단 · 기기 상태가 변경되었습니다. 다시 검사하세요.';
      return;
    }
    var receiptText=JSON.stringify(receipt);
    try{
      await navigator.clipboard.writeText(receiptText);
      status.textContent+='\n검증 영수증을 복사했습니다.';
    }catch(e){
      status.textContent+='\n복사 실패 · 다음 영수증을 선택해 복사하세요.\n'+receiptText;
    }
  });
  check.style.cssText='padding:9px;border-radius:8px;margin-right:8px';
  var reveal=document.createElement('button');reveal.type='button';reveal.textContent='코드 확인 / 복사';reveal.style.cssText='padding:9px;border-radius:8px;margin:8px 8px 8px 0';
  var secretArea=document.createElement('div');secretArea.style.cssText='display:none;margin:8px 0;padding:10px;border:1px solid #777;border-radius:8px';
  var secretInput=document.createElement('input');secretInput.type='password';secretInput.readOnly=true;secretInput.autocomplete='off';secretInput.setAttribute('aria-label','현재 PWA 동기화 코드');
  secretInput.style.cssText='box-sizing:border-box;width:100%;padding:9px;color:white;background:#333;border:1px solid #777;border-radius:6px';
  var toggle=document.createElement('button');toggle.type='button';toggle.textContent='보기';toggle.style.cssText='margin:8px 8px 0 0;padding:7px';
  var copy=document.createElement('button');copy.type='button';copy.textContent='복사';copy.style.cssText='margin:8px 8px 0 0;padding:7px';
  var secretMsg=document.createElement('div');secretMsg.style.cssText='font-size:12px;color:#ddd';
  secretArea.appendChild(secretInput);secretArea.appendChild(toggle);secretArea.appendChild(copy);secretArea.appendChild(secretMsg);
  var compare=document.createElement('button');compare.type='button';compare.textContent='Codex 코드 일치 검사';compare.style.cssText='padding:9px;border-radius:8px;margin:8px 8px 8px 0';
  var comparison=document.createElement('div');comparison.setAttribute('aria-live','polite');
  compare.addEventListener('click',async function(){
    if(!syncCode){comparison.textContent='앱 코드 미등록';return;}
    var expected=window.prompt('Codex에서 확인한 SHA-256 해시를 입력하세요. 원본 코드는 입력하지 마세요.');
    if(expected===null)return;
    expected=expected.trim().toLowerCase();
    if(!/^[a-f0-9]{64}$/.test(expected)){comparison.textContent='SHA-256 형식이 올바르지 않습니다.';return;}
    try{
      var bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(syncCode));
      var actual=Array.from(new Uint8Array(bytes),function(b){return b.toString(16).padStart(2,'0');}).join('');
      comparison.textContent='앱 코드 길이: '+syncCode.length+'자 / Codex 코드: '+(actual===expected?'일치':'불일치');
    }catch(e){comparison.textContent='기기에서 해시 계산을 실행할 수 없습니다.';}
  });
  var close=document.createElement('button');close.type='button';close.textContent='닫기';close.style.cssText='padding:9px;border-radius:8px';
  var note=document.createElement('p');note.textContent='동기화 코드와 학습 내용은 표시하지 않습니다. 이 조회는 서버에 저장하지 않지만, 앱의 기존 자동 동기화 동작은 그대로 유지됩니다.';
  note.style.cssText='font-size:12px;color:#ccc';
  panel.appendChild(title);panel.appendChild(status);panel.appendChild(check);panel.appendChild(receiptButton);panel.appendChild(reveal);panel.appendChild(secretArea);panel.appendChild(compare);panel.appendChild(comparison);panel.appendChild(close);panel.appendChild(note);
  var host=document.getElementById('memory-sync-diagnostic-settings');
  if(!host)return;
  host.appendChild(button);host.appendChild(panel);
  moveButton(host,'기기 교체',sendInstallation);showSyncStatus();
  function localStatus(){
    var count=Object.keys(snapshot()).length;
    return '기기 ID: '+syncDevice()+'\n앱 동기화 코드: '+(syncCode?'등록됨':'미등록')+'\n로컬 학습 저장 항목: '+count+' / '+DATA_KEYS.length+'\n서버: 아직 조회하지 않음';
  }
  function hideSecret(){secretInput.value='';secretInput.type='password';toggle.textContent='보기';secretArea.style.display='none';secretMsg.textContent='';}
  button.addEventListener('click',function(){hideSecret();panel.style.display='block';button.setAttribute('aria-expanded','true');status.textContent=localStatus();});
  reveal.addEventListener('click',function(){
    if(!syncCode){secretArea.style.display='block';secretMsg.textContent='등록된 동기화 코드가 없습니다.';return;}
    if(!window.confirm('현재 PWA의 동기화 코드를 이 기기에서 확인하거나 복사합니다. 화면 공유나 스크린샷에 코드가 노출되지 않도록 주의하세요. 계속할까요?'))return;
    secretInput.value=syncCode;secretInput.type='password';toggle.textContent='보기';secretArea.style.display='block';
    secretMsg.textContent='이 코드를 Codex 설정에만 입력하세요. 채팅에는 붙여넣지 마세요.';
  });
  toggle.addEventListener('click',function(){secretInput.type=secretInput.type==='password'?'text':'password';toggle.textContent=secretInput.type==='password'?'보기':'숨기기';});
  copy.addEventListener('click',function(){
    if(!secretInput.value)return;
    if(!navigator.clipboard||!navigator.clipboard.writeText){secretMsg.textContent='자동 복사가 지원되지 않습니다. 보기 버튼으로 확인하세요.';return;}
    navigator.clipboard.writeText(secretInput.value).then(function(){secretMsg.textContent='복사됨. Codex에 입력한 후 다른 내용을 복사해 클립보드를 지우세요.';}).catch(function(){secretMsg.textContent='복사 실패. 보기 버튼으로 확인하세요.';});
  });
  close.addEventListener('click',function(){hideSecret();receipt=null;receiptButton.hidden=true;panel.style.display='none';button.setAttribute('aria-expanded','false');button.focus();});
  check.addEventListener('click',async function(){
    receipt=null;receiptButton.hidden=true;
    if(!syncCode||!hasSettledSync()){
      status.textContent='검증 중단 · 동기화 성공 확인 및 미전송 데이터 해소가 필요합니다.';return;
    }
    check.disabled=true;status.textContent='Worker와 기기 데이터를 읽기 전용으로 비교 중…';
    try{
      var before=signature(snapshot()),response=await request('get');
      if(!completeSnapshot(response.data))throw Error('Snapshot version');
      var local=window.SyncIntegrity.inspect(snapshot()),remote=window.SyncIntegrity.inspect(response.data);
      if(local.canonical!==remote.canonical){
        status.textContent='불일치 · 기기와 Worker의 저장 데이터가 다릅니다.';return;
      }
      if(local.conflictCount){
        status.textContent='검증 중단 · 해결되지 않은 수정 충돌이 있습니다.';return;
      }
      var digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(local.canonical));
      if(!hasSettledSync()||before!==signature(snapshot())){
        status.textContent='검증 중단 · 검사 중 기기 상태가 변경되었습니다.';return;
      }
      receiptSignature=before;
      receipt={version:1,snapshotVersion:1,hashVersion:1,storageKeyCount:DATA_KEYS.length,
        pending:false,checkedAt:new Date().toISOString(),lastSuccessAt:syncStatus.lastSuccessAt,
        snapshotSha256:Array.from(new Uint8Array(digest),function(byte){return byte.toString(16).padStart(2,'0');}).join('')};
      status.textContent='일치 · 저장 항목 7개 · 마지막 동기화 성공 '+new Date(receipt.lastSuccessAt).toLocaleString();
      receiptButton.hidden=panel.style.display==='none';
    }catch(e){
      status.textContent='검증 실패 · Worker 응답 또는 필수 저장 항목을 확인할 수 없습니다.';
    }finally{check.disabled=false;}
  });
}
var localCapacityFailure=false,capacityReadInFlight=false;
window.memoryReportStorageFailure=function(error){
  if(error?.name==='QuotaExceededError')localCapacityFailure=true;
};
window.memoryShowStorageCapacity=async function(){
  var capacity=window.MemoryStorageCapacity;
  var totalNode=document.getElementById('syncCapacityTotal');
  var itemNode=document.getElementById('syncCapacityItems');
  var localNode=document.getElementById('syncCapacityLocal');
  if(!capacity||!totalNode||studyProtected()||capacityReadInFlight)return;
  var number=value=>new Intl.NumberFormat('ko-KR').format(value);
  var size=value=>number(value)+' B';
  var percent=ratio=>new Intl.NumberFormat('ko-KR',{style:'percent',maximumFractionDigits:1}).format(ratio);
  var flagged=ratio=>{var label=capacity.warning(ratio);return label?label+' · ':'';};
  try{
    var local=capacity.local(localStorage);
    localNode.textContent='localStorage 추정 · '+flagged(local.ratio)+'사용 '+size(local.bytes)+
      ' · 여유 '+size(local.remaining)+' · '+percent(local.ratio)+'\n'+
      'UTF-16 환산, 5 MiB 기준. 실제 브라우저 한도와 다를 수 있습니다.'+
      (localCapacityFailure?'\n경고 · 이 탭에서 브라우저 저장 공간 부족이 발생했습니다.':'');
  }catch(e){localNode.textContent='localStorage 사용량을 읽을 수 없습니다.';}
  function show(data,limit,worker,slot){
    var measured=capacity.snapshot(data,DATA_KEYS);
    if(slot){var raw=JSON.stringify(slot);measured.chars=raw.length;measured.bytes=new TextEncoder().encode(raw).length;}
    var ratio=capacity.utilization(measured,limit);
    totalNode.textContent=flagged(ratio)+(worker?'Worker 저장본':'이 기기의 동기화 항목')+
      ' · '+size(measured.bytes)+' · '+number(measured.chars)+'자\n'+
      'Worker 한도 '+number(limit.chars)+'자'+(limit.bytes?' / '+size(limit.bytes):'')+
      (limit.advertised?'':' (기존 기준)')+' · 사용률 '+percent(ratio)+
      (syncStatus.capacityFailed?'\n경고 · 최근 Worker 용량 초과로 저장에 실패했습니다.':'');
    itemNode.replaceChildren();
    measured.entries.forEach(function(entry,index){
      var labels=['카드·학습 기록','범주','설정','노트','학습 추이','실전 테스트','기존 오답 이력'];
      var row=document.createElement('li');
      row.textContent=labels[index]+' · '+(entry.bytes===null?'저장 항목 없음':
        size(entry.bytes)+' · 전체 기여 '+percent(entry.share));
      itemNode.appendChild(row);
    });
  }
  if(!syncCode){show(snapshot(),capacity.limits(),false);return;}
  capacityReadInFlight=true;
  totalNode.textContent='Worker 저장 용량 확인 중…';
  itemNode.replaceChildren();
  try{
    var limit;
    var response=await request('get',undefined,function(headers){limit=capacity.limits(headers);});
    if(studyProtected())return;
    if(response.compact){
      var largest=response.compact.slots.reduce(function(a,b){return JSON.stringify(a).length>=JSON.stringify(b).length?a:b;});
      if(response.compact.deltaSources){
        var refs=response.compact.deltaSources.get(largest.slot);
        var manifest=JSON.stringify({slot:largest.slot,sequence:largest.sequence,revisions:largest.revisions,refs:refs});
        var measured=capacity.snapshot(largest.data,DATA_KEYS),ratio=new TextEncoder().encode(manifest).length/65536;
        show(largest.data,{chars:measured.chars*2,advertised:true},true);
        totalNode.textContent='기기 저장본 복원 크기 '+size(measured.bytes)+
          ' · 블록당 한도 16 KiB\n'+flagged(ratio)+'목록 한도 64 KiB · 사용률 '+percent(ratio)+
          (syncStatus.capacityFailed?'\n경고 · 최근 Worker 용량 초과로 저장에 실패했습니다.':'');
      }else{
        show(largest.data,limit,true,largest);
        totalNode.textContent+='\n기기별 저장본 중 더 큰 값 기준';
      }
    }else if(response.data&&typeof response.data==='object')show(response.data,limit,true);
    else{show(snapshot(),limit,false);totalNode.textContent+='\nWorker에 저장된 스냅샷이 없습니다.';}
  }catch(e){
    if(studyProtected())return;
    show(snapshot(),capacity.limits(),false);
    totalNode.textContent+='\nWorker 저장본과 현재 한도를 확인하지 못했습니다.';
  }finally{capacityReadInFlight=false;}
};
function installSyncSettings(){installSyncDiagnostics();installChatGPTRefresh();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installSyncSettings,{once:true});else installSyncSettings();

// Move a registered installation across isolated PWA stores. No Worker writes.
var SENT='memory_transfer_sent_v1', WAIT='memory_transfer_wait_v1';
function retired(){return localStorage.getItem(SENT)!==null;}
function assertLive(){if(retired())throw Error('Installation transferred');}
function transferText(bytes){return btoa(String.fromCharCode(...bytes));}
function transferBytes(text){return Uint8Array.from(atob(text),function(c){return c.charCodeAt(0);});}
async function transferCipher(nonce,kind,value,open){
  var utf=new TextEncoder(),secret=await crypto.subtle.importKey('raw',utf.encode(syncCode),'PBKDF2',false,['deriveKey']);
  var key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:utf.encode('Memory/move/v1/'+nonce),iterations:600000,hash:'SHA-256'},
    secret,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  var bytes=open?transferBytes(value):null;
  var iv=open?bytes.slice(0,12):crypto.getRandomValues(new Uint8Array(12));
  var options={name:'AES-GCM',iv:iv,additionalData:utf.encode(kind)};
  if(open)return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(options,key,bytes.slice(12))));
  var sealed=await crypto.subtle.encrypt(options,key,utf.encode(JSON.stringify(value)));
  return transferText([...iv,...new Uint8Array(sealed)]);
}
function moveButton(host,title,run){
  var b=document.createElement('button');
  b.type='button';b.textContent=title;
  b.style.cssText='padding:12px;margin:6px 4px;border:1px solid #8899a9;border-radius:12px;font-weight:bold;color:#183148;background:white';
  b.onclick=async function(){
    b.disabled=true;
    try{await run();}catch(e){alert('교체 중단 · 코드를 확인하고 인터넷 연결 후 다시 시도하세요. 기존 앱과 새 앱을 삭제하지 마세요.');}
    finally{b.disabled=false;}
  };
  host.appendChild(b);
}
function transferScreen(title,note,output){
  var box=document.createElement('main');
  box.style.cssText='position:fixed;inset:0;overflow:auto;z-index:2147483647;background:#f5f7fb;color:#183148;padding:14vh 24px 30px;line-height:1.65';
  var h=document.createElement('h2'),p=document.createElement('p');
  h.textContent=title;p.textContent=note;box.append(h,p);
  document.body.replaceChildren(box);
  var field=document.createElement('textarea');field.readOnly=true;field.value=output;
  field.style.cssText='width:100%;height:86px;font:14px monospace;word-break:break-all';
  field.onclick=function(){field.select();};box.appendChild(field);
  moveButton(box,'코드 복사',async function(){field.select();await navigator.clipboard.writeText(output);alert('복사했어요. 다른 앱에 붙여넣으세요.');});
  return box;
}
function sentScreen(){
  var state=readLocal(SENT,null);
  if(!state)return;
  var box=transferScreen('기존 앱 · 동기화 중지','새 앱에서 교체 완료를 눌러 아래 승인 코드를 붙여넣으세요. 이 앱은 기록을 보관하고 더 이상 동기화하지 않습니다. 코드는 공유하지 마세요.',state.packet);
  moveButton(box,'기존 앱 다시 사용',async function(){
    var code=prompt('새 앱에서 교체 취소 후 받은 취소 코드를 붙여넣으세요.');
    if(!code)return;
    if(code.trim()!==state.undo||readLocal(SENT,{}).packet!==state.packet)throw Error('invalid cancellation');
    localStorage.removeItem(SENT);
    location.reload();
  });
}
async function readyToMove(){
  for(var i=0;i<25&&(pulling||localDirty);i++)await new Promise(function(resolve){setTimeout(resolve,120);});
  return compactState&&canRefresh()&&hasSettledSync()&&!pulling;
}
async function sendInstallation(){
  if(!await readyToMove())return alert('학습과 편집을 마치고 동기화 성공 후 다시 시도하세요.');
  var input=prompt('새 앱에서 복사한 교체 요청 코드를 붙여넣으세요.');
  if(!input)return;
  var parts=input.trim().split('.');
  if(parts.length!==3||parts[0]!=='MOVE1'||parts[1].length!==36||input.length>600)throw Error('request');
  var nonce=parts[1],generation=await transferCipher(nonce,'request',parts[2],true);
  if(generation!==compactState.generation)throw Error('profile');
  if(!confirm('백업 다운로드를 완료하고 다른 창을 닫았나요? 승인하면 이 앱은 동기화를 중지합니다. 새 앱을 지우지 마세요.'))return;
  if(!await readyToMove())return alert('기록이 바뀌었습니다. 동기화 후 다시 시도하세요.');
  await syncWriteQueue;
  await navigator.locks.request('memory-app-sync-write',async function(){
    assertLive();
    var before=signature(snapshot()),response=await request('get'),info=response.compact;
    var local=window.SyncIntegrity.inspect(snapshot());
    if(!info||local.conflictCount||local.canonical!==window.SyncIntegrity.inspect(response.data).canonical)
      return alert('서버와 기록이 다릅니다. 기존 앱을 다시 열고 데이터 일치 검사 후 시도하세요.');
    var undo=crypto.randomUUID();
    var packet=await transferCipher(nonce,'approval',{undo:undo,device:syncDevice(),generation:generation,slot:info.profile.slot,
      seen:info.slots.map(function(x){return x.sequence;})});
    assertLive();
    if(!canRefresh()||!hasSettledSync()||pulling||signature(snapshot())!==before)return alert('기록이 바뀌었습니다. 동기화 후 다시 시도하세요.');
    if(readLocal(compactStorageKey(generation,DIRTY_KEY),[]).length)throw Error('pending');
    localStorage.setItem(SENT,JSON.stringify({packet:packet,undo:undo}));
    location.reload();
  });
}
async function receiveScreen(generation){
  var pending=readLocal(WAIT,null);
  if(!pending){
    if(!navigator.locks)throw Error('Safe transfer requires storage locks');
    var nonce=crypto.randomUUID();
    pending={previous:localStorage.getItem(DEVICE_KEY),nonce:nonce,generation:generation,request:'MOVE1.'+nonce+'.'+await transferCipher(nonce,'request',generation)};
    localStorage.setItem(WAIT,JSON.stringify(pending));
  }
  if(pending.cancelled){
    var cancelled=transferScreen('요청 취소됨','기존 앱 → 기존 앱 다시 사용에 이 취소 코드를 입력하세요. 이전 승인 코드는 사용할 수 없습니다.',pending.cancelled);
    moveButton(cancelled,'새 요청 만들기',async function(){
      if(!confirm('기존 앱을 다시 사용할 수 있나요? 취소 코드가 사라집니다.'))return;
      await navigator.locks.request('memory-receive',function(){
        if(readLocal(WAIT,{}).cancelled!==pending.cancelled)throw Error('stale');
        localStorage.removeItem(WAIT);location.reload();
      });
    });
    return;
  }
  var box=transferScreen('새 앱 · 기기 교체','등록되지 않은 설치입니다. 요청 코드를 복사한 뒤 기존 앱의 설정 → 기기 교체에서 승인하세요. 같은 동기화 코드를 사용해야 합니다. 코드는 공유하지 마세요.',pending.request);
  async function finish(cancel){
    var input=prompt('기존 앱의 승인 코드를 붙여넣으세요.');
    if(!input)return;
    if(input.length>2048)throw Error('size');
    var token=await transferCipher(pending.nonce,'approval',input.trim(),true);
    if(token.generation!==pending.generation||!token.device||!navigator.locks)throw Error('invalid');
    await navigator.locks.request('memory-receive',async function(){
      if(localStorage.getItem(COMPACT_STATE)||readLocal(WAIT,{}).nonce!==pending.nonce||studyProtected())throw Error('stale');
      if(cancel){
        if(!confirm('이 요청을 무효화하고 기존 앱으로 돌아갈까요?'))return;
        if(pending.previous)localStorage.setItem(DEVICE_KEY,pending.previous);
        else localStorage.removeItem(DEVICE_KEY);
        localStorage.setItem(WAIT,JSON.stringify({generation:generation,cancelled:token.undo}));
        location.reload();return;
      }
      if(hasData(snapshot())&&!confirm('새 앱에만 있던 로컬 기록은 별도로 남으며 합쳐지지 않습니다. 새 앱에서 공부한 적이 있다면 취소하세요. 기존 앱 기록으로 전환할까요?'))return;
      var result=await request('get',null,null,token),info=result.compact;
      if(!info||info.profile.generation!==token.generation||info.profile.slot!==token.slot||
         info.slots.some(function(slot,i){return slot.sequence<token.seen[i];})||
         window.SyncIntegrity.inspect(result.data).conflictCount)throw Error('profile');
      if(localStorage.getItem(COMPACT_STATE)||readLocal(WAIT,{}).nonce!==pending.nonce)throw Error('stale');
      // Stage only the compact namespace. Registration is committed last; retries are read-only.
      DATA_KEYS.forEach(function(k){rawSet.call(localStorage,compactStorageKey(token.generation,k),result.data[k]);});
      localStorage.setItem(DEVICE_KEY,token.device);
      persistCompact(Object.assign({},info.state,{seen:info.slots.map(function(slot){return slot.sequence;}),revisions:info.revisions}));
      localStorage.removeItem(WAIT);
      location.reload();
    });
  }
  moveButton(box,'교체 완료',function(){return finish(false);});
  moveButton(box,'교체 취소',function(){return finish(true);});
}

window.addEventListener('storage',function(e){if(e.key===SENT&&e.newValue)location.reload();});
function start(){
  if(retired()){sentScreen();return;}
  if(compactState)localStorage.removeItem(WAIT);
  if(!syncCode){if(studyProtected()){loadApp();return;}showCodeEntry();return;}connectAndLoad();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
