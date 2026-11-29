// CPU 1V1 自对局：超远三分 / 线外背身后仰 的出手选择（node qa/cpu-deep-three.cjs）
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const HOOP = { x: 0, y: 12.425 };

function run(who, vs, games) {
  const ctx = vm.createContext({ console, Date: class extends Date { static now() { return 7; } }, performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {} });
  ctx.window = ctx;
  ctx.PH = { input: { endTick() {}, read: () => ({}), introPressed: () => false } };
  for (const n of ['tune', 'render', 'roster', 'r5', 'game']) vm.runInContext(fs.readFileSync(path.join(root, 'js', n + '.js'), 'utf8'), ctx, { filename: n + '.js' });
  const gm = ctx.PH.game, shots = [];
  for (let g = 0; g < games; g++) {
    gm.seed(1000 + g * 7919);
    gm.newGame({ mode: 'cpu', arch0: vs, arch1: who, target: 21 });
    const G = gm.G;
    G.players[0].ctrl = 'cpu';
    Object.assign(G, { intro: null, tips: null });
    if (G.phase === 'intro') G.phase = 'live';
    let last = null;
    for (let i = 0; i < 60 * 900 && G.phase !== 'over'; i++) {
      gm.tick(1 / 60, () => ({}));
      const s = G.lastShot;
      if (s && s !== last) { last = s; if (s.who === 1 && s.zone !== 'ft') shots.push({ d: s.dist, pts: s.pts, v: s.v || s.name, clk: G.shotClock }); }
    }
  }
  return shots;
}

const pct = (a, b) => (b ? (100 * a / b).toFixed(1) : '0') + '%';
const brunson = run('brunson', 'derozan', 8);
const far = brunson.filter(s => s.pts === 3 && s.d >= 8.3 && s.clk > 7);
const farStep = far.filter(s => s.v === '后撤步跳投');
const near = brunson.filter(s => s.pts === 3 && s.d < 8.3);
console.log('brunson FGA', brunson.length, '8.3m+ early-clock threes', far.length, pct(far.length, brunson.length), 'stepbacks', farStep.length, '| threes < 8.3m', near.length);
assert(brunson.length > 80, 'games produce shots');
assert(farStep.length <= 1, 'CPU 不靠后撤步拉到 8.3 米外出手');
assert(far.length / brunson.length < 0.08, '进攻时间充足时超远三分占比低');
assert(near.length >= 5, '射程内的三分照投');

const barkley = run('barkley', 'derozan', 8);
const fades = barkley.filter(s => s.pts === 3 && /后仰/.test(s.v));
console.log('barkley fades', JSON.stringify(fades.map(s => [+s.d.toFixed(2), s.v, +(s.clk || 0).toFixed(1)])));
console.log('barkley FGA', barkley.length, 'threes', barkley.filter(s => s.pts === 3).length, 'post fades past the arc', fades.length);
assert(barkley.length > 80, 'games produce shots');
assert(fades.length <= 1, '三分差的背打手不在三分线外后仰');

const curry = run('curry', 'derozan', 6);
const curryFar = curry.filter(s => s.pts === 3 && s.d >= 8.3);
console.log('curry FGA', curry.length, '8.3m+ threes', curryFar.length);
assert(curryFar.length / curry.length > 0.04, '无限射程照样投超远');
console.log('cpu-deep-three ok');
