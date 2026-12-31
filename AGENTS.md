# AGENTS.md — 악마들의 계획 (`susik-sinhodeung`)

빌드 도구 없이 정적 HTML/JS로 동작하는 9종 실시간 멀티플레이·AI 대전 웹 게임 저장소입니다.
- **수식신호등**: `index.html` (화면·로직), `net.js` (MQTT 기반 실시간 동기화)
- **컬러링크**: `link.js` (`rules` 순수 함수 + UI/AI/퍼즐/온라인)
- **히든워드**: `word.js` (`rules` 순수 함수 + UI/AI/온라인), `words/` (사전·벡터 데이터)
- **기억포커**: `poker.js` (`rules` 순수 함수 + UI/AI/온라인, 4×4 카드 16장 암기 + 공유 3장 5장 족보 대결)
- **벽바둑**: `wall.js` (`rules` 순수 함수 + UI/AI/온라인, 7×7 사각·원형 말 이동 + 벽 설치 영역 대결, 3인전 1회 벽 부수기)
- **포인트 오목**: `omok.js` (`rules` 순수 함수 + UI/AI/온라인, 15×15 한 줄 3칸 비밀 포인트 배팅 + 잔여 절반 이월 + 정확히 5목 대결)
- **큐브 세기**: `cube.js` (`rules` 순수 함수 + 3D SVG 투영 + UI/AI/타임어택/온라인, 입체 큐브 총 개수 계산 + 오답 페널티 20초 대결)
- **네모 세기**: `rect.js` (`rules` 순수 함수 + UI/AI/타임어택/온라인, 타깃 넘버 직사각형 개수 계산 + 빈칸 0 + 울퉁불퉁 판 + 오답 페널티 20초 대결)
- **러시안 룰렛**: `roulette.js` (`rules` 순수 함수 + UI/AI/온라인, 약실 6칸 실탄 2발 + 크레딧 16 조사·회전·조작 + 빈자리·나간 자리는 AI가 이어받는 여섯 자리 생존 대결)

상세 게임 규칙 이력은 [CLAUDE.md](./CLAUDE.md)를 참고하고, 이 파일은 모든 코딩 에이전트가 반드시 지켜야 하는 **운영 규칙·검증 명령·불변조건**의 기준 문서입니다.

## 주요 명령어

```bash
npm run build          # index.html 배포 시각(KST) 및 스크립트 ?v= 캐시 버전 갱신
npm run verify         # 4단계 자동 검수 (정적·규칙 단위·수식 생성·AI/복구 시뮬레이션)
npm run check:harness  # 하네스 드리프트·불변조건·실패 메모리 규격 검사
npm run release        # build + verify + check:harness 전체 실행 (작업 마무리 필수)
npm test               # verify + Chrome 기반 전체 E2E (tests/e2e.js, Chrome 필요)
```

## 소유권 및 수정 금지 경로

- `vendor/mqtt.min.js`: 외부 번들 파일. **직접 수정 금지**.
- `words/vocab.txt`, `words/vec.bin`, `words/pool.txt`: `tools/build-words.py` 생성물. **수동 편집 금지** (후보 수정은 `tools/pool.txt` 편집 후 재생성).
- `words/semantic-mix-v3.bin`: `tools/build-word-mix.py` 생성물. **수동 편집 금지**. 사전 `words/semantic-mix-v3.txt`의 낱말을 더하거나 뺄 때는 `words/README.md`의 순서를 따른다(이미 올린 이름 그대로 고치지 않는다).
- `words/README.md` 및 `word.js` 내 출처 표기(`fastText (CC BY-SA 3.0)`, `ConceptNet Numberbatch (CC BY-SA 4.0)`, `open-korean-text (Apache 2.0)`, `mecab-ko-dic (Apache 2.0)`, `한국어기초사전 (CC BY-SA 2.0 KR)`): **삭제 금지**.
- `.github/workflows/`: 현재 GitHub OAuth 토큰에 `workflow` 스코프가 없으므로 워크플로 파일을 추가하지 않는다. 검증은 로컬 `npm run release`로 수행한다.

## 핵심 불변조건 (위반 금지)

1. **비밀 정보 비노출**
   - 수식신호등 둘이하기: 게임 종료 전까지 비밀 수식이 기기 밖으로 전송되지 않아야 한다.
   - 히든워드: `W.sec`(숨은 낱말)와 공개 전 `W.hw`(힌트 단어)는 `push()` 페이로드나 타인 DOM에 절대 노출하지 않는다.
   - 포인트 오목: 양쪽 모두 해당 라운드 커밋 해시(`c[r]`)를 올리기 전까지 실제 배팅(`b[r]`)·솔트(`s[r]`)는 `publicRec()`로 걸러 `push()` 페이로드에 절대 노출하지 않는다.
   - 러시안 룰렛: 화면과 AI는 `rules.visible`이 돌려준 것만 쓴다. 진행 중에는 남의 비공개 행동 종류, 적립금, 남의 정확한 크레딧(범위로만 보여 준다)을 DOM에 넣지 않는다.
2. **한글 IME 입력창 보호 (`word.js`)**
   - 게임 화면은 `frame()`과 `put()`으로 변경된 영역만 부분 갱신한다.
   - `#wdIn`이 포함된 `#wdForm`을 입력 도중 무조건 다시 그리지 않는다.
3. **모바일 연결 끊김 유예 (3분)**
   - 대기실·게임 중 연결 끊김(화면 꺼짐·앱 전환)으로 인한 탈락 기준은 **3분(`180000ms`) 미만으로 줄이지 않는다**.
   - 이탈 판정은 `Date.now()`가 아니라 `room.clock()`(내가 소식을 듣고 있던 시간만 흐르는 시계)으로만 한다. 0에서 시작하므로 참·거짓으로 검사하지 않는다.
4. **결정론적 게임 상태**
   - 수식신호등(`gen(seeded(seed))`), 컬러링크(`rules.replay`), 히든워드(`rules.replay`), 기억포커(`rules.dealRound`/`rules.replay`), 벽바둑(`rules.turnOrder`/`rules.replay`), 포인트 오목(`rules.firstSelector`/`rules.replay`), 큐브 세기(`rules.genPuzzle`/`rules.replay`), 네모 세기(`rules.genPuzzle`/`rules.findRects`/`rules.replay`), 러시안 룰렛(`rules.deal`/`rules.aiMove`/`rules.replay`)은 동일 입력에 대해 모든 기기에서 100% 동일한 결과를 생성해야 한다.
   - 러시안 룰렛은 AI의 수를 올리지 않고 기기마다 계산하므로 `rules` 안에서 `Math.random`·`Date`·`Math.exp`·`log`·`pow`·`sin`을 쓰지 않는다.
5. **컬러링크 특수 맵 SVG 레이어 순서 (`link.js`)**
   - 증명 선 SVG(`.lks`)는 `z-index: 2`, 말(`.lkst`)은 `position: relative; z-index: 3`을 유지해 특수 맵 칸 배경에 가려지지 않게 한다.
6. **스크립트 캐시 무효화 (`index.html`)**
   - `net.js`, `ux.js`, `link.js`, `word.js`, `poker.js`, `wall.js`, `omok.js`, `cube.js`, `rect.js`, `roulette.js` 태그는 모두 동일한 `?v=` 쿼리를 가져야 하며, `npm run release`로 자동 갱신한다.
7. **캡처 금지 & 배포 게이트**
   - 스크린샷/캡처 파일은 생성하지 않는다.
   - 커밋과 푸시(`publish → origin/main`)는 **사용자가 명시적으로 요청했을 때만** 수행한다.
   - 커밋 이메일은 반드시 GitHub 비공개 주소(`@users.noreply.github.com`)를 사용한다.
8. **외부 서버·보관 기록·폰 화면**
   - 외부 서버의 글꼴·스크립트가 첫 화면을 막지 않아야 한다(`async` 또는 `media="print"`).
   - `net.js`는 보낸 지 3분이 넘은 보관 기록(retained)을 버린다. 바로 온 소식은 시각과 상관없이 받는다.
   - 세로로 든 폰에서 꼭 눌러야 하는 단추는 스크롤하지 않아도 화면 안에 있어야 한다.

## 변경 시 검증 기대치

- `link.js` 규칙·입력 수정 시: `tests/link-rules.js` 및 `tools/verify.js` 검증 추가 후 `npm run release` 통과 확인.
- `word.js` 규칙·UI 수정 시: `tests/word-rules.js` 및 `tools/verify.js` 검증 추가 후 `npm run release` 통과 확인.
- `poker.js` 규칙·UI 수정 시: `tests/poker-rules.js` 및 `tools/verify.js` 검증 추가 후 `npm run release` 통과 확인.
- `wall.js` 규칙·UI 수정 시: `tests/wall-rules.js` 및 `tools/verify.js` 검증 추가 후 `npm run release` 통과 확인.
- `omok.js` 규칙·UI 수정 시: `tests/omok-rules.js` 및 `tools/verify.js` 검증 추가 후 `npm run release` 통과 확인.
- `cube.js` 규칙·UI 수정 시: `tests/cube-rules.js` 및 `tools/verify.js` 검증 추가 후 `npm run release` 통과 확인.
- `rect.js` 규칙·UI 수정 시: `tests/rect-rules.js` 및 `tools/verify.js` 검증 추가 후 `npm run release` 통과 확인.
- `roulette.js` 규칙·UI 수정 시: `tests/roulette-rules.js` 및 `tools/verify.js` 검증 추가 후 `npm run release` 통과 확인.
- 게임 파일이나 `net.js`의 온라인 로직 수정 시: `tests/online-sim.js`에 시나리오 추가 후 `npm run release` 통과 확인.
- `index.html` / `net.js` 온라인·UI 흐름 수정 시: `tools/verify.js`와 `tests/e2e.js` 선택자 정합성 확인 후 `npm run release` 통과 확인.

## 실패 메모리 기록 규칙

사용자 눈에 보이는 버그, 재발 위험이 높은 실수, 환경 제약으로 인한 실패를 해결하면 `docs/failures/NNN-<slug>.md`에 기록한다.
모든 실패 문서는 반드시 아래 4개 섹션을 포함해야 하며(`npm run check:harness`가 검사):
- `## Summary`
- `## Root Cause`
- `## Prevention` (자동 검사 스크립트 또는 수동 리뷰 포인트 명시)
- `## Evidence`
