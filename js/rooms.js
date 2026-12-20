// PIXEL HOOPS - 房间信令、WebRTC 直连和 WebSocket 中继
(function () {
  const PH = window.PH, diag = PH.netDiag;
  const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  // 本轮新增名单和属性会由房主模拟；两边用同一份名单，才能识别新球员。
  const PROTOCOL = 2, T3_LOBBY_VERSION = 2, VERSION_ERROR = '版本不一致，请刷新页面后重试。';
  const MAX_FRAME = 1024 * 1024, RELAY_BUFFER_LIMIT = 8 * 1024, P2P_BUFFER_LIMIT = 12 * 1024, INPUT_HEARTBEAT_MS = 100;
  const RELAY_MAX_INFLIGHT = 2, RELAY_ACK_TIMEOUT_MS = 600, LOCAL_PROBE_MS = 2000;
  // Fallback only. google STUN is unreachable from mainland China, so it is no longer listed.
  // stun.hitv.com also answers over IPv6, which gives most mainland home connections a public, punchable address.
  const FALLBACK_ICE = [{ urls: ['stun:stun.miwifi.com:3478', 'stun:stun.chat.bilibili.com:3478', 'stun:stun.hitv.com:3478', 'stun:stun.qq.com:3478'] }];
  const ICE_REFRESH_MS = 60 * 60 * 1000;
  let iceServers = FALLBACK_ICE, iceAt = -Infinity, iceTried = -Infinity, iceBusy = false, icePending = null;
  // Fetch short-lived TURN credentials from our own backend (GET /api/turn). Never blocks room setup:
  // on any failure we keep whatever we had (own TURN from an earlier fetch, else the STUN fallback).
  function refreshIce() {
    const owner = attempt, log = (kind, value) => { if (attempt === owner) diag?.event(kind, 0, value); };
    const base = window.__API_BASE__, f = window.fetch;
    if (typeof f !== 'function' || !base || /^__.*__$/.test(base)) return;
    if (iceBusy) { log('ice-config', 'in-flight'); return; }
    if (performance.now() - iceAt < ICE_REFRESH_MS) { log('ice-config', 'cached'); return; }
    if (performance.now() - iceTried < 15000) { log('ice-config', 'backoff'); return; }
    iceBusy = true; iceTried = performance.now();
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    let alarm;
    const deadline = new Promise(resolve => {
      alarm = setTimeout(() => { log('ice-config', 'timeout'); resolve(null); ac?.abort(); }, 3000);
    });
    const fetchConfig = Promise.resolve().then(() => f.call(window, base.replace(/\/$/, '') + '/api/turn', { cache: 'no-store', signal: ac?.signal }))
      .then(r => { if (r) log('ice-config-http', r.status); return r?.ok ? r.json() : null; });
    // 即使环境没有 AbortSignal.timeout，自动模式也不能无限等配置而不尝试 WebRTC。
    icePending = Promise.race([fetchConfig, deadline]).then((j) => {
        const list = j && Array.isArray(j.iceServers) ? j.iceServers.filter((x) => x && x.urls) : [];
        if (list.length) { iceServers = list.concat(FALLBACK_ICE); iceAt = performance.now(); }
        log('ice-config', list.some(s => [].concat(s.urls).some(u => /^turns?:/i.test(u))) ? 'turn-available' : 'stun-only');
      })
      .catch(() => log('ice-config', 'unavailable'))
      .then(() => { clearTimeout(alarm); iceBusy = false; icePending = null; });
  }
  // 调参台「联机 强制直连」（存进云端配置 C1 等）：开 = 只走直连 P2P，不用 TURN，也不用房间中继传数据（房间服务器只做信令）；
  // 直连不通时两边都提示「直连失败」。以房主的开关为准：随 offer 发给客人，整个房间一起生效。
  if (PH.TUNE) PH.TUNE.reg([{ k: 'net_direct', cat: 'net', sub: '连接', label: '强制直连', v: 0, mode: 'bool', note: '开 = 联机只尝试直连（P2P），不走 TURN、也不走房间中继；直连不通时双方都提示「直连失败」。以房主的设置为准' }]);
  const DIRECT_MS = 11000, JOIN_MS = 5000;
  const DIRECT_CAUSE = {
    ice: '设备之间没有建立直连',
    data: '网络路径已连通，但游戏数据通道未打开',
    browser: '有一端浏览器没有提供 WebRTC',
    signal: '浏览器未能完成直连协商',
    lost: '已建立的直连断开了'
  };
  const forceDirect = () => !!(PH.TUNE && PH.TUNE.get('net_direct'));
  function noteCandidate(info, c) {
    const line = typeof c === 'string' ? c : typeof c?.candidate === 'string' ? c.candidate : '';
    const type = c?.type || / typ (\w+)/.exec(line)?.[1], addr = c?.address || line.split(' ')[4] || '';
    if (type === 'host') { info.host = true; info.mdns ||= /\.local\.?$/i.test(addr); }
    else if (type === 'srflx' || type === 'prflx') info.public.add(addr.includes(':') ? 'IPv6' : 'IPv4');
  }
  const iceSummary = (i) => '设备候选' + (i.host ? (i.mdns ? '有（mDNS）' : '有') : '无') +
    '，公网候选' + ([...i.public].sort().join('+') || '无');
  // Selected ICE pair from getStats(): route, our TURN leg's transport ('udp' | 'tcp' | 'tls', 'peer' when only the
  // other side relays) and the ICE-level RTT in ms, so the HUD can tell a slow route from queueing in the game.
  function routeInfo(stats) {
    const cands = new Map(), pairs = []; let selId = '';
    stats.forEach((r) => {
      if (r.type === 'transport' && r.selectedCandidatePairId) selId = r.selectedCandidatePairId;
      else if (r.type === 'local-candidate' || r.type === 'remote-candidate') cands.set(r.id, r);
      else if (r.type === 'candidate-pair') pairs.push(r);
    });
    const pair = (selId && pairs.find((x) => x.id === selId)) || pairs.find((x) => x.nominated && x.state === 'succeeded');
    if (!pair) return null;
    const lc = cands.get(pair.localCandidateId), rc = cands.get(pair.remoteCandidateId);
    const localRelay = !!lc && lc.candidateType === 'relay', remoteRelay = !!rc && rc.candidateType === 'relay';
    const rtt = Number.isFinite(pair.currentRoundTripTime) ? Math.round(pair.currentRoundTripTime * 1000) : null;
    const lan = (c) => c?.candidateType === 'host' &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|127\.|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:|::1$)|\.local\.?$/i.test(c.address || c.ip || '');
    return {
      route: localRelay || remoteRelay ? 'turn' : lc?.candidateType && rc?.candidateType ? 'direct' : '',
      proto: localRelay ? String(lc.relayProtocol || lc.protocol || '').toLowerCase() : remoteRelay ? 'peer' : '',
      rtt, hostPath: lan(lc) && lan(rc), localType: lc?.candidateType || null, remoteType: rc?.candidateType || null,
    };
  }
  function directIce(list) {
    const out = [];
    for (const s of list) {
      const urls = (Array.isArray(s.urls) ? s.urls : [s.urls]).filter((u) => typeof u === 'string' && !/^turns?:/i.test(u));
      if (urls.length) out.push({ ...s, urls });
    }
    return out;
  }
  // Run fn now if no credential fetch is in flight, otherwise right after it settles (<= 3 s, never rejects).
  function whenIce(fn) { if (icePending) icePending.then(fn); else fn(); }
  const room = { peer: null, role: '', code: '', links: new Map(), active: false, ping: null, transport: '', route: '', relayProto: '', iceRtt: null, direct: false, hostPath: false };
  let attempt = 0, pending = null, timeout, checkDeadline, stopRecovery, traceRef = null, peerSeq = 0;
  let stateSeq = 0, inputSeq = 0, lastInputKey = '', lastInputAt = -Infinity;
  let nextFxRound = 0, fxSeq = 0;

  function clearDeadline() {
    clearTimeout(timeout);
    if (checkDeadline) {
      document.removeEventListener('visibilitychange', checkDeadline);
      window.removeEventListener('pageshow', checkDeadline);
      checkDeadline = null;
    }
  }

  function isDroppableState(msg) {
    const s = msg?.type === 'state' ? msg : msg?.msg?.type === 'state' ? msg.msg : null;
    return !!(s && !(Array.isArray(s.state?.audio) && s.state.audio.length));
  }
  function linkBuffer(conn) {
    if (typeof conn?.bufferInfo === 'function') return conn.bufferInfo();
    return { amount: 0, limit: RELAY_BUFFER_LIMIT };
  }
  function write(conn, msg) {
    if (!conn || !conn.open) return;
    if (isDroppableState(msg)) {
      const { amount, limit } = linkBuffer(conn);
      if (amount > limit) { diag?.count('bufferSkips'); return; }
    }
    conn.send(msg);
  }
  function congested() {
    if (!room.links.size) return false;
    for (const link of room.links.values()) {
      if (!link.conn.open) continue;
      if (typeof link.conn.relayCongested === 'function' && link.conn.relayCongested()) continue;
      const { amount, limit } = linkBuffer(link.conn);
      if (amount <= limit) return false;
    }
    return true;
  }
  function deltaOk() {
    let any = false;
    for (const link of room.links.values()) if (link.conn.open) { if (!link.conn.delta) return false; any = true; }
    return any;
  }
  function relaying() {
    if (room.role === 'guest') return room.transport === 'relay';
    for (const link of room.links.values()) if (link.conn.open && link.conn.transport === 'relay') return true;
    return false;
  }
  function syncTransport() {
    if (room.role === 'guest') {
      room.transport = pending?.open ? pending.transport : '';
      room.route = room.transport === 'p2p' ? (pending.route || '') : '';
      room.relayProto = room.route === 'turn' ? (pending.relayProto || '') : '';
      room.iceRtt = room.transport === 'p2p' ? pending.iceRtt ?? null : null;
      room.direct = !!(pending?.open && pending.direct);
      room.hostPath = room.route === 'direct' && !!pending.hostPath;
      return;
    }
    let any = false, anyRelay = false, anyP2p = false, anyTurn = false, allDirect = true, direct = false, allLan = true, proto = '', rtt = null;
    for (const link of room.links.values()) {
      if (!link.conn.open) continue;
      any = true;
      allLan &&= !!link.conn.hostPath; allDirect &&= link.conn.route === 'direct';
      if (link.conn.direct) direct = true;
      if (link.conn.transport === 'relay') anyRelay = true;
      else if (link.conn.transport === 'p2p') {
        anyP2p = true;
        if (link.conn.route === 'turn') { anyTurn = true; if (!proto || link.conn.relayProto === 'tcp' || link.conn.relayProto === 'tls') proto = link.conn.relayProto || proto; }
        if (Number.isFinite(link.conn.iceRtt)) rtt = rtt == null ? link.conn.iceRtt : Math.max(rtt, link.conn.iceRtt);
      }
    }
    room.transport = !any ? '' : anyRelay ? 'relay' : anyP2p ? 'p2p' : 'local';
    room.route = room.transport !== 'p2p' ? '' : anyTurn ? 'turn' : allDirect ? 'direct' : '';
    room.relayProto = room.route === 'turn' ? proto : '';
    room.iceRtt = room.transport === 'p2p' ? rtt : null;
    room.direct = direct;
    room.hostPath = any && room.route === 'direct' && allLan;
  }
  function relayURL(code, role, secret) {
    const base = window.__API_BASE__;
    if (!base || /^__.*__$/.test(base)) return '';
    try {
      const url = new URL(base.replace(/\/$/, '') + '/api/rooms/' + code + '/ws');
      if (!['http:', 'https:'].includes(url.protocol)) return '';
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('role', role);
      if (secret) url.searchParams.set('token', secret);
      return url.href;
    } catch { return ''; }
  }
  function createLink(relaySend, relayEnd, relayBuffered, isHost, direct = false, localChannelName = '') {
    const listeners = new Map(), peer = ++peerSeq;
    const note = (name, value) => diag?.event(name, peer, value);
    let iceApplied = 0, iceRejected = 0, localType = null, remoteType = null;
    let pc = null, ctrl = null, stateCh = null, inCh = null, pendingIce = [], closed = false, relayAlive = true, directTimer, routeTimer;
    const localIce = { host: false, mdns: false, public: new Set() }, peerIce = { host: false, mdns: false, public: new Set() };
    let wasDirect = false;
    const noteSdp = (info, desc) => {
      if (typeof desc?.sdp !== 'string') return;
      for (const c of desc.sdp.match(/^a=candidate:.*$/gm) || []) noteCandidate(info, c);
    };
    const causeNow = () => wasDirect ? 'lost' : ['connected', 'completed'].includes(pc?.iceConnectionState) ? 'data' : 'ice';
    const directFail = (cause) => '直连失败：' + (DIRECT_CAUSE[cause] || DIRECT_CAUSE.ice) + '。本机' + iceSummary(localIce) +
      '；收到对方' + iceSummary(peerIce) + '。可关闭「强制直连」后重新建房。';
    let bc = null, localUp = false, localTimer = null, probeTimer = null;
    const inFlight = [];
    function pruneInFlight(now) {
      while (inFlight.length && now - inFlight[0].at > RELAY_ACK_TIMEOUT_MS) inFlight.shift();
    }
    const link = {
      open: false, peer,
      summary(slot, pingMs, lastInputAgeMs = null) {
        return { peer, slot, pingMs, lastInputAgeMs, strict: this.direct, transport: this.direct && this.transport === 'relay' ? 'signaling-only' : this.transport, route: this.hostPath ? 'lan' : this.route,
          turnLeg: this.relayProto, iceRttMs: this.iceRtt, bufferedBytes: this.bufferInfo().amount, localType, remoteType, iceApplied, iceRejected,
          localHost: localIce.host, localMdns: localIce.mdns, localMapped: !!localIce.public.size,
          remoteHost: peerIce.host, remoteMdns: peerIce.mdns, remoteMapped: !!peerIce.public.size };
      },
      transport: 'relay',
      route: '',            // 'direct' | 'turn' | '' : which ICE path the data channel really uses (diagnostics only)
      relayProto: '',       // our TURN leg: 'udp' | 'tcp' | 'tls' | 'peer' (only the other side relays)
      iceRtt: null,         // ICE-level RTT of the selected pair, ms
      hostPath: false,
      direct: false,        // net_direct: P2P without TURN only; the room server carries signaling, never game data
      delta: false,         // guest merges delta state snapshots (sent in its join)
      reason: '',           // why the link was failed (shown to the user)
      on(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); return this; },
      emit(type, msg) { for (const fn of listeners.get(type) || []) fn(msg); },
      ackState(seq) {
        if (!Number.isInteger(seq)) return;
        while (inFlight.length && inFlight[0].seq <= seq) inFlight.shift();
      },
      resetFlow() { inFlight.length = 0; },
      relayCongested() {
        if (!this.pacing || this.transport !== 'relay') return false;
        pruneInFlight(performance.now());
        return inFlight.length >= RELAY_MAX_INFLIGHT;
      },
      bufferInfo() {
        if (localUp && bc) return { amount: 0, limit: P2P_BUFFER_LIMIT };
        if (ctrl && ctrl.readyState === 'open') {
          const ch = stateCh && stateCh.readyState === 'open' ? stateCh : ctrl;
          return { amount: ch.bufferedAmount || 0, limit: P2P_BUFFER_LIMIT };
        }
        return { amount: relayBuffered(), limit: RELAY_BUFFER_LIMIT };
      },
      send(msg) {
        if (!this.open) return;
        if (localUp && bc) {
          try { bc.postMessage({ fromHost: isHost, msg }); return; } catch { dropLocal(); }
        }
        if (ctrl && ctrl.readyState === 'open') {
          const droppable = isDroppableState(msg);
          // input: unordered + reliable (seq-stamped) so a lost packet never blocks newer key states;
          // state: unordered, no retransmit; everything else: ordered ctrl.
          const ch = droppable && stateCh && stateCh.readyState === 'open' ? stateCh
            : msg && msg.type === 'input' && inCh && inCh.readyState === 'open' ? inCh : ctrl;
          if (droppable && (ch.bufferedAmount || 0) > P2P_BUFFER_LIMIT) { diag?.count('bufferSkips'); return; }
          try {
            const raw = JSON.stringify(msg);
            const bytes = new TextEncoder().encode(raw).length;
            if (bytes <= MAX_FRAME) {
              ch.send(raw);
              if (msg?.type === 'state') diag?.count('txStateBytes', bytes);
              else if (msg?.type === 'input') diag?.count('txInputs');
              return;
            }
          } catch { /* Fall back to relay if DataChannel send fails. */ }
        }
        if (this.direct) return;
        const droppable = isDroppableState(msg);
        if (droppable && this.relayCongested()) return;
        if (this.pacing && msg?.type === 'state' && Number.isInteger(msg.seq)) {
          const now = performance.now();
          pruneInFlight(now);
          inFlight.push({ seq: msg.seq, at: now });
          if (inFlight.length > 16) inFlight.shift();
        }
        relaySend(msg);
      },
      armDirect() {
        if (this.direct || closed) return;
        this.direct = true;
        syncTransport();
        directTimer = setTimeout(() => { if (!(localUp && bc) && !(ctrl && ctrl.readyState === 'open')) this.fail(causeNow()); }, DIRECT_MS);
      },
      fail(cause) {
        if (closed) return;
        this.reason = directFail(cause); note('direct-failed', cause); diag?.peer(this.summary());
        relaySend({ type: 'rtc', kind: 'fail', direct: true, cause, ...(isHost && traceRef ? { diagRef: traceRef } : {}) });
        this.close();
      },
      detachRelay() {
        relayAlive = false;
        if (closed) return;
        if (this.transport === 'relay') { this.close(); return; }
        if (this.transport === 'local' && localUp && bc) {
          clearTimeout(probeTimer);
          probeTimer = setTimeout(() => { probeTimer = null; if (!closed) link.close(); }, 1500);
          try { bc.postMessage({ fromHost: isHost, ctrl: 'probe' }); } catch { link.close(); }
        }
      },
      startRtc() {
        if (closed) return;
        if (isHost && localChannelName && typeof window.BroadcastChannel === 'function' && !bc) {
          startLocal(localChannelName);
          relaySend(link.direct ? { type: 'rtc', kind: 'local-offer', ch: localChannelName, direct: true } : { type: 'rtc', kind: 'local-offer', ch: localChannelName });
        }
        if (localUp || pc) return;
        if (typeof window.RTCPeerConnection !== 'function') { if (this.direct) this.fail('browser'); return; }
        // 直连只用本机候选和 STUN，TURN 请求慢也马上开始。
        if (!this.direct && icePending) { whenIce(() => { if (!closed && !pc) this.startRtc(); }); return; }
        try { setupPc(this.direct); } catch { if (this.direct) this.fail('browser'); return; }
        try {
          attachChannel(pc.createDataChannel('ctrl', { ordered: true }), 'ctrl');
          attachChannel(pc.createDataChannel('state', { ordered: false, maxRetransmits: 0 }), 'state');
          attachChannel(pc.createDataChannel('input', { ordered: false }), 'input');
          const cur = pc;
          note('negotiating');
          cur.createOffer().then(offer => sendDescription(cur, offer)).catch(() => { if (pc === cur) dropPc('signal'); });
        } catch { dropPc('signal'); }
      },
      handleRtc(msg) {
        if (closed || !msg) return;
        if (msg.kind === 'local-offer' && !isHost && typeof msg.ch === 'string' && msg.ch && typeof window.BroadcastChannel === 'function') {
          if (msg.direct === true) this.armDirect();
          if (!bc) startLocal(msg.ch);
          return;
        }
        if (localUp) return;
        if (msg.kind === 'fail') {
          if (this.direct || !isHost && msg.direct === true) {
            if (!isHost) diag?.identify(msg.diagRef, true);
            const cause = typeof msg.cause === 'string' && Object.hasOwn(DIRECT_CAUSE, msg.cause) ? msg.cause : causeNow();
            this.reason = directFail(cause); note('direct-failed', cause); diag?.peer(this.summary()); this.close();
          }
          return;
        }
        if (msg.kind === 'offer' && !isHost && msg.direct === true) this.armDirect();
        if (typeof window.RTCPeerConnection !== 'function') { if (this.direct) this.fail('browser'); return; }
        if (msg.kind === 'offer' && !isHost && msg.sdp && !pc && icePending && !this.direct) {
          whenIce(() => { if (!closed) this.handleRtc(msg); });
        } else if (msg.kind === 'offer' && !isHost && msg.sdp) {
          if (!pc) { try { setupPc(this.direct); } catch { if (this.direct) this.fail('browser'); return; } }
          note('offer-received'); noteSdp(peerIce, msg.sdp);
          diag?.identify(msg.diagRef, this.direct);
          const cur = pc;
          cur.setRemoteDescription(msg.sdp).then(async () => {
            if (closed || pc !== cur) return;
            flushIce(cur); await sendDescription(cur, await cur.createAnswer());
          }).catch(() => { if (pc === cur) dropPc('signal'); });
        } else if (msg.kind === 'answer' && isHost && pc && msg.sdp) {
          note('answer-received'); noteSdp(peerIce, msg.sdp);
          const cur = pc;
          cur.setRemoteDescription(msg.sdp).then(() => flushIce(cur)).catch(() => { if (pc === cur) dropPc('signal'); });
        } else if ((msg.kind === 'ice' && msg.candidate) || msg.kind === 'ice-end') {
          const c = msg.kind === 'ice-end' ? null : msg.candidate;
          if (c) noteCandidate(peerIce, c);
          if (pc?.remoteDescription) addIce(pc, c);
          else if (pendingIce.length < 64) pendingIce.push(c);
          else note('candidate-overflow');
        }
      },
      close() {
        if (!this.open && closed) return;
        closed = true;
        clearTimeout(routeTimer);
        clearTimeout(directTimer);
        const wasOpen = this.open;
        this.open = false;
        if (localUp && bc) { try { bc.postMessage({ fromHost: isHost, ctrl: 'close' }); } catch {} }
        dropLocal();
        dropPc();
        relayEnd();
        syncTransport();
        if (wasOpen) this.emit('close');
      }
    };
    function upgradeTransport(next) {
      if (closed || link.transport === next) return;
      link.transport = next;
      inFlight.length = 0;
      syncTransport();
      if (link.open) link.send({ type: 'ping', t: performance.now() });
    }
    function dropLocal() {
      clearTimeout(localTimer); localTimer = null;
      clearTimeout(probeTimer); probeTimer = null;
      const old = bc; bc = null;
      const wasUp = localUp; localUp = false;
      if (old) { old.onmessage = null; try { old.close(); } catch {} }
      if (wasUp && link.transport === 'local') {
        link.transport = ctrl && ctrl.readyState === 'open' ? 'p2p' : 'relay';
        syncTransport();
        if (!closed && link.transport === 'relay') {
          if (link.direct) link.fail(causeNow());
          else if (!relayAlive) link.close();
        }
      }
    }
    function startLocal(name) {
      try { bc = new window.BroadcastChannel(name); } catch { return; }
      bc.onmessage = (ev) => {
        const d = ev?.data;
        if (closed || !d || d.fromHost === isHost) return;
        if (d.ctrl === 'ack' && isHost) {
          clearTimeout(localTimer); localTimer = null;
          clearTimeout(directTimer);
          localUp = true;
          try { bc.postMessage({ fromHost: true, ctrl: 'ready' }); } catch {}
          dropPc();
          upgradeTransport('local');
        } else if (d.ctrl === 'ready' && !isHost) {
          clearTimeout(localTimer); localTimer = null;
          clearTimeout(directTimer);
          localUp = true;
          dropPc();
          upgradeTransport('local');
          if (link.direct && link.open) link.emit('open');
        } else if (d.ctrl === 'probe') {
          try { bc.postMessage({ fromHost: isHost, ctrl: 'probe-ack' }); } catch {}
        } else if (d.ctrl === 'probe-ack') {
          clearTimeout(probeTimer); probeTimer = null;
        } else if (d.ctrl === 'close') {
          link.close();
        } else if (localUp && link.open && d.msg && typeof d.msg === 'object') {
          link.emit('data', d.msg);
        }
      };
      if (!isHost) { try { bc.postMessage({ fromHost: false, ctrl: 'ack' }); } catch {} }
      localTimer = setTimeout(() => { if (!localUp) dropLocal(); }, LOCAL_PROBE_MS);
    }
    // 'p2p' only means the DataChannel is open. Ask WebRTC which candidate pair was actually selected so the HUD can
    // tell a true direct path from one that is being relayed through our TURN server.
    function probeRoute() {
      const cur = pc;
      if (closed || !cur || typeof cur.getStats !== 'function') return;
      cur.getStats().then((stats) => {
        if (closed || cur !== pc) return;
        const info = routeInfo(stats);
        if (!info) return;
        localType = info.localType; remoteType = info.remoteType;
        if (link.route !== info.route || link.hostPath !== info.hostPath) note('route', info.hostPath ? 'lan' : info.route);
        if (link.route === info.route && link.relayProto === info.proto && link.iceRtt === info.rtt && link.hostPath === info.hostPath) return;
        link.route = info.route; link.relayProto = info.proto; link.iceRtt = info.rtt; link.hostPath = info.hostPath; syncTransport();
      }).catch(() => {});
    }
    function routeLoop() {
      if (closed || !pc || typeof pc.getStats !== 'function') return;
      probeRoute();
      routeTimer = setTimeout(routeLoop, 2000);
    }
    async function sendDescription(cur, draft) {
      if (closed || cur !== pc) return;
      await cur.setLocalDescription(draft);
      if (closed || cur !== pc) return;
      // 浏览器应用后的 SDP 可能已经包含地址候选；仍逐条发后续候选，不必等它收集完。
      const applied = cur.localDescription || draft, kind = draft.type;
      const sdp = { type: applied.type, sdp: applied.sdp };
      noteSdp(localIce, sdp); note(kind === 'offer' ? 'offer-sent' : 'answer-sent');
      relaySend({ type: 'rtc', kind, sdp, ...(kind === 'offer' && traceRef ? { diagRef: traceRef } : {}), ...(kind === 'offer' && link.direct ? { direct: true } : {}) });
    }
    function addIce(cur, candidate) {
      cur.addIceCandidate(candidate).then(() => { if (cur === pc && candidate) iceApplied++; }).catch(e => {
        if (cur !== pc) return;
        if (candidate) { iceRejected++; note('candidate-rejected', e?.name); }
        else note('ice-end-rejected', e?.name);
      });
    }
    function flushIce(cur) {
      if (closed || pc !== cur) return;
      for (const cand of pendingIce.splice(0)) addIce(cur, cand);
    }
    function dropPc(cause = causeNow()) {
      clearTimeout(routeTimer);
      const old = pc; pc = null; ctrl = null; stateCh = null; inCh = null; pendingIce = [];
      if (link.transport === 'p2p') { link.route = ''; link.relayProto = ''; link.iceRtt = null; link.transport = localUp ? 'local' : 'relay'; syncTransport(); }
      if (old) {
        old.onicecandidate = old.onicecandidateerror = old.oniceconnectionstatechange = old.onicegatheringstatechange = old.onconnectionstatechange = old.ondatachannel = null;
        try { old.close(); } catch { /* Ignore close errors. */ }
      }
      if (!closed && link.direct && !localUp) link.fail(cause);
      else if (!closed && !relayAlive && link.transport === 'relay') link.close();
    }
    function attachChannel(ch, kind) {
      const isCtrl = kind === 'ctrl';
      if (kind === 'ctrl') ctrl = ch; else if (kind === 'state') stateCh = ch; else inCh = ch;
      ch.onopen = () => {
        if (closed || localUp) { try { ch.close(); } catch {} return; }
        if (isCtrl) {
          clearTimeout(directTimer);
          wasDirect = link.direct; note('channel-open', 'ctrl'); link.emit('control-open');
          upgradeTransport('p2p'); clearTimeout(routeTimer); routeLoop();
          // Direct-only: the join sent over the signaling socket was ignored by the host, so say hello again over P2P.
          if (!isHost && link.direct && link.open) link.emit('open');
        }
      };
      ch.onmessage = (ev) => {
        if (closed || !link.open || typeof ev.data !== 'string') return;
        const bytes = new TextEncoder().encode(ev.data).length;
        if (bytes > MAX_FRAME) return;
        let data; try { data = JSON.parse(ev.data); } catch { return; }
        if (!isHost && data?.type === 'state') diag?.count('rxStateBytes', bytes);
        link.emit('data', data);
      };
      ch.onclose = () => {
        if (isCtrl && ctrl === ch) {
          note('channel-close', 'ctrl'); ctrl = null;
          clearTimeout(routeTimer);
          if (link.transport === 'p2p') { link.route = ''; link.relayProto = ''; link.iceRtt = null; link.transport = localUp ? 'local' : 'relay'; syncTransport(); }
          if (!closed && link.direct && !localUp) link.fail(causeNow());
          else if (!closed && !relayAlive && link.transport === 'relay') link.close();
        }
        if (kind === 'state' && stateCh === ch) stateCh = null;
        if (kind === 'input' && inCh === ch) inCh = null;
      };
      ch.onerror = () => {};
    }
    function setupPc(direct) {
      const servers = direct ? directIce(iceServers) : iceServers;
      note('rtc-config', servers.some(s => [].concat(s.urls).some(u => /^turns?:/i.test(u))) ? 'turn-available' : 'stun-only');
      pc = new window.RTCPeerConnection({ iceServers: servers });
      const cur = pc;
      cur.oniceconnectionstatechange = () => { if (pc === cur) note('ice-state', cur.iceConnectionState); };
      cur.onicegatheringstatechange = () => { if (pc === cur) note('gather-state', cur.iceGatheringState); };
      cur.onicecandidateerror = e => { if (pc === cur) note('ice-error', e.errorCode); };
      pc.onicecandidate = (ev) => {
        if (closed || pc !== cur) return;
        if (!ev.candidate) { relaySend({ type: 'rtc', kind: 'ice-end' }); return; }
        noteCandidate(localIce, ev.candidate);
        relaySend({ type: 'rtc', kind: 'ice', candidate: ev.candidate });
      };
      pc.onconnectionstatechange = () => {
        if (!pc) return;
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') dropPc();
      };
      if (!isHost) {
        pc.ondatachannel = (ev) => {
          const ch = ev.channel;
          if (!ch) return;
          attachChannel(ch, ch.label === 'state' ? 'state' : ch.label === 'input' ? 'input' : 'ctrl');
        };
      }
    }
    if (direct) link.armDirect();
    return link;
  }
  function voice(data) {
    if (!room.active) return;
    write(room.role === 'host' ? room.links.get(1)?.conn : pending, { ...data, type:'voice' });
  }
  function close() {
    PH.voice?.end();
    if (room.role === 'guest' && room.code && pending?.open) write(pending, { type: 'leave' });
    diag?.end(); attempt++; clearDeadline(); pending = null; traceRef = null; peerSeq = 0;
    stateSeq = 0; inputSeq = 0; lastInputKey = ''; lastInputAt = -Infinity;
    if (stopRecovery) { stopRecovery(); stopRecovery = null; }
    room.links.clear(); room.fxRound = 0;
    Object.assign(room, { peer: null, role: '', code: '', active: false, ping: null, transport: '', route: '', relayProto: '', iceRtt: null, direct: false, hostPath: false });
  }
  function broadcast(msg) {
    let out = msg;
    if (msg?.type === 'state') {
      if (msg.seq == null) out = { ...msg, seq: ++stateSeq };
      diag?.count('txStates');
    } else if (msg?.type === 'start') {
      for (const link of room.links.values()) link.conn.resetFlow?.();
      const matchRef = diag?.tag();
      // 每局固定格式。只要有旧版访客，整局仍发送原有的完整特效和声音。
      room.fxRound = room.links.size && [...room.links.values()].every(l => l.conn.fxEvents) ? ++nextFxRound : 0;
      fxSeq = 0;
      out = { ...msg, afterSeq: stateSeq, fxRound: room.fxRound, ...(matchRef ? { matchRef } : {}) };
      diag?.match(matchRef);
    } else if (msg?.type === 'effects') {
      if (!room.fxRound) return;
      out = { ...msg, round: room.fxRound, seq: ++fxSeq };
    }
    // 房主的中继访客共用一个 WebSocket。在同一帧写入前统一检查水位，
    // 避免第一份完整快照就超出 8 KB，让后面的座位永远收不到初始帧。
    if (isDroppableState(out) && room.links.size > 1) {
      const ready = [];
      for (const { conn } of room.links.values()) {
        if (!conn.open) continue;
        const { amount, limit } = linkBuffer(conn);
        if (amount <= limit) ready.push(conn);
        else diag?.count('bufferSkips');
      }
      for (const conn of ready) conn.send(out);
    } else {
      for (const { conn } of room.links.values()) write(conn, out);
    }
  }
  function cleanInput(input) {
    if (!input || typeof input !== 'object') return null;
    const o = {};
    for (const key of ['mx', 'my', 'dx', 'dy']) o[key] = Number.isFinite(input[key]) ? Math.max(-1, Math.min(1, input[key])) : 0;
    for (const key of ['sprint', 'a1', 'a2', 'a3', 'post', 'dribble', 'hesi', 'rs', 'rsPad', 'pass', 'screen', 'selfAlley', 'ai', 'padFin', 'cut', 'xDown']) o[key] = input[key] === true;
    if (o.a3 && input.touchDribble === true) o.touchDribble = true;
    if (input.k3 && typeof input.k3 === 'object') { o.k3 = {}; for (const key of ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT']) o.k3[key] = input.k3[key] === true; }
    const v = input.passView;
    if (Number.isSafeInteger(input.oopTap) && input.oopTap >= 0) o.oopTap = input.oopTap;
    if (Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Math.abs(v[0]) <= 4 && Number.isFinite(v[1]) && v[1] >= 0.019 && v[1] <= 4) o.passView = [v[0], v[1]];
    if (o.pass && ['chest', 'skip', 'bounce', 'lob', 'alley'].includes(input.passKind)) o.passKind = input.passKind;
    return o;
  }
  function syncHostPing() {
    let best = null;
    for (const link of room.links.values()) {
      if (Number.isFinite(link.ping)) best = best == null ? link.ping : Math.max(best, link.ping);
    }
    room.ping = best;
  }
  function incoming(conn, handlers, token) {
    let slot = -1;
    const onLateJoin = () => { if (slot < 0) { diag?.event('timeout', conn.peer, 'join-wait'); conn.close(); } };
    let watch = setTimeout(onLateJoin, conn.direct ? DIRECT_MS + JOIN_MS : 10000);
    conn.on('control-open', () => { if (conn.direct && slot < 0) { clearTimeout(watch); watch = setTimeout(onLateJoin, JOIN_MS); } });
    conn.on('data', (msg) => {
      if (token !== attempt || !msg || typeof msg !== 'object') return;
      if (slot < 0 && msg.type === 'join') {
        if (msg.protocol !== PROTOCOL || msg.mode === 't3' && msg.lobby3 !== T3_LOBBY_VERSION) { write(conn, { type: 'reject', reason: 'version' }); return; }
        slot = room.active ? -1 : handlers.reserve(msg.mode, room.links);
        if (slot < 0) { write(conn, { type: 'reject' }); return; }
        clearTimeout(watch);
        conn.delta = msg.delta === 1;
        conn.fxEvents = msg.fxEvents === 1; conn.pacing = msg.pacing === 1;
        diag?.event('joined', conn.peer, slot); diag?.lobby();
        room.links.set(slot, { conn, input: null, last: 0, ping: null });
        syncTransport();
        write(conn, { type: 'joined', slot, protocol: PROTOCOL, ...(traceRef ? { diagRef: traceRef } : {}), ...(msg.mode === 't3' ? { lobby3: T3_LOBBY_VERSION } : {}) });
        handlers.change();
      } else if (slot >= 0 && msg.type === 'leave' && room.links.get(slot)?.conn === conn) {
        conn.close();
      } else if (slot >= 0 && msg.type === 'ack' && room.links.get(slot)?.conn === conn && Number.isInteger(msg.seq)) {
        conn.ackState?.(msg.seq);
      } else if (slot >= 0 && msg.type === 'ping' && room.links.get(slot)?.conn === conn && Number.isFinite(msg.t)) {
        write(conn, { type: 'pong', t: msg.t });
      } else if (slot >= 0 && msg.type === 'pong' && room.links.get(slot)?.conn === conn && Number.isFinite(msg.t)) {
        const link = room.links.get(slot), rtt = Math.round(performance.now() - msg.t);
        if (link && rtt >= 0 && rtt < 60000) { link.ping = rtt; syncHostPing(); }
      } else if (slot >= 0 && !room.active && msg.type === 'lobby' && room.links.get(slot)?.conn === conn) {
        handlers.message?.(msg, slot);
      } else if (slot === 1 && room.active && msg.type === 'voice' && room.links.get(slot)?.conn === conn) {
        PH.voice?.receive(msg);
      } else if (slot >= 0 && msg.type === 'skip' && room.active && room.links.get(slot)?.conn === conn) {
        handlers.skip?.(msg, slot);
      } else if (slot >= 0 && msg.type === 'introDone' && room.active && room.links.get(slot)?.conn === conn) {
        handlers.introDone?.(msg, slot);
      } else if (slot >= 0 && msg.type === 'input' && room.active) {
        const link = room.links.get(slot);
        if (!link || link.conn !== conn) return;
        if (Number.isInteger(msg.seq)) {
          if (link.inSeq != null && msg.seq <= link.inSeq) { diag?.count('staleInputs'); return; } // late/duplicate packet from the unordered channel
          link.inSeq = msg.seq;
        }
        link.input = cleanInput(msg.input); link.last = performance.now();
        if (link.input) diag?.count('rxInputs');
      }
    });
    const end = () => {
      clearTimeout(watch);
      if (slot >= 0 && room.links.get(slot)?.conn === conn) {
        diag?.event('peer-left', conn.peer, slot);
        room.links.delete(slot);
        syncHostPing();
        syncTransport();
        if (token === attempt) handlers.change(slot, conn.reason || '');
      }
    };
    conn.on('close', end); conn.on('error', end);
  }
  async function open(code, mode, handlers) {
    close();
    const token = attempt, host = !code;
    room.role = host ? 'host' : 'guest';
    traceRef = host && diag ? diag.tag() : null;
    diag?.begin(room.role, mode, host ? forceDirect() : null, traceRef);
    refreshIce();
    const fail = (reason, category = 'socket') => {
      if (token !== attempt) return;
      diag?.event('failure', 0, category); diag?.end('failed');
      try { close(); } finally { handlers.error(reason); }
    };
    let deadline, stage, relayError = '';
    const deadlineFailure = () => { diag?.event('timeout', 0, stage); fail(!host && relayError || '连接超时，请检查网络或房间号。', stage); };
    function armDeadline(next, ms) {
      if (stage === next) return;
      stage = next; deadline = Date.now() + ms;
      clearTimeout(timeout); timeout = setTimeout(deadlineFailure, ms);
    }
    const expired = () => {
      if (Date.now() < deadline) return false;
      deadlineFailure();
      return true;
    };
    checkDeadline = expired;
    document.addEventListener('visibilitychange', checkDeadline);
    window.addEventListener('pageshow', checkDeadline);
    armDeadline('signal-wait', 15000);
    if (host) code = Array.from(crypto.getRandomValues(new Uint8Array(5)), (n) => alphabet[n % alphabet.length]).join('');
    const secret = host ? Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) => n.toString(16).padStart(2, '0')).join('') : '';
    const url = relayURL(code, host ? 'host' : 'guest', secret);
    if (!url) { fail('在线服务未配置，请检查网络。', 'setup'); return; }
    let searching = host && mode === 'online' && !!handlers.matched;
    let relaySocket = null, relayConn = null, relayTimer, relayWatch, relayRetries = 0;
    let relayUp = false, relayDone = false, ready = false;
    const relayGuests = new Map();
    const alive = () => token === attempt;
    const hostReady = () => {
      if (ready || !alive()) return;
      ready = true; room.code = code; clearDeadline(); handlers.ready(code);
    };
    let lastStateSeq = 0, roundFloor = 0, newestFx = 0;
    const seenFx = new Array(64);
    const guestLink = (conn) => {
      conn.on('open', () => {
        if (!alive() || expired()) { conn.close(); return; }
        if (!room.code) armDeadline(conn.direct ? 'control-wait' : 'join-wait', conn.direct ? JOIN_MS : 15000);
        pending = conn; diag?.event('join-sent', conn.peer, conn.transport);
        syncTransport();
        write(conn, { type: 'join', mode, protocol: PROTOCOL, delta: 1, fxEvents: 1, pacing: 1, ...(mode === 't3' ? { lobby3: T3_LOBBY_VERSION } : {}) });
      });
      conn.on('close', () => { if (alive() && pending === conn) fail(conn.reason || relayError || '已与房主断开连接。', conn.reason ? 'direct' : 'socket'); });
      conn.on('error', () => { if (alive() && pending === conn) fail(relayError || '无法建立连接。'); });
      conn.on('data', (msg) => {
        if (!alive() || pending !== conn || !msg) return;
        if (msg.type === 'reject') fail(msg.reason === 'version' ? VERSION_ERROR : '房间已满、已开赛或比赛模式不同。', msg.reason === 'version' ? 'version' : 'full');
        else if (msg.type === 'joined') {
          if (expired()) return;
          if (msg.protocol !== PROTOCOL || mode === 't3' && (msg.lobby3 !== T3_LOBBY_VERSION || !Number.isInteger(msg.slot) || msg.slot < 1 || msg.slot > 5)) { fail(VERSION_ERROR); return; }
          room.code = code; conn.slot = msg.slot; clearDeadline(); diag?.identify(msg.diagRef, conn.direct); diag?.event('joined', conn.peer, msg.slot); diag?.lobby(); handlers.joined(msg.slot);
        }
        else if (msg.type === 'ping' && Number.isFinite(msg.t)) write(conn, { type: 'pong', t: msg.t });
        else if (msg.type === 'pong' && Number.isFinite(msg.t)) {
          const rtt = Math.round(performance.now() - msg.t);
          if (rtt >= 0 && rtt < 60000) room.ping = rtt;
        }
        else if (msg.type === 'start') {
          // 上一局仍在无序通道中的快照和音效不能进入新一局。
          roundFloor = Number.isSafeInteger(msg.afterSeq) && msg.afterSeq >= 0 ? msg.afterSeq : 0;
          lastStateSeq = roundFloor; lastInputKey = ''; lastInputAt = -Infinity; room.active = true;
          room.fxRound = Number.isSafeInteger(msg.fxRound) && msg.fxRound > 0 ? msg.fxRound : 0;
          newestFx = 0; seenFx.fill(0);
          diag?.match(msg.matchRef); handlers.start(msg.config);
        }
        else if (msg.type === 'voice' && room.active) PH.voice?.receive(msg);
        else if (msg.type === 'effects' && room.active && room.fxRound && msg.round === room.fxRound) {
          const id = msg.seq;
          if (!Number.isSafeInteger(id) || id <= 0 || id <= newestFx - seenFx.length || seenFx[id % seenFx.length] === id) return;
          newestFx = Math.max(newestFx, id); seenFx[id % seenFx.length] = id;
          handlers.effects?.(msg);
        }
        else if (msg.type === 'state' && room.active) {
          if (conn.transport === 'relay' && Number.isInteger(msg.seq)) write(conn, { type: 'ack', seq: msg.seq });
          if (Number.isInteger(msg.seq) && msg.seq <= lastStateSeq) {
            diag?.count('staleStates');
            if (msg.seq > roundFloor && Array.isArray(msg.state?.audio) && msg.state.audio.length) handlers.state({ audio: msg.state.audio });
            return;
          }
          if (Number.isInteger(msg.seq)) {
            if (lastStateSeq > 0 && msg.seq > lastStateSeq + 1) diag?.count('seqGaps', msg.seq - lastStateSeq - 1);
            lastStateSeq = msg.seq;
          }
          if (Array.isArray(msg.state?.players)) diag?.count('rxStates');
          handlers.state(msg.state);
        }
        else if (msg.type === 'lobby' && !room.active) handlers.message?.(msg);
        else if (msg.type === 'skip' && room.active) handlers.skip?.(msg);
      });
    };
    function startRelay() {
      if (!alive() || relaySocket || (!host && relayDone)) return;
      const send = (msg) => {
        if (ws.readyState !== 1) return;
        const data = JSON.stringify(msg);
        const bytes = new TextEncoder().encode(data).length;
        if (bytes <= MAX_FRAME) {
          ws.send(data);
          if (msg.msg?.type === 'state') diag?.count('txStateBytes', bytes);
          else if (msg.type === 'input') diag?.count('txInputs');
        }
      };
      let ws;
      try { ws = new window.WebSocket(searching ? url + '&match=1' : url); } catch {
        relayDone = true;
        fail('房间服务连接失败。');
        return;
      }
      relaySocket = ws;
      if (!host) {
        relayConn = createLink(send, () => ws.close(), () => ws.bufferedAmount || 0, false);
        guestLink(relayConn);
      }
      const conn = relayConn;
      const validSocket = () => alive() && relaySocket === ws;
      if (host) relayWatch = setTimeout(() => { if (validSocket() && !relayUp) ws.close(); }, 10000);
      ws.onopen = () => {
        if (!validSocket()) { ws.close(); return; }
        clearTimeout(relayWatch);
        diag?.event('ws-open');
        if (host) { relayUp = true; relayDone = false; relayRetries = 0; if (!searching) hostReady(); }
      };
      ws.onmessage = (event) => {
        if (!validSocket()) return;
        if (typeof event.data !== 'string') return;
        const bytes = new TextEncoder().encode(event.data).length;
        if (bytes > MAX_FRAME) return;
        let msg; try { msg = JSON.parse(event.data); } catch { return; }
        if (searching && msg?.type === 'match-wait') {
          hostReady();
          return;
        }
        if (searching && msg?.type === 'match-found') {
          searching = false;
          if (msg.code === code) hostReady();
          handlers.matched(msg.code === code ? '' : msg.code);
          return;
        }
        if (!host) {
          if (!conn.open) {
            if (msg?.type === 'relay-ready') { diag?.event('ws-ready'); relayUp = true; conn.open = true; conn.emit('open'); }
            return;
          }
          if (msg?.type === 'relay-close') conn.close();
          else if (msg?.type === 'rtc') {
            if ((msg.kind === 'offer' || msg.kind === 'local-offer') && msg.direct === true && !conn.direct && !room.code) {
              if (expired()) return;
              armDeadline('direct-wait', DIRECT_MS + JOIN_MS);
            }
            conn.handleRtc(msg);
          }
          else if (!conn.direct) { if (msg?.type === 'state') diag?.count('rxStateBytes', bytes); conn.emit('data', msg); }
        } else if (msg?.type === 'peer-open' && Number.isInteger(msg.id)) {
          if (relayGuests.has(msg.id)) return;
          const link = createLink(
            (data) => send({ to: msg.id, msg: data }),
            () => { relayGuests.delete(msg.id); send({ to: msg.id, msg: { type: 'relay-close' } }); },
            () => ws.bufferedAmount || 0,
            true,
            forceDirect(),
            'ph-room-' + code + '-' + msg.id + '-' + Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(36)).join('-')
          );
          relayGuests.set(msg.id, link);
          // Joined guests report the reason through change(); this covers a link that failed before joining.
          link.on('close', () => { if (link.reason && alive() && ![...room.links.values()].some((l) => l.conn === link)) handlers.notice?.(link.reason); });
          incoming(link, handlers, token);
          link.open = true;
          link.emit('open');
          link.startRtc();
        } else if (msg?.type === 'peer-close') {
          const link = relayGuests.get(msg.id);
          relayGuests.delete(msg.id);
          if (link) {
            link.detachRelay();
            // 选人阶段及时释放席位；比赛中仍允许仅中继断开时继续走直连。
            if (mode === 't3' && !room.active) link.close();
          }
        } else if (msg && Object.hasOwn(msg, 'from')) {
          const link = relayGuests.get(msg.from);
          if (!link) return;
          if (msg.msg?.type === 'rtc') link.handleRtc(msg.msg);
          else if (!link.direct) link.emit('data', msg.msg);
        }
      };
      ws.onerror = () => { /* WebSocket close carries the failure code. */ };
      ws.onclose = (event) => {
        if (!validSocket()) return;
        diag?.event('ws-close', 0, event.code);
        relaySocket = null; relayUp = false; clearTimeout(relayWatch);
        if (!host) {
          relayDone = true;
          relayError = conn?.reason || (event.code === 4404 ? '找不到该房间。' : '房间中继已断开（' + event.code + '）。');
          if (conn) conn.detachRelay();
          if (conn && conn.open) return;
          fail(relayError, event.code === 4404 ? 'no-room' : 'socket');
          return;
        }
        const prev = [...relayGuests.values()];
        relayGuests.clear();
        for (const link of prev) link.detachRelay();
        if (!alive()) return;
        const fatal = event.code === 4001 || event.code === 4003;
        if (fatal || !room.active && relayRetries >= 3) {
          relayDone = true;
          if (!room.links.size) fail('房间中继重连失败。');
        } else {
          relayTimer = setTimeout(startRelay, Math.min(10000, 500 * 2 ** Math.min(relayRetries++, 5)));
        }
      };
    }
    const visibleRelay = () => {
      if (host && !document.hidden && !relaySocket && !relayDone && alive()) { clearTimeout(relayTimer); startRelay(); }
    };
    document.addEventListener('visibilitychange', visibleRelay);
    stopRecovery = () => {
      clearTimeout(relayTimer); clearTimeout(relayWatch);
      document.removeEventListener('visibilitychange', visibleRelay);
      const ws = relaySocket; relaySocket = null;
      for (const link of new Set([...relayGuests.values(), ...Array.from(room.links.values(), (l) => l.conn)])) link.close();
      if (relayConn) relayConn.close();
      if (ws) ws.close();
    };
    startRelay();
  }
  function input(data) {
    if (!pending) return;
    const now = performance.now();
    const key = JSON.stringify(data);
    if (key === lastInputKey && now - lastInputAt < INPUT_HEARTBEAT_MS) return;
    lastInputKey = key; lastInputAt = now;
    write(pending, { type: 'input', input: data, seq: ++inputSeq });
  }
  function inputs(seats) {
    const out = {}, now = performance.now();
    for (const [slot, link] of room.links) if (link.input && now - link.last < 500) out[seats?.[slot] ?? slot] = link.input;
    return out;
  }
  function aiSlots(seats) {
    const out = new Set();
    for (const [slot, link] of room.links) if (link.input && link.input.ai) out.add(seats?.[slot] ?? slot);
    return out;
  }
  function ping() {
    const t = performance.now();
    if (room.role === 'host') { if (room.links.size) broadcast({ type: 'ping', t }); }
    else if (room.role === 'guest' && pending && room.code) write(pending, { type: 'ping', t });
  }
  const valid = (code) => code.length === 5 && [...code].every((c) => alphabet.includes(c));
  function diagnosticLinks() {
    if (room.role === 'guest') return pending?.open ? [pending.summary(pending.slot, room.ping)] : [];
    const t = performance.now();
    return [...room.links].map(([slot, l]) => l.conn.summary(slot, l.ping, l.input ? t - l.last : null));
  }
  PH.rooms = { room, open, close, voice, prepareIce: refreshIce, diagnosticLinks, iceServers: () => iceServers, broadcast, congested, relaying, deltaOk, input, inputs, aiSlots, ping, valid, introDone: (round) => { if (room.role === 'guest' && pending && room.active) write(pending, { type: 'introDone', round }); }, skip: (scene, round) => { if (pending && room.active) write(pending, { type: 'skip', scene, round }); }, sendLobby: (data) => { if (pending && !room.active) write(pending, { ...data, type: 'lobby' }); } };
})();
