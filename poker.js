/* 기억포커(Memory Poker): 4×4 카드 16장을 암기한 뒤 공유 카드 3장과 조합할 2장을 골라 족보 대결하는 2~6인 게임.
   - 앞부분 rules 는 화면 없이 도는 순수 함수다(tests/poker-rules.js 가 node 로 검사한다)
   - 씨앗값(seed)과 라운드 번호로 16장 격자 + 3장 공유 카드를 결정론적으로 배분한다
   - 온라인(2~6인 + 관전)과 혼자하기(AI 대전 2~4인, 쉬움/보통/어려움 기억력 모델)를 모두 지원한다 */
(function (root) {
  'use strict';
  var MAXP = 6, GRID_N = 16, BOARD_N = 3, PICK_MS = 30000;
  var SUITS = ['♠', '♥', '♦', '♣'];
  var RANKS = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  var HAND_NAMES = [
    '하이카드', '원페어', '투페어', '트리플', '스트레이트',
    '플러시', '풀하우스', '포카드', '스트레이트 플러시', '로열 스트레이트 플러시'
  ];

  /* ---------- 결정론 난수 · 카드 배분 ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function roundSeed(seed, r) {
    return ((+seed || 1) * 2654435761 + (r + 1) * 1013904223) >>> 0;
  }
  function cardInfo(id) {
    var s = Math.floor(id / 13), r = (id % 13) + 2;
    return { id: id, s: s, r: r, suit: SUITS[s], label: RANKS[r], red: s === 1 || s === 2 };
  }
  function cardText(id) {
    var c = cardInfo(id);
    return c.suit + c.label;
  }
  function dealRound(seed, r) {
    var rnd = mulberry32(roundSeed(seed, r)), deck = [], i, j, tmp;
    for (i = 0; i < 52; i++) deck.push(i);
    for (i = 51; i > 0; i--) {
      j = Math.floor(rnd() * (i + 1));
      tmp = deck[i]; deck[i] = deck[j]; deck[j] = tmp;
    }
    return { grid: deck.slice(0, GRID_N), board: deck.slice(GRID_N, GRID_N + BOARD_N) };
  }

  /* ---------- 5장 포커 족보 판정 (동점 시 무늬 서열: ♠ > ♥ > ♦ > ♣) ---------- */
  function evalHand(cards5) {
    if (!Array.isArray(cards5) || cards5.length !== 5) return { cat: -1, name: '무효', detail: '', tie: [0], suitTie: [0] };
    var arr = [], ranks = [], suits = [], cnt = {}, i;
    for (i = 0; i < 5; i++) {
      var c = cardInfo(cards5[i]);
      arr.push(c); ranks.push(c.r); suits.push(c.s);
      cnt[c.r] = (cnt[c.r] || 0) + 1;
    }
    ranks.sort(function (a, b) { return b - a; });
    var flush = suits[0] === suits[1] && suits[1] === suits[2] && suits[2] === suits[3] && suits[3] === suits[4];
    var uniq = Object.keys(cnt).map(Number).sort(function (a, b) { return cnt[b] - cnt[a] || b - a; });
    var counts = uniq.map(function (r) { return cnt[r]; });
    var straight = false, stHigh = 0;
    if (uniq.length === 5) {
      if (ranks[0] - ranks[4] === 4) { straight = true; stHigh = ranks[0]; }
      else if (ranks[0] === 14 && ranks[1] === 5 && ranks[2] === 4 && ranks[3] === 3 && ranks[4] === 2) { straight = true; stHigh = 5; }
    }
    // 무늬 서열(♠=3 > ♥=2 > ♦=1 > ♣=0) 비교용 정렬: 핵심 족보 카드 → 높은 숫자 → 높은 무늬 순
    arr.sort(function (a, b) {
      if (straight && stHigh === 5) {
        var ar = a.r === 14 ? 1 : a.r, br = b.r === 14 ? 1 : b.r;
        return br - ar || a.s - b.s;
      }
      return cnt[b.r] - cnt[a.r] || b.r - a.r || a.s - b.s;
    });
    var suitTie = arr.map(function (c) { return 3 - c.s; });
    var topSuit = arr[0].suit;
    var cat = 0, tie = ranks.slice(), detail = '';
    if (straight && flush) {
      cat = stHigh === 14 ? 9 : 8;
      tie = [stHigh];
      detail = stHigh === 14 ? (topSuit + ' A-K-Q-J-10') : (topSuit + RANKS[stHigh] + ' 탑');
    } else if (counts[0] === 4) {
      cat = 7; tie = [uniq[0], uniq[1]];
      detail = RANKS[uniq[0]] + ' 포카드';
    } else if (counts[0] === 3 && counts[1] === 2) {
      cat = 6; tie = [uniq[0], uniq[1]];
      detail = RANKS[uniq[0]] + ' · ' + RANKS[uniq[1]];
    } else if (flush) {
      cat = 5; tie = ranks.slice();
      detail = topSuit + RANKS[ranks[0]] + ' 탑';
    } else if (straight) {
      cat = 4; tie = [stHigh];
      detail = topSuit + RANKS[stHigh] + ' 탑';
    } else if (counts[0] === 3) {
      cat = 3; tie = [uniq[0], uniq[1], uniq[2]];
      detail = topSuit + RANKS[uniq[0]] + ' 트리플';
    } else if (counts[0] === 2 && counts[1] === 2) {
      cat = 2; tie = [uniq[0], uniq[1], uniq[2]];
      detail = topSuit + RANKS[uniq[0]] + ' · ' + RANKS[uniq[1]];
    } else if (counts[0] === 2) {
      cat = 1; tie = [uniq[0], uniq[1], uniq[2], uniq[3]];
      detail = topSuit + RANKS[uniq[0]] + ' 원페어';
    } else {
      cat = 0; tie = ranks.slice();
      detail = topSuit + RANKS[ranks[0]] + ' 하이';
    }
    return { cat: cat, name: HAND_NAMES[cat], detail: detail, tie: tie, suitTie: suitTie };
  }
  function compareHands(a, b) {
    if (!a && !b) return 0;
    if (!a) return -1;
    if (!b) return 1;
    if (a.cat !== b.cat) return a.cat - b.cat;
    var n = Math.max(a.tie.length, b.tie.length), i;
    for (i = 0; i < n; i++) {
      var av = a.tie[i] || 0, bv = b.tie[i] || 0;
      if (av !== bv) return av - bv;
    }
    var sa = a.suitTie || [], sb = b.suitTie || [], sn = Math.max(sa.length, sb.length);
    for (i = 0; i < sn; i++) {
      var asv = sa[i] || 0, bsv = sb[i] || 0;
      if (asv !== bsv) return asv - bsv;
    }
    return 0;
  }
  function bestChoice(grid, board) {
    var best = null, pair = [0, 1];
    for (var i = 0; i < grid.length; i++) {
      for (var j = i + 1; j < grid.length; j++) {
        var h = evalHand([grid[i], grid[j], board[0], board[1], board[2]]);
        if (!best || compareHands(h, best) > 0) { best = h; pair = [i, j]; }
      }
    }
    return { pair: pair, hand: best };
  }

  /* ---------- AI 기억력 모델 ---------- */
  function neighbors4(idx) {
    var r = idx >> 2, c = idx & 3, out = [];
    if (r > 0) out.push(idx - 4);
    if (r < 3) out.push(idx + 4);
    if (c > 0) out.push(idx - 1);
    if (c < 3) out.push(idx + 1);
    return out;
  }
  function aiPick(grid, board, diff, rnd) {
    rnd = rnd || Math.random;
    var kKnown = diff === 'hard' ? 14 : diff === 'easy' ? 5 : 10;
    var slipRate = diff === 'hard' ? 0.03 : diff === 'easy' ? 0.25 : 0.12;
    var idxs = [], i, j, tmp;
    for (i = 0; i < GRID_N; i++) idxs.push(i);
    for (i = GRID_N - 1; i > 0; i--) {
      j = Math.floor(rnd() * (i + 1));
      tmp = idxs[i]; idxs[i] = idxs[j]; idxs[j] = tmp;
    }
    // AI가 기억하는 위치 맵: remembered[pos] = cardId (일부는 인접 칸과 헷갈림)
    var mem = {};
    for (i = 0; i < kKnown; i++) {
      var pos = idxs[i];
      if (rnd() < slipRate) {
        var nbs = neighbors4(pos);
        var fakePos = nbs[Math.floor(rnd() * nbs.length)];
        mem[fakePos] = grid[pos];
      } else {
        mem[pos] = grid[pos];
      }
    }
    var knownPos = Object.keys(mem).map(Number);
    if (knownPos.length < 2) return [idxs[0], idxs[1]].sort(function (a, b) { return a - b; });
    var cands = [];
    for (i = 0; i < knownPos.length; i++) {
      for (j = i + 1; j < knownPos.length; j++) {
        var p1 = knownPos[i], p2 = knownPos[j];
        if (mem[p1] === mem[p2]) continue;
        var h = evalHand([mem[p1], mem[p2], board[0], board[1], board[2]]);
        cands.push({ pair: p1 < p2 ? [p1, p2] : [p2, p1], hand: h });
      }
    }
    if (!cands.length) return [idxs[0], idxs[1]].sort(function (a, b) { return a - b; });
    cands.sort(function (a, b) { return compareHands(b.hand, a.hand); });
    // 쉬움 난이도는 가끔 2~4위 조합이나 미기억 칸을 섞어 선택
    if (diff === 'easy' && rnd() < 0.35 && cands.length > 1) {
      var pickAt = Math.min(cands.length - 1, 1 + Math.floor(rnd() * 3));
      return cands[pickAt].pair;
    }
    return cands[0].pair;
  }

  /* ---------- 판 재생 (결정론) ---------- */
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function newRec() { return { v: 0, m: {}, p: {}, n: {} }; }
  function validPair(x) {
    if (!Array.isArray(x) || x.length !== 2) return null;
    var a = +x[0], b = +x[1];
    if ((a | 0) !== a || (b | 0) !== b || a < 0 || a >= GRID_N || b < 0 || b >= GRID_N || a === b) return null;
    return a < b ? [a, b] : [b, a];
  }
  function cleanRec(r) {
    r = obj(r);
    return { m: obj(r.m), p: obj(r.p), n: obj(r.n) };
  }
  /* n명의 기록으로 현재 판 상태를 계산한다.
     - rec.m[r]: 라운드 r 암기 완료(또는 시간 초과) 표시
     - rec.p[r]: 라운드 r에서 선택한 카드 인덱스 2개 [i, j]
     - rec.n[r]: 라운드 r 결과 확인 후 다음 라운드로 진행 표시(방장 또는 합의)
     - left[i]: 나간 사람. 이미 올린 기록은 그대로 쓰고, 꼭 필요한 카드 선택이 없을 때만 dropped 가 된다 */
  function replay(seed, rounds, n, recs, left) {
    rounds = Math.max(1, Math.min(9, +rounds || 5));
    left = left || [];
    var R = [], score = [], i, d = { n: n, rounds: rounds, score: score, history: [], phase: 'end', round: rounds - 1, need: [], deal: null, picks: {}, hands: {}, winners: [], best: null, dropped: [] };
    for (i = 0; i < n; i++) { R.push(cleanRec(recs[i])); score.push(0); d.dropped.push(false); }
    var alive = [];
    for (i = 0; i < n; i++) if (!left[i]) alive.push(i);
    // 남은 사람이 한 명 이하인데 누군가를 기다려야 하면 거기서 끝낸다. 그때까지의 배분·점수·기록은 남는다
    var alone = function (r, dl, picks) {
      d.phase = 'end'; d.alone = true; d.round = r; d.deal = dl; d.picks = picks; d.dropped = d.dropped.map(function (_, k) { return !!left[k]; });
      return d;
    };

    for (var r = 0; r < rounds; r++) {
      var dl = dealRound(seed, r);
      var key = String(r);
      // 1. 암기 단계: 방장(0번) 또는 살아있는 전원(혹은 누구든 시간 초과 force=2)이 암기 종료를 올렸는지 확인
      var memForced = false, memNeed = [];
      for (i = 0; i < n; i++) {
        if (R[i].m[key] === 2) memForced = true;
        if (left[i]) continue;
        if (!R[i].m[key]) memNeed.push(i);
      }
      if (!memForced && memNeed.length) {
        if (alive.length < 2) return alone(r, dl, {});
        d.phase = 'memorize'; d.round = r; d.need = memNeed; d.deal = dl;
        return d;
      }
      // 2. 선택 단계: 살아있는 모든 참가자가 2장 선택을 완료할 때까지 대기
      var picks = {}, pickNeed = [], gone = false;
      for (i = 0; i < n; i++) {
        var pr = validPair(R[i].p[key]);
        if (pr) picks[i] = pr;
        else if (left[i]) { d.dropped[i] = true; gone = true; }
        else pickNeed.push(i);
      }
      if (alive.length < 2 && (gone || pickNeed.length)) return alone(r, dl, picks);
      if (pickNeed.length) {
        d.phase = 'pick'; d.round = r; d.need = pickNeed; d.deal = dl; d.picks = picks;
        return d;
      }
      // 3. 족보 판정
      var hands = {}, bestH = null, winners = [];
      for (i = 0; i < n; i++) {
        if (!picks[i]) continue;
        var h = evalHand([dl.grid[picks[i][0]], dl.grid[picks[i][1]], dl.board[0], dl.board[1], dl.board[2]]);
        hands[i] = h;
        if (!bestH || compareHands(h, bestH) > 0) { bestH = h; winners = [i]; }
        else if (compareHands(h, bestH) === 0) { winners.push(i); }
      }
      winners.forEach(function (w) { score[w] += 1; });
      var opt = bestChoice(dl.grid, dl.board);
      var recEntry = { r: r, deal: dl, picks: picks, hands: hands, winners: winners, best: opt };
      d.history.push(recEntry);

      // 4. 결과 확인 단계: 다음 라운드로 넘어가는 신호(n[r])가 있는지 확인
      var nextDone = false, nextNeed = [];
      for (i = 0; i < n; i++) {
        if (R[i].n[key] === 2) nextDone = true;
        if (left[i]) continue;
        if (!R[i].n[key]) nextNeed.push(i);
      }
      if (!nextDone && nextNeed.length) {
        // 마지막 라운드까지 다 겨뤘으면 확인을 기다리지 않고 정상으로 끝낸다
        if (alive.length < 2) { if (r === rounds - 1) break; return alone(r, dl, picks); }
        d.phase = 'reveal'; d.round = r; d.need = nextNeed; d.deal = dl; d.picks = picks; d.hands = hands; d.winners = winners; d.best = opt;
        return d;
      }
    }
    var last = d.history[d.history.length - 1];
    d.phase = 'end'; d.round = rounds - 1;
    if (last) { d.deal = last.deal; d.picks = last.picks; d.hands = last.hands; d.winners = last.winners; d.best = last.best; }
    return d;
  }
  // out[i] 가 참이면(중간에 나감) 순위에서 빼고 0
  function ranksOf(sc, out) {
    out = out || [];
    return sc.map(function (v, i) { if (out[i]) return 0; var r = 1; sc.forEach(function (o, j) { if (!out[j] && o > v) r++; }); return r; });
  }
  /* 결과 오픈 순서: 라운드마다 선공이 교대되며, 각 플레이어가 1장씩 번갈아 2바퀴(총 2×인원) 오픈한다 */
  function revealOrder(round, n, picks) {
    var active = [], start = n ? (round % n) : 0, k, s;
    for (k = 0; k < n; k++) {
      s = (start + k) % n;
      if (picks && picks[s]) active.push(s);
    }
    var out = [];
    for (var pass = 0; pass < 2; pass++) {
      for (k = 0; k < active.length; k++) {
        s = active[k];
        out.push({ seat: s, slot: pass, cardIdx: picks[s][pass] });
      }
    }
    return out;
  }

  var rules = {
    MAXP: MAXP, GRID_N: GRID_N, BOARD_N: BOARD_N, SUITS: SUITS, RANKS: RANKS, HAND_NAMES: HAND_NAMES,
    roundSeed: roundSeed, cardInfo: cardInfo, cardText: cardText, dealRound: dealRound,
    evalHand: evalHand, compareHands: compareHands, bestChoice: bestChoice, aiPick: aiPick,
    newRec: newRec, replay: replay, ranks: ranksOf, revealOrder: revealOrder
  };
  var api = { rules: rules };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SSDPoker = api;
  if (typeof document === 'undefined') return;

  /* ---------- 브라우저 상태 및 온라인/AI 실행 ---------- */
  var A = null, $ = function (id) { return document.getElementById(id); };
  var AWAY_MS = 180000, DIFF = { easy: '쉬움', normal: '보통', hard: '어려움' }, AI_NAMES = ['AI 루나', 'AI 카이', 'AI 노아'];
  function fresh() {
    return {
      R: null, unsub: null, role: '', code: '', rn: '', ph: '', made: false, status: '',
      pid: '', name: '', hostPid: '', lockCode: '', hostQ: null, left: false, last: '',
      max: 4, rounds: 5, memSec: 20, epoch: 0, go: -1, seed: 1,
      ok: [], seats: null, seatsEp: -1, rec: newRec(), cache: {}, seen: {}, lost: {}, dim: {},
      sel: [], gKey: '', gAt: 0, sig: '', solo: '', diff: 'normal', ai: [], aiT: null,
      revKey: '', revStep: 0, revT: null, revRound: -1,
      dealAnimKey: '', flipAnimKey: '', dailyDate: ''
    };
  }
  var P = fresh(), saved = '';
  function on() { return !!A && A.getMode() === 'poker'; }
  var okMax = function (v) { v = +v; return v >= 2 && v <= MAXP && (v | 0) === v ? v : 4; };
  var okRounds = function (v) { return [1, 3, 5, 7].indexOf(+v) >= 0 ? +v : 5; };
  var okMem = function (v) { return [15, 20, 30].indexOf(+v) >= 0 ? +v : 20; };
  var okDiff = function (v) { return DIFF[v] ? v : 'normal'; };
  function myAv() { return A && A.myAv ? A.myAv() : (root.SSDUX && root.SSDUX.getAvatar ? root.SSDUX.getAvatar() : 'd01'); }
  function avTag(id, seed, cls) { return A && A.avHtml ? A.avHtml(id, seed, cls) : (root.SSDUX && root.SSDUX.avatarHtml ? root.SSDUX.avatarHtml(id, seed, cls) : ''); }
  function aiAv(seed) { return root.SSDUX && root.SSDUX.aiAvatar ? root.SSDUX.aiAvatar(seed) : 'd20'; }
  function seatList(x) { return Array.isArray(x) ? x.slice(0, MAXP).filter(function (s) { return s && typeof s.p === 'string' && s.p; }).map(function (s) { var o = { p: s.p.slice(0, 16), n: String(s.n || '').slice(0, 8) }; if (typeof s.a === 'string' && s.a) o.a = s.a.slice(0, 6); return o; }) : []; }
  function inGame() { return !!P.seats && P.seatsEp === P.epoch; }
  function bump() { P.rec.v = (P.rec.v || 0) + 1; }
  function peersNow() { return P.R ? P.R.peers().filter(function (p) { var q = p.presence || {}; return !p.sameTab && q.g === 'pk' && q.code === P.code; }).map(function (p) { return p.presence; }) : []; }
  function recOf(pid) { if (pid === P.pid) return P.rec; var c = P.cache[pid]; return c && c.ep === P.epoch ? c.rec : {}; }
  // 네트워크·세션에서 온 기록은 이 모양으로 바꿔 쓴다
  function recIn(r) { r = obj(r); var c = cleanRec(r); c.v = +r.v || 0; return c; }
  function lostIn(x) { var o = {}; x = obj(x); Object.keys(x).forEach(function (p) { o[p] = recIn(x[p]); }); return o; }
  function awayFor(pid) { return P.R ? root.SSDRoom.seats.away(P, pid) : 0; }
  var isAway = function (pid) { return !P.solo && awayFor(pid) > 4000; };
  function memMs() { return +window.__pkMemMs || P.memSec * 1000; }
  function pickMs() { return +window.__pkPickMs || PICK_MS; }

  function view() {
    if (P.solo === 'ai') {
      var seatsS = P.seats || [];
      var recsS = seatsS.map(function (s, i) { return i === 0 ? P.rec : (P.ai[i - 1] ? P.ai[i - 1].rec : newRec()); });
      var leftS = seatsS.map(function () { return false; });
      var dS = replay(P.seed, P.rounds, seatsS.length, recsS, leftS);
      dS.seats = seatsS; dS.left = leftS; dS.me = 0;
      return dS;
    }
    if (!P.R) return { phase: P.status || 'connecting' };
    if (!inGame()) {
      if (P.role === 'A') return { phase: 'lobby', list: P.ok };
      var h = P.hostQ;
      if (!h) return { phase: 'wait' };
      var ok = seatList(h.ok);
      if (P.role === 'B' && ((h.go === (+h.ep || 0) && !seatList(h.seats).some(function (s) { return s.p === P.pid; })) || (ok.length >= okMax(h.max) && !ok.some(function (s) { return s.p === P.pid; })))) return { phase: 'full' };
      if (P.role === 'B' && h.ph && h.ph !== P.ph && !ok.some(function (s) { return s.p === P.pid; })) return { phase: 'full', pw: true };
      return { phase: 'lobby', list: ok };
    }
    var seats = P.seats, recs = [], left = [], me = -1;
    seats.forEach(function (s, i) {
      if (s.p === P.pid && P.role !== 'S') me = i;
      recs.push(P.lost[s.p] || recOf(s.p));
      left.push(!!P.lost[s.p]);
    });
    var d = replay(P.seed, P.rounds, seats.length, recs, left), dl = d.phase !== 'end' && root.SSDRoom.seats.dimmed(P, left);
    if (dl) { left = dl; d = replay(P.seed, P.rounds, seats.length, recs, left); }
    d.seats = seats; d.left = left; d.me = me; d.dim = !!dl;
    return d;
  }

  function push() {
    if (!P.R) return;
    var pr = { g: 'pk', code: P.code, role: 'S' };
    if (P.role !== 'S') {
      pr = { g: 'pk', code: P.code, role: P.role, name: P.name, av: myAv(), pid: P.pid, ph: P.ph || '', left: P.left, ep: P.epoch, rec: P.rec, seats: inGame() ? P.seats : null, lost: inGame() ? P.lost : null, rn: P.rn, max: P.max, rounds: P.rounds, memSec: P.memSec, seed: P.seed };
      if (P.role === 'A') { pr.ok = P.ok; pr.go = P.go; }
    }
    var js = JSON.stringify(pr);
    if (js !== P.last) { P.last = js; P.R.presence(JSON.parse(js)).catch(function () { P.last = ''; }); }
    if (P.role !== 'S') try { save(JSON.stringify({ code: P.code, role: P.role, made: P.made, rn: P.rn, ph: P.ph, max: P.max, rounds: P.rounds, memSec: P.memSec, seed: P.seed, name: P.name, pid: P.pid, hostPid: P.hostPid, epoch: P.epoch, go: P.go, ok: P.ok, seats: P.seats, seatsEp: P.seatsEp, rec: P.rec, cache: P.cache, lost: P.lost, gKey: P.gKey, gAt: P.gAt })); } catch (e) {}
  }
  function save(js) { if (js === saved) return; saved = js; sessionStorage.setItem('ssd-pk', js); }
  function readSession() { try { return JSON.parse(sessionStorage.getItem('ssd-pk') || 'null'); } catch (e) { return null; } }
  function saveSolo() {
    if (P.solo !== 'ai') return;
    try {
      sessionStorage.setItem('ssd-pk-solo', JSON.stringify({ solo: 'ai', max: P.max, diff: P.diff, rounds: P.rounds, memSec: P.memSec, seed: P.seed, name: P.name, epoch: P.epoch, seats: P.seats, rec: P.rec, ai: P.ai, gKey: P.gKey, gAt: P.gAt, dailyDate: P.dailyDate }));
    } catch (e) {}
  }
  function restore(s) {
    P.made = !!s.made; P.rn = typeof s.rn === 'string' ? s.rn.slice(0, 14) : ''; P.ph = typeof s.ph === 'string' ? s.ph : '';
    P.max = okMax(s.max); P.rounds = okRounds(s.rounds); P.memSec = okMem(s.memSec); P.seed = +s.seed || 1;
    P.name = typeof s.name === 'string' ? s.name.slice(0, 8) : ''; P.pid = typeof s.pid === 'string' ? s.pid : ''; P.hostPid = typeof s.hostPid === 'string' ? s.hostPid : ''; P.lockCode = s.code;
    P.epoch = +s.epoch || 0; P.go = typeof s.go === 'number' ? s.go : -1; P.ok = seatList(s.ok);
    P.seats = s.seats ? seatList(s.seats) : null; P.seatsEp = typeof s.seatsEp === 'number' ? s.seatsEp : -1;
    var r = obj(s.rec), c = cleanRec(r); P.rec = { v: +r.v || 0, m: c.m, p: c.p, n: c.n };
    P.cache = obj(s.cache); P.lost = lostIn(s.lost); P.gKey = typeof s.gKey === 'string' ? s.gKey : ''; P.gAt = +s.gAt || 0;
  }
  function reset(ep) {
    P.epoch = ep; P.lost = {}; P.seats = null; P.seatsEp = -1; P.rec = newRec(); P.sel = []; P.gKey = ''; P.gAt = 0; P.revRound = -1; P.seed = ((Math.random() * 1e9) | 0) + 1;
  }
  function elapsed() { return P.gAt ? Date.now() - P.gAt : 0; }
  function stepMs(d) { return d.phase === 'memorize' ? memMs() : d.phase === 'pick' ? pickMs() : 0; }
  function msLeft(d) { d = d || view(); var lim = stepMs(d); return lim ? Math.max(0, lim - elapsed()) : 0; }
  function leftFrac(d) { d = d || view(); var lim = stepMs(d); return lim ? msLeft(d) / lim : 1; }

  function clearRevealTimer() { if (P.revT) { clearTimeout(P.revT); P.revT = null; } }
  function scheduleReveal() {
    clearRevealTimer();
    if (!on()) return;
    var d = view();
    if (d.phase !== 'reveal') return;
    var order = revealOrder(d.round, d.seats.length, d.picks);
    if (P.revStep >= order.length) return;
    var ms = +window.__pkRevMs || 1100;
    P.revT = setTimeout(function () {
      P.revT = null;
      if (!on()) return;
      var curD = view();
      if (curD.phase !== 'reveal' || ('r' + P.epoch + '-' + curD.round) !== P.revKey) return;
      var ord2 = revealOrder(curD.round, curD.seats.length, curD.picks);
      P.revStep = Math.min(ord2.length, P.revStep + 1);
      if (root.SSDUX) root.SSDUX.sfx('card');
      render();
      if (P.revStep < ord2.length) scheduleReveal();
    }, ms);
  }
  function sync() {
    var d = view(), k = '';
    if (d.phase === 'connecting' || d.phase === 'wait') return d;
    if (d.phase === 'memorize') k = 'm' + P.epoch + '-' + d.round;
    else if (d.phase === 'pick') k = 'p' + P.epoch + '-' + d.round;
    else if (d.phase === 'reveal') k = 'r' + P.epoch + '-' + d.round;
    if (d.phase !== 'reveal') { clearRevealTimer(); P.revKey = ''; P.revStep = 0; }
    else if (P.revKey !== k) { P.revKey = k; P.revStep = 0; scheduleReveal(); }
    if (k === P.gKey) return d;
    var was = P.gKey;
    P.gKey = k; P.gAt = k ? Date.now() : 0; P.sel = [];
    if (d.me === undefined || d.me < 0) return d;
    if (d.phase === 'memorize') {
      if (root.SSDUX) root.SSDUX.sfx('deal');
      A.say((d.round + 1) + '라운드! ' + P.memSec + '초 동안 카드 16장의 위치를 외우세요');
    } else if (d.phase === 'pick') {
      if (root.SSDUX) root.SSDUX.sfx('card');
      A.say('카드가 뒤집혔어요! 공유 카드 3장과 어울리는 2장을 고르세요');
    } else if (d.phase === 'reveal') {
      A.say('');
    } else if (d.phase === 'end' && was) {
      A.say(d.alone ? (d.left[d.me] ? '연결이 끊겨 이번 판에서 빠졌어요' : '다른 사람이 모두 나가서 게임이 끝났어요') : '기억포커 게임 종료!', 'win');
    }
    if (root.SSDUX) {
      var myTurnPk = P.role !== 'S' && d.phase === 'pick' && d.need.indexOf(d.me) >= 0;
      root.SSDUX.setTurnAlert(myTurnPk, '기억포커 · 카드 2장을 고르세요!', !P.solo && myTurnPk ? ('pk:' + P.code + ':' + P.gKey) : '');
    }
    return d;
  }
  function commit() {
    var d = sync();
    push();
    saveSolo();
    render();
    if (P.solo === 'ai') aiSchedule();
    return d;
  }
  function aiSchedule() {
    if (P.aiT) { clearTimeout(P.aiT); P.aiT = null; }
    if (!on() || P.solo !== 'ai') return;
    var d = view();
    if (d.phase === 'memorize') {
      // AI는 항상 암기 준비 완료(플레이어가 버튼 누르거나 타이머 만료 시 즉시 전환)
      var ch = false, key = String(d.round);
      P.ai.forEach(function (bot) { if (!bot.rec.m[key]) { bot.rec.m[key] = 1; ch = true; } });
      if (ch) { saveSolo(); render(); }
      return;
    }
    if (d.phase === 'pick') {
      var needBots = d.need.filter(function (s) { return s > 0; });
      if (!needBots.length) return;
      P.aiT = setTimeout(function () {
        P.aiT = null;
        if (!on() || P.solo !== 'ai' || (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused())) return;
        var cur = view();
        if (cur.phase !== 'pick' || cur.round !== d.round) return;
        var key = String(cur.round);
        needBots.forEach(function (seat) {
          var bot = P.ai[seat - 1];
          if (!bot.rec.p[key]) bot.rec.p[key] = aiPick(cur.deal.grid, cur.deal.board, P.diff);
        });
        commit();
      }, 900);
      return;
    }
    if (d.phase === 'reveal') {
      var ch2 = false, rKey = String(d.round);
      P.ai.forEach(function (bot) { if (!bot.rec.n[rKey]) { bot.rec.n[rKey] = 1; ch2 = true; } });
      if (ch2) { saveSolo(); render(); }
    }
  }
  function tick() {
    if (!on() || !P.R || P.left) return;
    var ps = peersNow(), host = null, best = null;
    root.SSDRoom.seats.hear(P, ps);
    ps.forEach(function (q) {
      if (q.role === 'S' || typeof q.pid !== 'string' || !q.pid || q.pid === P.pid) return;
      var c = P.cache[q.pid], ep = +q.ep || 0, v = +(q.rec && q.rec.v) || 0;
      if (!c || ep > c.ep || (ep === c.ep && v >= c.v)) P.cache[q.pid] = { ep: ep, v: v, rec: recIn(q.rec), name: String(q.name || '').slice(0, 8), left: !!(q.left || (c && c.left && c.ep === ep)) };
      else if (q.left) c.left = true;
      if (q.role === 'A' && (!P.hostPid || P.hostPid === q.pid) && (!host || ep >= (+host.ep || 0))) host = q;
      if (q.seats && (!best || ep > (+best.ep || 0))) best = q;
    });
    if (P.role === 'A') {
      if (P.go !== P.epoch) {
        var ok = P.ok.filter(function (s, i) { return i === 0 || !(P.cache[s.p] && P.cache[s.p].left) && awayFor(s.p) < AWAY_MS; });
        ps.forEach(function (q) {
          if (q.role !== 'B' || typeof q.pid !== 'string' || !q.pid || q.left || (P.ph && q.ph !== P.ph)) return;
          var at = -1; ok.forEach(function (s, i) { if (s.p === q.pid) at = i; });
          var qav = typeof q.av === 'string' ? q.av.slice(0, 6) : '';
          if (at >= 0) { ok[at].n = String(q.name || '').slice(0, 8); if (qav) ok[at].a = qav; }
          else if (ok.length < P.max && (+q.ep || 0) <= P.epoch) ok.push({ p: q.pid.slice(0, 16), n: String(q.name || '').slice(0, 8), a: qav });
        });
        if (ok.length && ok[0].p === P.pid) ok[0].a = myAv();
        P.ok = ok;
      }
    } else if (P.role === 'B') {
      if (host) {
        P.hostQ = host; P.hostPid = host.pid;
        if (typeof host.rn === 'string') P.rn = host.rn.slice(0, 14);
        P.max = okMax(host.max); P.rounds = okRounds(host.rounds); P.memSec = okMem(host.memSec); P.seed = +host.seed || 1;
        var hep = +host.ep || 0;
        if (hep > P.epoch) { reset(hep); P.seed = +host.seed || 1; A.say('새 게임을 준비해요'); }
        if (host.left && !inGame()) { leave().then(function () { A.showList(); A.say('방장이 나가서 방이 사라졌어요', 'bad'); }); return; }
        var hs = seatList(host.seats);
        if (host.go === hep && hep === P.epoch && !inGame() && hs.some(function (s) { return s.p === P.pid; })) { P.seats = hs; P.seatsEp = hep; A.say('시작!'); }
      } else if (P.hostQ && !inGame() && P.cache[P.hostPid] && P.cache[P.hostPid].left) { leave().then(function () { A.showList(); A.say('방장이 나가서 방이 사라졌어요', 'bad'); }); return; }
    } else {
      var src = host || best;
      if (src) {
        var ep = +src.ep || 0;
        if (host) { P.hostQ = host; P.hostPid = host.pid; if (typeof host.rn === 'string') P.rn = host.rn.slice(0, 14); }
        // 옛 버전 손님은 판 정보를 올리지 않으므로 있을 때만 받는다
        if (+src.seed) { P.max = okMax(src.max); P.rounds = okRounds(src.rounds); P.memSec = okMem(src.memSec); P.seed = +src.seed; }
        if (ep >= P.epoch) {
          if (ep !== P.epoch) P.lost = {};
          var ss = host ? (host.go === ep ? seatList(host.seats) : null) : seatList(src.seats);
          P.epoch = ep; P.seats = ss && ss.length >= 2 ? ss : null; P.seatsEp = P.seats ? ep : -1;
        }
      }
    }
    // 끝난 판은 누가 나가도 그대로 둔다
    var dv = inGame() ? view() : null;
    if (dv && (dv.phase !== 'end' || dv.dim)) root.SSDRoom.seats.learn(P, ps, recIn);
    commit();
  }

  function autoPickFor(sel) {
    var out = sel.slice(0, 2);
    while (out.length < 2) {
      var c = Math.floor(Math.random() * GRID_N);
      if (out.indexOf(c) < 0) out.push(c);
    }
    return out[0] < out[1] ? out : [out[1], out[0]];
  }
  setInterval(function () {
    if (!on() || P.left) return;
    if (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused()) return;
    if (P.R) root.SSDRoom.seats.hear(P, peersNow());
    if (P.R && P.role === 'B' && !inGame()) {
      // 방장이 나갔거나 3분 넘게 안 보이면 방이 없어진 것이다
      var bye = !P.hostPid ? (P.R.clock() > AWAY_MS ? '방을 찾지 못했어요. 방장이 나갔을 수 있어요' : '')
        : awayFor(P.hostPid) > AWAY_MS ? '방장이 나가서 방이 사라졌어요' : '';
      if (bye) { leave().then(function () { A.showList(); A.say(bye, 'bad'); }); return; }
    }
    // 판 전체를 다시 재생하는 비싼 계산이라 한 번만 해서 아래에서 나눠 쓴다
    var d = view(), me = d.me;
    // 게임 중에 3분 넘게 소식이 없는 사람은 이번 판에서 뺀다
    if (P.R && P.role !== 'S' && inGame() && d.phase !== 'end' && root.SSDRoom.seats.expire(P, AWAY_MS, recOf)) { commit(); return; }
    if (P.R && inGame() && root.SSDRoom.seats.dim(P, AWAY_MS)) { commit(); return; }
    A.setGauge('pkGauge', leftFrac(d), msLeft(d));
    if (P.role === 'S' || (!P.R && !P.solo) || (!P.solo && !inGame()) || !P.gAt) return;
    if (!P.solo && P.role === 'A' && P.go !== P.epoch) return;
    var t = elapsed(), key = String(d.round);
    if (me < 0 || d.phase === 'end') return;
    if (d.phase === 'memorize' && !d.left[me] && t >= memMs()) {
      P.rec.m[key] = 2; bump(); commit();
      return;
    }
    if (d.phase === 'pick' && d.need.indexOf(me) >= 0 && t >= pickMs()) {
      P.rec.p[key] = autoPickFor(P.sel); bump(); commit();
      A.say('시간이 끝나 자동으로 2장이 선택됐어요');
    }
  }, 200);

  async function start(role, code, opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (P.R || P.status || P.solo) await leave();
    if (opt.restore) restore(opt.restore);
    else {
      P.made = !!opt.made; P.rn = opt.rn || ''; P.ph = opt.ph || '';
      if (opt.made) { P.max = okMax(opt.max); P.rounds = okRounds(opt.rounds); P.memSec = okMem(opt.memSec); P.seed = +window.__pkSeed || (((Math.random() * 1e9) | 0) + 1); }
    }
    A.setMode('poker'); P.role = role; P.code = code;
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link', 'word'); b.add('poker'); b.toggle('watch', role === 'S');
    if (P.lockCode !== code) { P.hostPid = ''; P.lockCode = code; }
    if (!P.pid) P.pid = A.newCode() + A.newCode() + A.newCode();
    if (!P.name) P.name = A.myName();
    if (role === 'A' && !P.ok.length) P.ok = [{ p: P.pid, n: P.name, a: myAv() }];
    if (!(role === 'A' && P.made)) try { history.replaceState(null, '', '#' + (role === 'S' ? 'q-' : 'p-') + code); } catch (e) {}
    P.R = null; P.status = 'connecting';
    render();
    var room = await A.getRoom(), R = null;
    if (!room) { P.status = 'noroom'; render(); return; }
    try { R = await room.join('ssd-' + code); } catch (e) { P.status = 'noroom'; render(); return; }
    if (!on() || P.code !== code || P.status !== 'connecting') { try { R.leave(); } catch (e) {} return; }
    P.R = R; P.status = ''; P.last = '';
    P.unsub = R.onPeers(tick);
    push(); tick();
  }
  async function startSolo(opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (P.R || P.status || P.solo) await leave();
    P.solo = 'ai'; P.role = 'A'; P.name = A.myName() || '나';
    P.max = Math.max(2, Math.min(4, +opt.max || 2));
    P.rounds = okRounds(opt.rounds);
    P.memSec = okMem(opt.memSec);
    P.diff = okDiff(opt.diff);
    P.dailyDate = opt.dailyDate || '';
    P.seed = +opt.dailySeed || +window.__pkSeed || (((Math.random() * 1e9) | 0) + 1);
    P.seats = [{ p: 'me', n: P.name, a: myAv() }];
    P.ai = [];
    for (var i = 0; i < P.max - 1; i++) {
      var bn = AI_NAMES[i] || ('AI ' + (i + 1));
      P.seats.push({ p: 'ai' + i, n: bn, a: aiAv(bn) });
      P.ai.push({ rec: newRec() });
    }
    P.seatsEp = P.epoch; P.go = P.epoch;
    A.setMode('poker');
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link', 'word', 'watch'); b.add('poker');
    commit();
  }
  async function leave() {
    if (A && A.showResult) A.showResult(null);
    if (P.aiT) { clearTimeout(P.aiT); P.aiT = null; }
    clearRevealTimer();
    if (P.R && P.role !== 'S') { P.left = true; push(); await new Promise(function (r) { setTimeout(r, 300); }); }
    try { if (P.unsub) P.unsub(); } catch (e) {}
    try { if (P.R) await P.R.leave(); } catch (e) {}
    P = fresh(); saved = '';
    document.body.classList.remove('watch', 'poker');
    try { sessionStorage.removeItem('ssd-pk'); sessionStorage.removeItem('ssd-pk-solo'); } catch (e) {}
    if (/^#[pq]-/.test(location.hash || '')) try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
  }
  function joinUrl() { return location.href.split('#')[0] + '#p-' + P.code + (P.ph ? '-' + P.ph : ''); }

  /* ---------- 화면 그리기 ---------- */
  function cardFaceHtml(id, extraCls, tags, styleAttr) {
    var c = cardInfo(id);
    return '<div class="pkc face' + (c.red ? ' red' : '') + (extraCls || '') + '"' + (styleAttr ? ' style="' + styleAttr + '"' : '') + '>'
      + '<span class="pkcr">' + c.label + '</span>'
      + '<span class="pkcs">' + c.suit + '</span>'
      + (tags ? '<div class="pktags">' + tags + '</div>' : '')
      + '</div>';
  }
  function miniCardHtml(id, extraCls) {
    var c = cardInfo(id);
    return '<span class="pkmc' + (c.red ? ' red' : '') + (extraCls || '') + '">' + c.suit + c.label + '</span>';
  }
  function cardBackHtml(extraCls, idxNum, selOrder, styleAttr) {
    return '<div class="pkc back' + (extraCls || '') + '"' + (styleAttr ? ' style="' + styleAttr + '"' : '') + '>'
      + (idxNum ? '<em class="pknum">' + idxNum + '</em>' : '')
      + '<span class="pkpat">♦</span>'
      + (selOrder ? '<b class="pksel">' + selOrder + '</b>' : '')
      + '</div>';
  }
  function endEntry(d) {
    if (!d || d.phase !== 'end' || !Array.isArray(d.history) || !d.history.length) return null;
    var idx = P.revRound >= 0 && P.revRound < d.history.length ? P.revRound : (d.history.length - 1);
    return d.history[idx];
  }
  function render() {
    if (!on()) return;
    var d = view(), e = A.esc, S = P.role === 'S', me = d.me, who = '', ctrl = '', board = '';
    var info = P.solo === 'ai' ? ('기억포커 AI 대전 (' + DIFF[P.diff] + ') · ' + P.max + '인 · ' + P.rounds + '판')
      : (S ? '관전 화면' : '기억포커') + ' · ' + (P.rn || '방 ' + P.code) + (S ? '' : ' · ' + P.name);
    var back = S ? '<button type="button" class="ghost" data-act="home">게임하러 가기</button>' : '';
    var copy = P.role === 'A' ? '<button type="button" class="ghost" data-pk="copy">초대 링크 보내기</button>' : '';
    if (d.phase === 'noroom') board = '<div class="curtain"><p>지금은 연결할 수 없어요</p><small>인터넷 연결을 확인하고 처음으로 돌아가 다시 시도해 주세요.</small></div>';
    else if (d.phase === 'full') board = '<div class="curtain"><p>' + (d.pw ? '비밀번호가 필요한 방이에요</p><small>목록에서 이 방을 고르면 비밀번호를 넣을 수 있어요. 구경은 비밀번호 없이 할 수 있어요.' : '이 방은 지금 들어갈 수 없어요</p><small>자리가 다 찼거나 게임이 이미 시작됐어요. 관전 화면으로 구경할 수 있어요.') + '</small><button type="button" class="go" data-pk="towatch">관전 화면 보기</button><button type="button" class="ghost" data-pk="tolist">목록으로</button></div>';
    else if (d.phase === 'wait' && P.role === 'B') board = '<div class="curtain"><p>방장을 기다리는 중…</p><small>방장이 다른 앱을 보고 있으면 조금 걸려요. 3분 동안 소식이 없으면 목록으로 돌아가요.</small><button type="button" class="ghost" data-pk="tolist">목록으로</button></div>';
    else if (d.phase === 'connecting' || d.phase === 'wait') board = '<div class="curtain"><p>' + (S ? '방 ' + e(P.code) + ' 관전 준비 중' : '방 ' + e(P.code) + '에 들어가는 중') + '</p><small>' + (P.R ? (S ? '선수들이 들어오면 여기에 보여요' : '잠시만 기다려 주세요') : '연결 중…') + '</small></div>';
    else if (d.phase === 'lobby') {
      var hostPid = P.role === 'A' ? P.pid : P.hostPid, n = d.list.length;
      var pl = d.list.map(function (s) { return '<span class="pn' + (s.p === P.pid && !S ? ' me' : '') + '">' + avTag(s.a, s.n, 'sm') + e(s.n) + (s.p === hostPid ? ' (방장)' : '') + '</span>'; }).join('');
      board = '<div class="curtain"><p class="invite">' + (P.role === 'A' ? '기억포커 방을 만들었어요' : '기억포커 방') + '</p><div class="code" data-code="' + e(P.code) + '">' + e(P.rn || P.code) + '</div><div class="pl" id="pkPl">' + pl + '</div>'
        + '<small>' + n + '/' + P.max + '명 · ' + P.rounds + '라운드 · 암기 ' + P.memSec + '초 · ' + (P.role === 'A' ? (n >= 2 ? '시작을 누르면 모두 함께 시작해요.' : (P.ph ? '비밀번호 방 · ' : '') + '대기방 목록에 올라갔어요. 한 명 더 들어오면 시작할 수 있어요.') : '방장이 시작을 누르면 시작해요.') + '</small>'
        + (P.role === 'A' ? '<button type="button" class="go" data-pk="go"' + (n >= 2 ? '' : ' disabled') + '>시작</button>' : '') + copy + '</div>';
    }
    if (board) { A.paint('', board, back, info, false, {}); return; }

    if (d.phase !== 'end') P.revRound = -1;
    var revH = endEntry(d);
    var viewRound = revH ? revH.r : d.round;
    var viewDeal = revH ? revH.deal : d.deal;
    var viewPicks = revH ? revH.picks : d.picks;
    var viewHands = revH ? revH.hands : d.hands;
    var viewBest = revH ? revH.best : d.best;
    var viewWinners = revH ? revH.winners : (d.winners || []);
    var seats = d.seats, nm = function (i) { return e(seats[i].n); }, rk = ranksOf(d.score, d.dropped), out = me >= 0 && !!d.left[me];
    var revOrd = (d.phase === 'reveal' || d.phase === 'end') ? revealOrder(viewRound, seats.length, viewPicks) : [];
    var revDone = d.phase !== 'reveal' || P.revStep >= revOrd.length;
    var sc = '<div class="pksc" id="pkSc">' + seats.map(function (s, i) {
      var stTag = '', dispSc = d.score[i];
      if (d.phase === 'reveal' && !revDone && d.winners.indexOf(i) >= 0) dispSc = Math.max(0, dispSc - 1);
      if (d.left[i]) stTag = ' <small>나감</small>';
      else if (isAway(s.p)) stTag = ' <small>끊김</small>';
      else if (d.phase === 'pick' && d.picks[i]) stTag = '<small class="ok" aria-label="선택 완료">✓</small>';
      return '<span class="pkp' + (i === me ? ' me' : '') + (d.left[i] || isAway(s.p) ? ' away' : '') + '">'
        + (d.phase === 'end' && rk[i] ? '<i>' + rk[i] + '등</i>' : '') + avTag(s.a, s.n, 'xs') + nm(i) + ' <b>' + dispSc + '</b>' + stTag + '</span>';
    }).join('') + '</div>';

    var topG = null;
    var roleBox = '', commHtml = '', gridHtml = '', resHtml = '', actHtml = '';
    var showBoard = d.phase === 'pick' || d.phase === 'reveal' || d.phase === 'end';
    var mAnimKey = 'm' + P.epoch + '-' + d.round;
    var pAnimKey = 'p' + P.epoch + '-' + d.round;
    var doDeal = d.phase === 'memorize' && P.dealAnimKey !== mAnimKey;
    if (doDeal) P.dealAnimKey = mAnimKey;
    var doFlip = d.phase === 'pick' && P.flipAnimKey !== pAnimKey;
    if (doFlip) P.flipAnimKey = pAnimKey;
    if (viewDeal) {
      commHtml = '<div class="pkcomm"><span class="pkclbl">공유 카드 3장</span><div class="pkcrow">'
        + viewDeal.board.map(function (cid, ci) {
          return showBoard
            ? cardFaceHtml(cid, ' big' + (doFlip ? ' commdeal' : ''), '', doFlip ? ('--ci:' + ci) : '')
            : cardBackHtml(' big' + (doDeal ? ' pkdeal' : ''), 0, 0, doDeal ? ('--di:' + (ci + 16)) : '');
        }).join('')
        + '</div></div>';
    }

    if (d.phase === 'memorize') {
      var readyMe = me >= 0 && !out && !P.rec.m[String(d.round)];
      who = '카드 16장을 기억하세요!' + '<small>' + (d.round + 1) + '/' + d.rounds + '라운드 · 암기 시간 ' + P.memSec + '초</small>';
      topG = { id: 'pkGauge', clock: P.gKey||null, f: leftFrac(), ms: msLeft(), label: '암기 남은 시간' };
      gridHtml = '<div class="pkgrid" id="pkGrid">' + d.deal.grid.map(function (cid, i) {
        return '<div class="pkslot">' + cardFaceHtml(cid, doDeal ? ' pkdeal' : '', '', doDeal ? ('--di:' + i) : '') + '</div>';
      }).join('') + '</div>';
      if (readyMe) actHtml = '<div class="pkacts"><button type="button" class="go" data-pk="memok">다 외웠어요 · 카드 뒤집기</button></div>';
      else if (!S) actHtml = '<p class="pknote">암기 완료! 다른 참가자를 기다리는 중…</p>';
    } else if (d.phase === 'pick') {
      var needMe = d.need.indexOf(me) >= 0;
      who = (needMe ? '카드 2장을 고르세요 (' + P.sel.length + '/2)' : S ? '참가자들이 2장을 고르는 중' : '선택 완료 · 다른 사람을 기다리는 중')
        + '<small>' + (d.round + 1) + '/' + d.rounds + '라운드 · 공유 카드 3장 + 내 2장 = 5장 족보</small>';
      topG = { id: 'pkGauge', clock: P.gKey||null, f: leftFrac(), ms: msLeft(), label: '카드 선택 남은 시간' };
      var myLocked = !needMe && me >= 0 && d.picks[me] ? d.picks[me] : null;
      gridHtml = '<div class="pkgrid" id="pkGrid">' + d.deal.grid.map(function (cid, i) {
        var ord = myLocked ? (myLocked.indexOf(i) + 1) : (P.sel.indexOf(i) + 1);
        var cls = (ord ? ' sel' : '') + (needMe ? ' tap' : '') + (doFlip ? ' pkflipback' : '');
        var stAttr = doFlip ? ('--di:' + i) : '';
        if (needMe) return '<button type="button" class="pkslot" data-pk="card" data-i="' + i + '">' + cardBackHtml(cls, i + 1, ord || 0, stAttr) + '</button>';
        return '<div class="pkslot">' + cardBackHtml(cls, i + 1, ord || 0, stAttr) + '</div>';
      }).join('') + '</div>';
      if (needMe) {
        actHtml = '<div class="pkacts"><button type="button" class="go" data-pk="pickok"' + (P.sel.length === 2 ? '' : ' disabled') + '>선택 확정 (' + P.sel.length + '/2)</button>'
          + '<button type="button" class="ghost" data-pk="clear"' + (P.sel.length ? '' : ' disabled') + '>선택 초기화</button></div>';
      }
    } else if (d.phase === 'reveal' || d.phase === 'end') {
      var shownCount = revDone ? revOrd.length : P.revStep;
      var shownEvents = revOrd.slice(0, shownCount);
      var lastEv = (!revDone && shownCount > 0) ? shownEvents[shownCount - 1] : null;
      var nextEv = (!revDone && shownCount < revOrd.length) ? revOrd[shownCount] : null;
      // 각 좌석별로 몇 장 오픈됐는지, 각 카드 위치에 어떤 플레이어가 오픈됐는지 집계
      var seatOpen = {}, cardOwners = {};
      shownEvents.forEach(function (ev) {
        if (!seatOpen[ev.seat]) seatOpen[ev.seat] = [false, false];
        seatOpen[ev.seat][ev.slot] = true;
        if (!cardOwners[ev.cardIdx]) cardOwners[ev.cardIdx] = [];
        if (cardOwners[ev.cardIdx].indexOf(ev.seat) < 0) cardOwners[ev.cardIdx].push(ev.seat);
      });

      if (d.phase === 'reveal' && !revDone) {
        who = (d.round + 1) + '라운드 카드 오픈 중 (' + shownCount + '/' + revOrd.length + ')<small>한 장씩 번갈아 오픈 · 선공 ' + (revOrd[0] ? nm(revOrd[0].seat) : '') + ' 님</small>';
        if (!lastEv) {
          roleBox = '<div class="pkrole rev"><span class="pkrb">🃏 카드 순차 오픈 (0/' + revOrd.length + ')</span>'
            + '<strong>' + (nextEv ? nm(nextEv.seat) + ' 님의 1번째 카드부터 한 장씩 번갈아 오픈합니다!' : '카드 오픈 준비 중…') + '</strong>'
            + '<small>자동으로 한 장씩 열리며, 아래 버튼으로 직접 넘기거나 한 번에 볼 수 있어요.</small></div>';
        } else {
          var dupBefore = shownEvents.slice(0, shownCount - 1).some(function (ev) { return ev.cardIdx === lastEv.cardIdx; });
          roleBox = '<div class="pkrole rev"><span class="pkrb">🃏 카드 순차 오픈 (' + shownCount + '/' + revOrd.length + ')</span>'
            + '<strong>' + nm(lastEv.seat) + ' 님의 ' + (lastEv.slot + 1) + '번째 카드: <span class="pkhl">' + cardText(viewDeal.grid[lastEv.cardIdx]) + '</span> (' + (lastEv.cardIdx + 1) + '번)' + (dupBefore ? ' · 중복 선택!' : '') + '</strong>'
            + (nextEv ? '<small>다음 차례: <b>' + nm(nextEv.seat) + '</b> 님의 ' + (nextEv.slot + 1) + '번째 카드</small>' : '') + '</div>';
        }
      } else if (d.phase === 'reveal') {
        var rw = viewWinners;
        var rwNames = rw.map(nm).join(', ');
        var rwHand = rw.length && viewHands[rw[0]] ? viewHands[rw[0]] : null;
        var isTieR = rw.length > 1;
        who = (d.round + 1) + '/' + d.rounds + '라운드 · ' + (rw.length ? (rwNames + (isTieR ? ' 공동 승리!' : ' 님 승리!')) : '결과 공개')
          + '<small id="pkSc">' + seats.map(function (s, i) { return '<span style="display:inline-block">' + nm(i) + ' <b>' + d.score[i] + '</b></span>'; }).join(' : ') + '</small>';
        sc = '';
        roleBox = '<div class="pkrole rev win"><span class="pkrb">' + (isTieR ? '🤝 ' : '🏆 ') + (d.round + 1) + '라운드 결과</span>'
          + '<strong>' + (rw.length ? (rwNames + (isTieR ? ' 님 공동 승리!' : ' 님 승리!') + ' (+1점)') : '라운드 종료') + '</strong>'
          + '<small>' + (rwHand ? ('승리 족보: <b>' + rwHand.name + '</b>' + (rwHand.detail ? ' (' + rwHand.detail + ')' : '') + ' · ') : '') + '아래 버튼을 눌러 다음으로 넘어가세요.</small></div>';
      } else {
        var top = []; rk.forEach(function (r, i) { if (r === 1) top.push(nm(i)); });
        who = (d.alone ? (out ? '게임 끝 (연결이 끊겨 빠졌어요)' : '게임 끝 (다른 사람이 모두 나감)') : '게임 끝 · ' + top.join(', ') + ' 님 우승!')
          + '<small>' + seats.map(function (s, i) { return nm(i) + ' ' + d.score[i] + '점'; }).join(' · ') + '</small>';
      }
      // 족보 순위표 (게이머별 2줄 카드: 오픈 중엔 턴 순서 고정, 완료 시 족보 순위 정렬)
      var startSeat = seats.length ? (viewRound % seats.length) : 0;
      var pRows = seats.map(function (s, i) {
        return { i: i, ord: (i - startSeat + seats.length) % seats.length, n: s.n, a: s.a, p: viewPicks[i], h: viewHands[i] };
      }).filter(function (x) { return x.p && x.h; });
      if (revDone) pRows.sort(function (a, b) { return compareHands(b.h, a.h) || a.i - b.i; });
      else pRows.sort(function (a, b) { return a.ord - b.ord; });

      resHtml = '<div class="pkres">' + pRows.map(function (x) {
        var op = revDone ? [true, true] : (seatOpen[x.i] || [false, false]);
        var bothOpen = op[0] && op[1];
        var isTurn = !revDone && lastEv && lastEv.seat === x.i;
        var c1 = viewDeal.grid[x.p[0]], c2 = viewDeal.grid[x.p[1]];
        var j0 = !revDone && lastEv && lastEv.seat === x.i && lastEv.slot === 0 ? ' just' : '';
        var j1 = !revDone && lastEv && lastEv.seat === x.i && lastEv.slot === 1 ? ' just' : '';
        var mc1 = op[0] ? miniCardHtml(c1, j0) : '<span class="pkmc hide">?</span>';
        var mc2 = op[1] ? miniCardHtml(c2, j1) : '<span class="pkmc hide">?</span>';
        var posTxt = bothOpen ? ((x.p[0] + 1) + '번 · ' + (x.p[1] + 1) + '번 선택')
          : op[0] ? ((x.p[0] + 1) + '번 오픈 · 2번째 대기')
          : '오픈 대기 중';
        var handHtml = bothOpen ? ('<strong class="pkrh">' + x.h.name + ' <small>' + x.h.detail + '</small></strong>')
          : ('<strong class="pkrh wait">' + (op[0] ? '1/2 오픈' : '대기 중') + '</strong>');
        var isRowWin = revDone && viewWinners.indexOf(x.i) >= 0;
        var winTag = isRowWin ? '<em class="pkwb">🏆 승리</em>' : '';
        return '<div class="pkrrow' + (isTurn ? ' active' : '') + (isRowWin ? ' win' : '') + (x.i === me ? ' me' : '') + '">'
          + '<div class="pkr-top"><span class="pkrn">' + avTag(x.a, x.n, 'xs') + ' ' + (isTurn ? '▶ ' : '') + e(x.n) + winTag + '</span>' + handHtml + '</div>'
          + '<div class="pkr-bot">' + mc1 + mc2 + '<small class="pkrpos">' + posTxt + '</small></div>'
          + '</div>';
      }).join('') + '</div>';

      // 4×4 격자: 순차 오픈 중에는 열린 카드만 앞면으로 뒤집고, 완료 시 전체 16장 공개
      gridHtml = '<div class="pkgrid rev" id="pkGrid">' + viewDeal.grid.map(function (cid, i) {
        var owners = cardOwners[i] || [];
        var isJust = !revDone && lastEv && lastEv.cardIdx === i;
        if (!revDone && !owners.length) {
          return '<div class="pkslot">' + cardBackHtml('', i + 1, 0) + '</div>';
        }
        var tags = owners.map(function (si) {
          return '<span class="pktag' + (si === me ? ' me' : '') + '">' + e(seats[si].n.slice(0, 3)) + '</span>';
        });
        var isBest = revDone && viewBest && viewBest.pair.indexOf(i) >= 0;
        var isMine = me >= 0 && owners.indexOf(me) >= 0;
        var restCls = revDone && !owners.length && !isBest ? ' rest' : '';
        return '<div class="pkslot">' + cardFaceHtml(cid, (isMine ? ' mine' : '') + (isBest ? ' best' : '') + (isJust ? ' just' : '') + restCls, tags.join('')) + '</div>';
      }).join('') + '</div>';

      if (d.phase === 'reveal' && !revDone) {
        actHtml = '<div class="pkacts"><button type="button" class="go" data-pk="revnext">다음 카드 오픈 →</button>'
          + '<button type="button" class="ghost" data-pk="revall">한 번에 전체 공개</button></div>';
      } else if (d.phase === 'reveal') {
        var needNext = d.need.indexOf(me) >= 0;
        var nextLbl = d.round + 1 >= d.rounds ? '최종 결과 보기' : ((d.round + 2) + '라운드 시작 →');
        if (needNext) actHtml = '<div class="pkacts"><button type="button" class="go" data-pk="next">' + nextLbl + '</button></div>';
        else if (!S && !out) actHtml = '<p class="pknote">다음 라운드 준비 완료 · 다른 참가자를 기다리는 중…</p>';
      } else {
        if (d.history && d.history.length > 1) {
          var curHi = P.revRound >= 0 && P.revRound < d.history.length ? P.revRound : (d.history.length - 1);
          actHtml = '<div class="pkrtabs" role="tablist" aria-label="라운드별 복기">'
            + d.history.map(function (h, hi) {
                return '<button type="button" class="chip' + (hi === curHi ? ' on' : '') + '" data-pk="revr" data-r="' + hi + '" role="tab" aria-selected="' + (hi === curHi) + '">' + (h.r + 1) + 'R</button>';
              }).join('')
            + '</div>';
        }
        if (P.role === 'A') ctrl = '<button type="button" class="go" data-pk="new">새 게임</button>';
        if (!S) ctrl += '<button type="button" class="ghost" data-pk="respop">결과 보기</button><button type="button" class="ghost" data-pk="tolist">목록으로</button>';
      }
    }

    if (out && d.phase !== 'end') actHtml += '<p class="pknote">연결이 3분 넘게 끊겨 이번 판에서는 빠졌어요. 남은 판은 구경할 수 있어요.</p>';
    if (!S && !P.solo && d.phase !== 'end') ctrl += copy;
    if (P.solo === 'ai' && d.phase !== 'end') ctrl += '<button type="button" class="ghost" data-pk="tolist">그만하기</button>';
    ctrl += back;

    var fullBoard = '<div class="pklayout">'
      + '<div class="pkleft">' + gridHtml + '</div>'
      + '<div class="pkright">' + sc + roleBox + commHtml + actHtml + resHtml + '</div>'
      + '</div>';
    A.paint(who, fullBoard, ctrl, info, false, {}, topG);
    if (topG) A.setGauge('pkGauge', leftFrac(), msLeft());

    if (A.showResult) {
      if (!S && d.phase === 'end') {
        var topRaw = []; rk.forEach(function (r, i) { if (r === 1) topRaw.push(seats[i].n); });
        var ord = seats.map(function (s, i) { return { i: i, n: s.n, sc: d.score[i], rk: rk[i] }; }).sort(function (a, b) { return (a.rk || 99) - (b.rk || 99) || a.i - b.i; });
        var listHtml = '<ol>' + ord.map(function (x) { return '<li class="' + (x.i === me ? 'me' : '') + '"><b>' + (x.rk ? x.rk + '위' : '-') + '</b><span>' + e(x.n) + '</span><em>' + (x.rk ? x.sc + '승' : '나감') + '</em></li>'; }).join('') + '</ol>';
        var acts = [];
        if (P.role === 'A') acts.push({ label: '다음 게임 진행', cls: 'go', onClick: function () { act('new'); } });
        acts.push({ label: '레벨 · 옵션 변경', cls: 'new', onClick: function () { if (A.openMake) A.openMake({ kind: 'poker', pkMode: P.solo === 'ai' ? 'ai' : 'online', diff: P.diff, max: P.max, pkR: P.rounds, pkMem: P.memSec }); } });
        acts.push({ label: '대기실로 이동', cls: 'ghost', onClick: function () { leave().then(function () { A.showList(); }); } });
        var meRank = me >= 0 ? rk[me] : 0;
        var topCnt = rk.filter(function (x) { return x === 1; }).length;
        var outcome = me < 0 ? '' : (meRank === 1 ? (topCnt > 1 ? 'draw' : 'win') : 'lose');
        var pkTag = P.dailyDate ? ('오늘의 기억포커 (' + P.dailyDate + ')') : ('기억포커 (' + P.rounds + 'R)');
        var pkShare = '악마들의 계획 · ' + pkTag + '\n' + (me >= 0 ? (meRank + '위 (' + d.score[me] + '승/' + P.rounds + 'R)') : (topRaw.join(', ') + ' 우승'));
        A.showResult({
          key: 'pkend-' + (P.code || 'solo') + '-' + P.epoch + '-' + P.seed,
          title: d.alone ? (out ? '게임 끝 (연결이 끊겨 빠졌어요)' : '게임 끝 (다른 사람이 모두 나감)') : (P.dailyDate && outcome === 'win' ? '📅 오늘의 기억포커 우승!' : (topRaw.join(', ') + ' 님 우승!')),
          sub: P.rounds === 1 ? '기억포커 단판 결과 (1라운드)' : ('기억포커 최종 순위 (' + P.rounds + '라운드)'),
          list: listHtml,
          stat: outcome ? { game: 'poker', outcome: outcome, diff: P.solo === 'ai' ? P.diff : '', daily: !!P.dailyDate, dailyDate: P.dailyDate, dailyNote: (me >= 0 ? d.score[me] + '승' : '완료') } : null,
          shareText: pkShare,
          actions: acts
        });
      } else A.showResult(null);
    }
  }

  function act(a, b) {
    if (a === 'copy') { root.SSDUX.inviteFriend('기억포커', joinUrl(), A.say); return; }
    if (a === 'towatch') { start('S', P.code); return; }
    if (a === 'tolist') {
      var d0 = view();
      if (A.confirmNav && P.role !== 'S' && ['memorize', 'pick', 'reveal'].indexOf(d0.phase) >= 0) {
        A.confirmNav('게임을 그만할까요?', '지금 그만하면 진행 중인 기억포커 게임이 종료돼요.', '그만하기', function () { leave().then(function () { A.showList(); }); });
        return;
      }
      leave().then(function () { A.showList(); }); return;
    }
    if (a === 'respop') { if (A.reopenResult) A.reopenResult(); return; }
    if (a === 'revr') {
      var dE = view();
      if (dE.phase === 'end' && dE.history && dE.history.length) {
        P.revRound = Math.max(0, Math.min(dE.history.length - 1, +b.dataset.r || 0));
        if (root.SSDUX) root.SSDUX.sfx('tap');
        render();
      }
      return;
    }
    if (a === 'revnext' || a === 'revall') {
      var dR = view();
      if (dR.phase !== 'reveal' || !dR.seats) return;
      var ordR = revealOrder(dR.round, dR.seats.length, dR.picks);
      clearRevealTimer();
      P.revStep = a === 'revall' ? ordR.length : Math.min(ordR.length, P.revStep + 1);
      if (root.SSDUX) root.SSDUX.sfx('card');
      render();
      if (P.revStep < ordR.length) scheduleReveal();
      return;
    }
    if (P.role === 'S' || (!P.R && !P.solo)) return;
    var d = view(), key = String(d.round);
    if (a === 'go') {
      if (P.role !== 'A' || d.phase !== 'lobby') return;
      var seats = P.ok.filter(function (s) { return s.p === P.pid || !isAway(s.p); });
      if (seats.length < 2) { A.say('두 명 이상 있어야 시작할 수 있어요', 'bad'); return; }
      P.ok = seats; P.seats = seatList(seats); P.seatsEp = P.epoch; P.go = P.epoch; P.lost = {}; P.rec = newRec(); P.sel = [];
      A.say('시작!'); tick(); return;
    }
    if (a === 'new') {
      if (P.role !== 'A' || d.phase !== 'end') return;
      if (P.solo === 'ai') { startSolo({ max: P.max, diff: P.diff, rounds: P.rounds, memSec: P.memSec }); return; }
      var keep = (P.seats || []).filter(function (s) { return s.p === P.pid || (!isAway(s.p) && !P.lost[s.p] && !(P.cache[s.p] && P.cache[s.p].left)); });
      reset(P.epoch + 1); P.go = -1; P.ok = keep.length ? keep : [{ p: P.pid, n: P.name }];
      A.say('새 게임을 준비해요'); commit(); return;
    }
    if (a === 'memok' && d.phase === 'memorize' && d.need.indexOf(d.me) >= 0) {
      P.rec.m[key] = P.solo ? 2 : 1; bump(); commit(); return;
    }
    if (a === 'card' && d.phase === 'pick' && d.need.indexOf(d.me) >= 0) {
      if (root.SSDUX) root.SSDUX.sfx('tap');
      var idx = +b.dataset.i, at = P.sel.indexOf(idx);
      if (at >= 0) P.sel.splice(at, 1);
      else if (P.sel.length < 2) P.sel.push(idx);
      else { P.sel.shift(); P.sel.push(idx); }
      render(); return;
    }
    if (a === 'clear' && d.phase === 'pick') { P.sel = []; render(); return; }
    if (a === 'pickok' && d.phase === 'pick' && d.need.indexOf(d.me) >= 0 && P.sel.length === 2) {
      if (root.SSDUX) root.SSDUX.sfx('bid');
      var pair = P.sel[0] < P.sel[1] ? [P.sel[0], P.sel[1]] : [P.sel[1], P.sel[0]];
      P.rec.p[key] = pair; P.sel = []; bump(); commit(); return;
    }
    if (a === 'next' && d.phase === 'reveal' && d.need.indexOf(d.me) >= 0) {
      P.rec.n[key] = P.solo ? 2 : 1; bump(); commit(); return;
    }
  }
  document.addEventListener('click', function (e) {
    if (!on() || !e.target.closest) return;
    var b = e.target.closest('[data-pk]');
    if (b && !b.disabled) act(b.dataset.pk, b);
  });
  document.addEventListener('keydown', function (e) {
    if (!on() || (e.target && e.target.tagName === 'INPUT') || e.ctrlKey || e.metaKey || e.altKey) return;
    var d = view();
    if (e.key === 'Escape' && d.phase === 'pick' && P.sel.length) { act('clear'); return; }
    if (e.key === ' ' || e.key === 'Enter') {
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
      if (d.phase === 'memorize' && d.need.indexOf(d.me) >= 0) { e.preventDefault(); act('memok'); }
      else if (d.phase === 'pick' && P.sel.length === 2 && d.need.indexOf(d.me) >= 0) { e.preventDefault(); act('pickok'); }
      else if (d.phase === 'reveal') {
        e.preventDefault();
        var ord = revealOrder(d.round, d.seats ? d.seats.length : 0, d.picks);
        if (P.revStep < ord.length) act('revnext');
        else if (d.need && d.need.indexOf(d.me) >= 0) act('next');
      }
    }
  });

  var CSS = 'body.poker .pad,body.poker .set{display:none}'
    + 'body.poker .who{min-height:56px;display:flex;flex-direction:column;justify-content:center}'
    + '.pklayout{display:flex;flex-direction:column}.pkleft,.pkright{display:contents}'
    + '.pksc{order:2}.pkrole{order:3}.pkcomm{order:4}.pkgrid{order:5}.pkacts,.pknote{order:6}.pkres{order:7}'
    + 'body.poker .who #pkSc{display:block;color:var(--ink);font-size:15px;line-height:1.5}#pkSc b{color:var(--gold2)}.pksc{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-bottom:10px}'
    + '.pkp{position:relative;display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border:1px solid var(--line);border-radius:18px;font-size:14px;color:var(--ink)}'
    + '.pkp b{color:var(--gold2);font:900 16px/1 var(--serif);margin-left:3px}.pkp i{font-style:normal;color:var(--sub);margin-right:5px;font-size:12px}'
    + '.pkp small{color:var(--sub);font-size:11px}.pkp small.ok{position:absolute;top:-5px;right:-3px;background:#123c2d;color:#7fe0b3;border-radius:50%;width:14px;line-height:14px}'
    + '.pkp.me{border-color:var(--gold)}.pkp.away{opacity:.5}'
    + '.pkrole{max-width:560px;min-height:72px;align-content:center;margin:0 auto 10px;padding:11px 14px;border:.5px solid var(--line);border-left:4px solid var(--accent);border-radius:14px;background:var(--panel2);text-align:left;display:grid;gap:3px}'
    + '.pkrole.rev{border-left-color:var(--accent-text)}.pkrole.rev.win{border-color:var(--accent);background:rgba(10,132,255,.15)}.pkrole.wait{border-left-color:rgba(142,142,147,.6)}'
    + '.pkrb{font-size:11px;font-weight:700;color:var(--accent-text)}'
    + '.pkrole strong{font:700 16px/1.3 var(--font);color:#fff}.pkrole small{font-size:12.5px;color:var(--sub);line-height:1.45}.pkrole small b{color:var(--accent-text)}'
    + '.pkcomm{max-width:560px;margin:0 auto 12px;padding:12px;border:.5px solid rgba(10,132,255,.45);border-radius:16px;background:linear-gradient(180deg,rgba(10,132,255,.12),#161618);display:grid;gap:8px;justify-items:center}'
    + '.pkclbl{font-size:12px;font-weight:900;letter-spacing:.06em;color:var(--gold2)}'
    + '.pkcrow{display:flex;gap:12px;justify-content:center}'
    + '.pkgrid{display:grid;width:100%;min-width:0;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;max-width:560px;margin:0 auto 14px;touch-action:manipulation}'
    + '.pkgrid .pkc{width:100%;min-width:0;box-sizing:border-box}.pkslot{appearance:none;min-width:0;padding:0;border:0;background:transparent;display:block;width:100%}'
    + '.pkc{position:relative;aspect-ratio:3/4.1;border-radius:9px;display:flex;flex-direction:column;align-items:center;justify-content:center;user-select:none;transition:transform .12s,box-shadow .12s,border-color .12s}'
    + '.pkc.big{width:98px;height:134px;aspect-ratio:auto}'
    + '.pkc.face{background:linear-gradient(160deg,#fbf9f3,#ece5d5);border:2px solid #c9bea5;color:#171722;box-shadow:0 4px 10px rgba(0,0,0,.35)}'
    + '.pkc.face.red{color:#c92a3a}'
    + '.pkc.face.mine{border-color:var(--g);box-shadow:0 0 0 2px var(--g)}'
    + '.pkc.face.best{box-shadow:0 0 0 2px var(--gold2),0 0 14px rgba(236,215,164,.45)}'
    + '.pkc.face.rest{opacity:.55}'
    + '.pkc.face.just{animation:pkflip .35s ease-out both;box-shadow:0 0 0 3px var(--gold2),0 0 18px rgba(236,215,164,.7)}'
    + '.pkc.pkdeal{animation:pkdeal .38s cubic-bezier(.2,.8,.25,1) both;animation-delay:calc(var(--di,0) * 36ms)}'
    + '.pkc.pkflipback{animation:pkflip .32s ease-out both;animation-delay:calc(var(--di,0) * 18ms)}'
    + '.pkc.commdeal{animation:pkdeal .42s cubic-bezier(.2,.8,.25,1) both;animation-delay:calc(var(--ci,0) * 110ms)}'
    + '@keyframes pkdeal{from{opacity:0;transform:translateY(-24px) rotateY(82deg) scale(.86)}to{opacity:1;transform:none}}'
    + '@keyframes pkflip{from{transform:rotateY(90deg) scale(.92);filter:brightness(1.3)}to{transform:none;filter:none}}'
    + '.pkhl{color:var(--gold2);font:900 18px/1 var(--serif)}'
    + '.pkc.back{background:linear-gradient(155deg,#2c2c32,#1c1c20);border:2px solid rgba(255,255,255,.14);color:var(--accent-text)}'
    + '.pkc.back.tap{cursor:pointer}.pkc.back.tap:hover{border-color:var(--accent)}'
    + '.pkc.back.sel{border:2px solid var(--accent);background:linear-gradient(155deg,rgba(10,132,255,.28),rgba(10,132,255,.14));box-shadow:0 0 0 2px rgba(10,132,255,.35)}'
    + '.pknum{position:absolute;top:5px;left:7px;font-style:normal;font-size:13px;font-weight:700;color:rgba(235,235,245,.82);font-variant-numeric:tabular-nums}'
    + '.pkcr{font:900 clamp(26px,7.2vw,40px)/1 var(--serif)}.pkcs{font-size:clamp(24px,6.4vw,36px);line-height:1.05;margin-top:3px}'
    + '.pkc.big .pkcr{font-size:38px}.pkc.big .pkcs{font-size:34px}'
    + '.pkpat{font-size:34px;opacity:.45}'
    + '.pksel{position:absolute;top:5px;right:6px;width:24px;height:24px;border-radius:50%;background:var(--accent-fill);color:#fff;font:700 13px/24px var(--font);text-align:center}'
    + '.pktags{position:absolute;bottom:4px;left:3px;right:3px;display:flex;flex-wrap:wrap;gap:2px;justify-content:center}'
    + '.pktag{font-size:10px;font-weight:700;padding:1px 5px;border-radius:4px;background:#1c1c1e;color:#f2ede2;border:.5px solid rgba(255,255,255,.18)}'
    + '.pktag.me{background:var(--accent-fill);color:#fff;border-color:var(--accent)}'
    + '.pkres{max-width:560px;margin:0 auto 12px;display:grid;gap:7px}'
    + '.pkrrow{display:grid;gap:7px;padding:10px 12px;border:.5px solid var(--line);border-radius:14px;background:#141416;text-align:left}'
    + '.pkrrow.active{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}.pkrrow.win{border-color:var(--accent);background:rgba(10,132,255,.14)}.pkrrow.me{border-left:4px solid var(--g)}'
    + '.pkwb{font-style:normal;font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--accent-fill);color:#fff;margin-left:4px}'
    + '.pkr-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}'
    + '.pkrn{display:inline-flex;align-items:center;gap:4px;font-size:15px;font-weight:900;color:var(--ink)}'
    + '.pkrh{color:var(--gold2);font:900 15px/1.2 var(--serif);text-align:right}.pkrh small{font:400 12px/1.2 sans-serif;color:var(--sub);margin-left:4px}.pkrh.wait{color:var(--sub);font:700 12px/1.2 sans-serif}'
    + '.pkr-bot{display:flex;align-items:center;gap:6px;flex-wrap:wrap}'
    + '.pkmc{display:inline-flex;align-items:center;justify-content:center;min-width:44px;padding:4px 8px;border-radius:5px;background:linear-gradient(160deg,#fbf9f3,#ece5d5);border:1.5px solid #c9bea5;color:#171722;font:900 15px/1 var(--serif)}'
    + '.pkmc.red{color:#c92a3a}.pkmc.hide{background:#191924;border-color:#3a3a4c;color:var(--sub)}.pkmc.just{border-color:var(--gold2);box-shadow:0 0 0 2px rgba(236,215,164,.65);animation:pkflip .35s ease-out both}'
    + '.pkrpos{font-size:12px;color:var(--sub);margin-left:2px}'
    + '.pkacts{display:flex;gap:8px;justify-content:center;align-items:center;flex-wrap:wrap;min-height:46px;margin:10px 0}'
    + '.pkrtabs{display:flex;gap:6px;justify-content:center;flex-wrap:wrap;margin:4px 0;order:6}'
    + '.pknote{text-align:center;color:var(--sub);font-size:14px;margin:8px 0}'
    + '@media (max-width:767px){'
    + 'body.poker .who{min-height:44px;font-size:15px;margin-bottom:5px}body.poker .who small{font-size:11px;margin-top:1px}'
    + '.pksc{gap:4px;margin-bottom:5px}.pkp{padding:3px 8px;font-size:12px;gap:4px}.pkp b{font-size:13.5px}'
    + '.pkrole{min-height:56px;margin:0 auto 6px;padding:5px 9px;gap:1px}.pkrb{display:none}.pkrole strong{font-size:12.5px;line-height:1.25}.pkrole:not(.rev) small{display:none}.pkrole.rev small{font-size:11px;line-height:1.3}'
    + '.pkcomm{display:flex;align-items:center;justify-content:center;gap:8px;margin:0 auto 6px;padding:6px 8px}.pkclbl{font-size:11px;letter-spacing:0;writing-mode:horizontal-tb;max-width:44px;text-align:center;line-height:1.25}.pkcrow{gap:6px}'
    + '.pkc.big{width:54px;height:66px;border-radius:7px;flex-direction:column;gap:0}.pkc.big .pkcr{font-size:21px}.pkc.big .pkcs{font-size:18px;margin-top:1px}.pkc.big .pkpat{font-size:22px}'
    + '.pkgrid{gap:5px;max-width:min(380px,100%);margin:0 auto 6px}'
    + '.pkc{aspect-ratio:5/4.2;border-radius:7px;flex-direction:row;gap:2px}'
    + '.pkcr{font-size:clamp(18px,5.2vw,24px)}.pkcs{font-size:clamp(16px,4.6vw,22px);margin-top:0}.pkpat{font-size:22px}'
    + '.pknum{top:3px;left:5px;font-size:10.5px}.pksel{top:3px;right:4px;width:18px;height:18px;font-size:11px;line-height:18px}'
    + '.pktags{bottom:2px;left:2px;right:2px;gap:1px}.pktag{font-size:9px;padding:0 3px}'
    + '.pkacts{min-height:40px;margin:6px 0 4px;gap:6px}.pkacts .go,.pkacts .ghost{min-height:40px;font-size:14px;padding:0 14px}'
    + '.pknote{font-size:12.5px;margin:4px 0}.pkres{gap:5px;margin:0 auto 6px}.pkrrow{padding:7px 9px;gap:4px}.pkrn,.pkrh{font-size:13px}.pkmc{min-width:36px;padding:3px 6px;font-size:13px}'
    + '}'
    + '@media (min-width:768px){body.poker .wrap{max-width:980px}body.poker .box{padding:12px 14px 10px}'
    + '.pklayout{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:14px;align-items:start}'
    + '.pkleft,.pkright{display:grid;gap:8px;align-content:start}'
    + '.pksc,.pkrole,.pkres,.pkcomm,.pkgrid,.pkacts,.pknote{order:initial;max-width:none;width:100%;margin:0}'
    + '.pkgrid{max-width:min(440px,calc((100dvh - 205px) * 0.70));margin:0 auto;gap:8px}'
    + '.pkcr{font-size:clamp(22px,2.8vw,34px)}.pkcs{font-size:clamp(20px,2.4vw,30px)}'
    + '.pkcomm{padding:9px 10px;gap:6px}.pkcrow{gap:8px}.pkc.big{width:76px;height:104px}.pkc.big .pkcr{font-size:28px}.pkc.big .pkcs{font-size:25px}'
    + '.pkrole{min-height:auto;padding:8px 11px}.pkrole strong{font-size:14.5px}.pkres{max-height:240px;overflow-y:auto}}'
    + '@media (min-width:1080px){body.poker .wrap{max-width:1180px}body.poker .box{padding:14px 18px 12px}'
    + '.pklayout{grid-template-columns:minmax(0,1fr) 410px;gap:20px}'
    + '.pkgrid{max-width:min(500px,calc((100dvh - 190px) * 0.70));gap:10px}'
    + '.pkright{gap:10px}.pkc.big{width:88px;height:120px}.pkc.big .pkcr{font-size:32px}.pkc.big .pkcs{font-size:29px}}';

  api.init = function (h) {
    A = h;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
  };
  api.start = start;
  api.startSolo = startSolo;
  api.leave = leave;
  api.render = render;
  api.active = function () { return !!(P.R || P.status || P.solo); };
  api.info = function () {
    if (!on() || P.solo || !P.R || P.role !== 'A' || !P.made) return null;
    return { g: 'room', code: P.code, kind: 'poker', rn: P.rn, host: P.name, n: P.ok.length, max: P.max, L: P.rounds, lv: P.memSec, lim: 0, ph: P.ph || '', st: P.go === P.epoch ? 'play' : 'wait' };
  };
  api.fromHash = function () {
    var m = /^#([pq])-([a-z0-9]{4,8})(?:-([a-z0-9]{1,12}))?$/.exec(location.hash || '');
    if (!m || !A) return false;
    var watch = m[1] === 'q', code = m[2];
    if (on() && P.code === code && (P.role === 'S') === watch && (P.R || P.status === 'connecting')) return true;
    if (watch) { start('S', code); return true; }
    var s = readSession();
    if (s && s.code === code && s.name && (s.role === 'A' || s.role === 'B')) { start(s.role, code, { restore: s }); return true; }
    A.askName(function () { start('B', code, { ph: m[3] || '' }); });
    return true;
  };
  api.boot = function () {
    if (!A) return false;
    var s = readSession();
    if (s && s.role === 'A' && s.made && /^[a-z0-9]{4,8}$/.test(s.code || '')) {
      start('A', s.code, { restore: s });
      return true;
    }
    var ss = null;
    try { ss = JSON.parse(sessionStorage.getItem('ssd-pk-solo') || 'null'); } catch (e) {}
    if (!ss || ss.solo !== 'ai' || !Array.isArray(ss.seats) || ss.seats.length < 2) return false;
    P = fresh();
    P.solo = 'ai'; P.role = 'A'; P.name = typeof ss.name === 'string' ? ss.name.slice(0, 8) : (A.myName() || '나');
    P.max = Math.max(2, Math.min(4, +ss.max || ss.seats.length)); P.rounds = okRounds(ss.rounds); P.memSec = okMem(ss.memSec); P.diff = okDiff(ss.diff); P.seed = +ss.seed || 1;
    P.dailyDate = typeof ss.dailyDate === 'string' ? ss.dailyDate : '';
    P.epoch = +ss.epoch || 0; P.seats = seatList(ss.seats); P.seatsEp = P.epoch; P.go = P.epoch;
    var r = obj(ss.rec), c = cleanRec(r); P.rec = { v: +r.v || 0, m: c.m, p: c.p, n: c.n };
    P.ai = Array.isArray(ss.ai) ? ss.ai : [];
    P.gKey = typeof ss.gKey === 'string' ? ss.gKey : ''; P.gAt = +ss.gAt || 0;
    A.setMode('poker');
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link', 'word', 'watch'); b.add('poker');
    commit();
    A.say(P.dailyDate ? (P.dailyDate + ' 기억포커를 이어서 플레이해요') : '이전 기억포커 AI 대전으로 돌아왔어요');
    return true;
  };
  api.peek = function () {
    var d = view();
    return { phase: d.phase, round: d.round, rounds: d.rounds, me: d.me, need: d.need, score: d.score, n: d.seats ? d.seats.length : 0, role: P.role, sel: P.sel.slice(), winners: d.winners ? d.winners.slice() : [], revRound: P.revRound };
  };
  api.pauseInfo = function () {
    if (!on()) return null;
    var d = view();
    if (d.phase !== 'memorize' && d.phase !== 'pick' && d.phase !== 'reveal') return null;
    if (P.solo === 'ai') return { gk: 'poker:ai:' + P.seed + ':' + P.epoch, canPause: true, isSpec: false, pid: 'local', name: P.name || '나' };
    if (!P.R) return null;
    var isSpec = P.role === 'S' || d.me < 0;
    return { gk: 'poker:on:' + P.code + ':' + P.epoch, canPause: !isSpec, isSpec: isSpec, pid: P.pid, name: P.name || P.role };
  };
  api.shiftTime = function (dt) {
    if (!dt || dt <= 0) return;
    if (P.gAt) P.gAt += dt;
    if (P.solo) saveSolo(); else push();
    if (P.solo === 'ai') aiSchedule();
  };
})(typeof window !== 'undefined' ? window : globalThis);
