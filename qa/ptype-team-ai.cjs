// node qa/ptype-team-ai.cjs
// 补充 ptype-modes。比较真实站位中的无球选择、拆开方向、5V5 战术角色和第一拍移动。
'use strict';
const assert = require('node:assert/strict');
require('./brain-teamwork.cjs');
// team5 加载时保存 Math.random 的引用，给它单独可重置的序列。
let dice = 15;
const saved = Math.random;
Math.random = () => ((dice = Math.imul(1664525, dice) + 1013904223) >>> 0) / 2 ** 32;
try { require('../js/team5.js'); } finally { Math.random = saved; }
PH.input = { read5: () => ({}), endTick() {} };
const { game, T3, T5, manager } = PH, { G, t5: A } = game, dt = 1 / 60;

function live(spots, slot) {
  Object.assign(G, { phase:'live', off:0, time:30, shotClock:19, gclock:155, chk:null, intro:null, needClear:false });
  for (const [i, p] of G.players.entries()) {
    const [x, y] = spots[i];
    Object.assign(p, { x, y, face:Math.atan2(A.HOOP.y - y, -x), vx:0, vy:0, vz:0, z:0, speed:0,
      off:false, hasBall:false, action:null, stun:0, cd:0, prev:A.zeroInp(), m3:null });
  }
  const h = G.players[slot];
  Object.assign(G.ball, { state:'loose', holder:-1, x:h.x, y:h.y, z:1, dead:false, wasShot:false });
  A.pickup(h);
  G.needClear = false;
  return h;
}

function start3(key, brain, attack = 'auto') {
  T3.stop();
  manager.cancel();
  game.seed(17);
  assert(manager.plan({ core:-1, attack, defense:'auto' }));
  const { config, bench } = manager.begin();
  const slots = ['haliburton','hart',key,'kgeorge','jjj','zubac'].map(arch => ({ arch, role:'cpu' }));
  T3.start({ ...config, clock:24, replay:false, brain, slots }, bench);
  assert.equal(!!T3.T.brain, brain);
  A.checkStep(2);
  const h = live([[.5,5.1],[-5.7,7.5],[3.5,6.5],[-.5,6],[-4.5,8.2],[6.5,12]], 0);
  Object.assign(T3.T, { acquired:30, nextPass:30.9, nextPick:31.1 });
  game.seed(17);
  return { t:T3.T, h, p:G.players[2] };
}

// 对照组只隔离 AI 读取的主打法标签。引擎、球员属性、徽章、教练和站位完全相同。
function offBall3(key, brain, control) {
  const original = game.ptOf;
  try {
    if (control) game.ptOf = p => p?.arch?.key === key ? '' : original(p);
    const { p, t } = start3(key, brain);
    const { x, y } = p;
    T3.tick(dt, {});
    const choice = t.brain?.last?.[p.id];
    const route = choice?.route || choice?.kind || p.m3?.m;
    if (brain && !control) {
      const q = choice.target;
      assert((p.x - x) * (q.x - x) + (p.y - y) * (q.y - y) > 0, key + ' 实际移动须朝所选位置');
    }
    return { route, weights:p.m3?.P };
  } finally { game.ptOf = original; }
}
for (const [key, type, route, mode] of [
  ['rallen','sniper','wing','move'], ['shaq','post','seal','seal'], ['jallen','lob','cut','cut']
]) {
  assert.equal(PH.PT.of(game.ARCH[key]).id, type);
  const natural = offBall3(key, true, false), blind = offBall3(key, true, true);
  assert.equal(natural.route, route);
  assert.notEqual(natural.route, blind.route, key + ' 的主打法应能改变势均力敌的无球选择');
  const a = offBall3(key, false, false), b = offBall3(key, false, true);
  assert(a.weights[mode] > b.weights[mode], key + ' 的原版无球倾向应实际进入抽样');
}

// 同一挡拆已站定一秒，只换掩护人或补防位置。实测拆开后八帧的位移。
function split3(key, brain, drop) {
  const { t, p, h } = start3(key, brain, 'pick'), d = G.players[3];
  Object.assign(p, { x:1.5, y:6.7, face:2.4, screen3:true });
  Object.assign(d, { x:.4, y:6.8 });
  Object.assign(G.players[5], drop ? { x:-1, y:10.8 } : { x:5.8, y:6.6 });
  const pick = t.pick = { h, s:p, d, offball:false, side:1, phase:'set', planted:{x:p.x,y:p.y}, at:G.time-1 };
  const { x, y } = p;
  T3.tick(dt, {});
  const choice = t.brain?.last?.[p.id];
  const pop = brain ? choice.route === 'pop' : pick.pop;
  for (let i = 1; i < 8; i++) T3.tick(dt, {});
  if (pop) assert(p.x > x + .2 && p.y < y + .1, '拆开后实际向外跑');
  else assert(p.y > y + .2, '拆开后实际向篮下跑');
  return pop;
}
for (const brain of [false,true]) {
  assert.equal(split3('markkanen', brain, true), true);
  assert.equal(split3('jallen', brain, true), false);
}
assert.equal(split3('markkanen', true, false), false, '防守人提前上提，空间型内线也有顺下机会');
T3.stop();
console.log('PASS 3V3 两套无球偏好、挡拆选择和实际移动');

function start5(home, slot = 0, human = -1) {
  T5.stop();
  game.seed(dice = 15);
  T5.start({ home, away:'BOS', human });
  const t = T5.T;
  Object.assign(t, { phase:'live', time:30, off:0, gclock:155, phaseT:2 });
  const h = live([[.5,5.1],[-5.7,7.5],[5.7,7.5],[-5.7,12.3],[5.7,12.3],
    [0,6.5],[-4.5,8.2],[4.5,8.2],[-4.6,11.3],[4.6,11.3]], slot);
  return { t, h, team:t.tm[0].on };
}

// 同一个接球点。传球人分别为组织大师和策应中锋，观察实际传球、接球与电脑投篮。
for (const slot of [0,3]) {
  const { t, h, team } = start5('IND', slot), to = team[1];
  Object.assign(h, { x:0, y:6.5 });
  Object.assign(to, { x:-5.7, y:7.5, face:.7 });
  Object.assign(G.ball, { x:h.x, y:h.y, z:1.1 });
  G.players.slice(5).forEach((p,i) => Object.assign(p, { x:i+1, y:11.2 }));
  assert.equal(game.ptOf(h), slot ? 'pointC' : 'playmaker');
  assert(T5.doPass(h, to, 'chest'));
  let pass, catchFrame, shot;
  for (let f = 0; f < 180 && G.phase === 'live' && !G.stats[to.id].fga; f++) {
    T5.tick(dt);
    pass ??= t.ps;
    if (t.lastPass?.to === to && to.hasBall) catchFrame ??= f;
    if (to.action?.type === 'shot') shot ??= { frame:f, bonus:!!to.action.pmD };
  }
  assert.equal(pass.pointC, slot === 3);
  assert(catchFrame < shot.frame && shot.frame - catchFrame < 60);
  assert.equal(shot.bonus, slot === 0);
  assert.equal(G.stats[to.id].fga, 1);
}
{
  const { h, t } = start5('IND');
  t.uDef = { 1:'man' }; // 检查盯人配对，联防按球的位置轮换。
  T5.tick(dt);
  assert.equal(t.dfS.k, 'man');
  const d = G.players.slice(5).find(p => game.ptIs(p,'lockdown'));
  assert.equal(d.mark.id, h.id);
  assert.equal(d.opp.id, h.id);
}
console.log('PASS 5V5 高位传球、组织大师接投与自动对位');

// 真实空接在接球当帧计算时机。两次都让补防人落在身后，隔离篮下压力。
function alley5(home) {
  const { t, h, team } = start5(home), to = team[4];
  Object.assign(h, { x:0, y:6.5 });
  Object.assign(to, { x:1, y:11, face:2.1 });
  G.players.slice(5).forEach((p,i) => Object.assign(p, { x:i+2, y:4.5 }));
  Object.assign(G.ball, { x:h.x, y:h.y, z:1.1 });
  assert(T5.doPass(h, to, 'alley'));
  let pass, finish;
  for (let f = 0; f < 145 && !G.stats[to.id].fga; f++) {
    T5.tick(dt);
    pass ??= t.ps;
    finish ??= to.action?.alley;
  }
  assert(finish && G.stats[to.id].fga === 1);
  assert.equal(game.ptIs(to, 'lob'), home === 'CLE');
  assert.equal(pass.finish.pressure, 0);
  return pass.finish.width;
}
assert(alley5('CLE') > alley5('ORL'), '空接终结者的实际触球时机窗口更宽');
console.log('PASS 5V5 空接窗口和实际出手');

for (const [home, play, key, slot] of [
  ['HOU','floppy','rsheppard'], ['IND','floppy','bensheppard'],
  ['SAS','floppy','tobiasharris'], ['NOP','post','dqueen'],
  ['IND','floppy','haliburton',2]
]) {
  const { t, team } = start5(home, slot);
  if (home === 'SAS') assert.equal(team[1].r.three, team[2].r.three);
  if (slot === 2) assert(team[0].r.three - team[1].r.three > .1);
  assert(T5.plStart(play, 0, false));
  const role = play === 'post' ? 'pk' : 's1', p = t.play.R[role];
  assert.equal(p.key, key, home + ' 接近时照顾主打法，明显差距仍看能力');
  const [x,y] = T5.PLAYS[play].steps[0].go(t.play)[role];
  const gap = () => Math.hypot(x - p.x, y - p.y), before = gap();
  for (let i = 0; i < 7; i++) T5.tick(dt);
  assert(gap() < before - .1, key + ' 必须实际向战术落位点移动');
}
for (const home of ['ORL','DEN']) {
  const { t, team } = start5(home);
  Object.assign(t, { plOff:0, plUsed:true });
  T5.tick(dt);
  const big = team.find(p => game.ptIs(p, 'post'));
  const [x, y] = t.spc[0].map.get(big);
  assert.equal(game.isThree(x, y), home === 'DEN', '动态进攻优先给低位人内线落位，五外保留外线空间');
}
// 贝恩在底角和侧翼之间，略近侧翼。只换一名防守人的站位，检查他选哪边以及实际跑向。
for (const cornerClosed of [false,true]) {
  const { t, team } = start5('ORL'), p = team[1];
  assert(game.ptIs(p, 'sniper'));
  Object.assign(t, { plOff:0, plUsed:true });
  Object.assign(p, { x:-6.3, y:10.22 });
  Object.assign(team[3], { x:5.7, y:12.3 });
  Object.assign(team[4], { x:2, y:11 });
  Object.assign(G.players[6], cornerClosed ? { x:-6.8, y:12.5 } : { x:-5.8, y:8.3 });
  Object.assign(G.players[8], { x:-.6, y:10.5 });
  const y0 = p.y;
  for (let i = 0; i < 10; i++) T5.tick(dt);
  const [x, y] = t.spc[0].map.get(p);
  assert(game.isThree(x, y));
  assert(cornerClosed ? y < 9 && p.y < y0 - .25 : y > 12 && p.y > y0 + .25,
    '射手未向空着的三分点移动');
}
console.log('PASS 5V5 无球射手、低位战术排序与自由落位');

// 从各战术叫挡的一步接管。保留正式选角与传球人，不指定拆开方向。
for (const home of ['CHA','CLE']) for (const play of ['free','horns','pistol','spain']) {
  const { t, h, team } = start5(home), s = team[4];
  Object.assign(s, { x:1.5, y:6.7 });
  Object.assign(t, { plOff:0, plUsed:true });
  if (play === 'free') T5.callPick(h, false);
  else {
    assert(T5.plStart(play, 0, false));
    if (play === 'pistol') {
      const sh = t.play.R.s1;
      h.hasBall = false;
      Object.assign(G.ball, { state:'loose', holder:-1, x:sh.x, y:sh.y, z:1, dead:false, wasShot:false });
      A.pickup(sh);
    }
    game.seed(dice = 1368);
    t.play.st = play === 'pistol' ? 2 : 1;
    T5.PLAYS[play].steps[t.play.st].on(t.play);
  }
  const pick = t.pick, { x, y } = s;
  assert.equal(pick.s.id, s.id);
  assert.equal(game.ptOf(s), home === 'CHA' ? 'stretch' : 'lob');
  assert.equal(pick.pop, home === 'CHA' && play !== 'spain', play + ' 保留指定顺下');
  Object.assign(pick, { ph:'roll', t0:t.time });
  for (let i = 0; i < 8; i++) T5.tick(dt);
  if (pick.pop) assert((s.x - x) * -pick.side > .2);
  else assert(s.y > y + .2);
}
// 真人第二次按叫挡键是立即顺下，即使原本选的是外弹，也只能发起一次掩护。
for (const home of ['CHA','CLE']) {
  const { t, h, team } = start5(home,0,0), s = team[4];
  Object.assign(s,{ x:1.5, y:6.7 });
  Object.assign(t,{ plOff:0, plUsed:true });
  if (t.ctl) t.ctl.ctrl='cpu';
  t.ctl=h; h.ctrl='p1';
  const n=t.cnt.picks, read=PH.input.read5;
  try {
    for(let f=0;f<10;f++) {
      PH.input.read5=()=>({ LB:f===0 || f===2, lx:0, ly:0, rx:0, ry:0 });
      T5.tick(dt);
      if(f===0) assert.equal(t.pick.pop,home==='CHA');
      if(f===2) {
        assert.equal(t.pick.ph,'roll');
        assert.equal(t.pick.pop,false);
      }
    }
  } finally { PH.input.read5=read; }
  assert.equal(t.cnt.picks,n+1);
  assert(s.y>6.9 && s.x<1.5,'手动提前顺下实际向篮下移动');
}
T5.stop();
console.log('PASS 5V5 自由挡拆、牛角、Pistol 及西班牙挡拆的指定顺下和手动提前顺下');
