// PIXEL HOOPS - 渲染：伪 3D 投影、球场、像素角色
(function () {
  const PH = (window.PH = window.PH || {});
  // 逻辑画布：默认 480x270（16:9）；窗口比例不同时 main.js 调 resize() 把宽或高延展（不裁切、不留黑边）
  let W = 480, H = 270;
  const BW = 1000;
  const HOOP = { x: 0, y: 12.425, z: 3.05 };
  const BOARD_Y = 12.8, BALL_R = 0.135, CAM_OY = 10, SLOW_BARS = 14;
  const cam = { x: 0, y: -5.5, z: 6.5, F: 400, ox: 0, oy: CAM_OY, fy: 0, fz: 0, uy: 0, uz: 0, yaw: 0, ca: 1, sa: 0 };
  // 镜头参数：zoom 拉近倍数、height 机位高度、dist 与持球人的前后距离、follow 左右跟随
  const CAM_DEF = { zoom: 1.32, height: 5.8, dist: 8.8, follow: 0.7, trackBall: 0, push: 1, pin: 0.26, plow: 0.3 };
  const CAMV = Object.assign({}, CAM_DEF);
  const CLOSE3_LENS = 2.6;
  let follow3 = null;
  let intro1 = null;
  let offsetX3 = 0, offsetY3 = 0, passCam3 = null;
  let rimFrameY = 0, rimFrameOf = null;
  function setPitch(dy, dz) {
    const L = Math.hypot(dy, dz);
    cam.fy = dy / L; cam.fz = dz / L; cam.uy = -cam.fz; cam.uz = cam.fy;
  }
  // 水平转角（弧度）：0 = 正对篮筐方向；回放和开场对话可用侧机位，平时比赛恒为 0
  function setYaw(a) { cam.yaw = a || 0; cam.ca = Math.cos(cam.yaw); cam.sa = Math.sin(cam.yaw); }
  function setCam(o) {
    setYaw(0);
    Object.assign(CAMV, o || {});
    cam.F = 400 * CAMV.zoom; cam.z = CAMV.height; cam.ox = 0;
    setPitch(CAMV.dist + 2.4, 1 - cam.z);
  }
  setCam();
  // 镜头面板参数登记在调参台，跟调参配置一起存云端、打开时随默认配置套用
  const CAM_K = { zoom: 'camZoom', height: 'camHeight', dist: 'camDist', follow: 'camFollow', trackBall: 'camTrackBall', push: 'camPush', pin: 'camPin', plow: 'camPlow' };
  const CAM_KS = Object.keys(CAM_K).map((f) => CAM_K[f]);
  const CAMERA_DISPLAY = {
    camZoom: ['镜头 焦距倍数', '越大画面中的球员越大、视野越窄；焦距倍数'],
    camHeight: ['镜头 机位高度', '越大机位越高；米'],
    camDist: ['镜头 跟随距离', '越大机位离跟随目标越远；米'],
    camFollow: ['镜头 横向跟随比例', '越大镜头越跟着目标左右移；0 = 固定中线，1 = 完全跟随'],
    camTrackBall: ['镜头 1V1 跟球', '开：跟随持球人或空中的球，关闭时优先跟随自己'],
    camPush: ['镜头 禁区推近', '开：持球接近篮下时镜头前推并压低'],
    camPin: ['镜头 禁区推近力度', '越大攻筐时镜头推得越近；比例'],
    camPlow: ['镜头 禁区压低力度', '越大攻筐推近时机位降得越低；比例'],
    t3_cvLens: ['3V3 镜头焦距', '越大画面越放大、视野越窄；焦距倍数'],
    t3_cvHeight: ['3V3 镜头高度', '越大机位越高；米'],
    t3_cvDist: ['3V3 镜头距离', '越大机位离跟随点越远；米，水平距离'],
    t3_cvPitch: ['3V3 镜头俯视角', '越大镜头越往下看；度，0 = 平视'],
    t3_cvSide: ['3V3 镜头左右跟随', '越大镜头越跟着球左右移；0 = 固定中线，1 = 完全跟随'],
    t3_cvMe: ['3V3 镜头跟随自己', '镜头锚点往你控制的球员那边偏多少；0 = 只跟球，1 = 左右完全跟你。前后只在你比球更靠镜头时往后拉，不会越过球往篮下推'],
    t3_cvDepth: ['3V3 镜头前后跟随', '球进到弧顶以内时镜头往篮下跟多少；弧顶以外始终完全跟随。0 = 停在弧顶后方，1 = 完全跟随'],
    t3_cvLag: ['3V3 镜头平滑时间', '越大镜头跟得越慢越柔；秒，0 = 立即跟上'],
    l1_ciDur: ['专属技能 插画停留时间', '越大半屏插画从滑入到淡出越久；秒，组队与短插屏乘 0.75'],
    l1_ciFx: ['专属技能 闪光持续时间', '越大技能金光与边缘光晕持续越久；秒，5V5 乘 0.75'],
  };
  function camTuned() { const T = PH.TUNE, o = {}; for (const f in CAM_K) o[f] = T && T.has && T.has(CAM_K[f]) ? +T.get(CAM_K[f]) : CAM_DEF[f]; return o; }
  if (PH.TUNE && PH.TUNE.reg && !PH.TUNE.has('camZoom')) {
    PH.TUNE.reg([
      { k: 'camZoom', label: '镜头 拉近', v: CAM_DEF.zoom, min: 0.8, max: 2.6, step: 0.01, wide: false, note: '倍数：1V1 / 训练镜头焦距（暂停 → 镜头面板“拉近”）' },
      { k: 'camHeight', label: '镜头 机位高度', v: CAM_DEF.height, min: 3, max: 10, step: 0.1, wide: false, note: '米：机位离地高度（镜头面板“机位高度”）' },
      { k: 'camDist', label: '镜头 距离', v: CAM_DEF.dist, min: 6, max: 14, step: 0.1, wide: false, note: '米：机位在持球人身后多远（镜头面板“镜头距离”）' },
      { k: 'camFollow', label: '镜头 左右跟随', v: CAM_DEF.follow, min: 0, max: 1, step: 0.05, wide: false, note: '比例：0 = 机位固定在中线，1 = 完全跟着目标左右移动' },
      { k: 'camTrackBall', label: '镜头 1V1 跟球', v: CAM_DEF.trackBall, min: 0, max: 1, step: 1, mode: 'bool', wide: false, note: '关闭时跟自己，开启时跟持球人或空中球' },
      { k: 'camPush', label: '镜头 禁区推近', v: CAM_DEF.push, mode: 'bool', note: '开：持球接近篮下时镜头前推、机位压低' },
      { k: 'camPin', label: '镜头 推近力度', v: CAM_DEF.pin, min: 0, max: 0.6, step: 0.02, wide: false, note: '比例：禁区推近时往前推多少' },
      { k: 'camPlow', label: '镜头 压低程度', v: CAM_DEF.plow, min: 0, max: 1, step: 0.05, wide: false, note: '比例：禁区推近时机位压低多少' },
    ].map((d) => ({ ...d, display: CAMERA_DISPLAY[d.k] })));
    PH.TUNE.on((ks) => {
      if (ks && !ks.some(k => CAM_KS.includes(k))) return;
      const mode = PH.game?.G.mode;
      if (mode === 't3' || mode === 't5') Object.assign(CAMV, camTuned());
      else setCam(camTuned());
    });
    setCam(camTuned());
  }
  // 3V3 镜头参数：直接使用设定的焦距，近景也不自动缩放。
  const CAM3 = PH.CAM3 = [
    { k: 't3_cvLens', f: 'lens', label: '3V3 镜头 焦距', v: 1.1, min: 0.6, max: 4, step: 0.01, wide: false, note: '倍数：越大画面越放大' },
    { k: 't3_cvHeight', f: 'height', label: '3V3 镜头 高度', v: 8, min: 2, max: 14, step: 0.1, wide: false, note: '米：机位离地高度' },
    { k: 't3_cvDist', f: 'dist', label: '3V3 镜头 距离', v: 12, min: 3, max: 18, step: 0.1, wide: false, note: '米：机位在跟随点后方的水平距离' },
    { k: 't3_cvPitch', f: 'pitch', label: '3V3 镜头 俯视角', v: 24, min: 0, max: 60, step: 0.5, wide: false, note: '度：越大越往下看' },
    { k: 't3_cvSide', f: 'side', label: '3V3 镜头 左右跟随', v: 0.6, min: 0, max: 1, step: 0.05, wide: false, note: '比例：0 固定中线，1 完全跟随' },
    { k: 't3_cvMe', f: 'me', label: '3V3 镜头 跟随自己', v: 0.5, min: 0, max: 1, step: 0.05, wide: false, note: '比例：0 只跟球，1 左右完全跟你；前后只往后拉、不越过球往篮下推' },
    { k: 't3_cvDepth', f: 'depth', label: '3V3 镜头 前后跟随', v: 0.2, min: 0, max: 1, step: 0.05, wide: false, note: '比例：弧顶以内跟多少，0 停在弧顶后方，1 完全跟随' },
    { k: 't3_cvLag', f: 'lag', label: '3V3 镜头 平滑', v: 0.45, min: 0, max: 2, step: 0.05, wide: false, note: '秒：越大跟得越慢越柔' },
  ];
  const CAM3A = PH.CAM3ALL = CAM3;
  if (PH.TUNE && PH.TUNE.reg) PH.TUNE.reg(CAM3A.map((d) => ({ ...d, display: CAMERA_DISPLAY[d.k] })));
  const managerCam = PH.MANAGER_CAM = CAM3A.filter(c => c.f !== 'me').map(c => ({...c,k:'manager_'+c.k.slice(3)}));
  function cam3Tuned(mode) { const o = {}; for (const c of mode === 'manager' ? managerCam : CAM3A) o[c.f] = PH.TUNE && PH.TUNE.has(c.k) ? +PH.TUNE.get(c.k) : c.v; return o; }
  // 镜头面板改值：写进调参台（会算作当前配置的未保存改动）；没有调参表时直接改
  function setCamTuned(o, mode) {
    if (mode === 't5') { PH.T5?.setCam(o); return; }
    if (mode === 't3' || mode === 'manager') { for (const c of mode === 'manager' ? managerCam : CAM3A) if (c.f in (o || {}) && PH.TUNE) PH.TUNE.set(c.k, o[c.f]); return; }
    const T = PH.TUNE, raw = {};
    for (const f in o || {}) { if (T && CAM_K[f] && T.has(CAM_K[f])) T.set(CAM_K[f], o[f]); else raw[f] = o[f]; }
    if (Object.keys(raw).length) setCam(raw);
  }
  function resetCamTuned(mode) {
    const T = PH.TUNE;
    if (mode === 't5') { PH.T5?.resetCam(); return; }
    if (mode === 't3' || mode === 'manager') {
      for (const c of mode === 'manager' ? managerCam : CAM3A) T?.reset(c.k);
    } else if (T && T.has('camZoom')) { for (const k of CAM_KS) T.reset(k); }
    else setCam(CAM_DEF);
  }

  function proj(x, y, z) {
    const ex = x - cam.x, ey = y - cam.y, dz = z - cam.z, dx = ex * cam.ca - ey * cam.sa, dy = ex * cam.sa + ey * cam.ca;
    const zc = Math.max(0.5, dy * cam.fy + dz * cam.fz);
    const yc = dy * cam.uy + dz * cam.uz;
    const s = cam.F / zc;
    const endOn = (offsetX3 || offsetY3) && PH.game.G.mode === 't3';
    return { x: W / 2 + cam.ox + dx * s + (endOn ? offsetX3 : 0), y: H / 2 + cam.oy - yc * s + (endOn ? offsetY3 : 0), s: s, d: zc };
  }
  // 3V3 活球时镜头不横转。把脚下的透视方向用两个系数带给联机主机，不需要主机知道客机镜头。
  function passView3(p) {
    const c = passCam3;
    if (!c || !c.players.includes(p)) return null;
    const d = (p.y - c.y) * c.fy - c.z * c.fz;
    if (d <= 0.5) return null;
    const skew = (p.x - c.x) * c.fy / d, rise = c.z / d;
    if (Math.abs(skew) > 4 || rise < 0.02 || rise > 4) return null;
    return [Math.round(skew * 1024) / 1024, Math.round(rise * 1024) / 1024];
  }

  // ---------- 颜色 ----------
  function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function pack(r, g, b) { return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0; }
  function shade(h, k) {
    const c = hexToRgb(h).map((v) => Math.max(0, Math.min(255, Math.round(v * k))));
    return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  }
  function packHex(h, k) { const c = hexToRgb(h); k = k || 1; return pack(Math.min(255, c[0] * k) | 0, Math.min(255, c[1] * k) | 0, Math.min(255, c[2] * k) | 0); }
  PH.shade = shade;

  const WOOD_BASE = ['#e0a45c', '#d89a52', '#dca058', '#d09248', '#e4aa64'];
  const WOOD_IN = ['#eab46c', '#e2aa62', '#e6b068', '#dba25a', '#eebb74'];
  const LV = [1, 0.9, 0.79, 0.68];
  const WOOD = LV.map(() => []), WOODI = LV.map(() => []), PAINT = [], PAINT2 = [], LINE = [], APR = [];
  const linear = Float64Array.from({ length: 256 }, (_, i) => {
    const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  function toSrgb(c) {
    c = Math.max(0, Math.min(1, c));
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
  }
  let tone = 0;
  const toneCache = new Map();
  // 同帧试色的 OKLab 压灰：保留感知明度和色相，只缩短 a/b。每种环境色只换算一次。
  function courtColor(pixel) {
    if (!tone) return pixel;
    const cached = toneCache.get(pixel);
    if (cached !== undefined) return cached;
    const r = linear[pixel & 255], g = linear[(pixel >>> 8) & 255], b = linear[(pixel >>> 16) & 255];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const A = (1 - tone) * (1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s);
    const B = (1 - tone) * (0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s);
    const x = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, y = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const z = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
    const rgb = pack(toSrgb(4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z),
      toSrgb(-1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z), toSrgb(-0.0041960863 * x - 0.7034186147 * y + 1.7076147010 * z));
    const out = ((pixel & 0xff000000) | (rgb & 0xffffff)) >>> 0;
    toneCache.set(pixel, out); return out;
  }
  const courtHex = (h, k) => courtColor(packHex(h, k));
  // V3.9：5V5 的 2K 镜头复用这套渲染，可临时换油漆区颜色和广告牌文字；setTheme(null) 还原 1V1 默认
  const WORDS_DEF = ['PIXEL HOOPS', '1 ON 1', '像素斗牛', 'HALF COURT'];
  const WORDS_3 = WORDS_DEF.map((word) => word === '1 ON 1' ? '3 ON 3' : word);
  let WORDS = WORDS_DEF, themeKey, activeTheme = null;
  // null = 主场；其他半场的配色和远景画法在 courts.js。
  let SCN = null, SKY, WALL, OUT, LIGHT = 0.2, FLOOR = 0, POLE = ['#2a3a78', '#3d52a0'];
  const toneKey = () => 'courtTone_' + (SCN ? SCN.id : 'arena');
  // 投影之前在固定的球场坐标内烘焙灯光。每格 6.25 厘米，换场景时更新一次。
  let lightScene = null, sceneMap;
  const apronTints = [];
  // 以球场坐标烘焙场漆。0 为原木/沥青，其余是主题色索引；场线在纹样上层。
  const finishes = {
    rooftop: {
      colors: ['#c04446','#e46643','#f9a357','#ffd775','#634058','#42758d'],
      frame: '#ffad69', glass: 'rgba(155,107,154,.78)', pad:'#54304d',
      mark(x,y,a) {
        if (y > 14) return y < 14.19 ? 3 : y < 14.43 ? 1 : 5;
        if (a < 2.45 && y > 8.2) {
          const v = y - 10.54, r = a*a + v*v;
          if (r < 2.65 && (v > 0 || Math.floor(y*7)%3)) return v > .24 ? 4 : 3;
          return y > 12.7 || (a+v*.38 > 1.98) ? 1 : 2;
        }
        if (a > 2.45 && y > 8.2) {
          const v = y - 8.16 - (a-2.45)*.56;
          if (v >= 0 && v < 1.14) return v<.15 ? 3 : v<.47 ? 2 : 6;
        }
        return 0;
      }
    },
    park: {
      colors: ['#3c286c','#632c98','#9342b5','#30c6ce','#e45cad','#24475c'],
      frame:'#62faff', glass:'rgba(74,86,155,.79)', pad:'#32205d',
      mark(x,y,a) {
        if (y > 14) return y>15.36 ? 0 : y<14.18 ? 4 : ((x+y+10)*2|0)%3 ? 1 : 2;
        if (a<2.45 && y>8.2) {
          const v = y-10.94, u = x-.59*v;
          if (Math.abs(v)<2.1 && (v>=0 ? u<.32-.35*v && u>-.89 : u>-.32-.35*v && u<.89)) return v>0 ? 5 : 4;
          return a > 2.13 ? 3 : (x+v*.57 > .1 ? 1 : 2);
        }
        const stripe = a - .55*(y-8.2);
        if (a>2.45 && y>8.2 && stripe>1.05 && stripe<2.48) return stripe>2.31 ? 5 : stripe>2 ? 2 : 6;
        return 0;
      }
    },
    arena: {
      colors: ['#0f214a','#193364','#29497e','#c89442','#ffcd73','#ae3640'],
      frame:'#ffd481', glass:'rgba(102,138,178,.76)', pad:'#142349',
      mark(x,y,a) {
        if (y>14) {
          if (y<14.17 || y>15.7 && y<15.86) return 4;
          if (y<15.7 && a>1 && a<6.95 && Math.abs(y-14.95)<.42 && (a+(y-15)*.64)%1<.3) return 3;
          return 1;
        }
        if (a<2.45 && y>8.2) {
          if (a>2.23 || y<8.42) return 4;
          const h=y-10.22;
          if (a<1.35 && h>-.28 && h<-.14) return 4;
          if (h>=0 && h < Math.max(1.67-a*1.5,1.4*a-.71) && a<1.26+.29*h) return h<.28 ? 4 : 5;
          return a>1.92 ? 3 : 2;
        }
        return a>7.2 ? 1 : a>7.09 ? 4 : 0;
      }
    }
  };
  let finish, pigment, stencilStart;
  const stencil = new Uint8Array(256*272);
  function bakeFinish(id) {
    finish = finishes[id] || (id && SCN?.finish);
    if (!finish) { pigment = []; return; }
    stencilStart = finish.bake ? 0 : 8.1;
    pigment = finish.colors.map(color => LV.slice(0,4).map(shade => packHex(color, shade)));
    if (finish.bake) return finish.bake(stencil);
    for (let j=0; j<272; j++) for (let i=0; i<256; i++) {
      const x = (i-127.5)/16;
      stencil[j*256+i] = finish.mark(x, (j+.5)/16, Math.abs(x));
    }
  }
  // 场内、场漆与底线共用一张光照表。每种材质只在切场时计算亮暗和反射色。
  function bakeCourtLight() {
    if (!sceneMap) sceneMap = PH.courtLights.makeMap();
    const byte = v => Math.max(0,Math.min(255,Math.round(v)));
    PH.courtLights.bake(lightScene,sceneMap,(offset,[r,g,b,dr,dg,db]) => {
      const tint = v => courtColor(pack(byte((v&255)*r+dr),byte(((v>>>8)&255)*g+dg),byte(((v>>>16)&255)*b+db)));
      for(let i=0;i<4;i++) {
        const k=offset+i;
        WOOD[k]=WOOD[i].map(tint); WOODI[k]=WOODI[i].map(tint);
        PAINT[k]=tint(PAINT[i]); PAINT2[k]=tint(PAINT2[i]);
        for (const row of pigment) row[k]=tint(row[i]);
      }
      apronTints[offset]=APR.map(tint);
    });
  }
  function setTheme(th) {
    const key = th ? th.paint + '|' + th.k1 + th.k2 + '|' + th.words.join(',') : '';
    const nextTone = th ? 0 : Math.min(1, Math.max(0, (PH.TUNE?.get(toneKey()) || 0) / 100));
    if (key === themeKey && tone === nextTone) return;
    themeKey = key; activeTheme = th; tone = nextTone; toneCache.clear(); floorView = null;
    const id = th ? '' : SCN?.id || 'arena';
    lightScene = cv && PH.courtLights?.scenes[id] || null;
    // 光照查表完成后再压灰，防止主场、彩绘场把同一调色重复两次。
    const material = lightScene ? packHex : courtHex;
    const wood = SCN ? SCN.wood : WOOD_BASE, woodIn = SCN ? SCN.woodIn : WOOD_IN;
    for (let i = 0; i < LV.length; i++) {
      for (let j = 0; j < 5; j++) { WOOD[i][j] = material(wood[j], LV[i]); WOODI[i][j] = material(woodIn[j], LV[i]); }
      LINE[i] = packHex(SCN ? SCN.line : '#f6efe0', LV[i]);
      PAINT[i] = th ? packHex(th.paint, LV[i] * th.k1) : material(SCN ? SCN.paint : '#2c62b0', LV[i]);
      PAINT2[i] = th ? packHex(th.paint, LV[i] * th.k2) : material(SCN ? SCN.paint2 : '#2857a0', LV[i]);
    }
    APR[0] = material(SCN ? SCN.apron[0] : '#1a2342'); APR[1] = material(SCN ? SCN.apron[1] : '#1e294c');
    bakeFinish(id);
    if (lightScene) bakeCourtLight();
    OUT = courtHex(SCN ? SCN.out : '#0a0d12'); WALL = courtHex('#0a0d1c');
    const sky = courtHex(SCN ? SCN.sky : '#070a16');
    SKY = 'rgb(' + (sky & 255) + ',' + ((sky >>> 8) & 255) + ',' + ((sky >>> 16) & 255) + ')';
    WORDS = th ? th.words : SCN ? SCN.words : WORDS_DEF;
    if (back) rebuildBackdrop();
  }
  function setScene(id) {
    const sc = (id && PH.COURTS && PH.COURTS.byId(id)) || null;
    if (sc === SCN) return;
    SCN = sc;
    LIGHT = sc ? sc.light : 0.2;
    FLOOR = sc && sc.art ? 2 : sc && sc.grain ? 1 : 0;
    POLE = sc ? [sc.pole[1], sc.pole[2]] : ['#2a3a78', '#3d52a0'];
    themeKey = null; setTheme(null);
  }
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  let cv, ctx, fcv, fctx, fimg, fbuf, back, backB, back3, spr, sctx, sil, silx, rpcv, rpctx, rpOf;
  let rowY = new Float32Array(H + 1), rowS = new Float32Array(H + 1), floorView = null, floorFirst = 0;
  PH.TUNE?.on((keys) => { if (!keys || keys.includes(toneKey())) setTheme(activeTheme); });

  function bufs() {
    // 竖屏的逻辑高度可达 360。上下各留 4px 给外描边，常规宽屏沿用原尺寸。
    SZ = Math.max(300, H + 8);
    if (spr && spr.height !== SZ) spr.width = spr.height = sil.width = sil.height = SZ;
    cv.width = W; cv.height = H; ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
    fcv = document.createElement('canvas'); fcv.width = W; fcv.height = H;
    fctx = fcv.getContext('2d');
    fimg = fctx.createImageData(W, H); fbuf = new Uint32Array(fimg.data.buffer); floorView = null;
    rpcv = document.createElement('canvas'); rpcv.width = W; rpcv.height = H; rpctx = rpcv.getContext('2d'); rpOf = null;
    rowY = new Float32Array(H + 1); rowS = new Float32Array(H + 1);
  }
  function resize(w, h) {
    w = Math.round(w); h = Math.round(h); if (w === W && h === H) return false;
    W = w; H = h; if (cv) bufs(); return true;
  }
  function init(canvas) {
    cv = canvas; bufs();
    // 渲染器导出后才可读取篮圈与篮板尺寸，首次初始化在这里烘焙。
    themeKey = null; setTheme(activeTheme);
    spr = document.createElement('canvas'); spr.width = spr.height = SZ; sctx = spr.getContext('2d');
    sil = document.createElement('canvas'); sil.width = sil.height = SZ; silx = sil.getContext('2d');
    if (!back) rebuildBackdrop();
  }
  function rebuildBackdrop() {
    back = buildBackdrop(false);
    backB = SCN && !SCN.crowd && !activeTheme ? back : buildBackdrop(true);
    // 图鉴的环屏与风景不随比赛人数改变。
    back3 = SCN?.finish && !activeTheme ? back : null;
  }

  // ---------- 看台背景 ----------
  function buildBackdrop(up, words = WORDS, startX = 14) {
    const back = document.createElement('canvas'); back.width = BW; back.height = 170;
    const b = back.getContext('2d');
    if (SCN && WORDS === SCN.words) SCN.paint3(b, { BW: BW, BAYER: BAYER, shade: shade, words: SCN.words, startX: startX, up: up });
    else paintArenaBackdrop(b, up, words, startX);
    if (lightScene) PH.courtLights.backdrop(lightScene,b,BW);
    // 只处理刚生成的静态底图。比赛、回放和观众起身都直接复用，不读回比赛画布。
    if (tone) {
      const img = b.getImageData(0, 0, BW, back.height);
      if (img?.data) {
        const pixels = new Uint32Array(img.data.buffer);
        for (let i = 0; i < pixels.length; i++) pixels[i] = courtColor(pixels[i]);
        b.putImageData(img, 0, 0);
      }
    }
    return back;
  }
  function paintArenaBackdrop(b, up, words, startX) {
    b.fillStyle = '#070a16'; b.fillRect(0, 0, BW, 170);
    let seed = 7;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const shirts = ['#c94f4f', '#4f7bc9', '#d9b44a', '#e8e4d8', '#5aa469', '#8a5fc0', '#d97a3a', '#3a3f58', '#3a3f58'];
    const skins = ['#e9b384', '#c98d62', '#8d5a3b', '#f0c8a0', '#6b4530'];
    for (let r = 0; r < 9; r++) {
      const y = 34 + r * 12, k = 0.38 + r * 0.065;
      b.fillStyle = shade('#151b33', 0.7 + r * 0.06); b.fillRect(0, y + 6, BW, 12);
      for (let x = (r & 1) * 4 - 2; x < BW; x += 8) {
        if (rnd() < 0.08) continue;
        const bob = (rnd() < 0.2 ? -1 : 0) - (up ? 3 : 0);
        const sc = shade(shirts[(rnd() * shirts.length) | 0], k), kc = shade(skins[(rnd() * skins.length) | 0], k);
        b.fillStyle = sc; b.fillRect(x, y + 5 + bob, 6, 8 - (up ? -3 : 0));
        b.fillStyle = kc; b.fillRect(x + 1, y + bob, 4, 5);
        if (up) { b.fillStyle = kc; b.fillRect(x - 1, y + bob - 3, 1, 6); b.fillRect(x + 6, y + bob - 3, 1, 6); b.fillStyle = sc; b.fillRect(x - 1, y + bob + 3, 1, 3); b.fillRect(x + 6, y + bob + 3, 1, 3); }
        if (rnd() < 0.5) { b.fillStyle = shade('#1a1210', k + 0.3); b.fillRect(x + 1, y + bob, 4, 2); }
      }
    }
    // 灯架
    b.fillStyle = '#10152a'; b.fillRect(0, 0, BW, 26);
    b.fillStyle = '#1c2444'; b.fillRect(0, 22, BW, 4);
    for (let x = 30; x < BW; x += 110) {
      b.fillStyle = '#2a3460'; b.fillRect(x, 6, 50, 12);
      for (let i = 0; i < 4; i++) { b.fillStyle = '#fff6c8'; b.fillRect(x + 4 + i * 12, 9, 8, 6); b.fillStyle = '#ffd866'; b.fillRect(x + 4 + i * 12, 14, 8, 1); }
      for (let yy = 19; yy < 40; yy++) for (let xx = x - 4; xx < x + 54; xx++) if (BAYER[(xx & 3) + (yy & 3) * 4] < (40 - yy) * 0.35) { b.fillStyle = 'rgba(255,240,180,0.10)'; b.fillRect(xx, yy, 1, 1); }
    }
    if (!activeTheme && PH.COURTS?.beam) {
      // 冷色上看台、包厢分层和场边反射。欢呼帧沿用完全相同的灯位。
      b.fillStyle = 'rgba(11,16,49,.62)'; b.fillRect(0,26,BW,58);
      b.fillStyle = 'rgba(13,24,53,.32)'; b.fillRect(0,84,BW,58);
      b.fillStyle = '#0d1129'; b.fillRect(0,76,BW,10);
      b.fillStyle = '#283774'; b.fillRect(0,77,BW,5);
      for (let i = 0; i < BW; i += 44) {
        b.fillStyle = i%88 ? '#7acaff' : '#6a86f2'; b.fillRect(i,79,37,1);
        b.fillStyle = '#101736'; b.fillRect(i+39,77,4,6);
      }
      for (let x = 55; x < BW; x += 110) {
        PH.COURTS.halo(b, x, 17, 56, 30, 'rgba(80,148,255,.095)');
        PH.COURTS.beam(b, x, 18, 106, 43, x%220===55 ? 39 : -39, 'rgba(121,180,255,.067)');
        b.fillStyle = '#f3fcff';
        for (let k = 0; k < 4; k++) b.fillRect(x-21+k*12,10,8,4);
      }
      for (let i = 0; i < 112; i++) {
        const x = Math.floor(rnd()*BW), y = 32 + Math.floor(rnd()*41);
        b.fillStyle = i%3 ? '#88b7f6' : '#fdf5cc'; b.fillRect(x,y,1+(i%2),1);
      }
    }
    if (!activeTheme) {
      // 双层环屏和下看台包厢。近镜只露出场边时仍能认出主场配色。
      b.fillStyle='#090e22'; b.fillRect(0,71,BW,17);
      b.fillStyle='#ffc05d'; b.fillRect(0,71,BW,1); b.fillRect(0,87,BW,1);
      b.font="12px 'Fusion Pixel 12px Proportional SC', monospace"; b.textBaseline='top';
      for (let x=0;x<BW;x+=160) {
        b.fillStyle='#ce923e'; b.fillRect(x+2,76,28,2); b.fillRect(x+130,80,27,2);
        b.fillStyle='#ffe1a1'; b.fillText('PIXEL HOOPS',x+39,73);
      }
      for (let x=5;x<BW;x+=39) {
        b.fillStyle='#142148'; b.fillRect(x,131,35,10);
        b.fillStyle='#4779b6'; b.fillRect(x,131,35,2);
        b.fillStyle='#a0dfff'; b.fillRect(x+4,135,4,1);
      }
    }
    // LED 广告牌
    b.fillStyle = '#0a0d1c'; b.fillRect(0, 142, BW, 28);
    b.fillStyle = '#12183a'; b.fillRect(0, 146, BW, 20);
    b.fillStyle = '#2b3a80'; b.fillRect(0, 145, BW, 1); b.fillRect(0, 166, BW, 1);
    b.font = "12px 'Fusion Pixel 12px Proportional SC', monospace"; b.textBaseline = 'top';
    const cols = ['#ffd24a', '#5ee0ff', '#ff6b6b', '#7dff8a'];
    let x = startX, i = 0;
    while (x < BW) { b.fillStyle = cols[i % 4]; const w = words[i % words.length]; b.fillText(w, x, 150); x += Math.ceil(b.measureText(w).width) + 34; i++; }
  }

  // ---------- 地板 ----------
  function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = (n + (n << 3)) | 0; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return n >>> 0; }
  function courtShake(c, F, time, project, gain = 1) {
    const q = F.contactKick;
    if (q && q.t < q.T) {
      const here = project(q.x, q.y, q.z);
      if (here.d > 1 && here.x >= -30 && here.x <= W + 30 && here.y >= -30 && here.y <= H + 30) {
        const ease = u => u * u * (3 - 2 * u), u = q.t / q.T;
        const k = q.px * (u < 0.4 ? 1 - 1.23 * ease(u / 0.4) : -0.23 * (1 - ease((u - 0.4) / 0.6)));
        const away = q.ground ? here : project(q.x + q.dx * 0.6, q.y + q.dy * 0.6, q.z);
        const x = away.x - here.x, y = away.y - here.y, len = Math.hypot(x, y);
        // 只动球场图层；接触沿撞开的方向，触地向下，全程回到原机位。
        c.setTransform(1, 0, 0, 1, len > 0.01 ? Math.round(k * x / len) : 0, len > 0.01 ? Math.round(k * y / len) : Math.round(k));
        return;
      }
    }
    const strength = F.shake * gain;
    if (strength > .3) {
      const h = hash((time * 60) | 0);
      c.setTransform(1, 0, 0, 1, Math.round(((h & 255) / 255 - 0.5) * strength), Math.round((((h >>> 8) & 255) / 255 - 0.5) * strength));
    }
  }
  // xy 把比赛坐标转到当前转播或 2K 机位的坐标；叠加只对本次绘制有效，不写基础跟随器。
  function actionCamera(G, xy, hud, visualLead = 0) {
    const hits = G.fx?.actionZoom, tune = PH.TUNE, spec = PH.CAM_IMPACT;
    if (!hits?.length || !spec || G.mode === 'demo' || G.replay || G.intro || G.cutin || PH.tapeView?.open || G.hero?.winCue ||
        (G.phase !== 'live' && G.phase !== 'dead') || PH.game.rimSlowActive(G)) return false;
    const prefix = PH.game.cameraPrefix(PH.game.cameraMode(G.mode));
    if (!tune.get(prefix + 'camImpactOn') || (prefix === 'l1_' && (G.cz || G.vopt?.close === false || !tune.get('l1_camCloseOn')))) return false;
    if (tune.get(prefix + 'camDollyOn')) return actionDolly(G, hits, prefix, xy, hud, visualLead);
    // 触点缩放仅改焦距与主点；不与机位推进叠加。
    const onScreen = p => p.d > 1 && p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H;
    let x = 0, y = 0, sum = 0, peak = 0;
    const actors = [];
    for (const q of hits) {
      const u = (q.t + visualLead) / spec.duration(prefix,q.kind,false);
      if (!(u > 0 && u < 1)) continue;
      const t = u < 0.24 ? u / 0.24 : (1 - u) / 0.76;
      const w = tune.get(prefix + 'camImpact' + q.kind) * 0.01 * t * t * (3 - 2 * t);
      if (!(w > 0)) continue;
      const [cx, cy] = xy ? xy(q.x, q.y) : [q.x, q.y];
      const target = proj(cx, cy, q.z);
      if (!onScreen(target)) continue;
      x += target.x * w; y += target.y * w; sum += w; peak = Math.max(peak, w);
      actors.push(q.id);
    }
    if (!sum) return false;
    x /= sum; y /= sum;
    const unit = Math.min(W, H);
    let k = peak;   // 连续事件只用当前最大的放大比例，不相乘。
    const limit = (away, room) => { if (away > 0) k = Math.min(k, Math.max(0, room) / away); };
    function keep(px, py, pz, radius, margin, required = false) {
      const [cx, cy] = xy ? xy(px, py) : [px, py], p = proj(cx, cy, pz);
      if (!onScreen(p)) { if (required) k = 0; return; }
      const r = radius * p.s;
      limit(x - p.x + r, p.x - r - margin); limit(p.x + r - x, W - margin - p.x - r);
      limit(y - p.y + r, p.y - r - margin); limit(p.y + r - y, H - margin - p.y - r);
    }
    const b = G.ball;
    keep(b.x, b.y, b.z, BALL_R, unit * 0.025, !b.dead);
    for (const p of G.players) if (!p.off && (p.ring || actors.includes(p.id))) {
      keep(p.x, p.y, p.z, 0, unit * 0.01); keep(p.x, p.y, p.z + p.h, 0.1, unit * 0.01);
    }
    if (!(k > 0)) return false;
    cam.ox += (W / 2 + cam.ox + offsetX3 - x) * k;
    cam.oy += (H / 2 + cam.oy + offsetY3 - y) * k;
    cam.F *= 1 + k;
    return true;
  }

  function actionDolly(G, hits, prefix, xy, hud, visualLead) {
    const T = PH.TUNE, spec = PH.CAM_IMPACT, pace = spec.multiplier(prefix,true);
    const halfCourt = G.mode === 't3';
    const bx = cam.x, by = cam.y, bz = cam.z, unit = Math.min(W,H), actors = [], hoops = new Set();
    const screen = p => p.d > 1 && p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H;
    const ease = u => { u = Math.max(0, Math.min(1,u)); return u * u * (3 - 2 * u); };
    const nearTop = p => p.d > 1 && p.x >= 0 && p.x <= W && p.y < 0 && p.y >= -H*.18;
    let dx = 0, dy = 0, dz = 0, sum = 0, max = 0, lifting = false;
    for (const q of hits) {
      const s = spec.dolly[q.kind], meters = T.get(prefix + 'camDolly' + q.kind);
      if (!s || !(meters > 0)) continue;
      // 一传快攻后从当前行程平滑退回，不追出球。老录像/旧主机没有上身焦点时沿用接球点。
      const age = q.t + visualLead, t = Math.min(age, q.releaseAt ?? age) / pace;
      const up = t < s.push ? ease(t / s.push) : 1 - ease((t - s.push - s.hold) / s.back);
      let w = up * (q.releaseAt == null ? 1 : 1 - ease((age - q.releaseAt) / 0.12));
      if (prefix === 't3_' && cam.F > 400 * CLOSE3_LENS && q.kind === 'Steal') {
        // 贴边抢断时，球会随运球动作反复越过推镜的安全边界。先按剩余空间渐退。
        const b = G.ball, p = proj(b.x, b.y, b.z);
        const room = Math.min(p.x, W - p.x) - BALL_R * p.s;
        w *= ease((room / unit - .04) / .16);
      }
      if (!(w > 0)) continue;
      const x = q.ax ?? q.x, y = q.ay ?? q.y, z = q.az ?? q.z, [cx,cy] = xy ? xy(x,y) : [x,y];
      const target = proj(cx,cy,z), soloRim = prefix === 'l1_' && q.kind !== 'Steal';
      const above = hud && target.x >= hud.x0 && target.x <= hud.x1 ? hud.y1 : 0;
      if (halfCourt ? target.d <= 1 : !screen(target) && !(soloRim && nearTop(target))) continue;
      let ex = cx - bx, ey = cy - by, ez = z - bz;
      // 旧档 0–6 米的近景手感不变。超过 6 米后连续放开比例限制，实际可用空间由下方构图判定。
      const len = Math.hypot(ex,ey,ez), old = Math.min(6,len*(halfCourt ? .55 : s.near));
      const extension = Math.max(0,Math.min(meters,spec.maxTravel)-6)/(spec.maxTravel-6);
      const rail = Math.min(meters,old + (spec.maxTravel-old)*extension,Math.max(old,len-1)), d = w*rail;
      if (!(d > 0)) continue;
      if (soloRim) {
        // 近身单挑让同一段推轨稍微升高，给手和球留白；不动焦距和俯角。
        const gap = Math.max(0, above + unit*.085 + BALL_R*target.s - target.y);
        if (gap > 0) {
          const lift = Math.min(len*.8, gap/target.s*(len/rail-1));
          ex += cam.sa*cam.uy*lift; ey += cam.ca*cam.uy*lift; ez += cam.uz*lift; lifting = true;
        }
      }
      const weight = d / Math.hypot(ex,ey,ez);
      // 同时触发时方向平滑混合，位移最多取一份最大行程。
      dx += ex*weight; dy += ey*weight; dz += ez*weight; sum += d; max = Math.max(max,d);
      actors.push(q.id);
      if (q.kind !== 'Steal' && Math.abs(Math.abs(q.y) - HOOP.y) < 4) hoops.add(q.y < 0 ? -HOOP.y : HOOP.y);
    }
    if (!sum) return false;
    const scale = max / sum; dx *= scale; dy *= scale; dz *= scale;
    const guards = [], b = G.ball;
    function keep(x,y,z,r,pad,required,controlled) {
      const [cx,cy] = xy ? xy(x,y) : [x,y], p = proj(cx,cy,z);
      // 主控有时远离触点。保护原本入画的身体，不让画外的脚抢走球的构图。
      if (controlled && halfCourt && !screen(p)) return true;
      if (halfCourt ? p.d <= 1 : !screen(p) && !(lifting && nearTop(p))) return !required;
      const rad = r*p.s, underHud = hud && p.x+rad >= hud.x0 && p.x-rad <= hud.x1;
      guards.push({cx,cy,z,r,pad, left:Math.min(pad,p.x-rad), right:Math.min(pad,W-p.x-rad),
        top:Math.min(pad,p.y-rad), bottom:Math.min(pad,H-p.y-rad),
        hudTop:hud && (underHud ? Math.min(hud.y1+3,p.y-rad) : hud.y1+3)});
      return true;
    }
    if (!keep(b.x,b.y,b.z,BALL_R,unit*.04,!b.dead)) return false;
    for (const p of G.players) if (!p.off && (p.ring || actors.includes(p.id))) {
      keep(p.x,p.y,p.z,0,3,false,p.ring); keep(p.x,p.y,p.z+p.h,.1,4,false,p.ring);
      if (hits.some(q => q.kind === 'Steal' && q.id === p.id) && b.state === 'held' && b.holder === p.id) {
        const v = Math.hypot(p.vx,p.vy);
        if (v > 1) keep(p.x+1.4*p.vx/v,p.y+1.4*p.vy/v,p.z+p.h*.55,0,8);
      }
    }
    for (const hy of hoops) keep(HOOP.x,hy,HOOP.z,.23,2);
    function place(k) { cam.x = bx + dx*k; cam.y = by + dy*k; cam.z = bz + dz*k; }
    function fits(k) {
      place(k);
      if (halfCourt) {
        // 半场机位正对底线。沿相机的右、上轴平移不改变景深，每个保护点都给出一个可行区间。
        // 先让球、动作人和篮筐一起入画，空间不足才缩短推进。横移和升降也计入最大行程。
        // 球原本在画外时，边界跟着本次试走的行程收紧。k=0 必须能留在原机位。
        const recover = Math.min(1,1.5*k)*ease(max/2), margin = (start, goal) => start + (goal-start)*recover;
        let left = -Infinity, right = Infinity, low = -Infinity, high = Infinity;
        for (const g of guards) {
          const p = proj(g.cx,g.cy,g.z);
          if (p.d <= 1) return false;
          left = Math.max(left,(p.x-W+margin(g.right,g.pad))/p.s + g.r);
          right = Math.min(right,(p.x-margin(g.left,g.pad))/p.s - g.r);
        }
        if (left > right) return false;
        cam.x += clampR(0,left,right);
        for (const g of guards) {
          const p = proj(g.cx,g.cy,g.z), r = g.r*p.s;
          let top = margin(g.top,g.pad);
          if (hud && p.x+r >= hud.x0 && p.x-r <= hud.x1) top = Math.max(top,margin(g.hudTop,hud.y1+3));
          low = Math.max(low,(top-p.y)/p.s + g.r);
          high = Math.min(high,(H-margin(g.bottom,g.pad)-p.y)/p.s - g.r);
        }
        if (low > high) return false;
        const lift = clampR(0,low,high);
        cam.y += cam.uy*lift; cam.z += cam.uz*lift;
        return cam.z >= Math.min(1,bz) && Math.hypot(cam.x-bx,cam.y-by,cam.z-bz) <= max + 1e-6;
      }
      return cam.z >= Math.min(1,bz) && guards.every(g => {
        const p = proj(g.cx,g.cy,g.z), r = g.r*p.s, e = .001;
        return p.d > 1 && p.x-r >= g.left-e && W-p.x-r >= g.right-e && p.y-r >= g.top-e && H-p.y-r >= g.bottom-e &&
          (!hud || p.x+r < hud.x0 || p.x-r > hud.x1 || p.y-r >= g.hudTop-e);
      });
    }
    let lo = 0, hi = 1;
    if (fits(1)) {
      if (!halfCourt || Math.hypot(cam.x-bx,cam.y-by,cam.z-bz) >= max-1e-6) return true;
      // 构图调整抵消了部分升降时，补足剩余行程。前向分量达到 max 即为上界。
      lo = 1; hi = max / (dy*cam.fy + dz*cam.fz);
    }
    for (let i=0; i<12; i++) { const mid = (lo+hi)/2; if (fits(mid)) lo=mid; else hi=mid; }
    if (halfCourt && lo > 0) fits(lo); else place(lo);
    return lo > 0;
  }

  const floorLight = new Float64Array(12);
  function onArc(ds, y, r, lw, ld) {
    const d = Math.sqrt(ds);
    return Math.abs(d - r) < lw + ld * (d > 0.01 ? y / d : 0);
  }
  function drawFloor() {
    // 地板只由机位和配色决定；机位完全一样时直接复用上一次的像素。
    const mir = PH.game?.G?.mode === 't5';
    const view = [cam.x, cam.y, cam.z, cam.F, cam.ox, cam.oy, cam.fy, cam.fz, cam.uy, cam.uz, cam.ca, cam.sa, offsetX3, offsetY3, mir];
    if (floorView && view.every((v, i) => v === floorView[i])) return floorFirst;
    floorView = view;
    fbuf.fill(0);
    const cy = H / 2 + cam.oy + offsetY3, dz = -cam.z, ca = cam.ca, sa = cam.sa, yawed = sa !== 0;
    for (let sy = 0; sy <= H; sy++) {
      const t = (cy - (sy + 0.5)) / cam.F;
      const den = t * cam.fy - cam.uy;
      const dy = (dz * (cam.uz - t * cam.fz)) / den;
      if (!(dy > 0) || dy > 60) { rowY[sy] = 1e9; rowS[sy] = 0; continue; }
      rowY[sy] = cam.y + dy;
      rowS[sy] = cam.F / (dy * cam.fy + dz * cam.fz);
    }
    let firstRow = H;
    // 5V5 的 2K 镜头：全场 = 半场镜像（|y|），只在 t5 模式下生效
    for (let sy = 0; sy < H; sy++) {
      const wf = rowY[sy], wc = mir && wf < 0 && wf > -1e8 ? -wf : wf;
      if (wf > 1e8 || (!yawed && wc > 17.4)) continue;
      const inv = 1 / rowS[sy], f = wf - cam.y, l0 = (0.5 - W / 2 - cam.ox - offsetX3) * inv;
      // 侧机位：屏幕正中那一列碰到底线外墙的行以下，墙外画成暗色挡板，以上留给看台背景
      if (yawed ? cam.y + f * ca - (l0 + W / 2 * inv) * sa <= 17.4 : true) { if (sy < firstRow) firstRow = sy; }
      const prev = sy > 0 && rowY[sy - 1] < 1e8 ? (mir && rowY[sy - 1] < 0 ? -rowY[sy - 1] : rowY[sy - 1]) : wc + inv * 3;
      const lwR = 0.6 * inv, lwyR = 0.6 * Math.abs(prev - wc);
      const lw = Math.max(0.05, yawed ? lwR * Math.abs(ca) + lwyR * Math.abs(sa) : lwR);
      const lwy = Math.max(0.05, yawed ? lwyR * Math.abs(ca) + lwR * Math.abs(sa) : lwyR);
      // 先用距离平方排除远离圆弧的像素；只有靠近线条才算根号和实际线宽。
      const ld = lwy - lw, band = lw + Math.abs(ld);
      const low3 = Math.max(0, 6.75 - band) ** 2, high3 = (6.75 + band) ** 2;
      const low1 = Math.max(0, 1.25 - band) ** 2, high1 = (1.25 + band) ** 2;
      const low2 = Math.max(0, 1.8 - band) ** 2, high2 = (1.8 + band) ** 2;
      let wx = cam.x + l0 * ca + f * sa, wr = cam.y - l0 * sa + f * ca;
      const stx = inv * ca, sty = -inv * sa, wall = sy >= firstRow;
      const row = sy * W, by = (sy & 3) * 4;
      // 正面机位整行在同一个深度；预先算出四个抖动位置的亮度分界。
      if (!yawed) {
        const dy = (mir && wr < 0 ? -wr : wr) - 9;
        for (let i = 0; i < 4; i++) {
          const d = BAYER[by + i] / 16 - 0.35, c = i * 3;
          for (let j = 0; j < 3; j++) floorLight[c + j] = ((j + 1 - d) / LIGHT) ** 2 - dy * dy;
        }
      }
      for (let sx = 0; sx < W; sx++, wx += stx, wr += sty) {
        const wy = mir && wr < 0 ? -wr : wr;
        if (wy > 17.4) { if (wall) fbuf[row + sx] = WALL; continue; }
        const dyr = wy - HOOP.y, dyf = wy - 8.2;
        const yIn = wy > -lwy && wy < 14 + lwy;
        const yEdge = wy < lwy || wy > 14 - lwy;
        const ax = wx < 0 ? -wx : wx;
        let col;
        const motif = finish && ax<=7.5 && wy>=stencilStart && wy<16.9 ? stencil[((wy*16|0)<<8)+(wx*16+128|0)] : 0;
        if (!yIn || ax > 7.5 + lw) {
          const band = lightScene ? PH.courtLights.sample(sceneMap,wx,wy) : 0;
          const apron = band ? apronTints[band] : APR;
          col = motif ? pigment[motif-1][band+1] : wy > 16.6 ? OUT : apron[(Math.floor(wx / 1.5) + Math.floor(wy / 1.5)) & 1];
          fbuf[row + sx] = col; continue;
        }
        // 光照层级（抖动）；侧机位的深度随横坐标变化，仍逐像素计算。
        const x2 = wx * wx, lx = x2 * 0.6;
        let lv;
        if (!yawed) {
          const c = (sx & 3) * 3;
          lv = lx < floorLight[c + 1] ? +(lx >= floorLight[c]) : 2 + (lx >= floorLight[c + 2]);
        } else {
          lv = (Math.sqrt(lx + (wy - 9) * (wy - 9)) * LIGHT + BAYER[(sx & 3) + by] / 16 - 0.35) | 0;
          if (lv < 0) lv = 0; else if (lv > 3) lv = 3;
        }
        const lineLevel = lv;
        if (lightScene) lv += PH.courtLights.sample(sceneMap,wx,wy);
        let line = false;
        if (yEdge || ax > 7.5 - lw) line = true;
        else {
          const dr = x2 + dyr * dyr, arc3 = wy < 11.01;
          const in3 = arc3 ? dr < 6.75 * 6.75 : ax < 6.6;
          if (arc3 ? dr >= low3 && dr <= high3 && onArc(dr, Math.abs(dyr), 6.75, lw, ld) : Math.abs(ax - 6.6) < lw) line = true;
          else if ((Math.abs(ax - 2.45) < lw && wy > 8.2) || (Math.abs(dyf) < lwy && ax < 2.45)) line = true;
          else if (wy < HOOP.y && dr >= low1 && dr <= high1 && onArc(dr, Math.abs(dyr), 1.25, lw, ld)) line = true;
          else {
            const d2 = x2 + dyf * dyf, d3 = x2 + wy * wy;
            if (wy < 8.2 && d2 >= low2 && d2 <= high2 && onArc(d2, Math.abs(dyf), 1.8, lw, ld)) line = true;
            else if (d3 >= low2 && d3 <= high2 && onArc(d3, wy, 1.8, lw, ld)) line = true;
            else if (ax < 2.45 && wy > 8.2) col = ((Math.floor(wx / 0.28) & 1) ? PAINT : PAINT2)[lv];
            else if (d3 < 1.8 * 1.8) col = PAINT2[lv];
            else if (FLOOR === 2) col = (in3 ? WOODI : WOOD)[lv][PH.COURTS.artCell(wx, wy)];
            else if (FLOOR === 1) col = (in3 ? WOODI : WOOD)[lv][hash(Math.floor(wx / 0.4) * 31 + Math.floor(wy / 0.4) * 57) % 5];
            else {
              const pl = Math.floor(wx / 0.28);
              const seg = Math.floor((wy + (pl & 3) * 0.9) / 3.2);
              col = (in3 ? WOODI : WOOD)[lv][hash(pl * 31 + seg) % 5];
            }
          }
        }
        fbuf[row + sx] = line ? LINE[lineLevel] : motif ? pigment[motif-1][lightScene ? lv : lineLevel] : col;
      }
    }
    fctx.putImageData(fimg, 0, 0);
    floorFirst = firstRow;
    return firstRow;
  }

  // ---------- 像素图元 ----------
  function brush(c, x0, y0, x1, y1, w, dark, light, top = -Infinity, rounded = false, endWidth, accent, bottom = Infinity) {
    w = Math.max(1, Math.round(w));
    endWidth = endWidth == null ? w : Math.max(1, Math.round(endWidth));
    const dx = x1 - x0, dy = y1 - y0, n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)))), h = w / 2;
    const paint = (col, size, startAt = 0, stopAt = n) => {
      c.fillStyle = col;
      for (let i = startAt; i <= stopAt; i++) {
        const t = i / n, taper = endWidth === w ? 0 : Math.round((endWidth - w) * t), width = Math.max(1, size + taper);
        // 手腕与脚踝的笔刷沿两个轴一起收窄。转到侧面时小腿不会穿出鞋底。
        const corner = rounded ? Math.floor(width * 0.17) : 0;
        const x = Math.round(x0 + dx * t - h - taper / 2), y = Math.round(y0 + dy * t - h - taper / 2), start = Math.max(y, top);
        const end = Math.min(bottom, y + width);
        if (start < end) {
          c.fillRect(x + corner, start, Math.max(1, width - 2 * corner), end - start);
          const middle = Math.max(start, y + corner), last = Math.min(bottom, y + width - corner);
          if (corner && middle < last) c.fillRect(x, middle, width, last - middle);
        }
      }
    };
    paint(dark, w);
    if (light) paint(light, w >= 3 ? w - 1 : w);
    // 复用原线段的整数采样，护具只换颜色，不加宽手臂或改变触球遮挡。
    if (accent && n > 2 && w >= 3) {
      const lo = Math.round(n * accent[0]), hi = Math.round(n * accent[1]);
      paint(accent[2], w, lo, hi);
      paint(accent[3], w-1, lo, hi);
    }
  }
  function ellipse(c, cx, cy, rx, ry, col) {
    c.fillStyle = col; cx = Math.round(cx); cy = Math.round(cy);
    ry = Math.max(1, Math.round(ry));
    for (let dy = -ry; dy <= ry; dy++) {
      const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry + 0.5))));
      if (w > 0) c.fillRect(cx - w, cy + dy, w * 2, 1);
    }
  }
  // V3.9s 光标名字：1V1 电脑方也画（训练假人 / 观战回放不画）
  const curOn = (p, G) => !p.dummy && !p.off && !!p.arch && !(G.replay && G.replay.view) && G.players.length <= 2;
  // 名字颜色跟光标一致；太暗的队色往白提亮，保证在地板上看得清
  function curCol(c) { const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!m) return '#ffffff'; const v = parseInt(m[1], 16), r = v >> 16, g = (v >> 8) & 255, b = v & 255, L = 0.3 * r + 0.59 * g + 0.11 * b; if (L >= 110) return c; const k = (110 - L) / (255 - L); return 'rgb(' + [r, g, b].map((x) => Math.round(x + (255 - x) * k)).join(',') + ')'; }
  // 脚下名字字号（像素字只在原生字号清晰：12 / 10 / 8），球员类型图标跟字一样高
  const NAME = { px: 10 };
  const nameIcon = () => NAME.px + 1;
  function nameBounds(c, a, cx, y, compact) {
    c.font = NAME.px + "px 'Fusion Pixel " + NAME.px + "px Proportional SC', 'Fusion Pixel 12px Proportional SC', monospace";
    const ic = nameIcon(), tw = Math.ceil(c.measureText(a.name).width), w = tw + 3 + ic;
    const x0 = Math.round(Math.max(2, Math.min(W - w - 2, cx - w / 2))), yy = Math.round(y), y0 = yy - (compact ? 2 : 1);
    return { x0, x1: x0 + w, y0, y1: y0 + ic, yy, ic };
  }
  function curName(c, a, cx, y, col, compact = false) {
    const t = a.name, pt = PH.PT.of(a), box = nameBounds(c, a, cx, y, compact), { x0, yy } = box;
    c.textBaseline = 'top';
    c.fillStyle = '#15101f'; for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) c.fillText(t, x0 + dx, yy + dy);
    c.fillStyle = curCol(col); c.fillText(t, x0, yy);
    PH.PT.draw(c, pt.id, box.x1 - box.ic, box.y0, box.ic);
    return box;
  }
  function ring(c, cx, cy, rx, ry, col) {
    c.fillStyle = col; cx = Math.round(cx); cy = Math.round(cy);
    const n = Math.max(12, Math.round(rx * 5));
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; c.fillRect(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), 1, 1); }
  }

  // ---------- V3.9m 步态 / 运球 / 呼吸（1V1、5V5 共用；game.js 的 updatePlayer / poseTarget / 球位挂钩调用） ----------
  // 速度按该球员自己的极速归一（kW≈0.35 走、≈0.9 慢跑、≥1.15 冲刺），步频、步幅、前倾、起伏、摆臂都随 kW 连续变化
  const GT = (function () {
    const tune = (k, d) => PH.game && PH.game.K ? PH.game.K[k] : d;
    const height = (pl) => pl.col && pl.col.body ? pl.col.body.height * pl.h / pl.col.body.baseHeight : pl.h || 1.95;
    const cl = (v, a, b) => (v < a ? a : v > b ? b : v), ss = (a, b, v) => { const t = cl((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const vref = (pl) => 4.2 + 1.7 * ((pl.r && pl.r.spd) != null ? pl.r.spd : 0.5);
    const kW = (pl) => cl((pl.speed || 0) / vref(pl), 0, 1.35);
    // 冲刺权重：速度够快，或按着冲刺键且确实在跑（持球/疲劳降速时也算）
    const spW = (pl) => { const k = kW(pl); return Math.max(ss(0.98, 1.22, k), (pl.sprW || 0) * ss(0.55, 0.85, k)); };
    const tier = (pl) => height(pl) < tune('drTierS', 1.91) ? 'S' : height(pl) >= tune('drTierT', 2.06) ? 'T' : 'M';
    const drTune = (pl, key, defaults) => { const t = tier(pl); return tune(key + t, defaults['SMT'.indexOf(t)]); };
    const sprintDribble = (pl) => pl.anim === 'run' && pl.hasBall && !pl.post;
    const fat = (pl) => cl((40 - (pl.stam == null ? 100 : pl.stam)) / 40, 0, 1);
    // 每帧：冲刺标记平滑、运动负荷（冲刺后累积，停下来慢慢恢复）、呼吸相位按频率积分（换频率不跳）
    function tick(pl, dt, sprint) {
      if (!(dt > 0)) return;
      pl.spr = !!sprint; const s0 = pl.sprW || 0; pl.sprW = s0 + ((sprint ? 1 : 0) - s0) * Math.min(1, dt * (sprint ? 6 : 3));
      const k = kW(pl); let e = pl.exr || 0;
      if (sprint) e += dt * 0.45; else if (k > 0.5) e += dt * (k - 0.5) * 0.06 - dt * 0.05; else e -= dt * (k < 0.15 ? 0.16 : 0.09);
      pl.exr = cl(e, 0, 1);
      pl.brPh = ((pl.brPh || 0) + dt * brRate(pl)) % (Math.PI * 200);
    }
    const brRate = (pl) => 2.4 + 4.6 * (pl.exr || 0) + 5 * fat(pl);
    const brAmp = (pl) => 0.03 + 0.07 * (pl.exr || 0) + 0.05 * fat(pl);
    const brS = (pl) => Math.sin(pl.brPh || 0);
    const br = (pl) => brS(pl) * brAmp(pl);
    // runPh 一周两次落脚；低速放慢，高个球员用更长的步幅，不由运球频率反推步频
    function cad(pl) {
      const v = pl.speed || 0, lo = tune('gaHzMin', 0.45), hi = Math.max(lo, tune('gaHzMax', 2.8));
      return v < 0.05 ? 0 : Math.PI * (lo + (hi - lo) * Math.pow(cl(v / 7.2, 0, 1), 1.4)) * Math.min(1, v / 0.7) * Math.pow(1.95 / height(pl), tune('gaHeight', 0.8));
    }
    // 普通运球按身高缩放；持球冲刺按整档拍球/步数锁定落脚节拍
    function drib(pl) {
      const s = spW(pl), scale = Math.pow(2 / height(pl), tune('drHeight', 1.8)), base = (5.4 + 0.35 * (pl.speed || 0)) * scale;
      if (s < 0.02 || !(pl.speed > 0.9)) return base;
      if (sprintDribble(pl)) {
        const ratio = drTune(pl, 'drStep', [1, 0.5, 0.5]), rate = cad(pl) * ratio;
        let d = (pl.runPh || 0) * ratio - (pl.drib || 0);
        d -= Math.round(d / Math.PI) * Math.PI;
        return base * (1 - s) + s * Math.max(0, rate + 5 * d);
      }
      let d = ((pl.runPh || 0) * scale - Math.PI / 2) - (pl.drib || 0); d = d - Math.round(d / Math.PI) * Math.PI;
      return base + (cad(pl) * scale - base) * s + 5 * s * d;
    }
    // 常规跟防和无球侧跑。根据本帧实际速度选领步脚，不改防守意图、运动速度或持球步频。
    // 与按住防守的深蹲分开：这里还需要处理普通跑转身、扑近、倒退和松杆收步。
    function trackSteps(pl, dt) {
      const game = G0(), def = pl.anim === 'def', run = pl.anim === 'run';
      let c = pl.trackStep;
      if (game.phase !== 'live' || game.intro || pl.hasBall || pl.action || pl.stance || pl.stun ||
          pl.z > 0.01 || (!def && !run && pl.anim !== 'idle') || pl.catchIn > game.time ||
          pl.stealFoot || pl.alleyGather || pl.pose?.passHands || game.ball?.state === 'loose') {
        pl.trackStep = null; return;
      }
      if (!(dt > 0)) return;
      const fx = Math.cos(pl.face), fy = Math.sin(pl.face);
      const x = pl.vx * fy - pl.vy * fx, y = pl.vx * fx + pl.vy * fy, speed = Math.hypot(x, y);
      const sideRun = 1 - ss(0.42, 0.90, y / (speed || 1));
      const want = def ? 1 : run ? sideRun : 0;
      if (!c) {
        if (speed < 0.16 || !want) return;
        // 从静止开始侧跑时直接选对支撑腿，避免先混入半拍朝前跑的抬膝。
        c = pl.trackStep = { ph: x < 0 ? 0.5 : 0, x: 0, y: 0, peak: 0, mix: run && speed < 1.9 ? want : 0 };
      }
      const ease = 1 - Math.exp(-20 * dt), hh = 1 + (height(pl) / 1.95 - 1) * 1.55;
      c.x += (x - c.x) * ease; c.y += (y - c.y) * ease;
      const v = Math.hypot(c.x, c.y);
      c.peak = Math.max(speed, c.peak * Math.exp(-5 * dt));
      c.stop = ss(0.08, 1.1, c.peak - speed);
      c.mix += (Math.max(want * ss(0.05, 0.85, speed), c.stop * c.mix) - c.mix) * ease;
      if (c.mix < 0.003 && (!want || speed < 0.05)) { pl.trackStep = null; return; }
      // 每周期两次落脚。矮个多倒一步，后退与减速时缩短步幅，折返先减速再蹬出。
      const back = ss(0.1, 0.85, -c.y / (v || 1)), short = 1 - 0.18 * back - 0.24 * c.stop;
      const stride = hh * short * Math.max(0.1, tune('stSlideStride', 0.7));
      const hz = cl(v / stride, 1.25, Math.max(1.25, tune('stSlideHz', 2.6)) * (1 + 0.12 * back) / Math.sqrt(hh));
      c.ph = (c.ph + dt * hz) % 1;
      const scale = Math.min(stride, v / hz) / (v || 1);
      c.dx = c.x * scale; c.dy = c.y * scale; c.hh = hh;
      c.lift = hh * (0.084 + 0.024 * back) * ss(0, 1.1, v);
    }
    function trackPose(c, T) {
      const w = c.mix, hh = c.hh, side = c.dx / hh, forward = c.dy / hh;
      const sink = 0.19 * c.stop + 0.055 * Math.cos(4 * Math.PI * c.ph);
      T.footGlide = w;
      T.tilt += w * 0.15 * side;
      T.lean += w * (0.14 + 0.14 * forward - T.lean * 0.45 - 0.10 * c.stop);
      T.bob = (T.bob || 0) * (1 - w);
      for (const sign of [-1, 1]) {
        const s = sign > 0 ? 'R' : 'L', leg = sign > 0 ? 'r' : 'l';
        const f = slideFoot(c, sign > 0 ? c.ph : (c.ph + 0.5) % 1);
        // 领步开髋，跟步只收到肩宽附近。退步时脚尖略抬，脚跟先找地。
        T['foot' + s + 'X'] = sign * hh * (0.32 + 0.105 * Math.abs(side) + 0.045 * c.stop) + f[0];
        T['foot' + s + 'Y'] = f[1] + sign * 0.045 * hh * forward;
        T['foot' + s + 'Z'] = f[2];
        T['footToe' + s] = sign * 0.14 + 0.35 * side;
        T[leg + 'A'] += w * (0.54 + sink * 0.55 - T[leg + 'A']);
        T[leg + 'B'] += w * (1.04 + sink - T[leg + 'B']);
        T[leg + 'S'] += w * (0.4 - T[leg + 'S']);
      }
    }
    // 螃蟹步与背打碎步：共用循环动画（不在地面钉脚）。只记一个相位和平滑后的身体局部速度；
    // 两脚相差半个周期，一只脚抬起沿移动方向迈出时另一只脚贴地往后划，前后左右与斜向共用同一套循环
    function slide(pl, dt) {
      trackSteps(pl, dt);
      const guarding = pl.stance && pl.anim === 'def';
      const backing = pl.post && pl.anim === 'post' && pl.hasBall && !pl.gather;
      if ((!guarding && !backing) || pl.z > 0.01) { pl.slide = null; return; }
      if (!(dt > 0)) return;
      const fx = Math.cos(pl.face), fy = Math.sin(pl.face), Hh = 1 + (height(pl) / 1.95 - 1) * 1.55;
      const lx = (pl.vx || 0) * fy - (pl.vy || 0) * fx, ly = (pl.vx || 0) * fx + (pl.vy || 0) * fy;
      const c = pl.slide || (pl.slide = { ph: 0, vx: 0, vy: 0 }), k = 1 - Math.exp(-12 * dt);
      // 双脚都收稳再选领步脚。折返途中速度也会过零，但上一脚仍在外侧。
      if (guarding && Math.abs(lx) > 0.05 && Math.hypot(c.dx || 0, c.dy || 0) < 0.01 && (c.lift || 0) < 0.004) c.ph = lx < 0 ? 0.5 : 0;
      c.vx += (lx - c.vx) * k; c.vy += (ly - c.vy) * k;
      const v = Math.hypot(c.vx, c.vy), stride = Math.max(0.1, tune('stSlideStride', 0.7)) * Hh, hz = cl(v / stride, 1.2, Math.max(1.2, tune('stSlideHz', 2.6)));
      const D = Math.min(stride, v / hz) / (v || 1);
      c.ph = (c.ph + hz * dt) % 1;
      // 急停变向时步幅平滑地换向，脚不会一下子从身前闪到身后
      const tx = c.vx * D - (c.dx || 0), ty = c.vy * D - (c.dy || 0), r = Math.hypot(tx, ty), cap = 4 * Hh * dt, q = r > cap ? cap / r : 1;
      c.dx = (c.dx || 0) + tx * q; c.dy = (c.dy || 0) + ty * q; c.lift = 0.075 * Hh * Math.min(1, v / 1.2); c.hh = Hh;
    }
    // 一只脚在循环里的局部位置：前半周期抬脚迈出，后半周期落地往回划（相对身体）
    function slideFoot(c, u) {
      const swing = u < 0.5, w = swing ? u * 2 : (u - 0.5) * 2, e = w * w * (3 - 2 * w), m = swing ? e - 0.5 : 0.5 - w;
      return [c.dx * m / 2, c.dy * m / 2, swing ? Math.sin(Math.PI * w) * c.lift : 0];
    }
    // 跑动运球：球在最低点往身前推多少（米）
    function ballFwd(pl) { if (pl.post) return 0; const u = Math.abs(Math.sin(pl.drib || 0)), push = sprintDribble(pl) ? drTune(pl, 'drPush', [0.35, 0.45, 0.55]) : 0.3; return (0.08 * cl(kW(pl), 0, 1) + push * spW(pl)) * (1 - u); }
    // 跑步姿势：替换 poseTarget 里 an==='run' 那一段
    function run(pl, T) {
      const ph = pl.runPh || 0, s = Math.sin(ph), k = kW(pl), sp = spW(pl);
      const stride = cl((pl.speed || 0) / Math.max(0.1, cad(pl) / Math.PI) / (1.2 * height(pl) / 1.95), 0.7, 1.5);
      const amp = (0.14 + 0.62 * k + 0.3 * sp) * stride, ampF = Math.min(amp * (1 + 0.15 * sp), 1.05), ampB = Math.min(amp * (1 - 0.3 * sp), 0.72); // 前摆封顶（高抬腿靠屈膝），后蹬腿别拖成水平线
      const kb = 0.25 + 0.75 * k + 0.75 * sp, c1 = Math.cos(ph - 0.15), bump = (c) => Math.pow(Math.max(0, c), 1.2); // 屈膝只在摆动期（大腿往前摆过竖直时收脚跟），支撑腿基本伸直
      const arm = 0.14 + 0.58 * k + 0.6 * sp, armF = arm * (1 + 0.25 * sp), armB = arm * (1 - 0.1 * sp), el = 0.22 + 0.85 * k + 0.55 * sp;
      const sw = (v, f, b) => (v > 0 ? f * v : b * v);
      T.lean = 0.03 + 0.13 * k + 0.2 * sp; T.lA = sw(s, ampF, ampB); T.rA = sw(-s, ampF, ampB);
      T.lB = 0.12 + 0.12 * k + kb * bump(c1); T.rB = 0.12 + 0.12 * k + kb * bump(-c1);
      T.lS = T.rS = 0.05 + 0.02 * sp;
      T.aLp = sw(-s, armF, armB); T.aRp = sw(s, armF, armB); T.aLe = el; T.aRe = el; T.aLq = T.aRq = 0.12 + 0.06 * (1 - k);
      // 上下起伏：每步一次腾空（冲刺明显，走路几乎没有）
      T.bob = (0.006 + 0.022 * k + 0.085 * sp) * (0.5 - 0.5 * Math.cos(2 * ph + 0.4));
    }
    // 扛住碰撞的姿态叠在原步态上；接触方向决定缩肩方向，撞得越实越多屈膝、伸空闲手稳住。
    function brace(pl, T, a) {
      const b = pl.bodyBrace;
      if (!b || a && !['layup', 'dunk', 'move', 'block'].includes(a.type)) return;
      const u = (G0().time - b.at) / b.dur, w = ss(0, 0.24, u) * (1 - ss(0.28, 1, u));
      const angle = tune('bdBracePose', 0) * w, hit = angle * b.force;
      if (hit <= 0) return;
      const c = Math.cos(pl.face), s = Math.sin(pl.face), fwd = c * b.nx + s * b.ny, side = s * b.nx - c * b.ny;
      const ground = !a && pl.z <= 0.05, scale = ground ? 1 : a?.type === 'block' ? 0.3 : 0.48;
      T.lean += fwd * hit * 0.84 * scale;
      T.tilt += side * hit * scale;
      if (!ground) return;
      const sink = hit * (0.52 + 0.8 * ss(0.28, 0.75, b.force));
      // 轻微压膝时同时调整大腿角度，不突然把脚抬起来。防守滑步保留脚的落点。
      T.lA += sink * 0.46; T.rA += sink * 0.46;
      T.lB += sink; T.rB += sink;
      if (T.crab) T.bob -= 0.08 * sink;
      if (pl.gather || T.passHands) return;
      const arm = pl.hasBall ? (pl.handX > 0 ? 'aL' : 'aR') : side < 0 ? 'aL' : 'aR';
      const reach = angle * ss(0.36, 0.85, b.force);
      T[arm + 'p'] += reach * 0.5; T[arm + 'q'] += reach * 0.65; T[arm + 'e'] += reach * 0.5;
    }
    // poseTarget 末尾：运球手形、冲刺重心与呼吸叠加
    function post(pl, T, an, a) {
      T.crab = an === 'steal' ? T.crab || 0 : pl.slide && an === 'def' ? 1 : 0;
      if (pl.trackStep && !a && !pl.hasBall && !pl.stance && (an === 'run' || an === 'def' || an === 'idle')) trackPose(pl.trackStep, T);
      else if (pl.pose?.footGlide) T.footGlide = 0;
      // 正面看前后步容易被透视压扁。抬脚时略收踝、翘鞋尖，落地恢复原站宽。只存局部量供回放。
      if (pl.slide && (an === 'post' || an === 'def')) {
        const c = pl.slide, depth = ss(0.25, 0.95, Math.abs(c.dy) / (Math.hypot(c.dx, c.dy) || 1));
        const right = slideFoot(c, c.ph), left = slideFoot(c, (c.ph + 0.5) % 1);
        T.footSwing = (right[2] - left[2]) * depth;
        if (an === 'post') {
          // 折返时步幅先过零，鞋还在抬起，等二者都收住再回到站姿。
          T.footPost = depth * ss(0, 0.36 * c.hh, Math.max(Math.abs(c.dy), c.lift * 5));
          T.footStep = (right[1] - left[1]) * 0.32;
        } else {
          const w = tune('stWidth', 0.42) * c.hh;
          for (const [side, f, sign] of [['R', right, 1], ['L', left, -1]]) {
            const lower = side.toLowerCase(), s = T[lower + 'S'], a = T[lower + 'A'];
            T['foot' + side + 'X'] = sign * w + f[0];
            T['foot' + side + 'Y'] = Math.sin(a) * Math.cos(s) * (0.41 * c.hh) - 0.075 * c.hh + f[1];
            T['foot' + side + 'Z'] = f[2];
          }
          // 每一步落地时重心轻轻往下压一下，脚分得最开时身体往移动方向微侧
          const wide = Math.sin(2 * Math.PI * c.ph), v = Math.hypot(c.vx, c.vy), go = Math.min(1, v / 2.5);
          T.bob = (T.bob || 0) - 0.012 * go * (0.5 + 0.5 * Math.cos(4 * Math.PI * c.ph));
          T.tilt = (T.tilt || 0) + 0.05 * go * (v ? c.vx / v : 0) * (0.6 + 0.4 * wide);
        }
      } else if (pl.pose?.footPost || pl.pose?.footSwing) {
        T.footPost = T.footSwing = 0;
      }
      if (T.bob == null) T.bob = 0;
      if (pl.pose && pl.pose.bob == null) pl.pose.bob = 0;
      if (T.yaw == null) T.yaw = 0;   // V3.9p 上身/整体视觉转向（rig 用，不改逻辑朝向）
      if (pl.pose && pl.pose.yaw == null) pl.pose.yaw = 0;
      T.reachL = T.reachR = 1;
      if (pl.pose && pl.pose.reachL == null) pl.pose.reachL = pl.pose.reachR = 1;
      const gnd = pl.z <= 0.01 && !pl.stun && !a;
      if (gnd && pl.hasBall && !pl.post && (an === 'run' || an === 'idle')) {
        const u = Math.abs(Math.sin(pl.drib || 0)), sp = an === 'run' ? spW(pl) : 0, k = an === 'run' ? Math.min(1, kW(pl)) : 0;
        // 普通抬肘护球；冲刺前伸，在腰胯高度接球
        const p = (0.36 + 0.34 * u) * (1 - sp) + (0.52 + 0.12 * u) * sp, e = (0.3 + 0.78 * u) * (1 - sp) + (0.5 + 0.55 * u) * sp;
        const R = pl.handX > 0;
        // 合球时保留已对准胸前球心的双臂，仅让下肢接续减速。
        if (!pl.gather) {
          if (R) { T.aRp = p; T.aRe = e; T.aRq = 0.22 - 0.06 * sp; } else { T.aLp = p; T.aLe = e; T.aLq = 0.22 - 0.06 * sp; }
          const o = R ? 'aL' : 'aR', s = Math.sin(pl.runPh || 0) * (R ? -1 : 1);
          if (an === 'run') { T[o + 'p'] = 0.35 * (1 - sp) + sp * 0.45 * s * (0.6 + 0.4 * k); T[o + 'e'] = 0.7 * (1 - sp) + Math.PI / 2 * sp; T[o + 'q'] = 0.3 - 0.18 * sp; }
        }
        const lo = 0.06 + tune('drCrouch', 0.32) * cl(kW(pl) / 1.35, 0, 1);
        T.lA += lo * 0.6; T.rA += lo * 0.6; T.lB += lo * 1.3; T.rB += lo * 1.3; T.lean += lo * 0.3;
        if (sp > 0) {
          const wave = Math.sin(pl.runPh || 0), knee = Math.cos((pl.runPh || 0) - 0.15);
          const depth = tune('drCrouch', 0.32) / 0.32 * cl(kW(pl) / 1.2, 0, 1) * [1.08, 1, 0.96]['SMT'.indexOf(tier(pl))];
          for (const [side, sign] of [['l', 1], ['r', -1]]) {
            const a = 0.48 * depth + 0.26 * wave * sign;
            const b = Math.min(0.16 + 1.22 * depth + 0.35 * Math.max(0, knee * sign), a + 1.15);
            T[side + 'A'] += (a - T[side + 'A']) * sp;
            T[side + 'B'] += (b - T[side + 'B']) * sp;
          }
        }
        T.lean += (drTune(pl, 'drLean', [0.30, 0.26, 0.22]) - T.lean) * sp;
        T.tilt += ((R ? 1 : -1) * drTune(pl, 'drRoll', [0.10, 0.08, 0.06]) * (1 + 0.15 * (1 - u)) - T.tilt) * sp;
        T.bob *= 1 - 0.35 * sp;
      }
      if (gnd && (an === 'idle' || an === 'run' || an === 'def' || an === 'post')) {
        // 呼吸：idle 原来固定 2.4rad/s ±0.03；现在频率 / 幅度随负荷、体力变
        const b = br(pl), m = an === 'run' ? 0.4 : 1;
        T.lean += (b - (an === 'idle' ? Math.sin(G0().time * 2.4) * 0.03 : 0)) * m;
        T.aLp += b * 0.9 * m; T.aRp += b * 0.9 * m;
      }
      if (T.flR == null) T.flR = 0; if (T.flL == null) T.flL = 0;   // V4.0 投篮压腕（手指段，rig 用）
      if (pl.pose) { if (pl.pose.flR == null) pl.pose.flR = 0; if (pl.pose.flL == null) pl.pose.flL = 0; }
      if (PH.shotP) PH.shotP.pose(pl, T, an, a);   // V4.0 跳投双手：合球 → 投篮兜辅助手扶侧 → 压腕跟随
      if (PH.scr) PH.scr.pose(pl, T, an, a);
      if (PH.blkP) PH.blkP.pose(pl, T, an, a);   // V3.9s 钉板 / 侧面上篮
      if (PH.cvP) PH.cvP.pose(pl, T, an, a);   // V4.3 被封堵的上篮变体（a.cv）
      if (an === 'layup' && a && !a.inSteps) layReachRim(pl, T, a);
      if (PH.thruP) PH.thruP.pose(pl, T, an, a);   // V4.4 终结顶翻（防守人倒地 / 踉跄、进攻方肩撞）
      brace(pl, T, a);
      if (PH.blkR) PH.blkR.pose(pl, T, an, a);
    }
    const G0 = () => (PH.game && PH.game.G) || { time: 0 };
    // 胸口起伏（rig 里用，世界米）：呼吸吸气时胸、肩、头上提
    const bz = (pl) => (pl.brPh == null ? 0 : (0.5 + 0.5 * brS(pl)) * (0.004 + 0.02 * (pl.exr || 0) + 0.014 * fat(pl)));
    return { tick, cad, drib, slide, ballFwd, run, post, br, brS, bz, kW, spW };
  })();
  PH.gait = GT;

  // ---------- V4.0 跳投手型（1V1 / 5V5 共用：poseTarget → gait.post） ----------
  // 所有非勾手跳投（定点 / 急停 / 漂移 / 后撤 / 转身 / 后仰 / 背身后仰 / 接球投）+ 投篮假动作：
  //   合球下沉（双手持球，球随屈膝落到腰前）→ 举到投篮兜（投篮手在球下，辅助手扶在球侧）
  //   → 出手：投篮手朝篮筐伸直并压腕（flR/flL 手指段），辅助手停在侧面张开，不往前推
  // 腿、身体前后倾、出手时机仍由 game.js 的投篮包（SF：setP 高低、two 两段 / 一段、dip、kick、lean）决定；
  // 这里只按 IK 把两只手放到球上。球的位置仍由 game.js 按“0.72 投篮手 + 0.28 双手中点 + 0.12 上移”算，
  // 所以投篮手放在球下 = 球正好落在目标点，辅助手贴在球侧。
  const SP = (function () {
    const cl = (v, a, b) => Math.max(a, Math.min(b, v)), sm = (u) => { u = cl(u, 0, 1); return u * u * (3 - 2 * u); }, lp = (a, b, u) => a + (b - a) * u;
    const relT = new WeakMap();
    function dims(pl, T) {
      const C = pl.col || {}, bw = C.bw || 1, wg = C.wing || 1, Hh = 1 + (pl.h / 1.95 - 1) * 1.7, fb = Math.max(0.6, 1 + 1.5 * (bw - 1));
      const to = 0.48 * Hh, sw = 0.21 * Hh * (0.55 + 0.45 * fb), sl = Math.sin(T.lean), cs = Math.cos(T.lean), ti = Math.sin(T.tilt || 0), tc = Math.cos(T.tilt || 0);
      const ch = [ti * to, sl * to, cs * tc * to], hk = (to + 0.29 * Hh) / to;
      return { Hh, ua: 0.28 * Hh * wg, fa: 0.26 * Hh * wg, chest: ch, head: [ch[0] * hk, ch[1] * hk, ch[2] * hk], sh: (sd) => [ch[0] + sd * sw * tc, ch[1], ch[2] - 0.03 - sd * sw * ti] };
    }
    // 和 rig.arm 相同的正向运动学（肩为原点，x 右 y 前 z 上）
    function fk(sd, p, q, e, ua, fa) { const q2 = q * 0.4, cq = Math.cos(q), c2 = Math.cos(q2);
      return [sd * Math.sin(q) * ua + sd * Math.sin(q2) * fa, Math.sin(p) * cq * ua + Math.sin(p + e) * c2 * fa, -Math.cos(p) * cq * ua - Math.cos(p + e) * c2 * fa]; }
    // 解 (p, q, e)：解析初值（同 game.js armTo）+ 4 次高斯-牛顿
    function ik(T, sd, v, ua, fa) {
      const r = Math.hypot(v[0], v[1], v[2]) || 1, rc = Math.min(r, (ua + fa) * 0.985);
      let e = Math.acos(cl((rc * rc - ua * ua - fa * fa) / (2 * ua * fa), -1, 1)), q = cl(Math.atan2(sd * v[0], Math.hypot(v[1], v[2])), -0.55, 1.2), p = Math.atan2(v[1], -v[2]) - e * 0.5;
      const sc = rc / r, tg = [v[0] * sc, v[1] * sc, v[2] * sc];
      for (let it = 0; it < 4; it++) {
        const f0 = fk(sd, p, q, e, ua, fa), rr = [tg[0] - f0[0], tg[1] - f0[1], tg[2] - f0[2]]; if (Math.hypot(rr[0], rr[1], rr[2]) < 0.004) break;
        const h = 1e-3, X = [p, q, e], Jc = [];
        for (let j = 0; j < 3; j++) { const Y = X.slice(); Y[j] += h; const f1 = fk(sd, Y[0], Y[1], Y[2], ua, fa); Jc.push([(f1[0] - f0[0]) / h, (f1[1] - f0[1]) / h, (f1[2] - f0[2]) / h]); }
        // (JᵀJ + λI) d = Jᵀr
        const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], g = [0, 0, 0];
        for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] = Jc[i][0] * Jc[j][0] + Jc[i][1] * Jc[j][1] + Jc[i][2] * Jc[j][2] + (i === j ? 2e-3 : 0); g[i] = Jc[i][0] * rr[0] + Jc[i][1] * rr[1] + Jc[i][2] * rr[2]; }
        const det = (M) => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
        const D = det(A); if (!(Math.abs(D) > 1e-12)) break;
        const d = [0, 1, 2].map((c) => det(A.map((row, i) => row.map((x, j) => (j === c ? g[i] : x)))) / D);
        p += d[0]; q = cl(q + d[1], -0.55, 1.2); e = cl(e + d[2], 0, 2.7);
      }
      if (sd > 0) { T.aRp = p; T.aRq = q; T.aRe = e; } else { T.aLp = p; T.aLq = q; T.aLe = e; }
    }
    const BRAD = 0.135;
    // 球心 B（骨盆局部坐标）→ 投篮手 / 辅助手：辅助手偏移 g，投篮手按 game.js 的球位公式反解（球心正好落在 B）
    function hands(T, D, sd, B, g, wS, wG) {
      const s = [-(0.14 * g[0]) / 0.86, -(0.14 * g[1]) / 0.86, -(0.14 * g[2] + 0.12) / 0.86];
      const HS = [B[0] + s[0], B[1] + s[1], B[2] + s[2]], HG = [B[0] + g[0], B[1] + g[1], B[2] + g[2]];
      const T2 = Object.assign({}, T), s0 = D.sh(sd), g0 = D.sh(-sd);
      ik(T2, sd, [HS[0] - s0[0], HS[1] - s0[1], HS[2] - s0[2]], D.ua, D.fa);
      ik(T2, -sd, [HG[0] - g0[0], HG[1] - g0[1], HG[2] - g0[2]], D.ua, D.fa);
      for (const k of ['p', 'q', 'e']) { const kS = (sd > 0 ? 'aR' : 'aL') + k, kG = (sd > 0 ? 'aL' : 'aR') + k; T[kS] = lp(T[kS], T2[kS], wS); T[kG] = lp(T[kG], T2[kG], wG); }
    }
    function gather(pl, T, dip) {
      const D = dims(pl, T), H = D.Hh, sd = pl.arch.lefty ? -1 : 1;
      const B = [sd * (0.06 + 0.14 * dip) * H, (0.3 + 0.04 * dip) * H, (0.5 - 0.21 * dip) * H];
      hands(T, D, sd, B, [-sd * (BRAD + 0.035), -0.01, 0.02], 1, 1 - dip);
    }
    // 举球、定球、送球与条共用一套分拍。连送经过额前时仍有速度，两段式会短暂停住。
    function progress(b, ideal, t) {
      const u = cl((t - b.lift) / Math.max(.001, b.set - b.lift), 0, 1);
      const v = cl((t - b.push) / Math.max(.001, ideal - b.push), 0, 1);
      if (b.stages) {
        // 一段式从蹬地到压腕保持速度，短顿和高举则在定球处收住。
        const early = cl((b.set-.29)*2.8,0,.51);
        const curve = u+early*u*(1-u);
        const up = b.stages === 1 ? u : b.stages === 1.5 ? lp(u,sm(curve),.53) : sm(curve);
        return {up, send:b.stages===1 ? v*(.69+.31*v) : sm(v)};
      }
      const pause = b.set < b.push;
      return { up:pause ? sm(u) : u*u*(2-u), send:pause ? sm(v) : v*(.7+.3*v) };
    }
    // 以胸口为原点保存持球线。回放可直接用最终骨架复原，不从平滑后的肩角猜球位。
    function line(pl, a) {
      const F = a.F, m = F.motion, b = a.meter.beats, t = a.relT ?? a.t;
      const { up, send } = progress(b, a.ideal, t), sd = a.lefty ? -1 : 1;
      const dip = sm((t-b.start) / Math.max(.001,b.lift-b.start)) *
        (1 - sm((t-b.lift) / Math.max(.001,b.jump-b.lift))) * (a.pocketDip ?? 1);
      const H = 1 + (pl.h / 1.95 - 1) * 1.55, high = cl((F.setP - 2.1) / .98, 0, 1);
      const arc = 4 * up * (1-up), brake = a.plant === 'brake';
      const cross = b.cross * (1-sm(up*1.8));
      // 连送在投篮肩一侧贴身上提，避免在额前把球横推向防守人。胸推留在身前，长臂高架向上伸展。
      const side = lp(.075 + (brake ? .09 : .032)*dip, F.two ? .08 + m.side : .115 + 1.35*m.side, up) + m.bend*arc;
      const front = lp(.31 - .035*dip, (F.two ? .29 - .105*high : .20 - .045*high) + .48*m.forward, up) + .052*arc;
      const height = lp(.038 - .20*dip, (F.two ? .105 + .185*high : .19 + .13*high) + .50*m.height, up);
      return {
        x:sd * H * (lp(side, (F.two ? .105 : .17 - .03*high) + .68*m.side, send) - .12*cross),
        y:H * (lp(front, (F.two ? .37 - .19*high : .16 - .01*high) + .52*m.forward, send) + .045*cross),
        // 背身转投在肩上完成伸展。沿同一送球曲线提肘，避免压到落地时退回低位推射。
        z:H * lp(height, (F.two ? .305 + .175*high : .45 + .045*high) + .46*m.height + (a.postOrigin ? .05 : 0), send),
        roll:send, guide:1
      };
    }
    function pose(pl, T, an, a) {
      if (!a || !(an === 'shoot' || an === 'fake')) return;
      if (a.postFake) return;  // 背身晃肩与高举各自控球，不能被普通假投持续举球覆盖。
      if (an === 'shoot' && (a.type !== 'shot' || !a.V || a.V.hook)) return;
      if (a.stride && a.t < a.stride.T) return;
      // 高速急停和高低接球有独立的提膝动作，不经过个人脚步。收脚权重随姿势存入录像。
      if (a.shotVariant && an==='shoot')
        T.footShot=sm(a.t/.075)*(a.released ? 1-sm((a.t-a.relT-.08)/.17) : 1);
      if (an === 'fake' && a.type !== 'fake') return;
      const GM = PH.game || {}, K = GM.K || {}, F = (a.F) || (GM.SF && GM.SF.std) || { setP: 2.7, dip: 1, two: true };
      const sd = (an === 'fake' ? pl.arch && pl.arch.lefty : a.lefty) ? -1 : 1, D = dims(pl, T), H = D.Hh, hd = D.head;
      // 投篮兜：头前上方、偏投篮手一侧；高低按投篮包 setP（胸前推射 2.1 → 外星高点 3.08）
      const motion = a.ft || a.postFake ? null : F.motion;
      const k = cl((F.setP - 2.1) / 0.98, 0, 1), push = !!F.push;
      const S = [hd[0] + sd * (0.07 + 0.03 * k) * H, hd[1] + (push ? 0.3 : 0.17 + 0.03 * (1 - k)) * H, hd[2] + (-0.1 + 0.2 * k) * H + 0.2];
      if (motion) {
        S[0] += sd * motion.side * H * .72;
        // 一段式前送在举球途中完成，最终出手仍从已有的手腕高度和前伸范围放球。
        if (F.two) S[1] += Math.max(-.02, motion.forward * .55) * H;
        S[2] += motion.height * H * (F.two ? .72 : .30);
      }
      const chestB = [sd * 0.06 * H, 0.3 * H, 0.5 * H], dipB = [sd * 0.09 * H, 0.27 * H, (0.28 - 0.1 * ((F.dip || 1) - 0.8)) * H];
      const gSide = [-sd * (BRAD + 0.035), -0.01, 0.02];   // 辅助手：贴在球的外侧
      if (!a.released && (!a.ft || a.ftCatch?.done)) T.shotSupport = sd;
      if (an === 'fake') { const u = sm((a.t || 0) / (motion ? .09 + .07 * motion.lift : .14)); const B = [lp(chestB[0], S[0], u), lp(chestB[1], S[1], u), lp(chestB[2], S[2] - 0.08 * H, u)]; hands(T, D, sd, B, gSide, 1, 1); return; }
      const strideT = a.stride ? a.stride.T : 0;
      const jT = (a.jT || K.shotJump || 0.12) - strideT, TI = (a.ideal || 0.5) - strideT, t = (a.t || 0) - strideT, rel = !!a.released;
      const AS = sd > 0 ? ['aRp', 'aRq', 'aRe'] : ['aLp', 'aLq', 'aLe'], A0 = {}; for (const n of AS) A0[n] = T[n];   // 投篮包原本的投篮手角度
      if (!rel) {
        let B;
        if (a.meter?.beats) {
          const path = T.shotLine = line(pl, a);
          B = [D.chest[0]+path.x, D.chest[1]+path.y, D.chest[2]+path.z];
        } else if (t < jT) {
          // 罚篮等保留原准备动作。
          const u = t / jT, low = a.plant === 'catch' ? .31 : a.plant === 'brake' ? .61 : .55;
          const w = (a.pocketDip ?? 1) * (u < low ? sm(u / low) : 1 - sm((u - low) / (1 - low)));
          B = chestB.map((c, i) => lp(c, dipB[i], w));
          if (a.plant === 'brake') B[0] += sd * .065 * H * w;
        } else {
          // 举球：两段式先到投篮兜停住，一段式一路连到出手
          const u = cl((t - jT) / Math.max(0.05, TI - jT), 0, 1), w = F.two ? sm(u / 0.5) : sm(u);
          B = chestB.map((c, i) => lp(c, S[i], w));
          if (!F.two) B[2] += 0.05 * H * Math.sin(Math.PI * u);   // 一段式：举球路径稍弧
        }
        hands(T, D, sd, B, gSide, 1, 1);
        // 罚球保留原本的收球和压腕时钟。接稳后与跳投一样，由最终体型骨架约束双手。
        const pe = sm(cl((t - (TI - 0.2)) / 0.12, 0, 1));
        if (a.ft && pe > 0) for (const n of AS) T[n] = lp(T[n], A0[n], pe);
        if (sd > 0) T.flR = 0; else T.flL = 0;
        return;
      }
      // 出手后：投篮手朝篮筐方向伸直 + 压腕；辅助手停在投篮兜外侧张开（离开球，不跟着往前送）
      if (a.relT == null && !relT.has(a)) relT.set(a, t);
      const ms = (a.relT == null ? t - relT.get(a) : a.t - a.relT) * 1000;
      // 不同体型的实际臂长不同。随挥沿用松手时的伸直比例，防止短臂先回折。
      const v = sm(ms / (motion?.snap || 90)), L = (D.ua + D.fa) * Math.max(.97,a.releaseExtension || 0);
      const el = push ? 0.85 : lp(1.1, 1.4, k) - (motion?.forward || 0), fx = [sd * 0.03, Math.cos(el), Math.sin(el)];
      const T2 = Object.assign({}, T); ik(T2, sd, fx.map((c) => c * L), D.ua, D.fa);
      // 个人投篮在持球解内完成送球，松手后由下方手掌过渡接替，避免再从蓄球姿势伸一次臂。
      if (!a.meter?.beats?.stages) for (const n of AS) T2[n] = lp(A0[n], T2[n], v);
      // 离球之后才分开主辅手，压腕、卸下辅手和收势独立计时。
      const drop = sm(ms / (motion?.guide || 160));
      if (motion) {
        const relax = sm((ms - motion.hold) / 155);
        const side = sd > 0 ? 'aR' : 'aL';
        T2[side+'p'] -= relax * .77;
        T2[side+'e'] += relax * .46;
      }
      T.shotSupport = sd * (1 - v);
      const g0 = D.sh(-sd), HG = [S[0] - sd * (BRAD + 0.035 + 0.07 * v + .12 * drop), S[1] - 0.03 * v, S[2] - 0.03 * v - .32 * drop * H];
      if (a.meter?.beats) {
        // 从实际松手高度向外撤，偏早出手也不能跳回理想出手点再落下。
        const path = line(pl, a), open = a.meter.beats.stages ?
          1-(1-cl(ms/(motion.guide*.56),0,1))**2 : sm(ms / (motion.guide * .54));
        if (v < 1) { T.shotLine = path; path.guide = 1 - open; }
        HG[0] = D.chest[0] + path.x - sd*(.13 + .11*open + .09*drop);
        HG[1] = D.chest[1] + Math.max(.22, path.y - .04 - .09*drop);
        HG[2] = D.chest[2] + path.z - .105 - .22*drop*H;
      }
      ik(T2, -sd, [HG[0] - g0[0], HG[1] - g0[1], HG[2] - g0[2]], D.ua, D.fa);
      for (const n of ['aRp', 'aRq', 'aRe', 'aLp', 'aLq', 'aLe']) T[n] = T2[n];
      if (sd > 0) T.flR = v; else T.flL = v;
    }
    return { pose, gather, ik, fk, line, progress };
  })();
  PH.shotP = SP;

  // ---------- V3.9n 挡拆被挡分档（5V5；team5.js 的挡拆接触挂 PH.scr.hit，无球掩护在 gait.tick 里通用判定） ----------
  // 档位：1 轻（擦过减速）2 中（顶住停顿后仰）3 重（撞开踉跄转身，浮字"好掩护"）4 最重（坐倒，浮字"挡倒"，≈ 严重晃倒）
  // 分档分数 = 撞击速度 × 吨位比 × 掩护能力 / 挤过能力 × 看没看见（背后挡更重）× 随机 0.8~1.2
  const SC = (function () {
    const cl = (v, a, b) => (v < a ? a : v > b ? b : v), rr = (a, b) => a + Math.random() * (b - a);
    const U = (p, f) => (p && p.r5 ? p.r5[f] || 0 : 0), GM = () => PH.game, GG = () => PH.game.G;
    const hasB = (p, b) => { try { return !!(GM().hasB && GM().hasB(p, b)); } catch (e) { return false; } };
    const pow = (p) => (GM().t5 && GM().t5.powOf ? GM().t5.powOf(p) : 0.55 * (p.r.bw || 1) + 0.25 * (p.h - 1.7) / 0.4 + 0.45 * p.r.str);
    const agil = (p) => cl(0.5 * p.r.acc + 0.3 * p.r.spd + 0.2 * p.r.def, 0, 1);
    // 掩护能力：力量、体重、球商（无球跑动意识 iq），有"推土机"徽章加成
    const skS = (s) => cl(0.45 * s.r.str + 0.25 * cl(((s.r.bw || 1) - 0.8) / 0.6, 0, 1) + 0.3 * (0.5 + U(s, 'iq')) + (GM().ba ? GM().ba(s, 'bully', 0.15) : hasB(s, 'bully') ? 0.15 : 0), 0, 1.2);
    // 挤过能力：敏捷、外线防守、协防意识，"锁死"徽章加成
    const skD = (d) => cl(0.5 * agil(d) + 0.3 * d.r.def + 0.2 * (0.5 + U(d, 'hlp')) + (GM().ba ? GM().ba(d, 'clamps', 0.12) : hasB(d, 'clamps') ? 0.12 : 0), 0, 1.2);
    const TH = [0.62, 1.2, 2.0];   // 档位门槛（sim 校准：最重档每场 1~3 次）
    const CF = () => (PH.T5 && PH.T5.scrCfg) || {};
    const S = { T: null, g: null, rec: [], lastShot: null, all: [] };
    const newG = () => ({ n: [0, 0, 0, 0, 0], on: [0, 0, 0, 0, 0], off: [0, 0, 0, 0, 0], sh: { on: [0, 0], off: [0, 0], none: [0, 0] }, shT: { 1: [0, 0], 2: [0, 0], 3: [0, 0], 4: [0, 0] }, ty: {} });
    function cur() { const T5 = PH.T5 && PH.T5.T; if (S.T !== T5 || !S.g || (T5 && T5.time < S.t0)) { S.T = T5; S.g = newG(); S.all.push(S.g); S.rec = []; S.lastShot = null; } S.t0 = T5 ? T5.time : 0; return S.g; }
    function score(s, d, tgt) {
      const dx = s.x - d.x, dy = s.y - d.y, l = Math.hypot(dx, dy) || 1, nx = dx / l, ny = dy / l;
      const normal = Math.max(0, (d.vx - (s.vx || 0)) * nx + (d.vy - (s.vy || 0)) * ny);
      let vrel = normal;
      // 追人路线上被挡：防守人朝他要追的人跑的速度、被追的人借掩护甩开的速度都算撞击速度（掩护人在路线前方才算）
      if (tgt) { const ux = tgt.x - d.x, uy = tgt.y - d.y, ul = Math.hypot(ux, uy) || 1, ex = ux / ul, ey = uy / ul;
        if (nx * ex + ny * ey > 0.25) vrel = Math.max(vrel, 0.85 * Math.max(0, d.vx * ex + d.vy * ey), 0.6 * Math.max(0, (tgt.vx || 0) * ex + (tgt.vy || 0) * ey)); }
      const c = Math.cos(d.face) * nx + Math.sin(d.face) * ny, blind = c < 0.35 ? 1 + 0.55 * (0.35 - c) / 1.35 : 1;
      const v = Math.pow(cl(vrel / 4.2, 0, 2), 1.15), m = Math.pow(pow(s) / Math.max(0.5, pow(d)), 0.85);
      return { k: v * m * (0.7 + 0.6 * skS(s)) / (0.7 + 0.6 * skD(d)) * blind * rr(0.8, 1.2), nx, ny, blind: blind > 1.15, vrel, normal };
    }
    function stun(d, t, k, sd) { if (d.stun >= t) return; if (!d.hasBall) d.action = d.action && d.action.type === 'block' ? d.action : null; d.stun = t; d.stunK = k; d.stunT0 = t; d.spinD = sd; d.spinF0 = d.face; d.spinA = Math.PI * 0.55; d.spinW = 0.42; }
    // 撞上掩护：kind 'pnr' 有球挡拆 / 'off' 无球掩护；返回档位 1~4
    function hit(s, d, kind, now, tgt, typ, force) {
      const C = CF(), th = C.TH || TH, dK = C.dK || 1, sK = C.sK || 1, pK = C.pK || 1;   // V3.9p team5 调参钩子（PH.T5.scrCfg），不设时和原来一样
      const g = cur(), r = score(s, d, tgt), B5 = PH.B5, k = r.k * (B5 ? B5.scrK(s, d) : 1);
      const square = r.normal / Math.max(1, Math.hypot(d.vx-s.vx,d.vy-s.vy));
      const cap = r.normal < 1.35 || square < 0.55 ? 2 : r.normal < GM().K.bdFallV || square < 0.78 ? 3 : 4;
      const t0 = Math.min(cap, k < th[0] ? 1 : k < th[1] ? 2 : k < th[2] ? 3 : 4);
      const tier = force || (B5 ? B5.scrT(s, d, t0, kind) : t0);   // 专属和 QA 指定档位各自保留
      const f = d.f5 || (d.f5 = {}); f.scr = now; const side = (r.nx * Math.sin(d.face) - r.ny * Math.cos(d.face)) >= 0 ? 1 : -1;
      const p2 = C.p2 || 0;
      if (tier === 1) { f.scrD = 0.4 * dK; f.scrK = 0.6; d.vx *= 0.55; d.vy *= 0.55; }
      else if (tier === 2) { f.scrD = 0.85 * dK; f.scrK = 0.45; d.vx = d.vx * 0.15 - r.nx * p2; d.vy = d.vy * 0.15 - r.ny * p2; stun(d, 0.38 * sK, 'off', side); }
      else if (tier === 3) { f.scrD = 1.25 * dK; f.scrK = 0.5; d.vx = -r.nx * 1.6 * pK; d.vy = -r.ny * 1.6 * pK; stun(d, 0.62 * sK, 'spin', side); }
      else { f.scrD = 1.8 * dK; f.scrK = 0.5; d.vx = -r.nx * 2.2 * pK; d.vy = -r.ny * 2.2 * pK; d.z = 0; stun(d, 1.25 * sK, 'fall', side); }
      if (B5) B5.scrD(s, d, tier, f);
      d.scrHit = { from:s.id, t: GG().time, tier, side, dx: -r.nx, dy: -r.ny, dur: [0, 0.4, 0.6, 0.7, 1.25][tier] * (tier === 1 ? 1 : sK) }; s.scrImp = { t: GG().time, tier, nx: r.nx, ny: r.ny };
      s.sqv = (s.sqv || 0) - (1.5 + tier); d.sqv = (d.sqv || 0) - (1 + tier * 0.8);
      { const sw = B5 ? B5.scrSway(s) : 1; s.vx = (s.vx || 0) + r.nx * 0.25 * tier * sw; s.vy = (s.vy || 0) + r.ny * 0.25 * tier * sw; }   // 掩护人被冲得晃一下
      if (tier >= 3 && GM().t5 && GM().t5.float) GM().t5.float(tier === 4 ? '挡倒' : '好掩护', s, tier === 4 ? '#ffd24a' : '#9ef0ff', 1);
      if (tier >= 3 && GM().t5 && GM().t5.sfx) try { GM().t5.sfx('bump'); } catch (e) {}
      g.n[tier]++; g[kind === 'pnr' ? 'on' : 'off'][tier]++; const ty = typ || (kind === 'pnr' ? 'pnr' : 'gen'); (g.ty[ty] || (g.ty[ty] = [0, 0, 0, 0, 0]))[tier]++; (g.ks || (g.ks = [])).push(+k.toFixed(2));
      const m = tgt || (kind === 'pnr' ? (PH.T5.T.pick && PH.T5.T.pick.h) : d.mark);
      if (m && GM().t5.legendScreen) GM().t5.legendScreen(s, d, m);
      if (m) S.rec.push({ id: m.id, t: PH.T5.T.time, tier, kind: kind === 'pnr' ? 'on' : 'off' });
      return tier;
    }
    // 每帧（gait.tick 里，按防守人调用）：无球掩护通用判定——站定的进攻人（非持球、非正在做挡拆的人）挡住追自己人的防守人
    // team5.js tick 里 passUpdate 之后每帧调用一次
    function step(T5) {
      const G = GG(); if (!T5 || !T5.on || G.mode !== 't5' || !T5.tm) return;
      shots(T5, G);
      if (T5.phase !== 'live' || G.ball.state === 'shot') return;
      for (const d of T5.tm[1 - G.off].on) tick(d, T5, G, T5.tm[G.off].on);
    }
    function tick(pl, T5, G, O) {
      const d = pl, f = d.f5 || {}; if (d.stun > 0 || d.off || d.z > 0.05 || (d.action && d.action.type !== 'move') || !(d.speed > 1.6) || f.scr > T5.time - 1.0 || !d.mark) return;
      for (const s of O) {
        // 站着拉开空间的队友不是自动挡墙；战术无球掩护和已经站定的挡拆人才走掩护分档。
        if (!s.f5?.scrSet && !(T5.pick?.s === s && T5.pick.ph === 'set')) continue;
        if (s === d.mark || s.hasBall || s.z > 0.05 || s.action || s.stun > 0 || (s.speed || 0) > 1.4 || (T5.pick && T5.pick.s === s && d.opp === T5.pick.h)) continue;
        const dx = s.x - d.x, dy = s.y - d.y, l = Math.hypot(dx, dy), rc = 0.84 + 0.1 * ((s.r.bw || 1) + (d.r.bw || 1) - 2);   // 身体碰撞半径 0.78（game.js collide）
        if (l > rc || l < 0.05) continue;
        // 防守人在往掩护人身上跑（追人路线被挡），而且他追的人在掩护人另一侧
        if ((d.vx * dx + d.vy * dy) / l < 1.0) continue;
        const mx = d.mark.x - d.x, my = d.mark.y - d.y; if (mx * dx + my * dy <= 0) continue;
        hit(s, d, d.mark.hasBall ? 'pnr' : 'off', T5.time, d.mark, s.f5 && s.f5.scrSet && s.f5.scrSet.type); return;
      }
    }
    function shots(T5, G) {
      const g = cur(), b = G.ball; S.rec = S.rec.filter((r) => T5.time - r.t < 2);
      if (b.state === 'shot' && b.shot && b.shot !== S.lastShot && b.shot.t < 0.1) {
        S.lastShot = b.shot; const r = S.rec.filter((q) => q.id === b.shot.shooter).sort((a, c) => c.tier - a.tier)[0], mk = b.shot.made ? 1 : 0;
        const k = r ? r.kind : 'none'; g.sh[k][0]++; g.sh[k][1] += mk; if (r) { g.shT[r.tier][0]++; g.shT[r.tier][1] += mk; }
      }
    }
    // 姿势叠加（gait.post 末尾）：被挡人擦过歪肩 / 顶住后仰 / 踉跄；掩护人站定张臂、受冲击晃一下
    function dust(pl, dx, dy, n, sp) { const M = GM(); if (!M || !M.part) return; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = (0.3 + Math.random() * 0.7) * sp; M.part(pl.x + Math.cos(a) * 0.25, pl.y + Math.sin(a) * 0.15, 0.05, dx * sp * 0.8 + Math.cos(a) * v, dy * sp * 0.8 + Math.sin(a) * v * 0.6, 0.6 + Math.random() * 0.8, ['#d9c39a', '#efe2c4', '#b59a6e'][i % 3], 0.35 + Math.random() * 0.25, 3, 1); } }
    function pose(pl, T, an, a) {
      const G = GG(), h = pl.scrHit, now = G.time;
      if (h && now - h.t < (h.dur || 0.9) + 0.25) {
        // V3.9p 加强：时长跟 scrHit.dur（team5 scrCfg.sK 拉长时姿势撑满）
        const e = now - h.t, D = h.dur || [0, 0.4, 0.6, 0.7, 1.25][h.tier] || 0.6, u = e / D, sd = h.side || 1, out = u > 1 ? Math.max(0, 1 - (e - D) / 0.25) : 1;
        if (h.tier === 1 && u < 1) { const w = 1 - u; T.tilt = (T.tilt || 0) + 0.36 * sd * w; T.yaw += 0.35 * sd * w; T.lean -= 0.16 * w; T.aLq += 0.4 * w; T.aRq += 0.4 * w; }
        else if (h.tier === 2) {
          // 中：前 45% 被顶住停滞（后仰、前臂护胸、膝弯、抖），后 55% 侧身挤过（转体 ~60°、侧倾、横滑步、前手探出）
          if (u < 0.45) { const w = Math.min(1, e / 0.06) * out, sh = Math.sin(e * 46) * 0.05;
            T.lean = T.lean * (1 - w) + (-0.4 + sh) * w; T.lA = 0.35 * w + T.lA * (1 - w); T.rA = 0.35 * w + T.rA * (1 - w); T.lB = 0.8; T.rB = 0.8; T.lS = 0.3; T.rS = 0.3;
            T.aLp = 1.3; T.aRp = 1.3; T.aLq = 0.25; T.aRq = 0.25; T.aLe = 1.6; T.aRe = 1.6; T.tilt = sh * sd; T.bob = -0.04; }
          else { const v = Math.min(1, (u - 0.45) / 0.15) * out, st = Math.sin((e - 0.45 * D) * 17);
            T.yaw += 1.05 * sd * v; T.tilt = (T.tilt || 0) + 0.28 * sd * v; T.lean = T.lean * (1 - v) + 0.22 * v;
            T.lS = T.lS * (1 - v) + (0.32 + 0.18 * st) * v; T.rS = T.rS * (1 - v) + (0.32 - 0.18 * st) * v; T.lB = T.lB * (1 - v) + 0.75 * v; T.rB = T.rB * (1 - v) + 0.75 * v;
            const L = sd > 0 ? 'aR' : 'aL', B = sd > 0 ? 'aL' : 'aR'; T[L + 'p'] = T[L + 'p'] * (1 - v) + 1.35 * v; T[L + 'q'] = 0.35; T[L + 'e'] = 0.3; T[B + 'p'] = 0.9; T[B + 'q'] = 0.5; T[B + 'e'] = 1.4; }
        } else if (h.tier === 3 && u < 1) {
          // 重：被撞开——前 0.22s 整个人往后弹（大后仰、两臂甩开、一条腿离地），之后拖步滑开、侧倾慢慢回正
          const w = 1 - u;
          if (e < 0.22) { const k = Math.sin(Math.min(1, e / 0.22) * Math.PI * 0.5);
            T.lean = -0.62 * k + T.lean * (1 - k); T.yaw += 0.4 * sd * k; T.aLp = 2.3; T.aRp = 2.0; T.aLq = 1.35; T.aRq = 1.25; T.aLe = 0.2; T.aRe = 0.3;
            T.lA = -0.45; T.lB = 1.15; T.rA = 0.35; T.rB = 0.25; T.lS = 0.42; T.rS = 0.5; T.bob = 0.05 * k; }
          else { T.tilt = (T.tilt || 0) + 0.42 * sd * w; T.lean -= 0.3 * w; T.lS += 0.22 * w; T.rS += 0.22 * w; T.yaw += 0.3 * sd * w; }
          if (!h.dust) { h.dust = 1; dust(pl, h.dx || 0, h.dy || 0, 5, 0.7); }
        } else if (h.tier === 4 && !h.dust) { h.dust = 1; dust(pl, h.dx || 0, h.dy || 0, 7, 0.9); }
      }
      const T5 = PH.T5 && PH.T5.T, P = T5 && T5.on && T5.pick, im = pl.scrImp, setNow = pl.screen3 || P && P.s === pl && P.ph === 'set';
      const imE = im ? now - im.t : 9;
      if ((setNow || imE < 0.6) && !a && pl.z <= 0.01 && !(pl.stun > 0) && !pl.hasBall) {
        // 站定（2K 掩护）：脚分开、膝微屈，手肘微张、两手交叉护在裆前
        T.lean = 0.14; T.lA = 0.22; T.rA = 0.22; T.lB = 0.55; T.rB = 0.55; T.lS = 0.42; T.rS = 0.42; T.tilt = 0; T.yaw = 0;
        T.aLp = 0.22; T.aRp = 0.22; T.aLq = 0.25; T.aRq = 0.25; T.aLe = 0.1; T.aRe = 0.1; T.aLf = -1.1; T.aRf = -1.15; T.bob = 0;
        if (imE < 0.6) { const w = Math.exp(-imE * 6) * (0.6 + 0.25 * im.tier); T.lean -= 0.35 * w * Math.cos(imE * 26); T.bob -= 0.03 * w; }
      }
      const cE = pl.callT != null ? now - pl.callT : 9;
      if (cE >= 0 && cE < 0.9 && !a && !setNow && !(pl.stun > 0) && !pl.hasBall) {
        // 要球：右手高举过头、手掌左右挥，左手微张
        const k = Math.min(1, cE / 0.12) * Math.min(1, (0.9 - cE) / 0.15);
        T.aRp = T.aRp * (1 - k) + 2.95 * k; T.aRq = T.aRq * (1 - k) + 0.3 * k; T.aRe = T.aRe * (1 - k) + 0.15 * k;
        T.aRf = 0.45 * Math.sin(cE * 22) * k; T.aLq = (T.aLq || 0) * (1 - k) + 0.6 * k; T.lean -= 0.06 * k;
      }
    }
    function stats() { cur(); return S.all; }
    return { hit, step, pose, stats, score, TH, S };
  })();
  PH.scr = SC;

  // ---------- V3.9o 专属技能半屏插屏（1V1 / 5V5 共用，DOM 面板 #cutin.ci2；动画按游戏时间 c.t 驱动，不冻结比赛） ----------
  // 面板占舞台约 40%×31%，从左或右边斜切滑入，按持球人（含投篮条）和篮筐的屏幕位置自动选不遮挡的角落
  const CI = (function () {
    // V4.0 停留时长进调参台（rules 组）：半屏插画 l1_ciDur、全屏特效 l1_ciFx；5V5 / 短插屏按 ×0.75
    //   旧值：1V1 半屏 1.2s、5V5 0.9s；全屏只有 0.12s 闪光。仍不冻结、不慢放，只是停留更久再淡出
    const TG = (k, d) => { const T = PH.TUNE; return T && T.has && T.has(k) ? +T.get(k) : d; };
    if (PH.TUNE && PH.TUNE.reg && !(PH.TUNE.has && PH.TUNE.has('l1_ciDur'))) PH.TUNE.reg([
      { k: 'l1_ciDur', g: 'rules', label: '专属半屏插画停留', v: 2.0, min: 0.6, max: 4, step: 0.1, note: '秒：1V1 专属技能半屏插画从滑入到淡出的总时长（5V5 和进球短插屏 ×0.75）；不冻结画面' },
      { k: 'l1_ciFx', g: 'rules', label: '专属全屏特效时长', v: 1.4, min: 0.2, max: 4, step: 0.1, note: '秒：专属技能触发时全屏金色闪光 + 边缘光晕的时长（5V5 ×0.75）；画面中间不遮挡' },
    ].map((d) => ({ ...d, display: CAMERA_DISPLAY[d.k] })));
    const k5 = (c) => (c && (c.short || c.five) ? 0.75 : 1);
    const pDur = (c) => TG('l1_ciDur', 2.0) * k5(c), fDur = (c) => TG('l1_ciFx', 1.4) * k5(c);
    const dur = (c) => Math.max(pDur(c), fDur(c));
    // 全屏特效层：#stage 里一层 div（在 HUD 下面），金白闪光 + 队色边缘光晕，按 c.t 驱动
    let fxEl = null, fxSeq = -1;
    function fxFrame(c, el) {
      if (!fxEl) { const st = el.parentNode; if (!st) return; fxEl = document.createElement('div'); fxEl.id = 'cifx'; fxEl.setAttribute('data-testid', 'cifx');
        fxEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:3;opacity:0'; st.insertBefore(fxEl, el);
        // 插屏结束 / 隐藏 / 回放时自动熄灭（main.js 不再调 frame 时由这里收尾）
        const chk = () => { const G = PH.game && PH.game.G, cc = G && G.cutin; if (!cc || cc.seq !== fxSeq || el.classList.contains('hidden') || (st.classList && st.classList.contains('replay'))) fxEl.style.opacity = '0'; requestAnimationFrame(chk); };
        requestAnimationFrame(chk); }
      fxSeq = c.seq;
      const D = fDur(c), t = c.t, u = t / D; if (!(u < 1)) { fxEl.style.opacity = '0'; return; }
      const col = /^#[0-9a-f]{6}$/i.test(c.col || '') ? c.col : '#ffd24a';
      const env = cl(t / 0.06, 0, 1) * (u < 0.55 ? 1 : 1 - (u - 0.55) / 0.45), fl = 0.42 * cl(1 - t / 0.22, 0, 1), pu = 0.75 + 0.25 * Math.abs(Math.sin(t * 9));
      fxEl.style.background = 'radial-gradient(ellipse 72% 68% at 50% 52%, transparent 58%, ' + col + '55 82%, ' + col + 'cc 100%), radial-gradient(ellipse 90% 85% at 50% 50%, transparent 70%, rgba(255,210,74,0.5) 100%), rgba(255,240,190,' + fl.toFixed(3) + ')';
      fxEl.style.opacity = (env * pu).toFixed(3);
    }
    const cl = (v, a, b) => Math.max(a, Math.min(b, v));
    const PW = 0.4, PH_ = 0.31;
    function pts(G, screen) {
      // 返回需要避开的矩形（舞台比例 0~1）：持球人 / 出手人（头到脚 + 右侧投篮条）、篮筐
      const five = screen === 'play5', cv = document.getElementById('game'); if (!cv) return [];
      const W = cv.width, H = cv.height, out = [], b = G.ball;
      const pj = (x, y, z) => (five ? (PH.render5 && PH.render5.proj(x, y, z)) : PH.render.proj(x, y, z));
      const box = (x0, y0, x1, y1) => out.push([x0 / W, y0 / H, x1 / W, y1 / H]);
      const c = G.cutin, who = new Set(); if (c) who.add(c.pid);
      if (b && b.holder != null && b.holder >= 0) who.add(b.holder);
      if (b && b.shot && b.shot.shooter != null) who.add(b.shot.shooter);
      for (const id of who) {
        const p = G.players[id]; if (!p) continue;
        const hd = five ? p.__head : p.headScreen;
        let P = hd; if (!P) { const q = pj(p.x, p.y, 1.8); if (!q) continue; P = { x: q.x, y: q.y, s: q.s / 3 }; }
        const k = Math.max(10, P.s || 20);
        box(P.x - 0.9 * k, P.y - 1.0 * k, P.x + 1.3 * k, P.y + 2.6 * k);
      }
      const HO = PH.render.HOOP; if (HO) { const r = pj(HO.x, HO.y, 3.05); if (r) { const k = Math.max(8, r.s * 0.6); box(r.x - 1.6 * k, r.y - 2.2 * k, r.x + 1.6 * k, r.y + 1.4 * k); } }
      return out;
    }
    function pick(G, screen) {
      const R = pts(G, screen), cands = [['L', 'b'], ['R', 'b'], ['L', 't'], ['R', 't']];
      let best = null, bs = 1e9;
      for (const [sd, vt] of cands) {
        const x0 = sd === 'L' ? 0 : 1 - PW, y0 = vt === 'b' ? 1 - PH_ - (screen === 'play5' ? 0.14 : 0.07) : 0.15, x1 = x0 + PW, y1 = y0 + PH_;
        let ov = 0; for (const r of R) ov += Math.max(0, Math.min(x1, r[2]) - Math.max(x0, r[0])) * Math.max(0, Math.min(y1, r[3]) - Math.max(y0, r[1]));
        const sc = ov * 100 + (vt === 't' ? 0.05 : 0) + (sd === 'R' ? 0.01 : 0);
        if (sc < bs) { bs = sc; best = { sd: sd, vt: vt, ov: ov }; }
      }
      return best;
    }
    // V4.0 默认位置：触发方信息卡（1V1 #pc0/#pc1，5V5 #pc50/#pc51）正下方，左上 / 右上，宽 37%，下沿不超过 48%，和信息卡连成一块
    //   万一挡到持球人 / 投篮条 / 篮筐，退回旧的四角选位
    function cardBox(G, screen, c) {
      const five = screen === 'play5', pl = G.players[c.pid]; if (!pl) return null;
      const R = five || G.mode === 't3' ? pl.tm === 1 : c.pid === 1, st = document.getElementById('stage'), cd = document.getElementById((five ? 'pc5' : 'pc') + (R ? 1 : 0)); if (!st) return null;
      const sr = st.getBoundingClientRect(); if (!(sr.width > 0)) return null;
      let top = 0.04; if (cd && !cd.classList.contains('hidden')) { const r = cd.getBoundingClientRect(); if (r.height > 0 && getComputedStyle(cd).display !== 'none') top = (r.bottom - sr.top) / sr.height + 0.006; }
      const w = 0.37, h = cl(0.48 - top, 0.22, 0.31), x0 = R ? 1 - w : 0, B = [x0, top, x0 + w, top + h];
      let ov = 0; for (const q of pts(G, screen)) ov += Math.max(0, Math.min(B[2], q[2]) - Math.max(B[0], q[0])) * Math.max(0, Math.min(B[3], q[3]) - Math.max(B[1], q[1]));
      return ov > 0.003 ? null : { sd: R ? 'R' : 'L', vt: 'c', box: B, ov: ov };
    }
    const ease = (u) => 1 - Math.pow(1 - cl(u, 0, 1), 3);
    function frame(c, el, screen) {
      const G = PH.game && PH.game.G; if (!G || !el) return;
      if (el.__ciSeq !== c.seq) { el.__ciSeq = c.seq; el.__ci = cardBox(G, screen, c) || pick(G, screen); el.classList.add('ci2');
        const b = el.__ci.box, S = el.style, pc = (v) => (v * 100).toFixed(2) + '%';
        if (b) { S.top = pc(b[1]); S.bottom = 'auto'; S.width = pc(b[2] - b[0]); S.height = pc(b[3] - b[1]); S.left = el.__ci.sd === 'R' ? 'auto' : '0'; S.right = el.__ci.sd === 'R' ? '0' : 'auto'; }
        else S.top = S.bottom = S.width = S.height = S.left = S.right = ''; }
      fxFrame(c, el);
      const P = el.__ci || { sd: 'L', vt: 'b' }, D = pDur(c), t = cl(c.t, 0, D), R = P.sd === 'R';
      el.classList.toggle('right', R); el.classList.toggle('ci-top', P.vt !== 'b'); el.classList.toggle('ci-five', screen === 'play5');
      el.dataset.side = P.sd + P.vt;
      // 滑入 0~0.16s（超出 6% 回弹），停留时抖动衰减，最后 0.35s 淡出并斜着滑走
      const ui = t / 0.16, uo = (t - (D - 0.35)) / 0.35;
      let x = ui < 1 ? -1.15 * (1 - ease(ui)) + 0.06 * Math.sin(ui * Math.PI) : uo > 0 ? -0.6 * Math.pow(cl(uo, 0, 1), 2) : 0;
      const sh = t > 0.12 && t < 0.6 ? (1 - (t - 0.12) / 0.48) * 5 : 0, n = Math.floor(t * 40);
      const jx = sh * (((n * 7919) % 11) / 5 - 1), jy = sh * 0.6 * (((n * 104729) % 9) / 4 - 1);
      el.style.transform = 'translate(calc(' + (R ? -x : x) * 100 + '% + ' + jx.toFixed(1) + 'px), ' + jy.toFixed(1) + 'px)';
      el.style.opacity = uo > 0 ? String(cl(1 - uo, 0, 1)) : '1';
      el.style.setProperty('--ci-ln', (t * 900).toFixed(0) + 'px');        // 速度线流动
      el.style.setProperty('--ci-sh', (cl((t - 0.1) / 0.45, 0, 1) * 260 - 80).toFixed(0) + '%');   // 光带扫过
      el.style.setProperty('--ci-fl', cl(1 - t / 0.14, 0, 1).toFixed(2));  // 入场白闪
      el.style.setProperty('--ci-pz', (1 + 0.28 * cl(1 - (t - 0.08) / 0.22, 0, 1)).toFixed(3));   // 头像冲击放大
      el.style.setProperty('--ci-glow', (0.55 + 0.45 * Math.abs(Math.sin(t * 14))).toFixed(2));
    }
    return { dur: dur, frame: frame, pick: pick, pts: pts };
  })();
  PH.ci = CI;

  // ---------- V3.9p 被盖帽的进攻人：三档表现（1V1 / 5V5 共用，只画姿态；位移 / z 由逻辑层负责） ----------
  // 状态：p.blkR = { tier: 1|2|3, t: 开始时的 G.time（或 e: 已过秒数）, dur, dx, dy: 被扇方向单位向量 }
  //   3 重：空中被扇后仰 → 摔地平躺僵直 → 撑地爬起（落地尘土 + 轻震屏）
  //   2 中：落地后向后踉跄 2~3 步，两臂乱甩
  //   1 轻：落地短暂摇晃、重心不稳
  const BR = (function () {
    const cl = (v, a, b) => Math.max(a, Math.min(b, v)), lp = (a, b, u) => a + (b - a) * u, sm = (u) => { u = cl(u, 0, 1); return u * u * (3 - 2 * u); };
    const KEYS = ['lean', 'tilt', 'yaw', 'bob', 'lA', 'lB', 'lS', 'rA', 'rB', 'rS', 'aLp', 'aLq', 'aLe', 'aRp', 'aRq', 'aRe'];
    const mix = (T, o, w) => { for (const k of KEYS) if (o[k] != null) T[k] = (T[k] || 0) * (1 - w) + o[k] * w; };
    const lerpO = (A, B, u) => { const o = {}; for (const k in A) o[k] = lp(A[k], B[k] != null ? B[k] : A[k], u); return o; };
    const AIR = { lean: -0.78, tilt: 0, yaw: 0, bob: 0, lA: 0.95, lB: 0.95, lS: 0.3, rA: 0.5, rB: 0.45, rS: 0.34, aLp: 2.75, aLq: 1.05, aLe: 0.25, aRp: 2.45, aRq: 1.2, aRe: 0.35 };
    const LIE = { lean: -1.5, tilt: 0, yaw: 0, bob: -0.02, lA: 1.5, lB: 0.08, lS: 0.24, rA: 1.38, rB: 0.3, rS: 0.32, aLp: 1.95, aLq: 1.45, aLe: 0.12, aRp: 1.8, aRq: 1.5, aRe: 0.2 };
    const SIT = { lean: -0.85, tilt: 0, yaw: 0, bob: 0, lA: 1.45, lB: 0.2, lS: 0.2, rA: 1.3, rB: 0.6, rS: 0.25, aLp: -0.7, aLq: 0.35, aLe: 0.1, aRp: -0.6, aRq: 0.35, aRe: 0.1 };
    const CRO = { lean: 0.38, tilt: 0, yaw: 0, bob: 0, lA: 0.85, lB: 1.55, lS: 0.3, rA: 0.75, rB: 1.45, rS: 0.3, aLp: 0.4, aLq: 0.5, aLe: 0.5, aRp: 0.5, aRq: 0.5, aRe: 0.4 };
    function fx(pl, n, sp, sh) {
      const M = PH.game, G = M && M.G; if (!M || !M.part || !G) return;
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = (0.35 + Math.random() * 0.75) * sp; M.part(pl.x + Math.cos(a) * 0.35, pl.y + Math.sin(a) * 0.2, 0.05, Math.cos(a) * v, Math.sin(a) * v * 0.6, 0.5 + Math.random() * 0.9, ['#d9c39a', '#efe2c4', '#b59a6e', '#ffffff'][i % 4], 0.4 + Math.random() * 0.3, 3, i % 3 === 0 ? 2 : 1); }
      if (sh && G.fx) G.fx.shake = Math.max(G.fx.shake || 0, sh);
    }
    function pose(pl, T) {
      const B = pl.blkR; if (!B || !(B.dur > 0)) return;
      // t 约定：开始时的 G.time（game.js blkReact 的写法）；也接受 B.e = 已过秒数
      const G = PH.game && PH.game.G, e = B.e != null ? B.e : (G ? G.time : 0) - (B.t || 0), D = B.dur, u = e / D; if (u >= 1 || e < 0) return;
      // 被扇方向投到身体：fw > 0 = 往前，sd = 往右（rig 的 tilt 正方向）
      const f = pl.face, fw = Math.cos(f) * (B.dx || 0) + Math.sin(f) * (B.dy || 0), sd = Math.sin(f) * (B.dx || 0) - Math.cos(f) * (B.dy || 0);
      const lr = Math.abs(sd) > 0.3 ? Math.sign(sd) : 1;
      if (B.tier === 3) {
        // 0~0.14 空中被扇 / 0.14~0.24 摔地 / 0.24~0.8 平躺僵直 / 0.8~1 撑地爬起
        let o;
        if (u < 0.14) o = lerpO(Object.assign({}, AIR, { lean: -0.2 }), AIR, sm(u / 0.06));
        else if (u < 0.24) o = lerpO(AIR, LIE, sm((u - 0.14) / 0.1));
        else if (u < 0.8) { const z = (u - 0.24) / 0.56; o = Object.assign({}, LIE);
          if (z < 0.12) o.bob = -0.02 + 0.05 * Math.sin(z / 0.12 * Math.PI);   // 摔地反弹一下
          if (z > 0.35 && z < 0.5) { const q = Math.sin((z - 0.35) / 0.15 * Math.PI * 3); o.rB += 0.35 * q; o.aRe += 0.3 * q; }   // 僵直中抽一下
        } else if (u < 0.9) o = lerpO(LIE, SIT, sm((u - 0.8) / 0.1));
        else o = lerpO(SIT, CRO, sm((u - 0.9) / 0.1));
        o.tilt = (o.tilt || 0) + 0.18 * lr * (u < 0.8 ? 1 : 1 - (u - 0.8) / 0.2); o.yaw = (o.yaw || 0) + 0.2 * lr;
        mix(T, o, u > 0.97 ? (1 - u) / 0.03 : 1);
        if (u >= 0.16 && !B.land) { B.land = 1; fx(pl, 14, 1.4, 3.2); if (PH.game.G) pl.sqv = (pl.sqv || 0) - 5; }
        return;
      }
      const w = Math.min(1, e / 0.05) * (u > 0.82 ? (1 - u) / 0.18 : 1);
      if (B.tier === 2) {
        // 向后踉跄 2.5 步：腿交替往后蹬，上身后仰前后晃，两臂乱甩（风车），侧倾跟着步子摆
        const ph = u * 2.5 * 2 * Math.PI, s = Math.sin(ph), c = Math.cos(ph);
        mix(T, { lean: -0.5 + 0.14 * Math.sin(2 * ph) + 0.15 * Math.max(0, fw), tilt: 0.2 * Math.sin(ph * 0.5 + 0.4) * lr + 0.12 * sd, yaw: 0.22 * Math.sin(ph * 0.7) * lr, bob: 0.035 * Math.abs(s),
          lA: -0.75 * s, rA: 0.75 * s, lB: 0.35 + 0.9 * Math.max(0, -c), rB: 0.35 + 0.9 * Math.max(0, c), lS: 0.36, rS: 0.36,
          aLp: 1.6 + 1.6 * Math.sin(ph * 1.4), aRp: 1.7 - 1.6 * Math.sin(ph * 1.4 + 0.8), aLq: 1.35 + 0.25 * c, aRq: 1.4 - 0.25 * c, aLe: 0.45, aRe: 0.55 }, w);
        if (B.airShot) {
          // 上身立即反馈，双腿沿用起跳姿势自然收拢。真实触地后先屈膝，再接回剩余的踉跄步。
          if (pl.z <= 0) B.touchAt ??= e;
          const ground = B.touchAt == null ? 0 : sm((e - B.touchAt) / .12);
          if (ground < 1) {
            const fold = sm(e / .08), bend = .47 + .38 * (pl.vz < 0 || B.touchAt != null ? sm(1 - pl.z / .24) : 0);
            for (const side of ['l','r']) for (const key of ['A','B','S']) {
              const k = side + key, angle = key === 'A' ? .5*bend : key === 'B' ? bend : .17;
              T[k] = lp(lp(pl.pose[k],angle,fold),T[k],ground);
            }
          }
        }
        if (!B.land) { B.land = 1; fx(pl, 5, 0.8, 0); }
        return;
      }
      // 1 轻：落地膝盖吸收 → 左右晃两下，两臂张开找平衡
      const k = 1 - u, wb = Math.sin(e * 24) * k;
      const up = Math.max(0, wb * lr), dn = Math.max(0, -wb * lr);   // 往哪边歪，另一只脚就离地
      mix(T, { lean: -0.2 * k + 0.12 * Math.sin(e * 15) * k, tilt: 0.45 * wb * lr, yaw: 0.16 * wb, bob: -0.05 * Math.max(0, 1 - e / 0.12),
        lA: 0.22 + 0.35 * dn, rA: 0.18 + 0.35 * up, lB: lp(1.1, 0.4, sm(u * 1.6)) + 0.5 * dn, rB: lp(1.05, 0.4, sm(u * 1.6)) + 0.5 * up, lS: 0.4, rS: 0.4,
        aLp: 1.0 + 0.55 * wb, aRp: 1.0 - 0.55 * wb, aLq: 1.4, aRq: 1.4, aLe: 0.3, aRe: 0.3 }, w);
    }
    return { pose: pose, fx: fx, KEYS: KEYS };
  })();
  PH.blkR = BR;

  // ---------- V3.9s 盖帽人起跳 / 钉板 + 侧面上篮出手（只画姿态；起跳高度、接触点由逻辑层定） ----------
  // 盖帽：block action 上 ba.pin = { t: 接触时 G.time, x, y, z: 篮板接触点, hold: 贴板停顿秒数 }
  //   上升中身体舒展、小腿收起（手臂过头 / 伸向球仍由 poseTarget 的 IK 负责）→ 拍到球后手跟着球到 pin 点（IK）→ 手贴板停顿 → 收手下落
  // 侧面上篮：layup action 上 a.side = ±1（出手点在身体哪一侧，+1 右）、a.lsv = 'reach' | 'far' | 'rev'
  //   防守人在 -side 一侧：上身转开、肩 / 肘顶向防守人护球，出手手伸到 side 一侧
  const PB = (function () {
    const cl = (v, a, b) => Math.max(a, Math.min(b, v)), lp = (a, b, u) => a + (b - a) * u, sm = (u) => { u = cl(u, 0, 1); return u * u * (3 - 2 * u); };
    const G0 = () => (PH.game && PH.game.G) || { time: 0 };
    // 与 game.js armTo 同一套局部坐标：bx 右、by 前、bz 上（单位 Hh = 身高/1.95）
    function arm(T, side, bx, by, bz, Hh) {
      const sx = side * 0.21 * Hh, sy = Math.sin(T.lean) * 0.48 * Hh, sz = 0.76 * Hh + Math.cos(T.lean) * 0.48 * Hh - 0.03;
      const vx = bx * Hh - sx, vy = by * Hh - sy, vz = bz * Hh - sz, r = Math.hypot(vx, vy, vz) || 1;
      const ua = 0.28 * Hh, fa = 0.26 * Hh, rc = Math.min(r, (ua + fa) * 0.98);
      const e = Math.acos(cl((rc * rc - ua * ua - fa * fa) / (2 * ua * fa), -1, 1));
      const q = cl(Math.atan2(side * vx, Math.hypot(vy, vz)), -0.55, 1.2), p = Math.atan2(vy, -vz) - e * 0.5;
      return { p: p, q: q, e: e };
    }
    const setA = (T, side, o, w) => { const k = side > 0 ? 'aR' : 'aL'; T[k + 'p'] = lp(T[k + 'p'], o.p, w); T[k + 'q'] = lp(T[k + 'q'], o.q, w); T[k + 'e'] = lp(T[k + 'e'], o.e, w); };
    const loc = (pl, x, y, z, yw) => { const Hh = pl.h / 1.95, f = pl.face + (yw != null ? yw : (pl.pose && pl.pose.yaw || 0)), fx = Math.cos(f), fy = Math.sin(f), dx = x - pl.x, dy = y - pl.y; return { x: (dx * fy - dy * fx) / Hh, y: (dx * fx + dy * fy) / Hh, z: (z - pl.z) / Hh, Hh: Hh }; };
    function block(pl, T, a) {
      const G = G0(), P = a.pin, up = pl.vz > 0, zr = a.zmax > 0 ? cl(pl.z / a.zmax, 0, 1) : 0;
      if (!P) {
        if (a.bst || a.reb || a.chase || (a.rel != null && a.rel < -0.3)) return;
        // 手臂交给 poseTarget（含伸向球的 IK，盖帽判定用手的位置），这里只改躯干 / 腿：越接近最高点身体越舒展、小腿越收
        const k = up ? sm(zr) : 1;
        T.lean = lp(0.1, -0.06, k); T.lB = lp(0.25, 0.8, zr); T.rB = lp(0.25, 0.5, zr); T.lA = 0.08 + 0.3 * zr; T.rA = 0.02 - 0.05 * zr; T.bob = (T.bob || 0) + 0.02 * zr;
        if (a.challenge && !a.rbS) {
          // 急扑时送同侧肩，异侧膝抬起配平；贴身起跳维持直立。
          const { hand, rush } = a.challenge, drive = rush * sm(zr);
          T.lean += .29 * drive;
          T.tilt = -.13 * hand * drive;
          T.lA += .37 * drive; T.lB += .29 * drive; T.rA -= .21 * drive;
          if (hand < 0) { [T.lA, T.rA] = [T.rA, T.lA]; [T.lB, T.rB] = [T.rB, T.lB]; }
        }
        return;
      }
      const e = G.time - P.t, hold = P.hold != null ? P.hold : 0.12, SL = P.T || 0.07;
      if (e < 0) return;
      // 触球手随钉板球路走同一段水平线和上抬弧，贴板时不再因转身换手。
      const B0 = P.from || a.ikB || P, k = P.from ? cl(e / SL, 0, 1) : sm(e / SL);
      const sd = a.hitArm || (loc(pl, P.x, P.y, P.z).x >= 0 ? 1 : -1);
      const L = loc(pl, lp(B0.x, P.x, k), lp(B0.y, P.y, k), lp(B0.z, P.z, P.from ? Math.sqrt(k) : k), 0.18 * sd);
      const ik = arm(T, sd, L.x, L.y, L.z, L.Hh), O = sd > 0 ? 'aL' : 'aR';
      if (P.from && ik.p < -Math.PI / 2) ik.p = Math.min(3.15, ik.p + Math.PI * 2);
      let w; if (e < SL + hold) w = 1; else w = 1 - sm((e - SL - hold) / 0.28);
      if (w <= 0) return;
      // 拍击那一下肘先弯一点再打直（甩腕感）
      if (e < SL) ik.e += 0.3 * Math.sin(Math.PI * e / SL);
      setA(T, sd, ik, w);
      const hs = e >= SL && e < SL + hold ? 1 : 0, sh = hs ? 0.03 * Math.sin((e - SL) * 60) : 0;   // 贴板时身体轻震一下
      T[O + 'p'] = lp(T[O + 'p'], 1.35, w); T[O + 'q'] = lp(T[O + 'q'], 1.0, w); T[O + 'e'] = lp(T[O + 'e'], 0.35, w);
      // 贴板时同侧肩随手前送，手臂保持原长。
      // 从板下冲过去且已转身时，肩膀向场内探回，避免掌心随身体穿到板后。
      const reachBack = a.pursuit ? .46 * sm((pl.y - P.y) / .4) * sm(-Math.sin(pl.face) / .8) : 0;
      // 追到球时维持前倾，让肩膀跟上手掌。接近板下再逐步收回上身。
      const drive = a.glassRun ? .59 * sm((P.y - pl.y - .35) / .55) : 0;
      T.lean = lp(T.lean, 0.21 + sh + reachBack + drive, w); T.tilt = lp(T.tilt || 0, -0.16 * sd, w); T.yaw = lp(T.yaw || 0, 0.18 * sd, w);
      T.lA = lp(T.lA, 0.55, w); T.lB = lp(T.lB, 1.05, w); T.rA = lp(T.rA, 0.2, w); T.rB = lp(T.rB, 0.7, w);
    }
    function layReach(T, a, s, far) {
      const I = a.ideal || 0.34, release = a.released ? (a.relT ?? I) : a.t;
      const extend = sm((release / I - (far ? 0.2 : 0.1)) / 0.63);
      const recover = sm((a.t - Math.min(release, I) - 0.04) / 0.22);
      const blend = sm(a.t / 0.08), knee = sm(release / (I * 0.55));
      const kneeMax = PH.game && PH.game.K ? PH.game.K.lvFarKnee : 0.6;
      const reach = far ? { p: 2.26, q: 0.58, e: 0.12 } : { p: 2.6, q: 0.48, e: 0.2 };
      // 球从出手侧髋前托起；另一只手先护在胸前，再向侧下方收回。
      const o = {
        yaw: -s * lp(lp(0.16, far ? 0.54 : 0.42, extend), 0, recover),
        tilt: s * lp(lp(0.07, far ? 0.22 : 0.17, extend), 0, recover),
        lean: lp(lp(0.21, 0.06, extend), 0.16, recover),
        rA: lp(lp(0.42, kneeMax, knee), 0.28, recover), rB: lp(lp(0.7, 0.9, knee), 0.54, recover), rS: lp(0.1, 0.14, recover),
        lA: lp(lp(-0.35, -0.19, knee), 0.24, recover), lB: lp(lp(0.53, 0.68, knee), 0.51, recover), lS: lp(0.12, 0.14, recover),
      };
      setA(T, s, {
        p: lp(lp(far ? 0.42 : 0.83, reach.p, extend), 0.75, recover),
        q: lp(lp(0.06, reach.q, extend), 0.28, recover), e: lp(lp(1.08, reach.e, extend), 0.53, recover),
      }, blend);
      setA(T, -s, { p: lp(lp(0.84, 0.62, extend), 0.46, recover), q: lp(lp(-0.18, 0.42, extend), 0.26, recover), e: lp(lp(1.36, 0.72, extend), 0.5, recover) }, blend);
      if (s < 0) { [o.rA, o.lA] = [o.lA, o.rA]; [o.rB, o.lB] = [o.lB, o.rB]; [o.rS, o.lS] = [o.lS, o.rS]; }
      for (const k in o) T[k] = lp(T[k] || 0, o[k], blend);
      T.lA = Math.min(T.lA, kneeMax); T.rA = Math.min(T.rA, kneeMax);
      T.lB = Math.min(T.lB, 0.9); T.rB = Math.min(T.rB, 0.9);
    }
    function layS(T, a) {
      const s = a.side > 0 ? 1 : -1, v = a.lsv || 'reach', rel = a.released, I = a.ideal || 0.34;
      if (v === 'reach' || v === 'far') return layReach(T, a, s, v === 'far');
      const cross = v === 'rev' ? a.reverseTurn || 0 : 1;
      if (!cross) return;   // 身体没绕过筐心，不叠加反手扭肩。
      const u = rel ? 1 : cl(a.t / I, 0, 1), pr = rel ? cl((a.t - (a.relAt > 0 ? a.relAt : I)) / 0.25, 0, 1) : 0;
      const w = cross * sm(a.t / 0.08) * (1 - (rel ? 0.6 * pr : 0)) * (1 - sm(((a.relT ?? a.t) - I - 0.015) / 0.07));
      const o = {};
      // 护球：防守人那侧的手臂横在胸前、肘外顶；上身转开；身体往出手侧倾
      if (v === 'rev') {
        // 脚步已经转向筐外。出手肩朝过筐侧打开，手随身体穿出，再向板上挑。
        Object.assign(o, { yaw: .95 * s, tilt: .14 * s, lean: lp(.1, .05, u) });
        const A = { p: lp(2.1, 2.47, u), q: lp(.3, .38, u), e: lp(.7, .18, u) + (rel ? .35 * pr : 0) }; setA(T, s, A, w);
        setA(T, -s, { p: 1.5, q: 1.1, e: 0.9 }, w);
      }
      for (const k in o) T[k] = lp(T[k] || 0, o[k], w);
      // 起跳腿：出手侧的膝抬高（同侧起跳摆腿），防守侧腿往外撑
      const kH = s > 0 ? 'rB' : 'lB', kA = s > 0 ? 'rA' : 'lA', fS = s > 0 ? 'lS' : 'rS';
      T[kA] = lp(T[kA], 1.0, w * 0.8); T[kH] = lp(T[kH], 1.2, w * 0.8); T[fS] = lp(T[fS] || 0, 0.38, w);
    }
    function pose(pl, T, an, a) {
      if (!a) return;
      if (a.type === 'block' && an === 'block') block(pl, T, a);
      else if (a.type === 'layup' && an === 'layup' && a.side && !a.cv && !a.inSteps && a.v !== 'floater' && a.v !== 'power' && a.clutchT == null) layS(T, a);
    }
    return { pose: pose, arm: arm };
  })();
  PH.blkP = PB;

  // ---------- V4.3 被封堵的上篮变体（layup action 上 a.cv；1V1 / 5V5 共用 gait.post） ----------
  // 字段（input_buffer_builder 约定）：a.t 空中时钟（起跳清零）；a.cvT 变体起点；a.cvR 计划出手（hang 已含 a.cvD）；
  //   a.relT 实际出手；a.hand 最终出手手（左手球员 = -1，整套镜像）；a.side 出手侧；
  //   bump：a.cvDx/cvDy 指向防守人、a.cvK 强度
  // 只改姿势：起跳高度、滞空、球位、命中都在 game.js
  const CVP = (function () {
    const cl = (v, a, b) => Math.max(a, Math.min(b, v)), lp = (a, b, u) => a + (b - a) * u, sm = (u) => { u = cl(u, 0, 1); return u * u * (3 - 2 * u); };
    const setA = (T, side, o, w) => { const k = side > 0 ? 'aR' : 'aL'; T[k + 'p'] = lp(T[k + 'p'], o.p, w); T[k + 'q'] = lp(T[k + 'q'], o.q, w); T[k + 'e'] = lp(T[k + 'e'], o.e, w); };
    const lA = (A, B, u) => ({ p: lp(A.p, B.p, u), q: lp(A.q, B.q, u), e: lp(A.e, B.e, u) });
    const KS = ['lean', 'tilt', 'yaw', 'bob', 'lA', 'lB', 'lS', 'rA', 'rB', 'rS'];
    // 腿：出手侧 = s；k0 = 出手侧（摆动腿）、k1 = 另一侧（起跳腿）
    const legs = (o, s, swA, swB, stA, stB) => { if (s > 0) { o.rA = swA; o.rB = swB; o.lA = stA; o.lB = stB; } else { o.lA = swA; o.lB = swB; o.rA = stA; o.rB = stB; } };
    function pose(pl, T, an, a) {
      if (!a || a.type !== 'layup' || !a.cv || a.inSteps || an !== 'layup') return;
      const PBm = PH.blkP; if (!PBm) return;
      const t = a.t || 0, t0 = a.cvT || 0, rel = !!a.released, Hh = pl.h / 1.95;
      const s = a.hand < 0 ? -1 : 1;
      const I = rel && a.relT != null ? a.relT : a.cvR != null ? a.cvR : a.ideal || 0.34;
      const span = I - t0 < 0.1 ? 0.18 : I - t0;   // 出手那一刻才补的化解变体（cvT = cvR）：动作在出手后 0.18s 内做完
      const u = cl((t - t0) / span, 0, 1), pr = rel ? cl((t - (a.relT != null ? a.relT : I)) / 0.25, 0, 1) : 0;
      const w = sm((t - t0) / 0.06 + (t0 > 0 ? 0 : 1)) * (rel ? 1 - 0.7 * sm((pr - 0.4) / 0.6) : 1);
      if (w <= 0) return;
      const arm = (side, bx, by, bz) => PBm.arm(T, side, bx, by, bz, Hh);
      const o = {}, v = a.cv;
      if (v === 'hang') {
        // 空中滞留：身体打开、两膝收起（最高点悬停），球双手举在身前护住（出手手在球下、另一手扶上侧），最后一刻才伸出去
        const hv = sm((u - 0.82) / 0.18), fl = Math.sin(t * 9) * 0.04;
        Object.assign(o, { lean: lp(0.05, -0.12, sm(u * 3)) + fl, tilt: 0.06 * s, yaw: -0.2 * s * (1 - hv), bob: 0.02 });
        legs(o, s, lp(0.9, 1.25, sm(u * 3)), lp(1.0, 1.55, sm(u * 3)), lp(0.35, 0.85, sm(u * 3)), lp(0.6, 1.35, sm(u * 3)));
        const hold = arm(s, s * 0.1, 0.3, 1.3), up = { p: 2.75, q: 0.3, e: 0.12 };
        setA(T, s, rel ? up : lA(hold, up, hv), w);
        setA(T, -s, rel ? { p: 1.6, q: 0.9, e: 0.8 } : lA(arm(-s, -s * 0.04, 0.34, 1.38), { p: 2.2, q: 0.6, e: 0.5 }, hv), w);
      } else if (v === 'bump') {
        // 身体对抗硬挤：撞的一下肩膀 / 上身往防守人那边顶（前顶 + 侧倾），对抗手肘外顶护球，出手手短促往上推；两腿分开撑住
        const f = pl.face, dx = a.cvDx || 0, dy = a.cvDy || 0, fw = Math.cos(f) * dx + Math.sin(f) * dy, sdv = Math.sin(f) * dx - Math.cos(f) * dy;
        const ds = Math.abs(sdv) > 0.2 ? Math.sign(sdv) : -s, K = a.cvK != null ? cl(a.cvK, 0, 1) : 0.6, hit = Math.exp(-Math.max(0, t - t0) * 14);
        const jolt = 0.12 * K * Math.sin(Math.max(0, t - t0) * 50) * hit;
        Object.assign(o, { lean: 0.3 + 0.15 * K + 0.12 * Math.max(0, fw) + jolt, tilt: ds * (0.22 + 0.2 * K) - 0.1 * ds * hit, yaw: ds * 0.35, bob: -0.02 * hit });
        o.lA = 0.6; o.lB = 0.85; o.rA = 0.55; o.rB = 0.8; o.lS = 0.42; o.rS = 0.42;
        const bar = arm(ds, ds * 0.42, 0.18, 1.02); bar.e = 1.6;   // 肘顶向防守人
        const set = arm(-ds, -ds * 0.15, 0.32, 1.22), push = arm(-ds, -ds * 0.18, 0.45, 1.45); push.e = 0.2;
        const bs = -ds;   // 出手手在远离防守人那一侧（a.hand 与之不同时也照 a.hand 出手）
        if (bs === s) { setA(T, s, lA(set, push, sm((u - 0.65) / 0.35)), w); setA(T, -s, bar, w); }
        else { const sp = arm(s, s * 0.1, 0.4, lp(1.15, 1.42, sm((u - 0.65) / 0.35))); sp.e = lp(0.9, 0.2, sm((u - 0.65) / 0.35)); setA(T, s, sp, w); setA(T, -s, { p: 1.4, q: 0.9, e: 1.3 }, w); }
      } else if (v === 'scoop') {
        // 低手挑篮：身体压低前探、远离封盖，球从髋下低手往前上方挑（手心朝上），另一只手高举挡住盖帽手
        const k2 = sm(u);
        Object.assign(o, { lean: lp(0.42, 0.18, k2), tilt: 0.25 * s, yaw: -0.4 * s, bob: -0.03 });
        legs(o, s, lp(1.15, 0.85, k2), lp(0.7, 0.5, k2), lp(0.3, 0.2, k2), lp(0.9, 0.6, k2));
        setA(T, s, { p: lp(0.15, 2.2, k2) + (rel ? 0.35 * pr : 0), q: lp(0.35, 0.25, k2), e: lp(0.15, 0.05, k2) }, w);
        setA(T, -s, { p: 2.75, q: 0.85, e: 0.35 }, w);
      } else if (v === 'revAvoid') {
        // 躲盖帽反手：背向防守人转身（大幅 yaw）、身体向出手侧倾斜躲开，球从头后反手往回拨；护球手往防守人方向横挡
        const sd = a.side ? (a.side > 0 ? 1 : -1) : s, k2 = sm(u);
        Object.assign(o, { yaw: -1.35 * sd * sm(u * 2), tilt: 0.38 * sd * k2, lean: lp(0.15, -0.3, k2), bob: 0 });
        legs(o, s, lp(0.8, 1.2, k2), lp(1.0, 1.35, k2), 0.4, lp(0.7, 1.0, k2));
        setA(T, s, { p: lp(2.0, 3.4, k2), q: lp(0.25, 0.6, k2), e: lp(1.0, 0.25, k2) + (rel ? 0.45 * pr : 0) }, w);
        setA(T, -s, { p: 1.45, q: 1.2, e: 1.2 }, w);
      } else if (v === 'dunk2lay') {
        // 收回胸前再单手挑起；用剩余出手时间缩放动作，空中改得晚也能伸手。
        const c = sm((u - 0.08) / 0.47), k3 = sm((u - 0.55) / 0.45);
        Object.assign(o, { lean: lp(lp(0.2, -0.28, c), -0.05, k3), tilt: lp(0, 0.28 * s, c), yaw: lp(0, -0.35 * s, c), bob: 0 });
        legs(o, s, lp(1.1, 0.9, c), lp(0.9, 1.3, c), lp(0.6, 0.45, c), lp(0.7, 1.15, c));
        const dk = { p: 3.0, q: 0.15, e: 0.25 }, pull = arm(s, s * 0.14, 0.32, 1.32), lay = { p: 2.6, q: 0.35, e: 0.18 };
        setA(T, s, k3 > 0 ? lA(pull, lay, k3) : lA(dk, pull, c), w);
        setA(T, -s, k3 > 0 ? lA(arm(-s, -s * 0.06, 0.34, 1.36), { p: 1.3, q: 1.05, e: 1.3 }, k3) : lA({ p: 3.0, q: 0.2, e: 0.25 }, arm(-s, -s * 0.06, 0.34, 1.36), c), w);
      } else return;
      for (const k of KS) if (o[k] != null) T[k] = lp(T[k] || 0, o[k], w);
    }
    return { pose: pose };
  })();
  PH.cvP = CVP;

  // ---------- V4.4 终结反向对抗：力量型起跳后把防守人顶翻（1V1 / 5V5 共用 gait.post） ----------
  // 字段（input_buffer_builder 约定）：防守人 df.knock 'fall' | 'stagger'、knockT（0 往上涨）、knockD 总时长、knockUp 起身时刻、knockDx/Dy 被顶飞方向；
  //   进攻方 a.thru、a.thruG 接触时 G.time、a.thruDx/Dy、a.thruK 强度。stunK 同时是 'fall' / 'daze'（姿势这里整套覆盖）
  // 和其他倒地区分：晃倒 = 正后方一屁股坐下（对称、头顶小鸟）；被挡倒 = 掩护分档；被盖帽 = 进攻方手被打下。
  //   顶翻 fall：撞击瞬间两臂前甩、一腿离地 → 往被顶的一侧侧倒 → 侧坐地、倒地侧手撑地、一膝立起 → 撑地爬起（不冒星）
  //   顶翻 stagger：头颈后甩、两臂张开 → 倒退碎步、上身侧晃 → 收住
  const THP = (function () {
    const cl = (v, a, b) => Math.max(a, Math.min(b, v)), lp = (a, b, u) => a + (b - a) * u, sm = (u) => { u = cl(u, 0, 1); return u * u * (3 - 2 * u); };
    const setA = (T, side, o, w) => { const k = side > 0 ? 'aR' : 'aL'; T[k + 'p'] = lp(T[k + 'p'], o.p, w); T[k + 'q'] = lp(T[k + 'q'], o.q, w); T[k + 'e'] = lp(T[k + 'e'], o.e, w); };
    const KS = ['lean', 'tilt', 'yaw', 'bob', 'lA', 'lB', 'lS', 'rA', 'rB', 'rS'];
    const G0 = () => (PH.game && PH.game.G) || { time: 0 };
    // 被顶方向在身体局部：fw > 0 往前，sd 侧向（和 cvP bump 的 tilt 符号一致）
    const loc = (pl, dx, dy) => { const f = pl.face || 0; return { fw: Math.cos(f) * dx + Math.sin(f) * dy, sd: Math.sin(f) * dx - Math.cos(f) * dy }; };
    function dust(pl, dx, dy, n, sp) { const M = PH.game; if (!M || !M.part) return; for (let i = 0; i < n; i++) { const an = Math.random() * 6.283, v = (0.3 + Math.random() * 0.8) * sp; M.part(pl.x + Math.cos(an) * 0.3, pl.y + Math.sin(an) * 0.18, 0.05, dx * sp + Math.cos(an) * v, dy * sp + Math.sin(an) * v * 0.6, 0.5 + Math.random() * 0.9, ['#d9c39a', '#efe2c4', '#b59a6e'][i % 3], 0.35 + Math.random() * 0.3, 2); } }
    function def(pl, T) {
      const k = pl.knock; if (k !== 'fall' && k !== 'stagger') { pl._knS = null; return; }
      const D = pl.knockD || (k === 'fall' ? 1.3 : 0.55), e = pl.knockT != null ? pl.knockT : (pl.stunT0 || D) - (pl.stun || 0);
      const dx = pl.knockDx || 0, dy = pl.knockDy || 0, L = loc(pl, dx, dy), sd = Math.abs(L.sd) > 0.15 ? Math.sign(L.sd) : (pl.id & 1 ? 1 : -1);
      // 接触帧：扬尘（fall 落地再来一次）；记在 pl._knS 上，同一次只出一次
      const S = pl._knS && pl._knS.D === D && pl._knS.k === k && e >= pl._knS.e - 0.01 ? pl._knS : (pl._knS = { k, D, e, d0: 0, d1: 0 }); S.e = e;
      if (!S.d0) { S.d0 = 1; dust(pl, dx, dy, k === 'fall' ? 7 : 4, 1.4); }
      if (k === 'fall' && !S.d1 && e > 0.3) { S.d1 = 1; dust(pl, dx, dy, 10, 0.9); }
      const o = {}, w0 = sm(e / 0.05);
      if (k === 'fall') {
        const U = pl.knockUp != null && pl.knockUp > 0.4 ? pl.knockUp : D - 0.45;
        const foul = G0().foulStop;
        if (foul?.charge && foul.id === pl.id) {
          // 造撞人：双臂护胸，正面后坐，抬手示意换边。动作收在原停表内。
          const sit = sm((e - .065) / .235), signal = sm((e - .255) / .16);
          const flair = foul.take ?? .5;
          Object.assign(o, {
            lean: -.17 - .85 * sit + .59 * signal, tilt: sd * .08 * signal, yaw: sd * .24 * signal,
            bob: .035 * (1 - sit), lS: .21, rS: .21,
            lA: lp(.44, 1.64, sit), lB: lp(.78, .14, sit),
            rA: lp(.44, 2.08, sit), rB: lp(.78, 1.02, sit)
          });
          setA(T, sd, { p:.6 + .72 * sit + (.87 + .55 * flair) * signal,
            q:.1 + .5 * sit - .27 * signal, e:2.28 - 1.28 * sit - .77 * signal }, w0);
          setA(T, -sd, { p:.6 + .72 * sit - .58 * signal,
            q:.1 + .5 * sit + .45 * signal, e:2.28 - 1.28 * sit - .6 * signal }, w0);
        } else if (e < 0.12) {
          // 撞击：整个人往后被掀，两臂往前上甩（失去平衡），被顶一侧的腿离地
          const u = sm(e / 0.12);
          Object.assign(o, { lean: lp(0.1, -0.78, u), tilt: 0.22 * sd * u, yaw: 0.3 * sd * u, bob: 0.05 * u });
          if (sd > 0) { o.rA = 0.95 * u; o.rB = 0.25; o.lA = 0.35; o.lB = 0.7; } else { o.lA = 0.95 * u; o.lB = 0.25; o.rA = 0.35; o.rB = 0.7; }
          o.lS = 0.2; o.rS = 0.2;
          setA(T, sd, { p: 2.3, q: 1.15, e: 0.2 }, w0); setA(T, -sd, { p: 1.9, q: 0.8, e: 0.35 }, w0);
        } else if (e < 0.34) {
          // 侧倒：往被顶的一侧倒下，倒地侧手伸下去接地
          const u = sm((e - 0.12) / 0.22);
          Object.assign(o, { lean: lp(-0.78, -1.02, u), tilt: lp(0.22, 0.72, u) * sd, yaw: lp(0.3, 0.5, u) * sd, bob: lp(0.05, 0, u) });
          const A = lp(0.95, 1.6, u), B = lp(0.25, 0.05, u), A2 = lp(0.35, 2.2, u), B2 = lp(0.7, 1.26, u); if (sd > 0) { o.rA = A; o.rB = B; o.lA = A2; o.lB = B2; } else { o.lA = A; o.lB = B; o.rA = A2; o.rB = B2; }
          o.lS = 0.3; o.rS = 0.3;
          setA(T, sd, { p: lp(2.3, -0.55, u), q: lp(1.15, 0.85, u), e: lp(0.2, 0.08, u) }, 1); setA(T, -sd, { p: lp(1.9, 1.5, u), q: lp(0.8, 0.55, u), e: lp(0.35, 1.0, u) }, 1);
        } else {
          // 侧坐地：倒地侧手撑地、另一膝立起、手搭膝上；knockUp 起撑地爬起 → 半蹲 → 站直
          const br = Math.sin(e * 5) * 0.03, g = sm((e - U) / Math.max(0.2, D - U));
          const sit = { lean: -1.0 + br, tilt: 0.6 * sd, yaw: 0.5 * sd, bob: 0 }, up = { lean: 0.45, tilt: 0.1 * sd, yaw: 0.15 * sd, bob: 0 };
          const g1 = sm(g / 0.6), g2 = sm((g - 0.6) / 0.4);
          for (const n in sit) o[n] = lp(lp(sit[n], up[n], g1), 0, g2);
          const near = { A: 1.6, B: 0.05 }, far = { A: 2.2, B: 1.26 }, sq = { A: 1.05, B: 1.7 };   // 近侧腿平放地上；远侧立膝，脚和髋同高（b = 2a − π），髋才坐得到地
          const nA = lp(lp(near.A, sq.A, g1), 0.12, g2), nB = lp(lp(near.B, sq.B, g1), 0.25, g2), fA = lp(lp(far.A, sq.A, g1), 0.12, g2), fB = lp(lp(far.B, sq.B, g1), 0.25, g2);
          if (sd > 0) { o.rA = nA; o.rB = nB; o.lA = fA; o.lB = fB; } else { o.lA = nA; o.lB = nB; o.rA = fA; o.rB = fB; }
          o.lS = lp(0.32, 0.08, g); o.rS = lp(0.32, 0.08, g);
          const wa = 1 - g2;
          setA(T, sd, { p: lp(-0.75, 0.75, g1), q: lp(0.55, 0.3, g1), e: lp(0.05, 0.4, g1) }, wa);   // 撑地 → 撑膝
          setA(T, -sd, { p: lp(0.95, 0.75, g1), q: lp(0.35, 0.3, g1), e: lp(1.25, 0.4, g1) }, wa);   // 搭膝 → 撑膝
          if (g2 >= 1) return;
        }
      } else {
        // 踉跄：被顶的一下头颈后甩、两臂张开 → 倒退碎步、上身侧晃 → 收住
        const fade = 1 - sm((e - (D - 0.12)) / 0.12);
        if (e < 0.1) { const u = sm(e / 0.1);
          Object.assign(o, { lean: lp(0.05, -0.58, u), tilt: 0.3 * sd * u, yaw: 0.25 * sd * u, bob: 0.02 * u });
          o.lA = 0.2; o.rA = 0.2; o.lB = 0.55; o.rB = 0.55; o.lS = 0.3; o.rS = 0.3;
          setA(T, 1, { p: 1.35, q: 1.35, e: 0.3 }, w0); setA(T, -1, { p: 1.2, q: 1.3, e: 0.35 }, w0);
        } else {
          const u = (e - 0.1) / Math.max(0.2, D - 0.1), st = Math.sin((e - 0.1) * 24), wb = Math.sin((e - 0.1) * 13) * (1 - u);
          Object.assign(o, { lean: lp(-0.58, -0.12, sm(u)) * fade, tilt: (0.3 * (1 - u) + 0.14 * wb) * sd * fade, yaw: 0.25 * sd * (1 - u) * fade, bob: 0.02 * Math.abs(st) * fade });
          o.lA = (-0.45 * st + 0.1) * fade; o.rA = (0.45 * st + 0.1) * fade; o.lB = 0.55 + 0.35 * Math.max(0, st); o.rB = 0.55 + 0.35 * Math.max(0, -st); o.lS = 0.3; o.rS = 0.3;
          setA(T, 1, { p: 1.3 + 0.5 * wb, q: 1.25, e: 0.35 }, fade); setA(T, -1, { p: 1.15 - 0.5 * wb, q: 1.25, e: 0.4 }, fade);
        }
      }
      for (const n of KS) if (o[n] != null) T[n] = lp(T[n] || 0, o[n], n === 'lean' || n === 'tilt' ? 1 : Math.max(w0, 0.6));
    }
    // 进攻方：接触后 0.45s 肩膀 / 上身前顶、往防守人那侧侧倾转肩，靠防守人一侧的手臂收肘护在身前（不是持球手才动）
    function att(pl, T, a) {
      if (!a || !a.thru || a.thruG == null || (a.type !== 'dunk' && a.type !== 'layup')) return;
      const e = G0().time - a.thruG; if (e < 0 || e > 0.5) return;
      const K = a.thruK != null ? cl(a.thruK, 0, 1) : a.thru === 'fall' ? 0.8 : 0.5, k = sm(e / 0.05) * (1 - sm((e - 0.12) / 0.38)) * (0.6 + 0.4 * K);
      const L = loc(pl, a.thruDx || 0, a.thruDy || 0), s = a.hand < 0 ? -1 : 1, ds = Math.abs(L.sd) > 0.2 ? Math.sign(L.sd) : -s, jolt = 0.08 * Math.sin(e * 55) * Math.exp(-e * 12);
      T.lean = (T.lean || 0) + (0.3 + jolt) * k; T.tilt = (T.tilt || 0) + 0.3 * ds * k; T.yaw = (T.yaw || 0) + 0.42 * ds * k;
      if (a.cv === 'bump') return;   // 上篮顶人：cvP bump 已经有肘顶 / 推送手
      const two = a.type === 'dunk' && (a.v === 'two' || a.v === 'tomahawk2' || a.both);
      if (!two && ds !== s) setA(T, ds, { p: 1.15, q: 0.2, e: 1.95 }, 0.85 * k);   // 撞击肩一侧：收肘顶在身前
      const kn = ds > 0 ? 'r' : 'l'; T[kn + 'A'] = (T[kn + 'A'] || 0) + 0.35 * k; T[kn + 'B'] = (T[kn + 'B'] || 0) + 0.3 * k;   // 撞击侧膝盖前顶
    }
    function pose(pl, T, an, a) { def(pl, T); att(pl, T, a); }
    return { pose: pose };
  })();
  PH.thruP = THP;

  // ---------- V4.3 脚下体力条（1V1 / 5V5 共用：PH.stamBar） ----------
  // V4.4 用户：只要拉长不要加粗 → 1V1 30×2（原 22×2，约 1.4 倍）；25 / 50 / 75 细刻度；阈值短刻度伸出条外（上 2px、下 1px）：开始疲劳 ST.fat0（青）、扣篮最低 ST.dunk（紫）
  // 颜色：> 50 绿、> 25 黄→橙、25 以下红并轻微闪烁；刚消耗的部分留淡色残影，0.6 秒后再收回
  const STB = { w1: 30, h1: 2, gap: 3, hold: 0.6, mem: new Map() };
  function stamBar(c, x, y, w, h, st, key, t) {
    st = Math.max(0, Math.min(100, st == null ? 100 : st)); x = Math.round(x); y = Math.round(y);
    let m = STB.mem.get(key); if (!m || t < m.t - 0.5) { m = { g: st, at: t, t: t, last: st }; STB.mem.set(key, m); }
    if (st < m.last - 0.8) { m.g = Math.max(m.g, m.last); m.at = t; }   // 一下扣掉的（>0.8）：残影从掉之前的位置开始、重新计 0.6s；跑动的小幅持续消耗不重置计时
    if (st >= m.g) m.g = st; else if (t - m.at > STB.hold) m.g = Math.max(st, m.g - (t - m.t) * 120);   // 停留 0.6s 后快速收回
    m.last = st; m.t = t;
    const ST = (PH.game && PH.game.ST) || { fat0: 25, dunk: 7 }, fx = (v) => x + Math.round((w * v) / 100);
    c.fillStyle = '#15101f'; c.fillRect(x - 1, y - 1, w + 2, h + 2);
    c.fillStyle = '#3a3346'; c.fillRect(x, y, w, h);
    const low = st < 25, mid = st <= 50, col = low ? '#ff4a3a' : mid ? '#ff9a2a' : st > 75 ? '#5fe05a' : '#c8e04a', hi = low ? '#ffa89a' : mid ? '#ffd08a' : '#c8ffb0';
    const f = Math.round((w * st) / 100), gf = Math.round((w * m.g) / 100);
    if (gf > f) { c.fillStyle = low ? '#ffb0a6' : mid ? '#ffd9a8' : '#e6ffd8'; c.globalAlpha = 0.85; c.fillRect(x + f, y, gf - f, h); c.globalAlpha = 1; }
    if (f > 0) { c.globalAlpha = low ? 0.72 + 0.28 * Math.sin(t * 9) : 1; c.fillStyle = col; c.fillRect(x, y, f, h); c.fillStyle = hi; c.fillRect(x, y, f, 1); c.globalAlpha = 1; }
    c.fillStyle = 'rgba(21,16,31,0.7)'; for (const v of [25, 50, 75]) c.fillRect(fx(v), y, 1, h);
    const mk = (v, cc) => { if (!(v > 0 && v < 100)) return; c.fillStyle = cc; c.fillRect(fx(v), y - 2, 1, 2); c.fillRect(fx(v), y + h, 1, 1); };
    mk(ST.fat0, '#7fe0ff'); mk(ST.dunk, '#d690ff');
    return h + STB.gap;
  }
  PH.stamBar = stamBar; PH.stamBar.STB = STB;

  // ---------- 骨架 ----------
  const lerpN = (a, b, u) => a + (b - a) * u;
  function layReachRim(pl, T, a) {
    const sideScoop = a.lsv === 'reach' || a.lsv === 'far';
    const scoop = a.cv ? a.cv === 'scoop' : a.side ? sideScoop :
      a.v === 'euro' || (a.v === 'normal' && (a.sty === 'tip' || a.sty === 'glide' || a.sty === 'roll' || a.sty === 'scoop'));
    const t = a.relT ?? a.t;
    const clutch = a.clutchT != null;
    if (!scoop && !clutch) return;
    const end = a.ideal;
    const start = clutch ? lerpN(a.clutchT, end, 0.56) : end * 0.33;
    const ease = (v) => { const u = Math.max(0, Math.min(1, v)); return u * u * (3 - 2 * u); };
    const w = ease((t - start) / Math.max(0.05, (end - start) * 0.78))
      * (clutch ? 1 : 1 - ease((t - end - 0.015) / 0.065))
      * (a.released ? 1 - ease((a.t - t - 0.025) / 0.19) : 1);
    if (w <= 0) return;
    T.lean += 0.19 * w;
    const left = a.hand < 0, k = left ? 'L' : 'R', s = left ? -1 : 1, arm = 'a' + k;
    T['reach' + k] += (clutch ? 0.34 : 0.44) * w;
    const sh = rig(pl, T)['sh' + k], f = pl.face + (T.yaw || 0);
    const dx = HOOP.x - sh[0], dy = HOOP.y - sh[1], dz = HOOP.z + 0.18 - sh[2];
    const fwd = Math.max(0.08, dx * Math.cos(f) + dy * Math.sin(f)), lat = dx * Math.sin(f) - dy * Math.cos(f);
    const p = Math.atan2(fwd, -dz) - 0.04;
    const q = Math.max(-0.8, Math.min(0.85, 1.35 * Math.atan2(s * lat, Math.hypot(fwd, dz))));
    T[arm + 'p'] = lerpN(T[arm + 'p'], p, w * 0.94);
    T[arm + 'q'] = lerpN(T[arm + 'q'], q, w * 0.94);
    T[arm + 'e'] = lerpN(T[arm + 'e'], 0.08, w);
  }

  function gripArm(k, side, end, gathering, bounded = false, atContact = false, elbowGuide) {
    const sh = k['sh' + side], el = k['el' + side], hand = k['hand' + side];
    const diff = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
    const axis = diff(end, sh), d0 = Math.hypot(...axis);
    if (d0 < 0.001) return;
    const v = axis.map((x) => x / d0), upper = diff(el, sh);
    let ua = Math.hypot(...upper), fa = Math.hypot(...diff(hand, el));
    // 横移抢散球时手可能收回到肩内。两段手臂折到极限仍相差一截，不能靠拉长前臂去贴球。
    const d = bounded ? Math.max(Math.abs(ua - fa), Math.min(d0, (ua + fa) * (atContact ? 1 : 0.99))) : gathering ? Math.min(d0, (ua + fa) * 1.04) : d0;
    if (d !== d0) end = sh.map((x, i) => x + v[i] * d);
    const reach = atContact ? 1 : Math.max(1, d / ((ua + fa) * 0.99)); ua *= reach; fa *= reach;
    const along = Math.max(-ua, Math.min(ua, (d * d + ua * ua - fa * fa) / (2 * d)));
    const perp = (a) => { const t = dot(a, v); return a.map((x, i) => x - t * v[i]); };
    let bend = perp(elbowGuide || upper), n = Math.hypot(...bend);
    if (n < 0.001) { bend = perp(Math.abs(v[2]) < 0.9 ? [0, 0, -1] : [0, -1, 0]); n = Math.hypot(...bend); }
    const h = Math.sqrt(Math.max(0, ua * ua - along * along)), fg = diff(k['fg' + side], hand);
    k['el' + side] = sh.map((x, i) => x + v[i] * along + bend[i] * h / n);
    k['hand' + side] = end; k['fg' + side] = end.map((x, i) => x + fg[i]);
  }
  function finishGrip(k, pl, fitted = false) {
    const g = pl.grip, fwd = pl.face + (pl.pose.yaw || 0);
    const w = g.right, both = 4 * w * (1 - w), L = k.handL, R = k.handR;
    const across = R.map((x, i) => x - L[i]), d = Math.hypot(...across);
    const axis = d > 0.02 ? across.map((x) => x / d) : [Math.sin(fwd), -Math.cos(fwd), 0];
    const side = w >= 0.5 ? 'R' : 'L', hand = k['hand' + side], el = k['el' + side];
    const palm = g.dunk ? hand.map((x, i) => x - el[i]) : [0, 0, 1], n = Math.hypot(...palm) || 1;
    const natural = L.map((x, i) => lerpN(x, R[i], w) + 0.105 * (1 - both) * palm[i] / n);
    const rim = [pl.gripRimX ?? HOOP.x, pl.gripRimY ?? HOOP.y, HOOP.z + BALL_R + 0.045];
    let center = natural.map((x, i) => lerpN(x, rim[i], g.rim));
    // 以出手肩和两段臂长为准向上送球，不改变起跳。后面仍由同一套握球约束限制手腕和球心。
    if (g.high && fitted) {
      const sh = k['sh' + side];
      const span = distance3(sh, el) + distance3(el, hand);
      const lift = Math.max(0, sh[2] + span * .90 + .105 - center[2]);
      center[2] += Math.min(.36, lift) * g.high * (1 - both);
    }
    // 收步高举先移动球心，再由同一套臂长限制反解双掌，低拍回手仍经过下面的合球曲线。
    if (g.carry && both>.01) {
      const sh=k[g.side<0?'shL':'shR'], fx=Math.cos(fwd), fy=Math.sin(fwd);
      const high=[sh[0]+fx*.38,sh[1]+fy*.38,sh[2]+.18];
      const mix=g.carry*g.carry*(3-2*g.carry)*both;
      center=center.map((x,i)=>lerpN(x,high[i],mix));
    }
    const a = g.gather;
    if (a) {
      const fx = Math.cos(pl.face), fy = Math.sin(pl.face);
      const start = [pl.x + fx * a.fwd + fy * a.lat, pl.y + fy * a.fwd - fx * a.lat, a.z];
      center = center.map((x, i) => lerpN(start[i], x, a.mix));
    }
    const hands = [['L', L, -1, 1 - w], ['R', R, 1, w]];
    const offset = sign => g.pb ? [sign * 0.084 * Math.sin(fwd), -sign * 0.084 * Math.cos(fwd), -0.072] :
      palm.map((x, i) => 0.108 * (sign * both * axis[i] - (1 - both) * x / n));
    const reachOf = (s, hd) => .99 * (distance3(k['sh'+s], k['el'+s]) + distance3(k['el'+s], hd));
    // 先按球员的真实肩位和臂长限制球心，再反解肘腕。双手持球要同时够到球的两侧。
    // 低拍尚未弹起时手可以先迎球，不把地上的球一帧吸到腰间。
    const bounce = fitted && a && a.z < pl.h * 0.38 && a.mix < 0.65;
    if (fitted && !bounce || g.dunk && g.rim > 0 && !a) {
      for (let pass = 0; pass < (fitted ? 4 : 2); pass++) for (const [s, hd, sign, weight] of hands) {
        if (weight < 0.4) continue;
        const sh = k['sh' + s], off = offset(sign), reach = reachOf(s, hd);
        const dir = center.map((x, i) => x + off[i] - sh[i]), dist = Math.hypot(...dir);
        if (dist > reach) center = dir.map((x, i) => sh[i] - off[i] + x * reach / dist);
      }
      // 只在双手向筐心送球损失高度时沿近沿收回。先留出筐内余量，再按两肩各自的臂长取较低的可达高度。
      if (g.near && center[2] < HOOP.z + .04) {
        const dx = pl.x - center[0], dy = pl.y - center[1], dist = Math.hypot(dx, dy);
        const room = g.near - Math.hypot(center[0] - rim[0], center[1] - rim[1]);
        const need = Math.min(1, (HOOP.z + .04 - center[2]) / .04);
        const shift = g.rim * need * need * (3 - 2*need) * Math.min(Math.max(0, room), dist) / (dist || 1);
        const x = center[0] + dx * shift, y = center[1] + dy * shift;
        let height = rim[2];
        for (const [s, hd, sign] of hands) {
          const sh = k['sh' + s], off = offset(sign), arm = reachOf(s, hd);
          const span = (x + off[0] - sh[0])**2 + (y + off[1] - sh[1])**2;
          if (span >= arm * arm) { height = -Infinity; break; }
          height = Math.min(height, sh[2] - off[2] + Math.sqrt(arm * arm - span));
        }
        if (height > center[2] && shift > 0) center = [x, y, lerpN(center[2], height, g.rim)];
      }
    }
    for (const [s, hd, sign, weight] of hands) {
      const f = Math.min(1, weight * 2) * g.fade;
      if (f === 0 || (!g.rim && !both && !a && !g.high)) continue;
      const wArm = a && !fitted ? f * (0.4 + 0.6 * a.mix) : f;
      const off = offset(sign), end = center.map((x, i) => lerpN(hd[i], x + off[i], wArm));
      gripArm(k, s, end, !!a, fitted || !!g.oop || g.dunk && g.rim > 0 && !a, fitted);
    }
    k.ball = center;
  }
  // 试探步当前这一帧的脚位与重心偏移（世界坐标；位置按起步朝向的局部坐标存，5V5 换视角也对）
  function jabPose(pl, pose = pl.pose) {
    const back = pose?.stepFake, JF = back || pl.jabFoot;
    if (!JF || !back && (!pl.action || pl.action !== JF.a)) return null;
    const u = back ? back.u : Math.max(0, Math.min(1, JF.a.t / JF.a.T)), sm = (x) => x * x * (3 - 2 * x);
    const e = u < JF.o ? sm(u / JF.o) : u > 1 - JF.i ? sm((1 - u) / JF.i) : 1;
    const f = back ? pl.face + JF.f : JF.f;
    const c = Math.cos(f), s = Math.sin(f), W = (v) => [pl.x + v[0] * c - v[1] * s, pl.y + v[0] * s + v[1] * c];
    const pv = W(JF.pv), h0 = W(JF.h), h1 = W(JF.e), vx = h1[0] - h0[0], vy = h1[1] - h0[1], L = Math.hypot(vx, vy) || 1;
    return { e, ps: JF.ps, ss: JF.ss, pv, st: [h0[0] + vx * e, h0[1] + vy * e], mx: vx * JF.sh * e, my: vy * JF.sh * e, dx: vx / L, dy: vy / L,
      ux: (JF.ln || 0) * e, sink: (JF.sk || 0) * e, lift: (JF.lf || 0) * 4 * e * (1 - e) };
  }
  function fitLimb(k, root, joint, tip, extra, upper, lower) {
    const start = k[root], end = k[tip], elbow = k[joint];
    let axis = end.map((v, i) => v - start[i]), d0 = Math.hypot(...axis);
    if (d0 < 0.0001) { axis = [0, 0, -1]; d0 = 1; }
    const v = axis.map(x => x / d0), d = Math.max(Math.abs(upper - lower) + 0.0001, Math.min(distance3(start, end), upper + lower - 0.0001));
    const along = (d * d + upper * upper - lower * lower) / (2 * d);
    const perp = a => { const dot = a.reduce((sum, x, i) => sum + x * v[i], 0); return a.map((x, i) => x - dot * v[i]); };
    let bend = perp(elbow.map((x, i) => x - start[i])), n = Math.hypot(...bend);
    if (n < 0.0001) { bend = perp(Math.abs(v[2]) < 0.9 ? [0, 0, -1] : [0, -1, 0]); n = Math.hypot(...bend); }
    const height = Math.sqrt(Math.max(0, upper * upper - along * along));
    const target = start.map((x, i) => x + v[i] * d);
    k[joint] = start.map((x, i) => x + v[i] * along + bend[i] * height / n);
    k[tip] = target;
    k[extra] = k[extra].map((x, i) => x + target[i] - end[i]);
  }
  function distance3(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

  function rig(pl, P = pl.pose, grip = true, body) {
    // 跳投时判定、持球与画面采同一副手。传入预测姿势或明确关闭持球约束时，仍用原比赛骨架。
    if (grip && !body && P === pl.pose && (P.shotSupport || P.hookGrip)) return visualRig(pl);
    // 卡通化体型：身高差放大 1.7 倍，宽度/臂展按球员体型
    const C = pl.col || {}, bw = C.bw || 1, wg = C.wing || 1;
    const height = body ? body.height * (pl.h / body.baseHeight) : pl.h;
    const Hh = 1 + (height / 1.95 - 1) * (body ? 1.55 : 1.7);
    // 骨架决定关节位置。全身像的头部外轮廓在 uniformCut 按肩宽和身高换算。
    const legs = body ? 0.95 * body.legs : 1, armLength = body ? 0.94 * body.arm : wg, fb = Math.max(0.6, 1 + 1.5 * (bw - 1));
    const th = 0.41 * Hh * legs, sh = th, to = 0.48 * Hh - 0.82 * Hh * (legs - 1), ua0 = 0.28 * Hh * armLength, fa0 = 0.26 * Hh * armLength;
    const hw = 0.12 * Hh * (body ? body.hip : 0.5 + 0.5 * fb), sw = 0.21 * Hh * (body ? body.shoulder : 0.55 + 0.45 * fb);
    function leg(side, a, b, s) {
      const hip = [side * hw, 0, 0];
      const knee = [hip[0] + side * Math.sin(s) * th, Math.sin(a) * Math.cos(s) * th, -Math.cos(a) * Math.cos(s) * th];
      const a2 = a - b;
      const foot = [knee[0] + side * Math.sin(s) * 0.4 * sh, knee[1] + Math.sin(a2) * sh, knee[2] - Math.cos(a2) * sh];
      const toe = [foot[0], foot[1] + 0.2 * Hh, foot[2]];
      return [hip, knee, foot, toe];
    }
    const L = leg(-1, P.lA, P.lB, P.lS), R = leg(1, P.rA, P.rB, P.rS);
    // 两段式 IK：髋固定、脚落点给定，膝盖沿原本的弯曲方向自然弯（整条腿从髋摆动，不是小腿绕膝画圈）
    function bendKnee(hip, knee, foot, a, b) {
      const radius = Math.sqrt(Math.max(0, Math.pow((a + b) * 0.999, 2) - Math.pow(foot[2] - hip[2], 2))), horizontal = Math.hypot(foot[0] - hip[0], foot[1] - hip[1]);
      if (horizontal > radius) {
        foot[0] = hip[0] + (foot[0] - hip[0]) * radius / horizontal;
        foot[1] = hip[1] + (foot[1] - hip[1]) * radius / horizontal;
      }
      const d = foot.map((v, i) => v - hip[i]), n0 = Math.hypot(...d) || 1e-6, u = d.map((v) => v / n0), L = Math.min(n0, (a + b) * 0.999);
      const k = knee.map((v, i) => v - hip[i]), kd = k[0] * u[0] + k[1] * u[1] + k[2] * u[2];
      let w = k.map((v, i) => v - kd * u[i]), wn = Math.hypot(...w);
      if (wn < 1e-6) { w = [0, 1, 0].map((v, i) => v - u[1] * u[i]); wn = Math.hypot(...w) || 1; }
      const along = (a * a - b * b + L * L) / (2 * L), up = Math.sqrt(Math.max(0, a * a - along * along));
      return hip.map((v, i) => v + u[i] * along + w[i] / wn * up);
    }
    // 卡通弹簧：sq < 1 压扁变宽，> 1 拉长变窄；脚底保持贴地
    const stride = P.laneW || 0, sy = lerpN(pl.sq || 1, 1, stride), sxk = 1 + (1 - sy) * 0.9;
    let pelZ = (-Math.min(L[2][2], R[2][2]) + 0.06 * Hh) * sy + pl.z + (P.bob || 0) * Hh;
    const bz = GT.bz(pl) / sy;
    if (stride > 0) {
      // 已经落地的鞋钉在地上。按这名球员的实际腿长下沉髋，让膝微弯；不把够不着的鞋往胯下拖。
      const floor = pl.z + 0.06 * Hh, span = th + sh;
      let height = span * P.laneHip;
      for (const [sd, sign] of [['L', -1], ['R', 1]]) {
        const dx = P['foot' + sd + 'X'] / sxk - sign * hw, dy = P['foot' + sd + 'Y'];
        height = Math.min(height, P['foot' + sd + 'Z'] + Math.sqrt(Math.max(0, (span * 0.988) ** 2 - dx * dx - dy * dy)) * sy);
      }
      pelZ = lerpN(pelZ, floor + height, stride);
    }
    const post = !stride && pl.anim === 'post' && P.footPost > 0.001 ? P.footPost : 0;
    // 收步只在有支撑时锁脚。腾空后保留原来的髋高和出手点，允许脚踝随膝盖伸展下落。
    if ((P.shotPhase == null || P.passHands?.dish) && P.footShot>0 && !stride) {
      const center=(R[2][1]+L[2][1])*.5, span=.13*Hh;
      for (const l of [L,R]) {
        const foot=l[2], half=foot[1]-center;
        foot[0]=lerpN(foot[0],l[0][0],.47*P.footShot);
        foot[1]=lerpN(foot[1],center+span*Math.tanh(half/span),P.footShot);
        // 收步压短踝间距后，膝尖仍在髋踝连线前方，避免改传落地时反向折膝。
        l[1][1]=Math.max(l[1][1], .5*foot[1]+.08*Hh);
        l[1]=bendKnee(l[0],l[1],foot,th,sh);
        l[3]=[foot[0],foot[1]+.2*Hh,foot[2]];
      }
    }
    const freeJump = pl.z > 0 && ((pl.anim === 'shoot' && P.shotPhase == null) || P.passHands?.dish)
      && P.shotLegs && P.shotLegs !== 'keep';
    if (!stride && !post && !P.spinW && (freeJump || P.postFadeFeet)) {
      const left = P.lA - P.lB*.5, right = P.rA - P.rB*.5;
      const pull = P.shotLegs === 'stride' || P.shotLegs === 'bow' || P.shotLegs === 'brake';
      const move = P.shotLegs === 'moving';
      // 以实际离地高度控制伸膝与落地回收，防止提前/延迟出手把空中动作截断。
      const u = Math.min(1, pl.z / (.32*Hh));
      const rise = u*u*(3-2*u), w = P.postFadeFeet || rise;
      const center = (left+right)*.5;
      const sweep = (pull ? .095 : 0) + (move ? .29 : pull ? .08 : .19)*Math.tanh(center/.24);
      const split = (P.postFadeFeet ? .018 : move ? .066 : .042)*Math.tanh((right-left)/.26);
      for (const l of [L,R]) {
        const side = l === R ? 1 : -1, bend = side > 0 ? P.rB : P.lB, spread = side > 0 ? P.rS : P.lS;
        // 运后顺势送脚，前脚略领先。两个膝盖顺脚尖向前，不再绕着固定脚踝向外翻。
        const flex = pull ? .115 + .19*Math.tanh(bend/.87) : move ? .12 + .48*Math.tanh(bend/1.1) :
          bend < .32 ? bend : .32 + .13*Math.tanh((bend-.32)/.13);
        const gap = P.postFadeFeet ? -.04 : pull ? .035*Math.tanh(spread/.11) : move ? .115*Math.tanh(spread/.19) : .13*Math.tanh(spread/.14);
        const mid = sweep + side*split, target = leg(side,mid+.5*flex,flex,gap);
        // 背身后仰的腰胯高度已由原跨步确定。下落时两只鞋同时找地，保留后坐和前摆。
        if (P.postFadeFeet) target[2][2] = lerpN((pl.z+.06*Hh-pelZ)/sy,target[2][2],rise);
        const foot = l[2].map((v,i)=>lerpN(v,target[2][i],w));
        const knee = l[1].map((v,i)=>lerpN(v,target[1][i],w));
        l[1] = bendKnee(l[0],knee,foot,th,sh);
        l[2] = foot;
        const pitch = Math.min(rise*(.23-.075*Math.tanh(mid*6)), Math.max(0,(pelZ+foot[2]*sy-.055*Hh)/(.2*Hh)));
        l[3] = [foot[0],foot[1]+Math.cos(pitch)*.2*Hh,foot[2]-Math.sin(pitch)*.2*Hh/sy];
      }
    }
    const glide = !stride && !post && !pl.hasBall && (pl.anim === 'def' || pl.anim === 'run' || pl.anim === 'idle') ? (P.footGlide || 0)*(1-(P.postFadeFeet||0)) : 0;
    if (stride > 0 || P.crab > 0.001 || post > 0 || glide > 0) {
      for (const [side, leg] of [['L', L], ['R', R]]) {
        const sign = side === 'R' ? 1 : -1;
        const swing = !stride && (post || pl.anim === 'def') ? Math.max(0, sign * (P.footSwing || 0)) : 0;
        // 背打沿用本人的胯宽、蹲姿和横移开合，只补短迈和落地，不挪髋或持球手。
        const target = post ? [leg[2][0], leg[2][1] + sign * P.footStep, (swing + pl.z + 0.06 * Hh - pelZ) / sy]
          : [(P['foot' + side + 'X'] || 0) / sxk, P['foot' + side + 'Y'] || 0, ((P['foot' + side + 'Z'] || 0) + pl.z + 0.06 * Hh - pelZ) / sy];
        const weight = stride || post || glide || P.crab;
        const foot = leg[2].map((v, i) => lerpN(v, target[i], weight));
        foot[0] -= sign * swing * 0.72 * weight / sxk;
        const toe = stride * (P['laneToe' + side] || 0) + glide * (P['footToe' + side] || 0), dx = Math.sin(toe), dy = Math.cos(toe);
        // 膝盖朝鞋尖屈伸。不能直接沿侧向扳开膝关节。
        const knee = stride ? [leg[0][0] + dx * th, dy * th, -0.5 * th] : leg[1];
        if (glide) {
          knee[0] = lerpN(knee[0], leg[0][0] + dx * th, glide);
          knee[1] = lerpN(knee[1], dy * th, glide);
          knee[2] = lerpN(knee[2], -0.5 * th, glide);
        }
        leg[1] = bendKnee(leg[0], knee, foot, th, sh);
        leg[2] = foot;
        const pitch = (swing * weight + glide * (P['foot' + side + 'Z'] || 0)) * 2 / Hh;
        leg[3] = [foot[0] + dx * 0.2 * Hh, foot[1] + dy * Math.cos(pitch) * 0.2 * Hh, foot[2] + Math.sin(pitch) * 0.2 * Hh / sy];
      }
    }
    if (P.spinW) {
      const w = Math.abs(P.spinW), leg = P.spinW > 0 ? R : L, other = leg === R ? L : R;
      const x = P.spinX / sxk, y = P.spinY, floor = pl.z + 0.06 * Hh;
      // 撞开或极端位移配置下，够不到的轴脚允许松开，不为锁脚把整个人拉到地面。
      const span = th + sh, maxHip = floor + sy * Math.max(span * 0.55, Math.sqrt(Math.max(0, (span * 0.99) ** 2 - (x - leg[0][0]) ** 2 - y * y)));
      pelZ = lerpN(pelZ, Math.min(pelZ, maxHip), w);
      const gz = (floor - pelZ) / sy;
      for (const l of [leg, other]) {
        const f = l[2], target = l === leg ? [lerpN(f[0], x, w), lerpN(f[1], y, w), lerpN(f[2], gz, w)] : [f[0], f[1], Math.max(gz, f[2])];
        l[1] = bendKnee(l[0], l[1], target, th, sh); l[2] = target; l[3] = [target[0], target[1] + 0.2 * Hh, target[2]];
      }
    }
    const load = pl.z <= .01 && (pl.anim === 'def' || pl.anim === 'idle' || pl.anim === 'run') && P.weightShift;
    const lean = P.lean + (P.pocketLean || 0) + (load ? .115 * load.front : 0);
    const tilt = (P.tilt || 0) + (P.pocketSway || 0) + (load ? .16 * load.side : 0);
    const sl = Math.sin(lean), cl = Math.cos(lean);
    const ti = Math.sin(tilt), tc = Math.cos(tilt);
    const chest = [ti * to, sl * to, cl * tc * to + bz];
    const hn = to + 0.29 * Hh;
    const head = [ti * hn, sl * hn, cl * tc * hn + bz * 0.8];
    function arm(side, p, q, e) {
      // 美卡式拉伸：盖帽 / 抢断瞬间手臂可以拉长去够球
      const ks = Math.min(1.6, ((pl.armS && pl.armS[side < 0 ? 0 : 1]) || 1) * (P[side < 0 ? 'reachL' : 'reachR'] || 1)), ua = ua0 * ks, fa = fa0 * ks;
      const s0 = [chest[0] + side * sw * tc, chest[1], chest[2] - 0.03 - side * sw * ti];
      const el = [s0[0] + side * Math.sin(q) * ua, s0[1] + Math.sin(p) * Math.cos(q) * ua, s0[2] - Math.cos(p) * Math.cos(q) * ua];
      const p2 = p + e, q2 = q * 0.4 + (P[side < 0 ? 'aLf' : 'aRf'] || 0);   // aLf/aRf：小臂额外横摆（横搭在脸前看表）
      const hd = [el[0] + side * Math.sin(q2) * fa, el[1] + Math.sin(p2) * Math.cos(q2) * fa, el[2] - Math.cos(p2) * Math.cos(q2) * fa];
      return [s0, el, hd];
    }
    const AL = arm(-1, P.aLp, P.aLq, P.aLe), AR = arm(1, P.aRp, P.aRq, P.aRe);
    const fing = (A, f) => { const d = [A[2][0] - A[1][0], A[2][1] - A[1][1], A[2][2] - A[1][2]], n = Math.hypot(d[0], d[1], d[2]) || 1, L = (0.075 + 0.03 * f) * Hh * (body ? body.hand : 1);
      const u = [d[0] / n, d[1] / n, d[2] / n], w = [u[0] * 0.25, 0.75, -0.66], m = Math.hypot(w[0], w[1], w[2]), c = [lerpN(u[0], w[0] / m, f), lerpN(u[1], w[1] / m, f), lerpN(u[2], w[2] / m, f)];
      return [A[2][0] + c[0] * L, A[2][1] + c[1] * L, A[2][2] + c[2] * L]; };
    const fa_ = pl.face + ((P && P.yaw) || 0), fx = Math.cos(fa_), fy = Math.sin(fa_), rx = fy, ry = -fx;
    const tw = (v) => [pl.x + rx * v[0] * sxk + fx * v[1], pl.y + ry * v[0] * sxk + fy * v[1], pelZ + v[2] * sy];
    const k = {
      hipL: tw(L[0]), kneeL: tw(L[1]), footL: tw(L[2]), toeL: tw(L[3]),
      hipR: tw(R[0]), kneeR: tw(R[1]), footR: tw(R[2]), toeR: tw(R[3]),
      pelvis: tw([0, 0, 0]), chest: tw(chest), head: tw(head),
      shL: tw(AL[0]), elL: tw(AL[1]), handL: tw(AL[2]),
      shR: tw(AR[0]), elR: tw(AR[1]), handR: tw(AR[2]),
      // V4.0 手指段：沿前臂延长；投篮压腕（pose.flR/flL）时朝前下方弯（鹅颈）
      fgL: tw(fing(AL, P.flL || 0)), fgR: tw(fing(AR, P.flR || 0)),
    };
    // 脚印留在球场上，按躯干真正偏移后两条腿的可达长度重新解膝。
    const sway = stride && P.postSway;
    const radial = sway ? Math.hypot(pl.x-HOOP.x,pl.y-HOOP.y)||1 : 1;
    const hipX = sway ? sway*(HOOP.y-pl.y)/radial : 0;
    const hipY = sway ? sway*(pl.x-HOOP.x)/radial : 0;
    if (load || sway) {
      // 步态先定脚印。弹伸可能令原脚踝超出腿长，先复原 visualRig 最终会画出的鞋位。
      const span = th + sh - .0001;
      for (const s of ['L','R']) {
        if (distance3(k['hip'+s], k['foot'+s]) > span)
          fitLimb(k, 'hip'+s, 'knee'+s, 'foot'+s, 'toe'+s, th, sh);
      }
      // 承重脚还在摆动时不提前压过去，着地后髋偏向该腿。伸直的拖后腿决定最低下沉量。
      const lift = (k.footR[2] - k.footL[2]) * Math.sign(load?.plant || 0);
      const plant = (load?.plant || 0) * Math.max(0, 1 - Math.max(0, lift) / (.08 * Hh));
      const side = load ? Hh * (.059 * load.side + .032 * plant) : 0, front = load ? Hh * .046 * load.front : 0;
      const dx = sway ? hipX : rx * side + fx * front, dy = sway ? hipY : ry * side + fy * front;
      let drop = load ? load.sink * Hh * (1 - .35 * (P.crab || 0)) : 0;
      for (const s of ['L','R']) {
        const hip = k['hip'+s], foot = k['foot'+s];
        const reach = Math.sqrt(Math.max(0, (span * .999) ** 2 - (hip[0]+dx-foot[0])**2 - (hip[1]+dy-foot[1])**2));
        drop = Math.max(drop, hip[2] - foot[2] - reach);
      }
      for (const n of ['hipL','hipR','pelvis','chest','head','shL','shR','elL','elR','handL','handR','fgL','fgR']) {
        k[n][0] += dx; k[n][1] += dy; k[n][2] -= drop;
      }
      for (const s of ['L','R']) {
        const knee = k['knee'+s];
        knee[0] += .5*dx; knee[1] += .5*dy; knee[2] -= .5*drop;
        k['knee'+s] = bendKnee(k['hip'+s], knee, k['foot'+s], th, sh);
      }
    }
    // 捞两鞋之间的低球要先屈髋坐后，不把球员根节点或脚底拉去球位。
    if (P.scoopBack > 0.001 || P.stealDrive) {
      // 抢断向跨出的脚转移重心，鞋和碰撞位置不随手移动。
      const back = ((P.scoopBack || 0) - (P.stealDrive || 0)) * Hh;
      for (const n of ['hipL', 'hipR', 'pelvis', 'chest', 'head', 'shL', 'shR', 'elL', 'elR', 'handL', 'handR', 'fgL', 'fgR']) {
        k[n][0] -= fx * back; k[n][1] -= fy * back;
      }
      for (const s of ['L', 'R']) k['knee' + s] = bendKnee(k['hip' + s], k['knee' + s], k['foot' + s], th, sh);
    }
    // 改传时脚和髋保留原投篮 / 冲筐方向，肩带、胸和双臂绕髋转向接球人。
    const torsoTurn = upperTurn(P);
    if (torsoTurn) {
      const c = Math.cos(torsoTurn), s = Math.sin(torsoTurn);
      for (const n of ['chest', 'head', 'shL', 'shR', 'elL', 'elR', 'handL', 'handR', 'fgL', 'fgR']) {
        const q = k[n], x = q[0] - (pl.x+hipX), y = q[1] - (pl.y+hipY);
        q[0] = pl.x+hipX + c * x - s * y; q[1] = pl.y+hipY + s * x + c * y;
      }
    }
    if (pl.stealFoot && !pl.stealFoot.sampling) {
      const side = pl.stealFoot.side, foot = k['foot' + side], planted = pl.stealFoot.pos;
      k['toe' + side] = k['toe' + side].map((v, i) => v + planted[i] - foot[i]);
      k['foot' + side] = planted.slice();
    }
    // 试探步：中枢脚钉在原地，另一只脚朝摇杆方向大步迈出再收回，上身跟着压过去（位置存成相对起步朝向的局部坐标，5V5 换视角也对）
    const J = jabPose(pl, P);
    if (J) {
      // 试探步：中枢脚钉住，迈出去那只脚贴着地面滑出去、踩实；胯往下沉、往迈步方向压，上身再多压一点，重心明显落到迈出去那只脚上
      for (const n in k) if (!/^(foot|toe)/.test(n)) { const up = /^(chest|head|sh|el|hand|fg|ball)/.test(n) ? J.ux : 0; k[n][0] += J.mx + J.dx * up; k[n][1] += J.my + J.dy * up; k[n][2] -= J.sink * Hh; }
      const fz = pl.z + 0.06 * Hh;
      const put = (sd, xy, z) => { const f = k['foot' + sd], t = [xy[0], xy[1], z]; k['toe' + sd] = k['toe' + sd].map((v, i) => v + t[i] - f[i]); k['foot' + sd] = t; fitLimb(k, 'hip' + sd, 'knee' + sd, 'foot' + sd, 'toe' + sd, th, sh); };
      put(J.ps, J.pv, fz);
      put(J.ss, J.st, fz + J.lift * Hh);
    }
    if (grip && P === pl.pose && pl.grip) finishGrip(k, pl);
    if (grip && P === pl.pose && P.passHands) {
      for (const side of ['L', 'R']) gripArm(k, side, P.passHands[side], false, !!(P.passHands.intercept || P.passHands.lane5 || P.passHands.oop || P.passHands.loose || P.passHands.secured));
    }
    if (P.stealHand) stealArm(k, pl, P.stealHand);
    if (grip && P === pl.pose && P.ftHand) gripArm(k, P.ftHand.side, P.ftHand.target, false, true);
    return k;
  }
  PH.rig = rig;
  const upperTurn = P => P.dishTwist || P.laneTwist || P.stripTwist || P.stealTwist || (P.showBall?.twist ?? (P.lookTwist || P.pocketTurn || 0));
  const torsoYaw = PH.torsoYaw = p => p.face + (p.pose.yaw || 0) + upperTurn(p.pose);
  PH.headYaw = p => torsoYaw(p) + (p.pose.dishLook ?? p.pose.stripLook ?? p.pose.shotLook ?? p.pose.neckYaw ?? 0);
  PH.jabPose = jabPose;
  PH.footTarget = (pl, side) => visualRig(pl)['foot' + side];

  // 双手贴球后只剩绕肩腕轴的自由度。沿这个圆转肘，肩、掌、球心和两段臂长都不变。
  function turnShotElbow(k, side, f, angle, align=0, guide=false, from=null) {
    const sh = k['sh'+side], hand = k['hand'+side], el = k['el'+side];
    const d = distance3(sh,hand);
    if (d < .001) return;
    const axis = hand.map((x,i) => (x-sh[i])/d), arm = el.map((x,i) => x-sh[i]);
    const along = arm[0]*axis[0] + arm[1]*axis[1] + arm[2]*axis[2];
    const radius = arm.map((x,i) => x-along*axis[i]), r = Math.hypot(...radius);
    if (r < .001) return;
    const [x,y,z] = axis, [a,b,c] = radius, tangent = [y*c-z*b, z*a-x*c, x*b-y*a];
    const sign = side === 'R' ? 1 : -1, ox = sign*Math.sin(f), oy = -sign*Math.cos(f);
    // 辅助手高举时可能转过最外侧。沿切线投影平滑减小转幅，避免突然换向。
    const outward = (tangent[0]*ox + tangent[1]*oy) / r;
    let turn = angle * Math.max(-1, Math.min(1, outward*1.6));
    if (angle < 0) {
      // 按最大弧长限制内收，双肘各自在胸前留出半个肘宽。
      const space = (el[0]-(k.shL[0]+k.shR[0])*.5)*ox + (el[1]-(k.shL[1]+k.shR[1])*.5)*oy - .05;
      turn = Math.sign(turn) * Math.min(Math.abs(turn), Math.max(0,space)/r);
    }
    if (align>0) {
      // 收球和随挥骨架的肘向不同。沿肩腕轴连续转向朝前下方的肘尖，辅手从脸外经过。
      // 从肩膀正前方沿最短弧搬运下垂方向，低位收球时也不会与肩掌方向平行而翻肘。
      const sideBias=guide ? .54 : .16, fx=Math.cos(f), fy=Math.sin(f);
      const projection=(sideBias*(ox*x+oy*y)-z)/Math.max(.001,1+fx*x+fy*y);
      const pole=from || [sideBias*ox-projection*(x+fx),sideBias*oy-projection*(y+fy),-1-projection*z];
      const dot=v=>v[0]*pole[0]+v[1]*pole[1]+v[2]*pole[2];
      const to=Math.atan2(dot(tangent),dot(radius));
      turn=lerpN(turn,to-angle*sign,align);
    }
    const co = Math.cos(turn)-1, si = Math.sin(turn);
    k['el'+side] = el.map((v,i) => v + radius[i]*co + tangent[i]*si);
  }
  // 勾手从双掌合球开始，辅手离球后留在防守侧。外侧手绕肩上举，压腕时再跨过头侧。
  function supportHook(k,p,q) {
    const {side,up,roll,arc,mix,fade}=q, main=side>0?'R':'L', guide=side>0?'L':'R';
    const f=torsoYaw(p), c=Math.cos(f), s=Math.sin(f), scale=p.h/1.95;
    const move=(a,x,y,z)=>[a[0]+side*s*x+c*y,a[1]-side*c*x+s*y,a[2]+z];
    const blend=(a,b,w)=>a.map((v,i)=>lerpN(v,b[i],w));
    const sh=k['sh'+main], el=k['el'+main], length=distance3(sh,el)+distance3(el,k['hand'+main]);
    const open=Math.sin(Math.PI*up), spread=arc*open + .19*up - .23*roll;
    const forward=.48-.31*up+.09*roll;
    const high=Math.sqrt(Math.max(0,1-spread*spread-forward*forward));
    const len=length*q.reach, arm=move(sh,len*spread,len*forward,len*high);
    const carry=move(k.chest,.045*scale,.28*scale,-.10*scale);
    const palm=move([0,0,0],.07*(1-up)+.025*up,-.028,-.10-.023*up);
    let center=blend(carry,arm.map((v,i)=>v-palm[i]),up);
    if (q.from) {
      const [x,y,z]=q.from, a=Math.sin(p.face), b=Math.cos(p.face);
      center=blend([p.x+x*a+y*b,p.y-x*b+y*a,p.z+z],center,mix);
    }
    const grip=(which,end)=>gripArm(k,which,blend(k['hand'+which],end,fade*mix),false,true,true);
    grip(main,center.map((v,i)=>v+palm[i]));
    const hand=k['hand'+main];
    // 拍球向上时允许手去迎球，收稳后以真实臂长能到的掌心为准。
    k.ball=center=blend(center,hand.map((v,i)=>v-palm[i]),mix);
    const openGuide=Math.min(1,up*2.9);
    const shield=move(k['sh'+guide],-.16*scale,.26*scale,-.08-.10*roll);
    grip(guide,blend(move(center,-.12,-.018,-.025),shield,openGuide*openGuide*(3-2*openGuide)));
    const tip=k['fg'+main], width=distance3(tip,hand);
    const wrist=move(hand,-width*(.32+.58*roll),width*.22,width*(.88-1.26*roll));
    k['fg'+main]=blend(tip,wrist,fade*up);
  }
  function holdOffset(side,f) {
    const r = (side==='R'?1:-1)*.128*Math.sin(1.76);
    return [r*Math.sin(f),-r*Math.cos(f),.128*Math.cos(1.76)];
  }
  // 宽肩或短臂够不到时，把球收近。两肩交替限制同一球心，保持真实臂长。
  function fitCenter(k,hands,center,soft=0) {
    for (const [side,offset] of hands) {
      const sh = k['sh'+side], el = k['el'+side], h = k['hand'+side];
      const arm = distance3(sh,el) + distance3(el,h);
      let reach=.99*arm;
      const axis = center.map((v,i) => v + offset[i] - sh[i]), d = Math.hypot(...axis);
      // 接球期留一点屈肘余量，避免手臂绷直时几厘米的球位差放大成手肘突跳。
      if (soft && d>.78*arm) {
        const rest=.78+.18*Math.tanh((d/arm-.78)/.18);
        reach=lerpN(Math.min(reach,d),rest*arm,soft);
      }
      if (d > reach) center = axis.map((x,i) => sh[i] + x*reach/d - offset[i]);
    }
    return center;
  }
  // 肩胛带抬起，肩、肘和手一起平移。锁骨与上下臂长度不变。
  function rotateCollar(k, side, a, turn=0) {
    const sh = k['sh'+side];
    const x = sh[0]-k.chest[0], y = sh[1]-k.chest[1], z = sh[2]-k.chest[2];
    const r = Math.hypot(x,y) || 1, scale = Math.cos(a) - z/r*Math.sin(a) - 1;
    const dz = r*Math.sin(a) + z*(Math.cos(a)-1);
    const c = Math.cos(turn), s = Math.sin(turn);
    const dx = (x*c-y*s)*(1+scale)-x, dy = (x*s+y*c)*(1+scale)-y;
    for (const v of [sh, k['el'+side], k['hand'+side], k['fg'+side]]) { v[0] += dx; v[1] += dy; v[2] += dz; }
  }
  function supportShot(k, pl) {
    const w = Math.abs(pl.pose.shotSupport), sd = Math.sign(pl.pose.shotSupport);
    const main = sd > 0 ? 'R' : 'L', guide = sd > 0 ? 'L' : 'R', f = torsoYaw(pl);
    const path = pl.pose.shotLine, roll = path?.roll || 0, dx = Math.cos(f), dy = Math.sin(f);
    // 主手托底，辅助手在球侧略低处。反解 heldShotPos 的 86/14 权重，让重建球心不漂。
    // 伸臂时辅手沿球侧向下滑，手掌始终贴在同一球面，直到真实松手才分开。
    // 接低球即投，辅手先贴近球心再向外展开，给还没直起的身体留出臂长。
    const span = .13 - .015*(1 - (pl.pose.shotGather?.mix ?? 1));
    const low = .05 + (path?.rise != null ? .045 : .026)*roll + (path?.gripDrop || 0);
    // 伸腕前辅手从球侧滑向近侧，手指朝上松开，掌根保持接触到松键。
    const back = Math.sqrt(span**2-low**2)*((path?.peel || 0)+(path?.gripTurn || 0));
    const across = sd*Math.sqrt(span**2-low**2-back**2);
    const g = [-across*dy-back*dx, across*dx-back*dy, -low];
    const m = g.map((x,i) => -(.14*x + (i === 2 ? .12 : 0)) / .86);
    if (path?.cradle) {
      const radius=lerpN(Math.hypot(...m),.132,path.cradle);
      const width=.088*path.cradle, back=.057*path.cradle;
      m[0]+=sd*dy*width-dx*back;
      m[1]-=sd*dx*width+dy*back;
      m[2]=-Math.sqrt(Math.max(0,radius**2-m[0]**2-m[1]**2));
    }
    const hands = [[main,m],[guide,g]], handoff=pl.pose.shotHandoff;
    if (handoff && pl.anim==='fake') {
      for (const [side,offset] of hands) for(let i=0;i<3;i++)
        offset[i]=lerpN(offset[i],handoff[side].palm[i],handoff.weight);
    }
    let center = path ? [k.chest[0]+path.x*dy+path.y*dx, k.chest[1]-path.x*dx+path.y*dy, k.chest[2]+path.z]
      : k['hand'+main].map((x,i) => lerpN(x,k['hand'+guide][i],.14) + (i === 2 ? .12 : 0));
    if (path?.rise != null) {
      // 双臂共同举球，辅手肩略向上跟随。伸臂在掌心还托住球时完成，离手后只压腕。
      // 弱侧前臂提到脸旁时，辅肩需一起向前送，主肩不能把辅臂拉直横在眼前。
      const lead=path.leadShoulder || 0;
      rotateCollar(k,main,w*(.15*path.rise+.14*roll+lead),sd*w*.16*path.rise);
      rotateCollar(k,guide,w*(.32*path.rise+.50*roll-lead),-sd*w*(.27*path.rise+.45*roll));
      const sh = k['sh'+main], el = k['el'+main], arm = distance3(sh,el)+distance3(el,k['hand'+main]);
      const shoulder = (sh[0]-k.chest[0])*dy-(sh[1]-k.chest[1])*dx;
      const x = lerpN(path.x,shoulder,.24), y = (.28+.88*path.finish)*arm;
      const ax = k.chest[0]+x*dy+y*dx+m[0]-sh[0], ay = k.chest[1]-x*dx+y*dy+m[1]-sh[1];
      const extension = .969-.053*(path.finish-.25);
      const z = Math.sqrt(Math.max((arm*.61)**2,(arm*extension)**2-ax*ax-ay*ay));
      const out = [sh[0]+ax-m[0], sh[1]+ay-m[1], sh[2]+z-m[2]];
      center = center.map((v,i)=>lerpN(v,out[i],roll));
    }
    if (pl.pose.shotFloor) center[2] = Math.max(center[2], pl.z + pl.pose.shotFloor);
    function clearFace() {
      // 头侧上举时给球和辅助手各留出净空。整组向胸前推出，再由肩腕的可达范围限位。
      const x = center[0]-k.head[0], y = center[1]-k.head[1], z = center[2]-k.head[2];
      const side = x*dy - y*dx;
      const guideGap = Math.sqrt(Math.max(0,.20**2-(side-across)**2-(z-low)**2));
      // 偏向惯用侧时辅臂横过脸，反侧来球则是主臂。高举时给两侧前臂留出净空。
      const crossing=clampR((sd*side-.05)/.15,0,1);
      const armGap=path?.peel!=null ? clampR((z+.10)/.20,0,1)*(1-roll**3) *
        Math.max(.175*clampR((.16-sd*side)/.12,0,1),crossing*(.255+back)) : 0;
      const clear = Math.max(Math.sqrt(Math.max(0,.25**2-side**2-z**2)),guideGap+back,armGap);
      // 贴胸上举时掌心留在肩前，避免手腕经过肩窝造成大幅折肘。
      const t=clampR((Math.abs(center[2]-k.chest[2]-.08)-.095)/.22,0,1);
      const pocket=path?.peel!=null ? .255*(1-t*t*(3-2*t)) : 0;
      const push = Math.max(0,clear-(x*dx+y*dy),pocket>0 ? pocket-((center[0]-k.chest[0])*dx+(center[1]-k.chest[1])*dy) : 0);
      center[0] += push*dx;
      center[1] += push*dy;
    }
    center = fitCenter(k,hands,center,path?.soft);
    if (pl.pose.shotElbow != null) clearFace();
    center = fitCenter(k,hands,center);
    // 宽肩或斜身时，手臂可达范围可能把球拉回脸侧，交替满足掌距和净空。
    if (path?.rise != null) for (let n=0;n<4;n++) {
      const x=center[0], y=center[1];
      clearFace();
      if (center[0]===x && center[1]===y) break;
      center = fitCenter(k,hands,center);
    }
    if (path?.cradle) k.ball=center;
    if (pl.pose.shotGather) {
      const {from:[x,y,z],mix} = pl.pose.shotGather, s = Math.sin(pl.face), c = Math.cos(pl.face);
      const start = [pl.x+s*x+c*y, pl.y-c*x+s*y, pl.z+z];
      // 球还在上升时让手去迎球，不能提前把球提到掌心。
      center = center.map((v,i) => lerpN(start[i],v,mix));
      // 低帧率撤步离球很远时，按来球侧臂长收回上一拍的残余位移。另一只手继续迎球。
      if (pl.pose.shotGather.recover) {
        const side = x < 0 ? 'L' : 'R', offset = side === main ? m : g;
        const sh = k['sh'+side], el = k['el'+side];
        const reach = .99 * (distance3(sh,el)+distance3(el,k['hand'+side]));
        const axis = center.map((v,i)=>v+offset[i]-sh[i]), d = Math.hypot(...axis);
        if (d > reach) center = axis.map((v,i)=>sh[i]+v*reach/d-offset[i]);
      }
      if (pl.pose.shotGather.hold) {
        // 假投收回时从托底转为夹住球侧，与停球姿势衔接。
        for (const [side,offset] of hands) {
          const palm = holdOffset(side,f);
          for (let i=0;i<3;i++) offset[i]=lerpN(palm[i],offset[i],mix);
        }
        center = fitCenter(k,hands,center);
      }
      k.ball = center;
    }
    for (const [side,offset] of hands) {
      const hold = side === guide && path ? Math.min(w, path.guide) : w;
      // 提前放球时手还在球侧。首个飞行步从球面向外卸力，随后由随挥接管。
      const separation=side===guide && path?.reach!=null ? 1+.07*(1-roll) : 1;
      const end = center.map((x,i) => lerpN(k['hand'+side][i],x+offset[i]*separation,hold));
      if (side===guide && path?.earlyGuide && path.withdraw<1) {
        const off=.031;
        const from=[pl.x-sd*dy*off-dx*.012, pl.y+sd*dx*off-dy*.012, pl.z-.032];
        for (let i=0;i<3;i++) end[i]=lerpN(end[i],from[i]+path.earlyGuide[i],(i===2 ? .66 : .84)*(1-path.withdraw));
      }
      // 肩到手掌沿圆弧转向篮筐。直线插值会先缩短半径，导致松手时肘部突然回折。
      if (side===main && path?.reach!=null && hold<1) {
        const sh=k['sh'+side], d=distance3(sh,end);
        const reach=lerpN(distance3(sh,k['hand'+side]),path.reach,hold);
        if (d>.001) for (let i=0;i<3;i++) end[i]=sh[i]+(end[i]-sh[i])*reach/d;
      }
      // 起手先由肩带迎球，让肘略弯。保留原本能触到的掌位和真实臂长，合球前收回额外肩差。
      if (path?.reachBall && pl.pose.shotGather) {
        const sh=k['sh'+side], el=k['el'+side], d=distance3(sh,end);
        const arm=distance3(sh,el)+distance3(el,k['hand'+side]);
        if (d>.76*arm) {
          const reach=Math.min(d,arm);
          const bend=reach-arm*(.76+.16*Math.tanh((reach/arm-.76)/.16));
          const advance=bend*path.reachBall*(1-pl.pose.shotGather.mix**3);
          const delta=end.map((x,i)=>(x-sh[i])/d);
          for (let i=0;i<3;i++) end[i]=sh[i]+reach*delta[i];
          for (const part of ['sh','el','hand','fg']) k[part+side]=k[part+side].map((v,i)=>v+advance*delta[i]);
        }
      }
      gripArm(k,side,end,false,true,true);
      if (pl.pose.shotElbow) {
        const elbow = path?.peel!=null ? clampR(pl.pose.shotElbow+(path.armTurn || 0),-.48,.65) : clampR(pl.pose.shotElbow,-.28,.42);
        const minGuide=path?.soft ? -.48+.50*path.soft*path.rise : -.48;
        const turn = side===guide ? clampR(elbow*.6+(path?.guideElbow || 0),minGuide,.65) : elbow;
        const gather=pl.pose.shotGather?.mix ?? 1;
        // 提前松球时肘部还在弯曲。手腕伸向随挥点的过程中保持同一弯肘方向，
        // 避免两套手臂姿势的投影反向时在相邻帧翻转。
        const align=side===main && path?.reach!=null ? 1 : path?.peel!=null ? hold*gather : 0;
        turnShotElbow(k,side,f,turn*hold*gather*(1-roll*.65),align,side===guide);
      }
      const take=pl.pose.shotGather;
      if (take?.arm && path?.reachBall) {
        // 沿用最后一拍运球的手位，双掌各自迎向正在回弹的球，球心仍由真实运球位置起步。
        const c=Math.cos(pl.face), s=Math.sin(pl.face);
        const local=([x,y,z])=>[s*x+c*y,-c*x+s*y,z];
        const old=part=>local(take.arm[part+side]);
        const meet=part=>old(part).map((v,i)=>lerpN(k[part+side][i],k.chest[i]+v,take.blend));
        const palm=meet('hand'), shoulder=meet('sh'), el=old('el'), h=old('hand'), sh=old('sh');
        // 运球手要从球顶绕外侧托到底，不能从球心抄近路。辅手继续由护球侧迎上来。
        if (side===main) {
          const arc=4*take.blend*(1-take.blend);
          const outside=[sd*s*.8-c*.6,-sd*c*.8-s*.6];
          const back=(palm[0]-center[0])*outside[0]+(palm[1]-center[1])*outside[1];
          const swing=arc*Math.max(0,.128-back);
          for (let i=0;i<2;i++) palm[i]+=outside[i]*swing;
        }
        const move=shoulder.map((v,i)=>v-k['sh'+side][i]);
        for (const part of ['sh','el','hand','fg']) k[part+side]=k[part+side].map((v,i)=>v+move[i]);
        gripArm(k,side,palm,false,true,true);
        turnShotElbow(k,side,f,0,take.blend,false,el.map((v,i)=>v-.5*(sh[i]+h[i])));
      }
      const hand = k['hand'+side], finger = k['fg'+side], len = distance3(hand,finger);
      // 较早离手时身体还在快速上升，辅手指尖随离球向外打开，掌心与离手点不动。
      const curl = Math.max(path?.peel || 0,path?.earlyGuide ? .28+.16*path.withdraw : path?.reach!=null ? .49 : 0), tip=.6-1.55*curl;
      // 送球末段沿球面向同侧展开手指，避免辅手指尖仍指向球心。
      const out = sd*curl;
      const dir = side === guide ? [tip*dx-out*dy,tip*dy+out*dx,Math.sqrt(1-tip*tip-out*out)] : [dx,dy,0];
      k['fg'+side] = finger.map((x,i) => lerpN(x,hand[i]+dir[i]*len,hold));
    }
  }

  // 争板以画面骨架为准。先向来球探手，够到以后沿球面滑到两侧；不拉长手臂补距离。
  function boardGrip(k, pl, board) {
    const [x,y,z] = board.center, c = Math.cos(pl.face), s = Math.sin(pl.face);
    const ball = [pl.x + s*x + c*y, pl.y - c*x + s*y, pl.z + z];
    // 高板耸肩，肩带向上转，锁骨和两段手臂保持原长。收球时随高度放下肩膀。
    const lift = Math.max(0, Math.min(1, (z / pl.h - 0.83) / 0.22));
    const down = Math.max(0, Math.min(1, (0.56 - z / pl.h) / 0.24));
    // 地板球先屈髋再探掌；球还很远时双臂留在准备位置，不隔人追着球心跑。
    const bend = pl.z <= 0.05 ? Math.max(0, Math.min(1, (0.32 - z / pl.h) / 0.19)) : 0;
    const weight = board.tipWeight ?? 1;
    const ready = board.held ? 1 : weight * Math.max(0, Math.min(1, (1.65-Math.hypot(x,y))/0.5,
      (1.65-z/pl.h)/0.28, 1-bend*Math.max(0, 1-pl.pose.lean/0.9)));
    for (const side of ['L','R']) {
      const sign = side === 'R' ? 1 : -1, guide = sign !== board.side ? board.trail : 0;
      const sh = k['sh'+side], el = k['el'+side], hd = k['hand'+side];
      if (lift > 0) {
        rotateCollar(k, side, lift * (1-guide) * .48 * weight);
      }
      const length = distance3(sh, el) + distance3(el, hd), d = distance3(sh, ball);
      if (d < 0.001) continue;
      const radius = BALL_R * 0.96;
      const toward = sh.map((v,i) => (v - ball[i]) / d);
      const outside = [sign*s, -sign*c, 0];
      const dot = outside[0]*toward[0] + outside[1]*toward[1];
      // 球面与可及范围的交线。高球刚好够到时只能用掌底托住，下降后才能真正从左右夹住。
      const along = Math.min(1, Math.max(dot, (d*d + radius*radius - length*length) / (2*d*radius)));
      const lateral = Math.sqrt((1 - along*along) / Math.max(1e-6, 1 - dot*dot));
      const end = ball.map((v,i) => v + radius * (along*toward[i] + lateral*(outside[i] - dot*toward[i])));
      // 随真实距离而不是起跳时间合手，早跳等球时也能维持准备姿势。
      const spread = Math.min(0.14, 0.48 * Math.max(0, d - length - radius));
      end[0] += outside[0]*spread; end[1] += outside[1]*spread;
      // 跳球触球后绕肩画弧，主手从球下翻向脑后，辅手退到胸侧保持平衡。
      // 仍按球员自己的上臂、前臂长度解肘，不用虚拟球心驱动抓板手型。
      const hook = board.hook || 0;
      const cupped = board.hook != null && !guide;
      const handSpan = cupped && distance3(hd,k['fg'+side]);
      if (hook && !guide) {
        const dx = end[0]-sh[0], dy = end[1]-sh[1];
        const angle = lerpN(Math.atan2(dx*c + dy*s, end[2]-sh[2]), -1.04, hook);
        const lateral = lerpN(dx*s - dy*c, sign * length * .16, hook);
        const r = Math.sqrt(Math.max(0, length*length-lateral*lateral)) * (1-.055*hook);
        end[0] = sh[0] + c*r*Math.sin(angle) + s*lateral;
        end[1] = sh[1] + s*r*Math.sin(angle) - c*lateral;
        end[2] = sh[2] + r*Math.cos(angle);
      }
      if (guide > 0) {
        // 远侧手留在肩前平衡，摘下后才从下方迎上来护住球。
        const fwd = .34 - .24*hook;
        const low = [sh[0] + c*fwd + s*sign*.12, sh[1] + s*fwd - c*sign*.12, sh[2] + .08 - .34*hook];
        for (let i=0; i<3; i++) end[i] = lerpN(end[i], low[i], guide);
      }
      if (ready < 1 && !cupped) {
        const factor = Math.min(1, length / (distance3(sh,end) || 1));
        for (let i=0; i<3; i++) end[i] = lerpN(hd[i], sh[i]+factor*(end[i]-sh[i]), ready);
      }
      if (cupped && board.hookBall) {
        // 指尖离球时沿球的下沿收回，限制手位，不改球路。
        const [bx, by, bz] = board.hookBall;
        const h2 = BALL_R*BALL_R - (end[0]-bx)**2 - (end[1]-by)**2;
        if (h2 > 0) end[2] = Math.min(end[2], bz - Math.sqrt(h2));
      }
      gripArm(k, side, end, false, true, true);
      // 跳球人退回跑姿时，分段转动肩和肘。直接把手拉过肩旁会使肘部瞬间反折。
      if (cupped && ready < 1) {
        // 回落权重已经缓入缓出。补偿圆弧中段的加速，避免手臂一帧扫过胸口。
        const t = ready + .72*ready*(1-ready)*(1-2*ready);
        const swing = (origin,a,b,u,v) => {
          const len = distance3(a,b);
          const dir = a.map((x,i) => (b[i]-x)*(1-t)**2 + (v[i]-u[i])*t*t + 2*t*(1-t)*len*outside[i]);
          const scale = len/(Math.hypot(...dir) || 1);
          return origin.map((x,i) => x+dir[i]*scale);
        };
        const up = k['el'+side], reach = k['hand'+side];
        k['el'+side] = swing(sh,sh,el,sh,up);
        k['hand'+side] = swing(k['el'+side],el,hd,up,reach);
      }
      const palm = k['hand'+side], gap = distance3(palm, ball);
      if (cupped) {
        // 跳球将原摸高终点用作指端。腕和指根从末段向内分出，避免直腕时额外增加摸高。
        // 顺前臂上伸，临近球面才向自己微屈。回拨靠肩肘带动，手不提前折平。
        const elbow = k['el'+side], arm = distance3(elbow,palm);
        const close = clampR((BALL_R+.18-gap)/.18, 0, 1);
        const flex = ready * (.025 + .13*close + .12*hook);
        const toward = [c,s,0];
        const segment = bend => {
          const dir = palm.map((v,i) => (v-elbow[i])/arm - toward[i]*bend);
          const n = Math.hypot(...dir);
          return dir.map(v => v*handSpan/n);
        };
        const base = segment(flex*.65), last = segment(flex*1.45);
        const wrist = k['wrist'+side] = palm.map((v,i) => v - ready*(.62*base[i]+.38*last[i]));
        const cup = k['cup'+side] = wrist.map((v,i) => v+.62*base[i]);
        k['fg'+side] = cup.map((v,i) => v+.38*last[i]);
        continue;
      }
      // 争板接触后指节顺球面弯向前上方。
      if (board.finger && sign === board.side && gap > BALL_R) {
        // 伸直指节够球，手掌和手臂的可达范围不变。只有实际指长足够才会接触球面。
        const len = distance3(palm, k['fg'+side]), axis = ball.map((v,i) => (v - palm[i]) / gap);
        // 指尖能碰到时沿球面收指，用两球交线同时约束指长和球半径。
        const along = Math.min(len, (gap * gap + len * len - BALL_R * BALL_R) / (2 * gap));
        const normal = Math.abs(axis[2]) < .95 ? [0,0,1] : [c,s,0];
        const dotF = normal.reduce((v,n,i) => v + n * axis[i], 0);
        const tangent = normal.map((n,i) => n - dotF * axis[i]);
        const arc = Math.sqrt(Math.max(0, len * len - along * along)) / Math.hypot(...tangent);
        k['fg'+side] = palm.map((v,i) => v + along * axis[i] + arc * tangent[i]);
      }
      if (gap > BALL_R || gap < 0.001) continue;
      const len = distance3(palm, k['fg'+side]), normal = palm.map((v,i) => (v-ball[i])/gap);
      const up = lerpN(0.55, -0.78, down);
      const dotF = normal[0]*c + normal[1]*s + up*normal[2];
      const tangent = [c,s,up].map((v,i) => v - dotF*normal[i]);
      const bend = Math.min(1, len / (2*gap));
      const scale = Math.sqrt(1-bend*bend) / (Math.hypot(...tangent) || 1);
      k['fg'+side] = palm.map((v,i) => v + len*(scale*tangent[i] - bend*normal[i]));
    }
  }
  // 背身动作按当前球心夹球或单手下压。低拍时手腕先停住，任球离手再弹回。
  function postGrip(k, p, g) {
    const [x,y,z] = g.center, f = p.face, c = Math.cos(f), s = Math.sin(f);
    const ball = [p.x + s*x + c*y, p.y - c*x + s*y, p.z + z];
    const turn = f + (p.pose.yaw || 0) + (p.pose.laneTwist || 0), one = Math.abs(g.hand);
    if (g.fit) {
      const hands = ['L','R'].map(side=>[side,holdOffset(side,turn)]);
      k.ball = fitCenter(k,hands,ball);
      for (const [side,offset] of hands) gripArm(k,side,k.ball.map((v,i)=>v+offset[i]),false,true,true);
      return;
    }
    for (const side of ['L','R']) {
      const sign = side === 'R' ? 1 : -1;
      const w = g.weight * (g.hand * sign < 0 ? 1 - one : 1);
      if (!w) continue;
      const angle = 1.76 * (1 - one), r = sign * .128 * Math.sin(angle), up = .128 * Math.cos(angle);
      const target = [ball[0] + r*Math.sin(turn), ball[1] - r*Math.cos(turn), Math.max(ball[2] + up, k.chest[2] - .39)];
      gripArm(k, side, target.map((v,i) => lerpN(k['hand'+side][i], v, w)), false, true, true);
    }
  }
  // 坐标随人转向。两种骨架各按肩肘腕长度求解，伸到极限也不能把前臂拉长。
  function stealArm(k, p, { side, local, elbow }) {
    const [x,y,z] = local, c = Math.cos(p.face), s = Math.sin(p.face);
    // 沿上一拍的肘位屈伸，避免手掌穿过原上臂方向时肘尖翻边。
    const sh = k['sh'+side];
    const guide = elbow && [p.x + s*elbow[0] + c*elbow[1] - sh[0],
      p.y - c*elbow[0] + s*elbow[1] - sh[1], p.z + elbow[2] - sh[2]];
    gripArm(k, side, [p.x + s*x + c*y, p.y - c*x + s*y, p.z + z], false, true, true, guide);
    const palm = k['hand'+side], joint = k['el'+side];
    const length = distance3(k['fg'+side],palm) / (distance3(palm,joint) || 1);
    k['fg'+side] = palm.map((v,i) => v + (v-joint[i])*length);
  }
  // 急停脚印和最终骨架共用落脚方向。肩可转向出手侧，鞋跟不能随肩膀摆成弓步。
  function jumpStance(p, height, hip) {
    const turn = .11*Math.tanh(p.shotTurn/.135);
    const step = .032*Math.tanh(p.shotStep/.08)*height;
    // 急停时躯干还在侧转，错脚站距也要留出转肩余量。
    const gap = Math.min((p.shotBrace || p.shotLegs==='bow' || p.shotLegs==='brake' ? .275 : .32)-hip,p.shotWidth*height);
    // 前脚适当收回，后脚跟进。把一部分迈步幅度转为双脚相对身体的共同前移。
    const offset = .5*(p.shotStep*height-step + (hip+gap)*Math.sin(p.shotTurn-turn))*Math.sign(p.shotStep);
    return { turn,step,gap,offset };
  }
  PH.jumpStance = jumpStance;
  // 步点用触地脚印和本次行程表示。交替过步时后脚可以越过前脚，横移则始终由外侧脚打开空间。
  function followFoot(q,lead,ramp) {
    let along=0,lift=0;
    function step(from,to,distance,height) {
      const v=ramp(from,to);
      along+=distance*v;
      lift+=height*Math.sin(Math.PI*v);
    }
    if (q.extra && q.sideStep) {
      // 外脚开、内脚并。中间一拍跟上横向速度最大的一段，避免两脚留在身体两端。
      if (lead) { step(.055,.25,.31,.082); step(.38,.52,.38,.085); step(.65,.79,.31,.082); }
      else { step(.25,.38,.36,.071); step(.52,.65,.38,.074); step(.79,.97,.26,.068); }
    } else if (q.extra) {
      if (lead) { step(.045,.262,.30,.111); step(.497,.738,.70,.126); }
      else { step(.262,.497,.69,.133); step(.738,.96,.31,.088); }
    } else if (q.extra===false && q.follow==='fall') {
      // 先撤一脚卸力，再让髋从两腿之间坐下，避免小腿被钉在最初的落点。
      if (lead) { step(.035,.22,.62,.080); step(.58,.77,.38,.080); }
      else { step(.22,.38,.34,.066); step(.77,.98,.66,.096); }
    } else if (q.follow==='fall') {
      if (lead) { step(.04,.29,.28,.064); step(.58,.77,.72,.073); }
      else { step(.29,.47,-.25,.048); step(.77,.98,1.25,.088); }
    } else if (q.follow==='stagger') {
      if (lead) step(.04,.31,1,.095);
      else step(.31,.66,1,.081);
    } else if (q.follow==='stride' && q.sideStep) {
      if (lead) { step(.055,.29,.53,.077); step(.51,.74,.47,.079); }
      else { step(.29,.51,.45,.068); step(.74,.97,.55,.057); }
    } else if (q.follow==='stride') {
      if (lead) { step(.06,.315,.53,.095); step(.705,.96,.47,.072); }
      else step(.315,.705,1,.110);
    } else if (lead) step(.07,.44,1,.091);
    else step(.44,.91,1,.078);
    // 触地的头一拍还在屈膝卸力，先贴地送脚，再抬高越步。
    return {along,lift:lift*(.5+.5*ramp(.18,.32))};
  }
  // 下肢贯穿同一次触地、跨步和回稳。按两条腿中较远的一条限制髋高，避免脚印跟着髋漂移。
  function followFeet(k,pl,H,leg,q,ramp) {
    const p=pl.pose, u=p.shotPhase-1;
    const ease=(a,b)=>ramp(u,a,b);
    const mix=(1-ease(.79,1))*(1-ramp(p.shotExit||0,0,1));
    const hw=.5*distance3(k.hipL,k.hipR), stance=jumpStance(p,H,hw);
    const face=q.face+stance.turn, fx=Math.cos(face),fy=Math.sin(face);
    const fall=q.follow==='fall',stagger=q.follow==='stagger';
    const low=fall || stagger ? ease(.10,.37)*(1-ease(fall ? .53 : .36,.85)) : 0;
    const dip=Math.max(q.extra==null ? .15 : .105,.11/q.duration);
    const bend=q.extra ?
      .424+(q.bend-.424)*ease(0,dip)-(q.bend-.37)*ease(dip,.235)
      +.46*ease(.235,.342)-.43*ease(.342,.47)+.40*ease(.47,.586)-.38*ease(.586,.707)+.29*ease(.707,.836) :
      .424+(q.bend-.424)*ease(0,dip)-(q.bend-.38)*ease(dip,.375)
      +.34*ease(.355,.52)-.31*ease(.52,.70)+.22*ease(.70,.84);
    const back=.09*H*Math.max(0,bend-.38);
    const roll=.06*(1-ease(0,.08)),floor=pl.z+.06*H;
    const height=Math.sqrt(Math.max(0,(2*leg*Math.cos(bend*.5))**2-(.083*H)**2-(back+.46*Math.abs(p.shotStep)*H)**2));
    let z=floor+height+.2*H*Math.sin(roll);
    z=lerpN(z,floor+(fall ? .075 : .39)*H,low);
    const dx=-fx*back*mix,dy=-fy*back*mix;
    const feet=[];
    for (const s of ['L','R']) {
      const side=s==='R' ? 1 : -1, lead=side===q.lead;
      const {along,lift}=followFoot(q,lead,ease);
      const hip=k['hip'+s], foot=k['foot'+s], tip=k['toe'+s];
      const gap=hw+.055*H, split=.46*stance.step*side;
      const x=q.x+q.dx*along+side*fy*gap+fx*split;
      const y=q.y+q.dy*along-side*fx*gap+fy*split;
      const heel=.2*H*Math.sin(roll)+lift*H;
      const angle=roll+lift*(lead ? .9 : 1.45);
      hip[0]=lerpN(hip[0],pl.x+side*fy*hw,mix)+dx;
      hip[1]=lerpN(hip[1],pl.y-side*fx*hw,mix)+dy;
      foot[0]=lerpN(foot[0],x,mix); foot[1]=lerpN(foot[1],y,mix);
      foot[2]=lerpN(foot[2],floor+heel,mix);
      tip[0]=lerpN(tip[0],x+fx*.2*H*Math.cos(angle),mix);
      tip[1]=lerpN(tip[1],y+fy*.2*H*Math.cos(angle),mix);
      tip[2]=lerpN(tip[2],floor+heel-.2*H*Math.sin(angle),mix);
      const span=(hip[0]-foot[0])**2+(hip[1]-foot[1])**2;
      const ceiling=foot[2]+Math.sqrt(Math.max(0,(1.966*leg)**2-span));
      // 平滑接近最大伸展，长跨步从支撑脚换到摆动脚时膝盖不会瞬间伸直。
      const margin=.044*H;
      z=Math.min(z,ceiling)-Math.max(0,margin-Math.abs(z-ceiling))**2/(4*margin);
      feet.push({s,hip,foot});
    }
    const dz=(z-k.pelvis[2])*mix;
    for (const {s,hip,foot} of feet) {
      hip[2]+=dz;
      const knee=k['knee'+s];
      for(let i=0;i<3;i++) knee[i]=lerpN(knee[i],.5*(hip[i]+foot[i])+(i===0?fx:i===1?fy:0)*leg*.35,mix);
      fitLimb(k,'hip'+s,'knee'+s,'foot'+s,'toe'+s,leg,leg);
    }
    for (const n of ['pelvis','chest','head','shL','shR','elL','elR','handL','handR','fgL','fgR']) {
      k[n][0]+=dx; k[n][1]+=dy; k[n][2]+=dz;
    }
    if (fall && low>0) {
      const s=q.lead>0 ? 'R' : 'L',hand=k['hand'+s];
      const brace=[pl.x-.40*H*fx+.44*H*q.lead*fy,pl.y-.40*H*fy-.44*H*q.lead*fx,pl.z+.047*H];
      gripArm(k,s,hand.map((x,i)=>lerpN(x,brace[i],low*mix)),false,true,true);
    }
  }
  // 在最终体型上先定脚和髋，再让 fitLimb 按实际骨长解膝。不能让全身拉伸把膝盖拉到锁死。
  function jumperFeet(k, pl, H, leg) {
    const p = pl.pose, t = p.shotPhase, length = leg*2;
    const ramp = (x,a,b) => { const u = Math.max(0,Math.min(1,(x-a)/(b-a))); return u*u*(3-2*u); };
    // 只接管正常跳投的触地段。旧录像、封盖和改传仍从原脚形淡出。
    const land = t>1 && p.shotFade==null && p.shotLand;
    if (land?.follow) return followFeet(k,pl,H,leg,land,ramp);
    const u=t-1, standing = 1-ramp(p.shotExit||0,0,1);
    const recover = ramp(u,.67,1);
    const mix = land ? (1-recover)*standing :
      ramp(t,-1,-.70)*(1-ramp(t,1.33,2))*(p.shotFade ?? 1);
    const air = ramp(t,0,.20)*(1-ramp(t,.65,1));
    const reach = ramp(t,.64,1), settle = ramp(t,1,1.34);
    const pull = p.shotLegs==='stride' || p.shotLegs==='bow' || p.shotLegs==='brake';
    const moving = p.shotLegs==='moving';
    // 回升时重心滚向前掌。鞋尖仍承重，只提起一点鞋跟。
    const roll = land ? .096*ramp(u,.22,.48)*(1-ramp(u,.48,.69)) : 0;
    const pitch = .15*ramp(t,-.28,0) + .11*air - .09*reach - .06*ramp(t,1,land ? 1.11 : 1.18) + roll;
    const toe = .2*H, heel = Math.sin(pitch)*toe;
    // 离地后踝关节放松，脚尖略向下。蹬地高度和触地支撑沿用原曲线。
    const footPitch = pitch + (pull ? .10 : .045)*air;
    // 屈膝承重、回升、轻沉回稳。回升留有膝角，不能靠把整个人拉长制造二次起跳。
    const bend = land ? .424+(land.bend-.424)*ramp(u,0,.20)-(land.bend-.29)*ramp(u,.20,.50)
      +.37*ramp(u,.50,.73) : p.shotBend + .044*reach + .52*settle;
    const back = .09*H*Math.max(0,bend-.38);
    const hw = .5*distance3(k.hipL,k.hipR), stance = jumpStance(p,H,hw);
    const turn = lerpN(stance.turn,.065*Math.tanh((p.yaw||0)/.26),air);
    const f = (land ? land.face : pl.face)+turn, fx = Math.cos(f), fy = Math.sin(f);
    // 原蓄力幅度仍决定下蹲深度与出手高度。缩短实际脚距后，多余的腿长由膝盖吸收。
    const gap = Math.min(.404-hw,lerpN(p.shotWidth,.083,reach)*H);
    const split = lerpN(p.shotStep,.46*p.shotStep,reach)*H;
    const base = .06*H + pl.z + heel;
    // 后撤等动作可能以压缩姿势接入。余下的压缩由腿吸收，不能先把髋弹回站姿再下蹲。
    const spring = (pl.sq || 1)-1;
    const preload = Math.max(0,-spring-.035)*H*.75*(1-ramp(t,-.3,0));
    const vertical = Math.sqrt(Math.max(0,(length*Math.cos(bend*.5))**2-gap*gap-(back+Math.abs(split))**2))-preload;
    const drop = p.shotDrop*ramp(t,0,.36)*(1-ramp(t,.60,.94));
    // 先把重量交给支撑脚，另一脚顺来势迈出，再收回到下一动作的落点。
    const advance=land ? ramp(u,.11,.45) : 0, follow=land ? ramp(u,.45,.67) : 0;
    const travel=land ? .44*ramp(u,.03,.43) : 0;
    const sx=travel ? land.dx*travel : 0, sy=travel ? land.dy*travel : 0;
    // 小跳时按离地空间收住下压，髋和鞋一起升降，保留个人摆腿和脚尖角度。
    const sink = H*(.065*air+drop);
    const z = base+vertical - Math.min(sink, pl.z*.27);
    let dz = (z-k.pelvis[2])*mix, lower=0;
    k.pelvis[0] += (sx-fx*back)*mix; k.pelvis[1] += (sy-fy*back)*mix; k.pelvis[2] += dz;
    // 脚向前送和双脚剪开分开算。保留两边的共同前摆，只收住过大的前后差。
    const arc = moving ? .32 : pull ? .073 : .37;
    const sway = (a,b) => length*((pull ? .084 : 0) + arc*Math.tanh((a-.5*b)/(moving || pull ? .27 : .22)));
    const left = sway(p.lA,p.lB), right = sway(p.rA,p.rB);
    const lead = .5*(right-left)+p.shotLead*H*(1-ramp(t,.17,.39));
    // 两脚一起摆动。前后差用同一条平滑曲线控制，侧漂、后仰和后撤步可略多送半个鞋尖。
    const stride = (moving ? .058 : .034)*Math.tanh(lead/(pull ? .055 : .095));
    // 急停与移动投取共同惯性。定点、接球投沿用各自蹬地脚，把多出的摆幅分给另一条腿。
    const center = .5*(right+left) - (moving || pull ? 0 : Math.sign(p.shotStep)*(1.05*lead-stride));
    const plantGap = lerpN(stance.gap,.055*H,reach);
    const plantStep = lerpN(stance.step,.46*stance.step,reach);
    const transfer = stance.offset*(1-reach);
    // 下降时脚先下探再屈膝承重，双鞋接地帧与原来一致。
    const extend = air + .42*air*(1-air)*reach;
    for (const s of ['L','R']) {
      const side = s==='R' ? 1 : -1, hip = k['hip'+s], foot = k['foot'+s];
      hip[0] = lerpN(hip[0],pl.x+side*fy*hw-fx*back+sx,mix);
      hip[1] = lerpN(hip[1],pl.y-side*fx*hw-fy*back+sy,mix);
      hip[2] += dz;
      const b = side > 0 ? p.rB : p.lB, spread = side > 0 ? p.rS : p.lS;
      // 沿用各投篮包的前摆、错步与抬腿方向，制动急停的双脚更靠拢，漂移可保留更大摆幅。
      const flex = (pull ? .135 : .17) + (moving ? .44 : pull ? .12 : .29)*Math.tanh(Math.max(0,b)/.86);
      const lateral = moving ? .075*Math.tanh(spread/.30) : Math.min(.14,.35*Math.tanh((spread-.075)/.30));
      const airGap = pull ? -.21*hw + .01*length*Math.tanh(spread/.30) : length*lateral;
      const dx = lerpN(plantGap,airGap,air);
      const dy = lerpN(back+transfer+side*plantStep,center+side*stride,air);
      const span2 = lerpN(vertical**2+plantGap**2+(back+transfer+side*plantStep)**2,(length*Math.cos(flex*.5))**2,extend);
      // 腾空时保留少量屈膝，鞋尖不再因双腿过早伸直而吃掉大半个小跳。
      const tuck = moving ? 0 : Math.min(.018*H, pl.z*.07)*air*(pull ? .25 : 1);
      const down = Math.sqrt(Math.max(0,span2-dx*dx-dy*dy)) - tuck;
      const target = [pl.x+side*fy*(hw+dx)+fx*(dy-back), pl.y-side*fx*(hw+dx)+fy*(dy-back), z-down];
      let pickup = Math.max(0,side*p.shotLift)*H*(p.shotFade ?? 1), shoeMix=mix;
      if (land) {
        // 后仰和横漂在触地后还有几厘米真位移。迈出脚踩实后，支撑脚才提起跟进。
        const swing=side===land.lead, step=swing ? advance : follow;
        const x=land.x-pl.x, y=land.y-pl.y;
        target[0] += swing ? lerpN(x,land.dx,step) : x;
        target[1] += swing ? lerpN(y,land.dy,step) : y;
        const stride=Math.hypot(land.dx,land.dy);
        const span=swing ? stride : Math.min(.10,Math.hypot(x,y)+.25*stride);
        if (!swing && span>0) shoeMix*=1-follow;
        pickup += span*standing*(.37*Math.sin(Math.PI*step)+(swing ? .22*Math.sin(Math.PI*recover) : 0));
      }
      const tip = k['toe'+s], knee = k['knee'+s];
      for (let i=0;i<3;i++) {
        const dir = i===0 ? fx : i===1 ? fy : 0;
        const weight=i===2 ? mix : shoeMix;
        foot[i] = lerpN(foot[i],target[i],weight);
        tip[i] = lerpN(tip[i],target[i]+toe*(i===2 ? -Math.sin(footPitch) : dir*Math.cos(footPitch)),weight);
        knee[i] = lerpN(knee[i],.5*(hip[i]+target[i])+dir*leg*.35,mix);
      }
      foot[2] += pickup;
      tip[2] += pickup;
      // 只校正收步落点。鞋跟滚动、蹬伸、空中摆腿与落地仍共用个人跳投的时间轴。
      if (p.shotPlant) {
        const [x,y,lift] = p.shotPlant[s], weight = p.shotPlant.weight;
        const point = [pl.x+x,pl.y+y,base+lift];
        for (let i=0;i<3;i++) {
          const d = (point[i]-foot[i])*weight;
          foot[i] += d; tip[i] += d; knee[i] += d*.5;
        }
      }
      if (land || p.shotPlant) {
        // 横向步幅大时由髋让出距离。不能把较远的支撑脚拉离地面或让膝盖突然锁死。
        const span=(foot[0]-hip[0])**2+(foot[1]-hip[1])**2;
        lower=Math.max(lower,hip[2]-foot[2]-Math.sqrt(Math.max(0,(length*.993)**2-span)));
      }
    }
    if (lower>0) {
      lower*=mix;
      dz-=lower; k.pelvis[2]-=lower;
      for (const s of ['L','R']) { k['hip'+s][2]-=lower; k['knee'+s][2]-=.5*lower; }
    }
    for (const s of ['L','R']) fitLimb(k, 'hip'+s, 'knee'+s, 'foot'+s, 'toe'+s, leg, leg);
    // 躯干一起升降。持球时以原来的手掌为端点反解两肘，保证真实出手点不变。
    const free = p.shotLine?.rise != null || p.shotHandoff ? 1 : p.shotFree;
    let lift = dz - Math.max(0,spring-.035)*.48*H*mix*(1-ramp(t,0,.14));
    if (free<1) for (const s of ['L','R']) {
      const sh=k['sh'+s], el=k['el'+s], hand=k['hand'+s];
      const span = distance3(sh,el)+distance3(el,hand);
      const room = Math.sqrt(Math.max(0,span*span-(hand[0]-sh[0])**2-(hand[1]-sh[1])**2));
      const height = hand[2]-sh[2];
      lift = Math.max(height-room,Math.min(height+room,lift));
    }
    const rise = lerpN(lift,dz,free);
    if (land) for (const n of ['chest','head','shL','shR','elL','elR','handL','handR','fgL','fgR']) {
      k[n][0]+=sx*mix; k[n][1]+=sy*mix;
    }
    k.chest[2] += rise;
    let nod = rise;
    if (p.shotSupport && free<1) {
      // 端球掠过面前时留出净空，不能为了抬头把球或辅助手顶开。
      const main = k[p.shotSupport>0?'handR':'handL'], guide = k[p.shotSupport>0?'handL':'handR'];
      const center = main.map((x,i)=>.86*x+.14*guide[i]+(i===2?.12:0));
      const limit = (point,r) => {
        const radius = r*r-(point[0]-k.head[0])**2-(point[1]-k.head[1])**2;
        if (radius <= 0) return;
        const gap = point[2]-k.head[2], room = Math.max(0,Math.abs(gap)-Math.sqrt(radius));
        if (gap*nod>0) nod = Math.sign(nod)*Math.min(Math.abs(nod),room);
      };
      limit(center,.23); limit(guide,.18);
      nod = lerpN(nod,rise,free);
    }
    k.head[2] += nod;
    for (const s of ['L','R']) {
      const target = k['hand'+s].slice();
      target[2] += free*dz;
      for (const n of ['sh','el','hand','fg']) k[n+s][2] += rise;
      if (free<1) gripArm(k,s,target,false,false,true);
    }
  }
  // 先用球员自身臂长收肘、送腕，再由掌心推回球心。收步和三威胁可翻掌托球，
  // 运球时只改变原控球手的落点，球的弹跳仍由 carryBall 计算。
  function showBallGrip(k, p, q) {
    const {w, side, high, dribble, angle} = q;
    if (!dribble && !k.ball) return;
    // 收回到胸前时即便腕部经过原上臂延长线，肘尖仍朝下，避免突然翻肘。
    function reachTo(arm, end) {
      gripArm(k, arm, end, false, true, true);
      turnShotElbow(k, arm, f, 0, Math.min(1,w*3), arm!==lead);
    }
    const lead = side > 0 ? 'R' : 'L', off = side > 0 ? 'L' : 'R';
    const fx = Math.cos(angle), fy = Math.sin(angle);
    const f = p.face + (p.pose.yaw || 0) + q.twist, c = Math.cos(f), s = Math.sin(f);
    const sh = k['sh'+lead], el = k['el'+lead], hand = k['hand'+lead];
    const reach = distance3(sh, el) + distance3(el, hand);
    const lift = dribble ? (high ? -.29 : -.61) : high ? .43 : -.29;
    const push = Math.sqrt(.90*.90 - lift*lift);
    const out = [fx*push, fy*push, lift];
    // 从体侧向前划弧，再把球送向接应人。收回时反向走完同一条弧线。
    const load = w*(1-w), bend = [c*.14 - s*side*.13, s*.14 + c*side*.13, high ? .15 : -.12];
    const end = hand.map((x,i) => lerpN(x, sh[i]+reach*out[i], w) + bend[i]*load);
    reachTo(lead,end);
    if (dribble) {
      if (q.tap) reachTo(lead, k['hand'+lead].map((v,i) => lerpN(v,q.tap[i],q.tap[3])));
      return;
    }
    const hd = k['hand'+lead], tip = k['fg'+lead], len = distance3(tip, hd);
    // 掌根沿球面从外侧转到底部，避免插入球心。指腹继续指向实际送球方向。
    const start = k.ball.map((v,i) => v-hand[i]), r = Math.hypot(...start);
    const axis = [.72*fx,.72*fy,.69], curl = [.78*c,.78*s,.62];
    const n = start.map((x,i) => lerpN(x/(r || 1), axis[i], w) + 2*load*curl[i]);
    const scale = lerpN(r,.111,w)/(Math.hypot(...n) || 1);
    k.ball = hd.map((x,i) => x + n[i]*scale);
    const finger = [fx,fy,high ? .18 : -.12], length = len/Math.hypot(...finger);
    k['fg'+lead] = tip.map((v,i) => lerpN(v,hd[i]+length*finger[i],w));
    // 另一掌撤回异侧胸前护球，不随送球手一起平伸。
    const guard = [.49*c - .13*side*s,.49*s + .13*side*c,-.46];
    const back = k['hand'+off].map((x,i) => lerpN(x, k['sh'+off][i]+reach*guard[i],w));
    reachTo(off,back);
  }
  function visualRig(pl, ftHand = pl.pose.ftHand) {
    const body = pl.col.body, oop = pl.grip?.oop;
    const k = rig(pl, pl.pose, !body && !pl.grip && !pl.pose.ftHand && !pl.pose.shotSupport && !pl.pose.hookGrip, body);
    // 用比赛骨架的手部落点，保持持球、触球和盖帽动作对齐。
    if (body && !pl.grip && !pl.pose.shotSupport && !pl.pose.hookGrip && (pl.hasBall || pl.anim === 'block' || pl.anim === 'steal' || pl.armS || pl.pose.passHands)) {
      const live = rig(pl, pl.pose, !pl.pose.ftHand);
      for (const side of ['L', 'R']) gripArm(k, side, live['hand' + side], false, true);
    }
    const height = body ? body.height * pl.h / body.baseHeight : pl.h;
    const Hh = 1 + (height / 1.95 - 1) * (body ? 1.55 : 1.7), arm = body ? 0.94 * body.arm : pl.col.wing || 1;
    const leg = 0.41 * Hh * (body ? 0.95 * body.legs : 1);
    const jump = pl.pose.shotPhase != null && (pl.anim==='shoot' || pl.anim==='stun' ? pl.pose.shotLegs :
      pl.pose.shotFade!=null ? pl.pose.passHands?.dish || pl.anim==='fake' : pl.pose.shotPhase>=1);
    for (const side of ['L', 'R']) {
      if (!jump) fitLimb(k, 'hip' + side, 'knee' + side, 'foot' + side, 'toe' + side, leg, leg);
      fitLimb(k, 'sh' + side, 'el' + side, 'hand' + side, 'fg' + side, 0.28 * Hh * arm, 0.26 * Hh * arm);
      const w = pl.pose.passHands?.dish && pl.pose['fl' + side];
      if (w > 0) {   // 屈腕后指尖仍向出球方向，反侧分球时不能随胸口指回篮筐
        const hand = k['hand' + side], finger = k['fg' + side], len = distance3(hand, finger);
        const f = pl.face + (pl.pose.yaw || 0) + (pl.pose.dishTwist || 0) + (pl.pose.dishLook || 0);
        const aim = [0.94 * Math.cos(f), 0.94 * Math.sin(f), -0.34];
        k['fg' + side] = finger.map((v, i) => lerpN(v, hand[i] + aim[i] * len, w));
      }
    }
    if (pl.grip && !oop) finishGrip(k, pl, true);
    if (oop?.mix === 0) {
      // 交接帧沿用刚够到球面时的真实手位，不先做上篮再把手缩回一遍。
      const c = Math.cos(pl.face), s = Math.sin(pl.face);
      const take = ([x,y,z]) => [pl.x + s*x + c*y, pl.y - c*x + s*y, pl.z + z];
      for (const side of ['L','R']) gripArm(k, side, take(oop[side]), false, true, true);
      k.ball = take(oop.ball);
    } else if (oop) {
      // 最后一级骨架才有球员实际的臂长。用这只手接住、带球、出手，渲染和判定共用球心。
      finishGrip(k, pl, true);
      const c = Math.cos(pl.face), s = Math.sin(pl.face);
      const carry = ([x,y,z], end) => [pl.x + s*x + c*y, pl.y - c*x + s*y, pl.z + z].map((v,i) => lerpN(v, end[i], oop.mix));
      if (!pl.grip.dunk && oop.roll != null) {
        // 高空接到便从同侧肩外送球，不再跟普通上篮先收向胸前。朝向使用球场坐标，不随镜头翻手。
        const side = oop.side, hd = k['hand' + side], sh = k['sh' + side], el = k['el' + side];
        const reach = distance3(sh, el) + distance3(el, hd), sign = side === 'R' ? 1 : -1;
        const lift = 0.55 + 0.13 * oop.roll, front = 0.60 + 0.13 * oop.roll, out = sign * (0.18 - 0.12 * oop.roll);
        const end = [sh[0] + (c * front + s * out) * reach, sh[1] + (s * front - c * out) * reach, sh[2] + lift * reach];
        gripArm(k, side, hd.map((v,i) => lerpN(v, end[i], pl.grip.fade)), false, true);
        // 掌根托住球底，最后一拍滚向指腹；出手后手腕停在送球方向，球照常飞行。
        const h = k['hand' + side], u = oop.roll * oop.roll;
        k.ball = [h[0] + c * 0.065 * u, h[1] + s * 0.065 * u, h[2] + 0.094];
      }
      if (oop.mix < 1) for (const side of ['L','R']) gripArm(k, side, carry(oop[side], k['hand' + side]), false, true);
      const hand = k['hand' + oop.side], center = carry(oop.ball, k.ball), w = Math.min(1, BALL_R / (distance3(hand, center) || 1));
      k.ball = hand.map((v, i) => lerpN(v, center[i], w));
      if (!pl.grip.dunk) {
        // 指腹包住球下缘，收尾时沿出球方向伸开；仍沿用球员自己的指长。
        const tip = k['fg' + oop.side], len = distance3(hand, tip), roll = oop.roll ?? oop.mix;
        const n = [c * (0.5 + roll) + (k.ball[0] - hand[0]) / BALL_R,
          s * (0.5 + roll) + (k.ball[1] - hand[1]) / BALL_R, 0.3 + 0.45 * (1 - roll)];
        const size = len / Math.hypot(...n);
        k['fg' + oop.side] = tip.map((v, i) => lerpN(v, hand[i] + n[i] * size, pl.grip.fade));
      }
    }
    // 新跳投先解出伸膝后的躯干高度，再从肩到球求手肘。老录像沿用锁手后升髋的顺序。
    const synced = pl.pose.shotLine?.rise != null || !!pl.pose.shotHandoff || !!(pl.pose.shotSupport && pl.pose.shotFade!=null);
    if (jump && synced) jumperFeet(k,pl,Hh,leg);
    if (pl.pose.hookGrip && !pl.grip && !pl.pose.passHands) supportHook(k,pl,pl.pose.hookGrip);
    else if (pl.pose.shotSupport && !pl.grip && !pl.pose.passHands) supportShot(k, pl);
    if (jump && !synced) jumperFeet(k,pl,Hh,leg);
    // 投篮转假投或改传，手腕由新动作定位。肘沿肩腕轴走最短弧，保持两段臂长。
    const prior=pl.pose.shotHandoff;
    if (prior && (pl.anim==='fake' || pl.pose.passHands?.dish)) {
      for (const s of ['L','R']) {
        // 屈膝与抬肩交接完再锁掌，防止肩膀升高叠加到腕上。假投沿用收回位置，跳传取传球手位。
        const target=pl.pose.passHands?.dish ? pl.pose.passHands[s] : k['hand'+s];
        const delta=k['sh'+s].map((x,i)=>(k.pelvis[i]+prior[s].shoulder[i]-x)*prior.weight);
        for (const part of ['sh','el','hand','fg']) k[part+s]=k[part+s].map((v,i)=>v+delta[i]);
        gripArm(k,s,target,false,true,true);
        turnShotElbow(k,s,pl.face,0,prior.weight,false,prior[s].arm);
      }
    }
    const hold = pl.pose.postGrip || pl.pose.gatherGrip;
    if (hold && pl.hasBall && !pl.grip && !pl.pose.passHands && !pl.pose.shotSupport && !pl.pose.hookGrip) postGrip(k, pl, hold);
    if (pl.pose.board && !pl.grip && !!pl.pose.board.held === !!pl.hasBall) boardGrip(k, pl, pl.pose.board);
    if (ftHand) gripArm(k, ftHand.side, ftHand.target, false, true);
    if (pl.pose.stealHand) stealArm(k, pl, pl.pose.stealHand);
    const scoop = pl.pose.scoopHand;
    if (scoop) {
      const [x, y, z] = scoop.local, c = Math.cos(pl.face), s = Math.sin(pl.face);
      gripArm(k, scoop.side, [pl.x + s*x + c*y, pl.y - c*x + s*y, pl.z + z], false, true);
    }
    if (pl.pose.showBall && pl.hasBall && !pl.pose.passHands) showBallGrip(k, pl, pl.pose.showBall);
    // 在手脚约束解算后统一校准头位，扑球、投影和重放都沿用这一副体型骨架。
    if (body) {
      const cut = uniformCut(pl.col, headForm(pl.col));
      if (cut) for (let i = 0; i < 3; i++) k.head[i] = lerpN(k.chest[i], k.head[i], cut.rise);
    }
    return k;
  }
  // 比赛骨架和球员体型骨架的手臂长度可能不同。改传贴球、出手都采样实际画出的手。
  PH.dishRig = visualRig;

  PH.ftCatchHand = (pl, side, ball, gripOffset, w) => {
    const k = visualRig(pl, null), shoulder = k['sh' + side];
    const d = distance3(shoulder, ball) || 1;
    const target = ball.map((v, i) => v + lerpN((shoulder[i] - v) * (0.11 / d), gripOffset[i], w));
    pl.pose.ftHand = { side, target };
    gripArm(k, side, target, false, true);
    return Math.max(distance3(k['hand' + side], ball), distance3(rig(pl)['hand' + side], ball));
  };

  let SZ = 300;
  const OX = 150, OY = 270;
  const PINSTRIPES = [0.23, 0.5, 0.77];
  const FACES = { square: { w: 1, h: 1.05, r: 0.1, rb: 0.12, chin: 0 }, round: { w: 1.04, h: 1.02, r: 0.42, rb: 0.42, chin: 0 }, oval: { w: 0.9, h: 1.14, r: 0.34, rb: 0.38, chin: 0.12 },
    long: { w: 0.84, h: 1.26, r: 0.24, rb: 0.3, chin: 0.08 }, wide: { w: 1.2, h: 0.98, r: 0.34, rb: 0.3, chin: 0 },
    tapered: { w: 1, h: 1.14, r: 0.33, rb: 0.34, chin: 0.13 },
    youthful: { w: 1.03, h: 1.07, r: 0.34, rb: 0.42, chin: 0.04, soft: true } };
  // 轮廓与五官共用一套尺寸。保留像素头身比，只迁移真人参考之间的相对差异。
  const headForms = new WeakMap();
  function headForm(C) {
    const fs = FACES[C.face] || FACES.square, data = PH.boundRoster;
    const points = data?.forms?.[C.inkKey], m = data?.models?.[C.inkKey];
    if (!points) return fs;
    const cached = headForms.get(C);
    if (cached && cached.points === points && cached.face === fs && cached.style === C.style) return cached;
    const height = m ? 8.1 / m.heads : 1;
    const width = m ? m.headWidth / m.height / .092 : 1;
    const base = m ? .38 : 1;
    // 名单方脸中再看颧、颌角、颏和颏底四处宽度。宽脸和圆脸不套用方颌。
    const square = fs === FACES.square && points[2]>=95 && points[3]>=87 && points[4]>=66 && points[5]>=40;
    const crown = C.style === 'bald' ? .43 : square ? .12 : m ? (C.style === 'short' ? .24 : .36) : .1 + (100-points[2])*.012;
    const fitted = { ...fs, face: fs, style: C.style, points, model: m, square, r: Math.max(crown, fs.r),
      w: lerpN(1, fs.w, base) * lerpN(1, points[0] / 100, base) * lerpN(1, width, .65),
      h: lerpN(1.22, fs.h, base) * lerpN(1, points[1] / 100, base) * lerpN(1, height, .61) };
    // 24 号时期的贴头短发露出额角，颧部留宽，颏底稍平。
    if (C.inkKey==='kobe') {
      fitted.r=.44; fitted.rb=.35; fitted.w*=1.05; fitted.h*=.97;
      fitted.chin=.045;
    }
    // 某些宽脸同时取了最宽颧骨和最短下颌，缩到肩宽以内后会被压成扁圆形。
    fitted.h = Math.max(fitted.h, fitted.w * 1.04);
    headForms.set(C, fitted);
    return fitted;
  }
  // 横截面宽度取自两侧脸缘。近景保留颧骨、下颌角及下巴，远景混回大色块。
  function jawWidth(q, t) {
    if (t <= .45) return lerpN(100, q[2], t / .45);
    if (t <= .68) return lerpN(q[2], q[3], (t-.45) / .23);
    if (t <= .85) return lerpN(q[3], q[4], (t-.68) / .17);
    return lerpN(q[4], q[5], Math.min(1, (t-.85) / .10));
  }
  const HAIRLINE = { high: .19, twists: .26, curls: .28, buzz: 0.14, receding: 0.14, crop: 0.23, fade: 0.23, curlfade: 0.22, braids: 0.24, longbraids: 0.24, wispy: 0.2 };
  const HAIR_NAPE = { high: .57, twists: .77, curls: .88, buzz: 0.73, receding: 0.68, crop: 0.72, fade: 0.7, curlfade: 0.76, braids: 0.8, longbraids: 0.84,
    afro: 0.84, curly: 0.79, locks: 0.84, long: 0.82, swept: 0.77, wispy: 0.68 };
  const NAPE_TAPER = { buzz: 0.12, receding: 0.055, crop: 0.07, fade: 0.24, curlfade: 0.17, short: 0.1 };
  function drawHead(c, C, x, y, size, facing, fs = headForm(C), tracking = false, matteHair = false) {
    const w = Math.max(5, Math.round(size * fs.w)), h = Math.max(5, Math.round(size * fs.h));
    const left = Math.round(x - w / 2), top = Math.round(y - h / 2);
    const back = Math.sin(facing), away = back > 0.35, side = Math.cos(facing), profile = Math.abs(side) > 0.45;
    const px = (x, y, w, h, col) => {
      c.fillStyle = col; c.fillRect(left + Math.round(x), top + Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
    };
    const bound = PH.boundInk?.profile(C), selected = PH.boundInk?.of(C), mark = selected && PH.boundInk.details(C);
    const dark = C.skin[0], skin = C.skin[1], hr = mark?.hair||C.hair, st = C.style, bh = shade(hr, matteHair ? 1.52 : 1.85);
    const crown = Math.max(1, Math.round(h * 0.15));
    const kobe = C.inkKey==='kobe', wemby = C.inkKey==='wemby';
    const earY = h * 0.49, earW = Math.max(1, Math.round(w * 0.09));
    const oblique = fs.points && w >= 10 ? clampR((Math.abs(side) - .42) / .58, 0, 1) : 0;
    // 最远景头部只剩五六格。耳朵收进脸缘，避免两格耳廓和两格描边盖过肩膀。
    const glance=tracking && !away && w<=12 && Math.abs(side)>.13;
    if (oblique < .35 && (!fs.points || w>=7)) {
      if (!(profile || glance) || side > 0) px(-earW, earY, earW+1, h * 0.22, dark);
      if (!(profile || glance) || side < 0) px(w-1, earY, earW+1, h * 0.22, dark);
    }
    if (st === 'twists') {
      // 短发束从发际向外散开。即使远景一束只剩一格也保留不等长的轮廓。
      const n = w < 10 ? 4 : 7;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1), lock = Math.max(1, Math.round(w / n * .8));
        const x = u * (w - lock), lift = h * (.09 + .14 * Math.sin(u * Math.PI) + .06 * (i % 2));
        px(x, -lift * .62, lock, h * .26 + lift * .62, hr);
        px(w < 7 ? x : x + (u - .5) * w * .29, -lift, lock, lift * .86, hr);
        if (h > 12) px(x, -lift * .57, 1, h * .07, bh);
      }
    }
    if (st === 'high') {
      const lift = h <= 5 ? 1 : Math.max(2, Math.round(h * .26));
      px(0, h <= 5 ? 0 : -lift * .68, w, lift + 1, hr);
      px(1, -lift, w - 2, lift, hr);
      for (let i = 1; i < w - 1; i += 3) px(i, -lift + 1, 1, 1, bh);
    }
    if (st === 'curls') {
      px(w * .09, -crown * .66, w * .82, crown * 2, hr);
      const step = Math.max(2, Math.round(w / 5));
      for (let i = 0; i < w; i += step) {
        const length = i / step % 2 ? .39 : .29;
        px(i, 0, Math.min(w - i, step), h * length, hr);
        if (w >= 11) px(i, 0, 1, h * .18, bh);
      }
    }
    if (st === 'afro') {
      const brim = w===5 && fs.points ? 0 : Math.round(w*.19), span = w + 2 * brim, step = Math.max(1, Math.round(span / 11));
      for (let i = 0; i < span; i += step) {
        const curve = Math.sin(Math.PI * (i + 0.5) / span);
        const lift = h * (0.06 + 0.22 * curve) + (h > 6 && i / step % 3 === 1 ? 1 : 0);
        px(i - brim, -lift, Math.min(step, span - i), lift + h * (0.32 + 0.24 * curve), hr);
      }
    }
    if (st === 'curly' || st === 'locks' || st === 'wispy') {
      const step = Math.max(2, Math.floor(w / 5));
      for (let i = 0; i < w; i += step) {
        const width = Math.min(step, w - i), curve = Math.sin(Math.PI * (i + width / 2) / w);
        const lift = st === 'wispy' ? (i % 3 + 1) * 0.6
          : away || profile ? crown * (0.38 + curve * (st === 'curly' ? 1.17 : 0.68)) + (i / step % 2 ? 1 : 0)
          : crown * (i === 0 ? 0.6 : 1.3);
        px(i, -lift, width, h * 0.2 + lift, hr);
      }
    }
    if (st === 'curlfade' && (!fs.points || h>5)) {
      const step = Math.max(2, Math.round(w / 6));
      for (let i = step; i < w - step; i += step) {
        const lift = Math.max(1, Math.round(crown * ((i / step) % 2 ? 0.5 : 0.3)));
        px(i, -lift, Math.min(step + 1, w - step - i), crown + lift, hr);
      }
    }
    if (st === 'swept') {
      const part = away ? 0.24 : 0.17;
      px(w * part, -crown, w * 0.59, crown, hr); px(0, -crown * 0.45, w * 0.89, crown, hr);
    }
    const longBraids = () => {
      const stride = Math.max(2, Math.round(w / 4.5)), strand = Math.max(1, stride - 1);
      // 五六像素的远景把两束长辫收回到鬓角，保留肩线。
      const rim = w < 7 ? 0 : 1;
      for (let i = -rim; i < w + rim; i += stride) {
        const u = (i + strand / 2) / w;
        if (away || (!profile && (u < 0.16 || u > 0.84)) || (profile && (side > 0 ? u < 0.34 : u > 0.66))) {
          const end = h * (1.34 + 0.16 * Math.sin((i + 1) * 2));
          px(i, h * 0.31, strand, end - h * 0.31, hr);
          px(i + (side > 0 ? -rim : rim), end, strand, h * 0.12, hr);
          if (strand >= 2) for (let y = Math.round(h * 0.53); y < end; y += 3) px(i + (y % 2), y, 1, 1, bh);
        }
      }
    };
    // 扎起的发束跟随后脑转向，侧面露出垂下的发尾。远景仍保留头顶的轮廓。
    if (C.tiedLocks === 'bun' && st === 'braids') {
      // 低发髻在后脑。正面只露出顶缘，转到侧面逐渐露出圆髻。
      const knot = w * (.5 - side * .52), spread = Math.max(1, w * .22);
      const top = h * (-.14 + Math.abs(side) * .17);
      px(knot - spread * .65, top, spread * 1.3, h * .42, hr);
      px(knot - spread, top + h * .08, spread * 2, h * .26, hr);
      if (w >= 12) px(knot - spread * .55, top + h * .045, spread, 1, bh);
    } else if (C.tiedLocks && st === 'braids') {
      const knot = w * (0.5 - side * 0.43), unit = Math.max(1, Math.round(w * 0.115));
      px(knot - w * 0.14, -h * 0.28, w * 0.28, h * 0.38, hr);
      px(knot - w * 0.24, -h * 0.25, w * 0.48, h * 0.12, hr);
      for (let j = -2; j <= 2; j++) {
        const x = knot + j * w * 0.15, start = h * (j % 2 ? -0.42 : -0.32);
        px(x - unit / 2, start, unit, -start - h * .11, hr);
        const tip = j * w * .065;
        px(x - unit / 2 + Math.min(0, tip), start, unit + Math.abs(tip), h * .08, hr);
        if (w > 12) px(x - unit / 2, start, 1, h * 0.12, bh);
        if (profile || away) px(x - side * w * 0.08, -h * .16, unit, h * (j % 2 ? .63 : .49), hr);
      }
    }
    if (st === 'longbraids') longBraids();
    if (st === 'locks' || st === 'long' || (st === 'braids' && away && C.tiedLocks !== 'bun')) {
      const stride = Math.max(2, Math.round(w / 4));
      for (let i = 0; i < w + stride; i += stride) {
        // 侧脸只在后脑留长发，避免前侧的发束盖住鼻尖和嘴角。
        if (st === 'long' && profile && !away && (side > 0 ? i >= w : i === 0)) continue;
        const lx = Math.max(w===5 && fs.points ? 0 : -1, Math.min(w,i)-1);
        if (away || i === 0 || i >= w) px(lx, h * 0.16, Math.max(1, stride - 1), h * (C.inkKey === 'sadams' ? 1.02 : st === 'locks' ? 0.9 : 0.66) - i % 3, hr);
      }
    }
    c.save(); c.beginPath();
    const rt = Math.min(Math.round(fs.r * w), Math.floor(h * .39)), rb = Math.round(fs.rb * w);
    const inset = (i, r) => i < r ? r - Math.round(Math.sqrt(r * r - (r - i - 0.5) ** 2)) : 0;
    const jawMix = fs.points ? clampR((h - 7) / 12, 0, .78) : 0;
    const sideMix = away ? 0 : oblique * oblique;
    const anchor = bound || PH.boundRoster?.fitted?.[C.inkKey] || PH.boundRoster?.variants?.[C.inkKey]?.[PH.boundRoster.defaults[C.inkKey]];
    const noseY = Math.round((h-1)*(anchor?.[4] || .66));
    const bridge = sideMix * w * (fs.model?.nose || .069);
    for (let i = 0; i < h; i++) {
      const chin = Math.round(fs.chin * w * Math.max(0, (i / h - 0.55) / 0.45) ** 1.6);
      const t = (i + .5) / h;
      let edge = Math.max(inset(i, rt), inset(h - 1 - i, rb)) + chin;
      if (jawMix && t > .49) {
        const jaw = w * (100-jawWidth(fs.points, (t-.49)/.51)) / 200;
        // 方颌先保留原画的直边，在下颌角以下才分段收进，留下平直的颏底。
        const mix = fs.square ? jawMix * clampR((t-.76)*2.1,0,.47) : jawMix;
        edge = Math.round(lerpN(edge, jaw, mix));
      }
      edge = Math.min(edge, (w >> 1) - 1);
      let near = edge, far = edge;
      if (sideMix) {
        // 转向时下巴向前、后颌向耳下收。鼻尖留在裁剪框内，避免独立像素漂移。
        const shift = Math.round(edge * sideMix * clampR((t-.55)*4, 0, .74));
        far += shift;
        near += Math.round(bridge * clampR(Math.abs(i-noseY) / (h*.13), 0, 1) * Math.min(1,t*3)) - shift;
      }
      c.rect(left + (side > 0 ? far : near), top + i, Math.max(1, w-near-far), 1);
    }
    c.clip();
    if(bound)PH.boundInk.surface(c,C,bound,left,top,w,h,facing);
    else {px(0, 0, w, h, dark); px(0, 0, w - Math.max(1, w * 0.13), h - 1, skin);}
    if (st === 'bald') {if(!bound)px(w * 0.25, h * 0.12, w * 0.26, 1, shade(skin, 1.18));}
    else {
      const frontInk = bound ? clampR((-back - .45) / .35, 0, 1) : 0;
      const cut = bound && st === 'buzz' ? (kobe ? .129 : wemby ? .234 : .19) : HAIRLINE[st] || .3;
      const hairline = cut + (frontInk ? frontInk * clampR(bound[19] ?? bound[9], -.035, .045) : 0);
      const close = st === 'buzz' || st === 'receding';
      const nape = HAIR_NAPE[st] || 0.74, taper = NAPE_TAPER[st];
      const shortCut = (fs.model || kobe) && close && !C.dyed;
      const hairColor = shortCut ? shade(skin, kobe ? .65 : st === 'buzz' ? .44 : .45)
        : close && !C.dyed && !bound ? shade(skin, st === 'buzz' ? 0.53 : 0.44) : hr;
      const fadeColor = close && !C.dyed ? shade(skin, kobe ? .84 : 0.71) : shade(hr, st === 'fade' ? 2.23 : 1.63);
      const braidStart = Math.max(1, Math.round(w / 6)), braidStep = Math.max(2, Math.round(w / 4));
      const rear = Math.max(0, back * 2.25);
      const profileMix = clampR(Math.min((back + 0.75) / 0.45, (0.45 - back) / 0.1), 0, 1);
      for (let i = 0; i < w; i++) {
        const u = (i + 0.5) / w;
        const distanceFromNape = side > 0 ? u : 1 - u;
        const temple = clampR((0.43 - distanceFromNape) / 0.18, 0, 1);
        const crownDepth = Math.min(1, Math.max(rear, (1 + back) / 2 + side * (0.5 - u)));
        const towardNape = lerpN(crownDepth, temple, profileMix);
        const contour = away ? nape - 0.055 * Math.abs(2 * u - 1) : Math.max(0.74, nape);
        let line = hairline + (st === 'curls' && Math.floor(u * 5) % 2 ? .11 : 0) + (frontInk ? frontInk * PH.boundInk.hairline(bound,u) : 0);
        if (frontInk && fs.model?.hairline) {
          const k = u * 6, j = Math.floor(k), samples = fs.model.hairline;
          line = lerpN(line, lerpN(samples[j], samples[j+1], k-j), frontInk * .62);
        }
        const depth = Math.max(away ? Math.ceil(0.63 * h) : 1, Math.round(h * lerpN(line, contour, towardNape)));
        const braid = (st === 'braids' || st === 'longbraids') && i >= braidStart && i < w - 1 && (i - braidStart) % braidStep === 0;
        const fadeStart = kobe && close ? Math.max(1,depth-Math.max(1,Math.round(h*(.04+.18*towardNape)))) :
          taper && towardNape > 0.24 ? Math.max(1, depth - Math.max(1, Math.round(h * taper))) : depth;
        const dyed=mark?.dyed,bandInk=dyed&&dyed[Math.min(dyed.length-1,Math.floor(u*dyed.length))];
        px(i, 0, 1, fadeStart, bandInk||(braid ? bh : hairColor));
        if (fadeStart < depth) px(i, fadeStart, 1, depth - fadeStart, fadeColor);
        if (wemby && close && h>=17 && towardNape<.27 && (i%5===1 || i%5===2)) px(i,depth-2,1,i%5===1?2:1,bh);
        if (fs.model && h >= 18 && !away && towardNape < .17) {
          // 近景把短寸和卷发拆成几束，纹理跟随发际，转头时不爬到眉眼上。
          if (shortCut && i % 3 !== 1) px(i, depth-1, 1, 1, fadeColor);
          if (st === 'curlfade' && (i%5 === 1 || i%7 === 2)) px(i, Math.max(0,depth-2), 1, 2, bh);
          if (st === 'short' && frontInk > .5 && Math.abs(u-.5) > .38) px(i, depth, 1, h*.12, fadeColor);
        }
        if (st === 'buzz' && bound && !away && !bandInk && !C.dyed && h >= 14 && towardNape < .18) {
          const temple = Math.abs(u - .5);
          if (temple > .34) px(i, depth, 1, h * (temple > .43 ? .115 : .045), fadeColor);
        }
        if (!selected && (away || (profile && towardNape > 0.6)) && !close && !braid && depth >= 5) {
          if ((st === 'afro' || st === 'curly' || st === 'curlfade' || st === 'locks' || st === 'wispy') && i % 3 !== 2) {
            const y = 1 + (i * 5 + Math.floor(i / 3)) % Math.max(1, fadeStart - 2);
            if (y < fadeStart) px(i, y, 1, 1, i % 3 ? bh : shade(hr, 1.4));
          }
          if ((st === 'swept' || st === 'short') && i >= w * 0.17 && i < w * 0.8) {
            const y = Math.round(h * (st === 'swept' ? 0.09 + 0.2 * u : 0.18 + 0.13 * Math.abs(u - 0.5)));
            if (y < fadeStart) px(i, y, 1, 1, shade(hr, st === 'swept' ? 1.75 : 1.4));
          }
        }
      }
      if (!away && st === 'receding' && !shortCut) px(w * 0.33, h * 0.08, w * 0.34, h * 0.12, hr);
      if (!away && st === 'swept') {
        px(w * 0.04, h * 0.19, w * 0.55, h * 0.12, hr);
        px(w * 0.16, h * 0.07, w * 0.48, 1, bh);
      }
      if (st === 'longbraids') longBraids();
    }
    if (oblique >= .35 && !away) {
      const u = .34 * oblique, ex = Math.round((side > 0 ? u : 1-u) * w - earW/2);
      px(ex, earY, earW, h*.17, skin);
      if (earW >= 2) {
        px(ex, earY+1, earW-1, 1, dark);
        px(ex+(side < 0 ? 0 : earW-2), earY+2, 1, h*.07, dark);
        px(ex, earY+h*.17, earW-1, 1, dark);
      }
    }
    // 斜后方也应看得出是在看左侧还是右侧。远景保留一格耳廓和迎向该侧的脸缘。
    if (tracking && away && Math.abs(side)>.5) {
      const turn=clampR((Math.abs(side)-.5)/.43,0,1);
      const width=Math.max(1,Math.round(w*(.08+.26*turn)));
      const edge=side<0 ? 0 : w-width, ear=side<0 ? width : w-width-earW;
      px(edge,h*.36,width,h*.39,skin);
      px(ear,h*.51,earW,h*.2,dark);
      px(ear,h*.54,earW,h*.12,shade(skin,1.18));
      if (turn>.42) {
        px(side<0 ? 0 : w-1,h*.46,1,1,'#211620');
        px(side<0 ? 0 : w-1,h*.56,1,h*.12,shade(skin,1.25));
      }
    }
    const headBand=mark?.band||C.band;
    if (headBand) {
      px(0, h * 0.22, w, h * 0.1, headBand);
      if (!bound&&h >= 15) px(0, h * 0.22, w, 1, shade(headBand, 1.16));
    }
    if(bound){
      PH.boundInk.features(c,C,bound,left,top,w,h,facing,glance);
      c.restore();
      if (!away && C.inkKey === 'sadams' && !profile && w >= 9) {
        // 留住嘴角和下颌下的颈部间隙。
        px(w*.16,h*.87,w*.68,h*.11,hr);
        px(w*.26,h*.96,w*.48,h*.09,hr);
      }
      if(!away && C.beard==='long'){px(w*.16,h*.89,w*.68,h*.19,hr);px(w*.24,h,w*.52,h*.19,hr);}
      return top+h*.49;
    }
    if (!away) {
      const ey = h * 0.49, open = C.eyes === 'open', hooded = C.eyes === 'hooded';
      const es = Math.max(1, Math.floor(w * (open ? 0.22 : hooded ? 0.24 : 0.15))), ei = Math.max(1, Math.round(w * (open ? 0.2 : 0.19)));
      const eyes = profile ? [side > 0 ? w - ei - es : ei] : [ei, w - ei - es];
      const cx = w * 0.5 + side * w * 0.21, nose = shade(skin, fs.soft ? 0.91 : 0.81);
      const browWidth = es + (C.brow === 'heavy' ? 1 : 0) - (fs.soft ? 1 : 0), browColor = fs.soft ? shade(skin, 0.62) : hr;
      for (const ex of eyes) {
        if (w >= 10) px(ex, ey - (open ? 3 : C.brow === 'soft' ? 1 : 2), browWidth, 1, browColor);
        if (hooded) {
          px(ex, ey - 1, es, 1, shade(skin, 0.57));
          if (es > 1) px(ex, ey, es, 1, shade(skin, 1.48));
          px(ex + Math.floor(es / 2), ey, 1, 1, '#211620');
        } else if (open && es > 2) {
          px(ex, ey, es, 1, '#eee6da');
          px(ex + 1, ey + 1, es - 2, 1, '#eee6da');
          px(ex + Math.floor(es / 2), ey, 1, 2, '#3d2c24');
        } else {
          const eh = es * 0.74;
          if (es > 1) px(ex, ey, es, eh, '#eee6da');
          px(ex + (es > 1 && side >= 0 ? es - 1 : 0), ey, 1, eh, '#211620');
        }
      }
      if (!profile && C.brow === 'joined') px(ei, ey - 2, w - ei * 2, 1, hr);
      if (w >= 8) {
        px(cx, h * 0.58, w * 0.09, h * (fs.soft ? 0.06 : 0.1), nose);
        if (!fs.soft) px(cx - w * 0.09, h * 0.68, w * 0.18, 1, dark);
      }
      if (C.mask) {
        const frame = '#dfeced';
        px(w * 0.08, h * 0.36, w * 0.84, 1, frame);
        px(w * 0.08, h * 0.36, 1, h * 0.32, frame); px(w * 0.84, h * 0.36, 1, h * 0.32, frame);
        px(w * 0.08, h * 0.68, w * 0.84, 1, frame); px(cx, h * 0.48, 1, h * 0.2, frame);
      }
      const bd = C.beard === true ? 'full' : C.beard;
      if (bd === 'full' || bd === 'boxed' || bd === 'long') {
        const close = bd === 'full' && C.beardFit === 'close';
        const cheek = close ? 0.12 : bd === 'boxed' ? 0.16 : 0.22, cheekTop = close ? 0.67 : 0.62;
        px(0, h * cheekTop, w * cheek, h * (1 - cheekTop), hr); px(w * (1 - cheek), h * cheekTop, w * cheek, h * (1 - cheekTop), hr);
        px(0, h * 0.82, w, h * 0.18, hr); px(cx - w * 0.18, h * 0.73, w * 0.36, 1, hr);
      } else if (bd === 'goatee') {
        if (C.beardFit === 'light') {
          const beard = shade(skin, 0.46), moustache = shade(skin, 0.57);
          px(cx - w * 0.11, h * 0.86, w * 0.22, h * 0.12, beard);
          if (w >= 12) {
            px(cx - w * 0.17, h * 0.73, w * 0.13, 1, moustache);
            px(cx + w * 0.04, h * 0.73, w * 0.13, 1, moustache);
          } else px(cx - w * 0.13, h * 0.73, w * 0.26, 1, moustache);
        } else {
          px(cx - w * 0.14, h * 0.84, w * 0.28, h * 0.16, hr);
          if (C.smile) px(cx - w * 0.23, h * 0.72, w * 0.46, 1, hr);
        }
      } else if (bd === 'trimmed') {
        px(w * 0.04, h * 0.72, w * 0.1, h * 0.19, hr); px(w * 0.86, h * 0.72, w * 0.1, h * 0.19, hr);
        px(w * 0.1, h * 0.87, w * 0.8, h * 0.13, hr); px(cx - w * 0.17, h * 0.73, w * 0.34, 1, hr);
      } else if (bd === 'stubble') px(0, h * 0.85, w, h * 0.15, shade(skin, 0.64));
      if (w >= 8) px(cx - w * 0.12, h * 0.79, w * 0.24, 1, fs.soft ? shade(skin, 0.81) : dark);
      if (C.smile && w >= 8) {
        px(cx - w * 0.27, h * 0.77, w * 0.54, h * 0.12, dark);
        px(cx - w * 0.23, h * 0.77, w * 0.46, 1, '#fff3df');
      }
      if (bd === 'long') {
        c.restore();
        px(w * 0.16, h * 0.89, w * 0.68, h * 0.19, hr); px(w * 0.24, h, w * 0.52, h * 0.19, hr);
        return top + h * 0.49;
      }
    }
    c.restore();
    return top + h * 0.49;
  }

  const JERSEY_DIGITS = [
    [7, 5, 5, 5, 7], [2, 6, 2, 2, 7], [7, 1, 7, 4, 7], [7, 1, 7, 1, 7], [5, 5, 7, 1, 1],
    [7, 4, 7, 1, 7], [7, 4, 7, 5, 7], [7, 1, 1, 2, 2], [7, 5, 7, 5, 7], [7, 5, 7, 1, 7],
  ];
  const COMPACT_JERSEY_DIGITS = [
    [3, 2, 2, 2, 3], [1, 3, 1, 1, 1], [3, 1, 3, 2, 3], [3, 1, 3, 1, 3], [2, 2, 3, 1, 1],
    [3, 2, 3, 1, 3], [2, 2, 3, 3, 3], [3, 1, 1, 2, 2], [3, 2, 3, 2, 3], [3, 3, 3, 1, 1],
  ];
  // 球衣细节档位：1 = 号码描边 + 领口 / 袖口滚边，2 = 再加侧边条和短裤侧条
  let KIT_FX = 2;
  function drawJerseyNumber(c, C, torso, s) {
    const num = C.jerseyNo, torsoWidth = Math.round(torso.w);
    const compact = num.length === 2 && torsoWidth < 8;
    const digitWidth = compact ? 2 : 3, gap = compact && torsoWidth < 5 ? 0 : 1;
    const stride = digitWidth + gap, width = num.length * stride - gap;
    const scale = compact ? 1 : Math.max(1, Math.min(Math.floor((torsoWidth - 1) / width), Math.floor(s / 24)));
    const x = Math.round(lerpN(torso.a.x, torso.b.x, compact ? 0.2 : 0.66) - width * scale / 2);
    const y = Math.max(torso.top, Math.round(lerpN(torso.a.y, torso.b.y, 0.2) - 2.5 * scale));
    const glyph = (fn) => { for (let i = 0; i < num.length; i++) {
      const rows = (compact ? COMPACT_JERSEY_DIGITS : JERSEY_DIGITS)[num[i]];
      for (let r = 0; r < rows.length; r++) for (let col = 0; col < digitWidth; col++) {
        if (rows[r] & (1 << (digitWidth - 1 - col))) fn(x + (stride * i + col) * scale, y + r * scale);
      }
    } };
    if (C.jerseyOl && KIT_FX >= 1 && torsoWidth >= width * scale + 2) {
      c.fillStyle = C.jerseyOl; glyph((px, py) => c.fillRect(px - 1, py - 1, scale + 2, scale + 2));
    }
    c.fillStyle = C.jerseyInk;
    for (let i = 0; i < num.length; i++) {
      const rows = (compact ? COMPACT_JERSEY_DIGITS : JERSEY_DIGITS)[num[i]];
      for (let r = 0; r < rows.length; r++) for (let col = 0; col < digitWidth; col++) {
        if (rows[r] & (1 << (digitWidth - 1 - col))) c.fillRect(x + (stride * i + col) * scale, y + r * scale, scale, scale);
      }
    }
  }

  const trailHistory = new Map();
  let trailScene, trailView;
  function sprintTrail(pl, frame, capture) {
    if (!frame) return [];
    if (frame.scene !== trailScene || frame.view !== trailView) {
      trailHistory.clear(); trailScene = frame.scene; trailView = frame.view;
    }
    const K = PH.game.K, alpha = Math.max(0, Math.min(0.3, K.fxTrailAlpha));
    const count = Math.max(0, Math.min(5, Math.round(K.fxTrailCount)));
    const spacing = Math.max(0.025, Math.min(0.1, K.fxTrailSpacing));
    const w = PH.gait.spW(pl), weight = Math.max(0, Math.min(1, (w - 0.15) / 0.85));
    let state = trailHistory.get(pl.id);
    if (!alpha || !count || !weight || pl.anim !== 'run' || !(pl.speed > 0.9) || pl.off) {
      if (state) while (state.history.length) state.pool.push(state.history.pop());
      return [];
    }
    if (!state) { state = { history: [], pool: [] }; trailHistory.set(pl.id, state); }
    const { history, pool } = state;
    const last = history[history.length - 1], t = frame.time;
    if (last && (t < last.t || t - last.t > 0.2 || Math.hypot(pl.x - last.x, pl.y - last.y) > 2)) {
      while (history.length) pool.push(history.pop());
    }
    while (history.length && t - history[0].t > spacing * (count + 1)) pool.push(history.shift());
    const copies = [];
    for (let i = count; i >= 1; i--) {
      const target = t - spacing * i;
      let g;
      for (let j = history.length - 1; j >= 0; j--) if (history[j].t <= target + 1e-6) { g = history[j]; break; }
      if (g && Math.hypot(pl.x - g.x, pl.y - g.y) > 0.08) copies.push({ ...g, a: alpha * weight * Math.pow(1 - (i - 1) / count, 1.5) });
    }
    if (!history.length || t - history[history.length - 1].t >= spacing / 2 - 1e-6) {
      const snapshot = capture(pool.pop());
      snapshot.x = pl.x; snapshot.y = pl.y; snapshot.t = t;
      history.push(snapshot);
    }
    return copies;
  }

  // 只用靠镜头一侧的球员精灵遮挡球面采样点；沿用像素填充，不从画布读回。
  function ballOcclusionPaint(ball, J, ox, oy, s) {
    if (!ball || ball.mask === 31) return sctx;
    const bx = ball.x + 0.5 - ox, by = ball.y + 0.5 - oy, d = Math.max(1, Math.round(ball.r * 0.55));
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (const k in J) { const p = J[k]; l = Math.min(l, p.x); r = Math.max(r, p.x); t = Math.min(t, p.y); b = Math.max(b, p.y); }
    const pad = 0.6 * s + d + 2;
    if (bx < l - pad || bx > r + pad || by < t - pad || by > b + pad || bx < 0 || bx >= SZ || by < 0 || by >= SZ) return sctx;
    const sample = (x, y, w, h) => {
      const x1 = x + w, y1 = y + h, cx = bx >= x && bx < x1, cy = by >= y && by < y1;
      return (cx && cy ? 1 : 0) | (cy && bx - d >= x && bx - d < x1 ? 2 : 0) | (cy && bx + d >= x && bx + d < x1 ? 4 : 0)
        | (cx && by - d >= y && by - d < y1 ? 8 : 0) | (cx && by + d >= y && by + d < y1 ? 16 : 0);
    };
    let clip = 31, path = 0;
    const clips = [];
    return {
      set fillStyle(col) { sctx.fillStyle = col; },
      fillRect(x, y, w, h) { sctx.fillRect(x, y, w, h); if (ball.mask !== 31) ball.mask |= sample(x, y, w, h) & clip; },
      save() { sctx.save(); clips.push(clip); },
      restore() { sctx.restore(); clip = clips.pop(); },
      beginPath() { sctx.beginPath(); path = 0; },
      rect(x, y, w, h) { sctx.rect(x, y, w, h); path |= sample(x, y, w, h); },
      clip() { sctx.clip(); clip &= path; },
    };
  }

  // 全身像按自然站姿的肩宽定头部上限。不能用当前投影宽度，侧身或抬臂会让头忽大忽小。
  function headUnits(C, fs, cut) {
    const B=C.body, m=fs.model;
    const stature=1+(B.height/1.95-1)*1.55;
    const span=.42*stature*B.shoulder*cut.shoulderFit + .122*cut.upper;
    const size=m ? m.height/m.heads/25.4 : clampR(1+.38*(B.height-2),.91,1.11);
    const widthLimit=span*(C.style==='afro' ? .49 : .515);
    // 仍保留像素头像的辨识度，同时预留耳朵、蓬发和描边的空间。
    // 高个与小个都保留像素五官的可读性，避免脸长、头围和身高的缩放叠加。
    const natural = .29*size*B.headScale*fs.h;
    const faceH = clampR(natural, .29*stature, (C.style==='afro' ? .29 : .315)*stature);
    return Math.min(faceH/fs.h, widthLimit/fs.w);
  }
  // 关节、触球判定和训练身高仍使用原来的身体数据。
  const cuts = new WeakMap();
  function uniformCut(C, fs) {
    const B = C.body, m = fs.model;
    if (!B || !fs.points) return null;
    if (cuts.has(B)) return cuts.get(B);
    // 实验室的五个模型有分开的正面宽度、侧面厚度和围度。其余球员按自己的体型推算。
    const mass = clampR((B.limb - 1) / 1.1, -.4, 1);
    const muscle = clampR(B.armThickness / B.limb - 1, 0, .44);
    const reach = clampR(B.arm - 1, -.13, .17);
    const shape = (v, base) => clampR(v / base - 1, -.26, .26);
    const shoulders = m ? shape(m.shoulder / m.height, .268) : clampR((B.shoulder-1)*.3, -.16, .19);
    const arm = m ? shape(m.upper / m.height, .18) : muscle*.55 + mass*.1 - reach*.44;
    const thigh = m ? shape(m.thigh / m.height, .211) : mass*.12 - (B.legs-1);
    const calf = m ? shape(m.calf / m.height, .19) : mass*.055 - (B.legs-1)*.8;
    const cut = {
      chest: B.chest * (1 + .43 * shoulders),
      waist: B.waist * (m ? clampR(m.waist / m.chest / .933, .91, 1.07) : 1-.17*muscle),
      depth: m ? m.chestDepth / m.chest : .74 + mass*.075 - muscle*.11,
      belly: m ? m.waistDepth / m.waist : .736 + mass*.1 - muscle*.1,

      upper: B.armThickness * (1+.74*arm),
      thigh: B.limb * (1+.59*thigh), calf: B.limb * (1+.57*calf),
      hem: clampR(.776 - (m ? (m.knee/m.height-.30)*3.8 : (B.legs-1)*.53), .70, .83)
    };
    if (C.inkKey==='kobe') {
      // 湖人 24 号的球衣上宽下窄，露出膝上段，保持臂展与接球点不变。
      cut.chest*=1.05; cut.waist*=.84; cut.upper*=.98;
      cut.thigh*=.93; cut.calf*=.94; cut.hem=.735;
    }
    // 缩窄王治郅的球衣下摆，抵消大体型下限叠加身高后产生的腰宽倒挂。
    if (C.inkKey === 'hzhizhwa01') cut.waist *= 0.96;

    const stature = 1 + (B.height / 1.95 - 1) * 1.55;
    // 名单体型用于区分球员，不能把体重同时放大到骨架、球衣和手臂三次。
    const stock = clampR(.65 * mass + .35 * shoulders + muscle, -.35, 1);
    const scale = 1 + .64 * (stature - 1);
    const fit = (v, gain) => scale * (1 + gain * Math.tanh((v / scale - 1) / .88));
    const shoulder = 1 + .235 * Math.tanh((B.shoulder - 1) * 2.4);
    cut.shoulderFit = shoulder / B.shoulder;
    cut.hipFit = (1 + .147 * Math.tanh((B.hip-1)*2.5)) / B.hip;
    cut.chest = fit(cut.chest,.44);
    cut.waist = Math.min(fit(cut.waist,.38), cut.chest * (1 - .58*muscle));
    cut.upper = fit(cut.upper,.40);
    cut.forearm = fit(B.armThickness,.32);
    cut.thigh = fit(cut.thigh,.31);
    cut.calf = fit(cut.calf,.28);
    cut.hem -= .086;
    cut.shorts = cut.thigh * (1 - .085*Math.max(stock,0));
    cut.head = headUnits(C, fs, cut);
    // 用站姿脸框而非发型或镜头尺寸作标尺。下颌到衣领留约七分之一脸高，
    // 瘦高体型多留一点，肩颈厚实的体型收紧。存放相对缩放，保留转体和点头。
    const faceH = cut.head * fs.h, faceW = cut.head * fs.w;
    // 厚实球员的肩缝会高过衣领，也要给下颌留出空间。
    const collar = Math.max(.06, .06 * B.chest - .03, .061 * cut.upper - .03);
    const gap = clampR(.146 + (stature - 1) * .095 - stock * .034, .12, .17);
    cut.rise = (collar + faceH * (.5 + gap)) / (.29 * stature);
    cut.neck = faceW * clampR((.49 + stock * .13) * (B.neckScale || 1), .42, .62);
    styleSilhouette(C, cut);
    cuts.set(B, cut);
    return cut;
  }

  // 只在渲染层按本人选版型。肩、胯是相对基础骨架的宽度，其余是球衣和四肢的绘制系数。
  const signatureCuts = new Map();
  function signature(keys, shape, weight = .80) {
    for (const key of keys.split(' ')) signatureCuts.set(key, {...shape, weight});
  }
  // 宽肩组。海王加宽肩背，庄神保留厚腰和粗腿，让两人遮住号码后也能分开。
  signature('sadams', {follow:1.12, shoulder:1.74, chest:2.19, waist:1.40, upper:2.32, forearm:1.70, hip:1.24, thigh:1.62, calf:1.46, shorts:1.40}, 1);
  signature('drummond', {follow:.74, shoulder:1.67, chest:2.32, waist:2.40, upper:2.33, forearm:2.05, hip:1.57, thigh:2.11, calf:1.94, shorts:2.03}, 1);
  signature('hhowardw01', {follow:1.17, shoulder:1.77, chest:2.12, waist:1.19, upper:2.53, forearm:1.66, hip:1.10, thigh:1.55, calf:1.32, shorts:1.32}, 1);
  signature('karlmalone', {follow:1.16, shoulder:1.68, chest:2.14, waist:1.48, upper:2.42, forearm:1.89, hip:1.26, thigh:1.73, calf:1.55, shorts:1.51}, 1);
  signature('bwallace', {shoulder:1.74, chest:2.10, waist:1.36, upper:2.52, forearm:1.95, hip:1.24, thigh:1.70, calf:1.52, shorts:1.47}, 1);
  signature('embiid', {shoulder:1.62, chest:2.13, waist:1.79, upper:2.18, forearm:1.85, hip:1.40, thigh:1.85, calf:1.63, shorts:1.69}, 1);
  signature('admiral wilt hmournal01', {follow:1.08, shoulder:1.51, chest:1.94, waist:1.33, upper:2.03, forearm:1.63, hip:1.15, thigh:1.48, calf:1.35, shorts:1.33});
  signature('giannis hkempsh01 hstoudam01', {follow:1.02, shoulder:1.49, chest:1.84, waist:1.16, upper:1.91, forearm:1.48, hip:1.11, thigh:1.41, calf:1.25, shorts:1.23});
  signature('hgriffbl01 hoaklech01 hboozeca01 hjohnsla02 hmasonan01 hharremo01', {follow:1.04, shoulder:1.47, chest:1.83, waist:1.48, upper:2.00, forearm:1.64, hip:1.25, thigh:1.62, calf:1.45, shorts:1.46});
  // 厚重组。矮壮球员增大下半身的分量，超高内线保留长腿。
  signature('jokic hgasolma01 hvalanjo01 hbynuman01', {shoulder:1.39, chest:1.91, waist:2.13, upper:1.78, forearm:1.62, hip:1.41, thigh:1.79, calf:1.59, shorts:1.70});
  signature('luka harden draymond', {shoulder:1.33, chest:1.66, waist:1.72, upper:1.61, forearm:1.41, hip:1.30, thigh:1.57, calf:1.38, shorts:1.54});
  signature('barkley hunselwe01 hrandoza01 hloftoke01 hblairde01 hdavisgl01 htraylro01', {shoulder:1.45, chest:1.92, waist:2.17, upper:1.92, forearm:1.68, hip:1.49, thigh:1.95, calf:1.68, shorts:1.88});
  signature('nurkic hcouside01 hpekovni01 hjeffeal01 hmilleol01 hwhiteja01 hpittmde01 hsilerga01 hcurryed01', {shoulder:1.48, chest:2.05, waist:2.19, upper:1.92, forearm:1.77, hip:1.43, thigh:1.85, calf:1.62, shorts:1.81});
  signature('yao', {shoulder:1.31, chest:1.81, waist:1.53, upper:1.54, forearm:1.39, hip:1.40, thigh:2.11, calf:1.81, shorts:1.82}, 1);
  signature('hbhullsi01 hhamilth01', {shoulder:1.65, chest:2.35, waist:2.63, upper:2.22, forearm:2.02, hip:1.65, thigh:2.17, calf:1.91, shorts:2.12});
  signature('hmarjabo01 heatonma01', {shoulder:1.53, chest:2.04, waist:1.85, upper:1.91, forearm:1.68, hip:1.36, thigh:1.76, calf:1.55, shorts:1.68});
  signature('edey hmuresgh01 hlaudepr01 tackofall', {shoulder:1.36, chest:1.92, waist:1.88, upper:1.74, forearm:1.59, hip:1.37, thigh:1.94, calf:1.67, shorts:1.76});
  signature('kawhi rodman higuodan01', {follow:1.05, shoulder:1.30, chest:1.45, waist:1.06, upper:1.56, forearm:1.34, hip:1.04, thigh:1.22, calf:1.09, shorts:1.11});
  signature('bane mitchell hwestbru01 hrobinna01 hlowryky01 hboguemu01', {shoulder:1.26, chest:1.37, waist:1.10, upper:1.54, forearm:1.19, hip:1.09, thigh:1.31, calf:1.18, shorts:1.20});
  // 细长组。保留各自的肩线和原始手长，用袖口、裤脚与腿间留白表达长肢。
  signature('hbolma01', {shoulder:.76, chest:.68, waist:.62, upper:.64, forearm:.60, hip:.72, thigh:.70, calf:.61, shorts:.71}, 1);
  signature('wemby', {shoulder:.87, chest:.83, waist:.70, upper:.81, forearm:.72, hip:.79, thigh:.79, calf:.69, shorts:.82}, 1);
  signature('chet hbolbo01 hbradlsh01 hnevitch01 hclosske01', {shoulder:.83, chest:.79, waist:.71, upper:.72, forearm:.68, hip:.78, thigh:.76, calf:.67, shorts:.79});
  signature('porzingis ingram garnett mchale reggiemiller hbutlejo01 hsampsra01 hcoopemi01 bamba', {shoulder:.94, chest:.91, waist:.80, upper:.88, forearm:.79, hip:.90, thigh:.88, calf:.81, shorts:.88});

  function fitSignature(B, cut, shape) {
    // 同组保留一部分球员原有的宽度、腿型和臂围。肩宽相对身高，四肢按身高适当缩放。
    const scale = 1 + .55 * (B.height / 2.06 - 1);
    const weight = shape.weight;
    cut.shoulderFit = lerpN(cut.shoulderFit, shape.shoulder / B.shoulder, weight);
    cut.hipFit = lerpN(cut.hipFit, shape.hip / B.hip, weight);
    for (const part of ['chest','waist','upper','forearm','thigh','calf','shorts']) {
      cut[part] = lerpN(cut[part], shape[part] * scale, weight);
    }
    // 肩幅超过原骨架时肘部跟随，避免加宽的上臂和腰侧连成一块。
    cut.elbow = shape.follow;
  }

  // 先锁定头、颈和领口，再做剪影。只改投影宽度，保留名单骨架和手脚落点。
  function styleSilhouette(C, cut) {
    const B = C.body;
    const shape = signatureCuts.get(C.inkKey);
    if (shape) return fitSignature(B, cut, shape);
    if (C.inkKey === 'durant') {
      // 细长直线，提裤脚，留出手臂和球衣之间的空隙。
      cut.shoulderFit *= .86; cut.hipFit *= .84;
      cut.chest *= .80; cut.waist *= .75;
      cut.upper *= .66; cut.forearm *= .67;
      cut.thigh *= .70; cut.shorts *= .76; cut.calf *= .65;
      cut.hem -= .04;
    } else if (C.inkKey === 'curry') {
      // 后卫保持匀称，短而外扩的裤脚衬出轻快的小腿。
      cut.waist *= .90; cut.upper *= .94; cut.forearm *= .93;
      cut.shorts *= 1.10; cut.calf *= .9; cut.hem -= .045;
    } else if (C.buildTag === 'muscular' || C.buildTag === 'heavy') {
      // 普通力量型只取一部分原版块面。宽肩型强调倒三角，重型强调腰胯和腿。
      const heavy = C.buildTag === 'heavy';
      const power = C.inkKey === 'lebron', center = C.inkKey === 'shaq';
      const mix = power || center ? 1 : heavy ? .40 : .32;
      cut.shoulderFit = lerpN(cut.shoulderFit, 1, mix);
      cut.hipFit = lerpN(cut.hipFit, 1, mix * (heavy ? 1 : .50));
      cut.chest = lerpN(cut.chest, B.chest, mix);
      cut.waist = lerpN(cut.waist, B.waist * (heavy ? 1 : .84), mix);
      cut.upper = lerpN(cut.upper, B.armThickness * (heavy ? 1.08 : 1.22), mix);
      cut.forearm = lerpN(cut.forearm, B.armThickness, mix);
      cut.thigh = lerpN(cut.thigh, B.limb, mix);
      cut.shorts = lerpN(cut.shorts, B.limb, mix);
      cut.calf = lerpN(cut.calf, B.limb, mix * .8);
      if (power) {
        // 缩窄腋下与裤腰，留出负形，和重型中锋的整块轮廓拉开距离。
        cut.chest *= .94; cut.waist *= .84;
        cut.forearm *= .85; cut.shorts *= .86;
      }
    }
  }

  // 扑空滑行时腿随躯干放平，鞋尖朝后。只修显示用的站姿和落地弹簧，
  // 不改比赛取球骨架，也不挪动正在捞球、持球的手。
  function diveRig(pl, loose) {
    const P = pl.pose, t = clampR((P.lean - .8) / .6, 0, 1), flat = t*t*(3-2*t);
    // 散球仍能扑到时就沿用触球姿势，避免收球瞬间髋部突然抬起。
    if (loose || pl.hasBall || pl.grip || P.scoopHand) return visualRig(pl);
    const pose = { ...P, lA: lerpN(P.lA,-1.37,flat), lB: lerpN(P.lB,.22,flat),
      rA: lerpN(P.rA,-1.29,flat), rB: lerpN(P.rB,.28,flat) };
    const k = visualRig(Object.assign(Object.create(pl), { pose, sq: lerpN(pl.sq || 1,1,flat) }));
    for (const side of ['L','R']) {
      const toe = k['toe'+side], foot = k['foot'+side], len = distance3(toe,foot);
      const angle = pl.face + (P.yaw || 0) + (side === 'L' ? 1 : -1) * Math.PI * flat;
      toe[0] = foot[0] + len*Math.cos(angle); toe[1] = foot[1] + len*Math.sin(angle);
    }
    return k;
  }

  // 录像只保留 anim 和姿势，不能依赖 action。投影与人物共用这一帧的显示骨架。
  const isDiving = pl => pl.anim === 'dive' && pl.pose.lean > .8;
  // 已判脱手后才执行。只驱动画面，不把补抓手位送回盖帽、拾球或球的物理判定。
  function missedGripRig(pl, m) {
    const { t, level, lead, guard } = m;
    const ease = (a,b) => { const u = clampR((t-a)/(b-a),0,1); return u*u*(3-2*u); };
    const mix = (a,b,w) => a.map((x,i)=>lerpN(x,b[i],w));
    const c = Math.cos(pl.face), s = Math.sin(pl.face);
    const world = ([x,y,z]) => [pl.x+s*x+c*y, pl.y-c*x+s*y, pl.z+z];
    const ball = world(m.ball), light = level===1, hard = level===3;
    const load = ease(0,.085), reach = ease(.075,hard ? .16 : .19), slip = ease(hard ? .16 : .205,.32);
    // 轻碰：手先落至胸前，再由下往上捞，留出手腕合空的时间。
    const scoop = light ? ease(.071,.195) : 0, curl = light ? ease(.191,.258) : 0;
    const fade = (1-ease(.275,.38))*clampR(pl.z/.18,0,1);
    const pose = {...pl.pose};
    if (!guard) {
      // 肩先缩回，胸口追向下坠的球，失手后腿向前摆、手臂张开平衡。
      const drive = light ? ease(.071,.187)*(1-ease(.236,.34)) : reach*(1-slip);
      pose.lean = lerpN(pose.lean, (hard ? -.48 : light ? -.29 : -.32)+drive*(light ? .57 : hard ? .79 : .87),load*fade);
      pose.tilt *= 1-.83*drive;
      pose.yaw = (pose.yaw||0)+clampR(Math.atan2(-m.ball[0],m.ball[1]),-.65,.65)*drive*.68;
      if (light) pose.yaw += (lead==='R' ? 1 : -1)*.67*drive*fade;
      pose.lA += load*fade*(hard ? .65 : .27);
      pose.rA += load*fade*(hard ? .32 : .14);
    }
    // 撞停时原扣篮的前探位移被解除，短暂保留离手点到身体的偏移并在落地前消退。
    const shift = guard ? 0 : (1-ease(light ? .138 : .077,.34))*Math.min(1,.56/(Math.hypot(...m.origin)||1));
    const origin = guard ? [pl.x,pl.y] : world(m.origin);
    const k = visualRig(Object.assign(Object.create(pl),{pose,x:lerpN(pl.x,origin[0],shift),y:lerpN(pl.y,origin[1],shift)}));
    for (const side of ['L','R']) {
      const sign = side==='R'?1:-1, main = side===lead;
      const shoulder = k['sh'+side], rest = k['hand'+side];
      const offset = (out,front,up) => [shoulder[0]+s*sign*out+c*front,shoulder[1]-c*sign*out+s*front,shoulder[2]+up];
      let target;
      if (guard) {
        // 受力后将前臂撤出落球路线，保持高举，不随球向下拍。
        const high = light ? offset(-.07,-.24,.51) : offset(.08,-.16,.65);
        target = mix(world(m[side]),high,load);
      } else {
        const from = world(m[side]);
        from[0]+=shift*(origin[0]-pl.x); from[1]+=shift*(origin[1]-pl.y);
        if (light && main) {
          // 持球手先收至胸前，掌心向上去兜，错过后卷腕。按持球侧镜像，不依赖机位。
          const ready = mix(from,offset(.01,.39,-.165),load);
          const near = mix(ball,shoulder,.22);
          near[2] = ball[2] - .15 + curl*.375;
          target = mix(ready,near,scoop);
          target[2] -= .095*4*scoop*(1-scoop);
          target = mix(target,offset(.04,.32,.36),ease(.248,.31));
        } else if (light) {
          target = mix(from,offset(.51,-.32,-.2),load);
        } else {
          // 中等碰撞用双手兜球，重碰匆忙探手后向两侧摊开。
          const ready = mix(from,offset(.13,.32,.06),load);
          const spread = offset(hard ? .67 : .44, hard ? -.03 : .19, hard ? .08 : -.23);
          const close = main ? reach : ease(.095,hard ? .177 : .202);
          const sideGap = (hard ? .16 : .105)*sign;
          const chase = [ball[0]+sideGap*s-.125*c,ball[1]-sideGap*c-.125*s,ball[2]+.11];
          target = mix(mix(ready,chase,close),spread,slip);
        }
      }
      target = mix(rest,target,fade);
      const dist = distance3(target,ball);
      const clearance = guard ? .34 : BALL_R+.062;
      if (dist<clearance && dist>.001 && t>.025) target = mix(ball,target,clearance/dist);
      const elbow = k['el'+side].map((v,i)=>v-shoulder[i]);
      const guide = mix(elbow,[sign*s*.38-c*.14,-sign*c*.38-s*.14,-.6],fade);
      gripArm(k,side,target,false,true,true,guide);
      const hand = k['hand'+side], tip = k['fg'+side], len = distance3(hand,tip);
      const aim = guard ? [0,0,1] : light && main ?
        [c*(1-1.85*curl),s*(1-1.85*curl),.75] : [c-.35*sign*s,s+.35*sign*c,-.55];
      const dir = mix(tip.map((v,i)=>(v-hand[i])/(len||1)),aim,fade);
      // 限臂长后再用实际掌位验指尖。贴近球面时沿切向张开，避免半只手穿进球。
      const d = distance3(ball,hand);
      if (t>.025 && d<BALL_R+len+.02 && d>.001) {
        const normal = hand.map((v,i)=>(v-ball[i])/d);
        const inward = Math.min(0,dir.reduce((sum,v,i)=>sum+v*normal[i],0));
        for (let i=0;i<3;i++) dir[i] -= normal[i]*inward;
      }
      const scale = len/(Math.hypot(...dir)||1);
      k['fg'+side] = hand.map((v,i)=>v+dir[i]*scale);
    }
    return k;
  }
  // 只改变画面骨架。按触球时的世界方向挥出，再接回原动作。肩、臂长和所有比赛采样保持原值。
  function turnBlockSweep(shot, xy) {
    const copy={...shot};
    for (const key of ['dir','upper','lower','fingers']) {
      const [x,y,z]=shot[key];
      copy[key]=[...xy(x,y),z];
    }
    return copy;
  }
  function sweepRig(k, shot, t) {
    if (t<=0 || t>=.23) return k;
    const s=shot.side, v=shot.dir, power=shot.power;
    const ramp = x => { const u=clampR(x,0,1); return u*u*(3-2*u); };
    const heavy = shot.kind==='spike', soft = shot.kind==='tip';
    const swing = ramp(t/(heavy ? .078 : .098));
    const fall = ramp(t/(heavy ? .11 : .18)) * (heavy ? 1.55 : soft ? .42 : 1);
    const blend = ramp((t-.095)/.135);
    const out = {...k};
    function joint(to, from, start, drive, down) {
      const bone=k[to+s].map((x,i)=>x-k[from+s][i]), len=Math.hypot(...bone);
      const offset = v.map((x,i)=>power*(x*drive*swing-(i===2?down*fall:0)));
      const size=Math.hypot(...start)||1;
      const dot=offset.reduce((a,x,i)=>a+x*start[i]/size,0);
      const push=start.map((x,i)=>x/size*(1-dot)+offset[i]);
      // 高举时沿臂段方向的下压力会被切向投影抵消，重扣补上向出球侧压腕的转角，再按原骨长归一。
      if (heavy) {
        const turn = ramp((t-.012)/.082)*.66;
        for (let i=0;i<3;i++) push[i]=lerpN(push[i],i===2?-.64:v[i],turn);
      }
      const scale=len/(Math.hypot(...push)||1);
      const cos=clampR(push.reduce((a,x,i)=>a+x*scale*bone[i],0)/(len*len||1),-1,1);
      const theta=Math.acos(cos), w=Math.sin(theta);
      const dir=bone.map((x,i)=>w<.001 ? lerpN(push[i]*scale,x,blend) :
        (Math.sin((1-blend)*theta)*push[i]*scale+Math.sin(blend*theta)*x)/w);
      // 正面压帽的初始前臂有时折在脸前。分开插值俯角，避免横跨半圆时腕部弹回高点。
      if (heavy && blend>0 && blend<1) {
        const horizontal = Math.hypot(dir[0],dir[1]);
        const z = lerpN(push[2]*scale,bone[2],blend) - .12*len*Math.sin(Math.PI*blend);
        if (horizontal>1e-5) {
          const xy = Math.sqrt(Math.max(0,len*len-z*z))/horizontal;
          dir[0]*=xy; dir[1]*=xy; dir[2]=z;
        }
      }
      const n=Math.hypot(...dir);
      out[to+s]=out[from+s].map((x,i)=>x+(n>1e-6?dir[i]*len/n:bone[i]));
    }
    joint('el','sh',shot.upper,.40,.32);
    joint('hand','el',shot.lower,.78,.62);
    joint('fg','hand',shot.fingers,.79,1.12);
    return out;
  }
  function displayRig(pl, loose) {
    const P=pl.pose;
    if (P.blockSweep && !pl.hasBall) return sweepRig(visualRig(pl), P.blockSweep, P.blockSweep.t);
    if (P.blockLoad>0 && !pl.hasBall) {
      // 肘先弯，肩随后送出。两侧保持原有追帽和举手的高低差。
      const pose={...P};
      for (const arm of ['aL','aR']) {
        const w=P.blockLoad*clampR((P[arm+'p']-1.2)/1.3,0,1);
        pose[arm+'p'] -= .93*w;
        pose[arm+'e'] += Math.min(1.28,Math.max(0,2.12-P[arm+'e']))*w;
        pose[arm+'q'] += .17*w;
      }
      return visualRig(Object.assign(Object.create(pl),{pose}));
    }
    if (pl.pose.dropMiss && !pl.hasBall && pl.z>0) return missedGripRig(pl,pl.pose.dropMiss);
    return isDiving(pl) ? diveRig(pl, loose) : visualRig(pl);
  }

  // 只合成骨架包围框内的像素，冲刺残影和人物光照共用范围。
  function spriteBounds(J,s) {
    const pad = Math.ceil(s * 0.4 + 4);
    let minX = SZ, minY = SZ, maxX = 0, maxY = 0;
    for (const n in J) { const p = J[n]; minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
    const x = Math.max(0, Math.min(SZ - 1, Math.floor(minX - pad)));
    const y = Math.max(0, Math.min(SZ - 1, Math.floor(minY - pad)));
    const w = Math.max(1, Math.min(SZ - x, Math.ceil(maxX + pad) - x));
    const h = Math.max(1, Math.min(SZ - y, Math.ceil(maxY + pad) - y));
    return { x,y,w,h };
  }

  // 在绘制各材质之前换色。球衣、号码、肤色偶尔同色，不能靠回读最终帧识别材质。
  // 缓存跟随原配色数组。换装时会生成新数组，旧的连同色阶一起回收。
  const materialCache = new WeakMap();
  function materialRGB(rgb, scale, lift, tint = 0) {
    return '#' + rgb.map((v,i) => clampR(Math.round(v*scale + lift + (i===0 ? -4 : i===2 ? 6 : 0)*tint),0,255)
      .toString(16).padStart(2,'0')).join('');
  }
  function fabric(pair, band) {
    let shades = materialCache.get(pair);
    if (!shades) materialCache.set(pair, shades = []);
    if (shades[band]) return shades[band];
    const rgb = hexToRgb(pair[1]);
    const y = .2126*rgb[0] + .7152*rgb[1] + .0722*rgb[2];
    // 白衣保留肩部反光，暗衣留出与黑色外框的明度差。受光变化限制在几个色阶内。
    const light = clampR((y-148)/80,0,1), lift = clampR((74-y)*.23,0,13);
    const base = 1 + (band-4)*.008;
    const dye = k => materialRGB(rgb, base*(1-k*light), lift, light);
    return shades[band] = {
      body:dye(.103), shoulder:materialRGB(rgb,base*(1.04-.086*light),lift+2,light),
      fold:materialRGB(rgb,base*(.91-.10*light),lift*.76,light), shorts:dye(.118),
      shoe:dye(.065), toe:materialRGB(rgb,1.04,16+band*2)
    };
  }
  function playerLight(scene, pl) {
    if (!scene) return 18; // 五对五两种镜头共用室内顶光。
    const {dx,dy} = scene.cast;
    return (PH.courtLights.sample(sceneMap,pl.x+1.4*dx,pl.y+1.4*dy)/4-1)%31;
  }

  // 从受光侧向内取一像素，环境色只作用于人物本身。外框、技能、球权标识后画。
  function lightPlayer(scene, { x,y,w,h }, level, J, headSize) {
    sctx.save();
    sctx.globalCompositeOperation = 'source-atop';
    sctx.globalAlpha = scene.fillAlpha;
    sctx.fillStyle = scene.fill;
    sctx.fillRect(x,y,w,h);
    const { dx,dy } = scene.cast;
    const strength = scene.edge * Math.min(1,.62+level/36);
    function edge(color, dx, dy) {
      silx.globalCompositeOperation = 'source-over';
      silx.fillStyle = color;
      silx.fillRect(x,y,w,h);
      silx.globalCompositeOperation = 'destination-out';
      silx.drawImage(spr,x,y,w,h,x+dx,y+dy,w,h);
      // 发顶收光，腰以下降低一档。只动人物内侧的边，不覆盖队色外框。
      silx.globalAlpha = .55;
      silx.fillRect(Math.round(J.head.x-headSize*.6),Math.round(J.head.y-headSize),
        Math.ceil(headSize*1.2),Math.ceil(headSize));
      silx.globalAlpha = 1;
      const upper = clampR(Math.round(J.pelvis.y)-y,0,h);
      sctx.globalAlpha = strength;
      if (upper) sctx.drawImage(sil,x,y,w,upper,x,y,w,upper);
      sctx.globalAlpha = strength*.52;
      if (h>upper) sctx.drawImage(sil,x,y+upper,w,h-upper,x,y+upper,w,h-upper);
    }
    const lateral = dx*cam.ca - dy*cam.sa;
    if (scene.opposite) {
      const dx = Math.sign(cam.ca);
      edge(scene.opposite,dx,0);
      edge(scene.rim,-dx,1);
    } else edge(scene.rim,Math.abs(lateral)<.15 ? 0 : Math.sign(lateral),1);
    sctx.restore();
  }

  // 只收放画笔中心。肩髋沿各自的横轴偏移，肘膝跟随一部分，手脚仍在原接触点。
  function fitOutline(J, cut) {
    function pair(a,b,c,d,ratio,follow=.58) {
      const t = (1-ratio)*.5;
      for (const axis of ['x','y']) {
        const delta = (b[axis]-a[axis])*t;
        a[axis]+=delta; b[axis]-=delta;
        c[axis]+=delta*follow; d[axis]-=delta*follow;
      }
    }
    pair(J.shL,J.shR,J.elL,J.elR,cut.shoulderFit,cut.elbow);
    pair(J.hipL,J.hipR,J.kneeL,J.kneeR,cut.hipFit);
  }

  function drawPlayer(pl, opts) {
    const diving = isDiving(pl);
    const k = opts?.rig || displayRig(pl,opts?.loose ?? (PH.game.G.ball?.state === 'loose')), J = {};
    const base = proj(pl.x, pl.y, 0);
    // 近距离仰拍时地面投影可能远低于屏幕。避免离屏画布的上边裁掉仍在画内的头和手。
    const baseY = Math.round(base.y);
    const ox = Math.round(base.x) - OX, oy = Math.min(baseY - OY, -4);
    for (const n in k) { const p = proj(k[n][0], k[n][1], k[n][2]); J[n] = { x: p.x - ox, y: p.y - oy, d: p.d, s: p.s }; }
    const s = base.s, C = pl.col;
    const scene = opts?.lighting, lit = scene || opts?.indoor;
    const level = lit ? playerLight(scene,pl) : 0, band = Math.round(level/5);
    const cloth = lit && fabric(C.jersey,band);
    const shadeLeft = scene && scene.cast.dx*cam.ca - scene.cast.dy*cam.sa < 0;
    sctx.clearRect(0, 0, SZ, SZ);
    const segs = [];
    const seg = (a, b, w, col, bias = 0, top) => segs.push({ a: J[a], b: J[b], w: w * s, c: col, d: (J[a].d + J[b].d) / 2 + bias, top });
    // 体型夸张化：瘦的更瘦、壮的更壮（bw 偏离 1 的部分放大 1.5 倍）
    const bw = C.bw || 1, fb = Math.max(0.6, 1 + 1.5 * (bw - 1)), B = C.body;
    const facing = torsoYaw(pl) + cam.yaw, away = Math.sin(facing);
    const fs = headForm(C), cut = uniformCut(C, fs), profile = 1-away*away;
    const lw = B ? B.limb : (0.5 + 0.5 * fb) * 1.12;
    const tw = cut ? cut.chest * lerpN(1, cut.depth, profile) : B ? B.chest : (0.2 + 0.8 * fb) * 1.06;
    const waist = cut ? cut.waist * lerpN(1, cut.belly, profile) : B?.waist;
    const armWidth = cut?.forearm ?? (B ? B.armThickness : lw);
    const headSize = s * (cut?.head ?? .38 * (B ? B.headScale : .92+.08*Math.min(1.4,tw)));
    const orlando = C.inkKey === 'tmac' && PH.boundInk?.slot('tmac') === 'B';
    if (cut) fitOutline(J,cut);
    const shoulderTop = diving ? -Infinity : Math.ceil(J.head.y + 0.25 * Math.max(5, Math.round(headSize * fs.h)));
    for (const side of ['L', 'R']) {
      const hip = J['hip' + side], knee = J['knee' + side], hem = 'hem' + side;
      const length = cut?.hem ?? .82, thigh = cut?.thigh ?? lw;
      if (B) J[hem] = { x: lerpN(hip.x, knee.x, length), y: lerpN(hip.y, knee.y, length), d: lerpN(hip.d, knee.d, length) };
      const shortsEnd = B ? hem : 'knee' + side;
      seg('hip' + side, shortsEnd, (B ? 0.21 * (B.shortsScale || 1) : 0.17) * (cut?.shorts ?? thigh), C.shorts);
      if (C.kitPipe) segs[segs.length - 1].stripe = side;
      // 腿向下伸直时，裤边与膝上皮肤共用一条像素边界。屈膝和抬腿仍按关节深度遮挡。
      let edge;
      if (cut) {
        const slope = knee.y - hip.y - Math.abs(knee.x-hip.x);
        const upright = clampR((Math.min(slope, J['foot'+side].y-knee.y)/s-.08)/.17, 0, 1);
        // 逐渐松开裁剪，避免抬腿时裤脚跳变。
        if (upright > 0) {
          const pad = (1-upright) * s * .14 * Math.max(thigh, cut.calf);
          edge = Math.round(J[hem].y-pad);
          const shorts = segs[segs.length - 1];
          shorts.bottom = Math.round(J[hem].y+pad);
          // 正面收住两条裤腿，让重型内线也能读清双腿之间的负形。
          const span = Math.abs(hip.x-J.pelvis.x)*2 - .034*s;
          shorts.endWidth = lerpN(shorts.w, clampR(span, shorts.w*.76, shorts.w), upright*away*away);
        }
      }
      if (B) seg(hem, 'knee' + side, 0.135 * thigh, C.skin, 0, edge);
      seg('knee' + side, 'foot' + side, (B ? 0.12 : 0.11) * (cut?.calf ?? lw), C.skin, 0, edge);
      if (cut) segs[segs.length - 1].endWidth = Math.min(.125, .091 * cut.calf) * s;
      if (C.inkKey === 'curry') segs[segs.length-1].accent = [.54, .95, '#c3cedb', '#fffaf1'];
      if (orlando) segs[segs.length-1].accent = [.40, .72, C.shorts[0], C.shorts[1]];
    }
    seg('footL', 'toeL', 0.12, C.shoe, -0.01); seg('footR', 'toeR', 0.12, C.shoe, -0.01);
    if (orlando) {
      for (const g of segs.slice(-2)) {
        g.c = ['#183450', '#e8eff3'];
        if (Math.abs(g.b.x-g.a.x) > g.w) g.accent = [.08, .21, C.shorts[0], C.shorts[1]];
      }
    }
    const belt = cut ? Math.min(.21 * cut.thigh, .23 * lw) : .23 * lw;
    seg('hipL', 'hipR', B ? belt * (B.shortsScale || 1) : 0.2 * lw, C.shorts);
    if (B) {
      const P = J.pelvis, Q = J.chest;
      J.mid = { x: (P.x + Q.x) / 2, y: (P.y + Q.y) / 2, d: (P.d + Q.d) / 2 };
      const neckEnd = cut ? .72 : .55;
      J.neck = { x: lerpN(Q.x, J.head.x, neckEnd), y: lerpN(Q.y, J.head.y, neckEnd), d: Q.d };
      if (diving) {
        // 胸髋投影可以等高甚至上下颠倒。沿骨架画收腰球衣，避免按屏幕行插值时只剩一条线。
        seg('pelvis', 'chest', 0.32 * waist, C.jersey);
        segs[segs.length - 1].endWidth = 0.375 * tw * s;
      } else {
        seg('pelvis', 'mid', 0.32 * waist, C.jersey, 0, shoulderTop);
        seg('mid', 'chest', 0.375 * tw, C.jersey, 0, shoulderTop);
        if (cut || B.taper || C.pinstripes || C.kitPipe) {
          segs[segs.length - 2].hidden = true;
          segs[segs.length - 1].torso = true;
        }
      }
      // 从领口向下颌收窄，侧面也沿着胸到头的方向连接。
      const neck = cut ? cut.neck * 1.24 : .13 * (.72 * lw + .28 * B.shoulder) * (B.neckScale || 1);
      seg('chest', 'neck', neck, C.skin, .02);
      if (cut) segs[segs.length - 1].endWidth = cut.neck * .86 * s;
    } else seg('pelvis', 'chest', 0.31 * tw, C.jersey, 0, shoulderTop);
    if (cut) {
      // 保留肩缝上沿与领口高度，让袖口落在三角肌内侧。
      const t = clampR(.06 * (B.chest - cut.upper*.86) / (.42 * B.shoulder * cut.shoulderFit), .025, .32);
      const seam = (a,b) => ({x:lerpN(a.x,b.x,t), y:lerpN(a.y,b.y,t), d:a.d});
      J.seamL = seam(J.shL,J.shR); J.seamR = seam(J.shR,J.shL);
      seg('seamL','seamR',.12*B.chest,C.jersey,0,shoulderTop);
    } else seg('shL', 'shR', 0.12 * (B ? B.chest : 0.6 + 0.4 * fb), C.jersey, 0, shoulderTop);
    for (const side of ['L', 'R']) {
      const shooter = C.sleeve===side && cut && C.inkKey==='kobe' && C.trim;
      const sleeve = C.sleeve === side && !shooter ? [C.shorts[0], C.trim] : C.skin;
      const upper = (B ? 0.122 : 0.11) * (cut?.upper ?? armWidth), elbowTop = Math.round(J['el' + side].y - Math.max(1, Math.round(upper * s)) / 2);
      seg('sh' + side, 'el' + side, upper, sleeve, 0, Math.min(shoulderTop, elbowTop));
      if (cut) segs[segs.length - 1].endWidth = .106 * armWidth * s;
      if (shooter) segs[segs.length-1].accent=[.39,1,shade(shooter,.68),shooter];
      if (C.tattoos && C.sleeve !== side) {
        segs[segs.length - 1].tattoos = true;
      }
      const wrist = J['wrist'+side] ? 'wrist'+side : 'hand'+side;
      seg('el' + side, wrist, (B ? 0.106 : 0.095) * armWidth, sleeve);
      if (cut) segs[segs.length - 1].endWidth = .079 * armWidth * s;
      if (shooter) segs[segs.length-1].accent=[0,.8,shade(shooter,.68),shooter];
      if (orlando && side === 'L') segs[segs.length-1].accent = [0, .29, C.shorts[0], C.shorts[1]];
      if (C.wristband) segs[segs.length - 1].wristband = true;
      if (J['cup'+side]) {
        const width = cut?.forearm ?? lw;
        seg(wrist, 'cup'+side, .069*width, C.skin);
        seg('cup'+side, 'fg'+side, .052*width, C.skin);
      } else if (B || (pl.pose['fl' + side] || 0) > 0.15) seg('hand' + side, 'fg' + side, 0.075 * (cut?.forearm ?? lw), C.skin);
    }
    segs.push({ head: true, d: J.head.d - 0.02 });
    let carried;
    if (opts?.carry) {
      const b = opts.carry, pt = proj(b.x, b.y, b.z), side = pl.grip.oop.side, d = pt.d;
      carried = { x: Math.round(pt.x), y: Math.round(pt.y), r: Math.max(3, Math.round(BALL_R * pt.s)), spin: b.spin || 0, mask: 0 };
      // 手中的球在本人的头、躯干和手之间排序，不按脚底深度整颗盖住手（或被整个人盖掉）。
      segs.push({ carry: true, d });
      const finger = segs.find(g => g.a === J['hand' + side] && g.b === J['fg' + side]);
      if (finger && distance3(k['hand' + side], [b.x,b.y,b.z]) <= BALL_R + 0.002 && finger.b.d <= d + BALL_R * 0.5)
        finger.d = Math.min(finger.d, d - 0.002);
    }
    segs.sort((a, b) => b.d - a.d);
    const numberTorso = !diving && C.jerseyNo != null && Math.abs(away) > 0.55
      ? segs.find(g => g.a === (J.mid || J.pelvis) && g.b === J.chest) : null;
    let lastJersey;
    if (numberTorso) {
      const glyphWidth = C.jerseyNo.length === 2 ? 4 : 3;
      if (Math.round(numberTorso.w) < glyphWidth) numberTorso.w = glyphWidth;
      for (let i = segs.length - 1; i >= 0; i--) {
        if (segs[i].c === C.jersey && !segs[i].hidden) { lastJersey = segs[i]; break; }
      }
    }
    const paint = ballOcclusionPaint(opts?.ball, J, ox, oy, s);
    for (const g of segs) {
      if (g.carry) {
        ballPixels(sctx, carried.x - ox, carried.y - oy, carried.r, carried.spin, false, false, band);
      } else if (g.head) {
        drawHead(paint, C, J.head.x, J.head.y, headSize, PH.headYaw(pl) + cam.yaw, fs, pl.pose.neckYaw!=null, !!lit);
      } else if (g.torso) {
        const top = Math.max(shoulderTop, Math.round(J.chest.y - 0.06 * s));
        const bottom = Math.max(top + 1, Math.round(J.pelvis.y + 0.07 * s));
        const shadeSide=PH.boundInk?.of(C)&&PH.boundInk.seam(C.jersey[1]);
        for (let y = top; y <= bottom; y++) {
          const t = (y - top) / (bottom - top), width = Math.max(1, Math.round(lerpN(0.375 * tw, 0.32 * waist, t) * s));
          const x = Math.round(lerpN(J.chest.x, J.pelvis.x, t) - width / 2);
          paint.fillStyle = C.jersey[0]; paint.fillRect(x, y, width, 1);
          paint.fillStyle = cloth ? (t < .10 ? cloth.shoulder : t > .82 ? cloth.fold : cloth.body) : C.jersey[1];
          paint.fillRect(x, y, Math.max(1, width - 1), 1);
          if (cloth && width >= 7 && t >= .10 && t <= .82) {
            const band = Math.max(1,Math.floor(width*(t>.43 ? .22 : .15)));
            paint.fillStyle = cloth.fold;
            paint.fillRect(shadeLeft ? x+1 : x+width-band-1,y,band,1);
          }
          if (shadeSide && width>=10){const band=Math.max(1,Math.floor(width/10));paint.fillStyle=shadeSide;paint.fillRect(x+width-band-1,y,band,1);}
          if (C.pinstripes && width >= 5) {
            sctx.fillStyle = C.pinstripes;
            for (const u of PINSTRIPES) sctx.fillRect(x + Math.round(u * (width - 2)), y, 1, 1);
          }
          if (C.kitPipe && width >= 5) {
            sctx.fillStyle = C.kitPipe;
            const nw = Math.max(2, Math.round(0.07 * s)), cx = Math.round(lerpN(J.chest.x, J.pelvis.x, t));
            if (C.inkKey==='kobe' && away<-.5 && width>=12 && y-top<=Math.round(s*.055)) {
              // 顺着衣身的透视画浅 V 领，领口始终落在球衣色块内。
              const d = Math.min((width>>1)-2, Math.round((Math.round(s*.055)-(y-top))*1.45));
              if (d>0) { sctx.fillStyle=C.skin[1]; sctx.fillRect(cx-d,y,2*d,1); }
              sctx.fillStyle=C.trim;
              sctx.fillRect(cx-d-1,y,2,1); sctx.fillRect(cx+d-1,y,2,1);
            } else if (y === top) sctx.fillRect(cx - (nw >> 1) - 1, y, nw + 2, 1);
            else if (y === top + 1) { sctx.fillRect(cx - (nw >> 1) - 1, y, 1, 1); sctx.fillRect(cx + nw - (nw >> 1), y, 1, 1); }
            if (KIT_FX >= 2 || t < 0.28) { sctx.fillRect(x, y, 1, 1); sctx.fillRect(x + width - 1, y, 1, 1); }
          }
        }
        if (g === lastJersey) drawJerseyNumber(sctx, C, numberTorso, s);
      } else if (g.hidden) {
        continue;
      } else {
        const shoe = lit && (g.a === J.footL || g.a === J.footR);
        let color = g.c[1];
        if (lit) {
          if (g.c === C.jersey) color = g.a === J.shL ? cloth.shoulder : cloth.body;
          else if (g.c === C.shorts) color = fabric(g.c,band).shorts;
          else if (shoe) color = fabric(g.c,band).shoe;
        }
        brush(paint, g.a.x, g.a.y, g.b.x, g.b.y, g.w, g.c[0], color, g.top, !!B && (g.c === C.jersey || g.c === C.shorts || !!g.endWidth), g.endWidth, g.accent, g.bottom);
        // 局部亮点跟着鞋尖和裸露的三角肌走，护臂和纹身按原来的遮挡顺序绘制。
        const shoulder = g.c === C.skin && (g.a === J.shL || g.a === J.shR);
        if (lit && (shoe || shoulder) && g.w >= 3 && band >= 2) {
          const u = shoe ? .78 : .26;
          const px = Math.round(lerpN(g.a.x,g.b.x,u)), py = Math.round(lerpN(g.a.y,g.b.y,u));
          sctx.globalAlpha = shoe ? 1 : .055 + band*.012;
          sctx.fillStyle = shoe ? fabric(g.c,band).toe : '#ffe5c8';
          sctx.fillRect(px, Math.max(g.top ?? -Infinity,py), g.w>=7 ? 2 : 1, 1);
          sctx.globalAlpha = 1;
        }
        if (g.stripe && KIT_FX >= 2 && g.w >= 4) {
          const sign = Math.sign(g.a.x - J.pelvis.x) || (g.stripe === 'L' ? -1 : 1);
          const off = sign * (Math.round(g.w) / 2 - 1);
          const end = sign * (Math.round(g.endWidth ?? g.w) / 2 - 1);
          brush(sctx, g.a.x + off, g.a.y, g.b.x + end, g.b.y, 1, C.kitPipe, null, g.top, false, undefined, null, g.bottom);
        }
        if (g.wristband) {
          const x = lerpN(g.a.x, g.b.x, 0.81), y = lerpN(g.a.y, g.b.y, 0.81);
          const dx = g.b.x - g.a.x, dy = g.b.y - g.a.y, len = Math.hypot(dx, dy) || 1;
          const half = g.w * 0.35 / len, nx = dy * half, ny = -dx * half;
          brush(sctx, x - nx, y - ny, x + nx, y + ny, Math.max(2, 0.046 * s), ...C.wristband);
        }
        if (g.tattoos) {
          sctx.fillStyle = '#344947';
          for (const t of [0.25, 0.4, 0.65]) {
            const x = Math.round(lerpN(g.a.x, g.b.x, t)), y = Math.max(g.top || 0, Math.round(lerpN(g.a.y, g.b.y, t)));
            sctx.fillRect(x - 1, y, Math.max(1, Math.round(g.w * 0.65)), 1);
          }
        }
        if (g === lastJersey) drawJerseyNumber(sctx, C, numberTorso, s);
      }
    }
    // 仅通用球衣留装饰。球队明确传入 null 表示号码未考证，不能画得像 1 或 11 号。
    if (!diving && C.jerseyNo === undefined && s > 20 && Math.abs(away) > 0.3) {
      const mx = Math.round((J.pelvis.x + J.chest.x) / 2), my = Math.round((J.pelvis.y * 0.35 + J.chest.y * 0.65));
      sctx.fillStyle = C.trim; sctx.fillRect(mx - 2, my, 3, Math.max(3, Math.round(0.14 * s)));
      if (pl.id === 1) sctx.fillRect(mx + 2, my, 1, Math.max(3, Math.round(0.14 * s)));
    }
    if (opts && opts.ghost) {
      silx.globalCompositeOperation = 'source-over'; silx.clearRect(0, 0, SZ, SZ); silx.drawImage(spr, 0, 0);
      silx.globalCompositeOperation = 'source-in'; silx.fillStyle = opts.ghost.c; silx.fillRect(0, 0, SZ, SZ);
      ctx.globalAlpha = opts.ghost.a; ctx.drawImage(sil, ox, oy); ctx.globalAlpha = 1; return null;
    }
    const bounds = opts?.lighting && spriteBounds(J,s);
    if (bounds) lightPlayer(scene,bounds,level,J,headSize);
    const trail = sprintTrail(pl, opts && opts.trail, (snapshot = {}) => {
      const { x,y,w,h } = bounds || spriteBounds(J,s);
      const image = snapshot.image || document.createElement('canvas');
      if (!snapshot.image || image.width < w || image.height < h) {
        image.width = Math.max(snapshot.image ? image.width : 0, Math.ceil(w / 16) * 16);
        image.height = Math.max(snapshot.image ? image.height : 0, Math.ceil(h / 16) * 16);
      }
      const c = image.getContext('2d'); c.clearRect(0, 0, image.width, image.height);
      c.drawImage(spr, x, y, w, h, 0, 0, w, h);
      return Object.assign(snapshot, { image, dx: x - OX, dy: y + oy - baseY, s, w, h });
    });
    if (trail.length) ctx.save();
    for (const g of trail) {
      const p = proj(g.x, g.y, 0), scale = p.s / g.s;
      ctx.globalAlpha = g.a;
      ctx.drawImage(g.image, 0, 0, g.w, g.h, Math.round(p.x + g.dx * scale), Math.round(p.y + g.dy * scale), Math.round(g.w * scale), Math.round(g.h * scale));
    }
    if (trail.length) ctx.restore();
    const skA = pl.skAu && pl.skAu > PH.game.G.time, grA = !skA && pl.grabT && PH.game.G.time - pl.grabT < 0.36 && ((PH.game.G.time - pl.grabT) * 16 | 0) % 2 === 0;
    if (!opts?.obscuresCharge && (pl.tkOn > 0 || skA || grA)) {
      // 主宰：身上一圈跳动的橙色火光描边；专属技能触发：金白色
      const Gt = PH.game.G.time, pu = 0.55 + 0.45 * Math.sin(Gt * 10 + pl.id);
      silx.globalCompositeOperation = 'source-over'; silx.clearRect(0, 0, SZ, SZ); silx.drawImage(spr, 0, 0);
      silx.globalCompositeOperation = 'source-in'; silx.fillStyle = grA ? '#ffffff' : skA ? (Math.sin(Gt * 30) > 0 ? '#ffffff' : '#ffd24a') : Math.sin(Gt * 23) > 0 ? '#ff8a2a' : '#ffd24a'; silx.fillRect(0, 0, SZ, SZ);
      ctx.globalAlpha = 0.5 + 0.4 * pu; const o2 = 2 + Math.round(pu);
      ctx.drawImage(sil, ox - o2, oy); ctx.drawImage(sil, ox + o2, oy); ctx.drawImage(sil, ox, oy - o2 - 1); ctx.drawImage(sil, ox, oy + 1);
      ctx.drawImage(sil, ox - 1, oy - 2); ctx.drawImage(sil, ox + 1, oy - 2); ctx.globalAlpha = 1;
    }
    silx.globalCompositeOperation = 'source-over'; silx.clearRect(0, 0, SZ, SZ); silx.drawImage(spr, 0, 0);
    silx.globalCompositeOperation = 'source-in';
    // 接住拦下的球：在常态轮廓外多描一笔，身体和脸保留原色；追人不追球，不推动镜头。
    const snap = opts?.interceptSnap;
    if (snap && snap.interceptBy === pl.id && snap.t >= 0 && snap.t < snap.life) {
      const grab = snap.interceptSnap === 'catch', u = snap.t / snap.life;
      const w = grab && snap.t < 0.055 && s >= 24 ? 3 : 2;
      silx.fillStyle = grab && snap.t < 0.055 ? '#fffbea' : snap.col; silx.fillRect(0, 0, SZ, SZ);
      ctx.save(); ctx.globalAlpha *= (grab ? 0.97 : 0.64) * Math.min(1, (1 - u) / 0.7);
      ctx.drawImage(sil, ox - w, oy); ctx.drawImage(sil, ox + w, oy);
      ctx.drawImage(sil, ox, oy - w); ctx.drawImage(sil, ox, oy + w); ctx.restore();
    }
    // 两边视角都用红队姓名的字色标记对手。
    silx.fillStyle = opts?.flash ? '#ffffff' : opts?.enemy ? curCol(PH.game.TEAMS[1].css) : '#15101f';
    silx.fillRect(0, 0, SZ, SZ);
    if (!opts?.obscuresCharge) {
      ctx.drawImage(sil, ox - 1, oy); ctx.drawImage(sil, ox + 1, oy); ctx.drawImage(sil, ox, oy - 1); ctx.drawImage(sil, ox, oy + 1);
    }
    ctx.drawImage(spr, ox, oy);
    if (pl.stun > 0.05 && !pl.pose.strip && (!pl.stunK || pl.stunK === 'off' || pl.stunK === 'bodyBump' || pl.stunK === 'passBump')) {
      const hp = proj(k.head[0], k.head[1], k.head[2] + 0.3);
      for (let i = 0; i < 3; i++) { const a = PH.game.G.time * 9 + i * 2.1; ctx.fillStyle = '#ffe14a'; ctx.fillRect(Math.round(hp.x + Math.cos(a) * 7), Math.round(hp.y + Math.sin(a) * 2.5), 2, 2); }
    }
    return { k: k, head: proj(k.head[0], k.head[1], k.head[2]), carried };
  }

  function ballTrace(b, p, r) {
    const pass = b.state === 'pass';
    if ((!pass && b.state !== 'loose') || b.dead || b.under || b.slam) return;
    const vx = b.vx || 0, vy = b.vy || 0;
    if (Math.hypot(vx, vy) < (pass ? 4.5 : 6)) return;
    const t = 0.056, z = pass ? b.z : Math.max(BALL_R, b.z - (b.vz || 0) * t);
    const q = proj(b.x - vx * t, b.y - vy * t, z);
    const dx = p.x - q.x, dy = p.y - q.y, len = Math.hypot(dx, dy);
    const start = r + 3, span = Math.min(20, Math.floor(len), r * 3 + 6) - start;
    if (q.d < 1 || span < 3) return;
    // 少量渐隐的像素粒子，留一点横向散开和空隙，别连成实线。
    const n = Math.min(4, 1 + Math.floor(span / 3)), ux = dx / len, uy = dy / len;
    const spin = (b.spin || 0) * 0.8, spread = Math.min(2.2, r * 0.36);
    ctx.save();
    for (let i = n - 1; i >= 0; i--) {
      const u = i / (n - 1), at = start + span * u;
      const drift = Math.sin(spin + i * 2.3) * spread * (0.6 + 0.4 * u);
      const w = i === 0 && r >= 5 ? 2 : 1;
      ctx.fillStyle = i === 0 ? '#ffe4b8' : '#ffd396';
      ctx.globalAlpha = 0.62 * (1 - 0.76 * u);
      ctx.fillRect(Math.round(p.x - ux * at - uy * drift) - (w >> 1),
        Math.round(p.y - uy * at + ux * drift) - (w >> 1), w, w);
    }
    ctx.restore();
  }

  // 球皮使用独立的窄色阶，暗处保留橙色，亮地面上靠深轮廓区分。金球和闪烁仍用技能色。
  const BALL_LEATHER = ['#ffa556','#ffa152','#ff9e4c','#ff9b47','#fc9844','#fa9540','#f7923e'];
  // 大圆的朝镜头半圈。法线转到屏幕坐标后，沿长轴和压扁的短轴采样，保留整像素球缝。
  function ballArc(c, cx, cy, r, x, y, z) {
    const down = -y * cam.uy - z * cam.uz, near = -y * cam.fy - z * cam.fz;
    const len = Math.hypot(x, down);
    if (len < 1e-5) return; // 正好与球的轮廓重合
    const u = x / len, v = down / len, steps = 4 * r, radius = r - 0.6;
    for (let i = 0; i <= steps; i++) {
      const angle = Math.PI * i / steps;
      const a = radius * Math.cos(angle), b = -radius * near * Math.sin(angle);
      c.fillRect(cx + Math.floor(b * u - a * v), cy + Math.round(b * v + a * u), 1, 1);
    }
  }

  function ballSeams(c, cx, cy, r, spin, flight) {
    if (flight) {
      // 后旋：球顶往来球方向转。只取水平球路，过弧顶不反转。录像逐帧、倒放均直接用当帧角度。
      const { dx, dy, angle } = flight, co = Math.cos(angle), si = Math.sin(angle);
      ballArc(c, cx, cy, r, dx * co, dy * co, si);
      // 第二道缝相对转轴倾斜，侧拍时仍能看到它从球心卷到球边。
      ballArc(c, cx, cy, r, 0.6 * dy - 0.8 * dx * si, -0.6 * dx - 0.8 * dy * si, 0.8 * co);
      return;
    }
    const off = Math.round(Math.sin(spin) * r * 0.6);
    c.fillRect(cx + off, cy - r + 1, 1, r * 2 - 1);
    c.fillRect(cx - r + 1, cy + Math.round(Math.cos(spin * 0.7) * r * 0.4), r * 2 - 1, 1);
  }

  function ballPixels(c, cx, cy, r, spin, gold, fl, band, flight) {
    if (fl || gold) ellipse(c, cx, cy, r + 2, r + 2, '#211626');
    ellipse(c, cx, cy, r + 1, r + 1, fl ? '#fff6c8' : gold ? '#ffe58a' : '#492329');
    ellipse(c, cx, cy, r, r, gold ? '#b67b12' : '#b4501e');
    ellipse(c, cx - 0.5, cy - 0.5, r - 0.6, r - 0.6, gold ? '#ffd34e' : BALL_LEATHER[band]);
    c.fillStyle = gold ? '#916014' : '#7a3212';
    ballSeams(c, cx, cy, r, spin, flight);
    c.fillStyle = gold ? '#fff5b5' : '#ffe8c5'; c.fillRect(cx - Math.max(1, r >> 1), cy - Math.max(1, r >> 1), 1, 1);
  }
  function drawBall(b, scene) {
    const p = proj(b.x, b.y, b.z), r = Math.max(3, Math.round(BALL_R * p.s));
    const cx = Math.round(p.x), cy = Math.round(p.y);
    const cue = PH.game && PH.game.pokeCue && PH.game.pokeCue();
    const gold = cue && cue.gold;
    const fl = b.fl > 0 && ((b.fl * 18) | 0) % 2 === 0;
    if (!gold && p.d > 1) ballTrace(b, p, r);
    const level = scene ? (PH.courtLights.sample(sceneMap,b.x,b.y)/4-1)%31 : 15;
    const speed = Math.hypot(b.vx, b.vy);
    // 现有投篮/传球角速度为 9/10 rad/s。球皮分别约 2.1/1.2 转每秒，不改变物理、拖尾和存档。
    const flight = (b.state === 'shot' || b.state === 'pass') && speed > 0.1 ? {
      dx: (b.vx * cam.ca - b.vy * cam.sa) / speed,
      dy: (b.vx * cam.sa + b.vy * cam.ca) / speed,
      angle: (b.spin || 0) * (b.state === 'shot' ? 1.5 : 0.75)
    } : null;
    ballPixels(ctx, cx, cy, r, b.spin, gold, fl, Math.round(level/5), flight);
    if (gold) {
      const phase = PH.game.G.time * Math.PI * 2 * PH.game.K.stlPokeHz, hx = cx + Math.sin(phase) * r * 0.45, hy = cy - r * 0.35;
      ctx.save(); ctx.globalAlpha = cue.glow; ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(hx) - 1, Math.round(hy), 3, 1); ctx.fillRect(Math.round(hx), Math.round(hy) - 1, 1, 3);
      ctx.restore();
    }
    if (!b.under && !b.slam && b.state !== 'dead' && p.d > 1 && cx >= 0 && cx < W && cy >= 0 && cy < H)
      return { x: cx, y: cy, r, spin: b.spin || 0, flight, gold, mask: 0 };
  }

  let ballGhostCv, ballGhostCtx;
  function drawOccludedBall(ball) {
    if (!(ball?.mask & 1)) return;
    // 球心及周围至少三点被挡时，才在原球位叠一颗半透明篮球。
    const edges = ball.mask >> 1, rest = edges & (edges - 1);
    if (!(rest & (rest - 1))) return;
    const { x, y, r, spin, gold } = ball, c = r + 2, size = 2 * c + 1;
    const cap = Math.ceil(size / 16) * 16;
    if (!ballGhostCv) {
      ballGhostCv = document.createElement('canvas');
      ballGhostCv.width = ballGhostCv.height = cap;
      ballGhostCtx = ballGhostCv.getContext('2d');
    } else if (ballGhostCv.width < size) ballGhostCv.width = ballGhostCv.height = cap;
    const g = ballGhostCtx;
    g.clearRect(0, 0, size, size);
    ellipse(g, c, c, r, r, gold ? '#b57e32' : '#b87350');
    ellipse(g, c - 0.5, c - 0.5, r - 0.6, r - 0.6, gold ? '#ffdb78' : '#ffb371');
    g.fillStyle = gold ? '#91612b' : '#7f4635';
    ballSeams(g, c, c, r, spin, ball.flight);
    const h = c - Math.max(1, r >> 1);
    g.fillStyle = '#ffe3b7'; g.fillRect(h, h, 1, 1);
    // 先画好球，再整张混合一次，避免高光和球面叠加成实心。
    ctx.save(); ctx.globalAlpha *= 0.55;
    ctx.drawImage(ballGhostCv, 0, 0, size, size, x - c, y - c, size, size);
    ctx.restore();
  }

  // 投影先合成一层，交叠的四肢不会加倍变黑。脚下原有的接触影仍负责标示落点。
  let shadowLayer;
  function castShadows(G, scene, first, fade) {
    if (!shadowLayer || shadowLayer.canvas.height !== H || shadowLayer.canvas.width !== W) {
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      shadowLayer = canvas.getContext('2d');
    }
    const c = shadowLayer, rigs = [], { dx,dy,color,alpha } = scene.cast;
    c.clearRect(0,0,W,H);
    c.strokeStyle = color;
    c.lineCap = 'round';
    function ground(x,y,z) {
      const h = Math.max(0,z);
      return proj(x+h*dx,y+h*dy,0);
    }
    function stroke(a,b,width) {
      if (Math.min(a.d,b.d)<=.5) return;
      c.lineWidth = Math.max(1,Math.round(width*(a.s+b.s)*.5));
      c.beginPath(); c.moveTo(a.x,a.y); c.lineTo(b.x,b.y); c.stroke();
    }
    function blob(q, radius) {
      if (q.d<=.5) return;
      ellipse(c,q.x,q.y,radius*q.s,radius*q.s*Math.min(1,.38+Math.abs(dy)*.46),color);
    }
    for (const p of G.players) {
      if (p.off) continue;
      const k = rigs[p.id] = displayRig(p,G.ball.state==='loose'), q = {};
      c.globalAlpha = fade?.[p.id] ?? 1;
      for (const n in k) q[n] = ground(...k[n]);
      const cut = uniformCut(p.col,headForm(p.col));
      if (cut) fitOutline(q,cut);
      stroke(q.pelvis,q.chest,.36);
      stroke(q.chest,q.head,.16);
      stroke(q.shL,q.shR,.16);
      stroke(q.hipL,q.hipR,.19);
      blob(q.head,.18);
      for (const s of ['L','R']) {
        stroke(q['hip'+s],q['knee'+s],.19);
        stroke(q['knee'+s],q['foot'+s],.13);
        stroke(q['foot'+s],q['toe'+s],.12);
        stroke(q['sh'+s],q['el'+s],.125);
        stroke(q['el'+s],q['hand'+s],.11);
      }
    }
    c.globalAlpha = 1;
    const b = G.ball;
    if (!G.intro) blob(ground(b.x,b.y,b.z),BALL_R);
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.drawImage(c.canvas,0,first,W,H-first,0,first,W,H-first);
    ctx.restore();
    return rigs;
  }

  // 宽步超出身体主影时，给真正压在地上的鞋补一小块接触影。
  function jabShadow(p, rad, rig) {
    if (p.pose?.laneW > 0.5) {
      const k = rig || visualRig(p);
      for (const foot of [k.footL, k.footR]) if (foot[2] < 0.17 && Math.hypot(foot[0] - p.x, foot[1] - p.y) > rad * 0.6)
        shadow(foot[0], foot[1], 0, rad * 0.32 * Math.min(1, (0.17 - foot[2]) / 0.10));
    }
    const J = jabPose(p);
    if (J && J.e > 0.05) shadow(J.st[0], J.st[1], 0, rad * 0.45 * Math.min(1, J.e * 1.5));
  }
  function shadow(x, y, z, rad) {
    const p = proj(x, y, 0);
    const k = Math.max(0.35, 1 - z * 0.22);
    ellipse(ctx, p.x, p.y, rad * p.s * k, rad * p.s * 0.34 * k, 'rgba(10,8,30,0.34)');
  }

  const RIM_AT_REST = { x: 0, y: 0, spring: 0, net: 0 };
  function rimMotion(I) {
    if (!I || !(I.T > 0) || I.t >= I.T) return RIM_AT_REST;
    const t = I.t, w = (1 - t / I.T) ** 2, a = [1.3, 3.4, 5.5][I.tier - 1] || 0;
    return { x: Math.sin(t * 53) * a * w, y: Math.cos(t * 38) * a * w * 0.72,
      spring: Math.cos(t * 54) * a * w * 0.018, net: Math.max(0, 1 - t * 3.5) * a * 0.11 };
  }
  PH.rimMotion = rimMotion;
  function drawBackboard(dx, dy, broken) {
    // 用四个真实角点画玻璃和白框。侧拍时两条竖边的高度不同，背面左右次序也会互换。
    const pb = proj(0, 15.3, 0), pt = proj(0, 15.3, 3.3), arm = proj(0, BOARD_Y, 3.3);
    const pw = Math.max(3, Math.round(.27 * pb.s));
    const segment = (p, q, width, col) => {
      if (Math.max(p.x,q.x)<-width || Math.min(p.x,q.x)>W+width ||
          Math.max(p.y,q.y)<-width || Math.min(p.y,q.y)>H+width) return;
      brush(ctx, p.x, p.y, q.x, q.y, width, col);
    };
    if (pt.d > .5) {
      segment(pb,pt,pw+2,'#15101f'); segment(pb,pt,pw,POLE[0]);
      segment(pb,pt,Math.max(1,pw>>2),POLE[1]);
      segment(pt,arm,Math.max(2,pw*.52),'#15101f');
      segment(pt,arm,Math.max(1,pw*.32),POLE[1]);
      if (finish) {
        const base = proj(0,15.3,1.67);
        segment(pb,base,pw*1.86,finish.pad);
        segment(proj(0,15.3,.24),proj(0,15.3,1.13),Math.max(1,pw*.23),finish.frame);
        segment(proj(0,15.3,2.12),arm,Math.max(2,pw*.46),finish.pad);
        segment(pt,arm,Math.max(1,pw*.17),finish.frame);
      }
    }
    if (arm.d <= .5) return;
    const corners = (r,top,bottom) => [proj(-r,BOARD_Y,top), proj(r,BOARD_Y,top),
      proj(r,BOARD_Y,bottom), proj(-r,BOARD_Y,bottom)];
    const frame = (points,width,ink) => {
      for (let j=0;j<4;j++) segment(points[j],points[(j+1)%4],width,ink);
    };
    const glass = corners(.9,3.95,2.9);
    const xs = glass.map(v => v.x), ys = glass.map(v => v.y);
    const x0 = Math.round(Math.min(...xs)), y0 = Math.round(Math.min(...ys));
    const w = Math.round(Math.max(...xs))-x0, h = Math.round(Math.max(...ys))-y0;
    if (x0>W+8 || y0>H+8 || x0+w<-8 || y0+h<-8) return;
    ctx.translate(dx,dy);
    // 逐行填色，避免缩放后产生软边。玻璃的底色保留一部分场景光。
    ctx.fillStyle = finish?.glass || 'rgba(111,143,185,.84)';
    for (let y=Math.max(0,y0); y<Math.min(H,y0+h); y++) {
      let left=W, right=0;
      for (let j=0;j<4;j++) {
        const a=glass[j], b=glass[(j+1)%4], row=y+.5;
        if ((a.y>row)===(b.y>row)) continue;
        const x=Math.round(a.x+(b.x-a.x)*(row-a.y)/(b.y-a.y));
        left=Math.min(left,x); right=Math.max(right,x);
      }
      if (right>left) ctx.fillRect(left,y,right-left,1);
    }
    if (finish) {
      segment(glass[2],glass[3],Math.max(4,Math.round(h*.094)),finish.pad);
      segment(glass[0],glass[1],5,finish.frame);
      for (const sign of [-1,1]) {
        segment(proj(sign*.84,BOARD_Y,2.96),proj(sign*.45,BOARD_Y,2.96),2,finish.frame);
      }
    }
    frame(glass,3,'#182442'); frame(glass,1,'#d8e9ff');
    if (broken) { ctx.fillStyle = '#15101f'; const cx = x0 + (w >> 1), cy = y0 + (h >> 1); for (let k = 0; k < 9; k++) { const an = k * 0.7 + 0.3, L = (k % 3 + 2) * Math.max(w, h) / 7; for (let t = 0; t < L; t += 1) ctx.fillRect(Math.round(cx + Math.cos(an) * t + Math.sin(t * 0.9 + k) * 1.2), Math.round(cy + Math.sin(an) * t * 0.6), 1, 1); } ctx.fillStyle = '#5a6a90'; ctx.fillRect(cx - 2, cy - 1, 5, 3); }
    if (w>4) frame(corners(.3,3.5,3.05),1,'#fff4e4');
    ctx.translate(-dx,-dy);
  }
  function drawRim(net, rw, motion) {
    // 篮筐被磕到时上下抖一下
    const wz = (rw ? Math.sin(rw * 38) * rw * 0.035 : 0) - motion.spring;
    const z = HOOP.z + wz, c = proj(HOOP.x, HOOP.y, z), bk = proj(HOOP.x, HOOP.y + 0.23, z);
    const rx = .23 * c.s, ry = Math.max(1.5, rx * Math.min(1, Math.abs(cam.z-z) / c.d));
    const bb = proj(0, BOARD_Y, HOOP.z);
    brush(ctx,bb.x,bb.y,bk.x,bk.y,Math.max(2,.025*c.s),'#c23a1e');
    // 篮网
    const stretch = 1 + net * 0.45 + motion.net, nh = Math.max(2,proj(HOOP.x,HOOP.y,z-.42*stretch).y-c.y), n = 6;
    ctx.fillStyle = '#f6efe0';
    for (let i = 0; i <= n; i++) {
      const u = i / n - 0.5, xt = c.x + u * 2 * rx, xb = c.x + u * 2 * rx * (0.55 - net * 0.15) + Math.sin(net * 9) * net * 2;
      const yt = c.y + ry * Math.sqrt(1 - 4 * u * u);
      const steps = Math.max(2, Math.round(nh));
      for (let j = 0; j <= steps; j++) { const t = j / steps; if (((j + i) & 1) === 0 || t === 1) ctx.fillRect(Math.round(xt + (xb - xt) * t), Math.round(yt + nh * t), 1, 1); }
    }
    ring(ctx, c.x, c.y + 1, rx, ry, '#8a2412');
    ring(ctx, c.x, c.y, rx, ry, '#ff6a2a');
    ring(ctx, c.x, c.y, rx - 1, Math.max(1, ry - 1), '#ff6a2a');
  }

  // ---------- V4.0 调参台：触发区域可视化（只在训练场 + 调参台打开时） ----------
  // 数据：PH.game.zones(pl) → {lay, float, dunk, euro, contest, block}；每项是半径 r（米）或 {r, x?, y?, r0?, ang?, arc?}
  //   lay/float/dunk/euro 默认以篮筐地面投影为圆心，contest/block 默认以防守人脚下为圆心；ang/arc 画扇形（干扰正面）
  const TZ = [['dunk', '扣篮', '#ff5a4a', -1.75], ['lay', '上篮', '#4ae06a', -2.05], ['euro', '欧洲步', '#c07aff', -2.35], ['float', '抛投', '#ffd24a', -2.65], ['contest', '干扰', '#3ab8ff', -2.2], ['block', '盖帽', '#ff9a3c', -1.0]];   // 第 4 项：标签放在圈上的角度（篮筐圈沿左前方错开，避开右侧训练面板；防守圈放前方两侧）
  const tuneOn = (G) => !!(PH.TUNE && PH.TUNE.ui && PH.TUNE.ui.open) && G.mode === 'train' && !(G.replay && G.replay.view);
  function tunePl(G) { const b = G.ball; return b.state === 'held' && G.players[b.holder] ? G.players[b.holder] : G.players[0]; }
  function drawTune(G) {
    tuneLabs = [];
    if (!tuneOn(G) || !(PH.game && PH.game.zones)) return;
    const pl = tunePl(G); if (!pl) return;
    let Z; try { Z = PH.game.zones(pl); } catch (e) { return; } if (!Z) return;
    const df = G.players.find((p) => p !== pl && !p.off) || null, labs = [], seen = [];
    // 标签左右至少留 8px，并避开右侧调参台面板（面板左边缘换算到画布像素）
    let xR = W; try { const te = document.getElementById('tune'), cr = ctx.canvas.getBoundingClientRect(); if (te && !te.classList.contains('hidden') && cr.width > 0) { const tr = te.getBoundingClientRect(); if (tr.width > 0 && tr.left > cr.left) xR = Math.min(W, (tr.left - cr.left) * W / cr.width); } } catch (e) { /* 无 DOM 时按整屏 */ }
    ctx.save(); ctx.font = "12px 'Fusion Pixel 12px Proportional SC', monospace"; ctx.textBaseline = 'top';
    for (const [k, nm, col, la] of TZ) {
      let z = Z[k]; if (z == null) continue; if (typeof z === 'number') z = { r: z };
      const r = +z.r; if (!(r > 0.05)) continue;
      const onDef = k === 'contest' || k === 'block', c = onDef ? df : null;
      const cx = z.x != null ? z.x : onDef ? (c ? c.x : NaN) : HOOP.x, cy = z.y != null ? z.y : onDef ? (c ? c.y : NaN) : HOOP.y; if (!isFinite(cx) || !isFinite(cy)) continue;
      // 和已画的圈完全重合（如欧洲步 = 上篮）：不再画一圈，名字并进那个标签
      const r0v = z.r0 > 0 ? z.r0 : 0, dup = seen.find((S) => Math.abs(S.cx - cx) < 0.01 && Math.abs(S.cy - cy) < 0.01 && Math.abs(S.r - r) < 0.01 && Math.abs(S.r0 - r0v) < 0.01 && !S.arc && !z.arc);
      if (dup) { if (dup.L) { dup.L.t = dup.L.t.replace(' ', '/' + nm + ' '); dup.L.x1 = dup.L.x0 + Math.ceil(ctx.measureText(dup.L.t).width); } continue; }
      const sv = { cx: cx, cy: cy, r: r, r0: r0v, arc: z.arc, L: null }; seen.push(sv);
      const a0 = z.arc ? (z.ang || 0) - z.arc / 2 : 0, A = z.arc ? Math.min(z.arc, Math.PI * 2) : Math.PI * 2, r0 = z.r0 > 0 ? z.r0 : 0;
      // 地面上的圈：按透视采样，出底线（y > 14）的部分不画；半透明填充 + 1 像素实线边（每隔几点断一下，像素虚线）
      const n = Math.max(48, Math.round(r * 40)), P = [], Q = [];
      for (let i = 0; i <= n; i++) { const t = a0 + A * i / n, x = cx + Math.cos(t) * r, y = cy + Math.sin(t) * r; P.push(y <= 14 ? proj(x, y, 0.01) : null); if (r0) { const y2 = cy + Math.sin(t) * r0; Q.push(y2 <= 14 ? proj(cx + Math.cos(t) * r0, y2, 0.01) : null); } }
      ctx.globalAlpha = 0.1; ctx.fillStyle = col; ctx.beginPath(); let st = false;
      if (z.arc && !r0) { const o = proj(cx, cy, 0.01); ctx.moveTo(o.x, o.y); st = true; }
      for (const q of P) if (q) { if (!st) { ctx.moveTo(q.x, q.y); st = true; } else ctx.lineTo(q.x, q.y); }
      if (r0) for (let i = Q.length - 1; i >= 0; i--) if (Q[i]) ctx.lineTo(Q[i].x, Q[i].y);
      ctx.closePath(); ctx.fill();
      // 2 像素粗的像素虚线：下面一层深色描边，上面队色，地板 / 油漆区上都清楚
      const dot = (L, c, o) => { ctx.fillStyle = c; for (let i = 0; i < L.length; i++) { const q = L[i]; if (!q || i % 8 >= 6) continue; ctx.fillRect(Math.round(q.x) - 1 + o, Math.round(q.y) - 1 + o, 2, 2); } };
      ctx.globalAlpha = 0.55; dot(P, '#15101f', 1); if (r0) dot(Q, '#15101f', 1);
      ctx.globalAlpha = 0.95; dot(P, col, 0); if (r0) dot(Q, col, 0);
      // 小标签：放在圈上固定角度处（各圈错开），不在画面里时退到离镜头最近的点
      // 安全区：左右留 8px + 半个标签宽、不压右侧调参台、不压底部操作提示栏；不在安全区就沿圈找离预设角最近的安全点
      const hw = 0.5 * ctx.measureText(nm + ' 0.0–0.0m').width + 8, ok = (q) => q && q.x > hw && q.x < xR - hw && q.y > 40 && q.y < H - 64;
      let best = cy + Math.sin(la) * r <= 14 ? proj(cx + Math.cos(la) * r, cy + Math.sin(la) * r, 0.01) : null;
      if (!ok(best)) { best = null; let bd = 1e9; for (let i = 0; i < P.length; i++) { if (!ok(P[i])) continue; let d = Math.abs(((a0 + A * i / n - la) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); if (d < bd) { bd = d; best = P[i]; } } }
      if (!best && r0) { let bd = 1e9; for (let i = 0; i < Q.length; i++) { if (!ok(Q[i])) continue; let d = Math.abs(((a0 + A * i / n - la) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); if (d < bd) { bd = d; best = Q[i]; } } }   // 外圈全出画面：挂内圈
      if (best) {
        const t = nm + ' ' + (r0 ? r0.toFixed(1) + '–' : '') + r.toFixed(1) + 'm', tw = Math.ceil(ctx.measureText(t).width); let x0 = Math.round(Math.max(8, Math.min(xR - tw - 8, best.x - tw / 2))), y0 = Math.round(best.y - 6);
        for (let g = 0; g < 6; g++) { const hit = labs.find((L) => x0 < L.x1 + 2 && x0 + tw > L.x0 - 2 && y0 < L.y1 && y0 + 12 > L.y0); if (!hit) break; y0 = hit.y1 + 1; }
        if (y0 > H - 13) y0 = H - 13;
        sv.L = { x0: x0, x1: x0 + tw, y0: y0, y1: y0 + 12, t: t, col: col }; labs.push(sv.L);
      }
    }
    ctx.restore();
    tuneLabs = labs;
  }
  // 标签在球员之后画（不被身体挡住）
  let tuneLabs = [];
  function drawTuneLabs(G) {
    if (!tuneLabs.length) return; if (!tuneOn(G)) { tuneLabs = []; return; }
    ctx.save(); ctx.font = "12px 'Fusion Pixel 12px Proportional SC', monospace"; ctx.textBaseline = 'top';
    for (const L of tuneLabs) { ctx.globalAlpha = 0.72; ctx.fillStyle = '#15101f'; ctx.fillRect(L.x0 - 2, L.y0 - 1, L.x1 - L.x0 + 4, 13); ctx.globalAlpha = 1; ctx.fillStyle = L.col; ctx.fillText(L.t, L.x0, L.y0); }
    ctx.restore(); tuneLabs = [];
  }

  const clampR = (v, a, b) => Math.max(a, Math.min(b, v));
  // 3V3 我操作的球员：头顶一个向下的小箭头（设置 → 显示 → 操作箭头 可关）
  // 3V3 球权转换：新持球人脚下两圈扩散光环（丢球红、得球蓝），丢球时屏幕四边红色一闪
  function possSide(G) {
    const P = G.poss, me = G.players.find((p) => p.ring);
    if (!P || !me || G.phase !== 'live' || G.vopt?.poss === 'off') return null;
    const age = G.time - P.t;
    return age >= 0 && age < 0.9 ? { P, age, mine: P.tm === me.tm } : null;
  }
  function possRing(G) {
    const s = possSide(G), pl = s && G.players[s.P.id]; if (!pl) return;
    const c = proj(pl.x, pl.y, 0.05); if (c.d < 1) return;
    ctx.fillStyle = s.mine ? '#4aa3ff' : '#ff3b30';
    for (const lag of [0, 0.22]) {
      const u = (s.age - lag) / 0.6; if (u < 0 || u > 1 || (u > 0.7 && (((G.time * 30) | 0) & 1))) continue;
      const rad = (0.35 + 1.25 * (1 - (1 - u) * (1 - u))) * c.s * 0.5, n = Math.max(20, Math.round(rad * 1.1)), sz = u < 0.5 ? 2 : 1;
      for (let i = 0; i < n; i++) { const an = i / n * Math.PI * 2; ctx.fillRect(Math.round(c.x + Math.cos(an) * rad), Math.round(c.y + Math.sin(an) * rad * 0.62), sz, sz); }
    }
  }
  function possEdge(G) {
    const s = possSide(G); if (!s || s.mine || s.age > 0.5) return;
    const a = 1 - s.age / 0.5, k = 4;
    ctx.fillStyle = '#ff3b30';
    for (let i = 0; i < k; i++) {
      ctx.globalAlpha = a * 0.55 * (1 - i / k);
      ctx.fillRect(0, i, W, 1); ctx.fillRect(0, H - 1 - i, W, 1); ctx.fillRect(i, 0, 1, H); ctx.fillRect(W - 1 - i, 0, 1, H);
    }
    ctx.globalAlpha = 1;
  }
  function ctlArrow(hp, t) {
    const rows = [9, 7, 5, 3, 1], cx = Math.round(hp.x), y = Math.round(hp.y - hp.s * 0.3 - 2 - rows.length - (Math.sin(t * 5) > 0 ? 1 : 0));
    ctx.fillStyle = '#15101f';
    rows.forEach((w, i) => ctx.fillRect(cx - (w >> 1) - 1, y + i - 1, w + 2, 3));
    ctx.fillStyle = '#ffd24a';
    rows.forEach((w, i) => ctx.fillRect(cx - (w >> 1), y + i, w, 1));
    ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - (rows[0] >> 1), y, rows[0], 1);
  }
  // 地面只标落点。计时圈跟着本机接应人的头走，替代这一拍的控制箭头。
  function alleyTarget3(q) {
    const p = proj(q.x, q.y, 0.02), r = clampR(p.s * 0.31, 6, 13);
    if (p.d < 1) return;
    ctx.save(); ctx.globalAlpha = 0.78;
    ring(ctx, p.x, p.y, r + 1, r * 0.39 + 1, '#46352c');
    ring(ctx, p.x, p.y, r, r * 0.39, '#ffd67f'); ctx.restore();
  }
  function alleyHead3(q, hp, netLead, scoreY, b, focus) {
    const left = q.left - netLead, e = left - q.lead;
    const age = q.tapLeft == null ? Infinity : q.tapLeft - left;
    if (hp.d < 1 || (q.used ? age >= 0.15 : left <= 0)) return false;
    const r = clampR(Math.round(hp.s * 0.25), 8, 12), outer = r * 2 + 2, pad = outer + 3;
    const top = Math.min(H/2, Math.max(0, scoreY)) + pad, above = hp.y - hp.s * 0.45 - outer - 3;
    // 靠近记分牌时圆环顺着头侧让开，保持完整，不盖住脸。
    const tuck = clampR((top - above) / outer, 0, 1);
    const x = Math.round(clampR(hp.x + (hp.x > W - 3 * pad ? -1 : 1) * tuck * (outer + hp.s * 0.35), pad, W - pad));
    const y = Math.round(clampR(above, top, H - pad));
    const green = q.released && Math.abs(e) <= q.width, ink = '#27312e';
    const rim = (rad, color) => {
      ring(ctx, x, y, rad + 1, rad + 1, ink); ring(ctx, x, y, rad, rad, color);
    };
    ctx.save();
    const bp = proj(b.x, b.y, b.z), br = Math.max(4, Math.round(BALL_R * bp.s) + 2);
    if (bp.d > 1 && Math.hypot(x - bp.x, y - bp.y) < outer + br) {
      ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(bp.x, bp.y, br, 0, 2 * Math.PI); ctx.clip('evenodd');
    }
    // 篮架后常有明亮的广告字，只在小内圈垫暗，仍能透过外圈看球路。
    ctx.globalAlpha = q.used ? 0.68 * (1 - clampR(age / 0.15, 0, 1)) : 0.72;
    ellipse(ctx, x, y, r + 2, r + 2, '#112422'); ctx.globalAlpha = 1;
    if (q.used) {
      const u = clampR(age / 0.15, 0, 1);
      ctx.globalAlpha = 1 - u; rim(r, q.used === 'green' ? '#4aef9c' : '#ffd67f');
      rim(r + 2 + u * 5, q.used === 'green' ? '#c7ffe6' : '#fff0be');
    } else {
      const gap = e > q.width ? 2 + r * clampR((e - q.width) / Math.max(0.1, q.span - q.lead - q.width), 0, 1) :
        e < -q.width ? -2 - r * 0.48 * clampR((-e - q.width) / Math.max(0.05, q.lead - q.width), 0, 1) : 2 * e / q.width;
      rim(r, green ? '#4aef9c' : focus ? '#9feaff' : '#ffd67f');
      rim(r + gap, green ? '#c7ffe6' : focus ? '#e3faff' : '#fff0be');
      if (green) ring(ctx, x, y, r - 1, r - 1, '#4aef9c');
    }
    ctx.restore(); return true;
  }
  // 贴在控制圈边缘的小箭头：按地面投影定方向，朝下时也不占脚下名字和体力条的位置。
  function groundArrow(p, mark) {
    if (!mark || Math.hypot(mark.x - p.x, mark.y - p.y) < 0.6) return;
    const q = proj(p.x, p.y, 0), m = proj(mark.x, mark.y, 0);
    const dx = m.x - q.x, dy = m.y - q.y, d = Math.hypot(dx, dy);
    if (q.d < 1 || d < 1) return;
    const ux = dx / d, uy = dy / d, r = 0.62 * q.s / Math.hypot(ux, uy / 0.34);
    const tip = r + 1 + 6 * (1 - Math.max(0, uy)), x = q.x + ux * tip, y = q.y + uy * tip;
    ctx.save(); ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x - ux * 7 - uy * 3.5, y - uy * 7 + ux * 3.5);
    ctx.lineTo(x - ux * 5, y - uy * 5);
    ctx.lineTo(x - ux * 7 + uy * 3.5, y - uy * 7 - ux * 3.5);
    ctx.closePath(); ctx.lineJoin = 'round'; ctx.lineWidth = 2; ctx.strokeStyle = '#15101f'; ctx.stroke();
    ctx.fillStyle = p.col.ringCol; ctx.fill(); ctx.restore();
  }
  // 12 × 12 键帽，8 × 8 像素字形。保留交叉跑位时的避让距离。
  const PASS_GLYPH3 = {
    O: [0x3c, 0x66, 0xc3, 0xc3, 0xc3, 0xc3, 0x66, 0x3c],
    N: [0xc3, 0xe3, 0xf3, 0xdb, 0xdb, 0xcf, 0xc7, 0xc3],
    A: [0x3c, 0x66, 0xc3, 0xc3, 0xff, 0xc3, 0xc3, 0xc3],
    B: [0xfc, 0xc6, 0xc3, 0xfe, 0xc3, 0xc3, 0xc6, 0xfc],
  };
  function passIcons3({ keys, mates, avoid }, heads) {
    const ink = '#101328', placed = [];
    ctx.save();
    mates.forEach((p, i) => {
      const hp = heads[p.id];
      if (!hp || hp.d < 1) return;
      const tx = Math.round(hp.x), outside = tx < 0 || tx >= W;
      const targetY = Math.round(hp.y - hp.s * 0.31) - 11;
      const baseX = clampR(tx, 12, W - 12);
      const color = i ? '#ff7973' : '#64ffa1', glyph = PASS_GLYPH3[keys[i]];
      // 优先正上方。底角受信息卡遮挡或队友重叠时，移到侧边，箭头仍指回本人。
      const other = heads[mates[1 - i]?.id];
      const close = other && Math.abs(hp.x - other.x) < 17 && Math.abs(hp.y - other.y) < 17;
      const side = close ? Math.sign(hp.x - other.x) || (i ? 1 : -1) : tx < W / 2 ? 1 : -1;
      const positions = [close ? side * 10 : 0, side * 14, -side * 14].map(dx => {
        const cx = clampR(baseX + dx, 12, W - 12);
        let top = 7;
        for (const r of avoid) if (cx + 6 > r.x0 && cx - 6 < r.x1) top = Math.max(top, Math.ceil(r.y1) + 7);
        const y = clampR(targetY, top, H - 12);
        const overlap = placed.some(q => Math.abs(q.x - cx) < 17 && Math.abs(q.y - y) < 17);
        const face = heads.some(q => (q === hp || dx) && Math.abs(q.x - cx) < 6 + q.s * 0.3 && Math.abs(q.y - y) < 6 + q.s * 0.27);
        return { x: cx, y, cost: (overlap ? 1000 : 0) + (face ? 100 : 0) + Math.abs(cx - tx) + Math.abs(y - targetY) };
      });
      const { x, y } = positions.sort((a, b) => a.cost - b.cost)[0];
      placed.push({ x, y });
      const dx = tx - x, dy = hp.y - y, len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const tip = outside ? 9 : clampR(len - hp.s * 0.31 - 2, 7, 17);
      ctx.beginPath();
      ctx.moveTo(x + ux * 4 - uy * 4, y + uy * 4 + ux * 4);
      ctx.lineTo(x + ux * tip, y + uy * tip);
      ctx.lineTo(x + ux * 4 + uy * 4, y + uy * 4 - ux * 4);
      ctx.closePath(); ctx.lineJoin = 'round'; ctx.lineWidth = 2;
      ctx.strokeStyle = ink; ctx.stroke(); ctx.fillStyle = color; ctx.fill();
      const cap = (w, h, col) => {
        ctx.fillStyle = col;
        ctx.fillRect(x - w + 1, y - h, 2 * w - 2, 2 * h);
        ctx.fillRect(x - w, y - h + 1, 2 * w, 2 * h - 2);
      };
      cap(6, 6, ink); cap(5, 5, color);
      ctx.fillStyle = ink;
      glyph.forEach((bits, row) => {
        for (let j = 0; j < 8; j++) if (bits & (128 >> j)) ctx.fillRect(x - 4 + j, y - 4 + row, 1, 1);
      });
    });
    ctx.restore();
  }
  // 要球图标：头顶冒一个带篮球的小气泡，和举手动作同时出现（0.9 秒）
  const CALL_ICON = ['.#######.', '#########', '###+++###', '##+++++##', '###+++###', '#########', '.#######.', '...##....', '...#.....'];
  function callIcon(hp, ring, pick, ready) {
    const cx = Math.round(hp.x) - 4, y = Math.round(hp.y - hp.s * 0.75) - CALL_ICON.length - (ring ? 8 : 1);
    const px = (col, grow) => { ctx.fillStyle = col; CALL_ICON.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (grow ? row[i] !== '.' : row[i] === (col === '#ff8a3c' ? '+' : '#')) ctx.fillRect(cx + i - grow, y + j - grow, 1 + 2 * grow, 1 + 2 * grow); }); };
    px('#15101f', 1); px('#f4f1e8', 0); px('#ff8a3c', 0);
    if (pick) {
      const text = pick === 'pickComing' ? '来挡' : pick === 'screenReady' ? '挡好了' :
        (pick === 'pop' ? '外弹' : '顺下') + (ready ? '要球' : '');
      ctx.save(); ctx.font = "12px 'Fusion Pixel 12px Proportional SC', monospace";
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
      const x = Math.max(25, Math.min(W - 25, Math.round(hp.x))), top = Math.max(15, y - 2);
      ctx.strokeStyle = '#15101f'; ctx.strokeText(text, x, top);
      ctx.fillStyle = pick === 'pop' ? '#91ddff' : '#ffe298'; ctx.fillText(text, x, top); ctx.restore();
    }
  }
  function shotFill(m, v) {
    const u = clampR(1 - Math.abs(v-m.ideal) / Math.max(.05,m.ideal), 0, 1);
    const b = m.beats;
    if (!b) return u;
    // 同一条曲线映射指针、起跳、送球和绿区边界。过点原路回落，停球期间仍能读出时间。
    const t = m.t0 + u*m.ideal*m.span, ideal = m.t0 + m.ideal*m.span;
    const { up, send } = SP.progress(b, ideal, t);
    const prep = clampR((t-b.start) / Math.max(.001,b.jump-b.start),0,1);
    const reach = clampR((b.push-m.t0)/(ideal-m.t0) + (b.set < b.push ? .04 : -.06), .45, .9);
    return .46*u + .54*(.28*prep + (reach-.28)*up + (1-reach)*send);
  }
  function drawMeter(pl, hp) {
    const a = pl.action; if (!a || !a.meter || a.alley) return;
    // 投篮条：涨到顶 = 最佳出手点；空中按下拉杆后才换成蓝区。
    const m = a.meter;
    // 侧面看胸推时给出球和短刻度留出净空。
    const x = Math.round(hp.x + (m.beats ? .62 : .42) * hp.s) + 3, h = Math.round(clampR(hp.s * 0.75, 24, 44)), wd = Math.round(clampR(hp.s * 0.09, 3, 5)), y = Math.round(hp.y - h * 0.55);
    ctx.fillStyle = '#15101f'; ctx.fillRect(x - 1, y - 1, wd + 2, h + 2);
    ctx.fillStyle = '#2a2740'; ctx.fillRect(x, y, wd, h);
    const pk = m.ideal, v = m.v, clutch = a.clutchT != null;
    let fh = Math.round(shotFill(m, v) * h);
    const gH = m.beats ? Math.max(1, Math.round((1-shotFill(m, pk-m.gw))*h))
      : Math.max(2, Math.round(m.gw / Math.max(.05,pk) * h));
    if (m.beats) {
      // 像素取整不能把稍早/稍晚画进绿区。投篮手一侧的短刻度标出离地，长刻度标出送球。
      fh = Math.abs(v-pk) <= m.gw ? Math.max(fh,h-gH+1) : Math.min(fh,h-gH);
      // 一段式起跳到送球有时只有一两个像素。刻度分别占据绿区下方最近的两行，指针仍按实时时钟显示。
      const row = t => h - Math.round(h*shotFill(m, (t-m.t0)/m.span));
      // 低跳可能先送球后离地。越晚发生的动作越靠近绿区。
      const lateJump = m.beats.jump > m.beats.push;
      const upper = clampR(row(Math.max(m.beats.push,m.beats.jump)),gH+1,h-2);
      const lower = clampR(row(Math.min(m.beats.push,m.beats.jump)),upper+1,h-1);
      const jump = lateJump ? upper : lower, push = lateJump ? lower : upper;
      ctx.fillStyle = '#e3d6b9';
      ctx.fillRect(m.beats.left ? x-2 : x+wd, y+jump, 2, 1);
      ctx.fillRect(m.beats.left ? x-4 : x+wd, y+push, 4, 1);
    }
    ctx.fillStyle = clutch ? '#1f6f8a' : '#1f8a3c'; ctx.fillRect(x, y, wd, gH);
    const fall = v > pk && !m.done;
    ctx.fillStyle = m.done ? m.color : fall ? '#e0a63a' : '#ffd24a'; ctx.fillRect(x + 1, y + h - fh, wd - 2, fh);
    ctx.fillStyle = clutch ? '#5ee0ff' : '#7dff8a'; ctx.fillRect(x - 1, y, wd + 2, 1);
    ctx.fillStyle = '#ffffff'; if (fh > 0) ctx.fillRect(x, y + h - fh, wd, 1);
  }

  function hexRgb(hex) {
    if (!hex || hex[0] !== '#') return [255, 210, 74];
    const s = hex.length === 4 ? hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3] : hex.slice(1, 7);
    const n = parseInt(s, 16);
    return isNaN(n) ? [255, 210, 74] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function drawConfetti(F) {
    const C = F && F.confetti; if (!C || !C.length) return;
    ctx.save();
    for (const c of C) {
      const px = Math.round(c.x * W), py = Math.round(c.y * H);
      if (px < -6 || px > W + 6 || py < -6 || py > H + 6) continue;
      const u = c.t / c.life, a = u > 0.72 ? Math.max(0, (1 - u) / 0.28) : 1;
      const flip = Math.abs(Math.cos(c.ang)), w = Math.max(1, Math.round(c.w * (0.35 + 0.65 * flip))), h = c.h;
      ctx.globalAlpha = a;
      ctx.fillStyle = c.col;
      ctx.fillRect(px, py, w, h);
      if (flip > 0.78 && w >= 2) { ctx.fillStyle = '#ffffff'; ctx.fillRect(px, py, 1, 1); }
    }
    ctx.restore();
  }
  function drawIntroFx(G) {
    const I = G.intro; if (!I || I.li >= 0) return;
    const sh = I.shot != null ? G.players.find((p) => p.id === I.shot) : null;
    if (!sh) return;
    const t = G.time, rgb = hexRgb(sh.team && sh.team.css), cStr = rgb[0] + ',' + rgb[1] + ',' + rgb[2];
    const qp = proj(sh.x, sh.y, sh.h * 0.65);
    ctx.save();
    // 舞台追光束：两道从顶棚扫向出场球星的柔和光柱
    for (let k = -1; k <= 1; k += 2) {
      const ox = W * (0.5 + k * 0.32) + Math.sin(t * 2.1 + k) * 28;
      const tx = Math.max(40, Math.min(W - 40, qp.d > 1 ? qp.x : W * 0.5)) + Math.sin(t * 3.2 + k) * 10;
      const g = ctx.createLinearGradient(ox, 0, tx, H * 0.88);
      g.addColorStop(0, 'rgba(255,250,225,0.20)');
      g.addColorStop(0.55, 'rgba(' + cStr + ',0.11)');
      g.addColorStop(1, 'rgba(' + cStr + ',0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(ox - 10, 0); ctx.lineTo(ox + 10, 0);
      ctx.lineTo(tx + 54, H * 0.92); ctx.lineTo(tx - 54, H * 0.92);
      ctx.closePath(); ctx.fill();
    }
    // 屏幕边缘球馆欢呼光晕（脉动）
    const pulse = 0.55 + 0.45 * Math.sin(t * 7.5);
    const vg = ctx.createRadialGradient(W * 0.5, H * 0.52, H * 0.28, W * 0.5, H * 0.52, W * 0.66);
    vg.addColorStop(0, 'rgba(' + cStr + ',0)');
    vg.addColorStop(0.7, 'rgba(' + cStr + ',' + (0.10 + 0.08 * pulse).toFixed(3) + ')');
    vg.addColorStop(1, 'rgba(' + cStr + ',' + (0.28 + 0.14 * pulse).toFixed(3) + ')');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    // 顶/底能量细边
    ctx.globalAlpha = 0.5 + 0.35 * pulse;
    ctx.fillStyle = sh.team.css;
    ctx.fillRect(0, 0, W, 2); ctx.fillRect(0, H - 2, W, 2);
    // 全场闪光灯（看台与屏幕上方）
    for (let i = 0; i < 6; i++) {
      const h = hash(((t * 24) | 0) * 197 + i * 733);
      if ((h & 3) > 1) continue;
      const fx = h % W, fy = 8 + ((h >>> 9) % Math.round(H * 0.42));
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#ffffff'; ctx.fillRect(fx, fy, 2, 2);
      ctx.fillStyle = '#fff6c8'; ctx.fillRect(fx - 2, fy, 6, 1); ctx.fillRect(fx, fy - 2, 1, 6);
    }
    ctx.restore();
  }
  function drawScoreFx(G) {
    const S = G.fx && G.fx.scoreFx; if (!S) return;
    const u = Math.max(0, Math.min(1, S.t / S.dur));
    const env = (u < 0.12 ? u / 0.12 : 1) * (1 - u) * (1 - u);
    if (env <= 0.005) return;
    const rgb = hexRgb(S.col), cStr = rgb[0] + ',' + rgb[1] + ',' + rgb[2];
    const rgb2 = hexRgb(S.col2), c2Str = rgb2[0] + ',' + rgb2[1] + ',' + rgb2[2];
    const kOwn = S.own ? 1 : 0.72;
    const tierBoost = S.kind === 'dunk' ? 1.25 : S.pts === 3 ? 1.1 : 0.82;
    const str = Math.min(1.35, (0.75 + S.tier * 0.22) * kOwn * tierBoost);
    ctx.save();
    // 1. 全屏四周能量光晕（中心完全通透，不遮挡球场与投篮）
    const vg = ctx.createRadialGradient(W * 0.5, H * 0.5, H * 0.30, W * 0.5, H * 0.5, W * 0.66);
    vg.addColorStop(0, 'rgba(' + cStr + ',0)');
    vg.addColorStop(0.66, 'rgba(' + cStr + ',' + (0.09 * env * str).toFixed(3) + ')');
    vg.addColorStop(0.88, 'rgba(' + cStr + ',' + (0.26 * env * str).toFixed(3) + ')');
    vg.addColorStop(1, 'rgba(' + c2Str + ',' + (0.42 * env * str).toFixed(3) + ')');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    // 2. 四边像素高光脉冲边框
    const bw = Math.max(1, Math.round((S.kind === 'dunk' ? 4 : S.pts === 3 ? 3 : 2) * env));
    ctx.globalAlpha = Math.min(0.95, 0.78 * env * kOwn);
    ctx.fillStyle = S.col;
    ctx.fillRect(0, 0, W, bw); ctx.fillRect(0, H - bw, W, bw);
    ctx.fillRect(0, 0, bw, H); ctx.fillRect(W - bw, 0, bw, H);
    if (S.tier >= 1 || S.kind === 'dunk' || S.pts === 3) {
      ctx.globalAlpha = Math.min(0.85, 0.6 * env * kOwn);
      ctx.fillStyle = S.col2;
      const ins = bw + 2;
      ctx.fillRect(ins, ins, W - ins * 2, 1); ctx.fillRect(ins, H - ins - 1, W - ins * 2, 1);
      // 3. 角落放射速度线（三分/扣篮/高光得分瞬间冲击感，避开中心区域）
      const rays = S.kind === 'dunk' ? 20 : 14;
      const cx = W * 0.5, cy = H * 0.5;
      ctx.lineWidth = S.kind === 'dunk' ? 2 : 1;
      for (let i = 0; i < rays; i++) {
        const an = (i / rays) * Math.PI * 2 + 0.17;
        const r1 = Math.max(W, H) * 0.62;
        const len = (24 + (i % 3) * 14) * (0.45 + 0.55 * env) * (S.kind === 'dunk' ? 1.25 : 0.9);
        const r0 = r1 - len;
        ctx.strokeStyle = i % 2 === 0 ? S.col2 : '#ffffff';
        ctx.globalAlpha = Math.min(0.8, 0.52 * env * kOwn);
        ctx.beginPath();
        ctx.moveTo(Math.round(cx + Math.cos(an) * r0), Math.round(cy + Math.sin(an) * r0 * 0.62));
        ctx.lineTo(Math.round(cx + Math.cos(an) * r1), Math.round(cy + Math.sin(an) * r1 * 0.62));
        ctx.stroke();
      }
    }
    // 4. 场馆闪光灯爆闪（前 65% 时长）
    if (u < 0.65) {
      const fn = S.kind === 'dunk' ? 6 : S.pts === 3 ? 4 : 2;
      for (let i = 0; i < fn; i++) {
        const h = hash(((G.time * 28) | 0) * 151 + i * 887);
        const fx = h % W, fy = 6 + ((h >>> 8) % Math.round(H * 0.35));
        ctx.globalAlpha = 0.85 * (1 - u / 0.65);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(fx, fy, 2, 2);
        ctx.fillStyle = '#fff6c8'; ctx.fillRect(fx - 2, fy, 5, 1); ctx.fillRect(fx, fy - 2, 1, 5);
      }
    }
    ctx.restore();
  }
  // 捅球的短慢放只压暗上下画边，球和场中央保留原来的亮度。
  function drawPokeSlow(G) {
    const F = G.fx;
    if (!(F?.slow > 0) || F.slowScale == null || F.slowScale >= 1 || F.hit > 0 ||
        G.phase !== 'live' || G.replay || PH.tapeView?.open || G.mode === 't5' && PH.render5?.rpl?.on) return;
    const elapsed = (F.slowDuration ?? PH.game.K.stlPokeSlowT) - F.slow;
    const u = Math.max(0, Math.min(1, elapsed / 0.06, F.slow / 0.10));
    if (!u) return;
    const edge = Math.min(14, Math.round(H * 0.05)), v = edge / H;
    const shade = ctx.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, 'rgba(5,8,16,0.88)'); shade.addColorStop(v, 'rgba(5,8,16,0)');
    shade.addColorStop(1 - v, 'rgba(5,8,16,0)'); shade.addColorStop(1, 'rgba(5,8,16,0.88)');
    ctx.save(); ctx.globalAlpha = u * u * (3 - 2 * u); ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, edge); ctx.fillRect(0, H - edge, W, edge); ctx.restore();
  }
  function drawScreenFx(G) {
    drawIntroFx(G);
    drawScoreFx(G);
    drawConfetti(G.fx);
    drawPokeSlow(G);
  }
  function drawCrowdFx(G, bx, by) {
    const F = G.fx, t = G.time, MP = (G.mp >= 0 || G.sd) && G.phase !== 'over', mpc = G.sd ? '#ffd24a' : G.mpCol || '#ffd24a';
    const chv = Math.max(F.cheer, MP ? 0.55 + 0.2 * Math.sin(t * 2.4) : 0);
    if (chv > 0 && (!SCN || SCN.crowd)) {
      const lv = Math.min(1, chv / 1.2);
      for (let i = 0; i < BW / 8; i++) {
        const sx = i * 8; if (bx + sx > W || bx + sx < -8) continue;
        if (Math.sin(t * 13 + i * 1.9) + Math.sin(t * 7 + i * 0.6) * 0.6 > 0.9 - lv * 1.1) ctx.drawImage(backB, sx, 26, 8, 116, bx + sx, by + 26, 8, 116);
      }
      // 闪光灯
      const n = Math.round(lv * 5);
      for (let i = 0; i < n; i++) { const h = hash(((t * 30) | 0) * 131 + i * 977); const fx = h % W, fy = by + 34 + ((h >>> 9) % 100); ctx.fillStyle = '#ffffff'; ctx.fillRect(fx, fy, 2, 2); ctx.fillStyle = '#fff6c8'; ctx.fillRect(fx - 1, fy, 4, 1); ctx.fillRect(fx, fy - 1, 1, 4); }
    }
    PH.render.ledY = -99;
    if (F.led) {
      const L = F.led, y0 = by + 146; PH.render.ledY = y0;
      ctx.fillStyle = '#0c1030'; ctx.fillRect(0, y0, W, 20);
      const blink = ((L.t * 9) | 0) & 1;
      ctx.fillStyle = blink ? '#ffffff' : L.col; ctx.fillRect(0, y0, W, 1); ctx.fillRect(0, y0 + 19, W, 1);
      ctx.font = "12px 'Fusion Pixel 12px Proportional SC', monospace"; ctx.textBaseline = 'top';
      const tw = Math.ceil(ctx.measureText(L.text).width) + 40, off = (L.t * 70) % tw;
      ctx.fillStyle = blink && L.t < 0.8 ? '#ffffff' : L.col;
      for (let x = -off; x < W; x += tw) ctx.fillText(L.text, Math.round(x), y0 + 4);
    } else if (MP) {
      // 赛点 / 加时：广告带上下沿用该队颜色呼吸闪
      const y0 = by + 146; ctx.globalAlpha = 0.55 + 0.45 * Math.sin(t * 6); ctx.fillStyle = mpc; ctx.fillRect(0, y0, W, 2); ctx.fillRect(0, y0 + 18, W, 2); ctx.globalAlpha = 1;
    }
  }

  // 三分线提示：球权转换未出线时沿三分线闪光；出线瞬间绿色闪一下
  function draw3pt(G) {
    const t3 = G.mode === 't3', cue = t3 && PH.T3?.clearCueFor?.(G);
    if (t3 && !cue) return;
    const now = G.time, ping = now - (G.clearPing ?? -9), ok = now - (G.clearOk ?? -9);
    let col, a, blink = 0;
    const h = G.players[G.off];
    if (cue === 'pending') {
      col = '#ff354c'; blink = 0.5 + 0.5 * Math.cos(now * Math.PI * 3);
      a = Math.min(1, 0.65 + 0.35 * blink + (ping < 0.45 ? 0.22 * (1 - ping / 0.45) : 0));
    }
    else if (t3) { col = '#7dff8a'; a = cue; }
    else if (G.needClear && G.phase === 'live' && G.ball.state === 'held' && h && h.ctrl !== 'cpu') { col = '#ff3b30'; a = 0.7 + 0.3 * Math.sin(now * 7) + (ping < 0.5 ? 0.5 * (1 - ping / 0.5) : 0); }
    else if (ok < 0.6) { col = '#7dff8a'; a = 1 - ok / 0.6; }
    else return;
    const pts = [];
    pts.push([-6.6, 14]);
    const a0 = Math.asin(6.6 / 6.75), y0 = HOOP.y - Math.cos(a0) * 6.75;
    pts.push([-6.6, y0]);
    for (let i = 0; i <= 40; i++) { const t = -a0 + (2 * a0) * i / 40; pts.push([HOOP.x + Math.sin(t) * 6.75, HOOP.y - Math.cos(t) * 6.75]); }
    pts.push([6.6, 14]);
    ctx.save(); ctx.lineJoin = 'round';
    const layers = cue === 'pending' ? [[17, 0.30, col], [9, 0.85, '#47101a'], [5.5, 1, col], [2, 0.20 + 0.66 * blink, '#ffd9cf']] :
      [[10, 0.22, col], [5, 0.5, col], [2.5, 1, col]];
    for (const [lw, al, color] of layers) {
      ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.globalAlpha = Math.max(0, Math.min(1, a)) * al; ctx.beginPath();
      pts.forEach((p, i) => { const q = proj(p[0], p[1], 0); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
      ctx.stroke();
    }
    // 流动光点
    if (col !== '#7dff8a') { ctx.fillStyle = '#ffffff'; for (let k = 0; k < 6; k++) { const f = ((now * 0.35 + k / 6) % 1), idx = Math.floor(f * (pts.length - 1)), p = pts[idx], q = proj(p[0], p[1], 0); ctx.globalAlpha = Math.max(0, Math.min(1, a)); ctx.fillRect(Math.round(q.x) - 1, Math.round(q.y) - 1, 3, 2); } }
    ctx.restore();
  }

  function drawCombos(G) {
    for (const p of G.players) {
      const c = p.dribbleCombo;
      if (!c || c.shown < 2 || p.off) continue;
      const fade = c.end == null ? 1 : Math.max(0, 1 - (G.time - c.end));
      if (!fade) continue;
      const age = G.time - c.last, heat = Math.min(1, (c.shown - 2) / 6), pop = Math.max(0, 1 - age / 0.22);
      const scale = Math.min(1.4, 0.84 * (1 + heat * 0.45) * (1 + Math.sin(pop * Math.PI * 0.8) * 0.28));
      ctx.save(); ctx.globalAlpha = fade;
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      const line = (text, y, font, col, width = W * 0.33 / scale) => {
        ctx.font = font; ctx.lineWidth = 3; ctx.strokeStyle = '#23102e'; ctx.strokeText(text, 0, y, width);
        ctx.fillStyle = col; ctx.fillText(text, 0, y, width);
      };
      // 经理人模式的连招显示在设置按钮左侧，避开球员徽章。
      if (G.mode === 't3' && PH.T3?.T.manager) {
        ctx.translate(W - 39, H - 12);
        line(c.name + '  ' + c.shown + ' HITS', 0, "11px 'Fusion Pixel 12px Proportional SC', monospace", '#ffe073', W * 0.23);
        ctx.restore();
        continue;
      }
      ctx.translate(W - 12 + pop * 6.6, H * (G.mode === 't5' ? 0.34 : 0.29) + 32 * scale);
      ctx.translate(Math.sin(age * 110) * pop * 2, Math.cos(age * 90) * pop);
      ctx.scale(scale, scale);
      ctx.shadowColor = '#140d29'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 3;
      line(String(c.shown), -14, "italic 900 32px 'Fusion Pixel 12px Proportional SC', monospace", heat > 0.65 ? '#ff6342' : heat > 0.25 ? '#ffac32' : '#ffe66a');
      line('HITS', 8, "italic 900 11px 'Fusion Pixel 12px Proportional SC', monospace", '#fff5cf');
      ctx.restore();
      ctx.save(); ctx.globalAlpha = fade; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.translate(Math.round(W - 12), Math.round(H * (G.mode === 't5' ? 0.34 : 0.29) + 46 * scale + 19));
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
      ctx.font = "900 16px 'Fusion Pixel 12px Proportional SC', monospace";
      ctx.strokeStyle = '#090d19'; ctx.lineWidth = 4; ctx.strokeText(c.name, 0, 0);
      ctx.fillStyle = '#ffe073'; ctx.fillText(c.name, 0, 0); ctx.restore();
    }
  }
  function nameFoot(p, t3) {
    const q = proj(p.x, p.y - (t3 ? 0 : 0.25), 0);
    return { x: q.x, y: q.y + 0.34 * q.s * (t3 ? 0.62 : 1) };
  }
  function staminaOn(p, G, replay, selected = p.ring) {
    if (replay || G.intro || G.vopt?.stamina === false || p.off || p.dummy) return false;
    return G.mode === 'cpu' || G.mode === '2p' || !!selected;
  }
  function playerStamina(p, y, x, G) {
    // 经理人换人会复用场上位置，体力消耗残影跟随球员。
    const key = G.mode === 't3' && PH.T3?.T.manager ? 'm' + p.tm + ':' + p.arch.key : 'g' + p.id;
    stamBar(ctx, x - STB.w1 / 2, y - STB.h1 - STB.gap, STB.w1, STB.h1, p.stam, key, G.time);
  }
  function teamNameTags(players, maxY, G, ball) {
    // 经理人没有手控圈。和球员卡共用实时对位，传球、出手后等下一个人控球。
    const manager = G.mode === 't3' && PH.T3?.T.manager;
    const holder = manager && G.phase === 'live' && !G.replay && !PH.tapeView?.open ? PH.T3.holder() : null;
    const defender = holder && !holder.off && !holder.dummy ? PH.T3.matchup(holder) : null;
    const focused = p => manager ? p === holder || p === defender : !!p.ring;
    const placed = [], stamina = STB.h1 + STB.gap;
    // 收球特写里后排球员的脚标可能正好压住球。沿用原有避让逻辑，给触点留白。
    if (ball && G.fx.rings?.some(r => r.possession && r.t < r.T)) {
      const pad = ball.r + 3;
      placed.push({ x0: ball.x - pad, x1: ball.x + pad, y0: ball.y - pad, y1: ball.y + pad });
    }
    // 弧顶持球时，给底部的临场按钮留出位置。窄屏按钮会移到左边。
    const controls = (holder || (manager && G.phase === 'tip')) && ctx.canvas?.getBoundingClientRect && document.getElementById('gm-live')?.getBoundingClientRect();
    if (controls?.width) {
      const canvas = ctx.canvas.getBoundingClientRect();
      if (canvas.width && canvas.height) placed.push({
        x0: (controls.left - canvas.left) * W / canvas.width, x1: (controls.right - canvas.left) * W / canvas.width,
        y0: Math.floor((controls.top - canvas.top) * H / canvas.height) - 2, y1: H
      });
    }
    for (const p of players.filter(p => !p.off && p.arch && !p.dummy).sort((a, b) => Number(focused(b)) - Number(focused(a)))) {
      const q = nameFoot(p, true);
      const bar = staminaOn(p, G, false, focused(p)), pad = bar ? stamina : 0;
      const y = Math.max(3 + pad, Math.min(maxY, Math.round(q.y) + 3 + pad));
      const box = nameBounds(ctx, p.arch, q.x, y, true);
      const height = box.y1 - box.y0;
      const left = bar ? Math.min(box.x0, q.x - STB.w1 / 2) : box.x0;
      const right = bar ? Math.max(box.x1, q.x + STB.w1 / 2) : box.x1;
      const nearby = placed.filter(tag => tag.x0 < right + 2 && left < tag.x1 + 2);
      const candidates = [y, ...nearby.flatMap(tag => [tag.y0 - height, tag.y1 + 3 + pad])];
      candidates.sort((a, b) => Math.abs(a - y) - Math.abs(b - y));
      const row = candidates.find(row => row >= 3 + pad && row <= maxY &&
        nearby.every(tag => row - 2 - pad >= tag.y1 + 1 || row - 2 + height <= tag.y0 - 1)) ?? y;
      const tag = curName(ctx, p.arch, q.x, row, p.col.ringCol, true);
      if (bar) {
        playerStamina(p, row, q.x, G);
        tag.x0 = left;
        tag.x1 = right;
        tag.y0 = Math.min(tag.y0, row - stamina - 2);
      }
      placed.push(tag);
    }
    return placed;
  }
  // 以二人之间为轴转到侧前方。偏转和变焦共享进度，回到原机位后才换跳球站位。
  function heldCamera(duel) {
    const { x, y, dx, dy, zoom: w } = duel;
    const sign = dx < 0 ? -1 : 1;
    const yaw = clampR(-Math.atan2(dy * sign, dx * sign), -1.08, 1.08) * w;
    const pan = .08 * Math.sin(duel.t * 2 * Math.PI / 1.65) * (duel.call ? 0 : w);
    const pitch = lerpN(Math.atan2(cam.fz, cam.fy), -.19, w);
    const range = lerpN(y - cam.y, Math.min(y - cam.y, cam.F / (H * .205)), w);
    setYaw(yaw);
    setPitch(Math.cos(pitch), Math.sin(pitch));
    cam.x = lerpN(cam.x, x, w) - cam.sa * range;
    cam.y = y - cam.ca * range;
    cam.z = lerpN(cam.z, 1.02 + range * .19, w);
    offsetX3 = 0; offsetY3 = 0;
    const focus = proj(x + dx * pan, y + dy * pan, 1.05);
    offsetX3 = (W / 2 - focus.x) * w;
    offsetY3 = (H * .54 - focus.y) * w;
  }

  // 半场跳球：从两人侧面压低推进，随抛球抬头，拨球后升回持续跟球的比赛机位。
  function tipCamera3(tip, b, scoreY) {
    const ease = x => { const u = clampR(x, 0, 1); return u*u*(3-2*u); };
    const out = ease((tip.flight - .15) / .45);
    if (out >= 1) return false;
    const push = ease(tip.elapsed / tip.windup);
    const lift = ease((tip.elapsed - tip.windup + .16) / (tip.rise + .16));
    const swing = ease(tip.elapsed / (tip.windup + tip.rise + .18));
    const yaw = (.09 + .27 * swing) * (1 - out);
    const range = 8.2 - .85 * push + 1.25 * lift;
    const z = 1.12 - .32 * push + .22 * lift;
    const aim = lerpN(1.23, tip.top * .5 + .10, lift);
    // 插值视线向量，避免机位升高时球员先沉到画底。
    const depth = Math.max(1, tip.y - cam.y);
    setYaw(yaw);
    setPitch(lerpN(range, depth, out), lerpN(aim - z, depth * cam.fz / cam.fy, out));
    const track = .36 * ease((tip.flight - .14) / .24);
    cam.x = lerpN(b.x * track - cam.sa * range, cam.x, out);
    cam.y = lerpN(tip.y + (b.y - tip.y)*track - cam.ca * range, cam.y, out);
    cam.z = lerpN(z, cam.z, out);
    cam.F = lerpN(range * H * lerpN(.235 + .035*push, .73 / tip.top, lift), cam.F, out);
    cam.oy = lerpN(-H * .016, cam.oy, out);
    const ball = proj(b.x,b.y,b.z);
    offsetY3 = Math.max(0, scoreY + BALL_R * ball.s + 5 - ball.y);
    return out < .72;
  }

  function heldOverlay(duel, heads, scoreY) {
    ctx.save();
    const ink = '#101422', gold = '#ffdb65', cx = Math.round(W / 2);
    const font = "px 'Fusion Pixel 12px Proportional SC', 'PingFang SC', sans-serif";
    const box = (x,y,w,h,color) => {
      ctx.fillStyle = ink;
      ctx.fillRect(x-2,y,w+4,h+2); ctx.fillRect(x,y-2,w,h+6);
      ctx.fillStyle = color; ctx.fillRect(x,y,w,h);
    };
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (duel.cut) {
      ctx.globalAlpha = duel.cut;
      ctx.fillStyle = ink; ctx.fillRect(0,0,W,H);
      ctx.globalAlpha = 1;
    }
    if (duel.call || !duel.actors) {
      const y = Math.round(H * .78);
      ctx.globalAlpha = duel.call ? Math.min(1, .5 + duel.t * 6) : duel.cut;
      box(cx-66,y-15,132,37,ink);
      ctx.fillStyle = gold; ctx.fillRect(cx-66,y-15,132,2);
      ctx.font = 'bold 16'+font;
      ctx.fillText('双方争球',cx,y-2);
      ctx.font = '12'+font; ctx.fillStyle = '#ffffff';
      ctx.fillText('跳球决定球权',cx,y+14);
    } else {
      ctx.font = 'bold 12'+font;
      for (const [i, actor] of duel.actors.entries()) {
        const elapsed = duel.t - duel.spokenAt[i];
        if (elapsed < 0) continue;
        const head = heads[actor.p.id], other = heads[duel.actors[1-i].p.id];
        if (!head || !other) continue;
        const text = duel.lines[i], w = Math.ceil(ctx.measureText(text).width) + 14;
        const left = head.x < other.x, edge = left ? head.x - 8 : head.x + 8;
        const x = Math.round(clampR(left ? edge-w+10 : edge-10, 5, W-w-5));
        const y = Math.round(Math.max(scoreY+6, head.y - 37 - head.s*.12) + 4*Math.max(0,1-elapsed*8));
        const tail = Math.round(clampR(edge,x+6,x+w-6));
        ctx.globalAlpha = Math.min(1,elapsed*9);
        const paper = i ? gold : '#fffdf3';
        box(x,y,w,20,paper);
        for (let k=0;k<6;k++) {
          ctx.fillStyle=ink; ctx.fillRect(tail-7+k,y+21+k,15-k*2,2);
          ctx.fillStyle=paper; ctx.fillRect(tail-5+k,y+20+k,11-k*2,1);
        }
        ctx.fillStyle=ink; ctx.fillText(text,x+Math.round(w/2),y+11);
      }
    }
    ctx.restore();
  }

  // 3V3 比赛镜头（参考 2K 街球 / 公园的跟随机位）：机位在跟随点正后方，朝向篮筐，
  // 高度、距离、俯视角、焦距固定取调参台的值。跟随点：持球人；传球、投篮飞行、抢板时跟球。
  // 跟随点经过临界阻尼平滑，镜头位置和速度都连续，不会跳
  function camera3(G, dt) {
    const C = cam3Tuned(PH.game.cameraMode(G.mode)), b = G.ball, me = G.players.find((q) => q && q.ring);
    const ARC_TOP = HOOP.y - 6.75;
    const close = C.lens > CLOSE3_LENS && !G.intro && !G.replay?.view && !G.cutin && !PH.tapeView?.open;
    const checking = G.phase === 'check' && !G.intro && !G.replay?.view && !PH.tapeView?.open;
    const fresh = follow3?.players !== G.players;
    if (fresh) follow3 = { players: G.players, vx: 0, vy: 0 };
    let p = b.state === 'held' ? G.players[b.holder] : null;
    if (checking) {
      // 洗球到接球用同一个人取景。客机快照没有 chk，按开球站位找弧顶的进攻人。
      let receiver = G.players[G.chk?.o];
      if (!receiver || receiver.tm !== G.off || receiver.y > ARC_TOP) {
        receiver = G.players.find(q => q.tm === G.off && !q.off && q.y <= ARC_TOP);
      }
      if (receiver) follow3.checkY = receiver.y;
      if (close) p = receiver;
    }
    let tx = Math.max(-7.5, Math.min(7.5, (p || b).x)), ty = Math.max(0, Math.min(14, (p || b).y));
    // 锚点在球和自己控制的球员之间；投篮越接近篮筐，越让镜头跟上球，但仍留一部分给自己。
    // 只跟地面位置，球飞高时不抬机位；出手和落板沿用同一个平滑器。
    if (me && C.me) {
      const toRim = b.state === 'shot' ? 1 - Math.min(1, Math.hypot(b.x - HOOP.x, b.y - HOOP.y) / 8) : 0;
      const share = C.me * (1 - 0.7 * toRim);
      tx += (Math.max(-7.5, Math.min(7.5, me.x)) - tx) * share;
      ty += Math.min(0, Math.max(0, Math.min(14, me.y)) - ty) * share;
    }
    ty = Math.min(ty, ARC_TOP) + Math.max(0, ty - ARC_TOP) * C.depth;
    const S = follow3, w = C.lag > 0 ? 2 / C.lag : 0;
    if (!w || fresh) { S.x = tx; S.y = ty; S.vx = S.vy = 0; }
    else {
      const e = w * dt, d = 1 / (1 + e + 0.48 * e * e + 0.235 * e * e * e);
      const sx = S.x - tx, sy = S.y - ty, gx = (S.vx + w * sx) * dt, gy = (S.vy + w * sy) * dt;
      S.vx = (S.vx - w * gx) * d; S.vy = (S.vy - w * gy) * d;
      S.x = tx + (sx + gx) * d; S.y = ty + (sy + gy) * d;
    }
    cam.x = S.x * C.side;
    cam.y = S.y - C.dist;
    cam.z = C.height; cam.F = 400 * C.lens;
    const a = C.pitch * Math.PI / 180;
    setPitch(Math.cos(a), -Math.sin(a));
    offsetX3 = offsetY3 = 0;
    // 原有焦距档保持原构图。额外的近景档只平移取景框，绝不缩回玩家选的焦距。
    if (!checking || !close) S.checkStart = null;
    if (!close || G.phase !== 'live') S.aimX = S.aimY = null;
    if (close && (G.phase === 'live' || checking || G.phase === 'dead')) {
      let dx = 0, dy = 0;
      if (G.phase === 'dead') {
        const decay = Math.exp(-6 * dt);
        dx = (S.dx || 0) * decay;
        dy = (S.dy || 0) * decay;
        // 得分展示尾段先把弧顶开球点带回画面，避免近景下等人归位了才看见球。
        if (G.winner < 0 && S.checkY != null && G.phaseT < 0.75) {
          const u = Math.min(1, 1 - G.phaseT / 0.75);
          // 极近景分两段移镜，死球阶段最多移半屏，留住篮下的落球。
          const shift = Math.max(-H * .5, H - proj(0, S.checkY, 0).y);
          dy = Math.min(dy, shift * u * u * (3 - 2 * u));
        }
      } else {
        // 传球途中沿球速预留接球人的空间。客机也能仅凭球的位置和速度取景。
        const passing = !checking && b.state === 'pass';
        let head, feet;
        if (p || passing) {
          const x = p ? p.x : clampR(b.x + (b.vx || 0) * .07, -7.5, 7.5);
          const y = p ? p.y : clampR(b.y + (b.vy || 0) * .07, 0, 14);
          head = proj(x, y, p ? p.z + p.h : 2);
          feet = proj(x, y, 0);
          const width = Math.min(W * .45, 12 + head.s * 1.2);
          dx = clampR(dx, width - head.x, W - width - head.x);
          dy = clampR(dy, 22 - head.y, H - 32 - feet.y);
        }
        const q = proj(b.x, b.y, b.z), pad = BALL_R * q.s + 14;
        dx = clampR(dx, pad - q.x, W - pad - q.x);
        dy = clampR(dy, pad - q.y, H - pad - q.y);
        if (checking && S.lastMark) {
          // 机位本身也在跟随新站位。按弧顶在屏幕上的位置过渡，避免偏移和机位叠加后回弹。
          const mark = proj(0, ARC_TOP, 0), from = S.checkStart ||= { t: G.time, ...S.lastMark };
          const u = clampR((G.time - from.t) / .65, 0, 1), k = u * u * (3 - 2 * u);
          dx = lerpN(from.x - mark.x, dx, k);
          dy = lerpN(from.y - mark.y, dy, k);
        } else if (!checking && S.dx != null) {
          // 取景框也要平滑。两段跟随避免在持球人变更时突然反向。
          const k = 1 - Math.exp(-9 * dt);
          S.aimX = lerpN(S.aimX ?? S.dx, dx, k);
          S.aimY = lerpN(S.aimY ?? S.dy, dy, k);
          dx = lerpN(S.dx, S.aimX, k);
          dy = lerpN(S.dy, S.aimY, k);
          // 大焦距下只在持球人或球即将出画时直接贴边。
          if (p) {
            const side = .45 * head.s + 2, footY = p.z > 0 ? proj(p.x, p.y, p.z).y : feet.y;
            dx = clampR(dx, side - head.x, W - side - head.x);
            dy = clampR(dy, 2 - head.y, H - 2 - footY);
          }
          // 上沿仍要给比分条留空间。
          const edge = BALL_R * q.s + 3;
          dx = clampR(dx, edge - q.x, W - edge - q.x);
          dy = clampR(dy, pad - q.y, H - edge - q.y);
        }
      }
      S.dx = offsetX3 = dx;
      S.dy = offsetY3 = dy;
      S.lastMark = proj(0, ARC_TOP, 0);
    } else S.lastMark = S.dx = S.dy = null;
  }
  // 入场保留远景推镜；交锋从同一侧拍，换人说话就切，蓝方在画面左侧、红方在右侧。
  let intro3 = null;
  function camera3Intro(G, dt, fp) {
    const K = PH.game.rpK(G.mode), talk = fp.mode === 'talk';
    if (!intro3 || intro3.intro !== G.intro) intro3 = { intro: G.intro, x: cam.x, y: cam.y, z: cam.z, p: Math.atan2(cam.fz, cam.fy), F: cam.F, ox: offsetX3, oy: offsetY3 };
    const S = intro3, cut = talk && S.speaker !== fp.id, k = cut ? 1 : 1 - Math.exp(-K.camIn3Pull * dt);
    S.speaker = talk ? fp.id : null;
    const yaw = talk ? -Math.PI / 2 - fp.toward + (fp.side ? -1 : 1) * K.camIn3TalkAng * Math.PI / 180 : 0, dist = K.camIn3Dist * (talk ? 1.2 : 1);
    const tx = fp.x - Math.sin(yaw) * dist, ty = fp.y - Math.cos(yaw) * dist, tz = K.camIn3Z + (talk ? 0.4 : 0), tp = K.camIn3Pitch * Math.PI / 180 * (talk ? 0.5 : 1);
    const tox = talk ? (fp.side ? 1 : -1) * W * 0.10 : 0, toy = talk ? -H * 0.13 : 0;
    S.x += (tx - S.x) * k; S.y += (ty - S.y) * k; S.z += (tz - S.z) * k; S.p += (tp - S.p) * k; S.F += (530 - S.F) * k; S.ox += (tox - S.ox) * k; S.oy += (toy - S.oy) * k;
    cam.x = S.x; cam.y = S.y; cam.z = S.z; cam.F = S.F; offsetX3 = S.ox; offsetY3 = S.oy;
    setYaw(yaw);
    setPitch(Math.cos(S.p), Math.sin(S.p));
    // 站在镜头和主角之间、挡住主角的人画成半透明
    const A = S.A || (S.A = {}), ka = cut ? 1 : 1 - Math.exp(-10 * dt), t = proj(fp.x, fp.y, 1.2);
    const depth = (p) => (p.x - cam.x) * cam.sa + (p.y - cam.y) * cam.ca, targetD = depth(fp);
    for (const O of G.players) {
      if (!O) continue;
      const d = depth(O), f = proj(O.x, O.y, 0), hide = d < targetD - 0.25 && d > 0.6 && Math.abs(t.x - f.x) < 0.5 * f.s + 0.35 * t.s, a = A[O.id] == null ? 1 : A[O.id];
      A[O.id] = a + ((hide ? 0.25 : 1) - a) * ka;
    }
  }
  // 整段录像预先平滑。回放中改机位也从原起点重算，不能因主角已横跨中线而换边。
  function replayLow(G, replay, rc, dt) {
    const K = PH.game.rpK ? PH.game.rpK(G.mode) : PH.game.K, P = G.players[rc.pid]; if (!P || !K) return;
    const b = G.ball, hoop = [HOOP.x, HOOP.y, HOOP.z], ball = [b.x, b.y, b.z], chest = [P.x, P.y, P.z + P.h * 0.6], head = [P.x, P.y, P.z + P.h];
    // 人 O 是否挡住了目标点 q（O 比 q 离镜头近，且 q 落在 O 的身体范围里）
    const dep = (x, y) => (x - cam.x) * cam.sa + (y - cam.y) * cam.ca;
    const covers = (O, q, gap) => {
      const dO = dep(O.x, O.y); if (dO >= dep(q[0], q[1]) - gap || dO <= 0.6) return 0;
      const f = proj(O.x, O.y, 0), h = proj(O.x, O.y, O.z + O.h + 0.1), t = proj(q[0], q[1], q[2]);
      return Math.abs(t.x - f.x) < 0.55 * f.s + 0.3 * t.s && t.y > h.y - 6 && t.y < f.y ? 1 : 0;
    };
    // 贴着镜头、占了大半个画面高度的人
    const big = (O) => { if (dep(O.x, O.y) <= 0.6) return 0; const f = proj(O.x, O.y, 0), h = proj(O.x, O.y, O.z + O.h); return f.y - h.y > H * 0.42 && f.x > -0.3 * f.s && f.x < W + 0.3 * f.s ? 1 : 0; };
    offsetX3 = offsetY3 = 0;
    // 0～1 沿用原来的平滑取景，1～2 逐渐贴近正在显示的主角，拉满也不会越过主角。
    const fw = Math.min(1, K.rpCamFollow), lock = Math.max(0, Math.min(1, K.rpCamFollow - 1)), fm = K.rpCamMid;
    const focus = (s) => { if (!s) return hoop; const z = s.z + s.h * 0.55; return [s.x + (HOOP.x - s.x) * fm, s.y + (HOOP.y - s.y) * fm, z + (HOOP.z - z) * fm]; };
    let C = replay.lowCam;
    if (!C || C.angle !== K.rpAngle || C.anchor !== K.rpAnchor || C.z !== K.rpHeight || C.F !== 400 * K.rpLens ||
        C.near !== K.rpDistance || C.fw !== fw || C.fm !== fm) {
      const i0 = replay.planI != null ? replay.planI : (replay.planI = replay.fr && replay.fr.length ? Math.min(replay.i || 0, replay.fr.length - 1) : 0);
      const all = replay.fr && replay.fr.length ? replay.fr.slice(i0) : [{ t: 0, p: G.players, b: b }], n = all.length;
      // 后面的画面是已知的，前后各看约 0.6 秒做平均：镜头匀速地移，不跟着人抖
      const blur = (v, r) => v.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) { s += v[j]; c++; } return s / c; });
      // 0° 身后，90° 同侧，180° 反打，270° 另一侧。距离基准独立于角度，不在侧面切机位。
      const play = replay.q?.play;
      // 成功配合先拍送球人，再接住投手。最后一段跟球到篮筐，长距离跳投也能看见落网。
      const subject = f => {
        if (!play) return f.p[rc.pid];
        if (f.t >= replay.q.t) return { x:HOOP.x, y:HOOP.y, z:HOOP.z, h:0 };
        if (f.t >= play.caught && f.b.state === 'shot') return { x:f.b.x, y:f.b.y, z:f.b.z, h:0 };
        return f.p[play.from != null && f.t < (play.sent + play.caught) / 2 ? play.from : replay.q.pid];
      };
      const p0 = subject(all[0]), sd = p0 && p0.x < 0 ? 1 : -1;
      const angle = K.rpAngle, anchor = K.rpAnchor, ya = angle * Math.PI / 180 * sd;
      setYaw(ya);
      const ca = cam.ca, sa = cam.sa, lat = (x, y) => x * ca - y * sa, lng = (x, y) => x * sa + y * ca;
      const z = K.rpHeight, F = 400 * K.rpLens, near = K.rpDistance;
      const fp = all.map((f) => focus(subject(f)));
      const xs = blur(blur(fp.map((v) => lat(v[0], v[1]) * fw + lat(HOOP.x, HOOP.y) * (1 - fw)), 36), 36);
      const ys = anchor ? fp.map(() => lng(HOOP.x, HOOP.y) - near)
        : blur(blur(all.map((f) => { const s = subject(f); return (s ? lng(s.x, s.y) : lng(HOOP.x, HOOP.y)) - near; }), 36), 36);
      const ps = blur(blur(fp.map((v, i) => Math.atan2(v[2] - z, Math.max(0.3, lng(v[0], v[1]) - ys[i]))), 24), 24);
      C = replay.lowCam = { xs, ys, ps, a: ya, angle, anchor, z, F, near, fw, fm, ts: all.map((f) => f.t), i0 };
    }
    setYaw(C.a);
    const n = C.xs.length, i = Math.max(0, Math.min(n - 1, (replay.i || 0) - C.i0)), j = Math.min(n - 1, i + 1);
    const u = j > i && C.ts[j] > C.ts[i] && replay.rt != null ? Math.max(0, Math.min(1, (replay.rt - C.ts[i]) / (C.ts[j] - C.ts[i]))) : 0, at = (v) => v[i] + (v[j] - v[i]) * u;
    const g = at(C.ys);
    let l = at(C.xs), pp = at(C.ps);
    if (lock) {
      l += (P.x * cam.ca - P.y * cam.sa - l) * lock;
      // 纵向仍由焦点位置决定。补偿投影的竖直偏移，焦点为 0 时跳起也能对准主角躯干。
      const [x, y, z] = focus(P), depth = x * cam.sa + y * cam.ca - g;
      const aim = Math.atan2(z - C.z, Math.max(0.3, depth)) - Math.atan2(cam.oy, C.F);
      pp += (aim - pp) * lock;
    }
    // 俯仰角是自动取景后的偏转，拖动时不必重算整段录像的轨迹。
    if (lock || K.rpPitch) {
      const limit = 89.9 * Math.PI / 180;  // 保持朝前，避免近距离大角度时画面倒转
      pp += (K.rpPitch || 0) * Math.PI / 180;
      pp = Math.max(-limit, Math.min(limit, pp));
    }
    cam.x = l * cam.ca + g * cam.sa; cam.y = -l * cam.sa + g * cam.ca; cam.z = C.z; cam.F = C.F; setPitch(Math.cos(pp), Math.sin(pp));
    // 还挡着主角 / 篮筐 / 球的人，或者贴着镜头的人：画成半透明
    const D = rc.did != null ? G.players[rc.did] : null, A = replay.lowA || (replay.lowA = {}), ka = 1 - Math.exp(-10 * dt);
    for (const O of G.players) {
      if (!O) continue;
      const hide = O !== P && O !== D && (covers(O, chest, 0.3) || covers(O, head, 0.3) || covers(O, hoop, 0.3) || covers(O, ball, 0.3) || big(O) || dep(O.x, O.y) < 2.6);
      A[O.id] = (A[O.id] == null ? 1 : A[O.id]) + ((hide ? 0.28 : 1) - (A[O.id] == null ? 1 : A[O.id])) * ka;
    }
  }
  function camera1Intro(G, dt) {
    const fp = G.intro && G.intro.foc;
    if (!fp) { intro1 = null; return; }
    const K = PH.game && PH.game.K;
    cam.F = 400 * CAMV.zoom;
    const tx = fp.x;
    let tz, ty, tp;
    if (fp.mode === 'talk') {
      tz = K ? K.camInTalkZ : 2.8;
      const dist = K ? K.camInTalkDist : 11.2;
      const minY = fp.minY != null ? fp.minY : fp.y - 1.1;
      ty = minY - dist;
      tp = (K ? K.camInTalkPitch : -11) * Math.PI / 180;
    } else {
      tz = K ? K.camInZ : 1.4;
      const dist = K ? K.camInDist : 8.2;
      ty = fp.y - dist;
      tp = (K ? K.camInPitch : -4) * Math.PI / 180;
    }
    const fresh = !intro1 || intro1.intro !== G.intro || fp.snap;
    if (fresh) { intro1 = { intro: G.intro, x: tx, y: ty, z: tz, p: tp }; fp.snap = false; }
    else {
      const k = 1 - Math.exp(-7 * dt);
      intro1.x += (tx - intro1.x) * k;
      intro1.y += (ty - intro1.y) * k;
      intro1.z += (tz - intro1.z) * k;
      intro1.p += (tp - intro1.p) * k;
    }
    cam.x = intro1.x; cam.y = intro1.y; cam.z = intro1.z;
    setPitch(Math.cos(intro1.p), Math.sin(intro1.p));
  }
  function particleSize(q, scale) {
    return q.interceptTeam != null ? Math.max(4, Math.min(6, Math.round(q.s * scale / 24))) : q.s || 1;
  }
  // 经理人共用一个触点。扩散在投影后按像素绘制，不写入比赛粒子或消耗比赛随机数。
  function drawPossessionTouch(r, c, ball, heads) {
    const u = r.t / r.T;
    if (!(u >= 0 && u < 1)) return;
    const board = r.possession === 'oreb' || r.possession === 'dreb';
    const side = r.side === -1 ? -1 : 1, away = r.col === '#ff6b5e';
    const light = away ? '#fff1c8' : '#fffff6', mid = away ? '#ff695a' : '#fff4cf';
    const edge = away ? '#ff414d' : '#80eaff', dark = away ? '#650f31' : '#182347';
    const scale = Math.min(1.25, Math.max(0.91, c.s / 29)) * (0.79 + r.level * 0.07);
    const core = Math.max(3, Math.round(BALL_R * c.s)) + 1;
    const step = 1 - (1 - u) ** 2.5, fade = Math.min(1, (1 - u) * 2.15);
    const alpha = ctx.globalAlpha, ink = ctx.fillStyle;
    const at = (angle, dist, lift = 0) => [Math.round(c.x + side * dist * Math.cos(angle)), Math.round(c.y + dist * Math.sin(angle) + lift)];
    // 球离手后，碰球点和移动中的篮球分别留白。连暗边也不压住球和脸。
    const near = (x, y, w, h, p, pad) => Math.max(x - p.x, p.x - x - w, 0) ** 2 + Math.max(y - p.y, p.y - y - h, 0) ** 2 <= pad * pad;
    function put(x, y, w, h, col, k = fade) {
      if ((ball && near(x, y, w, h, ball, ball.r + 0.45)) || near(x, y, w, h, c, core - 1)) return;
      for (const p of heads) if (p && near(x, y, w, h, p, p.s * 0.205)) return;
      ctx.globalAlpha = alpha * k;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, w, h);
    }
    function chip(x, y, w, col) {
      const l = x - (w >> 1), top = y - (w >> 1);
      if (w >= 2) put(l - 1, top, w + 2, w + 1, dark, fade * 0.65);
      else put(l, top + 1, w, w, dark, fade * 0.84);
      put(l, top, w, w, col);
      if (w >= 3) put(l, top, w - 1, 1, light);
    }
    if (r.possession === 'loose') {
      // 普通失误后的地板球仍然只提示两点。
      const k = (away ? 0.92 : 1) * Math.min(1, (1 - u) * (away ? 1.7 : 2));
      const w = u < (away ? 0.64 : 0.74) ? 2 : 1;
      put(Math.round(c.x + side * (core + 1 + u * 2) - w / 2), Math.round(c.y - 2 - u - w / 2), w, w, r.col, k);
      put(Math.round(c.x + side * (core + 2 + u) - 0.5), Math.round(c.y + 0.5 - u), 1, 1, '#fff4d9', k);
    } else if (board) {
      // C 晶片飞溅。大颗粒翻转抛落，两颗小碎粒在内圈跟随。
      const count = 5 + r.level, rise = -12 * u + 13 * u * u;
      for (let i = 0; i < count; i++) {
        const a = -0.16 + i * Math.PI * 2 / count + 0.08 * Math.sin(9 * i);
        const reach = scale * (14 + i * 5 % 11) * step;
        const [x, y] = at(a, core + 3 + reach, rise);
        const w = u < 0.48 ? (i % 2 ? 3 : 4) : u < 0.72 ? 2 : 1;
        const h = (Math.floor(6 * u) + i) % 3 === 0 ? Math.max(1, w - 2) : w;
        if (w > 2 && h > 1 && i % 2 === 0) {
          const k = w - 1;
          for (let j = -k; j <= k; j++) {
            const span = k - Math.abs(j);
            put(x - span - 1, y + j + 1, 2 * span + 3, 1, dark, fade * 0.72);
            put(x - span, y + j, 2 * span + 1, 1, j < 0 ? mid : edge);
          }
          put(x - 1, y - 1, 2, 2, light);
        } else {
          const l = x - (w >> 1), top = y - (h >> 1);
          put(l - 1, top, w + 2, h + 1, dark, fade * 0.74);
          put(l, top, w, h, i % 2 ? mid : edge);
          if (w > 1) put(l, top, w - 1, Math.max(1, h - 1), i % 2 ? light : mid);
        }
        for (let j = 0; j < 2; j++) {
          const [sx, sy] = at(a + 0.22 + 0.23 * j, core + 1 + reach * (0.42 + j * 0.34), rise * 0.67);
          chip(sx, sy, j === 0 && u < 0.4 ? 2 : 1, j === 0 ? light : mid);
        }
      }
    } else {
      // D 扇形迸发。截传朝来球侧，掏球和捅球略向下扫。
      const axis = r.possession === 'steal' || r.possession === 'poke' ? 0.26 : -0.12;
      const count = 4 + r.level, lift = u * u * 3;
      for (let i = 0; i < count; i++) {
        const a = axis + (i / (count - 1) - 0.5) * 2.83;
        const reach = scale * (i % 2 === 0 ? 18 : 29) * step;
        const [x, y] = at(a, core + 2 + reach, lift);
        if (u < 0.64) {
          const size = i % 2 ? 4 : 2;
          for (let k = size; k >= 0; k--) {
            const [tx, ty] = at(a, core + 2 + reach - k, lift);
            chip(tx, ty, k > size / 2 ? 1 : 2, k > size / 2 ? edge : mid);
          }
          chip(x, y, 2, light);
        } else chip(x, y, u > 0.65 ? 1 : i % 2 ? 3 : 2, i % 2 ? light : edge);
        chip(...at(a + 0.035, core + 2 + reach * 0.70, lift), u > 0.65 ? 1 : 2, mid);
        chip(...at(a - 0.04, core + 2 + reach * 0.39, lift), 1, i % 2 ? light : edge);
      }
      for (let i = -1; i <= 1; i++) chip(...at(axis + Math.PI + i * 0.72, core + 1 + 6 * step), 1, mid);
    }
    ctx.fillStyle = ink;
    ctx.globalAlpha = alpha;
  }
  function latestInterceptSnap(parts) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      if (q.interceptSnap && q.t >= 0 && q.t < q.life) return q;
    }
    return null;
  }
  const SNAP_DOTS = [[0.92, -0.46], [0.16, 1.10], [-0.59, -0.96], [0.77, 0.71], [-0.93, 0.55], [-0.19, -1.16], [0.42, -0.97]];
  function drawInterceptSnap(q, p, project = proj) {
    if (!q.interceptSnap) return false;
    const grab = q.interceptSnap === 'catch', u = q.t / q.life;
    if (!(u >= 0 && u < 1)) return true;
    // 沿来球方向画短拖线，线停在球边；不能盖住球心或画到球员头顶。
    const clear = BALL_R * p.s + 0.5, size = Math.max(3.5, clear + 1), v = Math.hypot(q.vx, q.vy, q.vz) || 1;
    const tip = project(q.x + 0.3 * q.vx / v, q.y + 0.3 * q.vy / v, q.z + 0.3 * q.vz / v);
    const dx = tip.x - p.x, dy = tip.y - p.y, len = Math.hypot(dx, dy);
    const fx = len >= 0.25 ? dx / len : 0, fy = len >= 0.25 ? dy / len : -1;
    const pixel = (x, y, w) => {
      const l = Math.round(x - w / 2), t = Math.round(y - w / 2);
      // 连暗色描边也不能侵入球内；按整个像素块而非仅按中心到球的距离判断。
      const dx = Math.max(l - p.x, p.x - l - w, 0), dy = Math.max(t - p.y, p.y - t - w, 0);
      if (dx * dx + dy * dy >= clear * clear) ctx.fillRect(l, t, w, w);
    };
    const stroke = (x, y, x1, y1, ink, w = 1) => {
      const sx = p.x + size * (fx * x - fy * y), sy = p.y + size * (fy * x + fx * y);
      const ex = size * (fx * (x1 - x) - fy * (y1 - y)), ey = size * (fy * (x1 - x) + fx * (y1 - y));
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(ex), Math.abs(ey))));
      ctx.fillStyle = ink;
      for (let j = 0; j <= n; j++) pixel(sx + ex * j / n, sy + ey * j / n, w);
    };
    const hit = q.t < 0.055, fade = Math.min(1, (1 - u) / 0.64), reach = (grab ? 2.75 : 1.95) - 0.70 * u;
    ctx.save(); ctx.globalAlpha *= fade * (grab ? 1 : 0.80);
    // 两道不对称的短线在抢球手后方收拢；黑边在浅地板或白球衣上仍然看得清。
    for (const [y, run] of [[-0.60, reach], [0.66, reach - 0.35]]) {
      stroke(-run, y * 1.32, -1.03, y, '#261f30', 3);
      stroke(-run, y * 1.32, -1.03, y, q.col, 2);
    }
    if (hit) {
      stroke(-1.56, -0.77, -1.03, -0.60, '#fffbea');
      stroke(0.32, -1.24, 0.64, grab ? -1.92 : -1.53, '#261f30', 3);
      stroke(0.32, -1.24, 0.64, grab ? -1.92 : -1.53, '#fffbea', 2);
    }
    // 从球边外散开的小火星用同一锚点画，第一帧就错开，宽镜头不糊成一块。
    const spread = size * (1.45 + (grab ? 1.35 : 0.78) * (1 - (1 - u) ** 2));
    for (let i = 0; i < (grab ? SNAP_DOTS.length : 3); i++) {
      const [x, y] = SNAP_DOTS[i];
      ctx.fillStyle = hit && i % 3 === 0 ? '#fffbea' : q.col;
      pixel(p.x + spread * (fx * x - fy * y), p.y + spread * (fy * x + fx * y), grab && i % 3 === 0 && u < 0.4 ? 2 : 1);
    }
    ctx.restore();
    return true;
  }
  function drawPokeSlash(q, p, project = proj) {
    if (q.pokeSlash !== true) return false;
    const u = q.t / q.life;
    if (!(u >= 0 && u < 1)) return true;
    const step = 0.38 / (Math.hypot(q.vx, q.vy, q.vz) || 1);
    const tip = project(q.x + q.vx * step, q.y + q.vy * step, q.z + q.vz * step);
    const dx = tip.x - p.x, dy = tip.y - p.y, len = Math.hypot(dx, dy);
    const fx = len > 0.4 ? dx / len : 0, fy = len > 0.4 ? dy / len : -1;
    const spread = Number.isFinite(q.s) ? Math.max(0.6, Math.min(2, q.s)) : 1;
    const r = Math.max(3.5, Math.min(7.2, BALL_R * p.s)), reach = spread * (1 + 0.18 * u), run = 0.43 * u;
    const fade = Math.min(1, (1 - u) / 0.62);
    // 像素笔划沿球路展开；从球边开始画，保留球心。
    const ray = (start, lift, end, flare, width, ink, white = false) => {
      const x = p.x + r * (fx * (start + run) - fy * lift), y = p.y + r * (fy * (start + run) + fx * lift);
      const tl = end * reach + run, ts = flare * spread;
      const tx = p.x + r * (fx * tl - fy * ts), ty = p.y + r * (fy * tl + fx * ts);
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(tx - x), Math.abs(ty - y))));
      const stroke = (col, extra, stop) => {
        ctx.fillStyle = col;
        for (let i = 0; i <= n * stop; i++) {
          const t = i / n, d = Math.max(1, Math.round(width * (1 - 0.68 * t))) + extra;
          ctx.fillRect(Math.round(lerpN(x, tx, t) - (d - 1) / 2), Math.round(lerpN(y, ty, t) - (d - 1) / 2), d, d);
        }
      };
      stroke('#372431', 2, 1); stroke(ink, 0, 1);
      if (white) {
        ctx.fillStyle = '#fffbea';
        const stop = Math.ceil(n * 0.68);
        for (let i = 0; i <= stop; i++) ctx.fillRect(Math.round(lerpN(x, tx, i / n)), Math.round(lerpN(y, ty, i / n)), 1, 1);
      }
    };
    ctx.save(); ctx.globalAlpha *= fade * fade;
    ray(0.65, -0.68, 2.34, -1.48, r * 0.37, '#ffe2a2');
    ray(0.72, 0.60, 2.06, 1.36, r * 0.36, '#ffd48a');
    ray(1.04, -0.04, 3.10, -0.13, r * 0.72, q.col, true);
    ctx.restore();
    return true;
  }
  function replayCamera(replay, pose, preset) {
    if (replay.view) replay.cameraFrom = { preset, pose: { ...pose } };
    else if (replay.returnT != null && replay.cameraFrom?.preset === preset) {
      const t = replay.returnT, u = t * t * (3 - 2 * t), from = replay.cameraFrom.pose;
      for (const k in pose) pose[k] = from[k] + (pose[k] - from[k]) * u;
    }
    return pose;
  }
  function warmupCamera(x) {
    cam.x = x; cam.y = -1.5; cam.z = 5.4; cam.F = 448;
    setYaw(0); setPitch(10, -4.3);
  }
  // 1V1 普通比赛机位。先按原跟随比例和速度走，只有接近边缘才补偿。
  // 不回写 G.focus、配置或回放帧。按持球人的活动范围留出换手空间，避免跟着每次运球左右晃。
  let duelFrame = null;
  function frameDuel(G, dt, slot) {
    const b = G.ball, checking = G.phase === 'check';
    const p = checking ? G.players[G.off] : b.state === 'held' ? G.players[b.holder] : null;
    const me = G.players[slot] || G.players[0], opp = G.players[me === G.players[0] ? 1 : 0];
    if (duelFrame?.players !== G.players || (checking && !duelFrame.checking)) {
      duelFrame = { players: G.players, back: 0, dx: 0, dy: 0, lead: 0, biasX: 0, biasY: 0,
        x: checking ? me.x * CAMV.follow : G.focus.cx, y: checking ? me.y - CAMV.dist : G.focus.cy,
        self: CAMV.trackBall ? 0 : 1, checkX: 0, checkY: 0 };
    }
    const prev = duelFrame, decay = Math.exp(-7 * dt), side = (W / 2 - 12) / cam.F;
    prev.checking = checking;
    // 跟球模式洗球时对准接球人，不追击地传球。接稳后逐渐交还给本场的跟球焦点。
    const followDecay = Math.exp(-PH.game.K.camFolK * dt);
    prev.checkX = checking ? p.x * CAMV.follow - G.focus.cx : prev.checkX * followDecay;
    prev.checkY = checking ? p.y - CAMV.dist - G.focus.cy : prev.checkY * followDecay;
    // 联机双方共用房主发来的跟球焦点。仅在本机合成跟人机位，换球权时不换人。
    const weight = CAMV.trackBall ? 0 : 1;
    prev.self += (weight - prev.self) * (1 - decay);
    if (Math.abs(weight - prev.self) < .001) prev.self = weight;
    if (prev.self) {
      const limit = 3.4 + Math.max(0, CAMV.zoom - 1) * 6;
      const tx = Math.max(-limit, Math.min(limit, me.x * CAMV.follow));
      const ty = Math.max(2, Math.min(9, me.y)) - CAMV.dist;
      const k = 1 - followDecay;
      prev.x += (tx - prev.x) * k;
      prev.y += (ty - prev.y) * k;
      cam.x += (prev.x - G.focus.cx) * prev.self;
      cam.y += (prev.y - G.focus.cy) * prev.self;
      // 用未修正的机位预测边缘压力，避免镜头自己追着修正量摆动。持球时只看人，不追运球。
      function edge(q) {
        const pt = proj(q.x, q.y, q.z + (q.h || 0) / 2);
        const d = Math.max(Math.abs(pt.x * 2 / W - 1), Math.abs(pt.y * 2 / H - 1));
        const t = Math.max(0, Math.min(1, (d - .62) / .4));
        return t * t * (3 - 2 * t);
      }
      const wo = (p === opp ? .29 : .15) * edge(opp), wb = p ? 0 : .22 * edge(b);
      const bias = key => (opp[key] - me[key]) * wo + (b[key] - me[key]) * wb;
      prev.biasX += (bias('x') - prev.biasX) * (1 - decay);
      prev.biasY += (bias('y') - prev.biasY) * (1 - decay);
      cam.x += prev.biasX * prev.self * CAMV.follow;
      cam.y += prev.biasY * prev.self * .5;
    } else {
      prev.x = G.focus.cx; prev.y = G.focus.cy;
      prev.biasX = prev.biasY = 0;
    }
    cam.x += prev.checkX * (1 - prev.self);
    cam.y += prev.checkY * (1 - prev.self);
    let left = -Infinity, right = Infinity;
    const bounds = [];
    function include(x, y, z, width, radius, pad) {
      const dy = y - cam.y, dz = z - cam.z, depth = dy * cam.fy + dz * cam.fz;
      left = Math.max(left, x + width - depth * side);
      right = Math.min(right, x - width + depth * side);
      bounds.push({ depth, up: dy * cam.uy + dz * cam.uz, radius, pad });
    }
    include(HOOP.x, HOOP.y, HOOP.z, .35, 0, 19);
    if (p) {
      // 后撤运球时给下一拍落地预留空间，不让镜头随球弹跳。
      const lead = Math.max(0, Math.min(.45, -(p.vy || 0) * .07));
      prev.lead += (lead - prev.lead) * (1 - Math.exp(-9 * dt));
      include(p.x, p.y - .25 - prev.lead, 0, .72, 0, 23);
      include(p.x, p.y, p.z + p.h, 1.18, .13, 8);
    } else prev.lead = 0;
    if (weight) {
      // 窄屏或大焦距下，把两人的头脚也纳入边界。能平移放下的画面不拉远。
      for (const q of [me, opp]) if (q !== p) {
        const reach = q === me ? 1.3 : 1; // 防守伸臂和横移也要留在画面内。
        include(q.x, q.y, 0, .72, 0, 18);
        include(q.x, q.y, q.z + q.h, reach, .12, 8);
      }
    }
    include(b.x, b.y, b.z, BALL_R, BALL_R, 13);
    // 沿视线后退 d 米后，每个点的投影深度恰好增加 d。优先平移，放不下时才退。
    // 跟随为零时保持中线不动。
    let back = Math.max(prev.back * decay, prev.back - 6 * dt, (left - right) / (2 * side));
    if (!CAMV.follow) back = Math.max(back, left / side, -right / side);
    let top, bottom;
    function fits(d) {
      top = -Infinity; bottom = Infinity;
      for (const a of bounds) {
        const s = cam.F / Math.max(.5, a.depth + d);
        top = Math.max(top, a.pad + (a.up + a.radius) * s);
        bottom = Math.min(bottom, H - a.pad + (a.up - a.radius) * s);
      }
      return top <= bottom;
    }
    if (!fits(back)) {
      let lo = back, hi = back + 32;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) hi = mid; else lo = mid;
      }
      back = hi; fits(back);
    }
    const cy = H / 2 + cam.oy;
    prev.back = back;
    const dx = prev.dx - Math.sign(prev.dx) * Math.min(Math.abs(prev.dx) * (1 - decay), 5 * dt);
    prev.dx = CAMV.follow ? Math.max(left - back * side - cam.x, Math.min(right + back * side - cam.x, dx)) : 0;
    prev.dy = Math.max(top - cy, Math.min(bottom - cy, prev.dy * decay));
    cam.x += prev.dx; cam.y -= back * cam.fy; cam.z -= back * cam.fz;
    cam.oy += prev.dy;
  }
  // 机位交接时从上一帧的实际投影过渡，正常跟随不再额外延迟。
  let duelView = null;
  function blendDuel(G, dt, framing) {
    const pose = { x: cam.x, y: cam.y, z: cam.z, oy: cam.oy };
    const last = duelView?.players === G.players ? duelView : null;
    const check = G.phase === 'check';
    if (last && (framing !== last.framing || check && !last.check)) {
      last.from = last.pose; last.age = 0; last.duration = check ? .48 : .28;
    }
    if (last?.from) {
      last.age += dt;
      const t = Math.min(1, last.age / last.duration), k = t * t * (3 - 2 * t);
      for (const key of Object.keys(pose)) cam[key] = pose[key] = last.from[key] + (pose[key] - last.from[key]) * k;
      if (t === 1) last.from = null;
    }
    duelView = last || { players: G.players };
    Object.assign(duelView, { pose, check, framing });
  }
  function camera1(G, RP) {
    cam.x = G.focus.cx + (G.camShift || 0); cam.y = G.focus.cy; cam.z = CAMV.height; cam.F = 400 * CAMV.zoom;
    setPitch(CAMV.dist + 2.4, 1 - CAMV.height);
    if (G.drCamB && !RP) cam.F /= 1 + G.drCamB;   // 截传训练：传球人和接球人离得远时拉广（只缩焦距，机位和俯角不变）
    // 特写：镜头沿视线朝高光点推近（目标点在画面中位置基本不变、被放大），同时横向对准
    const cz = G.cz;
    if (cz) {
      let k = cz.k != null ? cz.k : Math.min(1, cz.t / 0.18) * Math.min(1, Math.max(0, cz.T - cz.t) / 0.4);
      k = k * k * (3 - 2 * k); const u = cz.u * k;
      const c0x = cam.x, c0y = cam.y, c0z = cam.z;
      cam.x += (cz.x - cam.x) * 0.55 * k; cam.y += (cz.y - cam.y) * u; cam.z += (cz.z - cam.z) * u;
      // 庆祝特写：镜头同时低头对准庆祝的人（不管他站在哪都能推近）；推近后脚到头仍要在画面里，否则退回到刚好装得下的位置
      if (cz.px != null) {
        const dx = cam.x - c0x, dy = cam.y - c0y, dz = cam.z - c0z, by = CAMV.dist + 2.4, bz = 1 - CAMV.height, bl = Math.hypot(by, bz);
        const place = (m) => {
          cam.x = c0x + dx * m; cam.y = c0y + dy * m; cam.z = c0z + dz * m;
          const ay = Math.max(1, cz.py - cam.y), az = 1.05 - cam.z, al = Math.hypot(ay, az);
          setPitch(by / bl + (ay / al - by / bl) * k, bz / bl + (az / al - bz / bl) * k);
          const zc = (cz.py - cam.y) * cam.fy + (1.05 - cam.z) * cam.fz, lim = Math.max(0, W * 0.4 * zc / cam.F - 0.6);
          cam.x = Math.max(cz.px - lim, Math.min(cz.px + lim, cam.x));
        };
        const fits = () => { const f = proj(cz.px, cz.py, 0), h = proj(cz.px, cz.py, 2.2); return f.d > 1.5 && f.y <= H * 0.9 && h.y >= H * 0.05 && Math.min(f.x, h.x) >= W * 0.06 && Math.max(f.x, h.x) <= W * 0.94; };
        place(1);
        if (!fits()) {
          let lo = 0, hi = 1;
          for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; place(m); if (fits()) lo = m; else hi = m; }
          place(lo);
        }
      }
    }
    // 禁区推近只用平滑过的 camK。普通 1V1 的边缘取景在推近后单独计算。
    const pk = RP || cz || !CAMV.push ? 0 : (G.camK || 0);
    if (pk > 0.001) { const e = pk * pk * (3 - 2 * pk); cam.y += CAMV.pin * 5 * e; cam.z -= (cam.z - 1.2) * CAMV.pin * CAMV.plow * e; }
  }
  function render(G, dt = 1 / 60, frameDemo, scoreY = 0, oopLead = 0, oopFocus = false, impactHud = null, impactLead = 0, duelSlot = 0, pass3 = null) {
    const replay = G.replay, RP = replay?.view;
    if (RP) G = Object.assign(Object.create(G), RP);
    const fade = replay && !RP && replay.returnT != null;
    if (fade && rpOf !== replay) { rpOf = replay; rpctx.setTransform(1, 0, 0, 1, 0, 0); rpctx.clearRect(0, 0, W, H); rpctx.drawImage(cv, 0, 0); }
    const b = G.ball, F = G.fx;
    offsetX3 = offsetY3 = cam.ox = 0; cam.oy = CAM_OY; setYaw(0);
    if (G.mode === 't3' && !frameDemo) {
      intro1 = null;
      // 精彩回放使用独立机位，保留遮罩两端仍在显示的实战取景。
      if (!RP?.rc) camera3(G, replay && !RP ? 0 : dt);
      const f3 = !RP && G.intro && G.intro.foc;
      if (f3 && !f3.far) camera3Intro(G, dt, f3); else intro3 = null;
    }
    else {
      intro3 = follow3 = null; camera1(G, RP);
      if (G.intro && G.intro.foc && !RP) camera1Intro(G, dt);
      else intro1 = null;
    }
    if (RP && RP.rc) replayLow(G, replay, RP.rc, dt);
    const courtside = !!frameDemo;
    const warmCam = courtside && G.mode === 't3' ? { ...cam } : null;
    if (courtside) frameDemo(dt, G);
    const rimSlow = !courtside && !RP && PH.game.rimSlowActive(G);
    const duel = (G.mode === 'cpu' || G.mode === '2p') && !G.intro && !replay && !courtside && !PH.tapeView?.open;
    const framing = duel && (G.phase === 'live' || G.phase === 'check') && !G.cz;
    if (framing) frameDuel(G, dt, duelSlot);
    else duelFrame = null;
    if (duel) blendDuel(G, dt, framing);
    else duelView = null;
    if (courtside || RP || G.intro || rimFrameOf !== G.players) { rimFrameOf = G.players; rimFrameY = 0; }
    if (rimSlow) {
      // 慢放开始时让球露在黑边和比分牌下面；保持取景到结果揭晓，再回到比赛机位。
      const q = proj(b.x, b.y, b.z);
      if (q.d > 1) {
        const pad = Math.max(SLOW_BARS, scoreY) + Math.max(3, Math.round(BALL_R * q.s)) + 4;
        const netBottom = proj(HOOP.x, HOOP.y, HOOP.z - 0.55).y;
        rimFrameY = Math.min(Math.max(rimFrameY, Math.ceil(pad - q.y)), Math.max(0, H - SLOW_BARS - 4 - netBottom));
      }
    } else if (rimFrameY) {
      rimFrameY *= Math.exp(-12 * dt);
      if (rimFrameY < 0.5) rimFrameY = 0;
    }
    cam.oy += Math.round(rimFrameY);
    const duel3 = G.mode === 't3' && !G.intro && !courtside && !replay && !PH.tapeView?.open && PH.T3?.T?.jump?.scene?.();
    const tip = G.mode === 't3' && G.phase === 'tip' && G.jumpRef && !G.intro &&
      !courtside && !replay && !PH.tapeView?.open && G.h5?.jump?.tipView?.();
    const tightTip = tip && tipCamera3(tip, b, scoreY);
    if (duel3?.zoom) heldCamera(duel3);
    else if (!tip && !courtside && !replay && !oopFocus) actionCamera(G, null, impactHud, impactLead);
    passCam3 = G.mode === 't3' && !courtside && !replay && !G.intro && G.phase === 'live'
      ? { x: cam.x, y: cam.y, z: cam.z, fy: cam.fy, fz: cam.fz, players: G.players } : null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = SKY; ctx.fillRect(0, 0, W, H);
    // 单挑贴防和运球期间不让普通身体接触反复抖动球场。重撞的定向反馈、扣篮落筐和盖帽保留。
    const dribbling = duel && G.phase === 'live' && b.state === 'held' && !b.dead &&
      !['shot', 'layup', 'dunk'].includes(G.players[b.holder]?.action?.type);
    courtShake(ctx, F, G.time, proj, dribbling ? .16 : 1);
    const first = drawFloor();
    // 回放可转满一圈，侧拍经过 90° / 270° 时不能让看台因 tan 的奇点跳到另一端。
    const pan = (RP?.rc || G.mode === 'cinema') ? cam.sa : Math.tan(cam.yaw);
    const bx = Math.round(Math.max(W - BW, Math.min(0, W / 2 - BW / 2 - cam.x * 14 - cam.F * pan * 0.6)));
    ctx.drawImage(G.mode === 't3' ? back3 || (back3 = buildBackdrop(false, SCN ? SCN.words : WORDS_3, 58)) : back, bx, first - 170);
    drawCrowdFx(G, bx, first - 170);
    ctx.drawImage(fcv, 0, 0);
    const lightRigs = lightScene ? castShadows(G,lightScene,first,RP ? RP.rc && replay.lowA : intro3?.A) : null;
    draw3pt(G);
    drawTune(G);   // V4.0 调参台打开时：地板上画触发区域
    // 热区：持球站在热 / 致命 / 冷区时，该区地板淡淡着色
    if (G.hzV && !RP) { const V = G.hzV; ctx.save(); ctx.globalAlpha = V.l === 2 ? 0.2 : V.l === 1 ? 0.13 : 0.12; ctx.fillStyle = V.l === 2 ? '#ff3b2f' : V.l === 1 ? '#ff8a2a' : '#3a8bff'; ctx.beginPath();
      for (const c of V.cells) { const a = proj(c[0], c[1], 0), b2 = proj(c[0] + 0.16, c[1], 0), c2 = proj(c[0] + 0.16, c[1] + 0.16, 0), d2 = proj(c[0], c[1] + 0.16, 0); ctx.moveTo(a.x, a.y); ctx.lineTo(b2.x, b2.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(d2.x, d2.y); ctx.closePath(); }
      ctx.fill(); ctx.restore(); }
    const hoopFx = rimMotion(F.rimImpact);
    const bsx = Math.round(hoopFx.x + (F.board > 0 ? Math.sin(F.board * 60) * Math.min(2, F.board * 5) : 0)), bsy = Math.round(hoopFx.y);
    drawBackboard(bsx, bsy, F.shatter > 0 || F.rimImpact?.broken);
    // 阴影与脚下指示环
    for (const p of G.players) {
      if (p.off) continue;
      shadow(p.x, p.y, p.z, lightRigs ? .39 : .5); jabShadow(p, .5, lightRigs?.[p.id]);
      const skR = p.sk && p.sk.hint === 'ready', skH = p.sk && p.sk.hint === 'half';
      if (warmCam) { const q = proj(p.x, p.y, 0); ring(ctx, q.x, q.y, .48 * q.s, .16 * q.s, p.col.ringCol); }
      if (p.icy && !(p.tkOn > 0)) { const q = proj(p.x, p.y, 0); ring(ctx, q.x, q.y, 0.8 * q.s, 0.8 * q.s * 0.34, '#3a8cff'); ring(ctx, q.x, q.y, 0.8 * q.s + 1, 0.8 * q.s * 0.34 + 1, '#9fd6ff'); }
      if (p.tkOn > 0) { const q = proj(p.x, p.y, 0), pu = 1 + 0.12 * Math.sin(G.time * 9); ring(ctx, q.x, q.y, 0.85 * q.s * pu, 0.85 * q.s * 0.34 * pu, '#ff8a2a'); ring(ctx, q.x, q.y, 0.85 * q.s * pu + 2, 0.85 * q.s * 0.34 * pu + 1, '#ffd24a'); }
      if (p.ring || skR) { const q = proj(p.x, p.y, 0); ring(ctx, q.x, q.y, 0.62 * q.s, 0.62 * q.s * 0.34, p.ring ? p.col.ringCol : '#ffd24a'); ring(ctx, q.x, q.y, 0.62 * q.s + 1, 0.62 * q.s * 0.34 + 1, p.ring ? p.col.ringCol : '#ffd24a'); }
      else if (curOn(p, G)) { const q = proj(p.x, p.y, 0); ring(ctx, q.x, q.y, 0.62 * q.s, 0.62 * q.s * 0.34, p.col.ringCol); }   // V3.9s 1V1 电脑方也有光标（单线）
      if (skR || skH) { const q = proj(p.x, p.y, 0), pu = 0.5 + 0.5 * Math.sin(G.time * 14), rr2 = 0.62 * q.s + 3 + (skR ? pu * 2 : 0); ctx.globalAlpha = skR ? 0.6 + 0.4 * pu : 0.45; ring(ctx, q.x, q.y, rr2, rr2 * 0.34, '#ffd24a'); if (skR) ring(ctx, q.x, q.y, rr2 + 1, rr2 * 0.34 + 1, '#fff2b0'); ctx.globalAlpha = 1; }
    }
    if (!G.intro) shadow(b.x, b.y, b.z, 0.16);
    const teamTags = G.mode === 't3' && !RP && !warmCam;
    // 联机两边各认自己的控制位；球权变化不会改变敌我颜色。
    const ownTeam = teamTags && !courtside && !replay && !G.intro && G.phase !== 'over' && !PH.tapeView?.open
      ? G.players.find((p) => p.ring && !p.off)?.tm : null;
    const foeTeam = ownTeam == null ? null : 1 - ownTeam;
    const alley = teamTags && ownTeam != null && G.phase === 'live' && b.state === 'pass' ?
      G.players.find(p => p.tm === ownTeam && !p.off && p.oopCue) : null;
    if (alley) alleyTarget3(alley.oopCue);
    const interceptSnap = latestInterceptSnap(F.parts);
    // 勾手时保留出手手相对球员的层次，其余情况按球的实际深度排序。
    const hb = b.state === 'held' ? G.players[b.holder] : null, hbFront = hb && hb.action && hb.action.type === 'shot' && hb.action.V && hb.action.V.hook;
    const carry = !G.intro && hb && !hb.off && hb.grip?.oop && !hb.grip.dunk;
    // 按离镜头的远近从远到近画（有水平转角时沿镜头朝向算远近）
    const dk = (x, y) => x * cam.sa + y * cam.ca;
    const items = [{ y: dk(HOOP.x, HOOP.y), t: 'rim' }];
    if (G.mode === 't3' && G.jumpRef && !G.intro) items.push({y:dk(G.jumpRef.x, G.jumpRef.y), t:'ref', p:G.jumpRef});
    if (!G.intro && !carry) items.push({ y: dk(b.x, hbFront ? Math.min(b.y, hb.y - 0.02) : b.y + (b.under ? 0.5 : 0)), t: 'ball' });
    for (const p of G.players) if (!p.off) items.push({ y: dk(p.x, p.y), t: 'pl', p: p });
    items.sort((a, c) => c.y - a.y);
    const heads = [];
    let ball;
    for (const it of items) {
      if (it.t === 'rim') { ctx.translate(bsx, bsy); drawRim(G.net, F.rim, hoopFx); ctx.translate(-bsx, -bsy); }
      else if (it.t === 'ref') { shadow(it.p.x,it.p.y,0,.42); drawPlayer(it.p,{}); }
      else if (it.t === 'ball') ball = drawBall(b,lightScene);
      else {
        const p = it.p;
        // 推近后前景球员可能正好遮住四只手，随镜头淡出，保留远处的队友作背景。
        const extra = duel3?.zoom && !duel3.actors.some(a => a.p === p);
        const near = extra && it.y < dk(duel3.x, duel3.y) + .5;
        if (near && duel3.zoom === 1) continue;
        if (p.ghosts && !extra) for (const g of p.ghosts) drawPlayer({ x: g.x, y: g.y, z: g.z, face: g.face, pose: g.pose, h: p.h, col: p.col, id: p.id, stun: 0 }, { ghost: { c: p.col.ringCol, a: 0.42 * (1 - g.t / 0.22) } });
        // 镜头在突破者正后方时，他会完全挡住坐地的防守人。只在两人投影重合时淡化前景。
        const victimId = !RP && G.foulStop?.charge && G.foulStop.offender === p.id ? G.foulStop.id : p.chargeVictim;
        const victim = victimId != null && G.players[victimId];
        let cover = 0;
        if (victim && victim.knock === 'fall' && it.y < dk(victim.x, victim.y)) {
          const a = proj(p.x, p.y, 0), d = proj(victim.x, victim.y, 0);
          // 前半拍先看撞人者收胸和找平衡，防守人坐地举手时再让出视线。
          cover = Math.max(0, Math.min(1, (victim.knockT - .15) / .18)) * Math.max(0, Math.min(1, (.78 - Math.abs(a.x - d.x) / a.s) / .45));
        }
        const la = cover > 0 ? 1 - .80 * cover : extra ? 1 - (near ? 1 : .8) * duel3.zoom :
          RP ? (RP.rc && replay.lowA ? replay.lowA[p.id] : 1) : intro3 && intro3.A ? intro3.A[p.id] : 1, dim = la != null && la < 0.98;
        if (dim) { ctx.save(); ctx.globalAlpha = la; }
        const r = drawPlayer(p, { obscuresCharge: cover > .1, rig: lightRigs?.[p.id], lighting: lightScene, loose: b.state === 'loose', flash: p.flash > 0, enemy: foeTeam != null && p.tm === foeTeam, ball: dim && la < 0.85 ? null : ball,
          carry: carry && p === hb ? b : null, interceptSnap, trail: RP ? null : { time: G.time, scene: G.players, view: G.mode } }); heads[p.id] = r.head;
        if (r.carried) ball = r.carried;
        if (dim) ctx.restore();
      }
    }
    drawOccludedBall(ball);
    drawTuneLabs(G);
    if (teamTags && !replay && !PH.tapeView?.open && !G.intro && G.phase === 'live' && G.vopt?.arrow !== false) {
      const me = G.players.find(p => p.ring && !p.off);
      if (me && me.tm !== G.off) groundArrow(me, PH.T3.matchup(me));
    }
    if (G.mode === 'train' && !RP && !PH.tapeView?.open) {
      const me = G.players[0], exit = PH.game.spinCue(me);
      if (exit?.choices) for (const side of exit.choices) groundArrow(me, side);
      else if (exit) groundArrow(me, exit);
    }
    // V3.9s 光标下方的名字（1V1 双方）：小号像素字、光标同色、深色描边；有体力条时放在体力条下面。
    // 画在球员之后（不被腿挡住）；永远在脚下
    let courtTags;
    if (teamTags) {
      const tagged = tightTip ? tip.pair : duel3?.zoom > .25 ? duel3.actors.map(a => a.p) : G.players;
      if (!intro3 || RP) courtTags = teamNameTags(tagged, H - 13, G, ball);
    }
    else { const tags = [];
      for (const p of G.players) {
        if (!(p.ring || curOn(p, G)) || p.off || !p.arch || RP || p.dummy) continue;
        const bar = staminaOn(p, G, RP);
        const q = nameFoot(p, false); let y = bar ? Math.min(H - 13 - (STB.h1 + STB.gap), Math.round(q.y) + 3) + STB.h1 + STB.gap : Math.round(q.y) + 3;
        // V4.0 名字一律在脚下（用户：名称都在脚下显示就好，不用担心遮挡），只夹在画面内，不再挪到头顶
        const nh = nameIcon(); if (y < 2) continue; y = Math.min(H - nh, y);
        for (const o of tags) if (Math.abs(o.y0 - y) < nh - 1 && Math.abs((o.x0 + o.x1) / 2 - q.x) < 40) y = o.y0 > y ? o.y0 - nh : o.y1 + 1;
        if (bar) playerStamina(p, y, q.x, G);
        tags.push(curName(ctx, p.arch, q.x, y, p.col.ringCol));
      } }
    // 粒子
    for (const q of F.parts) {
      const p = proj(q.x, q.y, q.z); if (p.d < 1) continue;
      if (drawInterceptSnap(q, p) || drawPokeSlash(q, p)) continue;
      const k = q.t / q.life; if (k > 0.75 && (((G.time * 30) | 0) & 1)) continue;
      ctx.fillStyle = q.col; const contact = q.interceptTeam != null, sz = contact ? particleSize(q, p.s) : q.s + (p.s > 26 ? 1 : 0), offset = contact ? sz / 2 : 0;
      ctx.fillRect(Math.round(p.x - offset), Math.round(p.y - offset), sz, sz);
    }
    // 冲击环（抢断 / 盖帽 / 进攻篮板）
    if (F.rings) for (const r of F.rings) {
      if (r.t < 0) continue;
      const u = r.t / r.T, c = proj(r.x, r.y, r.z); if (c.d < 1) continue;
      if (r.possession) { drawPossessionTouch(r, c, ball, heads); continue; }
      const rad = (0.25 + r.R * (1 - (1 - u) * (1 - u))) * c.s * 0.5, n = Math.max(16, Math.round(rad * 0.9)), sz = u < 0.6 ? 2 : 1;
      if (u > 0.7 && (((G.time * 30) | 0) & 1)) continue;
      ctx.fillStyle = r.col;
      for (let i = 0; i < n; i++) { const an = i / n * Math.PI * 2; ctx.fillRect(Math.round(c.x + Math.cos(an) * rad), Math.round(c.y + Math.sin(an) * rad * 0.62), sz, sz); }
    }
    if (G.mode === 't3' && !RP) possRing(G);
    if (!courtside) drawCombos(G);
    for (const p of G.players) if (heads[p.id]) { if (!courtside) drawMeter(p, heads[p.id]); p.headScreen = heads[p.id]; }
    const headCue = alley?.ring && alley.oopCue.manual && heads[alley.id] && alleyHead3(alley.oopCue, heads[alley.id], oopLead, scoreY, b, oopFocus);
    if (G.mode === 't3' && !RP && !G.intro && G.vopt?.arrow !== false) for (const p of G.players)
      if (p.ring && !p.off && heads[p.id] && !(p === alley && headCue)) ctlArrow(heads[p.id], G.time);
    if (G.mode === 't3' && !RP && !G.intro && PH.game.K.t3oCall > 0) {
      const ready = PH.T3?.pickAskFor(G);
      const local = G.players.find(p => p.ring && !p.off);
      const call = local && PH.T3?.teamAskFor?.(G, local.id);
      const move = call && ['pickComing', 'screenReady', 'roll', 'pop'].includes(call.kind) ? call : null;
      for (const p of G.players) {
        if (!heads[p.id] || p.off || p.hasBall || (p === alley && headCue) || pass3?.mates.includes(p)) continue;
        const open = ready?.from === p.id, action = open ? ready.kind : move?.from === p.id && move.kind;
        if (action || p.callT != null && G.time - p.callT >= 0 && G.time - p.callT < 0.9)
          callIcon(heads[p.id], p.ring && G.vopt?.arrow !== false, action, open);
      }
    }
    // 晃晕冒星 / 晃倒小鸟
    for (const p of G.players) if (heads[p.id] && p.stun > 0 && !p.knock && !p.pose.strip && (p.stunK === 'daze' || p.stunK === 'fall' || p.stunK === 'spin')) {   // 顶翻和被切球不冒星
      const hp = heads[p.id], r = Math.max(4, hp.s * 0.28), n = p.stunK === 'spin' ? 2 : 3;
      for (let i = 0; i < n; i++) {
        const an = G.time * 7 + i * Math.PI * 2 / n, sx = Math.round(hp.x + Math.cos(an) * r), sy = Math.round(hp.y - hp.s * 0.32 + Math.sin(an) * r * 0.35);
        ctx.fillStyle = i % 2 ? '#ffffff' : '#ffd24a'; ctx.fillRect(sx, sy - 2, 1, 5); ctx.fillRect(sx - 2, sy, 5, 1); ctx.fillRect(sx - 1, sy - 1, 3, 3);
      }
    }
    if (pass3) passIcons3(pass3, heads);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (G.mode === 't3' && !RP) possEdge(G);
    if (!RP && !courtside) drawScreenFx(G, { heads, ball: proj(b.x, b.y, b.z) });
    if (!courtside && F.flash > 0) { ctx.globalAlpha = Math.min(0.5, F.flash * 3.2); ctx.fillStyle = F.flashCol; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    if (!courtside && (rimSlow || (!RP && PH.game.winCueActive(G)) || F.slow > 0 && F.slowScale == null)) {
      ctx.fillStyle = '#05070f'; ctx.fillRect(0, 0, W, SLOW_BARS); ctx.fillRect(0, H - SLOW_BARS, W, SLOW_BARS);
    }
    if (RP) {
      ctx.fillStyle = '#05070f'; ctx.fillRect(0, H - 18, W, 18); ctx.fillRect(0, 0, W, 6);
    }
    if (fade) { const t = replay.returnT; ctx.globalAlpha = 1 - t * t * (3 - 2 * t); ctx.drawImage(rpcv, 0, 0); ctx.globalAlpha = 1; }
    if (duel3) heldOverlay(duel3, heads, scoreY);
    if (warmCam) Object.assign(cam, warmCam);
    if (!courtside && !replay) return courtTags;
  }

  PH.render = { displayRig, turnBlockSweep, init: init, setKitFx: (v) => { KIT_FX = v; }, resize: resize, get W() { return W; }, get H() { return H; }, render: render, camera1Intro: camera1Intro, replayCamera: replayCamera, particleSize: particleSize, drawInterceptSnap, latestInterceptSnap, courtShake, setTheme: setTheme, setScene: setScene, get scene() { return SCN ? SCN.id : 'arena'; }, proj: proj, passView3, cam: cam, CAMV: CAMV, CAM_DEF: CAM_DEF, setCam: setCam, camTuned: camTuned, setCamTuned: setCamTuned, resetCamTuned: resetCamTuned, HOOP: HOOP, BOARD_Y: BOARD_Y, BALL_R: BALL_R, curCol: curCol,
    // 5V5 全场模式复用的绘制图元（不影响 1V1）
    NAME: NAME, jabShadow: jabShadow, drawCombos: drawCombos, drawScreenFx: drawScreenFx, drawMeter: (pl, hp) => drawMeter(pl, hp), drawPlayer: drawPlayer, sprintTrail: sprintTrail, drawHead: drawHead, drawBall: drawBall, drawOccludedBall, drawPokeSlash, shadow: shadow, ellipse: ellipse, ring: ring, brush: brush, getCtx: () => ctx, drawNameTag: curName, BAYER: BAYER };
  const previewCache = new Map();
  PH.render.warmupCamera = warmupCamera;
  // 只修正本帧的演示镜头，不写入比赛 CAMV 或用户的镜头配置。
  PH.render.homeCamera = (height, dist, zoom) => {
    cam.y += CAMV.dist - dist;
    cam.F = 400 * zoom; cam.z = height;
    setPitch(dist + 2.4, 1 - height);
  };
  PH.render.actionCamera = actionCamera;
  PH.render.playerPreview = function (target, arch, side, refresh = false) {
    const key = arch.key + ':' + side + ':' + (PH.boundInk?.slot(arch.key)||'');
    if (refresh || !previewCache.has(key)) {
      const saved = { ctx, W, H, cam: { ...cam }, view: { ...CAMV } }, image = document.createElement('canvas');
      image.width = 360; image.height = 400;
      try {
        ctx = image.getContext('2d'); W = 360; H = 400;
        setCam({ height: 1.2, dist: 6, zoom: 1.25, push: 0 }); cam.x = 0; cam.y = -5.5; cam.oy = 10;
        const p = PH.game.t5.makePlayer(side, arch.key, 'human'); PH.game.dress(p); p.face = -Math.PI / 2; p.pose.lean = 0;
        drawPlayer(p, {});
        const pixels = ctx.getImageData(0, 0, W, H).data;
        let x0 = W, y0 = H, x1 = -1, y1 = -1;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (pixels[(y * W + x) * 4 + 3]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        const crop = document.createElement('canvas'); crop.width = Math.max(1, x1 - x0 + 5); crop.height = Math.max(1, y1 - y0 + 5);
        if (x1 >= x0) crop.getContext('2d').drawImage(image, x0 - 2, y0 - 2, crop.width, crop.height, 0, 0, crop.width, crop.height);
        crop.feet = y1; crop.tall = y1 - y0;
        previewCache.set(key, crop);
      } finally { ctx = saved.ctx; W = saved.W; H = saved.H; Object.assign(cam, saved.cam); Object.assign(CAMV, saved.view); }
    }
    const image = previewCache.get(key), c = target.getContext('2d'), s = Math.min(target.width / image.width, target.height / image.height);
    c.clearRect(0, 0, target.width, target.height); c.imageSmoothingEnabled = false;
    c.drawImage(image, (target.width - image.width * s) / 2, target.height - image.height * s, image.width * s, image.height * s);
  };
  // 选人界面的动态人物：同一套球员绘制，每帧按传入的姿势和朝向重画（不缓存）。
  // room：画布高度对应多少倍身高（留出举手的空间）；传 0 时所有球员用同一把尺子，能看出身高差
  let showCv = null;
  const showPl = new Map();
  // 半身框和选秀全身框只调演示姿态，保持自然臂长。展臂时手肘稍向前收，前臂转向镜头。
  PH.render.cardPose = function (move, elapsed, duration, full = false) {
    const pose = PH.game.showPose(move, elapsed, duration);
    if (!move) return pose;
    if (move === 'flex' || move === 'shimmy' || move === 'shrug') { pose.aLq *= 0.84; pose.aRq *= 0.84; }
    for (const side of ['L','R']) {
      const q = 'a' + side + 'q', f = 'a' + side + 'f';
      if (pose[q] > 0.2) {
        pose[q] = 0.2 + (pose[q] - 0.2) * (full ? 0.77 : move === 'shrug' ? 0.36 : 0.48);
        pose[f] -= 0.38 * (pose[q] - 0.2);
      }
    }
    if (move === 'wag') pose.aRp *= 0.92;
    return pose;
  };
  PH.render.playerShow = function (target, arch, side, pose, face, room, bust = false) {
    const key = arch.key + ':' + side + ':' + (PH.boundInk?.slot(arch.key)||'');
    if (!showCv) { showCv = document.createElement('canvas'); showCv.width = 360; showCv.height = 400; }
    if (!previewCache.has(key)) PH.render.playerPreview(showCv, arch, side);
    const still = previewCache.get(key), saved = { ctx, W, H, cam: { ...cam }, view: { ...CAMV } };
    const aspect = target.width / target.height;
    // 半身卡按站姿的身高、肩宽定一次景别，固定头顶留白。不能跟着手势拉远镜头。
    const ch = bust ? Math.max(still.tall * 0.765, still.tall * 0.68 / aspect, still.width * 1.38 / aspect) : room ? still.tall * room : 286;
    const bottom = bust ? still.feet - still.tall * 1.08 + ch : still.feet + 4;
    let p = showPl.get(key);
    if (!p) { p = PH.game.t5.makePlayer(side, arch.key, 'human'); PH.game.dress(p); showPl.set(key, p); }
    try {
      ctx = showCv.getContext('2d'); W = 360; H = 400; ctx.clearRect(0, 0, W, H);
      setCam({ height: 1.2, dist: 6, zoom: 1.25, push: 0 }); cam.x = 0; cam.y = -5.5; cam.oy = 10;
      Object.assign(p.pose, pose); p.face = -Math.PI / 2 + (face || 0);
      drawPlayer(p, {});
    } finally { ctx = saved.ctx; W = saved.W; H = saved.H; Object.assign(cam, saved.cam); Object.assign(CAMV, saved.view); }
    const c = target.getContext('2d'), cw = ch * aspect;
    c.clearRect(0, 0, target.width, target.height); c.imageSmoothingEnabled = false;
    c.drawImage(showCv, 180 - cw / 2, bottom - ch, cw, ch, 0, 0, target.width, target.height);
  };
})();
