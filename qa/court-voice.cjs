const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..'), read = (file) => fs.readFileSync(path.join(root, file));
const kinds = ['cut', 'pickComing', 'screen', 'open', 'seal', 'roll', 'pop', 'corner', 'goCut', 'goCorner', 'useScreen'];
const clips = new Map(kinds.map((kind) => [kind, read('vo/court/' + kind + '.mp3')]));
for (const [kind, data] of clips) {
  // 跳过可选的 ID3 标签，确认实际载荷是 MPEG Layer III，而非空文件或占位文本。
  const pos = data.toString('ascii', 0, 3) === 'ID3'
    ? 10 + data.subarray(6, 10).reduce((n, byte) => n * 128 + (byte & 127), 0) : 0;
  assert(data.length > pos + 1000 && data[pos] === 0xff && (data[pos + 1] & 0xe6) === 0xe2, kind + ': MP3 frame');
}
assert.equal(new Set([...clips.values()].map((data) => data.toString('base64'))).size, kinds.length, 'each phrase has its own clip');

const heard = [], reads = [], timers = new Map(), tick = () => new Promise(setImmediate), live = () => true;
let releaseCut, now = 0;
class AudioContext {
  state = 'running'; currentTime = 0; sampleRate = 24000;
  createGain() {
    const gain = { value: 0, setValueAtTime() {}, cancelScheduledValues() {}, linearRampToValueAtTime() {} };
    return { gain, connect() {} };
  }
  createBuffer() { return { getChannelData: () => new Float32Array(this.sampleRate) }; }
  createBufferSource() {
    return { connect(bus) { this.bus = bus; }, start() { heard.push(this); }, stop() { this.stopped = true; } };
  }
  decodeAudioData(bytes, ok) { ok({ data: Buffer.from(bytes), duration: 1 }); }
}
const ctx = vm.createContext({ AudioContext, performance: { now: () => now },
  setTimeout(fn, ms) { timers.set(fn, now + ms); return fn; }, clearTimeout(fn) { timers.delete(fn); },
  fetch: async (url) => {
    const file = url.split('?')[0];
    if (file === 'vo/manifest.json') return { ok: true, json: async () => JSON.parse(read(file)) };
    reads.push(file);
    if (file === 'vo/court/cut.mp3' && !releaseCut) await new Promise((ok) => { releaseCut = ok; });
    const b = read(file);
    return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
  }
});
ctx.window = ctx; ctx.__V__ = 'test';
vm.runInContext(read('js/audio.js').toString(), ctx);

module.exports = (async () => {
  const a = ctx.PH.audio;
  await new Promise((ok) => a.voWhenReady(ok));
  let valid = true;
  assert(a.courtVoice('cut', () => valid));
  valid = false; releaseCut(); await tick();
  assert.equal(heard.length, 0, 'lost opportunity while clip was loading');
  assert(await a.warmCourtVo()); assert(await a.warmCourtVo());
  assert.deepEqual(reads.slice().sort(), kinds.map((k) => 'vo/court/' + k + '.mp3').sort(), 'no duplicate clip fetch');

  for (const kind of kinds) {
    assert(a.courtVoice(kind, live)); await tick();
    const src = heard.at(-1); assert.deepEqual(src.buffer.data, clips.get(kind), kind + ': plays the matching clip');
    assert.equal(a.courtVoice('open', live), false, 'no overlapping calls');
    a.stopCourtVo(); assert(src.stopped);
  }
  const count = heard.length;
  assert(a.courtVoice('corner', live)); a.stopCourtVo(); await tick();
  assert.equal(heard.length, count, 'cancel pending speech on change of possession');

  assert(a.courtVoice('goCut', live)); await tick();
  const call = heard.at(-1);
  assert(a.vo('curry', 'make', 'pri')); assert(call.stopped, 'priority voice interrupts the court call');
  call.onended(); await tick();
  const player = heard.at(-1);
  assert.notEqual(player, call); assert.equal(player.bus, call.bus, 'calls use the player voice mixer');
  assert.equal(a.courtVoice('cut', live), false, 'late ended callback must not clear the new voice');
  now += 10000;
  for (const [fn, at] of timers) if (at <= now) { timers.delete(fn); fn(); }
  await tick();
  assert.equal(heard.at(-1), player, 'busy calls are dropped, not queued');
  a.stopCourtVo(); assert(!player.stopped, 'cancelling court messages leaves the player voice alone');
  a.voStop();

  for (const set of ['setVo', 'setSfx', 'setCall']) {
    assert(a.courtVoice('roll', live)); await tick();
    a[set](false); assert(heard.at(-1).stopped); assert.equal(a.courtVoice('roll', live), false);
    a[set](true);
  }
  assert(a.courtVoice('roll', live)); await tick();
  a.setPaused(true); assert(heard.at(-1).stopped); assert.equal(a.courtVoice('roll', live), false); a.setPaused(false);
  for (const bus of ['vo', 'master']) {
    a.setMix(bus, 0); assert.equal(a.courtVoice('roll', live), false); a.setMix(bus, 0.5);
  }
  console.log('PASS: 11 Mandarin court clips, live opportunity checks, priority, local cancellation, mixer and pause.');
})().catch((e) => { console.error(e); process.exitCode = 1; });
