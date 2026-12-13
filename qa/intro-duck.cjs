// 开场和比赛台词分别降低音效，结束后恢复。语音关闭时不改变背景。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'vo/manifest.json')));
let clock = 0;
const gains = [];
const param = () => {
  const p = { value: 1, ev: [] };
  for (const k of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime']) p[k] = (v, t) => { p.ev.push([k, v, t]); p.value = v; };
  p.cancelScheduledValues = () => { p.ev.push(['cancel']); };
  return p;
};
class AudioContext {
  constructor() { this.state = 'running'; this.sampleRate = 24000; this.destination = {}; }
  get currentTime() { return clock; }
  resume() { return Promise.resolve(); }
  createGain() { const g = { gain: param(), to: null, connect(t) { g.to = t; return t; } }; gains.push(g); return g; }
  createBuffer() { return { getChannelData: () => new Float32Array(24000) }; }
  createBufferSource() { return { connect() {}, start() {}, stop() {} }; }
  createBiquadFilter() { return { connect: (t) => t, frequency: param(), Q: param() }; }
  createOscillator() { return { connect: (t) => t, frequency: param(), start() {}, stop() {} }; }
  decodeAudioData(it, ok) { ok({ f: it.f, duration: it.n * 0.024, getChannelData: () => new Float32Array(2400), sampleRate: 24000 }); }
}
const ctx = vm.createContext({ AudioContext, performance: { now: () => clock * 1000 }, setTimeout, clearTimeout, addEventListener() {}, console,
  fetch: async (url) => url.includes('manifest') ? { ok: true, json: async () => manifest } : { ok: true, arrayBuffer: async () => ({ slice: (a, b) => {
    const it = Object.values(manifest.voices).flatMap((V) => Object.values(V.lines).flat()).find((x) => x.o * 120 === a && (x.o + x.n) * 120 === b);
    return { f: it.f, n: it.n };
  } }) } });
ctx.window = ctx;
vm.runInContext(fs.readFileSync(path.join(root, 'js/audio.js'), 'utf8'), ctx);
const A = ctx.PH.audio;
const tick = () => new Promise((ok) => setTimeout(ok, 5));

(async () => {
  assert.ok(A.ensure());
  await new Promise((ok) => A.voWhenReady(ok));
  const master = gains[0], duck = gains.filter((g) => g.to === master && gains.some((s) => s.to === g)).at(-1);
  assert.ok(duck, 'sfx bus routes through a duck gain into master');
  const key = Object.keys(manifest.voices).find((k) => manifest.voices[k].lines?.taunt?.length && manifest.voices[k].lines?.dunk?.length);
  const ramps = () => duck.gain.ev.filter((e) => e[0] === 'linearRampToValueAtTime').map((e) => e[1]);

  let dur = 0;
  A.vo(key, 'walk', 'pri', (d) => { dur = d; });
  for (let i = 0; i < 20 && !dur; i++) await tick();
  assert.ok(dur > 0, 'walk-in line started');
  assert.deepEqual(ramps(), [0.1, 1], 'walk-in line ducks crowd sfx and restores after the line');
  const hold = duck.gain.ev.find((e) => e[0] === 'setValueAtTime' && e[1] === 0.1);
  assert.ok(Math.abs(hold[2] - dur) < 1e-6, 'duck holds for the whole line');

  duck.gain.ev.length = 0; A.voStop(); clock += 10;
  const it = A.voLine(key, 'taunt', 0); dur = 0;
  assert.equal(A.voSay(it, (d) => { dur = d; }), true);
  for (let i = 0; i < 20 && !dur; i++) await tick();
  assert.ok(dur > 0 && ramps().includes(0.1), 'intro dialogue line ducks crowd sfx');
  A.voStop();
  assert.equal(ramps().at(-1), 1, 'skipping the intro restores sfx');

  duck.gain.ev.length = 0; clock += 10; dur = 0; A.setMix('vo', 0);
  A.vo(key, 'walk', 'pri', (d) => { dur = d; });
  for (let i = 0; i < 20 && !dur; i++) await tick();
  assert.ok(!ramps().includes(0.1), 'voice volume at zero leaves the crowd alone');
  A.voStop(); A.setMix('vo', 0.5);

  duck.gain.ev.length = 0; clock += 10; dur = 0;
  A.vo(key, 'dunk', 'pri', (d) => { dur = d; });
  for (let i = 0; i < 20 && !dur; i++) await tick();
  assert.ok(dur > 0, 'in-game line started');
  assert.deepEqual(ramps().slice(-2), [0.32, 1], '比赛台词避让并恢复音效');
  const music = gains.find(g => g.gain.ev.some(e => e[1] === 0.45));
  assert(music && music !== duck, '音乐独立避让');
  A.setMix('vo', 0);
  assert.equal(ramps().at(-1), 1);
  assert.equal(music.gain.ev.at(-1)[1], 1);
  assert.equal(A.masterLevel(), 0.5);
  console.log('PASS: 开场和实战台词避让、静音恢复、总音量独立');
})().catch((e) => { console.error(e); process.exit(1); });
