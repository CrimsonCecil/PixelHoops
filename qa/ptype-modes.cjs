// node qa/ptype-modes.cjs
// 球员打法的团队效果。3V3 两套经理人共用追板 / 对位，传球测试使用真人按键，固定球路和出手帧。
'use strict';
const assert = require('node:assert/strict');
require('./brain-teamwork.cjs');
require('../js/team5.js');
PH.input = { read5: () => ({}), endTick() {} };
const { game, T3, T5, manager: M } = PH, { G, t5: A } = game, { T } = T3;
const dt = 1 / 60;
const near = (a, b) => assert(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

// 现役与历史阵容一起走详情页使用的入口，防止某一球员缓存了旧文案。
const allTypes = new Set(Object.keys(PH.PT.types)), seen = new Set();
assert.equal(allTypes.size, 14);
for (const key of game.ROSTER) {
  const t = PH.PT.of(game.ARCH[key]);
  assert(t && allTypes.has(t.id), key);
  const type = game.ARCH[key].catchZone === 'mid' ? PH.PT.types.sniper.mid : PH.PT.types[t.id];
  assert(t.name?.trim() && t.desc?.trim() && t.name === type.name && t.desc === type.desc, key);
  assert(!/5\s*v\s*5/i.test(t.desc) || /3\s*v\s*3/i.test(t.desc), `${key} 仍在单写 5V5`);
  seen.add(t.id);
}
assert.deepEqual(seen, allTypes);
console.log('PASS 球员打法与文案', game.ROSTER.length, '人', seen.size, '种');

function start(keys, brain, matchups) {
  T3.stop();
  M.cancel();
  game.seed(17);
  let bench;
  if (brain != null) {
    assert(M.plan({ core: -1, attack: 'auto', defense: 'auto', matchups }));
    bench = M.begin().bench;
  }
  const slots = keys.map(arch => ({ arch, role: bench ? 'cpu' : 'p1' }));
  T3.start({ clock: 24, replay: false, brain, local: 0, slots }, bench);
  assert.equal(!!T.brain, brain !== false, '真人局省略选项也应默认启用大脑');
  assert.equal(!!T.manager, brain != null);
}
function live() {
  A.checkStep(2);
  Object.assign(G, { phase: 'live', time: 30, off: 0, intro: null, chk: null, needClear: false, shotClock: 18 });
  for (const p of G.players) Object.assign(p, {
    vx: 0, vy: 0, z: 0, vz: 0, speed: 0, cd: 0, hasBall: false, stun: 0, action: null, prev: A.zeroInp()
  });
}

// 詹姆斯离球更近，观察第二名内线的前 15 帧和最终篮板归属。
function rebound(brain, big, defense) {
  start(['curry', 'lebron', big, 'booker', 'durant', 'giannis'], brain);
  live();
  const spots = [[-5,6], [.3,9.6], [2.8,10.1], [-4,8], [-1.8,8.7], defense];
  G.players.forEach((p, i) => Object.assign(p, { x: spots[i][0], y: spots[i][1] }));
  const p = G.players[2], b = G.ball;
  Object.assign(b, { state: 'loose', wasShot: true, shot: null, holder: -1, dead: false,
    x: .1, y: 11.5, z: 3.45, vx: .1, vy: 0, vz: 1.1, noPick: .05, lk: null, lastTouch: 0 });
  const gap = () => Math.hypot(p.x - b.x, p.y - b.y), before = gap();
  for (let i = 0; i < 15; i++) {
    T3.tick(dt, {});
    assert.equal(b.state, 'loose', '完整观察 15 帧无主球移动');
    assert.equal(T.board.attack.id, 1, '保持第一追板人');
  }
  const gain = before - gap();
  for (let i = 0; i < 90 && b.state === 'loose'; i++) T3.tick(dt, {});
  assert.equal(b.state, 'held');
  assert.equal(G.stats[b.holder].reb, 1);
  return { gain, winner: b.holder };
}
function matchup(brain, guard, expected, manual) {
  const def = [guard, 'hart', 'gobert'], off = ['klay', 'booker', 'jokic'];
  start(def.concat(off), brain, manual);
  assert.deepEqual(T3.autoMatchups(def, off), expected, '预览优先同位置组，避免换去防高总评中锋');
  G.h5.turnover(3, '换边', G.players[0]);
  assert.deepEqual(G.players.slice(0, 3).map(p => p.opp.id - 3), manual || expected, '手动覆盖自动');
}
for (const brain of [false, true]) {
  // 同一投失保留原两条防守路线，再向底线偏移。分别验证防守人、主抢人和跟进人拿球。
  for (const [defense,winner] of [[[.5,12.65],5],[[1.1,13.25],1],[[1.86,10.3],2]]) {
    const glass = rebound(brain, 'duren', defense);
    const rim = rebound(brain, 'gobert', defense);
    assert(glass.gain > .6 && rim.gain < -.4, '篮板怪跟进，其他人留接应空间');
    assert.equal(glass.winner, winner, '跟进不保证前场板');
  }
  matchup(brain, 'white', [1,0,2]);
  matchup(brain, 'castle', [0,1,2]);
  matchup(brain, 'white', [1,0,2], [0,1,2]);
}
console.log('PASS 3V3 双版第二追板、自动对位与手动覆盖');

// 全电脑回合只设开局站位，由两套决策各自判断何时送球及出手。确认前场公用的传球、接稳和起手逻辑。
function managerPass(brain, key, high, bonus) {
  start([key, 'curry', 'portis', 'kgeorge', 'jjj', 'nurkic'], brain);
  live();
  const [from, to] = G.players;
  const spots = [[0,5.25], [-5.65,8.38], [5.6,8.4], [.48,6.39], [1.5,11.3], [5.04,9.02]];
  G.players.forEach((p, i) => Object.assign(p, { x: spots[i][0], y: spots[i][1], gather: false }));
  Object.assign(G.ball, { state: 'loose', holder: -1, x: from.x, y: from.y, z: 1, dead: false, wasShot: false });
  A.pickup(from);
  G.needClear = false;
  from.face = Math.PI / 2;
  Object.assign(T, { acquired: 30, nextPass: 29.7, nextPick: 29.5 });
  game.seed(22);
  let pass, caught, shot;
  for (let f = 0; f < 200 && G.phase === 'live' && !G.stats.some(s => s.fga || s.tov); f++) {
    T3.tick(dt, {});
    pass ??= T.pass;
    if (T.lastPass?.from === from && T.lastPass.to === to && to.hasBall) caught ??= f;
    if (to.action?.type === 'shot') shot ??= { frame: f, bonus: !!to.action.pmD };
  }
  assert(pass?.from === from && pass.to === to);
  assert.equal(pass.pointC, high);
  assert(caught < shot?.frame && shot.frame - caught < 60);
  assert.equal(shot.bonus, bonus);
  assert.equal(G.stats[to.id].fga, 1);
}
for (const brain of [false, true]) {
  managerPass(brain, 'haliburton', false, true);
  managerPass(brain, 'siakam', true, false);
}
console.log('PASS 3V3 双版经理人自主送球、接稳与出手');

function pass(key, y, cross) {
  start([key, 'lillard', 'duren', 'trae', 'zion', 'bwallace']);
  live();
  const [from, to,,, d] = G.players, b = G.ball;
  G.players.forEach((p, i) => Object.assign(p, { x: 6, y: 2 + i, face: 0, gather: false, off: false, noGrabT: 0 }));
  if (cross) Object.assign(d, { x: 0, y, face: Math.PI });
  Object.assign(from, { x: -3, y, face: 0, hasBall: true, gather: true });
  Object.assign(to, { x: 3, y, face: Math.PI });
  Object.assign(b, { state: 'held', holder: from.id, x: from.x, y, z: 1.2, dead: false, wasShot: false });
  game.seed(22);
  T3.tick(dt, { 0: { ...A.zeroInp(), pass: true, passKind: 'chest', to } });
  const P = T.pass;
  assert(P && P.from === from && P.to === to);
  for (let i = 0; i < 100 && T.pass; i++) T3.tick(dt, {});
  assert(!T.pass);
  return { P, from, to, d };
}
// 直穿防守手臂。固定随机种子使同一个截传抽样落在 51% 和 60% 之间。
for (const [key, distance, high] of [
  ['siakam', 3.48, false], ['siakam', 3.52, true], ['siakam', 5, true],
  ['siakam', 7.48, true], ['siakam', 7.52, false], ['jallen', 5, false]
]) {
  const { P, to, d } = pass(key, A.HOOP.y - Math.sqrt(distance ** 2 - 9), true);
  assert.equal(P.pointC, high);
  assert.equal(P.int.d.id, d.id);
  near(P.int.ch, high ? .6 * .85 : .6);
  assert.equal(G.ball.holder, high ? to.id : d.id);
  assert.equal(G.stats[d.id].stl, Number(!high));
}
function shot(key, delay, bonus, step = dt) {
  const { from, to } = pass(key, 7, false);
  assert(to.hasBall && T.lastPass?.to === to && T.lastPass.from === from);
  for (let i = 0; i < delay; i++) T3.tick(step, {});
  // 用按键启动前的时间判窗口。动作出现已消耗一个物理步，此时跨过 1 秒仍应兑现上一拍的起手。
  near(G.time - T.lastPass.at, delay * step);
  assert(!to.action);
  const press = () => T3.tick(step, { 1: { ...A.zeroInp(), a1: true } });
  press();
  const a = to.action;
  assert.equal(a.type, 'shot');
  assert.equal(!!a.pmD, bonus, `接稳后 ${delay}/${1 / step} 秒起手`);
  for (let i = 0; i < 10; i++) press();
  const factor = a.V.p;
  for (let i = 0; i < 90 && !G.stats[to.id].fga; i++) press();
  assert.equal(G.stats[to.id].fga, 1);
  near(a.V.p, factor);
  return factor;
}
// 两次起手都已过快速接投时限，原有传球徽章相同，只比较组织大师的一次倍率。
near(shot('haliburton', 55, true) / shot('haliburton', 65, false), 1.03);
near(shot('hart', 55, false) / shot('hart', 65, false), 1);
// 64 Hz 的 1/64 可用二进制精确表示，60 Hz 同时覆盖钟表累加误差。
for (const hz of [64, 60]) {
  const before = shot('haliburton', hz - 1, true, 1 / hz);
  const boundary = shot('haliburton', hz, false, 1 / hz);
  const after = shot('haliburton', hz + 1, false, 1 / hz);
  near(before / boundary, 1.03);
  near(boundary, after);
}
// 接球启动上篮再双击转身。动作包会重建，不能抹掉传球效果，也不能乘两次。
function spinAfterCatch(delay) {
  const { to } = pass('haliburton', 9.5, false);
  for (let i=0; i<delay; i++) T3.tick(dt, {});
  const d=game.distHoop(to), mx=-to.x/d, my=(A.HOOP.y-to.y)/d;
  const cmd = a1 => T3.tick(dt, { [to.id]:{ ...A.zeroInp(), a1, mx, my } });
  for (let i=0; i<9; i++) cmd(false);
  cmd(true);
  const a=to.action, initial=a.V.p;
  assert.equal(a.v, 'normal');
  cmd(false); cmd(true);
  assert.equal(a.v, 'spin');
  for(let i=0;i<100 && !G.stats[to.id].fga;i++) cmd(true);
  assert.equal(G.stats[to.id].fga, 1);
  return [initial, a.V.p];
}
const quick = spinAfterCatch(0), slow = spinAfterCatch(65);
for (const i of [0,1]) near(quick[i]/slow[i], 1.03);
console.log('PASS 3V3 高位截传、实接后 1 秒起手窗口及转身上篮保留倍率');
T3.stop();

// 两队互换主客。相同高度与球路，只移动到篮筐的距离；防守方摘板不能直接得分。
function putback(home, away, tm, x, defense = false, seed = 10) {
  T5.start({ home, away, human: -1 });
  const T = T5.T, p = G.players[tm * 5 + 4], b = G.ball, off = defense ? 1 - tm : tm;
  Object.assign(G, { phase: 'live', time: 20, off, shotClock: 16, gclock: 180, chk: null, replay: null });
  Object.assign(T, { phase: 'live', time: 20, off, gclock: 180, phaseT: 1 });
  G.players.forEach((q, i) => Object.assign(q, {
    hasBall: false, x: -5 + i, y: 4, z: 0, vz: 0, vx: 0, vy: 0, off: false, stun: 0, action: null
  }));
  Object.assign(p, { x, y: A.HOOP.y, z: .58, vx: -5, vz: 5, face: Math.PI });
  Object.assign(b, { state: 'loose', wasShot: true, dead: false, x, y: A.HOOP.y,
    z: 2.83, vx: 0, vy: 0, vz: -.4, lk: null, noPick: 0, holder: -1, lastTouch: off * 5 });
  const from=G.players[tm*5], rec={};
  // 第一投刚打铁，补篮前没经过 pickup。原先的传球不能带到第二次出手。
  if (!defense) {
    b.lastTouch=p.id;
    p.drib=0;
    T.lastPass={from,to:p,t:19.3,pa:true,rec};
  }
  const lob = T.tm[tm].ab === 'CLE';
  assert.equal(game.ptIs(p, 'lob'), lob);
  game.seed(seed);
  T5.tick(1 / 120);
  const st = G.stats[p.id];
  assert.equal(st.reb, 1);
  assert.equal(st.oreb, Number(!defense));
  const attempt = !defense && seed === 10;
  assert.equal(st.fga, Number(attempt));
  if (!attempt) assert.equal(G.ball.holder, p.id);
  else {
    assert(b.shot?.pb && b.shot.shooter === p.id);
    assert.equal(b.shot.name, x === 1.2 || x === 1.48 && lob ? '补扣' : '补篮');
    for (let i = 0; i < 50; i++) T5.tick(1 / 120);
    assert.equal(G.lastShot.name, x === 1.2 || x === 1.48 && lob ? '补扣' : '补篮');
    assert.equal(T.tm[tm].score, 2);
    assert.equal(T.tm[1 - tm].score, 0);
    assert.equal(from.rk.st.ast,0,'5V5 补篮不继承上次助攻');
    assert(!rec.mk);
  }
  T5.stop();
}
for (const [home, away] of [['CLE','BOS'], ['BOS','CLE']]) {
  for (const tm of [0,1]) {
    for (const x of [1.2, 1.48, 1.63]) putback(home, away, tm, x);
    putback(home, away, tm, 1.48, true);
    putback(home, away, tm, 1.48, false, 12345); // 同一位置仍可能只摘板
  }
}
console.log('PASS 5V5 主客互换、空接终结者补扣范围、补篮计分与后场板');

// 相同来球、两种真实选择。补篮独立记分，选择控制球时只记一次前场板。
for (const tm of [0,1]) for (const seed of [10, 1234]) {
  start(['curry','lebron','jallen','booker','durant','zubac'], true);
  live();
  const b=G.ball, p=G.players[tm*3+2], from=G.players[tm*3];
  G.off=tm;
  G.time=20;
  G.players.forEach((q,i)=>Object.assign(q,{x:-5+i,y:4}));
  Object.assign(p,{x:1.48,y:A.HOOP.y,z:.58,vz:-.2});
  Object.assign(b,{state:'loose',wasShot:true,dead:false,x:p.x,y:p.y,z:2.83,vx:0,vy:0,vz:-.4,
    lk:null,noPick:0,holder:-1,lastTouch:p.id});
  T.lastPass={from,to:p,at:19.3,shotAt:19.4,b:0};
  game.seed(seed);
  T3.tick(dt,{});
  if (seed === 1234) {
    assert.equal(b.holder, p.id);
    assert.equal(G.stats[p.id].oreb, 1);
    assert.equal(G.stats[p.id].fga, 0);
    assert.equal(G.score[tm], 0);
    continue;
  }
  assert(b.shot?.pb && b.shot.shooter===p.id);
  for(let i=0;i<35;i++) T3.tick(dt,{});
  assert.equal(G.score[tm],2);
  assert.equal(G.stats[p.id].oreb,1);
  assert.equal(G.stats[from.id].ast,0,'3V3 补篮不继承上次助攻');
}
console.log('PASS 补篮与补扣独立计分');
