// 复用游戏的开场选句，把原始 120 字节 MP3 帧拼进首载包，不重新编码。
// 更新球员开场录音或球星名单后运行；--check 验证仓库资源与当前选句一致。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { createHash } = require('node:crypto');
const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.json')));
const { game: G } = require('../qa/replay-record.cjs').load(null, () => 0.5);
const keys = G.ROSTER.filter(k => G.ARCH[k].tier === 'star');
const ctx = vm.createContext({ fetch: async () => ({ ok: true, json: async () => manifest }) });
ctx.window = ctx;
const source = fs.readFileSync(path.join(root, 'js/audio.js'), 'utf8');
const code = source.replace(/\}\)\(\);\s*$/, 'window.buildOpening = { introFiles, voManifest, voIdx }; })();');
assert.notEqual(code, source);
vm.runInContext(code, ctx);

async function main() {
  const A = ctx.buildOpening;
  await A.voManifest();
  const files = [...A.introFiles(keys)].sort();
  const clips = {}, chunks = [], buffers = new Map();
  let frames = 0;
  for (const f of files) {
    const { s, it: { o, n } } = A.voIdx[f];
    if (!buffers.has(s)) buffers.set(s, fs.readFileSync(path.join(__dirname, s)));
    const bytes = buffers.get(s).subarray(o * 120, (o + n) * 120);
    assert.equal(bytes.length, n * 120, f);
    assert(bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0, 'invalid MP3 frame: ' + f);
    clips[f] = [s, o, n, frames];
    frames += n;
    chunks.push(bytes);
  }
  const pack = Buffer.concat(chunks), hash = createHash('sha256').update(pack).digest('hex').slice(0, 16);
  const s = 'intro/stars-' + hash + '.mp3', catalog = JSON.stringify({ s, frames, clips }) + '\n';
  const bin = path.join(__dirname, s), json = path.join(__dirname, 'intro/catalog.json');
  if (process.argv.includes('--check')) {
    assert.equal(fs.readFileSync(json, 'utf8').replace(/\r\n/g, '\n'), catalog);
    assert(fs.readFileSync(bin).equals(pack), 'opening pack must match the original MP3 frames');
  } else {
    fs.mkdirSync(path.dirname(bin), { recursive: true });
    fs.writeFileSync(bin, pack);
    fs.writeFileSync(json, catalog);
  }
  console.log(keys.length + ' star slots, ' + files.length + ' recorded lines, ' + pack.length + ' bytes: ' + s);
}
main().catch(err => { console.error(err); process.exitCode = 1; });
