// 同一防守换人，同一球员换防守。用渲染骨架量双手，场景也可在浏览器里重跑。
(function(root) {
  function trial(PH,stage,key,kind,hz=120,gap=5,sample=null,seed=17) {
    const dt=1/hz, {G,p,d,tick}=stage(PH,key,{dt,gap,angle:0});
    const lay=kind==='lay'||kind==='floater', A=PH.game.t5, home=PH.render.HOOP;
    const y=home.y-(lay?3.35:5.6), moving=lay||kind==='pullup';
    Object.assign(p,{x:0,y,vx:0,vy:moving?4.8:0,speed:moving?4.8:0,sk:{...p.sk,ready:false},
      passCatchT:kind==='catch'?G.time-.12:null,passQuality:.92,catchDribbled:kind!=='catch',hand:p.arch.lefty?-1:1});
    Object.assign(d,{x:.18,y:y+gap,off:gap>=5});
    const b=G.ball, input={...A.zeroInp(),a1:true};
    Object.assign(b,{x:p.x+.2,y:p.y+.3,z:1});
    PH.game.seed(seed);
    if(lay) PH.game._dbg.startFinish(p,input,kind,'a1');
    else PH.game._dbg.startShot(p,input,'a1',kind==='catch'?'set':kind);
    const a=p.action;
    if(!a) throw Error(key+' failed start '+kind);
    const result={key,kind,style:a.touch||a.sty||a.load,plant:a.plant,side:a.lsv,ideal:a.ideal,frames:0,max:0,min:1,recovery:0};
    const dist=(u,v)=>Math.hypot(...u.map((x,i)=>x-v[i]));
    const hand=a.lefty?'L':'R', guide=a.lefty?'R':'L';
    let done=null;
    for(let n=0;n<2*hz;n++) {
      const hold=a.inSteps||a.t+dt<a.ideal;
      tick(false,0,{a1:hold});
      const k=PH.dishRig(p), c=[b.x,b.y,b.z], u=a.inSteps?-1:a.t/a.ideal;
      if(!a.released&&p.hasBall&&p.action===a) {
        if(!lay) {
          const v=PH.dishRig({...p,action:null,pose:{...p.pose}});
          for(const s of [hand,guide]){
            const r=dist(k['hand'+s],c);
            if(!p.pose.shotGather){result.max=Math.max(result.max,r);result.min=Math.min(result.min,r);}
            if(dist(v['hand'+s],k['hand'+s])>.001)throw Error('回放手位不一致');
          }
        }
        if(!p.pose.shotGather)result.frames++;
        if(!result.dip&&a.t>=a.jT*.78)result.dip={yaw:p.pose.yaw,width:dist(k.footR,k.footL),ball:b.z-p.z};
        if(!result.mid&&u>=.46)result.mid=[p.pose.yaw,p.pose.lean,p.pose.aRp,p.pose.rA,b.z-p.z];
        result.height=b.z;result.travel=p.y-y;
      }
      if(a.released&&done==null) done=n;
      if(done!=null&&n-done>=.13*hz && !result.recovery)result.recovery=k['hand'+hand][2]-k['hand'+guide][2];
      if(sample)sample({p,d,k,b,a,u,n,done,hz});
      if(done!=null&&n-done>.24*hz||p.action!==a)break;
    }
    result.made=G.lastShot?.made;result.prob=G.lastShot?.prob;result.contest=G.lastShot?.contest;
    result.released=done!=null;result.cv=a.cv;
    return result;
  }
  function pickup(PH,key,high) {
    const gm=PH.game,G=gm.G,dt=1/120;
    gm.newGame({mode:'2p',arch0:key,arch1:'gobert',target:9999});
    const [p,d]=G.players;
    Object.assign(G,{phase:'live',needClear:false,off:0});
    Object.assign(p,{x:0,y:7.4,face:Math.PI/2,hasBall:true,drib:0});
    d.off=true;
    Object.assign(G.ball,{state:'held',holder:0,dead:false,cT:0});
    const position=()=>[G.ball.x,G.ball.y,G.ball.z];
    for(let i=0;i<200;i++){
      gm.tick(dt,gm.t5.zeroInp);
      if(!high||i>=119&&G.ball.z>p.h*.43)break;
    }
    let prev=position(), start=prev[2],peak=0,first=0;
    for(let i=0;i<24;i++){
      gm.tick(dt,()=>({...gm.t5.zeroInp(),a1:true}));
      const next=position(), step=Math.hypot(...next.map((v,j)=>v-prev[j]));
      if(!i)first=step;
      peak=Math.max(peak,step);prev=next;
    }
    if((start>p.h*.41)!==high||p.action?.type!=='shot'||p.pose.shotGather||peak>.16||first>.03)
      throw Error(JSON.stringify({key,high,start,peak,first}));
    return {key,high,start,peak,first};
  }
  function miss(PH,stage,hz,long,deg=0,range=6.825) {
    const gm=PH.game,dt=1/hz,{G,p,d,tick}=stage(PH,'shaq',{dt,gap:6,angle:0}),b=G.ball;
    const H=PH.render.HOOP,ang=Math.PI*deg/180;
    gm.seed(11);d.off=true;
    Object.assign(p,{x:range*Math.sin(ang),y:H.y-range*Math.cos(ang),face:Math.PI/2+ang});
    Object.assign(b,{x:p.x+.2,y:p.y+.3,z:1});
    gm._dbg.startShot(p,{...gm.t5.zeroInp(),a1:true},'a1','set');
    const a=p.action;
    for(let i=0;i<hz*2&&!a.released;i++)tick(false,0,{a1:a.t+dt<a.ideal+(long ? .2 : -.2)});
    if(!a.released||!b.shot?.air||b.shot.made)throw Error('测试需要一次真实大偏差投篮');
    // 穿框也可能出现在打板后已经变成散球的几帧。一直追到篮筐下方。
    for(let i=0;i<hz*2;i++){
      const prev=[b.x,b.y,b.z],vel=[b.vx,b.vy,b.vz],inFlight=b.state==='shot';
      tick(false);
      if(inFlight&&b.state==='loose'){
        const board=!!G.fx.board;
        if(!b.wasShot||G.fx.rim>0||(deg===0&&board!==long)||b.vx!==vel[0]||
           b.vy!==vel[1]*(board ? -.6 : 1)||Math.abs(b.vz-vel[2]+12.5*dt)>1e-6)
          throw Error('真实碰板才能反弹，三不沾应继续下落 '+hz+' '+long);
      }
      const end=[b.x,b.y,b.z];
      for(let j=1;j<=16;j++){
        const [x,y,z]=prev.map((n,k)=>n+(end[k]-n)*j/16);
        const r=Math.hypot(x-H.x,y-H.y);
        if(Math.hypot(r-.23,z-H.z)<PH.render.BALL_R||Math.abs(z-H.z)<.016&&r<.23)
          throw Error('偏投不应穿过框沿或落入网内 '+JSON.stringify({hz,long,deg,range,r,z}));
      }
      if(b.state==='loose'&&b.z<2.8)return;
    }
    throw Error('偏投没有落到篮筐下方');
  }
  function run(PH,stage) {
    const check=(x,msg)=>{if(!x)throw Error(msg)}, rows=[];
    for(const hz of [30,60,120])for(const key of ['curry','durant','shaq','brunson','jokic','wemby','kyrie','harden','sga','yao','klay','tatum','giannis']) {
      for(const kind of ['set','catch','pullup']) {
        const row=trial(PH,stage,key,kind,hz);
        check(row.released&&row.frames>=4&&Number.isFinite(row.prob),JSON.stringify(row));
        check(row.max<PH.render.BALL_R+.001&&row.min>.113&&row.recovery>.09,JSON.stringify(row));
        check(row.plant===(kind==='pullup'?'brake':kind),JSON.stringify(row));
        rows.push(row);
      }
    }
    const get=(key,kind)=>rows.find(r=>r.key===key&&r.kind===kind);
    check(get('curry','set').dip.width+.09<get('shaq','set').dip.width,'宽架与窄架落脚');
    check(get('sga','pullup').dip.yaw>get('sga','set').dip.yaw+.04,'持球急停髋肩不同步');
    const open=get('curry','set'),guard=trial(PH,stage,'curry','set',30,.9);
    check(guard.contest>open.contest&&guard.ideal===open.ideal,'贴防不改出手时钟');
    const layups=['kyrie','durant','lebron','curry','klay'].map(k=>trial(PH,stage,k,'lay'));
    check(new Set(layups.map(x=>x.style)).size===5&&layups.every(x=>x.released&&x.mid&&x.travel>0),JSON.stringify(layups));
    const [wrap,extend,tuck,lift,stride]=layups.map(x=>x.mid);
    check(wrap[0]>stride[0]+.25 && wrap[3]>stride[3]+.15,'绕臂应转肩并提膝');
    check(extend[4]>wrap[4]+.35 && extend[2]>stride[2]+.15,'长臂球位与伸手');
    check(tuck[1]>lift[1]+.2 && lift[2]>tuck[2]+.75,'抱球压身和高举分开');
    const defended=trial(PH,stage,'kyrie','lay',120,1.8);
    check(defended.style!=='wrap'&&defended.released,JSON.stringify(defended));
    const pickups=['curry','yao','zion','harden','durant'].flatMap(k=>[pickup(PH,k,false),pickup(PH,k,true)]);
    for(const hz of [30,60,120])for(const long of [false,true])for(const deg of [0,-30,90])miss(PH,stage,hz,long,deg);
    return {trials:rows.length,frames:rows.reduce((s,r)=>s+r.frames,0),max:Math.max(...rows.map(r=>r.max)),min:Math.min(...rows.map(r=>r.min)),pickups,layups,guard,open,defended};
  }
  if(typeof module==='object')module.exports={run,trial,miss};else root.MotionRelease={run,trial};
})(typeof window==='object'?window:globalThis);
if(typeof module==='object'&&require.main===module){
  const P=require('./replay-record.cjs').load(null,()=>.36,true);
  const {stage}=require('./spin-footwork.cjs');
  console.log(module.exports.run(P,stage));
  if(process.argv.includes('--angles')){
    for(const hz of [30,60,120])for(const long of [false,true])for(let deg=-90;deg<=90;deg+=15)
      for(const range of [2.4,4.75,6.825])module.exports.miss(P,stage,hz,long,deg,range);
    console.log('PASS 234 次偏投轨迹');
  }
}
