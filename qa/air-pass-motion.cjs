// 采样实际绘制骨架：头先转、球在手上、伸臂指向队友。镜像投篮手、能力和转播机位分别验证。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {} });
ctx.window = ctx;
for (const name of ['tune', 'render', 'roster', 'measurements', 'r5', 'game', 'b5', 'render5']) {
  let src = fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8');
  if (name === 'render5') src = src.replace('PH.render5 = {', 'PH.render5 = { qaWorld: wp,');
  vm.runInContext(src, ctx, { filename: name + '.js' });
}
const { game, dishRig, AirPass, B5, render5 } = ctx.PH, G = game.G;
const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const front = (k, joint) => Math.atan2(k[joint + 'R'][0] - k[joint + 'L'][0], k[joint + 'L'][1] - k[joint + 'R'][1]);
function sample({ key = 'nash', left = false, source = 'shot', rating = 0.72, badge = false, reverse = false, across = false }) {
  B5.dis.bailout = !badge;
  const p = game.t5.makePlayer(0, key, 'p1'), to = game.t5.makePlayer(1, 'kobe', 'cpu'), side = left ? 'L' : 'R';
  p.tm = to.tm = 0;
  const original = { type: source, lefty: left, hand: left ? -1 : 1, t: 0.16 };
  Object.assign(p, { x: 0.5, y: 8, z: 0.45, vz: 2.3, face: Math.PI / 2, action: original, hasBall: true, tendency: { accuracy: rating, vision: rating } });
  p.r.hnd = rating;
  Object.assign(p.pose, { aLp: left ? 1.6 : 1.3, aRp: left ? 1.3 : 1.6, aLe: 1.65, aRe: 1.65 });
  Object.assign(to, { x: reverse ? 0.62 : left !== across ? -5.5 : 6.5, y: reverse ? 1.0 : 7.5 });
  const angle = Math.atan2(to.y - p.y, to.x - p.x), first = dishRig(p)['hand' + side];
  const b = { x: first[0], y: first[1], z: first[2] + 0.09, state: 'held', holder: p.id, dead: false };
  Object.assign(G, { mode: 't3', phase: 'live', off: 0, players: [p, to], ball: b });
  const a = AirPass.begin(p, to, original), dt = 1 / 120;
  assert.equal(a.side, side);
  let calls = 0, heldGap = 0, releaseGap = 0, glance, draw, extension, earlyPose, earlyHands;
  for (let i = 0; i < 90 && p.action; i++) {
    const wasHeld = !a.released;
    if (a.t >= a.T) p.z = 0;
    AirPass.step(p, dt, (action, origin) => {
      assert.equal(action, a); assert.equal(b.state, 'held'); assert(p.hasBall);
      releaseGap = dist(dishRig(p)['hand' + side], [origin.x, origin.y, origin.z]);
      assert(releaseGap > 0.02 && releaseGap <= ctx.PH.render.BALL_R, '离手点在实际手掌接触的球面内');
      assert(off(p.face + p.pose.dishTwist + p.pose.dishLook, angle) < 0.06, '离手时视线对准接球人');
      b.state = 'pass'; b.holder = -1; p.hasBall = false; calls++;
    });
    if (!p.action) break;
    const P = p.pose, k = dishRig(p), contact = k['hand' + side], sh = k['sh' + side];
    const reach = (contact[0] - sh[0]) * Math.cos(angle) + (contact[1] - sh[1]) * Math.sin(angle);
    if (!a.released) {
      assert.equal(b.holder, 0); assert.equal(b.state, 'held');
      heldGap = Math.max(heldGap, dist(contact, [b.x, b.y, b.z]));
      if (!glance && a.t / a.releaseAt >= 0.33) {
        glance = [p.face + P.dishTwist + P.dishLook, front(k, 'sh'), front(k, 'hip')].map(f => off(f, angle));
        assert(glance[0] + 0.15 < glance[1] && glance[1] + 0.07 < glance[2], '头先找到人、肩膀先于髋跟进');
        earlyPose = { ...P }; earlyHands = JSON.stringify(earlyPose.passHands);
      }
      if (draw == null && a.t / a.releaseAt >= 0.5) draw = reach;
    } else if (wasHeld) {
      extension = reach - draw;
      assert(extension > 0.13, '送臂方向上的伸出距离足够辨认');
      const finger = k['fg' + side];
      assert(off(Math.atan2(finger[1] - contact[1], finger[0] - contact[0]), angle) < 0.09, '指尖沿球路甩出');
      for (const d of [-1, 1]) {
        const real = render5.qaWorld(p, d), wrist = dishRig(real)['hand' + side];
        assert(dist(wrist, [d * contact[1], -d * contact[0], contact[2]]) < 1e-6, '转播机位下仍是同一只手出球');
        assert(off(real.face + P.dishTwist + P.dishLook, angle - d * Math.PI / 2) < 0.06);
      }
    }
  }
  assert(heldGap < 0.14, '收球、转身、推出阶段全程贴手');
  assert.equal(calls, 1); assert.equal(p.action, null); assert.equal(p.pose.passHands, undefined);
  assert.equal(JSON.stringify(earlyPose.passHands), earlyHands, '先前关键帧的手位不被收势修改');
  return { style: a.style, ms: Math.round(a.releaseAt * 1000), tier: a.tier, heldGap, releaseGap, extension, glance };
}
const right = sample({}), left = sample({ left: true }), back = sample({ reverse: true });
assert.equal(right.ms, left.ms);
const cross = sample({ left: true, across: true, source: 'layup', rating: 0.92 });
const low = sample({ source: 'layup', rating: 0.48 }), high = sample({ source: 'layup', rating: 0.92 });
assert.equal(low.style, 'push'); assert.equal(high.style, 'wrap'); assert(high.ms + 35 < low.ms);
const gold = sample({ badge: true }); assert(gold.tier > 0 && gold.ms < right.ms, '同样传球属性下，有空中分球徽章的人更早离手');
const big = sample({ source: 'dunk', key: 'shaq', left: true });
const all = [right, left, back, cross, low, high, gold, big];
console.log('PASS: 左右手、后场目标、两种转播方向与不同身材；改传期间实际手掌到球心最远 %s m，离手 %s m；最小送臂 %s m。',
  Math.max(...all.map(x => x.heldGap)).toFixed(3), right.releaseGap.toFixed(3), Math.min(...all.map(x => x.extension)).toFixed(3));
console.log('PASS: 启动约三分之一时，头/肩/髋距目标 %s°；控传能力 48/92 → %d/%d ms；相同属性无徽章/有徽章 → %d/%d ms。',
  right.glance.map(a => Math.round(a * 180 / Math.PI)).join('/'), low.ms, high.ms, right.ms, gold.ms);
