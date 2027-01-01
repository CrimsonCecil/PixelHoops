// 静音 Chromium。正面用实绘头部栅格到衣身上沿的空隙量颈长，侧身检查头颈连续性。
// node qa/neck-fit.cjs [--report output.json] [--baseline]
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');

function measure(PH) {
  const { game:G, render:R, boundInk:ink } = PH;
  const c = R.getCtx(), surface = ink.surface, rows = [], failures = [];
  const check = (ok, key, reason) => { if (!ok) failures.push([key, reason]); };
  const saved = {...R.cam};
  // 用同一支画笔单独取颈部图层。长辫、胡须或护肩可能正好贴着脖子。
  const layer = document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  layer.canvas.width=80; layer.canvas.height=64;
  let h, w;
  ink.surface = (...args) => { [w,h] = args.slice(5,7); return surface(...args); };
  try {
    const signatures = new Map();
    const signature = p => {
      const B = p.col.body;
      return [p.col.inkKey,p.col.face,p.col.style,B.height,B.shoulder,B.chest,B.limb,B.armThickness,B.arm,B.headScale,B.neckScale,p.h/B.baseHeight].join('/');
    };
    for (const key of G.ROSTER) {
      const p = G.t5.makePlayer(0,key,'cpu');
      G.dress(p);
      signatures.set(key,signature(p));
      const row = {key};
      for (const [scale,face,lean] of [[90,-Math.PI/2,0],[90,0,0],[36,-.75,.23],[18,-Math.PI/2,0]]) {
        Object.assign(R.cam,{x:0,y:-16,z:1,F:scale*16,sa:0,ca:1,fy:1,fz:0,uy:0,uz:1,oy:16,ox:0,yaw:0});
        p.face=face; p.pose.lean=lean; h=w=0;
        PH.neckLayer = scale===90 && face!==0 ? layer : null;
        c.clearRect(0,0,R.W,R.H);
        const {k,head} = R.drawPlayer(p,{}), chest=R.proj(...k.chest);
        const ref = PH.dishRig(p);
        for (const name of ['head','chest','shL','shR','handL','handR','footL','footR']) {
          check(k[name].every((v,i)=>v===ref[name][i]),key,'关节移位 '+name);
        }
        check(w>0 && h>0,key,'头部缺失');
        const chin = Math.round(head.y-h/2)+h;
        const collar = Math.min(Math.round(chest.y-.06*scale),
          Math.round(R.proj(...k.shL).y - Math.round(.12*p.col.body.chest*scale)/2));
        const gap = collar-chin;
        const size = 80, y0=Math.floor(head.y), end=Math.ceil(chest.y), x0=Math.round(head.x)-size/2;
        const pixels = c.getImageData(x0,y0,size,end-y0).data;
        const mask = PH.neckLayer && layer.getImageData(0,0,size,64).data;
        let width = Infinity;
        for(let y=y0;y<end;y++){
          let n=0;
          for(let x=0;x<size;x++) if(pixels[4*((y-y0)*size+x)+3]) n++;
          if (!n) {check(false,key,'断开 '+scale+' '+face);break}
          if (mask && y>=chin && y<collar) {
            let span=0;
            for(let x=0;x<size;x++) if(mask[4*((y-Math.round(chest.y)+48)*size+x)+3]) span++;
            width=Math.min(width,span);
          }
        }
        if(scale!==90 || face===0) continue;
        Object.assign(row,{w,h,chin,collar,gap,width,rise:+(k.head[2]-k.chest[2]).toFixed(5)});
        check(gap>=.06*h && gap<=.22*h,key,'颈长 '+gap+'/'+h);
        check(width>=.38*w && width<=.86*w,key,'颈宽 '+width+'/'+w);
      }
      rows.push(row);
    }
    let editions=0;
    for(const key of Object.getOwnPropertyNames(G.ARCH)) {
      const base=G.ARCH[key].baseKey;
      if(!base) continue;
      editions++;
      check(signature(G.t5.makePlayer(0,key,'cpu'))===signatures.get(base),key,'赛季体型偏离基础卡');
    }
    return {rows,editions,failures};
  } finally {delete PH.neckLayer;ink.surface=surface;Object.assign(R.cam,saved)}
}
module.exports=measure;
if(require.main===module)(async()=>{
  const browser=await chromium.launch({headless:true,args:['--mute-audio','--disable-accelerated-2d-canvas'],executablePath:process.env.PH_CHROME || undefined});
  try {
    const page=await browser.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.setContent('<canvas id="court"></canvas>');
    for(const n of ['tune','tape','ptype','courts','bound-defaults','bound-ink','render','roster','measurements','r5','r2k',
      'history-data','history-skills','history-looks','history','game','b5','team5','team3','brain3']){
      const file=path.join(__dirname,'../js',n+'.js');
      if(n!=='render') { await page.addScriptTag({path:file}); continue; }
      const at='brush(paint, g.a.x, g.a.y, g.b.x, g.b.y, g.w,';
      const code=fs.readFileSync(file,'utf8');
      assert.equal(code.split(at).length,2);
      await page.addScriptTag({content:code.replace(at,`if (PH.neckLayer && g.b===J.neck) {
          const c=PH.neckLayer;
          c.clearRect(0,0,80,64);
          c.save(); c.translate(40-Math.round(J.chest.x),48-Math.round(J.chest.y));
          brush(c,g.a.x,g.a.y,g.b.x,g.b.y,g.w,g.c[0],color,g.top,!!g.endWidth,g.endWidth);
          c.restore();
        }
        `+at)});
    }
    await page.addScriptTag({content:measure.toString()});
    const data=await page.evaluate(()=>{
      PH.render.init(document.querySelector('canvas'));
      PH.render.resize(360,360);
      return measure(PH);
    });
    const out=process.argv.indexOf('--report');
    if(out>=0)fs.writeFileSync(process.argv[out+1],JSON.stringify(data));
    console.log(data.rows.length,'players',data.editions,'season cards',data.failures.length,'failures',data.failures.slice(0,6));
    assert.deepEqual(errors,[]);
    assert(data.rows.length>5000 && data.editions>28000);
    if(!process.argv.includes('--baseline')) assert.equal(data.failures.length,0);
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
