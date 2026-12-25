// PIXEL HOOPS - V4.0 调参配置云端存储客户端（只用后端，不用 localStorage）
// 接口：GET /api/profiles → {profiles:[{id,name,data,updated}], default}；PUT /api/profiles/:id {name,data,ifUpdated}；DELETE /api/profiles/:id；POST /api/default {id}
// 'official' = 官方默认（不在库里，data 为空，不可写）
(function () {
  const PH = (window.PH = window.PH || {});
  const OFF = { id: 'official', name: '官方默认', data: {} };
  const S = { profiles: [], def: 'official', cur: 'official', online: false, ready: false, loading: false, busy: false, status: 'idle', err: '', savedAt: 0, op: '' };
  const subs = [];
  const emit = () => { for (const f of subs.slice()) { try { f(S); } catch (e) { console.error('CS.on', e); } } };
  const TU = () => PH.TUNE;
  let readPromise = null, autoDefault = true;
  // 列表刷新、设默认等操作会替换 S.profiles，但不会把新值载入调参台。
  // 草稿只能以实际载入或成功保存的版本为准。
  let loaded = OFF;

  function api(path) {
    let b = window.__API_BASE__ || '';
    if (/^__.*__$/.test(b)) {   // 占位符没被替换：本地开发用 8000 端口的后端
      const h = location.hostname;
      b = h === 'localhost' || h === '127.0.0.1' || h === '' ? 'http://localhost:8000' : '';
    }
    return b.replace(/\/$/, '') + path;
  }
  async function req(method, path, body, ms) {
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const to = ac ? setTimeout(() => ac.abort(), ms || 8000) : 0;
    try {
      let r;
      try { r = await fetch(api(path), { method: method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, signal: ac ? ac.signal : undefined, cache: 'no-store', priority: method === 'GET' && path === '/api/profiles' ? 'high' : 'auto' }); }
      catch (e) { throw new Error(ac?.signal.aborted || e?.name === 'AbortError' ? '网络超时' : '网络错误'); }
      let j;
      try { j = await r.json(); }
      catch (e) {
        // 响应头可能已收到，正文仍会超时或断开。
        if (ac?.signal.aborted || e?.name === 'AbortError') throw new Error('网络超时，未收完整响应');
        if (e?.name !== 'SyntaxError') throw new Error('连接中断，未收完整响应');
      }
      if (!r.ok) throw new Error(j && j.msg ? String(j.msg) : 'HTTP ' + r.status + (j && j.error ? ' ' + j.error : ''));   // 503 frozen：发版期间冻结写入，显示服务器给的提示
      if (!j || typeof j !== 'object' || Array.isArray(j)) {
        throw new Error((r.headers.get('Content-Type')?.includes('text/html') ? '配置接口返回了网页' : '配置响应格式不正确') + '（HTTP ' + r.status + '）');
      }
      return j;
    } finally { if (to) clearTimeout(to); }
  }
  function take(j) {
    if (!j || !Array.isArray(j.profiles)) return;
    S.profiles = j.profiles.filter((p) => p && p.id && p.id !== 'official');
    S.def = j.default && (j.default === 'official' || S.profiles.some((p) => p.id === j.default)) ? j.default : 'official';
    S.online = true;
  }
  const byId = (id) => (id === 'official' ? OFF : S.profiles.find((p) => p.id === id) || null);
  const sameData = (a, b) => { a = a || {}; b = b || {}; const ka = Object.keys(a), kb = Object.keys(b); if (ka.length !== kb.length) return false; for (const k of ka) if (!(k in b) || Math.abs(+a[k] - +b[k]) > 1e-9) return false; return true; };

  // 切换到某一份：TUNE 先全部重置再套用覆盖项
  function select(id) {
    autoDefault = false;
    const p = byId(id) || OFF; S.cur = p.id; loaded = p;
    if (TU()) TU().load(p.data || {}, { id: p.id, name: p.name });
    emit(); return p;
  }
  // 当前值和所选那份保存的是否不同（官方默认 = 有任何改动）
  // 旧配置按拆分后的样子比（TUNE.split），否则刚读进来的旧配置就显示“未保存”
  const values = p => TU().split(TU().alias(p.data || {}));
  const value = (data, k) => data[k] ?? TU().fallback(k, data);
  function changes(p, keys) {
    const T = TU(), saved = values(p), edits = {};
    for (const k of keys) if (T.has(k) && Math.abs(T.get(k) - value(saved, k)) > 1e-9) edits[k] = T.get(k);
    return edits;
  }
  function dirty(keys) {
    const p = loaded, T = TU();
    if (!T) return false;
    return keys ? Object.keys(changes(p, keys)).length > 0 : !sameData(T.over(), T.split ? T.split(p.data || {}) : p.data);
  }
  // 晚到的默认档等回主菜单再应用；调参草稿和手动选档保持原样。
  function applyDefault() {
    if (!autoDefault || !S.online || CS.canApplyDefault?.() === false) return false;
    autoDefault = false;
    if (S.cur !== OFF.id || S.def === OFF.id || dirty()) return false;
    select(S.def);
    return true;
  }
  async function getProfiles(ms) {
    const j = await req('GET', '/api/profiles', null, ms);
    if (!Array.isArray(j.profiles)) throw new Error('服务器没有返回配置列表');
    return j;
  }
  function readProfiles(retry) {
    if (readPromise) return readPromise;
    if (S.busy) return Promise.resolve(false);
    S.loading = true; S.err = ''; S.op = 'load';
    readPromise = (async () => {
      try {
        let j;
        if (retry) {
          try { j = await getProfiles(2500); }
          catch (e) { await new Promise(resolve => setTimeout(resolve, 750)); }
        }
        take(j || await getProfiles());
        S.status = 'idle';
      } catch (e) {
        S.online = false; S.status = 'offline'; S.err = String(e && e.message || e);
      } finally {
        S.ready = true; S.loading = false; readPromise = null;
      }
      if (!applyDefault()) emit();
      return S.online;
    })();
    emit();
    return readPromise;
  }
  // 旧档继承只用于求值。仅在改到对应旧键时才需要把 3V3 的值单独写出，
  // 否则保存 5V5 也会在服务器上凭空生成一组 3V3 参数。
  function mergeChanges(data, edits) {
    const T = TU(), resolved = { ...T.split(data || {}), ...edits }, next = { ...data, ...edits };
    for (const k in edits) if (Math.abs(next[k] - T.fallback(k, resolved)) < 1e-9) delete next[k];
    for (const [a, b] of T.SPLIT) {
      if (!(a in edits) && !(b in edits)) continue;
      if (a in next || b in resolved) next[b] = resolved[b] ?? T.def(b);
      if (!(a in next) && next[b] === T.def(b)) delete next[b];
    }
    return next;
  }

  // op：'save' / 'saveas' / 'rename' / 'del' / 'def'，出错时显示是哪一步失败
  async function run(fn, okMsg, op) {
    S.busy = true; S.status = 'saving'; S.err = ''; S.op = op || ''; emit();
    try { const j = await fn(); take(j); S.status = okMsg || 'saved'; if (S.status === 'saved') S.savedAt = Date.now(); return true; }
    catch (e) { S.status = 'error'; S.err = String(e && e.message || e); console.warn('[cfg] ' + (op || '') + ' 失败：' + S.err); return false; }
    finally { S.busy = false; emit(); }
  }
  // 写入后立刻重新 GET，确认服务器上那份的名字和数据与刚提交的一致；不一致就报错（仍用服务器的数据，本地保持未保存）
  async function putVerify(id, name, data, ifUpdated = null) {
    await req('PUT', '/api/profiles/' + id, { name, data, ifUpdated });
    const g = await req('GET', '/api/profiles');
    take(g);
    const p = S.profiles.find((x) => x.id === id);
    if (!p) throw new Error('校验失败：服务器上找不到这份配置');
    if (p.name !== name || !sameData(p.data, data)) throw new Error('校验失败：服务器上的数据和本地不一致');
    if (S.cur === id) loaded = p;
    return g;
  }
  const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const nm = (s) => String(s || '').trim().slice(0, 30);

  const CS = {
    api: api, S: S, OFF: OFF, byId: byId, dirty: dirty, select: select,
    on(fn) { subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    list() { return [OFF].concat(S.profiles); },
    cur() { return byId(S.cur) || OFF; },
    applyDefault,
    refresh() { return readProfiles(false); },
    // 历史版本：服务器最近 200 条写入记录里属于当前这份的保存（新的在前）
    async history() {
      const j = await req('GET', '/api/history');
      return (Array.isArray(j.history) ? j.history : []).filter((h) => h && h.id === S.cur && h.op !== 'delete' && h.data && typeof h.data === 'object');
    },
    // 载入某个历史版本：作为未保存改动
    loadData(data) { const T = TU(); if (!T) return false; const p = byId(S.cur) || OFF; T.load(data || {}, { id: p.id, name: p.name }); S.status = 'imported'; S.err = ''; emit(); return true; },
    // 导出：当前调参台里的值（含未保存改动）
    exportObj() {
      const p = byId(S.cur) || OFF;
      return { app: 'pixel-hoops', kind: 'tune-profile', v: 1, id: p.id, name: p.name, updated: p.updated || null, exported: new Date().toISOString(), dirty: dirty(), data: TU() ? TU().over() : {} };
    },
    // 导入：接受导出文件 {data:{...}} 或直接的 {键: 数值}；套用到当前这份，作为未保存改动（需要手动保存）
    importText(txt) {
      let o; try { o = JSON.parse(String(txt || '')); } catch (e) { return { ok: false, err: 'JSON 格式不对' }; }
      if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, err: '内容不是配置对象' };
      const d = o.data && typeof o.data === 'object' && !Array.isArray(o.data) ? o.data : o.kind || o.app ? null : o;
      if (!d) return { ok: false, err: '没有 data 字段' };
      const T = TU(); if (!T) return { ok: false, err: '调参表未就绪' };
      const use = {}, skip = [];
      for (const k in d) { const v = d[k], m = T.meta && T.meta(k); if (m && !m.tmp && (typeof v === 'number' && isFinite(v) || typeof v === 'boolean')) use[k] = +v; else skip.push(k); }
      if (!Object.keys(use).length && Object.keys(d).length) return { ok: false, err: '没有可识别的参数', skip: skip };
      const p = byId(S.cur) || OFF; T.load(use, { id: p.id, name: p.name });
      S.status = 'imported'; S.err = ''; emit();
      return { ok: true, n: Object.keys(use).length, skip: skip, name: o.name || '' };
    },
    // 另存为：新建一份，内容 = 当前与官方默认不同的项
    async saveAs(name, keys) {
      const id = newId(), n = nm(name) || '未命名';
      const data = keys ? mergeChanges({}, changes(OFF, keys)) : TU() ? TU().over() : {};
      const ok = await run(() => putVerify(id, n, data), 'saved', 'saveas');
      if (ok) { S.cur = id; loaded = byId(id); if (TU()) TU().cur = { id: id, name: n }; emit(); }
      return ok;
    },
    // 保存：覆盖当前这份（官方默认不可覆盖）
    async save(keys) {
      const p = loaded; if (p.id === 'official') return false;
      if (keys) {
        const edits = changes(p, keys);
        return run(async () => {
          const list = await req('GET', '/api/profiles'), current = list.profiles.find(row => row.id === p.id);
          if (!current) throw new Error('这份配置已不存在');
          // 只合并互不冲突的参数。GET 之后发生的更新由 PUT 在写入时校验。
          const base = values(p), latest = values(current);
          for (const k in edits) {
            const remote = value(latest, k);
            if (Math.abs(remote - value(base, k)) > 1e-9 && Math.abs(remote - edits[k]) > 1e-9) {
              throw new Error('同一参数已在云端更新，请另存草稿或重新载入');
            }
          }
          const verified = await putVerify(p.id, current.name, mergeChanges(current.data, edits), current.updated);
          if (S.cur === p.id) {
            // 云端其它字段可能已更新。保留本地草稿（含保存中又改的滑条），其余值以读回的配置为准。
            const T = TU(), draft = changes(p, T.list().filter(d => !d.tmp).map(d => d.k));
            for (const k in edits) {
              if (Math.abs(T.get(k) - edits[k]) < 1e-9) delete draft[k];
              else draft[k] = T.get(k);
            }
            const saved = byId(p.id);
            T.load(mergeChanges(saved.data, draft), {id:saved.id, name:saved.name});
          }
          return verified;
        }, 'saved', 'save');
      }
      return run(() => putVerify(p.id, p.name, TU() ? TU().over() : {}, p.updated), 'saved', 'save');
    },
    async rename(name) {
      const p = loaded, n = nm(name); if (p.id === 'official' || !n) return false;
      const ok = await run(() => putVerify(p.id, n, p.data || {}, p.updated), 'saved', 'rename');
      if (ok && TU()) TU().cur = { id: p.id, name: n };
      emit(); return ok;
    },
    async del() {
      const p = byId(S.cur); if (!p || p.id === 'official') return false;
      const ok = await run(() => req('DELETE', '/api/profiles/' + p.id), 'idle', 'del');
      if (ok) select(S.def);   // 删掉后切回默认那份
      return ok;
    },
    async setDefault(id) {
      id = id || S.cur; if (!byId(id)) return false;
      return run(() => req('POST', '/api/default', { id: id }), 'idle', 'def');
    },
  };
  PH.CS = CS;
  // 有未保存改动（或正在保存）时刷新 / 关闭页面先弹浏览器确认框
  window.addEventListener('beforeunload', (e) => { if (S.busy || dirty()) { e.preventDefault(); e.returnValue = ''; return ''; } });

  // 后台读取，失败后补一次只读请求；菜单和开赛不等。
  CS.boot = readProfiles(true);
})();
