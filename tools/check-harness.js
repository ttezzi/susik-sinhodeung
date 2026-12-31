#!/usr/bin/env node
/* 하네스 드리프트 · 불변조건 · 실패 메모리 규격 검사 스크립트 (`npm run check:harness`)
   - AGENTS.md / CLAUDE.md에 적힌 npm 명령과 package.json 일치 확인 (문서 드리프트 방지)
   - docs/failures/*.md 필수 섹션(Summary / Root Cause / Prevention / Evidence) 확인
   - 핵심 불변조건(비밀 비노출, 한글 IME 보호, 3분 연결 유예, SVG 레이어 순서, 출처 표기, Git 이메일) 자동 검증 */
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

console.log('=== 하네스 드리프트 · 불변조건 검사 ===');

// 1. 지침 문서 존재 및 명령어 드리프트 검사
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const scripts = pkg.scripts || {};
const agentsPath = path.join(root, 'AGENTS.md');
const claudePath = path.join(root, 'CLAUDE.md');
ok('AGENTS.md 및 CLAUDE.md 지침 문서가 존재한다', fs.existsSync(agentsPath) && fs.existsSync(claudePath));

const docTexts = [agentsPath, claudePath]
  .filter(p => fs.existsSync(p))
  .map(p => ({ name: path.basename(p), text: fs.readFileSync(p, 'utf8') }));

const missingCmds = [];
for (const doc of docTexts) {
  for (const m of doc.text.matchAll(/\bnpm run ([a-zA-Z0-9:_-]+)/g)) {
    if (!scripts[m[1]]) missingCmds.push(`${doc.name}: npm run ${m[1]}`);
  }
  if (/\bnpm test\b/.test(doc.text) && !scripts.test) missingCmds.push(`${doc.name}: npm test`);
}
ok('문서에 언급된 모든 npm 스크립트가 package.json에 존재한다', missingCmds.length === 0, missingCmds.join(', '));

// 2. 실패 메모리 규격 검사 (docs/failures/*.md)
const failDir = path.join(root, 'docs', 'failures');
const failFiles = fs.existsSync(failDir) ? fs.readdirSync(failDir).filter(f => f.endsWith('.md')).sort() : [];
ok('실패 메모리(docs/failures/*.md)가 1건 이상 기록되어 있다', failFiles.length >= 1, `${failFiles.length}건`);

const requiredSections = ['## Summary', '## Root Cause', '## Prevention', '## Evidence'];
const badFailNotes = [];
for (const f of failFiles) {
  const txt = fs.readFileSync(path.join(failDir, f), 'utf8');
  const miss = requiredSections.filter(s => !txt.includes(s));
  if (miss.length) badFailNotes.push(`${f} (누락: ${miss.join(', ')})`);
}
ok('모든 실패 메모리가 필수 4개 섹션(Summary/Root Cause/Prevention/Evidence)을 갖춘다', badFailNotes.length === 0, badFailNotes.join(' | '));

// 3. 생성물 · 외부 번들 · 출처 표기 무결성
const requiredAssets = [
  'vendor/mqtt.min.js',
  'words/vocab.txt',
  'words/vec.bin',
  'words/semantic-bge-v1.bin',
  'words/semantic-bge-v1.txt',
  'words/semantic-mix-v3.txt',
  'words/semantic-mix-v3.bin',
  'tools/build-word-semantic.py',
  'tools/build-word-mix.py',
  'words/pool.txt',
  'words/README.md',
];
const missingAssets = requiredAssets.filter(f => !fs.existsSync(path.join(root, f)));
ok('외부 번들(vendor/) 및 낱말 생성물(words/)이 모두 존재한다', missingAssets.length === 0, missingAssets.join(', '));

const wordJs = fs.readFileSync(path.join(root, 'word.js'), 'utf8');
const wordsReadme = fs.existsSync(path.join(root, 'words/README.md')) ? fs.readFileSync(path.join(root, 'words/README.md'), 'utf8') : '';
ok('낱말 자료 라이선스 출처 표기(fastText · ConceptNet Numberbatch · open-korean-text · mecab-ko-dic · 한국어기초사전)가 유지되어 있다',
  wordJs.includes('fastText (CC BY-SA 3.0)') && wordJs.includes('ConceptNet Numberbatch (CC BY-SA 4.0)') && wordJs.includes('open-korean-text') && wordJs.includes('mecab-ko-dic') && wordJs.includes('한국어기초사전 (CC BY-SA 2.0 KR)')
  && wordsReadme.includes('fastText') && wordsReadme.includes('ConceptNet Numberbatch, by Luminoso') && wordsReadme.includes('open-korean-text') && wordsReadme.includes('mecab-ko-dic') && wordsReadme.includes('한국어기초사전'));

// 4. 핵심 아키텍처 불변조건 검사
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const linkJs = fs.readFileSync(path.join(root, 'link.js'), 'utf8');
const pokerJs = fs.readFileSync(path.join(root, 'poker.js'), 'utf8');
const wallJs = fs.readFileSync(path.join(root, 'wall.js'), 'utf8');
const omokJs = fs.readFileSync(path.join(root, 'omok.js'), 'utf8');
const cubeJs = fs.readFileSync(path.join(root, 'cube.js'), 'utf8');
const rectJs = fs.readFileSync(path.join(root, 'rect.js'), 'utf8');
const rouletteJs = fs.readFileSync(path.join(root, 'roulette.js'), 'utf8');

// 4a. 3분(180000ms) 이상 연결 끊김 유예 유지
function awayValue(src) {
  const m = src.match(/\bAWAY_MS\s*=\s*(\d+)/);
  return m ? Number(m[1]) : 0;
}
const aways = [
  ['index.html', awayValue(indexHtml)],
  ['link.js', awayValue(linkJs)],
  ['word.js', awayValue(wordJs)],
  ['poker.js', awayValue(pokerJs)],
  ['wall.js', awayValue(wallJs)],
  ['omok.js', awayValue(omokJs)],
  ['cube.js', awayValue(cubeJs)],
  ['rect.js', awayValue(rectJs)],
  ['roulette.js', awayValue(rouletteJs)],
];
ok('9개 게임 모두 모바일 연결 끊김 유예(AWAY_MS)가 180000ms(3분) 이상이다',
  aways.every(([, v]) => v >= 180000),
  aways.map(([n, v]) => `${n}=${v}`).join(', '));

// 4b. 히든워드 push() 네트워크 페이로드에 비밀 필드(W.sec / W.hw / W.deal) 비포함
const pushMatch = wordJs.match(/function push\(\)\s*\{([\s\S]*?)W\.R\.presence\(/);
const pushNetBlock = pushMatch ? pushMatch[1] : '';
ok('히든워드 push() 네트워크 페이로드에 W.sec · W.hw · W.deal이 포함되지 않는다',
  !!pushMatch && !/\bW\.(sec|hw|deal)\b/.test(pushNetBlock));

// 4b-2. 포인트 오목 push() 네트워크 페이로드에 원본 O.rec 대신 비밀 필터링된 publicRec() 사용
const omPushMatch = omokJs.match(/function push\(\)\s*\{([\s\S]*?)O\.R\.presence\(/);
const omPushBlock = omPushMatch ? omPushMatch[1] : '';
ok('포인트 오목 push() 네트워크 페이로드가 커밋 전 배팅 비노출용 publicRec()를 사용한다',
  !!omPushMatch && omPushBlock.includes('rec: publicRec()') && !/rec:\s*O\.rec\b/.test(omPushBlock));

// 4c. 히든워드 한글 IME 증분 렌더링(frame + put) 유지
ok('히든워드 한글 IME 보호용 증분 렌더링(frame · put)이 유지되어 있다',
  wordJs.includes('function put(id, html)') && wordJs.includes('el.__h !== html') && wordJs.includes('function frame('));

// 4d. 컬러링크 증명 선 SVG 레이어 순서 유지
ok('컬러링크 특수 맵 SVG z-index(.lks z-index:2, .lkst z-index:3)가 유지되어 있다',
  linkJs.includes('.lks{position:absolute;inset:0;width:100%;height:100%;z-index:2') && linkJs.includes('.lkst{position:relative;z-index:3'));

// 4e. 금지 경로(.github/workflows) 부재 확인 (OAuth workflow 스코프 제약)
const wfDir = path.join(root, '.github', 'workflows');
const hasWf = fs.existsSync(wfDir) && fs.readdirSync(wfDir).length > 0;
ok('.github/workflows/ 파일이 실수로 추가되지 않았다 (OAuth 스코프 제약)', !hasWf);

// 5. Git 커밋 이메일 규칙 검사 (noreply 강제)
let gitEmail = '';
try {
  gitEmail = execFileSync('git', ['-C', root, 'config', 'user.email'], { encoding: 'utf8' }).trim();
} catch (e) {}
ok('로컬 git user.email이 GitHub 비공개 주소(@users.noreply.github.com)로 설정되어 있다',
  /@users\.noreply\.github\.com$/.test(gitEmail), gitEmail || '미설정');

console.log(`\n=== 하네스 검사 결과: 통과 ${pass} / 실패 ${fail} ===`);
process.exit(fail ? 1 : 0);
