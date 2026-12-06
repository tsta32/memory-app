'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalize}=require('../sentence-library');
const {define,resolve,deduplicate,render}=require('../word-quiz');

const card={id:'id:number:1',en:'We identified the cause and followed up.',ko:'우리는 원인을 파악하고 후속 조치를 했다.'};
const indices=(text,part)=>[text.indexOf(part),text.indexOf(part)+part.length];
const ranges=(card,en,ko)=>({en:indices(card.en,en),ko:indices(card.ko,ko)});

test('original tense and multiword spelling are taken directly from the selected source',async()=>{
  const verb=await define(card,ranges(card,'identified','파악하고'));
  const phrase=await define(card,ranges(card,'followed up','후속 조치를 했다'));
  assert.notEqual(verb.id,phrase.id);
  assert.equal((await resolve(card,verb)).en.target,'identified');
  const prompt=await resolve(card,phrase);
  assert.equal(prompt.en.target,'followed up');
  assert.equal(prompt.ko.target,'후속 조치를 했다');
  assert.equal(prompt.en.before+prompt.en.target+prompt.en.after,card.en);
  assert.equal(prompt.ko.before+prompt.ko.target+prompt.ko.after,card.ko);
  assert.deepEqual(Object.keys(phrase).sort(),['cardId','en','id','ko','sourceSha256']);
  assert.ok(!JSON.stringify(phrase).includes('followed'));
});

test('edited text and deleted or replaced identities cannot use an earlier range',async()=>{
  const entry=await define(card,ranges(card,'identified','파악하고'));
  assert.equal(await resolve({...card,en:card.en+' Now.'},entry),null);
  assert.equal(await resolve({...card,ko:card.ko+' 이제.'},entry),null);
  assert.equal(await resolve({...card,id:'id:number:2'},entry),null);
  assert.equal(await resolve(null,entry),null);
  await assert.rejects(define(card,ranges(card,'dentified','파악하고')),/Invalid/);
  const emoji={...card,ko:'📚 공부했다.'};
  await assert.rejects(define(emoji,{en:indices(card.en,'identified'),ko:[1,5]}),/Invalid/);
});

test('duplicate surface and meaning are suppressed but different meanings remain',async()=>{
  async function prompt(card,en,ko){return resolve(card,await define(card,ranges(card,en,ko)));}
  const one=await prompt(card,'identified','파악하고');
  const two=await prompt({...card,id:'id:number:2'},'identified','파악하고');
  const distinct=await prompt({...card,id:'id:number:3',ko:'확인했다.'},'identified','확인했다');
  assert.deepEqual(deduplicate([one,two,distinct],normalize),[one,distinct]);
});

test('render preserves both lines and inserts highlight and restored answer as text',async()=>{
  const prompt=await resolve(card,await define(card,ranges(card,'followed up','후속 조치를 했다')));
  const container=()=>({
    ownerDocument:{createElement:()=>({setAttribute(name,value){this[name]=value;}})},
    replaceChildren(...children){this.children=children;}
  });
  const nodes={english:container(),korean:container()};
  render(prompt,nodes);
  assert.equal(nodes.english.children[1].textContent,'________');
  assert.equal(nodes.korean.children[1].className,'word-quiz-highlight');
  assert.equal(nodes.korean.children[1].textContent,'후속 조치를 했다');
  render(prompt,nodes,true);
  assert.equal(nodes.english.children[1].textContent,'followed up');
});
