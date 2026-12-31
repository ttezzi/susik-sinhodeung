/* 히든워드: 내 낱말은 숨기고 남의 낱말을 맞히는 2~7인 게임.
   - 앞부분 rules 는 화면 없이 도는 순수 함수다(tests/word-rules.js 가 node 로 검사한다)
   - 낱말 사전은 words/semantic-mix-v3.txt 이고, 채점 벡터는 tools/build-word-mix.py 로 만든다.
   - 비밀 단어와 미제출 입력은 숨긴다. 제출한 힌트와 그 점수는 즉시 공개한다.
   - 각자 자기 기록(rec)만 올리고, 모든 기기가 rules.replay 로 같은 판을 만든다 */
(function (root) {
  'use strict';
  var HMAX = 10, STAGES = 3, CUT = 95, ROUNDS = 2, DEAL = 5, MAXP = 7, PIECES = 2;

  /* ---------- 낱말 자료와 연관도 엔진 ---------- */
  var DB = null;
  var SCENES = [
    // 좁은 상황별 묶음으로 다의어와 일상적인 사물의 쓰임새를 보완한다.
    '우산 비 소나기 장마 빗물 우비', '나무 도토리 참나무 열매 숲', '눈사람 겨울 눈 얼음', '바다 갈매기 항구 파도',
    '장갑 손 손가락 손목', '신발 발 양말 운동화', '안경 눈 시력 렌즈', '모자 머리 햇빛',
    '냉장고 주방 음식 얼음 냉동', '생일 선물 촛불 축하 파티', '소풍 도시락 김밥 공원',
    '공항 여권 여행 비행기', '기차 역 여행 승객', '학교 급식 식당 학생', '등산 산 배낭 정상',
    '영화관 영화 좌석 관객', '축구 골대 골 공', '여름 모기 더위', '아침 해 햇살 새벽',
    '토끼 당근 거북이', '달 토끼 보름달 추석', '원숭이 바나나 동물원', '고양이 쥐 생선',
    '닭 계란 병아리', '꿀 벌 꽃 벌집', '거미 거미줄 곤충', '양 털 목도리',
    '바늘 실 옷 단추', '망치 못 나무', '문 열쇠 자물쇠', '편지 봉투 우표 우체국',
    '가위 종이 풀', '연필 지우개 공책', '불 연기 화재 소방서', '빛 그림자 햇빛',
    '시계 시간 바늘 알람', '사진 카메라 렌즈', '병원 환자 의사 주사', '결혼 신랑 신부 반지',
    '도서관 도서실 책 독서 서점 책장 소설 동화 작가 신문 글 일기',
    '학교 교실 선생님 학생 시험 숙제 방학 칠판 책상 의자 공책 연필 지우개 대학교 학원 기숙사 졸업 입학',
    '병원 의사 간호사 약국 약 환자 치과 수술 주사 구급차 감기 두통 골절 예방접종 건강',
    '비행기 공항 하늘 조종사 승객 항공기 여객기 여행 휴가 구름 헬리콥터 낙하산 열기구',
    '축구 공 골 경기장 운동장 선수 심판 감독 코치 월드컵 운동',
    '야구 공 경기장 선수 심판 감독 코치 관객 운동',
    '농구 배구 탁구 테니스 골프 볼링 당구 공 체육관 경기장 선수 운동',
    '겨울 눈 얼음 추위 한파 썰매 스키장 장갑 목도리 난로 빙하 굴뚝',
    '여름 더위 바다 해변 파도 수영 수영장 선풍기 에어컨 수박 아이스크림 장마 소나기 태풍 햇빛 그늘 부채',
    '가을 단풍 낙엽 추석 노을 소풍 명절',
    '봄 꽃 나비 벌 소풍 풀 나무 공원 식물원 화분',
    '날씨 비 소나기 장마 태풍 가뭄 홍수 번개 안개 이슬 바람 구름 무지개 햇빛 달빛 온도 온도계',
    '바다 파도 해변 모래 갯벌 바닷물 바닷가 등대 항구 섬 배 어부 선장 물고기 잠수함 유람선 돛단배',
    '커피 카페 원두 녹차 홍차 차 우유 주스 컵 향기 식혜',
    '김치 배추 마늘 고추 소금 김장 밥 반찬 찌개 된장 고추장 간장 참기름 식초 후추 비빔밥 떡국 미역',
    '사과 과일 배 포도 딸기 수박 바나나 복숭아 토마토 레몬 파인애플 자두 앵두 귤 과수원 주스',
    '강아지 고양이 개 동물 동물원 산책 멍뭉이',
    '어린이 아기 유치원 놀이터 그네 미끄럼틀 시소 장난감 인형 풍선 놀이공원 어린이날 초등학생 동화',
    '우주 지구 태양 달 별 별자리 로켓 우주선 우주인 인공위성 망원경 하늘 밤',
    '부엌 요리사 냄비 프라이팬 도마 국자 숟가락 젓가락 그릇 접시 주전자 냉장고 전자레인지 밥 음식',
    '화장실 목욕탕 온천 비누 수건 칫솔 치약 거품 물 거울 세탁기 세탁소 휴지',
    '침대 이불 베개 낮잠 꿈 악몽 불면증 밤 방 어둠',
    '경찰 경찰서 도둑 범죄 탐정 간첩 감옥 죄수 지문 발자국 흔적 암호 법원 판사 변호사 재판 법률 권리 의무 책임 벌금',
    '소방관 소방서 소방차 불 불꽃 연기 물 화상 구급차',
    '자동차 버스 택시 트럭 지하철 기차 자전거 오토바이 도로 고속도로 정류장 횡단보도 신호등 터널 다리 운전사 주차장 주유소 케이블카',
    '컴퓨터 키보드 마우스 프린터 휴대폰 전화 인터넷 이어폰 충전기 게임 로봇',
    '편지 우표 우체통 우체국 지도 종이 신문 뉴스 광고 기자',
    '은행 돈 지갑 가격 세금 월급 저축 보험 부자 거지 상금 복권 도박 시장 편의점 백화점 회사 사무실 야근 회의 발표 토론 연설 취직 은퇴',
    '음악 노래 가수 피아노 기타 바이올린 드럼 피리 나팔 장구 마이크 스피커 춤 소리 메아리 소음 침묵',
    '영화 영화관 극장 배우 감독 관객 텔레비전 카메라 사진 사진사 사회자 예술 문화 이야기',
    '미술관 그림 화가 붓 먹 액자 색깔 사진 카메라 박물관 유물 화석 가면 부채 탈춤 낙서',
    '결혼 신랑 신부 청혼 고백 사랑 반지 이혼 생일 선물 축제 명절 설날 추석 장례',
    '가족 아버지 어머니 할아버지 할머니 형제 자매 쌍둥이 조카 사촌 삼촌 이모 고모 손자 아기 어린이 어른 친구 이웃 손님 주인',
    '산 등산 숲 나무 계곡 폭포 바위 언덕 들판 초원 밀림 사막 화산 지진 동굴 호수 연못 샘물 진흙 캠핑장 텐트 침낭 나침반',
    '전쟁 평화 군인 총 대포 폭탄 지뢰 총알 갑옷 방패 칼 활 화살 깃발 훈장 나라 국경 대통령 정부 선거 역사',
    '마법 마법사 요술 천사 악마 귀신 유령 용 왕 왕자 공주 궁전 왕관 보물 해적 영웅 전설 신화 기적 저주 환상 종교 교회 성당 사찰 무덤',
    '빵 빵집 식빵 케이크 도넛 과자 사탕 초콜릿 아이스크림 간식 설탕 꿀 치즈 버터 호두 땅콩',
    '라면 국수 냉면 만두 김밥 떡볶이 피자 햄버거 치킨 불고기 삼겹살 고기 생선 계란 두부 식당 도시락',
    '술 맥주 소주 와인 막걸리 병 컵',
    '옷 바지 치마 신발 운동화 구두 슬리퍼 양말 모자 장갑 목도리 넥타이 단추 지퍼 손수건 가방 안경 우산 한복 기모노',
    '반지 목걸이 귀걸이 팔찌 보석 다이아몬드 진주 황금 향수 화장품 립스틱 미용실 미용사 거울 냄새 향기',
    '집 방 거실 옥상 마당 지하실 다락방 창고 대문 창문 지붕 계단 벽돌 기둥 울타리 엘리베이터 이사 소파 의자 책상 옷장 서랍 커튼 시계',
    '마을 도시 시골 공원 광장 분수 골목 간판 공장 호텔',
    '가위 칼 바늘 실 망치 사다리 못 나사 톱니바퀴 용수철 자물쇠 열쇠 밧줄 사슬 그물 빗자루 걸레 양동이 청소기 쓰레기통 먼지 다리미 재봉틀 목수 대장장이',
    '과학자 현미경 저울 온도계 전기 자석 로봇 무게 속도 그림자 촛불 풍차 물레방아',
    '호랑이 사자 코끼리 기린 하마 얼룩말 사슴 원숭이 고릴라 판다 곰 늑대 여우 토끼 다람쥐 너구리 고슴도치 두더지 낙타 공룡 동물원',
    '소 돼지 닭 병아리 오리 양 염소 말 당나귀 목장 농장 농부 시골 논밭',
    '새 독수리 참새 비둘기 까마귀 까치 제비 부엉이 갈매기 펭귄 박쥐',
    '고래 상어 돌고래 문어 오징어 새우 조개 금붕어 물고기 개구리 거북이 악어 낚시',
    '나비 개미 거미 모기 잠자리 메뚜기 벌 달팽이 지렁이',
    '머리 얼굴 눈 코 입 귀 눈썹 이빨 혀 턱 뺨 머리카락 수염 보조개 주름 눈물 콧물 기침 재채기 방귀 트림',
    '손 손목 손가락 손톱 주먹 팔 팔꿈치 어깨 목 가슴 심장 허리 배꼽 엉덩이 무릎 발 발목 발바닥 뼈 피 몸',
    '사랑 우정 행복 슬픔 분노 두려움 희망 질투 후회 걱정 외로움 그리움 부끄러움 자존심 양심 욕심 호기심 용기 지혜 인내 겸손 예의 습관 버릇 실수 성공 실패 경쟁 협력 배신 복수 용서 화해 만남 이별 비밀 거짓말 진실 운명 행운 천재 바보 소문 유행 전통 예절',
    '체스 바둑 장기 주사위 게임 팽이 연 숨바꼭질 술래잡기 보물찾기 줄넘기 줄다리기 농담 수수께끼 속담 승리 패배 규칙',
    '수영 달리기 마라톤 등산 낚시 씨름 태권도 양궁 사격 권투 레슬링 유도 검도 체조 요가 명상 산책 다이어트 올림픽 메달 트로피',
    '채소 배추 오이 당근 양파 마늘 고추 감자 고구마 호박 시금치 버섯 무 파 콩 옥수수 죽순 인삼',
    '시간 시계 달력 아침 낮 저녁 밤 새벽 과거 미래 기억 약속',
    '전기 전구 손전등 건전지 충전기 리모컨 텔레비전 라디오 선풍기 에어컨 발전소 자석'
  ];
  function setData(vocabTxt, buf, poolTxt) {
    var words = String(vocabTxt).split(/\r?\n/).filter(Boolean), n = words.length;
    if (!n || buf.byteLength < 20) throw new Error('채점 자료가 맞지 않아요');
    var header = new DataView(buf), D = header.getUint32(8, true), core = header.getUint32(16, true), canonical = words.join('\n'), hash = 2166136261;
    for (var k = 0; k < canonical.length; k++) hash = Math.imul(hash ^ canonical.charCodeAt(k), 16777619);
    if (header.getUint32(0, false) !== 0x48574232 || header.getUint32(4, true) !== n
        || D !== 192 || header.getUint32(12, true) !== (hash >>> 0) || buf.byteLength !== 20 + n * D || !core || core > n) {
      throw new Error('사전과 채점 자료 버전이 달라요');
    }
    var vec = new Int8Array(buf, 20), ix = Object.create(null), inv = new Float64Array(n);
    for (var i = 0; i < n; i++) {
      ix[words[i]] = i;
      var offset = i * D, sum = 0;
      for (var j = 0; j < D; j++) sum += vec[offset + j] * vec[offset + j];
      if (!sum) throw new Error('채점 자료가 손상됐어요');
      inv[i] = 1 / Math.sqrt(sum);
    }
    // 명명된 좁은 상황에만 약한 보정을 더한다. 이 보정으로 95%에 도달할 수는 없다.
    var sceneBits = Array.from({ length: n }, function () { return []; }), scene = 0;
    SCENES.forEach(function (parts) {
      var ss = parts.split(/\s+/);
      if (ss.length > 8) return;
      ss.forEach(function (w) { if (ix[w] !== undefined) sceneBits[ix[w]].push(scene); });
      scene++;
    });
    DB = { words: words, ix: ix, vec: vec, inv: inv, D: D, n: n, core: core, sceneBits: sceneBits,
      pool: String(poolTxt).split(/\r?\n/).filter(function (w) { return ix[w] !== undefined; }),
      prof: Object.create(null) };
  }
  function norm(w) { return String(w == null ? '' : w).replace(/\s+/g, '').slice(0, 12); }
  function has(w) { return !!DB && DB.ix[w] !== undefined; }

  // 채점 벡터는 뜻이 닮은 정도(BGE-M3)·함께 쓰이는 정도(fastText)·사물의 관계(ConceptNet Numberbatch)를 미리 섞어 둔 것이다.
  // 모든 정답에 같은 환산표를 쓴다(정답별 강제 상위 95% 없음).
  var SCALE = [[0.00, 0], [0.05, 15], [0.12, 35], [0.20, 55], [0.33, 73], [0.48, 86], [0.60, CUT], [0.80, 99]];
  function scaleScore(raw) {
    for (var k = 1; k < SCALE.length; k++) {
      var a = SCALE[k - 1], b = SCALE[k];
      if (raw <= b[0]) return Math.floor(a[1] + (b[1] - a[1]) * Math.max(0, raw - a[0]) / (b[0] - a[0]));
    }
    return 99;
  }
  function scoreAt(a, b) {
    if (a === b) return 100;
    var v = DB.vec, D = DB.D, x = a * D, y = b * D, dot = 0;
    for (var j = 0; j < D; j++) dot += v[x + j] * v[y + j];
    var s = scaleScore(dot * (DB.inv[a] * DB.inv[b])), as = DB.sceneBits[a], bs = DB.sceneBits[b];
    if (s < 75 && as.some(function (i) { return bs.indexOf(i) >= 0; })) s = 75;
    return s;
  }
  function score(secret, hint) {
    if (!has(secret) || !has(hint)) return -1;
    return scoreAt(DB.ix[secret], DB.ix[hint]);
  }
  function profile(w) {
    if (DB.prof[w]) return DB.prof[w];
    var a = DB.ix[w], v = new Int8Array(DB.core), ord = new Int32Array(DB.core), at = 0;
    for (var b = 0; b < DB.core; b++) if (a !== b) { v[b] = scoreAt(a, b); ord[at++] = b; }
    ord = ord.subarray(0, at).sort(function (i, j) { return v[j] - v[i] || i - j; });
    // AI 출제에 필요한 상위 후보만 보관해 기기 메모리를 아낀다.
    return (DB.prof[w] = { ord: ord.slice(0, 100) });
  }
  /* 시간이 끝났는데 힌트를 하나도 안 냈을 때 컴퓨터가 대신 내는 힌트: 15번째로 가까운 낱말부터 95점 미만인 26개 가운데 하나.
     가족 낱말(할머니)은 95점 이상이 서른 개가 넘으므로 순위로 끊지 않는다 */
  function autoHint(secret, used, rnd) {
    var p = profile(secret), c = [];
    for (var i = 14; c.length < 26 && i < p.ord.length; i++) { var w = DB.words[p.ord[i]]; if (used.indexOf(w) < 0 && score(secret, w) < CUT) c.push(w); }
    if (!c.length) c = DB.pool.filter(function (w) { return w !== secret && used.indexOf(w) < 0 && score(secret, w) < CUT; });
    return c[Math.floor((rnd || Math.random)() * c.length)] || '';
  }
  function deal(rnd, n) {
    var p = DB.pool.slice(), out = [];
    while (out.length < (n || DEAL) && p.length) out.push(p.splice(Math.floor((rnd || Math.random)() * p.length), 1)[0]);
    return out;
  }
  /* 사전에 있는 낱말 자동완성 후보(출제 시 사전 미등록 오류 방지) */
  function suggest(prefix, exclude, max) {
    if (!DB) return [];
    var q = norm(prefix);
    if (!q) return [];
    var ex = {}, out = [], part = [], lim = max || 8, i, w;
    (exclude || []).forEach(function (x) { ex[x] = 1; });
    if (has(q) && !ex[q]) { out.push(q); ex[q] = 1; } // 적은 말이 그대로 사전에 있으면 맨 앞에
    for (i = 0; i < DB.n; i++) {
      w = DB.words[i];
      if (ex[w]) continue;
      if (w.indexOf(q) === 0) { out.push(w); if (out.length >= lim) return out; }
      else if (part.length < lim && w.indexOf(q) > 0) part.push(w);
    }
    return out.concat(part).slice(0, lim);
  }
  /* AI 출제자: 난이도에 맞춰 유사도 구간을 조절한 힌트 낱말을 고른다 */
  function aiPickHint(secret, used, diff, rnd) {
    if (!DB || !has(secret)) return '';
    rnd = rnd || Math.random;
    var p = profile(secret), ex = {};
    (used || []).forEach(function (x) { ex[x] = 1; });
    ex[secret] = 1;
    // 힌트 점수는 대략 어려움 68~90점, 보통 69~94점, 쉬움 71~95점. 쉬울수록 95점을 자주 내 일찍 끝난다
    var slip = diff === 'easy' ? 0.22 : diff === 'hard' ? 0.04 : 0.12;
    var lo = diff === 'hard' ? 12 : diff === 'easy' ? 3 : 7;
    var hi = diff === 'hard' ? 65 : diff === 'easy' ? 40 : 55;
    if (rnd() < slip) { lo = 0; hi = 8; }
    var cands = [];
    for (var i = lo; i < hi && i < p.ord.length; i++) {
      var w = DB.words[p.ord[i]];
      if (!ex[w]) cands.push(w);
    }
    if (!cands.length) return autoHint(secret, used || [], rnd);
    return cands[Math.floor(rnd() * cands.length)];
  }
  /* AI 공격자: 공개된 힌트들과 유사도 점수를 바탕으로 비밀 단어 후보를 2단계로 빠르게 추리한다 */
  function aiGuess(hints, prevGuesses, diff, rnd) {
    if (!DB || !DB.pool.length) return [];
    rnd = rnd || Math.random;
    var ex = {};
    (prevGuesses || []).forEach(function (x) { if (x) ex[x] = 1; });
    (hints || []).forEach(function (h) { if (h && h.w) ex[h.w] = 1; });
    var validH = (hints || []).filter(function (h) { return h && h.w && has(h.w); });
    var coarse = [], i, j, cand, err;
    for (i = 0; i < DB.pool.length; i++) {
      cand = DB.pool[i];
      if (ex[cand]) continue;
      err = 0;
      if (validH.length) {
        // 1단계: 공개된 힌트 프로파일(1~3개) 기준으로 전 후보를 빠르게 1차 선별
        for (j = 0; j < validH.length; j++) err += Math.abs(score(validH[j].w, cand) - validH[j].s);
        err /= validH.length;
      } else err = rnd() * 50;
      coarse.push({ w: cand, e: err });
    }
    coarse.sort(function (a, b) { return a.e - b.e; });
    // 2단계: 상위 32개 후보만 정확한 정방향 score(cand, hint)로 정밀 재채점
    var refineN = validH.length ? Math.min(32, coarse.length) : Math.min(24, coarse.length);
    var scored = [];
    for (i = 0; i < refineN; i++) {
      cand = coarse[i].w; err = 0;
      if (validH.length) {
        for (j = 0; j < validH.length; j++) err += Math.abs(score(cand, validH[j].w) - validH[j].s);
        err /= validH.length;
      } else err = coarse[i].e;
      scored.push({ w: cand, e: err + rnd() * (diff === 'hard' ? 4 : diff === 'easy' ? 18 : 10) });
    }
    scored.sort(function (a, b) { return a.e - b.e; });
    var topN = diff === 'hard' ? 4 : diff === 'easy' ? 22 : 10;
    var pool = scored.slice(0, Math.min(topN, scored.length));
    var out = [];
    while (out.length < 2 && pool.length) {
      var idx = Math.floor(rnd() * pool.length);
      out.push(pool.splice(idx, 1)[0].w);
    }
    return out;
  }

  /* ---------- 판 만들기 ---------- */
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function newRec() { return { v: 0, pk: [0, 0], h: {}, g: {}, g2: {}, j: {}, sk: {} }; }
  function closeHintStage(H, at) { H.end = 1; H.ri = at; H.rv = H.words[at] || ''; }
  // 네트워크에 보내는 기록에는 확정한 힌트만 넣는다.
  function recordHint(H, word, v, secret) {
    if (H.end || H.s.length >= HMAX || !word || word === secret || H.words.indexOf(word) >= 0 || !Number.isFinite(v) || v < 0) return false;
    H.words.push(word); H.s.push(v);
    if (v >= CUT) closeHintStage(H, H.s.length - 1);
    else if (H.s.length === HMAX) closeHintStage(H, bestHintIdx(H.s));
    return true;
  }
  function clean(r) { r = obj(r); return { pk: Array.isArray(r.pk) ? r.pk : [], h: obj(r.h), g: obj(r.g), g2: obj(r.g2), j: obj(r.j), sk: obj(r.sk) }; }
  /* n 명의 기록으로 지금 판을 만든다. left[i] 가 참이면 그 사람은 나간 것이다.
     - 라운드마다 모두 비밀 단어를 정한다(pk). 안 정한 사람은 누군가 넘김(sk)을 올리면 그 라운드 출제를 건너뛴다
     - 출제자마다 최대 3차: 힌트(h) → 나머지의 답(g, 피스 사용 시 g2 추가) → 출제자의 채점(j)
     - 피스: 각자 2개로 시작, 한 출제자(단어)당 최대 1개를 써서 답을 2개 낼 수 있다(시즌 3 규칙)
     - 맞힌 사람이 있으면 그 사람들이 1점씩 얻고 출제가 끝난다. 없으면 출제자가 1·2·3점을 얻고 다음 차로 간다. 2라운드는 두 배 */
  function replay(n, recs, left) {
    left = left || [];
    var R = [], i, d = { n: n, score: [], pieces: [], turns: [], phase: 'end', round: 0, setter: -1, stage: 0, need: [] };
    for (i = 0; i < n; i++) { R.push(clean(recs[i])); d.score.push(0); d.pieces.push(PIECES); }
    var skipped = function (r, s) { if (left[s]) return true; for (var q = 0; q < n; q++) if (R[q].sk[r + '.' + s]) return true; return false; };
    for (var r = 0; r < ROUNDS; r++) {
      d.round = r; d.setter = -1; d.stage = 0;
      var need = [];
      for (i = 0; i < n; i++) if (!R[i].pk[r] && !skipped(r, i)) need.push(i);
      if (need.length) { d.phase = 'pick'; d.need = need; return d; }
      for (var s = 0; s < n; s++) {
        if (!R[s].pk[r]) continue;
        var turn = { r: r, s: s, stages: [], open: '', cut: false, done: false, usedPiece: {} };
        d.turns.push(turn); d.setter = s;
        for (var k = 0; k < STAGES; k++) {
          var H = obj(R[s].h[r + '.' + k]), J = R[s].j[r + '.' + k], mult = r ? 2 : 1;
          var sc = Array.isArray(H.s) ? H.s.slice(0, HMAX).map(function (x) { return Math.max(0, Math.min(100, Math.round(+x) || 0)); }) : [];
          var ri = Number.isInteger(H.ri) && H.ri >= 0 && H.ri < sc.length ? H.ri : -1, rv = H.end ? norm(H.rv) : '';
          var words = sc.map(function (_, i) { return Array.isArray(H.words) && typeof H.words[i] === 'string' ? norm(H.words[i]) : ''; });
          // 구버전 기록은 공개됐던 단서만 복원한다.
          if (H.end && rv && ri >= 0 && !words[ri]) words[ri] = rv;
          var st = { s: sc, words: words, ri: ri, rv: rv, end: !!H.end, g: {}, g2: {}, w: null, pts: 0 };
          turn.stages.push(st); d.stage = k;
          for (i = 0; i < n; i++) if (i !== s) {
            var gKey = r + '.' + s + '.' + k;
            var gv = R[i].g[gKey];
            if (typeof gv === 'string') {
              st.g[i] = norm(gv);
              var g2v = R[i].g2[gKey];
              if (typeof g2v === 'string' && norm(g2v) && d.pieces[i] > 0 && !turn.usedPiece[i]) {
                st.g2[i] = norm(g2v);
                d.pieces[i]--;
                turn.usedPiece[i] = true;
              }
            }
          }
          if (J && typeof J === 'object') {
            var w = [];
            (Array.isArray(J.w) ? J.w : []).forEach(function (q) { if (q === (q | 0) && q >= 0 && q < n && q !== s && w.indexOf(q) < 0) w.push(q); });
            st.end = true; st.w = w;
            if (w.length) { st.pts = mult; w.forEach(function (q) { d.score[q] += mult; }); }
            else { st.pts = (k + 1) * mult; d.score[s] += st.pts; }
            if (w.length || k === STAGES - 1) { turn.open = norm(J.open); turn.done = true; break; }
            continue;
          }
          if (skipped(r, s)) { turn.cut = true; turn.done = true; break; }
          if (!st.end) { d.phase = 'hint'; return d; }
          d.phase = 'guess';
          for (i = 0; i < n; i++) if (i !== s && !left[i] && st.g[i] === undefined) d.need.push(i);
          return d;
        }
      }
    }
    d.phase = 'end'; d.setter = -1;
    return d;
  }
  // 채점 전에는 제출 순서와 무관하게 본인의 답만 화면에 보인다.
  function answerSeats(st, me) {
    return Object.keys(st.g).map(Number).filter(function (i) {
      return i === me || Array.isArray(st.w);
    }).sort(function (a, b) { return (b === me) - (a === me) || a - b; });
  }
  function missesOf(turn, me) {
    var mine = [], others = [];
    turn.stages.forEach(function (st) {
      if (!Array.isArray(st.w)) return;
      answerSeats(st, me).forEach(function (i) {
        if (st.w.indexOf(i) >= 0) return;
        var list = i === me ? mine : others;
        [st.g[i], st.g2[i]].forEach(function (word) {
          if (word && list.indexOf(word) < 0) list.push(word);
        });
      });
    });
    return { mine: mine, others: others.filter(function (w) { return mine.indexOf(w) < 0; }) };
  }
  /* 등수: 점수가 같으면 같은 등수. out[i] 가 참이면(중간에 나감) 등수에서 빼고 0 */
  function ranks(score, out) {
    out = out || [];
    return score.map(function (v, i) { return out[i] ? 0 : 1 + score.filter(function (x, j) { return !out[j] && x > v; }).length; });
  }

  var rules = { HMAX: HMAX, STAGES: STAGES, CUT: CUT, MAXP: MAXP, PIECES: PIECES, recordHint: recordHint, setData: setData, norm: norm, has: has, score: score, autoHint: autoHint, deal: deal, suggest: suggest, aiPickHint: aiPickHint, aiGuess: aiGuess, newRec: newRec, replay: replay, missesOf: missesOf, answerSeats: answerSeats, ranks: ranks, near: function (w, k) { var o = profile(w).ord, out = [], i, lim = Math.min(k, o.length); for (i = 0; i < lim; i++) out.push(DB.words[o[i]]); return out; }, size: function () { return DB ? DB.n : 0; }, pool: function () { return DB ? DB.pool.slice() : []; } };
  var api = { rules: rules };
  root.SSDWord = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  /* ---------- 화면과 연결 ---------- */
  var A = null, $ = function (id) { return document.getElementById(id); };
  var AWAY_MS = 180000, DIFF = { easy: '쉬움', normal: '보통', hard: '어려움' }, AI_NAMES = ['AI 루나', 'AI 카이', 'AI 노아'];
  var ms = function (key, def) { return typeof window[key] === 'number' ? window[key] : def; };
  var pickMs = function () { return ms('__wdPickMs', 60000); }, hintMs = function () { return ms('__wdHintMs', W.lim * 60000); }, guessMs = function () { return ms('__wdGuessMs', 120000); }, graceMs = function () { return ms('__wdGraceMs', 20000); };
  function fresh() { return { R: null, unsub: null, status: '', role: '', code: '', name: '', pid: '', made: false, rn: '', ph: '', lim: 3, max: 4, solo: '', diff: 'normal', aiT: null, ai: [], epoch: 0, go: -1, ok: [], seats: null, seatsEp: -1, hostPid: '', hostQ: null, rec: newRec(), deal: [], sec: [], hw: {}, cache: {}, seen: {}, lost: {}, left: false, last: '', gKey: '', gAt: 0, pickSel: -1, usePiece: false, draft2: '', arm: null, sig: '', lockCode: '', seenJudge: '', resHold: '' }; }
  var W = fresh(), data = '';     // data: '' | 'loading' | 'ok' | 'fail'
  function on() { return !!A && A.getMode() === 'word'; }
  function loadData() {
    if (data === 'ok' || data === 'loading') return;
    data = 'loading';
    var get = function (u, bin) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return bin ? r.arrayBuffer() : r.text(); }); };
    Promise.all([get('words/semantic-mix-v3.txt'), get('words/semantic-mix-v3.bin', true), get('words/pool.txt')]).then(function (x) {
      setData(x[0], x[1], x[2]); data = 'ok';
      if (!on()) return;
      if (W.solo) soloReady(); else tick();
    }).catch(function () { data = 'fail'; if (on()) render(); });
  }
  var okLim = function (v) { return [3, 4, 5].indexOf(+v) >= 0 ? +v : 3; }, okMax = function (v) { v = +v; return v >= 2 && v <= MAXP && (v | 0) === v ? v : 4; }, okDiff = function (v) { return DIFF[v] ? v : 'normal'; };
  function myAv() { return A && A.myAv ? A.myAv() : (root.SSDUX && root.SSDUX.getAvatar ? root.SSDUX.getAvatar() : 'd01'); }
  function avTag(id, seed, cls) { return A && A.avHtml ? A.avHtml(id, seed, cls) : (root.SSDUX && root.SSDUX.avatarHtml ? root.SSDUX.avatarHtml(id, seed, cls) : ''); }
  function aiAv(seed) { return root.SSDUX && root.SSDUX.aiAvatar ? root.SSDUX.aiAvatar(seed) : 'd19'; }
  function seatList(x) { return Array.isArray(x) ? x.slice(0, MAXP).filter(function (s) { return s && typeof s.p === 'string' && s.p; }).map(function (s) { var o = { p: s.p.slice(0, 16), n: String(s.n || '').slice(0, 8) }; if (typeof s.a === 'string' && s.a) o.a = s.a.slice(0, 6); return o; }) : []; }
  function inGame() { return !!W.seats && W.seatsEp === W.epoch; }
  function bump() { W.rec.v = (W.rec.v || 0) + 1; }
  function peersNow() { return W.R ? W.R.peers().filter(function (p) { var q = p.presence || {}; return !p.sameTab && q.g === 'wd' && q.code === W.code; }).map(function (p) { return p.presence; }) : []; }
  function recOf(pid) { if (pid === W.pid) return W.rec; var c = W.cache[pid]; return c && c.ep === W.epoch ? c.rec : {}; }
  // 네트워크·세션에서 온 기록은 이 모양으로 바꿔 쓴다
  function recIn(r) { var c = clean(r); c.v = +obj(r).v || 0; return c; }
  function lostIn(x) { var o = {}; x = obj(x); Object.keys(x).forEach(function (p) { o[p] = recIn(x[p]); }); return o; }
  function awayFor(pid) { return W.R ? root.SSDRoom.seats.away(W, pid) : 0; }
  // peers() 가 이미 15초를 기다린 뒤에 지우므로 여기서는 조금만 더 본다
  var isAway = function (pid) { return !W.solo && awayFor(pid) > 4000; };

  function view() {
    if (W.solo === 'ai') {
      var seatsS = W.seats || [];
      var recsS = seatsS.map(function (s, i) { return i === 0 ? W.rec : (W.ai[i - 1] ? W.ai[i - 1].rec : newRec()); });
      var leftS = seatsS.map(function () { return false; });
      var dS = replay(seatsS.length, recsS, leftS);
      dS.seats = seatsS; dS.left = leftS; dS.me = 0;
      return dS;
    }
    if (!W.R) return { phase: W.status || 'connecting' };
    if (!inGame()) {
      if (W.role === 'A') return { phase: 'lobby', list: W.ok };
      var h = W.hostQ;
      if (!h) return { phase: 'wait' };
      var ok = seatList(h.ok);
      if (W.role === 'S') return { phase: 'lobby', list: ok };
      var mine = ok.some(function (s) { return s.p === W.pid; });
      if (h.go === h.ep) return { phase: 'full' };
      if (!mine && h.ph && h.ph !== W.ph) return { phase: 'full', pw: true };
      if (!mine) return { phase: ok.length >= okMax(h.max) ? 'full' : 'wait' };
      return { phase: 'lobby', list: ok };
    }
    var seats = W.seats, left = seats.map(function (s) { return !!W.lost[s.p]; });
    var d = replay(seats.length, seats.map(function (s) { return W.lost[s.p] || recOf(s.p); }), left);
    d.seats = seats; d.left = left; d.me = -1;
    seats.forEach(function (s, i) { if (W.role !== 'S' && s.p === W.pid) d.me = i; });
    // 남은 사람이 한 명 이하면 끝낸다(관전 화면도 같다). 모두 빠지면 replay 가 빈 채로 끝까지 가므로 그때도 같은 문구를 쓴다
    var rest = left.filter(function (l) { return !l; }).length;
    if (!rest || (d.phase !== 'end' && rest < 2)) { d.phase = 'end'; d.alone = true; }
    return d;
  }
  function cur(d) { var t = d.turns && d.turns[d.turns.length - 1]; return t ? t.stages[t.stages.length - 1] : null; }

  function push() {
    if (!W.R) return;
    var pr = { g: 'wd', code: W.code, role: 'S' };
    if (W.role !== 'S') {
      pr = { g: 'wd', code: W.code, role: W.role, name: W.name, av: myAv(), pid: W.pid, ph: W.ph || '', left: W.left, ep: W.epoch, rec: W.rec, seats: inGame() ? W.seats : null, lost: inGame() ? W.lost : null, lim: W.lim };
      if (W.role === 'A') { pr.rn = W.rn; pr.max = W.max; pr.ok = W.ok; pr.go = W.go; }
    }
    var js = JSON.stringify(pr);
    if (js !== W.last) { W.last = js; W.R.presence(JSON.parse(js)).catch(function () { W.last = ''; }); }
    if (W.role !== 'S') try { save(JSON.stringify({ code: W.code, role: W.role, made: W.made, rn: W.rn, ph: W.ph, lim: W.lim, max: W.max, name: W.name, pid: W.pid, hostPid: W.hostPid, epoch: W.epoch, go: W.go, ok: W.ok, seats: W.seats, seatsEp: W.seatsEp, rec: W.rec, deal: W.deal, sec: W.sec, hw: W.hw, cache: W.cache, lost: W.lost, seenJudge: W.seenJudge, gKey: W.gKey, gAt: W.gAt })); } catch (e) { /* 저장 못 해도 게임은 된다 */ }
  }
  var saved = '';
  function save(js) { if (js === saved) return; saved = js; sessionStorage.setItem('ssd-wd', js); }
  function restore(s) {
    W.made = !!s.made; W.rn = typeof s.rn === 'string' ? s.rn.slice(0, 14) : ''; W.ph = typeof s.ph === 'string' ? s.ph : '';
    W.lim = okLim(s.lim); W.max = okMax(s.max);
    W.name = typeof s.name === 'string' ? s.name.slice(0, 8) : ''; W.pid = typeof s.pid === 'string' ? s.pid : ''; W.hostPid = typeof s.hostPid === 'string' ? s.hostPid : ''; W.lockCode = s.code;
    W.epoch = +s.epoch || 0; W.go = typeof s.go === 'number' ? s.go : -1; W.ok = seatList(s.ok);
    W.seats = s.seats ? seatList(s.seats) : null; W.seatsEp = typeof s.seatsEp === 'number' ? s.seatsEp : -1;
    var r = obj(s.rec), c = clean(r); W.rec = { v: +r.v || 0, pk: c.pk, h: c.h, g: c.g, g2: c.g2, j: c.j, sk: c.sk };
    W.deal = Array.isArray(s.deal) ? s.deal.map(norm).slice(0, DEAL) : []; W.sec = Array.isArray(s.sec) ? s.sec.map(norm).slice(0, ROUNDS) : []; W.hw = obj(s.hw); W.cache = obj(s.cache); W.lost = lostIn(s.lost);
    W.gKey = typeof s.gKey === 'string' ? s.gKey : ''; W.gAt = +s.gAt || 0;
    var ljR = W.seats ? latestJudge(view()) : null;
    W.seenJudge = typeof s.seenJudge === 'string' ? s.seenJudge : ljR ? ljR.key : ''; W.resHold = '';
  }
  function readSession() { try { return JSON.parse(sessionStorage.getItem('ssd-wd') || 'null'); } catch (e) { return null; } }
  function reset(ep) { W.epoch = ep; W.rec = newRec(); W.seats = null; W.seatsEp = -1; W.deal = []; W.sec = []; W.hw = {}; W.pickSel = -1; W.arm = null; W.lost = {}; W.seenJudge = ''; W.resHold = ''; closePops(); }

  var curLim = function () { var c = W.gKey.charAt(0); return c === 'k' ? pickMs() : c === 'h' ? hintMs() : guessMs(); };
  var elapsed = function () { return W.gAt ? Date.now() - W.gAt : 0; };
  var msLeft = function () { return Math.max(0, curLim() - elapsed()); };
  var leftFrac = function () { return W.gAt ? msLeft() / curLim() : 1; };

  /* 단계가 바뀌었는지 보고 시계를 맞춘다 */
  function sync() {
    var d = view(), k = '';
    if (d.phase === 'connecting' || d.phase === 'wait') return d;
    if (d.phase === 'pick') k = 'k' + W.epoch + '-' + d.round;
    else if (d.phase === 'hint') k = 'h' + W.epoch + '-' + d.round + '-' + d.setter + '-' + d.stage;
    else if (d.phase === 'guess') k = 'g' + W.epoch + '-' + d.round + '-' + d.setter + '-' + d.stage;
    if (k === W.gKey) return d;
    W.gKey = k; W.gAt = k ? Date.now() : 0; W.pickSel = -1; W.usePiece = false; W.draft2 = ''; W.arm = null;
    if (d.me === undefined || d.me < 0) return d;
    A.say('');
    return d;
  }
  function saveSolo() {
    if (W.solo !== 'ai') return;
    try {
      sessionStorage.setItem('ssd-wd-solo', JSON.stringify({ solo: 'ai', max: W.max, diff: W.diff, lim: W.lim, name: W.name, epoch: W.epoch, seats: W.seats, rec: W.rec, deal: W.deal, sec: W.sec, hw: W.hw, ai: W.ai, gKey: W.gKey, gAt: W.gAt }));
    } catch (e) { /* 저장 못 해도 게임은 된다 */ }
  }
  function commit() {
    var d = sync();
    // 모든 공격자가 답을 다 냈으면 출제자 기기가 setInterval을 기다리지 않고 즉시 채점한다(모바일 백그라운드 멈춤 방지)
    if (d.phase === 'guess' && d.setter === d.me && !d.need.length && d.me >= 0) {
      judge(d);
      d = sync();
    }
    push();
    saveSolo();
    render();
    if (W.solo === 'ai') aiSchedule();
  }
  /* 혼자하기 · AI 대전: 사전 로드 완료 시 각자 낱말 5개를 배분하고 시작한다 */
  function soloReady() {
    if (!on() || W.solo !== 'ai' || data !== 'ok') return;
    if (!W.deal.length) {
      var fx = window.__wdDeal;
      W.deal = Array.isArray(fx) && fx.every(has) ? fx.slice(0, DEAL) : deal();
    }
    W.ai.forEach(function (bot) {
      if (!bot.deal.length) bot.deal = deal();
    });
    commit();
  }
  /* AI 봇 자동 진행: 비밀 단어 고르기 · 힌트 제시 · 공격 추리 · 채점 */
  function aiSchedule() {
    if (W.aiT) { clearTimeout(W.aiT); W.aiT = null; }
    if (!on() || W.solo !== 'ai' || data !== 'ok' || W.resHold) return;
    var d = view();
    if (d.phase === 'end') return;
    if (d.phase === 'pick') {
      var changed = false;
      W.ai.forEach(function (bot, idx) {
        var seat = idx + 1;
        if (d.need.indexOf(seat) >= 0 && !bot.rec.pk[d.round]) {
          var avail = bot.deal.filter(function (w) { return !d.round || w !== bot.sec[0]; });
          bot.sec[d.round] = avail[Math.floor(Math.random() * avail.length)] || bot.deal[0];
          bot.rec.pk[d.round] = 1;
          changed = true;
        }
      });
      if (changed) commit();
      return;
    }
    if (d.phase === 'hint' && d.setter > 0) {
      var bot = W.ai[d.setter - 1];
      var key = d.round + '.' + d.stage;
      var H = bot.rec.h[key];
      if (!H || typeof H !== 'object') H = bot.rec.h[key] = { s: [], words: [], end: 0, rv: '', ri: -1 };
      if (!Array.isArray(bot.hw[key])) bot.hw[key] = [];
      if (!Array.isArray(H.words)) H.words = bot.hw[key].slice(0, H.s.length);
      W.aiT = setTimeout(function () {
        W.aiT = null;
        if (!on() || W.solo !== 'ai' || (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused())) return;
        var curD = view();
        if (curD.phase !== 'hint' || curD.setter !== d.setter || curD.stage !== d.stage) return;
        var used = [];
        for (var kk = 0; kk < STAGES; kk++) (bot.hw[d.round + '.' + kk] || []).forEach(function (x) { used.push(x); });
        var w = aiPickHint(bot.sec[d.round], used, W.diff);
        var secret = bot.sec[d.round];
        if (w && recordHint(H, w, score(secret, w), secret)) bot.hw[key].push(w);
        else closeHintStage(H, bestHintIdx(H.s));
        commit();
      }, 1050);
      return;
    }
    if (d.phase === 'guess') {
      // 아직 답을 안 낸 AI 공격자들이 답을 제출한다
      var needBots = d.need.filter(function (s) { return s > 0; });
      if (needBots.length) {
        W.aiT = setTimeout(function () {
          W.aiT = null;
          if (!on() || W.solo !== 'ai' || (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused())) return;
          var curD = view();
          if (curD.phase !== 'guess') return;
          var turn = curD.turns[curD.turns.length - 1];
          var hints = [];
          turn.stages.forEach(function (st) {
            st.words.forEach(function (word, i) { if (word) hints.push({ w: word, s: st.s[i] }); });
          });
          needBots.forEach(function (seat) {
            var bot = W.ai[seat - 1];
            var prevG = [];
            turn.stages.forEach(function (st) { if (st.g[seat]) prevG.push(st.g[seat]); if (st.g2 && st.g2[seat]) prevG.push(st.g2[seat]); });
            var picks = aiGuess(hints, prevG, W.diff);
            var gKey = curD.round + '.' + curD.setter + '.' + curD.stage;
            bot.rec.g[gKey] = picks[0] || '';
            // 2~3차에서 피스가 남아 있으면 일정 확률로 피스(추가 답) 사용
            if (picks[1] && curD.pieces[seat] > 0 && !turn.usedPiece[seat] && curD.stage >= 1 && Math.random() < (W.diff === 'hard' ? 0.55 : 0.35)) {
              bot.rec.g2[gKey] = picks[1];
            }
          });
          commit();
        }, 850);
        return;
      }
      // 모든 답이 모였고 AI가 출제자면 채점한다
      if (!d.need.length && d.setter > 0) {
        W.aiT = setTimeout(function () {
          W.aiT = null;
          if (!on() || W.solo !== 'ai' || (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused())) return;
          var curD = view();
          if (curD.phase !== 'guess' || curD.setter !== d.setter || curD.need.length) return;
          var bot = W.ai[d.setter - 1], st = cur(curD), sec = bot.sec[curD.round], w = [];
          for (var i in st.g) if ((st.g[i] && st.g[i] === sec) || (st.g2 && st.g2[i] && st.g2[i] === sec)) w.push(+i);
          bot.rec.j[curD.round + '.' + curD.stage] = { w: w, open: w.length || curD.stage === STAGES - 1 ? sec : '' };
          commit();
        }, 650);
      }
    }
  }

  function tick() {
    if (!on() || !W.R || W.left) return;
    var ps = peersNow(), host = null, best = null;
    root.SSDRoom.seats.hear(W, ps);
    ps.forEach(function (q) {
      if (q.role === 'S' || typeof q.pid !== 'string' || !q.pid || q.pid === W.pid) return;
      var c = W.cache[q.pid], ep = +q.ep || 0, v = +(q.rec && q.rec.v) || 0;
      if (!c || ep > c.ep || (ep === c.ep && v >= c.v)) W.cache[q.pid] = { ep: ep, v: v, rec: recIn(q.rec), name: String(q.name || '').slice(0, 8), left: !!(q.left || (c && c.left && c.ep === ep)) };
      else if (q.left) c.left = true;
      if (q.role === 'A' && (!W.hostPid || W.hostPid === q.pid) && (!host || ep >= (+host.ep || 0))) host = q;
      if (q.seats && (!best || ep > (+best.ep || 0))) best = q;
    });
    if (W.role === 'A') {
      if (W.go !== W.epoch) {
        // 시작 전: 들어온 사람을 자리에 앉히고, 나갔거나 3분 넘게 안 보이는 사람은 뺀다
        var ok = W.ok.filter(function (s, i) { return i === 0 || !(W.cache[s.p] && W.cache[s.p].left) && awayFor(s.p) < AWAY_MS; });
        ps.forEach(function (q) {
          if (q.role !== 'B' || typeof q.pid !== 'string' || !q.pid || q.left || (W.ph && q.ph !== W.ph)) return;
          var at = -1; ok.forEach(function (s, i) { if (s.p === q.pid) at = i; });
          var qav = typeof q.av === 'string' ? q.av.slice(0, 6) : '';
          if (at >= 0) { ok[at].n = String(q.name || '').slice(0, 8); if (qav) ok[at].a = qav; }
          else if (ok.length < W.max && (+q.ep || 0) <= W.epoch) ok.push({ p: q.pid.slice(0, 16), n: String(q.name || '').slice(0, 8), a: qav });
        });
        if (ok.length && ok[0].p === W.pid) ok[0].a = myAv();
        W.ok = ok;
      }
    } else if (W.role === 'B') {
      if (host) {
        W.hostQ = host; W.hostPid = host.pid;
        if (typeof host.rn === 'string') W.rn = host.rn.slice(0, 14);
        W.lim = okLim(host.lim); W.max = okMax(host.max);
        var hep = +host.ep || 0;
        if (hep > W.epoch) { reset(hep); A.say('새 게임을 준비해요'); }
        if (host.left && !inGame()) { leave().then(function () { A.showList(); A.say('방장이 나가서 방이 사라졌어요', 'bad'); }); return; }
        var hs = seatList(host.seats);
        if (host.go === hep && hep === W.epoch && !inGame() && hs.some(function (s) { return s.p === W.pid; })) { W.seats = hs; W.seatsEp = hep; A.say('시작!'); }
      } else if (W.hostQ && !inGame() && W.cache[W.hostPid] && W.cache[W.hostPid].left) { leave().then(function () { A.showList(); A.say('방장이 나가서 방이 사라졌어요', 'bad'); }); return; }
    } else {
      // 관전: 방장이 보이면 방장을, 안 보이면 판을 올리고 있는 선수를 따른다
      var src = host || best;
      if (src) {
        var ep = +src.ep || 0;
        if (host) { W.hostQ = host; W.hostPid = host.pid; if (typeof host.rn === 'string') W.rn = host.rn.slice(0, 14); }
        if (src.lim) W.lim = okLim(src.lim);   // 옛 버전 손님은 올리지 않는다
        if (ep >= W.epoch) {
          if (ep !== W.epoch) W.lost = {};
          var ss = host ? (host.go === ep ? seatList(host.seats) : null) : seatList(src.seats);
          W.epoch = ep; W.seats = ss && ss.length >= 2 ? ss : null; W.seatsEp = W.seats ? ep : -1;
        }
      }
    }
    if (W.role !== 'S' && inGame()) {
      if (data === '') loadData();
      if (data === 'ok' && !W.deal.length) { var fx = window.__wdDeal; W.deal = Array.isArray(fx) && fx.every(has) ? fx.slice(0, DEAL) : deal(); }
    }
    // 끝난 판은 누가 나가도 그대로 둔다
    if (inGame() && view().phase !== 'end') root.SSDRoom.seats.learn(W, ps, recIn);
    commit();
  }

  /* ---------- 내 차례에 하는 일 ---------- */
  function hOf(key) {
    var H = W.rec.h[key];
    if (!H || typeof H !== 'object') H = W.rec.h[key] = { s: [], words: [], end: 0, rv: '', ri: -1 };
    if (!Array.isArray(W.hw[key])) W.hw[key] = [];
    if (!Array.isArray(H.words)) H.words = W.hw[key].slice(0, H.s.length);
    return H;
  }
  function usedHints(r) { var u = []; for (var k = 0; k < STAGES; k++) (W.hw[r + '.' + k] || []).forEach(function (w) { u.push(w); }); return u; }
  function addHint(d, word) {
    var key = d.round + '.' + d.stage, H = hOf(key), secret = W.sec[d.round], sc = score(secret, word);
    if (recordHint(H, word, sc, secret)) { W.hw[key].push(word); bump(); }
    return sc;
  }
  /* 시간이 끝나면 이미 공개한 힌트 중 최고점을 강조한다. 하나도 없으면 컴퓨터가 하나 낸다. */
  function endHints(d) {
    var key = d.round + '.' + d.stage, H = hOf(key), secret = W.sec[d.round];
    if (H.end) return;
    if (!H.s.length && data === 'ok') {
      var a = autoHint(secret, usedHints(d.round));
      if (a && recordHint(H, a, score(secret, a), secret)) W.hw[key].push(a);
    }
    if (!H.end) closeHintStage(H, bestHintIdx(H.s));
    bump();
  }
  function judge(d) {
    var st = cur(d), sec = W.sec[d.round], w = [];
    for (var i in st.g) if ((st.g[i] && st.g[i] === sec) || (st.g2 && st.g2[i] && st.g2[i] === sec)) w.push(+i);
    W.rec.j[d.round + '.' + d.stage] = { w: w, open: w.length || d.stage === STAGES - 1 ? sec : '' }; bump();
  }
  function pickWord(d, i) {
    var w = W.deal[i];
    if (!w || (d.round && w === W.sec[0])) return false;
    W.sec[d.round] = w; W.rec.pk[d.round] = 1; bump(); return true;
  }

  setInterval(function () {
    if (!on() || W.left) return;
    if (root.SSDUX && root.SSDUX.isPaused && root.SSDUX.isPaused()) return;
    if (W.R) root.SSDRoom.seats.hear(W, peersNow());
    if (W.R && W.role === 'B' && !inGame()) {
      // 방장이 나갔거나 3분 넘게 안 보이면 방이 없어진 것이다
      var bye = !W.hostPid ? (W.R.clock() > AWAY_MS ? '방을 찾지 못했어요. 방장이 나갔을 수 있어요' : '')
        : awayFor(W.hostPid) > AWAY_MS ? '방장이 나가서 방이 사라졌어요' : '';
      if (bye) { leave().then(function () { A.showList(); A.say(bye, 'bad'); }); return; }
    }
    // 끊긴 사람은 단계 시간으로 넘기지만, 나 말고 모두 3분 넘게 소식이 없으면 거기서 끝낸다
    if (W.R && W.role !== 'S' && inGame() && view().phase !== 'end' && W.seats.every(function (s) { return s.p === W.pid || W.lost[s.p] || awayFor(s.p) > AWAY_MS; })
      && root.SSDRoom.seats.expire(W, AWAY_MS, recOf)) { commit(); return; }
    A.setGauge('wdGauge', leftFrac(), msLeft());
    if (W.role === 'S' || (!W.R && !W.solo) || (!W.solo && !inGame()) || !W.gAt) return;
    if (!W.solo && W.role === 'A' && W.go !== W.epoch) return;
    var d = view(), me = d.me, t = elapsed(), key, i;
    if (me < 0 || d.phase === 'end') return;
    if (d.phase === 'pick') {
      if (d.need.indexOf(me) >= 0) {
        if (t >= pickMs() && W.deal.length) { for (i = 0; i < W.deal.length; i++) if (pickWord(d, i)) break; commit(); A.say('시간이 끝나 컴퓨터가 비밀 단어를 골랐어요'); }
        return;
      }
      // 낱말을 안 정하고 사라진 사람은 이번 라운드 출제를 건너뛴다
      if (late(t > pickMs() + graceMs())) { d.need.forEach(function (s) { W.rec.sk[d.round + '.' + s] = 1; }); bump(); commit(); }
      return;
    }
    key = d.round + '.' + d.setter;
    if (d.phase === 'hint') {
      if (d.setter === me) { if (t >= hintMs()) { endHints(d); commit(); A.say('힌트 시간이 끝났어요'); } return; }
      if (late(t > hintMs() + graceMs())) { W.rec.sk[key] = 1; bump(); commit(); }
      return;
    }
    if (d.setter === me) {
      // 채점: 모두 답을 냈거나, 시간이 끝났을 때
      if (!d.need.length || late(t > guessMs() + 5000)) { judge(d); commit(); }
      return;
    }
    if (d.need.indexOf(me) >= 0) { if (t >= guessMs()) { W.rec.g[key + '.' + d.stage] = ''; bump(); commit(); A.say('시간이 끝나 이번 답은 넘어갔어요'); } return; }
    if (late(t > guessMs() + 5000 + graceMs())) { W.rec.sk[key] = 1; bump(); commit(); }
  }, 250);
  /* 남이 늦는다고 보고 넘기거나 채점하기 전에, 같은 단계에서 6초 더 지켜본다. 방 시계로 재므로
     막 깨어난 기기는 그사이 온 소식을 먼저 받고, 끊긴 기기는 혼자서 판을 넘기지 않는다 */
  function late(cond) {
    if (!cond) { W.arm = null; return false; }
    var now = W.R ? W.R.clock() : Date.now();
    if (!W.arm || W.arm.k !== W.gKey) { W.arm = { k: W.gKey, at: now }; return false; }
    return now - W.arm.at >= Math.min(6000, graceMs());
  }

  async function start(role, code, opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (W.R || W.status || W.solo) await leave();
    if (opt.restore) restore(opt.restore);
    else { W.made = !!opt.made; W.rn = opt.rn || ''; W.ph = opt.ph || ''; if (opt.made) { W.lim = okLim(opt.lim); W.max = okMax(opt.max); } }
    A.setMode('word'); W.role = role; W.code = code;
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link'); b.add('word'); b.toggle('watch', role === 'S');
    if (W.lockCode !== code) { W.hostPid = ''; W.lockCode = code; }
    if (!W.pid) W.pid = A.newCode() + A.newCode() + A.newCode();
    if (!W.name) W.name = A.myName();
    if (role === 'A' && !W.ok.length) W.ok = [{ p: W.pid, n: W.name, a: myAv() }];
    if (!(role === 'A' && W.made)) try { history.replaceState(null, '', '#' + (role === 'S' ? 'm-' : 'n-') + code); } catch (e) { /* 주소를 못 바꿔도 된다 */ }
    W.R = null; W.status = 'connecting';
    render();
    var room = await A.getRoom(), R = null;
    if (!room) { W.status = 'noroom'; render(); return; }
    try { R = await room.join('ssd-' + code); } catch (e) { W.status = 'noroom'; render(); return; }
    if (!on() || W.code !== code || W.status !== 'connecting') { try { R.leave(); } catch (e) { /* 그새 나갔다 */ } return; }
    W.R = R; W.status = ''; W.last = '';
    W.unsub = R.onPeers(tick);
    if (role !== 'S') loadData();
    push(); tick();
  }
  async function startSolo(opt) {
    opt = opt || {};
    await A.leaveOthers();
    if (W.R || W.status || W.solo) await leave();
    W.solo = 'ai'; W.role = 'A'; W.name = A.myName() || '나';
    W.lim = okLim(opt.lim);
    var n = Math.max(2, Math.min(4, +opt.max || 3));
    W.max = n; W.diff = okDiff(opt.diff);
    W.seats = [{ p: 'me', n: W.name, a: myAv() }];
    W.ai = [];
    for (var i = 0; i < n - 1; i++) {
      var bn = AI_NAMES[i] || ('AI ' + (i + 1));
      W.seats.push({ p: 'ai' + i, n: bn, a: aiAv(bn) });
      W.ai.push({ rec: newRec(), deal: [], sec: [], hw: {} });
    }
    W.seatsEp = W.epoch; W.go = W.epoch;
    A.setMode('word');
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link', 'watch'); b.add('word');
    if (data !== 'ok') { loadData(); render(); }
    else soloReady();
  }
  async function leave() {
    if (A && A.showResult) A.showResult(null);
    closePops();
    if (W.aiT) { clearTimeout(W.aiT); W.aiT = null; }
    if (W.R && W.role !== 'S') { W.left = true; push(); await new Promise(function (r) { setTimeout(r, 300); }); }
    try { if (W.unsub) W.unsub(); } catch (e) { /* 이미 끊김 */ }
    try { if (W.R) await W.R.leave(); } catch (e) { /* 이미 끊김 */ }
    W = fresh(); saved = '';
    document.body.classList.remove('watch', 'word');
    try { sessionStorage.removeItem('ssd-wd'); sessionStorage.removeItem('ssd-wd-solo'); } catch (e) { /* 없음 */ }
    if (/^#[nm]-/.test(location.hash || '')) try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
  }
  function joinUrl() { return location.href.split('#')[0] + '#n-' + W.code + (W.ph ? '-' + W.ph : ''); }

  /* ---------- 그리기 ---------- */
  function put(id, html) { var el = $(id); if (el && el.__h !== html) { el.innerHTML = html; el.__h = html; } }
  function frame(who, board, ctrl, info, sig, topG) {
    // 같은 화면이면 다시 그리지 않는다(글자를 적는 중인 입력 칸이 지워지지 않게)
    if (W.sig === sig && $('board') && $('board').__wd === sig) {
      A.sync();
      if (A.setTopGauge) A.setTopGauge(topG || null);
      return false;
    }
    A.paint(who, board, ctrl, info, false, {}, topG || null);
    W.sig = sig; $('board').__wd = sig; $('who').__h = who; $('ctrl').__h = ctrl;
    return true;
  }
  function heatOf(v) {
    if (v >= CUT) return { cls: 'hot', label: '95% 이상', emoji: '🚨' };
    if (v >= 70) return { cls: 'high', label: '매우 가까움', emoji: '🔥' };
    if (v >= 45) return { cls: 'warm', label: '적당함', emoji: '🌤️' };
    return { cls: 'cool', label: '멀어요', emoji: '❄️' };
  }
  function bestHintIdx(scores) {
    var at = -1;
    for (var i = 0; i < scores.length; i++) if (at < 0 || scores[i] > scores[at]) at = i;
    return at;
  }
  var badge = function (v, word, cls) {
    var ht = heatOf(v), w = Math.max(4, Math.min(100, v));
    return '<span class="wdh ' + ht.cls + (cls || '') + '" data-s="' + v + '">'
      + '<span class="wdht">' + (word ? '<b>' + word + '</b>' : '<b class="q">?</b>') + '<i>' + v + '</i></span>'
      + '<span class="wdhb"><i style="width:' + w + '%"></i></span></span>';
  };
  function closePops() {
    if (typeof document === 'undefined') return;
    var r = $('wdResPop'); if (r) r.hidden = true;
  }
  function latestJudge(d) {
    if (!d || !d.turns || !d.turns.length) return null;
    var turn = d.turns[d.turns.length - 1];
    if (turn && !turn.done) {
      for (var k = turn.stages.length - 1; k >= 0; k--) {
        if (turn.stages[k].w) return { key: W.epoch + ':' + turn.r + '.' + turn.s + '.' + k, t: turn, k: k, st: turn.stages[k] };
      }
    }
    for (var ti = d.turns.length - 1; ti >= 0; ti--) {
      var pt = d.turns[ti];
      if (!pt.done) continue;
      if (pt.cut) return { key: W.epoch + ':' + pt.r + '.' + pt.s + '.cut', t: pt, cut: true };
      for (var pk = pt.stages.length - 1; pk >= 0; pk--) {
        if (pt.stages[pk].w) return { key: W.epoch + ':' + pt.r + '.' + pt.s + '.' + pk, t: pt, k: pk, st: pt.stages[pk] };
      }
    }
    return null;
  }
  function syncResPop(d, e) {
    if (typeof document === 'undefined' || !document.createElement || !document.body || !document.body.appendChild) return;
    var el = $('wdResPop');
    if (!d || !d.seats || d.phase === 'end' || W.role === 'S') {
      W.resHold = '';
      if (el) el.hidden = true;
      return;
    }
    var found = latestJudge(d);
    if (!found) {
      W.resHold = '';
      if (el) el.hidden = true;
      return;
    }
    if (found.key !== W.seenJudge) {
      W.seenJudge = found.key;
      W.resHold = found.key;
      if (W.solo === 'ai') W.gAt = 0;
      else push();   // 본 팝업을 세션에 남겨 새로고침해도 다시 뜨지 않게 한다
      if (root.SSDUX && root.SSDUX.sfx) root.SSDUX.sfx(!found.cut && found.st && found.st.w.indexOf(d.me) >= 0 ? 'win' : 'turn');
    }
    if (W.resHold !== found.key) {
      if (el) el.hidden = true;
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'wdResPop';
      el.className = 'pop';
      document.body.appendChild(el);
    }
    var nm = function (i) { return e(d.seats[i].n); };
    var bodyHtml = '';
    if (found.cut) {
      bodyHtml = '<div class="wdpop-ico">⏭️</div><p class="rttl">출제 넘어감</p>'
        + '<p class="wdpop-sub">' + nm(found.t.s) + ' 님이 자리에 없어 다음 차례로 넘어갔어요.</p>';
    } else {
      var st = found.st, hit = st.w.length > 0, doneTurn = !!found.t.done;
      var openW = found.t.open || '';
      var ico = hit ? '🎉' : doneTurn ? '🏆' : '🛡️';
      var ttl = hit ? '정답이 나왔어요!' : doneTurn ? '3차 완전 방어!' : ((found.k + 1) + '차 방어 성공!');
      var desc = hit
        ? '<b>' + st.w.map(nm).join(', ') + '</b> 님 정답 (+' + st.pts + '점)'
        : '출제자 <b>' + nm(found.t.s) + '</b> 님 방어 성공 (+' + st.pts + '점)';
      var ans = [];
      answerSeats(st, d.me).forEach(function (i) {
        var s = d.seats[i];
        var g = st.g[i], g2 = st.g2 && st.g2[i], ok = st.w.indexOf(i) >= 0;
        if (g === undefined) return;
        var txt = g ? (e(g) + (g2 ? ' / ' + e(g2) : '')) : '미제출';
        ans.push('<span class="wdla' + (ok ? ' ok' : '') + '">' + e(s.n) + ': <b>' + txt + '</b> ' + (ok ? '○' : '✕') + '</span>');
      });
      var nextTxt = d.phase === 'pick' ? '이제 2라운드 비밀 단어를 고릅니다 (점수 2배!)'
        : doneTurn ? ('다음 출제자: ' + (d.setter >= 0 ? nm(d.setter) + ' 님' : ''))
        : ('이어서 ' + (found.k + 2) + '차 힌트로 진행합니다.');
      var r1Box = '';
      if (d.phase === 'pick' && d.round === 1 && d.score) {
        var r1Rk = ranks(d.score, d.left), r1Top = [];
        r1Rk.forEach(function (rkV, idx) { if (rkV === 1) r1Top.push(nm(idx)); });
        var r1Max = d.score[r1Rk.indexOf(1)];
        var r1Row = d.seats.map(function (s, idx) {
          return '<span class="wdla' + (r1Rk[idx] === 1 ? ' ok' : '') + '">' + e(s.n) + ' <b>' + d.score[idx] + '점</b></span>';
        }).join('');
        r1Box = '<div class="wdpop-r1"><b>🏆 1라운드 종료 · ' + (r1Top.length > 1 ? (r1Top.join(', ') + ' 님 공동 1위') : (r1Top.join(', ') + ' 님 1위')) + ' (' + r1Max + '점)</b><div class="wdlas center">' + r1Row + '</div></div>';
      }
      bodyHtml = '<div class="wdpop-ico">' + ico + '</div>'
        + '<span class="wdpop-meta">' + (found.t.r + 1) + '라운드 · ' + nm(found.t.s) + ' 님 ' + (found.k + 1) + '차 채점</span>'
        + '<p class="rttl">' + ttl + '</p>'
        + '<p class="wdpop-sub">' + desc + '</p>'
        + (openW ? '<div class="wdpop-sec">비밀 단어 <b>' + e(openW) + '</b></div>' : '')
        + (ans.length ? '<div class="wdlas center">' + ans.join('') + '</div>' : '')
        + r1Box
        + '<small>' + nextTxt + '</small>';
    }
    var okLbl = d.phase === 'pick' ? '확인 · 2라운드 시작 →' : '확인 · 계속하기';
    var html = '<div class="popin wdpop-card" role="dialog" aria-modal="true" aria-label="채점 결과">'
      + bodyHtml
      + '<div class="popacts"><button type="button" class="go" data-wd="resok">' + okLbl + '</button></div></div>';
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
    el.hidden = false;
  }
  function cluesBoardHtml(d, turn, e) {
    var rows = [];
    for (var k = 0; k < turn.stages.length; k++) {
      var st = turn.stages[k];
      st.words.forEach(function (word, i) {
        if (!word) return;
        var v = st.s[i], ht = heatOf(v), w = Math.max(4, Math.min(100, v)), key = st.end && i === st.ri;
        rows.push('<div class="wdclue ' + ht.cls + (key ? ' key' : '') + '">'
          + '<span class="wdc-k">' + (k + 1) + '차' + (key ? (v >= CUT ? ' · 95% 도달' : ' · 최고점') : '') + '</span>'
          + '<b class="wdc-w">' + e(word) + '</b>'
          + '<div class="wdc-bar"><span class="wdbar"><i style="width:' + w + '%"></i></span>'
          + '<small>' + ht.emoji + ' ' + ht.label + '</small></div>'
          + '<strong class="wdc-s">' + v + '<em>점</em></strong></div>');
      });
    }
    var misses = missesOf(turn, d.me);
    function row(label, words) {
      if (!words.length) return '';
      return '<div class="wdmisses"><span>' + label + '</span>' + words.map(function (word) {
        return '<em>' + e(word) + '</em>';
      }).join('') + '</div>';
    }
    var missHtml = row('내 오답', misses.mine) + row(d.me < 0 || d.me === turn.s ? '나온 오답' : '상대 오답', misses.others);
    return rows.length || missHtml ? '<div class="wdclues"><b>공개 힌트</b>' + rows.join('') + missHtml + '</div>' : '';
  }
  function stageHtml(d, turn, k, e) {
    var st = turn.stages[k], mine = turn.s === d.me, words = mine ? W.hw[turn.r + '.' + k] || [] : [];
    var h = '<div class="wdst' + (!st.w ? ' cur' : ' done') + '" data-k="' + k + '"><em>' + (k + 1) + '차</em><div class="wdhs">';
    st.s.forEach(function (v, i) {
      var open = st.end && i === st.ri;
      h += badge(v, e(st.words[i] || (mine ? words[i] : '') || ''), open ? ' open' : '');
    });
    if (!st.s.length) h += '<small>' + (st.end ? '힌트 없음' : '힌트 입력 대기 중…') + '</small>';
    h += '</div>';
    var gs = [];
    answerSeats(st, d.me).forEach(function (i) {
      var g = st.g[i], g2 = st.g2[i], hit = st.w && st.w.indexOf(i) >= 0;
      var ans = g ? '<b>' + e(g) + '</b>' + (g2 ? ' / <b>' + e(g2) + '</b> <small>◆피스</small>' : '') : '<small>미제출</small>';
      gs.push('<span class="wdg' + (st.w ? (hit ? ' hit' : ' miss') : '') + '">' + e(d.seats[i].n) + ' ' + ans + (st.w ? (hit ? ' ○' : ' ✕') : '') + '</span>');
    });
    if (gs.length) h += '<div class="wdgs">' + gs.join('') + '</div>';
    if (st.w) h += '<p class="wdres">' + (st.w.length ? st.w.map(function (i) { return e(d.seats[i].n); }).join(', ') + ' 님 정답 (+' + st.pts + '점)' : '방어 성공 · ' + e(d.seats[turn.s].n) + ' 님 +' + st.pts + '점') + '</p>';
    return h + '</div>';
  }
  function liveHtml(d, turn, st, e) {
    var h = cluesBoardHtml(d, turn, e);
    if (d.phase === 'guess' && st.g[d.me]) {
      h += '<p class="wdsec">내 답 <b>' + e(st.g[d.me]) + (st.g2[d.me] ? ' / ' + e(st.g2[d.me]) : '') + '</b></p>';
    }
    return h;
  }
  function turnHtml(d, turn, e) {
    var h = '<div class="wdt" data-r="' + turn.r + '" data-s="' + turn.s + '"><h3>' + (turn.r + 1) + 'R · ' + e(d.seats[turn.s].n) + ' 님 출제' + (turn.r ? ' <small>×2</small>' : '') + '</h3>';
    if (turn.s === d.me) h += '<p class="wdsec">비밀 단어 <b>' + e(W.sec[turn.r] || '') + '</b></p>';
    else if (turn.open) h += '<p class="wdsec">정답 <b>' + e(turn.open) + '</b></p>';
    else if (turn.cut) h += '<p class="wdsec">출제자 부재로 넘어감</p>';
    for (var k = 0; k < turn.stages.length; k++) h += stageHtml(d, turn, k, e);
    return h + '</div>';
  }
  function render() {
    if (!on()) return;
    var d = view(), e = A.esc, S = W.role === 'S', me = d.me, who = '', ctrl = '', board = '';
    var info = W.solo === 'ai' ? ('히든워드 AI 대전 (' + DIFF[W.diff] + ') · ' + W.max + '인') : (S ? '관전 화면' : '히든워드') + ' · ' + (W.rn || '방 ' + W.code) + (S ? '' : ' · ' + W.name);
    var back = S ? '<button type="button" class="ghost" data-act="home">게임하러 가기</button>' : '';
    var copy = W.role === 'A' ? '<button type="button" class="ghost" data-wd="copy">초대 링크 보내기</button>' : '';
    if (d.phase === 'noroom') board = '<div class="curtain"><p>지금은 연결할 수 없어요</p><small>인터넷 연결을 확인하고 처음으로 돌아가 다시 시도해 주세요.</small></div>';
    else if (d.phase === 'full') board = '<div class="curtain"><p>' + (d.pw ? '비밀번호가 필요한 방이에요</p><small>목록에서 이 방을 고르면 비밀번호를 넣을 수 있어요. 구경은 비밀번호 없이 할 수 있어요.' : '이 방은 지금 들어갈 수 없어요</p><small>자리가 다 찼거나 게임이 이미 시작됐어요. 관전 화면으로 구경할 수 있어요') + '</small><button type="button" class="go" data-wd="towatch">관전 화면 보기</button><button type="button" class="ghost" data-wd="tolist">목록으로</button></div>';
    else if (d.phase === 'wait' && W.role === 'B') board = '<div class="curtain"><p>방장을 기다리는 중…</p><small>방장이 다른 앱을 보고 있으면 조금 걸려요. 3분 동안 소식이 없으면 목록으로 돌아가요.</small><button type="button" class="ghost" data-wd="tolist">목록으로</button></div>';
    else if (d.phase === 'connecting' || d.phase === 'wait') board = '<div class="curtain"><p>' + (S ? '방 ' + e(W.code) + ' 관전 준비 중' : '방 ' + e(W.code) + '에 들어가는 중') + '</p><small>' + (W.R ? (S ? '선수들이 들어오면 여기에 보여요' : '잠시만 기다려 주세요') : '연결 중…') + '</small></div>';
    else if (d.phase === 'lobby') {
      var hostPid = W.role === 'A' ? W.pid : W.hostPid, n = d.list.length;
      var pl = d.list.map(function (s) { return '<span class="pn' + (s.p === W.pid && !S ? ' me' : '') + '">' + avTag(s.a, s.n, 'sm') + e(s.n) + (s.p === hostPid ? ' (방장)' : '') + '</span>'; }).join('');
      board = '<div class="curtain"><p class="invite">' + (W.role === 'A' ? '히든워드 방을 만들었어요' : '히든워드 방') + '</p><div class="code" data-code="' + e(W.code) + '">' + e(W.rn || W.code) + '</div><div class="pl" id="wdPl">' + pl + '</div>'
        + '<small>' + n + '/' + W.max + '명 · 힌트 시간 ' + W.lim + '분 · ' + (W.role === 'A' ? (n >= 2 ? '시작을 누르면 모두 함께 시작해요.' : (W.ph ? '비밀번호 방 · ' : '') + '대기방 목록에 올라갔어요. 한 명 더 들어오면 시작할 수 있어요.') : '방장이 시작을 누르면 시작해요.') + '</small>'
        + (W.role === 'A' ? '<button type="button" class="go" data-wd="go"' + (n >= 2 ? '' : ' disabled') + '>시작</button>' : '') + copy + '<small class="wdsrc">채점: BGE-M3 (MIT) · fastText (CC BY-SA 3.0) · ConceptNet Numberbatch (CC BY-SA 4.0) · 사전: open-korean-text · mecab-ko-dic (Apache 2.0) · 국립국어원 한국어기초사전 (CC BY-SA 2.0 KR)</small></div>';
    }
    if (board) { frame('', board, back, info, 'c|' + board + back + info, null); return; }

    // 게임 화면: 단계바 · 점수판(상태 포함) · 역할 안내 · 조작 · 단서 보드 · 지난 기록
    var seats = d.seats, nm = function (i) { return e(seats[i].n); }, rk = ranks(d.score, d.left);
    var sc = seats.map(function (s, i) {
      var stTag = '';
      if (d.phase === 'pick') stTag = d.need.indexOf(i) >= 0 ? '<em class="wdst-tag wait">고르는 중</em>' : '<em class="wdst-tag ok">완료 ✓</em>';
      else if (d.phase === 'hint') stTag = i === d.setter ? '<em class="wdst-tag set">출제</em>' : '';
      else if (d.phase === 'guess') stTag = i === d.setter ? '<em class="wdst-tag set">출제</em>' : (d.need.indexOf(i) >= 0 ? '<em class="wdst-tag wait">추리 중</em>' : '<em class="wdst-tag ok">제출 ✓</em>');
      return '<span class="wdp' + (i === me ? ' me' : '') + (i === d.setter && d.phase !== 'end' ? ' set' : '') + (d.left[i] ? ' left' : isAway(s.p) ? ' away' : '') + '" data-i="' + i + '">'
        + (d.phase === 'end' && rk[i] ? '<i>' + rk[i] + '등</i>' : '') + avTag(s.a, s.n, 'xs') + nm(i) + ' <b>' + d.score[i] + '</b><em class="wdpc" title="남은 피스(답 2개권)">◆' + (d.pieces ? d.pieces[i] : 0) + '</em>'
        + stTag + (d.left[i] ? ' <small>나감</small>' : isAway(s.p) ? ' <small>끊김</small>' : '') + '</span>';
    }).join('');
    var topG = null, sub = (d.round + 1) + '라운드' + (d.round ? ' (점수 2배)' : ''), turn = d.turns[d.turns.length - 1], st = cur(d), form = '', endBar = '', live = '';
    var secret = !S && (d.phase === 'pick' || d.setter === me) && W.sec[d.round]
      ? '<p class="wdsec">내 비밀 단어 <b>' + e(W.sec[d.round]) + '</b></p>' : '';
    if (data === 'fail' && !S) form = '<p class="wdnote bad">낱말 사전과 채점 자료를 불러오지 못했어요. 인터넷을 확인해 주세요.</p><button type="button" class="go sm" data-wd="reload">채점 자료 다시 불러오기</button>';
    if (!S && d.left[me]) form = '<p class="wdnote bad">연결이 3분 넘게 끊겨 이번 판에서는 빠졌어요. 남은 판은 구경할 수 있어요.</p>';
    if (d.phase === 'pick') {
      var needMe = d.need.indexOf(me) >= 0;
      who = (needMe ? '비밀 단어 고르기' : S ? '낱말 선택 중' : '다른 사람 선택 대기 중') + '<small>' + sub + '</small>';
      topG = { id: 'wdGauge', clock: W.gKey||null, f: leftFrac(), ms: msLeft(), label: '낱말 선택 남은 시간' };
      if (needMe && !form) {
        if (!W.deal.length) form = '<p class="wdnote">낱말 사전을 불러오는 중…</p>';
        else {
          var selW = W.pickSel >= 0 ? W.deal[W.pickSel] : '';
          form = '<div class="wdpick" id="wdPick">' + W.deal.map(function (w, i) { var used = d.round && w === W.sec[0]; return '<button type="button" class="chip wdcard' + (i === W.pickSel ? ' on' : '') + '" style="--wi:' + i + '" data-wd="pick" data-i="' + i + '"' + (used ? ' disabled' : '') + '>' + e(w) + '</button>'; }).join('') + '</div><button type="button" class="go" data-wd="pickok"' + (W.pickSel >= 0 ? '' : ' disabled') + '>' + (selW ? '\'' + e(selW) + '\' 선택 확정' : '선택 확정') + '</button>';
        }
      }
      live = '';
    } else if (d.phase === 'hint' || d.phase === 'guess') {
      var setMe = d.setter === me, stg = (d.stage + 1) + '차/3';
      sub += ' · ' + stg + ' · ' + (S ? '관전' : setMe ? '내 역할: 출제자' : '내 역할: 맞히는 사람');
      if (d.phase === 'hint') {
        who = (setMe ? '힌트 입력 (' + st.s.length + '/' + HMAX + ')' : nm(d.setter) + ' 님이 힌트 선택 중') + '<small>' + sub + '</small>';
        topG = { id: 'wdGauge', clock: W.gKey||null, f: leftFrac(), ms: msLeft(), label: '힌트 남은 시간' };
        if (setMe && !form) {
          form = data !== 'ok' ? '<p class="wdnote">낱말 사전을 불러오는 중…</p>'
            : '<div class="wdform"><input id="wdIn" class="namein" data-wdin="hint" maxlength="8" placeholder="한글 명사 힌트 입력 (예: 과일)" autocomplete="off" autocapitalize="off" enterkeyhint="send"><button type="button" class="go" data-wd="hint">추가</button></div><div class="wdsug" id="wdSug"></div>';
          if (data === 'ok') endBar = '<p class="wdnote">낸 힌트는 바로 공개돼요. 95% 도달, 10개 제출, 시간 종료 중 하나가 되면 추리로 넘어가요.</p>';
        }
      } else {
        var needG = d.need.indexOf(me) >= 0;
        var canPiece = needG && d.pieces && d.pieces[me] > 0 && turn && !turn.usedPiece[me];
        who = (setMe ? '상대가 정답 추리 중' : needG ? nm(d.setter) + ' 님의 단어 맞히기' : S ? '정답 추리 중' : '정답 제출 완료') + '<small>' + sub + '</small>';
        topG = { id: 'wdGauge', clock: W.gKey||null, f: leftFrac(), ms: msLeft(), label: '추리 남은 시간' };
        if (needG && !form) {
          form = '<div class="wdform"><input id="wdIn" class="namein" data-wdin="guess" maxlength="8" placeholder="정답 입력" autocomplete="off" autocapitalize="off" enterkeyhint="send">'
            + (canPiece && W.usePiece ? '<input id="wdIn2" class="namein" data-wdin="guess" maxlength="8" placeholder="두 번째 답 (피스 1개)" autocomplete="off" autocapitalize="off" enterkeyhint="send">' : '')
            + '<button type="button" class="go" data-wd="guess">답 제출</button></div>'
            + (canPiece ? '<button type="button" class="chip' + (W.usePiece ? ' on' : '') + '" data-wd="piece">◆ 답 2개 쓰기 (피스 1개 · 남은 ' + d.pieces[me] + '개)</button>' : '');
        }
      }
      live = liveHtml(d, turn, st, e);
      if (!live) live = '<div class="wdclues"><b>공개 힌트</b><small>아직 제출된 힌트가 없어요.</small></div>';
    } else {
      var top = []; rk.forEach(function (r, i) { if (r === 1) top.push(nm(i)); });
      who = (d.alone ? (!S && d.left[me] ? '게임 끝 (연결이 끊겨 빠졌어요)' : '게임 끝 (다른 사람이 모두 나감)') : '게임 끝 · ' + top.join(', ') + ' 님 1등') + '<small>' + seats.map(function (s, i) { return nm(i) + ' ' + d.score[i] + '점'; }).join(' · ') + '</small>';
      if (W.role === 'A') ctrl = '<button type="button" class="go" data-wd="new">새 게임</button>';
      if (!S) ctrl += '<button type="button" class="ghost" data-wd="respop">결과 보기</button><button type="button" class="ghost" data-wd="tolist">목록으로</button>';
    }
    var pastTurns = d.turns.filter(function (t) { return t.done; }).reverse();
    var past = pastTurns.map(function (t) { return turnHtml(d, t, e); }).join('');
    var log = past ? '<details class="wdhist"' + (d.phase === 'end' ? ' open' : '') + '><summary>📜 지난 출제 기록 (' + pastTurns.length + '건)</summary>' + past + '</details>' : '';
    if (!S && !W.solo && d.phase !== 'end') ctrl += copy;
    if (W.solo === 'ai' && d.phase !== 'end') ctrl += '<button type="button" class="ghost" data-wd="tolist">그만하기</button>';
    ctrl += back;
    var fresh1 = frame(who, '<div class="wdsc" id="wdSc"></div><div class="wdlayout" id="wdLayout"><div class="wdleft"><div id="wdSecret"></div><div id="wdForm"></div><div id="wdEndBar"></div></div><div class="wdright"><div id="wdLive"></div><div id="wdLog"></div></div></div>', ctrl, info, 'g', topG);
    if (!fresh1) { put('who', who); put('ctrl', ctrl); if ($('info').textContent !== info) $('info').textContent = info; }
    var lay = $('wdLayout');
    if (lay && lay.classList) {
      lay.classList.toggle('single', !(form || secret || endBar) || !(live || log));
      lay.classList.toggle('ph-guess', d.phase === 'guess' && d.setter !== me);
    }
    put('wdSc', sc); put('wdSecret', secret); put('wdEndBar', endBar); put('wdLive', live);
    var had = $('wdForm').__h; put('wdForm', form); put('wdLog', log);
    if (had !== form) { var inp = $('wdIn'); if (inp) try { inp.focus({ preventScroll: true }); } catch (x) { /* 못 잡아도 된다 */ } }
    A.setGauge('wdGauge', leftFrac(), msLeft());
    syncResPop(d, e);
    if (root.SSDUX && !S) {
      var myTurnWd = (d.phase === 'pick' && d.need.indexOf(me) >= 0) || (d.phase === 'hint' && d.setter === me) || (d.phase === 'guess' && d.need.indexOf(me) >= 0);
      root.SSDUX.setTurnAlert(myTurnWd, '히든워드 · 내 차례!', !W.solo && myTurnWd ? ('wd:' + W.code + ':' + W.gKey) : '');
    }
    if (A.showResult) {
      if (!S && d.phase === 'end') {
        var topRaw = []; rk.forEach(function (r, i) { if (r === 1) topRaw.push(seats[i].n); });
        var ord = seats.map(function (s, i) { return { i: i, n: s.n, sc: d.score[i], rk: rk[i] }; }).sort(function (a, b) { return (a.rk || 99) - (b.rk || 99) || a.i - b.i; });
        var listHtml = '<ol>' + ord.map(function (x) { return '<li class="' + (x.i === me ? 'me' : '') + '"><b>' + (x.rk ? x.rk + '위' : '-') + '</b><span>' + e(x.n) + '</span><em>' + (x.rk ? x.sc + '점' : '나감') + '</em></li>'; }).join('') + '</ol>';
        var wActs = [];
        if (W.role === 'A') wActs.push({ label: '다음 게임 진행', cls: 'go', onClick: function () { act('new'); } });
        wActs.push({ label: '레벨 · 옵션 변경', cls: 'new', onClick: function () { if (A.openMake) A.openMake({ kind: 'word', wdMode: W.solo === 'ai' ? 'ai' : 'online', diff: W.diff, max: W.max, lim: W.lim }); } });
        wActs.push({ label: '대기실로 이동', cls: 'ghost', onClick: function () { leave().then(function () { A.showList(); }); } });
        var meRk = me >= 0 ? rk[me] : 0;
        var topN = rk.filter(function (x) { return x === 1; }).length;
        var wdOut = me < 0 ? '' : (meRk === 1 ? (topN > 1 ? 'draw' : 'win') : 'lose');
        var wdShare = '악마들의 계획 · 히든워드 (' + seats.length + '인)\n' + (me >= 0 ? (meRk + '위 · ' + d.score[me] + '점') : (topRaw.join(', ') + ' 우승'));
        A.showResult({
          key: 'wdend-' + (W.code || 'solo-' + W.deal.join('.')) + '-' + W.epoch,
          title: d.alone ? (!S && d.left[me] ? '게임 끝 (연결이 끊겨 빠졌어요)' : '게임 끝 (다른 사람이 모두 나감)') : (topRaw.join(', ') + ' 님 우승!'),
          sub: '히든워드 최종 순위',
          list: listHtml,
          stat: wdOut ? { game: 'word', outcome: wdOut, diff: W.solo === 'ai' ? W.diff : '' } : null,
          shareText: wdShare,
          actions: wActs
        });
      } else A.showResult(null);
    }
  }

  /* ---------- 입력 ---------- */
  function submit(kind) {
    var d = view(), me = d.me, inp = $('wdIn'), word = norm(inp ? inp.value : '');
    if (me < 0 || !inp) return;
    if (kind === 'hint') {
      if (d.phase !== 'hint' || d.setter !== me || data !== 'ok') return;
      var sec = W.sec[d.round];
      if (!word) { A.say('힌트 낱말을 적어 주세요', 'bad'); return; }
      if (word === sec) { A.say('비밀 단어 자체는 힌트로 낼 수 없어요', 'bad'); return; }
      if (!has(word)) { A.say('"' + word + '" 은(는) 사전에 없는 낱말이에요. 다른 명사로 내 보세요', 'bad'); return; }
      if (usedHints(d.round).indexOf(word) >= 0) { A.say('이미 낸 힌트예요', 'bad'); return; }
      var sc = addHint(d, word);
      if (root.SSDUX) root.SSDUX.sfx(sc >= CUT ? 'bid' : 'tap');
      inp.value = '';
      var sg = $('wdSug'); if (sg) sg.innerHTML = '';
      commit();
      A.say(sc >= CUT ? '힌트가 자동으로 공개됐어요' : '');
      return;
    }
    if (d.phase !== 'guess' || d.need.indexOf(me) < 0) return;
    if (!/^[가-힣]{1,12}$/.test(word)) { A.say('답을 한글 낱말로 적어 주세요', 'bad'); return; }
    var gKey = d.round + '.' + d.setter + '.' + d.stage;
    var inp2 = $('wdIn2'), w2 = W.usePiece && inp2 ? norm(inp2.value) : '';
    if (W.usePiece && inp2) {
      if (!/^[가-힣]{1,12}$/.test(w2)) { A.say('피스로 낼 두 번째 답도 한글 낱말로 적어 주세요 (안 쓰려면 피스 사용을 끄세요)', 'bad'); return; }
      if (w2 === word) { A.say('두 번째 답은 첫 번째 답과 다르게 적어 주세요', 'bad'); return; }
      W.rec.g2[gKey] = w2;
    }
    W.rec.g[gKey] = word; W.usePiece = false; bump();
    commit(); A.say('');
  }
  function act(a, b) {
    if (a === 'copy') { root.SSDUX.inviteFriend('히든워드', joinUrl(), A.say); return; }
    if (a === 'towatch') { start('S', W.code); return; }
    if (a === 'reload') { data = ''; loadData(); render(); return; }
    if (a === 'tolist') {
      var d0 = view();
      if (A.confirmNav && W.role !== 'S' && ['pick', 'hint', 'guess'].indexOf(d0.phase) >= 0) {
        A.confirmNav('게임을 그만할까요?', '지금 그만하면 진행 중인 히든워드 게임이 종료돼요.', '그만하기', function () { leave().then(function () { A.showList(); }); });
        return;
      }
      leave().then(function () { A.showList(); }); return;
    }
    if (a === 'respop') { if (A.reopenResult) A.reopenResult(); return; }
    if (a === 'resok') {
      W.resHold = '';
      var rp = $('wdResPop'); if (rp) rp.hidden = true;
      if (W.solo === 'ai' && !W.gAt && W.gKey) W.gAt = Date.now();
      saveSolo(); render();
      if (W.solo === 'ai') aiSchedule();
      return;
    }
    if (W.role === 'S' || (!W.R && !W.solo)) return;
    var d = view();
    if (a === 'go') {
      if (W.role !== 'A' || d.phase !== 'lobby') return;
      var seats = W.ok.filter(function (s) { return s.p === W.pid || !isAway(s.p); });
      if (seats.length < 2) { A.say('두 명 이상 있어야 시작할 수 있어요', 'bad'); return; }
      W.ok = seats; W.seats = seatList(seats); W.seatsEp = W.epoch; W.go = W.epoch; W.rec = newRec(); W.lost = {}; W.deal = []; W.sec = []; W.hw = {};
      A.say('시작!'); tick(); return;
    }
    if (a === 'new') {
      if (W.role !== 'A' || d.phase !== 'end') return;
      if (W.solo === 'ai') {
        startSolo({ max: W.max, diff: W.diff, lim: W.lim });
        return;
      }
      var keep = (W.seats || []).filter(function (s) { return s.p === W.pid || (!isAway(s.p) && !W.lost[s.p] && !(W.cache[s.p] && W.cache[s.p].left)); });
      reset(W.epoch + 1); W.go = -1; W.ok = keep.length ? keep : [{ p: W.pid, n: W.name }];
      A.say('새 게임을 준비해요'); commit(); return;
    }
    if (a === 'pick') { W.pickSel = +b.dataset.i; render(); return; }
    if (a === 'pickok') { if (d.phase === 'pick' && d.need.indexOf(d.me) >= 0 && pickWord(d, W.pickSel)) { commit(); } return; }
    if (a === 'piece') {
      // 입력 칸이 새로 그려지므로 적던 답을 옮겨 담는다
      var in1 = $('wdIn'), in2 = $('wdIn2'), v1 = in1 ? in1.value : '';
      if (in2) W.draft2 = in2.value;
      W.usePiece = !W.usePiece; render();
      if ($('wdIn')) $('wdIn').value = v1;
      if ($('wdIn2')) $('wdIn2').value = W.draft2;
      return;
    }
    if (a === 'sug' && b && b.dataset.w) { var inp = $('wdIn'); if (inp) { inp.value = b.dataset.w; submit('hint'); } return; }
    if (a === 'hint' || a === 'guess') { submit(a); return; }
  }
  document.addEventListener('input', function (e) {
    if (!on() || !e.target || e.target.id !== 'wdIn' || e.target.dataset.wdin !== 'hint' || data !== 'ok') return;
    var box = $('wdSug'); if (!box) return;
    var d = view(), ex = usedHints(d.round).concat(W.sec[d.round] ? [W.sec[d.round]] : []);
    var list = suggest(e.target.value, ex, 8);
    box.innerHTML = list.map(function (w) { return '<button type="button" class="wdsg" data-wd="sug" data-w="' + A.esc(w) + '">' + A.esc(w) + '</button>'; }).join('');
  });
  document.addEventListener('click', function (e) {
    if (!on() || !e.target.closest) return;
    var b = e.target.closest('[data-wd]');
    if (b && !b.disabled) act(b.dataset.wd, b);
  });
  // 입력 칸에서 Enter: 한글 조합이 끝난 뒤의 값으로 낸다
  document.addEventListener('keydown', function (e) {
    if (!on() || e.key !== 'Enter' || !e.target || !e.target.dataset || !e.target.dataset.wdin) return;
    e.preventDefault();
    var kind = e.target.dataset.wdin;
    setTimeout(function () { if (on() && $('wdIn') && $('wdIn').dataset.wdin === kind && $('wdIn').value) submit(kind); }, e.isComposing ? 60 : 0);
  }, true);

  var CSS = 'body.word .pad,body.word .set{display:none}'
    + 'body.word .who{min-height:48px;display:flex;flex-direction:column;justify-content:center}'
    + '.wdsc{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-bottom:10px}'
    + '.wdp{display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border:.5px solid var(--line);border-radius:999px;font-size:14px;color:var(--ink);background:var(--panel2)}'
    + '.wdp b{color:var(--accent-text);font:700 16px/1 var(--font);margin-left:2px;font-variant-numeric:tabular-nums}.wdp i{font-style:normal;color:var(--sub);margin-right:5px;font-size:12px}.wdpc{font-style:normal;color:var(--accent-text);font-size:12px;margin-left:5px}'
    + '.wdp.me{border-color:var(--accent)}.wdp.set{background:rgba(10,132,255,.16);box-shadow:0 0 0 1px var(--accent)}.wdp.away,.wdp.left{opacity:.5}'
    + '.wdst-tag{font-style:normal;font-size:10.5px;font-weight:700;padding:2px 6px;border-radius:99px;margin-left:3px}'
    + '.wdst-tag.set{background:rgba(10,132,255,.22);color:var(--accent-text)}.wdst-tag.ok{background:rgba(48,209,88,.18);color:#6be088}.wdst-tag.wait{background:rgba(255,255,255,.08);color:var(--sub)}'
    + '.wdmisses span{font-weight:700;color:var(--ink)}.wdmisses{display:flex;flex-wrap:wrap;align-items:center;gap:5px;padding-top:6px;border-top:1px dashed var(--line);font-size:12px;color:var(--sub)}'
    + '.wdmisses em{font-style:normal;padding:2px 7px;border-radius:4px;background:#1a1518;border:1px solid rgba(221,90,99,.32);color:#e0a5a9;text-decoration:line-through}'
    + '#wdEndBar{display:grid;justify-items:center;margin:0 0 8px}#wdEndBar:empty{display:none}'
    + '.wdend-go{width:min(420px,100%);min-height:46px;font-size:15px}'
    + '.wdpop-card{text-align:center;max-width:390px;gap:8px}'
    + '.wdpop-ico{font-size:36px;line-height:1}.wdpop-meta{font-size:12px;font-weight:700;color:var(--sub)}'
    + '.wdpop-sub{margin:0;font-size:16px;font-weight:800;color:var(--ink)}.wdpop-sub b{color:var(--gold2)}'
    + '.wdpop-sec{padding:10px 16px;border-radius:12px;background:rgba(10,132,255,.15);border:.5px solid rgba(10,132,255,.5);font-size:14px;color:var(--sub)}'
    + '.wdpop-sec b{font:800 22px/1 var(--font);color:#fff;margin-left:6px}'
    + '.wdpop-r1{width:100%;display:grid;gap:6px;padding:9px 11px;border-radius:12px;border:.5px solid rgba(10,132,255,.5);background:rgba(10,132,255,.14)}.wdpop-r1 b{font-size:13px;color:var(--accent-text)}'
    + '.wdlas.center{justify-content:center}'
    + '.wdlas{display:flex;flex-wrap:wrap;gap:5px}.wdla{font-size:12px;padding:3px 8px;border:.5px solid var(--line);border-radius:8px;color:var(--sub)}.wdla b{color:var(--ink)}.wdla.ok{border-color:var(--g);color:#6be088}.wdla.ok b{color:#6be088}'
    + '.wdclues{max-width:600px;margin:0 auto 10px;padding:11px 13px;border:.5px solid rgba(10,132,255,.45);border-radius:16px;background:linear-gradient(180deg,rgba(10,132,255,.08),#141416);display:grid;gap:7px;text-align:left}'
    + '.wdclue{display:grid;grid-template-columns:auto minmax(64px,auto) 1fr auto;align-items:center;gap:8px;padding:8px 10px;border-radius:12px;background:#1c1c1e;border:.5px solid var(--line)}'
    + '.wdc-k{font-size:11px;font-weight:700;color:var(--sub);padding:2px 6px;border-radius:4px;background:var(--panel2)}'
    + '.wdc-w{font:900 18px/1.1 var(--serif);color:var(--gold2)}'
    + '.wdc-bar{display:grid;gap:3px;min-width:72px}.wdc-bar small{font-size:11px;color:var(--sub)}'
    + '.wdbar{display:block;height:7px;border-radius:4px;background:#1c1c26;overflow:hidden}.wdbar i{display:block;height:100%;border-radius:4px;background:#6ba3d6}'
    + '.wdclue.key{border-color:var(--gold)}'
    + '.wdclue.warm .wdbar i{background:var(--y)}.wdclue.high .wdbar i{background:#ff8a4c}.wdclue.hot .wdbar i{background:var(--r)}'
    + '.wdc-s{font:900 18px/1 var(--serif);color:var(--ink);font-variant-numeric:tabular-nums}.wdc-s em{font-style:normal;font-size:11px;color:var(--sub);margin-left:1px}'
    + '.wdclue.high .wdc-s{color:#ff9e66}.wdclue.hot .wdc-s{color:#ff8b93}'
    + '.wdsug{display:flex;flex-wrap:wrap;gap:5px;justify-content:center;max-width:480px}'
    + '.wdsg{min-height:34px;padding:0 11px;border:1px solid var(--line);border-radius:16px;background:var(--panel2);color:var(--ink);font-size:13px}.wdsg:hover{border-color:var(--gold);color:var(--gold2)}'
    + '.wdt{border:.5px solid var(--line);border-radius:14px;padding:11px 13px;margin:0 auto 10px;max-width:600px;text-align:left;background:var(--panel2)}'
    + '.wdt h3{margin:0 0 6px;font:700 15px/1.3 var(--font);color:var(--accent-text)}.wdt h3 small{font:400 12px/1 sans-serif;color:var(--sub);margin-left:6px}'
    + '.wdsec{margin:4px 0 8px;font-size:14px;color:var(--sub);text-align:center}.wdsec b{color:var(--ink);font:800 20px/1 var(--font);margin-left:6px}'
    + '.wdst{border-top:1px dashed var(--line);padding:8px 0 5px}.wdst.cur{background:rgba(10,132,255,.06);margin:0 -6px;padding:8px 6px 6px;border-radius:8px}'
    + '.wdst>em{font-style:normal;font-weight:700;font-size:12px;color:var(--sub);margin-right:8px;float:left;line-height:36px}'
    + '.wdhs{display:flex;flex-wrap:wrap;gap:6px;min-height:36px;align-items:center}.wdhs small{color:var(--sub);font-size:13px}'
    + '.wdh{display:inline-flex;flex-direction:column;gap:3px;min-width:58px;padding:5px 8px 4px;border:.5px solid var(--line);border-radius:10px;font-size:14px;background:#141416}'
    + '.wdht{display:flex;align-items:center;justify-content:space-between;gap:6px}'
    + '.wdh b{font-weight:700}.wdh b.q{color:var(--sub)}.wdh i{font-style:normal;font:900 15px/1 var(--serif);color:#8eb9e2}'
    + '.wdh.warm i{color:var(--y)}.wdh.high i{color:#ff8a4c}.wdh.hot i{color:var(--r)}'
    + '.wdhb{display:block;height:4px;width:100%;border-radius:2px;background:#1c1c26;overflow:hidden}'
    + '.wdhb i{display:block;height:100%;background:#6ba3d6}'
    + '.wdh.warm .wdhb i{background:var(--y)}.wdh.high .wdhb i{background:#ff8a4c}.wdh.hot .wdhb i{background:var(--r)}'
    + '.wdh.best{border-color:rgba(236,215,164,.7);box-shadow:0 0 0 1px rgba(236,215,164,.45)}'
    + '.wdh.open{border-color:var(--gold2);box-shadow:0 0 0 1px var(--gold2)}'
    + '.wdgs{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}.wdg{font-size:13px;padding:3px 8px;border:1px solid var(--line);border-radius:4px}.wdg small{color:var(--sub)}'
    + '.wdg.hit{border-color:var(--g);color:#7fe0b3}.wdg.miss{opacity:.75}'
    + '.wdres{margin:6px 0 0;font-size:13px;font-weight:700;color:var(--gold2)}'
    + '#wdForm{display:grid;gap:8px;justify-items:center;margin:8px 0}#wdForm:empty{display:none}'
    + '.wdform{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;width:100%}.wdform .namein{width:min(240px,100%);font-size:16px}'
    + '.wdend{border-color:var(--gold);color:var(--gold2)}'
    + '.wdpick{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}.wdpick .chip{position:relative;font:900 18px/1 var(--serif);min-height:52px;padding:0 18px}'
    + '.wdcard{animation:wddeal .34s cubic-bezier(.2,.85,.3,1) both;animation-delay:calc(var(--wi,0) * 55ms)}'
    + '@keyframes wddeal{from{opacity:0;transform:translateY(-14px) rotateY(70deg)}to{opacity:1;transform:none}}'
    + '.wdpick .chip:disabled{opacity:.42}.wdpick .chip:disabled::after{content:"1R 사용";display:block;font:700 10px/1 sans-serif;color:var(--sub);margin-top:4px}'
    + '.wdnote{text-align:center;color:var(--sub);font-size:14px;margin:6px 0}.wdnote.bad{color:#ff8b93}'
    + '.wdhist{max-width:600px;margin:14px auto 0;text-align:left}'
    + '.wdhist summary{cursor:pointer;list-style:none;padding:9px 12px;border:1px solid var(--line);border-radius:6px;background:var(--panel2);font-size:13px;font-weight:700;color:var(--sub);text-align:center}'
    + '.wdhist summary::-webkit-details-marker{display:none}.wdhist[open] summary{border-color:var(--gold);color:var(--gold2);margin-bottom:8px}'
    + '.wdsrc{display:block;text-align:center;color:#6b665c;font-size:11px;margin-top:14px}'
    + '#wdSecret:empty,#wdLive:empty,#wdLog:empty{display:none}.wdlayout{display:flex;flex-direction:column;gap:6px}.wdleft,.wdright{display:contents}'
    + '#wdSecret{order:1}#wdForm{order:2}#wdEndBar{order:3}#wdLive{order:4}#wdLog{order:6}'
    + '.wdlayout.ph-guess #wdLive{order:2}.wdlayout.ph-guess #wdForm{order:3}.wdlayout.ph-guess #wdEndBar{order:4}'
    + '@media (max-width:480px){.wdpick .chip{min-height:46px;font-size:16px;padding:0 13px}.wdform .namein{width:100%}.wdclue{grid-template-columns:auto 1fr auto;row-gap:4px}.wdc-bar{grid-column:1 / -1}}'
    + '@media (min-width:640px){.wdt{padding:12px 16px}}'
    + '@media (min-width:768px){body.word .wrap{max-width:980px}.wdlayout.single{display:block;max-width:600px;margin:auto}.wdlayout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start}.wdleft,.wdright{display:grid;gap:8px;align-content:start}#wdSecret,#wdLive,#wdForm,#wdEndBar,#wdLog,.wdlayout.ph-guess #wdLive,.wdlayout.ph-guess #wdForm,.wdlayout.ph-guess #wdEndBar{order:initial}.wdclues,.wdt,.wdhist{max-width:none;width:100%;margin:0}#wdForm{margin:4px 0}.wdlayout.ph-guess:not(.single) .wdright{grid-column:1;grid-row:1}.wdlayout.ph-guess:not(.single) .wdleft{grid-column:2;grid-row:1}.wdright{max-height:calc(100dvh - 255px);overflow-y:auto;padding-right:2px}}'
    + '@media (min-width:1080px){body.word .wrap{max-width:1180px}.wdlayout{grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:20px}.wdright{max-height:calc(100dvh - 240px)}}';

  api.init = function (h) {
    A = h;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
  };
  api.start = start;
  api.startSolo = startSolo;
  api.leave = leave;
  api.render = render;
  api.active = function () { return !!(W.R || W.status || W.solo); };
  /* 대기방 목록에 올릴 내 방 정보(내가 방장일 때만) */
  api.info = function () {
    if (!on() || W.solo || !W.R || W.role !== 'A' || !W.made) return null;
    return { g: 'room', code: W.code, kind: 'word', rn: W.rn, host: W.name, n: W.ok.length, max: W.max, L: 0, lv: 0, lim: W.lim, ph: W.ph || '', st: W.go === W.epoch ? 'play' : 'wait' };
  };
  /* 주소: #n-<방코드> 입장, #m-<방코드> 관전 */
  api.fromHash = function () {
    var m = /^#([nm])-([a-z0-9]{4,8})(?:-([a-z0-9]{1,12}))?$/.exec(location.hash || '');
    if (!m || !A) return false;
    var watch = m[1] === 'm', code = m[2];
    if (on() && W.code === code && (W.role === 'S') === watch && (W.R || W.status === 'connecting')) return true;
    if (watch) { start('S', code); return true; }
    var s = readSession();
    if (s && s.code === code && s.name && (s.role === 'A' || s.role === 'B')) { start(s.role, code, { restore: s }); return true; }
    A.askName(function () { start('B', code, { ph: m[3] || '' }); });
    return true;
  };
  /* 새로고침 복구: 온라인 방장 방 또는 진행 중이던 히든워드 AI 대전을 이어서 연다 */
  api.boot = function () {
    if (!A) return false;
    var s = readSession();
    if (s && s.role === 'A' && s.made && /^[a-z0-9]{4,8}$/.test(s.code || '')) {
      start('A', s.code, { restore: s });
      return true;
    }
    var ss = null;
    try { ss = JSON.parse(sessionStorage.getItem('ssd-wd-solo') || 'null'); } catch (e) {}
    if (!ss || ss.solo !== 'ai' || !Array.isArray(ss.seats) || ss.seats.length < 2) return false;
    W = fresh();
    W.solo = 'ai'; W.role = 'A'; W.name = typeof ss.name === 'string' ? ss.name.slice(0, 8) : (A.myName() || '나');
    W.lim = okLim(ss.lim); W.max = Math.max(2, Math.min(4, +ss.max || ss.seats.length)); W.diff = okDiff(ss.diff);
    W.epoch = +ss.epoch || 0; W.seats = seatList(ss.seats); W.seatsEp = W.epoch; W.go = W.epoch;
    var r = obj(ss.rec), c = clean(r); W.rec = { v: +r.v || 0, pk: c.pk, h: c.h, g: c.g, g2: c.g2, j: c.j, sk: c.sk };
    W.deal = Array.isArray(ss.deal) ? ss.deal.map(norm).slice(0, DEAL) : [];
    W.sec = Array.isArray(ss.sec) ? ss.sec.map(norm).slice(0, ROUNDS) : [];
    W.hw = obj(ss.hw);
    W.ai = Array.isArray(ss.ai) ? ss.ai : [];
    W.gKey = typeof ss.gKey === 'string' ? ss.gKey : ''; W.gAt = +ss.gAt || (W.gKey ? Date.now() : 0);
    var ljBoot = latestJudge(view());
    W.seenJudge = ljBoot ? ljBoot.key : '';
    W.resHold = '';
    A.setMode('word');
    var b = document.body.classList; b.remove('home', 'race', 'ctl', 'link', 'watch'); b.add('word');
    if (data !== 'ok') { loadData(); render(); }
    else soloReady();
    A.say('이전 히든워드 AI 대전으로 돌아왔어요');
    return true;
  };
  api.peek = function () { var d = view(); return { phase: d.phase, round: d.round, setter: d.setter, stage: d.stage, me: d.me, need: d.need, score: d.score, n: d.seats ? d.seats.length : 0, role: W.role, data: data, sec: W.sec.slice(), deal: W.deal.slice(), hints: cur(d) ? cur(d).s.slice() : [], rv: cur(d) ? cur(d).rv : '' }; };
  api.pauseInfo = function () {
    if (!on()) return null;
    var d = view();
    if (d.phase !== 'pick' && d.phase !== 'hint' && d.phase !== 'guess') return null;
    if (W.solo === 'ai') return { gk: 'word:ai:' + W.epoch + ':' + (W.deal[0] || '') + ':' + (W.deal[1] || ''), canPause: true, isSpec: false, pid: 'local', name: W.name || '나' };
    if (!W.R) return null;
    var isSpec = W.role === 'S' || d.me < 0;
    return { gk: 'word:on:' + W.code + ':' + W.epoch, canPause: !isSpec, isSpec: isSpec, pid: W.pid, name: W.name || W.role };
  };
  api.shiftTime = function (dt) {
    if (!dt || dt <= 0) return;
    if (W.gAt) W.gAt += dt;
    if (W.arm) W.arm.at += dt;
    if (W.solo) saveSolo(); else push();
    if (W.solo === 'ai') aiSchedule();
  };
})(typeof window !== 'undefined' ? window : globalThis);
