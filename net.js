/* 둘이(QR)·빨리 풀기·중계 화면용 연결 계층.
   로그인 없이 쓰는 공개 MQTT 중계 서버에 각자의 게임 상태를 올리고 서로 읽는다.
   중계 서버 한 곳이 막혀도 되도록 여러 곳에 동시에 연결한다.

   공개 서버는 "보관해 둔 마지막 상태"를 늦게 온 사람에게 전해 주지 않을 때가 있다.
   그래서 보관 기능에 기대지 않고 다음 세 가지로 맞춘다.
   - 들어오면 "저 왔어요"를 알리고, 받은 쪽은 자기 상태를 바로 다시 보낸다
   - 3초마다 자기 상태를 다시 보낸다
   - 15초 동안 소식이 없는 상대는 나간 것으로 본다

   전화가 오거나 화면이 꺼지면 브라우저가 연결을 조용히 끊어 버릴 수 있다.
   - 화면이 다시 보이거나 인터넷이 돌아오면 바로 다시 연결하고 상태를 다시 보낸다
   - 연결된 것처럼 보여도 10초 동안 아무것도 안 오면 죽은 연결로 보고 새로 연결한다 */
(function (root) {
  'use strict';
  var mqtt = root.mqtt || (typeof require === 'function' ? require('mqtt') : null);

  var BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt'
  ];
  var PREFIX = 'ssd-game-v1/';
  var HELLO = '_hello';
  var PING = '_ping';
  var EVENT = '_ev';
  var PAUSE = '_pause';
  var DEAD_MS = 10000;
  var BEAT_MS = 3000;
  var GONE_MS = 15000;
  var JOIN_TIMEOUT_MS = 10000;

  function makeId() {
    var s = '';
    for (var i = 0; i < 12; i++) s += Math.floor(Math.random() * 36).toString(36);
    return s;
  }

  function join(name) {
    if (!mqtt) return Promise.reject(new Error('mqtt 없음'));
    var me = makeId();
    var base = PREFIX + name + '/';
    var myTopic = base + me;
    var seen = [];      // 중계 서버별: Map(id -> {presence, raw, updatedAt, at})
    var listeners = [];
    var evListeners = [];
    var pauseListeners = [];
    var seenEv = new Set();
    var mine = null;    // 내가 올릴 상태
    var pauseMine = null;
    var lastPauseRaw = '';
    var lastPause = null;
    var clients = [];
    var closed = false;
    var beat = null;
    var helloTimer = null;

    function notify() {
      listeners.slice().forEach(function (l) {
        try { l.cb(); } catch (e) { /* 화면 쪽 오류는 연결을 끊지 않는다 */ }
      });
    }

    // 여러 서버에서 받은 것 중 가장 최신 상태를 고른다.
    function merged() {
      var out = new Map();
      seen.forEach(function (peers) {
        peers.forEach(function (v, id) {
          var o = out.get(id);
          if (!o || v.updatedAt > o.updatedAt) out.set(id, v);
        });
      });
      return out;
    }

    function sendTo(c) {
      if (mine === null || closed || !c.connected) return;
      c.publish(myTopic, JSON.stringify({ t: Date.now(), p: mine }), { qos: 1, retain: true });
    }
    function sendPauseTo(c) {
      if (!pauseMine || closed || !c.connected) return;
      c.publish(base + PAUSE, JSON.stringify(pauseMine), { qos: 1, retain: true });
    }
    function sendAll() { clients.forEach(sendTo); }
    function sendPauseAll() { clients.forEach(sendPauseTo); }

    function onMessage(peers, topic, payload) {
      peers.rx = Date.now();   // 이 서버에서 무언가 받은 마지막 시각
      if (topic.indexOf(base) !== 0) return;
      var id = topic.slice(base.length);
      var text = payload ? payload.toString() : '';
      if (id === HELLO) {
        // 새로 온 사람이 있다: 잠깐 뒤(서로 겹치지 않게) 내 상태를 다시 보낸다
        if (text !== me && !helloTimer) {
          helloTimer = setTimeout(function () {
            helloTimer = null;
            sendAll();
            if (pauseMine && pauseMine.p && pauseMine.p.on) sendPauseAll();
          }, 50 + Math.random() * 250);
        }
        return;
      }
      if (id === PAUSE) {
        if (!text) return;
        var pm;
        try { pm = JSON.parse(text); } catch (e) { return; }
        if (!pm || typeof pm !== 'object' || !pm.p) return;
        var pRaw = JSON.stringify(pm.p) + '@' + (+pm.t || 0);
        if (pRaw === lastPauseRaw) return;
        lastPauseRaw = pRaw;
        var pSkew = 0;
        if (pm.from && pm.from !== me) {
          var pv = peers.get(pm.from);
          if (pv) pSkew = pv.at - pv.updatedAt;
          else if (+pm.t) pSkew = Date.now() - (+pm.t);
        }
        lastPause = { p: pm.p, sameTab: pm.from === me, skew: pSkew, t: +pm.t || 0 };
        pauseListeners.slice().forEach(function (l) {
          try { l.cb(lastPause.p, lastPause.sameTab, lastPause.skew, lastPause.t); } catch (e) {}
        });
        return;
      }
      if (id === EVENT) {
        if (!text) return;
        var ev;
        try { ev = JSON.parse(text); } catch (e) { return; }
        if (!ev || typeof ev !== 'object' || !ev.id) return;
        if (seenEv.has(ev.id)) return;
        seenEv.add(ev.id);
        if (seenEv.size > 80) { var first = seenEv.values().next().value; seenEv['delete'](first); }
        evListeners.slice().forEach(function (l) {
          try { l.cb(ev.d, ev.from === me, ev.from); } catch (e) { /* 화면 쪽 오류는 연결을 끊지 않는다 */ }
        });
        return;
      }
      if (id.charAt(0) === '_') return;
      if (!text) {
        if (peers['delete'](id)) notify();
        return;
      }
      var msg;
      try { msg = JSON.parse(text); } catch (e) { return; }
      if (!msg || typeof msg !== 'object' || !msg.p) return;
      var t = +msg.t || 0;
      var raw = JSON.stringify(msg.p);
      var old = peers.get(id);
      if (old && old.updatedAt > t) return;
      peers.set(id, { presence: msg.p, raw: raw, updatedAt: t, at: Date.now() });
      // 3초마다 오는 같은 내용에는 화면을 다시 그리지 않는다
      if (!old || old.raw !== raw) notify();
    }

    // 오래 소식이 없는 상대를 지운다
    function sweep() {
      var now = Date.now(), changed = false;
      seen.forEach(function (peers) {
        var gone = [];
        peers.forEach(function (v, id) { if (id !== me && now - v.at > GONE_MS) gone.push(id); });
        gone.forEach(function (id) { peers['delete'](id); changed = true; });
      });
      if (changed) notify();
    }

    function closeAll() {
      closed = true;
      if (beat) clearInterval(beat);
      if (hasWin) {
        document.removeEventListener('visibilitychange', onVisible);
        window.removeEventListener('online', wake);
        window.removeEventListener('pageshow', wake);
        window.removeEventListener('focus', wake);
      }
      if (helloTimer) clearTimeout(helloTimer);
      clients.forEach(function (c) {
        try {
          if (c.connected) c.publish(myTopic, '', { qos: 1, retain: true }, function () { c.end(true); });
          else c.end(true);
        } catch (e) { /* 이미 닫힘 */ }
      });
    }

    var ready = new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        closeAll();
        reject(new Error('연결 시간 초과'));
      }, JOIN_TIMEOUT_MS);

      BROKERS.forEach(function (url) {
        var c;
        try {
          c = mqtt.connect(url, {
            clientId: 'ssd_' + me + '_' + clients.length,
            clean: true,
            keepalive: 30,
            reconnectPeriod: 4000,
            connectTimeout: 8000,
            // 갑자기 끊기면 서버가 내 상태를 지워 준다
            will: { topic: myTopic, payload: '', qos: 1, retain: true }
          });
        } catch (e) { return; }
        clients.push(c);
        var peers = new Map();
        peers.rx = Date.now();
        seen.push(peers);
        c.on('connect', function () {
          peers.rx = Date.now();
          peers.up = true;   // 한 번이라도 연결된 적이 있다
          c.subscribe(base + '+', { qos: 1 }, function () {
            c.publish(base + HELLO, me, { qos: 1 });   // "저 왔어요"
            sendTo(c);
            if (!done) { done = true; clearTimeout(timer); resolve(); }
          });
        });
        c.on('message', function (topic, payload) { onMessage(peers, topic, payload); });
        // 이 서버와 끊기면 여기서 받은 상태는 믿을 수 없으니 비운다(다시 붙으면 새로 받는다)
        c.on('close', function () {
          if (!peers.size) return;
          peers.clear();
          notify();
        });
        c.on('error', function () { /* 자동으로 다시 연결한다 */ });
      });
      if (!clients.length && !done) { done = true; clearTimeout(timer); reject(new Error('연결 실패')); }
    });

    // 죽은 연결을 찾아 새로 연결한다
    function revive() {
      if (closed) return;
      var now = Date.now();
      clients.forEach(function (c, i) {
        var stale = c.connected && now - seen[i].rx > DEAD_MS;
        if (stale) { seen[i].rx = now; try { c.end(true, function () { if (!closed) c.reconnect(); }); } catch (e) { /* 다음 번에 다시 시도 */ } }
        // 처음 연결하는 중인 것은 건드리지 않는다(연결된 적이 있는 것만 다시 붙인다)
        else if (!c.connected && seen[i].up && !c.reconnecting) { try { c.reconnect(); } catch (e) { /* 자동 재시도에 맡긴다 */ } }
      });
    }
    // 화면이 다시 보이거나 인터넷이 돌아왔을 때
    function wake() {
      if (closed) return;
      revive();
      clients.forEach(function (c) { if (c.connected) c.publish(base + HELLO, me, { qos: 1 }); });
      sendAll();
    }
    function onVisible() { if (typeof document === 'undefined' || document.visibilityState === 'visible') wake(); }
    var hasWin = typeof window !== 'undefined' && window.addEventListener;
    if (hasWin) {
      document.addEventListener('visibilitychange', onVisible);
      window.addEventListener('online', wake);
      window.addEventListener('pageshow', wake);
      window.addEventListener('focus', wake);
    }

    beat = setInterval(function () {
      // 내 소식이 서버를 거쳐 돌아오는지로 연결이 살아 있는지 확인한다
      clients.forEach(function (c) { if (c.connected) c.publish(base + PING, me, { qos: 0 }); });
      sendAll(); sweep(); revive();
    }, BEAT_MS);

    var room = {
      id: me,
      peers: function () {
        var out = [];
        merged().forEach(function (v, id) {
          // skew: 상대 기기 시계와 내 시계의 차이(받은 시각 - 보낸 시각). 상대 시각을 내 시각으로 바꿀 때 더한다
          out.push({ id: id, presence: v.presence, updatedAt: v.updatedAt, skew: v.at - v.updatedAt, sameTab: id === me });
        });
        return out;
      },
      presence: function (p) {
        if (closed) return Promise.reject(new Error('닫힌 방'));
        mine = p;
        sendAll();
        return Promise.resolve();
      },
      // 내가 올린 상태를 지운다(방 목록에서 내 방을 내릴 때)
      clear: function () {
        mine = null;
        clients.forEach(function (c) { if (c.connected) c.publish(myTopic, '', { qos: 1, retain: true }); });
      },
      // 방 목록 등 수동 새로고침: 연결을 점검하고 HELLO를 다시 보내 최신 상태를 받는다
      refresh: function () {
        if (closed) return;
        sweep();
        wake();
      },
      onPeers: function (cb) {
        var l = { cb: cb };
        listeners.push(l);
        return function () {
          var i = listeners.indexOf(l);
          if (i >= 0) listeners.splice(i, 1);
        };
      },
      // 리액션 등 일회성 이벤트 전송 (보관하지 않음)
      emit: function (data) {
        if (closed || !clients.some(function (client) { return client.connected; })) return false;
        var ev = { id: me + '_' + Date.now() + '_' + Math.floor(Math.random() * 1000), from: me, d: data };
        var raw = JSON.stringify(ev);
        clients.forEach(function (c) { if (c.connected) c.publish(base + EVENT, raw, { qos: 1, retain: false }); });
        return true;
      },
      onEvent: function (cb) {
        var l = { cb: cb };
        evListeners.push(l);
        return function () {
          var i = evListeners.indexOf(l);
          if (i >= 0) evListeners.splice(i, 1);
        };
      },
      // 잠시 멈춤 상태 동기화 (보관 + 재접속 시 복구)
      setPause: function (data) {
        if (closed) return;
        pauseMine = { t: Date.now(), from: me, p: data };
        sendPauseAll();
      },
      onPause: function (cb) {
        var l = { cb: cb };
        pauseListeners.push(l);
        if (lastPause) {
          try { cb(lastPause.p, lastPause.sameTab, lastPause.skew, lastPause.t); } catch (e) {}
        }
        return function () {
          var i = pauseListeners.indexOf(l);
          if (i >= 0) pauseListeners.splice(i, 1);
        };
      },
      leave: function () {
        listeners = [];
        evListeners = [];
        pauseListeners = [];
        closeAll();
        return Promise.resolve();
      }
    };

    return ready.then(function () { return room; });
  }

  var api = { join: join };
  root.SSDRoom = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
