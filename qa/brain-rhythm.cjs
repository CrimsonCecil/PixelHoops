// node qa/brain-rhythm.cjs [--profile file]
'use strict';
const assert = require('node:assert/strict');
const {trial:drill}=require('./brain-handles.cjs');
const trial=o=>drill({big:'portis',...o});

// 同一处球场，领防向不同方向滑步。首招必须真向反侧移动，不能只看 AI 给出的文案。
const gaps=[], lateral=[];
for (const arch of ['ajay','holiday','harper']) {
  for (const vx of [2.2,-2.2]) {
    const r=trial({arch,vx,y:1.92,pace:3.4,depth:6.5});
    const m=r.moves[0], input=r.frames[m?.f];
    assert(input?.dir && input.dir[0]*vx<0 && m.dx*vx<-.55,'领防换侧，球员也应改变真实突破方向');
    assert(m.duration>3 && Math.abs(m.dx)>Math.abs(m.dy)*1.8,'需要实质性横移');
    if (m.h===m.s) {
      assert.equal(m.m,'hang','同手横拨应有挂球动作');
      assert.equal(m.z,m.h);
      assert(m.drag, '正面迎防且有前冲速度才做拖拽步');
      const ball=r.frames.slice(m.f+1,m.f+m.duration).map(t=>t.z);
      const low=ball.indexOf(Math.min(...ball));
      assert(ball[low]<.26 && Math.max(...ball.slice(low))>.56, '低拍要触地再回到外手');
      const speeds=r.frames.slice(m.f,m.f+m.duration).map(t=>t.v);
      const trough=speeds.indexOf(Math.min(...speeds));
      assert(speeds[trough]<speeds[0]*.8 && Math.max(...speeds.slice(trough))>5,'要先沉肩减速再蹬出');
    } else {
      assert.equal(m.m,'cross','反手横拨要实际走基础体前变向');
      assert.notEqual(m.z,m.h);
    }
    lateral.push(m.dx);
  }
  const free=trial({arch,y:-.85,pace:4,depth:5.1});
  assert.equal(free.moves.length,0,'过了领防不折返');
  assert(free.acts.some(a=>a.t==='layup'||a.t==='dunk'),'空路直接终结');
  for(const [x,y,vx,pace,depth] of [[0,1.58,2.5,3.8,6.8],[0,1.58,-2.5,3.8,6.8],
    [0,1.65,0,4,6.2],[.64,1.45,0,3.4,5.65],[-.64,1.45,0,3.4,5.65]]){
    const r=trial({arch,x,y,vx,pace,depth});
    assert(r.moves.length<=r.commands);
    for(let i=1;i<r.moves.length;i++){
      const a=r.moves[i-1], b=r.moves[i];
      assert(a.duration>0 && b.f>=a.f+a.duration,'必须按顺序完成实际动作');
      if(a.dx*b.dx<-.1)gaps.push(b.f-a.f-a.duration);
    }
  }
}
assert(gaps.some(n=>n===0) && gaps.some(n=>n>=5),'连续过人既能抢拍反向，也能收招重新观察');

// 基础动作也给侧翼和内线。速度已提起，才需要改变冲筐路线。
for(const arch of ['strus','kuminga','portis','robwilliams','shaq','porzingis']) {
  for(const vx of [-2.2,2.2]) {
    const r=trial({arch,vx,y:1.92,pace:3.4,depth:6.5});
    const m=r.moves[0];
    assert(m?.dx*vx<-.55, arch+' 遇到封堵应走空侧');
    assert(m.k==='cross'||m.drag, arch+' 先用基础动作让出一肩');
    if (['shaq','robwilliams','portis'].includes(arch)) assert.equal(r.moves.length,1,'低控球不模仿后卫反复连招');
  }
}
const paint=(options,arch='ginobili')=>trial({arch,depth:3.42,pace:4.8,...options});
for(const dir of [-1,1]){
  const slide={x:dir*.12,y:1.75,vx:dir*2.65,vy:.9};
  const drive=paint(slide),a=drive.acts[0];
  assert(a?.v==='euro' && a.steps===2 && drive.result==='layup','领防横移，欧洲步实际起手并离手');
  assert(a.sx[0]*dir>.25 && a.sx[1]*dir<-.2,'欧洲步应有相反的两脚落点');
  const flight=drive.frames.filter(t=>t.f>=a.f);
  assert(flight.some(t=>t.x*dir>.22)&&flight.some(t=>t.x*dir<-.16),'两次变向要落实到逐帧位置');
  const center=paint(slide,'robwilliams');
  assert(!center.acts.some(a=>a.v==='euro') && !center.moves.length,'低控球内线不使用后卫花活');
}
const help=paint({x:.12,y:1.75,vx:2.65,vy:.9,help:-.75});
assert(help.result==='pass' && help.to===2 && help.caught,'协防踩住第二步时，空侧队友必须接到球');
for(const [options,v] of [[{x:.65,y:1.4},'spin'],[{x:0,y:2.35,vy:.8},'floater'],
  [{x:-4,y:3},'normal'],[{side:-3,baseline:4.7,pace:0,x:-1,y:-.4,depth:.45},'reverse']]){
  const r=paint(options);
  assert(r.acts[0]?.v===v && r.result==='layup','站位与速度改变后，真实终结动作应为 '+v);
}
console.log('经理人攻肩、节奏和上篮结算通过',{lateral,gaps});
