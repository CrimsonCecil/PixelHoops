const assert=require('node:assert/strict');
const {mkdtemp,rm} = require('node:fs/promises');
const {tmpdir}=require('node:os');
const {createHash}=require('node:crypto');
const path=require('node:path');
const {chromium,webkit,devices}=require(process.env.PH_PLAYWRIGHT || 'playwright');
(async()=>{
  const { startServer }=await import('../tencent/server.mjs');
  const dir=await mkdtemp(path.join(tmpdir(),'ph-camera-'));
  const server=await startServer({port:0,host:'127.0.0.1',dbFile:':memory:',staticDir:path.resolve(__dirname,'..'),
    mobileCameraFile:path.join(dir,'defaults.json'),mobileCameraToken:process.env.PH_WEBKIT?'test-token':undefined,
    mobileCameraTokenHash:process.env.PH_WEBKIT?undefined:createHash('sha256').update('test-token').digest('hex')});
  const origin='http://127.0.0.1:'+server.port, errors=[];
  let browser;
  try {
    browser=process.env.PH_WEBKIT ? await webkit.launch() : await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
    const ctx={...devices['iPhone 13 Pro Max landscape'],viewport:{width:822,height:350},reducedMotion:'reduce'};
    const page=async admin=>{
      const p=await browser.newPage(ctx);
      p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack);});
      p.setDefaultTimeout(7000);
      await p.goto(origin+'/?perf=1&court=rooftop'+(admin?'#camera=test-token':''));
      await p.waitForSelector('#front-solo');return p;
    };
    const menu=async p=>{await p.tap('[data-tool=set]');await p.tap('#btn-cam');await p.waitForSelector('#cam-local');};
    const shot=async (p,n)=>{if(process.env.PH_SHOTS)await p.screenshot({scale:'css',path:path.join(process.env.PH_SHOTS,n+'.png')});};
    const a=await page(true);await menu(a);
    assert.equal(new URL(a.url()).hash,'');
    assert.equal((await a.request.put(origin+'/api/mobile-camera',{data:{camZoom:1.5}})).status(),403);
    const credentials={Authorization:'Bearer test-token'};
    assert.equal((await a.request.put(origin+'/api/mobile-camera',{headers:credentials,data:{t5_camBc:1}})).status(),400);
    assert.equal((await a.request.put(origin+'/api/mobile-camera',{headers:credentials,data:{camZoom:'bad'}})).status(),400);
    await a.getByTestId('cam-camZoom').fill('1.6');
    await a.tap('[data-target=ball]');
    await a.tap('[data-tab=rp]');
    await a.getByTestId('cam-l1_rpAngle').fill('45');
    await a.tap('[data-tab=play]');
    await a.tap('#cam-local');await shot(a,'camera-menu');
    await a.reload();await menu(a);
    assert.equal(await a.evaluate(()=>PH.render.CAMV.zoom),1.6);
    assert.equal(await a.evaluate(()=>PH.game.K.rpAngle),45);
    assert.equal(await a.evaluate(()=>PH.CS.dirty()),false);
    a.once('dialog',d=>d.accept());
    await a.tap('#cam-publish');await a.waitForFunction(()=>document.querySelector('#cam-feedback').textContent.includes('已设为'));
    await a.getByTestId('cam-camZoom').fill('1.8'); await a.tap('#cam-local');
    await a.reload();await a.waitForSelector('#front-solo');
    assert.equal(await a.evaluate(()=>PH.render.CAMV.zoom),1.8);
    await a.tap('#front-solo');await a.tap('#btn-start');await a.waitForSelector('#touch');
    await a.tap('#btn-pause');await a.tap('#btn-cam');await shot(a,'camera-play');
    assert.equal(await a.evaluate(()=>PH.render.CAMV.zoom),1.8);
    await a.tap('#cam-inherit');assert.equal(await a.evaluate(()=>PH.render.CAMV.zoom),1.6);
    await a.tap('#cam-reset');assert.equal(await a.evaluate(()=>PH.render.CAMV.zoom),1.32);
    await a.tap('#cam-close');await a.tap('#btn-resume');
    const b=await page(false);await menu(b);
    assert(!await b.isVisible('#cam-publish'));
    assert.equal(await b.evaluate(()=>PH.render.CAMV.zoom),1.6);
    assert.equal(await b.evaluate(()=>PH.render.CAMV.trackBall),1);
    assert.equal(await b.evaluate(()=>PH.game.K.rpAngle),45);
    await b.setViewportSize({width:390,height:844});await b.waitForFunction(()=>innerHeight>innerWidth);
    await shot(b,'camera-portrait');
    await b.tap('#cam-local');await b.tap('#cam-close');
    const c=await browser.newPage();
    await c.goto(origin+'/?opening=0&form=0');await c.waitForSelector('#front-solo');
    assert.equal(await c.evaluate(()=>PH.render.CAMV.zoom),1.32);
    assert.deepEqual((await (await c.request.get(origin+'/api/profiles')).json()).profiles,[]);
    assert.deepEqual(errors,[]);
    console.log('PASS personal camera, scoped site defaults, reload, reset, portrait and desktop isolation');
  } finally {await browser?.close();await server.close();await rm(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
