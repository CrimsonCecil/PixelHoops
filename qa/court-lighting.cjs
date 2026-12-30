// 真实投影回归：球场缓存、篮板正反面、竖屏和调色切换。
const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
(async () => {
  // 连续读数百帧时 Chromium 会中途切换栅格后端，半透明篮板和灯光会有舍入差。
  // 固定同一后端，换回主场仍要求逐像素相同。正常 GPU 路径另由训练切场用例覆盖。
  const browser = await chromium.launch({headless:true,args:['--disable-accelerated-2d-canvas'], executablePath:process.env.PH_CHROME || process.env.CHROME_PATH || undefined});
  try {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setContent('<canvas id="court"></canvas>');
    for (const n of ['tune','ptype','courts','court-atlas','court-lights','bound-defaults','bound-ink','render','roster','measurements','r5','r2k','game','b5','team5','team3','brain3','render5'])
      await page.addScriptTag({path:path.resolve(__dirname, '../js/'+n+'.js')});
    const result = await page.evaluate(() => {
      const R=PH.render, game=PH.game;
      R.init(document.querySelector('#court'));
      game.newGame({mode:'2p', arch0:'joe', arch1:'white', target:11});
      const G={...game.G, intro:null, replay:null, phase:'live', players:game.G.players.map(p=>({...p,off:true})),
        ball:{...game.G.ball, x:70, y:70, holder:-1, dead:true, state:'loose'}};
      let views=0;
      function frame(yaw, height=3.8) {
        R.render(G,0,()=>{
          const sa=Math.sin(yaw), ca=Math.cos(yaw), pitch=Math.atan2(2.5-height,6);
          Object.assign(R.cam,{x:-6*sa,y:12.45-6*ca,z:height,F:355,yaw,sa,ca,oy:0,ox:0,
            fy:Math.cos(pitch),fz:Math.sin(pitch),uy:-Math.sin(pitch),uz:Math.cos(pitch)});
        });
        const data=R.getCtx().getImageData(0,0,R.W,R.H).data;
        let hash=17, framePixels=0;
        for (let i=0; i<data.length; i+=4) {
          if (data[i+3]!==255) throw Error('transparent court '+R.scene);
          if (data[i]===216 && data[i+1]===233 && data[i+2]===255) framePixels++;
          hash=Math.imul(hash ^ (data[i]<<16 | data[i+1]<<8 | data[i+2]),16777619);
        }
        if (framePixels<12) throw Error('missing board '+R.scene+' '+yaw+' '+framePixels);
        views++;
        return hash;
      }
      const added=PH.COURTS.list.filter(c=>c.category);
      const ids=PH.COURTS.list.map(c=>c.id);
      if (new Set(ids).size!==ids.length || ids.includes('arena') || ids.includes('sunset')) throw Error('duplicate or reserved court');
      const courts=['arena',...ids,'sunset']; // 首页落日天台不进比赛随机池。
      const lights=PH.courtLights;
      if (Object.keys(lights.scenes).sort().join()!==courts.slice().sort().join()) throw Error('missing or duplicate lighting profile');
      const patterns=new Set();
      for (const id of courts) {
        const profile=lights.scenes[id], map=lights.makeMap(), palette=new Set();
        lights.bake(profile,map,(offset,row)=>{
          if (row.length!==6 || !row.every(Number.isFinite)) throw Error('invalid ramp '+id);
          palette.add(offset);
        });
        if (map.some(n=>!palette.has(n)) || new Set(map).size<9) throw Error('invalid illumination '+id);
        patterns.add(map.reduce((h,n)=>Math.imul(h^n,16777619),17));
      }
      if (patterns.size!==courts.length) throw Error('identical lighting maps');
      const returned=[];
      for (const h of [270,360]) {
        R.resize(480,h);
        const hashes=[];
        for (const scene of [...courts,'arena']) {
          R.setScene(scene);
          hashes.push(frame(.12));
          frame(Math.PI/2,1.7); frame(2.67,6.8); frame(-1.4,2.8);
        }
        returned.push([new Set(hashes).size,hashes[0]===hashes.at(-1)]);
        // 从其他场地切回、再挂上球队配色并移除，树影、反光与场漆都应逐像素复原。
        for (const id of courts) {
          R.setScene(id);
          const base=hashes[courts.indexOf(id)];
          if (frame(.12)!==base) throw Error('inconsistent lighting on re-entry '+id);
          R.setTheme({paint:'#2077cc',k1:1,k2:.95,words:['AWAY']});
          if (frame(.12)===base) throw Error('lighting leaked into theme '+id);
          R.setTheme(null);
          if (frame(.12)!==base) throw Error('lighting not restored '+id);
        }
        R.setScene(null);
        R.setTheme({paint:'#bb4422',k1:1,k2:.94,words:['HOME']});
        if (frame(.12)===hashes[0]) throw Error('theme did not change');
        R.setTheme(null);
        if (frame(.12)!==hashes[0]) throw Error('stale court after theme reset');
      }
      // 单独渲染同姿势球员，以原始衣料的像素位置检测换装后材质。球馆配色和自发光提示不参与取样。
      R.resize(480,270);
      const p = game.G.players[0], originalCam = {...R.cam}, ctx = R.getCtx();
      Object.assign(R.cam,{x:0,y:-2,z:2,F:480,ox:0,oy:0,sa:0,ca:1,yaw:0,fy:1,fz:0,uy:0,uz:1});
      Object.assign(p,{x:0,y:5,face:Math.PI/2});
      function sprite(opts) {
        ctx.clearRect(0,0,R.W,R.H);
        R.drawPlayer(p,opts);
        return ctx.getImageData(0,0,R.W,R.H).data;
      }
      for (const kit of [game.whiteKit(game.NBA.UTA),game.NBA.UTA]) {
        game.wearKit(p,kit);
        const original = JSON.stringify(p.col), base = sprite({}), pixels = [];
        const rgb = parseInt(kit.jersey.slice(1),16);
        for (let i=0;i<base.length;i+=4)
          if ((base[i]<<16 | base[i+1]<<8 | base[i+2])===rgb) pixels.push(i);
        if (pixels.length<60) throw Error('jersey sample too small '+pixels.length);
        for (const id of [...courts,'full']) {
          R.setScene(id==='full'?null:id);
          const frame = sprite(id==='full'?{indoor:true}:{lighting:lights.scenes[id]});
          const luma = pixels.map(i=>Math.round(.2126*frame[i]+.7152*frame[i+1]+.0722*frame[i+2])).sort((a,b)=>a-b);
          const mid = luma[luma.length>>1];
          if (kit.white ? mid<166 || mid>218 || new Set(luma).size<3 : mid<32 || mid>68)
            throw Error('jersey exposure '+id+' '+kit.jersey+' '+mid);
          if (JSON.stringify(p.col)!==original) throw Error('changed source kit '+id);
        }
      }
      Object.assign(R.cam,originalCam);

      // 同一组 3V3 球员，逐场确认画面与地面印花均能正确切换。
      game.seed(337);
      PH.T3.start({local:0,brain:true,clock:24,replay:false,target:21,diff:1,
        slots:['curry','klay','draymond','lebron','ad','kyrie'].map(arch=>({arch,role:'cpu'}))});
      for(let i=0;i<80;i++) PH.T3.tick(1/60,{});
      R.resize(480,270);
      const teamFrames=new Set(), floorPatterns=new Set();
      const digest=bytes=>bytes.reduce((hash,n)=>Math.imul(hash^n,16777619),17);
      for(const c of added) {
        R.setScene(c.id);
        R.render(game.G,0);
        teamFrames.add(digest(R.getCtx().getImageData(0,0,R.W,R.H).data));
        const ink=new Uint8Array(256*272);
        c.finish.bake(ink);
        if (ink.some(i=>i>c.finish.colors.length) || !ink.includes(3)) throw Error('invalid stencil '+c.id);
        floorPatterns.add(digest(ink));
        views++;
      }
      // 同一回合与镜头，移除对应场地光照后画面必须变化。重新挂载必须原样复现。
      const teamView=id=>{
        R.setScene(id);
        R.render(game.G,0);
        views++;
        return digest(R.getCtx().getImageData(0,0,R.W,R.H).data);
      };
      for (const id of courts) {
        const profile=lights.scenes[id], lit=teamView(id);
        const other=id==='arena' ? 'gym' : 'arena';
        R.setScene(other);
        delete lights.scenes[id];
        const plain=teamView(id);
        lights.scenes[id]=profile;
        R.setScene(other);
        if (lit===plain || teamView(id)!==lit) throw Error('inconsistent player lighting '+id);
      }
      PH.T3.stop();
      R.setScene(null);
      for (const home of ['BOS','LAL']) {
        PH.T5.start({home,away:'GSW',human:-1});
        const t=PH.T5.T;
        for (const preset of ['2k','broadcast']) {
          t.cam.preset=preset;
          PH.render5.reset();
          PH.render5.render(t,1/60);
          const px=R.getCtx().getImageData(0,0,R.W,R.H).data;
          for(let k=3;k<px.length;k+=4) if(px[k]!==255) throw Error('transparent full court '+preset);
          views++;
          PH.render5.restore();
        }
      }
      return {returned,views,indoor:added.filter(c=>c.indoor).length,outdoor:added.filter(c=>!c.indoor).length,
        teamFrames:teamFrames.size,floorPatterns:floorPatterns.size};
    });
    assert.deepEqual(errors,[]);
    assert.deepEqual(result.returned,[[63,true],[63,true]]);
    assert.equal(result.indoor,12);
    assert.equal(result.outdoor,40);
    assert.equal(result.teamFrames,52);
    assert.equal(result.floorPatterns,52);
    console.log('PASS',result.views,'court views, backboard coverage, scene and theme reset');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
