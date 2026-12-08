# 001. GitHub Pages 구버전 JS 캐시로 인한 신규 기능 미동작

## Summary

배포 직후 사용자가 브라우저에서 컬러링크 혼자하기(AI 대전·퍼즐)를 실행했을 때, 최신 `index.html`이 구버전 `link.js` 캐시를 불러오며 `SSDLink.startSolo` 미정의 오류가 발생했다.

## Root Cause

정적 `<script src="link.js"></script>` 태그에 캐시 무효화 쿼리가 없어, GitHub Pages 및 브라우저 HTTP 캐시가 갱신 전 JS 파일을 계속 반환했다.

## Prevention

- **자동 빌드**: `tools/build.js`가 `index.html`의 `net.js`, `link.js`, `word.js` 스크립트 태그에 동일한 `?v=YYYYMMDD-HHMM` 쿼리와 하단 배포 시각(`.ver`)을 자동 기입한다.
- **자동 검증**: `tools/verify.js` 1단계가 3개 로컬 스크립트 모두에 동일한 `?v=` 쿼리가 존재하는지 검사하고, 불일치 시 실패한다.
- **운영 규칙**: 배포 전 반드시 `npm run release`를 실행한다 (`AGENTS.md`).

## Evidence

- 커밋 `3c50128`, `db0e379`
- `tools/build.js`, `tools/verify.js`
