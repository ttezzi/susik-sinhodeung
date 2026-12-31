#!/usr/bin/env node
/* 빌드(배포 준비) 스크립트:
   1. index.html 하단의 최근 배포 시각을 현재 한국 시각(KST)으로 갱신한다
   2. 로컬 스크립트(net.js, link.js, word.js)의 캐시 무효화 쿼리(?v=...)를 새 버전으로 맞춘다 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const htmlPath = path.join(root, 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');

// KST (UTC+9) 현재 시각 계산
const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
const pad = n => String(n).padStart(2, '0');
const yyyy = kst.getUTCFullYear();
const mm = pad(kst.getUTCMonth() + 1);
const dd = pad(kst.getUTCDate());
const HH = pad(kst.getUTCHours());
const MM = pad(kst.getUTCMinutes());

const displayTime = `${yyyy}-${mm}-${dd} ${HH}:${MM} (KST)`;
const verTag = `${yyyy}${mm}${dd}-${HH}${MM}`;

// 1. 하단 배포 시각 갱신
const stampRe = /<time class="ver"[^>]*>update [0-9]{8}-[0-9]{4}<\/time>/;
if (!stampRe.test(html)) throw new Error('업데이트 시각 표시를 찾지 못했습니다.');
html = html.replace(stampRe, `<time class="ver" title="한국 시각" datetime="${yyyy}-${mm}-${dd}T${HH}:${MM}+09:00">update ${verTag}</time>`);

// 2. 로컬 스크립트 버전 쿼리 갱신
for (const file of ['net.js', 'ux.js', 'link.js', 'word.js', 'poker.js', 'wall.js', 'omok.js', 'cube.js', 'rect.js', 'roulette.js']) {
  const re = new RegExp(`(<script\\s+src="${file.replace('.', '\\.')})(?:\\?v=[^"]*)?("><\\/script>)`);
  if (!re.test(html)) {
    console.error(`실패: index.html에서 ${file} 스크립트 태그를 찾지 못했습니다.`);
    process.exit(1);
  }
  html = html.replace(re, `$1?v=${verTag}$2`);
}

fs.writeFileSync(htmlPath, html, 'utf8');
console.log(`빌드 완료: 버전 v=${verTag}, 배포 시각 "${displayTime}"`);
