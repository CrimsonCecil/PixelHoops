// PIXEL HOOPS - 从录音稿生成比赛字幕；发布前用 --check 核对每一个球员和动作。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const cast = require('./court-cast.json').players;
const target = path.join(__dirname, '../js/courttext.js');
const kinds = ['cut', 'screen', 'open', 'seal', 'roll', 'corner', 'goCut', 'goCorner', 'useScreen', 'pickComing', 'pop'];
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
const keys = Object.keys(cast).sort();
const pools = kinds.map(() => new Map());
const json = JSON.stringify;

function build() {
  const rows = new Map();
  for (const key of keys) {
    assert.match(key, /^[a-z][a-z0-9]*$/);
    const { lines } = cast[key];
    assert.deepEqual(Object.keys(lines).sort(), kinds.slice().sort(), key + ' 的喊话种类不齐');
    rows.set(key, kinds.map((kind, i) => {
      const t = lines[kind], pool = pools[i];
      assert(typeof t === 'string' && t.trim() && t === t.trim(), key + ':' + kind + ' 字幕为空或含多余空格');
      if (!pool.has(t)) pool.set(t, pool.size);
      return pool.get(t);
    }));
  }
  // 按意图分表，目前每句只需一个 ASCII 索引。新增到第 65 个变体时会自动扩宽。
  const width = Math.max(1, Math.ceil(Math.log(Math.max(...pools.map(p => p.size))) / Math.log(64)));
  function encode(n) {
    let s = '';
    for (let i = 0; i < width; i++) { s = alphabet[n % 64] + s; n = Math.floor(n / 64); }
    return s;
  }
  return [
    '// PIXEL HOOPS - 比赛中的球员喊话字幕。由 node qa/build-court-captions.cjs 生成。',
    '(function () {',
    '  const PH = window.PH = window.PH || {};',
    '  const kinds = ' + json(kinds) + ', alphabet = ' + json(alphabet) + ', width = ' + width + ';',
    '  const lines = [', ...pools.map(p => '    ' + json([...p.keys()]) + ','), '  ];',
    '  const rows = {', ...[...rows].map(([k, values]) => '    ' + json(k) + ':' + json(values.map(encode).join('')) + ','), '  };',
    '  PH.courtText = function (key, kind) {',
    '    const i = kinds.indexOf(kind);',
    "    if (i < 0 || typeof key !== 'string' || !Object.hasOwn(rows, key)) return null;",
    '    const row = rows[key]; let n = 0;',
    '    for (let j = 0; j < width; j++) n = n * 64 + alphabet.indexOf(row[i * width + j]);',
    '    return lines[i][n];',
    '  };',
    '})();', ''
  ].join('\n');
}

function verify(source) {
  const ctx = { window: { PH: {} } };
  vm.runInNewContext(source, ctx, { filename: 'courttext.js' });
  const lookup = ctx.window.PH.courtText;
  for (const key of keys) for (const kind of kinds) assert.equal(lookup(key, kind), cast[key].lines[kind], key + ':' + kind);
  for (const k of ['__proto__', 'toString', null, '']) assert.equal(lookup(k, kinds[0]), null);
  assert.equal(lookup(keys[0], 'unknown'), null);
}

try {
  const flags = process.argv.slice(2), check = flags.length === 1 && flags[0] === '--check';
  assert(!flags.length || check, '用法：node qa/build-court-captions.cjs [--check]');
  assert(keys.length > 0, '录音稿没有球员');
  const expected = build();
  if (check) {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') !== expected)
      throw Error('比赛字幕过期，请运行 node qa/build-court-captions.cjs 重新生成。');
    verify(fs.readFileSync(target, 'utf8'));
  } else {
    verify(expected);
    fs.writeFileSync(target, expected);
  }
  console.log('%s %d 名球员 × %d 类喊话；%d 条独立短句，%d 字节。', check ? '核对通过：' : '已生成：',
    keys.length, kinds.length, pools.reduce((n, p) => n + p.size, 0), Buffer.byteLength(expected));
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
