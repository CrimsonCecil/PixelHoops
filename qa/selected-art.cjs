// 真 Canvas 检查：同一动作打开/关闭表面绘制，逐像素查轮廓、逐关节查姿态。需 Playwright + Chromium。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async () => {
  const b = await chromium.launch({ headless: true, executablePath: process.env.PH_CHROME || undefined });
  try {
    const page = await b.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setContent('<canvas id="court"></canvas>');
    for (const name of ['tune','ptype','courts','bound-roster','bound-ink','render','roster','measurements','r5','r2k','game','b5','team5','team3'])
      await page.addScriptTag({ path: path.join(__dirname,'../js',name+'.js') });
    await page.addScriptTag({ content: fs.readFileSync(path.join(__dirname,'spin-footwork.cjs'),'utf8').split("if (typeof require === 'function'")[0] });
    await page.addScriptTag({ content: fs.readFileSync(path.join(__dirname,'winning-dunk-slow.cjs'),'utf8').split("if (typeof require === 'function'")[0] });
    const result = await page.evaluate(() => {
      const R = PH.render, ink = PH.boundInk, keys = ['pgeorge','shaq','wemby','curry','tmac','harden','rip','ad','kareem','rodman','mara','sionjames','wilt','shaedonsharpe','jadenakins','jokic','durant','yao'];
      R.init(document.querySelector('#court'));
      const c = R.getCtx(), dt = 1/120, changed = {}, z = PH.game.t5.zeroInp();
      const roster=Array.from(PH.game.ROSTER);
      if(Object.keys(PH.boundRoster.variants).length<364 || Object.keys(PH.boundRoster.defaults).length<28)
        throw Error('missing original art or approved picks');
      for(const k of roster){
        const variants=PH.boundRoster.variants[k],slot=PH.boundRoster.defaults[k];
        if(slot && !variants?.[slot]) throw Error(k+': missing selected binding');
        if(!slot && variants && !['A','B','C'].every(v=>variants[v]))throw Error(k+': incomplete candidates');
        const face=slot?variants[slot]:PH.boundRoster.fitted[k];
        if(!face || face.length<12 || !face.every(Number.isFinite))throw Error(k+': invalid runtime face');
        const shape=PH.boundRoster.forms[k];
        if(shape?.length!==10 || !shape.every(Number.isFinite))throw Error(k+': missing contour');
      }
      for(const [k,options] of Object.entries(PH.boundRoster.variants))for(const [v,p] of Object.entries(options)){
        if(!roster.includes(k)||!Array.isArray(p)||p.length<12||!p.every(Number.isFinite))throw Error(k+' '+v+' invalid');
      }
      // Exercise the same selected and fitted faces used in production.
      let pairs = 0, clothPixels=0;
      function snapshot(p, enabled) {
        PH.boundInk = enabled ? ink : undefined;
        R.setCam({ height: 1.2, dist: 6, zoom: 1 }); R.cam.x=p.x; R.cam.y=p.y-6; R.cam.oy=12;
        c.clearRect(0,0,R.W,R.H);
        const ball = { ...R.proj(...PH.dishRig(p).head), r: 5, mask: 0 };
        const drawn = R.drawPlayer(p, {ball});
        return { joints: JSON.stringify(drawn.k), mask: ball.mask, pixels: c.getImageData(R.W/2-78,0,156,R.H).data };
      }
      for (const key of keys) {
        const {p} = SpinReview.stage(PH,key,{gap:4}); let count=0;
        // Use a distinct uniform colour so face/skin pixels can never be mistaken for cloth.
        p.col.jersey=['#940375','#db16b2'];const shade=ink.seam(p.col.jersey[1]).slice(1).match(/../g).map(x=>parseInt(x,16));
        function pair() {
          const a=snapshot(p,false), b=snapshot(p,true);
          if (a.joints!==b.joints || a.mask!==b.mask) throw Error(key+': 骨架或挡球有差别');
          let visible=0;
          for(let i=0;i<a.pixels.length;i+=4) {
            if(a.pixels[i+3]!==b.pixels[i+3]) throw Error(key+': 人物轮廓变化');
            if(a.pixels[i+3])visible++;
            if (a.pixels[i]===219&&a.pixels[i+1]===22&&a.pixels[i+2]===178&&
             (a.pixels[i]!==b.pixels[i]||a.pixels[i+1]!==b.pixels[i+1]||a.pixels[i+2]!==b.pixels[i+2])){
                if(b.pixels[i]!==shade[0]||b.pixels[i+1]!==shade[1]||b.pixels[i+2]!==shade[2])throw Error(key+': extra cloth shade');
                clothPixels++;
            }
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
      // 篮下特写时脚下的地面投影在屏外，头和持球手仍应完整。
      const { p, tick } = WinningDunkQA.stage(PH, 't3', 7);
      for (let i=0; i<=38; i++) tick(i);
      for (const h of [270, 360, 270]) {
        R.resize(480,h);
        Object.assign(R.cam,{x:p.x-3.5,y:p.y,z:2.55,F:375,sa:1,ca:0,fy:1,fz:0,uy:0,uz:1,oy:0,ox:0});
        const ctx=R.getCtx();
        ctx.clearRect(0,0,R.W,h);
        const {k}=R.drawPlayer(p,{});
        for (const joint of ['head','handL','handR']) {
          const {x,y}=R.proj(...k[joint]);
          if(x<3 || x>=R.W-3 || y<3 || y>=h-3 || !ctx.getImageData(x-2,y-2,5,5).data.some((v,i)=>i%4===3&&v))
            throw Error(h+'px 扣篮特写裁断 '+joint+' '+x+' '+y);
        }
      }
      return {pairs,changed,clothPixels};
    });
    assert.deepEqual(errors,[]);assert(result.clothPixels>result.pairs,"visible single-tone seams in action");
    for(const [k,n] of Object.entries(result.changed))assert(n>300,k+' should have visible material detail');
    console.log('PASS: '+result.pairs+' paired 3V3 renders: projected joints, full alpha masks and ball occlusion match the unstyled renderer; changed uniform fill uses exactly one seam tone.');
  } finally { await b.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
