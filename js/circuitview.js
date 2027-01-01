// PIXEL HOOPS - 街区之王：巡回赛球票、球探手记、街区球场与冠军档案。
(function () {
  const PH = window.PH;
  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => String(n + 1).padStart(2, '0');
  const mark = (i) => ['I', 'II', 'III', 'IV', 'V'][i];
  const colors = ['#74e7d0', '#88caff', '#ffac82', '#c6a7ff', '#ffdb76'];
  const PACK_INK = ['#7ce8d2', '#c5a6ff', '#ffbc79'];
  const palettes = [
    ['#305364', '#df9981', '#ffc78b', '#466371', '#2d4857', '#253b49', '#456967', '#406567', '#759e90'],
    ['#385785', '#eb9b79', '#ffd486', '#557897', '#364b75', '#253c58', '#4c6e8a', '#41627c', '#8fadc3'],
    ['#704973', '#ed8b71', '#ffe292', '#976579', '#57445d', '#3c354e', '#986b5f', '#785761', '#cd9a79'],
    ['#3b3d69', '#b07b9c', '#ffd6a2', '#6b6087', '#433d60', '#302e48', '#62577e', '#504968', '#a08ac3'],
    ['#293b60', '#b78567', '#ffe397', '#6b626e', '#434357', '#2d3345', '#72675e', '#555562', '#b5a078']
  ];
  let root, actions, index = 0, pack = -1, choice = null, confirmReset = false, archive = false, starting = false;
  const OFFER = 3;
  let outgoing = -1;
  let revealTimer = 0, signedTimer = 0;
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const data = () => PH.circuit;
  const rid = (k) => PH.game.ARCH[k];
  const result = (s, i) => s.records.find((r) => r.stage === i && r.win);
  const score = (r) => r && Array.isArray(r.score) ? r.score.map((n) => esc(n)).join(' : ') : '—';
  const average = (keys) => Math.round(keys.reduce((n, k) => n + rid(k).ovr, 0) / keys.length);
  const icon = (name) => {
    const paths = {
      ball: 'M4 1h6v1h2v2h1v2h1v4h-1v2h-2v1H9v1H5v-1H3v-2H2V9H1V5h1V3h2zm0 2v1h2v2h1V3zm5 0v3h2V4h-1V3zM3 7v1h3V7zm5 1v2h1v2h1v-1h1V9h1V8zm-4 2v1h1v1h2v-2z',
      crown: 'M1 4h2v2h2V5h1V3h1V1h2v2h1v2h1v1h2V4h2v7h-1v2H2v-2H1zm2 7v1h10v-1z',
      flag: 'M2 1h2v1h8v1h2v6h-2V8H4v6H2z',
      token: 'M5 0h6v2h3v3h2v6h-2v3h-3v2H5v-2H2v-3H0V5h2V2h3zm1 3v2H4v6h2v2h4v-2h2V5h-2V3zm1 3h2v4H7z',
      check: 'M1 7h2v2h2v2h2V9h2V7h2V5h2V3h2v4h-2v2h-2v2H9v2H7v2H5v-2H3v-2H1z'
    };
    return '<svg aria-hidden="true" viewBox="0 0 16 16" class="cc-icon" shape-rendering="crispEdges"><path fill="currentColor" fill-rule="evenodd" d="' + paths[name] + '"/></svg>';
  };

  // 试赛镜头出现前的原画封面：街景、院线和泛光灯逐站变化。
  function postcard(cv, n, court) {
    if (!cv) return;
    const c = cv.getContext('2d'), p = palettes[n], W = cv.width = 320, H = cv.height = 108;
    const rect = (x, y, w, h, color) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
    // 折线逐像素绘制，篮架、斜线和远景共用一个像素网格。
    const line = (x, y, ex, ey, col, dot = 0) => {
      x = Math.round(x); y = Math.round(y); ex = Math.round(ex); ey = Math.round(ey);
      let dx = Math.abs(ex - x), sx = x < ex ? 1 : -1, dy = -Math.abs(ey - y), sy = y < ey ? 1 : -1, err = dx + dy, i = 0;
      for (;;) { if (!dot || i % dot < 2) rect(x, y, 1, 1, col); if (x === ex && y === ey) break; const e = err * 2; if (e >= dy) { err += dy; x += sx; } if (e <= dx) { err += dx; y += sy; } i++; }
    };
    const poly = (pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y], j) => j ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fill(); };
    const mix = (a, b, t) => '#' + [1, 3, 5].map((at) => Math.round(parseInt(a.slice(at, at + 2), 16) * (1 - t) + parseInt(b.slice(at, at + 2), 16) * t).toString(16).padStart(2, '0')).join('');
    for (let y = 0; y < 72; y++) rect(0, y, W, 1, mix(p[0], p[1], Math.floor(y / 5) / 14));
    const sunX = [224, 238, 245, 216, 254][n];
    for (let y = -13; y <= 13; y++) { const x = Math.round(Math.sqrt(175 - y * y)); if (y < 4 || y % 3) rect(sunX - x, 22 + y, x * 2, 1, p[2]); }
    for (let i = 0; i < 12; i++) { const x = (28 + i * 79 + n * 17) % 309, y = (i * 17 + 4) % 37; rect(x, y, 2 + (i % 3), 1, mix(p[2], p[0], .55)); }
    // 远楼与亮窗；前景的街区轮廓由场馆决定。
    for (let layer = 0; layer < 2; layer++) {
      for (let j = -1; j < 24; j++) {
        const x = j * (layer ? 23 : 16) + (layer ? (n * 17) % 21 : 3), h = 7 + ((j + 24) * 11 + (j + 19) * (j + 19) * 5 + n * 13) % (layer ? 22 : 29), y = (layer ? 66 : 55) - h, w = (layer ? 20 : 14) - (j + 5) % 4;
        rect(x, y, w, 74 - y, p[3 + layer]); rect(x + 3, y - 2, w - 6, 2, p[3 + layer]);
        if (j % 4 === 1) { rect(x + 5, y - 8, 1, 7, p[3 + layer]); rect(x + 7, y - 5, 4, 5, p[3 + layer]); }
        if (layer) for (let y1 = y + 4; y1 < 60; y1 += 6) for (let x1 = x + 3; x1 < x + w - 2; x1 += 5) if ((x1 + y1 + j) % 4) rect(x1, y1, 2, 2, mix(p[3], p[2], (x1 + y1) % 7 / 13));
      }
    }
    if (court === 'loft' || court === 'gym') {
      rect(0, 0, W, 67, p[5]); rect(0, 10, W, 45, '#734d52');
      for (let j = 0; j < 9; j++) { const y = 10 + j * 5; rect(0, y, W, 1, '#61444c'); for (let x = j % 2 ? 7 : 0; x < W; x += 16) rect(x, y + 1, 1, 4, '#61444c'); }
      for (let j = 0; j < 9; j++) {
        const x = 5 + j * 37; rect(x, 17, 28, 23, p[5]); rect(x + 1, 18, 26, 21, p[1]);
        for (let i = 0; i < 3; i++) { rect(x + 2 + i * 9, 20, 7, 7, mix(p[1], p[2], .5)); rect(x + 2 + i * 9, 29, 7, 8, mix(p[1], p[2], .22)); }
        rect(x + 9, 18, 1, 21, p[5]); rect(x + 18, 18, 1, 21, p[5]); rect(x, 27, 28, 2, p[5]); rect(x - 1, 40, 30, 2, p[5]);
      }
      for (let x = -4; x < W; x += 51) { line(x, 0, x + 17, 11, p[3]); line(x + 17, 11, x + 34, 0, p[3]); }
      rect(0, 9, W, 2, p[5]); rect(0, 54, W, 12, '#67454c');
    } else if (court === 'park' || court === 'street') {
      for (const [x, y] of [[34, 49], [89, 58], [155, 57]]) { rect(x, y - 3, 3, 17, p[5]); rect(x - 8, y - 7, 19, 8, p[5]); rect(x - 5, y - 11, 14, 6, p[5]); rect(x - 2, y - 13, 8, 4, p[5]); }
    } else if (court === 'art') {
      rect(0, 39, 169, 24, '#415474'); rect(0, 38, 169, 1, '#afc5c6');
      const mural = ['#d8a190', '#93c7c5', '#c29eb6', '#e0c389'];
      for (let j = 0; j < 8; j++) {
        const x = j * 22 - 4, dy = (j % 3) * 2;
        poly([[x, 63], [x + 13, 44 + dy], [x + 20, 44 + dy], [x + 7, 63]], mural[j % 4]);
        rect(x + 13, 53 - dy, 7, 2, mural[(j + 1) % 4]);
      }
    } else if (court === 'rooftop') {
      const x = 131; poly([[x, 25], [x + 11, 20], [x + 21, 25]], p[5]); rect(x + 2, 25, 17, 13, p[5]);
      rect(x + 4, 27, 3, 9, p[3]); line(x + 4, 38, x + 2, 49, p[5]); line(x + 16, 38, x + 19, 49, p[5]);
      rect(8, 58, 83, 7, p[5]); rect(14, 52, 22, 7, p[3]); rect(42, 54, 17, 5, p[3]); rect(75, 47, 2, 13, p[5]);
    } else if (court === 'arena') {
      rect(0, 0, W, 67, '#22283d');
      for (let x = -5; x < W; x += 30) { line(x, 2, x + 15, 11, '#5e5964'); line(x + 15, 11, x + 30, 2, '#5e5964'); rect(x + 8, 10, 9, 1, '#d2b59b'); }
      rect(0, 12, W, 2, '#504955'); rect(0, 41, W, 3, '#b79c7c');
      for (let j = 0; j < 8; j++) { rect(0, 30 + j * 5, W, 4, p[5]); for (let x = 1 + j % 4; x < W; x += 5) rect(x, 29 + j * 5, 2, 2, (x + j) % 5 ? p[3] : p[2]); }
      rect(140, 0, 2, 14, p[5]); rect(169, 0, 2, 14, p[5]); rect(134, 14, 44, 17, p[5]); rect(135, 15, 42, 15, '#d1b47f'); rect(136, 16, 40, 13, '#182433');
      for (const x of [143, 159]) { rect(x, 19, 7, 7, p[2]); rect(x + 2, 20, 3, 5, '#182433'); } rect(154, 20, 1, 1, p[2]); rect(154, 24, 1, 1, p[2]);
      for (const x of [71, 90, 205, 224]) { rect(x, 13, 11, 13, '#88534e'); rect(x + 2, 13, 1, 10, p[2]); }
    }
    rect(0, 66, W, H - 66, p[6]);
    if (court !== 'loft' && court !== 'arena' && court !== 'gym') {
      for (let x = -20; x < W; x += 10) { line(x, 65, x + 11, 54, p[5], 3); line(x + 10, 65, x - 1, 54, p[5], 3); }
      rect(0, 53, W, 1, p[5]); for (let x = 1; x < W; x += 30) rect(x, 51, 1, 15, p[5]);
    }
    rect(0, 65, W, 2, p[5]);
    const base = p[8];
    poly([[79, 108], [154, 71], [302, 71], [319, 87], [319, 108]], p[7]);
    line(76, 108, 153, 70, base); line(153, 70, 304, 70, base); line(304, 70, 319, 86, base);
    poly([[223, 71], [257, 71], [273, 84], [209, 84]], mix(p[7], base, .27));
    [[223, 71, 208, 84], [208, 84, 273, 84], [273, 84, 257, 71], [145, 77, 158, 88], [158, 88, 182, 96], [182, 96, 215, 101], [215, 101, 253, 101], [253, 101, 287, 96], [287, 96, 307, 88], [307, 88, 313, 80]].forEach((a) => line(...a, base));
    [[208, 84, 217, 90], [217, 90, 240, 92], [240, 92, 261, 90], [261, 90, 273, 84]].forEach((a) => line(...a, base));
    const light = (x, y, flip) => {
      rect(x, y + 1, 2, 69 - y, p[5]); rect(x + 1, y + 1, 1, 68 - y, p[3]); const ex = x + flip * 6;
      line(x, y + 4, ex, y, p[5]); rect(ex - 5, y - 2, 13, 3, p[5]); for (let j = 0; j < 3; j++) rect(ex - 4 + j * 4, y, 3, 2, p[2]);
      if (n >= 3) poly([[ex - 4, y + 3], [ex + 5, y + 3], [ex + 34, 67], [ex - 32, 67]], '#ffdfa610');
    };
    light(52, 31, 1); light(292, 18, -1);
    // 近端透明篮板和橙色篮筐，所有海报都能一眼识别为半场。
    rect(243, 38, 3, 33, p[5]); rect(244, 40, 1, 28, p[3]); rect(237, 69, 12, 3, p[5]);
    line(244, 48, 236, 42, p[5]); rect(225, 29, 23, 15, p[5]); rect(226, 30, 21, 12, mix(p[3], p[2], .62)); rect(227, 31, 19, 10, mix(p[0], p[3], .7));
    rect(233, 35, 8, 6, p[2]); rect(234, 36, 6, 4, p[3]); rect(231, 40, 11, 2, '#ff976c'); rect(232, 42, 1, 3, p[2]); rect(240, 42, 1, 3, p[2]); rect(233, 45, 7, 1, p[2]);
    for (let j = 0; j < 60; j++) { const x = (j * 77 + n * 31) % W, y = 74 + (j * 23) % 34; if (x < 128) rect(x, y, j % 3 + 1, 1, mix(p[6], p[5], .23)); }
  }

  function players(keys, away, control = null) {
    return keys.map((k, i) => { const a = rid(k);
      const selected = i === control, tag = control === null ? 'span' : 'button';
      const attrs = control === null ? '' : ' type="button" data-cc-player="' + i + '" aria-pressed="' + selected + '" aria-label="' + esc(a.full) + ' · 设为主控"';
      return '<' + tag + attrs + ' class="cc-player"><canvas data-face="' + esc(k) + '" data-side="' + (away ? 1 : 0) + '" width="32" height="32" aria-hidden="true"></canvas><span><b>' +
        esc(a.full) + '</b><small>' + (selected ? '<em>主控</em> · ' : '') + esc(a.pos) + '</small></span></' + tag + '>';
    }).join('');
  }
  function route(s) {
    return '<nav class="cc-route" aria-label="五站赛程">' + data().stages.map((stage, i) => {
      const state = i < s.stage ? 'clear' : i === s.stage ? 'now' : 'wait', label = state === 'clear' ? '已拿下' : state === 'now' ? s.lives ? '当前站' : '止步' : '待挑战';
      return '<button type="button" class="cc-stop" data-stop="' + i + '" data-state="' + state + '" data-picked="' + (!archive && index === i) + '" data-testid="circuit-stop-' + (i + 1) + '" aria-label="第' + (i + 1) + '站 ' + esc(stage.name) + '，' + label + '" aria-pressed="' + (!archive && index === i) + '"' + (state === 'now' ? ' aria-current="step"' : '') + ' style="--stop:' + colors[i] + '"><span class="cc-node">' + (state === 'clear' ? icon('check') : i === 4 ? icon('crown') : num(i)) + '</span><span class="cc-stop-name">' + esc(stage.name) + '</span><small>' + label + '</small></button>';
    }).join('') + '</nav>';
  }
  // 未签满时空位由试阵球员补齐；签下的队员与实际对手都会进入六人试赛。
  function warmup(s, n) {
    const C = data(), st = C.stages[n], { home, away } = C.warmup(s, n);
    return '<div class="cc-postcard"><canvas class="cc-art" aria-hidden="true"></canvas><canvas class="cs-live" data-cs-live data-cs-format="3v3" data-cs-brain="' + Number(actions.brain()) + '" data-cs-diff="' + st.diff + '" aria-hidden="true" data-cs-court="' + esc(st.court) + '" data-cs-home="' + esc(home.join(',')) + '" data-cs-away="' + esc(away.join(',')) + '"></canvas><div class="cc-print"><i aria-hidden="true"></i>3V3 ' + (C.complete(s) ? '试赛' : '试阵') + ' <span data-trial-score></span></div><span class="cc-camera" aria-hidden="true">COURT ' + num(n) + ' / 05</span></div>';
  }
  // 半场战术简图：圈是队友、叉是对手，实线为跑位、虚线为传球。
  function chalkboard(n) {
    const plays = [
      { title:'拉开禁区', own:[[198,63],[40,32],[119,47]], opp:[[182,54],[126,30],[76,55]], pass:'M190 60Q119 74 49 35', run:['M127 48Q146 48 160 51'] },
      { title:'封住两角', own:[[59,31],[191,31],[125,65]], opp:[[32,25],[218,25],[125,81]], run:['M52 31L39 27','M198 31L211 27'] },
      { title:'挡拆外弹', own:[[64,72],[77,57],[194,33]], opp:[[76,72],[120,32],[159,49]], pass:'M60 65L41 40', run:['M70 53Q49 53 38 37'] },
      { title:'切入篮下', own:[[183,71],[75,62],[36,31]], opp:[[172,63],[128,43],[51,41]], pass:'M175 65L125 31', run:['M81 58Q100 48 116 27'] },
      { title:'弱侧接应', own:[[179,75],[160,59],[40,30]], opp:[[171,60],[138,46],[125,27]], pass:'M164 61Q104 71 47 34', run:['M174 70Q166 68 163 64'] }
    ];
    const p = plays[n];
    const own = p.own.map(([x,y]) => '<circle cx="' + x + '" cy="' + y + '" r="4"/>').join('');
    const opp = p.opp.map(([x,y]) => '<path d="M' + (x-3) + ' ' + (y-3) + 'l6 6m0 -6l-6 6"/>').join('');
    const arrow = (d, pass) => '<path class="cc-course' + (pass ? ' cc-pass' : '') + '" d="' + d + '" marker-end="url(#cc-arrow)"/>';
    return '<div class="cc-play-space"><figure class="cc-play"><figcaption><small>战术板</small><b>' + p.title + '</b><span>○ 我方　× 对手</span></figcaption>' +
      '<svg aria-hidden="true" viewBox="0 0 250 112" fill="none"><defs><marker id="cc-arrow" viewBox="0 0 7 7" refX="5.6" refY="3.5" markerWidth="4" markerHeight="4" orient="auto"><path fill="#ffdb92" d="m0 0 7 3.5L0 7l1-3.5z"/></marker></defs>' +
      '<g class="cc-floor"><rect x="6" y="4" width="238" height="104"/><path d="M30 4v24c6 76 184 76 190 0V4 M104 4v46h42V4 M104 50a21 18 0 0 0 42 0 M112 108a13 11 0 0 1 26 0 M117 12h16"/><circle cx="125" cy="17" r="4"/></g>' +
      p.run.map((r) => arrow(r, false)).join('') + (p.pass ? arrow(p.pass, true) : '') + '<g class="cc-cutters">' + own + '</g><g class="cc-stoppers">' + opp + '</g></svg></figure></div>';
  }
  function lastLine(s) {
    if (!s.last) return '';
    const r = s.last, st = data().stages[r.stage];
    return '<div class="cc-last" role="status"><b>' + (r.win ? '上站告捷' : '上场失利') + '</b><span>' + esc(st.team) + '</span><strong>' + score(r) + '</strong><span>' + (r.win ? '胜场已记入' : !s.lives ? '三条命已用完，本届结束' : s.offer ? '可补强一人，再战本站' : '阵容已确认，可再战本站') + '</span></div>';
  }
  function header(s) {
    const drafting = !data().complete(s);
    const pips = drafting ? s.picks.map((k, i) => '<i style="--stop:' + colors[0] + '" class="' + (k ? 'won' : i === data().nextSeat(s) ? 'at' : '') + '"></i>') :
      colors.map((c, i) => '<i style="--stop:' + c + '" class="' + (i < s.stage ? 'won' : i === s.stage ? 'at' : '') + '"></i>');
    return '<header class="cc-mast"><div class="cc-toolbar"><button type="button" data-cc-back aria-label="返回本地开打">← 本地开打</button><span>PIXEL HOOPS <i>/</i> STREET CIRCUIT</span></div><div class="cc-head"><div class="cc-identity"><small>3V3 <i>/</i> HALFCOURT TOUR</small><h1>街区之王</h1></div><p class="cc-promise">' +
      (drafting ? '三条命闯五站，输球扣一条命。<span>还有命就能三选一换人，原站再战。</span>' : !s.lives ? '本届结束 · 止步第 ' + (s.stage + 1) + ' 站<span>重新组队，带着三条命再出发。</span>' : s.stage === 5 ? '拿下五站，成为街区之王！' : '赢球晋级，输球扣一条命。<span>还有命就能三选一换人，原站再战。</span>') +
      '</p><div class="cc-lives">剩余 ' + s.lives + ' 条命 ' + PH.managerView.lives(s.lives) + '</div><div class="cc-count"><span>' + (drafting ? '组阵进度 <b>' + s.picks.filter(Boolean).length + ' / 3' : '巡回进度 <b>' + s.stage + ' / 5') +
      '</b></span><span class="cc-pips" aria-hidden="true" style="--cc-steps:' + pips.length + '">' + pips.join('') + '</span></div></div></header>';
  }
  function matchRules() {
    const r = data().rules;
    return '<div class="cc-rules"><span><b>' + r.target + '</b> 分制</span><span>领先 ' + r.lead + ' 分胜</span></div>';
  }
  function station(s) {
    const st = data().scout(s, index), now = s.stage === index, done = index < s.stage, r = result(s, index);
    const state = now ? s.lives ? '当前挑战' : '本届结束' : done ? '已征服' : '赛前探路';
    const go = now ? !s.lives ? '开启新一届' : s.offer ? '三选一补强' : (s.losses[index] ? '再战第 ' : '挑战第 ') + (index + 1) + ' 站' : s.stage === 5 ? '回到冠军档案' : '回到当前站';
    return '<div class="cc-grid"><section class="cc-map-col" aria-label="球场与赛程">' + warmup(s, index) +
      '<div class="cc-field-caption"><div class="cc-court-text"><small>' + state + ' <i>/</i> 第 ' + (index + 1) + ' 站</small><h2>' + esc(st.name) + '</h2></div>' +
      matchRules() + '</div>' + route(s) + '</section>' +
      '<section class="cc-report" aria-label="对手情报"><small class="cc-kicker"><i></i> SCOUT REPORT <span>/</span> 对手情报</small><div class="cc-opp-head"><h2>' + esc(st.team) + '</h2><span class="cc-seal" aria-hidden="true">' + mark(index) + '</span></div><div class="cc-rivals">' + players(st.rivals, true) + '</div>' +
      '<dl class="cc-notes"><div><dt>威胁</dt><dd>' + esc(st.style) + '</dd></div><div><dt>破解</dt><dd>' + esc(st.tip) + '</dd></div></dl>' + chalkboard(index) +
      '<button class="' + (now ? 'primary ' : '') + 'cc-go" data-cc-main data-testid="circuit-go" data-action="' + (now ? !s.lives ? 'restart' : s.offer ? 'offer' : 'play' : 'current') + '"><span>' + go + '</span><span aria-hidden="true">→</span></button>' +
      (!now ? '<small class="cc-availability">' + (done ? '本站战绩 ' + score(r) : '拿下前一站后开放') + '</small>' : '') + '</section></div>';
  }
  function crewPanel(s) {
    const t = data().team(s), mode = s.lives && s.stage < data().stages.length ? actions.control3() : null;
    const control = mode === 'role' ? actions.circuitSlot() : null;
    const toggle = mode ? '<div class="t3-control-switch" role="group" aria-label="操作模式">' +
      '<button type="button" data-control3="role" aria-pressed="' + (mode === 'role') + '" title="固定控制一名球员">单人</button>' +
      '<button type="button" data-control3="team" aria-pressed="' + (mode === 'team') + '" title="控制己方全队">全队</button></div>' : '';
    return '<section class="cc-crew" aria-label="我的阵容"><div class="cc-crew-title"><small class="cc-kicker"><i></i> YOUR THREE <span>/</span> 我的阵容</small><h3>' + esc(t.name) +
      '</h3></div><div class="cc-own-players"' + (control === null ? '' : ' role="group" aria-label="选择主控球员"') + '>' + players(t.players, false, control) +
      '</div><div class="cc-crew-controls">' + (mode ? actions.brainSwitch() : '') + toggle + '<span class="cc-lock-label">平均总评 <b>' + average(t.players) + '</b></span></div>' +
      '<details class="cc-totals"><summary data-testid="circuit-team-totals">球队总览</summary>' +
      '<div class="bx-wrap" role="region" aria-label="球队总览表"><table class="bx"></table></div></details></section>';
  }
  function draftCard(k, i, role, reveal) {
    const a = rid(k), selected = k === choice;
    const stats = role.stats.map(([f, label]) => {
      // 传球用局内 3V3 的准度，其余用选人页的基础能力。
      const v = f === 'pac' ? Math.round(PH.game.t5.passTend({ arch: a }).accuracy * 100) : Number.isFinite(a[f]) ? Math.round(a[f] * 99) : null;
      return '<span class="' + (v == null ? '' : PH.vcl(v)) + '"><small>' + label + '</small><strong>' + (v ?? '—') + '</strong></span>';
    }).join('');
    const lock = reveal ? ' disabled' : '';
    return '<div class="cc-draft-cell ' + PH.vcl(a.ovr) + '"><div class="cc-draft-card"><button type="button" class="cc-card-select" data-draft-card="' + esc(k) + '" data-testid="circuit-card-' + (i + 1) + '" aria-pressed="' + selected + '"' +
      lock + (i === 0 && !choice && !reveal ? ' data-cc-main' : '') + '><span class="cc-card-top"><span class="' + PH.vcl(a.ovr) + '"><b>' + a.ovr + '</b> OVR</span><small>' + esc(a.pos) + '</small></span>' +
      '<span class="cc-card-art"><i aria-hidden="true">' + esc(a.num ?? '') + '</i><canvas data-draft-face="' + esc(k) + '" width="180" height="208" aria-hidden="true"></canvas></span>' +
      '<span class="cc-card-info"><b title="' + esc(a.full) + '">' + esc(a.full) + '</b><span class="cc-card-stats">' + stats + '</span></span></button>' +
      '<button type="button" class="cc-card-detail" data-draft-detail="' + esc(k) + '" aria-label="查看' + esc(a.full) + '详情" aria-haspopup="dialog"' + lock + '>详情 <span aria-hidden="true">↗</span></button></div>' +
      (reveal ? '<div class="cc-card-back" aria-hidden="true"><span>STREET DRAFT</span>' + icon('ball') + '<b>' + num(i) + '</b></div>' : '') + '</div>';
  }
  function draftWallet(s) {
    return '<span class="cc-wallet" data-testid="circuit-wallet">' + icon('token') + '<span>街区代币</span><b>' + data().coins(s) + '</b></span>';
  }
  function signLabel(s) {
    return '签下 ' + rid(choice).name + (s.picks.filter(Boolean).length + 1 === data().roles.length ? ' · 完成组队' : ' · 下一席') + ' →';
  }
  function packReveal(role) {
    const print = '<span>STREET CIRCUIT</span><b>' + role.name + '</b>' + icon('ball') + '<small>街区选秀 / ' + num(pack) + '</small>';
    return '<div class="cc-pack-scene" aria-hidden="true"><div class="cc-pack-floor"></div><div class="cc-packet">' +
      '<div class="cc-packet-half cc-packet-top">' + print + '</div><div class="cc-packet-half cc-packet-bottom">' + print + '</div>' +
      '<div class="cc-packet-coin">' + icon('token') + '</div><div class="cc-packet-rip"></div>' +
      '<i style="--px:-115px;--py:-65px"></i><i style="--px:-63px;--py:78px"></i><i style="--px:-24px;--py:-94px"></i>' +
      '<i style="--px:45px;--py:-81px"></i><i style="--px:90px;--py:62px"></i><i style="--px:129px;--py:-38px"></i>' +
      '</div></div>';
  }
  function offerDialog(s) {
    if (pack !== OFFER || !s.offer) return '';
    const seats = s.picks.map((k,i) => {
      const a = rid(k);
      return `<button type="button" data-cc-out="${i}" aria-pressed="false" title="${esc(a.full)} · ${esc(a.pos)}">${esc(a.name)} <b>${a.ovr}</b></button>`;
    }).join('');
    return `<dialog id="cc-draft-dialog" class="cc-draft-dialog cc-recruit" style="--cc-pack-ink:#ffcf70" aria-labelledby="cc-pick-title">
      <div class="cc-pack-head">
        <div><small>第 ${s.stage+1} 站　/　${esc(data().stages[s.stage].name)} · ${score(s.last)}</small><h2 id="cc-pick-title">失利补强 · 三选一</h2></div>
        <div class="cc-lives">剩余 ${s.lives} 条命 ${PH.managerView.lives(s.lives)}</div>
        <button type="button" data-cc-keep>保留原阵容</button><button type="button" data-draft-close>稍后继续</button>
      </div>
      <div class="cc-pack-stage"><div class="cc-card-row">${s.offer.map((k,i)=>draftCard(k,i,data().roles[i],false)).join('')}</div></div>
      <div class="cc-pack-foot">
        <div class="cc-sub-out" role="group" aria-label="换下谁"><strong>换下</strong>${seats}</div>
        <button type="button" data-draft-compare aria-haspopup="dialog">球星对比</button>
        <button type="button" class="primary" data-draft-sign data-testid="circuit-sign" disabled>先选一张卡</button>
      </div></dialog>`;
  }
  function updateOffer(dialog, pad) {
    const sign = dialog.querySelector('[data-draft-sign]');
    dialog.querySelectorAll('[data-cc-out]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.ccOut === outgoing)));
    sign.disabled = !choice || outgoing < 0;
    sign.textContent = !choice ? '先选一张卡' : outgoing < 0 ? '请选择换下谁' : '确认换人';
    const next = dialog.querySelector(!choice ? '[data-draft-card]' : outgoing < 0 ? '[data-cc-out]' : '[data-draft-sign]');
    dialog.querySelector('[data-cc-main]')?.removeAttribute('data-cc-main');
    next.setAttribute('data-cc-main','');
    if (pad) { dialog.querySelector('.pf')?.classList.remove('pf'); next.classList.add('pf'); next.focus(); }
  }
  function pickDialog(s, reveal) {
    if (pack < 0 || !s.packs[pack] || s.picks[pack]) return '';
    const role = data().roles[pack], next = s.picks.findIndex((k, i) => i > pack && !k);
    const seats = data().roles.map((r, i) =>
      `<li${i === pack ? ' aria-current="step"' : ''}>${s.picks[i] ? icon('check') : num(i)} ${s.picks[i] ? esc(rid(s.picks[i]).name) : r.name}</li>`).join('');
    return `<dialog id="cc-draft-dialog" class="cc-draft-dialog" style="--cc-pack-ink:${PACK_INK[pack]}" ${reveal ? 'data-draft-reveal' : ''} aria-labelledby="cc-pick-title" aria-describedby="cc-pick-help">
      <div class="cc-pack-head"><div><small>街区之王　/　第 ${pack + 1} 席，共 3 席</small><h2 id="cc-pick-title">${role.name} · 三选一</h2></div>
        <ol class="cc-pack-seats" aria-label="已选阵容">${seats}</ol>
        ${draftWallet(s)}
        <button type="button" data-draft-close ${reveal ? 'data-draft-skip data-cc-main>跳过动画' : '>稍后继续'}</button>
      </div>
      <div class="cc-pack-stage"><div class="cc-card-row" ${reveal ? 'inert' : ''}>
        ${s.packs[pack].map((k,i) => draftCard(k,i,role,reveal)).join('')}</div>${reveal ? packReveal(role) : ''}</div>
      <div class="cc-pack-foot"><div id="cc-pick-help"><strong>${role.note}</strong>
        <span>${next < 0 ? '签下后进入首站' : '下一席 · ' + data().roles[next].name + (s.packs[next] ? '' : '　消耗 1 枚代币')}</span></div>
        <button type="button" data-draft-compare aria-haspopup="dialog" ${reveal ? 'disabled' : ''}>球星对比</button>
        <button type="button" class="primary" data-draft-sign data-testid="circuit-sign" disabled>先选一张卡</button>
      </div></dialog>`;
  }
  function draft(s, reveal) {
    const C = data(), current = C.level(s), level = C.strength, first = C.nextSeat(s), st = C.scout(s, 0);
    const roles = C.roles.map((r, i) => {
      const k = s.picks[i], a = k && rid(k);
      return '<li class="cc-draft-slot" data-state="' + (k ? 'signed' : i === first ? 'next' : 'waiting') + '"' + (i === first ? ' aria-current="step"' : '') +
        '><span class="cc-slot-index">' + num(i) + '</span><span class="cc-slot-info"><small>' + r.name + '</small><b>' + (k ? esc(a.full) : s.packs[i] ? '已开包' : '待选') + '</b></span>' +
        (k ? '<canvas data-face="' + esc(k) + '" data-side="0" width="32" height="32" aria-hidden="true"></canvas><span class="cc-slot-status">' + icon('check') + '<b>' + a.ovr + '</b></span>' :
          '') + '</li>';
    }).join('');
    return '<div class="cc-draft-grid"><section class="cc-draft-desk" aria-label="初始阵容选秀"><div class="cc-draft-head"><div><small class="cc-kicker"><i></i> DRAFT ROOM <span>/</span> 赛前招募</small><h2>三席选秀</h2></div>' +
      draftWallet(s) + '</div><ol class="cc-draft-slots" aria-label="三个首发位置">' + roles + '</ol>' +
      '<div class="cc-draft-intro"><p>每席三选一，每包用 1 枚街区代币。签下一人后自动进入下一席。</p><div class="cc-role-guide">' +
      C.roles.map((r) => '<span><b>' + r.name + '</b><small>' + r.note + '</small></span>').join('') + '</div></div>' +
      '<div class="cc-draft-level"><label' + (s.level == null ? ' for="cc-ovr"' : '') + '>本届球员水平 <output id="cc-ovr-out">' + current + ' OVR</output></label>' +
      (s.level == null ? '<input id="cc-ovr" type="range" min="' + level.min + '" max="' + level.max + '" step="1" value="' + current + '" aria-describedby="cc-ovr-help" data-draft-level>' : '') +
      '<small id="cc-ovr-help">' + (s.level == null ? '影响卡池和五站对手。翻开第一包后锁定。' : '已锁定 · ' + (s.persistent ? '卡包与进度保存在本机。' : '卡包与进度仅在此页面保留。')) + '</small></div>' +
      '<button type="button" class="cc-draft-open primary" data-draft-open data-cc-main data-testid="circuit-draft-open">' +
      (s.level == null ? '开始选秀' : '继续选秀 · ' + C.roles[first].name) + '<span aria-hidden="true">→</span></button></section>' +
      '<section class="cc-map-col cc-draft-preview" aria-label="首站试赛预览">' + warmup(s, 0) + '<div class="cc-field-caption"><div class="cc-court-text"><small>首站 / ' + esc(st.team) +
      ' · ' + average(st.rivals) + ' OVR</small><h2>' + esc(st.name) + '</h2></div>' + matchRules() + '</div><div class="cc-rivals">' + players(st.rivals, true) + '</div></section></div>' + pickDialog(s, reveal);
  }
  function trophy(s) {
    const team = data().team(s), misses = s.losses.reduce((a, b) => a + b, 0);
    return '<section class="cc-grid cc-trophy"><div class="cc-map-col">' + warmup(s, 4) + '<div class="cc-field-caption"><div class="cc-court-text"><small>CHAMPIONS / 冠军档案</small><h2>五站称王</h2></div><p class="cc-trophy-team">' + icon('crown') + '<span>' + esc(team.name) + '</span></p></div>' + route(s) + '</div>' +
      '<section class="cc-report cc-archive" aria-label="本届战绩"><small class="cc-kicker"><i></i> TOUR RECORD <span>/</span> 本届战绩</small><div class="cc-opp-head"><h2>冠军成绩册</h2><span class="cc-seal" aria-hidden="true">V</span></div><div class="cc-trophy-stats"><span>征服球场 <b>5 / 5</b></span><span>本届战绩 <b>5 胜 ' + misses + ' 负</b></span></div>' +
      '<ol class="cc-records">' + data().stages.map((st, i) => '<li><small>' + num(i) + '</small><b>' + esc(st.team) + '</b><strong>' + score(result(s, i)) + '</strong></li>').join('') + '</ol></section></section>';
  }
  function resetLine(s) {
    const best = s.best ? '<span class="cc-best">历届 <b>' + s.titles + ' 冠</b> · 最佳夺冠 <b>5 胜 ' + s.best.losses + ' 负</b></span>' : '';
    const saved = s.persistent === false ? '仅在本次打开保留' : '已在本机保存';
    if (!data().complete(s)) return best || s.persistent === false ? '<div class="cc-reset">' + best + (s.persistent === false ? '<span>选秀进度' + saved + '</span>' : '') + '</div>' : '';
    return confirmReset ? '<div class="cc-reset-confirm" role="group" aria-label="确认重开巡回赛"><span>重新出发会清除本届阵容和战绩，并发放 3 枚新代币。</span><button data-reset-cancel>保留本届</button><button data-reset-yes data-testid="circuit-reset-yes">确认重开</button></div>' :
      '<div class="cc-reset">' + best + '<span>' + (s.stage === 5 ? '本届冠军档案' : '赛程进度') + saved + '</span><button data-reset' + (archive ? ' data-cc-main' : '') + ' data-testid="circuit-reset">' + (s.stage === 5 || !s.lives ? '开启新一届' : '重新组队开赛') + ' ↗</button></div>';
  }
  function finishReveal(dialog) {
    if (!dialog?.open || !dialog.hasAttribute('data-draft-reveal')) return false;
    clearTimeout(revealTimer);
    const skip = dialog.querySelector('[data-draft-skip]'), pad = skip.classList.contains('pf'), row = dialog.querySelector('.cc-card-row');
    skip.classList.remove('pf'); skip.removeAttribute('data-draft-skip'); skip.removeAttribute('data-cc-main'); skip.textContent = '稍后继续';
    dialog.querySelector('[data-draft-compare]').disabled = false;
    dialog.removeAttribute('data-draft-reveal'); row.inert = false;
    PH.draftFigures.mount(row); // 跳过动画时补齐还没翻到正面的卡。
    dialog.querySelectorAll('.cc-pack-scene,.cc-card-back').forEach(el => el.remove());
    row.querySelectorAll('button').forEach(b => { b.disabled = false; });
    const first = row.querySelector('[data-draft-card]');
    first.setAttribute('data-cc-main', '');
    first.focus({ preventScroll: true });
    if (pad) first.classList.add('pf');
    return true;
  }
  function render(focus, fromPad, reveal = false) {
    const s = data().get(), drafting = !data().complete(s), n = drafting ? 0 : archive ? 4 : index;
    const totalsOpen = !!root.querySelector('.cc-totals[open]');
    clearTimeout(revealTimer);
    clearTimeout(signedTimer);
    PH.draftFigures.stop(root);
    root.querySelector('dialog[open]')?.close();
    root.style.setProperty('--cc-accent', colors[n]);
    root.dataset.phase = drafting ? 'draft' : 'tour';
    root.innerHTML = header(s) + (drafting ? draft(s, reveal) : (archive ? trophy(s) : station(s)) + crewPanel(s) + (archive ? '' : lastLine(s))) + resetLine(s) + offerDialog(s);
    postcard(root.querySelector('.cc-art'), n, data().stages[n].court);
    root.querySelectorAll('[data-face]').forEach((cv) => window.__portrait(cv, cv.dataset.face, Number(cv.dataset.side)));
    const totals = root.querySelector('.cc-totals');
    if (totals) {
      totals.open = totalsOpen;
      PH.BXH.renderCircuitTotals(totals.querySelector('table'), s);
    }
    const dialog = root.querySelector('.cc-draft-dialog');
    if (dialog) {
      dialog.showModal();
      if (!reveal) PH.draftFigures.mount(dialog);
      focus = reveal ? '[data-draft-skip]' : '[data-draft-card]';
      // 最后一张翻正后解锁；系统关闭 CSS 动画或后台漏事件时也能退出。
      if (reveal) revealTimer = setTimeout(() => finishReveal(dialog), 2500);
      PH.input.clearSys();
    }
    const b = focus && (dialog || root).querySelector(focus);
    if (b) {
      b.focus({ preventScroll: !confirmReset });
      if (fromPad) { b.classList.add('pf'); b.scrollIntoView({ block: 'nearest' }); }
    }
  }
  function advanceDraft(fromPad) {
    const C = data(), s = C.get(), i = C.nextSeat(s);
    pack = i >= 0 && C.openPack(i) ? i : -1;
    choice = null;
    const reveal = pack >= 0 && !s.packs[pack] && !reduced();
    render('[data-cc-main]', fromPad, reveal);
    if (pack < 0) root.querySelector('.cc-crew-controls .t3-brain')?.scrollIntoView({ block: 'nearest' });
  }
  // 先保存签约，再播入队动画。直到动画结束或手动跳过才打开下一包。
  function announcePick(dialog, pad) {
    const a = rid(choice), s = data().get(), next = data().nextSeat(s);
    PH.draftFigures.stop(dialog);
    dialog.setAttribute('data-signed', '');
    for (const b of dialog.querySelectorAll('button')) b.disabled = true;
    for (const el of dialog.children) el.inert = true;
    const sparks = Array.from({ length: 32 }, (_,i) =>
      `<i style="--angle:${i * 11.25}deg;--reach:${25 + (i * 7 % 25)}vmin;--delay:${i % 5 * 30}ms"></i>`).join('');
    dialog.insertAdjacentHTML('beforeend', `<section class="cc-signed ${PH.vcl(a.ovr)}">
      <div class="cc-burst" aria-hidden="true">${sparks}</div>
      <div class="cc-sign-art"><canvas width="270" height="312" aria-hidden="true"></canvas></div>
      <div class="cc-sign-name" role="status"><small>${pack === OFFER ? '补强签约' : data().roles[pack].name}　/　${a.ovr} OVR</small>
        <h2>${esc(a.full)}</h2><strong>${icon('check')} 正式入队</strong>
        <p>${pack === OFFER ? '换下' + esc(rid(s.swaps.at(-1).from).name) + '，再战第 ' + (s.stage+1) + ' 站' : next < 0 ? '三人集结完毕，准备迎战首站' : '下一席　/　' + data().roles[next].name}</p></div>
      <button type="button" data-signed-next data-cc-main>${next < 0 ? '查看阵容' : '下一席'} →</button>
    </section>`);
    PH.render.playerPreview(dialog.querySelector('.cc-signed canvas'), a, 0);
    PH.audio.play('draftSigned');
    const skip = dialog.querySelector('[data-signed-next]');
    if (pad) skip.classList.add('pf');
    skip.focus({preventScroll:true});
    PH.input.clearSys();
    signedTimer = setTimeout(() => finishSigning(dialog), reduced() ? 750 : 1850);
  }
  function finishSigning(dialog) {
    if (!dialog?.open || !dialog.hasAttribute('data-signed')) return false;
    dialog.removeAttribute('data-signed');
    clearTimeout(signedTimer);
    advanceDraft(dialog.querySelector('[data-signed-next]').classList.contains('pf'));
    return true;
  }
  function mount(el, handlers) {
    root = el; actions = handlers;
    const cues = { 'cc-coin-impact': 'draftCoin', 'cc-tear-top': 'draftTear', 'cc-card-face-in': 'draftTurn' };
    root.addEventListener('animationstart', (e) => {
      const cue = cues[e.animationName];
      if (!cue || !e.target.closest('dialog[open][data-draft-reveal]')) return;
      if (e.animationName === 'cc-card-face-in') {
        const cell = e.target.closest('.cc-draft-cell');
        PH.draftFigures.reveal(cell, Array.from(cell.parentElement.children).indexOf(cell));
      }
      PH.audio.play(cue);
    });
    root.addEventListener('animationend', (e) => {
      if (e.animationName === 'cc-card-face-in' && e.target.matches('.cc-draft-cell:last-child .cc-draft-card')) finishReveal(e.target.closest('dialog'));
    });
    // Esc 和手柄 B 共用菜单返回；按住回车时不跨席重复触发按钮。
    root.addEventListener('cancel', (e) => { if (e.target.id === 'cc-draft-dialog') e.preventDefault(); }, true);
    root.addEventListener('keydown', (e) => {
      if (!e.target.closest('.cc-draft-dialog') || !['Enter', ' '].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat && e.target.matches('button:not(:disabled)')) e.target.click();
    });
    root.addEventListener('focusin', (e) => {
      const dialog = e.target.closest('.cc-draft-dialog'), b = dialog?.querySelector('.pf');
      if (b && b !== e.target) b.classList.remove('pf');
    });
    root.addEventListener('input', (e) => {
      if (!e.target.matches('[data-draft-level]') || !data().setLevel(Number(e.target.value))) return;
      root.querySelector('#cc-ovr-out').textContent = data().level() + ' OVR';
    });
    root.addEventListener('change', (e) => {
      if (e.target.matches('[data-draft-level]')) render('[data-draft-level]', e.target.classList.contains('pf'));
    });
    PH.TUNE.on((keys) => {
      if (root.getClientRects().length && data().get().level == null &&
          (!keys || keys.includes(data().strength.key))) render();
    });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      const C = data(), pad = b.classList.contains('pf'), s = C.get(); let focus;
      const cards = pack === OFFER ? s.offer : s.picks[pack] ? null : s.packs[pack];
      if (b.hasAttribute('data-cc-back')) return actions.back();
      if (b.hasAttribute('data-stop')) { index = Number(b.dataset.stop); archive = false; confirmReset = false; focus = '[data-stop="' + index + '"]'; }
      else if (b.hasAttribute('data-brain3')) {
        actions.setBrain(b.dataset.brain3 === '1');
        PH.audio.play('ui'); focus = '[data-brain3="' + b.dataset.brain3 + '"]';
      }
      else if (b.hasAttribute('data-control3') && actions.setControl3(b.dataset.control3)) {
        PH.audio.play('ui'); focus = '[data-control3="' + b.dataset.control3 + '"]';
      }
      else if (b.hasAttribute('data-cc-player') && s.picks[Number(b.dataset.ccPlayer)] && actions.setCircuitSlot(Number(b.dataset.ccPlayer))) {
        PH.audio.play('ui'); focus = '[data-cc-player="' + b.dataset.ccPlayer + '"]';
      }
      else if (b.dataset.action === 'offer' && s.offer) { pack = OFFER; outgoing = -1; choice = null; confirmReset = false; }
      else if (b.hasAttribute('data-cc-keep')) {
        if (!C.replace(null)) return open();
        pack = -1; choice = null; focus = '[data-cc-main]';
      }
      else if (b.hasAttribute('data-cc-out') && pack === OFFER) {
        outgoing = +b.dataset.ccOut;
        return updateOffer(b.closest('dialog'), pad);
      }
      else if (b.dataset.action === 'play') { if (s.stage !== index || archive || starting) return; starting = true; try { actions.start(); } finally { starting = false; } return; }
      else if (b.dataset.action === 'current') { archive = s.stage === 5; index = Math.min(s.stage, 4); focus = '[data-cc-main]'; }
      else if (b.hasAttribute('data-draft-open')) return advanceDraft(pad);
      else if (b.hasAttribute('data-signed-next')) return finishSigning(b.closest('dialog'));
      else if (b.hasAttribute('data-draft-compare')) {
        const candidates = pack === OFFER ? [choice, s.picks[outgoing], ...cards, ...s.picks] : [choice, ...cards];
        PH.playerCompare.show(candidates, b, true);
        return;
      }
      else if (b.hasAttribute('data-draft-skip')) return finishReveal(b.closest('dialog'));
      else if (b.hasAttribute('data-draft-close')) { focus = pack === OFFER ? '[data-cc-main]' : '[data-draft-open]'; pack = -1; choice = null; }
      else if (b.hasAttribute('data-draft-detail') && cards?.includes(b.dataset.draftDetail)) {
        PH.playerDetail.show(rid(b.dataset.draftDetail), 0, '街区之王 / ' + (pack === OFFER ? '失利补强' : C.roles[pack].name), b, '返回选人', { keys:cards, draft:true });
        return;
      }
      else if (b.hasAttribute('data-draft-card') && cards?.includes(b.dataset.draftCard)) {
        if (choice !== b.dataset.draftCard) PH.audio.play('draftTurn');
        choice = b.dataset.draftCard;
        const dialog = b.closest('.cc-draft-dialog'), sign = dialog.querySelector('[data-draft-sign]');
        dialog.querySelectorAll('[data-draft-card]').forEach((card) => {
          card.setAttribute('aria-pressed', String(card === b)); card.removeAttribute('data-cc-main');
        });
        if (pack === OFFER) return updateOffer(dialog, pad);
        sign.disabled = false; sign.setAttribute('data-cc-main', ''); sign.textContent = signLabel(s);
        if (pad || document.activeElement === b) sign.focus();
        if (pad) { b.classList.remove('pf'); sign.classList.add('pf'); }
        return;
      } else if (b.hasAttribute('data-draft-sign')) {
        if (!(pack === OFFER ? C.replace(choice, outgoing) : C.pick(pack, choice))) return open();
        return announcePick(b.closest('dialog'), pad);
      }
      else if (b.hasAttribute('data-reset') || b.dataset.action === 'restart') { confirmReset = true; focus = '[data-reset-cancel]'; }
      else if (b.hasAttribute('data-reset-cancel')) { confirmReset = false; focus = '[data-reset]'; }
      else if (b.hasAttribute('data-reset-yes') && confirmReset) { C.reset(); confirmReset = false; pack = -1; choice = null; index = 0; archive = false; focus = '[data-cc-main]'; }
      else return;
      render(focus, pad);
    });
  }
  function open() {
    const s = data().get(); index = Math.min(s.stage, 4); archive = s.stage === 5;
    pack = s.offer ? OFFER : -1; outgoing = -1; choice = null; confirmReset = false; render();
  }
  function back() {
    const active = root.querySelector('dialog[open]');
    if (finishSigning(active) || finishReveal(active)) return true;
    if (confirmReset || pack >= 0) {
      const focus = confirmReset ? '[data-reset]' : pack === OFFER ? '[data-cc-main]' : '[data-draft-open]';
      const pad = !!root.querySelector('.pf'); confirmReset = false; pack = -1; choice = null; render(focus, pad); return true;
    }
    const s = data().get();
    if (index !== Math.min(s.stage, 4) || !archive && s.stage === 5) { open(); return true; }
    return false;
  }
  PH.circuitView = { mount, open, back, postcard, primary: () => { if (!confirmReset) (root.querySelector('dialog[open]') || root).querySelector('[data-cc-main]')?.click(); } };
})();
