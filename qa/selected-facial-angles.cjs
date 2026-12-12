// 检查实机 Canvas 最终像素，护具、发际和口鼻都绘制完成之后才读图。
const path = require('node:path'), assert = require('node:assert/strict');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');

(async () => {
  const browser = await chromium.launch({ headless:true, executablePath:process.env.PH_CHROME || undefined });
  try {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setContent('<canvas id="court"></canvas>');
    for (const n of ['tune','ptype','courts','bound-defaults','bound-ink','render','roster','measurements','r5','game','b5','team5'])
      await page.addScriptTag({ path:path.join(__dirname,'../js', n+'.js') });
    // Compare the compact production data against the full offline bake.
    const live = await page.evaluate(() => {
      const R = PH.boundRoster;
      return Object.fromEntries(PH.game.ROSTER.map(key => {
        const profile = PH.boundInk.profile({inkKey:key});
        if (!profile || profile !== (R.variants[key]?.[R.defaults[key]] || R.fitted[key]))
          throw new Error('missing runtime face: '+key);
        return [key, profile];
      }));
    });
    assert.equal(new Set(Object.values(live).map(p => JSON.stringify(p))).size, Object.keys(live).length);
    await page.addScriptTag({path:path.join(__dirname,'../js/bound-roster.js')});
    const report = await page.evaluate(live => {
      const R = PH.render, G = PH.game, ink = PH.boundInk;
      R.init(document.querySelector('#court'));
      const cv = document.createElement('canvas');
      cv.width = cv.height = 56;
      const c = cv.getContext('2d',{willReadFrequently:true});
      let views = 0, profiles = 0;
      const errors = [], shapes = new Set(), samples = {};
      function check(col, key, z, a) {
        c.clearRect(0,0,56,56);
        R.drawHead(c,col,28,28,z,-Math.PI/2+a);
        const image = c.getImageData(0,0,56,56).data, eyes = [];
        // 瞳孔和鼻底与肤色不同。按列聚合，检查遮挡后还剩几个独立的眼睛。
        const columns = new Map();
        const nose = parseInt(ink.noseInk(col.skin[1]).slice(1),16);
        let noseY = -1;
        for (let i=0; i<image.length; i+=4) {
          if (image[i+3] && (image[i]<<16 | image[i+1]<<8 | image[i+2])===nose) noseY = Math.floor(i/224);
          if (image[i]!==33 || image[i+1]!==21 || image[i+2]!==26 || !image[i+3]) continue;
          const x = i/4%56, y = Math.floor(i/224);
          if (!columns.has(x)) columns.set(x,[]);
          columns.get(x).push(y);
        }
        for (const x of Array.from(columns.keys()).sort((a,b)=>a-b)) {
          const prev = eyes.at(-1);
          if (!prev || prev.r+1<x) eyes.push({l:x, r:x, t:56, b:0});
          const e = eyes.at(-1);
          e.r=x; e.t=Math.min(e.t,...columns.get(x)); e.b=Math.max(e.b,...columns.get(x));
        }
        const [l,r] = eyes, near = Math.abs(a) <= .32;
        if (z===28 && a===0 && l) {
          shapes.add([l.r-l.l,l.b-l.t].join('/'));
          const solid = eyes.every(e => {
            for (let x=e.l; x<=e.r; x++) if (columns.get(x).length !== e.b-e.t+1) return false;
            return true;
          });
          if (!solid && !col.mask && !ink.details(col)?.goggles && errors.length<8) errors.push({key,eyes,solid});
          if (key.endsWith(' ') && r) samples[key.trim()] = { height:l.b-l.t+1, span:r.r-l.l+1 };
        }
        if (!l || z>=8 && near && noseY<=l.b || eyes.length>2 || l.b-l.t>2 || near && (!r || l.t!==r.t || l.b!==r.b || Math.abs((l.r-l.l)-(r.r-r.l))>1)) {
          if (errors.length<8) errors.push({key,z,a,eyes,noseY});
        }
        views++;
      }
      for (const key of G.ROSTER) {
        const p = G.t5.makePlayer(0,key,'human'); G.dress(p);
        if (JSON.stringify(ink.profile(p.col)) !== JSON.stringify(live[key]))
          throw new Error('runtime/review face mismatch: '+key);
        const variants = PH.boundRoster.variants[key];
        for (const slot of ['', ...Object.keys(variants)]) {
          ink.use(key,slot); profiles++;
          for (const z of [6,8,9,12,15,20,28]) for (const angle of [-1.56,-.91,-.31,0,.31,.91,1.56])
            check(p.col,key+' '+slot,z,angle);
        }
        ink.use(key,'');
      }
      return { errors, profiles, views, shapes:shapes.size, tmac:samples.tmac, lebron:samples.lebron, curry:samples.curry };
    }, live);
    assert.deepEqual(errors,[]);
    assert.deepEqual(report.errors,[]);
    assert(report.shapes >= 3, '不同脸谱保留眼型差异');
    assert.equal(report.tmac.height,1,'麦迪近景保留压低的一行眼裂');
    assert(report.tmac.height < report.curry.height,'麦迪和库里的开眼程度必须有区别');
    assert(report.lebron.span > report.tmac.span,'詹姆斯保留较宽的眼距');
    console.log('PASS',report);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
