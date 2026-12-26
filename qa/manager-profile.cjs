// 本机内存服，核对原存档、个人档案与变阵插屏绑定，不上传资料。
const assert=require('node:assert/strict'), path=require('node:path'), fs=require('node:fs');
const {chromium}=require(process.env.PH_PLAYWRIGHT || 'playwright');

(async()=>{
  const {startServer}=await import('../tencent/server.mjs');
  const server=await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,
    dbFile:':memory:',turnSecret:'',turnHost:''});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  try {
    const origin='http://127.0.0.1:'+server.port, errors=[];
    const page=await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:'block',reducedMotion:'reduce'});
    page.setDefaultTimeout(7000);
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    page.on('pageerror',e=>errors.push(e.stack));
    await page.addInitScript(()=>{
      localStorage.setItem('ph_autofs','off');
      window.pad={connected:true,index:0,id:'QA',mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
      Object.defineProperty(navigator,'getGamepads',{value:()=>[window.pad]});
    });
    const pad=async i=>{
      for (const pressed of [true,false]) await page.evaluate(([i,pressed])=>{
        window.pad.buttons[i]={pressed,value:+pressed};
        return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
      },[i,pressed]);
    };
    const shot=async tag=>{
      if (!process.env.PH_SHOTS) return;
      fs.mkdirSync(process.env.PH_SHOTS,{recursive:true});
      await page.screenshot({path:path.join(process.env.PH_SHOTS,'profile-'+tag+'.png'),animations:'disabled'});
    };
    const chip=page.locator('#manager-board [data-act=profile]'), form=page.locator('#gm-profile');
    const input=form.locator('input'), submit=form.locator('[type=submit]');
    const cur=()=>page.evaluate(()=>PH.managerProfile.current());
    const state=()=>page.evaluate(()=>PH.manager.get());
    const canvas=el=>el.evaluate(c=>c.toDataURL());
    await page.goto(origin+'/?opening=0&form=0',{waitUntil:'domcontentloaded'});
    await page.click('#front-solo'); await page.click('#front-manager');
    await form.waitFor();
    await pad(13); await pad(15); await pad(0);
    assert.equal(await form.locator('.mp-faces [aria-pressed=true]').getAttribute('data-avatar'),'1');
    await pad(1);
    await form.waitFor({state:'hidden'});
    assert.equal(await cur(),null);
    const original={team:['curry','giannis','sengun'],reserves:['naw','yao'],pack:null,coachId:6,wins:[],losses:3,
      plan:{core:-1,attack:'auto',defense:'auto'},last:null,exhibitions:0};
    await page.evaluate(o=>localStorage.setItem('ph_manager_v1',JSON.stringify(o)),original);
    await page.goto(origin+'/?mode=manager&opening=0&form=0',{waitUntil:'domcontentloaded'});
    const expected=await state();
    assert.deepEqual(expected.team,original.team);
    assert.equal(expected.losses,3);
    assert.equal(expected.rivals.length,5);
    const migrated=await page.evaluate(()=>JSON.parse(localStorage.getItem('ph_manager_v1')));
    assert.deepEqual(migrated,expected);
    await chip.click();
    await input.fill('   '); await submit.click();
    assert.equal(await cur(),null);
    await input.fill('老周');
    await form.locator('[data-avatar="0"]').click();
    const face=await canvas(form.locator('.mp-preview canvas'));
    assert.equal(new Set(await form.locator('.mp-faces canvas').evaluateAll(cs=>cs.map(c=>c.toDataURL()))).size,24);
    for (let i=0;i<3;i++) {
      await form.locator('[data-series="'+i+'"]').click();
      assert.equal(await form.locator('[data-avatar]:visible').count(),8);
      assert.equal(await canvas(form.locator('.mp-preview canvas')),face);
      await shot('series-'+i);
    }
    await form.locator('[data-series="0"]').click();
    for(const [width,height] of [[1280,720],[844,390],[390,844],[320,640]]) {
      await page.setViewportSize({width,height});
      assert.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth),String(width));
      await shot(width);
    }
    await submit.click();
    await form.waitFor({state:'hidden'});
    assert.deepEqual(await cur(),{name:'老周',id:'local',avatar:0});
    assert.deepEqual(await state(),expected);
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('ph_manager_v1'))),migrated);
    assert.equal(await canvas(chip.locator('canvas')),face);
    await chip.click(); await form.locator('[data-id=""]').click();
    await input.fill('老周'); await submit.click();
    assert.ok(await form.isVisible());
    await input.fill('北岸');
    await pad(5); await pad(5);
    await form.locator('[data-avatar="19"]').click();
    await shot('new-mobile');
    await submit.click();
    const second=await cur();
    const selectedFace=await canvas(chip.locator('canvas'));
    assert.notEqual(selectedFace,face);
    assert.notEqual(second.id,'local');
    assert.equal(second.avatar,19);
    assert.equal((await state()).team.length,0);
    const pick=await page.evaluate(()=>{
      const m=PH.manager, k=m.get().pack[0];
      if (m.choose(k)) return k;
    });
    assert.ok(pick);
    await page.reload({waitUntil:'domcontentloaded'}); await chip.waitFor();
    assert.deepEqual(await cur(),second);
    assert.equal(await canvas(chip.locator('canvas')),selectedFace);
    await page.evaluate(()=>PH.managerCutin.show([{side:0,title:'战术调整',key:'curry',detail:'挡拆'}],()=>{}));
    assert.equal(await canvas(page.locator('.mc-coach')),selectedFace);
    await page.evaluate(()=>PH.managerCutin.skip());
    assert.deepEqual((await state()).team,[pick]);
    await chip.click();
    assert.ok(await form.locator('[data-avatar="19"][aria-pressed=true]').isVisible());
    await input.fill('北岸队长'); await page.keyboard.press('Enter');
    await form.waitFor({state:'hidden'});
    assert.equal((await cur()).name,'北岸队长');
    assert.deepEqual((await state()).team,[pick]);
    await page.setViewportSize({width:1280,height:720});
    await chip.click(); await form.locator('[data-id="local"]').click();
    await shot('switch'); await submit.click();
    await page.waitForSelector('[data-act=start]');
    assert.deepEqual(await state(),expected);
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('ph_manager_v1'))),migrated);
    assert.equal(await page.evaluate(()=>PH.manager.key),'ph_manager_v1');
    await page.click('[data-act=start]');
    await page.evaluate(()=>{if(PH.game.G.intro) PH.game.introEnd()});
    await page.waitForFunction(()=>PH.game.G.phase==='live');
    assert.equal(await page.evaluate(id=>PH.manager.useProfile(id),second.id),false);
    await page.evaluate(()=>{
      PH.managerCutin.show([{side:0,title:'高位挡拆',key:'curry',detail:'库里持球突破'}],()=>{});
    });
    const hired=await page.evaluate(()=>{
      const canvas=document.createElement('canvas'); canvas.width=canvas.height=40;
      PH.managerPortrait.draw(canvas,PH.manager.get().coachId);
      return canvas.toDataURL();
    });
    assert.equal(await canvas(page.locator('.mc-coach')),hired);
    assert.match(await page.textContent('.mc-tag'),/老高/);
    assert.equal((await cur()).name,'老周');
    await shot('cutin');
    await page.evaluate(()=>PH.managerCutin.skip());
    assert.deepEqual(errors,[]);
    console.log('PASS 经理人创建、手柄操作、取消、切换和改名，保留首份球队、独立战绩、刷新恢复及变阵头像。');
  } finally { await browser.close(); await server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
