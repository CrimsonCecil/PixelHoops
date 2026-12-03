// PIXEL HOOPS - 街区之王：巡回赛球票、球探手记、街区球场与冠军档案。
(function () {
  const PH = window.PH;
  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => String(n + 1).padStart(2, '0');
  const mark = (i) => ['I', 'II', 'III', 'IV', 'V'][i];
  const colors = ['#74e7d0', '#88caff', '#ffac82', '#c6a7ff', '#ffdb76'];
  const trim = ['#193a3d', '#223e56', '#513947', '#3e3455', '#514632'];
  const palettes = [
    ['#305364', '#df9981', '#ffc78b', '#466371', '#2d4857', '#253b49', '#456967', '#406567', '#759e90'],
    ['#385785', '#eb9b79', '#ffd486', '#557897', '#364b75', '#253c58', '#4c6e8a', '#41627c', '#8fadc3'],
    ['#704973', '#ed8b71', '#ffe292', '#976579', '#57445d', '#3c354e', '#986b5f', '#785761', '#cd9a79'],
    ['#3b3d69', '#b07b9c', '#ffd6a2', '#6b6087', '#433d60', '#302e48', '#62577e', '#504968', '#a08ac3'],
    ['#293b60', '#b78567', '#ffe397', '#6b626e', '#434357', '#2d3345', '#72675e', '#555562', '#b5a078']
  ];
  let root, actions, index = 0, crewsOpen = false, confirmReset = false, archive = false, starting = false;
  const data = () => PH.circuit;
  const rid = (k) => PH.game.ARCH[k];
  const result = (s, i) => s.records.find((r) => r.stage === i && r.win);
  const stamps = (s) => s.records.filter((r) => r.win && r.earned).length;
  const score = (r) => r && Array.isArray(r.score) ? r.score.map((n) => esc(n)).join(' : ') : '—';
  const fresh = (s) => !s.started && s.stage === 0 && !s.last;
  const icon = (name) => {
    const paths = {
      ball: 'M4 1h6v1h2v2h1v2h1v4h-1v2h-2v1H9v1H5v-1H3v-2H2V9H1V5h1V3h2zm0 2v1h2v2h1V3zm5 0v3h2V4h-1V3zM3 7v1h3V7zm5 1v2h1v2h1v-1h1V9h1V8zm-4 2v1h1v1h2v-2z',
      crown: 'M1 4h2v2h2V5h1V3h1V1h2v2h1v2h1v1h2V4h2v7h-1v2H2v-2H1zm2 7v1h10v-1z',
      flag: 'M2 1h2v1h8v1h2v6h-2V8H4v6H2z',
      stamp: 'M6 0h3v2h3v2h2v3h1v3h-3v3H9v2H6v-2H3v-3H1V6h2V3h3zm0 4v2H4v3h2v2h3V9h2V6H9V4z',
      check: 'M1 7h2v2h2v2h2V9h2V7h2V5h2V3h2v4h-2v2h-2v2H9v2H7v2H5v-2H3v-2H1z'
    };
    return '<svg aria-hidden="true" viewBox="0 0 16 16" class="cc-icon" shape-rendering="crispEdges"><path fill="currentColor" fill-rule="evenodd" d="' + paths[name] + '"/></svg>';
  };

  // 热身镜头出现前的原画封面：街景、院线和泛光灯逐站变化。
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

  function players(keys, away) {
    return keys.map((k, i) => { const a = rid(k);
      return '<span class="cc-player"><canvas data-face="' + esc(k) + '" data-side="' + (away ? 1 : 0) + '" width="32" height="32" aria-hidden="true"></canvas><span><b>' + esc(a.name) + '</b><small>' + (!away && i === 0 ? '主控 · ' : '') + esc(a.pos) + '</small></span></span>';
    }).join('');
  }
  function route(s) {
    return '<nav class="cc-route" aria-label="五站赛程">' + data().stages.map((stage, i) => {
      const r = result(s, i), state = i < s.stage ? 'clear' : i === s.stage ? 'now' : 'wait', label = state === 'clear' ? '已拿下' : state === 'now' ? '当前站' : '待挑战';
      return '<button type="button" class="cc-stop" data-stop="' + i + '" data-state="' + state + '" data-picked="' + (!archive && index === i) + '" data-testid="circuit-stop-' + (i + 1) + '" aria-label="第' + (i + 1) + '站 ' + esc(stage.name) + '，' + label + '" aria-pressed="' + (!archive && index === i) + '"' + (state === 'now' ? ' aria-current="step"' : '') + ' style="--stop:' + colors[i] + '"><span class="cc-node">' + (state === 'clear' ? icon(r && r.earned ? 'stamp' : 'check') : i === 4 ? icon('crown') : num(i)) + '</span><span class="cc-stop-name">' + esc(stage.name) + '</span><small>' + label + '</small></button>';
    }).join('') + '</nav>';
  }
  // 场内热身只展示阵容代表；正式开球仍由巡回赛引擎接管六人、计时和赛果。
  function warmup(s, n) {
    const st = data().stages[n], team = data().crews[s.crew];
    return '<div class="cc-postcard"><canvas class="cc-art" aria-hidden="true"></canvas><canvas class="cs-live" data-cs-live aria-hidden="true" data-cs-court="' + esc(st.court) + '" data-cs-home="' + esc(team.players.join(',')) + '" data-cs-away="' + esc(st.rivals.join(',')) + '"></canvas><div class="cc-print"><i aria-hidden="true"></i>场内热身</div><span class="cc-camera" aria-hidden="true">COURT ' + num(n) + ' / 05</span></div>';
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
    return '<div class="cc-last" role="status"><b>' + (r.win ? '上站告捷' : '上场惜败') + '</b><span>' + esc(st.team) + '</span><strong>' + score(r) + '</strong><span>' + (r.win ? r.earned ? '队章点亮' : '胜场已记入' : '进度保留，可再挑战') + '</span></div>';
  }
  function header(s) {
    return '<header class="cc-mast"><div class="cc-toolbar"><button type="button" data-cc-back aria-label="返回本地开打">← 本地开打</button><span>PIXEL HOOPS <i>/</i> STREET CIRCUIT</span></div><div class="cc-head"><div class="cc-identity"><small>3V3 <i>/</i> HALFCOURT TOUR</small><h1>街区之王</h1></div><p class="cc-promise">带上两名队友，拿下五座球场。<span>赢球晋级，失利可在原站再战。</span></p><div class="cc-count"><span>巡回进度 <b>' + s.stage + ' / 5</b></span><span class="cc-pips" aria-hidden="true">' + colors.map((c, i) => '<i style="--stop:' + c + '" class="' + (i < s.stage ? 'won' : i === s.stage ? 'at' : '') + '"></i>').join('') + '</span></div></div></header>';
  }
  function station(s) {
    const st = data().stages[index], now = s.stage === index, done = index < s.stage, r = result(s, index);
    const state = now ? '当前挑战' : done ? '已征服' : '赛前探路';
    const go = now ? (s.losses[index] ? '再战第 ' : '挑战第 ') + (index + 1) + ' 站' : s.stage === 5 ? '回到冠军档案' : '回到当前站';
    return '<div class="cc-grid"><section class="cc-map-col" aria-label="球场与赛程">' + warmup(s, index) +
      '<div class="cc-field-caption"><div class="cc-court-text"><small>' + state + ' <i>/</i> 第 ' + (index + 1) + ' 站</small><h2>' + esc(st.name) + '</h2></div><div class="cc-rules"><span>先到 <b>' + st.target + '</b> 分</span><span>领先 <b>2</b> 分胜</span><span>进攻 <b>' + st.clock + '</b> 秒</span></div></div>' +
      (st.opening && st.opening[0] < st.opening[1] ? '<div class="cc-comeback"><b>' + st.opening[0] + ' : ' + st.opening[1] + ' 落后开球</b><span>蓝队先攻 · 起始比分不计队章</span></div>' : '') + route(s) + '</section>' +
      '<section class="cc-report" aria-label="对手情报"><small class="cc-kicker"><i></i> SCOUT REPORT <span>/</span> 对手情报</small><div class="cc-opp-head"><h2>' + esc(st.team) + '</h2><span class="cc-seal" aria-hidden="true">' + mark(index) + '</span></div><div class="cc-rivals">' + players(st.rivals, true) + '</div>' +
      '<dl class="cc-notes"><div><dt>威胁</dt><dd>' + esc(st.style) + '</dd></div><div><dt>破解</dt><dd>' + esc(st.tip) + '</dd></div></dl>' + chalkboard(index) +
      '<div class="cc-challenge">' + icon('stamp') + '<div><small>' + esc(st.stamp) + (r ? r.earned ? ' · 已点亮' : ' · 未点亮' : ' · 可选队章') + '</small><span>' + esc(st.challenge) + (r ? st.ceiling ? '（对手进 ' + r.value + ' 记 · 上限 ' + st.goal + '）' : '（' + r.value + ' / ' + st.goal + '）' : '') + '</span></div></div>' +
      '<button class="' + (now ? 'primary ' : '') + 'cc-go" data-cc-main data-testid="circuit-go" data-action="' + (now ? 'play' : 'current') + '"><span>' + go + '</span><span aria-hidden="true">→</span></button>' +
      (!now ? '<small class="cc-availability">' + (done ? '本站战绩 ' + score(r) : '拿下前一站后开放') + '</small>' : '') + '</section></div>';
  }
  function crewPanel(s) {
    const team = data().crews[s.crew], locked = !fresh(s), list = data().crews;
    return '<section class="cc-crew" aria-label="我的阵容"><div class="cc-crew-title"><small class="cc-kicker"><i></i> YOUR THREE <span>/</span> 我的阵容</small><h3>' + esc(team.name) + '</h3></div><div class="cc-own-players">' + players(team.players, false) + '</div>' +
      (locked ? '<span class="cc-lock-label">已锁定阵容</span>' : '<button type="button" data-change-crew data-testid="circuit-crews" aria-expanded="' + crewsOpen + '">' + (crewsOpen ? '收起阵容 ↑' : '更换阵容 ↓') + '</button>') +
      (!locked && crewsOpen ? '<div class="cc-crews-list">' + list.map((t, i) => '<button type="button" data-crew="' + i + '" data-testid="circuit-crew-' + (i + 1) + '" aria-pressed="' + (i === s.crew) + '"><small>' + (i === s.crew ? '● 当前阵容' : '阵容 0' + (i + 1)) + '</small><b>' + esc(t.name) + '</b><span>' + esc(t.style) + '</span><em>' + t.players.map((k) => esc(rid(k).name)).join(' / ') + '</em></button>').join('') + '</div>' : '') + '</section>';
  }
  function trophy(s) {
    const team = data().crews[s.crew], misses = s.losses.reduce((a, b) => a + b, 0);
    return '<section class="cc-grid cc-trophy"><div class="cc-map-col">' + warmup(s, 4) + '<div class="cc-field-caption"><div class="cc-court-text"><small>CHAMPIONS / 冠军档案</small><h2>五站称王</h2></div><p class="cc-trophy-team">' + icon('crown') + '<span>' + esc(team.name) + '</span></p></div>' + route(s) + '</div>' +
      '<section class="cc-report cc-archive" aria-label="本届战绩"><small class="cc-kicker"><i></i> TOUR RECORD <span>/</span> 本届战绩</small><div class="cc-opp-head"><h2>冠军成绩册</h2><span class="cc-seal" aria-hidden="true">V</span></div><div class="cc-trophy-stats"><span>征服球场 <b>5 / 5</b></span><span>战术队章 <b>' + stamps(s) + ' / 5</b></span><span>本届战绩 <b>5 胜 ' + misses + ' 负</b></span></div>' +
      '<ol class="cc-records">' + data().stages.map((st, i) => { const r = result(s, i); return '<li><small>' + num(i) + '</small><div><b>' + esc(st.team) + '</b><span data-earned="' + !!(r && r.earned) + '" aria-label="' + (r && r.earned ? '已点亮' : '未点亮') + esc(st.stamp) + '">' + (r && r.earned ? '◆ ' : '◇ ') + esc(st.stamp) + '</span></div><strong>' + score(r) + '</strong></li>'; }).join('') + '</ol></section></section>';
  }
  function resetLine(s) {
    const best = s.best ? '<span class="cc-best">历届 <b>' + s.titles + ' 冠</b> · 单届最佳 <b>' + s.best.seals + ' / 5 章</b></span>' : '';
    const saved = s.persistent === false ? '仅在本次打开保留' : '已在本机保存';
    if (fresh(s)) return best || s.persistent === false ? '<div class="cc-reset">' + best + (s.persistent === false ? '<span>赛程进度' + saved + '</span>' : '') + '</div>' : '';
    return confirmReset ? '<div class="cc-reset-confirm" role="group" aria-label="确认重开巡回赛"><span>重新出发会清除本届比分和队章。</span><button data-reset-cancel>保留本届</button><button data-reset-yes data-testid="circuit-reset-yes">确认重开</button></div>' :
      '<div class="cc-reset">' + best + '<span>' + (s.stage === 5 ? '本届冠军档案' : '赛程进度') + saved + '</span><button data-reset' + (archive ? ' data-cc-main' : '') + ' data-testid="circuit-reset">' + (s.stage === 5 ? '开启新一届' : '重新组队开赛') + ' ↗</button></div>';
  }
  function render(focus, fromPad) {
    const s = data().get(), n = archive ? 4 : index;
    root.style.setProperty('--cc-accent', colors[n]); root.style.setProperty('--cc-tint', trim[n]);
    root.innerHTML = header(s) + (archive ? trophy(s) : station(s)) + crewPanel(s) + (archive ? '' : lastLine(s)) + resetLine(s);
    postcard(root.querySelector('.cc-art'), n, data().stages[n].court);
    root.querySelectorAll('[data-face]').forEach((cv) => window.__portrait(cv, cv.dataset.face, Number(cv.dataset.side)));
    if (focus) { const b = root.querySelector(focus); if (b) { b.focus({ preventScroll: true }); if (fromPad) { b.classList.add('pf'); b.scrollIntoView({ block: 'nearest' }); } } }
  }
  function mount(el, handlers) {
    root = el; actions = handlers;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      const pad = b.classList.contains('pf'), s = data().get(); let focus;
      if (b.hasAttribute('data-cc-back')) return actions.back();
      if (b.hasAttribute('data-stop')) { index = Number(b.dataset.stop); archive = false; confirmReset = false; focus = '[data-stop="' + index + '"]'; }
      else if (b.dataset.action === 'play') { if (s.stage !== index || archive || starting) return; starting = true; try { actions.start(); } finally { starting = false; } return; }
      else if (b.dataset.action === 'current') { archive = s.stage === 5; index = Math.min(s.stage, 4); focus = '[data-cc-main]'; }
      else if (b.hasAttribute('data-change-crew')) { crewsOpen = !crewsOpen; focus = crewsOpen ? '[data-crew="' + s.crew + '"]' : '[data-change-crew]'; }
      else if (b.hasAttribute('data-crew') && fresh(s)) { data().selectCrew(Number(b.dataset.crew)); crewsOpen = false; focus = '[data-change-crew]'; }
      else if (b.hasAttribute('data-reset')) { confirmReset = true; focus = '[data-reset-cancel]'; }
      else if (b.hasAttribute('data-reset-cancel')) { confirmReset = false; focus = '[data-reset]'; }
      else if (b.hasAttribute('data-reset-yes') && confirmReset) { data().reset(s.crew); confirmReset = false; crewsOpen = true; index = 0; archive = false; focus = '[data-change-crew]'; }
      else return;
      render(focus, pad);
    });
  }
  function open() { const s = data().get(); index = Math.min(s.stage, 4); archive = s.stage === 5; crewsOpen = false; confirmReset = false; render(); }
  function back() {
    if (confirmReset || crewsOpen) { const focus = confirmReset ? '[data-reset]' : '[data-change-crew]'; confirmReset = false; crewsOpen = false; render(focus); return true; }
    const s = data().get();
    if (index !== Math.min(s.stage, 4) || !archive && s.stage === 5) { open(); return true; }
    return false;
  }
  PH.circuitView = { mount, open, back, primary: () => { if (!confirmReset && !crewsOpen) root.querySelector('[data-cc-main]')?.click(); } };
})();
