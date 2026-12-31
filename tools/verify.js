#!/usr/bin/env node
/* 자동 검수(QA) 스크립트:
   1. 정적 검사: HTML/JS 문법, 로컬 스크립트 파일 존재 및 캐시 버전 쿼리(?v=) 일치 확인
   2. 규칙 단위 검사: 컬러링크(tests/link-rules.js), 히든워드(tests/word-rules.js)
   3. 수식신호등 출제 검수: 1~4단계 누적 출제, 결정론, 식 유효성, 다양성
   4. UI·흐름 스모크 검수: 컬러링크 AI 대전(선공/후공·9×9·다양한 맵) 및 퍼즐 모드 실동작 확인 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;

function ok(name, cond, detail) {
  if (cond) {
    pass++;
    console.log('  ✓ ' + name + (detail ? ' (' + detail + ')' : ''));
  } else {
    fail++;
    console.error('  ✗ ' + name + (detail ? ' → ' + detail : ''));
  }
}

console.log('=== 1단계: 정적 · 빌드 무결성 검수 ===');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
function checkTimerWarning() {
  const i=html.indexOf('let topClockKey='),src=html.slice(i,html.indexOf('setInterval(()=>{',i));
  const noop=()=>{}, alerts=[], classes=new Set(), bodyClasses=new Set();
  const cl=set=>({toggle:(k,v)=>v?set.add(k):set.delete(k),remove:(...keys)=>keys.forEach(k=>set.delete(k))});
  const top={hidden:true,dataset:{},classList:cl(classes)};
  const bar={parentElement:{parentElement:top},firstChild:{style:{}},classList:{toggle:noop}};
  const clock={classList:{toggle:noop},textContent:''},el={topGauge:top,tgTime:clock,test:bar};
  let paused=false;
  const ux={sfx:k=>alerts.push(k),isPaused:()=>paused};
  const {setTopGauge:t,setGauge:g}=new Function('$','dclock','window','SSDUX','gauge','document',src+';return {setTopGauge,setGauge}')(
    id=>el[id],String,{SSDUX:ux},ux,()=>'',{body:{classList:cl(bodyClasses)}});
  const show=(clock,ms,label='Timer')=>t({id:'test',clock,ms,label,f:.1});
  show('phase1',20001);
  if(alerts.length||classes.has('tg-urgent'))return false;
  show('phase1',20000);
  if(alerts.length||!classes.has('tg-urgent')||top.innerHTML.includes('tgWarning'))return false;
  show('phase1',10001);
  if(alerts.length||classes.has('tg-critical')||bodyClasses.size)return false;
  show('phase1',10000);
  if(alerts.join()!=='time-warning'||!classes.has('tg-critical')||!bodyClasses.has('tg-critical'))return false;
  g('test',.1,9999);
  if(alerts.length!==1||clock.textContent!=='10000')return false;
  show('phase1',9000,'Rerendered timer');
  if(alerts.length!==2)return false;
  paused=true;g('test',.1,8000);
  if(alerts.length!==2||bodyClasses.size)return false;
  paused=false;g('test',.1,8999);
  if(alerts.length!==2)return false;
  for(let ms=8000;ms>0;ms-=1000){g('test',.1,ms);g('test',.1,ms-1);}
  if(alerts.length!==10||clock.textContent!=='1000')return false;
  g('test',0,0);
  if(classes.size||bodyClasses.size||alerts.length!==10)return false;
  show(null,9000);
  if(classes.size||bodyClasses.size||alerts.length!==10)return false;
  show('phase2',9000);
  if(alerts.length!==11)return false;
  t(null);g('test',.1,7000);
  const match=(name,needle)=>fs.readFileSync(path.join(root,name),'utf8').includes(needle);
  return alerts.length===11&&top.hidden&&!top.innerHTML&&!classes.size&&!bodyClasses.size
    && ['link','word','poker','wall','omok','cube','rect','roulette'].every((g,i)=>match(g+'.js',"id: '"+['lk','wd','pk','wl','om','cb','rt','rr'][i]+"Gauge', clock:"))
    && html.includes('@media (prefers-reduced-motion:reduce)')&&html.includes('@keyframes tg-page-pulse');
}
ok('공통 타이머: 20초 게이지, 10초부터 매초 경고음과 상단바·배경 점멸, 일시정지 및 해제',checkTimerWarning());
function checkPartialMath(){
  const a=html.indexOf('const isMathTile='), b=html.indexOf('function clearInput()',a);
  const c=html.indexOf('const SCORE_LABELS='),d=html.indexOf('function tilesInput()',c);
  const p=html.indexOf('function press(k){'), q=html.indexOf('\n\n/* ---------- 둘이(QR)',p);
  const run=new Function('KEYS','L','cur','draftTouched','esc',html.slice(a,b)+html.slice(c,d)+';return {score,mathDraft,tilesDone,keyStates,allG}');
  const x=run('0123456789+-×÷='.split(''),6,['1','','','+','','4'],[false,false,false,true,false,true],String);
  const exact=x.score('1+3=04','1+3=04'),partial=x.score('1?+?04','1+3=04');
  const tile=x.tilesDone('1?+?04',partial,true);
  const runPress=(ph,curInit,modeInit)=>{
    const sent=[],msgs=[];let shook=0;
    const fn=new Function('window','KEYS','OPS','LV','lv','L','mode','cur','draftTouched','sel','inputPhase','check','say','shake','render','fillGreens','clearInput','rcSubmit','submitOnline','submitLocal',
      html.slice(a,html.indexOf('function score(',a))+html.slice(p,q)+';press("ok");');
    fn({},'0123456789+−×÷='.split(''),['+','−','×','÷'],{1:{ops:['+','−']}},1,6,modeInit,curInit.slice(),curInit.map(()=>false),0,()=>ph,
      s=>s==='7+5=12'?'':'err', (m,cl)=>msgs.push([m,cl]), ()=>shook++, ()=>{}, ()=>{}, ()=>{},
      s=>sent.push(['race',s]), s=>sent.push(['online',s]), s=>sent.push(['local',s]));
    return {sent,msgs,shook};
  };
  const blockedSolo=runPress('play',['1','','','+','','4'],'solo');
  const blockedOnline=runPress('play',['7','+','','=','1',''],'online');
  const blockedRace=runPress('play',['7','+','5','=','1',''],'race');
  const okGuess=runPress('play',['1','+','2','+','3','+'],'solo');
  const okPrefilled=runPress('play',['7','+','5','=','1','2'],'online');
  const blockedSet=runPress('set',['7','+','5','=','1',''],'online');
  return exact==='gggggg'&&partial==='g-y-gg'&&x.score('??????','1+3=04')==='------'
    &&x.score('?++???','1+3=04')==='-gr---'&&x.mathDraft()==='???+?4'
    &&(tile.match(/role="img"/g)||[]).length===4&&!tile.includes('?')&&!tile.includes('undefined')
    &&(!x.keyStates(['1?+?04'],[partial])['?'])&&!x.allG(partial)&&!html.includes('.t.g::after{content:')
    &&!blockedSolo.sent.length&&blockedSolo.shook===1&&blockedSolo.msgs[0][0]==='칸을 모두 채워 주세요'
    &&!blockedOnline.sent.length&&blockedOnline.shook===1
    &&!blockedRace.sent.length&&blockedRace.shook===1
    &&okGuess.sent.length===1&&okGuess.sent[0][1]==='1+2+3+'
    &&okPrefilled.sent.length===1&&okPrefilled.sent[0][1]==='7+5=12'
    &&!blockedSet.sent.length&&blockedSet.shook===1;
}
ok('수식신호등 확인 빈칸 차단 · 시간 종료 시에만 입력된 칸만 채점',checkPartialMath());
const scriptMatch = html.match(/<script>\s*\{([\s\S]*?)\}\s*<\/script>/);
ok('index.html 인라인 스크립트 추출 및 문법 검사', (() => {
  if (!scriptMatch) return false;
  try { new Function(scriptMatch[1]); return true; } catch (e) { console.error(e); return false; }
})());

for (const f of ['net.js', 'ux.js', 'link.js', 'word.js', 'poker.js', 'wall.js', 'omok.js', 'cube.js', 'rect.js', 'roulette.js']) {
  const full = path.join(root, f);
  const exists = fs.existsSync(full);
  let synOk = false;
  if (exists) {
    try { execFileSync(process.execPath, ['--check', full], { stdio: 'pipe' }); synOk = true; } catch (e) {}
  }
  const tagMatch = html.match(new RegExp(`<script\\s+src="${f.replace('.', '\\.')}\\?v=([^"]+)"><\\/script>`));
  ok(`${f} 파일 존재 · JS 문법 · 캐시 버전 쿼리 확인`, exists && synOk && !!tagMatch, tagMatch ? 'v=' + tagMatch[1] : '버전 쿼리 없음');
}

const versions = [...html.matchAll(/<script\s+src="(?:net|ux|link|word|poker|wall|omok|cube|rect|roulette)\.js\?v=([^"]+)"><\/script>/g)].map(m => m[1]);
ok('모든 로컬 스크립트의 캐시 버전이 동일하다', versions.length === 10 && new Set(versions).size === 1, versions[0] || '');
ok('하단 update 시각은 스크립트 버전과 일치한다', html.includes('>update ' + versions[0] + '</time>'));
ok('게임규칙은 처음에 접혀 있고 9종 탭과 기억포커 족보가 있다', html.includes('id="ruleToggle" aria-expanded="false"')
  && (html.match(/class="rtab" role="tab"/g)||[]).length === 9 && html.includes('class="poker-ranks"'));

ok('상단 고정 시간 게이지(#topGauge) 요소가 존재한다', /<div class="topgauge" id="topGauge" hidden><\/div>/.test(html));
const manifestObj = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
const uxSrc0 = fs.readFileSync(path.join(root, 'ux.js'), 'utf8');
const omokSrc0 = fs.readFileSync(path.join(root, 'omok.js'), 'utf8');
const cubeSrc0 = fs.readFileSync(path.join(root, 'cube.js'), 'utf8');
const rectSrc0 = fs.readFileSync(path.join(root, 'rect.js'), 'utf8');
const rouletteSrc0 = fs.readFileSync(path.join(root, 'roulette.js'), 'utf8');
ok('9종 게임 URL 해시 접두사 충돌이 없고 큐브 세기는 #u/#y를 사용한다',
  omokSrc0.includes("'z-' : 'o-'")
  && cubeSrc0.includes("'y-' : 'u-'")
  && cubeSrc0.includes('#([uy])-')
  && !cubeSrc0.includes("'z-'")
  && !cubeSrc0.includes('[uz]')
  && rectSrc0.includes("'t-' : 's-'")
  && rouletteSrc0.includes("'e-' : 'd-'") && rouletteSrc0.includes('#([de])-'));
ok('매니페스트·전적 초기화 문구·수식 규칙 안내가 9종 최신 상태와 일치한다',
  manifestObj.description.includes('9종') && manifestObj.description.includes('히든워드')
  && manifestObj.description.includes('큐브 세기') && manifestObj.description.includes('네모 세기') && manifestObj.description.includes('러시안 룰렛')
  && uxSrc0.includes('저장된 9개 게임의') && !html.includes('초록 ✓'));

console.log('\n=== 2단계: 게임 규칙 단위 검수 ===');
for (const testFile of ['tests/link-rules.js', 'tests/word-rules.js', 'tests/poker-rules.js', 'tests/wall-rules.js', 'tests/omok-rules.js', 'tests/cube-rules.js', 'tests/rect-rules.js', 'tests/roulette-rules.js', 'tests/online-sim.js']) {
  let ran = false, summary = '';
  try {
    const out = execFileSync(process.execPath, [path.join(root, testFile)], { encoding: 'utf8' });
    const lines = out.trim().split('\n');
    summary = lines[lines.length - 1];
    ran = true;
  } catch (e) {
    summary = (e.stdout || '') + '\n' + (e.stderr || e.message);
  }
  ok(`${testFile} 전체 통과`, ran, summary);
}

console.log('\n=== 3단계: 수식신호등 출제 로직 검수 ===');
(() => {
  const script = scriptMatch[1];
  const fnCode = script.slice(script.indexOf('const LV='), script.indexOf('function score('));
  const run = new Function('_L', '_lv', 'const localStorage={getItem:()=>null,setItem:()=>{}};const document={getElementById:()=>null};\n' + fnCode + '\nL=_L;lv=_lv;return {LV, calc, seeded, gen, check};');

  let allValid = true, detOk = true;
  for (const [L, lv] of [[5, 1], [6, 2], [6, 3], [7, 4], [8, 4], [9, 4]]) {
    const { gen, seeded, check } = run(L, lv);
    const levels = new Set();
    for (let s = 1; s <= 120; s++) {
      const eq = gen(seeded(s));
      if (eq !== gen(seeded(s))) detOk = false;
      if (!eq || eq.length !== L || check(eq) !== '') allValid = false;
      if (eq) {
        const ops = eq.match(/[+−×÷]/g) || [];
        if (ops.length >= 2) levels.add(4);
        else if (ops[0] === '÷') levels.add(3);
        else if (ops[0] === '×') levels.add(2);
        else levels.add(1);
      }
    }
    if (lv === 4 && levels.size < 4) allValid = false;
  }
  ok('수식 생성기: 5~9칸 · 1~4단계 누적 출제, 식 유효성, 4단계 전 구간 출제 확인', allValid);
  ok('수식 생성기: 동일 시드 100% 결정론 일치', detOk);
})();

console.log('\n=== 4단계: 컬러링크 혼자하기(AI 대전 · 퍼즐) 통합 동작 검수 ===');
(async () => {
  const els = {};
  const mkEl = (id) => ({ id, innerHTML: '', textContent: '', style: {}, classList: { add() {}, remove() {}, toggle() {} }, dataset: {}, hidden: false,
    events: {}, addEventListener(ev, fn) { this.events[ev] = fn; } });
  global.document = {
    getElementById: (id) => (els[id] = els[id] || mkEl(id)),
    createElement: () => mkEl('x'),
    head: { appendChild() {} },
    body: { classList: { add() {}, remove() {}, toggle() {} } },
    addEventListener() {},
    querySelector: () => null,
  };
  global.window = global;
  global.mqtt = {};
  require(path.join(root, 'net.js'));
  global.location = { href: 'http://localhost/', hash: '', pathname: '/', search: '' };
  global.history = { replaceState() {} };
  global.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };

  delete require.cache[require.resolve(path.join(root, 'link.js'))];
  const SSDLink = require(path.join(root, 'link.js'));
  let mode = 'name', lastPaint = null, lastRes = null;
  SSDLink.init({
    paint: (who, board, ctrl, info) => { lastPaint = { who, board, ctrl, info }; },
    say: () => {},
    esc: s => String(s),
    getRoom: async () => null,
    newCode: () => 'abcd',
    gauge: (id) => `<span class="gauge" id="${id}"><i></i></span>`,
    setGauge: () => {},
    dclock: () => '03:00',
    limMs: m => m * 60000,
    showList: () => {},
    askName: () => {},
    showResult: (cfg) => { lastRes = cfg; },
    reopenResult: () => {},
    openMake: () => {},
    getMode: () => mode,
    setMode: m => { mode = m; },
    myName: () => '검수자',
    leaveOthers: async () => {}
  });

  ok('SSDLink.startSolo 함수가 정상 노출되어 있다', typeof SSDLink.startSolo === 'function');

  // AI 대전: 다양한 판/모양/난이도에서 즉시 시작 및 AI 선공 자동 착수 확인
  let aiInitOk = true;
  for (const cfg of [
    { bn: 7, nb: 4, sh: 'sq', diff: 'easy', lim: 3 },
    { bn: 8, nb: -1, sh: 'oct', diff: 'normal', lim: 4 },
    { bn: 9, nb: -1, sh: 'rnd', diff: 'hard', lim: 5 },
    { bn: 10, nb: -1, sh: 'hshape', diff: 'normal', lim: 3 },
    { bn: 7, nb: 0, sh: 'plus', diff: 'normal', lim: 3 },
    { bn: 8, nb: 6, sh: 'ring', diff: 'hard', lim: 3 },
    { bn: 9, nb: 8, sh: 'notch', diff: 'easy', lim: 3 },
    { bn: 10, nb: 4, sh: 'ushape', diff: 'easy', lim: 3 },
    { bn: 10, nb: 6, sh: 'lshape', diff: 'normal', lim: 3 },
    { bn: 9, nb: 4, sh: 'stair', diff: 'hard', lim: 3 },
    { bn: 10, nb: 4, sh: 'twin', diff: 'hard', lim: 3 },
    { bn: 12, nb: 0, sh: 'sq', diff: 'normal', lim: 3 },
  ]) {
    await SSDLink.startSolo('ai', cfg);
    const pk = SSDLink.peek();
    if (pk.phase !== 'place' || !lastPaint || !lastPaint.ctrl.includes('그만하기') || !lastPaint.board.includes('lkGrid')) aiInitOk = false;
  }
  ok('컬러링크 AI 대전: 7~12판 · 11종 맵 모양 · 모든 난이도 시작 및 화면 렌더링 정상', aiInitOk);

  // AI 선공 시드에서 AI 자동 착수 후, 플레이어 화면에 짝 색 자동 선택 & 새 색 2개 차단 확인
  let aiMoved = false, pairLocked = false;
  for (let s = 1; s <= 10; s++) {
    window.__lkSeed = s;
    await SSDLink.startSolo('ai', { bn: 7, nb: 4, sh: 'sq', diff: 'normal', lim: 3 });
    if (SSDLink.peek().mover === 'B') {
      await new Promise(r => setTimeout(r, 800));
      const pk2 = SSDLink.peek();
      aiMoved = pk2.phase === 'place' && pk2.mover === 'A' && pk2.n === 1;
      const enabledPals = (lastPaint.board.match(/data-lk="pal" data-k="\d+"(?![^>]*disabled)/g) || []).length;
      pairLocked = enabledPals === 1 && /먼저/.test(lastPaint.who);
      break;
    }
  }
  delete window.__lkSeed;
  ok('컬러링크 AI 대전: AI 선공 시 자동으로 말을 놓고 플레이어 차례로 넘어간다', aiMoved);
  ok('컬러링크 턴 규칙: 이전 짝 색 1개만 먼저 활성화되어 새 색 2개 놓기가 차단된다', pairLocked);

  // 퍼즐 모드 시작 및 렌더링 확인
  let pzInitOk = true;
  for (const cfg of [
    { bn: 7, nb: 4, sh: 'sq', diff: 'easy' },
    { bn: 8, nb: -1, sh: 'plus', diff: 'normal' },
    { bn: 9, nb: -1, sh: 'ring', diff: 'hard' },
    { bn: 12, nb: 0, sh: 'sq', diff: 'hard' },
    { bn: 10, nb: -1, sh: 'twin', diff: 'normal' },
  ]) {
    await SSDLink.startSolo('puzzle', cfg);
    const pk = SSDLink.peek();
    if (cfg.bn === 12) ok('12×12 확장판에는 24종과 144칸이 있다', SSDLink.rules.NC === 24 && (lastPaint.board.match(/data-c="/g)||[]).length === 144);
    if (pk.phase !== 'puzzle' || !lastPaint || !lastPaint.ctrl.includes('pzsol')) pzInitOk = false;
  }
  ok('컬러링크 퍼즐: 7~12판 · 다양한 맵 모양 · 난이도별 시작 및 UI 렌더링 정상', pzInitOk);
  const linkSrc = fs.readFileSync(path.join(root, 'link.js'), 'utf8');
  ok('컬러링크 10×10 · 알파벳(A~P) · 맵 10종+랜덤 · 같은 자리 두 번 선택 확정 · 불가능 선언 팝업 확인 후 증명이 적용되어 있다',
    SSDLink.rules.NAMES.join('') === 'ABCDEFGHIJKLMNOP'
    && html.includes("[7,8,9,10,12]")
    && Object.keys(SSDLink.rules.SHAPES).length >= 11
    && !linkSrc.includes('data-lk="put"')
    && linkSrc.includes('if (LK.draft && LK.draft[0] === c)')
    && linkSrc.includes('id = \'lkCallPop\'')
    && linkSrc.includes('불가능선언 하였습니다.') && linkSrc.includes('증명해주세요.')
    && linkSrc.includes('data-lk="callack"')
    && linkSrc.includes('!needCallAck(d)'));
  ok('대기실 채팅과 초대는 방 목록 갱신과 별도로 유지되고 수락 시 기존 입장 절차를 따른다',
    html.includes('id="bdForm"') && html.includes('id="bdPeople"') && html.includes("listAct('lj',room.code)") && html.includes('r.owner===id'));
  ok('컬러링크 마지막 착수 표시는 공용 버튼과 별도이며 가로·세로 칸이 균등하다',
    linkSrc.includes('.lkc.lknew::after') && !linkSrc.includes('.lkc.new') && /grid-template-columns:repeat.*minmax\(0,1fr\).*grid-template-rows:repeat.*minmax\(0,1fr\)/.test(linkSrc));
  ok('컬러링크는 내 차례 키로 알림을 구분하고 증명 실패 시 완전 탐색 여부에 따라 판정한다',
    linkSrc.includes("myTurnLk ? LK.gKey : ''") && linkSrc.includes("prev.why !== 'noproof'") && linkSrc.includes("result.exact ? 'impossible' : 'unknown'"));
  ok('컬러링크 증명 선 레이어(.lks z-index:2, .lkst z-index:3)와 라운드 승자 배너(.lkrwin)가 적용되어 있다', linkSrc.includes('.lks{position:absolute;inset:0;width:100%;height:100%;z-index:2') && linkSrc.includes('.lkst{position:relative;z-index:3') && linkSrc.includes('class="lkrwin"'));
  ok('컬러링크 판 고정: 2열 레이아웃 붕괴 방지(.lkright 상시 유지), 상단 높이 고정(body.link .who), 보드 터치 스크롤 차단(touch-action:none)이 적용되어 있다',
    !linkSrc.includes(':not(:has(.lkright))') && linkSrc.includes('body.link .who{min-height:') && linkSrc.includes('.lkwait{') && linkSrc.includes('overscroll-behavior:contain'));
  ok('결과 팝업(showResult) 및 옵션 변경(askMake 프리셋) 함수가 index.html에 구현되어 있다', html.includes('function showResult(') && html.includes('function askMake(preset,invitee)') && html.includes('레벨 · 옵션 변경') && html.includes('대기실로 이동'));
  ok('악마 로고 SVG · 사이트명 홈 이동 · 게임 중 이동 확인 팝업(confirmNav)이 구현되어 있다', html.includes('class="brand" id="homeBtn"') && html.includes('function confirmNav(') && !html.includes('>처음으로</button>'));
  ok('당겨서 새로고침 차단(첫 페이지 home만 허용 · 게임 중 overscroll-behavior-y/touchmove 차단) 및 새로고침 경고(beforeunload)가 적용되어 있다', html.includes('overscroll-behavior-y:none') && html.includes('body.home{overscroll-behavior-y:auto}') && html.includes("if(mode==='home')return;") && html.includes("addEventListener('touchmove'") && html.includes("addEventListener('beforeunload'"));

  // 컬러링크 혼자하기 새로고침 복구(sessionStorage -> boot) 검증
  const store = {};
  global.sessionStorage = { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
  await SSDLink.startSolo('ai', { bn: 8, nb: 4, sh: 'oct', diff: 'hard', lim: 4 });
  const savedLk = store['ssd-lk-solo'];
  const bootedLk = !!savedLk && SSDLink.boot() && SSDLink.peek().phase === 'place';
  ok('컬러링크 혼자하기(AI 대전) 새로고침 시 이전 게임판으로 자동 복구된다', bootedLk);
  const dailyDate = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  await SSDLink.startSolo('puzzle', {bn:7, nb:4, sh:'sq', diff:'normal', dailySeed:12459, dailyDate});
  const todayLk = JSON.parse(store['ssd-lk-solo']);
  ok('오늘의 컬러링크 날짜와 퍼즐 시드가 복구된다',
    todayLk.dailyDate === dailyDate && SSDLink.boot() && SSDLink.peek().seed === 12459);

  await SSDLink.leave();

  // 히든워드 AI 대전 모듈 로드 및 실전 진행(선택 → 힌트 → AI 추리 → 채점 → 새로고침 복구) 검증
  let wdClick = null;
  const origAdd = global.document.addEventListener;
  global.document.addEventListener = (ev, fn) => { if (ev === 'click') wdClick = fn; };
  global.fetch = async (u) => {
    const b = fs.readFileSync(path.join(root, u));
    return { ok: true, text: async () => b.toString('utf8'), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
  };
  delete require.cache[require.resolve(path.join(root, 'word.js'))];
  const SSDWord = require(path.join(root, 'word.js'));
  global.document.addEventListener = origAdd;
  ok('SSDWord.startSolo 함수가 정상 노출되어 있다', typeof SSDWord.startSolo === 'function');

  // 히든워드 UI/흐름 실제 초기화 + 진행 상태·공개 힌트·새로고침 복구 동작 검수
  let wdPaint = null;
  SSDWord.init({
    paint: (who, board, ctrl, info) => { wdPaint = { who, board, ctrl, info }; },
    sync: () => {},
    say: () => {},
    esc: s => String(s),
    getRoom: async () => null,
    newCode: () => 'wxyz',
    gauge: (id) => `<span class="gauge" id="${id}"><i></i></span>`,
    setGauge: () => {},
    dclock: () => '03:00',
    limMs: m => m * 60000,
    showList: () => {},
    askName: () => {},
    showResult: () => {},
    reopenResult: () => {},
    openMake: () => {},
    confirmNav: () => {},
    getMode: () => mode,
    setMode: m => { mode = m; },
    myName: () => '검수자',
    leaveOthers: async () => {}
  });
  window.__wdDeal = ['바다','나무','학교','병원','겨울'];
  await SSDWord.startSolo({ max: 3, diff: 'normal', lim: 3 });
  await new Promise(r => setTimeout(r, 80));
  ok('일상 연상 힌트는 중간 이상 점수로 반영되고 즉시 공개 기준은 95점이다',
    SSDWord.rules.score('우산','비') >= 60 && SSDWord.rules.score('도서관','김밥') < 20 && SSDWord.rules.CUT === 95);
  delete window.__wdDeal;
  const wdPk1 = SSDWord.peek();
  const wdUiPickOk = wdPk1.phase === 'pick'
    && wdPaint.info.includes('히든워드') && wdPaint.ctrl.includes('그만하기')
    && !/wdSteps|wdRole|wdLast|wdguide|wdhelp/.test(wdPaint.board)
    && (els.wdForm.innerHTML.match(/data-wd="pick"/g)||[]).length===5;
  ok('히든워드 선택 화면에 중복 안내 없이 단어 5개와 그만하기가 표시된다', wdUiPickOk);

  // 1번 낱말 선택 → 내 출제(힌트) 단계 진입 → 힌트 1개 제출 → 그만 내기 → 공개된 힌트 보드 확인
  const fireWd = (a, ds = {}) => wdClick && wdClick({ target: { closest: () => ({ dataset: Object.assign({ wd: a }, ds), disabled: false }) } });
  fireWd('pick', { i: '0' });
  fireWd('pickok');
  const wdPk2 = SSDWord.peek();
  const wdHintRoleOk = wdPk2.phase === 'hint' && wdPk2.setter === 0
    && els.wdSecret.innerHTML.includes(wdPk2.sec[0]) && els.wdForm.innerHTML.includes('data-wdin="hint"');
  ok('내가 출제자일 때 내 비밀 단어와 힌트 입력 칸이 보인다', wdHintRoleOk);

  const hintCand = '파도';
  els.wdIn = Object.assign(mkEl('wdIn'), { value: hintCand, dataset: { wdin: 'hint' } });
  fireWd('hint');
  const wdStage1 = JSON.parse(store['ssd-wd-solo']).rec.h['0.0'];
  ok('95% 미만 힌트 단어는 즉시 공개되며 출제자는 힌트를 계속 입력할 수 있다',
    wdStage1.words[0] === hintCand && !wdStage1.end && els.wdLive.innerHTML.includes(hintCand)
    && els.wdLive.innerHTML.includes('wdbar') && els.wdEndBar.innerHTML.includes('10개') && !els.wdEndBar.innerHTML.includes('data-wd="hend"'));
  const stopCand = '해양';
  els.wdIn.value = stopCand;
  fireWd('hint');
  ok('95% 이상에서 추리로 전환해도 먼저 공개한 힌트를 한 번만 표시한다', SSDWord.peek().phase==='guess'
    && els.wdLive.innerHTML.includes(stopCand) && els.wdLive.innerHTML.split(hintCand).length===2);
  const wdSrcCheck = fs.readFileSync(path.join(root, 'word.js'), 'utf8');
  ok('히든워드 규칙은 하단 탭에 모으고 채점 팝업(1R 순위 요약 포함)과 입력창 부분 갱신은 유지한다',
    html.includes('data-rtab="word">히든워드') && html.includes('피스 2개')
    && wdSrcCheck.includes('data-wd="resok"') && !wdSrcCheck.includes('data-wd="help"')
    && wdSrcCheck.includes('wdpop-r1') && wdSrcCheck.includes('2라운드 시작')
    && wdSrcCheck.includes('id="wdEndBar"') && wdSrcCheck.includes('wdmisses')
    && wdSrcCheck.includes('ph-guess') && wdSrcCheck.includes('wdst-tag'));

  // 히든워드 AI 대전 새로고침 복구(ssd-wd-solo -> boot) 검증
  const savedWd = store['ssd-wd-solo'];
  const bootedWd = !!savedWd && SSDWord.boot() && ['hint', 'guess', 'pick'].includes(SSDWord.peek().phase);
  ok('히든워드 혼자하기(AI 대전) 새로고침 시 이전 진행 상태가 자동 복구된다', bootedWd);
  await SSDWord.leave();

  // 기억포커 AI 대전 모듈 로드 및 실전 진행(암기 → 2장 선택 → AI 선택 → 족보 공개 → 새로고침 복구) 검증
  let pkClick = null;
  const origAdd2 = global.document.addEventListener;
  global.document.addEventListener = (ev, fn) => { if (ev === 'click') pkClick = fn; };
  delete require.cache[require.resolve(path.join(root, 'poker.js'))];
  const SSDPoker = require(path.join(root, 'poker.js'));
  global.document.addEventListener = origAdd2;
  ok('SSDPoker.startSolo 함수가 정상 노출되어 있다', typeof SSDPoker.startSolo === 'function');

  let pkPaint = null;
  SSDPoker.init({
    paint: (who, board, ctrl, info) => { pkPaint = { who, board, ctrl, info }; },
    say: () => {},
    esc: s => String(s),
    getRoom: async () => null,
    newCode: () => 'pkcd',
    gauge: (id) => `<span class="gauge" id="${id}"><i></i></span>`,
    setGauge: () => {},
    dclock: () => '00:20',
    limMs: m => m * 60000,
    showList: () => {},
    askName: () => {},
    showResult: () => {},
    reopenResult: () => {},
    openMake: () => {},
    confirmNav: () => {},
    getMode: () => mode,
    setMode: m => { mode = m; },
    myName: () => '검수자',
    leaveOthers: async () => {}
  });
  await SSDPoker.startSolo({ max: 2, diff: 'normal', rounds: 3, memSec: 20 });
  ok('기억포커 진행 중 그만하기 버튼을 표시한다', pkPaint.ctrl.includes('그만하기'));
  const pkS1 = SSDPoker.peek();
  ok('기억포커 AI 대전: 1라운드 암기 단계에 순서·족보 없이 16장 카드가 표시된다',
    pkS1.phase === 'memorize' && pkPaint && pkPaint.board.includes('pkGrid') && (pkPaint.board.match(/class="pkslot"/g)||[]).length === 16 && !/pksteps|pkrank|pkguide/.test(pkPaint.board) && !pkPaint.board.includes('class="pknum"'));

  const firePk = (a, ds = {}) => pkClick && pkClick({ target: { closest: () => ({ dataset: Object.assign({ pk: a }, ds), disabled: false }) } });
  firePk('memok');
  const pkS2 = SSDPoker.peek();
  ok('기억포커 AI 대전: 암기 완료 시 카드가 뒤집히며 뒷면 번호(.pknum)와 공유 카드 3장이 표시된다',
    pkS2.phase === 'pick' && pkPaint && pkPaint.board.includes('공유 카드 3장') && (pkPaint.board.match(/data-pk="card"/g)||[]).length === 16 && pkPaint.board.includes('class="pknum"'));

  firePk('card', { i: '0' });
  firePk('card', { i: '5' });
  firePk('pickok');
  await new Promise(r => setTimeout(r, 1050));
  const pkS3 = SSDPoker.peek();
  ok('기억포커 AI 대전: 결과 진입 시 한 장씩 순차 오픈 상태(카드 순차 오픈 · 다음 카드 오픈)로 시작한다',
    pkS3.phase === 'reveal' && pkPaint && pkPaint.board.includes('카드 순차 오픈') && pkPaint.board.includes('data-pk="revnext"') && pkPaint.board.includes('pkmc hide'));

  firePk('revnext');
  const pkStep1Ok = pkPaint && pkPaint.board.includes('카드 순차 오픈 (1/4)') && pkPaint.board.includes('1번째 카드');
  firePk('revall');
  ok('기억포커 AI 대전: 순차 오픈(1장씩) 및 전체 공개 후 상단 중복 없이 라운드 승자 배너와 점수를 명확히 표시한다',
    pkStep1Ok && pkPaint && pkPaint.board.includes('pkr-top') && pkPaint.board.includes('pkr-bot')
    && pkPaint.board.includes('pkrole rev win') && pkPaint.board.includes('라운드 결과') && pkPaint.board.includes('pkrrow win')
    && pkPaint.who.includes('라운드') && pkPaint.who.includes(' : ') && pkPaint.who.includes('승리')
    && !pkPaint.board.includes('id="pkSc"') && !pkPaint.board.includes('class="pknum"'));

  const savedPk = store['ssd-pk-solo'];
  const bootedPk = !!savedPk && SSDPoker.boot() && SSDPoker.peek().phase === 'reveal';
  ok('기억포커 혼자하기(AI 대전) 새로고침 시 이전 라운드 상태로 자동 복구된다', bootedPk);
  await SSDPoker.startSolo({max:2, diff:'normal', rounds:1, memSec:20, dailySeed:41725, dailyDate});
  const todayPk = JSON.parse(store['ssd-pk-solo']);
  const pkDailyRecoverOk = todayPk.dailyDate === dailyDate && todayPk.seed === 41725 && todayPk.rounds === 1 && SSDPoker.boot()
    && JSON.parse(store['ssd-pk-solo']).dailyDate === dailyDate;
  firePk('memok');
  firePk('card', { i: '0' });
  firePk('card', { i: '1' });
  firePk('pickok');
  await new Promise(r => setTimeout(r, 1050));
  firePk('revall');
  const pkDailyRevOk = SSDPoker.peek().phase === 'reveal' && pkPaint.board.includes('최종 결과 보기');
  firePk('next');
  ok('오늘의 기억포커 날짜와 카드 시드가 복구되고 단판(1라운드) 승자 확인 후 즉시 종료된다',
    pkDailyRecoverOk && pkDailyRevOk && SSDPoker.peek().phase === 'end');

  await SSDPoker.startSolo({max:2, diff:'normal', rounds:3, memSec:20});
  const multiPk = JSON.parse(store['ssd-pk-solo']);
  multiPk.rec = { v: 6, m: { '0': 2, '1': 2, '2': 2 }, p: { '0': [0, 1], '1': [2, 3], '2': [4, 5] }, n: { '0': 2, '1': 2, '2': 2 } };
  multiPk.ai = [{ rec: { m: { '0': 2, '1': 2, '2': 2 }, p: { '0': [6, 7], '1': [8, 9], '2': [10, 11] }, n: { '0': 2, '1': 2, '2': 2 } } }];
  store['ssd-pk-solo'] = JSON.stringify(multiPk);
  SSDPoker.boot();
  firePk('revr', { r: '0' });
  const pkRevTabOk = SSDPoker.peek().phase === 'end' && SSDPoker.peek().revRound === 0
    && pkPaint.board.includes('data-pk="revr" data-r="0" role="tab" aria-selected="true"');
  ok('기억포커 종료 화면에서 라운드별 복기 탭(1R~NR)으로 이전 라운드를 조회할 수 있다', pkRevTabOk);
  await SSDPoker.leave();

  // 벽바둑 AI 대전 모듈 로드 및 실전 진행(2인 배치 → AI 자동 배치 → 본 게임 이동·벽 설치 → 3인 벽 부수기 UI → 새로고침 복구) 검증
  let wlClick = null;
  const origAdd3 = global.document.addEventListener;
  global.document.addEventListener = (ev, fn) => { if (ev === 'click') wlClick = fn; };
  delete require.cache[require.resolve(path.join(root, 'wall.js'))];
  const SSDWall = require(path.join(root, 'wall.js'));
  global.document.addEventListener = origAdd3;
  ok('SSDWall.startSolo 함수가 정상 노출되어 있다', typeof SSDWall.startSolo === 'function');

  let wlPaint = null;
  SSDWall.init({
    paint: (who, board, ctrl, info) => { wlPaint = { who, board, ctrl, info }; },
    say: () => {},
    esc: s => String(s),
    getRoom: async () => null,
    newCode: () => 'wlcd',
    gauge: (id) => `<span class="gauge" id="${id}"><i></i></span>`,
    setGauge: () => {},
    dclock: () => '02:00',
    limMs: m => m * 60000,
    showList: () => {},
    askName: () => {},
    showResult: () => {},
    reopenResult: () => {},
    openMake: () => {},
    confirmNav: () => {},
    getMode: () => mode,
    setMode: m => { mode = m; },
    myName: () => '검수자',
    leaveOthers: async () => {}
  });

  // 2인전 AI 대전 시작 (플레이어가 선공이 되는 시드 선택)
  let wlSeedP0 = 1;
  for (let s = 1; s <= 20; s++) {
    if (SSDWall.rules.turnOrder(s, 2)[0] === 0) { wlSeedP0 = s; break; }
  }
  window.__wlSeed = wlSeedP0;
  await SSDWall.startSolo({ max: 2, diff: 'normal', lim: 2 });
  delete window.__wlSeed;
  ok('벽바둑 진행 중 그만하기 버튼을 표시한다', wlPaint.ctrl.includes('그만하기'));
  const wlS1 = SSDWall.peek();
  ok('벽바둑 2인 AI 대전: 초기 배치 단계(7×7 격자 · 사전 배치 원형 말 4개)가 정상 렌더링된다',
    wlS1.phase === 'setup' && wlS1.mover === 0 && wlPaint && wlPaint.board.includes('id="wlGrid"') && (wlPaint.board.match(/class="wlpc ci"/g) || []).length === 4);

  const fireWl = (a, ds = {}) => wlClick && wlClick({ target: { closest: () => ({ dataset: Object.assign({ wl: a }, ds), disabled: false }) } });
  // P0 첫 사각 말 (3,3) 배치 → AI가 2개 연속 배치 → P0 마지막 사각 말 (3,2) 배치 → 본 게임 진입
  fireWl('setup', { r: '3', c: '3' });
  await new Promise(r => setTimeout(r, 1500));
  const wlAfterAiSetup = SSDWall.peek();
  let wlPlaced2 = false;
  if (wlAfterAiSetup.phase === 'setup' && wlAfterAiSetup.mover === 0) {
    // 빈 칸 찾아서 두 번째 사각 말 배치
    const setupMatch = wlPaint.board.match(/data-wl="setup" data-r="(\d)" data-c="(\d)"/);
    if (setupMatch) {
      fireWl('setup', { r: setupMatch[1], c: setupMatch[2] });
      wlPlaced2 = true;
    }
  }
  const wlPlay1 = SSDWall.peek();
  ok('벽바둑 2인 AI 대전: 스네이크 배치 완료 후 본 게임(play) 단계로 전환된다',
    wlPlaced2 && wlPlay1.phase === 'play' && wlPlay1.mover === 0);

  // 플레이어 말 선택 → (이동 전 칸막이 미표시) → 이동 → (이동 직후 칸막이 표시) → 벽 설치
  const pieceMatch = wlPaint.board.match(/data-wl="piece" data-p="(\d+)"/);
  let wlMovedOk = false, wlDividerFlowOk = false;
  if (pieceMatch) {
    fireWl('piece', { p: pieceMatch[1] });
    const noWallBeforeMove = !wlPaint.board.includes('data-wl="wall"');
    const destMatch = wlPaint.board.match(/data-wl="move" data-r="(\d)" data-c="(\d)"/);
    if (destMatch) {
      fireWl('move', { r: destMatch[1], c: destMatch[2] });
      const wallMatch = wlPaint.board.match(/data-wl="wall" data-e="([^"]+)"/);
      wlDividerFlowOk = noWallBeforeMove && !!wallMatch;
      if (wallMatch) {
        fireWl('wall', { e: wallMatch[1] });
        wlMovedOk = SSDWall.peek().turn >= 1;
      }
    }
  }
  ok('벽바둑 칸막이 흐름: 말 이동 전에는 칸막이가 숨겨져 있고, 이동 직후 인접 칸막이가 표시된다', wlDividerFlowOk);
  ok('벽바둑 2인 AI 대전: 말 선택 → 이동 → 인접 칸막이 설치까지 1턴 착수가 정상 동작한다', wlMovedOk);

  const savedWl = store['ssd-wl-solo'];
  const bootedWl = !!savedWl && SSDWall.boot() && SSDWall.peek().phase === 'play';
  ok('벽바둑 혼자하기(AI 대전) 새로고침 시 이전 진행 상태가 자동 복구된다', bootedWl);
  await SSDWall.leave();

  // 벽바둑 종료 시 바둑 집 세기 · 땅 크기 비교 패널 검증 (빠른 AI 자동 완주 → 종료 화면 검증)
  window.__wlCntMs = 0;
  window.__wlSeed = wlSeedP0;
  await SSDWall.startSolo({ max: 2, diff: 'easy', lim: 2 });
  delete window.__wlSeed;
  const simRec0 = SSDWall.rules.newRec(), simRec1 = SSDWall.rules.newRec();
  let simD = SSDWall.rules.replay(wlSeedP0, 2, [simRec0, simRec1], []);
  let simGuard = 0;
  while (simD.phase !== 'end' && simGuard < 180) {
    simGuard++;
    const sr = simD.mover === 0 ? simRec0 : simRec1;
    if (simD.phase === 'setup') sr.s[String(simD.setupStep)] = SSDWall.rules.aiSetup(simD.state, simD.mover, 'normal');
    else sr.m[String(simD.turn)] = SSDWall.rules.aiMove(simD.state, simD.mover, 'normal', simD.breakOnly);
    simD = SSDWall.rules.replay(wlSeedP0, 2, [simRec0, simRec1], []);
  }
  store['ssd-wl-solo'] = JSON.stringify({
    solo: 'ai', max: 2, lim: 2, diff: 'normal', seed: wlSeedP0, name: '검수자', epoch: 0,
    seats: [{ p: 'me', n: '검수자' }, { p: 'ai0', n: 'AI 루나' }], rec: simRec0, ai: [{ rec: simRec1 }], gKey: '', gAt: 0
  });
  SSDWall.boot();
  const wlEndOk = SSDWall.peek().phase === 'end'
    && wlPaint && wlPaint.board.includes('id="wlCompare"')
    && wlPaint.board.includes('땅 크기 비교 (바둑 집 세기')
    && wlPaint.board.includes('wlbarall')
    && (wlPaint.board.includes('wlhnum') || wlPaint.board.includes('wlhbadge'));
  delete window.__wlCntMs;
  ok('벽바둑 종료 UI: 바둑 집 세기 번호(.wlhnum/.wlhbadge)와 땅 크기 비교 막대(#wlCompare/.wlbarall)가 표시된다', wlEndOk);
  await SSDWall.leave();

  // 3인전 AI 대전 시작 (말 종류 선택 UI 및 벽 부수기 표시 확인)
  let wl3Seed = 1;
  for (let s = 1; s <= 20; s++) {
    if (SSDWall.rules.turnOrder(s, 3)[0] === 0) { wl3Seed = s; break; }
  }
  window.__wlSeed = wl3Seed;
  await SSDWall.startSolo({ max: 3, diff: 'easy', lim: 2 });
  delete window.__wlSeed;
  ok('벽바둑 3인 AI 대전: 빈 보드 · 말 종류 선택(사각/원형) · 벽 부수기(💥1) 배지가 표시된다',
    SSDWall.peek().phase === 'setup' && wlPaint && wlPaint.board.includes('data-wl="stype"') && wlPaint.board.includes('💥1'));
  await SSDWall.leave();

  // 포인트 오목 AI 대전 모듈 로드 및 실전 진행(출제 → 3점 미리보기 → 확정 → 비밀 배팅 → 판정·이월 → 새로고침 복구) 검증
  let omClick = null;
  const origAdd4 = global.document.addEventListener;
  global.document.addEventListener = (ev, fn) => { if (ev === 'click') omClick = fn; };
  delete require.cache[require.resolve(path.join(root, 'omok.js'))];
  const SSDOmok = require(path.join(root, 'omok.js'));
  global.document.addEventListener = origAdd4;
  ok('SSDOmok.startSolo 함수가 정상 노출되어 있다', typeof SSDOmok.startSolo === 'function');

  let omPaint = null;
  SSDOmok.init({
    paint: (who, board, ctrl, info) => { omPaint = { who, board, ctrl, info }; },
    say: () => {},
    esc: s => String(s),
    getRoom: async () => null,
    newCode: () => 'omcd',
    gauge: (id) => `<span class="gauge" id="${id}"><i></i></span>`,
    setGauge: () => {},
    dclock: () => '02:00',
    limMs: m => m * 60000,
    showList: () => {},
    askName: () => {},
    showResult: () => {},
    reopenResult: () => {},
    openMake: () => {},
    confirmNav: () => {},
    getMode: () => mode,
    setMode: m => { mode = m; },
    myName: () => '검수자',
    leaveOthers: async () => {}
  });

  let omSeedP0 = 1;
  for (let s = 1; s <= 20; s++) {
    if (SSDOmok.rules.firstSelector(s) === 0) { omSeedP0 = s; break; }
  }
  window.__omSeed = omSeedP0;
  await SSDOmok.startSolo({ diff: 'normal', lim: 2 });
  delete window.__omSeed;
  ok('포인트 오목 진행 중 그만하기 버튼을 표시한다', omPaint.ctrl.includes('그만하기'));
  const omS1 = SSDOmok.peek();
  ok('포인트 오목 출제 시 확대창 조작과 취소가 연결된다',
    ['touchstart','touchmove','touchend','touchcancel'].every(k => typeof els.omGrid.events[k] === 'function'));
  ok('포인트 오목 AI 대전: 1라운드 출제 단계(15×15 오목판 · 상대 포인트 비공개 ?)가 정상 렌더링된다',
    omS1.phase === 'pick' && omS1.selector === 0 && omPaint && omPaint.board.includes('id="omGrid"') && omPaint.board.includes('? pt'));

  const fireOm = (a, ds = {}) => omClick && omClick({ target: { closest: () => ({ dataset: Object.assign({ om: a }, ds), disabled: false }) } });
  // (7,6) -> (7,8) 2-탭 선택 → 한 칸 이동(shift) → 출제 확정 -> 배팅 단계 전환
  fireOm('cell', { r: '7', c: '6' });
  const omGuideOk = omPaint && omPaint.board.includes('class="omguide"');
  fireOm('cell', { r: '7', c: '8' });
  const omPreviewOk = omPaint && omPaint.board.includes('data-om="confirmpick"') && omPaint.board.includes('data-om="shift"');
  fireOm('shift', { s: '1' });
  const omShiftedOk = SSDOmok.peek().previewPick && SSDOmok.peek().previewPick.join(',') === '7,7,0,1';
  fireOm('confirmpick');
  const omS2 = SSDOmok.peek();
  ok('포인트 오목 출제 흐름: 1번째 점 가이드 → 2번째 점 미리보기 → 한 칸 이동(shift) → 확정 후 배팅 단계 전환',
    omGuideOk && omPreviewOk && omShiftedOk && omS2.phase === 'bid' && omPaint && omPaint.board.includes('id="omBidBox"'));

  // 1-1-1 아끼기 프리셋 + 수동 증감(+1) → 비밀 배팅 확정 → 2라운드 진입(이월 확인)
  fireOm('pre', { p: 'save' });
  fireOm('adj', { i: '0', d: '1' }); // [2, 1, 1] = 4pt 사용 -> 잔여 6pt -> 이월 +3pt -> 13pt
  const omAdjOk = SSDOmok.peek().draftBid.join(',') === '2,1,1';
  fireOm('submitbid');
  await new Promise(r => setTimeout(r, 700));
  const omS3 = SSDOmok.peek();
  ok('포인트 오목 배팅·이월: 프리셋·증감([2,1,1]) 후 2라운드 진입 시 이월(+3pt → 13pt)과 라운드 승자 요약(.omprev-win)이 표시된다',
    omAdjOk && omS3.round === 1 && omS3.avail[0] === 13 && omS3.lastCarry[0] === 3 && omPaint && omPaint.board.includes('직전 1R 결과') && omPaint.board.includes('class="omprev-win"') && omPaint.board.includes('님 승리!'));

  const savedOm = store['ssd-om-solo'];
  const bootedOm = !!savedOm && SSDOmok.boot() && SSDOmok.peek().round >= 1;
  ok('포인트 오목 혼자하기(AI 대전) 새로고침 시 이전 라운드 상태가 자동 복구된다', bootedOm);
  await SSDOmok.leave();

  // 큐브 세기(cube.js) AI 대전 · 오답 페널티 20초 잠금 · 정답 제출 · 층별 분해 · 새로고침 복구 · 온라인 예외 검증
  let cbClick = null;
  const origAdd5 = global.document.addEventListener;
  global.document.addEventListener = (ev, fn) => { if (ev === 'click') cbClick = fn; };
  delete require.cache[require.resolve(path.join(root, 'cube.js'))];
  const SSDCube = require(path.join(root, 'cube.js'));
  global.document.addEventListener = origAdd5;
  ok('SSDCube.startSolo 함수가 정상 노출되어 있다', typeof SSDCube.startSolo === 'function');

  let cbPaint = null, cbMockRoom = null, cbLastRes = null, cbConfirmCalls = 0;
  SSDCube.init({
    paint: (who, board, ctrl, info, _in, _ks, topG) => { cbPaint = { who, board, ctrl, info, topG }; },
    say: () => {},
    esc: s => String(s),
    getRoom: async () => cbMockRoom,
    newCode: () => 'cbcd',
    gauge: (id) => `<span class="gauge" id="${id}"><i></i></span>`,
    setGauge: () => {},
    setTopGauge: () => {},
    dclock: () => '01:15',
    limMs: m => m * 60000,
    showList: () => {},
    askName: () => {},
    showResult: (cfg) => { cbLastRes = cfg; },
    reopenResult: () => {},
    openMake: () => {},
    confirmNav: () => { cbConfirmCalls++; },
    getMode: () => mode,
    setMode: m => { mode = m; },
    myName: () => '검수자',
    myAv: () => 'd01',
    avHtml: () => '<span class="ux-av"></span>',
    leaveOthers: async () => {}
  });

  window.__cbSeed = 77777;
  await SSDCube.startSolo('solo', { diff: 'normal', rounds: 3, viewMode: 'fix', penSec: 20 });
  delete window.__cbSeed;
  const cbS1 = SSDCube.peek();
  ok('큐브 세기 타임어택: 3D SVG 스테이지(#cbSvg) · 숫자 키패드 · 상단 타이머(cbGauge)가 정상 렌더링된다',
    cbS1.phase === 'play' && cbS1.total > 0
    && cbPaint && cbPaint.board.includes('id="cbSvg"') && cbPaint.board.includes('data-cb="key"')
    && cbPaint.topG && cbPaint.topG.id === 'cbGauge');
  ok('큐브 세기 화면에서 문제 다음에 입력판이 나오고 점수표는 그 뒤에 표시된다',
    cbPaint.who.includes('큐브 세기') && /count-answer[\s\S]*class="cbpad"[\s\S]*class="cbsc"/.test(cbPaint.board));

  const fireCb = (a, ds = {}) => cbClick && cbClick({ target: { closest: () => ({ dataset: Object.assign({ cb: a }, ds), disabled: false }) } });
  // 오답 제출 -> 20초 페널티 잠금 확인
  const wrongStr = String(cbS1.total + 3);
  for (const ch of wrongStr) fireCb('key', { k: ch });
  fireCb('key', { k: 'ok' });
  const cbPen = SSDCube.peek();
  ok('큐브 세기 오답 페널티: 오답 제출 시 약 20초 잠금(penLeft > 15000ms)과 페널티 안내가 활성화된다',
    cbPen.phase === 'play' && cbPen.penLeft > 15000 && cbPaint.board.includes('오답 페널티'));

  // 새로고침 복구 확인 (ssd-cb-solo)
  const savedCb = store['ssd-cb-solo'];
  const bootedCb = !!savedCb && SSDCube.boot() && SSDCube.peek().phase === 'play' && SSDCube.peek().penLeft > 10000;
  ok('큐브 세기 혼자하기 새로고침 시 진행 상태와 남은 페널티 시간이 자동 복구된다', bootedCb);

  // 페널티 해제 시뮬레이션(shiftTime(-25000) 대신 세션 수정 후 부트) -> 정답 제출 -> 층별 분해 reveal 전환 확인
  const ssCb = JSON.parse(store['ssd-cb-solo']);
  ssCb.penUntil = 0;
  ssCb.gAt = Date.now() - 25000;
  store['ssd-cb-solo'] = JSON.stringify(ssCb);
  SSDCube.boot();
  for (const ch of String(cbS1.total)) fireCb('key', { k: ch });
  fireCb('key', { k: 'ok' });
  const cbRev = SSDCube.peek();
  ok('큐브 세기 정답 제출: reveal 단계로 전환되고 승자/정답 배너(.cbwin) · 층별 분해(1층/전체) · 3D 회전·높이 숫자 컨트롤이 표시된다',
    cbRev.phase === 'reveal' && cbPaint.board.includes('class="cbwin ') && cbPaint.board.includes('1라운드 정답 성공!') && cbPaint.board.includes('data-cb="layer"') && cbPaint.board.includes('data-cb="heights"'));
  // 3라운드 끝까지 진행해 종료 복기 탭(1R~3R) 검증
  const cbR0TotMulti = cbS1.total;
  for (let r = 1; r < 3; r++) {
    fireCb('next');
    const curCbM = SSDCube.peek();
    for (const ch of String(curCbM.total)) fireCb('key', { k: ch });
    fireCb('key', { k: 'ok' });
  }
  fireCb('revr', { r: '0' });
  const cbRevTabOk = SSDCube.peek().phase === 'end' && SSDCube.peek().revRound === 0
    && cbPaint.board.includes('data-cb="revr" data-r="0"')
    && cbPaint.board.includes('1R 정답 공개')
    && cbPaint.board.includes(String(cbR0TotMulti) + '개');
  ok('큐브 세기 종료 화면에서 라운드별 복기 탭(1R~NR)으로 이전 라운드 큐브를 조회할 수 있다', cbRevTabOk);
  await SSDCube.leave();

  // 오늘의 큐브 세기(단판 1라운드) 데일리 시드·날짜 복구 및 1문제 정답 즉시 완료(stat.daily) 검증
  cbLastRes = null;
  await SSDCube.startSolo('solo', { diff: 'normal', rounds: 1, viewMode: 'fix', penSec: 20, dailySeed: 55111, dailyDate });
  const cbDailySaved = JSON.parse(store['ssd-cb-solo'] || '{}');
  const cbDailyBootOk = cbDailySaved.dailyDate === dailyDate && cbDailySaved.seed === 55111 && cbDailySaved.rounds === 1 && SSDCube.boot();
  const curCbDaily = SSDCube.peek();
  for (const ch of String(curCbDaily.total)) fireCb('key', { k: ch });
  fireCb('key', { k: 'ok' });
  ok('오늘의 큐브 세기(단판 1라운드) 날짜·시드 복구 및 1문제 정답 시 즉시 완료(stat.daily)가 전달된다',
    cbDailyBootOk && SSDCube.peek().phase === 'end' && cbLastRes && cbLastRes.title.includes('오늘의 큐브 세기')
    && cbLastRes.stat && cbLastRes.stat.game === 'cube' && cbLastRes.stat.daily === true
    && cbLastRes.stat.dailyDate === dailyDate && cbLastRes.stat.outcome === 'win');
  await SSDCube.leave();

  // 큐브 세기 관전 해시(#y- vs #z-), 만원 방 관전 전환(full), 관전자 결과팝업/기권경고 차단, 재경기 이탈자 제외
  let cbPeersList = [];
  cbMockRoom = {
    join: async () => ({
      peers: () => cbPeersList,
      clock: () => 0,
      presence: async () => {},
      onPeers: () => () => {},
      leave: async () => {}
    })
  };
  global.location.hash = '#z-abcd';
  const cbRejectZ = SSDCube.fromHash();
  global.location.hash = '#y-abcd';
  const cbAcceptY = SSDCube.fromHash();
  await new Promise(r => setTimeout(r, 10));
  const cbWatchRole = SSDCube.peek().role;
  await SSDCube.leave();
  ok('큐브 세기 fromHash: #z-는 거부하고 #y-는 관전(role=S)으로 진입한다', !cbRejectZ && cbAcceptY && cbWatchRole === 'S');

  cbPeersList = [{
    updatedAt: Date.now(),
    presence: {
      g: 'cube', code: 'cbf1', role: 'A', pid: 'h1', name: '방장', ep: 0, go: 0, sep: 0,
      max: 2, diff: 'normal', rounds: 1, vm: 'fix', pen: 20, ok: ['h1', 'p2'],
      seats: [{ p: 'h1', n: '방장' }, { p: 'p2', n: '상대' }],
      rec: { v: 1, a: { '0': [{ v: 1, t: 1000 }] }, n: {} }
    }
  }];
  await SSDCube.start('B', 'cbf1');
  const cbFullOk = SSDCube.peek().phase === 'full' && cbPaint.board.includes('data-cb="towatch"');
  await SSDCube.leave();
  ok('큐브 세기 만원/진행중 방 입장 시 full 화면과 관전 전환 버튼이 표시된다', cbFullOk);

  const cbAns0 = SSDCube.rules.genPuzzle(12345, 0, 'normal').total;
  const cbAns1 = SSDCube.rules.genPuzzle(12345, 1, 'normal').total;
  const cbAns2 = SSDCube.rules.genPuzzle(12345, 2, 'normal').total;
  const cbDoneRecA = { v: 5, a: { '0': [{ v: cbAns0, t: 1000 }], '1': [{ v: cbAns1, t: 1000 }], '2': [{ v: cbAns2, t: 1000 }] }, n: { '0': 1, '1': 1 } };
  const cbDoneRecB = { v: 5, a: { '0': [{ v: cbAns0, t: 1500 }], '1': [{ v: cbAns1, t: 1500 }], '2': [{ v: cbAns2, t: 1500 }] }, n: { '0': 1, '1': 1 } };
  cbPeersList = [
    {
      updatedAt: Date.now(),
      presence: {
        g: 'cube', code: 'cbs1', role: 'A', pid: 'h1', name: '방장', ep: 0, go: 0, sep: 0,
        max: 2, diff: 'normal', rounds: 3, vm: 'fix', pen: 20, ok: ['h1', 'p2'], seed: 12345,
        seats: [{ p: 'h1', n: '방장' }, { p: 'p2', n: '상대' }],
        rec: cbDoneRecA
      }
    },
    {
      updatedAt: Date.now(),
      presence: {
        g: 'cube', code: 'cbs1', role: 'B', pid: 'p2', name: '상대', ep: 0,
        rec: cbDoneRecB
      }
    }
  ];
  cbLastRes = 'unset'; cbConfirmCalls = 0;
  await SSDCube.start('S', 'cbs1');
  const cbSpecEndOk = SSDCube.peek().phase === 'end' && cbLastRes === null && !cbPaint.ctrl.includes('data-cb="respop"') && !cbPaint.ctrl.includes('data-cb="quit"');
  fireCb('quit');
  await new Promise(r => setTimeout(r, 10));
  ok('큐브 세기 관전자는 종료 결과 팝업과 기권 확인 팝업 없이 퇴장한다', cbSpecEndOk && cbConfirmCalls === 0 && !SSDCube.active());

  cbPeersList = [
    { updatedAt: Date.now(), presence: { g: 'cube', code: 'cbr1', role: 'B', pid: 'p2', name: '생존', ep: 0, rec: { v: 0, a: {}, n: {} }, left: false } },
    { updatedAt: Date.now(), presence: { g: 'cube', code: 'cbr1', role: 'B', pid: 'p3', name: '이탈', ep: 0, rec: { v: 0, a: {}, n: {} }, left: true } }
  ];
  await SSDCube.start('A', 'cbr1', {
    made: true, max: 3, diff: 'normal', rounds: 1, viewMode: 'fix', penSec: 20,
    restore: {
      code: 'cbr1', role: 'A', made: true, name: '방장', pid: 'h1', epoch: 0, go: 0, seed: 12345,
      ok: ['h1', 'p2', 'p3'], seatsEp: 0, seats: [{ p: 'h1', n: '방장' }, { p: 'p2', n: '생존' }, { p: 'p3', n: '이탈' }],
      rec: { v: 0, a: {}, n: {} }
    }
  });
  fireCb('again');
  const cbRematchActive = JSON.parse(store['ssd-cb'] || '{}');
  const cbActiveKeepOk = cbRematchActive.epoch === 1 && cbRematchActive.go === 1
    && Array.isArray(cbRematchActive.seats) && cbRematchActive.seats.length === 2
    && cbRematchActive.seats.every(s => s.p !== 'p3');
  cbPeersList = [
    { updatedAt: Date.now(), presence: { g: 'cube', code: 'cbr1', role: 'B', pid: 'p2', name: '생존', ep: 1, rec: { v: 0, a: {}, n: {} }, left: true } }
  ];
  fireCb('again');
  const cbRematchLobby = JSON.parse(store['ssd-cb'] || '{}');
  const cbFallbackLobbyOk = cbRematchLobby.epoch === 2 && cbRematchLobby.go === -1 && Array.isArray(cbRematchLobby.ok) && cbRematchLobby.ok.length === 1;
  await SSDCube.leave();
  cbMockRoom = null;
  ok('큐브 세기 온라인 재경기 시 이탈자는 제외되고 2인 미만이면 대기실로 복귀한다', cbActiveKeepOk && cbFallbackLobbyOk);

  // 네모 세기(rect.js) 타임어택 · 오답 페널티 20초 잠금 · 새로고침 복구 · 정답 네모 하이라이트 탐색 · 온라인 예외 검증
  let rtClick = null, rtKey = null;
  const origAdd6 = global.document.addEventListener;
  global.document.addEventListener = (ev, fn) => { if (ev === 'click') rtClick = fn; else if (ev === 'keydown') rtKey = fn; };
  delete require.cache[require.resolve(path.join(root, 'rect.js'))];
  const SSDRect = require(path.join(root, 'rect.js'));
  global.document.addEventListener = origAdd6;
  ok('SSDRect.startSolo 함수가 정상 노출되어 있다', typeof SSDRect.startSolo === 'function');

  let rtPaint = null, rtMockRoom = null, rtLastRes = null, rtConfirmCalls = 0;
  SSDRect.init({
    paint: (who, board, ctrl, info, _in, _ks, topG) => { rtPaint = { who, board, ctrl, info, topG }; },
    say: () => {},
    esc: s => String(s),
    getRoom: async () => rtMockRoom,
    newCode: () => 'rtcd',
    gauge: (id) => `<span class="gauge" id="${id}"><i></i></span>`,
    setGauge: () => {},
    setTopGauge: () => {},
    dclock: () => '01:20',
    limMs: m => m * 60000,
    showList: () => {},
    askName: () => {},
    showResult: (cfg) => { rtLastRes = cfg; },
    reopenResult: () => {},
    openMake: () => {},
    confirmNav: () => { rtConfirmCalls++; },
    getMode: () => mode,
    setMode: m => { mode = m; },
    myName: () => '검수자',
    myAv: () => 'd01',
    avHtml: () => '<span class="ux-av"></span>',
    leaveOthers: async () => {}
  });

  window.__rtSeed = 88888;
  await SSDRect.startSolo('solo', { diff: 'normal', rounds: 3, shapeMode: 'irreg', penSec: 20 });
  delete window.__rtSeed;
  const rtS1 = SSDRect.peek();
  ok('네모 세기 타임어택: 타깃 넘버 · 숫자 격자판(#rtGrid) · 키패드 · 상단 타이머(rtGauge)가 정상 렌더링된다',
    rtS1.phase === 'play' && rtS1.total > 0
    && rtPaint && rtPaint.board.includes('id="rtGrid"') && rtPaint.board.includes('타깃 넘버')
    && rtPaint.topG && rtPaint.topG.id === 'rtGauge');
  ok('네모 세기 화면에서 문제 다음에 입력판이 나오고 점수표는 그 뒤에 표시된다',
    rtPaint.who.includes('네모 세기') && /count-answer[\s\S]*class="rtpad"[\s\S]*class="rtsc"/.test(rtPaint.board));

  const fireRt = (a, ds = {}) => rtClick && rtClick({ target: { closest: () => ({ dataset: Object.assign({ rt: a }, ds), disabled: false }) } });
  for (const ch of String(rtS1.total + 2)) fireRt('key', { k: ch });
  fireRt('key', { k: 'ok' });
  const rtPen = SSDRect.peek();
  ok('네모 세기 오답 페널티: 오답 제출 시 약 20초 잠금(penLeft > 15000ms)과 페널티 안내가 활성화된다',
    rtPen.phase === 'play' && rtPen.penLeft > 15000 && rtPaint.board.includes('오답 페널티'));

  const savedRt = store['ssd-rt-solo'];
  const bootedRt = !!savedRt && SSDRect.boot() && SSDRect.peek().phase === 'play' && SSDRect.peek().penLeft > 10000;
  ok('네모 세기 혼자하기 새로고침 시 진행 상태와 남은 페널티 시간이 자동 복구된다', bootedRt);

  const ssRt = JSON.parse(store['ssd-rt-solo']);
  ssRt.penUntil = 0;
  ssRt.gAt = Date.now() - 25000;
  store['ssd-rt-solo'] = JSON.stringify(ssRt);
  SSDRect.boot();
  for (const ch of String(rtS1.total)) fireRt('key', { k: ch });
  fireRt('key', { k: 'ok' });
  const rtRev = SSDRect.peek();
  fireRt('revstep', { d: '1' });
  const rtStepped = SSDRect.peek().revIdx === (rtRev.total > 1 ? 1 : 0);
  ok('네모 세기 정답 제출: reveal 단계로 전환되고 승자/정답 배너(.rtwin) · 정답 직사각형 하이라이트(.rthlbox) · 탐색이 동작한다',
    rtRev.phase === 'reveal' && rtPaint.board.includes('class="rtwin ') && rtPaint.board.includes('1라운드 정답 성공!') && rtPaint.board.includes('class="rthlbox"') && rtPaint.board.includes('data-rt="revstep"') && rtStepped);

  // 마지막 라운드까지 완료해 end 화면에서도 결과 팝업 닫힘 상태의 화살표 키 탐색 및 1R 복기 탭이 동작하는지 검증
  for (let r = 0; r < 2; r++) {
    fireRt('next');
    const curRt = SSDRect.peek();
    for (const ch of String(curRt.total)) fireRt('key', { k: ch });
    fireRt('key', { k: 'ok' });
  }
  const rtEnd = SSDRect.peek();
  global.document.getElementById('bdPop').hidden = true;
  const resPopEl = global.document.getElementById('resPop');
  resPopEl.hidden = false;
  const beforeEndIdx = SSDRect.peek().revIdx;
  if (rtKey) rtKey({ key: 'ArrowRight', preventDefault() {} });
  const blockedWhileModal = SSDRect.peek().revIdx === beforeEndIdx;
  resPopEl.hidden = true;
  if (rtKey) rtKey({ key: 'ArrowRight', preventDefault() {} });
  const steppedInEnd = SSDRect.peek().revIdx === (rtEnd.total > 1 ? (beforeEndIdx + 1) % rtEnd.total : 0);
  ok('네모 세기 종료 화면에서도 결과 팝업이 닫혀 있으면 ←/→ 키로 정답 네모를 탐색할 수 있다',
    rtEnd.phase === 'end' && blockedWhileModal && steppedInEnd);
  fireRt('revr', { r: '0' });
  const rtRevTabOk = SSDRect.peek().phase === 'end' && SSDRect.peek().revRound === 0
    && rtPaint.board.includes('data-rt="revr" data-r="0"')
    && rtPaint.board.includes('1R 정답 · 타깃 ' + rtS1.target);
  ok('네모 세기 종료 화면에서 라운드별 복기 탭(1R~NR)으로 이전 라운드 네모를 조회할 수 있다', rtRevTabOk);
  await SSDRect.leave();

  // 오늘의 네모 세기(단판 1라운드) 데일리 시드·날짜 복구 및 1문제 정답 즉시 완료(stat.daily) 검증
  rtLastRes = null;
  await SSDRect.startSolo('solo', { diff: 'normal', rounds: 1, shapeMode: 'mix', penSec: 20, dailySeed: 66222, dailyDate });
  const rtDailySaved = JSON.parse(store['ssd-rt-solo'] || '{}');
  const rtDailyBootOk = rtDailySaved.dailyDate === dailyDate && rtDailySaved.seed === 66222 && rtDailySaved.rounds === 1 && SSDRect.boot();
  const curRtDaily = SSDRect.peek();
  for (const ch of String(curRtDaily.total)) fireRt('key', { k: ch });
  fireRt('key', { k: 'ok' });
  ok('오늘의 네모 세기(단판 1라운드) 날짜·시드 복구 및 1문제 정답 시 즉시 완료(stat.daily)가 전달된다',
    rtDailyBootOk && SSDRect.peek().phase === 'end' && rtLastRes && rtLastRes.title.includes('오늘의 네모 세기')
    && rtLastRes.stat && rtLastRes.stat.game === 'rect' && rtLastRes.stat.daily === true
    && rtLastRes.stat.dailyDate === dailyDate && rtLastRes.stat.outcome === 'win');
  await SSDRect.leave();

  // 네모 세기 만원 방 관전 전환(full), 관전자 결과팝업/기권경고 차단, 재경기 이탈자 제외
  let rtPeersList = [];
  rtMockRoom = {
    join: async () => ({
      peers: () => rtPeersList,
      clock: () => 0,
      presence: async () => {},
      onPeers: () => () => {},
      leave: async () => {}
    })
  };
  rtPeersList = [{
    updatedAt: Date.now(),
    presence: {
      g: 'rect', code: 'rtf1', role: 'A', pid: 'h1', name: '방장', ep: 0, go: 0, sep: 0,
      max: 2, diff: 'normal', rounds: 1, sm: 'mix', pen: 20, ok: ['h1', 'p2'],
      seats: [{ p: 'h1', n: '방장' }, { p: 'p2', n: '상대' }],
      rec: { v: 1, a: { '0': [{ v: 1, t: 1000 }] }, n: {} }
    }
  }];
  await SSDRect.start('B', 'rtf1');
  const rtFullOk = SSDRect.peek().phase === 'full' && rtPaint.board.includes('data-rt="towatch"');
  await SSDRect.leave();
  ok('네모 세기 만원/진행중 방 입장 시 full 화면과 관전 전환 버튼이 표시된다', rtFullOk);

  const rtAns0 = SSDRect.rules.genPuzzle(12345, 0, 'normal', 'mix').total;
  const rtAns1 = SSDRect.rules.genPuzzle(12345, 1, 'normal', 'mix').total;
  const rtAns2 = SSDRect.rules.genPuzzle(12345, 2, 'normal', 'mix').total;
  const rtDoneRecA = { v: 5, a: { '0': [{ v: rtAns0, t: 1000 }], '1': [{ v: rtAns1, t: 1000 }], '2': [{ v: rtAns2, t: 1000 }] }, n: { '0': 1, '1': 1 } };
  const rtDoneRecB = { v: 5, a: { '0': [{ v: rtAns0, t: 1500 }], '1': [{ v: rtAns1, t: 1500 }], '2': [{ v: rtAns2, t: 1500 }] }, n: { '0': 1, '1': 1 } };
  rtPeersList = [
    {
      updatedAt: Date.now(),
      presence: {
        g: 'rect', code: 'rts1', role: 'A', pid: 'h1', name: '방장', ep: 0, go: 0, sep: 0,
        max: 2, diff: 'normal', rounds: 3, sm: 'mix', pen: 20, ok: ['h1', 'p2'], seed: 12345,
        seats: [{ p: 'h1', n: '방장' }, { p: 'p2', n: '상대' }],
        rec: rtDoneRecA
      }
    },
    {
      updatedAt: Date.now(),
      presence: {
        g: 'rect', code: 'rts1', role: 'B', pid: 'p2', name: '상대', ep: 0,
        rec: rtDoneRecB
      }
    }
  ];
  rtLastRes = 'unset'; rtConfirmCalls = 0;
  await SSDRect.start('S', 'rts1');
  const rtSpecEndOk = SSDRect.peek().phase === 'end' && rtLastRes === null && !rtPaint.ctrl.includes('data-rt="respop"') && !rtPaint.ctrl.includes('data-rt="quit"');
  fireRt('quit');
  await new Promise(r => setTimeout(r, 10));
  ok('네모 세기 관전자는 종료 결과 팝업과 기권 확인 팝업 없이 퇴장한다', rtSpecEndOk && rtConfirmCalls === 0 && !SSDRect.active());

  rtPeersList = [
    { updatedAt: Date.now(), presence: { g: 'rect', code: 'rtr1', role: 'B', pid: 'p2', name: '생존', ep: 0, rec: { v: 0, a: {}, n: {} }, left: false } },
    { updatedAt: Date.now(), presence: { g: 'rect', code: 'rtr1', role: 'B', pid: 'p3', name: '이탈', ep: 0, rec: { v: 0, a: {}, n: {} }, left: true } }
  ];
  await SSDRect.start('A', 'rtr1', {
    made: true, max: 3, diff: 'normal', rounds: 1, shapeMode: 'mix', penSec: 20,
    restore: {
      code: 'rtr1', role: 'A', made: true, name: '방장', pid: 'h1', epoch: 0, go: 0, seed: 12345,
      ok: ['h1', 'p2', 'p3'], seatsEp: 0, seats: [{ p: 'h1', n: '방장' }, { p: 'p2', n: '생존' }, { p: 'p3', n: '이탈' }],
      rec: { v: 0, a: {}, n: {} }
    }
  });
  fireRt('again');
  const rtRematchActive = JSON.parse(store['ssd-rt'] || '{}');
  const rtActiveKeepOk = rtRematchActive.epoch === 1 && rtRematchActive.go === 1
    && Array.isArray(rtRematchActive.seats) && rtRematchActive.seats.length === 2
    && rtRematchActive.seats.every(s => s.p !== 'p3');
  rtPeersList = [
    { updatedAt: Date.now(), presence: { g: 'rect', code: 'rtr1', role: 'B', pid: 'p2', name: '생존', ep: 1, rec: { v: 0, a: {}, n: {} }, left: true } }
  ];
  fireRt('again');
  const rtRematchLobby = JSON.parse(store['ssd-rt'] || '{}');
  const rtFallbackLobbyOk = rtRematchLobby.epoch === 2 && rtRematchLobby.go === -1 && Array.isArray(rtRematchLobby.ok) && rtRematchLobby.ok.length === 1;
  await SSDRect.leave();
  rtMockRoom = null;
  ok('네모 세기 온라인 재경기 시 이탈자는 제외되고 2인 미만이면 대기실로 복귀한다', rtActiveKeepOk && rtFallbackLobbyOk);

  // 러시안 룰렛 AI 대전 모듈 로드 및 실전 진행(시작 → 한 수 → 새로고침 복구 → 끝까지)과 숨은 정보 검증
  let rrClick = null;
  const origAdd7 = global.document.addEventListener;
  global.document.addEventListener = (ev, fn) => { if (ev === 'click') rrClick = fn; };
  delete require.cache[require.resolve(path.join(root, 'roulette.js'))];
  const SSDRoulette = require(path.join(root, 'roulette.js'));
  global.document.addEventListener = origAdd7;
  let rrPaint = null, rrResult = null;
  const rrShots = [], rrSaid = [];
  SSDRoulette.init({
    paint: (who, board, ctrl, info, on, extra, topG) => { rrPaint = { who, board, ctrl, info, topG }; const p = SSDRoulette.peek(); rrShots.push({ who, board, phase: p.phase, shown: p.shown, mySeat: p.mySeat, score: p.score.length }); },
    say: t => { const p = SSDRoulette.peek(); if (p.phase !== 'end') rrSaid.push(t); },
    esc: s => String(s),
    getRoom: async () => null,
    newCode: () => 'rrcd',
    setGauge: () => {},
    dclock: () => '01:00',
    showList: () => {},
    askName: () => {},
    showResult: r => { rrResult = r; },
    reopenResult: () => {},
    openMake: () => {},
    confirmNav: () => {},
    getMode: () => mode,
    setMode: m => { mode = m; },
    myName: () => '검수자',
    leaveOthers: async () => {}
  });
  const fireRr = (a, ds = {}) => rrClick({ target: { closest: () => ({ dataset: Object.assign({ rr: a }, ds), disabled: false }) } });
  const rrUntil = async (fn, ms) => { for (const end = Date.now() + ms; Date.now() < end;) { if (fn()) return true; await new Promise(r => setTimeout(r, 20)); } return !!fn(); };
  const rrMyTurn = () => { const p = SSDRoulette.peek(); return p.phase === 'play' && p.mover === p.me; };
  window.__rrSeed = 7; window.__rrStepMs = 1;
  await SSDRoulette.startSolo({ diff: 'normal', lim: 30 });
  ok('러시안 룰렛 AI 대전: 약실 6칸 · 여섯 자리 · 행동 단추 4개가 그려지고 내 차례가 온다',
    (rrPaint.board.match(/class="rrc[ "]/g) || []).length === 6 && (rrPaint.board.match(/data-rr="kind"/g) || []).length === 4
    && [0, 1, 2, 3, 4, 5].every(s => rrPaint.board.includes((s + 1) + '번 자리')) && rrPaint.ctrl.includes('그만하기')
    && rrPaint.topG.id === 'rrGauge' && await rrUntil(rrMyTurn, 3000));
  const rrTurn0 = SSDRoulette.peek().turn;
  fireRr('kind', { k: 'r' }); fireRr('opt', { v: '1' }); fireRr('ok');
  const rrSaved1 = JSON.parse(store['ssd-rr-solo'] || '{}');
  const rrMoved = SSDRoulette.peek().turn > rrTurn0 && JSON.stringify(rrSaved1.rec && rrSaved1.rec.m) === JSON.stringify({ [rrTurn0]: ['r', 1] }) && rrPaint.who.includes('내 크레딧 <b>13</b>');
  ok('러시안 룰렛 AI 대전: 행동 → 칸 수 → 확정으로 한 수를 두면 크레딧이 줄고 다음 차례로 넘어간다', rrMoved);
  mode = 'home';
  const rrBooted = SSDRoulette.boot() && mode === 'roulette' && SSDRoulette.peek().phase === 'play' && SSDRoulette.peek().turn > rrTurn0 && rrPaint.who.includes('내 크레딧 <b>13</b>');
  const rrSaved2 = JSON.parse(store['ssd-rr-solo'] || '{}');
  ok('러시안 룰렛 혼자하기(AI 대전) 새로고침 시 같은 판 · 같은 기록으로 복구된다', rrBooted && rrSaved2.seed === 7 && rrSaved2.lim === 30 && JSON.stringify(rrSaved2.rec) === JSON.stringify(rrSaved1.rec));
  window.__rrLimitMs = 1; // 이제부터 내 차례도 시간 초과로 컴퓨터가 고른다
  const rrEnded = await rrUntil(() => SSDRoulette.peek().phase === 'end', 30000), rrEnd = SSDRoulette.peek();
  ok('러시안 룰렛 AI 대전: 시간이 지나면 대신 고르며 끝까지 가고 2명 탈락 · 4명 생존 결과가 나온다',
    rrEnded && rrEnd.score.length === 6 && rrEnd.score.filter(x => x[1]).length === 2 && !!rrResult && rrResult.stat.game === 'roulette'
    && (rrResult.list.match(/<b>생존<\/b>/g) || []).length === 4 && (rrResult.list.match(/<b>탈락<\/b>/g) || []).length === 2, rrEnd.phase + ' ' + rrEnd.turn);
  // 그린 화면마다 그때까지의 판을 다시 계산해, 남의 비공개 행동이 모두 똑같이 보였는지 센다
  const rrRec = JSON.parse(store['ssd-rr-solo']).rec;
  let rrHid = 0, rrLeak = '';
  rrShots.filter(x => x.phase !== 'end').forEach(x => {
    const d = SSDRoulette.rules.replay(7, 1, [rrRec], [false], 'normal', x.shown);
    const hid = SSDRoulette.rules.visible(d, x.mySeat, true).filter(e => e.s !== x.mySeat && (!e.a || e.a[0] === 'h' || e.a[0] === 't')).length;
    const rows = x.board.slice(x.board.indexOf('<tbody>')).split('<tr>').slice(1).map(r => r.split(/<td[^>]*>/).slice(1));
    const cells = rows.flatMap(r => r.length === 6 ? r.filter((c, s) => s !== x.mySeat) : []).map(c => c.split('</td>')[0]);
    if (cells.filter(c => c === '비공개').length !== hid) rrLeak = rrLeak || '비공개 수 ' + x.shown;
    if (cells.some(c => c && c !== '비공개' && !/^<b>(공개 |회전)/.test(c))) rrLeak = rrLeak || '행동 종류 ' + x.shown;
    if (/적립/.test(x.who + x.board) || x.score) rrLeak = rrLeak || '적립금·결과 ' + x.shown;
    rrHid = Math.max(rrHid, hid);
  });
  if (rrSaid.some(t => /\d번 .*의 (비공개 조사|조작|패스)|적립/.test(t))) rrLeak = rrLeak || '안내 문구';
  ok('러시안 룰렛 진행 중 화면·안내에 남의 비공개 행동 종류와 적립금이 없고, 끝난 뒤에만 공개된다',
    !rrLeak && rrHid > 0 && rrShots.length > 10 && rrPaint.board.includes('class="rrsec"'), rrLeak || '화면 ' + rrShots.length + '개, 비공개 ' + rrHid + '번');
  await SSDRoulette.leave();
  delete window.__rrSeed; delete window.__rrStepMs; delete window.__rrLimitMs;

  const wordSrc = fs.readFileSync(path.join(root, 'word.js'), 'utf8');
  const pokerSrc = fs.readFileSync(path.join(root, 'poker.js'), 'utf8');
  const wallSrc = fs.readFileSync(path.join(root, 'wall.js'), 'utf8');
  const omokSrc = fs.readFileSync(path.join(root, 'omok.js'), 'utf8');
  const cubeSrc = fs.readFileSync(path.join(root, 'cube.js'), 'utf8');
  const rectSrc = fs.readFileSync(path.join(root, 'rect.js'), 'utf8');
  const rouletteSrc = fs.readFileSync(path.join(root, 'roulette.js'), 'utf8');
  ok('벽바둑 판 확대(640px) 및 확대·축소(scale/wlpulse) 애니메이션 제거가 유지되어 있다',
    wallSrc.includes('.wlwrap{width:100%;max-width:640px') && !wallSrc.includes('scale(') && !wallSrc.includes('wlpulse'));
  ok('전 게임(9종) 혼자하기 모두 새로고침 복구(sessionStorage)가 구현되어 있다',
    html.includes('ssd-solo') && linkSrc.includes('ssd-lk-solo') && wordSrc.includes('ssd-wd-solo') && pokerSrc.includes('ssd-pk-solo') && wallSrc.includes('ssd-wl-solo') && omokSrc.includes('ssd-om-solo') && cubeSrc.includes('ssd-cb-solo') && rectSrc.includes('ssd-rt-solo') && rouletteSrc.includes('ssd-rr-solo'));
  ok('하단 규칙 컴팩트 탭(#rulesBox)과 2단계 방 만들기(9종 게임 선택 → 인원·옵션)가 구현되어 있다',
    html.includes('id="rulesBox"') && html.includes('data-rtab="poker"') && html.includes('data-rtab="wall"') && html.includes('data-rtab="omok"') && html.includes('data-rtab="cube"') && html.includes('data-rtab="rect"') && html.includes('data-rtab="roulette"')
    && html.includes('const GAME_META=') && html.includes("['math','link','word','poker','wall','omok','cube','rect','roulette']") && html.includes('data-mkgame="${id}"') && html.includes('STEP 2 / 2'));
  ok('모바일 · 태블릿(768px) · PC(1080px) 3단계 반응형 2열 무스크롤 레이아웃이 전 게임에 적용되어 있다',
    html.includes('@media (min-width:768px)') && html.includes('@media (min-width:1080px)')
    && omokSrc.includes('.omlayout') && omokSrc.includes('100dvh')
    && wallSrc.includes('.wllayout') && wallSrc.includes('100dvh')
    && pokerSrc.includes('.pklayout') && pokerSrc.includes('100dvh')
    && linkSrc.includes('.lklayout') && linkSrc.includes('100dvh')
    && wordSrc.includes('.wdlayout') && wordSrc.includes('100dvh')
    && cubeSrc.includes('.cblayout') && cubeSrc.includes('100dvh')
    && rectSrc.includes('.rtlayout') && rectSrc.includes('100dvh')
    && rouletteSrc.includes('.rrlayout') && rouletteSrc.includes('100dvh'));

  // 공용 UX 모듈(ux.js: 효과음·탭 알림·리액션·데일리 시드·전적 기록·결과 공유) 및 딜링/리플레이 검수
  const lstore = {};
  global.localStorage = { getItem: k => lstore[k] || null, setItem: (k, v) => { lstore[k] = String(v); }, removeItem: k => { delete lstore[k]; } };
  delete require.cache[require.resolve(path.join(root, 'ux.js'))];
  const SSDUX = require(path.join(root, 'ux.js'));
  const dSeed1 = SSDUX.dailySeed('math', '2026-12-10'), dSeed2 = SSDUX.dailySeed('math', '2026-12-10'), dSeed3 = SSDUX.dailySeed('link', '2026-12-10');
  SSDUX.recordResult({ key: 'k1', game: 'omok', outcome: 'win', diff: 'hard' });
  SSDUX.recordResult({ key: 'k1', game: 'omok', outcome: 'win', diff: 'hard' }); // 중복 키 무시 확인
  const uxSt = SSDUX.getStats();
  SSDUX.markDaily('math', '3/6');
  const uxDl = SSDUX.getDaily();
  SSDUX.openStats();
  const statsHtml = els.uxStatsPop ? els.uxStatsPop.innerHTML : '';
  const mathStatsRow = (statsHtml.split('ux-srow').find(s => s.includes('수식신호등')) || '');
  const linkStatsRow = (statsHtml.split('ux-srow').find(s => s.includes('컬러링크')) || '');
  const rectStatsRow = (statsHtml.split('ux-srow').find(s => s.includes('네모 세기')) || '');
  ok('수식신호등 둘이하기·다인전 전적·결과 공유가 연결되고 전적 팝업에 불가능한 수식신호등 AI 배지가 제외된다',
    html.includes("stat:{game:'math',outcome},shareText:share")
    && html.includes("SSDUX.recordResult({key:rcKey,game:'math',outcome})")
    && html.includes('data-act="rcshare"')
    && html.includes('SSDUX.copyShare(el._share)')
    && mathStatsRow.includes('수식신호등') && !mathStatsRow.includes('ux-bdgs')
    && linkStatsRow.includes('ux-bdgs') && rectStatsRow.includes('ux-bdgs'));
  const rotSet = new Set();
  ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'].forEach(ds => SSDUX.dailyGamesFor(ds).forEach(g => rotSet.add(g)));
  const dg1 = SSDUX.dailyGamesFor('2026-12-18'), dg2 = SSDUX.dailyGamesFor('2026-12-18');
  ok('공용 UX 모듈(ux.js): 오늘의 게임 3종 단판 로테이션 · 데일리 시드 결정론 · 전적 중복 방지 기록 · AI 격파 배지 정상 동작',
    dSeed1 === dSeed2 && dSeed1 !== dSeed3
    && JSON.stringify(dg1) === JSON.stringify(dg2) && dg1.length === 3 && rotSet.size >= 4
    && uxSt.g.omok.w === 1 && uxSt.g.omok.ai.hard === 1
    && uxDl.done.math === '3/6' && uxDl.streak >= 1 && uxDl.total === 3
    && Array.isArray(uxDl.games) && uxDl.games.length === 3
    && uxSrc0.includes('오늘의 큐브 세기') && uxSrc0.includes('오늘의 네모 세기')
    && html.includes("rounds:1,memSec:20,dailySeed:seed")
    && html.includes("rounds:1,viewMode:'fix'") && html.includes("rounds:1,shapeMode:'mix'")
    && html.includes('cube:(seed,dt)=>') && html.includes('rect:(seed,dt)=>'));
  SSDUX.markDaily('link', '완료', '2000-01-01');
  ok('이전 날짜의 판으로 오늘의 문제를 완료할 수 없다', !SSDUX.getDaily().done.link);
  SSDUX.saveGamePrefs('link', 'puzzle', {bn:9, sh:'oct', nb:2, diff:'hard'});
  SSDUX.saveGamePrefs('math', 'solo', {L:8, lv:4, soloLim:0});
  SSDUX.saveGamePrefs('poker', 'ai', {dailyDate, dailySeed:41725});
  SSDUX.saveGamePrefs('link', 'online', {bn:7});
  SSDUX.saveGamePrefs('math', 'solo', {secret:'secret-sentinel'});
  const recent = SSDUX.getRecentSolo();
  ok('빠른 시작 설정은 게임별로 복원하고 온라인·데일리·비밀 수식을 저장하지 않는다',
    recent.game === 'math' && recent.cfg.soloLim === 0 && recent.cfg.L === 8
    && SSDUX.getGamePrefs('link').cfg.bn === 9 && !SSDUX.getGamePrefs('poker')
    && !JSON.stringify(lstore).includes('secret-sentinel'));

  const netSrc = fs.readFileSync(path.join(root, 'net.js'), 'utf8');
  ok('효과음·데일리·전적 헤더 버튼 · 대기방/탭/필터/빠른시작 · 옵션 패널/실시간 요약 · 온라인 리액션 · 결과 공유가 구현되어 있다',
    html.includes('id="dailyBtn"') && html.includes('id="statsBtn"') && html.includes('id="muteBtn"')
    && html.includes('data-lflt=') && html.includes('lc-lobby') && html.includes('class="lc-tabs"') && html.includes('data-qai="${id}"')
    && html.includes('id="mkSumTxt"') && html.includes('class="mk-panel"') && html.includes('data-rshare="1"')
    && netSrc.includes('emit: function') && netSrc.includes('onEvent: function'));
  ok('카드/돌 순차 딜링·등장 애니메이션(pkdeal · commdeal · wddeal · omplace)과 종료 리플레이(#omReplay · #wlReplay)가 적용되어 있다',
    pokerSrc.includes('@keyframes pkdeal') && pokerSrc.includes('commdeal')
    && wordSrc.includes('@keyframes wddeal')
    && omokSrc.includes('@keyframes omplace') && omokSrc.includes('id="omReplay"')
    && wallSrc.includes('id="wlReplay"'));
  ok('오목·포커·벽바둑 보드 위치 고정(모바일 액션/결과/리플레이 판 하단 배치 · 상단 .who 최소 높이 · 터치 확대 차단)이 적용되어 있다',
    omokSrc.includes('.omwrap{order:3}.omacts{order:4}') && omokSrc.includes('.omlayout .ux-rpl{order:7}') && omokSrc.includes('body.omok .who{min-height:')
    && pokerSrc.includes('.pkgrid{order:5}.pkacts,.pknote{order:6}.pkres{order:7}') && pokerSrc.includes('body.poker .who{min-height:') && pokerSrc.includes('@media (max-width:767px){') && pokerSrc.includes('aspect-ratio:5/4.2')
    && wallSrc.includes('.wllayout .ux-rpl{order:5}') && wallSrc.includes('body.wall .who{min-height:'));
  ok('자동 방제목 업그레이드 · 대기방/방 내부 QR·관전링크 제거 · 수식신호등 PC 우측 키패드가 적용되어 있다',
    html.includes("'치밀한'") && html.includes("'전략가'")
    && !html.includes('data-act="lqr"') && !html.includes('data-act="lobbyqr"') && !html.includes('class="lc-qr-box"')
    && html.includes('function showQrPop(')
    && !html.includes('관전 링크 복사') && !linkSrc.includes('관전 링크 복사') && !wordSrc.includes('관전 링크 복사')
    && !pokerSrc.includes('관전 링크 복사') && !wallSrc.includes('관전 링크 복사') && !omokSrc.includes('관전 주소:')
    && html.includes('id="mathStage"') && html.includes('body.mathplay .math-stage'));
  const homeDevilPath = path.join(root, 'icons/home-devil.svg');
  const homeDevilSrc = fs.existsSync(homeDevilPath) ? fs.readFileSync(homeDevilPath, 'utf8') : '';
  ok('대기실 상단 새로고침 버튼 · 첫 화면 전용 메인 QR · 첫 화면 투명 악마 SVG · 9종 공통 상단 고정 타이머 및 레이아웃이 적용되어 있다',
    html.includes('data-act="lrefresh"') && html.includes('function refreshLobby(') && netSrc.includes('refresh: function')
    && html.includes('id="homeQrBox"') && html.includes('function renderHomeQr(') && html.includes('body.home .topgauge{display:none}')
    && homeDevilSrc.includes('<svg') && !homeDevilSrc.includes('<rect') && html.includes('src="icons/home-devil.svg"')
    && html.includes('.topgauge{position:sticky;top:0;z-index:45')
    && html.includes('function setTopGauge(') && html.includes('setTopGauge,dclock')
    && linkSrc.includes("A.setGauge('lkGauge', leftFrac(), msLeft())") && !linkSrc.includes("A.gauge('lkGauge'")
    && wordSrc.includes("A.setGauge('wdGauge', leftFrac(), msLeft())") && !wordSrc.includes("A.gauge('wdGauge'")
    && pokerSrc.includes("A.setGauge('pkGauge', leftFrac(), msLeft())") && !pokerSrc.includes("A.gauge('pkGauge'")
    && wallSrc.includes("A.setGauge('wlGauge', leftFrac(), msLeft())") && !wallSrc.includes("A.gauge('wlGauge'")
    && omokSrc.includes("A.setGauge('omGauge', leftFrac(), msLeft())") && !omokSrc.includes("A.gauge('omGauge'")
    && cubeSrc.includes("A.setGauge('cbGauge', leftFrac(d), msLeft(d))") && !cubeSrc.includes("A.gauge('cbGauge'")
    && rectSrc.includes("A.setGauge('rtGauge', leftFrac(d), msLeft(d))") && !rectSrc.includes("A.gauge('rtGauge'")
    && rouletteSrc.includes("A.setGauge('rrGauge', leftFrac(), msLeft())") && !rouletteSrc.includes("A.gauge('rrGauge'")
    && html.includes('body.inplay .wrap{') && html.includes('body.inplay .ctrl{'));
  ok('전 게임(9종) 새로고침 시 타이머 보존(connecting/wait 구간 gAt 유지 · sessionStorage 독립 저장) 및 수식 1:1 타이머 전환(syncOnlineTimer · scoreOppGuesses)이 적용되어 있다',
    html.includes('function syncOnlineTimer(') && html.includes('function saveOnlineSession(') && html.includes('function scoreOppGuesses(')
    && linkSrc.includes("if (d.phase === 'connecting' || d.phase === 'wait') return d;")
    && wordSrc.includes("if (d.phase === 'connecting' || d.phase === 'wait') return d;")
    && pokerSrc.includes("if (d.phase === 'connecting' || d.phase === 'wait') return d;")
    && wallSrc.includes("if (d.phase === 'connecting' || d.phase === 'wait') return d;")
    && omokSrc.includes("if (d.phase === 'connecting' || d.phase === 'wait') return d;")
    && cubeSrc.includes("if (d.phase === 'connecting' || d.phase === 'wait') return d;")
    && rectSrc.includes("if (d.phase === 'connecting' || d.phase === 'wait') return d;")
    && rouletteSrc.includes("if (d.phase === 'connecting' || d.phase === 'wait') return d;"));
  ok('수식신호등 순차 타일 오픈(170ms 간격 · holdMathReveal) 후 "정답입니다!" 안내 및 결과 팝업 지연 표시가 적용되어 있다',
    html.includes('function holdMathReveal(') && html.includes('function playRowFlip(')
    && html.includes('animation-delay:${i*170}ms') && html.includes('정답입니다!'));

  // 전 게임(9종) 잠시 멈춤(1회 · 최대 1분 · 양쪽 조작 차단 및 화면 가림) 검증
  const uxSrc = fs.readFileSync(path.join(root, 'ux.js'), 'utf8');
  let shiftedDt = 0;
  SSDUX.resetPauseState();
  SSDUX.setPauseHandler(dt => { shiftedDt = dt; });
  SSDUX.syncPauseContext({ gk: 'verify:pause:1', canPause: true, isSpec: false, pid: 'p1', name: '검수자' });
  const pReq1 = SSDUX.requestPause();
  const pActive = SSDUX.isPaused();
  const pDupWhile = SSDUX.requestPause();
  const pResume = SSDUX.resumePause();
  const pAfter = SSDUX.isPaused();
  const pReq2 = SSDUX.requestPause(); // 같은 게임 2회 차단
  SSDUX.syncPauseContext({ gk: 'verify:pause:2', canPause: true, isSpec: false, pid: 'p1', name: '검수자' });
  const pNewGame = SSDUX.requestPause(); // 새 게임에서는 다시 1회 가능
  SSDUX.resumePause();
  SSDUX.resetPauseState();
  ok('전 게임(9종) 잠시 멈춤(1회 · 최대 1분 · 화면 가림 · 양쪽 조작 차단 · 타이머 보정)이 적용되어 있다',
    pReq1 === true && pActive === true && pDupWhile === false && pResume === true && pAfter === false && pReq2 === false && pNewGame === true
    && SSDUX.PAUSE_MAX_MS === 60000
    && uxSrc.includes('body.ux-paused .wrap') && uxSrc.includes('uxPauseMask') && uxSrc.includes('blockPausedKey')
    && netSrc.includes('setPause: function') && netSrc.includes('onPause: function')
    && html.includes('id="pauseBtn"') && html.includes('function getPauseCtx(') && html.includes('function shiftActiveTime(')
    && linkSrc.includes('api.pauseInfo =') && linkSrc.includes('api.shiftTime =')
    && wordSrc.includes('api.pauseInfo =') && wordSrc.includes('api.shiftTime =')
    && pokerSrc.includes('api.pauseInfo =') && pokerSrc.includes('api.shiftTime =')
    && wallSrc.includes('api.pauseInfo =') && wallSrc.includes('api.shiftTime =')
    && omokSrc.includes('api.pauseInfo =') && omokSrc.includes('api.shiftTime =')
    && cubeSrc.includes('api.pauseInfo =') && cubeSrc.includes('api.shiftTime =')
    && rectSrc.includes('api.pauseInfo =') && rectSrc.includes('api.shiftTime =')
    && rouletteSrc.includes('api.pauseInfo =') && rouletteSrc.includes('api.shiftTime ='));

  // 온라인 채팅·리액션(1분당 3회 제한 · 접힘 토글 · 아이디 유지 + 내용 강조 스타일) 검증
  const emittedEvs = [];
  let evListener = null;
  SSDUX.resetChatQuota();
  SSDUX.bindRoom({
    emit: d => emittedEvs.push(d),
    onEvent: cb => { evListener = cb; return () => { evListener = null; }; }
  }, () => '검수자');
  const ch1 = SSDUX.sendChat('안녕하세요!');
  const ch2 = SSDUX.sendReact('🔥');
  const ch3 = SSDUX.sendChat('한 수 배우겠습니다');
  const ch4 = SSDUX.sendChat('4번째는 차단되어야 함');
  const qNow = SSDUX.chatQuota();
  const qLater = SSDUX.chatQuota(Date.now() + 61000);
  SSDUX.unbindRoom();
  SSDUX.resetChatQuota();
  ok('온라인 채팅·리액션(접힘 토글 · 1분당 3회 제한 · 아이디 유지 + 큰 강조 스타일 · 버블링/숨김 방어)이 적용되어 있다',
    SSDUX.CHAT_LIMIT === 3 && SSDUX.CHAT_WINDOW_MS === 60000
    && ch1 === true && ch2 === true && ch3 === true && ch4 === false
    && emittedEvs.length === 3 && emittedEvs[0].t === 'chat' && emittedEvs[1].t === 'rx'
    && qNow.left === 0 && qNow.waitSec > 0 && qLater.left === 3
    && uxSrc.includes('ux-chat-card') && uxSrc.includes('ux-chat-id') && uxSrc.includes('ux-chat-body')
    && uxSrc.includes('data-uxchat="toggle"') && uxSrc.includes('class="ux-cpop" hidden')
    && uxSrc.includes('.ux-rbar[hidden]{display:none!important}')
    && uxSrc.includes('.ux-ctog>*{pointer-events:none}')
    && uxSrc.includes('if (e.stopPropagation) e.stopPropagation();')
    && !uxSrc.includes('tg.innerHTML ='));

  // 테두리 없는 새 로고 · 24종 데빌 캐릭터 아바타 선택 및 전 게임(9종) 표시 검증
  const avList = SSDUX.AVATARS || [];
  const avTags = new Set(avList.map(a => a.tag));
  const avGenders = new Set(avList.map(a => a.g));
  const avAllSvgs = avList.every(a => { const s = SSDUX.avatarSvg(a.id); return s.startsWith('<svg ') && s.endsWith('</svg>'); });
  SSDUX.setAvatar('d13');
  const avSaved = SSDUX.getAvatar() === 'd13';
  const pickerHtml = SSDUX.avatarPickerHtml('d13', 'all');
  ok('테두리 없는 새 데빌 로고 · 24종 데빌 캐릭터(남/여 · 귀여운/무서운/웃긴/시크) 선택 및 전 게임(9종) 표시가 적용되어 있다',
    avList.length >= 24 && avGenders.has('남') && avGenders.has('여')
    && avTags.has('귀여운') && avTags.has('무서운') && avTags.has('웃긴') && avTags.has('시크')
    && avAllSvgs && avSaved && pickerHtml.includes('data-avpick="d24"') && pickerHtml.includes('data-avflt="웃긴"')
    && html.includes('border:0;border-radius:0;background:transparent') && html.includes('id="dlGold"')
    && html.includes('body.inplay .brand .ttl{display:none}') && uxSrc.includes('.hbtn[hidden]{display:none!important}')
    && html.includes('id="avPickBox"') && html.includes('data-avpick')
    && linkSrc.includes('avTag(') && wordSrc.includes('avTag(')
    && pokerSrc.includes('avTag(') && wallSrc.includes('avTag(') && omokSrc.includes('avTag(') && cubeSrc.includes('avTag(') && rectSrc.includes('avTag(') && rouletteSrc.includes('avTag('));

  // PWA 바로가기 아이콘 만들기(manifest · sw · PNG/SVG 앱 아이콘 · 설치 버튼/가이드) 검증
  let mfOk = false;
  try {
    const mf = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
    mfOk = mf.name === '악마들의 계획' && mf.display === 'standalone' && Array.isArray(mf.icons) && mf.icons.length >= 3;
  } catch (e) {}
  const pngSig = buf => buf && buf.length > 100 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const ic192 = fs.existsSync(path.join(root, 'icons/icon-192.png')) && pngSig(fs.readFileSync(path.join(root, 'icons/icon-192.png')));
  const ic512 = fs.existsSync(path.join(root, 'icons/icon-512.png')) && pngSig(fs.readFileSync(path.join(root, 'icons/icon-512.png')));
  const icIos = fs.existsSync(path.join(root, 'icons/apple-touch-icon.png')) && pngSig(fs.readFileSync(path.join(root, 'icons/apple-touch-icon.png')));
  const icSvg = fs.existsSync(path.join(root, 'icons/icon.svg')) && fs.readFileSync(path.join(root, 'icons/icon.svg'), 'utf8').includes('<svg');
  const swSrc = fs.existsSync(path.join(root, 'sw.js')) ? fs.readFileSync(path.join(root, 'sw.js'), 'utf8') : '';
  const swOk = swSrc.includes('SHELL_CACHE') && swSrc.includes('ASSET_CACHE') && swSrc.includes("tag !== 'ssd-turn'") && swSrc.includes('caches.match');
  ok('PWA 게임 바로가기 아이콘 만들기(manifest.webmanifest · sw.js · 192/512/iOS PNG+SVG 앱 아이콘 · 설치 버튼 및 기기별 안내)가 적용되어 있다',
    mfOk && ic192 && ic512 && icIos && icSvg && swOk
    && html.includes('rel="manifest" href="manifest.webmanifest"')
    && html.includes('rel="apple-touch-icon"')
    && html.includes('data-act="install"') && html.includes("act==='install'")
    && typeof SSDUX.promptInstall === 'function' && uxSrc.includes('beforeinstallprompt'));
  ok('전 게임(9종) 공용 기기 차례 알림(#alertBtn · ssd-turn)이 연결되어 있다',
    typeof SSDUX.turnAlertsSupported === 'function' && typeof SSDUX.toggleTurnAlerts === 'function'
    && uxSrc.includes("tag: 'ssd-turn'") && html.includes('id="alertBtn"') && uxSrc.includes('body:not(.inplay) #alertBtn')
    && html.includes("'math:'+ON.code+':'+ON.gKey") && wordSrc.includes("'wd:' + W.code + ':' + W.gKey")
    && pokerSrc.includes("'pk:' + P.code + ':' + P.gKey") && wallSrc.includes("'wl:' + W.code + ':' + W.gKey")
    && omokSrc.includes("'om:' + O.code + ':' + O.gKey") && cubeSrc.includes("'cb:' + CB.code + ':' + CB.gKey")
    && rectSrc.includes("'rt:' + RT.code + ':' + RT.gKey") && rouletteSrc.includes("'rr:' + W.code + ':' + W.gKey"));
  ok('모바일 겹침·조작성(3×3 필터 · 신규 배지 · 채팅 여백 · 오목 40px 버튼 · 큐브/네모 오답 중복 제거 및 .who 정렬)이 적용되어 있다',
    html.includes('grid-template-columns:repeat(3,minmax(0,1fr))')
    && html.includes('--chat-space:52px;padding-bottom:46px')
    && !html.includes('left:6px;font-size:10px')
    && uxSrc.includes('body.mathplay:has(.ux-rbar:not([hidden])) .box{padding-bottom:54px}')
    && omokSrc.includes('.ombtn{min-width:32px;min-height:40px')
    && !omokSrc.includes('min-height:28px')
    && cubeSrc.includes('body.cube .who{min-height:40px;font-size:14px;margin-bottom:4px}')
    && rectSrc.includes('body.rect .who{min-height:40px;font-size:14px;margin-bottom:4px}')
    && !cubeSrc.includes("A.say(CB.lastErr, 'bad')")
    && !rectSrc.includes("A.say(RT.lastErr, 'bad')"));
  ok('애플 디자인 시스템(Apple Dark · System Blue · Liquid Glass · 모바일 줌방지/틀고정 · 접근성 3종) 및 연출이 적용되어 있다',
    html.includes('class="intro-ttl">악마들의 계획') && html.includes('data-dlgo="${id}"') && html.includes("closest('[data-dlgo]')")
    && html.includes('@keyframes lc-spin') && html.includes('@keyframes popin') && html.includes('.popin.win')
    && html.includes('body.tg-critical:not(.ux-paused) .box') && html.includes('--accent-fill:#0974df') && html.includes('--bg:#000000')
    && html.includes('backdrop-filter:blur(24px) saturate(180%)') && html.includes('prefers-reduced-transparency:reduce')
    && html.includes('prefers-contrast:more') && !html.includes('scale(0.97)') && html.includes('scrollbar-gutter:stable')
    && uxSrc.includes('background:#000000') && uxSrc.includes('background:#1c1c1e') && uxSrc.includes('font-size:16px') && !uxSrc.includes('#0e1017')
    && wallSrc.includes('class="wlpo"') && wallSrc.includes('#257de0')
    && cubeSrc.includes('class="cbpen-bar"') && cubeSrc.includes('.cbdisp.locked') && cubeSrc.includes('class="cbstatus"')
    && rectSrc.includes('class="rtpen-bar"') && rectSrc.includes('.rtdisp.locked') && rectSrc.includes('class="rtstatus"')
    && pokerSrc.includes('min-height:56px') && omokSrc.includes('min-height:84px'));

  // net.js: 가짜 중계 서버와 가짜 시계로 방 시계·자리 장부·이상한 값 처리를 본다
  let netNow = 1e12;
  const netOn = {}, netBox = {
    Date: { now: () => netNow }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    mqtt: { connect: () => ({ connected: true, on: (e, f) => { netOn[e] = f; }, subscribe: (t, o, cb) => cb(), publish() {}, end() {} }) }
  };
  require('vm').runInNewContext(netSrc, netBox);
  const netJoin = netBox.SSDRoom.join('t');
  netOn.connect();
  const netRoom = await netJoin;
  const netGet = (id, text, wait) => { netNow += wait || 0; netOn.message('ssd-game-v1/t/' + id, text); };
  const clock0 = netRoom.clock();
  for (let i = 0; i < 4; i++) netGet('_ping', 'x', 3000);
  const clockOn = netRoom.clock();
  netNow += 60000;
  const clockQuiet = netRoom.clock();
  netGet('_ping', 'x');
  const clockBack = netRoom.clock();
  netGet('_ping', 'x', 3000);
  ok('방 시계(room.clock)는 0에서 시작해 소식을 듣는 동안만 흐르고, 끊겨 있던 긴 공백은 더하지 않는다',
    clock0 === 0 && clockOn === 12000 && clockQuiet === 12000 && clockBack === 12000 && netRoom.clock() === 15000,
    [clock0, clockOn, clockQuiet, clockBack, netRoom.clock()].join(' → '));

  const netAt = (id, ago, retain) => netOn.message('ssd-game-v1/t/' + id, JSON.stringify({ t: netNow - ago, p: { n: id } }), { retain });
  netAt('old', 240000, true); netAt('new', 60000, true); netAt('slow', 240000, false);
  ok('보관 기록은 보낸 지 3분이 넘었으면 버리고, 방금 온 소식은 시계가 틀린 기기여도 받는다',
    netRoom.peers().map(p => p.presence.n).sort().join() === 'new,slow', netRoom.peers().map(p => p.presence.n).join());

  const odd = '{"toString":1,"valueOf":1,"__proto__":{"bad":1},"n":"가"}';
  let oddOk = false;
  try {
    let oddEv = null, oddPause = null;
    netRoom.onEvent(d => { oddEv = d; });
    netRoom.onPause(d => { oddPause = d; });
    netGet('peer', '{"t":1,"p":{"rn":' + odd + '}}');
    netGet('_ev', '{"id":"e1","from":"peer","d":' + odd + '}');
    netGet('_pause', '{"t":1,"from":"peer","p":' + odd + '}');
    oddOk = [netRoom.peers().find(p => p.presence.rn).presence.rn, oddEv, oddPause].every(x => String(x) === '[object Object]' && isNaN(+x) && x.bad === undefined && x.n === '가');
  } catch (e) { console.error(e); }
  ok('상대가 toString·valueOf·__proto__를 덮어쓴 값을 보내도 상태·이벤트·멈춤 모두 오류 없이 읽는다', oddOk);

  const { seats } = netBox.SSDRoom;
  const seatS = pid => ({ R: { clock: () => 200000 }, pid, epoch: 3, seats: ['a', 'b', 'c'].map(p => ({ p })), seen: {}, lost: {} });
  const seatRec = x => ({ v: (x && +x.v) || 0 });
  const sLeft = seatS('a');
  const learned = seats.learn(sLeft, [{ pid: 'b', ep: 3, left: true, rec: { v: 5 }, lost: { c: { v: 2 } } }], seatRec);
  ok('자리 장부(seats.learn)는 스스로 나간 사람과 다른 사람이 알린 이탈을 마지막 기록과 함께 받아들인다',
    learned && sLeft.lost.b.v === 5 && sLeft.lost.c.v === 2 && !sLeft.lost.a);
  const sOut = seatS('a');
  ok('자리 장부는 앉아 있지 않은 사람과 다른 판의 이탈 소식을 받아들이지 않는다',
    !seats.learn(sOut, [
      { pid: 'x', ep: 3, left: true, rec: { v: 9 }, lost: { b: { v: 9 } } },
      { pid: 'b', ep: 2, left: true, rec: { v: 9 }, lost: { c: { v: 9 } } },
      { pid: 'c', ep: 3, lost: { x: { v: 9 } } }
    ], seatRec) && !Object.keys(sOut.lost).length);
  const sAway = seatS('a');
  sAway.seen = { b: 20000, c: 19999 };
  const expired = seats.expire(sAway, 180000, () => ({ v: 1 }));
  ok('자리 장부(seats.expire)는 기준 시간을 넘긴 사람만 뺀다', expired && Object.keys(sAway.lost).join() === 'c');
  seats.hear(sAway, [{ pid: 'c' }]);
  seats.learn(sAway, [{ pid: 'c', ep: 3, rec: { v: 7 } }], seatRec);
  ok('돌아온 사람도 그 판에서는 계속 빠져 있고 빠질 때의 기록이 남는다', seats.away(sAway, 'c') === 0 && sAway.lost.c && sAway.lost.c.v === 1);

  // 초대 링크: 폰은 공유 창, 취소는 조용히, 공유 실패·데스크톱은 복사, 복사도 안 되면 주소를 보여 준다
  const invite = async (coarse, share, clip) => {
    const log = [], put = (k, v) => Object.defineProperty(global, k, { value: v, configurable: true, writable: true });
    const old = ['navigator', 'window', 'document'].map(k => [k, Object.getOwnPropertyDescriptor(global, k)]);
    put('navigator', { clipboard: { writeText: async t => { if (!clip) throw new Error('x'); log.push('복사:' + t); } } });
    if (share) global.navigator.share = async d => { log.push('공유:' + d.url + d.text); if (share !== 'ok') throw Object.assign(new Error('x'), { name: share }); };
    put('window', { matchMedia: () => ({ matches: coarse }) });
    put('document', undefined);
    try { await SSDUX.inviteFriend('벽바둑', 'U', t => log.push('화면:' + t)); }
    finally { old.forEach(([k, d]) => (d ? Object.defineProperty(global, k, d) : delete global[k])); }
    return log.join('|');
  };
  const SHARED = '공유:U악마들의 계획에서 당신을 초대합니다 · 벽바둑';
  const invited = [await invite(true, 'ok', true), await invite(true, 'AbortError', true), await invite(true, 'NotAllowedError', true), await invite(false, 'ok', true), await invite(true, '', false)];
  ok('초대 링크는 폰에서 공유 창, 그 밖에는 복사로 보내고, 둘 다 안 되면 주소를 보여 준다',
    invited.join(' / ') === [SHARED, SHARED, SHARED + '|복사:U', '복사:U', '화면:U'].join(' / '), invited.join(' / '));
  ok('모든 온라인 대기실에 "초대 링크 보내기"가 있고 게임마다 자기 입장 주소를 보낸다',
    [html, linkSrc, wordSrc, pokerSrc, wallSrc, omokSrc, cubeSrc, rectSrc, rouletteSrc].every(s => s.includes('>초대 링크 보내기</button>') && s.includes('SSDUX.inviteFriend(') && !s.includes('참여 링크 복사'))
    && [[linkSrc, 'c'], [wordSrc, 'n'], [pokerSrc, 'p'], [wallSrc, 'b'], [omokSrc, 'o'], [cubeSrc, 'u'], [rectSrc, 's'], [rouletteSrc, 'd']].every(([s, c]) => s.includes("split('#')[0] + '#" + c + "-' + ")));
  ok('방장이 아직 안 보이는 손님은 모든 게임에서 이유를 보며 3분 기다린다',
    [html, linkSrc, wordSrc, pokerSrc, wallSrc, omokSrc, cubeSrc, rectSrc, rouletteSrc].every(s => s.includes('방장이 다른 앱을 보고 있으면 조금 걸려요') && !/clock\(\)\s*>\s*25000/.test(s)));
  ok('여러 명이 하기에서 손님은 남은 사람이 방장을 이어받을 때까지 기다린다',
    +/AWAY_MS\+(\d+)/.exec(html)?.[1] > +/GONE_MS = (\d+)/.exec(netSrc)[1]);
  ok('비밀번호 없이 비밀번호 방에 들어온 손님은 모든 게임에서 이유를 본다(방장이 잠깐 안 보여도)',
    [html, linkSrc, wordSrc, pokerSrc, wallSrc, omokSrc, cubeSrc, rectSrc, rouletteSrc].every(s => s.includes('비밀번호가 필요한 방이에요')) && html.includes("const a=peerOf('A')||ON.lastOpp;"));
  ok('첫 화면은 외부 서버(글꼴·QR)를 기다리지 않는다',
    [...html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="https?:[^>]*>/g)].every(([t]) => t.startsWith('<script') ? /\basync\b/.test(t) : /rel="(?:preconnect|canonical)"/.test(t) || /media="print" onload="this\.media='all'"/.test(t)));
  ok('주소를 보내면 미리보기(제목·설명·그림)가 나온다',
    ['og:title', 'og:description', 'og:url', 'og:image'].every(k => html.includes('property="' + k + '" content="')) && html.includes('content="https://ttezzi.github.io/susik-sinhodeung/icons/icon-512.png"'));
  ok('하단 규칙에 9종 모두 나감·끊김 기준이 있고, 오목에는 동시 5목 규칙이 있다',
    (/id="rulesBox"[^]*?<script/.exec(html)[0].match(/3분 넘게 끊기면/g) || []).length === 9 && html.includes('<b>5목 줄이 더 많은 쪽</b>이 이기고'));

  ok('첫 화면 대화명에서 Enter를 누르면 폼 제출에 맡긴다', html.includes("if(e.key==='Enter'){if(e.target.form)return;") && html.includes('id="homeForm"'));
  ok('낱말 자료(/words/)는 네트워크 우선으로 받고 옛 캐시(ssd-assets-v1)는 쓰지 않는다',
    swSrc.includes("ASSET_CACHE = 'ssd-assets-v2'") && swSrc.includes('isWords(url.pathname) ? ASSET_CACHE : SHELL_CACHE')
    && !/function isStaticAsset\([^]*?\n}/.exec(swSrc)[0].includes('/words/'));

  console.log(`\n=== 최종 검수 결과: 통과 ${pass} / 실패 ${fail} ===`);
  process.exit(fail ? 1 : 0);
})();
