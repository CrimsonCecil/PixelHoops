// Public-room leases are independent of PeerJS. Older API deployments can still use direct join.
(function () {
  const PH = window.PH;
  let lease = null, timer = null;
  function url(path) { return String(window.__API_BASE__ || '').replace(/\/$/, '') + '/api/rooms' + path; }
  async function request(method, path, data, keepalive = false) {
    const ac = new AbortController(), timeout = setTimeout(() => ac.abort(), 7000);
    try {
      const response = await fetch(url(path), { method, cache: 'no-store', keepalive, signal: ac.signal,
        headers: data ? { 'Content-Type': 'application/json' } : {}, body: data ? JSON.stringify(data) : undefined });
      if (!response.ok) throw new Error('房间大厅暂不可用，可使用下方直连入口');
      return await response.json();
    } finally { clearTimeout(timeout); }
  }
  function stop() {
    clearInterval(timer); timer = null;
    const old = lease; lease = null;
    if (old) Promise.resolve(old.flight).then(() => request('DELETE', '/' + old.code, { token: old.token }, true)).catch(() => {});
  }
  async function publish(code, details, onError) {
    if (lease && lease.code !== code) stop();
    if (!lease) lease = { code, token: crypto.randomUUID() };
    const current = lease;
    // 占位变动立即更新大厅；串行提交，避免较早的人数在网络慢时覆盖较新的值。
    current.beat = () => {
      current.dirty = true;
      if (current.flight) return current.flight;
      current.flight = (async () => {
        while (lease === current && current.dirty) {
          current.dirty = false;
          try { await request('PUT', '/' + code, { ...details(), token: current.token }); }
          catch (e) { if (lease === current) onError(e); }
        }
      })().finally(() => { current.flight = null; });
      return current.flight;
    };
    clearInterval(timer); timer = setInterval(current.beat, 15000);
    await current.beat();
  }
  window.addEventListener('pagehide', stop);
  PH.directory = { list: () => request('GET', ''), publish, update: () => lease?.beat(), stop };
})();
