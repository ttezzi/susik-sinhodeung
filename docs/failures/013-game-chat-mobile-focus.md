# 모바일 게임 채팅을 열면 키패드가 먼저 나타남

## Summary
모바일에서 게임 중 채팅 버튼을 누르면 입력창이 자동 선택되어 리액션을 고르기도 전에 키패드가 열렸다.

## Root Cause
공용 게임 채팅의 `setChatOpen`이 채팅을 열 때마다 입력창에 `focus()`를 호출했다. `preventScroll` 옵션은 키패드 표시를 막지 않는다.

## Prevention
터치로 열 때는 포커스를 옮기지 않고 입력창을 직접 누르면 브라우저가 입력을 시작하게 한다. `tests/lobby-link-ux.js`에서 첫 열기, 리액션과 메시지 전송 후 다시 열기, 입력창 직접 터치, 대기실 자동 선택을 각각 검사한다.

## Evidence
`node tests/e2e.js --solo`의 모바일 터치 검사에서 `document.activeElement`와 상대 화면의 리액션·메시지 수신을 확인한다.
