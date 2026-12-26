// 走真实传球飞行、头部朝向、手臂、散球与确权流程，不直接调用 claimPass。
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const c = vm.createContext({ setTimeout() {}, clearTimeout() {}, Math: Object.create(Math) });
c.window = c;
c.Math.random = () => 0.42;
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3']) {
  let src = fs.readFileSync(__dirname + '/../js/' + name + '.js', 'utf8');
  if (name === 'team3') src = src.replace('PH.T3 = {', 'PH.T3 = { passStep, passContact, send,');
  vm.runInContext(src, c, { filename: name });
}
const { PH } = c, { game, T3 } = PH, { G, t5:A } = game, T = T3.T;
const sounds = [], rand = A.rnd;
PH.audio = { play: (k,l) => sounds.push([k,l]), vo() {} };
const slots = ['flagg','jbrown','duren','trae','zion','bwallace'].map(arch => ({arch,role:'cpu'}));
function setup(id = 1, face = 0, offset = 0) {
  T3.stop(); game.seed(41); A.rnd = rand;
  T3.start({slots,local:0,clock:24,replay:false});
  A.checkStep(2);
  const d = G.players[id], [from,to] = G.players.filter(q => q.tm !== d.tm), b = G.ball;
  Object.assign(G, {phase:'live',time:20,off:from.tm,shotClock:12,chk:null,intro:null,needClear:false});
  for (const p of G.players) Object.assign(p,{x:6,y:2+p.id*.5,vx:0,vy:0,z:0,vz:0,face:0,stun:0,
    hasBall:false,gather:false,action:null,off:false,noGrabT:0});
  Object.assign(d,{x:0,y:7+offset,face});
  Object.assign(from,{x:-3,y:7,face:0,hasBall:true,gather:true});
  Object.assign(to,{x:3,y:7,face:Math.PI});
  Object.assign(b,{state:'held',holder:from.id,x:from.x,y:7,z:1.2,dead:false,wasShot:false});
  assert(T3.send(from,to,'chest'));
  sounds.length=0;
  return {from,to,d,b,P:T.pass};
}
function fly(id, face, offset, dt=1/60, roll=0, distracted=false) {
  const q=setup(id,face,offset);
  if (distracted) q.d.ai.dm={lapse:0.4};
  A.rnd=()=>roll;
  for(let i=0; i<200 && T.pass; i++) {G.time+=dt; T3.passStep(dt);}
  A.rnd=rand;
  return q;
}
function loose({from,d,b}) {
  assert.equal(b.state,'loose'); assert(b.passTip && !b.handleDrop && !b.wasShot);
  assert.equal(b.holder,-1); assert(!G.players.some(p=>p.hasBall));
  assert.equal(b.lastTouch,d.id); assert.equal(G.off,from.tm);
  assert.equal(T.pass,null); assert.equal(T.missedPass,from);
  assert(G.stats.every(s=>!s.stl && !s.tov)); assert(b.noPick>0);
  assert.equal(sounds.filter(([k])=>k==='poke').length,1);
  assert(!sounds.some(([k])=>k.startsWith('intercept')) && !G.fx.slow && !G.fx.hit);
}
for(const dt of [1/30,1/60,1/120]) {
  for(const id of [1,4]) {
    const q=fly(id,Math.PI,0,dt);
    assert.equal(q.b.holder,id); assert.equal(G.stats[id].stl,1); assert.equal(G.stats[q.from.id].tov,1);
    const k=PH.rig(q.d), gap=h=>Math.hypot(h[0]-q.b.x,h[1]-q.b.y,h[2]-q.b.z);
    assert(Math.min(gap(k.handL),gap(k.handR))<=PH.render.BALL_R);
    loose(fly(id,0,0,dt));
    loose(fly(id,Math.PI,0,dt,0,true));
    const side=fly(id,0,0.65,dt);
    assert.equal(side.b.holder,side.to.id); assert(G.stats.every(s=>!s.stl && !s.tov));
    const miss=fly(id,Math.PI*.75,0,dt,1);
    assert(miss.P.tried?.has(id)); assert.equal(miss.b.holder,miss.to.id,'正面漏过不在背面再判撞身');
  }
}
// 同站位、球高、初速和方向，只换球员。还原精确的胸口高度，避免斜碰。
function strike(id, speed, high=false) {
  const q=setup(id), {b,d,P}=q, z=high?3.2:PH.rig(d).chest[2], dt=1/30;
  const old={x:-.43,y:7,z};
  Object.assign(b,{x:old.x+speed*dt,y:7,z,vx:speed,vy:0,vz:0});
  T3.passContact(P,old,dt,true);
  if(high){assert.equal(b.state,'pass');return;}
  loose(q);assert(b.vx<0);return -b.vx;
}
const small=strike(3,15), big=strike(4,15);
assert(big>small && big>strike(4,10)); strike(4,15,true);
console.log('正撞反向速度 m/s', small.toFixed(2), big.toFixed(2));
// 17:03 布朗截传前一帧，按原球速外推 100ms。另测原地朝向不变，仅向球路靠拢 53cm。
for(const shift of [0,-.53]) {
  const q=setup(1), {P,b,d}=q, dt=1/60;
  Object.assign(d,{x:-2.378,y:7.482+shift,face:3.895});
  Object.assign(b,{x:-1.531,y:7.463,z:1.451,vx:-10.652,vy:-6.595,vz:-.54});
  A.rnd=()=>0;
  for(let i=0;i<6 && T.pass;i++) {
    const old={x:b.x,y:b.y,z:b.z};
    b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;b.vz-=9.8*dt;
    T3.passContact(P,old,dt,true);
  }
  if(shift)loose(q);else assert.equal(b.state,'pass');
}
for(const outcome of ['offense','defense','oob','clock']) {
  const q=fly(1,0,0), {from,to,d,b}=q;
  loose(q);
  if(outcome==='oob')Object.assign(b,{x:8,y:7,z:.15,vx:0,vy:0,vz:0});
  if(outcome==='clock')G.shotClock=.001;
  if(['offense','defense'].includes(outcome)) {
    const winner=outcome==='offense'?to:d;
    // 保留身体碰撞后的松球状态，让真实的追球、伸手和手掌碰球流程决定收球帧。
    Object.assign(b,{x:-1,y:7,z:.2,vx:0,vy:0,vz:0});
    Object.assign(winner,{x:-1.45,y:7,face:0});
    if(winner!==d)d.x=4;
    for(let i=0;i<120 && b.state==='loose';i++){
      T3.tick(1/60,{});
      if(i<12)assert.equal(b.holder,-1);
    }
    assert.equal(b.holder,winner.id);assert(!b.passTip);assert(b.scoop);
    assert.equal(G.off,winner.tm);
    assert(outcome==='offense'?G.shotClock<12:G.shotClock>23);
  } else {
    T3.tick(1/60,{});
    assert.equal(G.phase,'check');
    assert.equal(G.off,outcome==='clock'?d.tm:from.tm);
  }
  assert.equal(G.stats[from.id].tov,Number(outcome==='defense'||outcome==='clock'));
  assert.equal(G.stats[d.id].tov,0);assert(G.stats.every(s=>s.stl===0));
}
console.log('PASS 3V3 迎面、背身、分心、擦过、体格、30/60/120Hz、实录站位、双方争球、出界与超时');
