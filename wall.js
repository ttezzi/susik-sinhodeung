/* 벽바둑(Wall Baduk): 7×7 격자판에서 사각 말(직진 1~2칸)과 원형 말(1칸 또는 ㄱ자 꺾기)을 이동한 뒤
   인접한 변에 벽을 세워 내 말의 영역을 가장 넓게 만드는 2~3인 추상 전략 게임.
   - 앞부분 rules 는 화면 없이 도는 순수 함수다(tests/wall-rules.js 가 node 로 검사한다)
   - 2인전: 각자 원형 말 2개(사전 고정 배치) + 사각 말 2개(스네이크 배치), 벽 부수기 없음
   - 3인전: 각자 사각 말 1개 + 원형 말 1개(빈 판에서 스네이크 배치), 1인 1회 벽 부수기 사용 가능
   - 온라인(2~3인 + 관전)과 혼자하기(AI 대전 2~3인, 쉬움/보통/어려움)를 모두 지원한다 */
(function (root) {
  'use strict';
  var N = 7, MAXP = 3;
  var COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  var DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  var PCOLORS = ['#d9463c', '#257de0', '#189e70'];
  var PTINTS = ['rgba(217,70,60,.24)', 'rgba(37,125,224,.24)', 'rgba(24,158,112,.24)'];
  var PNAMES_COLOR = ['레드', '블루', '그린'];

  /* ---------- 결정론 난수 · 좌표/경계 유틸 ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function inBounds(r, c) { return (r | 0) === r && (c | 0) === c && r >= 0 && r < N && c >= 0 && c < N; }
  function cellKey(r, c) { return r * N + c; }
  function coordLabel(r, c) { return COLS[c] + (r + 1); }

  /* 두 인접 칸 사이의 공용 벽 ID ('h_r_c': (r,c)-(r+1,c), 'v_r_c': (r,c)-(r,c+1)) */
  function edgeBetween(r1, c1, r2, c2) {
    if (!inBounds(r1, c1) || !inBounds(r2, c2)) return '';
    var dr = r2 - r1, dc = c2 - c1;
    if (dr === 1 && dc === 0) return 'h_' + r1 + '_' + c1;
    if (dr === -1 && dc === 0) return 'h_' + r2 + '_' + c2;
    if (dr === 0 && dc === 1) return 'v_' + r1 + '_' + c1;
    if (dr === 0 && dc === -1) return 'v_' + r2 + '_' + c2;
    return '';
  }
  function validEdge(e) {
    if (typeof e !== 'string') return false;
    var m = /^([hv])_(\d)_(\d)$/.exec(e);
    if (!m) return false;
    var r = +m[2], c = +m[3];
    return m[1] === 'h' ? (r >= 0 && r < N - 1 && c >= 0 && c < N) : (r >= 0 && r < N && c >= 0 && c < N - 1);
  }
  function adjEdges(r, c) {
    var out = [];
    if (r > 0) out.push({ edge: 'h_' + (r - 1) + '_' + c, dir: 'top' });
    if (r < N - 1) out.push({ edge: 'h_' + r + '_' + c, dir: 'bot' });
    if (c > 0) out.push({ edge: 'v_' + r + '_' + (c - 1), dir: 'left' });
    if (c < N - 1) out.push({ edge: 'v_' + r + '_' + c, dir: 'right' });
    return out;
  }

  /* 씨앗값 기반 결정론적 턴 순서 생성 */
  function turnOrder(seed, n) {
    var arr = [], i, j, tmp;
    for (i = 0; i < n; i++) arr.push(i);
    var rnd = mulberry32(((+seed || 1) * 2654435761) >>> 0);
    for (i = n - 1; i > 0; i--) {
      j = Math.floor(rnd() * (i + 1));
      tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  /* 초기 빈 상태 생성 (2인전: 원형 말 각 2개 사전 배치 / 3인전: 빈 보드 시작) */
  function initState(seed, n) {
    n = n === 3 ? 3 : 2;
    var order = turnOrder(seed, n);
    var pieces = [];
    var setupPlan = [];
    if (n === 2) {
      // 2인전: 선공(order[0]) 원형 말 B2(1,1)·F6(5,5), 후공(order[1]) 원형 말 F2(1,5)·B6(5,1) 사전 배치
      var p0 = order[0], p1 = order[1];
      pieces.push({ id: 0, owner: p0, type: 'ci', r: 1, c: 1 });
      pieces.push({ id: 1, owner: p0, type: 'ci', r: 5, c: 5 });
      pieces.push({ id: 2, owner: p1, type: 'ci', r: 1, c: 5 });
      pieces.push({ id: 3, owner: p1, type: 'ci', r: 5, c: 1 });
      // 남은 사각 말 2개씩 스네이크 순서 배치 (선→후→후→선)
      setupPlan = [
        { seat: p0, fixedType: 'sq' },
        { seat: p1, fixedType: 'sq' },
        { seat: p1, fixedType: 'sq' },
        { seat: p0, fixedType: 'sq' }
      ];
    } else {
      // 3인전: 빈 보드에서 스네이크 순서 배치 (1→2→3→3→2→1), 각자 사각 1 + 원형 1
      setupPlan = [
        { seat: order[0], fixedType: '' },
        { seat: order[1], fixedType: '' },
        { seat: order[2], fixedType: '' },
        { seat: order[2], fixedType: '' },
        { seat: order[1], fixedType: '' },
        { seat: order[0], fixedType: '' }
      ];
    }
    var breaksLeft = [];
    for (var i = 0; i < n; i++) breaksLeft.push(n === 3 ? 1 : 0);
    return {
      n: n,
      order: order,
      pieces: pieces,
      walls: {},
      breaksLeft: breaksLeft,
      setupPlan: setupPlan,
      setupIdx: 0,
      turnIdx: 0,
      orderPos: 0,
      lastAction: null
    };
  }

  function cloneState(st) {
    var w = {};
    for (var k in st.walls) if (st.walls[k]) w[k] = 1;
    return {
      n: st.n,
      order: st.order.slice(),
      pieces: st.pieces.map(function (p) { return { id: p.id, owner: p.owner, type: p.type, r: p.r, c: p.c }; }),
      walls: w,
      breaksLeft: st.breaksLeft.slice(),
      setupPlan: st.setupPlan,
      setupIdx: st.setupIdx,
      turnIdx: st.turnIdx,
      orderPos: st.orderPos,
      lastAction: st.lastAction
    };
  }

  function occupiedMap(pieces) {
    var m = {};
    for (var i = 0; i < pieces.length; i++) m[cellKey(pieces[i].r, pieces[i].c)] = pieces[i];
    return m;
  }

  /* 3인전 배치 시 해당 플레이어가 아직 배치하지 않은 말 종류 목록 */
  function remainingTypes(st, seat) {
    var hasSq = false, hasCi = false;
    for (var i = 0; i < st.pieces.length; i++) {
      if (st.pieces[i].owner !== seat) continue;
      if (st.pieces[i].type === 'sq') hasSq = true;
      if (st.pieces[i].type === 'ci') hasCi = true;
    }
    var out = [];
    if (!hasSq) out.push('sq');
    if (!hasCi) out.push('ci');
    return out;
  }

  /* 특정 말의 도달 가능한 이동 후보 목록 반환: [{ r, c, brk }]
     - allowBreak=false: 벽을 통과하지 않는 일반 이동 (brk: '')
     - allowBreak=true: 정확히 1개의 벽을 부수며 이동하는 후보 (brk: edgeId) */
  function pieceMoves(st, piece, allowBreak) {
    var occ = occupiedMap(st.pieces);
    var walls = st.walls;
    var r = piece.r, c = piece.c;
    var seen = {}, out = [];
    function add(nr, nc, brk) {
      var k = nr + ',' + nc + ',' + (brk || '');
      if (seen[k]) return;
      seen[k] = 1;
      out.push({ r: nr, c: nc, brk: brk || '' });
    }
    var i, d, d2, r1, c1, r2, c2, e1, e2, w1, w2;
    if (piece.type === 'sq') {
      // 사각 말: 상하좌우 한 방향으로 곧게 1칸 또는 2칸 직진 (꺾기·제자리 불가)
      for (i = 0; i < 4; i++) {
        d = DIRS[i];
        r1 = r + d[0]; c1 = c + d[1];
        if (!inBounds(r1, c1) || occ[cellKey(r1, c1)]) continue;
        e1 = edgeBetween(r, c, r1, c1);
        w1 = !!walls[e1];
        if (!allowBreak) {
          if (w1) continue;
          add(r1, c1, '');
          r2 = r1 + d[0]; c2 = c1 + d[1];
          if (inBounds(r2, c2) && !occ[cellKey(r2, c2)]) {
            e2 = edgeBetween(r1, c1, r2, c2);
            if (!walls[e2]) add(r2, c2, '');
          }
        } else {
          if (w1) {
            add(r1, c1, e1);
            r2 = r1 + d[0]; c2 = c1 + d[1];
            if (inBounds(r2, c2) && !occ[cellKey(r2, c2)]) {
              e2 = edgeBetween(r1, c1, r2, c2);
              if (!walls[e2]) add(r2, c2, e1);
            }
          } else {
            r2 = r1 + d[0]; c2 = c1 + d[1];
            if (inBounds(r2, c2) && !occ[cellKey(r2, c2)]) {
              e2 = edgeBetween(r1, c1, r2, c2);
              if (walls[e2]) add(r2, c2, e2);
            }
          }
        }
      }
    } else {
      // 원형 말: 상하좌우 1칸 이동, 또는 1칸 이동 후 좌·우 90도 꺾어 1칸 이동 (직진 2칸·제자리 불가)
      for (i = 0; i < 4; i++) {
        d = DIRS[i];
        r1 = r + d[0]; c1 = c + d[1];
        if (!inBounds(r1, c1) || occ[cellKey(r1, c1)]) continue;
        e1 = edgeBetween(r, c, r1, c1);
        w1 = !!walls[e1];
        var turns = d[0] !== 0 ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
        if (!allowBreak) {
          if (w1) continue;
          add(r1, c1, '');
          for (var j = 0; j < 2; j++) {
            d2 = turns[j];
            r2 = r1 + d2[0]; c2 = c1 + d2[1];
            if (!inBounds(r2, c2) || occ[cellKey(r2, c2)]) continue;
            e2 = edgeBetween(r1, c1, r2, c2);
            if (!walls[e2]) add(r2, c2, '');
          }
        } else {
          if (w1) {
            add(r1, c1, e1);
            for (var j2 = 0; j2 < 2; j2++) {
              d2 = turns[j2];
              r2 = r1 + d2[0]; c2 = c1 + d2[1];
              if (!inBounds(r2, c2) || occ[cellKey(r2, c2)]) continue;
              e2 = edgeBetween(r1, c1, r2, c2);
              if (!walls[e2]) add(r2, c2, e1);
            }
          } else {
            for (var j3 = 0; j3 < 2; j3++) {
              d2 = turns[j3];
              r2 = r1 + d2[0]; c2 = c1 + d2[1];
              if (!inBounds(r2, c2) || occ[cellKey(r2, c2)]) continue;
              e2 = edgeBetween(r1, c1, r2, c2);
              if (walls[e2]) add(r2, c2, e2);
            }
          }
        }
      }
    }
    return out;
  }

  /* 이동한 위치 (r, c) 에서 설치 가능한 빈 벽 목록 반환.
     벽 부수기 직후에는 방금 부순 벽(brk)은 가급적 제외하되, 유일한 빈 변이면 허용해 교착 방지 */
  function wallOptions(st, r, c, brk) {
    var adj = adjEdges(r, c), out = [], fallback = [];
    for (var i = 0; i < adj.length; i++) {
      var e = adj[i].edge;
      if (st.walls[e] && e !== brk) continue;
      if (brk && e === brk) fallback.push(e);
      else out.push(e);
    }
    return out.length ? out : fallback;
  }

  /* 특정 플레이어의 전체 합법 수 목록 반환 */
  function legalMoves(st, seat, includeBreak) {
    var out = [], canBrk = !!includeBreak && st.breaksLeft[seat] > 0;
    for (var i = 0; i < st.pieces.length; i++) {
      var pc = st.pieces[i];
      if (pc.owner !== seat) continue;
      var norm = pieceMoves(st, pc, false);
      for (var m = 0; m < norm.length; m++) {
        var ws = wallOptions(st, norm[m].r, norm[m].c, '');
        for (var k = 0; k < ws.length; k++) {
          out.push({ p: pc.id, tr: norm[m].r, tc: norm[m].c, w: ws[k], brk: '' });
        }
      }
      if (canBrk) {
        var brks = pieceMoves(st, pc, true);
        for (var b = 0; b < brks.length; b++) {
          var bws = wallOptions(st, brks[b].r, brks[b].c, brks[b].brk);
          for (var bk = 0; bk < bws.length; bk++) {
            out.push({ p: pc.id, tr: brks[b].r, tc: brks[b].c, w: bws[bk], brk: brks[b].brk });
          }
        }
      }
    }
    return out;
  }

  /* 연결 영역(컴포넌트) 및 점수 계산
     - cellOwner[0..48]: 순수 확정 영역이면 seat(0..n-1), 공유/미확정 영역이면 -1, 빈 구역이면 -2
     - score[seat]: 내 말만 포함된 확정 영역들의 총 칸 수
     - maxRoom[seat]: 내 확정 영역 중 가장 넓은 단일 구역의 칸 수
     - separated: 두 명 이상의 말이 섞인 구역이 하나도 없으면 true */
  function analyzeRegions(st) {
    var vis = new Uint8Array(N * N);
    var cellOwner = new Int8Array(N * N);
    var cellComp = new Int8Array(N * N);
    for (var z = 0; z < N * N; z++) { cellOwner[z] = -2; cellComp[z] = -1; }
    var pieceAt = {};
    for (var pi = 0; pi < st.pieces.length; pi++) {
      pieceAt[cellKey(st.pieces[pi].r, st.pieces[pi].c)] = st.pieces[pi];
    }
    var score = [], maxRoom = [], rooms = [];
    for (var s = 0; s < st.n; s++) { score.push(0); maxRoom.push(0); rooms.push([]); }
    var comps = [], contestedCount = 0;

    for (var r = 0; r < N; r++) {
      for (var c = 0; c < N; c++) {
        var start = cellKey(r, c);
        if (vis[start]) continue;
        var q = [start], head = 0, cells = [], owners = {};
        vis[start] = 1;
        while (head < q.length) {
          var cur = q[head++];
          cells.push(cur);
          var pc = pieceAt[cur];
          if (pc) owners[pc.owner] = 1;
          var cr = Math.floor(cur / N), cc = cur % N;
          for (var d = 0; d < 4; d++) {
            var nr = cr + DIRS[d][0], nc = cc + DIRS[d][1];
            if (!inBounds(nr, nc)) continue;
            var nk = cellKey(nr, nc);
            if (vis[nk]) continue;
            if (st.walls[edgeBetween(cr, cc, nr, nc)]) continue;
            vis[nk] = 1;
            q.push(nk);
          }
        }
        var oList = Object.keys(owners).map(Number);
        var cid = comps.length;
        var own = oList.length === 1 ? oList[0] : (oList.length > 1 ? -1 : -2);
        if (own === -1) contestedCount++;
        if (own >= 0) {
          score[own] += cells.length;
          if (cells.length > maxRoom[own]) maxRoom[own] = cells.length;
          rooms[own].push(cells.length);
        }
        for (var ci = 0; ci < cells.length; ci++) {
          cellOwner[cells[ci]] = own;
          cellComp[cells[ci]] = cid;
        }
        comps.push({ id: cid, cells: cells, owner: own, owners: oList });
      }
    }
    return {
      cellOwner: cellOwner,
      cellComp: cellComp,
      comps: comps,
      score: score,
      maxRoom: maxRoom,
      rooms: rooms,
      separated: contestedCount === 0,
      contestedCount: contestedCount
    };
  }

  /* 분리 상태에서 특정 플레이어가 벽 부수기로 다른 구역(빈 구역/타인 구역)에 진입할 수 있는지 */
  function breakOutMoves(st, seat, reg) {
    if (st.breaksLeft[seat] <= 0) return [];
    var out = [];
    for (var i = 0; i < st.pieces.length; i++) {
      var pc = st.pieces[i];
      if (pc.owner !== seat) continue;
      var myComp = reg.cellComp[cellKey(pc.r, pc.c)];
      var brks = pieceMoves(st, pc, true);
      for (var b = 0; b < brks.length; b++) {
        var targetComp = reg.cellComp[cellKey(brks[b].r, brks[b].c)];
        if (targetComp !== myComp) {
          var bws = wallOptions(st, brks[b].r, brks[b].c, brks[b].brk);
          for (var bk = 0; bk < bws.length; bk++) {
            out.push({ p: pc.id, tr: brks[b].r, tc: brks[b].c, w: bws[bk], brk: brks[b].brk });
          }
        }
      }
    }
    return out;
  }

  function applyMove(st, seat, mv) {
    var next = cloneState(st);
    if (mv && mv.pass) {
      // 분리 후 벽 부수기 포기(패스)
      next.breaksLeft[seat] = 0;
      next.turnIdx++;
      next.lastAction = { seat: seat, pass: true };
      return next;
    }
    var pc = null;
    for (var i = 0; i < next.pieces.length; i++) if (next.pieces[i].id === mv.p) { pc = next.pieces[i]; break; }
    if (!pc || pc.owner !== seat) return null;
    var fr = pc.r, fc = pc.c;
    if (mv.brk) {
      if (next.breaksLeft[seat] <= 0 || !next.walls[mv.brk]) return null;
      delete next.walls[mv.brk];
      next.breaksLeft[seat]--;
    }
    pc.r = mv.tr; pc.c = mv.tc;
    next.walls[mv.w] = 1;
    next.turnIdx++;
    next.lastAction = { seat: seat, p: pc.id, fr: fr, fc: fc, tr: mv.tr, tc: mv.tc, w: mv.w, brk: mv.brk || '' };
    return next;
  }

  /* 수 유효성 검증 */
  function isValidMove(st, seat, mv, breakOnly) {
    if (!mv || typeof mv !== 'object') return false;
    if (mv.pass) return !!breakOnly && st.breaksLeft[seat] > 0;
    var p = +mv.p, tr = +mv.tr, tc = +mv.tc, w = mv.w, brk = typeof mv.brk === 'string' ? mv.brk : '';
    if ((p | 0) !== p || !inBounds(tr, tc) || !validEdge(w)) return false;
    if (brk && !validEdge(brk)) return false;
    if (breakOnly && !brk) return false;
    var pc = null;
    for (var i = 0; i < st.pieces.length; i++) if (st.pieces[i].id === p) { pc = st.pieces[i]; break; }
    if (!pc || pc.owner !== seat) return false;
    if (brk && st.breaksLeft[seat] <= 0) return false;
    var cands = pieceMoves(st, pc, !!brk);
    var match = false;
    for (var j = 0; j < cands.length; j++) {
      if (cands[j].r === tr && cands[j].c === tc && cands[j].brk === brk) { match = true; break; }
    }
    if (!match) return false;
    var ws = wallOptions(st, tr, tc, brk);
    return ws.indexOf(w) >= 0;
  }

  /* 게임 종료 시 바둑 집 세기(계집)용 데이터 생성:
     - 플레이어별로 확정 구역(방)을 큰 방부터 정렬하고, 각 칸에 1..총집수 번호를 부여
     - seq: 바둑 계집 순서대로 정렬된 칸 목록 [{ cell, owner, num, roomIdx, roomSize }] */
  function countTerritory(st) {
    var reg = analyzeRegions(st);
    var roomsBySeat = [];
    for (var s = 0; s < st.n; s++) roomsBySeat.push([]);
    for (var i = 0; i < reg.comps.length; i++) {
      var cp = reg.comps[i];
      if (cp.owner >= 0) {
        var sortedCells = cp.cells.slice().sort(function (a, b) { return a - b; });
        roomsBySeat[cp.owner].push({ cells: sortedCells, size: sortedCells.length, startNum: 0, endNum: 0 });
      }
    }
    var seq = [];
    var cellNum = new Int16Array(N * N);
    var totalOwned = 0;
    for (var seat = 0; seat < st.n; seat++) {
      roomsBySeat[seat].sort(function (a, b) { return b.size - a.size || a.cells[0] - b.cells[0]; });
      var num = 0;
      for (var ri = 0; ri < roomsBySeat[seat].length; ri++) {
        var rm = roomsBySeat[seat][ri];
        rm.startNum = num + 1;
        for (var ci = 0; ci < rm.cells.length; ci++) {
          num++;
          var ck = rm.cells[ci];
          cellNum[ck] = num;
          seq.push({ cell: ck, owner: seat, num: num, roomIdx: ri, roomSize: rm.size });
        }
        rm.endNum = num;
      }
      totalOwned += num;
    }
    return {
      reg: reg,
      seq: seq,
      cellNum: cellNum,
      roomsBySeat: roomsBySeat,
      totalOwned: totalOwned,
      emptyCells: N * N - totalOwned
    };
  }

  /* 점수·최대 단일 영역 기준 순위 계산 (1등부터, 동점은 공동 순위) */
  function compareScores(scoreA, roomA, scoreB, roomB) {
    if (scoreA !== scoreB) return scoreA - scoreB;
    return roomA - roomB;
  }
  // out[i] 가 참이면(중간에 나감) 순위에서 빼고 0
  function ranksOf(score, maxRoom, out) {
    out = out || [];
    return score.map(function (v, i) {
      if (out[i]) return 0;
      var rk = 1;
      for (var j = 0; j < score.length; j++) {
        if (!out[j] && compareScores(score[j], maxRoom[j], v, maxRoom[i]) > 0) rk++;
      }
      return rk;
    });
  }

  /* ---------- AI (쉬움 / 보통 / 어려움) ---------- */
  function aiSetup(st, seat, diff, rnd) {
    rnd = rnd || Math.random;
    var occ = occupiedMap(st.pieces);
    var plan = st.setupPlan[st.setupIdx];
    var rem = remainingTypes(st, seat);
    var type = plan && plan.fixedType ? plan.fixedType : (rem.length === 1 ? rem[0] : (rnd() < 0.55 ? 'sq' : 'ci'));
    var cands = [];
    for (var r = 0; r < N; r++) {
      for (var c = 0; c < N; c++) {
        if (occ[cellKey(r, c)]) continue;
        // 중앙 선호 + 자기 말과 적절한 거리 + 상대 말과 적당한 견제 거리
        var distCenter = Math.abs(r - 3) + Math.abs(c - 3);
        var val = (6 - distCenter) * 3.5;
        if (r === 0 || r === N - 1 || c === 0 || c === N - 1) val -= 5;
        var minOwn = 99, minOpp = 99;
        for (var i = 0; i < st.pieces.length; i++) {
          var d = Math.abs(r - st.pieces[i].r) + Math.abs(c - st.pieces[i].c);
          if (st.pieces[i].owner === seat) { if (d < minOwn) minOwn = d; }
          else { if (d < minOpp) minOpp = d; }
        }
        if (minOwn < 99) {
          if (minOwn <= 1) val -= 6;
          else if (minOwn >= 2 && minOwn <= 4) val += 4;
        }
        if (minOpp < 99) {
          if (minOpp === 2 || minOpp === 3) val += 2.5;
          else if (minOpp === 1) val -= 1.5;
        }
        val += (rnd() - 0.5) * (diff === 'easy' ? 14 : diff === 'normal' ? 4 : 1.2);
        cands.push({ r: r, c: c, t: type, v: val });
      }
    }
    cands.sort(function (a, b) { return b.v - a.v; });
    var topK = diff === 'easy' ? Math.min(10, cands.length) : diff === 'normal' ? Math.min(3, cands.length) : 1;
    var pick = cands[Math.floor(rnd() * topK)];
    return { r: pick.r, c: pick.c, t: pick.t };
  }

  /* 보드 평가 함수: 확정 영역 + Voronoi 영향력(다중 BFS) + 기동성 + 벽 부수기 보존 */
  function evalBoard(st, seat) {
    var reg = analyzeRegions(st);
    var bestOppScore = -1, bestOppRoom = -1;
    for (var i = 0; i < st.n; i++) {
      if (i === seat) continue;
      if (compareScores(reg.score[i], reg.maxRoom[i], bestOppScore, bestOppRoom) > 0) {
        bestOppScore = reg.score[i]; bestOppRoom = reg.maxRoom[i];
      }
    }
    // 완전 분리 시 정확한 승패 점수
    if (reg.separated) {
      var cmp = compareScores(reg.score[seat], reg.maxRoom[seat], bestOppScore, bestOppRoom);
      var base = cmp > 0 ? 5000 : cmp < 0 ? -5000 : 0;
      return base + (reg.score[seat] - bestOppScore) * 40 + (reg.maxRoom[seat] - bestOppRoom) * 6;
    }

    // 다중 출발지 BFS 로 Voronoi 영향권 계산 (벽 존중)
    var dist = new Int8Array(N * N);
    var owner = new Int8Array(N * N);
    for (var z = 0; z < N * N; z++) { dist[z] = 99; owner[z] = -2; }
    var q = [], head = 0;
    for (var pi = 0; pi < st.pieces.length; pi++) {
      var pc = st.pieces[pi], k = cellKey(pc.r, pc.c);
      dist[k] = 0; owner[k] = pc.owner; q.push(k);
    }
    while (head < q.length) {
      var cur = q[head++], cd = dist[cur], co = owner[cur];
      var cr = Math.floor(cur / N), cc = cur % N;
      for (var d = 0; d < 4; d++) {
        var nr = cr + DIRS[d][0], nc = cc + DIRS[d][1];
        if (!inBounds(nr, nc)) continue;
        if (st.walls[edgeBetween(cr, cc, nr, nc)]) continue;
        var nk = cellKey(nr, nc);
        if (dist[nk] > cd + 1) {
          dist[nk] = cd + 1;
          owner[nk] = co;
          q.push(nk);
        } else if (dist[nk] === cd + 1 && owner[nk] !== co) {
          owner[nk] = -1; // 경합 칸
        }
      }
    }
    var vor = [];
    for (var s = 0; s < st.n; s++) vor.push(0);
    for (var z2 = 0; z2 < N * N; z2++) {
      if (reg.cellOwner[z2] >= 0) vor[reg.cellOwner[z2]] += 1.35;
      else if (owner[z2] >= 0) vor[owner[z2]] += 1;
    }
    var bestOppVor = 0;
    for (var s2 = 0; s2 < st.n; s2++) if (s2 !== seat && vor[s2] > bestOppVor) bestOppVor = vor[s2];

    // 기동성 (말이 갇히지 않게 유지)
    var myMob = 0, oppMob = 0;
    for (var m = 0; m < st.pieces.length; m++) {
      var p2 = st.pieces[m];
      var cnt = pieceMoves(st, p2, false).length;
      if (p2.owner === seat) myMob += Math.min(cnt, 6);
      else oppMob += Math.min(cnt, 6);
    }
    var val = (reg.score[seat] - bestOppScore) * 18
      + (vor[seat] - bestOppVor) * 8.5
      + (reg.maxRoom[seat] - bestOppRoom) * 2
      + (myMob - oppMob / (st.n - 1)) * 1.4
      + st.breaksLeft[seat] * 14;
    return val;
  }

  function aiMove(st, seat, diff, breakOnly, rnd) {
    rnd = rnd || Math.random;
    var reg = analyzeRegions(st);
    if (breakOnly) {
      var bMoves = breakOutMoves(st, seat, reg);
      if (!bMoves.length) return { pass: 1 };
      var curEval = evalBoard(st, seat);
      var bestB = null, bestBv = curEval + 2;
      for (var bi = 0; bi < bMoves.length; bi++) {
        var ns = applyMove(st, seat, bMoves[bi]);
        if (!ns) continue;
        var v = evalBoard(ns, seat);
        if (v > bestBv) { bestBv = v; bestB = bMoves[bi]; }
      }
      return bestB || { pass: 1 };
    }

    var moves = legalMoves(st, seat, true);
    if (!moves.length) return null;
    if (diff === 'easy' && rnd() < 0.35) {
      var normOnly = moves.filter(function (m) { return !m.brk; });
      var pool = normOnly.length ? normOnly : moves;
      return pool[Math.floor(rnd() * pool.length)];
    }

    var scored = [];
    for (var i = 0; i < moves.length; i++) {
      var mv = moves[i];
      var nxt = applyMove(st, seat, mv);
      if (!nxt) continue;
      var sc = evalBoard(nxt, seat);
      // 초반에 벽 부수기를 낭비하지 않도록 가중치 부여
      if (mv.brk && !analyzeRegions(nxt).separated) sc -= 8;
      sc += (rnd() - 0.5) * (diff === 'easy' ? 12 : diff === 'normal' ? 2.5 : 0.4);
      scored.push({ mv: mv, nxt: nxt, sc: sc });
    }
    scored.sort(function (a, b) { return b.sc - a.sc; });
    if (diff === 'easy') {
      var kE = Math.min(6, scored.length);
      return scored[Math.floor(rnd() * kE)].mv;
    }
    if (diff === 'normal') return scored[0].mv;

    // 어려움: 상위 후보에 대해 상대 최선 응수(2-ply minimax) 탐색
    var topN = Math.min(8, scored.length);
    var nextSeat = st.order[(st.orderPos + 1) % st.n];
    var bestMv = scored[0].mv, bestVal = -1e9;
    for (var ti = 0; ti < topN; ti++) {
      var cand = scored[ti];
      var regAfter = analyzeRegions(cand.nxt);
      if (regAfter.separated) {
        if (cand.sc > bestVal) { bestVal = cand.sc; bestMv = cand.mv; }
        continue;
      }
      var oppMoves = legalMoves(cand.nxt, nextSeat, false);
      if (!oppMoves.length) {
        if (cand.sc > bestVal) { bestVal = cand.sc; bestMv = cand.mv; }
        continue;
      }
      // 상대의 최선 응수(내 평가 최소) 찾기
      var worstForMe = 1e9;
      // 속도를 위해 상대 후보가 많으면 간격 샘플링 + 최대 45개 평가
      var step = oppMoves.length > 45 ? Math.ceil(oppMoves.length / 45) : 1;
      for (var oi = 0; oi < oppMoves.length; oi += step) {
        var oppNxt = applyMove(cand.nxt, nextSeat, oppMoves[oi]);
        if (!oppNxt) continue;
        var v2 = evalBoard(oppNxt, seat);
        if (v2 < worstForMe) worstForMe = v2;
        if (worstForMe <= bestVal) break; // 알파-베타 가지치기
      }
      if (worstForMe > bestVal) { bestVal = worstForMe; bestMv = cand.mv; }
    }
    return bestMv;
  }

  /* ---------- 판 재생 (결정론) ---------- */
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function newRec() { return { v: 0, s: {}, m: {} }; }
  function cleanRec(r) {
    r = obj(r);
    return { s: obj(r.s), m: obj(r.m) };
  }

  /* left[i]: 나간 사람. 이미 둔 수는 그대로 쓰고, 꼭 필요한 수가 없을 때만 건너뛰며 dropped 로 표시한다(승자·순위에서 빠짐) */
  function replay(seed, n, recs, left) {
    n = n === 3 ? 3 : 2;
    left = left || [];
    var R = [], i, alive = [], dropped = [];
    for (i = 0; i < n; i++) {
      R.push(cleanRec(recs[i])); dropped.push(false);
      if (!left[i]) alive.push(i);
    }
    var st = initState(seed, n);
    var reg = analyzeRegions(st);
    var base = {
      n: n, state: st, reg: reg,
      phase: 'setup', mover: st.setupPlan[0].seat,
      setupStep: 0, setupTotal: st.setupPlan.length, fixedType: st.setupPlan[0].fixedType,
      remTypes: [], breakOnly: false,
      turn: 0, score: reg.score, maxRoom: reg.maxRoom,
      winners: [], alone: false, dropped: dropped, history: []
    };
    // 남은 사람이 한 명 이하인데 누군가를 기다려야 하면 거기서 끝낸다
    var alone = function () {
      var rg = analyzeRegions(st);
      return {
        n: n, state: st, reg: rg,
        phase: 'end', mover: -1,
        setupStep: st.setupIdx, setupTotal: st.setupPlan.length,
        fixedType: '', remTypes: [], breakOnly: false,
        turn: st.turnIdx, score: rg.score, maxRoom: rg.maxRoom,
        winners: alive.slice(), alone: true, dropped: dropped.map(function (_, k) { return !!left[k]; }), history: base.history
      };
    };

    // 1. 초기 말 배치 단계 (setup)
    while (st.setupIdx < st.setupPlan.length) {
      var stepInfo = st.setupPlan[st.setupIdx];
      var seat = stepInfo.seat;
      var rem = remainingTypes(st, seat);
      var key = String(st.setupIdx);
      var mv = R[seat].s[key];
      var occ = occupiedMap(st.pieces), r = -1, c = -1, t = stepInfo.fixedType || rem[0] || 'sq';
      if (mv && typeof mv === 'object') { r = +mv.r; c = +mv.c; t = stepInfo.fixedType || (mv.t === 'ci' ? 'ci' : 'sq'); }
      if (!inBounds(r, c) || occ[cellKey(r, c)] || (!stepInfo.fixedType && rem.indexOf(t) < 0)) {
        if (alive.length < 2) return alone();
        if (!left[seat]) {
          reg = analyzeRegions(st);
          return {
            n: n, state: st, reg: reg,
            phase: 'setup', mover: seat,
            setupStep: st.setupIdx, setupTotal: st.setupPlan.length,
            fixedType: stepInfo.fixedType, remTypes: rem, breakOnly: false,
            turn: 0, score: reg.score, maxRoom: reg.maxRoom,
            winners: [], alone: false, dropped: dropped, history: base.history
          };
        }
        // 나간 사람 차례면 첫 빈 칸에 자동으로 놓고 남은 사람끼리 계속한다
        dropped[seat] = true;
        t = stepInfo.fixedType || rem[0] || 'sq';
        for (var ar = 0; ar < N * N; ar++) if (!occ[ar]) { r = (ar / N) | 0; c = ar % N; break; }
      }
      st.pieces.push({ id: st.pieces.length, owner: seat, type: t, r: r, c: c });
      st.lastAction = { seat: seat, setup: true, r: r, c: c, t: t };
      base.history.push(st.lastAction);
      st.setupIdx++;
    }

    // 2. 본 게임 (이동 + 벽 설치)
    var validAt = function (s, brk) { var m = R[s].m[String(st.turnIdx)]; return !!m && isValidMove(st, s, m, brk); };
    var maxTurns = 180; // 이론상 84개 벽 + 최대 3개 벽 부수기 = 최대 ~87수, 안전 상한 180
    for (var guard = 0; guard < maxTurns; guard++) {
      reg = analyzeRegions(st);
      var breakOnly = false;
      var activeSeat = -1;

      if (reg.separated) {
        // 모든 영역이 분리된 경우: 3인전에서 벽 부수기가 남은 플레이어가 다른 구역으로 뚫고 나갈 수 있는지 확인
        for (var k = 0; k < n; k++) {
          var pos = (st.orderPos + k) % n;
          var sCand = st.order[pos];
          if (breakOutMoves(st, sCand, reg).length > 0) {
            // 벽 부수기는 안 해도 되는 선택이라, 나간 사람은 포기한 것으로 보고 순위에는 남긴다
            if (left[sCand] && !validAt(sCand, true)) continue;
            activeSeat = sCand;
            st.orderPos = pos;
            breakOnly = true;
            break;
          }
        }
        if (activeSeat < 0) break; // 완전 종료!
      } else {
        // 일반 진행: 현재 차례부터 합법 수가 있는 플레이어를 찾는다 (갇힌 플레이어는 자동 스킵)
        for (var k2 = 0; k2 < n; k2++) {
          var pos2 = (st.orderPos + k2) % n;
          var sCand2 = st.order[pos2];
          if (legalMoves(st, sCand2, true).length > 0) {
            if (left[sCand2] && !validAt(sCand2, false)) {
              if (alive.length < 2) return alone();
              dropped[sCand2] = true; continue;
            }
            activeSeat = sCand2;
            st.orderPos = pos2;
            break;
          }
        }
        if (activeSeat < 0) break; // 아무도 움직일 수 없으면 종료
      }

      var tKey = String(st.turnIdx);
      var pmv = R[activeSeat].m[tKey];
      if (!pmv || !isValidMove(st, activeSeat, pmv, breakOnly)) {
        if (alive.length < 2) return alone();
        return {
          n: n, state: st, reg: reg,
          phase: 'play', mover: activeSeat,
          setupStep: st.setupPlan.length, setupTotal: st.setupPlan.length,
          fixedType: '', remTypes: [], breakOnly: breakOnly,
          turn: st.turnIdx, score: reg.score, maxRoom: reg.maxRoom,
          winners: [], alone: false, dropped: dropped, history: base.history
        };
      }
      var nextSt = applyMove(st, activeSeat, pmv);
      if (!nextSt) break;
      st = nextSt;
      base.history.push(st.lastAction);
      st.orderPos = (st.orderPos + 1) % n;
    }

    // 3. 종국 판정
    reg = analyzeRegions(st);
    var rks = ranksOf(reg.score, reg.maxRoom, dropped);
    var winners = [];
    for (i = 0; i < n; i++) if (rks[i] === 1) winners.push(i);
    return {
      n: n, state: st, reg: reg,
      phase: 'end', mover: -1,
      setupStep: st.setupPlan.length, setupTotal: st.setupPlan.length,
      fixedType: '', remTypes: [], breakOnly: false,
      turn: st.turnIdx, score: reg.score, maxRoom: reg.maxRoom,
      winners: winners, alone: false, dropped: dropped, history: base.history
    };
  }

  var rules = {
    N: N, MAXP: MAXP, COLS: COLS, PCOLORS: PCOLORS, PTINTS: PTINTS, PNAMES_COLOR: PNAMES_COLOR,
    inBounds: inBounds, cellKey: cellKey, coordLabel: coordLabel, edgeBetween: edgeBetween,
    validEdge: validEdge, adjEdges: adjEdges, turnOrder: turnOrder,
    initState: initState, cloneState: cloneState, remainingTypes: remainingTypes,
    pieceMoves: pieceMoves, wallOptions: wallOptions, legalMoves: legalMoves,
    analyzeRegions: analyzeRegions, countTerritory: countTerritory, breakOutMoves: breakOutMoves,
    applyMove: applyMove, isValidMove: isValidMove, compareScores: compareScores, ranks: ranksOf,
    aiSetup: aiSetup, evalBoard: evalBoard, aiMove: aiMove,
    newRec: newRec, replay: replay
  };
  var api = { rules: rules };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SSDWall = api;
  if (typeof document === 'undefined') return;

  /* ---------- 브라우저 상태 및 온라인/AI 실행 ---------- */
  var A = null, $ = function (id) { return document.getElementById(id); };
  var AWAY_MS = 180000, DIFF = { easy: '쉬움', normal: '보통', hard: '어려움' }, AI_NAMES = ['AI 루나', 'AI 카이'];
  function fresh() {
    return {
      R: null, unsub: null, role: '', code: '', rn: '', ph: '', made: false, status: '',
      pid: '', name: '', hostPid: '', lockCode: '', hostQ: null, left: false, last: '',
      max: 2, lim: 2, epoch: 0, go: -1, seed: 1,
      ok: [], seats: null, seatsEp: -1, rec: newRec(), cache: {}, seen: {}, lost: {}, dim: {},
      selPiece: -1, dest: null, brkMode: false, brkChoices: null, setupType: 'sq',
      gKey: '', gAt: 0, sig: '', solo: '', diff: 'normal', ai: [], aiT: null,
      cntKey: '', cntStep: 0, cntT: null, popT: null, popReady: false, rplStep: -1
    };
  }
  var W = fresh(), saved = '';
  function on() { return !!A && A.getMode() === 'wall'; }
  var okMax = function (v) { return +v === 3 ? 3 : 2; };
  var okLim = function (v) { return [1, 2, 3].indexOf(+v) >= 0 ? +v : 2; };
  var okDiff = function (v) { return DIFF[v] ? v : 'normal'; };
  function myAv() { return A && A.myAv ? A.myAv() : (root.SSDUX && root.SSDUX.getAvatar ? root.SSDUX.getAvatar() : 'd01'); }
  function avTag(id, seed, cls) { return A && A.avHtml ? A.avHtml(id, seed, cls) : (root.SSDUX && root.SSDUX.avatarHtml ? root.SSDUX.avatarHtml(id, seed, cls) : ''); }
  function aiAv(seed) { return root.SSDUX && root.SSDUX.aiAvatar ? root.SSDUX.aiAvatar(seed) : 'd19'; }
  function seatList(x) { return Array.isArray(x) ? x.slice(0, MAXP).filter(function (s) { return s && typeof s.p === 'string' && s.p; }).map(function (s) { var o = { p: s.p.slice(0, 16), n: String(s.n || '').slice(0, 8) }; if (typeof s.a === 'string' && s.a) o.a = s.a.slice(0, 6); return o; }) : []; }
  function inGame() { return !!W.seats && W.seatsEp === W.epoch; }
  function bump() { W.rec.v = (W.rec.v || 0) + 1; }
  function peersNow() { return W.R ? W.R.peers().filter(function (p) { var q = p.presence || {}; return !p.sameTab && q.g === 'wl' && q.code === W.code; }).map(function (p) { return p.presence; }) : []; }
  function recOf(pid) { if (pid === W.pid) return W.rec; var c = W.cache[pid]; return c && c.ep === W.epoch ? c.rec : {}; }
  // 네트워크·세션에서 온 기록은 이 모양으로 바꿔 쓴다
  function recIn(r) { r = obj(r); var c = cleanRec(r); c.v = +r.v || 0; return c; }
  function lostIn(x) { var o = {}; x = obj(x); Object.keys(x).forEach(function (p) { o[p] = recIn(x[p]); }); return o; }
  function awayFor(pid) { return W.R ? root.SSDRoom.seats.away(W, pid) : 0; }
  var isAway = function (pid) { return !W.solo && awayFor(pid) > 4000; };
  function turnMs() { return +window.__wlLimitMs || W.lim * 60000; }

  function view() {
    if (W.solo === 'ai') {
      var seatsS = W.seats || [];
      var recsS = seatsS.map(function (s, i) { return i === 0 ? W.rec : (W.ai[i - 1] ? W.ai[i - 1].rec : newRec()); });
      var leftS = seatsS.map(function () { return false; });
      var dS = replay(W.seed, seatsS.length, recsS, leftS);
      dS.seats = seatsS; dS.left = leftS; dS.me = 0;
      return dS;
    }
    if (!W.R) return { phase: W.status || 'connecting' };
    if (!inGame()) {
      if (W.role === 'A') return { phase: 'lobby', list: W.ok };
      var h = W.hostQ;
      if (!h) return { phase: 'wait' };
      var ok = seatList(h.ok);
      if (W.role === 'B' && ((h.go === (+h.ep || 0) && !seatList(h.seats).some(function (s) { return s.p === W.pid; })) || (ok.length >= okMax(h.max) && !ok.some(function (s) { return s.p === W.pid; })))) return { phase: 'full' };
      if (W.role === 'B' && h.ph && h.ph !== W.ph && !ok.some(function (s) { return s.p === W.pid; })) return { phase: 'full', pw: true };
      return { phase: 'lobby', list: ok };
    }
    var seats = W.seats, recs = [], left = [], me = -1;
    seats.forEach(function (s, i) {
      if (s.p === W.pid && W.role !== 'S') me = i;
      recs.push(W.lost[s.p] || recOf(s.p));
      left.push(!!W.lost[s.p]);
    });
    var d = replay(W.seed, seats.length, recs, left), dl = d.phase !== 'end' && root.SSDRoom.seats.dimmed(W, left);
    if (dl) { left = dl; d = replay(W.seed, seats.length, recs, left); }
    d.seats = seats; d.left = left; d.me = me; d.dim = !!dl;
    return d;
  }

  function push() {
    if (!W.R) return;
    var pr = { g: 'wl', code: W.code, role: 'S' };
    if (W.role !== 'S') {
      pr = { g: 'wl', code: W.code, role: W.role, name: W.name, av: myAv(), pid: W.pid, ph: W.ph || '', left: W.left, ep: W.epoch, rec: W.rec, seats: inGame() ? W.seats : null, lost: inGame() ? W.lost : null, rn: W.rn, max: W.max, lim: W.lim, seed: W.seed };
      if (W.role === 'A') { pr.ok = W.ok; pr.go = W.go; }
    }
    var js = JSON.stringify(pr);
    if (js !== W.last) { W.last = js; W.R.presence(JSON.parse(js)).catch(function () { W.last = ''; }); }
    if (W.role !== 'S') try { save(JSON.stringify({ code: W.code, role: W.role, made: W.made, rn: W.rn, ph: W.ph, max: W.max, lim: W.lim, seed: W.seed, name: W.name, pid: W.pid, hostPid: W.hostPid, epoch: W.epoch, go: W.go, ok: W.ok, seats: W.seats, seatsEp: W.seatsEp, rec: W.rec, cache: W.cache, lost: W.lost, gKey: W.gKey, gAt: W.gAt })); } catch (e) {}
  }
  function save(js) { if (js === saved) return; saved = js; sessionStorage.setItem('ssd-wl', js); }
  function readSession() { try { return JSON.parse(sessionStorage.getItem('ssd-wl') || 'null'); } catch (e) { return null; } }
  function saveSolo() {
    if (W.solo !== 'ai') return;
    try {
      sessionStorage.setItem('ssd-wl-solo', JSON.stringify({ solo: 'ai', max: W.max, lim: W.lim, diff: W.diff, seed: W.seed, name: W.name, epoch: W.epoch, seats: W.seats, rec: W.rec, ai: W.ai, gKey: W.gKey, gAt: W.gAt }));
    } catch (e) {}
  }
  function restore(s) {
    W.made = !!s.made; W.rn = typeof s.rn === 'string' ? s.rn.slice(0, 14) : ''; W.ph = typeof s.ph === 'string' ? s.ph : '';
    W.max = okMax(s.max); W.lim = okLim(s.lim); W.seed = +s.seed || 1;
    W.name = typeof s.name === 'string' ? s.name.slice(0, 8) : ''; W.pid = typeof s.pid === 'string' ? s.pid : ''; W.hostPid = typeof s.hostPid === 'string' ? s.hostPid : ''; W.lockCode = s.code;
    W.epoch = +s.epoch || 0; W.go = typeof s.go === 'number' ? s.go : -1; W.ok = seatList(s.ok);
    W.seats = s.seats ? seatList(s.seats) : null; W.seatsEp = typeof s.seatsEp === 'number' ? s.seatsEp : -1;
    var r = obj(s.rec), c = cleanRec(r); W.rec = { v: +r.v || 0, s: c.s, m: c.m };
    W.cache = obj(s.cache); W.lost = lostIn(s.lost); W.gKey = typeof s.gKey === 'string' ? s.gKey : ''; W.gAt = +s.gAt || 0;
  }
  function reset(ep) {
    W.epoch = ep; W.lost = {}; W.seats = null; W.seatsEp = -1; W.rec = newRec();
    W.selPiece = -1; W.dest = null; W.brkMode = false; W.brkChoices = null; W.setupType = 'sq';
    W.gKey = ''; W.gAt = 0; W.seed = ((Math.random() * 1e9) | 0) + 1;
  }
  function elapsed() { return W.gAt ? Date.now() - W.gAt : 0; }
  function msLeft(d) { d = d || view(); return (d.phase === 'setup' || d.phase === 'play') ? Math.max(0, turnMs() - elapsed()) : 0; }
  function leftFrac(d) { d = d || view(); return (d.phase === 'setup' || d.phase === 'play') ? msLeft(d) / turnMs() : 1; }

  function clearSel() { W.selPiece = -1; W.dest = null; W.brkMode = false; W.brkChoices = null; }
  function clearCountTimer() {
    if (W.cntT) { clearTimeout(W.cntT); W.cntT = null; }
    if (W.popT) { clearTimeout(W.popT); W.popT = null; }
  }
  function scheduleCount() {
    clearCountTimer();
    if (!on()) return;
    var d = view();
    if (d.phase !== 'end') return;
    var ct = countTerritory(d.state);
    if (W.cntStep >= ct.seq.length) {
      if (!W.popReady) {
        var waitPop = +window.__wlCntMs === 0 ? 0 : 750;
        W.popT = setTimeout(function () {
          W.popT = null;
          if (!on()) return;
          W.popReady = true;
          render();
        }, waitPop);
      }
      return;
    }
    var ms = window.__wlCntMs !== undefined ? +window.__wlCntMs : 55;
    W.cntT = setTimeout(function () {
      W.cntT = null;
      if (!on()) return;
      var cur = view();
      if (cur.phase !== 'end') return;
      var ct2 = countTerritory(cur.state);
      W.cntStep = Math.min(ct2.seq.length, W.cntStep + 1);
      render();
      scheduleCount();
    }, ms);
  }

  function sync() {
    var d = view(), k = '';
    if (d.phase === 'connecting' || d.phase === 'wait') return d;
    if (d.phase === 'setup') k = 's' + W.epoch + '-' + d.setupStep;
    else if (d.phase === 'play') k = 't' + W.epoch + '-' + d.turn;
    if (d.phase !== 'end') {
      clearCountTimer(); W.cntKey = ''; W.cntStep = 0; W.popReady = false; W.rplStep = -1;
    } else {
      var ek = 'e' + W.epoch + '-' + d.turn + '-' + d.score.join(',');
      if (W.cntKey !== ek) {
        W.cntKey = ek;
        var ct0 = countTerritory(d.state);
        if (d.alone || !ct0.seq.length || window.__wlCntMs === 0) {
          W.cntStep = ct0.seq.length; W.popReady = true;
        } else {
          W.cntStep = 0; W.popReady = false;
          scheduleCount();
        }
      }
    }
    if (k === W.gKey) return d;
    var was = W.gKey;
    W.gKey = k; W.gAt = k ? Date.now() : 0;
    clearSel();
    if (d.phase === 'setup' && d.mover === d.me) {
      W.setupType = d.fixedType || (d.remTypes && d.remTypes[0]) || 'sq';
      A.say(d.fixedType === 'sq' ? '빈 칸을 눌러 내 사각 말(□)을 배치하세요' : '배치할 말 종류를 고르고 빈 칸을 누르세요');
    } else if (d.phase === 'play' && d.mover === d.me) {
      if (d.breakOnly) {
        W.brkMode = true;
        A.say('영역이 분리됐어요! 벽 부수기로 탈출하거나 포기(종료)를 선택하세요');
      } else {
        A.say('내 차례! 말을 움직인 뒤 칸막이를 세우세요');
      }
    } else if (d.phase === 'end' && was) {
      if (d.alone && d.left[d.me]) A.say('연결이 끊겨 이번 판에서 빠졌어요', 'bad');
      else if (d.alone) A.say('다른 사람이 나가서 게임이 끝났어요', 'win');
      else if (d.me >= 0 && d.winners.indexOf(d.me) >= 0) A.say(d.winners.length > 1 ? '공동 우승! 바둑처럼 집을 세어 비교해요' : '승리! 바둑처럼 집을 세어 땅 크기를 비교해요', 'win');
      else A.say('게임 종료! 바둑처럼 집을 세어 땅 크기를 비교해요');
    }
    if (root.SSDUX) {
      if (was && d.state && d.state.lastAction) {
        var la = d.state.lastAction;
        if (la.brk) root.SSDUX.sfx('break');
        else if (la.w) root.SSDUX.sfx('wall');
        else if (la.setup) root.SSDUX.sfx('stone');
      }
      var myTurnWl = W.role !== 'S' && (d.phase === 'setup' || d.phase === 'play') && d.mover === d.me;
      root.SSDUX.setTurnAlert(myTurnWl, '벽바둑 · 내 차례!', !W.solo && myTurnWl ? ('wl:' + W.code + ':' + W.gKey) : '');
    }
    return d;
  }

  function commit() {
    var d = sync();
    push();
    saveSolo();
    render();
    if (W.solo === 'ai') aiSchedule();
    return d;
  }

  function aiSchedule() {
    if (W.aiT) { clearTimeout(W.aiT); W.aiT = null; }
    if (!on() || W.solo !== 'ai') return;
    var d = view();
    if ((d.phase !== 'setup' && d.phase !== 'play') || d.mover <= 0) return;
    var botSeat = d.mover, phase = d.phase, stepKey = phase === 'setup' ? String(d.setupStep) : String(d.turn);
    W.aiT = setTimeout(function () {
      W.aiT = null;
      if (!on() || W.solo !== 'ai' || (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused())) return;
      var cur = view();
      if (cur.phase !== phase || cur.mover !== botSeat) return;
      var bot = W.ai[botSeat - 1];
      if (!bot) return;
      if (phase === 'setup') {
        bot.rec.s[stepKey] = aiSetup(cur.state, botSeat, W.diff);
      } else {
        var mv = aiMove(cur.state, botSeat, W.diff, cur.breakOnly);
        if (mv) bot.rec.m[stepKey] = mv;
      }
      commit();
    }, 650);
  }

  function tick() {
    if (!on() || !W.R || W.left) return;
    var ps = peersNow(), host = null, best = null;
    root.SSDRoom.seats.hear(W, ps);
    ps.forEach(function (q) {
      if (q.role === 'S' || typeof q.pid !== 'string' || !q.pid || q.pid === W.pid) return;
      var c = W.cache[q.pid], ep = +q.ep || 0, v = +(q.rec && q.rec.v) || 0;
      if (!c || ep > c.ep || (ep === c.ep && v >= c.v)) W.cache[q.pid] = { ep: ep, v: v, rec: recIn(q.rec), name: String(q.name || '').slice(0, 8), left: !!(q.left || (c && c.left && c.ep === ep)) };
      else if (q.left) c.left = true;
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
        W.max = okMax(host.max); W.lim = okLim(host.lim); W.seed = +host.seed || 1;
        var hep = +host.ep || 0;
        if (hep > W.epoch) { reset(hep); W.seed = +host.seed || 1; A.say('새 게임을 준비해요'); }
        if (host.left && !inGame()) { leave().then(function () { A.showList(); A.say('방장이 나가서 방이 사라졌어요', 'bad'); }); return; }
        var hs = seatList(host.seats);
        if (host.go === hep && hep === W.epoch && !inGame() && hs.some(function (s) { return s.p === W.pid; })) { W.seats = hs; W.seatsEp = hep; A.say('시작!'); }
      } else if (W.hostQ && !inGame() && W.cache[W.hostPid] && W.cache[W.hostPid].left) { leave().then(function () { A.showList(); A.say('방장이 나가서 방이 사라졌어요', 'bad'); }); return; }
    } else {
      var src = host || best;
      if (src) {
        var ep = +src.ep || 0;
        if (host) { W.hostQ = host; W.hostPid = host.pid; if (typeof host.rn === 'string') W.rn = host.rn.slice(0, 14); }
        // 옛 버전 손님은 판 정보를 올리지 않으므로 있을 때만 받는다
        if (+src.seed) { W.max = okMax(src.max); W.lim = okLim(src.lim); W.seed = +src.seed; }
        if (ep >= W.epoch) {
          if (ep !== W.epoch) W.lost = {};
          var ss = host ? (host.go === ep ? seatList(host.seats) : null) : seatList(src.seats);
          W.epoch = ep; W.seats = ss && ss.length >= 2 ? ss : null; W.seatsEp = W.seats ? ep : -1;
        }
      }
    }
    // 끝난 판은 누가 나가도 그대로 둔다
    var dv = inGame() ? view() : null;
    if (dv && (dv.phase !== 'end' || dv.dim)) root.SSDRoom.seats.learn(W, ps, recIn);
    commit();
  }

  setInterval(function () {
    if (!on() || W.left) return;
    if (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused()) return;
    if (W.R) root.SSDRoom.seats.hear(W, peersNow());
    if (W.R && W.role === 'B' && !inGame()) {
      // 방장이 나갔거나 3분 넘게 안 보이면 방이 없어진 것이다
      var bye = !W.hostPid ? (W.R.clock() > AWAY_MS ? '방을 찾지 못했어요. 방장이 나갔을 수 있어요' : '')
        : awayFor(W.hostPid) > AWAY_MS ? '방장이 나가서 방이 사라졌어요' : '';
      if (bye) { leave().then(function () { A.showList(); A.say(bye, 'bad'); }); return; }
    }
    // 판 전체를 다시 재생하는 비싼 계산이라 한 번만 해서 아래에서 나눠 쓴다
    var d = view(), me = d.me;
    // 게임 중에 3분 넘게 소식이 없는 사람은 이번 판에서 뺀다
    if (W.R && W.role !== 'S' && inGame() && d.phase !== 'end' && root.SSDRoom.seats.expire(W, AWAY_MS, recOf)) { commit(); return; }
    if (W.R && inGame() && root.SSDRoom.seats.dim(W, AWAY_MS)) { commit(); return; }
    A.setGauge('wlGauge', leftFrac(d), msLeft(d));
    var el = $('wlLeft'); if (el) el.textContent = A.dclock(msLeft(d));
    if (W.role === 'S' || (!W.R && !W.solo) || (!W.solo && !inGame()) || !W.gAt) return;
    if (!W.solo && W.role === 'A' && W.go !== W.epoch) return;
    if (me < 0 || d.mover !== me || (d.phase !== 'setup' && d.phase !== 'play')) return;
    if (elapsed() >= turnMs()) {
      if (d.phase === 'setup') {
        W.rec.s[String(d.setupStep)] = aiSetup(d.state, me, 'easy');
        bump(); commit();
        A.say('시간이 끝나 자동으로 말이 배치됐어요');
      } else {
        var auto = aiMove(d.state, me, 'easy', d.breakOnly);
        if (auto) {
          W.rec.m[String(d.turn)] = auto;
          bump(); commit();
          A.say('시간이 끝나 자동으로 착수됐어요');
        }
      }
    }
  }, 200);

  async function start(role, code, opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (W.R || W.status || W.solo) await leave();
    if (opt.restore) restore(opt.restore);
    else {
      W.made = !!opt.made; W.rn = opt.rn || ''; W.ph = opt.ph || '';
      if (opt.made) { W.max = okMax(opt.max); W.lim = okLim(opt.lim); W.seed = +window.__wlSeed || (((Math.random() * 1e9) | 0) + 1); }
    }
    A.setMode('wall'); W.role = role; W.code = code;
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link', 'word', 'poker'); b.add('wall'); b.toggle('watch', role === 'S');
    if (W.lockCode !== code) { W.hostPid = ''; W.lockCode = code; }
    if (!W.pid) W.pid = A.newCode() + A.newCode() + A.newCode();
    if (!W.name) W.name = A.myName();
    if (role === 'A' && !W.ok.length) W.ok = [{ p: W.pid, n: W.name, a: myAv() }];
    if (!(role === 'A' && W.made)) try { history.replaceState(null, '', '#' + (role === 'S' ? 'k-' : 'b-') + code); } catch (e) {}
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
    W.solo = 'ai'; W.role = 'A'; W.name = A.myName() || '나';
    W.max = okMax(opt.max);
    W.lim = okLim(opt.lim);
    W.diff = okDiff(opt.diff);
    W.seed = +window.__wlSeed || (((Math.random() * 1e9) | 0) + 1);
    W.seats = [{ p: 'me', n: W.name, a: myAv() }];
    W.ai = [];
    for (var i = 0; i < W.max - 1; i++) {
      var bn = AI_NAMES[i] || ('AI ' + (i + 1));
      W.seats.push({ p: 'ai' + i, n: bn, a: aiAv(bn) });
      W.ai.push({ rec: newRec() });
    }
    W.seatsEp = W.epoch; W.go = W.epoch;
    A.setMode('wall');
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link', 'word', 'poker', 'watch'); b.add('wall');
    commit();
  }

  async function leave() {
    if (A && A.showResult) A.showResult(null);
    if (W.aiT) { clearTimeout(W.aiT); W.aiT = null; }
    clearCountTimer();
    if (W.R && W.role !== 'S') { W.left = true; push(); await new Promise(function (r) { setTimeout(r, 300); }); }
    try { if (W.unsub) W.unsub(); } catch (e) {}
    try { if (W.R) await W.R.leave(); } catch (e) {}
    W = fresh(); saved = '';
    document.body.classList.remove('watch', 'wall');
    try { sessionStorage.removeItem('ssd-wl'); sessionStorage.removeItem('ssd-wl-solo'); } catch (e) {}
    if (/^#[bk]-/.test(location.hash || '')) try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
  }
  function joinUrl() { return location.href.split('#')[0] + '#b-' + W.code + (W.ph ? '-' + W.ph : ''); }

  /* ---------- 화면 그리기 ---------- */
  function replayStateAt(d, step) {
    var st = initState(W.seed, d.n);
    var lim = Math.max(0, Math.min(step, d.history.length));
    for (var i = 0; i < lim; i++) {
      var h = d.history[i];
      if (h.setup) {
        st.pieces.push({ id: st.pieces.length, owner: h.seat, type: h.t, r: h.r, c: h.c });
        st.lastAction = h;
        st.setupIdx++;
      } else {
        var nxt = applyMove(st, h.seat, h.pass ? { pass: 1 } : { p: h.p, tr: h.tr, tc: h.tc, w: h.w, brk: h.brk || '' });
        if (nxt) st = nxt;
      }
    }
    return { state: st, reg: analyzeRegions(st) };
  }

  function replayBarHtml(d) {
    if (d.phase !== 'end' || !d.history || !d.history.length) return '';
    var total = d.history.length;
    var cur = (W.rplStep >= 0 && W.rplStep <= total) ? W.rplStep : total;
    var label = cur === 0 ? '초기 판 (0수)' : (cur + ' / ' + total + '수' + (cur === total ? ' (최종)' : ''));
    return '<div class="ux-rpl" id="wlReplay"><div class="ux-rpl-top"><span>🎬 수순 복기</span><b>' + label + '</b></div>'
      + '<div class="ux-rpl-bar">'
      + '<button type="button" class="ux-rpl-btn" data-wl="rpl" data-s="0"' + (cur <= 0 ? ' disabled' : '') + ' title="처음">⏮</button>'
      + '<button type="button" class="ux-rpl-btn" data-wl="rpl" data-s="' + Math.max(0, cur - 1) + '"' + (cur <= 0 ? ' disabled' : '') + ' title="이전 수">◀</button>'
      + '<input type="range" min="0" max="' + total + '" value="' + cur + '" data-wlrpl="1" aria-label="수순 복기 슬라이더">'
      + '<button type="button" class="ux-rpl-btn" data-wl="rpl" data-s="' + Math.min(total, cur + 1) + '"' + (cur >= total ? ' disabled' : '') + ' title="다음 수">▶</button>'
      + '<button type="button" class="ux-rpl-btn" data-wl="rpl" data-s="' + total + '"' + (cur >= total ? ' disabled' : '') + ' title="최종">⏭</button>'
      + '</div></div>';
  }

  function scoreBarHtml(d, liveCounts, counting) {
    var st = d.state, rks = ranksOf(d.score, d.maxRoom, d.dropped);
    return '<div class="wlsc">' + d.seats.map(function (s, i) {
      var isTurn = (d.phase === 'setup' || d.phase === 'play') && d.mover === i;
      var shownScore = counting ? liveCounts[i] : d.score[i];
      var cls = 'wlp' + (i === d.me ? ' me' : '') + (isTurn ? ' turn' : '') + (d.phase === 'end' && !counting && d.winners.indexOf(i) >= 0 ? ' win' : '') + ((d.left[i] || isAway(s.p)) ? ' away' : '');
      var brkTag = st.n === 3 ? ('<span class="wlbrk' + (st.breaksLeft[i] > 0 ? '' : ' used') + '" title="벽 부수기">' + (st.breaksLeft[i] > 0 ? '💥1' : '💥0') + '</span>') : '';
      var sub = d.left[i] ? '<small>나감</small>' : isAway(s.p) ? '<small>자리 비움</small>' : (d.phase === 'end' ? (counting ? '<small class="now">집 세는 중…</small>' : '<small class="ok">' + (rks[i] ? rks[i] + '위 · ' : '') + '최대 ' + d.maxRoom[i] + '집</small>') : (isTurn ? '<small class="now">차례</small>' : '<small>최대 ' + d.maxRoom[i] + '집</small>'));
      return '<span class="' + cls + '"><i class="wldot" style="background:' + PCOLORS[i] + '"></i>' + avTag(s.a, s.n, 'xs') + A.esc(s.n) + ' <b>' + shownScore + '집</b>' + brkTag + ' ' + sub + '</span>';
    }).join('') + '</div>';
  }

  function territoryCompareHtml(d, ct, shownStep) {
    var totalCells = N * N;
    var counting = shownStep < ct.seq.length;
    var liveCounts = [];
    for (var s = 0; s < d.n; s++) liveCounts.push(0);
    for (var k = 0; k < shownStep && k < ct.seq.length; k++) liveCounts[ct.seq[k].owner]++;
    var curEntry = counting && shownStep > 0 ? ct.seq[shownStep - 1] : null;
    var rks = ranksOf(d.score, d.maxRoom, d.dropped);

    // 49칸 비율 비교 막대
    var segs = [];
    var usedSum = 0;
    for (var si = 0; si < d.n; si++) {
      var cnt = counting ? liveCounts[si] : d.score[si];
      usedSum += cnt;
      if (cnt > 0) {
        var pct = (cnt / totalCells * 100).toFixed(2);
        segs.push('<span class="wlbarseg" style="width:' + pct + '%;background:' + PCOLORS[si] + '">' + (cnt >= 4 ? (cnt + '집') : '') + '</span>');
      }
    }
    var remEmpty = Math.max(0, totalCells - usedSum);
    if (remEmpty > 0) {
      segs.push('<span class="wlbarseg empty" style="width:' + (remEmpty / totalCells * 100).toFixed(2) + '%">' + (!counting && remEmpty >= 4 ? ('빈 ' + remEmpty) : '') + '</span>');
    }

    // 순위별 집 세기 비교 카드
    var ord = d.seats.map(function (seatObj, i) {
      return { i: i, n: seatObj.n, sc: d.score[i], live: liveCounts[i], mr: d.maxRoom[i], rk: rks[i], rooms: ct.roomsBySeat[i] || [] };
    });
    if (!counting) ord.sort(function (a, b) { return (a.rk || 99) - (b.rk || 99) || a.i - b.i; });

    var rowsHtml = ord.map(function (x) {
      var val = counting ? x.live : x.sc;
      var barW = Math.round(val / totalCells * 100);
      var roomTags = !counting && x.rooms.length
        ? x.rooms.map(function (rm, idx) {
            return '<span class="wlrm' + (idx === 0 ? ' big' : '') + '">' + (idx === 0 ? '최대 방 ' : '방 ') + rm.size + '집</span>';
          }).join('')
        : (counting ? '<span class="wlrm">계집 중…</span>' : '<span class="wlrm">확정 집 없음</span>');
      var badge = !counting ? (x.rk === 1 ? '👑 1위' : x.rk ? x.rk + '위' : '나감') : (curEntry && curEntry.owner === x.i ? '▶ 세는 중' : '대기');
      return '<div class="wlcmprow' + (!counting && x.rk === 1 ? ' win' : '') + (x.i === d.me ? ' me' : '') + '">'
        + '<div class="wlcmptop"><span class="wlcmpn"><i class="wldot" style="background:' + PCOLORS[x.i] + '"></i><b>' + badge + '</b> ' + A.esc(x.n) + '</span>'
        + '<strong class="wlcmptot" style="color:' + PCOLORS[x.i] + '">' + val + '집 <small>(' + Math.round(val / totalCells * 100) + '%)</small></strong></div>'
        + '<div class="wlcmptrack"><span class="wlcmpfill" style="width:' + barW + '%;background:' + PCOLORS[x.i] + '"></span></div>'
        + '<div class="wlcmprooms">' + roomTags + '</div></div>';
    }).join('');

    // 승패 차이 요약
    var diffNote = '';
    if (!counting && !d.alone && ord[1].rk) {
      var top = ord[0], sec = ord[1];
      if (d.winners.length > 1) {
        diffNote = '총 ' + top.sc + '집 · 최대 단일 영역 ' + top.mr + '집까지 완전 동률로 공동 우승입니다!';
      } else if (top.sc === sec.sc) {
        diffNote = '총 ' + top.sc + '집 동점! 가장 넓은 단일 영역 ' + top.mr + '집 vs ' + sec.mr + '집으로 ' + A.esc(top.n) + ' 님 승리!';
      } else {
        diffNote = A.esc(top.n) + ' 님이 ' + A.esc(sec.n) + ' 님보다 +' + (top.sc - sec.sc) + '집 더 넓게 차지했습니다! (빈 땅 ' + ct.emptyCells + '칸)';
      }
    } else if (counting) {
      diffNote = '바둑 계집 진행 중 (' + shownStep + ' / ' + ct.seq.length + '집)';
    }

    var ctrlBtn = counting
      ? '<button type="button" class="go sm" data-wl="cntall">한 번에 집 세기 →</button>'
      : (ct.seq.length ? '<button type="button" class="ghost sm" data-wl="cntreplay">↻ 집 세기 다시 보기</button>' : '');

    return '<div class="wlcmp" id="wlCompare">'
      + '<div class="wlcmphd"><b>🏁 땅 크기 비교 (바둑 집 세기 · 전체 49칸)</b>' + ctrlBtn + '</div>'
      + '<div class="wlbarall">' + segs.join('') + '</div>'
      + '<div class="wlcmplist">' + rowsHtml + '</div>'
      + (diffNote ? '<p class="wlcmpnote">' + diffNote + '</p>' : '')
      + '</div>';
  }

  function boardHtml(d, ct, shownStep) {
    var st = d.state, reg = d.reg;
    var myTurn = d.me >= 0 && d.mover === d.me;
    var pieces = st.pieces.slice();
    var movedFromKey = -1;
    // 말이 이동한 직후: 선택된 말을 목적지 칸에 고정 배치하고 출발 칸에 흔적 표시
    if (myTurn && d.phase === 'play' && W.selPiece >= 0 && W.dest) {
      pieces = pieces.map(function (p) {
        if (p.id === W.selPiece) {
          movedFromKey = cellKey(p.r, p.c);
          return { id: p.id, owner: p.owner, type: p.type, r: W.dest.r, c: W.dest.c };
        }
        return p;
      });
    }
    var pieceMap = {};
    pieces.forEach(function (p) { pieceMap[cellKey(p.r, p.c)] = p; });

    // 종료 집 세기 표시 맵 (shownStep 까지 카운트된 칸만 번호/선명한 색 표시)
    var endNumMap = {}, endJustCell = -1;
    if (d.phase === 'end' && ct) {
      var lim = Math.min(shownStep, ct.seq.length);
      for (var ci = 0; ci < lim; ci++) {
        endNumMap[ct.seq[ci].cell] = ct.seq[ci];
      }
      if (lim > 0 && lim < ct.seq.length) endJustCell = ct.seq[lim - 1].cell;
    }

    // 선택된 말의 합법 목적지 맵
    var destMap = {};
    if (myTurn && d.phase === 'play' && W.selPiece >= 0 && !W.dest) {
      var sp = null;
      for (var pi = 0; pi < st.pieces.length; pi++) if (st.pieces[pi].id === W.selPiece) { sp = st.pieces[pi]; break; }
      if (sp) {
        var useBrk = W.brkMode || d.breakOnly;
        var moves = pieceMoves(st, sp, useBrk);
        moves.forEach(function (mv) {
          if (d.breakOnly && reg.cellComp[cellKey(mv.r, mv.c)] === reg.cellComp[cellKey(sp.r, sp.c)]) return;
          var k = cellKey(mv.r, mv.c);
          if (!destMap[k]) destMap[k] = [];
          destMap[k].push(mv.brk);
        });
      }
    }

    // 말이 움직인 뒤 설치할 칸막이(벽) 후보 맵
    var wallChoiceMap = {};
    if (myTurn && d.phase === 'play' && W.dest && !W.brkChoices) {
      wallOptions(st, W.dest.r, W.dest.c, W.dest.brk).forEach(function (e) { wallChoiceMap[e] = 1; });
    }
    // 대각선 벽 부수기 시 2개의 후보 벽 중 고를 때
    var brkPickMap = {};
    if (myTurn && d.phase === 'play' && W.brkChoices) {
      W.brkChoices.edges.forEach(function (e) { brkPickMap[e] = 1; });
    }

    // 이동 가능한 내 말 ID 집합
    var movableMap = {};
    if (myTurn && d.phase === 'play' && !W.dest) {
      var uBrk = W.brkMode || d.breakOnly;
      st.pieces.forEach(function (p) {
        if (p.owner !== d.me) return;
        var ms = pieceMoves(st, p, uBrk);
        if (d.breakOnly) ms = ms.filter(function (m) { return reg.cellComp[cellKey(m.r, m.c)] !== reg.cellComp[cellKey(p.r, p.c)]; });
        if (ms.length) movableMap[p.id] = 1;
      });
    }

    var last = st.lastAction;
    var lastWall = last && last.w ? last.w : '';
    var lastCell = last && !last.pass ? cellKey(last.setup ? last.r : last.tr, last.setup ? last.c : last.tc) : -1;

    // 13×13 CSS Grid: 짝수 인덱스(0,2..12)는 칸(7개), 홀수 인덱스(1,3..11)는 칸막이(6개)
    var colsHead = '<div class="wlcols"><span></span>' + COLS.map(function (ch) { return '<span>' + ch + '</span>'; }).join('') + '</div>';
    var grid = [];
    for (var gr = 0; gr < 2 * N - 1; gr++) {
      var isCellRow = gr % 2 === 0;
      var r = gr >> 1;
      for (var gc = 0; gc < 2 * N - 1; gc++) {
        var isCellCol = gc % 2 === 0;
        var c = gc >> 1;
        if (isCellRow && isCellCol) {
          var ck = cellKey(r, c);
          var pc = pieceMap[ck];
          var own = reg.cellOwner[ck];
          var endInfo = endNumMap[ck] || null;
          var bgStyle = '';
          if (d.phase === 'end') {
            if (endInfo) bgStyle = ' style="background:' + PTINTS[endInfo.owner] + ';border-color:' + PCOLORS[endInfo.owner] + '"';
          } else if (own >= 0) {
            bgStyle = ' style="background:' + PTINTS[own] + '"';
          }
          var cls = 'wlcell'
            + (own >= 0 && d.phase !== 'end' ? ' own' : '')
            + (d.phase === 'end' && endInfo ? ' counted' : '')
            + (d.phase === 'end' && own < 0 ? ' neutral' : '')
            + (ck === endJustCell ? ' justcnt' : '')
            + (d.phase !== 'end' && ck === lastCell ? ' last' : '')
            + (ck === movedFromKey ? ' from' : '');
          var isSetupTap = myTurn && d.phase === 'setup' && !pc;
          var isDestTap = myTurn && d.phase === 'play' && !W.dest && !!destMap[ck];
          var isPieceTap = myTurn && d.phase === 'play' && !W.dest && pc && pc.owner === d.me && movableMap[pc.id];
          var isOriginCancel = myTurn && d.phase === 'play' && W.dest && ck === movedFromKey;
          var isMovedSelf = myTurn && d.phase === 'play' && W.dest && pc && pc.id === W.selPiece;
          var attr = '';
          if (isSetupTap) { cls += ' tap setup'; attr = ' data-wl="setup" data-r="' + r + '" data-c="' + c + '"'; }
          else if (isDestTap) { cls += ' tap dest' + ((W.brkMode || d.breakOnly) ? ' brk' : ''); attr = ' data-wl="move" data-r="' + r + '" data-c="' + c + '"'; }
          else if (isPieceTap) { cls += ' tap' + (pc.id === W.selPiece ? ' sel' : ''); attr = ' data-wl="piece" data-p="' + pc.id + '"'; }
          else if (isOriginCancel) { cls += ' tap'; attr = ' data-wl="cancel"'; }
          else if (isMovedSelf) { cls += ' sel'; }
          var inner = '';
          if (pc) {
            var pcls = 'wlpc ' + pc.type + (pc.id === W.selPiece ? ' sel' : '');
            var glyph = pc.type === 'sq' ? '✚' : '↱';
            inner = '<span class="' + pcls + '" style="background:' + PCOLORS[pc.owner] + '" title="' + (pc.type === 'sq' ? '사각 말(직진 1~2칸)' : '원형 말(1칸·꺾기)') + '">' + glyph + '<em class="wlpo">' + (pc.owner + 1) + '</em></span>';
            if (endInfo) inner += '<i class="wlhbadge" style="background:' + PCOLORS[endInfo.owner] + '">' + endInfo.num + '</i>';
          } else if (endInfo) {
            inner = '<span class="wlhnum" style="color:' + PCOLORS[endInfo.owner] + '">' + endInfo.num + '</span>';
          } else if (d.phase === 'end' && own < 0) {
            inner = '<span class="wlhzero">·</span>';
          } else if (isDestTap) {
            inner = '<span class="wldestdot">' + ((W.brkMode || d.breakOnly) ? '💥' : '') + '</span>';
          } else if (isOriginCancel) {
            inner = '<span class="wlfromdot" title="누르면 이동 취소">↩</span>';
          }
          grid.push('<div class="' + cls + '"' + bgStyle + attr + '>' + inner + '</div>');
        } else if (isCellRow && !isCellCol) {
          // 세로 칸막이: v_r_c
          var ve = 'v_' + r + '_' + c;
          var vBroken = W.dest && W.dest.brk === ve;
          var vHas = !!st.walls[ve] && !vBroken;
          var vPick = !!wallChoiceMap[ve];
          var vBrkPick = !!brkPickMap[ve];
          var vcls = 'wlw v' + (vHas ? ' on' : '') + (d.phase !== 'end' && ve === lastWall ? ' last' : '') + (vPick ? ' pick' : '') + (vBrkPick ? ' brkpick' : '') + (vBroken ? ' broken' : '');
          var vattr = vPick ? (' data-wl="wall" data-e="' + ve + '"') : vBrkPick ? (' data-wl="brkedge" data-e="' + ve + '"') : '';
          grid.push('<div class="' + vcls + '"' + vattr + '></div>');
        } else if (!isCellRow && isCellCol) {
          // 가로 칸막이: h_r_c
          var he = 'h_' + r + '_' + c;
          var hBroken = W.dest && W.dest.brk === he;
          var hHas = !!st.walls[he] && !hBroken;
          var hPick = !!wallChoiceMap[he];
          var hBrkPick = !!brkPickMap[he];
          var hcls = 'wlw h' + (hHas ? ' on' : '') + (d.phase !== 'end' && he === lastWall ? ' last' : '') + (hPick ? ' pick' : '') + (hBrkPick ? ' brkpick' : '') + (hBroken ? ' broken' : '');
          var hattr = hPick ? (' data-wl="wall" data-e="' + he + '"') : hBrkPick ? (' data-wl="brkedge" data-e="' + he + '"') : '';
          grid.push('<div class="' + hcls + '"' + hattr + '></div>');
        } else {
          // 교차점
          grid.push('<div class="wlj"></div>');
        }
      }
    }
    var rowsLab = '<div class="wlrows">' + [1, 2, 3, 4, 5, 6, 7].map(function (n) { return '<span>' + n + '</span>'; }).join('') + '</div>';
    return '<div class="wlwrap">' + colsHead + '<div class="wlmain">' + rowsLab + '<div class="wlgrid" id="wlGrid">' + grid.join('') + '</div></div></div>';
  }

  function render() {
    if (!on()) return;
    var d = view(), st = d.state;
    var who = '', board = '', ctrl = '', info = '';
    if (A.showResult && (W.role === 'S' || d.phase !== 'end' || !W.popReady)) A.showResult(null);

    if (d.phase === 'connecting' || d.phase === 'noroom' || d.phase === 'wait' || d.phase === 'full') {
      var msg = d.phase === 'connecting' ? '연결하는 중…' : d.phase === 'noroom' ? '연결할 수 없어요' : d.pw ? '비밀번호가 필요한 방이에요' : d.phase === 'full' ? '이미 가득 찼거나 시작된 방이에요.' : '방장을 기다리는 중…';
      board = '<div class="curtain"><p class="invite">' + msg + '</p>' + (d.phase === 'wait' && W.role === 'B' ? '<small>방장이 다른 앱을 보고 있으면 조금 걸려요. 3분 동안 소식이 없으면 목록으로 돌아가요.</small>' : d.pw ? '<small>목록에서 이 방을 고르면 비밀번호를 넣을 수 있어요. 구경은 비밀번호 없이 할 수 있어요.</small>' : '') + (d.phase === 'full' ? '<button type="button" class="go" data-wl="watch">관전하기</button>' : '') + '<button type="button" class="ghost" data-wl="home">목록으로</button></div>';
      A.paint(who, board, ctrl, info, false, {});
      return;
    }

    if (d.phase === 'lobby') {
      var list = d.list || [];
      who = A.esc(W.rn || '벽바둑 방') + ' · 대기실 (' + list.length + '/' + W.max + '명)';
      var rows = list.map(function (s, i) {
        return '<div class="wlseat"><i class="wldot" style="background:' + PCOLORS[i % 3] + '"></i>' + avTag(s.a, s.n, 'sm') + '<b>' + A.esc(s.n) + '</b>' + (i === 0 ? '<small>방장</small>' : '') + '</div>';
      }).join('');
      var rulesSummary = '<div class="wlguide"><b>벽바둑 규칙 요약</b>'
        + '<span>• <b>□ 사각 말</b>: 상하좌우 직선으로 1~2칸 이동</span>'
        + '<span>• <b>○ 원형 말</b>: 1칸 이동 또는 1칸 후 90° 꺾기 이동</span>'
        + '<span>• 매 차례 <b>말을 이동</b>한 뒤(제자리 불가) <b>인접한 변에 벽 1개</b> 설치</span>'
        + '<span>• ' + (W.max === 3 ? '<b>3인전</b>: 사각1·원형1 배치 + <b>1인 1회 벽 부수기(💥)</b> 가능' : '<b>2인전</b>: 원형2 고정 배치 + 사각2 스네이크 배치') + '</span></div>';
      board = '<div class="curtain"><p class="invite">' + A.esc(W.rn || '벽바둑') + '</p>'
        + '<div class="wllist">' + rows + '</div>'
        + '<p class="wlnote">' + W.max + '인전 · 차례당 ' + W.lim + '분 · ' + (list.length < W.max ? '상대를 기다리는 중 (' + list.length + '/' + W.max + '명)' : '모두 모였어요!') + '</p>'
        + rulesSummary
        + (W.role === 'A' ? '<button type="button" class="go" data-wl="go"' + (list.length < W.max ? ' disabled' : '') + '>게임 시작 (' + list.length + '/' + W.max + ')</button><button type="button" class="ghost" data-wl="copy">초대 링크 보내기</button>' : '<p class="wlnote">방장이 시작하면 게임이 열려요</p>')
        + '<button type="button" class="ghost" data-wl="home">그만하기</button></div>';
      A.paint(who, board, ctrl, info, false, {});
      return;
    }

    var myTurn = d.me >= 0 && d.mover === d.me;
    var meOut = d.me >= 0 && !!d.left[d.me];
    var moverName = d.mover >= 0 && d.seats[d.mover] ? d.seats[d.mover].n : '';
    var topBadge = W.solo === 'ai' ? ('벽바둑 · AI 대전 (' + DIFF[W.diff] + ')') : (A.esc(W.rn || '벽바둑') + (W.role === 'S' ? ' · 관전' : ''));

    var topG = null;
    if (d.phase === 'setup') {
      who = topBadge + ' · 말 배치 (' + (d.setupStep + 1) + '/' + d.setupTotal + ')';
      topG = { id: 'wlGauge', clock: W.gKey||null, f: leftFrac(), ms: msLeft(), label: '말 배치 남은 시간' };
    } else if (d.phase === 'play') {
      who = topBadge + ' · ' + (d.turn + 1) + '수째';
      topG = { id: 'wlGauge', clock: W.gKey||null, f: leftFrac(), ms: msLeft(), label: myTurn ? '내 차례 남은 시간' : '차례 남은 시간' };
    } else {
      who = topBadge + ' · 게임 종료';
    }

    // 역할/단계 배너
    var banner = '';
    if (d.phase === 'setup') {
      if (myTurn) {
        var typePicker = '';
        if (!d.fixedType && d.remTypes.length > 1) {
          typePicker = '<div class="wlpick"><span>배치할 말 선택:</span>'
            + '<button type="button" class="chip' + (W.setupType === 'sq' ? ' on' : '') + '" data-wl="stype" data-t="sq">□ 사각 말 (직진 1~2칸)</button>'
            + '<button type="button" class="chip' + (W.setupType === 'ci' ? ' on' : '') + '" data-wl="stype" data-t="ci">○ 원형 말 (1칸·꺾기)</button></div>';
        }
        var labelType = (d.fixedType || W.setupType) === 'sq' ? '사각 말(□)' : '원형 말(○)';
        banner = '<div class="wlrole my"><span class="wlrb">초기 배치 · 내 차례</span><strong>빈 칸을 눌러 ' + labelType + '을 놓으세요</strong><small>2인전은 원형 말 2개가 미리 놓여 있고 사각 말 2개를 교대로 배치해요. 3인전은 사각·원형 각 1개를 배치해요.</small>' + typePicker + '</div>';
      } else {
        banner = '<div class="wlrole wait"><span class="wlrb">초기 배치</span><strong>' + A.esc(moverName) + ' 님이 말을 배치하고 있어요…</strong><small>차례가 오면 빈 칸을 눌러 말을 놓을 수 있어요.</small></div>';
      }
    } else if (d.phase === 'play') {
      if (myTurn) {
        if (W.brkChoices) {
          banner = '<div class="wlrole brk"><span class="wlrb">💥 벽 부수기 방향 선택</span><strong>빨갛게 빛나는 벽 중 부술 벽 1개를 누르세요</strong><small>선택한 벽을 부수고 이동한 뒤 인접한 변에 새 벽을 세웁니다.</small></div>';
        } else if (W.dest) {
          banner = '<div class="wlrole wall"><span class="wlrb">STEP 2 · 칸막이 설치</span><strong>이동한 말(' + coordLabel(W.dest.r, W.dest.c) + ') 주변의 금색 칸막이 중 1곳을 눌러 세우세요</strong><small>출발 칸(↩)이나 아래 이동 취소를 누르면 다른 곳으로 다시 움직일 수 있어요.</small></div>';
        } else if (d.breakOnly) {
          banner = '<div class="wlrole brk"><span class="wlrb">💥 최종 벽 부수기 기회</span><strong>모든 영역이 분리됐어요! 벽을 부수고 탈출하거나 종료하세요</strong><small>남은 벽 부수기(1회)로 다른 구역에 침투할 수 있습니다. 지금 점수가 유리하다면 포기하고 종료하세요.</small></div>';
        } else if (W.selPiece >= 0) {
          var sp = null;
          for (var si = 0; si < st.pieces.length; si++) if (st.pieces[si].id === W.selPiece) { sp = st.pieces[si]; break; }
          banner = '<div class="wlrole my"><span class="wlrb">STEP 1 · 이동할 칸 선택</span><strong>' + (sp && sp.type === 'sq' ? '□ 사각 말 (직진 1~2칸)' : '○ 원형 말 (1칸·ㄱ자 꺾기)') + ' 이동 칸을 누르세요</strong><small>' + (W.brkMode ? '💥 벽 부수기 활성: 벽 1개를 부수고 건너갈 수 있어요.' : '이동할 칸을 누르면 그 말 주변에 칸막이 설치 위치가 나타납니다.') + '</small></div>';
        } else {
          banner = '<div class="wlrole my"><span class="wlrb">내 차례</span><strong>움직일 내 말을 먼저 누르세요</strong><small>□ 사각 말은 직진 1~2칸, ○ 원형 말은 1칸 또는 90° 꺾기 이동(제자리 불가).</small></div>';
        }
      } else {
        banner = '<div class="wlrole wait"><span class="wlrb">상대 차례</span><strong>' + A.esc(moverName) + ' 님이 생각하고 있어요…</strong><small>' + (meOut ? '연결이 3분 넘게 끊겨 이번 판에서는 빠졌어요. 남은 판은 구경할 수 있어요. ' : '') + '모든 영역이 벽으로 완전히 분리되면 게임이 끝나고 바둑처럼 집을 세어 승부해요.</small></div>';
      }
    } else {
      var winNames = d.winners.map(function (i) { return d.seats[i] ? d.seats[i].n : ''; }).join(', ');
      banner = '<div class="wlrole end"><span class="wlrb">게임 종료 · 바둑 집 세기</span><strong>' + (d.alone ? (meOut ? '연결이 3분 넘게 끊겨 이번 판에서는 빠졌어요' : '상대가 나가서 경기가 종료됐어요') : A.esc(winNames) + (d.winners.length > 1 ? ' 공동 우승!' : ' 님 우승!')) + '</strong><small>각자 차지한 땅에 집 번호가 매겨집니다. 총 집 수 → 동점 시 가장 넓은 단일 영역 순으로 우승해요.</small></div>';
    }

    // 종료 집 세기 상태 계산
    var endCt = d.phase === 'end' ? countTerritory(st) : null;
    var shownStep = endCt ? Math.min(W.cntStep, endCt.seq.length) : 0;
    var isCounting = !!endCt && shownStep < endCt.seq.length;
    var liveCounts = [];
    for (var lc = 0; lc < d.n; lc++) liveCounts.push(0);
    if (endCt) {
      for (var li = 0; li < shownStep; li++) liveCounts[endCt.seq[li].owner]++;
    }

    // 액션 바 (벽 부수기 토글 / 이동 취소 / 종료 동의 — 고정 높이로 판 흔들림 방지)
    var btns = [];
    if (myTurn && d.phase === 'play') {
      if (W.dest || W.brkChoices) {
        btns.push('<button type="button" class="ghost" data-wl="cancel">↩ 이동 취소</button>');
      } else if (d.breakOnly) {
        btns.push('<button type="button" class="go" data-wl="passbrk">벽 부수기 안 함 · 그대로 종료</button>');
      } else if (st.n === 3 && st.breaksLeft[d.me] > 0) {
        btns.push('<button type="button" class="wlbrkbtn' + (W.brkMode ? ' on' : '') + '" data-wl="brkmode">💥 벽 부수기 ' + (W.brkMode ? '켜짐 (취소)' : '사용 (1회 남음)') + '</button>');
      }
    }
    var acts = d.phase === 'play' ? ('<div class="wlacts">' + btns.join('') + '</div>') : '';
    var cmpHtml = endCt ? territoryCompareHtml(d, endCt, shownStep) : '';
    var rplHtml = replayBarHtml(d);
    var inRpl = d.phase === 'end' && W.rplStep >= 0 && W.rplStep < d.history.length;
    var boardViewD = d;
    var boardCt = endCt;
    if (inRpl) {
      var snap = replayStateAt(d, W.rplStep);
      boardViewD = Object.assign({}, d, { state: snap.state, reg: snap.reg });
      boardCt = null;
    }
    var legend = '<div class="wlleg"><span><b>□ ✚</b> 사각 말: 직진 1~2칸</span><span><b>○ ↱</b> 원형 말: 1칸·90° 꺾기</span><span><i class="wlbar"></i> 공용 칸막이</span></div>';
    board = '<div class="wllayout">'
      + '<div class="wlleft">' + boardHtml(boardViewD, boardCt, shownStep) + legend + '</div>'
      + '<div class="wlright">' + scoreBarHtml(d, liveCounts, isCounting) + banner + rplHtml + acts + cmpHtml + '</div>'
      + '</div>';

    var cbtns = [];
    if (d.phase === 'end') {
      cbtns.push('<button type="button" class="go" data-wl="res">결과 팝업 보기</button>');
      if (W.solo === 'ai' || (W.role === 'A' && W.made)) cbtns.push('<button type="button" class="ghost" data-wl="again">새 게임</button>');
    }
    cbtns.push('<button type="button" class="ghost" data-wl="home">그만하기</button>');
    ctrl = cbtns.join('');

    A.paint(who, board, ctrl, info, false, {}, topG);
    if (topG) A.setGauge('wlGauge', leftFrac(), msLeft());

    if (A.showResult) {
      if (W.role !== 'S' && d.phase === 'end' && W.popReady) {
        var rks = ranksOf(d.score, d.maxRoom, d.dropped);
        var ord = d.seats.map(function (s, i) {
          var rms = endCt && endCt.roomsBySeat[i] ? endCt.roomsBySeat[i].map(function (r) { return r.size; }).join('+') : '';
          return { i: i, n: s.n, sc: d.score[i], mr: d.maxRoom[i], rk: rks[i], rms: rms };
        }).sort(function (a, b) { return (a.rk || 99) - (b.rk || 99) || a.i - b.i; });
        var listHtml = '<ol>' + ord.map(function (x) {
          var rmNote = x.rms ? (' · ' + x.rms) : '';
          return '<li class="' + (x.i === d.me ? 'me' : '') + '"><b>' + (x.rk ? x.rk + '위' : '나감') + '</b><span>' + avTag(d.seats[x.i] && d.seats[x.i].a, x.n, 'xs') + ' ' + A.esc(x.n) + '</span><em>' + x.sc + '집 (최대 ' + x.mr + rmNote + ')</em></li>';
        }).join('') + '</ol>';
        var winRaw = d.winners.map(function (i) { return d.seats[i] ? d.seats[i].n : ''; }).filter(Boolean);
        var resActs = [];
        if (W.solo === 'ai' || (W.role === 'A' && W.made)) resActs.push({ label: '다음 게임 진행', cls: 'go', onClick: function () { act('again'); } });
        resActs.push({ label: '레벨 · 옵션 변경', cls: 'new', onClick: function () { if (A.openMake) A.openMake({ kind: 'wall', wlMode: W.solo === 'ai' ? 'ai' : 'online', max: W.max, wlLim: W.lim, diff: W.diff }); } });
        resActs.push({ label: '대기실로 이동', cls: 'ghost', onClick: function () { leave().then(function () { A.showList(); }); } });
        var meWon = d.me >= 0 && d.winners.indexOf(d.me) >= 0;
        var outcome = d.me < 0 ? '' : (meWon ? (d.winners.length > 1 ? 'draw' : 'win') : 'lose');
        var wlShare = '악마들의 계획 · 벽바둑 (' + W.max + '인' + (W.solo === 'ai' ? ' AI ' + DIFF[W.diff] : '') + ')\n'
          + ord.map(function (x) { return (x.rk ? x.rk + '위 ' : '나감 ') + x.n + ' ' + x.sc + '집'; }).join(' / ');
        A.showResult({
          key: 'wlend-' + (W.code || 'solo') + '-' + W.epoch + '-' + W.seed,
          title: d.alone ? (meOut ? '게임 끝 (연결이 끊겨 빠졌어요)' : '게임 끝 (상대가 나감)') : (winRaw.join(', ') + ' 님 우승!'),
          sub: '벽바둑 바둑 집 세기 최종 순위 (' + W.max + '인전 · 총 집 수 → 최대 단일 영역)',
          list: listHtml,
          stat: outcome ? { game: 'wall', outcome: outcome, diff: W.solo === 'ai' ? W.diff : '' } : null,
          shareText: wlShare,
          actions: resActs
        });
      }
    }
  }

  /* ---------- 클릭 동작 ---------- */
  function act(a, el) {
    var d = view();
    if (a === 'home') {
      var leaveFn = function () { leave().then(function () { A.showList(); }); };
      if ((d.phase === 'setup' || d.phase === 'play') && W.role !== 'S' && A.confirmNav) {
        A.confirmNav('게임을 그만할까요?', '지금 그만하면 진행 중인 벽바둑 게임이 종료돼요.', '그만하기', leaveFn);
      } else leaveFn();
      return;
    }
    if (a === 'watch') { start('S', W.code); return; }
    if (a === 'copy') { root.SSDUX.inviteFriend('벽바둑', joinUrl(), A.say); return; }
    if (a === 'res' && d.phase === 'end') {
      var ctR = countTerritory(d.state);
      clearCountTimer(); W.cntStep = ctR.seq.length; W.popReady = true;
      if (A.reopenResult) A.reopenResult();
      else render();
      return;
    }
    if (a === 'cntall' && d.phase === 'end') {
      var ctA = countTerritory(d.state);
      clearCountTimer(); W.cntStep = ctA.seq.length; W.popReady = false;
      render();
      return;
    }
    if (a === 'rpl' && d.phase === 'end' && d.history && d.history.length) {
      W.rplStep = Math.max(0, Math.min(d.history.length, +el.dataset.s));
      if (root.SSDUX) root.SSDUX.sfx('tap');
      render(); return;
    }
    if (a === 'cntreplay' && d.phase === 'end') {
      clearCountTimer(); W.cntStep = 0; W.popReady = false;
      render(); scheduleCount();
      return;
    }
    if (a === 'go' && W.role === 'A' && !inGame() && W.ok.length >= W.max) {
      W.seats = W.ok.slice(0, W.max); W.seatsEp = W.epoch; W.go = W.epoch;
      commit(); return;
    }
    if (a === 'again' && d.phase === 'end') {
      if (W.solo === 'ai') {
        W.epoch++; W.rec = newRec(); W.ai.forEach(function (b) { b.rec = newRec(); });
        W.seed = +window.__wlSeed || (((Math.random() * 1e9) | 0) + 1);
        W.seatsEp = W.epoch; W.go = W.epoch; W.gKey = ''; W.gAt = 0; W.sig = '';
        clearSel();
        if (A.showResult) A.showResult(null);
        commit(); return;
      }
      if (W.role === 'A' && W.made) {
        var gone = W.lost;
        reset(W.epoch + 1);
        W.ok = W.ok.filter(function (s, i) { return i === 0 || !gone[s.p] && !(W.cache[s.p] && W.cache[s.p].left); });
        W.sig = '';
        if (A.showResult) A.showResult(null);
        commit(); return;
      }
    }

    if (d.me < 0 || d.mover !== d.me) return;

    if (a === 'stype' && d.phase === 'setup') {
      var t = el.dataset.t;
      if (t === 'sq' || t === 'ci') { W.setupType = t; render(); }
      return;
    }
    if (a === 'setup' && d.phase === 'setup') {
      var sr = +el.dataset.r, sc = +el.dataset.c;
      var stype = d.fixedType || W.setupType || (d.remTypes && d.remTypes[0]) || 'sq';
      if (!inBounds(sr, sc)) return;
      W.rec.s[String(d.setupStep)] = { r: sr, c: sc, t: stype };
      bump(); commit(); return;
    }

    if (d.phase !== 'play') return;

    if (a === 'cancel') {
      W.dest = null; W.brkChoices = null; render(); return;
    }
    if (a === 'brkmode' && !d.breakOnly && d.state.n === 3 && d.state.breaksLeft[d.me] > 0) {
      W.brkMode = !W.brkMode; W.dest = null; W.brkChoices = null; render(); return;
    }
    if (a === 'passbrk' && d.breakOnly) {
      W.rec.m[String(d.turn)] = { pass: 1 };
      bump(); commit(); return;
    }
    if (a === 'piece') {
      var pid = +el.dataset.p;
      W.selPiece = (W.selPiece === pid) ? -1 : pid;
      W.dest = null; W.brkChoices = null;
      if (root.SSDUX) root.SSDUX.sfx('tap');
      render(); return;
    }
    if (a === 'move' && W.selPiece >= 0) {
      if (root.SSDUX) root.SSDUX.sfx('tap');
      var mr = +el.dataset.r, mc = +el.dataset.c;
      var sp = null;
      for (var i = 0; i < d.state.pieces.length; i++) if (d.state.pieces[i].id === W.selPiece) { sp = d.state.pieces[i]; break; }
      if (!sp) return;
      var useBrk = W.brkMode || d.breakOnly;
      var cands = pieceMoves(d.state, sp, useBrk).filter(function (m) { return m.r === mr && m.c === mc; });
      if (!cands.length) return;
      if (useBrk && cands.length > 1) {
        // 원형 말 대각선 이동 시 두 경로 모두 벽 1개씩 있을 때 부술 벽 선택
        W.brkChoices = { r: mr, c: mc, edges: cands.map(function (m) { return m.brk; }) };
        W.dest = null;
      } else {
        W.dest = { r: mr, c: mc, brk: cands[0].brk || '' };
        W.brkChoices = null;
      }
      render(); return;
    }
    if (a === 'brkedge' && W.brkChoices) {
      var be = el.dataset.e;
      if (W.brkChoices.edges.indexOf(be) < 0) return;
      W.dest = { r: W.brkChoices.r, c: W.brkChoices.c, brk: be };
      W.brkChoices = null;
      render(); return;
    }
    if (a === 'wall' && W.selPiece >= 0 && W.dest) {
      var we = el.dataset.e;
      var mv = { p: W.selPiece, tr: W.dest.r, tc: W.dest.c, w: we };
      if (W.dest.brk) mv.brk = W.dest.brk;
      if (!isValidMove(d.state, d.me, mv, d.breakOnly)) return;
      W.rec.m[String(d.turn)] = mv;
      clearSel(); bump(); commit(); return;
    }
  }

  document.addEventListener('click', function (e) {
    if (!on() || !e.target.closest) return;
    var b = e.target.closest('[data-wl]');
    if (b && !b.disabled) act(b.dataset.wl, b);
  });
  document.addEventListener('input', function (e) {
    if (!on() || !e.target || !e.target.dataset || !e.target.dataset.wlrpl) return;
    var d = view();
    if (d.phase === 'end' && d.history && d.history.length) {
      W.rplStep = Math.max(0, Math.min(d.history.length, +e.target.value));
      render();
    }
  });
  document.addEventListener('keydown', function (e) {
    if (!on() || (e.target && e.target.tagName === 'INPUT') || e.ctrlKey || e.metaKey || e.altKey) return;
    var d = view();
    if (d.phase === 'end' && d.history && d.history.length) {
      var cur = (W.rplStep >= 0 && W.rplStep <= d.history.length) ? W.rplStep : d.history.length;
      if (e.key === 'ArrowLeft') { e.preventDefault(); W.rplStep = Math.max(0, cur - 1); if (root.SSDUX) root.SSDUX.sfx('tap'); render(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); W.rplStep = Math.min(d.history.length, cur + 1); if (root.SSDUX) root.SSDUX.sfx('tap'); render(); }
      return;
    }
    if (e.key === 'Escape' && d.phase === 'play' && d.mover === d.me && (W.selPiece >= 0 || W.dest || W.brkChoices)) {
      clearSel(); render();
    }
  });

  var CSS = 'body.wall .pad,body.wall .set{display:none}'
    + 'body.wall .wrap{max-width:740px}body.wall .box{padding:14px 10px 12px}'
    + 'body.wall .who{min-height:52px;display:flex;flex-direction:column;justify-content:center}'
    + '.wllayout{display:flex;flex-direction:column}.wlleft,.wlright{display:contents}'
    + '.wlsc{order:1;display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-bottom:10px}'
    + '.wlrole{order:2}.wlwrap{order:3}.wlacts{order:4}.wllayout .ux-rpl{order:5}.wlcmp{order:6}.wlleg{order:7}'
    + '.wlp{display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border:.5px solid var(--line);border-radius:999px;font-size:14px;color:var(--ink);background:var(--panel2)}'
    + '.wlp b{color:var(--accent-text);font:700 16px/1 var(--font);font-variant-numeric:tabular-nums}.wlp small{color:var(--sub);font-size:11px}.wlp small.now{color:var(--accent-text);font-weight:700}.wlp small.ok{color:#6be088}'
    + '.wlp.me{border-color:var(--accent)}.wlp.turn{box-shadow:0 0 0 1px var(--accent),0 0 12px rgba(10,132,255,.24);background:rgba(10,132,255,.14)}.wlp.win{border-color:var(--accent);background:rgba(10,132,255,.2)}.wlp.away{opacity:.5}'
    + '.wldot{display:inline-block;width:10px;height:10px;border-radius:50%;flex:none}'
    + '.wlbrk{font-size:11px;font-weight:900;padding:1px 6px;border-radius:10px;background:rgba(232,90,79,.18);color:#ff9b93;border:1px solid rgba(232,90,79,.45)}.wlbrk.used{opacity:.4;background:transparent;color:var(--sub);border-color:var(--line)}'
    + '.wlrole{max-width:640px;min-height:82px;align-content:center;margin:0 auto 10px;padding:11px 14px;border:.5px solid var(--line);border-left:4px solid var(--accent);border-radius:14px;background:var(--panel2);text-align:left;display:grid;gap:4px}'
    + '.wlrole.my{border-left-color:var(--g);background:linear-gradient(135deg,rgba(48,209,88,.14),var(--panel2))}'
    + '.wlrole.wall{border-left-color:var(--accent);background:linear-gradient(135deg,rgba(10,132,255,.16),var(--panel2))}'
    + '.wlrole.brk{border-left-color:var(--r);background:linear-gradient(135deg,rgba(255,69,58,.16),var(--panel2))}'
    + '.wlrole.wait{border-left-color:rgba(142,142,147,.6)}.wlrole.end{border-left-color:var(--accent)}'
    + '.wlrb{font-size:11px;font-weight:700;color:var(--accent-text)}.wlrole.my .wlrb{color:#6be088}.wlrole.brk .wlrb{color:#ff8a82}'
    + '.wlrole strong{font:700 15.5px/1.3 var(--font);color:#fff}.wlrole small{font-size:12.5px;color:var(--sub);line-height:1.45}'
    + '.wlpick{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:4px}.wlpick span{font-size:12px;color:var(--sub);font-weight:700}'
    + '.wlwrap{width:100%;max-width:640px;margin:0 auto 10px;user-select:none}'
    + '.wlcols{display:grid;grid-template-columns:20px repeat(7,1fr);gap:0;margin-bottom:4px;padding:0 6px;font-size:12px;color:var(--sub);text-align:center;font-weight:700}'
    + '.wlmain{display:grid;grid-template-columns:20px 1fr;align-items:stretch}'
    + '.wlrows{display:grid;grid-template-rows:repeat(7,1fr);padding:6px 0;font-size:12px;color:var(--sub);align-items:center;justify-items:center;font-weight:700}'
    + '.wlgrid{display:grid;grid-template-columns:repeat(6,1fr 14px) 1fr;grid-template-rows:repeat(6,1fr 14px) 1fr;aspect-ratio:1/1;padding:7px;border:1.5px solid rgba(255,255,255,.16);border-radius:16px;background:#111114;box-shadow:0 8px 26px rgba(0,0,0,.45);touch-action:manipulation}'
    + '.wlcell{position:relative;border-radius:8px;background:#1c1c20;border:.5px solid #2c2c34;display:flex;align-items:center;justify-content:center;transition:background-color .14s,border-color .14s}'
    + '.wlcell.last{box-shadow:inset 0 0 0 1.5px rgba(236,215,164,.55)}'
    + '.wlcell.from{border:1.5px dashed rgba(236,215,164,.55);background:#151520}'
    + '.wlcell.tap{cursor:pointer}.wlcell.tap.setup:hover{border-color:var(--gold2);background:rgba(200,164,92,.14)}'
    + '.wlcell.tap.dest{border-color:var(--g);background:rgba(53,201,139,.18)!important;box-shadow:inset 0 0 0 1.5px rgba(53,201,139,.65)}'
    + '.wlcell.tap.dest:hover{background:rgba(53,201,139,.3)!important}'
    + '.wlcell.tap.dest.brk{border-color:#e85a4f;background:rgba(232,90,79,.22)!important;box-shadow:inset 0 0 0 1.5px rgba(232,90,79,.75)}'
    + '.wlcell.sel{border-color:var(--gold2);box-shadow:0 0 0 2px rgba(236,215,164,.65)}'
    + '.wlcell.neutral{opacity:.42}.wlcell.justcnt{box-shadow:inset 0 0 0 2px #fff}'
    + '.wldestdot{width:16px;height:16px;border-radius:50%;background:rgba(127,224,179,.85);display:flex;align-items:center;justify-content:center;font-size:13px;line-height:1}'
    + '.wlcell.tap.dest.brk .wldestdot{background:transparent;width:auto;height:auto;font-size:17px}'
    + '.wlfromdot{font-size:16px;font-weight:900;color:var(--gold2);opacity:.78}'
    + '.wlpc{position:relative;width:76%;height:76%;display:flex;align-items:center;justify-content:center;color:#fff;font:900 clamp(16px,4.2vw,24px)/1 sans-serif;border:2px solid rgba(255,255,255,.85);box-shadow:0 3px 8px rgba(0,0,0,.5)}'
    + '.wlpo{position:absolute;right:2px;bottom:1px;font:900 9.5px/1 sans-serif;font-style:normal;opacity:.92;text-shadow:0 1px 2px rgba(0,0,0,.7)}'
    + '.wlpc.sq{border-radius:7px}.wlpc.ci{border-radius:50%}'
    + '.wlpc.sel{box-shadow:0 0 0 3px var(--gold2),0 3px 10px rgba(0,0,0,.6)}'
    + '.wlhnum{font:900 clamp(16px,4vw,24px)/1 var(--serif);text-shadow:0 1px 4px rgba(0,0,0,.75)}'
    + '.wlhzero{font-size:18px;color:var(--sub);opacity:.55}'
    + '.wlhbadge{position:absolute;top:2px;right:2px;min-width:19px;height:19px;padding:0 4px;border-radius:10px;color:#fff;font:900 11px/19px var(--serif);text-align:center;border:1.5px solid #0d0d13;box-shadow:0 1px 4px rgba(0,0,0,.6)}'
    + '.wlj{background:transparent}'
    + '.wlw{position:relative;border-radius:4px;background:transparent;transition:background-color .12s,border-color .12s}'
    + '.wlw.on{background:linear-gradient(180deg,#f0d89a,#c89c48);box-shadow:0 0 8px rgba(200,164,92,.45)}'
    + '.wlw.on.last{background:linear-gradient(180deg,#fff0c2,#e0b052);box-shadow:0 0 12px rgba(255,230,150,.75)}'
    + '.wlw.broken{background:rgba(232,90,79,.28);border:1px dashed #e85a4f}'
    + '.wlw.pick{cursor:pointer;background:rgba(240,216,154,.55);border:2px solid #fff2c6;box-shadow:0 0 10px rgba(236,215,164,.75);z-index:2}'
    + '.wlw.pick:hover{background:#f5df9e;border-color:#fff}'
    + '.wlw.pick::after{content:"";position:absolute;inset:-7px}'
    + '.wlw.brkpick{cursor:pointer;background:rgba(232,90,79,.85);border:2px solid #ffc7c2;box-shadow:0 0 12px rgba(232,90,79,.9);z-index:2}'
    + '.wlw.brkpick::after{content:"";position:absolute;inset:-7px}'
    + '.wlacts{display:flex;gap:8px;justify-content:center;align-items:center;flex-wrap:wrap;min-height:46px;margin:6px 0 8px}'
    + '.wlbrkbtn{padding:8px 14px;border-radius:6px;border:1.5px solid rgba(232,90,79,.6);background:rgba(232,90,79,.14);color:#ffb0a8;font:700 13.5px/1.2 sans-serif;cursor:pointer}'
    + '.wlbrkbtn.on{background:#e85a4f;color:#170a09;border-color:#ff9b93;box-shadow:0 0 12px rgba(232,90,79,.5)}'
    + '.wlcmp{max-width:640px;margin:10px auto 12px;padding:13px 14px;border:.5px solid rgba(10,132,255,.45);border-radius:16px;background:#141416;display:grid;gap:10px;text-align:left}'
    + '.wlcmphd{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}'
    + '.wlcmphd b{font:700 15px/1.2 var(--font);color:#fff}'
    + '.wlcmphd .sm{min-height:34px;padding:0 12px;font-size:12.5px}'
    + '.wlbarall{display:flex;height:26px;border-radius:8px;overflow:hidden;border:.5px solid var(--line);background:#0c0c11}'
    + '.wlbarseg{display:flex;align-items:center;justify-content:center;color:#fff;font:700 12px/1 var(--font);text-shadow:0 1px 2px rgba(0,0,0,.6);transition:width .12s linear;white-space:nowrap;overflow:hidden}'
    + '.wlbarseg.empty{background:#232330;color:var(--sub);font-weight:700;text-shadow:none}'
    + '.wlcmplist{display:grid;gap:8px}'
    + '.wlcmprow{display:grid;gap:5px;padding:9px 11px;border:.5px solid var(--line);border-radius:12px;background:var(--panel2)}'
    + '.wlcmprow.win{border-color:var(--accent);background:rgba(10,132,255,.14)}.wlcmprow.me{border-left:4px solid var(--g)}'
    + '.wlcmptop{display:flex;align-items:baseline;justify-content:space-between;gap:8px}'
    + '.wlcmpn{display:inline-flex;align-items:center;gap:6px;font-size:14.5px;color:var(--ink)}.wlcmpn b{color:var(--accent-text);font-family:var(--font)}'
    + '.wlcmptot{font:900 18px/1 var(--serif)}.wlcmptot small{font:400 12px/1 sans-serif;color:var(--sub)}'
    + '.wlcmptrack{height:9px;border-radius:5px;background:#0b0b10;overflow:hidden;border:1px solid #262634}'
    + '.wlcmpfill{display:block;height:100%;border-radius:5px;transition:width .12s linear}'
    + '.wlcmprooms{display:flex;flex-wrap:wrap;gap:5px}'
    + '.wlrm{font-size:11.5px;padding:2px 7px;border-radius:10px;background:#1b1b26;border:1px solid #2f2f40;color:var(--sub)}'
    + '.wlrm.big{color:var(--gold2);border-color:rgba(200,164,92,.45);background:rgba(200,164,92,.12);font-weight:700}'
    + '.wlcmpnote{margin:0;font-size:13px;color:var(--gold2);text-align:center;font-weight:700}'
    + '.wlleg{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;font-size:12px;color:var(--sub);margin:6px 0 8px}'
    + '.wlleg b{color:var(--gold2)}.wlbar{display:inline-block;width:16px;height:5px;border-radius:2px;background:linear-gradient(90deg,#f0d89a,#c89c48);vertical-align:middle;margin-right:3px}'
    + '.wllist{display:grid;gap:6px;width:100%;max-width:340px;margin:8px auto}'
    + '.wlseat{display:flex;align-items:center;gap:8px;padding:9px 12px;border:.5px solid var(--line);border-radius:12px;background:#141416;font-size:14px}'
    + '.wlseat small{margin-left:auto;color:var(--accent-text);font-size:11px;font-weight:700}'
    + '.wlnote{text-align:center;color:var(--sub);font-size:13.5px;margin:6px 0}'
    + '.wlguide{display:grid;gap:5px;text-align:left;max-width:460px;padding:12px 14px;border:.5px solid var(--line);border-radius:14px;background:#141416;font-size:13px;color:var(--sub);line-height:1.45;margin:6px auto}'
    + '.wlguide b{color:var(--accent-text)}.wlguide>b{font:700 14px/1.2 var(--font);margin-bottom:2px}'
    + '@media (max-width:480px){.wlgrid{grid-template-columns:repeat(6,1fr 11px) 1fr;grid-template-rows:repeat(6,1fr 11px) 1fr;padding:5px}}'
    + '@media (min-width:768px){body.wall .wrap{max-width:980px}body.wall .box{padding:12px 14px 10px}'
    + '.wllayout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}'
    + '.wlleft,.wlright{display:grid;gap:8px;align-content:start}'
    + '.wlsc,.wlrole,.wlwrap,.wlacts,.wlcmp,.wlleg,.wllayout .ux-rpl{order:initial;max-width:none;width:100%;margin:0}'
    + '.wlwrap{max-width:min(640px,calc(100dvh - 205px));margin:0 auto}'
    + '.wlsc{justify-content:flex-start}.wlp{flex:1;justify-content:center;padding:5px 8px;font-size:13px}'
    + '.wlrole{min-height:76px;padding:9px 11px}.wlacts{min-height:40px}.wlcmp{padding:10px 11px}.wlleg{margin-top:4px}}'
    + '@media (min-width:1080px){body.wall .wrap{max-width:1180px}body.wall .box{padding:14px 18px 12px}'
    + '.wllayout{grid-template-columns:minmax(0,1fr) 375px;gap:20px}'
    + '.wlwrap{max-width:min(640px,calc(100dvh - 190px))}'
    + '.wlright{gap:10px}.wlrole{padding:11px 13px}}';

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
    return { g: 'room', code: W.code, kind: 'wall', rn: W.rn, host: W.name, n: W.ok.length, max: W.max, L: 7, lv: 0, lim: W.lim, ph: W.ph || '', st: W.go === W.epoch ? 'play' : 'wait' };
  };
  api.fromHash = function () {
    var m = /^#([bk])-([a-z0-9]{4,8})(?:-([a-z0-9]{1,12}))?$/.exec(location.hash || '');
    if (!m || !A) return false;
    var watch = m[1] === 'k', code = m[2];
    if (on() && W.code === code && (W.role === 'S') === watch && (W.R || W.status === 'connecting')) return true;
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
    try { ss = JSON.parse(sessionStorage.getItem('ssd-wl-solo') || 'null'); } catch (e) {}
    if (!ss || ss.solo !== 'ai' || !Array.isArray(ss.seats) || ss.seats.length < 2) return false;
    W = fresh();
    W.solo = 'ai'; W.role = 'A'; W.name = typeof ss.name === 'string' ? ss.name.slice(0, 8) : (A.myName() || '나');
    W.max = okMax(ss.max || ss.seats.length); W.lim = okLim(ss.lim); W.diff = okDiff(ss.diff); W.seed = +ss.seed || 1;
    W.epoch = +ss.epoch || 0; W.seats = seatList(ss.seats); W.seatsEp = W.epoch; W.go = W.epoch;
    var r = obj(ss.rec), c = cleanRec(r); W.rec = { v: +r.v || 0, s: c.s, m: c.m };
    W.ai = Array.isArray(ss.ai) ? ss.ai : [];
    W.gKey = typeof ss.gKey === 'string' ? ss.gKey : ''; W.gAt = +ss.gAt || 0;
    A.setMode('wall');
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link', 'word', 'poker', 'watch'); b.add('wall');
    commit();
    A.say('이전 벽바둑 AI 대전으로 돌아왔어요');
    return true;
  };
  api.peek = function () {
    var d = view();
    return {
      phase: d.phase, mover: d.mover, me: d.me, turn: d.turn,
      setupStep: d.setupStep, setupTotal: d.setupTotal,
      score: d.score ? d.score.slice() : [], maxRoom: d.maxRoom ? d.maxRoom.slice() : [],
      winners: d.winners ? d.winners.slice() : [], breakOnly: !!d.breakOnly,
      n: d.seats ? d.seats.length : 0, role: W.role, selPiece: W.selPiece, dest: W.dest
    };
  };
  api.pauseInfo = function () {
    if (!on()) return null;
    var d = view();
    if (d.phase !== 'setup' && d.phase !== 'play') return null;
    if (W.solo === 'ai') return { gk: 'wall:ai:' + W.seed + ':' + W.epoch, canPause: true, isSpec: false, pid: 'local', name: W.name || '나' };
    if (!W.R) return null;
    var isSpec = W.role === 'S' || d.me < 0;
    return { gk: 'wall:on:' + W.code + ':' + W.epoch, canPause: !isSpec, isSpec: isSpec, pid: W.pid, name: W.name || W.role };
  };
  api.shiftTime = function (dt) {
    if (!dt || dt <= 0) return;
    if (W.gAt) W.gAt += dt;
    if (W.solo) saveSolo(); else push();
    if (W.solo === 'ai') aiSchedule();
  };
})(typeof window !== 'undefined' ? window : globalThis);
