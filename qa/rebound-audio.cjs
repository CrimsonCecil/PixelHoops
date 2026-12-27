// 篮板统计发生的那一刻才报归属。前后场、接稳与直接补篮都用同一套阵营规则。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = n => fs.readFileSync(path.join(__dirname, '../js', n + '.js'), 'utf8');
const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {} });
ctx.window = ctx;
for (const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','team5','manager','managercoach','managerrotation']) {
  const code = n === 'game' ? source(n).replace('PH.game = {', 'PH.updateBall = updateBall; PH.game = {') : source(n);
  vm.runInContext(code, ctx, { filename: n + '.js' });
}
const { PH } = ctx, { game, T3, manager } = PH, { G, t5: api } = game;
const heard = [], events = [];
PH.audio = { play(n) { heard.push(n); }, vo() {}, voPreload() {} };
const fromTeam = (winner, local) => local == null ? 'catch' : winner === local ? 'reboundGood' : 'reboundBad';
const cues = () => heard.filter(n => /^(catch|reboundGood|reboundBad|rebound|oreb|possLost|grab|interceptGood|interceptBad)$/.test(n));
const start = (local, teamControl = false, bench = null) => {
  const slots = ['lebron','curry','shaq','kobe','durant','jokic'].map((arch, i) =>
    ({ arch, role: !bench && i === local ? 'p1' : 'cpu' }));
  T3.start({ slots, local, teamControl, replay: false }, bench);
};
function board(p, offense, local, putback = false) {
  const team = p.tm, before = G.stats[p.id].reb;
  Object.assign(G, { off: offense, phase: 'live', time: 4, replay: null, chk: null, poss: null });
  for (const q of G.players) q.hasBall = false;
  Object.assign(G.ball, { dead: false, holder: -1, state: 'loose', wasShot: true, ...api.HOOP });
  heard.length = events.length = 0;
  if (putback) {
    p.r.oreb = p.r.rej = 1;
    game.K.pbPHi = game.K.pbPLo = 1;
    // 走实际抢板判定。未到手的球不能由测试直接触发补扣和播报。
    Object.assign(p,{x:1.1,y:api.HOOP.y,z:1.05,vx:-4.6,vy:0,vz:3.2,face:Math.PI,action:null});
    Object.assign(G.ball,{x:p.x,y:p.y,z:3.05,vx:0,vy:0,vz:-.4,lk:null,noPick:0,shot:null});
    PH.updateBall(1/120);
    assert(G.ball.shot?.pb && G.ball.shot.shooter===p.id);
  } else api.pickup(p);
  assert.equal(G.stats[p.id].reb, before + 1);
  assert.deepEqual(cues(), [fromTeam(team, local)], JSON.stringify({ team, offense, local, putback, heard }));
  if (G.mode === 't3' && team !== offense) assert.equal(G.poss.why, 'reb');
}
for (let i = 0; i < 3; i++) manager.choose(manager.get().pack[0]);
assert(manager.plan({ core: 0, attack: 'pick', defense: 'auto' }));
start(0, false, manager.begin().bench);
assert(G.players.every(p => p.ctrl === 'cpu'));
for (const id of [2, 5]) {
  const p = G.players[id];
  for (const offense of [0, 1]) board(p, offense, 0);
  board(p, p.tm, 0, true);
}
T3.stop();
for (const local of [0, 1]) for (const control of [false, true]) {
  start(local * 3, control);
  for (const id of [0, 3, 1, 4]) for (const offense of [0, 1]) board(G.players[id], offense, local);
  if (!control) {
    G.players[local * 3].ctrl = 'cpu';
    board(G.players[local * 3 + 1], 1 - local, local);
  }
  T3.stop();
}
start(-1);
board(G.players[3], 0, null);
T3.stop();
start(3);
game.setAudioSink((...event) => events.push(event));
const main = source('main');
const remote = vm.runInContext('(' + main.slice(main.indexOf('  function playRoomAudio('), main.indexOf('  function playRoomEffects(')) + ')',
  Object.assign(ctx, { GM: game, G }));
for (const offense of [0, 1]) for (const team of [0, 1]) {
  board(G.players[team * 3 + 2], offense, 1);
  assert.deepEqual(events.filter(([type]) => type === 'rebound' || type === 'poss'), [['rebound', team]]);
  for (const slot of [-1, 0, 3]) {
    ctx.localSlot = slot;
    heard.length = 0;
    remote(events);
    assert.deepEqual(cues(), [fromTeam(team, G.players[slot]?.tm)]);
  }
}
game.setAudioSink(null);
for (const { phase = 'live', replay = null, dead = false, wasShot = true } of
  [{ phase: 'check' }, { replay: {} }, { dead: true }, { wasShot: false }]) {
  Object.assign(G, { phase, off: 0, replay });
  Object.assign(G.ball, { holder: -1, state: 'loose', dead, wasShot });
  heard.length = 0;
  api.pickup(G.players[2]);
  assert(!heard.some(n => /^rebound|^oreb/.test(n)));
}
T3.stop();
for (const human of [0, 1]) {
  PH.T5.start({ home: 'LAL', away: 'BOS', human });
  for (const tm of [0, 1]) for (const offense of [0, 1]) board(G.players.find(p => p.tm === tm && !p.off), offense, human);
  PH.T5.stop();
}
console.log('PASS manager, putbacks, player/team control, AI takeover, spectators, network perspectives, dead balls, replays and 5v5.');
