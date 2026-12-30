/* 큐브 세기(Count the Cubes): 데블스 플랜 시즌 3 규칙 기반 3D 입체 큐브 개수 맞히기 1~8인 게임.
   - 앞부분 rules 는 화면 없이 도는 순수 함수다(tests/cube-rules.js 가 node 로 검사한다)
   - 고정 시점에서는 모든 기둥의 윗면이 100% 보이고 빈 칸에 숨은 유령 큐브가 없도록 수학적 가시성을 보장한다
   - 오답 제출 시 페널티 시간(기본 20초, 10초 선택 가능) 동안 재제출이 잠긴다
   - 온라인(2~8인 + 관전) · 혼자하기 AI 대전(2~4인) · 혼자하기 타임어택(1인)을 모두 지원한다 */
(function (root) {
  'use strict';

  var MAXP = 8;
  var ROUNDS_LIST = [3, 5, 7];
  var PEN_LIST = [10, 20];
  var VIEW_LIST = ['fix', 'rot'];
  var REVEAL_MS = 18000;
  var DIFF = {
    easy: { label: '쉬움', size: 3, maxH: 3, minCubes: 9, maxCubes: 17, timeMs: 60000 },
    normal: { label: '보통', size: 4, maxH: 4, minCubes: 18, maxCubes: 34, timeMs: 75000 },
    hard: { label: '어려움', size: 5, maxH: 5, minCubes: 30, maxCubes: 56, timeMs: 90000 }
  };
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
    return ((+seed || 1) * 2654435761 + (r + 1) * 1013904223) >>> 0;
  }
  function okDiff(d) { return DIFF[d] ? d : 'normal'; }
  function okRounds(n) { return +n === 1 || ROUNDS_LIST.indexOf(+n) >= 0 ? +n : 5; }
  function okPen(n) { return PEN_LIST.indexOf(+n) >= 0 ? +n : 20; }
  function okView(v) { return VIEW_LIST.indexOf(v) >= 0 ? v : 'fix'; }
  function okMax(n, solo) {
    var cap = solo === 'solo' ? 1 : solo === 'ai' ? 4 : MAXP;
    var min = solo === 'solo' ? 1 : 2;
    return Math.max(min, Math.min(cap, +n || min));
  }

  /* ---------- 3D 큐브 격자 유효성 · 아이소메트릭 가시성 검증 ---------- */
  function isConnected(grid) {
    var N = grid.length, total = 0, sr = -1, sc = -1, r, c;
    for (r = 0; r < N; r++) {
      for (c = 0; c < N; c++) {
        if (grid[r][c] > 0) {
          total++;
          if (sr < 0) { sr = r; sc = c; }
        }
      }
    }
    if (total === 0) return false;
    var vis = [], q = [[sr, sc]], seen = 1;
    for (r = 0; r < N; r++) vis.push(new Array(N));
    vis[sr][sc] = true;
    var dr = [-1, 1, 0, 0], dc = [0, 0, -1, 1];
    while (q.length) {
      var cur = q.shift();
      for (var k = 0; k < 4; k++) {
        var nr = cur[0] + dr[k], nc = cur[1] + dc[k];
        if (nr >= 0 && nr < N && nc >= 0 && nc < N && !vis[nr][nc] && grid[nr][nc] > 0) {
          vis[nr][nc] = true;
          seen++;
          q.push([nr, nc]);
        }
      }
    }
    return seen === total;
  }

  /* 고정 아이소메트릭 시점(yaw=45°, pitch=35.264°, 카메라 방향 +r,+c,+z)에서:
     1) 모든 비어 있지 않은 기둥 (r,c)의 최상단 큐브 z = h-1 의 윗면 양쪽 반삼각형이 100% 가려지지 않는다
     2) 모든 빈 칸 (r,c) (h=0)에 가상의 z=0 큐브를 놓았을 때 양쪽이 모두 가려지는 사각지대가 없다 */
  function isVisibleGrid(grid) {
    var N = grid.length, r, c, d;
    if (!isConnected(grid)) return false;
    for (r = 0; r < N; r++) {
      for (c = 0; c < N; c++) {
        var h = grid[r][c];
        if (h > 0) {
          for (d = 1; r + d < N && c + d < N; d++) {
            if (grid[r + d][c + d] >= h + d) return false;
          }
          for (d = 0; r + d + 1 < N && c + d < N; d++) {
            if (grid[r + d + 1][c + d] >= h + d + 1) return false;
          }
          for (d = 0; r + d < N && c + d + 1 < N; d++) {
            if (grid[r + d][c + d + 1] >= h + d + 1) return false;
          }
        } else {
          var sameBlk = false, leftBlk = false, rightBlk = false;
          for (d = 1; r + d < N && c + d < N; d++) {
            if (grid[r + d][c + d] >= d + 1) { sameBlk = true; break; }
          }
          leftBlk = sameBlk;
          rightBlk = sameBlk;
          if (!leftBlk) {
            for (d = 0; r + d + 1 < N && c + d < N; d++) {
              if (grid[r + d + 1][c + d] >= d + 2) { leftBlk = true; break; }
            }
          }
          if (!rightBlk) {
            for (d = 0; r + d < N && c + d + 1 < N; d++) {
              if (grid[r + d][c + d + 1] >= d + 2) { rightBlk = true; break; }
            }
          }
          if (leftBlk && rightBlk) return false;
        }
      }
    }
    return true;
  }

  function layerBreakdown(grid) {
    var N = grid.length, maxH = 0, r, c, z;
    for (r = 0; r < N; r++) for (c = 0; c < N; c++) if (grid[r][c] > maxH) maxH = grid[r][c];
    var layers = [];
    for (z = 0; z < maxH; z++) {
      var cnt = 0;
      for (r = 0; r < N; r++) for (c = 0; c < N; c++) if (grid[r][c] > z) cnt++;
      layers.push(cnt);
    }
    return layers;
  }

  function gridToCubes(grid) {
    var N = grid.length, cubes = [], r, c, z;
    for (r = 0; r < N; r++) {
      for (c = 0; c < N; c++) {
        for (z = 0; z < grid[r][c]; z++) {
          cubes.push({ r: r, c: c, z: z, top: z === grid[r][c] - 1, h: grid[r][c] });
        }
      }
    }
    return cubes;
  }

  function sumGrid(grid) {
    var N = grid.length, s = 0, r, c;
    for (r = 0; r < N; r++) for (c = 0; c < N; c++) s += grid[r][c];
    return s;
  }

  /* 결정론적 3D 큐브 퍼즐 생성:
     - 바닥부터 빈 공간 없이 쌓아 공중에 뜬 큐브 0개
     - 단일 연결 덩어리
     - 고정 시점('fix')은 100% 가시성·비모호성 검증 통과, 3D 회전('rot')은 다채로운 계곡/쌍봉 구조 허용 */
  function genPuzzle(seed, round, diff, viewMode) {
    var df = DIFF[okDiff(diff)];
    var vm = okView(viewMode);
    var N = df.size, maxH = df.maxH;
    var rnd = mulberry32(roundSeed(seed, round));
    var target = df.minCubes + Math.floor(rnd() * (df.maxCubes - df.minCubes + 1));
    var bestGrid = null, bestDiff = 9999;

    for (var attempt = 0; attempt < 90; attempt++) {
      var g = [], r, c;
      for (r = 0; r < N; r++) {
        var row = [];
        for (c = 0; c < N; c++) row.push(0);
        g.push(row);
      }

      if (vm === 'fix') {
        // 뒤쪽(0,0)부터 앞쪽(N-1,N-1)으로 내려오는 자연스러운 다단 지형 + 비대칭 컷아웃
        var style = Math.floor(rnd() * 4); // 0: 계단형, 1: L자 요새, 2: 쌍능선, 3: 자유 테라스
        var baseTop = Math.max(2, maxH - (rnd() < 0.25 ? 1 : 0));
        g[0][0] = baseTop;
        for (r = 0; r < N; r++) {
          for (c = 0; c < N; c++) {
            if (r === 0 && c === 0) continue;
            var cap = maxH;
            if (r > 0) cap = Math.min(cap, g[r - 1][c]);
            if (c > 0) cap = Math.min(cap, g[r][c - 1]);
            // style에 따라 테라스 모양에 개성 부여
            if (style === 1 && r >= Math.ceil(N / 2) && c >= Math.ceil(N / 2) && rnd() < 0.72) {
              g[r][c] = 0;
              continue;
            }
            if (style === 2 && r === c && r > 0 && rnd() < 0.5) {
              g[r][c] = Math.max(1, cap - 1);
              continue;
            }
            if (cap <= 0) {
              g[r][c] = 0;
            } else {
              var drop = rnd() < 0.38 ? 0 : rnd() < 0.78 ? 1 : 2;
              var val = Math.max(0, cap - drop);
              // 구석이나 가장자리가 전부 0이 되어 너무 단조롭지 않게 보정
              if (val === 0 && (r + c <= N - 1) && rnd() < 0.55) val = 1;
              g[r][c] = val;
            }
          }
        }
        // 목표 큐브 개수에 맞추어 안전한 증감 수행
        var cur = sumGrid(g);
        for (var step = 0; step < 80 && cur !== target; step++) {
          var cand = [];
          for (r = 0; r < N; r++) {
            for (c = 0; c < N; c++) {
              var old = g[r][c];
              var nv = cur < target ? old + 1 : old - 1;
              if (nv < 0 || nv > maxH) continue;
              g[r][c] = nv;
              if (isVisibleGrid(g)) cand.push([r, c, nv]);
              g[r][c] = old;
            }
          }
          if (!cand.length) break;
          var pick = cand[Math.floor(rnd() * cand.length)];
          g[pick[0]][pick[1]] = pick[2];
          cur += cur < target ? 1 : -1;
        }
      } else {
        // 3D 회전 모드: 중심이나 다중 봉우리에서 뻗어 나오는 다채로운 입체 구조 (공중 부양 0, 단일 연결)
        var sr = Math.floor(rnd() * N), sc = Math.floor(rnd() * N);
        g[sr][sc] = Math.max(2, Math.min(maxH, 2 + Math.floor(rnd() * (maxH - 1))));
        var curR = g[sr][sc];
        var guard = 0;
        while (curR < target && guard < 240) {
          guard++;
          var opts = [];
          for (r = 0; r < N; r++) {
            for (c = 0; c < N; c++) {
              if (g[r][c] >= maxH) continue;
              if (g[r][c] > 0) {
                opts.push([r, c, 2]);
              } else {
                var adj = (r > 0 && g[r - 1][c] > 0) || (r + 1 < N && g[r + 1][c] > 0)
                  || (c > 0 && g[r][c - 1] > 0) || (c + 1 < N && g[r][c + 1] > 0);
                if (adj) opts.push([r, c, 3]);
              }
            }
          }
          if (!opts.length) break;
          var pk = opts[Math.floor(rnd() * opts.length)];
          g[pk[0]][pk[1]]++;
          curR++;
        }
      }

      var tot = sumGrid(g);
      var valid = vm === 'fix' ? isVisibleGrid(g) : isConnected(g);
      var layers = layerBreakdown(g);
      var minLayers = N >= 4 ? 3 : 2;
      if (valid && layers.length >= minLayers && tot >= df.minCubes && tot <= df.maxCubes) {
        bestGrid = g;
        break;
      }
      if (valid && Math.abs(tot - target) < bestDiff && tot >= 4) {
        bestDiff = Math.abs(tot - target);
        bestGrid = g;
      }
    }

    if (!bestGrid) {
      // 결정론 안전 폴백(100% 가시성 보장 계단형)
      bestGrid = [];
      for (var fr = 0; fr < N; fr++) {
        var frow = [];
        for (var fc = 0; fc < N; fc++) {
          frow.push(Math.max(1, maxH - Math.floor((fr + fc) / 2)));
        }
        bestGrid.push(frow);
      }
    }

    var total = sumGrid(bestGrid);
    var ly = layerBreakdown(bestGrid);
    return {
      grid: bestGrid,
      size: N,
      maxH: ly.length,
      total: total,
      layers: ly,
      cubes: gridToCubes(bestGrid)
    };
  }

  /* ---------- 순수 3D 직교 투영 + Painter's Algorithm SVG 폴리곤 생성 ---------- */
  function projectCubes(puzzle, yawDeg, pitchDeg, opts) {
    opts = opts || {};
    var N = puzzle.size;
    var cubes = puzzle.cubes;
    var yaw = (yawDeg * Math.PI) / 180;
    var pitch = (pitchDeg * Math.PI) / 180;
    var cp = Math.cos(pitch), sp = Math.sin(pitch);
    var cy = Math.cos(yaw), sy = Math.sin(yaw);

    // 카메라 방향 벡터(+depth = 카메라 쪽), 화면 우측(R), 화면 상단(U)
    var camR = cp * cy, camC = cp * sy, camZ = sp;
    var rR = -sy, rC = cy;
    var uR = -sp * cy, uC = -sp * sy, uZ = cp;

    var scale = opts.scale || 34;
    var half = N / 2;

    function proj(r, c, z) {
      var dr = r - half, dc = c - half, dz = z;
      var x = (dr * rR + dc * rC) * scale;
      var y = -(dr * uR + dc * uC + dz * uZ) * scale;
      return [x, y];
    }
    function ptsStr(arr) {
      return arr.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
    }

    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    function track(p) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }

    // 바닥 격자선 (z=0)
    var floorLines = [];
    for (var i = 0; i <= N; i++) {
      var a1 = proj(i, 0, 0), b1 = proj(i, N, 0);
      var a2 = proj(0, i, 0), b2 = proj(N, i, 0);
      track(a1); track(b1); track(a2); track(b2);
      floorLines.push({ x1: a1[0], y1: a1[1], x2: b1[0], y2: b1[1] });
      floorLines.push({ x1: a2[0], y1: a2[1], x2: b2[0], y2: b2[1] });
    }
    var floorPoly = [proj(0, 0, 0), proj(N, 0, 0), proj(N, N, 0), proj(0, N, 0)];

    // Painter's depth sort (뒤 -> 앞)
    var sorted = cubes.slice().sort(function (a, b) {
      var da = (a.r + 0.5) * camR + (a.c + 0.5) * camC + (a.z + 0.5) * camZ;
      var db = (b.r + 0.5) * camR + (b.c + 0.5) * camC + (b.z + 0.5) * camZ;
      if (Math.abs(da - db) > 1e-6) return da - db;
      return (a.z - b.z) || (a.r - b.r) || (a.c - b.c);
    });

    var showRPos = camR >= 0, showCPos = camC >= 0;
    var items = [];
    var labels = [];

    for (var idx = 0; idx < sorted.length; idx++) {
      var q = sorted[idx];
      var r = q.r, c = q.c, z = q.z;
      var v000 = proj(r, c, z), v100 = proj(r + 1, c, z), v110 = proj(r + 1, c + 1, z), v010 = proj(r, c + 1, z);
      var v001 = proj(r, c, z + 1), v101 = proj(r + 1, c, z + 1), v111 = proj(r + 1, c + 1, z + 1), v011 = proj(r, c + 1, z + 1);
      track(v000); track(v100); track(v110); track(v010);
      track(v001); track(v101); track(v111); track(v011);

      var faces = [];
      // 옆면 1 (r 방향)
      var rFace = showRPos ? [v100, v110, v111, v101] : [v000, v001, v011, v010];
      // 옆면 2 (c 방향)
      var cFace = showCPos ? [v010, v110, v111, v011] : [v000, v100, v101, v001];
      // 윗면 (+z)
      var tFace = [v001, v101, v111, v011];

      // 조명 방향: 화면 좌상단에서 빛이 오도록 좌측면 밝게, 우측면 어둡게
      var rBright = showRPos ? (rR > -0.2 ? 'left' : 'right') : (rR < 0.2 ? 'left' : 'right');
      // 화면 x 기준으로 좌/우 측면 자동 구분
      var rMidX = (rFace[0][0] + rFace[1][0] + rFace[2][0] + rFace[3][0]) / 4;
      var cMidX = (cFace[0][0] + cFace[1][0] + cFace[2][0] + cFace[3][0]) / 4;
      var rTone = rMidX <= cMidX ? 'left' : 'right';
      var cTone = rTone === 'left' ? 'right' : 'left';
      if (Math.abs(camR) > 0.005) faces.push({ side: rTone, pts: ptsStr(rFace) });
      if (Math.abs(camC) > 0.005) faces.push({ side: cTone, pts: ptsStr(cFace) });
      faces.push({ side: 'top', pts: ptsStr(tFace) });

      items.push({ r: r, c: c, z: z, h: q.h, top: q.top, faces: faces });

      if (q.top) {
        var tc = proj(r + 0.5, c + 0.5, z + 1);
        labels.push({ r: r, c: c, z: z, h: q.h, x: tc[0], y: tc[1] });
      }
    }

    var pad = scale * 0.65;
    var vbX = minX - pad, vbY = minY - pad;
    var vbW = Math.max(120, (maxX - minX) + pad * 2);
    var vbH = Math.max(120, (maxY - minY) + pad * 2);

    return {
      viewBox: vbX.toFixed(1) + ' ' + vbY.toFixed(1) + ' ' + vbW.toFixed(1) + ' ' + vbH.toFixed(1),
      floorPoly: ptsStr(floorPoly),
      floorLines: floorLines,
      items: items,
      labels: labels
    };
  }

  /* ---------- 다라운드 결정론 상태 재생(replay) ---------- */
  function newRec() {
    return { v: 0, a: {}, n: {} };
    // a[r] = [{ v: int, t: elapsedMs }, ...] (해당 라운드 제출 기록; 오답 페널티 준수)
    // n[r] = 1 (라운드 r 결과 확인 후 다음 라운드 준비 완료)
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

  /* 라운드 점수 배분:
     - 1인(타임어택): 정답 시 1점
     - 2인: 1위 2점, 2위(정답 시) 1점
     - 3인 이상: 1위 3점, 2위 2점, 3위 1점 (정답자에 한함) */
  function roundPointsTable(nPlayers) {
    if (nPlayers <= 1) return [1];
    if (nPlayers === 2) return [2, 1];
    return [3, 2, 1];
  }

  /* 단일 라운드 제출 내역 평가 (오답 페널티 penMs 강제 검증) */
  function evalRoundAttempts(attempts, answer, timeMs, penMs) {
    var list = Array.isArray(attempts) ? attempts : [];
    var lockUntil = 0, wrongs = 0, solvedAt = null, validLog = [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (!it || it.t > timeMs) continue;
      if (it.t < lockUntil) continue; // 페널티 기간 내 제출 무시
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
    var viewMode = okView(cfg.viewMode);
    var penSec = okPen(cfg.penSec);
    var penMs = penSec * 1000;
    var timeMs = typeof cfg.timeMs === 'number' && cfg.timeMs > 0 ? cfg.timeMs : DIFF[diff].timeMs;
    var rTimes = cfg.rTimes || {}; // rTimes[r] = true 이면 라운드 r 시간 만료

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
      var puz = genPuzzle(seed, r, diff, viewMode);
      var k = String(r);
      var evals = [];
      for (i = 0; i < n; i++) {
        var rec = recs && recs[i] ? recs[i] : null;
        var att = rec && rec.a && rec.a[k] ? rec.a[k] : [];
        evals.push(evalRoundAttempts(att, puz.total, timeMs, penMs));
      }

      var allSolved = activeIdx.every(function (idx) { return evals[idx].solvedAt !== null; });
      var timedOut = !!rTimes[k];
      var roundDone = allSolved || timedOut;

      if (!roundDone) {
        return {
          phase: 'play',
          round: r,
          rounds: rounds,
          diff: diff,
          viewMode: viewMode,
          penSec: penSec,
          timeMs: timeMs,
          puzzle: puz,
          evals: evals,
          score: score,
          correctCnt: correctCnt,
          totalMs: totalMs,
          history: history,
          order: rankPlayers(n, score, correctCnt, totalMs, dropped),
          winners: [], dropped: dropped
        };
      }

      // 라운드 순위 및 점수 집계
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

      var rSummary = { round: r, puzzle: puz, evals: evals, solvers: solvers, pts: pts };
      history.push(rSummary);

      // 마지막 라운드가 아니면 모든 활성 플레이어가 '다음 라운드'를 누를 때까지 reveal 유지
      var needNext = [];
      for (i = 0; i < activeIdx.length; i++) {
        var ai = activeIdx[i];
        var rc = recs && recs[ai] ? recs[ai] : null;
        if (!(rc && rc.n && rc.n[k])) needNext.push(ai);
      }

      if (r < rounds - 1) for (i = 0; i < n; i++) if (left[i] && !(recs && recs[i] && recs[i].n && recs[i].n[k])) dropped[i] = true;
      if (r < rounds - 1 && needNext.length > 0) {
        return {
          phase: 'reveal',
          round: r,
          rounds: rounds,
          diff: diff,
          viewMode: viewMode,
          penSec: penSec,
          timeMs: timeMs,
          puzzle: puz,
          evals: evals,
          solvers: solvers,
          pts: pts,
          need: needNext,
          score: score,
          correctCnt: correctCnt,
          totalMs: totalMs,
          history: history,
          order: rankPlayers(n, score, correctCnt, totalMs, dropped),
          winners: [], dropped: dropped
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
      phase: 'end',
      round: rounds - 1,
      rounds: rounds,
      diff: diff,
      viewMode: viewMode,
      penSec: penSec,
      timeMs: timeMs,
      puzzle: lastH ? lastH.puzzle : genPuzzle(seed, 0, diff, viewMode),
      evals: lastH ? lastH.evals : [],
      solvers: lastH ? lastH.solvers : [],
      pts: lastH ? lastH.pts : [],
      need: [],
      score: score,
      correctCnt: correctCnt,
      totalMs: totalMs,
      history: history,
      order: finalOrd,
      winners: winners, dropped: dropped
    };
  }

  /* ---------- AI 풀이 일정 생성 (결정론적 · 난이도별 반응 속도 및 오답 페널티 모델) ---------- */
  function aiPlan(seed, round, seatIdx, diff, total, penSec, timeMs) {
    var rnd = mulberry32(roundSeed(seed, round * 17 + seatIdx * 31 + 7));
    var df = okDiff(diff);
    var lim = timeMs || DIFF[df].timeMs;
    var penMs = okPen(penSec) * 1000;

    // 난이도별 기본 풀이 속도(ms) 및 오답 확률
    var baseMin = df === 'hard' ? 11000 : df === 'normal' ? 14000 : 19000;
    var baseMax = df === 'hard' ? 24000 : df === 'normal' ? 32000 : 42000;
    var errProb = df === 'hard' ? 0.14 : df === 'normal' ? 0.28 : 0.42;

    var t1 = Math.floor(baseMin + rnd() * (baseMax - baseMin));
    var out = [];
    if (rnd() < errProb && t1 + penMs + 4500 < lim) {
      var delta = (rnd() < 0.5 ? -1 : 1) * (1 + Math.floor(rnd() * 2));
      var wrong = Math.max(1, total + delta);
      if (wrong === total) wrong = total + 1;
      out.push({ v: wrong, t: t1 });
      var t2 = Math.min(lim - 1500, t1 + penMs + 3500 + Math.floor(rnd() * 7500));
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
    VIEW_LIST: VIEW_LIST,
    DIFF: DIFF,
    AI_NAMES: AI_NAMES,
    mulberry32: mulberry32,
    roundSeed: roundSeed,
    isConnected: isConnected,
    isVisibleGrid: isVisibleGrid,
    layerBreakdown: layerBreakdown,
    gridToCubes: gridToCubes,
    genPuzzle: genPuzzle,
    projectCubes: projectCubes,
    newRec: newRec,
    cleanRec: cleanRec,
    evalRoundAttempts: evalRoundAttempts,
    replay: replay,
    aiPlan: aiPlan
  };

  var api = { rules: rules };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SSDCube = api;
  if (typeof document === 'undefined') return;

  /* ---------- UI · 온라인 · AI · 타임어택 상태 ---------- */
  var AWAY_MS = 180000;
  var A = null, iv = null, aiT = null;

  function fresh() {
    return {
      R: null, unsub: null, code: '', role: 'A', pid: '', name: '',
      status: '', made: false, rn: '', ph: '',
      max: 4, diff: 'normal', rounds: 5, viewMode: 'fix', penSec: 20,
      ok: [], okSeen: [], cache: {}, seen: {}, lost: {}, dim: {}, hostPid: '', left: false,
      epoch: 0, go: -1, seed: 1, seats: [], seatsEp: -1,
      rec: newRec(), rTimes: {}, last: '', saved: '',
      gKey: '', gAt: 0,
      solo: '', ai: [], aiPlans: {},
      input: '', penUntil: 0, lastErr: '',
      yaw: 45, pitch: 35.264, drag: null,
      layerFilter: -1, showHeights: false,
      lastRoundKey: '', lastPhase: '', revRound: -1,
      dailyDate: ''
    };
  }
  var CB = fresh();

  function on() { return !!A && A.getMode() === 'cube'; }
  function obj(x) { return x && typeof x === 'object' ? x : {}; }
  function avTag(av, seed, cls) { return A && A.avHtml ? A.avHtml(av, seed, cls || 'xs') : ''; }
  function myAv() { return A && A.myAv ? A.myAv() : 'd01'; }
  function randSeed() {
    if (typeof window !== 'undefined' && typeof window.__cbSeed === 'number') return window.__cbSeed;
    return Math.floor(Math.random() * 899999999) + 100000;
  }
  function roundLimitMs() {
    if (typeof window !== 'undefined' && typeof window.__cbTimeMs === 'number') return window.__cbTimeMs;
    return DIFF[okDiff(CB.diff)].timeMs;
  }
  function fmtSec(ms) {
    return (Math.max(0, ms) / 1000).toFixed(1) + '초';
  }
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
    try { return JSON.parse(sessionStorage.getItem('ssd-cb') || 'null'); } catch (e) { return null; }
  }
  function saveSession() {
    if (CB.solo || CB.role === 'S' || !CB.code) return;
    try {
      var js = JSON.stringify({
        code: CB.code, role: CB.role, pid: CB.pid, name: CB.name,
        made: CB.made, rn: CB.rn, ph: CB.ph,
        max: CB.max, diff: CB.diff, rounds: CB.rounds, viewMode: CB.viewMode, penSec: CB.penSec,
        ok: CB.ok, okSeen: CB.okSeen, epoch: CB.epoch, go: CB.go, seed: CB.seed,
        seats: CB.seats, seatsEp: CB.seatsEp, rec: CB.rec, rTimes: CB.rTimes, cache: CB.cache, lost: CB.lost, hostPid: CB.hostPid,
        gKey: CB.gKey, gAt: CB.gAt, penUntil: CB.penUntil
      });
      if (js !== CB.saved) { CB.saved = js; sessionStorage.setItem('ssd-cb', js); }
    } catch (e) {}
  }
  function saveSolo() {
    if (!CB.solo) return;
    try {
      sessionStorage.setItem('ssd-cb-solo', JSON.stringify({
        solo: CB.solo, max: CB.max, diff: CB.diff, rounds: CB.rounds, viewMode: CB.viewMode, penSec: CB.penSec,
        seed: CB.seed, name: CB.name, epoch: CB.epoch, seats: CB.seats,
        rec: CB.rec, ai: CB.ai, rTimes: CB.rTimes,
        gKey: CB.gKey, gAt: CB.gAt, penUntil: CB.penUntil, dailyDate: CB.dailyDate
      }));
    } catch (e) {}
  }

  /* ---------- 온라인 동기화 ---------- */
  function inGame() { return CB.go === CB.epoch && CB.seatsEp === CB.epoch && CB.seats.length >= 2; }
  // 네트워크·세션에서 온 기록은 이 모양으로 바꿔 쓴다
  function recIn(r) { var c = cleanRec(r); c.v = +obj(r).v || 0; return c; }
  function lostIn(x) { var o = {}; x = obj(x); Object.keys(x).forEach(function (p) { o[p] = recIn(x[p]); }); return o; }
  function recOf(pid) { if (pid === CB.pid) return CB.rec; var c = CB.cache[pid]; return c && +c.ep === CB.epoch ? recIn(c.rec) : newRec(); }
  function awayFor(pid) { return CB.R ? root.SSDRoom.seats.away(CB, pid) : 0; }
  function isOut(d) { return d.me >= 0 && !!(d.left && d.left[d.me]); }

  function selfPresence() {
    var p = {
      g: 'cube', code: CB.code, role: CB.role, pid: CB.pid, name: CB.name, av: myAv(),
      ep: CB.epoch, rec: CB.rec, left: CB.left
    };
    if (CB.role !== 'S') p.ph = CB.ph;
    if (CB.role === 'A') { p.rn = CB.rn; p.ok = CB.ok; }
    // 게임 중에는 손님도 판 정보를 함께 올려, 방장이 없어도 남은 사람과 관전자가 같은 판을 본다
    if (CB.role === 'A' || (CB.role === 'B' && inGame())) {
      p.max = CB.max; p.diff = CB.diff; p.rounds = CB.rounds; p.vm = CB.viewMode; p.pen = CB.penSec;
      p.go = CB.go; p.seed = CB.seed; p.seats = CB.seats; p.sep = CB.seatsEp; p.rt = CB.rTimes;
      if (inGame()) p.lost = CB.lost;
    }
    return p;
  }

  function push() {
    if (CB.solo) { saveSolo(); return; }
    if (!CB.R) return;
    var pr = selfPresence();
    var js = JSON.stringify(pr);
    if (js !== CB.last) {
      CB.last = js;
      CB.R.presence(pr).catch(function () { CB.last = ''; });
    }
    saveSession();
  }

  function peersNow() {
    var m = {};
    if (CB.R) CB.R.peers().forEach(function (p) {
      var q = p.presence || {};
      if (p.sameTab || q.g !== 'cube' || q.code !== CB.code || q.role === 'S' || typeof q.pid !== 'string' || !q.pid || q.pid === CB.pid) return;
      if (!m[q.pid] || p.updatedAt > m[q.pid].at) m[q.pid] = { at: p.updatedAt, q: q };
    });
    return Object.keys(m).map(function (id) { return m[id].q; });
  }
  /* 지금 있거나 잠깐 끊긴 사람. 끊긴 사람은 마지막으로 본 상태를 AWAY_MS 동안 남겨 둔다 */
  function peers() {
    var ps = peersNow();
    root.SSDRoom.seats.hear(CB, ps);
    ps.forEach(function (q) {
      var c = CB.cache[q.pid], same = !!c && +c.ep === (+q.ep || 0), n = Object.assign({}, q);
      if (same && (+obj(c.rec).v || 0) > (+obj(q.rec).v || 0)) n.rec = c.rec;
      n.left = !!(q.left || (same && c.left));
      CB.cache[q.pid] = n;
    });
    return Object.keys(CB.cache).filter(function (id) { return !CB.cache[id].left && awayFor(id) < AWAY_MS; })
      .map(function (id) { return Object.assign({}, CB.cache[id], { away: awayFor(id) > 4000 }); });
  }

  /* 방장(관전 화면은 방장이 없으면 게임 중인 선수)이 올린 판 정보를 따른다 */
  function follow(h) {
    var hep = +h.ep || 0;
    if (hep < CB.epoch) return;
    if (hep > CB.epoch) {
      CB.epoch = hep; CB.rec = newRec(); CB.rTimes = {}; CB.lost = {};
      CB.input = ''; CB.penUntil = 0; CB.lastErr = ''; CB.layerFilter = -1; CB.revRound = -1;
      CB.gKey = ''; CB.gAt = 0;
    }
    if (inGame()) return;
    CB.max = okMax(h.max); CB.diff = okDiff(h.diff); CB.rounds = okRounds(h.rounds);
    CB.viewMode = okView(h.vm); CB.penSec = okPen(h.pen);
    CB.go = typeof h.go === 'number' ? h.go : -1;
    CB.seed = +h.seed || 1; CB.seats = seatList(h.seats);
    CB.seatsEp = typeof h.sep === 'number' ? h.sep : -1;
  }

  function admit() {
    if (CB.solo || CB.role !== 'A' || !CB.R) return;
    if (CB.ok.indexOf(CB.pid) < 0) CB.ok.unshift(CB.pid);
    var ps = peers();
    if (CB.go !== CB.epoch) {
      CB.ok = CB.ok.filter(function (id) { return id === CB.pid || (!(CB.cache[id] && CB.cache[id].left) && awayFor(id) < AWAY_MS); });
      for (var i = 0; i < ps.length; i++) {
        var p = ps[i];
        if (p.away || CB.ok.indexOf(p.pid) >= 0) continue;
        if (CB.ok.length < CB.max && (!CB.ph || p.ph === CB.ph)) CB.ok.push(p.pid);
      }
    }
  }

  function view() {
    if (CB.solo) {
      var recs = [CB.rec];
      for (var ai = 0; ai < CB.ai.length; ai++) recs.push(CB.ai[ai].rec || newRec());
      var ds = replay(CB.seed, CB.seats.length, recs, [], {
        diff: CB.diff, rounds: CB.rounds, viewMode: CB.viewMode,
        penSec: CB.penSec, timeMs: roundLimitMs(), rTimes: CB.rTimes
      });
      ds.seats = CB.seats;
      ds.me = 0;
      ds.left = CB.seats.map(function () { return false; });
      ds.away = CB.seats.map(function () { return false; });
      return ds;
    }
    if (!CB.R) return { phase: CB.status || 'connecting', seats: [], me: -1, need: [], score: [], winners: [] };
    var ps = peers(), h = CB.role === 'A' ? selfPresence() : null, best = null;
    if (CB.role !== 'A') {
      ps.forEach(function (q) {
        if (q.role === 'A' && (!CB.hostPid || CB.hostPid === q.pid)) h = q;
        if (Array.isArray(q.seats) && q.seats.length && (!best || (+q.ep || 0) > (+best.ep || 0))) best = q;
      });
      if (h) {
        CB.hostPid = h.pid;
        CB.rn = String(h.rn || CB.rn || '').slice(0, 14);
        if (Array.isArray(h.ok)) CB.okSeen = h.ok.slice();
      }
      if (h || (CB.role === 'S' && best)) follow(h || best);
    }
    if (!h && !inGame()) return { phase: 'wait', seats: [], me: -1, need: [], score: [], winners: [] };
    h = h || {};
    // 시간이 끝난 라운드는 같은 판 선수 누구의 표시든 받아들인다(빠진 사람 것은 제외)
    if (inGame()) ps.forEach(function (q) {
      if (+q.ep === CB.epoch && !CB.lost[q.pid] && root.SSDRoom.seats.at(CB, q.pid) >= 0) Object.assign(CB.rTimes, cleanRTimes(q.rt));
    });

    var byId = {};
    byId[CB.pid] = Object.assign({}, selfPresence(), { away: false });
    ps.forEach(function (p) { byId[p.pid] = p; });

    var okIds = Array.isArray(h.ok) ? h.ok : [];
    var lobbySeats = [];
    okIds.forEach(function (id) {
      var p = byId[id];
      if (p) lobbySeats.push({ p: id, n: String(p.name || '선수').slice(0, 8), av: p.av || '', away: !!p.away });
    });

    if (!inGame()) {
      var inMe = CB.role === 'S' || CB.role === 'A' || okIds.indexOf(CB.pid) >= 0;
      if (CB.role === 'B' && !inMe && (okIds.length >= okMax(h.max) || (h.ph && h.ph !== CB.ph))) {
        return { phase: 'full', pw: !!h.ph && h.ph !== CB.ph, seats: lobbySeats, me: -1, inMe: false, h: h, need: [], score: [], winners: [] };
      }
      return { phase: 'lobby', seats: lobbySeats, me: inMe ? 0 : -1, inMe: inMe, h: h, need: [], score: [], winners: [] };
    }

    var recsOn = [], leftFlags = [], awayFlags = [], meIdx = -1;
    for (var i = 0; i < CB.seats.length; i++) {
      var sp = CB.seats[i].p;
      if (sp === CB.pid && CB.role !== 'S') meIdx = i;
      leftFlags.push(!!CB.lost[sp]);
      awayFlags.push(!!CB.lost[sp] || awayFor(sp) > 4000);
      recsOn.push(cleanRec(CB.lost[sp] || recOf(sp)));
    }

    if (CB.role === 'B' && meIdx < 0) {
      return { phase: 'full', seats: CB.seats, me: -1, inMe: false, h: h, need: [], score: [], winners: [] };
    }

    var opt = {
      diff: CB.diff, rounds: CB.rounds, viewMode: CB.viewMode,
      penSec: CB.penSec, timeMs: roundLimitMs(), rTimes: CB.rTimes
    };
    var d = replay(CB.seed, CB.seats.length, recsOn, leftFlags, opt), dl = d.phase !== 'end' && root.SSDRoom.seats.dimmed(CB, leftFlags);
    if (dl) { leftFlags = dl; d = replay(CB.seed, CB.seats.length, recsOn, leftFlags, opt); }
    d.seats = CB.seats;
    d.me = meIdx;
    d.left = leftFlags; d.dim = !!dl;
    d.away = awayFlags;
    d.h = h;
    return d;
  }

  /* ---------- 타이머 & AI 스케줄러 ---------- */
  function syncTimer(d) {
    if (d.phase === 'connecting' || d.phase === 'wait') return d;
    var k = d.phase === 'play' ? ('p:' + CB.epoch + ':' + d.round)
      : d.phase === 'reveal' ? ('r:' + CB.epoch + ':' + d.round) : '';
    if (k !== CB.gKey) {
      CB.gKey = k;
      CB.gAt = k ? Date.now() : 0;
      if (d.phase === 'play') {
        CB.input = '';
        CB.penUntil = 0;
        CB.lastErr = '';
        CB.layerFilter = -1;
        CB.revRound = -1;
        CB.layerFilter = -1;
        CB.showHeights = false;
        CB.yaw = 45;
        CB.pitch = 35.264;
      }
      if (CB.solo) saveSolo(); else saveSession();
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
    if (!CB.gAt) return lim;
    return Math.max(0, lim - (Date.now() - CB.gAt));
  }
  function leftFrac(d) {
    d = d || view();
    var lim = stepLimMs(d);
    return lim > 0 ? Math.max(0, Math.min(1, msLeft(d) / lim)) : 1;
  }
  function penMsLeft() {
    return CB.penUntil ? Math.max(0, CB.penUntil - Date.now()) : 0;
  }

  function ensureAiPlans(d) {
    if (CB.solo !== 'ai' || d.phase !== 'play') return;
    var key = CB.epoch + ':' + d.round;
    if (CB.aiPlans[key]) return;
    var plans = [];
    for (var i = 0; i < CB.ai.length; i++) {
      plans.push(aiPlan(CB.seed, d.round, i + 1, CB.diff, d.puzzle.total, CB.penSec, roundLimitMs()));
    }
    CB.aiPlans[key] = plans;
  }

  function aiTick() {
    if (CB.solo !== 'ai') return;
    if (window.SSDUX && SSDUX.isPaused && SSDUX.isPaused()) return;
    var d = view();
    if (d.phase !== 'play' || !CB.gAt) return;
    ensureAiPlans(d);
    var key = CB.epoch + ':' + d.round;
    var plans = CB.aiPlans[key] || [];
    var elapsed = Date.now() - CB.gAt;
    var rk = String(d.round);
    var changed = false;

    for (var i = 0; i < CB.ai.length; i++) {
      var pl = plans[i] || [];
      var ar = CB.ai[i].rec;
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
      if (CB.R && CB.role === 'B' && !inGame()) {
        // 방장이 나갔거나 3분 넘게 안 보이면 방이 없어진 것이다
        var hc = CB.cache[CB.hostPid];
        var bye = !CB.hostPid ? (CB.R.clock() > AWAY_MS ? '방을 찾지 못했어요. 방장이 나갔을 수 있어요' : '')
          : (hc && hc.left) || awayFor(CB.hostPid) > AWAY_MS ? '방장이 나가서 방이 사라졌어요' : '';
        if (bye) { leave().then(function () { A.showList(); A.say(bye, 'bad'); }); return; }
      }
      // 게임 중에 3분 넘게 소식이 없는 사람은 이번 판에서 뺀다
      if (CB.R && CB.role !== 'S' && inGame() && d.phase !== 'end' && root.SSDRoom.seats.expire(CB, AWAY_MS, recOf)) { commit(); return; }
      if (CB.R && inGame() && root.SSDRoom.seats.dim(CB, AWAY_MS)) { commit(); return; }
      if (d.phase === 'play') {
        A.setGauge('cbGauge', leftFrac(d), msLeft(d));
        if (CB.solo === 'ai') aiTick();
        // 오답 페널티 카운트다운 표시 갱신
        if (CB.penUntil > 0) {
          var pLeft = penMsLeft();
          var pEl = document.getElementById('cbPenBox');
          if (pLeft > 0) {
            if (pEl) {
              var pTxt = document.getElementById('cbPenTxt');
              var pFill = document.getElementById('cbPenFill');
              var msgTxt = '오답 페널티 · ' + Math.ceil(pLeft / 1000) + '초 뒤 재도전 가능';
              if (pTxt) pTxt.textContent = msgTxt;
              else pEl.textContent = msgTxt;
              if (pFill) pFill.style.width = Math.max(0, Math.min(100, (pLeft / (CB.penSec * 1000)) * 100)).toFixed(1) + '%';
              pEl.hidden = false;
            }
          } else {
            CB.penUntil = 0;
            render();
            return;
          }
        }
        // 라운드 시간 종료 처리 (방장 또는 솔로. 방장이 없으면 5초 뒤 다른 선수가 한다)
        if (CB.gAt && msLeft(d) <= 0 && d.me >= 0 && !isOut(d)
          && (CB.solo || CB.role === 'A' || Date.now() - CB.gAt >= stepLimMs(d) + 5000)) {
          CB.rTimes[String(d.round)] = 1;
          push();
          commit();
          return;
        }
      } else if (d.phase === 'reveal') {
        A.setGauge('cbGauge', leftFrac(d), msLeft(d));
        if (!CB.solo && CB.gAt && msLeft(d) <= 0 && d.need.indexOf(d.me) >= 0) {
          act('next');
        }
      }
    }, 200);
  }
  function stopTimer() {
    if (iv) { clearInterval(iv); iv = null; }
    if (aiT) { clearTimeout(aiT); aiT = null; }
  }

  function commit() {
    if (CB.left) return;
    admit();
    // 끝난 판은 누가 나가도 그대로 둔다
    var dv = CB.R && inGame() ? view() : null;
    if (dv && (dv.phase !== 'end' || dv.dim)) root.SSDRoom.seats.learn(CB, peersNow(), recIn);
    var d = syncTimer(view());
    if (d.phase === 'reveal' && CB.lastPhase === 'play') {
      if (window.SSDUX) SSDUX.sfx('turn');
    }
    CB.lastPhase = d.phase;
    push();
    render(d);
  }

  /* ---------- 3D SVG 렌더링 ---------- */
  function renderSvg(puzzle, opts) {
    opts = opts || {};
    var proj = projectCubes(puzzle, CB.yaw, CB.pitch, { scale: 34 });
    var lf = typeof opts.layerFilter === 'number' ? opts.layerFilter : -1;
    var showH = !!opts.showHeights;

    var parts = ['<svg id="cbSvg" class="cbsvg" viewBox="' + proj.viewBox + '" role="img" aria-label="3D 큐브 입체 구조">'];
    parts.push('<defs>'
      + '<linearGradient id="cbTop" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f7e3ab"/><stop offset="100%" stop-color="#d4a64a"/></linearGradient>'
      + '<linearGradient id="cbLeft" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#b9862e"/><stop offset="100%" stop-color="#8b5f19"/></linearGradient>'
      + '<linearGradient id="cbRight" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#764e15"/><stop offset="100%" stop-color="#4e320b"/></linearGradient>'
      + '<linearGradient id="cbHiTop" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#7ef2c2"/><stop offset="100%" stop-color="#2bb686"/></linearGradient>'
      + '<linearGradient id="cbHiLeft" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#259971"/><stop offset="100%" stop-color="#196e51"/></linearGradient>'
      + '<linearGradient id="cbHiRight" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#155d45"/><stop offset="100%" stop-color="#0d3d2d"/></linearGradient>'
      + '</defs>');

    // 바닥 플레이트 & 격자
    parts.push('<polygon points="' + proj.floorPoly + '" fill="rgba(255,255,255,0.035)" stroke="rgba(212,166,74,0.28)" stroke-width="1"/>');
    for (var i = 0; i < proj.floorLines.length; i++) {
      var l = proj.floorLines[i];
      parts.push('<line x1="' + l.x1.toFixed(1) + '" y1="' + l.y1.toFixed(1) + '" x2="' + l.x2.toFixed(1) + '" y2="' + l.y2.toFixed(1) + '" stroke="rgba(212,166,74,0.18)" stroke-width="0.9"/>');
    }

    // 큐브 폴리곤 (Painter's order)
    for (var ci = 0; ci < proj.items.length; ci++) {
      var it = proj.items[ci];
      var dim = lf >= 0 && it.z !== lf;
      var hi = lf >= 0 && it.z === lf;
      var op = dim ? ' opacity="0.16"' : '';
      var stroke = dim ? 'rgba(255,255,255,0.22)' : hi ? '#0c291f' : '#261a09';
      parts.push('<g' + op + '>');
      for (var fi = 0; fi < it.faces.length; fi++) {
        var f = it.faces[fi];
        var fill = hi
          ? (f.side === 'top' ? 'url(#cbHiTop)' : f.side === 'left' ? 'url(#cbHiLeft)' : 'url(#cbHiRight)')
          : (f.side === 'top' ? 'url(#cbTop)' : f.side === 'left' ? 'url(#cbLeft)' : 'url(#cbRight)');
        parts.push('<polygon points="' + f.pts + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.15" stroke-linejoin="round"/>');
      }
      parts.push('</g>');
    }

    // 결과 확인 시 기둥별 높이 숫자
    if (showH) {
      for (var li = 0; li < proj.labels.length; li++) {
        var lb = proj.labels[li];
        parts.push('<g class="cbhlbl"><circle cx="' + lb.x.toFixed(1) + '" cy="' + lb.y.toFixed(1) + '" r="9.5" fill="rgba(16,15,20,0.82)" stroke="#f5cf72" stroke-width="1.1"/>'
          + '<text x="' + lb.x.toFixed(1) + '" y="' + (lb.y + 3.6).toFixed(1) + '" text-anchor="middle" fill="#fff4d2" font-size="11" font-weight="900">' + lb.h + '</text></g>');
      }
    }

    parts.push('</svg>');
    return parts.join('');
  }

  function endEntry(d) {
    if (!d || d.phase !== 'end' || !Array.isArray(d.history) || !d.history.length) return null;
    var idx = CB.revRound >= 0 && CB.revRound < d.history.length ? CB.revRound : (d.history.length - 1);
    return d.history[idx];
  }
  function updateStageSvg(d) {
    var box = document.getElementById('cbStageIn');
    var src = endEntry(d) || d;
    if (!box || !src || !src.puzzle) return;
    box.innerHTML = renderSvg(src.puzzle, {
      layerFilter: d.phase !== 'play' ? CB.layerFilter : -1,
      showHeights: d.phase !== 'play' && CB.showHeights
    });
  }

  /* ---------- 화면 렌더링 ---------- */
  function render(d) {
    if (!on()) return;
    d = d || view();
    var esc = A.esc;
    var df = DIFF[okDiff(CB.diff)];
    var modeTxt = CB.solo === 'solo' ? '타임어택' : CB.solo === 'ai' ? 'AI 대전' : (CB.role === 'S' ? '관전' : '온라인');
    var info = '큐브 세기 · ' + modeTxt + ' · ' + df.label + '(' + df.size + '×' + df.size + ') · 오답 ' + CB.penSec + '초';
    var who = '', board = '', ctrl = '', topG = null;

    if (d.phase === 'noroom') {
      board = '<div class="curtain"><p>지금은 연결할 수 없어요</p><small>인터넷 연결을 확인하고 다시 시도해 주세요.</small></div>';
      ctrl = '<button type="button" class="ghost" data-cb="leave">대기실로</button>';
      A.paint('', board, ctrl, info, false, {}, null);
      A.showResult(null);
      return;
    }
    if (d.phase === 'full') {
      board = '<div class="curtain"><p>' + (d.pw ? '비밀번호가 필요한 방이에요</p><small>목록에서 이 방을 고르면 비밀번호를 넣을 수 있어요. 구경은 비밀번호 없이 할 수 있어요.' : '이 방은 지금 들어갈 수 없어요</p><small>자리가 다 찼거나 게임이 이미 시작됐어요. 관전 화면으로 구경할 수 있어요.') + '</small><button type="button" class="go" data-cb="towatch">관전 화면 보기</button><button type="button" class="ghost" data-cb="leave">대기실로</button></div>';
      A.paint('', board, '', info, false, {}, null);
      A.showResult(null);
      return;
    }
    if (d.phase === 'connecting' || d.phase === 'wait') {
      board = '<div class="curtain"><p>' + (d.phase === 'connecting' ? '방 ' + esc(CB.code) + '에 연결 중…' : '방장을 기다리는 중…') + '</p>' + (d.phase === 'wait' && CB.role === 'B' ? '<small>방장이 다른 앱을 보고 있으면 조금 걸려요. 3분 동안 소식이 없으면 목록으로 돌아가요.</small>' : '') + '</div>';
      ctrl = '<button type="button" class="ghost" data-cb="leave">나가기</button>';
      A.paint('', board, ctrl, info, false, {}, null);
      A.showResult(null);
      return;
    }
    if (d.phase === 'lobby') {
      var n = d.seats.length;
      var plist = '<div class="pl">' + d.seats.map(function (s) {
        return '<span class="pn' + (s.p === CB.pid ? ' me' : '') + (s.away ? ' away' : '') + '">'
          + avTag(s.av, s.n, 'xs') + esc(s.n) + (s.p === (d.h && d.h.pid) ? ' (방장)' : '') + (s.away ? ' · 끊김' : '') + '</span>';
      }).join('') + '</div>';
      var optSummary = df.label + ' (' + df.size + '×' + df.size + ') · ' + CB.rounds + '라운드 · ' + (CB.viewMode === 'rot' ? '3D 회전' : '고정 시점') + ' · 오답 페널티 ' + CB.penSec + '초';
      var startBtn = CB.role === 'A' ? '<button type="button" class="go" data-cb="start"' + (n < 2 ? ' disabled' : '') + '>게임 시작</button>' : '';
      var copyBtn = CB.role === 'A' ? '<button type="button" class="ghost" data-cb="copy">초대 링크 보내기</button>' : '';
      board = '<div class="curtain"><p class="invite">' + (CB.role === 'A' ? '악마들의 계획 · 큐브 세기' : '큐브 세기 대기실') + '</p>'
        + '<div class="code">' + esc(CB.rn || CB.code) + '</div>'
        + '<small>' + esc(optSummary) + '</small>'
        + plist
        + '<small>' + (CB.role === 'A' ? (n < 2 ? '2명 이상 모이면 시작할 수 있어요 (' + n + '/' + CB.max + '명)' : n + '/' + CB.max + '명이 모였어요. 바로 시작하세요!') : '방장이 시작하면 동시에 큐브가 공개돼요.') + '</small>'
        + startBtn + copyBtn + '</div>';
      ctrl = '<button type="button" class="ghost" data-cb="leave">대기실로</button>';
      A.paint('', board, ctrl, info, false, {}, null);
      A.showResult(null);
      return;
    }

    // 게임 진행(play / reveal / end)
    if (d.phase !== 'end') CB.revRound = -1;
    var revH = endEntry(d);
    var viewRound = revH ? revH.round : d.round;
    var viewPuz = revH ? revH.puzzle : d.puzzle;
    var viewEvals = revH ? revH.evals : d.evals;
    var viewPts = revH ? revH.pts : d.pts;
    var viewSolvers = revH ? revH.solvers : (d.solvers || []);
    var rWinSeat = viewSolvers.length ? viewSolvers[0].i : -1;
    var rWinTxt = '';
    if (d.phase !== 'play') {
      if (CB.solo === 'solo') {
        rWinTxt = rWinSeat === 0
          ? ((viewRound + 1) + '라운드 정답 성공! (' + fmtSec(viewSolvers[0].t) + ')')
          : ((viewRound + 1) + '라운드 시간 초과 (정답 ' + viewPuz.total + '개)');
      } else if (rWinSeat >= 0) {
        rWinTxt = (viewRound + 1) + '라운드 · ' + esc(d.seats[rWinSeat].n) + ' 님 승리! (+' + (viewPts[rWinSeat] || 0) + '점 · ' + fmtSec(viewSolvers[0].t) + ')';
      } else {
        rWinTxt = (viewRound + 1) + '라운드 전원 시간 초과 (무승부)';
      }
    }
    var me = d.me;
    var myEv = me >= 0 && d.evals[me] ? d.evals[me] : null;
    var canRot = CB.viewMode === 'rot' || d.phase !== 'play';
    var pLeft = penMsLeft();
    var mySolved = !!(myEv && myEv.solvedAt !== null);
    if (window.SSDUX && !CB.solo && CB.role !== 'S') {
      var myTurnCb = d.phase === 'play' && me >= 0 && !isOut(d) && !mySolved;
      SSDUX.setTurnAlert(myTurnCb, '큐브 세기 · ' + (d.round + 1) + '라운드 시작!', myTurnCb ? ('cb:' + CB.code + ':' + CB.gKey) : '');
    }

    who = '<span>큐브 세기 · <b>' + (d.round + 1) + ' / ' + d.rounds + ' 라운드</b> · ' + df.size + '×' + df.size + '</span>'
      + '<small>' + (d.phase === 'play'
        ? (mySolved ? '정답 제출 완료! (' + fmtSec(myEv.solvedAt) + ')' : (canRot ? '돌려서 숨은 큐브까지 세세요' : '숨은 큐브까지 세세요') + ' · 오답 시 ' + CB.penSec + '초 잠금')
        : d.phase === 'reveal'
          ? (rWinTxt + ' · 정답 ' + viewPuz.total + '개')
          : '모든 라운드가 끝났어요!') + '</small>';

    if (d.phase === 'play') {
      topG = { id: 'cbGauge', clock: CB.gKey || null, f: leftFrac(d), ms: msLeft(d), label: (d.round + 1) + '라운드 남은 시간' };
    } else if (d.phase === 'reveal' && !CB.solo) {
      topG = { id: 'cbGauge', clock: CB.gKey || null, f: leftFrac(d), ms: msLeft(d), label: '다음 라운드 자동 이동' };
    }

    // 점수판
    var scHtml = '<div class="cbsc">' + d.order.map(function (idx, rank) {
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
      return '<span class="cbp' + (idx === me ? ' me' : '') + (d.away && d.away[idx] ? ' away' : '') + '">'
        + '<i>' + (d.dropped[idx] ? '-' : rank + 1) + '</i>' + avTag(s.av, s.n, 'xs') + '<span>' + esc(s.n) + '</span>'
        + '<b>' + d.score[idx] + '점</b>' + badge + '</span>';
    }).join('') + '</div>';

    // 좌측: 3D SVG 큐브 스테이지 + 회전/층별 분해 컨트롤
    var rotControls = canRot
      ? '<div class="cbrotbar">'
        + '<button type="button" class="chip" data-cb="rot" data-d="-30">↺ 왼쪽</button>'
        + '<button type="button" class="chip" data-cb="rot" data-d="0">기본 시점</button>'
        + '<button type="button" class="chip" data-cb="rot" data-d="30">오른쪽 ↻</button>'
        + (d.phase !== 'play' ? '<button type="button" class="chip' + (CB.showHeights ? ' on' : '') + '" data-cb="heights">높이 숫자</button>' : '')
        + '</div>'
      : '<div class="cbrotbar"><span class="cbfix-tag">고정 시점 · 빈 공간 없이 쌓여 있어요</span></div>';

    var layerBar = '';
    if (d.phase !== 'play') {
      var chips = '<button type="button" class="chip' + (CB.layerFilter === -1 ? ' on' : '') + '" data-cb="layer" data-z="-1">전체 (' + viewPuz.total + ')</button>';
      for (var z = 0; z < viewPuz.layers.length; z++) {
        chips += '<button type="button" class="chip' + (CB.layerFilter === z ? ' on' : '') + '" data-cb="layer" data-z="' + z + '">' + (z + 1) + '층 (' + viewPuz.layers[z] + ')</button>';
      }
      layerBar = '<div class="cblayers">' + chips + '</div>';
    }

    var stageHtml = '<div class="cbstage' + (canRot ? ' rot' : '') + '" id="cbStage">'
      + '<div class="cbstage-in" id="cbStageIn">'
      + renderSvg(viewPuz, { layerFilter: d.phase !== 'play' ? CB.layerFilter : -1, showHeights: d.phase !== 'play' && CB.showHeights })
      + '</div>'
      + (canRot ? '<small class="cbdrag-tip">화면을 드래그하여 360° 회전해 보세요</small>' : '')
      + rotControls + layerBar + '</div>';

    // 우측: 입력 패널(play) 또는 정답 층별 분해 + 순위(reveal/end)
    var rightBody = '';
    if (d.phase === 'play') {
      if (me < 0) {
        rightBody = '<div class="cbcard"><p class="cbttl">관전 중</p><small>선수들이 3D 큐브 개수를 세고 있어요.</small></div>';
      } else if (isOut(d)) {
        rightBody = '<div class="cbcard"><p class="cbttl">이번 판에서는 빠졌어요</p><small>연결이 3분 넘게 끊겼어요. 남은 판은 구경할 수 있어요.</small></div>';
      } else if (mySolved) {
        var skipBtn = CB.solo === 'ai' ? '<button type="button" class="go" data-cb="skipai">결과 바로 보기 →</button>' : '';
        rightBody = '<div class="cbcard ok">'
          + '<span class="cbbadge">정답!</span>'
          + '<p class="cbans-big">' + d.puzzle.total + '개</p>'
          + '<small>풀이 시간 <b>' + fmtSec(myEv.solvedAt) + '</b>' + (myEv.wrongs ? ' · 오답 ' + myEv.wrongs + '회' : ' · 첫 시도 정답!') + '</small>'
          + (CB.solo !== 'solo' ? '<small>다른 선수를 기다리는 중이에요.</small>' : '')
          + skipBtn + '</div>';
      } else {
        var locked = pLeft > 0;
        var penPct = locked ? Math.max(0, Math.min(100, (pLeft / (CB.penSec * 1000)) * 100)) : 0;
        var penBox = '<div class="cbpen" id="cbPenBox"' + (locked ? '' : ' hidden') + '>'
          + '<span id="cbPenTxt">' + (locked ? '오답 페널티 · ' + Math.ceil(pLeft / 1000) + '초 뒤 재도전 가능' : '') + '</span>'
          + '<span class="cbpen-bar"><i id="cbPenFill" style="width:' + penPct.toFixed(1) + '%"></i></span></div>';
        var statusMsg = locked ? '' : CB.lastErr ? '<p class="cberr">' + esc(CB.lastErr) + '</p>' : '<span class="cbhint">개수를 입력하고 제출을 누르세요</span>';
        var statusSlot = '<div class="cbstatus">' + penBox + statusMsg + '</div>';
        var dispVal = CB.input ? esc(CB.input) + '<em>개</em>' : '<span class="ph">개수 입력</span>';
        var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'].map(function (k) {
          var lab = k === 'del' ? '⌫' : k === 'ok' ? '제출' : k;
          var cls = 'cbk' + (k === 'ok' ? ' ok' : k === 'del' ? ' del' : '');
          var dis = locked || (k === 'ok' && !CB.input) ? ' disabled' : '';
          return '<button type="button" class="' + cls + '" data-cb="key" data-k="' + k + '"' + dis + '>' + lab + '</button>';
        }).join('');
        rightBody = '<div class="cbcard count-answer">'
          + '<div class="cbdisp' + (locked ? ' locked' : '') + '" id="cbDisp">' + dispVal + '</div>'
          + statusSlot
          + '<div class="cbpad" role="group" aria-label="정답 입력">' + keys + '</div>'
          + '</div>';
      }
    } else {
      var lyText = viewPuz.layers.map(function (cnt, idx) { return (idx + 1) + '층 ' + cnt; }).join(' + ') + ' = ' + viewPuz.total + '개';
      var rRows = d.seats.map(function (s, idx) {
        var ev = viewEvals[idx];
        var pt = viewPts && viewPts[idx] ? ('+' + viewPts[idx] + '점') : '0점';
        var st = ev && ev.solvedAt !== null ? ('✓ ' + fmtSec(ev.solvedAt) + (ev.wrongs ? ' (오답 ' + ev.wrongs + ')' : '')) : '시간 초과';
        var isRWin = idx === rWinSeat;
        return '<div class="cbrrow' + (isRWin ? ' win' : '') + (idx === me ? ' me' : '') + '">'
          + '<span>' + (isRWin ? '🏆 ' : '') + avTag(s.av, s.n, 'xs') + ' ' + esc(s.n) + '</span>'
          + '<em>' + st + ' · <b>' + pt + '</b></em></div>';
      }).join('');
      var rWinBanner = '<div class="cbwin ' + (rWinSeat >= 0 ? 'ok' : 'miss') + '"><b>' + (rWinSeat >= 0 ? (CB.solo === 'solo' ? '🎉 ' : '🏆 ') : '⏱️ ') + rWinTxt + '</b></div>';
      var rTabs = '';
      if (d.phase === 'end' && d.history && d.history.length > 1) {
        var curHi = CB.revRound >= 0 && CB.revRound < d.history.length ? CB.revRound : (d.history.length - 1);
        rTabs = '<div class="cbrtabs" role="tablist" aria-label="라운드별 복기">'
          + d.history.map(function (h, hi) {
              return '<button type="button" class="chip' + (hi === curHi ? ' on' : '') + '" data-cb="revr" data-r="' + hi + '" role="tab" aria-selected="' + (hi === curHi) + '">' + (h.round + 1) + 'R</button>';
            }).join('')
          + '</div>';
      }
      var nextBtn = '', iNeed = false;
      if (d.phase === 'reveal') {
        iNeed = me >= 0 && d.need && d.need.indexOf(me) >= 0;
        nextBtn = iNeed
          ? '<button type="button" class="go" data-cb="next">다음 라운드 →</button>'
          : '<small class="cbwait">다른 선수의 확인을 기다리는 중…</small>';
      } else {
        nextBtn = '<button type="button" class="ghost" data-cb="respop">최종 결과 보기</button>';
      }
      rightBody = '<div class="cbcard rev">'
        + rTabs
        + '<span class="cbbadge">' + (viewRound + 1) + 'R 정답 공개</span>'
        + rWinBanner
        + '<p class="cbans-big">' + viewPuz.total + '개</p>'
        + '<p class="cbbreak">' + esc(lyText) + '</p>'
        + '<div class="cbrlist">' + rRows + '</div>'
        + '</div><div class="cbacts' + (iNeed ? ' dock' : '') + '">' + nextBtn + '</div>';
    }

    board = '<div class="cblayout count-game">'
      + '<div class="cbleft">' + stageHtml + '</div>'
      + '<div class="cbright">' + (d.phase === 'play' ? rightBody + scHtml : scHtml + rightBody) + '</div>'
      + '</div>';

    if (d.phase === 'end') {
      ctrl = CB.role === 'S'
        ? '<button type="button" class="ghost" data-cb="leave">대기실로</button>'
        : ((CB.solo || CB.role === 'A' ? '<button type="button" class="go" data-cb="again">한 판 더</button>' : '')
          + '<button type="button" class="ghost" data-cb="respop">결과 보기</button>'
          + '<button type="button" class="ghost" data-cb="leave">대기실로</button>');
    } else {
      ctrl = CB.role === 'S'
        ? '<button type="button" class="ghost" data-cb="leave">관전 나가기</button>'
        : '<button type="button" class="ghost" data-cb="quit">그만하기</button>';
    }

    A.paint(who, board, ctrl, info, false, {}, topG);
    bindDrag(canRot);

    if (d.phase === 'end' && CB.role !== 'S') {
      var isDaily = !!CB.dailyDate;
      var winNames = d.winners.map(function (i) { return d.seats[i].n; }).join(', ');
      var myWin = me >= 0 && d.winners.indexOf(me) >= 0;
      var outcome = CB.solo === 'solo'
        ? (d.correctCnt[0] >= Math.ceil(d.rounds * 0.6) ? 'win' : 'lose')
        : (myWin ? (d.winners.length > 1 ? 'draw' : 'win') : 'lose');
      var ttl = CB.solo === 'solo'
        ? (isDaily
          ? (d.rounds === 1
            ? (outcome === 'win' ? '📅 오늘의 큐브 세기 정답 성공!' : '오늘의 큐브 세기 실패 (시간 초과)')
            : ((outcome === 'win' ? '📅 오늘의 큐브 세기 완료! ' : '오늘의 큐브 세기 종료 · ') + d.correctCnt[0] + '/' + d.rounds + ' 정답'))
          : ('타임어택 완료! ' + d.correctCnt[0] + '/' + d.rounds + ' 정답'))
        : (myWin ? (d.winners.length > 1 ? '공동 우승!' : '우승했습니다!') : (winNames ? winNames + ' 님 우승!' : '게임 끝 (모두 나감)'));
      var avgMs = me >= 0 && d.correctCnt[me] > 0 ? Math.round(d.totalMs[me] / d.correctCnt[me]) : 0;
      var sub = df.label + ' (' + df.size + '×' + df.size + ') · ' + (d.rounds === 1 ? '단판 (1문제)' : (d.rounds + '라운드'))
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
        return ev && ev.solvedAt !== null ? '🟦' : '🟥';
      }).join('');
      var shareTag = isDaily
        ? ('오늘의 큐브 세기 (' + CB.dailyDate + ' · ' + df.size + '×' + df.size + ' · ' + d.rounds + 'R)')
        : ('큐브 세기 (' + df.label + ' ' + df.size + '×' + df.size + ' · ' + d.rounds + 'R)');
      var share = '악마들의 계획 · ' + shareTag + '\n'
        + emo + ' ' + (me >= 0 ? (d.correctCnt[me] + '/' + d.rounds + ' 정답' + (avgMs ? ' · 평균 ' + fmtSec(avgMs) : '')) : winNames + ' 우승');
      var acts = [];
      if (CB.solo || CB.role === 'A') acts.push({ label: CB.solo && isDaily ? '일반 타임어택 한 판 더' : '한 판 더 (같은 설정)', cls: 'go', onClick: function () { act('again'); } });
      if (CB.solo) acts.push({ label: '옵션 변경', cls: 'new', onClick: function () { A.openMake({ kind: 'cube', cbMode: CB.solo }); } });
      acts.push({ label: '대기실로 이동', cls: 'ghost', onClick: function () { act('leave'); } });
      A.showResult({
        key: 'cb-' + (CB.solo || CB.code) + '-' + CB.epoch + '-' + CB.seed,
        title: ttl, sub: sub, list: listHtml, shareText: share,
        stat: me >= 0 ? { game: 'cube', outcome: outcome, diff: CB.solo === 'ai' ? CB.diff : '', daily: isDaily, dailyDate: CB.dailyDate, dailyNote: d.correctCnt[me] + '/' + d.rounds + (avgMs ? ' · ' + fmtSec(avgMs) : '') } : null,
        actions: acts
      });
    } else {
      A.showResult(null);
    }
  }

  /* ---------- 3D 드래그 회전 바인딩 ---------- */
  function bindDrag(canRot) {
    var st = document.getElementById('cbStageIn');
    if (!st || !canRot || st._cbDrag) return;
    st._cbDrag = true;
    var down = false, lx = 0, ly = 0;
    function onDown(e) {
      if (window.SSDUX && SSDUX.isPaused && SSDUX.isPaused()) return;
      down = true;
      var pt = e.touches ? e.touches[0] : e;
      lx = pt.clientX; ly = pt.clientY;
    }
    function onMove(e) {
      // 판 밖에서 손을 떼면 pointerup 이 오지 않는다
      if (e.type === 'pointermove' && e.buttons === 0) down = false;
      if (!down || !on()) return;
      var pt = e.touches ? e.touches[0] : e;
      var dx = pt.clientX - lx, dy = pt.clientY - ly;
      lx = pt.clientX; ly = pt.clientY;
      CB.yaw = (CB.yaw - dx * 0.65 + 360) % 360;
      CB.pitch = Math.max(15, Math.min(72, CB.pitch + dy * 0.45));
      if (e.cancelable) e.preventDefault();
      updateStageSvg(view());
    }
    function onUp() { down = false; }
    st.addEventListener('pointerdown', onDown);
    st.addEventListener('pointermove', onMove);
    st.addEventListener('pointerup', onUp);
    st.addEventListener('pointercancel', onUp);
    st.addEventListener('touchstart', onDown, { passive: true });
    st.addEventListener('touchmove', onMove, { passive: false });
    st.addEventListener('touchend', onUp);
  }

  /* ---------- 사용자 입력 처리 ---------- */
  function submitAnswer() {
    var d = view();
    if (d.phase !== 'play' || d.me < 0 || isOut(d)) return;
    if (penMsLeft() > 0) {
      A.say('오답 페널티가 끝난 뒤 다시 입력해 주세요', 'bad');
      return;
    }
    var val = parseInt(CB.input, 10);
    if (!isFinite(val) || val <= 0) {
      A.say('큐브 개수를 입력해 주세요', 'bad');
      return;
    }
    var rk = String(d.round);
    var elapsed = CB.gAt ? Math.max(100, Date.now() - CB.gAt) : 1000;
    if (!CB.rec.a[rk]) CB.rec.a[rk] = [];
    CB.rec.a[rk].push({ v: val, t: elapsed });
    CB.rec.v++;
    CB.input = '';

    if (val === d.puzzle.total) {
      CB.penUntil = 0;
      CB.lastErr = '';
      if (window.SSDUX) SSDUX.sfx('win');
      A.say('정답입니다! (' + val + '개 · ' + fmtSec(elapsed) + ')', 'win');
    } else {
      CB.penUntil = Date.now() + CB.penSec * 1000;
      CB.lastErr = val + '개는 오답입니다! ' + CB.penSec + '초 페널티 적용';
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
    if (a === 'towatch') { start('S', CB.code); return; }
    if (a === 'quit') {
      if (CB.role === 'S') { leave().then(function () { A.showList(); }); return; }
      A.confirmNav('게임을 그만할까요?', '지금 나가면 진행 중인 큐브 세기 라운드가 종료돼요.', '대기실로', function () {
        leave().then(function () { A.showList(); });
      });
      return;
    }
    if (a === 'respop') { A.reopenResult(); return; }
    if (a === 'copy') { SSDUX.inviteFriend('큐브 세기', location.href.split('#')[0] + '#u-' + CB.code + (CB.ph ? '-' + CB.ph : ''), A.say); return; }
    if (a === 'start' && !CB.solo && CB.role === 'A' && d.phase === 'lobby' && d.seats.length >= 2) {
      CB.seed = randSeed();
      CB.seats = d.seats.map(function (s) { return { p: s.p, n: s.n, av: s.av || '' }; });
      CB.seatsEp = CB.epoch;
      CB.go = CB.epoch;
      CB.lost = {};
      CB.rec = newRec();
      CB.rTimes = {};
      CB.gKey = '';
      CB.gAt = 0;
      if (window.SSDUX) SSDUX.sfx('turn');
      commit();
      return;
    }
    if (a === 'again') {
      if (CB.solo) {
        startSolo(CB.solo, { max: CB.max, diff: CB.diff, rounds: CB.rounds, viewMode: CB.viewMode, penSec: CB.penSec });
      } else if (CB.role === 'A') {
        // 지금 방에 있는 사람은 지난 판에서 빠졌거나 중간에 들어왔어도 다음 판에 모두 함께한다
        CB.epoch++;
        CB.lost = {};
        CB.ok = (d.seats || []).map(function (s) { return s.p; }).filter(function (id) { return id === CB.pid || awayFor(id) <= 4000; });
        admit();
        var activeSeats = view().seats.filter(function (s) { return !s.away; }).map(function (s) { return { p: s.p, n: s.n, av: s.av }; });
        CB.seed = randSeed();
        CB.rec = newRec();
        CB.rTimes = {};
        CB.gKey = '';
        CB.gAt = 0;
        CB.input = '';
        CB.penUntil = 0;
        CB.lastErr = '';
        CB.layerFilter = -1;
        CB.revRound = -1;
        if (activeSeats.length >= 2) {
          CB.seats = activeSeats;
          CB.seatsEp = CB.epoch;
          CB.go = CB.epoch;
        } else {
          CB.seats = [];
          CB.ok = [CB.pid];
          CB.seatsEp = -1;
          CB.go = -1;
          A.say('남은 참가자가 부족해 대기실로 돌아왔어요');
        }
        commit();
      }
      return;
    }
    if (a === 'key' && d.phase === 'play' && d.me >= 0 && !isOut(d)) {
      if (penMsLeft() > 0) return;
      var k = ds.k;
      if (k === 'del') { CB.input = CB.input.slice(0, -1); if (window.SSDUX) SSDUX.sfx('tap'); render(d); }
      else if (k === 'ok') { submitAnswer(); }
      else if (/^\d$/.test(k) && CB.input.length < 3) {
        if (CB.input === '0') CB.input = k;
        else CB.input += k;
        if (window.SSDUX) SSDUX.sfx('tap');
        render(d);
      }
      return;
    }
    if (a === 'skipai' && CB.solo === 'ai' && d.phase === 'play') {
      ensureAiPlans(d);
      var key = CB.epoch + ':' + d.round;
      var plans = CB.aiPlans[key] || [];
      var rk = String(d.round);
      for (var i = 0; i < CB.ai.length; i++) {
        CB.ai[i].rec.a[rk] = (plans[i] || []).slice();
      }
      CB.rTimes[rk] = 1;
      saveSolo();
      commit();
      return;
    }
    if (a === 'next' && d.phase === 'reveal' && d.need.indexOf(d.me) >= 0) {
      CB.rec.n[String(d.round)] = 1;
      CB.rec.v++;
      if (CB.solo === 'ai') {
        for (var ai = 0; ai < CB.ai.length; ai++) CB.ai[ai].rec.n[String(d.round)] = 1;
      }
      if (window.SSDUX) SSDUX.sfx('tap');
      commit();
      return;
    }
    if (a === 'revr' && d.phase === 'end' && d.history && d.history.length) {
      CB.revRound = Math.max(0, Math.min(d.history.length - 1, +ds.r || 0));
      CB.layerFilter = -1;
      if (window.SSDUX) SSDUX.sfx('tap');
      render(d);
      return;
    }
    if (a === 'rot') {
      var delta = +ds.d || 0;
      if (delta === 0) { CB.yaw = 45; CB.pitch = 35.264; }
      else { CB.yaw = (CB.yaw + delta + 360) % 360; }
      if (window.SSDUX) SSDUX.sfx('tap');
      updateStageSvg(d);
      return;
    }
    if (a === 'layer' && d.phase !== 'play') {
      CB.layerFilter = +ds.z;
      if (window.SSDUX) SSDUX.sfx('tap');
      render(d);
      return;
    }
    if (a === 'heights' && d.phase !== 'play') {
      CB.showHeights = !CB.showHeights;
      if (window.SSDUX) SSDUX.sfx('tap');
      render(d);
      return;
    }
  }

  document.addEventListener('click', function (e) {
    if (!on()) return;
    var b = e.target && e.target.closest ? e.target.closest('[data-cb]') : null;
    if (!b || b.disabled) return;
    act(b.dataset.cb, b.dataset);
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
    } else if (d.phase === 'reveal' && e.key === 'Enter') {
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
      if (d.me >= 0 && d.need && d.need.indexOf(d.me) >= 0) { e.preventDefault(); act('next'); }
    }
  });

  /* ---------- 시작 · 종료 · 부트 ---------- */
  async function start(role, code, opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (CB.R || CB.status || CB.solo) await leave();
    CB = fresh();
    CB.role = role;
    CB.code = code;
    CB.made = !!opt.made;
    CB.rn = String(opt.rn || '').slice(0, 14);
    CB.ph = String(opt.ph || '').slice(0, 12);
    CB.max = okMax(opt.max || 4);
    CB.diff = okDiff(opt.diff);
    CB.rounds = okRounds(opt.rounds);
    CB.viewMode = okView(opt.viewMode);
    CB.penSec = okPen(opt.penSec);
    CB.pid = A.newCode() + A.newCode() + A.newCode();
    CB.name = (A.myName() || '선수').slice(0, 8);

    if (opt.restore) {
      var s = opt.restore;
      CB.pid = typeof s.pid === 'string' && s.pid ? s.pid : CB.pid;
      CB.name = typeof s.name === 'string' && s.name ? s.name.slice(0, 8) : CB.name;
      CB.made = !!s.made; CB.rn = String(s.rn || '').slice(0, 14); CB.ph = String(s.ph || '').slice(0, 12);
      CB.max = okMax(s.max); CB.diff = okDiff(s.diff); CB.rounds = okRounds(s.rounds);
      CB.viewMode = okView(s.viewMode); CB.penSec = okPen(s.penSec);
      CB.ok = Array.isArray(s.ok) ? s.ok.slice(0, MAXP) : [];
      CB.okSeen = Array.isArray(s.okSeen) ? s.okSeen.slice(0, MAXP) : [];
      CB.epoch = +s.epoch || 0; CB.go = typeof s.go === 'number' ? s.go : -1;
      CB.seed = +s.seed || 1; CB.seats = seatList(s.seats); CB.seatsEp = typeof s.seatsEp === 'number' ? s.seatsEp : -1;
      var cr = cleanRec(obj(s.rec)); CB.rec = { v: +(s.rec && s.rec.v) || 0, a: cr.a, n: cr.n };
      CB.rTimes = cleanRTimes(s.rTimes);
      CB.cache = obj(s.cache); CB.lost = lostIn(s.lost); CB.hostPid = typeof s.hostPid === 'string' ? s.hostPid : '';
      CB.gKey = typeof s.gKey === 'string' ? s.gKey : ''; CB.gAt = +s.gAt || 0;
      CB.penUntil = +s.penUntil || 0;
    }

    A.setMode('cube');
    var b = document.body.classList;
    b.remove('home', 'race', 'ctl', 'link', 'word', 'poker', 'wall', 'omok', 'rect');
    b.toggle('watch', role === 'S');
    b.add('cube');
    if (!(role === 'A' && CB.made)) {
      try { history.replaceState(null, '', '#' + (role === 'S' ? 'y-' : 'u-') + code); } catch (e) {}
    }

    CB.status = 'connecting';
    render();
    var room = await A.getRoom();
    if (!room) { CB.status = 'noroom'; render(); return; }
    var R = null;
    try { R = await room.join('ssd-cb-' + code); } catch (e) { CB.status = 'noroom'; render(); return; }
    if (!on() || CB.code !== code || CB.status !== 'connecting') { try { R.leave(); } catch (e) {} return; }
    CB.R = R; CB.status = ''; CB.last = '';
    if (role === 'A' && CB.ok.indexOf(CB.pid) < 0) CB.ok.unshift(CB.pid);
    CB.unsub = R.onPeers(commit, function () { CB.status = 'noroom'; CB.R = null; render(); });
    startTimer();
    commit();
  }

  async function startSolo(kind, cfg) {
    if (kind && typeof kind === 'object') { cfg = kind; kind = cfg.solo || 'ai'; }
    cfg = cfg || {};
    var soloKind = kind === 'solo' ? 'solo' : 'ai';
    await A.leaveOthers();
    if (CB.R || CB.status || CB.solo) await leave();
    CB = fresh();
    CB.solo = soloKind;
    CB.role = 'A';
    CB.name = (A.myName() || '나').slice(0, 8);
    CB.max = okMax(cfg.max || (soloKind === 'solo' ? 1 : 2), soloKind);
    CB.diff = okDiff(cfg.diff);
    CB.rounds = okRounds(cfg.rounds);
    CB.viewMode = okView(cfg.viewMode);
    CB.penSec = okPen(cfg.penSec);
    CB.seed = typeof cfg.dailySeed === 'number' ? cfg.dailySeed : randSeed();
    CB.dailyDate = typeof cfg.dailyDate === 'string' ? cfg.dailyDate : '';
    CB.epoch = 0; CB.go = 0; CB.seatsEp = 0;
    CB.seats = [{ p: 'me', n: CB.name, av: myAv() }];
    CB.ai = [];
    if (soloKind === 'ai') {
      for (var i = 1; i < CB.max; i++) {
        CB.seats.push({ p: 'ai' + i, n: AI_NAMES[i - 1] || ('AI ' + i), av: AI_AVS[i - 1] || 'd07' });
        CB.ai.push({ rec: newRec() });
      }
    }
    A.setMode('cube');
    var b = document.body.classList;
    b.remove('home', 'race', 'ctl', 'link', 'word', 'poker', 'wall', 'omok', 'rect', 'watch');
    b.add('cube');
    startTimer();
    commit();
    A.say(CB.dailyDate
      ? ('📅 ' + CB.dailyDate + ' 오늘의 큐브 세기 (' + DIFF[CB.diff].size + '×' + DIFF[CB.diff].size + ' · ' + CB.rounds + '라운드)!')
      : (soloKind === 'solo' ? '큐브 세기 타임어택을 시작합니다!' : '큐브 세기 AI 대전을 시작합니다!'));
  }

  async function leave() {
    stopTimer();
    if (CB.R && CB.role !== 'S' && !CB.solo) {
      CB.left = true;
      push();
      await new Promise(function (r) { setTimeout(r, 250); });
    }
    try { if (CB.unsub) CB.unsub(); } catch (e) {}
    try { if (CB.R && CB.R.leave) await CB.R.leave(); } catch (e) {}
    CB = fresh();
    if (typeof document !== 'undefined' && document.body && document.body.classList) {
      document.body.classList.remove('cube', 'watch');
    }
    try { sessionStorage.removeItem('ssd-cb'); sessionStorage.removeItem('ssd-cb-solo'); } catch (e) {}
    if (typeof location !== 'undefined' && location.hash && /^#[uy]-/.test(location.hash)) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    }
  }

  /* ---------- 스타일 (모바일 · 태블릿 768px · PC 1080px 3단계 반응형) ---------- */
  var CSS = 'body.cube .pad,body.cube .set{display:none}'
    + 'body.cube .who{min-height:52px;display:flex;flex-direction:column;justify-content:center}'
    + '.cblayout{display:flex;flex-direction:column;gap:10px;width:100%}'
    + '.cbleft,.cbright{display:grid;gap:10px;align-content:start;width:100%}'
    + '.cbsc{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}'
    + '.cbp{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border:1px solid var(--line);border-radius:18px;background:var(--panel2);font-size:13px;color:var(--ink)}'
    + '.cbp i{font-style:normal;color:var(--sub);font-weight:800;font-size:11.5px}'
    + '.cbp b{color:var(--gold2);font:900 14px/1 var(--serif)}'
    + '.cbp em{font-style:normal;font-size:11px;padding:1px 6px;border-radius:10px;font-weight:700}'
    + '.cbp em.ok{background:#123c2d;color:#7fe0b3}.cbp em.bad{background:#47181d;color:#ff8f99}.cbp em.wait{background:rgba(255,255,255,.06);color:var(--sub)}'
    + '.cbp.me{border-color:var(--gold)}.cbp.away{opacity:.5}'
    + '.cbstage{display:grid;gap:8px;justify-items:center;padding:12px;border:.5px solid var(--line);border-radius:16px;background:radial-gradient(circle at 50% 35%,rgba(10,132,255,.10),#121215 74%)}'
    + '.cbstage.rot .cbstage-in{cursor:grab;touch-action:none}.cbstage.rot .cbstage-in:active{cursor:grabbing}'
    + '.cbstage-in{width:100%;max-width:440px;aspect-ratio:1.15/1;display:flex;align-items:center;justify-content:center;user-select:none}'
    + '.cbsvg{width:100%;height:100%;max-height:360px;overflow:visible;filter:drop-shadow(0 12px 18px rgba(0,0,0,.45))}'
    + '.cbdrag-tip{font-size:11.5px;color:var(--sub);margin-top:-4px}'
    + '.cbrotbar,.cblayers,.cbrtabs{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}'
    + '.cbfix-tag{font-size:11.5px;color:var(--sub);padding:3px 10px;border-radius:12px;border:1px solid var(--line);background:rgba(255,255,255,.03)}'
    + '.cbcard{display:grid;gap:10px;padding:14px;border:.5px solid var(--line);border-radius:16px;background:var(--panel2);text-align:center}'
    + '.cbcard.ok{border-color:var(--g)}.cbcard.rev{border-color:var(--accent)}'
    + '.cbbadge{display:inline-block;margin:0 auto;padding:3px 11px;border-radius:999px;background:rgba(10,132,255,.18);color:var(--accent-text);font-size:12px;font-weight:700}'
    + '.cbcard.ok .cbbadge{background:rgba(48,209,88,.18);color:#6be088}'
    + '.cbans-big{margin:0;font:800 34px/1.1 var(--font);color:#fff;font-variant-numeric:tabular-nums}'
    + '.cbbreak{margin:0;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.05);font-size:13.5px;font-weight:600;color:var(--ink)}'
    + '.cbdisp{min-height:54px;display:flex;align-items:center;justify-content:center;gap:4px;border:1px solid rgba(10,132,255,.55);border-radius:12px;background:#141416;font:800 30px/1 var(--font);color:#fff;letter-spacing:0;font-variant-numeric:tabular-nums}'
    + '.cbdisp.locked{border-color:var(--r);animation:cbshake .32s ease-out}'
    + '@keyframes cbshake{0%,100%{transform:translateX(0)}25%{transform:translateX(-5px)}50%{transform:translateX(5px)}75%{transform:translateX(-3px)}}'
    + '.cbdisp em{font-style:normal;font-size:16px;color:var(--sub);margin-left:2px}.cbdisp .ph{font:600 15px/1 var(--font);color:var(--sub)}'
    + '.cbstatus{min-height:44px;height:44px;display:flex;align-items:center;justify-content:center}'
    + '.cbhint{font-size:12.5px;color:var(--sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.cbpen{width:100%;display:grid;gap:4px;padding:5px 10px;border-radius:10px;background:rgba(255,69,58,.16);border:.5px solid rgba(255,69,58,.5);color:#ff9b93;font-size:12.5px;font-weight:700}'
    + '.cbpen-bar{display:block;height:5px;border-radius:99px;background:rgba(255,255,255,.14);overflow:hidden}'
    + '.cbpen-bar i{display:block;height:100%;background:#ff6961;transition:width .12s linear}'
    + '.cberr{margin:0;color:#ff6961;font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.cbpad{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;touch-action:manipulation}'
    + '.cbk{min-height:48px;border:.5px solid rgba(255,255,255,.1);border-radius:12px;background:#242426;color:var(--ink);font:700 20px/1 var(--font);font-variant-numeric:tabular-nums;cursor:pointer;transition:border-color .12s,background-color .12s}'
    + '.cbk:hover:not(:disabled){border-color:var(--accent);background:#2c2c2e}.cbk:active:not(:disabled){background:#3a3a3e}.cbk:disabled{opacity:.4;cursor:not-allowed}'
    + '.cbk.del{font-size:17px;color:var(--sub)}.cbk.ok{background:var(--accent-fill);border-color:var(--accent);color:#fff;font-family:var(--font);font-size:16px;font-weight:700}'
    + '.cbrlist{display:grid;gap:5px;text-align:left}'
    + '.cbwin{padding:8px 10px;border-radius:10px;font-size:13.5px;border:.5px solid rgba(10,132,255,.5);background:rgba(10,132,255,.15);color:#fff}'
    + '.cbwin.miss{border-color:rgba(255,69,58,.45);background:rgba(255,69,58,.14);color:#ff9b93}'
    + '.cbrrow{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:rgba(255,255,255,.04);border:.5px solid var(--line);font-size:13px}'
    + '.cbrrow.win{border-color:var(--accent);background:rgba(10,132,255,.14)}.cbrrow.me{border-color:var(--accent)}.cbrrow span{display:inline-flex;align-items:center;gap:5px;font-weight:700}.cbrrow em{font-style:normal;color:var(--sub);font-size:12px}.cbrrow b{color:var(--accent-text)}'
    + '.cbacts{display:flex;justify-content:center;gap:8px;flex-wrap:wrap}.cbwait{color:var(--sub);font-size:12.5px}'
    + '@media (max-width:767px){'
    // 다음 라운드 단추는 긴 결과 아래에 묻히지 않게 화면 아래에 띄운다
    + '.cbright{display:contents}.cbacts.dock{position:sticky;bottom:calc(10px + env(safe-area-inset-bottom));z-index:20;pointer-events:none}.cbacts.dock .go{pointer-events:auto;box-shadow:0 8px 26px rgba(0,0,0,.7)}'
    + 'body:has(.ux-rbar:not([hidden])) .cbacts.dock{bottom:calc(52px + env(safe-area-inset-bottom))}'
    + 'body.cube .who{min-height:40px;font-size:14px;margin-bottom:4px}'
    + '.cbstage{padding:8px}.cbstage-in{max-width:340px;aspect-ratio:1.25/1}.cbsvg{max-height:255px}'
    + '.cbcard{padding:10px;gap:7px}.cbstatus{min-height:36px;height:36px}.cbhint,.cberr,.cbpen{font-size:12px}.cbdisp{min-height:44px;font-size:24px}.cbpad{gap:6px}.cbk{min-height:42px;font-size:18px}'
    + '}'
    + '@media (min-width:768px){'
    + 'body.cube .wrap{max-width:980px}body.cube .box{padding:12px 14px 10px}'
    + '.cblayout{display:grid;grid-template-columns:minmax(0,1.18fr) 330px;gap:14px;align-items:start}'
    + '.cbstage-in{max-width:none;height:min(440px,calc(100dvh - 260px));aspect-ratio:auto}.cbsvg{max-height:100%}'
    + '}'
    + '@media (min-width:1080px){'
    + 'body.cube .wrap{max-width:1180px}body.cube .box{padding:14px 18px 12px}'
    + '.cblayout{grid-template-columns:minmax(0,1.25fr) 390px;gap:20px}'
    + '.cbstage-in{height:min(510px,calc(100dvh - 245px))}'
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
  api.active = function () { return !!(CB.R || CB.status || CB.solo); };
  api.info = function () {
    if (!on() || CB.solo || !CB.R || CB.role !== 'A' || !CB.made) return null;
    return {
      g: 'room', code: CB.code, kind: 'cube', rn: CB.rn, host: CB.name,
      n: CB.ok.length, max: CB.max, L: CB.rounds, lv: CB.penSec,
      sh: CB.diff + ':' + CB.viewMode, lim: 0, ph: CB.ph || '',
      st: CB.go === CB.epoch ? 'play' : 'wait'
    };
  };
  api.fromHash = function () {
    var m = /^#([uy])-([a-z0-9]{4,8})(?:-([a-z0-9]{1,12}))?$/.exec(location.hash || '');
    if (!m || !A) return false;
    var watch = m[1] === 'y', code = m[2];
    if (on() && CB.code === code && (CB.role === 'S') === watch && (CB.R || CB.status === 'connecting')) return true;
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
    try { ss = JSON.parse(sessionStorage.getItem('ssd-cb-solo') || 'null'); } catch (e) {}
    if (!ss || (ss.solo !== 'ai' && ss.solo !== 'solo') || !Array.isArray(ss.seats) || ss.seats.length < 1) return false;
    CB = fresh();
    CB.solo = ss.solo; CB.role = 'A';
    CB.name = typeof ss.name === 'string' ? ss.name.slice(0, 8) : (A.myName() || '나');
    CB.max = okMax(ss.max || ss.seats.length, CB.solo);
    CB.diff = okDiff(ss.diff); CB.rounds = okRounds(ss.rounds);
    CB.viewMode = okView(ss.viewMode); CB.penSec = okPen(ss.penSec);
    CB.seed = +ss.seed || 1; CB.epoch = +ss.epoch || 0; CB.go = CB.epoch; CB.seatsEp = CB.epoch;
    CB.seats = seatList(ss.seats);
    var cr = cleanRec(obj(ss.rec)); CB.rec = { v: +(ss.rec && ss.rec.v) || 0, a: cr.a, n: cr.n };
    CB.ai = Array.isArray(ss.ai) ? ss.ai.map(function (x) { var c = cleanRec(obj(x && x.rec)); return { rec: { v: 0, a: c.a, n: c.n } }; }) : [];
    CB.rTimes = cleanRTimes(ss.rTimes);
    CB.gKey = typeof ss.gKey === 'string' ? ss.gKey : ''; CB.gAt = +ss.gAt || 0;
    CB.penUntil = +ss.penUntil || 0;
    CB.dailyDate = typeof ss.dailyDate === 'string' ? ss.dailyDate : '';
    A.setMode('cube');
    var b = document.body.classList;
    b.remove('home', 'race', 'ctl', 'link', 'word', 'poker', 'wall', 'omok', 'rect', 'watch');
    b.add('cube');
    startTimer();
    commit();
    A.say(CB.dailyDate ? (CB.dailyDate + ' 오늘의 큐브 세기를 이어서 풀어요') : '이전 큐브 세기 진행 상태로 돌아왔어요');
    return true;
  };
  api.peek = function () {
    var d = view();
    return {
      phase: d.phase, round: d.round, rounds: d.rounds, me: d.me,
      total: d.puzzle ? d.puzzle.total : 0,
      layers: d.puzzle ? d.puzzle.layers.slice() : [],
      score: d.score ? d.score.slice() : [],
      n: d.seats ? d.seats.length : 0, role: CB.role,
      input: CB.input, penLeft: penMsLeft(),
      yaw: CB.yaw, pitch: CB.pitch, revRound: CB.revRound,
      winners: d.winners ? d.winners.slice() : []
    };
  };
  api.pauseInfo = function () {
    if (!on()) return null;
    var d = view();
    if (d.phase !== 'play' && d.phase !== 'reveal') return null;
    if (CB.solo) return { gk: 'cube:' + CB.solo + ':' + CB.seed + ':' + CB.epoch, canPause: true, isSpec: false, pid: 'local', name: CB.name || '나' };
    if (!CB.R) return null;
    var isSpec = CB.role === 'S' || d.me < 0;
    return { gk: 'cube:on:' + CB.code + ':' + CB.epoch, canPause: !isSpec, isSpec: isSpec, pid: CB.pid, name: CB.name || CB.role };
  };
  api.shiftTime = function (dt) {
    if (!dt || dt <= 0) return;
    if (CB.gAt) CB.gAt += dt;
    if (CB.penUntil) CB.penUntil += dt;
    if (CB.solo) saveSolo(); else push();
  };
})(typeof window !== 'undefined' ? window : globalThis);
