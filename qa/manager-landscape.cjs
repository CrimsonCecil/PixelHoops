// 独立浏览器存档。PH_GUANGZHOU=1 时只读广州正式服，禁止对游戏 API 写入。
const { chromium }=require(process.env.PH_PLAYWRIGHT || 'playwright');
const assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
  const online=process.env.PH_GUANGZHOU==='1';
  const server=online?null:await (await import('../tencent/server.mjs')).startServer({
    port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,dbFile:':memory:',turnSecret:'',turnHost:''});
  const origin=online?'https://106.52.182.254':'http://127.0.0.1:'+server.port,errors=[];
  let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
    for (const mobile of [true,false]) {
      const viewport=mobile?{width:844,height:390}:{width:1366,height:768};
      const page=await browser.newPage({viewport,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
      page.setDefaultTimeout(online?120000:7000);
      page.on('pageerror',err=>errors.push(err.message));
      await page.route('**/*',r=>{
        const req=r.request(),url=new URL(req.url());
        return url.origin===origin && ['GET','HEAD'].includes(req.method())?r.continue():r.abort();
      });
      const team=['curry','giannis','sengun'],pack=['naw','yao','fvv'];
      await page.addInitScript(({mobile,team,pack,online})=>{
        if(!mobile) localStorage.setItem('ph_autofs','off');
        if(!online && mobile) {
          // 初次请求被拒绝，进入全屏后重试。仅记录请求，不改变测试视口。
          window.lockRequests=[];
          Object.defineProperty(screen.orientation,'lock',{value:async mode=>{
            lockRequests.push([mode,!!document.fullscreenElement]);
            if(!document.fullscreenElement) throw new DOMException('Requires fullscreen','SecurityError');
          }});
        }
        if(!localStorage.getItem('ph_manager_v1')) localStorage.setItem('ph_manager_v1',JSON.stringify({
          team,reserves:mobile?['nreid']:['nreid','quickley'],pack,wins:[{team,score:[21,11]}],
          losses:0,exhibitions:0,last:null,coachId:6,plan:{attack:'auto',defense:'auto',core:2}
        }));
      },{mobile,team,pack,online});
      const shot=async key=>{
        if (process.env.PH_SHOTS) await page.screenshot({animations:'disabled',path:path.join(process.env.PH_SHOTS,
          [online?'guangzhou':'local',mobile?'phone':'desktop',key].join('-')+'.png')});
      };
      const url=origin+'/?mode=manager&verify='+Date.now();
      await page.goto(url,{waitUntil:'domcontentloaded'});
      await page.waitForSelector('[data-reveal="1"]');
      assert.equal(await page.evaluate(()=>window.__API_BASE__),origin);
      await page.evaluate(()=>document.fonts.ready);
      await page.waitForTimeout(950);
      console.log(url,await page.evaluate(()=>[innerWidth,innerHeight,window.__V__.slice(-32)]));
      assert.equal(await page.locator('.mg-card[data-state=sealed]').count(),3);
      assert.equal(await page.locator('[data-act=skip]').count(),+!mobile);
      await shot('pack');
      if (!mobile) {
        await page.locator('[data-reveal="1"]').hover();
        await page.waitForTimeout(280);
        assert.deepEqual(await page.locator('.md-back').evaluateAll(bs=>bs.map(b=>+getComputedStyle(b,'::after').opacity>0)),[false,true,false]);
        await shot('hover');
        await page.locator('[data-act=skip]').click();
        assert.deepEqual(await page.evaluate(()=>PH.manager.get().team),team);
        await page.close();
        continue;
      }
      const tap=s=>page.locator(s).tap();
      await tap('[data-reveal="1"]');
      await page.waitForSelector('.mg-card[data-state=open]');
      if(!online) {
        const locks=await page.evaluate(()=>window.lockRequests);
        assert.deepEqual(locks[0],['landscape',false]);
        assert.ok(locks.some(([mode,fs])=>mode==='landscape' && fs),JSON.stringify(locks));
      }
      assert.equal(await page.locator('.mg-card[data-state=sealed]').count(),2);
      await tap('[data-card=yao]');
      await shot('sign');
      await tap('[data-act=swap]');
      assert.deepEqual(await page.evaluate(()=>PH.manager.get().reserves),['nreid','yao']);
      await tap('[data-act=lineup]');
      await page.waitForSelector('.mt-roster');
      await page.waitForTimeout(300);
      const cdp=await page.context().newCDPSession(page);
      const touch=async(type,sel)=>{
        const rect=sel && await page.locator(sel).boundingBox();
        await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:sel?[{x:rect.x+rect.width/2,y:rect.y+rect.height/2}]:[]});
      };
      await page.evaluate(()=>document.fullscreenElement && document.exitFullscreen());
      for(const [width,height] of [[667,375],[844,390]]) {
        await page.setViewportSize({width,height});
        await page.waitForFunction(w=>innerWidth===w,width);
        await shot('roster-'+width);
        const bad=await page.evaluate(()=>[...document.querySelectorAll('.mt-roster .mt-grid button,[data-act=apply]')]
          .filter(b=>{const r=b.getBoundingClientRect();return r.left<0||r.right>innerWidth||r.bottom>innerHeight+1||r.top<0})
          .map(b=>b.textContent.trim()));
        assert.deepEqual(bad,[],width+' 横屏首发、替补与保存按钮应同屏可见');
      }
      await touch('touchStart','[data-mb-reserve=yao]');
      await touch('touchMove','[data-slot="2"]');
      await page.waitForSelector('.mdr-over');
      await shot('drag');
      await touch('touchEnd');
      await page.waitForSelector('[data-mb-reserve=sengun]');
      assert.deepEqual(await page.evaluate(()=>PH.manager.get().team),team);
      await tap('[data-act=undo]');
      await tap('[data-mb-reserve=yao]');
      await tap('[data-token="2"]');
      await shot('preview');
      await tap('[data-act=apply]');
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForSelector('[data-act=lineup]');
      assert.deepEqual(await page.evaluate(()=>PH.manager.get().team),['curry','giannis','yao']);
      await shot('saved');
      await page.close();
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',origin,'横屏触屏翻牌、签约、拖动换人、撤销、点选、刷新后保留首发，桌面悬停与满员跳过。');
  } finally {await browser?.close();await server?.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
