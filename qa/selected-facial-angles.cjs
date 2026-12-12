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
    const tables = () => [PH.boundRoster.forms, PH.boundRoster.models, PH.boundRoster.traits];
    const forms = await page.evaluate(tables);
    await page.addScriptTag({path:path.join(__dirname,'../js/bound-roster.js')});
    assert.deepEqual(await page.evaluate(tables), forms);
    assert.deepEqual(Object.keys(forms[0]).sort(), Object.keys(live).sort());
    assert.deepEqual(Object.keys(forms[1]).sort(), ['curry','durant','jokic','shaq','yao']);
    assert.deepEqual(Object.keys(forms[2]).sort(), Object.keys(live).sort());
    const report = await page.evaluate(live => {
      const R = PH.render, G = PH.game, ink = PH.boundInk;
      R.init(document.querySelector('#court'));
      const cv = document.createElement('canvas');
      cv.width = cv.height = 56;
      const c = cv.getContext('2d',{willReadFrequently:true});
      let views = 0, profiles = 0;
      const errors = [], shapes = new Set(), samples = {}, portraits = new Set();
      function check(col, key, z, a) {
        c.clearRect(0,0,56,56);
        R.drawHead(c,col,28,28,z,-Math.PI/2+a);
        const image = c.getImageData(0,0,56,56).data, eyes = [];
        if (key.endsWith(' ') && z===28 && a===0) portraits.add(cv.toDataURL());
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
        // 只有原画才提供 A/B/C 切换，新增球员用自己的测量结果。
        const variants = PH.boundRoster.variants[key] || {};
        for (const slot of ['', ...Object.keys(variants)]) {
          ink.use(key,slot); profiles++;
          for (const z of [6,8,9,12,15,20,28]) for (const angle of [-1.56,-.91,-.31,0,.31,.91,1.56])
            check(p.col,key+' '+slot,z,angle);
        }
        ink.use(key,'');
      }
      return { errors, profiles, views, portraits:portraits.size, shapes:shapes.size, tmac:samples.tmac, lebron:samples.lebron, curry:samples.curry };
    }, live);
    assert.deepEqual(errors,[]);
    assert.deepEqual(report.errors,[]);
    assert.equal(report.portraits, Object.keys(live).length, '28 像素正脸有完全相同的绘制结果');
    assert(report.profiles >= report.portraits + 1038, '原画候选集缺失');
    assert(report.shapes >= 3, '不同脸谱保留眼型差异');
    assert.equal(report.tmac.height,1,'麦迪近景保留压低的一行眼裂');
    assert(report.tmac.height < report.curry.height,'麦迪和库里的开眼程度必须有区别');
    assert(report.lebron.span > report.tmac.span,'詹姆斯保留较宽的眼距');
    // 读最终唇线、镜框和裁剪宽度，避免只测参数而漏掉取整或遮挡。
    const details = await page.evaluate(() => {
      const { game:G, render:R, boundInk:ink } = PH;
      const cv=document.createElement('canvas');
      cv.width=cv.height=72;
      const c=cv.getContext('2d',{willReadFrequently:true}), widths=[];
      const rect=c.rect.bind(c);
      c.rect=(x,y,w,h)=>{widths.push(w);rect(x,y,w,h)};
      function read(key,z,turn=0) {
        widths.length=0;
        c.clearRect(0,0,72,72);
        const col=G.lookOf(G.ARCH[key]);
        R.drawHead(c,col,36,36,z,turn-Math.PI/2);
        const pix=c.getImageData(0,0,72,72).data;
        const lip=parseInt(ink.lipInk(col.skin[1],ink.profile(col)).slice(1),16);
        const at=(x,y)=>{const i=(y*72+x)*4;return pix[i]<<16|pix[i+1]<<8|pix[i+2]};
        const lips=[],eyes=[],white=[];
        for(let y=0;y<72;y++)for(let x=0;x<72;x++){
          const rgb=at(x,y);
          if(rgb===lip)lips.push([x,y]);
          if(rgb===0x21151a)eyes.push([x,y]);
          if(y>=36+z*.15 && (rgb>>16)>215 && (rgb>>8&255)>190 && (rgb&255)>166)white.push(x);
        }
        const xs=lips.map(p=>p[0]), l=Math.min(...xs), r=Math.max(...xs);
        const top=x=>Math.min(...lips.filter(p=>p[0]===x).map(p=>p[1]));
        const curve=top(Math.floor((l+r)/2))-(top(l)+top(r))/2;
        const jaw=widths[Math.floor(widths.length*.925)]/Math.max(...widths);
        return {curve,white,eyes,at,jaw};
      }
      for (const size of [14,20,29,36]){
        for (const [id,target] of Object.entries({curry:1,mccain:1,yao:0,kawhi:0,kobe:0,wemby:0,jokic:-1})){
          const {curve,white}=read(id,size);
          if(Math.sign(curve)!==target)throw Error(id+' '+size+' 嘴角弧度 '+curve);
          if(id==='mccain' && new Set(white).size<3)throw Error('麦凯恩没有连续露齿 '+size);
        }
        for(const a of [-1.55,-.79,0,.79,1.55]){
          if(read('curry',size,a).white.length)throw Error('库里嘴角白点 '+size+' '+a);
        }
        const {at,eyes}=read('kareem',size);
        const [x,y]=eyes[0], right=eyes.at(-1)[0], top=y-(size>=20?2:1);
        const rim=at(x,top), mid=Math.round((x+right)/2);
        if(rim!==at(right,top) || at(mid,top)===rim || at(mid,top+1)!==rim || rim===0x21151a)
          throw Error('护目镜两片镜框或鼻桥丢失 '+size);
      }
      const squares=G.ROSTER.filter(k=>{
        const q=PH.boundRoster.forms[k];
        return G.lookOf(G.ARCH[k]).face==='square' && q[2]>=95 && q[3]>=87 && q[4]>=66 && q[5]>=40;
      });
      for(const key of squares)if(read(key,29).jaw<.84)throw Error('方脸下颌过窄 '+key);
      // 固定同一张脸、同一位置，只切换局部笔触，确认眼角与鼻翼确有不同的像素。
      const traits=PH.boundRoster.traits.mccain;
      const original=traits.slice();
      function sample(index,values,top,height) {
        const distinct=new Set();
        for(const value of values) {
          traits[index]=value;
          read('mccain',29);
          distinct.add(c.getImageData(27,top,18,height).data.join(','));
        }
        traits[index]=original[index];
        if(distinct.size!==values.length)throw Error('局部笔触未区分 '+index);
      }
      sample(2,['broad','round','bridge','straight'],37,6);
      sample(1,[-1,0,1],32,5);
      return {square:squares.length,yao:read('yao',29).jaw,jokic:read('jokic',29).jaw};
    });
    assert(details.yao>details.jokic && details.square>1);
    console.log('PASS expression and contour',details);
    console.log('PASS',report);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
