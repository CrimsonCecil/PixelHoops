// 精彩回放按原始比赛帧重放球声，不能重新触发比赛或联机事件。
const assert = require('node:assert/strict');
const { load } = require('./replay-record.cjs');
const P = load(), gm = P.game, G = gm.G, A = gm.t5, heard = [];
P.audio = { play: n => heard.push(n) };

function jumper(seed, expected, skip = false) {
  gm.newGame({ mode: '2p', arch0: 'curry', arch1: 'lebron', target: 21, fouls: false });
  gm.giveBall();
  const [p, d] = G.players;
  d.off = true;
  Object.assign(p, { x: 0, y: P.render.HOOP.y - 5, vx: 0, vy: 0 });
  gm._dbg.startShot(p, A.zeroInp(), 'a1', 'set');
  gm.seed(seed);
  gm._dbg.releaseShot(p, 0.22, 'shot');
  A.trackReplay();
  for (let i = 0; i < 180 && G.phase === 'live'; i++) gm.tick(1 / 120);
  assert.equal(G.phase, 'dead');
  assert(!heard.includes('release'), '实况未叠加慢镜头出手声');
  G.hlQ = { t: G.lastMakeAt, pid: 0, ...P.render.HOOP };
  for (let i = 0; i < 300 && !G.replay; i++) gm.tick(1 / 120);
  assert(G.replay);
  assert(G.tape.frames.every(f => !f.sounds), '存盘录像格式不变');
  const score = G.score.slice(), time = G.time;
  heard.length = 0;
  const net = [];
  gm.setAudioSink((...ev) => net.push(ev));
  for (let i = 0; i < 2000 && G.replay; i++) {
    if (skip && G.replay.age > 1) G.replay.skip = true;
    gm.tick(i % 3 ? 1 / 120 : 1 / 24);
    if (G.replay && G.replay.wipeIn < 0.5) assert.equal(heard.length, 0);
  }
  gm.setAudioSink(null);
  assert(!G.replay);
  assert.deepEqual(heard, expected);
  assert.deepEqual(net, []);
  assert.deepEqual(G.score, score);
  assert.equal(G.time, time);
  heard.length = 0;
}
jumper(1, ['release', 'rim', 'swish', 'bounce']);
jumper(9, ['release', 'swish', 'bounce']);
jumper(1, ['release'], true);

for (const five of [false, true]) {
  if (five) P.T5.start({ home: 'BOS', away: 'DEN', human: -1 });
  else P.T3.start({ slots: ['curry', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map(arch => ({ arch, role: 'cpu' })) });
  const R = P.render5.rpl;
  for (let i = 0; i < 150; i++) {
    G.time = i / 100;
    if (!i) A.sfx('pass');
    if (i === 1) A.sfx('catch');
    if (i === 51) { A.sfx('board'); A.sfx('rim'); A.sfx('tick'); A.sfx('foulWhistle'); }
    if (i === 52) A.sfx('rim');
    if (i === 60) A.sfx('winDunk');
    if (five) R.rec(); else A.trackReplay();
  }
  const q = { t: 0.6, pid: 0, did: 1, ...P.render.HOOP };
  if (five) { R.mk = q; R.start(); assert(R.on); }
  else { G.hlQ = q; G.phase = 'dead'; G.phaseT = 0.5; A.trackReplay(); assert(G.replay); }
  heard.length = 0;
  for (let i = 0; i < 1000 && (five ? R.on : G.replay); i++) {
    if (five) P.T5.tick(0.05); else P.T3.tick(0.05);
  }
  assert.deepEqual(heard, ['pass', 'catch', 'board', 'rim', 'rim', 'dunk']);
}
console.log('PASS 1V1 碰框进、空心、跳过，3V3 / 5V5 首帧、跨帧、多次碰框、扣篮和提示音隔离');
