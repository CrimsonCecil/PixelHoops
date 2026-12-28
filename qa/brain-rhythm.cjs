// node qa/brain-rhythm.cjs [--profile file]
'use strict';
const assert = require('node:assert/strict');
const {trial:drill}=require('./brain-handles.cjs');
const trial=o=>drill({big:'portis',...o});

// 同一处球场，领防向不同方向滑步。首招必须真向反侧移动，不能只看 AI 给出的文案。
const gaps=[], lateral=[], forward=[];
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
      const gap=b.f-a.f-a.duration;
      if(a.dx*b.dx<-.1)gaps.push(gap);
      if(a.dx*b.dx>.1)forward.push(gap);
    }
  }
}
assert(gaps.length && gaps.every(n=>n>=8),'反向换手必须先收住前一招，再看防守重心');
assert(forward.some(n=>n===0),'顺着原方向的连招仍能抢拍衔接');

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
  [{x:-4,y:3},'normal'],[{side:-3,baseline:4.7,pace:0,x:-1,y:-.3,depth:.45},'reverse']]){
  const r=paint(options);
  assert(r.acts[0]?.v===v && r.result==='layup','站位与速度改变后，真实终结动作应为 '+v);
}
// 保持反篮起点，领防沿纵向再后移 10、20 厘米，分别检验两人追跳和实际追帽。
// 临界站位允许真实触球后未能封盖。两人追同一球也只给最后拍到球的人记帽。
for(const y of [-.4,-.5]){
  const initial={side:-3,baseline:4.7,pace:0,x:-1,y,depth:.45};
  // 背对底线时先找球。保持原点位和速度，只朝弱侧转肩再测真实双追跳。
  const blind=paint(initial);
  assert(blind.saw>0 && blind.acts[0]?.v==='reverse' && blind.fga===1 && blind.result==='layup');
  assert(!PH.game.G.lastShot.blocked && PH.game.G.players[0].action?.released && PH.game.G.ball.state==='shot');
  assert.equal(PH.game.G.stats.reduce((n,q)=>n+(q.blk||0),0),0);
  const r=paint({...initial,shoulder:-Math.PI/3});
  assert.equal(r.saw,0);
  const {G}=PH.game;
  assert.equal(r.acts[0]?.v,'reverse');
  assert.equal(r.fga,1);
  const chasers=G.players.filter(p=>p.tm!==G.players[0].tm && p.action?.type==='block' &&
    p.action.targetId===0 && p.action.pursuit);
  assert.equal(chasers.length,2);
  assert.equal(G.lastShot?.who,0);
  const blocks=G.stats.reduce((n,q)=>n+(q.blk||0),0);
  if(y===-.4 && !G.lastShot.blocked){
    const shot=G.players[0].action;
    assert(r.result==='layup' && shot?.released && G.ball.state==='shot');
    assert(chasers.every(p=>shot.blockRolls?.[p.id]));
    assert.equal(blocks,0);
    continue;
  }
  const d=G.players[G.ball.lastTouch];
  assert(G.lastShot.blocked && chasers.includes(d) && d.action.bst==='chase');
  assert(G.stats[d.id].blk===1 && !G.stats[d.id].pf);
  assert.equal(blocks,1);
  assert(r.result==='loose' && G.ball.state==='loose');
}
// 同一沉退站位，特雷·杨有抛投手感，字母哥可走双脚跳步。比较真实收球、离手和记账。
const drop={x:0,y:1.88,vy:.8};
const runner=paint(drop,'trae'), strong=paint(drop,'giannis');
const set=paint({...drop,dead:true,depth:2.8,pace:0},'trae');
const {K}=PH.game;
for(const r of [runner,set]){
  assert.equal(r.acts[0]?.v,'floater');
  assert.equal(r.result,'layup');
  assert.equal(r.fga,1);
  assert(r.float.tk<=K.floMax*K.layK*K.floK && r.float.tk>=K.floMin,'实际抛投起跳点应在射程内');
}
assert(runner.float.style==='runner' && runner.float.travel>.2,'行进抛投有减速步');
assert(set.float.style==='setFloat' && set.float.travel===0 && !set.moves.length,'停球只可原地抛');
assert(strong.acts[0]?.v==='hop' && strong.acts[0].steps===2 && strong.result==='layup' && strong.fga===1);
// 左右各测一组。正面仍是同一沉退，只把身后的第二人从站住改成追回抛投离手点。
for(const side of [-1,1]){
  const chase={x:side*.8,y:-1.5,vx:0,vy:0};
  const free=paint({...drop,depth:3.15,chase},'trae');
  const chased=paint({...drop,depth:3.15,chase:{...chase,vx:-side*1.8,vy:5.4}},'trae');
  assert(free.float?.style==='runner' && free.fga===1 && free.result==='layup');
  // 投篮犯规且未进时，离手不计 FGA，须跟到同一次出手正式登记两罚。
  const {G} = PH.game;
  if (chased.result==='layup' && !chased.fga) {
    const shot=G.players[0].action;
    assert(shot?.released && shot.shootingFoul && !G.lastShot.made && G.lastShot.who===0);
    for (let i=0;i<120 && !G.ft;i++) PH.T3.tick(1/60,{});
    assert(G.ft?.id===0 && G.ft.total===2 && !G.ft.and && G.stats[0].fga===0 && G.stats[shot.foulDef].pf===1,
      '漏记投篮只允许是同一次未中被犯规、两次罚球已登记');
  }
  assert(!chased.float && ((chased.acts[0]?.v==='hop' && chased.result==='layup' && (chased.fga===1 || G.ft?.total===2)) ||
    (chased.result==='pass' && chased.caught)),'追防能赶到减速后的出手点，需换脚步或传给队友接稳');
}
// 同一条突破路线只改全队打法。站位已经形成，脚步仍须看眼前的防守和个人倾向。
for (const attack of ['auto','iso','pick','paint']) {
  for (const [arch,v] of [['trae','floater'],['curry','floater'],['giannis','hop']]) {
    const r=paint({...drop,attack,big:'portis'},arch);
    assert.equal(r.acts[0]?.v,v,arch+' '+attack);
    assert(r.result==='layup' && r.fga===1);
  }
}
const far=paint({...drop,dead:true,pace:0,depth:3.62},'trae');
assert(far.result==='shot' && !far.float && !far.moves.length,'停球不能借两步预算超远起抛');
for(const [defense,v] of [[{x:.12,y:1.75,vx:2.65,vy:.9},'euro'],[{x:.65,y:1.4},'spin'],[{y:-1.5},'normal']]){
  const r=paint(defense,'trae');
  assert.equal(r.acts[0]?.v,v);
  assert.equal(r.fga,1);
  // 封盖能在离手前生效，此时引擎记出手和盖帽，球落地成为活球。
  if (PH.game.G.stats[3].blk) {
    assert.equal(v,'spin');
    assert.equal(r.result,'loose');
    assert.equal(PH.game.G.ball.state,'loose');
  } else assert.equal(r.result,'layup');
}
console.log('经理人攻肩、节奏和上篮结算通过',{lateral,gaps});
