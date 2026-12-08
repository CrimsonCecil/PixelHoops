// 只使用本地内存配置库，走实际的菜单、比赛、保存接口和刷新流程。
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async () => {
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),dbFile:':memory:',selfApi:true,turnHost:'',turnSecret:''});
  const origin = 'http://127.0.0.1:' + server.port, errors = [], shots = process.env.PH_CAMERA_SHOTS;
  let browser;
  try {
    const ctxOpts = {viewport:{width:1366,height:768},reducedMotion:'reduce',serviceWorkers:'block'};
    browser = await chromium.launch({headless:true,...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {})});
    const ctx = await browser.newContext(ctxOpts);
    await ctx.addInitScript(()=>{localStorage.setItem('ph_autofs','off');});
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const api=async (route, method='GET', body) => {
      const r=await ctx.request.fetch(origin+'/api/'+route,{method,data:body}); assert(r.ok(),route+': '+r.status()); return r.json();
    };
    const id='camqa', name='测试配置', base={camZoom:1.48,l1_rpCamZ:5,t3_cvHeight:9,t5_cam2kH:13,l1_stLow:19};
    const data=async()=> (await api('profiles')).profiles.find(p=>p.id===id).data;
    await api('profiles/'+id,'PUT',{name,data:base}); await api('default','POST',{id});
    const page=await ctx.newPage(); page.setDefaultTimeout(7500); page.on('pageerror',e=>errors.push(e.message));
    const btn=k=>page.getByTestId(k);
    const shot=async tag=>{if(shots){fs.mkdirSync(shots,{recursive:true});await page.screenshot({path:path.join(shots,tag+'.png')});}};
    const visit=async q=>{await page.goto(origin+'/'+q);await page.waitForFunction(()=>window.PH?.CS?.S.ready&&window.PH?.frontend&&!!window.advanceTime&&document.querySelector('#front-solo'));};
    const menu=async()=>{await page.locator('button[data-tool="set"]').click();await btn('btn-cam').click();};
    const mode=x=>btn('cam-mode-'+x).click(), tab=x=>btn('cam-tab-'+x).click(), key=x=>btn('cam-'+x);
    const set=async(k,v)=>key(k).fill(String(v));
    const val=k=>page.evaluate(k=>PH.TUNE.get(k),k);
    const save=async()=>{await btn('cam-save').click();await page.waitForFunction(()=>!PH.CS.S.busy && document.querySelector('#cam-save').classList.contains('saved'));};
    await visit('');await menu();
    await mode('1v1');await set('camZoom',2.1);await shot('menu-after');await tab('rp');await set('l1_rpCamZ',4);
    await mode('t3');assert.equal(await key('t3_rpCamZ').inputValue(),'5','旧档保留原来的3V3回放高度');
    await key('t3_camReplayOn').click();
    await tab('play');await set('t3_cvLens',0.85); await mode('t5');assert(await btn('cam-save').isDisabled());
    await btn('cam-preset-broadcast').click();await set('t5_camBcH',8);await tab('rp');await set('t5_rpLens',1.45);
    await mode('t3');await tab('play');
    // 模拟另一个客户端在相同云档中改了非镜头值，分区保存时应保留。
    await api('profiles/'+id,'PUT',{name,data:{...(await data()),l1_stLow:23}});
    await save();
    let db=await data();assert.equal(db.t3_cvLens,0.85);assert.equal(db.t3_camReplayOn,0);assert.equal(db.camZoom,1.48);assert.equal(db.l1_rpCamZ,5);
    assert.equal(db.t5_camBc,undefined);assert.equal(db.t5_rpLens,undefined);assert.equal(db.l1_stLow,23);
    assert.equal(await val('l1_stLow'),23,'未改过的非镜头值与云端同步，不产生本地假草稿');
    await mode('1v1');assert(!await btn('cam-save').isDisabled());await save();
    db=await data();assert.equal(db.l1_rpCamZ,4);assert.equal(db.t3_rpCamZ,5);assert.equal(db.camZoom,2.1);
    await mode('t5');await tab('rp');assert.equal(await key('t5_rpLens').inputValue(),'1.45');await save();
    await page.reload();await page.waitForFunction(()=>window.PH?.CS?.S.ready&&document.querySelector('#front-solo'));await menu();
    await mode('t5');await tab('play');assert.equal(await key('t5_camBcH').inputValue(),'8');
    await btn('cam-preset-2k').click();assert.equal(await key('t5_cam2kH').inputValue(),'13');
    await btn('cam-reset').click();assert.equal(await key('t5_cam2kH').inputValue(),'10');
    assert.equal(await val('t5_rpLens'),1.45);assert.equal(await val('camZoom'),2.1);assert.equal(await val('t3_cvLens'),0.85);
    await btn('cam-preset-broadcast').click();await set('t5_camBcH',8);await save();
    // 上面测试的参数各自进入实际比赛镜头，暂停菜单锁定模式。
    for(const [link,modeId,title] of [['duel','1v1','1V1'],['t3','t3','3V3'],['t5','t5','5V5']]) {
      await visit('?menu='+link);await btn('btn-start').click();
      await page.evaluate(()=>{if(PH.game.G.intro)PH.game.introEnd();advanceTime(1150);});
      assert.equal(await page.evaluate(()=>PH.game.replayFlow.enabled()),modeId!=='t3','自动回放开关属于本场模式');
      await page.keyboard.press('Escape');await btn('btn-cam').click();
      assert.equal(await page.locator('#campanel .thead b').textContent(),'镜头 · '+title);
      assert.equal(await page.locator('#cam-body [data-mode]').count(),0);
      assert.equal(await key(({ '1v1':'camZoom',t3:'t3_cvLens',t5:'t5_camBcH' })[modeId]).inputValue(),({'1v1':'2.1',t3:'0.85',t5:'8'})[modeId]);
      await page.evaluate(()=>advanceTime(16.667));
      const pose=()=>page.evaluate(()=>{const c=PH.render.cam;return [c.F,c.z,c.fy,c.fz,c.yaw];});
      const before=await pose();
      if(modeId==='1v1')assert.equal(before[0],840);
      if(modeId==='t3')assert.equal(before[0],340);
      if(modeId==='t5')assert.equal(before[1],12);
      // 外部调整另一模式的参数，也不能瞬间改写当前使用的投影对象。
      if(modeId!=='1v1') {
        await page.evaluate(()=>PH.TUNE.set('camZoom',1.05));assert.deepEqual(await pose(),before);
        await page.evaluate(()=>{advanceTime(16.667);PH.TUNE.set('camZoom',2.1);});assert.deepEqual(await pose(),before);
      }
      await shot('game-'+modeId);
      await tab('rp');assert(await key(modeId==='t5'?'t5_rpLens':modeId==='t3'?'t3_rpCamZ':'l1_rpCamZ').isVisible());
      await btn('cam-close').click();assert(await btn('btn-resume').isVisible());
    }
    // 官方默认另存时，也只收录这一模式；另一模式的本地草稿仍可继续编辑。
    await visit('');await page.evaluate(()=>PH.CS.select('official'));await menu();
    await mode('t3');await set('t3_cvLens',1.9);await mode('1v1');await tab('rp');await set('l1_rpCamZ',3);
    await save();await page.waitForFunction(()=>PH.CS.S.cur===PH.CS.S.def&&!PH.CS.S.busy);
    const state=await api('profiles'), fresh=state.profiles.find(p=>p.id===state.default);
    assert.notEqual(fresh.id,id);assert.equal(fresh.data.l1_rpCamZ,3);assert.equal(fresh.data.t3_rpCamZ,await page.evaluate(()=>PH.TUNE.def('t3_rpCamZ')));
    assert.equal(fresh.data.t3_cvLens,undefined);assert.equal(await val('t3_cvLens'),1.9);
    await mode('t3');assert(!await btn('cam-save').isDisabled());
    assert.deepEqual(errors,[]);console.log('PASS: 按模式编辑、分区云保存、旧回放继承、重置、另存、刷新加载和三种实际比赛投影。');
  }finally{await browser?.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
