// PIXEL HOOPS - 场边菜单：独立的六人热身和本地开打的演示画面。
(function () {
  const PH = window.PH, GM = PH.game, G = GM.G, R = PH.render;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let menu, orient, sizes, active = null, ctx = null, original = null;
  let dirty = true, ratio = 1, first = true, nextFrame = 0, panX = 0, panY = 0;
  let home = '', away = '', dressed = null, zoom = 0.88;
  const courts = ['sunset', 'rooftop', 'bay', 'park'];
  const lenses = [['近景', 3.55, 8.9, 1.39], ['1V1 视角', 5.8, 8.8, 1.32], ['远景', 5.8, 9.4, 1.01]];
  let hero = null, location = 0, lens = 0, frozen = motion.matches;
  const atHome = () => !!hero && active === hero;
  let preview = null, lineup = '';
  let left = 0, right = 0, top = 0, bottom = 0;
  const playerKeys = (list) => (list || '').split(',').map(k => k.trim()).filter(k => Object.hasOwn(GM.ARCH, k));
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const mix = (a, b, t) => a + (b - a) * t;
  const WARM = [
    [0,     [[0.15, 6.85], [-4.10, 8.25], [3.50, 9.05]]],
    [1.55,  [[1.15, 7.10], [-3.85, 8.00], [3.60, 9.55]]],
    [2.65,  [[0.45, 7.45], [-3.35, 8.80], [2.85, 9.10]]],
    [4.15,  [[-0.95, 7.30], [-3.95, 9.10], [2.25, 9.90]]],
    [5.45,  [[-0.95, 6.95], [-4.15, 8.35], [3.30, 9.50]]],
    [6.8,   [[0.15, 6.85], [-4.10, 8.25], [3.50, 9.05]]],
  ];
  const PASSES = [[1.43, 1.82, 0, 1], [3.20, 3.60, 1, 2], [4.85, 5.24, 2, 0]];

  function makePreview(keys) {
    const players = keys.map((k, i) => {
      const tm = i < 3 ? 0 : 1, p = GM.t5.makePlayer(i, k, 'cpu', GM.TEAMS[tm]);
      p.tm = tm; return p;
    });
    GM.applyTeamKits(players, 'team');
    return { mode: 't3', phase: 'live', players, ball: {}, time: 0, focus: { cx: 0, cy: -6 }, net: 0,
      fx: { parts: [], rings: [], shake: 0, board: 0, cheer: 0 } };
  }
  function warmup(S, dt) {
    // 只在候场状态排练半场的传球与补位，不推进正式比赛、录像或巡回赛存档。
    S.time += dt;
    const t = S.time % WARM[WARM.length - 1][0], i = WARM.findIndex((v) => v[0] > t);
    const [t1, next] = WARM[i], [t0, from] = WARM[i - 1], v = (t - t0) / (t1 - t0), e = v * v * (3 - 2 * v);
    const P = S.players, B = S.ball;
    let holder = 0, pass = null;
    for (const a of PASSES) {
      if (t >= a[1]) holder = a[3];
      else if (t >= a[0]) { pass = a; holder = -1; break; }
    }
    for (let j = 0; j < 3; j++) {
      const p = P[j], d = P[j + 3], x = mix(from[j][0], next[j][0], e), y = mix(from[j][1], next[j][1], e);
      p.x = x; p.y = y; p.hasBall = j === holder;
      const aim = pass?.[2] === j ? next[pass[3]] : p.hasBall ? [0, R.HOOP.y] : next[Math.max(0, holder)];
      p.face = Math.atan2(aim[1] - y, aim[0] - x);
      // 守方各看一人，持球侧靠近一步，弱侧人退向篮下。手臂姿势跟着运球与补防。
      d.x = (j === 0 ? x * .38 - 1.45 : x + (j === 1 ? 1.45 : -1.45)) + .13 * Math.sin(t * 2 + j);
      d.y = y + [.73, .98, 1.00][j] + (j === holder ? 0 : .22);
      d.face = Math.atan2(y - d.y, x - d.x);
      const step = Math.sin(t * 7.5 + j * 2), bob = Math.cos(t * 5 + j);
      Object.assign(p.pose, { lean: .12, lA: .22 * step, rA: -.22 * step, lB: .34, rB: .34,
        aLp: pass?.[2] === j ? .95 : -.17, aRp: pass?.[3] === j ? 1.05 : p.hasBall ? .42 + .17 * bob : .22 });
      Object.assign(d.pose, { lean: .23, lA: -.18 * step, rA: .18 * step, lB: .45, rB: .45, lS: .22, rS: .22,
        aLp: .52, aRp: .76 + .1 * bob, aLq: .56, aRq: .64 });
    }
    const hand = (p) => [p.x + .33 * Math.sin(p.face) * p.hand, p.y - .33 * Math.cos(p.face) * p.hand];
    if (pass) {
      const [a, b, src, dst] = pass, u = (t - a) / (b - a), [x, y] = hand(P[src]), [nx, ny] = hand(P[dst]);
      Object.assign(B, { x: mix(x, nx, u), y: mix(y, ny, u), z: 1.08 + .38 * Math.sin(u * Math.PI), state: 'pass', holder: -1 });
    } else {
      const p = P[holder], [x, y] = hand(p), since = t - (PASSES.findLast((p) => p[1] <= t)?.[1] ?? 0);
      const bounce = Math.abs(Math.cos(since * 10));
      Object.assign(B, { x, y, z: .17 + .94 * bounce, state: 'held', holder });
    }
    B.spin = S.time * 8;
  }
  function measure(w, h) {
    if (w > 0 && h > 0) { ratio = w / h; first = true; }
  }
  function attach(el, camera) {
    menu = el; orient = camera;
    // 只在导航、替换球探卡或换人时找画布；比赛渲染不扫描名单或启动第二个动画循环。
    const changes = new MutationObserver(() => { dirty = true; });
    changes.observe(menu, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['data-view', 'data-format', 'data-ma', 'data-cs-home', 'data-cs-away', 'data-cs-court', 'data-cs-format'] });
    sizes = new ResizeObserver(entries => { for (const e of entries) if (e.target === active) measure(e.contentRect.width, e.contentRect.height); });
    hero = menu.querySelector('#home-live');
    const power = menu.querySelector('#home-motion');
    const playback = paused => {
      frozen = paused; first = true;
      power.textContent = paused ? '播放背景' : '暂停背景';
      power.setAttribute('aria-pressed', String(paused));
    };
    power.onclick = () => playback(!frozen);
    playback(motion.matches);
    motion.addEventListener('change', () => playback(motion.matches));
    menu.querySelector('#home-place').onclick = e => {
      location = (location + 1) % courts.length;
      hero.dataset.csCourt = courts[location];
      e.currentTarget.textContent = PH.COURTS.byId(courts[location]).name;
      first = dirty = true;
    };
    menu.querySelector('#home-lens').onclick = e => {
      lens = (lens + 1) % lenses.length;
      e.currentTarget.textContent = lenses[lens][0]; first = true;
    };
  }
  function bind(cv) {
    if (active === cv) return;
    if (active) sizes.unobserve(active);
    active = cv; ctx = cv ? cv.getContext('2d') : null; first = true; nextFrame = 0;
    if (cv) { const box = cv.getBoundingClientRect(); measure(box.width, box.height); sizes.observe(cv); }
    orient();
  }
  function setPair(a, b, kits) {
    if (G.players[0]?.arch.key !== a || G.players[1]?.arch.key !== b || !kits && dressed === G.players) {
      GM.newGame({ mode: 'demo', arch0: a, arch1: b, target: 11 });
    }
    if (kits && dressed !== G.players) { GM.applyMatchKits(G.players); dressed = G.players; }
    else if (!kits) dressed = null;
  }
  function prepare(inMenu) {
    if (!menu) return false;
    if (!inMenu || G.mode !== 'demo') {
      if (active) bind(null);
      original = null; dressed = null; preview = null; lineup = ''; dirty = true; return false;
    }
    if (dirty) {
      dirty = false;
      const view = menu.dataset.view;
      const cv = view === 'home' ? hero : ['solo', 'circuit'].includes(view) ?
        [...menu.querySelectorAll('[data-cs-live]')].find(el => el.getClientRects().length && el.clientWidth && el.clientHeight) : null;
      if (cv) {
        if (!original) original = { court: R.scene, home: G.players[0].arch.key, away: G.players[1].arch.key };
        bind(cv);
        const hs = playerKeys(cv.dataset.csHome), as = playerKeys(cv.dataset.csAway);
        const keys = hs.concat(as), variant = cv.dataset.csFormat === '3v3' && hs.length === 3 && as.length === 3;
        const next = variant ? keys.join(',') : '';
        if (next !== lineup) { lineup = next; preview = variant ? makePreview(keys) : null; first = true; }
        const a = hs[0] || 'curry', b = as[0] || (a === 'lebron' ? 'curry' : 'lebron');
        if (a !== home || b !== away || R.scene !== cv.dataset.csCourt) { home = a; away = b; first = true; }
        if (R.scene !== cv.dataset.csCourt) R.setScene(cv.dataset.csCourt || 'arena');
      } else {
        bind(null); preview = null; lineup = '';
        if (original) { R.setScene(original.court); setPair(original.home, original.away); original = null; }
      }
    }
    if (active && !preview) setPair(home, away, !atHome()); // 本地开打的演示自动重抽时仍保留同一对人。
    return !!active;
  }
  function scene(dt) {
    if (atHome()) {
      // 隐藏表演赛的名字、光圈和横幅，保留真实动作和球的轨迹。
      return { ...G, players: G.players.map(p => ({ ...p, dummy: true, ring: false })),
        fx: { ...G.fx, led: null, shake: 0, actionZoom: [] }, camK: 0, camShift: 0 };
    }
    if (!preview) return G;
    warmup(preview, motion.matches ? 0 : Math.min(dt, .065));
    return preview;
  }
  function frameHome(S, sw, sh) {
    const [, height, dist, scale] = lenses[lens], c = R.cam;
    R.homeCamera(height, dist, scale);
    const b = S.ball, rim = R.proj(0, 12.8, 3.95);
    let lo = Math.min(rim.y, R.proj(b.x, b.y, b.z + .18).y), hi = rim.y;
    let x0 = rim.x, x1 = rim.x;
    for (const p of S.players) {
      const foot = R.proj(p.x, p.y - .2, 0);
      lo = Math.min(lo, R.proj(p.x, p.y, p.z + p.h + .22).y);
      hi = Math.max(hi, foot.y);
      x0 = Math.min(x0, foot.x - .6 * foot.s); x1 = Math.max(x1, foot.x + .6 * foot.s);
    }
    const fit = Math.min(1, (sh - 40) / Math.max(1, hi - lo), sw * .78 / Math.max(1, x1 - x0));
    const cy = R.H / 2 + c.oy, cx = R.W / 2;
    const y = (R.H - sh) / 2, x = (R.W - sw) / 2;
    c.F *= fit;
    c.oy += clamp(4, y + 11 - (cy + (lo - cy) * fit), y + sh - 29 - (cy + (hi - cy) * fit));
    c.ox = clamp(lens ? 0 : sw * .048, x + sw * .17 - (cx + (x0 - cx) * fit),
      x + sw * .96 - (cx + (x1 - cx) * fit));
    left = right = cx; top = bottom = R.H / 2;
  }
  function frameCamera(dt, S) {
    const W = R.W, H = R.H, sw = Math.min(W, H * ratio), sh = Math.min(H, W / ratio);
    if (atHome()) { frameHome(S, sw, sh); return; }
    const six = S === preview;
    const footPad = six ? 13 : 27, heightPad = six ? 24 : 38;
    if (six) R.warmupCamera(S.ball.x * .16);
    const cx = W / 2, cy = H / 2 + R.cam.oy;
    const b = S.ball, hoop = R.proj(R.HOOP.x, R.HOOP.y, 4.12);
    left = right = hoop.x; top = bottom = hoop.y;
    const include = q => { left = Math.min(left, q.x); right = Math.max(right, q.x); top = Math.min(top, q.y); bottom = Math.max(bottom, q.y); };
    include(R.proj(b.x, b.y, b.z));
    for (const p of S.players) {
      const head = R.proj(p.x, p.y, p.z + p.h), foot = R.proj(p.x, p.y - .25, 0);
      include(head); include({ x: foot.x, y: foot.y + .34 * foot.s });
      if (six) {
        include({ x: head.x - head.s * .5, y: head.y });
        include({ x: head.x + head.s * .5, y: head.y });
      }
    }
    // 镜头尽量贴近，按预览窗口的长宽比为篮板、球员与脚下光圈留出空间。
    const fit = Math.max(.18, Math.min(six ? 1.18 : .93, (sw - 20) / Math.max(1, right - left), (sh - heightPad) / Math.max(1, bottom - top),
      (cx - 10) / Math.max(1, cx - left), (W - cx - 10) / Math.max(1, right - cx),
      (cy - 9) / Math.max(1, cy - top), (H - cy - footPad - 1) / Math.max(1, bottom - cy)));
    zoom = first || fit < zoom ? fit : zoom + (fit - zoom) * Math.min(1, dt * 2.4);
    R.cam.F *= zoom;
    left = cx + (left - cx) * zoom; right = cx + (right - cx) * zoom;
    top = cy + (top - cy) * zoom - 8; bottom = cy + (bottom - cy) * zoom + footPad;
  }
  function paint(source, dt) {
    if (!ctx || !active || document.hidden) return;
    nextFrame -= dt;
    if (!first && ((atHome() ? frozen : motion.matches) || nextFrame > 0)) return;
    nextFrame = 1 / 30;
    const W = source.width, H = source.height;
    const sw = Math.max(1, Math.min(W, Math.round(H * ratio))), sh = Math.max(1, Math.min(H, Math.round(W / ratio)));
    if (active.width !== sw) active.width = sw;
    if (active.height !== sh) active.height = sh;
    // 按头、脚、篮圈和球确定取景，宽短的视口也不会总是切在空中或木地板上。
    const x = clamp((left + right - sw) / 2, 0, W - sw);
    const y = clamp((top + bottom - sh) / 2, 0, H - sh);
    panX = first ? x : panX + (x - panX) * 0.18; panY = first ? y : panY + (y - panY) * 0.18;
    panY = clamp(panY, Math.max(0, bottom - sh), Math.min(top, H - sh));
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, Math.round(panX), Math.round(panY), sw, sh, 0, 0, sw, sh);
    first = false;
  }
  PH.courtside = { attach, prepare, scene, frameCamera, paint, get active() { return !!active; }, get previewing() { return !!preview || (atHome() && frozen); } };
})();
