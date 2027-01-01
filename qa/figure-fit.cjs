// node qa/figure-fit.cjs [report.json] [--baseline]  固定正面，不改变球员姿势或比赛骨架。
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {chromium}=require(process.env.PH_PLAYWRIGHT || 'playwright');
function audit(PH,keys) {
  const {render:R,game:G,boundInk:ink}=PH, c=R.getCtx(), saved={...R.cam}, original=ink.surface;
  const rows=[], failures=[];
  let face;
  const scale=90;
  // 正面外轮廓。特型单独验收，普通型仍受原比例约束。
  const spans = {lebron:[.57,.60], shaq:[.55,.58], durant:[.23,.25], curry:[.29,.31],
    zion:[.48,.51], muscular:[.32,.45], heavy:[.36,.45]};
  try {
    Object.assign(R.cam,{x:0,y:-16,z:1,F:16*scale,sa:0,ca:1,fy:1,fz:0,uy:0,uz:1,oy:16,ox:0,yaw:0});
    ink.surface=(...args)=>{face=args[6];return original(...args)};
    for(const key of keys) {
      const p=G.t5.makePlayer(0,key,'cpu');
      G.dress(p);
      p.x=p.y=p.z=p.pose.lean=0; p.face=-Math.PI/2;
      // 固定裤色，保留原来的版型和遮挡，不因队服深浅、号码或袜套误认裤脚。
      p.col.shorts=['#12fe34','#12fe34'];
      face=0;
      c.clearRect(0,0,R.W,R.H);
      const {head,k}=R.drawPlayer(p,{});
      const y=v=>Math.round(R.proj(...k[v]).y);
      const sw=y('shL'), hip=y('pelvis'), knee=y('kneeL');
      const w=160, px=c.getImageData(Math.round(head.x)-w/2,0,w,R.H).data;
      let top=R.H, bottom=-1, shoulder=0, hem=-1, waist=w, calf=0;
      const calfY=Math.round((knee+y('footL'))/2);
      for(let j=0;j<R.H;j++){
        let a=w,b=-1;
        for(let x=0;x<w;x++){
          const i=(j*w+x)*4;
          if(!px[i+3]) continue;
          if(x<a) a=x; b=x;
          if(j===calfY) calf++;
          if(j>hip && j<knee+3 && px[i]===18 && px[i+1]===254 && px[i+2]===52) hem=j;
        }
        if(b<0) continue;
        if(j<top) top=j;
        bottom=j;
        if(j>=sw-1 && j<=sw+2) shoulder=Math.max(shoulder,b-a+1);
      }
      // 腰线取躯干下半段最窄的中央连续色块，避开裤腰和手臂恰好相接的行。
      for(let y=Math.round((sw+hip)/2);y<=hip;y++){
        const filled=x=>px[(y*w+x)*4+3];
        let width=0;
        for(let x=w/2;x<w && filled(x);x++) width++;
        for(let x=w/2-1;x>=0 && filled(x);x--) width++;
        waist=Math.min(waist,width);
      }
      const height=bottom-top+1, headH=Math.round(head.y-face/2)+face-top+1;
      const round=n=>+n.toFixed(4);
      const length=(a,b)=>Math.hypot(...k[a].map((v,i)=>v-k[b][i]));
      const row={key,height,headH,shoulder,waist,calf,hip,knee,hem,heads:round(height/headH),span:round(shoulder/height),
        arm:round((length('shL','elL')+length('elL','handL')+length('handL','fgL'))*scale/height),
        leg:round((bottom-hip)/height), exposed:round((bottom-hem)/height)};
      // 记录真实触球与落脚坐标，便于不同版本逐人对照。手长计到指尖。
      row.contact = ['handL','handR','footL','footR'].flatMap(j=>k[j]);
      rows.push(row);
      // 像素画的宽容区间，含头发和描边。不能用作真人测量值。
      const range=spans[p.col.inkKey] || spans[p.col.buildTag] || [.26,.42];
      for (const [m,lo,hi] of [['heads',4.1,6.5],['span',...range],['arm',.28,.38],['leg',.41,.53],['exposed',.28,.38]]) {
        if(!(row[m]>=lo && row[m]<=hi)) failures.push([key,m,row[m]]);
      }
      if(!(face && top>0 && bottom<R.H-1 && hem>hip && hem<=knee && shoulder>0 && waist>0 && calf>0)) failures.push([key,'取样']);
    }
    return {rows,failures};
  } finally {ink.surface=original; Object.assign(R.cam,saved)}
}
module.exports=audit;
if(require.main===module)(async()=>{
  const b=await chromium.launch({headless:true,args:['--mute-audio','--disable-accelerated-2d-canvas'],executablePath:process.env.PH_CHROME || undefined});
  try{
    const page=await b.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.setContent('<canvas id="court"></canvas>');
    for(const name of ['tune','tape','ptype','courts','bound-defaults','bound-ink','render','roster','measurements','r5','r2k',
      'history-data','history-skills','history-looks','history','game','b5','team5'])
      await page.addScriptTag({path:path.join(__dirname,'../js',name+'.js')});
    await page.addScriptTag({content:audit.toString()});
    const result=await page.evaluate(()=>{
      PH.render.init(document.querySelector('canvas'));PH.render.resize(360,360);
      return audit(PH,PH.game.ROSTER);
    });
    if(process.argv[2]?.endsWith('.json')) fs.writeFileSync(process.argv[2],JSON.stringify(result));
    console.log(result.rows.length,'players',result.failures.length,'failures',result.failures.slice(0,8));
    assert.deepEqual(errors,[]);
    assert(result.rows.length>5000);
    const get = k=>result.rows.find(r=>r.key===k);
    assert(get('shaq').span>get('curry').span && get('lebron').span>get('durant').span);
    assert(get('wemby').arm>get('curry').arm && get('wemby').leg>get('shaq').leg);
    if(!process.argv.includes('--baseline')) {
      assert.equal(result.failures.length,0);
      const james=get('lebron'), shaq=get('shaq'), kd=get('durant'), curry=get('curry');
      assert(james.span>get('bam').span+.15 && shaq.span>get('jokic').span+.12);
      assert(james.waist/james.shoulder+.12 < shaq.waist/shaq.shoulder);
      assert(shaq.calf>james.calf && kd.calf<curry.calf && kd.height>curry.height);
      assert(kd.span+.04<curry.span && curry.exposed>get('lillard').exposed);
    }
  } finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
