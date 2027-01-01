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
function twoStep(r) {
  const a=r.acts[0], shot=G.players[0].action;
  assert.equal(r.first,'finish');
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
for (const arch of ['trae','curry']) {
  // 两个起步点仅差 2 厘米，实际制动后落脚都在射程内。
  for(const depth of [4.24,4.26]) twoStep(run(arch,depth));
  // 守将在原地或缓慢退防时，制动留下的滑行空间要够出手，不能在同一拍自行否决。
  for(const vy of [0,.15,.3]) twoStep(run(arch,4.22,{pace:5.6,y:2.35,vy}));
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
  let init;
  try {
    T3.tick=(dt,input)=>{
      if (init) {
        init=false;
        Object.assign(G.players[0],{gather:true,dribDead:false});
      }
      tick(dt,input);
    };
    for(const arch of ['trae','curry']) for(const pace of [3,3.24,3.25,4.1]) {
      init=true;
      const r=run(arch,2.98,{pace,y:2.05});
      assert(r.first==='finish' && r.acts[0]?.f===0 && r.acts[0].v==='floater');
      assert.equal(r.acts[0].steps,1,'接球不能再借两步运球制动');
      assert(r.float.style==='runner' && r.fga===1 && r.result==='layup');
      assert(Number.isFinite(r.float.tk) && r.float.tk<=K.floMax*K.layK*K.floK);
      assert(G.players[0].action?.released && G.lastShot.who===0 && G.lastShot.name==='抛投');
    }
    // 横切者高速经过后已让开放球点，短步能抢先抛。贴身慢横切仍在出手线上，不在首拍起抛。
    for(const side of [-1,1]) {
      init=true;
      const open=run('trae',2.98,{pace:4.1,x:side*1.25,y:1.48,vx:-side*5.2,vy:0});
      assert(open.pick?.f===0 && open.pick.v==='floater' && open.acts[0].steps===1);
      assert(G.players[0].action?.released && open.fga===1 && G.lastShot.name==='抛投' && G.lastShot.contest<.6);
      const shot=G.players[0].action, foot=shot.wp[0];
      assert(foot.x*side>0 && shot.floatSpeed===0 && foot.T*4.1+1e-6>=Math.hypot(foot.x-foot.fx,foot.y-foot.fy),
        '高速横切的身后有空间，单步向空侧制动，不瞬移也不再朝筐滑行');
      assert(open.float.tk>=K.floMin && open.float.tk<=K.floMax*K.layK*K.floK);
      assert(G.lastShot.effectiveContest<.6 && G.players[0].x*side>G.players[3].x*side,
        '离手时仍错开横切者，按实际干扰复核');
      init=true;
      const closed=run('trae',2.98,{pace:4.1,x:side*.75,y:1.48,vx:-side*2.65,vy:0});
      assert.equal(closed.first,'move');
      assert(closed.acts[0]?.f>0 && closed.result==='layup' && G.players[0].action?.released);
    }
  } finally { T3.tick=tick; }
}
// 前方一步的守将快速往篮下收，两侧镜像。相同防线换终结人，保留转身攻筐。
for(const x of [-.45,.45]) {
  const retreat={pace:5.6,x,y:1.94,vy:3.4};
  for(const arch of ['trae','curry','kyrie']) twoStep(run(arch,4.24,retreat));
  const cross=run('trae',4.24,{...retreat,vx:-Math.sign(x)*3.4});
  // #645 的同一横切回合，两档的抛投射程不同。默认档允许继续运近，C1 直接绕开。
  const limit=K.floMax*K.layK*K.floK, a=cross.acts[0];
  assert(cross.result==='layup' && cross.fga===1 && G.players[0].action?.released && G.lastShot.who===0);
  if (Math.abs(limit-3.249)<1e-6) {
    assert.deepEqual([cross.first,a.f,a.v,a.steps],['move',3,'floater',1]);
    assert.equal(G.lastShot.name,'抛投');
    assert(cross.float.tk<=limit && G.lastShot.contest<.5);
  } else {
    assert.deepEqual([cross.first,a.f,a.v,a.steps],['finish',0,'euro',2]);
    assert.equal(G.lastShot.name,'欧洲步上篮');
    assert(a.sx[0]*x<0 && a.sx[1]*x>0);
  }
  const r=run('giannis',4.24,retreat);
  assert(r.acts[0]?.v==='spin' && r.result==='layup' && r.fga===1 && G.players[0].action?.released);
}
// 领防起初不足 1.82 米，向筐直退才让出两步制动所需的空间。核对左右和真实放球。
for(const side of [-1,1]) {
  const close={pace:5.52,x:side*.2,y:1.72,vy:3.35};
  for(const arch of ['hroberal01','harper']) {
    twoStep(run(arch,4.15,close));
    assert.equal(G.ball.state,'shot');
    // 离手时的预判仍可能被飞行中封盖改写，等球落定后核对出手、封盖、命中和比分。
    for(let k=0;k<100 && G.ball.state==='shot';k++) T3.tick(1/60,{});
    assert.notEqual(G.ball.state,'shot');
    const blocks=G.players.slice(3).reduce((n,q)=>n+G.stats[q.id].blk,0);
    const {fg,fga}=G.stats[0];
    assert.equal(fga,1);
    assert.equal(fg,Number(!!G.lastShot.made && !blocks));
    assert.equal(G.score[0],2+2*fg);
    results.at(-1).push(fg,blocks);
  }
  for(const [arch,def,v] of [
    ['giannis',close,'hop'],
    ['hroberal01',{...close,vy:0},'hop'],
    ['hroberal01',{...close,vx:side*3.1},'euro']
  ]) {
    const r=run(arch,4.15,def);
    assert.equal(r.acts[0]?.v,v);
    assert(r.result==='layup' && G.players[0].action?.released && G.ball.state==='shot');
  }
}
// 侧翼在 4.25 米外。跑向放球点时抢在补防前抛，留在原位仍然攻击空篮。
for(const side of [-1,1]) for(const arch of ['trae','curry']) {
  const wing={pace:7.58,x:side*4.36,y:3.54,vy:0};
  const open=run(arch,4.58,wing);
  assert.deepEqual([open.first,open.acts[0]?.v,open.acts[0]?.steps],['finish','normal',2]);
  assert(open.result==='layup' && open.fga===1 && G.players[0].action?.released);
  twoStep(run(arch,4.58,{...wing,vx:-side*6.09}));
  assert(G.lastShot.contest<.7);
}
// 弱侧距上篮路线较远。原地不动保留冲筐，提前向内回收时才让擅长跑抛的人制动。
// 同一防守下只换进攻人，检查真正的起跳点、离手和记账。
for(const side of [-1,1]) {
  const wing={pace:7.58,x:side*5.3,y:2.6,vy:0};
  const help={...wing,vx:-side*6.1,vy:.4};
  const open=run('trae',4.58,wing);
  assert(open.acts[0]?.v==='normal' && open.fga===1 && G.players[0].action?.released);
  const runner=run('trae',4.58,help);
  twoStep(runner);
  assert(G.lastShot.contest<.4);
  const lane=run('curry',4.58,help);
  assert(lane.acts[0]?.v==='normal' && lane.fga===1 && G.players[0].action?.released);
}
const drop={y:1.88};
for(const [arch,v] of [['trae','floater'],['curry','floater'],['giannis','hop']]) {
  const r=run(arch,3.42,drop);
  assert(r.acts[0]?.v===v && r.result==='layup' && r.fga===1,arch+' 应根据自己擅长的动作处理沉退');
}
const shoulder=run('trae',3.42,{x:.65,y:1.4,vy:0});
assert(shoulder.acts[0]?.v==='spin' && shoulder.fga===1,'封住一肩时转身');
// 经理人单打，模拟过挡后防守落在油漆区。检查同一条线上真实落脚、离手和落定。
for (const side of [-1,1]) {
  const deep={pace:6.3,x:side*.2,y:3.55,vy:.3};
  for(const arch of ['jerome','trae']) {
    const r=run(arch,5.4,deep),h=G.players[0],a=h.action;
    assert(r.pick.f<=2 && r.acts[0]?.v==='floater' && r.acts[0].steps===1);
    assert.equal(r.float.style,'runner');
    assert(a.floatSpeed>1 && a.tk>K.floMax*K.layK*K.floK && a.tk<=4.88);
    assert(a.released && G.ball.state==='shot' && game.distHoop(h)>3.65 && game.distHoop(h)<a.tk);
    const shot=G.lastShot;
    for(let n=0;n<100 && G.ball.state==='shot';n++)T3.tick(1/60,{});
    assert.notEqual(G.ball.state,'shot');
    assert.equal(G.stats[0].fga,1);
    assert.equal(G.score[0],2+2*G.stats[0].fg);
    assert.equal(G.stats[0].fg,Number(!!shot.made && !shot.blocked));
  }
  // 同位置换人，沉退不等于人人都应多运一步或放弃急停。
  const brake={...deep,x:side*.15};
  const g=run('giddey',4.95,brake);
  assert(g.acts[0]?.v==='floater' && G.ball.state==='shot' && G.lastShot.contest<.3);
  if (Math.abs(K.floMax*K.layK*K.floK-3.249)<1e-6) {
    assert.equal(g.acts[0].steps,2);
  } else {
    assert(g.acts[0].steps===1 && game.distHoop(G.players[0])>3.4);
    const h=run('haliburton',4.95,brake);
    assert(h.acts[0]?.v==='pullup' && G.ball.state==='shot' && G.lastShot.contest<.6);
  }
  for (const arch of ['jerome','trae','curry','nash','haliburton']) {
    const fast=run(arch,4.4,{...brake,y:2.7,vy:5});
    assert(fast.acts[0]?.v==='pullup' && G.ball.state==='shot',arch+' 快速退防留急停');
  }
  const shooter=run('curry',5.4,deep);
  assert.equal(shooter.acts[0]?.v,'stepback');
  assert.equal(shooter.result,'shot');
  const lane=run('jerome',5.4,{...deep,x:side*4.8});
  assert(lane.acts[0]?.v==='normal' && lane.result==='layup' && lane.fga===1);
  for(const change of [{vy:-4},{vx:4*side},{pace:0}]) {
    const r=run('jerome',5.4,{...deep,...change});
    assert(!r.float || r.float.tk<=K.floMax*K.layK*K.floK);
  }
  // 已有安全两步，不因跑抛倾向高就改成更远的一步。
  twoStep(run('jerome',4.62,{pace:6.66,x:side*.15,y:3.32,vy:.8}));
}
console.log('抛投落脚、回追、横切与沉退对照通过',results);
