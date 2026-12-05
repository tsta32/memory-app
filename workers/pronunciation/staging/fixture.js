'use strict';
if (!localStorage.getItem('srs_cards_v2')) {
  const cards = [
    {id:1,en:'The blue robot is ready.',ko:'파란 로봇이 준비됐어요.'},
    {id:2,en:'We can test the microphone now.',ko:'지금 마이크를 시험할 수 있어요.'},
    {id:3,en:'Please read the next sentence.',ko:'다음 문장을 읽어 주세요.'}
  ].map(card=>({...card,chapterId:1,stage:0,dueAt:1,ngCount:0}));
  localStorage.setItem('srs_chapters_v1',JSON.stringify({chapters:[{id:1,name:'음성 시험'}],nextId:2}));
  localStorage.setItem('srs_cards_v2',JSON.stringify({cards,nextId:4}));
}
