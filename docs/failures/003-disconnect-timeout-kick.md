# 003. 모바일 화면 꺼짐·앱 전환 시 대기실 튕김

## Summary

모바일 사용자가 대기방 또는 게임 도중 잠깐 화면을 끄거나 다른 앱으로 전환하면 20초 만에 방에서 내보내져 목록으로 튕기는 문제가 발생했다.

## Root Cause

대기 중 무응답 판정 기준이 20초로 너무 짧게 설정되어, 모바일 브라우저 백그라운드 절전 중 MQTT 재전송이 잠시 멈추는 정상 상황을 이탈로 오판했다.

## Prevention

- **운영 규칙**: 대기실과 게임 중 연결 끊김 탈락 유예(`AWAY_MS` 등)는 **3분(`180000ms`) 미만으로 줄이지 않는다** (`AGENTS.md`, `CLAUDE.md`).
- **자동 검증**: `tools/check-harness.js`가 `index.html`, `link.js`, `word.js`의 이탈 유예 상수가 `180000ms`(3분) 이상으로 유지되는지 검사한다.
- **E2E 검증**: `tests/e2e.js` 시나리오 17번이 40초 정지 후 자동 복구를 검증한다.

## Evidence

- 2026-12-05 사용자 신고 후 수정 (`CLAUDE.md` 튕김 방지 항목)
- `index.html`, `link.js`, `word.js`, `tests/e2e.js`, `tools/check-harness.js`
