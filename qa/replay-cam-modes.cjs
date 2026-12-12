// 精彩回放参数 1V1 / 3V3 分开：3V3 读 t3_ 一套，1V1 读 l1_ 一套；旧配置只有 l1_ 时 3V3 沿用同样的值
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ctx = vm.createContext({ console, performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {} });
ctx.window = ctx;
ctx.PH = { input: { endTick() {}, read: () => ({}) } };
for (const name of ['tune', 'render', 'roster', 'r5', 'game']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/' + name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
const { TUNE: T, game: GM } = ctx.PH;
const KEYS = ['rpPre', 'rpPost', 'rpSpN', 'rpSpH', 'rpSpM', 'rpCamZ', 'rpCamLift', 'rpCamFollow', 'rpCamMid', 'rpCamLens', 'rpCamNear', 'rpView', 'rpBaseAng', 'rpBaseZ', 'rpBaseLens', 'rpBaseNear'];
const over = () => JSON.parse(JSON.stringify(T.over()));
const same = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => k in b && Math.abs(a[k] - b[k]) < 1e-9);

// 默认值：两套一样，标在各自模式下
assert.deepEqual(over(), {});
for (const k of KEYS) {
  const a = T.meta('l1_' + k), b = T.meta('t3_' + k);
  assert(b, 't3_' + k + ' registered');
  for (const f of ['v', 'min', 'max', 'step', 'mode']) assert.equal(b[f], a[f], k + '.' + f);
  assert.equal(a.gm, '1v1'); assert.equal(b.gm, '3v3'); assert.equal(b.sub, '3V3 回放');
  assert(a.label.startsWith('1V1 ') && b.label.startsWith('3V3 '), k + ' labels');
  assert.equal(GM.rpK('t3')[k], GM.rpK('cpu')[k]);
}
assert(!T.has('t3_rpSide1') && !T.has('t3_rpNear1'), '1V1-only side angle / distance not duplicated');
assert.equal(GM.rpK('t3').rpSide1, GM.K.rpSide1, 'unsplit keys fall back to the shared K');

// 线上 C1（只有旧的 l1_ 键）：3V3 沿用同样的值，读进来不算未保存改动
const C1 = { l1_rpCamZ: 7.6, l1_rpCamLift: 2, l1_rpCamFollow: 0.7, l1_rpCamMid: 0.15, l1_rpCamLens: 4.8, l1_rpCamNear: 10, l1_rpCamPad: 0, l1_rpSide1: 69, l1_rpNear1: 0.75, l1_rpView: 1, l1_rpBaseAng: 76, l1_rpBaseZ: 2.9, l1_rpBaseLens: 1.85, l1_rpBaseNear: 15.2, camZoom: 1.29 };
T.load(C1);
for (const k of KEYS) assert.equal(T.get('t3_' + k), T.get('l1_' + k), 'C1 carries ' + k + ' to 3V3');
assert.equal(T.get('t3_rpCamLens'), 4.8);
assert.equal(GM.rpK('t3').rpBaseNear, 15.2);
assert(same(over(), T.split(C1)), 'freshly loaded old profile is not dirty');

// 改 3V3 不动 1V1，改 1V1 不动 3V3
T.set('t3_rpCamLens', 2.2);
assert.equal(T.get('l1_rpCamLens'), 4.8); assert.equal(GM.rpK('cpu').rpCamLens, 4.8); assert.equal(GM.rpK('t3').rpCamLens, 2.2);
T.set('l1_rpBaseNear', 20);
assert.equal(T.get('t3_rpBaseNear'), 15.2); assert.equal(GM.rpK('t3').rpBaseNear, 15.2); assert.equal(GM.rpK('cpu').rpBaseNear, 20);

// 保存再读回：3V3 拨回默认、1V1 仍是改过的值，也要原样读回
T.set('t3_rpCamZ', T.def('t3_rpCamZ'));
const saved = over();
assert.equal(saved.t3_rpCamZ, T.def('t3_rpCamZ'), 'default t3 value is written when its l1 key differs');
T.load(saved);
assert.equal(T.get('t3_rpCamZ'), T.def('t3_rpCamZ')); assert.equal(T.get('l1_rpCamZ'), 7.6);
assert.equal(T.get('t3_rpCamLens'), 2.2); assert.equal(T.get('l1_rpBaseNear'), 20);
assert(same(over(), T.split(saved)));

// 新机位按当前视角读取旧档。正拍的高度相加；只有 1V1 使用侧角和距离倍数。
const orbit = ['rpAngle', 'rpAnchor', 'rpDistance', 'rpHeight', 'rpLens'];
const camera = mode => orbit.map(k => +GM.rpK(mode)[k].toFixed(8));
T.load({ ...C1, l1_rpView: 0 });
assert.deepEqual(camera('cpu'), [69, 0, 7.5, 9.6, 4.8]);
assert.deepEqual(camera('t3'), [0, 0, 10, 9.6, 4.8]);
T.load(C1);
for (const mode of ['cpu', 't3']) assert.deepEqual(camera(mode), [104, 1, 15.2, 2.9, 1.85]);
T.load({ ...C1, t3_rpBaseAng: -160, t3_rpBaseNear: 72, t3_rpBaseLens: 7.3 });
assert.deepEqual(camera('t3'), [340, 1, 72, 2.9, 7.3], '旧档超限值不截断');
T.set('l1_rpAngle', 270); T.set('l1_rpDistance', 128);
T.load(over());
assert.deepEqual(camera('cpu'), [270, 1, 128, 2.9, 1.85]);
assert.deepEqual(camera('t3'), [340, 1, 72, 2.9, 7.3]);
for (const k of orbit) T.reset('l1_' + k);
const reset = over();
for (const [k, v] of Object.entries(C1)) assert.equal(reset[k], v, '仍保留旧值 ' + k);
T.load(reset);
assert.deepEqual(camera('cpu'), [28, 0, 11.2, 3.4, 1.6], '重载不能重新启用旧反打视角');
assert.deepEqual(camera('t3'), [340, 1, 72, 2.9, 7.3]);
T.load({ l1_rpAngle: 150, l1_rpLens: 2.3 });
assert.deepEqual(camera('t3'), [0, 0, 14, 3.4, 1.6], '新机位不从 1V1 继承');
console.log('PASS: 旧机位正拍、反打、负斜角、极限距离、新键覆盖和单模式重置。');

// 新配置里显式写了 t3_ 就以它为准
T.load({ l1_rpPre: 4, t3_rpPre: 1.5 });
assert.equal(T.get('l1_rpPre'), 4); assert.equal(T.get('t3_rpPre'), 1.5);
T.load({});
assert.deepEqual(over(), {});

// 回放片段长度和慢放跟着各自模式的参数走
const G = GM.G;
const fr = Array.from({ length: 301 }, (_, i) => ({ t: i / 30, p: [{ x: 1, y: 6, z: 0, h: 2 }, { x: -1, y: 7, z: 0, h: 2 }], b: { x: 1, y: 6, z: 1 } }));
const q = { s: 100, t: 8, pid: 0, x: 0, y: 12.4, z: 3 };
function clip(mode) { G.mode = mode; assert(GM.rpPreview.start(fr, q), mode + ' replay starts'); const r = G.replay; GM.rpPreview.stop(); return +(q.t - r.fr[0].t).toFixed(2); }
T.load({ t3_rpPre: 1.5 });
assert.equal(clip('t3'), 1.5); assert.equal(clip('cpu'), T.def('l1_rpPre'));
T.load({ l1_rpPre: 1.2 });
assert.equal(clip('cpu'), 1.2); assert.equal(clip('t3'), 1.2, 'old profile: 3V3 inherits the 1V1 value');
T.load({ l1_rpPre: 1.2, t3_rpPre: 3 });
assert.equal(clip('cpu'), 1.2); assert.equal(clip('t3'), 3);
console.log('PASS: highlight replay keys split into 1V1 (l1_) and 3V3 (t3_); old profiles carry over, saves round-trip, replay timing follows its mode.');

// 这些键只在镜头设置的精彩回放页改（调参台不列）；共用的录像保留 / 强投回放门槛留在调参台
for (const k of KEYS.concat(['rpSide1', 'rpNear1'])) assert.equal(T.meta('l1_' + k).home, 'cam', 'l1_' + k + ' lives in camera settings');
for (const k of KEYS) assert.equal(T.meta('t3_' + k).home, 'cam', 't3_' + k + ' lives in camera settings');
for (const k of ['rpKeep', 'rpCtMin', 'rpCtP', 'rpCtMv', 'rpCtK']) assert(!T.meta('l1_' + k).home, 'l1_' + k + ' stays in 调参台');
console.log('PASS: per-mode replay keys are camera-settings only; shared rpKeep / rpCt* stay in 调参台.');
