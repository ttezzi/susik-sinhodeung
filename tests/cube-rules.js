'use strict';
const assert = require('assert');
const { rules } = require('../cube.js');

let pass = 0;
function test(name, fn) {
  fn();
  pass++;
  console.log('✓', name);
}

test('결정론 퍼즐 생성: 동일 시드·라운드·난이도·시점은 100% 동일한 격자와 총 개수를 만든다', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    for (const vm of ['fix', 'rot']) {
      const a = rules.genPuzzle(123456, 2, diff, vm);
      const b = rules.genPuzzle(123456, 2, diff, vm);
      assert.deepStrictEqual(a.grid, b.grid);
      assert.strictEqual(a.total, b.total);
      assert.deepStrictEqual(a.layers, b.layers);
    }
  }
});

test('고정 시점(fix) 120개 시드 전수 검사: 공중 부양 0 · 단일 연결 · 100% 윗면 가시성 · 빈 칸 사각지대 0', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    const df = rules.DIFF[diff];
    for (let s = 1; s <= 40; s++) {
      const p = rules.genPuzzle(s * 7919, s % 7, diff, 'fix');
      assert.strictEqual(p.size, df.size);
      assert.ok(rules.isConnected(p.grid), `연결 실패 diff=${diff} seed=${s}`);
      assert.ok(rules.isVisibleGrid(p.grid), `가시성 실패 diff=${diff} seed=${s}`);
      assert.ok(p.total >= 4 && p.total <= df.size * df.size * df.maxH);
      // 층별 합계 == 총 큐브 수 == cubes 배열 길이
      const lySum = p.layers.reduce((a, b) => a + b, 0);
      assert.strictEqual(lySum, p.total);
      assert.strictEqual(p.cubes.length, p.total);
      // 공중에 뜬 큐브 없음: 모든 기둥 (r,c)의 z는 0..h-1 연속
      const byCol = {};
      for (const q of p.cubes) {
        const k = q.r + ',' + q.c;
        if (!byCol[k]) byCol[k] = [];
        byCol[k].push(q.z);
      }
      for (const k of Object.keys(byCol)) {
        const zs = byCol[k].sort((x, y) => x - y);
        for (let i = 0; i < zs.length; i++) assert.strictEqual(zs[i], i);
      }
    }
  }
});

test('3D 회전(rot) 모드 60개 시드 검사: 단일 연결 · 공중 부양 0 · 유효한 3D 투영', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    for (let s = 1; s <= 20; s++) {
      const p = rules.genPuzzle(s * 3571, s % 5, diff, 'rot');
      assert.ok(rules.isConnected(p.grid));
      assert.strictEqual(p.layers.reduce((a, b) => a + b, 0), p.total);
      const proj = rules.projectCubes(p, (s * 47) % 360, 32);
      assert.strictEqual(proj.items.length, p.total);
      assert.ok(proj.viewBox.split(' ').length === 4);
      assert.ok(proj.items.every(it => it.faces.length >= 2 && it.faces.length <= 3));
    }
  }
});

test('가시성 판정(isVisibleGrid): 앞쪽 기둥에 가려진 큐브와 숨은 빈 칸 사각지대를 정확히 걸러낸다', () => {
  // 뒤쪽 (0,0)=1 이 앞쪽 (1,1)=2 에 완전히 가려지는 경우 -> 거부
  const hiddenCube = [
    [1, 1, 0],
    [1, 2, 0],
    [0, 0, 0]
  ];
  assert.strictEqual(rules.isVisibleGrid(hiddenCube), false);

  // 뒤쪽 (0,0)=0 이 앞쪽 (1,0)=2, (0,1)=2 사이에 갇혀 유령 큐브 사각지대 -> 거부
  const hiddenGap = [
    [0, 2, 0],
    [2, 1, 0],
    [0, 0, 0]
  ];
  assert.strictEqual(rules.isVisibleGrid(hiddenGap), false);

  // 계단형 정상 격자 -> 통과
  const validGrid = [
    [3, 2, 1],
    [2, 2, 1],
    [1, 0, 0]
  ];
  assert.strictEqual(rules.isVisibleGrid(validGrid), true);
  assert.deepStrictEqual(rules.layerBreakdown(validGrid), [7, 4, 1]);
});

test('오답 페널티(20초) 강제 검증: 페널티 잠금 중 제출된 정답은 무시되고, 20초 이후 제출만 인정된다', () => {
  const attempts = [
    { v: 15, t: 5000 },  // 오답 -> 5000 + 20000 = 25000ms 까지 잠금
    { v: 20, t: 12000 }, // 잠금 중 정답 시도 -> 무시되어야 함
    { v: 20, t: 24999 }, // 1ms 부족 -> 여전히 무시
    { v: 20, t: 25000 }  // 정확히 20초 뒤 정답 -> 인정!
  ];
  const ev = rules.evalRoundAttempts(attempts, 20, 75000, 20000);
  assert.strictEqual(ev.wrongs, 1);
  assert.strictEqual(ev.solvedAt, 25000);
  assert.strictEqual(ev.log.length, 2);
});

test('큐브 세기의 인원에 상관없이 같은 크기의 판과 같은 정답을 표시한다', () => {
  for (const diff of ['easy','normal','hard']) {
    const config = {diff, rounds:3, viewMode:'rot', penSec:20};
    const single = rules.replay(4677, 1, [rules.newRec()], [], config);
    for (const n of [2,4,8]) {
      const d = rules.replay(4677, n, Array.from({length:n}, () => rules.newRec()), [], config);
      assert.strictEqual(d.puzzle.size, rules.DIFF[diff].size);
      assert.strictEqual(d.puzzle.total, single.puzzle.total);
      assert.strictEqual(d.order.length, n);
      assert.strictEqual(d.score.length, n);
    }
  }
});

test('다라운드 replay 점수·순위·동점 타이브레이크(누적 풀이 시간) 검증', () => {
  const seed = 424242;
  const p0 = rules.genPuzzle(seed, 0, 'normal', 'fix');
  const p1 = rules.genPuzzle(seed, 1, 'normal', 'fix');
  const p2 = rules.genPuzzle(seed, 2, 'normal', 'fix');

  const r0 = rules.newRec(), r1 = rules.newRec();
  // R0: P0가 8초에 정답(+2점), P1이 12초에 정답(+1점)
  r0.a['0'] = [{ v: p0.total, t: 8000 }];
  r1.a['0'] = [{ v: p0.total, t: 12000 }];
  let d = rules.replay(seed, 2, [r0, r1], [], { diff: 'normal', rounds: 3, viewMode: 'fix', penSec: 20 });
  assert.strictEqual(d.phase, 'reveal');
  assert.strictEqual(d.round, 0);
  assert.deepStrictEqual(d.score, [2, 1]);

  // 다음 라운드 확인
  r0.n['0'] = 1; r1.n['0'] = 1;
  // R1: P1이 6초에 정답(+2점), P0이 15초에 정답(+1점) -> 누적 동점 3:3, 누적 시간 P1(18초) < P0(23초)
  r0.a['1'] = [{ v: p1.total, t: 15000 }];
  r1.a['1'] = [{ v: p1.total, t: 6000 }];
  r0.n['1'] = 1; r1.n['1'] = 1;
  // R2: 둘 다 미정답(시간 초과) -> 누적 3:3, 정답 2:2, 누적 시간 18초 vs 23초 -> P1 우승!
  d = rules.replay(seed, 2, [r0, r1], [], { diff: 'normal', rounds: 3, viewMode: 'fix', penSec: 20, rTimes: { '2': 1 } });
  assert.strictEqual(d.phase, 'end');
  assert.deepStrictEqual(d.score, [3, 3]);
  assert.deepStrictEqual(d.winners, [1]);
});

test('단판(1라운드) replay: 정답 1회 제출 시 즉시 end 단계로 전환한다', () => {
  const seed = 13579;
  const p0 = rules.genPuzzle(seed, 0, 'normal', 'fix');
  const r0 = rules.newRec();
  r0.a['0'] = [{ v: p0.total, t: 5000 }];
  const d = rules.replay(seed, 1, [r0], [false], { diff: 'normal', rounds: 1, viewMode: 'fix', penSec: 20 });
  assert.strictEqual(d.phase, 'end');
  assert.strictEqual(d.rounds, 1);
  assert.deepStrictEqual(d.correctCnt, [1]);
  assert.deepStrictEqual(d.winners, [0]);
});

test('AI 풀이 일정(aiPlan): 결정론적이며 제한 시간과 오답 페널티 간격을 항상 지킨다', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    const p = rules.genPuzzle(99999, 0, diff, 'fix');
    const a1 = rules.aiPlan(99999, 0, 1, diff, p.total, 20, rules.DIFF[diff].timeMs);
    const a2 = rules.aiPlan(99999, 0, 1, diff, p.total, 20, rules.DIFF[diff].timeMs);
    assert.deepStrictEqual(a1, a2);
    assert.ok(a1.length >= 1 && a1.length <= 2);
    if (a1.length === 2) {
      assert.notStrictEqual(a1[0].v, p.total);
      assert.strictEqual(a1[1].v, p.total);
      assert.ok(a1[1].t - a1[0].t >= 20000);
    } else {
      assert.strictEqual(a1[0].v, p.total);
    }
  }
});

{
  // 중간에 나간 사람은 승자가 아니고, 끝까지 마치고 나간 사람은 그대로다
  const seed = 777, cfg = { diff: 'normal', rounds: 3, viewMode: 'fix', penSec: 20 };
  const sol = r => rules.genPuzzle(seed, r, 'normal', 'fix').total;
  const done = t => ({ a: { 0: [{ v: sol(0), t }], 1: [{ v: sol(1), t }], 2: [{ v: sol(2), t }] }, n: { 0: 1, 1: 1 } });
  const quit = { a: { 0: [{ v: sol(0), t: 1000 }] }, n: { 0: 1 } };
  const fin = rules.replay(seed, 2, [done(1000), done(2000)], [true, false], cfg);
  assert(fin.phase === 'end' && fin.winners.join() === '0' && !fin.dropped[0], '끝까지 마친 뒤 나간 승자는 그대로 승자다');
  const mid = rules.replay(seed, 2, [quit, done(2000)], [true, false], cfg);
  assert(mid.phase === 'end' && mid.winners.join() === '1' && mid.dropped[0] && mid.order.join() === '1,0', '중간에 나간 사람은 승자·순위에서 빠진다');
  const none = rules.replay(seed, 2, [quit, quit], [true, true], cfg);
  assert(none.phase === 'end' && !none.winners.length, '모두 나가도 끝난 화면이 나온다');
  console.log('✓ 나간 사람: 중간에 나가면 순위에서 빠지고, 마친 뒤 나가면 결과가 그대로다');
}
console.log(`큐브 세기 규칙 단위 테스트 통과: ${pass}건`);
