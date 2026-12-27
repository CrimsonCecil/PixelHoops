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
    return {trials:rows.length,frames:rows.reduce((s,r)=>s+r.frames,0),max:Math.max(...rows.map(r=>r.max)),min:Math.min(...rows.map(r=>r.min)),pickups,layups,guard,open,defended};
  }
  if(typeof module==='object')module.exports={run,trial};else root.MotionRelease={run,trial};
})(typeof window==='object'?window:globalThis);
if(typeof module==='object'&&require.main===module){
  const P=require('./replay-record.cjs').load(null,()=>.36,true);
  console.log(module.exports.run(P,require('./spin-footwork.cjs').stage));
}
