const {test}=require('node:test');
const assert=require('node:assert/strict');
const jp=require('../word-quiz').japanese;
const coach=require('../japanese-practice');
const bank=require('../japanese-practice-bank');
const q={context:'직장 동료에게 정중하게',ko:'시간이 남으면 잠깐 볼까요?'};
const feedback={verdict:'unnatural',corrected:'時間があれば少し会いませんか？',reason:'부드러운 제안에는 이 어미가 자연스럽다.',jaTarget:'少し会いませんか',koTarget:'잠깐 볼까요',alternatives:['少し会いましょうか','少し会いましょうか']};
test('500 unique short single-sentence prompts without Japanese answers',()=>{
 assert.equal(bank.questions.length,500);
 assert.equal(new Set(bank.questions.map(q=>q.ko)).size,500);
 for(const q of bank.questions){assert.ok(q.context&&q.category&&q.ko.length>=10&&q.ko.length<=30);assert.equal(Object.hasOwn(q,'ja'),false);assert.match(q.ko,/^[^.!?。！？]+[.?!]$/);}
 assert.equal(bank.categories.length,6);
 assert.ok(bank.questions.reduce((sum,q)=>sum+q.ko.length,0)/bank.questions.length<23);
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

test('native-level coaching distinguishes awkward translation from natural variants and asks for concise corrections',()=>{
 for(const criterion of ['문법적으로 맞거나 뜻이 통한다는 이유만으로 natural을 주지 마세요','부자연스러운 연어','원어민이 실제로 자연스럽게 쓸 다른 표현','조사·어휘·활용 오류는 단순 오타로 넘기지 마세요','두 절까지의 짧은 한 문장','natural이면 입력 답변을 그대로 유지','확실히 동등한 정답만 최대 2개','완성 문장을 다시 읽고','후보 수를 채우려고 억지로 만들지 마세요'])assert.ok(coach.systemPrompt.includes(criterion),criterion);
});

test('whole-sentence alternatives are ignored while at most two blank-only variants are retained',()=>{
 const question={context:'친구와 편한 존댓말',ko:'오늘은 기분 전환을 좀 하고 싶어요.'};
 const result=coach.parse(JSON.stringify({verdict:'unnatural',corrected:'今日は気分転換をしたいです。',reason:'어휘 선택',jaTarget:'気分転換',koTarget:'기분 전환',alternatives:['今日は気分をリフレッシュしたいです。','気分を変えたいです。','今日は気分転換','気晴らし','リフレッシュ','息抜き']}),question);
 assert.deepEqual(result.definition.answers,['気晴らし','リフレッシュ']);
 assert.equal(result.definition.ja.slice(...result.definition.jaRange),'気分転換');
});
