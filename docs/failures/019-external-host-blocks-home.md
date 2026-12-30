# 외부 서버가 대답하지 않으면 첫 화면이 뜨지 않음

## Summary
글꼴이나 QR 라이브러리 서버가 늦으면 첫 화면이 하얗게 멈췄다.

## Root Cause
`index.html`이 글꼴 스타일시트와 `qrcode.min.js`를 막는 방식으로 불렀다. 브라우저는 둘을 받을 때까지 화면을 그리거나 다음 스크립트를 돌리지 않는다.

## Prevention
글꼴은 `media="print"`로 받아 도착하면 켜고, QR은 `async`로 받아 도착하면 그린다. 못 받으면 QR 상자를 숨긴다. `tools/verify.js`가 외부 주소의 태그를 모두 검사한다.

## Evidence
`tests/lobby-link-ux.js`의 "외부 서버가 대답하지 않아도 첫 화면이 뜬다"
