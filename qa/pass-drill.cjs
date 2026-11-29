// 截传训练：电脑反复传球、每回合自动重开、每次给出没截到的原因（截下概率 / 物理没够到）
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const ctx = vm.createContext({ console, performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {} });
ctx.window = ctx;
vm.runInContext('Date.now = () => 7; let randomSeed = 11; Math.random = () => ((randomSeed = (Math.imul(randomSeed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5'])
  vm.runInContext(fs.readFileSync(path.join(root, 'js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
const gm = ctx.PH.game, G = gm.G, dt = 1 / 60;
const verbose = process.argv.includes('-v');

// chase：防守人朝球跑（按住冲刺），否则站着不动
function run(cfg, n, opt = {}) {
  G.train.role = 'pass';
  G.train.drills.pass = Object.assign({}, gm.DRILLS.pass.cfg, cfg);
  gm.newGame({ mode: 'train', arch0: opt.me || 'kawhi', arch1: opt.pa || 'lebron', target: 9999 });
  gm.seed(opt.seed || 5);
  assert.equal(gm.drillOf().name, '截传训练');
  assert.equal(G.players.length, 3, 'receiver joins the drill');
  const out = [];
  let frames = 0;
  while (out.length < n && frames++ < 60 * 12 * n) {
    gm.tick(dt, (p) => {
      const z = gm.t5.zeroInp(), b = G.ball;
      if (!opt.chase || b.state !== 'pass') return z;
      const dx = b.x - p.x, dy = b.y - p.y, l = Math.hypot(dx, dy) || 1;
      return { ...z, mx: dx / l, my: dy / l, sprint: true };
    });
    const S = G.train.dr.st;
    if (S.n > out.length) { const e = S.last[0]; out.push(e); if (verbose) console.log(JSON.stringify(cfg), e.cat, e.why, '|', e.det, '|', e.name); }
  }
  assert.equal(out.length, n, 'pass drill keeps looping');
  return out;
}
const all = [];
for (const kind of ['chest', 'bounce', 'lob']) for (const pos of ['deny', 'lane', 'help']) {
  all.push(...run({ kind, pos, gap: 0 }, 4, { chase: true }));
  all.push(...run({ kind, pos, gap: 2.5 }, 2));
}
all.push(...run({ kind: 'mix', to: 'corner', from: 'wing', side: 'R' }, 4, { chase: true }));
all.push(...run({ kind: 'lob', pos: 'lane', gap: 0 }, 3, { me: 'curry' }));
const cats = {}; for (const e of all) cats[e.cat] = (cats[e.cat] || 0) + 1;
console.log('verdicts', JSON.stringify(cats));
for (const e of all) { assert(['ok', 'rate', 'phys'].includes(e.cat), e.cat); assert(e.why && e.det && e.name, 'every rep explains itself'); }
for (const c of ['ok', 'rate', 'phys']) assert(cats[c] > 0, 'reached category ' + c);
assert(all.filter((e) => e.cat !== 'phys').every((e) => /截下概率 \d+%/.test(e.det)), 'reached reps show the probability');
assert(all.some((e) => /^没够到 \d+ 厘米/.test(e.why)), 'far reps show the gap');
assert(all.some((e) => e.why === '球从头顶过去'), 'lob over the defender reported');
console.log('pass drill OK', all.length, 'reps');

// 设置对象每回合保持同一个；离开截传训练后接球人退场
const C = gm.drillCfg('pass'); gm.drillRep();
assert.equal(gm.drillCfg('pass'), C, 'drill settings object survives restarts');
C.prep = 0.7; gm.drillRep(); assert.equal(G.train.dr.rep.C.prep, 0.7, 'slider edits reach the next rep');
C.rcv = 'klay'; gm.drillRep(); assert.equal(G.players[2].arch.key, 'klay', 'receiver pick applies');
G.train.role = 'block'; gm.applyTrain(); gm.trainReset();
assert.equal(G.players.length, 2, 'receiver leaves outside the pass drill');
for (let i = 0; i < 120; i++) gm.tick(dt, () => gm.t5.zeroInp());
console.log('drill settings + receiver OK');

// 假人跟防 / 全力防守模式切到截传训练：接球人不跑假人 AI（以前找不到对位人报错）
for (const dummy of ['follow', 'block', 'ai']) {
  G.train.role = 'off'; G.train.dummy = dummy; gm.applyTrain();
  G.train.role = 'pass'; G.train.drills.pass = Object.assign({}, gm.DRILLS.pass.cfg); gm.applyTrain(); gm.trainReset();
  for (let i = 0; i < 60 * 4; i++) gm.tick(dt, () => gm.t5.zeroInp());
}
G.train.dummy = 'stand';
// 侧翼传侧翼：传球人在对面侧翼
G.train.drills.pass = Object.assign({}, gm.DRILLS.pass.cfg, { from: 'wing', to: 'wing' }); gm.drillRep();
assert(G.players[1].x * G.players[2].x < 0 && Math.abs(G.players[1].x) > 4, 'wing-to-wing passer stands on the opposite wing');
console.log('dummy modes + wing-to-wing OK');
