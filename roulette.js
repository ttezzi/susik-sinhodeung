/* 러시안 룰렛: 약실 6칸 가운데 2칸에 실탄이 있다. 여섯 자리가 크레딧 16개로 조사·회전·조작을 하며 실탄을 피한다.
   - 앞부분 rules 는 화면 없이 도는 순수 함수다(tests/roulette-rules.js 가 node 로 검사한다)
   - 자리는 늘 6개다. 사람이 모자라면 AI가 앉고, 나간 사람의 자리도 그 차례부터 AI가 둔다
   - AI의 수는 올리지 않는다. 씨앗값과 기록만으로 정해져 모든 기기에서 같다.
     그래서 rules 안에서는 Math.random·Date 와 브라우저마다 끝자리가 다를 수 있는 Math.exp·log·pow·sin 을 쓰지 않는다 */
(function (root) {
  'use strict';
  var N = 6, START = 16, FULL = 6, OUTS = 3, MAXT = N * START, LET = 'ABCDEF';

  /* ---------- 규칙 ---------- */
  function mod(x) { return ((x % N) + N) % N; }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function intIn(v, lo, hi) { return typeof v === 'number' && v === (v | 0) && v >= lo && v <= hi; }

  /* 행동: ['o',k] 공개 조사 · ['h',k] 비공개 조사 · ['r',1|2] 회전 · ['t',1~3] 또는 ['t',1~3,k] 조작.
     k 는 이웃한 두 칸(k, k+1)의 앞 칸이다. F와 A도 이웃이다 */
  function costOf(a) { return a[0] === 'r' ? a[1] + 2 : a[0] === 't' ? a[1] : a[0] === 'h' ? 2 : 1; }
  function okAct(a, credit) {
    if (!Array.isArray(a)) return false;
    if (a[0] === 'o' || a[0] === 'h') return intIn(a[1], 0, 5) && costOf(a) <= credit;
    if (a[0] === 'r') return intIn(a[1], 1, 2) && costOf(a) <= credit;
    return a[0] === 't' && intIn(a[1], 1, 3) && a[1] <= credit && (a.length < 3 || intIn(a[2], 0, 5));
  }
  // t번째 차례(0부터)에 두는 자리. 라운드마다 선이 한 자리씩 시계 방향으로 옮겨 간다
  function seatOf(t) { return (((t / N) | 0) + t % N) % N; }

  // 자리 추첨과 실탄. who[자리] = 참가자 번호(사람이 앞, 나머지는 AI), b[약실] = 실탄이면 1
  function deal(seed) {
    var r = mulberry32((seed ^ 0x52D1A7) >>> 0), who = [0, 1, 2, 3, 4, 5], b = [0, 0, 0, 0, 0, 0], i, j, x;
    for (i = N - 1; i > 0; i--) { j = (r() * (i + 1)) | 0; x = who[i]; who[i] = who[j]; who[j] = x; }
    i = (r() * N) | 0; j = (r() * (N - 1)) | 0; if (j >= i) j++;
    b[i] = b[j] = 1;
    return { who: who, b: b };
  }
  function newState(seed) {
    var d = deal(seed);
    // rot: 약실 A(총구)가 향한 자리. 자리 s 앞의 약실은 mod(s - rot). hist: 지금까지 둔 수(AI 계산을 다시 하지 않으려고 쓴다)
    return { seed: seed, who: d.who, b: d.b, rot: 0, pool: 0, cr: [START, START, START, START, START, START], turn: 0, log: [], hist: '', end: false };
  }
  // 한 차례를 진행한다. 크레딧이 없으면 a 없이 부른다(패스)
  function step(st, a) {
    var s = seatOf(st.turn), e = { t: st.turn, s: s, a: a || null };
    if (a) {
      st.cr[s] -= costOf(a);
      if (a[0] === 'o' || a[0] === 'h') e.res = [st.b[a[1]], st.b[mod(a[1] + 1)]];
      else if (a[0] === 'r') st.rot = mod(st.rot + a[1]);
      else {
        st.pool += a[1];
        if (st.pool >= FULL) {
          // 남의 기록이 늦게 바뀌어 고른 칸이 없는 채로 6이 되면 내 앞 칸과 그 다음 칸을 맞바꾼다
          var k = a.length > 2 ? a[2] : mod(s - st.rot), k2 = mod(k + 1), x = st.b[k];
          st.pool = 0; st.b[k] = st.b[k2]; st.b[k2] = x;
          e.got = 1; e.k = k;
        }
      }
    }
    st.log.push(e); st.hist += a ? a.join('') + ',' : '-,'; st.turn++;
    if (st.cr.filter(function (c) { return !c; }).length >= OUTS) st.end = true;
    return e;
  }

  /* 자리 me 에서 보이는 기록. 관전은 me = -1, 격발이 끝나면 all 로 모두 보여 준다.
     화면과 AI는 이것만 쓴다. 남의 비공개 조사·조작·패스는 모두 {t, s, hid:1} 이라 구별할 수 없다 */
  function visible(st, me, all) {
    return st.log.map(function (e) {
      return all || e.s === me || (e.a && (e.a[0] === 'o' || e.a[0] === 'r')) ? e : { t: e.t, s: e.s, hid: 1 };
    });
  }
  // 보이는 기록으로 알 수 있는 약실: 마지막으로 본 내용 b 와, 그 뒤에 있었던 남의 비공개 행동 수 n
  function known(log) {
    var o = [null, null, null, null, null, null];
    log.forEach(function (e) {
      var k, k2, x;
      if (e.hid) { o.forEach(function (q) { if (q) q.n++; }); return; }
      if (e.res) { k = e.a[1]; o[k] = { b: e.res[0], n: 0 }; o[mod(k + 1)] = { b: e.res[1], n: 0 }; }
      else if (e.got) { k = e.k; k2 = mod(k + 1); x = o[k]; o[k] = o[k2]; o[k2] = x; }
    });
    return o;
  }
  // 보이는 기록으로 알 수 있는 자리마다의 남은 크레딧 [적어도, 많아야]
  function credits(log) {
    var o = [0, 1, 2, 3, 4, 5].map(function () { return [START, START]; });
    log.forEach(function (e) {
      var r = o[e.s], c;
      if (e.hid) { r[0] = Math.max(0, r[0] - 3); r[1] = Math.max(0, r[1] - 1); }
      else if (e.a) { c = costOf(e.a); r[0] = Math.max(r[0], c) - c; r[1] -= c; }
      else r[0] = r[1] = 0;
    });
    return o;
  }

  /* 판 재생. n = 사람 수, recs[i].m[차례] = 그 사람이 낸 수, left[i] = 빠진 사람(기록이 끊긴 차례부터 AI가 둔다),
     upTo = 여기까지만 진행한다(화면이 한 수씩 보여 주려고 쓴다. 격발 여섯 발도 한 걸음씩 센다).
     next = 다음 걸음의 종류: ai · act(사람이 낸 수) · pass · shot, 비어 있으면 mover 가 둘 차례다 */
  function replay(seed, n, recs, left, diff, upTo) {
    var st = newState(seed), next = '', s, i, a;
    while (!st.end) {
      s = seatOf(st.turn); i = st.who[s]; a = null;
      if (!st.cr[s]) next = 'pass';
      else if (i >= n) next = 'ai';
      else if (okAct(a = ((recs[i] || {}).m || {})[st.turn], st.cr[s])) next = 'act';
      else next = left[i] ? 'ai' : '';
      if (!next || st.turn >= upTo) break;
      step(st, next === 'ai' ? aiMove(st, s, diff) : next === 'act' ? a : null);
    }
    st.at = Math.min(upTo, st.turn + (st.end ? N + 1 : 0)); // 실제로 진행한 걸음 수. 여섯 발 뒤에 한 걸음 쉬고 끝낸다
    st.fired = st.end ? Math.min(N, st.at - st.turn) : 0;
    st.phase = !st.end ? 'play' : st.at - st.turn > N ? 'end' : 'fire';
    st.next = st.end ? (st.phase === 'fire' ? 'shot' : '') : next;
    st.seat = st.end ? -1 : s;
    st.mover = st.end || next ? -1 : i;
    return st;
  }
  // 격발 순서: 총구가 향한 자리부터 시계 방향으로 한 발씩
  function shots(st) {
    return [0, 1, 2, 3, 4, 5].map(function (c) { return { s: mod(st.rot + c), c: c, hit: !!st.b[c] }; });
  }
  // 네트워크·세션에서 온 기록은 이 모양으로 바꿔 쓴다
  function cleanRec(r) {
    var o = { v: r && +r.v || 0, m: {} }, m = r && typeof r === 'object' && r.m && typeof r.m === 'object' ? r.m : {};
    Object.keys(m).forEach(function (t) { if (/^\d{1,2}$/.test(t) && +t < MAXT && okAct(m[t], START)) o.m[t] = m[t].slice(0, 3); });
    return o;
  }

  /* ---------- AI ----------
     자기 자리에서 보이는 기록 v = { log, s: 자리, c: 내 크레딧, rot, t: 차례 } 만 받는다 */
  // 실탄 배치 15가지(비트로 적는다)와, 이웃한 두 칸을 맞바꿨을 때 옮겨 가는 배치
  var CFG = [], SWAP = [];
  (function () {
    var id = {}, i, j;
    for (i = 0; i < N; i++) for (j = i + 1; j < N; j++) { id[1 << i | 1 << j] = CFG.length; CFG.push(1 << i | 1 << j); }
    CFG.forEach(function (m) { SWAP.push([0, 1, 2, 3, 4, 5].map(function (k) { return id[swapBits(m, k)]; })); });
  })();
  function bit(m, k) { return m >> k & 1; }
  function swapBits(m, k) { var k2 = mod(k + 1); return bit(m, k) === bit(m, k2) ? m : m ^ (1 << k | 1 << k2); }

  // 남의 비공개 행동을 이렇게 어림한다: 조작일 확률, 조작에 1·2·3을 넣을 확률, 맞바꿈을 자기에게 이롭게 할 확률
  var P_TAMPER = 0.64, P_AMT = [0, 0.5, 0.1, 0.4], P_SELF = 0.8;
  function six() { return [0, 0, 0, 0, 0, 0]; }

  /* 보이는 기록으로 어림한다: P[배치][적립금 0~5]의 확률, C[자리][크레딧]의 확률, pc[약실] = 실탄일 확률.
     plain 이면 남이 맞바꿨을 가능성을 생각하지 않는다(쉬움) */
  function belief(v, plain) {
    var P = CFG.map(function () { return [1 / 15, 0, 0, 0, 0, 0]; }), C = [], rot = 0, i, k, c, p;
    for (i = 0; i < N; i++) { C.push(zeros17()); C[i][START] = 1; }
    function zeros17() { return new Array(START + 1).fill(0); }
    function norm() {
      var t = 0;
      P.forEach(function (r) { r.forEach(function (y) { t += y; }); });
      P = P.map(function (r) { return t > 0 ? r.map(function (y) { return y / t; }) : [1 / 15, 0, 0, 0, 0, 0]; });
    }
    // 판이 안 끝났으니 크레딧이 바닥난 자리는 많아야 둘이다. 그 사실로 크레딧 어림을 다듬는다
    function notOver() {
      var z = C.map(function (D) { return D[0]; }), j, q, f, a1, b1, x0, t;
      if (z.filter(function (y) { return y > 0; }).length < OUTS) return;
      for (j = 0; j < N; j++) {
        if (!(z[j] > 0 && z[j] < 1)) continue;
        f = [1, 0, 0]; // 나머지 다섯 가운데 바닥난 자리가 0·1·2개일 확률
        for (q = 0; q < N; q++) if (q !== j) f = [f[0] * (1 - z[q]), f[1] * (1 - z[q]) + f[0] * z[q], f[2] * (1 - z[q]) + f[1] * z[q]];
        a1 = f[0] + f[1]; b1 = a1 + f[2]; x0 = z[j] * a1; t = x0 + (1 - z[j]) * b1;
        if (t <= 0) continue;
        for (q = 1; q <= START; q++) C[j][q] *= b1 / t;
        C[j][0] = x0 / t;
      }
    }
    function pay(s, n) { // 얼마를 썼는지 아는 행동
      var o = zeros17(), t = 0, q;
      for (q = n; q <= START; q++) { o[q - n] = C[s][q]; t += C[s][q]; }
      if (t > 0) C[s] = o.map(function (y) { return y / t; }); else { C[s] = zeros17(); C[s][0] = 1; }
    }
    v.log.forEach(function (e, at) {
      var a = e.a, Q, D, w, m, l, g, u;
      if (at) notOver();
      if (!e.hid) {
        if (!a) return;
        pay(e.s, costOf(a));
        if (a[0] === 'r') { rot = mod(rot + a[1]); return; }
        if (e.res) P = P.map(function (r, q) { return bit(CFG[q], a[1]) === e.res[0] && bit(CFG[q], mod(a[1] + 1)) === e.res[1] ? r : six(); });
        else { // 내 조작: 맞바꿨는지로 적립금을 좁힌다
          Q = P.map(six);
          P.forEach(function (r, q) {
            r.forEach(function (y, z) {
              if (z + a[1] < FULL) { if (!e.got) Q[q][z + a[1]] += y; } else if (e.got) Q[SWAP[q][e.k]][0] += y;
            });
          });
          P = Q;
        }
        norm(); return;
      }
      // 남의 비공개 행동
      D = C[e.s]; w = (1 - D[0]) * P_TAMPER;
      Q = zeros17(); Q[0] = D[0] + D[1];
      for (c = 2; c <= START; c++) {
        Q[c - 2] += D[c] * (1 - P_TAMPER);
        if (c === 2) { Q[1] += D[c] * P_TAMPER / 2; Q[0] += D[c] * P_TAMPER / 2; }
        else for (k = 1; k <= 3; k++) Q[c - k] += D[c] * P_TAMPER * P_AMT[k];
      }
      C[e.s] = Q;
      if (plain || w <= 0) return;
      Q = P.map(function (r) { return r.map(function (y) { return y * (1 - w); }); });
      m = mod(e.s - rot); l = mod(m - 1); g = mod(m + 1);
      for (i = 0; i < CFG.length; i++) for (p = 0; p < FULL; p++) for (k = 1; k <= 3; k++) {
        u = P[i][p] * w * P_AMT[k];
        if (!u) continue;
        if (p + k < FULL) { Q[i][p + k] += u; continue; }
        for (c = 0; c < N; c++) Q[SWAP[i][c]][0] += u * (1 - P_SELF) / 6;
        u *= P_SELF;
        if (!bit(CFG[i], m)) { for (c = 1; c <= 4; c++) Q[SWAP[i][mod(m + c)]][0] += u / 4; } // 이미 안전하면 자기와 상관없는 두 칸
        else if (!bit(CFG[i], l) && !bit(CFG[i], g)) { Q[SWAP[i][l]][0] += u / 2; Q[SWAP[i][m]][0] += u / 2; }
        else Q[SWAP[i][bit(CFG[i], l) ? m : l]][0] += u;
      }
      P = Q; norm();
    });
    notOver();
    return { P: P, C: C, pc: chance(P) };
  }
  // 약실마다 실탄일 확률. k, seen 을 주면 이웃한 두 칸 k, k+1 이 그렇게 보였을 때로 좁힌다
  function chance(P, k, seen) {
    var o = six(), t = 0;
    P.forEach(function (r, i) {
      if (seen !== undefined && (bit(CFG[i], k) | bit(CFG[i], mod(k + 1)) << 1) !== seen) return;
      var w = r[0] + r[1] + r[2] + r[3] + r[4] + r[5];
      t += w;
      for (var c = 0; c < N; c++) if (bit(CFG[i], c)) o[c] += w;
    });
    return o.map(function (y) { return t > 0 ? y / t : 1 / 3; });
  }

  /* 가벼운 판단. '보통'과, '어려움'이 머릿속으로 끝까지 둬 볼 때 쓴다.
     c 내 크레딧 · q 약실마다 실탄일 확률 · ch 내 앞 약실 · z 바닥난 자리 수 · near 끝이 가까운가 · unsure 내 앞을 모르는가 */
  var NORMAL = { early: 0.12, hide: 0.6, low: 0.2, open: 0.44, one: 0.28, look: 0.18, big: 0.45, mid: 0.15 };
  var SAVING = { early: 0, hide: 0.2, low: 0.12, open: 0.4, one: 0.6, look: 0, big: 0, mid: 0 }; // 크레딧을 아낀다
  function light(c, q, ch, z, near, unsure, r, H) {
    var r0 = q[ch], r1 = q[mod(ch - 1)], r2 = q[mod(ch - 2)], x; // r1, r2: 1칸·2칸 돌렸을 때 내 앞에 올 칸
    if (z === 2 && c <= 4) { // 내가 다 쓰면 끝난다. 안전하면 끝내고, 아니면 조금만 써서 버틴다
      if (c === 4 && r2 <= 0.2) return 'r2';
      if (c === 3 && (r0 <= 0.2 || r1 <= 0.2)) return r0 <= r1 ? 't3' : 'r1';
      if (c <= 2 && r0 <= 0.2) return c === 2 ? 'h' : 't1';
      if (c >= 3 && r1 < r0 - 0.3) return 'r1';
      if (c === 1) return 't1';
      return unsure && c >= 3 ? 'h' : r() < 0.5 ? 't1' : 'o';
    }
    if (unsure && c >= 3) return c > 6 && r() < H.hide ? 'h' : 'o';
    if (r0 > 0.5 && c >= 3 && (near || r() < H.early)) {
      if (r1 <= r2 + 0.05 || c < 4) { if (r1 < r0 - 0.2) return 'r1'; } else if (r2 < r0 - 0.2) return 'r2';
    }
    x = r();
    if (r0 > 0.5) return x < H.big && c >= 3 ? 't3' : x < H.big + H.mid && c >= 2 ? 't2' : 't1';
    return x < H.open ? 'o' : x < H.open + H.one ? 't1' : x < H.open + H.one + H.look && c >= 2 ? 'h' : c >= 3 ? 't3' : 'o';
  }
  var PRICE = { o: 1, h: 2, r1: 3, r2: 4, t1: 1, t2: 2, t3: 3 };
  function zerosIn(cr) { var z = 0; for (var i = 0; i < N; i++) if (!cr[i]) z++; return z; }
  // 곧 끝날 것 같은가: 바닥났거나 4 이하로 남은 다른 자리가 셋 이상
  function nearEnd(cr, s) { var k = 0; for (var i = 0; i < N; i++) if (cr[i] <= 4 && (i !== s || !cr[i])) k++; return k >= OUTS; }
  // 맞바꿀 두 칸: 내 앞이 가장 안전해지는 쪽. 이미 안전하면 나와 상관없는 두 칸
  function swapFor(q, ch, r) {
    var l = mod(ch - 1), g = mod(ch + 1);
    if (q[ch] > Math.min(q[l], q[g]) + 0.1) return q[l] < q[g] || (q[l] === q[g] && r() < 0.5) ? l : ch;
    return mod(ch + 1 + ((r() * 4) | 0));
  }

  // 어림한 한 세계(배치 m, 적립금 pool, 크레딧 cr)를 끝까지 빠르게 둬 보고 me 가 사는지 본다. inf[자리] = 실탄을 아는 자리
  var truth = six(), blank = [1 / 3, 1 / 3, 1 / 3, 1 / 3, 1 / 3, 1 / 3];
  function survives(m, rot, pool, cr, t, me, q, inf, r) {
    var z = zerosIn(cr), s, c, ch, lo, qq, unsure, a, k, k2, x;
    for (; z < OUTS; t++) {
      s = seatOf(t); c = cr[s];
      if (!c) continue;
      ch = mod(s - rot); lo = mod(ch - 1);
      if (s === me) { qq = q; unsure = q[ch] > SAVING.low && q[ch] < 1 - SAVING.low; }
      else if (inf[s]) { for (k = 0; k < N; k++) truth[k] = bit(m, k); qq = truth; unsure = false; }
      else { qq = blank; unsure = true; }
      a = light(c, qq, ch, z, nearEnd(cr, s), unsure, r, SAVING);
      if (a === 'o' || a === 'h') {
        if (s === me || a === 'o') { q[ch] = bit(m, ch); q[lo] = bit(m, lo); }
        if (s !== me && unsure) inf[s] = 1;
        if (a === 'o') inf[s] = inf[mod(s - 1)] = 1;
      } else if (a === 'r1') rot = mod(rot + 1);
      else if (a === 'r2') rot = mod(rot + 2);
      else {
        pool += PRICE[a];
        if (pool >= FULL) {
          pool = 0; k = swapFor(qq, ch, r); k2 = mod(k + 1); m = swapBits(m, k);
          if (s === me) { x = q[k]; q[k] = q[k2]; q[k2] = x; }
          else if (r() < 0.5) inf[mod(rot + k)] = inf[mod(rot + k2)] = 0;
        }
      }
      cr[s] = c - PRICE[a];
      if (!cr[s]) z++;
    }
    return !bit(m, mod(me - rot));
  }
  function pickAt(D, x) { for (var c = 0; c < D.length; c++) { x -= D[c]; if (x < 0) return c; } return D.length - 1; }
  function unsureOf(p) { return Math.min(p, 1 - p); }

  // light 가 고른 이름을 실제 행동으로 바꾼다. 조사할 칸은 내 앞을 모르면 내 앞을 넣고, 알면 가장 모르는 두 칸
  function toAct(name, v, pc, r) {
    var ch = mod(v.s - v.rot), l = mod(ch - 1), best, k, u, top = -1;
    if (name === 'r1' || name === 'r2') return ['r', +name[1]];
    if (name[0] === 't') return ['t', +name[1], swapFor(pc, ch, r)];
    if (unsureOf(pc[ch]) > 0.1) best = unsureOf(pc[l]) >= unsureOf(pc[mod(ch + 1)]) ? l : ch;
    else for (k = 0; k < N; k++) { u = unsureOf(pc[k]) + unsureOf(pc[mod(k + 1)]) + r() * 0.05; if (u > top) { top = u; best = k; } }
    return [name, best];
  }
  function byRule(v, b, r, H) {
    // 남의 크레딧은 기댓값으로 본다
    var cr = b.C.map(function (D, j) { var e = 0; D.forEach(function (y, c) { e += y * c; }); return j === v.s ? v.c : Math.round(e); });
    var ch = mod(v.s - v.rot), u = b.pc[ch] > H.low && b.pc[ch] < 1 - H.low;
    return toAct(light(v.c, b.pc, ch, Math.min(OUTS - 1, zerosIn(cr)), nearEnd(cr, v.s), u, r, H), v, b.pc, r);
  }
  // 쉬움: 맞바꿨을 가능성을 생각하지 않고, 절반은 내키는 대로 둔다
  function easy(v, r) {
    var pc = belief(v, true).pc, c = v.c, p = pc[mod(v.s - v.rot)], L, a;
    if (r() < 0.5) {
      if (p > 0.6 && c >= 3) return ['r', c >= 4 && r() < 0.5 ? 2 : 1];
      if (p > 0.2 && p < 0.6) return toAct(c >= 2 && r() < 0.5 ? 'h' : 'o', v, pc, r);
    }
    L = ['o', 'o', 't1'];
    if (c >= 2) L.push('h', 't2');
    if (c >= 3) L.push('r1', 't3', 't3');
    if (c >= 4) L.push('r2');
    a = toAct(L[(r() * L.length) | 0], v, pc, r);
    if (a[0] === 'o' || a[0] === 'h') a[1] = (r() * N) | 0;
    return a;
  }
  // 어려움: 끝이 멀면 크레딧을 아끼고, 가까우면 있을 법한 세계를 뽑아 행동마다 끝까지 둬 본 뒤 가장 자주 사는 행동을 고른다
  var WORLDS = 160, NEAR = 6, SPEND = 0.05;
  function hard(v, r) {
    var b = belief(v), ch = mod(v.s - v.rot), few = 0, cand = [], win, i, k, w, x, ci, pool, cr, inf, rs, a, m, q, in2, rot, pl, rr, k2, best = 0, tie;
    b.C.forEach(function (D, j) { var e = 0; D.forEach(function (y, c) { e += y * c; }); if ((j === v.s ? v.c : e) <= NEAR) few++; });
    if (few < OUTS) return byRule(v, b, r, SAVING);
    if (v.c >= 3) cand.push(['r', 1]);
    if (v.c >= 4) cand.push(['r', 2]);
    for (i = 1; i <= 3 && i <= v.c; i++) cand.push(['t', i]);
    [0, 1, 2, 3, 4, 5].map(function (p) {
      var p2 = mod(p + 1);
      return { k: p, u: unsureOf(b.pc[p]) + unsureOf(b.pc[p2]) + (p === ch ? 0.15 : p2 === ch ? 0.17 : 0) };
    }).sort(function (y, z) { return z.u - y.u || y.k - z.k; }).slice(0, 3).forEach(function (p) {
      cand.push(['o', p.k]);
      if (v.c >= 2) cand.push(['h', p.k]);
    });
    win = cand.map(function () { return 0; });
    var after = {}; // 조사 결과마다 다시 계산한 확률
    for (w = 0; w < WORLDS; w++) {
      x = r(); ci = CFG.length - 1; pool = 0;
      pick: for (i = 0; i < CFG.length; i++) for (k = 0; k < FULL; k++) { x -= b.P[i][k]; if (x < 0) { ci = i; pool = k; break pick; } }
      for (k = 0; k < 6; k++) {
        cr = b.C.map(function (D, j) { return j === v.s ? v.c : pickAt(D, r()); });
        if (zerosIn(cr) < OUTS) break;
      }
      if (zerosIn(cr) >= OUTS) cr = cr.map(function (y) { return y || 1; });
      inf = six().map(function () { return r() < 0.65 ? 1 : 0; });
      rs = (r() * 4294967296) >>> 0;
      for (k = 0; k < cand.length; k++) {
        a = cand[k]; m = CFG[ci]; q = b.pc.slice(); in2 = inf.slice(); rot = v.rot; pl = pool; rr = mulberry32(rs);
        var cr2 = cr.slice();
        cr2[v.s] -= costOf(a);
        if (a[0] === 'r') rot = mod(rot + a[1]);
        else if (a[0] === 't') {
          pl += a[1];
          if (pl >= FULL) { pl = 0; i = swapFor(q, ch, rr); k2 = mod(i + 1); m = swapBits(m, i); x = q[i]; q[i] = q[k2]; q[k2] = x; }
        } else {
          k2 = mod(a[1] + 1); i = bit(m, a[1]) | bit(m, k2) << 1;
          q = (after[a[1] * 4 + i] || (after[a[1] * 4 + i] = chance(b.P, a[1], i))).slice();
          if (a[0] === 'o') in2[mod(rot + a[1])] = in2[mod(rot + k2)] = 1;
        }
        if (survives(m, rot, pl, cr2, v.t + 1, v.s, q, in2, rr)) win[k]++;
      }
    }
    win = win.map(function (y, j) { return y - WORLDS * SPEND * (costOf(cand[j]) - 1); }); // 크레딧은 막판의 힘이라 많이 쓰면 깎는다
    for (k = 1; k < cand.length; k++) if (win[k] > win[best]) best = k;
    tie = cand.filter(function (_, j) { return win[j] >= win[best] - WORLDS * 0.015; });
    a = tie[(r() * tie.length) | 0];
    return a[0] === 't' ? ['t', a[1], swapFor(b.pc, ch, r)] : a;
  }

  function viewOf(st, s) { return { log: visible(st, s), s: s, c: st.cr[s], rot: st.rot, t: st.turn }; }
  function turnRng(st) { return mulberry32((st.seed ^ Math.imul(st.turn + 1, 0x9E3779B1)) >>> 0); }
  var memo = {}, memoN = 0;
  // 자리 s 의 다음 수. 같은 판·같은 기록이면 늘 같은 수다
  function aiMove(st, s, diff) {
    var key = st.seed + '|' + diff + '|' + st.hist, v, r;
    if (!memo[key]) {
      if (++memoN > 600) { memo = {}; memoN = 1; }
      v = viewOf(st, s); r = turnRng(st);
      memo[key] = diff === 'hard' ? hard(v, r) : diff === 'easy' ? easy(v, r) : byRule(v, belief(v), r, NORMAL);
    }
    return memo[key].slice();
  }
  // 맞바꿀 칸을 고르다 시간이 끝났을 때 대신 고르는 칸
  function aiSwap(st, s) { return swapFor(belief(viewOf(st, s)).pc, mod(s - st.rot), turnRng(st)); }

  var rules = {
    N: N, START: START, FULL: FULL, OUTS: OUTS, LET: LET, mod: mod, costOf: costOf, okAct: okAct, seatOf: seatOf, deal: deal, newState: newState, step: step,
    visible: visible, known: known, credits: credits, replay: replay, shots: shots, cleanRec: cleanRec, belief: belief, viewOf: viewOf, aiMove: aiMove, aiSwap: aiSwap
  };
  var api = { rules: rules };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SSDRoulette = api;
  if (typeof document === 'undefined') return;

  /* ---------- 화면·연결 ---------- */
  var A = null, $ = function (id) { return document.getElementById(id); };
  var AWAY_MS = 180000, DIFF = { easy: '쉬움', normal: '보통', hard: '어려움' }, AI_NAMES = ['AI 루나', 'AI 카이', 'AI 노아', 'AI 민지', 'AI 서준'];
  function newRec() { return { v: 0, m: {} }; }
  function newSeed() { return +window.__rrSeed || (((Math.random() * 1e9) | 0) + 1); }
  function fresh() {
    return {
      R: null, unsub: null, role: '', code: '', rn: '', ph: '', made: false, status: '', solo: false,
      pid: '', name: '', hostPid: '', lockCode: '', hostQ: null, left: false, last: '',
      max: 6, lim: 60, diff: 'normal', epoch: 0, go: -1, seed: 1,
      ok: [], seats: null, seatsEp: -1, rec: newRec(), cache: {}, seen: {}, lost: {}, dim: {}, met: {},
      gKey: '', gAt: 0, sig: '',
      // shown: 이 기기가 보여 준 걸음 수(-1이면 지금까지 둔 것을 한 번에 건너뛴다), showAt: 다음 걸음까지 재기 시작한 때, stepAt: 마지막 걸음을 보여 준 때
      shown: -1, showAt: 0, stepAt: 0, fast: false, note: '',
      // 고르는 중인 행동. pend: 6이 차서 맞바꿀 두 칸을 골라야 하는 조작(넣은 양은 되돌릴 수 없다)
      kind: '', opt: -1, pend: null
    };
  }
  var W = fresh(), saved = '';
  function on() { return !!A && A.getMode() === 'roulette'; }
  function obj(x) { return x && typeof x === 'object' ? x : {}; }
  var okMax = function (v) { return intIn(+v, 2, N) ? +v : N; };
  var okLim = function (v) { return [30, 60, 90].indexOf(+v) >= 0 ? +v : 60; };
  var okDiff = function (v) { return DIFF[v] ? v : 'normal'; };
  function sfx(k) { if (root.SSDUX) root.SSDUX.sfx(k); }
  function paused() { return !!(root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused()); }
  function myAv() { return A && A.myAv ? A.myAv() : 'd01'; }
  function aiAv(seed) { return root.SSDUX && root.SSDUX.aiAvatar ? root.SSDUX.aiAvatar(seed) : 'd19'; }
  function avTag(id, seed, cls) { return A && A.avHtml ? A.avHtml(id, seed, cls) : ''; }
  function seatList(x) { return Array.isArray(x) ? x.slice(0, N).filter(function (s) { return s && typeof s.p === 'string' && s.p; }).map(function (s) { var o = { p: s.p.slice(0, 16), n: String(s.n || '').slice(0, 8) }; if (typeof s.a === 'string' && s.a) o.a = s.a.slice(0, 6); return o; }) : []; }
  function inGame() { return !!W.seats && W.seatsEp === W.epoch; }
  function playing() { return W.solo || (!!W.R && inGame()); }
  function bump() { W.rec.v = (W.rec.v || 0) + 1; }
  function peersNow() { return W.R ? W.R.peers().filter(function (p) { var q = p.presence || {}; return !p.sameTab && q.g === 'rr' && q.code === W.code; }).map(function (p) { return p.presence; }) : []; }
  function recOf(pid) { if (pid === W.pid) return W.rec; var c = W.cache[pid]; return c && c.ep === W.epoch ? c.rec : newRec(); }
  function lostIn(x) { var o = {}; x = obj(x); Object.keys(x).forEach(function (p) { o[p] = cleanRec(x[p]); }); return o; }
  // 빠지지 않은 채 사라진 사람의 기록. 늦게 온 기기는 이것 없이는 그 사람이 둔 수를 알 수 없다
  function absent() {
    var o = {};
    if (inGame()) W.seats.forEach(function (s) { var c = W.cache[s.p]; if (c && c.ep === W.epoch && !W.lost[s.p] && (c.left || awayFor(s.p) > 20000)) o[s.p] = c.rec; });
    return o;
  }
  function awayFor(pid) { return W.R ? root.SSDRoom.seats.away(W, pid) : 0; }
  function isAway(pid) { return !W.solo && awayFor(pid) > 4000; }
  function turnMs() { return +window.__rrLimitMs || W.lim * 1000; }
  function clearSel() { W.kind = ''; W.opt = -1; }
  function tell(t, cls) { W.note = t; A.say(t, cls); }

  /* 지금 보여 줄 판. 판 전체가 아니라 이 기기가 보여 준 걸음(W.shown)까지만 진행한 모습이다 */
  function view() {
    if (!playing()) {
      if (!W.R) return { phase: W.status || 'connecting' };
      if (W.role === 'A') return { phase: 'lobby', list: W.ok };
      var h = W.hostQ;
      if (!h) return { phase: 'wait' };
      var ok = seatList(h.ok), inOk = ok.some(function (s) { return s.p === W.pid; });
      if (W.role === 'B' && ((h.go === (+h.ep || 0) && !seatList(h.seats).some(function (s) { return s.p === W.pid; })) || (ok.length >= okMax(h.max) && !inOk))) return { phase: 'full' };
      if (W.role === 'B' && h.ph && h.ph !== W.ph && !inOk) return { phase: 'full', pw: true };
      return { phase: 'lobby', list: ok };
    }
    var recs = [], left = [], me = -1, n = W.seats.length, d, dl;
    W.seats.forEach(function (s, i) {
      if (s.p === W.pid && W.role !== 'S') me = i;
      recs.push(W.lost[s.p] || recOf(s.p));
      left.push(!!W.lost[s.p]);
    });
    dl = !W.solo && root.SSDRoom.seats.dimmed(W, left);
    if (dl && !replay(W.seed, n, recs, left, W.diff, 999).end) left = dl; else dl = null; // 끝난 판은 누가 나가도 그대로 둔다
    d = replay(W.seed, n, recs, left, W.diff, W.shown < 0 ? 999 : W.shown);
    W.shown = d.at; // 기록이 줄면(잠깐 안 보이던 사람이 돌아오면) 걸음도 줄인다
    d.n = n; d.left = left; d.me = me; d.dim = !!dl;
    d.mySeat = me < 0 ? -1 : d.who.indexOf(me);
    // 관전과 빠진 사람은 공개된 것만 본다. 빠진 뒤 AI가 둔 비공개 행동은 그 사람의 것이 아니다
    d.eye = me >= 0 && !left[me] ? d.mySeat : -1;
    d.mine = d.eye >= 0 && d.mover === me;
    d.vis = visible(d, d.eye, d.phase === 'end');
    return d;
  }
  function isHuman(d, s) { return s >= 0 && d.who[s] < d.n && !d.left[d.who[s]]; }
  function person(d, s) { var i = d.who[s], nm = AI_NAMES[i - d.n]; return i < d.n ? W.seats[i] : { n: nm, a: aiAv(nm) }; }
  function nameOf(d, s) { return (s + 1) + '번 ' + person(d, s).n; }

  /* ---------- 한 걸음씩 보여 주기 ----------
     AI의 수는 순식간에 정해지므로 사람이 따라올 수 있게 천천히 보여 준다 */
  function waitMs(d) {
    var t = +window.__rrStepMs || 0, mine = d.seat >= 0 && d.seat === d.eye;
    if (d.next === 'act' && mine) return 0;
    if (t) return t;
    if (d.next === 'shot') return !d.fired ? 1800 : W.fast ? 400 : 1000;
    if (mine) return 500;
    // 크레딧이 없어 넘어가는 사람은 생각하는 것처럼 뜸을 들인다. 바로 넘기면 바닥난 것이 드러난다
    if (isHuman(d, d.seat)) return d.next === 'act' ? 700 : 2500 + mulberry32(W.seed + d.turn)() * 3500;
    return W.fast ? 250 : d.turn ? 1200 : 2600;
  }
  function pump() {
    // 멈춘 동안에도 소식은 계속 온다. 그때 판을 진행하면 다시 시작한 뒤 멈춘 시간만큼 더 기다리게 된다
    if (!playing() || paused()) return false;
    var d = view(), now = Date.now(), moved = 0, w;
    while (d.next && moved < 120 && now - W.showAt >= (w = waitMs(d))) { W.showAt += w; W.shown++; moved++; d = view(); }
    if (!d.next) W.showAt = now;
    if (moved) { W.stepAt = now; announce(d); }
    return !!moved;
  }
  function pairName(k) { return LET[k] + '·' + LET[mod(k + 1)]; }
  function word(b) { return b ? '실탄' : '빈칸'; }
  function bulletNames(d) { return [0, 1, 2, 3, 4, 5].filter(function (c) { return d.b[c]; }).map(function (c) { return LET[c]; }).join('·'); }
  function stepText(d, e) {
    var a = e.a, my = e.s === d.eye, w = my ? '' : nameOf(d, e.s) + '의 ';
    if (e.hid) return w + '비공개 행동';
    if (!a) return my ? '크레딧이 없어 넘어갔어요' : w + '패스';
    if (e.res) return w + (a[0] === 'o' ? '공개 조사' : '비공개 조사') + ': ' + LET[a[1]] + ' ' + word(e.res[0]) + ', ' + LET[mod(a[1] + 1)] + ' ' + word(e.res[1]) + (a[0] === 'h' && my ? ' (나만 알아요)' : '');
    if (a[0] === 'r') return w + a[1] + '칸 회전. 총구가 ' + (d.rot + 1) + '번을 향해요';
    return e.got ? '조작 성공! ' + pairName(e.k) + '를 맞바꿨어요' : '조작에 크레딧 ' + a[1] + '개를 쌓았어요';
  }
  function announce(d) {
    var e = d.vis[d.vis.length - 1], o;
    if (d.phase === 'end') { tell('실탄은 ' + bulletNames(d) + '에 있었어요'); return; }
    if (d.fired) {
      o = shots(d)[d.fired - 1];
      tell(nameOf(d, o.s) + (o.hit ? ' · 탕! 실탄이에요. 탈락' : ' · 찰칵, 빈칸이에요. 생존'), o.hit ? 'bad' : '');
      sfx(o.hit ? 'break' : 'tick'); return;
    }
    tell(stepText(d, e) + (d.phase === 'fire' ? ' · 세 명이 크레딧을 다 써서 ' + (d.rot + 1) + '번부터 격발해요' : ''));
    if (e.a) sfx(e.a[0] === 'r' ? 'wall' : e.res ? 'card' : 'tap');
  }

  /* ---------- 올리기·저장 ---------- */
  function push() {
    if (!W.R) return;
    var pr = { g: 'rr', code: W.code, role: 'S' };
    if (W.role !== 'S') {
      // 빠진 뒤에는 모두가 아는 기록만 올린다. 늦게 깬 폰이 올린 수로 이미 지나간 차례가 바뀌지 않게
      pr = { g: 'rr', code: W.code, role: W.role, name: W.name, av: myAv(), pid: W.pid, ph: W.ph || '', left: W.left, fin: inGame() && !!view().end, ep: W.epoch, rec: W.lost[W.pid] || W.rec, seats: inGame() ? W.seats : null, lost: inGame() ? W.lost : null, old: absent(), rn: W.rn, max: W.max, lim: W.lim, diff: W.diff, seed: W.seed };
      if (W.role === 'A') { pr.ok = W.ok; pr.go = W.go; }
    }
    var js = JSON.stringify(pr);
    if (js !== W.last) { W.last = js; W.R.presence(JSON.parse(js)).catch(function () { W.last = ''; }); }
    if (W.role !== 'S') try { save(JSON.stringify({ code: W.code, role: W.role, made: W.made, rn: W.rn, ph: W.ph, max: W.max, lim: W.lim, diff: W.diff, seed: W.seed, name: W.name, pid: W.pid, hostPid: W.hostPid, epoch: W.epoch, go: W.go, ok: W.ok, seats: W.seats, seatsEp: W.seatsEp, rec: W.rec, cache: W.cache, lost: W.lost, gKey: W.gKey, gAt: W.gAt, pend: W.pend })); } catch (e) {}
  }
  function save(js) { if (js === saved) return; saved = js; sessionStorage.setItem('ssd-rr', js); }
  function readSession(key) { try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch (e) { return null; } }
  function saveSolo() {
    if (!W.solo) return;
    try { sessionStorage.setItem('ssd-rr-solo', JSON.stringify({ solo: 'ai', lim: W.lim, diff: W.diff, seed: W.seed, name: W.name, epoch: W.epoch, seats: W.seats, rec: W.rec, gKey: W.gKey, gAt: W.gAt, pend: W.pend })); } catch (e) {}
  }
  function restorePlay(s) {
    W.lim = okLim(s.lim); W.diff = okDiff(s.diff); W.seed = +s.seed || 1; W.epoch = +s.epoch || 0; W.rec = cleanRec(s.rec);
    W.name = typeof s.name === 'string' ? s.name.slice(0, 8) : ''; W.gKey = typeof s.gKey === 'string' ? s.gKey : ''; W.gAt = +s.gAt || 0;
    W.pend = s.pend && intIn(s.pend.t, 0, MAXT) && intIn(s.pend.n, 1, 3) ? { t: s.pend.t, n: s.pend.n } : null;
  }
  function restore(s) {
    restorePlay(s);
    W.made = !!s.made; W.rn = typeof s.rn === 'string' ? s.rn.slice(0, 14) : ''; W.ph = typeof s.ph === 'string' ? s.ph : ''; W.max = okMax(s.max);
    W.pid = typeof s.pid === 'string' ? s.pid : ''; W.hostPid = typeof s.hostPid === 'string' ? s.hostPid : ''; W.lockCode = s.code;
    W.go = typeof s.go === 'number' ? s.go : -1; W.ok = seatList(s.ok);
    W.seats = s.seats ? seatList(s.seats) : null; W.seatsEp = typeof s.seatsEp === 'number' ? s.seatsEp : -1;
    W.lost = lostIn(s.lost);
    Object.keys(obj(s.cache)).forEach(function (p) { var c = obj(s.cache[p]); W.cache[p] = { ep: +c.ep || 0, v: +c.v || 0, rec: cleanRec(c.rec), name: String(c.name || '').slice(0, 8), left: !!c.left }; });
  }
  function reset(ep) {
    W.epoch = ep; W.lost = {}; W.seats = null; W.seatsEp = -1; W.rec = newRec(); W.pend = null; clearSel();
    W.gKey = ''; W.gAt = 0; W.shown = -1; W.fast = false; W.note = ''; W.seed = newSeed();
  }
  // 판에 들어간다. 아직 아무도 두지 않았으면 처음부터 한 수씩, 진행 중이면 지금 모습부터 보여 준다
  function enter(seats) {
    W.seats = seats; W.seatsEp = W.epoch; W.showAt = Date.now();
    W.shown = seats.some(function (s) { return recOf(s.p).v > 0; }) ? -1 : 0;
    var d = view();
    tell(d.turn ? '진행 중인 판이에요' : d.mySeat < 0 ? '시작! 자리를 뽑았어요' : '시작! 내 자리는 ' + (d.mySeat + 1) + '번, 내 앞 약실은 ' + LET[mod(d.mySeat - d.rot)] + '예요');
  }
  function elapsed() { return W.gAt ? Date.now() - W.gAt : 0; }
  function msLeft() { return Math.max(0, turnMs() - elapsed()); }
  function leftFrac() { return msLeft() / turnMs(); }

  function sync() {
    var d = view(), k = '';
    if (d.phase === 'connecting' || d.phase === 'wait') return d;
    // 크레딧이 없어 넘어가는 사람에게도 시계를 켠다. 시계가 안 가면 바닥난 것이 드러난다
    if (d.phase === 'play' && (d.mover >= 0 || (d.next === 'pass' && d.seat !== d.eye && isHuman(d, d.seat)))) k = 't' + W.epoch + '-' + d.turn;
    if (k === W.gKey) return d;
    W.gKey = k; W.gAt = k ? Date.now() : 0; clearSel();
    if (W.pend && W.pend.t !== d.turn) W.pend = null;
    if (root.SSDUX) root.SSDUX.setTurnAlert(!!d.mine, '러시안 룰렛 · 내 차례!', !W.solo && d.mine ? ('rr:' + W.code + ':' + W.gKey) : '');
    return d;
  }
  function commit() { pump(); sync(); push(); saveSolo(); render(); }
  function submit(d, a) {
    if (!d.mine || !okAct(a, d.cr[d.seat])) return;
    W.rec.m[d.turn] = a; W.pend = null; W.showAt = Date.now(); clearSel(); bump(); commit();
  }

  // 남이 알려 준 이탈을 받아들인다
  function learnLeft(ps) {
    var S = root.SSDRoom.seats, was = Object.assign({}, W.lost);
    // 승패가 정해진 뒤에(격발 중에도) 나간 사람(fin)은 빠진 것이 아니다.
    S.learn(W, ps.map(function (q) { return q.left && q.fin ? Object.assign({}, q, { left: false }) : q; }), cleanRec);
    // 알려 준 사람보다 내가 더 늦게까지 들었으면 내가 아는 기록으로 모두를 맞춘다
    if (W.role !== 'S') Object.keys(W.lost).forEach(function (p) { if (!was[p] && p !== W.pid) S.lose(W, p, recOf(p)); });
  }
  // 새로고침했거나 늦게 들어와 자리에 앉은 사람의 소식을 처음 들었다: 지금까지 둔 것을 건너뛰고 지금 판을 보여 준다
  function catchUp() {
    if (!W.seats.some(function (s) { return (W.lost[s.p] || recOf(s.p)).v > 0; })) return;
    W.shown = -1;
    var d = view(), e = d.vis[d.vis.length - 1];
    if (e) W.note = d.phase === 'end' ? '실탄은 ' + bulletNames(d) + '에 있었어요' : stepText(d, e);
  }

  function tick() {
    if (!on() || !W.R || W.left) return;
    var ps = peersNow(), host = null, best = null, met = [];
    root.SSDRoom.seats.hear(W, ps);
    ps.forEach(function (q) {
      if (q.role === 'S' || typeof q.pid !== 'string' || !q.pid || q.pid === W.pid) return;
      if (!W.met[q.pid]) { W.met[q.pid] = 1; met.push(q.pid); }
      var c = W.cache[q.pid], ep = +q.ep || 0, r = cleanRec(q.rec);
      if (!c || ep > c.ep || (ep === c.ep && r.v >= c.v)) W.cache[q.pid] = { ep: ep, v: r.v, rec: r, name: String(q.name || '').slice(0, 8), left: !!(q.left || (c && c.left && c.ep === ep)) };
      else if (q.left) c.left = true;
      var old = lostIn(q.old);
      Object.keys(old).slice(0, N).forEach(function (p) {
        var c = W.cache[p], same = c && c.ep === ep;
        if (p !== W.pid && (!c || ep > c.ep || (same && old[p].v > c.v))) W.cache[p] = { ep: ep, v: old[p].v, rec: old[p], name: c ? c.name : '', left: !!(same && c.left) };
      });
      if (q.role === 'A' && (!W.hostPid || W.hostPid === q.pid) && (!host || ep >= (+host.ep || 0))) host = q;
      if (q.seats && (!best || ep > (+best.ep || 0))) best = q;
    });
    if (W.role === 'A') {
      if (W.go !== W.epoch) {
        var ok = W.ok.filter(function (s, i) { return i === 0 || !(W.cache[s.p] && W.cache[s.p].left) && awayFor(s.p) < AWAY_MS; });
        ps.forEach(function (q) {
          if (q.role !== 'B' || typeof q.pid !== 'string' || !q.pid || q.left || (W.ph && q.ph !== W.ph)) return;
          var at = -1; ok.forEach(function (s, i) { if (s.p === q.pid) at = i; });
          var qav = typeof q.av === 'string' ? q.av.slice(0, 6) : '';
          if (at >= 0) { ok[at].n = String(q.name || '').slice(0, 8); if (qav) ok[at].a = qav; }
          else if (ok.length < W.max && (+q.ep || 0) <= W.epoch) ok.push({ p: q.pid.slice(0, 16), n: String(q.name || '').slice(0, 8), a: qav });
        });
        if (ok.length && ok[0].p === W.pid) ok[0].a = myAv();
        W.ok = ok;
      }
    } else if (W.role === 'B') {
      if (host) {
        W.hostQ = host; W.hostPid = host.pid;
        if (typeof host.rn === 'string') W.rn = host.rn.slice(0, 14);
        var hep = +host.ep || 0;
        if (hep > W.epoch) { reset(hep); A.say('새 게임을 준비해요'); }
        if (hep === W.epoch) { W.max = okMax(host.max); W.lim = okLim(host.lim); W.diff = okDiff(host.diff); W.seed = +host.seed || 1; }
        if (host.left && !inGame()) { gone('방장이 나가서 방이 사라졌어요'); return; }
        var hs = seatList(host.seats);
        if (host.go === hep && hep === W.epoch && !inGame() && hs.some(function (s) { return s.p === W.pid; })) enter(hs);
      } else if (W.hostQ && !inGame() && W.cache[W.hostPid] && W.cache[W.hostPid].left) { gone('방장이 나가서 방이 사라졌어요'); return; }
    } else {
      var src = host || best;
      if (src) {
        var ep = +src.ep || 0;
        if (host) { W.hostQ = host; W.hostPid = host.pid; if (typeof host.rn === 'string') W.rn = host.rn.slice(0, 14); }
        if (ep >= W.epoch) {
          if (ep !== W.epoch) W.lost = {};
          W.epoch = ep; W.max = okMax(src.max); W.lim = okLim(src.lim); W.diff = okDiff(src.diff); W.seed = +src.seed || 1;
          var ss = host && host.go !== ep ? [] : seatList(src.seats);
          if (ss.length < 2) { W.seats = null; W.seatsEp = -1; } else if (!inGame()) enter(ss);
        }
      }
    }
    var dv = inGame() ? view() : null;
    if (dv && (dv.phase !== 'end' || dv.dim)) learnLeft(ps);
    if (dv && met.some(function (p) { return root.SSDRoom.seats.at(W, p) >= 0; })) catchUp();
    commit();
  }
  function gone(why) { leave().then(function () { A.showList(); A.say(why, 'bad'); }); }

  setInterval(function () {
    if (!on() || W.left || paused()) return;
    if (W.R) root.SSDRoom.seats.hear(W, peersNow());
    if (W.R && W.role === 'B' && !inGame()) {
      // 방장이 나갔거나 3분 넘게 안 보이면 방이 없어진 것이다
      var bye = !W.hostPid ? (W.R.clock() > AWAY_MS ? '방을 찾지 못했어요. 방장이 나갔을 수 있어요' : '')
        : awayFor(W.hostPid) > AWAY_MS ? '방장이 나가서 방이 사라졌어요' : '';
      if (bye) { gone(bye); return; }
    }
    if (!playing()) return;
    if (pump()) commit();
    var d = view();
    // 게임 중에 3분 넘게 소식이 없는 사람은 이번 판에서 빼고, 그 자리는 AI가 이어받는다
    if (W.R && W.role !== 'S' && d.phase !== 'end' && root.SSDRoom.seats.expire(W, AWAY_MS, recOf)) { commit(); return; }
    if (W.R && root.SSDRoom.seats.dim(W, AWAY_MS)) { commit(); return; }
    if (d.phase !== 'end') A.setGauge('rrGauge', leftFrac(), msLeft());
    if (d.mine && W.gAt && elapsed() >= turnMs()) {
      submit(d, W.pend ? ['t', W.pend.n, aiSwap(d, d.seat)] : aiMove(d, d.seat, 'easy'));
      tell('시간이 끝나 컴퓨터가 대신 골랐어요. ' + W.note); render();
    }
  }, 200);

  /* ---------- 들어가기·나가기 ---------- */
  function bodyOn(watch) { var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link', 'word', 'poker'); b.add('roulette'); b.toggle('watch', watch); }
  async function start(role, code, opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (W.R || W.status || W.solo) await leave();
    if (opt.restore) restore(opt.restore);
    else {
      W.made = !!opt.made; W.rn = opt.rn || ''; W.ph = opt.ph || '';
      if (opt.made) { W.max = okMax(opt.max); W.lim = okLim(opt.lim); W.diff = okDiff(opt.diff); W.seed = newSeed(); }
    }
    A.setMode('roulette'); W.role = role; W.code = code; bodyOn(role === 'S');
    if (W.lockCode !== code) { W.hostPid = ''; W.lockCode = code; }
    if (!W.pid) W.pid = A.newCode() + A.newCode() + A.newCode();
    if (!W.name) W.name = A.myName();
    if (role === 'A' && !W.ok.length) W.ok = [{ p: W.pid, n: W.name, a: myAv() }];
    if (!(role === 'A' && W.made)) try { history.replaceState(null, '', '#' + (role === 'S' ? 'e-' : 'd-') + code); } catch (e) {}
    W.R = null; W.status = 'connecting';
    render();
    var room = await A.getRoom(), R = null;
    if (!room) { W.status = 'noroom'; render(); return; }
    try { R = await room.join('ssd-' + code); } catch (e) { W.status = 'noroom'; render(); return; }
    if (!on() || W.code !== code || W.status !== 'connecting') { try { R.leave(); } catch (e) {} return; }
    W.R = R; W.status = ''; W.last = '';
    W.unsub = R.onPeers(tick);
    push(); tick();
  }
  async function startSolo(opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (W.R || W.status || W.solo) await leave();
    W.solo = true; W.role = 'A'; W.pid = 'me'; W.name = A.myName() || '나';
    W.lim = okLim(opt.lim); W.diff = okDiff(opt.diff); W.seed = newSeed(); W.go = W.epoch;
    A.setMode('roulette'); bodyOn(false);
    enter([{ p: 'me', n: W.name, a: myAv() }]);
    commit();
  }
  async function leave() {
    if (A && A.showResult) A.showResult(null);
    if (W.R && W.role !== 'S') { W.left = true; push(); await new Promise(function (r) { setTimeout(r, 300); }); }
    try { if (W.unsub) W.unsub(); } catch (e) {}
    try { if (W.R) await W.R.leave(); } catch (e) {}
    W = fresh(); saved = '';
    document.body.classList.remove('watch', 'roulette');
    try { sessionStorage.removeItem('ssd-rr'); sessionStorage.removeItem('ssd-rr-solo'); } catch (e) {}
    if (/^#[de]-/.test(location.hash || '')) try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
  }
  function joinUrl() { return location.href.split('#')[0] + '#d-' + W.code + (W.ph ? '-' + W.ph : ''); }

  /* ---------- 그리기 ---------- */
  function range(r) { return r[0] === r[1] ? '' + r[0] : r[0] + '~' + r[1]; }
  function tableHtml(d) {
    var base = Math.max(0, d.mySeat), last = d.vis[d.vis.length - 1] || {}, a = last.a, kn = known(d.vis), cr = credits(d.vis);
    var fx = Date.now() - W.stepAt < 900, spin = fx && !d.fired && a && a[0] === 'r' ? a[1] * 60 : 0, order = shots(d).slice(0, d.fired);
    var pick = d.mine && W.opt >= 0 && (W.pend || W.kind === 'o' || W.kind === 'h') ? W.opt : -1;
    function near(c, k) { return c === k || c === mod(k + 1); }
    var cells = [0, 1, 2, 3, 4, 5].map(function (c) {
      var open = c < d.fired, q = kn[c], b = open ? d.b[c] : q ? q.b : -1, old = !open && q && q.n ? q.n : 0, s = mod(d.rot + c);
      var cls = (b < 0 ? '' : b ? ' rrhit' : ' rremp') + (old ? ' rrold' : '') + (c ? '' : ' rrmuz') + (pick >= 0 && near(c, pick) ? ' rrpick' : '')
        + (d.phase === 'play' ? (last.res && near(c, a[1]) ? ' rrhot' : '') : d.phase === 'fire' && d.fired === c + 1 ? ' rrhot' : '');
      return '<div class="rrc' + cls + '" style="--a:' + mod(s - base) * 60 + 'deg" role="img" aria-label="약실 ' + LET[c] + ', ' + (s + 1) + '번 자리 앞, ' + (b < 0 ? '모름' : word(b)) + (old ? ', 본 뒤에 남의 비공개 행동 ' + old + '번' : '') + '"><b>' + LET[c] + '</b><span>' + (b < 0 ? '?' : word(b)) + '</span>' + (old ? '<em>' + old + '</em>' : '') + '</div>';
    }).join('');
    var plates = [0, 1, 2, 3, 4, 5].map(function (s) {
      var p = person(d, s), i = d.who[s], out = i < d.n && d.left[i], shot = order.filter(function (o) { return o.s === s; })[0], text, cls;
      cls = ' rrs' + mod(s - base) + (s === d.mySeat ? ' rrme' : '') + (d.phase === 'play' && s === d.seat ? ' rrnow' : '') + (out ? ' rrgone' : '') + (shot ? (shot.hit ? ' rrdead' : ' rrlive') : '');
      text = shot ? (shot.hit ? '탈락' : '생존') : isHuman(d, s) && i !== d.me && isAway(W.seats[i].p) ? '연결 끊김' : '◆' + range(cr[s]);
      return '<div class="rrs' + cls + '" role="img" aria-label="' + (s + 1) + '번 자리 ' + A.esc(p.n) + (s === d.mySeat ? ' (나)' : '') + (out ? ', 나가서 AI가 이어받음' : '') + ', ' + (shot ? text : '남은 크레딧 ' + range(cr[s])) + '"><i>' + (s + 1) + '</i>' + avTag(p.a, p.n, 'xs') + '<span class="rrnm"><b>' + (out ? '나감·' : '') + A.esc(p.n) + '</b><small>' + text + '</small></span></div>';
    }).join('');
    return '<div class="rrtable' + (fx ? ' rrfx' : '') + (spin ? ' rrspin' : '') + '" style="--d:' + spin + 'deg"><i class="rrgun" style="--a:' + mod(d.rot - base) * 60 + 'deg"></i><span class="rrhub" aria-hidden="true">총구</span>' + cells + plates + '</div>';
  }
  function chips(list) {
    return list.map(function (x) { return '<button type="button" class="rropt' + (x.v === W.opt ? ' rron' : '') + (x.my ? ' rrmine' : '') + '" data-rr="opt" data-v="' + x.v + '" aria-pressed="' + (x.v === W.opt) + '"' + (x.say ? ' aria-label="' + x.say + '"' : '') + (x.off ? ' disabled' : '') + '>' + x.t + '</button>'; }).join('');
  }
  function panelHtml(d) {
    var c = d.eye >= 0 ? d.cr[d.eye] : 0, ch = mod(d.mySeat - d.rot), pend = d.mine && W.pend, k = pend ? 'x' : d.mine ? W.kind : '', acts, opts, go, o = W.opt;
    if (d.phase === 'end') return '';
    acts = pend ? '<p class="rrhint">적립금 6이 찼어요! 맞바꿀 이웃한 두 칸을 고르세요</p>'
      : [['o', '공개 조사', '1', 1], ['h', '비공개 조사', '2', 2], ['r', '회전', '3·4', 3], ['t', '조작', '1~3', 1]].map(function (x) {
        return '<button type="button" class="rract' + (k === x[0] ? ' rron' : '') + '" data-rr="kind" data-k="' + x[0] + '" aria-pressed="' + (k === x[0]) + '"' + (!d.mine || c < x[3] ? ' disabled' : '') + '><b>' + x[1] + '</b><small>◆ ' + x[2] + '</small></button>';
      }).join('');
    if (k === 'o' || k === 'h' || k === 'x') opts = chips([0, 1, 2, 3, 4, 5].map(function (v) { var my = v === ch || mod(v + 1) === ch; return { v: v, t: pairName(v), my: my, say: my ? pairName(v) + ', 내 앞 칸이 들어 있음' : '' }; }));
    else if (k === 'r') opts = chips([1, 2].map(function (v) { return { v: v, t: v + '칸 <small>◆ ' + (v + 2) + ' · 내 앞이 ' + LET[mod(ch - v)] + '</small>', off: c < v + 2 }; }));
    else if (k === 't') opts = chips([1, 2, 3].map(function (v) { return { v: v, t: v + '개', say: '크레딧 ' + v + '개', off: c < v }; }));
    else if (d.mine) opts = '<p class="rrhint">내 차례예요. 할 행동을 고르세요</p>';
    else opts = '<p class="rrhint">' + (d.phase === 'fire' ? '격발 중' : A.esc(nameOf(d, d.seat)) + (isHuman(d, d.seat) && isAway(W.seats[d.who[d.seat]].p) ? ' 연결 끊김. 3분 뒤 AI가 이어받아요' : ' 차례')) + '</p><button type="button" class="rropt rrfast' + (W.fast ? ' rron' : '') + '" data-rr="fast" aria-pressed="' + W.fast + '">빨리 보기</button>';
    go = !d.mine ? (d.eye < 0 ? '구경하고 있어요' : d.phase === 'fire' ? '격발 결과를 기다려요' : c ? '내 차례를 기다려요' : '크레딧을 모두 썼어요')
      : o < 0 || !k ? (k === 'x' || k === 'o' || k === 'h' ? '이웃한 두 칸을 고르세요' : k === 'r' ? '몇 칸 돌릴지 고르세요' : k === 't' ? '넣을 크레딧을 고르세요' : '행동을 고르세요')
      : k === 'x' ? pairName(o) + ' 맞바꾸기' : k === 'o' ? pairName(o) + ' 공개 조사하기' : k === 'h' ? pairName(o) + ' 비공개 조사하기' : k === 'r' ? '총을 ' + o + '칸 돌리기' : '크레딧 ' + o + '개 넣기';
    return '<div class="rrpanel' + (d.mine ? ' rrturn' : '') + '"><div class="rracts">' + acts + '</div><div class="rropts">' + opts + '</div><button type="button" class="go rrgo" data-rr="ok"' + (d.mine && k && o >= 0 ? '' : ' disabled') + '>' + go + '</button></div>';
  }
  function cellHtml(d, e) {
    var a = e.a, k, sec = d.phase === 'end' && e.s !== d.mySeat && (!a || a[0] === 'h' || a[0] === 't');
    if (e.hid) return '비공개';
    if (!a) return sec ? '<b class="rrsec">패스</b>' : '<b>패스</b>';
    k = a[1];
    return (sec ? '<b class="rrsec">' : '<b>') + (e.res ? (a[0] === 'o' ? '공개 ' : '몰래 ') + LET[k] + LET[mod(k + 1)] + '</b>' + (e.res[0] ? '실탄' : '빈칸') + '<br>' + (e.res[1] ? '실탄' : '빈칸')
      : a[0] === 'r' ? '회전</b>' + k + '칸' : '조작 ' + k + '</b>' + (e.got ? LET[e.k] + LET[mod(e.k + 1)] + ' 교체' : '쌓음'));
  }
  function logHtml(d) {
    var rows = '', r, cells;
    for (r = Math.ceil(d.vis.length / N) - 1; r >= 0; r--) {
      cells = ['', '', '', '', '', ''];
      d.vis.slice(r * N, r * N + N).forEach(function (e) { cells[e.s] = cellHtml(d, e); });
      rows += '<tr><th scope="row">' + (r + 1) + '</th>' + cells.map(function (x, s) { return '<td' + (s === d.mySeat ? ' class="rrmy"' : '') + '>' + x + '</td>'; }).join('') + '</tr>';
    }
    return '<div class="rrlog" tabindex="0" role="region" aria-label="행동 기록"><div class="rrlh"><b>기록</b><span>' + (d.phase === 'end' ? '파란 글씨는 숨겨졌던 행동이에요' : '비공개 조사·조작·패스는 모두 비공개로 보여요') + '</span></div><table><thead><tr><th scope="col">R</th>'
      + [1, 2, 3, 4, 5, 6].map(function (s) { return '<th scope="col"' + (s - 1 === d.mySeat ? ' class="rrmy"' : '') + '>' + s + '번</th>'; }).join('') + '</tr></thead><tbody>' + (rows || '<tr><td colspan="7">아직 아무도 두지 않았어요</td></tr>') + '</tbody></table></div>';
  }

  function render() {
    if (!on()) return;
    var d = view(), e = A.esc, S = W.role === 'S', who = '', board = '', ctrl = '', info, topG = null, sig;
    if (A.showResult && (S || d.phase !== 'end')) A.showResult(null);
    info = W.solo ? '러시안 룰렛 AI 대전 (' + DIFF[W.diff] + ') · 차례 ' + W.lim + '초' : (S ? '관전 화면' : '러시안 룰렛') + ' · ' + (W.rn || '방 ' + W.code) + (S ? '' : ' · ' + W.name);
    var back = S ? '<button type="button" class="ghost" data-act="home">게임하러 가기</button>' : '';
    if (d.phase === 'noroom') board = '<div class="curtain"><p>지금은 연결할 수 없어요</p><small>인터넷 연결을 확인하고 처음으로 돌아가 다시 시도해 주세요.</small></div>';
    else if (d.phase === 'full') board = '<div class="curtain"><p>' + (d.pw ? '비밀번호가 필요한 방이에요</p><small>목록에서 이 방을 고르면 비밀번호를 넣을 수 있어요. 구경은 비밀번호 없이 할 수 있어요.' : '이 방은 지금 들어갈 수 없어요</p><small>자리가 다 찼거나 게임이 이미 시작됐어요. 관전 화면으로 구경할 수 있어요.') + '</small><button type="button" class="go" data-rr="towatch">관전 화면 보기</button><button type="button" class="ghost" data-rr="tolist">목록으로</button></div>';
    else if (d.phase === 'wait' && W.role === 'B') board = '<div class="curtain"><p>방장을 기다리는 중…</p><small>방장이 다른 앱을 보고 있으면 조금 걸려요. 3분 동안 소식이 없으면 목록으로 돌아가요.</small><button type="button" class="ghost" data-rr="tolist">목록으로</button></div>';
    else if (d.phase === 'connecting' || d.phase === 'wait') board = '<div class="curtain"><p>' + (S ? '방 ' + e(W.code) + ' 관전 준비 중' : '방 ' + e(W.code) + '에 들어가는 중') + '</p><small>' + (W.R ? (S ? '선수들이 들어오면 여기에 보여요' : '잠시만 기다려 주세요') : '연결 중…') + '</small></div>';
    else if (d.phase === 'lobby') {
      var hostPid = W.role === 'A' ? W.pid : W.hostPid, n = d.list.length;
      board = '<div class="curtain"><p class="invite">' + (W.role === 'A' ? '러시안 룰렛 방을 만들었어요' : '러시안 룰렛 방') + '</p><div class="code" data-code="' + e(W.code) + '">' + e(W.rn || W.code) + '</div><div class="pl" id="rrPl">'
        + d.list.map(function (s) { return '<span class="pn' + (s.p === W.pid && !S ? ' me' : '') + '">' + avTag(s.a, s.n, 'sm') + e(s.n) + (s.p === hostPid ? ' (방장)' : '') + '</span>'; }).join('') + '</div>'
        + '<small>' + n + '/' + W.max + '명 · 차례 ' + W.lim + '초 · 빈자리에는 AI(' + DIFF[W.diff] + ')가 앉아요. ' + (W.role === 'A' ? (n >= 2 ? '시작을 누르면 모두 함께 시작해요.' : (W.ph ? '비밀번호 방 · ' : '') + '대기방 목록에 올라갔어요. 한 명 더 들어오면 시작할 수 있어요.') : '방장이 시작을 누르면 시작해요.') + '</small>'
        + (W.role === 'A' ? '<button type="button" class="go" data-rr="go"' + (n >= 2 ? '' : ' disabled') + '>시작</button><button type="button" class="ghost" data-rr="copy">초대 링크 보내기</button>' : '') + '</div>';
    }
    // 같은 내용이면 다시 그리지 않는다. 다시 그리면 누르던 단추가 바뀌어 헛눌리고, 도는 움직임이 처음부터 다시 나온다
    if (board) {
      sig = board + back + info;
      if (sig !== W.sig || !document.querySelector('.curtain')) { W.sig = sig; A.paint('', board, back, info, false, {}); }
      return;
    }

    var end = d.phase === 'end', again = end && (W.solo || (W.role === 'A' && W.made)), round = Math.min(Math.floor(d.turn / N) + 1, START);
    who = '<span class="rrtop">' + (end ? '실탄은 <b>' + bulletNames(d) + '</b>에 있었어요'
      : '<span><b>' + round + '</b>라운드</span>' + (d.eye < 0 ? '<span>' + (S ? '관전' : '이번 판에서 빠졌어요') + '</span>' : '<span>내 앞 약실 <b>' + LET[mod(d.eye - d.rot)] + '</b></span><span>내 크레딧 <b>' + d.cr[d.eye] + '</b></span>')) + '</span>';
    board = '<div class="rrlayout"><div class="rrleft">' + tableHtml(d) + '<p class="rrsay">' + e(W.note || (d.vis.length ? stepText(d, d.vis[d.vis.length - 1]) : '')) + '</p></div><div class="rrright">' + panelHtml(d) + logHtml(d) + '</div></div>';
    ctrl = (end && !S ? '<button type="button" class="go" data-rr="res">결과 보기</button>' : '') + (again ? '<button type="button" class="ghost" data-rr="again">새 게임</button>' : '') + (S ? back : '<button type="button" class="ghost" data-rr="home">그만하기</button>');
    if (!end) topG = { id: 'rrGauge', clock: W.gKey || null, f: leftFrac(), ms: msLeft(), label: d.phase === 'fire' ? '격발' : d.mine ? '내 차례 남은 시간' : '차례 남은 시간' };
    sig = [who, board, ctrl, info, W.gKey, end].join('|');
    if (sig !== W.sig || !document.querySelector('.rrlayout')) {
      W.sig = sig;
      // 새로 그려도 키보드 초점은 누르던 단추에 남긴다
      var f = document.activeElement, fd = f && f.dataset, at = fd && fd.rr ? '[data-rr="' + fd.rr + '"]' + (fd.k ? '[data-k="' + fd.k + '"]' : '') + (fd.v ? '[data-v="' + fd.v + '"]' : '') : '';
      A.paint(who, board, ctrl, info, false, {}, topG);
      f = at && document.querySelector(at); if (f) f.focus({ preventScroll: true });
    }
    if (topG) A.setGauge('rrGauge', leftFrac(), msLeft());
    if (A.showResult && end && !S) showEnd(d, again);
  }
  function showEnd(d, again) {
    var e = A.esc, out = function (s) { var i = d.who[s]; return i < d.n && d.left[i]; };
    var list = shots(d).map(function (o) { return { s: o.s, hit: o.hit, out: out(o.s) }; }).sort(function (x, y) { return (x.out ? 2 : x.hit ? 1 : 0) - (y.out ? 2 : y.hit ? 1 : 0) || x.s - y.s; });
    var word3 = function (x) { return x.out ? '나감' : x.hit ? '탈락' : '생존'; }, my = list.filter(function (x) { return x.s === d.mySeat; })[0], live = my && !my.hit && !my.out, acts = [];
    if (again) acts.push({ label: '다음 게임 진행', cls: 'go', onClick: function () { act('again'); } });
    acts.push({ label: '레벨 · 옵션 변경', cls: 'new', onClick: function () { if (A.openMake) A.openMake({ kind: 'roulette', rrMode: W.solo ? 'ai' : 'online', diff: W.diff, rrLim: W.lim, max: W.max }); } });
    acts.push({ label: '대기실로 이동', cls: 'ghost', onClick: function () { leave().then(function () { A.showList(); }); } });
    A.showResult({
      key: 'rrend-' + (W.code || 'solo') + '-' + W.epoch + '-' + W.seed,
      title: !my ? '격발 끝' : my.out ? '게임 끝 (중간에 빠졌어요)' : live ? '살아남았어요!' : '탈락했어요',
      sub: '실탄은 ' + bulletNames(d) + '에 있었어요 · 여섯 자리 가운데 네 자리가 살았어요',
      list: '<ol>' + list.map(function (x) { return '<li class="' + (x.s === d.mySeat ? 'me' : '') + '"><b>' + word3(x) + '</b><span>' + avTag(person(d, x.s).a, person(d, x.s).n, 'xs') + ' ' + e(nameOf(d, x.s)) + '</span><em>크레딧 ' + d.cr[x.s] + '</em></li>'; }).join('') + '</ol>',
      stat: my ? { game: 'roulette', outcome: live ? 'win' : 'lose', diff: W.solo ? W.diff : '' } : null,
      shareText: '악마들의 계획 · 러시안 룰렛' + (W.solo ? ' (AI ' + DIFF[W.diff] + ')' : '') + '\n' + (my ? '나는 ' + word3(my) + ' · ' : '') + '실탄은 ' + bulletNames(d) + '에 있었어요',
      actions: acts
    });
  }

  /* ---------- 누르기 ---------- */
  function act(a, el) {
    var d = view(), list = function () { leave().then(function () { A.showList(); }); };
    if (a === 'copy') { root.SSDUX.inviteFriend('러시안 룰렛', joinUrl(), A.say); return; }
    if (a === 'towatch') { start('S', W.code); return; }
    if (a === 'home' || a === 'tolist') {
      if (A.confirmNav && W.role !== 'S' && (d.phase === 'play' || d.phase === 'fire')) A.confirmNav('게임을 그만할까요?', d.phase === 'fire' ? '곧 결과가 나와요. 지금 나가면 결과를 볼 수 없어요.' : W.solo ? '지금 그만하면 진행 중인 러시안 룰렛 게임이 종료돼요.' : '지금 나가면 이번 판에서 빠지고, 내 자리는 AI가 이어받아요.', '그만하기', list);
      else list();
      return;
    }
    if (a === 'res') { if (A.reopenResult) A.reopenResult(); return; }
    if (a === 'fast') { W.fast = !W.fast; sfx('tap'); render(); return; }
    if (a === 'go') {
      if (W.role !== 'A' || d.phase !== 'lobby') return;
      var seats = W.ok.filter(function (s) { return s.p === W.pid || !isAway(s.p); });
      if (seats.length < 2) { A.say('두 명 이상 있어야 시작할 수 있어요', 'bad'); return; }
      W.ok = seats; W.go = W.epoch; W.lost = {}; W.rec = newRec(); enter(seatList(seats)); commit(); return;
    }
    if (a === 'again') {
      if (d.phase !== 'end' || W.role !== 'A') return;
      if (W.solo) { startSolo({ diff: W.diff, lim: W.lim }); return; }
      var keep = W.seats.filter(function (s) { return s.p === W.pid || (!isAway(s.p) && !W.lost[s.p] && !(W.cache[s.p] && W.cache[s.p].left)); });
      reset(W.epoch + 1); W.go = -1; W.ok = keep;
      A.say('새 게임을 준비해요'); commit(); return;
    }
    if (!d.mine) return;
    if (a === 'kind' && !W.pend) { W.kind = W.kind === el.dataset.k ? '' : el.dataset.k; W.opt = -1; sfx('tap'); render(); return; }
    if (a === 'opt') { W.opt = +el.dataset.v; sfx('tap'); render(); return; }
    if (a !== 'ok' || W.opt < 0 || !(W.pend || (W.kind && okAct([W.kind, W.opt], d.cr[d.seat])))) return;
    if (W.pend) { submit(d, ['t', W.pend.n, W.opt]); return; }
    if (W.kind === 't' && d.pool + W.opt >= FULL) {
      // 넣은 양을 먼저 못 박고 저장한다. 6이 찬 것을 보고 다른 행동으로 바꿀 수 없다
      W.pend = { t: d.turn, n: W.opt }; clearSel(); sfx('card'); tell('적립금 6이 찼어요! 맞바꿀 두 칸을 고르세요', 'win'); commit(); return;
    }
    submit(d, [W.kind, W.opt]);
  }
  document.addEventListener('click', function (e) {
    if (!on() || !e.target.closest) return;
    var b = e.target.closest('[data-rr]');
    if (b && !b.disabled) act(b.dataset.rr, b);
  });
  document.addEventListener('keydown', function (e) {
    if (!on() || e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || (e.target && e.target.tagName === 'INPUT') || (document.activeElement && document.activeElement.tagName === 'BUTTON')) return;
    if (view().mine) { e.preventDefault(); act('ok'); }
  });

  /* 판은 둥글게 놓는다: 내 자리가 아래, 시계 방향으로 자리 번호가 커진다. 크기는 모두 판 폭(cqw)에 맞춘다 */
  var CSS = 'body.roulette .pad,body.roulette .set{display:none}'
    + 'body.roulette:has(.rrlayout) .msg{position:absolute;width:1px;height:1px;min-height:0;margin:0;overflow:hidden;clip-path:inset(50%)}'
    + '.rrtop{display:inline-flex;flex-wrap:wrap;justify-content:center;gap:2px 16px;font-weight:600;color:var(--sub)}.rrtop b{color:var(--ink);font-variant-numeric:tabular-nums}'
    + 'body.roulette .who{min-height:26px}'
    + '.rrlayout,.rrleft,.rrright{display:grid;gap:10px;grid-template-columns:minmax(0,1fr)}'
    + '.rrtable{position:relative;container-type:inline-size;width:clamp(270px,calc((100dvh - var(--rrsp,250px))*1.3),100%);aspect-ratio:1.3;margin:0 auto}'
    + '.rrc,.rrs,.rrgun,.rrhub{position:absolute;left:50%;top:50%}'
    + '.rrc{width:12.8cqw;height:12.8cqw;margin:-6.4cqw 0 0 -6.4cqw;border-radius:50%;display:grid;place-content:center;justify-items:center;line-height:1.12;background:var(--panel2);border:2px solid #636366;color:var(--sub);transform:rotate(var(--a)) translateY(17.6cqw) rotate(calc(-1*var(--a)))}'
    + '.rrc b{font-size:clamp(13px,4cqw,24px);color:var(--ink)}.rrc span{font-size:clamp(10.5px,2.9cqw,16px);font-weight:600}'
    + '.rrc em{position:absolute;right:-4px;top:-5px;min-width:17px;height:17px;padding:0 3px;border-radius:9px;background:#636366;color:#fff;font:700 10.5px/17px var(--font);text-align:center}'
    + '.rrmuz{border-color:var(--accent-text)}.rremp{background:#12351d;border-color:var(--g);color:#8ee6a6}.rrhit{background:#4a1513;border-color:var(--r);color:#ffaaa3}.rrold{border-style:dashed}'
    + '.rrhot{box-shadow:0 0 0 3px rgba(255,255,255,.28)}.rrpick{box-shadow:0 0 0 3px var(--accent-text)}'
    + '.rrhub{width:9.6cqw;height:9.6cqw;margin:-4.8cqw 0 0 -4.8cqw;border-radius:50%;display:grid;place-items:center;background:#141416;border:1px solid var(--line);color:var(--accent-text);font:700 clamp(10.5px,2.8cqw,15px)/1 var(--font)}'
    + '.rrgun{width:0;height:0;transform:rotate(var(--a))}.rrgun::before{content:"";position:absolute;left:-2.4cqw;top:5.4cqw;border:2.4cqw solid transparent;border-top:4.4cqw solid var(--accent-text);border-bottom:0}'
    + '.rrs{width:27.6cqw;height:max(36px,11.8cqw);margin:min(-18px,-5.9cqw) 0 0 -13.8cqw;display:flex;align-items:center;gap:5px;padding:2px 5px 2px 7px;border-radius:11px;background:#262628;border:1px solid var(--line);font-size:clamp(11px,3.3cqw,16px);line-height:1.25}'
    + '.rrs>i{position:absolute;left:5px;top:-8px;min-width:17px;height:16px;padding:0 4px;border-radius:8px;background:#48484a;color:#fff;font:700 10.5px/16px var(--font);text-align:center}'
    + '.rrnm{display:grid;text-align:left}.rrnm b{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.rrnm small{color:var(--sub);font-size:.96em;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}'
    + '.rrs0{transform:translateY(32cqw)}.rrs3{transform:translateY(-32cqw)}.rrs1{transform:translate(-36.1cqw,16.6cqw)}.rrs2{transform:translate(-36.1cqw,-16.6cqw)}.rrs4{transform:translate(36.1cqw,-16.6cqw)}.rrs5{transform:translate(36.1cqw,16.6cqw)}'
    + '.rrme{background:#10294a;border-color:var(--accent)}.rrme>i{background:var(--accent-fill)}.rrnow{box-shadow:0 0 0 2px var(--accent-text)}.rrgone{opacity:.72}'
    + '.rrlive{border-color:var(--g)}.rrlive small{color:#8ee6a6}.rrdead{border-color:var(--r);background:#3a1413}.rrdead small{color:#ffaaa3}'
    + '@keyframes rrturn{from{transform:rotate(calc(var(--a) - var(--d))) translateY(17.6cqw) rotate(calc(var(--d) - var(--a)))}}@keyframes rraim{from{transform:rotate(calc(var(--a) - var(--d)))}}@keyframes rrpop{0%{filter:brightness(2.1)}100%{filter:none}}'
    + '.rrspin .rrc{animation:rrturn .7s ease-in-out}.rrspin .rrgun{animation:rraim .7s ease-in-out}.rrfx:not(.rrspin) .rrhot{animation:rrpop .7s ease-out}'
    + '.rrsay{margin:0;min-height:44px;display:grid;place-items:center;padding:4px 10px;border-radius:10px;background:rgba(120,120,128,.16);font-size:14px;line-height:1.35;text-align:center;word-break:keep-all}'
    + '.rrpanel{container-type:inline-size;display:grid;gap:6px;padding:8px;border-radius:14px;background:#232325;border:1px solid var(--line)}.rrturn{border-color:var(--accent)}'
    + '.rracts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;min-height:46px}.rropts{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:5px;min-height:42px}'
    + '.rract,.rropt{border-radius:10px;border:.5px solid rgba(255,255,255,.12);background:rgba(120,120,128,.24);color:var(--ink);font-size:clamp(11.5px,4.2cqw,14px);font-weight:600;padding:0 1px;word-break:keep-all;letter-spacing:-.03em}.rract b{white-space:nowrap}'
    + '.rract{display:grid;place-content:center;gap:1px}.rract small,.rropt small{font-size:11.5px;color:var(--sub);font-weight:600}.rract:disabled,.rropt:disabled{opacity:.4;cursor:not-allowed}'
    + '.rron{background:var(--accent-fill);border-color:var(--accent)}.rron small{color:#fff}.rrmine{box-shadow:inset 0 -3px 0 var(--accent-text)}'
    + '.rrhint{margin:0;grid-column:1/-1;display:grid;place-items:center;text-align:center;font-size:13.5px;font-weight:600;color:var(--ink);word-break:keep-all}.rropts:has(.rrfast){grid-auto-flow:row;grid-template-columns:minmax(0,1fr) 92px}.rropts:has(.rrfast) .rrhint{grid-column:auto}'
    + '.rrgo{width:100%;min-height:46px;padding:0 8px}'
    + '.rrlog{border:1px solid var(--line);border-radius:14px;padding:8px;font-size:11.5px}.rrlh{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:4px;color:var(--sub)}.rrlh b{color:var(--ink);font-size:13.5px}'
    + '.rrlog table{width:100%;border-collapse:collapse;table-layout:fixed}.rrlog th{color:var(--sub);font-weight:600;padding:3px 0}.rrlog tr>:first-child:not([colspan]){width:22px}.rrlog td{border-top:.5px solid var(--line);padding:4px 1px;text-align:center;vertical-align:top;color:var(--sub);line-height:1.3;word-break:keep-all}'
    + '.rrlog td b{display:block;color:var(--ink);font-weight:600}.rrlog td .rrsec{color:var(--accent-text)}.rrmy{background:rgba(10,132,255,.12)}'
    + 'body:has(.ux-rbar:not([hidden])) .rrgo{width:calc(100% - 84px)}'
    + '@media (max-width:767px){body.roulette .wrap{padding-top:4px}body.roulette header{min-height:36px;margin-bottom:5px;padding-bottom:4px}body.roulette .box{padding:6px}body.roulette .who{font-size:14px;margin-bottom:4px}'
    + 'body.roulette .topgauge{padding:calc(4px + env(safe-area-inset-top)) 10px 5px}body.roulette .topgauge .gauge{height:6px}.rrlayout{--rrsp:328px;gap:6px}.rrleft{gap:6px}.rrright{display:contents}.rrsay{font-size:13px;min-height:43px}'
    + '.rrpanel{position:sticky;bottom:0;z-index:20;gap:5px;padding:7px 7px calc(7px + env(safe-area-inset-bottom));box-shadow:0 -10px 26px rgba(0,0,0,.5)}}'
    + '@container (max-width:340px){.rrs .ux-av{display:none}}'
    + '@media (min-width:768px){body.roulette .wrap{max-width:1080px}.rrlayout{grid-template-columns:minmax(0,1fr) clamp(300px,34%,340px);gap:16px;align-items:start}.rrlog{max-height:max(180px,calc(100dvh - 420px));overflow:auto}}';

  api.init = function (h) {
    A = h;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
  };
  api.start = start;
  api.startSolo = startSolo;
  api.leave = leave;
  api.render = render;
  api.active = function () { return !!(W.R || W.status || W.solo); };
  api.info = function () {
    if (!on() || W.solo || !W.R || W.role !== 'A' || !W.made) return null;
    return { g: 'room', code: W.code, kind: 'roulette', rn: W.rn, host: W.name, n: W.ok.length, max: W.max, L: N, lv: 0, lim: W.lim, sh: W.diff, ph: W.ph || '', st: W.go === W.epoch ? 'play' : 'wait' };
  };
  api.fromHash = function () {
    var m = /^#([de])-([a-z0-9]{4,8})(?:-([a-z0-9]{1,12}))?$/.exec(location.hash || '');
    if (!m || !A) return false;
    var watch = m[1] === 'e', code = m[2];
    if (on() && W.code === code && (W.role === 'S') === watch && (W.R || W.status === 'connecting')) return true;
    if (watch) { start('S', code); return true; }
    var s = readSession('ssd-rr');
    if (s && s.code === code && s.name && (s.role === 'A' || s.role === 'B')) { start(s.role, code, { restore: s }); return true; }
    A.askName(function () { start('B', code, { ph: m[3] || '' }); });
    return true;
  };
  api.boot = function () {
    if (!A) return false;
    var s = readSession('ssd-rr');
    if (s && s.role === 'A' && s.made && /^[a-z0-9]{4,8}$/.test(s.code || '')) { start('A', s.code, { restore: s }); return true; }
    s = readSession('ssd-rr-solo');
    if (!s || s.solo !== 'ai' || seatList(s.seats).length !== 1) return false;
    W = fresh();
    restorePlay(s);
    W.solo = true; W.role = 'A'; W.pid = 'me'; W.name = W.name || A.myName() || '나'; W.go = W.epoch;
    W.seats = seatList(s.seats); W.seats[0].p = 'me'; W.seatsEp = W.epoch;
    A.setMode('roulette'); bodyOn(false);
    tell('이전 러시안 룰렛 AI 대전으로 돌아왔어요');
    commit();
    return true;
  };
  api.peek = function () {
    var d = view(), play = d.phase === 'play' || d.phase === 'fire' || d.phase === 'end';
    return {
      phase: d.phase, mover: play ? d.mover : -1, me: play ? d.me : -1, turn: d.turn, round: play ? Math.floor(d.turn / N) + 1 : 0, shown: W.shown, seat: d.seat, mySeat: d.mySeat,
      need: play && d.mover >= 0 ? [d.mover] : [], n: play ? d.n : 0, role: W.role, left: d.left ? d.left.slice() : [],
      // 끝난 뒤에만 적는다. 그전에 적으면 숨은 정보가 새어 나간다
      score: d.phase === 'end' ? shots(d).map(function (o) { return [o.s, +o.hit]; }) : [],
      winners: d.phase === 'end' ? shots(d).filter(function (o) { return !o.hit && d.who[o.s] < d.n && !d.left[d.who[o.s]]; }).map(function (o) { return d.who[o.s]; }).sort() : []
    };
  };
  api.pauseInfo = function () {
    if (!on()) return null;
    var d = view();
    if (d.phase !== 'play' && d.phase !== 'fire') return null;
    if (W.solo) return { gk: 'roulette:ai:' + W.seed + ':' + W.epoch, canPause: true, isSpec: false, pid: 'local', name: W.name || '나' };
    return { gk: 'roulette:on:' + W.code + ':' + W.epoch, canPause: d.eye >= 0, isSpec: d.eye < 0, pid: W.pid, name: W.name || W.role };
  };
  api.shiftTime = function (dt) {
    if (!dt || dt <= 0) return;
    var now = Date.now();
    if (W.gAt) W.gAt = Math.min(now, W.gAt + dt);
    W.showAt = Math.min(now, W.showAt + dt);
    if (W.solo) saveSolo(); else push();
  };
})(typeof window !== 'undefined' ? window : globalThis);
