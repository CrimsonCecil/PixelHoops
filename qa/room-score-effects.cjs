// 同一局哈特 vs 卡姆、同一随机种子和 20 Hz 节奏；对比三分后的状态与事件总字节。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const source = n => fs.readFileSync(path.join(__dirname, '../js/' + n + '.js'), 'utf8');
const main = source('main'), clone = x => JSON.parse(JSON.stringify(x));
function client(role, compact) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, structuredClone });
  ctx.window = ctx;
  for (const n of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game']) vm.runInContext(source(n), ctx);
  const GM = ctx.PH.game, G = GM.G, room = { role, active: true, links: new Map([[1, {}]]), route: 'turn', fxRound: compact ? 1 : 0 };
  const heard = [], messages = [];
  ctx.PH.audio = { play: n => heard.push(n), vo() {} };
  ctx.PH.input = { read: GM.t5.zeroInp, endTick() {} };
  GM.seed(7); GM.newGame({ mode: '2p', arch0: 'hart', arch1: 'camjohnson' });
  Object.assign(G, { intro: null, phase: 'live' }); G.score[1] = 2;
  const rooms = { relaying: () => false, deltaOk: () => true, congested: () => false, broadcast: m => messages.push(clone(m)) };
  Object.assign(ctx, { GM, G, room, rooms, localSlot: role === 'host' ? 0 : 1, netFrame: 0, netSent: 0 });
  const run = code => vm.runInContext(code, ctx);
  run(main.slice(main.indexOf('  const NET_STATE'), main.indexOf('  function roomAction')) +
      main.slice(main.indexOf('  function flushRoomState()'), main.indexOf('  function aiAllowed()')) + '\nresetRoomAudio();');
  return { GM, G, ctx, rooms, messages, heard, run };
}
function trial(compact) {
  const h = client('host', compact), g = client('guest', compact);
  function tick() {
    h.GM.tick(1 / 60, h.GM.t5.zeroInp);
    if (compact) g.GM.roomParticles.step(1 / 60);
    h.run('++netFrame; flushRoomState()');
  }
  let stateSeq = 0, effectsSeq = 0;
  function deliver(m) {
    g.ctx.msg = clone(m);
    if (m.type === 'state') { g.run('roomState(netMerge(msg.state))'); m.seq = ++stateSeq; }
    else { g.run('playRoomEffects(msg)'); m.round = 1; m.seq = ++effectsSeq; }
  }
  for (let i = 0; i < 30; i++) { tick(); h.messages.splice(0).forEach(deliver); }
  h.GM.t5.scoreBy(1, 3, 'shot', '三分');
  let bytes = 0, firstBatch = 0, eventBytes = 0, goalEvents = 0;
  for (let i = 0; i < 120; i++) {
    tick();
    for (const m of h.messages.splice(0)) {
      deliver(m);
      const size = Buffer.byteLength(JSON.stringify(m)); bytes += size;
      if (i < 3) firstBatch += size;
      if (m.type === 'effects') {
        eventBytes += size;
        goalEvents += m.particles.filter(e => e[0] === 'confetti').length;
      } else if (compact) {
        assert(!m.state.audio && !m.state.fx?.parts && !m.state.fx?.confetti);
      }
    }
    if (i === 2 && compact) {
      assert.equal(g.G.score[1], 5);
      assert.equal(g.G.fx.confetti.length, h.G.fx.confetti.length);
      assert(g.G.fx.parts.length > 0 && g.G.fx.confetti.length > 0);
    }
  }
  assert.deepEqual(clone(g.G.score), clone(h.G.score));
  assert.deepEqual(g.heard, h.heard);
  assert.equal(g.heard.filter(s => s === 'swish').length, 1);
  if (compact) { assert.equal(goalEvents, 1); assert.equal(g.G.fx.confetti.length, 0); }
  return { bytes, firstBatch, eventBytes };
}
const legacy = trial(false), compact = trial(true);
console.log('三分后两秒：', { legacy, compact });
assert(compact.bytes < legacy.bytes / 2, '包括独立可靠事件的总流量应至少减半');
assert(compact.firstBatch < legacy.firstBatch / 2, '进球瞬间也不再出现大包');
