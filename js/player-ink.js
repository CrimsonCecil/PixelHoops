// PIXEL HOOPS - 球员表面像素：参考脸谱、布料与皮肤明暗。坐标均在现有绘制轮廓内部。
(function () {
  const PH = window.PH = window.PH || {};
  // 三位球员的 Pro 试稿（图片 PR #424）的局部色阶，按眉眼、鼻、唇和下颌对齐；每行从鼻梁到颊侧。
  // 数字是球员自身肤色的一组明暗值，不含参考图的头形、队服或背景。
  const FACE = {
    pgeorge: [
      '6666666666666555', '6666666666666555', '6666666666666555', '6666666666666555', '6666666666666555',
      '6666666666666555', '6666666666666554', '6655555555555544', '6655555555555444', '6655555555555444',
      '5555555555555444', '5555555555555444', '6666555555555444', '6666555555555433', '6656666666666663',
      '7745666666666662', '4435666666666642', '5556666666666442', '2222265566664332', '3333355533443332',
      '9999555522333332', '3333555222233332', '2222222222223332', '2222222222223322', '4444442222223323'
    ].join(''),
    wemby: [
      '6666666666444444', '6666666666444444', '6666666666444444', '6666666666444444', '6666666666444444',
      '6666666666444444', '6666666666444444', '6655555555555444', '6655555555555444', '5555555555555444',
      '5555555555555444', '5555555555555444', '6666555555555444', '6666555555555433', '6666666666666663',
      '7766666666666663', '4466666666666663', '5566666666666663', '6666226666666643', '8888866666666643',
      '9999666666666443', '6666666666664443', '3333666665444443', '2226666444444443', '6666664444444443'
    ].join(''),
    shaq: [
      '6666666444444444', '6666666444444444', '6666666444444444', '6666666444444444', '6666664444444444',
      '6666644444444444', '6666644444444444', '5555555555555444', '5555555555555444', '5555555555555444',
      '5555555555555444', '5555555555555444', '6666555555555444', '6666555555555433', '6633346664333333',
      '7723346664333333', '4422333333333333', '5522333333333333', '2222243333333333', '1111123333333333',
      '9999223333333333', '4444223322233323', '2222223322222223', '2222243222222223', '5554443222222223'
    ].join(''),
  };
  const mix = (a, b, u) => '#' + [1, 3, 5].map(i => {
    const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16);
    return Math.round(x + (y - x) * u).toString(16).padStart(2, '0');
  }).join('');
  // 中心至眼角的方位、眼高、眼宽、眉型：在最终头部像素大小下落笔。
  const EYES = { pgeorge: [.45, .49, .20, 'arch'], shaq: [.46, .49, .22, 'heavy'], wemby: [.49, .47, .20, 'arch'] };
  const players = new Map(), materials = new Map();
  function of(C) {
    const rows = FACE[C.inkKey];
    if (typeof rows !== 'string') return null;
    let p = players.get(C.inkKey);
    const skin = C.skin[1], hair = C.hair;
    if (!p || p.skin !== skin || p.hair !== hair) {
      p = { skin, hair, rows, eyes: EYES[C.inkKey], views: [], curl: C.inkKey === 'wemby',
        hairline: C.inkKey === 'wemby' ? .26 : undefined, hairLight: mix(hair, skin, .26), hairEdge: mix(hair, skin, .14),
        colors: [mix(hair, '#170e12', .52), mix(hair, skin, .16), mix(skin, hair, .62),
          mix(skin, '#291e21', .34), mix(skin, '#493435', .17), skin,
          mix(skin, '#ffe3bc', .11), mix(skin, '#ffe4bd', .23), '#e9d9c2', mix(skin, '#a56759', .33)] };
      players.set(C.inkKey, p);
    }
    return p;
  }
  function face(c, p, x, y, w, h, facing) {
    // 围绕已有头部投影转动贴面。侧身只显近侧，背面由原发型和后颈接管。
    const count = 32, tau = Math.PI * 2;
    const view = (Math.round((facing + Math.PI / 2) * count / tau) % count + count) % count;
    let tile = p.views[view];
    if (!tile) {
      tile = document.createElement('canvas'); tile.width = 32; tile.height = 25;
      const g = tile.getContext('2d'), yaw = (view > count / 2 ? view - count : view) * tau / count;
      for (let i = 0; i < 32; i++) {
        const lon = Math.asin((i + .5) / 16 - 1) - yaw;
        if (Math.abs(lon) > 1.37) continue;
        const u = Math.min(15, Math.floor(Math.abs(Math.sin(lon)) * 16));
        for (let j = 4; j < 24; j++) {
          g.fillStyle = p.colors[p.rows[j * 16 + u]];
          g.fillRect(i, j, 1, 1);
        }
      }
      p.views[view] = tile;
    }
    c.imageSmoothingEnabled = false;
    c.drawImage(tile, x, y, w, h);
    const [offset, level, span, type] = p.eyes, yaw = Math.atan2(Math.cos(facing), -Math.sin(facing));
    const ey = y + Math.round(h * level);
    for (const side of [-1, 1]) {
      const angle = yaw + side * offset, visible = Math.cos(angle);
      if (visible < .27) continue;
      const ew = Math.max(2, Math.round(w * span * visible)), eh = Math.max(1, Math.round(h * .062));
      const ex = x + Math.round(w * (.5 + .49 * Math.sin(angle)) - ew / 2);
      const brow = ey - Math.max(2, Math.round(h * .10)), thick = type === 'heavy';
      c.fillStyle = p.colors[1]; c.fillRect(ex, brow, ew, thick ? Math.max(1, Math.round(h * .065)) : 1);
      if (type === 'arch' && ew >= 4) c.fillRect(ex + 1, brow - 1, ew - 2, 1);
      c.fillStyle = p.colors[8]; c.fillRect(ex, ey, ew, eh);
      const pupil = Math.max(1, Math.min(ew - 1, Math.round(ew * .46)));
      const look = Math.max(0, Math.min(ew - pupil, Math.round((ew - pupil) * (.5 + .31 * Math.sin(yaw)))));
      c.fillStyle = p.colors[0]; c.fillRect(ex + look, ey, pupil, eh);
    }
  }
  function tones(base) {
    let t = materials.get(base);
    if (!t) {
      t = { shade: mix(base, '#1b1c2c', .34), light: mix(base, '#fff1d6', .18) };
      materials.set(base, t);
    }
    return t;
  }
  // 沿同一段的整像素笔触画内侧色带。每笔只填原笔刷中央，不在接缝、轮廓或触球点外补像素。
  function limb(c, g, t) {
    const w = Math.round(g.w);
    if (w < 4) return;
    const dx = g.b.x - g.a.x, dy = g.b.y - g.a.y, n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
    const band = (color, start, end, left, width) => {
      c.fillStyle = color;
      const inset = Math.max(1, Math.ceil(w * .18)), high = Math.max(1, w - 2 * inset);
      for (let i = Math.ceil(start * n); i <= end * n; i++) {
        const u = i / n, x = Math.round(g.a.x + dx * u - w / 2), y = Math.round(g.a.y + dy * u - w / 2) + inset;
        const top = Math.max(y, g.top ?? y);
        if (top < y + high) c.fillRect(x + left, top, width, y + high - top);
      }
    };
    band(t.shade, .14, .98, Math.floor(w * .58), Math.max(1, Math.floor(w * .26)));
    band(t.light, .1, .62, Math.max(1, Math.floor(w * .17)), Math.max(1, Math.floor(w * .20)));
  }
  PH.playerInk = { of, face, tones, limb };
})();
