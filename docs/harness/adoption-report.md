# Harness Engineering Adoption Report (`susik-sinhodeung`)

- **Date**: 2026-12-09 (KST)
- **Target Repository**: `ttezzi/susik-sinhodeung` (악마들의 계획)
- **Applied Skill**: `harness-engineering` (`github/awesome-copilot`)

## Files Changed

- **Added** `AGENTS.md`: 범용 에이전트 상시 지침(소유권 경계, 검증 명령, 7대 불변조건, 실패 메모리 기록 규격)
- **Updated** `CLAUDE.md`: 구버전 브랜드/규칙 드리프트 해소(`악마들의 계획`, `컬러링크`, AI 대전·퍼즐·9×9·짝 우선 턴 규칙, 숨은낱말 피스·AI 대전·4단계 UI, `AGENTS.md`·`check:harness` 연동)
- **Added** `tools/check-harness.js`: 하네스 드리프트·실패 메모리 규격·아키텍처 불변조건 자동 검사기 (12항목)
- **Updated** `package.json`: `check:harness` 스크립트 추가 및 `release` / `test` 파이프라인에 자동 연동
- **Added** `docs/failures/001-github-pages-js-cache.md`
- **Added** `docs/failures/002-shaped-board-svg-occluded.md`
- **Added** `docs/failures/003-disconnect-timeout-kick.md`
- **Added** `docs/failures/004-word-ime-and-secrecy.md`
- **Added** `docs/harness/adoption-report.md` (this report)

## Rules Added or Updated

1. **문서 명령어 드리프트 금지**: `AGENTS.md` / `CLAUDE.md`에 언급된 모든 `npm run <script>`와 `npm test`가 `package.json`에 실존해야 함
2. **실패 메모리 규격 강제**: `docs/failures/*.md`는 `Summary / Root Cause / Prevention / Evidence` 4개 섹션 필수
3. **핵심 불변조건 자동화**:
   - 3개 게임 모두 `AWAY_MS >= 180000` (모바일 3분 연결 유예)
   - `word.js` `push()` 네트워크 페이로드에 `W.sec` / `W.hw` / `W.deal` 비포함
   - `word.js` 한글 IME 보호 증분 렌더링(`frame`, `put`) 유지
   - `link.js` 특수 맵 SVG 레이어 순서(`.lks z-index:2`, `.lkst z-index:3`) 유지
   - `vendor/mqtt.min.js` · `words/*` 존재 및 라이선스 출처(`fastText`, `open-korean-text`) 유지
   - `.github/workflows/` 부재 확인 (GitHub OAuth `workflow` 스코프 제약)
   - 로컬 `git config user.email`의 `@users.noreply.github.com` 준수

## Checks Added or Reused

- **Added**: `npm run check:harness` (`tools/check-harness.js`, 12항목)
- **Reused & Integrated**:
  - `npm run build` (`tools/build.js`)
  - `npm run verify` (`tools/verify.js`, 29항목 — `tests/link-rules.js` 99/99, `tests/word-rules.js` 45/45 포함)
  - `npm run release` (`build && verify && check:harness`)

## Commands Run and Results

| Command | Result |
| :--- | :--- |
| `npm --prefix susik-sinhodeung run release` | PASS — 빌드(`v=20261209-0825`), `verify.js` **29/29 통과**, `check-harness.js` **12/12 통과** |

## Assumptions and Manual Follow-up

- 도입 당시에는 WSL 환경에 Chrome 실행 파일이 없어 `tests/e2e.js` (`npm test`의 브라우저 E2E 단계)를 돌리지 못했다. 2026-12-24부터는 `CHROME` 환경 변수로 Chromium 경로를 지정해 전체 E2E를 로컬에서 실행하고 배포한다.
- `.github/workflows/` CI 파일은 GitHub OAuth `workflow` 스코프 제약으로 의도적으로 추가하지 않았으며, 배포 전 `npm run release` 실행을 필수 게이트로 사용한다.

## Effectiveness Measurement

- 문서와 `package.json` 스크립트 간 드리프트 건수 0 유지
- `docs/failures/`에 기록된 4개 재발 위험 영역(캐시 불일치, SVG 가림, 3분 유예 축소, IME/비밀 유출) 회귀 0건 유지
- 신규 장애 발생 시 수정 커밋과 함께 `docs/failures/NNN-*.md` + 자동 검사 항목 추가율 100% 유지
