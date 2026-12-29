// node qa/brain-runner-read.cjs [--profile C1.json]
// 只布置开局，收球、离手、封盖和投篮犯规均由经理人引擎执行。
'use strict';
const assert=require('node:assert/strict');
const {trial}=require('./brain-handles.cjs');
const {game,T3}=PH, {G,K}=game;
const results=[];
function run(arch,depth,defense={}) {
  const r=trial({arch,big:'portis',depth,pace:4.8,x:0,y:2.2,vy:.8,...defense});
  const a=r.acts[0];
  results.push([arch,depth,r.first,a?.f,a?.v,a?.steps,r.float?.tk,r.result,r.fga]);
  return r;
}
for (const arch of ['trae','curry']) {
  // 两个起步点仅差 2 厘米，实际制动后落脚都在射程内。
  for(const depth of [4.24,4.26]) {
    const r=run(arch,depth), a=r.acts[0], shot=G.players[0].action;
    assert.equal(a?.f,0);
    assert.equal(a.v,'floater');
    assert.equal(a.steps,2);
    assert.equal(r.float.style,'runner');
    assert(r.float.tk>=K.floMin && r.float.tk<=K.floMax*K.layK*K.floK);
    assert(shot?.released && r.result==='layup' && G.lastShot.who===0 && G.lastShot.name==='抛投');
    if (!r.fga) {
      assert(shot.shootingFoul && !G.lastShot.made);
      for(let f=0;f<120 && !G.ft;f++) T3.tick(1/60,{});
      assert(G.ft?.id===0 && G.ft.total===2 && !G.ft.and && G.stats[shot.foulDef].pf===1 && G.stats[0].fga===0);
    } else assert.equal(r.fga,1);
  }
  // 横切的人仍在远处，两步落脚不会被截住。和贴身横切的欧洲步分开验证。
  for(const depth of [4.24,4.26]) {
    const r=run(arch,depth,{x:.9,y:3.2,vx:-2.65});
    assert.equal(r.first,'finish');
    assert.equal(r.acts[0]?.v,'floater');
    assert.equal(r.acts[0].steps,2);
    assert(r.float.tk>=K.floMin && r.float.tk<=K.floMax*K.layK*K.floK);
    assert(r.result==='layup' && r.fga===1 && G.lastShot.who===0 && G.lastShot.name==='抛投');
  }
  const far=run(arch,4.7);
  assert(!far.float && far.first!=='finish','制动后够不着，不能提前合球硬抛');
  const open=run(arch,4.63,{x:.9,y:-.3,vy:0,pace:6.45});
  assert.equal(open.acts[0]?.v,'normal','侧后守将已停步，应沿空道顺步');
  assert.equal(open.acts[0].steps,2);
  const cross=run(arch,3.42,{x:.12,y:1.75,vx:2.65,vy:.9});
  assert(cross.acts[0]?.v==='euro' && cross.fga===1,'正面横切保留欧洲步');
}
// 接球时已收住球、仍有朝筐速度，在第一拍复核实际默认滑行速度，不能用未赋值的速度推算离手点。
{
  const tick=T3.tick;
  let init=true;
  try {
    T3.tick=(dt,input)=>{
      if (init) {
        init=false;
        Object.assign(G.players[0],{gather:true,dribDead:false});
      }
      tick(dt,input);
    };
    const r=run('trae',2.98,{pace:3,y:2.05});
    assert(r.first==='finish' && r.acts[0]?.f===0 && r.acts[0].v==='floater');
    assert(r.float.style==='runner' && r.fga===1 && r.result==='layup');
    assert(Number.isFinite(r.float.tk) && r.float.tk<=K.floMax*K.layK*K.floK);
  } finally { T3.tick=tick; }
}
const drop={y:1.88};
for(const [arch,v] of [['trae','floater'],['curry','floater'],['giannis','hop']]) {
  const r=run(arch,3.42,drop);
  assert(r.acts[0]?.v===v && r.result==='layup' && r.fga===1,arch+' 应根据自己擅长的动作处理沉退');
}
const shoulder=run('trae',3.42,{x:.65,y:1.4,vy:0});
assert(shoulder.acts[0]?.v==='spin' && shoulder.fga===1,'封住一肩时转身');
console.log('抛投落脚、回追、横切与沉退对照通过',results);
