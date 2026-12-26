// 本机内存服。实际走完赛前、临场与死球换人，再替换回调覆盖取消和拒绝路径。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');

(async()=>{
  const {startServer} = await import('../tencent/server.mjs');
  const server = await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,
    dbFile:':memory:',turnSecret:'',turnHost:''});
  const browser = await chromium.launch({args:['--mute-audio'],executablePath:process.env.CHROME_PATH || undefined});
  try {
    const origin='http://127.0.0.1:'+server.port, errors=[];
    const page=await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block',reducedMotion:'reduce'});
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.stack));
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.addInitScript(()=>localStorage.setItem('ph_autofs','off'));
    await page.goto(origin+'/?mode=manager&form=0&opening=0',{waitUntil:'domcontentloaded'});
    await page.waitForSelector('#manager-board > *');
    await page.evaluate(()=>{
      const m=PH.manager, save={...m.get(),team:['curry','giannis','sengun'],reserves:['naw','yao'],pack:null,coachId:6};
      localStorage.setItem(m.key,JSON.stringify(save));
      PH.managerView.open();
    });
    const mount=(live,n,pending=null)=>page.evaluate(({live,n,pending})=>{
      const root=document.querySelector(live?'#gm-break .mg-desk':'#manager-board');
      const el=root.querySelector('.mg-rotation');
      const team=Object.freeze(live ? PH.game.G.players.slice(0,3).map(p=>p.arch.key) : [...PH.manager.get().team]);
      const reserves=Object.freeze((live ? PH.T3.T.manager.rotation.reserves : PH.manager.get().reserves).slice(0,n));
      const rotation=live ? {pending,energy:k=>({curry:0,yao:28.6,sengun:54,naw:87,giannis:100})[k]} : null;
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
    },{live,n,pending});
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
        if (width>=1200) assert.ok(before.h<(tag==='pre'?105:300),JSON.stringify(before));
        if (tag!=='pre') {
          const box=await page.locator('#gm-break [data-act=resume]').boundingBox();
          assert.ok(box.y>=0 && box.y+box.height<=height+1,`${width} 继续比赛超出视口 ${JSON.stringify(box)}`);
        }
        if (width>=1200 && tag==='pre') {
          const box=await page.locator('[data-act=apply]').boundingBox();
          assert.ok(box.y+box.height<=height,`${width} 应用按钮超出视口 ${JSON.stringify(box)}`);
        }
        if (process.env.PH_SHOTS) {
          fs.mkdirSync(process.env.PH_SHOTS,{recursive:true});
          await page.screenshot({path:path.join(process.env.PH_SHOTS,'bench-'+tag+'-'+width+'.png'),animations:'disabled'});
        }
      }
    }
    const sizes=[[1920,1080],[1280,720],[1024,768],[844,390],[390,844],[320,680],[1366,768]];
    const shot=async name=>{
      if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,'lineup-'+name+'.png'),animations:'disabled'});
    };
    await shot('team');
    await page.locator('[data-act=lineup]').click();
    const names=()=>page.locator('.mg-rotation:visible .mb-player canvas,.mt-roster .mt-controls canvas').evaluateAll(cs=>cs.map(c=>c.dataset.gmFace));
    const reserve=page.locator('.mt-roster [data-mb-reserve]').last(), starter=page.locator('.mt-roster [data-slot="2"]');
    const original=['curry','giannis','sengun','naw','yao'];
    assert.deepEqual(await names(),original);
    await reserve.click();
    await shot('select');
    await page.locator('[data-token="2"]').click();
    assert.deepEqual(await names(),['curry','giannis','yao','naw','sengun']);
    await shot('preview');
    await page.locator('[data-slot="2"]').click();
    assert.equal(await starter.getAttribute('aria-pressed'),'true');
    await reserve.click();
    assert.deepEqual(await names(),original);
    await page.locator('[data-slot="0"]').click(); await page.locator('[data-slot="2"]').click();
    assert.deepEqual(await names(),['sengun','giannis','curry','naw','yao']);
    await starter.click(); await reserve.click();
    assert.deepEqual(await names(),['sengun','giannis','yao','naw','curry']);
    await page.locator('[data-act=cancel-plan]').first().click();
    await page.locator('[data-act=tactics]').click();
    assert.deepEqual(await names(),original);
    await page.setViewportSize({width:390,height:844});
    await subs.last().click(); await shot('mobile-select');
    await page.locator('[data-slot="2"]').click(); await shot('mobile-preview');
    assert.deepEqual(await page.evaluate(()=>PH.manager.get().team),original.slice(0,3));
    for (const width of [390,320]) {
      await page.setViewportSize({width,height:740});
      assert.ok(await page.locator('[data-act=apply]').evaluate(b=>b.scrollWidth<=b.clientWidth+1 &&
        b.getBoundingClientRect().bottom<=innerHeight && document.querySelector('#menu').scrollWidth<=innerWidth+1),'窄屏须能看到完整的保存按钮');
    }
    await page.locator('[data-act=apply]').click();
    await page.setViewportSize({width:1366,height:768});
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('[data-act=tactics]').click();
    assert.deepEqual(await names(),['curry','giannis','yao','naw','sengun']);
    await slots.last().click(); await subs.last().click();
    await page.locator('[data-act=apply]').click();
    await page.locator('[data-act=tactics]').click();
    await mount(false,0);
    assert.equal(await page.locator('.mg-rotation:visible').count(),0);
    await mount(false,1);
    assert.equal(await subs.count(),1);
    await slots.first().click(); await slots.first().click();
    assert.equal(await ui('[aria-pressed=true]').count(),0);
    await subs.first().click(); await slots.nth(2).click();
    assert.deepEqual(await req(),[[2,'naw']]);
    await mount(false,2);
    await layout('pre',sizes);
    await slots.nth(1).focus(); await page.keyboard.press('Enter');
    await page.waitForSelector('.mg-rotation [aria-pressed=true]');
    await slots.first().click(); await subs.last().click();
    assert.deepEqual(await req(),[[0,'yao']]);
    await page.locator('[data-act=cancel-plan]').first().click();
    await page.locator('[data-act=start]').click();
    await page.evaluate(()=>{if(PH.game.G.intro) PH.game.introEnd()});
    await page.waitForFunction(()=>PH.game.G.phase==='live');
    await page.locator('#gm-change').click();
    await page.waitForSelector('#gm-break .mg-desk');
    assert.deepEqual(await names(),original);
    const expected=await page.evaluate(()=>PH.game.G.players.slice(0,3).map(p=>PH.T3.M_NAME[p.m3?.m]));
    for (const [i,task] of expected.entries()) if (task) assert.ok((await ui('.mg-task').nth(i).textContent()).includes(task));
    await slots.nth(1).click(); await subs.last().click();
    const pending=()=>page.evaluate(()=>PH.T3.T.manager.rotation.pending);
    assert.deepEqual(await pending(),[{slot:1,key:'yao'}]);
    assert.equal(await ui('.mb-swap:disabled').count(),0);
    await slots.first().click(); await subs.first().click();
    assert.deepEqual(await pending(),[{slot:1,key:'yao'},{slot:0,key:'naw'}]);
    await cancel.click(); assert.equal(await pending(),null);
    await subs.last().click(); await subs.first().click();
    assert.equal(await pending(),null);
    await slots.nth(1).click(); await slots.first().click();
    assert.deepEqual(await pending(),[{slot:1,key:'yao'},{slot:0,key:'naw'}]);
    assert.equal(await ui('.mb-swap:disabled').count(),1);
    await ui('[data-mb-undo="1"]').click();
    assert.deepEqual(await pending(),[{slot:1,key:'yao'}]);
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
    assert.deepEqual(await page.evaluate(()=>PH.game.G.players.slice(0,3).map(p=>p.arch.key)),['curry','yao','sengun']);
    await page.locator('#gm-change').click();
    await page.waitForSelector('#gm-break .mg-desk');
    assert.deepEqual(await names(),['curry','yao','sengun','naw','giannis']);
    await page.evaluate(()=>Object.assign(PH.game.G.stats[0],{pts:12,fga:10,ast:4}));
    await mount(true,0);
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
      await player.locator(part).click();
      await page.waitForSelector('#pd-tab-attributes[aria-selected=true]');
      assert.equal(await page.locator('.pd-tabs [role=tab]').count(),5);
      assert.equal(await page.locator('#pd-back-label').textContent(),'返回指挥');
      await page.locator('.pd-back').click();
      await page.waitForSelector('#pd-tab-attributes',{state:'hidden'});
      assert.ok(await player.evaluate(el=>document.activeElement===el));
    }
    await inspect(star,'canvas');
    assert.deepEqual(await req(),[]);
    await mount(true,2);
    assert.deepEqual((await ui('.mb-energy').allTextContents()).map(s=>s.trim()),['0%','29%','54%','87%','100%']);
    await layout('live',sizes);
    await page.evaluate(()=>window.reject=true);
    await slots.first().click(); await subs.last().click();
    assert.match(await ui('[role=status]').textContent(),/重试/);
    assert.equal(await ui('[aria-pressed=true]').count(),1);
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
    assert.equal(await ui('.mb-player:enabled').count(),5);
    assert.equal(await ui('[data-mb-detail=naw] .mb-idle').count(),1);
    assert.equal(await ui('[data-mb-detail=giannis] [data-stat=PTS]').count(),1);
    await inspect(ui('[data-mb-detail=giannis]'),'.mb-name');
    assert.equal(await ui('.mb-swap[aria-pressed=true]').count(),4);
    assert.ok(await cancel.isVisible());
    await layout('pending',sizes);
    await page.setViewportSize({width:320,height:680});
    assert.ok(await star.locator('.mb-stats').isHidden());
    assert.ok(await ui('.mb-order').evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector('#gm-break .mg-go').getBoundingClientRect().top));
    await ui('[data-mb-stats]').click();
    await inspect(star,'[data-stat=PTS]');
    await ui('[data-mb-stats]').click();
    assert.equal(await ui('[data-mb-undo]').count(),2);
    await ui('[data-mb-undo="0"]').click();
    assert.deepEqual((await req()).at(-1),[1,null]);
    assert.match(await ui('[data-mb-undo="0"]').textContent(),/亚历山大.*库里/s);
    await cancel.click();
    assert.deepEqual((await req()).at(-1),[null,null]);
    assert.equal(await ui('.mb-player:enabled').count(),5);
    await mount(true,1,[{slot:0,key:'naw'}]);
    await page.evaluate(()=>window.reject=true);
    await cancel.click(); assert.ok(await cancel.isVisible());
    await page.evaluate(()=>window.reject=false);
    await cancel.click();
    assert.deepEqual(await req(),[[null,null],[null,null]]);
    assert.equal(await ui('.mb-swap:enabled').count(),4);
    assert.deepEqual(errors,[]);
    console.log('PASS 经理人换人区，0–2 名替补、正反点选、键盘、体力与分工、双换、单组撤销、清空、拒绝和七档布局。');
  } finally { await browser.close(); await server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
