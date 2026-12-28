// node qa/shot-balance.cjs [--profile file]，用实际脚踝相对身体朝向的投影测前后差、站距。
'use strict';
const {stage}=require('./spin-footwork.cjs');
const PH=require('./new-shots.cjs').loadVersion();
const profile=process.argv.indexOf('--profile');
if(profile>=0)PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[profile+1],'utf8')));
function measure(key,plant) {
  const {p,d,tick,G}=stage(PH,key,{train:plant!=='catch',dt:1/60,angle:0,gap:5});
  const speed=plant==='brake'?4:0, hand=p.arch.lefty?-1:1;
  Object.assign(p,{x:0,y:PH.render.HOOP.y-5.6,vy:speed,speed,hand,sk:{...p.sk,ready:false}});
  if(plant==='catch') Object.assign(p,{passCatchT:G.time-.12,passQuality:.92,catchDribbled:false});
  d.off=true;
  Object.assign(G.ball,{x:hand*.2,y:p.y+.3,z:1});
  PH.game._dbg.startShot(p,{...PH.game.t5.zeroInp(),a1:true},'a1',plant==='brake'?'pullup':'set');
  const a=p.action, samples=[];
  for(let n=0;n<72&&!a.released;n++){
    tick(false,0,{a1:a.t+1/60<a.ideal});
    const {footL:L,footR:R}=PH.dishRig(p), u=p.face+(p.pose.yaw||0);
    const x=R[0]-L[0], y=R[1]-L[1];
    samples.push({front:Math.abs(x*Math.cos(u)+y*Math.sin(u)),width:Math.abs(x*Math.sin(u)-y*Math.cos(u)),z:p.z});
  }
  if(!a.released||!samples.every(s=>Number.isFinite(s.front+s.width)))throw Error(key+' '+plant);
  return {key,plant:a.plant,front:Math.max(...samples.map(s=>s.front)),width:Math.max(...samples.map(s=>s.width)),release:samples.at(-1).front};
}
const rows=['set','brake','catch'].flatMap(plant=>['mccollum','rsheppard','randle','daniels','harden','sga','kyrie','shaq','curry','klay'].map(key=>measure(key,plant)));
for(const plant of new Set(rows.map(r=>r.plant))){
  const group=rows.filter(r=>r.plant===plant);
  if(group.length!==10||group.some(r=>r.width>.84||r.front>(plant==='set'?.2:.35)))throw Error(JSON.stringify(group));
  console.log(plant,group.length,Object.fromEntries(['front','width','release'].map(k=>[k,+Math.max(...group.map(r=>r[k])).toFixed(3)])));
}
