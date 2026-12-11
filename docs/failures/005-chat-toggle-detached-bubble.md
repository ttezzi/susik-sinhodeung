# 005 — 채팅 버튼 클릭 시 팝업 즉시 닫힘 및 방 이탈 후 잔류

## Summary

온라인 게임 중 우측 하단 `💬 채팅 3/3` 버튼을 눌러도 채팅 입력 팝업(`.ux-cpop`)이 전혀 열리지 않는 버그와, 온라인 방을 나온 뒤에도 `.ux-rbar`가 화면에 남아 있는 CSS 누락 버그가 발생했다.

## Root Cause

1. **클릭 중 `innerHTML` 교체로 인한 버블링 즉시 닫힘**:
   - 사용자가 토글 버튼 내부의 자식 노드(`<span>채팅</span>` 등)를 클릭하면 `#uxReactBar`의 `click` 리스너가 `setChatOpen(true)` → `syncChatUi()`를 호출하며 `tg.innerHTML = '...'`로 버튼 내부를 통째로 갈아끼웠다.
   - 직후 같은 클릭 이벤트가 `document`의 바깥 클릭 닫기 리스너로 버블링될 때, `e.target`이 이미 DOM에서 분리되어 `e.target.closest('#uxReactBar')`가 `null`을 반환해 즉시 `setChatOpen(false)`가 실행되었다.
2. **`.ux-rbar[hidden]` CSS 누락**:
   - `.ux-rbar`에 `display:flex`가 지정되어 있었으나 `.ux-rbar[hidden]{display:none!important}` 규칙이 없어, 방을 떠나 `bar.hidden = true`가 되어도 버튼이 화면에 그대로 남아 무반응으로 보였다.

## Prevention

- `ux.js`:
  - `#uxReactBar`의 `click` 리스너 진입 시 `e.stopPropagation()`을 호출해 내부 클릭이 `document` 닫기 리스너로 버블링되지 않도록 차단한다.
  - `.ux-ctog` 내부 DOM은 최초 1회만 생성하고 `syncChatUi()`에서는 `.ux-ctog-cnt`의 `textContent`만 갱신한다. `.ux-ctog>*{pointer-events:none}`도 함께 적용한다.
  - `.ux-rbar[hidden]{display:none!important}` 규칙을 명시하고 `unbindRoom(room)`이 현재 활성 방과 일치할 때만 해제하도록 방어한다.
- 자동 검수(`tools/verify.js`):
  - 토글 버튼 클릭 및 버블링 방어(`stopPropagation`, `.ux-rbar[hidden]`, `.ux-ctog>*{pointer-events:none}`, `tg.innerHTML` 미사용)와 실제 클릭 시 팝업 열림 유지를 검증한다.

## Evidence

- 수정 파일: `ux.js`, `index.html`, `net.js`, `tools/verify.js`
- 검증 명령: `npm run release` (`tools/verify.js` 채팅 토글 버블링/숨김 회귀 항목 + `tools/check-harness.js` 전체 통과)
