// PIXEL HOOPS - 球员表面像素：参考脸谱、布料与皮肤明暗。坐标均在现有绘制轮廓内部。
(function () {
  const PH = window.PH = window.PH || {};
  // 参考图 #424。每行是半张脸，从鼻梁到颊侧：. 保留肤色，s 是同一层浅影，
  // h 是鼻梁的一处提亮，b 连成胡须与嘴线。眉眼和细笑口按最终像素大小落笔。
  const FACE = {
    pgeorge: [
      '........', '........', '........', '........',
      '........', '........', '........', '........',
      'h......s', 's......s', 'ss.....b', '......bb',
      'bb...bbb', 's...bbbb', 'bbbbbbbb', 'bbbbbbbb',
    ],
    wemby: [
      '........', '........', '........', '........',
      '........', '........', '........', '........',
      'h.......', 's......s', 'ss.....s', '.......s',
      '.......s', 'ss....ss', 'bb....ss', 'bb....ss',
    ],
    shaq: [
      '........', '........', '........', '........',
      '........', '........', '........', '........',
      'hh....ss', 'ss....ss', 'sss...ss', 'bbbs..ss',
      'ss.b..ss', '...b..ss', 'bbbb..ss', 'bbb...ss',
    ],
  };
  const mix = (a, b, u) => '#' + [1, 3, 5].map(i => {
    const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16);
    return Math.round(x + (y - x) * u).toString(16).padStart(2, '0');
  }).join('');
  // 中心至眼角的方位、眼高、眼宽、眉型：在最终头部像素大小下落笔。
  const EYES = { pgeorge: [.45, .49, .20, 'arch'], shaq: [.46, .49, .22, 'heavy'], wemby: [.49, .47, .20, 'arch'] };
  const players = new Map(), shirtShades = new Map();
  function of(C) {
    const fixed = FACE[C.inkKey], entry = PH.rosterInk?.[C.inkKey];
    if (!Array.isArray(fixed) && !Array.isArray(entry)) return null;
    let p = players.get(C.inkKey);
    const skin = C.skin[1], hair = C.hair;
    if (!p || p.skin !== skin || p.hair !== hair || p.style !== C.style) {
      const eyes = fixed ? EYES[C.inkKey] : [entry[1]/100, entry[2]/100, entry[3]/100, entry[4]];
      const rows = fixed || entry[0].match(/.{8}/g);
      const curl = fixed ? C.inkKey === 'wemby' : ['curlfade', 'curly', 'afro'].includes(C.style);
      const accent = C.dyed ? mix(skin, '#221b19', .75) : hair;
      p = { skin, hair, rows, eyes, style: C.style, views: [], curl, goggles: C.inkKey === 'kareem',
        hairline: C.inkKey === 'wemby' ? .26 : undefined, hairShift: fixed ? 0 : entry[6]/100, napeShift: fixed ? 0 : (entry[7] || 0)/100,
        hairLight: mix(hair, skin, .21), brow: mix(accent, skin, .16), pupil: mix(accent, '#170e12', .52), eyeWhite: '#e9d9c2',
        smile: (fixed ? C.inkKey === 'wemby' : entry[5] || C.smile) ? mix(skin, '#e9d9c2', .64) : null,
        tones: { h: mix(skin, '#ffe4bd', .085), s: mix(skin, C.skin[0], .60), b: mix(skin, accent, .62) } };
      players.set(C.inkKey, p);
    }
    return p;
  }
  function face(c, p, x, y, w, h, facing, surfaceOnly) {
    // 围绕已有头部投影转动贴面。侧身只显近侧，背面由原发型和后颈接管。
    const count = 32, tau = Math.PI * 2;
    const view = (Math.round((facing + Math.PI / 2) * count / tau) % count + count) % count;
    let tile = p.views[view];
    if (!tile) {
      tile = document.createElement('canvas'); tile.width = 32; tile.height = p.rows.length;
      const half = p.rows[0].length, g = tile.getContext('2d'), yaw = (view > count / 2 ? view - count : view) * tau / count;
      for (let i = 0; i < 32; i++) {
        const lon = Math.asin((i + .5) / 16 - 1) - yaw;
        if (Math.abs(lon) > 1.37) continue;
        const u = Math.min(half - 1, Math.floor(Math.abs(Math.sin(lon)) * half));
        for (let j = 0; j < p.rows.length; j++) {
          const tone = p.tones[p.rows[j][u]];
          if (tone) { g.fillStyle = tone; g.fillRect(i, j, 1, 1); }
        }
      }
      p.views[view] = tile;
    }
    c.imageSmoothingEnabled = false;
    c.drawImage(tile, x, y, w, h);
    if (surfaceOnly) return; // 专用面罩、长胡须、联眉及特殊眼型沿用原有五官层。
    const [offset, level, span, type] = p.eyes, yaw = Math.atan2(Math.cos(facing), -Math.sin(facing));
    if (p.smile && Math.cos(yaw) > .27) {
      const width = Math.max(2, Math.round(w * .29 * Math.cos(yaw)));
      const center = x + w * (.5 + .49 * Math.sin(yaw));
      c.fillStyle = p.smile;
      c.fillRect(Math.round(center - width / 2), y + Math.round(h * .77), width, Math.max(1, Math.floor(h / 28)));
    }
    const ey = y + Math.round(h * level);
    for (const side of [-1, 1]) {
      const angle = yaw + side * offset, visible = Math.cos(angle);
      if (visible < .27) continue;
      const ew = Math.max(2, Math.round(w * span * visible)), eh = Math.max(1, Math.round(h * .062));
      const ex = x + Math.round(w * (.5 + .49 * Math.sin(angle)) - ew / 2);
      const brow = ey - Math.max(2, Math.round(h * .10)), thick = type === 'heavy';
      c.fillStyle = p.brow; c.fillRect(ex, brow, ew, thick ? Math.max(1, Math.round(h * .065)) : 1);
      if (type === 'arch' && ew >= 4) c.fillRect(ex + 1, brow - 1, ew - 2, 1);
      c.fillStyle = p.eyeWhite; c.fillRect(ex, ey, ew, eh);
      const pupil = Math.max(1, Math.min(ew - 1, Math.round(ew * .46)));
      const look = Math.max(0, Math.min(ew - pupil, Math.round((ew - pupil) * (.5 + .31 * Math.sin(yaw)))));
      c.fillStyle = p.pupil; c.fillRect(ex + look, ey, pupil, eh);
      if (p.goggles && w >= 13) {
        // 贾巴尔的护目镜只画框，不用参考图的头形或球衣。
        const top = ey - Math.max(1, Math.round(h * .07)), hh = eh + 3;
        c.fillStyle = p.brow; c.fillRect(ex - 1, top, ew + 2, 1); c.fillRect(ex - 1, top + hh, ew + 2, 1);
        c.fillRect(ex - 1, top, 1, hh); c.fillRect(ex + ew, top, 1, hh);
        if (side < 0 && Math.abs(yaw) < .6) c.fillRect(ex + ew, ey - 1, Math.max(1, Math.round(w * .13)), 1);
      }
    }
  }
  function jerseyShade(base) {
    if (!shirtShades.has(base)) shirtShades.set(base, PH.shade(base, .88));
    return shirtShades.get(base);
  }
  PH.playerInk = { of, face, jerseyShade };
})();
