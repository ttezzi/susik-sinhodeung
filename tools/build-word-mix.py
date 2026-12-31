"""히든워드 채점 벡터 words/semantic-mix-v2.bin 을 만든다. 공개 낱말 벡터 세 가지를 섞어 한 파일로 줄인 것이다.

쓰는 법:  python tools/build-word-mix.py <cc.ko.300.vec> <numberbatch-19.08-ko.bin>

- BGE-M3 (MIT): 저장소의 words/semantic-bge-v1.bin 을 그대로 쓴다
- fastText 한국어 (CC BY-SA 3.0): https://dl.fbaipublicfiles.com/fasttext/vectors-crawl/cc.ko.300.vec.gz 를 푼 파일
- ConceptNet Numberbatch 19.08 한국어 (CC BY-SA 4.0): https://zenodo.org/records/4911598 의 numberbatch-19.08-ko.zip 을 푼 파일
- numpy 가 필요하다
"""
import struct
import sys
from pathlib import Path

import numpy as np

WORDS = Path(__file__).resolve().parent.parent / "words"
DIM = 192
# Numberbatch 를 0.5 로 높이면 영어로만 같은 낱말(용수철–봄, 신랑–마부)이 95점을 넘는다
BGE, FASTTEXT, NUMBERBATCH = 0.2, 0.45, 0.35


def unit(x):
    return x / np.maximum(1e-9, np.linalg.norm(x, axis=1, keepdims=True))


def read_vec(path, index):
    """fastText 글자 파일에서 우리 사전에 있는 낱말만 읽는다."""
    rows = {}
    with open(path, encoding="utf-8", errors="ignore") as f:
        for line in f:
            word, _, rest = line.partition(" ")
            if word in index:
                rows[index[word]] = np.array(rest.split(), np.float64)
    return rows


def read_word2vec(path, index):
    """word2vec 이진 파일에서 우리 사전에 있는 낱말만 읽는다."""
    rows = {}
    with open(path, "rb") as f:
        count, dim = map(int, f.readline().split())
        for _ in range(count):
            word = bytearray()
            while (c := f.read(1)) not in (b" ", b""):
                word += c
            row = np.frombuffer(f.read(4 * dim), np.float32)
            i = index.get(word.decode("utf-8").strip())
            if i is not None:
                rows[i] = row.astype(np.float64)
    return rows


def complete(rows, base):
    """자료에 없는 낱말의 벡터는, 있는 낱말로 배운 선형 관계(능형 회귀)로 base 에서 추정한다."""
    have = np.array(sorted(rows))
    known = np.array([rows[i] for i in have])
    known = unit(unit(known) - unit(known).mean(axis=0))
    x = base[have]
    out = unit(base @ np.linalg.solve(x.T @ x + np.eye(x.shape[1]), x.T @ known))
    out[have] = known
    return out


def main():
    words = (WORDS / "semantic-bge-v1.txt").read_text(encoding="utf-8").split()
    index = {w: i for i, w in enumerate(words)}
    raw = (WORDS / "semantic-bge-v1.bin").read_bytes()
    n, dim = struct.unpack("<II", raw[4:12])
    assert n == len(words)
    bge = unit(np.frombuffer(raw, np.int8, offset=16).reshape(n, dim).astype(np.float64))
    ft, nb = read_vec(sys.argv[1], index), read_word2vec(sys.argv[2], index)
    fast = complete(ft, bge)
    number = complete(nb, np.hstack([bge, fast]))

    mixed = np.hstack([BGE ** 0.5 * bge, FASTTEXT ** 0.5 * fast, NUMBERBATCH ** 0.5 * number])
    axes = np.linalg.eigh(mixed.T @ mixed)[1][:, -DIM:]
    out = mixed @ axes
    quant = np.rint(out * 127 / np.abs(out).max(axis=1, keepdims=True)).astype(np.int8)
    # 머리말은 BGE 파일과 같은 꼴이다(표시, 낱말 수, 차원 수, 사전 해시)
    (WORDS / "semantic-mix-v2.bin").write_bytes(raw[:8] + struct.pack("<I", DIM) + raw[12:16] + quant.tobytes())
    print(f"{n} x {DIM} · 원본에 있는 낱말: fastText {len(ft)}, Numberbatch {len(nb)}")


if __name__ == "__main__":
    main()
