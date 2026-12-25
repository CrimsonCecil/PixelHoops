// 两个独立调参客户端共用本机腾讯云内存服。在 GET 和 PUT 之间确定性地插入另一笔保存。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8');
const tune = source('tune'), cfg = source('cfgstore');

async function client(origin) {
  let intercept;
  const ctx = vm.createContext({
    window: { addEventListener() {} }, console: { ...console, warn() {} },
    setTimeout, clearTimeout, AbortController,
    async fetch(url, options) {
      if (options.method === 'PUT' && intercept) {
        const fn = intercept;
        intercept = null;
        await fn();
      }
      return fetch(origin + url, options);
    }
  });
  vm.runInContext(tune, ctx);
  const T = ctx.window.PH.TUNE;
  T.reg(['manager_cvLens', 't3_cvLens', 'l1_stLow'].map(k =>
    ({ k, v: k === 'l1_stLow' ? 15 : 1, min: 0, max: 40, step: .01, wide: false })));
  vm.runInContext(cfg, ctx);
  const C = ctx.window.PH.CS;
  assert(await C.boot);
  assert.equal(C.cur().id, 'race');
  return { C, T, beforePut(fn) { intercept = fn; } };
}

(async () => {
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({ port: 0, host: '127.0.0.1', dbFile: ':memory:', turnSecret: '', turnHost: '' });
  try {
    const origin = 'http://127.0.0.1:' + server.port;
    const api = (route, method = 'GET', body) => fetch(origin + '/api/' + route, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const profile = async () => (await (await api('profiles')).json()).profiles.find(p => p.id === 'race');
    const history = async () => (await (await api('history')).json()).history.filter(h => h.id === 'race');
    const put = body => api('profiles/race', 'PUT', body);
    const initial = { t3_cvLens: .92, l1_stLow: 19 };
    assert.equal((await put({ name: '镜头', data: initial })).status, 200); // 旧客户端仍可写入
    assert.equal((await api('default', 'POST', { id: 'race' })).status, 200);
    const a = await client(origin), b = await client(origin), keys = ['manager_cvLens'];
    a.T.set('manager_cvLens', 1.23);
    b.T.set('t3_cvLens', .88);
    b.T.set('l1_stLow', 24);
    let otherSaved;
    a.beforePut(async () => { otherSaved = await b.C.save(); });
    const ok = await a.C.save(keys);
    assert.equal(otherSaved, true);
    assert.equal(ok, false, 'GET 后落后的经理人写入必须被拒绝');
    assert.equal(a.C.S.status, 'error');
    assert.match(a.C.S.err, /更新|冲突/);
    assert(a.C.dirty(keys));
    assert.equal(a.T.get('manager_cvLens'), 1.23);
    const other = { t3_cvLens: .88, l1_stLow: 24 };
    assert.deepEqual((await profile()).data, other);
    assert.equal((await history()).length, 2);

    // 手动再保存时合并无关字段，保存期间又改的滑条仍是本地草稿。
    a.beforePut(() => a.T.set('manager_cvLens', 1.32));
    assert(await a.C.save(keys));
    const merged = { ...other, manager_cvLens: 1.23 };
    assert.deepEqual((await profile()).data, merged);
    assert.equal(a.T.get('t3_cvLens'), .88);
    assert.equal(a.T.get('manager_cvLens'), 1.32);
    assert(a.C.dirty(keys));
    b.T.set('l1_stLow', 27);
    assert.equal(await b.C.save(), false, '旧调参台不能覆盖新镜头');
    assert(await b.C.refresh());
    assert.equal(await b.C.save(), false, '仅刷新列表没有重新载入调参草稿');
    assert.equal(await b.C.rename('旧名字'), false);
    b.T.set('manager_cvLens', 1.48);
    assert.equal(await b.C.save(keys), false, '不同窗口改动同一焦距不能静默覆盖');
    assert.deepEqual((await profile()).data, merged);
    assert.equal((await history()).length, 3);
    b.C.select('race');
    b.T.set('l1_stLow', 28);
    assert(await b.C.save());
    assert(await b.C.rename('新版'));
    assert.equal((await profile()).name, '新版');
    assert(await b.C.saveAs('副本'));
    assert.notEqual(b.C.cur().id, 'race');

    // 即使同一毫秒或时钟回拨，旧版本也只能成功一次，冲突不写历史。
    const version = Date.now() / 1000 + 30;
    server.db.raw.prepare('UPDATE profiles SET updated=? WHERE id=?').run(version, 'race');
    const write = v => put({ name: '新版', data: { t3_cvLens: v }, ifUpdated: version });
    const count = (await history()).length;
    const results = await Promise.all([write(.8), write(.9)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    const winner = await profile();
    assert(winner.updated > version);
    const rows = await history();
    assert.equal(rows.length, count + 1);
    assert.deepEqual(rows[0], { ...winner, op: 'put' });
    assert.equal((await put({ ifUpdated: null, data: {} })).status, 409);
    assert.equal((await put({ ifUpdated: 'bad', data: {} })).status, 400);
    assert.equal((await api('profiles/race', 'DELETE')).status, 200);
    assert.equal((await put({ ifUpdated: winner.updated, data: {} })).status, 409);
    assert.equal(await profile(), undefined);
    assert.equal((await history()).length, count + 2);
    console.log('PASS 并发镜头保存、整档保存、草稿、同字段冲突、另存与改名、原子版本和历史记录');
  } finally { await server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
