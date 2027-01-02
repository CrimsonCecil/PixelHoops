// 直接检查画出来的球缝。画布向下为正，球向右飞时，上半球的缝应逆时针向左移。
const assert = require('node:assert/strict');
const { load } = require('./replay-record.cjs');
const P = load(), R = P.render, cam = R.cam;
P.game.G.ball = {};
const ink = [];
const ctx = {
  save() {}, restore() {},
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  fillRect(x, y, w, h) {
    if (this.fillStyle !== '#7a3212') return;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) ink.push([i, j]);
  }
};
R.init({ getContext: () => ctx });
Object.assign(cam, { x: 0, y: 0, z: 2, fy: 1, fz: 0, uy: 0, uz: 1, F: 1000 });
function pixels(vx, vy, spin, state = 'shot', yaw = 0, vz = 0) {
  cam.ca = Math.cos(yaw); cam.sa = Math.sin(yaw);
  ink.length = 0;
  const ball = Object.freeze({ x: 9 * cam.sa, y: 9 * cam.ca, z: 2, vx, vy, vz, state, spin });
  const { x, y, r } = R.drawBall(ball);
  assert.equal(r, 15);
  return new Set(ink.map(([i, j]) => (i - x) + ',' + (j - y)));
}
function crosses(set, x, y) {
  return [-1, 0, 1].some(d => set.has((x + d) + ',' + y) || set.has(x + ',' + (y + d)));
}
const right = pixels(6, 0, 0.25), left = pixels(-6, 0, 0.25);
assert(crosses(right, -3, -7) && !crosses(right, 2, -7));
assert(crosses(left, 2, -7) && !crosses(left, -3, -7));
assert.deepEqual(pixels(0, 6, 0.25, 'shot', Math.PI / 2), left, '侧机位按镜头转向');
const front = pixels(0, 6, 1.25, 'shot', 0, 5);
assert(crosses(front, 0, 4) && !crosses(front, 0, -4), '向远处投，近侧球缝向下翻');
assert.deepEqual(pixels(0, 6, 1.25, 'shot', 0, -5), front, '弧顶后保持转向');
assert.deepEqual(pixels(6, 0, 0.5, 'pass'), right, '传球后旋较轻');
assert.deepEqual(pixels(6, 0, 0.25), right, '跳回旧帧不依赖绘制顺序');
assert.deepEqual(pixels(0, 0, 3, 'pass'), pixels(5, 0, 3, 'held'), '传球前摇保持持球球纹');
assert.deepEqual(pixels(undefined, undefined, 3), pixels(0, 0, 3), '旧帧缺速度可绘制');
console.log('PASS 球缝后旋方向、侧机位、弧顶、传球、逐帧回看和静止回退');
