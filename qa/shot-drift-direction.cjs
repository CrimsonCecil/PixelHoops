// 3V3 布克最后一投：普通转身后已经跑开，按 X 的斜向不能被背打后仰接管。可选参数为调参配置 JSON。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const C = vm.createContext({ performance: { now: () => 0 }, setTimeout() {} }); C.window = C;
for (const k of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5', 'team5', 'team3'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', k + '.js'), 'utf8'), C, { filename: k + '.js' });
const { game, T3, TUNE } = C.PH, { G, t5: A } = game, dt = 1 / 60;
if (process.argv[2]) TUNE.load(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
function court(dy = 0) {
  T3.stop(); game.seed(29);
  T3.start({ slots: ['booker', 'jjj', 'bwallace', 'curry', 'lebron', 'shaq'].map(arch => ({ arch, role: 'human' })), local: 0, replay: false });
  Object.assign(G, { phase: 'live', time: 104.683, chk: null, needClear: false, shotClock: 24 });
  const p = G.players[0], d = G.players[3];
  for (const q of G.players) Object.assign(q, { x: 6, y: 12, hasBall: false, action: null, cd: 0, stun: 0 });
  Object.assign(p, { x: -4.499, y: 4.856 + dy, vx: 5.621, vy: -3.06, speed: 6.4, face: 11.869, stam: 72.056, hasBall: true, gather: false });
  Object.assign(d, { x: -4.191, y: 6.069 + dy });
  Object.assign(G.ball, { state: 'held', holder: 0, dead: false, wasShot: false, x: p.x, y: p.y });
  return p;
}
const step = (o = {}) => T3.tick(dt, { 0: { ...A.zeroInp(), ...o } });
function startSpin(p) {
  step({ dx:0,dy:1,rs:true,rsPad:true,a3:true });step();
  assert(p.action?.runSpin && p.action.kind === 'spin', '跑动中的布克一次正前快拨出真实转身');
}
function spin(p) {
  startSpin(p);
  for (let i = 0; p.action && i < 80; i++) step({ mx: 1 });
  assert(!p.action && p.lastMove === 'spin');
}
function jumper(p, x, y, expected, post = false) {
  step({ mx: x, my: y, a1: true, post });
  const a = p.action; assert.equal(a?.v, expected);
  // 起手以后把方向换到另一边；起跳不能重新读取现在的摇杆。
  for (let i = 0; !a.jumped && i < 90; i++) step({ mx: -x, my: -y, a1: true, post });
  assert(a.jumped && p.z > 0);
  return [p.vx, p.vy];
}
function aligned(v, x, y) {
  const len = Math.hypot(...v) * Math.hypot(x, y);
  assert((v[0] * x + v[1] * y) / len > 0.999, '起跳与按投方向一致：' + v);
}
for (const side of [-1, 1]) {
  const p = court(); spin(p);
  // 1:40.500 的位置、速度、面向与实际游戏输入；再测一次左右镜像。
  G.time = 105.783;
  Object.assign(p, { x: side * 1.390, y: 6.104, vx: side * 4.827, vy: -1.252, speed: 4.99,
    face: side > 0 ? 6.210 : Math.PI - 6.210, cd: 0, gather: false });
  const x = side * 0.938, y = -0.348;
  aligned(jumper(p, x, y, 'drift'), x, y);
}
for (const delay of [0, 0.6]) {
  const p = court(3); spin(p);
  G.time += delay;
  p.face = Math.atan2(p.y - A.HOOP.y, p.x - A.HOOP.x); p.cd = 0;
  jumper(p, Math.cos(p.face), Math.sin(p.face), 'postfade');  // 未离开收脚点，马上背对篮筐接投仍能后仰
}
{
  const p = court(3); spin(p);
  p.x += 1.6; p.face = Math.atan2(p.y - A.HOOP.y, p.x - A.HOOP.x); p.cd = 0;
  const away = [Math.cos(p.face), Math.sin(p.face)]; // 转身落点改变，后仰仍按实际背离篮筐的方向测试。
  aligned(jumper(p, ...away, 'fade'), ...away);  // 仍在接招时间内，但已经离开转身的位置
}
{
  const p = court(); Object.assign(p, { x: 0, y: 7, face: -Math.PI / 2, post: true });
  jumper(p, 0.8, -0.8, 'postfade1', true);  // 玩家明确背打
}
for (const x of [0, 1]) {
  const p = court(); p.r.hnd = 0.99; startSpin(p);
  step({ mx: x, a1: true }); // 高控球取消普通运球时，回中仍是干拔，明确侧推仍是横漂
  const a = p.action;
  assert.equal(a?.v, x ? 'drift' : 'pullup');
  while (a.t < a.jT && p.action === a) step({ mx: -1, a1: true });
  if (x) aligned([p.vx, p.vy], 1, 0);
}
console.log('PASS: recorded Booker shot and mirror, buffered drift vs. neutral pull-up, real spin pivot and deliberate post fade retained.');
