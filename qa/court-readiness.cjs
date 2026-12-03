// 跑位语音交付检查：--status 只报库存；默认要求全阵容已录，--keys 可单独验收某批球员。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const root = path.join(__dirname, '..'), json = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const actors = json('vo/manifest.json').voices, cast = json('qa/court-cast.json').players, disk = json('vo/court/manifest.json');
const kinds = 'cut screen open seal roll corner goCut goCorner useScreen pickComing pop'.split(' ').sort();
const roster = Object.keys(actors).sort(), recorded = new Set(), hashes = new Set();
const ui = { window: {} };
require('node:vm').runInNewContext(fs.readFileSync(path.join(root, 'js/courttext.js'), 'utf8'), ui);
assert.deepEqual(Object.keys(cast).sort(), roster, '配音稿须覆盖球员清单');
assert.equal(disk.model, 'gemini-2.5-flash-preview-tts');
for (const key of roster) {
  const role = cast[key];
  assert(role.style.trim(), key + ' 缺口吻');
  assert.deepEqual(Object.keys(role.lines).sort(), kinds, key + ' 缺战术意图');
  for (const [kind, text] of Object.entries(role.lines)) {
    assert(typeof text === 'string' && text.trim(), key + ' 缺台词');
    assert.equal(ui.window.PH.courtText(key, kind), text, key + '/' + kind + ' 需同步游戏字幕');
  }
}
for (const [key, item] of Object.entries(disk.voices)) {
  assert(Object.hasOwn(actors, key) && /^[a-z0-9]+$/.test(key));
  assert.equal(item.voice, actors[key].voice, key + ' 选角与原包不一致');
  const match = /^court\/([a-z0-9]+)\.([0-9a-f]{16})\.mp3$/.exec(item.s);
  assert(match && match[1] === key, key + ' 必须有自己的球员包');
  const data = fs.readFileSync(path.join(root, 'vo', item.s)), hash = crypto.createHash('sha256').update(data).digest('hex');
  assert.equal(hash.slice(0, 16), match[2]); assert(!hashes.has(hash), key + ' 不能复用另一球员的整包'); hashes.add(hash);
  assert.deepEqual(Object.keys(item.lines).sort(), kinds);
  let frames = 0;
  for (const [kind, line] of Object.entries(item.lines).sort((a, b) => a[1].o - b[1].o)) {
    assert.equal(line.t, cast[key].lines[kind], key + '/' + kind + ' 字幕与配音稿不一致');
    assert.equal(line.o, frames); assert(Number.isSafeInteger(line.n) && line.n > 0); frames += line.n;
  }
  assert.equal(frames * 120, data.length); recorded.add(key);
}
const args = process.argv.slice(2), status = args[0] === '--status' && args.length === 1;
if (args.length && !status && (args[0] !== '--keys' || args.length < 2)) throw Error('用法：node qa/court-readiness.cjs [--status | --keys lebron curry ...]');
const want = args[0] === '--keys' ? Array.from(new Set(args.slice(1))) : roster;
for (const key of want) assert(Object.hasOwn(actors, key), '未知球员：' + key);
const missing = want.filter((key) => !recorded.has(key));
console.log('球员分包：' + recorded.size + '/' + roster.length + '；已入库跑位录音：' + (recorded.size * kinds.length) + '/' + (roster.length * kinds.length) + ' 句。');
if (!status && missing.length) {
  console.error('音频未交付：本次验收仍缺 ' + missing.length + ' 名球员。' + (args.length ? ' ' + missing.join(', ') : ''));
  process.exitCode = 1;
}
