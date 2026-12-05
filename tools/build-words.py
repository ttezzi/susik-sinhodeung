"""숨은낱말 게임의 단어 자료(words/vocab.txt, words/vec.bin, words/pool.txt)를 만든다.

쓰는 법:  python tools/build-words.py <fastText .vec 파일> <open-korean-text 명사 폴더> [차원 수]

- fastText 한국어 벡터 cc.ko.300.vec (CC BY-SA 3.0) 의 앞부분(자주 쓰는 순서)만 있으면 된다
    curl -s https://dl.fbaipublicfiles.com/fasttext/vectors-crawl/cc.ko.300.vec.gz | gunzip -c | head -n 200001 > ko200k.vec
- open-korean-text (Apache 2.0) 의 util/noun/nouns.txt 등과 util/adverb/adverb.txt 를 okt_<파일이름> 으로 한 폴더에 받아 둔다
- numpy 가 필요하다

만드는 것:
- words/vocab.txt  힌트로 낼 수 있는 낱말(한 줄에 하나)
- words/vec.bin    낱말마다 D개의 8비트 정수(행 순서 = vocab.txt 순서)
- words/pool.txt   숨은 낱말로 나눠 주는 쉬운 낱말(tools/pool.txt 중 vocab 에 있는 것)
"""
import sys, re, os
import numpy as np

VEC, OKT = sys.argv[1], sys.argv[2]
D = int(sys.argv[3]) if len(sys.argv) > 3 else 160
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def rd(n):
    p = os.path.join(OKT, 'okt_' + n)
    return set(l.strip() for l in open(p, encoding='utf-8') if l.strip()) if os.path.exists(p) else set()

nouns = rd('nouns.txt')
drop = rd('adverb.txt') | rd('geolocations.txt') | rd('names.txt') | rd('kpop.txt') | rd('company_names.txt') | rd('foreign.txt')
# 명사 사전에 들어 있지만 낱말 맞히기에는 맞지 않는 말(꾸미는 말, 이음말 따위)
STOP = set('''대한 모든 다른 통해 대해 위해 따라 관한 의해 여러 경우 이후 당시 현재 지난 다음 해당 기타 이번 최근 가운데 가지 따라서
우리 이상 일부 동안 보기 가능 관련 등등 때문 이하 이전 이외 이내 각각 각종 약간 대략 정도 만큼 대로 자신 자기 저희 그것 이것 저것 무엇
누구 어디 언제 여기 거기 저기 이곳 그곳 저곳 이쪽 그쪽 저쪽 이때 그때 이날 그날 어느 무슨 아무 모두 서로 스스로 그대 당신 너희 그들
하나 다섯 여섯 일곱 여덟 아홉 하지 되어 있는 없는 같은 위한 대하 관하 의하 인하 비롯 불구 물론 역시 과연 결국 혹시 만약 가령 예컨대
첫째 둘째 셋째 한편 또한 그리고 그러나 하지만 그래서 그런데 그러면 게다가 더욱 매우 아주 너무 정말 진짜 거의 전혀 별로 가장 제일'''.split())
# 한 글자 낱말은 잡음이 많아서 여기 적은 것만 넣는다
ONE = set('''달 별 산 강 섬 숲 꽃 풀 돌 흙 비 눈 불 물 밤 낮 해 봄 소 말 양 닭 벌 게 곰 쥐 새 개 뱀 용 밥 빵 떡 배 감 콩 쌀 술 약 꿀 국 죽 김 파 무 귤 엿 껌
문 책 칼 공 빗 컵 병 실 못 절 역 왕 신 코 입 귀 목 팔 손 발 뼈 피 혀 등 턱 뺨 살 털 뿔 알 침 땀 키 꿈 시 춤 돈 빚 법 죄 상 집 길 땅 옷 차 글 힘 몸 삶
색 맛 빛 열 숨 잠 일 값 곳 끝 속 옆 앞 뒤 위 밑 팀 쇼 암 핵 총 활 창 금 은 철 벽 방 층 탑 굴 늪 논 밭 간 폐 장 표 종 북 징 붓 먹 뜻 넋 혼 정 흥 멋 줄 틀 짐 판 칸 씨 점 선 면 원'''.split())

han = re.compile(r'^[가-힣]{1,5}$')
words, rows = [], []
with open(VEC, encoding='utf-8', errors='ignore') as f:
    next(f)
    for line in f:
        sp = line.find(' ')
        w = line[:sp]
        if not han.match(w) or w not in nouns or w in drop or w in STOP: continue
        if len(w) == 1 and w not in ONE: continue
        words.append(w)
        rows.append(np.asarray(line[sp + 1:].split(), dtype=np.float32))
M = np.vstack(rows)
M /= np.linalg.norm(M, axis=1, keepdims=True) + 1e-9

# 차원을 줄이고(PCA), 낱말마다 가장 큰 값이 127이 되도록 8비트 정수로 바꾼다
X = M - M.mean(0)
_, _, Vt = np.linalg.svd(X, full_matrices=False)
P = X @ Vt[:D].T
Q = np.clip(np.round(P * (127 / np.abs(P).max(axis=1, keepdims=True))), -127, 127).astype(np.int8)

# 줄인 뒤에도 가까운 낱말이 얼마나 그대로인지 잰다
Qf = Q.astype(np.float32); Qf /= np.linalg.norm(Qf, axis=1, keepdims=True)
rs = np.random.RandomState(1); idx = rs.choice(len(words), 300, replace=False)
ov = [len(set(np.argsort(-(M @ M[k]))[1:11]) & set(np.argsort(-(Qf @ Qf[k]))[1:11])) for k in idx]

os.makedirs(os.path.join(ROOT, 'words'), exist_ok=True)
open(os.path.join(ROOT, 'words', 'vocab.txt'), 'w', encoding='utf-8').write('\n'.join(words))
Q.tofile(os.path.join(ROOT, 'words', 'vec.bin'))
have = set(words)
pool = []
for w in open(os.path.join(ROOT, 'tools', 'pool.txt'), encoding='utf-8').read().split():
    if w in have and len(w) >= 2 and w not in pool: pool.append(w)
missing = [w for w in open(os.path.join(ROOT, 'tools', 'pool.txt'), encoding='utf-8').read().split() if w not in have]
open(os.path.join(ROOT, 'words', 'pool.txt'), 'w', encoding='utf-8').write('\n'.join(pool))
print('낱말', len(words), '· 차원', D, '· vec.bin', round(Q.nbytes / 1e6, 2), 'MB')
print('가까운 낱말 10개 중 원본과 같은 개수(평균):', round(float(np.mean(ov)), 2))
print('숨은 낱말 후보', len(pool), '· 사전에 없어 뺀 것', len(missing), ':', ' '.join(missing))
