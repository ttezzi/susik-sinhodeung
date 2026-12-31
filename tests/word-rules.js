/* 히든워드 규칙 검사. 브라우저 없이 node 만으로 돈다: node tests/word-rules.js */
const fs = require('fs'), path = require('path');
const R = require('../word.js').rules;
const root = path.join(__dirname, '..');
const bin = fs.readFileSync(path.join(root, 'words/semantic-mix-v3.bin'));
const vocab = fs.readFileSync(path.join(root, 'words/semantic-mix-v3.txt'), 'utf8');
const oldVocab = fs.readFileSync(path.join(root, 'words/semantic-bge-v1.txt'), 'utf8');
const bytes = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length);
const poolText = fs.readFileSync(path.join(root, 'words/pool.txt'), 'utf8');
R.setData(vocab, bytes, poolText);

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name); } }

console.log('[낱말 자료와 유사도 점수]');
{
  const pool = R.pool();
  ok('낱말 사전이 3만 5천 개 이상이고 숨은 낱말 후보가 500개 이상이다', R.size() >= 35000 && pool.length >= 500);
  ok('숨은 낱말 후보는 모두 사전에 있는 두 글자 이상 한글 낱말이다', pool.every(w => R.has(w) && /^[가-힣]{2,}$/.test(w)) && new Set(pool).size === pool.length);
  ok('숨은 낱말 자신은 100점, 사전에 없는 말은 -1점이다', R.score('바다', '바다') === 100 && R.score('바다', '쀍쀍') === -1 && R.score('쀍쀍', '바다') === -1);
  ok('일상 낱말을 힌트로 낼 수 있다',
    '요리 딸 빵 연 케이크 휴대폰 이메일 크리스마스 월요일 빨간색 미국 제주도 프라이팬 미끄럼틀 소방관 텐트 응급실 생일선물'.split(' ').every(R.has));
  const oldWords = new Set(oldVocab.split(/\r?\n/));
  ok('컴퓨터가 쓰는 낱말은 옛 사전에 있던 것뿐이다', pool.every(w => oldWords.has(w) && R.near(w, 100).every(x => oldWords.has(x))));
  ok('비속어는 사전에 없다', !['창녀','강간','병신','포르노'].some(R.has));
  const f = (a,b) => R.score(a,b);
  ok('새로 넣은 낱말도 자연스럽게 채점한다',
    [['생일','케이크'],['겨울','크리스마스'],['부엌','프라이팬'],['병원','응급실']].every(([a,b]) => !oldWords.has(b) && f(a,b) >= 60)
    && [['김치','이메일'],['거울','제주도'],['거울','소방관']].every(([a,b]) => !oldWords.has(b) && f(a,b) >= 0 && f(a,b) < 40));
  ok('바다에 가까운 힌트와 무관한 단어를 구분한다',
    f('바다','해양') >= R.CUT && f('바다','바닷물') >= 83 && f('바다','파도') >= 60
    && f('바다','신청') < 20 && f('바다','감기') < 20);
  ok('일상 연상어를 살리되 서로 무관한 단어는 낮다',
    [['우산','비'],['토끼','당근'],['소풍','김밥'],['여름','모기'],['고양이','생선'],
      ['도서관','책'],['비행기','공항'],['학교','선생님'],['병원','의사'],['겨울','눈']].every(([a,b]) => f(a,b) >= 60 && f(a,b) < R.CUT)
    && f('강아지','냉면') < 20 && f('도서관','김밥') < 20);
  ok('손님–고객과 나무–소나무가 무관한 단어보다 높게 나온다',
    f('손님','고객') >= 85 && f('손님','고객') > f('손님','생일') + 25
    && f('나무','소나무') > f('나무','도토리') && f('나무','질책') < 25);
  ok('다의어, 어형 유사 단어와 확실한 관계를 가려낸다',
    f('배','선박') > f('배','사과') + 15 && f('은행','예금') > f('은행','나무') + 25
    && f('사과','다과') < 60 && f('대학','대학교') >= R.CUT && f('겨울','겨울철') >= R.CUT);
  const at = (list, q) => list.slice().sort((a, b) => a - b)[Math.floor(list.length * q)];
  const human = [
    '제비 봄 새 놀부 처마 둥지 까치 참새 날개 다리 강남',
    '고속도로 자동차 도로 운전 버스 명절 속도 트럭 터널',
    '지하실 계단 창고 어둠 집 지하 건물 공포 귀신 곰팡이 주차장 비밀 감옥',
    '선수 운동 축구 경기 감독 올림픽 야구 메달 훈련 코치 농구 유니폼',
    '굴뚝 연기 공장 지붕 벽난로 집 불 아궁이 벽돌',
    '칫솔 치약 이빨 치과 화장실 치아 세면대 아침 컵 비누',
    '감기 기침 독감 병원 약 열 겨울 재채기 마스크 바이러스 환자 두통',
    '막걸리 술 소주 쌀 맥주 농부 비 주전자 안주 누룩 전통 잔치',
    '오리 닭 거위 백조 새 호수 부리 연못 고기 동물 농장 달걀',
    '대통령 선거 국회의원 정치 나라 국민 투표 총리 정부 연설',
    '요가 운동 명상 자세 다이어트 인도 매트 호흡 몸매 건강 체조',
    '전화 통화 번호 친구 공중전화 메시지 목소리 편지 스마트폰 약속 배터리',
    '상금 돈 우승 대회 복권 경품 퀴즈 메달 승리 도박 세금 선수',
    '수박 여름 과일 씨 참외 줄무늬 더위 바다 멜론 호박 물',
    '시소 놀이터 그네 아이 균형 어린이 무게 친구 공원 저울'
  ].flatMap(line => { const [w, ...hints] = line.split(' '); return hints.map(h => f(w, h)); });
  const apart = [101, 257, 389].flatMap(d => pool.map((w, i) => f(w, pool[(i + d) % pool.length])));
  ok('사람이 떠올릴 힌트는 낮게 나오지 않고 상관없는 낱말은 낮다',
    human.length === 150 && at(human, 0.5) >= 68 && human.filter(s => s < 30).length <= 18
    && at(apart, 0.5) <= 5 && at(apart, 0.9) <= 41);
  console.log('  사람 힌트 가운데 ' + at(human, 0.5) + '점, 30점 미만 ' + human.filter(s => s < 30).length + '/150 · 상관없는 쌍 가운데 ' + at(apart, 0.5) + '점, 위 10% ' + at(apart, 0.9) + '점');
  ok('글자만 닮은 말이 95%로 판을 끝내지 않는다',
    [['거울','저울'],['로켓','라켓'],['커튼','코튼'],['고릴라','게릴라'],['굴뚝','굴곡'],['마늘','바늘']].every(([a,b]) => R.has(a) && R.has(b) && f(a,b) < 85)
    && f('냉면','냉장') < 90 && f('택시','택배') < 90 && f('보조개','보조배터리') < 60 && f('땅콩','콩') >= R.CUT);
  ok('사물의 관계로 떠올리는 말도 낮지 않다',
    [['선풍기','부채'],['굴뚝','연기'],['시소','놀이터'],['미용사','가위'],['제비','둥지'],['갑옷','칼']].every(([a,b]) => f(a,b) >= 50));
  ok('영어로만 같은 낱말(spring, groom)이 판을 끝낼 만큼 높지 않다',
    [['용수철','봄'],['신랑','마부'],['화살','좌회전'],['얼굴','안도']].every(([a,b]) => R.has(a) && R.has(b) && f(a,b) < 90));
  ok('사전에 나중에 넣은 낱말이 아무 데나 붙지 않는다',
    f('양동이','물티슈') < 80 && [['강아지','이어버드'],['김치','블루투스'],['바다','키보드']].every(([a,b]) => R.has(a) && R.has(b) && f(a,b) < 30));
  ok('추가한 생활어를 채점한다', ['테슬라','전기차','키보드','콩','질책','뇌'].every(R.has)
    && f('컴퓨터','키보드') > f('컴퓨터','김치') && f('사고','테슬라') >= 0);
  ok('점수는 순서나 다시 읽는 시점과 무관하다',
    f('학교','학원') === f('학원','학교') && f('거울','창문') === f('창문','거울'));
  let all = true, some = 0, full = 0;
  for (const w of pool) {
    const near = R.near(w, 10);
    for (const x of near) { const s = f(w,x); if (s < 0 || s > 99 || s !== Math.round(s)) all = false; }
    const n = near.filter(x => f(w,x) >= R.CUT).length;
    if (n) some++;
    if (n === 10) full++;
  }
  some /= pool.length; full /= pool.length;
  ok('다른 낱말은 0~99점 정수이며, 특정 단어의 95% 도달을 강제하지 않는다',
    all && some > 0.6 && some < 0.9 && full < 0.15);
  console.log('  가까운 열 개 중 95% 이상이 하나 이상인 낱말 ' + some.toFixed(3) + ', 열 개 모두인 낱말 ' + full.toFixed(3));
  let wrong = false;
  const lines = vocab.split('\n');
  [lines[0], lines[1]] = [lines[1], lines[0]];
  try { R.setData(lines.join('\n'), bytes, poolText); } catch { wrong = true; }
  const old = ['words/semantic-bge-v1.bin', 'words/semantic-mix-v2.bin'].every(p => {
    const b = fs.readFileSync(path.join(root, p));
    try { R.setData(oldVocab, b.buffer.slice(b.byteOffset, b.byteOffset + b.length), poolText); return false; } catch { return true; }
  });
  const badCore = [0, lines.length + 1].every(core => {
    const b = bytes.slice(0);
    new DataView(b).setUint32(16, core, true);
    try { R.setData(vocab, b, poolText); return false; } catch { return true; }
  });
  ok('벡터와 사전의 순서나 버전, 앞쪽 낱말 수가 맞지 않으면 채점을 시작하지 않는다', wrong && old && badCore);
  const d1 = R.deal(), d2 = R.deal(() => 0);
  ok('낱말 다섯 개를 겹치지 않게 나눠 준다', d1.length === 5 && new Set(d1).size === 5 && d1.every(w => pool.includes(w)) && d2.join() === pool.slice(0, 5).join());
  const a = R.autoHint('바다', ['파도']);
  ok('컴퓨터가 대신 내는 힌트는 사전에 있고, 숨은 낱말도 이미 낸 힌트도 아니며 95점 미만이다', R.has(a) && a !== '바다' && a !== '파도' && R.score('바다', a) < R.CUT);
  ok('컴퓨터가 대신 내는 힌트는 어떤 숨은 낱말에서도 엉뚱하지 않다(가족 낱말 포함)',
    pool.every(w => {
      const near = R.near(w, 100).slice(14).filter(x => f(w, x) < R.CUT).slice(0, 9);
      return [[], near].every(used => [0, 0.5, 0.99].every(r => {
        const x = R.autoHint(w, used, () => r), s = f(w, x);
        return s >= 50 && s < R.CUT && !used.includes(x);
      }));
    }));
  ok('낱말 다듬기: 빈칸을 없애고 12자까지만 본다', R.norm(' 바 다 ') === '바다' && R.norm(null) === '' && R.norm('가'.repeat(20)).length === 12);
}

/* 기록 만들기 도우미 */
const rec = () => R.newRec();
const H = (s, end, rv, ri) => ({ s, end: end ? 1 : 0, rv: rv || '', ri: ri === undefined ? -1 : ri });

console.log('\n[히든워드 오답 공개와 정렬]');
{
  const a=rec(), b=rec(), c=rec();
  for (const r of [a,b,c]) r.pk[0]=1;
  const turn=()=>R.replay(3,[a,b,c]).turns[0];
  a.h['0.0']=H([75],true,'비',0);
  b.g['0.0.0']='하늘';
  b.g2['0.0.0']='구름';
  const first=turn();
  ok('상대가 먼저 제출해도 내 화면과 관전에 단어가 먼저 나오지 않는다',
    R.answerSeats(first.stages[0],2).length===0 && R.answerSeats(first.stages[0],-1).length===0
    && R.missesOf(first,2).others.length===0);
  c.g['0.0.0']='장화';
  c.g2['0.0.0']='우비';
  ok('모든 답이 도착해도 채점 전에는 내 답만 보인다',R.answerSeats(turn().stages[0],2).join()==='2' && !R.missesOf(turn(),2).mine.length);
  a.j['0.0']={w:[],open:''};
  a.h['0.1']=H([65],true,'소나기',0);
  b.g['0.0.1']='폭풍';
  const second=turn(), seen=R.missesOf(second,2);
  ok('두 번째 추리자의 피스 답까지 내 오답이 먼저 나오고 이번 차수 미채점 답은 제외한다',
    R.answerSeats(second.stages[0],2).join()==='2,1' && seen.mine.join()==='장화,우비' && seen.others.join()==='하늘,구름');
  c.g['0.0.1']='구름';
  a.j['0.1']={w:[],open:''};
  const after=R.missesOf(turn(),2);
  ok('같은 오답은 내 오답에 한 번만 표시한다',after.mine.join()==='장화,우비,구름' && after.others.join()==='하늘,폭풍');
  ok('관전에서는 내 오답을 따로 만들지 않는다',R.missesOf(turn(),-1).mine.length===0 && R.missesOf(turn(),-1).others.length===5);
}

{
  const a = { s: [], words: [] };
  const rec = R.newRec(), other = R.newRec();
  rec.pk[0] = other.pk[0] = 1; rec.h['0.0'] = a;
  ok('비밀 단어를 실수로 제출해도 공개 기록에 남지 않는다', !R.recordHint(a, '정답', 100, '정답') && !JSON.stringify(rec).includes('정답'));
  const seen = () => R.replay(2, [rec, other]).turns[0].stages[0];
  R.recordHint(a, '파도', 61, '정답');
  R.recordHint(a, '갈매기', 94, '정답');
  ok('95% 미만 단어와 점수는 공유 기록에 바로 나오고 입력은 계속된다',
    seen().words.join() === '파도,갈매기' && seen().s.join() === '61,94' && R.replay(2, [rec, other]).phase === 'hint');
  R.recordHint(a, '바닷물', 95, '정답');
  ok('정확히 95%에서 종료되고 먼저 낸 단서도 남는다',
    R.replay(2, [rec, other]).phase === 'guess' && seen().words.join() === '파도,갈매기,바닷물' && seen().ri === 2 && !R.recordHint(a, '해변', 80, '정답'));
  const b = { s: [], words: [] };
  for (let i = 0; i < 9; i++) R.recordHint(b, '단서'+i, i === 2 ? 94 : i, '정답');
  const beforeCap = !b.end;
  R.recordHint(b, '마지막', 80, '정답');
  ok('95% 미만 열 개에서 종료하고 최고점 강조와 함께 열 개 모두 남는다', beforeCap && b.end && b.words.length === 10 && b.ri === 2);
}

console.log('\n[판 진행: 고르기 → 힌트 → 답 → 채점]');
{
  let a = rec(), b = rec(), c = rec(), d = R.replay(3, [a, b, c]);
  ok('처음에는 모두 숨은 낱말을 골라야 한다', d.phase === 'pick' && d.round === 0 && d.need.join() === '0,1,2' && d.score.join() === '0,0,0');
  a.pk[0] = 1; c.pk[0] = 1; d = R.replay(3, [a, b, c]);
  ok('안 고른 사람만 남는다', d.phase === 'pick' && d.need.join() === '1');
  b.pk[0] = 1; d = R.replay(3, [a, b, c]);
  ok('모두 고르면 첫 번째 사람이 출제자가 되어 1차 힌트를 낸다', d.phase === 'hint' && d.setter === 0 && d.stage === 0 && d.turns.length === 1);
  a.h['0.0'] = H([40, 62], false); d = R.replay(3, [a, b, c]);
  ok('구버전 점수 전용 기록도 입력 상태를 복구할 수 있다', d.phase === 'hint' && d.turns[0].stages[0].s.join() === '40,62' && d.turns[0].stages[0].rv === '');
  a.h['0.0'] = H([40, 62], true, '파도', 1); d = R.replay(3, [a, b, c]);
  ok('힌트가 끝나면 공개된 힌트와 함께 답을 적는 단계가 된다', d.phase === 'guess' && d.need.join() === '1,2' && d.turns[0].stages[0].rv === '파도' && d.turns[0].stages[0].ri === 1);
  b.g['0.0.0'] = '바다'; d = R.replay(3, [a, b, c]);
  ok('답을 낸 사람은 빠지고 나머지를 기다린다', d.phase === 'guess' && d.need.join() === '2' && d.turns[0].stages[0].g[1] === '바다');
  c.g['0.0.0'] = ''; d = R.replay(3, [a, b, c]);
  ok('답 없이 넘긴 것도 낸 것으로 친다(채점을 기다린다)', d.phase === 'guess' && d.need.length === 0 && d.turns[0].stages[0].w === null);
  a.j['0.0'] = { w: [1], open: '바다' }; d = R.replay(3, [a, b, c]);
  ok('맞힌 사람이 1점을 얻고 그 출제가 끝나며 다음 사람이 출제자가 된다', d.phase === 'hint' && d.setter === 1 && d.stage === 0 && d.score.join() === '0,1,0' && d.turns[0].done && d.turns[0].open === '바다');
}
{
  // 아무도 못 맞히면 출제자가 1·2·3점
  const a = rec(), b = rec(); a.pk[0] = 1; b.pk[0] = 1;
  a.h['0.0'] = H([30], true, '가', 0); b.g['0.0.0'] = '틀림'; a.j['0.0'] = { w: [], open: '' };
  let d = R.replay(2, [a, b]);
  ok('1차에서 아무도 못 맞히면 출제자가 1점을 얻고 2차 힌트로 간다', d.phase === 'hint' && d.setter === 0 && d.stage === 1 && d.score.join() === '1,0' && !d.turns[0].done && d.turns[0].open === '');
  a.h['0.1'] = H([50], true, '나', 0); b.g['0.0.1'] = '또틀림'; a.j['0.1'] = { w: [], open: '' };
  d = R.replay(2, [a, b]);
  ok('2차에서도 못 맞히면 출제자가 2점을 더 얻는다 (합계 3점)', d.stage === 2 && d.score.join() === '3,0');
  a.h['0.2'] = H([70], true, '다', 0); b.g['0.0.2'] = '끝까지틀림'; a.j['0.2'] = { w: [], open: '바다' };
  d = R.replay(2, [a, b]);
  ok('3차까지 못 맞히면 출제자가 3점을 더 얻고(합계 6점) 숨은 낱말이 공개되며 다음 출제자로 넘어간다', d.setter === 1 && d.stage === 0 && d.score.join() === '6,0' && d.turns[0].done && d.turns[0].open === '바다' && d.turns[0].stages.length === 3);
  // 두 번째 출제자: 2차에서 맞힘
  b.h['0.0'] = H([20], true, '라', 0); a.g['0.1.0'] = '아님'; b.j['0.0'] = { w: [], open: '' };
  b.h['0.1'] = H([96], true, '마', 0); a.g['0.1.1'] = '학교'; b.j['0.1'] = { w: [0], open: '학교' };
  d = R.replay(2, [a, b]);
  ok('1라운드가 끝나면 2라운드 숨은 낱말을 고른다', d.phase === 'pick' && d.round === 1 && d.score.join() === '7,1' && d.turns.length === 2);
  a.pk[1] = 1; b.pk[1] = 1;
  a.h['1.0'] = H([10], true, '바', 0); b.g['1.0.0'] = '하늘'; a.j['1.0'] = { w: [1], open: '하늘' };
  d = R.replay(2, [a, b]);
  ok('2라운드는 점수가 두 배다: 맞히면 2점', d.round === 1 && d.setter === 1 && d.score.join() === '7,3');
  b.h['1.0'] = H([10], true, '사', 0); a.g['1.1.0'] = '땡'; b.j['1.0'] = { w: [], open: '' };
  b.h['1.1'] = H([10], true, '아', 0); a.g['1.1.1'] = '땡땡'; b.j['1.1'] = { w: [], open: '' };
  d = R.replay(2, [a, b]);
  ok('2라운드에서 못 맞히면 출제자가 2점, 4점을 얻는다', d.stage === 2 && d.score.join() === '7,9');
  b.h['1.2'] = H([10], true, '자', 0); a.g['1.1.2'] = '의사'; b.j['1.2'] = { w: [0], open: '의사' };
  d = R.replay(2, [a, b]);
  ok('두 라운드가 끝나면 게임이 끝난다', d.phase === 'end' && d.score.join() === '9,9' && d.turns.length === 4 && d.turns.every(t => t.done));
  ok('등수: 점수가 같으면 같은 등수', R.ranks([9, 9]).join() === '1,1' && R.ranks([3, 7, 3, 1]).join() === '2,1,2,4');
  ok('같은 기록이면 언제나 같은 판이 나온다', JSON.stringify(R.replay(2, [a, b])) === JSON.stringify(R.replay(2, [JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b))])));
}

console.log('\n[자리 비움 · 나감 · 이상한 기록]');
{
  const mk3 = () => { const r = [rec(), rec(), rec()]; r.forEach(x => { x.pk[0] = 1; }); return r; };
  let [a, b, c] = [rec(), rec(), rec()]; a.pk[0] = 1; b.pk[0] = 1;
  a.sk['0.2'] = 1;
  let d = R.replay(3, [a, b, c]);
  ok('낱말을 안 고른 사람을 누가 넘기면 고르기가 끝나고 게임이 시작된다', d.phase === 'hint' && d.setter === 0);
  a.h['0.0'] = H([50], true, '가', 0); b.g['0.0.0'] = '바다'; c.g['0.0.0'] = '강'; a.j['0.0'] = { w: [1], open: '바다' };
  b.h['0.0'] = H([50], true, '나', 0); a.g['0.1.0'] = '학교'; b.j['0.0'] = { w: [0], open: '학교' };
  d = R.replay(3, [a, b, c]);
  ok('넘겨진 사람은 그 라운드에 출제하지 않는다(답은 낼 수 있다): 곧바로 2라운드 고르기', d.phase === 'pick' && d.round === 1 && d.turns.length === 2 && d.score.join() === '1,1,0');

  [a, b, c] = mk3();
  b.sk['0.0'] = 1;
  d = R.replay(3, [a, b, c]);
  ok('힌트를 내지 않고 사라진 출제자를 넘기면 다음 사람 차례가 된다', d.phase === 'hint' && d.setter === 1 && d.turns[0].cut && d.turns[0].done);
  [a, b, c] = mk3();
  a.h['0.0'] = H([30], true, '가', 0); b.g['0.0.0'] = '땡'; c.g['0.0.0'] = '땡'; a.j['0.0'] = { w: [], open: '' }; c.sk['0.0'] = 1;
  d = R.replay(3, [a, b, c]);
  ok('채점까지 끝난 차의 점수는 남고, 그 뒤 차부터 넘어간다', d.setter === 1 && d.score.join() === '1,0,0' && d.turns[0].cut && d.turns[0].stages.length === 2);

  [a, b, c] = mk3();
  d = R.replay(3, [a, b, c], [false, false, true]);
  ok('나간 사람은 답을 기다리지 않는다', (() => { a.h['0.0'] = H([30], true, '가', 0); const x = R.replay(3, [a, b, c], [false, false, true]); return x.phase === 'guess' && x.need.join() === '1'; })());
  a.j['0.0'] = { w: [1], open: '바다' }; b.g['0.0.0'] = '바다';
  b.h['0.0'] = H([30], true, '나', 0); a.g['0.1.0'] = '학교'; b.j['0.0'] = { w: [0], open: '학교' };
  d = R.replay(3, [a, b, c], [false, false, true]);
  ok('나간 사람의 출제 차례는 건너뛴다', d.phase === 'pick' && d.round === 1 && d.need.join() === '0,1' && d.turns.length === 3 && d.turns[2].cut);
  d = R.replay(3, [rec(), rec(), rec()], [false, true, false]);
  ok('나간 사람은 낱말 고르기도 기다리지 않는다', d.phase === 'pick' && d.need.join() === '0,2');

  // 이상한 기록
  d = R.replay(2, [null, 'x']);
  ok('기록이 비었거나 엉뚱해도 멈추지 않는다', d.phase === 'pick' && d.need.join() === '0,1');
  [a, b] = [rec(), rec()]; a.pk[0] = 1; b.pk[0] = 1;
  a.h['0.0'] = { s: [150, -3, 'x', 12.6, 1, 2, 3, 4, 5, 6, 7, 8], end: 1, rv: '   파 도 ', ri: 99 }; a.j['0.0'] = { w: [0, 1, 1, 5, 'a'], open: ' 바 다 ' }; b.g['0.0.0'] = 42;
  d = R.replay(2, [a, b]);
  const st = d.turns[0].stages[0];
  ok('점수는 0~100으로, 힌트는 10개까지로 다듬는다', st.s.length === 10 && st.s[0] === 100 && st.s[1] === 0 && st.s[2] === 0 && st.s[3] === 13 && st.ri === -1 && st.rv === '파도');
  ok('채점의 정답자 명단에서 출제자 자신·없는 자리·겹친 자리는 뺀다', st.w.join() === '1' && d.score.join() === '0,1' && d.turns[0].open === '바다');
  ok('글자가 아닌 답은 안 낸 것으로 본다', st.g[1] === undefined);
}

console.log('\n[시즌 3 규칙: 피스(추가 정답권) · 자동완성 · AI]');
{
  // 피스(추가 정답권): 기본 2개, 한 단어당 최대 1개 사용
  const a = rec(), b = rec(); a.pk[0] = 1; b.pk[0] = 1;
  a.h['0.0'] = H([60], true, '파도', 0);
  b.g['0.0.0'] = '호수'; b.g2['0.0.0'] = '바다';
  let d = R.replay(2, [a, b]);
  ok('피스를 쓰면 두 번째 답(g2)이 기록되고 피스가 1개 차감된다', d.pieces.join() === '2,1' && d.turns[0].stages[0].g2[1] === '바다');
  // 같은 단어(0라운드 0번 출제자) 2차에서 피스를 또 쓰려 해도 한 단어당 1개 제한이라 무시된다
  a.j['0.0'] = { w: [], open: '' };
  a.h['0.1'] = H([70], true, '물결', 0);
  b.g['0.0.1'] = '강'; b.g2['0.0.1'] = '바다';
  d = R.replay(2, [a, b]);
  ok('한 단어당 피스는 최대 1개까지만 쓸 수 있다', d.pieces.join() === '2,1' && d.turns[0].stages[1].g2[1] === undefined);

  // 자동완성
  const sg = R.suggest('바다', ['바다'], 5);
  ok('사전 자동완성은 입력어와 맞는 사전에 있는 명사를 돌려주며 제외어를 뺀다', sg.length > 0 && sg.every(w => R.has(w) && w !== '바다'));
  ok('자동완성은 적은 낱말이 사전에 있으면 맨 앞에, 그다음은 옛 낱말부터 보여 준다', R.suggest('연', [], 3).join() === '연,연구,연결' && !R.suggest('연', ['연']).includes('연') && R.suggest('미끄럼').includes('미끄럼틀'));

  // AI 힌트 · 추리
  const ah = R.aiPickHint('바다', ['파도'], 'normal');
  ok('AI 힌트는 사전에 있는 새 명사다', R.has(ah) && ah !== '바다' && ah !== '파도');
  const ag = R.aiGuess([{ w: '파도', s: R.score('바다', '파도') }], ['호수'], 'hard');
  ok('AI 공격 추리는 유효한 후보 낱말을 돌려준다', ag.length === 2 && ag.every(w => R.has(w) && w !== '파도' && w !== '호수'));
}

ok('중간에 나간 사람은 등수에서 빠진다(0등)', R.ranks([5, 3, 3], [true, false, false]).join() === '0,1,1');
console.log(`\n히든워드 규칙: 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
