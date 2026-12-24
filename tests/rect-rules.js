'use strict';
const assert = require('assert');
const { rules } = require('../rect.js');

let pass = 0;
function test(name, fn) {
  fn();
  pass++;
  console.log('✓', name);
}

test('결정론 퍼즐 생성: 동일 시드·라운드·난이도·모양은 100% 동일한 격자·마스크·타깃·정답을 만든다', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    for (const sm of ['mix', 'sq', 'irreg']) {
      const a = rules.genPuzzle(246810, 1, diff, sm);
      const b = rules.genPuzzle(246810, 1, diff, sm);
      assert.deepStrictEqual(a.mask, b.mask);
      assert.deepStrictEqual(a.grid, b.grid);
      assert.strictEqual(a.target, b.target);
      assert.strictEqual(a.total, b.total);
      assert.deepStrictEqual(a.rects, b.rects);
    }
  }
});

test('빈칸(0) 처리 · 1칸/정사각형/직사각형 · 겹침 별도 집계 정확성 검증', () => {
  // 1×2 판: [2, 0] 타깃 2 -> [2] 와 [2, 0] 총 2개
  const r1 = rules.findRects([[2, 0]], [[1, 1]], 2);
  assert.strictEqual(r1.length, 2);

  // 2×2 판: [[1, -1], [0, 0]], 타깃 0
  // 가능한 모든 직사각형 중 합이 0인 것:
  // (0,0)-(0,1): 1+(-1)=0
  // (1,0)-(1,0): 0
  // (1,1)-(1,1): 0
  // (1,0)-(1,1): 0+0=0
  // (0,0)-(1,1): 1+(-1)+0+0=0  --> 총 5개!
  const r2 = rules.findRects([[1, -1], [0, 0]], [[1, 1], [1, 1]], 0);
  assert.strictEqual(r2.length, 5);
});

test('울퉁불퉁 판(마스크): 잘린 바깥 칸을 포함하는 직사각형은 엄격히 제외된다', () => {
  // 2×2 중 우상단(0,1)이 잘린 L자 판:
  // [2] [X]
  // [0] [2]  타깃 2
  // 유효 네모: (0,0)=2, (1,1)=2, (0,0)-(1,0)=2+0=2, (1,0)-(1,1)=0+2=2 -> 총 4개
  // (0,0)-(1,1)은 (0,1)이 바깥이므로 제외!
  const mask = [[1, 0], [1, 1]];
  const grid = [[2, 0], [0, 2]];
  const rects = rules.findRects(grid, mask, 2);
  assert.strictEqual(rects.length, 4);
  for (const rc of rects) {
    for (let r = rc.r1; r <= rc.r2; r++) {
      for (let c = rc.c1; c <= rc.c2; c++) {
        assert.strictEqual(mask[r][c], 1);
      }
    }
  }
});

test('전 난이도·모양 90개 퍼즐 전수 검증: 연결성 · 마스크 내부 포함 · 합계 일치 · 중복 0', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    for (const sm of ['mix', 'sq', 'irreg']) {
      for (let s = 1; s <= 10; s++) {
        const p = rules.genPuzzle(s * 6151, s % 7, diff, sm);
        assert.ok(rules.isMaskConnected(p.mask), `연결 실패 diff=${diff} sm=${sm} s=${s}`);
        assert.strictEqual(p.rects.length, p.total);
        assert.ok(p.total >= 1);
        const seen = new Set();
        for (const rc of p.rects) {
          const key = `${rc.r1},${rc.c1},${rc.r2},${rc.c2}`;
          assert.ok(!seen.has(key), '중복 직사각형 발견');
          seen.add(key);
          let sum = 0;
          for (let r = rc.r1; r <= rc.r2; r++) {
            for (let c = rc.c1; c <= rc.c2; c++) {
              assert.strictEqual(p.mask[r][c], 1);
              sum += p.grid[r][c];
            }
          }
          assert.strictEqual(sum, p.target);
        }
      }
    }
  }
});

test('오답 페널티(20초) 강제 검증: 잠금 기간 중 정답 시도는 무시되고 20초 이후만 인정된다', () => {
  const ev = rules.evalRoundAttempts([
    { v: 3, t: 4000 },
    { v: 8, t: 15000 },
    { v: 8, t: 23999 },
    { v: 8, t: 24000 }
  ], 8, 80000, 20000);
  assert.strictEqual(ev.wrongs, 1);
  assert.strictEqual(ev.solvedAt, 24000);
});

test('네모 세기의 인원에 상관없이 같은 크기의 판과 같은 정답을 표시한다', () => {
  for (const diff of ['easy','normal','hard']) {
    const config = {diff, rounds:3, shapeMode:'irreg', penSec:20};
    const single = rules.replay(4677, 1, [rules.newRec()], [], config);
    for (const n of [2,4,8]) {
      const d = rules.replay(4677, n, Array.from({length:n}, () => rules.newRec()), [], config);
      assert.strictEqual(d.puzzle.rows, rules.DIFF[diff].rows);
      assert.strictEqual(d.puzzle.cols, rules.DIFF[diff].cols);
      assert.strictEqual(d.puzzle.total, single.puzzle.total);
      assert.strictEqual(d.order.length, n);
      assert.strictEqual(d.score.length, n);
    }
  }
});

test('다라운드 replay 점수·순위·누적 시간 타이브레이크 검증', () => {
  const seed = 314159;
  const p0 = rules.genPuzzle(seed, 0, 'normal', 'mix');
  const p1 = rules.genPuzzle(seed, 1, 'normal', 'mix');
  const r0 = rules.newRec(), r1 = rules.newRec();
  r0.a['0'] = [{ v: p0.total, t: 7000 }];
  r1.a['0'] = [{ v: p0.total, t: 11000 }];
  let d = rules.replay(seed, 2, [r0, r1], [], { diff: 'normal', rounds: 3, shapeMode: 'mix', penSec: 20 });
  assert.strictEqual(d.phase, 'reveal');
  assert.deepStrictEqual(d.score, [2, 1]);

  r0.n['0'] = 1; r1.n['0'] = 1;
  r0.a['1'] = [{ v: p1.total, t: 16000 }];
  r1.a['1'] = [{ v: p1.total, t: 6000 }];
  r0.n['1'] = 1; r1.n['1'] = 1;
  d = rules.replay(seed, 2, [r0, r1], [], { diff: 'normal', rounds: 3, shapeMode: 'mix', penSec: 20, rTimes: { '2': 1 } });
  assert.strictEqual(d.phase, 'end');
  assert.deepStrictEqual(d.score, [3, 3]);
  assert.deepStrictEqual(d.winners, [1]); // 누적 17초 < 23초
});

test('단판(1라운드) replay: 정답 1회 제출 시 즉시 end 단계로 전환한다', () => {
  const seed = 24680;
  const p0 = rules.genPuzzle(seed, 0, 'normal', 'mix');
  const r0 = rules.newRec();
  r0.a['0'] = [{ v: p0.total, t: 4500 }];
  const d = rules.replay(seed, 1, [r0], [false], { diff: 'normal', rounds: 1, shapeMode: 'mix', penSec: 20 });
  assert.strictEqual(d.phase, 'end');
  assert.strictEqual(d.rounds, 1);
  assert.deepStrictEqual(d.correctCnt, [1]);
  assert.deepStrictEqual(d.winners, [0]);
});

test('AI 풀이 일정(aiPlan): 결정론적이며 페널티 간격과 시간 제한을 지킨다', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    const p = rules.genPuzzle(54321, 0, diff, 'mix');
    const a1 = rules.aiPlan(54321, 0, 1, diff, p.total, 20, rules.DIFF[diff].timeMs);
    const a2 = rules.aiPlan(54321, 0, 1, diff, p.total, 20, rules.DIFF[diff].timeMs);
    assert.deepStrictEqual(a1, a2);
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
  const seed = 777, cfg = { diff: 'normal', rounds: 3, shapeMode: 'mix', penSec: 20 };
  const sol = r => rules.genPuzzle(seed, r, 'normal', 'mix').total;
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
console.log(`네모 세기 규칙 단위 테스트 통과: ${pass}건`);
