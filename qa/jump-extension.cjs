// node qa/jump-extension.cjs [--profile C1.json]。用比赛绘制骨架核验急停与移动投，不凭姿势字段估算。
(function(root){
'use strict';
function run(PH,shots,moving) {
  const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  const ok=(test,reason)=>{if(!test)throw Error(reason)};
  function measure(p,k){
    const f=p.face+(p.pose.yaw||0),dx=k.footR[0]-k.footL[0],dy=k.footR[1]-k.footL[1];
    const knees=['L','R'].map(s=>{
      const a=k['hip'+s],b=k['knee'+s],c=k['foot'+s];
      const th=gap(a,b),sh=gap(b,c);
      return Math.acos(Math.min(1,(gap(a,c)**2-th*th-sh*sh)/(2*th*sh)))*180/Math.PI;
    });
    return {knees,front:dx*Math.cos(f)+dy*Math.sin(f),width:dx*Math.sin(f)-dy*Math.cos(f)};
  }
  const fixed=p=>PH.dishRig({...p,pose:{...p.pose,shotLegs:'keep'}});
  const summaries={quick:0,move:0,frames:0,peakKnee:0,peakSplit:0,moveKnee:0},forms=new Set();
  function check(p,k,label) {
    const base=fixed(p),again=PH.dishRig({...p,action:null});
    for(const field of ['head','pelvis','chest','handL','handR','elL','elR'])
      ok(gap(k[field],base[field])<1e-8,label+' 手、球或髋位变动 '+field);
    for(const f of ['footL','footR','kneeL','kneeR','toeL','toeR']){
      ok(gap(k[f],again[f])<1e-8,label+' 录像不一致 '+f);
      ok(k[f][2]>-.001,label+' 过地板 '+f);
      if(!p.z)ok(gap(k[f],base[f])<1e-8,label+' 不得移动地面支撑脚');
    }
    const m=measure(p,k);
    ok(m.width>0,label+' 交叉脚');
    summaries.frames++;
    return m;
  }
  for(const hz of [30,60,120])for(const key of ['kyrie','curry','jokic','harden','rsheppard','sga','shaq','klay']){
    const label=key+'/'+hz;
    let release;
    shots.play(PH,'stride',{key,hz,follow:.48},({p,k,a,done,n})=>{
      if(!a||p.anim!=='shoot')return;
      const m=check(p,k,label);
      if(done>=0&&done===n){
        release=m;forms.add(a.shotVariant);
        ok(['stride','bow'].includes(a.shotVariant),label+' 急停分支');
        ok(Math.max(...m.knees)<25 && Math.abs(m.front)<.19,label+' 离手屈膝或跨步 '+JSON.stringify(m));
        summaries.peakKnee=Math.max(summaries.peakKnee,...m.knees);
        summaries.peakSplit=Math.max(summaries.peakSplit,Math.abs(m.front));
      }
    });
    ok(release,label+' 未离手');summaries.quick++;
  }
  ok(forms.size===2,'应覆盖两种急停');
  for(const key of moving.keys)for(const kind of ['fade','stepback','drift'])for(const alt of [0,1]){
    const label=key+'/'+kind+'/'+alt;let found=false;
    moving.play(PH,key,kind,alt,60,({p,k,a})=>{
      if(p.anim!=='shoot')return;
      const m=check(p,k,label);
      if(a.released&&!found){
        found=true;
        ok(Math.max(...m.knees)<40,label+' 移动投屈膝 '+JSON.stringify(m));
        summaries.moveKnee=Math.max(summaries.moveKnee,...m.knees);
      }
    });
    ok(found,label+' 未离手');summaries.move++;
  }
  // 19:39 经理人存档，第 2838 帧。无 action、无 footShot，原脚前后差约 64 cm。
  let p;
  shots.play(PH,'stride',{key:'kyrie',hz:60},s=>{p=s.p});
  const legacy={...p,z:.797,sq:1.003,anim:'shoot',action:null,pose:{...p.pose,
    lA:-.358,lB:.731,lS:.073,rA:1.012,rB:1.368,rS:.102,bob:0,yaw:.025}};
  // 旧录像早于分段投篮系统，不能混入当前录赛的落地阶段。
  for(const k of Object.keys(legacy.pose))if(k.startsWith('shot') || k==='footShot')delete legacy.pose[k];
  const scene=(speed,drift)=>{
    const first={...legacy,vx:0,vy:speed,z:0,hasBall:true,pose:{}};
    const air={...legacy,vx:drift,vy:0,pose:{...legacy.pose,shotLine:{}}};
    const down={...air,pose:{...legacy.pose},z:.28};
    const tape={frames:[first,air,down].map(player=>({p:[player]}))};
    PH.TAPE.restoreShotLegs(tape);
    return [first,air,down];
  };
  const recovered=scene(6.21,0);
  ok(recovered.every(f=>f.pose.shotLegs==='brake'),'整段旧录像应采用同一脚步');
  for(const group of [scene(0,0),scene(6.21,1.1)])ok(group.every(f=>!f.pose.shotLegs),'不能把后仰、漂移当成急停');
  const prior=measure(legacy,PH.dishRig(legacy)),after=measure(legacy,PH.dishRig(recovered[1]));
  ok(prior.knees[1]>72&&Math.abs(prior.front)>.58,'旧回合不匹配');
  ok(Math.max(...after.knees)<22&&Math.abs(after.front)<.18,'旧回放未舒展');
  for(const anim of ['layup','fake','dunk','idle','post']){
    const control={...recovered[1],anim};
    ok(gap(PH.dishRig(control).footR,fixed(control).footR)<1e-8,'误改 '+anim);
  }
  return {summaries,prior,after};
}
if(typeof module!=='object'){root.JumpExtension={run};return}
module.exports={run};
if(require.main===module){
  const shots=require('./new-shots.cjs'),PH=shots.loadVersion(),i=process.argv.indexOf('--profile');
  if(i>=0)PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[i+1],'utf8')));
  console.log(run(PH,shots,require('./expand-moving.cjs')));
}
})(typeof window==='undefined'?globalThis:window);
