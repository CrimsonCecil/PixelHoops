const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/../js/main.js', 'utf8');
const elements = new Map();
function el(id) {
  if (!elements.has(id)) elements.set(id, { value: '', textContent: '', hidden: false, handlers: {}, addEventListener(k, fn) { this.handlers[k] = fn; }, focus() {}, select() {} });
  return elements.get(id);
}
const buttons = ['pause', 'over', 'over5'].map(el), button = buttons[0];
for (const b of buttons) b.classList = { toggle(k, on) { b[k] = on; } };
const newTape = () => ({ meta: { mode: 't3', date: new Date().toISOString(), players: ['库里'] }, frames: [{}], inputs: [], passes: [] });
let tape = newTape(), now = 0, uploaded, resolve, reject, writes = 0;
const c = vm.createContext({ console, Date, performance: { now: () => now }, PH: { TAPE: { current: () => tape, finish: () => tape,
  save: (name, snapshot) => { writes++; uploaded = snapshot; return new Promise((a, b) => { resolve = a; reject = b; }); } } },
  document: { querySelectorAll: () => buttons }, $: el, show: (id, on) => el(id).hidden = !on });
vm.runInContext(source.slice(source.indexOf('  let replaySaving ='), source.indexOf('  // ---------- 循环 ----------')), c);
const refresh = () => vm.runInContext('replaySaveState()', c), reset = () => vm.runInContext('replaySaveReset()', c);
function state(text, disabled) {
  for (const b of buttons) { assert.equal(b.textContent, text); assert.equal(b.disabled, disabled); assert.equal(b.saved, text === '已保存'); }
}
function save() {
  button.handlers.click(); el('replay-input').value = '录像';
  const pending = el('replay-ok').handlers.click();
  state('保存中…', true); return pending;
}
(async () => {
  reset(); state('保存录像', false);
  let pending = save(); resolve({ name: '旧3V3' }); await pending; now += 3000; refresh(); state('已保存', true);
  button.handlers.click(); await el('replay-ok').handlers.click(); assert.equal(writes, 1, '同一段录像不会重复写入');
  tape.frames.push({}); refresh(); state('保存录像', false);
  pending = save(); tape.frames.push({}); assert.equal(uploaded.frames.length, 2, '联机时只上传确认时的进度');
  tape.inputs.push({}); tape.passes.push({}); assert.equal(uploaded.inputs.length + uploaded.passes.length, 0, '保存期间的新操作不能混进上一份录像');
  resolve({ name: '第二段' }); await pending; state('已保存', true); now += 3000; refresh(); state('保存录像', false);
  pending = save(); reject(new Error('offline')); await pending; state('保存失败，重试', false);
  pending = save(); resolve({ name: '重试成功' }); await pending; state('已保存', true);
  for (const fail of [false, true]) {
    tape = newTape(); reset(); pending = save(); tape = newTape(); reset();
    if (fail) reject(new Error('旧错误')); else resolve({ name: '旧录像' });
    await pending; state('保存录像', false);
  }
  button.handlers.click(); reset();
  assert(el('replay-name').hidden); assert.equal(el('replay-input').value, '');
  assert(vm.runInContext('!replaySaveTape && !replaySaveFrom && !replaySaving', c));
  tape = { frames: [] }; reset(); state('暂无录像', true);
  assert.equal((source.match(/    replaySaveReset\(\);/g) || []).length, 3);
  console.log('PASS: inline save status, no duplicate upload, fresh frames, retry, reset and stale responses.');
})().catch(e => { console.error(e); process.exitCode = 1; });
