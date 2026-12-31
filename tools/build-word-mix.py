"""히든워드 채점 벡터 words/<NAME>.bin 을 만든다. 공개 낱말 벡터 세 가지를 섞어 한 파일로 줄인 것이다.

쓰는 법:  python tools/build-word-mix.py <cc.ko.300.vec> <numberbatch-19.08-ko.bin>

- 사전 words/<NAME>.txt 를 읽는다. 낱말을 더하거나 빼는 순서는 words/README.md 에 있다.
  앞쪽은 semantic-bge-v1.txt 에 있는 낱말(컴퓨터도 힌트로 쓴다), 그 뒤는 사람이 적으면 받아 주기만 하는 낱말이다
- BGE-M3 (MIT): 저장소의 words/semantic-bge-v1.bin 을 그대로 쓴다. 뒤쪽 낱말의 값은 fastText 에서 추정한다
- fastText 한국어 (CC BY-SA 3.0): https://dl.fbaipublicfiles.com/fasttext/vectors-crawl/cc.ko.300.vec.gz 를 푼 파일
- ConceptNet Numberbatch 19.08 한국어 (CC BY-SA 4.0): https://zenodo.org/records/4911598 의 numberbatch-19.08-ko.zip 을 푼 파일
- numpy 가 필요하다
"""
import struct
import sys
from pathlib import Path

import numpy as np

WORDS = Path(__file__).resolve().parent.parent / "words"
NAME = "semantic-mix-v3"
DIM = 192
# Numberbatch 를 0.5 로 높이면 영어로만 같은 낱말(용수철–봄, 신랑–마부)이 95점을 넘는다
BGE, FASTTEXT, NUMBERBATCH = 0.2, 0.45, 0.35
# 눈금을 줄이면 받는 크기가 준다. 앞쪽 낱말의 점수는 127칸일 때와 평균 1점 안쪽으로 같다
LEVELS, EXTRA_LEVELS = 15, 7


def unit(x):
    return x / np.maximum(1e-9, np.linalg.norm(x, axis=1, keepdims=True))


def vocab_hash(words):
    h = 2166136261
    for ch in "\n".join(words):
        h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
    return h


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


def complete(rows, base, core):
    """자료에 없는 낱말의 벡터는, 앞쪽 낱말로 배운 선형 관계(능형 회귀)로 base 에서 추정한다."""
    have = np.array(sorted(rows))
    known = unit(np.array([rows[i] for i in have]))
    learn = have < core
    known = unit(known - known[learn].mean(axis=0))
    x = base[have[learn]]
    out = unit(base @ np.linalg.solve(x.T @ x + np.eye(x.shape[1]), x.T @ known[learn]))
    out[have] = known
    return out


def main():
    words = (WORDS / f"{NAME}.txt").read_text(encoding="utf-8").split()
    index = {w: i for i, w in enumerate(words)}
    old = (WORDS / "semantic-bge-v1.txt").read_text(encoding="utf-8").split()
    raw = (WORDS / "semantic-bge-v1.bin").read_bytes()
    n, dim = struct.unpack("<II", raw[4:12])
    rows = np.frombuffer(raw, np.int8, offset=16).reshape(n, dim).astype(np.float64)
    seen = {index[w]: rows[i] for i, w in enumerate(old) if w in index}
    core = len(seen)
    assert n == len(old) and len(index) == len(words) and max(seen) == core - 1, "semantic-bge-v1.txt 의 낱말은 사전 앞쪽에만, 새 낱말은 뒤쪽에만 둔다"
    ft, nb = read_vec(sys.argv[1], index), read_word2vec(sys.argv[2], index)
    missing = [w for i, w in enumerate(words) if i >= core and i not in ft]
    assert not missing, f"fastText 에 없는 낱말: {missing[:20]}"

    bge = np.zeros((len(words), dim))
    bge[:core] = unit(np.array([seen[i] for i in range(core)]))
    fast = complete(ft, bge, core)
    bge[core:] = complete(seen, fast, core)[core:]
    number = complete(nb, np.hstack([bge, fast]), core)

    mixed = np.hstack([BGE ** 0.5 * bge, FASTTEXT ** 0.5 * fast, NUMBERBATCH ** 0.5 * number])
    axes = np.linalg.eigh(mixed[:core].T @ mixed[:core])[1][:, -DIM:]
    out = mixed @ axes
    levels = np.where(np.arange(len(words)) < core, LEVELS, EXTRA_LEVELS)[:, None]
    quant = np.rint(out * levels / np.abs(out).max(axis=1, keepdims=True)).astype(np.int8)
    header = struct.pack("<4sIIII", b"HWB2", len(words), DIM, vocab_hash(words), core)
    (WORDS / f"{NAME}.bin").write_bytes(header + quant.tobytes())
    print(f"{len(words)} x {DIM} (앞쪽 {core}) · 원본에 있는 낱말: fastText {len(ft)}, Numberbatch {len(nb)}")


if __name__ == "__main__":
    main()
