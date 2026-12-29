// 从首页进入自由训练，使用与玩家相同的选场控件和本地静态服务。
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict'), path = require('node:path');
(async()=>{
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),
    selfApi:true, dbFile:':memory:', turnSecret:'',turnHost:''});
  const origin = 'http://127.0.0.1:'+server.port, errors = [];
  let browser;
  try {
    browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH || undefined});
    const page = await browser.newPage({hasTouch:true,viewport:{width:1340,height:800}});
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin ? r.continue() : r.abort());
    await page.addInitScript(()=>localStorage.setItem('ph_autofs','off'));
    page.setDefaultTimeout(8500);
    const shot = async key => { if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,key+'.png')}); };
    const menu = page.locator('#ma-court'), panel = page.locator('#tr-court');
    const enter = async () => {
      await page.goto(origin+'/?form=0&opening=0');
      await page.getByTestId('home-train').click();
      await menu.waitFor();
      assert.equal(await menu.inputValue(),'gym');
    };
    const current = async id => {
      await page.waitForFunction(id=>PH.game.G.mode==='train' && PH.render.scene===id,id);
      assert.equal(await panel.inputValue(),id);
      assert.equal(await menu.inputValue(),id);
    };
    await enter();
    const ids=await menu.locator('option').evaluateAll(options=>options.map(o=>o.value));
    assert.equal(ids.length,62);
    assert.equal(new Set(ids).size,62);
    for (const select of [menu,panel]) {
      assert.deepEqual(await select.locator('option').evaluateAll(options=>options.map(o=>o.value)),ids);
      assert.deepEqual(await select.locator('optgroup').evaluateAll(groups=>groups.map(g=>g.children.length)),[8,8,8,8,8,12,9]);
    }
    await menu.selectOption('pier'); await shot('select');
    await page.locator('#btn-start').click(); await current('pier'); await panel.waitFor();
    await page.evaluate(()=>{window.players=PH.game.G.players.slice();window.stats=PH.game.G.train.stats;});
    for(const id of ids) {
      await panel.selectOption(id); await current(id);
      assert(await page.evaluate(()=>players.every((p,i)=>p===PH.game.G.players[i]) && stats===PH.game.G.train.stats));
    }
    await page.locator('#tr-court-next').tap(); await current('gym');
    await page.locator('#tr-court-prev').tap(); await current('arena');
    await panel.selectOption('turbines'); await page.locator('#tr-court-next').tap(); await current('mirror');
    await panel.selectOption('home-bos'); await page.locator('#tr-court-prev').tap(); await current('crystal');
    await panel.selectOption('alpine'); await current('alpine');
    await page.getByTestId('tr-tab-player').click(); await current('alpine');
    await page.getByTestId('tr-tab-dummy').click(); await shot('panel');
    await page.locator('#tr-fold').click(); await page.locator('#btn-panel').click(); await current('alpine');
    await page.setViewportSize({width:390,height:844}); await enter();
    await shot('mobile-select');
    await page.locator('#btn-start').tap(); await current('gym');
    if(!await panel.isVisible())await page.locator('#btn-panel').tap();
    await panel.selectOption('lantern'); await current('lantern');
    await panel.selectOption('home-lal'); await current('home-lal'); await shot('mobile-panel');
    assert.deepEqual(errors,[]);
    console.log('PASS free practice, desktop + touch, 62 courts, team and stats retained, gym default');
  } finally {await browser?.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
