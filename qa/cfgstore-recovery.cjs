// 回归：配置接口正文超时、连接恢复和未保存参数。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = name => fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8');
const tune = source('tune'), cfg = source('cfgstore');
const profile = { id: 'c1', name: 'C1', data: { qa_cfg: 7 } };
const list = () => Response.json({ profiles: [profile], default: profile.id });
const html = () => new Response('<h1>Temporary page</h1>', { headers: { 'Content-Type': 'text/html' } });
const stalledBody = signal => ({
  ok: true,
  status: 200,
  json: () => new Promise((_, reject) => {
    const abort = () => reject(new DOMException('aborted', 'AbortError'));
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  }),
});
const brokenBody = () => ({
  ok: true,
  status: 200,
  json: async () => { throw new TypeError('terminated'); },
});

function setup(...responses) {
  const calls = [];
  const ctx = vm.createContext({
    window: { addEventListener() {} },
    console: { ...console, warn() {} },
    AbortController,
    setTimeout: (fn, ms) => setTimeout(fn, ms > 1000 ? 30 : 1),
    clearTimeout,
    async fetch(url, { method, signal }) {
      calls.push(method + ' ' + url);
      const next = responses.shift();
      assert(next, 'unexpected fetch: ' + method + ' ' + url);
      return next(signal);
    }
  });
  vm.runInContext(tune, ctx, { filename: 'tune.js' });
  const T = ctx.window.PH.TUNE;
  T.reg([{ k: 'qa_cfg', v: 1, min: 0, max: 10, step: 1 }]);
  vm.runInContext(cfg, ctx, { filename: 'cfgstore.js' });
  return { C: ctx.window.PH.CS, T, calls };
}

(async () => {
  const fast = setup(list);
  assert(await fast.C.boot);
  assert.equal(fast.C.cur().name, 'C1');
  assert.equal(fast.T.get('qa_cfg'), 7);
  assert.deepEqual(fast.calls, ['GET /api/profiles']);

  const late = setup(stalledBody, list);
  let menu = false;
  late.C.canApplyDefault = () => menu;
  assert(late.C.S.loading);
  assert(!late.C.S.busy, 'reading does not lock the game or unload');
  assert(await late.C.boot);
  assert.equal(late.calls.length, 2);
  assert.equal(late.C.cur().id, 'official', 'do not swap rules during a match');
  assert.equal(late.T.get('qa_cfg'), 1);
  menu = true;
  assert(late.C.applyDefault());
  assert.equal(late.T.get('qa_cfg'), 7);

  let release;
  const draft = setup(stalledBody, stalledBody, () => new Promise(resolve => { release = resolve; }));
  assert.equal(await draft.C.boot, false);
  assert.equal(draft.C.S.status, 'offline');
  assert.match(draft.C.S.err, /网络超时.*未收完整响应/);
  const reconnect = draft.C.refresh();
  assert.equal(draft.C.refresh(), reconnect, 'do not duplicate a pending read');
  draft.T.set('qa_cfg', 3);
  release(list());
  assert(await reconnect);
  assert.equal(draft.calls.length, 3);
  assert.equal(draft.C.cur().id, 'official');
  assert.equal(draft.T.get('qa_cfg'), 3, 'reconnect must keep unsaved values');
  assert(draft.C.dirty());
  assert(draft.C.list().some(p => p.name === 'C1'));

  const bad = setup(html, html, brokenBody, () => Response.json({ ok: true }));
  assert.equal(await bad.C.boot, false);
  assert.match(bad.C.S.err, /返回了网页.*HTTP 200/);
  assert.equal(await bad.C.refresh(), false);
  assert.match(bad.C.S.err, /连接中断.*未收完整响应/);
  assert.equal(await bad.C.refresh(), false);
  assert.match(bad.C.S.err, /没有返回配置列表/);

  const frozen = setup(list, () => Response.json({ msg: '配置写入暂停' }, { status: 503 }));
  assert(await frozen.C.boot);
  frozen.T.set('qa_cfg', 5);
  assert.equal(await frozen.C.save(), false);
  assert.equal(frozen.C.S.err, '配置写入暂停');
  assert(frozen.C.dirty());
  assert.deepEqual(frozen.calls, ['GET /api/profiles', 'PUT /api/profiles/c1']);
  console.log('Config recovery: clean boot, retry, safe default, draft, errors and no write retry passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
