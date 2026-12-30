/* 색길잇기: 같은 색 말 두 개를 길로 잇는 2인 대전.
   번갈아 말을 놓다가, 상대가 놓은 판이 풀 수 없다고 보면 "불가능"을 선언한다.
   방금 놓은 사람이 5분 안에 모든 색을 길로 이어 보이면 1점, 못 하면 선언한 사람이 1점. 3점을 먼저 따면 이긴다.

   숨길 정보가 없어서 연결은 단순하다. 각자 자기 기록(놓은 말, 선언, 증명 그림, 선후공 선택)만 올리고,
   모든 기기가 두 사람의 기록을 같은 규칙 함수(replay)로 합쳐 같은 판을 만든다.
   방장은 씨앗값을 올리고, 막힌 칸과 1라운드 선공은 그 값에서 나온다.

   이 파일의 앞부분(rules)은 화면 없이 돌아가는 순수 함수다. tests/link-rules.js 가 node 로 검사한다. */
(function (root) {
  'use strict';

  /* ---------- 규칙 (순수 함수) ---------- */
  var N = 7, NN = 49, NC = 16, MINLEN = 6, WIN = 3, NBLK = 4, SHAPE = 'sq';
  var SHAPES = { sq: '사각형', oct: '팔각형', plus: '십자형', ring: '도넛형', notch: '모래시계', hshape: 'H형', ushape: 'U형', lshape: 'L형', stair: '계단형', twin: '쌍기둥', rnd: '랜덤' };
  var SHAPE_LIST = ['sq', 'oct', 'plus', 'ring', 'notch', 'hshape', 'ushape', 'lshape', 'stair', 'twin'];
  function okShape(s) { return SHAPES[s] ? s : 'sq'; }
  /* 판 크기(7×7, 8×8, 9×9, 10×10, 12×12), 벽 개수(0~12 또는 -1 랜덤), 모양을 바꾼다. 정하지 않으면 7×7·벽 4개·사각형이다 */
  function okBn(v) { return [7, 8, 9, 10, 12].indexOf(+v) >= 0 ? +v : 7; }
  function setBoard(n, nb, sh) {
    N = okBn(n); NN = N * N; NC = N === 12 ? 24 : 16;
    nb = +nb; NBLK = (nb === -1 || (nb >= 0 && nb <= 12 && (nb | 0) === nb)) ? nb : 4;
    SHAPE = sh === undefined ? 'sq' : okShape(sh);
  }
  /* 사각형이 아닌 맵에서 빠지는 칸(빈 공간 -3) 목록을 만든다. 모든 남은 칸은 이웃이 2개 이상이라 막다른 칸이 없다 */
  function voidsOf(n, sh) {
    var out = [], r, c;
    if (sh === 'oct') {
      var cut = n >= 10 ? 3 : n >= 8 ? 2 : 1;
      for (r = 0; r < n; r++) for (c = 0; c < n; c++) {
        var dr = Math.min(r, n - 1 - r), dc = Math.min(c, n - 1 - c);
        if (dr + dc < cut) out.push(r * n + c);
      }
    } else if (sh === 'plus') {
      var pk = n >= 10 ? 3 : 2;
      for (r = 0; r < n; r++) for (c = 0; c < n; c++) {
        if ((r < pk || r >= n - pk) && (c < pk || c >= n - pk)) out.push(r * n + c);
      }
    } else if (sh === 'ring') {
      if (n === 7) out.push(3 * n + 3);
      else if (n === 8) { for (r = 3; r <= 4; r++) for (c = 3; c <= 4; c++) out.push(r * n + c); }
      else if (n === 9) { for (r = 3; r <= 5; r++) for (c = 3; c <= 5; c++) out.push(r * n + c); }
      else { for (r = n / 2 - 2; r <= n / 2 + 1; r++) for (c = n / 2 - 2; c <= n / 2 + 1; c++) out.push(r * n + c); }
    } else if (sh === 'notch') {
      var r0 = n === 12 ? 4 : (n === 8 || n === 10) ? 3 : 2, r1 = n - r0 - 1, w = n >= 8 ? 2 : 1;
      for (r = r0; r <= r1; r++) for (c = 0; c < w; c++) { out.push(r * n + c); out.push(r * n + (n - 1 - c)); }
    } else if (sh === 'hshape') {
      var c0 = n === 12 ? 4 : (n === 8 || n === 10) ? 3 : 2, c1 = n - c0 - 1, hw = n >= 8 ? 2 : 1;
      for (c = c0; c <= c1; c++) for (r = 0; r < hw; r++) { out.push(r * n + c); out.push((n - 1 - r) * n + c); }
    } else if (sh === 'ushape') {
      var ur = n >= 9 ? 4 : 3, uc0 = n >= 9 ? 3 : 2, uc1 = n - 1 - uc0;
      for (r = 0; r <= ur; r++) for (c = uc0; c <= uc1; c++) out.push(r * n + c);
    } else if (sh === 'lshape') {
      var lr = Math.floor(n / 2);
      for (r = 0; r < lr; r++) for (c = n - lr; c < n; c++) out.push(r * n + c);
    } else if (sh === 'stair') {
      var sr = n >= 9 ? 3 : 2, sc = n >= 8 ? 3 : 2;
      for (r = 0; r < sr; r++) for (c = 0; c < sc; c++) { out.push(r * n + c); out.push((n - 1 - r) * n + (n - 1 - c)); }
    } else if (sh === 'twin') {
      if (n === 7) { out.push(3 * n + 2, 3 * n + 4); }
      else if (n === 8) { for (r = 3; r <= 4; r++) { out.push(r * n + 2); out.push(r * n + 5); } }
      else if (n === 9) { for (r = 3; r <= 5; r++) { out.push(r * n + 2); out.push(r * n + 6); } }
      else { for (r = n / 2 - 1; r <= n / 2; r++) { out.push(r * n + 2, r * n + 3, r * n + n - 4, r * n + n - 3); } }
    }
    return out.sort(function (a, b) { return a - b; });
  }
  var NAMES = 'ABCDEFGHIJKLMNOPQRSTUVWX'.split('');
  var HEX = ['#e5484d', '#f76b15', '#ffc53d', '#a6d936', '#30a46c', '#12a594', '#5ec8f2', '#3e63dd', '#8e4ec6', '#e93d82', '#f5a9c8', '#ad7f58', '#9ba1a6', '#f2f2f2', '#52f1be', '#643bc1', '#872939', '#ff9877', '#007f91', '#ede781', '#a494ff', '#385922', '#8a326e', '#b4e2ff'];
  var INK = ['#fff', '#fff', '#241a00', '#17210a', '#fff', '#fff', '#06222e', '#fff', '#fff', '#fff', '#3a0d20', '#fff', '#111', '#111', '#111', '#fff', '#fff', '#111', '#fff', '#111', '#111', '#fff', '#fff', '#111'];

  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function isCell(c) { return typeof c === 'number' && c >= 0 && c < NN && (c | 0) === c; }
  function isCol(k) { return typeof k === 'number' && k >= 0 && k < NC && (k | 0) === k; }
  function nbs(c) { var r = (c / N) | 0, x = c % N, o = []; if (r > 0) o.push(c - N); if (r < N - 1) o.push(c + N); if (x > 0) o.push(c - 1); if (x < N - 1) o.push(c + 1); return o; }
  function adj(a, b) { var d = Math.abs(a - b); return d === N || (d === 1 && ((a / N) | 0) === ((b / N) | 0)); }
  function other(p) { return p === 'A' ? 'B' : 'A'; }

  /* 막힌 칸(벽 + 맵 바깥)을 뺀 나머지가 한 덩어리이고, 막다른 칸(이웃 빈 칸이 하나뿐)이 없는가 */
  function boardOk(blk, voids) {
    var bad = {}, free = [], i;
    (blk || []).forEach(function (c) { bad[c] = 1; });
    (voids || []).forEach(function (c) { bad[c] = 1; });
    for (i = 0; i < NN; i++) if (!bad[i]) free.push(i);
    if (!free.length) return false;
    var seen = {}, q = [free[0]], n = 0; seen[free[0]] = 1;
    while (q.length) { var c = q.pop(); n++; nbs(c).forEach(function (d) { if (!seen[d] && !bad[d]) { seen[d] = 1; q.push(d); } }); }
    if (n !== free.length) return false;
    return free.every(function (c) { return nbs(c).filter(function (d) { return !bad[d]; }).length >= 2; });
  }
  var boards = {};
  /* 씨앗값으로 맵 모양과 막힌 칸(벽)을 정한다. 같은 설정·같은 씨앗값이면 어느 기기에서나 같은 판이 나온다.
     기본값(사각형·고정 벽 개수)에서는 예전과 완전히 같은 난수 순서를 유지한다 */
  function genMap(seed) {
    seed = (+seed || 0) >>> 0;
    var key = N + ':' + NBLK + ':' + SHAPE + ':' + seed;
    if (boards[key]) return { blk: boards[key].blk.slice(), voids: boards[key].voids.slice(), shape: boards[key].shape };
    var R = rng(seed), sh = SHAPE;
    if (sh === 'rnd') sh = SHAPE_LIST[Math.floor(R() * SHAPE_LIST.length)];
    var voids = voidsOf(N, sh), vmap = {};
    voids.forEach(function (c) { vmap[c] = 1; });
    var playable = [];
    for (var i = 0; i < NN; i++) if (!vmap[i]) playable.push(i);
    var want = NBLK;
    if (want === -1) {
      var maxW = Math.min(N >= 9 ? 12 : N === 8 ? 10 : 8, Math.max(0, Math.floor(playable.length * 0.2)));
      want = Math.floor(R() * (maxW + 1));
    }
    var out = [];
    for (var nb = want; nb > 0 && !out.length; nb--) {
      for (var t = 0; t < 400; t++) {
        var set = [];
        if (!voids.length) {
          while (set.length < nb) { var c = Math.floor(R() * NN); if (set.indexOf(c) < 0) set.push(c); }
        } else {
          if (nb >= playable.length - 6) break;
          while (set.length < nb) { var c2 = playable[Math.floor(R() * playable.length)]; if (set.indexOf(c2) < 0) set.push(c2); }
        }
        if (boardOk(set, voids)) { out = set.sort(function (a, b) { return a - b; }); break; }
      }
    }
    boards[key] = { blk: out, voids: voids, shape: sh };
    return { blk: out.slice(), voids: voids.slice(), shape: sh };
  }
  function genBoard(seed) { return genMap(seed).blk; }
  function roundSeed(seed, r) { return ((seed >>> 0) ^ Math.imul(r + 1, 0x9E3779B1)) >>> 0; }

  /* 판 상태: at[칸] = -3 맵 바깥, -2 막힘, -1 빔, 0~13 색. cnt[색] = 놓인 개수 */
  function mkState(blk, voids) {
    var at = [], cnt = [], i;
    for (i = 0; i < NN; i++) at.push(-1);
    for (i = 0; i < NC; i++) cnt.push(0);
    (voids || []).forEach(function (c) { if (isCell(c)) at[c] = -3; });
    (blk || []).forEach(function (c) { if (isCell(c) && at[c] !== -3) at[c] = -2; });
    return { at: at, cnt: cnt };
  }
  function canPlace(st, c, k) { return isCell(c) && isCol(k) && st.at[c] === -1 && st.cnt[k] < 2; }
  function put(st, c, k) { st.at[c] = k; st.cnt[k]++; }
  /* 현재 판에 1개만 놓여 짝을 기다리는 색(없으면 -1) */
  function unpairedOf(st) {
    for (var k = 0; k < NC; k++) if (st.cnt[k] === 1) return k;
    return -1;
  }
  /* 이번 차례에 놓아야 하는 말의 수: 판의 첫 차례는 1개, 그 뒤로는 짝 말 1개 + 새 색 1개 = 2개(남은 색·칸이 모자라면 그만큼) */
  function needOf(st, n) {
    var colors = st.cnt.filter(function (x) { return x < 2; }).length;
    var free = st.at.filter(function (x) { return x === -1; }).length;
    return Math.min(n === 0 ? 1 : 2, colors, free);
  }
  /* 한 차례 = [칸, 색, 칸, 색].
     짝이 없는 색(1개만 놓인 색)이 있으면 반드시 그 색의 짝을 맞추고,
     두 번째 말은 아직 놓이지 않은 새 색이어야 한다(새 색 2개는 놓을 수 없다) */
  function turnOk(st, t, need) {
    if (!Array.isArray(t) || need < 1 || t.length !== need * 2) return false;
    var i, j;
    for (i = 0; i < t.length; i += 2) {
      if (!canPlace(st, t[i], t[i + 1])) return false;
      for (j = 0; j < i; j += 2) if (t[j] === t[i] || t[j + 1] === t[i + 1]) return false;
    }
    var single = unpairedOf(st);
    if (single >= 0) {
      var hasSingle = false, newCnt = 0;
      for (i = 0; i < t.length; i += 2) {
        if (t[i + 1] === single) hasSingle = true;
        else if (st.cnt[t[i + 1]] === 0) newCnt++;
        else return false;
      }
      if (!hasSingle) return false;
      if (need === 2 && newCnt !== 1) return false;
    }
    return true;
  }

  /* 증명 그림: p[색] = 지나는 칸(말에서 시작), x[색] = 하나만 놓인 색의 짝을 놓은 칸 */
  function sanePf(pf) {
    var out = { p: {}, x: {} }, k;
    if (!pf || typeof pf !== 'object') return out;
    for (k = 0; k < NC; k++) {
      var a = pf.p && pf.p[k];
      if (Array.isArray(a) && a.length && a.length <= NN && a.every(isCell)) out.p[k] = a.slice();
      if (pf.x && isCell(pf.x[k]) && out.p[k]) out.x[k] = pf.x[k];
    }
    return out;
  }
  function pathDone(st, pf, k) {
    var p = pf.p[k];
    if (!p || p.length < 2) return false;
    var last = p[p.length - 1];
    return st.cnt[k] === 2 ? st.at[last] === k : pf.x[k] === last;
  }
  function checkPath(st, pf, k, used) {
    var p = pf.p[k] || [], r = { len: p.length, ok: false, done: false, why: '' }, i, bad = '';
    if (!p.length) { r.why = 'none'; return r; }
    if (st.at[p[0]] !== k) bad = 'start';
    for (i = 0; i < p.length; i++) {
      if (i && !adj(p[i - 1], p[i])) bad = bad || 'gap';
      if (used[p[i]]) bad = bad || 'cross';
      used[p[i]] = 1;
      if (i > 0 && i < p.length - 1 && st.at[p[i]] !== -1) bad = bad || 'block';
    }
    var last = p[p.length - 1];
    var end = p.length >= 2 && (st.cnt[k] === 2 ? st.at[last] === k : (st.at[last] === -1 && pf.x[k] === last));
    if (!end) bad = bad || 'open';
    r.done = !bad;
    if (!bad && p.length < MINLEN) bad = 'short';
    r.why = bad; r.ok = !bad;
    return r;
  }
  /* 판에 놓인 모든 색이 겹치지 않는 6칸 이상의 길로 이어졌는가 */
  function checkProof(st, pf) {
    pf = sanePf(pf);
    var used = {}, per = {}, ok = true, any = false;
    for (var k = 0; k < NC; k++) if (st.cnt[k] > 0) {
      any = true; per[k] = checkPath(st, pf, k, used);
      if (!per[k].ok) ok = false;
    }
    return { ok: ok && any, per: per };
  }
  function pfCopy(pf) { var o = { p: {}, x: {} }, k; for (k in pf.p) o.p[k] = pf.p[k].slice(); for (k in pf.x) o.x[k] = pf.x[k]; return o; }
  /* 색 k 의 길에 칸 c 를 더한다(또는 되돌린다). 성공하면 {pf, kind}, 안 되면 {err} */
  function pfStep(st, pf, k, c) {
    if (!isCell(c) || !isCol(k) || !st.cnt[k]) return { err: 'bad' };
    var p = (pf.p[k] || []).slice(), o = pfCopy(pf);
    function out(kind) {
      if (p.length) o.p[k] = p; else delete o.p[k];
      if (o.x[k] !== undefined && o.x[k] !== p[p.length - 1]) delete o.x[k];
      return { pf: o, kind: kind };
    }
    if (!p.length) { if (st.at[c] !== k) return { err: 'start' }; p = [c]; return out('start'); }
    var i = p.indexOf(c);
    if (i === p.length - 1) return { err: 'same' };
    if (i >= 0) { p = p.slice(0, i + 1); return out('back'); }
    if (pathDone(st, pf, k)) return { err: 'done' };
    if (!adj(p[p.length - 1], c)) return { err: 'far' };
    if (st.at[c] === -2 || st.at[c] === -3) return { err: 'block' };
    if (st.at[c] >= 0 && st.at[c] !== k) return { err: 'stone' };
    for (var j in pf.p) if (+j !== k && pf.p[j].indexOf(c) >= 0) return { err: 'cross' };
    // 양 끝 말을 포함해 6칸이 안 되면 짝 말에 이을 수 없다(더 돌아서 가야 한다)
    if (st.at[c] === k && p.length + 1 < MINLEN) return { err: 'short' };
    p.push(c);
    return out(st.at[c] === k ? 'done' : 'add');
  }
  /* 하나만 놓인 색: 길의 끝 칸에 짝을 놓는다 */
  function pfExtra(st, pf, k) {
    var p = pf.p[k] || [], last = p[p.length - 1];
    if (!isCol(k) || st.cnt[k] !== 1 || p.length < MINLEN || st.at[last] !== -1) return { err: 'no' };
    var o = pfCopy(pf); o.x[k] = last;
    return { pf: o, kind: 'done' };
  }
  function pfClear(pf, k) { var o = pfCopy(pf); delete o.p[k]; delete o.x[k]; return o; }

  function recOf(rec, P, r) { var x = rec[P][r]; return x && typeof x === 'object' ? x : {}; }
  /* 두 사람의 기록을 합쳐 지금의 판과 단계를 만든다.
     기록(라운드마다): t = 내 차례들, call = 불가능을 선언한 차례 번호, pf·pr = 증명 그림과 결과('ok'|'no'),
     out = 시간 초과로 진 차례 번호, pk = 선공('f')·후공('s') 선택 */
  function replay(seed, recA, recB, cfg) {
    if (cfg) setBoard(cfg.n, cfg.nb, cfg.sh);
    seed = (+seed || 0) >>> 0;
    var rec = { A: Array.isArray(recA) ? recA : [], B: Array.isArray(recB) ? recB : [] };
    var score = { A: 0, B: 0 }, hist = [], first = rng(seed ^ 0x5bd1e995)() < 0.5 ? 'A' : 'B', loser = null, prev = null;
    function out(o) { o.score = score; o.hist = hist; o.prev = prev; return o; }
    for (var r = 0; r < WIN * 2 - 1; r++) {
      if (r > 0) {
        var pk = recOf(rec, loser, r).pk;
        if (pk !== 'f' && pk !== 's') return out({ phase: 'pick', round: r, picker: loser, st: prev.st, pf: prev.pf, shape: prev.shape, walls: prev.walls, lastTurn: [] });
        first = pk === 'f' ? loser : other(loser);
      }
      var mp = genMap(roundSeed(seed, r)), st = mkState(mp.blk, mp.voids), n = 0, lastTurn = [], P, need;
      for (; ; n++) {
        P = n % 2 === 0 ? first : other(first);
        need = needOf(st, n);
        var tt = recOf(rec, P, r).t, t = Array.isArray(tt) ? tt[n >> 1] : null;
        if (!turnOk(st, t, need)) break;
        lastTurn = [];
        for (var i = 0; i < t.length; i += 2) { put(st, t[i], t[i + 1]); lastTurn.push(t[i]); }
      }
      var Q = other(P), rP = recOf(rec, P, r), rQ = recOf(rec, Q, r), win = null, why = '', pf = { p: {}, x: {} };
      if (n >= 1 && rP.call === n) {
        pf = sanePf(rQ.pf);
        if (rQ.pr === 'ok' && checkProof(st, pf).ok) { win = Q; why = 'proved'; }
        else if (rQ.pr === 'ok' || rQ.pr === 'no') { win = P; why = 'noproof'; }
        else return out({ phase: 'prove', round: r, first: first, st: st, shape: mp.shape, walls: mp.blk.length, n: n, caller: P, prover: Q, pf: pf, lastTurn: lastTurn });
      } else if (rP.out === n) { win = Q; why = 'timeout'; }
      else return out({ phase: 'place', round: r, first: first, st: st, shape: mp.shape, walls: mp.blk.length, n: n, mover: P, need: need, pf: pf, lastTurn: lastTurn });
      score[win]++; loser = other(win);
      hist.push({ round: r, win: win, why: why, first: first });
      prev = { round: r, st: st, pf: pf, shape: mp.shape, walls: mp.blk.length, win: win, why: why };
      if (score[win] >= WIN) break;
    }
    return out({ phase: 'end', round: prev.round, winner: prev.win, st: prev.st, pf: prev.pf, shape: prev.shape, walls: prev.walls, lastTurn: [] });
  }

  /* ---------- 솔버 · 퍼즐 생성 · AI (순수 함수) ---------- */
  function md(a, b) { return Math.abs(((a / N) | 0) - ((b / N) | 0)) + Math.abs((a % N) - (b % N)); }
  /* 현재 판의 모든 색을 겹치지 않는 6칸 이상 길로 이을 수 있는지 탐색한다.
     maxNodes 로 연산량을 제한해 브라우저가 멈추지 않게 한다. */
  function solveBoard(st, maxNodes) {
    var limit = maxNodes || 18000, pairs = [], singles = [], pos = {}, c, k, freeTotal = 0;
    for (c = 0; c < NN; c++) {
      var v = st.at[c];
      if (v === -1) freeTotal++;
      else if (v >= 0) { if (!pos[v]) pos[v] = []; pos[v].push(c); }
    }
    for (k = 0; k < NC; k++) if (st.cnt[k] > 0) {
      var ps = pos[k] || [];
      if (st.cnt[k] === 2 && ps.length === 2) pairs.push({ k: k, a: ps[0], b: ps[1] });
      else if (st.cnt[k] === 1 && ps.length === 1) singles.push({ k: k, a: ps[0] });
    }
    if (!pairs.length && !singles.length) return { ok: false, pf: null, exact: true };
    if (freeTotal < pairs.length * (MINLEN - 2) + singles.length * (MINLEN - 1)) return { ok: false, pf: null, exact: true };

    var used = new Uint8Array(NN);
    for (c = 0; c < NN; c++) if (st.at[c] !== -1) used[c] = 1;
    var vis = new Int32Array(NN), stamp = 0, q = new Int32Array(NN);

    function deg(u) {
      var r = (u / N) | 0, x = u % N, d = 0;
      if (r > 0 && !used[u - N]) d++;
      if (r < N - 1 && !used[u + N]) d++;
      if (x > 0 && !used[u - 1]) d++;
      if (x < N - 1 && !used[u + 1]) d++;
      return d;
    }
    /* 아직 잇지 않은 모든 색이 남은 빈 칸으로 연결 가능한지 빠르게 가지치기 */
    function feasible(pIdx) {
      var i, j, nb, head, tail, u, r, x, found, cnt;
      for (i = pIdx; i < pairs.length; i++) {
        var pr = pairs[i];
        stamp++; head = 0; tail = 0; found = false; cnt = 0;
        nb = nbs(pr.a);
        for (j = 0; j < nb.length; j++) {
          u = nb[j];
          if (!used[u] && vis[u] !== stamp) { vis[u] = stamp; q[tail++] = u; }
        }
        while (head < tail) {
          u = q[head++]; cnt++;
          r = (u / N) | 0; x = u % N;
          if (r > 0) { var up = u - N; if (up === pr.b) found = true; else if (!used[up] && vis[up] !== stamp) { vis[up] = stamp; q[tail++] = up; } }
          if (r < N - 1) { var dn = u + N; if (dn === pr.b) found = true; else if (!used[dn] && vis[dn] !== stamp) { vis[dn] = stamp; q[tail++] = dn; } }
          if (x > 0) { var lf = u - 1; if (lf === pr.b) found = true; else if (!used[lf] && vis[lf] !== stamp) { vis[lf] = stamp; q[tail++] = lf; } }
          if (x < N - 1) { var rt = u + 1; if (rt === pr.b) found = true; else if (!used[rt] && vis[rt] !== stamp) { vis[rt] = stamp; q[tail++] = rt; } }
        }
        if (!found || cnt < MINLEN - 2) return false;
      }
      for (i = 0; i < singles.length; i++) {
        var sg = singles[i];
        stamp++; head = 0; tail = 0; cnt = 0;
        nb = nbs(sg.a);
        for (j = 0; j < nb.length; j++) {
          u = nb[j];
          if (!used[u] && vis[u] !== stamp) { vis[u] = stamp; q[tail++] = u; }
        }
        while (head < tail && cnt < MINLEN - 1) {
          u = q[head++]; cnt++;
          r = (u / N) | 0; x = u % N;
          if (r > 0 && !used[u - N] && vis[u - N] !== stamp) { vis[u - N] = stamp; q[tail++] = u - N; }
          if (r < N - 1 && !used[u + N] && vis[u + N] !== stamp) { vis[u + N] = stamp; q[tail++] = u + N; }
          if (x > 0 && !used[u - 1] && vis[u - 1] !== stamp) { vis[u - 1] = stamp; q[tail++] = u - 1; }
          if (x < N - 1 && !used[u + 1] && vis[u + 1] !== stamp) { vis[u + 1] = stamp; q[tail++] = u + 1; }
        }
        if (cnt < MINLEN - 1) return false;
      }
      return true;
    }

    if (!feasible(0)) return { ok: false, pf: null, exact: true };
    // 제약이 큰 색(이웃이 적거나 두 말 사이가 가까운 색)부터 먼저 탐색한다
    pairs.sort(function (p1, p2) {
      var d1 = Math.min(deg(p1.a), deg(p1.b)), d2 = Math.min(deg(p2.a), deg(p2.b));
      return d1 - d2 || md(p1.a, p1.b) - md(p2.a, p2.b);
    });

    /* 작은 값부터 세우되 난수로 조금 흔든다(다시 풀 때마다 다른 순서를 본다) */
    function shaken(a, key, R, amp) {
      return a.map(function (v) { return [key(v) + R() * amp, v]; })
        .sort(function (x, y) { return x[0] - y[0]; }).map(function (x) { return x[1]; });
    }
    /* R 을 주면 순서를 흔들고 길 길이를 '가장 짧은 길 + slack' 까지로 묶는다 */
    function runPass(passLimit, tight, R, slack) {
      var nodes = 0, aborted = false, sol = { p: {}, x: {} }, freeLeft = freeTotal;
      function solveSingle(sIdx) {
        if (sIdx === singles.length) return true;
        var sg = singles[sIdx], path = [sg.a];
        function dfsS(u) {
          if (++nodes > passLimit) { aborted = true; return false; }
          if (path.length === MINLEN) {
            sol.p[sg.k] = path.slice(); sol.x[sg.k] = u;
            if (solveSingle(sIdx + 1)) return true;
            delete sol.p[sg.k]; delete sol.x[sg.k];
            return false;
          }
          var nb = nbs(u).filter(function (v) { return !used[v]; });
          nb.sort(function (a, b) { return deg(a) - deg(b); });
          for (var i = 0; i < nb.length; i++) {
            var v = nb[i];
            used[v] = 1; path.push(v); freeLeft--;
            if (dfsS(v)) return true;
            used[v] = 0; path.pop(); freeLeft++;
            if (aborted) return false;
          }
          return false;
        }
        return dfsS(sg.a);
      }
      function solvePair(pIdx) {
        if (pIdx === pairs.length) return solveSingle(0);
        var remP = pairs.length - pIdx, remS = singles.length;
        if (freeLeft < remP * (MINLEN - 2) + remS * (MINLEN - 1)) return false;
        if (pIdx > 0 && !feasible(pIdx)) return false;
        var pr = pairs[pIdx], path = [pr.a];
        var remAll = remP + remS;
        var maxLen = R ? Math.max(MINLEN, md(pr.a, pr.b) + 1) + slack
          : tight ? Math.max(10, Math.floor(freeLeft / remAll) + 4) : (freeLeft + 2);
        function dfsP(u) {
          if (++nodes > passLimit) { aborted = true; return false; }
          var len = path.length;
          if (len >= MINLEN - 1 && adj(u, pr.b)) {
            path.push(pr.b); sol.p[pr.k] = path.slice();
            if (solvePair(pIdx + 1)) return true;
            path.pop(); delete sol.p[pr.k];
            if (aborted) return false;
          }
          if (len >= maxLen) return false;
          var nb = nbs(u).filter(function (v) { return !used[v]; });
          if (R) {
            nb = len < MINLEN - 1 ? shaken(nb, deg, R, 2.2) : shaken(nb, function (v) { return md(v, pr.b) + deg(v) * 0.3; }, R, 0.9);
          } else if (len < MINLEN - 1) {
            nb.sort(function (a, b) { return deg(a) - deg(b) || md(a, pr.b) - md(b, pr.b); });
          } else {
            nb.sort(function (a, b) { return md(a, pr.b) - md(b, pr.b) || deg(a) - deg(b); });
          }
          for (var i = 0; i < nb.length; i++) {
            var v = nb[i];
            // 남은 빈 칸으로 목표까지 닿을 최소 거리도 못 채우면 스킵
            if (len + md(v, pr.b) > maxLen) continue;
            used[v] = 1; path.push(v); freeLeft--;
            if (dfsP(v)) return true;
            used[v] = 0; path.pop(); freeLeft++;
            if (aborted) return false;
          }
          return false;
        }
        return dfsP(pr.a);
      }
      var ok = solvePair(0);
      return { ok: ok, pf: ok ? sol : null, exact: !aborted };
    }

    // 짧은 길 위주로 순서를 바꿔 가며 여러 번 짧게 풀어 본다. 넓은 판에서는 한 번 깊게 파고드는 것보다 훨씬 잘 찾는다
    var sorted = pairs, each = Math.floor(limit * 0.05), p1 = runPass(each, true);
    for (var tr = 0; tr < 16 && !p1.ok && !p1.exact; tr++) {
      var R = rng(tr * 7919 + 13);
      pairs = shaken(sorted, function (p) { return Math.min(deg(p.a), deg(p.b)) * 2 + md(p.a, p.b) * 0.5; }, R, 6);
      p1 = runPass(each, true, R, tr % 4);
      p1.exact = false;   // 길이를 묶고 찾은 것이라, 못 찾았어도 불가능하다는 뜻이 아니다
    }
    pairs = sorted;
    if (p1.ok && checkProof(st, p1.pf).ok) return { ok: true, pf: p1.pf, exact: true };
    var p2 = runPass(limit, false);
    if (p2.ok) return checkProof(st, p2.pf).ok ? { ok: true, pf: p2.pf, exact: true } : { ok: false, pf: null, exact: false };
    return { ok: false, pf: null, exact: p2.exact };
  }

  /* 전에 찾은 길(old) 가운데 아직 쓸 수 있는 것은 그대로 두고 나머지 색만 남은 칸에서 잇는다.
     그래도 안 되면 limit 만큼 처음부터 푼다(limit 이 0이면 거기서 그친다) */
  function solveFrom(st, old, limit) {
    if (old) {
      var sub = { at: st.at.slice(), cnt: st.cnt.slice() }, kept = [];
      for (var k = 0; k < NC; k++) {
        var p = st.cnt[k] === 2 && old.p[k];
        if (!p || !p.every(function (c, i) { return st.at[c] === (i && i < p.length - 1 ? -1 : k); })) continue;
        p.forEach(function (c) { sub.at[c] = -2; });
        sub.cnt[k] = 0; kept.push(k);
      }
      var r = solveBoard(sub, 2000);
      if (r.ok) { kept.forEach(function (j) { r.pf.p[j] = old.p[j].slice(); }); return r; }
    }
    return limit ? solveBoard(st, limit) : { ok: false, pf: null, exact: false };
  }

  function reviewProof(st, limit) {
    var result = solveBoard(st, limit || 350000);
    if (result.ok) return { status: 'possible', pf: result.pf };
    return { status: result.exact ? 'impossible' : 'unknown', pf: null };
  }

  /* 해답이 100% 보장되는 혼자하기 퍼즐 판을 만든다(길 먼저 배치 → 양 끝에만 말 배치) */
  function genPuzzle(seed, diff) {
    seed = (+seed || 0) >>> 0;
    diff = diff === 'easy' || diff === 'hard' ? diff : 'normal';
    var mp = genMap(seed), base = mkState(mp.blk, mp.voids), playable = [], c;
    for (c = 0; c < NN; c++) if (base.at[c] === -1) playable.push(c);
    var P = playable.length, maxPairs = Math.min(NC, Math.floor(P / MINLEN));
    var want = diff === 'easy' ? Math.max(2, Math.min(maxPairs, Math.round(P / 13)))
      : diff === 'hard' ? Math.max(4, Math.min(maxPairs, Math.floor(P / 7.5)))
      : Math.max(3, Math.min(maxPairs, Math.round(P / 9.5)));
    var R = rng((seed ^ 0x2468ace1) >>> 0), best = null;

    for (var att = 0; att < 50; att++) {
      var occ = new Uint8Array(NN);
      for (c = 0; c < NN; c++) if (base.at[c] !== -1) occ[c] = 1;
      var paths = [];
      var freeDeg = function (u) { return nbs(u).filter(function (v) { return !occ[v]; }).length; };
      for (var p = 0; p < want; p++) {
        var cands = [];
        for (var i = 0; i < playable.length; i++) {
          var u = playable[i];
          if (!occ[u] && freeDeg(u) >= 1) cands.push(u);
        }
        if (!cands.length) break;
        // 가장자리(이웃이 적은 칸)부터 채워야 판이 조각나지 않고 많이 들어간다
        cands.sort(function (a, b) { return freeDeg(a) - freeDeg(b); });
        var topK = Math.min(cands.length, 6);
        var start = cands[Math.floor(R() * topK)];
        var tgtLen = MINLEN + Math.floor(R() * (diff === 'hard' ? 4 : diff === 'normal' ? 3 : 2));
        var path = [start]; occ[start] = 1;
        while (path.length < tgtLen) {
          var cur = path[path.length - 1], prev = path.length >= 2 ? path[path.length - 2] : -1;
          var nb = nbs(cur).filter(function (v) { return !occ[v]; });
          if (!nb.length) break;
          nb.sort(function (a, b) {
            var da = freeDeg(a), db = freeDeg(b);
            // 직선보다 꺾이는 길을 약간 선호해 흥미로운 배치로 만든다
            var ta = prev >= 0 && (a - cur) === (cur - prev) ? 0.6 : 0;
            var tb = prev >= 0 && (b - cur) === (cur - prev) ? 0.6 : 0;
            return (da + ta + R() * 0.9) - (db + tb + R() * 0.9);
          });
          var nx = nb[0];
          occ[nx] = 1; path.push(nx);
        }
        if (path.length >= MINLEN) {
          paths.push(path);
        } else {
          for (var j = 0; j < path.length; j++) occ[path[j]] = 0;
        }
      }
      if (!best || paths.length > best.length) best = paths;
      if (best.length >= want) break;
    }

    // 색 번호를 무작위로 섞어 매 판 다양한 색이 나오게 한다
    var cols = [], k;
    for (k = 0; k < NC; k++) cols.push(k);
    for (k = cols.length - 1; k > 0; k--) { var s = Math.floor(R() * (k + 1)), tmp = cols[k]; cols[k] = cols[s]; cols[s] = tmp; }
    var st = mkState(mp.blk, mp.voids), sol = { p: {}, x: {} };
    (best || []).forEach(function (path, idx) {
      var col = cols[idx];
      put(st, path[0], col); put(st, path[path.length - 1], col);
      sol.p[col] = path.slice();
    });
    return { st: st, sol: sol, shape: mp.shape, walls: mp.blk.length, pairs: (best || []).length };
  }

  /* AI 대전: 현재 판을 보고 놓기('put') 또는 불가능 선언('call')을 결정한다. known = 지난 차례에 AI가 찾아 둔 길(없어도 된다) */
  function aiDecide(d, diff, seed, known) {
    diff = diff === 'easy' || diff === 'hard' ? diff : 'normal';
    var R = rng(((+seed || 1) ^ Math.imul((d.n || 0) + 17, 0x9e3779b1)) >>> 0);
    var st = d.st, free = [], avail = [], freshCols = [], c, k;
    var single = unpairedOf(st);
    for (c = 0; c < NN; c++) if (st.at[c] === -1) free.push(c);
    for (k = 0; k < NC; k++) { if (st.cnt[k] < 2) avail.push(k); if (st.cnt[k] === 0) freshCols.push(k); }

    // 1. 상대가 놓은 판이 이미 불가능한지 확인한다
    var check = null;
    if (d.n >= 1) {
      check = solveFrom(st, known, diff === 'hard' ? 22000 : 12000);
      if (!check.ok && (check.exact || diff === 'hard')) {
        var callProb = diff === 'hard' ? 0.96 : diff === 'normal' ? 0.78 : 0.45;
        if (R() < callProb) return { act: 'call' };
      }
    }
    if (d.need < 1 || free.length < d.need || avail.length < d.need) return d.n >= 1 ? { act: 'call' } : null;

    function pickCandidate() {
      var ks = [], cs = [], i, idx;
      // 짝 없는 색이 있으면 첫 번째 말은 반드시 그 색의 짝, 두 번째 말은 아직 안 쓴 새 색이다
      if (single >= 0) {
        ks.push(single);
        if (d.need === 2) {
          if (!freshCols.length) return null;
          ks.push(freshCols[Math.floor(R() * freshCols.length)]);
        }
      } else {
        var poolK = freshCols.length >= d.need ? freshCols.slice() : avail.slice();
        for (i = 0; i < d.need; i++) {
          idx = Math.floor(R() * poolK.length);
          ks.push(poolK[idx]); poolK.splice(idx, 1);
        }
      }
      var poolC = free.slice();
      for (i = 0; i < d.need; i++) {
        idx = Math.floor(R() * poolC.length);
        cs.push(poolC[idx]); poolC.splice(idx, 1);
      }
      var flat = [];
      for (i = 0; i < d.need; i++) flat.push(cs[i], ks[i]);
      return flat;
    }

    var tries = diff === 'hard' ? 28 : diff === 'normal' ? 14 : 5;
    var best = null, bestScore = -1e9, bestPf = null, fallback = null;
    for (var t = 0; t < tries; t++) {
      var cand = pickCandidate();
      if (!cand || !turnOk(st, cand, d.need)) continue;
      if (!fallback) fallback = cand;
      // 쉬움 난이도에서는 일정 확률로 깊은 검증 없이 둔다(플레이어가 불가능 선언으로 잡을 기회 제공)
      if (diff === 'easy' && R() < 0.35) return { act: 'put', t: cand, pf: null };
      var nx = { at: st.at.slice(), cnt: st.cnt.slice() };
      for (var j = 0; j < cand.length; j += 2) put(nx, cand[j], cand[j + 1]);
      // 처음 몇 번만 제대로 풀고, 그 뒤로는 찾아 둔 길을 살려 되는 자리만 본다(느린 폰에서 화면이 멈추지 않게)
      var res = solveFrom(nx, check && check.pf, t < 3 ? (diff === 'hard' ? 10000 : 6000) : 0);
      if (res.ok) {
        // 어려움은 짝이 완성되는 수·판이 좁아지는 수를 선호해 압박한다
        var sc = R();
        for (var m = 0; m < cand.length; m += 2) if (st.cnt[cand[m + 1]] === 1) sc += (diff === 'hard' ? 2.5 : 1);
        if (sc > bestScore) { bestScore = sc; best = cand; bestPf = res.pf; }
        if (diff !== 'easy' && t >= 4) break;
      }
    }
    // 무작위로 못 찾았으면 찾아 둔 길을 지키는 자리를 모두 본다: 짝은 그 길의 끝, 새 색은 남은 칸.
    // 둘 곳이 남았는데 불가능을 선언해 라운드를 일찍 내주지 않게 한다
    if (!best && diff !== 'easy' && check && check.ok && single >= 0 && freshCols.length) {
      var end = check.pf.x[single], nk = freshCols[Math.floor(R() * freshCols.length)], from = Math.floor(R() * free.length);
      for (var g = 0; g < free.length && !best; g++) {
        var cell = free[(from + g) % free.length];
        if (cell === end) continue;
        var n2 = { at: st.at.slice(), cnt: st.cnt.slice() };
        put(n2, end, single); put(n2, cell, nk);
        var r2 = solveFrom(n2, check.pf, 0);
        if (r2.ok) { best = [end, single, cell, nk]; bestPf = r2.pf; }
      }
    }
    if (best) return { act: 'put', t: best, pf: bestPf };
    if (d.n >= 1 && (diff === 'hard' || (diff === 'normal' && R() < 0.8))) return { act: 'call' };
    return fallback ? { act: 'put', t: fallback, pf: null } : null;
  }

  var rules = { setBoard: setBoard, size: function () { return N; }, walls: function () { return NBLK; }, shape: function () { return SHAPE; }, SHAPES: SHAPES, SHAPE_LIST: SHAPE_LIST, voidsOf: voidsOf, genMap: genMap, solveBoard: solveBoard, reviewProof: reviewProof, genPuzzle: genPuzzle, aiDecide: aiDecide, unpairedOf: unpairedOf, get N() { return N; }, get NC() { return NC; }, MINLEN: MINLEN, WIN: WIN, get NAMES() { return NAMES.slice(0, NC); }, get HEX() { return HEX.slice(0, NC); }, genBoard: genBoard, roundSeed: roundSeed, boardOk: boardOk, mkState: mkState, canPlace: canPlace, put: put, needOf: needOf, turnOk: turnOk, sanePf: sanePf, pathDone: pathDone, checkProof: checkProof, pfStep: pfStep, pfExtra: pfExtra, pfClear: pfClear, replay: replay, adj: adj };
  var api = { rules: rules };
  root.SSDLink = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') {
    // 같은 버전의 규칙으로 끝난 판만 별도 스레드에서 검토한다.
    if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
      root.onmessage = function (event) {
        setBoard(event.data.size, 0);
        root.postMessage(reviewProof(event.data.st));
      };
    }
    return;
  }
  var workerUrl = document.currentScript && document.currentScript.src;

  /* ---------- 화면과 연결 ---------- */
  var A = null;               // index.html 이 넘겨준 도우미
  var AWAY_MS = 180000, WHY = { proved: '증명 성공', noproof: '증명 실패', timeout: '시간 초과' }, DIFF = { easy: '쉬움', normal: '보통', hard: '어려움' };
  function fresh() { return { R: null, unsub: null, code: '', role: 'A', pid: '', oppPid: '', lockCode: '', name: '', status: '', made: false, rn: '', ph: '', lim: 3, bn: 7, nb: 4, sh: 'sq', solo: '', diff: 'normal', aiRec: [], aiT: null, aiPf: null, aiAct: -1, aiDonePf: null, pz: null, pzId: 0, pzStreak: 0, dailyDate: '', epoch: 0, seed: 0, go: -1, seenGo: -1, rec: [], left: false, fw: -1, lastOpp: null, oppAway: false, awayAt: 0, oppLeft: false, gKey: '', gAt: 0, last: '', saved: '', sel: -1, pend: [], draft: null, callAck: '', ackKey: '', ackAt: 0, review: null, pf: { p: {}, x: {} }, pfKey: '', act: -1, drag: false, arm: '', armAt: 0, shake: -1, wA: null, wB: null, pushT: null }; }
  var LK = fresh();
  var $ = function (id) { return document.getElementById(id); };
  var pidOf = function (q) { return typeof q.pid === 'string' ? q.pid.slice(0, 16) : ''; };
  var nm = function (p, role) { var n = p && typeof p.name === 'string' ? p.name.trim().slice(0, 8) : ''; return n || role; };
  var proofMs = function () { return typeof window.__ssdProofMs === 'number' ? window.__ssdProofMs : 300000; };
  function on() { return !!A && A.getMode() === 'link'; }
  var okNb = function (v) { v = +v; return (v === -1 || (v >= 0 && v <= 12 && (v | 0) === v)) ? v : 4; }, okDiff = function (v) { return DIFF[v] ? v : 'normal'; };
  /* 이 방의 판 설정: 방장이 정한 값을 따른다 */
  function cfgOf(p) { return p ? { n: okBn(p.bn), nb: okNb(p.nb), sh: okShape(p.sh) } : { n: LK.bn, nb: LK.nb, sh: LK.sh }; }
  var nbTxt = function (v) { return v === -1 ? '랜덤' : (v ? v + '개' : '없음'); };
  /* 고른 수보다 벽이 적게 놓였을 때 붙이는 말 */
  var wallNote = function (want, got) { return want > got ? '(이 모양에는 ' + want + '개가 다 안 들어가요)' : ''; };
  var boardTxt = function () { return '판 ' + LK.bn + '×' + LK.bn + (LK.sh !== 'sq' ? ' · ' + SHAPES[LK.sh] : '') + ' · 벽 ' + nbTxt(LK.nb); };
  function myRec(r) { while (LK.rec.length <= r) LK.rec.push({}); return LK.rec[r]; }
  function aiRecOf(r) { while (LK.aiRec.length <= r) LK.aiRec.push({}); return LK.aiRec[r]; }

  function peerOf(want, pid, okf) {
    if (!LK.R) return null;
    var best = null;
    LK.R.peers().forEach(function (p) {
      var q = p.presence || {};
      if (p.sameTab || q.g !== 'lk' || q.code !== LK.code || q.role !== want || q.left) return;
      if (pid && pidOf(q) !== pid) return;
      if (okf && !okf(q)) return;
      if (!best || p.updatedAt > best.updatedAt) best = p;
    });
    return best ? Object.assign({}, best.presence) : null;
  }
  /* 처음 만난 상대에게 고정한다. 잠깐 사라져도 마지막으로 본 상태로 판을 유지한다 */
  function opp() {
    var okPw = LK.role === 'A' && LK.ph && !LK.oppPid ? function (q) { return q.ph === LK.ph; } : null;
    var o = peerOf(LK.role === 'A' ? 'B' : 'A', LK.oppPid, okPw);
    if (o) { if (!LK.oppPid && pidOf(o)) { LK.oppPid = pidOf(o); LK.oppLeft = false; } LK.lastOpp = o; LK.oppAway = false; LK.awayAt = 0; return o; }
    if (LK.oppPid && LK.lastOpp && pidOf(LK.lastOpp) === LK.oppPid) { if (!LK.oppAway) LK.awayAt = LK.R.clock(); LK.oppAway = true; return LK.lastOpp; }
    LK.oppAway = false; LK.awayAt = 0; return null;
  }
  function full() {
    if (LK.role !== 'B') return false;
    var a = peerOf('A') || LK.lastOpp; // 방장이 잠깐 안 보여도 마지막으로 본 상태로 판단한다
    if (!a || a.opp === LK.pid) return false;
    return !!a.opp || (!!a.ph && a.ph !== LK.ph);
  }
  function started() { return LK.role === 'A' ? LK.go === LK.epoch : LK.seenGo === LK.epoch; }

  function viewWatch() {
    if (!LK.R) return { phase: LK.status || 'connecting' };
    var a = peerOf('A'), b, awayA = false, awayB = false;
    if (a) LK.wA = a; else if (LK.wA) { a = LK.wA; awayA = true; }
    b = peerOf('B', a && typeof a.opp === 'string' ? a.opp : '');
    if (b) LK.wB = b; else if (LK.wB && (!a || !a.opp || pidOf(LK.wB) === a.opp)) { b = LK.wB; awayB = true; }
    if (!a && !b) return { phase: 'wait' };
    var ep = a ? +a.epoch || 0 : -1;
    if (!a || !b || (+b.epoch || 0) !== ep || a.go !== ep) return { phase: 'lobby', a: a, b: b, ep: ep };
    var d = replay(a.seed, a.rec, b.rec, cfgOf(a));
    d.a = a; d.b = b; d.ep = ep; d.awayA = awayA; d.awayB = awayB;
    if (d.phase !== 'end' && (a.fw === ep || b.fw === ep)) { d.phase = 'end'; d.winner = a.fw === ep ? 'A' : 'B'; d.forfeit = true; }
    return d;
  }
  function view() {
    if (LK.solo === 'puzzle' && LK.pz) {
      return { phase: LK.pz.solved ? 'pzdone' : 'puzzle', st: LK.pz.st, shape: LK.pz.shape, walls: LK.pz.walls, pf: LK.pf, lastTurn: [] };
    }
    if (LK.solo === 'ai') {
      var da = replay(LK.seed, LK.rec, LK.aiRec, cfgOf(null));
      da.ep = LK.epoch;
      return da;
    }
    if (LK.role === 'S') return viewWatch();
    if (!LK.R) return { phase: LK.status || 'connecting' };
    if (full()) return { phase: 'full' };
    var o = opp();
    if (!o) return { phase: 'wait' };
    var oe = +o.epoch || 0, me = LK.role;
    var go = me === 'A' ? LK.go === LK.epoch : (o.go === LK.epoch && oe === LK.epoch);
    if (!go) return { phase: 'lobby', o: o };
    var orec = oe === LK.epoch ? o.rec : [];
    var d = replay(me === 'A' ? LK.seed : o.seed, me === 'A' ? LK.rec : orec, me === 'A' ? orec : LK.rec, me === 'A' ? cfgOf(null) : cfgOf(o));
    d.o = o; d.ep = LK.epoch;
    var fwMe = LK.fw === LK.epoch, fwOpp = o.fw === LK.epoch && oe === LK.epoch;
    // 둘 다 "상대가 나갔다"고 하면 A 를 따른다(관전 화면 viewWatch 와 같은 순서)
    if (d.phase !== 'end' && (fwMe || fwOpp)) { d.phase = 'end'; d.winner = (me === 'A' ? fwMe : fwOpp) ? 'A' : 'B'; d.forfeit = true; }
    return d;
  }

  function myAv() { return A && A.myAv ? A.myAv() : (root.SSDUX && root.SSDUX.getAvatar ? root.SSDUX.getAvatar() : 'd01'); }
  function avTag(id, seed, cls) { return A && A.avHtml ? A.avHtml(id, seed, cls) : (root.SSDUX && root.SSDUX.avatarHtml ? root.SSDUX.avatarHtml(id, seed, cls) : ''); }
  function aiAv(seed) { return root.SSDUX && root.SSDUX.aiAvatar ? root.SSDUX.aiAvatar(seed) : 'd21'; }
  function push() {
    if (!LK.R) return;
    var pr = LK.role === 'S' ? { g: 'lk', code: LK.code, role: 'S' }
      : { g: 'lk', code: LK.code, role: LK.role, name: LK.name, av: myAv(), made: LK.made, rn: LK.rn, ph: LK.ph || '', left: LK.left, fw: LK.fw, lim: LK.lim, bn: LK.bn, nb: LK.nb, sh: LK.sh, epoch: LK.epoch, go: LK.role === 'A' ? LK.go : null, seed: LK.role === 'A' ? LK.seed : null, pid: LK.pid, opp: LK.oppPid || null, rec: LK.rec };
    var js = JSON.stringify(pr);
    if (js !== LK.last) { LK.last = js; LK.R.presence(JSON.parse(js)).catch(function () { LK.last = ''; }); }
    if (LK.role !== 'S') try {
      var sjs = JSON.stringify({ code: LK.code, role: LK.role, made: LK.made, rn: LK.rn, ph: LK.ph, lim: LK.lim, bn: LK.bn, nb: LK.nb, sh: LK.sh, name: LK.name, pid: LK.pid, oppPid: LK.oppPid, lastOpp: LK.lastOpp, epoch: LK.epoch, seed: LK.seed, go: LK.go, seenGo: LK.seenGo, rec: LK.rec, fw: LK.fw, gKey: LK.gKey, gAt: LK.gAt, callAck: LK.callAck });
      if (sjs !== LK.saved) { LK.saved = sjs; sessionStorage.setItem('ssd-lk', sjs); }
    } catch (e) { /* 저장 못 해도 게임은 된다 */ }
  }
  function restore(s) {
    LK.made = !!s.made; LK.rn = typeof s.rn === 'string' ? s.rn.slice(0, 14) : ''; LK.ph = typeof s.ph === 'string' ? s.ph : '';
    if ([3, 4, 5].indexOf(s.lim) >= 0) LK.lim = s.lim;
    LK.bn = okBn(s.bn); LK.nb = okNb(s.nb); LK.sh = okShape(s.sh);
    LK.name = typeof s.name === 'string' ? s.name.slice(0, 8) : ''; LK.pid = typeof s.pid === 'string' ? s.pid : ''; LK.oppPid = typeof s.oppPid === 'string' ? s.oppPid : ''; LK.lockCode = s.code;
    LK.lastOpp = LK.oppPid && s.lastOpp && typeof s.lastOpp === 'object' && pidOf(s.lastOpp) === LK.oppPid ? s.lastOpp : null;
    LK.epoch = +s.epoch || 0; LK.seed = +s.seed || 0; LK.go = typeof s.go === 'number' ? s.go : -1; LK.seenGo = typeof s.seenGo === 'number' ? s.seenGo : -1;
    LK.rec = Array.isArray(s.rec) ? s.rec.slice(0, 5).map(function (x) { return x && typeof x === 'object' ? x : {}; }) : [];
    LK.fw = typeof s.fw === 'number' ? s.fw : -1; LK.gKey = typeof s.gKey === 'string' ? s.gKey : ''; LK.gAt = +s.gAt || 0; LK.callAck = typeof s.callAck === 'string' ? s.callAck : '';
  }
  function readSession() { try { return JSON.parse(sessionStorage.getItem('ssd-lk') || 'null'); } catch (e) { return null; } }
  function reset(ep) { LK.epoch = ep; LK.rec = []; LK.seenGo = -1; LK.pend = []; LK.draft = null; LK.sel = -1; LK.callAck = ''; clearReview(); LK.pf = { p: {}, x: {} }; LK.pfKey = ''; LK.act = -1; LK.arm = ''; }
  function proveKey(d) { return 'v' + (d.ep || 0) + '-' + d.round; }
  function needCallAck(d) { return !!d && on() && LK.role !== 'S' && d.phase === 'prove' && d.prover === LK.role && LK.callAck !== proveKey(d); }

  var curLim = function () { return LK.gKey.charAt(0) === 'v' ? proofMs() : A.limMs(LK.lim); };
  var msLeft = function () { return LK.gAt ? Math.max(0, curLim() - (Date.now() - LK.gAt)) : curLim(); };
  var leftFrac = function () { return LK.gAt ? msLeft() / curLim() : 1; };

  /* 단계가 바뀌었는지 보고 시계와 입력 상태를 맞춘다 */
  function sync() {
    var d = view(), me = LK.role, S = me === 'S', ep = d.ep || 0, k = '';
    if (d.phase === 'connecting' || d.phase === 'wait') return d;
    if (d.phase === 'place') k = 'p' + ep + '-' + d.round + '-' + d.n;
    else if (d.phase === 'prove') k = 'v' + ep + '-' + d.round;
    else if (d.phase === 'pick') k = 'k' + ep + '-' + d.round;
    if (!S && d.phase === 'prove' && d.prover === me && LK.pfKey !== k) { LK.pfKey = k; LK.pf = sanePf(myRec(d.round).pf); LK.act = -1; }
    if (k === LK.gKey) return d;
    var was = LK.gKey;
    var waitAck = !S && d.phase === 'prove' && d.prover === me && LK.callAck !== k;
    LK.gKey = k; LK.gAt = k && !waitAck ? Date.now() : 0; LK.pend = []; LK.draft = null; LK.sel = -1; LK.arm = ''; LK.drag = false;
    if (S) return d;
    if (d.phase === 'place') A.say(d.mover === me ? '내 차례예요' : '');
    else if (d.phase === 'prove') A.say(d.prover === me ? (waitAck ? '상대가 불가능을 선언했어요. 팝업을 확인한 뒤 증명을 시작하세요' : '상대가 불가능을 선언했어요. 5분 안에 모든 색을 이어 보이세요') : '불가능을 선언했어요. 상대가 증명하는 중이에요');
    else if (d.phase === 'pick' && d.prev) A.say(d.prev.win === me ? '이번 라운드를 이겼어요 (' + WHY[d.prev.why] + ')' : '이번 라운드를 졌어요 (' + WHY[d.prev.why] + ')', d.prev.win === me ? 'win' : '');
    else if (d.phase === 'end' && was) A.say(d.forfeit ? (d.winner === me ? '상대가 나가서 내가 이겼어요' : '게임 중에 나가 있어서 졌어요') : d.winner === me ? '내가 이겼어요!' : '상대가 이겼어요', 'win');
    return d;
  }
  function saveSolo() {
    if (!LK.solo) return;
    try {
      var data = LK.solo === 'puzzle'
        ? { solo: 'puzzle', bn: LK.bn, nb: LK.nb, sh: LK.sh, diff: LK.diff, name: LK.name, seed: LK.seed, pz: LK.pz, pf: LK.pf, pzId: LK.pzId, pzStreak: LK.pzStreak, dailyDate: LK.dailyDate }
        : { solo: 'ai', bn: LK.bn, nb: LK.nb, sh: LK.sh, diff: LK.diff, lim: LK.lim, name: LK.name, epoch: LK.epoch, seed: LK.seed, rec: LK.rec, aiRec: LK.aiRec, gKey: LK.gKey, gAt: LK.gAt, callAck: LK.callAck };
      sessionStorage.setItem('ssd-lk-solo', JSON.stringify(data));
    } catch (e) { /* 저장 못 해도 게임은 된다 */ }
  }
  function commit() { sync(); push(); saveSolo(); render(); if (LK.solo === 'ai') aiSchedule(); }
  /* AI 대전: AI 차례(놓기·증명·선후공)가 오면 잠시 생각한 뒤 자동으로 진행한다 */
  function aiSchedule() {
    if (LK.aiT) { clearTimeout(LK.aiT); LK.aiT = null; }
    if (!on() || LK.solo !== 'ai') return;
    var d = view();
    if (d.phase === 'place' && d.mover === 'B') {
      LK.aiT = setTimeout(function () {
        LK.aiT = null;
        if (!on() || LK.solo !== 'ai' || (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused())) return;
        var cur = view();
        if (cur.phase !== 'place' || cur.mover !== 'B') return;
        var dec = aiDecide(cur, LK.diff, LK.seed ^ (cur.round * 1013) ^ (cur.n * 37), LK.aiPf);
        if (!dec) return;
        if (dec.act === 'call') { aiRecOf(cur.round).call = cur.n; LK.aiPf = null; }
        else if (dec.act === 'put') {
          var r = aiRecOf(cur.round); if (!Array.isArray(r.t)) r.t = [];
          r.t[cur.n >> 1] = dec.t; LK.aiPf = dec.pf || null;
        }
        commit();
      }, 650);
    } else if (d.phase === 'prove' && d.prover === 'B') {
      var pf = LK.aiPf && checkProof(d.st, LK.aiPf).ok ? LK.aiPf : null;
      if (!pf) {
        var res = solveBoard(d.st, LK.diff === 'hard' ? 40000 : 25000);
        if (res.ok) pf = res.pf;
      }
      LK.aiPf = null;
      if (!pf) {
        LK.aiDonePf = null; LK.aiAct = -1;
        LK.aiT = setTimeout(function () {
          LK.aiT = null;
          if (!on() || LK.solo !== 'ai' || (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused())) return;
          var cur = view();
          if (cur.phase !== 'prove' || cur.prover !== 'B') return;
          var r = aiRecOf(cur.round);
          r.pf = {}; r.pr = 'no';
          commit();
        }, 900);
        return;
      }
      // AI가 색별로 한 칸씩 선을 잇는 과정을 화면에 차례로 보여 준다
      LK.aiDonePf = pf;
      var steps = [], cols = Object.keys(pf.p).map(Number).sort(function (a, b) { return a - b; });
      cols.forEach(function (k) {
        var path = pf.p[k];
        for (var len = 2; len <= path.length; len++) {
          steps.push({ k: k, slice: path.slice(0, len), x: (len === path.length && pf.x && pf.x[k] !== undefined) ? pf.x[k] : undefined });
        }
      });
      var prog = { p: {}, x: {} }, si = 0, roundNo = d.round;
      function drawNext() {
        LK.aiT = null;
        if (!on() || LK.solo !== 'ai') return;
        if (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused()) { LK.aiPf = pf; return; }
        var cur = view();
        if (cur.phase !== 'prove' || cur.prover !== 'B' || cur.round !== roundNo) return;
        if (si < steps.length) {
          var stp = steps[si++];
          prog.p[stp.k] = stp.slice;
          if (stp.x !== undefined) prog.x[stp.k] = stp.x;
          aiRecOf(roundNo).pf = pfCopy(prog);
          LK.aiAct = stp.k;
          render();
          LK.aiT = setTimeout(drawNext, 110);
        } else {
          LK.aiAct = -1;
          aiRecOf(roundNo).pf = pfCopy(pf);
          A.say('AI가 모든 색을 이었어요! 선 연결을 확인해 보세요');
          render();
          LK.aiT = setTimeout(function () {
            LK.aiT = null;
            if (!on() || LK.solo !== 'ai') return;
            if (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused()) { LK.aiPf = pf; return; }
            var cur2 = view();
            if (cur2.phase !== 'prove' || cur2.prover !== 'B' || cur2.round !== roundNo) return;
            var r = aiRecOf(roundNo);
            r.pf = pfCopy(pf); r.pr = 'ok';
            LK.aiDonePf = null;
            commit();
          }, 1100);
        }
      }
      LK.aiT = setTimeout(drawNext, 450);
    } else if (d.phase === 'pick' && d.picker === 'B') {
      // AI가 진 라운드는 사용자가 라운드 결과와 증명 선을 확인한 뒤 '다음 라운드 진행'을 눌러 넘어가게 한다
      return;
    }
  }

  /* 상대가 방에서 나갔다: 시작 전이면 자리를 비우고(방장이 나갔으면 방이 사라진다), 게임 중이면 나간 사람이 진다 */
  function gone() {
    if (LK.role === 'S' || !LK.R) return;
    if (started()) { if (LK.fw !== LK.epoch && view().phase !== 'end') { LK.fw = LK.epoch; commit(); } return; }
    if (LK.role === 'A') { LK.oppPid = ''; LK.lastOpp = null; LK.oppAway = false; LK.oppLeft = false; LK.awayAt = 0; commit(); }
    else leave().then(function () { A.showList(); A.say('방장이 나가서 방이 사라졌어요', 'bad'); });
  }
  function tick() {
    if (!on() || !LK.R || LK.left) return;
    if (LK.role === 'S') { sync(); push(); render(); return; }
    if (LK.oppPid && !LK.oppLeft && LK.R.peers().some(function (p) { var q = p.presence || {}; return !p.sameTab && q.g === 'lk' && q.code === LK.code && pidOf(q) === LK.oppPid && q.left; })) {
      LK.oppLeft = true; gone();
      if (!on() || !LK.R) return;
    }
    var o = opp();
    if (o) {
      var ep = +o.epoch || 0;
      if (LK.role === 'B') { if (typeof o.rn === 'string') LK.rn = o.rn.slice(0, 14); if ([3, 4, 5].indexOf(+o.lim) >= 0) LK.lim = +o.lim; LK.bn = okBn(o.bn); LK.nb = okNb(o.nb); LK.sh = okShape(o.sh); }
      if (ep > LK.epoch) { reset(ep); A.say('새 게임을 준비해요'); }
      if (LK.role === 'B' && o.go === LK.epoch && ep === LK.epoch && LK.seenGo !== LK.epoch) { LK.seenGo = LK.epoch; A.say('시작!'); }
    }
    commit();
  }
  setInterval(function () {
    if (!on() || LK.left) return;
    if (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused()) return;
    if (LK.solo === 'puzzle') {
      if (LK.pz && !LK.pz.solved) { var pel = $('lkLeft'); if (pel) pel.textContent = A.dclock(Date.now() - LK.pz.t0); }
      if (LK.arm && Date.now() - LK.armAt > 4000) { LK.arm = ''; render(); }
      return;
    }
    A.setGauge('lkGauge', leftFrac(), msLeft());
    var el = $('lkLeft'); if (el) el.textContent = A.dclock(msLeft());
    if (LK.arm && Date.now() - LK.armAt > 4000) { LK.arm = ''; render(); }
    if (LK.role === 'S' || (!LK.R && LK.solo !== 'ai')) return;
    // 시작 전이든 게임 중이든, 연결만 끊긴 상대는 3분 기다린다(폰 화면이 꺼지거나 다른 앱으로 넘어간 것일 수 있다)
    if (LK.R && LK.oppAway && LK.R.clock() - LK.awayAt > AWAY_MS) { LK.awayAt = LK.R.clock(); gone(); return; }
    if (LK.R && LK.role === 'B' && !LK.lastOpp && LK.R.clock() > AWAY_MS && !peerOf('A')) {
      leave().then(function () { A.showList(); A.say('방을 찾지 못했어요. 방장이 나갔을 수 있어요', 'bad'); }); return;
    }
    // 불가능 선언 팝업을 1분 동안 확인하지 않으면 저절로 증명을 시작한다(상대가 끝없이 기다리지 않게)
    if (LK.R && !LK.gAt && LK.gKey.charAt(0) === 'v') {
      if (LK.ackKey !== LK.gKey) { LK.ackKey = LK.gKey; LK.ackAt = Date.now(); }
      else if (Date.now() - LK.ackAt >= 60000) act('callack');
      return;
    }
    if (!LK.gAt || Date.now() - LK.gAt < curLim()) return;
    // 단계 시간이 끝났다
    var d = view(), me = LK.role;
    if (d.phase === 'place' && d.mover === me) { myRec(d.round).out = d.n; commit(); }
    else if (d.phase === 'prove' && d.prover === me) { var r = myRec(d.round); r.pf = LK.pf; r.pr = 'no'; commit(); }
    else if (d.phase === 'pick' && d.picker === me) { myRec(d.round).pk = 'f'; commit(); }
  }, 250);

  /* 혼자하기: AI 대전 또는 퍼즐 모드 시작 */
  function newPuzzle(fixedSeed) {
    if (A.showResult) A.showResult(null);
    setBoard(LK.bn, LK.nb, LK.sh);
    LK.seed = typeof fixedSeed === 'number' ? fixedSeed : (typeof window.__lkSeed === 'number' ? window.__lkSeed : Math.floor(Math.random() * 2147483647));
    if (typeof fixedSeed !== 'number') LK.dailyDate = '';
    var pz = genPuzzle(LK.seed, LK.diff);
    LK.pzId++;
    LK.pz = { st: pz.st, sol: pz.sol, shape: pz.shape, walls: pz.walls, pairs: pz.pairs, solved: false, revealed: false, t0: Date.now(), tEnd: 0 };
    LK.pf = { p: {}, x: {} }; LK.act = -1; LK.arm = ''; LK.drag = false;
    if (root.SSDUX) root.SSDUX.sfx('deal');
    A.say(LK.dailyDate ? ('📅 ' + LK.dailyDate + ' 오늘의 컬러링크 퍼즐! 모든 색을 6칸 이상 길로 이으세요') : '모든 색을 6칸 이상 길로 겹치지 않게 이으세요');
    saveSolo();
    render();
  }
  async function startSolo(kind, opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (LK.R || LK.status || LK.solo) await leave();
    LK.solo = kind === 'puzzle' ? 'puzzle' : 'ai';
    LK.role = 'A'; LK.name = A.myName() || '나';
    LK.bn = okBn(opt.bn); LK.nb = okNb(opt.nb); LK.sh = okShape(opt.sh);
    LK.diff = okDiff(opt.diff);
    LK.dailyDate = opt.dailyDate || '';
    if (opt.lim) LK.lim = opt.lim;
    A.setMode('link');
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'watch'); b.add('link');
    if (LK.solo === 'puzzle') {
      LK.pzStreak = 0;
      newPuzzle(typeof opt.dailySeed === 'number' ? opt.dailySeed : undefined);
    } else {
      LK.rec = []; LK.aiRec = []; LK.aiPf = null;
      LK.seed = typeof window.__lkSeed === 'number' ? window.__lkSeed : Math.floor(Math.random() * 2147483647);
      A.say('AI 대전 시작! (' + DIFF[LK.diff] + ')');
      commit();
    }
  }

  async function start(role, code, opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (LK.R || LK.status || LK.solo) await leave();
    if (opt.restore) restore(opt.restore);
    else { LK.made = !!opt.made; if (opt.lim) LK.lim = opt.lim; LK.rn = opt.rn || ''; LK.ph = opt.ph || ''; if (opt.made) { LK.bn = okBn(opt.bn); LK.nb = okNb(opt.nb); LK.sh = okShape(opt.sh); } }
    A.setMode('link'); LK.role = role; LK.code = code;
    var b = document.body.classList; b.remove('home', 'race', 'ctl'); b.add('link'); b.toggle('watch', role === 'S');
    if (LK.lockCode !== code) { LK.oppPid = ''; LK.lockCode = code; }
    if (!LK.pid) LK.pid = A.newCode() + A.newCode() + A.newCode();
    if (!LK.name) LK.name = A.myName();
    if (!(role === 'A' && LK.made)) try { history.replaceState(null, '', '#' + (role === 'S' ? 'x-' : 'c-') + code); } catch (e) { /* 주소를 못 바꿔도 된다 */ }
    LK.R = null; LK.status = 'connecting';
    render();
    var room = await A.getRoom(), R = null;
    if (!room) { LK.status = 'noroom'; render(); return; }
    try { R = await room.join('ssd-' + code); } catch (e) { LK.status = 'noroom'; render(); return; }
    if (!on() || LK.code !== code || LK.status !== 'connecting') { try { R.leave(); } catch (e) { /* 그새 나갔다 */ } return; }
    LK.R = R; LK.status = ''; LK.last = '';
    LK.unsub = R.onPeers(tick);
    push(); tick();
  }
  async function leave() {
    clearReview();
    if (root.SSDUX && root.SSDUX.setTurnAlert) root.SSDUX.setTurnAlert(false);
    if (A && A.showResult) A.showResult(null);
    syncCallPop(null);
    if (LK.pushT) { clearTimeout(LK.pushT); LK.pushT = null; }
    if (LK.aiT) { clearTimeout(LK.aiT); LK.aiT = null; }
    // 선수가 스스로 나갈 때는 '나갔다'를 먼저 알린다
    if (LK.R && LK.role !== 'S') { LK.left = true; push(); await new Promise(function (r) { setTimeout(r, 300); }); }
    try { if (LK.unsub) LK.unsub(); } catch (e) { /* 이미 끊김 */ }
    try { if (LK.R) await LK.R.leave(); } catch (e) { /* 이미 끊김 */ }
    Object.assign(LK, fresh());
    document.body.classList.remove('watch', 'link');
    try { sessionStorage.removeItem('ssd-lk'); sessionStorage.removeItem('ssd-lk-solo'); } catch (e) { /* 없음 */ }
    if (/^#[cx]-/.test(location.hash || '')) try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
  }
  function joinUrl() { return location.href.split('#')[0] + '#c-' + LK.code + (LK.ph ? '-' + LK.ph : ''); }

  /* ---------- 그리기 ---------- */
  function stone(k, cls) { return '<i class="lkst' + (cls || '') + '" style="background:' + HEX[k] + ';color:' + INK[k] + '">' + NAMES[k] + '</i>'; }
  var cx = function (c) { return (c % N) + 0.5; }, cy = function (c) { return ((c / N) | 0) + 0.5; };
  function svgInner(pf, act) {
    var h = '', k, top = '';
    for (k in pf.p) {
      var p = pf.p[k], line = '<polyline class="lkl' + (+k === act ? ' on' : '') + '" data-k="' + k + '" data-n="' + p.length + '" stroke="' + HEX[k] + '" points="' + p.map(function (c) { return cx(c) + ',' + cy(c); }).join(' ') + '"/>';
      if (+k === act) top = line; else h += line;
    }
    h += top;
    for (k in pf.x) h += '<g class="lkx" data-k="' + k + '"><circle cx="' + cx(pf.x[k]) + '" cy="' + cy(pf.x[k]) + '" r=".35" fill="' + HEX[k] + '" stroke="#ecd7a4" stroke-width=".05" stroke-dasharray=".12 .08"/><text x="' + cx(pf.x[k]) + '" y="' + cy(pf.x[k]) + '" fill="' + INK[k] + '">' + NAMES[k] + '</text></g>';
    return h;
  }
  function syncCallPop(d, callerHtml) {
    var el = $('lkCallPop');
    if (!d || !needCallAck(d)) { if (el) el.hidden = true; return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'lkCallPop';
      el.className = 'pop';
      document.body.appendChild(el);
    }
    var html = '<div class="popin lkcall-pop" role="dialog" aria-modal="true" aria-label="불가능 선언 알림">'
      + '<div class="lkcall-ico" aria-hidden="true">🚨</div>'
      + '<p class="rttl">불가능 선언</p>'
      + '<p class="lkcall-msg"><b>' + callerHtml + '</b> 님이 불가능선언 하였습니다.<br>증명해주세요.</p>'
      + '<small>확인을 누르면 증명을 시작합니다. 5분 안에 모든 색을 6칸 이상 길로 이어 보이세요.' + (LK.solo ? '' : ' 1분 동안 누르지 않으면 저절로 시작돼요.') + '</small>'
      + '<div class="popacts"><button type="button" class="go" data-lk="callack">확인</button></div>'
      + '</div>';
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
    el.hidden = false;
  }
  function boardHtml(d, o) {
    var st = d.st, hasVoid = st.at.indexOf(-3) >= 0, dr = o.draft || null;
    var h = '<div class="lkb' + (hasVoid ? ' shaped' : '') + '"><div class="lkg' + (o.draw ? ' draw' : '') + '" id="lkGrid" data-n="' + N + '" data-sh="' + (d.shape || 'sq') + '" style="grid-template-columns:repeat(' + N + ',minmax(0,1fr));grid-template-rows:repeat(' + N + ',minmax(0,1fr))">';
    for (var c = 0; c < NN; c++) {
      var at = st.at[c], pk = -1, dk = (dr && dr[0] === c) ? dr[1] : -1;
      if (at === -3) { h += '<div class="lkc void" aria-hidden="true"></div>'; continue; }
      (o.pend || []).forEach(function (x) { if (x[0] === c) pk = x[1]; });
      h += '<button type="button" class="lkc' + (c % N === N - 1 ? ' er' : '') + (c >= NN - N ? ' eb' : '') + (at === -2 ? ' blk' : '') + (dk >= 0 ? ' draft' : '') + (d.lastTurn && d.lastTurn.indexOf(c) >= 0 ? ' lknew' : '') + '" data-c="' + c + '"' + (at >= 0 ? ' data-k="' + at + '"' : pk >= 0 ? ' data-pk="' + pk + '"' : dk >= 0 ? ' data-dk="' + dk + '"' : '') + ' aria-label="' + (((c / N) | 0) + 1) + '행 ' + (c % N + 1) + '열' + (at === -2 ? ' 막힌 칸' : at >= 0 ? ' ' + NAMES[at] : dk >= 0 ? ' ' + NAMES[dk] + ' 선택됨, 한 번 더 누르면 확정' : '') + '">' + (at >= 0 ? stone(at) : pk >= 0 ? stone(pk, ' pd ok1') : dk >= 0 ? stone(dk, ' pd tap2') : '') + '</button>';
    }
    return h + '</div><svg class="lks" id="lkSvg" viewBox="0 0 ' + N + ' ' + N + '" aria-hidden="true">' + svgInner(o.pf, o.act) + '</svg></div>';
  }
  /* 증명 화면의 색 칩: 판에 놓인 색마다 지금 상태를 보여 준다 */
  function chipsHtml(d, pf, act, mine) {
    var chk = checkProof(d.st, pf), h = '';
    for (var k = 0; k < NC; k++) if (d.st.cnt[k]) {
      var r = chk.per[k], txt = r.ok ? '이음 ✓' : !r.len ? '안 이음' : r.done ? r.len + '칸 · 6칸 이상 필요' : (r.len < MINLEN ? r.len + '/' + MINLEN + '칸' : r.len + '칸 · 연결 가능');
      h += '<' + (mine ? 'button type="button" data-lk="col"' : 'span') + ' class="lkchip' + (k === act ? ' on' : '') + (r.ok ? ' ok' : '') + '" data-k="' + k + '" data-st="' + (r.ok ? 'ok' : r.len ? 'part' : 'none') + '">' + stone(k) + '<span>' + txt + '</span></' + (mine ? 'button' : 'span') + '>';
    }
    return h;
  }
  function proveCtrl(d) {
    var pf = LK.pf, k = LK.act, ok = checkProof(d.st, pf).ok, p = k >= 0 ? pf.p[k] || [] : [];
    var canX = k >= 0 && !pfExtra(d.st, pf, k).err && pf.x[k] === undefined;
    return (k >= 0 && d.st.cnt[k] === 1 ? '<button type="button" class="new" data-lk="ext"' + (canX ? '' : ' disabled') + '>여기에 짝 놓기</button>' : '')
      + '<button type="button" class="ghost" data-lk="clr"' + (p.length ? '' : ' disabled') + '>이 색 지우기</button>'
      + '<button type="button" class="ghost" data-lk="clra"' + (Object.keys(pf.p).length ? '' : ' disabled') + '>전부 지우기</button>'
      + '<button type="button" class="go" data-lk="sub"' + (ok ? '' : ' disabled') + '>증명 제출</button>'
      + '<button type="button" class="ghost" data-lk="giveup">' + (LK.arm === 'giveup' ? '한 번 더 누르면 포기해요' : '포기') + '</button>';
  }
  function clearReview() {
    if (LK.review && LK.review.worker) LK.review.worker.terminate();
    LK.review = null;
  }
  function reviewOf(d) {
    var prev = d.prev;
    if (!prev || prev.why !== 'noproof' || d.forfeit) {
      if (LK.review) clearReview();
      return null;
    }
    var key = [d.ep, prev.round, prev.st.at.join(',')].join(':');
    if (LK.review && LK.review.key === key) return LK.review;
    clearReview();
    var rev = LK.review = { key: key, status: 'pending', show: false, worker: null, round: prev.round };
    var size = N;
    function finish(result) {
      if (rev !== LK.review || !on()) return;
      if (rev.worker) rev.worker.terminate();
      rev.worker = null;
      rev.status = result.status; rev.pf = result.pf;
      render();
    }
    function fallback() {
      setTimeout(function () {
        if (rev === LK.review && on() && size === N) finish(reviewProof(prev.st, 20000));
      }, 0);
    }
    if (workerUrl && typeof Worker !== 'undefined') {
      try {
        rev.worker = new Worker(workerUrl);
        rev.worker.onmessage = function (ev) { finish(ev.data); };
        rev.worker.onerror = function (ev) { ev.preventDefault(); fallback(); };
        rev.worker.postMessage({ size: size, st: prev.st });
      } catch (err) { fallback(); }
    } else fallback();
    return rev;
  }
  function reviewHtml(rev, toggle) {
    var text = { pending: '검토 중…', possible: '증명 가능', impossible: '증명 불가능', unknown: '탐색 한도 도달 · 판정 보류' };
    return '<div class="lk-review" role="status"><b>' + (rev.round + 1) + '라운드 AI 최종 검토 · ' + text[rev.status] + '</b>'
      + '<small>실제 증명 결과와 점수는 유지돼요.</small>'
      + (toggle && rev.pf ? '<button type="button" class="ghost" data-lk="review">' + (rev.show ? '제출한 판 보기' : 'AI 해답 보기') + '</button>' : '') + '</div>';
  }

  function render() {
    if (!on()) return;
    var d = view(), me = LK.role, S = me === 'S', e = A.esc, who = '', board = '', ctrl = '';
    var info = LK.solo === 'puzzle' ? ('컬러링크 퍼즐 · ' + DIFF[LK.diff] + ' · 연속 성공 ' + LK.pzStreak)
      : LK.solo === 'ai' ? ('컬러링크 AI 대전 (' + DIFF[LK.diff] + ') · ' + boardTxt())
      : (S ? '관전 화면' : '컬러링크') + ' · ' + (LK.rn || '방 ' + LK.code) + (S ? '' : ' · ' + LK.name) + (LK.oppAway ? ' · 상대 연결이 끊겼어요(돌아오면 이어져요)' : '');
    var name = function (r) {
      if (LK.solo === 'ai') return r === 'A' ? e(LK.name || '나') : 'AI (' + DIFF[LK.diff] + ')';
      return S ? e(nm(r === 'A' ? d.a : d.b, r)) : r === me ? e(LK.name || me) : e(nm(d.o, r));
    };
    var mine = function (r) { return !S && r === me; };
    var back = S ? '<button type="button" class="ghost" data-act="home">게임하러 가기</button>' : '';
    if (LK.solo === 'puzzle' && LK.pz) {
      syncCallPop(null);
      var pz = LK.pz, mapTagP = (d.shape && d.shape !== 'sq' ? ' · ' + SHAPES[d.shape] : '') + ' · 벽 ' + (d.walls ? d.walls + '개' : '없음') + wallNote(LK.nb, d.walls);
      var elap = A.dclock((pz.solved ? pz.tEnd : Date.now()) - pz.t0);
      var subP = LK.bn + '×' + LK.bn + mapTagP + ' · ' + pz.pairs + '색 · 경과 <span id="lkLeft">' + elap + '</span>';
      who = (pz.solved ? (pz.revealed ? '정답 보기' : '퍼즐 완성!') : '모든 색을 6칸 이상 길로 이으세요') + '<small>' + subP + '</small>';
      var pDraw = !pz.solved, pAct = pDraw ? LK.act : -1;
      var belowP = '<div class="lkp" id="lkChips">' + chipsHtml(d, LK.pf, pAct, pDraw) + '</div><small class="lktip">' + (pDraw ? '색을 고르거나 판의 말을 눌러 칸을 끌어 선을 이으세요. 양 끝 말 포함 6칸 이상이어야 짝에 이어져요.' : '다음 퍼즐에 도전하거나 다시 풀어 보세요.') + '</small>';
      if (pDraw) {
        var curP = LK.act >= 0 ? (LK.pf.p[LK.act] || []) : [];
        ctrl = '<button type="button" class="ghost" data-lk="clr"' + (curP.length ? '' : ' disabled') + '>이 색 지우기</button>'
          + '<button type="button" class="ghost" data-lk="clra"' + (Object.keys(LK.pf.p).length ? '' : ' disabled') + '>전부 지우기</button>'
          + '<button type="button" class="ghost" data-lk="pzsol">' + (LK.arm === 'pzsol' ? '한 번 더 누르면 정답 표시' : '정답 보기') + '</button>'
          + '<button type="button" class="new" data-lk="pznext">새 퍼즐</button>';
      } else {
        ctrl = '<button type="button" class="go" data-lk="pznext">다음 퍼즐</button><button type="button" class="ghost" data-lk="pzretry">다시 풀기</button><button type="button" class="ghost" data-lk="respop">결과 보기</button><button type="button" class="ghost" data-lk="tolist">대기방으로</button>';
      }
      board = '<div class="lklayout"><div class="lkleft">' + boardHtml(d, { pf: LK.pf, act: pAct, draw: pDraw, pend: [] }) + '</div>' + (belowP ? '<div class="lkright">' + belowP + '</div>' : '') + '</div>';
      if (LK.drag && pDraw && $('lkSvg') && $('lkChips')) {
        $('lkSvg').innerHTML = svgInner(LK.pf, pAct); $('lkChips').innerHTML = chipsHtml(d, LK.pf, pAct, true); $('ctrl').innerHTML = ctrl;
        return;
      }
      A.paint(who, board, ctrl, info, false, {});
      if (LK.shake >= 0) { var pcell = document.querySelector('.lkc[data-c="' + LK.shake + '"]'); if (pcell) pcell.classList.add('no'); LK.shake = -1; }
      if (A.showResult) {
        if (pz.solved) {
          var pzShare = '악마들의 계획 · ' + (LK.dailyDate ? ('오늘의 컬러링크 퍼즐 (' + LK.dailyDate + ')') : ('컬러링크 퍼즐 ' + LK.bn + '×' + LK.bn)) + '\n' + (pz.revealed ? '정답 확인' : ('클리어! · ' + elap + ' · 연속 ' + LK.pzStreak));
          A.showResult({
            key: 'lkpz-' + LK.pzId + '-' + (pz.revealed ? 'r' : 's') + '-' + LK.seed,
            title: pz.revealed ? '정답을 확인했어요' : (LK.dailyDate ? '📅 오늘의 컬러링크 퍼즐 완성!' : '퍼즐 완성! 승리했어요'),
            sub: LK.bn + '×' + LK.bn + mapTagP + ' · ' + DIFF[LK.diff] + ' · 걸린 시간 ' + elap + ' · 연속 성공 ' + LK.pzStreak,
            stat: !pz.revealed ? { game: 'link', outcome: 'win', diff: LK.diff, daily: !!LK.dailyDate, dailyDate: LK.dailyDate, dailyNote: elap } : null,
            shareText: pzShare,
            actions: [
              { label: '다음 게임 진행 (새 퍼즐)', cls: 'go', onClick: function () { newPuzzle(); } },
              { label: '레벨 · 옵션 변경', cls: 'new', onClick: function () { if (A.openMake) A.openMake({ kind: 'link', lkMode: 'puzzle', diff: LK.diff, bn: LK.bn, nb: LK.nb, sh: LK.sh }); } },
              { label: '대기실로 이동', cls: 'ghost', onClick: function () { leave().then(function () { A.showList(); }); } }
            ]
          });
        } else A.showResult(null);
      }
      return;
    }
    var avOf = function (r, cls) {
      if (LK.solo === 'ai') return avTag(r === 'A' ? myAv() : aiAv('AI'), r === 'A' ? (LK.name || '나') : 'AI', cls || 'xs');
      if (S) { var p = r === 'A' ? d.a : d.b; return avTag(p && p.av, name(r), cls || 'xs'); }
      return avTag(r === me ? myAv() : (d.o && d.o.av), name(r), cls || 'xs');
    };
    var topG = null;
    if (d.phase === 'noroom') {
      board = '<div class="curtain"><p>지금은 연결할 수 없어요</p><small>인터넷 연결을 확인하고 처음으로 돌아가 다시 시도해 주세요.</small></div>';
    } else if (d.phase === 'full') {
      var fa = peerOf('A') || LK.lastOpp;
      board = '<div class="curtain"><p>' + (fa && !fa.opp ? '비밀번호가 필요한 방이에요</p><small>목록에서 이 방을 고르면 비밀번호를 넣을 수 있어요. 구경은 비밀번호 없이 할 수 있어요.' : '이 방은 이미 두 사람이 게임 중이에요</p><small>관전 화면으로 구경할 수 있어요') + '</small><button type="button" class="go" data-lk="towatch">관전 화면 보기</button><button type="button" class="ghost" data-lk="tolist">목록으로</button></div>';
    } else if (d.phase === 'connecting' || d.phase === 'wait') {
      if (S) board = '<div class="curtain"><p>방 ' + e(LK.code) + ' 관전 준비 중</p><small>' + (LK.R ? '선수들이 들어오면 여기에 보여요' : '연결 중…') + '</small></div>';
      else if (me === 'A') board = '<div class="curtain"><p class="invite">컬러링크 방을 만들었어요</p><div class="code" data-code="' + e(LK.code) + '">' + e(LK.rn || LK.code) + '</div><small>' + (LK.ph ? '비밀번호 방 · ' : '') + (d.phase === 'connecting' ? '연결 중…' : '대기방 목록에 올라갔어요. 친구가 목록에서 이 방을 골라 들어오면 시작할 수 있어요.') + ' · ' + boardTxt() + '</small><button type="button" class="ghost" data-lk="copy">초대 링크 보내기</button></div>';
      else if (d.phase === 'wait') board = '<div class="curtain"><p>방장을 기다리는 중…</p><small>방장이 다른 앱을 보고 있으면 조금 걸려요. 3분 동안 소식이 없으면 목록으로 돌아가요.</small><button type="button" class="ghost" data-lk="tolist">목록으로</button></div>';
      else board = '<div class="curtain"><p>방 ' + e(LK.code) + '에 들어가는 중</p><small>잠시만 기다려 주세요</small></div>';
    } else if (d.phase === 'lobby') {
      if (S) {
        var ready = !!d.a && !!d.b;
        board = '<div class="curtain"><p>' + (ready ? '두 사람이 모두 입장했어요' : '선수가 들어오기를 기다리는 중') + '</p><div class="pl">' + (d.a ? '<span class="pn">' + avOf('A', 'sm') + name('A') + ' (방장)</span>' : '') + (d.b ? '<span class="pn">' + avOf('B', 'sm') + name('B') + '</span>' : '') + '</div><small>방장이 시작을 누르면 여기에 판이 보여요</small></div>';
      } else {
        var tag = function (r) { return r === 'A' ? ' (방장)' : ''; };
        board = '<div class="curtain"><p>두 사람이 모두 입장했어요</p><div class="pl"><span class="pn me">' + avOf(me, 'sm') + name(me) + tag(me) + '</span><span class="pn">' + avOf(other(me), 'sm') + name(other(me)) + tag(other(me)) + '</span></div><small>' + (me === 'A' ? '시작을 누르면 1라운드가 열려요. 선공은 무작위로 정해져요.' : '방장이 시작을 누르면 1라운드가 열려요.') + ' ' + boardTxt() + ' · 놓기는 차례마다 ' + LK.lim + '분, 3점을 먼저 따면 이겨요.</small>' + (me === 'A' ? '<button type="button" class="go" data-lk="go">시작</button>' : '') + '</div>';
      }
    } else {
      var want = S ? cfgOf(d.a).nb : LK.nb;   // 관전 화면은 방장이 올린 설정을 본다
      var mapTag = (d.shape && d.shape !== 'sq' ? ' · ' + SHAPES[d.shape] : '') + (typeof d.walls === 'number' && (want === -1 || want > d.walls) ? ' · 벽 ' + (d.walls ? d.walls + '개' : '없음') + wallNote(want, d.walls) : '');
      var sc = d.score, first = S ? 'A' : me, sub = (d.round + 1) + '라운드' + mapTag + ' · ' + avOf(first, 'xs') + ' ' + name(first) + ' ' + sc[first] + ' : ' + sc[other(first)] + ' ' + avOf(other(first), 'xs') + ' ' + name(other(first)) + ' · 3점 먼저';
      var away = S ? (d.awayA ? ' · ' + name('A') + ' 님 연결 끊김' : '') + (d.awayB ? ' · ' + name('B') + ' 님 연결 끊김' : '') : '';
      var review = reviewOf(d);
      var pf = d.pf, actK = -1, draw = false, pend = [], draft = null, below = '';
      if (d.phase === 'place') {
        var my = mine(d.mover), single = unpairedOf(d.st);
        var pairedDone = single < 0 || LK.pend.some(function (x) { return x[1] === single; });
        if (my && single >= 0 && !pairedDone && LK.pend.length < d.need) LK.sel = single;
        var myTitle = !d.need ? '놓을 말이 없어요 · 불가능을 선언하세요'
          : LK.draft ? '내 차례 · ‘' + NAMES[LK.draft[1]] + '’ 같은 칸을 한 번 더 누르면 확정'
          : single >= 0 && !pairedDone ? '내 차례 · 먼저 ‘' + NAMES[single] + '’ 짝 칸을 두 번 누르세요' + (d.need === 2 ? ' (이후 새 색 1개)' : '')
          : single >= 0 ? '내 차례 · 이제 새 색 1개를 골라 두 번 누르세요'
          : '내 차례 · 색을 고르고 놓을 칸을 두 번 누르세요';
        who = (my ? myTitle : name(d.mover) + ' 님 차례' + (S ? ' · 말 ' + d.need + '개' : ' · 기다려 주세요')) + '<small>' + sub + away + '</small>';
        topG = { id: 'lkGauge', clock: LK.gKey||null, f: leftFrac(), ms: msLeft(), label: my ? '내 차례 남은 시간' : '차례 남은 시간' };
        if (my) {
          pend = LK.pend;
          draft = LK.draft;
          var usedK = pend.map(function (x) { return x[1]; });
          for (var k = 0; k < NC; k++) {
            var leftN = 2 - d.st.cnt[k] - (usedK.indexOf(k) >= 0 ? 1 : 0);
            var allowed = single < 0 ? (d.st.cnt[k] === 0) : (!pairedDone ? (k === single) : (d.st.cnt[k] === 0));
            var dis = !allowed || d.st.cnt[k] >= 2 || usedK.indexOf(k) >= 0 || pend.length >= d.need;
            below += '<button type="button" class="lkchip' + (k === LK.sel ? ' on' : '') + '" data-lk="pal" data-k="' + k + '"' + (dis ? ' disabled' : '') + ' aria-label="' + NAMES[k] + ' 색 말, ' + leftN + '개 남음">' + stone(k) + '<span>×' + leftN + '</span></button>';
          }
          var tipTxt = single >= 0
            ? '먼저 이전 차례의 ‘' + NAMES[single] + '’ 짝을 놓을 칸을 두 번 눌러 확정한 뒤, 새 색 1개를 골라 두 번 눌러 확정하세요. 확정한 첫 말은 다시 누르면 거둬요.'
            : '색을 고르고 빈 칸을 한 번 누르면 미리보기, 같은 칸을 한 번 더 누르면 즉시 확정돼요.';
          below = '<div class="lkp" id="lkPal">' + below + '</div><small class="lktip">' + tipTxt + (d.n >= 1 ? ' 상대가 놓은 판을 풀 수 없다고 보면 말을 놓지 말고 불가능을 선언하세요.' : '') + '</small>';
          ctrl = '<button type="button" class="ghost" data-lk="undopend"' + (pend.length ? '' : ' disabled') + '>첫 말 거두기</button>'
            + (d.n >= 1 ? '<button type="button" class="ghost" data-lk="call"' + (pend.length ? ' disabled' : '') + '>' + (LK.arm === 'call' ? '한 번 더 누르면 선언해요' : '불가능 선언') + '</button>' : '');
        } else {
          below = '<div class="lkwait"><b>' + avOf(d.mover, 'sm') + ' ' + name(d.mover) + ' 님 차례</b><span>' + (S ? '말 ' + d.need + '개를 놓는 중이에요.' : '상대가 말을 고르는 중이에요. 잠시만 기다려 주세요.') + '</span></div>';
        }
      } else if (d.phase === 'prove') {
        var mp = mine(d.prover), waitAck = needCallAck(d);
        if (mp) { pf = LK.pf; actK = LK.act; draw = !waitAck; }
        else if (LK.solo === 'ai' && d.prover === 'B') { actK = LK.aiAct; }
        who = (mp ? (waitAck ? '불가능 선언 도착 · 팝업을 확인하세요' : '증명하세요 · 색마다 선을 이어요') : name(d.prover) + ' 님이 증명하는 중') + '<small>' + sub + ' · ' + name(d.caller) + ' 님이 불가능을 선언' + away + '</small>';
        topG = { id: 'lkGauge', clock: waitAck?null:(LK.gKey||null), f: waitAck ? 1 : leftFrac(), ms: waitAck ? curLim() : msLeft(), label: waitAck ? '증명 남은 시간 (확인 후 시작)' : '증명 남은 시간' };
        below = '<div class="lkp" id="lkChips">' + chipsHtml(d, pf, actK, mp && !waitAck) + '</div><small class="lktip">' + (mp ? '색을 고른 뒤 그 색 말에서 시작해 칸을 끌거나 하나씩 눌러 선을 이으세요. 양 끝 말을 포함해 6칸 이상이어야 하고(6칸이 안 되면 짝에 이어지지 않아요), 선끼리 겹칠 수 없어요. 하나만 놓인 색은 선 끝에 짝을 놓아요.' : '모든 색을 겹치지 않는 6칸 이상의 선으로 이으면 증명 성공이에요.') + '</small>';
        if (mp) ctrl = waitAck ? '' : proveCtrl(d);
        else if (LK.solo === 'ai' && d.prover === 'B' && LK.aiDonePf) ctrl = '<button type="button" class="ghost" data-lk="aiskip">선 연결 바로 보기</button>';
      } else {
        var pv = d.prev, res = pv ? (pv.round + 1) + '라운드 · ' + name(pv.win) + ' 님 승리! (' + WHY[pv.why] + ')' : '';
        if (d.phase === 'pick') {
          var aiWaitNext = LK.solo === 'ai' && d.picker === 'B';
          who = res + '<small>' + sub + ' · ' + (mine(d.picker) ? '다음 라운드의 선공·후공을 고르세요' : aiWaitNext ? '이번 라운드 결과를 확인한 뒤 다음 라운드를 시작하세요' : name(d.picker) + ' 님이 선공·후공을 고르는 중') + away + '</small>';
          if (!aiWaitNext) topG = { id: 'lkGauge', clock: LK.gKey||null, f: leftFrac(), ms: msLeft(), label: '선후공 선택 남은 시간' };
          if (mine(d.picker)) ctrl = '<button type="button" class="go" data-lk="pkf">선공으로 시작</button><button type="button" class="go" data-lk="pks">후공으로 시작</button>';
          else if (aiWaitNext) ctrl = '<button type="button" class="go" data-lk="ainext">다음 라운드 진행</button>';
        } else {
          who = (d.forfeit ? name(d.winner) + ' 님 승리 (상대가 나감)' : '게임 끝 · ' + name(d.winner) + ' 님 우승') + '<small>' + avOf(first, 'xs') + ' ' + name(first) + ' ' + sc[first] + ' : ' + sc[other(first)] + ' ' + avOf(other(first), 'xs') + ' ' + name(other(first)) + (res && !d.forfeit ? ' · ' + res : '') + away + '</small>';
          if (me === 'A') ctrl = '<button type="button" class="go" data-lk="new">새 게임</button>';
          if (!S) ctrl += '<button type="button" class="ghost" data-lk="respop">결과 보기</button>';
        }
        if (review && review.show) pf = review.pf;
        var winBox = (d.phase === 'pick' && pv)
          ? ('<div class="lkrwin" role="status"><span class="lkrwin-hd">🏆 ' + (pv.round + 1) + '라운드 종료</span>'
            + '<div class="lkrwin-who">' + avOf(pv.win, 'sm') + '<b>' + name(pv.win) + ' 님 승리!</b></div>'
            + '<small class="lkrwin-why">' + e(WHY[pv.why] || '') + ' · 현재 점수 ' + name(first) + ' ' + sc[first] + ' : ' + sc[other(first)] + ' ' + name(other(first)) + '</small>'
            + '<small class="lkrwin-next">' + (mine(d.picker) ? '다음 라운드의 선공·후공을 선택해 진행하세요.' : aiWaitNext ? '승자를 확인한 뒤 [다음 라운드 진행]을 누르세요.' : (name(d.picker) + ' 님이 다음 라운드 선후공을 고르고 있어요.')) + '</small></div>')
          : '';
        if (pv) below = winBox + (review ? reviewHtml(review, true) : '') + '<div class="lkp" id="lkChips">' + chipsHtml(d, pf, -1, false) + '</div>';
      }
      if (review && (d.phase === 'place' || d.phase === 'prove')) below += reviewHtml(review, false);
      if (LK.solo === 'ai') ctrl += '<button type="button" class="ghost" data-lk="tolist">그만하기</button>';
      board = '<div class="lklayout"><div class="lkleft">' + boardHtml(d, { pf: pf, act: actK, draw: draw, pend: pend, draft: draft }) + '</div><div class="lkright">' + (below || '<div class="lkwait"><b>' + (d.phase === 'end' ? '게임 종료' : '대기 중') + '</b><span>판 상태를 확인하세요.</span></div>') + '</div></div>';
      // 끄는 동안에는 판을 새로 만들지 않고 선과 칩만 바꾼다(손가락 밑의 칸이 사라지면 끌기가 끊긴다)
      if (LK.drag && draw && $('lkSvg') && $('lkChips')) {
        $('lkSvg').innerHTML = svgInner(pf, actK); $('lkChips').innerHTML = chipsHtml(d, pf, actK, true); $('ctrl').innerHTML = ctrl;
        return;
      }
    }
    if (!S && d.phase !== 'end' && root.SSDUX && root.SSDUX.linkAlertsSupported && root.SSDUX.linkAlertsSupported()) {
      ctrl += '<button type="button" class="ghost lk-alert" data-lk="alerts" aria-pressed="' + root.SSDUX.linkAlertsEnabled() + '">기기 알림 ' + (root.SSDUX.linkAlertsEnabled() ? '켜짐' : '꺼짐') + '</button>';
    }
    A.paint(who, board, ctrl + back, info, false, {}, topG);
    syncCallPop(d.phase === 'prove' && mine(d.prover) ? d : null, d.phase === 'prove' ? name(d.caller) : '');
    if (root.SSDUX && !S) {
      var myTurnLk = (d.phase === 'place' && mine(d.mover)) || (d.phase === 'prove' && mine(d.prover)) || (d.phase === 'pick' && mine(d.picker));
      var message = d.phase === 'prove' ? '증명할 차례예요' : d.phase === 'pick' ? '선공·후공을 고르세요' : '말을 놓을 차례예요';
      root.SSDUX.setTurnAlert(myTurnLk, '컬러링크 · ' + message, myTurnLk ? LK.gKey : '');
    }
    if (LK.shake >= 0) { var cell = document.querySelector('.lkc[data-c="' + LK.shake + '"]'); if (cell) cell.classList.add('no'); LK.shake = -1; }
    if (A.showResult) {
      if (!S && d.phase === 'end') {
        var winRaw = LK.solo === 'ai' ? (d.winner === 'A' ? (LK.name || '나') : 'AI (' + DIFF[LK.diff] + ')') : (d.winner === me ? (LK.name || me) : nm(d.o, other(me)));
        var myRaw = LK.solo === 'ai' ? (LK.name || '나') : (LK.name || me);
        var oppRaw = LK.solo === 'ai' ? ('AI (' + DIFF[LK.diff] + ')') : nm(d.o, other(me));
        var histHtml = d.hist && d.hist.length ? '<ol>' + d.hist.map(function (h) {
          var wnm = LK.solo === 'ai' ? (h.win === 'A' ? myRaw : oppRaw) : (h.win === me ? myRaw : oppRaw);
          return '<li class="' + (h.win === me ? 'me' : '') + '"><b>' + (h.round + 1) + 'R</b><span>' + avOf(h.win, 'xs') + ' ' + e(wnm) + ' 승</span><em>' + e(WHY[h.why] || '') + '</em></li>';
        }).join('') + '</ol>' : '';
        var rActs = [];
        if (me === 'A') rActs.push({ label: '다음 게임 진행 (같은 설정)', cls: 'go', onClick: function () { act('new'); } });
        if (LK.solo === 'ai') {
          rActs.push({ label: '레벨 · 옵션 변경', cls: 'new', onClick: function () { if (A.openMake) A.openMake({ kind: 'link', lkMode: 'ai', diff: LK.diff, bn: LK.bn, nb: LK.nb, sh: LK.sh, lim: LK.lim }); } });
        } else {
          rActs.push({ label: '레벨 · 옵션 변경 (새 방)', cls: 'new', onClick: function () { if (A.openMake) A.openMake({ kind: 'link', lkMode: 'online', bn: LK.bn, nb: LK.nb, sh: LK.sh, lim: LK.lim }); } });
        }
        rActs.push({ label: '대기실로 이동', cls: 'ghost', onClick: function () { leave().then(function () { A.showList(); }); } });
        var lkWon = LK.solo === 'ai' ? (d.winner === 'A') : (d.winner === me);
        var lkShare = '악마들의 계획 · 컬러링크 (' + boardTxt() + ')\n' + (lkWon ? '승리!' : '패배') + ' ' + d.score[me] + ':' + d.score[other(me)];
        A.showResult({
          key: 'lkend-' + (LK.solo || LK.code) + '-' + LK.epoch + '-' + LK.seed,
          title: d.forfeit ? (winRaw + ' 님 승리! (상대가 나감)') : (winRaw + ' 승리!'),
          sub: '최종 점수 ' + myRaw + ' ' + d.score[me] + ' : ' + d.score[other(me)] + ' ' + oppRaw + ' · ' + boardTxt(),
          list: (review ? reviewHtml(review, false) : '') + histHtml,
          stat: { game: 'link', outcome: lkWon ? 'win' : 'lose', diff: LK.solo === 'ai' ? LK.diff : '' },
          shareText: lkShare,
          actions: rActs
        });
      } else A.showResult(null);
    }
  }

  /* ---------- 입력 ---------- */
  function act(a, b) {
    var d = view(), me = LK.role, k = b && b.dataset.k !== undefined ? +b.dataset.k : -1, r;
    if (a === 'review' && LK.review && LK.review.pf && (d.phase === 'pick' || d.phase === 'end')) {
      LK.review.show = !LK.review.show; render(); return;
    }
    if (a === 'alerts') { root.SSDUX.toggleLinkAlerts(); return; }
    if (a === 'copy') { root.SSDUX.inviteFriend('컬러링크', joinUrl(), A.say); return; }
    if (a === 'towatch') { start('S', LK.code); return; }
    if (a === 'tolist') {
      if (A.confirmNav && LK.role !== 'S' && ['place', 'prove', 'pick', 'puzzle'].indexOf(d.phase) >= 0) {
        A.confirmNav('게임을 그만할까요?', '지금 그만하면 진행 중인 컬러링크 게임이 종료돼요.', '그만하기', function () { leave().then(function () { A.showList(); }); });
        return;
      }
      leave().then(function () { A.showList(); }); return;
    }
    if (a === 'respop') { if (A.reopenResult) A.reopenResult(); return; }
    if (me === 'S' || (!LK.R && !LK.solo)) return;
    if (a === 'ainext' && LK.solo === 'ai' && d.phase === 'pick' && d.picker === 'B') {
      aiRecOf(d.round).pk = Math.random() < 0.55 ? 'f' : 's';
      commit(); return;
    }
    if (a === 'aiskip' && LK.solo === 'ai' && d.phase === 'prove' && d.prover === 'B' && LK.aiDonePf) {
      if (LK.aiT) { clearTimeout(LK.aiT); LK.aiT = null; }
      var r2 = aiRecOf(d.round);
      r2.pf = pfCopy(LK.aiDonePf); r2.pr = 'ok';
      LK.aiDonePf = null; LK.aiAct = -1;
      commit(); return;
    }
    if (LK.solo === 'puzzle') {
      if (a === 'col') { LK.act = k; render(); return; }
      if (a === 'clr') { if (LK.act >= 0) { LK.pf = pfClear(LK.pf, LK.act); saveSolo(); render(); } return; }
      if (a === 'clra') { LK.pf = { p: {}, x: {} }; saveSolo(); render(); return; }
      if (a === 'pzsol' && LK.pz && !LK.pz.solved) {
        if (LK.arm !== 'pzsol') { LK.arm = 'pzsol'; LK.armAt = Date.now(); render(); return; }
        LK.pf = pfCopy(LK.pz.sol); LK.pz.revealed = true; LK.pz.solved = true; LK.pz.tEnd = Date.now(); LK.pzStreak = 0; LK.arm = '';
        saveSolo();
        A.say('정답 길을 표시했어요. 새 퍼즐에 도전해 보세요'); render(); return;
      }
      if (a === 'pznext') { newPuzzle(); return; }
      if (a === 'pzretry' && LK.pz) {
        LK.pf = { p: {}, x: {} }; LK.pz.solved = false; LK.pz.revealed = false; LK.pz.t0 = Date.now(); LK.pz.tEnd = 0; LK.act = -1; LK.arm = '';
        saveSolo();
        A.say('처음부터 다시 이어 보세요'); render(); return;
      }
      return;
    }
    if (a === 'go') {
      if (me !== 'A' || d.phase !== 'lobby' || LK.oppAway) return;
      LK.go = LK.epoch; LK.rec = []; LK.seed = typeof window.__lkSeed === 'number' ? window.__lkSeed : Math.floor(Math.random() * 2147483647);
      A.say('시작!'); commit(); return;
    }
    if (a === 'new') {
      if (me !== 'A' || d.phase !== 'end') return;
      if (LK.solo === 'ai') {
        LK.epoch++; LK.rec = []; LK.aiRec = []; LK.aiPf = null; LK.pend = []; LK.draft = null; LK.sel = -1; LK.callAck = ''; clearReview(); LK.pf = { p: {}, x: {} }; LK.pfKey = ''; LK.act = -1; LK.arm = '';
        LK.seed = typeof window.__lkSeed === 'number' ? window.__lkSeed : Math.floor(Math.random() * 2147483647);
        A.say('새 AI 대전 시작!'); commit(); return;
      }
      var o = opp();
      if (!o || LK.oppAway) { LK.oppPid = ''; LK.lastOpp = null; LK.oppAway = false; LK.oppLeft = false; }
      reset(Math.max(LK.epoch, o ? +o.epoch || 0 : 0) + 1); LK.go = -1;
      A.say('새 게임을 준비해요'); commit(); return;
    }
    if (d.phase === 'place' && d.mover === me) {
      if (a === 'pal') {
        if (LK.sel === k) { LK.sel = -1; LK.draft = null; }
        else { LK.sel = k; if (LK.draft) LK.draft = [LK.draft[0], k]; }
        LK.arm = ''; render(); return;
      }
      if (a === 'undopend') {
        var singleU = unpairedOf(d.st);
        LK.pend = []; LK.draft = null; LK.sel = singleU >= 0 ? singleU : -1; LK.arm = '';
        A.say('놓았던 말을 거두었어요'); render(); return;
      }
      if (a === 'call') {
        if (d.n < 1 || LK.pend.length) return;
        LK.draft = null;
        if (LK.arm !== 'call') { LK.arm = 'call'; LK.armAt = Date.now(); render(); return; }
        myRec(d.round).call = d.n; commit(); return;
      }
    }
    if (d.phase === 'prove' && d.prover === me) {
      if (a === 'callack') {
        LK.callAck = proveKey(d);
        LK.gAt = Date.now();
        if (root.SSDUX && root.SSDUX.sfx) root.SSDUX.sfx('tap');
        A.say('증명을 시작하세요! 5분 안에 모든 색을 6칸 이상 길로 이어 보이세요');
        push(); saveSolo(); render(); return;
      }
      if (needCallAck(d)) return;
      if (a === 'col') { LK.act = k; render(); return; }
      if (a === 'ext') { r = pfExtra(d.st, LK.pf, LK.act); if (r.err) return; setPf(d, r.pf); render(); return; }
      if (a === 'clr') { if (LK.act >= 0) setPf(d, pfClear(LK.pf, LK.act)); render(); return; }
      if (a === 'clra') { setPf(d, { p: {}, x: {} }); render(); return; }
      if (a === 'sub') {
        if (!checkProof(d.st, LK.pf).ok) { A.say('아직 이어지지 않은 색이 있어요', 'bad'); return; }
        r = myRec(d.round); r.pf = pfCopy(LK.pf); r.pr = 'ok'; commit(); return;
      }
      if (a === 'giveup') {
        if (LK.arm !== 'giveup') { LK.arm = 'giveup'; LK.armAt = Date.now(); render(); return; }
        r = myRec(d.round); r.pf = pfCopy(LK.pf); r.pr = 'no'; commit(); return;
      }
    }
    if (d.phase === 'pick' && d.picker === me && (a === 'pkf' || a === 'pks')) { myRec(d.round).pk = a === 'pkf' ? 'f' : 's'; commit(); }
  }
  /* 놓기: 빈 칸을 한 번 누르면 미리보기(draft), 같은 칸을 한 번 더 누르면 즉시 확정 */
  function cellClick(c) {
    var d = view();
    if (LK.role === 'S' || d.phase !== 'place' || d.mover !== LK.role) return;
    var single = unpairedOf(d.st);
    // 2번째 선택: 미리보기(draft) 중인 같은 칸을 한 번 더 누르면 확정
    if (LK.draft && LK.draft[0] === c) {
      var chosen = LK.draft;
      LK.pend.push(chosen);
      LK.draft = null;
      LK.sel = -1;
      LK.arm = '';
      if (LK.pend.length === d.need) {
        var flat = []; LK.pend.forEach(function (x) { flat.push(x[0], x[1]); });
        if (!turnOk(d.st, flat, d.need)) { LK.pend.pop(); A.say('규칙에 맞게 말을 놓아야 해요', 'bad'); render(); return; }
        if (root.SSDUX && root.SSDUX.sfx) root.SSDUX.sfx('stone');
        var rec = myRec(d.round); if (!Array.isArray(rec.t)) rec.t = [];
        rec.t[d.n >> 1] = flat; A.say(''); commit(); return;
      }
      if (root.SSDUX && root.SSDUX.sfx) root.SSDUX.sfx('tap');
      A.say('‘' + NAMES[chosen[1]] + '’ 짝 확정! 이제 아래에서 새 색을 고르고 놓을 칸을 두 번 누르세요');
      render(); return;
    }
    // 2개 놓는 차례에서 이미 확정한 1번째 말을 누르면 취소(거두기)
    var i = -1; LK.pend.forEach(function (x, j) { if (x[0] === c) i = j; });
    if (i >= 0) {
      var removed = LK.pend.splice(i, 1)[0];
      LK.draft = null;
      if (single >= 0 && removed[1] === single) LK.sel = single;
      A.say('놓았던 말을 거두었어요');
      render(); return;
    }
    if (d.st.at[c] !== -1) return;
    if (LK.pend.length >= d.need) { A.say('이번 차례에는 ' + d.need + '개만 놓을 수 있어요', 'bad'); return; }
    var pairedDone = single < 0 || LK.pend.some(function (x) { return x[1] === single; });
    var col = LK.sel;
    if (single >= 0 && !pairedDone) {
      col = single; LK.sel = single;
    } else if (col < 0 && LK.draft) {
      col = LK.draft[1]; LK.sel = col;
    } else if (col < 0) {
      A.say(single >= 0 ? '이제 아래에서 새 색을 고르세요' : '먼저 아래에서 색을 고르세요', 'bad'); return;
    } else if (single >= 0 && d.st.cnt[col] !== 0) {
      A.say('두 번째 말은 아직 놓이지 않은 새 색을 골라야 해요', 'bad'); return;
    }
    if (!canPlace(d.st, c, col) || LK.pend.some(function (x) { return x[1] === col; })) return;
    LK.draft = [c, col]; LK.sel = col; LK.arm = '';
    if (root.SSDUX && root.SSDUX.sfx) root.SSDUX.sfx('tap');
    A.say('‘' + NAMES[col] + '’ 위치 선택 · 같은 칸을 한 번 더 누르면 확정돼요');
    render();
  }
  /* 증명 그림을 바꾸고, 상대와 관전 화면에 0.4초 안에 전한다 */
  function setPf(d, pf) {
    LK.pf = pf;
    if (LK.solo === 'puzzle' && LK.pz) {
      if (!LK.pz.solved && checkProof(LK.pz.st, pf).ok) {
        LK.pz.solved = true; LK.pz.tEnd = Date.now(); LK.drag = false; LK.act = -1;
        if (!LK.pz.revealed) LK.pzStreak++;
        A.say('퍼즐 완성! ' + A.dclock(LK.pz.tEnd - LK.pz.t0) + ' 만에 풀었어요', 'win');
      }
      saveSolo();
      return;
    }
    myRec(d.round).pf = pfCopy(pf);
    if (!LK.solo && !LK.pushT) LK.pushT = setTimeout(function () { LK.pushT = null; push(); }, 400);
  }
  function ownerOf(pf, c) { for (var k in pf.p) if (pf.p[k].indexOf(c) >= 0) return +k; return -1; }
  function tryStep(d, k, c, loud) {
    var r = pfStep(d.st, LK.pf, k, c);
    if (r.err === 'short') { LK.shake = c; A.say('양 끝 말을 포함해 6칸 이상이어야 이을 수 있어요. 더 돌아서 이으세요', 'bad'); return false; }
    if (r.err) { if (loud && r.err !== 'same') { LK.shake = c; if (r.err === 'done') A.say('이 색은 이미 이었어요. 고치려면 선 위의 칸을 눌러 되돌리세요', 'bad'); } return false; }
    setPf(d, r.pf); return true;
  }
  function lastOf(k) { var p = LK.pf.p[k] || []; return p.length ? p[p.length - 1] : -1; }
  function cellOf(el) { var b = el && el.closest ? el.closest('.lkc') : null; return b && b.dataset.c !== undefined ? +b.dataset.c : -1; }
  function proving() {
    if (!on() || LK.role === 'S' || (!LK.R && !LK.solo)) return null;
    var d = view();
    if (LK.solo === 'puzzle') return d.phase === 'puzzle' ? d : null;
    return d.phase === 'prove' && d.prover === LK.role && !needCallAck(d) ? d : null;
  }
  function down(d, c) {
    var st = d.st, k = st.at[c] >= 0 ? st.at[c] : ownerOf(LK.pf, c);
    if (k >= 0 && k !== LK.act) {
      // 다른 색의 말이나 선을 눌렀다: 그 색을 고른다(아직 선이 없고 말을 눌렀으면 거기서 시작)
      if (LK.act >= 0 && st.at[c] < 0 && ownerOf(LK.pf, c) !== LK.act && rules.adj(lastOf(LK.act), c)) { LK.shake = c; }
      else { LK.act = k; if (!(LK.pf.p[k] || []).length && st.at[c] === k) tryStep(d, k, c, false); }
    } else if (k >= 0) {
      var p = LK.pf.p[k] || [], i = p.indexOf(c);
      if (!p.length || i < 0 || (i > 0 && i < p.length - 1)) tryStep(d, k, c, true);
    } else if (LK.act >= 0) tryStep(d, LK.act, c, true);
    else A.say('먼저 색을 고르세요 (판의 말이나 아래 색을 눌러요)', 'bad');
    LK.drag = LK.act >= 0 && lastOf(LK.act) === c;
    LK.arm = '';
    render();
  }
  function move(d, c) {
    var k = LK.act, base = lastOf(k), ch = false;
    if (base < 0 || c === base) return;
    // 빠르게 끌어 칸을 건너뛰었으면 같은 줄의 사이 칸을 차례로 지난다
    var path = [c], br = (base / N) | 0, bx = base % N, r = (c / N) | 0, x = c % N, s;
    if (br === r && Math.abs(bx - x) > 1) { path = []; s = x > bx ? 1 : -1; for (var i = bx + s; i !== x + s; i += s) path.push(r * N + i); }
    else if (bx === x && Math.abs(br - r) > 1) { path = []; s = r > br ? 1 : -1; for (var j = br + s; j !== r + s; j += s) path.push(j * N + x); }
    for (var q = 0; q < path.length; q++) { if (!tryStep(d, k, path[q], false)) break; ch = true; }
    if (ch || LK.shake >= 0) render();
  }
  document.addEventListener('pointerdown', function (e) {
    var c = cellOf(e.target); if (c < 0) return;
    var d = proving(); if (!d) return;
    e.preventDefault();
    down(d, c);
  });
  document.addEventListener('pointermove', function (e) {
    if (!LK.drag) return;
    var d = proving(); if (!d) { LK.drag = false; return; }
    var c = cellOf(document.elementFromPoint(e.clientX, e.clientY));
    if (c >= 0) move(d, c);
  });
  ['pointerup', 'pointercancel'].forEach(function (t) { document.addEventListener(t, function () { if (!LK.drag) return; LK.drag = false; if (on()) render(); }); });
  document.addEventListener('touchmove', function (e) {
    if (on() && e.target && e.target.closest && e.target.closest('.lkb')) e.preventDefault();
  }, { passive: false });
  document.addEventListener('click', function (e) {
    if (!on() || !e.target.closest) return;
    var b = e.target.closest('[data-lk]');
    if (b) { if (!b.disabled) act(b.dataset.lk, b); return; }
    var c = cellOf(e.target);
    if (c >= 0 && !proving()) cellClick(c);
  });

  var CSS = 'body.link .pad,body.link .set{display:none}'
    + 'body.link .who{min-height:54px;display:flex;flex-direction:column;justify-content:center}'
    + 'body.link .board,.lklayout,.lkleft,.lkright{min-width:0}.lklayout{width:100%}'
    + '@media(max-width:767px){body.link .who{min-height:84px;font-size:15px}body.link .who small{font-size:11.5px;line-height:1.4}.lkg[data-n="12"] .lkst{font-size:clamp(10px,2.8vw,13px)}}'
    + '.lkb{position:relative;width:min(100%,420px);aspect-ratio:1;margin:0 auto;background:#0c0c11;border:1px solid var(--gold);border-radius:6px;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;overscroll-behavior:contain}'
    + '.lkb.shaped{background:transparent;border-color:transparent;overflow:visible}'
    + '.lkb.shaped .lkc{background:#0c0c11;border:1px solid rgba(200,164,92,.28)}'
    + '.lkb.shaped .lkc.blk{background:repeating-linear-gradient(45deg,#1b1b24 0 6px,#34343f 6px 8px)}'
    + '.lkb.shaped .lkc.void,.lkc.void{background:transparent!important;border-color:transparent!important;pointer-events:none;cursor:default}'
    + '[data-n="9"] .lkst{font-size:clamp(10px,3vw,17px)}[data-n="10"] .lkst{font-size:clamp(9.5px,2.7vw,15px)}'
    + '.lkc.draft{background:rgba(236,215,164,.14)}'
    + '.lkst.pd.ok1{outline:2px solid var(--gold2);outline-offset:2px;opacity:1}'
    + '.lkst.pd.tap2{outline:2px dashed var(--gold2);outline-offset:2px;opacity:.92;animation:lktap2 1s ease-in-out infinite}'
    + '@keyframes lktap2{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}'
    + '.lk-review{margin:10px 0 0;padding:10px 6px;border-top:1px solid var(--gold);display:grid;gap:5px;justify-items:center;text-align:center;color:var(--gold2);font-size:14px}.lk-review small{color:var(--sub);font-size:12px}.lk-alert[aria-pressed=true]{border-color:var(--gold);color:var(--gold2)}'
    + '.lkcall-pop{text-align:center;max-width:360px}.lkcall-ico{font-size:36px;line-height:1;margin-bottom:2px}.lkcall-msg{margin:4px 0 6px;font-size:17px;font-weight:900;line-height:1.5;color:var(--ink)}.lkcall-msg b{color:var(--gold2)}'
    + 'body.watch .lkb{width:min(100%,600px)}'
    + '.lkg{position:absolute;inset:0;display:grid;touch-action:none;user-select:none;-webkit-user-select:none}'
    + '.lkg.draw{touch-action:none;user-select:none;-webkit-user-select:none}'
    + '.lkwait{padding:14px 16px;border:.5px solid var(--line);border-radius:14px;background:var(--panel2);color:var(--sub);display:grid;gap:4px;text-align:center;min-height:110px;align-content:center}'
    + '.lkwait b{font-size:14.5px;color:var(--ink)}.lkwait span{font-size:12.5px;line-height:1.5}'
    + '.lkrwin{margin:0 0 10px;padding:12px 14px;border:.5px solid rgba(10,132,255,.5);border-radius:16px;background:rgba(10,132,255,.15);display:grid;gap:4px;text-align:center}'
    + '.lkrwin-hd{font-size:11.5px;font-weight:700;color:var(--accent-text)}.lkrwin-who{display:flex;align-items:center;justify-content:center;gap:6px;font:700 17px/1.25 var(--font);color:#fff}'
    + '.lkrwin-why{font-size:12.5px;color:var(--ink);font-weight:600}.lkrwin-next{font-size:12px;color:var(--sub)}'
    + '.lkc{position:relative;display:grid;min-width:0;min-height:0;width:100%;height:100%;grid-template:100% / 100%;appearance:none;place-items:center;padding:0;background:transparent;border:0;border-right:1px solid var(--line);border-bottom:1px solid var(--line);color:inherit}'
    + '.lkc.er{border-right:0}.lkc.eb{border-bottom:0}'
    + '.lkc.blk{background:repeating-linear-gradient(45deg,#1b1b24 0 6px,#34343f 6px 8px);cursor:not-allowed}'
    + '.lkc.lknew::after{content:"";position:absolute;inset:3px;border:2px solid var(--gold2);border-radius:6px;pointer-events:none}'
    + '.lkc.lknew .lkst{animation:lkdrop .28s cubic-bezier(.2,.85,.3,1) both}'
    + '@keyframes lkdrop{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:none}}'
    + '.lkc.no{animation:shake .3s}'
    + '.lkst{position:relative;z-index:3;min-width:0;min-height:0;width:74%;aspect-ratio:1;border-radius:50%;display:grid;place-items:center;font:900 clamp(13px,4.2vw,20px)/1 var(--serif);font-style:normal;box-shadow:0 2px 6px rgba(0,0,0,.6),inset 0 -3px 0 rgba(0,0,0,.18);pointer-events:none}'
    + '.lkst.pd{outline:2px dashed var(--gold2);outline-offset:2px;opacity:.85}'
    + '.lks{position:absolute;inset:0;width:100%;height:100%;z-index:2;pointer-events:none}'
    + '.lkl{fill:none;stroke-width:.26;stroke-linecap:round;stroke-linejoin:round;opacity:.8}.lkl.on{stroke-width:.36;opacity:1}'
    + '.lkx text{font:900 .36px var(--serif);text-anchor:middle;dominant-baseline:central}'
    + '.lkp{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-top:12px}'
    + '#lkPal{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}#lkPal .lkchip{justify-content:center;gap:4px;padding:3px 1px}'
    + '.lkchip{min-height:44px;display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 6px;border:1px solid var(--line);border-radius:22px;background:transparent;color:var(--ink);font-size:13px;font-weight:700}'
    + '.lkchip .lkst{width:30px;font-size:14px;box-shadow:none}'
    + '.lkchip.ok{border-color:var(--g);color:#7fe0b3}.lkchip.on{border-color:var(--gold2);box-shadow:0 0 0 2px var(--gold2)}'
    + '.lkchip:disabled{opacity:.3;cursor:not-allowed}'
    + '.lktip{display:block;text-align:center;color:var(--sub);font-size:13px;margin-top:10px}'
    + '@media (max-width:480px){.lkst{font-size:clamp(11px,3.6vw,18px)}.lkchip{min-height:40px;padding:3px 9px 3px 5px;font-size:12px}.lkchip .lkst{width:26px;font-size:12px}}'
    + '@media (min-width:640px){.lkb{width:min(100%,480px)}body.watch .lkb{width:min(100%,620px)}}'
    + '@media (max-width:767px){body.link .who{min-height:48px;display:flex;flex-direction:column;justify-content:center}body.link .ctrl{min-height:44px;align-items:center}}'
    /* 좁은 폰에서는 제목 줄 수가 단계마다 달라진다. 같은 칸을 두 번 누르는 게임이라 판이 밀리지 않게 자리를 미리 잡는다 */
    + '@media (max-width:389px){body.link .who{min-height:60px}}@media (max-width:343px){body.link .who{min-height:77px}}'
    + '@media (min-width:768px){body.link .wrap{max-width:980px}body.link .who{min-height:52px;display:flex;flex-direction:column;justify-content:center}body.link .ctrl{min-height:46px;align-items:center}.lklayout{display:grid;grid-template-columns:minmax(0,1fr) 290px;gap:14px;align-items:start}.lkright{display:grid;gap:8px;align-content:start}.lkwait{text-align:left}.lkb{width:min(100%,520px,calc(100dvh - 210px))}.lkp{margin-top:0;justify-content:flex-start}.lktip{text-align:left;margin-top:4px}}'
    + '@media (min-width:1080px){body.link .wrap{max-width:1180px}.lklayout{grid-template-columns:minmax(0,1fr) 350px;gap:20px}.lkb{width:min(100%,560px,calc(100dvh - 195px))}}';

  api.init = function (h) {
    A = h;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
  };
  api.start = start;
  api.startSolo = startSolo;
  api.leave = leave;
  api.render = render;
  api.active = function () { return !!(LK.R || LK.status || LK.solo); };
  /* 대기방 목록에 올릴 내 방 정보(내가 방장일 때만) */
  api.info = function () {
    if (!on() || LK.solo || !LK.R || LK.role !== 'A' || !LK.made) return null;
    var d = view(), o = opp();
    return { g: 'room', code: LK.code, kind: 'link', rn: LK.rn, host: LK.name, n: o && !LK.oppLeft ? 2 : 1, max: 2, L: LK.bn, lv: LK.nb, sh: LK.sh, lim: LK.lim, ph: LK.ph || '', st: ['connecting', 'wait', 'lobby'].indexOf(d.phase) >= 0 ? 'wait' : 'play' };
  };
  /* 주소: #c-<방코드> 입장, #x-<방코드> 관전 */
  api.fromHash = function () {
    var m = /^#([cx])-([a-z0-9]{4,8})(?:-([a-z0-9]{1,12}))?$/.exec(location.hash || '');
    if (!m || !A) return false;
    var watch = m[1] === 'x', code = m[2];
    if (on() && LK.code === code && (LK.role === 'S') === watch && (LK.R || LK.status === 'connecting')) return true;
    if (watch) { start('S', code); return true; }
    var s = readSession();
    if (s && s.code === code && s.name && (s.role === 'A' || s.role === 'B')) { start(s.role, code, { restore: s }); return true; }
    A.askName(function () { start('B', code, { ph: m[3] || '' }); });
    return true;
  };
  /* 새로고침 복구: 온라인 방장 방 또는 진행 중이던 혼자하기(AI 대전·퍼즐)를 이어서 연다 */
  api.boot = function () {
    if (!A) return false;
    var s = readSession();
    if (s && s.role === 'A' && s.made && /^[a-z0-9]{4,8}$/.test(s.code || '')) {
      start('A', s.code, { restore: s });
      return true;
    }
    var ss = null;
    try { ss = JSON.parse(sessionStorage.getItem('ssd-lk-solo') || 'null'); } catch (e) {}
    if (!ss || (ss.solo !== 'ai' && ss.solo !== 'puzzle')) return false;
    LK = fresh();
    LK.solo = ss.solo; LK.role = 'A'; LK.name = typeof ss.name === 'string' ? ss.name.slice(0, 8) : (A.myName() || '나');
    LK.bn = okBn(ss.bn); LK.nb = okNb(ss.nb); LK.sh = okShape(ss.sh); LK.diff = okDiff(ss.diff);
    if ([3, 4, 5].indexOf(+ss.lim) >= 0) LK.lim = +ss.lim;
    LK.seed = +ss.seed || 0;
    A.setMode('link');
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'watch'); b.add('link');
    if (ss.solo === 'puzzle' && ss.pz && ss.pz.st && Array.isArray(ss.pz.st.at)) {
      setBoard(LK.bn, LK.nb, LK.sh);
      LK.pz = ss.pz; LK.pf = sanePf(ss.pf); LK.pzId = +ss.pzId || 1; LK.pzStreak = +ss.pzStreak || 0;
      LK.dailyDate = typeof ss.dailyDate === 'string' ? ss.dailyDate : '';
      render(); A.say(LK.dailyDate ? (LK.dailyDate + ' 컬러링크 퍼즐을 이어서 플레이해요') : '이전 퍼즐 판으로 돌아왔어요');
      return true;
    }
    if (ss.solo === 'ai') {
      LK.epoch = +ss.epoch || 0;
      LK.rec = Array.isArray(ss.rec) ? ss.rec.slice(0, 5) : [];
      LK.aiRec = Array.isArray(ss.aiRec) ? ss.aiRec.slice(0, 5) : [];
      LK.gKey = typeof ss.gKey === 'string' ? ss.gKey : ''; LK.gAt = +ss.gAt || 0; LK.callAck = typeof ss.callAck === 'string' ? ss.callAck : '';
      commit(); A.say('이전 AI 대전 판으로 돌아왔어요');
      return true;
    }
    return false;
  };
  api.peek = function () { var d = view(); return { phase: d.phase, round: d.round, n: d.n, mover: d.mover, need: d.need, caller: d.caller, prover: d.prover, picker: d.picker, winner: d.winner, score: d.score, role: LK.role, seed: LK.seed }; };
  api.pauseInfo = function () {
    if (!on()) return null;
    if (LK.solo === 'puzzle') return LK.pz && !LK.pz.solved ? { gk: 'link:pz:' + LK.seed + ':' + LK.pzId, canPause: true, isSpec: false, pid: 'local', name: LK.name || '나' } : null;
    var d = view();
    if (d.phase !== 'place' && d.phase !== 'prove' && d.phase !== 'pick') return null;
    if (LK.solo === 'ai') return { gk: 'link:ai:' + LK.seed + ':' + LK.epoch, canPause: true, isSpec: false, pid: 'local', name: LK.name || '나' };
    if (!LK.R) return null;
    return { gk: 'link:on:' + LK.code + ':' + LK.epoch, canPause: LK.role !== 'S', isSpec: LK.role === 'S', pid: LK.pid, name: LK.name || LK.role };
  };
  api.shiftTime = function (dt) {
    if (!dt || dt <= 0) return;
    if (LK.gAt) LK.gAt += dt;
    if (LK.pz && LK.pz.t0 && !LK.pz.solved) LK.pz.t0 += dt;
    if (LK.ackAt) LK.ackAt += dt;
    if (LK.solo) saveSolo(); else push();
    if (LK.solo === 'ai') aiSchedule();
  };
})(typeof window !== 'undefined' ? window : globalThis);
