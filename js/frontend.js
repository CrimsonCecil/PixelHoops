// A: arcade navigation. Game rules and simulation remain in main.js.
(function () {
  const PH = window.PH, GM = PH.game, $ = (id) => document.getElementById(id);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let ctx, view = 'home', previous = 'solo', roomName = '来一场像素斗牛', filter = 'all';
  let listTimer, generation = 0, roomsList = [], published = '', listBusy = false;
  const synced = new Set(), confirmed = new Set(), received = new Map();
  let remoteMembers = [], remoteReady = {}, remoteSynced = {}, pending = null, guestRev = 0, lobbySeq = 0;
  // 连接编号在整场中固定；seats[连接编号] 才是可换队的球场位置。空编号也保留一个位置，方便离开后补人。
  const initialSeats = () => [0, 1, 2, 3, 4, 5];
  let seats = initialSeats(), trade = null, haveSeat = false;
  const member = () => ctx.room.role === 'host' ? 0 : ctx.slot();
  const mySeat = () => seats[member()] ?? -1;
  const occupied = id => ctx.room.role === 'host' ? id === 0 || ctx.room.links.has(id) : remoteMembers.includes(id);
  const validSeats = a => Array.isArray(a) && a.length === 6 && new Set(a).size === 6 &&
    a.every(i => Number.isInteger(i) && i >= 0 && i < 6);
  function resetRoom() {
    seats = initialSeats(); trade = null; haveSeat = false;
    synced.clear(); confirmed.clear(); received.clear();
    remoteMembers = []; remoteReady = {}; remoteSynced = {}; pending = null; guestRev = 0; lobbySeq = 0;
  }
  const labels = { duel: '1V1 · 半场斗牛', t3: '3V3 · 半场组队', t5: '5V5 · 全场比赛', king: '斗牛之王', train: '自由训练' };
  const fmt = () => ctx.opts.format === 't3' ? 't3' : 'online';
  const members = () => [0, ...ctx.room.links.keys()];
  let quitting = false;
  const quitOpen = () => !$('front-quit-box').classList.contains('hidden');
  // Home-only quit: confirm first; browsers only let script close tabs it opened, so otherwise show a quit screen.
  function quitBox(open, bye = false, refocus = true) {
    const box = $('front-quit-box'), nav = $('menu').querySelector('.arc-main');
    box.classList.toggle('hidden', !open); box.classList.toggle('bye', bye);
    $('front-quit-title').textContent = bye ? '已退出游戏，可以直接关闭此页面' : '确定退出游戏？';
    $('front-quit-no').textContent = bye ? '回到游戏' : '取消';
    $('front-quit-yes').classList.toggle('hidden', bye);
    const behind = [nav, ...$('menu').querySelectorAll('.arc-tools, .arc-bottom'), $('front-quit'), $('menutop')];
    for (const el of behind) { el.inert = open; for (const b of el.matches('button') ? [el] : el.querySelectorAll('button, input')) { b.classList.remove('pf', 'pf2'); b.toggleAttribute('data-nonav', open); } }
    if (open) { $('qvol').classList.add('hidden'); $('btn-qvol').setAttribute('aria-expanded', 'false'); }
    quitting = bye;
    if (refocus) (open ? $('front-quit-no') : $('front-quit')).focus({ preventScroll: true });
  }
  function quitGame() {
    try { window.close(); } catch (e) { /* not script-closable */ }
    setTimeout(() => {
      if (window.closed) return;
      if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      quitBox(true, true);
    }, 150);
  }
  // 首页三个模式沿纵向循环。工具栏另成一行，焦点和确认共用同一个按钮。
  const homeMode = () => $('menu').querySelector('.arc-main button.active') || $('front-solo');
  function homeKeys({ up, dn, lf, rt, lb, rb, back, confirm }) {
    if (!(up || dn || lf || rt || lb || rb || back || confirm)) return;
    const mode = homeMode(), home = $('menu');
    const focused = home.querySelector('button.pf');
    const cur = focused?.offsetParent ? focused : mode;
    const step = (row, delta) => row[(row.indexOf(cur) + delta + row.length) % row.length];
    const modes = Array.from(mode.parentElement.children);
    const main = modes.includes(cur);
    let next = cur;
    if (back) next = mode;
    else if (lb || rb) next = lb ? home.querySelector('[data-tool="set"]') : $('home-place');
    else if (up || dn) next = main ? step(modes, up ? -1 : 1) : mode;
    else if (lf || rt) {
      if (main) next = lf ? home.querySelector('[data-tool="set"]') : $('home-place');
      else {
        const row = cur.closest('.arc-bottom') ? Array.from(home.querySelectorAll('.arc-bottom button')) :
          [$('front-quit'), ...home.querySelectorAll('.arc-tools button, #menutop > button')];
        next = step(row.filter(b => b.offsetParent && !b.disabled), lf ? -1 : 1);
      }
    }
    if (next !== cur) {
      next.focus({ preventScroll: true });
      PH.audio.play('ui');
    }
    if (confirm && !back) next.click();
  }
  function brainSwitch() {
    return '<div class="t3-control-switch t3-brain" role="group" aria-label="电脑球员攻防 AI">' +
      '<button type="button" data-brain3="0" aria-pressed="' + !ctx.opts.brain + '" title="电脑球员使用原版攻防">原版</button>' +
      '<button type="button" data-brain3="1" aria-pressed="' + ctx.opts.brain + '" title="电脑球员根据视野、能力和站位判断攻防">AI 大脑</button></div>';
  }
  function go(next) {
    if (['home','solo','lobby'].includes(next)) ctx.opts.brain = true;
    if (quitOpen()) quitBox(false, false, false);
    const restoreFocus = document.activeElement !== $('menu') && $('menu').contains(document.activeElement);
    generation++; clearInterval(listTimer); listTimer = null; listBusy = false;
    view = next; $('menu').dataset.view = view;
    $('front-breadcrumb').textContent = { home: '你的球场，随时开场。', solo: '单机游玩', lobby: '在线大厅', select: '选择阵容', circuit: '街区之王', manager: '街区经理人' }[next];
    if (next === 'lobby') { ctx.rooms.prepareIce?.(); loadRooms(); listTimer = setInterval(() => loadRooms(true), 10000); }
    refresh();
    const first = next === 'home' ? homeMode() : next === 'manager' ? $('manager-board').querySelector('[data-gm-main]') : next === 'circuit' ? $('circuit-board').querySelector('[data-cc-main]') : $('menu').querySelector('[data-view-panel="' + next + '"] button, .menu-panel button:not(.hidden)');
    if (first && first.offsetParent && (next !== 'home' || restoreFocus)) first.focus({ preventScroll: true });
    else if (next === 'home') { $('menu').tabIndex = -1; $('menu').focus({ preventScroll: true }); }
  }
  function leave(next) {
    PH.directory.stop(); published = ''; ctx.rooms.close(); resetRoom(); ctx.status('');
    ctx.opts.opponent = 'cpu'; ctx.redraw(); go(next);
  }
  function openManager(fromMenu=false) {
    const welcome=fromMenu && PH.managerProfile.firstVisit();
    $('menu').querySelectorAll('.pf,.pf2').forEach(b => b.classList.remove('pf','pf2'));
    PH.managerView.open();
    go('manager');
    $('menu').scrollTop = 0;
    if (welcome) PH.managerProfile.show();
  }
  function leaveManager() {
    PH.managerView.leave();
    $('manager-board').querySelectorAll('.pf').forEach(b => b.classList.remove('pf'));
    go('solo');
    $('front-manager').focus();
  }
  function openCircuit() {
    if (!ctx) return;
    const pad = $('front-circuit').classList.contains('pf');
    $('menu').querySelectorAll('.pf,.pf2').forEach((el) => el.classList.remove('pf', 'pf2'));
    PH.circuitView.open();
    go('circuit');
    if (pad) ($('circuit-board').querySelector('dialog[open]') || $('circuit-board')).querySelector('[data-cc-main]')?.classList.add('pf');
    $('menu').scrollTop = 0;
    $('circuit-board').querySelector('.cc-crew-controls .t3-brain')?.scrollIntoView({ block: 'nearest' });
  }
  function leaveCircuit() {
    const pad = !!$('circuit-board').querySelector('.pf');
    $('circuit-board').querySelectorAll('.pf').forEach((el) => el.classList.remove('pf'));
    go('solo');
    const b = $('front-circuit'); b.focus({ preventScroll: true }); if (pad) b.classList.add('pf');
    b.scrollIntoView({ block: 'nearest' });
  }
  function choose(format, online = false, returnView = 'solo') {
    ctx.opts.format = format; ctx.opts.opponent = online ? 'online' : format === 'duel' && PH.input.pads().length >= 2 ? '2p' : 'cpu';
    previous = online ? 'lobby' : returnView; resetRoom(); ctx.redraw(); go('select');
  }
  function reserve3() {
    const positions = members().map(id => seats[id]);
    const blue = positions.filter(i => i < 3).length;
    const first = blue > positions.length - blue ? 1 : 0;
    for (const side of [first, 1 - first]) {
      const target = ctx.lobby.findIndex((s, i) => Number(i >= 3) === side && s.role === 'waiting' && !positions.includes(i));
      if (target >= 0) return seats.indexOf(target);
    }
    return -1;
  }
  // 空位直接换；真人之间须双方同意。请求带上发起时的座位及对方连接编号，迟到的包不会替新入座者同意。
  function moveAction(i) {
    if (fmt() !== 't3' || !ctx.room.role || !ctx.room.code || ctx.room.active) return null;
    const me = member(), target = seats.indexOf(i);
    if (!occupied(me) || target < 0 || me === target) return null;
    if (trade && trade.to === me && trade.from === target) return { kind: 'accept', label: '同意换位' };
    if (trade && trade.from === me && trade.to === target) return { kind: 'cancel', label: '取消申请' };
    if (occupied(target)) return trade ? null : { kind: 'ask', label: '申请换位' };
    if (ctx.lobby[i].role === 'waiting' || me === 0) return { kind: 'move', label: '换到这里' };
    return null;
  }
  function applySeat(id, msg) {
    const { from, to, kind } = msg;
    if (seats[id] !== from || from === to || !Number.isInteger(to) || to < 0 || to >= 6) return;
    const other = seats.indexOf(to);
    if (msg.other !== other) return;
    if (kind === 'cancel' || kind === 'decline' || kind === 'accept') {
      if (!trade || trade.seq !== msg.offer) return;
      const sender = kind === 'cancel' ? trade.from : trade.to;
      const peer = kind === 'cancel' ? trade.to : trade.from;
      if (sender !== id || peer !== other) return;
      trade = null;
      if (kind !== 'accept' || !occupied(other)) return;
    } else if (kind === 'ask') {
      if (trade || !occupied(other)) return;
      trade = { from: id, to: other, seq: lobbySeq + 1 };
      confirmed.delete(id);
      return;
    } else if (kind !== 'move' || occupied(other) || (id !== 0 && ctx.lobby[to].role !== 'waiting')) return;
    if (trade && (trade.from === id || trade.to === id)) trade = null;
    // 人、球星和控制权一起换；空位原有的电脑/开放状态移回出发位置。
    [ctx.lobby[from], ctx.lobby[to]] = [ctx.lobby[to], ctx.lobby[from]];
    [seats[id], seats[other]] = [to, from];
    confirmed.delete(id); confirmed.delete(other);
    if (id === 0 || other === 0) ctx.focusSeat(seats[0]);
  }
  function requestSeat(i, decline = false) {
    const action = moveAction(i);
    if (!action || pending || decline && action.kind !== 'accept') return;
    const msg = { kind: decline ? 'decline' : action.kind, from: mySeat(), to: i, other: seats.indexOf(i), offer: trade?.seq };
    if (ctx.room.role === 'host') {
      applySeat(0, msg); changed(); ctx.redraw();
    } else {
      pending = { ...msg, rev: ++guestRev };
      ctx.rooms.sendLobby(pending); ctx.redraw();
    }
  }
  function capacity() { return ctx.opts.format === 't3' ? Math.min(6, 1 + ctx.lobby.filter((s) => s.role === 'waiting').length) : 2; }
  function publish() {
    if (ctx.room.role !== 'host' || !ctx.room.code || ctx.room.active) return;
    const code = ctx.room.code;
    if (published === code) { PH.directory.update(); return; }
    published = code;
    PH.directory.publish(code, () => ({ name: roomName, mode: fmt(), players: 1 + ctx.room.links.size, capacity: Math.max(1 + ctx.room.links.size, capacity()) }),
      () => { if (ctx.room.code === code && !ctx.room.active) ctx.status('房间已建立；公开大厅暂不可用，可让朋友通过直连加入：' + code); });
  }
  const ready = (i) => i === 0 || (ctx.room.role === 'host' ? synced.has(i) && (fmt() !== 't3' || confirmed.has(i)) : remoteReady[i] === true);
  function sync() {
    if (ctx.room.role !== 'host') return;
    const list = members();
    ctx.rooms.broadcast({ type: 'lobby', seq: ++lobbySeq, name: roomName, arch0: ctx.opts.arch0, arch1: ctx.opts.arch1, members: list, seats, trade,
      slots: ctx.lobby.map((s) => ({ ...s })), ready: Object.fromEntries(list.map((i) => [i, ready(i)])),
      synced: Object.fromEntries(list.map((i) => [i, i === 0 || synced.has(i)])), revs: Object.fromEntries(received) });
  }
  function changed() {
    for (const i of synced) if (!ctx.room.links.has(i)) { synced.delete(i); confirmed.delete(i); received.delete(i); }
    if (trade && (!occupied(trade.from) || !occupied(trade.to))) trade = null;
    publish(); sync(); refresh();
  }
  function sendPick(ready) {
    const i = ctx.slot();
    if (i <= 0 || i >= ctx.lobby.length) return;
    if (pending?.kind) return;
    pending = { rev: ++guestRev, from: seats[i], arch: ctx.lobby[seats[i]].arch, ready };
    ctx.rooms.sendLobby(pending);
    ctx.redraw();
  }
  function selectionChanged() {
    if (ctx.room.role === 'guest') {
      if (fmt() === 't3') sendPick(false);
      else ctx.rooms.sendLobby({ arch: ctx.opts.arch1, ready: true });
    } else sync();
    refresh();
  }
  function message(msg, slot) {
    if (ctx.room.role === 'host') {
      if (!ctx.room.links.has(slot)) return;
      if (fmt() === 't3') {
        if (Number.isSafeInteger(msg.rev) && msg.rev > (received.get(slot) || 0)) {
          received.set(slot, msg.rev);
          if (msg.kind) applySeat(slot, msg);
          else if (msg.from === seats[slot] && Object.hasOwn(GM.ARCH, msg.arch)) {
            ctx.lobby[seats[slot]].arch = msg.arch;
            if (msg.ready === true) {
              if (trade?.from === slot) trade = null;
              confirmed.add(slot);
            } else confirmed.delete(slot);
          }
        }
      } else if (Object.hasOwn(GM.ARCH, msg.arch)) ctx.opts.arch1 = msg.arch;
      synced.add(slot); sync(); ctx.redraw();
    } else {
      // WebRTC 接管前后的两份阵容可能交错到达，保留房主最后一次同步。
      if (fmt() === 't3') {
        if (!Number.isSafeInteger(msg.seq) || msg.seq <= lobbySeq || !validSeats(msg.seats)) return;
        lobbySeq = msg.seq;
      }
      if (Object.hasOwn(GM.ARCH, msg.arch0)) ctx.opts.arch0 = msg.arch0;
      if (Object.hasOwn(GM.ARCH, msg.arch1)) ctx.opts.arch1 = msg.arch1;
      remoteMembers = Array.isArray(msg.members) ? msg.members.filter(i => Number.isInteger(i) && i >= 0 && i < 6) : [];
      remoteReady = msg.ready || {}; remoteSynced = msg.synced || {};
      if (fmt() === 't3' && Array.isArray(msg.slots) && msg.slots.length === 6 &&
        msg.slots.every((s) => s && Object.hasOwn(GM.ARCH, s.arch) && ['human', 'cpu', 'waiting'].includes(s.role))) {
        const id = ctx.slot(), before = mySeat(), previous = trade;
        seats = msg.seats.slice(); trade = msg.trade || null;
        const here = mySeat();
        if (pending && msg.revs?.[id] >= pending.rev) {
          if (pending.kind === 'move' && here !== pending.to) ctx.status('这个位置已被占用，请另选一个位置。');
          pending = null;
        }
        if (here !== before || !haveSeat) { haveSeat = true; pending = null; ctx.focusSeat(here); }
        else if (previous?.from === id && !trade) ctx.status('换位申请已结束，你仍在原位。');
        msg.slots.forEach((s, j) => Object.assign(ctx.lobby[j], { arch: j === here && pending?.arch ? pending.arch : s.arch, role: s.role }));
      }
      if (typeof msg.name === 'string') roomName = msg.name.slice(0, 24);
      ctx.redraw();
    }
  }
  function seat(i) {
    const r = ctx.room, me = mySeat(), id = seats.indexOf(i), s = ctx.lobby[i];
    if (!r.role) return { toggle: true, role: s.role, label: s.role === 'human' ? '你' : '电脑' };
    if (id === 0 || occupied(id) || i === me) {
      const own = i === me, same = me >= 0 && (i < 3) === (me < 3);
      const label = own ? (id === 0 ? '你 · 房主' : '你') : id === 0 ? (same ? '房主 · 队友' : '房主 · 对手') : same ? '队友' : '对手';
      if (id === 0) return { role: own ? 'human' : 'other', label };
      const joining = r.role === 'host' ? !synced.has(id) : remoteSynced[id] === false || !remoteMembers.includes(id);
      const state = own && pending?.ready ? 'syncing' : joining ? 'syncing' : ready(id) && !(own && pending) ? 'ready' : 'selecting';
      return { role: own ? 'human' : 'other', label, state, status: state === 'ready' ? '已准备' : state === 'syncing' ? '同步中' : '选人中' };
    }
    return { toggle: r.role === 'host', role: s.role, label: s.role === 'waiting' ? '等待玩家' : '电脑' };
  }
  function allowed(side, slot) {
    if (!ctx.room.role) return true;
    if (ctx.room.role === 'guest') return ctx.slot() >= 0 && (fmt() !== 't3' || remoteMembers.includes(ctx.slot())) &&
      (slot === null ? side === 1 : slot === mySeat() && !pending?.kind);
    return slot === null ? side === 0 : !ctx.room.links.has(seats.indexOf(slot));
  }
  function canStart() {
    if (view !== 'select') return false;
    if (!ctx.room.role) return ctx.opts.opponent !== 'online';
    return ctx.room.role === 'host' && !trade && ctx.room.links.size > 0 && [...ctx.room.links.keys()].every(ready);
  }
  function refresh() {
    if (!ctx) return;
    const r = ctx.room, online = !!r.role || ctx.opts.opponent === 'online';
    const list = r.role === 'host' ? members() : remoteMembers;
    const count = r.role === 'host' ? 1 + r.links.size : Math.max(1, remoteMembers.length);
    $('menu').dataset.view = view; $('menu').dataset.format = ctx.opts.format;
    $('menu').toggleAttribute('data-room', !!r.code);
    $('front-select-title').textContent = online ? roomName : labels[ctx.opts.format];
    const t3 = fmt() === 't3', guest = r.role === 'guest' && !r.active && ctx.slot() >= 0;
    const blue = list.filter(i => seats[i] < 3).length, red = list.length - blue, guestsReady = list.filter(i => i > 0 && ready(i)).length;
    $('front-room-info').textContent = r.code ? (t3 ? count + ' / 6 真人 · 蓝队 ' + blue + '/3 · 红队 ' + red + '/3' :
      (r.role === 'host' ? '房主' : '球友') + ' · ' + count + ' 人在房间 · ' + (r.role === 'host' ? '选好球员即可开始' : '选好球员，等待房主开始')) : '选择阵容，然后上场';
    $('front-ready-state').textContent = !r.code ? '' : r.role === 'host' && !r.links.size ? '等待球友加入…' : t3 ?
      '球友已准备 ' + guestsReady + ' / ' + Math.max(0, count - 1) + ' · 未入座由电脑补齐' :
      list.map((i) => (i === 0 ? '房主' : '球友') + (ready(i) ? ' ✓ 已准备' : ' · 加入中…')).join('　');
    $('front-guest-controls').classList.toggle('hidden', !guest);
    $('front-guest-wait').classList.toggle('hidden', !guest || t3);
    if (t3 && trade) {
      const from = ctx.slotLabel(seats[trade.from]), to = ctx.slotLabel(seats[trade.to]);
      $('front-ready-state').textContent = trade.to === member() ? from + ' 想与你换位' :
        trade.from === member() ? '等待' + to + '同意换位' : from + ' 与 ' + to + ' 正在协商换位';
    }
    const b = $('front-guest-ready'), ownReady = pending?.ready ?? ready(ctx.slot());
    b.classList.toggle('hidden', !guest || !t3);
    b.disabled = !guest || !remoteMembers.includes(ctx.slot()) || !!pending?.ready || !!pending?.kind;
    b.textContent = pending?.ready ? '正在准备…' : ownReady ? '取消准备' : trade?.from === ctx.slot() ? '取消申请并准备' : '准备';
    const start = $('btn-start');
    if (t3 && r.role === 'host') start.textContent = !r.links.size ? '等待球友' : trade ? '等待换位' : canStart() ? '开始比赛' : '等球友准备';
    $('front-invite').classList.toggle('hidden', !r.code);
    $('front-invite-code').textContent = r.code;
    start.disabled = !canStart();
    for (let i = 0; i < 2; i++) $('pick' + i).disabled = !allowed(i, null);
    ctx.lobby.forEach((s, i) => { $('pick3-' + i).disabled = !allowed(i < 3 ? 0 : 1, i); });
    for (let t = 0; t < 2; t++) $('rand3-' + t).disabled = ![0, 1, 2].some((k) => allowed(t, t * 3 + k));
    if (!r.role && published) { PH.directory.stop(); published = ''; }
  }
  async function loadRooms(quiet = false) {
    if (listBusy) return;
    listBusy = true; const token = generation;
    if (!quiet) $('front-room-list').innerHTML = '<p class="front-empty" role="status">正在寻找公开房间…</p>';
    try {
      const data = await PH.directory.list();
      if (token !== generation) return;
      roomsList = Array.isArray(data.rooms) ? data.rooms : [];
      $('front-directory-status').textContent = '大厅每 10 秒自动刷新 · 房间点一下即可加入'; renderRooms();
    } catch (e) {
      if (token !== generation) return;
      $('front-room-list').innerHTML = '<div class="front-empty"><b>暂时连不上大厅</b><button id="front-retry">重试</button></div>';
      $('front-directory-status').textContent = '公开大厅暂不可用';
    } finally { if (token === generation) listBusy = false; }
  }
  function renderRooms() {
    $('front-filters').querySelectorAll('button').forEach((b) => { const on = b.dataset.filter === filter; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    const q = $('front-room-search').value.trim().toLowerCase();
    const list = roomsList.filter((r) => (filter === 'all' || r.mode === filter) && String(r.name).toLowerCase().includes(q));
    $('front-room-list').innerHTML = list.length ? list.map((r) => '<button class="front-room" data-join="' + esc(r.code) + '"><span class="front-room-mode">' + (r.mode === 't3' ? '3V3' : '1V1') + '</span><span><b>' + esc(r.name) + '</b><small>' + r.players + ' / ' + r.capacity + ' 人</small></span><strong>加入 →</strong></button>').join('') : '<div class="front-empty"><b>暂无房间</b></div>';
  }
  function joinRoom(code, mode) {
    if (!ctx.rooms.valid(code)) { $('front-directory-status').textContent = '请输入有效的 5 位直连码'; return; }
    const selected = ctx.opts.arch0;
    choose(mode === 't3' ? 't3' : 'duel', true); ctx.opts.arch1 = selected;
    $('room-code').value = code; ctx.action(true); refresh();
  }
  function mount(context) {
    ctx = context;
    $('menu').insertAdjacentHTML('afterbegin', `
      <header class="front-top"><a class="front-brand" href="#" data-home>PIXEL <i>HOOPS</i></a><span id="front-breadcrumb">你的球场，随时开场。</span><span class="front-edition">● 街机球馆</span></header>
      <section class="front-home" data-view-panel="home">
        <canvas id="home-live" data-cs-live data-cs-court="sunset" data-cs-home="curry" data-cs-away="lebron" aria-hidden="true"></canvas>
        <div class="arc-shade"></div>
        <div class="arc-main">
          <h1>PIXEL<span>HOOPS</span></h1>
          <nav aria-label="游玩模式">
            <button id="front-solo" data-testid="home-solo" data-icon="local"><b>本地开打</b></button>
            <button id="front-online" data-testid="home-online" data-icon="online"><b>在线对战</b></button>
            <button data-home-format="train" data-testid="home-train" data-icon="practice"><b>自由训练</b></button>
          </nav>
        </div>
        <div class="arc-tools"><strong>像素斗牛</strong><button data-tool="help">操作说明</button><button data-tool="set">设置</button></div>
        <div class="arc-bottom"><span id="home-hint">↑ ↓ 选择　　回车 确认</span>
          <button id="home-place" title="切换主页球场">落日天台</button><button id="home-lens" title="切换主页镜头">近景</button>
          <button id="home-motion">暂停背景</button>
        </div>
        <button id="front-quit" class="front-quit" data-testid="home-quit" aria-label="退出游戏" title="退出游戏"><span aria-hidden="true">✕</span></button>
        <div id="front-quit-box" class="front-quit-box hidden" role="dialog" aria-modal="true" aria-labelledby="front-quit-title" data-testid="quit-box"><div><p id="front-quit-title"></p><div class="front-quit-acts"><button class="primary" id="front-quit-yes" data-testid="quit-yes">退出</button><button id="front-quit-no" data-testid="quit-no"></button></div></div></div>
      </section>
      <section class="front-page front-solo" data-view-panel="solo" aria-labelledby="sa-title">
        <header class="sa-head"><button data-home>← 主页</button><span>PIXEL HOOPS <i>/</i> LOCAL PLAY</span></header>
        <div class="sa-body">
          <div class="sa-court">
            <canvas class="cs-live" data-cs-live data-cs-court="street" aria-hidden="true"></canvas>
            <div class="sa-marquee"><p><i aria-hidden="true"></i>球场热身中</p><h1 id="sa-title">本地开打</h1></div>
            <div class="sa-court-name"><i aria-hidden="true"></i>街头铁网球场</div>
          </div>
          <section class="sa-tours" aria-labelledby="sa-tour-title">
            <h2 id="sa-tour-title" class="sa-label">街区挑战</h2>
            <button class="sa-ticket" data-format="king" data-testid="solo-king">
              <small>1V1 <i>/</i> 单挑</small><strong>斗牛之王</strong>
              <svg class="sa-crest" viewBox="0 0 36 40" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
                <path class="sa-shield" d="M3 3h30v22h-3v5h-4v3h-4v3h-4v2h-2v-2h-4v-3H8v-3H5v-5H3z"/>
                <path fill="currentColor" d="M6 9h3v2h3v3h3v-4h2V7h2v3h2v4h3v-3h3V9h3v10h-2v4H8v-4H6zm3 16h18v2H9z"/>
              </svg>
              <span class="sa-ticket-foot">连挑五关 <i aria-hidden="true">→</i></span>
            </button>
            <button class="sa-ticket sa-three" id="front-circuit" data-testid="solo-circuit">
              <small>3V3 <i>/</i> 组队</small><strong>街区之王</strong>
              <svg class="sa-crest" viewBox="0 0 36 40" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
                <path class="sa-shield" d="M3 3h30v22h-3v5h-4v3h-4v3h-4v2h-2v-2h-4v-3H8v-3H5v-5H3z"/>
                <path fill="currentColor" d="M8 10h4v11h2v4h-2v-2h-2v-2H8zm8-3h4v22h-1v2h-2v-2h-1zm8 3h4v11h-2v2h-2v2h-2v-4h2z"/>
              </svg>
              <span class="sa-ticket-foot">三条命闯五站 <i aria-hidden="true">→</i></span>
            </button>
            <button class="sa-ticket sa-manager" id="front-manager" data-testid="solo-manager">
              <small>3V3 <i>/</i> 自动比赛</small><strong>街区经理人</strong>
              <svg class="sa-crest" viewBox="0 0 36 40" shape-rendering="crispEdges" aria-hidden="true">
                <path class="sa-shield" d="M4 6h28v31H4z"/><path fill="currentColor" d="M11 3h14v6H11zM9 24h6v6H9zM22 12h6v6h-6z"/>
                <path fill="none" stroke="currentColor" stroke-width="2" d="M9 12l6 6m0-6-6 6m10 12q7 0 7-8m-4 3 4-4 4 4"/>
              </svg>
              <span class="sa-ticket-foot">三条命闯关 · 败后补强 <i aria-hidden="true">→</i></span>
            </button>
          </section>
        </div>
        <section class="sa-pickup" aria-labelledby="sa-free-title"><h2 id="sa-free-title" class="sa-label">自由比赛</h2>
          <div class="sa-formats">
            <button data-format="duel" data-testid="solo-1v1"><i class="sa-map" aria-hidden="true"></i><span><b>1V1</b><small>半场斗牛</small></span><em aria-hidden="true">→</em></button>
            <button data-format="t3" data-testid="solo-t3"><i class="sa-map" aria-hidden="true"></i><span><b>3V3</b><small>半场组队</small></span><em aria-hidden="true">→</em></button>
            <button data-format="t5" data-testid="solo-t5"><i class="sa-map" aria-hidden="true"></i><span><b>5V5</b><small>全场对抗</small></span><em aria-hidden="true">→</em></button>
            <button data-format="train"><i class="sa-map" aria-hidden="true"></i><span><b>训练场</b><small>自由练习动作</small></span><em aria-hidden="true">→</em></button>
          </div>
        </section>
      </section>
      <section id="manager-board" data-view-panel="manager" aria-label="街区经理人"></section>
      <section id="circuit-board" data-view-panel="circuit" aria-label="街区之王" data-testid="circuit-board"></section>
      <section class="front-page front-lobby" data-view-panel="lobby"><header><button data-home>← 返回主页</button></header><div class="front-lobby-head"><h2>在线大厅</h2></div>
        <div class="front-lobby-layout"><aside class="front-lobby-aside"><div class="front-plus" aria-hidden="true">＋</div><button class="primary" id="front-create-open">创建房间 →</button></aside><div class="front-lobby-main">
        <div class="front-lobby-tools"><div class="seg" id="front-filters"><button data-filter="all" class="on">全部</button><button data-filter="online">1V1</button><button data-filter="t3">3V3</button></div><input id="front-room-search" type="search" placeholder="搜索房间名称" aria-label="搜索房间名称"><button id="front-refresh">刷新</button></div>
        <p id="front-directory-status" role="status"></p><div id="front-room-list"></div>
        <form id="front-create" class="hidden"><h3>建立公开房间</h3><label>房间名称<input id="front-room-name" maxlength="24" value="来一场像素斗牛" required></label><label>比赛形式<select id="front-room-mode"><option value="duel">1V1 半场斗牛</option><option value="t3">3V3 半场组队</option></select></label><button type="submit" class="primary">建房并选人 →</button><button type="button" id="front-create-cancel">取消</button></form>
        <details class="front-direct"><summary>朋友直连</summary><div><input id="front-direct-code" maxlength="5" placeholder="朋友的直连码" aria-label="朋友的直连码"><select id="front-direct-mode" aria-label="直连比赛形式"><option value="online">1V1</option><option value="t3">3V3</option></select><button id="front-direct-join">直连加入</button></div></details>
        </div></div></section>`);
    $('menu').querySelector('.menu-panel').insertAdjacentHTML('afterbegin', '<header class="front-select-head"><button id="front-back">← 返回</button><div><h2 id="front-select-title"></h2><small id="front-room-info"></small></div><b>选择球星</b></header>');
    $('btn-start').insertAdjacentHTML('beforebegin', '<details id="front-invite" class="front-direct hidden"><summary>邀请朋友（可选直连）</summary><p>直连码 <strong id="front-invite-code"></strong> · 朋友在大厅下方打开「朋友直连」，选择相同比赛形式即可加入。</p></details><p id="front-ready-state" role="status"></p>');
    $('btn-start').insertAdjacentHTML('afterend', '<div id="front-guest-controls" class="hidden"><button type="button" id="front-guest-ready" class="primary hidden">准备</button><span id="front-guest-wait" class="hidden" role="status">等待房主开始…</span></div>');
    $('front-guest-ready').onclick = () => {
      if (ctx.room.role === 'guest' && fmt() === 't3') sendPick(!(pending?.ready ?? ready(ctx.slot())));
    };
    $('front-solo').onclick = () => go('solo'); $('front-online').onclick = () => { previous = 'lobby'; go('lobby'); };
    $('front-back').onclick = () => leave(previous);
    $('ma-t3-control').insertAdjacentHTML('beforebegin', brainSwitch());
    PH.circuitView.mount($('circuit-board'), { start: () => ctx.circuitStart(), back: leaveCircuit,
      brainSwitch, brain:() => ctx.opts.brain, setBrain:on => { ctx.opts.brain = on; },
      control3: ctx.control3, setControl3: ctx.setControl3, circuitSlot: ctx.circuitSlot, setCircuitSlot: ctx.setCircuitSlot });
    $('front-circuit').onclick = openCircuit;
    PH.managerView.mount($('manager-board'), { start:ctx.managerStart, back:leaveManager, resume:ctx.managerResume, forfeit:ctx.managerForfeit });
    $('front-manager').onclick = () => openManager(true);
    $('menu').addEventListener('click', (e) => {
      const b = e.target.closest('button, a[data-home]'); if (!b) return;
      if (b.matches('a')) e.preventDefault();
      if (b.hasAttribute('data-home')) leave('home');
      if (b.hasAttribute('data-brain3') && view === 'select' && fmt() === 't3' && ctx.room.role !== 'guest') {
        ctx.opts.brain = b.dataset.brain3 === '1';
        PH.audio.play('ui'); ctx.redraw();
      }
      if (b.dataset.homeFormat) choose(b.dataset.homeFormat, false, 'home');
      if (b.dataset.format) choose(b.dataset.format);
      if (b.dataset.tool) $('btn-' + b.dataset.tool).click();
      if (b.id === 'front-quit') quitBox(true);
      if (b.id === 'front-quit-yes') quitGame();
      if (b.id === 'front-quit-no') quitBox(false);
      if (b.dataset.join) { const r = roomsList.find((r) => r.code === b.dataset.join); if (r) joinRoom(r.code, r.mode); }
      if (b.id === 'front-retry' || b.id === 'front-refresh') loadRooms();
      if (b.dataset.filter) { filter = b.dataset.filter; $('front-filters').querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); renderRooms(); }
    });
    $('front-quit-box').addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const bs = [...$('front-quit-box').querySelectorAll('button:not(.hidden)')], i = bs.indexOf(document.activeElement);
      e.preventDefault(); bs[(i + (e.shiftKey ? bs.length - 1 : 1)) % bs.length].focus();
    });
    // Hovering an action transfers selection; moving over empty court must not cancel it.
    $('menu').addEventListener('pointermove', (e) => {
      if (view !== 'home' || e.pointerType === 'touch' || quitOpen()) return;
      const button = e.target.closest('button');
      if (!button || button === document.activeElement || !button.closest('.arc-main, .arc-tools, .arc-bottom, #menutop')) return;
      if (button.closest('.arc-main') || e.currentTarget.querySelector('button.pf')) button.focus({ preventScroll: true });
    });
    $('front-create-open').onclick = () => { $('front-create').classList.remove('hidden'); $('front-room-name').focus(); };
    $('front-create-cancel').onclick = () => $('front-create').classList.add('hidden');
    $('front-create').onsubmit = (e) => { e.preventDefault(); roomName = $('front-room-name').value.trim() || '来一场像素斗牛'; choose($('front-room-mode').value, true); ctx.action(false); };
    $('front-room-search').oninput = renderRooms;
    $('front-direct-join').onclick = () => joinRoom($('front-direct-code').value.trim().toUpperCase(), $('front-direct-mode').value);
    // Text editing must not reach the global game shortcuts (P = Back, M = mute, arrows, Tab).
    for (const type of ['keydown', 'keyup']) $('menu').addEventListener(type, (e) => {
      if (e.key !== 'Tab' && !e.target.matches('input,select')) return;
      e.stopPropagation();
      if (type === 'keydown' && e.key === 'Escape') e.target.blur();
      if (type === 'keydown' && e.key === 'Enter' && e.target.id === 'front-direct-code') { e.preventDefault(); $('front-direct-join').click(); }
    });
    go('home');
  }
  PH.frontend = { mount, homeKeys, refresh, changed, selectionChanged, message, allowed, canStart, seat, resetRoom, openCircuit, openManager, reserve3, mySeat, validSeats,
    seats: () => seats.slice(), moveAction, requestSeat, moving: () => !!pending,
    openLocal: (page) => { if (page === 'solo') go('solo'); else if (['king', 'duel', 't3', 't5', 'train'].includes(page)) choose(page); },
    reset: () => { if (ctx) leave('home'); }, started: () => { PH.directory.stop(); published = ''; },
    joined: () => { ctx.rooms.sendLobby(fmt() === 't3' ? {} : { arch: ctx.opts.arch1, ready: true }); refresh(); },
    get quitting() { return quitting; },
    back: () => { if (quitOpen()) { quitBox(false); return true; } if (view === 'manager') { if (!PH.managerView.back()) leaveManager(); return true; } if (view === 'circuit') { if (!PH.circuitView.back()) leaveCircuit(); return true; } if (view === 'home') return false; leave(view === 'select' ? previous : 'home'); return true; } };
})();
