/* 숨은낱말: 내 낱말은 숨기고 남의 낱말을 맞히는 2~7인 게임.
   - 앞부분 rules 는 화면 없이 도는 순수 함수다(tests/word-rules.js 가 node 로 검사한다)
   - 낱말 자료(words/vocab.txt, words/vec.bin, words/pool.txt)는 tools/build-words.py 로 만든다
   - 숨은 낱말과 힌트 낱말은 출제자 기기 안에만 있다. 밖으로는 힌트의 유사도 점수와, 단계가 끝날 때 공개되는 힌트 하나만 나간다
   - 각자 자기 기록(rec)만 올리고, 모든 기기가 rules.replay 로 같은 판을 만든다 */
(function (root) {
  'use strict';
  var HMAX = 10, STAGES = 3, CUT = 95, ROUNDS = 2, DEAL = 5, MAXP = 7, PIECES = 2;

  /* ---------- 낱말 자료와 유사도 ---------- */
  var DB = null;
  function setData(vocabTxt, buf, poolTxt) {
    var words = String(vocabTxt).split('\n').filter(Boolean), n = words.length, vec = new Int8Array(buf), D = n ? Math.round(vec.length / n) : 0;
    if (!n || !D || vec.length !== n * D) throw new Error('낱말 자료가 맞지 않아요');
    var ix = Object.create(null), nm = new Float32Array(n), i, j, s, x;
    for (i = 0; i < n; i++) { ix[words[i]] = i; s = 0; for (j = 0; j < D; j++) { x = vec[i * D + j]; s += x * x; } nm[i] = Math.sqrt(s) || 1; }
    DB = { words: words, ix: ix, vec: vec, D: D, nm: nm, n: n, pool: String(poolTxt).split('\n').filter(function (w) { return ix[w] !== undefined; }), prof: Object.create(null) };
  }
  function norm(w) { return String(w == null ? '' : w).replace(/\s+/g, '').slice(0, 12); }
  function has(w) { return !!DB && DB.ix[w] !== undefined; }
  /* 숨은 낱말 하나에 대한 모든 낱말의 유사도와, 점수 환산에 쓰는 기준값 */
  function profile(w) {
    if (DB.prof[w]) return DB.prof[w];
    var a = DB.ix[w], D = DB.D, v = DB.vec, s = new Float32Array(DB.n), i, j, t, o = a * D;
    for (i = 0; i < DB.n; i++) { t = 0; for (j = 0; j < D; j++) t += v[o + j] * v[i * D + j]; s[i] = t / (DB.nm[a] * DB.nm[i]); }
    var ord = []; for (i = 0; i < DB.n; i++) if (i !== a) ord.push(i);
    ord.sort(function (p, q) { return s[q] - s[p] || p - q; });
    var top = (s[ord[0]] + s[ord[1]] + s[ord[2]]) / 3, med = s[ord[ord.length >> 1]];
    return (DB.prof[w] = { s: s, ord: ord, top: top, med: med });
  }
  /* 유사도 점수 0~99 (숨은 낱말 자신은 100, 모르는 낱말은 -1).
     가장 가까운 낱말 세 개의 평균을 95점, 한가운데 낱말을 0점으로 놓고 고르게 나눈다.
     그래서 숨은 낱말마다 95점을 넘는 낱말은 한두 개뿐이다 */
  function score(secret, hint) {
    if (!has(secret) || !has(hint)) return -1;
    if (secret === hint) return 100;
    var p = profile(secret), v = p.s[DB.ix[hint]];
    return Math.max(0, Math.min(99, Math.round(CUT * (v - p.med) / (p.top - p.med))));
  }
  /* 시간이 끝났는데 힌트를 하나도 안 냈을 때 컴퓨터가 대신 내는 힌트: 15~40번째로 가까운 낱말 */
  function autoHint(secret, used, rnd) {
    var p = profile(secret), c = [];
    for (var i = 14; i < 40 && i < p.ord.length; i++) { var w = DB.words[p.ord[i]]; if (used.indexOf(w) < 0) c.push(w); }
    return c[Math.floor((rnd || Math.random)() * c.length)] || '';
  }
  function deal(rnd, n) {
    var p = DB.pool.slice(), out = [];
    while (out.length < (n || DEAL) && p.length) out.push(p.splice(Math.floor((rnd || Math.random)() * p.length), 1)[0]);
    return out;
  }
  /* 사전에 있는 낱말 자동완성 후보(출제 시 사전 미등록 오류 방지) */
  function suggest(prefix, exclude, max) {
    if (!DB) return [];
    var q = norm(prefix);
    if (!q) return [];
    var ex = {}, out = [], part = [], lim = max || 8, i, w;
    (exclude || []).forEach(function (x) { ex[x] = 1; });
    for (i = 0; i < DB.n; i++) {
      w = DB.words[i];
      if (ex[w]) continue;
      if (w.indexOf(q) === 0) { out.push(w); if (out.length >= lim) return out; }
      else if (part.length < lim && w.indexOf(q) > 0) part.push(w);
    }
    return out.concat(part).slice(0, lim);
  }
  /* AI 출제자: 난이도에 맞춰 유사도 구간을 조절한 힌트 낱말을 고른다 */
  function aiPickHint(secret, used, diff, rnd) {
    if (!DB || !has(secret)) return '';
    rnd = rnd || Math.random;
    var p = profile(secret), ex = {};
    (used || []).forEach(function (x) { ex[x] = 1; });
    ex[secret] = 1;
    // 어려움: 60~87점(안정 방어), 보통: 50~91점(가끔 95점 실수), 쉬움: 45~96점
    var slip = diff === 'easy' ? 0.22 : diff === 'hard' ? 0.04 : 0.12;
    var lo = diff === 'hard' ? 12 : diff === 'easy' ? 3 : 7;
    var hi = diff === 'hard' ? 65 : diff === 'easy' ? 40 : 55;
    if (rnd() < slip) { lo = 0; hi = 8; }
    var cands = [];
    for (var i = lo; i < hi && i < p.ord.length; i++) {
      var w = DB.words[p.ord[i]];
      if (!ex[w]) cands.push(w);
    }
    if (!cands.length) return autoHint(secret, used || [], rnd);
    return cands[Math.floor(rnd() * cands.length)];
  }
  /* AI 공격자: 공개된 힌트들과 유사도 점수를 바탕으로 숨은 낱말 후보를 추리한다 */
  function aiGuess(hints, prevGuesses, diff, rnd) {
    if (!DB || !DB.pool.length) return [];
    rnd = rnd || Math.random;
    var ex = {};
    (prevGuesses || []).forEach(function (x) { if (x) ex[x] = 1; });
    (hints || []).forEach(function (h) { if (h && h.w) ex[h.w] = 1; });
    var validH = (hints || []).filter(function (h) { return h && h.w && has(h.w); });
    var scored = [];
    for (var i = 0; i < DB.pool.length; i++) {
      var cand = DB.pool[i];
      if (ex[cand]) continue;
      var err = 0;
      if (validH.length) {
        for (var j = 0; j < validH.length; j++) {
          var s = score(cand, validH[j].w);
          err += Math.abs(s - validH[j].s);
        }
        err /= validH.length;
      } else err = rnd() * 50;
      scored.push({ w: cand, e: err + rnd() * (diff === 'hard' ? 4 : diff === 'easy' ? 18 : 10) });
    }
    scored.sort(function (a, b) { return a.e - b.e; });
    var topN = diff === 'hard' ? 4 : diff === 'easy' ? 22 : 10;
    var pool = scored.slice(0, Math.min(topN, scored.length));
    var out = [];
    while (out.length < 2 && pool.length) {
      var idx = Math.floor(rnd() * pool.length);
      out.push(pool.splice(idx, 1)[0].w);
    }
    return out;
  }

  /* ---------- 판 만들기 ---------- */
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function newRec() { return { v: 0, pk: [0, 0], h: {}, g: {}, g2: {}, j: {}, sk: {} }; }
  function clean(r) { r = obj(r); return { pk: Array.isArray(r.pk) ? r.pk : [], h: obj(r.h), g: obj(r.g), g2: obj(r.g2), j: obj(r.j), sk: obj(r.sk) }; }
  /* n 명의 기록으로 지금 판을 만든다. left[i] 가 참이면 그 사람은 나간 것이다.
     - 라운드마다 모두 숨은 낱말을 정한다(pk). 안 정한 사람은 누군가 넘김(sk)을 올리면 그 라운드 출제를 건너뛴다
     - 출제자마다 최대 3차: 힌트(h) → 나머지의 답(g, 피스 사용 시 g2 추가) → 출제자의 채점(j)
     - 피스: 각자 2개로 시작, 한 출제자(단어)당 최대 1개를 써서 답을 2개 낼 수 있다(시즌 3 규칙)
     - 맞힌 사람이 있으면 그 사람들이 1점씩 얻고 출제가 끝난다. 없으면 출제자가 1·2·3점을 얻고 다음 차로 간다. 2라운드는 두 배 */
  function replay(n, recs, left) {
    left = left || [];
    var R = [], i, d = { n: n, score: [], pieces: [], turns: [], phase: 'end', round: 0, setter: -1, stage: 0, need: [] };
    for (i = 0; i < n; i++) { R.push(clean(recs[i])); d.score.push(0); d.pieces.push(PIECES); }
    var skipped = function (r, s) { if (left[s]) return true; for (var q = 0; q < n; q++) if (R[q].sk[r + '.' + s]) return true; return false; };
    for (var r = 0; r < ROUNDS; r++) {
      d.round = r; d.setter = -1; d.stage = 0;
      var need = [];
      for (i = 0; i < n; i++) if (!R[i].pk[r] && !skipped(r, i)) need.push(i);
      if (need.length) { d.phase = 'pick'; d.need = need; return d; }
      for (var s = 0; s < n; s++) {
        if (!R[s].pk[r]) continue;
        var turn = { r: r, s: s, stages: [], open: '', cut: false, done: false, usedPiece: {} };
        d.turns.push(turn); d.setter = s;
        for (var k = 0; k < STAGES; k++) {
          var H = obj(R[s].h[r + '.' + k]), J = R[s].j[r + '.' + k], mult = r ? 2 : 1;
          var sc = Array.isArray(H.s) ? H.s.slice(0, HMAX).map(function (x) { return Math.max(0, Math.min(100, Math.round(+x) || 0)); }) : [];
          var st = { s: sc, ri: typeof H.ri === 'number' && H.ri >= 0 && H.ri < sc.length ? H.ri : -1, rv: H.end ? norm(H.rv) : '', end: !!H.end, g: {}, g2: {}, w: null, pts: 0 };
          turn.stages.push(st); d.stage = k;
          for (i = 0; i < n; i++) if (i !== s) {
            var gKey = r + '.' + s + '.' + k;
            var gv = R[i].g[gKey];
            if (typeof gv === 'string') {
              st.g[i] = norm(gv);
              var g2v = R[i].g2[gKey];
              if (typeof g2v === 'string' && norm(g2v) && d.pieces[i] > 0 && !turn.usedPiece[i]) {
                st.g2[i] = norm(g2v);
                d.pieces[i]--;
                turn.usedPiece[i] = true;
              }
            }
          }
          if (J && typeof J === 'object') {
            var w = [];
            (Array.isArray(J.w) ? J.w : []).forEach(function (q) { if (q === (q | 0) && q >= 0 && q < n && q !== s && w.indexOf(q) < 0) w.push(q); });
            st.end = true; st.w = w;
            if (w.length) { st.pts = mult; w.forEach(function (q) { d.score[q] += mult; }); }
            else { st.pts = (k + 1) * mult; d.score[s] += st.pts; }
            if (w.length || k === STAGES - 1) { turn.open = norm(J.open); turn.done = true; break; }
            continue;
          }
          if (skipped(r, s)) { turn.cut = true; turn.done = true; break; }
          if (!st.end) { d.phase = 'hint'; return d; }
          d.phase = 'guess';
          for (i = 0; i < n; i++) if (i !== s && !left[i] && st.g[i] === undefined) d.need.push(i);
          return d;
        }
      }
    }
    d.phase = 'end'; d.setter = -1;
    return d;
  }
  /* 등수: 점수가 같으면 같은 등수 */
  function ranks(score) { return score.map(function (v) { return 1 + score.filter(function (x) { return x > v; }).length; }); }

  var rules = { HMAX: HMAX, STAGES: STAGES, CUT: CUT, MAXP: MAXP, PIECES: PIECES, setData: setData, norm: norm, has: has, score: score, autoHint: autoHint, deal: deal, suggest: suggest, aiPickHint: aiPickHint, aiGuess: aiGuess, newRec: newRec, replay: replay, ranks: ranks, near: function (w, k) { return profile(w).ord.slice(0, k).map(function (i) { return DB.words[i]; }); }, size: function () { return DB ? DB.n : 0; }, pool: function () { return DB ? DB.pool.slice() : []; } };
  var api = { rules: rules };
  root.SSDWord = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  /* ---------- 화면과 연결 ---------- */
  var A = null, $ = function (id) { return document.getElementById(id); };
  var AWAY_MS = 180000, DIFF = { easy: '쉬움', normal: '보통', hard: '어려움' }, AI_NAMES = ['AI 루나', 'AI 카이', 'AI 노아'];
  var ms = function (key, def) { return typeof window[key] === 'number' ? window[key] : def; };
  var pickMs = function () { return ms('__wdPickMs', 60000); }, hintMs = function () { return ms('__wdHintMs', W.lim * 60000); }, guessMs = function () { return ms('__wdGuessMs', 120000); }, graceMs = function () { return ms('__wdGraceMs', 20000); };
  function fresh() { return { R: null, unsub: null, status: '', role: '', code: '', name: '', pid: '', made: false, rn: '', ph: '', lim: 3, max: 4, solo: '', diff: 'normal', aiT: null, ai: [], epoch: 0, go: -1, ok: [], seats: null, seatsEp: -1, hostPid: '', hostQ: null, rec: newRec(), deal: [], sec: [], hw: {}, cache: {}, seen: {}, left: false, last: '', gKey: '', gAt: 0, pickSel: -1, usePiece: false, arm: null, sig: '', lockCode: '' }; }
  var W = fresh(), data = '';     // data: '' | 'loading' | 'ok' | 'fail'
  function on() { return !!A && A.getMode() === 'word'; }
  function loadData() {
    if (data === 'ok' || data === 'loading') return;
    data = 'loading';
    var get = function (u, bin) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return bin ? r.arrayBuffer() : r.text(); }); };
    Promise.all([get('words/vocab.txt'), get('words/vec.bin', true), get('words/pool.txt')]).then(function (x) {
      setData(x[0], x[1], x[2]); data = 'ok';
      if (!on()) return;
      if (W.solo) soloReady(); else tick();
    }).catch(function () { data = 'fail'; if (on()) render(); });
  }
  var okLim = function (v) { return [3, 4, 5].indexOf(+v) >= 0 ? +v : 3; }, okMax = function (v) { v = +v; return v >= 2 && v <= MAXP && (v | 0) === v ? v : 4; }, okDiff = function (v) { return DIFF[v] ? v : 'normal'; };
  function seatList(x) { return Array.isArray(x) ? x.slice(0, MAXP).filter(function (s) { return s && typeof s.p === 'string' && s.p; }).map(function (s) { return { p: s.p.slice(0, 16), n: String(s.n || '').slice(0, 8) }; }) : []; }
  function inGame() { return !!W.seats && W.seatsEp === W.epoch; }
  function bump() { W.rec.v = (W.rec.v || 0) + 1; }
  function peersNow() { return W.R ? W.R.peers().filter(function (p) { var q = p.presence || {}; return !p.sameTab && q.g === 'wd' && q.code === W.code; }).map(function (p) { return p.presence; }) : []; }
  function recOf(pid) { if (pid === W.pid) return W.rec; var c = W.cache[pid]; return c && c.ep === W.epoch ? c.rec : {}; }
  function awayFor(pid) { return pid === W.pid ? 0 : Date.now() - (W.seen[pid] || 0); }
  var isAway = function (pid) { return !W.solo && awayFor(pid) > 16000; };

  function view() {
    if (W.solo === 'ai') {
      var seatsS = W.seats || [];
      var recsS = seatsS.map(function (s, i) { return i === 0 ? W.rec : (W.ai[i - 1] ? W.ai[i - 1].rec : newRec()); });
      var leftS = seatsS.map(function () { return false; });
      var dS = replay(seatsS.length, recsS, leftS);
      dS.seats = seatsS; dS.left = leftS; dS.me = 0;
      return dS;
    }
    if (!W.R) return { phase: W.status || 'connecting' };
    if (!inGame()) {
      if (W.role === 'A') return { phase: 'lobby', list: W.ok };
      var h = W.hostQ;
      if (!h) return { phase: 'wait' };
      var ok = seatList(h.ok);
      if (W.role === 'S') return { phase: 'lobby', list: ok };
      var mine = ok.some(function (s) { return s.p === W.pid; });
      if (h.go === h.ep) return { phase: 'full' };
      if (!mine) return { phase: ok.length >= okMax(h.max) ? 'full' : 'wait' };
      return { phase: 'lobby', list: ok };
    }
    var seats = W.seats, left = seats.map(function (s) { return s.p === W.pid ? false : !!(W.cache[s.p] && W.cache[s.p].left); });
    var d = replay(seats.length, seats.map(function (s) { return recOf(s.p); }), left);
    d.seats = seats; d.left = left; d.me = -1;
    seats.forEach(function (s, i) { if (W.role !== 'S' && s.p === W.pid) d.me = i; });
    if (d.me >= 0 && d.phase !== 'end' && left.every(function (l, i) { return l || i === d.me; })) { d.phase = 'end'; d.alone = true; }
    return d;
  }
  function cur(d) { var t = d.turns[d.turns.length - 1]; return t ? t.stages[t.stages.length - 1] : null; }

  function push() {
    if (!W.R) return;
    var pr = { g: 'wd', code: W.code, role: 'S' };
    if (W.role !== 'S') {
      pr = { g: 'wd', code: W.code, role: W.role, name: W.name, pid: W.pid, ph: W.ph || '', left: W.left, ep: W.epoch, rec: W.rec, seats: inGame() ? W.seats : null };
      if (W.role === 'A') { pr.rn = W.rn; pr.lim = W.lim; pr.max = W.max; pr.ok = W.ok; pr.go = W.go; }
    }
    var js = JSON.stringify(pr);
    if (js !== W.last) { W.last = js; W.R.presence(JSON.parse(js)).catch(function () { W.last = ''; }); }
    if (W.role !== 'S') try { save(JSON.stringify({ code: W.code, role: W.role, made: W.made, rn: W.rn, ph: W.ph, lim: W.lim, max: W.max, name: W.name, pid: W.pid, hostPid: W.hostPid, epoch: W.epoch, go: W.go, ok: W.ok, seats: W.seats, seatsEp: W.seatsEp, rec: W.rec, deal: W.deal, sec: W.sec, hw: W.hw, cache: W.cache, gKey: W.gKey, gAt: W.gAt })); } catch (e) { /* 저장 못 해도 게임은 된다 */ }
  }
  var saved = '';
  function save(js) { if (js === saved) return; saved = js; sessionStorage.setItem('ssd-wd', js); }
  function restore(s) {
    W.made = !!s.made; W.rn = typeof s.rn === 'string' ? s.rn.slice(0, 14) : ''; W.ph = typeof s.ph === 'string' ? s.ph : '';
    W.lim = okLim(s.lim); W.max = okMax(s.max);
    W.name = typeof s.name === 'string' ? s.name.slice(0, 8) : ''; W.pid = typeof s.pid === 'string' ? s.pid : ''; W.hostPid = typeof s.hostPid === 'string' ? s.hostPid : ''; W.lockCode = s.code;
    W.epoch = +s.epoch || 0; W.go = typeof s.go === 'number' ? s.go : -1; W.ok = seatList(s.ok);
    W.seats = s.seats ? seatList(s.seats) : null; W.seatsEp = typeof s.seatsEp === 'number' ? s.seatsEp : -1;
    var r = obj(s.rec), c = clean(r); W.rec = { v: +r.v || 0, pk: c.pk, h: c.h, g: c.g, g2: c.g2, j: c.j, sk: c.sk };
    W.deal = Array.isArray(s.deal) ? s.deal.map(norm).slice(0, DEAL) : []; W.sec = Array.isArray(s.sec) ? s.sec.map(norm).slice(0, ROUNDS) : []; W.hw = obj(s.hw); W.cache = obj(s.cache);
    W.gKey = typeof s.gKey === 'string' ? s.gKey : ''; W.gAt = +s.gAt || 0;
  }
  function readSession() { try { return JSON.parse(sessionStorage.getItem('ssd-wd') || 'null'); } catch (e) { return null; } }
  function reset(ep) { W.epoch = ep; W.rec = newRec(); W.seats = null; W.seatsEp = -1; W.deal = []; W.sec = []; W.hw = {}; W.pickSel = -1; W.arm = null; }

  var curLim = function () { var c = W.gKey.charAt(0); return c === 'k' ? pickMs() : c === 'h' ? hintMs() : guessMs(); };
  var elapsed = function () { return W.gAt ? Date.now() - W.gAt : 0; };
  var msLeft = function () { return Math.max(0, curLim() - elapsed()); };
  var leftFrac = function () { return W.gAt ? msLeft() / curLim() : 1; };

  /* 단계가 바뀌었는지 보고 시계를 맞춘다 */
  function sync() {
    var d = view(), k = '';
    if (d.phase === 'pick') k = 'k' + W.epoch + '-' + d.round;
    else if (d.phase === 'hint') k = 'h' + W.epoch + '-' + d.round + '-' + d.setter + '-' + d.stage;
    else if (d.phase === 'guess') k = 'g' + W.epoch + '-' + d.round + '-' + d.setter + '-' + d.stage;
    if (k === W.gKey) return d;
    var was = W.gKey;
    W.gKey = k; W.gAt = k ? Date.now() : 0; W.pickSel = -1; W.usePiece = false; W.arm = null;
    if (d.me === undefined || d.me < 0) return d;
    var nm = function (i) { return d.seats[i].n; };
    if (d.phase === 'pick') A.say(d.round ? '2라운드예요. 남은 낱말 중에서 숨은 낱말을 고르세요 (점수 두 배)' : '낱말 다섯 개 중 하나를 숨은 낱말로 고르세요');
    else if (d.phase === 'hint') A.say(d.setter === d.me ? '내가 출제자예요. 숨은 낱말과 관련된 낱말을 힌트로 내세요' : nm(d.setter) + ' 님이 힌트를 내는 중이에요');
    else if (d.phase === 'guess') A.say(d.setter === d.me ? '다른 사람들이 답을 적는 중이에요' : nm(d.setter) + ' 님의 숨은 낱말을 맞혀 보세요');
    else if (d.phase === 'end' && was) A.say(d.alone ? '다른 사람이 모두 나가서 게임이 끝났어요' : '게임이 끝났어요', 'win');
    return d;
  }
  function commit() {
    var d = sync();
    // 모든 공격자가 답을 다 냈으면 출제자 기기가 setInterval을 기다리지 않고 즉시 채점한다(모바일 백그라운드 멈춤 방지)
    if (d.phase === 'guess' && d.setter === d.me && !d.need.length && d.me >= 0) {
      judge(d);
      d = sync();
    }
    push();
    render();
    if (W.solo === 'ai') aiSchedule();
  }
  /* 혼자하기 · AI 대전: 사전 로드 완료 시 각자 낱말 5개를 배분하고 시작한다 */
  function soloReady() {
    if (!on() || W.solo !== 'ai' || data !== 'ok') return;
    if (!W.deal.length) {
      var fx = window.__wdDeal;
      W.deal = Array.isArray(fx) && fx.every(has) ? fx.slice(0, DEAL) : deal();
    }
    W.ai.forEach(function (bot) {
      if (!bot.deal.length) bot.deal = deal();
    });
    commit();
  }
  /* AI 봇 자동 진행: 숨은 낱말 고르기 · 힌트 제시 · 공격 추리 · 채점 */
  function aiSchedule() {
    if (W.aiT) { clearTimeout(W.aiT); W.aiT = null; }
    if (!on() || W.solo !== 'ai' || data !== 'ok') return;
    var d = view();
    if (d.phase === 'end') return;
    if (d.phase === 'pick') {
      var changed = false;
      W.ai.forEach(function (bot, idx) {
        var seat = idx + 1;
        if (d.need.indexOf(seat) >= 0 && !bot.rec.pk[d.round]) {
          var avail = bot.deal.filter(function (w) { return !d.round || w !== bot.sec[0]; });
          bot.sec[d.round] = avail[Math.floor(Math.random() * avail.length)] || bot.deal[0];
          bot.rec.pk[d.round] = 1;
          changed = true;
        }
      });
      if (changed) commit();
      return;
    }
    if (d.phase === 'hint' && d.setter > 0) {
      var bot = W.ai[d.setter - 1];
      var key = d.round + '.' + d.stage;
      var H = bot.rec.h[key];
      if (!H || typeof H !== 'object') H = bot.rec.h[key] = { s: [], end: 0, rv: '', ri: -1 };
      if (!Array.isArray(bot.hw[key])) bot.hw[key] = [];
      var targetN = Math.min(HMAX, 3 + d.stage + (W.diff === 'hard' ? 1 : 0));
      W.aiT = setTimeout(function () {
        W.aiT = null;
        if (!on() || W.solo !== 'ai') return;
        var curD = view();
        if (curD.phase !== 'hint' || curD.setter !== d.setter || curD.stage !== d.stage) return;
        var used = [];
        for (var kk = 0; kk < STAGES; kk++) (bot.hw[d.round + '.' + kk] || []).forEach(function (x) { used.push(x); });
        var w = aiPickHint(bot.sec[d.round], used, W.diff);
        if (w) {
          var sc = score(bot.sec[d.round], w);
          bot.hw[key].push(w); H.s.push(sc);
          if (sc >= CUT) { H.end = 1; H.ri = H.s.length - 1; H.rv = w; }
          else if (H.s.length >= targetN || H.s.length >= HMAX) {
            var bestAt = 0; H.s.forEach(function (v, i) { if (v > H.s[bestAt]) bestAt = i; });
            H.end = 1; H.ri = bestAt; H.rv = bot.hw[key][bestAt] || '';
          }
        } else {
          var bestAt2 = 0; H.s.forEach(function (v, i) { if (v > H.s[bestAt2]) bestAt2 = i; });
          H.end = 1; H.ri = H.s.length ? bestAt2 : -1; H.rv = H.s.length ? (bot.hw[key][bestAt2] || '') : '';
        }
        commit();
      }, 1050);
      return;
    }
    if (d.phase === 'guess') {
      // 아직 답을 안 낸 AI 공격자들이 답을 제출한다
      var needBots = d.need.filter(function (s) { return s > 0; });
      if (needBots.length) {
        W.aiT = setTimeout(function () {
          W.aiT = null;
          if (!on() || W.solo !== 'ai') return;
          var curD = view();
          if (curD.phase !== 'guess') return;
          var turn = curD.turns[curD.turns.length - 1];
          var hints = turn.stages.filter(function (st) { return st.end && st.rv; }).map(function (st) { return { w: st.rv, s: st.ri >= 0 ? st.s[st.ri] : 70 }; });
          needBots.forEach(function (seat) {
            var bot = W.ai[seat - 1];
            var prevG = [];
            turn.stages.forEach(function (st) { if (st.g[seat]) prevG.push(st.g[seat]); if (st.g2 && st.g2[seat]) prevG.push(st.g2[seat]); });
            var picks = aiGuess(hints, prevG, W.diff);
            var gKey = curD.round + '.' + curD.setter + '.' + curD.stage;
            bot.rec.g[gKey] = picks[0] || '';
            // 2~3차에서 피스가 남아 있으면 일정 확률로 피스(추가 답) 사용
            if (picks[1] && curD.pieces[seat] > 0 && !turn.usedPiece[seat] && curD.stage >= 1 && Math.random() < (W.diff === 'hard' ? 0.55 : 0.35)) {
              bot.rec.g2[gKey] = picks[1];
            }
          });
          commit();
        }, 850);
        return;
      }
      // 모든 답이 모였고 AI가 출제자면 채점한다
      if (!d.need.length && d.setter > 0) {
        W.aiT = setTimeout(function () {
          W.aiT = null;
          if (!on() || W.solo !== 'ai') return;
          var curD = view();
          if (curD.phase !== 'guess' || curD.setter !== d.setter || curD.need.length) return;
          var bot = W.ai[d.setter - 1], st = cur(curD), sec = bot.sec[curD.round], w = [];
          for (var i in st.g) if ((st.g[i] && st.g[i] === sec) || (st.g2 && st.g2[i] && st.g2[i] === sec)) w.push(+i);
          bot.rec.j[curD.round + '.' + curD.stage] = { w: w, open: w.length || curD.stage === STAGES - 1 ? sec : '' };
          commit();
        }, 650);
      }
    }
  }

  function tick() {
    if (!on() || !W.R) return;
    var now = Date.now(), ps = peersNow(), host = null, best = null;
    ps.forEach(function (q) {
      if (q.role === 'S' || typeof q.pid !== 'string' || !q.pid || q.pid === W.pid) return;
      W.seen[q.pid] = now;
      var c = W.cache[q.pid], ep = +q.ep || 0, v = +(q.rec && q.rec.v) || 0;
      if (!c || ep > c.ep || (ep === c.ep && v >= c.v)) W.cache[q.pid] = { ep: ep, v: v, rec: obj(q.rec), name: String(q.name || '').slice(0, 8), left: !!((c && c.left) || q.left) };
      else if (q.left) c.left = true;
      if (q.role === 'A' && (!W.hostPid || W.hostPid === q.pid) && (!host || ep >= (+host.ep || 0))) host = q;
      if (q.seats && (!best || ep > (+best.ep || 0))) best = q;
    });
    if (W.role === 'A') {
      if (W.go !== W.epoch) {
        // 시작 전: 들어온 사람을 자리에 앉히고, 나갔거나 3분 넘게 안 보이는 사람은 뺀다
        var ok = W.ok.filter(function (s, i) { return i === 0 || !(W.cache[s.p] && W.cache[s.p].left) && awayFor(s.p) < AWAY_MS; });
        ps.forEach(function (q) {
          if (q.role !== 'B' || typeof q.pid !== 'string' || !q.pid || q.left || (W.ph && q.ph !== W.ph)) return;
          var at = -1; ok.forEach(function (s, i) { if (s.p === q.pid) at = i; });
          if (at >= 0) ok[at].n = String(q.name || '').slice(0, 8);
          else if (ok.length < W.max && (+q.ep || 0) <= W.epoch) ok.push({ p: q.pid.slice(0, 16), n: String(q.name || '').slice(0, 8) });
        });
        W.ok = ok;
      }
    } else if (W.role === 'B') {
      if (host) {
        W.hostQ = host; W.hostPid = host.pid;
        if (typeof host.rn === 'string') W.rn = host.rn.slice(0, 14);
        W.lim = okLim(host.lim); W.max = okMax(host.max);
        var hep = +host.ep || 0;
        if (hep > W.epoch) { reset(hep); A.say('새 게임을 준비해요'); }
        if (host.left && !inGame()) { leave().then(function () { A.showList(); A.say('방장이 나가서 방이 사라졌어요', 'bad'); }); return; }
        var hs = seatList(host.seats);
        if (host.go === hep && hep === W.epoch && !inGame() && hs.some(function (s) { return s.p === W.pid; })) { W.seats = hs; W.seatsEp = hep; A.say('시작!'); }
      } else if (W.hostQ && !inGame() && W.cache[W.hostPid] && W.cache[W.hostPid].left) { leave().then(function () { A.showList(); A.say('방장이 나가서 방이 사라졌어요', 'bad'); }); return; }
    } else {
      // 관전: 방장이 보이면 방장을, 안 보이면 판을 올리고 있는 선수를 따른다
      var src = host || best;
      if (src) {
        var ep = +src.ep || 0;
        if (host) { W.hostQ = host; W.hostPid = host.pid; if (typeof host.rn === 'string') W.rn = host.rn.slice(0, 14); W.lim = okLim(host.lim); }
        if (ep >= W.epoch) {
          var ss = host ? (host.go === ep ? seatList(host.seats) : null) : seatList(src.seats);
          W.epoch = ep; W.seats = ss && ss.length >= 2 ? ss : null; W.seatsEp = W.seats ? ep : -1;
        }
      }
    }
    if (W.role !== 'S' && inGame()) {
      if (data === '') loadData();
      if (data === 'ok' && !W.deal.length) { var fx = window.__wdDeal; W.deal = Array.isArray(fx) && fx.every(has) ? fx.slice(0, DEAL) : deal(); }
    }
    commit();
  }

  /* ---------- 내 차례에 하는 일 ---------- */
  function hOf(key) { var H = W.rec.h[key]; if (!H || typeof H !== 'object') H = W.rec.h[key] = { s: [], end: 0, rv: '', ri: -1 }; if (!Array.isArray(W.hw[key])) W.hw[key] = []; return H; }
  function usedHints(r) { var u = []; for (var k = 0; k < STAGES; k++) (W.hw[r + '.' + k] || []).forEach(function (w) { u.push(w); }); return u; }
  function closeHints(H, key, at) { H.end = 1; H.ri = at; H.rv = W.hw[key][at] || ''; }
  function addHint(d, word) {
    var key = d.round + '.' + d.stage, H = hOf(key), sc = score(W.sec[d.round], word);
    W.hw[key].push(word); H.s.push(sc);
    if (sc >= CUT) closeHints(H, key, H.s.length - 1);
    else if (H.s.length >= HMAX) endHints(d);
    bump();
    return sc;
  }
  /* 힌트 내기를 끝낸다: 가장 점수가 높은 힌트 하나가 공개된다. 하나도 안 냈으면 컴퓨터가 하나 낸다 */
  function endHints(d) {
    var key = d.round + '.' + d.stage, H = hOf(key);
    if (H.end) return;
    if (!H.s.length && data === 'ok') { var a = autoHint(W.sec[d.round], usedHints(d.round)); if (a) { W.hw[key].push(a); H.s.push(score(W.sec[d.round], a)); } }
    var at = -1; H.s.forEach(function (v, i) { if (at < 0 || v > H.s[at]) at = i; });
    closeHints(H, key, at); bump();
  }
  function judge(d) {
    var st = cur(d), sec = W.sec[d.round], w = [];
    for (var i in st.g) if ((st.g[i] && st.g[i] === sec) || (st.g2 && st.g2[i] && st.g2[i] === sec)) w.push(+i);
    W.rec.j[d.round + '.' + d.stage] = { w: w, open: w.length || d.stage === STAGES - 1 ? sec : '' }; bump();
  }
  function pickWord(d, i) {
    var w = W.deal[i];
    if (!w || (d.round && w === W.sec[0])) return false;
    W.sec[d.round] = w; W.rec.pk[d.round] = 1; bump(); return true;
  }

  setInterval(function () {
    if (!on()) return;
    A.setGauge('wdGauge', leftFrac());
    var el = $('wdLeft'); if (el) el.textContent = A.dclock(msLeft());
    if (W.role === 'S' || (!W.R && !W.solo) || (!W.solo && !inGame()) || !W.gAt) return;
    if (!W.solo && W.role === 'A' && W.go !== W.epoch) return;
    var d = view(), me = d.me, t = elapsed(), key, i;
    if (me < 0 || d.phase === 'end') return;
    if (d.phase === 'pick') {
      if (d.need.indexOf(me) >= 0) {
        if (t >= pickMs() && W.deal.length) { for (i = 0; i < W.deal.length; i++) if (pickWord(d, i)) break; commit(); A.say('시간이 끝나 컴퓨터가 숨은 낱말을 골랐어요'); }
        return;
      }
      // 낱말을 안 정하고 사라진 사람은 이번 라운드 출제를 건너뛴다
      if (late(t > pickMs() + graceMs())) { d.need.forEach(function (s) { W.rec.sk[d.round + '.' + s] = 1; }); bump(); commit(); }
      return;
    }
    key = d.round + '.' + d.setter;
    if (d.phase === 'hint') {
      if (d.setter === me) { if (t >= hintMs()) { endHints(d); commit(); A.say('힌트 시간이 끝났어요'); } return; }
      if (late(t > hintMs() + graceMs())) { W.rec.sk[key] = 1; bump(); commit(); }
      return;
    }
    if (d.setter === me) {
      // 채점: 모두 답을 냈거나, 시간이 끝났거나, 안 낸 사람이 전부 연결이 끊겨 있을 때
      if (!d.need.length || t > guessMs() + 5000 || (t > 20000 && d.need.every(function (s) { return awayFor(d.seats[s].p) > 20000; }))) { judge(d); commit(); }
      return;
    }
    if (d.need.indexOf(me) >= 0) { if (t >= guessMs()) { W.rec.g[key + '.' + d.stage] = ''; bump(); commit(); A.say('시간이 끝나 이번 답은 넘어갔어요'); } return; }
    if (late(t > guessMs() + 5000 + graceMs())) { W.rec.sk[key] = 1; bump(); commit(); }
  }, 250);
  /* 출제자가 사라졌다고 보고 넘기기 전에, 같은 단계에서 6초 더 지켜본다(막 깨어난 기기가 늦게 온 소식을 못 본 채 넘기지 않도록) */
  function late(cond) {
    if (!cond) { W.arm = null; return false; }
    if (!W.arm || W.arm.k !== W.gKey) { W.arm = { k: W.gKey, at: Date.now() }; return false; }
    return Date.now() - W.arm.at >= Math.min(6000, graceMs());
  }

  async function start(role, code, opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (W.R || W.status) await leave();
    if (opt.restore) restore(opt.restore);
    else { W.made = !!opt.made; W.rn = opt.rn || ''; W.ph = opt.ph || ''; if (opt.made) { W.lim = okLim(opt.lim); W.max = okMax(opt.max); } }
    A.setMode('word'); W.role = role; W.code = code;
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link'); b.add('word'); b.toggle('watch', role === 'S');
    if (W.lockCode !== code) { W.hostPid = ''; W.lockCode = code; }
    if (!W.pid) W.pid = A.newCode() + A.newCode() + A.newCode();
    if (!W.name) W.name = A.myName();
    if (role === 'A' && !W.ok.length) W.ok = [{ p: W.pid, n: W.name }];
    if (!(role === 'A' && W.made)) try { history.replaceState(null, '', '#' + (role === 'S' ? 'm-' : 'n-') + code); } catch (e) { /* 주소를 못 바꿔도 된다 */ }
    W.R = null; W.status = 'connecting';
    render();
    var room = await A.getRoom(), R = null;
    if (!room) { W.status = 'noroom'; render(); return; }
    try { R = await room.join('ssd-' + code); } catch (e) { W.status = 'noroom'; render(); return; }
    if (!on() || W.code !== code || W.status !== 'connecting') { try { R.leave(); } catch (e) { /* 그새 나갔다 */ } return; }
    W.R = R; W.status = ''; W.last = '';
    W.unsub = R.onPeers(tick);
    if (role !== 'S') loadData();
    push(); tick();
  }
  async function startSolo(opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (W.R || W.status || W.solo) await leave();
    W.solo = 'ai'; W.role = 'A'; W.name = A.myName() || '나';
    W.lim = okLim(opt.lim);
    var n = Math.max(2, Math.min(4, +opt.max || 3));
    W.max = n; W.diff = okDiff(opt.diff);
    W.seats = [{ p: 'me', n: W.name }];
    W.ai = [];
    for (var i = 0; i < n - 1; i++) {
      W.seats.push({ p: 'ai' + i, n: AI_NAMES[i] || ('AI ' + (i + 1)) });
      W.ai.push({ rec: newRec(), deal: [], sec: [], hw: {} });
    }
    W.seatsEp = W.epoch; W.go = W.epoch;
    A.setMode('word');
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link', 'watch'); b.add('word');
    if (data !== 'ok') { loadData(); render(); }
    else soloReady();
  }
  async function leave() {
    if (A && A.showResult) A.showResult(null);
    if (W.aiT) { clearTimeout(W.aiT); W.aiT = null; }
    if (W.R && W.role !== 'S') { W.left = true; push(); await new Promise(function (r) { setTimeout(r, 300); }); }
    try { if (W.unsub) W.unsub(); } catch (e) { /* 이미 끊김 */ }
    try { if (W.R) await W.R.leave(); } catch (e) { /* 이미 끊김 */ }
    W = fresh(); saved = '';
    document.body.classList.remove('watch', 'word');
    try { sessionStorage.removeItem('ssd-wd'); } catch (e) { /* 없음 */ }
    if (/^#[nm]-/.test(location.hash || '')) try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
  }
  function watchUrl() { return location.href.split('#')[0] + '#m-' + W.code; }

  /* ---------- 그리기 ---------- */
  function put(id, html) { var el = $(id); if (el && el.__h !== html) { el.innerHTML = html; el.__h = html; } }
  function frame(who, board, ctrl, info, sig) {
    // 같은 화면이면 다시 그리지 않는다(글자를 적는 중인 입력 칸이 지워지지 않게)
    if (W.sig === sig && $('board') && $('board').__wd === sig) { A.sync(); return false; }
    A.paint(who, board, ctrl, info, false, {});
    W.sig = sig; $('board').__wd = sig; $('who').__h = who; $('ctrl').__h = ctrl;
    return true;
  }
  var badge = function (v, word, cls) { return '<span class="wdh' + (cls || '') + (v >= CUT ? ' hot' : v >= 60 ? ' warm' : '') + '" data-s="' + v + '">' + (word ? '<b>' + word + '</b>' : '<b class="q">?</b>') + '<i>' + v + '</i></span>'; };
  function stageHtml(d, turn, k, e) {
    var st = turn.stages[k], mine = turn.s === d.me, words = mine ? W.hw[turn.r + '.' + k] || [] : [], h = '<div class="wdst" data-k="' + k + '"><em>' + (k + 1) + '차</em><div class="wdhs">';
    st.s.forEach(function (v, i) { var open = st.end && i === st.ri; h += badge(v, mine ? e(words[i] || '') : open ? e(st.rv) : '', open ? ' open' : ''); });
    if (!st.s.length) h += '<small>' + (st.end ? '힌트 없음' : '아직 힌트가 없어요') + '</small>';
    h += '</div>';
    if (st.end && st.rv) h += '<p class="wdrv">공개된 힌트 <b>' + e(st.rv) + '</b> ' + (st.ri >= 0 ? st.s[st.ri] : '') + '점</p>';
    var gs = [];
    d.seats.forEach(function (s, i) {
      if (i === turn.s) return;
      var g = st.g[i], g2 = st.g2 && st.g2[i], sh = st.w || i === d.me;
      if (g === undefined) { if (st.end && !st.w) gs.push('<span class="wdg">' + e(s.n) + ' <small>' + (d.left[i] ? '나감' : '적는 중') + '</small></span>'); return; }
      var ansTxt = g ? ('<b>' + e(g) + '</b>' + (g2 ? ' / <b>' + e(g2) + '</b> <small>◆피스</small>' : '')) : '<small>답 없음</small>';
      gs.push('<span class="wdg' + (st.w ? (st.w.indexOf(i) >= 0 ? ' hit' : ' miss') : '') + '">' + e(s.n) + ' ' + (sh ? ansTxt : ('<small>적음 ✓' + (g2 ? ' (피스)' : '') + '</small>')) + (st.w ? (st.w.indexOf(i) >= 0 ? ' ○' : ' ✕') : '') + '</span>');
    });
    if (gs.length) h += '<div class="wdgs">' + gs.join('') + '</div>';
    if (st.w) h += '<p class="wdres">' + (st.w.length ? st.w.map(function (i) { return e(d.seats[i].n); }).join(', ') + ' 님 정답 · +' + st.pts + '점' : '아무도 못 맞혔어요 · 출제자 ' + e(d.seats[turn.s].n) + ' 님 +' + st.pts + '점') + '</p>';
    return h + '</div>';
  }
  function turnHtml(d, turn, e, live) {
    var mine = turn.s === d.me, h = '<div class="wdt' + (live ? ' live' : '') + '" data-r="' + turn.r + '" data-s="' + turn.s + '"><h3>' + (turn.r + 1) + '라운드 · ' + e(d.seats[turn.s].n) + ' 님 출제' + (turn.r ? ' <small>점수 두 배</small>' : '') + '</h3>';
    if (mine) h += '<p class="wdsec">내 숨은 낱말 <b>' + e(W.sec[turn.r] || '') + '</b></p>';
    else if (turn.open) h += '<p class="wdsec">숨은 낱말은 <b>' + e(turn.open) + '</b></p>';
    else if (turn.cut) h += '<p class="wdsec">출제자가 자리에 없어 넘어갔어요</p>';
    for (var k = 0; k < turn.stages.length; k++) h += stageHtml(d, turn, k, e);
    return h + '</div>';
  }
  function render() {
    if (!on()) return;
    var d = view(), e = A.esc, S = W.role === 'S', me = d.me, who = '', ctrl = '', board = '';
    var info = W.solo === 'ai' ? ('숨은낱말 AI 대전 (' + DIFF[W.diff] + ') · ' + W.max + '인') : (S ? '관전 화면' : '숨은낱말') + ' · ' + (W.rn || '방 ' + W.code) + (S ? '' : ' · ' + W.name);
    var back = S ? '<button type="button" class="ghost" data-act="home">게임하러 가기</button>' : '';
    var copy = '<button type="button" class="ghost" data-wd="copyw">관전 링크 복사</button>';
    if (d.phase === 'noroom') board = '<div class="curtain"><p>지금은 연결할 수 없어요</p><small>인터넷 연결을 확인하고 처음으로 돌아가 다시 시도해 주세요.</small></div>';
    else if (d.phase === 'full') board = '<div class="curtain"><p>이 방은 지금 들어갈 수 없어요</p><small>자리가 다 찼거나 게임이 이미 시작됐어요. 관전 화면으로 구경할 수 있어요</small><button type="button" class="go" data-wd="towatch">관전 화면 보기</button><button type="button" class="ghost" data-wd="tolist">목록으로</button></div>';
    else if (d.phase === 'connecting' || d.phase === 'wait') board = '<div class="curtain"><p>' + (S ? '방 ' + e(W.code) + ' 관전 준비 중' : '방 ' + e(W.code) + '에 들어가는 중') + '</p><small>' + (W.R ? (S ? '선수들이 들어오면 여기에 보여요' : '잠시만 기다려 주세요') : '연결 중…') + '</small></div>';
    else if (d.phase === 'lobby') {
      var hostPid = W.role === 'A' ? W.pid : W.hostPid, n = d.list.length;
      var pl = d.list.map(function (s) { return '<span class="pn' + (s.p === W.pid && !S ? ' me' : '') + '">' + e(s.n) + (s.p === hostPid ? ' (방장)' : '') + '</span>'; }).join('');
      board = '<div class="curtain"><p class="invite">' + (W.role === 'A' ? '숨은낱말 방을 만들었어요' : '숨은낱말 방') + '</p><div class="code" data-code="' + e(W.code) + '">' + e(W.rn || W.code) + '</div><div class="pl" id="wdPl">' + pl + '</div>'
        + '<small>' + n + '/' + W.max + '명 · 힌트 시간 ' + W.lim + '분 · ' + (W.role === 'A' ? (n >= 2 ? '시작을 누르면 모두 함께 시작해요.' : (W.ph ? '비밀번호 방 · ' : '') + '대기방 목록에 올라갔어요. 한 명 더 들어오면 시작할 수 있어요.') : '방장이 시작을 누르면 시작해요.') + '</small>'
        + '<small class="wdhow">낱말 다섯 개 중 하나를 숨기고, 차례로 출제자가 되어 힌트를 내요. 다른 사람에게는 힌트의 유사도 점수만 보이고, 가장 가까운 힌트 하나만 공개돼요. 남의 숨은 낱말을 맞히면 1점, 아무도 못 맞히면 출제자가 1·2·3점. 2라운드는 두 배예요.</small>'
        + (W.role === 'A' ? '<button type="button" class="go" data-wd="go"' + (n >= 2 ? '' : ' disabled') + '>시작</button>' : '') + (S ? '' : copy) + '<small class="wdsrc">낱말 자료: fastText (CC BY-SA 3.0) · open-korean-text (Apache 2.0)</small></div>';
    }
    if (board) { frame('', board, back, info, 'c|' + board + back + info); return; }

    // 게임 화면: 점수판 · 지금 차례 · 입력 · 지난 차례
    var seats = d.seats, nm = function (i) { return e(seats[i].n); }, rk = ranks(d.score);
    var sc = seats.map(function (s, i) { return '<span class="wdp' + (i === me ? ' me' : '') + (i === d.setter && d.phase !== 'end' ? ' set' : '') + (d.left[i] ? ' left' : isAway(s.p) ? ' away' : '') + '" data-i="' + i + '">' + (d.phase === 'end' ? '<i>' + rk[i] + '등</i>' : '') + nm(i) + ' <b>' + d.score[i] + '</b><em class="wdpc" title="남은 피스(추가 정답권)">◆' + (d.pieces ? d.pieces[i] : 0) + '</em>' + (d.left[i] ? ' <small>나감</small>' : isAway(s.p) ? ' <small>끊김</small>' : '') + '</span>'; }).join('');
    var clock = ' · 남은 시간 <span id="wdLeft"></span>', bar = A.gauge('wdGauge', 1), sub = (d.round + 1) + '라운드', turn = d.turns[d.turns.length - 1], st = cur(d), form = '', live = '';
    if (data === 'fail' && !S) form = '<p class="wdnote bad">낱말 사전을 불러오지 못했어요. 인터넷을 확인해 주세요.</p><button type="button" class="go sm" data-wd="reload">사전 다시 불러오기</button>';
    if (d.phase === 'pick') {
      var needMe = d.need.indexOf(me) >= 0;
      who = (needMe ? '숨은 낱말을 고르세요' : S ? '모두 숨은 낱말을 고르는 중' : '다른 사람이 고르는 중 · 기다려 주세요') + '<small>' + sub + (d.round ? ' · 점수 두 배' : '') + clock + '</small>' + bar;
      if (needMe && !form) {
        if (!W.deal.length) form = '<p class="wdnote">낱말 사전을 불러오는 중…</p>';
        else form = '<div class="wdpick" id="wdPick">' + W.deal.map(function (w, i) { var used = d.round && w === W.sec[0]; return '<button type="button" class="chip' + (i === W.pickSel ? ' on' : '') + '" data-wd="pick" data-i="' + i + '"' + (used ? ' disabled' : '') + '>' + e(w) + '</button>'; }).join('') + '</div><button type="button" class="go" data-wd="pickok"' + (W.pickSel >= 0 ? '' : ' disabled') + '>이 낱말로 정하기</button><small class="wdtip">남이 맞히기 어려운 낱말일수록 유리해요. 2라운드에는 남은 네 개 중에서 다시 골라요.</small>';
      } else if (!S && me >= 0 && W.sec[d.round]) form = '<p class="wdsec">내 숨은 낱말 <b>' + e(W.sec[d.round]) + '</b></p>';
      live = '<p class="wdnote">고르는 중: ' + d.need.map(nm).join(', ') + '</p>';
    } else if (d.phase === 'hint' || d.phase === 'guess') {
      var setMe = d.setter === me, stg = (d.stage + 1) + '차', gain = (d.round ? 2 : 1), win = (d.stage + 1) * gain;
      sub += ' · ' + nm(d.setter) + ' 님 출제 · ' + stg + ' (맞히면 ' + gain + '점 · 못 맞히면 출제자 ' + win + '점)';
      if (d.phase === 'hint') {
        who = (setMe ? '힌트를 내세요 (' + st.s.length + '/' + HMAX + ')' : nm(d.setter) + ' 님이 힌트를 내는 중') + '<small>' + sub + clock + '</small>' + bar;
        if (setMe && !form) form = data !== 'ok' ? '<p class="wdnote">낱말 사전을 불러오는 중…</p>' : '<div class="wdform"><input id="wdIn" class="namein" data-wdin="hint" maxlength="8" placeholder="한글 명사 힌트" autocomplete="off" autocapitalize="off" enterkeyhint="send"><button type="button" class="go" data-wd="hint">힌트 내기</button></div><div class="wdsug" id="wdSug"></div><button type="button" class="ghost" data-wd="hend"' + (st.s.length ? '' : ' disabled') + '>힌트 그만 내기</button><small class="wdtip">사전에 있는 한글 명사를 입력하거나 아래 추천 낱말을 눌러 힌트를 내세요. ' + CUT + '점 이상이면 즉시 공개되고, 그만 내면 가장 높은 점수의 힌트가 공개돼요.</small>';
      } else {
        var needG = d.need.indexOf(me) >= 0;
        var canPiece = needG && d.pieces && d.pieces[me] > 0 && turn && !turn.usedPiece[me];
        who = (setMe ? '다른 사람들이 답을 적는 중' : needG ? '숨은 낱말을 맞혀 보세요' : S ? '답을 적는 중' : '답을 냈어요 · 기다려 주세요') + '<small>' + sub + clock + '</small>' + bar;
        if (needG && !form) {
          form = '<div class="wdform"><input id="wdIn" class="namein" data-wdin="guess" maxlength="8" placeholder="숨은 낱말은?" autocomplete="off" autocapitalize="off" enterkeyhint="send">'
            + (canPiece && W.usePiece ? '<input id="wdIn2" class="namein" data-wdin="guess" maxlength="8" placeholder="추가 답 (피스 1개)" autocomplete="off" autocapitalize="off" enterkeyhint="send">' : '')
            + '<button type="button" class="go" data-wd="guess">답 내기</button></div>'
            + (canPiece ? '<button type="button" class="chip' + (W.usePiece ? ' on' : '') + '" data-wd="piece">◆ 피스 사용 (+답 1개 · 남은 ' + d.pieces[me] + '개)</button>' : '')
            + '<small class="wdtip">한 단어당 피스 1개를 써서 답을 2개 낼 수 있어요. 모두 낸 뒤 함께 공개돼요.</small>';
        }
      }
      live = turnHtml(d, turn, e, true);
    } else {
      var top = []; rk.forEach(function (r, i) { if (r === 1) top.push(nm(i)); });
      who = (d.alone ? '게임 끝 (다른 사람이 모두 나감)' : '게임 끝 · ' + top.join(', ') + ' 님 1등') + '<small>' + seats.map(function (s, i) { return nm(i) + ' ' + d.score[i] + '점'; }).join(' · ') + '</small>';
      if (W.role === 'A') ctrl = '<button type="button" class="go" data-wd="new">새 게임</button>';
      if (!S) ctrl += '<button type="button" class="ghost" data-wd="respop">결과 보기</button><button type="button" class="ghost" data-wd="tolist">목록으로</button>';
    }
    var past = d.turns.filter(function (t) { return t.done; }).reverse().map(function (t) { return turnHtml(d, t, e, false); }).join('');
    var log = past ? '<h4 class="wdlh">지난 차례</h4>' + past : '';
    if (!S && !W.solo && d.phase !== 'end') ctrl += copy;
    if (W.solo === 'ai' && d.phase !== 'end') ctrl += '<button type="button" class="ghost" data-wd="tolist">나가기</button>';
    ctrl += back;
    var fresh1 = frame(who, '<div class="wdsc" id="wdSc"></div><div id="wdLive"></div><div id="wdForm"></div><div id="wdLog"></div>', ctrl, info, 'g');
    if (!fresh1) { put('who', who); put('ctrl', ctrl); if ($('info').textContent !== info) $('info').textContent = info; }
    put('wdSc', sc); put('wdLive', live);
    var had = $('wdForm').__h; put('wdForm', form); put('wdLog', log);
    if (had !== form) { var inp = $('wdIn'); if (inp) try { inp.focus({ preventScroll: true }); } catch (x) { /* 못 잡아도 된다 */ } }
    A.setGauge('wdGauge', leftFrac());
    var el = $('wdLeft'); if (el) el.textContent = A.dclock(msLeft());
    if (A.showResult) {
      if (!S && d.phase === 'end') {
        var topRaw = []; rk.forEach(function (r, i) { if (r === 1) topRaw.push(seats[i].n); });
        var ord = seats.map(function (s, i) { return { i: i, n: s.n, sc: d.score[i], rk: rk[i] }; }).sort(function (a, b) { return a.rk - b.rk || a.i - b.i; });
        var listHtml = '<ol>' + ord.map(function (x) { return '<li class="' + (x.i === me ? 'me' : '') + '"><b>' + x.rk + '위</b><span>' + e(x.n) + '</span><em>' + x.sc + '점</em></li>'; }).join('') + '</ol>';
        var wActs = [];
        if (W.role === 'A') wActs.push({ label: '다음 게임 진행', cls: 'go', onClick: function () { act('new'); } });
        wActs.push({ label: '레벨 · 옵션 변경', cls: 'new', onClick: function () { if (A.openMake) A.openMake({ kind: 'word', wdMode: W.solo === 'ai' ? 'ai' : 'online', diff: W.diff, max: W.max, lim: W.lim }); } });
        wActs.push({ label: '대기실로 이동', cls: 'ghost', onClick: function () { leave().then(function () { A.showList(); }); } });
        A.showResult({
          key: 'wdend-' + W.code + '-' + W.epoch,
          title: d.alone ? '게임 끝 (다른 사람이 모두 나감)' : (topRaw.join(', ') + ' 님 우승!'),
          sub: '숨은낱말 최종 순위',
          list: listHtml,
          actions: wActs
        });
      } else A.showResult(null);
    }
  }

  /* ---------- 입력 ---------- */
  function submit(kind) {
    var d = view(), me = d.me, inp = $('wdIn'), word = norm(inp ? inp.value : '');
    if (me < 0 || !inp) return;
    if (kind === 'hint') {
      if (d.phase !== 'hint' || d.setter !== me || data !== 'ok') return;
      var sec = W.sec[d.round];
      if (!word) { A.say('힌트 낱말을 적어 주세요', 'bad'); return; }
      if (word === sec) { A.say('숨은 낱말 자체는 힌트로 낼 수 없어요', 'bad'); return; }
      if (!has(word)) { A.say('"' + word + '" 은(는) 사전에 없는 낱말이에요. 다른 명사로 내 보세요', 'bad'); return; }
      if (usedHints(d.round).indexOf(word) >= 0) { A.say('이미 낸 힌트예요', 'bad'); return; }
      var sc = addHint(d, word);
      inp.value = '';
      var sg = $('wdSug'); if (sg) sg.innerHTML = '';
      commit();
      A.say(sc >= CUT ? '"' + word + '" ' + sc + '점 · ' + CUT + '점 이상이라 이 힌트가 공개되고 힌트가 끝났어요' : '"' + word + '" ' + sc + '점', sc >= CUT ? 'bad' : '');
      return;
    }
    if (d.phase !== 'guess' || d.need.indexOf(me) < 0) return;
    if (!/^[가-힣]{1,12}$/.test(word)) { A.say('답을 한글 낱말로 적어 주세요', 'bad'); return; }
    var gKey = d.round + '.' + d.setter + '.' + d.stage;
    var inp2 = $('wdIn2'), w2 = W.usePiece && inp2 ? norm(inp2.value) : '';
    if (W.usePiece && inp2) {
      if (!/^[가-힣]{1,12}$/.test(w2)) { A.say('피스로 낼 두 번째 답도 한글 낱말로 적어 주세요 (안 쓰려면 피스 사용을 끄세요)', 'bad'); return; }
      if (w2 === word) { A.say('두 번째 답은 첫 번째 답과 다르게 적어 주세요', 'bad'); return; }
      W.rec.g2[gKey] = w2;
    }
    W.rec.g[gKey] = word; W.usePiece = false; bump();
    commit(); A.say(w2 ? '피스 1개를 써서 답 2개를 냈어요' : '답을 냈어요. 모두 내면 함께 공개돼요');
  }
  function act(a, b) {
    if (a === 'copyw') { navigator.clipboard.writeText(watchUrl()).then(function () { A.say('관전 화면 링크를 복사했어요'); }).catch(function () { A.say(watchUrl()); }); return; }
    if (a === 'towatch') { start('S', W.code); return; }
    if (a === 'reload') { data = ''; loadData(); render(); return; }
    if (a === 'tolist') {
      var d0 = view();
      if (A.confirmNav && W.role !== 'S' && ['pick', 'hint', 'guess'].indexOf(d0.phase) >= 0) {
        A.confirmNav('게임에서 나갈까요?', '지금 나가면 진행 중인 숨은낱말 게임이 종료돼요.', '대기실로 이동', function () { leave().then(function () { A.showList(); }); });
        return;
      }
      leave().then(function () { A.showList(); }); return;
    }
    if (a === 'respop') { if (A.reopenResult) A.reopenResult(); return; }
    if (W.role === 'S' || (!W.R && !W.solo)) return;
    var d = view();
    if (a === 'go') {
      if (W.role !== 'A' || d.phase !== 'lobby') return;
      var seats = W.ok.filter(function (s) { return s.p === W.pid || !isAway(s.p); });
      if (seats.length < 2) { A.say('두 명 이상 있어야 시작할 수 있어요', 'bad'); return; }
      W.ok = seats; W.seats = seatList(seats); W.seatsEp = W.epoch; W.go = W.epoch; W.rec = newRec(); W.deal = []; W.sec = []; W.hw = {};
      A.say('시작!'); tick(); return;
    }
    if (a === 'new') {
      if (W.role !== 'A' || d.phase !== 'end') return;
      if (W.solo === 'ai') {
        startSolo({ max: W.max, diff: W.diff, lim: W.lim });
        return;
      }
      var keep = (W.seats || []).filter(function (s) { return s.p === W.pid || (!isAway(s.p) && !(W.cache[s.p] && W.cache[s.p].left)); });
      reset(W.epoch + 1); W.go = -1; W.ok = keep.length ? keep : [{ p: W.pid, n: W.name }];
      A.say('새 게임을 준비해요'); commit(); return;
    }
    if (a === 'pick') { W.pickSel = +b.dataset.i; render(); return; }
    if (a === 'pickok') { if (d.phase === 'pick' && d.need.indexOf(d.me) >= 0 && pickWord(d, W.pickSel)) { commit(); A.say('숨은 낱말을 정했어요'); } return; }
    if (a === 'piece') { W.usePiece = !W.usePiece; render(); return; }
    if (a === 'sug' && b && b.dataset.w) { var inp = $('wdIn'); if (inp) { inp.value = b.dataset.w; submit('hint'); } return; }
    if (a === 'hint' || a === 'guess') { submit(a); return; }
    if (a === 'hend') { if (d.phase === 'hint' && d.setter === d.me && cur(d).s.length) { endHints(d); commit(); A.say('힌트를 끝냈어요. 가장 가까운 힌트가 공개됐어요'); } }
  }
  document.addEventListener('input', function (e) {
    if (!on() || !e.target || e.target.id !== 'wdIn' || e.target.dataset.wdin !== 'hint' || data !== 'ok') return;
    var box = $('wdSug'); if (!box) return;
    var d = view(), ex = usedHints(d.round).concat(W.sec[d.round] ? [W.sec[d.round]] : []);
    var list = suggest(e.target.value, ex, 8);
    box.innerHTML = list.map(function (w) { return '<button type="button" class="wdsg" data-wd="sug" data-w="' + A.esc(w) + '">' + A.esc(w) + '</button>'; }).join('');
  });
  document.addEventListener('click', function (e) {
    if (!on() || !e.target.closest) return;
    var b = e.target.closest('[data-wd]');
    if (b && !b.disabled) act(b.dataset.wd, b);
  });
  // 입력 칸에서 Enter: 한글 조합이 끝난 뒤의 값으로 낸다
  document.addEventListener('keydown', function (e) {
    if (!on() || e.key !== 'Enter' || !e.target || !e.target.dataset || !e.target.dataset.wdin) return;
    e.preventDefault();
    var kind = e.target.dataset.wdin;
    setTimeout(function () { if (on() && $('wdIn') && $('wdIn').dataset.wdin === kind && $('wdIn').value) submit(kind); }, e.isComposing ? 60 : 0);
  }, true);

  var CSS = 'body.word .pad,body.word .set{display:none}'
    + '.wdsc{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-bottom:12px}'
    + '.wdp{padding:5px 11px;border:1px solid var(--line);border-radius:18px;font-size:14px;color:var(--ink)}'
    + '.wdp b{color:var(--gold2);font:900 16px/1 var(--serif);margin-left:2px}.wdp i{font-style:normal;color:var(--sub);margin-right:5px;font-size:12px}.wdpc{font-style:normal;color:var(--gold);font-size:12px;margin-left:5px}'
    + '.wdsug{display:flex;flex-wrap:wrap;gap:5px;justify-content:center;max-width:460px}'
    + '.wdsg{min-height:34px;padding:0 11px;border:1px solid var(--line);border-radius:16px;background:var(--panel2);color:var(--ink);font-size:13px}.wdsg:hover{border-color:var(--gold);color:var(--gold2)}'
    + '.wdp.me{border-color:var(--gold)}.wdp.set{background:var(--panel2);box-shadow:0 0 0 2px var(--gold2)}.wdp.away,.wdp.left{opacity:.5}'
    + '.wdt{border:1px solid var(--line);border-radius:6px;padding:10px 12px;margin:0 auto 10px;max-width:520px;text-align:left}'
    + '.wdt.live{border-color:var(--gold)}'
    + '.wdt h3{margin:0 0 6px;font:900 16px/1.3 var(--serif);color:var(--gold2)}.wdt h3 small{font:400 12px/1 sans-serif;color:var(--sub);margin-left:6px}'
    + '.wdsec{margin:4px 0 8px;font-size:14px;color:var(--sub);text-align:center}.wdsec b{color:var(--ink);font:900 20px/1 var(--serif);margin-left:6px}'
    + '.wdst{border-top:1px dashed var(--line);padding:8px 0 4px}.wdst em{font-style:normal;font-weight:700;font-size:13px;color:var(--sub);margin-right:8px;float:left;line-height:34px}'
    + '.wdhs{display:flex;flex-wrap:wrap;gap:5px;min-height:34px;align-items:center}.wdhs small{color:var(--sub);font-size:13px}'
    + '.wdh{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border:1px solid var(--line);border-radius:4px;font-size:14px;background:#0c0c11}'
    + '.wdh b{font-weight:700}.wdh b.q{color:var(--sub)}.wdh i{font-style:normal;font:900 15px/1 var(--serif);color:var(--sub)}'
    + '.wdh.warm i{color:var(--y)}.wdh.hot i{color:var(--r)}.wdh.open{border-color:var(--gold2);box-shadow:0 0 0 1px var(--gold2)}'
    + '.wdrv{margin:8px 0 2px;font-size:14px;color:var(--sub)}.wdrv b{color:var(--gold2);font:900 19px/1 var(--serif);margin:0 4px}'
    + '.wdgs{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}.wdg{font-size:13px;padding:3px 8px;border:1px solid var(--line);border-radius:4px}.wdg small{color:var(--sub)}'
    + '.wdg.hit{border-color:var(--g);color:#7fe0b3}.wdg.miss{opacity:.75}'
    + '.wdres{margin:6px 0 0;font-size:13px;font-weight:700;color:var(--gold2)}'
    + '#wdForm{display:grid;gap:10px;justify-items:center;margin:14px 0}'
    + '.wdform{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;width:100%}.wdform .namein{width:min(220px,100%)}'
    + '.wdpick{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}.wdpick .chip{font:900 18px/1 var(--serif);min-height:52px;padding:0 16px}'
    + '.wdtip,.wdhow{display:block;text-align:center;color:var(--sub);font-size:13px;max-width:460px;line-height:1.5}'
    + '.wdnote{text-align:center;color:var(--sub);font-size:14px;margin:6px 0}.wdnote.bad{color:#ff8b93}'
    + '.wdlh{margin:16px 0 8px;text-align:center;font:700 13px/1 sans-serif;color:var(--sub);letter-spacing:.1em}'
    + '.wdsrc{display:block;text-align:center;color:#6b665c;font-size:11px;margin-top:14px}'
    + '@media (max-width:480px){.wdpick .chip{min-height:46px;font-size:16px;padding:0 13px}.wdform .namein{width:100%}}'
    + '@media (min-width:640px){.wdt{max-width:600px;padding:12px 16px}}';

  api.init = function (h) {
    A = h;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
  };
  api.start = start;
  api.startSolo = startSolo;
  api.leave = leave;
  api.render = render;
  api.active = function () { return !!(W.R || W.status || W.solo); };
  /* 대기방 목록에 올릴 내 방 정보(내가 방장일 때만) */
  api.info = function () {
    if (!on() || W.solo || !W.R || W.role !== 'A' || !W.made) return null;
    return { g: 'room', code: W.code, kind: 'word', rn: W.rn, host: W.name, n: W.ok.length, max: W.max, L: 0, lv: 0, lim: W.lim, ph: W.ph || '', st: W.go === W.epoch ? 'play' : 'wait' };
  };
  /* 주소: #n-<방코드> 입장, #m-<방코드> 관전 */
  api.fromHash = function () {
    var m = /^#([nm])-([a-z0-9]{4,8})(?:-([a-z0-9]{1,12}))?$/.exec(location.hash || '');
    if (!m || !A) return false;
    var watch = m[1] === 'm', code = m[2];
    if (on() && W.code === code && (W.role === 'S') === watch && (W.R || W.status === 'connecting')) return true;
    if (watch) { start('S', code); return true; }
    var s = readSession();
    if (s && s.code === code && s.name && (s.role === 'A' || s.role === 'B')) { start(s.role, code, { restore: s }); return true; }
    A.askName(function () { start('B', code, { ph: m[3] || '' }); });
    return true;
  };
  /* 새로고침한 방장: 주소에 방 코드가 없으므로 저장해 둔 것으로 되살린다 */
  api.boot = function () {
    var s = readSession();
    if (!A || !s || s.role !== 'A' || !s.made || !/^[a-z0-9]{4,8}$/.test(s.code || '')) return false;
    start('A', s.code, { restore: s });
    return true;
  };
  api.peek = function () { var d = view(); return { phase: d.phase, round: d.round, setter: d.setter, stage: d.stage, me: d.me, need: d.need, score: d.score, n: d.seats ? d.seats.length : 0, role: W.role, data: data, sec: W.sec.slice(), deal: W.deal.slice(), hints: cur(d) ? cur(d).s.slice() : [], rv: cur(d) ? cur(d).rv : '' }; };
})(typeof window !== 'undefined' ? window : globalThis);
