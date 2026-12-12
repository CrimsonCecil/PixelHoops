// 在统一的正面镜头下，按最终着色像素量头宽、肩宽和身高。在离线对照页复用同一把尺。
function measurePlayer(app, key, scale=90) {
  const {game:G,render:R,boundInk:ink}=app;
  const p=G.t5.makePlayer(0,key,'human');
  G.dress(p);
  p.x=p.y=p.z=0;
  p.face=-Math.PI/2;
  p.pose.lean=0;
  const saved={...R.cam}, surface=ink.surface;
  let h=0;
  try {
    Object.assign(R.cam,{x:0,y:-16,z:1,F:scale*16,sa:0,ca:1,fy:1,fz:0,uy:0,uz:1,oy:16,ox:0,yaw:0});
    ink.surface=(...args)=>{h=args[6];return surface(...args)};
    const c=R.getCtx();
    c.clearRect(0,0,R.W,R.H);
    const {head,k}=R.drawPlayer(p,{}), shoulder=R.proj(...k.shL);
    const x0=Math.round(head.x)-70;
    const pix=c.getImageData(x0,0,140,R.H).data;
    let first=R.H,last=-1,headWidth=0,shoulderWidth=0;
    for(let y=0;y<R.H;y++){
      let left=140,right=-1;
      for(let x=0;x<140;x++)if(pix[(y*140+x)*4+3]){
        left=Math.min(left,x);right=x;
      }
      if(right<0)continue;
      if(left===0||right===139||y===0||y===R.H-1)throw Error('比例取样超出画面 '+key);
      first=Math.min(first,y);last=y;
      const span=right-left+1;
      // 包括耳廓、发型和一格描边。肩宽取肩关节处连续四行最宽的外缘。
      if(y<Math.round(head.y+scale*.09))headWidth=Math.max(headWidth,span);
      if(y>=Math.round(shoulder.y)-1 && y<=Math.round(shoulder.y)+2)shoulderWidth=Math.max(shoulderWidth,span);
    }
    if(!h || !headWidth || !shoulderWidth)throw Error('头肩取样失败 '+key);
    const height=last-first+1,headHeight=Math.round(head.y-h/2)+h-first+1;
    return {headWidth,shoulderWidth,headHeight,height,heads:height/headHeight};
  } finally {
    ink.surface=surface;
    Object.assign(R.cam,saved);
  }
}
module.exports=measurePlayer;

if(require.main===module)(async()=>{
  const path=require('node:path'),assert=require('node:assert/strict');
  const {chromium}=require(process.env.PH_PLAYWRIGHT||'playwright');
  const browser=await chromium.launch({headless:true,executablePath:process.env.PH_CHROME||undefined});
  try{
    const page=await browser.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.setContent('<canvas id="court"></canvas>');
    for(const n of ['tune','ptype','courts','bound-defaults','bound-ink','render','roster','measurements','r5','game','b5','team5']){
      await page.addScriptTag({path:path.resolve(__dirname,'../js',n+'.js')});
    }
    await page.addScriptTag({content:measurePlayer.toString()});
    const report=await page.evaluate(()=>{
      PH.render.init(document.querySelector('canvas'));
      PH.render.resize(360,360);
      return [90,36,24,14].map(scale=>{
        const rows=PH.game.ROSTER.map(key=>({key,...measurePlayer(PH,key,scale)}));
        const invalid=rows.filter(r=>r.headWidth>=r.shoulderWidth || r.headHeight>=r.height/3);
        const get=key=>rows.find(r=>r.key===key);
        return {scale,players:rows.length,invalid,curry:get('curry'),shaq:get('shaq'),kobe:get('kobe'),wemby:get('wemby')};
      });
    });
    assert.deepEqual(errors,[]);
    for(const row of report){
      assert.deepEqual(row.invalid,[],row.scale+' 头肩比例');
      // 极远景头部可能同时落到五格的绘制下限。
      if(row.scale>14)assert(row.curry.headWidth<row.shaq.headWidth);
      else assert(row.curry.headWidth<=row.shaq.headWidth);
      assert(row.curry.headHeight<=row.shaq.headHeight);
      if(row.scale===90){
        assert(row.curry.headHeight<row.shaq.headHeight);
        assert(row.curry.headWidth/row.curry.shoulderWidth<.70);
        assert(row.curry.heads>4.8 && row.curry.heads<5.8);
        assert(row.wemby.heads>row.curry.heads);
      }
      console.log('PASS',JSON.stringify(row));
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
