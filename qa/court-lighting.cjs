// 真实投影回归：球场缓存、篮板正反面、竖屏和调色切换。
const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.PH_CHROME || process.env.CHROME_PATH || undefined});
  try {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setContent('<canvas id="court"></canvas>');
    for (const n of ['tune','ptype','courts','bound-defaults','bound-ink','render','roster','measurements','r5','r2k','game','b5','team5','team3','render5'])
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
      const returned=[];
      for (const h of [270,360]) {
        R.resize(480,h);
        const hashes=[];
        for (const scene of ['arena',...PH.COURTS.list.map(c=>c.id),'arena']) {
          R.setScene(scene);
          hashes.push(frame(.12));
          frame(Math.PI/2,1.7); frame(2.67,6.8); frame(-1.4,2.8);
        }
        returned.push([new Set(hashes).size,hashes[0]===hashes.at(-1)]);
        R.setTheme({paint:'#bb4422',k1:1,k2:.94,words:['HOME']});
        if (frame(.12)===hashes[0]) throw Error('theme did not change');
        R.setTheme(null);
        if (frame(.12)!==hashes[0]) throw Error('stale court after theme reset');
      }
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
      return {returned,views};
    });
    assert.deepEqual(errors,[]);
    assert.deepEqual(result.returned,[[10,true],[10,true]]);
    console.log('PASS',result.views,'court views, backboard coverage, scene and theme reset');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
