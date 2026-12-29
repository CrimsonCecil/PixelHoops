// 出手、弹框、点板分别考察站位与分工。只设置开局状态，输入与移动均走 3V3 实战逻辑。
const assert = require('node:assert/strict'), fs = require('node:fs');
global.window = global;
let seed = 83;
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const storage = new Map();
global.localStorage = { getItem:k => storage.get(k) ?? null, setItem:(k,v) => storage.set(k,v) };
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history',
  'game','b5','team3','brain3']) require('../js/' + name + '.js');
const { game, T3 } = PH, { G, t5:A } = game, { T } = T3;
if (process.argv.includes('--profile')) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[process.argv.indexOf('--profile')+1], 'utf8')));
const tick = () => T3.tick(1/60, {});
function start({ side=1, brain=true, off=0, manual=false, bigs=false }={}) {
  T3.stop();
  game.seed(83);
  const ids = [bigs?'duren':'curry', bigs?'barkley':'sga', 'rodman', 'rsheppard', 'lavine', 'shaq'];
  const slots = ids.map((arch,i) => ({arch, role:manual && i===2?'human':'cpu'}));
  T3.start({slots, local:-1, target:21, clock:24, brain, replay:false});
  A.checkStep(2);
  Object.assign(G, {time:12, off, phase:'live', shotClock:18, chk:null, needClear:false, lastShot:null, intro:null, tape:null});
  const spots = [[-5.8,7],[5.2,6.5],[.15,11.6],[-4.9,8],[4.6,7.8],[.28,10.72]];
  G.players.forEach((p,i) => Object.assign(p, {x:spots[i][0]*side, y:spots[i][1], z:0, vx:0, vy:0, vz:0,
    face:Math.PI/2, stam:96, speed:0, stun:0, cd:0, hasBall:false, action:null, prev:A.zeroInp()}));
  Object.assign(G.ball, {state:'shot', x:-4.9*side, y:7.7, z:3, vx:5.6*side, vy:5.4, vz:5.5, holder:-1, dead:false,
    wasShot:false, lastTouch:off?3:0, noPick:0, shot:{kind:'shot', shooter:off?3:0, d:6.8, t:.08, T:.91, made:false, pts:3}});
  return G.players;
}

for (const brain of [true,false]) for (const side of [-1,1]) for (const off of [0,1]) {
  const opts = {brain, side, off};
  const [, , inside] = start(opts);
  tick();
  assert.equal(off ? T.board.defend : T.board.attack, inside);
  assert(inside.box && inside.boxT > 0, '主抢人先占内侧并挡住身后对手');
  let released = false;
  for (let i=0; i<90; i++) {
    tick();
    if (G.ball.state==='loose' && !inside.box && inside.action?.reb) { released = true; break; }
  }
  assert(released, '弹框后须解除卡位并实际起跳');

  const [, , outside, , , rival] = start(opts);
  [outside.x, rival.x] = [rival.x, outside.x];
  [outside.y, rival.y] = [rival.y, outside.y];
  for (let i=0; i<25; i++) {
    tick();
    assert(!outside.stun, '从外侧冲抢时不能一头撞上卡位人');
    if (!i) assert(!outside.box, '外侧不能隔人卡位');
  }
  assert(Math.abs(outside.x - rival.x) > .7, '先让过肩侧再前冲');
}
console.log('PASS 主抢人内侧卡位、外侧绕肩，双侧攻守与两版 AI');

{
  const [outlet, helper, first, , , rival] = start({bigs:true});
  Object.assign(first, {x:.95, y:10.8});
  Object.assign(helper, {x:-.1, y:10.5});
  Object.assign(outlet, {x:-1.4, y:10.5});
  Object.assign(rival, {x:4, y:10});
  for (let i=0; i<15; i++) tick();
  assert(T.board.attack===first && T.board.follow.length===1 && T.board.follow[0]===helper);
  assert(helper.x < 0 && outlet.y < 10, '留一人在弱侧跟进，第三人退到外线接应');
}
{
  const [, , human] = start({manual:true});
  for (let i=0; i<5; i++) tick();
  assert(human.ctrl!=='cpu' && !human.box && T.board.attack!==human && !T.board.follow.includes(human));
}
console.log('PASS 三名篮板手分守两侧并留出接应，真人不被接管');

function weakSide(distance, made) {
  const [, close, reader, , , rival] = start({bigs:true});
  G.ball.shot.made = made;
  const spot = A.rebSpot(G.ball);
  Object.assign(reader, {x:spot.x, y:spot.y-distance});
  Object.assign(close, {x:.45, y:10.6});
  Object.assign(rival, {x:4, y:10});
  for (let i=0; i<8; i++) tick();
  assert.equal(T.board.attack.id, close.id);
  assert.equal(T.board.follow.includes(reader), distance < 5);
  return [reader.x, reader.y];
}
const early = weakSide(4.7, false);
assert.deepEqual(early, weakSide(4.7, true), '前八帧跑位不能依赖命中结果');
weakSide(5.6, false);
console.log('PASS 读板高手提前从弱侧启动，离得过远留在外线');

function afterTip(x, boardTip) {
  const [, near, p] = start({bigs:true});
  Object.assign(p, {x, y:10});
  Object.assign(near, {x:.05, y:10});
  Object.assign(G.ball, {state:'loose', x:0, y:10, z:3.15, vx:0, vy:0, vz:1.5, noPick:.15, shot:null, wasShot:true, boardTip});
  tick();
  return T.board.attack.id;
}
assert.equal(afterTip(.9, null), 1);
assert.equal(afterTip(.9, 2), 2);
assert.equal(afterTip(3, 2), 1);
console.log('PASS 近点优先续抢，点远时交给更近的队友');
