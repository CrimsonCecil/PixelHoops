// 球权改变会换算手柄 X 的用途；原本用来扑球的这一下不能排入投篮缓存。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {}, addEventListener() {} });
ctx.window = ctx;
const pad = { index: 0, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({length: 16}, () => ({pressed: false, value: 0})) };
ctx.navigator = { getGamepads: () => [pad] };
for (const file of ['tune', 'ptype', 'render', 'input', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5', 'team3', 'team5']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file + '.js'), 'utf8'), ctx, { filename: file + '.js' });
}
const { game: gm, T3, T5, input } = ctx.PH, G = gm.G;
const rooms = fs.readFileSync(path.join(__dirname, '..', 'js/rooms.js'), 'utf8');
const clean = vm.runInContext(rooms.slice(rooms.indexOf('  function cleanInput('), rooms.indexOf('  function incoming(')) + '\ncleanInput;', ctx);
const dt = 1 / 60;
function setX(held) { pad.buttons[2].pressed = held; }
function fixture({ mode = '3V3', clear = false, sameTeam = false } = {}) {
  gm.seed(31); setX(false);
  if (mode === '1V1') gm.newGame({ mode: '2p', arch0: 'booker', arch1: 'rip', travel: true });
  else if (mode === '5V5') { T5.start({ home: 'PHX', away: 'LAL', human: 0, qlen: 180 }); }
  else T3.start({ slots: ['booker','jjj','bwallace','nash','rip','ad'].map((arch,i) => ({arch,role:i ? 'cpu' : 'human'})), local:0, target:21, replay:false, travel:true });
  const me = G.players[0], far = G.players[mode === '1V1' ? 1 : mode === '5V5' ? 5 : 3], y = mode === '5V5' ? 0 : clear ? 9.2 : 4.5;
  Object.assign(me.arch,{ hus2k:95, dcon2k:95, _bt:{} });
  me.r.badges = [...new Set([...me.r.badges, 'hustle'])];
  for (const q of G.players) {
    Object.assign(q,{ x: 4 - q.id * .2, y: 12 + q.id * .05, z:0, vx:0, vy:0, vz:0, speed:0, action:null, hasBall:false, stun:q === me ? 0 : 5, cd:0, prev:{a1:false,a2:false,a3:false}, ib:null });
  }
  Object.assign(me,{x:0,y,stam:100,opp:far,gather:false,gaUsed:false,dribDead:false,rsGesture:null});
  Object.assign(G,{phase:'live',off: mode === '1V1' && !sameTeam ? 1 : sameTeam ? 0 : 1, time:1,gclock:0,shotClock:20,needClear:false,replay:null});
  if (mode === '5V5') { Object.assign(T5.T,{phase:'live',off:G.off,time:1,sclock:20,gclock:180,trans:false}); T5.setCtl(me,'manual'); }
  Object.assign(G.fx,{hit:0,slow:0});
  Object.assign(G.ball,{state:'loose',holder:-1,x:2.4,y,z:.2,vx:0,vy:0,vz:0,noPick:0,wasShot:false,dead:false,shot:null,poke:null});
  const tick = () => {
    if (mode === '1V1') gm.tick(dt);
    else if (mode === '5V5') T5.tick(dt);
    else T3.tick(dt, { 0: clean(input.read3(me.hasBall, G.off === 0)) });
  };
  return {me,tick,clear};
}

function grab(opts) {
  const {me,tick,clear} = fixture(opts);
  pad.axes = [0,0,0,0]; pad.buttons[7].pressed = true;
  setX(true); tick();
  assert.equal(me.action?.type, 'dive', 'X starts a real dive on a loose ball');
  let caught = false;
  for (let i=0; i<50 && !caught; i++) { tick(); caught = me.hasBall; }
  assert(caught && me.action?.got, (opts.mode || '3V3') + ' dive secures the ball');
  // 模拟继续按到拿球后的几帧再松开；一直推摇杆带走球。
  pad.axes = [0, .8, 0, 0];
  const startY = me.y;
  for (let i=0; i<100; i++) {
    if (i===5) setX(false);
    tick();
    assert(!['shot','layup','dunk','fake'].includes(me.action?.type), 'holding/releasing the dive button cannot queue a shot or fake');
    assert(me.hasBall && G.phase === 'live', 'dive recovery is a legal new dribble; no travel');
  }
  assert(!me.dribDead && me.gaUsed && me.y < startY - 2, 'recovering player is moving and has used a legal dribble');
  if (clear) assert(!G.needClear, 'normal check-out rule still applies and can be satisfied');
  return {me,tick};
}

for (const opts of [
  {mode:'3V3'}, {mode:'3V3', sameTeam:true}, {mode:'3V3',clear:true}, {mode:'1V1'}, {mode:'5V5',sameTeam:true},
]) {
  const {me} = grab(opts);
  assert.equal(me.action, null);
}

// 把运球捅掉后仍可用 X 鱼跃；换攻翻转 5V5 坐标时，球也必须留在画出来的手边。
for (const mode of ['1V1','3V3','5V5']) {
  const {me,tick} = fixture({mode}); G.ball.handleDrop = true;
  pad.axes = [0,0,0,0]; setX(true); tick();
  const dive = me.action;
  assert.equal(dive?.type, 'dive');
  for (let i=0; i<70 && !me.hasBall; i++) tick();
  assert(dive.got && me.hasBall, mode + ' 地面掉球能被主动扑到');
  let previous = null;
  for (let i=0; i<90; i++) {
    const k = ctx.PH.dishRig(me), b = G.ball;
    assert(Math.min(...[k.handL,k.handR].map(h=>Math.hypot(h[0]-b.x,h[1]-b.y,h[2]-b.z))) <= ctx.PH.render.BALL_R + 1e-6, mode + ' 扑球与换攻收球保持触手');
    const now = [b.x,b.y,b.z];
    if (previous) assert(Math.hypot(...now.map((v,k)=>v-previous[k])) < 0.23, mode + ' 起身到合球没有跳帧');
    if (!b.scoop && !me.action) break;
    previous = now;
    tick();
  }
  assert(!G.ball.scoop && !me.action, '扑球起身后正常交回持球');
  setX(false);
}

{
  const {me,tick} = grab({mode:'3V3'});
  pad.buttons[7].pressed = false; pad.axes=[0,0,0,0];
  setX(true); tick();
  assert.equal(me.action?.type,'shot', 'a separate X press still starts a shot');
  setX(false); tick();
  assert.equal(me.action?.type,'fake', 'a deliberate tap still gathers the ball');
  assert(me.dribDead, 'the dribble was already used before the deliberate fake');
  pad.axes=[.35,0,0,0];
  for(let i=0;i<70;i++) tick();
  assert(me.hasBall && me.dribDead && me.gaT === 0, 'a slight stick deflection never starts a travel timer');
  const x = me.x;
  pad.axes=[.8,0,0,0];
  for(let i=0;i<20;i++) tick();
  assert(me.hasBall && me.gaT > 0 && Math.abs(me.x-x) < .001, 'brief push turns without walking');
  pad.axes=[.35,0,0,0]; tick(); assert.equal(me.gaT, 0);
  pad.axes=[.8,0,0,0];
  for(let i=0;i<45 && me.hasBall;i++) tick();
  assert(!me.hasBall && G.banner?.text === '走步', 'continuing to move after genuinely stopping a dribble is still a travel');
}
console.log('PASS: 1V1 / 3V3 / 5V5 dive recovery does not reuse X as a shot; a true stop-and-move still travels.');
