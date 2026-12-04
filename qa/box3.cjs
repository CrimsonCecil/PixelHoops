// 3V3 结算面板：Box / 9-Cat / 11-Cat / 高阶，两队各一段 + 头像 + 合计 + MVP
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
ctx.window = ctx;
vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'team3']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
}
const { game, T3 } = ctx.PH, G = game.G;
game.seed(7);
T3.start({ slots: ['curry', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map((arch) => ({ arch, role: 'cpu' })), target: 11, clock: 14, replay: false });
for (let i = 0; i < 60 * 900 && G.phase !== 'over'; i++) T3.tick(1 / 60, {});
assert.equal(G.phase, 'over', '3V3 game should finish');

const el = () => ({ innerHTML: '', textContent: '', addEventListener() {}, querySelectorAll: () => [] });
const E = { 'over-stats': el(), 'bx-note': el(), 'bx-bar': el(), n0: el(), n1: el() };
const painted = [];
Object.assign(ctx, { $: (id) => E[id], GM: game, G, localSlot: 0, A99: v => Math.round(v * 99), portrait: (cv) => painted.push(cv),
  document: { querySelectorAll: () => [...E['over-stats'].innerHTML.matchAll(/data-pid="(\d)"/g), ...E['bx-note'].innerHTML.matchAll(/data-pid="(\d)"/g)].map((m) => ({ getAttribute: () => m[1] })) },
  escH: (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  PH: Object.assign(ctx.PH, { audio: { play() {} } }) });
const main = fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8');
vm.runInContext(main.slice(main.indexOf('  const BX ='), main.indexOf('  function showOver')) + '\nthis.BX = BX; this.renderBox = renderBox; this.box3Data = box3Data;', ctx);

ctx.renderBox();
let h = E['over-stats'].innerHTML;
assert.equal((h.match(/data-testid="b3-row-/g) || []).length, 6, 'six player rows');
assert.match(h, /b3-team-0[\s\S]*b3-team-1/, 'home section before away');
assert.equal(painted.length, 7, 'six row avatars + MVP avatar painted');
assert.match(E['bx-note'].innerHTML, /全场最佳/);
const D = ctx.box3Data();
for (const t of [0, 1]) {
  assert.equal(D.tot[t].pts, G.score[t], 'team ' + t + ' total points match score');
  assert.equal(D.tm[t].reduce((s, p) => s + D.P[p.id].pts, 0), G.score[t]);
}
assert.equal(D.mvp.tm, G.winner, 'MVP comes from the winning team');
assert.doesNotMatch(h, /胜项/, 'Box view has no category column');
// 默认 Box：保留关键数据；开启罚球时显示罚球与犯规。
for (const c of ['得分', '投篮', '三分', '罚球', '犯规', '助攻', '篮板', '抢断', '盖帽', '失误', 'GmSc']) assert.ok(h.includes('>' + c + '<'), 'Box column ' + c);
for (const c of ['晃倒', '完美', '必杀', '扣篮', '内线']) assert.ok(!h.includes('>' + c + '<'), 'Box view drops arcade column ' + c);
assert.equal((h.slice(0, h.indexOf('</thead>')).match(/<th[\s>]/g) || []).length, 12, 'Box includes two foul columns');
for (const tm of [0, 1]) for (const k of ['ftm', 'fta', 'pf']) {
  assert.equal(D.tot[tm][k], D.tm[tm].reduce((n, p) => n + (G.stats[p.id][k] || 0), 0));
}
// 助攻列值与 G.stats 一致；MVP 行带助攻
const astCells = [...h.matchAll(/data-testid="b3-row-(\d)"[\s\S]*?<\/tr>/g)].map((m) => [+m[1], m[0]]);
for (const [id, row] of astCells) assert.ok(row.includes('>' + (G.stats[id].ast || 0) + '<'), 'row ' + id + ' shows its assist total');
assert.match(E['bx-note'].innerHTML, /助/, 'MVP line includes assists');
// GmSc 含 0.7×助攻，MVP 按此选出
for (const p of G.players) {
  const x = G.stats[p.id], want = (x.pts || 0) + 0.4 * x.fg - 0.7 * x.fga - 0.4 * ((x.fta || 0) - (x.ftm || 0)) + 0.7 * x.oreb + 0.3 * x.dreb + x.stl + 0.7 * x.blk - 0.4 * (x.pf || 0) - x.tov + 0.7 * (x.ast || 0);
  assert.ok(Math.abs(D.P[p.id].gms - want) < 1e-9, 'GmSc includes 0.7 per assist for ' + p.arch.name);
}
const best = D.tm[D.win].reduce((b, p) => (!b || D.P[p.id].gms > D.P[b.id].gms ? p : b), null);
assert.equal(D.mvp, best, 'MVP is the winning-team GmSc leader');
G.fouls = false; ctx.renderBox();
assert.doesNotMatch(E['over-stats'].innerHTML, />罚球<|>犯规</, 'no foul columns when the rule is off');
console.log('PASS: 3V3 Box view: six players, optional FT/PF columns, team totals match the score (' + G.score.join(':') + '), and MVP counts assists.');

ctx.BX.view = '11cat'; ctx.BX.adv = true; ctx.renderBox();
h = E['over-stats'].innerHTML;
for (const c of ['FG%', '3PM', '助攻', '晃倒', '扣篮', 'TS%', 'USG%', 'GmSc', '胜项']) assert.ok(h.includes('>' + c + '<'), '11-Cat + 高阶 column ' + c);
ctx.BX.view = '9cat'; ctx.BX.adv = false; ctx.renderBox();
h = E['over-stats'].innerHTML;
for (const c of ['FG%', '3P%', '3PM', '得分', '篮板', '助攻', '抢断', '盖帽', '失误', '胜项']) assert.ok(h.includes('>' + c + '<'), '9-Cat column ' + c);
assert.equal((h.slice(0, h.indexOf('</thead>')).match(/<th[\s>]/g) || []).length, 11, '9-Cat is player column + 9 categories + 胜项');
const usg = D.tm[0].reduce((s, p) => s + (D.P[p.id].usg || 0), 0);
assert.ok(Math.abs(usg - 1) < 1e-9 || D.tot[0].fga + D.tot[0].tov === 0, 'team USG% sums to 100%');
console.log('PASS: 3V3 11-Cat + 高阶 shows category wins and advanced columns; team USG% sums to 100%.');
