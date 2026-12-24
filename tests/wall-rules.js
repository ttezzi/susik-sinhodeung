/* 벽바둑 규칙 단위 검증 (node tests/wall-rules.js)
   - 결정론적 턴 순서 및 2인전(원형 4개 사전 배치 + 사각 4개 스네이크) / 3인전(빈 판 6수 스네이크 + 벽 부수기 1회)
   - 사각 말(직진 1~2칸, 꺾기·제자리 불가) 및 원형 말(1칸 또는 90도 꺾기, 직진 2칸·제자리 불가) 이동 검증
   - 3인전 벽 부수기(이동 경로 벽 1개 파괴) 및 벽 설치(외곽 불가 · 빈 변만 허용) 검증
   - 영역 분리 판정(analyzeRegions), 총 영역 칸 수 · 최대 단일 영역 동점 판정
   - 2인전 · 3인전 AI 자가 대국 완주 및 replay 결정론 · 중도 이탈 처리 검증 */
const R = require('../wall.js').rules;
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; console.error('실패: ' + name + (detail ? ' → ' + detail : '')); }
}
const gameSource = require('fs').readFileSync(require.resolve('../wall.js'), 'utf8');
ok('그만하기 버튼은 기존 종료 동작을 유지한다', gameSource.includes('data-wl="home">그만하기</button>') && !gameSource.includes('나가기'));


// 1. 초기 상태 & 결정론 검증
const s2a = R.initState(42, 2), s2b = R.initState(42, 2);
ok('initState(2인전): 동일 시드 결정론 일치, 원형 말 4개 사전 배치, 벽 부수기 0회',
  JSON.stringify(s2a) === JSON.stringify(s2b)
  && s2a.pieces.length === 4
  && s2a.pieces.every(p => p.type === 'ci')
  && s2a.setupPlan.length === 4
  && s2a.setupPlan.every(x => x.fixedType === 'sq')
  && s2a.breaksLeft[0] === 0 && s2a.breaksLeft[1] === 0);

const s3 = R.initState(77, 3);
ok('initState(3인전): 빈 보드 시작, 스네이크 6수 배치, 각자 벽 부수기 1회',
  s3.pieces.length === 0
  && s3.setupPlan.length === 6
  && s3.setupPlan[0].seat === s3.setupPlan[5].seat
  && s3.setupPlan[2].seat === s3.setupPlan[3].seat
  && s3.breaksLeft.every(b => b === 1));

// 2. 사각 말(sq) 이동 규칙
const stSq = R.initState(1, 3);
stSq.pieces = [{ id: 0, owner: 0, type: 'sq', r: 3, c: 3 }];
const sqOpen = R.pieceMoves(stSq, stSq.pieces[0], false);
const sqCoords = new Set(sqOpen.map(m => `${m.r},${m.c}`));
ok('사각 말: 빈 보드 중앙에서 상하좌우 1~2칸 직진 총 8곳, 제자리·대각선 불가',
  sqOpen.length === 8
  && sqCoords.has('1,3') && sqCoords.has('2,3') && sqCoords.has('4,3') && sqCoords.has('5,3')
  && sqCoords.has('3,1') && sqCoords.has('3,2') && sqCoords.has('3,4') && sqCoords.has('3,5')
  && !sqCoords.has('3,3') && !sqCoords.has('2,2'));

// 벽·말 차단 및 벽 부수기
stSq.walls[R.edgeBetween(3, 3, 2, 3)] = 1; // 위쪽 1칸 벽
stSq.pieces.push({ id: 1, owner: 1, type: 'ci', r: 3, c: 4 }); // 오른쪽 1칸 상대 말
const sqBlocked = R.pieceMoves(stSq, stSq.pieces[0], false);
const sqBlkSet = new Set(sqBlocked.map(m => `${m.r},${m.c}`));
ok('사각 말: 벽과 다른 말은 통과할 수 없다',
  !sqBlkSet.has('2,3') && !sqBlkSet.has('1,3') && !sqBlkSet.has('3,4') && !sqBlkSet.has('3,5') && sqBlkSet.has('4,3') && sqBlkSet.has('5,3'));

const sqBrk = R.pieceMoves(stSq, stSq.pieces[0], true);
const sqBrkSet = new Set(sqBrk.map(m => `${m.r},${m.c}:${m.brk}`));
ok('사각 말(벽 부수기): 막고 있는 벽 1개를 부수고 1칸·2칸 직진 가능',
  sqBrkSet.has('2,3:h_2_3') && sqBrkSet.has('1,3:h_2_3') && !sqBrkSet.has('3,5:v_3_3'));

// 3. 원형 말(ci) 이동 규칙
const stCi = R.initState(1, 3);
stCi.pieces = [{ id: 0, owner: 0, type: 'ci', r: 3, c: 3 }];
const ciOpen = R.pieceMoves(stCi, stCi.pieces[0], false);
const ciSet = new Set(ciOpen.map(m => `${m.r},${m.c}`));
ok('원형 말: 빈 보드 중앙에서 인접 4칸 + 90도 꺾기 대각 4칸 = 총 8곳, 직진 2칸·제자리 불가',
  ciOpen.length === 8
  && ciSet.has('2,3') && ciSet.has('4,3') && ciSet.has('3,2') && ciSet.has('3,4')
  && ciSet.has('2,2') && ciSet.has('2,4') && ciSet.has('4,2') && ciSet.has('4,4')
  && !ciSet.has('1,3') && !ciSet.has('5,3') && !ciSet.has('3,3'));

// 대각선 양쪽 경로 모두 벽이 있을 때 벽 부수기 후보 2개 반환
stCi.walls[R.edgeBetween(3, 3, 2, 3)] = 1;
stCi.walls[R.edgeBetween(3, 3, 3, 2)] = 1;
const ciBlocked = R.pieceMoves(stCi, stCi.pieces[0], false);
ok('원형 말: 두 경로 모두 막히면 대각선(2,2)으로 이동 불가', !ciBlocked.some(m => m.r === 2 && m.c === 2));
const ciBrkDiag = R.pieceMoves(stCi, stCi.pieces[0], true).filter(m => m.r === 2 && m.c === 2);
ok('원형 말(벽 부수기): 두 꺾기 경로 각각에 벽이 있으면 두 벽 후보를 모두 제시한다',
  ciBrkDiag.length === 2 && ciBrkDiag.some(m => m.brk === 'h_2_3') && ciBrkDiag.some(m => m.brk === 'v_3_2'));

// 4. 벽 설치 규칙 (외곽 제외, 방금 부순 벽 회피 + 유일한 변이면 허용)
const stW = R.initState(1, 3);
const cornerWalls = R.wallOptions(stW, 0, 0, '');
ok('모서리 칸(0,0)은 보드 내부 경계 2곳에만 벽 설치 가능', cornerWalls.length === 2 && cornerWalls.includes('h_0_0') && cornerWalls.includes('v_0_0'));
stW.walls['h_0_0'] = 1;
const onlyBroken = R.wallOptions(stW, 0, 0, 'v_0_0');
ok('다른 빈 변이 없으면 방금 부순 벽을 fallback으로 허용해 교착을 막는다', onlyBroken.length === 1 && onlyBroken[0] === 'v_0_0');

// 5. 영역 분리 · 점수 · 최대 단일 영역 동점 판정
const stReg = R.initState(1, 2);
stReg.pieces = [
  { id: 0, owner: 0, type: 'ci', r: 0, c: 0 },
  { id: 1, owner: 0, type: 'sq', r: 0, c: 2 },
  { id: 2, owner: 1, type: 'ci', r: 6, c: 6 }
];
// (0,0)-(0,1) 2칸 방 + (0,2)-(0,3) 2칸 방 = P0 총 4칸(최대 2칸), (6,5)-(6,6)-(5,5)-(5,6) 4칸 방 = P1 총 4칸(최대 4칸)
stReg.walls = {
  h_0_0: 1, h_0_1: 1, v_0_1: 1,
  h_0_2: 1, h_0_3: 1, v_0_3: 1,
  h_4_5: 1, h_4_6: 1, v_5_4: 1, v_6_4: 1
};
const reg = R.analyzeRegions(stReg);
const rks = R.ranks(reg.score, reg.maxRoom);
ok('영역 분석: 완전 분리 판정, P0=4칸(최대 2), P1=4칸(최대 4), 빈 구역 미포함',
  reg.separated && reg.score[0] === 4 && reg.maxRoom[0] === 2 && reg.score[1] === 4 && reg.maxRoom[1] === 4);
ok('동점 판정: 총 칸 수가 같으면 가장 넓은 단일 영역(4 > 2)을 가진 P1이 1위',
  rks[1] === 1 && rks[0] === 2);

// 5b. 바둑 집 세기(countTerritory) 검증
const ct = R.countTerritory(stReg);
ok('바둑 집 세기(countTerritory): 총 소유 칸 8집 · 빈 땅 41칸 · 플레이어별 1..N 번호 및 큰 방 우선 정렬',
  ct.totalOwned === 8
  && ct.emptyCells === 41
  && ct.seq.length === 8
  && ct.roomsBySeat[0].length === 2
  && ct.roomsBySeat[1].length === 1 && ct.roomsBySeat[1][0].size === 4
  && ct.seq[0].owner === 0 && ct.seq[0].num === 1
  && ct.seq[3].owner === 0 && ct.seq[3].num === 4
  && ct.seq[4].owner === 1 && ct.seq[4].num === 1
  && ct.seq[7].owner === 1 && ct.seq[7].num === 4);

// 6. 2인전 AI 자가 대국 완주 + 결정론 replay 검증
function simulateGame(seed, n, diff) {
  const recs = Array.from({ length: n }, () => R.newRec());
  let d = R.replay(seed, n, recs, []);
  let steps = 0;
  // 결정론 난수로 AI 재현성 유지
  let a = seed * 997 + 13;
  const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  while (d.phase !== 'end' && steps < 180) {
    steps++;
    const seat = d.mover;
    if (d.phase === 'setup') {
      recs[seat].s[String(d.setupStep)] = R.aiSetup(d.state, seat, diff, rnd);
    } else {
      const mv = R.aiMove(d.state, seat, diff, d.breakOnly, rnd);
      if (!mv) break;
      recs[seat].m[String(d.turn)] = mv;
    }
    d = R.replay(seed, n, recs, []);
  }
  const dAgain = R.replay(seed, n, recs, []);
  return { d, dAgain, steps, recs };
}

const sim2 = simulateGame(101, 2, 'normal');
ok('2인전 AI 자가 대국 완주 (배치 → 본 게임 → 완전 분리 종료) 및 결정론 replay 일치',
  sim2.d.phase === 'end'
  && sim2.d.reg.separated
  && sim2.d.winners.length >= 1
  && sim2.d.score[0] + sim2.d.score[1] <= 49
  && JSON.stringify(sim2.d.score) === JSON.stringify(sim2.dAgain.score),
  `steps=${sim2.steps}, score=${sim2.d.score.join(':')}, maxRoom=${sim2.d.maxRoom.join(':')}`);

const sim3 = simulateGame(202, 3, 'normal');
ok('3인전 AI 자가 대국 완주 (스네이크 배치 · 벽 부수기 포함 → 종료) 및 결정론 replay 일치',
  sim3.d.phase === 'end'
  && sim3.d.winners.length >= 1
  && sim3.d.score.reduce((x, y) => x + y, 0) <= 49
  && JSON.stringify(sim3.d.score) === JSON.stringify(sim3.dAgain.score),
  `steps=${sim3.steps}, score=${sim3.d.score.join(':')}`);

// 7. 중도 이탈(left) 처리
const left2 = R.replay(101, 2, [R.newRec(), R.newRec()], [false, true]);
ok('2인전 상대 이탈 시 즉시 종료(alone=true) 및 남은 1인 승리',
  left2.phase === 'end' && left2.alone === true && left2.winners.length === 1 && left2.winners[0] === 0);

const left3 = R.replay(202, 3, [R.newRec(), R.newRec(), R.newRec()], [false, true, false]);
ok('3인전 1명 이탈 시 남은 2명으로 정상 진행 가능',
  left3.phase === 'setup' && !left3.alone);

// 8. 이미 둔 수는 나가도 그대로다
const endLeft = R.replay(101, 2, sim2.recs, sim2.d.score.map((_, i) => i === sim2.d.winners[0]));
ok('끝난 뒤 이긴 사람이 나가도 결과가 바뀌지 않는다', endLeft.phase === 'end' && !endLeft.alone && endLeft.winners.join() === sim2.d.winners.join());
const cut = sim3.recs.map(r => ({ s: r.s, m: Object.fromEntries(Object.entries(r.m).filter(([k]) => +k < 6)) }));
const mid = R.replay(202, 3, cut, []), midLeft = R.replay(202, 3, cut, [0, 1, 2].map(i => i === mid.mover));
ok('3인전에서 차례인 사람이 나가면 둔 수는 그대로 두고 다음 사람에게 넘어간다',
  midLeft.phase === 'play' && midLeft.turn === mid.turn && midLeft.mover !== mid.mover && midLeft.dropped[mid.mover]);
ok('나간 사람은 순위에서 빠진다(0등)', R.ranks([9, 5, 7], [9, 5, 7], [true, false, false]).join() === '0,2,1');
ok('inBounds 는 정수 좌표만 받는다', R.inBounds(1, 2) && !R.inBounds(1.5, 2) && !R.inBounds(NaN, 0) && !R.inBounds(7, 0));

console.log(`벽바둑 규칙 검증: 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
