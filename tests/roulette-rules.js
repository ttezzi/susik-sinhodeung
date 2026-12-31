/* 러시안 룰렛 규칙 검사 — node tests/roulette-rules.js */
var FILE = process.env.RR_FILE || '../roulette.js', R = require(FILE).rules;
var T = require('worker_threads');
// 난이도 차이: 한 자리만 다른 난이도로 두고 살아남는 비율을 잰다(여섯 가운데 넷이 사니 평균은 66.7%)
function live(one, rest, G) {
  var w = 0, g, h, s, st;
  for (g = 0; g < G; g++) { st = R.newState(g * 104729 + 7919); while (!st.end) { s = R.seatOf(st.turn); R.step(st, st.cr[s] ? R.aiMove(st, s, st.who[s] === 0 ? one : rest) : null); } h = st.who.indexOf(0); if (!st.b[R.mod(h - st.rot)]) w++; }
  return w / G;
}
// 이 셋이 전체 시간의 대부분이라, 다른 검사를 하는 동안 따로 돌린다
if (!T.isMainThread) { T.parentPort.postMessage(live.apply(null, T.workerData)); return; }
var lives = Promise.all([['normal', 'easy', 300], ['hard', 'normal', 150], ['easy', 'normal', 300]].map(function (a) {
  return new Promise(function (done, no) { var w = new T.Worker(__filename, { workerData: a }); w.on('message', done); w.on('error', no); });
}));
var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  통과  ' + name); }
  else { fail++; console.log('  실패  ' + name + (extra === undefined ? '' : ' — ' + JSON.stringify(extra))); }
}
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
// 원하는 실탄 자리로 판을 만든다
function table(bullets) { var st = R.newState(1); st.b = [0, 0, 0, 0, 0, 0]; bullets.forEach(function (k) { st.b[k] = 1; }); return st; }
function humans(n) { var o = []; for (var i = 0; i < n; i++) o.push({ v: 0, m: {} }); return o; }
var NOBODY = [false, false, false, false, false, false], DIFFS = ['easy', 'normal', 'hard'];

console.log('\n[자리·실탄·차례]');
(function () {
  var i, d, okDeal = true, front = [0, 0, 0, 0, 0, 0], pairs = {};
  for (i = 0; i < 6000; i++) {
    d = R.deal(i * 7 + 1);
    if (d.b.filter(Boolean).length !== 2 || !same(d.who.slice().sort(), [0, 1, 2, 3, 4, 5])) okDeal = false;
    front[d.who[0]]++; pairs[d.b.join('')] = (pairs[d.b.join('')] || 0) + 1;
  }
  ok('실탄은 늘 2발이고 여섯 명이 한 자리씩 앉는다', okDeal);
  ok('추첨이 고르다: 1번 자리에 여섯 명이 비슷하게 앉는다', front.every(function (x) { return x > 850 && x < 1150; }), front);
  ok('추첨이 고르다: 실탄 배치 15가지가 비슷하게 나온다', Object.keys(pairs).length === 15 && Object.keys(pairs).every(function (k) { return pairs[k] > 300 && pairs[k] < 500; }), pairs);
  ok('같은 씨앗값이면 같은 판이다', same(R.deal(12345), R.deal(12345)));
  var first = [], turns = [];
  for (i = 0; i < 96; i++) { if (i % 6 === 0) first.push(R.seatOf(i)); turns.push(R.seatOf(i)); }
  ok('라운드마다 선이 한 자리씩 옮겨 간다', same(first.slice(0, 7), [0, 1, 2, 3, 4, 5, 0]) && same(turns.slice(6, 12), [1, 2, 3, 4, 5, 0]), first);
  ok('한 라운드에 여섯 자리가 한 번씩 둔다', first.every(function (_, r) { return same(turns.slice(r * 6, r * 6 + 6).sort(), [0, 1, 2, 3, 4, 5]); }));
})();

console.log('\n[행동과 크레딧]');
(function () {
  ok('비용: 공개 1 · 비공개 2 · 회전 3·4 · 조작 1~3', same([['o', 0], ['h', 0], ['r', 1], ['r', 2], ['t', 1], ['t', 2], ['t', 3]].map(R.costOf), [1, 2, 3, 4, 1, 2, 3]));
  var st = table([2, 5]), e = R.step(st, ['o', 1]);
  ok('조사는 이웃한 두 칸을 보여 준다', same(e.res, [0, 1]) && st.cr[0] === 15, e);
  e = R.step(st, ['h', 5]);
  ok('F와 A도 이웃이다', same(e.res, [1, 0]) && st.cr[1] === 14, e);
  R.step(st, ['r', 2]);
  ok('2칸 회전: 총구가 1번에서 3번 자리로, 3번 앞이 A', st.rot === 2 && st.cr[2] === 12 && R.mod(2 - st.rot) === 0);
  ok('못 내는 수를 거른다', [null, [], ['o'], ['o', 6], ['o', -1], ['o', 1.5], ['r', 3], ['t', 0], ['t', 4], ['t', 1, 6], ['t', 1, '2'], ['x', 1], 'o1', { 0: 'o', 1: 1 }].every(function (a) { return !R.okAct(a, 16); }));
  ok('크레딧보다 비싼 수를 거른다', !R.okAct(['h', 0], 1) && !R.okAct(['r', 1], 2) && !R.okAct(['r', 2], 3) && !R.okAct(['t', 3], 2) && !R.okAct(['o', 0], 0) && R.okAct(['o', 0], 1) && R.okAct(['r', 2], 4));
})();

console.log('\n[조작]');
(function () {
  var st = table([1, 4]);
  R.step(st, ['t', 3]); var e5 = R.step(st, ['t', 2]);
  ok('여럿이 함께 쌓고, 6이 안 되면 아무 일도 없다', st.pool === 5 && !e5.got && same(st.b, [0, 1, 0, 0, 1, 0]));
  var e = R.step(st, ['t', 3, 0]);
  ok('6 이상이 되면 고른 두 칸을 맞바꾸고 적립금은 0이 된다(넘친 것은 사라진다)', e.got === 1 && st.pool === 0 && same(st.b, [1, 0, 0, 0, 1, 0]), st.b);
  R.step(st, ['t', 3]); R.step(st, ['t', 3]);
  ok('고른 칸이 없으면 내 앞 칸과 다음 칸을 맞바꾼다', st.log[4].got === 1 && st.log[4].k === 4 && same(st.b, [1, 0, 0, 0, 0, 1]), st.b);
  st = table([5, 2]); R.step(st, ['t', 3]); R.step(st, ['t', 3, 5]);
  ok('F와 A를 맞바꿀 수 있다', same(st.b, [1, 0, 1, 0, 0, 0]), st.b);
})();

console.log('\n[방송 규칙과 같은 회전과 격발]');
(function () {
  var st = table([2, 5]), at = function (seat) { return R.LET[R.mod(seat - 1 - st.rot)]; };
  ok('처음에는 1번 앞이 A, 6번 앞이 F', at(1) === 'A' && at(6) === 'F');
  st.rot = R.mod(st.rot + 2); ok('2칸 돌면 5번 앞 C, 6번 앞 D, 1번 앞 E', at(5) === 'C' && at(6) === 'D' && at(1) === 'E');
  st.rot = R.mod(st.rot + 3); ok('3칸 더 돌면 6번 앞 A, 1번 앞 B, 2번 앞 C', at(6) === 'A' && at(1) === 'B' && at(2) === 'C');
  st.rot = R.mod(st.rot + 4); var s = R.shots(st);
  ok('격발은 총구가 향한 4번부터 시계 방향, 실탄 C·F 앞의 6번과 3번이 탈락', s.map(function (o) { return o.s + 1; }).join('') === '456123' && s.filter(function (o) { return o.hit; }).map(function (o) { return o.s + 1; }).join() === '6,3', s);
})();

console.log('\n[끝나는 때]');
(function () {
  var st = R.newState(3), when = -1;
  while (!st.end) { var s = R.seatOf(st.turn), c = st.cr[s]; R.step(st, !c ? null : s < 3 ? (c >= 4 ? ['r', 2] : ['o', 0]) : ['o', 0]); if (st.cr.filter(function (x) { return !x; }).length >= 3 && when < 0) when = st.turn; }
  ok('세 명의 크레딧이 0이 되는 즉시 끝난다', when === st.turn && st.cr.filter(function (x) { return !x; }).length === 3, st.cr);
  st = R.newState(4); while (!st.end) R.step(st, st.cr[R.seatOf(st.turn)] ? ['o', 0] : null);
  ok('모두 1씩만 써도 96번째 차례 안에 끝난다', st.turn <= 96, st.turn);
  var worst = 0, i; for (i = 0; i < 60; i++) worst = Math.max(worst, R.replay(i + 1, 0, [], [], 'normal', 999).turn);
  ok('AI끼리도 끝까지 간다', worst > 30 && worst <= 96, worst);
})();

console.log('\n[판 재생]');
(function () {
  var recs = humans(2), d = R.replay(77, 2, recs, [false, false], 'normal', 999), i, a, b, steps = 0;
  ok('사람 차례에서 멈추고 누구 차례인지 알려 준다', d.phase === 'play' && !d.next && (d.mover === 0 || d.mover === 1) && d.who[d.seat] === d.mover, [d.mover, d.next]);
  while (d.phase === 'play' && steps++ < 200) { recs[d.mover].m[d.turn] = R.aiMove(d, d.seat, 'normal'); d = R.replay(77, 2, recs, [false, false], 'normal', 999); }
  ok('사람 둘과 AI 넷이 끝까지 둔다', d.phase === 'end' && d.fired === 6 && R.shots(d).filter(function (o) { return o.hit; }).length === 2);
  ok('같은 기록이면 늘 같은 판이다', same(d, R.replay(77, 2, recs, [false, false], 'normal', 999)));
  var good = true, seen = [], log = d.log.length;
  for (i = 0; i <= log + 7; i++) { a = R.replay(77, 2, recs, [false, false], 'normal', i); if (i <= log && a.turn !== i) good = false; seen.push(a.phase); if (i < log && a.next !== (!a.cr[a.seat] ? 'pass' : a.who[a.seat] < 2 ? 'act' : 'ai')) good = false; }
  ok('한 걸음씩 나눠 보여 줄 수 있다: 두기 → 여섯 발 → 끝', good && seen[log - 1] === 'play' && seen[log] === 'fire' && seen[log + 6] === 'fire' && seen[log + 7] === 'end', seen.slice(-9));
  var one = d.log.filter(function (e) { return d.who[e.s] === 1 && e.a; });
  var half = { v: 1, m: {} }; one.slice(0, 4).forEach(function (e) { half.m[e.t] = e.a; });
  a = R.replay(77, 2, [recs[0], half], [false, true], 'normal', 999);
  var cut = one[4].t;
  ok('빠진 사람의 자리는 기록이 끊긴 차례부터 AI가 둔다', same(a.log.slice(0, cut), d.log.slice(0, cut)) && a.log[cut].a && a.turn > cut, [cut, a.turn]);
  b = R.replay(77, 2, [recs[0], half], [false, false], 'normal', 999);
  ok('빠지지 않았으면 그 자리에서 기다린다', b.turn === cut && b.mover === 1, [b.turn, b.mover]);
  var alone = R.replay(77, 2, humans(2), [true, true], 'hard', 999);
  ok('사람이 모두 나가도 AI가 끝까지 둔다', alone.phase === 'end');
  // 남의 기록이 늦게 바뀌어도 내 기록은 못 두는 수가 되지 않는다
  var later = R.replay(77, 2, [recs[0], half], [false, true], 'normal', 999), bad = later.log.filter(function (e) { return later.who[e.s] === 0 && recs[0].m[e.t] && !same(e.a, recs[0].m[e.t]); });
  ok('남의 기록이 바뀌어도 내가 둔 수는 그대로 남는다', !bad.length, bad);
  ok('틀린 모양의 기록은 버린다', same(R.cleanRec({ v: '3', m: { 0: ['o', 1], 1: ['o', 9], 96: ['o', 1], x: ['o', 1], 7: ['t', 3, 2, 'extra'] } }), { v: 3, m: { 0: ['o', 1], 7: ['t', 3, 2] } }) && same(R.cleanRec(null), { v: 0, m: {} }) && same(R.cleanRec({ m: [1, 2] }), { v: 0, m: {} }));
})();

console.log('\n[숨은 정보]');
(function () {
  // 끝까지 간 판에서 남에게 숨겨진 것(행동 종류·결과·크레딧·적립금·실탄 자리)을 바꿔도 보이는 것과 AI의 수가 같아야 한다
  var leak = 0, moved = 0, tried = 0, g, st, s, me, alt, b0;
  for (g = 0; g < 40; g++) {
    st = R.newState(g * 31 + 5);
    while (!st.end) {
      s = R.seatOf(st.turn);
      if (st.cr[s] && st.turn > 8 && st.turn % 5 === 0) {
        alt = JSON.parse(JSON.stringify(st)); alt.hist += 'x'; alt.pool = (st.pool + 3) % 6; alt.b = st.b.slice().reverse();
        alt.cr = st.cr.map(function (c, j) { return j === s ? c : 7; });
        alt.log.forEach(function (e, i) { if (e.s !== s && !(e.a && (e.a[0] === 'o' || e.a[0] === 'r'))) alt.log[i] = { t: e.t, s: e.s, a: i % 3 ? ['t', 1 + i % 3, i % 6] : ['h', i % 6], got: i % 2, k: 1, res: i % 3 ? undefined : [1, 1] }; });
        if (!same(R.visible(st, s), R.visible(alt, s))) leak++;
        DIFFS.forEach(function (d) { tried++; if (!same(R.aiMove(st, s, d), R.aiMove(alt, s, d))) moved++; });
      }
      R.step(st, st.cr[s] ? R.aiMove(st, s, 'normal') : null);
    }
  }
  ok('남의 비공개 조사·조작·패스는 보이는 기록에서 구별되지 않는다', leak === 0, leak);
  ok('AI의 수는 숨은 정보를 바꿔도 달라지지 않는다(' + tried + '번)', tried > 300 && moved === 0, moved);
  st = R.replay(5, 0, [], [], 'normal', 999); var log = R.visible(st, -1);
  ok('관전에는 공개 조사와 회전만 내용이 보인다', log.length === st.log.length && log.every(function (e) { return e.hid ? same(Object.keys(e), ['t', 's', 'hid']) : e.a[0] === 'o' || e.a[0] === 'r'; }));
  ok('끝나면 모두 보여 준다', R.visible(st, -1, true).every(function (e) { return !e.hid; }));
  var out = 0; for (g = 0; g < 60; g++) for (s = 0; s <= 60; s += 7) { st = R.replay(g + 1, 0, [], [], 'normal', s); for (me = -1; me < 6; me++) R.credits(R.visible(st, me)).forEach(function (r, j) { if (st.cr[j] < r[0] || st.cr[j] > r[1] || (j === me && r[0] !== r[1])) out++; }); }
  ok('화면에 적는 크레딧 범위에 진짜 값이 늘 들어 있다', out === 0, out);
  var e = R.newState(9); e.b = [1, 0, 0, 1, 0, 0]; e.pool = 5;
  R.step(e, ['h', 0]); R.step(e, ['t', 1, 3]); R.step(e, ['o', 4]);
  ok('내가 본 칸과 그 뒤의 비공개 행동 수', same(R.known(R.visible(e, 0)).slice(0, 2), [{ b: 1, n: 1 }, { b: 0, n: 1 }]) && R.known(R.visible(e, 2))[0] === null && same(R.known(R.visible(e, 2))[4], { b: 1, n: 0 }), R.known(R.visible(e, 0)));
  var f = R.newState(9); f.b = [1, 0, 0, 1, 0, 0]; f.pool = 5; R.step(f, ['o', 0]); R.step(f, ['t', 1, 0]);
  ok('내가 맞바꾸면 본 내용도 함께 옮겨진다', same(R.known(R.visible(f, 1)).slice(0, 2), [{ b: 0, n: 0 }, { b: 1, n: 0 }]) && same(R.known(R.visible(f, 0)).slice(0, 2), [{ b: 1, n: 1 }, { b: 0, n: 1 }]));
})();

console.log('\n[AI]');
(function () {
  var g, st, s, a, bad = 0, sum = 0, big = 0, n = 0, t0, ms, slow = 0, total = 0;
  for (g = 0; g < 30; g++) {
    st = R.newState(g * 977 + 11);
    while (!st.end) {
      s = R.seatOf(st.turn); a = null;
      if (st.cr[s]) {
        var b = R.belief(R.viewOf(st, s)), t = 0; b.P.forEach(function (r) { r.forEach(function (y) { t += y; if (!(y >= 0)) bad++; }); }); if (Math.abs(t - 1) > 1e-9) bad++;
        if (st.turn > 12) { var p = b.pc[R.mod(s - st.rot)], real = st.b[R.mod(s - st.rot)]; sum += (p - real) * (p - real); big += (1 / 3 - real) * (1 / 3 - real); n++; }
        t0 = Date.now(); a = R.aiMove(st, s, DIFFS[(s + g) % 3]); ms = Date.now() - t0; slow = Math.max(slow, ms); total += ms;
        if (!R.okAct(a, st.cr[s])) bad++;
      }
      R.step(st, a);
    }
  }
  ok('세 난이도 모두 낼 수 있는 수만 낸다', bad === 0, bad);
  ok('어림이 아무것도 모를 때보다 훨씬 정확하다', sum / n < 0.4 * big / n, [sum / n, big / n]);
  ok('한 수 계산이 무겁지 않다(가장 오래 걸린 수 ' + slow + 'ms)', slow < 250 && total / 30 < 400, [slow, total / 30]);
  var src = require('fs').readFileSync(require.resolve(FILE), 'utf8').split('/* ---------- 화면·연결')[0];
  ok('규칙과 AI는 기기마다 달라질 수 있는 계산을 쓰지 않는다', !/Math\.(random|exp|log|pow|sin|cos|tan|sqrt|hypot)\s*\(|Date\.|new Date/.test(src));
})();

lives.then(function (l) {
  var ne = l[0], hn = l[1], en = l[2];
  ok('보통은 쉬움들 사이에서 더 잘 산다(' + (100 * ne).toFixed(0) + '%)', ne > 0.7, ne);
  ok('어려움은 보통들 사이에서 더 잘 산다(' + (100 * hn).toFixed(0) + '%)', hn > 0.7, hn);
  ok('쉬움은 보통들 사이에서 덜 산다(' + (100 * en).toFixed(0) + '%)', en < 0.62, en);
}, function (e) { ok('난이도 차이를 끝까지 쟀다', false, String(e)); }).then(function () {
  console.log('\n러시안 룰렛 규칙: 통과 ' + pass + ', 실패 ' + fail);
  process.exit(fail ? 1 : 0);
});
