// PIXEL HOOPS - 场边菜单：将现有首页演示球投到当前页面的球场窗口。
(function () {
  const PH = window.PH, GM = PH.game, G = GM.G, R = PH.render;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let menu, orient, sizes, active = null, ctx = null, original = null;
  let dirty = true, ratio = 1, first = true, nextFrame = 0, panX = 0, panY = 0;
  let home = '', away = '', dressed = null, zoom = 0.88;
  let left = 0, right = 0, top = 0, bottom = 0;
  const firstKey = (list, fallback) => (list || '').split(',').map(k => k.trim()).find(k => Object.hasOwn(GM.ARCH, k)) || fallback;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  function measure(w, h) {
    if (w > 0 && h > 0) { ratio = w / h; first = true; }
  }
  function attach(el, camera) {
    menu = el; orient = camera;
    // 只在导航、替换球探卡或换人时找画布；比赛渲染不扫描名单或启动第二个动画循环。
    const changes = new MutationObserver(() => { dirty = true; });
    changes.observe(menu, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['data-view', 'data-format', 'data-ma', 'data-cs-home', 'data-cs-away', 'data-cs-court'] });
    sizes = new ResizeObserver(entries => { for (const e of entries) if (e.target === active) measure(e.contentRect.width, e.contentRect.height); });
    motion.addEventListener('change', () => { first = true; });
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
      original = null; dressed = null; dirty = true; return false;
    }
    if (dirty) {
      dirty = false;
      const view = menu.dataset.view;
      const cv = ['solo', 'select', 'circuit'].includes(view) ?
        [...menu.querySelectorAll('[data-cs-live]')].find(el => el.getClientRects().length && el.clientWidth && el.clientHeight) : null;
      if (cv) {
        if (!original) original = { court: R.scene, home: G.players[0].arch.key, away: G.players[1].arch.key };
        bind(cv);
        const a = firstKey(cv.dataset.csHome, 'curry'), b = firstKey(cv.dataset.csAway, a === 'lebron' ? 'curry' : 'lebron');
        if (a !== home || b !== away || R.scene !== cv.dataset.csCourt) { home = a; away = b; first = true; }
        if (R.scene !== cv.dataset.csCourt) R.setScene(cv.dataset.csCourt || 'arena');
      } else {
        bind(null);
        if (original) { R.setScene(original.court); setPair(original.home, original.away); original = null; }
      }
    }
    if (active) setPair(home, away, true); // 热身穿实际球衣；演示自动重抽时也保持页面所选对阵。
    return !!active;
  }
  function frameCamera(dt) {
    const W = R.W, H = R.H, sw = Math.min(W, H * ratio), sh = Math.min(H, W / ratio);
    const cx = W / 2, cy = H / 2 + R.cam.oy;
    const b = G.ball, hoop = R.proj(R.HOOP.x, R.HOOP.y, 4.12);
    left = right = hoop.x; top = bottom = hoop.y;
    const include = q => { left = Math.min(left, q.x); right = Math.max(right, q.x); top = Math.min(top, q.y); bottom = Math.max(bottom, q.y); };
    include(R.proj(b.x, b.y, b.z));
    for (const p of G.players) {
      include(R.proj(p.x, p.y, p.z + p.h));
      const foot = R.proj(p.x, p.y - .25, 0);
      include({ x: foot.x, y: foot.y + .34 * foot.s });
    }
    // 原画布和取景框都要装得下篮板与两双脚。只改本帧的投影，不写入玩家的镜头设置。
    const fit = Math.max(.18, Math.min(.93, (sw - 20) / Math.max(1, right - left), (sh - 38) / Math.max(1, bottom - top),
      (cx - 10) / Math.max(1, cx - left), (W - cx - 10) / Math.max(1, right - cx),
      (cy - 9) / Math.max(1, cy - top), (H - cy - 28) / Math.max(1, bottom - cy)));
    zoom = first || fit < zoom ? fit : zoom + (fit - zoom) * Math.min(1, dt * 2.4);
    R.cam.F *= zoom;
    left = cx + (left - cx) * zoom; right = cx + (right - cx) * zoom;
    top = cy + (top - cy) * zoom - 8; bottom = cy + (bottom - cy) * zoom + 27;
  }
  function paint(source, dt) {
    if (!ctx || !active || document.hidden) return;
    nextFrame -= dt;
    if (!first && (motion.matches || nextFrame > 0)) return;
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
  PH.courtside = { attach, prepare, frameCamera, paint, get active() { return !!active; } };
})();
