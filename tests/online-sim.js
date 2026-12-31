/* 온라인 대전 이탈·끊김 검사 (node tests/online-sim.js [게임 이름…])
   진짜 net.js 와 게임 모듈을 기기 수만큼 따로 띄우고, 가짜 중계 서버와 가짜 시계로 몇 분짜리 끊김을 바로 돌려 본다.
   화면 대신 peek() 과 결과 팝업에 넘긴 값(stat.outcome)으로 확인한다.
   수식신호등(index.html)은 화면 코드와 붙어 있어 여기서 다루지 않는다(tests/e2e.js) */
const fs = require('fs'), path = require('path'), vm = require('vm');
const { execFile } = require('child_process');
const root = path.join(__dirname, '..');
const GAMES = {
  link: ['SSDLink', 'lk'], word: ['SSDWord', 'wd'], poker: ['SSDPoker', 'pk'], wall: ['SSDWall', 'wl'],
  omok: ['SSDOmok', 'om'], cube: ['SSDCube', 'cb'], rect: ['SSDRect', 'rt'], roulette: ['SSDRoulette', 'rr']
};
const MIN = 60000;
let pass = 0, fail = 0;
process.exitCode = 1;   // 도중에 멈춰 조용히 끝나도 실패로 남는다
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; console.error('실패: ' + name + (detail === undefined ? '' : ' → ' + detail)); }
}

/* ---------- 가짜 시계 · 중계 서버 · 기기 ---------- */
const scripts = {};
const load = f => scripts[f] || (scripts[f] = new vm.Script(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f }));
const settle = () => new Promise(r => setImmediate(r));
function random(a) { return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }

class World {
  constructor(seed) { this.now = 1.8e12; this.timers = []; this.id = 0; this.subs = {}; this.last = {}; this.rnd = random(seed || 7); this.lag = 60; this.slow = 0; this.kept = null; }
  add(dev, ms, fn, every) {
    const t = { id: ++this.id, dev, at: this.now + Math.max(1, +ms || 0), fn, every: every ? Math.max(1, +ms) : 0 };
    this.timers.push(t);
    return t.id;
  }
  del(id) { const i = this.timers.findIndex(t => t.id === id); if (i >= 0) this.timers.splice(i, 1); }
  async run(ms) {
    const end = this.now + ms;
    await settle();   // 방금 누른 단추가 예약한 일부터 받아 둔다
    for (;;) {
      let b = null;
      for (const t of this.timers) if (!(t.dev && t.dev.off) && (!b || t.at < b.at || (t.at === b.at && t.id < b.id))) b = t;
      if (!b || b.at > end) break;
      this.now = Math.max(this.now, b.at);
      if (b.every) b.at = this.now + b.every; else this.del(b.id);
      try { b.fn(); } catch (e) { if (b.dev) b.dev.errs.push(e.stack.split('\n').slice(0, 2).join(' ')); else throw e; }
      await settle();
    }
    this.now = end;
  }
  // 보관(retained) 메시지는 평소에는 전해 주지 않는다. 실제 공개 서버도 믿을 수 없기 때문이다.
  // kept 를 {} 로 두면 늦게 온 기기에 전해 준다. 유언으로는 지우지 않아, 서버가 지우지 못한 옛 기록이 남는다
  send(url, topic, text, retain) {
    if (text) this.last[topic] = text;
    if (retain && this.kept) this.kept[url + ' ' + topic] = text;
    const lag = this.lag + (url === Object.keys(this.subs)[0] ? 0 : this.slow);   // slow: 둘째 중계 서버가 더 늦는 시간
    (this.subs[url] || []).slice().forEach(c => {
      if (topic.indexOf(c.sub) === 0) this.add(null, lag, () => {
        if (!c.connected || c.dev.off) return;
        try { c.fire('message', topic, text, { retain: false }); } catch (e) { c.dev.errs.push(e.stack.split('\n').slice(0, 2).join(' ')); }
      });
    });
  }
}

function mqttFor(w, dev) {
  return {
    connect(url, o) {
      const on = {}, list = w.subs[url] = w.subs[url] || [];
      const c = {
        dev, url, will: o.will.topic, connected: false, reconnecting: false, sub: '\n',
        on(e, f) { (on[e] = on[e] || []).push(f); },
        fire(e, ...a) { (on[e] || []).forEach(f => f(...a)); },
        subscribe(t, op, cb) {
          c.sub = t.replace('+', ''); w.add(dev, w.lag, cb);
          Object.keys(w.kept || {}).forEach(k => {
            const [u, topic] = k.split(' ');
            if (u === url && topic.indexOf(c.sub) === 0 && w.kept[k]) w.add(dev, w.lag, () => { if (c.connected) c.fire('message', topic, w.kept[k], { retain: true }); });
          });
        },
        publish(t, m, op, cb) { if (c.connected && !dev.off) w.send(url, t, m, op && op.retain); if (cb) w.add(dev, 1, cb); },
        end(force, cb) { c.connected = false; const i = list.indexOf(c); if (i >= 0) list.splice(i, 1); if (cb) w.add(dev, 1, cb); },
        reconnect() { if (!dev.net) return; c.reconnecting = true; w.add(dev, w.lag, up); }
      };
      const up = () => { if (!dev.net || c.connected) return; c.reconnecting = false; c.connected = true; if (list.indexOf(c) < 0) list.push(c); c.fire('connect'); };
      dev.clients.push(c);
      w.add(dev, w.lag, up);
      return c;
    }
  };
}

const esc = s => String(s).replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';');

function device(w, game, name, store, hash) {
  const dev = { name, off: false, net: true, clients: [], errs: [], says: [], ss: store || {}, lists: 0, res: null, recs: {}, painted: { who: '', board: '', ctrl: '' }, mode: 'list' };
  const L = {}, els = {}, cls = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  const mkEl = id => ({
    id, innerHTML: '', textContent: '', style: { setProperty() {} }, classList: cls, dataset: {}, hidden: false, value: '',
    focus() {}, blur() {}, appendChild() {}, setAttribute() {}, addEventListener() {}, closest() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; }
  });
  const byText = game === 'word' || game === 'link';   // 입력 칸·팝업을 직접 고치는 두 게임만 화면 요소가 필요하다
  const document = {
    getElementById(id) {
      if (!byText) return null;
      if ((id === 'wdIn' || id === 'wdIn2') && !(els.wdForm && els.wdForm.innerHTML.includes('id="' + id + '"'))) return null;
      if ((id === 'wdResPop' || id === 'lkCallPop') && !els[id]) return null;
      return els[id] = els[id] || mkEl(id);
    },
    createElement: () => mkEl(''), head: { appendChild() {} },
    body: { classList: cls, appendChild(e) { els[e.id] = e; } },
    addEventListener(t, f) { (L[t] = L[t] || []).push(f); }, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [], elementFromPoint: () => null, visibilityState: 'visible', hidden: false
  };
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(w.now); } static now() { return w.now; } }
  const location = { hash: hash || '', href: 'http://x/', pathname: '/', search: '' };
  const g = {
    console, JSON, Promise, document, location, navigator: {}, Date: FakeDate,
    Math: Object.create(Math, { random: { value: w.rnd } }),
    history: { replaceState(a, b, u) { const i = String(u).indexOf('#'); location.hash = i < 0 ? '' : String(u).slice(i); } },
    sessionStorage: { getItem: k => (k in dev.ss ? dev.ss[k] : null), setItem: (k, v) => { dev.ss[k] = String(v); }, removeItem: k => { delete dev.ss[k]; } },
    setTimeout: (f, ms) => w.add(dev, ms, f), clearTimeout: id => w.del(id),
    setInterval: (f, ms) => w.add(dev, ms, f, true), clearInterval: id => w.del(id),
    addEventListener() {}, removeEventListener() {},
    fetch: async u => { const b = fs.readFileSync(path.join(root, u)); return { ok: true, text: async () => b.toString('utf8'), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; }
  };
  g.window = g;
  g.mqtt = mqttFor(w, dev);
  g.SSDUX = { sfx() {}, setTurnAlert() {}, showToast(t) { dev.says.push(t); }, isPaused: () => false };
  vm.createContext(g);
  load('net.js').runInContext(g);
  load(game + '.js').runInContext(g);
  const mod = g[GAMES[game][0]], attr = GAMES[game][1];
  mod.init({
    paint(who, board, ctrl) {
      dev.painted = { who, board, ctrl };
      if (byText) { ['who', 'board', 'ctrl'].forEach((k, i) => { const e = document.getElementById(k); e.innerHTML = [who, board, ctrl][i]; e.__h = undefined; }); }
      if (board.includes('id="wdForm"')) ['wdSc', 'wdSecret', 'wdForm', 'wdEndBar', 'wdLive', 'wdLog'].forEach(k => { delete els[k]; });
    },
    say(t) { if (t) dev.says.push(t); }, esc, getRoom: async () => g.SSDRoom, newCode: () => w.rnd().toString(36).slice(2, 6),
    gauge: () => '', setGauge() {}, setTopGauge() {}, dclock: ms => String(Math.ceil(ms / 1000)), limMs: m => g.__ssdLimitMs || m * MIN,
    showList() { dev.lists++; dev.mode = 'list'; }, askName(f) { f(); }, reopenResult() {}, openMake() {}, confirmNav(a, b, c, f) { f(); },
    // 전적은 같은 판(key)에 한 번만 적힌다(ux.js recordResult 와 같다)
    showResult(c) { dev.res = c; if (c && c.stat && !(c.key in dev.recs)) dev.recs[c.key] = c.stat.outcome; },
    getMode: () => dev.mode, setMode(m) { dev.mode = m; }, myName: () => name, myAv: () => 'd01', avHtml: () => '', sync() {}, leaveOthers: async () => {}
  });
  dev.g = g; dev.mod = mod; dev.els = els; dev.hash = () => location.hash;
  const press = (sel, dataset) => (L.click || []).forEach(f => f({ target: { closest: s => (s === sel ? { dataset, disabled: false } : null) }, preventDefault() {} }));
  dev.click = (v, more) => press('[data-' + attr + ']', Object.assign({ [attr]: v }, more));
  dev.cell = c => press('.lkc', { c: String(c) });
  dev.type = (v, a) => { const e = document.getElementById('wdIn'); if (!e) throw new Error(name + ': 입력 칸 없음'); e.value = v; dev.click(a); };
  dev.see = () => { try { return mod.peek(); } catch (e) { return { phase: 'peek 오류: ' + e.message, score: [], winners: [], need: [] }; } };
  dev.outcome = () => (dev.res && dev.res.stat ? dev.res.stat.outcome : '');
  dev.text = () => (dev.painted.who + ' ' + dev.painted.board + ' ' + (dev.res ? dev.res.title : '')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  // 마지막으로 올린 상태와 방 이름
  dev.sent = () => JSON.parse(w.last[dev.clients[0].will]).p;
  dev.room = () => dev.clients[0].will.split('/')[1];
  // 중계 서버와 끊는다. 서버가 남은 사람에게 유언(빈 상태)을 돌린다
  const drop = () => dev.clients.forEach(c => { if (!c.connected) return; c.end(true); w.send(c.url, c.will, ''); });
  dev.lose = () => { drop(); dev.net = false; dev.clients.forEach(c => c.fire('close')); };
  dev.regain = () => { dev.net = true; };
  dev.sleep = () => { drop(); dev.off = true; };
  dev.wake = () => { dev.off = false; dev.clients.forEach(c => c.fire('close')); };
  dev.shut = () => { drop(); dev.off = true; };
  return dev;
}
// 새로고침: 화면은 버리고 세션 저장분과 주소만 남긴다
async function reload(w, game, old) {
  old.shut();
  const d = device(w, game, old.name, old.ss, old.hash());
  ['__wdDeal', '__rrSeed', '__rrLimitMs', '__rrStepMs'].forEach(k => { d.g[k] = old.g[k]; });
  if (!(d.hash() && d.mod.fromHash())) d.mod.boot();
  await w.run(1500);
  return d;
}

const NAMES = ['가나', '다라', '마바', '사아', '자차', '카타'];
const DEALS = [['바다', '하늘', '사랑', '김치', '시계'], ['학교', '의사', '겨울', '우산', '나무'], ['거울', '약속', '자동차', '고양이', '커피']];
const OPTS = {
  link: { lim: 3, bn: 7, nb: 4, sh: 'sq' }, word: { lim: 3 }, poker: { rounds: 3, memSec: 15 }, wall: { lim: 1 }, omok: { lim: 1 },
  cube: { rounds: 3, diff: 'easy' }, rect: { rounds: 3, diff: 'easy' }, roulette: { lim: 60, diff: 'normal' }
};
async function lobby(game, n, opt, seed) {
  const w = new World(seed), ds = NAMES.slice(0, n).map(s => device(w, game, s));
  if (game === 'word') ds.forEach((d, i) => { d.g.__wdDeal = DEALS[i]; });
  ds[0].mod.start('A', 'abcd', Object.assign({ made: true, rn: '방', max: n }, OPTS[game], opt));
  await w.run(1500);
  for (const d of ds.slice(1)) { d.mod.start('B', 'abcd', {}); await w.run(1500); }
  return { w, ds };
}
async function play(game, n, opt, seed) {
  const r = await lobby(game, n, opt, seed);
  r.ds[0].click(game === 'cube' || game === 'rect' ? 'start' : 'go');
  await r.w.run(1200);
  return r;
}
async function watcher(w, game) { const d = device(w, game, '구경'); d.mod.start('S', 'abcd', {}); await w.run(4000); return d; }
const noErr = ds => ds.every(d => !d.errs.length);
const errOf = ds => ds.map(d => d.errs[0]).filter(Boolean)[0];

/* ---------- 모든 게임 공통: 대기실에서 오래 기다려도 시작된다 · 방장이 나가면 손님은 목록으로 · 방장이 늦게 보여도 손님은 3분 기다린다 ---------- */
const LOBBY = 'lobby';
async function common(game) {
  const t = game + ' 대기실: ';
  let { w, ds } = await lobby(game, 2);
  ok(t + '상태를 물어도 오류가 없다', ds.every(d => d.see().phase === LOBBY), ds.map(d => d.see().phase));
  await w.run(45000);
  ds[0].click(game === 'cube' || game === 'rect' ? 'start' : 'go');
  await w.run(1200);
  ok(t + '45초 기다린 뒤에도 시작된다', ds.every(d => !/lobby|wait|오류/.test(d.see().phase)), ds.map(d => d.see().phase) + ' ' + ds[0].says.slice(-1));

  ({ w, ds } = await lobby(game, 2));
  ds[0].mod.leave(); await w.run(2500);
  ok(t + '방장이 나가면 손님은 목록으로 돌아간다', ds[1].lists > 0, ds[1].see().phase);

  // 나갔다는 소식이 중계 서버 하나에는 2초 늦게 온다
  ({ w, ds } = await lobby(game, 2));
  w.slow = 2000; await w.run(4000);
  ds[1].mod.leave(); await w.run(1000);
  ok(t + '나간 손님이 느린 중계 서버 때문에 되살아나지 않는다', !ds[0].text().includes(NAMES[1]) && noErr(ds), ds[0].text() + ' ' + errOf(ds));

  ({ w, ds } = await lobby(game, 2));
  ds[0].shut(); await w.run(2 * MIN);
  ok(t + '방장이 잠깐(2분) 끊겨도 손님은 기다린다', ds[1].lists === 0);
  await w.run(1.5 * MIN);
  ok(t + '방장이 3분 넘게 끊기면 손님은 목록으로 돌아간다', ds[1].lists > 0, ds[1].see().phase);
  ok(t + '오류가 없다', noErr(ds), errOf(ds));

  // 방장이 초대 링크를 보내려고 다른 앱에 가 있는 사이 손님이 들어온다
  ({ w, ds } = await lobby(game, 1));
  const guest = device(w, game, '손님');
  ds[0].sleep(); await w.run(1000);
  guest.mod.start('B', 'abcd', {}); await w.run(2 * MIN);
  ok(t + '방장이 다른 앱에 가 있어도 손님은 이유를 보며 기다린다', guest.lists === 0 && /방장을 기다리는 중.*다른 앱/.test(guest.text()), guest.lists + ' ' + guest.text());
  ds[0].wake(); await w.run(15000);
  ok(t + '방장이 돌아오면 기다리던 손님이 앉는다', guest.see().phase === LOBBY && ds[0].text().includes('손님'), guest.see().phase + ' ' + ds[0].text());
  ok(t + '기다린 뒤에도 오류가 없다', noErr([ds[0], guest]), errOf([ds[0], guest]));

  const w2 = new World(), alone = device(w2, game, '손님');
  alone.mod.start('B', 'abcd', {}); await w2.run(2.5 * MIN);
  ok(t + '없는 방에 들어간 손님은 2분 30초까지 기다린다', alone.lists === 0, alone.says.join());
  await w2.run(MIN);
  ok(t + '없는 방에 들어간 손님은 3분이 지나면 목록으로 돌아간다', alone.lists === 1 && alone.says.some(s => s.includes('방을 찾지 못했어요')) && noErr([alone]), alone.lists + ' ' + alone.says.join() + ' ' + errOf([alone]));

  // 비밀번호가 빠진 주소로 비밀번호 방에 들어온 손님
  ({ w, ds } = await lobby(game, 1, { ph: 'x1y2' }));
  const locked = device(w, game, '손님');
  locked.mod.start('B', 'abcd', {}); await w.run(20000);
  ok(t + '비밀번호 없이 들어온 손님은 이유를 본다', locked.see().phase === 'full' && /비밀번호가 필요한 방/.test(locked.text()) && !/방장을 기다리는 중/.test(locked.text()), locked.see().phase + ' ' + locked.text());
  ok(t + '비밀번호 없이 들어온 손님은 방장 대기실에 앉지 않는다', !ds[0].text().includes('손님'), ds[0].text());
  ds[0].sleep(); await w.run(MIN);
  ok(t + '방장이 다른 앱에 가 있어도 비밀번호가 필요하다는 안내가 그대로다', locked.lists === 0 && /비밀번호가 필요한 방/.test(locked.text()), locked.see().phase + ' ' + locked.text());
  ds[0].wake(); await w.run(15000);
  locked.click(game === 'wall' || game === 'omok' ? 'watch' : 'towatch'); await w.run(4000);
  ok(t + '비밀번호가 없어도 구경할 수 있다', /^#[xmqkzyte]-/.test(locked.hash()) && !/full|오류/.test(locked.see().phase) && !/비밀번호가 필요한 방/.test(locked.text()) && noErr([ds[0], locked]), locked.hash() + ' ' + locked.see().phase + ' ' + errOf([ds[0], locked]));
}

/* 둘이 하는 판: 한쪽이 3분 넘게 끊겼다 돌아와도 이긴 사람은 한 명이고 두 화면이 같다 */
async function oneWinner(game, opt, how) {
  const t = game + ' 2인, 상대가 ' + (how === 'sleep' ? '잠들어' : '연결을 잃어') + ' ';
  const { w, ds: [a, b] } = await play(game, 2, opt);
  b[how](); await w.run(2 * MIN);
  ok(t + '2분 끊긴 동안은 판이 유지된다', !/end|over/.test(a.see().phase) && a.lists === 0, a.see().phase);
  await w.run(2.5 * MIN);
  ok(t + '4분 넘게 끊기면 남은 사람이 이긴다', a.outcome() === 'win', a.see().phase + ' ' + a.outcome());
  b[how === 'sleep' ? 'wake' : 'regain'](); await w.run(15000);
  ok(t + '돌아온 사람은 진 것으로 나온다', b.outcome() === 'lose', b.see().phase + ' ' + b.outcome() + ' ' + b.text().slice(0, 80));
  ok(t + '남은 사람의 결과는 그대로다', a.outcome() === 'win' && Object.values(a.recs).join() === 'win' && Object.values(b.recs).join() === 'lose', JSON.stringify([a.recs, b.recs]));
  ok(t + '오류가 없다', noErr([a, b]), errOf([a, b]));
}

const T = {};

T.link = async () => {
  const small = await play('link', 2, { nb: 10, sh: 'plus' }), eye = await watcher(small.w, 'link');
  ok('link 벽: 다 안 들어가면 선수와 관전 화면에 실제 개수를 알린다', [...small.ds, eye].every(d => /벽 [6-9]개\(이 모양에는 10개가 다 안 들어가요\)/.test(d.text())), eye.text());
  const gone = await play('link', 2);
  gone.w.slow = 2000; await gone.w.run(4000);
  gone.ds[1].mod.leave(); await gone.w.run(1000);
  gone.ds[0].click('new'); await gone.w.run(5000);
  ok('link 상대가 나간 직후 새 게임을 눌러도 그 자리는 비어 있다', /대기방 목록에 올라갔어요/.test(gone.ds[0].text()) && noErr(gone.ds), gone.ds[0].text() + ' ' + errOf(gone.ds));
  await oneWinner('link', {}, 'lose');
  await oneWinner('link', {}, 'sleep');
  // 불가능 선언을 받고 확인을 누르지 않아도 증명 시간은 흐른다
  const { w, ds } = await play('link', 2), by = m => ds[m === 'A' ? 0 : 1];
  const first = by(ds[0].see().mover), second = ds[1 - ds.indexOf(first)];
  const cell = [...first.painted.board.matchAll(/class="lkc([^"]*)" data-c="(\d+)"/g)].find(m => !m[1].includes('blk'))[2];
  first.click('pal', { k: '0' }); first.cell(cell); first.cell(cell); await w.run(500);
  second.click('call'); second.click('call'); await w.run(500);
  ok('link 선언: 증명 단계로 넘어간다', first.see().phase === 'prove', first.see().phase);
  await w.run(7 * MIN);
  ok('link 선언: 상대가 확인을 누르지 않아도 1분 뒤 증명 시간이 시작돼 끝난다', first.see().phase !== 'prove', first.see().phase);
  ok('link 선언: 두 화면의 점수가 같다', JSON.stringify(first.see().score) === JSON.stringify(second.see().score) && Object.values(first.see().score).some(Boolean), JSON.stringify([first.see().score, second.see().score]));
  // 상대가 끊긴 사이 새로고침해도 판이 남는다
  const r = await play('link', 2);
  r.ds[1].lose(); await r.w.run(20000);
  const a2 = await reload(r.w, 'link', r.ds[0]);
  ok('link: 상대가 끊긴 사이 새로고침해도 판이 유지된다', a2.see().phase === 'place', a2.see().phase);
  r.ds[1].regain(); await r.w.run(10000);
  ok('link: 상대가 돌아오면 이어서 한다', a2.see().phase === 'place' && r.ds[1].see().phase === 'place', [a2.see().phase, r.ds[1].see().phase]);
};

T.word = async () => {
  const picked = async (n, seed) => {
    const r = await play('word', n, {}, seed);
    for (const d of r.ds) { d.click('pick', { i: '0' }); d.click('pickok'); }
    await r.w.run(600);
    return r;
  };
  let { w, ds } = await picked(2), [a, b] = ds;
  a.type('해양', 'hint'); await w.run(500);
  ok('word: 95% 힌트로 답 적기가 시작된다', b.see().phase === 'guess', b.see().phase);
  await w.run(60000);
  ok('word: 상대가 살아 있으면 1분이 지나도 답 적기가 끝나지 않는다', b.see().phase === 'guess', b.see().phase);
  await w.run(75000);
  ok('word: 답 시간(2분)이 지나면 채점하고 넘어간다', b.see().phase !== 'guess' && a.see().phase === b.see().phase, [a.see().phase, b.see().phase]);

  ({ w, ds } = await picked(2)); [a, b] = ds;
  a.type('해양', 'hint'); await w.run(500);
  b.type('바다', 'guess'); await w.run(1500);
  ok('word: 모두 답을 내면 바로 채점한다', b.see().phase !== 'guess' && b.see().score.join() === '0,1', b.see().phase + ' ' + b.see().score);
  b.click('resok'); await w.run(300);
  const b2 = await reload(w, 'word', b);
  ok('word: 새로고침해도 이미 본 채점 팝업은 다시 뜨지 않는다', !b2.els.wdResPop || b2.els.wdResPop.hidden);
  ok('word: 새로고침 뒤에도 점수가 같다', b2.see().score.join() === a.see().score.join(), [a.see().score, b2.see().score]);
  b2.mod.leave(); await w.run(2500);
  ok('word 2인: 앞서던 사람이 나가면 남은 사람이 이긴다', a.outcome() === 'win', a.see().phase + ' ' + a.outcome());
  ok('word: 오류가 없다', noErr([a, b, b2]), errOf([a, b, b2]));

  await oneWinner('word', {}, 'lose');
  await oneWinner('word', {}, 'sleep');

  ({ w, ds } = await picked(3)); const c = ds[2]; [a, b] = ds;
  a.type('해양', 'hint'); await w.run(500);
  b.type('바다', 'guess'); await w.run(500);
  c.mod.leave(); await w.run(2500);
  ok('word 3인: 스스로 나간 사람은 기다리지 않는다', a.see().phase !== 'guess' && a.see().phase === b.see().phase, [a.see().phase, b.see().phase]);
  const s = await watcher(w, 'word');
  ok('word 3인: 늦게 온 관전 화면도 같은 판을 본다', s.see().phase === a.see().phase && s.see().score.join() === a.see().score.join(), [s.see().phase, a.see().phase, s.see().score, a.see().score]);
  ok('word 3인: 오류가 없다', noErr([a, b, s]), errOf([a, b, s]));

  // 출제자 폰이 답 적는 시간에 잠들었다 깨면, 그사이 낸 답을 받은 뒤 채점한다
  ({ w, ds } = await picked(3));
  ds[0].type('해양', 'hint'); await w.run(500);
  ds[0].sleep(); await w.run(5000);
  ds[1].type('바다', 'guess'); await w.run(130000);
  ds[0].wake(); await w.run(15000);
  ok('word 3인: 출제자가 잠든 사이 낸 답도 채점된다', ds.every(d => d.see().score.join() === '0,1,0'), ds.map(d => d.see().phase + ' ' + d.see().score));

  // 끊긴 기기는 혼자서 남의 차례를 넘기지 않는다
  ({ w, ds } = await picked(3));
  ds[2].lose(); await w.run(170000);
  ds[0].type('해양', 'hint'); await w.run(1000);
  ds[1].type('하늘', 'guess'); await w.run(150000);
  const st = d => d.see().phase + d.see().setter + '.' + d.see().stage;
  ok('word 3인: 한 명이 끊겨도 2차 힌트로 넘어간다', st(ds[0]) === 'hint0.1' && st(ds[1]) === 'hint0.1', ds.map(st));
  ds[2].regain(); await w.run(12000);
  ok('word 3인: 끊겼던 사람이 돌아와도 출제가 끊기지 않는다', ds.every(d => st(d) === 'hint0.1'), ds.map(st));
  ok('word 3인: 잠듦·끊김 뒤에도 오류가 없다', noErr(ds), errOf(ds));
};

T.poker = async () => {
  const see = d => { const p = d.see(); return p.phase + ' r' + p.round + ' ' + p.score; };
  const round = async (w, ds, hold) => {
    for (const d of ds) d.click('memok');
    await w.run(400);
    ds.forEach((d, i) => { d.click('card', { i: String(i * 2) }); d.click('card', { i: String(i * 2 + 1) }); d.click('pickok'); });
    await w.run(400);
    for (const d of ds) d.click('revall');
    if (hold) return;
    for (const d of ds) d.click('next');
    await w.run(400);
  };
  await oneWinner('poker', {}, 'lose');
  await oneWinner('poker', {}, 'sleep');

  let { w, ds } = await play('poker', 2), [a, b] = ds;
  await round(w, ds);
  const before = a.see().score.join();
  a.click('memok'); b.click('memok'); await w.run(400);
  b.mod.leave(); await w.run(2500);
  a.mod.render();
  ok('poker 2인: 고르는 중에 상대가 나가면 이기고 끝난다', a.see().phase === 'end' && a.outcome() === 'win', see(a) + ' ' + a.outcome());
  ok('poker 2인: 그때까지의 점수가 남는다', a.see().score.join() === before, a.see().score + ' / ' + before);
  ok('poker 2인: 오류가 없다', noErr(ds), errOf(ds));

  // 끝까지 한 뒤 이긴 사람이 나가도 결과는 그대로다
  for (let seed = 1; seed < 9; seed++) {
    ({ w, ds } = await play('poker', 2, {}, seed));
    for (let r = 0; r < 3; r++) await round(w, ds);
    const win = ds[0].see().winners, sc = ds[0].see().score;
    if (sc[0] === sc[1]) continue;
    const lead = sc[0] > sc[1] ? 0 : 1, other = ds[1 - lead], was = other.outcome();
    ds[lead].mod.leave(); await w.run(2500);
    ok('poker 2인: 끝난 뒤 이긴 사람이 나가도 결과가 그대로다', was === 'lose' && other.outcome() === 'lose' && Object.values(other.recs).join() === 'lose', was + ' → ' + other.outcome() + ' ' + win);
    break;
  }

  // 3인: 외우는 시간·고르는 시간을 모두 시계에 맡긴 뒤 한 명이 나가도 지난 라운드로 되감기지 않는다
  ({ w, ds } = await play('poker', 3)); let c; [a, b, c] = ds;
  a.g.__pkPickMs = b.g.__pkPickMs = c.g.__pkPickMs = 20000;
  for (let i = 0; i < 40 && a.see().phase !== 'reveal'; i++) await w.run(2000);
  for (const d of ds) { d.click('revall'); d.click('next'); }
  await w.run(500);
  const r1 = a.see().round;
  b.mod.leave(); await w.run(2500);
  ok('poker 3인: 시간이 다 돼 넘어간 라운드도 되감기지 않는다', r1 === 1 && a.see().round === 1 && c.see().round === 1, [r1, see(a), see(c)]);

  // 3인: 앞서던 사람이 나가면 순위에서 빠진다. 남은 둘은 끝까지 한다
  for (let seed = 1; seed < 12; seed++) {
    ({ w, ds } = await play('poker', 3, {}, seed));
    await round(w, ds); await round(w, ds);
    const sc = ds[0].see().score, lead = sc.indexOf(Math.max(...sc));
    if (sc.filter(x => x === sc[lead]).length > 1 || sc[lead] < 2) continue;
    const rest = ds.filter((d, i) => i !== lead);
    ds[lead].mod.leave(); await w.run(2500);
    await round(w, rest);
    const o = rest.map(d => d.outcome()).sort().join();
    ok('poker 3인: 앞서다 나간 사람은 우승에서 빠진다', rest[0].see().phase === 'end' && (o === 'lose,win' || o === 'draw,draw'), see(rest[0]) + ' ' + o + ' ' + rest[0].text().slice(0, 60));
    ok('poker 3인: 결과 제목에 나간 사람이 없다', !!rest[0].res && !rest[0].res.title.includes(ds[lead].name), rest[0].res && rest[0].res.title);
    break;
  }

  // 3인: 탭을 닫은 사람은 3분 뒤 빼고 계속한다. 방장이 없어도 늦게 온 관전 화면이 같은 판을 본다
  ({ w, ds } = await play('poker', 3)); [a, b, c] = ds;
  a.shut(); await w.run(4.5 * MIN);
  await round(w, [b, c]);
  ok('poker 3인: 탭을 닫은 방장을 빼고 계속한다', b.see().round === 1 && c.see().round === 1, [see(b), see(c)]);
  const s = await watcher(w, 'poker');
  ok('poker 3인: 방장이 없어도 관전 화면이 같은 판을 본다', see(s) === see(b), [see(s), see(b)]);
  ok('poker 3인: 오류가 없다', noErr([b, c, s]), errOf([b, c, s]));
};

T.wall = async () => {
  await oneWinner('wall', { lim: 3 }, 'lose');
  await oneWinner('wall', { lim: 3 }, 'sleep');
  const fast = ds => ds.forEach(d => { d.g.__wlLimitMs = 600; });
  const walls = d => (d.painted.board.match(/wlw [hv] on/g) || []).length;

  // 2인: 끝난 뒤 이긴 사람이 나가도 결과는 그대로다
  for (let seed = 1; seed < 9; seed++) {
    const { w, ds } = await play('wall', 2, {}, seed);
    fast(ds);
    for (let i = 0; i < 400 && ds[0].see().phase !== 'end'; i++) await w.run(300);
    const e = ds[0].see();
    if (e.phase !== 'end' || e.winners.length !== 1) continue;
    await w.run(8000);
    const lead = e.winners[0], other = ds[1 - lead], was = other.outcome();
    ds[lead].mod.leave(); await w.run(2500);
    ok('wall 2인: 끝난 뒤 이긴 사람이 나가도 결과가 그대로다', other.see().winners.join() === String(lead) && was === 'lose' && other.outcome() === 'lose', was + ' → ' + other.outcome() + ' ' + other.see().winners);
    break;
  }

  // 3인: 한 명이 나가도 이미 둔 수는 그대로이고 남은 둘이 끝까지 둔다
  const { w, ds } = await play('wall', 3);
  fast(ds);
  for (let i = 0; i < 200 && ds[0].see().turn < 9; i++) await w.run(200);
  ds.forEach(d => { d.g.__wlLimitMs = 60000; });
  await w.run(300);
  const p = ds[0].see(), q = (p.mover + 1) % 3, rest = ds.filter((d, i) => i !== q), n = walls(rest[0]);
  ds[q].mod.leave(); await w.run(2500);
  ok('wall 3인: 한 명이 나가도 되감기지 않는다', p.turn >= 9 && rest.every(d => d.see().turn >= p.turn && walls(d) >= n), [p.turn, n, rest.map(d => d.see().turn + ':' + walls(d))]);
  fast(rest);
  for (let i = 0; i < 400 && rest[0].see().phase !== 'end'; i++) await w.run(300);
  await w.run(8000);
  ok('wall 3인: 남은 두 사람이 끝까지 두고 결과가 같다', rest[0].see().phase === 'end' && rest[0].see().winners.join() === rest[1].see().winners.join(), rest.map(d => d.see().phase + d.see().winners));
  ok('wall 3인: 나간 사람은 승자가 되지 않는다', rest[0].see().winners.length > 0 && !rest[0].see().winners.includes(q), rest[0].see().winners + ' / 나간 자리 ' + q);
  ok('wall: 오류가 없다', noErr(ds), errOf(ds));

  // 3인: 자기 차례에 3분 넘게 잠들어 빠진 사람이 깨어나 나가도, 남은 두 사람이 이어 둔 판은 되감기지 않는다
  for (const wait of [30, 250]) {
    const { w, ds } = await play('wall', 3, {}, 5), [a, b, c] = ds, at = d => d.see().phase + d.see().turn + ':' + walls(d);
    fast(ds);
    for (let i = 0; i < 300 && a.see().turn < 9; i++) await w.run(200);
    ds.forEach(d => { d.g.__wlLimitMs = 60000; });
    for (let i = 0; i < 400 && a.see().mover !== 1; i++) await w.run(1000);
    b.sleep(); await w.run(5 * MIN);
    const turn = a.see().turn, lost = JSON.stringify(a.sent().lost);
    b.wake(); await w.run(wait);
    b.mod.leave(); await w.run(2500);
    ok('wall 3인: 잠들어 빠진 사람이 깨어나 ' + wait + 'ms 뒤 나가도 되감기지 않는다', lost !== '{}' && JSON.stringify(a.sent().lost) === lost && a.see().turn >= turn && at(a) === at(c) && noErr(ds), turn + ' → ' + at(a) + ' ' + at(c) + ' ' + errOf(ds));
  }
};

T.omok = async () => {
  await oneWinner('omok', { lim: 3 }, 'lose');
  await oneWinner('omok', { lim: 3 }, 'sleep');
  // 단계 시간 3분을 둘 다 가만히 흘려보내도 이탈패가 아니다
  let bad = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const { w, ds } = await play('omok', 2, { lim: 3 }, seed);
    w.lag = 40 + seed * 20;
    await w.run(6.2 * MIN);
    if (ds.some(d => d.see().phase === 'end')) bad++;
  }
  ok('omok: 단계 시간 3분을 다 써도 이탈패가 되지 않는다', bad === 0, bad + '/6판');

  // 커밋 없이 배팅만 올리는 변조 기기에게 배팅이 새지 않는다
  const { w, ds: [a, b] } = await play('omok', 2, { lim: 3 });
  const sel = a.see().selector === 0 ? a : b;
  sel.click('cell', { r: '7', c: '6' }); sel.click('cell', { r: '7', c: '8' }); sel.click('confirmpick'); await w.run(600);
  a.click('pre', { p: 'f0' }); a.click('submitbid'); await w.run(600);
  ok('omok: 상대가 내기 전에는 내 배팅을 올리지 않는다', JSON.stringify(a.sent().rec.b || {}) === '{}', JSON.stringify(a.sent().rec.b));
  const base = b.sent(), topic = b.clients[0].will;
  b.off = true;
  const forge = async r => {
    const q = JSON.parse(JSON.stringify(base));
    Object.assign(q.rec, r); base.rec.v = q.rec.v = (base.rec.v || 0) + 5;
    a.clients[0].fire('message', topic, JSON.stringify({ t: w.now + 1, p: q }));
    await w.run(600);
  };
  await forge({ c: { 0: 'junk' } });
  const mine = (a.sent().rec.b || {})[0] || [4, 3, 3];
  await forge({ c: {}, b: { 0: [1, mine[1] + 1, mine[2] + 1] }, s: {} });
  ok('omok: 커밋과 맞지 않는 배팅은 받아들이지 않는다', a.see().round === 0, '라운드 ' + a.see().round);
};

for (const game of ['cube', 'rect']) T[game] = async () => {
  const see = d => { const p = d.see(); return p.phase + ' r' + p.round + ' ' + p.score; };
  const solve = async (w, d) => { for (const ch of String(d.see().total)) d.click('key', { k: ch }); d.click('key', { k: 'ok' }); await w.run(500); };
  const next = async (w, ds) => { for (const d of ds) d.click('next'); await w.run(500); };

  // 이탈 뒤 새로고침해도 지난 라운드 점수가 그대로다(손님·방장 모두)
  for (const who of [2, 0]) {
    const { w, ds } = await play(game, 3), [a, b, c] = ds;
    await w.run(3000);
    b.mod.leave(); await w.run(1500);
    await solve(w, a); await solve(w, c); await next(w, [a, c]);
    const score = a.see().score.join(), other = who ? a : c;
    const r = await reload(w, game, ds[who]);
    ok(game + ' 3인: 이탈 뒤 ' + (who ? '손님' : '방장') + '이 새로고침해도 점수가 그대로다', r.see().score.join() === score && r.see().round === 1, see(r) + ' / ' + score);
    await w.run(100000);
    ok(game + ' 3인: 100초 뒤에도 두 화면이 같다', see(r) === see(other), [see(r), see(other)]);
    ok(game + ' 3인: 오류가 없다', noErr([a, c, r]), errOf([a, c, r]));
  }

  // 끝난 뒤 이긴 사람이 나가도 결과는 그대로다
  {
    const { w, ds: [a, b] } = await play(game, 2);
    for (let r = 0; r < 3; r++) { await w.run(4000); await solve(w, b); await w.run(3000); await solve(w, a); if (r < 2) await next(w, [a, b]); }
    if (a.see().phase !== 'end') await next(w, [a, b]);
    const was = a.see().winners.join();
    b.mod.leave(); await w.run(2500);
    ok(game + ' 2인: 끝난 뒤 이긴 사람이 나가도 결과가 그대로다', was === '1' && a.see().winners.join() === '1' && a.outcome() === 'lose', was + ' → ' + a.see().winners + ' ' + a.outcome());
  }

  // 게임 중 방장이 탭을 닫아도 남은 두 사람이 끝까지 한다
  {
    const { w, ds: [a, b, c] } = await play(game, 3);
    await w.run(3000);
    a.shut();
    for (let i = 0; i < 40 && b.see().phase !== 'end'; i++) {
      for (const d of [b, c]) if (d.see().phase === 'play') await solve(w, d);
      await next(w, [b, c]);
      await w.run(20000);
    }
    ok(game + ' 3인: 방장이 탭을 닫아도 남은 두 사람이 끝까지 한다', b.see().phase === 'end' && see(b) === see(c), [see(b), see(c)]);
    ok(game + ' 3인: 나간 방장은 승자가 아니다', !b.see().winners.includes(0) && b.see().winners.length > 0, b.see().winners);
    ok(game + ' 3인: 방장이 없어도 오류가 없다', noErr([b, c]), errOf([b, c]));
  }

  // 3분 넘게 잠들었다 돌아온 사람 때문에 지난 라운드가 다시 열리지 않는다
  {
    const { w, ds: [a, b, c] } = await play(game, 3);
    await w.run(3000);
    c.sleep(); await solve(w, a); await solve(w, b); await w.run(3.3 * MIN);
    await next(w, [a, b]);
    const at = see(a);
    c.wake(); await w.run(12000);
    ok(game + ' 3인: 돌아온 사람 때문에 지난 라운드가 다시 열리지 않는다', a.see().round === 1 && see(a) === at && see(b) === at, [at, see(a), see(b)]);
    ok(game + ' 3인: 돌아온 사람도 같은 판을 본다', c.see().round === a.see().round && c.see().score.join() === a.see().score.join(), [see(c), see(a)]);
    ok(game + ' 3인: 돌아온 기기에 오류가 없다', noErr([c]), errOf([c]));
  }
};

T.roulette = async () => {
  const set = (ds, o) => ds.forEach(d => Object.assign(d.g, o));
  const LONG = { __rrLimitMs: 60 * MIN, __rrStepMs: 1 };
  const strip = h => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const log = d => strip(/<div class="rrlog"[^>]*>.*?<\/table>/.exec(d.painted.board)[0]);   // 기록표. 못 찾으면 멈춘다
  const say = d => strip((/<p class="rrsay">.*?<\/p>/.exec(d.painted.board) || [''])[0]);
  const at = d => { const p = d.see(); return p.phase + ' ' + p.turn + ' ' + JSON.stringify(p.score); };
  const same = ds => ds.every(d => at(d) === at(ds[0]) && (ds[0].see().phase !== 'end' || log(d) === log(ds[0])));
  const mine = d => { const p = d.see(); return p.phase === 'play' && p.mover >= 0 && p.mover === p.me && !p.left[p.me]; };
  const move = (d, k, v) => { d.click('kind', { k }); d.click('opt', { v: String(v) }); d.click('ok'); };
  const rec = d => JSON.stringify(d.sent().rec);
  // 누군가의 차례가 될 때까지 기다린다
  const turnOf = async (w, ds) => { for (let i = 0; i < 400; i++) { const d = ds.find(mine); if (d || ds[0].see().phase === 'end') return d; await w.run(250); } };
  const until = async (w, ds, f, k, v) => { for (let i = 0; i < 120; i++) { const d = await turnOf(w, ds); if (!d || f(d)) return d; move(d, k || 'o', v || 0); await w.run(500); } };
  const toEnd = async (w, ds) => { set(ds, { __rrLimitMs: 150 }); for (let i = 0; i < 300 && ds.some(d => d.see().phase !== 'end'); i++) await w.run(1000); await w.run(3000); };
  const open = async (n, seed, o) => { const r = await play('roulette', n, {}, seed); set(r.ds, o || LONG); await r.w.run(4000); return r; };
  const outs = d => (d.res ? (d.res.list.match(/<b>나감<\/b>/g) || []).length : -1);
  const prefix = (d, n) => d.see().phase === 'end' ? JSON.stringify(cells(d).slice(0, n)) : '';
  // 끝난 판의 기록표를 차례 순서로 편다
  const cells = d => [...d.painted.board.matchAll(/<tr><th scope="row">(\d+)<\/th>(.*?)<\/tr>/g)].reverse().flatMap(m => {
    const td = [...m[2].matchAll(/<td[^>]*>(.*?)<\/td>/g)].map(x => strip(x[1])), r = m[1] - 1;
    return [0, 1, 2, 3, 4, 5].map(i => td[(r + i) % 6]);
  });

  // 6명 모두 시작한다(2명은 공통 검사가 본다)
  {
    const { w, ds } = await open(6, 3);
    ok('roulette 6인: 모두 같은 판에서 시작하고 자리가 서로 다르다', same(ds) && ds.every(d => d.see().phase === 'play' && d.see().n === 6) && new Set(ds.map(d => d.see().mySeat)).size === 6, ds.map(at));
    await toEnd(w, ds);
    ok('roulette 6인: AI 없이 끝까지 가고 두 명만 진다', same(ds) && ds.map(d => d.outcome()).sort().join() === 'lose,lose,win,win,win,win' && noErr(ds), ds.map(d => at(d) + d.outcome()) + errOf(ds));
  }

  // 한 명이 나가면 AI가 잇고, 관전까지 같은 판을 본다
  {
    const { w, ds } = await open(3), s = await watcher(w, 'roulette'), [a, b, c] = ds;
    set([s], LONG);
    await until(w, ds, d => d === b && a.see().turn > 8);
    const t = a.see().turn;
    b.mod.leave(); await w.run(2500);
    ok('roulette 3인: 한 명이 나가면 그 차례부터 AI가 둔다', a.see().turn > t && a.see().left.filter(Boolean).length === 1 && at(a) === at(c), [t, at(a), at(c)]);
    ok('roulette 3인: 나간 뒤에도 관전 화면이 같은 판을 본다', at(s) === at(a), [at(s), at(a)]);
    await toEnd(w, [a, c]); await w.run(5000);
    ok('roulette 3인: 남은 사람과 관전이 같은 기록으로 끝난다', a.see().phase === 'end' && same([a, c, s]), [a, c, s].map(at));
    ok('roulette 3인: 나간 사람은 맨 아래 "나감"이다', outs(a) === 1 && outs(c) === 1 && /<b>나감<\/b>(?!.*<li)/.test(a.res.list), a.res && a.res.list);
    ok('roulette 3인: 관전 화면에는 결과 팝업·전적이 없다', !s.res && noErr([...ds, s]), errOf([...ds, s]));
  }

  // 3분 넘게 잠들었거나 끊긴 사람이 돌아와 바로 나가도, 이미 지나간 수가 바뀌지 않는다
  for (const [how, back, wait] of [['sleep', 'wake', 30], ['sleep', 'wake', 250], ['lose', 'regain', 300], ['lose', 'regain', 4200]]) {
    const { w, ds } = await open(3, 5), [a, b, c] = ds, t = 'roulette 3인: ' + (how === 'sleep' ? '잠들었다' : '끊겼다') + ' 돌아와 ' + wait + 'ms 뒤 나가도 ';
    await until(w, ds, d => d === b && a.see().turn > 8);
    set([b], { __rrLimitMs: 60000 });
    b[how](); await w.run(4 * MIN);
    await until(w, [a, c], d => d.see().turn > 26);
    const lost = () => JSON.stringify(a.sent().lost), before = lost(), turn = a.see().turn;
    b[back](); await w.run(wait);
    b.mod.leave(); await w.run(6000);
    ok(t + '이미 둔 수가 바뀌지 않는다', before !== '{}' && lost() === before && JSON.stringify(c.sent().lost) === before && a.see().turn >= turn, before + ' → ' + lost());
    await toEnd(w, [a, c]);
    ok(t + '남은 두 화면이 같다', a.see().phase === 'end' && same([a, c]) && noErr(ds), [at(a), at(c), errOf(ds)]);
  }

  // 마지막 수를 한 기기만 받은 채로 사라져도 하나로 모인다
  {
    const { w, ds } = await open(3, 9), s = await watcher(w, 'roulette'), [a, b, c] = ds;
    set([s], LONG);
    await until(w, ds, d => d === b && a.see().turn > 6);
    a.lose(); await w.run(300);
    move(b, 'r', 1); await w.run(300);
    const v = JSON.parse(rec(b)).v;
    b.shut(); await w.run(5000);
    a.regain(); await w.run(4 * MIN);
    const got = d => Object.values(d.sent().lost).map(r => r.v).join();
    ok('roulette 3인: 기기마다 다르게 받은 마지막 기록이 큰 쪽으로 모인다', got(a) === String(v) && got(c) === String(v) && at(a) === at(c), [v, got(a), got(c), at(a), at(c)]);
    await toEnd(w, [a, c]); await w.run(5000);
    ok('roulette 3인: 모인 뒤 끝까지 같은 판이다', a.see().phase === 'end' && same([a, c, s]) && noErr([a, c, s]), [a, c, s].map(at) + errOf([a, c, s]));
  }

  // 빠진 사람이 돌아오면 공개된 것만 구경하고, 진 것으로 끝난다
  {
    const { w, ds } = await open(3, 4), s = await watcher(w, 'roulette'), [a, b, c] = ds;
    set([s], LONG);
    await until(w, ds, d => d === b && a.see().turn > 6, 'h');
    b.lose(); await w.run(4 * MIN);
    await until(w, [a, c], d => d.see().turn > 20, 'h');
    b.regain(); await w.run(9000);
    ok('roulette 3인: 빠졌다 돌아온 사람은 구경만 한다', /이번 판에서 빠졌어요/.test(b.text()) && !mine(b) && at(b) === at(a), at(b) + ' ' + at(a) + ' ' + b.text().slice(0, 60));
    ok('roulette 3인: 빠진 사람은 관전과 같은 기록만 본다', log(b) === log(s) && !/몰래|조작 \d|패스 /.test(log(b).replace(/비공개 조사·조작·패스는/, '')), log(b));
    await toEnd(w, [a, c]); await w.run(5000);
    ok('roulette 3인: 빠진 사람의 결과는 "나감"이고 진 것이다', b.see().phase === 'end' && b.outcome() === 'lose' && outs(b) === 1 && same([a, b, c, s]), b.outcome() + ' ' + [a, b, c, s].map(at));
    ok('roulette 3인: 구경한 뒤에도 오류가 없다', noErr([...ds, s]), errOf([...ds, s]));
  }

  // 방장이 탭을 닫아도 남은 한 명이 끝까지 간다
  {
    const { w, ds: [a, b] } = await open(2, 6);
    await until(w, [a, b], d => d === a && a.see().turn > 6);
    a.shut(); await w.run(2 * MIN);
    ok('roulette 2인: 3분이 되기 전에는 끊긴 사람을 기다린다', b.see().mover === 0 && !b.see().left[0], at(b));
    await w.run(1.5 * MIN);
    ok('roulette 2인: 방장이 사라져도 이기지 않고 판이 이어진다', b.see().phase === 'play' && b.see().left[0] && b.outcome() === '', at(b));
    await toEnd(w, [b]);
    ok('roulette 2인: 남은 한 명이 끝까지 가고 방장은 "나감"이다', b.see().phase === 'end' && outs(b) === 1 && /win|lose/.test(b.outcome()) && noErr([b]), at(b) + errOf([b]));
  }

  // 둘이 서로 다른 때에 끊겨도 남은 기기와 관전이 같은 판으로 끝난다
  {
    const { w, ds } = await open(4, 11), s = await watcher(w, 'roulette'), [a, b, c, d4] = ds;
    set([s], LONG);
    await until(w, ds, d => d === b && a.see().turn > 6);
    b.shut(); await w.run(1.5 * MIN); c.lose(); await w.run(2 * MIN);
    ok('roulette 4인: 먼저 끊긴 사람만 빠진다', a.see().left.join() === 'false,true,false,false' && d4.see().left.join() === a.see().left.join(), [a.see().left, d4.see().left]);
    await until(w, [a, d4], () => a.see().mover === 2); await w.run(2.5 * MIN);
    ok('roulette 4인: 나중에 끊긴 사람도 빠진다', a.see().left.join() === 'false,true,true,false', a.see().left);
    await toEnd(w, [a, d4]); await w.run(5000);
    ok('roulette 4인: 둘이 끊겨도 남은 기기와 관전이 같은 판으로 끝난다', a.see().phase === 'end' && same([a, d4, s]) && outs(a) === 2 && noErr([a, d4, s]), [a, d4, s].map(at) + errOf([a, d4, s]));
  }

  // 숨은 정보: 비공개 조사 · 적립 · 맞바꿈 · 다른 양의 조작 가운데 무엇을 해도 남의 화면은 글자 하나 다르지 않다
  {
    const shot = async (k, v) => {
      const { w, ds } = await open(3, 8), s = await watcher(w, 'roulette'); set([s], LONG);
      const d = await until(w, ds, () => ds[0].see().turn > 9);
      s.says.length = 0; ds.forEach(x => { x.says.length = 0; });
      move(d, k, v); if (d.painted.board.includes('적립금 6이 찼어요')) { d.click('opt', { v: '2' }); d.click('ok'); }
      await w.run(1500);
      const o = [s, ...ds.filter(x => x !== d)];
      return { out: JSON.stringify(o.map(x => [x.painted, x.says, Object.assign(x.see(), { need: 0 })])), own: log(d), spec: log(s), err: errOf([...ds, s]) };
    };
    const r = [await shot('h', 0), await shot('t', 1), await shot('t', 2), await shot('t', 3)];
    ok('roulette: 비공개 행동을 무엇으로 하든 남과 관전 화면이 똑같다', r.every(x => x.out === r[0].out && !x.err) && new Set(r.map(x => x.own)).size > 2, r.map(x => x.spec));
    ok('roulette: 관전 화면에 비공개 행동의 종류가 없다', r.every(x => !/몰래|교체|쌓음|패스 /.test(x.spec.replace(/비공개 조사·조작·패스는/, ''))), r[1].spec);
  }

  // 크레딧이 바닥난 사람이 넘어가는 것도 비공개 행동으로만 보인다. 시계도 켜져 있다
  {
    const { w, ds } = await open(2, 12), s = await watcher(w, 'roulette'); set([s], LONG);
    const [a, b] = ds, credit = d => +/내 크레딧 (\d+)/.exec(d.text())[1];
    for (let i = 0; i < 30 && credit(a) > 0; i++) { const d = await turnOf(w, ds); if (!d) break; if (d === a) move(a, credit(a) >= 4 ? 'r' : 'o', credit(a) >= 4 ? 2 : 0); else move(b, 'o', 0); await w.run(400); }
    // 넘어가는 순간을 보려고 원래 속도로 돌린다
    set([a, b, s], { __rrStepMs: 0 }); s.says.length = b.says.length = a.says.length = 0;
    const seat = a.see().mySeat + 1; let clocks = 0;
    for (let i = 0; i < 400 && a.see().phase === 'play' && !a.says.some(x => /크레딧이 없어/.test(x)); i++) { const d = [b].find(mine); if (d) move(d, 'o', 0); await w.run(200); }
    for (let i = 0; i < 40 && s.see().phase === 'play' && !s.says.some(x => x.includes(seat + '번 ')); i++) { if (s.see().seat === a.see().mySeat && JSON.parse(b.ss['ssd-rr']).gKey) clocks++; await w.run(200); }
    const seen = [...s.says, ...b.says].filter(x => x.includes(seat + '번 '));
    ok('roulette: 바닥난 사람이 넘어가도 남에게는 비공개 행동으로 보인다', a.says.some(x => /크레딧이 없어/.test(x)) && seen.length > 0 && seen.every(x => /비공개 행동/.test(x)) && !/패스 /.test(log(s).replace(/·패스는/, '')), a.says.slice(-1) + ' / ' + seen + ' / ' + at(a));
    ok('roulette: 바닥난 사람의 차례에도 남의 화면에 시계가 간다', clocks > 0, clocks);
    ok('roulette: 바닥난 뒤에도 오류가 없다', noErr([a, b, s]), errOf([a, b, s]));
  }

  // 6이 찬 뒤 새로고침해도 다른 행동으로 바꿀 수 없다. 맞바꿀 칸만 고르고, 시간이 끝나면 저절로 고른다
  for (const auto of [false, true]) {
    const { w, ds } = await open(2, 13), t = 'roulette: 6이 찬 뒤 ' + (auto ? '시간이 끝나면 ' : '새로고침해도 ');
    const full = d => d.painted.board.includes('적립금 6이 찼어요!');
    let d = null;
    for (let i = 0; i < 30; i++) { d = await turnOf(w, ds); if (!d) break; move(d, 't', 3); if (full(d)) break; await w.run(500); }
    const other = ds.find(x => x !== d), i = ds.indexOf(d), turn = other.see().turn, was = rec(d);
    const r = ds[i] = await reload(w, 'roulette', d);
    r.click('kind', { k: 'r' }); r.click('opt', { v: '1' }); await w.run(300);
    if (!auto) {
      ok(t + '맞바꿀 칸 고르기가 그대로다', full(r) && mine(r) && rec(r) === was && other.see().turn === turn, r.text().slice(0, 200));
      r.click('opt', { v: '4' }); r.click('ok');
    } else r.g.__rrLimitMs = 1000;
    await w.run(1500);
    r.g.__rrLimitMs = 60 * MIN;
    const m = JSON.parse(rec(r)).m[turn] || [];
    ok(t + (auto ? '맞바꿀 칸을 저절로 고른다' : '고른 칸으로 조작이 끝난다'), m[0] === 't' && m[1] === 3 && (auto ? m.length === 3 : m[2] === 4) && other.see().turn > turn && noErr([r, other]), JSON.stringify(m) + errOf([r, other]));
  }

  // 새로고침한 사람과 늦게 온 관전은 곧바로 지금 판을 본다(보여 주는 속도는 원래대로). 내 시간은 이어진다
  {
    const { w, ds } = await open(4, 14), [a, b, c] = ds;
    // 방장은 아직 한 번도 두지 않은 때
    const early = await until(w, ds, d => d === a);
    set(ds, { __rrStepMs: 0, __rrLimitMs: 60000 });
    const s0 = await watcher(w, 'roulette');
    ok('roulette: 방장이 아직 안 뒀어도 늦게 온 관전이 바로 지금 판을 본다', !!early && a.see().turn > 0 && at(s0) === at(a), [at(s0), at(a)]);
    set(ds, LONG);
    await until(w, ds, d => d === c && a.see().turn > 20);
    set(ds, { __rrStepMs: 0, __rrLimitMs: 60000 }); await w.run(20000);
    const gAt = JSON.parse(c.ss['ssd-rr']).gAt, c2 = await reload(w, 'roulette', c), s = await watcher(w, 'roulette');
    ok('roulette: 새로고침한 사람이 바로 지금 판을 본다', at(c2) === at(a) && mine(c2), [at(c2), at(a)]);
    ok('roulette: 새로고침해도 내 차례 시간이 이어진다', JSON.parse(c2.ss['ssd-rr']).gAt === gAt, [gAt, JSON.parse(c2.ss['ssd-rr']).gAt]);
    ok('roulette: 늦게 온 관전이 바로 지금 판을 본다', at(s) === at(a), [at(s), at(a)]);
    // 나간 사람이 있는 판에 늦게 온 관전
    set([a, b, c2, ds[3]], LONG);
    b.mod.leave(); await w.run(3000);
    await until(w, [a, c2, ds[3]], d => d === a && a.see().turn > 36);
    set([a, c2, ds[3]], { __rrStepMs: 0 });
    const s2 = await watcher(w, 'roulette');
    ok('roulette: 나간 사람이 있어도 늦게 온 관전이 바로 지금 판을 본다', a.see().phase === 'play' && at(s2) === at(a), [at(s2), at(a)]);
    ok('roulette: 늦게 온 뒤에도 오류가 없다', noErr([a, b, c2, s, s0, s2]), errOf([a, b, c2, s, s0, s2]));
  }

  // 자리에 앉지 않은 사람이 진행 중인 방에 들어와도, 두던 사람 화면이 AI의 수를 건너뛰지 않는다
  {
    const go = async stranger => {
      const { w, ds } = await open(2, 21), [a] = ds, { seatOf } = a.mod.rules, seats = ds.map(d => d.see().mySeat);
      const d = await until(w, ds, () => [1, 2, 3, 4].every(i => !seats.includes(seatOf(a.see().turn + i))));
      const t = a.see().turn;
      set(ds, { __rrStepMs: 0 }); move(d, 'o', 0);
      if (stranger) device(w, 'roulette', '낯선').mod.start('B', 'abcd', {});
      await w.run(2700);
      return [t, ...ds.map(x => x.see().turn)].join();
    };
    const alone = await go(false), joined = await go(true);
    ok('roulette: 낯선 사람이 들어와도 AI의 수를 한 걸음씩 그대로 보여 준다', alone === joined && +alone.split(',')[1] < +alone.split(',')[0] + 4, alone + ' / ' + joined);
  }

  // 새 게임: 모두 새 판으로 넘어가고 나간 사람은 없다
  {
    const { w, ds } = await open(3, 15), s = await watcher(w, 'roulette'), [a, b, c] = ds; set([s], LONG);
    await until(w, ds, d => d === c);
    b.mod.leave(); await w.run(2500);
    await toEnd(w, [a, c]); await w.run(5000);
    const seed = a.sent().seed;
    a.click('again'); await w.run(1500);
    ok('roulette 새 게임: 나간 사람은 새 대기실에 없다', a.see().phase === 'lobby' && !a.text().includes(NAMES[1]) && !c.text().includes(NAMES[1]), a.text());
    a.click('go'); set([a, c, s], LONG); await w.run(3000);
    ok('roulette 새 게임: 모든 기기가 같은 새 판을 본다', [a, c, s].every(d => d.see().phase === 'play' && d.see().n === 2 && !d.see().left.some(Boolean) && at(d) === at(a)) && a.sent().seed !== seed && !a.text().includes(NAMES[1]) && noErr([a, c, s]), [a, c, s].map(at) + errOf([a, c, s]));
  }

  // 먼저 다 본 사람이 결과를 보고 나가도, 아직 보고 있는 사람 화면에서 "나감"이 되지 않는다
  {
    const { w, ds } = await open(2, 16), [a, b] = ds;
    set([a], { __rrStepMs: 1500 }); set([b], { __rrStepMs: 1 });
    for (let i = 0; i < 900 && b.see().phase !== 'end'; i++) { const d = ds.find(mine); if (d) move(d, 'r', 1), move(d, 'o', 0); await w.run(500); }
    const early = a.see().phase, res = b.outcome();
    b.mod.leave(); await w.run(2 * MIN);
    ok('roulette 2인: 먼저 결과를 보고 나간 사람은 "나감"이 아니다', b.sent && early !== 'end' && /win|lose/.test(res) && a.see().phase === 'end' && outs(a) === 0, early + ' ' + at(a) + ' ' + outs(a));
    const s = await watcher(w, 'roulette');
    ok('roulette 2인: 그 뒤에 온 관전도 같은 결과를 본다', same([a, s]) && noErr([a, s]), [at(a), at(s), errOf([a, s])]);
  }

  // 격발을 보는 중에는 승패가 이미 정해져 있다. 그때 나간 사람은 "나감"이 아니고, 먼저 본 사람과 나중에 본 사람의 결과가 같다
  {
    const { w, ds } = await open(3, 17), [a, b, c] = ds;
    set([a], { __rrStepMs: 1500 }); set([b], { __rrStepMs: 700 });
    for (let i = 0; i < 900 && b.see().phase !== 'fire'; i++) { const d = ds.find(mine); if (d) move(d, 'r', 1), move(d, 'o', 0); await w.run(200); }
    await w.run(1500);
    const was = [a, b, c].map(d => d.see().phase);
    b.mod.leave(); await w.run(MIN);
    const list = d => (d.res ? strip(d.res.list) : '');
    ok('roulette 3인: 격발 중에 나간 사람도 모두에게 같은 결과로 남는다', was[1] === 'fire' && was[2] === 'end' && a.see().phase === 'end' && outs(a) === 0 && outs(c) === 0 && same([a, c]) && noErr([a, c]), was + ' ' + list(a) + ' / ' + list(c));
  }

  // 잠든 사이 판이 끝나고 다른 사람이 나갔어도, 깨어난 사람이 같은 결과를 본다
  {
    const { w, ds } = await open(3, 18), [a, b, c] = ds;
    const credit = () => +/내 크레딧 (\d+)/.exec(c.text())[1];
    for (let i = 0; i < 90 && credit() > 0; i++) { const d = await turnOf(w, ds); if (!d) break; if (d === c && credit() >= 4) move(d, 'r', 2); else move(d, 'o', 0); await w.run(400); }
    c.sleep();
    for (let i = 0; i < 90 && a.see().phase !== 'end' && !a.see().left[2]; i++) { const d = await turnOf(w, [a, b]); if (d) move(d, 'o', 0); await w.run(400); }
    const early = a.see().phase, left = a.see().left[2];
    b.mod.leave(); await w.run(5000);
    c.wake(); await w.run(4 * MIN);
    ok('roulette 3인: 잠든 사이 끝난 판도 깨어나면 같은 결과다', early === 'end' && !left && same([a, c]) && outs(c) === 0 && noErr(ds), [early, left, at(a), at(c), errOf(ds)]);
  }

  // 잠시 멈춤: 멈춘 동안 판이 나아가지 않고, 다시 시작하면 바로 이어진다
  {
    const { w, ds } = await open(2, 17), [a, b] = ds;
    await until(w, ds, d => d === a && a.see().turn > 3);
    set(ds, { __rrStepMs: 5000 });
    // 사람 차례가 아닌 때(AI가 둘 때)를 찾아 멈춘다
    for (let i = 0; i < 40; i++) { const d = ds.find(mine); if (!d) break; move(d, 'o', 0); await w.run(300); }
    const t = ds.map(d => d.see().turn); let on = true;
    ds.forEach(d => { d.g.SSDUX.isPaused = () => on; });
    b.lose(); await w.run(20000); b.regain(); await w.run(30000);
    ok('roulette 잠시 멈춤: 멈춘 동안 AI가 두지 않는다', ds.every((d, i) => d.see().turn === t[i] && d.see().mover < 0), [t, ds.map(at)]);
    on = false; ds.forEach(d => d.mod.shiftTime(50000)); await w.run(6000);
    ok('roulette 잠시 멈춤: 다시 시작하면 바로 이어진다', ds.every((d, i) => d.see().turn > t[i]) && noErr(ds), [t, ds.map(at)] + errOf(ds));
  }
};

/* 재대국: 시간 초과만으로 끝난 판과 누가 나간 판 뒤에 방장이 새 게임을 열면 모든 화면이 같은 새 판으로 넘어간다 */
async function rematch(game) {
  const n = game === 'link' || game === 'omok' ? 2 : 3, t = game + ' 재대국: ';
  const { w, ds } = await play(game, n), s = await watcher(w, game), last = ds[n - 1], all = [...ds, s];
  const quick = { __pkMemMs: 300, __pkPickMs: 300, __wdPickMs: 900, __wdHintMs: 900, __wdGuessMs: 900, __wlLimitMs: 150, __omLimitMs: 300, __ssdLimitMs: 900, __ssdProofMs: 900, __rrLimitMs: 150, __rrStepMs: 1 };
  const phases = () => all.map(d => d.see().phase) + ' ' + (errOf(all) || '');
  const finish = async devs => {
    all.forEach(d => Object.assign(d.g, quick));
    for (let i = 0; i < 500 && devs.some(d => d.see().phase !== 'end'); i++) { devs.forEach(d => ['revall', 'next', 'resok'].forEach(x => d.click(x))); await w.run(1000); }
    await w.run(12000);
  };
  const renew = async () => {
    const b = ds[0].res && ds[0].res.actions.find(x => /다음 게임|한 판 더/.test(x.label));
    if (b) b.onClick();
    await w.run(1500);
    return !!b;
  };
  const go = async () => {
    if (/lobby/.test(ds[0].see().phase)) ds[0].click(game === 'cube' || game === 'rect' ? 'start' : 'go');
    await w.run(1500);
  };
  const same = () => { const k = d => { const p = d.see(); return p.phase + JSON.stringify(p.score); }; return !/end|lobby|wait|full|오류/.test(phases()) && all.every(d => k(d) === k(ds[0])); };

  await finish(ds);
  ok(t + '아무도 누르지 않아도 시간만으로 끝까지 가고 결과가 같다', all.every(d => d.see().phase === 'end' && JSON.stringify(d.see().score) === JSON.stringify(ds[0].see().score)), phases());
  all.forEach(d => Object.keys(quick).forEach(k => { delete d.g[k]; }));
  ok(t + '방장에게 새 게임 단추가 있다', await renew(), ds[0].res && ds[0].res.title);
  await go();
  ok(t + '모든 화면이 같은 새 판을 본다', same(), phases());

  // 나갔던 사람이 새 게임 전에 돌아온 경우와, 새 게임을 연 뒤 돌아온 경우. 큐브·네모는 새 게임이 바로 시작해 뒤의 것이 없다
  for (const before of game === 'cube' || game === 'rect' ? [true] : [true, false]) {
    last.mod.leave(); await w.run(2500);
    if (n > 2) await finish(ds.slice(0, 2));
    all.forEach(d => Object.keys(quick).forEach(k => { delete d.g[k]; }));
    const back = async () => { last.mod.start('B', 'abcd', {}); await w.run(3000); };
    if (before) await back();
    await renew();
    if (!before) await back();
    await go();
    ok(t + '나갔던 사람이 새 게임 ' + (before ? '전' : '뒤') + '에 돌아와도 다시 함께한다', same() && !/빠졌어요|나감/.test(all.map(d => d.text()).join()), phases());
  }
  ok(t + '오류가 없다', noErr(all), errOf(all));
}

/* 판에서 빠져 구경하는 사람과 관전 화면: 남은 사람이 말없이 사라져도 끝없이 기다리지 않고, 다시 보이면 이어서 구경한다 */
async function onlooker(game) {
  if (!/poker|wall|cube|rect|roulette/.test(game)) return;
  const t = game + ' 3인, 빠져서 구경하는 사람: ', { w, ds } = await play(game, 3), s = await watcher(w, game), [a, b, c] = ds;
  // 큐브·네모는 라운드 시간만으로도 판이 끝나므로 길게 잡아 둔다
  [...ds, s].forEach(d => Object.assign(d.g, { __cbTimeMs: 60 * MIN, __rtTimeMs: 60 * MIN, __pkPickMs: 60 * MIN, __wlLimitMs: 60 * MIN, __rrLimitMs: 60 * MIN, __rrStepMs: 1 }));
  c.lose(); await w.run(4 * MIN); c.regain(); await w.run(9000);
  const playing = d => !/end|lobby|wait|full|오류/.test(d.see().phase);
  ok(t + '남은 두 사람의 판을 본다', [a, b, c, s].every(playing), [a, b, c, s].map(d => d.see().phase));
  a.sleep(); b.sleep(); await w.run(4 * MIN);
  ok(t + '남은 사람이 모두 3분 넘게 안 보이면 끝난 화면이 나온다', c.see().phase === 'end' && s.see().phase === 'end' && c.outcome() === 'lose', [c, s].map(d => d.see().phase) + ' ' + c.outcome());
  a.wake(); b.wake(); await w.run(9000);
  ok(t + '남은 사람이 다시 보이면 이어서 구경한다', [a, b, c, s].every(playing) && /빠졌어요|나감/.test(c.text()), [a, b, c, s].map(d => d.see().phase));
  ok(t + '빠진 사람의 판단은 남은 사람에게 퍼지지 않는다', !a.sent().lost[a.sent().pid], JSON.stringify(Object.keys(a.sent().lost)));
  b.shut(); await w.run(4 * MIN);
  ok(t + '혼자 남은 사람과 같은 결과를 본다', a.see().phase === c.see().phase && a.see().phase === s.see().phase, [a, c, s].map(d => d.see().phase));
  ok(t + '오류가 없다', noErr([a, c, s]), errOf([a, c, s]));
}

/* 변조한 상태가 섞여 들어와도 판이 멈추지 않는다 */
async function junk(game) {
  const { w, ds } = await lobby(game, 2);
  const evil = device(w, game, '변조'), room = evil.g.SSDRoom.join(JSON.parse(JSON.stringify(ds[0].room())));
  await w.run(500);
  (await room).presence({ g: ds[0].sent().g, code: 'abcd', role: 'B', pid: 'zz', name: { toString: 1, valueOf: 1 }, ep: { valueOf: 1 }, rec: { v: { toString: 1 } } });
  await w.run(1500);
  ds[0].click(game === 'cube' || game === 'rect' ? 'start' : 'go');
  await w.run(1500);
  ok(game + ': 이상한 값을 올리는 기기가 있어도 시작된다', ds.every(d => !/lobby|wait|full|오류/.test(d.see().phase)) && noErr(ds), ds.map(d => d.see().phase) + ' ' + errOf(ds));
}

/* 보관 기록: 3분 넘게 지난 것은 없는 사람으로 보고, 그보다 새것은 받아들인다. 게임 중 새로고침해도 판은 그대로다 */
async function stale(game) {
  if (game === 'link') for (const [min, seen] of [[4, 0], [1, 1]]) {
    const w = new World(); w.kept = {};
    const a = device(w, game, '방장'), ja = a.g.SSDRoom.join('ssd-lobby');
    await w.run(1500);
    (await ja).presence({ g: 'room', code: 'abcd' });
    await w.run(1500);
    a.shut(); await w.run(min * MIN);
    const b = device(w, game, '손님'), jb = b.g.SSDRoom.join('ssd-lobby');
    await w.run(1500);
    const got = (await jb).peers().filter(p => p.presence && p.presence.g === 'room').length;
    ok('서버에 남은 ' + min + '분 지난 방은 목록에 ' + (seen ? '보인다' : '안 보인다'), got === seen, got);
  }
  const { w, ds: [a0, b] } = await lobby(game, 2);
  w.kept = {};
  a0.g.__rrLimitMs = b.g.__rrLimitMs = 60 * MIN;   // 기본 60초면 끊긴 사이 자동으로 둔 수로 판이 바뀐다
  a0.click(game === 'cube' || game === 'rect' ? 'start' : 'go');
  await w.run(5000);
  b.shut(); await w.run(4 * MIN);
  const pick = d => JSON.stringify([d.see().round, d.see().score, d.see().winners]), before = pick(a0);
  const a = await reload(w, game, a0);
  await w.run(5000);
  ok(game + ': 상대가 4분 넘게 끊긴 사이 새로고침해도 판이 그대로다', pick(a) === before && !/wait|lobby|full|connecting|오류/.test(a.see().phase) && !a.lists && noErr([a]), before + ' → ' + pick(a) + ' ' + errOf([a]));
}

(async () => {
  const only = process.argv.slice(2), t0 = Date.now();
  if (!only.length) {
    // 게임마다 프로세스를 따로 띄워 한꺼번에 돌린다(차례로 돌리면 50초쯤 걸린다)
    await Promise.all(Object.keys(GAMES).map(game => new Promise(done => {
      execFile(process.execPath, [__filename, game], (e, out, err) => {
        const m = /통과 (\d+) \/ 실패 (\d+)/.exec(out);
        if (err) process.stderr.write(err);
        if (m) { pass += +m[1]; fail += +m[2]; } else ok(game + ' 검사가 끝까지 돌았다', false, String(e));
        done();
      });
    })));
  } else {
    for (const game of only) for (const step of [common, junk, rematch, onlooker, stale, T[game]]) {
      try { await step(game); } catch (e) { ok(game + ' ' + (step.name || '검사') + ' 도중 멈춤', false, e.stack.split('\n').slice(0, 3).join(' ')); }
    }
  }
  console.log(`온라인 이탈·끊김: 통과 ${pass} / 실패 ${fail} (${Math.round((Date.now() - t0) / 1000)}초)`);
  process.exit(fail ? 1 : 0);
})();
