# 브라우저 E2E가 화면 변경을 따라가지 못함

## Summary
제품 화면은 바뀌었는데 E2E는 옛 문구와 옛 조작을 기다리다 도중에 멈췄다. 그동안 온라인 흐름의 회귀를 E2E로 잡지 못했다.

## Root Cause
대기방과 결과 문구, QR 제거, 컬러링크의 같은 칸 두 번 누르기를 바꾸면서 E2E를 함께 고치지 않았다. 로비 검사에서는 둘째 탭부터 서비스워커가 진짜 `mqtt` 파일을 내주어 모의 중계를 우회했다.

## Prevention
화면 문구나 누르는 순서를 바꾸면 같은 변경에서 E2E의 문구와 조작도 고친다. 모의 중계를 쓰는 화면은 `setBypassServiceWorker(true)`로 연다. 끊김·이탈은 브라우저가 없어도 `tests/online-sim.js`로 검사한다.

## Evidence
`tests/e2e.js`, `tests/link-e2e.js`, `tests/word-e2e.js`, `tests/lobby-link-ux.js`
