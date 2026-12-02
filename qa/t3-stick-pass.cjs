// 3V3 玩家传球：推左摇杆传给摇杆指向的队友（夹角最小，夹角差不到 10° 才看谁近）；不推摇杆按空位 / 投射自动选人；电脑传球不变
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ARCH = ['curry', 'lebron', 'klay', 'joe', 'kobe', 'shaq'];
function fixture(archs = ARCH) {
  const pad = { connected: true, index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
  const ctx = vm.createContext({ navigator: { getGamepads: () => [pad] }, performance: { now: () => 0 }, setTimeout() {}, addEventListener() {} });
  ctx.window = ctx;
  for (const name of ['tune', 'render', 'input', 'roster', 'r5', 'game', 'b5', 'team5', 'team3'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  const { game: gm, T3, input } = ctx.PH;
  gm.seed(7);
  T3.start({ slots: archs.map((arch, i) => ({ arch, role: i ? 'cpu' : 'human' })), local: 0, replay: false });
  return { gm, G: gm.G, T3, input, pad };
}

// 摆好站位后按一下传球键（A 胸前 / B 击地 / Y 高吊），返回接球人
function pass(spot, stick, btn = 0, archs) {
  const { G, T3, input, pad } = fixture(archs);
  Object.assign(G, { phase: 'live', intro: null, needClear: false, off: 0 });
  G.players.forEach((p, i) => Object.assign(p, { x: spot[i][0], y: spot[i][1], vx: 0, vy: 0, hasBall: i === 0, action: null, stun: 0, z: 0, cd: 0 }));
  Object.assign(G.ball, { state: 'held', holder: 0, dead: false, wasShot: false });
  for (let i = 0; i < 40; i++) {
    const l = stick ? Math.hypot(stick[0], stick[1]) : 1;
    pad.axes[0] = stick ? stick[0] / l * (stick[2] || 1) : 0; pad.axes[1] = stick ? -stick[1] / l * (stick[2] || 1) : 0;
    pad.buttons[btn].pressed = i >= 1 && i < 4;
    T3.tick(1 / 60, { 0: input.read3(true) }); input.endTick();
    if (T3.T.pass) return T3.T.pass.to.id;
    if (T3.T.handoff) return T3.T.handoff.to.id;
  }
  return null;
}
const rot = ([x, y], deg) => { const a = deg * Math.PI / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };
const toward = (s, i, j) => [s[j][0] - s[i][0], s[j][1] - s[i][1]];

// 站位：0 持球人，1 / 2 队友，3~5 防守人（3 盯 0；4 站在 0→1 的传球线上 = 自动选人不会选 1；5 离 2 很远 = 2 空位）
const spots = {
  top: [[0, 5.2], [-5.2, 8.6], [5.6, 8.2], [0, 6.3], [-2.6, 6.9], [2.5, 11.6]],
  leftWing: [[-4.6, 6.4], [-6.2, 11.4], [3.6, 7.6], [-4.0, 7.4], [-5.4, 8.9], [2.0, 11.8]],
  rightWing: [[4.6, 6.4], [-3.4, 8.2], [6.3, 11.2], [4.0, 7.4], [-0.8, 7.5], [1.2, 11.8]],
};
for (const [name, s] of Object.entries(spots)) {
  const auto = pass(s, null);
  assert(auto === 1 || auto === 2, name + ': neutral stick still passes');
  for (const j of [1, 2]) {
    for (const off of [0, 20, -20]) {
      const st = rot(toward(s, 0, j), off);
      assert.equal(pass(s, st), j, `${name}: A with stick ${off}° off teammate ${j} goes to ${j}`);
    }
    assert.equal(pass(s, [...toward(s, 0, j), 0.45]), j, `${name}: light (0.45) push toward ${j} still aims`);
    assert.equal(pass(s, toward(s, 0, j), 1), j, `${name}: B bounce follows the stick to ${j}`);
    assert.equal(pass(s, toward(s, 0, j), 3), j, `${name}: Y lob follows the stick to ${j}`);
  }
  console.log(`PASS ${name}: stick picks teammate 1 / 2 (±20°, light push, A / B / Y); neutral = auto pick (${auto})`);
}
// 自动选人（不推摇杆）仍按空位：1 的传球线被堵，选 2；推向 1 就传 1
assert.equal(pass(spots.top, null), 2, 'neutral auto pick avoids the covered lane');
assert.equal(pass(spots.top, toward(spots.top, 0, 1)), 1, 'stick overrides the auto pick');
// 两个队友方向几乎一样：选近的
{
  const s = [[0, 5.2], [0.4, 8.0], [1.1, 11.0], [0, 6.3], [-6, 3], [6, 3]];
  assert.equal(pass(s, [0.1, 1]), 1, 'within 10° the closer teammate wins');
}
// 录像「3V3 贾斯等 12-02 12:33」15.6 秒的站位：贾斯弧顶持球，墨菲左侧往篮下切，德拉蒙德右翼。以前推向墨菲（甚至偏 25°）也传给德拉蒙德
{
  const archs = ['jase', 'tmurphy', 'drummond', 'jcarter', 'pwatson', 'cmb'];
  const s = [[0.68, 4.69], [-2.34, 10.46], [3.87, 7.88], [0.56, 6.49], [-3.24, 10.83], [7.58, 11.7]];
  for (const off of [0, 25, -25]) assert.equal(pass(s, rot(toward(s, 0, 1), off), 0, archs), 1, `replay spot: stick ${off}° off 墨菲 goes to 墨菲`);
  assert.equal(pass(s, toward(s, 0, 2), 0, archs), 2, 'replay spot: stick at 德拉蒙德 goes to 德拉蒙德');
  assert.equal(pass(s, [0, 1], 0, archs), 1, 'replay spot: straight up is closer to 墨菲 (26°) than 德拉蒙德 (44°)');
}
console.log('PASS: auto pick keeps the open-lane read; stick overrides it; near-equal angle prefers the closer teammate');
