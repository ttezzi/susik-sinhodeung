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
    { id: 'word', name: '숨은낱말' },
    { id: 'poker', name: '기억포커' },
    { id: 'wall', name: '벽바둑' },
    { id: 'omok', name: '포인트 오목' }
  ];
  var REACTS = ['👏', '🤔', '😱', '🔥', '😎', 'GG'];
  var STATS_KEY = 'ssd-stats-v1';
  var DAILY_KEY = 'ssd-daily-v1';
  var MUTE_KEY = 'ssd-mute';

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

  function getDaily() {
    var d = lsGet(DAILY_KEY, null);
    var today = todayKst();
    if (!d || typeof d !== 'object') return { today: today, done: {}, streak: 0, best: 0, lastDate: '' };
    var done = d.date === today && d.done && typeof d.done === 'object' ? d.done : {};
    var streak = +d.streak || 0;
    // 어제도 오늘도 완료 기록이 없으면 연속 일수 초기화
    if (d.lastDate && d.lastDate !== today && d.lastDate !== prevDayKst(today)) streak = 0;
    return { today: today, done: done, streak: streak, best: +d.best || 0, lastDate: d.lastDate || '' };
  }

  function markDaily(game, note) {
    var today = todayKst();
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
  function setTurnAlert(active, label) {
    if (typeof document === 'undefined') return;
    if (!active) { turnOn = false; stopTitleBlink(); return; }
    turnLabel = label || '내 차례!';
    var newly = !turnOn;
    turnOn = true;
    if (document.hidden) {
      if (newly) sfx('turn');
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

  /* ---------- 온라인 퀵 리액션 ---------- */
  var activeRoom = null, unsubEv = null, nameFn = function () { return '플레이어'; }, lastReactAt = 0;

  function showToast(text, cls) {
    if (typeof document === 'undefined') return;
    var wrap = document.getElementById('uxToasts');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'uxToasts';
      wrap.className = 'ux-toasts';
      document.body.appendChild(wrap);
    }
    var item = document.createElement('div');
    item.className = 'ux-toast' + (cls ? ' ' + cls : '');
    item.textContent = text;
    wrap.appendChild(item);
    setTimeout(function () {
      item.classList.add('out');
      setTimeout(function () { if (item.parentNode) item.parentNode.removeChild(item); }, 280);
    }, 2400);
  }

  function showReact(sender, emoji) {
    sfx('react');
    showToast((sender ? sender + ' 님 ' : '') + emoji, 'rx');
  }

  function updateReactBar() {
    if (typeof document === 'undefined') return;
    var bar = document.getElementById('uxReactBar');
    if (!activeRoom) { if (bar) bar.hidden = true; return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'uxReactBar';
      bar.className = 'ux-rbar';
      bar.innerHTML = '<span class="ux-rlbl">리액션</span>' + REACTS.map(function (r) {
        return '<button type="button" class="ux-rbtn" data-uxrx="' + r + '" aria-label="리액션 ' + r + '">' + r + '</button>';
      }).join('');
      document.body.appendChild(bar);
      bar.addEventListener('click', function (e) {
        var b = e.target.closest('[data-uxrx]');
        if (b) sendReact(b.dataset.uxrx);
      });
    }
    bar.hidden = false;
  }

  function sendReact(emoji) {
    if (!activeRoom || !activeRoom.emit) return;
    var now = Date.now();
    if (now - lastReactAt < 1100) return;
    lastReactAt = now;
    var nm = String((nameFn && nameFn()) || '플레이어').slice(0, 8);
    activeRoom.emit({ t: 'rx', n: nm, e: String(emoji).slice(0, 4) });
    showReact(nm, emoji);
  }

  function bindRoom(room, getName) {
    unbindRoom();
    if (!room || !room.onEvent) return;
    activeRoom = room;
    if (typeof getName === 'function') nameFn = getName;
    unsubEv = room.onEvent(function (data, sameTab) {
      if (sameTab || !data || data.t !== 'rx') return;
      showReact(String(data.n || '').slice(0, 8), String(data.e || '').slice(0, 4));
    });
    updateReactBar();
  }
  function unbindRoom() {
    if (unsubEv) { try { unsubEv(); } catch (e) {} unsubEv = null; }
    activeRoom = null;
    updateReactBar();
  }

  /* ---------- 결과 텍스트 클립보드 공유 ---------- */
  function copyShare(text) {
    if (!text) return Promise.resolve(false);
    var done = function (ok) {
      if (ok) { sfx('tap'); showToast('결과를 복사했어요! 카톡·디스코드에 붙여넣으세요', 'ok'); }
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
  function syncHeaderBadges() {
    if (typeof document === 'undefined') return;
    var mb = document.getElementById('muteBtn');
    if (mb) {
      mb.innerHTML = isMuted ? SVG_VOL_OFF : SVG_VOL_ON;
      mb.title = isMuted ? '효과음 켜기' : '효과음 끄기';
      if (mb.setAttribute) mb.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
    }
    var db = document.getElementById('dailyBtn');
    if (db) {
      var dl = getDaily();
      var cnt = Object.keys(dl.done).length;
      db.classList.toggle('done', cnt >= 3);
      db.innerHTML = '<span>오늘의 문제</span>' + (cnt > 0 ? '<em>' + cnt + '/3</em>' : '<i class="ux-dot"></i>');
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

  function openStats() {
    if (typeof document === 'undefined') return;
    sfx('tap');
    var st = getStats(), dl = getDaily();
    var totW = 0, totL = 0, totD = 0;
    var rows = GAMES.map(function (gm) {
      var x = st.g[gm.id];
      totW += x.w; totL += x.l; totD += x.d;
      var tot = x.w + x.l + x.d;
      var rate = tot ? Math.round(x.w / tot * 100) + '%' : '-';
      var badges = ['easy', 'normal', 'hard'].map(function (lv) {
        var lab = lv === 'easy' ? '쉬움' : lv === 'normal' ? '보통' : '어려움';
        return '<span class="ux-bdg' + (x.ai[lv] > 0 ? ' on' : '') + '">' + lab + (x.ai[lv] > 0 ? ' ✓' : '') + '</span>';
      }).join('');
      return '<div class="ux-srow"><div class="ux-st"><span class="ux-sn"><b>' + gm.name + '</b></span><span class="ux-sv">'
        + x.w + '승 ' + x.d + '무 ' + x.l + '패 <em>(' + rate + ')</em></span></div>'
        + '<div class="ux-sb"><small>연승 ' + x.streak + ' · 최고 ' + x.best + '</small><span class="ux-bdgs">' + badges + '</span></div></div>';
    }).join('');
    var totAll = totW + totL + totD;
    var totRate = totAll ? Math.round(totW / totAll * 100) + '%' : '-';
    var el = ensureModal('uxStatsPop');
    el.innerHTML = '<div class="popin ux-pop" role="dialog" aria-label="내 전적">'
      + '<p class="rttl">내 전적 · AI 기록</p>'
      + '<div class="ux-sum"><span>총 <b>' + totAll + '전</b></span><span>승률 <b>' + totRate + '</b></span><span>데일리 연속 <b>' + dl.streak + '일</b></span></div>'
      + '<div class="ux-slist">' + rows + '</div>'
      + '<div class="popacts"><button type="button" class="ghost sm" data-uxst="reset">전적 초기화</button><button type="button" class="go" data-uxst="close">닫기</button></div></div>';
    el.onclick = function (e) {
      if (e.target === el || e.target.closest('[data-uxst="close"]')) { el.hidden = true; return; }
      if (e.target.closest('[data-uxst="reset"]')) {
        lsSet(STATS_KEY, defaultStats());
        showToast('전적이 초기화됐어요');
        openStats();
      }
    };
    el.hidden = false;
  }

  function openDaily(launchers) {
    if (typeof document === 'undefined') return;
    sfx('tap');
    var dl = getDaily();
    var items = [
      { id: 'math', name: '오늘의 수식신호등', desc: '6칸 · 4단계 · 전 세계 오늘의 동일 수식 맞히기' },
      { id: 'link', name: '오늘의 컬러링크 퍼즐', desc: '7×7 · 벽 4개 · 오늘의 동일 길잇기 퍼즐 완성' },
      { id: 'poker', name: '오늘의 기억포커', desc: '3라운드 · AI 보통 · 오늘의 동일 카드 배치 대결' }
    ];
    var listHtml = items.map(function (it) {
      var done = dl.done[it.id];
      return '<button type="button" class="ux-dcard' + (done ? ' done' : '') + '" data-uxdl="' + it.id + '">'
        + '<span class="ux-dt"><b>' + it.name + (done ? ' <em>완료 · ' + esc(done) + '</em>' : '') + '</b><small>' + it.desc + '</small></span>'
        + '<span class="ux-dgo">' + (done ? '다시 도전' : '시작') + '</span></button>';
    }).join('');
    var el = ensureModal('uxDailyPop');
    el.innerHTML = '<div class="popin ux-pop" role="dialog" aria-label="오늘의 데일리 챌린지">'
      + '<p class="rttl">오늘의 문제</p>'
      + '<small>' + esc(dl.today) + ' (KST) · 연속 달성 <b>' + dl.streak + '일</b> (최고 ' + dl.best + '일)</small>'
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
  var CSS = '.hdr-acts{display:flex;align-items:center;gap:4px;flex-shrink:0}'
    + '.hbtn{position:relative;display:inline-flex;align-items:center;gap:5px;min-height:34px;padding:0 10px;border:1px solid transparent;border-radius:3px;background:transparent;color:var(--sub);font-size:13px;font-weight:700}'
    + '.hbtn:hover{background:var(--panel2);border-color:var(--line);color:#fff}.hbtn em{font-style:normal;color:#9fd364;font-size:11.5px}'
    + '.hbtn.done{color:#9fd364}.hbtn.ic{min-width:34px;justify-content:center;padding:0 8px}'
    + '.ux-dot{width:6px;height:6px;border-radius:50%;background:var(--gold);display:inline-block}'
    + '.ux-toasts{position:fixed;top:calc(12px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:90;display:grid;gap:6px;pointer-events:none;width:min(340px,92vw)}'
    + '.ux-toast{padding:9px 14px;border-radius:3px;background:#262421;border:1px solid var(--gold);color:#fff;font-size:13.5px;font-weight:700;text-align:center;box-shadow:0 6px 18px rgba(0,0,0,.45);animation:uxpop .2s ease-out}'
    + '.ux-toast.rx{font-size:16px;border-color:var(--gold2);background:#2e2b26}'
    + '.ux-toast.ok{border-color:var(--g);color:#a7de6b}.ux-toast.bad{border-color:var(--r);color:#ff9b93}'
    + '.ux-toast.out{opacity:0;transform:translateY(-8px);transition:opacity .25s,transform .25s}'
    + '@keyframes uxpop{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:none}}'
    + '.ux-rbar{position:fixed;bottom:calc(12px + env(safe-area-inset-bottom));right:12px;z-index:45;display:inline-flex;align-items:center;gap:4px;padding:4px 7px;border-radius:4px;background:#1e1c1a;border:1px solid var(--line);box-shadow:0 4px 14px rgba(0,0,0,.45)}'
    + '.ux-rlbl{font-size:11px;color:var(--sub);font-weight:700;padding:0 4px}'
    + '.ux-rbtn{min-width:32px;min-height:32px;padding:0 6px;border:1px solid transparent;border-radius:3px;background:transparent;color:var(--ink);font-size:15px;font-weight:700;line-height:1}'
    + '.ux-rbtn:hover{border-color:var(--gold);background:#302e2c}'
    + 'body.home .ux-rbar{display:none!important}'
    + '.ux-pop{width:min(480px,100%);gap:10px}'
    + '.ux-sum{display:flex;gap:14px;justify-content:center;flex-wrap:wrap;width:100%;padding:9px 10px;border:1px solid var(--line);border-radius:3px;background:#1e1c1a;font-size:13px;color:var(--sub)}'
    + '.ux-sum b{color:#fff;margin-left:4px}'
    + '.ux-slist{width:100%;display:grid;gap:6px}'
    + '.ux-srow{padding:9px 11px;border:1px solid var(--line);border-radius:3px;background:#1e1c1a;display:grid;gap:5px}'
    + '.ux-st{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13.5px}'
    + '.ux-sn b{color:#fff}.ux-sv{color:var(--ink);font-weight:700}.ux-sv em{font-style:normal;color:var(--sub);font-size:12px}'
    + '.ux-sb{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap}'
    + '.ux-bdgs{display:flex;gap:4px}.ux-bdg{font-size:11px;padding:1px 6px;border-radius:2px;border:1px solid var(--line);color:var(--sub)}'
    + '.ux-bdg.on{border-color:var(--g);background:rgba(98,153,36,.16);color:#a7de6b;font-weight:700}'
    + '.ux-dlist{width:100%;display:grid;gap:8px}'
    + '.ux-dcard{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border:1px solid var(--line);border-radius:3px;background:#1e1c1a;color:var(--ink);text-align:left}'
    + '.ux-dcard:hover{background:#2d2a26;border-color:var(--gold)}.ux-dcard.done{border-color:var(--g);background:rgba(98,153,36,.1)}'
    + '.ux-dt{display:grid;gap:2px}.ux-dt b{font:700 14.5px/1.25 "Noto Sans KR",sans-serif;color:#fff}'
    + '.ux-dt b em{font-style:normal;font-size:11.5px;color:#a7de6b;margin-left:6px}.ux-dt small{font-size:12px;color:var(--sub)}'
    + '.ux-dgo{font-size:12.5px;font-weight:700;color:#fff;padding:5px 10px;border-radius:3px;background:var(--panel2);border:1px solid #4a4742;flex-shrink:0}'
    + '.ux-rpl{display:grid;gap:6px;padding:9px 11px;border:1px solid var(--line);border-radius:3px;background:#1e1c1a;margin:6px 0}'
    + '.ux-rpl-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--sub)}.ux-rpl-top b{color:#fff}'
    + '.ux-rpl-bar{display:flex;align-items:center;gap:6px}.ux-rpl-bar input[type="range"]{flex:1;accent-color:var(--gold)}'
    + '.ux-rpl-btn{min-width:32px;min-height:30px;padding:0 6px;border:1px solid var(--line);border-radius:3px;background:var(--panel2);color:var(--ink);font-size:13px;font-weight:700}'
    + '.ux-rpl-btn:hover:not(:disabled){border-color:var(--gold);color:#fff}.ux-rpl-btn:disabled{opacity:.35;cursor:not-allowed}'
    + '@media (max-width:480px){.hbtn{padding:0 7px;font-size:12px}.ux-rlbl{display:none}.ux-rbar{right:8px;bottom:calc(8px + env(safe-area-inset-bottom))}}';

  function init() {
    if (typeof document === 'undefined') return;
    if (!document.getElementById('uxStyle')) {
      var s = document.createElement('style'); s.id = 'uxStyle'; s.textContent = CSS; document.head.appendChild(s);
    }
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && turnTimer) stopTitleBlink();
    });
    syncHeaderBadges();
  }

  var api = {
    GAMES: GAMES, REACTS: REACTS,
    todayKst: todayKst, dailySeed: dailySeed,
    getStats: getStats, recordResult: recordResult,
    getDaily: getDaily, markDaily: markDaily,
    sfx: sfx, muted: muted, toggleMute: toggleMute,
    setTurnAlert: setTurnAlert,
    bindRoom: bindRoom, unbindRoom: unbindRoom, sendReact: sendReact, showReact: showReact, showToast: showToast,
    copyShare: copyShare,
    openStats: openStats, openDaily: openDaily, syncHeaderBadges: syncHeaderBadges,
    init: init
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SSDUX = api;
})(typeof window !== 'undefined' ? window : globalThis);
