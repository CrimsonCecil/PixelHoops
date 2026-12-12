// PIXEL HOOPS - 本机联机诊断：按对局记录连接事件和性能摘要，仅在玩家导出时生成文件。
(function () {
  const PH = window.PH, STORE = 'reports', LIMIT = 2, memory = new Map();
  const now = () => performance.now();
  const tag = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2, '0')).join('');
  const validTag = v => typeof v === 'string' && /^[0-9a-f]{24}$/.test(v);
  const num = v => Number.isFinite(v) ? Math.round(v) : null;
  const choices = (s, a) => a.includes(s) ? s : null;
  const counters = () => ({ frames: 0, frameMs: 0, maxFrameMs: 0, framesOver50: 0, rxStates: 0, txStates: 0, rxStateBytes: 0, txStateBytes: 0, rxInputs: 0, txInputs: 0,
    maxRxGapMs: 0, seqGaps: 0, staleStates: 0, staleInputs: 0, bufferSkips: 0 });
  const countKeys = ['rxStates', 'txStates', 'rxStateBytes', 'txStateBytes', 'rxInputs', 'txInputs', 'seqGaps', 'staleStates', 'staleInputs', 'bufferSkips'];
  let current, base = 0, sampleAt = 0, savedAt = 0, lastFrame = null, lastRx = null, bucket, timer, dbPromise, memoryOnly = false;
  function db() {
    if (!dbPromise) dbPromise = new Promise(resolve => {
      try {
        const req = indexedDB.open('pixelhoops-local-net-v1', 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('recent', ['role', 'kind', 'startedMs']);
        req.onsuccess = () => resolve(req.result);
        req.onerror = req.onblocked = () => resolve(null);
      } catch { resolve(null); }
    });
    return dbPromise;
  }
  function recent(list) {
    const groups = new Map();
    return list.sort((a, b) => b.startedMs - a.startedMs).filter(r => {
      const k = r.role + ':' + r.kind, n = groups.get(k) || 0;
      groups.set(k, n + 1); return n < LIMIT;
    });
  }
  async function save(r) {
    if (!r) return;
    memory.set(r.id, r);
    const keep = new Set(recent([...memory.values()]).map(s => s.id));
    for (const k of memory.keys()) if (!keep.has(k)) memory.delete(k);
    const d = await db(); if (!d) { memoryOnly = true; return; }
    try {
      await new Promise((ok, fail) => {
        const tx = d.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE);
        tx.oncomplete = ok; tx.onerror = tx.onabort = fail;
        st.put(r);
        // 每个窗口独立写记录；删除旧项与本次写入处于同一事务。
        const range = IDBKeyRange.bound([r.role, r.kind, 0], [r.role, r.kind, Number.MAX_SAFE_INTEGER]);
        const q = st.index('recent').openKeyCursor(range, 'prev'); let n = 0;
        q.onsuccess = () => { const c = q.result; if (c) { if (++n > LIMIT) st.delete(c.primaryKey); c.continue(); } };
      });
    } catch { memoryOnly = true; }
  }
  const events = new Set(('rtc-config ice-config ice-config-http ice-end-rejected ws-open ws-ready ws-close join-sent joined reject negotiating offer-sent offer-received answer-sent answer-received ' +
    'ice-state ice-error gather-state candidate-rejected candidate-overflow channel-open channel-close route direct-failed timeout ' +
    'peer-left failure match-start match-over tab-hidden tab-visible menu-open menu-close').split(' '));
  const values = new Set(('in-flight backoff timeout turn-available stun-only cached unavailable relay local p2p direct turn lan ctrl state input new checking connected completed disconnected failed closed gathering complete ' +
    'ice data browser signal lost version full signal-wait join-wait direct-wait control-wait setup socket no-room reconnect ' +
    'InvalidStateError OperationError TypeError other').split(' '));
  function event(type, peer = 0, detail = null) {
    if (!current || !events.has(type)) return;
    const e = { atMs: Math.round(now() - base), type };
    if (Number.isSafeInteger(peer) && peer > 0) e.peer = peer;
    if (typeof detail === 'number' && Number.isFinite(detail)) e.code = Math.round(detail);
    else if (detail != null) e.value = values.has(detail) ? detail : 'other';
    current.events.push(e);
    if (current.events.length > 240) { current.events.splice(48, 1); current.eventsOmitted++; }
  }
  function peerSnapshot(link) {
    // 调用方只传本地连接概况。逐项取值，不复制候选对象、SDP、地址、错误原文或凭据。
    return {
      peer: num(link.peer), slot: num(link.slot), strict: !!link.strict, transport: choices(link.transport, ['p2p', 'relay', 'local', 'signaling-only']),
      route: choices(link.route, ['lan', 'direct', 'turn']), turnLeg: choices(link.turnLeg, ['udp', 'tcp', 'tls', 'peer']),
      pingMs: num(link.pingMs), iceRttMs: num(link.iceRttMs), bufferedBytes: num(link.bufferedBytes), lastInputAgeMs: num(link.lastInputAgeMs),
      localType: choices(link.localType, ['host', 'srflx', 'prflx', 'relay']), remoteType: choices(link.remoteType, ['host', 'srflx', 'prflx', 'relay']),
      localHost: !!link.localHost, localMdns: !!link.localMdns, remoteHost: !!link.remoteHost, remoteMdns: !!link.remoteMdns,
      localMapped: !!link.localMapped, remoteMapped: !!link.remoteMapped, iceApplied: num(link.iceApplied), iceRejected: num(link.iceRejected)
    };
  }
  function peer(link) {
    if (!current || !Number.isSafeInteger(link?.peer) || link.peer <= 0) return;
    const last = current.peers.findIndex(p => p.peer === link.peer), data = peerSnapshot(link);
    if (last !== -1) current.peers[last] = data;
    else { if (current.peers.length >= 16) current.peers.shift(); current.peers.push(data); }
  }
  function count(key, amount = 1) {
    if (!current || !countKeys.includes(key) || !Number.isSafeInteger(amount) || amount < 1) return;
    bucket[key] += amount;
    if (key === 'rxStates') {
      const t = now();
      if (lastRx != null) bucket.maxRxGapMs = Math.max(bucket.maxRxGapMs, t - lastRx);
      lastRx = t;
    }
  }
  function frame(ts) {
    if (!current || !Number.isFinite(ts) || document.hidden) return;
    if (lastFrame != null && ts > lastFrame) {
      const d = ts - lastFrame; bucket.frames++; bucket.frameMs += d;
      bucket.maxFrameMs = Math.max(bucket.maxFrameMs, d); if (d > 50) bucket.framesOver50++;
    }
    lastFrame = ts;
  }
  function sample(force = false) {
    if (!current) return;
    const t = now(), ms = t - sampleAt;
    if ((!force && ms < 1500) || ms < 1) return;
    const links = (PH.rooms?.diagnosticLinks?.() || []).slice(0, 6).map(peerSnapshot);
    for (const s of links) peer(s);
    const row = { atMs: Math.round(t - base), windowMs: Math.round(ms), visible: !document.hidden,
      phase: choices(current.kind === 'match' ? PH.game?.G?.phase : null, ['check', 'live', 'dead', 'over', 'ft']), fps: bucket.frameMs ? Math.round(1000 * bucket.frames / bucket.frameMs) : null,
      sinceStateMs: lastRx != null ? Math.round(t - lastRx) : null, ...bucket,
      links: links.map(s => ({ peer: s.peer, route: s.route || s.transport, pingMs: s.pingMs, iceRttMs: s.iceRttMs, bufferedBytes: s.bufferedBytes, lastInputAgeMs: s.lastInputAgeMs })) };
    for (const k of ['frameMs', 'maxFrameMs', 'maxRxGapMs']) row[k] = Math.round(row[k]);
    current.samples.push(row);
    if (current.samples.length > 600) { current.samples.shift(); current.samplesOmitted++; }
    current.updatedAt = new Date().toISOString(); sampleAt = t; bucket = counters();
    if (t - savedAt >= 10000) { savedAt = t; void save(current); }
  }
  function begin(role, mode, strict, roomRef = null) {
    if (current) end('left');
    base = sampleAt = savedAt = now(); lastFrame = lastRx = null; bucket = counters();
    current = { id: tag(), roomRef: validTag(roomRef) ? roomRef : null, matchRef: null, role: role === 'host' ? 'host' : 'guest',
      mode: mode === 't3' ? '3v3' : '1v1', kind: 'attempt', status: 'connecting', strict: strict == null ? null : !!strict,
      startedMs: Date.now(), startedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), endedAt: null,
      build: /^[a-z0-9._-]{1,80}$/i.test(window.__V__ || '') ? window.__V__ : null, events: [], peers: [], samples: [], eventsOmitted: 0, samplesOmitted: 0 };
    timer = setInterval(sample, 2000); void save(current);
  }
  function identify(ref, strict) {
    if (!current) return;
    if (validTag(ref)) current.roomRef = ref;
    if (typeof strict === 'boolean') current.strict = strict;
  }
  function match(ref) {
    if (!current) return;
    if (current.kind === 'match') {
      const prev = current;
      end('rematch'); begin(prev.role, prev.mode === '3v3' ? 't3' : 'online', prev.strict, prev.roomRef);
    }
    current.kind = 'match'; current.status = 'playing'; current.matchRef = validTag(ref) ? ref : null;
    current.matchAtMs = Math.round(now() - base); lastRx = null;
    event('match-start'); void save(current);
  }
  function end(status = 'left') {
    if (!current) return;
    clearInterval(timer); sample(true);
    current.status = choices(status, ['left', 'rematch', 'failed', 'page-closed']) || 'left';
    current.updatedAt = current.endedAt = new Date().toISOString(); void save(current); current = null;
  }
  async function report() {
    if (current) { sample(true); await save(current); }
    const d = await db(); let rows = [];
    if (d) try {
      rows = await new Promise((ok, fail) => {
        const q = d.transaction(STORE).objectStore(STORE).getAll(); q.onsuccess = () => ok(q.result); q.onerror = fail;
      });
    } catch { memoryOnly = true; }
    const merged = new Map(rows.map(r => [r.id, r]));
    for (const [id, r] of memory) merged.set(id, r);
    return { format: 'pixelhoops-network-v1', exportedAt: new Date().toISOString(), storage: !d || memoryOnly ? 'memory-fallback' : 'local-indexeddb',
      units: 'atMs is relative to startedAt; RTT, frame and gap times are milliseconds. rx/txStateBytes are application bytes (TX sums recipients). seqGaps include skipped or late snapshots, not measured UDP loss. signaling-only means no game data path. Samples cover the last 600 windows; early handshake events are retained.',
      records: recent([...merged.values()]) };
  }
  async function download() {
    const data = await report(); if (!data.records.length) return false;
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url;
    a.download = 'PixelHoops-联机诊断-' + data.exportedAt.replace(/[:.]/g, '-') + '.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    return data.storage;
  }
  document.addEventListener('visibilitychange', () => {
    if (!current) return;
    event(document.hidden ? 'tab-hidden' : 'tab-visible'); lastFrame = null;
    if (document.hidden) { sample(true); void save(current); }
  });
  window.addEventListener('pagehide', e => { if (e.persisted) { if (current) void save(current); } else end('page-closed'); });
  PH.netDiag = { tag, begin, identify, match, end, event, peer, count, frame, download, report,
    lobby: () => { if (current?.kind === 'attempt') { current.status = 'lobby'; void save(current); } },
    over: () => { if (current?.kind === 'match' && current.status !== 'postgame') { current.status = 'postgame'; event('match-over'); void save(current); } } };
})();
