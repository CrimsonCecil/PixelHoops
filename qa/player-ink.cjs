// 真 Canvas 检查：同一动作打开/关闭表面绘制，逐像素查轮廓、逐关节查姿态。需 Playwright + Chromium。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async () => {
  const b = await chromium.launch({ headless: true, executablePath: process.env.PH_CHROME || undefined });
  try {
    const page = await b.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setContent('<canvas id="court"></canvas>');
    for (const name of ['tune','ptype','courts','roster-ink','player-ink','render','roster','measurements','r5','r2k','game','b5','team5','team3'])
      await page.addScriptTag({ path: path.join(__dirname,'../js',name+'.js') });
    await page.addScriptTag({ content: fs.readFileSync(path.join(__dirname,'spin-footwork.cjs'),'utf8').split("if (typeof require === 'function'")[0] });
    const result = await page.evaluate(() => {
      const R = PH.render, ink = PH.playerInk, keys = ['pgeorge','shaq','wemby','curry','tmac','harden','rip','ad','kareem','rodman','mara','sionjames'];
      R.init(document.querySelector('#court'));
      const c = R.getCtx(), dt = 1/120, changed = {}, z = PH.game.t5.zeroInp();
      const roster=Array.from(PH.game.ROSTER);
      const approved=['pgeorge','wemby','shaq'];
      if (Object.keys(PH.rosterInk).length!==roster.length-approved.length) throw Error('缺少脸谱或重复覆盖已定稿角色');
      for(const key of roster){
        const look=PH.game.lookOf(PH.game.ARCH[key]),f=ink.of(look);
        if(!f || f.rows.length!==16 || f.rows.some(row=>!/^[-.shb]{8}$/.test(row))) throw Error('错误脸谱 '+key);
        if(!f.eyes.slice(0,3).every(Number.isFinite))throw Error('五官坐标 '+key);
      }
 let pairs = 0;
      function snapshot(p, enabled) {
        PH.playerInk = enabled ? ink : undefined;
        R.setCam({ height: 1.2, dist: 6, zoom: 1 }); R.cam.x=p.x; R.cam.y=p.y-6; R.cam.oy=12;
        c.clearRect(0,0,R.W,R.H);
        const ball = { ...R.proj(...PH.dishRig(p).head), r: 5, mask: 0 };
        const drawn = R.drawPlayer(p, {ball});
        return { joints: JSON.stringify(drawn.k), mask: ball.mask, pixels: c.getImageData(R.W/2-78,0,156,R.H).data };
      }
      for (const key of keys) {
        const {p} = SpinReview.stage(PH,key,{gap:4}); let count=0;
        function pair() {
          const a=snapshot(p,false), b=snapshot(p,true);
          if (a.joints!==b.joints || a.mask!==b.mask) throw Error(key+': 骨架或挡球有差别');
          let visible=0;
          for(let i=0;i<a.pixels.length;i+=4) {
            if(a.pixels[i+3]!==b.pixels[i+3]) throw Error(key+': 人物轮廓变化');
            if(a.pixels[i+3])visible++;
            if(a.pixels[i]!==b.pixels[i] || a.pixels[i+1]!==b.pixels[i+1] || a.pixels[i+2]!==b.pixels[i+2])count++;
          }
          if(visible<200)throw Error(key+': 未拍到人物');
          pairs++;
        }
        for(const f of [-Math.PI/2,-.45,0,Math.PI/2]){p.face=f;pair();}
        for(let n=0;n<128;n++){
          const input=n<32?{...z,mx:.56,my:-.76,sprint:true}:n===32||n===33?{...z,rs:true,rsPad:true,a3:true,dx:-1}:n>=83&&n<119?{...z,a1:true}:z;
          PH.T3.tick(dt,{0:input});
          if(n%8===0)pair();
        }
        changed[key]=count;
      }
      return {pairs,changed};
    });
    assert.deepEqual(errors,[]);
    for(const [k,n] of Object.entries(result.changed))assert(n>300,k+' should have visible material detail');
    console.log('PASS: '+result.pairs+' rendered pose pairs; silhouettes, ball occlusion and all visual joints match. All roster entries resolve; signature accessories and held-ball silhouettes preserved.');
  } finally { await b.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
