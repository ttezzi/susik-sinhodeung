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
