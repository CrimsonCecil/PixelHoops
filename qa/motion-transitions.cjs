// node qa/motion-transitions.cjs [调参.json]。按帧核对可见双脚、手和球，浏览器可复用同一回合。
(function(root) {
  function check(ok, message) { if (!ok) throw Error(message); }
  const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  function trial(PH,stage,key,kind,hz=60,gap=5,sign=1,sample=null) {
    const gm=PH.game, dt=1/hz, {G,p,d,tick}=stage(PH,key,{angle:0,gap:5,dt});
    const b=G.ball, hook=kind==='hook'||kind==='drophook', stop=kind==='pullup', fake=kind==='fake';
    const x=hook ? -.55*sign : 0, y=hook ? PH.render.HOOP.y-2.8 : 4.35;
    Object.assign(p,{x,y,face:Math.PI/2,sk:{...p.sk,ready:false}});
    d.off=true;
    Object.assign(b,{x:x+(hook?0:.25),y:y+(hook?.23:.30),z:hook?1.35:.9});
    if (!hook) for(let i=0;i<Math.round(.45*hz);i++) tick(false,0,stop?{my:1,sprint:true}:{});
    const y0=p.y;
    Object.assign(d,{x:p.x,y:p.y+gap,off:gap>=5,stun:0,stance:true,opp:p,face:-Math.PI/2});
    const pos=()=>[b.x,b.y,b.z], floor=.06*(1+(p.h/1.95-1)*1.7)+.02;
    const r={key,kind,hz,gap,sign,slide:[0,0],lift:[0,0],ballStep:0,palm:0,guide:0,seam:0,head:10,replay:0};
    let last=PH.dishRig(p), prev=pos(), a, settled, shot;
    if(hook){
      p.post=true;
      gm._dbg.startShot(p,{...gm.t5.zeroInp(),a1:true},'a1',kind==='drophook'?kind:null);
      a=p.action;
    }
    for(let n=0;n<1.2*hz;n++){
      const old=p.action?.type;
      tick(false,0,{a1:fake?n<Math.round(.083*hz):!a||a.t+dt<a.ideal});
      if (!a) a=p.action;
      const k=PH.dishRig(p), now=pos(), main=a.hand===-1?'handL':'handR', other=main==='handL'?'handR':'handL';
      if (sample) sample({p,d,G,a,b,k,n});
      if (fake && old==='fake' && !p.action) settled=n;
      if (!fake && p.z>0 && !r.jump) r.jump=n+1;
      if (!fake && a.released) {r.release=n+1;shot=G.lastShot;break;}
      if (!fake && !r.jump) ['footL','footR'].forEach((side,i)=>{
        const v=k[side], u=last[side];
        if(v[2]<floor && u[2]<floor) r.slide[i]+=Math.hypot(v[0]-u[0],v[1]-u[1]);
        r.lift[i]=Math.max(r.lift[i],v[2]);
      });
      if (hook || stop && !r.jump || settled!=null) {
        const replay=PH.dishRig({...p,action:null,pose:{...p.pose}});
        for (const j of ['handL','handR','kneeL','kneeR','footL','footR']) r.replay=Math.max(r.replay,dist(k[j],replay[j]));
      }
      if (hook || settled!=null) {
        r.ballStep=Math.max(r.ballStep,dist(now,prev));
        if (!p.pose.hookGrip?.from) r.palm=Math.max(r.palm,dist(k[main],now));
        r.head=Math.min(r.head,dist(now,k.head));
        if (fake) {
          r.guide=Math.max(r.guide,dist(k[other],now));
          if(settled===n) r.seam=Math.max(dist(k.handL,last.handL),dist(k.handR,last.handR));
          if(n-settled>=.2*hz) break;
        } else {
          if(a.t/a.ideal>.7) r.guide=Math.max(r.guide,dist(k[other],now));
          if(a.t/a.ideal>.84 && !r.knee) r.knee=sign*(k.kneeR[2]-k.kneeL[2]);
        }
      }
      prev=now;last=k;
    }
    return Object.assign(r,{v:a?.v,style:a?.hookStyle,hand:a?.hand,travel:p.y-y0,settled:settled!=null&&p.gather&&p.hasBall,
      fga:G.stats[p.id].fga,contest:shot?.contest,made:shot?.made,prob:shot?.prob});
  }
  function chain(PH,stage,key,kind,hz,angle=0) {
    const post=kind==='post', {G,p,d,tick}=stage(PH,key,{dt:1/hz,gap:5,hand:1}), b=G.ball;
    Object.assign(p,{x:post?-.55:0,y:post?PH.render.HOOP.y-2.8:4.35,face:post?-Math.PI/2:Math.PI/2});
    p.sk.ready=false; d.off=true;
    Object.assign(b,{x:p.x+.25,y:p.y+.3,z:.9});
    for(let i=0;i<Math.round((post?.30:.45)*hz);i++)tick(false,0,{post});
    if(!post){
      for(let i=0;i<Math.round(.083*hz);i++)tick(false,0,{a1:true});
      for(let i=0;p.action&&i<hz;i++)tick(false);
      for(let i=0;i<Math.round(.2*hz);i++)tick(false);
    }
    let k=PH.dishRig(p), prev=[b.x,b.y,b.z],a;
    const r={key,kind,hz,angle,guide:0,palm:0,ballStep:0,replay:0,frames:0};
    for(let i=0;i<hz;i++){
      tick(!post&&!i,angle,{post,a1:post});
      a ||= p.action;
      if(!a) continue;
      if(p.action!==a||a.released) break;
      const t=PH.dishRig(p), now=[b.x,b.y,b.z], replay=PH.dishRig({...p,action:null,pose:{...p.pose}});
      r.v=a.v||a.mv; r.frames++;
      r.ballStep=Math.max(r.ballStep,dist(now,prev));
      for(const j of ['handL','handR']){
        r.replay=Math.max(r.replay,dist(t[j],replay[j]));
        if(post) r.guide=Math.max(r.guide,dist(t[j],k[j]));
        else r.palm=Math.max(r.palm,dist(t[j],now));
      }
      k=t; prev=now;
      if(post&&a.t>=.16) break;
    }
    r.dead=p.dribDead; r.held=p.hasBall;
    return r;
  }
  // 提前改传和收回假投都要从急停中间那一步继续，脚印不能在交接帧直接消失。
  function brakeExit(PH,play,full=false) {
    const reports=[];
    for(const hz of full?[30,60,120]:[60]) for(const key of ['harden','shaq','curry']){
      const run={key,hz,run:true}, {a}=play(PH,'stride',run);
      for(const dish of [true,false]){
        const at=hz===30?.075:.105;
        let last,delta,started=false;
        play(PH,'stride',{...run,dish,error:at-a.ideal},({p,k,G})=>{
          const feet=['L','R'].map(side=>k['foot'+side].map((v,i)=>v-k['hip'+side][i]));
          if(p.action?.type==='shot')started ||= !!p.pose.shotPlant;
          if(started && delta==null && p.action?.type===(dish?'airPass':'fake')) {
            delta=Math.max(...feet.map((v,i)=>dist(v,last[i])));
            check(G.stats[p.id].fga===0 && delta<.10,'急停改传或假投脚跳变 '+[key,hz,dish,delta]);
          }
          last=feet;
        });
        check(delta!=null,'未接到改传或假投 '+[key,hz,dish]);
        reports.push({key,hz,dish,delta});
      }
    }
    return reports;
  }
  function run(PH,stage,full=false) {
    const records=[];
    for(const hz of full?[30,60,120]:[60]){
      for(const key of ['curry','sga','harden','jokic','wemby','shaq']){
        records.push(trial(PH,stage,key,'fake',hz));
        if(key!=='shaq') records.push(trial(PH,stage,key,'pullup',hz));
      }
      for(const key of ['yao','kareem','shaq']) records.push(chain(PH,stage,key,'post',hz));
      for(const key of ['harden','yao','shaq']) for(const angle of [0,90,-90,180]) records.push(chain(PH,stage,key,'step',hz,angle));
      for(const [key,kind] of [['kareem','hook'],['shaq','hook'],['duncan','hook'],['yao','hook'],['jokic','drophook']]){
        for(const sign of [1,-1]){
          const free=trial(PH,stage,key,kind,hz,5,sign),guard=trial(PH,stage,key,kind,hz,1.05,sign);
          check(guard.contest>free.contest && guard.release===free.release && guard.style===free.style,'勾手同人换防 '+JSON.stringify([free,guard]));
          records.push(free,guard);
        }
      }
    }
    for(const q of records){
      const tag=JSON.stringify(q);
      check(q.replay<.001,'回放手脚不一致 '+tag);
      if(q.kind==='post'||q.kind==='step'){
        check(q.held&&q.frames>3&&q.ballStep*q.hz<18,'持球动作交接 '+tag);
        if(q.kind==='post') check(q.v==='hook'&&q.guide*q.hz<18,'背身进勾手 '+tag);
        else check(q.dead&&q.palm<=.135&&q.v===({'0':'uuForward','90':'uuRight','-90':'uuLeft','180':'uuBack'})[q.angle],'上下步合球 '+tag);
        continue;
      }
      if(q.kind==='fake') {
        check(q.settled && q.seam<.12 && q.palm<=.135 && q.guide<=.135 && !q.fga,'假投三威胁交接 '+tag);
        continue;
      }
      check(q.v===q.kind && q.release>q.jump && q.fga===1 && typeof q.made==='boolean','实际选招和出手 '+tag);
      if(q.kind==='pullup'){
        check(Math.max(...q.slide)<.12 && Math.min(...q.lift)>.10 && q.travel>0,'急停滑步 '+tag);
      } else {
        check(q.hand===q.sign && q.palm<=.135 && q.head>.205 && q.ballStep*q.hz<18 && q.guide>.3 && q.knee>0,'勾手贴球及提膝 '+tag);
      }
    }
    check(new Set(records.filter(r=>r.style).map(r=>r.style)).size===4,'勾手动作缺失');
    return records;
  }
  if(typeof module==='object'){
    module.exports={trial,chain,brakeExit,run};
    if(require.main===module){
      const PH=require('./replay-record.cjs').load(null,()=>.36,true);
      if(process.argv[2]) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8')));
      const rows=run(PH,require('./spin-footwork.cjs').stage,true);
      console.log(JSON.stringify({rows,exit:brakeExit(PH,require('./new-shots.cjs').play,true)}));
    }
  }else root.MotionTransitions={trial,chain,brakeExit,run};
})(typeof window==='object'? window:globalThis);
