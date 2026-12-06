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
async function revision(card) {
  const bytes=new TextEncoder().encode(JSON.stringify([card.en,card.ko]));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}

async function define(card,{en,ko},id=crypto.randomUUID()) {
  if (!validateCard(card) || !uuid.test(id) || !validRange(card.en,en,true) || !validRange(card.ko,ko,false)) {
    throw Error('Invalid sentence range');
  }
  return {id,cardId:card.id,sourceSha256:await revision(card),en:[...en],ko:[...ko]};
}

function parts(text,[start,end]) {
  return {before:text.slice(0,start),target:text.slice(start,end),after:text.slice(end)};
}

async function resolve(card,entry) {
  if (!validateCard(card) || !entry || entry.cardId!==card.id || !uuid.test(entry.id) ||
      !validRange(card.en,entry.en,true) || !validRange(card.ko,entry.ko,false) ||
      entry.sourceSha256!==await revision(card)) return null;
  return {id:entry.id,cardId:entry.cardId,en:parts(card.en,entry.en),ko:parts(card.ko,entry.ko)};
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

function render(prompt,{english,korean},revealed=false) {
  function line(container,part,targetLabel,className,text){
    const target=container.ownerDocument.createElement('span');
    target.className=className;
    target.textContent=text;
    if (targetLabel)target.setAttribute('aria-label',targetLabel);
    container.replaceChildren(part.before,target,part.after);
  }
  line(korean,prompt.ko,'','word-quiz-highlight',prompt.ko.target);
  line(english,prompt.en,revealed?'':'빈칸','word-quiz-blank',revealed?prompt.en.target:'________');
}

const api={define,resolve,deduplicate,render};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.MemoryWordQuiz=api;
})(typeof window==='undefined'?globalThis:window);
