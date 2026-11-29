/* Durable user changes. Histories merge by causal ancestry, never by wall-clock winners. */
(function(root){
'use strict';
var fields=['en','ko','context','priority','priorityAssessment','chapterId','bookmarked'];
var compactFields=fields.concat('contextNeedsReview','contextUserEdited');
function clone(x){return JSON.parse(JSON.stringify(x));}
function uid(){return typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);}
function key(c){return c.userCardKey||'id:'+typeof c.id+':'+c.id;}
function history(s){return s.compactEdits?.heads||(Array.isArray(s.editHistory)?s.editHistory:[]);}
function observes(a,b){
 return Object.keys(a).every(function(actor){return (b[actor]||0)>=a[actor];})&&
  Object.keys(b).some(function(actor){return (b[actor]||0)>(a[actor]||0);});
}
function joinClock(a,b){
 var result=Object.create(null);
 [a,b].forEach(function(clock){Object.keys(clock).forEach(function(actor){result[actor]=Math.max(result[actor]||0,clock[actor]);});});
 return Object.fromEntries(Object.entries(result).sort());
}
function latestHeads(events){
 var groups=new Map();
 events.forEach(function(event){
  var group=JSON.stringify([event.entity,event.field]);
  if(!groups.has(group))groups.set(group,new Map());
  groups.get(group).set(event.id,event);
 });
 return Array.from(groups.values()).flatMap(function(group){
  var list=Array.from(group.values());
  return list.filter(function(event){return !list.some(function(other){return observes(event.version,other.version);});});
 }).sort(function(a,b){return a.id.localeCompare(b.id);});
}
// Only a verified, settled snapshot can define the initial shared revision.
function compact(state,generation){
 if(state.compactEdits)throw Error('Already migrated');
 var result=clone(state);
 if((state.editConflicts||[]).length||(state.identityConflicts||[]).length||(state.templateConflicts||[]).length){
  throw Error('Resolve existing conflicts before migration');
 }
 var projected=project(clone(state),state);
 if(projected.editConflicts.length||projected.identityConflicts.length||
    !same(projected.cards,state.cards)||!same(projected.deletedCards,state.deletedCards||[])){
  throw Error('Card history does not match materialized state');
 }
 var heads=[];
 result.cards.forEach(function(card){
  var selected=history(state).filter(function(e){return e.entity===key(card)&&e.field!=='$presence'&&same(e.value,card[e.field]);});
  fields.forEach(function(field){
   var events=selected.filter(function(e){return e.field===field;});
   var event=userEvent(state,card,field)||events[events.length-1];
   if(!event||event.origin==='legacy-import'&&!card.businessTemplateKey&&!event.userContext)return;
   var head={id:uid(),entity:key(card),cardId:card.id,field:field,value:clone(event.value),version:{},
    device:event.device,origin:event.origin,userContext:event.userContext};
   ['templateBase','templateResolution'].forEach(function(name){if(Object.hasOwn(event,name))head[name]=clone(event[name]);});
   heads.push(head);
  });
 });
 (state.deletedCards||[]).forEach(function(deleted){
  var c=deleted.card;
  heads.push({id:uid(),entity:deleted.entity,cardId:c.id,field:'$presence',value:{present:false,
   card:{id:c.id,userCardKey:c.userCardKey,businessTemplateKey:c.businessTemplateKey}},version:{},device:'import'});
 });
 result.compactEdits={generation:generation,clock:{},heads:latestHeads(heads)};
 delete result.editHistory;
 delete result.deletedCards;
 return project(result,result);
}
function same(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function frontier(list){var used=new Set();list.forEach(function(e){(e.parents||[]).forEach(function(p){used.add(p);});});return list.filter(function(e){return !used.has(e.id);}).map(function(e){return e.id;});}
function record(s,c,field,value,device,origin,before){
 if(s.compactEdits){
  var actor=root.localStorage?.getItem('memory_edit_device_v1')||device||'template',meta=s.compactEdits;
  var version=joinClock(meta.clock,{[actor]:(meta.clock[actor]||0)+1});
  var compactEvent={id:uid(),entity:key(c),cardId:c.id,field:field,value:clone(value===undefined?null:value),
   version:version,device:actor,origin:origin||'user',userContext:field==='context'&&c.contextUserEdited===true};
  var compactBaseline=s.templateBaselines?.[c.businessTemplateKey];
  if(compactEvent.origin==='user'&&compactBaseline&&Object.hasOwn(compactBaseline,field))compactEvent.templateBase=clone(compactBaseline[field]);
  meta.clock=version;
  meta.heads=latestHeads(meta.heads.concat(compactEvent));
  return compactEvent;
 }
 s.editHistory=history(s).slice();
 var event={id:device?uid():'legacy:'+JSON.stringify([key(c),field,value]),entity:key(c),cardId:c.id,templateKey:c.businessTemplateKey||null,field:field,value:clone(value===undefined?null:value),parents:device?frontier(s.editHistory):[],at:device?Date.now():0,device:device||'import',origin:origin||(device?'user':'legacy-import'),userContext:field==='context'&&c.contextUserEdited===true};
 if(before!==undefined)event.before=clone(before);
 var baseline=s.templateBaselines&&s.templateBaselines[c.businessTemplateKey];
 if(event.origin==='user'&&baseline&&Object.prototype.hasOwnProperty.call(baseline,field))event.templateBase=clone(baseline[field]);
 s.editHistory.push(event);return event;
}
function template(c,templates){return templates.find(function(t){return c.businessTemplateKey?t.key===c.businessTemplateKey:t.en===c.en;});}
function seed(s,templates,isDefault){
 if(!s||s.compactEdits||!Array.isArray(s.cards))return s;
 s.editHistory=history(s);
 s.cards.forEach(function(c){
  var t=template(c,templates),known=history(s).filter(function(e){return e.entity===key(c);});
  if(!t){if(!known.length){record(s,c,'$presence',{present:true,card:clone(c)});fields.forEach(function(f){if(c[f]!==undefined)record(s,c,f,c[f]);});}return;}
  ['en','ko','context','priority'].forEach(function(f){
   if(known.some(function(e){return e.field===f;})||c[f]===undefined||same(c[f],t[f])||(s.templateBaselines&&s.templateBaselines[t.key]&&same(c[f],s.templateBaselines[t.key][f])))return;
   if(f==='ko'&&c.ko===t.ko_before)return;
   if(f==='context'&&!c.contextUserEdited&&isDefault&&isDefault(t.en,c.context))return;
   record(s,c,f,c[f]);
  });
 });return s;
}
function track(previous,next,device){
 if(next.compactEdits){
  if(previous.cards.length===next.cards.length&&previous.cards.every(function(c,index){
   var current=next.cards[index];
   return key(c)===key(current)&&compactFields.every(function(field){return same(c[field],current[field]);});
  }))return next;
  next.compactEdits=clone(next.compactEdits);
 }else next.editHistory=history(previous).concat(history(next).filter(function(e){return !history(previous).some(function(p){return p.id===e.id;});}));
 var trackedFields=next.compactEdits?compactFields:fields;
 var before=new Map((previous.cards||[]).map(function(c){return [key(c),c];}));
 var after=new Set();
 next.cards.forEach(function(c){
  var prior=before.get(key(c));
  if(!prior){if(!c.userCardKey)c.userCardKey=uid();record(next,c,'$presence',{present:true,card:clone(c)},device);}
  after.add(key(c));
  trackedFields.forEach(function(f){if((!prior&&c[f]!==undefined)||(prior&&!same(prior[f],c[f])))record(next,c,f,c[f],device,f==='context'&&prior&&prior.en!==c.en&&!c.contextUserEdited?'english-derived':undefined,prior?prior[f]:null);});
 });
 (previous.cards||[]).forEach(function(c){if(!after.has(key(c)))record(next,c,'$presence',{present:false,card:clone(c)},device);});
 return project(next,next);
}
function project(state,preferred){
 var events=history(state),byId=new Map(events.map(function(e){return [e.id,e];})),memo=new Map();
 function ancestor(a,b){var token=a+'|'+b;if(memo.has(token))return memo.get(token);var seen=new Set(),todo=[b],found=false;while(todo.length){var id=todo.pop();if(id===a){found=true;break;}if(seen.has(id))continue;seen.add(id);var e=byId.get(id);if(e)todo.push.apply(todo,e.parents||[]);}memo.set(token,found);return found;}
 if(state.compactEdits)ancestor=function(a,b){return a===b||observes(byId.get(a).version,byId.get(b).version);};
 var entities=new Map();events.forEach(function(e){if(!entities.has(e.entity))entities.set(e.entity,{});var groups=entities.get(e.entity);(groups[e.field]||(groups[e.field]=[])).push(e);});
 var records=new Map((state.cards||[]).map(function(c){return [key(c),c];})),pref=new Map((preferred.cards||[]).map(function(c){return [key(c),c];}));
 var deleted=[],conflicts=[];
 entities.forEach(function(groups,entity){
  var pres=groups.$presence||[],snap=pres.find(function(e){return e.value&&e.value.card;});
  var c=records.get(entity)||(snap?clone(snap.value.card):null);if(!c)return;
  var isPresent=true,deleteHead=null;
  Object.keys(groups).forEach(function(f){
   var heads=groups[f].filter(function(e){return !groups[f].some(function(other){return other.id!==e.id&&ancestor(e.id,other.id);});});
   var distinct=[];heads.forEach(function(e){if(!distinct.some(function(x){return same(x.value,e.value);}))distinct.push(e);});
   var preferredCard=pref.get(entity),chosen=heads.find(function(e){return f==='$presence'?e.value.present===!!preferredCard:preferredCard&&same(e.value,preferredCard[f]);})||heads.slice().sort(function(a,b){return a.id.localeCompare(b.id);})[0];
   if(f==='$presence'){
    if(heads.some(function(e){return e.value.present===false;})){isPresent=false;deleteHead=heads.find(function(e){return e.value.present===false;});}else isPresent=chosen.value.present;
   }else {
    if(state.compactEdits&&chosen.value===null&&['contextNeedsReview','contextUserEdited'].includes(f))delete c[f];
    else c[f]=clone(chosen.value);
    if(f==='context'&&(chosen.userContext||chosen.device!=='import'&&chosen.origin!=='english-derived'&&chosen.origin!=='template-default-migration'))c.contextUserEdited=true;}
   if(distinct.length>1)conflicts.push({entity:entity,cardId:c.id,field:f,variants:clone(heads),chosen:chosen.id});
  });
  if(deleteHead){var concurrent=events.filter(function(e){return e.entity===entity&&e.field!=='$presence'&&!ancestor(e.id,deleteHead.id)&&!ancestor(deleteHead.id,e.id);});if(concurrent.length)conflicts.push({entity:entity,cardId:c.id,field:'$presence',variants:[clone(deleteHead)].concat(clone(concurrent)),chosen:deleteHead.id});}
  if(isPresent)records.set(entity,c);else{records.delete(entity);deleted.push({entity:entity,card:clone(c)});}
 });
 // Numeric ID collisions between independent additions are retained for explicit review.
 var active=[],ids=new Map(),identityConflicts=[];
 records.forEach(function(c){if(ids.has(c.id)){var other=ids.get(c.id);identityConflicts.push({cardId:c.id,cards:[clone(other),clone(c)]});}else{ids.set(c.id,c);active.push(c);}});
 if(state.compactEdits){
  state.compactEdits.heads=state.compactEdits.heads.map(function(head){
   if(head.field!=='$presence'||!head.value.card)return head;
   var conflict=conflicts.some(function(c){return c.entity===head.entity&&c.field==='$presence';});
   if(conflict){
    var deletedCard=deleted.find(function(entry){return entry.entity===head.entity;});
    if(deletedCard&&!head.value.present)return Object.assign({},head,{value:{present:false,card:deletedCard.card}});
    return head;
   }
   var card=head.value.card;
   // Keep the full candidate only while an identity collision hides it from active cards.
   if(head.value.present&&identityConflicts.some(function(item){return item.cardId===card.id;})){
    return Object.assign({},head,{value:{present:true,card:clone(records.get(head.entity)||card)}});
   }

   return Object.assign({},head,{value:{present:head.value.present,card:{id:card.id,userCardKey:card.userCardKey,businessTemplateKey:card.businessTemplateKey}}});
  }).filter(function(head){
   return head.field==='$presence'||records.has(head.entity)||conflicts.some(function(c){return c.entity===head.entity&&c.field==='$presence';});
  });
  deleted=deleted.map(function(d){
   if(conflicts.some(function(c){return c.entity===d.entity&&c.field==='$presence';}))return d;
   return {entity:d.entity,card:{id:d.card.id,userCardKey:d.card.userCardKey,businessTemplateKey:d.card.businessTemplateKey}};
  });
 }
 state.cards=active;state.deletedCards=deleted;state.editConflicts=conflicts;state.identityConflicts=(state.identityConflicts||[]).concat(identityConflicts).filter(function(x,i,a){return a.findIndex(function(y){return same(x,y);})===i;});
 return state;
}
// Scheduling fields move together. Other study fields have their own revision.
var studyGroups={schedule:['stage','dueAt'],tested:['lastTestedAt'],wrong:['ngCount']};
function trackStudy(previous,next,resetWrong){
 var priorCards=new Map(previous.cards.map(function(c){return [key(c),c];}));
 next.cards.forEach(function(c){
  var old=priorCards.get(key(c));if(!old)return;
  Object.keys(studyGroups).forEach(function(group){
   if(!studyGroups[group].some(function(f){return !same(old[f],c[f]);}))return;
   var before=(old.studyVersions||{})[group];
   c.studyVersions=Object.assign({},c.studyVersions);
   var version={at:Math.max(Date.now(),(before?before.at:Number(old.lastTestedAt)||0)+1),id:uid()};
   c.studyVersions[group]=Object.assign({},version);
   if(group==='wrong'){
    var previousWrong=old.wrongHistory||{base:{at:Number(old.lastTestedAt)||0,count:Number(old.ngCount)||0},events:[]};
    c.wrongHistory={base:previousWrong.base,events:previousWrong.events.concat(Object.assign(version,
     resetWrong?{reset:true}:{delta:(Number(c.ngCount)||0)-(Number(old.ngCount)||0)}))};
   }
  });
 });
}
function studyVersion(c,group){
 return (c.studyVersions||{})[group]||{at:Number(c.lastTestedAt)||0,id:''};
}
function mergeStudy(a,b,preferSecondOnTie){
 var card=Object.assign({},a);
 var versions={};
 Object.keys(studyGroups).forEach(function(group){
  var va=studyVersion(a,group),vb=studyVersion(b,group);
  var order=vb.at-va.at||vb.id.localeCompare(va.id);
  var chosen=order>0||order===0&&preferSecondOnTie?b:a;
  studyGroups[group].forEach(function(f){
   if(chosen[f]!==undefined)card[f]=chosen[f];
   else if((chosen===a?b:a)[f]!==undefined)card[f]=(chosen===a?b:a)[f];
  });
  if((chosen.studyVersions||{})[group])versions[group]=chosen.studyVersions[group];
 });
 if(a.wrongHistory||b.wrongHistory){
  var ah=a.wrongHistory||{base:{at:Number(a.lastTestedAt)||0,count:Number(a.ngCount)||0},events:[]};
  var bh=b.wrongHistory||{base:{at:Number(b.lastTestedAt)||0,count:Number(b.ngCount)||0},events:[]};
  var base=!a.wrongHistory?bh.base:!b.wrongHistory?ah.base:
   bh.base.at>ah.base.at||bh.base.at===ah.base.at&&bh.base.count>ah.base.count?bh.base:ah.base;
  var events=Array.from(new Map(ah.events.concat(bh.events).map(function(event){return [event.id,event];})).values())
   .sort(function(x,y){return x.at-y.at||x.id.localeCompare(y.id);});
  var legacy=!a.wrongHistory?ah:!b.wrongHistory?bh:null;
  if(legacy&&events.length&&legacy.base.at>events[events.length-1].at)base=legacy.base;
  card.wrongHistory={base:base,events:events};
  card.ngCount=events.reduce(function(count,event){
   if(event.at<base.at)return count;
   return event.reset?0:Math.max(0,count+event.delta);
  },base.count);
 }
 if(Number.isFinite(a.lastTestedAt)&&Number.isFinite(b.lastTestedAt)){
  card.lastTestedAt=Math.max(a.lastTestedAt,b.lastTestedAt);
 }
 if(a.everAnswered||b.everAnswered)card.everAnswered=true;
 var correct=[a.firstCorrectAt,b.firstCorrectAt].filter(function(at){return Number.isFinite(at)&&at>0;});
 if(correct.length)card.firstCorrectAt=Math.min.apply(null,correct);
 if(Object.keys(versions).length)card.studyVersions=versions;
 else delete card.studyVersions;
 return card;
}
function merge(local,remote,preferLocal){
 var out=Object.assign({},remote,local),map=new Map();
 if(local.compactEdits||remote.compactEdits){
  if(!local.compactEdits||!remote.compactEdits||local.compactEdits.generation!==remote.compactEdits.generation)throw Error('Incompatible card generations');
  out.compactEdits={generation:local.compactEdits.generation,clock:joinClock(local.compactEdits.clock,remote.compactEdits.clock),
   heads:latestHeads(history(remote).concat(history(local)))};
  var preferred=preferLocal?local:remote;
  out.templateBaselines=preferred.templateBaselines;
  var recorded=(local.templateConflicts||[]).concat(remote.templateConflicts||[]);
  out.templateConflicts=recorded.filter(function(conflict,index){
   return recorded.findIndex(function(other){return same(conflict,other);})===index&&
    !out.compactEdits.heads.some(function(head){
     return head.entity===conflict.entity&&head.field===conflict.field&&head.templateResolution&&
      same(head.templateResolution.codex,conflict.codex);
    });
  });
 }else{
  history(remote).concat(history(local)).forEach(function(e){map.set(e.id,e);});out.editHistory=Array.from(map.values());
 }
 var list=preferLocal?(local.cards||[]).concat(remote.cards||[]):(remote.cards||[]).concat(local.cards||[]),records=new Map();
 list.forEach(function(c){
  var entity=key(c),existing=records.get(entity);
  records.set(entity,existing?mergeStudy(existing,c,preferLocal):clone(c));
 });
 out.cards=Array.from(records.values());
 out.identityConflicts=(local.identityConflicts||[]).concat(remote.identityConflicts||[]);
 if(local.sentenceProposalIds||remote.sentenceProposalIds){
  out.sentenceProposalIds=Array.from(new Set((local.sentenceProposalIds||[]).concat(remote.sentenceProposalIds||[]))).sort();
 }
 out.nextId=Math.max(local.nextId||0,remote.nextId||0,...out.cards.map(function(c){return typeof c.id==='number'?c.id+1:0;}));
 return project(out,local);
}
function addRepositoryCard(state,card){
 record(state,card,'$presence',{present:true,card:clone(card)},'Codex','repository');
 fields.forEach(function(field){
  if(card[field]!==undefined)record(state,card,field,card[field],'Codex','repository',null);
 });
}
function repositoryEdit(state,card,field,before,value,conflict){
 if(state.compactEdits){
  if(conflict){
   var meta=state.compactEdits,actor='proposal:'+ (root.localStorage?.getItem('memory_edit_device_v1')||'repository');
   if(!history(state).some(function(e){return e.entity===key(card)&&e.field===field&&same(e.value,card[field]);})){
    record(state,card,field,card[field],'local','legacy-import');
   }
   var previous=history(state).slice();
   var head=record(state,card,field,value,'repository','repository');
   head.version={[actor]:(meta.clock[actor]||0)+1};
   meta.clock=joinClock(meta.clock,head.version);
   meta.heads=latestHeads(previous.concat(head));
  }else{
   record(state,card,field,value,'repository','repository');
   card[field]=value;
  }
  return true;
 }
 var entity=key(card),events=history(state),id='repository:'+JSON.stringify([entity,field,before,value]);
 if(events.some(function(e){return e.id===id;}))return false;
 if(conflict&&!events.some(function(e){return e.entity===entity&&e.field===field&&same(e.value,card[field]);})){
  record(state,card,field,card[field],'local','legacy-import');
 }
 record(state,card,field,value,'Codex','repository',before);
 var event=state.editHistory[state.editHistory.length-1];
 event.id=id;
 if(conflict)event.parents=events.filter(function(e){
  return e.entity===entity&&e.field===field&&same(e.value,before);
 }).map(function(e){return e.id;});
 else card[field]=value;
 return true;
}
function resolve(state,entity,field,value,device){
 var c=state.cards.find(function(c){return key(c)===entity;})||(state.deletedCards||[]).map(function(x){return x.card;}).find(function(c){return key(c)===entity;});
 if(!c)throw new Error('카드를 찾을 수 없습니다.');
 record(state,c,field,field==='$presence'?{present:!!value,card:clone(c)}:value,device,undefined,c[field]);return project(state,state);
}
function userEvent(state,c,field){
 return history(state).slice().reverse().find(function(e){
  return e.entity===key(c)&&e.field===field&&(e.origin==='user'||e.userContext===true)&&same(e.value,c[field]);
 });
}
function directEdit(state,c,field){return !!userEvent(state,c,field);}
function templateConflict(state,c,t,field){
 var event=userEvent(state,c,field);
 if(!event||same(c[field],t[field]))return null;
 var stored=state.templateBaselines&&state.templateBaselines[t.key];
 var known=event.templateResolution&&Object.prototype.hasOwnProperty.call(event.templateResolution,'codex')?
  event.templateResolution.codex:Object.prototype.hasOwnProperty.call(event,'templateBase')?event.templateBase:stored&&stored[field];
 if(known===undefined&&t.previousDefaults&&t.previousDefaults.length)known=t.previousDefaults[t.previousDefaults.length-1][field];
 if(known===undefined||same(known,t[field])||same(c[field],known))return null;
 return {entity:key(c),cardId:c.id,templateKey:t.key,field:field,base:known,app:c[field],codex:t[field]};
}
function resolveTemplate(state,conflict,value,device){
 var c=state.cards.find(function(card){return key(card)===conflict.entity;});
 var event;
 if(state.compactEdits){
  event=record(state,c,conflict.field,value,device);
  event.templateResolution={base:conflict.base,codex:conflict.codex};
  state=project(state,state);
 }else{
  state=resolve(state,conflict.entity,conflict.field,value,device);
  event=state.editHistory[state.editHistory.length-1];
 }
 event.templateResolution={base:conflict.base,codex:conflict.codex};
 state.templateBaselines[conflict.templateKey][conflict.field]=conflict.codex;
 state.templateConflicts=(state.templateConflicts||[]).filter(function(c){
  return c.entity!==conflict.entity||c.field!==conflict.field;
 });
 return state;
}
function defaults(state,templates,isDefault){
 seed(state,templates,isDefault);state.templateBaselines=state.templateBaselines||{};
 state.templateConflicts=[];
 state.cards.forEach(function(c){var t=template(c,templates);if(!t)return;var entity=key(c),priorEvents=history(state).filter(function(e){return e.entity===entity;}),hasUserPriority=priorEvents.some(function(e){return e.field==='priority'&&e.origin==='user';}),hasUserContent=priorEvents.some(function(e){return ['en','ko','context','priorityAssessment'].indexOf(e.field)!==-1&&(e.origin==='user'||e.userContext===true);}),knownMigratedContext=priorEvents.some(function(e){return e.field==='context'&&e.origin==='template-default-migration'&&same(e.value,c.context);}),legacyGrade=Array.isArray(t.legacyPriorityDefaults)&&t.legacyPriorityDefaults.indexOf(c.priority)!==-1,legacyGradeEvent=priorEvents.some(function(e){return e.field==='priority'&&e.origin==='legacy-import'&&same(e.value,c.priority);});
  if(!hasUserPriority&&!hasUserContent&&legacyGrade&&legacyGradeEvent&&c.en===t.en&&c.ko===t.ko&&(c.context===t.context||knownMigratedContext)){
   record(state,c,'priority',t.priority,'template-migration','template-default-migration');c.priority=t.priority;
  }
  var old=state.templateBaselines[t.key],next={};
  ['en','ko','context','priority'].forEach(function(f){
   var conflict=templateConflict(state,c,t,f);
   if(conflict){state.templateConflicts.push(conflict);next[f]=conflict.base;return;}
   next[f]=t[f];
   var events=history(state).filter(function(e){return e.entity===entity&&e.field===f;});
   var blocked=f==='context'&&directEdit(state,c,'en')||f==='priority'&&(directEdit(state,c,'en')||directEdit(state,c,'ko'));
   var known=old&&same(c[f],old[f])||(t.previousDefaults||[]).some(function(prior){return same(c[f],prior[f]);})||
    f==='ko'&&c.ko===t.ko_before;
   var user=userEvent(state,c,f);
   var acceptsDefault=user&&user.templateResolution&&same(user.value,user.templateResolution.codex);
   if(blocked||!known||same(c[f],t[f])||user&&!acceptsDefault)return;
   if(events.length||state.compactEdits)record(state,c,f,t[f],'template-migration','template-default-migration');
   c[f]=t[f];
  });
  var enEdited=history(state).some(function(e){return e.entity===key(c)&&e.field==='en';}),contextEdited=history(state).some(function(e){return e.entity===key(c)&&e.field==='context';});
  if(enEdited&&!contextEdited&&!c.contextUserEdited&&(c.context===t.context||(isDefault&&isDefault(t.en,c.context)))){var exact=templates.find(function(x){return x.en===c.en;});c.context=exact?exact.context:'';c.contextNeedsReview=!exact;if(state.compactEdits){
   record(state,c,'context',c.context,'template-migration','english-derived');
   record(state,c,'contextNeedsReview',c.contextNeedsReview,'template-migration','english-derived');
  }}
  var contextWasManuallyEdited=c.contextUserEdited===true||history(state).some(function(e){return e.entity===key(c)&&e.field==='context'&&(e.userContext===true||e.device!=='import'&&e.origin!=='english-derived'&&e.origin!=='template-default-migration');});
  var knownSystemContext=history(state).some(function(e){return e.entity===entity&&e.field==='context'&&e.origin==='template-default-migration'&&same(e.value,c.context);});
  if(!contextWasManuallyEdited&&c.en===t.en&&c.context!==t.context&&(knownSystemContext||isDefault&&isDefault(t.en,c.context))){
   record(state,c,'context',t.context,'template-migration','template-default-migration');
   c.context=t.context;delete c.contextNeedsReview;
   if(state.compactEdits)record(state,c,'contextNeedsReview',null,'template-migration','template-default-migration');
  }
  state.templateBaselines[t.key]=next;
 });return state;
}
function patch(state,templates){
 if((state.editConflicts||[]).length||(state.identityConflicts||[]).length||(state.templateConflicts||[]).length)throw new Error('CONFLICT: resolve card edit or identity conflicts before template export');
 var changes=[];
 state.cards.forEach(function(c){var t=template(c,templates),edited=state.compactEdits||history(state).some(function(e){return e.entity===key(c);});if(!edited)return;if(c.contextNeedsReview)throw new Error('CONFLICT: modified English has no reviewed context');var after={en:c.en,ko:c.ko,context:c.context||'',priority:c.priority||'supplementary'};var assessment=c.priorityAssessment;if(assessment&&assessment.version===1&&assessment.en===c.en&&assessment.ko===c.ko&&assessment.context===c.context&&assessment.priority===after.priority)after.priorityAssessment=clone(assessment);var assessmentChanged=!!(after.priorityAssessment&&(!t||t.reason!==after.priorityAssessment.reason||!same(t.coverageAreas||[],after.priorityAssessment.coverageAreas||[])||!same(t.coveragePurposes||[],after.priorityAssessment.coveragePurposes||[])));if(!t||['en','ko','context','priority'].some(function(f){return after[f]!==t[f];})||assessmentChanged)changes.push({key:t?t.key:'user-'+key(c),operation:'upsert',before:t?{en:t.en,ko:t.ko,context:t.context,priority:t.priority}:null,after:after});});
 (state.deletedCards||[]).forEach(function(d){var t=template(d.card,templates);if(t)changes.push({key:t.key,operation:'delete',before:{en:t.en,ko:t.ko,context:t.context,priority:t.priority}});});
 if(new Set(changes.map(function(c){return c.key;})).size!==changes.length)throw new Error('CONFLICT: multiple edited cards map to the same template key');
 return {kind:'memory-app-template-patch',version:1,createdAt:Date.now(),changes:changes};
}
var api={compact:compact,fields:fields,key:key,seed:seed,track:track,merge:merge,project:project,resolve:resolve,defaults:defaults,patch:patch,trackStudy:trackStudy,templateConflict:templateConflict,resolveTemplate:resolveTemplate,addRepositoryCard:addRepositoryCard,repositoryEdit:repositoryEdit};
if(typeof module==='object'&&module.exports)module.exports=api;else root.CardOverrides=api;
})(typeof window!=='undefined'?window:globalThis);
