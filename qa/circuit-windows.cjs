// 两个独立页面共享本机赛程：查看/续打不抢占，过期的开赛、重开和赛果不能覆盖更新的战绩。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'history-data', 'history-skills', 'history', 'game', 'circuit'].map(n =>
  new vm.Script(fs.readFileSync(path.join(__dirname, '../js', n + '.js'), 'utf8'), { filename: n + '.js' }));
function tab(storage) {
  const c = vm.createContext({ localStorage: storage }); c.window = c;
  for (const s of src) s.runInContext(c);
  return c.PH.circuit;
}
function fill(c) {
  for (const i of [0, 1, 2]) { assert.ok(c.openPack(i)); assert.ok(c.pick(i, c.get().packs[i][0])); }
}
function disk() {
  let value = null, writes = 0;
  return { getItem: () => value, setItem: (k, v) => { value = v; writes++; }, writes: () => writes };
}
const d = disk(), a = tab(d), b = tab(d), c = tab(d);
assert.equal(d.writes(), 0);
assert.ok(a.openPack(0));
assert.equal(b.openPack(0), false, 'stale tab observes another tab already paid');
assert.ok(b.openPack(0));
assert.equal(d.writes(), 1, 'reopening pays nothing');
assert.equal(JSON.stringify(a.get().packs[0]), JSON.stringify(b.get().packs[0]));
const offered = a.get().packs[0];
fill(a);
assert.equal(b.pick(0, offered[1]), false, 'late pick does not overwrite signed player');
assert.equal(b.get().picks[0], offered[0]);
const writes = d.writes();
const cfg = a.begin();
assert.equal(b.begin(), null, '旧路线不能不经预览就上场');
assert.equal(c.openPack(2), false, '旧的阵容选择不能改掉已开赛的队伍');
assert.ok(b.begin());
assert.equal(d.writes(), writes + 1, '再次打开相同赛前点不抢占也不写盘');
const stats = [{ pts: cfg.target, oreb: 5 }, {}, {}];
assert.ok(a.finish(0, [cfg.target, 0], stats).win);
const won = d.getItem();
assert.equal(c.reset(), false, '另一个页面赢球后，过期的重开被拒绝');
assert.equal(b.finish(1, [0, cfg.target], [{ oreb: 99 }, {}, {}]).conflict, true);
assert.equal(b.finish(1, [0, cfg.target], stats), null);
assert.equal(d.getItem(), won);
assert.equal(b.get().stage, 1);
assert.equal(b.get().teamTotals.games, 1);
assert.equal(b.get().teamTotals.stats.oreb, 5, '过期窗口的技术统计也不能写入');

// 同一站重开，也必须识别为另一届。
assert.equal(a.reset(), true);
fill(a);
const fresh = a.begin(), old = tab(d);
assert.ok(old.begin());
assert.equal(a.reset(), true); fill(a); assert.ok(a.begin());
old.sync();
assert.equal(old.finish(0, [fresh.target, 0]).conflict, true);
assert.equal(JSON.parse(d.getItem()).stage, 0);

for (const store of [
  { getItem: () => { throw Error('read'); }, setItem: () => { throw Error('write'); } },
  { getItem: () => null, setItem: () => { throw Error('quota'); } },
]) {
  const offline = tab(store);
  fill(offline);
  for (let i = 0; i < 5; i++) { const g = offline.begin(); assert.ok(offline.finish(0, [g.target, 0]).win); }
  assert.equal(offline.get().titles, 1); assert.equal(offline.get().persistent, false);
}
console.log('PASS: 双窗口不抢占、过期写入与同队重开保护；禁止存储时仍可打完五站。');
