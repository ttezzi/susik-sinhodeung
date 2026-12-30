/* 포인트 오목(Point Gomoku): 15×15 오목판에서 라운드마다 출제자가 한 줄 3칸을 고르고,
   두 플레이어가 보유 포인트(기본 10pt + 직전 잔여 절반 이월)를 비밀로 나누어 배팅해
   더 많이 건 칸에 내 돌을 놓아 정확히 5목을 먼저 완성하는 2인 심리 전략 게임.
   - 앞부분 rules 는 화면 없이 도는 순수 함수다(tests/omok-rules.js 가 node 로 검사한다)
   - 동점 시 그 라운드에 점을 고르지 않은(비출제) 플레이어의 돌이 놓인다
   - 정확히 5목만 승리 인정(6목 이상 장목은 오목으로 인정하지 않음)
   - 온라인 배팅은 커밋 해시(c)를 먼저 교환한 뒤, 양쪽 커밋 완료 시에만 실제 배팅(b)·솔트(s)를 공개한다
   - 온라인(2인 + 관전)과 혼자하기(AI 대전, 쉬움/보통/어려움)를 모두 지원한다 */
(function (root) {
  'use strict';
  var N = 15, BASE_PT = 10, MAXP = 2;
  var COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'];
  var DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
  var STARS = [[3, 3], [3, 11], [7, 7], [11, 3], [11, 11]];
  var STAR_SET = {};
  for (var _si = 0; _si < STARS.length; _si++) STAR_SET[STARS[_si][0] * N + STARS[_si][1]] = 1;

  /* ---------- 결정론 난수 · 해시 · 좌표 유틸 ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function inBounds(r, c) { return r >= 0 && r < N && c >= 0 && c < N; }
  function cellKey(r, c) { return r * N + c; }
  function coordLabel(r, c) { return COLS[c] + (r + 1); }
  // 확대창 가장자리에서도 반대편 행의 돌이 섞이지 않게 빈 자리를 유지한다.
  function nearbyCells(r, c) {
    var keys = [];
    for (var i = r - 1; i <= r + 1; i++) {
      for (var j = c - 1; j <= c + 1; j++) keys.push(inBounds(i, j) ? cellKey(i, j) : -1);
    }
    return keys;
  }

  /* 결정론적 첫 출제자(흑돌, 0 또는 1) */
  function firstSelector(seed) {
    var rnd = mulberry32(((+seed || 1) * 2654435761) >>> 0);
    return rnd() < 0.5 ? 0 : 1;
  }

  /* 동기식 커밋 해시 (이중 FNV-1a 32bit -> 16자리 16진수) */
  function commitHash(salt, bid) {
    var str = String(salt || '') + ':' + (Array.isArray(bid) ? bid.join(',') : '');
    var h1 = 0x811c9dc5 >>> 0, h2 = 0x01000193 >>> 0;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      h1 ^= ch; h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= (ch + i * 31) & 0xff; h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
    h1 = (h1 ^ (h1 >>> 16)) >>> 0;
    h2 = (h2 ^ (h2 >>> 13)) >>> 0;
    return ('00000000' + h1.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8);
  }

  /* ---------- 3점 직선 출제 검증 ---------- */
  function normDir(dr, dc) {
    if (dr === 0 && dc === 0) return null;
    if (dr < 0 || (dr === 0 && dc < 0)) { dr = -dr; dc = -dc; }
    for (var i = 0; i < DIRS.length; i++) {
      if (DIRS[i][0] === dr && DIRS[i][1] === dc) return DIRS[i];
    }
    return null;
  }

  function lineCells(pick) {
    if (!Array.isArray(pick) || pick.length !== 4) return null;
    var r = +pick[0], c = +pick[1], dr = +pick[2], dc = +pick[3];
    if ((r | 0) !== r || (c | 0) !== c || (dr | 0) !== dr || (dc | 0) !== dc) return null;
    var nd = normDir(dr, dc);
    if (!nd) return null;
    // 방향이 음수였다면 시작점을 끝점으로 정규화
    if (nd[0] !== dr || nd[1] !== dc) {
      r = r + 2 * dr; c = c + 2 * dc; dr = nd[0]; dc = nd[1];
    }
    var out = [];
    for (var k = 0; k < 3; k++) {
      var nr = r + k * dr, nc = c + k * dc;
      if (!inBounds(nr, nc)) return null;
      out.push({ r: nr, c: nc, k: cellKey(nr, nc) });
    }
    return out;
  }

  function isValidPick(board, pick) {
    var cells = lineCells(pick);
    if (!cells) return false;
    for (var i = 0; i < 3; i++) {
      if (board[cells[i].k] !== 0) return false;
    }
    return true;
  }

  /* 시작점 (r1, c1) 과 두 번째 클릭 점 (r2, c2) 으로부터 유효한 3점 직선 pick([r,c,dr,dc]) 계산 */
  function pickFromTwo(board, r1, c1, r2, c2) {
    if (!inBounds(r1, c1) || !inBounds(r2, c2) || board[cellKey(r1, c1)] !== 0 || board[cellKey(r2, c2)] !== 0) return null;
    var dr = r2 - r1, dc = c2 - c1;
    if (dr === 0 && dc === 0) return null;
    var adr = Math.abs(dr), adc = Math.abs(dc);
    var sr = dr === 0 ? 0 : (dr > 0 ? 1 : -1);
    var sc = dc === 0 ? 0 : (dc > 0 ? 1 : -1);
    // 2칸 떨어진 끝점 클릭 -> 정확히 r1 -> r1+step -> r2
    if ((adr === 2 && adc === 0) || (adr === 0 && adc === 2) || (adr === 2 && adc === 2)) {
      var p2 = normalizePick(r1, c1, sr, sc);
      return isValidPick(board, p2) ? p2 : null;
    }
    // 1칸 인접점 클릭 -> r1->r2->r3 우선, 불가하면 r0->r1->r2 시도
    if (adr <= 1 && adc <= 1) {
      var pf = normalizePick(r1, c1, sr, sc);
      if (isValidPick(board, pf)) return pf;
      var pb = normalizePick(r1 - sr, c1 - sc, sr, sc);
      if (isValidPick(board, pb)) return pb;
    }
    return null;
  }

  function normalizePick(r, c, dr, dc) {
    var nd = normDir(dr, dc);
    if (!nd) return null;
    if (nd[0] !== dr || nd[1] !== dc) {
      r = r + 2 * dr; c = c + 2 * dc; dr = nd[0]; dc = nd[1];
    }
    return [r, c, dr, dc];
  }

  /* 특정 빈 칸 (r, c) 를 포함하는 모든 유효 3칸 직선 목록 */
  function picksThrough(board, r, c) {
    var out = [], seen = {};
    if (!inBounds(r, c) || board[cellKey(r, c)] !== 0) return out;
    for (var d = 0; d < DIRS.length; d++) {
      var dr = DIRS[d][0], dc = DIRS[d][1];
      for (var off = 0; off < 3; off++) {
        var r0 = r - off * dr, c0 = c - off * dc;
        var pk = [r0, c0, dr, dc];
        var key = pk.join(',');
        if (!seen[key] && isValidPick(board, pk)) {
          seen[key] = 1;
          out.push(pk);
        }
      }
    }
    return out;
  }

  function hasAnyValidPick(board) {
    for (var r = 0; r < N; r++) {
      for (var c = 0; c < N; c++) {
        if (board[cellKey(r, c)] !== 0) continue;
        for (var d = 0; d < DIRS.length; d++) {
          var dr = DIRS[d][0], dc = DIRS[d][1];
          var r2 = r + 2 * dr, c2 = c + 2 * dc;
          if (!inBounds(r2, c2)) continue;
          if (board[cellKey(r + dr, c + dc)] === 0 && board[cellKey(r2, c2)] === 0) return true;
        }
      }
    }
    return false;
  }

  /* ---------- 배팅 · 이월 · 판정 ---------- */
  function isValidBid(bid, avail) {
    if (!Array.isArray(bid) || bid.length !== 3) return false;
    var sum = 0;
    for (var i = 0; i < 3; i++) {
      var v = +bid[i];
      if ((v | 0) !== v || v < 1) return false;
      sum += v;
    }
    return sum <= avail;
  }

  function carryPoints(avail, bid) {
    var spent = bid[0] + bid[1] + bid[2];
    var rem = avail - spent;
    var carry = Math.floor(rem / 2);
    return { spent: spent, rem: rem, carry: carry, nextAvail: BASE_PT + carry };
  }

  /* 3개 칸의 배팅 결과 판정: 동점 시 비출제자(1 - selector)가 돌을 차지한다 */
  function resolveBids(bids, selector) {
    var owners = [], ties = [];
    for (var i = 0; i < 3; i++) {
      if (bids[0][i] > bids[1][i]) { owners.push(0); ties.push(false); }
      else if (bids[1][i] > bids[0][i]) { owners.push(1); ties.push(false); }
      else { owners.push(1 - selector); ties.push(true); }
    }
    return { owners: owners, ties: ties };
  }

  /* 보드 전체에서 정확히 5목인 라인만 수집 (6목 이상 장목은 오목으로 인정하지 않음) */
  function findFives(board) {
    var res = [[], []];
    for (var r = 0; r < N; r++) {
      for (var c = 0; c < N; c++) {
        var stone = board[cellKey(r, c)];
        if (stone !== 1 && stone !== 2) continue;
        for (var d = 0; d < DIRS.length; d++) {
          var dr = DIRS[d][0], dc = DIRS[d][1];
          // 직전 칸이 같은 돌이면 이미 시작점에서 검사했으므로 건너뜀
          var pr = r - dr, pc = c - dc;
          if (inBounds(pr, pc) && board[cellKey(pr, pc)] === stone) continue;
          var line = [];
          var cr = r, cc = c;
          while (inBounds(cr, cc) && board[cellKey(cr, cc)] === stone) {
            line.push(cellKey(cr, cc));
            cr += dr; cc += dc;
          }
          if (line.length === 5) res[stone - 1].push(line);
        }
      }
    }
    return res;
  }

  /* ---------- AI (쉬움 / 보통 / 어려움) ---------- */
  /* 특정 빈 칸에 stone(1 또는 2)을 놓았을 때의 공격/형세 점수 */
  function evalSpotFor(board, r, c, stone) {
    var k0 = cellKey(r, c);
    if (board[k0] !== 0) return 0;
    var score = 0;
    var open3 = 0, fourCnt = 0;
    for (var d = 0; d < DIRS.length; d++) {
      var dr = DIRS[d][0], dc = DIRS[d][1];
      var cnt = 1, openEnds = 0;
      // 정방향
      var nr = r + dr, nc = c + dc;
      while (inBounds(nr, nc) && board[cellKey(nr, nc)] === stone) { cnt++; nr += dr; nc += dc; }
      if (inBounds(nr, nc) && board[cellKey(nr, nc)] === 0) openEnds++;
      // 역방향
      nr = r - dr; nc = c - dc;
      while (inBounds(nr, nc) && board[cellKey(nr, nc)] === stone) { cnt++; nr -= dr; nc -= dc; }
      if (inBounds(nr, nc) && board[cellKey(nr, nc)] === 0) openEnds++;

      if (cnt === 5) {
        score += 120000;
      } else if (cnt >= 6) {
        // 장목 함정! 내 오목이 사라지므로 큰 감점
        score -= 1500;
      } else if (cnt === 4) {
        if (openEnds === 2) { score += 15000; fourCnt++; }
        else if (openEnds === 1) { score += 3200; fourCnt++; }
      } else if (cnt === 3) {
        if (openEnds === 2) { score += 2000; open3++; }
        else if (openEnds === 1) { score += 340; }
      } else if (cnt === 2) {
        if (openEnds === 2) score += 180;
        else if (openEnds === 1) score += 42;
      }
    }
    if (fourCnt >= 2) score += 9000;
    if (fourCnt >= 1 && open3 >= 1) score += 7500;
    if (open3 >= 2) score += 4200;
    var distC = Math.abs(r - 7) + Math.abs(c - 7);
    score += Math.max(0, 14 - distC) * 4;
    return score;
  }

  /* 특정 칸의 종합 가치 (내 공격 + 상대 방어) */
  function spotValue(board, r, c, seat) {
    var myS = seat + 1, opS = (1 - seat) + 1;
    var atk = evalSpotFor(board, r, c, myS);
    var def = evalSpotFor(board, r, c, opS);
    return { atk: atk, def: def, total: atk + def * 0.94 };
  }

  /* 출제 AI: 유효 3칸 직선 중 전략적으로 유리한 라인 선택 */
  function aiPick(board, seat, diff, rnd) {
    rnd = rnd || Math.random;
    var stoneCount = 0;
    var near = new Uint8Array(N * N);
    for (var r = 0; r < N; r++) {
      for (var c = 0; c < N; c++) {
        if (board[cellKey(r, c)] !== 0) {
          stoneCount++;
          for (var dr = -2; dr <= 2; dr++) {
            for (var dc = -2; dc <= 2; dc++) {
              if (inBounds(r + dr, c + dc)) near[cellKey(r + dr, c + dc)] = 1;
            }
          }
        }
      }
    }
    // 첫 수: 천원(7,7) 주변 중앙 라인
    if (stoneCount === 0) {
      var opens = [
        [7, 6, 0, 1], [6, 7, 1, 0], [6, 6, 1, 1], [6, 8, 1, -1],
        [7, 5, 0, 1], [5, 7, 1, 0], [5, 5, 1, 1]
      ];
      return opens[Math.floor(rnd() * (diff === 'hard' ? 4 : opens.length))];
    }

    var cands = [];
    for (var r0 = 0; r0 < N; r0++) {
      for (var c0 = 0; c0 < N; c0++) {
        if (board[cellKey(r0, c0)] !== 0) continue;
        for (var d = 0; d < DIRS.length; d++) {
          var dr2 = DIRS[d][0], dc2 = DIRS[d][1];
          var r1 = r0 + dr2, c1 = c0 + dc2, r2 = r0 + 2 * dr2, c2 = c0 + 2 * dc2;
          if (!inBounds(r2, c2)) continue;
          var k0 = cellKey(r0, c0), k1 = cellKey(r1, c1), k2 = cellKey(r2, c2);
          if (board[k1] !== 0 || board[k2] !== 0) continue;
          if (!near[k0] && !near[k1] && !near[k2]) continue;

          var v0 = spotValue(board, r0, c0, seat);
          var v1 = spotValue(board, r1, c1, seat);
          var v2 = spotValue(board, r2, c2, seat);
          var atks = [v0.atk, v1.atk, v2.atk].sort(function (a, b) { return b - a; });
          var defs = [v0.def, v1.def, v2.def].sort(function (a, b) { return b - a; });

          // 내게 5목 찬스(특히 2곳 이상!)면 최우선하되, 상대에게도 5목 칸을 함께 열어 동시 무승부를 자초하지 않음
          var val = atks[0] * 1.15 + atks[1] * 0.72 + atks[2] * 0.25;
          var myWinSpots = (v0.atk >= 100000 ? 1 : 0) + (v1.atk >= 100000 ? 1 : 0) + (v2.atk >= 100000 ? 1 : 0);
          var opWinSpots = (v0.def >= 100000 ? 1 : 0) + (v1.def >= 100000 ? 1 : 0) + (v2.def >= 100000 ? 1 : 0);
          // 같은 칸이 공방일체(내 5목이자 상대 5목)라면 동시 무승부가 나지 않으므로 안전
          var opOnlyWinSpots = (v0.def >= 100000 && v0.atk < 100000 ? 1 : 0)
            + (v1.def >= 100000 && v1.atk < 100000 ? 1 : 0)
            + (v2.def >= 100000 && v2.atk < 100000 ? 1 : 0);
          if (myWinSpots >= 2 && opOnlyWinSpots === 0) val += 80000;
          if (opOnlyWinSpots > 0) val -= (myWinSpots > 0 ? 75000 : 45000) * opOnlyWinSpots;
          else if (opWinSpots === 0 && defs[0] >= 12000 && atks[0] < 12000) val -= defs[0] * 0.35;
          else if (opWinSpots === 0) val += defs[0] * 0.16;

          // 3칸이 한 직선 위에서 서로 시너지를 내는 공격 라인 보너스
          if (atks[0] >= 300 && atks[1] >= 180) val += 450;
          val += (rnd() - 0.5) * (diff === 'easy' ? 1800 : diff === 'normal' ? 280 : 35);
          cands.push({ pick: [r0, c0, dr2, dc2], val: val });
        }
      }
    }
    if (!cands.length) {
      // 반경 2칸 내 후보가 없으면 보드 전체에서 첫 유효 라인 반환
      for (var fr = 0; fr < N; fr++) {
        for (var fc = 0; fc < N; fc++) {
          if (board[cellKey(fr, fc)] !== 0) continue;
          for (var fd = 0; fd < DIRS.length; fd++) {
            var pk = [fr, fc, DIRS[fd][0], DIRS[fd][1]];
            if (isValidPick(board, pk)) return pk;
          }
        }
      }
      return null;
    }
    cands.sort(function (a, b) { return b.val - a.val; });
    var topK = diff === 'easy' ? Math.min(12, cands.length) : diff === 'normal' ? Math.min(3, cands.length) : 1;
    return cands[Math.floor(rnd() * topK)].pick;
  }

  /* 배팅 AI: 동점 규칙(출제자 불리/비출제자 유리)과 이월 저축 전략을 반영해 3점 배팅 계산 */
  function aiBid(board, seat, cells, avail, selector, diff, rnd) {
    rnd = rnd || Math.random;
    var isSel = seat === selector;
    var vals = cells.map(function (c) { return spotValue(board, c.r, c.c, seat); });
    var weights = vals.map(function (v) {
      var w = Math.max(10, v.total);
      if (v.atk >= 100000) w = 300000;
      else if (v.def >= 100000) w = 260000;
      return w;
    });
    var maxW = Math.max(weights[0], weights[1], weights[2]);

    // 이번 라운드에 사용할 총 예산 결정 (위협이 낮으면 일부를 아껴 절반 이월!)
    var budget = avail;
    if (diff === 'easy') {
      // 쉬움: 무작위 60%~100% 예산 사용
      budget = Math.max(3, Math.min(avail, Math.round(avail * (0.6 + rnd() * 0.4))));
    } else if (maxW < 450) {
      // 초반·한가한 라운드: 포인트를 아껴 다음 라운드 이월(carry) 확보
      var saveRatio = isSel ? 0.45 : 0.55;
      var target = Math.round(avail * (1 - saveRatio)) + (rnd() < 0.4 ? 1 : 0);
      budget = Math.max(3, Math.min(avail, target));
      // 짝수 잔여가 이월 효율이 좋으므로 1pt 조정
      if ((avail - budget) % 2 === 1 && budget > 3) budget--;
    } else if (maxW < 2800) {
      // 중반 경합: 70~90% 투자
      budget = Math.max(3, Math.min(avail, Math.round(avail * (isSel ? 0.85 : 0.78))));
    } else {
      // 4목·5목·포크 승부처: 전액 투자!
      budget = avail;
    }

    var bid = [1, 1, 1];
    var left = budget - 3;
    if (left <= 0) return bid;

    // 5목 즉시 승리/방어 칸이 1개라면 거의 몰빵 (나머지 1, 1)
    var order = [0, 1, 2].sort(function (a, b) { return weights[b] - weights[a]; });
    if (weights[order[0]] >= 200000 && weights[order[1]] < 150000) {
      bid[order[0]] += left;
      return bid;
    }

    // 가중치 비례 배분 + 출제자 동점 회피 보정 + 난이도별 노이즈
    var noisy = weights.map(function (w) {
      var n = diff === 'easy' ? (0.4 + rnd() * 1.3) : diff === 'normal' ? (0.85 + rnd() * 0.3) : (0.94 + rnd() * 0.12);
      return Math.pow(Math.max(10, w), diff === 'hard' ? 0.65 : 0.55) * n;
    });
    var sumN = noisy[0] + noisy[1] + noisy[2];
    for (var i = 0; i < 3; i++) {
      var add = Math.floor(left * (noisy[i] / sumN));
      bid[i] += add;
    }
    var used = bid[0] + bid[1] + bid[2];
    var remB = budget - used;
    // 남은 소수점은 가장 중요한 칸에 집중(출제자일수록 1순위 집중 강화)
    var idx = 0;
    while (remB > 0) {
      bid[order[idx % 3]]++;
      remB--;
      if (!isSel || idx > 0) idx++;
    }
    // 안전 검증
    if (!isValidBid(bid, avail)) return [1, 1, 1];
    return bid;
  }

  /* ---------- 판 재생 (결정론) ---------- */
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function newRec() { return { v: 0, p: {}, c: {}, b: {}, s: {} }; }
  function cleanRec(r) {
    r = obj(r);
    return { p: obj(r.p), c: obj(r.c), b: obj(r.b), s: obj(r.s) };
  }

  // 커밋(해시)과 맞는 배팅만 받는다. 커밋이 없으면 배팅도 없는 것이다
  function validRevealFor(rec, key, avail) {
    var b = rec.b[key];
    if (!isValidBid(b, avail)) return null;
    var c = rec.c[key], s = rec.s[key];
    if (typeof c !== 'string' || !c || typeof s !== 'string' || commitHash(s, b) !== c) return null;
    return [+b[0], +b[1], +b[2]];
  }

  function replay(seed, recs, left) {
    left = left || [false, false];
    var R = [cleanRec(recs[0]), cleanRec(recs[1])];
    var board = new Uint8Array(N * N);
    var firstSel = firstSelector(seed);
    var avail = [BASE_PT, BASE_PT];
    var lastCarry = [0, 0];
    var history = [];
    var fives = [[], []];
    var maxRounds = Math.floor((N * N) / 3) + 1;
    for (var r = 0; r < maxRounds; r++) {
      var selector = (firstSel + r) % 2;
      if (!hasAnyValidPick(board)) {
        return {
          phase: 'end', round: r, firstSel: firstSel, selector: selector,
          board: board, avail: avail, lastCarry: lastCarry, cells: null,
          committed: [false, false], revealed: [false, false],
          fives: fives, winners: [0, 1], draw: true, alone: false,
          reason: 'full', history: history
        };
      }

      var key = String(r);
      var pick = R[selector].p[key];
      if (!isValidPick(board, pick)) {
        if (left[0] || left[1]) {
          var winA1 = [];
          if (!left[0]) winA1.push(0);
          if (!left[1]) winA1.push(1);
          return {
            phase: 'end', round: r, firstSel: firstSel, selector: selector,
            board: board, avail: avail, lastCarry: lastCarry, cells: null,
            committed: [false, false], revealed: [false, false],
            fives: fives, winners: winA1, draw: winA1.length !== 1, alone: true,
            reason: 'alone', history: history
          };
        }
        return {
          phase: 'pick', round: r, firstSel: firstSel, selector: selector,
          board: board, avail: avail, lastCarry: lastCarry, cells: null,
          committed: [false, false], revealed: [false, false],
          fives: fives, winners: [], draw: false, alone: false,
          reason: '', history: history
        };
      }

      var cells = lineCells(pick);
      var b0 = validRevealFor(R[0], key, avail[0]);
      var b1 = validRevealFor(R[1], key, avail[1]);
      var c0 = (typeof R[0].c[key] === 'string' && R[0].c[key].length > 0) || !!b0;
      var c1 = (typeof R[1].c[key] === 'string' && R[1].c[key].length > 0) || !!b1;
      if (!b0 || !b1) {
        if (left[0] || left[1]) {
          var winA2 = [];
          if (!left[0]) winA2.push(0);
          if (!left[1]) winA2.push(1);
          return {
            phase: 'end', round: r, firstSel: firstSel, selector: selector,
            board: board, avail: avail, lastCarry: lastCarry, cells: cells,
            committed: [c0, c1], revealed: [!!b0, !!b1],
            fives: fives, winners: winA2, draw: winA2.length !== 1, alone: true,
            reason: 'alone', history: history
          };
        }
        return {
          phase: 'bid', round: r, firstSel: firstSel, selector: selector,
          board: board, avail: avail, lastCarry: lastCarry, cells: cells,
          committed: [c0, c1], revealed: [!!b0, !!b1],
          fives: fives, winners: [], draw: false, alone: false,
          reason: '', history: history
        };
      }

      var res = resolveBids([b0, b1], selector);
      for (var i = 0; i < 3; i++) {
        board[cells[i].k] = res.owners[i] + 1;
      }
      var cp0 = carryPoints(avail[0], b0);
      var cp1 = carryPoints(avail[1], b1);
      var roundEntry = {
        round: r, selector: selector, cells: cells,
        avail: [avail[0], avail[1]],
        bids: [b0, b1],
        owners: res.owners, ties: res.ties,
        spent: [cp0.spent, cp1.spent],
        rem: [cp0.rem, cp1.rem],
        carry: [cp0.carry, cp1.carry]
      };
      history.push(roundEntry);
      avail = [cp0.nextAvail, cp1.nextAvail];
      lastCarry = [cp0.carry, cp1.carry];

      fives = findFives(board);
      var cnt0 = fives[0].length, cnt1 = fives[1].length;
      if (cnt0 > 0 || cnt1 > 0) {
        var winners = cnt0 > cnt1 ? [0] : cnt1 > cnt0 ? [1] : [0, 1];
        return {
          phase: 'end', round: r, firstSel: firstSel, selector: selector,
          board: board, avail: avail, lastCarry: lastCarry, cells: cells,
          committed: [true, true], revealed: [true, true],
          fives: fives, winners: winners, draw: winners.length === 2, alone: false,
          reason: 'five', history: history
        };
      }
    }

    return {
      phase: 'end', round: maxRounds, firstSel: firstSel, selector: (firstSel + maxRounds) % 2,
      board: board, avail: avail, lastCarry: lastCarry, cells: null,
      committed: [false, false], revealed: [false, false],
      fives: fives, winners: [0, 1], draw: true, alone: false,
      reason: 'full', history: history
    };
  }

  var rules = {
    N: N, BASE_PT: BASE_PT, MAXP: MAXP, COLS: COLS, DIRS: DIRS, STARS: STARS,
    inBounds: inBounds, cellKey: cellKey, coordLabel: coordLabel, nearbyCells: nearbyCells,
    firstSelector: firstSelector, commitHash: commitHash,
    lineCells: lineCells, isValidPick: isValidPick, pickFromTwo: pickFromTwo,
    picksThrough: picksThrough, hasAnyValidPick: hasAnyValidPick,
    isValidBid: isValidBid, carryPoints: carryPoints, resolveBids: resolveBids,
    findFives: findFives, evalSpotFor: evalSpotFor, spotValue: spotValue,
    aiPick: aiPick, aiBid: aiBid, newRec: newRec, replay: replay
  };
  var api = { rules: rules };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SSDOmok = api;
  if (typeof document === 'undefined') return;

  /* ---------- 브라우저 상태 및 온라인/AI 실행 ---------- */
  var A = null, $ = function (id) { return document.getElementById(id); };
  var AWAY_MS = 180000, DIFF = { easy: '쉬움', normal: '보통', hard: '어려움' };
  function fresh() {
    return {
      R: null, unsub: null, role: '', code: '', rn: '', ph: '', made: false, status: '',
      pid: '', name: '', hostPid: '', lockCode: '', hostQ: null, left: false, last: '',
      lim: 2, epoch: 0, go: -1, seed: 1,
      ok: [], seats: null, seatsEp: -1, rec: newRec(), cache: {}, seen: {}, lost: {},
      anchor: null, previewPick: null, draftBid: [1, 1, 1], bidKey: '', pubBCnt: 0,
      gKey: '', gAt: 0, sig: '', solo: '', diff: 'normal', ai: null, aiT: null,
      rplStep: -1, stoneAnimKey: '', toastRound: -1
    };
  }
  var O = fresh(), saved = '';
  function on() { return !!A && A.getMode() === 'omok'; }
  var okLim = function (v) { return [1, 2, 3].indexOf(+v) >= 0 ? +v : 2; };
  var okDiff = function (v) { return DIFF[v] ? v : 'normal'; };
  function myAv() { return A && A.myAv ? A.myAv() : (root.SSDUX && root.SSDUX.getAvatar ? root.SSDUX.getAvatar() : 'd01'); }
  function avTag(id, seed, cls) { return A && A.avHtml ? A.avHtml(id, seed, cls) : (root.SSDUX && root.SSDUX.avatarHtml ? root.SSDUX.avatarHtml(id, seed, cls) : ''); }
  function aiAv(seed) { return root.SSDUX && root.SSDUX.aiAvatar ? root.SSDUX.aiAvatar(seed) : 'd20'; }
  function seatList(x) { return Array.isArray(x) ? x.slice(0, MAXP).filter(function (s) { return s && typeof s.p === 'string' && s.p; }).map(function (s) { var o = { p: s.p.slice(0, 16), n: String(s.n || '').slice(0, 8) }; if (typeof s.a === 'string' && s.a) o.a = s.a.slice(0, 6); return o; }) : []; }
  function inGame() { return !!O.seats && O.seatsEp === O.epoch; }
  function bump() { O.rec.v = (O.rec.v || 0) + 1; }
  function peersNow() { return O.R ? O.R.peers().filter(function (p) { var q = p.presence || {}; return !p.sameTab && q.g === 'om' && q.code === O.code; }).map(function (p) { return p.presence; }) : []; }
  function recOf(pid) { if (pid === O.pid) return O.rec; var c = O.cache[pid]; return c && c.ep === O.epoch ? c.rec : {}; }
  // 네트워크·세션에서 온 기록은 이 모양으로 바꿔 쓴다
  function recIn(r) { r = obj(r); var c = cleanRec(r); c.v = +r.v || 0; return c; }
  function lostIn(x) { var o = {}; x = obj(x); Object.keys(x).forEach(function (p) { o[p] = recIn(x[p]); }); return o; }
  function awayFor(pid) { return O.R ? root.SSDRoom.seats.away(O, pid) : 0; }
  var isAway = function (pid) { return !O.solo && awayFor(pid) > 4000; };
  function stepMs() { return +window.__omLimitMs || O.lim * 60000; }
  function randSalt() { return Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 6); }

  /* 상대가 해당 라운드 커밋(c[r])을 올리기 전에는 내 배팅(b[r])·솔트(s[r])를 네트워크 페이로드에 포함하지 않는다 */
  function oppPidNow() {
    if (!O.seats || O.seats.length < 2) return '';
    return O.seats[0].p === O.pid ? O.seats[1].p : (O.seats[1].p === O.pid ? O.seats[0].p : '');
  }
  function publicRec() {
    var pub = { v: O.rec.v || 0, p: O.rec.p, c: O.rec.c, b: {}, s: {} };
    var opPid = oppPidNow();
    var opRec = opPid ? recOf(opPid) : {};
    var opC = obj(opRec.c);
    var opLeft = !!O.lost[opPid];
    var keys = Object.keys(O.rec.b), revCnt = 0;
    var maxKey = -1;
    for (var j = 0; j < keys.length; j++) { var kn = +keys[j]; if (kn > maxKey) maxKey = kn; }
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      // 이미 지난 라운드(+k < maxKey) 또는 상대가 커밋했거나 이탈한 라운드만 네트워크에 공개
      if ((+k < maxKey) || opLeft || (typeof opC[k] === 'string' && opC[k])) {
        pub.b[k] = O.rec.b[k];
        if (O.rec.s[k]) pub.s[k] = O.rec.s[k];
        revCnt++;
      }
    }
    if (revCnt > O.pubBCnt) { O.pubBCnt = revCnt; bump(); pub.v = O.rec.v; }
    return pub;
  }

  function view() {
    if (O.solo === 'ai') {
      var seatsS = O.seats || [];
      var recsS = [O.rec, O.ai ? O.ai.rec : newRec()];
      var leftS = [false, false];
      var dS = replay(O.seed, recsS, leftS);
      dS.seats = seatsS; dS.left = leftS; dS.me = 0;
      return dS;
    }
    if (!O.R) return { phase: O.status || 'connecting' };
    if (!inGame()) {
      if (O.role === 'A') return { phase: 'lobby', list: O.ok };
      var h = O.hostQ;
      if (!h) return { phase: 'wait' };
      var ok = seatList(h.ok);
      if (O.role === 'B' && ((h.go === (+h.ep || 0) && !seatList(h.seats).some(function (s) { return s.p === O.pid; })) || (ok.length >= MAXP && !ok.some(function (s) { return s.p === O.pid; })))) return { phase: 'full' };
      if (O.role === 'B' && h.ph && h.ph !== O.ph && !ok.some(function (s) { return s.p === O.pid; })) return { phase: 'full', pw: true };
      return { phase: 'lobby', list: ok };
    }
    var seats = O.seats, recs = [], left = [], me = -1;
    seats.forEach(function (s, i) {
      if (s.p === O.pid && O.role !== 'S') me = i;
      recs.push(O.lost[s.p] || recOf(s.p));
      left.push(!!O.lost[s.p]);
    });
    var d = replay(O.seed, recs, left);
    d.seats = seats; d.left = left; d.me = me;
    return d;
  }

  function push() {
    if (!O.R) return;
    var pr = { g: 'om', code: O.code, role: 'S' };
    if (O.role !== 'S') {
      pr = { g: 'om', code: O.code, role: O.role, name: O.name, av: myAv(), pid: O.pid, ph: O.ph || '', left: O.left, ep: O.epoch, rec: publicRec(), seats: inGame() ? O.seats : null, lost: inGame() ? O.lost : null, rn: O.rn, lim: O.lim, seed: O.seed };
      if (O.role === 'A') { pr.ok = O.ok; pr.go = O.go; }
    }
    var js = JSON.stringify(pr);
    if (js !== O.last) { O.last = js; O.R.presence(JSON.parse(js)).catch(function () { O.last = ''; }); }
    if (O.role !== 'S') try { save(JSON.stringify({ code: O.code, role: O.role, made: O.made, rn: O.rn, ph: O.ph, lim: O.lim, seed: O.seed, name: O.name, pid: O.pid, hostPid: O.hostPid, epoch: O.epoch, go: O.go, ok: O.ok, seats: O.seats, seatsEp: O.seatsEp, rec: O.rec, cache: O.cache, lost: O.lost, gKey: O.gKey, gAt: O.gAt })); } catch (e) {}
  }
  function save(js) { if (js === saved) return; saved = js; sessionStorage.setItem('ssd-om', js); }
  function readSession() { try { return JSON.parse(sessionStorage.getItem('ssd-om') || 'null'); } catch (e) { return null; } }
  function saveSolo() {
    if (O.solo !== 'ai') return;
    try {
      sessionStorage.setItem('ssd-om-solo', JSON.stringify({ solo: 'ai', lim: O.lim, diff: O.diff, seed: O.seed, name: O.name, epoch: O.epoch, seats: O.seats, rec: O.rec, ai: O.ai, gKey: O.gKey, gAt: O.gAt }));
    } catch (e) {}
  }
  function restore(s) {
    O.made = !!s.made; O.rn = typeof s.rn === 'string' ? s.rn.slice(0, 14) : ''; O.ph = typeof s.ph === 'string' ? s.ph : '';
    O.lim = okLim(s.lim); O.seed = +s.seed || 1;
    O.name = typeof s.name === 'string' ? s.name.slice(0, 8) : ''; O.pid = typeof s.pid === 'string' ? s.pid : ''; O.hostPid = typeof s.hostPid === 'string' ? s.hostPid : ''; O.lockCode = s.code;
    O.epoch = +s.epoch || 0; O.go = typeof s.go === 'number' ? s.go : -1; O.ok = seatList(s.ok);
    O.seats = s.seats ? seatList(s.seats) : null; O.seatsEp = typeof s.seatsEp === 'number' ? s.seatsEp : -1;
    var r = obj(s.rec), c = cleanRec(r); O.rec = { v: +r.v || 0, p: c.p, c: c.c, b: c.b, s: c.s };
    O.cache = obj(s.cache); O.lost = lostIn(s.lost); O.gKey = typeof s.gKey === 'string' ? s.gKey : ''; O.gAt = +s.gAt || 0;
    O.pubBCnt = Object.keys(c.b).length;
  }
  function reset(ep) {
    O.epoch = ep; O.lost = {}; O.seats = null; O.seatsEp = -1; O.rec = newRec();
    O.anchor = null; O.previewPick = null; O.draftBid = [1, 1, 1]; O.bidKey = ''; O.pubBCnt = 0;
    O.gKey = ''; O.gAt = 0; O.seed = ((Math.random() * 1e9) | 0) + 1; O.rplStep = -1; O.stoneAnimKey = ''; O.toastRound = -1;
  }
  function elapsed() { return O.gAt ? Date.now() - O.gAt : 0; }
  function msLeft(d) { d = d || view(); return (d.phase === 'pick' || d.phase === 'bid') ? Math.max(0, stepMs() - elapsed()) : 0; }
  function leftFrac(d) { d = d || view(); return (d.phase === 'pick' || d.phase === 'bid') ? msLeft(d) / stepMs() : 1; }

  function defaultDraft(avail) {
    var base = Math.floor(avail / 3);
    var rem = avail - base * 3;
    return [base + (rem > 0 ? 1 : 0), base + (rem > 1 ? 1 : 0), Math.max(1, base)];
  }

  function sync() {
    var d = view(), k = '';
    if (d.phase === 'connecting' || d.phase === 'wait') return d;
    if (d.phase === 'pick') k = 'p' + O.epoch + '-' + d.round;
    else if (d.phase === 'bid') k = 'b' + O.epoch + '-' + d.round;
    if (d.phase === 'bid' && d.me >= 0 && O.bidKey !== k) {
      O.bidKey = k;
      O.draftBid = defaultDraft(d.avail[d.me]);
    }
    if (k === O.gKey) return d;
    var was = O.gKey;
    O.gKey = k; O.gAt = k ? Date.now() : 0;
    O.anchor = null; O.previewPick = null;
    if (d.phase !== 'end') O.rplStep = -1;
    if (d.phase === 'pick' && d.me >= 0) {
      if (d.history.length && root.SSDUX) root.SSDUX.sfx('stone');
      if (was && d.history.length) {
        var lastR = d.history[d.history.length - 1];
        if (O.toastRound !== lastR.round) {
          O.toastRound = lastR.round;
          var c0t = 0, c1t = 0;
          lastR.owners.forEach(function (ow) { if (ow === 0) c0t++; else c1t++; });
          var rW = c0t > c1t ? 0 : 1, wC = Math.max(c0t, c1t), lC = Math.min(c0t, c1t);
          if (root.SSDUX && root.SSDUX.showToast && d.seats && d.seats[rW]) {
            root.SSDUX.showToast('🏆 ' + (lastR.round + 1) + 'R · ' + d.seats[rW].n + ' 님 승리! (' + wC + ':' + lC + ')', rW === d.me ? 'ok' : '');
          }
        }
      }
      if (d.selector === d.me) A.say((d.round + 1) + '라운드 출제 차례! 한 줄로 이어진 빈 점 3개를 고르세요');
      else A.say((d.round + 1) + '라운드! 상대가 세 점을 고르고 있어요 (이번 라운드 동점 우선권은 나!)');
    } else if (d.phase === 'bid' && d.me >= 0) {
      if (root.SSDUX) root.SSDUX.sfx('tap');
      A.say((d.round + 1) + '라운드 비밀 배팅! ①②③에 포인트를 나누어 걸어 주세요');
    } else if (d.phase === 'end' && was) {
      if (d.history.length && root.SSDUX) root.SSDUX.sfx('stone');
      if (d.alone && d.left[d.me]) A.say('연결이 끊겨 이번 판에서 빠졌어요', 'bad');
      else if (d.alone) A.say('상대가 나가서 게임이 끝났어요', 'win');
      else if (d.draw) A.say('무승부로 끝났어요!');
      else if (d.me >= 0 && d.winners.indexOf(d.me) >= 0) A.say('정확히 5목 완성! 승리했어요!', 'win');
      else A.say('상대가 5목을 완성했어요');
    }
    if (root.SSDUX) {
      var myTurnNow = O.role !== 'S' && d.me >= 0 && ((d.phase === 'pick' && d.selector === d.me) || (d.phase === 'bid' && !O.rec.c[String(d.round)]));
      root.SSDUX.setTurnAlert(myTurnNow, '포인트 오목 · ' + (d.phase === 'bid' ? '비밀 배팅 차례!' : '세 점 출제 차례!'), !O.solo && myTurnNow ? ('om:' + O.code + ':' + O.gKey) : '');
    }
    return d;
  }

  function commit() {
    var d = sync();
    push();
    saveSolo();
    render();
    if (O.solo === 'ai') aiSchedule();
    return d;
  }

  function submitMyBid(rKey, bid) {
    if (root.SSDUX) root.SSDUX.sfx('bid');
    var salt = randSalt();
    O.rec.s[rKey] = salt;
    O.rec.b[rKey] = [bid[0], bid[1], bid[2]];
    O.rec.c[rKey] = commitHash(salt, bid);
    bump();
    commit();
  }

  function aiSchedule() {
    if (O.aiT) { clearTimeout(O.aiT); O.aiT = null; }
    if (!on() || O.solo !== 'ai' || !O.ai) return;
    var d = view();
    var rKey = String(d.round);
    if (d.phase === 'pick' && d.selector === 1) {
      O.aiT = setTimeout(function () {
        O.aiT = null;
        if (!on() || O.solo !== 'ai' || (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused())) return;
        var cur = view();
        if (cur.phase !== 'pick' || cur.selector !== 1 || cur.round !== d.round) return;
        var pk = aiPick(cur.board, 1, O.diff);
        if (pk) { O.ai.rec.p[rKey] = pk; commit(); }
      }, 650);
      return;
    }
    if (d.phase === 'bid' && !O.ai.rec.c[rKey]) {
      // AI는 상대(플레이어) 배팅을 훔쳐보지 않고 보드·포인트만으로 비밀 배팅을 미리 잠근다
      O.aiT = setTimeout(function () {
        O.aiT = null;
        if (!on() || O.solo !== 'ai' || (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused())) return;
        var cur = view();
        if (cur.phase !== 'bid' || cur.round !== d.round || O.ai.rec.c[rKey]) return;
        var b = aiBid(cur.board, 1, cur.cells, cur.avail[1], cur.selector, O.diff);
        var s = randSalt();
        O.ai.rec.s[rKey] = s;
        O.ai.rec.b[rKey] = b;
        O.ai.rec.c[rKey] = commitHash(s, b);
        commit();
      }, 450);
    }
  }

  function tick() {
    if (!on() || !O.R || O.left) return;
    var ps = peersNow(), host = null, best = null;
    root.SSDRoom.seats.hear(O, ps);
    ps.forEach(function (q) {
      if (q.role === 'S' || typeof q.pid !== 'string' || !q.pid || q.pid === O.pid) return;
      var c = O.cache[q.pid], ep = +q.ep || 0, v = +(q.rec && q.rec.v) || 0;
      if (!c || ep > c.ep || (ep === c.ep && v >= c.v)) {
        // 이미 본 출제·커밋·배팅은 나중에 바꿔 보내도 받아들이지 않는다
        var nr = recIn(q.rec);
        if (c && c.ep === ep) ['p', 'c', 'b', 's'].forEach(function (k) { nr[k] = Object.assign({}, nr[k], obj(c.rec)[k]); });
        O.cache[q.pid] = { ep: ep, v: v, rec: nr, name: String(q.name || '').slice(0, 8), left: !!(q.left || (c && c.left && c.ep === ep)) };
      } else if (q.left) c.left = true;
      if (q.role === 'A' && (!O.hostPid || O.hostPid === q.pid) && (!host || ep >= (+host.ep || 0))) host = q;
      if (q.seats && (!best || ep > (+best.ep || 0))) best = q;
    });
    if (O.role === 'A') {
      if (O.go !== O.epoch) {
        var ok = O.ok.filter(function (s, i) { return i === 0 || !(O.cache[s.p] && O.cache[s.p].left) && awayFor(s.p) < AWAY_MS; });
        ps.forEach(function (q) {
          if (q.role !== 'B' || typeof q.pid !== 'string' || !q.pid || q.left || (O.ph && q.ph !== O.ph)) return;
          var at = -1; ok.forEach(function (s, i) { if (s.p === q.pid) at = i; });
          var qav = typeof q.av === 'string' ? q.av.slice(0, 6) : '';
          if (at >= 0) { ok[at].n = String(q.name || '').slice(0, 8); if (qav) ok[at].a = qav; }
          else if (ok.length < MAXP && (+q.ep || 0) <= O.epoch) ok.push({ p: q.pid.slice(0, 16), n: String(q.name || '').slice(0, 8), a: qav });
        });
        if (ok.length && ok[0].p === O.pid) ok[0].a = myAv();
        O.ok = ok;
      }
    } else if (O.role === 'B') {
      if (host) {
        O.hostQ = host; O.hostPid = host.pid;
        if (typeof host.rn === 'string') O.rn = host.rn.slice(0, 14);
        O.lim = okLim(host.lim); O.seed = +host.seed || 1;
        var hep = +host.ep || 0;
        if (hep > O.epoch) { reset(hep); O.seed = +host.seed || 1; A.say('새 게임을 준비해요'); }
        if (host.left && !inGame()) { leave().then(function () { A.showList(); A.say('방장이 나가서 방이 사라졌어요', 'bad'); }); return; }
        var hs = seatList(host.seats);
        if (host.go === hep && hep === O.epoch && !inGame() && hs.some(function (s) { return s.p === O.pid; })) { O.seats = hs; O.seatsEp = hep; A.say('시작!'); }
      } else if (O.hostQ && !inGame() && O.cache[O.hostPid] && O.cache[O.hostPid].left) { leave().then(function () { A.showList(); A.say('방장이 나가서 방이 사라졌어요', 'bad'); }); return; }
    } else {
      var src = host || best;
      if (src) {
        var ep = +src.ep || 0;
        if (host) { O.hostQ = host; O.hostPid = host.pid; if (typeof host.rn === 'string') O.rn = host.rn.slice(0, 14); }
        // 옛 버전 손님은 판 정보를 올리지 않으므로 있을 때만 받는다
        if (+src.seed) { O.lim = okLim(src.lim); O.seed = +src.seed; }
        if (ep >= O.epoch) {
          if (ep !== O.epoch) O.lost = {};
          var ss = host ? (host.go === ep ? seatList(host.seats) : null) : seatList(src.seats);
          O.epoch = ep; O.seats = ss && ss.length >= 2 ? ss : null; O.seatsEp = O.seats ? ep : -1;
        }
      }
    }
    // 끝난 판은 누가 나가도 그대로 둔다
    if (inGame() && view().phase !== 'end') root.SSDRoom.seats.learn(O, ps, recIn);
    commit();
  }

  setInterval(function () {
    if (!on() || O.left) return;
    if (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused()) return;
    if (O.R) root.SSDRoom.seats.hear(O, peersNow());
    if (O.R && O.role === 'B' && !inGame()) {
      // 방장이 나갔거나 3분 넘게 안 보이면 방이 없어진 것이다
      var bye = !O.hostPid ? (O.R.clock() > AWAY_MS ? '방을 찾지 못했어요. 방장이 나갔을 수 있어요' : '')
        : awayFor(O.hostPid) > AWAY_MS ? '방장이 나가서 방이 사라졌어요' : '';
      if (bye) { leave().then(function () { A.showList(); A.say(bye, 'bad'); }); return; }
    }
    // 판 전체를 다시 재생하는 비싼 계산이라 한 번만 해서 아래에서 나눠 쓴다
    var d = view(), me = d.me;
    // 게임 중에 3분 넘게 소식이 없는 사람은 이번 판에서 뺀다
    if (O.R && O.role !== 'S' && inGame() && d.phase !== 'end' && root.SSDRoom.seats.expire(O, AWAY_MS, recOf)) { commit(); return; }
    A.setGauge('omGauge', leftFrac(d), msLeft(d));
    var el = $('omLeft'); if (el) el.textContent = A.dclock(msLeft(d));
    if (O.role === 'S' || (!O.R && !O.solo) || (!O.solo && !inGame()) || !O.gAt) return;
    if (!O.solo && O.role === 'A' && O.go !== O.epoch) return;
    if (me < 0 || (d.phase !== 'pick' && d.phase !== 'bid')) return;
    if (elapsed() >= stepMs()) {
      var rKey = String(d.round);
      if (d.phase === 'pick' && d.selector === me) {
        var autoP = O.previewPick && isValidPick(d.board, O.previewPick) ? O.previewPick : aiPick(d.board, me, 'easy');
        if (autoP) {
          O.rec.p[rKey] = autoP;
          bump(); commit();
          A.say('시간이 끝나 자동으로 3점이 선택됐어요');
        }
      } else if (d.phase === 'bid' && !O.rec.c[rKey]) {
        var autoB = isValidBid(O.draftBid, d.avail[me]) ? O.draftBid : defaultDraft(d.avail[me]);
        submitMyBid(rKey, autoB);
        A.say('시간이 끝나 현재 입력된 포인트로 자동 배팅됐어요');
      }
    }
  }, 200);

  async function start(role, code, opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (O.R || O.status || O.solo) await leave();
    if (opt.restore) restore(opt.restore);
    else {
      O.made = !!opt.made; O.rn = opt.rn || ''; O.ph = opt.ph || '';
      if (opt.made) { O.lim = okLim(opt.lim); O.seed = +window.__omSeed || (((Math.random() * 1e9) | 0) + 1); }
    }
    A.setMode('omok'); O.role = role; O.code = code;
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link', 'word', 'poker', 'wall'); b.add('omok'); b.toggle('watch', role === 'S');
    if (O.lockCode !== code) { O.hostPid = ''; O.lockCode = code; }
    if (!O.pid) O.pid = A.newCode() + A.newCode() + A.newCode();
    if (!O.name) O.name = A.myName();
    if (role === 'A' && !O.ok.length) O.ok = [{ p: O.pid, n: O.name, a: myAv() }];
    if (!(role === 'A' && O.made)) try { history.replaceState(null, '', '#' + (role === 'S' ? 'z-' : 'o-') + code); } catch (e) {}
    O.R = null; O.status = 'connecting';
    render();
    var room = await A.getRoom(), R = null;
    if (!room) { O.status = 'noroom'; render(); return; }
    try { R = await room.join('ssd-' + code); } catch (e) { O.status = 'noroom'; render(); return; }
    if (!on() || O.code !== code || O.status !== 'connecting') { try { R.leave(); } catch (e) {} return; }
    O.R = R; O.status = ''; O.last = '';
    O.unsub = R.onPeers(tick);
    push(); tick();
  }

  async function startSolo(opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (O.R || O.status || O.solo) await leave();
    O.solo = 'ai'; O.role = 'A'; O.name = A.myName() || '나';
    O.lim = okLim(opt.lim);
    O.diff = okDiff(opt.diff);
    O.seed = +window.__omSeed || (((Math.random() * 1e9) | 0) + 1);
    O.seats = [{ p: 'me', n: O.name, a: myAv() }, { p: 'ai0', n: 'AI 루나', a: aiAv('AI 루나') }];
    O.ai = { rec: newRec() };
    O.seatsEp = O.epoch; O.go = O.epoch;
    A.setMode('omok');
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link', 'word', 'poker', 'wall', 'watch'); b.add('omok');
    commit();
  }

  async function leave() {
    closeLens();
    if (A && A.showResult) A.showResult(null);
    if (O.aiT) { clearTimeout(O.aiT); O.aiT = null; }
    if (O.R && O.role !== 'S') { O.left = true; push(); await new Promise(function (r) { setTimeout(r, 300); }); }
    try { if (O.unsub) O.unsub(); } catch (e) {}
    try { if (O.R) await O.R.leave(); } catch (e) {}
    O = fresh(); saved = '';
    document.body.classList.remove('watch', 'omok');
    try { sessionStorage.removeItem('ssd-om'); sessionStorage.removeItem('ssd-om-solo'); } catch (e) {}
    if (/^#[oz]-/.test(location.hash || '')) try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
  }
  function joinUrl() { return location.href.split('#')[0] + '#o-' + O.code + (O.ph ? '-' + O.ph : ''); }

  /* ---------- 화면 그리기 ---------- */
  function stoneIsBlack(d, seat) { return seat === d.firstSel; }
  function stoneCls(d, seat) { return stoneIsBlack(d, seat) ? 'blk' : 'wht'; }
  function stoneSym(d, seat) { return stoneIsBlack(d, seat) ? '●' : '○'; }
  var NUM_BADGE = ['①', '②', '③'];

  function scoreBarHtml(d) {
    var isWatch = O.role === 'S';
    var showAllPts = isWatch || d.phase === 'end';
    return '<div class="omsc">' + d.seats.map(function (s, i) {
      var isMe = i === d.me;
      var isSel = (d.phase === 'pick' || d.phase === 'bid') && d.selector === i;
      var isTie = (d.phase === 'pick' || d.phase === 'bid') && d.selector !== i;
      var isWin = d.phase === 'end' && !d.draw && d.winners.indexOf(i) >= 0;
      var cls = 'omp' + (isMe ? ' me' : '') + (d.phase === 'pick' && isSel ? ' turn' : '') + (isWin ? ' win' : '') + ((d.left[i] || isAway(s.p)) ? ' away' : '');
      var ptTxt = (isMe || showAllPts) ? (d.avail[i] + ' pt' + (d.lastCarry[i] > 0 ? (' <em>(+' + d.lastCarry[i] + ')</em>') : '')) : '? pt';
      var roleTag = d.left[i] ? '<small>나감</small>'
        : isAway(s.p) ? '<small>자리 비움</small>'
        : d.phase === 'end' ? (d.draw ? '<small>무승부</small>' : isWin ? '<small class="ok">승리!</small>' : '<small>패배</small>')
        : isSel ? '<small class="sel">출제자</small>'
        : isTie ? '<small class="tie">동점 우선</small>'
        : '';
      return '<span class="' + cls + '"><i class="omdot ' + stoneCls(d, i) + '"></i>' + avTag(s.a, s.n, 'xs') + A.esc(s.n) + ' <b>' + ptTxt + '</b> ' + roleTag + '</span>';
    }).join('') + '</div>';
  }

  function prevSummaryHtml(d) {
    if (!d.history.length) return '';
    var last = d.history[d.history.length - 1];
    var isWatch = O.role === 'S';
    var showBoth = isWatch || d.phase === 'end';
    var items = last.cells.map(function (c, i) {
      var ow = last.owners[i];
      var lbl = coordLabel(c.r, c.c);
      var detail = '';
      if (showBoth) {
        detail = last.bids[0][i] + ':' + last.bids[1][i] + (last.ties[i] ? ' 동점' : '');
      } else if (d.me >= 0) {
        var myB = last.bids[d.me][i];
        detail = '내 ' + myB + 'pt' + (ow === d.me ? ' 승' : ' 패');
      }
      return '<span class="ompi' + (ow === d.me ? ' won' : '') + '"><b>' + NUM_BADGE[i] + ' ' + lbl + '</b> <i class="omdot sm ' + stoneCls(d, ow) + '"></i> ' + A.esc(d.seats[ow].n) + (detail ? ' <small>(' + detail + ')</small>' : '') + '</span>';
    }).join('');
    var myCarryTxt = (!showBoth && d.me >= 0) ? (' · 내 이월 +' + last.carry[d.me] + 'pt') : '';
    var c0 = 0, c1 = 0;
    last.owners.forEach(function (ow) { if (ow === 0) c0++; else c1++; });
    var rWin = c0 > c1 ? 0 : 1, wCnt = Math.max(c0, c1), lCnt = Math.min(c0, c1);
    var rWinTxt = (last.round + 1) + '라운드 · ' + A.esc(d.seats[rWin].n) + ' 님 승리! (' + wCnt + ':' + lCnt + ' · ' + (wCnt === 3 ? '3칸 전승' : '2칸 확보') + ')';
    return '<div class="omprev"><div class="omprev-win">🏆 <b>' + rWinTxt + '</b></div><span class="omprevh">직전 ' + (last.round + 1) + 'R 결과' + myCarryTxt + '</span><div class="omprevi">' + items + '</div></div>';
  }

  function replayBoardAt(d, step) {
    var b = new Uint8Array(N * N);
    var lastMap = {};
    var lim = Math.max(0, Math.min(step, d.history.length));
    for (var i = 0; i < lim; i++) {
      var h = d.history[i];
      for (var j = 0; j < 3; j++) {
        b[h.cells[j].k] = h.owners[j] + 1;
        if (i === lim - 1) lastMap[h.cells[j].k] = j + 1;
      }
    }
    return { board: b, lastMap: lastMap, fives: lim === d.history.length ? d.fives : [[], []] };
  }

  function replayBarHtml(d) {
    if (d.phase !== 'end' || !d.history.length) return '';
    var total = d.history.length;
    var cur = (O.rplStep >= 0 && O.rplStep <= total) ? O.rplStep : total;
    var label = cur === 0 ? '시작 (0R)' : (cur + 'R / ' + total + 'R' + (cur === total ? ' (최종)' : ''));
    return '<div class="ux-rpl" id="omReplay"><div class="ux-rpl-top"><span>🎬 라운드 복기</span><b>' + label + '</b></div>'
      + '<div class="ux-rpl-bar">'
      + '<button type="button" class="ux-rpl-btn" data-om="rpl" data-s="0"' + (cur <= 0 ? ' disabled' : '') + ' title="처음">⏮</button>'
      + '<button type="button" class="ux-rpl-btn" data-om="rpl" data-s="' + Math.max(0, cur - 1) + '"' + (cur <= 0 ? ' disabled' : '') + ' title="이전 라운드">◀</button>'
      + '<input type="range" min="0" max="' + total + '" value="' + cur + '" data-omrpl="1" aria-label="라운드 복기 슬라이더">'
      + '<button type="button" class="ux-rpl-btn" data-om="rpl" data-s="' + Math.min(total, cur + 1) + '"' + (cur >= total ? ' disabled' : '') + ' title="다음 라운드">▶</button>'
      + '<button type="button" class="ux-rpl-btn" data-om="rpl" data-s="' + total + '"' + (cur >= total ? ' disabled' : '') + ' title="최종">⏭</button>'
      + '</div></div>';
  }

  function boardHtml(d) {
    var inRpl = d.phase === 'end' && O.rplStep >= 0 && O.rplStep < d.history.length;
    var rplSnap = inRpl ? replayBoardAt(d, O.rplStep) : null;
    var curBoard = rplSnap ? rplSnap.board : d.board;
    var canPick = d.phase === 'pick' && d.me >= 0 && d.selector === d.me;
    var previewCells = (canPick && O.previewPick && isValidPick(curBoard, O.previewPick)) ? lineCells(O.previewPick) : null;
    var previewMap = {};
    if (previewCells) {
      for (var pi = 0; pi < 3; pi++) previewMap[previewCells[pi].k] = pi + 1;
    }
    var bidMap = {};
    if (d.phase === 'bid' && d.cells) {
      for (var bi = 0; bi < 3; bi++) bidMap[d.cells[bi].k] = bi + 1;
    }
    var lastMap = {};
    if (rplSnap) {
      lastMap = rplSnap.lastMap;
    } else if (d.history.length) {
      var lastR = d.history[d.history.length - 1];
      for (var li = 0; li < 3; li++) lastMap[lastR.cells[li].k] = li + 1;
    }
    var animKey = O.epoch + '-' + d.history.length;
    var doStoneAnim = !inRpl && d.history.length > 0 && O.stoneAnimKey !== animKey;
    if (doStoneAnim) O.stoneAnimKey = animKey;
    var win5Set = {};
    if (d.phase === 'end' && !inRpl && d.fives) {
      [0, 1].forEach(function (s) {
        d.fives[s].forEach(function (line) {
          line.forEach(function (k) { win5Set[k] = 1; });
        });
      });
    }
    // 1번째 점(anchor)을 고른 상태라면, 클릭 시 3점 라인이 완성되는 가이드 점 계산
    var guideSet = {};
    var anchorKey = (canPick && O.anchor) ? cellKey(O.anchor.r, O.anchor.c) : -1;
    if (anchorKey >= 0 && !previewCells) {
      var thr = picksThrough(curBoard, O.anchor.r, O.anchor.c);
      for (var ti = 0; ti < thr.length; ti++) {
        var cs = lineCells(thr[ti]);
        for (var ci = 0; ci < 3; ci++) {
          if (cs[ci].k !== anchorKey) guideSet[cs[ci].k] = 1;
        }
      }
    }

    var colHdr = '<div class="omcols"><span></span>' + COLS.map(function (c) { return '<span>' + c + '</span>'; }).join('') + '</div>';
    var rowHdr = '<div class="omrows">' + Array.from({ length: N }, function (_, i) { return '<span>' + (i + 1) + '</span>'; }).join('') + '</div>';
    var cellsHtml = '';
    for (var r = 0; r < N; r++) {
      for (var c = 0; c < N; c++) {
        var k = cellKey(r, c);
        var st = curBoard[k];
        var cls = 'omcell';
        if (r === 0) cls += ' omt';   // 셸의 .t(수식 타일)·.guide(규칙 탭)와 겹치지 않는 이름을 쓴다
        if (r === N - 1) cls += ' b';
        if (c === 0) cls += ' l';
        if (c === N - 1) cls += ' r';
        if (STAR_SET[k]) cls += ' star';
        if (canPick && st === 0) cls += ' tap';
        if (anchorKey === k) cls += ' anchor';
        if (guideSet[k]) cls += ' omgd';
        if (previewMap[k]) cls += ' prev';
        if (bidMap[k]) cls += ' bidspot';
        var attr = (canPick && st === 0) ? (' data-om="cell" data-r="' + r + '" data-c="' + c + '"') : '';
        var inner = '';
        if (st === 1 || st === 2) {
          var owner = st - 1;
          var isNewDrop = doStoneAnim && lastMap[k];
          var sCls = 'omst ' + stoneCls(d, owner) + (lastMap[k] ? ' last' : '') + (isNewDrop ? ' drop' : '') + (win5Set[k] ? ' win5' : '');
          var stStyle = isNewDrop ? (' style="--si:' + (lastMap[k] - 1) + '"') : '';
          inner = '<span class="' + sCls + '"' + stStyle + '>' + (lastMap[k] && (d.phase !== 'end' || inRpl) ? NUM_BADGE[lastMap[k] - 1] : '') + '</span>';
        } else if (bidMap[k]) {
          inner = '<span class="ombadge">' + NUM_BADGE[bidMap[k] - 1] + '</span>';
        } else if (previewMap[k]) {
          inner = '<span class="ombadge prev">' + NUM_BADGE[previewMap[k] - 1] + '</span>';
        } else if (anchorKey === k) {
          inner = '<span class="ombadge anc">①</span>';
        } else if (guideSet[k]) {
          inner = '<span class="omguide"></span>';
        }
        cellsHtml += '<div class="' + cls + '"' + attr + '>' + inner + '</div>';
      }
    }
    return '<div class="omwrap">' + colHdr + '<div class="ommain">' + rowHdr + '<div class="omgrid" id="omGrid">' + cellsHtml + '</div></div></div>';
  }

  function bidPanelHtml(d) {
    if (d.phase !== 'bid' || d.me < 0) return '';
    var rKey = String(d.round);
    var already = !!O.rec.c[rKey];
    var avail = d.avail[d.me];
    var isSel = d.selector === d.me;
    var bid = already && O.rec.b[rKey] ? O.rec.b[rKey] : O.draftBid;
    var spent = bid[0] + bid[1] + bid[2];
    var rem = avail - spent;
    var carry = Math.floor(Math.max(0, rem) / 2);

    if (already) {
      var myTags = d.cells.map(function (c, i) {
        return '<span class="omlock"><b>' + NUM_BADGE[i] + ' ' + coordLabel(c.r, c.c) + '</b> ' + bid[i] + 'pt</span>';
      }).join('');
      return '<div class="ombid done"><div class="ombidhd"><b>비밀 배팅 완료 (암호 잠금됨)</b><small>상대의 배팅이 도착하면 즉시 공개·착수돼요</small></div><div class="omlocks">' + myTags + '</div><p class="omstat">사용 <b>' + spent + '</b> / ' + avail + ' pt · 잔여 ' + rem + ' pt → 다음 라운드 이월 <b>+' + carry + ' pt</b> (총 ' + (BASE_PT + carry) + ' pt)</p></div>';
    }

    var rows = d.cells.map(function (c, i) {
      var v = bid[i];
      var canDec = v > 1;
      var canInc = spent < avail;
      return '<div class="omslot"><div class="omslhd"><b>' + NUM_BADGE[i] + '</b><span>' + coordLabel(c.r, c.c) + '</span></div>'
        + '<div class="omstep">'
        + '<button type="button" class="ghost ombtn" data-om="adj" data-i="' + i + '" data-d="-1"' + (canDec ? '' : ' disabled') + '>−</button>'
        + '<strong class="omval">' + v + '</strong>'
        + '<button type="button" class="ghost ombtn" data-om="adj" data-i="' + i + '" data-d="1"' + (canInc ? '' : ' disabled') + '>+</button>'
        + '</div></div>';
    }).join('');

    var presets = '<div class="ompre">'
      + '<button type="button" class="ghost sm" data-om="pre" data-p="even">균등</button>'
      + '<button type="button" class="ghost sm" data-om="pre" data-p="save">1-1-1 아끼기</button>'
      + '<button type="button" class="ghost sm" data-om="pre" data-p="f0">① 집중</button>'
      + '<button type="button" class="ghost sm" data-om="pre" data-p="f1">② 집중</button>'
      + '<button type="button" class="ghost sm" data-om="pre" data-p="f2">③ 집중</button>'
      + '</div>';

    var tieNote = isSel
      ? '<span class="omtie warn">이번 라운드 출제자 · 동점 시 상대 돌 배치<i class="omwide"> (1pt 더 걸어야 승)</i></span>'
      : '<span class="omtie good">동점 우선권 보유 · 같은 포인트면 내 돌 배치!</span>';

    return '<div class="ombid" id="omBidBox">'
      + '<div class="ombidhd"><b>비밀 포인트 배팅</b>' + tieNote + '</div>'
      + '<div class="omslots">' + rows + '</div>'
      + presets
      + '<p class="omstat">사용 <b>' + spent + '</b> / ' + avail + ' pt · 남김 <b>' + rem + '</b> pt → 다음 이월 <b>+' + carry + ' pt</b><i class="omwide"> (다음 총 ' + (BASE_PT + carry) + ' pt)</i></p>'
      + '<button type="button" class="go" data-om="submitbid">비밀 배팅 확정</button>'
      + '</div>';
  }

  function endReviewHtml(d) {
    if (d.phase !== 'end' || !d.history.length) return '';
    var rows = d.history.map(function (h) {
      var cellsTxt = h.cells.map(function (c, i) {
        var ow = h.owners[i];
        return '<span class="omrvp">' + NUM_BADGE[i] + coordLabel(c.r, c.c) + ' <i class="omdot sm ' + stoneCls(d, ow) + '"></i>'
          + ' <small>' + h.bids[0][i] + ':' + h.bids[1][i] + (h.ties[i] ? ' 동' : '') + '</small></span>';
      }).join('');
      return '<tr><td>' + (h.round + 1) + 'R</td><td>' + A.esc(d.seats[h.selector].n) + '</td><td class="omrvc">' + cellsTxt + '</td><td>' + h.avail[0] + '→+' + h.carry[0] + '</td><td>' + h.avail[1] + '→+' + h.carry[1] + '</td></tr>';
    }).join('');
    return '<div class="omlog" id="omReview"><b>전체 라운드 배팅 복기 (종료 후 완전 공개)</b>'
      + '<div class="omtblw"><table class="omtbl"><thead><tr><th>R</th><th>출제</th><th>① · ② · ③ 결과 (' + A.esc(d.seats[0].n) + ':' + A.esc(d.seats[1].n) + ')</th><th>' + A.esc(d.seats[0].n) + ' pt</th><th>' + A.esc(d.seats[1].n) + ' pt</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }

  function roleBannerHtml(d) {
    var rNum = d.round + 1;
    if (d.phase === 'pick') {
      var selName = d.seats[d.selector].n;
      if (d.me === d.selector) {
        if (O.previewPick && isValidPick(d.board, O.previewPick)) {
          var cs = lineCells(O.previewPick);
          var lbl = cs.map(function (c, i) { return NUM_BADGE[i] + coordLabel(c.r, c.c); }).join(' · ');
          return '<div class="omrole my"><span class="omrb">ROUND ' + rNum + ' · ① 세 점 출제 확인</span><strong>' + lbl + ' — 이 3점으로 출제할까요?</strong><small>확정하면 두 사람 모두 이 3개 점에 비밀로 포인트를 배팅해요. 다른 칸을 눌러 다시 고를 수도 있어요.</small></div>';
        }
        if (O.anchor) {
          return '<div class="omrole my"><span class="omrb">ROUND ' + rNum + ' · ① 세 점 출제 (1/2)</span><strong>' + coordLabel(O.anchor.r, O.anchor.c) + '에서 뻗어 나갈 방향의 점을 누르세요</strong><small>초록 가이드 점 중 하나를 누르면 한 줄 3칸이 자동 선택돼요.</small></div>';
        }
        return '<div class="omrole my"><span class="omrb">ROUND ' + rNum + ' · ① 세 점 출제 차례</span><strong>가로·세로·대각선으로 이어진 빈 3점을 고르세요</strong><small>출제자는 동점이면 져요.<span class="omtouch"> 꾹 누른 뒤 손가락을 움직여 확대하고, 떼면 선택해요.</span></small></div>';
      }
      return '<div class="omrole wait"><span class="omrb">ROUND ' + rNum + ' · ① 세 점 출제 대기</span><strong>' + A.esc(selName) + ' 님이 세 점을 고르는 중이에요</strong><small>이번 라운드는 내가 비출제자이므로 같은 포인트를 걸면 내 돌이 놓여요!</small></div>';
    }
    if (d.phase === 'bid') {
      var cTxt = d.cells.map(function (c, i) { return NUM_BADGE[i] + coordLabel(c.r, c.c); }).join(' · ');
      var waitOpp = d.me >= 0 && !!O.rec.c[String(d.round)];
      var sub = d.me < 0
        ? '두 플레이어가 ' + cTxt + ' 에 비밀 포인트를 배팅하고 있어요.'
        : waitOpp
          ? '내 배팅이 암호 잠금됐어요. 상대 배팅이 완료되면 동시에 공개돼요.'
          : '각 점당 최소 1pt 이상, 남긴 포인트의 절반(버림)은 다음 라운드로 이월돼요.';
      return '<div class="omrole ' + (waitOpp ? 'wait' : 'bid') + '"><span class="omrb">ROUND ' + rNum + ' · ② 비밀 포인트 배팅</span><strong>대상 칸: ' + cTxt + '</strong><small>' + sub + '</small></div>';
    }
    var winTxt = d.alone ? (d.winners.length ? A.esc(d.seats[d.winners[0]].n) + ' 님 승리 (상대 이탈)' : '게임 종료')
      : d.draw ? (d.reason === 'full' ? '더 이상 3연속 빈 칸이 없어 무승부!' : '동시에 같은 개수의 5목 완성 — 무승부!')
      : A.esc(d.seats[d.winners[0]].n) + ' 님 승리! (정확히 5목 완성)';
    return '<div class="omrole end"><span class="omrb">GAME OVER · 총 ' + d.history.length + '라운드</span><strong>' + winTxt + '</strong><small>6목 이상(장목)은 인정되지 않으며, 아래에서 전체 라운드 배팅 내역을 복기할 수 있어요.</small></div>';
  }

  function showEndModal(d) {
    if (!A.showResult || O.role === 'S') return;
    var ord = d.seats.map(function (s, i) {
      var won = !d.draw && d.winners.indexOf(i) >= 0;
      var cnt5 = d.fives ? d.fives[i].length : 0;
      return {
        i: i, rank: d.draw ? 1 : (won ? 1 : 2),
        name: stoneSym(d, i) + ' ' + s.n,
        me: i === d.me,
        detail: d.alone ? (d.left[i] ? '중도 이탈' : '상대 이탈 승') : ('5목 ' + cnt5 + '줄 · 최종 ' + d.avail[i] + 'pt')
      };
    }).sort(function (a, b) { return a.rank - b.rank || a.i - b.i; });
    var listHtml = '<ol>' + ord.map(function (x) {
      return '<li class="' + (x.me ? 'me' : '') + '"><b>' + x.rank + '위</b><span>' + A.esc(x.name) + '</span><em>' + A.esc(x.detail) + '</em></li>';
    }).join('') + '</ol>';
    var out = d.me >= 0 && !!d.left[d.me];
    var title = d.alone ? (out ? '연결이 끊겨 졌어요' : '상대 이탈로 종료')
      : d.draw ? '무승부!'
      : d.me >= 0 ? (d.winners.indexOf(d.me) >= 0 ? '포인트 오목 승리!' : (d.seats[d.winners[0]].n + ' 님 승리! (패배)'))
      : (d.seats[d.winners[0]].n + ' 님 승리!');
    var sub = d.alone ? (out ? '연결이 3분 넘게 끊겨 이번 판에서는 빠졌어요.' : '상대가 방을 나갔어요.')
      : d.draw ? '총 ' + d.history.length + '라운드 접전 끝에 무승부로 끝났어요.'
      : '총 ' + d.history.length + '라운드 · 정확히 5목 완성으로 승부가 결정됐어요.';
    var canNew = O.solo === 'ai' || (O.role === 'A' && O.made);
    var acts = [];
    if (canNew) acts.push({ label: '다음 게임 진행', cls: 'go', onClick: function () { act('new'); } });
    acts.push({ label: '레벨 · 옵션 변경', cls: 'new', onClick: function () { if (A.openMake) A.openMake({ kind: 'omok', omMode: O.solo === 'ai' ? 'ai' : 'online', omLim: O.lim, diff: O.diff }); } });
    acts.push({ label: '대기실로 이동', cls: 'ghost', onClick: function () { leave().then(function () { A.showList(); }); } });
    var outcome = d.me < 0 ? '' : out && d.alone ? 'lose' : (d.draw ? 'draw' : (d.winners.indexOf(d.me) >= 0 ? 'win' : 'lose'));
    var share = '악마들의 계획 · 포인트 오목' + (O.solo === 'ai' ? ' (AI ' + DIFF[O.diff] + ')' : '') + '\n'
      + (outcome === 'draw' ? '무승부' : (outcome === 'win' ? '승리!' : '패배')) + ' · 총 ' + d.history.length + 'R'
      + (d.me >= 0 ? ' · 최종 보유 ' + d.avail[d.me] + 'pt' : '');
    A.showResult({
      key: 'omend-' + (O.code || 'solo') + '-' + O.epoch + '-' + O.seed,
      title: title,
      sub: sub,
      list: listHtml,
      stat: outcome ? { game: 'omok', outcome: outcome, diff: O.solo === 'ai' ? O.diff : '' } : null,
      shareText: share,
      actions: acts
    });
  }

  function shiftPickOptions(board, pk) {
    if (!pk || !isValidPick(board, pk)) return { back: null, fwd: null };
    var back = [pk[0] - pk[2], pk[1] - pk[3], pk[2], pk[3]];
    var fwd = [pk[0] + pk[2], pk[1] + pk[3], pk[2], pk[3]];
    return {
      back: isValidPick(board, back) ? back : null,
      fwd: isValidPick(board, fwd) ? fwd : null
    };
  }

  function patchBidBox() {
    var box = $('omBidBox');
    if (!box) { render(); return; }
    var d = view();
    if (d.phase !== 'bid' || d.me < 0) { render(); return; }
    var tmp = document.createElement('div');
    tmp.innerHTML = bidPanelHtml(d);
    if (tmp.firstChild && box.parentNode) box.parentNode.replaceChild(tmp.firstChild, box);
    else render();
  }

  // 짧은 탭과 스크롤은 그대로 둔다. 길게 누른 경우에만 손을 뗀 위치를 한 번 선택한다.
  var lens = null;
  function closeLens() {
    if (!lens) return;
    clearTimeout(lens.timer);
    if (lens.box) lens.box.remove();
    lens = null;
  }
  function moveLens(touch) {
    var x = touch.clientX, y = touch.clientY, box = lens.box;
    var hit = document.elementFromPoint(x, y);
    var cell = hit && hit.closest('.omcell');
    if (!cell || cell.parentNode !== lens.grid) cell = null;
    box.style.left = Math.max(60, Math.min(innerWidth - 60, x)) + 'px';
    box.style.top = (y > 210 ? y - 157 : y + 42) + 'px';
    if (lens.cell === cell) return;
    lens.cell = cell;
    if (!cell) { box.textContent = '선택 취소'; return; }
    var key = Array.prototype.indexOf.call(lens.grid.children, cell);
    var r = Math.floor(key / N), c = key % N;
    box.textContent = coordLabel(r, c) + (cell.dataset.om ? '' : ' · 선택 불가');
    var mini = document.createElement('div');
    nearbyCells(r, c).forEach(function (k) {
      var tile = k < 0 ? document.createElement('span') : lens.grid.children[k].cloneNode(true);
      tile.removeAttribute('data-om');
      mini.appendChild(tile);
    });
    box.appendChild(mini);
  }
  function bindLens(grid) {
    grid.addEventListener('touchstart', function (e) {
      closeLens();
      if (e.touches.length !== 1) return;
      var t = e.touches[0];
      lens = { grid: grid, x: t.clientX, y: t.clientY };
      lens.timer = setTimeout(function () {
        if (!grid.isConnected || !on()) return closeLens();
        var box = lens.box = document.createElement('div');
        box.className = 'omlens';
        box.setAttribute('aria-hidden', 'true');
        document.body.appendChild(box);
        moveLens(t);
      }, 280);
    }, { passive: true });
    grid.addEventListener('touchmove', function (e) {
      if (!lens) return;
      if (e.touches.length !== 1 || !e.cancelable) return closeLens();
      var t = e.touches[0];
      if (!lens.box) {
        if (Math.hypot(t.clientX - lens.x, t.clientY - lens.y) > 7) closeLens();
        return;
      }
      e.preventDefault();
      moveLens(t);
    }, { passive: false });
    grid.addEventListener('touchend', function (e) {
      if (!lens || !lens.box) return closeLens();
      e.preventDefault();
      moveLens(e.changedTouches[0]);
      var cell = lens.cell;
      closeLens();
      if (cell && cell.dataset.om === 'cell' && grid.isConnected) act('cell', cell);
    }, { passive: false });
    grid.addEventListener('touchcancel', closeLens);
    grid.addEventListener('contextmenu', function (e) { if (lens) e.preventDefault(); });
  }
  document.addEventListener('visibilitychange', closeLens);

  function render() {
    if (!on()) return;
    closeLens();
    var d = view(), who = '', board = '', ctrl = '', info = '';
    if (d.phase === 'connecting' || d.phase === 'noroom' || d.phase === 'wait' || d.phase === 'full') {
      var msg = d.phase === 'connecting' ? '포인트 오목 방에 연결하는 중…'
        : d.phase === 'noroom' ? '연결하지 못했어요. 잠시 후 다시 시도해 주세요.'
        : d.pw ? '비밀번호가 필요한 방이에요'
        : d.phase === 'full' ? '이미 가득 찼거나 시작된 방이에요.'
        : '방장을 기다리는 중…';
      board = '<div class="curtain"><p class="invite">' + msg + '</p>'
        + (d.phase === 'wait' && O.role === 'B' ? '<small>방장이 다른 앱을 보고 있으면 조금 걸려요. 3분 동안 소식이 없으면 목록으로 돌아가요.</small>' : d.pw ? '<small>목록에서 이 방을 고르면 비밀번호를 넣을 수 있어요. 구경은 비밀번호 없이 할 수 있어요.</small>' : '')
        + (d.phase === 'full' ? '<button type="button" class="go" data-om="watch">관전하기</button>' : '')
        + '<button type="button" class="ghost" data-om="leave">목록으로</button></div>';
      A.paint(who, board, ctrl, info); return;
    }
    if (d.phase === 'lobby') {
      var list = d.list || [];
      who = '포인트 오목 · ' + A.esc(O.rn || '대기실') + ' (' + list.length + '/' + MAXP + '명)';
      var rows = list.map(function (s, i) {
        return '<div class="omseat"><i class="omdot ' + (i === 0 ? 'blk' : 'wht') + '"></i>' + avTag(s.a, s.n, 'sm') + A.esc(s.n) + (i === 0 ? '<small>방장</small>' : '<small>참가</small>') + '</div>';
      }).join('');
      var canGo = O.role === 'A' && list.length >= 2;
      board = '<div class="curtain"><p class="invite">' + A.esc(O.rn || '포인트 오목') + '</p>'
        + '<small>15×15 오목판 · 기본 10pt + 잔여 절반 이월 · 단계마다 ' + O.lim + '분</small>'
        + '<div class="omlist">' + (rows || '<small class="empty">참가자를 기다리고 있어요…</small>') + '</div>'
        + (O.role === 'A' ? '<button type="button" class="go" data-om="go"' + (canGo ? '' : ' disabled') + '>' + (canGo ? '게임 시작' : '상대 입장 대기 중 (1/2)') + '</button><button type="button" class="ghost" data-om="copy">초대 링크 보내기</button>' : '<small class="omnote">방장이 시작할 때까지 기다려 주세요…</small>')
        + '<div class="omrules"><b>포인트 오목 규칙 요약</b>'
        + '<span>· 매 라운드 출제자가 <b>한 줄 3칸</b>을 고르고, 두 사람이 비밀로 포인트를 배팅해요.</span>'
        + '<span>· 더 많이 건 칸에 내 돌 배치! <b>동점 시 비출제자</b>의 돌이 놓여요.</span>'
        + '<span>· 남긴 포인트의 <b>절반(버림)</b>이 다음 라운드에 이월돼요. (기본 10pt)</span>'
        + '<span>· 가로·세로·대각선으로 <b>정확히 5목</b>을 먼저 만들면 승리! (6목 이상 장목 불인정)</span></div>'
        + '<button type="button" class="ghost" data-om="leave">그만하기</button></div>';
      info = '';
      A.paint(who, board, ctrl, info); return;
    }

    var modeTag = O.solo === 'ai' ? ('AI 대전 (' + DIFF[O.diff] + ')') : (O.role === 'S' ? '관전 중' : A.esc(O.rn || '온라인 대전'));
    var topG = (d.phase === 'pick' || d.phase === 'bid')
      ? { id: 'omGauge', clock: O.gKey||null, f: leftFrac(), ms: msLeft(), label: d.phase === 'pick' ? '3점 출제 남은 시간' : '비밀 배팅 남은 시간' }
      : null;
    who = '포인트 오목 · ' + modeTag + ' · ' + (d.round + 1) + 'R';

    var pickActs = '';
    if (d.phase === 'pick' && d.me >= 0 && d.selector === d.me) {
      if (O.previewPick && isValidPick(d.board, O.previewPick)) {
        var sh = shiftPickOptions(d.board, O.previewPick);
        pickActs = '<div class="omacts">'
          + (sh.back ? '<button type="button" class="ghost sm" data-om="shift" data-s="-1">◀ 한 칸</button>' : '')
          + '<button type="button" class="go" data-om="confirmpick">이 3점으로 출제 확정</button>'
          + (sh.fwd ? '<button type="button" class="ghost sm" data-om="shift" data-s="1">한 칸 ▶</button>' : '')
          + '<button type="button" class="ghost sm" data-om="clearpick">다시 고르기</button></div>';
      } else if (O.anchor) {
        pickActs = '<div class="omacts"><small>초록 점 하나를 누르면 세 점이 정해져요</small><button type="button" class="ghost sm" data-om="clearpick">선택 취소</button></div>';
      } else {
        pickActs = '<div class="omacts"><small>한 줄로 이어진 빈 점 3개를 고르세요</small></div>';
      }
    }

    var legendHtml = '<div class="omleg"><span><i class="omdot sm blk"></i> <b>흑돌</b>(1R 출제)</span><span><i class="omdot sm wht"></i> <b>백돌</b>(1R 동점우선)</span><span><b>정확히 5목</b> 승 (6목 불인정)</span></div>';
    board = '<div class="omlayout' + (d.me >= 0 && d.phase !== 'end' ? ' play' : '') + '">'
      + '<div class="omleft">' + boardHtml(d) + legendHtml + '</div>'
      + '<div class="omright">' + scoreBarHtml(d) + roleBannerHtml(d) + replayBarHtml(d) + pickActs + bidPanelHtml(d) + prevSummaryHtml(d) + '</div>'
      + '</div>'
      + endReviewHtml(d);

    var canNew = O.solo === 'ai' || (O.role === 'A' && O.made);
    if (d.phase === 'end') {
      ctrl = '<button type="button" class="go" data-om="result">결과 보기</button>'
        + (canNew ? '<button type="button" class="ghost" data-om="new">새 게임</button>' : '')
        + '<button type="button" class="ghost" data-om="leave">그만하기</button>';
      var sig = O.epoch + '-' + d.history.length + '-' + d.winners.join(',');
      if (O.sig !== sig) { O.sig = sig; showEndModal(d); }
    } else {
      ctrl = '<button type="button" class="ghost" data-om="leave">' + (O.role === 'S' ? '관전 끝내기' : '그만하기') + '</button>';
    }
    info = '';
    A.paint(who, board, ctrl, info, false, {}, topG);
    var grid = $('omGrid');
    if (grid && d.phase === 'pick' && d.me >= 0 && d.selector === d.me) bindLens(grid);
    if (topG) A.setGauge('omGauge', leftFrac(), msLeft());
    showTurn(d);
  }
  /* 폰: 내가 고르거나 걸 차례가 시작될 때 한 번, 판이나 확정 단추가 가려져 있으면 보일 만큼만 올린다 */
  function showTurn(d) {
    var key = O.epoch + '-' + d.round + '-' + d.phase, box = window.innerWidth < 768 && O.turnSeen !== key && document.querySelector('.ombid:not(.done),.omacts');
    if (!box) return;
    O.turnSeen = key;
    var w = document.querySelector('.omwrap').getBoundingClientRect(), b = box.getBoundingClientRect(), chat = document.querySelector('.ux-rbar:not([hidden])');
    var up = d.phase === 'bid' ? w.bottom + 6 - b.top : b.bottom + 6 - (chat ? chat.getBoundingClientRect().top : window.innerHeight);
    up = Math.min(up, w.top - $('topGauge').getBoundingClientRect().bottom - 5);
    if (up > 0) window.scrollBy({ top: up, behavior: window.matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  }

  function act(a, el) {
    if (!on()) return;
    if (a === 'leave') {
      var d0 = view();
      var playing = O.role !== 'S' && (d0.phase === 'pick' || d0.phase === 'bid');
      if (playing && A.confirmNav) {
        A.confirmNav('게임을 그만할까요?', '진행 중인 포인트 오목을 그만하면 패배 처리돼요.', '그만하기', function () { leave().then(function () { A.showList(); }); });
        return;
      }
      leave().then(function () { A.showList(); });
      return;
    }
    if (a === 'watch') { start('S', O.code); return; }
    if (a === 'copy') { root.SSDUX.inviteFriend('포인트 오목', joinUrl(), A.say); return; }
    if (a === 'result') { if (A.reopenResult) A.reopenResult(); return; }
    if (a === 'rpl') {
      var dRpl = view();
      if (dRpl.phase === 'end' && dRpl.history.length) {
        var s = Math.max(0, Math.min(dRpl.history.length, +el.dataset.s));
        O.rplStep = s;
        if (root.SSDUX) root.SSDUX.sfx('tap');
        render();
      }
      return;
    }
    if (a === 'go' && O.role === 'A' && O.ok.length >= 2 && O.go !== O.epoch) {
      O.seats = O.ok.slice(0, MAXP); O.seatsEp = O.epoch; O.go = O.epoch;
      O.seed = +window.__omSeed || (((Math.random() * 1e9) | 0) + 1);
      commit(); return;
    }
    if (a === 'new') {
      if (O.solo === 'ai') {
        O.epoch++; O.rec = newRec(); O.ai = { rec: newRec() };
        O.seed = +window.__omSeed || (((Math.random() * 1e9) | 0) + 1);
        O.seatsEp = O.epoch; O.go = O.epoch; O.gKey = ''; O.gAt = 0; O.sig = ''; O.bidKey = '';
        O.anchor = null; O.previewPick = null;
        if (A.showResult) A.showResult(null);
        commit(); return;
      }
      if (O.role === 'A' && O.made) {
        var gone = O.lost;
        reset(O.epoch + 1);
        O.ok = O.ok.filter(function (s, i) { return i === 0 || !gone[s.p] && !(O.cache[s.p] && O.cache[s.p].left); });
        O.sig = '';
        if (A.showResult) A.showResult(null);
        commit(); return;
      }
    }

    var d = view();
    if (d.me < 0) return;

    if (d.phase === 'pick' && d.selector === d.me) {
      if (a === 'clearpick') { O.anchor = null; O.previewPick = null; render(); return; }
      if (a === 'shift' && O.previewPick) {
        var step = +el.dataset.s === -1 ? -1 : 1;
        var shifted = [O.previewPick[0] + step * O.previewPick[2], O.previewPick[1] + step * O.previewPick[3], O.previewPick[2], O.previewPick[3]];
        if (isValidPick(d.board, shifted)) { O.previewPick = shifted; render(); }
        return;
      }
      if (a === 'cell') {
        var r = +el.dataset.r, c = +el.dataset.c;
        if (!inBounds(r, c) || d.board[cellKey(r, c)] !== 0) return;
        if (root.SSDUX) root.SSDUX.sfx('tap');
        // 이미 미리보기가 있거나 anchor가 없으면 새로 anchor 지정
        if (!O.anchor || O.previewPick) {
          var thr = picksThrough(d.board, r, c);
          if (!thr.length) { A.say('이 점으로는 한 줄 3칸을 만들 수 없어요', 'bad'); return; }
          O.anchor = { r: r, c: c }; O.previewPick = null;
          render(); return;
        }
        // 같은 점 다시 클릭 시 취소
        if (O.anchor.r === r && O.anchor.c === c) { O.anchor = null; O.previewPick = null; render(); return; }
        var pk = pickFromTwo(d.board, O.anchor.r, O.anchor.c, r, c);
        if (pk) {
          O.previewPick = pk;
          render(); return;
        }
        // 다른 방향의 새 시작점으로 재선택
        if (picksThrough(d.board, r, c).length) {
          O.anchor = { r: r, c: c }; O.previewPick = null;
          render(); return;
        }
        A.say('한 줄로 이어진 빈 점 3개를 골라 주세요', 'bad');
        return;
      }
      if (a === 'confirmpick' && O.previewPick && isValidPick(d.board, O.previewPick)) {
        O.rec.p[String(d.round)] = O.previewPick.slice();
        O.anchor = null; O.previewPick = null;
        bump(); commit(); return;
      }
    }

    if (d.phase === 'bid' && !O.rec.c[String(d.round)]) {
      var avail = d.avail[d.me];
      if (a === 'adj') {
        var idx = +el.dataset.i, delta = +el.dataset.d;
        if (idx < 0 || idx > 2) return;
        var next = O.draftBid.slice();
        var nv = next[idx] + delta;
        var sumOther = next[0] + next[1] + next[2] - next[idx];
        if (nv >= 1 && sumOther + nv <= avail) {
          next[idx] = nv; O.draftBid = next; if (root.SSDUX) root.SSDUX.sfx('tap'); patchBidBox();
        }
        return;
      }
      if (a === 'pre') {
        if (root.SSDUX) root.SSDUX.sfx('tap');
        var pt = el.dataset.p;
        if (pt === 'save') O.draftBid = [1, 1, 1];
        else if (pt === 'even') O.draftBid = defaultDraft(avail);
        else if (pt === 'f0') O.draftBid = [Math.max(1, avail - 2), 1, 1];
        else if (pt === 'f1') O.draftBid = [1, Math.max(1, avail - 2), 1];
        else if (pt === 'f2') O.draftBid = [1, 1, Math.max(1, avail - 2)];
        patchBidBox(); return;
      }
      if (a === 'submitbid') {
        if (!isValidBid(O.draftBid, avail)) { A.say('각 점당 1pt 이상, 보유 포인트 이하로 걸어 주세요', 'bad'); return; }
        submitMyBid(String(d.round), O.draftBid);
        return;
      }
    }
  }

  document.addEventListener('click', function (e) {
    if (!on() || !e.target.closest) return;
    var b = e.target.closest('[data-om]');
    if (b && !b.disabled) act(b.dataset.om, b);
  });
  document.addEventListener('input', function (e) {
    if (!on() || !e.target || !e.target.dataset || !e.target.dataset.omrpl) return;
    var d = view();
    if (d.phase === 'end' && d.history.length) {
      O.rplStep = Math.max(0, Math.min(d.history.length, +e.target.value));
      render();
    }
  });
  document.addEventListener('keydown', function (e) {
    if (!on() || (e.target && e.target.tagName === 'INPUT') || e.ctrlKey || e.metaKey || e.altKey) return;
    var d = view();
    if (d.phase === 'end' && d.history.length) {
      var cur = (O.rplStep >= 0 && O.rplStep <= d.history.length) ? O.rplStep : d.history.length;
      if (e.key === 'ArrowLeft') { e.preventDefault(); O.rplStep = Math.max(0, cur - 1); if (root.SSDUX) root.SSDUX.sfx('tap'); render(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); O.rplStep = Math.min(d.history.length, cur + 1); if (root.SSDUX) root.SSDUX.sfx('tap'); render(); }
      return;
    }
    if (d.me < 0) return;
    if (d.phase === 'pick' && d.selector === d.me) {
      if (e.key === 'Escape' && (O.anchor || O.previewPick)) { act('clearpick'); return; }
      if (e.key === 'ArrowLeft' && O.previewPick) { e.preventDefault(); act('shift', { dataset: { s: '-1' } }); return; }
      if (e.key === 'ArrowRight' && O.previewPick) { e.preventDefault(); act('shift', { dataset: { s: '1' } }); return; }
      if (e.key === 'Enter' && O.previewPick) { e.preventDefault(); act('confirmpick'); return; }
    } else if (d.phase === 'bid' && !O.rec.c[String(d.round)] && e.key === 'Enter') {
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
      e.preventDefault(); act('submitbid');
    }
  });

  var CSS = 'body.omok .pad,body.omok .set{display:none}'
    + 'body.omok .wrap{max-width:740px}body.omok .box{padding:14px 10px 12px}'
    + 'body.omok .who{min-height:52px;display:flex;flex-direction:column;justify-content:center}'
    + '.omlayout{display:flex;flex-direction:column}.omleft,.omright{display:contents}'
    + '.omsc{order:1;display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-bottom:10px}'
    + '.omrole{order:2}.omwrap{order:3}.omacts{order:4}.ombid{order:5}.omprev{order:6}.omlayout .ux-rpl{order:7}.omleg{order:8}'
    + '.omp{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border:.5px solid var(--line);border-radius:999px;font-size:14px;color:var(--ink);background:var(--panel2)}'
    + '.omp b{color:var(--accent-text);font:700 15.5px/1 var(--font);font-variant-numeric:tabular-nums}.omp b em{font-style:normal;font-size:11.5px;color:#6be088}'
    + '.omp small{color:var(--sub);font-size:11px;font-weight:600}.omp small.sel{color:var(--accent-text)}.omp small.tie{color:#6be088}.omp small.ok{color:#6be088}'
    + '.omp.me{border-color:var(--accent)}.omp.turn{box-shadow:0 0 0 1px var(--accent),0 0 12px rgba(10,132,255,.25);background:rgba(10,132,255,.14)}.omp.win{border-color:var(--accent);background:rgba(10,132,255,.2)}.omp.away{opacity:.5}'
    + '.omdot{display:inline-block;width:13px;height:13px;border-radius:50%;flex:none;vertical-align:middle}'
    + '.omdot.sm{width:11px;height:11px}'
    + '.omdot.blk{background:radial-gradient(circle at 35% 30%,#555,#111 65%,#000);border:1.5px solid #8a8a98}'
    + '.omdot.wht{background:radial-gradient(circle at 35% 30%,#fff,#e4e0d5 70%,#b8b2a2);border:1.5px solid #8d877a}'
    + '.omrole{max-width:640px;min-height:84px;align-content:center;margin:0 auto 9px;padding:11px 14px;border:.5px solid var(--line);border-left:4px solid var(--accent);border-radius:14px;background:var(--panel2);text-align:left;display:grid;gap:3px}'
    + '.omrole.my{border-left-color:var(--g);background:linear-gradient(135deg,rgba(48,209,88,.14),var(--panel2))}'
    + '.omrole.bid{border-left-color:var(--accent);background:linear-gradient(135deg,rgba(10,132,255,.16),var(--panel2))}'
    + '.omrole.wait{border-left-color:rgba(142,142,147,.6)}.omrole.end{border-left-color:var(--accent)}'
    + '.omrb{font-size:11px;font-weight:700;color:var(--accent-text)}.omrole.my .omrb{color:#6be088}'
    + '.omrole strong{font:700 15px/1.3 var(--font);color:#fff}.omrole small{font-size:12.5px;color:var(--sub);line-height:1.4}'
    + '.omprev{max-width:640px;margin:0 auto 9px;padding:9px 12px;border:.5px solid var(--line);border-radius:14px;background:#141416;display:grid;gap:5px;text-align:left}'
    + '.omprev-win{padding:6px 10px;border-radius:10px;border:.5px solid rgba(10,132,255,.45);background:rgba(10,132,255,.14);font-size:12.5px;color:#fff}'
    + '.omprevh{font-size:11.5px;font-weight:700;color:var(--accent-text)}'
    + '.omprevi{display:flex;flex-wrap:wrap;gap:6px}'
    + '.ompi{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;background:var(--panel2);border:.5px solid var(--line);font-size:12px;color:var(--ink)}'
    + '.ompi.won{border-color:rgba(53,201,139,.5);background:rgba(53,201,139,.1)}'
    + '.ompi b{color:var(--gold2)}.ompi small{color:var(--sub);font-size:11px}'
    + '.omacts{display:flex;gap:8px;justify-content:center;align-items:center;flex-wrap:wrap;min-height:44px;margin:6px 0 9px}.omacts small{color:var(--sub);font-size:13px}'
    + '.omwrap{width:100%;max-width:620px;margin:0 auto 10px;user-select:none;overscroll-behavior:contain}'
    + '.omcols{display:grid;grid-template-columns:18px repeat(15,1fr);margin-bottom:2px;padding:0 5px;font-size:10.5px;color:var(--sub);text-align:center;font-weight:700}'
    + '.ommain{display:grid;grid-template-columns:18px 1fr;align-items:stretch}'
    + '.omrows{display:grid;grid-template-rows:repeat(15,1fr);padding:5px 0;font-size:10.5px;color:var(--sub);align-items:center;justify-items:center;font-weight:700}'
    + '.omgrid{display:grid;grid-template-columns:repeat(15,1fr);grid-template-rows:repeat(15,1fr);aspect-ratio:1/1;padding:5px;border:1.5px solid rgba(218,186,120,.55);border-radius:14px;background:linear-gradient(145deg,#3a2d1b,#261d11);box-shadow:0 8px 26px rgba(0,0,0,.5);touch-action:manipulation}'
    + '.omcell{position:relative;display:flex;align-items:center;justify-content:center}'
    + '.omtouch{display:none}@media (any-pointer:coarse){.omtouch{display:inline}.omgrid{-webkit-touch-callout:none;user-select:none}}'
    + '.omlens{position:fixed;transform:translateX(-50%);z-index:90;pointer-events:none;width:112px;padding:5px;color:#fff3cd;background:#241c12;border:2px solid var(--gold);border-radius:12px;text-align:center;font:700 13px/18px sans-serif;box-shadow:0 4px 16px #0009}'
    + '.omlens>div{display:grid;grid-template:repeat(3,32px)/repeat(3,32px);justify-content:center}.omlens .omcell:nth-child(5){outline:2px solid #ffe58a;border-radius:50%;background:#806329}.omlens .omst{animation:none}'
    + '.omcell::before{content:"";position:absolute;left:0;right:0;top:50%;height:1px;background:rgba(218,186,120,.38);pointer-events:none}'
    + '.omcell::after{content:"";position:absolute;top:0;bottom:0;left:50%;width:1px;background:rgba(218,186,120,.38);pointer-events:none}'
    + '.omcell.l::before{left:50%}.omcell.r::before{right:50%}.omcell.omt::after{top:50%}.omcell.b::after{bottom:50%}'
    + '.omcell.star{background:radial-gradient(circle at center,rgba(236,215,164,.75) 0 2.5px,transparent 3px)}'
    + '.omcell.tap{cursor:pointer}.omcell.tap:hover{background:radial-gradient(circle at center,rgba(236,215,164,.26) 0 42%,transparent 46%)}'
    + '.omst{position:relative;z-index:2;width:82%;height:82%;border-radius:50%;display:flex;align-items:center;justify-content:center;font:900 clamp(9px,2.2vw,13px)/1 sans-serif;box-shadow:0 2px 5px rgba(0,0,0,.6)}'
    + '.omst.blk{background:radial-gradient(circle at 32% 28%,#5a5a68,#17171f 62%,#050507);border:1px solid #6b6b7a;color:#f5df9e}'
    + '.omst.wht{background:radial-gradient(circle at 32% 28%,#ffffff,#ebe6da 65%,#bdb6a4);border:1px solid #8a8375;color:#2b2314}'
    + '.omst.last{box-shadow:0 0 0 2px var(--gold2),0 2px 8px rgba(236,215,164,.65)}'
    + '.omst.drop{animation:omplace .32s cubic-bezier(.2,.85,.3,1) both;animation-delay:calc(var(--si,0) * 120ms)}'
    + '@keyframes omplace{from{opacity:0;transform:translateY(-14px)}to{opacity:1;transform:none}}'
    + '.omst.win5{box-shadow:0 0 0 2.5px #ffe58a,0 0 12px rgba(255,224,120,.95)!important}'
    + '.ombadge{position:relative;z-index:3;width:82%;height:82%;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(200,164,92,.92);color:#141008;font:900 clamp(10px,2.5vw,15px)/1 sans-serif;border:1.5px solid #fff3cf;box-shadow:0 0 8px rgba(236,215,164,.7)}'
    + '.ombadge.prev{background:rgba(53,201,139,.92);color:#091a12;border-color:#c9ffe8;box-shadow:0 0 10px rgba(53,201,139,.75)}'
    + '.ombadge.anc{background:#35c98b;color:#081911;border-color:#fff}'
    + '.omguide{position:relative;z-index:2;width:44%;height:44%;border-radius:50%;background:rgba(127,224,179,.75);border:1.5px solid #d4ffec;box-shadow:0 0 6px rgba(53,201,139,.7)}'
    + '.ombid{max-width:620px;margin:0 auto 10px;padding:12px 14px;border:.5px solid rgba(10,132,255,.5);border-radius:16px;background:var(--panel2);display:grid;gap:10px}'
    + '.ombid.done{border-color:rgba(48,209,88,.45);background:linear-gradient(180deg,rgba(48,209,88,.08),#1c1c1e)}'
    + '.ombidhd{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}'
    + '.ombidhd b{font:700 15px/1.2 var(--font);color:#fff}.ombidhd small{font-size:12px;color:var(--sub)}'
    + '.omtie{font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:999px}'
    + '.omtie.warn{background:rgba(255,69,58,.16);color:#ff8a82;border:.5px solid rgba(255,69,58,.45)}'
    + '.omtie.good{background:rgba(48,209,88,.15);color:#6be088;border:.5px solid rgba(48,209,88,.45)}'
    + '.omwide{font-style:normal}'
    + '.omslots{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}'
    + '.omslot{padding:9px 8px;border:.5px solid var(--line);border-radius:12px;background:#141416;display:grid;gap:7px;justify-items:center}'
    + '.omslhd{display:flex;align-items:center;gap:5px;font-size:13.5px;color:var(--ink)}.omslhd b{color:var(--accent-text);font-size:16px}'
    + '.omstep{display:flex;align-items:center;gap:8px}'
    + '.ombtn{min-width:38px;min-height:38px;padding:0;font-size:18px;font-weight:700;line-height:1}'
    + '.omval{min-width:26px;text-align:center;font:800 20px/1 var(--font);color:#fff;font-variant-numeric:tabular-nums}'
    + '.ompre{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}'
    + '.ompre .sm{min-height:36px;padding:0 11px;font-size:12.5px}'
    + '.omstat{margin:0;font-size:13px;color:var(--sub);text-align:center}.omstat b{color:var(--accent-text)}'
    + '.omlocks{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}'
    + '.omlock{padding:5px 10px;border-radius:999px;background:rgba(48,209,88,.12);border:.5px solid rgba(48,209,88,.45);font-size:13px;color:var(--ink)}.omlock b{color:#6be088}'
    + '.omlog{max-width:620px;margin:10px auto 12px;padding:12px 13px;border:.5px solid var(--line);border-radius:14px;background:#141416;text-align:left;display:grid;gap:8px}'
    + '.omlog>b{font:700 14.5px/1.2 var(--font);color:var(--accent-text)}'
    + '.omtblw{overflow-x:auto}'
    + '.omtbl{width:100%;border-collapse:collapse;font-size:12px;color:var(--ink)}'
    + '.omtbl th,.omtbl td{padding:6px 6px;border-bottom:1px solid #242432;text-align:center;white-space:nowrap}'
    + '.omtbl th{color:var(--sub);font-weight:700}.omrvc{text-align:left!important;white-space:normal!important}'
    + '.omrvp{display:inline-flex;align-items:center;gap:3px;margin-right:7px;font-size:11.5px}.omrvp small{color:var(--sub)}'
    + '.omleg{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;font-size:12px;color:var(--sub);margin:6px 0 8px}.omleg b{color:var(--gold2)}'
    + '.omlist{display:grid;gap:6px;width:100%;max-width:340px;margin:8px auto}'
    + '.omseat{display:flex;align-items:center;gap:8px;padding:9px 12px;border:.5px solid var(--line);border-radius:12px;background:#141416;font-size:14px}'
    + '.omseat small{margin-left:auto;color:var(--accent-text);font-size:11px;font-weight:700}'
    + '.omnote{text-align:center;color:var(--sub);font-size:13.5px;margin:6px 0}'
    + '.omrules{display:grid;gap:5px;text-align:left;max-width:460px;padding:12px 14px;border:.5px solid var(--line);border-radius:14px;background:#141416;font-size:13px;color:var(--sub);line-height:1.45;margin:6px auto}'
    + '.omrules b{color:var(--accent-text)}.omrules>b{font:700 14px/1.2 var(--font);margin-bottom:2px}'
    + '@media (max-width:480px){.omcols{font-size:10px}.omrows{font-size:10px}.omgrid{padding:3px}.omslots{gap:5px}.omslot{padding:7px 4px}.omstep{gap:3px}.ombtn{min-width:32px;min-height:40px;font-size:17px}.omval{min-width:20px;font-size:17px}}'
    // 폰: 배팅 칸을 낮게 줄여 화면 아래에 붙인다. 판을 보면서 걸고 확정까지 할 수 있게
    // 배팅 칸이 없는 단계에도 그 자리를 비워 두어 단계가 바뀔 때 판이 오르내리지 않는다
    + '@media (max-width:767px) and (orientation:portrait){.omrole{min-height:101px}.omlayout.play{min-height:calc(100vw + 447px)}.ombid:not(.done){position:sticky;bottom:0;z-index:20;width:100%;padding:8px 10px calc(8px + env(safe-area-inset-bottom));gap:6px;box-shadow:0 -10px 26px rgba(0,0,0,.55)}'
    + '.ombid:not(.done) .ombidhd{justify-content:center}.ombid:not(.done) .ombidhd b,.ombid:not(.done) .omwide{display:none}'
    + '.ombid:not(.done) .omslot{padding:5px 4px;gap:3px}.ombid:not(.done) .ompre{flex-wrap:nowrap;gap:4px}.ombid:not(.done) .ompre .sm{flex:1 1 auto;padding:0 5px;font-size:12px;white-space:nowrap}.ombid:not(.done) .omstat{font-size:12.5px}'
    + 'body:has(.ux-rbar:not([hidden])) .ombid:not(.done) .go{margin-right:84px}}'
    + '@media (max-width:389px){.omrole{min-height:120px}}'
    + '@media (min-width:768px){body.omok .wrap{max-width:980px}body.omok .box{padding:12px 14px 10px}'
    + '.omlayout{display:grid;grid-template-columns:minmax(0,1fr) 316px;gap:14px;align-items:start}'
    + '.omleft,.omright{display:grid;gap:8px;align-content:start}'
    + '.omsc,.omrole,.omprev,.omacts,.omwrap,.ombid,.omleg,.omlayout .ux-rpl{order:initial;max-width:none;width:100%;margin:0}'
    + '.omwrap{max-width:min(100%,calc(100dvh - 205px));margin:0 auto}'
    + '.omsc{justify-content:flex-start}.omp{flex:1;justify-content:center;padding:5px 8px;font-size:13px}'
    + '.omrole{min-height:74px;padding:8px 11px}.omrole strong{font-size:14px}.omrole small{font-size:12px}'
    + '.omacts{margin:0}.omacts small{display:none}.omacts .go{width:100%;min-height:42px;font-size:15.5px}'
    + '.ombid{padding:10px 11px;gap:8px}.omslots{gap:6px}.omslot{padding:7px 5px}.omstep{gap:3px}.ombtn{min-width:34px;min-height:38px;font-size:17px}.omval{min-width:20px;font-size:18px}'
    + '.omprev{padding:7px 10px}.omleg{margin-top:4px;font-size:11.5px}.omlog{max-width:none;margin-top:10px}}'
    + '@media (min-width:1080px){body.omok .wrap{max-width:1180px}body.omok .box{padding:14px 18px 12px}'
    + '.omlayout{grid-template-columns:minmax(0,1fr) 390px;gap:20px}'
    + '.omwrap{max-width:min(680px,calc(100dvh - 190px))}'
    + '.omright{gap:10px}.omp{padding:6px 10px;font-size:13.5px}.omrole{padding:10px 13px}.omrole strong{font-size:15px}'
    + '.ombid{padding:12px 14px;gap:9px}.ombtn{min-width:38px;min-height:38px}.omval{font-size:20px}}';

  api.init = function (h) {
    A = h;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
  };
  api.start = start;
  api.startSolo = startSolo;
  api.leave = leave;
  api.render = render;
  api.active = function () { return !!(O.R || O.status || O.solo); };
  api.info = function () {
    if (!on() || O.solo || !O.R || O.role !== 'A' || !O.made) return null;
    return { g: 'room', code: O.code, kind: 'omok', rn: O.rn, host: O.name, n: O.ok.length, max: MAXP, L: N, lv: 0, lim: O.lim, ph: O.ph || '', st: O.go === O.epoch ? 'play' : 'wait' };
  };
  api.fromHash = function () {
    var m = /^#([oz])-([a-z0-9]{4,8})(?:-([a-z0-9]{1,12}))?$/.exec(location.hash || '');
    if (!m || !A) return false;
    var watch = m[1] === 'z', code = m[2];
    if (on() && O.code === code && (O.role === 'S') === watch && (O.R || O.status === 'connecting')) return true;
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
    try { ss = JSON.parse(sessionStorage.getItem('ssd-om-solo') || 'null'); } catch (e) {}
    if (!ss || ss.solo !== 'ai' || !Array.isArray(ss.seats) || ss.seats.length < 2) return false;
    O = fresh();
    O.solo = 'ai'; O.role = 'A'; O.name = typeof ss.name === 'string' ? ss.name.slice(0, 8) : (A.myName() || '나');
    O.lim = okLim(ss.lim); O.diff = okDiff(ss.diff); O.seed = +ss.seed || 1;
    O.epoch = +ss.epoch || 0; O.seats = seatList(ss.seats); O.seatsEp = O.epoch; O.go = O.epoch;
    var r = obj(ss.rec), c = cleanRec(r); O.rec = { v: +r.v || 0, p: c.p, c: c.c, b: c.b, s: c.s };
    O.ai = ss.ai && typeof ss.ai === 'object' ? ss.ai : { rec: newRec() };
    O.gKey = typeof ss.gKey === 'string' ? ss.gKey : ''; O.gAt = +ss.gAt || 0;
    A.setMode('omok');
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link', 'word', 'poker', 'wall', 'watch'); b.add('omok');
    commit();
    A.say('이전 포인트 오목 AI 대전으로 돌아왔어요');
    return true;
  };
  api.peek = function () {
    var d = view();
    return {
      phase: d.phase, round: d.round, selector: d.selector, firstSel: d.firstSel, me: d.me,
      avail: d.avail ? d.avail.slice() : [],
      lastCarry: d.lastCarry ? d.lastCarry.slice() : [],
      cells: d.cells ? d.cells.map(function (c) { return [c.r, c.c]; }) : null,
      winners: d.winners ? d.winners.slice() : [], draw: !!d.draw,
      historyLen: d.history ? d.history.length : 0,
      role: O.role, anchor: O.anchor, previewPick: O.previewPick, draftBid: O.draftBid.slice()
    };
  };
  api.pauseInfo = function () {
    if (!on()) return null;
    var d = view();
    if (d.phase !== 'pick' && d.phase !== 'bid') return null;
    if (O.solo === 'ai') return { gk: 'omok:ai:' + O.seed + ':' + O.epoch, canPause: true, isSpec: false, pid: 'local', name: O.name || '나' };
    if (!O.R) return null;
    var isSpec = O.role === 'S' || d.me < 0;
    return { gk: 'omok:on:' + O.code + ':' + O.epoch, canPause: !isSpec, isSpec: isSpec, pid: O.pid, name: O.name || O.role };
  };
  api.shiftTime = function (dt) {
    if (!dt || dt <= 0) return;
    if (O.gAt) O.gAt += dt;
    if (O.solo) saveSolo(); else push();
    if (O.solo === 'ai') aiSchedule();
  };
})(typeof window !== 'undefined' ? window : globalThis);
