// 校验游戏实际发布的球场口令：字幕索引能定位到完整 MP3 帧，球星招牌仍属于其原选音色。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const dir = path.join(__dirname, '../vo'), voices = require('../vo/manifest.json').voices, book = require('../vo/requests/catalog.json');
const index = new Map(), assets = new Map();
for (const v of Object.values(voices)) for (const b of [v, v.pick, v.court]) {
  if (!b?.s || b.voice !== v.voice) continue;
  for (const row of Object.values(b.lines).flat()) index.set(row.f, { ...row, s: b.s, voice: b.voice });
}
for (const [id, row] of Object.entries(book.clips)) {
  assert(!index.has(id), 'request ID collides with an existing player line: ' + id);
  index.set(id, row);
}
function check(id) {
  const r = index.get(id);
  assert(r && r.t.trim() && r.voice && Number.isInteger(r.o) && r.o >= 0 && Number.isInteger(r.n) && r.n > 0, id);
  if (!assets.has(r.s)) assets.set(r.s, fs.readFileSync(path.join(dir, r.s)));
  const b = assets.get(r.s);
  assert((r.o + r.n) * 120 <= b.length, 'incomplete clip: ' + id);
  for (let i = r.o; i < r.o + r.n; i++) {
    const h = b.readUInt32BE(i * 120);
    assert((h >>> 21) === 2047 && ((h >>> 19) & 3) === 2 && ((h >>> 17) & 3) === 1 &&
      ((h >>> 12) & 15) === 5 && ((h >>> 10) & 3) === 1 && !(h & 512), 'invalid 24 kHz/40 kbps frame: ' + id);
  }
  return r;
}
for (const id of Object.keys(book.clips)) check(id);
for (const [s, b] of assets) {
  if (s.startsWith('requests/')) assert(s.includes(crypto.createHash('sha256').update(b).digest('hex').slice(0, 16)), 'stale audio URL: ' + s);
}
for (const kind of ['call', 'open', 'corner', 'seal', 'cut', 'pickComing', 'screenReady', 'roll', 'pop', 'switch',
  'passReply', 'catchReply', 'breakRun', 'getBack', 'clearBall', 'screenWarn', 'boxCall']) assert(book.shared[kind]?.length, kind);
for (const group of [book.shared, ...Object.values(book.roles)]) for (const rows of Object.values(group)) rows.forEach(check);
for (const [key, group] of Object.entries(book.stars)) for (const rows of Object.values(group)) for (const id of rows) {
  assert.equal(check(id).voice, voices[key].voice, key + ' signature cast: ' + id);
}
const kinds = ['bodyDrive', 'bodyHold', 'contestStop', 'miss'];
const signature = new Set(Object.values(book.stars).flatMap(g => kinds.flatMap(k => g[k] || [])));
for (const voice of new Set(Object.values(voices).map(v => v.voice))) {
  const pack = book.outcomes[voice];
  assert.deepEqual(Object.keys(pack || {}).sort(), kinds, voice + ' needs a complete base pack');
  for (const kind of kinds) {
    assert(pack[kind].length, voice + ' / ' + kind);
    for (const id of pack[kind]) {
      assert.equal(check(id).voice, voice, id);
      assert(!signature.has(id), 'signature lines cannot leak into base packs: ' + id);
    }
  }
}
console.log('PASS: real MP3 frames, versioned assets, complete base packs and dedicated signature voices.');
