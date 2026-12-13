"""Build the browser's pinned BGE-M3 word vectors; no per-game model calls.
Use: python tools/build-word-semantic.py PATH_TO_ONNX PATH_TO_TOKENIZER [threads]
Inputs: Xenova/bge-m3 revision 39a50ffa2f27e804ff4070689c5503830f6c31ed,
onnx/model_quantized.onnx and tokenizer.json. Requires numpy, onnxruntime, tokenizers.
"""
import argparse
import os
import struct
from pathlib import Path

os.environ.setdefault("OPENBLAS_NUM_THREADS", "4")
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parent.parent
DIM = 256


def vocab_hash(words):
    h = 2166136261
    for ch in "\n".join(words):
        h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
    return h


def encode(words, model, tokenizer, threads):
    tok = Tokenizer.from_file(str(tokenizer))
    tok.enable_truncation(max_length=24)
    tok.enable_padding(pad_id=tok.token_to_id("<pad>"), pad_token="<pad>")
    options = ort.SessionOptions()
    options.intra_op_num_threads = threads
    options.inter_op_num_threads = 1
    sess = ort.InferenceSession(str(model), options, providers=["CPUExecutionProvider"])
    names = {x.name for x in sess.get_inputs()}
    output = next(x for x in sess.get_outputs() if x.name in {"last_hidden_state", "sentence_embedding"})
    batches = []
    for i in range(0, len(words), 96):
        data = tok.encode_batch(words[i:i+96])
        inputs = {
            "input_ids": np.asarray([e.ids for e in data], dtype=np.int64),
            "attention_mask": np.asarray([e.attention_mask for e in data], dtype=np.int64),
            "token_type_ids": np.asarray([e.type_ids for e in data], dtype=np.int64),
        }
        y = sess.run([output.name], {k: inputs[k] for k in names})[0]
        # BGE-M3 dense features use the first token (CLS), unlike mean-pooled E5.
        batches.append(y[:, 0, :] if y.ndim == 3 else y)
        if i % (96 * 10) == 0:
            print(f"encoded {min(i+96,len(words))}/{len(words)}", flush=True)
    return np.vstack(batches)


def normalize(x):
    return x / np.maximum(1e-9, np.linalg.norm(x, axis=1, keepdims=True))


def main():
    p = argparse.ArgumentParser()
    p.add_argument("model", type=Path)
    p.add_argument("tokenizer", type=Path)
    p.add_argument("threads", nargs="?", type=int, default=4)
    p.add_argument("--out", type=Path, default=ROOT / "words" / "semantic-bge-v1.bin")
    args = p.parse_args()
    words = (ROOT / "words" / "vocab.txt").read_text(encoding="utf-8").splitlines()
    extra = (ROOT / "tools" / "word-semantic-extra.txt").read_text(encoding="utf-8").split()
    words = list(dict.fromkeys(words + extra))
    if not all(1 <= len(w) <= 12 and all("가" <= c <= "힣" for c in w) for w in words):
        raise ValueError("Expected Korean dictionary entries")
    emb = normalize(encode(words, args.model, args.tokenizer, args.threads))
    emb -= emb.mean(axis=0)
    eig, base = np.linalg.eigh((emb.T @ emb) / len(emb))
    axes = base[:, -DIM:][:, ::-1]
    pivots = np.argmax(np.abs(axes), axis=0)
    axes = axes * np.sign(axes[pivots, np.arange(DIM)])
    projected = normalize(emb @ axes)
    scale = np.maximum(1e-9, np.abs(projected).max(axis=1, keepdims=True))
    quant = np.rint(projected * 127 / scale).clip(-127, 127).astype(np.int8)
    with args.out.open("wb") as f:
        f.write(struct.pack("<4sIII", b"HWB1", len(words), DIM, vocab_hash(words)))
        f.write(quant.tobytes(order="C"))
    args.out.with_suffix(".txt").write_text("\n".join(words) + "\n", encoding="utf-8")
    print(f"{len(words)} x {DIM}; {args.out}", flush=True)


if __name__ == "__main__":
    main()
