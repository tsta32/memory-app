const {test}=require('node:test');
const assert=require('node:assert/strict');
const jp=require('../word-quiz').japanese;
const coach=require('../japanese-practice');
const bank=require('../japanese-practice-bank');
const q={context:'직장 동료에게 정중하게',ko:'시간이 남으면 잠깐 볼까요?'};
const feedback={verdict:'unnatural',corrected:'時間があれば少し会いませんか？',reason:'부드러운 제안에는 이 어미가 자연스럽다.',jaTarget:'少し会いませんか',koTarget:'잠깐 볼까요',alternatives:['少し会いましょうか','少し会いましょうか']};
test('500 unique diverse prompts without Japanese answers',()=>{
 assert.equal(bank.questions.length,500);
 assert.equal(new Set(bank.questions.map(q=>q.ko)).size,500);
 for(const q of bank.questions){assert.ok(q.context&&q.category&&q.ko.length>=15);assert.equal(Object.hasOwn(q,'ja'),false);}
 assert.equal(bank.categories.length,6);
});
test('natural, style, and typo do not create an entry',()=>{
 for(const verdict of ['natural','style','typo'])assert.equal(coach.parse(JSON.stringify({...feedback,verdict}),q).definition,null);
});
test('actionable correction validates and appends one definition and wrong attempt; dedupes',()=>{
 const result=coach.parse(JSON.stringify(feedback),q);
 assert.equal(result.definition.ja.slice(...result.definition.jaRange),feedback.jaTarget);
 assert.equal(result.definition.ko.slice(...result.definition.koRange),feedback.koTarget);
 assert.deepEqual(result.definition.answers,['少し会いましょうか']);
 const additions=coach.additions({volume:82},result.definition,1000);
 const settings=jp.append({volume:82},additions);
 assert.equal(settings.volume,82);assert.equal(jp.records(settings).attempts[0].verdict,'wrong');
 assert.deepEqual(coach.additions(settings,coach.parse(JSON.stringify(feedback),q).definition),[]);
 const retired=jp.append(settings,[['retire',result.definition.id,true]]);
 assert.equal(jp.records(retired).retired.size,1);assert.equal(jp.records(retired).attempts.length,1);
});
test('reject invalid targets, ambiguous text, malformed feedback, invalid alternatives',()=>{
 for(const changed of [{jaTarget:'不明'},{koTarget:'없는 표현'},{corrected:feedback.corrected+feedback.jaTarget},{verdict:'bad'},{alternatives:[] ,reason:''},{alternatives:[{}]}]){
  assert.throws(()=>coach.parse(JSON.stringify({...feedback,...changed}),q));
 }
 assert.throws(()=>coach.parse('Not JSON',q));
});

test('live natural verdict with empty correction and explanation is accepted without persistence',()=>{
 const answer='今日は少し遅れて着きそうです。';
 const result=coach.parse(JSON.stringify({verdict:'natural',corrected:'',reason:'',jaTarget:'',koTarget:'',alternatives:[]}),q,answer);
 assert.equal(result.verdict,'natural');
 assert.equal(result.corrected,answer);
 assert.ok(result.reason);
 assert.equal(result.definition,null);
 for(const verdict of ['style','typo','unnatural'])assert.throws(()=>coach.parse(JSON.stringify({...feedback,verdict,corrected:'',reason:''}),q,answer));
});
