// node qa/motion-post-v2.cjs [--roster]。--report 只采样对照，亦可在基线加载此文件。
'use strict';
const assert = require('node:assert/strict');
const PH = require('./replay-record.cjs').load(null, () => .36, true);
const {game:gm} = PH, {G,t5:A} = gm;
const directions = (kind, side) => ({postspin:[side,0],postdrop:[side,1],postface:[0,-1],postshim:[0,0]})[kind];
function stage(arch='luka', hz=60, guard='gobert', gap=4, shade=0, gather=false) {
  gm.seed(17);
  gm.newGame({mode:'2p',arch0:arch,arch1:guard,fouls:false});
  gm.introEnd(); gm.giveBall();
  Object.assign(G, {time:30, chk:null, needClear:false});
  const [p,d] = G.players;
  for (const q of [p,d]) Object.assign(q, {x:q===p ? 0 : shade, y:9+(q===p ? 0 : gap), z:0,
    face:-Math.PI/2, stun:0, speed:0, vx:0, vy:0, gotT:28, gaUsed:!gather, gather, cd:0});
  const tick = (input={}) => gm.tick(1/hz, q => q===p ? {...A.zeroInp(), post:true, ...input} : A.zeroInp());
  for (let n=0; n<hz*.5; n++) tick();
  return {p,d,tick};
}
function roster() {
  const keys = Object.getOwnPropertyNames(gm.ARCH);
  let left = 0, tall = 0, short = 0;
  for (let i = 0; i < keys.length; i++) {
    if (i % 512 === 0) stage();
    const p = G.players[0] = A.makePlayer(0, keys[i], 'p1');
    Object.assign(p, { x:0, y:9, face:-Math.PI/2, gotT:28, gaUsed:true, post:true, hasBall:true });
    Object.assign(G.ball, { x:0, y:8.6, z:1, cT:0, state:'held', holder:p.id });
    Object.assign(G, { time:30, shotClock:20, phase:'live', needClear:false });
    const kind = ['postspin','postdrop','postface','postshim'][i % 4];
    const [dx,dy] = directions(kind, i % 8 < 4 ? -1 : 1);
    gm.tick(1/60, q => q===p ? {...A.zeroInp(), post:true, a3:true, dx, dy} : A.zeroInp());
    assert.equal(p.action?.kind, kind, keys[i]);
    assert(p.pose.postGrip && p.pose.laneW && Number.isFinite(p.pose.laneHip + G.ball.z), keys[i]);
    if (p.arch.lefty) left++;
    tall = Math.max(tall, p.h); short = Math.min(short || p.h, p.h);
  }
  console.log('PASS roster', keys.length, 'lefty',left, 'height', short, tall);
}
if (process.argv.includes('--roster')) roster();
const dist = (a,b) => Math.hypot(...a.map((x,i)=>x-b[i]));
const xy = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const max = (rows,fn) => Math.max(...rows.map(fn));
const min = (rows,fn) => Math.min(...rows.map(fn));
const report = process.argv.includes('--report');
const kinds = ['postspin','postdrop','postface','postshim','low','high'];
const metrics = {runs:0, frames:0, slip:0, ball:0, edge:0, gap:0, bone:0};
function snap(p) {
  const k = PH.dishRig(p), b = [G.ball.x,G.ball.y,G.ball.z];
  return {k,b, u:p.action?.t/p.action?.T || 0, pos:[p.x,p.y], f:p.face,
    twist:p.pose.laneTwist || 0, l:dist(k.handL,b), r:dist(k.handR,b)};
}
function trace(kind, arch='luka', side=1, hz=60, gap=4, shade=0, dead=false) {
  const {p,tick} = stage(arch,hz,'gobert',gap,shade,dead);
  const dir = directions(kind,side);
  const shot = () => {tick({a1:true}); tick({a1:true});};
  if (dead) p.dribDead = true;
  if (kind==='high') {
    shot();
    for (let i=0; i<hz*.4; i++) tick();
  }
  if (!dir) shot();
  const start = snap(p), active = [], end = [];
  let sounds = 0;
  gm.setAudioSink((kind,name) => { if(kind==='play' && name==='bounce') sounds++; });
  tick(dir ? {a3:true, dx:dir[0],dy:dir[1]} : {});
  const a = p.action;
  if (dir) assert.equal(a?.kind,kind);
  else assert(a?.postFake && a.fakeId.endsWith(kind==='high'?'High':'Shoulder'));
  while (p.action === a && active.length<hz) {
    const q = snap(p);
    if (!report) {
      assert(p.hasBall && p.z===0 && G.ball.state==='held' && G.phase==='live' && !G.shotN);
      const replay = PH.dishRig({...p, ...G.rec.at(-1).p[p.id], action:null, slide:null});
      for (const s of ['L','R']) {
        for (const n of ['foot','toe','hand']) assert(dist(q.k[n+s],replay[n+s])<1e-6, '录像手脚不依赖 action');
        const body = p.col.body, h = 1 + (body.height*p.h/body.baseHeight/1.95 - 1)*1.55;
        for (const [v,w,len] of [['hip','knee',.41*.95*body.legs],['knee','foot',.41*.95*body.legs],
          ['sh','el',.28*.94*body.arm],['el','hand',.26*.94*body.arm]]) {
          metrics.bone = Math.max(metrics.bone,Math.abs(dist(q.k[v+s],q.k[w+s])-h*len));
        }
      }
      const floor = .06*(1+(p.col.body.height*p.h/p.col.body.baseHeight/1.95-1)*1.55);
      assert(Math.abs(Math.min(q.k.footL[2],q.k.footR[2])-floor)<1e-6, '支撑脚着地');
      assert(dist(q.k.footL,q.k.footR)>.10, arch+' '+kind+' 双脚不重合');
      assert(q.b[2]>=.13-1e-6 && dist(q.k.head,q.b)>.22, '球不穿地或穿头');
      if (q.u>.81 || (q.u>.45 && (!dir || kind==='postshim' || kind==='postface'))) {
        const gap = kind==='postspin' ? (side>0?q.r:q.l) : Math.max(q.l,q.r);
        assert(gap<.185, arch+' '+kind+' 接回球 '+gap);
        metrics.gap = Math.max(metrics.gap,gap);
      }
    }
    active.push(q); tick();
  }
  gm.setAudioSink(null);
  for (let j=0; j<hz*.18; j++) {end.push(snap(p)); tick();}
  const all = [start, ...active, ...end], first = active[0], last = active.at(-1);
  const edge = Math.max(dist(start.b,first.b),dist(last.b,end[0].b));
  const ball = max(all.slice(1),(q,i)=>dist(q.b,all[i].b));
  const peak = max(active.filter(q=>q.u>.35 && q.u<.65),q=>q.b[2]);
  const pivot = a.postStep?.pivot>0 ? 'footR' : 'footL', other = pivot==='footR'?'footL':'footR';
  const time = {postspin:.18, postdrop:.33, postface:.42}[kind] || 1;
  const plant = active.filter(q=>q.u<time), slip = max(plant,q=>xy(q.k[pivot],start.k[pivot]));
  const travel = dist(start.pos,end[0].pos);
  if (report) return {kind, travel, edge, ball, peak, entry:dist(first.b,start.b), exit:dist(last.b,end[0].b),
    face:Math.abs(end[0].f-last.f), planted:Math.min(...['footL','footR'].map(s=>max(plant,q=>xy(q.k[s],start.k[s]))))};
  const label = [arch,kind,side,hz].join('/');
  assert(!p.pose.postGrip && !p.pose.laneW && !p.pose.laneTwist && !p.action && p.hasBall, label+' 收势');
  assert(plant.length>=2 && slip<.01,label+' 轴脚漂移 '+slip);
  assert(edge<.35 && ball<.35,label+' 单帧球心变化 '+edge+'/'+ball);
  assert(Math.abs(end[0].f-last.f)<.15,label+' 收势转角');
  if (kind==='high') assert(max(active,q=>xy(q.k[other],start.k[other]))<.01);
  else assert(max(plant,q=>q.k[other][2]-q.k[pivot][2])>.034,label+' 试探脚提起');
  if (kind==='postspin' || kind==='postdrop') {
    assert((end[0].pos[0]-start.pos[0])*side>.2 && end[0].pos[1]>start.pos[1]);
    assert((last.f-start.f)*side*(kind==='postspin'?1:-1)>1.5, label+' 前后转身方向');
    if (!dead) {
      const hits = active.filter(q=>Math.abs(q.b[2]-.13)<1e-6);
      assert.equal(hits.length,1,label+' 低拍次数');
      assert.equal(sounds,1,label+' 触地声');
      assert(hits[0].u<.4 && Math.min(hits[0].l,hits[0].r)>.25);
      const up = active.find(q=>q.k[pivot][2]-q.k[other][2]>.025);
      assert(up && active.some(q=>q.u<up.u && Math.min(q.l,q.r)>.22 && q.b[2]<.6), '先放球，再抬轴脚');
    } else assert(min(active,q=>q.b[2])>.45 && !sounds, label+' 停球后不新增低拍');
  } else if (kind==='postface') assert(end[0].pos[1]<start.pos[1]-.22);
  else {
    assert(travel<.01 && !sounds && p.post);
    if (kind==='postshim') assert(max(active,q=>q.twist)>.25 && min(active,q=>q.twist)<-.25);
  }
  metrics.runs++; metrics.frames+=active.length;
  for (const [key,v] of Object.entries({edge, ball, slip})) metrics[key]=Math.max(metrics[key],v);
  return {peak,travel,load:a.postStep.load,twist:active.find(q=>q.u>=.35).twist};
}
if (report) {
  console.table(kinds.map(k=>trace(k))); return;
}
for (const arch of ['curry','luka','harden','barkley','shaq','wemby','jokic','sga']) {
  for (const hz of [60,120]) {
    for (const side of [-1,1]) for (const kind of kinds.slice(0,3)) trace(kind,arch,side,hz);
    trace('postshim',arch,1,hz);
    const low = trace('low',arch,1,hz), high = trace('high',arch,1,hz);
    assert(high.peak-low.peak>.18, arch+' 高举与晃肩的举球差');
  }
}
for (const kind of ['postdrop','postspin']) trace(kind,'luka',1,60,4,0,true);
const left = trace('postshim','luka',1,60,.97,-.38), right = trace('postshim','luka',1,60,.97,.38);
assert(left.twist>.5 && right.twist<-.5 && left.load>trace('postshim').load);
assert(trace('postdrop','shaq').load>trace('postdrop','curry').load);
assert(metrics.bone<1e-6);
console.log('PASS', metrics);

// 近身顶背、身前和放空三组都走同一姿势入口。换持球手，护球臂也要换。
function pressure(key,gap) {
  const {p,tick} = stage(key,60,'gobert',gap);
  const tilt = [], guard = p.hand>0?'aLq':'aRq';
  for (let i=0; i<25; i++) {tick(); tilt.push(p.pose.tilt*p.hand);}
  return {peak:Math.max(...tilt), low:Math.min(...tilt), elbow:p.pose[guard]};
}
for (const key of ['luka','harden','shaq']) {
  const near = pressure(key,1), far = pressure(key,4), front = pressure(key,-1);
  assert(near.peak-near.low>.04 && near.elbow>far.elbow+.1);
  assert(Math.abs(far.peak)<.01 && Math.abs(front.peak)<.01);
}
// 只改变起招时的封肩方向。之后移走防守人，隔离碰撞对轨迹的影响。
function spin(side,shade) {
  const {p,tick,d} = stage('luka',60,'gobert',1.15,shade);
  tick({a3:true, dx:side});
  const a = p.action;
  assert.equal(a.kind,'postspin');
  d.x=6; d.y=13;
  while (a.t/a.T<.18) tick();
  const twist = p.pose.laneTwist * side;
  while (p.action===a) tick();
  return {twist, path:[a.T,p.x,p.y,p.stam]};
}
for (const side of [-1,1]) {
  const sealed = spin(side,.45*side), free = spin(side,-.45*side);
  assert(sealed.twist<-.25 && free.twist>.25);
  assert.deepEqual(sealed.path,free.path);
}
for (const mode of ['lost','stun','dead','shot','ordinary']) {
  const {p,tick} = stage();
  if (mode==='ordinary') {
    tick({post:false}); tick({post:false,a3:true,dx:1});
    assert(p.action?.type==='move' && !p.action.kind.startsWith('post'));
  } else {
    tick({a3:true,dx:1}); tick(); assert(p.pose.postGrip && p.pose.laneW);
    if (mode==='lost') { p.hasBall=false; Object.assign(G.ball,{state:'loose',holder:-1,noPick:1}); }
    if (mode==='stun') p.stun=.28;
    if (mode==='dead') G.ball.dead=true;
    tick({a1:mode==='shot'});
    if (mode==='shot') assert.equal(p.action?.type,'shot');
  }
  assert(!p.pose.postGrip && !p.pose.laneW && !p.pose.laneTwist, mode+' 约束清理');
}
console.log('PASS 贴防与空侧、左右封肩反晃、实扣体力与位移、失球/眩晕/死球/转投、面框反例');

// 换向从外圈稳定起算。摇杆只扫过一帧，尚未确认下一招，假投次数也不能清零。
for (const hz of [30,60,120]) {
  const {p,tick}=stage('luka',hz);
  p.postFakeCount=1;
  const stick=dx=>tick({rs:true,rsPad:true,a3:true,dx});
  stick(1);
  const first=p.rsGesture;
  assert(first?.post && first.move && p.postFakeCount===1);
  const wait=Math.ceil(gm.K.rsSettle*hz);
  for(let i=0;i<wait;i++){
    stick(-1);assert.equal(p.rsGesture,first);assert.equal(p.postFakeCount,1);
  }
  stick(-1);
  assert(p.rsGesture?.redirected && p.rsGesture!==first);
  assert.equal(p.postFakeCount,0);
}
console.log('PASS 背身假投次数在右杆换向确认时清零');

let feeds=0, cross=0, gather=0;
for (const arch of ['curry','luka','harden','shaq','wemby']) for (const hz of [60,120]) {
  for (const [dx,dy] of [[1,0],[-1,0],[.7,.7],[0,-1]]) {
    const {p,tick}=stage(arch,hz);
    let prev=snap(p), count=0;
    for (let frame=0; frame<hz; frame++) {
      tick({dx,dy,rs:true,rsPad:true,a3:true});
      const q=snap(p), a=p.action;
      if (a?.type==='shot') {
        assert(a.postOrigin && a.stride && !a.jumped);
        if (!count) cross=Math.max(cross,dist(prev.b,q.b));
        gather=Math.max(gather,dist(prev.b,q.b));
        assert(!p.pose.laneW && !p.pose.laneTwist, '跨步立即接管脚步');
        if (!p.pose.postGrip) break;
        assert(a.t<a.stride.T && !p.pose.shotSupport);
        if (count>hz*.05) assert(Math.min(q.l,q.r)<.23, arch+' 跨步接回');
        count++;
      }
      prev=q;
    }
    assert(count>0 && count<=Math.ceil(.145*hz) && !p.pose.postGrip);
    feeds++;
  }
}
assert(cross<.35 && gather<.35);
console.log('PASS 右摇杆长推接背身跨步', {feeds,cross,gather});
