/* 공용 UX 모듈(ux.js / SSDUX):
   1. Web Audio API 합성 효과음 (외부 음원 파일 없이 돌/벽/카드/배팅/차례/승패 사운드 생성 + 음소거 토글)
   2. 브라우저 탭 타이틀 깜박임 알림 (다른 탭을 보고 있을 때 내 차례 알림)
   3. 온라인 퀵 리액션 (👏 🤔 😱 🔥 😎 GG · net.js emit/onEvent 활용)
   4. 로컬 전적 & AI 격파 배지 대시보드 (localStorage 'ssd-stats-v1')
   5. 오늘의 데일리 챌린지 (KST 날짜 기반 결정론 시드 + 완료·연속 달성 스트릭 'ssd-daily-v1')
   6. Wordle 스타일 결과 텍스트 클립보드 복사 공유 */
(function (root) {
  'use strict';

  var GAMES = [
    { id: 'math', name: '수식신호등' },
    { id: 'link', name: '컬러링크' },
    { id: 'word', name: '히든워드' },
    { id: 'poker', name: '기억포커' },
    { id: 'wall', name: '벽바둑' },
    { id: 'omok', name: '포인트 오목' },
    { id: 'cube', name: '큐브 세기' },
    { id: 'rect', name: '네모 세기' },
    { id: 'roulette', name: '러시안 룰렛' }
  ];
  var REACTS = ['👏', '🤔', '😱', '🔥', '😎', 'GG'];
  var STATS_KEY = 'ssd-stats-v1';
  var DAILY_KEY = 'ssd-daily-v1';
  var PREFS_KEY = 'ssd-prefs-v1';
  var MUTE_KEY = 'ssd-mute';
  var AVATAR_KEY = 'ssd-av';
  var PAUSE_KEY = 'ssd-pause-v1';
  var PAUSE_MAX_MS = 60000;
  var CHAT_LIMIT = 3;
  var CHAT_WINDOW_MS = 60000;
  var CHAT_MAX_LEN = 30;
  var LINK_SHAPES = { sq: '사각형', oct: '팔각형', plus: '십자형', ring: '도넛형', notch: '모래시계', hshape: 'H형', ushape: 'U형', lshape: 'L형', stair: '계단형', twin: '쌍기둥', rnd: '랜덤' };
  var DIFF_LAB = { easy: '쉬움', normal: '보통', hard: '어려움' };

  /* ---------- 24종 데빌 캐릭터 아바타 (남/여 · 귀여운/무서운/웃긴/시크) ---------- */
  var AVATARS = [
    // 귀여운 (6)
    { id: 'd01', name: '꼬마 악마', g: '남', tag: '귀여운', bg: '#3b1c24', skin: '#e65555', horn: 'cute', hc: '#261419', hair: 'tuft', hrc: '#4d141d', eyes: 'cute', ec: '#fff3a0', mouth: 'fang', acc: 'blush' },
    { id: 'd02', name: '핑크 리본', g: '여', tag: '귀여운', bg: '#421d36', skin: '#f6a7be', horn: 'mini', hc: '#3d1730', hair: 'bob', hrc: '#ff6ba9', eyes: 'lash', ec: '#3a1428', mouth: 'cat', acc: 'bow' },
    { id: 'd03', name: '하트 서큐버스', g: '여', tag: '귀여운', bg: '#331c47', skin: '#d8a6f2', horn: 'cute', hc: '#2e1640', hair: 'long', hrc: '#7c3aed', eyes: 'heart', ec: '#ff4d94', mouth: 'fang', acc: 'blush' },
    { id: 'd04', name: '졸린 베이비', g: '남', tag: '귀여운', bg: '#25214a', skin: '#a89cf2', horn: 'mini', hc: '#3c316e', hair: 'tuft', hrc: '#5c4ea8', eyes: 'sleepy', ec: '#1f193d', mouth: 'yawn', acc: 'blush' },
    { id: 'd05', name: '별빛 트윈테일', g: '여', tag: '귀여운', bg: '#3f2618', skin: '#f7c19e', horn: 'mini', hc: '#e5a93c', hair: 'twin', hrc: '#e85d75', eyes: 'star', ec: '#ffd24d', mouth: 'cat', acc: 'blush' },
    { id: 'd06', name: '말괄량이 윙크', g: '여', tag: '귀여운', bg: '#471e1e', skin: '#f2827c', horn: 'cute', hc: '#3b1515', hair: 'bob', hrc: '#a82234', eyes: 'wink', ec: '#240c10', mouth: 'tongue', acc: 'blush' },
    // 무서운 (6)
    { id: 'd07', name: '지옥의 군주', g: '남', tag: '무서운', bg: '#2a0d12', skin: '#b8252f', horn: 'lord', hc: '#14090c', hair: 'none', hrc: '#14090c', eyes: 'fierce', ec: '#ffcf40', mouth: 'roar', acc: 'none' },
    { id: 'd08', name: '블러드 퀸', g: '여', tag: '무서운', bg: '#220e28', skin: '#cbb8d9', horn: 'crown', hc: '#1b0d21', hair: 'long', hrc: '#140b18', eyes: 'fierce', ec: '#ff2e4c', mouth: 'smirk', acc: 'none' },
    { id: 'd09', name: '그림자 사신', g: '남', tag: '무서운', bg: '#13151d', skin: '#3a3e4d', horn: 'broken', hc: '#181a24', hair: 'none', hrc: '#181a24', eyes: 'fierce', ec: '#ff3b3b', mouth: 'stitch', acc: 'none' },
    { id: 'd10', name: '화염 마왕', g: '남', tag: '무서운', bg: '#361309', skin: '#d94814', horn: 'lord', hc: '#1f0c05', hair: 'flame', hrc: '#ff922b', eyes: 'fierce', ec: '#ffe066', mouth: 'roar', acc: 'flame' },
    { id: 'd11', name: '빙결 마녀', g: '여', tag: '무서운', bg: '#0f2538', skin: '#a5d8f2', horn: 'ice', hc: '#dff6ff', hair: 'long', hrc: '#d6eef8', eyes: 'fierce', ec: '#00f5d4', mouth: 'smirk', acc: 'none' },
    { id: 'd12', name: '외눈 심연귀', g: '남', tag: '무서운', bg: '#1e1133', skin: '#674199', horn: 'ram', hc: '#24133d', hair: 'none', hrc: '#24133d', eyes: 'cyclops', ec: '#ff3864', mouth: 'roar', acc: 'none' },
    // 웃긴 (6)
    { id: 'd13', name: '메롱 장난꾼', g: '남', tag: '웃긴', bg: '#3d220f', skin: '#f58231', horn: 'broken', hc: '#3d1c08', hair: 'tuft', hrc: '#c94a16', eyes: 'goofy', ec: '#fff', mouth: 'tongue', acc: 'none' },
    { id: 'd14', name: '멘붕 데빌', g: '남', tag: '웃긴', bg: '#133329', skin: '#6fd4a8', horn: 'mini', hc: '#194d3b', hair: 'tuft', hrc: '#298063', eyes: 'dizzy', ec: '#133329', mouth: 'wave', acc: 'none' },
    { id: 'd15', name: '콧수염 신사', g: '남', tag: '웃긴', bg: '#301420', skin: '#c44569', horn: 'cute', hc: '#240c16', hair: 'part', hrc: '#2e101c', eyes: 'wink', ec: '#fff3a0', mouth: 'smirk', acc: 'monocle' },
    { id: 'd16', name: '빵터진 마녀', g: '여', tag: '웃긴', bg: '#451434', skin: '#f778b4', horn: 'cute', hc: '#4a1238', hair: 'twin', hrc: '#d63384', eyes: 'laugh', ec: '#2b091f', mouth: 'biglaugh', acc: 'blush' },
    { id: 'd17', name: '반창고 쌈닭', g: '남', tag: '웃긴', bg: '#3b1212', skin: '#e04848', horn: 'broken', hc: '#2b0c0c', hair: 'mohawk', hrc: '#ff8a3d', eyes: 'fierce', ec: '#fff', mouth: 'pout', acc: 'bandage' },
    { id: 'd18', name: '힙합 썬글녀', g: '여', tag: '웃긴', bg: '#382c0e', skin: '#f2c14e', horn: 'mini', hc: '#2e2208', hair: 'bob', hrc: '#26201a', eyes: 'cool', ec: '#111', mouth: 'smirk', acc: 'shades' },
    // 시크·전략가 (6)
    { id: 'd19', name: '안경 책사', g: '남', tag: '시크', bg: '#182236', skin: '#8fa4c4', horn: 'mini', hc: '#1b263b', hair: 'part', hrc: '#1d293f', eyes: 'cool', ec: '#e0f2fe', mouth: 'smirk', acc: 'glasses' },
    { id: 'd20', name: '포니테일 승부사', g: '여', tag: '시크', bg: '#33121e', skin: '#d97a96', horn: 'cute', hc: '#240b14', hair: 'pony', hrc: '#471024', eyes: 'cool', ec: '#ffd166', mouth: 'smirk', acc: 'none' },
    { id: 'd21', name: '황금 황제', g: '남', tag: '시크', bg: '#2b2210', skin: '#6b5e4c', horn: 'crown', hc: '#1f180b', hair: 'part', hrc: '#1a150e', eyes: 'cool', ec: '#f5c542', mouth: 'smirk', acc: 'goatee' },
    { id: 'd22', name: '깨진 천사링', g: '여', tag: '시크', bg: '#2a2233', skin: '#e3c8db', horn: 'mini', hc: '#4a3552', hair: 'long', hrc: '#c2b5d6', eyes: 'lash', ec: '#6b4c9a', mouth: 'fang', acc: 'halo' },
    { id: 'd23', name: '모히칸 반항아', g: '남', tag: '시크', bg: '#162436', skin: '#5c7fa3', horn: 'ram', hc: '#182433', hair: 'mohawk', hrc: '#e63946', eyes: 'cool', ec: '#ffd166', mouth: 'fang', acc: 'none' },
    { id: 'd24', name: '미스터리 가면', g: '여', tag: '시크', bg: '#161630', skin: '#b4b2d9', horn: 'lord', hc: '#1b1a3b', hair: 'long', hrc: '#1c1836', eyes: 'cool', ec: '#f5c542', mouth: 'smirk', acc: 'mask' }
  ];
  var AV_MAP = {};
  AVATARS.forEach(function (a) { AV_MAP[a.id] = a; });
  var avSvgCache = {};

  function validAv(id) { return typeof id === 'string' && AV_MAP[id] ? id : ''; }
  function hashAv(seed) {
    var s = String(seed || 'devil'), h = 0;
    for (var i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) >>> 0;
    return AVATARS[h % AVATARS.length].id;
  }
  function getAvatar() {
    try {
      if (typeof localStorage !== 'undefined') {
        var v = localStorage.getItem(AVATAR_KEY);
        if (validAv(v)) return v;
      }
    } catch (e) {}
    return 'd01';
  }
  function setAvatar(id) {
    var ok = validAv(id) || 'd01';
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(AVATAR_KEY, ok); } catch (e) {}
    return ok;
  }
  function aiAvatar(seed) {
    var known = { 'AI 루나': 'd20', 'AI 카이': 'd19', 'AI 노아': 'd10', 'AI 민지': 'd02', 'AI 서준': 'd07', 'AI 하윤': 'd24', 'AI': 'd21' };
    if (known[seed]) return known[seed];
    return hashAv('ai:' + String(seed || 'bot'));
  }

  function avatarSvg(id) {
    var key = validAv(id) || 'd01';
    if (avSvgCache[key]) return avSvgCache[key];
    var a = AV_MAP[key];
    var p = [];
    // 배경 원 + 은은한 상단 광택
    p.push('<circle cx="32" cy="32" r="30" fill="' + a.bg + '"/>');
    p.push('<path d="M8 24 A26 26 0 0 1 56 24 A28 18 0 0 0 8 24 Z" fill="#fff" opacity=".07"/>');

    // 뒷머리
    if (a.hair === 'long') {
      p.push('<path d="M12 30 Q10 54 18 58 L46 58 Q54 54 52 30 Q52 14 32 14 Q12 14 12 30Z" fill="' + a.hrc + '"/>');
    } else if (a.hair === 'twin') {
      p.push('<circle cx="12" cy="40" r="9" fill="' + a.hrc + '"/><circle cx="52" cy="40" r="9" fill="' + a.hrc + '"/>');
      p.push('<path d="M14 26 Q14 14 32 14 Q50 14 50 26 L48 38 L16 38Z" fill="' + a.hrc + '"/>');
    } else if (a.hair === 'bob') {
      p.push('<path d="M12 32 Q12 50 20 50 L44 50 Q52 50 52 32 Q52 14 32 14 Q12 14 12 32Z" fill="' + a.hrc + '"/>');
    } else if (a.hair === 'pony') {
      p.push('<path d="M40 16 Q58 14 56 36 Q52 44 46 38 Q48 26 38 22Z" fill="' + a.hrc + '"/>');
    } else if (a.hair === 'flame') {
      p.push('<path d="M14 32 Q8 16 20 18 Q24 4 32 12 Q40 4 44 18 Q56 16 50 32Z" fill="' + a.hrc + '"/>');
    }

    // 뿔 (7종)
    if (a.horn === 'cute') {
      p.push('<path d="M19 22 Q13 10 21 8 Q23 15 26 19Z" fill="' + a.hc + '"/><path d="M45 22 Q51 10 43 8 Q41 15 38 19Z" fill="' + a.hc + '"/>');
    } else if (a.horn === 'mini') {
      p.push('<path d="M20 22 L17 11 L26 18Z" fill="' + a.hc + '"/><path d="M44 22 L47 11 L38 18Z" fill="' + a.hc + '"/>');
    } else if (a.horn === 'lord') {
      p.push('<path d="M18 24 Q6 14 11 4 Q16 12 24 18Z" fill="' + a.hc + '"/><path d="M46 24 Q58 14 53 4 Q48 12 40 18Z" fill="' + a.hc + '"/>');
    } else if (a.horn === 'broken') {
      p.push('<path d="M18 23 Q9 12 15 5 Q20 13 25 18Z" fill="' + a.hc + '"/><path d="M46 23 L50 13 L45 14 L43 11 L39 18Z" fill="' + a.hc + '"/>');
    } else if (a.horn === 'ram') {
      p.push('<path d="M18 24 C8 20 6 8 16 9 C21 10 20 17 15 17" fill="none" stroke="' + a.hc + '" stroke-width="5.2" stroke-linecap="round"/>');
      p.push('<path d="M46 24 C56 20 58 8 48 9 C43 10 44 17 49 17" fill="none" stroke="' + a.hc + '" stroke-width="5.2" stroke-linecap="round"/>');
    } else if (a.horn === 'ice') {
      p.push('<polygon points="18,23 11,6 24,17" fill="' + a.hc + '" stroke="#74c0fc" stroke-width="1"/><polygon points="46,23 53,6 40,17" fill="' + a.hc + '" stroke="#74c0fc" stroke-width="1"/>');
    } else if (a.horn === 'crown') {
      p.push('<path d="M18 23 Q10 12 16 6 Q20 14 25 18Z" fill="' + a.hc + '"/><path d="M46 23 Q54 12 48 6 Q44 14 39 18Z" fill="' + a.hc + '"/>');
      p.push('<polygon points="22,19 24,9 29,14 32,7 35,14 40,9 42,19" fill="#f5c542" stroke="#8a6209" stroke-width="1"/>');
    }

    // 뾰족한 악마 귀 + 얼굴
    p.push('<polygon points="15,34 8,30 16,40" fill="' + a.skin + '"/><polygon points="49,34 56,30 48,40" fill="' + a.skin + '"/>');
    p.push('<ellipse cx="32" cy="36" rx="17" ry="17.5" fill="' + a.skin + '"/>');

    // 앞머리
    if (a.hair === 'bob' || a.hair === 'twin' || a.hair === 'long') {
      p.push('<path d="M15 31 Q20 17 32 17 Q44 17 49 31 Q42 23 36 27 Q32 21 28 27 Q22 23 15 31Z" fill="' + a.hrc + '"/>');
    } else if (a.hair === 'part' || a.hair === 'pony') {
      p.push('<path d="M15 30 Q18 16 33 16 Q47 16 49 30 Q40 22 26 24 Q20 26 15 30Z" fill="' + a.hrc + '"/>');
    } else if (a.hair === 'tuft') {
      p.push('<path d="M26 19 Q30 10 34 17 Q38 11 39 19Z" fill="' + a.hrc + '"/>');
    } else if (a.hair === 'mohawk') {
      p.push('<path d="M27 21 L29 5 L33 11 L36 6 L37 21Z" fill="' + a.hrc + '"/>');
    }

    // 볼터치
    if (a.acc === 'blush') {
      p.push('<ellipse cx="21" cy="40" rx="3.4" ry="2" fill="#ff5c8a" opacity=".45"/><ellipse cx="43" cy="40" rx="3.4" ry="2" fill="#ff5c8a" opacity=".45"/>');
    }

    // 가면 (눈 아래 레이어)
    if (a.acc === 'mask') {
      p.push('<path d="M15 33 Q24 27 32 32 Q40 27 49 33 Q47 41 38 39 Q32 37 26 39 Q17 41 15 33Z" fill="#d9a420" stroke="#7a5607" stroke-width="1"/>');
    }

    // 눈 (12종)
    if (a.eyes === 'cute') {
      p.push('<circle cx="25" cy="35" r="4.2" fill="#1a0d12"/><circle cx="39" cy="35" r="4.2" fill="#1a0d12"/>');
      p.push('<circle cx="24" cy="33.7" r="1.5" fill="' + a.ec + '"/><circle cx="38" cy="33.7" r="1.5" fill="' + a.ec + '"/>');
    } else if (a.eyes === 'lash') {
      p.push('<circle cx="25" cy="35.5" r="3.8" fill="' + a.ec + '"/><circle cx="39" cy="35.5" r="3.8" fill="' + a.ec + '"/>');
      p.push('<circle cx="24" cy="34.2" r="1.4" fill="#fff"/><circle cx="38" cy="34.2" r="1.4" fill="#fff"/>');
      p.push('<path d="M20 33 L22 34 M44 33 L42 34" stroke="#1a0d12" stroke-width="1.6" stroke-linecap="round"/>');
    } else if (a.eyes === 'heart') {
      p.push('<path d="M25 38 L21.5 34.8 A2 2 0 0 1 25 32.8 A2 2 0 0 1 28.5 34.8Z" fill="' + a.ec + '"/>');
      p.push('<path d="M39 38 L35.5 34.8 A2 2 0 0 1 39 32.8 A2 2 0 0 1 42.5 34.8Z" fill="' + a.ec + '"/>');
    } else if (a.eyes === 'sleepy') {
      p.push('<path d="M21 35 Q25 38 29 35" fill="none" stroke="' + a.ec + '" stroke-width="2.4" stroke-linecap="round"/>');
      p.push('<path d="M35 35 Q39 38 43 35" fill="none" stroke="' + a.ec + '" stroke-width="2.4" stroke-linecap="round"/>');
    } else if (a.eyes === 'star') {
      p.push('<circle cx="25" cy="35" r="4" fill="#2b1710"/><circle cx="39" cy="35" r="4" fill="#2b1710"/>');
      p.push('<polygon points="25,31.5 26,34 28.5,35 26,36 25,38.5 24,36 21.5,35 24,34" fill="' + a.ec + '"/>');
      p.push('<polygon points="39,31.5 40,34 42.5,35 40,36 39,38.5 38,36 35.5,35 38,34" fill="' + a.ec + '"/>');
    } else if (a.eyes === 'wink') {
      p.push('<circle cx="25" cy="35" r="3.6" fill="#1a0d12"/><circle cx="24" cy="33.8" r="1.3" fill="' + a.ec + '"/>');
      p.push('<path d="M35 35 Q39 31.5 43 35" fill="none" stroke="#1a0d12" stroke-width="2.4" stroke-linecap="round"/>');
    } else if (a.eyes === 'fierce') {
      p.push('<polygon points="20,32 29,35 21,37" fill="' + a.ec + '"/><polygon points="44,32 35,35 43,37" fill="' + a.ec + '"/>');
      p.push('<path d="M19 30 L29 33.5 M45 30 L35 33.5" stroke="#14090c" stroke-width="2" stroke-linecap="round"/>');
    } else if (a.eyes === 'cyclops') {
      p.push('<ellipse cx="32" cy="34" rx="8.5" ry="6.2" fill="#fff"/><circle cx="32" cy="34" r="4.2" fill="' + a.ec + '"/><circle cx="32" cy="34" r="1.8" fill="#14090c"/>');
      p.push('<path d="M22 27 Q32 23 42 27" fill="none" stroke="#1b0e2e" stroke-width="2.2" stroke-linecap="round"/>');
    } else if (a.eyes === 'goofy') {
      p.push('<circle cx="25" cy="35" r="4.5" fill="#fff"/><circle cx="26.5" cy="34" r="2" fill="#1a0d12"/>');
      p.push('<circle cx="39" cy="34" r="3.6" fill="#fff"/><circle cx="37.8" cy="35.2" r="1.8" fill="#1a0d12"/>');
    } else if (a.eyes === 'dizzy') {
      p.push('<circle cx="25" cy="35" r="4.4" fill="#fff" stroke="' + a.ec + '" stroke-width="1.3"/><path d="M25 35 m-2,0 a2,2 0 1,0 4,0 a1.2,1.2 0 1,0 -2.4,0" fill="none" stroke="' + a.ec + '" stroke-width="1.3"/>');
      p.push('<circle cx="39" cy="35" r="4.4" fill="#fff" stroke="' + a.ec + '" stroke-width="1.3"/><path d="M39 35 m-2,0 a2,2 0 1,0 4,0 a1.2,1.2 0 1,0 -2.4,0" fill="none" stroke="' + a.ec + '" stroke-width="1.3"/>');
    } else if (a.eyes === 'laugh') {
      p.push('<path d="M21 32 L27 35 L21 38" fill="none" stroke="' + a.ec + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>');
      p.push('<path d="M43 32 L37 35 L43 38" fill="none" stroke="' + a.ec + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>');
    } else {
      // cool
      p.push('<path d="M20 34 L29 34.5 L28 37 Q24 38 21 36.5Z" fill="#151822"/><circle cx="25" cy="35.6" r="1.4" fill="' + a.ec + '"/>');
      p.push('<path d="M44 34 L35 34.5 L36 37 Q40 38 43 36.5Z" fill="#151822"/><circle cx="39" cy="35.6" r="1.4" fill="' + a.ec + '"/>');
      p.push('<path d="M20 32 L29 33 M44 32 L35 33" stroke="#151822" stroke-width="1.6" stroke-linecap="round"/>');
    }

    // 입 (10종)
    if (a.mouth === 'fang') {
      p.push('<path d="M25 43 Q32 48 39 43" fill="none" stroke="#1f0d12" stroke-width="2.1" stroke-linecap="round"/>');
      p.push('<polygon points="27,44.3 29.5,44.7 28,47.5" fill="#fff"/><polygon points="37,44.3 34.5,44.7 36,47.5" fill="#fff"/>');
    } else if (a.mouth === 'cat') {
      p.push('<path d="M26 44 Q29 47 32 44 Q35 47 38 44" fill="none" stroke="#361326" stroke-width="2.1" stroke-linecap="round"/>');
    } else if (a.mouth === 'yawn') {
      p.push('<ellipse cx="32" cy="44.5" rx="3" ry="3.6" fill="#2c1d4a"/>');
    } else if (a.mouth === 'tongue') {
      p.push('<path d="M25 43 Q32 47 39 43" fill="none" stroke="#260f0d" stroke-width="2.1" stroke-linecap="round"/>');
      p.push('<path d="M30 45 Q32 52 36 48 L36 44.5Z" fill="#ff5c8a" stroke="#260f0d" stroke-width="1"/>');
    } else if (a.mouth === 'roar') {
      p.push('<path d="M23 44 Q32 40 41 44 Q38 50 32 49 Q26 50 23 44Z" fill="#1c080c"/>');
      p.push('<polygon points="25,43.5 27.5,46.8 29,43.2" fill="#fff"/><polygon points="39,43.5 36.5,46.8 35,43.2" fill="#fff"/>');
    } else if (a.mouth === 'smirk') {
      p.push('<path d="M26 45 Q34 46 39 42.5" fill="none" stroke="#180f18" stroke-width="2.2" stroke-linecap="round"/>');
    } else if (a.mouth === 'stitch') {
      p.push('<path d="M23 44 Q32 47 41 44" fill="none" stroke="#111" stroke-width="2.2" stroke-linecap="round"/>');
      p.push('<path d="M26 42.5 L26 47 M30 43.2 L30 47.8 M34 43.2 L34 47.8 M38 42.5 L38 47" stroke="#d9dde8" stroke-width="1.3" stroke-linecap="round"/>');
    } else if (a.mouth === 'wave') {
      p.push('<path d="M24 45 Q27 42 30 45 T36 45 T40 44" fill="none" stroke="#133329" stroke-width="2.2" stroke-linecap="round"/>');
    } else if (a.mouth === 'biglaugh') {
      p.push('<path d="M24 42 Q32 52 40 42Z" fill="#6b1038" stroke="#2b091f" stroke-width="1.4"/><path d="M27 46 Q32 49 37 46" fill="#ff7aa8"/>');
    } else {
      // pout
      p.push('<path d="M27 46 Q32 43 37 46" fill="none" stroke="#240a0a" stroke-width="2.2" stroke-linecap="round"/>');
    }

    // 액세서리
    if (a.acc === 'bow') {
      p.push('<path d="M32 19 L25 14 L26 22Z M32 19 L39 14 L38 22Z" fill="#ff4d94" stroke="#801342" stroke-width="1"/><circle cx="32" cy="18.5" r="2.2" fill="#ffd6e7"/>');
    } else if (a.acc === 'glasses') {
      p.push('<rect x="19" y="31.5" width="11" height="7.5" rx="2.5" fill="rgba(224,242,254,.16)" stroke="#d9e2ec" stroke-width="1.6"/>');
      p.push('<rect x="34" y="31.5" width="11" height="7.5" rx="2.5" fill="rgba(224,242,254,.16)" stroke="#d9e2ec" stroke-width="1.6"/>');
      p.push('<line x1="30" y1="35" x2="34" y2="35" stroke="#d9e2ec" stroke-width="1.6"/>');
    } else if (a.acc === 'monocle') {
      p.push('<circle cx="25" cy="35" r="5.2" fill="rgba(255,243,160,.16)" stroke="#f5c542" stroke-width="1.6"/><line x1="20" y1="37" x2="18" y2="48" stroke="#f5c542" stroke-width="1.2"/>');
      p.push('<path d="M22 43 Q27 40 32 43 Q37 40 42 43 Q37 46 32 44.5 Q27 46 22 43Z" fill="#240c16"/>');
    } else if (a.acc === 'shades') {
      p.push('<path d="M18 32 H30 L29 39 Q24 40 19 38Z M34 32 H46 L45 38 Q40 40 35 39Z" fill="#141418" stroke="#f5c542" stroke-width="1.3"/><line x1="30" y1="34" x2="34" y2="34" stroke="#f5c542" stroke-width="1.6"/>');
      p.push('<line x1="21" y1="34" x2="24" y2="37" stroke="#fff" stroke-width="1.2" opacity=".45"/><line x1="37" y1="34" x2="40" y2="37" stroke="#fff" stroke-width="1.2" opacity=".45"/>');
    } else if (a.acc === 'bandage') {
      p.push('<rect x="37" y="39" width="8" height="3.2" rx="1" transform="rotate(-18 41 40.5)" fill="#f5e6cc" stroke="#b89b72" stroke-width=".8"/>');
    } else if (a.acc === 'halo') {
      p.push('<ellipse cx="32" cy="11" rx="11" ry="3.2" fill="none" stroke="#f5c542" stroke-width="2.2" stroke-dasharray="14 4 12 4"/>');
    } else if (a.acc === 'goatee') {
      p.push('<polygon points="29,49 35,49 32,54.5" fill="#1a150e"/>');
    } else if (a.acc === 'flame') {
      p.push('<circle cx="13" cy="15" r="2.2" fill="#ffd43b" opacity=".85"/><circle cx="51" cy="14" r="2" fill="#ff922b" opacity=".85"/>');
    }

    var svg = '<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + p.join('') + '</svg>';
    avSvgCache[key] = svg;
    return svg;
  }

  function avatarHtml(id, fallbackSeed, cls) {
    var avId = validAv(id) || (fallbackSeed ? hashAv(fallbackSeed) : getAvatar());
    var info = AV_MAP[avId] || AVATARS[0];
    return '<span class="ux-av' + (cls ? ' ' + cls : '') + '" title="' + esc(info.name) + '">' + avatarSvg(avId) + '</span>';
  }

  function avatarPickerHtml(selectedId, filterTag) {
    var sel = validAv(selectedId) || getAvatar();
    var info = AV_MAP[sel] || AVATARS[0];
    var f = filterTag || 'all';
    var tabs = [
      ['all', '전체 (' + AVATARS.length + ')'],
      ['귀여운', '귀여운'],
      ['무서운', '무서운'],
      ['웃긴', '웃긴'],
      ['시크', '시크']
    ];
    var list = f === 'all' ? AVATARS : AVATARS.filter(function (a) { return a.tag === f; });
    return '<div class="ux-avwrap">'
      + '<div class="ux-avprev">'
      + '<span class="ux-av lg">' + avatarSvg(sel) + '</span>'
      + '<div class="ux-avmeta"><b>' + esc(info.name) + '</b><small>' + esc(info.g) + ' · ' + esc(info.tag) + ' 데빌</small></div>'
      + '</div>'
      + '<div class="ux-avtabs">' + tabs.map(function (t) {
        return '<button type="button" class="ux-avtab' + (f === t[0] ? ' on' : '') + '" data-avflt="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div>'
      + '<div class="ux-avgrid">' + list.map(function (a) {
        return '<button type="button" class="ux-avopt' + (a.id === sel ? ' on' : '') + '" data-avpick="' + a.id + '" title="' + esc(a.name + ' (' + a.g + '·' + a.tag + ')') + '">'
          + '<span class="ux-av md">' + avatarSvg(a.id) + '</span>'
          + '<span>' + esc(a.name) + '</span>'
          + '</button>';
      }).join('') + '</div>'
      + '</div>';
  }

  /* ---------- 날짜(KST) · 결정론 데일리 시드 ---------- */
  function todayKst() {
    var d = new Date(Date.now() + 9 * 60 * 60 * 1000);
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  function prevDayKst(iso) {
    var parts = String(iso || '').split('-').map(Number);
    if (parts.length !== 3) return '';
    var t = Date.UTC(parts[0], parts[1] - 1, parts[2]) - 86400000;
    var d = new Date(t);
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  function dailySeed(game, dateStr) {
    var s = (dateStr || todayKst()) + ':' + String(game || 'math');
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return (h % 900000000) + 100000;
  }

  /* ---------- 저장소(전적 · 데일리 · 음소거) ---------- */
  function lsGet(k, def) {
    try {
      if (typeof localStorage === 'undefined') return def;
      var raw = localStorage.getItem(k);
      return raw ? JSON.parse(raw) : def;
    } catch (e) { return def; }
  }
  function lsSet(k, v) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }

  function defaultStats() {
    var g = {};
    GAMES.forEach(function (x) { g[x.id] = { w: 0, l: 0, d: 0, streak: 0, best: 0, ai: { easy: 0, normal: 0, hard: 0 } }; });
    return { g: g, keys: [] };
  }
  function getStats() {
    var st = lsGet(STATS_KEY, null);
    var base = defaultStats();
    if (!st || typeof st !== 'object' || !st.g) return base;
    GAMES.forEach(function (x) {
      var cur = st.g[x.id];
      if (cur && typeof cur === 'object') {
        base.g[x.id] = {
          w: +cur.w || 0, l: +cur.l || 0, d: +cur.d || 0,
          streak: +cur.streak || 0, best: +cur.best || 0,
          ai: {
            easy: +(cur.ai && cur.ai.easy) || 0,
            normal: +(cur.ai && cur.ai.normal) || 0,
            hard: +(cur.ai && cur.ai.hard) || 0
          }
        };
      }
    });
    base.keys = Array.isArray(st.keys) ? st.keys.slice(-50) : [];
    return base;
  }

  /* 게임 종료 시 전적 기록 (key 기준 중복 기록 방지) */
  function recordResult(meta) {
    if (!meta || !meta.game || !meta.outcome) return getStats();
    var st = getStats();
    var g = st.g[meta.game];
    if (!g) return st;
    if (meta.key && st.keys.indexOf(meta.key) >= 0) return st;
    if (meta.key) { st.keys.push(meta.key); if (st.keys.length > 50) st.keys = st.keys.slice(-50); }
    if (meta.outcome === 'win') {
      g.w++; g.streak++;
      if (g.streak > g.best) g.best = g.streak;
      if (meta.diff && g.ai && meta.diff in g.ai) g.ai[meta.diff]++;
    } else if (meta.outcome === 'draw') {
      g.d++;
    } else {
      g.l++; g.streak = 0;
    }
    lsSet(STATS_KEY, st);
    return st;
  }

  var DAILY_POOL = ['math', 'link', 'poker', 'cube', 'rect'];
  var DAILY_COUNT = 3;
  var DAILY_META = {
    math: { id: 'math', short: '수식신호등', name: '오늘의 수식신호등', desc: '단판 · 7칸 4단계 · 전 세계 오늘의 동일 수식 맞히기' },
    link: { id: 'link', short: '컬러링크', name: '오늘의 컬러링크 퍼즐', desc: '단판 · 7×7 벽 4개 · 오늘의 동일 길잇기 퍼즐 완성' },
    poker: { id: 'poker', short: '기억포커', name: '오늘의 기억포커', desc: '단판 (1라운드) · AI 보통 · 오늘의 동일 카드 배치 대결' },
    cube: { id: 'cube', short: '큐브 세기', name: '오늘의 큐브 세기', desc: '단판 (1문제) · 보통 4×4 · 오늘의 동일 3D 큐브 맞히기' },
    rect: { id: 'rect', short: '네모 세기', name: '오늘의 네모 세기', desc: '단판 (1문제) · 보통 5×5 · 오늘의 동일 네모 개수 맞히기' }
  };
  function dailyGamesFor(dateStr) {
    var ds = dateStr || todayKst();
    var h = dailySeed('daily-pick', ds) >>> 0;
    var pool = DAILY_POOL.slice();
    for (var i = pool.length - 1; i > 0; i--) {
      h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
      var j = h % (i + 1);
      var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    var picked = pool.slice(0, DAILY_COUNT);
    picked.sort(function (a, b) { return DAILY_POOL.indexOf(a) - DAILY_POOL.indexOf(b); });
    return picked;
  }
  function getDaily() {
    var d = lsGet(DAILY_KEY, null);
    var today = todayKst();
    var games = dailyGamesFor(today);
    if (!d || typeof d !== 'object') return { today: today, games: games, done: {}, streak: 0, best: 0, lastDate: '', total: games.length };
    var done = d.date === today && d.done && typeof d.done === 'object' ? d.done : {};
    var streak = +d.streak || 0;
    // 어제도 오늘도 완료 기록이 없으면 연속 일수 초기화
    if (d.lastDate && d.lastDate !== today && d.lastDate !== prevDayKst(today)) streak = 0;
    return { today: today, games: games, done: done, streak: streak, best: +d.best || 0, lastDate: d.lastDate || '', total: games.length };
  }

  function markDaily(game, note, dateStr) {
    var today = todayKst();
    if (dateStr !== undefined && dateStr !== null && String(dateStr) !== today) {
      return getDaily();
    }
    var cur = getDaily();
    var firstToday = Object.keys(cur.done).length === 0;
    cur.done[game] = note || '완료';
    var streak = cur.streak;
    if (firstToday) {
      streak = (cur.lastDate === prevDayKst(today)) ? (streak + 1) : 1;
      cur.lastDate = today;
    }
    var best = Math.max(cur.best, streak);
    lsSet(DAILY_KEY, { date: today, done: cur.done, streak: streak, best: best, lastDate: cur.lastDate });
    syncHeaderBadges();
    return getDaily();
  }

  /* ---------- 6종 솔로·AI 마지막 사용 설정 & 최근 게임 기억 (온라인·비밀·데일리 제외) ---------- */
  function pickIn(val, list, def) {
    return list.indexOf(val) >= 0 ? val : def;
  }
  function sanitizeSoloEntry(game, mode, cfg, opts) {
    if (opts && (opts.online || opts.daily || opts.secret || opts.pw || opts.ph)) return null;
    var c = cfg && typeof cfg === 'object' ? cfg : {};
    if (c.online || c.daily || c.dailyDate || c.dailySeed || c.secret || c.pw || c.ph || c.pwOn) return null;
    if (game === 'math') {
      if (mode !== 'solo') return null;
      var L = pickIn(+c.L, [5, 6, 7, 8, 9], 6);
      var lv = pickIn(+c.lv, [1, 2, 3, 4], 1);
      if (lv === 4 && L < 7) lv = 3;
      var soloLim = pickIn(+c.soloLim, [0, 1, 2, 3, 4, 5], 3);
      return { game: 'math', mode: 'solo', cfg: { L: L, lv: lv, soloLim: soloLim } };
    }
    if (game === 'link') {
      if (mode !== 'ai' && mode !== 'puzzle') return null;
      var bn = pickIn(+c.bn, [7, 8, 9, 10, 12], 7);
      var sh = LINK_SHAPES[c.sh] ? c.sh : 'sq';
      var nb = pickIn(+c.nb, [0, 2, 4, 6, 8, 10, -1], 4);
      var diffLk = DIFF_LAB[c.diff] ? c.diff : 'normal';
      var limLk = pickIn(+c.lim, [3, 4, 5], 3);
      return { game: 'link', mode: mode, cfg: { bn: bn, sh: sh, nb: nb, diff: diffLk, lim: limLk } };
    }
    if (game === 'word') {
      if (mode !== 'ai') return null;
      var maxW = pickIn(+c.max, [2, 3, 4], 3);
      var diffW = DIFF_LAB[c.diff] ? c.diff : 'normal';
      var limW = pickIn(+c.lim, [3, 4, 5], 3);
      return { game: 'word', mode: 'ai', cfg: { max: maxW, diff: diffW, lim: limW } };
    }
    if (game === 'poker') {
      if (mode !== 'ai') return null;
      var maxP = pickIn(+c.max, [2, 3, 4], 2);
      var diffP = DIFF_LAB[c.diff] ? c.diff : 'normal';
      var rounds = pickIn(+(c.rounds !== undefined ? c.rounds : c.pkR), [3, 5, 7], 5);
      var memSec = pickIn(+(c.memSec !== undefined ? c.memSec : c.pkMem), [15, 20, 30], 20);
      return { game: 'poker', mode: 'ai', cfg: { max: maxP, diff: diffP, rounds: rounds, memSec: memSec } };
    }
    if (game === 'wall') {
      if (mode !== 'ai') return null;
      var maxWl = pickIn(+c.max, [2, 3], 2);
      var diffWl = DIFF_LAB[c.diff] ? c.diff : 'normal';
      var limWl = pickIn(+(c.lim !== undefined ? c.lim : c.wlLim), [1, 2, 3], 2);
      return { game: 'wall', mode: 'ai', cfg: { max: maxWl, diff: diffWl, lim: limWl } };
    }
    if (game === 'omok') {
      if (mode !== 'ai') return null;
      var diffOm = DIFF_LAB[c.diff] ? c.diff : 'normal';
      var limOm = pickIn(+(c.lim !== undefined ? c.lim : c.omLim), [1, 2, 3], 2);
      return { game: 'omok', mode: 'ai', cfg: { diff: diffOm, lim: limOm } };
    }
    if (game === 'cube') {
      if (mode !== 'ai' && mode !== 'solo') return null;
      var maxCb = mode === 'solo' ? 1 : pickIn(+c.max, [2, 3, 4], 2);
      var diffCb = DIFF_LAB[c.diff] ? c.diff : 'normal';
      var roundsCb = pickIn(+(c.rounds !== undefined ? c.rounds : c.cbR), [3, 5, 7], 5);
      var viewCb = (c.viewMode === 'rot' || c.cbView === 'rot') ? 'rot' : 'fix';
      var penCb = pickIn(+(c.penSec !== undefined ? c.penSec : c.cbPen), [10, 20], 20);
      return { game: 'cube', mode: mode, cfg: { max: maxCb, diff: diffCb, rounds: roundsCb, viewMode: viewCb, penSec: penCb } };
    }
    if (game === 'rect') {
      if (mode !== 'ai' && mode !== 'solo') return null;
      var maxRt = mode === 'solo' ? 1 : pickIn(+c.max, [2, 3, 4], 2);
      var diffRt = DIFF_LAB[c.diff] ? c.diff : 'normal';
      var roundsRt = pickIn(+(c.rounds !== undefined ? c.rounds : c.rtR), [3, 5, 7], 5);
      var smRaw = c.shapeMode || c.rtShape;
      var shapeRt = (smRaw === 'sq' || smRaw === 'irreg') ? smRaw : 'mix';
      var penRt = pickIn(+(c.penSec !== undefined ? c.penSec : c.rtPen), [10, 20], 20);
      return { game: 'rect', mode: mode, cfg: { max: maxRt, diff: diffRt, rounds: roundsRt, shapeMode: shapeRt, penSec: penRt } };
    }
    if (game === 'roulette') {
      if (mode !== 'ai') return null;
      var diffRr = DIFF_LAB[c.diff] ? c.diff : 'normal';
      var limRr = pickIn(+(c.lim !== undefined ? c.lim : c.rrLim), [30, 60, 90], 60);
      return { game: 'roulette', mode: 'ai', cfg: { diff: diffRr, lim: limRr } };
    }
    return null;
  }
  function loadPrefsStore() {
    var raw = lsGet(PREFS_KEY, null);
    var out = { games: {}, recent: null };
    if (!raw || typeof raw !== 'object') return out;
    if (raw.games && typeof raw.games === 'object') {
      GAMES.forEach(function (gm) {
        var g = raw.games[gm.id];
        if (!g || typeof g !== 'object') return;
        var clean = sanitizeSoloEntry(gm.id, g.mode, g.cfg || g);
        if (clean) out.games[gm.id] = clean;
      });
    }
    if (raw.recent && typeof raw.recent === 'object') {
      var rec = sanitizeSoloEntry(raw.recent.game, raw.recent.mode, raw.recent.cfg || raw.recent);
      if (rec) {
        rec.at = +raw.recent.at || 0;
        out.recent = rec;
      }
    }
    return out;
  }
  function saveGamePrefs(game, mode, cfg, opts) {
    var clean = sanitizeSoloEntry(game, mode, cfg, opts);
    if (!clean) return null;
    var st = loadPrefsStore();
    st.games[game] = clean;
    st.recent = { game: clean.game, mode: clean.mode, cfg: clean.cfg, at: Date.now() };
    lsSet(PREFS_KEY, st);
    return st.recent;
  }
  function getGamePrefs(game) {
    var st = loadPrefsStore();
    return st.games[game] || null;
  }
  function getRecentSolo() {
    return loadPrefsStore().recent;
  }
  function describeSolo(entry) {
    if (!entry || !entry.cfg) return null;
    var c = entry.cfg, g = entry.game, m = entry.mode;
    if (g === 'math') {
      var limT = c.soloLim ? (c.soloLim + '분') : '제한 없음';
      return {
        name: '수식신호등', modeLabel: '혼자하기',
        summary: c.L + '칸 · ' + c.lv + '단계 · ' + limT,
        short: '솔로 · ' + c.L + '칸 · ' + c.lv + '단계'
      };
    }
    if (g === 'link') {
      var shT = c.sh !== 'sq' && LINK_SHAPES[c.sh] ? (' ' + LINK_SHAPES[c.sh]) : '';
      var nbT = c.nb === -1 ? '랜덤' : (c.nb ? (c.nb + '개') : '없음');
      return {
        name: '컬러링크', modeLabel: m === 'puzzle' ? '퍼즐' : 'AI 대전',
        summary: c.bn + '×' + c.bn + shT + ' · 벽 ' + nbT + ' · ' + DIFF_LAB[c.diff] + (m === 'ai' ? (' · ' + c.lim + '분') : ''),
        short: (m === 'puzzle' ? '퍼즐' : 'AI') + ' · ' + c.bn + '×' + c.bn + ' · ' + DIFF_LAB[c.diff]
      };
    }
    if (g === 'word') {
      return {
        name: '히든워드', modeLabel: 'AI 대전',
        summary: c.max + '명 · ' + DIFF_LAB[c.diff] + ' · 힌트 ' + c.lim + '분',
        short: 'AI · ' + c.max + '명 · ' + DIFF_LAB[c.diff]
      };
    }
    if (g === 'poker') {
      return {
        name: '기억포커', modeLabel: 'AI 대전',
        summary: c.max + '명 · ' + c.rounds + '라운드 · 암기 ' + c.memSec + '초 · ' + DIFF_LAB[c.diff],
        short: 'AI · ' + c.max + '명 · ' + c.rounds + 'R · ' + DIFF_LAB[c.diff]
      };
    }
    if (g === 'wall') {
      return {
        name: '벽바둑', modeLabel: 'AI 대전',
        summary: c.max + '명 · ' + DIFF_LAB[c.diff] + ' · 차례 ' + c.lim + '분',
        short: 'AI · ' + c.max + '명 · ' + DIFF_LAB[c.diff]
      };
    }
    if (g === 'omok') {
      return {
        name: '포인트 오목', modeLabel: 'AI 대전',
        summary: DIFF_LAB[c.diff] + ' · 단계 ' + c.lim + '분',
        short: 'AI · ' + DIFF_LAB[c.diff] + ' · ' + c.lim + '분'
      };
    }
    if (g === 'cube') {
      var vmT = c.viewMode === 'rot' ? '3D 회전' : '고정 시점';
      return {
        name: '큐브 세기', modeLabel: m === 'solo' ? '타임어택' : 'AI 대전',
        summary: (m === 'solo' ? '1인' : (c.max + '명')) + ' · ' + DIFF_LAB[c.diff] + ' · ' + c.rounds + '라운드 · ' + vmT + ' · 오답 ' + c.penSec + '초',
        short: (m === 'solo' ? '솔로' : ('AI · ' + c.max + '명')) + ' · ' + DIFF_LAB[c.diff] + ' · ' + c.rounds + 'R'
      };
    }
    if (g === 'rect') {
      var smT = c.shapeMode === 'sq' ? '사각 판' : c.shapeMode === 'irreg' ? '울퉁불퉁 판' : '랜덤 판';
      return {
        name: '네모 세기', modeLabel: m === 'solo' ? '타임어택' : 'AI 대전',
        summary: (m === 'solo' ? '1인' : (c.max + '명')) + ' · ' + DIFF_LAB[c.diff] + ' · ' + smT + ' · ' + c.rounds + '라운드 · 오답 ' + c.penSec + '초',
        short: (m === 'solo' ? '솔로' : ('AI · ' + c.max + '명')) + ' · ' + DIFF_LAB[c.diff] + ' · ' + c.rounds + 'R'
      };
    }
    if (g === 'roulette') {
      return {
        name: '러시안 룰렛', modeLabel: 'AI 대전',
        summary: DIFF_LAB[c.diff] + ' · 차례 ' + c.lim + '초',
        short: 'AI · ' + DIFF_LAB[c.diff] + ' · ' + c.lim + '초'
      };
    }
    return null;
  }

  /* ---------- Web Audio 합성 효과음 ---------- */
  var actx = null;
  var isMuted = false;
  try { isMuted = typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1'; } catch (e) {}

  function ensureCtx() {
    if (typeof window === 'undefined') return null;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!actx) { try { actx = new AC(); } catch (e) { return null; } }
    if (actx && actx.state === 'suspended') { try { actx.resume(); } catch (e) {} }
    return actx;
  }

  function tone(freq, dur, type, vol, delay, endFreq) {
    var ctx = ensureCtx();
    if (!ctx) return;
    var now = ctx.currentTime + (delay || 0);
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol || 0.08, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(now); osc.stop(now + dur + 0.02);
  }

  function noiseBurst(dur, vol, delay, hpFreq) {
    var ctx = ensureCtx();
    if (!ctx) return;
    var now = ctx.currentTime + (delay || 0);
    var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var flt = ctx.createBiquadFilter();
    flt.type = 'highpass'; flt.frequency.value = hpFreq || 1200;
    var gain = ctx.createGain();
    gain.gain.setValueAtTime(vol || 0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(flt); flt.connect(gain); gain.connect(ctx.destination);
    src.start(now); src.stop(now + dur + 0.01);
  }

  function sfx(kind) {
    if (isMuted || typeof window === 'undefined') return;
    try {
      if (kind === 'tap') {
        tone(520, 0.045, 'triangle', 0.055, 0, 380);
      } else if (kind === 'stone') {
        // 바둑돌/말 '탁' 소리
        noiseBurst(0.035, 0.09, 0, 900);
        tone(290, 0.065, 'triangle', 0.11, 0, 120);
      } else if (kind === 'wall') {
        // 단단한 벽 설치 '톡' 소리
        noiseBurst(0.04, 0.07, 0, 600);
        tone(190, 0.085, 'square', 0.05, 0, 95);
      } else if (kind === 'break') {
        // 벽 부수기 충격음
        noiseBurst(0.14, 0.12, 0, 260);
        tone(150, 0.16, 'sawtooth', 0.08, 0, 55);
      } else if (kind === 'card') {
        // 카드 뒤집기/오픈 '쉭-탁'
        noiseBurst(0.055, 0.075, 0, 1800);
        tone(640, 0.05, 'sine', 0.04, 0.02, 860);
      } else if (kind === 'deal') {
        // 여러 장 카드 순차 딜링 효과음
        for (var i = 0; i < 4; i++) {
          noiseBurst(0.04, 0.05, i * 0.085, 1900);
          tone(500 + i * 65, 0.045, 'triangle', 0.035, i * 0.085, 620 + i * 65);
        }
      } else if (kind === 'bid') {
        // 비밀 배팅 잠금 '띠링'
        tone(660, 0.08, 'sine', 0.06, 0);
        tone(880, 0.12, 'sine', 0.07, 0.07);
      } else if (kind === 'turn') {
        // 내 차례 알림 차임
        tone(587, 0.11, 'sine', 0.07, 0);
        tone(880, 0.16, 'sine', 0.07, 0.1);
      } else if (kind === 'time-warning') {
        tone(900, 0.10, 'triangle', 0.10, 0);
        tone(1100, 0.14, 'triangle', 0.10, 0.16);
      } else if (kind === 'tick') {
        tone(980, 0.035, 'sine', 0.04, 0);
      } else if (kind === 'win') {
        // 상승 화음 승리 팡파르
        tone(523.25, 0.14, 'triangle', 0.08, 0);
        tone(659.25, 0.14, 'triangle', 0.08, 0.1);
        tone(783.99, 0.18, 'triangle', 0.09, 0.2);
        tone(1046.5, 0.32, 'triangle', 0.1, 0.31);
      } else if (kind === 'lose') {
        tone(392, 0.16, 'triangle', 0.06, 0);
        tone(329.6, 0.24, 'triangle', 0.06, 0.14);
      } else if (kind === 'react') {
        tone(740, 0.06, 'sine', 0.05, 0, 980);
      }
    } catch (e) {}
  }

  function muted() { return isMuted; }
  function toggleMute() {
    isMuted = !isMuted;
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(MUTE_KEY, isMuted ? '1' : '0'); } catch (e) {}
    syncHeaderBadges();
    if (!isMuted) sfx('tap');
    return isMuted;
  }

  /* ---------- 브라우저 탭 타이틀 차례 알림 ---------- */
  var baseTitle = '악마들의 계획';
  var turnTimer = null, turnFlag = false, turnOn = false, turnLabel = '내 차례!';

  function stopTitleBlink() {
    if (turnTimer) { clearInterval(turnTimer); turnTimer = null; }
    if (typeof document !== 'undefined') document.title = baseTitle;
  }
  var turnKey = '', deviceAlerts = false;
  try { deviceAlerts = localStorage.getItem('ssd-turn-alerts') === '1' || localStorage.getItem('ssd-link-alerts') === '1'; } catch (e) {}
  function linkAlertsSupported() {
    return typeof Notification !== 'undefined' && typeof navigator !== 'undefined' && !!navigator.serviceWorker && typeof Notification.requestPermission === 'function';
  }
  function linkAlertsEnabled() { return deviceAlerts && linkAlertsSupported() && Notification.permission === 'granted'; }
  function closeLinkAlert() {
    if (!linkAlertsSupported() || !deviceAlerts) return;
    navigator.serviceWorker.getRegistration().then(function (r) {
      if (!r || !r.getNotifications) return;
      return Promise.all([r.getNotifications({ tag: 'ssd-turn' }), r.getNotifications({ tag: 'ssd-link-turn' })]).then(function (lists) {
        lists.forEach(function (items) { items.forEach(function (n) { n.close(); }); });
      });
    }).catch(function () {});
  }
  async function toggleLinkAlerts() {
    if (!linkAlertsSupported()) return;
    if (linkAlertsEnabled()) {
      closeLinkAlert(); deviceAlerts = false;
    } else {
      try {
        var permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
        if (permission !== 'granted') { showToast('기기 알림을 받으려면 사이트 알림을 허용해 주세요.'); return; }
        deviceAlerts = true;
      } catch (err) { showToast('이 브라우저에서는 기기 알림을 켤 수 없어요.'); return; }
    }
    try {
      localStorage.setItem('ssd-turn-alerts', deviceAlerts ? '1' : '0');
      localStorage.setItem('ssd-link-alerts', deviceAlerts ? '1' : '0');
    } catch (e) {}
    syncHeaderBadges();
    showToast(deviceAlerts ? '다른 화면을 보는 동안 내 차례를 알려드려요.' : '기기 차례 알림을 껐어요.');
    if (root.SSDLink && root.SSDLink.active()) root.SSDLink.render();
  }
  function setTurnAlert(active, label, key, title) {
    if (typeof document === 'undefined') return;
    if (turnKey && !key) closeLinkAlert();
    var changed = key && key !== turnKey;
    turnKey = key || '';
    if (!active) { turnOn = false; stopTitleBlink(); return; }
    turnLabel = label || '내 차례!';
    var newly = !turnOn;
    turnOn = true;
    if (changed) {
      sfx('turn');
      if (!document.hidden) showToast(turnLabel, 'ok');
      else if (linkAlertsEnabled()) {
        var notifTitle = title || (turnLabel.indexOf(' · ') > 0 ? turnLabel.split(' · ')[0] : '악마들의 계획');
        navigator.serviceWorker.ready.then(function (r) {
          if (turnKey === key && document.hidden && linkAlertsEnabled()) {
            return r.showNotification(notifTitle, { body: turnLabel, tag: 'ssd-turn', silent: isMuted,
              icon: './icons/icon-192.png', data: { url: location.pathname } });
          }
        }).catch(function () {});
      }
    }
    if (document.hidden) {
      if (newly && !key) sfx('turn');
      if (!turnTimer) {
        turnFlag = true;
        document.title = '● ' + turnLabel + ' · ' + baseTitle;
        turnTimer = setInterval(function () {
          if (!document.hidden || !turnOn) { stopTitleBlink(); return; }
          turnFlag = !turnFlag;
          document.title = turnFlag ? ('● ' + turnLabel + ' · ' + baseTitle) : baseTitle;
        }, 1200);
      }
    } else {
      stopTitleBlink();
    }
  }

  /* ---------- 온라인 채팅·퀵 리액션(1분당 3회) · 공용 잠시 멈춤(1회 · 최대 1분) ---------- */
  var activeRoom = null, unsubEv = null, unsubPause = null, nameFn = function () { return '플레이어'; };
  var chatLog = [], chatOpen = false, chatTickIv = null;
  var pauseCtx = null, pauseState = null, pauseTickIv = null, onPauseShift = null, pendingRemotePause = null;
  var pauseUsed = {};

  function loadPauseStore() {
    try {
      if (typeof sessionStorage === 'undefined') return null;
      var raw = sessionStorage.getItem(PAUSE_KEY);
      var obj = raw ? JSON.parse(raw) : null;
      if (obj && obj.used && typeof obj.used === 'object') pauseUsed = obj.used;
      return obj;
    } catch (e) { return null; }
  }
  function savePauseStore() {
    try {
      if (typeof sessionStorage === 'undefined') return;
      var keys = Object.keys(pauseUsed);
      if (keys.length > 40) {
        var keep = {};
        keys.slice(-40).forEach(function (k) { keep[k] = 1; });
        pauseUsed = keep;
      }
      var act = pauseState ? {
        id: pauseState.id, gk: pauseState.gk, by: pauseState.by, nm: pauseState.nm,
        isMine: pauseState.isMine, startedAt: pauseState.startedAt, endAt: pauseState.endAt
      } : null;
      sessionStorage.setItem(PAUSE_KEY, JSON.stringify({ used: pauseUsed, active: act }));
    } catch (e) {}
  }
  loadPauseStore();

  function fmtPause(ms) {
    var sec = Math.ceil(Math.max(0, ms) / 1000);
    var m = Math.floor(sec / 60), s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }
  function isPaused() {
    if (!pauseState) return false;
    if (Date.now() >= pauseState.endAt) {
      finishPause(true);
      return false;
    }
    return true;
  }
  function syncPauseBtn() {
    if (typeof document === 'undefined') return;
    var btn = document.getElementById('pauseBtn');
    if (!btn) return;
    if (!pauseCtx || !pauseCtx.gk || !pauseCtx.canPause || pauseCtx.isSpec) {
      btn.hidden = true;
      return;
    }
    var used = !!pauseUsed[pauseCtx.gk];
    btn.hidden = false;
    btn.disabled = used || !!pauseState;
    btn.classList.toggle('used', used);
    btn.innerHTML = used ? '⏸ 멈춤 완료' : '⏸ 멈춤<em>1</em>';
    btn.title = used ? '이 게임의 잠시 멈춤(1회)을 이미 사용했습니다' : '잠시 멈춤 (1회 · 최대 1분)';
  }
  function renderPauseMask() {
    if (typeof document === 'undefined') return;
    var mask = document.getElementById('uxPauseMask');
    if (!pauseState) {
      if (mask) mask.hidden = true;
      if (document.body && document.body.classList) document.body.classList.remove('ux-paused');
      return;
    }
    if (!mask) {
      if (!document.createElement || !document.body || !document.body.appendChild) return;
      mask = document.createElement('div');
      mask.id = 'uxPauseMask';
      mask.className = 'ux-pmask';
      if (mask.setAttribute) {
        mask.setAttribute('role', 'dialog');
        mask.setAttribute('aria-modal', 'true');
        mask.setAttribute('aria-label', '게임 잠시 멈춤');
      }
      document.body.appendChild(mask);
      if (mask.addEventListener) {
        mask.addEventListener('click', function (e) {
          if (e.target && e.target.closest && e.target.closest('[data-uxresume]')) {
            resumePause();
          }
        });
      }
    }
    var rem = Math.max(0, pauseState.endAt - Date.now());
    var pct = Math.max(0, Math.min(100, (rem / PAUSE_MAX_MS) * 100));
    var whoTxt = pauseState.nm ? (esc(pauseState.nm) + ' 님이 게임을 잠시 멈췄습니다') : '게임을 잠시 멈췄습니다';
    var actHtml = pauseState.isMine
      ? '<button type="button" class="go ux-presume" id="uxResumeBtn" data-uxresume="1">지금 재개하기</button>'
      : '<div class="ux-pwait">요청한 플레이어가 재개하거나 1분 후 자동 재개됩니다</div>';
    var sig = pauseState.id + '|' + (pauseState.isMine ? 1 : 0);
    if (mask._sig !== sig) {
      mask._sig = sig;
      mask.innerHTML = '<div class="ux-pcard">'
        + '<div class="ux-pico" aria-hidden="true"><svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg></div>'
        + '<p class="ux-pttl">잠시 멈춤</p>'
        + '<p class="ux-pwho">' + whoTxt + '</p>'
        + '<div class="ux-ptm" id="uxPauseTime">' + fmtPause(rem) + '</div>'
        + '<div class="ux-pbar"><i id="uxPauseBar" style="width:' + pct.toFixed(1) + '%"></i></div>'
        + '<small class="ux-pnote">화면이 가려지며 양쪽 모두 조작할 수 없습니다 · 최대 1분</small>'
        + actHtml + '</div>';
    } else {
      var tm = document.getElementById('uxPauseTime');
      if (tm) { tm.textContent = fmtPause(rem); tm.classList.toggle('low', rem <= 10000); }
      var bar = document.getElementById('uxPauseBar');
      if (bar) { bar.style.width = pct.toFixed(1) + '%'; bar.classList.toggle('low', rem <= 10000); }
    }
    mask.hidden = false;
    if (document.body && document.body.classList) document.body.classList.add('ux-paused');
  }
  function activatePause(st) {
    pauseState = st;
    savePauseStore();
    if (typeof document !== 'undefined' && document.activeElement && document.activeElement.blur) {
      try { document.activeElement.blur(); } catch (e) {}
    }
    sfx('tap');
    renderPauseMask();
    syncPauseBtn();
    if (pauseTickIv) clearInterval(pauseTickIv);
    pauseTickIv = setInterval(function () {
      if (!pauseState) { clearInterval(pauseTickIv); pauseTickIv = null; return; }
      var rem = pauseState.endAt - Date.now();
      if (rem <= 0) {
        if (pauseState.isMine && activeRoom && activeRoom.setPause) {
          activeRoom.setPause({ id: pauseState.id, gk: pauseState.gk, by: pauseState.by, nm: pauseState.nm, on: false });
        }
        finishPause(true);
        return;
      }
      renderPauseMask();
    }, 100);
  }
  function finishPause(shift) {
    if (!pauseState) return;
    var prev = pauseState;
    pauseState = null;
    if (pauseTickIv) { clearInterval(pauseTickIv); pauseTickIv = null; }
    savePauseStore();
    renderPauseMask();
    syncPauseBtn();
    var dt = Math.max(0, Math.min(PAUSE_MAX_MS + 5000, Date.now() - prev.startedAt));
    if (shift && dt > 0 && typeof onPauseShift === 'function') {
      try { onPauseShift(dt); } catch (e) {}
    }
    if (shift) {
      sfx('turn');
      showToast('잠시 멈춤이 해제되었어요', 'ok');
    }
  }
  function handleRemotePause(p, sameTab, skew) {
    if (!p || typeof p !== 'object' || !p.gk) return;
    if (!p.on) {
      if (pendingRemotePause && pendingRemotePause.p && pendingRemotePause.p.gk === p.gk) pendingRemotePause = null;
      if (pauseState && pauseState.gk === p.gk && (!p.id || pauseState.id === p.id)) finishPause(true);
      return;
    }
    if (!pauseCtx || pauseCtx.gk !== p.gk) {
      pendingRemotePause = { p: p, sameTab: sameTab, skew: skew || 0, at: Date.now() };
      return;
    }
    var now = Date.now();
    var rem = sameTab
      ? ((+p.endT || now + PAUSE_MAX_MS) - now)
      : Math.min(PAUSE_MAX_MS, ((+p.endT || now + PAUSE_MAX_MS) + (skew || 0)) - now);
    if (rem <= 400) return;
    var kept = !pauseState && (loadPauseStore() || {}).active;
    // 새로고침하기 전부터 멈춰 있던 같은 멈춤이면 처음 멈춘 시각부터 잰다
    var since = kept && kept.id === p.id && +kept.startedAt > 0 ? Math.min(now, +kept.startedAt) : now;
    var isMine = !!(pauseCtx.pid && p.by && p.by === pauseCtx.pid);
    if (isMine) { pauseUsed[p.gk] = 1; savePauseStore(); }
    if (pauseState && pauseState.id === p.id) { syncPauseBtn(); return; }
    activatePause({
      id: String(p.id || (p.by + '_' + now)),
      gk: p.gk,
      by: String(p.by || ''),
      nm: String(p.nm || '').slice(0, 8),
      isMine: isMine,
      startedAt: since,
      endAt: now + rem
    });
  }
  function syncPauseContext(ctx) {
    pauseCtx = ctx && ctx.gk ? ctx : null;
    if (pauseState && (!pauseCtx || pauseCtx.gk !== pauseState.gk)) {
      finishPause(false);
    }
    if (!pauseState && pauseCtx && !activeRoom) {
      var stored = loadPauseStore();
      var act = stored && stored.active;
      if (act && act.gk === pauseCtx.gk && (+act.endAt || 0) > Date.now() + 400) {
        activatePause({
          id: act.id, gk: act.gk, by: act.by, nm: act.nm, isMine: true,
          startedAt: Math.min(Date.now(), +act.startedAt || Date.now()), endAt: Math.min(Date.now() + PAUSE_MAX_MS, +act.endAt)
        });
      }
    }
    if (!pauseState && pauseCtx && pendingRemotePause) {
      if (Date.now() - pendingRemotePause.at < 12000 && pendingRemotePause.p && pendingRemotePause.p.gk === pauseCtx.gk) {
        var pend = pendingRemotePause;
        pendingRemotePause = null;
        handleRemotePause(pend.p, pend.sameTab, pend.skew);
      } else if (Date.now() - pendingRemotePause.at >= 12000) {
        pendingRemotePause = null;
      }
    }
    syncPauseBtn();
  }
  function requestPause() {
    if (!pauseCtx || !pauseCtx.gk || !pauseCtx.canPause || pauseCtx.isSpec) return false;
    if (isPaused()) return false;
    if (pauseUsed[pauseCtx.gk]) {
      showToast('잠시 멈춤은 게임당 1회만 사용할 수 있어요', 'bad');
      syncPauseBtn();
      return false;
    }
    var now = Date.now();
    var nm = String(pauseCtx.name || (nameFn && nameFn()) || '플레이어').slice(0, 8);
    var pid = String(pauseCtx.pid || 'local');
    var id = pid + '_' + now;
    pauseUsed[pauseCtx.gk] = 1;
    var payload = { id: id, gk: pauseCtx.gk, by: pid, nm: nm, startT: now, endT: now + PAUSE_MAX_MS, on: true };
    if (activeRoom && activeRoom.setPause) activeRoom.setPause(payload);
    activatePause({ id: id, gk: pauseCtx.gk, by: pid, nm: nm, isMine: true, startedAt: now, endAt: now + PAUSE_MAX_MS });
    return true;
  }
  function resumePause() {
    if (!pauseState || !pauseState.isMine) return false;
    if (activeRoom && activeRoom.setPause) {
      activeRoom.setPause({ id: pauseState.id, gk: pauseState.gk, by: pauseState.by, nm: pauseState.nm, on: false });
    }
    finishPause(true);
    return true;
  }
  function setPauseHandler(fn) {
    onPauseShift = typeof fn === 'function' ? fn : null;
  }
  function resetPauseState() {
    pendingRemotePause = null;
    if (pauseState) finishPause(false);
    pauseUsed = {};
    savePauseStore();
    syncPauseBtn();
  }

  function showToast(text, cls) {
    if (typeof document === 'undefined') return;
    var wrap = document.getElementById('uxToasts');
    if (!wrap) {
      if (!document.createElement || !document.body || !document.body.appendChild) return;
      wrap = document.createElement('div');
      wrap.id = 'uxToasts';
      wrap.className = 'ux-toasts';
      document.body.appendChild(wrap);
    }
    if (!wrap.appendChild) return;
    var item = document.createElement('div');
    item.className = 'ux-toast' + (cls ? ' ' + cls : '');
    item.textContent = text;
    wrap.appendChild(item);
    setTimeout(function () {
      item.classList.add('out');
      setTimeout(function () { if (item.parentNode) item.parentNode.removeChild(item); }, 280);
    }, 2400);
  }

  function pruneChatLog(now) {
    now = typeof now === 'number' ? now : Date.now();
    var cut = now - CHAT_WINDOW_MS;
    while (chatLog.length && chatLog[0] <= cut) chatLog.shift();
  }
  function chatQuota(now) {
    now = typeof now === 'number' ? now : Date.now();
    pruneChatLog(now);
    var left = Math.max(0, CHAT_LIMIT - chatLog.length);
    var waitMs = left > 0 ? 0 : Math.max(0, CHAT_WINDOW_MS - (now - chatLog[0]));
    return { limit: CHAT_LIMIT, used: chatLog.length, left: left, waitMs: waitMs, waitSec: Math.ceil(waitMs / 1000) };
  }
  function resetChatQuota() {
    chatLog = [];
    if (chatTickIv) { clearInterval(chatTickIv); chatTickIv = null; }
    syncChatUi();
  }
  function ensureChatTicker() {
    if (chatTickIv || !chatLog.length) return;
    chatTickIv = setInterval(function () {
      pruneChatLog();
      syncChatUi();
      if (!chatLog.length && chatTickIv) { clearInterval(chatTickIv); chatTickIv = null; }
    }, 1000);
  }
  function consumeChatQuota() {
    var now = Date.now();
    var q = chatQuota(now);
    if (q.left <= 0) {
      showToast('채팅은 1분에 ' + CHAT_LIMIT + '번만 보낼 수 있어요 (' + q.waitSec + '초 후 가능)', 'bad');
      syncChatUi();
      return false;
    }
    chatLog.push(now);
    ensureChatTicker();
    syncChatUi();
    return true;
  }

  function showChat(sender, text, avId, opts) {
    opts = opts || {};
    var msg = String(text || '').trim().slice(0, CHAT_MAX_LEN);
    if (!msg) return;
    sfx('react');
    if (typeof document === 'undefined') return;
    var wrap = document.getElementById('uxToasts');
    if (!wrap) {
      if (!document.createElement || !document.body || !document.body.appendChild) return;
      wrap = document.createElement('div');
      wrap.id = 'uxToasts';
      wrap.className = 'ux-toasts';
      document.body.appendChild(wrap);
    }
    if (!wrap.appendChild) return;
    // 화면에 계속 쌓이지 않게 채팅 카드는 최대 2개까지만 동시 표시
    if (wrap.querySelectorAll) {
      var prev = wrap.querySelectorAll('.ux-chat-card');
      for (var i = 0; i <= prev.length - 2; i++) {
        if (prev[i] && prev[i].parentNode) prev[i].parentNode.removeChild(prev[i]);
      }
    }
    var isRemote = opts.isRemote !== false;
    var isEmoji = !!opts.isEmoji;
    var item = document.createElement('div');
    item.className = 'ux-toast ux-chat-card' + (isRemote ? ' remote' : ' mine') + (isEmoji ? ' emoji' : '');
    item.innerHTML = '<div class="ux-chat-head">' + avatarHtml(avId, sender, 'sm')
      + '<span class="ux-chat-id">' + esc(sender ? sender + ' 님' : '플레이어') + '</span>'
      + (isRemote ? '<em class="ux-chat-tag">채팅</em>' : '<em class="ux-chat-tag mine">보냄</em>')
      + '</div><div class="ux-chat-body">' + esc(msg) + '</div>';
    wrap.appendChild(item);
    setTimeout(function () {
      item.classList.add('out');
      setTimeout(function () { if (item.parentNode) item.parentNode.removeChild(item); }, 280);
    }, isRemote ? 3600 : 2400);
  }

  function showReact(sender, emoji, avId, isRemote) {
    showChat(sender, String(emoji || '').slice(0, 6), avId, { isEmoji: true, isRemote: isRemote !== false });
  }

  function syncChatUi() {
    if (typeof document === 'undefined') return;
    var bar = document.getElementById('uxReactBar');
    if (!bar) return;
    var q = chatQuota();
    var tg = bar.querySelector ? bar.querySelector('[data-uxchat="toggle"]') : null;
    var pop = bar.querySelector ? bar.querySelector('.ux-cpop') : null;
    var qEl = bar.querySelector ? bar.querySelector('.ux-cquota') : null;
    var inp = document.getElementById('uxChatIn');
    var snd = bar.querySelector ? bar.querySelector('[data-uxchat="send"]') : null;
    var rbtns = bar.querySelectorAll ? bar.querySelectorAll('[data-uxrx]') : [];
    if (tg) {
      tg.classList.toggle('open', chatOpen);
      tg.classList.toggle('cool', q.left <= 0);
      var cntEl = tg.querySelector ? tg.querySelector('.ux-ctog-cnt') : null;
      if (cntEl) cntEl.textContent = q.left > 0 ? (q.left + '/' + CHAT_LIMIT) : (q.waitSec + '초');
    }
    if (pop) pop.hidden = !chatOpen;
    if (qEl) {
      qEl.textContent = q.left > 0 ? ('1분당 ' + CHAT_LIMIT + '회 · 남음 ' + q.left + '/' + CHAT_LIMIT) : ('제한 도달 · ' + q.waitSec + '초 후 가능');
      qEl.classList.toggle('cool', q.left <= 0);
    }
    if (inp) inp.disabled = q.left <= 0;
    if (snd) snd.disabled = q.left <= 0;
    for (var i = 0; i < rbtns.length; i++) rbtns[i].disabled = q.left <= 0;
  }

  function setChatOpen(flag, focusInput) {
    chatOpen = !!flag && !!activeRoom;
    syncChatUi();
    if (chatOpen && focusInput && typeof document !== 'undefined') {
      var inp = document.getElementById('uxChatIn');
      if (inp && !inp.disabled && inp.focus) try { inp.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  function updateReactBar() {
    if (typeof document === 'undefined') return;
    var bar = document.getElementById('uxReactBar');
    if (!activeRoom) {
      chatOpen = false;
      if (bar) bar.hidden = true;
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'uxReactBar';
      bar.className = 'ux-rbar';
      bar.innerHTML = '<div class="ux-cpop" hidden>'
        + '<div class="ux-cpop-hd"><b>채팅 · 리액션</b><span class="ux-cquota"></span><button type="button" class="ux-cx" data-uxchat="close" aria-label="채팅 닫기">✕</button></div>'
        + '<div class="ux-rxrow">' + REACTS.map(function (r) {
          return '<button type="button" class="ux-rbtn" data-uxrx="' + r + '" aria-label="리액션 ' + r + '">' + r + '</button>';
        }).join('') + '</div>'
        + '<div class="ux-cform"><input id="uxChatIn" class="ux-cin" type="text" maxlength="' + CHAT_MAX_LEN + '" placeholder="짧은 메시지 (최대 ' + CHAT_MAX_LEN + '자)" autocomplete="off"><button type="button" class="ux-csend" data-uxchat="send">전송</button></div>'
        + '</div>'
        + '<button type="button" class="ux-ctog" data-uxchat="toggle" aria-label="채팅 열기"><span class="ux-ctog-ic" aria-hidden="true">💬</span><span class="ux-ctog-txt">채팅</span><em class="ux-ctog-cnt"></em></button>';
      document.body.appendChild(bar);
      bar.addEventListener('click', function (e) {
        if (e.stopPropagation) e.stopPropagation();
        if (!e.target || !e.target.closest) return;
        var rx = e.target.closest('[data-uxrx]');
        if (rx && !rx.disabled) { sendReact(rx.dataset.uxrx); return; }
        var ac = e.target.closest('[data-uxchat]');
        if (!ac) return;
        var act = ac.dataset.uxchat;
        if (act === 'toggle') {
          // 터치로 열 때는 리액션을 먼저 보여 주고 입력창을 탭할 때만 키패드를 띄운다.
          var focusInput = e.pointerType === 'mouse' || (!e.pointerType && !navigator.maxTouchPoints);
          setChatOpen(!chatOpen, focusInput);
        } else if (act === 'close') setChatOpen(false);
        else if (act === 'send') {
          var inp = document.getElementById('uxChatIn');
          if (inp && sendChat(inp.value)) inp.value = '';
        }
      });
      var inpEl = document.getElementById('uxChatIn');
      if (inpEl && inpEl.addEventListener) {
        inpEl.addEventListener('keydown', function (e) {
          if (e.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            if (e.stopPropagation) e.stopPropagation();
            if (sendChat(inpEl.value)) inpEl.value = '';
          } else if (e.key === 'Escape') {
            e.preventDefault();
            if (e.stopPropagation) e.stopPropagation();
            setChatOpen(false);
          }
        });
      }
      if (document.addEventListener) {
        document.addEventListener('click', function (e) {
          if (!chatOpen) return;
          if (e.target && ((bar.contains && bar.contains(e.target)) || (e.target.closest && e.target.closest('#uxReactBar')))) return;
          setChatOpen(false);
        });
      }
    }
    bar.hidden = false;
    syncChatUi();
  }

  function sendReact(emoji) {
    if (!activeRoom || !activeRoom.emit) return false;
    var em = String(emoji || '').trim().slice(0, 6);
    if (!em) return false;
    if (!consumeChatQuota()) return false;
    var nm = String((nameFn && nameFn()) || '플레이어').slice(0, 8);
    var av = getAvatar();
    activeRoom.emit({ t: 'rx', n: nm, e: em, a: av });
    showReact(nm, em, av, false);
    setChatOpen(false);
    return true;
  }

  function sendChat(text) {
    if (!activeRoom || !activeRoom.emit) return false;
    var msg = String(text || '').trim().slice(0, CHAT_MAX_LEN);
    if (!msg) return false;
    if (!consumeChatQuota()) return false;
    var nm = String((nameFn && nameFn()) || '플레이어').slice(0, 8);
    var av = getAvatar();
    activeRoom.emit({ t: 'chat', n: nm, m: msg, a: av });
    showChat(nm, msg, av, { isEmoji: false, isRemote: false });
    setChatOpen(false);
    return true;
  }

  function bindRoom(room, getName) {
    unbindRoom();
    if (!room || !room.onEvent) return;
    activeRoom = room;
    if (typeof getName === 'function') nameFn = getName;
    unsubEv = room.onEvent(function (data, sameTab) {
      if (sameTab || !data) return;
      if (data.t === 'rx') {
        showReact(String(data.n || '').slice(0, 8), String(data.e || '').slice(0, 6), validAv(data.a), true);
      } else if (data.t === 'chat') {
        showChat(String(data.n || '').slice(0, 8), String(data.m || '').slice(0, CHAT_MAX_LEN), validAv(data.a), { isEmoji: false, isRemote: true });
      }
    });
    if (room.onPause) {
      unsubPause = room.onPause(function (p, sameTab, skew) {
        handleRemotePause(p, sameTab, skew);
      });
    }
    updateReactBar();
  }
  function unbindRoom(room) {
    if (room && activeRoom && activeRoom !== room) return;
    if (unsubEv) { try { unsubEv(); } catch (e) {} unsubEv = null; }
    if (unsubPause) { try { unsubPause(); } catch (e) {} unsubPause = null; }
    activeRoom = null;
    chatOpen = false;
    pendingRemotePause = null;
    if (pauseState) finishPause(false);
    updateReactBar();
  }

  /* ---------- 결과 텍스트 클립보드 공유 ---------- */
  function copyShare(text, okMsg) {
    if (!text) return Promise.resolve(false);
    var done = function (ok) {
      if (ok) { sfx('tap'); showToast(okMsg || '결과를 복사했어요! 카톡·디스코드에 붙여넣으세요', 'ok'); }
      else showToast('복사에 실패했어요', 'bad');
      return ok;
    };
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return done(true); }, function () {
        return done(fallbackCopy(text));
      });
    }
    return Promise.resolve(done(fallbackCopy(text)));
  }
  /* 초대 링크: 폰은 공유 창, 그 밖에는 주소 복사. 복사도 안 되면 say 로 주소를 화면에 보여 준다.
     공유 창은 누른 순간에 바로 불러야 열리므로 이 함수 앞에 기다리는 일을 넣지 않는다 */
  function inviteFriend(game, url, say) {
    var copy = function () {
      return copyShare(url, '초대 링크를 복사했어요. 친구에게 붙여 넣어 보내세요').then(function (ok) { if (!ok) say(url); return ok; });
    };
    if (!navigator.share || !window.matchMedia || !window.matchMedia('(pointer:coarse)').matches) return copy();
    return navigator.share({ title: '악마들의 계획', text: '악마들의 계획에서 당신을 초대합니다 · ' + game, url: url }).then(function () { return true; }, function (e) {
      // 취소했거나(AbortError) 공유 창이 이미 떠 있으면(InvalidStateError) 아무 일도 하지 않는다
      return e && (e.name === 'AbortError' || e.name === 'InvalidStateError') ? false : copy();
    });
  }
  function fallbackCopy(text) {
    if (typeof document === 'undefined') return false;
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  /* ---------- 헤더 배지 · 모달 UI (전적 · 데일리 챌린지) ---------- */
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var SVG_VOL_ON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
  var SVG_VOL_OFF = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
  var SVG_BELL_ON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
  var SVG_BELL_OFF = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
  function syncHeaderBadges() {
    if (typeof document === 'undefined') return;
    var ab = document.getElementById('alertBtn');
    if (ab) {
      var sup = linkAlertsSupported(), onA = linkAlertsEnabled();
      ab.hidden = !sup;
      if (sup) {
        ab.classList.toggle('done', onA);
        ab.innerHTML = onA ? SVG_BELL_ON : SVG_BELL_OFF;
        ab.title = onA ? '기기 차례 알림 켜짐 (누르면 끄기)' : '기기 차례 알림 끄기 상태 (누르면 켜기)';
        if (ab.setAttribute) ab.setAttribute('aria-pressed', onA ? 'true' : 'false');
      }
    }
    var mb = document.getElementById('muteBtn');
    if (mb) {
      mb.innerHTML = isMuted ? SVG_VOL_OFF : SVG_VOL_ON;
      mb.title = isMuted ? '효과음 켜기' : '효과음 끄기';
      if (mb.setAttribute) mb.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
    }
    var db = document.getElementById('dailyBtn');
    if (db) {
      var dl = getDaily();
      var dList = dl.games || dailyGamesFor(dl.today);
      var cnt = dList.filter(function (id) { return !!dl.done[id]; }).length;
      var tot = dList.length;
      db.classList.toggle('done', cnt >= tot);
      db.innerHTML = '<span>오늘의 문제</span>' + (cnt > 0 ? '<em>' + cnt + '/' + tot + '</em>' : '<i class="ux-dot"></i>');
    }
  }

  function ensureModal(id) {
    var el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id; el.className = 'pop'; el.hidden = true;
      document.body.appendChild(el);
    }
    return el;
  }

  function openResetConfirm(onConfirm) {
    if (typeof document === 'undefined') return;
    var cf = ensureModal('uxConfirmPop');
    cf.className = 'pop ux-cfpop';
    cf.innerHTML = '<div class="popin ux-pop" role="dialog" aria-modal="true" aria-label="전적 초기화 확인">'
      + '<p class="rttl">전적을 초기화할까요?</p>'
      + '<small style="text-align:center;line-height:1.5">저장된 9개 게임의 승·무·패, 연승, AI 격파 기록이 모두 삭제되며 되돌릴 수 없어요.</small>'
      + '<div class="popacts">'
      + '<button type="button" class="go ux-danger" data-uxcf="yes">초기화하기</button>'
      + '<button type="button" class="ghost" data-uxcf="no">취소</button>'
      + '</div></div>';
    cf.onclick = function (e) {
      if (e.target === cf || (e.target.closest && e.target.closest('[data-uxcf="no"]'))) {
        cf.hidden = true;
        return;
      }
      if (e.target.closest && e.target.closest('[data-uxcf="yes"]')) {
        cf.hidden = true;
        if (typeof onConfirm === 'function') onConfirm();
      }
    };
    cf.hidden = false;
  }

  function openStats(onReset) {
    if (typeof document === 'undefined') return;
    sfx('tap');
    var st = getStats(), dl = getDaily();
    var totW = 0, totL = 0, totD = 0;
    var rows = GAMES.map(function (gm) {
      var x = st.g[gm.id];
      totW += x.w; totL += x.l; totD += x.d;
      var tot = x.w + x.l + x.d;
      var rate = tot ? Math.round(x.w / tot * 100) + '%' : '-';
      var badges = gm.id === 'math' ? '' : '<span class="ux-bdgs">' + ['easy', 'normal', 'hard'].map(function (lv) {
        var lab = lv === 'easy' ? '쉬움' : lv === 'normal' ? '보통' : '어려움';
        return '<span class="ux-bdg' + (x.ai[lv] > 0 ? ' on' : '') + '">' + lab + (x.ai[lv] > 0 ? ' ✓' : '') + '</span>';
      }).join('') + '</span>';
      return '<div class="ux-srow"><div class="ux-st"><span class="ux-sn"><b>' + gm.name + '</b></span><span class="ux-sv">'
        + x.w + '승 ' + x.d + '무 ' + x.l + '패 <em>(' + rate + ')</em></span></div>'
        + '<div class="ux-sb"><small>연승 ' + x.streak + ' · 최고 ' + x.best + '</small>' + badges + '</div></div>';
    }).join('');
    var totAll = totW + totL + totD;
    var totRate = totAll ? Math.round(totW / totAll * 100) + '%' : '-';
    var el = ensureModal('uxStatsPop');
    el.innerHTML = '<div class="popin ux-pop" role="dialog" aria-modal="true" aria-label="내 전적">'
      + '<p class="rttl">내 전적 · AI 기록</p>'
      + '<div class="ux-sum"><span>총 <b>' + totAll + '전</b></span><span>승률 <b>' + totRate + '</b></span><span>데일리 연속 <b>' + dl.streak + '일</b></span></div>'
      + '<div class="ux-slist">' + rows + '</div>'
      + '<div class="popacts"><button type="button" class="ghost sm" data-uxst="reset">전적 초기화</button><button type="button" class="go" data-uxst="close">닫기</button></div></div>';
    el.onclick = function (e) {
      if (e.target === el || e.target.closest('[data-uxst="close"]')) { el.hidden = true; return; }
      if (e.target.closest('[data-uxst="reset"]')) {
        openResetConfirm(function () {
          lsSet(STATS_KEY, defaultStats());
          showToast('전적이 초기화됐어요');
          if (onReset) onReset();
          openStats(onReset);
        });
      }
    };
    el.hidden = false;
  }

  function openDaily(launchers) {
    if (typeof document === 'undefined') return;
    sfx('tap');
    var dl = getDaily();
    var games = dl.games || dailyGamesFor(dl.today);
    var listHtml = games.map(function (id) {
      var it = DAILY_META[id];
      if (!it) return '';
      var done = dl.done[it.id];
      return '<button type="button" class="ux-dcard' + (done ? ' done' : '') + '" data-uxdl="' + it.id + '">'
        + '<span class="ux-dt"><b>' + it.name + (done ? ' <em>완료 · ' + esc(done) + '</em>' : '') + '</b><small>' + it.desc + '</small></span>'
        + '<span class="ux-dgo">' + (done ? '다시 도전' : '시작') + '</span></button>';
    }).join('');
    var el = ensureModal('uxDailyPop');
    el.innerHTML = '<div class="popin ux-pop" role="dialog" aria-modal="true" aria-label="오늘의 데일리 챌린지">'
      + '<p class="rttl">오늘의 문제 · 3종 단판</p>'
      + '<small>' + esc(dl.today) + ' (KST) 매일 3게임 로테이션 · 연속 달성 <b>' + dl.streak + '일</b> (최고 ' + dl.best + '일)</small>'
      + '<div class="ux-dlist">' + listHtml + '</div>'
      + '<div class="popacts"><button type="button" class="ghost" data-uxdl="close">닫기</button></div></div>';
    el.onclick = function (e) {
      if (e.target === el || e.target.closest('[data-uxdl="close"]')) { el.hidden = true; return; }
      var b = e.target.closest('[data-uxdl]');
      if (!b) return;
      var id = b.dataset.uxdl;
      el.hidden = true;
      if (launchers && typeof launchers[id] === 'function') launchers[id](dailySeed(id, dl.today), dl.today);
    };
    el.hidden = false;
  }

  /* ---------- 공용 CSS 주입 ---------- */
  var CSS = '.hdr-acts{display:flex;align-items:center;gap:4px;flex-shrink:0;min-width:0}'
    + '.hbtn{position:relative;display:inline-flex;align-items:center;gap:4px;min-height:34px;padding:0 10px;border:.5px solid transparent;border-radius:var(--r-sm,10px);background:transparent;color:var(--sub);font-size:13px;font-weight:600;white-space:nowrap}'
    + '.hbtn[hidden]{display:none!important}'
    + '.hbtn:hover{background:rgba(120,120,128,.22);border-color:rgba(255,255,255,.12);color:#fff}.hbtn em{font-style:normal;color:#6be088;font-size:11.5px}'
    + '.hbtn.done{color:#6be088}.hbtn.ic{min-width:34px;justify-content:center;padding:0 8px}'
    + '.hbtn.pause-btn{border-color:rgba(10,132,255,.35);background:rgba(10,132,255,.15);color:var(--accent-text,#409cff)}.hbtn.pause-btn:hover:not(:disabled){background:rgba(10,132,255,.25);border-color:var(--accent,#0a84ff);color:#fff}'
    + '.hbtn.pause-btn em{color:#fff;background:rgba(10,132,255,.45);padding:0 6px;border-radius:999px;font-size:11px;margin-left:2px}'
    + '.hbtn.pause-btn.used,.hbtn.pause-btn:disabled{opacity:.4;cursor:not-allowed;border-color:var(--line);background:transparent;color:var(--sub)}'
    + 'body.ux-paused .wrap,body.ux-paused .topgauge,body.ux-paused .ux-rbar,body.ux-paused .ux-toasts,body.ux-paused .pop{visibility:hidden!important;pointer-events:none!important}'
    + '.ux-pmask{position:fixed;inset:0;z-index:9999;background:#000000;display:flex;align-items:center;justify-content:center;padding:20px;touch-action:none;user-select:none}'
    + '.ux-pmask[hidden]{display:none!important}'
    + '.ux-pcard{width:min(380px,100%);display:grid;gap:12px;justify-items:center;text-align:center;padding:28px 22px;border-radius:22px;background:#1c1c1e;border:.5px solid rgba(255,255,255,.14);box-shadow:0 24px 60px rgba(0,0,0,.72)}'
    + '.ux-pico{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;background:rgba(10,132,255,.16);border:1px solid rgba(10,132,255,.45);color:var(--accent-text,#409cff)}'
    + '.ux-pttl{margin:0;font:700 22px/1.2 var(--font,sans-serif);color:#fff;letter-spacing:-.02em}'
    + '.ux-pwho{margin:0;font-size:14.5px;color:var(--ink);font-weight:600}'
    + '.ux-ptm{font:800 44px/1.05 var(--mono,ui-monospace,monospace);color:var(--accent-text,#409cff);font-variant-numeric:tabular-nums;letter-spacing:-.02em}'
    + '.ux-ptm.low{color:#ff6961}'
    + '.ux-pbar{width:100%;height:7px;border-radius:999px;background:rgba(120,120,128,.28);overflow:hidden}'
    + '.ux-pbar i{display:block;height:100%;background:var(--accent,#0a84ff);border-radius:999px;transition:width .12s linear}'
    + '.ux-pbar i.low{background:var(--r,#ff453a)}'
    + '.ux-pnote{font-size:12.5px;color:var(--sub);line-height:1.45}'
    + '.ux-presume{width:100%;min-height:46px;font-size:15px;font-weight:700}'
    + '.ux-pwait{width:100%;padding:10px 12px;border-radius:12px;background:#2c2c2e;border:.5px solid var(--line);color:var(--sub);font-size:12.5px;font-weight:600}'
    + '.ux-dot{width:6px;height:6px;border-radius:50%;background:var(--accent,#0a84ff);display:inline-block}'
    + '.ux-toasts{position:fixed;top:calc(12px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:90;display:grid;gap:8px;justify-items:center;pointer-events:none;width:min(420px,94vw)}'
    + '.ux-toast{padding:10px 16px;border-radius:999px;background:rgba(28,28,30,.82);backdrop-filter:blur(24px) saturate(180%);-webkit-backdrop-filter:blur(24px) saturate(180%);border:.5px solid rgba(255,255,255,.16);color:#fff;font-size:13.5px;font-weight:600;text-align:center;box-shadow:0 10px 28px rgba(0,0,0,.48);animation:uxpop .24s cubic-bezier(0.32,0.72,0,1)}'
    + '.ux-chat-card{width:min(390px,92vw);padding:12px 16px 13px;border-radius:16px;display:grid;gap:6px;text-align:left;backdrop-filter:blur(24px) saturate(180%);-webkit-backdrop-filter:blur(24px) saturate(180%);animation:uxchatpop .28s cubic-bezier(0.32,0.72,0,1)}'
    + '.ux-chat-card.remote{background:linear-gradient(135deg,rgba(10,132,255,.26) 0%,rgba(28,28,30,.92) 100%);border:1px solid rgba(64,156,255,.65);box-shadow:0 12px 32px rgba(0,0,0,.62),0 0 22px rgba(10,132,255,.22)}'
    + '.ux-chat-card.mine{background:rgba(44,44,46,.9);border:.5px solid rgba(255,255,255,.18);box-shadow:0 8px 22px rgba(0,0,0,.48)}'
    + '.ux-chat-head{display:flex;align-items:center;gap:7px}'
    + '.ux-chat-id{font-size:13px;font-weight:600;color:rgba(235,235,245,.82);line-height:1.2}'
    + '.ux-chat-tag{margin-left:auto;font-style:normal;font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(10,132,255,.24);color:#7cc1ff;letter-spacing:.01em}'
    + '.ux-chat-tag.mine{background:rgba(255,255,255,.1);color:var(--sub)}'
    + '.ux-chat-body{font:700 20px/1.3 var(--font,sans-serif);color:#fff;letter-spacing:-.015em;word-break:break-word;padding:5px 11px;border-left:3px solid var(--accent,#0a84ff);background:rgba(255,255,255,.06);border-radius:0 10px 10px 0}'
    + '.ux-chat-card.mine .ux-chat-body{font-size:18px;color:#f5f5f7;border-left-color:rgba(255,255,255,.45);background:rgba(255,255,255,.04)}'
    + '.ux-chat-card.emoji .ux-chat-body{font-size:32px;line-height:1.15;text-align:center;border-left:0;border-radius:10px;padding:4px 10px}'
    + '@keyframes uxchatpop{0%{opacity:0;transform:translateY(-12px) scale(.95)}100%{opacity:1;transform:none}}'
    + '.ux-av{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;overflow:hidden;flex-shrink:0;vertical-align:middle;box-shadow:0 1px 4px rgba(0,0,0,.45)}'
    + '.ux-av svg{width:100%;height:100%;display:block}'
    + '.ux-av.xs{width:18px;height:18px}.ux-av.sm{width:22px;height:22px}.ux-av.md{width:38px;height:38px}.ux-av.lg{width:54px;height:54px}'
    + '.ux-avwrap{width:min(460px,100%);display:grid;gap:8px;margin-top:2px}'
    + '.ux-avprev{display:flex;align-items:center;justify-content:center;gap:12px;padding:9px 14px;border:.5px solid var(--line);border-radius:14px;background:var(--panel2,#2c2c2e)}'
    + '.ux-avmeta{display:grid;text-align:left;gap:1px}.ux-avmeta b{font-size:15px;color:#fff}.ux-avmeta small{font-size:12px;color:var(--accent-text,#409cff)}'
    + '.ux-avtabs{display:flex;gap:5px;justify-content:center;flex-wrap:wrap}'
    + '.ux-avtab{min-height:32px;padding:0 11px;border:.5px solid var(--line);border-radius:999px;background:rgba(120,120,128,.18);color:var(--sub);font-size:12px;font-weight:600}'
    + '.ux-avtab.on{background:var(--accent-fill,#0974df);border-color:var(--accent,#0a84ff);color:#fff}'
    + '.ux-avgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;max-height:230px;overflow-y:auto;padding:4px 2px;scrollbar-width:thin}'
    + '.ux-avopt{display:grid;justify-items:center;gap:3px;padding:7px 4px 6px;border:.5px solid var(--line);border-radius:12px;background:#1c1c1e;color:var(--sub);font-size:11px;font-weight:600;line-height:1.15}'
    + '.ux-avopt:hover{border-color:var(--accent,#0a84ff);color:#fff;background:#2c2c2e}'
    + '.ux-avopt.on{border-color:var(--accent,#0a84ff);background:rgba(10,132,255,.22);color:#fff;box-shadow:inset 0 0 0 1px var(--accent,#0a84ff)}'
    + '.ux-avopt span:last-child{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '@media (min-width:560px){.ux-avgrid{grid-template-columns:repeat(6,minmax(0,1fr));max-height:248px}}'
    + '.ux-toast.ok{border-color:rgba(48,209,88,.65);color:#7cf098}.ux-toast.bad{border-color:rgba(255,69,58,.65);color:#ff8a82}'
    + '.ux-toast.out{opacity:0;transform:translateY(-8px);transition:opacity .25s,transform .25s}'
    + '@keyframes uxpop{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:none}}'
    + '.ux-rbar{position:fixed;bottom:calc(12px + env(safe-area-inset-bottom));right:max(12px,env(safe-area-inset-right));z-index:48;display:flex;flex-direction:column;align-items:flex-end;gap:8px}'
    + '.ux-rbar[hidden]{display:none!important}'
    + '.ux-ctog{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border-radius:999px;background:rgba(28,28,30,.78);backdrop-filter:blur(24px) saturate(180%);-webkit-backdrop-filter:blur(24px) saturate(180%);border:.5px solid rgba(255,255,255,.18);color:#fff;font-size:13px;font-weight:700;box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 8px 24px rgba(0,0,0,.48);cursor:pointer}'
    + '.ux-ctog>*{pointer-events:none}'
    + '.ux-ctog:hover,.ux-ctog.open{border-color:var(--accent,#0a84ff);color:#fff;background:rgba(44,44,46,.88)}'
    + '.ux-ctog.cool{border-color:var(--line);color:var(--sub);opacity:.82}'
    + '.ux-ctog-ic{font-size:15px;line-height:1}.ux-ctog-cnt{font-style:normal;font-size:11px;font-weight:700;padding:1px 6px;border-radius:999px;background:rgba(10,132,255,.24);color:var(--accent-text,#409cff)}'
    + '.ux-ctog.cool .ux-ctog-cnt{background:rgba(255,255,255,.08);color:#ff8a82}'
    + '.ux-cpop{width:min(316px,92vw);padding:12px;border-radius:18px;background:rgba(28,28,30,.86);backdrop-filter:blur(24px) saturate(180%);-webkit-backdrop-filter:blur(24px) saturate(180%);border:.5px solid rgba(255,255,255,.16);box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 16px 40px rgba(0,0,0,.65);display:grid;gap:9px}'
    + '.ux-cpop[hidden]{display:none!important}'
    + '.ux-cpop-hd{display:flex;align-items:center;gap:6px;font-size:12.5px;color:#fff}.ux-cpop-hd b{font-weight:700}'
    + '.ux-cquota{margin-left:auto;font-size:11px;font-weight:600;color:var(--accent-text,#409cff)}.ux-cquota.cool{color:#ff8a82}'
    + '.ux-cx{min-width:28px;min-height:28px;padding:0;border:0;border-radius:999px;background:rgba(120,120,128,.22);color:var(--sub);font-size:13px;font-weight:700;cursor:pointer}.ux-cx:hover{color:#fff;background:rgba(120,120,128,.38)}'
    + '.ux-rxrow{display:flex;align-items:center;justify-content:space-between;gap:5px}'
    + '.ux-rbtn{flex:1;min-width:36px;min-height:38px;padding:0 4px;border:.5px solid rgba(255,255,255,.1);border-radius:10px;background:rgba(120,120,128,.2);color:var(--ink);font-size:17px;font-weight:600;line-height:1;cursor:pointer}'
    + '.ux-rbtn:hover:not(:disabled){border-color:var(--accent,#0a84ff);background:rgba(10,132,255,.22)}.ux-rbtn:disabled{opacity:.35;cursor:not-allowed}'
    + '.ux-cform{display:flex;gap:6px}'
    + '.ux-cin{flex:1;min-width:0;min-height:40px;padding:0 12px;border:.5px solid rgba(255,255,255,.14);border-radius:12px;background:#141416;color:#fff;font-size:16px;outline:none}'
    + '.ux-cin:focus{border-color:var(--accent,#0a84ff)}.ux-cin:focus-visible{outline:2px solid var(--accent,#0a84ff);outline-offset:1px}.ux-cin:disabled{opacity:.45;cursor:not-allowed}'
    + '.ux-csend{min-height:40px;padding:0 14px;border:0;border-radius:999px;background:var(--accent-fill,#0974df);color:#fff;font-size:13.5px;font-weight:700;cursor:pointer;white-space:nowrap}'
    + '.ux-csend:hover:not(:disabled){background:var(--accent-fill-h,#1885f2)}.ux-csend:disabled{opacity:.4;cursor:not-allowed}'
    + 'body.home .ux-rbar{display:none!important}'
    + '.ux-pop{width:min(480px,100%);gap:10px}'
    + '.ux-cfpop{z-index:60}.ux-danger{background:var(--r,#ff453a);color:#fff}.ux-danger:hover:not(:disabled){background:#e53930}'
    + '.ux-sum{display:flex;gap:14px;justify-content:center;flex-wrap:wrap;width:100%;padding:10px 12px;border:.5px solid var(--line);border-radius:12px;background:#1c1c1e;font-size:13px;color:var(--sub)}'
    + '.ux-sum b{color:#fff;margin-left:4px}'
    + '.ux-slist{width:100%;display:grid;gap:7px}'
    + '.ux-srow{padding:10px 12px;border:.5px solid var(--line);border-radius:14px;background:#1c1c1e;display:grid;gap:5px}'
    + '.ux-st{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13.5px}'
    + '.ux-sn b{color:#fff}.ux-sv{color:var(--ink);font-weight:700}.ux-sv em{font-style:normal;color:var(--sub);font-size:12px}'
    + '.ux-sb{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap}'
    + '.ux-bdgs{display:flex;gap:4px}.ux-bdg{font-size:11px;padding:2px 7px;border-radius:999px;border:.5px solid var(--line);color:var(--sub)}'
    + '.ux-bdg.on{border-color:rgba(48,209,88,.55);background:rgba(48,209,88,.16);color:#6be088;font-weight:700}'
    + '.ux-dlist{width:100%;display:grid;gap:8px}'
    + '.ux-dcard{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 14px;border:.5px solid var(--line);border-radius:14px;background:#1c1c1e;color:var(--ink);text-align:left}'
    + '.ux-dcard:hover{background:#2c2c2e;border-color:var(--accent,#0a84ff)}.ux-dcard.done{border-color:rgba(48,209,88,.55);background:rgba(48,209,88,.12)}'
    + '.ux-dt{display:grid;gap:2px}.ux-dt b{font:700 14.5px/1.25 var(--font,sans-serif);color:#fff}'
    + '.ux-dt b em{font-style:normal;font-size:11.5px;color:#6be088;margin-left:6px}.ux-dt small{font-size:12px;color:var(--sub)}'
    + '.ux-dgo{font-size:12.5px;font-weight:600;color:#fff;padding:6px 12px;border-radius:999px;background:rgba(120,120,128,.24);border:.5px solid rgba(255,255,255,.12);flex-shrink:0}'
    + '.ux-rpl{display:grid;gap:6px;padding:10px 12px;border:.5px solid var(--line);border-radius:14px;background:#1c1c1e;margin:6px 0}'
    + '.ux-rpl-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--sub)}.ux-rpl-top b{color:#fff}'
    + '.ux-rpl-bar{display:flex;align-items:center;gap:6px}.ux-rpl-bar input[type="range"]{flex:1;accent-color:var(--accent,#0a84ff)}'
    + '.ux-rpl-btn{min-width:34px;min-height:32px;padding:0 7px;border:.5px solid rgba(255,255,255,.12);border-radius:8px;background:rgba(120,120,128,.2);color:var(--ink);font-size:13px;font-weight:700}'
    + '.ux-rpl-btn:hover:not(:disabled){border-color:var(--accent,#0a84ff);color:#fff}.ux-rpl-btn:disabled{opacity:.35;cursor:not-allowed}'
    + '.ux-inst-prev{display:flex;align-items:center;gap:12px;width:100%;padding:12px 14px;border:.5px solid var(--line);border-radius:14px;background:#1c1c1e;text-align:left}'
    + '.ux-inst-prev img{width:52px;height:52px;border-radius:12px;flex-shrink:0;box-shadow:0 4px 12px rgba(0,0,0,.5)}'
    + '.ux-inst-prev b{display:block;font-size:15px;color:#fff}.ux-inst-prev small{font-size:12px;color:var(--sub)}'
    + '.ux-inst-steps{width:100%;margin:0;padding:12px 14px 12px 28px;border:.5px solid var(--line);border-radius:14px;background:#1c1c1e;text-align:left;font-size:13px;line-height:1.65;color:rgba(235,235,245,.86);display:grid;gap:4px}'
    + '.ux-inst-steps b{color:var(--accent-text,#409cff)}'
    + 'body:not(.inplay) #alertBtn{display:none!important}'
    + '@media (prefers-reduced-transparency:reduce){.ux-toast,.ux-ctog,.ux-cpop,.ux-chat-card{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background:#1c1c1e!important}}'
    + '@media (max-width:767px){body:has(.ux-rbar:not([hidden])) .wrap{padding-bottom:calc(68px + env(safe-area-inset-bottom))}body.mathplay:has(.ux-rbar:not([hidden])) .box{padding-bottom:54px}}'
    + '@media (max-width:480px){.hdr-acts{gap:2px}.hbtn{padding:0 7px;min-height:32px;font-size:11.5px;gap:3px}.hbtn.ic{min-width:32px;padding:0 6px}.ux-rbar{right:max(8px,env(safe-area-inset-right));bottom:calc(8px + env(safe-area-inset-bottom))}.ux-ctog{min-height:36px;padding:0 11px;font-size:12px}.ux-chat-body{font-size:18px}.ux-chat-card.emoji .ux-chat-body{font-size:28px}}';

  /* ---------- 홈 화면 바로가기 아이콘 만들기 (PWA 설치 · 기기별 안내) ---------- */
  var deferredInstall = null, installBound = false;
  function isInstalled() {
    if (typeof window === 'undefined') return false;
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
      if (typeof navigator !== 'undefined' && navigator.standalone === true) return true;
    } catch (e) {}
    return false;
  }
  function canNativeInstall() { return !!deferredInstall; }
  function syncInstallBtns() {
    if (typeof document === 'undefined') return;
    var hide = isInstalled();
    var hb = document.getElementById('installBtn');
    if (hb) hb.hidden = hide;
    if (document.querySelectorAll) {
      document.querySelectorAll('[data-act="install"]').forEach(function (el) { el.hidden = hide; });
    }
  }
  function openInstallGuide() {
    if (typeof document === 'undefined') return;
    var ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
    var isInApp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\/|BAND/i.test(ua);
    var isIos = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
    var isAndroid = /Android/i.test(ua);
    var stepsHtml = '';
    if (isInApp) {
      stepsHtml = '<li>지금 사용 중인 <b>인앱 브라우저(카카오톡·네이버 등)</b>에서는 바로가기 아이콘을 만들 수 없어요.</li>'
        + '<li>화면 오른쪽 메뉴(<b>⋮</b> 또는 <b>⋯</b>)에서 <b>「다른 브라우저로 열기 (Chrome / Safari)」</b>를 눌러 주세요.</li>'
        + '<li>외부 브라우저에서 다시 <b>「바로가기 아이콘 만들기」</b>를 누르면 바탕화면에 설치됩니다.</li>';
    } else if (isIos) {
      stepsHtml = '<li>Safari 하단(또는 상단)의 <b>공유 버튼 (⎋)</b>을 눌러 주세요.</li>'
        + '<li>메뉴를 아래로 내려 <b>「홈 화면에 추가」</b>를 선택하세요.</li>'
        + '<li>오른쪽 위 <b>「추가」</b>를 누르면 바탕화면에 <b>악마들의 계획</b> 아이콘이 생깁니다.</li>';
    } else if (isAndroid) {
      stepsHtml = '<li>Chrome/삼성 인터넷 오른쪽 위 <b>메뉴 (⋮)</b>를 눌러 주세요.</li>'
        + '<li><b>「홈 화면에 추가」</b> 또는 <b>「앱 설치」</b>를 선택하세요.</li>'
        + '<li><b>「추가」</b>를 누르면 바탕화면에 <b>악마들의 계획</b> 아이콘이 생깁니다.</li>';
    } else {
      stepsHtml = '<li>브라우저 주소창 오른쪽 끝의 <b>설치 아이콘 (⊕ / 🖥)</b>을 클릭하세요.</li>'
        + '<li>또는 브라우저 메뉴(⋮) → <b>「전송, 저장 및 공유」 → 「바로가기 만들기」</b>를 선택하세요.</li>'
        + '<li><b>「설치 / 만들기」</b>를 누르면 PC 바탕화면에 게임 아이콘이 생깁니다.</li>';
    }
    var url = (typeof location !== 'undefined' && location.href) ? location.href.split('#')[0] : '';
    var el = ensureModal('uxInstallPop');
    el.innerHTML = '<div class="popin ux-pop" role="dialog" aria-label="바로가기 아이콘 만들기">'
      + '<p class="rttl">게임 바로가기 아이콘 만들기</p>'
      + '<div class="ux-inst-prev"><img src="icons/icon.svg" alt="악마들의 계획 아이콘"><div><b>악마들의 계획</b><small>바탕화면 · 홈 화면에서 앱처럼 바로 실행</small></div></div>'
      + '<ol class="ux-inst-steps">' + stepsHtml + '</ol>'
      + '<div class="popacts">'
      + (url ? '<button type="button" class="new" data-uxinst="copy">주소 복사</button>' : '')
      + '<button type="button" class="go" data-uxinst="close">확인</button>'
      + '</div></div>';
    el.onclick = function (e) {
      if (e.target === el || (e.target.closest && e.target.closest('[data-uxinst="close"]'))) { el.hidden = true; return; }
      if (e.target.closest && e.target.closest('[data-uxinst="copy"]')) { copyShare(url, '주소를 복사했어요. 원하는 곳에 붙여 넣으세요'); }
    };
    el.hidden = false;
  }
  function promptInstall() {
    sfx('tap');
    if (isInstalled()) {
      showToast('이미 바로가기 앱으로 실행 중이에요!', 'ok');
      syncInstallBtns();
      return Promise.resolve('installed');
    }
    if (deferredInstall) {
      var ev = deferredInstall;
      deferredInstall = null;
      try {
        ev.prompt();
        return Promise.resolve(ev.userChoice).then(function (res) {
          if (res && res.outcome === 'accepted') {
            showToast('바로가기 아이콘이 추가되었어요!', 'ok');
            syncInstallBtns();
            return 'accepted';
          }
          return 'dismissed';
        }, function () {
          openInstallGuide();
          return 'guide';
        });
      } catch (e) {
        openInstallGuide();
        return Promise.resolve('guide');
      }
    }
    openInstallGuide();
    return Promise.resolve('guide');
  }
  function bindInstall() {
    if (installBound || typeof window === 'undefined') return;
    installBound = true;
    if (window.addEventListener) {
      window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        deferredInstall = e;
        syncInstallBtns();
      });
      window.addEventListener('appinstalled', function () {
        deferredInstall = null;
        showToast('악마들의 계획 바로가기가 설치됐어요!', 'ok');
        syncInstallBtns();
      });
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.serviceWorker && typeof location !== 'undefined' && /^https?:/.test(location.protocol || '')) {
        navigator.serviceWorker.register('./sw.js').catch(function () {});
      }
    } catch (e) {}
  }

  var keyBound = false;
  function blockPausedKey(e) {
    if (!isPaused()) return;
    e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    else if (e.stopPropagation) e.stopPropagation();
  }

  function init() {
    if (typeof document === 'undefined') return;
    if (!document.getElementById('uxStyle')) {
      var s = document.createElement('style'); s.id = 'uxStyle'; s.textContent = CSS; document.head.appendChild(s);
    }
    if (!keyBound && typeof window !== 'undefined' && window.addEventListener) {
      keyBound = true;
      window.addEventListener('keydown', blockPausedKey, true);
      window.addEventListener('keypress', blockPausedKey, true);
      window.addEventListener('keyup', blockPausedKey, true);
    }
    bindInstall();
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && turnTimer) stopTitleBlink();
      if (!document.hidden && turnKey) closeLinkAlert();
    });
    syncHeaderBadges();
    syncPauseBtn();
    syncInstallBtns();
  }

  var api = {
    GAMES: GAMES, REACTS: REACTS, PAUSE_MAX_MS: PAUSE_MAX_MS, CHAT_LIMIT: CHAT_LIMIT, CHAT_WINDOW_MS: CHAT_WINDOW_MS, AVATARS: AVATARS,
    todayKst: todayKst, dailySeed: dailySeed, DAILY_META: DAILY_META, dailyGamesFor: dailyGamesFor,
    getStats: getStats, recordResult: recordResult,
    getDaily: getDaily, markDaily: markDaily,
    saveGamePrefs: saveGamePrefs, getGamePrefs: getGamePrefs, getRecentSolo: getRecentSolo, describeSolo: describeSolo,
    getAvatar: getAvatar, setAvatar: setAvatar, validAv: validAv, aiAvatar: aiAvatar, avatarSvg: avatarSvg, avatarHtml: avatarHtml, avatarPickerHtml: avatarPickerHtml,
    sfx: sfx, muted: muted, toggleMute: toggleMute,
    setTurnAlert: setTurnAlert, linkAlertsSupported: linkAlertsSupported, linkAlertsEnabled: linkAlertsEnabled, toggleLinkAlerts: toggleLinkAlerts,
    turnAlertsSupported: linkAlertsSupported, turnAlertsEnabled: linkAlertsEnabled, toggleTurnAlerts: toggleLinkAlerts,
    bindRoom: bindRoom, unbindRoom: unbindRoom, sendReact: sendReact, showReact: showReact, sendChat: sendChat, showChat: showChat, chatQuota: chatQuota, resetChatQuota: resetChatQuota, showToast: showToast,
    isPaused: isPaused, syncPauseContext: syncPauseContext, requestPause: requestPause, resumePause: resumePause, setPauseHandler: setPauseHandler, resetPauseState: resetPauseState,
    isInstalled: isInstalled, canNativeInstall: canNativeInstall, promptInstall: promptInstall, syncInstallBtns: syncInstallBtns,
    copyShare: copyShare, inviteFriend: inviteFriend,
    openStats: openStats, openDaily: openDaily, syncHeaderBadges: syncHeaderBadges,
    init: init
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SSDUX = api;
})(typeof window !== 'undefined' ? window : globalThis);
