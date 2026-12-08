# 002. 컬러링크 특수 맵에서 증명 선(SVG)이 칸 배경에 가려짐

## Summary

팔각·십자·고리·홈 등 특수 맵(`.lkb.shaped`)에서 AI 증명이나 사용자 증명 선이 연결되어도 화면에 보이지 않았다.

## Root Cause

특수 맵 셀(`.lkb.shaped .lkc`)이 불투명 배경(`#0c0c11`)과 `z-index: 1`을 가지면서, `z-index: 0`이던 증명 선 SVG 레이어(`.lks`)를 완전히 덮어 버렸다.

## Prevention

- **CSS 불변조건**: `link.js`에서 `.lks`는 `z-index: 2`, 말(`.lkst`)은 `position: relative; z-index: 3`을 유지해 선이 칸 배경 위·말 아래에 표시되도록 고정한다.
- **자동 검증**: `tools/verify.js`와 `tools/check-harness.js`가 `link.js` CSS 내 `.lks` (`z-index:2`)와 `.lkst` (`z-index:3`) 규칙 존재를 검사한다.

## Evidence

- 커밋 `9907e64`
- `link.js`, `tools/verify.js`, `tools/check-harness.js`
