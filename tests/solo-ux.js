// node tests/e2e.js --solo  (공개 대기실 연결 없이 같은 브라우저에서 새 탭과 복구 확인)
module.exports = async function ({br, base, ok, errs}) {
  console.log('\n[모바일 빠른 시작 · 전적 · 오늘의 문제]');
  const ctx = await br.createBrowserContext();
  async function lobby() {
    const p = await ctx.newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => d.accept());
    await p.setViewport({width:360,height:740,hasTouch:true,isMobile:true});
    // 오늘의 게임 3종은 날짜(한국 시각)마다 바뀐다. 수식신호등·기억포커가 함께 나오는 2026-12-26로 옮긴다
    await p.evaluateOnNewDocument(()=>{
      const D=Date,k=D.UTC(2026,11,26)-Math.floor((D.now()+324e5)/864e5)*864e5;
      window.Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+k);}static now(){return D.now()+k;}};
    });
    await p.goto(base);
    await p.evaluate(() => {
      window.SSDRoom.join = async () => ({peers:()=>[], clock:()=>0, onPeers:()=>()=>{}, leave:async()=>{}});
      document.querySelector('#homeName').value='검수자';
    });
    await p.tap('#enterBtn');
    await p.waitForSelector('[data-ltab="quick"]');
    await p.waitForSelector('[data-qai=rect]');
    return p;
  }
  async function solve(p) {
    await p.waitForSelector('#pad [data-k="ok"]:enabled');
    await p.evaluate(() => {
      const answer=JSON.parse(sessionStorage.getItem('ssd-solo')).secret;
      for(const ch of answer) document.querySelector('#pad [data-k="'+ch+'"]').click();
      document.querySelector('#pad [data-k="ok"]').click();
    });
    await p.waitForSelector('#resPop',{visible:true});
  }
  try {
    const catalog=await lobby();
    for (const [width,height,cols] of [[320,640,3],[360,740,3],[768,1024,3],[1280,800,5]]) {
      await catalog.setViewport({width,height,hasTouch:true,isMobile:true});
      ok(width+'px 빠른 시작에서 9개 게임을 모두 볼 수 있다',await catalog.evaluate(cols=>{
        const tiles=[...document.querySelectorAll('[data-qai]')];
        return tiles.length===9 && tiles.every(t=>t.querySelector('.game-art') && t.getBoundingClientRect().bottom<=innerHeight)
          && new Set(tiles.map(t=>t.offsetLeft)).size===cols && document.documentElement.scrollWidth<=innerWidth;
      },cols));
    }
    await catalog.setViewport({width:360,height:740,hasTouch:true,isMobile:true});
    await catalog.tap('[data-ltab=rooms]');
    await catalog.tap('[data-lflt=rect]');
    ok('열린 방에서는 네모 세기 필터와 새로고침을 사용할 수 있다',await catalog.evaluate(()=>
      document.querySelector('[data-lflt=rect]').getAttribute('aria-pressed')==='true' &&
      document.querySelector('#lobbyRefreshBtn').offsetWidth>0 && !document.querySelector('[data-qai]')));
    await catalog.tap('[data-act=lmake]');
    ok('방 만들기에서도 같은 9개 게임을 고른다',await catalog.evaluate(()=>
      [...document.querySelectorAll('[data-mkgame]')].map(t=>t.dataset.mkgame).join('|')===
      [...document.querySelectorAll('[data-rtab]')].map(t=>t.dataset.rtab).join('|')));
    const most=async g=>{await catalog.tap('[data-mkgame='+g+']');const n=await catalog.$eval('[data-mk=max].on',e=>e.dataset.v);await catalog.tap('[data-act=mkstep1]');return n};
    const seats=[await most('word'),await most('roulette'),await most('word')].join();
    ok('러시안 룰렛의 인원이 다음에 고른 게임에 남지 않는다',seats==='4,6,4',seats);
    await catalog.close();
    for (const [game,answer] of Object.entries({math:1,link:0,word:2,poker:1,wall:0,omok:2,cube:0,rect:1,roulette:1})) {
      const practice=await lobby();
      await practice.tap('[data-qai="'+game+'"]');
      await practice.tap('[data-practice="'+game+'"]');
      await practice.tap('[data-answer="'+((answer+1)%3)+'"]');
      await practice.tap('[data-answer="'+answer+'"]');
      ok(game+' 연습에서 재시도 후 정답 해설을 보고 전적은 유지된다',
        await practice.evaluate(()=>document.querySelector('.lesson [role="status"]').innerText.includes('정답이에요')
          && !SSDUX.getStats().keys.length && !document.querySelector('body.mathplay')));
      await practice.keyboard.press('Escape');
      await practice.close();
    }
    for (let n=1; n<=2; n++) {
      const p=await lobby();
      await p.tap('[data-qai="math"]');
      await p.waitForSelector('[data-act="sstart"]');
      await p.tap('[data-act="sstart"]');
      await p.waitForSelector('#pad [data-k="ok"]:enabled');
      ok('360×740 화면에서 확인 버튼까지 한 화면에 들어온다',await p.evaluate(() =>
        document.querySelector('#pad [data-k="ok"]').getBoundingClientRect().bottom<=innerHeight && !scrollY));
      await solve(p);
      ok('새 탭에서도 혼자하기 '+n+'승이 정확히 누적된다',await p.evaluate(()=>SSDUX.getStats().g.math.w)===n);
      await p.close();
    }
    const p=await lobby();
    await p.tap('#dailyBtn');
    await p.tap('[data-uxdl="math"]');
    await p.waitForSelector('[data-cell="6"]');
    await p.reload();
    await solve(p);
    ok('새로고침 후에도 오늘의 수식신호등으로 완료된다',await p.evaluate(() =>
      !!SSDUX.getDaily().done.math && SSDUX.getStats().g.math.w===3));
    await p.close();

    const q=await lobby();
    ok('데일리 이후에도 일반 수식 설정과 최근 게임이 유지된다',await q.evaluate(()=>
      SSDUX.getRecentSolo().cfg.L===6 && JSON.parse(localStorage['ssd-set']).L===6));
    await q.tap('#statsBtn');
    await q.tap('[data-uxst="reset"]');
    await q.tap('[data-uxcf="no"]');
    ok('초기화 취소 시 전적을 유지한다',await q.evaluate(()=>SSDUX.getStats().g.math.w===3));
    await q.tap('[data-uxst="reset"]');
    await q.tap('[data-uxcf="yes"]');
    ok('초기화 확정 시 일반 전적만 초기화한다',await q.evaluate(()=>
      SSDUX.getStats().g.math.w===0 && !!SSDUX.getDaily().done.math));
    await q.tap('[data-uxst="close"]');
    await q.tap('[data-qai="link"]');
    await q.tap('#mkGoBtn');
    await q.waitForSelector('#lkGrid');
    ok('설정 하단에서 컬러링크 시작 시 처음부터 보인다',await q.evaluate(() =>
      scrollY===0 && document.querySelector('#lkGrid').getBoundingClientRect().top>=0));
    await q.tap('#dailyBtn');
    await q.tap('[data-uxdl="poker"]');
    await q.waitForSelector('#navPop',{visible:true});
    await q.tap('[data-na="no"]');
    ok('데일리 이동을 취소하면 원래 컬러링크 판이 유지된다',await q.evaluate(() =>
      !!document.querySelector('#lkGrid') && !SSDPoker.active()));
    await q.close();

    const mobile=await lobby();
    const back=async selector=>{
      await mobile.evaluate(()=>history.back());
      await mobile.waitForSelector(selector,{visible:true});
    };
    await back('body.home #homeName');
    ok('뒤로가면 대화명과 접힌 규칙, 업데이트 시각이 보인다',await mobile.evaluate(()=>
      document.querySelector('#homeName').value==='검수자' && document.querySelector('#rulesBox').hidden &&
      /^update \d{8}-\d{4}$/.test(document.querySelector('.ver').innerText)));
    await mobile.tap('#ruleToggle');
    for(const game of ['word','link','wall','omok','cube','rect','roulette','math','poker']){
      await mobile.tap('#tab-'+game);
      await mobile.waitForSelector('#rules-'+game,{visible:true});
    }
    ok('게임별 탭에서 선택한 규칙만 펼치고 기억포커의 순서와 족보를 볼 수 있다',await mobile.evaluate(()=>
      document.querySelectorAll('[data-rpan]:not([hidden])').length===1 &&
      document.querySelectorAll('#rules-poker ol:first-of-type li').length===4 &&
      document.querySelectorAll('#rules-poker .poker-ranks li').length===10));
    await back('#ruleToggle[aria-expanded="false"]');
    await mobile.tap('#enterBtn');
    await mobile.tap('[data-ltab="quick"]');
    await mobile.tap('[data-qai="poker"]');
    await mobile.tap('#mkGoBtn');
    await mobile.waitForSelector('[data-pk="memok"]');
    const cardRects=()=>mobile.$$eval('#pkGrid .pkc',cards=>cards.map(card=>{
      const r=card.getBoundingClientRect();
      return [r.x,r.y,r.width,r.height].map(Math.round);
    }));
    await new Promise(r=>setTimeout(r,1300));
    const face=await cardRects();
    await mobile.tap('[data-pk="memok"]');
    await mobile.waitForSelector('[data-pk="card"]');
    await new Promise(r=>setTimeout(r,1000));
    const flipped=await cardRects();
    ok('암기와 선택 시 카드 16장의 크기와 위치가 유지된다',face.length===16 && face.every(r=>r[2]>=60 && r[3]>=50)
      && JSON.stringify(face)===JSON.stringify(flipped),JSON.stringify([face[0],flipped[0]]));
    await mobile.tap('[data-pk="card"][data-i="0"]');
    await back('#navPop [data-na="no"]');
    await back('body.poker #pkGrid');
    await mobile.waitForSelector('#navPop',{hidden:true});
    ok('게임 중 뒤로가기는 이동 확인을 띄우고 취소하면 고른 카드가 유지된다',await mobile.$eval('#pkGrid .sel .pksel',e=>e.innerText==='1'));
    await mobile.tap('[data-pk="card"][data-i="15"]');
    await mobile.tap('[data-pk="pickok"]');
    await mobile.waitForSelector('[data-pk="revall"]');
    await mobile.tap('[data-pk="revall"]');
    await mobile.waitForSelector('[data-pk="next"]');
    ok('1라운드 종료 후 누적 점수와 라운드 승자 배너가 한 번씩 표시된다',await mobile.evaluate(()=>
      document.querySelectorAll('#who #pkSc b').length===2 && document.querySelectorAll('#pkSc').length===1 &&
      document.querySelectorAll('.pkrole.rev.win').length===1 && /님 (공동 )?승리! \(\+1점\)/.test(document.querySelector('.pkrole.rev.win').innerText)));
    await back('#navPop [data-na="yes"]');
    await mobile.tap('[data-na="yes"]');
    await mobile.waitForSelector('[data-ltab="quick"]');
    await back('body.home #homeName');
    await mobile.close();

    const words=await lobby();
    await words.tap('[data-qai="word"]');
    await words.tap('[data-mk="max"][data-v="3"]');
    await words.tap('#mkGoBtn');
    await words.waitForSelector('#wdPick');
    ok('히든워드는 상단에 규칙과 진행 순서를 반복하지 않는다',await words.evaluate(()=>
      document.querySelector('#info').textContent.includes('히든워드') &&
      !document.querySelector('#wdSteps,#wdRole,#wdLast,[data-wd="help"]') &&
      document.querySelector('[data-wd="tolist"]').innerText==='그만하기'));
    await words.tap('#ruleToggle');
    ok('하단 게임규칙은 현재 히든워드 탭을 펼친다',await words.evaluate(()=>
      document.querySelector('#tab-word').ariaSelected==='true' &&
      document.querySelector('#rules-word').innerText.includes('피스 2개')));
    await words.tap('#ruleToggle');
    await words.tap('[data-wd="pick"][data-i="0"]');
    await words.tap('[data-wd="pickok"]');
    await words.waitForSelector('#wdIn[data-wdin="hint"]');
    const hint=await words.evaluate(()=>{
      const secret=SSDWord.peek().sec[0];
      return SSDWord.rules.pool().find(w=>SSDWord.rules.score(secret,w)<95);
    });
    await words.type('#wdIn',hint);
    await words.tap('[data-wd="hint"]');
    ok('출제자는 제출한 공개 단어와 점수를 보고 계속 입력한다',await words.evaluate(v=>
      document.querySelector('#wdLive .wdc-w').textContent===v &&
      !!document.querySelector('#wdIn[data-wdin="hint"]') && !document.querySelector('[data-wd="hend"]'),hint));
    // 내 첫 출제 완료 후 두 번째 출제자의 2차 추리 중, 상대가 먼저 답을 낸 상황을 재현한다.
    await words.evaluate(()=>{
      const game=JSON.parse(sessionStorage['ssd-wd-solo']);
      const [setter,other]=game.ai.map(bot=>bot.rec);
      game.rec.j['0.0']={w:[1],open:game.sec[0]};
      setter.g['0.0.0']=game.sec[0];
      game.ai[0].sec[0]='가을';
      setter.h['0.0']={s:[61],end:1,rv:'낙엽',ri:0};
      setter.j['0.0']={w:[],open:''};
      game.rec.g['0.1.0']='단풍나무';
      other.g['0.1.0']='산책로';
      setter.h['0.1']={s:[74],end:1,rv:'계절',ri:0};
      other.g['0.1.1']='미공개답';
      game.gKey='';
      sessionStorage['ssd-wd-solo']=JSON.stringify(game);
    });
    await words.reload();
    await words.waitForSelector('#wdIn[data-wdin="guess"]');
    await words.waitForFunction(()=>SSDWord.peek().data==='ok');
    ok('채점된 내 오답이 먼저 나오고 상대가 방금 제출한 답은 채점 전까지 보이지 않는다',await words.evaluate(()=>{
      const rows=Array.from(document.querySelectorAll('#wdLive .wdmisses'),el=>el.textContent);
      return rows.join('|')==='내 오답단풍나무|상대 오답산책로' &&
        !document.querySelector('#board').textContent.includes('미공개답');
    }));
    await words.type('#wdIn','저녁노을');
    await words.tap('[data-wd="guess"]');
    await words.waitForSelector('#wdResPop',{visible:true});
    ok('채점 결과에도 내 답이 먼저 표시된다',await words.evaluate(()=>
      Array.from(document.querySelectorAll('#wdResPop .wdla b'),el=>el.innerText).join('|')==='저녁노을|미공개답'));
    await words.close();

    const wide=await lobby();
    await wide.tap('[data-qai="link"]');
    await wide.tap('[data-mk="lkMode"][data-v="puzzle"]');
    await wide.tap('[data-mk="bn"][data-v="12"]');
    await wide.tap('[data-mk="nb"][data-v="0"]');
    await wide.tap('[data-mk="diff"][data-v="hard"]');
    await wide.evaluate(()=>{window.__lkSeed=1212});
    await wide.tap('#mkGoBtn');
    await wide.waitForSelector('#lkGrid[data-n="12"]');
    await wide.reload();
    await wide.waitForSelector('#lkGrid[data-n="12"]');
    ok('확장 퍼즐은 새로고침해도 16쌍 넘는 말과 144칸을 유지한다',await wide.evaluate(()=>
      document.querySelectorAll('#lkGrid [data-c]').length===144 && document.querySelectorAll('#lkGrid .lkst').length>32
      && SSDUX.getRecentSolo().cfg.bn===12 && document.documentElement.scrollWidth<=innerWidth));
    await wide.close();

    for (const [game,key] of Object.entries({math:'ssd-solo',link:'ssd-lk-solo',word:'ssd-wd-solo',
      poker:'ssd-pk-solo',wall:'ssd-wl-solo',omok:'ssd-om-solo',cube:'ssd-cb-solo',rect:'ssd-rt-solo',roulette:'ssd-rr-solo'})) {
      const setup=await lobby();
      await setup.tap('[data-qai="'+game+'"]');
      if(game==='math'){
        await setup.tap('[data-len="8"]');
        await setup.tap('[data-act="sstart"]');
      }else{
        await setup.tap('[data-mk="diff"][data-v="easy"]');
        await setup.tap('#mkGoBtn');
      }
      await setup.waitForFunction(k=>!!sessionStorage.getItem(k),{},key);
      await setup.close();
      const recent=await lobby();
      await recent.tap('#recentSoloBtn');
      await recent.waitForFunction(k=>!!sessionStorage.getItem(k),{},key);
      ok(game+' 최근 설정으로 바로 새 판이 열린다',await recent.evaluate((k,g)=>{
        const saved=JSON.parse(sessionStorage.getItem(k));
        return SSDUX.getRecentSolo().game===g && !saved.dailyDate &&
          (g==='math'?saved.L===8:saved.diff==='easy') && (g==='omok'||!scrollY);   // 오목은 내 차례가 되면 판이 보이게 스스로 올린다
      },key,game));
      await recent.close();
    }

    const om=await lobby();
    await om.evaluate(()=>{window.__omSeed=[1,2,3,4,5,6,7,8].find(s=>SSDOmok.rules.firstSelector(s)===0)});
    await om.tap('[data-qai="omok"]');
    await om.tap('#mkGoBtn');
    await om.waitForSelector('.omcell.tap[data-r="7"][data-c="7"]');
    await om.$eval('.omcell.tap[data-r="7"][data-c="7"]',e=>e.click());
    await om.waitForSelector('.omcell .omguide');
    const omBoard=await om.evaluate(()=>{
      const hs=[...document.querySelectorAll('#omGrid .omcell[data-c="0"],#omGrid .omcell.l')].map(e=>e.getBoundingClientRect().height);
      const dots=[...document.querySelectorAll('.omcell .omguide')].map(e=>{
        const r=e.getBoundingClientRect(),s=getComputedStyle(e);
        return [Math.abs(r.width-r.height)<1&&r.width>4,s.borderRadius,s.backgroundColor].join('/');
      });
      return {rows:hs.length,gap:Math.max(...hs)-Math.min(...hs),dots:[...new Set(dots)].join(' ')};
    });
    ok('오목에서 첫 점을 눌러도 판의 줄 높이가 같고 안내 점은 동그란 초록이다',
      omBoard.rows===15 && omBoard.gap<1 && omBoard.dots==='true/50%/rgba(127, 224, 179, 0.75)',JSON.stringify(omBoard));
    await om.close();

    for (const [game,prefix] of [['cube','cb'],['rect','rt']]) {
      const p=await lobby();
      await p.tap('[data-qai='+game+']');
      const mode='[data-mk='+prefix+'Mode]';
      await p.tap(mode+'[data-v=solo]');
      await p.tap('[data-mk=diff][data-v=hard]');
      if(game==='cube') await p.tap('[data-mk=cbView][data-v=rot]');
      await p.tap('#mkGoBtn');
      const key=k=>'[data-'+prefix+'=key][data-k="'+k+'"]';
      await p.waitForSelector(key('ok'));
      for (const [width,height] of [[320,640],[360,740],[390,844],[1280,800]]) {
        await p.setViewport({width,height,hasTouch:true,isMobile:true});
        ok(game+' '+width+'px에서 판과 숫자판이 한 화면에 들어온다',await p.evaluate(()=>{
          const box=s=>document.querySelector(s).getBoundingClientRect();
          const stage=box('.cbstage,.rtstage'), pad=box('.cbpad,.rtpad'), score=box('.cbsc,.rtsc');
          return stage.top>=0 && stage.bottom<=innerHeight && pad.bottom<=innerHeight && score.top>=pad.bottom
            && document.documentElement.scrollWidth<=innerWidth && scrollY===0;
        }));
      }
      await p.setViewport({width:360,height:740,hasTouch:true,isMobile:true});
      const total=await p.evaluate(g=>(g==='cube'?SSDCube:SSDRect).peek().total,game);
      for(const n of String(total)) await p.tap(key(n));
      await p.tap(key('ok'));
      await p.waitForSelector('[data-'+prefix+'=next]');
      ok(game+' 정답 제출 뒤 풀이를 다시 볼 수 있다',!!await p.$(game==='cube'?'[data-cb=layer]':'.rthlbox'));
      await p.close();
      const prev=await lobby();
      await prev.tap('[data-qai='+game+']');
      await prev.tap(mode+'[data-v=online]');
      ok(game+' 타임어택 후 온라인으로 바꿔도 2명 이상 선택된다',
        await prev.$eval('#mkMax .chip.on',b=>+b.dataset.v>=2 && !b.hidden));
      await prev.close();
    }

    const rr=await lobby();
    await rr.evaluate(()=>{window.__rrStepMs=1});
    await rr.tap('[data-qai=roulette]');
    await rr.tap('#mkGoBtn');
    await rr.waitForFunction(()=>{const d=SSDRoulette.peek();return d.phase==='play'&&d.mover===d.me});
    for (const [width,height] of [[320,640],[360,640],[390,844],[1280,800]]) {
      await rr.setViewport({width,height,hasTouch:true,isMobile:true});
      const bad=[];
      for (const [kind,n] of [['o',6],['h',6],['r',2],['t',3]]) {
        await rr.tap('[data-rr=kind][data-k='+kind+']');
        await rr.tap('[data-rr=opt][data-v="1"]');
        bad.push(...await rr.evaluate((kind,n)=>{
          const box=e=>e.getBoundingClientRect(), all=s=>[...document.querySelectorAll(s)], out=[];
          // 화면 안에 있고, 가운데를 눌렀을 때 다른 것에 가리지 않아야 한다
          const seen=e=>{const r=box(e);return !e.disabled && r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=innerWidth && e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
          const acts=all('[data-rr=kind]'), opts=all('[data-rr=opt]'), panel=box(document.querySelector('.rrpanel'));
          const parts=all('.rrtable .rrs,.rrtable .rrc').map(box), top=box(document.querySelector('#topGauge')).bottom;
          if(acts.length!==4||!acts.every(seen)) out.push('행동 단추');
          if(opts.length!==n||!opts.every(seen)) out.push('고르기');
          if(!seen(document.querySelector('[data-rr=ok]'))) out.push('확정');
          if(!parts.every(r=>r.top>=top && (r.bottom<=panel.top||r.right<=panel.left) && r.left>=0 && r.right<=innerWidth)) out.push('판');
          if(scrollY||document.documentElement.scrollWidth>innerWidth) out.push('스크롤');
          return out.map(x=>kind+' '+x);
        },kind,n));
      }
      ok('러시안 룰렛 '+width+'×'+height+'에서 판·행동 단추·칸 고르기·확정이 가리지 않고 한 화면에 들어온다',!bad.length,bad.join(', '));
    }
    await rr.close();
  } finally { await ctx.close(); }
};
