(function(root){
'use strict';
const words=typeof module==='object'&&module.exports?require('./word-quiz.js'):root.MemoryWordQuiz;
function verifyWordJournal(left,right){
  for(const key of Object.keys(left)){
    if(words.isJournalKey(key)&&Object.hasOwn(right,key)&&
        JSON.stringify(left[key])!==JSON.stringify(right[key]))throw Error('Conflicting word quiz record');
  }
  words.validateJournals({...left,...right});
}
// Daily counters are independent per device. Replaying an old backup or
// receiving the same compact slot twice cannot increase a counter.
function mergeCivilization(out,left,right){
  for(const key of new Set([...Object.keys(left),...Object.keys(right)])){
    if(!key.startsWith('civ1:'))continue;
    const counts=[left[key],right[key]].filter(n=>Number.isSafeInteger(n)&&n>=0);
    if(counts.length)out[key]=Math.max(...counts);
  }
}
function create(DATA_KEYS,CardOverrides,templates=[],isDefault){
function mergeSettings(localRaw,remoteRaw,preferLocal){
  var defaults={tense:true,number:true,modal:true,article:true,preposition:true},local={},remote={};
  try{local=localRaw?JSON.parse(localRaw):{};}catch(e){return localRaw;}
  try{remote=remoteRaw?JSON.parse(remoteRaw):{};}catch(e){}
  if(!local||typeof local!=='object'||Array.isArray(local))local={};
  if(!remote||typeof remote!=='object'||Array.isArray(remote))remote={};
  verifyWordJournal(local,remote);
  var merged=preferLocal?Object.assign({},remote,local):Object.assign({},local,remote);
  mergeCivilization(merged,local,remote);
  var opts=preferLocal?Object.assign({},defaults,remote.grammarOptions||{},local.grammarOptions||{}):Object.assign({},defaults,local.grammarOptions||{},remote.grammarOptions||{});
  Object.keys(defaults).forEach(function(k){if(typeof opts[k]!=='boolean')opts[k]=true;});
  merged.grammarOptions=opts;
  function events(s){return Array.isArray(s.manualCorrectEvents)?s.manualCorrectEvents.filter(function(id){return typeof id==='string';}):[];}
  function baseline(s,list){return Math.max(0,(Number(s.manualCorrectTotal)||Number(s.manualCorrectCount)||0)-new Set(list).size);}
  var le=events(local),re=events(remote),ids=Array.from(new Set(le.concat(re))).sort();
  if(ids.length)merged.manualCorrectEvents=ids;
  if(ids.length||local.manualCorrectTotal!==undefined||remote.manualCorrectTotal!==undefined){
    merged.manualCorrectTotal=Math.max(baseline(local,le),baseline(remote,re))+ids.length;
  }
  return JSON.stringify(merged);
}
function mergeHistory(localRaw,remoteRaw){
  function parse(raw){if(!raw)return{version:1,records:[]};try{var x=JSON.parse(raw);return Array.isArray(x)?{version:1,records:x}:x&&Array.isArray(x.records)?x:null;}catch(e){return null;}}
  var l=parse(localRaw),r=parse(remoteRaw);if(!l)return localRaw;if(!r)return localRaw||remoteRaw;
  var map={};l.records.concat(r.records).forEach(function(rec){
    if(!rec||rec.cardId==null||!rec.errorType)return;
    var id=rec.id||JSON.stringify([rec.cardId,rec.errorType]);
    if(!map[id])map[id]={id:id,cardId:rec.cardId,errorType:rec.errorType,referenceAnswer:rec.referenceAnswer||'',actualAnswer:rec.actualAnswer||'',count:0,firstAt:rec.firstAt||0,lastAt:rec.lastAt||0,occurrences:[]};
    var target=map[id],seen={};
    function eventKey(o){return o&&o.id?'id:'+o.id:'anon:'+JSON.stringify([o&&o.at,o&&o.referenceAnswer,o&&o.actualAnswer,o&&o.reason]);}
    target.occurrences.forEach(function(o){seen[eventKey(o)]=1;});
    (Array.isArray(rec.occurrences)?rec.occurrences:[]).forEach(function(o){if(o){var key=eventKey(o);if(!seen[key]){seen[key]=1;target.occurrences.push(o);}}});
    target.count=Math.max(target.count,rec.count||0);
    if(rec.firstAt&&(!target.firstAt||rec.firstAt<target.firstAt)){target.firstAt=rec.firstAt;target.referenceAnswer=rec.referenceAnswer||target.referenceAnswer;}
    if((rec.lastAt||0)>=target.lastAt){target.lastAt=rec.lastAt||target.lastAt;target.actualAnswer=rec.actualAnswer||target.actualAnswer;}
  });
  var records=Object.keys(map).map(function(id){var x=map[id];x.occurrences.sort(function(a,b){return(a.at||0)-(b.at||0);});if(x.occurrences.length){x.count=Math.max(x.count||0,x.occurrences.length);x.firstAt=x.occurrences[0].at||x.firstAt;x.lastAt=x.occurrences[x.occurrences.length-1].at||x.lastAt;x.referenceAnswer=x.occurrences[0].referenceAnswer||x.referenceAnswer;x.actualAnswer=x.occurrences[x.occurrences.length-1].actualAnswer||x.actualAnswer;}return x;});
  return JSON.stringify({version:1,records:records});
}
function mergeRecordArrays(localList,remoteList,preferLocal){
  var out=Array.isArray(remoteList)?remoteList.slice():[],positions={};
  function key(item){return item&&item.id!=null?'id:'+typeof item.id+':'+String(item.id):'value:'+JSON.stringify(item);}
  out.forEach(function(item,i){positions[key(item)]=i;});
  (Array.isArray(localList)?localList:[]).forEach(function(item){
    var k=key(item);
    if(Object.prototype.hasOwnProperty.call(positions,k)){if(preferLocal)out[positions[k]]=item;}
    else{positions[k]=out.length;out.push(item);}
  });
  return out;
}
function mergeWrappedRecords(localRaw,remoteRaw,listKey){
  var local,remote;
  try{local=localRaw?JSON.parse(localRaw):{};}catch(e){return localRaw;}
  try{remote=remoteRaw?JSON.parse(remoteRaw):{};}catch(e){return localRaw||remoteRaw;}
  if(!local||typeof local!=='object'||Array.isArray(local)||!remote||typeof remote!=='object'||Array.isArray(remote))return localRaw||remoteRaw;
  var merged=Object.assign({},remote,local);
  merged[listKey]=mergeRecordArrays(local[listKey],remote[listKey],true);
  if(typeof local.nextId==='number'||typeof remote.nextId==='number')merged.nextId=Math.max(local.nextId||0,remote.nextId||0);
  return JSON.stringify(merged);
}
function mergeNotes(localRaw,remoteRaw){
  var local,remote;
  try{local=localRaw?JSON.parse(localRaw):{};}catch(e){return localRaw;}
  try{remote=remoteRaw?JSON.parse(remoteRaw):{};}catch(e){return localRaw||remoteRaw;}
  if(!local||typeof local!=='object'||Array.isArray(local)||!remote||typeof remote!=='object'||Array.isArray(remote))return localRaw||remoteRaw;
  var merged=Object.assign({},remote,local);
  Object.keys(remote).forEach(function(cardId){merged[cardId]=mergeRecordArrays(local[cardId],remote[cardId],true);});
  Object.keys(local).forEach(function(cardId){merged[cardId]=mergeRecordArrays(local[cardId],remote[cardId],true);});
  return JSON.stringify(merged);
}
function mergePlainArrays(localRaw,remoteRaw,preferLocal){
  var local,remote;
  try{local=localRaw?JSON.parse(localRaw):[];}catch(e){return localRaw;}
  try{remote=remoteRaw?JSON.parse(remoteRaw):[];}catch(e){return localRaw||remoteRaw;}
  if(!Array.isArray(local)||!Array.isArray(remote))return localRaw||remoteRaw;
  return JSON.stringify(mergeRecordArrays(local,remote,preferLocal));
}
function mergeDataValue(key,localRaw,remoteRaw,preferLocal,unionRecords){
  if(key==='srs_cards_v2'&&CardOverrides){
    try{
      var l=JSON.parse(localRaw||'{"cards":[]}'),r=JSON.parse(remoteRaw||'{"cards":[]}');
      if(Array.isArray(l.cards)&&Array.isArray(r.cards)){
        CardOverrides.seed(l,templates,isDefault);
        CardOverrides.seed(r,templates,isDefault);
        return JSON.stringify(CardOverrides.merge(l,r,preferLocal));
      }
    }catch(e){if(localRaw?.includes('\"compactEdits\"')||remoteRaw?.includes('\"compactEdits\"'))throw e;console.warn('[Memory sync] Card edit merge failed; keeping local data.',e);return localRaw||remoteRaw;}
  }
  if(key==='srs_settings_v1')return mergeSettings(localRaw,remoteRaw,preferLocal);
  if(key==='srs_trends_v1'||key==='srs_biz_sessions_v1')return mergePlainArrays(localRaw,remoteRaw,preferLocal);
  if(!unionRecords)return preferLocal?localRaw:remoteRaw;
  if(key==='srs_cards_v2')return mergeWrappedRecords(localRaw,remoteRaw,'cards');
  if(key==='srs_chapters_v1')return mergeWrappedRecords(localRaw,remoteRaw,'chapters');
  if(key==='srs_notes_v1')return mergeNotes(localRaw,remoteRaw);
  return preferLocal?localRaw:remoteRaw;
}
function mergeSnapshots(local,remote,preferLocal,unionRecords,localKeys){
  var out={};
  DATA_KEYS.forEach(function(k){
    var hasLocal=Object.prototype.hasOwnProperty.call(local||{},k),hasRemote=Object.prototype.hasOwnProperty.call(remote||{},k);
    if(hasLocal&&hasRemote)out[k]=mergeDataValue(k,local[k],remote[k],preferLocal&&(!localKeys||localKeys.has(k)),unionRecords);
    else if(hasLocal||hasRemote){
      out[k]=hasLocal?local[k]:remote[k];
      if(k==='srs_settings_v1')words.validateJournals(JSON.parse(out[k]));
    }
  });
  var lh=(local||{}).srs_error_history_v1,rh=(remote||{}).srs_error_history_v1;
  if(lh||rh){var merged=mergeHistory(lh,rh);if(merged)out.srs_error_history_v1=merged;}
  return out;
}
function compactSnapshots(slots){
  var valid=slots.filter(Boolean).sort(function(a,b){return a.slot-b.slot;});
  if(!valid.length)throw Error('Missing compact snapshots');
  if(valid.length===1){
    words.validateJournals(JSON.parse(valid[0].data.srs_settings_v1||'{}'));
    return valid[0].data;
  }
  var left=valid[0],right=valid[1],preferred=new Set();
  DATA_KEYS.forEach(function(key){
    var a=left.revisions[key]||[0,0],b=right.revisions[key]||[0,0];
    if(a[0]>b[0]||a[0]===b[0]&&a[1]>b[1])preferred.add(key);
  });
  var result=mergeSnapshots(left.data,right.data,true,false,preferred);
  result.__memorySyncSnapshotV1={version:1,keys:DATA_KEYS.slice().sort()};
  return result;
}
return {mergeSnapshots:mergeSnapshots,compactSnapshots:compactSnapshots};
}
if(typeof module==='object'&&module.exports)module.exports={create:create,mergeCivilization:mergeCivilization,verifyWordJournal:verifyWordJournal};
else root.MemorySyncMerge={create:create,mergeCivilization:mergeCivilization,verifyWordJournal:verifyWordJournal};
})(typeof window==='undefined'?globalThis:window);
