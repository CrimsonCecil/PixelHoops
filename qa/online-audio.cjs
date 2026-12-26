const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = (name) => fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8');
const main = source('main');
function client(role) {
  const heard = [], ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
  ctx.window = ctx;
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'team3']) vm.runInContext(source(name), ctx);
  const { game, T3 } = ctx.PH;
  ctx.PH.audio = { play: (...args) => heard.push(['play', ...args]), vo: (...args) => heard.push(['vo', ...args]) };
  T3.start({ slots: ['curry', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map((arch) => ({ arch, role: 'cpu' })) });
  Object.assign(ctx, { GM: game, G: game.G, localSlot: -1, room: { role, active: true, links: new Map([[2, {}]]) } });
  vm.runInContext(main.slice(main.indexOf('  const NET_STATE'), main.indexOf('  function roomAction')) +
    '\nif (typeof resetRoomAudio === "function") resetRoomAudio();', ctx);
  return { ctx, game, heard };
}

const host = client('host'), guest = client('guest');
const relaySnapshot = () => JSON.parse(JSON.stringify(vm.runInContext('roomSnapshot()', host.ctx)));
host.game.t5.sfx('bounce');
host.game.t5.scoreBy(0, 3, 'shot');
host.game.t5.sfx('whistle');
assert.deepEqual(host.heard, [['play', 'bounce'], ['play', 'swish'], ['play', 'cheer'], ['vo', 'curry', 'three', undefined], ['play', 'whistle']]);
guest.ctx.snapshot = relaySnapshot();
assert.deepEqual(guest.heard, [], 'No guest simulation is needed');
vm.runInContext('roomState(snapshot)', guest.ctx);
assert.deepEqual(guest.heard, JSON.parse(JSON.stringify(host.heard)), 'Guest plays host events when applying the snapshot');
assert.equal(guest.game.G.score[0], 3);
guest.ctx.snapshot = relaySnapshot();
vm.runInContext('roomState(snapshot)', guest.ctx);
assert.equal(guest.heard.length, host.heard.length, 'The next snapshot must not replay old audio');
const G = host.game.G;
Object.assign(G, { phase: 'live', shotClock: 3, intro: null, chk: null, time: 10 });
Object.assign(G.fx, { hit: 0, slow: 0 });
G.players.forEach((p, i) => Object.assign(p, { ctrl: 'p1', x: (i % 3 - 1) * 3, y: i < 3 ? 4.5 : 9.5,
  hasBall: i === 0, action: null, stun: 0, vx: 0, vy: 0, z: 0 }));
Object.assign(G.ball, { holder: 0, dead: false, state: 'held', x: G.players[0].x, y: G.players[0].y, z: 1.2 });
host.ctx.PH.T3.T.nextPick = Infinity;
host.ctx.PH.T3.tick(1 / 60, {});
assert.deepEqual(host.heard.at(-1), ['play', 'tick2'], 'the authoritative 3V3 clock emits its three-second cue');
guest.ctx.snapshot = relaySnapshot(); vm.runInContext('roomState(snapshot)', guest.ctx);
assert.deepEqual(guest.heard.at(-1), ['play', 'tick2'], 'online guest hears the clock cue');
const count = guest.heard.length;
guest.ctx.snapshot = relaySnapshot(); vm.runInContext('roomState(snapshot)', guest.ctx);
assert.equal(guest.heard.length, count, 'the following network snapshot does not repeat the clock cue');
for (const attempt of [{v:'one'}, {v:'tomahawk'}, {posterFinish:true}, {brk:true}]) {
  const before = [host.heard.length, guest.heard.length];
  host.game.t5.scoreBy(0, 2, 'dunk', '', attempt);
  guest.ctx.snapshot = relaySnapshot(); vm.runInContext('roomState(snapshot)', guest.ctx);
  for (const [i, side] of [host, guest].entries()) {
    assert.deepEqual(side.heard.slice(before[i]).filter(e => e[1] === 'dunk'), [['play', 'dunk']]);
  }
}
console.log('PASS: online guests hear batched bounce, basket, voice, whistle and live clock cues once without simulating.');

// 绝杀只转发一个组合音效。客机无需靠自己的字幕计时再播第二段。
for (const [kind, cue] of [['shot','winSwish'],['dunk','winDunk']]) {
  Object.assign(G, { score: [20, 20], target: 21, needClear: false, phase: 'live', off: 0 });
  host.heard.length = guest.heard.length = 0;
  host.game.t5.scoreBy(0, 2, kind);
  for (let i=0; i<2; i++) {
    guest.ctx.snapshot = relaySnapshot();
    vm.runInContext('roomState(snapshot)', guest.ctx);
  }
  for (const side of [host, guest]) {
    const cues = side.heard.filter(([type, name]) => type === 'play' &&
      ['winImpact','winSwish','winDunk','swish','dunk','cheer','cheer2'].includes(name));
    assert.deepEqual(cues, [['play',cue]], '主客机各播一条含看台声的组合音效');
  }
}
console.log('PASS 联机绝杀进球声和重拍只转发一次。');
