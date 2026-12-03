const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { createHash } = require('node:crypto');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file)), json = (f) => JSON.parse(read(f));
const players = json('vo/manifest.json'), shipped = json('vo/court/manifest.json'), model = 'gemini-2.5-flash-preview-tts';
const kinds = ['cut', 'pickComing', 'screen', 'open', 'seal', 'roll', 'pop', 'corner', 'goCut', 'goCorner', 'useScreen'];
const sha = (b) => createHash('sha256').update(b).digest('hex');
const tick = () => new Promise(setImmediate), live = () => true;

// 出货资源与播放器回归分开：空索引是 0 条配音，绝不能让内存测试样本把这个数字变成正数。
assert.equal(shipped.model, model);
let released = 0;
for (const [key, p] of Object.entries(shipped.voices)) {
  assert.equal(p.voice, players.voices[key].voice, key);
  assert(/^[a-z0-9_]+$/.test(key));
  assert.equal(/^court\/([a-z0-9_]+)\.[a-f0-9]+\.mp3$/.exec(p.s)?.[1], key, 'own versioned sprite');
  const data = read('vo/' + p.s);
  assert(sha(data).startsWith(p.s.split('.')[1]), 'sprite name matches its bytes');
  let offset = 0;
  for (const [kind, it] of Object.entries(p.lines).sort((a, b) => a[1].o - b[1].o)) {
    assert(kinds.includes(kind) && it.t.trim() && Number.isSafeInteger(it.n) && it.n > 0);
    assert.equal(it.o, offset);
    for (let i = it.o; i < it.o + it.n; i++) {
      const h = data.readUInt32BE(i * 120);
      assert.equal(h >>> 17, 0x7ff9, 'MPEG-2 Layer III');
      assert.equal((h >>> 9) & 0x7f, 0x2a, '40kbps/24kHz unpadded MP3 frames');
    }
    offset += it.n; released++;
  }
  assert(offset && data.length === offset * 120);
}

// 仅供测试：从旧得分等语音取两名球员真实的固定长度帧，组装临时分包；字幕也用这些旧台词。
// 只存在内存中，不写入发布目录，不把它们认作新战术录音。
const fixtures = { model, voices: {} }, media = new Map();
for (const key of ['curry', 'lebron']) {
  const orig = players.voices[key], data = read('vo/' + orig.s), oldLines = Object.values(orig.lines).flat();
  const chunks = [], lines = {}; let offset = 0;
  for (const [i, kind] of kinds.entries()) {
    const it = oldLines[i];
    chunks.push(data.subarray(it.o * 120, (it.o + it.n) * 120));
    lines[kind] = { o: offset, n: it.n, t: it.t }; offset += it.n;
  }
  const buf = Buffer.concat(chunks), s = 'court/' + key + '.' + sha(buf).slice(0, 16) + '.mp3';
  fixtures.voices[key] = { voice: orig.voice, s, lines }; media.set('vo/' + s, buf);
}

function harness(index, gateDecode = false) {
  const heard = [], reads = [], decodes = [];
  let release, now = 0;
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
    decodeAudioData(bytes, ok) {
      decodes.push(bytes);
      const done = () => ok({ data: Buffer.from(bytes), duration: bytes.byteLength / 120 * 0.024 });
      if (gateDecode && !release) release = done; else done();
    }
  }
  const ctx = vm.createContext({ AudioContext, performance: { now: () => now }, setTimeout, clearTimeout,
    fetch: async (url) => {
      const f = url.split('?')[0]; reads.push(f);
      if (f === 'vo/manifest.json' || f === 'vo/court/manifest.json') return { ok: true, json: async () => f === 'vo/manifest.json' ? players : index };
      const b = media.get(f) || read(f);
      return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
    }
  });
  ctx.window = ctx; ctx.__V__ = 'test';
  vm.runInContext(read('js/audio.js').toString(), ctx);
  return { ctx, a: ctx.PH.audio, heard, reads, decodes, release: () => release(), advance: () => { now += 10000; } };
}

// 用实际 HUD 和发货的字幕字典验证姓名、台词、波形；不依赖录音存在或开启。
async function hud(index, screen) {
  const { a, ctx, heard, reads } = harness(index), nodes = {}, wave = { style: {} }, captions = [];
  vm.runInContext(read('js/courttext.js').toString(), ctx);
  const cast = json('qa/court-cast.json').players, own = index.voices.curry;
  if (own) {
    // 此样本实际说的是测试中的旧录音；只把它的真实字幕也放入测试字典，验证声音接上时不重复刷字。
    const lookup = ctx.PH.courtText;
    ctx.PH.courtText = (key, kind) => key === 'curry' && kind === 'screen' ? own.lines.screen.t : lookup(key, kind);
  }
  const G = { phase: 'live', mode: 't3', time: 5, players: ['reaves', 'curry', 'lebron'].map((key, id) => ({
    id, arch: { key, name: key }, tm: 0, ctrl: id ? 'cpu' : 'p1'
  })), ball: { state: 'held', holder: 0 } };
  const T = { phase: 'live', time: 5, ctl: G.players[0] }, state = screen === 'play5' ? T : G;
  const $ = (id) => nodes[id] ||= { querySelector: () => wave };
  nodes['court-line'] = { set textContent(s) { captions.push(s); }, get textContent() { return captions.at(-1); } };
  Object.assign(ctx, { $, show(id, on) { $(id).visible = on; }, portrait() {}, screen, paused: false, aiOn: false,
    document: { hidden: false }, room: { active: false }, G, localSlot: 0, T5: { T } });
  Object.assign(ctx.PH, { tapeView: { open: false }, render5: { rpl: { on: false } }, frontend: {} });
  const main = read('js/main.js').toString();
  vm.runInContext(main.slice(main.indexOf('  const COURT_LINES'), main.indexOf('  function draw(dt)', main.indexOf('  const COURT_LINES'))), ctx);
  const render = () => vm.runInContext('courtMessage()', ctx);
  let id = 0;
  function call(from, kind, voice) {
    state.courtCall = { id: ++id, from, to: 0, kind, voice, at: 5, until: 6.5, holder: 0 };
    return render();
  }
  const firstText = own ? own.lines.screen.t : cast.curry.lines.screen;
  call(1, 'screen');
  assert.deepEqual(captions, [firstText], 'first HUD frame uses the speaking player’s script');
  await tick();
  assert.equal($('court-name').textContent, 'curry');
  assert.deepEqual(captions, [firstText], 'no transient generic text or repeated announcement when sound starts');
  assert.equal(wave.style.visibility, own ? 'visible' : 'hidden');
  assert.equal(render().audible, !!own); assert(!Object.hasOwn(state.courtCall, 'audible'), 'never replicate local audio state');
  if (own) {
    const first = heard.at(-1); call(2, 'screen', 'pickComing');
    assert.equal($('court-line').textContent, cast.lebron.lines.pickComing);
    first.onended(); await tick();
    assert(first.stopped); assert.equal($('court-name').textContent, 'lebron');
    assert.equal($('court-line').textContent, index.voices.lebron.lines.pickComing.t); assert.equal(wave.style.visibility, 'visible');
    heard.at(-1).onended(); await tick(); assert.equal(wave.style.visibility, 'hidden'); assert.equal(render().audible, false);
    a.setCall(false); call(2, 'pop'); await tick();
    assert.equal($('court-line').textContent, cast.lebron.lines.pop); assert.equal(wave.style.visibility, 'hidden'); assert.equal(heard.length, 2);
    a.setCall(true); call(1, 'cut'); G.players[1].arch = { key: 'lebron', name: 'lebron' };
    assert.equal(render(), null); await tick(); assert.equal(heard.length, 2, '5V5 slot reuse must not play the departed or substitute player');
  } else {
    assert.deepEqual(heard, []); assert(!reads.some((f) => f.endsWith('.mp3')), 'no generic fallback fetch');
    a.setCall(false); call(2, 'screen'); await tick();
    assert.equal($('court-line').textContent, cast.lebron.lines.screen); assert.equal(render().audible, false);
    assert.notEqual($('court-line').textContent, firstText, 'same tactical event, different speakers');
    G.players[2].arch = { key: 'unregistered', name: '?' }; call(2, 'screen'); await tick();
    assert.equal($('court-line').textContent, '掩护到了！', 'unknown actor still gets a plain tactical subtitle');
    assert.deepEqual(heard, []);
  }
  state.time = 7; vm.runInContext('courtMessage()', ctx); assert.equal($('court-call').visible, false);
}

module.exports = (async () => {
  const { a, heard, reads, decodes, release, advance } = harness(fixtures, true);
  await a.warmCourtVo(['curry', 'curry', 'reaves']); await a.warmCourtVo(['curry']);
  assert.deepEqual(reads.filter((s) => s.endsWith('.mp3')), ['vo/' + fixtures.voices.curry.s], 'warm only own nominated speakers, deduplicate');
  assert.equal(decodes.length, 0, 'warm compressed data only');
  let valid = true;
  const pending = a.courtVoice('curry', 'cut', () => valid); await tick(); valid = false; release();
  assert.equal(await pending, false); assert.deepEqual(heard, [], 'expired while decoding');
  assert.equal(await a.courtVoice('reaves', 'screen', live), false, 'missing speaker has no fallback');
  assert.equal(await a.courtVoice('curry', 'missing', live), false, 'missing kind has no fallback');
  for (const kind of kinds) {
    const pair = [];
    for (const [key, pack] of Object.entries(fixtures.voices)) {
      const it = pack.lines[kind], expected = media.get('vo/' + pack.s).subarray(it.o * 120, (it.o + it.n) * 120);
      let text; assert(await a.courtVoice(key, kind, live, (t) => { text = t; }));
      const src = heard.at(-1); pair.push(src.buffer.data);
      assert.deepEqual(src.buffer.data, expected); assert.equal(text, it.t, 'caption comes from the decoded line');
      assert.equal(await a.courtVoice('curry', 'open', live), false);
      a.stopCourtVo(); assert(src.stopped);
    }
    assert(!pair[0].equals(pair[1]), kind + ': two speakers use different actual frames');
  }
  assert.equal(decodes.length, 22); // 11 events × 2 speakers; even the aborted first decode was shared.
  const aborted = a.courtVoice('curry', 'corner', live); a.stopCourtVo(); assert.equal(await aborted, false);
  assert(await a.courtVoice('lebron', 'goCut', live)); const call = heard.at(-1);
  assert(a.vo('curry', 'make', 'pri')); assert(call.stopped); call.onended(); await tick();
  const player = heard.at(-1);
  assert.notEqual(player, call); assert.equal(player.bus, call.bus, 'same voice bus');
  assert.equal(await a.courtVoice('curry', 'cut', live), false, 'late ended did not clear priority voice');
  advance(); await tick(); assert.equal(heard.at(-1), player, 'no late replay'); a.stopCourtVo(); assert(!player.stopped); a.voStop();
  for (const set of ['setVo', 'setSfx', 'setCall', 'setPaused']) {
    assert(await a.courtVoice('curry', 'roll', live)); a[set](set === 'setPaused');
    assert(heard.at(-1).stopped); assert.equal(await a.courtVoice('curry', 'roll', live), false); a[set](set !== 'setPaused');
  }
  for (const bus of ['vo', 'master']) {
    a.setMix(bus, 0); assert.equal(await a.courtVoice('lebron', 'roll', live), false); a.setMix(bus, 0.5);
  }
  const bad = harness({ model, voices: { curry: fixtures.voices.lebron, lebron: { ...fixtures.voices.lebron, voice: 'puck' } } });
  for (const key of ['curry', 'lebron']) assert.equal(await bad.a.courtVoice(key, 'screen', live), false, 'wrong pack/voice binding');
  assert(!bad.reads.some((f) => f.endsWith('.mp3')));
  for (const mode of ['play', 'play5']) { await hud(fixtures, mode); await hud({ model, voices: {} }, mode); }
  console.log('PASS: shipped ' + released + ' court recordings. In-memory fixtures verified speaker-specific frames and captions across 11 calls, 3V3/5V5 HUD, mutes, priority, expiry and text-only fallback.');
})().catch((e) => { console.error(e); process.exitCode = 1; });
