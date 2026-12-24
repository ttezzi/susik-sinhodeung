// 브로커만 같은 테스트 컨텍스트의 탭 사이에서 모의해 net.js의 송신자 식별과 중복 수신 처리를 검증한다.
module.exports = async function ({br, base, ok, errs}) {
  const ctx = await br.createBrowserContext();
  const click = (p, sel) => p.evaluate(s => document.querySelector(s).click(), sel);
  async function player(name) {
    const p = await ctx.newPage();
    p.setDefaultTimeout(5500);
    await p.setViewport({width:320,height:740,isMobile:true,hasTouch:true});
    p.on('pageerror', e => errs.push(name + ': ' + e.message));
    // 뒤에 깔린 탭도 계속 그려지게 한다(가려진 탭은 누르기·기다리기가 멈춘다)
    await (await p.createCDPSession()).send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await p.setBypassServiceWorker(true);   // 둘째 탭부터 서비스워커가 진짜 mqtt를 내주면 공개 서버에 붙는다
    await p.setRequestInterception(true);
    p.on('request', req => {
      if (!req.url().includes('/vendor/mqtt.min.js')) return req.continue();
      req.respond({contentType:'text/javascript',body:'window.mqtt={connect:' + function connect(url) {
        const bus = new BroadcastChannel(url), handlers = {};
        const client = {
          connected:true, on(type, fn) { handlers[type] = fn; },
          subscribe(topic, options, cb) { cb(); },
          publish(topic, msg, options, cb) {
            bus.postMessage([topic,msg]);
            queueMicrotask(() => client.connected && handlers.message(topic,msg));   // 진짜 서버처럼 보낸 사람에게도 돌려준다
            if (cb) cb();
          },
          end() { client.connected = false; bus.close(); }
        };
        bus.onmessage = e => handlers.message(...e.data);
        queueMicrotask(() => handlers.connect());
        return client;
      }.toString() + '}'});
    });
    await p.goto(base);
    await p.$eval('#homeName', (e, name) => { e.value = name; }, name);
    await p.tap('#enterBtn');
    await p.waitForSelector('#bdTools:not([hidden])');
    return p;
  }
  const tabs = [];
  try {
    for (const name of ['가람','나래','다솜']) tabs.push(await player(name));
    const [host, guest, third] = tabs;
    await Promise.all(tabs.map(p => p.waitForFunction(() => document.querySelectorAll('[data-invite]').length === 2)));
    const chat = '#bdTools [data-bd-tab=chat]', invite = '#bdTools [data-bd-tab=invite]';
    await guest.tap(chat);
    ok('대기실 채팅은 열자마자 입력할 수 있다', await guest.evaluate(() => document.activeElement.id === 'bdInput'));
    await guest.$eval('#bdInput', e => { e.value = '입력 중'; window.draft = e; });
    await host.tap(chat);
    await host.$eval('#bdInput', e => { e.value = '<img src=x> 안녕'; });
    await host.tap('#bdSend');
    await guest.waitForSelector('#bdLog p');
    await third.waitForFunction(() => document.querySelector('#bdUnread').textContent.includes('1'));
    ok('공개 채팅은 HTML을 글자로 한 번만 표시하고 작성 중인 입력을 유지한다',
      await guest.evaluate(() => document.querySelectorAll('#bdLog p').length === 1 &&
        document.querySelector('#bdLog').innerText.includes('<img src=x> 안녕') && !document.querySelector('#bdLog img') &&
        window.draft === document.querySelector('#bdInput') && draft.value === '입력 중'));
    await guest.tap('#bdClose');
    await host.tap('#bdPop [data-bd-tab=invite]');
    const inviteGuest = () => host.evaluate(() => [...document.querySelectorAll('.bd-person')].find(el => el.textContent.includes('나래')).querySelector('button').click());
    await inviteGuest();
    await click(host,'[data-mkgame=link]');
    ok('초대 시 온라인 방식만 선택할 수 있다', !await host.$('[data-mk=lkMode][data-v=ai]'));
    await click(host,'[data-mk=nb][data-v="0"]');
    await click(host,'[data-mk=pwOn][data-v="1"]');
    await host.type('#pwIn','0371');
    await click(host,'#mkGoBtn');
    await guest.waitForSelector('#bdTools [data-decline]');
    ok('대기실에서 고른 상대에게만 초대를 표시한다', !await third.$('[data-accept]') &&
      await guest.$eval('#bdTools', e => e.textContent.includes('가람 님의 컬러링크 초대') && !e.textContent.includes('0371')));
    await click(guest,'#bdTools [data-decline]');
    await host.waitForFunction(() => document.querySelector('#uxToasts')?.textContent.includes('거절'));
    await click(host,invite);
    await host.waitForFunction(() => document.querySelectorAll('[data-invite]').length === 2);
    await inviteGuest();
    await guest.waitForSelector('#bdTools [data-accept]');
    await click(guest,'#bdTools [data-accept]');
    await guest.type('#pwIn','0371');
    await click(guest,'[data-act=pwok]');
    await host.waitForSelector('[data-lk=go]');
    ok('거절 후 기존 방에서 재초대하고 비밀번호를 거쳐 입장한다', await host.$eval('#bdTools', e => e.hidden));
    await host.evaluate(() => {
      window.__lkSeed = [1,2,3,4,5,6,7,8].find(s => SSDLink.rules.replay(s,[],[],{n:7,nb:0}).mover === 'A');
    });
    await guest.waitForFunction(() => SSDLink.peek().phase === 'lobby');
    await guest.bringToFront();
    await click(host,'[data-lk=go]');
    await guest.waitForSelector('#lkGrid');
    const gameChat = '[data-uxchat=toggle]';
    const chatFocused = () => guest.evaluate(() => document.activeElement.id === 'uxChatIn');
    await guest.tap(gameChat);
    ok('모바일 게임 채팅은 입력창에 포커스를 주지 않고 리액션을 보여 준다',
      !await chatFocused() && await guest.$eval('[data-uxrx]', b => b.offsetWidth > 0 && !b.disabled));
    await guest.tap('[data-uxrx]');
    await host.waitForSelector('.ux-chat-card.remote.emoji');
    await guest.tap(gameChat);
    ok('리액션 전송 후 다시 열어도 키패드를 요청하지 않는다', !await chatFocused());
    await guest.tap('#uxChatIn');
    ok('메시지 입력창을 직접 터치하면 입력할 수 있다', await chatFocused());
    await guest.keyboard.sendCharacter('좋은 경기');
    await guest.tap('[data-uxchat=send]');
    await host.waitForSelector('.ux-chat-card.remote:not(.emoji)');
    ok('직접 입력한 메시지가 상대에게 전달된다',
      await host.$eval('.ux-chat-card.remote:not(.emoji) .ux-chat-body', el => el.textContent === '좋은 경기'));
    await guest.tap(gameChat);
    ok('글을 보낸 다음에도 채팅을 열면 리액션부터 쓸 수 있다', !await chatFocused());
    await guest.tap('[data-uxchat=close]');
    await click(host,'[data-lk=pal][data-k="0"]');
    for(let i=0;i<2;i++) await click(host,'.lkc[data-c="0"]');
    await guest.waitForSelector('[data-lk=call]');
    ok('턴이 바뀌면 내 차례 알림은 다시 그려도 한 번만 표시된다', await guest.evaluate(() => {
      SSDLink.render(); SSDLink.render();
      return [...document.querySelectorAll('.ux-toast')].filter(e => e.textContent.includes('말을 놓을 차례')).length === 1;
    }));
    // OS에 실제 알림은 보내지 않고 로컬 서비스워커에 전달되는 요청을 확인한다.
    await host.evaluate(async () => {
      await navigator.serviceWorker.ready;
      Object.defineProperty(Notification,'permission',{get:()=>'granted'});
      Object.defineProperty(document,'hidden',{get:()=>true});
      window.alertsSent = [];
      ServiceWorkerRegistration.prototype.showNotification = async (title, options) => alertsSent.push({title,options});
    });
    await click(host,'[data-lk=alerts]');
    ok('둘째 턴에서 짝과 새 색을 차례로 확정해도 모든 칸의 위치와 크기가 유지된다', await guest.evaluate(() => {
      const rects = () => [...document.querySelectorAll('.lkc')].map(c => {
        const r = c.getBoundingClientRect();
        return [r.x,r.y,r.width,r.height];
      });
      const before = rects();
      for (const cell of [5,7]) {
        if (cell===7) document.querySelector('[data-lk=pal][data-k="1"]').click();
        for (let i=0;i<2;i++) {
          document.querySelector('.lkc[data-c="'+cell+'"]').click();
          if (rects().some((r,j) => r.some((v,k) => Math.abs(v-before[j][k]) > .5))) return false;
        }
      }
      return SSDLink.peek().n === 2;
    }));
    await host.waitForFunction(() => alertsSent.length > 0);
    ok('기기 알림을 켠 뒤 다른 탭에서 내 차례가 되면 서비스워커에 한 번만 요청한다', await host.evaluate(async () => {
      SSDLink.render(); SSDLink.render();
      await navigator.serviceWorker.ready;
      return alertsSent.length === 1 && alertsSent[0].options.tag === 'ssd-turn' &&
        alertsSent[0].options.body.includes('말을 놓을 차례');
    }));
    for(let i=0;i<2;i++) await click(host,'[data-lk=call]');
    await guest.waitForSelector('[data-lk=callack]');
    await click(guest,'[data-lk=callack]');
    for(let i=0;i<2;i++) await click(guest,'[data-lk=giveup]');
    await Promise.all([guest,host].map(p => p.waitForSelector('[data-lk=review]')));
    await click(guest,'[data-lk=review]');
    ok('양쪽의 AI 검토 결과가 일치하고 해답을 켜도 승패가 유지된다',
      await host.$eval('.lk-review', e => e.textContent.includes('증명 가능')) &&
      await guest.evaluate(() => SSDLink.peek().score.A === 1 && document.querySelectorAll('#lkSvg polyline').length === 2));
    await click(guest,'[data-lk=review]');
    ok('검토 해답을 끄면 실제 제출한 판으로 돌아온다', !await guest.$('#lkSvg polyline'));
    const checked = await third.evaluate(async () => {
      const R = SSDLink.rules;
      window.__lkSeed = [1,2,3,4,5,6,7,8].find(s => R.replay(s,[],[],{n:7,nb:0}).mover === 'A');
      const rects = () => Array.from(document.querySelectorAll('#lkGrid .lkc'), c => {
        const r = c.getBoundingClientRect();
        return [r.width,r.height,r.x,r.y];
      });
      let count = 0;
      for (const bn of [7,8,9,10,12]) for (const sh of R.SHAPE_LIST) {
        await SSDLink.startSolo('ai',{bn,sh,nb:4});
        const before = rects();
        document.querySelector('[data-lk=pal][data-k="0"]').click();
        const c = document.querySelector('.lkc[data-c]:not(.blk)').dataset.c;
        for (let i=0;i<2;i++) {
          document.querySelector('.lkc[data-c="'+c+'"]').click();
          const after = rects();
          if (after.length !== bn*bn || after.some((r,j) => Math.abs(r[0]-r[1]) > .5 ||
            r.some((v,k) => Math.abs(v-before[j][k]) > .5))) return [bn,sh,i];
          count++;
        }
      }
      return count;
    });
    ok('320px에서 모든 맵과 판 크기의 미리보기·확정 시 칸 크기와 위치가 유지된다', checked === 100, String(checked));
  } catch (e) {
    for (const tab of tabs) console.error(await tab.evaluate(() => [
      document.body.className, document.querySelector('#who').innerText,
      document.querySelector('#msg').innerText, SSDLink.peek().phase
    ]));
    console.error(e.stack,errs);
    throw e;
  } finally {
    await ctx.close();
  }
};
