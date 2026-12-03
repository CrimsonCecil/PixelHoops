// 用手柄读入、实际传球、整场录像编解码和播放器验证一次完整的操作复盘。
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const { load } = require('./replay-record.cjs'), codec = require('../js/tape.js');
const pad = () => ({ index: 0, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) });
const spots = [[-6.693, 10.956], [-2.549, 6.628], [1.532, 8.585], [-5.742, 10.914], [-.013, 6.892], [.268, 10.037]];
function match(via = 'stick', delayed = false) {
  const gp = pad(), P = load(gp), G = P.game.G;
  P.T3.start({ slots: ['shead', 'pgeorge', 'mobley', 'merrill', 'graves', 'landale'].map((arch, i) => ({ arch, role: i === 1 ? 'human' : 'cpu' })), local: 1, replay: false });
  Object.assign(G, { intro: null, phase: 'live', off: 0, needClear: false, score: [14, 19] });
  G.players.forEach((p, i) => Object.assign(p, { x: spots[i][0], y: spots[i][1], vx: 0, vy: 0, z: 0, action: null, stun: 0, hasBall: i === 1 }));
  Object.assign(G.ball, { state: 'held', holder: 1, dead: false, wasShot: false });
  const tick = () => { P.T3.tick(1 / 60, { 1: P.input.read3(G.players[1].hasBall, true) }); P.input.endTick(); };
  gp.axes[0] = .12; tick();
  if (delayed) G.players[1].stun = .15;
  gp.axes = via === 'auto' ? [0, 0, 0, 0] : [-.7, -.7, 0, 0];
  gp.buttons[1].pressed = true; gp.buttons[5].pressed = via === 'icon'; tick();
  gp.buttons[1].pressed = gp.buttons[5].pressed = false; gp.axes = [.85, .1, delayed ? 0 : .8, delayed ? 0 : -.3]; tick();
  for (let i = 0; i < 16; i++) tick();
  return P.TAPE.finish();
}
function viewer(tape) {
  const els = new Map(), doc = { getElementById(k) { if (!els.has(k)) els.set(k, { classList: { toggle() {} } }); return els.get(k); }, addEventListener() {} };
  const c = vm.createContext({ document: doc, PH: { TAPE: codec } }); c.window = c;
  vm.runInContext(fs.readFileSync(__dirname + '/../js/tapeview.js', 'utf8'), c);
  c.PH.tapeView.row = { name: '操作复盘', tape }; doc.getElementById('tape-controls').open = true;
  return { at(i) { c.PH.tapeView.index = i; c.PH.tapeView.t = tape.frames[i].t - tape.frames[0].t; doc.getElementById('tape-controls').ontoggle(); return c.tapeInfo().controls; },
    text: () => doc.getElementById('tape-controls-body').textContent };
}
async function test() {
  for (const [via, kind, to] of [['stick', 'bounce', 0], ['auto', 'bounce', 2], ['icon', 'chest', 2]]) {
    const tape = await codec.decode(await codec.encode(match(via))), events = tape.inputs, b = events.find(e => e.pad?.buttons.includes('B'));
    assert.equal(tape.meta.localSeat, 1); assert.equal(tape.passes.length, 1);
    const p = tape.passes[0]; assert.deepEqual([p.from, p.to, p.kind, p.via], [1, to, kind, via]); assert.equal(events[p.input], b);
    assert.equal(b.buttons, via === 'icon' ? 'B+RB' : 'B'); assert.equal(b.pad.buttons, b.buttons);
    assert.deepEqual(events[0].left, [0, 0]); assert.deepEqual(events[0].pad.left, [.12, 0], '摇杆死区前后分别记录');
    assert.equal(events.length, 3, '保持相同操作不重复写入'); assert(events.every(e => e.seat === 1));
    assert.equal(b.f, events[2].f, '短按和松开都在同一张画面之前'); assert(b.t < events[2].t);
    const ui = viewer(tape); assert.equal(ui.at(0).pass, null);
    const c = ui.at(b.f); assert.equal(c.recent[0].device.down[0], 'B'); assert.equal(c.recent[1].game.up[0], 'B');
    assert.equal(c.command.pad.buttons, b.buttons); assert(ui.text().includes(tape.meta.players[to]));
    assert.equal(ui.at(0).recent.length, 0, '倒拖不会带回未来的按键');
  }
  const q = match('stick', true), p = q.passes[0];
  assert(p.t - p.requested >= .1 && p.to === 0); assert(q.inputs[p.input].left[0] < 0 && q.inputs.at(-1).left[0] > 0, '延迟传球仍能追溯按键那一刻');
  const tail = q.inputs.at(-1); q.inputs.push({ ...tail, f: q.frames.length, t: q.frames.at(-1).t + .017, buttons: 'X' });
  const end = viewer(q); end.at(q.frames.length - 1); assert.match(end.text(), /末帧后.*按下 X/);
  const old = viewer({ meta: {}, frames: [{ t: 1, p: [], b: {}, s: {} }] }); assert.equal(old.at(0), null); assert.match(old.text(), /旧录像/);
  const gp = pad(), P = load(gp), G = P.game.G; gp.buttons[1].pressed = true;
  P.game.newGame({ mode: 'cpu', arch0: 'curry', arch1: 'lebron' }); P.game.tick(1 / 60); assert.equal(G.tape.inputs[0].pad.buttons, 'B');
  P.game.newGame({ mode: 'train' }); G.time = 1200; P.game.tick(1 / 60); assert.equal(G.tape.inputs.length, 0);
  P.T5.start({ home: 'BOS', away: 'DEN', human: 0 }); P.T5.tick(1 / 60);
  assert(G.tape.inputs.some(e => e.player != null && e.buttons === 'B'));
  P.T3.start({ slots: ['shead','pgeorge','mobley','merrill','graves','landale'].map((arch, i) => ({ arch, role: i < 2 ? 'human' : 'cpu' })), local: 0 });
  P.T3.tick(1 / 60, { 0: P.input.read3(false), 1: { mx: -.5, my: .5, k3: { RB: true, B: true } } });
  const remote = G.tape.inputs.find(e => e.seat === 1); assert.equal(remote.buttons, 'B+RB'); assert.equal(remote.pad, undefined, '只记录房主实际收到的远端指令');
  G.players[1].ctrl = 'cpu'; P.T3.tick(1 / 60, { 0: P.input.read3(false) }); assert.equal(G.tape.inputs.at(-1).player, null);
  console.log('PASS: short B vs RB+B, device vs effective sticks, sampled key edges, queued target, codec, past/future seek, old tape and 1V1/3V3/5V5.');
}
module.exports = { match };
if (require.main === module) test().catch(e => { console.error(e); process.exitCode = 1; });
