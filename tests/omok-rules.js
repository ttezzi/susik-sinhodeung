/* 포인트 오목 규칙 단위 검증 (node tests/omok-rules.js)
   - 결정론적 첫 출제자(firstSelector) · 커밋 해시(commitHash) · 위변조 거부
   - 15×15 오목판 3연속 직선 출제(가로·세로·대각선) · 빈 칸 검증 · 2점 클릭 계산(pickFromTwo)
   - 포인트 배팅 검증(점당 1pt 이상 정수, 보유 이하) · 잔여 포인트 절반 버림 이월(carryPoints)
   - 동점 시 비출제자 승리(resolveBids) · 정확히 5목 인정 및 6목 이상 장목 불인정(findFives)
   - 동시 5목(다수 5목 승 / 동수 무승부) · AI 자가 대국 완주 · 결정론 replay · 중도 이탈 검증 */
const R = require('../omok.js').rules;
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; console.error('실패: ' + name + (detail ? ' → ' + detail : '')); }
}
const gameSource = require('fs').readFileSync(require.resolve('../omok.js'), 'utf8');
ok('그만하기 버튼은 기존 종료 동작을 유지한다', gameSource.includes('data-om="leave">그만하기</button>') && !gameSource.includes('나가기'));


// 1. 결정론적 첫 출제자 & 커밋 해시
const fs1 = R.firstSelector(42), fs2 = R.firstSelector(42);
ok('firstSelector: 동일 시드 100% 결정론 일치 및 0/1 반환', fs1 === fs2 && (fs1 === 0 || fs1 === 1));
const h1 = R.commitHash('abc123', [5, 3, 2]);
const h2 = R.commitHash('abc123', [5, 3, 2]);
const h3 = R.commitHash('abc123', [5, 2, 3]);
const h4 = R.commitHash('xyz999', [5, 3, 2]);
ok('commitHash: 동일 솔트·배팅 일치 및 배팅/솔트 변경 시 해시 달라짐',
  h1.length === 16 && h1 === h2 && h1 !== h3 && h1 !== h4);

// 2. 3연속 직선 출제 검증
const empty = new Uint8Array(R.N * R.N);
ok('확대창 H8 중앙과 주변 8개 교차점이 올바른 순서로 배치된다',
  R.nearbyCells(7, 7).join() === '96,97,98,111,112,113,126,127,128');
ok('확대창 A1, O15에서 판 밖을 비워 반대편 돌이 나타나지 않는다',
  R.nearbyCells(0, 0).join() === '-1,-1,-1,-1,0,1,-1,15,16'
  && R.nearbyCells(14, 14).join() === '208,209,-1,223,224,-1,-1,-1,-1');
ok('isValidPick: 가로·세로·↘대각선·↗대각선 3칸 직선 모두 유효',
  R.isValidPick(empty, [7, 6, 0, 1])
  && R.isValidPick(empty, [6, 7, 1, 0])
  && R.isValidPick(empty, [6, 6, 1, 1])
  && R.isValidPick(empty, [6, 8, 1, -1]));
ok('isValidPick: 판 밖으로 벗어나거나 잘못된 방향은 거부',
  !R.isValidPick(empty, [7, 13, 0, 1])
  && !R.isValidPick(empty, [13, 7, 1, 0])
  && !R.isValidPick(empty, [7, 7, 0, 0])
  && !R.isValidPick(empty, [7, 7, 2, 1]));

const bOcc = new Uint8Array(R.N * R.N);
bOcc[R.cellKey(7, 7)] = 1;
ok('isValidPick: 이미 돌이 놓인 칸을 포함하면 거부',
  !R.isValidPick(bOcc, [7, 6, 0, 1]) && R.isValidPick(bOcc, [8, 6, 0, 1]));

const p2end = R.pickFromTwo(empty, 7, 8, 7, 6);
const p2adj = R.pickFromTwo(empty, 7, 7, 8, 8);
ok('pickFromTwo: 2칸 떨어진 끝점·1칸 인접점 모두 정규화된 3점 직선 반환',
  Array.isArray(p2end) && p2end.join(',') === '7,6,0,1'
  && Array.isArray(p2adj) && p2adj.join(',') === '7,7,1,1'
  && R.pickFromTwo(empty, 7, 7, 9, 8) === null);

// 3. 배팅 유효성 및 이월 규칙
ok('isValidBid: 각 점당 최소 1pt 이상 정수 · 합계 보유 이하만 허용',
  R.isValidBid([1, 1, 1], 10)
  && R.isValidBid([5, 3, 2], 10)
  && !R.isValidBid([0, 5, 5], 10)
  && !R.isValidBid([5, 4, 2], 10)
  && !R.isValidBid([3.5, 3, 3], 10));

const cp5 = R.carryPoints(10, [2, 2, 1]); // 사용 5, 잔여 5 -> 이월 2 -> 다음 12
const cp3 = R.carryPoints(10, [1, 1, 1]); // 사용 3, 잔여 7 -> 이월 3 -> 다음 13
const cp10 = R.carryPoints(10, [4, 3, 3]); // 사용 10, 잔여 0 -> 이월 0 -> 다음 10
const cp12 = R.carryPoints(12, [1, 1, 1]); // 사용 3, 잔여 9 -> 이월 4 -> 다음 14
ok('carryPoints: 남은 포인트의 절반(소수점 버림)이 다음 라운드 기본 10pt에 이월된다',
  cp5.rem === 5 && cp5.carry === 2 && cp5.nextAvail === 12
  && cp3.rem === 7 && cp3.carry === 3 && cp3.nextAvail === 13
  && cp10.rem === 0 && cp10.carry === 0 && cp10.nextAvail === 10
  && cp12.rem === 9 && cp12.carry === 4 && cp12.nextAvail === 14);

// 4. 동점 처리 (비출제자 승)
const rbSel0 = R.resolveBids([[4, 3, 2], [4, 2, 5]], 0);
ok('resolveBids: 출제자가 0일 때 1번 칸 동점(4:4)은 비출제자(1)가 차지한다',
  rbSel0.owners.join(',') === '1,0,1' && rbSel0.ties[0] === true && rbSel0.ties[1] === false);
const rbSel1 = R.resolveBids([[4, 3, 2], [4, 2, 5]], 1);
ok('resolveBids: 출제자가 1일 때 1번 칸 동점(4:4)은 비출제자(0)가 차지한다',
  rbSel1.owners.join(',') === '0,0,1' && rbSel1.ties[0] === true);

// 5. 정확히 5목 판정 vs 6목(장목) 함정
const b5 = new Uint8Array(R.N * R.N);
for (let c = 3; c <= 7; c++) b5[R.cellKey(7, c)] = 1; // 정확히 5목
const f5 = R.findFives(b5);
ok('findFives: 정확히 5연속은 오목 1줄로 인정된다', f5[0].length === 1 && f5[1].length === 0);

b5[R.cellKey(7, 8)] = 1; // 6목(장목)!
const f6 = R.findFives(b5);
ok('findFives: 6연속(장목)은 오목으로 인정되지 않는다', f6[0].length === 0 && f6[1].length === 0);

// 대각선 5목 + 상대 4목
const bDiag = new Uint8Array(R.N * R.N);
for (let k = 0; k < 5; k++) bDiag[R.cellKey(2 + k, 10 - k)] = 2; // ↗ 대각 5목 (seat 1)
for (let k = 0; k < 4; k++) bDiag[R.cellKey(0, k)] = 1; // 4목
const fDiag = R.findFives(bDiag);
ok('findFives: 대각선 정확히 5목 인정 · 4목 불인정', fDiag[1].length === 1 && fDiag[0].length === 0);

// 6. 커밋-리빌 검증 및 라운드 진행 / 출제자 교대 / 이월 반영
let seedP0 = 1;
for (let s = 1; s <= 20; s++) if (R.firstSelector(s) === 0) { seedP0 = s; break; }

const rA = R.newRec(), rB = R.newRec();
rA.p['0'] = [7, 6, 0, 1]; // (7,6),(7,7),(7,8)
// 위변조 커밋 테스트
rA.c['0'] = R.commitHash('saltA', [5, 3, 2]);
rA.s['0'] = 'saltA';
rA.b['0'] = [6, 2, 2]; // 커밋과 다른 배팅!
rB.c['0'] = R.commitHash('saltB', [1, 1, 1]);
rB.s['0'] = 'saltB';
rB.b['0'] = [1, 1, 1];
const tampered = R.replay(seedP0, [rA, rB], [false, false]);
ok('replay(커밋 위변조 방어): 커밋 해시와 일치하지 않는 배팅은 거부되어 판정되지 않는다',
  tampered.phase === 'bid' && tampered.revealed[0] === false && tampered.revealed[1] === true);

// 정상 배팅으로 수정 -> 1라운드 완료, 출제자 1로 교대, 이월 반영 확인
rA.b['0'] = [5, 3, 2]; // 사용 10 -> 이월 0 -> 다음 10pt
// rB는 [1,1,1] 사용 3, 잔여 7 -> 이월 3 -> 다음 13pt
const afterR0 = R.replay(seedP0, [rA, rB], [false, false]);
ok('replay(1라운드 정상 완료): 돌 3개 착수 · 출제자 교대(0→1) · 이월 포인트(10pt vs 13pt) 정확 반영',
  afterR0.phase === 'pick'
  && afterR0.round === 1
  && afterR0.selector === 1
  && afterR0.board[R.cellKey(7, 6)] === 1
  && afterR0.board[R.cellKey(7, 7)] === 1
  && afterR0.board[R.cellKey(7, 8)] === 1
  && afterR0.avail[0] === 10
  && afterR0.avail[1] === 13);

// 배팅마다 맞는 커밋을 붙인다
function seal(...recs) { for (const r of recs) for (const k of Object.keys(r.b)) { r.s[k] = 's' + k; r.c[k] = R.commitHash(r.s[k], r.b[k]); } }

// 7. 동시 5목 (1:1 무승부 vs 2:1 승부)
const recDrawA = R.newRec(), recDrawB = R.newRec();
// R0: A가 가로 3개 차지 (7,5),(7,6),(7,7)
recDrawA.p['0'] = [7, 5, 0, 1]; recDrawA.b['0'] = [4, 3, 3]; recDrawB.b['0'] = [1, 1, 1];
// R1: B가 세로 3개 차지 (5,8),(6,8),(7,8) -> 아니, 겹치지 않게 (5,10),(6,10),(7,10)
recDrawB.p['1'] = [5, 10, 1, 0]; recDrawA.b['1'] = [1, 1, 1]; recDrawB.b['1'] = [4, 4, 4];
// R2: A가 (7,8),(7,9) + B가 (7,10)는 이미 B돌! 그러니 동시 5목이 되도록 (8,10),(9,10) 대신
// R2: B가 (8,10),(9,10) 만들려면 1라인에 A 5목 완성칸과 B 5목 완성칸이 함께 있어야 함!
// 설정: A가 (7,5),(7,6),(7,7),(7,8) 4개, B가 (3,9),(4,9),(5,9),(6,9) 4개를 먼저 두고,
// 마지막 라운드에 [7,9],[8,9],[9,9] 대신 대각/가로 교차로 [7,9]가 A5목, [7,10]이 B5목이 되게!
const rSim0 = R.newRec(), rSim1 = R.newRec();
// A 가로줄 row 7: col 4,5,6,7 (4개) -> (7,8)에 A 돌이면 A 5목!
// B 세로줄 col 9: row 3,4,5,6 (4개) -> (7,9)에 B 돌이면 B 5목!
rSim0.p['0'] = [7, 4, 0, 1]; rSim0.b['0'] = [4, 3, 3]; rSim1.b['0'] = [1, 1, 1]; // A: (7,4)(7,5)(7,6)
rSim1.p['1'] = [3, 9, 1, 0]; rSim0.b['1'] = [1, 1, 1]; rSim1.b['1'] = [4, 4, 4]; // B: (3,9)(4,9)(5,9)
rSim0.p['2'] = [7, 7, 0, 1]; // (7,7), (7,8), (7,9)!! -> A가 (7,7),(7,8) 가져가면 5목, B가 (7,9)는 아직 4목 -> 먼저 B (6,9) 놓자
rSim0.p['2'] = [6, 9, 0, 1]; rSim0.b['2'] = [1, 1, 1]; rSim1.b['2'] = [4, 3, 3]; // B: (6,9)(6,10)(6,11) -> B 4목 완성
rSim1.p['3'] = [7, 7, 0, 1]; // (7,7), (7,8), (7,9): A가 (7,7)(7,8) 차지(5목!), B가 (7,9) 차지(5목!)
rSim0.b['3'] = [5, 5, 1]; // avail A = 10 + floor(7/2)=13 -> [5,5,1]=11<=13
rSim1.b['3'] = [1, 1, 8]; // avail B = 10 + 0 = 10 -> [1,1,8]=10<=10
ok('replay(커밋 없는 배팅): 커밋이 없으면 배팅으로 치지 않는다', R.replay(seedP0, [rSim0, rSim1], [false, false]).round === 0);
seal(rSim0, rSim1);
const simDraw = R.replay(seedP0, [rSim0, rSim1], [false, false]);
ok('replay(동시 5목 무승부): 같은 라운드에 양쪽 모두 5목 1줄씩 완성하면 무승부 종료',
  simDraw.phase === 'end' && simDraw.draw === true && simDraw.fives[0].length === 1 && simDraw.fives[1].length === 1);

// 8. AI 자가 대국 완주 + 결정론 replay 일치
function simulateAI(seed, diff0, diff1) {
  const recs = [R.newRec(), R.newRec()];
  let a = seed * 997 + 31;
  const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  let d = R.replay(seed, recs, [false, false]);
  let guard = 0;
  while (d.phase !== 'end' && guard < 160) {
    guard++;
    const key = String(d.round);
    if (d.phase === 'pick') {
      const df = d.selector === 0 ? diff0 : diff1;
      recs[d.selector].p[key] = R.aiPick(d.board, d.selector, df, rnd);
    } else if (d.phase === 'bid') {
      const b0 = R.aiBid(d.board, 0, d.cells, d.avail[0], d.selector, diff0, rnd);
      const b1 = R.aiBid(d.board, 1, d.cells, d.avail[1], d.selector, diff1, rnd);
      recs[0].s[key] = 's0_' + key; recs[0].b[key] = b0; recs[0].c[key] = R.commitHash(recs[0].s[key], b0);
      recs[1].s[key] = 's1_' + key; recs[1].b[key] = b1; recs[1].c[key] = R.commitHash(recs[1].s[key], b1);
    }
    d = R.replay(seed, recs, [false, false]);
  }
  const dAgain = R.replay(seed, recs, [false, false]);
  return { d, dAgain, guard };
}

const simNorm = simulateAI(101, 'normal', 'normal');
ok('AI 자가 대국(보통 vs 보통): 정상 완주 및 결정론 replay 100% 일치',
  simNorm.d.phase === 'end'
  && simNorm.d.history.length >= 2
  && JSON.stringify(simNorm.d.winners) === JSON.stringify(simNorm.dAgain.winners)
  && simNorm.d.history.length === simNorm.dAgain.history.length,
  `rounds=${simNorm.d.history.length}, reason=${simNorm.d.reason}, winners=${simNorm.d.winners.join(',')}`);

const simHard = simulateAI(303, 'hard', 'easy');
ok('AI 자가 대국(어려움 vs 쉬움): 정상 완주 및 결정론 replay 100% 일치',
  simHard.d.phase === 'end'
  && simHard.d.history.length >= 2
  && JSON.stringify(simHard.d.winners) === JSON.stringify(simHard.dAgain.winners),
  `rounds=${simHard.d.history.length}, reason=${simHard.d.reason}, winners=${simHard.d.winners.join(',')}`);

// 9. 중도 이탈(left) 처리: 진행 중 이탈 시 기존 보드 보존 + 정상 5목 종료 후 이탈 시 5목 승리 유지
const leftRes = R.replay(seedP0, [R.newRec(), R.newRec()], [false, true]);
ok('중도 이탈 처리: 시작 직후 상대 이탈 시 즉시 종료(alone=true) 및 남은 플레이어 승리',
  leftRes.phase === 'end' && leftRes.alone === true && leftRes.winners.length === 1 && leftRes.winners[0] === 0);

const leftMid = R.replay(seedP0, [rA, rB], [false, true]);
ok('중도 이탈 처리: 1라운드 완료 후 이탈 시 기존 보드·히스토리(1R)를 보존한 채 alone 종료한다',
  leftMid.phase === 'end' && leftMid.alone === true && leftMid.history.length === 1 && leftMid.board[R.cellKey(7, 6)] === 1);

// 5목 정상 종료 후 패자가 먼저 방을 나가도 정상 5목 승리가 유지되어야 한다
const rWin0 = R.newRec(), rWin1 = R.newRec();
rWin0.p['0'] = [7, 4, 0, 1]; rWin0.b['0'] = [4, 3, 3]; rWin1.b['0'] = [1, 1, 1]; // seat0: (7,4)(7,5)(7,6)
rWin1.p['1'] = [7, 7, 0, 1]; rWin0.b['1'] = [5, 4, 1]; rWin1.b['1'] = [1, 1, 3]; // seat0: (7,7)(7,8) -> 정확히 5목! (seat1이 (7,9) 차지해 6목 방지)
seal(rWin0, rWin1);
const winThenLeave = R.replay(seedP0, [rWin0, rWin1], [false, true]);
ok('정상 5목 종료 후 상대 이탈: alone으로 덮어쓰지 않고 정상 5목 승리(reason=five)를 유지한다',
  winThenLeave.phase === 'end' && winThenLeave.alone === false && winThenLeave.reason === 'five' && winThenLeave.winners.join(',') === '0');

// 10. AI 출제 전략: 내 5목 단독 라인 vs 상대 5목 동시 포함 라인 중 단독 승 라인 선택
const bPickTest = new Uint8Array(R.N * R.N);
for (let c = 3; c <= 6; c++) bPickTest[R.cellKey(7, c)] = 1; // seat0 4목 -> (7,7) 또는 (7,2)가 seat0 5목!
for (let r = 3; r <= 6; r++) bPickTest[R.cellKey(r, 8)] = 2; // seat1 4목 -> (7,8)이 seat1 5목!
const chosenPick = R.aiPick(bPickTest, 0, 'hard', () => 0.5);
const chosenCells = R.lineCells(chosenPick);
const hasMy5 = chosenCells.some(c => (c.r === 7 && c.c === 7) || (c.r === 7 && c.c === 2));
const hasOp5 = chosenCells.some(c => c.r === 7 && c.c === 8);
ok('aiPick 전략: 상대 5목 칸을 함께 열어 동시 무승부를 자초하지 않고 내 5목 단독 라인을 고른다',
  hasMy5 && !hasOp5, chosenPick ? chosenPick.join(',') : 'null');

console.log(`포인트 오목 규칙 검증: 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
