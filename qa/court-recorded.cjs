// 用游戏真正的语音路由播放已录好的球员包；FFmpeg 解码每个实际请求的 MP3 区间，不使用替代夹具。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file));
const manifest = JSON.parse(read('vo/manifest.json')), scripts = JSON.parse(read('vo/court-lines.json'));
const keys = process.argv.slice(2);
const fetched = new Map(), heard = [];
class AudioContext {
  state = 'running'; currentTime = 0; sampleRate = 24000;
  createGain() { return { gain: { value: 0 }, connect() {} }; }
  createBuffer() { return { getChannelData: () => new Float32Array(24000) }; }
  createBufferSource() { return { connect() {}, start() { heard.push(this.buffer); }, stop() {} }; }
  decodeAudioData(bytes, ok) {
    const data = Buffer.from(bytes);
    const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'mp3', '-i', 'pipe:0', '-ar', '24000', '-ac', '1',
      '-f', 's16le', 'pipe:1'], { input: data });
    assert.equal(r.status, 0, '游戏请求的切片必须能独立解码');
    let peak = 0;
    for (let i = 0; i < r.stdout.length; i += 2) peak = Math.max(peak, Math.abs(r.stdout.readInt16LE(i)));
    assert(peak > 160, '不能是静音片段');
    ok({ data, duration: r.stdout.length / 48000 });
  }
}
const ctx = vm.createContext({ AudioContext, performance: { now: () => 0 }, setTimeout, clearTimeout,
  fetch: async url => {
    const f = url.split('?')[0], data = read(f);
    fetched.set(f, (fetched.get(f) || 0) + 1);
    return { ok: true, json: async () => JSON.parse(data),
      arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
  } });
ctx.window = ctx;
vm.runInContext(read('js/audio.js').toString(), ctx);
(async () => {
  assert(keys.length, '用法：node qa/court-recorded.cjs rodman [durant pgeorge ...]');
  const audio = ctx.PH.audio;
  await new Promise(resolve => audio.voWhenReady(resolve));
  for (const key of keys) {
    const pack = manifest.voices[key], c = pack?.court;
    assert(c, key + ': 没有完整实录包');
    assert.equal(c.voice, pack.voice); assert.equal(c.model, 'gemini-2.5-flash-preview-tts');
    assert(await audio.warmCourtVo([key]), key + ': 真实包预加载失败');
    const file = 'vo/' + c.s, sprite = read(file);
    for (const [kind, text] of Object.entries(scripts.players[key].calls)) {
      const row = c.lines[kind];
      assert.equal(audio.courtLine(key, kind), text);
      assert(audio.courtVoice(key, kind, () => true), key + '/' + kind);
      await new Promise(setImmediate);
      const buffer = heard.shift(); assert(buffer && buffer.duration > .2, key + '/' + kind + ': 没有播放');
      assert.deepEqual(buffer.data, sprite.subarray(row.o * 120, (row.o + row.n) * 120), key + '/' + kind);
      audio.stopCourtVo();
    }
    assert.equal(fetched.get(file), 1);
    console.log('PASS:', key, pack.voice, Object.keys(c.lines).length, 'real clips, captions and decoded playback');
  }
})().catch(err => { console.error(err.message); process.exitCode = 1; });
