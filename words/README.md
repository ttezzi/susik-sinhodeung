# 숨은낱말 낱말 자료

`tools/build-words.py` 로 만든 파일이다. 손으로 고치지 않는다.

- `vocab.txt` — 힌트로 낼 수 있는 낱말 (한 줄에 하나)
- `vec.bin` — 낱말마다 160개의 8비트 정수. 행 순서는 `vocab.txt` 와 같다. 게임도 도구도 쓰지 않는 예전 자료다
- `pool.txt` — 숨은 낱말로 나눠 주는 쉬운 낱말 (`tools/pool.txt` 중 `vocab.txt` 에 있는 것)

## 출처와 이용 조건

- 낱말 벡터: fastText 한국어 벡터 `cc.ko.300` (Facebook AI Research), Creative Commons Attribution-ShareAlike 3.0.
  이 폴더의 `vec.bin` 은 그 벡터를 고르고 줄여 만든 2차 자료이며 같은 조건(CC BY-SA 3.0)으로 둔다.
  E. Grave, P. Bojanowski, P. Gupta, A. Joulin, T. Mikolov, "Learning Word Vectors for 157 Languages", LREC 2018.
- 명사 목록: open-korean-text 의 명사 사전, Apache License 2.0.

## 현재 히든워드 채점 데이터 (세 자료를 섞은 v2)

게임은 `semantic-bge-v1.txt`(사전)와 `semantic-mix-v2.bin`(채점 벡터)을 읽는다.

- `semantic-bge-v1.txt`는 기존 사전과 `tools/word-semantic-extra.txt`의 일상·현대 어휘를 합친 목록이다.
- `semantic-mix-v2.bin`은 아래 세 자료를 섞어 192차원으로 줄인 8비트 벡터다. 행 순서는 `semantic-bge-v1.txt`와 같다. 섞는 비율은 `tools/build-word-mix.py`, 점수 환산표는 `word.js`의 `SCALE`에 있다.
- `semantic-bge-v1.bin`은 이제 게임이 읽지 않고, 섞을 때 재료로만 쓴다.

| 자료 | 맡은 일 | 이용 조건 |
|---|---|---|
| [BAAI/BGE-M3](https://huggingface.co/BAAI/bge-m3) | 뜻이 닮은 정도 | MIT |
| [fastText 한국어 `cc.ko.300`](https://dl.fbaipublicfiles.com/fasttext/vectors-crawl/cc.ko.300.vec.gz) | 함께 쓰이는 정도 | CC BY-SA 3.0 |
| [ConceptNet Numberbatch 19.08 한국어](https://zenodo.org/records/4911598) | 사물의 관계 | CC BY-SA 4.0 |

`semantic-mix-v2.bin`은 세 자료로 만든 2차 자료이며 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)으로 둔다.

This data contains semantic vectors from ConceptNet Numberbatch, by Luminoso Technologies, Inc. You may redistribute or modify the data under the terms of the CC-By-SA 4.0 license.

Robyn Speer, Joshua Chin, Catherine Havasi, "ConceptNet 5.5: An Open Multilingual Graph of General Knowledge", AAAI 2017.

Numberbatch에 없는 낱말(6,044개)의 벡터는, 있는 낱말로 배운 선형 관계로 추정했다.

### 다시 만들기

- 채점 벡터: fastText와 Numberbatch 파일을 받아 푼 뒤 `python tools/build-word-mix.py <cc.ko.300.vec> <numberbatch-19.08-ko.bin>`을 실행한다.
- BGE-M3 재료: ONNX 공개판 [Xenova/bge-m3의 고정 리비전](https://huggingface.co/Xenova/bge-m3/tree/39a50ffa2f27e804ff4070689c5503830f6c31ed)에서 `onnx/model_quantized.onnx`, `tokenizer.json`을 받은 뒤 `python tools/build-word-semantic.py <model.onnx> <tokenizer.json>`을 실행한다. 256차원 양자화 벡터가 나온다. 이것을 바꾸면 채점 벡터도 다시 만든다.
- 사전과 채점 벡터는 함께 배포한다. 바뀐 모델/어휘는 새 파일 버전으로 관리한다.

게임 중 외부 AI API를 호출하지 않는다. 95%는 방송 점수의 복제가 아니라 고정 환산한 게임용 기준이다. 같은 파일·같은 단어 쌍에는 동일한 점수를 매긴다.
