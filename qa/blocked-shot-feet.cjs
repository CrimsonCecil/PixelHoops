// node qa/blocked-shot-feet.cjs
// 复现经理人实战另加 --match --lineup stars --profile <C1 参数 JSON>，同阵容第 22 组种子。
// 复核历史第 2 组种子，在上述命令后追加 --historical --root <eed318c 解出目录>。
'use strict';
const assert = require('node:assert/strict');
const {stage} = require('./spin-footwork.cjs');
const length = (a,b) => Math.hypot(...a.map((n,i)=>n-b[i]));
function feet(PH,p) {
  // 用投篮方向测脚跳距。受击后转肩会立刻改变 yaw，另检相对上身的前后差。
  const k=PH.dishRig(p), c=Math.cos(p.face), s=Math.sin(p.face);
  const local=([x,y,z])=>[(x-p.x)*c+(y-p.y)*s,(x-p.x)*s-(y-p.y)*c,z-p.z];
  const l=local(k.footL), r=local(k.footR);
  const f=p.face+(p.pose.yaw||0);
  const split=Math.abs((k.footR[0]-k.footL[0])*Math.cos(f)+(k.footR[1]-k.footL[1])*Math.sin(f));
  return {l,r,front:Math.abs(l[0]-r[0]),split,gap:length(l,r)};
}
const jump=(a,b)=>Math.max(length(a.l,b.l),length(a.r,b.r));
function matrix(PH) {
  const gm=PH.game, stats={trials:0,frames:0,entry:0,split:0};
  for(const key of ['klay','curry','durant','luka','wemby','iverson']) for(const hz of [30,60,120])
    for(const v of ['set','drift','pullup']) for(const at of [.07,.35,.53]) {
      const id=[key,hz,v,at].join('/'),{p,d,tick,G}=stage(PH,key,{gap:5,angle:0,dt:1/hz});
      p.y=PH.render.HOOP.y-5.6;
      if(v==='pullup') p.vy=p.speed=4.8;
      Object.assign(G.ball,{x:p.x+.3,y:p.y+.3,z:1});
      for(let j=0;j<hz && (!p.z || p.pose.shotPhase<at);j++) tick(false,0,{mx:v==='drift'?1:0,a1:true});
      assert(p.z>0 && p.action?.type==='shot' && p.action.v===v,id+' 未实际起跳');
      const before=feet(PH,p);
      // 用相同强度的二档反应隔离脚步交接。完整比赛的接触、盖帽判定和记账另用 --match 验证。
      gm.t5.looseBall({...G.ball},-4,1,1,p.id,'shot');
      gm.blkReact(d,p,'shot',2);
      assert(!p.action && p.stun===gm.K.br2St && !p.hasBall,id+' 封盖反应');
      for(let i=0;i<hz && p.z>0;i++) {
        tick(false);
        const q=feet(PH,p);
        if(!i) {
          const entry=jump(q,before);
          stats.entry=Math.max(stats.entry,entry);
          assert(entry<.095,id+' 切换首帧双脚跳位 '+entry);
        }
        if(p.z>0) {
          const replay=feet(PH,{...p,action:null,vz:undefined,blkR:null,pose:JSON.parse(JSON.stringify(p.pose))});
          assert(jump(q,replay)<1e-6,id+' 回放脚位不一致');
          assert(q.front<.16 && q.split<Math.max(.21,before.split+.08) && q.gap<.78,id+' 空中跨步 '+q.split);
          stats.frames++; stats.split=Math.max(stats.split,q.split);
        }
      }
      assert.equal(p.z,0,id+' 未正常落地');
      stats.trials++;
    }
  // 地面封盖、其他强度和攻筐反应不套用跳投空中脚步。二档跳投保留同一套肩臂、胸腰动画。
  const {p,d}=stage(PH,'klay',{gap:1,angle:0});
  for(const [tier,kind,z] of [[1,'shot',.5],[3,'shot',.5],[2,'shot',0],[2,'lay',.5]]) {
    p.z=z; gm.blkReact(d,p,kind,tier); assert(!p.blkR.airShot,kind+' 不应切换脚步');
  }
  p.z=.5; gm.blkReact(d,p,'shot',2);
  for(const e of [.02,.07,.13,.27]) {
    const draw=airShot=>{const T={}; PH.blkR.pose({...p,blkR:{...p.blkR,e,airShot,land:1}},T);return T;};
    const a=draw(true),b=draw(false);
    for(const k of PH.blkR.KEYS) if(!/^[lr][ABS]$/.test(k)) assert.equal(a[k],b[k],'封盖上身反馈 '+k);
  }
  console.log('PASS blocked-shot-feet',stats);
}
function match() {
  const {run}=require('./brain-variety.cjs'),{G}=PH.game;
  const sample=process.argv.includes('--historical') ? 2 : 22;
  let impact,land,front=0,ground=0;
  run(sample,f=>{
    const p=G.players.find(x=>x.arch.key==='klay');
    if(!p || p.blkR?.tier!==2) return;
    if(!impact && p.z>0 && p.anim==='shoot' && G.lastShot?.blocked && G.lastShot.who===p.id) {
      assert(p.blkR.airShot,'二档封盖未保留空中跳投脚步');
      impact=f;
    }
    if(!impact) return;
    const q=feet(PH,p);
    if(!land && p.z>0) front=Math.max(front,q.front);
    else {land??=f;ground=Math.max(ground,q.split);}
  });
  assert(impact && land>impact,'没有复现克莱跳投被二档封盖');
  assert(front<.21 && ground>.3,'踉跄必须发生在落地后 '+JSON.stringify({front,ground}));
  console.log('PASS stars', {sample,impact,land,front,ground});
}
if(require.main===module) {
  if(process.argv.includes('--match')) match();
  else matrix(require('./replay-record.cjs').load(null,()=>.36,true));
}
module.exports={matrix};
