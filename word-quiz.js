(function(root){
'use strict';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const identity = /^(?:id:number:[1-9]\d*|[0-9a-f-]{36})$/i;
const word = /[\p{L}\p{M}\p{N}]/u;

function validateCard(card) {
  return card && identity.test(card.id ?? '') && (card.id.startsWith('id:') || uuid.test(card.id)) &&
    typeof card.en === 'string' && typeof card.ko === 'string';
}
function validRange(text, range, wholeWords) {
  if (!Array.isArray(range) || range.length !== 2) return false;
  const [start,end]=range;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start<0 || end<=start || end>text.length) return false;
  // DOM selections and String.slice index UTF-16. Reject split surrogate pairs;
  // reject ending just before a combining mark or a partial English word.
  const startsLowSurrogate = offset => /^[\uDC00-\uDFFF]$/.test(text.charAt(offset));
  if(startsLowSurrogate(start)||startsLowSurrogate(end)||/\p{M}/u.test(text.charAt(start))||
      /\p{M}/u.test(text.charAt(end)))return false;
  const selected=text.slice(start,end);
  if (!word.test(selected) || selected!==selected.trim() || /[\r\n]/.test(selected)) return false;
  if (!wholeWords) return true;
  const adjacentWord = /[\p{L}\p{M}\p{N}'’\-]/u;
  return !adjacentWord.test([...text.slice(0,start)].at(-1) ?? '') &&
    !adjacentWord.test([...text.slice(end)][0] ?? '');
}
function withoutEdgePunctuation(text,[start,end]) {
  const selected=text.slice(start,end);
  const leading=selected.match(/^[\p{P}\s]+/u)?.[0].length ?? 0;
  const trailing=selected.match(/[\p{P}\s]+$/u)?.[0].length ?? 0;
  return [start+leading,end-trailing];
}
function rangeSignature(card,entry) {
  const en=card?withoutEdgePunctuation(card.en,entry.en):entry.en;
  const ko=card?withoutEdgePunctuation(card.ko,entry.ko):entry.ko;
  return JSON.stringify([entry.cardId,entry.sourceSha256,en,ko]);
}
async function revision(card) {
  const bytes=new TextEncoder().encode(JSON.stringify([card.en,card.ko]));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}

async function define(card,{en,ko},id=crypto.randomUUID()) {
  if (!validateCard(card) || !uuid.test(id) || !validRange(card.en,en,true) || !validRange(card.ko,ko,false)) {
    throw Error('Invalid sentence range');
  }
  return {id,cardId:card.id,sourceSha256:await revision(card),en:withoutEdgePunctuation(card.en,en),ko:withoutEdgePunctuation(card.ko,ko)};
}

function parts(text,[start,end]) {
  return {before:text.slice(0,start),target:text.slice(start,end),after:text.slice(end)};
}

async function resolve(card,entry) {
  if (!validateCard(card) || !entry || entry.cardId!==card.id || !uuid.test(entry.id) ||
      !validRange(card.en,entry.en,true) || !validRange(card.ko,entry.ko,false) ||
      entry.sourceSha256!==await revision(card)) return null;
  return {id:entry.id,cardId:entry.cardId,en:parts(card.en,withoutEdgePunctuation(card.en,entry.en)),ko:parts(card.ko,withoutEdgePunctuation(card.ko,entry.ko))};
}

function deduplicate(prompts, normalizeEnglish) {
  const seen=new Set();
  return prompts.filter(prompt=>{
    const key=JSON.stringify([normalizeEnglish(prompt.en.target),
      prompt.ko.target.normalize('NFC').replace(/\s+/g,' ').trim()]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function render(prompt,{english,korean},revealed=false,clue='') {
  function line(container,part,targetLabel,className,text){
    const target=container.ownerDocument.createElement('span');
    target.className=className;
    target.textContent=text;
    if (targetLabel)target.setAttribute('aria-label',targetLabel);
    container.replaceChildren(part.before,target,part.after);
  }
  line(korean,prompt.ko,'','word-quiz-highlight',prompt.ko.target);
  line(english,prompt.en,revealed?'':'빈칸','word-quiz-blank',revealed?prompt.en.target:clue||'________');
}

const prefix='wordQuiz.v1:';
const legacyPrefix='wordQuizPrefs.v1:';
const gradePrefix='wordQuizGrade.v1:';
const japanesePrefix='japaneseQuiz.v1:';
const isEnglishJournalKey=key=>key.startsWith(prefix)||key.startsWith(legacyPrefix)||key.startsWith(gradePrefix);
const japaneseReviewPrefix='japaneseReview.v1:';
const meaningPrefix='japaneseMeaning.v1:';
const japaneseLiteralPrefix='japaneseLiteral.v1:';
const isJournalKey=key=>key.startsWith(readingPrefix)||key.startsWith(meaningPrefix)||key.startsWith(translationPrefix)||isEnglishJournalKey(key)||key.startsWith(japanesePrefix)||key.startsWith(japaneseReviewPrefix)||key.startsWith(japaneseLiteralPrefix);
const goodId=value=>typeof value==='string'&&uuid.test(value);
const keyEntry=(type,id)=>type==='grade'?gradePrefix+id:prefix+type+':'+id;
const eventOrder=(a,b)=>a.at-b.at||(a.id<b.id?-1:a.id>b.id?1:0);
function validManagement(entry,legacy){
  if(!goodId(entry?.target)||!Number.isSafeInteger(entry.at)||entry.at<=0||
      Object.keys(entry).length!==4)return false;
  const {field,value}=entry;
  if(field==='favorite')return typeof value==='boolean';
  if(field==='priority')return ['essential','important','supplementary'].includes(value)||(legacy&&value==='normal');
  return !legacy&&field==='schedule'&&value&&Object.keys(value).length===2&&
    Number.isInteger(value.stage)&&value.stage>=0&&value.stage<=9&&
    Number.isSafeInteger(value.dueAt)&&value.dueAt>=entry.at&&value.dueAt<=entry.at+3650*86400000;
}
function records(settings, japanese=false) {
  if(!settings||typeof settings!=='object'||Array.isArray(settings))throw Error('Invalid settings');
  const definitions=[],retired=new Set(),attempts=[],management=[];
  const eventIds=new Set();
  for(const [key,value] of Object.entries(settings)){
    if(!(japanese?key.startsWith(japanesePrefix):isEnglishJournalKey(key)))continue;
    const legacy=key.startsWith(legacyPrefix);
    const grade=key.startsWith(gradePrefix);
    const [type,id,...rest]=grade?['grade',key.slice(gradePrefix.length)]:
      legacy?['manage',key.slice(legacyPrefix.length)]:key.slice((japanese?japanesePrefix:prefix).length).split(':');
    if(rest.length||!goodId(id))throw Error('Invalid word record identity');
    if(type==='definition'&&value?.id===id&&(japanese?validJapaneseDefinition(value):
        typeof value.cardId==='string'&&/^[0-9a-f]{64}$/.test(value.sourceSha256??'')&&Array.isArray(value.en)&&Array.isArray(value.ko))){
      definitions.push(value);
    }else if(type==='retire'&&value===true){
      retired.add(id);
    }else if(type==='attempt'&&goodId(value?.target)&&Number.isSafeInteger(value.at)&&value.at>0&&
        ['correct','manual','wrong'].includes(value.verdict)&&[0,1,2].includes(value.retest)){
      attempts.push({...value,id});
    }else if(grade?goodId(value?.target)&&Number.isSafeInteger(value.at)&&value.at>0&&
        Object.keys(value).length===3&&typeof value.work==='boolean':type==='manage'&&validManagement(value,legacy)){
      if(eventIds.has(id))throw Error('Conflicting word management identity');
      eventIds.add(id);
      management.push(grade?{target:value.target,at:value.at,field:'work',value:value.work,id}:{...value,id});
    }else throw Error('Invalid word record');
  }
  const known=new Set(definitions.map(entry=>entry.id));
  if([...retired].some(id=>!known.has(id))||[...attempts,...management].some(entry=>!known.has(entry.target))){
    throw Error('Incomplete word records');
  }
  attempts.sort(eventOrder);
  management.sort(eventOrder);
  return {definitions,retired,attempts,management};
}
function append(settings, additions, japanese=false){
  if(!settings||typeof settings!=='object'||Array.isArray(settings))throw Error('Invalid settings');
  const next={...settings};
  for(const [type,id,value] of additions){
    const key=japanese?japanesePrefix+type+':'+id:keyEntry(type,id);
    if(Object.hasOwn(next,key)&&JSON.stringify(next[key])!==JSON.stringify(value)){
      throw Error('Conflicting word record');
    }
    next[key]=value;
  }
  records(next,japanese);
  return next;
}
function project(attempts,schedule,management=[]){
  const stats=new Map();
  const timeline=management.length?[...attempts,...management.filter(entry=>entry.field==='schedule')].sort(eventOrder):attempts;
  for(const entry of timeline){
    let state=stats.get(entry.target);
    if(!state){
      state={stage:0,dueAt:0,everAnswered:false,ngCount:0,firstCorrectAt:0,correct:0,wrong:0,manual:0,wrongCount:0,lastTestedAt:0};
      stats.set(entry.target,state);
    }
    if(entry.field==='schedule'){Object.assign(state,entry.value,{everAnswered:true});continue;}
    state.lastTestedAt=entry.at;
    if(entry.verdict==='wrong')state.wrongCount++;
    if(entry.retest)continue;
    if(entry.verdict==='wrong'){state.wrong++;state.ngCount++;}
    else{
      state.correct++;
      if(entry.verdict==='manual')state.manual++;
      if(!state.firstCorrectAt)state.firstCorrectAt=entry.at;
    }
    Object.assign(state,schedule(state,entry.verdict,entry.at));
  }
  return stats;
}
const rangeProposalKind='memory-app-word-quiz-range-candidates';
function rangeProposal(document){
  if(document?.kind!==rangeProposalKind||document.version!==1||!Array.isArray(document.entries)||
      !document.entries.length||document.entries.length>100)throw Error('Invalid word range proposal');
  const ids=new Set(), replacements=new Set();
  const entries=document.entries.map(entry=>{
    const {id,cardId,sourceSha256,en,ko,replaces}=entry??{};
    const range=value=>Array.isArray(value)&&value.length===2&&value.every(Number.isSafeInteger)&&value[0]>=0&&value[1]>value[0];
    if(!uuid.test(id??'')||typeof cardId!=='string'||!identity.test(cardId)||
        !/^[a-f0-9]{64}$/.test(sourceSha256??'')||!range(en)||!range(ko)||ids.has(id)||
        (replaces!==undefined&&(!uuid.test(replaces)||replaces===id||replacements.has(replaces)))) {
      throw Error('Invalid word range proposal entry');
    }
    ids.add(id);
    if(replaces!==undefined)replacements.add(replaces);
    return {id,cardId,sourceSha256,en:[...en],ko:[...ko],...(replaces===undefined?{}:{replaces})};
  });
  if(entries.some(entry=>replacements.has(entry.id)))throw Error('Chained word range replacement');
  return {kind:rangeProposalKind,version:1,entries};
}
async function applyRanges(settings,cards,proposal){
  const {definitions,retired}=records(settings);
  const byId=new Map(definitions.map(entry=>[entry.id,entry]));
  const signature=entry=>JSON.stringify([entry.cardId,entry.sourceSha256,entry.en,entry.ko]);
  const normalizedSignature=entry=>rangeSignature(cards.get(entry.cardId),entry);
  const known=new Set(definitions.map(normalizedSignature));
  const changes=[];
  let skipped=0,blocked=0;
  for(const {replaces,...entry} of rangeProposal(proposal).entries){
    const existing=byId.get(entry.id);
    if(existing&&(signature(existing)!==signature(entry)||(replaces!==undefined&&!retired.has(replaces)))){
      blocked++;continue;
    }
    if(existing||known.has(normalizedSignature(entry))){skipped++;continue;}
    const previous=byId.get(replaces);
    if(replaces!==undefined&&(!previous||previous.cardId!==entry.cardId||retired.has(replaces))){
      blocked++;continue;
    }
    if(!await resolve(cards.get(entry.cardId),entry)){blocked++;continue;}
    known.add(normalizedSignature(entry));
    changes.push(['definition',entry.id,entry]);
    if(replaces!==undefined)changes.push(['retire',replaces,true]);
  }
  return {settings:changes.length?append(settings,changes):settings,added:changes.filter(([type])=>type==='definition').length,skipped,blocked};
}
function preferences(management){
  const result=new Map();
  for(const {target,field,value} of management){
    if(field==='schedule')continue;
    result.set(target,{...result.get(target),[field]:value==='normal'?'supplementary':value});
  }
  return result;
}
// Judge the selected expression. A technical source chapter alone says nothing about the range.
const technicalEnglish=/\b(?:circuits?|transistors?|capacitors?|resistors?|inductors?|diodes?|mosfets?|igbts?|op[ -]?amps?|schematics?|pinouts?|waveforms?|oscilloscopes?|multimeters?|impedance|capacitance|inductance|voltage|amperage|ground planes?|power rails?|voltage regulators?|printed circuit boards?|pcbs?|electromagnetic interference|signal integrity|switching frequency|leakage current|short circuits?|open circuits?|logic gates?|logic levels?|ripple current|gate drivers?|bode plots?|slew rates?|phase margins?|solder joints?|gate charge|thermal resistance|creepage distance|differential probes?|adc|dac|pwm|emi|esd|spice)\b/i;
const technicalKorean=/(?:회로|과도 응답|과전류|연면 거리|정격 부하|절연 거리|차단 주파수|차동 프로브|트랜지스터|커패시터|콘덴서|인덕터|다이오드|임피던스|정전용량|인덕턴스|전압|전류|접지|저항값|파형|링잉|솔더|디커플링|오버슈트|전원 인가|방전|디레이팅|오실로스코프|멀티미터|전력 레일|접지면|게이트 구동|스위칭 주파수|신호 무결성)/u;
const technicalRange=prompt=>technicalEnglish.test(prompt.en.target)||technicalKorean.test(prompt.ko.target);
function gradeFor(prompt,preferences){
  if(preferences?.work??technicalRange(prompt))return 'work';
  if(preferences?.priority)return preferences.priority;
  const expression=prompt.en.target.toLowerCase();
  // Seed a conservative starting grade; a reviewed choice takes precedence.
  if(/^(?:thank you|could you help|please wait|what do you think|could you say that again|when do we need to finish)\b/.test(expression))return 'essential';
  if(/\b(?:share (?:your|the) screen|move to the next item|resubmit|reimbursement)\b/.test(expression))return 'supplementary';
  return 'important';
}
const gradeProposalKind='memory-app-word-quiz-grades';
function gradeChanges(target,grade,prefs,technical=false,at=Date.now()){
  const changes=[];
  const work=grade==='work';
  if(work?prefs?.work!==true:(prefs?.work??technical))changes.push(['grade',crypto.randomUUID(),{target,at,work}]);
  if(!work&&prefs?.priority!==grade){
    changes.push(['manage',crypto.randomUUID(),{target,at,field:'priority',value:grade}]);
  }
  return changes;
}
function gradeProposal(document,automatic=false){
  if(document?.kind!==gradeProposalKind||document.version!==1||!Array.isArray(document.entries)||
      !document.entries.length||document.entries.length>(automatic?100:1000)||
      (automatic&&(!Number.isSafeInteger(document.at)||document.at<=0))){
    throw Error('Invalid word grade proposal');
  }
  const seen=new Set();
  const entries=document.entries.map(row=>{
    const {id,sourceSha256,priority,work,grade}=row??{};
    if(!goodId(id)||seen.has(id.toLowerCase())||!/^[a-f0-9]{64}$/.test(sourceSha256??'')||
        !['essential','important','supplementary','work'].includes(grade)||
        (typeof work!=='boolean'&&work!==null)||
        ![null,'essential','important','supplementary'].includes(priority))throw Error('Invalid word grade entry');
    seen.add(id.toLowerCase());
    return {id,sourceSha256,priority,work,grade};
  });
  return {kind:gradeProposalKind,version:1,...(automatic?{at:document.at}:{}),entries};
}
async function gradeEventId(row,at,field){
  const bytes=new TextEncoder().encode(JSON.stringify([gradeProposalKind,row,at,field]));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
  return hash.slice(0,8)+'-'+hash.slice(8,12)+'-8'+hash.slice(13,16)+'-a'+hash.slice(17,20)+'-'+hash.slice(20,32);
}
async function planGrades(settings,cards,document,automatic){
  const proposal=gradeProposal(document,automatic);
  const {definitions,retired,management}=records(settings);
  const entries=new Map(definitions.map(entry=>[entry.id,entry])), prefs=preferences(management);
  const latest=new Map();
  if(automatic)for(const event of management){
    if(event.field==='priority'||event.field==='work')latest.set(event.target,event.at);
  }
  const changes=[],blocked=[];
  for(const row of proposal.entries){
    const {id,sourceSha256,priority,work,grade}=row;
    const definition=entries.get(id),previous=prefs.get(id);
    const prompt=definition&&!retired.has(id)&&definition.sourceSha256===sourceSha256&&
      await resolve(cards.get(definition.cardId),definition);
    if(!prompt){
      if(!automatic)throw Error('Stale word grade source');
      blocked.push(id);continue;
    }
    const additions=gradeChanges(id,grade,previous,technicalRange(prompt),proposal.at);
    if(!additions.length)continue;
    if((previous?.priority??null)!==priority||(previous?.work??null)!==work||
        (automatic&&(latest.get(id)||0)>=proposal.at)){
      if(!automatic)throw Error('Stale word grade entry');
      blocked.push(id);continue;
    }
    if(automatic)for(const addition of additions){
      addition[1]=await gradeEventId(row,proposal.at,addition[0]);
    }
    changes.push(...additions);
  }
  return {changes,blocked};
}
async function reviewGrades(settings,cards,document){
  return (await planGrades(settings,cards,document,false)).changes;
}
async function applyGrades(settings,cards,document){
  const {changes,blocked}=await planGrades(settings,cards,document,true);
  return {settings:changes.length?append(settings,changes):settings,changed:changes.length>0,blocked:blocked.length};
}
// Japanese questions own one immutable source pair and one bilingual range.
const normalizeJapanese=value=>String(value??'').normalize('NFKC').trim();
function validJapaneseDefinition(entry){
  if(!entry||!goodId(entry.id)||entry.cardId!==entry.id||
      Object.keys(entry).sort().join(',')!=='answers,cardId,createdAt,explanation,id,ja,jaRange,ko,koRange,priority'||
      typeof entry.ja!=='string'||typeof entry.ko!=='string'||entry.ja.length>1000||entry.ko.length>1000||
      !validRange(entry.ja,entry.jaRange,false)||!validRange(entry.ko,entry.koRange,false)||
      typeof entry.explanation!=='string'||entry.explanation.length>500||
      !Number.isSafeInteger(entry.createdAt)||entry.createdAt<=0||
      !['essential','important','supplementary'].includes(entry.priority)||
      !Array.isArray(entry.answers)||entry.answers.length>20||entry.answers.some(answer=>
        typeof answer!=='string'||!normalizeJapanese(answer)||answer.length>200||answer!==answer.trim())||
      new Set(entry.answers.map(normalizeJapanese)).size!==entry.answers.length)return false;
  return true;
}
function defineJapanese({ja,ko,jaRange,koRange,answers=[],explanation='',createdAt=Date.now(),priority='important'},id=crypto.randomUUID()){
  const entry={id,cardId:id,ja,ko,jaRange,koRange,answers,explanation,createdAt,priority};
  if(!validJapaneseDefinition(entry))throw Error('Invalid Japanese expression');
  return entry;
}
function japaneseSource(entry){
  return {id:entry.id,en:entry.ja,ko:entry.ko,sequence:entry.createdAt,priority:entry.priority};
}
function resolveJapanese(card,entry){
  if(!card||!validJapaneseDefinition(entry)||card.id!==entry.id||card.en!==entry.ja||card.ko!==entry.ko)return null;
  return {id:entry.id,cardId:entry.id,language:'ja',en:parts(entry.ja,entry.jaRange),
    ko:parts(entry.ko,entry.koRange),answers:entry.answers,explanation:entry.explanation,priority:entry.priority};
}
// A spelling and its immediately following full reading form a local pair.
// Keep compounds intact. Only one alignment of the unchanged kana is safe.
function mixedReadingMatches(answer,spelling,reading){
  if(!reading||reading.length>200||spelling.length>200||/[\p{Script=Han}々]/u.test(reading))return false;
  const chunks=spelling.match(/[\p{Script=Han}々]+|[^\p{Script=Han}々]+/gu)||[];
  const han=chunks.map(s=>/^\p{Script=Han}/u.test(s));
  if(han.filter(Boolean).length<2)return false;
  // Bound ambiguous or adversarial inputs. Never enumerate spelling variants.
  let budget=2048,unique=null,ambiguous=false;
  const parts=[];
  function align(i,offset){
    if(--budget<0||ambiguous)return;
    if(i===chunks.length){
      if(offset===reading.length){
        if(unique)ambiguous=true;
        else unique=parts.slice();
      }
      return;
    }
    if(!han[i]){
      if(reading.startsWith(chunks[i],offset))align(i+1,offset+chunks[i].length);
      return;
    }
    for(let end=offset;end<reading.length&&budget>0&&!ambiguous;end++){
      if(!/[ぁ-ゖー]/u.test(reading[end]))break;
      parts[i]=reading.slice(offset,end+1);
      align(i+1,end+1);
    }
  }
  align(0,0);
  if(!unique||ambiguous||budget<=0)return false;
  let offset=0;
  for(let i=0;i<chunks.length;i++){
    const token=han[i]&&!answer.startsWith(chunks[i],offset)?unique[i]:chunks[i];
    if(!answer.startsWith(token,offset))return false;
    offset+=token.length;
  }
  return offset===answer.length;
}
function gradeJapanese(answer,prompt,spoken=false){
  const normalize=value=>{
    const s=normalizeJapanese(value);
    return spoken?s.replace(/[\s、。,.!?！？]/gu,''):s;
  };
  const input=normalize(answer);
  if(!input)return false;
  const values=[prompt.en.target,...prompt.answers].map(normalize);
  if(values.includes(input))return true;
  if(!/\p{Script=Han}/u.test(input))return false;
  return values.some((source,i)=>mixedReadingMatches(input,source,values[i+1]));
}
const japaneseProposalKind='memory-app-japanese-expressions';
function japaneseProposal(doc){
  if(doc?.kind!==japaneseProposalKind||doc.version!==1||!Array.isArray(doc.entries)||
      !doc.entries.length||doc.entries.length>100)throw Error('Invalid Japanese proposal');
  const ids=new Set();
  const entries=doc.entries.map(raw=>{
    if(!validJapaneseDefinition(raw)||ids.has(raw.id))throw Error('Invalid Japanese proposal entry');
    ids.add(raw.id);
    return defineJapanese(raw,raw.id);
  });
  return {kind:japaneseProposalKind,version:1,entries};
}
function japaneseSignature(entry){
  return JSON.stringify([normalizeJapanese(entry.ja.slice(...entry.jaRange)),entry.ko.slice(...entry.koRange).normalize('NFC').trim()]);
}
function applyJapanese(settings,doc){
  const {definitions,retired}=records(settings,true);
  const byId=new Map(definitions.map(entry=>[entry.id,entry]));
  const known=new Set(definitions.map(japaneseSignature));
  const changes=[];let skipped=0,blocked=0;
  for(const entry of japaneseProposal(doc).entries){
    const existing=byId.get(entry.id);
    if(existing){
      if(JSON.stringify(existing)!==JSON.stringify(entry)||retired.has(entry.id))blocked++;
      else skipped++;
      continue;
    }
    if(known.has(japaneseSignature(entry))){blocked++;continue;}
    changes.push(['definition',entry.id,entry]);known.add(japaneseSignature(entry));
  }
  return {settings:blocked?settings:append(settings,changes,true),added:blocked?0:changes.length,skipped,blocked};
}
// Register and situation are encoded in the existing explanation field so the
// immutable journal schema, Worker validation and private mailbox stay unchanged.
const japaneseSituations=["일상","데이트·인간관계","감정·뉘앙스","직장","친구·농담","돌발 상황"];
const japaneseRegisterLabels={polite:'존댓말',casual:'반말'};
function japaneseClassification(explanation){
  const text=String(explanation??'');
  const match=text.match(/^\[(존댓말|반말)\]\[([^\]\r\n]+)\](?: )?/);
  if(!match||!(japaneseSituations.includes(match[2])||match[2]==='미분류'))return {register:'unclassified',situation:'unclassified',text};
  return {register:match[1]==='존댓말'?'polite':'casual',situation:match[2]==='미분류'?'unclassified':match[2],text:text.slice(match[0].length)};
}
function classifiedJapaneseExplanation(text,register,situation){
  text=String(text??'').trim();
  if(register==='unclassified'&&situation==='unclassified')return text;
  if(!Object.hasOwn(japaneseRegisterLabels,register)||!(japaneseSituations.includes(situation)||situation==='unclassified'))throw Error('Invalid Japanese classification');
  return '['+japaneseRegisterLabels[register]+']['+(situation==='unclassified'?'미분류':situation)+']'+(text?' '+text:'');
}
function japaneseMatches(explanation,register='all',situation='all'){
  const group=japaneseClassification(explanation);
  return (register==='all'||group.register===register)&&(situation==='all'||group.situation===situation);
}
function japaneseClassificationLabel(explanation){
  const group=japaneseClassification(explanation);
  return group.register==='unclassified'?'':japaneseRegisterLabels[group.register]+(group.situation==='unclassified'?'':' · '+group.situation);
}
// Separate immutable events preserve compatibility with older Japanese quiz readers.
const reviewTypes=['meaning','answers','explanation','other'];
const reviewStates=['pending','reviewed','applied'];
function japaneseReviews(settings){
  const journal=records(settings,true), definitions=new Map(journal.definitions.map(d=>[d.id,d]));
  const requests=[], updates=[], questions=[];
  for(const [key,value] of Object.entries(settings)){
    if(!key.startsWith(japaneseReviewPrefix))continue;
    const [type,id,...rest]=key.slice(japaneseReviewPrefix.length).split(':');
    if(rest.length||!goodId(id)||!value||!Number.isSafeInteger(value.at)||value.at<=0)throw Error('Invalid Japanese review event');
    const fields=Object.keys(value).sort().join(',');
    if(type==='request'&&fields==='at,memo,target,type'&&definitions.has(value.target)&&reviewTypes.includes(value.type)&&typeof value.memo==='string'&&value.memo.length<=1000){
      requests.push({...value,id});
    }else if(type==='status'&&fields==='at,request,status'&&goodId(value.request)&&reviewStates.slice(1).includes(value.status)){
      updates.push({...value,id});
    }else if(type==='question'&&fields==='answer,at,question,target'&&definitions.has(value.target)&&typeof value.question==='string'&&value.question.trim()&&value.question.length<=1000&&typeof value.answer==='string'&&value.answer.trim()&&value.answer.length<=12000){
      questions.push({...value,id});
    }else throw Error('Invalid Japanese review event');
  }
  const byId=new Map(requests.map(r=>[r.id,{...r,status:'pending'}]));
  for(const update of updates){
    const request=byId.get(update.request);
    if(!request)throw Error('Incomplete Japanese review events');
    if(reviewStates.indexOf(update.status)>reviewStates.indexOf(request.status))request.status=update.status;
  }
  return {requests:[...byId.values()].sort(eventOrder).reverse(),questions:questions.sort(eventOrder).reverse()};
}
function appendJapaneseReview(settings,type,value,id=crypto.randomUUID()){
  if(!goodId(id))throw Error('Invalid Japanese review identity');
  const key=japaneseReviewPrefix+type+':'+id;
  if(Object.hasOwn(settings,key)&&JSON.stringify(settings[key])!==JSON.stringify(value))throw Error('Conflicting Japanese review event');
  const next={...settings,[key]:value};
  japaneseReviews(next);
  return next;
}
// A replacement has one deterministic identity per immutable source; retries
// on either device are identical and competing replacements cannot silently fork.
const japaneseCorrectionKind='memory-app-japanese-corrections';
function correctionIdentityInput(type,id){
  if(!['definition','status'].includes(type)||!goodId(id))throw Error('Invalid correction identity');
  return JSON.stringify([japaneseCorrectionKind,type,id.toLowerCase()]);
}
function correctionUuid(hash){
  return hash.slice(0,8)+'-'+hash.slice(8,12)+'-8'+hash.slice(13,16)+'-a'+hash.slice(17,20)+'-'+hash.slice(20,32);
}
async function correctionIdentity(type,id){
  const bytes=new TextEncoder().encode(correctionIdentityInput(type,id));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
  return correctionUuid(hash);
}
async function correctionProposal(doc){
  if(doc?.kind!==japaneseCorrectionKind||doc.version!==1||
      Object.keys(doc).sort().join(',')!=='entries,kind,version'||
      !Array.isArray(doc.entries)||!doc.entries.length||doc.entries.length>100)throw Error('Invalid Japanese correction');
  const ids=new Set(),requests=new Set();
  const entries=[];
  for(const row of doc.entries){
    if(!row||Object.keys(row).sort().join(',')!=='after,before,requests'||
       !validJapaneseDefinition(row.before)||!validJapaneseDefinition(row.after)||
       row.after.id!==await correctionIdentity('definition',row.before.id)||
       row.before.id===row.after.id||ids.has(row.before.id)||ids.has(row.after.id)||
       !Array.isArray(row.requests)||!row.requests.length||row.requests.length>100||
       row.requests.some(id=>!goodId(id)||requests.has(id))||
       new Set(row.requests).size!==row.requests.length||
       row.after.createdAt<=row.before.createdAt)throw Error('Invalid Japanese correction entry');
    ids.add(row.before.id);ids.add(row.after.id);
    row.requests.forEach(id=>requests.add(id));
    const before=defineJapanese(row.before,row.before.id),after=defineJapanese(row.after,row.after.id);
    if(JSON.stringify([before.ja,before.ko,before.jaRange,before.koRange,before.answers,before.explanation])===
       JSON.stringify([after.ja,after.ko,after.jaRange,after.koRange,after.answers,after.explanation]))throw Error('Unchanged Japanese correction');
    entries.push({before,after,requests:[...row.requests].sort()});
  }
  return {kind:japaneseCorrectionKind,version:1,entries};
}
async function applyJapaneseCorrections(settings,document){
  const proposal=await correctionProposal(document);
  const journal=records(settings,true);
  const byId=new Map(journal.definitions.map(entry=>[entry.id,entry]));
  const review=new Map(japaneseReviews(settings).requests.map(r=>[r.id,r]));
  const prefs=preferences(journal.management);
  const active=new Map(journal.definitions.filter(d=>!journal.retired.has(d.id)).map(d=>[d.id,japaneseSignature(d)]));
  let next=settings,added=0,skipped=0;
  const blocked=()=>({settings,added:0,skipped:0,blocked:1});
  const equal=(a,b)=>a&&JSON.stringify(defineJapanese(a,a.id))===JSON.stringify(b);
  for(const {before,after,requests} of proposal.entries){
    if(!equal(byId.get(before.id),before))return blocked();
    const statuses=[];
    for(const id of requests){
      const r=review.get(id);
      if(!r||r.target!==before.id||r.at>after.createdAt)return blocked();
      const eventId=await correctionIdentity('status',id);
      const value={request:id,status:'applied',at:after.createdAt};
      const existing=settings[japaneseReviewPrefix+'status:'+eventId];
      if(existing&&JSON.stringify(existing)!==JSON.stringify(value))return blocked();
      statuses.push({id,eventId,value,existing});
    }
    if(journal.retired.has(before.id)){
      if(!equal(byId.get(after.id),after)||journal.retired.has(after.id)||
         statuses.some(s=>!s.existing))return blocked();
      skipped++;continue;
    }
    if(byId.has(after.id)||statuses.some(s=>s.existing||review.get(s.id).status==='applied')||
       after.priority!==(prefs.get(before.id)?.priority??before.priority))return blocked();
    const sig=japaneseSignature(after);
    if([...active].some(([id,value])=>id!==before.id&&value===sig))return blocked();
    next=append(next,[['definition',after.id,after],['retire',before.id,true]],true);
    for(const s of statuses)next=appendJapaneseReview(next,'status',s.value,s.eventId);
    active.delete(before.id);active.set(after.id,sig);
    added++;
  }
  return {settings:next,added,skipped,blocked:0};
}
// Display annotations are immutable events, separate from quiz definitions and attempts.
const japaneseLiteralKind='memory-app-japanese-literals';
const validLiteralText=text=>typeof text==='string'&&text.length>0&&text.length<=1000&&text===text.trim()&&!/[\u0000-\u001f\u007f]/u.test(text);
function japaneseLiterals(settings){
  const known=new Set(records(settings,true).definitions.map(d=>d.id));
  const events=new Map(),children=new Map(),byTarget=new Map();
  for(const [key,value] of Object.entries(settings)){
    if(!key.startsWith(japaneseLiteralPrefix))continue;
    const id=key.slice(japaneseLiteralPrefix.length);
    if(!goodId(id)||!value||Object.keys(value).sort().join(',')!=='previous,target,text'||
       !known.has(value.target)||!validLiteralText(value.text)||
       !(value.previous===null||goodId(value.previous)))throw Error('Invalid Japanese literal annotation');
    events.set(id,{id,...value});
  }
  for(const event of events.values()){
    const parent=event.previous===null?'root:'+event.target:event.previous;
    if(children.has(parent))throw Error('Conflicting Japanese literal annotations');
    if(event.previous!==null&&events.get(event.previous)?.target!==event.target)throw Error('Incomplete Japanese literal chain');
    children.set(parent,event);
  }
  const visited=new Set();
  for(const target of known){
    let event=children.get('root:'+target);
    while(event){
      if(visited.has(event.id))throw Error('Cyclic Japanese literal chain');
      visited.add(event.id);byTarget.set(target,event);event=children.get(event.id);
    }
  }
  if(visited.size!==events.size)throw Error('Incomplete Japanese literal chain');
  return byTarget;
}
function japaneseLiteralProposal(doc){
  if(doc?.kind!==japaneseLiteralKind||doc.version!==1||!Array.isArray(doc.entries)||
      !doc.entries.length||doc.entries.length>100)throw Error('Invalid Japanese literal proposal');
  const ids=new Set(),targets=new Set();
  const entries=doc.entries.map(row=>{
    if(!row||!goodId(row.id)||!goodId(row.target)||ids.has(row.id)||targets.has(row.target)||
       !(row.previous===null||goodId(row.previous))||row.previous===row.id||
       typeof row.ja!=='string'||!row.ja.trim()||row.ja.length>2000||
       typeof row.ko!=='string'||!row.ko.trim()||row.ko.length>2000||!validLiteralText(row.text))throw Error('Invalid Japanese literal proposal entry');
    ids.add(row.id);targets.add(row.target);
    return {id:row.id,target:row.target,previous:row.previous,ja:row.ja,ko:row.ko,text:row.text};
  });
  return {kind:japaneseLiteralKind,version:1,entries};
}
function applyJapaneseLiterals(settings,document){
  const {definitions,retired}=records(settings,true);
  const byId=new Map(definitions.map(d=>[d.id,d]));
  const literals=japaneseLiterals(settings);
  const next={...settings};let added=0,skipped=0;
  const blocked=()=>({settings,added:0,skipped:0,blocked:1});
  for(const row of japaneseLiteralProposal(document).entries){
    const source=byId.get(row.target);
    if(!source||source.ja!==row.ja||source.ko!==row.ko||retired.has(row.target))return blocked();
    const key=japaneseLiteralPrefix+row.id;
    const value={target:row.target,previous:row.previous,text:row.text};
    if(Object.hasOwn(settings,key)){
      const old=settings[key];
      if(old.target!==value.target||old.previous!==value.previous||old.text!==value.text)return blocked();
      skipped++;continue;
    }
    const current=literals.get(row.target);
    if((current?.id??null)!==row.previous)return blocked();
    if(current?.text===row.text){skipped++;continue;}
    next[key]=value;added++;
  }
  japaneseLiterals(next);
  return {settings:added?next:settings,added,skipped,blocked:0};
}
// The immutable source pair stays available for literals, review receipts and retries.
const meaningKind='memory-app-japanese-meanings';
function checkMeaning(e,original){
  if(!original||!goodId(e?.id)||!goodId(e.target)||
    Object.keys(e).sort().join(',')!=='id,ja,ko,natural,parents,range,target'||
    e.target!==original.id||e.ja!==original.ja||e.ko!==original.ko||
    !validLine(e.natural)||!validRange(e.natural,e.range,false)||
    !Array.isArray(e.parents)||e.parents.some(p=>!goodId(p))||new Set(e.parents).size!==e.parents.length)
    throw Error('현재 의역의 원문 또는 강조 범위를 확인해 주세요.');
}
function meaningView(settings){
  const journal=records(settings,true);
  const originals=new Map(journal.definitions.map(d=>[d.id,d]));
  const heads=translationHeads(settings,meaningPrefix,e=>checkMeaning(e,originals.get(e?.target)),
    (e,p)=>e.target===p.target);
  for(const versions of heads.values())versions.sort((a,b)=>a.id.localeCompare(b.id));
  const definitions=journal.definitions.map(d=>{
    const versions=heads.get(d.id);
    if(versions?.length!==1||journal.retired.has(d.id))return d;
    const {natural:ko,range:koRange}=versions[0];
    // Only update exact generated glosses. Never rewrite authored notes.
    const label=d.ja.slice(...d.jaRange)+' — ';
    const gloss=label+d.ko.slice(...d.koRange);
    const replacement=label+ko.slice(...koRange);
    let explanation=d.explanation;
    if(japaneseClassification(explanation).text===gloss){
      const updated=explanation.slice(0,-gloss.length)+replacement;
      explanation=updated.length<=500?updated:explanation.slice(0,-gloss.length).trim();
    }
    return {...d,ko,koRange,explanation};
  });
  return {...journal,definitions,heads,originals};
}
function applyMeanings(settings,doc){
  if(doc?.version!==1||doc.kind!==meaningKind||!Array.isArray(doc.entries)||
     !doc.entries.length||doc.entries.length>100)throw Error('현재 의역 파일 형식을 확인해 주세요.');
  const {heads,originals,retired}=meaningView(settings);
  const next={...settings},seen=new Set(),changed=new Set();
  for(const e of doc.entries){
    checkMeaning(e,originals.get(e?.target));
    if(retired.has(e.target)||seen.has(e.target))throw Error('현재 삭제되었거나 중복된 표현입니다.');
    seen.add(e.target);
    const key=meaningPrefix+e.id;
    if(Object.hasOwn(next,key)){
      if(JSON.stringify(next[key])!==JSON.stringify(e))throw Error('현재 의역 기록과 충돌합니다.');
      continue;
    }
    const parents=(heads.get(e.target)||[]).map(v=>v.id);
    if(JSON.stringify(parents)!==JSON.stringify(e.parents))throw Error('현재 의역이 변경되었습니다. 다시 열어서 확인해 주세요.');
    next[key]=e;changed.add(e.target);
  }
  const active=new Map();
  for(const d of meaningView(next).definitions){
    if(retired.has(d.id))continue;
    const key=japaneseSignature(d);
    if(active.has(key)&&(changed.has(d.id)||changed.has(active.get(key))))throw Error('현재 같은 표현과 뜻이 이미 있습니다.');
    active.set(key,d.id);
  }
  return {settings:changed.size?next:settings,added:changed.size,skipped:seen.size-changed.size};
}
// One estimate per wrong attempt. No transcript or answer is stored here.
const causes={b:'무응답',a:'관사',p:'전치사',t:'시제·동사 형태',n:'단복수·3인칭',o:'어순',s:'철자',v:'어휘·기타',j:'조사',f:'활용·문장 끝',h:'경어·말투',k:'한자·가나 표기 차이',x:'표현·기타',u:'원인 기록 없음'};
function mistakeCause(reference,actual,ja=false){
  if(typeof actual!=='string')return 'u';
  if(!actual.trim())return 'b';
  const clean=s=>s.normalize('NFKC').trim().toLowerCase().replace(/[!?.,。、！？]/gu,'');
  let a=clean(reference),b=clean(actual);
  if(a===b)return 'u';
  if(ja){
    const particles=s=>s.replace(/[はがをにへとでもの]/gu,'');
    if(particles(a)&&particles(a)===particles(b))return 'j';
    const polite=s=>s.replace(/(でした|です|だ|ます|ください|下さい|いただけますか|くれる|くれ)$/u,'');
    if(polite(a)&&polite(a)===polite(b))return 'h';
    const stem=s=>s.replace(/(ませんでした|ません|ました|ます|なかった|ない|った|って|た|て|る)$/u,'');
    if(stem(a)&&stem(a)===stem(b))return 'f';
    let i=0;while(a[i]&&a[i]===b[i])i++;
    a=a.slice(i);b=b.slice(i);
    while(a&&b&&a.at(-1)===b.at(-1)){a=a.slice(0,-1);b=b.slice(0,-1);}
    const script=(x,y)=>/^\p{Script=Han}+$/u.test(x)&&/^[ぁ-ゖ]+$/u.test(y);
    return script(a,b)||script(b,a)?'k':'x';
  }
  const tokens=s=>s.split(/\s+/).filter(Boolean);
  let x=tokens(a),y=tokens(b);
  if([...x].sort().join(' ')===[...y].sort().join(' '))return 'o';
  while(x.length&&x[0]===y[0]){x.shift();y.shift();}
  while(x.length&&x.at(-1)===y.at(-1)){x.pop();y.pop();}
  if(x.length>1||y.length>1)return 'v';
  if([...x,...y].every(w=>/^(a|an|the)$/.test(w)))return 'a';
  if([...x,...y].every(w=>/^(at|by|on|off|in|out|into|for|of|to|with|from|about|over|under|through|between|during|until|before|after)$/.test(w)))return 'p';
  if(!x.length||!y.length)return 'v';
  [a,b]=[x[0],y[0]].sort((m,n)=>m.length-n.length);
  if([a+'s',a+'es',a.replace(/y$/,'ies')].includes(b))return 'n';
  if([a+'d',a+'ed',a+'ing',a.replace(/e$/,'')+'ing',a.replace(/y$/,'ied')].includes(b)||
    ['am is are was were be been','do does did done','has have had','go went gone','take took taken','send sent','make made'].some(group=>[a,b].every(w=>group.split(' ').includes(w))))return 't';
  if(a.length>=3&&b.length-a.length<=1){
    let i=0;while(a[i]&&a[i]===b[i])i++;
    if(a.slice(i+(a.length===b.length?1:0))===b.slice(i+1)||a.slice(i)===b[i+1]+b[i]+b.slice(i+2))return 's';
  }
  return 'v';
}
function mistakeSummary(events,now=Date.now()){
  const counts=new Map();
  for(const e of events){
    if(e.verdict!=='wrong'||e.retest||!(e.at>=now-30*86400000&&e.at<=now))continue;
    const key=typeof e.cause==='string'&&Object.hasOwn(causes,e.cause)?e.cause:'u';
    counts.set(key,(counts.get(key)||0)+1);
  }
  return [...counts].sort((a,b)=>b[1]-a[1]).map(([key,n])=>causes[key]+' '+n+'회').join(' · ')||'오답 없음';
}
// Import existing journal events atomically. Keep explicit device priorities.
const studyPackKind='memory-app-japanese-study-pack';
function applyStudyPack(settings,doc){
  const fail=()=>{throw Error('기존 표현 또는 등급 자료가 일치하지 않습니다. 저장하지 않았습니다.');};
  if(doc?.kind!==studyPackKind||doc.version!==1||!Array.isArray(doc.grades)||doc.grades.length>500)fail();
  const {definitions,management,retired}=records(settings,true);
  const byId=new Map(definitions.map(d=>[d.id,d])),seen=new Set(),prefs=preferences(management);
  const changes=[];let kept=0;
  for(const r of doc.grades){
    const d=byId.get(r?.target);
    if(!d||retired.has(d.id)||seen.has(d.id)||d.ja!==r.ja||d.ko!==r.ko||d.priority!==r.from||
      !['essential','important','supplementary'].includes(r.to))fail();
    seen.add(d.id);
    if(prefs.get(d.id)?.priority){kept++;continue;}
    if(r.to!==d.priority)changes.push(['manage',crypto.randomUUID(),{target:d.id,at:Date.now(),field:'priority',value:r.to}]);
  }
  const added=applyJapanese(settings,doc.expressions);
  if(added.blocked)fail();
  const ids=new Set(doc.expressions.entries.map(d=>d.id));
  if(doc.literals?.entries?.length!==ids.size||doc.literals.entries.some(e=>!ids.has(e.target)||e.previous!==null))fail();
  const lit=applyJapaneseLiterals(added.settings,doc.literals);
  if(lit.blocked)fail();
  return {settings:append(lit.settings,changes,true),graded:changes.length,kept,added:added.added,literals:lit.added};
}
// Static, sorted MeCab IPADIC readings. Keep one string plus a line index,
// not a JS object for every word. No user text leaves the browser here.
function readingIndex(text){
  const marker='\n--READINGS--\n',start=text.indexOf(marker);
  if(start<0||!text.endsWith('\n'))throw Error('Missing reading index');
  const offsets=new Uint32Array(142057);
  let count=0;
  for(let i=start+marker.length;i<text.length;i=text.indexOf('\n',i)+1)offsets[count++]=i;
  if(count!==offsets.length)throw Error('Incomplete reading index');
  return word=>{
    let lo=0,hi=count;
    while(lo<hi){
      const mid=(lo+hi)>>>1,begin=offsets[mid],space=text.indexOf(' ',begin);
      const key=text.slice(begin,space);
      if(word===key)return text.slice(space+1,text.indexOf('\n',space));
      if(word<key)hi=mid;
      else lo=mid+1;
    }
    return '';
  };
}
let speechLexicon;
async function loadSpeechLexicon(){
  if(speechLexicon)return speechLexicon;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3000);
  try{
    const response=await fetch('./ja-readings-v1.bin',{mode:'same-origin',credentials:'omit',redirect:'error',signal:controller.signal});
    if(!response.ok||!response.body)throw Error('Reading index unavailable');
    const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
    speechLexicon=readingIndex(await new Response(stream).text());
    return speechLexicon;
  }finally{clearTimeout(timer);}
}
function speechKana(text,lookup){
  const input=normalizeJapanese(text).replace(/[\s、。,.!?！？]/gu,'');
  if(!input||input.length>200)return '';
  let kana='';
  for(let i=0;i<input.length;){
    const ch=input[i];
    if(/[ぁ-ゖー]/u.test(ch)){kana+=ch;i++;continue;}
    if(/[ァ-ヶ]/u.test(ch)){kana+=String.fromCharCode(ch.charCodeAt(0)-96);i++;continue;}
    if(!/\p{Script=Han}/u.test(ch))return '';
    let word='',reading='';
    for(let n=Math.min(10,input.length-i);n>0;n--){
      word=input.slice(i,i+n);
      reading=lookup(word);
      if(reading)break;
    }
    if(!reading)return '';
    kana+=reading;i+=word.length;
  }
  return kana;
}
async function matchSpeechReading(answer,prompt){
  const refs=[prompt.en.target,...prompt.answers];
  if(!answer||answer.length>400)return '';
  try{
    const lookup=[answer,...refs].some(v=>/\p{Script=Han}/u.test(v))?await loadSpeechLexicon():()=>'';
    const spoken=speechKana(answer,lookup);
    if(!spoken)return '';
    // A declared full kana reading takes precedence over a guessed kanji reading.
    for(let i=0;i<refs.length;i++){
      if(/\p{Script=Han}/u.test(refs[i])&&/^[ぁ-ゖァ-ヶー]+$/u.test(refs[i+1]||''))continue;
      if(speechKana(refs[i],lookup)===spoken)return spoken;
    }
  }catch{ /* Offline, unsupported or invalid dictionary: retain manual review. */ }
  return '';
}
const japanese={matchSpeechReading,studyPackKind,applyStudyPack,
  meaningView,meaningKind,applyMeanings,
  literals:japaneseLiterals,literalKind:japaneseLiteralKind,literalProposal:japaneseLiteralProposal,applyLiterals:applyJapaneseLiterals,
  reviews:japaneseReviews,appendReview:appendJapaneseReview,reviewTypes,reviewStates,
  classification:japaneseClassification,classifiedExplanation:classifiedJapaneseExplanation,matches:japaneseMatches,classificationLabel:japaneseClassificationLabel,
  records:settings=>records(settings,true),append:(settings,changes)=>append(settings,changes,true),
  define:defineJapanese,resolve:resolveJapanese,source:japaneseSource,grade:gradeJapanese,
  gradeFor:(prompt,prefs)=>prefs?.priority??prompt.priority,technicalRange:()=>false,gradeChanges,
  preferences,project,render,deduplicate:prompts=>deduplicate(prompts,normalizeJapanese),
  proposalKind:japaneseProposalKind,proposal:japaneseProposal,apply:applyJapanese,signature:japaneseSignature,
  correctionKind:japaneseCorrectionKind,correctionIdentityInput,correctionUuid,correctionIdentity,correctionProposal,applyCorrections:applyJapaneseCorrections
};
// Display translations are immutable settings events, never quiz sources.
const translationPrefix='englishTranslation.v1:';
const translationKind='memory-app-english-translations';
const validLine=s=>typeof s==='string'&&s.length<=1000&&!!s.trim()&&s.trim()===s&&!/[\u0000-\u001f\u007f]/u.test(s);
function validateTranslation(e){
  if(!e||Object.keys(e).sort().join(',')!=='en,id,ko,literal,natural,parents,target'||
    !goodId(e.id)||!validateCard({id:e.target,en:e.en,ko:e.ko})||typeof e.target!=='string'||
    ![e.en,e.ko].every(s=>s.trim()&&s.length<=10000)||
    !validLine(e.literal)||!validLine(e.natural)||!Array.isArray(e.parents)||
    e.parents.some(p=>!goodId(p))||new Set(e.parents).size!==e.parents.length)
    throw Error('Invalid translation');
}
const sameSource=(e,c)=>e.target===c.id&&e.en===c.en&&e.ko===c.ko;
function translationHeads(settings,eventPrefix,validate,linked){
  const events=new Map(),heads=new Map(),children=new Map(),roots=[];
  for(const [k,e] of Object.entries(settings)){
    if(!k.startsWith(eventPrefix))continue;
    validate(e);
    if(k!==eventPrefix+e.id)throw Error('Invalid translation identity');
    events.set(e.id,e);
    if(!e.parents.length)roots.push(e);
  }
  for(const e of events.values()){
    for(const p of e.parents){
      const prev=events.get(p);
      if(!prev||!linked(e,prev))throw Error('Missing translation parent');
      if(!children.has(p))children.set(p,[]);
      children.get(p).push(e);
    }
  }
  const pending=new Map();
  for(const e of roots){
    for(const child of children.get(e.id)||[]){
      const left=(pending.get(child.id)??child.parents.length)-1;
      pending.set(child.id,left);
      if(!left)roots.push(child);
    }
    if(!children.has(e.id)){
      if(!heads.has(e.target))heads.set(e.target,[]);
      heads.get(e.target).push(e);
    }
  }
  if(roots.length!==events.size)throw Error('Translation cycle');
  return heads;
}
function translationIndex(settings){
  const heads=translationHeads(settings,translationPrefix,validateTranslation,
    (e,prev)=>sameSource(e,{...prev,id:prev.target}));
  return card=>(heads.get(card.id)||[]).filter(e=>sameSource(e,card)).sort((a,b)=>a.id.localeCompare(b.id));
}
function applyTranslations(settings,cards,doc){
  if(doc?.kind!==translationKind||doc.version!==1||!Array.isArray(doc.entries)||
     !doc.entries.length||doc.entries.length>1000)throw Error('Invalid translation file');
  const byId=new Map(cards.map(c=>[c.id,c])),seen=new Set(),next={...settings},lookup=translationIndex(settings);
  let added=0;
  for(const e of doc.entries){
    validateTranslation(e);
    const card=byId.get(e.target),key=translationPrefix+e.id;
    if(!card||!sameSource(e,card)||seen.has(e.target))throw Error('Translation source mismatch');
    seen.add(e.target);
    if(Object.hasOwn(next,key)){
      if(JSON.stringify(e)!==JSON.stringify(next[key]))throw Error('Conflicting translation identity');
      continue;
    }
    if(JSON.stringify(lookup(card).map(x=>x.id))!==JSON.stringify(e.parents))throw Error('Translation changed');
    next[key]=e;added++;
  }
  translationIndex(next);
  return {settings:next,added};
}
const translations={kind:translationKind,index:translationIndex,apply:applyTranslations};

// Reading vocabulary records are independent of template and Japanese cards.
// No caller writes these records until the compatibility and release gates pass.
const readingPrefix='readingVocab.v1:';
const readingVocabulary=(()=>{
  const types=new Set(['source','pending','draft','approve','delete','attempt']);
  const clean=(v,max)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\r\n]/.test(v);
  const normal=v=>v.normalize('NFC').toLowerCase().trim().replace(/\s+/gu,' ');
  const answerKey=v=>v.normalize('NFC').replace(/\s+/gu,'');
  const grade=(answer,meaning)=>typeof answer==='string'&&answerKey(answer)===answerKey(meaning);
  const senseKey=d=>JSON.stringify([normal(d.base),answerKey(d.meaning)]);
  const time=v=>Number.isSafeInteger(v)&&v>0;
  const keys=(v,list)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===list.length&&list.every(k=>Object.hasOwn(v,k));
  const meaning=v=>clean(v,160)&&/\p{Script=Hangul}/u.test(v);
  function valid(type,v){
    if(type==='source')return keys(v,['text'])&&clean(v.text,2000);
    if(type==='pending')return keys(v,['at','expression','sourceId','meaning','origin'])&&time(v.at)&&clean(v.expression,120)&&
      (v.sourceId===null||goodId(v.sourceId))&&(v.meaning===null||meaning(v.meaning))&&
      (v.sourceId!==null||v.meaning!==null)&&['memory','loop'].includes(v.origin)&&
      (v.origin!=='loop'||v.sourceId!==null&&v.meaning===null);
    if(type==='draft')return keys(v,['target','at','base','meaning','example','translation','range'])&&goodId(v.target)&&time(v.at)&&
      clean(v.base,120)&&meaning(v.meaning)&&clean(v.example,240)&&clean(v.translation,240)&&
      validRange(v.example,v.range,true)&&v.example.split(/\s+/u).length>=5&&v.example.split(/\s+/u).length<=9;
    if(type==='approve')return keys(v,['target','draft','at'])&&goodId(v.target)&&goodId(v.draft)&&time(v.at);
    if(type==='delete')return keys(v,['target','at'])&&goodId(v.target)&&time(v.at);
    return keys(v,['target','at','verdict','retest'])&&goodId(v.target)&&time(v.at)&&['correct','wrong'].includes(v.verdict)&&v.retest===0;
  }
  function records(settings){
    if(!settings||typeof settings!=='object'||Array.isArray(settings))throw Error('Invalid reading settings');
    const data=Object.fromEntries([...types].map(type=>[type,new Map()]));
    const ids=new Set();
    for(const [key,value] of Object.entries(settings)){
      if(!key.startsWith(readingPrefix))continue;
      const [type,id,...rest]=key.slice(readingPrefix.length).split(':');
      if(rest.length||!types.has(type)||!goodId(id)||ids.has(id)||!valid(type,value))throw Error('Invalid reading record');
      ids.add(id);data[type].set(id,value);
    }
    for(const p of data.pending.values()){
      if(p.sourceId!==null){
        const s=data.source.get(p.sourceId);
        if(!s||!normal(s.text).includes(normal(p.expression)))throw Error('Missing reading source or expression');
      }
    }
    for(const d of data.draft.values()){
      const p=data.pending.get(d.target);
      if(!p||d.at<p.at||p.meaning!==null&&p.meaning!==d.meaning)throw Error('Invalid reading draft reference');
    }
    for(const a of data.approve.values()){
      const d=data.draft.get(a.draft);
      if(!d||d.target!==a.target||a.at<d.at)throw Error('Invalid reading approval reference');
    }
    for(const d of data.delete.values()){
      const p=data.pending.get(d.target);
      if(!p||d.at<p.at)throw Error('Invalid reading deletion reference');
    }
    for(const a of data.attempt.values()){
      const approved=data.approve.get(a.target);
      if(!approved||a.at<approved.at)throw Error('Invalid reading attempt reference');
    }
    return data;
  }
  function append(settings,additions){
    const next={...settings};
    for(const [type,id,value] of additions){
      const key=readingPrefix+type+':'+id;
      if(Object.hasOwn(next,key)&&JSON.stringify(next[key])!==JSON.stringify(value))throw Error('Conflicting reading record');
      next[key]=value;
    }
    records(next);return next;
  }
  const ordered=map=>Array.from(map,([id,value])=>({...value,id})).sort(eventOrder);
  function view(settings){
    const data=records(settings), drafts=ordered(data.draft), approvals=ordered(data.approve);
    const removed=new Set([...data.delete.values()].map(d=>d.target));
    const pending=[],cards=[],conflicts=[];
    const seen=new Map(),byPending=new Map();
    for(const a of approvals){
      if(removed.has(a.target))continue;
      const d=data.draft.get(a.draft),p=data.pending.get(a.target);
      const card={...d,id:a.id,pendingId:a.target,source:p.sourceId===null?null:data.source.get(p.sourceId).text,origin:p.origin};
      const previous=byPending.get(a.target)||seen.get(senseKey(d));
      if(previous){conflicts.push({card,existingId:previous.id});continue;}
      byPending.set(a.target,card);seen.set(senseKey(d),card);cards.push(card);
    }
    const approvedTargets=new Set(approvals.map(a=>a.target));
    for(const p of ordered(data.pending)){
      if(removed.has(p.id)||approvedTargets.has(p.id))continue;
      const revisions=drafts.filter(d=>d.target===p.id),draft=revisions.at(-1)||null;
      pending.push({...p,source:p.sourceId===null?null:data.source.get(p.sourceId).text,draft});
    }
    return {pending,cards,conflicts,attempts:ordered(data.attempt)};
  }
  function enqueue(settings,input,newId,at=Date.now()){
    const data=records(settings),expression=input.expression.trim(),source=input.source?.trim()||null,meaning=input.meaning?.trim()||null;
    const additions=[];
    let sourceId=null;
    if(source){
      sourceId=[...data.source].find(([,entry])=>entry.text===source)?.[0]||newId();
      if(!data.source.has(sourceId))additions.push(['source',sourceId,{text:source}]);
    }
    // Retain repeat submissions for a deliberate user decision, not a silent overwrite.
    const duplicate=[...data.pending].filter(([,p])=>normal(p.expression)===normal(expression)&&
      (p.sourceId===null?null:data.source.get(p.sourceId).text)===source&&p.meaning===meaning).map(([id])=>id);
    if(duplicate.length&&!input.allowRepeat)return {settings,duplicate,id:null};
    const id=newId();
    additions.push(['pending',id,{at,expression,sourceId,meaning,origin:input.origin||'memory'}]);
    return {settings:append(settings,additions),duplicate,id};
  }
  function addDraft(settings,target,proposal,newId,at=Date.now()){
    const p=view(settings).pending.find(p=>p.id===target);
    if(!p)throw Error('Reading item is not pending');
    const id=newId();
    const d={target,at,base:proposal.base,meaning:p.meaning??proposal.meaning,example:proposal.example,translation:proposal.translation,range:proposal.range};
    return {settings:append(settings,[['draft',id,d]]),id};
  }
  function approve(settings,targets,newId,at=Date.now()){
    const v=view(settings),seen=new Set(v.cards.map(senseKey)),additions=[];
    for(const target of targets){
      const p=v.pending.find(p=>p.id===target);
      if(!p?.draft)throw Error('Reading draft required');
      const key=senseKey(p.draft);
      if(seen.has(key))throw Error('Duplicate reading meaning');
      seen.add(key);additions.push(['approve',newId(),{target,draft:p.draft.id,at}]);
    }
    return append(settings,additions);
  }
  function remove(settings,target,newId,at=Date.now()){
    if(!view(settings).pending.some(p=>p.id===target))throw Error('Reading item is not pending');
    return append(settings,[['delete',newId(),{target,at}]]);
  }
  function answer(settings,target,value,newId,at=Date.now()){
    const card=view(settings).cards.find(c=>c.id===target);
    if(!card)throw Error('Reading card unavailable');
    const correct=grade(value,card.meaning);
    return {correct,settings:append(settings,[['attempt',newId(),{target,at,verdict:correct?'correct':'wrong',retest:0}]])};
  }
  function stats(settings,schedule){
    return project(view(settings).attempts,schedule);
  }

  // Loop item UUIDs and source IDs are stable across both enrolled devices.
  // Replays (including after an ACK response is lost) produce identical keys.
  async function importTransfer(settings,batch){
    if(!batch||Object.keys(batch).sort().join(',')!=='id,items,version'||batch.version!==1||!goodId(batch.id)||
      !Array.isArray(batch.items)||!batch.items.length||batch.items.length>10)throw Error('Invalid reading batch');
    const changes=[],ids=new Set();
    for(const item of batch.items){
      if(!item||Object.keys(item).sort().join(',')!=='at,expression,id,source'||!goodId(item.id)||ids.has(item.id)||
        !time(item.at)||!clean(item.expression,120)||!clean(item.source,2000)||
        !normal(item.source).includes(normal(item.expression)))throw Error('Invalid reading transfer');
      ids.add(item.id);
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('memory-reading-source-v1:'+item.source))),v=>v.toString(16).padStart(2,'0')).join('');
      const sourceId=digest.slice(0,8)+'-'+digest.slice(8,12)+'-5'+digest.slice(13,16)+'-8'+digest.slice(17,20)+'-'+digest.slice(20,32);
      changes.push(['source',sourceId,{text:item.source}],['pending',item.id,{at:item.at,expression:item.expression,sourceId,meaning:null,origin:'loop'}]);
    }
    const next=append(settings,changes);
    return {settings:next,added:changes.filter(([type,id])=>type==='pending'&&!Object.hasOwn(settings,readingPrefix+type+':'+id)).length,
      keys:[...new Set(changes.map(([type,id])=>readingPrefix+type+':'+id))]};
  }
  return {records,append,view,enqueue,addDraft,approve,remove,answer,grade,stats,importTransfer};
})();

function validateJournals(settings){readingVocabulary.records(settings);meaningView(settings);translationIndex(settings);records(settings);japaneseReviews(settings);japaneseLiterals(settings);}
const api={readingVocabulary,mistakeCause,mistakeSummary,translations,japanese,validateJournals,isJournalKey,gradeFor,technicalRange,gradeChanges,gradeProposalKind,gradeProposal,reviewGrades,applyGrades,preferences,define,resolve,deduplicate,render,records,append,project,rangeSignature,rangeProposalKind,rangeProposal,applyRanges};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.MemoryWordQuiz=api;
})(typeof window==='undefined'?globalThis:window);
