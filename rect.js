/* 네모 세기(Count the Rectangles): 데블스 플랜 시즌 3(데드 어게인) 1화 규칙 기반 타깃 넘버 직사각형 개수 맞히기 1~8인 게임.
   - 앞부분 rules 는 화면 없이 도는 순수 함수다(tests/rect-rules.js 가 node 로 검사한다)
   - 빈칸은 0으로 계산하며, 울퉁불퉁한 판에서는 판 바깥의 잘린 칸을 포함하는 직사각형은 제외한다
   - 1칸짜리, 정사각형, 길쭉한 직사각형 모두 '네모'에 포함되며, 테두리(r1,c1,r2,c2)가 다르면 칸이 겹쳐도 별개로 센다
   - 오답 제출 시 페널티 시간(기본 20초, 10초 선택 가능) 동안 재제출이 잠긴다
   - 온라인(2~8인 + 관전) · 혼자하기 AI 대전(2~4인) · 혼자하기 타임어택(1인)을 모두 지원한다 */
(function (root) {
  'use strict';

  var MAXP = 8;
  var ROUNDS_LIST = [3, 5, 7];
  var PEN_LIST = [10, 20];
  var SHAPE_LIST = ['mix', 'sq', 'irreg'];
  var REVEAL_MS = 20000;
  var DIFF = {
    easy: {
      label: '쉬움', rows: 4, cols: 4, minAns: 4, maxAns: 11, timeMs: 65000,
      neg: false, zeroRate: 0.25, maxVal: 4
    },
    normal: {
      label: '보통', rows: 5, cols: 5, minAns: 5, maxAns: 15, timeMs: 80000,
      neg: true, zeroRate: 0.24, maxVal: 4, minVal: -2
    },
    hard: {
      label: '어려움', rows: 6, cols: 6, minAns: 6, maxAns: 18, timeMs: 95000,
      neg: true, zeroRate: 0.22, maxVal: 5, minVal: -3
    }
  };
  var SHAPE_LAB = { mix: '랜덤 판', sq: '사각 판', irreg: '울퉁불퉁 판' };
  var AI_NAMES = ['AI 루나', 'AI 카이', 'AI 노아'];
  var AI_AVS = ['d03', 'd19', 'd14'];

  /* ---------- 결정론 난수 ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function roundSeed(seed, r) {
    return ((+seed || 1) * 2654435761 + (r + 1) * 1597334677) >>> 0;
  }
  function okDiff(d) { return DIFF[d] ? d : 'normal'; }
  function okRounds(n) { return +n === 1 || ROUNDS_LIST.indexOf(+n) >= 0 ? +n : 5; }
  function okPen(n) { return PEN_LIST.indexOf(+n) >= 0 ? +n : 20; }
  function okShape(s) { return SHAPE_LIST.indexOf(s) >= 0 ? s : 'mix'; }
  function okMax(n, solo) {
    var cap = solo === 'solo' ? 1 : solo === 'ai' ? 4 : MAXP;
    var min = solo === 'solo' ? 1 : 2;
    return Math.max(min, Math.min(cap, +n || min));
  }

  /* ---------- 판 모양(마스크) 및 정답 직사각형 전수 탐색 ---------- */
  function isMaskConnected(mask) {
    var R = mask.length, C = mask[0].length, total = 0, sr = -1, sc = -1, r, c;
    for (r = 0; r < R; r++) {
      for (c = 0; c < C; c++) {
        if (mask[r][c]) {
          total++;
          if (sr < 0) { sr = r; sc = c; }
        }
      }
    }
    if (total === 0) return false;
    var vis = [], q = [[sr, sc]], seen = 1;
    for (r = 0; r < R; r++) vis.push(new Array(C));
    vis[sr][sc] = true;
    var dr = [-1, 1, 0, 0], dc = [0, 0, -1, 1];
    while (q.length) {
      var cur = q.shift();
      for (var k = 0; k < 4; k++) {
        var nr = cur[0] + dr[k], nc = cur[1] + dc[k];
        if (nr >= 0 && nr < R && nc >= 0 && nc < C && !vis[nr][nc] && mask[nr][nc]) {
          vis[nr][nc] = true;
          seen++;
          q.push([nr, nc]);
        }
      }
    }
    return seen === total;
  }

  function makeMask(R, C, kind, rnd) {
    var m = [], r, c;
    for (r = 0; r < R; r++) {
      var row = [];
      for (c = 0; c < C; c++) row.push(1);
      m.push(row);
    }
    if (kind === 'sq') return m;

    // 울퉁불퉁 판(원작 스타일): 모서리 1~3칸 또는 한쪽 귀퉁이 계단 컷
    var pat = Math.floor(rnd() * 4);
    if (pat === 0) {
      // 대각선 두 모서리 컷
      m[0][C - 1] = 0;
      m[R - 1][0] = 0;
      if (R >= 5 && rnd() < 0.6) { m[0][C - 2] = 0; m[R - 1][1] = 0; }
    } else if (pat === 1) {
      // 한쪽 귀퉁이 L자/계단 컷
      var cutR = rnd() < 0.5 ? 0 : R - 1;
      var cutC = rnd() < 0.5 ? 0 : C - 1;
      m[cutR][cutC] = 0;
      var dr = cutR === 0 ? 1 : -1, dc = cutC === 0 ? 1 : -1;
      m[cutR + dr][cutC] = 0;
      m[cutR][cutC + dc] = 0;
      if (R >= 6) m[cutR + dr][cutC + dc] = 0;
    } else if (pat === 2) {
      // 네 귀퉁이 팔각 컷
      m[0][0] = 0; m[0][C - 1] = 0; m[R - 1][0] = 0; m[R - 1][C - 1] = 0;
    } else {
      // 무작위 외곽 2~5칸 컷 (연결성 유지)
      var cuts = R <= 4 ? 2 : R === 5 ? 4 : 6;
      var edges = [];
      for (r = 0; r < R; r++) for (c = 0; c < C; c++) {
        if (r === 0 || r === R - 1 || c === 0 || c === C - 1) edges.push([r, c]);
      }
      for (var k = 0; k < cuts && edges.length; k++) {
        var idx = Math.floor(rnd() * edges.length);
        var pt = edges.splice(idx, 1)[0];
        m[pt[0]][pt[1]] = 0;
        if (!isMaskConnected(m)) m[pt[0]][pt[1]] = 1;
      }
    }
    return m;
  }

  /* 판 영역(mask) 안에 완전히 들어오면서 숫자의 합(빈칸=0)이 target인 모든 직사각형을 빠짐없이 반환한다 */
  function findRects(grid, mask, target) {
    var R = grid.length, C = grid[0].length;
    var out = [], r1, c1, r2, c2, r, c;
    for (r1 = 0; r1 < R; r1++) {
      for (c1 = 0; c1 < C; c1++) {
        if (!mask[r1][c1]) continue;
        for (r2 = r1; r2 < R; r2++) {
          for (c2 = c1; c2 < C; c2++) {
            var valid = true, sum = 0;
            for (r = r1; r <= r2 && valid; r++) {
              for (c = c1; c <= c2; c++) {
                if (!mask[r][c]) { valid = false; break; }
                sum += grid[r][c];
              }
            }
            if (valid && sum === target) {
              out.push({
                r1: r1, c1: c1, r2: r2, c2: c2,
                h: r2 - r1 + 1, w: c2 - c1 + 1,
                area: (r2 - r1 + 1) * (c2 - c1 + 1)
              });
            }
          }
        }
      }
    }
    // 보기 좋게 크기(넓이) → 행 → 열 순 정렬
    out.sort(function (a, b) {
      return (a.area - b.area) || (a.h - b.h) || (a.r1 - b.r1) || (a.c1 - b.c1);
    });
    return out;
  }

  /* 모든 유효 직사각형의 합 분포를 한 번에 계산해 가장 재미있는 타깃 넘버를 선정한다 */
  function sumHistogram(grid, mask) {
    var R = grid.length, C = grid[0].length;
    var counts = {}, r1, c1, r2, c2, r, c;
    for (r1 = 0; r1 < R; r1++) {
      for (c1 = 0; c1 < C; c1++) {
        if (!mask[r1][c1]) continue;
        for (r2 = r1; r2 < R; r2++) {
          for (c2 = c1; c2 < C; c2++) {
            var valid = true, sum = 0;
            for (r = r1; r <= r2 && valid; r++) {
              for (c = c1; c <= c2; c++) {
                if (!mask[r][c]) { valid = false; break; }
                sum += grid[r][c];
              }
            }
            if (valid) counts[sum] = (counts[sum] || 0) + 1;
          }
        }
      }
    }
    return counts;
  }

  /* 결정론적 네모 세기 퍼즐 생성:
     - 타깃 넘버에 맞는 직사각형이 1칸·정사각형·직사각형 등 다양하게 섞이고
       정답 개수가 난이도 범위(minAns..maxAns) 안에 드는 흥미로운 문제 생성 */
  function genPuzzle(seed, round, diff, shapeMode) {
    var df = DIFF[okDiff(diff)];
    var sm = okShape(shapeMode);
    var rnd = mulberry32(roundSeed(seed, round));
    var R = df.rows, C = df.cols;
    var actualShape = sm === 'mix' ? (rnd() < 0.55 ? 'irreg' : 'sq') : sm;
    var best = null, bestScore = -1;

    for (var attempt = 0; attempt < 70; attempt++) {
      var mask = makeMask(R, C, actualShape, rnd);
      var grid = [], r, c;
      var nonZero = 0, zeros = 0;
      for (r = 0; r < R; r++) {
        var row = [];
        for (c = 0; c < C; c++) {
          if (!mask[r][c]) {
            row.push(0);
          } else if (rnd() < df.zeroRate) {
            row.push(0);
            zeros++;
          } else if (df.neg && rnd() < 0.34) {
            var nv = -1 - Math.floor(rnd() * Math.abs(df.minVal));
            row.push(nv);
            nonZero++;
          } else {
            var pv = 1 + Math.floor(rnd() * df.maxVal);
            row.push(pv);
            nonZero++;
          }
        }
        grid.push(row);
      }
      // 최소 1칸 이상의 빈칸(0) 보장 (규칙의 핵심 재미 요소)
      if (zeros === 0) {
        var active = [];
        for (r = 0; r < R; r++) for (c = 0; c < C; c++) if (mask[r][c]) active.push([r, c]);
        if (active.length) {
          var zpt = active[Math.floor(rnd() * active.length)];
          grid[zpt[0]][zpt[1]] = 0;
          zeros = 1;
        }
      }
      if (nonZero < 4) continue;

      var hist = sumHistogram(grid, mask);
      var cands = Object.keys(hist).map(Number).filter(function (t) {
        var cnt = hist[t];
        if (cnt < df.minAns || cnt > df.maxAns) return false;
        if (!df.neg && t <= 0) return false;
        return t >= -3 && t <= 12;
      });
      if (!cands.length) continue;

      // 데블스 플랜 원작처럼 타깃 0 또는 적당한 수 선택
      var target = cands[Math.floor(rnd() * cands.length)];
      if (df.neg && cands.indexOf(0) >= 0 && rnd() < 0.32) target = 0;

      var rects = findRects(grid, mask, target);
      var multi = rects.filter(function (x) { return x.area >= 2; }).length;
      var big = rects.filter(function (x) { return x.area >= 3; }).length;
      var quality = multi * 3 + big * 4 + (zeros >= 2 ? 3 : 0);
      if (multi >= 3 && big >= 1) {
        best = {
          rows: R, cols: C, shape: actualShape, mask: mask, grid: grid,
          target: target, rects: rects, total: rects.length
        };
        break;
      }
      if (quality > bestScore) {
        bestScore = quality;
        best = {
          rows: R, cols: C, shape: actualShape, mask: mask, grid: grid,
          target: target, rects: rects, total: rects.length
        };
      }
    }

    if (!best) {
      // 결정론 안전 폴백
      var fMask = makeMask(R, C, 'sq', rnd);
      var fGrid = [];
      for (var fr = 0; fr < R; fr++) {
        var fRow = [];
        for (var fc = 0; fc < C; fc++) fRow.push((fr + fc) % 3);
        fGrid.push(fRow);
      }
      var fTarget = 3;
      var fRects = findRects(fGrid, fMask, fTarget);
      best = {
        rows: R, cols: C, shape: 'sq', mask: fMask, grid: fGrid,
        target: fTarget, rects: fRects, total: fRects.length
      };
    }

    return best;
  }

  /* ---------- 다라운드 결정론 상태 재생(replay) ---------- */
  function newRec() {
    return { v: 0, a: {}, n: {} };
  }
  function cleanRec(r) {
    var out = { a: {}, n: {} };
    if (!r || typeof r !== 'object') return out;
    if (r.a && typeof r.a === 'object') {
      Object.keys(r.a).forEach(function (k) {
        if (!/^\d+$/.test(k) || !Array.isArray(r.a[k])) return;
        var arr = [];
        for (var i = 0; i < r.a[k].length && arr.length < 30; i++) {
          var it = r.a[k][i];
          if (!it || typeof it !== 'object') continue;
          var v = Math.floor(+it.v), t = Math.max(0, Math.floor(+it.t || 0));
          if (v >= 0 && v <= 999) arr.push({ v: v, t: t });
        }
        arr.sort(function (x, y) { return x.t - y.t; });
        if (arr.length) out.a[k] = arr;
      });
    }
    if (r.n && typeof r.n === 'object') {
      Object.keys(r.n).forEach(function (k) {
        if (/^\d+$/.test(k) && r.n[k]) out.n[k] = 1;
      });
    }
    return out;
  }

  // out[i] 가 참이면(중간에 나감) 맨 뒤로 보낸다
  function rankPlayers(n, score, correctCnt, totalMs, out) {
    out = out || [];
    var idx = [];
    for (var i = 0; i < n; i++) idx.push(i);
    idx.sort(function (a, b) {
      return ((out[a] ? 1 : 0) - (out[b] ? 1 : 0))
        || (score[b] - score[a])
        || (correctCnt[b] - correctCnt[a])
        || ((totalMs[a] || 0) - (totalMs[b] || 0))
        || (a - b);
    });
    return idx;
  }

  function roundPointsTable(nPlayers) {
    if (nPlayers <= 1) return [1];
    if (nPlayers === 2) return [2, 1];
    return [3, 2, 1];
  }

  function evalRoundAttempts(attempts, answer, timeMs, penMs) {
    var list = Array.isArray(attempts) ? attempts : [];
    var lockUntil = 0, wrongs = 0, solvedAt = null, validLog = [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (!it || it.t > timeMs) continue;
      if (it.t < lockUntil) continue;
      if (it.v === answer) {
        solvedAt = it.t;
        validLog.push({ v: it.v, t: it.t, ok: true });
        break;
      } else {
        wrongs++;
        lockUntil = it.t + penMs;
        validLog.push({ v: it.v, t: it.t, ok: false });
      }
    }
    return { solvedAt: solvedAt, wrongs: wrongs, lockUntil: lockUntil, log: validLog };
  }

  function replay(seed, nPlayers, recs, leftFlags, cfg) {
    cfg = cfg || {};
    var diff = okDiff(cfg.diff);
    var rounds = okRounds(cfg.rounds);
    var shapeMode = okShape(cfg.shapeMode);
    var penSec = okPen(cfg.penSec);
    var penMs = penSec * 1000;
    var timeMs = typeof cfg.timeMs === 'number' && cfg.timeMs > 0 ? cfg.timeMs : DIFF[diff].timeMs;
    var rTimes = cfg.rTimes || {};

    var n = Math.max(1, Math.min(MAXP, +nPlayers || 1));
    var score = [], correctCnt = [], totalMs = [], history = [];
    var i, r;
    for (i = 0; i < n; i++) { score.push(0); correctCnt.push(0); totalMs.push(0); }

    // dropped: 나간 뒤 풀이나 다음 라운드 확인이 비어 있는 사람. 승자·순위에서 빠진다(끝까지 마치고 나간 사람은 아니다)
    var left = [], dropped = [];
    for (i = 0; i < n; i++) { left.push(!!(leftFlags && leftFlags[i])); dropped.push(false); }

    var activeIdx = [];
    for (i = 0; i < n; i++) if (!left[i]) activeIdx.push(i);

    var ptTable = roundPointsTable(n);

    for (r = 0; r < rounds; r++) {
      var puz = genPuzzle(seed, r, diff, shapeMode);
      var k = String(r);
      var evals = [];
      for (i = 0; i < n; i++) {
        var rec = recs && recs[i] ? recs[i] : null;
        var att = rec && rec.a && rec.a[k] ? rec.a[k] : [];
        evals.push(evalRoundAttempts(att, puz.total, timeMs, penMs));
      }

      var allSolved = activeIdx.every(function (idx) { return evals[idx].solvedAt !== null; });
      var timedOut = !!rTimes[k];
      if (!allSolved && !timedOut) {
        return {
          phase: 'play', round: r, rounds: rounds, diff: diff, shapeMode: shapeMode,
          penSec: penSec, timeMs: timeMs, puzzle: puz, evals: evals,
          score: score, correctCnt: correctCnt, totalMs: totalMs,
          history: history, order: rankPlayers(n, score, correctCnt, totalMs, dropped), winners: [], dropped: dropped
        };
      }

      var solvers = [];
      for (i = 0; i < n; i++) {
        if (left[i] && !timedOut && evals[i].solvedAt === null) dropped[i] = true;
        if (evals[i].solvedAt !== null) solvers.push({ i: i, t: evals[i].solvedAt, w: evals[i].wrongs });
      }
      solvers.sort(function (a, b) { return (a.t - b.t) || (a.w - b.w) || (a.i - b.i); });
      var pts = [];
      for (i = 0; i < n; i++) pts.push(0);
      for (var s = 0; s < solvers.length; s++) {
        var si = solvers[s].i;
        var pVal = s < ptTable.length ? ptTable[s] : 0;
        pts[si] = pVal;
        score[si] += pVal;
        correctCnt[si] += 1;
        totalMs[si] += solvers[s].t;
      }

      history.push({ round: r, puzzle: puz, evals: evals, solvers: solvers, pts: pts });

      var needNext = [];
      for (i = 0; i < activeIdx.length; i++) {
        var ai = activeIdx[i];
        var rc = recs && recs[ai] ? recs[ai] : null;
        if (!(rc && rc.n && rc.n[k])) needNext.push(ai);
      }
      if (r < rounds - 1) for (i = 0; i < n; i++) if (left[i] && !(recs && recs[i] && recs[i].n && recs[i].n[k])) dropped[i] = true;
      if (r < rounds - 1 && needNext.length > 0) {
        return {
          phase: 'reveal', round: r, rounds: rounds, diff: diff, shapeMode: shapeMode,
          penSec: penSec, timeMs: timeMs, puzzle: puz, evals: evals, solvers: solvers, pts: pts,
          need: needNext, score: score, correctCnt: correctCnt, totalMs: totalMs,
          history: history, order: rankPlayers(n, score, correctCnt, totalMs, dropped), winners: [], dropped: dropped
        };
      }
    }

    var finalOrd = rankPlayers(n, score, correctCnt, totalMs, dropped);
    var topSc = score[finalOrd[0]], topC = correctCnt[finalOrd[0]], topTm = totalMs[finalOrd[0]];
    var winners = finalOrd.filter(function (idx) {
      return !dropped[idx] && score[idx] === topSc && correctCnt[idx] === topC && totalMs[idx] === topTm;
    });
    var lastH = history[history.length - 1];
    return {
      phase: 'end', round: rounds - 1, rounds: rounds, diff: diff, shapeMode: shapeMode,
      penSec: penSec, timeMs: timeMs,
      puzzle: lastH ? lastH.puzzle : genPuzzle(seed, 0, diff, shapeMode),
      evals: lastH ? lastH.evals : [],
      solvers: lastH ? lastH.solvers : [],
      pts: lastH ? lastH.pts : [],
      need: [], score: score, correctCnt: correctCnt, totalMs: totalMs,
      history: history, order: finalOrd, winners: winners, dropped: dropped
    };
  }

  /* ---------- AI 풀이 일정 (결정론적 · 오답 1회 포함 모델) ---------- */
  function aiPlan(seed, round, seatIdx, diff, total, penSec, timeMs) {
    var rnd = mulberry32(roundSeed(seed, round * 19 + seatIdx * 29 + 11));
    var df = okDiff(diff);
    var lim = timeMs || DIFF[df].timeMs;
    var penMs = okPen(penSec) * 1000;

    var baseMin = df === 'hard' ? 14000 : df === 'normal' ? 16000 : 19000;
    var baseMax = df === 'hard' ? 28000 : df === 'normal' ? 36000 : 44000;
    var errProb = df === 'hard' ? 0.16 : df === 'normal' ? 0.30 : 0.44;

    var t1 = Math.floor(baseMin + rnd() * (baseMax - baseMin));
    var out = [];
    if (rnd() < errProb && t1 + penMs + 4500 < lim) {
      var delta = (rnd() < 0.5 ? -1 : 1) * (1 + Math.floor(rnd() * 2));
      var wrong = Math.max(1, total + delta);
      if (wrong === total) wrong = total + 1;
      out.push({ v: wrong, t: t1 });
      var t2 = Math.min(lim - 1500, t1 + penMs + 3500 + Math.floor(rnd() * 8000));
      if (t2 > t1 + penMs) out.push({ v: total, t: t2 });
    } else {
      out.push({ v: total, t: Math.min(lim - 2000, t1) });
    }
    return out;
  }

  var rules = {
    MAXP: MAXP,
    ROUNDS_LIST: ROUNDS_LIST,
    PEN_LIST: PEN_LIST,
    SHAPE_LIST: SHAPE_LIST,
    SHAPE_LAB: SHAPE_LAB,
    DIFF: DIFF,
    AI_NAMES: AI_NAMES,
    mulberry32: mulberry32,
    roundSeed: roundSeed,
    isMaskConnected: isMaskConnected,
    makeMask: makeMask,
    findRects: findRects,
    genPuzzle: genPuzzle,
    newRec: newRec,
    cleanRec: cleanRec,
    evalRoundAttempts: evalRoundAttempts,
    replay: replay,
    aiPlan: aiPlan
  };

  var api = { rules: rules };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SSDRect = api;
  if (typeof document === 'undefined') return;

  /* ---------- UI · 온라인 · AI · 타임어택 상태 ---------- */
  var AWAY_MS = 180000;
  var A = null, iv = null;

  function fresh() {
    return {
      R: null, unsub: null, code: '', role: 'A', pid: '', name: '',
      status: '', made: false, rn: '', ph: '',
      max: 4, diff: 'normal', rounds: 5, shapeMode: 'mix', penSec: 20,
      ok: [], okSeen: [], cache: {}, seen: {}, lost: {}, dim: {}, hostPid: '', left: false,
      epoch: 0, go: -1, seed: 1, seats: [], seatsEp: -1,
      rec: newRec(), rTimes: {}, last: '', saved: '',
      gKey: '', gAt: 0,
      solo: '', ai: [], aiPlans: {},
      input: '', penUntil: 0, lastErr: '',
      revIdx: 0, lastPhase: '', revRound: -1,
      dailyDate: ''
    };
  }
  var RT = fresh();

  function on() { return !!A && A.getMode() === 'rect'; }
  function obj(x) { return x && typeof x === 'object' ? x : {}; }
  function avTag(av, seed, cls) { return A && A.avHtml ? A.avHtml(av, seed, cls || 'xs') : ''; }
  function myAv() { return A && A.myAv ? A.myAv() : 'd01'; }
  function randSeed() {
    if (typeof window !== 'undefined' && typeof window.__rtSeed === 'number') return window.__rtSeed;
    return Math.floor(Math.random() * 899999999) + 100000;
  }
  function roundLimitMs() {
    if (typeof window !== 'undefined' && typeof window.__rtTimeMs === 'number') return window.__rtTimeMs;
    return DIFF[okDiff(RT.diff)].timeMs;
  }
  function fmtSec(ms) { return (Math.max(0, ms) / 1000).toFixed(1) + '초'; }
  function seatList(raw) {
    if (!Array.isArray(raw)) return [];
    var out = [], used = {};
    for (var i = 0; i < raw.length && out.length < MAXP; i++) {
      var x = raw[i];
      if (!x || typeof x.p !== 'string' || !x.p || used[x.p]) continue;
      used[x.p] = 1;
      out.push({ p: x.p.slice(0, 24), n: String(x.n || '선수').slice(0, 8), av: typeof x.av === 'string' ? x.av.slice(0, 6) : '' });
    }
    return out;
  }
  function cleanRTimes(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (k) { if (/^\d+$/.test(k) && raw[k]) out[k] = 1; });
    return out;
  }

  /* ---------- 세션 저장/복구 ---------- */
  function readSession() {
    try { return JSON.parse(sessionStorage.getItem('ssd-rt') || 'null'); } catch (e) { return null; }
  }
  function saveSession() {
    if (RT.solo || RT.role === 'S' || !RT.code) return;
    try {
      var js = JSON.stringify({
        code: RT.code, role: RT.role, pid: RT.pid, name: RT.name,
        made: RT.made, rn: RT.rn, ph: RT.ph,
        max: RT.max, diff: RT.diff, rounds: RT.rounds, shapeMode: RT.shapeMode, penSec: RT.penSec,
        ok: RT.ok, okSeen: RT.okSeen, epoch: RT.epoch, go: RT.go, seed: RT.seed,
        seats: RT.seats, seatsEp: RT.seatsEp, rec: RT.rec, rTimes: RT.rTimes, cache: RT.cache, lost: RT.lost, hostPid: RT.hostPid,
        gKey: RT.gKey, gAt: RT.gAt, penUntil: RT.penUntil
      });
      if (js !== RT.saved) { RT.saved = js; sessionStorage.setItem('ssd-rt', js); }
    } catch (e) {}
  }
  function saveSolo() {
    if (!RT.solo) return;
    try {
      sessionStorage.setItem('ssd-rt-solo', JSON.stringify({
        solo: RT.solo, max: RT.max, diff: RT.diff, rounds: RT.rounds, shapeMode: RT.shapeMode, penSec: RT.penSec,
        seed: RT.seed, name: RT.name, epoch: RT.epoch, seats: RT.seats,
        rec: RT.rec, ai: RT.ai, rTimes: RT.rTimes,
        gKey: RT.gKey, gAt: RT.gAt, penUntil: RT.penUntil, dailyDate: RT.dailyDate
      }));
    } catch (e) {}
  }

  /* ---------- 온라인 동기화 ---------- */
  function inGame() { return RT.go === RT.epoch && RT.seatsEp === RT.epoch && RT.seats.length >= 2; }
  // 네트워크·세션에서 온 기록은 이 모양으로 바꿔 쓴다
  function recIn(r) { var c = cleanRec(r); c.v = +obj(r).v || 0; return c; }
  function lostIn(x) { var o = {}; x = obj(x); Object.keys(x).forEach(function (p) { o[p] = recIn(x[p]); }); return o; }
  function recOf(pid) { if (pid === RT.pid) return RT.rec; var c = RT.cache[pid]; return c && +c.ep === RT.epoch ? recIn(c.rec) : newRec(); }
  function awayFor(pid) { return RT.R ? root.SSDRoom.seats.away(RT, pid) : 0; }
  function isOut(d) { return d.me >= 0 && !!(d.left && d.left[d.me]); }

  function selfPresence() {
    var p = {
      g: 'rect', code: RT.code, role: RT.role, pid: RT.pid, name: RT.name, av: myAv(),
      ep: RT.epoch, rec: RT.rec, left: RT.left
    };
    if (RT.role !== 'S') p.ph = RT.ph;
    if (RT.role === 'A') { p.rn = RT.rn; p.ok = RT.ok; }
    // 게임 중에는 손님도 판 정보를 함께 올려, 방장이 없어도 남은 사람과 관전자가 같은 판을 본다
    if (RT.role === 'A' || (RT.role === 'B' && inGame())) {
      p.max = RT.max; p.diff = RT.diff; p.rounds = RT.rounds; p.sm = RT.shapeMode; p.pen = RT.penSec;
      p.go = RT.go; p.seed = RT.seed; p.seats = RT.seats; p.sep = RT.seatsEp; p.rt = RT.rTimes;
      if (inGame()) p.lost = RT.lost;
    }
    return p;
  }

  function push() {
    if (RT.solo) { saveSolo(); return; }
    if (!RT.R) return;
    var pr = selfPresence();
    var js = JSON.stringify(pr);
    if (js !== RT.last) {
      RT.last = js;
      RT.R.presence(pr).catch(function () { RT.last = ''; });
    }
    saveSession();
  }

  function peersNow() {
    var m = {};
    if (RT.R) RT.R.peers().forEach(function (p) {
      var q = p.presence || {};
      if (p.sameTab || q.g !== 'rect' || q.code !== RT.code || q.role === 'S' || typeof q.pid !== 'string' || !q.pid || q.pid === RT.pid) return;
      if (!m[q.pid] || p.updatedAt > m[q.pid].at) m[q.pid] = { at: p.updatedAt, q: q };
    });
    return Object.keys(m).map(function (id) { return m[id].q; });
  }
  /* 지금 있거나 잠깐 끊긴 사람. 끊긴 사람은 마지막으로 본 상태를 AWAY_MS 동안 남겨 둔다 */
  function peers() {
    var ps = peersNow();
    root.SSDRoom.seats.hear(RT, ps);
    ps.forEach(function (q) {
      var c = RT.cache[q.pid], same = !!c && +c.ep === (+q.ep || 0), n = Object.assign({}, q);
      if (same && (+obj(c.rec).v || 0) > (+obj(q.rec).v || 0)) n.rec = c.rec;
      n.left = !!(q.left || (same && c.left));
      RT.cache[q.pid] = n;
    });
    return Object.keys(RT.cache).filter(function (id) { return !RT.cache[id].left && awayFor(id) < AWAY_MS; })
      .map(function (id) { return Object.assign({}, RT.cache[id], { away: awayFor(id) > 4000 }); });
  }

  /* 방장(관전 화면은 방장이 없으면 게임 중인 선수)이 올린 판 정보를 따른다 */
  function follow(h) {
    var hep = +h.ep || 0;
    if (hep < RT.epoch) return;
    if (hep > RT.epoch) {
      RT.epoch = hep; RT.rec = newRec(); RT.rTimes = {}; RT.lost = {};
      RT.input = ''; RT.penUntil = 0; RT.lastErr = ''; RT.revIdx = 0; RT.revRound = -1;
      RT.gKey = ''; RT.gAt = 0;
    }
    if (inGame()) return;
    RT.max = okMax(h.max); RT.diff = okDiff(h.diff); RT.rounds = okRounds(h.rounds);
    RT.shapeMode = okShape(h.sm); RT.penSec = okPen(h.pen);
    RT.go = typeof h.go === 'number' ? h.go : -1;
    RT.seed = +h.seed || 1; RT.seats = seatList(h.seats);
    RT.seatsEp = typeof h.sep === 'number' ? h.sep : -1;
  }

  function admit() {
    if (RT.solo || RT.role !== 'A' || !RT.R) return;
    if (RT.ok.indexOf(RT.pid) < 0) RT.ok.unshift(RT.pid);
    var ps = peers();
    if (RT.go !== RT.epoch) {
      RT.ok = RT.ok.filter(function (id) { return id === RT.pid || (!(RT.cache[id] && RT.cache[id].left) && awayFor(id) < AWAY_MS); });
      for (var i = 0; i < ps.length; i++) {
        var p = ps[i];
        if (p.away || RT.ok.indexOf(p.pid) >= 0) continue;
        if (RT.ok.length < RT.max && (!RT.ph || p.ph === RT.ph)) RT.ok.push(p.pid);
      }
    }
  }

  function view() {
    if (RT.solo) {
      var recs = [RT.rec];
      for (var ai = 0; ai < RT.ai.length; ai++) recs.push(RT.ai[ai].rec || newRec());
      var ds = replay(RT.seed, RT.seats.length, recs, [], {
        diff: RT.diff, rounds: RT.rounds, shapeMode: RT.shapeMode,
        penSec: RT.penSec, timeMs: roundLimitMs(), rTimes: RT.rTimes
      });
      ds.seats = RT.seats;
      ds.me = 0;
      ds.left = RT.seats.map(function () { return false; });
      ds.away = RT.seats.map(function () { return false; });
      return ds;
    }
    if (!RT.R) return { phase: RT.status || 'connecting', seats: [], me: -1, need: [], score: [], winners: [] };
    var ps = peers(), h = RT.role === 'A' ? selfPresence() : null, best = null;
    if (RT.role !== 'A') {
      ps.forEach(function (q) {
        if (q.role === 'A' && (!RT.hostPid || RT.hostPid === q.pid)) h = q;
        if (Array.isArray(q.seats) && q.seats.length && (!best || (+q.ep || 0) > (+best.ep || 0))) best = q;
      });
      if (h) {
        RT.hostPid = h.pid;
        RT.rn = String(h.rn || RT.rn || '').slice(0, 14);
        if (Array.isArray(h.ok)) RT.okSeen = h.ok.slice();
      }
      if (h || (RT.role === 'S' && best)) follow(h || best);
    }
    if (!h && !inGame()) return { phase: 'wait', seats: [], me: -1, need: [], score: [], winners: [] };
    h = h || {};
    // 시간이 끝난 라운드는 같은 판 선수 누구의 표시든 받아들인다(빠진 사람 것은 제외)
    if (inGame()) ps.forEach(function (q) {
      if (+q.ep === RT.epoch && !RT.lost[q.pid] && root.SSDRoom.seats.at(RT, q.pid) >= 0) Object.assign(RT.rTimes, cleanRTimes(q.rt));
    });

    var byId = {};
    byId[RT.pid] = Object.assign({}, selfPresence(), { away: false });
    ps.forEach(function (p) { byId[p.pid] = p; });

    var okIds = Array.isArray(h.ok) ? h.ok : [];
    var lobbySeats = [];
    okIds.forEach(function (id) {
      var p = byId[id];
      if (p) lobbySeats.push({ p: id, n: String(p.name || '선수').slice(0, 8), av: p.av || '', away: !!p.away });
    });

    if (!inGame()) {
      var inMe = RT.role === 'S' || RT.role === 'A' || okIds.indexOf(RT.pid) >= 0;
      if (RT.role === 'B' && !inMe && (okIds.length >= okMax(h.max) || (h.ph && h.ph !== RT.ph))) {
        return { phase: 'full', pw: !!h.ph && h.ph !== RT.ph, seats: lobbySeats, me: -1, inMe: false, h: h, need: [], score: [], winners: [] };
      }
      return { phase: 'lobby', seats: lobbySeats, me: inMe ? 0 : -1, inMe: inMe, h: h, need: [], score: [], winners: [] };
    }

    var recsOn = [], leftFlags = [], awayFlags = [], meIdx = -1;
    for (var i = 0; i < RT.seats.length; i++) {
      var sp = RT.seats[i].p;
      if (sp === RT.pid && RT.role !== 'S') meIdx = i;
      leftFlags.push(!!RT.lost[sp]);
      awayFlags.push(!!RT.lost[sp] || awayFor(sp) > 4000);
      recsOn.push(cleanRec(RT.lost[sp] || recOf(sp)));
    }

    if (RT.role === 'B' && meIdx < 0) {
      return { phase: 'full', seats: RT.seats, me: -1, inMe: false, h: h, need: [], score: [], winners: [] };
    }

    var opt = {
      diff: RT.diff, rounds: RT.rounds, shapeMode: RT.shapeMode,
      penSec: RT.penSec, timeMs: roundLimitMs(), rTimes: RT.rTimes
    };
    var d = replay(RT.seed, RT.seats.length, recsOn, leftFlags, opt), dl = d.phase !== 'end' && root.SSDRoom.seats.dimmed(RT, leftFlags);
    if (dl) { leftFlags = dl; d = replay(RT.seed, RT.seats.length, recsOn, leftFlags, opt); }
    d.seats = RT.seats;
    d.me = meIdx;
    d.left = leftFlags; d.dim = !!dl;
    d.away = awayFlags;
    d.h = h;
    return d;
  }

  /* ---------- 타이머 & AI 스케줄러 ---------- */
  function syncTimer(d) {
    if (d.phase === 'connecting' || d.phase === 'wait') return d;
    var k = d.phase === 'play' ? ('p:' + RT.epoch + ':' + d.round)
      : d.phase === 'reveal' ? ('r:' + RT.epoch + ':' + d.round) : '';
    if (k !== RT.gKey) {
      RT.gKey = k;
      RT.gAt = k ? Date.now() : 0;
      if (d.phase === 'play') {
        RT.input = '';
        RT.penUntil = 0;
        RT.lastErr = '';
        RT.revIdx = 0;
        RT.revRound = -1;
        RT.revIdx = 0;
      } else if (d.phase === 'reveal') {
        RT.revIdx = 0;
      }
      if (RT.solo) saveSolo(); else saveSession();
    }
    return d;
  }

  function stepLimMs(d) {
    if (d.phase === 'reveal') return REVEAL_MS;
    return roundLimitMs();
  }
  function msLeft(d) {
    d = d || view();
    var lim = stepLimMs(d);
    if (!RT.gAt) return lim;
    return Math.max(0, lim - (Date.now() - RT.gAt));
  }
  function leftFrac(d) {
    d = d || view();
    var lim = stepLimMs(d);
    return lim > 0 ? Math.max(0, Math.min(1, msLeft(d) / lim)) : 1;
  }
  function penMsLeft() {
    return RT.penUntil ? Math.max(0, RT.penUntil - Date.now()) : 0;
  }

  function ensureAiPlans(d) {
    if (RT.solo !== 'ai' || d.phase !== 'play') return;
    var key = RT.epoch + ':' + d.round;
    if (RT.aiPlans[key]) return;
    var plans = [];
    for (var i = 0; i < RT.ai.length; i++) {
      plans.push(aiPlan(RT.seed, d.round, i + 1, RT.diff, d.puzzle.total, RT.penSec, roundLimitMs()));
    }
    RT.aiPlans[key] = plans;
  }

  function aiTick() {
    if (RT.solo !== 'ai') return;
    if (window.SSDUX && SSDUX.isPaused && SSDUX.isPaused()) return;
    var d = view();
    if (d.phase !== 'play' || !RT.gAt) return;
    ensureAiPlans(d);
    var key = RT.epoch + ':' + d.round;
    var plans = RT.aiPlans[key] || [];
    var elapsed = Date.now() - RT.gAt;
    var rk = String(d.round);
    var changed = false;

    for (var i = 0; i < RT.ai.length; i++) {
      var pl = plans[i] || [];
      var ar = RT.ai[i].rec;
      if (!ar.a[rk]) ar.a[rk] = [];
      for (var j = 0; j < pl.length; j++) {
        if (pl[j].t <= elapsed && ar.a[rk].length <= j) {
          ar.a[rk].push({ v: pl[j].v, t: pl[j].t });
          changed = true;
        }
      }
    }
    if (changed) {
      saveSolo();
      commit();
    }
  }

  function startTimer() {
    if (iv) return;
    iv = setInterval(function () {
      if (!on()) return;
      if (window.SSDUX && SSDUX.isPaused && SSDUX.isPaused()) return;
      var d = view();
      if (RT.R && RT.role === 'B' && !inGame()) {
        // 방장이 나갔거나 3분 넘게 안 보이면 방이 없어진 것이다
        var hc = RT.cache[RT.hostPid];
        var bye = !RT.hostPid ? (RT.R.clock() > AWAY_MS ? '방을 찾지 못했어요. 방장이 나갔을 수 있어요' : '')
          : (hc && hc.left) || awayFor(RT.hostPid) > AWAY_MS ? '방장이 나가서 방이 사라졌어요' : '';
        if (bye) { leave().then(function () { A.showList(); A.say(bye, 'bad'); }); return; }
      }
      // 게임 중에 3분 넘게 소식이 없는 사람은 이번 판에서 뺀다
      if (RT.R && RT.role !== 'S' && inGame() && d.phase !== 'end' && root.SSDRoom.seats.expire(RT, AWAY_MS, recOf)) { commit(); return; }
      if (RT.R && inGame() && root.SSDRoom.seats.dim(RT, AWAY_MS)) { commit(); return; }
      if (d.phase === 'play') {
        A.setGauge('rtGauge', leftFrac(d), msLeft(d));
        if (RT.solo === 'ai') aiTick();
        if (RT.penUntil > 0) {
          var pLeft = penMsLeft();
          var pEl = document.getElementById('rtPenBox');
          if (pLeft > 0) {
            if (pEl) {
              var pTxt = document.getElementById('rtPenTxt');
              var pFill = document.getElementById('rtPenFill');
              var msgTxt = '오답 페널티 · ' + Math.ceil(pLeft / 1000) + '초 뒤 재도전 가능';
              if (pTxt) pTxt.textContent = msgTxt;
              else pEl.textContent = msgTxt;
              if (pFill) pFill.style.width = Math.max(0, Math.min(100, (pLeft / (RT.penSec * 1000)) * 100)).toFixed(1) + '%';
              pEl.hidden = false;
            }
          } else {
            RT.penUntil = 0;
            render();
            return;
          }
        }
        if (RT.gAt && msLeft(d) <= 0 && d.me >= 0 && !isOut(d)
          && (RT.solo || RT.role === 'A' || Date.now() - RT.gAt >= stepLimMs(d) + 5000)) {
          RT.rTimes[String(d.round)] = 1;
          push();
          commit();
          return;
        }
      } else if (d.phase === 'reveal') {
        A.setGauge('rtGauge', leftFrac(d), msLeft(d));
        if (!RT.solo && RT.gAt && msLeft(d) <= 0 && d.need.indexOf(d.me) >= 0) {
          act('next');
        }
      }
    }, 200);
  }
  function stopTimer() {
    if (iv) { clearInterval(iv); iv = null; }
  }

  function commit() {
    if (RT.left) return;
    admit();
    // 끝난 판은 누가 나가도 그대로 둔다
    var dv = RT.R && inGame() ? view() : null;
    if (dv && (dv.phase !== 'end' || dv.dim)) root.SSDRoom.seats.learn(RT, peersNow(), recIn);
    var d = syncTimer(view());
    if (d.phase === 'reveal' && RT.lastPhase === 'play') {
      if (window.SSDUX) SSDUX.sfx('turn');
    }
    RT.lastPhase = d.phase;
    push();
    render(d);
  }

  /* ---------- 숫자 격자판 + 정답 네모 오버레이 렌더링 ---------- */
  function renderGrid(puz, hlRect) {
    var R = puz.rows, C = puz.cols;
    var cells = [];
    for (var r = 0; r < R; r++) {
      for (var c = 0; c < C; c++) {
        if (!puz.mask[r][c]) {
          cells.push('<div class="rtcell void" aria-hidden="true"></div>');
        } else {
          var v = puz.grid[r][c];
          var inHl = !!(hlRect && r >= hlRect.r1 && r <= hlRect.r2 && c >= hlRect.c1 && c <= hlRect.c2);
          var cls = 'rtcell' + (v === 0 ? ' zero' : v < 0 ? ' neg' : ' pos') + (inHl ? ' hl' : '');
          var txt = v === 0 ? '<span class="rtz">0</span>' : String(v);
          cells.push('<div class="' + cls + '">' + txt + '</div>');
        }
      }
    }
    var boxOverlay = '';
    if (hlRect) {
      boxOverlay = '<div class="rtov" style="--rc:' + C + ';--rr:' + R + '"><div class="rthlbox" style="grid-area:'
        + (hlRect.r1 + 1) + '/' + (hlRect.c1 + 1) + '/' + (hlRect.r2 + 2) + '/' + (hlRect.c2 + 2) + '"></div></div>';
    }
    return '<div class="rtgrid-wrap">'
      + '<div class="rtgrid" id="rtGrid" style="--rc:' + C + ';--rr:' + R + '">' + cells.join('') + boxOverlay + '</div>'
      + '</div>';
  }

  function rectFormula(puz, rc) {
    var vals = [];
    for (var r = rc.r1; r <= rc.r2; r++) {
      for (var c = rc.c1; c <= rc.c2; c++) {
        vals.push(puz.grid[r][c]);
      }
    }
    return rc.h + '×' + rc.w + ' (' + vals.map(function (v, i) {
      if (i === 0) return String(v);
      return v < 0 ? (' - ' + Math.abs(v)) : (' + ' + v);
    }).join('') + ' = ' + puz.target + ')';
  }

  /* ---------- 화면 렌더링 ---------- */
  function endEntry(d) {
    if (!d || d.phase !== 'end' || !Array.isArray(d.history) || !d.history.length) return null;
    var idx = RT.revRound >= 0 && RT.revRound < d.history.length ? RT.revRound : (d.history.length - 1);
    return d.history[idx];
  }
  function render(d) {
    if (!on()) return;
    d = d || view();
    var esc = A.esc;
    var df = DIFF[okDiff(RT.diff)];
    var modeTxt = RT.solo === 'solo' ? '타임어택' : RT.solo === 'ai' ? 'AI 대전' : (RT.role === 'S' ? '관전' : '온라인');
    var info = '네모 세기 · ' + modeTxt + ' · ' + df.label + '(' + df.rows + '×' + df.cols + ') · 오답 ' + RT.penSec + '초';
    var who = '', board = '', ctrl = '', topG = null;

    if (d.phase === 'noroom') {
      board = '<div class="curtain"><p>지금은 연결할 수 없어요</p><small>인터넷 연결을 확인하고 다시 시도해 주세요.</small></div>';
      ctrl = '<button type="button" class="ghost" data-rt="leave">대기실로</button>';
      A.paint('', board, ctrl, info, false, {}, null);
      A.showResult(null);
      return;
    }
    if (d.phase === 'full') {
      board = '<div class="curtain"><p>' + (d.pw ? '비밀번호가 필요한 방이에요</p><small>목록에서 이 방을 고르면 비밀번호를 넣을 수 있어요. 구경은 비밀번호 없이 할 수 있어요.' : '이 방은 지금 들어갈 수 없어요</p><small>자리가 다 찼거나 게임이 이미 시작됐어요. 관전 화면으로 구경할 수 있어요.') + '</small><button type="button" class="go" data-rt="towatch">관전 화면 보기</button><button type="button" class="ghost" data-rt="leave">대기실로</button></div>';
      A.paint('', board, '', info, false, {}, null);
      A.showResult(null);
      return;
    }
    if (d.phase === 'connecting' || d.phase === 'wait') {
      board = '<div class="curtain"><p>' + (d.phase === 'connecting' ? '방 ' + esc(RT.code) + '에 연결 중…' : '방장을 기다리는 중…') + '</p>' + (d.phase === 'wait' && RT.role === 'B' ? '<small>방장이 다른 앱을 보고 있으면 조금 걸려요. 3분 동안 소식이 없으면 목록으로 돌아가요.</small>' : '') + '</div>';
      ctrl = '<button type="button" class="ghost" data-rt="leave">나가기</button>';
      A.paint('', board, ctrl, info, false, {}, null);
      A.showResult(null);
      return;
    }
    if (d.phase === 'lobby') {
      var n = d.seats.length;
      var plist = '<div class="pl">' + d.seats.map(function (s) {
        return '<span class="pn' + (s.p === RT.pid ? ' me' : '') + (s.away ? ' away' : '') + '">'
          + avTag(s.av, s.n, 'xs') + esc(s.n) + (s.p === (d.h && d.h.pid) ? ' (방장)' : '') + (s.away ? ' · 끊김' : '') + '</span>';
      }).join('') + '</div>';
      var optSummary = df.label + ' (' + df.rows + '×' + df.cols + ') · ' + (SHAPE_LAB[RT.shapeMode] || '랜덤 판') + ' · ' + RT.rounds + '라운드 · 오답 페널티 ' + RT.penSec + '초';
      var startBtn = RT.role === 'A' ? '<button type="button" class="go" data-rt="start"' + (n < 2 ? ' disabled' : '') + '>게임 시작</button>' : '';
      var copyBtn = RT.role === 'A' ? '<button type="button" class="ghost" data-rt="copy">초대 링크 보내기</button>' : '';
      board = '<div class="curtain"><p class="invite">' + (RT.role === 'A' ? '악마들의 계획 · 네모 세기' : '네모 세기 대기실') + '</p>'
        + '<div class="code">' + esc(RT.rn || RT.code) + '</div>'
        + '<small>' + esc(optSummary) + '</small>'
        + plist
        + '<small>' + (RT.role === 'A' ? (n < 2 ? '2명 이상 모이면 시작할 수 있어요 (' + n + '/' + RT.max + '명)' : n + '/' + RT.max + '명이 모였어요. 바로 시작하세요!') : '방장이 시작하면 동시에 숫자판과 타깃 넘버가 공개돼요.') + '</small>'
        + startBtn + copyBtn + '</div>';
      ctrl = '<button type="button" class="ghost" data-rt="leave">대기실로</button>';
      A.paint('', board, ctrl, info, false, {}, null);
      A.showResult(null);
      return;
    }

    if (d.phase !== 'end') RT.revRound = -1;
    var revH = endEntry(d);
    var viewRound = revH ? revH.round : d.round;
    var me = d.me;
    var myEv = me >= 0 && d.evals[me] ? d.evals[me] : null;
    var pLeft = penMsLeft();
    var mySolved = !!(myEv && myEv.solvedAt !== null);
    var puz = revH ? revH.puzzle : d.puzzle;
    var viewEvals = revH ? revH.evals : d.evals;
    var viewPts = revH ? revH.pts : d.pts;
    var viewSolvers = revH ? revH.solvers : (d.solvers || []);
    var rWinSeat = viewSolvers.length ? viewSolvers[0].i : -1;
    var rWinTxt = '';
    if (d.phase !== 'play') {
      if (RT.solo === 'solo') {
        rWinTxt = rWinSeat === 0
          ? ((viewRound + 1) + '라운드 정답 성공! (' + fmtSec(viewSolvers[0].t) + ')')
          : ((viewRound + 1) + '라운드 시간 초과 (정답 ' + puz.total + '개)');
      } else if (rWinSeat >= 0) {
        rWinTxt = (viewRound + 1) + '라운드 · ' + esc(d.seats[rWinSeat].n) + ' 님 승리! (+' + (viewPts[rWinSeat] || 0) + '점 · ' + fmtSec(viewSolvers[0].t) + ')';
      } else {
        rWinTxt = (viewRound + 1) + '라운드 전원 시간 초과 (무승부)';
      }
    }
    if (window.SSDUX && !RT.solo && RT.role !== 'S') {
      var myTurnRt = d.phase === 'play' && me >= 0 && !isOut(d) && !mySolved;
      SSDUX.setTurnAlert(myTurnRt, '네모 세기 · ' + (d.round + 1) + '라운드 시작!', myTurnRt ? ('rt:' + RT.code + ':' + RT.gKey) : '');
    }

    who = '<span>네모 세기 · <b>' + (d.round + 1) + ' / ' + d.rounds + ' 라운드</b> · ' + puz.rows + '×' + puz.cols + '</span>'
      + '<small>' + (d.phase === 'play'
        ? (mySolved ? '정답 제출 완료! (' + fmtSec(myEv.solvedAt) + ')' : '합이 목표와 같은 네모를 세세요 · 오답 시 ' + RT.penSec + '초 잠금')
        : d.phase === 'reveal'
          ? (rWinTxt + ' · 정답 ' + puz.total + '개')
          : '모든 라운드가 끝났어요!') + '</small>';

    if (d.phase === 'play') {
      topG = { id: 'rtGauge', clock: RT.gKey || null, f: leftFrac(d), ms: msLeft(d), label: (d.round + 1) + '라운드 남은 시간' };
    } else if (d.phase === 'reveal' && !RT.solo) {
      topG = { id: 'rtGauge', clock: RT.gKey || null, f: leftFrac(d), ms: msLeft(d), label: '다음 라운드 자동 이동' };
    }

    // 점수판
    var scHtml = '<div class="rtsc">' + d.order.map(function (idx, rank) {
      var s = d.seats[idx];
      var ev = d.evals[idx];
      var badge = '';
      if (d.phase === 'play') {
        badge = ev && ev.solvedAt !== null ? '<em class="ok">✓ ' + fmtSec(ev.solvedAt) + '</em>'
          : ev && ev.wrongs > 0 ? '<em class="bad">오답 ' + ev.wrongs + '</em>'
            : '<em class="wait">계산 중</em>';
      } else {
        var rPt = d.pts && d.pts[idx] ? (' +' + d.pts[idx]) : '';
        badge = ev && ev.solvedAt !== null ? '<em class="ok">' + fmtSec(ev.solvedAt) + rPt + '</em>' : '<em class="wait">미정답</em>';
      }
      if (d.left[idx]) badge = '<em class="wait">나감</em>';
      return '<span class="rtp' + (idx === me ? ' me' : '') + (d.away && d.away[idx] ? ' away' : '') + '">'
        + '<i>' + (d.dropped[idx] ? '-' : rank + 1) + '</i>' + avTag(s.av, s.n, 'xs') + '<span>' + esc(s.n) + '</span>'
        + '<b>' + d.score[idx] + '점</b>' + badge + '</span>';
    }).join('') + '</div>';

    // 좌측: 타깃 넘버 배너 + 숫자 격자판 + (reveal 시) 정답 네모 탐색기
    var hlRect = (d.phase !== 'play' && puz.rects.length)
      ? puz.rects[Math.max(0, Math.min(puz.rects.length - 1, RT.revIdx))]
      : null;

    var revNav = '';
    if (d.phase !== 'play' && puz.rects.length) {
      var curI = Math.max(0, Math.min(puz.rects.length - 1, RT.revIdx));
      revNav = '<div class="rtrevbar">'
        + '<button type="button" class="chip" data-rt="revstep" data-d="-1">◀ 이전</button>'
        + '<span class="rtrev-txt"><b>' + (curI + 1) + ' / ' + puz.rects.length + '</b> · ' + esc(rectFormula(puz, hlRect)) + '</span>'
        + '<button type="button" class="chip" data-rt="revstep" data-d="1">다음 ▶</button>'
        + '</div>';
    }

    var stageHtml = '<div class="rtstage">'
      + '<div class="rttgt"><span>타깃 넘버</span><b>' + puz.target + '</b><small>빈칸은 0 · 한 칸도 포함</small></div>'
      + renderGrid(puz, hlRect)
      + revNav
      + '</div>';

    // 우측: 키패드(play) 또는 정답 요약(reveal/end)
    var rightBody = '';
    if (d.phase === 'play') {
      if (me < 0) {
        rightBody = '<div class="rtcard"><p class="rtttl">관전 중</p><small>선수들이 합이 ' + puz.target + '인 네모를 세고 있어요.</small></div>';
      } else if (isOut(d)) {
        rightBody = '<div class="rtcard"><p class="rtttl">이번 판에서는 빠졌어요</p><small>연결이 3분 넘게 끊겼어요. 남은 판은 구경할 수 있어요.</small></div>';
      } else if (mySolved) {
        var skipBtn = RT.solo === 'ai' ? '<button type="button" class="go" data-rt="skipai">결과 바로 보기 →</button>' : '';
        rightBody = '<div class="rtcard ok">'
          + '<span class="rtbadge">정답!</span>'
          + '<p class="rtans-big">' + puz.total + '개</p>'
          + '<small>풀이 시간 <b>' + fmtSec(myEv.solvedAt) + '</b>' + (myEv.wrongs ? ' · 오답 ' + myEv.wrongs + '회' : ' · 첫 시도 정답!') + '</small>'
          + (RT.solo !== 'solo' ? '<small>다른 선수를 기다리는 중이에요.</small>' : '')
          + skipBtn + '</div>';
      } else {
        var locked = pLeft > 0;
        var penPct = locked ? Math.max(0, Math.min(100, (pLeft / (RT.penSec * 1000)) * 100)) : 0;
        var penBox = '<div class="rtpen" id="rtPenBox"' + (locked ? '' : ' hidden') + '>'
          + '<span id="rtPenTxt">' + (locked ? '오답 페널티 · ' + Math.ceil(pLeft / 1000) + '초 뒤 재도전 가능' : '') + '</span>'
          + '<span class="rtpen-bar"><i id="rtPenFill" style="width:' + penPct.toFixed(1) + '%"></i></span></div>';
        var statusMsg = locked ? '' : RT.lastErr ? '<p class="rterr">' + esc(RT.lastErr) + '</p>' : '<span class="rthint">네모 개수를 입력하고 제출을 누르세요</span>';
        var statusSlot = '<div class="rtstatus">' + penBox + statusMsg + '</div>';
        var dispVal = RT.input ? esc(RT.input) + '<em>개</em>' : '<span class="ph">네모 개수 입력</span>';
        var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'].map(function (k) {
          var lab = k === 'del' ? '⌫' : k === 'ok' ? '제출' : k;
          var cls = 'rtk' + (k === 'ok' ? ' ok' : k === 'del' ? ' del' : '');
          var dis = locked || (k === 'ok' && !RT.input) ? ' disabled' : '';
          return '<button type="button" class="' + cls + '" data-rt="key" data-k="' + k + '"' + dis + '>' + lab + '</button>';
        }).join('');
        rightBody = '<div class="rtcard count-answer">'
          + '<div class="rtdisp' + (locked ? ' locked' : '') + '" id="rtDisp">' + dispVal + '</div>'
          + statusSlot
          + '<div class="rtpad" role="group" aria-label="정답 입력">' + keys + '</div>'
          + '</div>';
      }
    } else {
      var chipsHtml = puz.rects.map(function (rc, idx) {
        return '<button type="button" class="chip' + (idx === RT.revIdx ? ' on' : '') + '" data-rt="revpick" data-i="' + idx + '">#' + (idx + 1) + ' (' + rc.h + '×' + rc.w + ')</button>';
      }).join('');
      var rRows = d.seats.map(function (s, idx) {
        var ev = viewEvals[idx];
        var pt = viewPts && viewPts[idx] ? ('+' + viewPts[idx] + '점') : '0점';
        var st = ev && ev.solvedAt !== null ? ('✓ ' + fmtSec(ev.solvedAt) + (ev.wrongs ? ' (오답 ' + ev.wrongs + ')' : '')) : '시간 초과';
        var isRWin = idx === rWinSeat;
        return '<div class="rtrrow' + (isRWin ? ' win' : '') + (idx === me ? ' me' : '') + '">'
          + '<span>' + (isRWin ? '🏆 ' : '') + avTag(s.av, s.n, 'xs') + ' ' + esc(s.n) + '</span>'
          + '<em>' + st + ' · <b>' + pt + '</b></em></div>';
      }).join('');
      var rWinBanner = '<div class="rtwin ' + (rWinSeat >= 0 ? 'ok' : 'miss') + '"><b>' + (rWinSeat >= 0 ? (RT.solo === 'solo' ? '🎉 ' : '🏆 ') : '⏱️ ') + rWinTxt + '</b></div>';
      var rTabs = '';
      if (d.phase === 'end' && d.history && d.history.length > 1) {
        var curHi = RT.revRound >= 0 && RT.revRound < d.history.length ? RT.revRound : (d.history.length - 1);
        rTabs = '<div class="rtrtabs" role="tablist" aria-label="라운드별 복기">'
          + d.history.map(function (h, hi) {
              return '<button type="button" class="chip' + (hi === curHi ? ' on' : '') + '" data-rt="revr" data-r="' + hi + '" role="tab" aria-selected="' + (hi === curHi) + '">' + (h.round + 1) + 'R</button>';
            }).join('')
          + '</div>';
      }
      var nextBtn = '', iNeed = false;
      if (d.phase === 'reveal') {
        iNeed = me >= 0 && d.need && d.need.indexOf(me) >= 0;
        nextBtn = iNeed
          ? '<button type="button" class="go" data-rt="next">다음 라운드 →</button>'
          : '<small class="rtwait">다른 선수의 확인을 기다리는 중…</small>';
      } else {
        nextBtn = '<button type="button" class="ghost" data-rt="respop">최종 결과 보기</button>';
      }
      rightBody = '<div class="rtcard rev">'
        + rTabs
        + '<span class="rtbadge">' + (viewRound + 1) + 'R 정답 · 타깃 ' + puz.target + '</span>'
        + rWinBanner
        + '<p class="rtans-big">' + puz.total + '개</p>'
        + '<div class="rtchips">' + chipsHtml + '</div>'
        + '<div class="rtrlist">' + rRows + '</div>'
        + '</div><div class="rtacts' + (iNeed ? ' dock' : '') + '">' + nextBtn + '</div>';
    }

    board = '<div class="rtlayout count-game">'
      + '<div class="rtleft">' + stageHtml + '</div>'
      + '<div class="rtright">' + (d.phase === 'play' ? rightBody + scHtml : scHtml + rightBody) + '</div>'
      + '</div>';

    if (d.phase === 'end') {
      ctrl = RT.role === 'S'
        ? '<button type="button" class="ghost" data-rt="leave">대기실로</button>'
        : ((RT.solo || RT.role === 'A' ? '<button type="button" class="go" data-rt="again">한 판 더</button>' : '')
          + '<button type="button" class="ghost" data-rt="respop">결과 보기</button>'
          + '<button type="button" class="ghost" data-rt="leave">대기실로</button>');
    } else {
      ctrl = RT.role === 'S'
        ? '<button type="button" class="ghost" data-rt="leave">관전 나가기</button>'
        : '<button type="button" class="ghost" data-rt="quit">그만하기</button>';
    }

    A.paint(who, board, ctrl, info, false, {}, topG);

    if (d.phase === 'end' && RT.role !== 'S') {
      var isDaily = !!RT.dailyDate;
      var winNames = d.winners.map(function (i) { return d.seats[i].n; }).join(', ');
      var myWin = me >= 0 && d.winners.indexOf(me) >= 0;
      var outcome = RT.solo === 'solo'
        ? (d.correctCnt[0] >= Math.ceil(d.rounds * 0.6) ? 'win' : 'lose')
        : (myWin ? (d.winners.length > 1 ? 'draw' : 'win') : 'lose');
      var ttl = RT.solo === 'solo'
        ? (isDaily
          ? (d.rounds === 1
            ? (outcome === 'win' ? '📅 오늘의 네모 세기 정답 성공!' : '오늘의 네모 세기 실패 (시간 초과)')
            : ((outcome === 'win' ? '📅 오늘의 네모 세기 완료! ' : '오늘의 네모 세기 종료 · ') + d.correctCnt[0] + '/' + d.rounds + ' 정답'))
          : ('타임어택 완료! ' + d.correctCnt[0] + '/' + d.rounds + ' 정답'))
        : (myWin ? (d.winners.length > 1 ? '공동 우승!' : '우승했습니다!') : (winNames ? winNames + ' 님 우승!' : '게임 끝 (모두 나감)'));
      var avgMs = me >= 0 && d.correctCnt[me] > 0 ? Math.round(d.totalMs[me] / d.correctCnt[me]) : 0;
      var sub = df.label + ' (' + df.rows + '×' + df.cols + ') · ' + (d.rounds === 1 ? '단판 (1문제)' : (d.rounds + '라운드'))
        + (avgMs ? (' · 내 평균 ' + fmtSec(avgMs)) : '');
      var listHtml = '<ol>' + d.order.map(function (idx, rk) {
        var s = d.seats[idx];
        var avg = d.correctCnt[idx] ? fmtSec(Math.round(d.totalMs[idx] / d.correctCnt[idx])) : '-';
        return '<li class="' + (idx === me ? 'me' : '') + '"><b>' + (d.dropped[idx] ? '나감' : (rk + 1) + '위') + '</b>'
          + '<span>' + avTag(s.av, s.n, 'xs') + ' ' + esc(s.n) + '</span>'
          + '<em>' + d.score[idx] + '점 · ' + d.correctCnt[idx] + '/' + d.rounds + ' (평균 ' + avg + ')</em></li>';
      }).join('') + '</ol>';
      var emo = d.history.map(function (h) {
        var ev = me >= 0 ? h.evals[me] : null;
        return ev && ev.solvedAt !== null ? '🟨' : '🟥';
      }).join('');
      var shareTag = isDaily
        ? ('오늘의 네모 세기 (' + RT.dailyDate + ' · ' + df.rows + '×' + df.cols + ' · ' + d.rounds + 'R)')
        : ('네모 세기 (' + df.label + ' ' + df.rows + '×' + df.cols + ' · ' + d.rounds + 'R)');
      var share = '악마들의 계획 · ' + shareTag + '\n'
        + emo + ' ' + (me >= 0 ? (d.correctCnt[me] + '/' + d.rounds + ' 정답' + (avgMs ? ' · 평균 ' + fmtSec(avgMs) : '')) : winNames + ' 우승');
      var acts = [];
      if (RT.solo || RT.role === 'A') acts.push({ label: RT.solo && isDaily ? '일반 타임어택 한 판 더' : '한 판 더 (같은 설정)', cls: 'go', onClick: function () { act('again'); } });
      if (RT.solo) acts.push({ label: '옵션 변경', cls: 'new', onClick: function () { A.openMake({ kind: 'rect', rtMode: RT.solo }); } });
      acts.push({ label: '대기실로 이동', cls: 'ghost', onClick: function () { act('leave'); } });
      A.showResult({
        key: 'rt-' + (RT.solo || RT.code) + '-' + RT.epoch + '-' + RT.seed,
        title: ttl, sub: sub, list: listHtml, shareText: share,
        stat: me >= 0 ? { game: 'rect', outcome: outcome, diff: RT.solo === 'ai' ? RT.diff : '', daily: isDaily, dailyDate: RT.dailyDate, dailyNote: d.correctCnt[me] + '/' + d.rounds + (avgMs ? ' · ' + fmtSec(avgMs) : '') } : null,
        actions: acts
      });
    } else {
      A.showResult(null);
    }
  }

  /* ---------- 입력 처리 ---------- */
  function submitAnswer() {
    var d = view();
    if (d.phase !== 'play' || d.me < 0 || isOut(d)) return;
    if (penMsLeft() > 0) {
      A.say('오답 페널티가 끝난 뒤 다시 입력해 주세요', 'bad');
      return;
    }
    var val = parseInt(RT.input, 10);
    if (!isFinite(val) || val < 0) {
      A.say('네모 개수를 입력해 주세요', 'bad');
      return;
    }
    var rk = String(d.round);
    var elapsed = RT.gAt ? Math.max(100, Date.now() - RT.gAt) : 1000;
    if (!RT.rec.a[rk]) RT.rec.a[rk] = [];
    RT.rec.a[rk].push({ v: val, t: elapsed });
    RT.rec.v++;
    RT.input = '';

    if (val === d.puzzle.total) {
      RT.penUntil = 0;
      RT.lastErr = '';
      if (window.SSDUX) SSDUX.sfx('win');
      A.say('정답입니다! (' + val + '개 · ' + fmtSec(elapsed) + ')', 'win');
    } else {
      RT.penUntil = Date.now() + RT.penSec * 1000;
      RT.lastErr = val + '개는 오답입니다! ' + RT.penSec + '초 페널티 적용';
      if (window.SSDUX) SSDUX.sfx('lose');
      A.say('');
    }
    commit();
  }

  function act(a, ds) {
    ds = ds || {};
    if (!on()) return;
    if (window.SSDUX && SSDUX.isPaused && SSDUX.isPaused()) return;
    var d = view();

    if (a === 'leave') { leave().then(function () { A.showList(); }); return; }
    if (a === 'towatch') { start('S', RT.code); return; }
    if (a === 'quit') {
      if (RT.role === 'S') { leave().then(function () { A.showList(); }); return; }
      A.confirmNav('게임을 그만할까요?', '지금 나가면 진행 중인 네모 세기 라운드가 종료돼요.', '대기실로', function () {
        leave().then(function () { A.showList(); });
      });
      return;
    }
    if (a === 'respop') { A.reopenResult(); return; }
    if (a === 'copy') { SSDUX.inviteFriend('네모 세기', location.href.split('#')[0] + '#s-' + RT.code + (RT.ph ? '-' + RT.ph : ''), A.say); return; }
    if (a === 'start' && !RT.solo && RT.role === 'A' && d.phase === 'lobby' && d.seats.length >= 2) {
      RT.seed = randSeed();
      RT.seats = d.seats.map(function (s) { return { p: s.p, n: s.n, av: s.av || '' }; });
      RT.seatsEp = RT.epoch;
      RT.go = RT.epoch;
      RT.lost = {};
      RT.rec = newRec();
      RT.rTimes = {};
      RT.gKey = '';
      RT.gAt = 0;
      if (window.SSDUX) SSDUX.sfx('turn');
      commit();
      return;
    }
    if (a === 'again') {
      if (RT.solo) {
        startSolo(RT.solo, { max: RT.max, diff: RT.diff, rounds: RT.rounds, shapeMode: RT.shapeMode, penSec: RT.penSec });
      } else if (RT.role === 'A') {
        // 지금 방에 있는 사람은 지난 판에서 빠졌거나 중간에 들어왔어도 다음 판에 모두 함께한다
        RT.epoch++;
        RT.lost = {};
        RT.ok = (d.seats || []).map(function (s) { return s.p; }).filter(function (id) { return id === RT.pid || awayFor(id) <= 4000; });
        admit();
        var activeSeats = view().seats.filter(function (s) { return !s.away; }).map(function (s) { return { p: s.p, n: s.n, av: s.av }; });
        RT.seed = randSeed();
        RT.rec = newRec();
        RT.rTimes = {};
        RT.gKey = '';
        RT.gAt = 0;
        RT.input = '';
        RT.penUntil = 0;
        RT.lastErr = '';
        RT.revIdx = 0;
        RT.revRound = -1;
        if (activeSeats.length >= 2) {
          RT.seats = activeSeats;
          RT.seatsEp = RT.epoch;
          RT.go = RT.epoch;
        } else {
          RT.seats = [];
          RT.ok = [RT.pid];
          RT.seatsEp = -1;
          RT.go = -1;
          A.say('남은 참가자가 부족해 대기실로 돌아왔어요');
        }
        commit();
      }
      return;
    }
    if (a === 'key' && d.phase === 'play' && d.me >= 0 && !isOut(d)) {
      if (penMsLeft() > 0) return;
      var k = ds.k;
      if (k === 'del') { RT.input = RT.input.slice(0, -1); if (window.SSDUX) SSDUX.sfx('tap'); render(d); }
      else if (k === 'ok') { submitAnswer(); }
      else if (/^\d$/.test(k) && RT.input.length < 3) {
        if (RT.input === '0') RT.input = k;
        else RT.input += k;
        if (window.SSDUX) SSDUX.sfx('tap');
        render(d);
      }
      return;
    }
    if (a === 'skipai' && RT.solo === 'ai' && d.phase === 'play') {
      ensureAiPlans(d);
      var key = RT.epoch + ':' + d.round;
      var plans = RT.aiPlans[key] || [];
      var rk = String(d.round);
      for (var i = 0; i < RT.ai.length; i++) {
        RT.ai[i].rec.a[rk] = (plans[i] || []).slice();
      }
      RT.rTimes[rk] = 1;
      saveSolo();
      commit();
      return;
    }
    if (a === 'next' && d.phase === 'reveal' && d.need.indexOf(d.me) >= 0) {
      RT.rec.n[String(d.round)] = 1;
      RT.rec.v++;
      if (RT.solo === 'ai') {
        for (var ai = 0; ai < RT.ai.length; ai++) RT.ai[ai].rec.n[String(d.round)] = 1;
      }
      if (window.SSDUX) SSDUX.sfx('tap');
      commit();
      return;
    }
    if (a === 'revr' && d.phase === 'end' && d.history && d.history.length) {
      RT.revRound = Math.max(0, Math.min(d.history.length - 1, +ds.r || 0));
      RT.revIdx = 0;
      if (window.SSDUX) SSDUX.sfx('tap');
      render(d);
      return;
    }
    if (a === 'revstep' && d.phase !== 'play') {
      var revPuz1 = (endEntry(d) || d).puzzle;
      if (!revPuz1 || !revPuz1.rects.length) return;
      var len = revPuz1.rects.length;
      RT.revIdx = (RT.revIdx + (+ds.d || 0) + len) % len;
      if (window.SSDUX) SSDUX.sfx('tap');
      render(d);
      return;
    }
    if (a === 'revpick' && d.phase !== 'play') {
      var revPuz2 = (endEntry(d) || d).puzzle;
      if (!revPuz2 || !revPuz2.rects.length) return;
      var idx = Math.max(0, Math.min(revPuz2.rects.length - 1, +ds.i || 0));
      RT.revIdx = idx;
      if (window.SSDUX) SSDUX.sfx('tap');
      render(d);
      return;
    }
  }

  document.addEventListener('click', function (e) {
    if (!on()) return;
    var b = e.target && e.target.closest ? e.target.closest('[data-rt]') : null;
    if (!b || b.disabled) return;
    act(b.dataset.rt, b.dataset);
  });

  document.addEventListener('keydown', function (e) {
    if (!on()) return;
    if (window.SSDUX && SSDUX.isPaused && SSDUX.isPaused()) return;
    var pop = document.getElementById('bdPop');
    if (pop && !pop.hidden) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var d = view();
    if (d.phase === 'play' && d.me >= 0 && penMsLeft() <= 0) {
      if (/^[0-9]$/.test(e.key)) { e.preventDefault(); act('key', { k: e.key }); }
      else if (e.key === 'Backspace') { e.preventDefault(); act('key', { k: 'del' }); }
      else if (e.key === 'Enter') {
        if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
        e.preventDefault(); act('key', { k: 'ok' });
      }
    } else if (d.phase === 'reveal' || d.phase === 'end') {
      var rpop = document.getElementById('resPop');
      if (rpop && !rpop.hidden) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); act('revstep', { d: -1 }); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); act('revstep', { d: 1 }); }
      else if (e.key === 'Enter' && d.phase === 'reveal') {
        if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
        if (d.me >= 0 && d.need && d.need.indexOf(d.me) >= 0) { e.preventDefault(); act('next'); }
      }
    }
  });

  /* ---------- 시작 · 종료 · 부트 ---------- */
  async function start(role, code, opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (RT.R || RT.status || RT.solo) await leave();
    RT = fresh();
    RT.role = role;
    RT.code = code;
    RT.made = !!opt.made;
    RT.rn = String(opt.rn || '').slice(0, 14);
    RT.ph = String(opt.ph || '').slice(0, 12);
    RT.max = okMax(opt.max || 4);
    RT.diff = okDiff(opt.diff);
    RT.rounds = okRounds(opt.rounds);
    RT.shapeMode = okShape(opt.shapeMode);
    RT.penSec = okPen(opt.penSec);
    RT.pid = A.newCode() + A.newCode() + A.newCode();
    RT.name = (A.myName() || '선수').slice(0, 8);

    if (opt.restore) {
      var s = opt.restore;
      RT.pid = typeof s.pid === 'string' && s.pid ? s.pid : RT.pid;
      RT.name = typeof s.name === 'string' && s.name ? s.name.slice(0, 8) : RT.name;
      RT.made = !!s.made; RT.rn = String(s.rn || '').slice(0, 14); RT.ph = String(s.ph || '').slice(0, 12);
      RT.max = okMax(s.max); RT.diff = okDiff(s.diff); RT.rounds = okRounds(s.rounds);
      RT.shapeMode = okShape(s.shapeMode); RT.penSec = okPen(s.penSec);
      RT.ok = Array.isArray(s.ok) ? s.ok.slice(0, MAXP) : [];
      RT.okSeen = Array.isArray(s.okSeen) ? s.okSeen.slice(0, MAXP) : [];
      RT.epoch = +s.epoch || 0; RT.go = typeof s.go === 'number' ? s.go : -1;
      RT.seed = +s.seed || 1; RT.seats = seatList(s.seats); RT.seatsEp = typeof s.seatsEp === 'number' ? s.seatsEp : -1;
      var cr = cleanRec(obj(s.rec)); RT.rec = { v: +(s.rec && s.rec.v) || 0, a: cr.a, n: cr.n };
      RT.rTimes = cleanRTimes(s.rTimes);
      RT.cache = obj(s.cache); RT.lost = lostIn(s.lost); RT.hostPid = typeof s.hostPid === 'string' ? s.hostPid : '';
      RT.gKey = typeof s.gKey === 'string' ? s.gKey : ''; RT.gAt = +s.gAt || 0;
      RT.penUntil = +s.penUntil || 0;
    }

    A.setMode('rect');
    var b = document.body.classList;
    b.remove('home', 'race', 'ctl', 'link', 'word', 'poker', 'wall', 'omok', 'cube');
    b.toggle('watch', role === 'S');
    b.add('rect');
    if (!(role === 'A' && RT.made)) {
      try { history.replaceState(null, '', '#' + (role === 'S' ? 't-' : 's-') + code); } catch (e) {}
    }

    RT.status = 'connecting';
    render();
    var room = await A.getRoom();
    if (!room) { RT.status = 'noroom'; render(); return; }
    var R = null;
    try { R = await room.join('ssd-rt-' + code); } catch (e) { RT.status = 'noroom'; render(); return; }
    if (!on() || RT.code !== code || RT.status !== 'connecting') { try { R.leave(); } catch (e) {} return; }
    RT.R = R; RT.status = ''; RT.last = '';
    if (role === 'A' && RT.ok.indexOf(RT.pid) < 0) RT.ok.unshift(RT.pid);
    RT.unsub = R.onPeers(commit, function () { RT.status = 'noroom'; RT.R = null; render(); });
    startTimer();
    commit();
  }

  async function startSolo(kind, cfg) {
    if (kind && typeof kind === 'object') { cfg = kind; kind = cfg.solo || 'ai'; }
    cfg = cfg || {};
    var soloKind = kind === 'solo' ? 'solo' : 'ai';
    await A.leaveOthers();
    if (RT.R || RT.status || RT.solo) await leave();
    RT = fresh();
    RT.solo = soloKind;
    RT.role = 'A';
    RT.name = (A.myName() || '나').slice(0, 8);
    RT.max = okMax(cfg.max || (soloKind === 'solo' ? 1 : 2), soloKind);
    RT.diff = okDiff(cfg.diff);
    RT.rounds = okRounds(cfg.rounds);
    RT.shapeMode = okShape(cfg.shapeMode);
    RT.penSec = okPen(cfg.penSec);
    RT.seed = typeof cfg.dailySeed === 'number' ? cfg.dailySeed : randSeed();
    RT.dailyDate = typeof cfg.dailyDate === 'string' ? cfg.dailyDate : '';
    RT.epoch = 0; RT.go = 0; RT.seatsEp = 0;
    RT.seats = [{ p: 'me', n: RT.name, av: myAv() }];
    RT.ai = [];
    if (soloKind === 'ai') {
      for (var i = 1; i < RT.max; i++) {
        RT.seats.push({ p: 'ai' + i, n: AI_NAMES[i - 1] || ('AI ' + i), av: AI_AVS[i - 1] || 'd07' });
        RT.ai.push({ rec: newRec() });
      }
    }
    A.setMode('rect');
    var b = document.body.classList;
    b.remove('home', 'race', 'ctl', 'link', 'word', 'poker', 'wall', 'omok', 'cube', 'watch');
    b.add('rect');
    startTimer();
    commit();
    A.say(RT.dailyDate
      ? ('📅 ' + RT.dailyDate + ' 오늘의 네모 세기 (' + DIFF[RT.diff].rows + '×' + DIFF[RT.diff].cols + ' · ' + RT.rounds + '라운드)!')
      : (soloKind === 'solo' ? '네모 세기 타임어택을 시작합니다!' : '네모 세기 AI 대전을 시작합니다!'));
  }

  async function leave() {
    stopTimer();
    if (RT.R && RT.role !== 'S' && !RT.solo) {
      RT.left = true;
      push();
      await new Promise(function (r) { setTimeout(r, 250); });
    }
    try { if (RT.unsub) RT.unsub(); } catch (e) {}
    try { if (RT.R && RT.R.leave) await RT.R.leave(); } catch (e) {}
    RT = fresh();
    if (typeof document !== 'undefined' && document.body && document.body.classList) {
      document.body.classList.remove('rect', 'watch');
    }
    try { sessionStorage.removeItem('ssd-rt'); sessionStorage.removeItem('ssd-rt-solo'); } catch (e) {}
    if (typeof location !== 'undefined' && location.hash && /^#[st]-/.test(location.hash)) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    }
  }

  /* ---------- 스타일 (모바일 · 태블릿 768px · PC 1080px 3단계 반응형) ---------- */
  var CSS = 'body.rect .pad,body.rect .set{display:none}'
    + 'body.rect .who{min-height:52px;display:flex;flex-direction:column;justify-content:center}'
    + '.rtlayout{display:flex;flex-direction:column;gap:10px;width:100%}'
    + '.rtleft,.rtright{display:grid;gap:10px;align-content:start;width:100%}'
    + '.rtsc{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}'
    + '.rtp{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border:1px solid var(--line);border-radius:18px;background:var(--panel2);font-size:13px;color:var(--ink)}'
    + '.rtp i{font-style:normal;color:var(--sub);font-weight:800;font-size:11.5px}'
    + '.rtp b{color:var(--gold2);font:900 14px/1 var(--serif)}'
    + '.rtp em{font-style:normal;font-size:11px;padding:1px 6px;border-radius:10px;font-weight:700}'
    + '.rtp em.ok{background:#123c2d;color:#7fe0b3}.rtp em.bad{background:#47181d;color:#ff8f99}.rtp em.wait{background:rgba(255,255,255,.06);color:var(--sub)}'
    + '.rtp.me{border-color:var(--gold)}.rtp.away{opacity:.5}'
    + '.rtstage{display:grid;gap:10px;justify-items:center;padding:12px;border:.5px solid var(--line);border-radius:16px;background:radial-gradient(circle at 50% 25%,rgba(10,132,255,.10),#121215 76%)}'
    + '.rttgt{display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;width:100%;padding:8px 12px;border:.5px solid rgba(10,132,255,.5);border-radius:12px;background:rgba(10,132,255,.14)}'
    + '.rttgt span{font-size:12px;font-weight:700;color:var(--sub);letter-spacing:0}'
    + '.rttgt b{font:800 28px/1 var(--font);color:#fff;min-width:34px;text-align:center;font-variant-numeric:tabular-nums}'
    + '.rttgt small{font-size:11.5px;color:var(--sub)}'
    + '.rtgrid-wrap{width:100%;max-width:420px;display:flex;justify-content:center}'
    + '.rtgrid{position:relative;display:grid;width:100%;grid-template-columns:repeat(var(--rc,5),minmax(0,1fr));gap:6px;padding:6px}'
    + '.rtcell{aspect-ratio:1/1;border-radius:10px;display:flex;align-items:center;justify-content:center;font:700 clamp(20px,5.2vw,30px)/1 var(--font);font-variant-numeric:tabular-nums;border:1px solid rgba(255,255,255,.12);background:#242428;color:var(--ink);user-select:none;transition:background .15s,border-color .15s}'
    + '.rtcell.pos{color:#fff}'
    + '.rtcell.neg{color:#ff8a82;border-color:rgba(255,69,58,.48);background:rgba(255,69,58,.14)}'
    + '.rtcell.zero{background:#18181b;border-style:dashed;border-color:rgba(255,255,255,.14)}'
    + '.rtcell .rtz{font-size:12px;font-family:sans-serif;font-weight:700;color:rgba(255,255,255,.22)}'
    + '.rtcell.void{background:transparent;border:0;box-shadow:none;pointer-events:none}'
    + '.rtcell.hl{border-color:#7ef2c2;background:linear-gradient(160deg,#1c4d3c,#113226);color:#e9fff6}'
    + '.rtov{position:absolute;inset:6px;display:grid;grid-template-columns:repeat(var(--rc,5),minmax(0,1fr));grid-template-rows:repeat(var(--rr,5),minmax(0,1fr));gap:6px;pointer-events:none;z-index:4}'
    + '.rthlbox{box-sizing:border-box;border:3px solid #7ef2c2;border-radius:10px;box-shadow:0 0 18px rgba(126,242,194,.45),inset 0 0 12px rgba(126,242,194,.18)}'
    + '.rtrevbar,.rtrtabs{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;width:100%}'
    + '.rtrev-txt{font-size:13px;color:var(--ink)}.rtrev-txt b{color:var(--gold2)}'
    + '.rtcard{display:grid;gap:10px;padding:14px;border:.5px solid var(--line);border-radius:16px;background:var(--panel2);text-align:center}'
    + '.rtcard.ok{border-color:var(--g)}.rtcard.rev{border-color:var(--accent)}'
    + '.rtbadge{display:inline-block;margin:0 auto;padding:3px 11px;border-radius:999px;background:rgba(10,132,255,.18);color:var(--accent-text);font-size:12px;font-weight:700}'
    + '.rtcard.ok .rtbadge{background:rgba(48,209,88,.18);color:#6be088}'
    + '.rtans-big{margin:0;font:800 34px/1.1 var(--font);color:#fff;font-variant-numeric:tabular-nums}'
    + '.rtchips{display:flex;flex-wrap:wrap;gap:5px;justify-content:center;max-height:112px;overflow-y:auto}'
    + '.rtdisp{min-height:54px;display:flex;align-items:center;justify-content:center;gap:4px;border:1px solid rgba(10,132,255,.55);border-radius:12px;background:#141416;font:800 30px/1 var(--font);color:#fff;letter-spacing:0;font-variant-numeric:tabular-nums}'
    + '.rtdisp.locked{border-color:var(--r);animation:rtshake .32s ease-out}'
    + '@keyframes rtshake{0%,100%{transform:translateX(0)}25%{transform:translateX(-5px)}50%{transform:translateX(5px)}75%{transform:translateX(-3px)}}'
    + '.rtdisp em{font-style:normal;font-size:16px;color:var(--sub);margin-left:2px}.rtdisp .ph{font:600 15px/1 var(--font);color:var(--sub)}'
    + '.rtstatus{min-height:44px;height:44px;display:flex;align-items:center;justify-content:center}'
    + '.rthint{font-size:12.5px;color:var(--sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.rtpen{width:100%;display:grid;gap:4px;padding:5px 10px;border-radius:10px;background:rgba(255,69,58,.16);border:.5px solid rgba(255,69,58,.5);color:#ff9b93;font-size:12.5px;font-weight:700}'
    + '.rtpen-bar{display:block;height:5px;border-radius:99px;background:rgba(255,255,255,.14);overflow:hidden}'
    + '.rtpen-bar i{display:block;height:100%;background:#ff6961;transition:width .12s linear}'
    + '.rterr{margin:0;color:#ff6961;font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.rtpad{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;touch-action:manipulation}'
    + '.rtk{min-height:48px;border:.5px solid rgba(255,255,255,.1);border-radius:12px;background:#242426;color:var(--ink);font:700 20px/1 var(--font);font-variant-numeric:tabular-nums;cursor:pointer;transition:border-color .12s,background-color .12s}'
    + '.rtk:hover:not(:disabled){border-color:var(--accent);background:#2c2c2e}.rtk:active:not(:disabled){background:#3a3a3e}.rtk:disabled{opacity:.4;cursor:not-allowed}'
    + '.rtk.del{font-size:17px;color:var(--sub)}.rtk.ok{background:var(--accent-fill);border-color:var(--accent);color:#fff;font-family:var(--font);font-size:16px;font-weight:700}'
    + '.rtrlist{display:grid;gap:5px;text-align:left}'
    + '.rtwin{padding:8px 10px;border-radius:10px;font-size:13.5px;border:.5px solid rgba(10,132,255,.5);background:rgba(10,132,255,.15);color:#fff}'
    + '.rtwin.miss{border-color:rgba(255,69,58,.45);background:rgba(255,69,58,.14);color:#ff9b93}'
    + '.rtrrow{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:rgba(255,255,255,.04);border:.5px solid var(--line);font-size:13px}'
    + '.rtrrow.win{border-color:var(--accent);background:rgba(10,132,255,.14)}.rtrrow.me{border-color:var(--accent)}.rtrrow span{display:inline-flex;align-items:center;gap:5px;font-weight:700}.rtrrow em{font-style:normal;color:var(--sub);font-size:12px}.rtrrow b{color:var(--accent-text)}'
    + '.rtacts{display:flex;justify-content:center;gap:8px;flex-wrap:wrap}.rtwait{color:var(--sub);font-size:12.5px}'
    + '@media (max-width:767px){'
    // 다음 라운드 단추는 긴 결과 아래에 묻히지 않게 화면 아래에 띄운다
    + '.rtright{display:contents}.rtacts.dock{position:sticky;bottom:calc(10px + env(safe-area-inset-bottom));z-index:20;pointer-events:none}.rtacts.dock .go{pointer-events:auto;box-shadow:0 8px 26px rgba(0,0,0,.7)}'
    + 'body:has(.ux-rbar:not([hidden])) .rtacts.dock{bottom:calc(52px + env(safe-area-inset-bottom))}'
    + 'body.rect .who{min-height:40px;font-size:14px;margin-bottom:4px}'
    + '.rtstage{padding:8px;gap:6px}.rttgt{padding:6px 8px;gap:6px}.rttgt b{font-size:22px}.rtgrid-wrap{max-width:320px}.rtgrid{gap:4px;padding:4px}.rtov{inset:4px;gap:4px}'
    + '.rtcell{border-radius:7px;font-size:clamp(16px,4.8vw,22px)}'
    + '.rtcard{padding:10px;gap:7px}.rtstatus{min-height:36px;height:36px}.rthint,.rterr,.rtpen{font-size:12px}.rtdisp{min-height:44px;font-size:24px}.rtpad{gap:6px}.rtk{min-height:42px;font-size:18px}'
    + '}'
    + '@media (min-width:768px){'
    + 'body.rect .wrap{max-width:980px}body.rect .box{padding:12px 14px 10px}'
    + '.rtlayout{display:grid;grid-template-columns:minmax(0,1.15fr) 330px;gap:14px;align-items:start}'
    + '.rtgrid-wrap{max-width:min(410px,calc(100dvh - 280px))}'
    + '}'
    + '@media (min-width:1080px){'
    + 'body.rect .wrap{max-width:1180px}body.rect .box{padding:14px 18px 12px}'
    + '.rtlayout{grid-template-columns:minmax(0,1.22fr) 390px;gap:20px}'
    + '.rtgrid-wrap{max-width:min(470px,calc(100dvh - 265px))}'
    + '}';

  /* ---------- 공개 API ---------- */
  api.init = function (h) {
    A = h;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
  };
  api.start = start;
  api.startSolo = startSolo;
  api.leave = leave;
  api.render = render;
  api.active = function () { return !!(RT.R || RT.status || RT.solo); };
  api.info = function () {
    if (!on() || RT.solo || !RT.R || RT.role !== 'A' || !RT.made) return null;
    return {
      g: 'room', code: RT.code, kind: 'rect', rn: RT.rn, host: RT.name,
      n: RT.ok.length, max: RT.max, L: RT.rounds, lv: RT.penSec,
      sh: RT.diff + ':' + RT.shapeMode, lim: 0, ph: RT.ph || '',
      st: RT.go === RT.epoch ? 'play' : 'wait'
    };
  };
  api.fromHash = function () {
    var m = /^#([st])-([a-z0-9]{4,8})(?:-([a-z0-9]{1,12}))?$/.exec(location.hash || '');
    if (!m || !A) return false;
    var watch = m[1] === 't', code = m[2];
    if (on() && RT.code === code && (RT.role === 'S') === watch && (RT.R || RT.status === 'connecting')) return true;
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
    try { ss = JSON.parse(sessionStorage.getItem('ssd-rt-solo') || 'null'); } catch (e) {}
    if (!ss || (ss.solo !== 'ai' && ss.solo !== 'solo') || !Array.isArray(ss.seats) || ss.seats.length < 1) return false;
    RT = fresh();
    RT.solo = ss.solo; RT.role = 'A';
    RT.name = typeof ss.name === 'string' ? ss.name.slice(0, 8) : (A.myName() || '나');
    RT.max = okMax(ss.max || ss.seats.length, RT.solo);
    RT.diff = okDiff(ss.diff); RT.rounds = okRounds(ss.rounds);
    RT.shapeMode = okShape(ss.shapeMode); RT.penSec = okPen(ss.penSec);
    RT.seed = +ss.seed || 1; RT.epoch = +ss.epoch || 0; RT.go = RT.epoch; RT.seatsEp = RT.epoch;
    RT.seats = seatList(ss.seats);
    var cr = cleanRec(obj(ss.rec)); RT.rec = { v: +(ss.rec && ss.rec.v) || 0, a: cr.a, n: cr.n };
    RT.ai = Array.isArray(ss.ai) ? ss.ai.map(function (x) { var c = cleanRec(obj(x && x.rec)); return { rec: { v: 0, a: c.a, n: c.n } }; }) : [];
    RT.rTimes = cleanRTimes(ss.rTimes);
    RT.gKey = typeof ss.gKey === 'string' ? ss.gKey : ''; RT.gAt = +ss.gAt || 0;
    RT.penUntil = +ss.penUntil || 0;
    RT.dailyDate = typeof ss.dailyDate === 'string' ? ss.dailyDate : '';
    A.setMode('rect');
    var b = document.body.classList;
    b.remove('home', 'race', 'ctl', 'link', 'word', 'poker', 'wall', 'omok', 'cube', 'watch');
    b.add('rect');
    startTimer();
    commit();
    A.say(RT.dailyDate ? (RT.dailyDate + ' 오늘의 네모 세기를 이어서 풀어요') : '이전 네모 세기 진행 상태로 돌아왔어요');
    return true;
  };
  api.peek = function () {
    var d = view();
    return {
      phase: d.phase, round: d.round, rounds: d.rounds, me: d.me,
      target: d.puzzle ? d.puzzle.target : 0,
      total: d.puzzle ? d.puzzle.total : 0,
      rects: d.puzzle ? d.puzzle.rects.slice() : [],
      score: d.score ? d.score.slice() : [],
      n: d.seats ? d.seats.length : 0, role: RT.role,
      input: RT.input, penLeft: penMsLeft(), revIdx: RT.revIdx, revRound: RT.revRound,
      winners: d.winners ? d.winners.slice() : []
    };
  };
  api.pauseInfo = function () {
    if (!on()) return null;
    var d = view();
    if (d.phase !== 'play' && d.phase !== 'reveal') return null;
    if (RT.solo) return { gk: 'rect:' + RT.solo + ':' + RT.seed + ':' + RT.epoch, canPause: true, isSpec: false, pid: 'local', name: RT.name || '나' };
    if (!RT.R) return null;
    var isSpec = RT.role === 'S' || d.me < 0;
    return { gk: 'rect:on:' + RT.code + ':' + RT.epoch, canPause: !isSpec, isSpec: isSpec, pid: RT.pid, name: RT.name || RT.role };
  };
  api.shiftTime = function (dt) {
    if (!dt || dt <= 0) return;
    if (RT.gAt) RT.gAt += dt;
    if (RT.penUntil) RT.penUntil += dt;
    if (RT.solo) saveSolo(); else push();
  };
})(typeof window !== 'undefined' ? window : globalThis);
