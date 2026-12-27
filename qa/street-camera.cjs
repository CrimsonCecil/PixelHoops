// 从街区之王实战进暂停面板。仅本地内存库测写入，BASE_URL 下仅允许同源读取。
'use strict';
const assert = require('node:assert/strict'), path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async () => {
  let server, browser;
  try {
    if (!process.env.BASE_URL) {
      const {startServer} = await import('../tencent/server.mjs');
      server = await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,dbFile:':memory:',turnSecret:'',turnHost:''});
    }
    const origin = server ? 'http://127.0.0.1:'+server.port : new URL(process.env.BASE_URL).origin;
    browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
    const ctx = await browser.newContext({viewport:{width:1723,height:1079},hasTouch:true,serviceWorkers:'block',ignoreHTTPSErrors:!!process.env.PH_IGNORE_HTTPS});
    await ctx.route('**/*', r => {
      const q=r.request();
      return new URL(q.url()).origin===origin && (server || ['GET','HEAD'].includes(q.method())) ? r.continue() : r.abort();
    });
    await ctx.routeWebSocket(/.*/,ws=>ws.close());
    if (server) {
      const data = {t3_cvLens:2.62,t3_cvHeight:9.2,t3_cvDist:16.4,t3_cvPitch:21.5,t3_cvSide:.65,t3_cvMe:.4,
        t3_cvDepth:.5,t3_cvLag:.35,manager_cvLens:1.52,manager_camDollyBlock:6};
      assert((await ctx.request.put(origin+'/api/profiles/myc1',{data:{name:'C1',data}})).ok());
      assert((await ctx.request.post(origin+'/api/default',{data:{id:'myc1'}})).ok());
    }
    await ctx.addInitScript(()=>{
      localStorage.setItem('ph_autofs','off');
      window.qaPad={index:0,id:'QA',mapping:'standard',connected:true,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
      Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[window.qaPad]});
    });
    const page=await ctx.newPage(), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const item=k=>page.getByTestId(k), bar=k=>item('cam-t3_cv'+k);
    const frames=()=>page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
    const enter=async()=>{
      await page.goto(origin+'/?mode=street-circuit&opening=0&form=0');
      await page.waitForSelector('#menu[data-view=circuit]:visible');
      await page.waitForFunction(()=>window.PH?.CS?.S.ready && window.advanceTime);
      await page.evaluate(()=>{
        advanceTime(17);
        PH.game.seed(83);
        const C=PH.circuit;
        if(!C.complete(C.get())) {
          for(let i=0;i<3;i++) if(!C.openPack(i)||!C.pick(i,C.get().packs[i][0])) throw Error('选人失败');
          PH.frontend.openCircuit();
        }
      });
      await item('circuit-go').click();
      await page.evaluate(()=>{ if(PH.game.G.intro) PH.game.introEnd(); advanceTime(1200); });
      await page.keyboard.press('Escape');
      await item('btn-cam').click();
      await bar('Lens').waitFor();
      assert(await page.evaluate(()=>PH.game.G.mode==='t3' && !PH.T3.T.manager && PH.game.cameraMode('t3')==='t3'));
    };
    const read=async k=>bar(k).evaluate(el=>{
      const actual=+el.value;
      if(actual!==+el.nextElementSibling.textContent || Math.abs(actual-PH.TUNE.get(el.dataset.key))>1e-6) throw Error('滑条、读数和配置不一致 '+el.dataset.key);
      return actual;
    });
    const points=async k=>{
      const el=bar(k);
      await el.scrollIntoViewIfNeeded();
      const {x,y,width,height}=await el.boundingBox();
      const pos=await el.evaluate(e=>(e.value-e.min)/(e.max-e.min));
      return {pos,y:y+height/2,x:f=>x+8+(width-16)*f};
    };
    const manager=()=>page.evaluate(()=>[PH.TUNE.get('manager_cvLens'),PH.TUNE.get('manager_camDollyBlock')]);
    await enter();
    const time=await page.evaluate(()=>PH.game.G.time), untouched=await manager();
    const start=await read('Lens'), lens=await points('Lens');
    if(server) assert.equal(start,2.62);
    const aim=lens.pos > .45 ? .23 : .75;
    await page.mouse.move(lens.x(lens.pos),lens.y);
    await page.mouse.down();
    await page.evaluate(()=>{qaPad.axes[0]=1;});
    await page.mouse.move(lens.x(aim),lens.y,{steps:10});
    const dragged=await read('Lens');
    assert(Math.abs(dragged-start)>.5,'鼠标应能连续拖动');
    await page.waitForTimeout(500);
    assert.equal(await read('Lens'),dragged,'拖动中手柄不得抢调');
    await page.mouse.up();
    await page.waitForTimeout(550);
    assert.equal(await read('Lens'),dragged,'松开鼠标后手柄不得继续改值');
    assert(Math.abs(await page.evaluate(()=>PH.render.cam.F/400)-dragged)<1e-6,'实战镜头没有跟随焦距');
    await page.evaluate(()=>{qaPad.axes[0]=0;}); await frames();
    await bar('Lens').focus();
    await page.evaluate(()=>{qaPad.buttons[15].pressed=true;}); await frames();
    await page.evaluate(()=>{qaPad.buttons[15].pressed=false;}); await frames();
    assert.equal(await read('Lens'),+(dragged+.01).toFixed(2),'再次按手柄右键应只调一格');
    await page.keyboard.press('ArrowLeft'); await frames();
    assert.equal(await read('Lens'),dragged,'键盘左键应只调一格');
    // 手机横屏时触屏比赛按键和镜头面板位于同一区域。
    await page.setViewportSize({width:844,height:390}); await frames();
    const cdp=await ctx.newCDPSession(page), h=await points('Height'), before=await read('Height');
    assert(await bar('Height').evaluate(e=>{
      const r=e.getBoundingClientRect();
      return [.1,.6,.9].every(f=>document.elementFromPoint(r.x+f*r.width,r.y+r.height/2)===e);
    }),'触屏比赛按键不应挡住滑轨');
    const touch=(type,f)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:f==null?[]:[{x:h.x(f),y:h.y}]});
    await touch('touchStart',h.pos);
    const dest=h.pos > .5 ? .18 : .86;
    for(let i=1;i<=8;i++) await touch('touchMove',h.pos+(dest-h.pos)*i/8);
    const height=await read('Height');
    await touch('touchEnd'); await frames();
    assert(Math.abs(height-before)>2,'触屏应能拖动');
    assert.equal(await read('Height'),height,'抬手后高度回弹');
    await page.setViewportSize({width:1723,height:1079}); await frames();
    assert.equal(await page.evaluate(()=>PH.game.G.time),time,'调整镜头不应解除暂停');
    console.log('街区之王 · 鼠标、手柄、键盘、触屏', {start,dragged,before,height});
    await item('cam-close').click(); await item('btn-cam').click();
    assert.equal(await read('Lens'),dragged);
    assert.equal(await read('Height'),height);
    if(server) {
      // 按住下一根滑条时前一次保存返回。必须保持原节点，继续拖至另一端才松手。
      let release;
      const hold=new Promise(resolve=>{release=resolve;});
      await page.route('**/api/profiles/myc1',async r=>{if(r.request().method()==='PUT')await hold;await r.continue();});
      const put=page.waitForRequest(q=>q.method()==='PUT' && q.url().endsWith('/profiles/myc1'));
      await item('cam-save').click(); await put;
      const d=await points('Dist'), el=await bar('Dist').elementHandle();
      await page.mouse.move(d.x(d.pos),d.y); await page.mouse.down();
      await page.mouse.move(d.x(.25),d.y,{steps:5});
      const mid=await read('Dist');
      release();
      await page.waitForFunction(()=>!PH.CS.S.busy);
      assert(await el.evaluate(e=>e.isConnected),'保存回包打断拖动');
      await page.mouse.move(d.x(.74),d.y,{steps:7});
      const dist=await read('Dist');
      await page.mouse.up(); await frames();
      assert(dist-mid>5,'保存后仍能继续拖动');
      assert.equal(await read('Dist'),dist);
      await item('cam-save').click();
      await page.waitForFunction(()=>!PH.CS.S.busy && document.querySelector('#cam-save.saved'));
      await enter();
      assert.equal(await read('Dist'),dist);
      assert.equal(await read('Lens'),dragged);
      assert.equal(await read('Height'),height);
      console.log('本地保存中拖动、刷新重进',{mid,dist});
    }
    assert.deepEqual(await manager(),untouched);
    assert.deepEqual(errors,[]);
    console.log('PASS',origin);
  } finally { await browser?.close(); await server?.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
