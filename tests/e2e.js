/* 자동 검증: 처음 화면·규칙, 둘이하기 + 중계 화면, 같이 빨리풀기(컴퓨터 딜러) + 중계 화면.
   사용: npm test            (이 폴더를 임시 서버로 띄워 검사)
         npm test -- <주소>  (올라가 있는 주소를 검사)
   브라우저를 선수·중계별로 따로 띄워 실제로 한 판씩 진행하고,
   단계마다 기대한 화면이 맞는지 확인한 뒤 screenshots/ 에 캡처를 남긴다. */
const puppeteer = require('puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const shots = path.join(root, 'screenshots');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [], pages = [];
function ok(name, cond, detail) {
  results.push({ name, pass: !!cond });
  console.log((cond ? '  통과  ' : '  실패  ') + name + (detail ? '  → ' + detail : ''));
}

(async () => {
  let base = process.argv[2], srv = null;
  if (!base) {
    srv = http.createServer((q, r) => {
      let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
      const f = path.join(root, p);
      if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
      r.end(fs.readFileSync(f));
    });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    base = 'http://127.0.0.1:' + srv.address().port + '/';
  }
  console.log('검사 주소: ' + base);
  const br = await puppeteer.launch({ executablePath: CHROME, headless: true });
  const errs = [];
  const mk = async (name, vp, rename) => {
    const ctx = await br.createBrowserContext(); const pg = await ctx.newPage();
    await pg.setViewport(vp); pg.on('pageerror', e => errs.push(name + ': ' + e.message));
    pg.on('dialog', d => d.accept(rename || name));
    pages.push([name, pg]); pg.on('close', () => { const i = pages.findIndex(x => x[1] === pg); if (i >= 0) pages.splice(i, 1); });
    // 빨리 풀기에서 컴퓨터가 낸 수식을 검사 스크립트가 알 수 있게 받아 둔다(일반 사용자는 이 함수가 없다)
    await pg.evaluateOnNewDocument(() => { window.__ssdDealt = t => { window.__secret = t; }; });
    return pg;
  };
  const phone = { width: 390, height: 844, deviceScaleFactor: 2 };
  const tv = { width: 1280, height: 800, deviceScaleFactor: 1 };
  const tap = (pg, k) => pg.evaluate(k => { const b = document.querySelector('#pad [data-k="' + k + '"]'); if (!b || b.disabled) throw new Error('키 비활성: ' + k); b.click(); }, k);
  const click = (pg, sel) => pg.evaluate(sel => { const b = document.querySelector(sel); if (!b || b.disabled) throw new Error('누를 수 없음: ' + sel); b.click(); }, sel);
  // 칸을 하나씩 골라 넣는다(초록 칸이 미리 채워져 있어도 원하는 식이 그대로 들어간다)
  const fill = async (pg, str) => { for (let i = 0; i < str.length; i++) { await click(pg, `#board [data-cell="${i}"]`); await tap(pg, str[i]); } };
  const type = async (pg, str) => { await fill(pg, str); await tap(pg, 'ok'); };
  const txt = (pg, sel) => pg.$eval(sel, e => e.textContent).catch(() => '');
  const until = async (pg, sel, re, ms = 20000) => {
    const t = Date.now();
    for (;;) { const s = await txt(pg, sel); if (re.test(s)) return s; if (Date.now() - t > ms) throw new Error(`시간 초과: ${sel} 에서 ${re} 를 기다림. 실제: "${s}"`); await sleep(150); }
  };
  const rowsOf = (pg, scope) => pg.$$eval(scope + ' .row', rs => rs.map(r => [...r.querySelectorAll('.t')].map(t => (t.textContent || '_') + ((t.className.match(/\b[gyr]\b/) || [''])[0])).join(' ')).filter(x => /[gyr]/.test(x)));
  const inputRow = pg => pg.$$eval('#board [data-cell]', cs => cs.map(c => (c.textContent || '_') + (c.classList.contains('pre') ? '*' : '')).join(' '));
  const padOn = pg => pg.$eval('#pad [data-k="ok"]', b => !b.disabled);
  const shot = async (pg, name) => { await sleep(700); await pg.screenshot({ path: path.join(shots, name + '.png'), fullPage: true }); };
  const score = (g, s) => { const r = Array(g.length).fill('r'), c = {}; for (let i = 0; i < g.length; i++) { if (g[i] === s[i]) r[i] = 'g'; else c[s[i]] = (c[s[i]] || 0) + 1; } for (let i = 0; i < g.length; i++) if (r[i] !== 'g' && c[g[i]] > 0) { r[i] = 'y'; c[g[i]]--; } return r; };

  const shown = (pg, sel) => pg.$eval(sel, e => e.getClientRects().length > 0).catch(() => false);
  const hasCls = (pg, c) => pg.evaluate(c => document.body.classList.contains(c), c);

  console.log('\n[처음 화면 · 혼자하기 · 규칙]');
  const S = await mk('혼자', phone); await S.goto(base);
  ok('처음 화면에 세 가지 선택이 나오고 게임판·설정은 숨겨져 있다', (await S.$$eval('#home .card b', bs => bs.map(b => b.textContent).join('|'))) === '혼자하기|둘이하기|같이 빨리풀기' && (await S.$$eval('#home .card', cs => cs.every(c => c.getClientRects().length > 0 && c.offsetHeight > 40))) && !(await shown(S, '.box')) && !(await shown(S, '.set')));
  await shot(S, '0-처음화면');
  await click(S, '.card[data-mode="solo"]');
  ok('혼자하기를 고르면 칸수·레벨 설정과 게임판이 나온다', await shown(S, '.set') && await shown(S, '.box') && !(await shown(S, '#home')));
  await type(S, '12=7+5');
  ok('"12=7+5"처럼 = 왼쪽이 숫자이고 오른쪽이 수식인 식도 낼 수 있다', (await rowsOf(S, '#board')).length === 1 && !/bad/.test(await S.$eval('#msg', e => e.className)));
  await click(S, '#lenChips [data-len="7"]');
  await type(S, '1+2=3+0');
  ok('양쪽 모두 수식인 "1+2=3+0"은 낼 수 없다', /수식은 = 의 한쪽에만/.test(await txt(S, '#msg')) && (await rowsOf(S, '#board')).length === 0, await txt(S, '#msg'));
  await type(S, '1234=56');
  ok('연산 기호가 없는 "1234=56"은 낼 수 없다', /연산 기호가 하나는/.test(await txt(S, '#msg')));
  await click(S, '#homeBtn');
  await S.waitForFunction(() => document.body.classList.contains('home'), { timeout: 5000 }).catch(() => {});
  ok('"처음으로"를 누르면 처음 화면으로 돌아간다', await hasCls(S, 'home') && await shown(S, '#home'));
  await S.close();

  console.log('\n[둘이하기]');
  // 1. 방 만들기 / 입장 / 중계 접속
  const A = await mk('A', phone); await A.goto(base);
  await click(A, '[data-mode="online"]');
  const code = await until(A, '.code', /^[a-z0-9]{4}$/);
  ok('방장 화면에 방 코드와 QR이 나온다', await A.$eval('.qr img', e => e.src.startsWith('data:image')).catch(() => false), '방 ' + code);
  await until(A, '.curtain small', /친구가 QR을 찍으면/);
  ok('초대 화면에 "수식신호등에서 당신을 초대합니다"가 나오고, 초대 전에는 설정이 숨겨져 있다', /수식신호등에서\s*당신을 초대합니다/.test(await txt(A, '.curtain .invite')) && !(await shown(A, '.set')));
  await shot(A, '1-선수A-초대');
  const W = await mk('중계', tv); await W.goto(base + '#w-' + code);
  await until(W, '#who', /B를 기다리는 중/);
  ok('중계 화면: 선수 B가 없으면 "B를 기다리는 중"', true);
  const B = await mk('B', phone); await B.goto(base + '#r-' + code);
  await until(A, '#who', /내 수식을 정하세요/); await until(B, '#who', /내 수식을 정하세요/);
  ok('두 선수 모두 수식 정하기 화면으로 넘어간다', true);
  ok('친구가 들어온 뒤에야 방장에게 칸수·레벨 설정이 나온다 (참가자는 설명만)', await shown(A, '#lenChips') && !(await shown(B, '#lenChips')) && await shown(B, '#lvDesc'));
  await until(W, '#who', /수식을 정하는 중/);
  ok('중계 화면에는 입력 키패드가 없다', await W.$eval('#pad', e => getComputedStyle(e).display === 'none'));

  // 2. 수식 정하기 (A: 7+5=12, B: 9+3=12)
  await type(A, '7+5=12');
  await until(A, '.curtain p', /B가 수식을 정하는 중/);
  await type(B, '9+3=12');
  await until(A, '#who', /내 차례/); await until(B, '#who', /A 차례/); await until(W, '#who', /^A 차례/);
  ok('수식을 정하면 A 차례로 시작한다 (세 화면 일치)', true);
  ok('차례가 아닌 B는 입력할 수 없다', !(await padOn(B)));
  ok('중계 화면에 비밀 수식이 보이지 않는다', !/7\+5=12|9\+3=12/.test(await W.$eval('body', e => e.innerText)));

  // 3. 1회차: 둘 다 오답
  await type(A, '8+4=13');
  ok('계산이 틀린 식(8+4=13)은 제출되지 않는다', /계산이 맞지 않아요/.test(await txt(A, '#msg')) && await padOn(A));
  await type(A, '8+4=12');
  await until(B, '#who', /내 차례/);
  await A.waitForFunction(() => document.querySelectorAll('#row0 .t.g,#row0 .t.y,#row0 .t.r').length === 6, { timeout: 20000 });
  const a1 = (await rowsOf(A, '#board'))[0];
  ok('A의 1회 추측 8+4=12 채점이 정답 9+3=12 기준으로 맞다', a1 === '8r +g 4r =g 1g 2g', a1);
  await type(B, '5+7=12');
  await until(A, '#who', /내 차례/);
  await B.waitForFunction(() => document.querySelectorAll('#row0 .t.g,#row0 .t.y,#row0 .t.r').length === 6, { timeout: 20000 });
  const b1 = (await rowsOf(B, '#board'))[0];
  ok('B의 1회 추측 5+7=12 채점이 정답 7+5=12 기준으로 맞다 (자리 다른 숫자는 노랑)', b1 === '5y +g 7y =g 1g 2g', b1);
  const aPre = await inputRow(A);
  ok('A의 다음 줄에 초록 칸(+ = 1 2)이 자동으로 들어가 있다', aPre === '_ +* _ =* 1* 2*', aPre);
  await until(W, '#who', /^A 차례/);
  await W.waitForFunction(() => document.querySelectorAll('.wp').length === 2 && [...document.querySelectorAll('.wp')].every(p => p.querySelectorAll('.t.g,.t.y,.t.r').length === 6), { timeout: 20000 });
  const wA = await rowsOf(W, '.wp:nth-child(1)'), wB = await rowsOf(W, '.wp:nth-child(2)');
  ok('중계 화면의 A·B 판이 선수 화면과 같다', wA[0] === a1 && wB[0] === b1, 'A: ' + wA[0] + ' / B: ' + wB[0]);

  // 4. 2회차 진행 중 캡처 (A 제출 후 B 차례)
  await tap(A, '6'); await tap(A, '6');
  const aTyped = await inputRow(A);
  ok('숫자만 누르면 빈칸에만 들어가 식이 완성된다 (6, 6 → 6+6=12)', aTyped === '6 +* 6 =* 1* 2*', aTyped);
  await tap(A, 'ok');
  await until(B, '#who', /내 차례/); await until(W, '#who', /^B 차례/);
  await W.waitForFunction(() => document.querySelectorAll('.wp:nth-child(1) .t.g,.wp:nth-child(1) .t.y,.wp:nth-child(1) .t.r').length === 12, { timeout: 20000 });
  ok('채점이 끝나면 A 화면의 "채점 중" 안내가 사라진다', (await until(A, '#msg', /^$/).then(() => true).catch(() => false)));
  // 게임 중에 제3자가 참여 링크를 열어도 끼어들 수 없다
  const X = await mk('제3자', phone); await X.goto(base + '#r-' + code);
  const xs = await until(X, '.curtain p', /이미 두 사람이 게임 중/).catch(() => '');
  await sleep(1500);
  ok('게임 중 참여 링크로 들어온 제3자는 "이미 두 사람이 게임 중" 안내를 본다', !!xs);
  ok('제3자가 들어와도 A·B·중계 화면이 그대로다', /B 차례/.test(await txt(A, '#who')) && /내 차례/.test(await txt(B, '#who')) && /^B 차례/.test(await txt(W, '#who')) && (await rowsOf(W, '.wp:nth-child(1)')).length === 2);
  await click(X, '[data-act="towatch"]');
  ok('제3자는 버튼으로 중계 화면에 들어갈 수 있다', /^B 차례/.test(await until(X, '#who', /차례/).catch(() => '')) && /#w-/.test(X.url()));
  await X.close();
  // 전화가 온 상황 흉내: B 화면을 20초 동안 완전히 멈춘다(그동안 B는 아무 신호도 못 보낸다)
  const call = B.evaluate(() => { const t = Date.now(); while (Date.now() - t < 20000); });
  const awayA = await until(A, '#info', /상대 연결이 끊겼어요/, 30000).catch(() => '');
  ok('상대가 끊겨도 A 화면은 게임판을 그대로 두고 "연결이 끊겼어요"만 알린다', !!awayA && /B 차례/.test(await txt(A, '#who')) && (await rowsOf(A, '#board')).length === 2);
  ok('중계 화면도 판을 유지하고 "B 연결 끊김"을 표시한다', /B 연결 끊김/.test(await until(W, '#who', /연결 끊김/, 10000).catch(() => '')) && (await rowsOf(W, '.wp:nth-child(1)')).length === 2);
  await call;
  await until(A, '#info', /^(?!.*끊겼어요)/, 30000);
  ok('B가 돌아오면 자동으로 다시 연결된다', /내 차례/.test(await txt(B, '#who')) && await padOn(B));
  await tap(B, '9');
  await shot(A, '2-선수A-상대차례'); await shot(B, '2-선수B-내차례-입력중'); await shot(W, '2-중계-진행중');
  await type(B, '4+8=12');

  // 5. 3회차: A 정답 → B 마지막 기회 → A 승리
  await until(A, '#who', /내 차례/);
  await type(A, '9+3=12');
  await until(B, '#who', /마지막 기회/); await until(W, '#who', /마지막 기회/);
  ok('A가 먼저 맞히면 B에게 마지막 기회가 주어진다 (선수·중계 표시)', true);
  await type(B, '3+9=12');
  const am = await until(A, '#msg', /이겼|맞혔|무승부/), bm = await until(B, '#msg', /이겼|맞혔|무승부/);
  ok('승패 문구: A "내가 이겼어요!", B "상대가 먼저 맞혔어요"', am === '내가 이겼어요!' && bm === '상대가 먼저 맞혔어요', am + ' / ' + bm);
  await until(W, '#who', /^A 승리!/);
  await until(A, '#who', /B의 수식 9\+3=12/); await until(B, '#who', /A의 수식 7\+5=12/);
  await until(W, '.wp:nth-child(1) .who', /A의 수식 7\+5=12/); await until(W, '.wp:nth-child(2) .who', /B의 수식 9\+3=12/);
  ok('게임이 끝나면 세 화면 모두에 두 수식이 공개된다', true);
  await W.waitForFunction(() => document.querySelectorAll('.wp:nth-child(2) .t.g,.wp:nth-child(2) .t.y,.wp:nth-child(2) .t.r').length === 18, { timeout: 20000 });
  await shot(A, '3-선수A-승리'); await shot(B, '3-선수B-패배'); await shot(W, '3-중계-종료');

  // 6. 새로고침 / 재경기
  await B.reload(); await until(B, '#who', /A의 수식 7\+5=12/);
  ok('선수 B가 새로고침해도 결과 화면이 유지된다', (await rowsOf(B, '#board')).length === 3);
  await W.reload(); await until(W, '#who', /^A 승리!/);
  ok('중계 화면을 새로고침해도 다시 이어진다', true);
  await click(A, '#newBtn');
  await until(B, '#who', /내 수식을 정하세요/); await until(W, '#who', /수식을 정하는 중/);
  ok('방장이 새 게임을 누르면 B와 중계 화면이 함께 초기화된다', (await W.$$('.wgrid .wp')).length === 2 && (await rowsOf(W, '.wgrid')).length === 0);

  // 7. 재경기: B의 폰이 잠깐 멈춘 사이 A가 또 새 게임을 시작해도 꼬이지 않는다
  await type(A, '11=2+9'); await type(B, '4+7=11');
  await until(A, '#who', /내 차례/); await type(A, '3+8=11');
  await until(B, '#who', /내 차례/); await type(B, '5+6=11');
  await until(A, '#who', /내 차례/);
  const frozen = B.evaluate(() => { const t = Date.now(); while (Date.now() - t < 7000); });   // B 화면 7초 멈춤
  await sleep(300);
  await click(A, '#newBtn');
  await until(A, '#who', /내 수식을 정하세요/); await type(A, '8+4=12');
  await sleep(2500);
  const leak = await rowsOf(W, '.wgrid');
  ok('멈춘 B의 지난 판 추측이 A의 새 수식으로 채점되어 새지 않는다', leak.length === 0, leak.join(' | '));
  await frozen;
  await until(B, '#who', /내 수식을 정하세요/); await type(B, '6+6=12');
  await until(A, '#who', /내 차례/); await until(B, '#who', /A 차례/); await until(W, '#who', /^A 차례/);
  ok('B가 깨어난 뒤 새 판이 A 차례로 정상 시작된다 (세 화면 일치)', await padOn(A) && !(await padOn(B)));
  ok('새 판의 첫 줄은 비어 있다 (지난 판 초록이 넘어오지 않는다)', (await inputRow(A)) === '_ _ _ _ _ _');
  await type(A, '6+6=12');
  await until(B, '#who', /마지막 기회/); await type(B, '8+4=12');
  await until(W, '#who', /^둘 다 정답! 무승부/);
  ok('같은 차례에 둘 다 맞히면 무승부', /무승부/.test(await until(A, '#msg', /무승부|이겼|맞혔/)) && /무승부/.test(await until(B, '#msg', /무승부|이겼|맞혔/)));
  for (const p of [A, B, W]) await p.close();

  console.log('\n[같이 빨리풀기 · 컴퓨터가 딜러]');
  // 8. 방 만들기와 초대
  const H = await mk('지우', phone); await H.goto(base);
  await click(H, '.card[data-mode="race"]');
  const rc = await until(H, '.code', /^[a-z0-9]{4}$/);
  await until(H, '.curtain', /2명 이상 모이면/);
  ok('혼자서는 시작할 수 없고, 초대 전에는 설정이 숨겨져 있다', await H.$eval('[data-act="rcstart"]', b => b.disabled) && !(await shown(H, '.set')) && /수식신호등에서\s*당신을 초대합니다/.test(await txt(H, '.curtain .invite')), '방 ' + rc);
  await click(H, '[data-act="rcname"]');
  await until(H, '.pl', /지우 \(방장\)/);
  const V = await mk('중계2', tv); await V.goto(base + '#v-' + rc);
  await until(V, '.curtain p', /선수를 모으는 중/);
  const M = await mk('민서', phone); await M.goto(base + '#g-' + rc);
  await until(M, '.curtain', /방장이 시작하면/);
  await click(M, '[data-act="rcname"]');
  await until(H, '.pl', /민서/); await until(V, '.pl', /민서/);
  ok('참가자 이름이 방장·중계 화면에 보인다', /지우 \(방장\)/.test(await txt(V, '.pl')) && /^2명$/.test(await txt(V, '.bigt')));
  ok('2명이 모이면 방장에게 칸수·레벨·시간 설정이 나온다 (참가자는 설명만)', await shown(H, '#lenChips') && await shown(H, '#limChips') && !(await shown(M, '#limChips')));
  ok('제한 시간은 2~5분 중에서 고른다', (await H.$$eval('#limChips .chip', cs => cs.map(c => c.textContent).join(' '))) === '2분 3분 4분 5분');
  await click(H, '#limChips [data-lim="2"]');
  await until(M, '#lvDesc', /제한 시간 2분/);
  ok('방장이 고른 제한 시간이 참가자에게 전해진다', true);
  await shot(H, '4-빨리풀기-방장-초대와설정'); await shot(V, '4-빨리풀기-중계-대기');

  // 9. 시작 → 3초 준비 → 같은 수식, 중계에는 남은 시간만
  await click(H, '[data-act="rcstart"]');
  await until(V, '.curtain p', /곧 시작해요|남은 시간/);
  await until(H, '#who', /적은 횟수로/); await until(M, '#who', /적은 횟수로/);
  const secH = await H.evaluate(() => window.__secret), secM = await M.evaluate(() => window.__secret);
  ok('두 선수가 받은 수식이 같고 6칸짜리 식이다', secH && secH === secM && secH.length === 6, '(검사용으로만 확인: ' + secH + ')');
  await until(V, '.curtain p', /남은 시간/);
  const vBody = await V.$eval('.box', e => e.innerText);
  const t1 = await txt(V, '#rcTime');
  ok('중계 화면에는 남은 시간만 보인다 (2분에서 줄어듦, 칸·수식 없음)', (await V.$$('.box .t')).length === 0 && /^01:5\d\.\d$/.test(t1) && !vBody.includes(secH), t1);

  // 10. 중계 화면에서 시간 멈춤 / 다시 시작
  await click(V, '[data-act="rcpause"]');
  await until(M, '.curtain p', /잠시 멈췄어요/); await until(H, '.curtain p', /잠시 멈췄어요/);
  const p1 = await txt(V, '#rcTime'); await sleep(1500); const p2 = await txt(V, '#rcTime');
  ok('중계 화면에서 시간을 멈추면 시계가 서고, 선수는 문제를 볼 수도 입력할 수도 없다', p1 === p2 && !(await padOn(M)) && !(await padOn(H)) && (await M.$$('#board .t')).length === 0, p1 + ' = ' + p2);
  await shot(V, '5-빨리풀기-중계-시간멈춤'); await shot(M, '5-빨리풀기-선수-멈춤');
  await click(V, '[data-act="rcpause"]');
  await until(M, '#who', /적은 횟수로/);
  await sleep(1200); const p3 = await txt(V, '#rcTime');
  ok('다시 시작하면 멈췄던 시각에서 이어서 줄어든다', p3 < p2 && p2.slice(0, 4) === p3.slice(0, 4) || p3 < p2, p2 + ' → ' + p3);
  ok('다시 시작하면 선수가 이어서 풀 수 있다', await padOn(M) && await padOn(H));

  // 11. 횟수가 같으면 시간이 짧은 사람이 우승 (민서 2번·먼저, 지우 2번·나중)
  const cands = [];
  for (let x = 1; x < 100; x++) for (let y = 1; y < 100; y++) for (const op of ['+', '−']) { const z = op === '+' ? x + y : x - y; if (z < 0) continue; for (const g of [`${x}${op}${y}=${z}`, `${z}=${x}${op}${y}`]) if (g.length === 6) cands.push(g); }
  const wrongOf = sec => cands.find(g => g !== sec && score(g, sec).filter(x => x === 'g').length >= 2);
  const wrong = wrongOf(secH);
  ok('검사 준비: 초록이 2칸 이상 나오는 오답을 골랐다', !!wrong, wrong);
  await type(M, wrong);
  const want = [...wrong].map((ch, i) => score(wrong, secH)[i] === 'g' ? ch + '*' : '_').join(' ');
  ok('오답 뒤 다음 줄에 초록 칸이 자동으로 들어간다', (await inputRow(M)) === want, wrong + ' → ' + (await inputRow(M)));
  await type(H, wrong);
  await fill(M, secH.slice(0, 3));
  await shot(M, '6-빨리풀기-선수-푸는중'); await shot(V, '6-빨리풀기-중계-남은시간');
  await type(M, secH);
  await until(M, '#who', /풀었어요! 2번/);
  await sleep(1500);
  ok('한 명이 풀어도 판은 끝나지 않는다 (지우는 계속 풀 수 있고, 중계에는 여전히 시간만)', await padOn(H) && (await V.$$('.box .t')).length === 0 && /남은 시간/.test(await txt(V, '.curtain p')));
  await type(H, secH);
  const mm = await until(M, '#msg', /우승/), hm = await until(H, '#msg', /우승/);
  ok('둘 다 2번 만에 풀었으면 시간이 짧은 민서가 우승', /^우승! 2번 만에 · \d+\.\d초$/.test(mm) && /^민서 우승 · 2번 · \d+\.\d초$/.test(hm), mm + ' / ' + hm);
  ok('진 사람 화면에 자기 순위가 나온다', /나는 2위 \(2번 · \d+\.\d초\)/.test(await txt(H, '#who')), (await txt(H, '#who')).replace(/정답 [^ ]+/, '정답 …'));
  const vw = await until(V, '#who', /민서 우승!/);
  await V.waitForFunction(() => document.querySelectorAll('.wsteps .row').length === 2, { timeout: 20000 });
  const steps = await rowsOf(V, '.wsteps');
  const wantSteps = [wrong, secH].map(g => [...g].map((ch, i) => ch + score(g, secH)[i]).join(' '));
  ok('중계 화면: 우승자가 정해지면 풀이 단계가 채점 색과 함께 나온다', steps.join(' | ') === wantSteps.join(' | '), steps.join(' | '));
  ok('중계 화면: 우승자의 횟수·시간·정답과 2위가 나온다', /^민서 우승!2번 만에 · \d+\.\d초 · 정답 /.test(vw) && vw.endsWith(secH) && /2위 지우 · 2번 · \d+\.\d초/.test(await txt(V, '.box .pl')), (await txt(V, '.box .pl')));
  await shot(M, '7-빨리풀기-선수-우승'); await shot(H, '7-빨리풀기-방장-2위'); await shot(V, '7-빨리풀기-중계-결과');

  // 12. 횟수가 적은 사람이 우승 (민서 2번·먼저, 지우 1번·나중) / 도중 참가자 / 새로고침
  await click(H, '[data-act="rcnext"]');
  await until(H, '#who', /적은 횟수로/); await until(M, '#who', /적은 횟수로/); await until(V, '.curtain p', /남은 시간/);
  const sec2 = await M.evaluate(() => window.__secret);
  ok('방장이 "다음 문제"를 누르면 모두 새 문제로 넘어간다', (await rowsOf(M, '#board')).length === 0 && (await inputRow(M)) === '_ _ _ _ _ _' && (await V.$$('.box .t')).length === 0, '(검사용: ' + sec2 + ')');
  const Late = await mk('늦은이', phone); await Late.goto(base + '#g-' + rc);
  await until(Late, '.curtain p', /지금 문제가 진행 중/);
  ok('문제 도중에 들어온 사람은 다음 문제부터 참여한다', !(await padOn(Late)));
  await type(M, wrongOf(sec2) || cands.find(g => g !== sec2));
  await M.reload();
  await until(M, '#who', /적은 횟수로/);
  ok('선수가 새로고침해도 푼 줄과 시간이 이어진다', (await rowsOf(M, '#board')).length === 1 && /1\/6번/.test(await txt(M, '#who')));
  await type(M, sec2);
  await until(M, '#who', /풀었어요! 2번/);
  await sleep(1000);
  await type(H, sec2);
  await until(H, '#msg', /^우승! 1번 만에/); await until(M, '#msg', /^지우 우승 · 1번/); await until(V, '#who', /지우 우승!1번 만에/);
  ok('늦게 풀었어도 횟수가 적은 지우(1번)가 민서(2번)를 이긴다 (세 화면 일치)', /2위 민서 · 2번/.test(await txt(V, '.box .pl')), await txt(V, '.box .pl'));

  // 13. 제한 시간이 끝나면 판이 끝난다 (검사에서는 제한 시간을 5초로 줄인다)
  for (const p of [H, M, V, Late]) await p.evaluate(() => { window.__ssdLimitMs = 5000; });
  await click(H, '[data-act="rcnext"]');
  await until(Late, '#who', /적은 횟수로/);
  ok('늦게 온 사람도 다음 문제부터 함께 푼다', await padOn(Late));
  const sec3 = await H.evaluate(() => window.__secret);
  await until(H, '#msg', /아무도 못 맞혔어요/, 30000); await until(M, '#msg', /아무도 못 맞혔어요/, 30000);
  ok('제한 시간이 끝나면 더 입력할 수 없고 판이 끝난다', !(await padOn(H)) && !(await padOn(M)) && !(await padOn(Late)));
  ok('아무도 못 풀면 중계 화면에 정답만 나온다', (await until(V, '.curtain p', /아무도 못 맞혔어요/, 30000)) && (await txt(V, '.box .code')) === sec3);

  ok('브라우저 오류가 없다', errs.length === 0, errs.join(' | '));
  await br.close(); if (srv) srv.close();
  const fail = results.filter(r => !r.pass).length;
  console.log(`\n결과: ${results.length - fail}/${results.length} 통과` + (fail ? `, ${fail} 실패` : ''));
  process.exit(fail ? 1 : 0);
})().catch(async e => {
  console.error('\n중단: ' + e.message);
  // 멈춘 순간 각 화면이 무엇을 보여 주고 있었는지 남긴다
  for (const [name, pg] of pages) {
    const st = await pg.evaluate(() => ({ who: document.getElementById('who').textContent, board: document.getElementById('board').innerText.replace(/\n+/g, ' / ').slice(0, 160), msg: document.getElementById('msg').textContent })).catch(() => null);
    if (st) console.error('  [' + name + '] ' + JSON.stringify(st));
  }
  process.exit(1);
});
