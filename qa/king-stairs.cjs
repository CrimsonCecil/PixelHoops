const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
const ladder = ['one', 'two', 'three', 'four', 'five'];
const list = { innerHTML: '', querySelectorAll: () => [] };
const lives = { innerHTML: '' };
let saved = null;
const ctx = vm.createContext({
  window: { PH: {} },
  GM: { ARCH: Object.fromEntries(ladder.map((key, i) => [key, { name: 'Player-' + key, full: 'Full-' + key, ovr: 70 + i * 5 }])) },
  opts: { arch0: 'me', kreveal: 'hide' }, kingLadder: ladder, KING_LIVES: 3,
  kingSaved: () => saved, kingRoll: () => assert.fail('existing ladder should be retained'),
  kingLives: (n) => 'lives:' + n, show() {}, $: (id) => id === 'lk-list' ? list : lives
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/arcade.js'), 'utf8'), ctx);
ctx.vcl = ctx.window.PH.arcade.ratingClass;
vm.runInContext(source.match(/^  const kingId = .*$/m)[0], ctx);
vm.runInContext(source.slice(source.indexOf('  function kingLadderView()'), source.indexOf('  const KING_LIVES =')), ctx);
const render = () => { ctx.kingLadderView(); return list.innerHTML; };
let html = render();
assert.equal((html.match(/aria-current="step"/g) || []).length, 1);
assert.match(html, /king-rung-1" aria-current="step"/);
assert.equal((html.match(/class="lk-mystery"/g) || []).length, 5);
assert.doesNotMatch(html, /<canvas|Player-|Full-|<em>/, 'mystery opponents reveal no identity, portrait or numbered labels');
for (let stage = 0; stage < 5; stage++) {
  saved = { ladder, stage, retry: 0, open: false, lives: 2 };
  html = render();
  assert.equal((html.match(/aria-current="step"/g) || []).length, 1);
  assert.ok(html.includes('king-rung-' + (stage + 1) + '" aria-current="step"'));
  assert.equal((html.match(/<canvas/g) || []).length, stage, 'only defeated opponents are revealed');
  assert.equal((html.match(/class="lk-defeated"/g) || []).length, stage);
  assert.equal(lives.innerHTML, 'lives:2');
  saved.retry = 1;
  assert.equal((render().match(/<canvas/g) || []).length, stage + 1, 'retry reveals the current opponent');
}
saved.open = true;
assert.match(render(), /lk-rating rating-orange">90</);
assert.equal((render().match(/<canvas/g) || []).length, 5, 'show-opponents setting is preserved');
console.log('PASS: five hidden silhouettes, one current arrow, no numbered labels, progress/retry reveals and lives');

// 用正式赛季库抽签。跨年份仍是同一人，不能既当玩家又当对手，也不能重复闯关。
const PH = require('./replay-record.cjs').load(null, null, true);
const GM = PH.game, A = GM.ARCH, id = k => A[k].baseKey || k;
const draw = vm.createContext({ PH, GM, opts: { arch0: 'y1996CHI_jordan' } });
vm.runInContext('let seed = 17; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', draw);
vm.runInContext(source.slice(source.indexOf('  const KING_BANDS ='), source.indexOf('  function kingD(')) +
  '\nthis.pools = KING_BANDS.map((_, i) => kingPool(i)); this.roll = () => { kingRoll(); return kingLadder; };', draw);
const bands = [[70,77], [78,83], [84,88], [89,93], [94,99]];
for (const [i, pool] of draw.pools.entries()) {
  const [lo, hi] = bands[i], within = k => A[k].ovr >= lo && A[k].ovr <= hi;
  const ids = new Set(pool.map(a => a.id));
  assert.equal(ids.size, pool.length);
  assert(pool.every(a => within(a.key) && id(a.key) === a.id && A[a.id].team !== 'FA'));
  assert(GM.ROSTER.filter(k => within(k) && A[k].team !== 'FA').every(k => ids.has(k)));
  assert(ids.size > GM.featuredRoster.filter(within).length);
}
for (let n = 0; n < 300; n++) {
  const keys = draw.roll(), positions = keys.map(k => PH.T3.position(A[k]));
  assert.equal(new Set([draw.opts.arch0, ...keys].map(id)).size, 6);
  assert(keys.every((k, i) => A[k].ovr >= bands[i][0] && A[k].ovr <= bands[i][1]));
  assert(positions.every((p, i) => p !== positions[i-1] && positions.filter(v => v === p).length <= 2));
  draw.opts.arch0 = id(keys[n % 5]);
}
console.log('PASS: 斗牛五档人数', draw.pools.map(p => p.length).join(' / '), '，300 次抽签无重复、无越档。');
