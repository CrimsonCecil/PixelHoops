const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../js/render.js'), 'utf8');
const calls = [];
const ctx = vm.createContext({
  PH: { PT: { SIZE: 13 } }, STB: { w1: 30, h1: 2, gap: 3 }, ctx: {},
  stamBar: (...args) => calls.push(args),
  nameFoot: p => ({ x: p.id * 80 + 40, y: 50 }),
  nameBounds: (c, a, x, y) => ({ x0: x - 20, x1: x + 20, y0: y - 2, y1: y + 11 }),
  curName: (c, a, x, y) => ({ x0: x - 20, x1: x + 20, y0: y - 2, y1: y + 11 })
});
vm.runInContext(source.slice(source.indexOf('  function staminaOn('), source.indexOf('  function camera3(')), ctx);
const players = Array.from({ length: 6 }, (_, id) => ({ id, tm: id < 3 ? 0 : 1, ring: id === 0, arch: {}, col: {}, stam: id * 20 }));
const G = { players, mode: 'cpu', vopt: {}, time: 1, ball: { state: 'held', holder: 0 } };
const visible = () => players.filter(p => ctx.staminaOn(p, G, false)).map(p => p.id);
G.players = players.slice(0, 2);
for (const mode of ['cpu', '2p']) {
  G.mode = mode;
  assert.ok(G.players.every(p => ctx.staminaOn(p, G, false)), mode + ' shows both players');
}
G.players = players; G.mode = 't3'; players[3].opp = players[0];
assert.deepEqual(visible(), [0], '3v3 shows only local player when holding ball');
players[4].opp = players[1]; G.ball.holder = 1;
assert.deepEqual(visible(), [0], '3v3 keeps only local player after pass to teammate');
G.ball.holder = 4; players[0].opp = players[4];
assert.deepEqual(visible(), [0], '3v3 keeps only local player on opponent possession');
for (const state of ['pass', 'shot', 'loose']) {
  G.ball.state = state; assert.deepEqual(visible(), [0], '3v3 keeps local player during ' + state);
}
G.ball.state = 'held'; G.ball.holder = 99;
assert.deepEqual(visible(), [0], '3v3 does not depend on ball holder');
players[0].ring = false; players[2].ring = true;
assert.deepEqual(visible(), [2], '3v3 follows local ring slot');
for (const key of ['off', 'dummy']) {
  players[2][key] = true; assert.ok(!ctx.staminaOn(players[2], G, false)); players[2][key] = false;
}
G.intro = {}; assert.deepEqual(visible(), []); G.intro = null;
G.vopt.stamina = false; assert.deepEqual(visible(), []); G.vopt.stamina = true;
assert.equal(ctx.staminaOn(players[2], G, true), false, 'hidden in replay');
ctx.teamNameTags(players, 200, G);
assert.equal(calls.length, 1);
assert.deepEqual(calls.map(c => c[5]), [40], 'uses existing local player stamina');
assert.ok(calls.every(c => c[3] === 30 && c[4] === 2), 'reuses compact bar dimensions');
G.vopt.stamina = false; ctx.teamNameTags(players, 200, G); assert.equal(calls.length, 1);

// Use the game's real holder and matchup lookup, including a switch where the nearest
// opponent is no longer the on-ball defender. Manager seats have no local ring.
const sim = require('./replay-record.cjs').load();
ctx.PH.T3 = sim.T3;
const live = Object.assign(sim.game.G, G, { phase:'live', off:0, vopt:{}, intro:null, replay:null });
sim.T3.T.manager = {};
for (const p of players) { p.ring = false; p.arch.key = 'test' + p.id; }
function managerBars(...ids) {
  calls.length = 0;
  ctx.teamNameTags(players, 200, live);
  assert.deepEqual(calls.map(c => c[5]).sort((a,b) => a-b), ids.map(i => players[i].stam));
  assert.ok(calls.every(c => c[3] === 30 && c[4] === 2));
}
live.ball.holder = 0;
players[0].opp = players[5];
managerBars(0, 3);
live.ball.holder = 1;
managerBars(1, 4);
players[4].opp = players[2]; players[5].opp = players[1];
managerBars(1, 5);
live.off = 1; live.ball.holder = 4; players[0].opp = players[4];
managerBars(0, 4);
const oldKey = calls[0][6];
players[0].arch = {key:'substitute'};
managerBars(0, 4);
assert.notEqual(calls[0][6], oldKey, 'a substitute does not inherit the old stamina trail');
ctx.nameFoot = () => ({x:80, y:1});
managerBars(0, 4);
assert.ok(Math.abs(calls[0][2] - calls[1][2]) >= 19, 'overlapping feet leave space for both bars and names');
ctx.W = 300; ctx.H = 220;
ctx.ctx.canvas = {getBoundingClientRect: () => ({left:10, top:20, width:600, height:440})};
ctx.document = {getElementById: () => ({getBoundingClientRect: () => ({left:110, right:230, width:120, top:380})})};
ctx.nameFoot = p => ({x:p.id === 0 ? 80 : 190, y:185});
managerBars(0, 4);
assert.ok(calls[0][2] + 18 < 180 && calls[1][2] > 180, 'only the tag over the manager controls moves up');
for (const state of ['pass','shot','loose']) { live.ball.state = state; managerBars(); }
live.ball.state = 'held'; live.ball.holder = 99; managerBars();
live.ball.holder = 4;
for (const field of ['intro','replay']) { live[field] = {}; managerBars(); live[field] = null; }
ctx.PH.tapeView = {open:true}; managerBars(); ctx.PH.tapeView.open = false;
live.phase = 'check'; managerBars(); live.phase = 'live';
live.vopt.stamina = false; managerBars(); live.vopt.stamina = true;
sim.T3.T.manager = null; managerBars();
console.log('PASS: duel bars, local-only 3v3, manager holder and matchup, switches, substitutions, spacing, dead balls, replay and visibility.');
