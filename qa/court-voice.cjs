// 取已有球员包的真实 MP3 片段作内存路由夹具；不会写入音频，也不把这些旧台词当作新录制的口令。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f));
const cast = JSON.parse(read('vo/manifest.json')), script = JSON.parse(read('vo/court-lines.json'));
const kinds = Object.keys(script.calls), keys = ['rodman', 'durant', 'pgeorge'], first = keys[0];
const uiDefaults = read('js/main.js').toString().match(/const COURT_LINES = (\{[^;]+\});/);
assert.deepEqual(JSON.parse(JSON.stringify(vm.runInNewContext('(' + uiDefaults[1] + ')'))), script.calls);
assert.equal(cast.voices.rodman.voice, 'fenrir');
assert.equal(cast.voices.durant.voice, cast.voices.pgeorge.voice);
assert.notEqual(script.players.durant.calls.pop, script.players.pgeorge.calls.pop);
const sprites = new Map(), clips = new Map();
for (const key of keys) {
  const player = cast.voices[key], original = read('vo/' + player.s), rows = Object.values(player.lines).flat();
  const lines = {}, parts = [], s = 'court/p/' + key + '-fixture.mp3'; let o = 0;
  for (const [i, kind] of kinds.entries()) {
    const r = rows[i], data = original.subarray(120 * r.o, 120 * (r.o + r.n));
    assert.equal(data.length, 120 * r.n);
    lines[kind] = { f: key + '_court_' + kind + '.mp3', t: r.t, n: r.n, o }; o += r.n;
    parts.push(data); clips.set(key + ':' + kind, data);
  }
  player.court = { voice: player.voice, model: 'gemini-2.5-flash-preview-tts', s, frames: o, lines };
  sprites.set('vo/' + s, Buffer.concat(parts));
}
// 音色错配和只有系统音的条目不能进入播放索引。
cast.voices.nash.court = { ...cast.voices.rodman.court };
cast.voices.shead.court = { ...cast.voices.rodman.court, voice: cast.voices.shead.voice, model: 'system' };
delete cast.voices.curry.court;   // 固定缺录场景，不依赖真实录制队列是否已轮到库里
const heard = [], reads = [], timers = new Map(), tick = () => new Promise(setImmediate), live = () => true;
let firstRead, now = 0;
class AudioContext {
  state = 'running'; currentTime = 0; sampleRate = 24000;
  createGain() {
    const gain = { value: 0, setValueAtTime() {}, cancelScheduledValues() {}, linearRampToValueAtTime() {} };
    return { gain, connect() {} };
  }
  createBuffer() { return { getChannelData: () => new Float32Array(this.sampleRate) }; }
  createBufferSource() { return { connect(bus) { this.bus = bus; }, start() { heard.push(this); }, stop() { this.stopped = true; } }; }
  decodeAudioData(bytes, ok) { ok({ data: Buffer.from(bytes), duration: 1 }); }
}
const ctx = vm.createContext({ AudioContext, performance: { now: () => now },
  setTimeout(fn, ms) { timers.set(fn, now + ms); return fn; }, clearTimeout(fn) { timers.delete(fn); },
  fetch: async url => {
    const f = url.split('?')[0];
    if (f === 'vo/manifest.json') return { ok: true, json: async () => cast };
    if (f === 'vo/court-lines.json') return { ok: true, json: async () => script };
    reads.push(f);
    if (f === 'vo/' + cast.voices[first].court.s && !firstRead) await new Promise(ok => { firstRead = ok; });
    const data = sprites.get(f) || read(f);
    return { ok: true, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
  }
});
ctx.window = ctx; ctx.__V__ = 'test';
vm.runInContext(read('js/audio.js').toString(), ctx);

module.exports = (async () => {
  const a = ctx.PH.audio;
  await new Promise(ok => a.voWhenReady(ok));
  for (const key of ['unknown', 'nash', 'shead']) {
    assert.equal(a.courtLine(key, 'roll'), null);
    assert.equal(a.courtVoice(key, 'roll', live), false);
  }
  assert.equal(await a.warmCourtVo(['nash', 'shead']), false);
  assert.deepEqual(reads, [], 'missing / wrong cast must not request a generic file');
  assert.equal(a.courtLine('curry', 'pop'), script.players.curry.calls.pop, 'an unrecorded personal line remains visible');
  assert.equal(a.courtVoice('curry', 'pop', live), false);
  let valid = true;
  assert(a.courtVoice(first, 'cut', () => valid)); valid = false; firstRead(); await tick();
  assert.equal(heard.length, 0, 'lost opportunity while loading');
  assert(await a.warmCourtVo([first, first, 'durant'])); assert(await a.warmCourtVo(['durant']));
  assert.deepEqual(reads, [first, 'durant'].map(k => 'vo/' + cast.voices[k].court.s), 'preload only this lineup, once per sprite');
  for (const kind of kinds) for (const key of keys) {
    assert.equal(a.courtLine(key, kind), cast.voices[key].court.lines[kind].t);
    assert(a.courtVoice(key, kind, live)); await tick();
    const source = heard.at(-1);
    assert.deepEqual(source.buffer.data, clips.get(key + ':' + kind), key + ' ' + kind);
    assert.equal(a.courtVoice(first, kind, live), false, 'no overlapping calls');
    a.stopCourtVo(); assert(source.stopped);
  }
  assert.equal(reads.length, 3, 'identical preset names do not merge distinct players or cause duplicate fetches');
  const count = heard.length;
  assert(a.courtVoice(first, 'corner', live)); a.stopCourtVo(); await tick();
  assert.equal(heard.length, count, 'cancel a pending request');
  assert(a.courtVoice(first, 'goCut', live)); await tick();
  const call = heard.at(-1);
  assert(a.vo('curry', 'make', 'pri')); assert(call.stopped); call.onended(); await tick();
  const player = heard.at(-1); assert.notEqual(player, call); assert.equal(player.bus, call.bus);
  assert.equal(a.courtVoice(first, 'cut', live), false);
  now += 10000;
  for (const [fn, at] of timers) if (at <= now) { timers.delete(fn); fn(); }
  await tick(); assert.equal(heard.at(-1), player);
  a.stopCourtVo(); assert(!player.stopped); a.voStop();
  for (const set of ['setVo', 'setSfx', 'setCall']) {
    assert(a.courtVoice(first, 'roll', live)); await tick(); a[set](false); assert(heard.at(-1).stopped);
    assert.equal(a.courtVoice(first, 'roll', live), false); a[set](true);
  }
  assert(a.courtVoice(first, 'roll', live)); await tick();
  a.setPaused(true); assert(heard.at(-1).stopped); assert.equal(a.courtVoice(first, 'roll', live), false); a.setPaused(false);
  for (const bus of ['vo', 'master']) {
    a.setMix(bus, 0); assert.equal(a.courtVoice(first, 'roll', live), false); a.setMix(bus, 0.5);
  }
  console.log('PASS: player-specific audio slices and captions for 11 cues, missing takes stay silent, voice priority / mute preserved.');
})().catch(e => { console.error(e); process.exitCode = 1; });
