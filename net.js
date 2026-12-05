/* 둘이(QR) 모드용 연결 계층.
   로그인 없이 쓰는 공개 MQTT 중계 서버에 각자의 게임 상태를 올리고 서로 읽는다.
   비밀 수식은 올리지 않는다(게임이 끝났을 때만 공개).
   중계 서버 한 곳이 막혀도 되도록 여러 곳에 동시에 연결한다. */
(function (root) {
  'use strict';
  var mqtt = root.mqtt || (typeof require === 'function' ? require('mqtt') : null);

  var BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt'
  ];
  var PREFIX = 'ssd-game-v1/';
  var STALE_MS = 3 * 60 * 60 * 1000; // 3시간 넘은 상태는 버린다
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
    var peers = {}; // id -> {presence, updatedAt}
    var listeners = [];
    var mine = null; // 내가 마지막으로 올린 상태(JSON 문자열)
    var clients = [];
    var closed = false;

    function notify() {
      listeners.slice().forEach(function (l) {
        try { l.cb(); } catch (e) { /* 화면 쪽 오류는 연결을 끊지 않는다 */ }
      });
    }

    function onMessage(topic, payload) {
      if (topic.indexOf(base) !== 0) return;
      var id = topic.slice(base.length);
      var text = payload ? payload.toString() : '';
      if (!text) {
        if (peers[id]) { delete peers[id]; notify(); }
        return;
      }
      var msg;
      try { msg = JSON.parse(text); } catch (e) { return; }
      if (!msg || typeof msg !== 'object' || !msg.p) return;
      var t = +msg.t || 0;
      if (Date.now() - t > STALE_MS) return;
      if (peers[id] && peers[id].updatedAt > t) return; // 다른 서버에서 늦게 온 옛 상태
      peers[id] = { presence: msg.p, updatedAt: t };
      notify();
    }

    function sendTo(c) {
      if (mine === null || !c.connected) return;
      c.publish(myTopic, mine, { qos: 1, retain: true });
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
        c.on('connect', function () {
          c.subscribe(base + '+', { qos: 1 });
          sendTo(c); // 다시 연결되면 내 상태를 다시 올린다
          if (!done) { done = true; clearTimeout(timer); resolve(); }
        });
        c.on('message', onMessage);
        c.on('error', function () { /* 자동으로 다시 연결한다 */ });
      });
      if (!clients.length && !done) { done = true; clearTimeout(timer); reject(new Error('연결 실패')); }
    });

    function closeAll() {
      closed = true;
      clients.forEach(function (c) {
        try {
          if (c.connected) c.publish(myTopic, '', { qos: 1, retain: true }, function () { c.end(true); });
          else c.end(true);
        } catch (e) { /* 이미 닫힘 */ }
      });
    }

    var room = {
      peers: function () {
        return Object.keys(peers).map(function (id) {
          return { presence: peers[id].presence, updatedAt: peers[id].updatedAt, sameTab: id === me };
        });
      },
      presence: function (p) {
        if (closed) return Promise.reject(new Error('닫힌 방'));
        mine = JSON.stringify({ t: Date.now(), p: p });
        clients.forEach(sendTo);
        return Promise.resolve();
      },
      onPeers: function (cb) {
        var l = { cb: cb };
        listeners.push(l);
        return function () {
          var i = listeners.indexOf(l);
          if (i >= 0) listeners.splice(i, 1);
        };
      },
      leave: function () {
        listeners = [];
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
