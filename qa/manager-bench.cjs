// 本机内存服或只读广州验证。实际走完赛前、临场与死球换人，再替换回调覆盖取消和拒绝路径。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');

(async()=>{
  const {startServer} = await import('../tencent/server.mjs');
  const online=process.env.PH_GUANGZHOU==='1';
  const server = online?null:await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,
    dbFile:':memory:',turnSecret:'',turnHost:''});
  const browser = await chromium.launch({args:['--mute-audio'],executablePath:process.env.CHROME_PATH || undefined});
  try {
    const origin=online?'https://106.52.182.254':'http://127.0.0.1:'+server.port, errors=[];
    const page=await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block',reducedMotion:'reduce'});
    page.setDefaultTimeout(online?45000:7000);
    page.on('pageerror',e=>errors.push(e.stack));
    await page.routeWebSocket('**/*',s=>s.close());
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin && ['GET','HEAD'].includes(r.request().method())?r.continue():r.abort());
    await page.addInitScript(()=>localStorage.setItem('ph_autofs','off'));
    await page.goto(origin+'/?mode=manager&form=0&opening=0',{waitUntil:'domcontentloaded'});
    await page.waitForSelector('#manager-board > *');
    assert.equal(await page.evaluate(()=>window.__API_BASE__),origin);
    await page.evaluate(()=>{
      const m=PH.manager, save={...m.get(),team:['curry','giannis','sengun'],reserves:['naw','hsabonar01'],pack:null,coachId:6};
      localStorage.setItem(m.key,JSON.stringify(save));
      PH.managerView.open();
    });
    const mount=(n,pending=null)=>page.evaluate(({n,pending})=>{
      const el=document.querySelector('#gm-break .mg-rotation');
      const team=Object.freeze(PH.game.G.players.slice(0,3).map(p=>p.arch.key));
      const reserves=Object.freeze(PH.T3.T.manager.rotation.reserves.slice(0,n));
      const rotation={pending,energy:k=>({curry:0,hsabonar01:28.6,sengun:54,naw:87,giannis:100})[k]};
      window.req=[]; window.reject=false;
      PH.managerBench.mount(el,{team,reserves,rotation,onSub(slot,key){
        window.req.push([slot,key]);
        if (window.reject) return false;
        if (rotation) {
          const list=rotation.pending || [];
          const next=key ? [...list,{slot,key}] : list.filter(s=>slot!=null && s.slot!==slot);
          rotation.pending=next.length?next:null;
        }
        return true;
      }});
    },{n,pending});
    const ui=s=>page.locator('.mg-rotation:visible '+s), slots=ui('[data-mb-slot]'), subs=ui('[data-mb-reserve]');
    const req=()=>page.evaluate(()=>window.req);
    const cancel=ui('[data-mb-cancel]');
    async function layout(tag,sizes) {
      for(const [width,height] of sizes) {
        await page.setViewportSize({width,height});
        await page.mouse.move(0,0);
        const before=await ui('.mb-row').evaluate(row=>{
          const rect=row.getBoundingClientRect();
          const bad=[row,...row.querySelectorAll('.mb-floor,.mb-bench,.mb-player,.mb-stats,.mb-energy,.mb-action')]
            .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className);
          return {left:rect.x,right:rect.right,h:rect.height,bad};
        });
        assert.ok(before.left>=-1 && before.right<=width+1 && !before.bad.length,`${tag} ${width} ${JSON.stringify(before)}`);
        const box=await page.locator('#gm-break [data-act=resume]').boundingBox();
        assert.ok(box.y>=0 && box.y+box.height<=height+1,`${width} 继续比赛超出视口 ${JSON.stringify(box)}`);
        if(width===844 || width===667 || width===568) {
          const last=await ui('.mb-order').boundingBox();
          assert.ok(last.y+last.height<=box.y,`${width} 底栏遮住换人清单 ${last.y+last.height} > ${box.y}`);
        }
        if (process.env.PH_SHOTS) {
          fs.mkdirSync(process.env.PH_SHOTS,{recursive:true});
          await page.screenshot({path:path.join(process.env.PH_SHOTS,'bench-'+tag+'-'+width+'.png'),animations:'disabled'});
        }
      }
    }
    const sizes=[[1920,1080],[1280,720],[1024,768],[844,390],[667,375],[568,320],[390,844],[320,680],[1366,768]];
    const shot=async name=>{
      if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,'lineup-'+name+'.png'),animations:'disabled'});
    };
    await shot('team');
    // 主页球员卡保留属性入口，换人、战术从同一按钮进入。
    assert.equal(await page.locator('.mg-squad [data-act=adjust]').count(),0);
    assert.equal(await page.locator('.mg-squad [data-detail][data-slot]').count(),3);
    const row=page.locator('[data-act=lineup]');
    await row.click();
    assert.equal(await page.locator('[data-slot="1"]').getAttribute('aria-pressed'),'false');
    await page.locator('[data-act=cancel-plan]').first().click();
    assert.ok(await row.evaluate(b=>document.activeElement===b));
    await page.locator('[data-act=lineup]').click();
    await page.locator('[data-lead="1"]').click();
    assert.equal(await page.locator('[data-plan=core][data-choice="1"]').getAttribute('aria-pressed'),'true');
    await page.locator('[data-act=undo]').click();
    await page.locator('[data-slot="1"]').click();
    await page.locator('[data-mb-reserve=naw]').click();
    const coreFace=()=>page.locator('#manager-board [data-plan=core][data-choice="1"] canvas').getAttribute('data-gm-face');
    assert.equal(await coreFace(),'naw');
    await page.locator('[data-plan=attack][data-choice=cut]').click();
    await page.locator('[data-act=undo]').click();
    assert.equal(await coreFace(),'naw');
    await page.locator('[data-act=undo]').click();
    assert.equal(await coreFace(),'giannis');
    assert.ok(await page.isDisabled('[data-act=apply]'));
    const names=()=>page.locator('.mg-rotation:visible .mb-player canvas,.mb-lineup canvas').evaluateAll(cs=>cs.map(c=>c.dataset.gmFace));
    const reserve=page.locator('.mb-lineup [data-mb-reserve]').last(), starter=page.locator('.mb-lineup [data-slot="2"]');
    const original=['curry','giannis','sengun','naw','hsabonar01'];
    assert.deepEqual(await names(),original);
    await reserve.click();
    // 原来全局的焦点样式盖住了待机色。检查实际绘制结果，包括刚点完、鼠标还停在卡上时。
    const dim=async card=>assert.ok(await card.evaluate(b=>{
      const css=getComputedStyle(b);
      return css.filter==='none' && css.backgroundColor.match(/\d+/g).slice(0,3).every(n=>+n<85);
    }));
    await dim(reserve);
    assert.ok(await page.isDisabled('[data-act=apply]'));
    assert.equal(await page.locator('.mb-lineup .mb-next .mb-intent').evaluateAll(bs=>bs.every(b=>getComputedStyle(b).backgroundColor==='rgb(131, 255, 218)')),true);
    await shot('select');
    assert.equal(await page.locator('.mb-lineup .mb-next[data-slot]').count(),3);
    assert.equal(await reserve.locator('.mb-intent').textContent(),'待上场');
    await reserve.click();
    assert.equal(await page.locator('.mb-lineup .mb-next').count(),0);
    await reserve.click();
    await starter.locator('canvas').click();
    assert.deepEqual(await names(),['curry','giannis','hsabonar01','naw','sengun']);
    assert.ok(await page.isEnabled('[data-act=apply]'));
    await shot('preview');
    await page.locator('[data-slot="2"]').click();
    assert.equal(await starter.getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('.mb-lineup .mb-next[data-mb-reserve]').count(),2);
    await reserve.click();
    assert.deepEqual(await names(),original);
    await page.locator('[data-slot="0"]').click(); await page.locator('[data-slot="2"]').click();
    assert.deepEqual(await names(),['sengun','giannis','curry','naw','hsabonar01']);
    await starter.click(); await reserve.click();
    assert.deepEqual(await names(),['sengun','giannis','hsabonar01','naw','curry']);
    await page.locator('[data-act=cancel-plan]').first().click();
    await page.locator('[data-act=tactics]').click();
    await shot('tactics');
    await page.locator('[data-plan=attack][data-choice=pick]').click();
    assert.equal(await page.locator('.mb-lineup [data-slot]:visible').count(),3);
    assert.equal(await page.locator('[data-plan=attack]:visible').count(),5);
    await page.locator('[data-act=apply]').click();
    await page.locator('[data-act=lineup]').click();
    await page.setViewportSize({width:390,height:844});
    await reserve.click(); await shot('mobile-select');
    await starter.click(); await shot('mobile-preview');
    assert.deepEqual(await page.evaluate(()=>PH.manager.get().team),original.slice(0,3));
    for (const width of [390,320]) {
      await page.setViewportSize({width,height:740});
      assert.ok(await page.locator('[data-act=apply]').evaluate(b=>b.scrollWidth<=b.clientWidth+1 &&
        b.getBoundingClientRect().bottom<=innerHeight && document.querySelector('#menu').scrollWidth<=innerWidth+1),'窄屏须能看到完整的保存按钮');
    }
    await page.locator('[data-act=apply]').click();
    await page.setViewportSize({width:1366,height:768});
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('[data-act=lineup]').click();
    assert.deepEqual(await names(),['curry','giannis','hsabonar01','naw','sengun']);
    await starter.focus(); await page.keyboard.press('Enter');
    await page.waitForSelector('.mb-lineup .mb-next');
    await reserve.click();
    assert.deepEqual(await names(),original);
    await page.locator('[data-act=apply]').click();
    await page.locator('[data-act=start]').click();
    await page.evaluate(()=>{if(PH.game.G.intro) PH.game.introEnd()});
    await page.waitForFunction(()=>PH.game.G.phase==='live');
    await page.locator('#gm-change').click();
    await page.waitForSelector('#gm-break .mg-desk');
    assert.deepEqual(await names(),original);
    // 临场配对只改变下次开球的预演，检查对位，再从对位区撤销换人。
    await page.locator('#gm-break [data-lead="2"]').click();
    assert.equal(await page.evaluate(()=>PH.T3.T.manager.plan.core),2);
    await slots.nth(1).click(); await subs.first().click();
    assert.equal(await page.evaluate(()=>PH.game.G.players[1].arch.key),'giannis');
    await page.locator('#gm-break [data-mt-tab=matchups]').click();
    const mark=page.locator('#gm-break [data-defender="1"] canvas');
    assert.equal(await mark.getAttribute('data-gm-face'),'naw');
    assert.equal(await page.locator('#gm-break .mt-head em').textContent(),'下次开球预演');
    await page.locator('#gm-break [data-plan=defense][data-choice=arc]').click();
    assert.equal(await page.evaluate(()=>PH.T3.T.manager.plan.defense),'arc');
    await cancel.click();
    assert.equal(await mark.getAttribute('data-gm-face'),'giannis');
    await page.locator('#gm-break [data-mt-tab=tactics]').click();
    const expected=await page.evaluate(()=>PH.game.G.players.slice(0,3).map(p=>PH.T3.M_NAME[p.m3?.m]));
    for (const [i,task] of expected.entries()) if (task) assert.ok((await ui('.mg-task').nth(i).textContent()).includes(task));
    await subs.last().locator('.mb-name').click();
    await dim(subs.last());
    assert.equal(await ui('[data-mb-slot].mb-next').count(),3);
    await shot('live-waiting');
    await page.setViewportSize({width:667,height:375});
    await shot('live-phone');
    await page.setViewportSize({width:1366,height:768});
    await subs.last().click();
    await slots.nth(1).locator('.mb-name').click();
    assert.equal(await ui('.mb-next[data-mb-reserve]').count(),2);
    await page.locator('#gm-break [data-plan=attack][data-choice=pick]').click();
    assert.equal(await ui('.mb-player:visible').count(),5);
    // 调整打法后若比赛已重排任务，名单和悬浮文字也必须立即更新，待换选择保留。
    const tasks=await page.evaluate(()=>PH.game.G.players.slice(0,3).map(p=>
      (PH.game.G.off===0 ? PH.T3.M_NAME[p.m3?.m] : p.opp?.arch.name) || PH.PT.of(p.arch).name));
    assert.deepEqual(await ui('.mg-task').allTextContents(),tasks);
    assert.deepEqual(await ui('.mg-task').evaluateAll(nodes=>nodes.map(n=>n.title)),tasks);
    assert.equal(await page.locator('#gm-break [data-plan=attack][data-choice=pick]').getAttribute('aria-pressed'),'true');
    assert.equal(await ui('.mb-next[data-mb-reserve]').count(),2);
    await subs.last().locator('canvas').click();
    const pending=()=>page.evaluate(()=>PH.T3.T.manager.rotation.pending);
    assert.deepEqual(await pending(),[{slot:1,key:'hsabonar01'}]);
    assert.equal(await ui('.mb-swap:disabled').count(),0);
    await slots.first().click(); await subs.first().click();
    assert.deepEqual(await pending(),[{slot:1,key:'hsabonar01'},{slot:0,key:'naw'}]);
    await cancel.click(); assert.equal(await pending(),null);
    await subs.last().click(); await subs.first().click();
    assert.equal(await pending(),null);
    await slots.nth(1).click(); await slots.first().click();
    assert.deepEqual(await pending(),[{slot:1,key:'hsabonar01'},{slot:0,key:'naw'}]);
    assert.equal(await ui('.mb-swap:disabled').count(),1);
    await ui('[data-mb-undo="1"]').click();
    assert.deepEqual(await pending(),[{slot:1,key:'hsabonar01'}]);
    assert.deepEqual(await names(),original);
    await page.locator('[data-act=resume]').click();
    await page.evaluate(()=>{
      for (let i=0;i<100 && PH.T3.T.manager.rotation.pending;i++) {
        PH.managerCutin.skip();
        advanceTime(1000);
      }
      PH.managerCutin.skip();
    });
    assert.equal(await pending(),null);
    assert.deepEqual(await page.evaluate(()=>PH.game.G.players.slice(0,3).map(p=>p.arch.key)),['curry','hsabonar01','sengun']);
    await page.locator('#gm-change').click();
    await page.waitForSelector('#gm-break .mg-desk');
    assert.deepEqual(await names(),['curry','hsabonar01','sengun','naw','giannis']);
    await page.evaluate(()=>Object.assign(PH.game.G.stats[0],{pts:12,fga:10,ast:4}));
    if (online) {
      assert.deepEqual(errors,[]);
      console.log('PASS 广州首发调整、战术同屏、临场换人待机与取消、两组配对、死球生效');
      return;
    }
    await mount(0);
    assert.match(await ui('.mb-hint').textContent(),/暂无替补/);
    assert.equal(await ui('[data-mb-detail]').count(),3);
    assert.equal(await slots.count(),0);
    assert.equal(await ui('.mg-task').count(),3);
    assert.equal(await ui('canvas').count(),3);
    const star = ui('[data-mb-detail=curry]');
    assert.match(await star.locator('[data-stat=PTS]').textContent(),/12$/);
    assert.match(await star.locator('[data-stat=FG]').textContent(),/\/10$/);
    assert.match(await star.locator('[data-stat=AST].g3').textContent(),/4$/);
    for (const k of ['REB','OREB','3P','STL','BLK','TO','ASTTO','GmSc']) assert.equal(await star.locator('[data-stat="'+k+'"]').count(),1);
    async function inspect(player,part) {
      await (part?player.locator(part):player).click();
      await page.waitForSelector('#pd-tab-attributes[aria-selected=true]');
      assert.equal(await page.locator('.pd-tabs [role=tab]').count(),6);
      await page.locator('#pd-tab-tendencies').click();
      await page.waitForSelector('#pd-page [data-tendency]');
      assert.equal(await page.locator('#pd-back-label').textContent(),'返回指挥');
      await page.locator('.pd-back').click();
      await page.waitForSelector('#pd-tab-attributes',{state:'hidden'});
      assert.ok(await player.evaluate(el=>document.activeElement===el));
    }
    await inspect(star,'canvas');
    assert.deepEqual(await req(),[]);
    await mount(2);
    assert.deepEqual((await ui('.mb-energy').allTextContents()).map(s=>s.trim()),['0%','29%','54%','87%','100%']);
    await layout('live',sizes);
    await page.evaluate(()=>window.reject=true);
    await slots.first().click(); await subs.last().click();
    assert.match(await ui('[role=status]').textContent(),/重试/);
    assert.equal(await ui('.mb-swap[aria-pressed=true]').count(),1);
    await page.evaluate(()=>window.reject=false);
    await subs.last().click();
    assert.deepEqual(await req(),[[0,'giannis'],[0,'giannis']]);
    await slots.first().click();
    assert.deepEqual((await req()).at(-1),[0,null]);
    await slots.nth(1).click(); await slots.first().click(); await subs.last().click();
    assert.match(await page.locator('#gm-break [data-act=resume]').textContent(),/仅换 1 人/);
    await subs.first().click();
    assert.deepEqual((await req()).slice(-2),[[1,'giannis'],[0,'naw']]);
    assert.equal(await ui('.mb-swap:disabled').count(),1);
    assert.equal(await ui('.mb-detail:enabled').count(),5);
    assert.equal(await ui('[data-mb-reserve=naw] .mb-idle').count(),1);
    assert.equal(await ui('[data-mb-reserve=giannis] [data-stat=PTS]').count(),1);
    await inspect(ui('[data-mb-detail=giannis]'));
    assert.equal(await ui('.mb-swap[aria-pressed=true]').count(),4);
    assert.ok(await cancel.isVisible());
    await layout('pending',sizes);
    await page.setViewportSize({width:320,height:680});
    assert.ok(await slots.first().locator('.mb-stats').isHidden());
    assert.ok(await ui('.mb-order').evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector('#gm-break .mg-go').getBoundingClientRect().top));
    await ui('[data-mb-stats]').click();
    assert.ok(await slots.first().locator('[data-stat=PTS]').isVisible());
    await inspect(star);
    await ui('[data-mb-stats]').click();
    assert.equal(await ui('[data-mb-undo]').count(),2);
    await ui('[data-mb-undo="0"]').click();
    assert.deepEqual((await req()).at(-1),[1,null]);
    assert.match(await ui('[data-mb-undo="0"]').textContent(),/亚历山大.*库里/s);
    await cancel.click();
    assert.deepEqual((await req()).at(-1),[null,null]);
    assert.equal(await ui('.mb-detail:enabled').count(),5);
    await mount(1,[{slot:0,key:'naw'}]);
    await page.evaluate(()=>window.reject=true);
    await cancel.click(); assert.ok(await cancel.isVisible());
    await page.evaluate(()=>window.reject=false);
    await cancel.click();
    assert.deepEqual(await req(),[[null,null],[null,null]]);
    assert.equal(await ui('.mb-swap:enabled').count(),4);
    assert.deepEqual(errors,[]);
    console.log('PASS 经理人换人区，0–2 名替补、正反点选、键盘、体力与分工、双换、单组撤销、清空、拒绝和九档布局。');
  } finally { await browser.close(); await server?.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
