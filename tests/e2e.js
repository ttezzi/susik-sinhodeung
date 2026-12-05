/* 자동 검증: 처음 화면·규칙, 2명 게임방 + 관전 화면, 3명 이상 게임방(컴퓨터 딜러) + 관전 화면.
   사용: npm test            (이 폴더를 임시 서버로 띄워 검사)
         npm test -- <주소>  (올라가 있는 주소를 검사)
   브라우저를 선수·관전별로 따로 띄워 실제로 한 판씩 진행하고,
   단계마다 기대한 화면이 맞는지 확인한다. 캡처는 만들지 않는다. */
const puppeteer = require('puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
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
  const mk = async (name, vp) => {
    const ctx = await br.createBrowserContext(); const pg = await ctx.newPage();
    await pg.setViewport(vp); pg.on('pageerror', e => errs.push(name + ': ' + e.message));
    pages.push([name, pg]); pg.on('close', () => { const i = pages.findIndex(x => x[1] === pg); if (i >= 0) pages.splice(i, 1); });
    // 빨리풀기에서 컴퓨터가 낸 수식을 검사 스크립트가 알 수 있게 받아 둔다(일반 사용자는 이 함수가 없다)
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
  const score = (g, s) => { const r = Array(g.length).fill('r'), c = {}; for (let i = 0; i < g.length; i++) { if (g[i] === s[i]) r[i] = 'g'; else c[s[i]] = (c[s[i]] || 0) + 1; } for (let i = 0; i < g.length; i++) if (r[i] !== 'g' && c[g[i]] > 0) { r[i] = 'y'; c[g[i]]--; } return r; };
  const shown = (pg, sel) => pg.$eval(sel, e => e.getClientRects().length > 0).catch(() => false);
  const hasCls = (pg, c) => pg.evaluate(c => document.body.classList.contains(c), c);
  // 입장 전 이름 정하기 화면에서 이름을 넣고 입장한다
  // 게임방 화면에서 이름을 넣고 방을 만든다 / 방 코드로 들어간다 / 관전한다
  const setVal = (pg, sel, v) => pg.$eval(sel, (e, v) => { e.value = v; }, v);
  const mkRoom = async (pg, name, lim) => { await pg.waitForSelector('#codeIn', { timeout: 20000 }); await setVal(pg, '#nameIn', name); if (lim) await click(pg, `#selLim [data-sel="${lim}"]`); await click(pg, '[data-act="mkroom"]'); };
  const joinRoom = async (pg, name, code) => { await pg.waitForSelector('#codeIn', { timeout: 20000 }); await setVal(pg, '#nameIn', name); await setVal(pg, '#codeIn', code); await click(pg, '[data-act="joinroom"]'); };
  const watchRoom = async (pg, code) => { await pg.waitForSelector('#codeIn', { timeout: 20000 }); await setVal(pg, '#codeIn', code); await click(pg, '[data-act="watchroom"]'); };
  const gaugeOf = pg => pg.$eval('.gauge i', e => parseFloat(e.style.width)).catch(() => -1);
  const enter = async (pg, name) => {
    await pg.waitForSelector('#nameIn', { timeout: 20000 });
    await pg.$eval('#nameIn', (e, v) => { e.value = v; }, name);
    await click(pg, '[data-act="enter"]');
  };

  console.log('\n[처음 화면 · 혼자하기 · 규칙]');
  const S = await mk('혼자', phone); await S.goto(base);
  ok('처음 화면에 세 가지 선택이 나오고 게임판·설정은 숨겨져 있다', (await S.$$eval('#home .card b', bs => bs.map(b => b.textContent).join('|'))) === '혼자하기|2명 게임방|3명 이상 게임방' && (await S.$$eval('#home .card', cs => cs.every(c => c.getClientRects().length > 0 && c.offsetHeight > 40))) && !(await shown(S, '.box')) && !(await shown(S, '.set')));

  await click(S, '.card[data-mode="solo"]');
  ok('혼자하기를 고르면 칸수·레벨 설정과 "게임 시작" 버튼이 나오고, 아직 입력은 할 수 없다', await shown(S, '#lenChips') && await shown(S, '#lvChips') && /게임 시작/.test(await txt(S, '[data-act="sstart"]')) && !(await padOn(S)) && !(await shown(S, '#home')));
  await click(S, '#lenChips [data-len="5"]'); await click(S, '#lenChips [data-len="6"]'); await click(S, '#lvChips [data-lv="2"]'); await click(S, '#lvChips [data-lv="1"]');
  ok('칸수·레벨을 바꿔도 "게임 시작"을 누르기 전에는 시작되지 않는다', !!(await S.$('[data-act="sstart"]')) && (await S.$$('#board .t')).length === 0);

  await click(S, '[data-act="sstart"]');
  ok('"게임 시작"을 누르면 시작되고, 칸수·레벨과 "새 게임" 버튼이 사라진다 ("처음으로"만 남음)', (await S.$$('#board [data-cell]')).length === 6 && await padOn(S) && !(await shown(S, '.set')) && !(await shown(S, '#newBtn')) && await shown(S, '#homeBtn'));
  await type(S, '12=7+5');
  ok('"12=7+5"처럼 = 왼쪽이 숫자인 식도 낼 수 있다', (await rowsOf(S, '#board')).length === 1 && !/bad/.test(await S.$eval('#msg', e => e.className)));
  await type(S, '8+4=13');
  ok('추측은 식이 성립하지 않아도(8+4=13) 채점된다', (await rowsOf(S, '#board')).length === 2 && !/bad/.test(await S.$eval('#msg', e => e.className)), (await rowsOf(S, '#board'))[1]);
  await type(S, '1+2+3+');
  ok('추측은 식 모양이 아니어도(1+2+3+) 칸만 채우면 채점된다', (await rowsOf(S, '#board')).length === 3);
  await click(S, '#homeBtn');
  await S.waitForFunction(() => document.body.classList.contains('home'), { timeout: 5000 }).catch(() => {});
  ok('"처음으로"를 누르면 처음 화면으로 돌아간다', await hasCls(S, 'home') && await shown(S, '#home'));
  // 내가 정하는 수식에는 규칙이 그대로 적용된다 (한 기기로 둘이 하기에서 확인)
  await click(S, '.card[data-mode="online"]');
  await S.waitForSelector('#codeIn', { timeout: 20000 });
  ok('2명 게임방을 고르면 이름·단계별 시간·게임방 만들기와, 방 코드로 입장·관전하기가 나온다', /2명 게임방/.test(await txt(S, '.curtain .invite')) && await shown(S, '#nameIn') && (await S.$$eval('#selLim .chip', cs => cs.map(c => c.textContent).join(' '))) === '3분 4분 5분' && /게임방 만들기/.test(await txt(S, '[data-act="mkroom"]')) && /게임방 입장/.test(await txt(S, '[data-act="joinroom"]')) && /관전하기/.test(await txt(S, '[data-act="watchroom"]')));

  await click(S, '[data-act="mkroom"]');
  ok('이름을 비워 두면 게임방을 만들 수 없다', /이름을 적어 주세요/.test(await txt(S, '#msg')) && await shown(S, '#nameIn'));
  await click(S, '[data-act="watchroom"]');
  ok('방 코드를 비워 두면 입장도 관전도 할 수 없다', /방 코드 4자리/.test(await txt(S, '#msg')) && await shown(S, '#codeIn'));
  await mkRoom(S, '혼자');
  await until(S, '.curtain small', /친구가 QR을 찍고/);
  await click(S, '[data-act="tolocal"]');
  await until(S, '#who', /수식을 몰래 정하세요/);
  await click(S, '#lenChips [data-len="7"]');
  await type(S, '1+2=3+0');
  ok('내가 정하는 수식은 양쪽 모두 수식(1+2=3+0)이면 안 된다', /수식은 = 의 한쪽에만/.test(await txt(S, '#msg')) && /몰래 정하세요/.test(await txt(S, '#who')), await txt(S, '#msg'));
  await type(S, '1+2+3=5');
  ok('내가 정하는 수식은 계산이 틀리면(1+2+3=5) 안 된다', /계산이 맞지 않아요/.test(await txt(S, '#msg')));
  await type(S, '1234=56');
  ok('내가 정하는 수식에 연산 기호가 없으면(1234=56) 안 된다', /연산 기호가 하나는/.test(await txt(S, '#msg')));
  await S.close();

  console.log('\n[2명 게임방]');
  // 1. 이름 → 초대 → 둘 다 입장 → 설정 → 관전 화면에서 시작
  const A = await mk('가람', phone); await A.goto(base);
  await click(A, '.card[data-mode="online"]');
  await mkRoom(A, '가람', 4);
  const code = await until(A, '.code', /^[a-z0-9]{4}$/);
  ok('방장 화면에 방 코드와 QR이 나온다', await A.$eval('.qr img', e => e.src.startsWith('data:image')).catch(() => false), '방 ' + code);
  await until(A, '.curtain small', /친구가 QR을 찍고/);
  ok('초대 화면에 "수식신호등에서 당신을 초대합니다"가 나오고, 초대 전에는 설정이 숨겨져 있다', /수식신호등에서\s*당신을 초대합니다/.test(await txt(A, '.curtain .invite')) && !(await shown(A, '.set')));

  const W = await mk('중계', tv); await W.goto(base + '#w-' + code);
  await until(W, '.curtain p', /선수가 들어오기를 기다리는 중/);
  ok('관전 화면: 한 명만 있으면 기다리는 화면이고 시작 버튼이 없다', /가람 \(방장\)/.test(await txt(W, '.pl')) && !(await W.$('[data-act="wstart"]')));
  const B = await mk('나래', phone); await B.goto(base + '#r-' + code);
  ok('초대 링크로 들어온 사람도 입장하기 전에 이름부터 정한다', await B.waitForSelector('#nameIn', { timeout: 20000 }).then(() => true).catch(() => false));
  await sleep(1500);
  ok('이름을 정하기 전에는 아직 입장한 것이 아니다 (방장은 계속 초대 화면)', /당신을 초대합니다/.test(await txt(A, '.curtain .invite')));
  await enter(B, '나래');
  await until(A, '.curtain p', /두 사람이 모두 입장했어요/); await until(B, '.curtain p', /두 사람이 모두 입장했어요/); await until(W, '.curtain p', /두 사람이 모두 입장했어요/);
  ok('둘 다 입장하면 서로의 이름이 보인다 (방장·참가자·중계)', /가람 \(방장\)나래/.test(await txt(A, '.pl')) && /나래가람 \(방장\)/.test(await txt(B, '.pl')) && /가람 \(방장\)나래/.test(await txt(W, '.pl')));
  ok('둘 다 입장한 뒤에야 방장에게 칸수·레벨·시간 설정이 나온다 (참가자는 설명만)', await shown(A, '#lenChips') && await shown(A, '#limChips') && !(await shown(B, '#lenChips')) && await shown(B, '#lvDesc'));
  ok('방을 만들 때 고른 단계별 시간(4분)이 참가자와 관전 화면에 전해진다', (await A.$eval('#limChips .chip.on', e => e.textContent)) === '4분' && /단계마다 4분/.test(await until(B, '#lvDesc', /단계마다/)), await txt(B, '#lvDesc'));
  ok('아직 시작 전이라 아무도 입력할 수 없다', !(await padOn(A)) && !(await padOn(B)));

  await click(W, '[data-act="wstart"]');
  await until(A, '#who', /내 수식을 정하세요/); await until(B, '#who', /내 수식을 정하세요/);
  ok('관전 화면에서 시작을 누르면 두 선수가 동시에 시작한다', await padOn(A) && await padOn(B));
  ok('게임이 시작되면 위의 칸수·레벨 설정이 사라진다 (방장·참가자)', !(await shown(A, '.set')) && !(await shown(B, '.set')));
  await until(W, '#who', /수식을 정하는 중/);
  ok('관전 화면에는 입력 키패드가 없다', await W.$eval('#pad', e => getComputedStyle(e).display === 'none'));
  const c1 = [await txt(A, '#dTime'), await txt(B, '#dTime'), await txt(W, '#dTime')];
  await sleep(2300);
  const c2 = [await txt(A, '#dTime'), await txt(B, '#dTime'), await txt(W, '#dTime')];
  const g1 = [await gaugeOf(A), await gaugeOf(B)];
  ok('남은 시간이 게이지로 보이고 줄어든다 (선수 화면)', g1.every(x => x > 90 && x < 100), g1.map(x => x.toFixed(1) + '%').join(' '));
  ok('시작하면 선수·관전 화면 모두에 시간이 나오고 흐른다', c1.every(x => /^00:0\d$/.test(x)) && c2.every((x, i) => /^00:0\d$/.test(x) && x > c1[i]), c1.join(' ') + ' → ' + c2.join(' '));

  // 2. 수식 정하기 (가람: 7+5=12, 나래: 9+3=12)
  await type(A, '7+5=13');
  ok('내 수식은 계산이 틀리면(7+5=13) 정할 수 없다', /계산이 맞지 않아요/.test(await txt(A, '#msg')) && /내 수식을 정하세요/.test(await txt(A, '#who')));
  await type(A, '7+5=12');
  await until(A, '#who', /나래 님이 수식을 정하는 중/);
  await type(B, '9+3=12');
  await until(A, '#who', /내 차례/); await until(B, '#who', /가람 님 차례/); await until(W, '#who', /^가람 님 차례/);
  ok('수식을 정하면 방장 차례로 시작한다 (세 화면 일치)', true);
  ok('차례가 아닌 나래는 입력할 수 없다', !(await padOn(B)));
  ok('관전 화면에 비밀 수식이 보이지 않는다', !/7\+5=12|9\+3=12/.test(await W.$eval('body', e => e.innerText)));

  // 3. 1회차: 둘 다 오답
  await type(A, '8+4=12');
  await until(B, '#who', /내 차례/); await until(W, '#who', /^나래 님 차례/);
  await sleep(1500);
  ok('먼저 낸 사람의 결과는 두 번째 사람이 마칠 때까지 열리지 않는다 (색 없음, 안내 표시)', (await rowsOf(A, '#board')).length === 0 && (await A.$$eval('#row0 .t', ts => ts.map(x => x.textContent).join(''))) === '8+4=12' && /결과가 열려요/.test(await txt(A, '#msg')));
  ok('관전 화면에서도 아직 열리지 않은 단계는 숫자와 색이 가려져 있다', (await rowsOf(W, '.box')).length === 0 && !/8\+4=12/.test((await W.$eval('.box', e => e.textContent)).replace(/\s/g, '')));
  await type(B, '5+7=12');
  await until(A, '#who', /내 차례/);
  await A.waitForFunction(() => document.querySelectorAll('#row0 .t.g,#row0 .t.y,#row0 .t.r').length === 6, { timeout: 20000 });
  ok('두 번째 사람이 마치면 두 사람의 결과가 함께 열린다', /^$/.test(await until(A, '#msg', /^$/).catch(() => 'x')));
  const a1 = (await rowsOf(A, '#board'))[0];
  ok('가람의 1회 추측 8+4=12 채점이 정답 9+3=12 기준으로 맞다', a1 === '8r +g 4r =g 1g 2g', a1);
  await B.waitForFunction(() => document.querySelectorAll('#row0 .t.g,#row0 .t.y,#row0 .t.r').length === 6, { timeout: 20000 });
  const b1 = (await rowsOf(B, '#board'))[0];
  ok('나래의 1회 추측 5+7=12 채점이 정답 7+5=12 기준으로 맞다 (자리 다른 숫자는 노랑)', b1 === '5y +g 7y =g 1g 2g', b1);
  const aPre = await inputRow(A);
  ok('다음 줄에 초록 칸(+ = 1 2)이 자동으로 들어가 있다', aPre === '_ +* _ =* 1* 2*', aPre);
  await until(W, '#who', /^가람 님 차례/);
  await W.waitForFunction(() => document.querySelectorAll('.wp').length === 2 && [...document.querySelectorAll('.wp')].every(p => p.querySelectorAll('.t.g,.t.y,.t.r').length === 6), { timeout: 20000 });
  const wA = await rowsOf(W, '.wp:nth-child(1)'), wB = await rowsOf(W, '.wp:nth-child(2)');
  ok('관전 화면의 두 판이 선수 화면과 같고 이름이 붙어 있다', wA[0] === a1 && wB[0] === b1 && /가람 님의 추측/.test(await txt(W, '.wp:nth-child(1) .who')) && /나래 님의 추측/.test(await txt(W, '.wp:nth-child(2) .who')), 'A: ' + wA[0] + ' / B: ' + wB[0]);

  // 4. 2회차 진행 중
  await tap(A, '6'); await tap(A, '6');
  const aTyped = await inputRow(A);
  ok('숫자만 누르면 빈칸에만 들어가 식이 완성된다 (6, 6 → 6+6=12)', aTyped === '6 +* 6 =* 1* 2*', aTyped);
  await tap(A, 'ok');
  await until(B, '#who', /내 차례/); await until(W, '#who', /^나래 님 차례/);
  await sleep(1200);
  ok('2회차도 두 번째 사람이 마치기 전에는 관전 화면에 1회차까지만 열려 있다', (await rowsOf(W, '.wp:nth-child(1)')).length === 1 && (await rowsOf(W, '.wp:nth-child(2)')).length === 1);
  // 게임 중에 제3자가 참여 링크를 열어도 끼어들 수 없다
  const X = await mk('제3자', phone); await X.goto(base + '#r-' + code);
  await enter(X, '훈수');
  const xs = await until(X, '.curtain p', /이미 두 사람이 게임 중/).catch(() => '');
  await sleep(1500);
  ok('게임 중 참여 링크로 들어온 제3자는 "이미 두 사람이 게임 중" 안내를 본다', !!xs);
  ok('제3자가 들어와도 선수·관전 화면이 그대로다', /나래 님 차례/.test(await txt(A, '#who')) && /내 차례/.test(await txt(B, '#who')) && /^나래 님 차례/.test(await txt(W, '#who')) && (await rowsOf(W, '.wp:nth-child(1)')).length === 1);
  await click(X, '[data-act="towatch"]');
  const xw = await until(X, '#who', /차례/).catch(() => '');
  ok('제3자는 버튼으로 관전 화면에 들어갈 수 있다', /^나래 님 차례/.test(xw) && /#w-/.test(X.url()), JSON.stringify(xw || await txt(X, '#board')).slice(0, 120) + ' ' + X.url().split('/').pop());
  await X.close();
  // 전화가 온 상황 흉내: 나래 화면을 20초 동안 완전히 멈춘다(그동안 아무 신호도 못 보낸다)
  const call = B.evaluate(() => { const t = Date.now(); while (Date.now() - t < 20000); });
  const awayA = await until(A, '#info', /상대 연결이 끊겼어요/, 30000).catch(() => '');
  ok('상대가 끊겨도 내 화면은 게임판을 그대로 두고 "연결이 끊겼어요"만 알린다', !!awayA && /나래 님 차례/.test(await txt(A, '#who')) && (await rowsOf(A, '#board')).length === 1 && (await A.$$('#row1 .t.f')).length === 6);
  ok('관전 화면도 판을 유지하고 "연결 끊김"을 표시한다', /나래 님 연결 끊김/.test(await until(W, '#who', /연결 끊김/, 10000).catch(() => '')) && (await rowsOf(W, '.wp:nth-child(1)')).length === 1);
  await call;
  await until(A, '#info', /^(?!.*끊겼어요)/, 30000);
  ok('돌아오면 자동으로 다시 연결된다', /내 차례/.test(await txt(B, '#who')) && await padOn(B));
  await tap(B, '9');
  ok('게임 중에는 "새 게임" 버튼이 보이지 않는다', !(await shown(A, '#newBtn')) && !(await shown(B, '#newBtn')));

  await type(B, '1+1=12');
  await until(A, '#who', /내 차례/);
  await B.waitForFunction(() => document.querySelectorAll('#row1 .t.g,#row1 .t.y,#row1 .t.r').length === 6, { timeout: 20000 });
  const b2 = (await rowsOf(B, '#board'))[1];
  ok('같은 숫자를 여러 번 넣으면 정답에 있는 개수만큼만 색이 켜진다 (정답 7+5=12에 1+1=12 → 남는 1은 빨강)', b2 === '1r +g 1r =g 1g 2g', b2);
  ok('관전 화면에 단계 게이지가 보인다', (await gaugeOf(W)) > 0);

  // 5. 3회차: 가람 정답 → 나래 마지막 기회 → 가람 승리
  await until(A, '#who', /내 차례/);
  await type(A, '9+3=12');
  await until(B, '#who', /내 차례/); await until(W, '#who', /^나래 님 차례/);
  await sleep(1200);
  ok('먼저 낸 사람이 정답을 맞혀도, 두 번째 사람이 마칠 때까지는 누구에게도 알려지지 않는다', !/맞혔|이겼|승리/.test((await txt(B, '#who')) + (await txt(B, '#msg')) + (await txt(W, '#who')) + (await txt(A, '#msg'))) && (await rowsOf(A, '#board')).length === 2);
  await type(B, '3+9=12');
  const am = await until(A, '#msg', /이겼|맞혔|무승부/), bm = await until(B, '#msg', /이겼|맞혔|무승부/);
  ok('승패 문구: 가람 "내가 이겼어요!", 나래 "상대가 먼저 맞혔어요"', am === '내가 이겼어요!' && bm === '상대가 먼저 맞혔어요', am + ' / ' + bm);
  await until(W, '#who', /^가람 님 승리!/);
  await until(A, '#who', /나래 님의 수식 9\+3=12/); await until(B, '#who', /가람 님의 수식 7\+5=12/);
  await until(W, '.wp:nth-child(1) .who', /수식 7\+5=12/); await until(W, '.wp:nth-child(2) .who', /수식 9\+3=12/);
  ok('게임이 끝나면 세 화면 모두에 두 수식이 공개된다', true);
  const e1 = await txt(W, '#dTime'); await sleep(1500); const e2 = await txt(W, '#dTime');
  ok('게임이 끝나면 시계가 멈춘다', e1 === e2 && /^\d\d:\d\d$/.test(e1), e1);
  await W.waitForFunction(() => document.querySelectorAll('.wp:nth-child(2) .t.g,.wp:nth-child(2) .t.y,.wp:nth-child(2) .t.r').length === 18, { timeout: 20000 });

  // 6. 새로고침 / 재경기
  ok('판이 끝나면 방을 만든 선수에게만 "새 게임"이 나온다', await shown(A, '#newBtn') && !(await shown(B, '#newBtn')));
  await B.reload(); await until(B, '#who', /가람 님의 수식 7\+5=12/);
  ok('새로고침해도 이름을 다시 묻지 않고 결과 화면이 유지된다', (await rowsOf(B, '#board')).length === 3);
  await W.reload(); await until(W, '#who', /^가람 님 승리!/);
  ok('관전 화면을 새로고침해도 다시 이어진다', true);
  await click(A, '#newBtn');
  await until(B, '.curtain p', /두 사람이 모두 입장했어요/); await until(W, '.curtain p', /두 사람이 모두 입장했어요/);
  ok('새 게임을 누르면 모두 시작 전 화면으로 돌아가고 방장에게 설정이 다시 나온다', await shown(A, '#lenChips') && (await W.$$('.wgrid')).length === 0 && !!(await W.$('[data-act="wstart"]')));
  await click(A, '[data-act="dstart"]');
  await until(A, '#who', /내 수식을 정하세요/); await until(B, '#who', /내 수식을 정하세요/);
  ok('방장 화면의 시작 버튼으로도 동시에 시작한다', true);

  // 7. 재경기: 나래의 폰이 잠깐 멈춘 사이 가람이 또 새 게임을 시작해도 꼬이지 않는다
  await type(A, '11=2+9'); await type(B, '4+7=11');
  await until(A, '#who', /내 차례/);
  ok('"11=2+9"처럼 = 왼쪽이 숫자인 식도 내 수식으로 정할 수 있다', true);
  await type(A, '3+8=11');
  await until(B, '#who', /내 차례/); await type(B, '5+6=11');
  await until(A, '#who', /내 차례/);
  const frozen = B.evaluate(() => { const t = Date.now(); while (Date.now() - t < 7000); });   // 나래 화면 7초 멈춤
  await sleep(300);
  await click(A, '#newBtn');
  await until(A, '.curtain p', /두 사람이 모두 입장했어요/);
  await click(A, '[data-act="dstart"]');
  await until(A, '#who', /내 수식을 정하세요/); await type(A, '8+4=12');
  await sleep(2500);
  const leak = await rowsOf(W, '.box');
  ok('멈춘 상대의 지난 판 추측이 새 수식으로 채점되어 새지 않는다', leak.length === 0, leak.join(' | '));
  await frozen;
  await until(B, '#who', /내 수식을 정하세요/); await type(B, '6+6=12');
  await until(A, '#who', /내 차례/); await until(B, '#who', /가람 님 차례/); await until(W, '#who', /^가람 님 차례/);
  ok('상대가 깨어난 뒤 새 판이 방장 차례로 정상 시작된다 (세 화면 일치)', await padOn(A) && !(await padOn(B)));
  ok('새 판의 첫 줄은 비어 있다 (지난 판 초록이 넘어오지 않는다)', (await inputRow(A)) === '_ _ _ _ _ _');
  await type(A, '6+6=12');
  await until(B, '#who', /내 차례/); await type(B, '8+4=12');
  await until(W, '#who', /^둘 다 정답! 무승부/);
  ok('같은 차례에 둘 다 맞히면 무승부', /무승부/.test(await until(A, '#msg', /무승부|이겼|맞혔/)) && /무승부/.test(await until(B, '#msg', /무승부|이겼|맞혔/)));
  for (const p of [A, B, W]) await p.close();

  console.log('\n[3명 이상 게임방 · 컴퓨터가 딜러]');
  // 8. 이름 → 초대 → 설정
  const H = await mk('지우', phone); await H.goto(base);
  await click(H, '.card[data-mode="race"]');
  ok('3명 이상 게임방도 이름과 단계별 시간을 정해 방을 만든다', await H.waitForSelector('#codeIn', { timeout: 20000 }).then(() => true).catch(() => false) && /3명 이상 게임방/.test(await txt(H, '.curtain .invite')));
  await mkRoom(H, '지우');
  const rc = await until(H, '.code', /^[a-z0-9]{4}$/);
  await until(H, '.curtain', /2명 이상 모이면/);
  ok('혼자서는 시작할 수 없고, 초대 전에는 설정이 숨겨져 있다', await H.$eval('[data-act="rcstart"]', b => b.disabled) && !(await shown(H, '.set')) && /수식신호등에서\s*당신을 초대합니다/.test(await txt(H, '.curtain .invite')) && /지우 \(방장\)/.test(await txt(H, '.pl')), '방 ' + rc);
  const V = await mk('중계2', tv); await V.goto(base + '#v-' + rc);
  await until(V, '.curtain p', /선수를 모으는 중/);
  ok('관전 화면: 1명일 때는 시작 버튼이 없다', !(await V.$('[data-act="rcreq"]')));
  const M = await mk('민서', phone); await M.goto(base + '#g-' + rc);
  await enter(M, '민서');
  await until(M, '.curtain', /시작을 누르면/);
  await until(H, '.pl', /민서/); await until(V, '.pl', /민서/);
  ok('참가자 이름이 방장·관전 화면에 보인다', /지우 \(방장\)/.test(await txt(V, '.pl')) && /^2명$/.test(await txt(V, '.bigt')));
  ok('2명이 모이면 방장에게 칸수·레벨·시간 설정이 나온다 (참가자는 설명만)', await shown(H, '#lenChips') && await shown(H, '#limChips') && !(await shown(M, '#limChips')) && await shown(M, '#lvDesc'));
  ok('단계별 시간은 3~5분 중에서 고른다', (await H.$$eval('#limChips .chip', cs => cs.map(c => c.textContent).join(' '))) === '3분 4분 5분');
  await click(H, '#limChips [data-lim="4"]');
  await until(M, '#lvDesc', /단계마다 4분/); await until(V, '.curtain', /단계마다 4분/);
  ok('방장이 고른 단계별 시간이 참가자와 관전 화면에 전해진다', true);

  // 9. 관전 화면에서 시작 → 3초 준비 → 같은 수식, 중계에는 남은 시간만
  await click(V, '[data-act="rcreq"]');
  await until(V, '.curtain p', /곧 시작해요|진행 시간/);
  await until(H, '#who', /적은 횟수로/); await until(M, '#who', /적은 횟수로/);
  ok('관전 화면에서 시작을 누르면 모두 동시에 시작한다', await padOn(H) && await padOn(M));
  ok('게임이 시작되면 위의 설정이 사라진다 (방장·참가자)', !(await shown(H, '.set')) && !(await shown(M, '.set')));
  const secH = await H.evaluate(() => window.__secret), secM = await M.evaluate(() => window.__secret);
  ok('두 선수가 받은 수식이 같고 6칸짜리 식이다', secH && secH === secM && secH.length === 6, '(검사용으로만 확인: ' + secH + ')');
  await until(V, '.curtain p', /진행 시간/);
  const vBody = await V.$eval('.box', e => e.innerText);
  const t1 = await txt(V, '#rcTime');
  ok('관전 화면에는 시간과 게이지만 보인다 (칸·수식 없음)', (await V.$$('.box .t')).length === 0 && /^00:0\d\.\d$/.test(t1) && (await gaugeOf(V)) > 90 && !vBody.includes(secH), t1);
  const sg1 = await gaugeOf(M); await sleep(1500); const sg2 = await gaugeOf(M);
  ok('선수 화면에 이번 단계의 남은 시간이 게이지로 보이고 줄어든다', sg1 > 90 && sg2 < sg1, sg1.toFixed(1) + '% → ' + sg2.toFixed(1) + '%');

  // 10. 관전 화면에서 시간 멈춤 / 다시 시작
  await click(V, '[data-act="rcpause"]');
  await until(M, '.curtain p', /잠시 멈췄어요/); await until(H, '.curtain p', /잠시 멈췄어요/);
  const p1 = await txt(V, '#rcTime'); await sleep(1500); const p2 = await txt(V, '#rcTime');
  ok('관전 화면에서 시간을 멈추면 시계가 서고, 선수는 문제를 볼 수도 입력할 수도 없다', p1 === p2 && !(await padOn(M)) && !(await padOn(H)) && (await M.$$('#board .t')).length === 0, p1 + ' = ' + p2);

  await click(V, '[data-act="rcpause"]');
  await until(M, '#who', /적은 횟수로/);
  await sleep(1200); const p3 = await txt(V, '#rcTime');
  ok('다시 시작하면 멈췄던 시각에서 이어서 흐른다', p3 > p2 && p3 < '00:15', p2 + ' → ' + p3);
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

  await type(M, secH);
  await until(M, '#who', /풀었어요! 2번/);
  await sleep(1500);
  ok('한 명이 풀어도 판은 끝나지 않는다 (지우는 계속 풀 수 있고, 중계에는 여전히 시간만)', await padOn(H) && (await V.$$('.box .t')).length === 0 && /진행 시간/.test(await txt(V, '.curtain p')));
  await type(H, secH);
  const mm = await until(M, '#msg', /우승/), hm = await until(H, '#msg', /우승/);
  ok('둘 다 2번 만에 풀었으면 시간이 짧은 민서가 우승', /^우승! 2번 만에 · \d+\.\d초$/.test(mm) && /^민서 우승 · 2번 · \d+\.\d초$/.test(hm), mm + ' / ' + hm);
  ok('진 사람 화면에 자기 순위가 나온다', /나는 2위 \(2번 · \d+\.\d초\)/.test(await txt(H, '#who')), (await txt(H, '#who')).replace(/정답 [^ ]+/, '정답 …'));
  const vw = await until(V, '#who', /민서 우승!/);
  await V.waitForFunction(() => document.querySelectorAll('.wsteps .row').length === 2, { timeout: 20000 });
  const steps = await rowsOf(V, '.wsteps');
  const wantSteps = [wrong, secH].map(g => [...g].map((ch, i) => ch + score(g, secH)[i]).join(' '));
  ok('관전 화면: 우승자가 정해지면 풀이 단계가 채점 색과 함께 나온다', steps.join(' | ') === wantSteps.join(' | '), steps.join(' | '));
  ok('관전 화면: 우승자의 횟수·시간·정답과 2위가 나온다', /^민서 우승!2번 만에 · \d+\.\d초 · 정답 /.test(vw) && vw.endsWith(secH) && /2위 지우 · 2번 · \d+\.\d초/.test(await txt(V, '.box .pl')), (await txt(V, '.box .pl')));

  // 12. 횟수가 적은 사람이 우승 (민서 2번·먼저, 지우 1번·나중) / 도중 참가자 / 새로고침
  await click(H, '[data-act="rcnext"]');
  await until(H, '#who', /적은 횟수로/); await until(M, '#who', /적은 횟수로/); await until(V, '.curtain p', /진행 시간/);
  const sec2 = await M.evaluate(() => window.__secret);
  ok('방장이 "다음 문제"를 누르면 모두 새 문제로 넘어간다', (await rowsOf(M, '#board')).length === 0 && (await inputRow(M)) === '_ _ _ _ _ _' && (await V.$$('.box .t')).length === 0, '(검사용: ' + sec2 + ')');
  const Late = await mk('늦은이', phone); await Late.goto(base + '#g-' + rc);
  await enter(Late, '늦은이');
  await until(Late, '.curtain p', /지금 문제가 진행 중/);
  ok('문제 도중에 들어온 사람은 다음 문제부터 참여한다', !(await padOn(Late)));
  await type(M, wrongOf(sec2) || cands.find(g => g !== sec2));
  await M.reload();
  await until(M, '#who', /적은 횟수로/);
  ok('새로고침해도 이름을 다시 묻지 않고 푼 줄과 시간이 이어진다', (await rowsOf(M, '#board')).length === 1 && /1\/6번/.test(await txt(M, '#who')) && /민서/.test(await txt(M, '#info')));
  await type(M, sec2);
  await until(M, '#who', /풀었어요! 2번/);
  await sleep(1000);
  await type(H, sec2);
  await until(H, '#msg', /^우승! 1번 만에/); await until(M, '#msg', /^지우 우승 · 1번/); await until(V, '#who', /지우 우승!1번 만에/);
  ok('늦게 풀었어도 횟수가 적은 지우(1번)가 민서(2번)를 이긴다 (세 화면 일치)', /2위 민서 · 2번/.test(await txt(V, '.box .pl')), await txt(V, '.box .pl'));

  // 13. 단계 시간이 끝나면 그 단계를 넘긴다 (검사에서는 단계 시간을 4초로 줄인다)
  for (const p of [H, M, V, Late]) await p.evaluate(() => { window.__ssdLimitMs = 4000; });
  await click(V, '[data-act="rcreq"]');
  await until(Late, '#who', /적은 횟수로/);
  ok('관전 화면의 "다음 문제"로도 다음 판이 시작되고, 늦게 온 사람도 함께 푼다', await padOn(Late) && await padOn(H));
  const sec3 = await H.evaluate(() => window.__secret);
  await until(H, '#msg', /이번 단계를 넘겼어요/, 20000);
  const skip1 = await rowsOf(H, '#board');
  ok('단계 시간이 끝나면 그 단계는 빈 줄(?)로 넘어가고 다음 단계를 풀 수 있다', skip1.length >= 1 && skip1[0] === '?r ?r ?r ?r ?r ?r' && await padOn(H), skip1[0]);
  await until(H, '#msg', /아무도 못 맞혔어요/, 60000); await until(M, '#msg', /아무도 못 맞혔어요/, 60000);
  ok('여섯 단계를 모두 넘기면 더 입력할 수 없고 판이 끝난다', !(await padOn(H)) && !(await padOn(M)) && !(await padOn(Late)) && (await rowsOf(H, '#board')).length === 6);
  ok('아무도 못 풀면 관전 화면에 정답만 나온다', (await until(V, '.curtain p', /아무도 못 맞혔어요/, 30000)) && (await txt(V, '.box .code')) === sec3);
  for (const p of [H, M, V, Late]) await p.close();

  console.log('\n[방 코드로 입장·관전 / 단계 시간]');
  // 14. 2명 게임방: 한 사람이 만들고, 다른 사람은 방 코드로 입장, 관전도 방 코드로
  const X1 = await mk('하나', phone); await X1.goto(base);
  await click(X1, '.card[data-mode="online"]'); await mkRoom(X1, '하나', 3);
  const xc = await until(X1, '.code', /^[a-z0-9]{4}$/);
  const X2 = await mk('두리', phone); await X2.goto(base);
  await click(X2, '.card[data-mode="online"]'); await joinRoom(X2, '두리', xc.toUpperCase());
  await until(X1, '.curtain p', /두 사람이 모두 입장했어요/); await until(X2, '.curtain p', /두 사람이 모두 입장했어요/);
  ok('방 코드를 넣어(대문자로 넣어도) 게임방에 입장할 수 있다', /하나 \(방장\)두리/.test(await txt(X1, '.pl')), '방 ' + xc);
  const X3 = await mk('관전', tv); await X3.goto(base);
  await click(X3, '.card[data-mode="online"]'); await watchRoom(X3, xc);
  await until(X3, '.curtain p', /두 사람이 모두 입장했어요/);
  ok('방 코드를 넣어 이름 없이 관전할 수 있다', /관전 화면/.test(await txt(X3, '#info')) && !(await shown(X3, '#pad')) && /#w-/.test(X3.url()));
  for (const p of [X1, X2, X3]) await p.evaluate(() => { window.__ssdLimitMs = 4000; });
  await click(X1, '[data-act="dstart"]');
  await until(X1, '#who', /내 수식을 정하세요/);
  await until(X1, '#who', /내 차례/, 30000); await until(X2, '#who', /하나 님 차례/, 30000);
  ok('수식을 정하는 시간이 끝나면 컴퓨터가 수식을 정해 주고 게임이 이어진다', await padOn(X1) && !(await padOn(X2)));
  await until(X2, '#who', /내 차례/, 30000);
  await X1.waitForFunction(() => document.querySelectorAll('#row0 .t.r').length === 6, { timeout: 30000 });
  const pass1 = (await rowsOf(X1, '#board'))[0];
  ok('추측 시간이 끝나면 그 차례는 빈 줄(?)로 넘어가고 상대 차례가 된다', pass1 === '?r ?r ?r ?r ?r ?r' && /시간이 끝나 이번 차례를 넘겼어요|^$/.test(await txt(X1, '#msg')), pass1);
  await X3.waitForFunction(() => document.querySelectorAll('.wp:nth-child(1) .t.r').length >= 6, { timeout: 30000 });
  ok('관전 화면에도 넘긴 차례가 (두 사람이 그 단계를 마친 뒤) 보인다', (await rowsOf(X3, '.wp:nth-child(1)'))[0] === '?r ?r ?r ?r ?r ?r');
  for (const p of [X1, X2, X3]) await p.close();

  // 15. 3명 이상 게임방: 방 코드로 입장·관전, 세 명이 함께
  const Y1 = await mk('소라', phone); await Y1.goto(base);
  await click(Y1, '.card[data-mode="race"]'); await mkRoom(Y1, '소라', 5);
  const yc = await until(Y1, '.code', /^[a-z0-9]{4}$/);
  const Y2 = await mk('마루', phone); await Y2.goto(base);
  await click(Y2, '.card[data-mode="race"]'); await joinRoom(Y2, '마루', yc);
  const Y3 = await mk('보리', phone); await Y3.goto(base + '#g-' + yc); await enter(Y3, '보리');
  const Y4 = await mk('관전2', tv); await Y4.goto(base);
  await click(Y4, '.card[data-mode="race"]'); await watchRoom(Y4, yc);
  await until(Y1, '.pl', /마루/); await until(Y1, '.pl', /보리/); await until(Y4, '.bigt', /^3명$/);
  ok('세 명이 QR 주소와 방 코드로 들어오고, 방 코드로 관전할 수 있다', (await Y1.$$('.pl .pn')).length === 3 && /단계마다 5분/.test(await txt(Y4, '.curtain')) && /#v-/.test(Y4.url()));

  await click(Y1, '[data-act="rcstart"]');
  await until(Y1, '#who', /적은 횟수로/); await until(Y2, '#who', /적은 횟수로/); await until(Y3, '#who', /적은 횟수로/); await until(Y4, '.curtain p', /진행 시간/);
  const ys = await Y1.evaluate(() => window.__secret);
  ok('세 명이 같은 수식으로 동시에 시작한다', ys && ys === await Y2.evaluate(() => window.__secret) && ys === await Y3.evaluate(() => window.__secret) && await padOn(Y3));

  const yw = cands.find(g => g !== ys);
  await type(Y3, ys);                                   // 보리: 1번
  await type(Y1, yw); await type(Y1, ys);               // 소라: 2번
  await type(Y2, yw); await type(Y2, yw); await type(Y2, ys);   // 마루: 3번
  await until(Y4, '#who', /보리 우승!1번 만에/);
  const yr = await txt(Y4, '.box .pl');
  ok('세 명 순위가 적은 횟수 순으로 나온다 (보리 1번, 소라 2번, 마루 3번)', /2위 소라 · 2번 · [\d.]+초3위 마루 · 3번/.test(yr), yr);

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
