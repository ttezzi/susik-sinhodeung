/* 색길잇기 규칙 검사. 브라우저 없이 node 만으로 돈다: node tests/link-rules.js */
const R = require('../link.js').rules;

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name); } }
const gameSource = require('fs').readFileSync(require.resolve('../link.js'), 'utf8');
ok('그만하기 버튼은 기존 종료 동작을 유지한다', gameSource.includes('data-lk="tolist">그만하기</button>') && !gameSource.includes('나가기'));

const cell = (r, c) => r * 7 + c;
/* 막힌 칸이 없는 판에 말을 놓아 만든다: stones = [[칸, 색], ...] */
function board(stones, blk) { const st = R.mkState(blk || []); stones.forEach(([c, k]) => R.put(st, c, k)); return st; }
const row = (r, a, b) => { const o = []; for (let c = a; a <= b ? c <= b : c >= b; c += a <= b ? 1 : -1) o.push(cell(r, c)); return o; };

console.log('[판 만들기]');
{
  const a = R.genBoard(12345), b = R.genBoard(12345);
  ok('같은 씨앗값이면 같은 막힌 칸이 나온다', JSON.stringify(a) === JSON.stringify(b));
  let all = true, differ = false;
  for (let s = 1; s <= 300; s++) {
    const g = R.genBoard(s * 7919);
    if (g.length !== 4 || new Set(g).size !== 4 || !R.boardOk(g)) all = false;
    if (JSON.stringify(g) !== JSON.stringify(a)) differ = true;
  }
  ok('씨앗 300개 모두 막힌 칸 4개, 빈 칸은 한 덩어리이고 막다른 칸이 없다', all);
  ok('씨앗값이 다르면 판이 달라진다', differ);
  ok('라운드마다 판 씨앗이 다르다', R.roundSeed(5, 0) !== R.roundSeed(5, 1));
  ok('구석을 가두는 배치는 걸러진다', !R.boardOk([cell(0, 1), cell(1, 0), 20, 30]));
}

console.log('[말 놓기]');
{
  const st = board([[0, 3], [1, 3], [2, 5]], [10]);
  ok('빈 칸에 놓을 수 있다', R.canPlace(st, 5, 0));
  ok('말이 있는 칸에는 못 놓는다', !R.canPlace(st, 0, 0));
  ok('막힌 칸에는 못 놓는다', !R.canPlace(st, 10, 0));
  ok('같은 색 세 번째 말은 못 놓는다', !R.canPlace(st, 5, 3));
  ok('판 밖이나 없는 색은 못 놓는다', !R.canPlace(st, 49, 0) && !R.canPlace(st, 5, 16) && !R.canPlace(st, 1.5, 0));
  const e = R.mkState([]);
  ok('판의 첫 차례는 1개', R.needOf(e, 0) === 1 && R.turnOk(e, [0, 0], 1) && !R.turnOk(e, [0, 0, 1, 1], 1));
  const e1 = board([[0, 0]]);
  ok('그 뒤로는 짝 말 1개 + 새 색 1개 (새 색 2개는 불가)', R.needOf(e1, 1) === 2 && R.turnOk(e1, [1, 0, 2, 1], 2) && R.turnOk(e1, [2, 1, 1, 0], 2) && !R.turnOk(e1, [1, 1, 2, 2], 2) && !R.turnOk(e1, [1, 0], 2));
  ok('한 차례에 같은 색 두 개는 안 된다', !R.turnOk(e1, [1, 1, 2, 1], 2));
  ok('한 차례에 같은 칸 두 번은 안 된다', !R.turnOk(e1, [1, 0, 1, 1], 2));
  const f = R.mkState([]); for (let k = 0; k < 15; k++) { R.put(f, k * 2, k); R.put(f, k * 2 + 1, k); } R.put(f, 40, 15);
  ok('남은 색이 하나면 짝 말 1개만 놓는다', R.needOf(f, 5) === 1 && R.turnOk(f, [41, 15], 1));
  R.put(f, 41, 15);
  ok('말을 다 놓았으면 놓을 것이 없다', R.needOf(f, 6) === 0);
}

console.log('[길 검사]');
{
  const st = board([[cell(0, 0), 0], [cell(0, 5), 0]]);
  ok('6칸 직선은 통과', R.checkProof(st, { p: { 0: row(0, 0, 5) }, x: {} }).ok);
  const st5 = board([[cell(0, 0), 0], [cell(0, 4), 0]]);
  const r5 = R.checkProof(st5, { p: { 0: row(0, 0, 4) }, x: {} });
  ok('5칸은 거부(이어졌지만 짧다)', !r5.ok && r5.per[0].done && r5.per[0].why === 'short');
  const detour = [cell(0, 0), cell(1, 0), cell(1, 1), cell(1, 2), cell(1, 3), cell(1, 4), cell(0, 4)];
  ok('돌아가서 6칸 이상이면 통과', R.checkProof(st5, { p: { 0: detour }, x: {} }).ok);
  ok('대각선으로 건너뛴 길은 거부', !R.checkProof(st, { p: { 0: [cell(0, 0), cell(1, 1), cell(1, 2), cell(1, 3), cell(1, 4), cell(0, 5)] }, x: {} }).ok);
  ok('줄 끝에서 다음 줄 처음으로 넘어가는 길은 거부', !R.adj(cell(0, 6), cell(1, 0)));
  const stB = board([[cell(0, 0), 0], [cell(0, 5), 0]], [cell(0, 3)]);
  ok('막힌 칸을 지나는 길은 거부', !R.checkProof(stB, { p: { 0: row(0, 0, 5) }, x: {} }).ok);
  const stS = board([[cell(0, 0), 0], [cell(0, 5), 0], [cell(0, 2), 1], [cell(6, 6), 1]]);
  ok('다른 말을 지나는 길은 거부', !R.checkProof(stS, { p: { 0: row(0, 0, 5) }, x: {} }).per[0].ok);
  ok('말에서 시작하지 않는 길은 거부', !R.checkProof(st, { p: { 0: row(0, 1, 5) }, x: {} }).ok);
  ok('짝 말에 닿지 않은 길은 거부', !R.checkProof(st, { p: { 0: row(0, 0, 4) }, x: {} }).ok);
  ok('같은 칸을 두 번 지나는 길은 거부', !R.checkProof(st, { p: { 0: [0, 1, 2, 1, 2, 3, 4, 5] }, x: {} }).ok);
}

console.log('[증명 판정]');
{
  const st = board([[cell(0, 0), 0], [cell(0, 5), 0], [cell(2, 0), 1], [cell(2, 5), 1]]);
  ok('두 색을 겹치지 않게 이으면 통과', R.checkProof(st, { p: { 0: row(0, 0, 5), 1: row(2, 0, 5) }, x: {} }).ok);
  ok('한 색이라도 안 이으면 실패', !R.checkProof(st, { p: { 0: row(0, 0, 5) }, x: {} }).ok);
  ok('길끼리 칸을 같이 쓰면 실패', !R.checkProof(st, { p: { 0: row(0, 0, 5), 1: [cell(2, 0), cell(1, 0), cell(1, 1), cell(0, 1), cell(0, 2), cell(1, 2), cell(2, 2), cell(2, 3), cell(2, 4), cell(2, 5)] }, x: {} }).ok);
  const one = board([[cell(3, 0), 4]]);
  ok('하나만 놓인 색: 6칸을 긋고 끝에 짝을 놓으면 통과', R.checkProof(one, { p: { 4: row(3, 0, 5) }, x: { 4: cell(3, 5) } }).ok);
  ok('하나만 놓인 색: 짝을 안 놓으면 실패', !R.checkProof(one, { p: { 4: row(3, 0, 5) }, x: {} }).ok);
  ok('하나만 놓인 색: 5칸 끝에 짝을 놓으면 실패', !R.checkProof(one, { p: { 4: row(3, 0, 4) }, x: { 4: cell(3, 4) } }).ok);
  ok('말이 없는 판은 증명할 것이 없어 실패로 본다', !R.checkProof(R.mkState([]), { p: {}, x: {} }).ok);
  ok('엉뚱한 값이 와도 죽지 않는다', !R.checkProof(st, null).ok && !R.checkProof(st, { p: { 0: 'x', 1: [99, -1] }, x: { 0: 'q' } }).ok);
}

console.log('[선 긋기 한 칸씩]');
{
  const st = board([[cell(0, 0), 0], [cell(0, 5), 0], [cell(1, 2), 1], [cell(4, 4), 1], [cell(6, 0), 2]], [cell(3, 3)]);
  let pf = { p: {}, x: {} }, r;
  ok('말이 아닌 칸에서는 시작할 수 없다', R.pfStep(st, pf, 0, cell(0, 1)).err === 'start');
  r = R.pfStep(st, pf, 0, cell(0, 0)); pf = r.pf;
  ok('말에서 시작한다', r.kind === 'start' && pf.p[0].length === 1);
  ok('떨어진 칸으로는 못 간다', R.pfStep(st, pf, 0, cell(0, 2)).err === 'far');
  ok('대각선으로는 못 간다', R.pfStep(st, pf, 0, cell(1, 1)).err === 'far');
  for (const c of row(0, 1, 4)) pf = R.pfStep(st, pf, 0, c).pf;
  ok('이웃 칸으로 한 칸씩 늘어난다', pf.p[0].length === 5 && !R.pathDone(st, pf, 0));
  r = R.pfStep(st, pf, 0, cell(0, 3));
  ok('지나온 칸을 누르면 거기까지 되돌아간다', r.kind === 'back' && r.pf.p[0].length === 4);
  r = R.pfStep(st, pf, 0, cell(0, 5)); pf = r.pf;
  ok('짝 말에 닿으면 끝난다', r.kind === 'done' && R.pathDone(st, pf, 0));
  ok('끝난 선은 더 늘어나지 않는다', R.pfStep(st, pf, 0, cell(1, 5)).err === 'done');
  let q = R.pfStep(st, pf, 1, cell(1, 2)).pf;
  ok('다른 색 선이 지나는 칸으로는 못 들어간다', R.pfStep(st, q, 1, cell(0, 2)).err === 'cross');
  q = R.pfStep(st, q, 1, cell(2, 2)).pf; q = R.pfStep(st, q, 1, cell(3, 2)).pf;
  ok('막힌 칸으로는 못 들어간다', R.pfStep(st, q, 1, cell(3, 3)).err === 'block');
  let s = R.pfStep(st, pf, 2, cell(6, 0)).pf;
  for (const c of [cell(5, 0), cell(4, 0), cell(3, 0), cell(2, 0)]) s = R.pfStep(st, s, 2, c).pf;
  ok('다른 색 말로는 못 들어간다', R.pfStep(board([[0, 0], [1, 1]]), R.pfStep(board([[0, 0], [1, 1]]), { p: {}, x: {} }, 0, 0).pf, 0, 1).err === 'stone');
  ok('하나만 놓인 색: 5칸에서는 짝을 놓을 수 없다', R.pfExtra(st, s, 2).err === 'no');
  s = R.pfStep(st, s, 2, cell(1, 0)).pf;
  const x = R.pfExtra(st, s, 2);
  ok('하나만 놓인 색: 6칸이 되면 끝 칸에 짝을 놓는다', !x.err && x.pf.x[2] === cell(1, 0) && R.pathDone(st, x.pf, 2));
  ok('짝을 놓은 뒤 되돌리면 짝도 사라진다', R.pfStep(st, x.pf, 2, cell(2, 0)).pf.x[2] === undefined);
  ok('두 개 놓인 색에는 짝을 더 놓을 수 없다', R.pfExtra(st, pf, 0).err === 'no');
  ok('이 색 지우기', R.pfClear(x.pf, 2).p[2] === undefined && R.pfClear(x.pf, 2).x[2] === undefined && R.pfClear(x.pf, 2).p[0].length === 6);
  ok('원래 그림은 바뀌지 않는다(복사해서 고친다)', pf.p[2] === undefined && s.x[2] === undefined);
}

console.log('[진행: 두 사람의 기록 합치기]');
{
  const seed = 777;
  // 빈 칸을 순서대로 찾아 주는 도우미
  const free = (st, skip) => { const o = []; for (let c = 0; c < 49; c++) if (st.at[c] === -1 && !(skip || []).includes(c)) o.push(c); return o; };
  let A = [], B = [];
  const rec = p => (p === 'A' ? A : B), oth = p => (p === 'A' ? 'B' : 'A');
  const at = (p, r) => { const a = rec(p); while (a.length <= r) a.push({}); return a[r]; };
  let d = R.replay(seed, A, B);
  ok('처음에는 1라운드, 선공이 말 1개를 놓을 차례', d.phase === 'place' && d.round === 0 && d.n === 0 && d.need === 1 && d.mover === d.first);
  ok('같은 씨앗값이면 선공도 같다', R.replay(seed, [], []).first === d.first);
  let firsts = new Set(); for (let s = 1; s < 60; s++) firsts.add(R.replay(s, [], []).first);
  ok('씨앗값에 따라 선공이 달라진다', firsts.size === 2);
  const F = d.first, S = oth(F);
  let f = free(d.st);
  at(S, 0).t = [[f[0], 0, f[1], 1]];
  ok('차례가 아닌 사람의 기록은 반영되지 않는다', R.replay(seed, A, B).n === 0);
  at(S, 0).t = [];
  at(F, 0).t = [[f[0], 0]];
  d = R.replay(seed, A, B);
  ok('선공이 1개를 놓으면 후공이 2개를 놓을 차례', d.phase === 'place' && d.n === 1 && d.mover === S && d.need === 2 && d.st.at[f[0]] === 0 && d.lastTurn[0] === f[0]);
  at(S, 0).t = [[f[0], 0, f[1], 1]];
  ok('규칙에 어긋난 차례(말 위에 놓기)는 무시된다', R.replay(seed, A, B).n === 1);
  at(S, 0).t = [[f[1], 1, f[2], 2]];
  ok('규칙에 어긋난 차례(짝을 안 맞추고 새 색 2개 놓기)는 무시된다', R.replay(seed, A, B).n === 1);
  at(S, 0).t = [[f[1], 0, f[2], 1]];
  d = R.replay(seed, A, B);
  ok('후공이 이전 말의 짝(0) + 새 색(1) 2개를 놓으면 다시 선공 차례', d.n === 2 && d.mover === F && d.need === 2 && d.st.cnt[0] === 2 && d.st.cnt[1] === 1);
  at(F, 0).call = 2;
  d = R.replay(seed, A, B);
  ok('불가능을 선언하면 방금 놓은 사람이 증명한다', d.phase === 'prove' && d.caller === F && d.prover === S);
  at(S, 0).pr = 'no';
  d = R.replay(seed, A, B);
  ok('증명을 포기하면 선언한 사람이 1점, 진 사람이 선후공을 고른다', d.phase === 'pick' && d.score[F] === 1 && d.score[S] === 0 && d.picker === S && d.round === 1 && d.prev.why === 'noproof');
  at(S, 1).pk = 's';
  d = R.replay(seed, A, B);
  ok('후공을 고르면 상대가 선공', d.phase === 'place' && d.round === 1 && d.first === F && d.mover === F);
  ok('라운드가 바뀌면 판(막힌 칸)도 새로 만든다', JSON.stringify(R.genBoard(R.roundSeed(seed, 1))) === JSON.stringify(d.st.at.map((v, i) => (v === -2 ? i : -1)).filter(v => v >= 0)));
  at(F, 1).out = 0;
  d = R.replay(seed, A, B);
  ok('놓기 시간을 넘기면 그 라운드를 진다', d.phase === 'pick' && d.score[S] === 1 && d.picker === F && d.prev.why === 'timeout');
  at(F, 2).pk = 'f';
  d = R.replay(seed, A, B);
  ok('선공을 고르면 내가 선공', d.round === 2 && d.first === F);
  // 3라운드: 선공이 1개 놓고, 후공이 바로 선언, 선공이 증명에 성공한다
  f = free(d.st);
  const stone = f.find(c => { const r = (c / 7) | 0; return [0, 1, 2, 3, 4, 5].every(i => d.st.at[r * 7 + i] === -1) && c % 7 === 0; });
  at(F, 2).t = [[stone, 6]];
  at(S, 2).call = 1;
  d = R.replay(seed, A, B);
  ok('첫 말만 놓인 판에도 선언할 수 있다', d.phase === 'prove' && d.prover === F);
  const line = [0, 1, 2, 3, 4, 5].map(i => stone + i);
  at(F, 2).pf = { p: { 6: line }, x: {} }; at(F, 2).pr = 'ok';
  d = R.replay(seed, A, B);
  ok('틀린 증명을 제출하면 실패로 본다(짝을 안 놓음)', d.phase === 'pick' && d.score[S] === 2);
  at(F, 2).pf = { p: { 6: line }, x: { 6: line[5] } };
  d = R.replay(seed, A, B);
  ok('증명에 성공하면 증명한 사람이 1점', d.phase === 'pick' && d.score[F] === 2 && d.score[S] === 1 && d.prev.why === 'proved' && d.picker === S);
  at(S, 3).pk = 'f'; at(S, 3).out = 0;
  d = R.replay(seed, A, B);
  ok('3점을 먼저 따면 게임이 끝난다', d.phase === 'end' && d.winner === F && d.score[F] === 3 && d.hist.length === 4);
  ok('끝난 뒤의 기록은 결과를 바꾸지 않는다', (at(S, 4).pk = 'f', R.replay(seed, A, B).phase === 'end'));
  ok('기록을 주고받은 뒤(JSON) 다시 계산해도 결과가 같다', JSON.stringify(R.replay(seed, JSON.parse(JSON.stringify(A)), JSON.parse(JSON.stringify(B))).score) === JSON.stringify(d.score));
  ok('엉뚱한 기록이 와도 죽지 않는다', R.replay(seed, 'x', [null, 3, { t: 'no' }]).phase === 'place' && R.replay(seed, [{ t: [[1.5, 'a']] }], [{ call: 0 }]).phase === 'place');
}

console.log('\n[판 크기 · 벽 개수 · 6칸 미만은 잇지 못함]');
{
  // 6칸이 안 되면 짝 말에 이어지지 않는다 (7×7, 벽 없음)
  R.setBoard(7, 0);
  let st = R.mkState(R.genBoard(1));
  ok('벽을 없음으로 하면 막힌 칸이 하나도 없다', R.genBoard(1).length === 0 && st.at.every(v => v === -1) && st.at.length === 49);
  R.put(st, 0, 0); R.put(st, 2, 0);                       // 같은 색 말이 0번과 2번 칸(한 칸 건너)
  let pf = { p: {}, x: {} }, r;
  r = R.pfStep(st, pf, 0, 0); pf = r.pf; r = R.pfStep(st, pf, 0, 1); pf = r.pf;
  r = R.pfStep(st, pf, 0, 2);
  ok('3칸짜리 길로는 짝 말에 이을 수 없다 (막힘: short)', r.err === 'short' && pf.p[0].length === 2);
  // 0 → 7 → 14 → 15 → 16 → 9 → 2 : 7칸
  pf = { p: {}, x: {} };
  for (const c of [0, 7, 14, 15]) pf = R.pfStep(st, pf, 0, c).pf;
  { // 0 → 7 → 8 → 1 까지 4칸을 간 뒤 짝(2번 칸)에 이으면 5칸이라 막힌다
    let q = { p: {}, x: {} };
    for (const c of [0, 7, 8, 1]) q = R.pfStep(st, q, 0, c).pf;
    ok('4칸까지 간 뒤 짝에 이으면 5칸이라 막힌다', q.p[0].length === 4 && R.pfStep(st, q, 0, 2).err === 'short');
  }
  for (const c of [16, 9]) pf = R.pfStep(st, pf, 0, c).pf;
  r = R.pfStep(st, pf, 0, 2);
  ok('돌아서 6칸 이상이 되면 짝 말에 이어진다', !r.err && r.kind === 'done' && r.pf.p[0].length === 7 && R.checkProof(st, r.pf).ok);
  // 딱 6칸: 0 → 7 → 8 → 9 → 10 → 3 은 짝이 3번 칸일 때
  st = R.mkState([]); R.put(st, 0, 1); R.put(st, 3, 1); pf = { p: {}, x: {} };
  for (const c of [0, 7, 8, 9, 10]) pf = R.pfStep(st, pf, 1, c).pf;
  r = R.pfStep(st, pf, 1, 3);
  ok('딱 6칸이면 이어진다', !r.err && r.pf.p[1].length === 6 && R.checkProof(st, r.pf).ok);

  // 8×8 판
  R.setBoard(8, 4);
  const b8 = R.genBoard(77);
  st = R.mkState(b8);
  ok('8×8 판은 64칸이고 벽 4개가 판 안에 놓인다', R.size() === 8 && st.at.length === 64 && b8.length === 4 && b8.every(c => c >= 0 && c < 64) && R.boardOk(b8));
  ok('8×8 판에서는 63번 칸까지 놓을 수 있고 64번은 판 밖이다', R.canPlace(st, b8.includes(63) ? 62 : 63, 0) && !R.canPlace(st, 64, 0));
  ok('8×8 판의 이웃 계산: 7번과 8번 칸은 줄이 달라 이웃이 아니고, 0번과 8번은 위아래 이웃이다', !R.adj(7, 8) && R.adj(0, 8) && R.adj(62, 63));
  R.setBoard(7, 4);
  ok('7×7 판에서는 6번과 7번이 줄이 달라 이웃이 아니고, 0번과 7번이 위아래 이웃이다', !R.adj(6, 7) && R.adj(0, 7));
  ok('판 크기가 달라도 같은 씨앗값의 판이 서로 섞이지 않는다', (() => { R.setBoard(7, 4); const a = JSON.stringify(R.genBoard(77)); R.setBoard(8, 4); const b = JSON.stringify(R.genBoard(77)); R.setBoard(7, 4); return a === JSON.stringify(R.genBoard(77)) && a !== b; })());
  // 벽 개수
  let okAll = true;
  for (const n of [7, 8]) for (const nb of [0, 2, 4, 6, 8, 10]) { R.setBoard(n, nb); for (let sd = 1; sd <= 60; sd++) { const b = R.genBoard(sd); if (b.length > nb || (nb && !b.length) || b.some(c => c >= n * n) || !R.boardOk(b)) okAll = false; } }
  ok('벽 0~10개, 7×7과 8×8 모두에서 판이 만들어진다 (빈 칸은 한 덩어리, 막다른 칸 없음)', okAll);
  R.setBoard(8, 0);
  const d8 = R.replay(5, [], [], { n: 8, nb: 0 });
  ok('방 설정(8×8, 벽 없음)을 넘기면 그 크기의 판으로 진행된다', d8.phase === 'place' && d8.st.at.length === 64 && d8.st.at.every(v => v === -1));
  const d7 = R.replay(5, [], [], { n: 7, nb: 4 });
  ok('설정을 다시 7×7·벽 4개로 넘기면 예전과 같은 판이 나온다', d7.st.at.length === 49 && d7.st.at.filter(v => v === -2).length === 4);

  // 9×9 · 10×10 판 · 랜덤 벽 · 다양한 맵 모양(10종 + 랜덤) · 알파벳 표기(A~P)
  ok('말 표기가 알파벳 A~P으로 설정되어 있다',
    R.NAMES.join('') === 'ABCDEFGHIJKLMNOP' && R.NAMES.length === R.NC);
  R.setBoard(9, 4, 'sq');
  const b9 = R.genBoard(77);
  st = R.mkState(b9);
  ok('9×9 판은 81칸이고 벽 4개가 판 안에 놓인다', R.size() === 9 && st.at.length === 81 && b9.length === 4 && b9.every(c => c >= 0 && c < 81) && R.boardOk(b9));
  ok('9×9 판의 이웃 계산: 8번과 9번 칸은 줄이 달라 이웃이 아니고, 0번과 9번은 위아래 이웃이다', !R.adj(8, 9) && R.adj(0, 9) && R.adj(79, 80));

  R.setBoard(10, 4, 'sq');
  const b10 = R.genBoard(77);
  st = R.mkState(b10);
  ok('10×10 판은 100칸이고 벽 4개가 판 안에 놓인다', R.size() === 10 && st.at.length === 100 && b10.length === 4 && b10.every(c => c >= 0 && c < 100) && R.boardOk(b10));
  ok('10×10 판의 경계·이웃 계산: 99번까지 놓을 수 있고 100번은 판 밖이며, 9번과 10번은 이웃이 아니다', R.canPlace(st, b10.includes(99) ? 98 : 99, 0) && !R.canPlace(st, 100, 0) && !R.adj(9, 10) && R.adj(0, 10));

  const cfg12 = { n: 12, nb: 0, sh: 'sq' }, logs = { A: [{ t: [] }], B: [{ t: [] }] };
  const wide = () => R.replay(8, logs.A, logs.B, cfg12);
  let d12 = wide();
  const paths = {};
  for (let k = 0; k <= 24; k++) {
    const move = k ? [6 * k - 1, k - 1] : [];
    if (k < 24) {
      move.push(k * 6, k);
      paths[k] = Array.from({ length: 6 }, (_, i) => k * 6 + i);
    }
    logs[d12.mover][0].t.push(move);
    d12 = wide();
  }
  ok('12×12에서 A~X 24쌍을 놓고 각 6칸씩 연결하는 기록을 복구한다',
    R.NC === 24 && R.NAMES.join('') === 'ABCDEFGHIJKLMNOPQRSTUVWX' && new Set(R.HEX).size === 24
    && d12.st.cnt.every(n => n === 2) && d12.need === 0 && R.checkProof(d12.st, R.sanePf({p: paths, x: {}})).ok);
  const large = R.genPuzzle(1212, 'hard');
  ok('12×12 벽 없는 어려움 퍼즐에서 16쌍 초과 해답을 만들 수 있다', large.pairs > 16 && R.checkProof(large.st, large.sol).ok);
  R.setBoard(10, 0);
  ok('일반 판으로 돌아오면 P까지 놓을 수 있다', R.NC === 16 && R.canPlace(R.mkState([]), 0, 15) && !R.canPlace(R.mkState([]), 0, 16));

  const ALL_SHAPES = ['sq', 'oct', 'plus', 'ring', 'notch', 'hshape', 'ushape', 'lshape', 'stair', 'twin', 'rnd'];
  let shapeOk = true;
  for (const n of [7, 8, 9, 10, 12]) {
    for (const sh of ALL_SHAPES) {
      for (const nb of [0, 4, 8, -1]) {
        R.setBoard(n, nb, sh);
        for (let sd = 1; sd <= 15; sd++) {
          const mp = R.genMap(sd);
          if (!R.boardOk(mp.blk, mp.voids)) shapeOk = false;
          if (mp.blk.some(c => mp.voids.includes(c))) shapeOk = false;
        }
      }
    }
  }
  ok('7×7·8×8·9×9·10×10·12×12와 11종 맵 모양·벽 개수(랜덤 포함)에서 유효한 판이 만들어진다', shapeOk);

  // 랜덤 벽(-1)은 씨앗에 따라 벽 개수가 달라지고 같은 씨앗이면 같다
  R.setBoard(8, -1, 'sq');
  const rw = new Set();
  for (let sd = 1; sd <= 30; sd++) rw.add(R.genMap(sd).blk.length);
  ok('벽 개수 랜덤(-1)은 씨앗마다 다양한 벽 개수를 만들고 같은 씨앗이면 동일하다', rw.size >= 4 && JSON.stringify(R.genMap(7)) === JSON.stringify(R.genMap(7)));

  // 랜덤 모양('rnd')은 씨앗마다 다양한 모양이 나온다
  R.setBoard(8, 4, 'rnd');
  const rsh = new Set();
  for (let sd = 1; sd <= 30; sd++) rsh.add(R.genMap(sd).shape);
  ok('맵 모양 랜덤(rnd)은 씨앗마다 다양한 모양이 나온다', rsh.size >= 4);

  // 맵 바깥(-3) 칸에는 말을 놓거나 증명 선이 지나갈 수 없다
  R.setBoard(7, 0, 'plus');
  const mpPlus = R.genMap(1);
  st = R.mkState(mpPlus.blk, mpPlus.voids);
  ok('십자형 맵 바깥 칸(0번)에는 말을 놓을 수 없고, 안쪽 칸(2번)에는 놓을 수 있다', st.at[0] === -3 && !R.canPlace(st, 0, 0) && R.canPlace(st, 2, 0));
  R.put(st, 2, 0); R.put(st, 16, 0);
  pf = R.pfStep(st, { p: {}, x: {} }, 0, 2).pf;
  ok('증명 선도 맵 바깥 칸(1번)으로는 들어갈 수 없다', R.pfStep(st, pf, 0, 1).err === 'block');

  // 솔버 · 퍼즐 생성 · AI 대전 검증
  console.log('\n[혼자하기: 솔버 · 퍼즐 생성 · AI 대전]');
  R.setBoard(7, 0, 'sq');
  st = R.mkState([]); R.put(st, 0, 0); R.put(st, 2, 0); R.put(st, 42, 1);
  const sol1 = R.solveBoard(st);
  ok('솔버는 짝 말과 하나만 놓인 말을 모두 6칸 이상 길로 풀어낸다', sol1.ok && R.checkProof(st, sol1.pf).ok);

  // 불가능 판: 구석(0번)에 말이 있는데 이웃(1, 7)을 다른 말로 막아 버림
  st = R.mkState([]); R.put(st, 0, 0); R.put(st, 48, 0); R.put(st, 1, 1); R.put(st, 7, 2);
  const solBad = R.solveBoard(st);
  ok('솔버는 막혀서 불가능한 판을 정확히 불가능으로 판정한다', !solBad.ok && solBad.exact);

  // 퍼즐 생성: 모든 크기·모양·난이도에서 해답 보장
  let pzOk = true;
  for (const n of [7, 8, 9, 10, 12]) {
    for (const sh of ALL_SHAPES) {
      for (const diff of ['easy', 'normal', 'hard']) {
        R.setBoard(n, -1, sh);
        const pz = R.genPuzzle(n * 100 + sh.length * 10 + diff.length, diff);
        if (pz.pairs < 2 || !R.checkProof(pz.st, pz.sol).ok) pzOk = false;
      }
    }
  }
  ok('퍼즐 생성기는 7·8·9·10·12판 × 11개 모양 × 3개 난이도 모두 해답이 보장된 퍼즐을 만든다', pzOk);

  // AI 판단: 정상 판에서는 합법적인 수를 두고, 불가능 판에서는 불가능을 선언한다
  R.setBoard(7, 4, 'sq');
  const d0 = R.replay(123, [], [], { n: 7, nb: 4, sh: 'sq' });
  const dec0 = R.aiDecide(d0, 'hard', 123);
  ok('AI는 첫 차례에 합법적인 말 1개를 놓는다', dec0 && dec0.act === 'put' && R.turnOk(d0.st, dec0.t, d0.need));
  const d1 = R.replay(123, d0.first === 'A' ? [{ t: [dec0.t] }] : [], d0.first === 'B' ? [{ t: [dec0.t] }] : [], { n: 7, nb: 4, sh: 'sq' });
  const dec1 = R.aiDecide(d1, 'hard', 124);
  ok('AI는 두 번째 차례에 반드시 이전 말의 짝 + 새 색 1개를 놓는다', dec1 && dec1.act === 'put' && R.turnOk(d1.st, dec1.t, d1.need) && dec1.t[1] === dec0.t[1] && d1.st.cnt[dec1.t[3]] === 0);

  // 불가능 판에서 어려움 AI 선언 확인(여러 시드 중 대부분 선언)
  R.setBoard(7, 0, 'sq');
  const impSt = R.mkState([]); R.put(impSt, 0, 0); R.put(impSt, 48, 0); R.put(impSt, 1, 1); R.put(impSt, 7, 2);
  let called = 0;
  for (let sd = 1; sd <= 20; sd++) {
    const dec = R.aiDecide({ st: impSt, n: 2, need: 2 }, 'hard', sd);
    if (dec && dec.act === 'call') called++;
  }
  ok('어려움 AI는 불가능한 판을 보고 불가능 선언을 한다', called >= 16, called + '/20');

  // AI vs AI 한 라운드 시뮬레이션
  R.setBoard(7, 4, 'oct');
  const rA = [], rB = [];
  let simSteps = 0, simD = R.replay(999, rA, rB, { n: 7, nb: 4, sh: 'oct' });
  while (simD.phase !== 'pick' && simD.phase !== 'end' && simSteps++ < 60) {
    const recArr = simD.phase === 'place' ? (simD.mover === 'A' ? rA : rB) : (simD.prover === 'A' ? rA : rB);
    while (recArr.length <= simD.round) recArr.push({});
    const rr = recArr[simD.round];
    if (simD.phase === 'place') {
      const dec = R.aiDecide(simD, 'normal', 999 + simSteps);
      if (dec.act === 'call') rr.call = simD.n;
      else { if (!rr.t) rr.t = []; rr.t[simD.n >> 1] = dec.t; }
    } else if (simD.phase === 'prove') {
      const sr = R.solveBoard(simD.st, 20000);
      rr.pf = sr.ok ? sr.pf : {}; rr.pr = sr.ok ? 'ok' : 'no';
    }
    simD = R.replay(999, rA, rB, { n: 7, nb: 4, sh: 'oct' });
  }
  ok('AI 대전 시뮬레이션(팔각형 판)이 놓기 → 선언 → 증명까지 정상 완료된다', (simD.phase === 'pick' || simD.phase === 'end') && simD.hist.length >= 1, simSteps + '턴');

  R.setBoard(7, 4, 'sq');
}

{
  R.setBoard(7, 0, 'sq');
  const st = board([[0,0],[5,0]]), review = R.reviewProof(st);
  ok('최종 검토의 증명 가능 판정에는 실제 제출할 수 있는 해답이 있다',
    review.status === 'possible' && R.checkProof(st, review.pf).ok);
  const blocked = R.reviewProof(board([[0,0],[48,0]], [1,7]));
  ok('막힌 두 말은 증명 불가능으로 확인한다', blocked.status === 'impossible' && !blocked.pf);
  const limited = R.reviewProof(st, 1);
  ok('탐색 한도가 부족하면 불가능 판정을 내리지 않는다', limited.status === 'unknown' && !limited.pf);
  const cfg = {n:7, nb:0, sh:'sq'}, logs = {A:[{}], B:[{}]};
  const prover = R.replay(77, [], [], cfg).mover, caller = prover === 'A' ? 'B' : 'A';
  logs[prover][0] = {t:[[0,0]],pr:'no'};
  logs[caller][0] = {call:1};
  const d = R.replay(77, logs.A, logs.B, cfg), before = JSON.stringify(d);
  const single = R.reviewProof(d.prev.st);
  ok('증명 포기 후 남은 한 말의 짝을 찾아도 원래의 판과 라운드 승패가 유지된다',
    d.prev.why === 'noproof' && d.prev.win === caller && R.checkProof(d.prev.st, single.pf).ok && before === JSON.stringify(d));
  R.setBoard(7, 4, 'sq');
}

{
  // 넓은 판: 답이 있는 판을 찾아내고, AI끼리 두면 둘 곳이 있는 동안 이어 간다(씨앗이 고정이라 결과가 늘 같다)
  let solved = 0, turns = 0;
  for (let s = 1; s <= 20; s++) { R.setBoard(12, 4, 'sq'); solved += R.solveBoard(R.genPuzzle(s * 31, 'hard').st, 22000).ok ? 1 : 0; }
  ok('12×12 퍼즐 20판 가운데 15판 넘게 바로 푼다 (' + solved + ')', solved > 15);
  for (let s = 1; s <= 6; s++) {
    R.setBoard(12, 4, 'sq');
    const seed = s * 7919, st = R.mkState(R.genBoard(seed));
    for (let n = 0, known = null; n < 40; n++, turns++) {
      const dec = R.aiDecide({ st, n, need: R.needOf(st, n) }, 'hard', seed + n * 37, known);
      if (!dec || dec.act !== 'put') break;
      for (let i = 0; i < dec.t.length; i += 2) R.put(st, dec.t[i], dec.t[i + 1]);
      known = dec.pf;
    }
  }
  ok('12×12에서 어려움 AI끼리 두면 평균 12번 넘게 이어 간다 (6판 ' + turns + '번)', turns > 72);
  R.setBoard(7, 4, 'sq');
}

const daySeed = require('../ux.js').dailySeed('link', '2026-12-12');
const daily = R.genPuzzle(daySeed, 'normal');
const restored = R.genPuzzle(JSON.parse(JSON.stringify({ seed: daySeed })).seed, 'normal');
ok('오늘의 퍼즐을 동일 시드로 열면 같은 판과 유효한 해답이 나온다',
  JSON.stringify(daily.st) === JSON.stringify(restored.st) && R.checkProof(restored.st, daily.sol).ok);
console.log(`\n컬러링크 규칙: 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
