# 004. 숨은낱말 한글 IME 조합 깨짐 및 비밀 낱말 유출 위험

## Summary

숨은낱말 입력 화면에서 상대방 상태(presence)가 갱신될 때마다 보드를 통째로 다시 그리면 한글 조합 중인 입력값이 깨지거나 포커스가 풀릴 수 있으며, `W.sec`/`W.hw`가 외부로 전송되면 게임이 성립하지 않는다.

## Root Cause

실시간 멀티플레이 특성상 3초마다 상태 동기화(`tick`/`render`)가 호출되므로, `#wdForm`을 무조건 재할당하면 입력 중인 `<input id="wdIn">` DOM이 재생성된다. 또한 상태 객체 전체를 직렬화할 경우 비밀 필드가 실수로 포함될 위험이 있다.

## Prevention

- **증분 렌더링 불변조건**: `word.js`는 `frame()`과 `put()`으로 문자열이 실제로 바뀐 슬롯만 갱신하며, 입력 중 `#wdForm` HTML은 동일하게 유지해 `#wdIn` DOM을 재생성하지 않는다.
- **비밀 격리 불변조건**: `word.js`의 `push()`는 `W.rec`(점수·공개된 힌트·답·채점)만 전송하며 `W.sec`와 `W.hw`를 절대 포함하지 않는다.
- **자동 검증**: `tools/check-harness.js`가 `word.js`의 `frame()`/`put()` 존재 및 `push()` 페이로드 내 `W.sec`/`W.hw` 비포함을 정적 검사한다. `tests/word-e2e.js`가 타인/관전 화면 비노출을 검증한다.

## Evidence

- `word.js` (`push`, `frame`, `put`), `tests/word-e2e.js`, `tools/check-harness.js`
