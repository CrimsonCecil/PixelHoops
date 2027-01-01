// node qa/expand-moving.cjs。三对三玩家输入，先运球与撤步，再控制持键和松手，验证球路、步法及计时。
(function(root){
  const keys = ['curry','pgeorge','durant','luka','giannis','iverson'];
  function play(PH, key, v, alt, hz=120, view, neutralAfterShot=false) {
    const {game:gm}=PH, stage=root.SpinReview?.stage || require('./spin-footwork.cjs').stage;
    const {p,d,tick,G}=stage(PH,key,{gap:5,angle:0,dt:1/hz});
    const b=G.ball, sign=p.arch.lefty?-1:1;
    p.y=PH.render.HOOP.y-(v==='drift'?5.4:alt?7.42:4.62);
    Object.assign(b,{x:.27*sign,y:p.y+.28,z:.94});d.x=5;
    if(v==='stepback'){
      tick(false,0,{my:-1,a3:true});
      if(p.action?.kind!=='stepback')throw Error(key+' 无后撤');
      for(let i=0;i<hz&&p.action;i++)tick(false);
    }
    const mx=v==='drift'?sign*(alt?-1:1):0, my=v==='fade'?-1:0;
    let a,done=-1,hand=0,head=10,frames=0;
    const trace=[],gap=(u,w)=>Math.hypot(...u.map((x,i)=>x-w[i]));
    for(let i=0;i<hz*2;i++){
      tick(false,0,neutralAfterShot && a?.released ? {} : {mx,my,a1:!a||a.t+1/hz<a.ideal});
      if(!a&&p.action?.type==='shot') a=p.action;
      if(!a)continue;
      const k=PH.dishRig(p), local=[(b.x-p.x)*sign,b.y-p.y,b.z-p.z];
      if(!a.released && p.hasBall){
        const pos=[b.x,b.y,b.z];
        hand=Math.max(hand,Math.min(gap(pos,k.handR),gap(pos,k.handL)));
        head=Math.min(head,gap(pos,k.head)); frames++;
        trace.push({u:a.t/a.ideal,local,legs:[p.pose.lA,p.pose.lB,p.pose.rA,p.pose.rB,p.pose.lS,p.pose.rS]});
      }
      if(a.released&&done<0)done=i;
      view?.({p,b,G,a,i,k});
      if(done>=0&&i-done>=Math.ceil(.17*hz))break;
    }
    return {a,hand,head,done,frames,trace};
  }
  if(typeof module==='object')module.exports={keys,play};else root.MovingReview={keys,play};
})(typeof window==='undefined'?globalThis:window);

if(typeof module==='object' && require.main===module){
  const assert=require('node:assert/strict'),PH=require('./replay-record.cjs').load(null,()=>.36,true);
  const {keys,play}=module.exports,{game:gm}=PH;
  const ids=new Set(),tracks=[],totals={frames:0,plays:0,hand:0,head:9};
  for(const key of keys)for(const v of ['drift','fade','stepback'])for(const alt of [0,1])for(const hz of [30,60,120]){
    const label=[key,v,alt,hz].join('/'),{a,done,hand,head,frames,trace}=play(PH,key,v,alt,hz);
    assert.equal(a?.v,v,label);
    assert(a.movingForm?.endsWith('-'+alt)&&a.released&&done>0,label+' '+a.movingForm);
    const m=gm.movingShots(gm.ARCH[key]).find(f=>f.id===a.movingForm);
    assert(m && m.name===a.meter.label && !a.shotVariant,label+' 动作和条');
    const t=a.meter.beats;
    assert(t.lift<t.jump&&t.jump===a.jT&&t.jump<a.ideal&&t.lift<t.set&&t.set<=t.push&&t.push<a.ideal,label+' 出手节奏');
    assert(Math.abs(a.meter.t0+a.meter.ideal*a.meter.span-a.ideal)<1e-6,label+' 最佳点');
    assert(hand<.15 && head>.16,label+' 触球 '+hand+' 头部 '+head);
    ids.add(a.movingForm);totals.frames+=frames;totals.plays++;
    totals.hand=Math.max(totals.hand,hand);totals.head=Math.min(totals.head,head);
    if(hz===120)tracks.push({name:m.name,path:Array.from({length:15},(_,i)=>{
      const u=.25+i*.05,f=trace.reduce((x,y)=>Math.abs(x.u-u)<Math.abs(y.u-u)?x:y);
      return [...f.local.map(x=>x*1.95/gm.ARCH[key].h),...f.legs];
    })});
  }
  assert.equal(ids.size,36);assert.equal(new Set(tracks.map(t=>t.name)).size,36);
  const significant=(a,b)=>a.path.some((f,i)=>{
    const g=b.path[i], dist=(lo,hi)=>Math.hypot(...f.slice(lo,hi).map((x,j)=>g[lo+j]-x));
    return dist(0,3)>.08 || dist(3,9)>.24;
  });
  for(const [i,a] of tracks.entries())for(const b of tracks.slice(0,i))assert(significant(a,b),a.name+' / '+b.name);
  assert(!gm.movingShots(gm.ARCH.shaq).some(m=>m.id.startsWith('stepback-')));
  console.log('PASS',ids.size,'种移动投篮，630 对不同',totals);
}
