# 숨은낱말 낱말 자료

`tools/build-words.py` 로 만든 파일이다. 손으로 고치지 않는다.

- `vocab.txt` — 힌트로 낼 수 있는 낱말 (한 줄에 하나)
- `vec.bin` — 낱말마다 160개의 8비트 정수. 행 순서는 `vocab.txt` 와 같다
- `pool.txt` — 숨은 낱말로 나눠 주는 쉬운 낱말 (`tools/pool.txt` 중 `vocab.txt` 에 있는 것)

## 출처와 이용 조건

- 낱말 벡터: fastText 한국어 벡터 `cc.ko.300` (Facebook AI Research), Creative Commons Attribution-ShareAlike 3.0.
  이 폴더의 `vec.bin` 은 그 벡터를 고르고 줄여 만든 2차 자료이며 같은 조건(CC BY-SA 3.0)으로 둔다.
  E. Grave, P. Bojanowski, P. Gupta, A. Joulin, T. Mikolov, "Learning Word Vectors for 157 Languages", LREC 2018.
- 명사 목록: open-korean-text 의 명사 사전, Apache License 2.0.

## 현재 히든워드 채점 데이터 (BGE-M3 v1)

- `semantic-bge-v1.txt`는 기존 사전과 `tools/word-semantic-extra.txt`의 일상·현대 어휘를 합친 목록이다.
- `semantic-bge-v1.bin`은 목록 순서에 맞춰 사전 계산한 256차원 양자화 벡터다. 모델은 [BAAI/BGE-M3 (MIT)](https://huggingface.co/BAAI/bge-m3), ONNX 공개판은 [Xenova/bge-m3의 고정 리비전](https://huggingface.co/Xenova/bge-m3/tree/39a50ffa2f27e804ff4070689c5503830f6c31ed)이다. 프로젝션·양자화 과정은 `tools/build-word-semantic.py`에 있다.
- 다시 만들려면 해당 리비전에서 `onnx/model_quantized.onnx`, `tokenizer.json`을 받은 뒤 `python tools/build-word-semantic.py <model.onnx> <tokenizer.json>`을 실행한다. 두 결과 파일을 함께 배포한다. 바뀐 모델/어휘는 새 파일 버전으로 관리한다.
- 게임 중 외부 AI API를 호출하지 않는다. 95%는 방송 점수의 복제가 아니라 고정 환산한 게임용 기준이다. 같은 파일·같은 단어 쌍에는 동일한 점수를 매긴다.
