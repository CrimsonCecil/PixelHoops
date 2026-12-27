// PIXEL HOOPS - 场边菜单：独立的 3V3 试赛和本地开打的演示画面。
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
  // 比赛引擎持有单例 G/T，试赛在独立的窗口中加载同版本的物理、徽章和 AI。
  // 只从菜单的帧循环推进，不加载网络、存档、输入、音频或录像模块。
  const logic = new Set(['tune','ptype','bound-defaults','bound-ink','render','roster','measurements','r5','r2k','game','b5','team3','brain3']);
  function stopPreview() {
    preview?.frame.remove();
    preview = null; lineup = '';
  }
  function tipoff(v) {
    const { T3 } = v.engine;
    T3.stop();
    T3.start(v.options);
    for (let n = 0; n < 120 && v.state.phase === 'check'; n++) T3.tick(1 / 60, {});
    v.elapsed = v.over = 0;
    first = true;
  }
  function startPreview(keys, diff, brain) {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    document.body.append(frame);
    const v = preview = { frame, options: { slots: keys.map(arch => ({ arch, role:'cpu' })),
      local:0, replay:false, brain, clock:PH.circuit.rules.clock, target:PH.circuit.rules.target, diff } };
    const doc = frame.contentDocument;
    // 经典赛季和新增传奇在独立试赛窗口里也要使用抽中的那张卡。
    const needsHistory = keys.some(k => GM.ARCH[k].edition || GM.ARCH[k].historical);
    const sources = Array.from(document.scripts, s => s.src).filter(src => {
      const m = src && new URL(src).pathname.match(/\/js\/([\w-]+)\.js$/);
      return m && (logic.has(m[1]) || needsHistory && ['history-data', 'history-skills', 'history-looks', 'history'].includes(m[1]));
    });
    const fail = () => {
      if (preview !== v) return;
      frame.remove(); v.failed = true; v.state = null;
      active.style.visibility = 'hidden';
    };
    for (const src of sources) {
      const s = doc.createElement('script');
      s.src = src; s.async = false; s.onerror = fail;
      if (src === sources.at(-1)) s.onload = () => {
        if (preview !== v || v.failed) return;
        try {
          v.engine = frame.contentWindow.PH;
          v.state = v.engine.game.G;
          tipoff(v);
          active.style.visibility = '';
        } catch (err) { fail(); console.warn('3V3 试赛未能启动', err); }
      };
      doc.head.append(s);
    }
    if (!sources.length) fail();
  }
  function scrimmage(v, dt) {
    const S = v.state;
    if (!S) return G;
    if (!motion.matches && !document.hidden && !document.querySelector('dialog[open]')) {
      v.elapsed += Math.min(.1, dt);
      while (v.elapsed >= 1 / 60) {
        v.elapsed -= 1 / 60;
        if (S.phase === 'over') {
          if (++v.over >= 125) tipoff(v);
        } else v.engine.T3.tick(1 / 60, {});
      }
    }
    const score = active.parentNode.querySelector('[data-trial-score]');
    const label = S.score.join(' : ');
    if (score && score.textContent !== label) score.textContent = label;
    return S;
  }
  function measure(w, h) {
    if (w > 0 && h > 0) { ratio = w / h; first = true; }
  }
  function attach(el, camera) {
    menu = el; orient = camera;
    // 只在导航、替换球探卡或换人时找画布；比赛渲染不扫描名单或启动第二个动画循环。
    const changes = new MutationObserver(() => { dirty = true; });
    changes.observe(menu, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['data-view', 'data-format', 'data-ma', 'data-cs-home', 'data-cs-away', 'data-cs-court', 'data-cs-format', 'data-cs-brain'] });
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
      original = null; dressed = null; stopPreview(); dirty = true; return false;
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
        const diff = Number(cv.dataset.csDiff || 1);
        const brain = cv.dataset.csBrain !== '0';
        const next = variant ? keys.join(',') + ':' + diff + ':' + brain : '';
        if (next !== lineup) {
          stopPreview();
          lineup = next;
          if (variant) startPreview(keys, diff, brain);
          first = true;
        }
        cv.style.visibility = preview && !preview.state ? 'hidden' : '';
        const a = hs[0] || 'curry', b = as[0] || (a === 'lebron' ? 'curry' : 'lebron');
        if (a !== home || b !== away || R.scene !== cv.dataset.csCourt) { home = a; away = b; first = true; }
        if (R.scene !== cv.dataset.csCourt) R.setScene(cv.dataset.csCourt || 'arena');
      } else {
        bind(null); stopPreview();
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
    return preview ? scrimmage(preview, dt) : G;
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
    const six = S === preview?.state;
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
