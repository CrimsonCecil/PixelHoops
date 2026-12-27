// 同一个弹出球换人、换防和镜像侧。实际步进选人、归属、摘板、落地与下一拍，测最终渲染骨架。
const assert = require('node:assert/strict');
const PH = require('./replay-record.cjs').load(null, () => 0.36);
const { game: gm, T3 } = PH, { G, t5: A } = gm;
const point = p => [p.x, p.y, p.z];
const dist = (a,b) => Math.hypot(...a.map((v,i) => v-b[i]));
const radius = PH.render.BALL_R;
const stats = { samples: 0, maxLandStep: 0, maxContactDelay: 0, maxPalmGap: 0 };
function board(hz, arch, side, near, expected, options = {}) {
  const dt = 1/hz;
  T3.stop();
  const slots = ['flagg','edgecombe','duren','herro','mpj',arch].map(arch => ({ arch, role: 'human' }));
  T3.start({ slots, local: 2, replay: false });
  Object.assign(G, { time: 50, phase: 'live', intro: null, chk: null, off: 0, needClear: false });
  G.players.forEach((q,i) => Object.assign(q, { x: -5+i*2, y: 3, z: 0, action: null, hasBall: false, gather: false }));
  gm.seed(42*7919);
  const inputs = G.players.map(() => A.zeroInp()), p = G.players[5], b = G.ball;
  const player = { x: 0, y: 9.6, z: 0.7, vz: 1, vx: 0, vy: 0, face: Math.PI/2, anim: 'block',
    action: { type: 'block', t: 0.26, rel: 1, reb: true, zmax: 0.78 } };
  Object.assign(p, player);
  const opp = G.players[2];
  if (near) Object.assign(opp, { x: -side*1.12, y: p.y, z: 0.4, vz: 1, vx: 0, vy: 0, face: 0, anim: 'block',
    action: { type: 'block', t: 0.25, rel: 1, reb: true, zmax: 0.7 } });
  const center = { x: p.x+side*(options.dx ?? 0.32), y: p.y+0.14, z: p.z+(options.height ?? 2.54) };
  A.looseBall(center, 0, 0, -1, opp.id);
  b.wasShot = true; b.noPick = 0.08;
  const lead = side < 0 ? 'L' : 'R', other = side < 0 ? 'R' : 'L';
  let got, previous, touched, single = false, landed = false, closed = false, stretch;
  const label = [hz,arch,side,near,expected].join(' ');
  for (let i=0; i*dt<0.62; i++) {
    // 克林根在抢断收脚时起跳争板，触球封盖保留了包括球心在内的接触姿势。
    if (options.contact && i===1) {
      assert(p.action?.reb && p.pose.board?.center?.every(Number.isFinite));
      const pos=PH.footTarget(p,lead);
      p.stealFoot={side:lead, start:pos.slice(), end:pos.slice(), pos, t:0, back:0, cancelled:true, returnDuration:.09};
      p.action.contactPose={...p.pose};
      p.action.hitT=p.action.t;
    }
    T3.tick(dt, inputs);
    if (options.contact && i===1) {
      assert(p.stealFoot && PH.footTarget(p,lead).every(Number.isFinite));
      assert(p.pose.board?.center?.every(Number.isFinite));
    }
    const k = PH.dishRig(p), ball = point(b), gap = s => dist(k['hand'+s], ball);
    const len = s => dist(k['hand'+s], k['el'+s]) + dist(k['el'+s], k['sh'+s]);
    stretch ??= len(lead);
    assert(Math.abs(len(lead)-stretch)<0.001 && Math.abs(len(other)-stretch)<0.001, label+' 不许拉长手臂');
    if (expected === 'miss') {
      assert(!p.hasBall && !p.boardGather);
      continue;
    }
    if (expected === 'tip') {
      if (p.action?.rbS === 'tip') {
        assert.equal(b.state,'loose');
        assert(!p.hasBall && !p.boardGather);
        assert.equal(G.stats[p.id].reb,0);
        return;
      }
      continue;
    }
    if (!p.hasBall && got == null) continue;
    if (got == null) {
      assert.equal(p.action?.rbS, expected, label);
      got = G.time;
    }
    assert.equal(b.holder, p.id);
    assert.equal(G.stats[p.id].dreb,1);
    assert(!opp.boardGather && !opp.hasBall);
    const u = G.time-got;
    if (previous) {
      assert(dist(previous,ball)<dt*14, label+' 收球轨迹不连续');
      if (!p.action && !landed) {
        const step = Math.abs(ball[2]-previous[2]);
        stats.maxLandStep = Math.max(stats.maxLandStep,step);
        assert(step < 0.09, label+' 落地球不能跳到胸前');
        landed = true;
      }
    }
    previous = ball;
    const nearest = Math.min(gap(lead),gap(other)), far = Math.max(gap(lead),gap(other));
    if (touched == null && nearest <= radius+0.002) {
      touched = u;
      stats.maxContactDelay = Math.max(stats.maxContactDelay,u);
    }
    if (touched != null) {
      stats.maxPalmGap = Math.max(stats.maxPalmGap,nearest);
      assert(nearest <= radius+0.002, label+' 已触球后不能再分离');
    }
    if (gap(lead)<=radius && gap(other)>radius+0.18) single = true;
    if (p.z>0.08 && far<=radius+0.002 && dist(k.handL,k.handR)>radius*1.65) closed = true;
    if (u>0.2 && p.z>0.08) {
      assert(far<=radius+0.002,label+' 双手夹住球');
      for (const hand of ['L','R']) {
        assert(Math.abs(dist(k['fg'+hand],ball)-radius)<0.01, label+' 手指贴球');
        assert((k['hand'+hand][0]-ball[0])*(hand==='L' ? -1 : 1)>0.08, label+' 双掌在球心两侧');
      }
      assert(ball[2]-p.z > p.h*0.65,label+' 空中收稳不能掉到腰部');
    }
  }
  if (expected === 'miss') {
    assert(!p.pose.board && !p.hasBall && G.stats[p.id].reb===0);
    return;
  }
  assert(landed && touched<=0.135 && closed, label+' 应在空中接稳并落地');
  if (expected === 'one') assert(single,label+' 侧高手必须先单手探摘');
  assert(!p.boardGather && p.gather);
  assert.equal(G.stats[p.id].reb,1);
  inputs[p.id].mx = 1;
  for (let i=0; i*dt<0.23; i++) T3.tick(dt,inputs);
  assert(!p.gather && !p.pose.board && !p.pose.passHands?.blockHold, label+' 起步后解除篮板手势');
  stats.samples++;
}
for (const hz of [30,60,120]) for (const side of [-1,1]) {
  board(hz,'giannis',side,false,'one');
  board(hz,'turner',side,false,'two');
  board(hz,'clingan',side,false,'two',{contact:true});
  board(hz,'giannis',side,true,'rip');
  board(hz,'hart',side,true,'chin');
  board(hz,'turner',side,false,'two',{dx:0.1,height:2.11*1.27});
  board(hz,'curry',side,true,'tip',{dx:0.22,height:2.2});
  board(hz,'giannis',side,false,'miss',{dx:2.4});
}
// 单挑由一次真实按键发起争板，不预置动作、球员跃起高度或接球时刻。
T3.stop();
for (const hz of [30,60,120]) {
  gm.newGame({ mode:'2p', arch0:'giannis', arch1:'gobert', target:999 }); gm.introEnd();
  Object.assign(G,{ time:10, phase:'live', off:1, needClear:false });
  const [p,opp] = G.players, b = G.ball;
  Object.assign(p,{ x:0,y:8,z:0,vz:0,vx:0,vy:0,speed:0,hasBall:false,stun:0,cd:0,action:null,face:Math.PI/2,stam:100 });
  Object.assign(opp,{ x:-4,y:5,z:0,hasBall:false,off:true,action:null });
  Object.assign(b,{ state:'loose',holder:-1,wasShot:true,dead:false,x:0.26,y:8.1,z:3.7,vx:0,vy:0,vz:0,noPick:0,lk:null });
  let rose = false, caught = false;
  for (let i=0; i<hz*0.95; i++) {
    gm.tick(1/hz, () => ({ ...A.zeroInp(), a1:i===0 }));
    if (p.action?.reb && !p.hasBall && p.z>0.2) rose = true;
    if (p.action?.rbS === 'one' && p.hasBall) {
      const k = PH.dishRig(p);
      if (Math.max(dist(k.handL,point(b)),dist(k.handR,point(b)))<=radius) caught = true;
    }
  }
  assert(rose && caught && p.hasBall && p.z===0 && !p.action && G.stats[p.id].dreb===1);
}
console.log('PASS 30/60/120 Hz 单挑按键与 3V3 左右侧单手、双手、强抢、护球、拨球、扑空与起步运球', stats);
