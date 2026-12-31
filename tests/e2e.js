/* 자동 검증: 게임방 입장·대기방 목록·방 만들기, 둘이하기 + 관전, 여러 명이 하기(컴퓨터 딜러) + 관전.
   사용: npm test            (이 폴더를 임시 서버로 띄워 검사)
         npm test -- <주소>  (올라가 있는 주소를 검사)
   브라우저를 선수·관전별로 따로 띄워 실제로 한 판씩 진행하고,
   단계마다 기대한 화면이 맞는지 확인한다. 캡처는 만들지 않는다. */
const puppeteer = require('puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(f => fs.existsSync(f));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [], pages = [];
function ok(name, cond, detail) {
  results.push({ name, pass: !!cond });
  console.log((cond ? '  통과  ' : '  실패  ') + name + (detail ? '  → ' + detail : ''));
}

(async () => {
  const soloOnly = process.argv[2] === '--solo';
  let base = soloOnly ? null : process.argv[2], srv = null;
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
    // 게임 중 새로고침 경고(beforeunload)는 받아들이고 넘어간다
    pg.on('dialog', d => { d.accept().catch(() => {}); });
    pages.push([name, pg]); pg.on('close', () => { const i = pages.findIndex(x => x[1] === pg); if (i >= 0) pages.splice(i, 1); });
    // 빨리풀기에서 컴퓨터가 낸 수식을 검사 스크립트가 알 수 있게 받아 둔다(일반 사용자는 이 함수가 없다)
    await pg.evaluateOnNewDocument(() => { window.__ssdDealt = t => { window.__secret = t; }; });
    return pg;
  };
  const phone = { width: 390, height: 844, deviceScaleFactor: 2 };
  const tv = { width: 1280, height: 800, deviceScaleFactor: 1 };
  const tap = (pg, k) => pg.evaluate(k => { const b = document.querySelector('#pad [data-k="' + k + '"]'); if (!b || b.disabled) throw new Error('키 비활성: ' + k); b.click(); }, k);
  // 게임 중에 나가는 버튼을 누르면 뜨는 이동 확인 팝업은 '이동'을 눌러 넘어간다
  const click = (pg, sel) => pg.evaluate(sel => { const b = document.querySelector(sel); if (!b || b.disabled) throw new Error('누를 수 없음: ' + sel); b.click(); const n = document.getElementById('navPop'); if (n && !n.hidden && !b.closest('#navPop')) n.querySelector('[data-na="yes"]').click(); }, sel);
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
  // 게임방 입장 → 게임 아이디 → 대기방 목록
  const toList = async (pg, name) => {
    if (!/^http/.test(pg.url())) await pg.goto(base);
    await setVal(pg, '#homeName', name); await click(pg, '#enterBtn');
    await pg.waitForSelector('.list', { timeout: 20000 });
    await click(pg, '[data-ltab=rooms]');
  };
  // 방 만들기: 1단계 게임 선택 → 2단계 인원·옵션 선택
  const makeRoom = async (pg, name, o) => {
    await toList(pg, name);
    await click(pg, '[data-act="lmake"]');
    const g = o.kind === 'link' ? 'link' : o.kind === 'word' ? 'word' : 'math';
    await pg.waitForSelector(`[data-mkgame="${g}"]`, { timeout: 20000 });
    await click(pg, `[data-mkgame="${g}"]`);
    await pg.waitForSelector('[data-act="mkgo"]', { timeout: 20000 });
    if (g === 'math') await click(pg, `[data-mk="kind"][data-v="${o.kind}"]`);
    if (o.max) await click(pg, `[data-mk="max"][data-v="${o.max}"]`);
    if (o.lim) await click(pg, `[data-mk="lim"][data-v="${o.lim}"]`);
    if (o.bn) await click(pg, `[data-mk="bn"][data-v="${o.bn}"]`);
    if (o.sh) await click(pg, `[data-mk="sh"][data-v="${o.sh}"]`);
    if (o.nb !== undefined) await click(pg, `[data-mk="nb"][data-v="${o.nb}"]`);
    if (o.pw) { await click(pg, '[data-mk="pwOn"][data-v="1"]'); await setVal(pg, '#pwIn', o.pw); }
    await click(pg, '[data-act="mkgo"]');
  };
  const rowOf = code => `.rm[data-code="${code}"]`;
  const rowTxt = async (pg, code, ms = 20000) => { await pg.waitForSelector(rowOf(code), { timeout: ms }); return txt(pg, rowOf(code)); };
  const rowUntil = async (pg, code, re, ms = 20000) => { const t0 = Date.now(); for (;;) { const s = await txt(pg, rowOf(code)); if (re.test(s)) return s; if (Date.now() - t0 > ms) throw new Error(`시간 초과: 방 ${code} 줄에서 ${re} 를 기다림. 실제: "${s}"`); await sleep(200); } };
  const codeOf = async pg => { await pg.waitForSelector('.code[data-code]', { timeout: 20000 }); return pg.$eval('.code[data-code]', e => e.dataset.code); };
  const gaugeOf = pg => pg.$eval('.gauge i', e => parseFloat(e.style.width)).catch(() => -1);
  const enter = async (pg, name) => {
    await pg.waitForSelector('#nameIn', { timeout: 20000 });
    await pg.$eval('#nameIn', (e, v) => { e.value = v; }, name);
    await click(pg, '[data-act="enter"]');
  };

  await require('./solo-ux.js')({br, base, ok, errs});
  if (srv) await require('./lobby-link-ux.js')({br, base, ok, errs});
  if (soloOnly) {
    ok('브라우저 오류가 없다', errs.length === 0, errs.join(' | '));
    await br.close();
    srv.close();
    process.exit(results.every(r => r.pass) ? 0 : 1);
  }
  console.log('\n[처음 화면 · 혼자하기 · 규칙]');
  const S = await mk('혼자', phone); await S.goto(base);
  ok('첫 화면에는 입장 양식과 업데이트 시각이 보이고 게임규칙은 접혀 있다', await shown(S, '.intro-hero') && await shown(S, '#homeName') && /대기실 입장하기/.test(await txt(S, '#enterBtn')) && !(await shown(S, 'header')) && !(await shown(S, '.box')) && !(await shown(S, '.set')) && await shown(S, '#ruleToggle') && /^update \d{8}-\d{4}$/.test(await txt(S,'.guide .ver')) && !(await shown(S, '.rbox')));
  await click(S, '#enterBtn');
  ok('빈 대화명으로는 입장하지 않는다', /대화명을 적어 주세요/.test(await txt(S, '#homeError')) && await shown(S, '#homeName'));
  await setVal(S, '#homeName', '혼자'); await S.focus('#homeName'); await S.keyboard.press('Enter');
  await S.waitForSelector('.list', { timeout: 20000 });
  await until(S, '.list', /방 만들기/);
  ok('게임 아이디를 적으면 빠른 시작과 "방 만들기"가 나온다', (await S.$$('[data-qai]')).length === 9 && /혼자 님/.test(await txt(S, '.list')) && !!(await S.$('[data-act="lmake"]')));
  await click(S, '[data-act="lmake"]');
  await S.waitForSelector('[data-mkgame="math"]', { timeout: 20000 });
  ok('방 만들기 첫 화면에서 9개 게임을 고를 수 있다', (await S.$$eval('[data-mkgame]', cs => cs.map(c => c.dataset.mkgame).join('|'))) === 'math|link|word|poker|wall|omok|cube|rect|roulette');
  await click(S, '[data-mkgame="math"]');
  await S.waitForSelector('[data-act="mkgo"]', { timeout: 20000 });
  await click(S, '[data-mk="kind"][data-v="race"]');
  ok('여러 명이 하기를 고르면 인원(2~8명)·단계별 시간(3~5분)·비밀번호 선택을 정할 수 있고, 비밀번호 칸은 선택 시에만 나온다', (await S.$$eval('[data-mk="max"]', cs => cs.map(c => c.textContent).join(' '))) === '2명 3명 4명 5명 6명 7명 8명' && await shown(S, '#mkMax') && (await S.$$eval('[data-mk="lim"]', cs => cs.map(c => c.textContent).join(' '))) === '3분 4분 5분' && !(await shown(S, '#pwIn')));
  await click(S, '[data-mk="pwOn"][data-v="1"]');
  await setVal(S, '#pwIn', '12'); await click(S, '[data-act="mkgo"]');
  ok('비밀번호는 숫자 4자리가 아니면 방을 만들 수 없다', /숫자 4자리/.test(await txt(S, '#msg')) && !!(await S.$('[data-act="mkgo"]')));
  await click(S, '[data-mk="kind"][data-v="solo"]');
  ok('혼자하기를 고르면 인원·시간·비밀번호 칸이 사라진다', !(await shown(S, '#mkMax')) && !(await shown(S, '#mkLim')) && !(await shown(S, '#mkPw')));
  await click(S, '[data-act="mkgo"]');
  ok('혼자하기를 고르면 칸수·레벨 설정과 "게임 시작" 버튼이 나오고, 아직 입력은 할 수 없다', await shown(S, '#lenChips') && await shown(S, '#lvChips') && /게임 시작/.test(await txt(S, '[data-act="sstart"]')) && !(await padOn(S)) && !(await shown(S, '#home')));
  await click(S, '#lenChips [data-len="5"]'); await click(S, '#lenChips [data-len="6"]'); await click(S, '#lvChips [data-lv="2"]'); await click(S, '#lvChips [data-lv="1"]');
  ok('칸수·레벨을 바꿔도 "게임 시작"을 누르기 전에는 시작되지 않는다', !!(await S.$('[data-act="sstart"]')) && (await S.$$('#board .t')).length === 0);

  await click(S, '[data-act="sstart"]');
  ok('"게임 시작"을 누르면 시작되고, 칸수·레벨과 "새 게임" 버튼이 사라진다 ("처음으로"만 남음)', (await S.$$('#board [data-cell]')).length === 6 && await padOn(S) && !(await shown(S, '.set')) && !(await shown(S, '#newBtn')) && await shown(S, '#homeBtn'));
  await fill(S, '12'); await tap(S, 'ok');
  ok('단계 시간이 남았을 때 빈 칸이 있으면 확인을 눌러도 다음 단계로 넘어가지 않는다', /칸을 모두 채워 주세요/.test(await txt(S, '#msg')) && (await rowsOf(S, '#board')).length === 0);
  await type(S, '12=7+5');
  ok('"12=7+5"처럼 = 왼쪽이 숫자인 식도 낼 수 있다', (await rowsOf(S, '#board')).length === 1 && !/bad/.test(await S.$eval('#msg', e => e.className)));
  await type(S, '8+4=13');
  ok('추측은 식이 성립하지 않아도(8+4=13) 채점된다', (await rowsOf(S, '#board')).length === 2 && !/bad/.test(await S.$eval('#msg', e => e.className)), (await rowsOf(S, '#board'))[1]);
  await type(S, '1+2+3+');
  ok('추측은 식 모양이 아니어도(1+2+3+) 칸만 채우면 채점된다', (await rowsOf(S, '#board')).length === 3);
  await S.evaluate(() => document.querySelector('#homeBtn').click());
  const navAsk = await S.evaluate(() => { const n = document.getElementById('navPop'); return !!n && !n.hidden && !document.body.classList.contains('home'); });
  await S.evaluate(() => document.querySelector('#navPop [data-na="no"]').click());
  ok('게임 중에 "처음으로"를 누르면 나갈지 먼저 묻고, "계속 게임하기"를 누르면 게임에 남는다', navAsk && !(await hasCls(S, 'home')) && await padOn(S));
  await click(S, '#homeBtn');
  await S.waitForFunction(() => document.body.classList.contains('home'), { timeout: 5000 }).catch(() => {});
  ok('"처음으로"를 누르면 처음 화면으로 돌아간다', await hasCls(S, 'home') && await shown(S, '#home'));
  // 내가 정하는 수식에는 규칙이 그대로 적용된다 (한 기기로 둘이 하기에서 확인)
  await makeRoom(S, '혼자', { kind: 'online' });
  await until(S, '.curtain small', /대기방 목록에 올라갔어요/);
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

  console.log('\n[둘이하기]');
  // 1. 이름 → 초대 → 둘 다 입장 → 설정 → 관전 화면에서 시작
  const A = await mk('가람', phone); await A.goto(base);
  await makeRoom(A, '가람', { kind: 'online', lim: 4 });
  const code = await codeOf(A);
  ok('방 이름이 자동으로 붙는다 (한글 두 단어 + 방)', /^\S+ \S+ 방$/.test(await txt(A, '.code')), await txt(A, '.code'));
  ok('방장 화면에 방 코드가 나온다', /^[a-z0-9]{4}$/.test(code), '방 ' + code);
  await until(A, '.curtain small', /대기방 목록에 올라갔어요/);
  ok('초대 화면에 "악마들의 계획에서 당신을 초대합니다"가 나오고, 초대 전에는 설정이 숨겨져 있다', /악마들의 계획에서\s*당신을 초대합니다/.test(await txt(A, '.curtain .invite')) && !(await shown(A, '.set')));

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
  ok('승패 문구: 가람 "정답입니다! 내가 이겼어요!", 나래 "상대가 먼저 맞혔어요"', am === '정답입니다! 내가 이겼어요!' && bm === '상대가 먼저 맞혔어요', am + ' / ' + bm);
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

  console.log('\n[여러 명이 하기 · 컴퓨터가 딜러]');
  // 8. 이름 → 초대 → 설정
  const H = await mk('지우', phone); await H.goto(base);
  await makeRoom(H, '지우', { kind: 'race', max: 8 });
  const rc = await codeOf(H);
  await until(H, '.curtain', /2명 이상 모이면/);
  ok('혼자서는 시작할 수 없고, 초대 전에는 설정이 숨겨져 있다', await H.$eval('[data-act="rcstart"]', b => b.disabled) && !(await shown(H, '.set')) && /악마들의 계획에서\s*당신을 초대합니다/.test(await txt(H, '.curtain .invite')) && /지우 \(방장\)/.test(await txt(H, '.pl')), '방 ' + rc);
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
  const popTxt = pg => pg.evaluate(() => { const p = document.getElementById('rcRank'); return p && !p.hidden ? [...p.querySelectorAll('li')].map(l => (l.className ? '*' : '') + [...l.children].map(c => c.textContent).join(' ').replace(/\s+/g, ' ').trim()).join(' | ') : ''; });
  const rkH = await popTxt(H), rkM = await popTxt(M);
  ok('판이 끝나면 선수 화면에 모두의 순위 팝업이 뜬다 (내 줄은 강조)', /^1위 민서 2번 · \d+\.\d초 \| \*2위 지우 2번 · \d+\.\d초$/.test(rkH) && /^\*1위 민서 2번 · \d+\.\d초 \| 2위 지우 2번 · \d+\.\d초$/.test(rkM), rkH + ' / ' + rkM);
  await click(H, '[data-act="rcrankx"]'); await sleep(3500);
  const shut = await popTxt(H);
  await click(H, '[data-act="rcrank"]');
  ok('순위 팝업은 닫으면 다시 뜨지 않고, 순위 보기를 누르면 다시 열린다', shut === '' && /2위 지우/.test(await popTxt(H)) && (await V.$('#rcRank')) === null, shut);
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
  await until(Late, '#who', /적은 횟수로/); await until(H, '#who', /적은 횟수로/);
  ok('관전 화면의 "다음 문제"로도 다음 판이 시작되고, 늦게 온 사람도 함께 푼다', await padOn(Late) && await padOn(H));
  const sec3 = await H.evaluate(() => window.__secret);
  await until(H, '#msg', /이번 단계를 넘겼어요/, 20000);
  const blankTimeoutRow = await H.$$eval('#row0 .t', els => els.every(el => !el.textContent && !el.matches('.g,.y,.r')));
  ok('아무 것도 쓰지 않은 시간 초과는 색 없는 빈 줄로 남고 다음 차례를 풀 수 있다', blankTimeoutRow && await padOn(H));
  await until(H, '#msg', /아무도 못 맞혔어요/, 60000); await until(M, '#msg', /아무도 못 맞혔어요/, 60000);
  ok('여섯 단계를 모두 넘기면 더 입력할 수 없고 판이 끝난다', !(await padOn(H)) && !(await padOn(M)) && !(await padOn(Late)) && await H.$$eval('#board .row .t', els=>els.length===36&&els.every(el=>!el.textContent&&!el.matches('.g,.y,.r'))));
  ok('아무도 못 풀면 관전 화면에 정답만 나온다', (await until(V, '.curtain p', /아무도 못 맞혔어요/, 30000)) && (await txt(V, '.box .code')) === sec3);
  for (const p of [H, M, V, Late]) await p.close();

  console.log('\n[대기방 목록 · 비밀번호 · 둘이하기 방이 차면 관전만 · 나가면 패배]');
  // 14. 비밀번호 방을 만들고, 목록에서 고르고, 방이 차면 관전만
  const X1 = await mk('하나', phone);
  await makeRoom(X1, '하나', { kind: 'online', lim: 3, pw: '1234' });
  const xc = await codeOf(X1);
  const xname = await txt(X1, '.code');
  const X2 = await mk('두리', phone); await toList(X2, '두리');
  const row1 = await rowUntil(X2, xc, /1\/2/);
  ok('만든 방이 다른 사람의 대기방 목록에 방 이름·종류·인원·잠금 표시와 함께 뜬다', row1.includes(xname) && /둘이하기/.test(row1) && /1\/2/.test(row1) && /잠금/.test(row1) && /대기 중/.test(row1) && /방장 하나/.test(row1), row1.replace(/\s+/g, ' ').slice(0, 90));
  await click(X2, `${rowOf(xc)} [data-act="lj"]`);
  await X2.waitForSelector('#pwIn', { timeout: 20000 });
  await setVal(X2, '#pwIn', '0000'); await click(X2, '[data-act="pwok"]');
  ok('비밀번호가 틀리면 들어갈 수 없다', /비밀번호가 맞지 않아요/.test(await txt(X2, '#msg')) && await shown(X2, '#pwIn'));
  await setVal(X2, '#pwIn', '1234'); await click(X2, '[data-act="pwok"]');
  await until(X1, '.curtain p', /두 사람이 모두 입장했어요/); await until(X2, '.curtain p', /두 사람이 모두 입장했어요/);
  ok('비밀번호가 맞으면 목록에서 고른 방에 들어간다', /하나 \(방장\)두리/.test(await txt(X1, '.pl')));
  const X3 = await mk('세찌', tv); await toList(X3, '세찌');
  const row2 = await rowUntil(X3, xc, /2\/2/);
  ok('둘이하기 방에 두 명이 차면 목록에 "만석"으로 나오고 입장 버튼 없이 관전만 있다', /만석/.test(row2) && !(await X3.$(`${rowOf(xc)} [data-act="lj"]`)) && !!(await X3.$(`${rowOf(xc)} [data-act="lw"]`)), row2.replace(/\s+/g, ' ').slice(0, 90));
  await click(X3, `${rowOf(xc)} [data-act="lw"]`);
  await until(X3, '.curtain p', /두 사람이 모두 입장했어요/);
  ok('비밀번호 방도 관전은 비밀번호 없이 들어간다', /관전 화면/.test(await txt(X3, '#info')) && !(await shown(X3, '#pad')));
  const X4 = await mk('네찌', phone); await X4.goto(base + '#r-' + xc); await enter(X4, '네찌');
  ok('가득 찬 둘이하기 방에 주소로 들어와도 선수가 될 수 없고 관전만 권한다', /이미 두 사람이 게임 중/.test(await until(X4, '.curtain p', /이미 두 사람/)) && !!(await X4.$('[data-act="towatch"]')));
  await X4.close();

  // 15. 단계 시간이 끝났을 때 (검사에서는 4초로 줄인다)
  for (const p of [X1, X2, X3]) await p.evaluate(() => { window.__ssdLimitMs = 4000; });
  await click(X1, '[data-act="dstart"]');
  await until(X1, '#who', /내 수식을 정하세요/);
  const X5 = await mk('다섯', phone); await toList(X5, '다섯');
  const row3 = await rowUntil(X5, xc, /진행 중/);
  ok('게임이 시작된 방은 목록에 "진행 중"으로 나오고 관전만 할 수 있다', !(await X5.$(`${rowOf(xc)} [data-act="lj"]`)) && !!(await X5.$(`${rowOf(xc)} [data-act="lw"]`)), row3.replace(/\s+/g, ' ').slice(0, 90));
  await X5.close();
  await until(X1, '#who', /내 차례/, 30000); await until(X2, '#who', /하나 님 차례/, 30000);
  ok('수식을 정하는 시간이 끝나면 컴퓨터가 수식을 정해 주고 게임이 이어진다', await padOn(X1) && !(await padOn(X2)));
  await until(X2, '#who', /내 차례/, 30000);
  // 아무것도 적지 않고 넘긴 줄은 글자도 색도 없다
  const blankRow = (pg, sel) => pg.$eval(sel, r => { const ts = [...r.querySelectorAll('.t')]; return ts.length === 6 && ts.every(t => !t.textContent && !t.matches('.g,.y,.r')); }).catch(() => false);
  ok('추측 시간이 끝나면 그 차례는 색 없는 빈 줄로 넘어가고 상대 차례가 된다', /이번 단계를 넘겼어요/.test(await until(X1, '#msg', /이번 단계를 넘겼어요/, 30000)) && await blankRow(X1, '#row0'));
  await until(X3, '.wp:nth-child(1) .who', /[1-6]\/6번/, 30000);
  ok('관전 화면에도 넘긴 차례가 (두 사람이 그 단계를 마친 뒤) 보인다', await blankRow(X3, '.wp:nth-child(1) .row'));

  // 16. 둘이하기: 게임 중에 나간 사람이 진다
  for (const p of [X1, X2, X3]) await p.evaluate(() => { window.__ssdLimitMs = 600000; });
  await click(X2, '#homeBtn');
  const fm = await until(X1, '#msg', /상대가 나가서 내가 이겼어요/, 20000).catch(() => '');
  ok('게임 중에 한 사람이 "처음으로"로 나가면 남은 사람이 바로 이긴다', !!fm && /상대가 나가서 승리/.test(await txt(X1, '#who')) && !(await padOn(X1)), await txt(X1, '#who'));
  ok('관전 화면에도 남은 사람의 승리와 "상대가 나감"이 나온다', /하나 님 승리! \(상대가 나감\)/.test(await until(X3, '#who', /승리/, 20000).catch(() => '')), await txt(X3, '#who'));
  ok('나간 사람은 처음 화면으로 돌아간다', await hasCls(X2, 'home'));
  for (const p of [X1, X2, X3]) await p.close();

  // 17. 둘이하기: 시작 전에 방장이 나가면 방이 사라진다
  const Z1 = await mk('방장', phone); await makeRoom(Z1, '방장', { kind: 'online' });
  const zc = await codeOf(Z1);
  const Z2 = await mk('손님', phone); await toList(Z2, '손님');
  await rowUntil(Z2, zc, /1\/2/); await click(Z2, `${rowOf(zc)} [data-act="lj"]`);
  await until(Z2, '.curtain p', /두 사람이 모두 입장했어요/);
  // 대기 중에 방장 폰 화면이 꺼진 상황 흉내: 방장 화면을 42초 멈춘다(그동안 방장은 아무 신호도 못 보낸다)
  const lock = Z1.evaluate(() => { const t = Date.now(); while (Date.now() - t < 42000); });
  await sleep(40000);
  ok('대기 중에 방장 화면이 40초 꺼져 있어도 손님은 방에서 밀려나지 않는다 ("연결이 끊겼어요"만 표시)', /두 사람이 모두 입장했어요/.test(await txt(Z2, '.curtain p')) && /상대 연결이 끊겼어요/.test(await txt(Z2, '#info')) && !(await Z2.$('.list')), (await txt(Z2, '#msg')) || '안내 없음');
  await lock;
  await until(Z2, '#info', /^(?!.*끊겼어요)/, 30000); await until(Z1, '#info', /^(?!.*끊겼어요)/, 30000);
  ok('방장이 돌아오면 두 사람 모두 그대로 이어진다', /두 사람이 모두 입장했어요/.test(await txt(Z1, '.curtain p')) && /두 사람이 모두 입장했어요/.test(await txt(Z2, '.curtain p')) && !!(await Z1.$('[data-act="dstart"]')));
  const Z3 = await mk('구경', phone); await toList(Z3, '구경'); await rowUntil(Z3, zc, /2\/2/);
  await click(Z1, '#homeBtn');
  await until(Z2, '#msg', /방장이 나가서 방이 사라졌어요/, 20000);
  ok('시작 전에 방장이 나가면 방이 사라지고 손님은 대기방 목록으로 돌아간다 (승패 없음)', !!(await Z2.$('.list')));
  await Z3.waitForFunction(c => !document.querySelector(`.rm[data-code="${c}"]`), { timeout: 30000 }, zc);
  ok('사라진 방은 다른 사람의 대기방 목록에서도 없어진다', true);
  for (const p of [Z1, Z2, Z3]) await p.close();

  console.log('\n[여러 명이 하기 · 인원 제한 · 방장 넘기기]');
  // 18. 3명 방: 목록 입장 + QR 주소 입장, 가득 차면 관전으로
  const Y1 = await mk('소라', phone); await makeRoom(Y1, '소라', { kind: 'race', max: 3, lim: 5 });
  const yc = await codeOf(Y1);
  const Y2 = await mk('마루', phone); await toList(Y2, '마루');
  const yrow = await rowUntil(Y2, yc, /1\/3/);
  ok('여러 명 방이 목록에 인원(1/3)·단계별 시간과 함께 뜬다', /다인전 · 6칸 · 1단계 · 5분 ·\s+방장 소라/.test(yrow) && /1\/3/.test(yrow) && !/잠금/.test(yrow), yrow.replace(/\s+/g, ' ').slice(0, 90));
  await click(Y2, `${rowOf(yc)} [data-act="lj"]`);
  await until(Y1, '.pl', /마루/);
  const Y3 = await mk('보리', phone); await Y3.goto(base + '#g-' + yc); await enter(Y3, '보리');
  await until(Y1, '.pl', /보리/);
  ok('세 명이 모이면 방장 화면에 3/3명으로 나온다 (다 안 차도 2명부터 시작 가능)', (await Y1.$$('.pl .pn')).length === 3 && /3\/3명/.test(await txt(Y1, '.curtain')) && !(await Y1.$eval('[data-act="rcstart"]', b => b.disabled)));
  const Y4 = await mk('넷째', tv); await Y4.goto(base + '#g-' + yc); await enter(Y4, '넷째');
  const ym = await until(Y4, '#msg', /가득 차서 관전으로/, 30000).catch(() => '');
  const yb = await until(Y4, '.bigt', /^3명$/, 20000).catch(() => '');
  ok('가득 찬 방에 네 번째 사람이 들어오면 선수가 되지 못하고 관전으로 바뀐다', !!ym && /관전 화면/.test(await txt(Y4, '#info')) && yb === '3명' && (await Y1.$$('.pl .pn')).length === 3, ym + ' / 관전 화면 인원: ' + (yb || await txt(Y4, '.box')).slice(0, 60));
  const Y5 = await mk('목록', phone); await toList(Y5, '목록');
  const yrow2 = await rowUntil(Y5, yc, /3\/3/);
  ok('가득 찬 여러 명 방도 목록에서 관전만 할 수 있다', /만석/.test(yrow2) && !(await Y5.$(`${rowOf(yc)} [data-act="lj"]`)) && !!(await Y5.$(`${rowOf(yc)} [data-act="lw"]`)));
  await Y5.close();

  // 19. 시작 → 방장이 나가도 남은 사람끼리 계속, 먼저 들어온 사람이 방장을 이어받는다
  await click(Y1, '[data-act="rcstart"]');
  await until(Y1, '#who', /적은 횟수로/); await until(Y2, '#who', /적은 횟수로/); await until(Y3, '#who', /적은 횟수로/); await until(Y4, '.curtain p', /진행 시간/);
  const ys = await Y2.evaluate(() => window.__secret);
  ok('세 명이 같은 수식으로 동시에 시작한다', ys && ys === await Y1.evaluate(() => window.__secret) && ys === await Y3.evaluate(() => window.__secret) && await padOn(Y3));
  const yw = cands.find(g => g !== ys);
  await type(Y3, ys);                                   // 보리: 1번 만에 풂
  await until(Y3, '#who', /풀었어요! 1번/);
  await click(Y1, '#homeBtn');                          // 방장 소라가 게임 중에 나감
  const hm2 = await until(Y2, '#msg', /내가 방장이 됐어요/, 30000).catch(() => '');
  ok('방장이 나가면 먼저 들어온 마루가 방장을 이어받는다', !!hm2, hm2);
  ok('방장이 나가도 남은 사람은 계속 풀 수 있다', await padOn(Y2) && /2명 도전 중/.test(await until(Y2, '#who', /2명 도전 중/, 20000).catch(() => '')));
  await type(Y2, yw); await type(Y2, ys);               // 마루: 2번 만에 풂
  await until(Y4, '#who', /보리 우승!1번 만에/, 30000);
  const yr = await txt(Y4, '.box .pl');
  ok('나간 사람을 빼고 판이 끝난다 (보리 1번 우승, 마루 2위, 소라는 순위에 없음)', /2위 마루 · 2번/.test(yr) && !/소라/.test(yr), yr);
  // 마지막 줄의 색이 한 칸씩 열린 뒤에 결과와 버튼이 나온다
  await Y2.waitForSelector('[data-act="rcnext"]', { timeout: 20000 }).catch(() => {});
  ok('새 방장에게 "다음 문제" 버튼이 생긴다', !!(await Y2.$('[data-act="rcnext"]')) && !(await Y3.$('[data-act="rcnext"]')));
  await click(Y2, '[data-act="rcnext"]');
  await until(Y3, '#who', /적은 횟수로/, 30000); await until(Y2, '#who', /적은 횟수로/, 30000);
  ok('새 방장이 다음 문제를 내면 남은 사람들이 이어서 한다', (await rowsOf(Y3, '#board')).length === 0 && await padOn(Y3) && /2명 도전 중/.test(await txt(Y3, '#who')));
  const Y6 = await mk('목록2', phone); await toList(Y6, '목록2');
  const yrow3 = await rowUntil(Y6, yc, /방장 마루/, 30000).catch(() => '');
  ok('대기방 목록의 방장 이름과 인원도 바뀐다 (방장 마루, 2/3명)', /방장 마루/.test(yrow3) && /2\/3/.test(yrow3), yrow3.replace(/\s+/g, ' ').slice(0, 90));

  await require('./link-e2e.js')({ mk, ok, click, txt, until, shown, hasCls, setVal, toList, makeRoom, rowUntil, codeOf, gaugeOf, sleep, phone, tv, base });
  await require('./word-e2e.js')({ mk, ok, click, txt, until, shown, hasCls, setVal, toList, makeRoom, rowUntil, codeOf, gaugeOf, sleep, phone, tv, base });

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
