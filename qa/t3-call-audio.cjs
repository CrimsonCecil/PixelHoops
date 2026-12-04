// 真正的 3V3 要球状态与已入库 MP3：本机、旧快照、慢加载和静音分别验收。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { load } = require('./replay-record.cjs');
const PH = load(), { game, T3 } = PH, { G, t5: A } = game, { T } = T3;
const root = path.join(__dirname, '..'), file = f => fs.readFileSync(path.join(root, f));
const manifest = JSON.parse(file('vo/manifest.json'));
{
  game.seed(7);
  T3.start({ slots: ['edwards', 'curry', 'reaves', 'lebron', 'durant', 'giannis'].map((arch, i) => ({ arch, role: i === 1 ? 'cpu' : 'human' })), local: 0, replay: false, clock: 24 });
  const [h, s, teammate, d, weak, help] = G.players;
  Object.assign(G, { time: 10, intro: null, phase: 'live', off: 0, needClear: false });
  G.players.forEach((p, i) => Object.assign(p, { x: [0, 6.96, -6, -6, -6.3, -7][i], y: [4.8, 11.9, 8, 5, 7, 11][i],
    z: 0, hasBall: i === 0, vx: 0, vy: 0, speed: 0, stun: 0, action: null }));
  Object.assign(G.ball, { x: h.x, y: h.y, z: 1.1, state: 'held', holder: h.id, dead: false });
  Object.assign(T, { acquired: 8, callAt: 0, nextPick: 99, defTeam: 1, marks: new Map([[d, h], [weak, s], [help, teammate]]) });
  s.m3 = { m: 'spot', at: G.time }; s.r.three = 0.96;
  T3.tick(1 / 60, {});
  assert.equal(T3.teamAskFor(G, 0)?.kind, 'corner', '真正的电脑空位要球进入快照');
  assert.equal(G.teamAsk.from, s.id);
  const first = G.teamAsk;
  T3.tick(1 / 60, {});
  assert.equal(G.teamAsk, first, '同一个空位不逐帧重叫');
  assert.equal(T3.teamAskFor(G, 2), first, '同队无球真人也能收到');
  assert.equal(T3.teamAskFor(G, 3), null);
  assert.equal(T3.teamAskFor({ ...G, time: first.at + 1 }, 0), null, '过期快照不补播');
  T3.tick(1 / 60, { [teammate.id]: { ...A.zeroInp(), k3: { A: true } } });
  assert.equal(T3.teamAskFor(G, 0)?.kind, 'call', '无球点传球键仍然会有通用喊声');
  assert.equal(G.teamAsk.from, teammate.id);
}

let time = 0, freeRodman;
const played = [], decoded = [], oscillators = [], ticks = new Map(), flush = () => new Promise(setImmediate);
const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
const node = props => ({ ...props, connect(next) { return next; } });
class AudioContext {
  state = 'running'; currentTime = 1; sampleRate = 24000;
  createGain() { return node({ gain: param() }); }
  createBuffer() { return { getChannelData: () => new Float32Array(24000) }; }
  createBiquadFilter() { return node({ Q: {}, frequency: param() }); }
  createOscillator() { return node({ frequency: param(), start() { oscillators.push(this); }, stop() {} }); }
  createBufferSource() { return node({ start() { if (this.buffer.data) played.push(this); }, stop() { this.stopped = true; this.onended?.(); } }); }
  decodeAudioData(bytes, done) { const data = Buffer.from(bytes); decoded.push(data); done({ data, duration: bytes.byteLength / 5000 }); }
}
const ctx = vm.createContext({ AudioContext, performance: { now: () => time },
  setTimeout(fn, ms) { ticks.set(fn, time + ms); return fn; }, clearTimeout(fn) { ticks.delete(fn); },
  fetch: async url => {
    const f = url.split('?')[0];
    if (f === 'vo/manifest.json') return { ok: true, json: async () => manifest };
    if (f === 'vo/' + manifest.voices.rodman.court.s && !freeRodman) await new Promise(ok => { freeRodman = ok; });
    const data = file(f);
    return { ok: true, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
  }
});
ctx.window = ctx;
vm.runInContext(file('js/audio.js').toString(), ctx);
// Use the client frame hook itself, the same entry point for local play and room guests.
const client = file('js/main.js').toString();
assert(client.includes('let heardTeam'));
Object.assign(ctx, { G, screen: 'play', paused: false, localSlot: 0 });
ctx.PH.T3 = T3;
vm.runInContext(client.slice(client.indexOf('  let heardTeam'), client.indexOf('  function draw(dt)')), ctx);
const frame = () => vm.runInContext('playTeamAsk()', ctx);
const next = (kind, from) => { G.time += 0.01; G.teamAsk = { kind, from, to: 0, at: G.time }; };
function wait(ms) {
  time += ms;
  for (const [f, at] of ticks) if (at <= time) { ticks.delete(f); f(); }
}
(async () => {
  const audio = ctx.PH.audio;
  await new Promise(ok => audio.voWhenReady(ok));
  frame(); frame(); await flush();
  assert.equal(oscillators.length, 1, '手动要球一拍只播一次通用声');
  assert.equal(played.length, 0);
  for (const kind of ['pickComing', 'pop']) {
    next(kind, 1); frame(); frame(); await flush();
    const pack = manifest.voices.curry.court, row = pack.lines[kind];
    assert.deepEqual(played.at(-1).buffer.data, file('vo/' + pack.s).subarray(row.o * 120, (row.o + row.n) * 120), kind + ' 播的是实际球员的 MP3 切片');
  }
  assert.equal(played.length, 2); assert(played[0].stopped, '出掩护时可接替还没说完的来挡声');
  next('call', 2); frame(); await flush();
  assert.equal(oscillators.length, 1, '缺录要球不会盖过正在播放的句子');
  assert(!played[1].stopped);
  played[1].onended();
  G.players[1].arch = { key: 'rodman' };
  next('roll', 1); frame(); await flush();
  assert.equal(typeof freeRodman, 'function');
  wait(181); assert.equal(oscillators.length, 2, '冷加载太慢时通用声准时兜底');
  freeRodman(); await flush();
  assert.equal(played.length, 2, '晚到的录音不能叠在通用声上');
  G.teamAsk = null; ctx.localSlot = 3; next('call', 2); frame();
  assert.equal(oscillators.length, 2, '对手听不到战术声');
  ctx.localSlot = 0; audio.setCall(false); next('call', 2); frame();
  assert.equal(oscillators.length, 2, '要球喊声设置仍可关闭');
  audio.setCall(true); G.players[1].arch = { key: 'lebron' };
  const pack = manifest.voices.lebron.court, row = pack.lines.roll;
  const roll = file('vo/' + pack.s).subarray(row.o * 120, (row.o + row.n) * 120);
  await audio.warmPickVoices(['lebron']);
  assert(decoded.some(b => b.equals(roll)), '开球前解码真实的顺下录音');
  assert.equal(played.length, 2, '预解码不发声');
  assert(audio.vo('curry', 'taunt', 'pri')); await flush();
  const chatter = played.at(-1), earlierDecoded = decoded.length;
  assert.notEqual(chatter, played[1]);
  audio.vo('curry', 'dom', 'q');
  next('roll', 1); frame(); frame(); await flush();
  assert.equal(played.length, 4);
  assert.deepEqual(played.at(-1).buffer.data, roll, '赛中闲话占用时，詹姆斯仍实际说出顺下台词');
  assert.equal(decoded.length, earlierDecoded, '临场直接使用已经预解码的录音');
  assert(chatter.stopped && !ticks.size && oscillators.length === 2, '接替闲话并取消已排队的回应，声音不叠播');
  assert.equal(audio.vo('curry', 'taunt', 'pri'), null, '稍后的赛中闲话不能截断战术短句');
  const talking = played.at(-1);
  assert(audio.vo('curry', 'foulShot', 'pri')); await flush();
  const foul = played.at(-1);
  assert.notEqual(foul, talking);
  assert(talking.stopped, '犯规语音还能接替场上喊话');
  next('pop', 1); frame(); await flush();
  assert.equal(played.at(-1), foul); assert(!foul.stopped, '未播完的犯规语音不会被战术短句截断');
  console.log('PASS: real 3V3 requests, warm recorded clips, priority over chatter, foul priority, one cold fallback, and team / mute guards.');
})().catch(err => { console.error(err); process.exitCode = 1; });
