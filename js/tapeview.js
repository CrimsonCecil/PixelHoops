(function () {
  const PH = window.PH, T = PH.TAPE, $ = id => document.getElementById(id);
  const show = (id, on) => $(id).classList.toggle('hidden', !on);
  const V = { open: false, row: null, t: 0, playing: false, speed: 1, enter: null, leave: null, hl: null, hls: [] };
  let request = 0;
  const managerTape = m => m.mode === 't3' && m.camera === 'manager';
  const mode = m => m.mode === 't3' ?
    (managerTape(m) ? '经理人' : '3V3') + (m.brain === true ? ' · AI 大脑' : m.brain === false ? ' · 原版' : '') :
    ({ cpu:'1V1', '2p':'1V1', train:'训练', t5:'5V5' }[m.mode] || m.mode);
  const clock = t => { t = Math.max(0, Number(t) || 0); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + (t % 60).toFixed(1).padStart(4, '0'); };
  const duration = () => { const f = V.row.tape.frames; return f.length ? f[f.length - 1].t - f[0].t : 0; };
  const frame = () => V.row && V.row.tape.frames[V.index];
  const traceCache = new WeakMap(), split = s => s ? s.split('+') : [];
  const actionName = { a1: '主动作', a2: '副动作', a3: '第三动作', sprint: '冲刺', post: '背身', dribble: '运球', hesi: '犹豫步', rs: '右摇杆动作', cut: '空切', screen: '掩护', padFin: '终结', selfAlley: '自抛', yFin: '终结', chest: '胸传', bounce: '击地', lob: '高吊', alley: '空接', pass: '传球' };
  const gameButtons = s => s?.buttons || (!s?.pad ? split(s?.actions).map(k => actionName[k] || k).join('+') : '');
  const diffKeys = (a, b) => { const was = split(a), now = split(b); return { down: now.filter(k => !was.includes(k)), up: was.filter(k => !now.includes(k)) }; };
  function traceIndex(tape) {
    let x = traceCache.get(tape); if (x) return x;
    x = { seats: new Map(), edges: [] };
    for (const e of tape.inputs) {
      const track = x.seats.get(e.seat) || []; x.seats.set(e.seat, track);
      const prev = track[track.length - 1], oldGame = gameButtons(prev), newGame = gameButtons(e);
      track.push(e);
      if (prev?.pad?.buttons === e.pad?.buttons && oldGame === newGame) continue;
      const device = diffKeys(prev?.pad?.buttons, e.pad?.buttons), game = diffKeys(oldGame, newGame);
      const deviceEdge = device.down.length || device.up.length;
      if (deviceEdge || game.down.length || game.up.length) x.edges.push({ f: e.f, t: e.t, player: e.player ?? prev?.player, left: e.left, device, game, hasPad: !!(e.pad || prev?.pad) });
    }
    traceCache.set(tape, x); return x;
  }
  function through(a, n) {
    let lo = 0, hi = a.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].f <= n) lo = m + 1; else hi = m; }
    return lo;
  }
  function controls() {
    const tape = V.row?.tape; if (!Array.isArray(tape?.inputs)) return null;
    const n = V.index, x = traceIndex(tape), players = [];
    for (const track of x.seats.values()) { const e = track[through(track, n) - 1]; if (e?.player != null) players.push(e); }
    // 确认保存时可能刚过最后一张画面：末帧也可查看此后已采到的短按，显示时单独标明。
    const limit = n === tape.frames.length - 1 ? n + 1 : n;
    const end = through(x.edges, limit), passes = tape.passes || [], pass = passes[through(passes, limit) - 1] || null;
    return { players, recent: x.edges.slice(Math.max(0, end - 3), end), pass, command: pass?.input != null ? tape.inputs[pass.input] : null };
  }
  const stick = v => {
    const [x, y] = v || [0, 0], m = Math.hypot(x, y);
    return m < 0.001 ? '回中' : ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘'][(Math.round(Math.atan2(y, x) * 4 / Math.PI) + 8) % 8] + Math.min(100, Math.round(m * 100)) + '%';
  };
  let drawnRequest, drawnIndex;
  function drawControls() {
    if (!V.row || !$('tape-controls').open) return;
    if (drawnRequest === request && drawnIndex === V.index) return;
    drawnRequest = request; drawnIndex = V.index;
    const c = controls(), el = $('tape-controls-body'), tape = V.row.tape;
    if (!c) { el.textContent = '这份旧录像没有记录操作。'; return; }
    const name = (id, f) => tape.frames[f]?.p?.[id]?.name || tape.meta?.players?.[id] || '球员';
    const time = t => { const cs = Math.max(0, Math.round((t - tape.frames[0].t) * 100)); return Math.floor(cs / 6000) + ':' + String(Math.floor(cs / 100) % 60).padStart(2, '0') + '.' + String(cs % 100).padStart(2, '0'); };
    const lines = c.players.map(s => {
      const effective = s.buttons || split(s.actions).map(k => actionName[k] || k).join('+') || '无';
      return name(s.player, V.index) + '　左 ' + stick(s.left) + '　右 ' + stick(s.right) + '　游戏输入 ' + effective +
        (s.pad ? '　｜手柄按键 ' + (s.pad.buttons || '无') + '　左 ' + stick(s.pad.left) + '　右 ' + stick(s.pad.right) : '');
    });
    const at = e => (e.f > V.index ? '末帧后 ' : '') + time(e.t);
    const change = k => [k.down.length && '按下 ' + k.down.join('+'), k.up.length && '松开 ' + k.up.join('+')].filter(Boolean).join('　');
    for (const e of c.recent) {
      const hardware = change(e.device), game = change(e.game);
      const what = e.hasPad && hardware !== game ? [hardware && '手柄' + hardware, game && '游戏' + game].filter(Boolean).join(' / ') : game;
      lines.push(at(e) + '　' + name(e.player, e.f) + '　' + what + (e.left ? '　左 ' + stick(e.left) : ''));
    }
    if (c.pass) {
      const p = c.pass, cmd = c.command, via = { stick: '摇杆选人', auto: '自动选人', icon: '图标指定', handoff: '近身手递手', fixed: '指定队友', call: '回应要球' };
      lines.push('上次出球 ' + at(p) + '　' + name(p.from, p.f) + ' ' + (actionName[p.kind] || p.kind) + ' → ' + name(p.to, p.f) + '（' + (via[p.via] || p.via) + '）' +
        (cmd ? '　指令' + (p.requested < p.t ? ' ' + time(p.requested) : '') + '：' + (cmd.buttons || cmd.actions || '无') + '，左 ' + stick(cmd.left) : ''));
    }
    const message = lines.join('\n') || '这一帧没有玩家操作记录。'; if (el.textContent !== message) el.textContent = message;
  }
  function info() { return { ...T.summary(frame()), name: V.row && V.row.name, t: V.t, playing: V.playing, speed: V.speed, controls: controls() }; }
  function hud() {
    if (!V.row) return;
    const f = frame(), s = f && f.s || {};
    $('tape-title').textContent = V.row.name;
    $('tape-state').textContent = clock(V.t) + ' / ' + clock(duration()) + '　比分 ' + (s.score || []).join(' : ') + '　比赛时间 ' + clock(s.gclock) + '　' + (s.phase || '');
    $('tape-scrub').max = duration(); $('tape-scrub').value = V.t;
    $('tape-play').textContent = V.playing ? '暂停' : '播放'; $('tape-speed').textContent = V.speed + '×';
    drawControls();
  }
  function seek(t, report = true) { if (!V.row) return; if (V.hl && !V.hl.seeking) hlStop(); V.t = Math.max(0, Math.min(duration(), Number(t) || 0)); V.index = V.row.tape.frames.indexOf(T.at(V.row.tape, V.t)); hud(); if (report) return info(); }
  function toggle() { hlStop(); if (V.t >= duration()) seek(0); V.playing = !V.playing; hud(); }
  function speed() { const rates = [0.25, 0.5, 1, 2]; V.speed = rates[(rates.indexOf(V.speed) + 1) % rates.length]; hud(); }
  function step(dir) {
    if (V.playing || !V.row) return;
    const frames = V.row.tape.frames;
    V.index = Math.max(0, Math.min(frames.length - 1, V.index + dir));
    V.t = frames[V.index].t - frames[0].t; hud();
  }
  async function list() {
    const token = ++request;
    V.open = true; V.playing = false; V.row = null; V.enter();
    show('tape-hud', false); show('tape-list', true);
    $('tape-rows').replaceChildren(); $('tape-list-status').textContent = '读取中…';
    try {
      const rows = await T.list(); if (token !== request) return;
      $('tape-list-status').textContent = rows.length ? '' : '暂无录像，从暂停菜单或赛后保存录像';
      for (const r of rows) {
        const box = document.createElement('div'); box.className = 'tn-name';
        const text = document.createElement('span'), m = r.meta || {};
        text.style.flex = '1'; text.textContent = r.name + ' · ' + mode(m) + ' · ' + new Date(m.date || r.created * 1000).toLocaleString() + ' · ' + clock(m.dur) + ' · ' + (m.score || []).join(':');
        const play = document.createElement('button'); play.textContent = '播放'; play.onclick = () => load(r.id, 0, true);
        const del = document.createElement('button'); del.textContent = '删除'; del.onclick = async () => {
          if (!window.confirm('删除录像「' + r.name + '」？')) return;
          del.disabled = true;
          try { await T.del(r.id); await list(); } catch (e) { $('tape-list-status').textContent = '删除失败：' + e.message; del.disabled = false; }
        };
        box.append(text, play, del); $('tape-rows').append(box);
      }
    } catch (e) { if (token === request) $('tape-list-status').textContent = '云端离线，读取失败：' + e.message; }
  }
  // 进球时刻：比分变化的那一帧；主角取进球前最后一个持球人
  function goals(tape) {
    const f = tape.frames, out = []; let last = null, sum = null;
    for (let i = 0; i < f.length; i++) {
      const b = f[i].b || {}, sc = (f[i].s && f[i].s.score) || [0, 0], v = (+sc[0] || 0) + (+sc[1] || 0);
      if (b.state === 'held' && b.holder != null) last = b.holder;
      if (sum != null && v > sum && last != null) out.push({ t: f[i].t, at: f[i].t - f[0].t, pid: last, i });
      sum = v;
    }
    return out;
  }
  function holderAt(i) { const f = V.row.tape.frames; for (let j = i; j >= 0; j--) { const b = f[j].b || {}; if (b.state === 'held' && b.holder != null) return b.holder; } return 0; }
  // 精彩回放预览：拿录像里这一刻前后的画面，走比赛里同一套回放流程（同一套机位、慢放、参数），循环播放
  function hlStart() {
    if (!V.row) return;
    const tape = V.row.tape, fr = tape.frames, t = frame().t, g = V.hls.find((e) => Math.abs(e.t - t) < 0.6);
    const q0 = g ? { s: 200, t: g.t, pid: g.pid } : { s: 120, t, pid: holderAt(V.index) };
    const H = PH.render.HOOP, near = fr.filter((f) => f.t >= q0.t - 12 && f.t <= q0.t + 5).map((f) => ({ ...f, parts: [], rings: f.rings || [], cheer: 0 }));
    V.playing = false; hlStop(true);
    if (tape.meta.mode === 't5') {
      const RPL = PH.render5.rpl, f = near.find((x) => x.t >= q0.t) || near[near.length - 1], a = f.p[q0.pid] || f.p[0];
      let did = 0, best = Infinity; f.p.forEach((o, i) => { if (i !== q0.pid && (i < 5) !== (q0.pid < 5)) { const d = Math.hypot(o.x - a.x, o.y - a.y); if (d < best) { best = d; did = i; } } });
      RPL.buf.length = 0; near.forEach((x) => RPL.buf.push(x));
      RPL.S.mk = { t: q0.t, pid: q0.pid, did, x: f.dir * a.y, y: -f.dir * a.x, k: 'pv' }; RPL.start();
      if (!RPL.on) { $('tape-hl-state').textContent = '这一刻前后画面不够'; return; }
      RPL.wipeIn = 1; V.hl = { t5: true, q: q0 };
    } else {
      const q = { ...q0, x: H.x, y: H.y, z: H.z };
      if (!PH.game.rpPreview.start(near, q)) { $('tape-hl-state').textContent = '这一刻前后画面不够'; return; }
      V.hl = { q };
    }
    $('tape-hud').classList.add('hlmode'); $('tape-hl').textContent = '停止回放'; $('tape-hl-state').textContent = g ? '进球回放 · 循环播放，调参立即生效' : '循环回放中';
  }
  function hlStop(quiet) {
    if (!V.hl && quiet) return;
    if (V.hl && V.hl.t5) PH.render5.rpl.stop(); else PH.game.rpPreview.stop();
    V.hl = null; $('tape-hud').classList.remove('hlmode'); $('tape-hl').textContent = '回放此刻'; if (!quiet) $('tape-hl-state').textContent = '';
  }
  function hlJump(dir) {
    if (!V.row || !V.hls.length) return;
    const t = V.t, e = dir > 0 ? V.hls.find((x) => x.at > t + 3.05) : V.hls.slice().reverse().find((x) => x.at < t + 2.95);
    if (!e) return; hlStop(); seek(Math.max(0, e.at - 3)); const k = V.hls.indexOf(e) + 1;
    $('tape-hl-state').textContent = '第 ' + k + ' / ' + V.hls.length + ' 个进球';
  }
  function keyOf(value) { return PH.game.ARCH[value] ? value : Object.keys(PH.game.ARCH).find(k => PH.game.ARCH[k].name === value) || 'curry'; }
  function setup(tape) {
    const gm = PH.game, G = gm.G, m = tape.meta, keys = m.players.map(keyOf);
    PH.T3.stop(); PH.T5.stop(); PH.render5.restore();
    const audio = PH.audio; PH.audio = new Proxy({}, { get: () => () => {} });
    try {
      if (m.mode === 't5') PH.T5.start({ home: m.teams && m.teams[0] || 'BOS', away: m.teams && m.teams[1] || 'DEN', human: -1 });
      else if (m.mode === 't3') PH.T3.start({ slots: keys.map(arch => ({ arch, role: 'cpu' })), replay:false, brain:false });
      else gm.newGame({ mode: m.mode, arch0: keys[0], arch1: keys[1] });
    } finally { PH.audio = audio; }
    G.intro = null; G.replay = null; G.banner = null; G.floats = []; G.cutin = null;
    if (m.mode !== 't3' && m.mode !== 't5') PH.render.setCam(PH.render.camTuned());
  }
  async function load(key, t, play) {
    const token = ++request;
    V.open = true; V.enter(); show('tape-list', true); $('tape-list-status').textContent = '读取中…';
    try {
      const row = await T.get(key);
      if (token !== request) return;
      if (!row.tape.frames.length) throw new Error('录像没有画面');
      hlStop(true); setup(row.tape); V.row = row; V.hls = goals(row.tape); V.speed = 1; V.playing = !!play; seek(t, false);
      show('tape-list', false); show('tape-hud', true);
    } catch (e) { if (token === request) $('tape-list-status').textContent = '播放失败：' + e.message; }
  }
  function render(dt) {
    if (!V.row) return false;
    if (V.hl) {
      const G = PH.game.G;
      if (V.hl.t5) {
        const RPL = PH.render5.rpl; if (!RPL.on) { hlStart(); if (!V.hl) return true; }
        RPL.tick(dt); RPL.rT = G.time; PH.render5.render(PH.T5.T, dt);
      } else {
        if (!PH.game.rpPreview.tick(dt)) { hlStart(); if (!V.hl) return true; }
        PH.render.render(G, dt);
      }
      return true;
    }
    if (V.playing) { seek(V.t + dt * V.speed, false); if (V.t >= duration()) V.playing = false; }
    const f = frame(), G = PH.game.G, s = f.s || {}, fx = { ...G.fx, parts: [], rings: f.rings || [], led: f.led || null, cheer: 0, shake: 0, flash: 0, hit: 0, slow: 0, board: 0, rim: 0, shatter: 0, rimImpact: f.rimImpact, contactKick: f.contactKick, confetti: [], scoreFx: null };
    G.time = f.t; G.score = s.score || [0, 0]; G.off = s.off || 0; G.phase = s.phase; G.gclock = s.gclock;
    if (V.row.tape.meta.mode === 't5') {
      const T5 = PH.T5.T, rpl = PH.render5.rpl;
      T5.phase = s.phase; T5.off = G.off; T5.q = s.q; T5.gclock = s.gclock;
      if (f.dir) { T5.dir[G.off] = f.dir; T5.dir[1 - G.off] = -f.dir; }
      T5.tm.forEach((tm, i) => tm.score = G.score[i]);
      G.players.forEach((p, i) => {
        const key = keyOf(f.p[i].key || f.p[i].name || V.row.tape.meta.players[i]);
        if (p.key !== key) { const fresh = PH.game.t5.makePlayer(i, key, 'cpu', T5.tm[p.tm].kit); PH.game.wearKit(fresh, T5.tm[p.tm].kit); Object.assign(p, { arch: fresh.arch, col: fresh.col, h: fresh.h, r: fresh.r, a: fresh.arch, key }); }
      });
      rpl.on = false; rpl.view = { ...f, parts: [] };
      const restore = rpl.swap();
      try { PH.render5.render(T5, dt); } finally { restore(); rpl.view = null; }
    } else {
      const C = PH.render.CAMV, b = { vx: 0, vy: 0, ...f.b }, sx = 3.4 + Math.max(0, C.zoom - 1) * 6;
      const manager = managerTape(V.row.tape.meta);
      const players = f.p.map((p, i) => {
        const player = Object.assign(Object.create(G.players[i]), { vx: 0, vy: 0 }, p, { action: null });
        // 同一个槽位可能换过人，前后拖动都要从当前帧取名牌和类型图标。
        if (manager && (p.key || p.name)) player.arch = PH.game.ARCH[keyOf(p.key || p.name)];
        return player;
      });
      const view = Object.assign(Object.create(G), { players, ball: b, jumpRef: f.jumpRef || null, net: f.net || 0, time: f.t, focus: { cx: Math.max(-sx, Math.min(sx, b.x * C.follow)), cy: Math.max(2 - C.dist, Math.min(9 - C.dist, b.y - C.dist)) }, cz: null, fx, replay: null });
      PH.render.render(view, dt);
    }
    hud(); return true;
  }
  function exit() { hlStop(true); request++; V.open = false; V.row = null; V.playing = false; show('tape-list', false); show('tape-hud', false); V.leave(); }
  function keys(I) {
    if (I.sysPressed('Escape') || I.sysPressed('PadB')) { if (V.row) list(); else exit(); }
    else if (V.row) {
      if (I.sysPressed('Space') || I.sysPressed('PadA')) toggle();
      if (I.sysPressed('ArrowLeft') || I.sysPressed('PadLB')) seek(V.t - 5);
      if (I.sysPressed('ArrowRight') || I.sysPressed('PadRB')) seek(V.t + 5);
      if (I.sysPressed('Comma')) step(-1); if (I.sysPressed('Period')) step(1);
      if (I.sysPressed('KeyS') || I.sysPressed('PadY')) speed();
      if (I.sysPressed('KeyI') || I.sysPressed('PadX')) $('tape-controls').open = !$('tape-controls').open;
    } else {
      const buttons = Array.from($('tape-list').querySelectorAll('button:not(:disabled)'));
      let index = buttons.indexOf(document.activeElement);
      if (I.sysPressed('PadDown') || I.sysPressed('ArrowDown')) buttons[(index + 1) % buttons.length].focus();
      if (I.sysPressed('PadUp') || I.sysPressed('ArrowUp')) buttons[(index + buttons.length - 1) % buttons.length].focus();
      if (I.sysPressed('PadA')) (buttons[index] || buttons[0]).click();
    }
    I.clearSys();
  }
  $('btn-replays').onclick = list; $('tape-refresh').onclick = list; $('tape-list-close').onclick = exit;
  $('tape-play').onclick = toggle; $('tape-speed').onclick = speed;
  $('tape-controls').ontoggle = drawControls;
  $('tape-back').onclick = () => seek(V.t - 5); $('tape-forward').onclick = () => seek(V.t + 5);
  $('tape-prev').onclick = () => step(-1); $('tape-next').onclick = () => step(1);
  $('tape-scrub').oninput = e => seek(e.target.value); $('tape-exit').onclick = list;
  $('tape-hl').onclick = () => (V.hl ? hlStop() : hlStart()); $('tape-hl-prev').onclick = () => hlJump(-1); $('tape-hl-next').onclick = () => hlJump(1);
  $('tape-tune').onclick = () => { const U = PH.TUNEUI; if (!U) return; if (U.isOpen()) U.open(false); else { $('tape-hud').classList.add('withtune'); U.open(true, { ctx: 'train', onClose: () => $('tape-hud').classList.remove('withtune') }); } };
  window.tapeSeek = seek; window.tapeInfo = info;
  document.addEventListener('keydown', e => { if (V.open && V.row && ['Space', 'ArrowLeft', 'ArrowRight', 'Comma', 'Period', 'KeyS'].includes(e.code)) e.preventDefault(); });
  PH.tapeView = Object.assign(V, { list, load, render, keys, hlStart, hlStop, hlJump, goals });
})();
