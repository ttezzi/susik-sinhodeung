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
    await p.goto(base);
    await p.evaluate(() => {
      window.SSDRoom.join = async () => ({peers:()=>[], onPeers:()=>()=>{}, leave:async()=>{}});
      document.querySelector('#homeName').value='검수자';
    });
    await p.tap('#enterBtn');
    await p.waitForSelector('[data-ltab="quick"]');
    await p.tap('[data-ltab="quick"]');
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
    for (const [game,answer] of Object.entries({math:1,link:0,word:2,poker:1,wall:0,omok:2})) {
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
    for(const game of ['word','link','wall','omok','math','poker']){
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
    ok('1라운드 종료 후 상단에 누적 점수만 한 번 표시된다',await mobile.evaluate(()=>
      document.querySelectorAll('#who #pkSc b').length===2 && document.querySelectorAll('#pkSc').length===1 &&
      !/승리|👑/.test(document.querySelector('.box').innerText+document.querySelector('#msg').innerText)));
    await back('#navPop [data-na="yes"]');
    await mobile.tap('[data-na="yes"]');
    await mobile.waitForSelector('[data-ltab="quick"]');
    await back('body.home #homeName');
    await mobile.close();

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
      poker:'ssd-pk-solo',wall:'ssd-wl-solo',omok:'ssd-om-solo'})) {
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
          (g==='math'?saved.L===8:saved.diff==='easy') && !scrollY;
      },key,game));
      await recent.close();
    }
  } finally { await ctx.close(); }
};
