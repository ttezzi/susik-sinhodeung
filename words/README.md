# 숨은낱말 낱말 자료

아래 세 파일은 `tools/build-words.py` 로 만든 것이다. 손으로 고치지 않는다. 게임이 쓰는 사전과 채점 벡터는 "현재 히든워드 채점 데이터"에 적었다.

- `vocab.txt` — 처음 만든 사전 (한 줄에 하나). 지금 사전의 재료다
- `vec.bin` — 낱말마다 160개의 8비트 정수. 행 순서는 `vocab.txt` 와 같다. 게임도 도구도 읽지 않는 예전 자료다
- `pool.txt` — 숨은 낱말로 나눠 주는 쉬운 낱말 (`tools/pool.txt` 중 `vocab.txt` 에 있는 것)

## 출처와 이용 조건

- 낱말 벡터: fastText 한국어 벡터 `cc.ko.300` (Facebook AI Research), Creative Commons Attribution-ShareAlike 3.0.
  이 폴더의 `vec.bin` 은 그 벡터를 고르고 줄여 만든 2차 자료이며 같은 조건(CC BY-SA 3.0)으로 둔다.
  E. Grave, P. Bojanowski, P. Gupta, A. Joulin, T. Mikolov, "Learning Word Vectors for 157 Languages", LREC 2018.
- 명사 목록: open-korean-text 의 명사 사전, Apache License 2.0.
- 명사 목록: [mecab-ko-dic](https://bitbucket.org/eunjeon/mecab-ko-dic) 의 일반 명사·외래어, Apache License 2.0.
- 명사 목록: 국립국어원 [한국어기초사전](https://krdict.korean.go.kr), [CC BY-SA 2.0 KR](https://creativecommons.org/licenses/by-sa/2.0/kr/). 명사 표제어를 골라 썼고 뜻풀이는 싣지 않았다.

## 현재 히든워드 채점 데이터 (세 자료를 섞은 v3)

게임은 `semantic-mix-v3.txt`(사전 43,948개)와 `semantic-mix-v3.bin`(채점 벡터)을 읽는다.

- 사전의 앞쪽 12,274개는 예전 사전에서 비속어와 명사가 아닌 말을 뺀 것이다. 컴퓨터는 이 낱말만 힌트로 낸다.
- 뒤쪽 31,674개는 새로 넣은 낱말이다. 사람이 적으면 받아 주고 자동완성에 나온다. 컴퓨터는 힌트로 내지 않는다.
- `semantic-mix-v3.bin`은 아래 세 자료를 섞어 192차원으로 줄인 벡터다. 행 순서는 사전과 같다. 섞는 비율은 `tools/build-word-mix.py`, 점수 환산표는 `word.js`의 `SCALE`에 있다.
  - 머리말 20바이트: `HWB2`, 낱말 수, 차원 수(192), 사전 해시, 앞쪽 낱말 수
  - 값의 눈금은 앞쪽 ±15, 뒤쪽 ±7이다. 받는 크기를 줄이려고 낮췄다. 압축해서 받는 크기는 사전까지 약 3.9MB다.
- `semantic-bge-v1.txt`, `semantic-bge-v1.bin`은 게임이 읽지 않는다. 섞을 때 재료로만 쓴다.
- `semantic-mix-v2.bin`은 새로고침하지 않은 옛 화면을 위해 남겨 두었다. 다음 자료 교체 때 지워도 된다(지우면 `tests/word-rules.js`의 옛 자료 검사도 고친다).

| 자료 | 맡은 일 | 이용 조건 |
|---|---|---|
| [BAAI/BGE-M3](https://huggingface.co/BAAI/bge-m3) | 뜻이 닮은 정도 | MIT |
| [fastText 한국어 `cc.ko.300`](https://dl.fbaipublicfiles.com/fasttext/vectors-crawl/cc.ko.300.vec.gz) | 함께 쓰이는 정도 | CC BY-SA 3.0 |
| [ConceptNet Numberbatch 19.08 한국어](https://zenodo.org/records/4911598) | 사물의 관계 | CC BY-SA 4.0 |

`semantic-mix-v3.bin`(위 세 자료)과 `semantic-mix-v3.txt`(맨 위에 적은 명사 목록들)는 여러 자료로 만든 2차 자료이며 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)으로 둔다.

This data contains semantic vectors from ConceptNet Numberbatch, by Luminoso Technologies, Inc. You may redistribute or modify the data under the terms of the CC-By-SA 4.0 license.

Robyn Speer, Joshua Chin, Catherine Havasi, "ConceptNet 5.5: An Open Multilingual Graph of General Knowledge", AAAI 2017.

Numberbatch 원본에는 전체 43,948개 중 17,134개만 있다. 나머지 26,814개의 값은 앞쪽 낱말로 배운 선형 관계로 추정했다. 뒤쪽 낱말의 BGE-M3 값도 같은 방법으로 fastText에서 추정했다.

### 낱말을 고른 기준

한국어기초사전의 명사는 비속어·비하 표현, 부사로도 쓰는 말, `~적`, 한 글자 낱말 대부분을 빼고 fastText에 있으면 넣었다. open-korean-text 명사 목록, mecab-ko-dic 일반 명사·외래어, ConceptNet Numberbatch에 있는 낱말은 fastText에서 자주 나오는 것만 골랐고, 일상 낱말을 직접 보탰다. 비속어·비하 표현(한국어기초사전 뜻풀이도 참고했다), 살아 있는 사람 이름, 상표는 되도록 뺐다. 상표는 예전 사전에 있던 것과 자주 쓰는 것이 일부 남아 있다.

### 낱말을 더하거나 뺄 때

이미 올린 파일은 같은 이름으로 고치지 않는다. 옛 화면이 서로 맞지 않는 사전과 벡터를 받을 수 있다.

1. `tools/build-word-mix.py`의 `NAME`을 새 번호(`semantic-mix-v4`)로 바꾸고, 사전도 그 이름으로 복사해 고친다. `semantic-bge-v1.txt`에 있는 낱말은 앞쪽에만, 없는 낱말은 뒤쪽에만 둔다(어기면 도구가 멈춘다).
2. 도구를 돌려 새 `.bin`을 만든다.
3. `word.js`, `tests/word-rules.js`, `tools/check-harness.js`에 적힌 파일 이름을 새 번호로 바꾼다. 이 문서와 `CLAUDE.md`, `AGENTS.md`에 적힌 이름과 숫자도 바꾼다(검사가 잡아 주지 않는다).
4. 바로 앞 번호의 파일은 새로고침하지 않은 옛 화면을 위해 다음 교체 때까지 남긴다.

### 다시 만들기

- 채점 벡터: fastText와 Numberbatch 파일을 받아 푼 뒤 `python tools/build-word-mix.py <cc.ko.300.vec> <numberbatch-19.08-ko.bin>`을 실행한다.
- BGE-M3 재료: ONNX 공개판 [Xenova/bge-m3의 고정 리비전](https://huggingface.co/Xenova/bge-m3/tree/39a50ffa2f27e804ff4070689c5503830f6c31ed)에서 `onnx/model_quantized.onnx`, `tokenizer.json`을 받은 뒤 `python tools/build-word-semantic.py <model.onnx> <tokenizer.json>`을 실행한다. 256차원 양자화 벡터가 나온다. 이것을 바꾸면 채점 벡터도 다시 만든다.
- 사전과 채점 벡터는 함께 배포한다.

게임 중 외부 AI API를 호출하지 않는다. 95%는 방송 점수의 복제가 아니라 고정 환산한 게임용 기준이다. 같은 파일·같은 단어 쌍에는 동일한 점수를 매긴다.
