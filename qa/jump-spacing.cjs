// node qa/jump-spacing.cjs [--profile C1.json] [--all]
// 逐帧量最终骨架。肩会在蓄力、出手和受击时独立转动，不能用肩的朝向代替投篮方向。
(function(root) {
  'use strict';
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
  function measure(PH,p,k=PH.dishRig(p)) {
    const dx=k.footR[0]-k.footL[0],dy=k.footR[1]-k.footL[1];
    const gap=f=>Math.abs(dx*Math.cos(f)+dy*Math.sin(f));
    const h=PH.render.HOOP, aim=Math.atan2(h.y-p.y,h.x-p.x);
    const across=dx*Math.sin(p.face)-dy*Math.cos(p.face);
    return {forward:gap(p.face),rim:gap(aim),across};
  }
  function run(PH,stage,play,moving,all=false) {
    const {game:gm}=PH, {HOOP}=PH.render;
    const groups={};
    function track(label,group) {
      const line=groups[group]??={shots:0,frames:0,forward:0,rim:0,release:0,high:0};
      let frames=0,landed=false,released=false;
      const sample=({p,k,a})=>{
        if(!a||landed)return;
        if(!p.z){if(frames)landed=true;return;}
        const r=measure(PH,p,k);
        const report=()=>label+' '+JSON.stringify({...r,z:p.z,phase:p.pose.shotPhase});
        if(!(r.across>.04 && r.forward<.16 && r.rim<.18))throw Error('空中跨步或交叉 '+report());
        const replay=PH.dishRig({...p,action:null,vz:undefined,pose:{...p.pose}});
        for(const joint of ['footL','footR','toeL','toeR','kneeL','kneeR']){
          if(!(k[joint][2]>=0&&distance(k[joint],replay[joint])<1e-7))throw Error('穿地或录像脚位不一致 '+report());
        }
        if(a.released&&!released) {
          released=true;
          line.release=Math.max(line.release,r.rim);
        }
        if(p.z>.50)line.high=Math.max(line.high,r.rim);
        line.forward=Math.max(line.forward,r.forward);
        line.rim=Math.max(line.rim,r.rim);
        frames++;
      };
      function finish(a) {
        check(landed&&frames>4&&released&&a?.released,label+' 缺失起跳、出手或落地');
        line.shots++;line.frames+=frames;
      }
      return {sample,finish};
    }
    // 全员同位，固定来速、投篮方向和球位。快速急停走提膝和拉弓两条分支。
    const roster=all?Object.keys(gm.ARCH):['trejones','jwells','joshminott','randle','harden','lebron','curry','pgeorge','shaq','wemby'];
    for(const key of roster)for(const speed of [0,3.15,5.4]){
      check(gm.ARCH[key],'无效球员 '+key);
      const {p,d,G,tick}=stage(PH,key,{train:true,dt:1/30,angle:0,gap:5}), hand=p.arch.lefty?-1:1;
      Object.assign(p,{x:0,y:HOOP.y-5.8,vy:speed,speed,hand,sk:{...p.sk,ready:false}});
      d.off=true;
      Object.assign(G.ball,{x:hand*.2,y:p.y+.3,z:1});
      const type=speed?'pullup':'set';
      gm._dbg.startShot(p,{...gm.t5.zeroInp(),a1:true},'a1',type);
      const a=p.action, label=key+'/'+speed;
      check(a.v===type && !!a.shotVariant===(speed>=3.8),label+' 选招');
      const t=track(label,a.shotVariant||type);
      for(let n=0;n<65;n++){
        tick(false,0,{a1:!a.released&&a.t+1/30<a.ideal});
        t.sample({p,k:PH.dishRig(p),a});
        if(a.released&&!p.z)break;
      }
      t.finish(a);
    }
    // 真人从跑动、接传球和撤步起投。相同球员换防守，记录实际离手和干扰。
    for(const hz of [30,60,120]){
      for(const [key,kind] of [['trejones','stride'],['harden','stride'],['lebron','stride'],['curry','stride'],['klay','crown'],['harden','sweep']]){
        let open;
        for(const guard of [false,true]){
          const label=[key,kind,hz,guard].join('/'), t=track(label,kind==='stride'?'run':'catch');
          const {a}=play(PH,kind,{key,hz,guard,follow:.8},t.sample);
          t.finish(a);
          const {contest,made}=gm.G.lastShot;
          check(typeof made==='boolean'&&gm.G.stats[1].fga===1,label+' 投篮记账');
          if(!guard) open={contest,ideal:a.ideal,leg:a.shotVariant};
          else check(contest>open.contest && a.ideal===open.ideal && a.shotVariant===open.leg,label+' 防守与起跳');
        }
      }
      // 背身两脚后仰与刻意的单腿后仰分开验。转身时沿球员面朝的方向和篮筐方向都要量。
      for(const key of ['kobe','jokic','dirk','harden','wemby','durant'])for(const type of ['postfade','spinfade','postfade1']){
        const {p,d,G,tick}=stage(PH,key,{gap:5,dt:1/hz});
        Object.assign(p,{post:true,face:-Math.PI/2,y:HOOP.y-3.5});
        d.off=true;
        Object.assign(G.ball,{x:p.x+.2,y:p.y-.32,z:1});
        gm._dbg.startShot(p,{...gm.t5.zeroInp(),a1:true},'a1',type);
        const a=p.action, label=[key,type,hz].join('/'), single=type==='postfade1', t=single?null:track(label,type);
        let knee=0;
        for(let n=0;n<2*hz;n++){
          tick(false,0,{a1:!a.released&&a.t+1/hz<a.ideal});
          const k=PH.dishRig(p);
          if(single){
            check(!p.pose.postFadeFeet,label+' 单腿后仰误用双脚');
            if(p.z>0)knee=Math.max(knee,Math.abs(k.kneeL[2]-k.kneeR[2]));
          }else t.sample({p,k,a});
          if(a.released&&!p.z)break;
        }
        check(a.v===type && a.released && !p.z && gm.G.stats[0].fga===1,label+' 实际离手和落地');
        if(single)check(knee>.08,label+' 单腿提膝丢失');
        else t.finish(a);
      }
      for(const key of moving.keys)for(const kind of ['fade','drift','stepback'])for(const alt of [0,1]){
        const label=[key,kind,alt,hz].join('/'),t=track(label,kind);
        let p;
        const {a}=moving.play(PH,key,kind,alt,hz,s=>{p=s.p;t.sample(s)});
        check(a.v===kind && a.movingForm,label+' 移动投分支');
        for(let i=0;p.z&&i<hz;i++){
          PH.T3.tick(1/hz,{0:gm.t5.zeroInp()});
          t.sample({p,a,k:PH.dishRig(p)});
        }
        t.finish(a);
      }
    }
    // 经理人背身后仰。离地第八帧附近改传或受击，空中和落地后均不能突然换回原跨步。
    for(const type of ['postfade','spinfade'])for(const mode of ['normal','pass','block']){
      const {p,d,G,tick}=stage(PH,'jokic',{gap:5,dt:1/60});
      Object.assign(p,{post:true,face:-Math.PI/2,y:HOOP.y-3.5});
      const to=G.players[1], label=type+'/'+mode;
      Object.assign(to,{x:4.8,y:p.y-1});
      Object.assign(G.ball,{x:p.x+.2,y:p.y-.32,z:1});
      d.off=true;
      gm._dbg.startShot(p,{...gm.t5.zeroInp(),a1:true},'a1',type);
      const a=p.action;
      let first,land,prev,pass;
      for(let n=0;n<150;n++){
        const hit=n===first+8;
        if(hit&&mode==='block'){
          gm.t5.looseBall({...G.ball},-4,1,1,p.id,'shot');
          gm.blkReact(d,p,'shot',2);
        }
        tick(false,0,{a1:!a.released&&a.t+1/60<a.ideal,...(hit&&mode==='pass'?{pass:true,to}:{})});
        if(p.action?.type==='airPass')pass=p.action;
        if(p.z>0)first??=n;
        if(first==null)continue;
        const k=PH.dishRig(p), feet=[k.footL,k.footR].map(v=>v.map((x,j)=>x-[p.x,p.y,p.z][j]));
        if(!p.z)land??=n;
        if(p.z>0)check(measure(PH,p,k).forward<.16,label+' 空中跨步 '+n);
        if(prev&&(hit || n===first+9 || (land!=null&&n<=land+1)))
          check(Math.max(...feet.map((f,i)=>distance(f,prev[i])))<.11,label+' 脚位跳变 '+n);
        prev=feet;
        if(land!=null&&n>land+12)break;
      }
      check(land>first+8 && !p.pose.postFadeFeet && G.stats[0].fga===(mode==='normal'?1:0),label+' 落地或记账');
      if(mode==='pass')check(pass?.released,label+' 改传失败');
    }
    check(groups.stride&&groups.bow&&groups.pullup,'急停分支不完整');
    for(const name of ['stride','bow','pullup','run']) {
      check(groups[name].high<.09 && groups[name].release<.09,name+' 空中前后脚 '+JSON.stringify(groups[name]));
    }
    return groups;
  }
  if(typeof module!=='object'){root.JumpSpacing={run,measure};return}
  module.exports={run,measure};
  if(require.main===module){
    const shots=require('./new-shots.cjs'), PH=shots.loadVersion(),i=process.argv.indexOf('--profile');
    if(i>=0)PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[i+1],'utf8')));
    const groups=run(PH,require('./spin-footwork.cjs').stage,shots.play,require('./expand-moving.cjs'),process.argv.includes('--all'));
    console.log(JSON.stringify(groups,null,2));
  }
})(typeof window==='undefined'?globalThis:window);
