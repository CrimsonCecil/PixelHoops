const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

module.exports = (async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../vo/manifest.json'), 'utf8'));
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {},
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve(manifest) }) });
  ctx.window = ctx;
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/audio.js'), 'utf8'), ctx);
  await new Promise(resolve => ctx.PH.audio.voWhenReady(resolve));
  for (const [key, voice] of Object.entries({ tmac: 'charon', nash: 'orus', rip: 'iapetus', rodman: 'fenrir', bwallace: 'algenib', rallen: 'schedar', ginobili: 'zubenelgenubi', iverson: 'umbriel', carter: 'alnilam' })) {
    const pack = manifest.voices[key];
    assert.equal(pack.voice, voice);
    const data = fs.readFileSync(path.join(__dirname, '../vo', pack.s));
    let offset = 0;
    for (const clip of Object.values(pack.lines).flat()) {
      assert.equal(clip.o, offset);
      assert(clip.n > 0 && Math.abs(clip.d - clip.n * 0.024) < 0.002);
      offset += clip.n;
    }
    assert.equal(data.length, offset * 120);
    assert.equal(pack.frames, offset);
  }
  for (const [key, intro, reply] of [
    ['tmac', '半步就行。剩下的是出手。', '我不后仰，你也得先跟上。'],
    ['nash', '你盯我，顺下的那位谁管？', '你没跟出来？那这球我自己投。'],
    ['rip', '你跟我跑就好。一会儿还有一圈。', '我在肘区等你，别迟到。']
  ]) {
    const pack = manifest.voices[key], data = fs.readFileSync(path.join(__dirname, '../vo', pack.s));
    assert.equal(pack.voice, { tmac: 'charon', nash: 'orus', rip: 'iapetus' }[key]);
    assert.equal(pack.s, 'p/' + key + '.mp3');
    assert.equal(data.length, pack.frames * 120);
    const lines = Object.values(pack.lines).flat();
    assert.equal(lines.length, 8);
    assert.equal(new Set(lines.map(it => it.f)).size, 8);
    let offset = 0;
    for (const it of lines) {
      assert.equal(it.o, offset);
      assert(it.n > 0 && it.d > 0.5 && Math.abs(it.d - it.n * 0.024) < 0.002);
      for (let frame = it.o; frame < it.o + it.n; frame++) {
        const h = data.readUInt32BE(frame * 120);
        assert.equal(h >>> 21, 0x7ff, 'MP3 sync');
        assert.equal((h >>> 19) & 3, 2, 'MPEG2');
        assert.equal((h >>> 17) & 3, 1, 'Layer III');
        assert.equal((h >>> 12) & 15, 5, '40kbps');
        assert.equal((h >>> 10) & 3, 1, '24kHz');
        assert.equal((h >>> 9) & 1, 0, 'no padding: exactly 120 bytes per frame');
      }
      offset += it.n;
    }
    assert.equal(offset, pack.frames);
    assert.equal(ctx.PH.audio.voLine(key, 'dom', 0).t, intro);
    assert.equal(ctx.PH.audio.voLine(key, 'taunt', 1).t, reply);
    const skip = new Set([pack.lines.taunt[0].f]);
    assert.equal(ctx.PH.audio.voLine(key, 'taunt', 0, skip).t, reply, 'walk-in clip is not repeated by comeback');
    assert.equal(ctx.PH.audio.voLine(key, 'missing', 0), null);
    assert.equal(ctx.PH.audio.voSay(ctx.PH.audio.voLine(key, 'dom', 0)), false, 'no audio device remains safe');
    console.log('PASS:', key, '8 Mandarin voice lines, contiguous 120-byte sprites, real manifest intro/comeback and offline-device safety');
  }

  const gainNodes = [], voices = [], tones = [], breathNoise = [];
  const param = () => ({ events: [], setValueAtTime(...a) { this.events.push(a); },
    linearRampToValueAtTime(...a) { this.events.push(a); }, exponentialRampToValueAtTime(...a) { this.events.push(a); } });
  class AudioContext {
    currentTime = 1;
    sampleRate = 24000;
    createGain() {
      const node = { gain: param(), connect(dest) { this.dest = dest; return dest; } };
      gainNodes.push(node);
      return node;
    }
    createBuffer() { return { getChannelData: () => new Float32Array(this.sampleRate) }; }
    createBiquadFilter() { return { frequency: param(), Q: {}, connect: (dest) => dest }; }
    createOscillator() {
      const tone = {};
      return { frequency: param(), connect: (dest) => dest,
        start(when) { tone.start = when; tones.push(tone); }, stop(when) { tone.end = when; } };
    }
    createBufferSource() {
      return {
        connect(dest) { this.dest = dest; return dest; },
        start(when) {
          if (this.buffer.decoded) voices.push({ when, dest: this.dest, buffer: this.buffer });
          else breathNoise.push(when);
        },
        stop() {}
      };
    }
    decodeAudioData(data, resolve) { resolve({ decoded: data, duration: data.byteLength / 120 * 0.024 }); }
  }
  ctx.AudioContext = AudioContext;
  ctx.fetch = async (url) => {
    const data = fs.readFileSync(path.join(__dirname, '..', url));
    return { ok: true, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
  };
  const audio = ctx.PH.audio;
  audio.ensure();
  const numBuses = gainNodes.length;
  function mixerBus(name) {
    const value = audio.MIX[name], before = gainNodes.map(n => n.gain.value);
    audio.setMix(name, 0);
    const matches = gainNodes.filter((n, i) => before[i] > 0 && n.gain.value === 0);
    audio.setMix(name, value); assert.equal(matches.length, 1); return matches[0];
  }
  const sfxBus = mixerBus('sfx'), voiceBus = mixerBus('vo');
  audio.play('foulWhistle');
  assert.deepEqual(tones.map(t => t.start), [1, 1], 'oscillators start together for one blast');
  assert.deepEqual(breathNoise, [1], 'breath starts with the tones, not a second blast');
  const end = tones[0].end;
  assert(tones.every(t => t.end === end) && end - 1 >= 0.4, 'all tones hold for one long blast');
  const [foulGain, ...foulLayers] = gainNodes.slice(numBuses);
  const envelope = foulGain.gain.events;
  assert.equal(envelope[0][0], 0, 'soft attack');
  assert(envelope.slice(1, -1).every(([level]) => level >= 0.25), 'audible throughout the body of the whistle');
  assert(envelope.at(-1)[0] < 0.01 && envelope.at(-1)[1] === end, 'fades before stopping');
  assert.equal(foulGain.dest, sfxBus, 'the blast still uses the SFX bus');
  assert.equal(foulLayers.length, 3, 'two tones and a noise layer');
  assert(foulLayers.every(layer => layer.dest === foulGain), 'all whistle layers share one envelope');
  for (const [event, key, index, line] of [
    ['foulCharge', 'daniels', 1, '啧，碰一下也算我犯规？'],
    ['foulShot', 'edwards', 1, '嘶，裁判你看见没？'],
    ['foulAndOne', 'chet', 1, '嘿，犯规也拦不住我！']
  ]) {
    const pack = manifest.voices[key], clip = pack.lines.hurt[index];
    assert.equal(audio.vo('curry', event, 'pri').t, line);
    await new Promise(setImmediate);
    const { when, dest, buffer } = voices.shift();
    assert(when > end, 'reaction starts after the whistle');
    assert.equal(dest, voiceBus, 'reaction uses the voice bus');
    const data = fs.readFileSync(path.join(__dirname, '../vo', pack.s));
    assert.deepEqual(Buffer.from(buffer.decoded), data.subarray(clip.o * 120, (clip.o + clip.n) * 120));
  }
  audio.setMix('vo', 0);
  assert.equal(voiceBus.gain.value, 0);
  audio.setMix('sfx', 0);
  assert.equal(sfxBus.gain.value, 0);
  audio.setVo(false);
  assert.equal(audio.vo('curry', 'foulShot', 'pri'), null);
  audio.setVo(true);
  audio.setSfx(false);
  audio.play('foulWhistle');
  assert.equal(audio.vo('curry', 'foulShot', 'pri'), null);
  assert.equal(tones.length, 2);
  console.log('PASS foul mixer: one long blast, three existing Mandarin clips, whistle before voice, existing mutes and mixer buses');
})().catch(error => { console.error(error); process.exitCode = 1; });
