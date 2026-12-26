// Check each eight-line pack plus its walk-in, including the actual MP3 slices in Chromium.
const assert = require('node:assert/strict'), path = require('node:path');
const fs = require('node:fs'), crypto = require('node:crypto');
const { ARCH, ROSTER } = require('./replay-record.cjs').load().game;
const voices = require('../vo/manifest.json').voices;
const casts = require('../vo/requests/catalog.json').outcomes;
const packs = ROSTER.filter(k => voices[k]?.lines.walk?.length);
assert.equal(packs.length, 270);
assert(ROSTER.every(k => Object.keys(voices[k]?.lines || {}).length));
const ids = new Set(), pairs = new Set();
for (const k of packs) {
  const { voice, s, frames, lines } = voices[k];
  assert(casts[voice], k);
  const sprite = fs.readFileSync(path.join(__dirname, '../vo', s));
  assert.equal(s, 'p/' + k + '-' + crypto.createHash('sha256').update(sprite).digest('hex').slice(0, 12) + '.mp3');
  const entries = Object.values(lines).flat();
  assert.equal(entries.length, 9);
  assert.equal(new Set(entries.map(e => e.t)).size, 9);
  for (const ev of ['walk', 'make', 'win', 'miss', 'hurt', 'dunk', 'block']) assert.equal(lines[ev]?.length, 1, k + ' ' + ev);
  const dialogue = lines.intro || [lines.dom[0], lines.taunt[0]];
  pairs.add(dialogue.map(c => c.t).join('|'));
  if (ARCH[k].intro) assert.deepEqual(dialogue.map(c => c.t), Array.from(ARCH[k].intro));
  let end = 0;
  for (const it of entries) {
    assert(!ids.has(it.f) && it.t && it.f.startsWith(k + '_'), it.f);
    ids.add(it.f);
    assert.equal(it.o, end);
    assert(it.d >= .4 && it.d <= 3.8 && it.n > 0 && Math.abs(it.n * .024 - it.d) < .001);
    for (let i = end; i < end + it.n; i++) assert.equal((sprite.readUInt32BE(i * 120) >>> 8) & 0xfffffe, 0xfff354);
    end += it.n;
  }
  assert.equal(end, frames);
  assert.equal(sprite.length, end * 120);
}
assert.equal(pairs.size, packs.length);
console.log('PASS', ROSTER.length, 'players covered,', packs.length, 'distinct opening pairs,', ids.size, 'indexed clips');
if (process.argv.includes('--browser')) (async () => {
  const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({ host:'127.0.0.1', port:0, dbFile:':memory:', staticDir:path.resolve(__dirname, '..'), selfApi:true });
  let browser;
  try {
    browser = await chromium.launch({ headless:true, executablePath:process.env.CHROME_PATH || undefined });
    const page = await browser.newPage({ serviceWorkers:'block' });
    const origin = 'http://127.0.0.1:' + server.port;
    await page.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
    await page.goto(origin + '/?opening=0&form=0', { waitUntil:'domcontentloaded' });
    await page.waitForFunction(() => window.PH?.audio?.voHas('jordan', 'walk'));
    await page.mouse.click(3, 3);
    const result = await page.evaluate(async keys => {
      const V = (await (await fetch('vo/manifest.json')).json()).voices, A = window.PH.audio;
      const context = new AudioContext({ sampleRate:24000 });
      let count = 0, min = 1, max = 0;
      const runs = await A.voPrepareWalk(['jordan','yao']).ready;
      if (!runs) throw Error('walk-in buffer unavailable');
      const worker = async () => {
        while (keys.length) {
          const k = keys.shift(), { lines, s } = V[k], skip = new Set([lines.walk[0].f]);
          for (const [ev, i] of lines.intro ? [['intro',0],['intro',1]] : [['dom',0],['taunt',0]]) {
            const entry = A.voLine(k, ev, i, skip);
            if (entry?.f !== lines[ev][i].f) throw Error('dialogue ' + k);
            skip.add(entry.f);
          }
          if (A.voLine(k,'taunt',0,skip)) throw Error('replayed or premature win line ' + k);
          const data = await (await fetch('vo/' + s)).arrayBuffer();
          for (const it of Object.values(lines).flat()) {
            const buf = await context.decodeAudioData(data.slice(120 * it.o, 120 * (it.o + it.n)));
            const samples = buf.getChannelData(0);
            let sum = 0, peak = 0;
            for (const v of samples) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
            const rms = Math.sqrt(sum / samples.length);
            if (buf.numberOfChannels !== 1 || Math.abs(buf.duration - it.d) > .025 || !(rms > .005 && peak < 1)) throw Error([it.f, rms, peak, buf.duration]);
            count++; min = Math.min(min, rms); max = Math.max(max, peak);
          }
        }
      };
      await Promise.all(Array.from({ length:5 }, worker));
      await context.close();
      return { count, min, max };
    }, packs);
    assert.equal(result.count, ids.size);
    console.log('PASS browser walk-in, subtitles and Web Audio decoding', result);
  } finally { await browser?.close(); await server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
