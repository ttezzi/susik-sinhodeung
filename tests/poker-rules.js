/* 기억포커 규칙 단위 검증 (node tests/poker-rules.js)
   - 결정론 배분(16장 격자 + 3장 공유 카드 중복 없음)
   - 포커 10개 족보 판정(로열 스트레이트 플러시 ~ 하이카드, A-2-3-4-5 휠 스트레이트 포함)
   - 동점 키커 비교 · 완전 무승부 판정
   - 최강 조합 탐색(bestChoice) 및 AI 기억력 모델(난이도별 성능)
   - 다인 멀티라운드 replay(암기 → 선택 → 공개 → 종료 · 이탈자 처리) */
const R = require('../poker.js').rules;
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; console.error('실패: ' + name + (detail ? ' → ' + detail : '')); }
}
const gameSource = require('fs').readFileSync(require.resolve('../poker.js'), 'utf8');
ok('그만하기 버튼은 기존 종료 동작을 유지한다', gameSource.includes('data-pk="tolist">그만하기</button>') && !gameSource.includes('나가기'));

// 카드 ID 도우미: suit(0:♠ 1:♥ 2:♦ 3:♣), rank(2..14, 14=A)
const C = (s, r) => s * 13 + (r - 2);

// 1. 배분 결정론 & 중복 없음
const dailySeed = require('../ux.js').dailySeed('poker', '2026-12-12');
const restoredSeed = JSON.parse(JSON.stringify({ seed: dailySeed })).seed;
ok('오늘의 기억포커 3개 라운드 모두 복구 시드에서 같은 카드가 나온다',
  [0, 1, 2].every(r => JSON.stringify(R.dealRound(dailySeed, r)) === JSON.stringify(R.dealRound(restoredSeed, r))));
let dealOk = true;
for (let seed = 1; seed <= 80; seed++) {
  const a = R.dealRound(seed, 0), b = R.dealRound(seed, 0), r1 = R.dealRound(seed, 1);
  if (a.grid.length !== 16 || a.board.length !== 3) dealOk = false;
  if (JSON.stringify(a) !== JSON.stringify(b)) dealOk = false;
  if (JSON.stringify(a) === JSON.stringify(r1)) dealOk = false;
  const all = new Set([...a.grid, ...a.board]);
  if (all.size !== 19) dealOk = false;
  for (const id of all) if (id < 0 || id >= 52) dealOk = false;
}
ok('dealRound: 80개 시드 모두 결정론 일치, 16+3=19장 중복 없음', dealOk);

// 2. 10개 포커 족보 판정
const hRoyal = R.evalHand([C(0, 14), C(0, 13), C(0, 12), C(0, 11), C(0, 10)]);
const hStFl = R.evalHand([C(1, 9), C(1, 8), C(1, 7), C(1, 6), C(1, 5)]);
const hWheelSF = R.evalHand([C(2, 14), C(2, 2), C(2, 3), C(2, 4), C(2, 5)]);
const hFour = R.evalHand([C(0, 13), C(1, 13), C(2, 13), C(3, 13), C(0, 2)]);
const hFull = R.evalHand([C(0, 12), C(1, 12), C(2, 12), C(0, 7), C(1, 7)]);
const hFlush = R.evalHand([C(3, 14), C(3, 11), C(3, 8), C(3, 4), C(3, 2)]);
const hStr = R.evalHand([C(0, 10), C(1, 9), C(2, 8), C(3, 7), C(0, 6)]);
const hWheel = R.evalHand([C(0, 14), C(1, 2), C(2, 3), C(3, 4), C(0, 5)]);
const hTri = R.evalHand([C(0, 8), C(1, 8), C(2, 8), C(0, 14), C(1, 4)]);
const hTwo = R.evalHand([C(0, 11), C(1, 11), C(2, 5), C(3, 5), C(0, 14)]);
const hOne = R.evalHand([C(0, 14), C(1, 14), C(2, 9), C(3, 6), C(0, 3)]);
const hHigh = R.evalHand([C(0, 14), C(1, 12), C(2, 9), C(3, 6), C(0, 2)]);

ok('로열 스트레이트 플러시 (cat=9)', hRoyal.cat === 9 && hRoyal.name === '로열 스트레이트 플러시');
ok('스트레이트 플러시 (cat=8)', hStFl.cat === 8 && hStFl.tie[0] === 9);
ok('A-2-3-4-5 휠 스트레이트 플러시 (cat=8, high=5)', hWheelSF.cat === 8 && hWheelSF.tie[0] === 5);
ok('포카드 (cat=7)', hFour.cat === 7 && hFour.tie[0] === 13);
ok('풀하우스 (cat=6)', hFull.cat === 6 && hFull.tie[0] === 12 && hFull.tie[1] === 7);
ok('플러시 (cat=5)', hFlush.cat === 5 && hFlush.tie[0] === 14);
ok('스트레이트 (cat=4)', hStr.cat === 4 && hStr.tie[0] === 10);
ok('A-2-3-4-5 휠 스트레이트 (cat=4, high=5)', hWheel.cat === 4 && hWheel.tie[0] === 5);
ok('트리플 (cat=3)', hTri.cat === 3 && hTri.tie[0] === 8);
ok('투페어 (cat=2)', hTwo.cat === 2 && hTwo.tie[0] === 11 && hTwo.tie[1] === 5);
ok('원페어 (cat=1)', hOne.cat === 1 && hOne.tie[0] === 14);
ok('하이카드 (cat=0)', hHigh.cat === 0 && hHigh.tie[0] === 14);

const ordered = [hRoyal, hStFl, hWheelSF, hFour, hFull, hFlush, hStr, hWheel, hTri, hTwo, hOne, hHigh];
let orderOk = true;
for (let i = 0; i < ordered.length - 1; i++) {
  if (R.compareHands(ordered[i], ordered[i + 1]) <= 0) orderOk = false;
}
ok('10개 족보 및 휠 스트레이트 우열 순서가 정확하다', orderOk);

// 3. 키커 동점 판정 & 무늬 서열(♠ > ♥ > ♦ > ♣) & 완전 동일 카드 무승부
const p1 = R.evalHand([C(0, 10), C(1, 10), C(2, 14), C(3, 9), C(0, 4)]);
const p2 = R.evalHand([C(2, 10), C(3, 10), C(0, 14), C(1, 8), C(2, 7)]);
const p3 = R.evalHand([C(2, 10), C(3, 10), C(0, 14), C(1, 9), C(2, 4)]);
const p1Same = R.evalHand([C(0, 10), C(1, 10), C(2, 14), C(3, 9), C(0, 4)]);
ok('같은 원페어라도 높은 키커(9 > 8)가 승리한다', R.compareHands(p1, p2) > 0);
ok('숫자 구성이 같은 원페어는 무늬 서열(♠10 > ♦10)로 승리한다', R.compareHands(p1, p3) > 0);
ok('완전히 동일한 5장 조합은 무승부(0)다', R.compareHands(p1, p1Same) === 0);

const sSpade = R.evalHand([C(0, 14), C(1, 12), C(2, 9), C(3, 6), C(0, 2)]);
const sHeart = R.evalHand([C(1, 14), C(0, 12), C(2, 9), C(3, 6), C(1, 2)]);
const sDiam = R.evalHand([C(2, 14), C(0, 12), C(1, 9), C(3, 6), C(2, 2)]);
const sClub = R.evalHand([C(3, 14), C(0, 12), C(1, 9), C(2, 6), C(3, 2)]);
ok('하이카드 무늬 서열: ♠ > ♥ > ♦ > ♣ 순서가 정확하다',
  R.compareHands(sSpade, sHeart) > 0 && R.compareHands(sHeart, sDiam) > 0 && R.compareHands(sDiam, sClub) > 0);

const stSpade = R.evalHand([C(0, 10), C(1, 9), C(2, 8), C(3, 7), C(0, 6)]);
const stClub = R.evalHand([C(3, 10), C(1, 9), C(2, 8), C(0, 7), C(1, 6)]);
ok('같은 스트레이트는 탑 카드 무늬(♠10 > ♣10)가 승리한다', R.compareHands(stSpade, stClub) > 0);

const wSpade = R.evalHand([C(0, 5), C(1, 4), C(2, 3), C(3, 2), C(1, 14)]);
const wHeart = R.evalHand([C(1, 5), C(0, 4), C(2, 3), C(3, 2), C(0, 14)]);
ok('휠 스트레이트(A-2-3-4-5)는 탑인 5의 무늬(♠5 > ♥5)가 승리한다', R.compareHands(wSpade, wHeart) > 0);

const fh1 = R.evalHand([C(0, 9), C(1, 9), C(2, 9), C(0, 14), C(1, 14)]);
const fh2 = R.evalHand([C(0, 10), C(1, 10), C(2, 10), C(0, 2), C(1, 2)]);
ok('풀하우스는 트리플 숫자(10 > 9)가 우선이다', R.compareHands(fh2, fh1) > 0);

// 4. bestChoice 최적성 검증
const dl0 = R.dealRound(777, 0);
const opt = R.bestChoice(dl0.grid, dl0.board);
let optOk = opt.pair.length === 2 && opt.pair[0] < opt.pair[1];
for (let i = 0; i < 16; i++) for (let j = i + 1; j < 16; j++) {
  const h = R.evalHand([dl0.grid[i], dl0.grid[j], dl0.board[0], dl0.board[1], dl0.board[2]]);
  if (R.compareHands(h, opt.hand) > 0) optOk = false;
}
ok('bestChoice가 120개 조합 중 진짜 최강 족보를 찾는다', optOk);

// 5. AI 기억력 모델 유효성 및 난이도 우열
let aiValid = true, hardWins = 0, easyWins = 0;
for (let s = 1; s <= 60; s++) {
  const dl = R.dealRound(s * 17, 0);
  const pe = R.aiPick(dl.grid, dl.board, 'easy');
  const pn = R.aiPick(dl.grid, dl.board, 'normal');
  const ph = R.aiPick(dl.grid, dl.board, 'hard');
  for (const p of [pe, pn, ph]) {
    if (!Array.isArray(p) || p.length !== 2 || p[0] === p[1] || p[0] < 0 || p[1] >= 16) aiValid = false;
  }
  const he = R.evalHand([dl.grid[pe[0]], dl.grid[pe[1]], ...dl.board]);
  const hh = R.evalHand([dl.grid[ph[0]], dl.grid[ph[1]], ...dl.board]);
  const cmp = R.compareHands(hh, he);
  if (cmp > 0) hardWins++;
  else if (cmp < 0) easyWins++;
}
ok('aiPick이 쉬움·보통·어려움 모두 유효한 서로 다른 2장을 반환한다', aiValid);
ok('AI 난이도: 어려움(14장 기억)이 쉬움(5장 기억)보다 평균적으로 우세하다', hardWins > easyWins, `hard ${hardWins}승 vs easy ${easyWins}승`);

// 6. replay 멀티라운드 흐름
const rA = R.newRec(), rB = R.newRec(), rC = R.newRec();
let st = R.replay(42, 3, 3, [rA, rB, rC], [false, false, false]);
ok('시작 시 1라운드 암기(memorize) 단계다', st.phase === 'memorize' && st.round === 0 && st.need.length === 3);

rA.m['0'] = 1; rB.m['0'] = 1;
st = R.replay(42, 3, 3, [rA, rB, rC], [false, false, false]);
ok('한 명이 아직 암기 완료 전이면 암기 단계를 유지한다', st.phase === 'memorize' && st.need.join() === '2');

rC.m['0'] = 1;
st = R.replay(42, 3, 3, [rA, rB, rC], [false, false, false]);
ok('모두 암기 완료하면 2장 선택(pick) 단계로 전환된다', st.phase === 'pick' && st.round === 0 && st.need.length === 3);

ok('암기와 선택은 같은 순서의 카드 16장을 사용한다', st.deal.grid.length === 16 && JSON.stringify(st.deal.grid) === JSON.stringify(R.dealRound(42, 0).grid));
const best0 = R.bestChoice(st.deal.grid, st.deal.board);
rA.p['0'] = best0.pair;
rB.p['0'] = best0.pair; // 공동 1등 테스트
rC.p['0'] = [best0.pair[0] === 0 ? 1 : 0, best0.pair[1] === 15 ? 14 : 15];
st = R.replay(42, 3, 3, [rA, rB, rC], [false, false, false]);
ok('모두 선택하면 결과 공개(reveal) 단계로 전환되고 공동 1등 모두 +1점을 얻는다', st.phase === 'reveal' && st.winners.includes(0) && st.winners.includes(1) && st.score[0] === 1 && st.score[1] === 1);

const roundScore = st.score.slice();
rA.n['0'] = 2; // 다음 라운드 진행
st = R.replay(42, 3, 3, [rA, rB, rC], [false, false, false]);
ok('다음 라운드 신호가 오면 2라운드 암기 단계로 넘어간다', st.phase === 'memorize' && st.round === 1);

ok('라운드가 넘어가도 상단에 표시할 누적 점수가 유지된다', st.score.every((v,i) => v === roundScore[i]));

// 2~3라운드 빠르게 진행(C가 도중에 이탈한 상황 포함)
for (const r of [1, 2]) {
  rA.m[String(r)] = 2;
  rA.p[String(r)] = [0, 1];
  rB.p[String(r)] = [2, 3];
  rA.n[String(r)] = 2;
}
st = R.replay(42, 3, 3, [rA, rB, rC], [false, false, true]);
ok('이탈한 참가자를 기다리지 않고 3라운드까지 완주해 게임이 끝난다', st.phase === 'end' && st.history.length === 3);

const alone = R.replay(42, 3, 2, [R.newRec(), R.newRec()], [false, true]);
ok('혼자 남으면 즉시 종료(alone=true)된다', alone.phase === 'end' && alone.alone === true);

// 7. 순차 오픈 순서(revealOrder): 1장씩 번갈아 오픈 + 라운드마다 선공 교대
const o2r0 = R.revealOrder(0, 2, { 0: [1, 5], 1: [2, 9] }).map(x => `${x.seat}:${x.slot}:${x.cardIdx}`).join(',');
const o2r1 = R.revealOrder(1, 2, { 0: [1, 5], 1: [2, 9] }).map(x => `${x.seat}:${x.slot}:${x.cardIdx}`).join(',');
const o3r1 = R.revealOrder(1, 3, { 0: [0, 3], 1: [1, 4], 2: [2, 5] }).map(x => `${x.seat}:${x.slot}`).join(',');
ok('revealOrder: 2인 1라운드는 A1→B1→A2→B2 순으로 번갈아 오픈한다', o2r0 === '0:0:1,1:0:2,0:1:5,1:1:9', o2r0);
ok('revealOrder: 2인 2라운드는 선공이 교대되어 B1→A1→B2→A2 순으로 오픈한다', o2r1 === '1:0:2,0:0:1,1:1:9,0:1:5', o2r1);
ok('revealOrder: 3인 2라운드는 B→C→A 순으로 1장씩 2바퀴 오픈한다', o3r1 === '1:0,2:0,0:0,1:1,2:1,0:1', o3r1);

// 8. 단판(1라운드) replay 흐름 (reveal 승자 확인 후 즉시 end)
const sA = R.newRec(), sB = R.newRec();
sA.m['0'] = 1; sB.m['0'] = 1;
const dlS = R.dealRound(88, 0);
const optS = R.bestChoice(dlS.grid, dlS.board);
sA.p['0'] = optS.pair;
sB.p['0'] = [optS.pair[0] === 0 ? 1 : 0, optS.pair[1] === 15 ? 14 : 15];
let sSt = R.replay(88, 1, 2, [sA, sB], [false, false]);
ok('단판(1라운드) replay: 선택 완료 시 승자 공개(reveal) 단계를 거친다', sSt.phase === 'reveal' && sSt.winners.includes(0));
sA.n['0'] = 2;
sSt = R.replay(88, 1, 2, [sA, sB], [false, false]);
ok('단판(1라운드) replay: 결과 확인 후 즉시 종료(end) 단계로 이동한다', sSt.phase === 'end' && sSt.history.length === 1 && sSt.score[0] === 1);

// 8. 중간에 나간 사람: 되감지 않고, 카드 선택이 비었을 때만 순위에서 뺀다
const all = (v, n = 3) => ({ 0: v, 1: v, ...(n > 2 ? { 2: v } : {}) });
const played = n => ({ v: 1, m: all(1, n), p: { 0: [0, 1], 1: [2, 3], ...(n > 2 ? { 2: [4, 5] } : {}) }, n: all(1, n) });
const full = [played(3), played(3), played(3)];
const same = R.replay(42, 3, 3, full, []), after = R.replay(42, 3, 3, full, [false, true, false]);
ok('끝까지 마친 뒤 나간 사람은 순위에서 빠지지 않는다', after.phase === 'end' && !after.alone && !after.dropped[1] && after.score.join() === same.score.join());
const short = [played(3), played(2), played(3)];
const out = R.replay(42, 3, 3, short, [false, true, false]);
ok('카드 선택 없이 나간 사람만 순위에서 빠진다(0등)', out.phase === 'end' && out.dropped.join() === 'false,true,false' && R.ranks(out.score, out.dropped)[1] === 0);
const timed = [{ v: 1, m: {}, p: {}, n: {} }, { v: 1, m: { 0: 2 }, p: {}, n: {} }, { v: 1, m: {}, p: {}, n: {} }];
ok('나간 사람이 올린 시간 초과 표시도 유효해 암기 단계로 되감기지 않는다', R.replay(42, 3, 3, timed, [false, true, false]).phase === 'pick');
const two = R.replay(42, 3, 2, [played(3), { v: 1, m: { 0: 1, 1: 1 }, p: { 0: [2, 3] }, n: { 0: 1 } }], [false, true]);
ok('혼자 남아 끝나도 그때까지의 점수와 카드가 남는다', two.phase === 'end' && two.alone && two.history.length === 1 && !!two.deal && two.round === 1);

console.log(`기억포커 규칙: 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
