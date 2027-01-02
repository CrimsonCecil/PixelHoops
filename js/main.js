// PIXEL HOOPS - 界面、HUD、训练场面板与主循环
(function () {
  const PH = window.PH, GM = PH.game, G = GM.G, R = PH.render, CFG = GM.CFG, TR = G.train, PD = PH.playerDetail;
  const $ = (id) => document.getElementById(id);
  const stage = $('stage'), canvas = $('game'), replayWipe = $('replay-wipe');
  const opening = $('opening');
  const wipeTitle = replayWipe.querySelector('strong');
  const replayTitle = wipeTitle.textContent;
  const activeRoster = GM.ROSTER.filter(k => PH.history.active(GM.ARCH[k]));
  const opts = { format: 'duel', opponent: 'cpu', brain: true, get mode() { return this.format === 'duel' ? this.opponent : this.format; }, diff: 1, target: 21, clock: 24, glen: 0, fouls: 'on', travel: 'on', arch0: activeRoster[(Math.random() * activeRoster.length) | 0], arch1: 'random', fb: 'simple', info: 'show', intro: 'on', netstat: 'off', home: 'LAL', away: 'BOS', qlen: 300, side: 0, ktarget: 21, kreveal: 'hide' };
  const practiceRoster = [];
  function practicePicks() {
    if (!practiceRoster.length) practiceRoster.push(opts.arch0, GM.ARCH[opts.arch1] ? opts.arch1 : opts.arch0 === 'bridges' ? 'herb' : 'bridges');
    return practiceRoster;
  }
  const pickKey = (side, slot) => slot !== null ? lobby3[slot].arch : opts.mode === 'train' ? practicePicks()[side] : opts[side ? 'arch1' : 'arch0'];
  function setPick(side, slot, key) {
    if (slot !== null) lobby3[slot].arch = key;
    else if (opts.mode === 'train') practicePicks()[side] = key;
    else opts[side ? 'arch1' : 'arch0'] = key;
  }
  const soloLobby3 = ['curry', 'lebron', 'jokic', 'edwards', 'durant', 'giannis'].map((arch, i) => ({ arch, role: i === 0 ? 'human' : 'cpu' }));
  let lobby3 = soloLobby3;
  const localControlSlot = () => Math.max(0, lobby3.findIndex(s => s.role === 'human'));
  let control3 = 'role', circuitSlot = 0, team3Side = null;
  const localTeamSide = () => team3Side ?? Number(localControlSlot() >= 3);
  const team3Name = (side) => side ? '红队' : '蓝队';
  try {
    G.vopt.thoughts = localStorage.getItem('ph_manager_thoughts') === 'on';
    if (localStorage.getItem('ph_control3') === 'team') control3 = 'team';
    const savedSlot = Number(localStorage.getItem('ph_circuit_control_slot'));
    if (Number.isInteger(savedSlot) && savedSlot >= 0 && savedSlot < 3) circuitSlot = savedSlot;
  } catch (e) { /* 隐私模式 */ }
  function setControl3(mode) {
    if (mode === control3 || mode !== 'role' && mode !== 'team') return false;
    control3 = mode;
    try { localStorage.setItem('ph_control3', mode); } catch (e) { /* 保留当前会话的选择 */ }
    return true;
  }
  function setCircuitSlot(i) {
    if (i === circuitSlot || !Number.isInteger(i) || i < 0 || i >= 3) return false;
    circuitSlot = i;
    try { localStorage.setItem('ph_circuit_control_slot', String(i)); } catch (e) { /* 与赛程存档独立 */ }
    return true;
  }
  let nextIntroRound = 0;
  // 开赛时冻结本局座位表。房间连接编号不随换队变化。
  const courtSlot = id => matchConfig?.seats?.[id] ?? id;
  const rooms = PH.rooms, room = rooms.room;
  let localSlot = -1, roomSlot = -1, matchConfig = null, netFrame = 0, netSent = 0;
  let managerMatch = null;
  let managerBox = null;
  let circuitMatch = null; // 只在本机巡回赛上场时持有；不从联机配置恢复这个标记。
  // 托管：在线对局里让电脑接手本机球员，按任意键 / 手柄键 / 触屏收回。主机把托管中的球员 ctrl 临时改成 cpu，aiTk 记原值
  let aiOn = false, aiPadBase = null;
  const aiTk = {};
  GM.isOnline = () => room.active;
  let scale = 2, paused = false, manual = false, screen = 'menu', last = 0, acc = 0, fps = 60, debug = /[?&]debug/.test(location.search);
  if (PH.CS) PH.CS.canApplyDefault = () => screen === 'menu';
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (isTouch) document.getElementById('stage').classList.add('touch');
  const DT = 1 / 60;
  const REPLAY_MIN = 1;
  // 自动全屏开关（记在本机）；done：本次打开页面已尝试过自动进入
  const FS = { on: true, done: false };
  try { FS.on = localStorage.getItem('ph_autofs') !== 'off'; } catch (e) { /* 隐私模式 */ }
  let panelOpen = true, hasPad = false, padN = 0, padIds = [], padToastT = 0;

  function layout() {
    // 铺满窗口：逻辑高度固定 270、宽度随窗口比例延展（16:9 ~ 64:27）；比 16:9 更窄时宽度固定 480、高度延展（到 4:3）
    // 超出这个范围才留最小的黑边；不吸附整数倍（画布 image-rendering: pixelated 保持像素感）
    const w = window.innerWidth, h = window.innerHeight, a = w / Math.max(1, h);
    let lw = 480, lh = 270;
    if (a >= 16 / 9) lw = Math.min(640, Math.round(270 * a / 2) * 2); else lh = Math.min(360, Math.round(480 / a / 2) * 2);
    if (R.resize(lw, lh) && screen === 'play5' && PH.render5.resize) PH.render5.resize();
    const s = Math.min(w / R.W, h / R.H);
    scale = s;
    stage.style.width = Math.round(R.W * s) + 'px'; stage.style.height = Math.round(R.H * s) + 'px';
    document.documentElement.style.setProperty('--u', s + 'px');
    // 徽章图标 9×9 像素按整数倍放大：弹出 --bpx、信息卡 / 能力卡 --bpk；信息卡间距 --bps
    document.documentElement.style.setProperty('--bpx', Math.max(3, Math.round(s * 1.25)) + 'px');
    document.documentElement.style.setProperty('--bps', Math.max(2, Math.round(s * 0.75)) + 'px');
    document.documentElement.style.setProperty('--bpk', Math.max(2, Math.round(s)) + 'px');
    if (screen === 'play') fitBadgePops('pc', 'bcol', 'scol');
    if (screen === 'play5') fitBadgePops('pc5', 'bcol5');
    camShift();
  }
  window.addEventListener('resize', layout);
  const narrow = () => window.innerWidth <= 700 || window.innerHeight <= 420;
  function camShift() {
    // 主页：油漆区靠近画面中央；球往右走时镜头跟过去，球员不钻到右侧菜单后面
    const home = screen === 'menu' && !PH.courtside?.active && !narrow();
    G.camShift = home ? 0.8 : 0; // 训练场参数面板开关不改镜头
    G.camMinX = home ? 0 : null;
  }

  // ---------- 菜单 ----------
  // 随机对手：洗牌袋（不抽到自己选的人，一轮内不重复）
  let bag = [], lastRnd = null;
  function pickArch(v, own) {
    if (v !== 'random') return v;
    bag = bag.filter((k) => k !== own);
    if (!bag.length) { bag = GM.featuredRoster.filter((k) => k !== own); for (let i = bag.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; const t = bag[i]; bag[i] = bag[j]; bag[j] = t; } if (bag.length > 1 && bag[bag.length - 1] === lastRnd) bag.unshift(bag.pop()); }
    return (lastRnd = bag.pop());
  }
  window.__pickArch = pickArch; window.__portrait = (cv, k, side) => portrait(cv, GM.ARCH[k], GM.TEAMS[side || 0]);
  // ---------- 球员选择 ----------
  const A99 = (v) => Math.round(v * 99);
  const FIG_STATS = [['three','三分'],['mid','中投'],['lay','上篮'],['dunk','跑扣'],['hnd','控球'],['spd','速度'],['def','外防'],['str','力量']];
  function portrait(cv, a, team, pl) {
    const c = cv.getContext('2d'), W = cv.width, k = W / 32;
    c.imageSmoothingEnabled = false; c.clearRect(0, 0, W, cv.height);
    const look = GM.lookOf(a), T = pl ? { jersey: pl.col.jersey[1], trim: pl.col.trim, num: pl.col.jerseyInk } : GM.kitFor(a, false, team || GM.TEAMS[0]);
    const shoulder = look.body ? look.body.shoulder : 1;
    const sw = Math.min(31, 24 * shoulder) * k, neck = Math.min(12, 7.5 * shoulder) * k;
    c.fillStyle = T.jersey; c.fillRect(Math.round((W - sw) / 2), Math.round(26 * k), Math.round(sw), Math.round(6 * k));
    c.fillStyle = T.trim; c.fillRect(Math.round((W - neck) / 2 - k), Math.round(25 * k), Math.round(neck + 2 * k), Math.round(4 * k));
    c.fillStyle = look.skin[0]; c.fillRect(Math.round((W - neck) / 2), Math.round(20 * k), Math.round(neck), Math.round(7 * k));
    c.fillStyle = T.num || T.trim; c.font = 'bold ' + Math.round(3.6 * k) + 'px monospace'; c.textAlign = 'center';
    c.fillText(String(a.num == null ? '' : a.num), W / 2, 31.6 * k);
    const tall = look.tiedLocks || ['afro','curly','twists','high','locks','swept'].includes(look.style);
    const eyeY = R.drawHead(c, look, W / 2, (tall ? 16 : 14) * k, (tall ? 15 : 17) * k, -Math.PI / 2) / k;
    return { eyeY };
  }
  const IC = PH.icons, TT = { star: 'S', mid: 'A', avg: 'B', rook: 'C' };
  // 属性、总评及帮助页共用 arcade.js 的评分色阶。
  const vcl = PH.arcade.ratingClass;
  const tg = (v01) => GM.grade(v01)[0];
  // V4.5 选人能力卡徽章：和比赛中同一套六边形图标，按档位配色（铜 / 银 / 金 / 名人堂，不写档位字）
  const badgeHtml = (k, full, t) => { const B = GM.BADGES[k]; return '<div class="bdg tr' + (t || 3) + '">' + bHex(k, t) + (full ? '<div><b>' + B.name + '</b><span>' + B.desc + '</span></div>' : '<b>' + B.name + '</b>') + '</div>'; };
  let pkSide = 0, pkSel = 'curry', pkSlot = null;
  const listedHeight = (a) => (PH.measurements && PH.measurements[a.key] ? PH.measurements[a.key][0] * 0.0254 : a.h).toFixed(2);
  function positionBadge(a, detailed = false) {
    const group = PH.T3.position(a);
    return '<span class="pos3" data-position="' + group + '" title="' + a.pos + ' · ' + group + '">' + (detailed ? a.pos : group) + '</span>';
  }
  function pkCard(key) {
    if (key === 'random') return '<button class="pkc rnd" data-pk="random" data-testid="pk-random"><span class="pkf q">?</span><span class="pkn">随机</span><span class="pkp">任意球员</span></button>';
    const a = GM.ARCH[key];
    return '<button class="pkc ' + vcl(a.ovr) + '" data-pk="' + key + '" data-testid="pk-' + key + '"><canvas class="pkf" width="32" height="32"></canvas><span class="pkn">' + a.full + (a.skill ? '<i class="pkst">' + IC.svg('takeover') + '</i>' : '') + '</span><span class="pkp">' + (pkSlot === null ? a.pos : positionBadge(a, true)) + '<small class="pkh"> · ' + listedHeight(a) + '</small></span><span class="pko">' + a.ovr + '</span></button>';
  }
  const LTIP = { normal: 'lay' };
  let pkShown = '';
  // 热区小地图：12 区，红 = 致命 / 橙 = 热 / 灰 = 普通 / 蓝 = 冷
  function hzMap(a) {
    const B = GM.hzBase(a), C = { '-1': '#3a6fd8', 0: '#3a3f58', 1: '#ff8a2a', 2: '#ff3b2f' }, cx = 80, cy = 14, S = 9.5;
    const P = (x, y) => [cx + x * S, cy + (14 - y) * S];
    let cells = '';
    for (let x = -7.5; x < 7.5; x += 0.5) for (let y = 4.5; y < 14; y += 0.5) { const z = GM.zoneOf(x + 0.25, y + 0.25), p = P(x, y + 0.5); cells += '<rect x="' + p[0].toFixed(1) + '" y="' + p[1].toFixed(1) + '" width="' + (S * 0.5 + 0.3).toFixed(1) + '" height="' + (S * 0.5 + 0.3).toFixed(1) + '" fill="' + C[B[z] || 0] + '"/>'; }
    const hp = P(0, 12.425), arc = []; const a0 = Math.asin(6.6 / 6.75); for (let i = 0; i <= 24; i++) { const t = -a0 + 2 * a0 * i / 24, p = P(Math.sin(t) * 6.75, 12.425 - Math.cos(t) * 6.75); arc.push(p.map((v) => v.toFixed(1)).join(',')); }
    const c1 = P(-6.6, 14), c2 = P(6.6, 14), cA = P(-6.6, 12.425 - Math.cos(a0) * 6.75), cB = P(6.6, 12.425 - Math.cos(a0) * 6.75), k1 = P(-2.45, 14), k2 = P(2.45, 8.2);
    const lines = '<polyline fill="none" stroke="#e8e2cc" stroke-width="1" points="' + [c1.join(','), cA.join(',')].concat(arc).concat([cB.join(','), c2.join(',')]).join(' ') + '"/><rect x="' + k1[0] + '" y="' + k1[1].toFixed(1) + '" width="' + (k2[0] - k1[0]).toFixed(1) + '" height="' + (k2[1] - k1[1]).toFixed(1) + '" fill="none" stroke="#e8e2cc" stroke-width="1"/><circle cx="' + hp[0] + '" cy="' + hp[1] + '" r="2.4" fill="none" stroke="#ff8a2a" stroke-width="1.2"/>';
    const L = GM.HZ.filter((z) => (B[z] || 0) > 0).sort((x, y) => B[y] - B[x]).map((z) => '<span class="hz' + B[z] + '">' + GM.HZN[z] + '</span>').join('');
    return '<div class="pkhz"><svg viewBox="0 0 160 110" width="160" height="110" shape-rendering="crispEdges">' + cells + lines + '</svg><div><em>热区</em>' + (L || '<span>无</span>') + '</div></div>';
  }
  const statNames = PH.form.labels, AT_CLOSE = ['close', statNames.close];
  // V4.2 属性分组（参考 2K 六大类）：只列游戏里真实使用的字段；第三项 1 = 5V5 专用能力（js/r5.js，取自 2K），没有数据的球员不显示该项
  const AGRP = [
    ['投篮', '投篮', [AT_CLOSE, ['mid', '中投'], ['three', statNames.three], ['ft', '罚球'], ['drawFoul', '造犯规'], ['fade', '后仰'], ['ocon', '稳定'], ['siq', '出手', 1]]],
    ['终结', '终结', [['lay', '上篮'], ['flo', '抛投'], ['dunk', '跑扣'], ['sdunk', '站扣'], ['post', '背打'], ['hook', '勾手']]],
    ['组织', '组织', [['hnd', '控球'], ['spdB', '持球速度'], ['pac', statNames.pac, 1], ['piq', '决策', 1], ['vis', '视野', 1], ['iq', '跑位', 1], ['hands', '接球', 1]]],
    ['运动', '运动', [['spd', '速度'], ['acc', '加速'], ['agi', '敏捷'], ['str', '力量'], ['vert', '弹跳'], ['rej', '二跳'], ['leap', '起跳距离'], ['hang', '滞空'], ['sta', '体力'], ['hus', '拼抢'], ['dur', '耐久']]],
    ['防守', '防守', [['def', '外防'], ['lat', '横移'], ['dcon', '稳定'], ['intD', '内防'], ['stl', statNames.stl], ['blk', statNames.blk], ['hlp', '协防', 1], ['ppc', '预判', 1]]],
    ['篮板', '篮板', [['oreb', statNames.oreb], ['dreb', statNames.dreb]]],
  ];
  const R5TIP = { siq: '出手选择（少投坏球）与接球投篮', hands: '接球稳定，低了容易漏接', pac: '传球速度与落点准确，越准越难被截', piq: '读秒快慢、避开被卡的传球线路', vis: '发现空位队友、长传与跳传', iq: '无球跑动、空切与拉开站位', hlp: '协防补位与换防判断', ppc: '预判传球、截传范围' };
  function r5Raw(a, pl) { const R = PH.R5, row = R && a && R.P[a.key]; if (!row) return null; if (pl && pl.r5 && pl.r5.raw) return pl.r5.raw; const o = {}; R.F.forEach((f, i) => { o[f] = row[i]; }); return o; }
  // 只用于面板展示。终结按最强的两项配合评分，不猜测出手频率，也不改对局数值。
  const FINISH_PATHS = [
    ['突破冲筐', 'lay', 'dunk'], ['上篮抛投', 'lay', 'flo'],
    ['背身强起', 'post', 'sdunk'], ['低位勾手', 'post', 'hook']
  ];
  function finishPaths(rows) {
    const values = new Map(rows.map(r => [r[0], r]));
    return FINISH_PATHS.flatMap(([name, x, y]) => {
      const a = values.get(x), b = values.get(y);
      return a && b ? [{ name, pair: [a, b], score: Math.round((a[2] + b[2]) / 2) }] : [];
    }).sort((a, b) => b.score - a.score);
  }
  // [[组名, 短名, 展示分, [[键, 名, 0~99, 5V5 专用], ...]], ...]；src = 1V1 属性（arch 或场上 pl.r），pl = 5V5 场上球员（带球队加成的 2K 能力）
  function attrGroups(a, src, pl) {
    const R = r5Raw(a, pl);
    return AGRP.map(([g, gs, L]) => {
      const rows = [];
      for (const [k, n, f5] of L) { const v = f5 ? (R && R[k] != null ? Math.round(R[k]) : null) : (typeof src[k] === 'number' ? A99(src[k]) : null); if (v != null) rows.push([k, n, Math.max(0, Math.min(99, v)), !!f5]); }
      const paths = g === '终结' ? finishPaths(rows) : [];
      const mean = rows.length ? Math.round(rows.reduce((t, x) => t + x[2], 0) / rows.length) : null;
      return [g, gs, paths[0]?.score ?? mean, rows, paths];
    });
  }
  PH.attrG = attrGroups; PH.attrGN = AGRP.map((g) => g[1]); PH.vcl = vcl;
  // 球员详情分页（参考 2K：概览 / 属性六大类 / 徽章四大类 / 动作与热区）；LB·RB 或点页签切换，右摇杆上下滚动
  const PK_TABS = [['ov', '概览'], ['at', '属性'], ['bd', '徽章'], ['mv', '动作 · 热区']];
  const BCAT = [['终结', ['acrobat', 'poster', 'launch', 'bully', 'dream', 'fakes']], ['投篮', ['limitless', 'deadeye', 'quick', 'clutch', 'fade', 'stepper', 'cs', 'pullup']], ['组织', ['ankle', 'tight', 'dimer', 'needle', 'bailout', 'breaker', 'postpm']], ['防守 / 篮板', ['rim', 'pick', 'clamps', 'motor', 'hustle', 'pogo', 'brick', 'dodger', 'intercept', 'anchor', 'chaser', 'boxout']]];
  let pkTab = 'ov';
  function pkTabStep(d) { const i = PK_TABS.findIndex((t) => t[0] === pkTab); pkTab = PK_TABS[(i + d + PK_TABS.length) % PK_TABS.length][0]; pkDetail(pkShown || pkSel); $('pk-detail').scrollTop = 0; PH.audio.play('ui'); }
  function pkDetail(key) {
    const el = $('pk-detail'), sc = key === pkShown ? el.scrollTop : 0; pkShown = key;
    if (key === 'random') { el.innerHTML = '<div class="pkd-h"><b>随机对手</b></div><p class="tnote">每局开赛重新抽一位（不会抽到你自己选的人，一轮之内不重复）。</p>'; return; }
    const a = GM.ARCH[key];
    const tm = a.team && GM.NBA[a.team], tmS = tm ? (a.team === 'LEG' ? PH.history.title(a) || '传奇' : tm.city + tm.name) + ' · ' : a.team === 'FA' ? '离队球员 · ' : PH.arcade.rookie(a) ? '新秀 · ' : '';
    let h = '<div class="pkd-h"><canvas class="pkf big" width="64" height="64"></canvas><div><b>' + a.full + '</b><span>' + tmS + a.pos + ' · ' + listedHeight(a) + ' 米 · ' + (a.num == null ? '号码待定' : a.num + ' 号') + '</span><span class="pkd-desc">' + a.desc + '</span></div><em class="' + vcl(a.ovr) + '">' + a.ovr + '<small>' + GM.TIERS[a.tier] + '</small></em></div>';
    const pt = PH.PT.of(a);
    h += '<p class="pkform" data-testid="ptype"><canvas width="' + PH.PT.SIZE + '" height="' + PH.PT.SIZE + '" data-ptype="' + pt.id + '" style="width:26px;height:26px;image-rendering:pixelated;vertical-align:middle"></canvas> <b>' + pt.name + '</b> · ' + (pt.desc || '') + '</p>';
    h += '<div class="pkd-tabs" data-testid="pk-tabs">' + PK_TABS.map((t) => '<button data-nonav="1" data-pkt="' + t[0] + '" class="' + (t[0] === pkTab ? 'on' : '') + '" data-testid="pkt-tab-' + t[0] + '">' + t[1] + '</button>').join('') + '<span class="pkd-lr">LB</span><span class="pkd-lr r">RB</span></div>';
    const bar = (n, v, tip) => { const cl = vcl(v); return '<div class="pkr"' + (tip ? ' title="' + tip + '"' : '') + '><span>' + n + '</span><i><s class="' + cl + '" style="width:' + v + '%"></s></i><b class="' + cl + '">' + v + '</b></div>'; };
    const AT = {}; GM.ATTRS.forEach((t) => { AT[t[0]] = t[2]; }); Object.assign(AT, R5TIP);
    const AG = attrGroups(a, a), bl = bList(a, true), have = {}; bl.forEach((x) => { have[x[0]] = x[1]; });
    if (pkTab === 'ov') {
      h += '<div class="pkov" data-testid="pk-ov">' + AG.map(([g, gs, v]) => '<div class="pko1"><span>' + g + '</span><b class="' + vcl(v) + '">' + v + '</b></div>').join('') + '</div>';
      h += '<h4>关键属性</h4><div class="pka pk-key-attrs">' + [['three','三分'],['mid','中投'],['lay','上篮'],['dunk','跑扣'],['hnd','控球'],['spd','速度'],['def','外防'],['blk','盖帽'],['stl','抢断'],['str','力量'],['oreb','进攻篮板'],['dreb','防守篮板']].map(([k,n]) => bar(n, A99(a[k]), AT[k])).join('') + '</div>';
      h += '<h4>全部徽章 · ' + bl.length + '</h4><div class="pkb pk-overview-badges">' + bl.map(([k,t]) => badgeHtml(k, false, t)).join('') + '</div>';
      { const F = GM.SF[a.form] || GM.SF.std, sp = GM.shotSpeedLabel(a), hi = F.blk <= 0.85 ? '高' : F.blk >= 1.1 ? '低' : '中'; h += '<p class="pkform">投篮包 <b>' + F.name + '</b>' + (a.lefty ? ' · 左手' : ' · 右手') + ' · 出手 ' + sp + ' · 出手点 ' + hi + ' · ' + GM.personalShot(a).rhythm + '</p>'; }
      { const K = GM.dunkPkg(a), N = { two: '双手', one: '单手', rimpull: '挂筐', reverse: '背扣', tomahawk: '战斧', poster: '隔扣', cock: '拉弓', windmill: '风车', '360': '360', glide: '滑翔', cradle: '摇篮', pump: '双抽', scissor: '剪刀腿', shaq: '大鲨鱼' }, L = Object.keys(N).filter((k) => K.S[k]).map((k) => N[k]);
        h += '<p class="pkform">扣篮包 <b>' + K.name + '</b> · ' + (L.length ? L.join(' / ') : '以上篮为主') + '</p>'; }
      { const ms = GM.moveSet({ r: a, arch: a }); h += '<p class="pkform">运球包 <b>' + ms.pk.name + '</b> · ' + ms.pk.desc + '。' + ms.pk.spin + '</p>'; }
      if (a.skill) h += '<div class="pks' + (GM.TIPS['sk-' + key] ? ' tip" data-ptip="sk-' + key + '" data-tn="必杀技 · ' + a.skill.name + '"' : '"') + '><div class="pks-h"><b>必杀技 · ' + a.skill.name + (GM.TIPS['sk-' + key] ? IC.svg('play', 'tpl') : '') + '</b><span>' + a.skill.en + '</span></div><p><em>条件</em>' + a.skill.cond + '</p><p><em>效果</em>' + a.skill.eff + '</p></div>';
      else h += '<div class="pks none"><p>只有球星有必杀技。</p></div>';
    } else if (pkTab === 'at') {
      h += '<div class="agrp" data-testid="pk-attrs">' + AG.map(([g, gs, v, L]) => '<div class="ag"><h4><span>' + g + '</span><b class="' + vcl(v) + '">' + v + '</b></h4><div class="pka">' + L.map((x) => bar(x[1] + (x[3] ? '<sup>5V5</sup>' : ''), x[2], AT[x[0]])).join('') + '</div></div>').join('') + '</div>';
    } else if (pkTab === 'bd') {
      const seen = {};
      h += '<div data-testid="pk-badges">' + BCAT.map(([cn, ks]) => { const own = ks.filter((k) => GM.BADGES[k] && have[k]); own.forEach((k) => { seen[k] = 1; }); return '<h4 class="pkbh"><span>' + cn + '</span><b>' + own.length + '</b></h4>' + (own.length ? '<div class="pkb">' + own.map((k) => badgeHtml(k, true, have[k])).join('') + '</div>' : '<p class="pkno">无</p>'); }).join('');
      const rest = Object.keys(have).filter((k) => !seen[k] && GM.BADGES[k]); if (rest.length) h += '<h4 class="pkbh"><span>其他</span><b>' + rest.length + '</b></h4><div class="pkb">' + rest.map((k) => badgeHtml(k, true, have[k])).join('') + '</div>';
      h += '</div>';
    } else {
      const ms = GM.moveSet({ r: a, arch: a }), chip = (x) => { const t = x[1] ? tg(x[4]) : 'X'; const tid = LTIP[x[3]] || x[3], tp = GM.TIPS[tid] ? ' data-ptip="' + tid + '" data-tn="' + x[0] + '"' : ''; return '<span class="mvc t' + t + (x[1] ? '' : ' no') + (tp ? ' tip' : '') + '"' + tp + ' title="' + (x[5] ? x[5] + ' · ' : '') + (x[1] ? '熟练度 ' + Math.round(x[4] * 99) : '需要 ' + x[2]) + (x[6] ? ' · ' + x[6] : '') + '">' + IC.svg(x[1] ? x[3] : 'lock') + x[0] + (x[1] ? '<sup>' + t + '</sup>' : '') + (tp ? IC.svg('play', 'tpl') : '') + '</span>'; };
      h += '<p class="pkform">运球包 <b>' + ms.pk.name + '</b> · ' + ms.pk.desc + '。' + ms.pk.spin + '</p>';
      h += '<div class="pkmv"><div><em>运球</em>' + ms.mv.map(chip).join('') + '</div><div><em>上篮</em>' + ms.lay.map(chip).join('') + '</div></div>';
      h += hzMap(a);
    }
    el.innerHTML = h; el.scrollTop = sc;
    const ptCanvas = el.querySelector('[data-ptype]');
    if (ptCanvas) PH.PT.draw(ptCanvas.getContext('2d'), pt.id, 0, 0);
    const fc = el.querySelector('canvas'); if (fc) portrait(fc, a, GM.TEAMS[pkSide]);
  }
  function pkMark() { $('pk-grid').querySelectorAll('.pkc').forEach((b) => b.classList.toggle('on', b.getAttribute('data-pk') === pkSel)); }
  // V3.2：按球队筛选（全部 = 按档位分组）
  let pkTeam = 'pro', kingFilters = false;
  const pkPositions = new Set();
  const PK_POSITIONS = { PG: '控球后卫', SG: '得分后卫', SF: '小前锋', PF: '大前锋', C: '中锋' };
  const PK_CONFERENCES = {
    '东部': ['BOS','NYK','BKN','PHI','TOR','CLE','IND','DET','CHI','MIL','ATL','MIA','ORL','CHA','WAS'],
    '西部': ['DEN','MIN','OKC','POR','UTA','GSW','LAC','LAL','PHX','SAC','DAL','HOU','MEM','NOP','SAS']
  };
  function playerPositions(a) {
    return String(a.pos || '').split(/[\/／、,，\s]+/).flatMap((p) => {
      if (p === '后卫') return ['PG', 'SG'];
      if (p === '前锋') return ['SF', 'PF'];
      return Object.keys(PK_POSITIONS).filter((k) => p === k || p === PK_POSITIONS[k]);
    });
  }
  function pkPositionChips() {
    $('pk-positions').innerHTML = '<span class="pk-pos-label">位置</span>' + Object.entries(PK_POSITIONS).map(([k, n]) => '<button class="pkt' + (pkPositions.has(k) ? ' on' : '') + '" data-pos="' + k + '" aria-pressed="' + pkPositions.has(k) + '" title="' + n + '">' + k + '</button>').join('');
  }
  function pkTeams() {
    const N = GM.NBA || {};
    const chip = (v, label, icon = '') => '<button class="pkt' + (pkTeam === v ? ' on' : '') + '" data-tm="' + v + '" data-testid="pkt-' + v + '" aria-pressed="' + (pkTeam === v) + '">' + icon + '<span>' + label + '</span></button>';
    const conferences = Object.entries(PK_CONFERENCES).map(([name, teams]) => '<div class="pk-conference" role="group" aria-label="' + name + '球队"><b>' + name + '</b><div class="pk-team-row">' + teams.filter((k) => N[k]).map((k) => chip(k, N[k].name, '<img src="assets/teams/' + k + '.svg" width="36" height="36" alt="">')).join('') + '</div></div>').join('');
    $('pk-teams').innerHTML = '<div class="pk-special">' + chip('pro', '现役') + chip('all', '全部') + (N.LEG ? chip('LEG', '传奇', '<span class="pk-legend-star" aria-hidden="true">★</span>') : '') + chip('rook', '新秀') + chip('FA', '离队') + '</div><div class="pk-conferences">' + conferences + '</div>';
    $('pk-teams').classList.add('pk-team-filters');
    $('pk-teams').classList.toggle('hidden', !Object.keys(N).length);
  }
  function pkMatches(a) {
    if (pkTeam === 'pro') return PH.history.active(a);
    if (pkTeam === 'LEG') return PH.history.legend(a);
    return pkTeam === 'all' || (pkTeam === 'rook' ? PH.arcade.rookie(a) : a.team === pkTeam);
  }
  const pkObserver = window.IntersectionObserver && new IntersectionObserver(entries => {
    for(const e of entries) if(e.isIntersecting) {
      const cv=e.target;
      portrait(cv, GM.ARCH[cv.parentElement.dataset.pk], GM.TEAMS[pkSide]);
      pkObserver.unobserve(cv);
    }
  }, {root:$('pk-grid'),rootMargin:'96px'});
  function pkFill() {
    const roster = GM.ROSTER.filter((k) => !pkPositions.size || playerPositions(GM.ARCH[k]).some((p) => pkPositions.has(p)));
    let gh = pkSide && pkSlot === null && !pkPositions.size && opts.mode !== 'train' ? pkCard('random') : '';
    if (pkTeam === 'all') { for (const t of Object.keys(GM.TIERS)) { const ks = roster.filter((k) => GM.ARCH[k].tier === t); if (ks.length) gh += '<div class="pk-tier t' + TT[t] + '"><i>' + TT[t] + '</i>' + GM.TIERS[t] + '</div>' + ks.map(pkCard).join(''); } }
    else gh += roster.filter((k) => pkMatches(GM.ARCH[k])).map(pkCard).join('');
    if (!gh) gh = '<p class="tnote">没有符合条件的球员</p>';
    $('pk-grid').innerHTML = gh; $('pk-grid').scrollTop = 0;
    pkObserver?.disconnect();
    $('pk-grid').querySelectorAll('canvas.pkf').forEach(cv => pkObserver ? pkObserver.observe(cv) : portrait(cv, GM.ARCH[cv.parentElement.dataset.pk], GM.TEAMS[pkSide]));
    pkMark();
  }
  $('pk-teams').addEventListener('click', (e) => { const b = e.target.closest('.pkt'); if (!b) return; pkTeam = b.getAttribute('data-tm'); $('pk-teams').querySelectorAll('.pkt').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); pkFill(); PH.audio.play('ui'); });
  $('pk-positions').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pos]'); if (!b) return;
    const p = b.getAttribute('data-pos');
    if (pkPositions.has(p)) pkPositions.delete(p); else pkPositions.add(p);
    b.classList.toggle('on', pkPositions.has(p)); b.setAttribute('aria-pressed', pkPositions.has(p));
    pkFill(); PH.audio.play('ui');
  });
  function closePicker(ok) {
    const prev = pickKey(pkSide, pkSlot);
    ok = ok && pkSel !== prev && PH.frontend.allowed(pkSide, pkSlot);
    if (ok) setPick(pkSide, pkSlot, pkSel);
    const id = pkSlot === null ? (pkSide ? 'pick1' : 'pick0') : 'pick3-' + pkSlot;
    pkSlot = null;
    show('picker', false); clearPf(); refreshMenu(); PH.audio.play('ui');
    if (ok) PH.frontend.selectionChanged();
    navSet($('menu'), $(id));
  }
  $('pk-grid').addEventListener('click', (e) => { const b = e.target.closest('.pkc'); if (!b) return; const k = b.getAttribute('data-pk'); if (k === pkSel && e.detail >= 2) { closePicker(true); return; } pkSel = k; pkMark(); pkDetail(k); PH.audio.play('ui'); });
  $('pk-grid').addEventListener('mouseover', (e) => { const b = e.target.closest('.pkc'); if (b) pkDetail(b.getAttribute('data-pk')); });
  $('pk-grid').addEventListener('mouseleave', () => pkDetail(pkSel));
  $('pk-ok').addEventListener('click', () => closePicker(true));
  $('pk-cancel').addEventListener('click', () => closePicker(false));
  for (const side of [0, 1]) {
    $('pick' + side).addEventListener('click', e => {
      const details = opts.mode === 'king' || e.target.closest('.fighter-figure,.fighter-name');
      if (details && GM.ARCH[pickKey(side, null)]) showPlayerDetail(opts.mode, side, e.currentTarget);
      else inlineTarget(side);
    });
  }
  let inlineSide = 0, inlineSlot = null;
  function showPlayerDetail(kind, i, opener) {
    const slot = kind === 't3' ? i : null, side = slot === null ? i : Number(i >= 3);
    const context = kind === 'king' ? '斗牛之王' : slot !== null ? '3V3 / ' + lobbySlotName(slot) :
      kind === 'train' ? '自由训练 / ' + (side ? '陪练' : '自己') :
      '1V1 / ' + (opts.mode === '2p' ? '玩家 ' + (side + 1) : side ? '对手' : '我方');
    const keys = kind === 't3' ? lobby3.map(s => s.arch) : kind === 'king' ? [] : [pickKey(0, null), pickKey(1, null)];
    PD.show(GM.ARCH[pickKey(side, slot)], side, context, opener, '返回选人', { keys });
  }
  function inlineTarget(side, slot = null) {
    if (!PH.frontend.allowed(side, slot)) return;
    if ($('menu').dataset.view === 'select' && $('menu').dataset.ma) { PH.matchSelect.target(slot ?? side, true); return; }
    inlineSide = side; inlineSlot = slot; renderInlinePicker();
    $('front-roster').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  // 斗牛之王的头像和立绘都是静帧。后台回收画布后，浏览器不会替我们重画。
  const kingFaces = new Set();
  let kingObserver, kingMarkup, kingFrame = 0, gridPage = 0, inlineScope = '';
  function inlineCards(keys) {
    if (keys.length <= 550) return keys.map(pkCard).join('');
    const pages = Math.ceil(keys.length / 150);
    gridPage = Math.min(gridPage,pages-1);
    const pager = '<div class="ma-pages"><button type="button" data-grid-step="-1" '+(!gridPage?'disabled':'')+'>上一页</button><span>'+(gridPage+1)+' / '+pages+'</span><button type="button" data-grid-step="1" '+(gridPage+1>=pages?'disabled':'')+'>下一页</button></div>';
    return pager + keys.slice(gridPage*150,(gridPage+1)*150).map(pkCard).join('') + pager;
  }
  function kingPortrait(cv) {
    const arch = GM.ARCH[cv.parentElement?.dataset.pk];
    if (arch && cv.isConnected) portrait(cv, arch, GM.TEAMS[opts.mode === 'king' ? 0 : inlineSide]);
  }
  function recoverKing() {
    if (kingFrame || document.hidden || opts.mode !== 'king' || screen !== 'menu') return;
    kingFrame = requestAnimationFrame(() => {
      kingFrame = 0;
      if (document.hidden || opts.mode !== 'king' || screen !== 'menu') return;
      const body = $('pick0').querySelector('.fighter-body'), a = GM.ARCH[pickKey(0, null)];
      if (body && a) R.playerPreview(body, a, 0, true);
      kingFaces.forEach(kingPortrait);
    });
  }
  function renderInlinePicker() {
    if (!$('front-roster')) return;
    const desk = $('menu').dataset.view === 'select' && $('menu').dataset.ma;
    PH.matchSelect.sync(desk);
    if (desk) { show('front-roster', false); return; }
    const t3 = opts.format === 't3';
    if (t3) {
      const own = room.role ? PH.frontend.mySeat() : localControlSlot();
      if (inlineSlot === null || !PH.frontend.allowed(inlineSide, inlineSlot)) inlineSlot = own >= 0 ? own : null;
      inlineSide = inlineSlot >= 3 ? 1 : 0;
    } else {
      inlineSlot = null;
      if (!PH.frontend.allowed(inlineSide, null)) inlineSide = room.role === 'guest' ? 1 : 0;
    }
    const shown = opts.format !== 't5' && (!t3 || inlineSlot !== null && PH.frontend.allowed(inlineSide, inlineSlot));
    show('front-roster', shown);
    if (!shown) { if (t3) lobbyCard(); return; }
    const king = opts.mode === 'king';
    if (king) inlineSide = 0;
    if (king !== kingFilters) {
      kingFilters = king; pkTeam = king ? 'all' : 'pro'; pkPositions.clear();
    }
    const current = pickKey(inlineSide, inlineSlot), dual = inlineSlot === null && dualSelect();
    const detail = $('front-player-detail'), heading = detail.parentElement;
    const next = $(king ? 'king-flow' : 'front-teams');
    if (heading.nextElementSibling !== next) next.before(heading);
    detail.hidden = !GM.ARCH[current];
    detail.textContent = '球员详情 ↗';
    $('front-roster-title').textContent = king ? (GM.ARCH[current]?.full || '已选') : dual ? 'P1 · P2' : inlineSlot === null ? (inlineSide ? 'P2' : 'P1') :
      (room.role === 'host' && inlineSlot !== PH.frontend.mySeat() ? '正在编辑 · ' : '') + lobbySlotName(inlineSlot);
    const curKeys = CUR.map((c) => { const e = $('front-roster').querySelector('.' + c); return e && ['pk', 'tm', 'pos'].map((a) => e.dataset[a] != null ? '[data-' + a + '="' + e.dataset[a] + '"]' : '').find(Boolean); });
    const conferenceScroll = Array.from($('front-teams').querySelectorAll('.pk-team-row'), (row) => row.scrollLeft);
    pkTeams(); pkPositionChips();
    $('front-teams').innerHTML = $('pk-teams').innerHTML.replace(/data-testid=/g, 'data-original-testid=');
    $('front-teams').querySelectorAll('.pk-team-row').forEach((row, i) => { row.scrollLeft = conferenceScroll[i] || 0; });
    $('front-positions').innerHTML = $('pk-positions').innerHTML;
    const classic = king && PH.arcade.classicTeam();
    $('king-classic').hidden = !classic || !!PH.arcade.normalize($('king-search').value);
    const scope = [opts.mode,pkTeam,classic,...pkPositions].join('|');
    if (scope !== inlineScope) { gridPage = 0; inlineScope = scope; }
    const keys = (classic ? PH.history.eraRoster(classic) : GM.ROSTER).filter((k) => { const a = GM.ARCH[k]; return (!king || PH.arcade.matches(a)) && (classic || pkMatches(a)) && (!pkPositions.size || playerPositions(a).some((p) => pkPositions.has(p))); });
    const grid = $('front-grid'), markup = ((inlineSide || dual) && inlineSlot === null && !room.role ? pkCard('random') : '') + inlineCards(keys) || '<p class="tnote">没有符合条件的球员，试试其他球队或位置。</p>';
    if (!king || kingMarkup !== markup) {
      kingObserver?.disconnect();
      kingFaces.clear();
      kingMarkup = king ? markup : null;
      grid.innerHTML = markup;
      for (const e of grid.querySelectorAll('.pkc')) {
        e.removeAttribute('data-testid');
        e.title = e.dataset.pk === 'random' ? '随机球星' : GM.ARCH[e.dataset.pk].full;
        const cv = e.querySelector('canvas');
        if (!cv) continue;
        if (kingObserver) kingObserver.observe(cv);
        else {
          if (king) kingFaces.add(cv);
          portrait(cv, GM.ARCH[e.dataset.pk], GM.TEAMS[inlineSide]);
        }
      }
    } else {
      const old = grid.querySelector('.pkc.on');
      if (old && old.dataset.pk !== current) {
        const a = GM.ARCH[old.dataset.pk];
        old.title = a.full;
        old.removeAttribute('aria-haspopup');
        old.querySelector('.pkp').innerHTML = a.pos + '<small class="pkh"> · ' + listedHeight(a) + '</small>';
      }
    }
    $('front-grid').querySelectorAll('.pkc').forEach((e) => { e.classList.toggle('on', !dual && e.dataset.pk === current); e.classList.toggle('p1on', dual && e.dataset.pk === opts.arch0); e.classList.toggle('p2on', dual && e.dataset.pk === opts.arch1); });
    if (king) PH.arcade.count(keys.length);
    const selected = king && $('front-grid').querySelector('.pkc.on');
    if (selected) {
      selected.querySelector('.pkp').textContent = '查看详情 ↗';
      selected.title = '查看' + GM.ARCH[current].full + '的球员详情';
      selected.setAttribute('aria-haspopup', 'dialog');
    }
    for (let i = 0; i < 2; i++) $('pick' + i).classList.toggle('on', inlineSlot === null && (dual || i === inlineSide));
    lobby3.forEach((s, i) => { const b = $('pick3-' + i), on = opts.format === 't3' && i === inlineSlot; if (b && b.parentNode.classList.contains('on') !== on) { b.parentNode.classList.toggle('on', on); figSel(b.querySelector('canvas'), on); } });
    curKeys.forEach((k, i) => { const e = k && $('front-roster').querySelector(k); if (e) e.classList.add(CUR[i]); });
    lobbyCard();
  }
  function installInlinePicker() {
    $('menu').querySelector('.menu-actions').insertAdjacentHTML('beforebegin', '<section id="front-roster" class="front-roster"><div class="front-target"><h3 id="front-roster-title" aria-live="polite">P1</h3><button type="button" id="front-player-detail" aria-haspopup="dialog">球员详情 ↗</button></div><div id="front-teams" class="pk-team-filters" role="group" aria-label="球队筛选"></div><div id="front-positions" role="group" aria-label="位置筛选（可多选）"></div><div id="front-grid" aria-label="可选球星"></div></section>');
    PH.arcade.init({
      filter: () => { gridPage=0; pkTeam = 'all'; pkPositions.clear(); renderInlinePicker(); },
      random: () => {
        const roster = $('front-grid').querySelectorAll('[data-pk]');
        if (!roster.length) return;
        const key = roster[Math.floor(Math.random() * roster.length)].dataset.pk;
        if (key !== opts.arch0) {
          setPick(0, null, key); refreshMenu(); PH.audio.play('ui');
          queueMicrotask(() => $('front-grid').querySelector('.pkc.on')?.scrollIntoView({block: 'nearest'}));
        }
      }
    });
    $('front-teams').onclick = (e) => { const b = e.target.closest('[data-tm]'); if (b) { pkTeam = b.dataset.tm; renderInlinePicker(); } };
    $('front-positions').onclick = (e) => { const b = e.target.closest('[data-pos]'); if (b) { const p = b.dataset.pos; if (pkPositions.has(p)) pkPositions.delete(p); else pkPositions.add(p); renderInlinePicker(); } };
    if (window.IntersectionObserver) kingObserver = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting || !target.isConnected) kingFaces.delete(target);
        else { kingFaces.add(target); kingPortrait(target); }
      }
    }, { root: $('front-grid'), rootMargin: '160px 0px' });
    document.addEventListener('visibilitychange', recoverKing);
    window.addEventListener('pageshow', recoverKing);
    window.addEventListener('focus', recoverKing);
    $('menu').addEventListener('contextrestored', e => {
      if (e.target.matches('#front-grid canvas, #pick0 .fighter-body')) recoverKing();
    }, true);
    $('front-grid').onclick = (e) => {
      const step = e.target.closest('[data-grid-step]');
      if (step) {
        gridPage += Number(step.dataset.gridStep);
        renderInlinePicker();
        $('front-grid').scrollTop = 0;
        $('front-grid').querySelector('[data-pk]')?.focus({preventScroll:true});
        return;
      }
      const b = e.target.closest('[data-pk]'), side = b && b.dataset.pk === 'random' ? 1 : inlineSide; if (!b || !PH.frontend.allowed(side, inlineSlot)) return;
      const prev = pickKey(side, inlineSlot);
      if (b.dataset.pk === prev) {
        if (opts.mode === 'king') showPlayerDetail('king', 0, b);
        return;
      }
      const keepFocus = opts.mode === 'king' && document.activeElement === b;
      setPick(side, inlineSlot, b.dataset.pk);
      PH.frontend.selectionChanged(); refreshMenu(); PH.audio.play('ui');
      if (keepFocus) $('front-grid').querySelector('.pkc.on')?.focus({ preventScroll: true });
    };
    $('front-player-detail').onclick = e => showPlayerDetail(
      inlineSlot !== null ? 't3' : opts.mode, inlineSlot ?? inlineSide, e.currentTarget);
  }
  // 选人界面会动的人物：所有人随机轮播招牌动作 / 庆祝（按球衣号错开节奏，不一起做），选中的面向镜头，其余人微微侧身
  const FIG_MOVE = 2.3, FIG_REST = 0.7, figs = new Map(), figT0 = {};
  const FIG_REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
  const FIG_BUST_TIME = 1.48, FIG_BUST_ALTS = ['clap', 'point', 'chest', 'shimmy', 'cool', 'shrug'];
  const FIG_BUST_MOVES = new Set(FIG_BUST_ALTS.concat(['night', 'crown', 'watch', 'shush', 'flex', 'wag']));
  let figRaf = 0, figLast = 0;
  function figMoves(a) {
    const L = [GM.ISIG[a.key], GM.SIG_CEL[a.key]].concat(GM.CELS[a.key] || [], (GM.IWALK[a.key] || []).slice(1)).filter(Boolean);
    return [...new Set(L.length ? L : GM.INTRO_TIERS[a.tier === 'star' ? 2 : a.tier === 'mid' ? 1 : 0])].slice(0, 3);
  }
  function bustMoves(a) {
    const i = ((Number(a.num) || 0) + a.key.charCodeAt(0)) % FIG_BUST_ALTS.length;
    const moves = [GM.SIG_CEL[a.key], GM.ISIG[a.key], ...(GM.CELS[a.key] || [])].filter(k => FIG_BUST_MOVES.has(k));
    return [...new Set(moves.concat([FIG_BUST_ALTS[i], FIG_BUST_ALTS[(i + 3) % FIG_BUST_ALTS.length]]))].slice(0, 3);
  }
  function bustPose(f, now, chosen, still) {
    if (still) return GM.showPose();
    // 离开视口一段时间后重新错峰，避免回到页面时六个人一起补播。
    if (now - f.lastBust > 1600) {
      f.bustAt = -Infinity; f.bustDue = now + 540 + 520 * f.index;
    }
    f.lastBust = now;
    const playing = now - f.bustAt < FIG_BUST_TIME * 1000;
    if ((!playing && chosen && !f.chosen) || now >= f.bustDue) {
      f.bustMove = f.moves[f.bustCount++ % f.moves.length];
      f.bustAt = now; f.bustDue = now + (chosen ? 5200 : 6800) + 185 * f.index + 220 * (f.bustCount % 3);
    }
    f.chosen = chosen;
    const elapsed = (now - f.bustAt) / 1000, move = elapsed < FIG_BUST_TIME ? f.bustMove : null;
    const pose = R.cardPose(move, elapsed, FIG_BUST_TIME, f.draft);
    const ph = now / 1000 * 1.8 + f.ph;
    pose.bob += 0.013 * Math.sin(ph); pose.tilt += 0.024 * Math.sin(ph * 0.7);
    pose.lean += 0.014 * Math.cos(ph);
    return pose;
  }
  function figDraw(cv, f, now) {
    if (f.bust) {
      const still = FIG_REDUCED.matches, t = now / 1000, chosen = f.draft ? f.card.matches(':hover,:focus-within') : f.card.classList.contains('ma-editing');
      const facing = chosen || f.card.matches(':hover');
      const pose = bustPose(f, now, chosen, still);
      const angle = (facing ? 0 : f.side ? -0.34 : 0.34) + (facing ? 0.09 : 0.17) * Math.sin(t * 1.1 + f.ph);
      f.turn = still ? (f.side ? -0.28 : 0.28) : f.turn + (angle - f.turn) * 0.22;
      f.still = still;
      R.playerShow(cv, f.arch, f.side, pose, f.turn * (f.draft ? 0.24 : 0.4), f.room, !f.draft);
      return;
    }
    const cyc = FIG_MOVE + FIG_REST + (f.ph % 1.1), e = (now - f.t0) / 1000, n = Math.floor(e / cyc), u = e - n * cyc;
    const ty = u < FIG_MOVE ? f.moves[n % f.moves.length] : null, pose = GM.showPose(ty, u, FIG_MOVE);
    pose.bob += 0.006 * Math.sin(now / 420 + f.ph);
    f.turn += ((f.sel ? 0.1 * Math.sin(now / 900) : f.side ? -0.4 : 0.4) - f.turn) * 0.16;
    R.playerShow(cv, f.arch, f.side, pose, f.turn, f.room);
  }
  function figTick(now) {
    figRaf = 0; let live = false, drewFull = false;
    const busts = screen === 'menu' && !document.hidden && !PD.root() && ['picker', 'pause', 'help'].every(id => $(id).classList.contains('hidden'));
    for (const [cv, f] of figs) {
      if (!cv.isConnected) { if (f.bust) figVisibility?.unobserve(cv); figs.delete(cv); continue; }
      if (!cv.offsetParent || f.bust && (!busts || !f.visible || FIG_REDUCED.matches && f.still)) continue;
      live = true;
      if (f.bust) {
        if (now < f.next && !(FIG_REDUCED.matches && !f.still)) continue;
        figDraw(cv, f, now);
        const step = f.card.classList.contains('ma-editing') ? 40 : 54;
        f.next = Math.max(now, f.next + step);
      } else if (now - figLast >= 30) { figDraw(cv, f, now); drewFull = true; }
    }
    if (drewFull) figLast = now;
    if (!figs.size) return;
    if (live) figRaf = requestAnimationFrame(figTick); else figRaf = setTimeout(() => { figRaf = requestAnimationFrame(figTick); }, 400);
  }
  // 用浏览器视口同时覆盖菜单内的滚动卡片与置顶的选秀对话框。
  const figVisibility = window.IntersectionObserver ? new IntersectionObserver(entries => {
    for (const e of entries) {
      const f = figs.get(e.target); if (f) f.visible = e.isIntersecting;
      if (!e.target.isConnected) figVisibility.unobserve(e.target);
    }
  }) : null;
  function figSet(cv, a, side, sel, room, bustIndex = -1, draft = false) {
    const now = performance.now(), old = figs.get(cv), ph = (a.num || 0) * 1.7 + (side ? 2.3 : 0), f = { arch: a, side, sel, room, moves: figMoves(a), t0: now - (old ? now - old.t0 : (ph * 977) % 2600), ph, turn: old ? old.turn : sel ? 0 : side ? -0.4 : 0.4 };
    if (bustIndex >= 0) {
      Object.assign(f, { bust: true, draft, card: cv.closest(draft ? '.mg-card,.cc-draft-cell' : 'button'), index: bustIndex, next: now + 20 + bustIndex * 8, visible: !figVisibility,
        moves: bustMoves(a), lastBust: now, bustAt: -Infinity, bustDue: now + 980 + 670 * bustIndex, bustCount: 0, chosen: false });
      figVisibility?.observe(cv);
    }
    figs.set(cv, f); figDraw(cv, f, now);
    if (!figRaf) figRaf = requestAnimationFrame(figTick);
  }
  function figSel(cv, sel) { const f = cv && figs.get(cv); if (f && f.sel !== sel) { f.sel = sel; if (sel) f.t0 = performance.now(); } }
  // 两个选秀界面共用选人动画时钟。封卡不绘制，揭牌后再开始本人的动作。
  PH.draftFigures = {
    mount(root) {
      root.querySelectorAll('.mg-card:not([data-state=sealed]),.cc-draft-cell').forEach((card, i) => this.reveal(card, i));
    },
    reveal(card, i = 0) {
      const cv = card.querySelector('canvas[data-gm-figure],canvas[data-draft-face]');
      if (!cv || figs.has(cv) || card.dataset.state === 'sealed') return;
      const a = GM.ARCH[cv.dataset.gmFigure || cv.dataset.draftFace];
      if (a) figSet(cv, a, 0, false, 1.12, i, true);
    },
    stop(root) {
      for (const [cv,f] of figs) if (f.draft && root.contains(cv)) {
        figVisibility?.unobserve(cv);
        figs.delete(cv);
      }
    }
  };
  // 先给入场的两句留出带宽，整场语音在后台准备。
  function voWarm() {
    const players = G.players, keys = players.map((p) => p.arch.key), I = G.intro;
    const court = () => {
      if (G.players !== players) return;
      PH.audio.warmOutcomeVoices?.(keys);
      const me = G.mode === 't3' && players[localSlot];
      if (me) PH.audio.warmPickVoices?.(players.filter((p) => p.tm === me.tm).map((p) => p.arch.key));
    };
    if (G.mode === 't3' && I?.voReady) {
      let done = false;
      const warm = () => {
        if (done || G.players !== players) return;
        done = true; PH.audio.voPreload(keys, false, 'low'); court();
      };
      I.voReady.then(warm, warm); setTimeout(warm, 2200);
    } else { PH.audio.voPreload(keys); court(); }
  }
  function pickBtn(id, key, side = id === 'pick0' ? 0 : 1, t3 = false) {
    const el = $(id);
    if (t3) {
      const a = GM.ARCH[key], k = key + ':' + side, local = $('menu').dataset.ma === 't3';
      const variant = local ? 'desk' : 'stage';
      if (el.dataset.k === k && el.dataset.variant === variant) return;
      el.dataset.k = k; el.dataset.variant = variant;
      const focused = el.classList.contains('pf');
      el.className = 'pick ' + vcl(a.ovr) + (focused ? ' pf' : '');
      if (local) {
        const i = Number(id.slice(6));
        el.innerHTML = '<span class="l3-view" aria-hidden="true"><canvas class="l3-avatar" width="128" height="116"></canvas></span><span class="l3-plate"><small class="l3-seat-no">' +
          (i % 3 + 1) + ' 号位</small><span class="pk-n">' + a.full + '</span>' + positionBadge(a, true) + '</span><strong class="l3-ovr" aria-label="总评 ' + a.ovr + '">' + a.ovr + '</strong>' +
          '<span class="l3-selected" aria-hidden="true">选中</span>';
        figSet(el.querySelector('canvas'), a, side, false, 0, i);
        return;
      }
      el.removeAttribute('aria-pressed');
      el.innerHTML = '<canvas class="team-body" width="300" height="330" aria-hidden="true"></canvas><span class="l3-plate"><strong class="' + vcl(a.ovr) + '" aria-label="总评 ' + a.ovr + '">' + a.ovr + '</strong><span class="pk-n">' + a.full + '</span>' + positionBadge(a) + '</span>';
      figSet(el.querySelector('canvas'), a, side, el.parentNode.classList.contains('on'), 0);
      return;
    }
    if (key === 'random') {
      el.className = 'pick fighter-pick fighter-random'; el.setAttribute('aria-label', 'P2 随机球星，更换球员');
      if ($('menu').dataset.ma === 'duel') {
        // 未开封的球星卡是独立美术，不画成失去颜色的已选球员。
        const pack = '<svg class="ma-seal" aria-hidden="true" viewBox="0 0 80 106" shape-rendering="crispEdges">' +
          '<path fill="#493f31" d="M11 7h64v5h4v90h-4v4H11z"/><path fill="#d4a95a" d="M6 1h62v4h5v92h-4v4H6v-4H1V5h5z"/><path fill="#283841" d="M7 5h59v4h3v83h-4v5H8v-4H5V9h2z"/>' +
          '<path fill="#bd9857" d="M10 12h13v2H12v8h-2zm43 0h11v10h-2v-8h-9zM10 78h2v9h11v2H10zm52 0h2v11H53v-2h9z"/><path fill="#e1bd70" d="M28 16h2v4h-2zm4 0h10v2H32zm12 0h2v4h-2z"/>' +
          '<path fill="#d0aa62" d="M25 29h7v4h10v-4h7v5h3v7h4v9h-5v24H23V50h-5v-9h4v-7h3z"/><path fill="#405058" d="M27 32h3v4h14v-4h3v7h3v5h3v3h-5v24H26V47h-5v-3h3v-5h3z"/>' +
          '<path fill="#f6d27d" d="M31 44h12v3h3v8h-3v3h-4v4h-5v-7h5v-3h2v-4h-7v3h-5v-4h2zm3 20h5v5h-5z"/>' +
          '<path fill="#d0aa62" d="M23 83h2v6h-2zm4 0h4v6h-4zm6 0h1v6h-1zm3 0h3v6h-3zm5 0h2v6h-2zm4 0h1v6h-1zm3 0h4v6h-4z"/></svg>';
        el.innerHTML = '<span class="fighter-label">P2</span><span class="fighter-name"><span class="pk-n">随机球星</span></span><span class="pk-s">专属球星卡 · 未揭晓</span><span class="fighter-figure">' + pack + '</span><span class="ma-random-text"><b>开球揭晓</b><span>从名单中指定球员，或留给抽签。</span></span>';
      } else {
        el.innerHTML = '<span class="fighter-figure"><span class="fighter-question">?</span><span class="fighter-ring"></span></span><span class="fighter-info"><span class="fighter-label">P2</span><span class="pk-n">随机球星</span></span>';
      }
      return;
    }
    const a = GM.ARCH[key];
    el.className = 'pick ' + vcl(a.ovr); el.innerHTML = '<canvas class="pkf" width="32" height="32"></canvas><span class="pk-n">' + a.full + ' <small>' + a.ovr + '</small></span>' + (t3 ? positionBadge(a) : '<span class="pk-s">' + (a.skill ? '必杀技 · ' + a.skill.name : a.pos + ' · ' + GM.TIERS[a.tier]) + '</span><span class="pk-c">更换</span>');
    if (!t3) {
      el.classList.add('fighter-pick');
      const king = opts.mode === 'king' && !side;
      el.setAttribute('aria-label', king ? '查看' + a.full + '的球员详情' : 'P' + (side + 1) + ' ' + a.full + '，更换球员');
      if (king) el.setAttribute('aria-haspopup', 'dialog');
      else el.removeAttribute('aria-haspopup');
      const training = opts.mode === 'train', label = king ? '球员详情 ↗' : training ? (side ? '陪练球员' : '练习球员') : 'P' + (side + 1);
      el.innerHTML = '<span class="fighter-figure"><span class="fighter-number">' + (a.num ?? '') + '</span><canvas class="fighter-body" width="300" height="440" aria-label="' + a.full + '全身像"></canvas><span class="fighter-ring"></span></span>' +
        '<span class="fighter-info"><span class="fighter-label">' + label + (training && side && TR.role === 'off' && TR.dummy === 'none' ? '<small>本次不出场</small>' : '') + '</span><span class="fighter-name"><span class="pk-n">' + a.full + '</span><strong class="' + vcl(a.ovr) + '" aria-label="总评 ' + a.ovr + '">' + a.ovr + '</strong></span>' +
        '<span class="pk-s">' + a.pos + ' · ' + listedHeight(a) + ' 米' + (a.num == null ? '' : ' · #' + a.num) + '</span>' +
        '<span class="fighter-stats">' + FIG_STATS.map(([k,n]) => '<span class="' + vcl(A99(a[k])) + '">' + n + '<b>' + A99(a[k]) + '</b><i style="--pct:' + A99(a[k]) + '%"></i></span>').join('') + '</span>' +
        '<span class="fighter-badges">' + bList(a, true).map(([k,t]) => '<span title="' + GM.BADGES[k].desc + '">' + bHex(k,t) + GM.BADGES[k].name + '</span>').join('') + '</span></span>';
      const desk = $('menu').dataset.ma;
      if (opts.format === 'king' || (desk && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) R.playerPreview(el.querySelector('canvas'), a, side);
      else { const cv = el.querySelector('canvas'), was = figT0[id]; figSet(cv, a, side, true, desk ? 1.23 : 1.36); if (was && was.k === key) figs.get(cv).t0 = was.t0; else figT0[id] = { k: key, t0: figs.get(cv).t0 }; }
    }
  }
  // 3V3 选中位置的球员属性卡：总评、位置身高、八项能力条和徽章
  function lobbyCard() {
    const el = $('lobby3-card'), slot = lobby3[inlineSlot], a = slot && GM.ARCH[slot.arch];
    if (!el) return;
    if (opts.format !== 't3' || !a) { el.innerHTML = ''; delete el.dataset.k; return; }
    const k = a.key + ':' + inlineSlot;
    if (el.dataset.k === k) return;
    el.dataset.k = k; el.dataset.side = inlineSlot < 3 ? 'home' : 'away';
    el.innerHTML = '<div class="l3c-id"><small>' + lobbySlotName(inlineSlot) + '</small><span class="l3c-name"><strong class="' + vcl(a.ovr) + '" aria-label="总评 ' + a.ovr + '">' + a.ovr + '</strong><b>' + a.full + '</b></span><span class="l3c-sub">' + a.pos + ' · ' + listedHeight(a) + ' 米' + (a.num == null ? '' : ' · #' + a.num) + '</span></div>' +
      '<div class="fighter-stats l3c-stats">' + FIG_STATS.map(([s, n]) => '<span class="' + vcl(A99(a[s])) + '">' + n + '<b>' + A99(a[s]) + '</b><i style="--pct:' + A99(a[s]) + '%"></i></span>').join('') + '</div>' +
      '<div class="fighter-badges l3c-badges">' + bList(a, true).map(([b, t]) => '<span title="' + GM.BADGES[b].desc + '">' + bHex(b, t) + GM.BADGES[b].name + '</span>').join('') + '</div>';
  }
  const lobbySlotName = (i) => team3Name(i >= 3) + ' ' + (i % 3 + 1) + ' 号位';
  function lobbySlotRole(i) {
    const b = $('role3-' + i), status = $('state3-' + i), s = PH.frontend.seat(i);
    const local = $('menu').dataset.ma === 't3';
    const showRole = !local || control3 === 'role';
    const move = PH.frontend.moveAction(i), take = $('sit3-' + i), decline = $('decline3-' + i);
    show(take.id, !!move); show(decline.id, move?.kind === 'accept');
    take.disabled = !move || PH.frontend.moving();
    decline.disabled = move?.kind !== 'accept' || PH.frontend.moving();
    if (move) {
      take.dataset.action = move.kind; take.textContent = move.label;
      take.title = move.label + ' · ' + lobbySlotName(i) + '（带上当前球员）';
      take.setAttribute('aria-label', take.title);
      decline.setAttribute('aria-label', '拒绝与' + lobbySlotName(i) + '换位');
    }
    show(b.id, showRole); b.disabled = !s.toggle || !showRole;
    b.dataset.role = s.role; b.textContent = local ? (s.role === 'human' ? '主控' : '设为主控') : s.label;
    if (local) b.setAttribute('aria-pressed', String(s.role === 'human')); else b.removeAttribute('aria-pressed');
    status.textContent = s.status; status.dataset.state = s.state || ''; show(status.id, !!s.status);
    const action = s.toggle ? (room.role ? (s.role === 'waiting' ? '，切换为电脑' : '，开放给真人') : '，切换控制球员') : '';
    b.title = lobbySlotName(i) + '：' + s.label + (s.status ? ' · ' + s.status : '') + action;
    b.setAttribute('aria-label', local ? lobbySlotName(i) + ' · ' + GM.ARCH[lobby3[i].arch].name + ' · ' + b.textContent : b.title);
  }
  function refreshLobby() {
    lobby3.forEach((slot, i) => {
      const id = 'pick3-' + i;
      const a = GM.ARCH[slot.arch];
      pickBtn(id, slot.arch, i < 3 ? 0 : 1, true);
      $(id).setAttribute('aria-label', lobbySlotName(i) + '：' + a.name + '，' + a.pos + '，更换球员');
      lobbySlotRole(i);
    });
    lobbyCard();
  }
  lobby3.forEach((slot, i) => {
    const side = i < 3 ? 0 : 1, team = $(side ? 'lobby3-away' : 'lobby3-home');
    team.insertAdjacentHTML('beforeend', '<div class="lobby3-slot"><button type="button" id="pick3-' + i + '"></button><button type="button" class="lobby3-role" id="role3-' + i + '"></button><small class="lobby3-state hidden" id="state3-' + i + '"></small><div class="lobby3-moves"><button type="button" class="lobby3-move hidden" id="sit3-' + i + '"></button><button type="button" class="lobby3-move hidden" id="decline3-' + i + '">拒绝</button></div></div>');
    $('pick3-' + i).addEventListener('click', () => inlineTarget(side, i));
    $('sit3-' + i).addEventListener('click', () => PH.frontend.requestSeat(i));
    $('decline3-' + i).addEventListener('click', () => PH.frontend.requestSeat(i, true));
    $('role3-' + i).addEventListener('click', () => {
      if (!PH.frontend.seat(i).toggle) return;
      if (!room.role) { setHuman3(i); if ($('menu').dataset.ma === 't3') PH.matchSelect.sync('t3'); }
      else {
        const s = lobby3[i]; s.role = s.role === 'waiting' ? 'cpu' : 'waiting';
        lobbySlotRole(i); roomStatus(); PH.frontend.changed();
      }
      PH.audio.play('ui');
    });
  });
  $('ma-t3-control').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || $('menu').dataset.ma !== 't3') return;
    if (b.id === 'ma-t3-side' && control3 === 'team') team3Side = 1 - localTeamSide();
    else if (!setControl3(b.dataset.control3)) return;
    refreshMenu(); PH.audio.play('ui');
  });
  // 主控和正在换人的位置分别选择，红蓝两队都能控制。
  function setHuman3(i) {
    const prev = lobby3.findIndex((s) => s.role === 'human');
    if (prev === i) return;
    if (prev >= 0) { lobby3[prev].role = 'cpu'; lobbySlotRole(prev); }
    lobby3[i].role = 'human'; lobbySlotRole(i); roomStatus(); PH.frontend.changed();
  }
  // 随机阵容：给一队的三个位置各抽一人（后卫 / 锋线 / 内线各一），不和场上其他人重复
  const LOBBY3_POS = ['后卫', '锋线', '内线'];
  function randomTeam3(side) {
    const slots = [0, 1, 2].map((k) => side * 3 + k).filter((i) => PH.frontend.allowed(side, i));
    if (!slots.length) return;
    const used = new Set(lobby3.filter((s, i) => !slots.includes(i)).map((s) => s.arch));
    const pick = (L) => L[(Math.random() * L.length) | 0];
    for (const i of slots) {
      const free = GM.featuredRoster.filter((k) => !used.has(k)), fresh = free.filter((k) => k !== lobby3[i].arch);
      const pool = fresh.length ? fresh : free, pos = pool.filter((k) => PH.T3.position(GM.ARCH[k]) === LOBBY3_POS[i % 3]);
      lobby3[i].arch = pick(pos.length ? pos : pool); used.add(lobby3[i].arch);
    }
    PH.frontend.selectionChanged(); refreshMenu(); PH.audio.play('ui');
  }
  [0, 1].forEach((side) => {
    const h = $(side ? 'lobby3-away' : 'lobby3-home').querySelector('h3');
    h.insertAdjacentHTML(side ? 'afterbegin' : 'beforeend', '<button type="button" class="lobby3-rand" id="rand3-' + side + '" data-testid="lobby3-random-' + (side ? 'away' : 'home') + '" title="随机填满' + (side ? '红队' : '蓝队') + '三个位置" aria-label="' + (side ? '红队' : '蓝队') + '随机阵容">随机</button>');
    $('rand3-' + side).addEventListener('click', () => randomTeam3(side));
  });
  function menuStatus(text) {
    $('menu-status').textContent = text; show('menu-status', !!text);
  }
  // Room failures that land on a screen where #menu-status is not visible (home view, or mid-match in 3V3).
  let netToastT = 0;
  function netToast(text) {
    let el = $('net-toast');
    if (!el) { el = document.createElement('div'); el.id = 'net-toast'; el.className = 'net-toast hidden'; el.setAttribute('role', 'alert'); document.body.appendChild(el); }
    el.textContent = text; show('net-toast', true);
    clearTimeout(netToastT); netToastT = setTimeout(() => show('net-toast', false), 8000);
  }
  function roomStatus() {
    if (room.role === 'host' && room.code) menuStatus('公开房间 · ' + (1 + room.links.size) + (opts.mode === 't3' ? ' / 6 真人 · 未入座由电脑补齐' : ' 人在房间 · ' + (room.links.size ? '选好球星即可开始' : '等待球友加入')));
    else if (!room.role) menuStatus('');
  }
  const NET_STATE = ['time', 'phase', 'phaseT', 'score', 'stats', 'target', 'shotClock', 'glen', 'gclock', 'sd', 'mp', 'needClear', 'poss', 'off', 'winner',
    'ball', 'banner', 'floats', 'fx', 'net', 'focus', 'camK', 'cz', 'cutin', 'hero', 'bpops', 'spops', 'lastShot', 'hzV', 'clearOk', 'clearPing', 'ft', 'pickAsk', 'teamAsk', 'defCall', 'courtTalk'];
  const ROOM_INTRO_WAIT = 20000;
  const roomIntro = { done: new Set(), until: 0, sent: false };
  function resetRoomIntro() { roomIntro.done.clear(); roomIntro.until = 0; roomIntro.sent = false; }
  function roomIntroDone(msg, slot) { if (room.role === 'host' && room.active && room.links.has(slot) && msg.round === matchConfig?.introRound) roomIntro.done.add(slot); }
  function roomIntroEnd(explicit) {
    if (!room.active || !matchConfig) return true;
    if (room.role === 'guest') {
      if (!roomIntro.sent) { roomIntro.sent = true; rooms.introDone(matchConfig.introRound); }
      return true;
    }
    if (room.role !== 'host' || explicit || [...room.links.keys()].every((slot) => roomIntro.done.has(slot))) return true;
    if (!roomIntro.until) roomIntro.until = performance.now() + ROOM_INTRO_WAIT;
    return performance.now() >= roomIntro.until;
  }
  GM.introEndGate = roomIntroEnd;
  const roomAudio = [], roomParticles = [];
  let netInterp = null, netArrivals = [];
  function resetRoomAudio() {
    roomAudio.length = roomParticles.length = 0;
    GM.roomParticles.setSink(room.role === 'host' && room.active && room.fxRound ? event => {
      if (room.links.size && !G.intro) roomParticles.push(event);
    } : null);
    GM.setAudioSink(room.role === 'host' && room.active ? (...event) => {
      if (room.links.size) roomAudio.push(event);
    } : null);
  }
  function roundNet(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? (Number.isInteger(v) ? v : Math.round(v * 1000) / 1000) : 0;
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(roundNet);
    const out = {};
    for (const k in v) if (Object.hasOwn(v, k)) out[k] = roundNet(v[k]);
    return out;
  }
  function roomSnapshot() {
    const state = {};
    for (const key of NET_STATE) {
      const value = G[key];
      if (key === 'fx' && room.fxRound && value) {
        const { parts, confetti, ...rest } = value;
        state.fx = roundNet(rest);
      } else state[key] = roundNet(key === 'hzV' && value ? { z: value.z, l: value.l } : value);
    }
    state.players = G.players.map(({ opp, arch, team, b5in, r, col, ai, prev, headScreen, rBase, id, tm, tendency, ring, sty, ...p }) => {
      const out = roundNet(p);
      out.oppId = opp ? opp.id : -1;
      return out;
    });
    if (!room.fxRound && roomAudio.length) state.audio = roomAudio.splice(0);
    return state;
  }
  // Delta snapshots: the first NET_REPEAT packets and every NET_KEYFRAME-th are full keyframes (a lost first one
  // cannot stall kickoff), otherwise only keys (top-level and per player) that
  // changed within the last NET_REPEAT packets, so a lost unreliable packet is covered by the next ones. The guest
  // merges onto its last state. Halves a 1V1 snapshot (~2/3 off in 3V3); with the TURN stride, ~1.4 Mbps becomes ~0.5 Mbps.
  const NET_KEYFRAME = 45, NET_REPEAT = 6;
  let netTx = null, netRx = null;
  function netDelta(state, delta) {
    const tx = netTx && netTx.players === state.players.length ? netTx : (netTx = { n: 0, players: state.players.length, top: new Map(), pl: [] });
    const n = ++tx.n, full = !delta || n <= NET_REPEAT || n % NET_KEYFRAME === 1;
    const pick = (seen, k, v, out) => {
      const j = v === undefined ? '\u0000' : JSON.stringify(v);
      let e = seen.get(k);
      if (!e || e.j !== j) seen.set(k, e = { j, at: n });
      if (full || n - e.at < NET_REPEAT) { out[k] = v; return v === undefined; }
      return false;
    };
    // Keys that vanished count as a change to undefined, so a later reappearance with the old value is resent.
    const vanish = (seen, obj, mark) => { for (const k of seen.keys()) if (!(k in obj)) mark(k); };
    const out = {}, gone = [];
    for (const k in state) if (k !== 'players' && k !== 'audio' && pick(tx.top, k, state[k], out)) gone.push(k);
    vanish(tx.top, state, (k) => { if (pick(tx.top, k, undefined, out)) gone.push(k); delete out[k]; });
    out.players = state.players.map((p, i) => {
      const seen = tx.pl[i] || (tx.pl[i] = new Map()), o = {};
      for (const k in p) pick(seen, k, p[k], o);
      vanish(seen, p, (k) => { pick(seen, k, undefined, o); delete o[k]; });
      return o;
    });
    if (state.audio) out.audio = state.audio;
    if (!full) { out.dl = 1; if (gone.length) out.gone = gone; }
    return out;
  }
  function netMerge(state) {
    if (!state || !Array.isArray(state.players)) return state;
    const { dl, gone, audio, ...rest } = state;
    let merged;
    if (!dl) merged = rest;
    else if (!netRx || netRx.players.length !== rest.players.length) return audio ? { audio } : null;
    else {
      merged = { ...netRx, ...rest, players: rest.players.map((p, i) => ({ ...netRx.players[i], ...p })) };
      if (Array.isArray(gone)) for (const k of gone) if (NET_STATE.includes(k)) merged[k] = undefined;
    }
    netRx = merged;
    const copy = structuredClone(merged);
    if (audio) copy.audio = audio;
    return copy;
  }
  // TURN leg transport for the HUD: TCP/TLS means head-of-line blocking; 对方 = only the other player relays.
  const netRelayProto = (proto) => proto === 'peer' ? '·对方' : proto ? '·' + proto.toUpperCase() : '';
  function captureNetPose() {
    return {
      phase: G.phase,
      t: G.time * 1000,
      players: G.players.map((p) => ({ x: p.x, y: p.y, z: p.z, face: p.face, handX: p.handX, runPh: p.runPh, drib: p.drib, animT: p.animT, pose: p.pose, grip: p.grip })),
      ball: G.ball ? { x: G.ball.x, y: G.ball.y, z: G.ball.z, spin: G.ball.spin, state: G.ball.state, holder: G.ball.holder } : null,
      focus: G.focus ? { cx: G.focus.cx, cy: G.focus.cy } : null,
    };
  }
  function lerpNum(a, b, t) { return Number.isFinite(a) && Number.isFinite(b) ? a + (b - a) * t : b; }
  function lerpAngle(a, b, t) {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return b;
    let d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    else if (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }
  function pushGuestPose(to, now) {
    const S = netInterp, last = S?.frames.at(-1);
    const sent = to.t - last?.t, elapsed = now - (S?.recv ?? now);
    if (!last || last.phase !== to.phase || last.players.length !== to.players.length || !Number.isFinite(sent) ||
      sent < 0 || sent > 240 || elapsed > 500) {
      netInterp = { frames: [to], cursor: to.t, offset: now - to.t, at: now, recv: now,
        interval: room.route === 'turn' || room.transport === 'relay' ? 50 : 1000 / 30, jitter: 0 };
    } else if (sent === 0) S.frames[S.frames.length - 1] = to;
    else {
      // 用房主的比赛时间排队。用平滑后的到达延迟估计时钟，不因单个包早到或晚到重新开始补间。
      if (sent >= 16 && sent <= 75) S.interval += (sent - S.interval) * 0.15;
      S.jitter += (Math.min(50, Math.abs(elapsed - sent)) - S.jitter) * 0.15;
      S.offset += Math.max(-24, Math.min(24, now - to.t - S.offset)) * 0.12;
      S.frames.push(to);
      if (S.frames.length > 10) S.frames.shift();
      S.recv = now;
    }
  }
  function blendNetRig(a, b, t) {
    if (!a || !b || a === b || t >= 1) return b;
    if (t <= 0) return a;
    const pose = { ...(t < 0.5 ? a : b) };
    for (const k in pose) if (Number.isFinite(a[k]) && Number.isFinite(b[k])) pose[k] = lerpNum(a[k], b[k], t);
    const h0 = a.passHands, h1 = b.passHands;
    if (h0?.dish && h1?.dish || h0?.oop && h1?.oop) {
      pose.passHands = { ...h1 };
      for (const side of ['L', 'R']) pose.passHands[side] = h0[side].map((v, i) => lerpNum(v, h1[side][i], t));
    }
    // 封盖与球从 shot/held 切到 loose 的同一包开始。不可提前半包播出跟挥。
    const u=a.blockSweep, v=b.blockSweep;
    if (u && v && u.side===v.side && v.t>=u.t) pose.blockSweep={...u,t:lerpNum(u.t,v.t,t)};
    else if (u) pose.blockSweep=u;
    else if (v) delete pose.blockSweep;
    const s0 = a.scoopHand, s1 = b.scoopHand;
    if (s0 && s1 && s0.side === s1.side) pose.scoopHand = { side: s1.side, local: s0.local.map((v, i) => lerpNum(v, s1.local[i], t)) };
    return pose;
  }
  function applyGuestInterp(now) {
    const S = netInterp;
    if (!S || S.frames[0].players.length !== G.players.length) return;
    const frames = S.frames, latest = frames.at(-1);
    if (!Number.isFinite(latest.t)) return;
    const lag = Math.min(100, Math.max(32, S.interval * 1.05 + S.jitter));
    const target = now - S.offset - lag, dt = Math.max(0, now - S.at);
    // 小幅校准播放速度。确实断流时等新快照，恢复后不补播几百毫秒前的画面。
    if (dt > 200 || target - S.cursor > 200) S.cursor = Math.max(S.cursor, Math.min(latest.t, target));
    else if (target >= frames[0].t) {
      const rate = Math.max(0.84, Math.min(1.16, 1 + (target - S.cursor) / 140));
      S.cursor = Math.min(latest.t, S.cursor + dt * rate);
    }
    S.at = now;
    while (frames.length > 2 && frames[1].t <= S.cursor) frames.shift();
    const from = frames[0], to = frames[1] || from;
    const t = from === to ? 1 : Math.max(0, Math.min(1, (S.cursor - from.t) / (to.t - from.t)));
    for (let i = 0; i < G.players.length; i++) {
      const p = G.players[i], a = from.players[i], b = to.players[i];
      if (!a || !b) continue;
      if (a.grip?.oop && b.grip?.oop) {
        p.grip = { ...b.grip, right: lerpNum(a.grip.right, b.grip.right, t), rim: lerpNum(a.grip.rim, b.grip.rim, t),
          fade: lerpNum(a.grip.fade, b.grip.fade, t), oop: { ...b.grip.oop, mix: lerpNum(a.grip.oop.mix, b.grip.oop.mix, t),
            roll: lerpNum(a.grip.oop.roll, b.grip.oop.roll, t) } };
      } else if (a.grip?.oop || b.grip?.oop || p.grip?.oop) p.grip = t < 1 ? a.grip : b.grip;
      if (Math.hypot(b.x - a.x, b.y - a.y) > 2.5) {
        p.x = b.x; p.y = b.y; p.z = b.z; p.face = b.face; p.handX = b.handX; p.runPh = b.runPh; p.drib = b.drib; p.animT = b.animT;
        if (b.pose) p.pose = b.pose;
      } else {
        p.x = lerpNum(a.x, b.x, t); p.y = lerpNum(a.y, b.y, t); p.z = lerpNum(a.z, b.z, t);
        p.face = lerpAngle(a.face, b.face, t); p.handX = lerpNum(a.handX, b.handX, t);
        p.runPh = lerpNum(a.runPh, b.runPh, t); p.drib = lerpNum(a.drib, b.drib, t); p.animT = lerpNum(a.animT, b.animT, t);
        if (b.pose) p.pose = blendNetRig(a.pose, b.pose, t);
      }
    }
    if (G.ball && from.ball && to.ball) {
      const a = from.ball, b = to.ball;
      // 一包还握球、下一包已经离手：两张都是同一位传球人的送臂时，让球和手一起走过这段。
      const release = a.state === 'held' && b.state === 'pass' &&
        from.players[a.holder]?.pose?.passHands?.dish && to.players[a.holder]?.pose?.passHands?.dish;
      const oop = a.state === 'pass' && b.state === 'held' && to.players[b.holder]?.grip?.oop ||
        a.state === 'held' && (b.state === 'shot' || b.state === 'loose') && from.players[a.holder]?.grip?.oop;
      if ((!release && !oop && (a.state !== b.state || a.holder !== b.holder)) || Math.hypot(b.x - a.x, b.y - a.y) > 4.5 || Math.abs(b.z - a.z) > 3) {
        const q = t < 1 ? a : b;
        G.ball.x = q.x; G.ball.y = q.y; G.ball.z = q.z; G.ball.spin = q.spin;
      } else {
        G.ball.x = lerpNum(a.x, b.x, t); G.ball.y = lerpNum(a.y, b.y, t); G.ball.z = lerpNum(a.z, b.z, t); G.ball.spin = lerpNum(a.spin, b.spin, t);
        if (a.state === 'held' && b.state === 'held' && a.holder === b.holder && G.players[b.holder]?.grip?.oop) {
          [G.ball.x, G.ball.y, G.ball.z] = PH.dishRig(G.players[b.holder]).ball;
        }
      }
    }
    if (G.focus && from.focus && to.focus && Math.hypot(to.focus.cx - from.focus.cx, to.focus.cy - from.focus.cy) < 4) {
      G.focus.cx = lerpNum(from.focus.cx, to.focus.cx, t);
      G.focus.cy = lerpNum(from.focus.cy, to.focus.cy, t);
    }
  }
  function syncGuestTakeover(pl) {
    if (pl.tkOn > 0 && pl.tkT && GM.TKD[pl.tkT]) {
      if (!pl.rBase) {
        const D = GM.TKD[pl.tkT];
        pl.rBase = pl.r;
        const r = Object.assign({}, pl.rBase);
        for (const [k] of GM.ATTRS) {
          if (typeof r[k] !== 'number' || k === 'bw') continue;
          const cap = k === 'ft' || k === 'drawFoul' ? 1 : 0.99;
          r[k] = Math.min(cap, r[k] + (D.keys.includes(k) ? 20 : 5) / 99);
        }
        pl.r = r;
      }
    } else if (pl.rBase) {
      pl.r = pl.rBase;
      pl.rBase = null;
    }
  }
  function playRoomAudio(audio) {
    if (!Array.isArray(audio)) return;
    const localPl = G.players[localSlot];
    const localTeam = localPl ? (localPl.tm ?? localPl.id) : null;
    for (const event of audio) {
      if (!Array.isArray(event)) continue;
      const [type, name, voice, mode] = event;
      if (type === 'play') PH.audio.play(name);
      else if (type === 'intercept') PH.audio.play(GM.t5.interceptionStyle(name, localTeam).sfx);
      else if (type === 'rebound') PH.audio.play(GM.t5.reboundSound(name, localTeam));
      else if (type === 'poss') { if (localTeam != null && name !== localTeam) PH.audio.play('possLost'); }
      else if (type === 'vo') PH.audio.vo(name, voice, mode);
    }
  }
  function playRoomEffects(msg) {
    if (G.intro) GM.introEnd();
    if (Array.isArray(msg.particles)) for (const event of msg.particles) GM.roomParticles.play(event);
    if (G.mode === 't3') GM.t5.localizeInterception(G.players[localSlot]?.tm);
    playRoomAudio(msg.audio);
  }
  function roomState(state) {
    if (!state) return;
    if (!Array.isArray(state.players)) { playRoomAudio(state.audio); return; }
    if (state.players.length !== G.players.length) return;
    if (G.intro) GM.introEnd();
    const now = performance.now();
    netArrivals.push(now);
    if (netArrivals.length > 96) netArrivals.shift();
    for (const key of NET_STATE) {
      if (key === 'fx' && room.fxRound) G.fx = { ...state.fx, parts: G.fx.parts, confetti: G.fx.confetti };
      else G[key] = state[key];
    }
    const view = state.hzV;
    G.hzV = view && GM.HZ.includes(view.z) && Number.isFinite(view.l)
      ? { z: view.z, l: view.l, cells: GM.hzCells(view.z) } : null;
    for (let i = 0; i < G.players.length; i++) {
      const p = state.players[i];
      Object.assign(G.players[i], p, { opp: G.players[p.oppId] || null, ring: G.mode === 't3' && i === localSlot, oopCue: p.oopCue || null });
      syncGuestTakeover(G.players[i]);
    }
    pushGuestPose(captureNetPose(), now);
    applyGuestInterp(now);
    const localPl = G.players[localSlot];
    const localTeam = localPl ? (localPl.tm ?? localPl.id) : null;
    if (G.mode === 't3') GM.t5.localizeInterception(localTeam);
    playRoomAudio(state.audio);
  }
  function roomAction(join) {
    const field = $('room-code'), code = field.value.trim().toUpperCase(), mode = opts.mode;
    if (join && !rooms.valid(code)) { menuStatus('请输入 5 位房间号。'); field.focus(); return; }
    menuStatus(join ? '正在加入房间…' : '正在建立房间…');
    roomSlot = -1; $('netdiag-lobby')?.classList.add('hidden');
    if (mode === 't3') {
      lobby3 = soloLobby3.map(({ arch }, i) => ({ arch, role: i === 0 ? 'human' : 'waiting' }));
      inlineSlot = join ? null : 0;
    }
    PH.frontend.resetRoom();
    rooms.open(join ? code : '', mode, {
      ready: (id) => { field.value = id; roomStatus(); PH.frontend.changed(); refreshMenu(); },
      reserve: (requested, links) => requested !== mode ? -1 : mode === 't3'
        ? PH.frontend.reserve3() : links.has(1) ? -1 : 1,
      change: (left, reason) => {
        if (screen === 'play' && left != null && G.mode === 't3') {
          const pos = courtSlot(left);
          delete aiTk[pos]; G.players[pos].ctrl = 'cpu';
          if (G.intro) updateRoomVotes();
          if (reason) netToast(reason);
        }
        if (screen === 'play' && left != null && G.mode !== 't3') { toMenu(); menuStatus(reason || '对手已断开连接。'); if (reason) netToast(reason); }
        if (screen === 'menu' && room.role) { roomStatus(); PH.frontend.changed(); refreshMenu(); if (reason) menuStatus(reason); }
        if (left == null && room.links.size) { pingAt = performance.now(); rooms.ping(); }
      },
      joined: (slot) => { roomSlot = slot; menuStatus(mode === 't3' ? '正在同步阵容…' : '已加入房间 · 选好球星，等待房主开始'); PH.frontend.joined(); refreshMenu(); pingAt = performance.now(); rooms.ping(); },
      message: (msg, slot) => PH.frontend.message(msg, slot),
      start: (config) => {
        if (!config || config.mode !== mode || (mode === 't3' && (!Array.isArray(config.slots) || config.slots.length !== 6 || !config.slots.every((s) => GM.ARCH[s.arch])))) return;
        if (mode === 't3' && (!PH.frontend.validSeats(config.seats) || !Number.isSafeInteger(config.introRound))) return;
        launchRoomMatch(config, mode === 't3' ? config.seats[roomSlot] : roomSlot);
      },
      state: (state) => roomState(netMerge(state)),
      effects: playRoomEffects,
      introDone: roomIntroDone,
      skip: (msg, slot) => skipVote(msg, slot),
      error: (message) => { const wasPlay = screen === 'play'; if (wasPlay) toMenu(); $('netdiag-lobby')?.classList.remove('hidden'); menuStatus(message); refreshMenu(); if (wasPlay && /^直连失败/.test(message)) netToast(message); },
      notice: (message) => { $('netdiag-lobby')?.classList.remove('hidden'); if (screen === 'menu') menuStatus(message); else netToast(message); }
    });
    refreshMenu();
    PH.audio.play('ui');
  }
  $('btn-room-create').addEventListener('click', () => roomAction(false));
  $('btn-room-join').addEventListener('click', () => roomAction(true));
  $('room-code').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.currentTarget.blur(); return; }
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); roomAction(true); }
  });
  function refreshMenu() {
    if (!room.role && lobby3 !== soloLobby3) { lobby3 = soloLobby3; inlineSlot = lobby3.findIndex(s => s.role === 'human'); }
    const matchup = !room.role && opts.opponent !== 'online' && ({ t5: 'teams', cpu: 'duel', '2p': 'duel', t3: 't3', train: 'train' })[opts.mode];
    if (matchup) $('menu').dataset.ma = matchup; else delete $('menu').dataset.ma;
    show('ma-t3-control', matchup === 't3');
    const brainToggle = $('menu').querySelector('.menu-panel .t3-brain');
    // 房间的开赛键在阵容内，原来的操作栏在名单下方。把房主的开关和难度放在一起。
    const controls = opts.mode === 't3' && !matchup ? $('row-diff') : $('ma-t3-control').parentElement;
    if (brainToggle.parentElement !== controls) {
      if (controls === $('row-diff')) controls.append(brainToggle);
      else $('ma-t3-control').before(brainToggle);
    }
    brainToggle.classList.toggle('hidden', opts.mode !== 't3' || room.role === 'guest');
    for (const b of brainToggle.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(opts.brain === (b.dataset.brain3 === '1')));
    if (matchup === 't3') {
      $('ma-t3-control').querySelectorAll('[data-control3]').forEach(b => b.setAttribute('aria-pressed', String(control3 === b.dataset.control3)));
      const side = $('ma-t3-side'), tm = localTeamSide();
      show(side.id, control3 === 'team');
      side.textContent = team3Name(tm) + ' ⇄';
      side.setAttribute('aria-label', '我方' + team3Name(tm) + '，切换至' + team3Name(1 - tm));
    }
    queueMicrotask(() => { PH.frontend.refresh(); renderInlinePicker(); });
    document.querySelectorAll('#menu .seg[data-opt], #set-rules .seg[data-opt]').forEach((seg) => {
      const k = seg.getAttribute('data-opt');
      seg.querySelectorAll('button').forEach((b) => {
        const on = String(opts[k]) === b.getAttribute('data-v');
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
      });
    });
    const tr = opts.mode === 'train', t5 = opts.mode === 't5', t3 = opts.mode === 't3', online = opts.mode === 'online', setup = !t3, guest = room.role === 'guest';
    show('row-opponent', opts.format === 'duel' && opts.opponent !== 'online');
    show('lobby3', t3); show('menu-rooms', t3 || online);
    show('arch-desc', setup);
    show('btn-start', !guest && (!online || room.role === 'host' && room.links.has(1)));
    $('row-diff').classList.toggle('hidden', opts.mode !== 'cpu' && !t5 && !t3);
    const kg = opts.mode === 'king';
    const startSlot = kg ? $('king-start') : t3 && matchup !== 't3' ? $('lobby3-start') : $('menu').querySelector('.menu-actions');
    if ($('btn-start').parentElement !== startSlot) { startSlot.prepend($('btn-start')); const gw = $('front-guest-controls'); if (gw) $('btn-start').after(gw); }
    show('king-start', kg);
    show('row-p1', setup && !t5); show('row-p2', setup && !t5 && !kg); show('lobbyK', kg);
    for (const id of ['row-teams', 'row-side']) $(id).classList.toggle('hidden', !t5);
    const clkS = opts.clock ? opts.clock + ' 秒进攻' : '不限进攻';
    const lenS = opts.glen ? Math.round(opts.glen / 60) + ' 分钟' : '不限时';
    if (t5) { refresh5(); return; }
    if (t3) {
      refreshLobby();
      $('btn-start').textContent = matchup === 't3' ? '开始比赛' : '开始';
      const ftS = opts.fouls === 'on' ? ' · 罚球开' : ' · 罚球关';
      $('menu-foot').textContent = '先到 ' + opts.target + ' 分（领先 2 分胜）· ' + clkS + ftS + ' · 点击切换身份，无人位置电脑补齐。';
      if (matchup === 't3') $('ma-t3-rules').textContent = '先到 ' + opts.target + ' 分 · 领先 2 分胜 · ' + clkS + ftS;
      return;
    }
    $('lab-p1').textContent = online ? (guest ? '房主' : '你 · 房主') : opts.mode === '2p' ? '玩家 1' : '你的球员';
    $('lab-p2').textContent = online ? (guest ? '你 · 球友' : '球友') : opts.mode === '2p' ? '玩家 2' : tr ? '假人体型' : '对手';
    $('btn-start').textContent = tr ? '进入训练场' : '开始比赛';
    $('menu-foot').textContent = tr ? '训练场：无比分无时限，可设置假人防守方式，比赛中按 Tab 开关训练参数面板。' : online ? '建房间并分享房间号，对手加入后由房主开始 · ' + opts.target + ' 分制 · ' + clkS + '。' : '规则：先到 ' + opts.target + ' 分（领先 2 分胜）· ' + clkS + ' · ' + lenS + ' · 失分方球权，抢断需出三分线。';
    if (kg) { const sv = kingSaved(); $('btn-start').textContent = sv ? '继续闯关' : '开始闯关'; $('menu-foot').textContent = ''; kingLadderView(); }
    const own = pickKey(0, null), other = pickKey(1, null), a = GM.ARCH[own];
    if (tr) refreshPractice();
    pickBtn('pick0', own); pickBtn('pick1', online && room.role === 'host' && !room.links.has(1) ? 'random' : other);
    $('arch-desc').textContent = a.full + '：' + a.desc + (a.skill ? '。必杀技「' + a.skill.name + '」，条件和效果见球员详情。' : '。');
  }
  document.querySelectorAll('#menu .seg[data-opt] button, #set-rules .seg[data-opt] button').forEach((b) => b.addEventListener('click', () => {
    const k = b.parentElement.getAttribute('data-opt'), v = b.getAttribute('data-v');
    opts[k] = k === 'diff' || k === 'target' || k === 'clock' || k === 'glen' || k === 'qlen' || k === 'side' || k === 'ktarget' ? +v : v; if (k === 'fb') { cardId = -1; }
    if (k === 'format' || k === 'opponent') { rooms.close(); menuStatus(''); }
    if (room.role === 'host') PH.frontend.selectionChanged();
    PH.audio.play('ui'); refreshMenu();
  }));

  function show(id, on) { $(id).classList.toggle('hidden', !on); }
  // 手柄光标：.pf = 手柄 1（P1），.pf2 = 手柄 2（P2，只在本地双人选人时单独出现）
  const CUR = ['pf', 'pf2'];
  function clearPf(cls) { const c = cls ? [cls] : CUR; document.querySelectorAll(c.map((k) => '.' + k).join(',')).forEach((e) => e.classList.remove(...c)); }
  const dualSelect = () => screen === 'menu' && opts.mode === '2p' && !room.role && $('menu').dataset.view === 'select' && $('picker').classList.contains('hidden') && PH.input.pads().length >= 2;
  // 球场场景：主界面和每场比赛各随机一个，不和上一次重复（上一次记在本地，刷新后也换）
  function pickCourt() {
    const ids = ['arena'].concat(PH.COURTS ? PH.COURTS.list.map((c) => c.id) : []);
    let last = '';
    try { last = localStorage.getItem('ph_court') || ''; } catch (err) { last = ''; }
    const pool = ids.filter((id) => id !== last && id !== R.scene);
    const id = (pool.length ? pool : ids)[(Math.random() * (pool.length || ids.length)) | 0];
    try { localStorage.setItem('ph_court', id); } catch (err) { /* 存不了就只在本次打开内不重复 */ }
    return id;
  }
  function startDemo() { R.setScene(pickCourt()); GM.newGame({ mode: 'demo', arch0: 'curry', arch1: 'lebron', target: 11 }); }
  function toMenu() {
    if (managerMatch) {
      PH.managerCutin.stop();
      PH.managerTalk.stop();
      PH.managerStaff.clear();
      settleManager(); PH.manager.cancel(); managerMatch = null;
      PH.managerView.setBrain(true);
      delete $('gm-live').dataset.brain;
      for (const id of ['gm-break','gm-live','gm-timeout','gm-stats-pause','gm-forfeit','gm-stats-close','gm-stars']) show(id,false);
      managerBox = null;
      $('over').classList.remove('gm-scoreboard','gm-score-live');
    }
    if (circuitMatch) { settleCircuit(); circuitMatch = null; }
    tuneClose(); kingPark();
    rooms.close(); $('netdiag-lobby')?.classList.add('hidden'); resetRoomAudio(); syncBackgroundMatch(); PH.T3.stop(); localSlot = -1; matchConfig = null; netInterp = null; netArrivals = []; aiReset(); menuStatus(''); refreshMenu();
    screen = 'menu'; paused = false; clearPf(); camOpen = false; camFromSet = false; show('campanel', false); pcards();
    PH.CS?.applyDefault?.();
    show('menu', true); show('king', false); $('king-fx').innerHTML = ''; show('qvol', false); show('picker', false); show('cutin', false); show('hud', false); show('pause', false); show('over', false); show('help', false); show('touch', false); show('banner', false); show('train', false); show('shotcard', false); stage.classList.remove('panel');
    if (PH.T5) { PH.T5.stop(); PH.render5.restore(); } show('hud5', false); show('over5', false); show('btn-cam', true); show('btn-disp', true); show('btn-box5', false); if (PH.box5 && PH.box5.isOpen()) PH.box5.close();
    PH.frontend.reset(); startDemo(); camShift();
  }
  let lastArch = null;
  function scoreboardName(i, name) {
    const el = $('n' + i);
    el.dataset.fullName = name;
    el.textContent = name.replace(/^(?:你|电脑|在线|玩家\s*[12]|第\s*\d+\s*关)\s*·\s*/, '');
  }
  function launchRoomMatch(config, slot, teamControl = false) {
    PH.frontend.started();
    tuneClose();
    PH.audio.ensure(); PH.audio.play('start'); PH.audio.startMusic();
    localSlot = slot; matchConfig = config; netFrame = netSent = 0; netInterp = null; netArrivals = []; netTx = null; netRx = null; aiReset(); skipReset(); resetRoomIntro();
    resetRoomAudio();
    R.setScene(config.court || null);
    if (config.mode === 't3') {
      PH.T3.start({ ...config, local: slot, replay: !room.active, teamControl: teamControl && !room.role && !room.active }, room.active ? null : managerMatch?.bench);
      localSlot = PH.T3.T.control?.p.id ?? slot;
    }
    else { CFG.shotClock = config.clock; GM.newGame({ ...config, mode: '2p' }); }
    replaySaveReset();
    if ((config.intro || opts.intro) !== 'off') GM.introStart();
    voWarm();
    PH.audio.play('crowdIn');
    if (!G.intro && room.role === 'guest') roomIntroEnd(false);
    stage.classList.toggle('intro', !!G.intro);
    screen = 'play'; paused = false; panelOpen = false; overShown = false; PH.input.clearSys(); PH.input.flush(); clearPf(); camShift();
    syncBackgroundMatch();
    for (const id of ['menu', 'picker', 'pause', 'over', 'help', 'shotcard', 'trainbar', 'btn-panel', 'train']) show(id, false);
    show('hud', true); show('scorebar', true); show('touch', isTouch); show('tbpass', config.mode === 't3');
    show('btn-restart', room.role !== 'guest'); show('btn-again', room.role !== 'guest'); show('btn-cam', true);
    for (let i = 0; i < 2; i++) scoreboardName(i, config.mode === 't3' ? (i ? '红队' : '蓝队') : (i === slot ? '你 · ' : '在线 · ') + G.players[i].arch.name);
    $('btn-restart').textContent = '重新开始'; $('btn-resume').textContent = '继续比赛';
    touchHudKey = ''; cardId = -1; lastClock = null; lastS0 = lastS1 = -1; pcards();
  }
  // 经理人和球员控制分离。slot 0 只提供本队视角与录像归属，不读取操作。
  function startManager(exhibition=false, brain=true) {
    if (screen !== 'menu' || $('menu').dataset.view !== 'manager' || room.role || room.active) return;
    managerMatch = PH.manager.begin(exhibition);
    if (!managerMatch) { PH.frontend.openManager(); return; }
    managerMatch.config.brain = brain;
    playManager();
  }
  function playManager() {
    const m = managerMatch;
    PH.managerCutin.stop();
    m.before = null;
    PH.managerStaff.clear();
    PH.managerTalk.start(m.bench);
    m.bench.onAdjustment = (subs,reply) => {
      const change = subs && { side:0, title:subs.length>1?'双人换阵':'奇兵登场',
        plays:subs.map(({key,out})=>({key,detail:GM.ARCH[key].name+' 换下 '+GM.ARCH[out].name})) };
      coachShow(change,reply);
    };
    setManagerSpeed(1);
    m.bench.starts = 0;
    launchRoomMatch({ ...m.config, intro:opts.intro, fb:opts.fb, travel:opts.travel === 'on' },0);
    scoreboardName(0,'我的球队'); scoreboardName(1,m.other.name);
    show('touch',false); show('gm-live',true); show('gm-timeout',true); show('gm-stats-pause',true);
    show('gm-forfeit',true);
    if (PH.T3.T.brain) $('gm-live').dataset.brain = 'AI 大脑';
    else delete $('gm-live').dataset.brain;
    $('btn-restart').textContent = '本场重新开球';
  }
  function settleManager(forfeit = false) {
    if (managerMatch && !managerMatch.result && (G.winner >= 0 || forfeit)) {
      PH.managerTalk.stop();
      PH.managerStaff.clear();
      managerMatch.result = PH.manager.finish(forfeit ? 1 : G.winner, G.score, forfeit);
      show('gm-live',false); show('gm-timeout',false); show('gm-stats-pause',false); show('gm-forfeit',false);
    }
  }
  function managerOver() {
    settleManager();
    const r = managerMatch.result;
    // 结算面板只打开一次。等绝杀和回放结束，由本场真正投进制胜球（含罚球）的球员发声。
    const scorer = G.players[G.lastScorer];
    if (G.phase === 'over' && G.winner >= 0 && scorer?.tm === G.winner && !G.replay && !PH.tapeView.open)
      PH.audio.vo(scorer.arch.key, 'win');
    $('over').classList.add('circuit-result');
    $('over-title').textContent = r.conflict ? '存档已更新' : r.exhibition ? '冠军表演赛' :
      !r.lives ? '本届结束 · 第 ' + (r.i+1) + ' 站' :
      r.champion ? '通关 · 霓虹联赛冠军' : '第 ' + (r.i+1) + ' 站' + (r.win ? ' 获胜' : ' 失利');
    if (!r.conflict && !r.exhibition) $('over-title').insertAdjacentHTML('beforeend',PH.managerView.lives(r.lives,!r.win));
    $('btn-again').textContent = r.champion || r.exhibition ? '查看冠军档案' : r.conflict ? '返回经理人' : !r.lives ? '查看本届战绩' : r.win ? '抽取补强卡' : '抽卡再战';
  }
  // 暂停菜单和临场战术共用确认页。取消时还原临场换人队列和未关闭的面板。
  function managerForfeit() {
    if (!paused || managerBox || !managerMatch || managerMatch.result || G.winner >= 0) return;
    const r = PH.manager.get(), exhibition = r.wins.length === PH.manager.stages.length;
    $('gm-forfeit-score').textContent = '我的球队　' + G.score.join(' – ') + '　' + managerMatch.other.name;
    if (!exhibition) $('gm-forfeit-score').insertAdjacentHTML('beforeend',PH.managerView.lives(r.lives));
    $('gm-forfeit-note').textContent = exhibition ? '本场表演赛按负场结束，不扣命，不发卡。' :
      r.lives===1 ? '只剩最后一条命。放弃按失利计算，本届联赛将结束。' :
      '放弃按失利计算，剩余 ' + (r.lives-1) + ' 条命。抽一次补强卡后，可再战本关。';
    show('gm-break',false); show('pause',true); setView('forfeit');
    $('gm-forfeit-back').focus();
  }
  function cancelForfeit() {
    setView('main');
    if (managerMatch?.before) {
      show('pause',false); show('gm-break',true);
      $('gm-break').querySelector('[data-act=forfeit]').focus();
    } else $('gm-forfeit').focus();
  }
  $('gm-forfeit').onclick = managerForfeit;
  $('gm-forfeit-back').onclick = cancelForfeit;
  $('gm-forfeit-ok').onclick = () => {
    if (!managerMatch || !paused || setV !== 'forfeit' || G.winner >= 0) return;
    // 保留实际比分，不向比赛引擎或录像写入虚构的得分。
    settleManager(true);
    setView('main');
    continueManager();
  };
  // 赛后补强仍属同一次经理人会话。真正退到主菜单后再进入则默认 AI 大脑。
  function continueManager() {
    const brain = managerMatch.config.brain;
    toMenu(); PH.frontend.openManager();
    PH.managerView.setBrain(brain);
  }
  function managerTimeout() {
    if (!managerMatch || PH.managerCutin.active || G.winner >= 0 || G.intro || G.replay || camOpen) return;
    paused = true; clearPf(); show('pause',false); show('gm-break',true);
    managerMatch.before=PH.manager.copyPlan(managerMatch.bench.plan);
    PH.managerView.timeout(managerMatch.bench.plan);
  }
  function coachShow(...events) {
    const cards=events.filter(Boolean);
    if (!cards.length || !managerMatch || G.winner>=0) return;
    PH.managerCutin.show(cards,()=>{ PH.input.clearSys(); PH.input.flush(); });
    if(cards.some(c=>c.side===0)) PH.managerTalk.cutin();
  }
  function managerResume() {
    const {before,bench} = managerMatch;
    managerMatch.before=null;
    show('gm-break',false); setPause(false); PH.audio.setPaused(false); PH.input.clearSys(); PH.input.flush();
    if (before) {
      const change=bench.coach.event(0,before,bench.plan);
      if (change) {
        const reply=bench.coach.respond(before,bench.plan);
        if (reply) PH.T3.refreshManagerDefense();
        coachShow(change,reply);
      }
    }
  }
  $('gm-change').onclick = $('gm-timeout').onclick = managerTimeout;
  // 赛中只借用结算表的视图，未打完的比赛不触发赛后结算、发卡或胜负标记。
  function openManagerBox() {
    if (!managerMatch || PH.managerCutin.active || managerBox || G.winner >= 0 || G.intro || G.replay || camOpen) return;
    managerBox = { fromPause:paused, view:{...BX} };
    paused = true; clearPf(); show('pause',false);
    $('over').classList.remove('circuit-result');
    $('over').classList.add('t3','gm-scoreboard','gm-score-live');
    $('over-title').textContent = '全场数据';
    $('over-title').style.color = 'var(--gold)';
    $('over-score').innerHTML = '<span class="b">' + G.score[0] + '</span> : <span class="r">' + G.score[1] + '</span>';
    $('gm-stats-close').textContent = managerBox.fromPause ? '返回暂停菜单' : '继续比赛';
    show('over-king',false); show('bx-totals',true); show('gm-stats-close',true);
    BX.view = 'box'; BX.teamScope = 'game'; renderBox();
    show('over',true); $('over-stats').parentElement.scrollTo(0,0);
    $('gm-stats-close').focus({preventScroll:true});
    PH.input.clearSys();
  }
  function closeManagerBox() {
    if (!managerBox) return;
    const {fromPause,view} = managerBox;
    managerBox = null;
    Object.assign(BX,view);
    $('over').classList.remove('gm-score-live','gm-scoreboard');
    show('over',false); show('gm-stats-close',false); show('gm-stars',false);
    setPause(fromPause); PH.input.clearSys(); PH.input.flush();
    if (fromPause) $('gm-stats-pause').focus({preventScroll:true});
  }
  $('gm-stats').onclick = $('gm-stats-pause').onclick = openManagerBox;
  $('gm-stats-close').onclick = closeManagerBox;
  const managerSpeeds = [1, 2, 4, 0.25, 0.5];
  function setManagerSpeed(speed) {
    managerMatch.speed = speed;
    const button = $('gm-speed');
    button.textContent = speed + '×';
    button.setAttribute('aria-label', '切换比赛速度，当前 ' + speed + ' 倍');
  }
  $('gm-speed').title = '切换比赛速度（手柄 X）\n' + managerSpeeds.join('× → ') + '×';
  $('gm-speed').onclick = () => {
    if (!managerMatch) return;
    setManagerSpeed(managerSpeeds[(managerSpeeds.indexOf(managerMatch.speed) + 1) % managerSpeeds.length]);
  };
  // 三人巡回赛：保留自由比赛的选人和规则，实际控球、回放和统计仍走 3V3。
  function startCircuit() {
    if (screen !== 'menu' || $('menu').dataset.view !== 'circuit' || room.role || room.active) return;
    const C = PH.circuit, run = C.get(), teamControl = control3 === 'team', slot = teamControl ? 0 : circuitSlot;
    const cfg = C.begin(slot);
    if (!cfg) { PH.frontend.openCircuit(); return; }
    const crew = C.team(run);
    circuitMatch = { config: { ...cfg, brain:opts.brain, fb: opts.fb, travel: opts.travel === 'on', intro: opts.intro }, slot, teamControl, stage: run.stage, team: crew.name, result: null };
    playCircuit();
  }
  function playCircuit() {
    const m = circuitMatch;
    launchRoomMatch(m.config, m.slot, m.teamControl);
    scoreboardName(0, m.team); scoreboardName(1, PH.circuit.stages[m.stage].team);
    $('btn-restart').textContent = '本关重新开球';
  }
  function settleCircuit() {
    const m = circuitMatch;
    if (m && !m.result && G.mode === 't3' && G.winner >= 0) m.result = PH.circuit.finish(G.winner, G.score, G.stats);
    return m && m.result;
  }
  function circuitRoute() {
    const brain = circuitMatch.config.brain;
    toMenu(); opts.brain = brain; PH.frontend.openCircuit();
  }
  function circuitOver() {
    const C = PH.circuit, m = circuitMatch, r = settleCircuit();
    if (!r) return;
    if (r.conflict) {
      $('over').classList.add('circuit-result');
      $('over-title').textContent = G.winner === 0 ? '本场获胜' : '本场失利';
      $('over-king').innerHTML = '<div class="circuit-recap" data-testid="circuit-recap"><span class="cr-match">另一窗口已更新赛程</span><span class="cr-next">本场成绩未计入，返回路线可看最新进度。</span></div>';
      show('over-king', true); $('btn-again').textContent = '查看当前赛程'; return;
    }
    const i = m.stage, champ = r.win && i === C.stages.length - 1, lives = C.get().lives;
    $('over').classList.add('circuit-result');
    $('over-title').textContent = champ ? '街区之王' : !lives ? '本届结束 · 止步第 ' + (i + 1) + ' 站' : '第 ' + (i + 1) + ' 站' + (r.win ? '拿下' : '失利');
    $('over-title').insertAdjacentHTML('beforeend', PH.managerView.lives(lives, !r.win));
    if (champ) $('over-title').style.color = 'var(--gold)';
    show('over-king', false);
    $('btn-again').textContent = champ ? '查看冠军档案' : r.win ? '前往' + C.stages[i + 1].name : lives ? '三选一补强' : '查看本届战绩';
  }
  // ---------- 斗牛之王：按能力梯度连挑五人，电脑难度逐关递增（界面只显示对手特色称号，不显示 AI 等级） ----------
  const KING_BANDS = [[70, 77], [78, 83], [84, 88], [89, 93], [94, 99]];
  const KING_STAGE = ['街头新人', '球场常客', '区域霸主', '全明星', '卫冕斗牛之王'];
  const KING_AI = ['入门', '熟练', '老练', '强硬', '王者'];
  const KING_TAG = { lebron: '全能之王', jokic: '魔术中锋', sga: '急停收割', curry: '三分之神', tmac: '干拔之王', nash: '太阳指挥官', rip: '面具射手', kobe: '黑曼巴', luka: '后撤步魔王', giannis: '希腊怪兽', shaq: '篮下巨兽', ginobili: '妖刀', iverson: '答案', carter: '半人半神', wemby: '外星巨塔', kyrie: '运球魔术师', tatum: '绿军核心', edwards: '暴力隔扣', cade: '节奏大师', durant: '死神中投', mitchell: '飞天后卫', brunson: '关键先生', embiid: '梦幻舞步', kawhi: '大手锁防', ad: '攻防浓眉', jbrown: '冲击猛兽', booker: '得分机器', mobley: '长臂护框', banchero: '强突前锋', harden: '后撤步大师', flagg: '全能新星', haliburton: '传球大师', kat: '射手中锋', jdub: '强壮侧翼', jjohnson: '转换推进', jmurray: '季后赛杀手', reaves: '冷静杀手', lamelo: '花式传球', zion: '人间压路机', chet: '独角兽', franz: '欧洲步', lillard: '利拉德时刻', morant: '飞天控卫', avdija: '冲击锋线', sabonis: '篮板王', barnes: '全能锋线', jjj: '盖帽王', maxey: '速度之王', butler: '硬汉吉米', amen: '运动怪兽', siakam: '旋转突破', bam: '全能防守', fox: '闪电控卫', markkanen: '芬兰长人', trae: '超远三分', sengun: '背打脚步', herro: '急停三分', castle: '锁防新星', white: '3D后卫', daniels: '抢断机器', mpj: '高点射手', bmiller: '高个射手', giddey: '三双机器', duren: '篮板统治', garland: '灵巧控卫', gobert: '篮下巨闸', tmurphy: '弹射射手', og: '锁防锋线', bane: '侧翼火力', randle: '左手推土机', knueppel: '神射新星', gordon: '空接暴扣', zubac: '篮板护框', klay: '浪花兄弟', robwilliams: '时间之主', istewart: '牛头梗', caruso: '光头防守', sexton: '小黄鼠狼', portis: '疯狂鲍比', smart: '飞身救球', derozan: '中投大师', holiday: '防守大师', drummond: '篮板机器', horford: '老将智慧', clarkson: '火力替补', beal: '老牌得分手', pgeorge: '干拔锋线', bridges: '铁人锋线', kessler: '护框大闸', thybulle: '抢断盖帽', kuminga: '冲筐暴扣', toppin: '扣篮机器', dybantsa: '状元新星' };
  // 没有专属称号的球员按最突出的能力取一个（≤5 字），同一阶梯内不重复
  const KING_TRAIT = [
    ['three', 0.8, ['三分神射', '外线狙击', '神射手']], ['dunk', 0.75, ['暴扣飞人', '空中飞人', '扣篮狂人']], ['blk', 0.7, ['禁区铁闸', '封盖狂人', '护框巨塔']],
    ['stl', 0.75, ['抢断快手', '偷球大师', '断球专家']], ['def', 0.75, ['锁防专家', '防守悍将', '贴身恶犬']], ['spd', 0.8, ['闪电突破', '速度狂飙', '快攻尖刀']],
    ['hnd', 0.8, ['控球大师', '运球魔术', '变向高手']], ['post', 0.7, ['背打蛮牛', '低位巨兽', '篮下推土机']], ['str', 0.8, ['力量怪兽', '肌肉坦克', '硬核猛男']],
    ['mid', 0.8, ['中投杀手', '中距离王', '急停跳投']], ['dreb', 0.75, ['篮板机器', '篮板怪兽', '卡位专家']], ['flo', 0.75, ['抛投高手', '上篮艺术', '终结大师']]
  ];
  Object.assign(KING_TAG, { rodman: '篮板狂人', bwallace: '卡位巨闸', rallen: '绝杀射手' });
  function kingTags(ladder) {
    const used = new Set();
    return ladder.map((k) => {
      const a = GM.ARCH[k], h = [...k].reduce((n, c) => n + c.charCodeAt(0), 0);
      let t = KING_TAG[a.baseKey || k];
      if (!t || used.has(t)) {
        const cand = KING_TRAIT.map(([f, base, L]) => [(a[f] || 0) - base, L]).sort((x, y) => y[0] - x[0]);
        for (const [, L] of cand) { const c = L.map((_, i) => L[(h + i) % L.length]).find((x) => !used.has(x)); if (c) { t = c; break; } }
      }
      used.add(t); return t;
    });
  }
  const KING_T = [0, 0.6, 1.2, 2, 2.6]; // 0 简单 · 1 普通 · 2 困难，超过 2 的部分在困难基础上继续外推
  let kingLadder = null, KR = null, kingSave = null;
  // 闯关中途回主菜单：结算本局结果后暂存，回到斗牛之王点「继续闯关」接着打
  function kingPark() {
    if (KR && !KR.done) {
      if (KR.last) { if (KR.last.win) { KR.stage++; KR.from = KR.stage - 1; KR.retry = 0; } else { KR.retry++; KR.from = KR.stage; } KR.last = null; }
      kingSave = KR;
    }
    KR = null;
  }
  function kingSaved() { return kingSave && kingSave.arch === opts.arch0 ? kingSave : null; }
  // 每档每人一张票。保留代表卡，另收录能打进更高档的最强赛季，避免球龄长的人占满卡池。
  const kingId = k => GM.ARCH[k]?.baseKey || k;
  let kingPools;
  function kingPool(i) {
    if (!kingPools) {
      const bands = KING_BANDS.map(() => new Map());
      const band = ovr => KING_BANDS.findIndex(([lo, hi]) => ovr >= lo && ovr <= hi);
      for (const k of GM.ROSTER) {
        const a = GM.ARCH[k];
        if (a.team !== 'FA') bands[band(a.ovr)]?.set(k, a);
      }
      // 扫描轻量赛季行，抽中后才建立完整赛季卡。
      for (const id of PH.history.clubIds) for (const row of PH.historyData.clubs[id]) {
        const base = row[0], a = GM.ARCH[base];
        if (a.team === 'FA' || band(row[1]) <= band(a.ovr)) continue;
        const card = PH.history.editionPreview(GM.ARCH, id, row, 'ovr'), pool = bands[band(card.ovr)];
        if (pool && card.ovr > (pool.get(base)?.ovr ?? a.ovr)) pool.set(base, card);
      }
      kingPools = bands.map(pool => Array.from(pool, ([id, a]) => ({ id, key: a.key, pos: PH.T3.position(a) })));
    }
    return kingPools[i];
  }
  // 相邻关不同位置，后卫、锋线、内线各不超过两人。
  function kingRoll() {
    const used = new Set([kingId(opts.arch0)]), counts = {};
    let prev;
    kingLadder = KING_BANDS.map((_, i) => {
      const free = kingPool(i).filter(a => !used.has(a.id));
      const fits = free.filter(a => a.pos !== prev && (counts[a.pos] || 0) < 2);
      const pool = fits.length ? fits : free;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      used.add(pick.id);
      prev = pick.pos;
      counts[prev] = (counts[prev] || 0) + 1;
      return pick.key;
    });
  }
  function kingD(s) {
    const D = GM.DIFF, t = KING_T[s], i = Math.min(1, Math.floor(t)), f = t - i, o = { name: KING_AI[s] };
    for (const k of ['lag', 'react', 'bite', 'steal', 'timing', 'moveBite', 'shootOpen']) o[k] = D[i][k] + (D[i + 1][k] - D[i][k]) * f;
    o.react = Math.max(0.07, o.react); o.bite = Math.max(0.06, o.bite); o.moveBite = Math.max(0.08, o.moveBite); o.timing = Math.max(0.05, o.timing);
    o.steal = Math.min(0.55, o.steal); o.shootOpen = Math.min(1, o.shootOpen);
    return o;
  }
  function kingLadderView() {
    const sv = kingSaved();
    if (sv) kingLadder = sv.ladder.slice();
    else if (!kingLadder || kingLadder.some(k => kingId(k) === kingId(opts.arch0))) kingRoll();
    const at = sv ? sv.stage : 0, see = (i) => sv ? sv.open || i < at || i === at && sv.retry > 0 : opts.kreveal === 'show';
    $('lk-lives').innerHTML = kingLives(sv ? sv.lives : KING_LIVES);
    show('lk-quit', !!sv);
    $('lk-list').innerHTML = kingLadder.map((k, i) => kingRung(k, i, see(i), at)).join('');
    $('lk-list').querySelectorAll('canvas').forEach((cv) => R.playerPreview(cv, GM.ARCH[cv.getAttribute('data-k')], 1));
  }
  function kingRung(key, i, known, at) {
    const a = GM.ARCH[key], current = i === at, done = i < at;
    const silhouette = '<svg class="lk-mystery" viewBox="0 0 120 260" aria-hidden="true"><g class="lk-silhouette"><path d="M46 9H76V17H82V55H75V63H46V55H38V17H46Z"/><path d="M30 74H90L98 170H22Z"/><path d="M18 76H30L26 170H14ZM90 76H102L106 170H94ZM30 170H54V244H30ZM66 170H90V244H66Z"/></g><text x="60" y="140" text-anchor="middle">?</text></svg>';
    return '<li class="lk-i s' + i + (done ? ' done' : current ? ' cur' : '') + (known ? ' revealed' : ' mystery') + '" data-testid="king-rung-' + (i + 1) + '"' + (current ? ' aria-current="step"' : '') + ' aria-label="' + (current ? '当前挑战：' : done ? '已击败：' : '待挑战：') + (known ? a.name : '神秘对手') + '">' +
      (current ? '<span class="lk-arrow" aria-hidden="true">▼</span>' : '') +
      '<span class="lk-figure">' + (known ? '<canvas width="180" height="320" data-k="' + key + '" aria-label="' + a.full + '全身像"></canvas>' : silhouette) + '</span>' +
      (known ? '<span class="lk-name">' + a.name + '</span><b class="lk-rating ' + vcl(a.ovr) + '">' + a.ovr + '</b>' : '') +
      (done ? '<span class="lk-defeated" aria-hidden="true">✓</span>' : '') + '</li>';
  }
  const KING_LIVES = 3;
  const KING_AT = [AT_CLOSE, ['mid', '中投'], ['three', '三分'], ['fade', '后仰'], ['lay', '上篮'], ['flo', '抛投'], ['dunk', '跑扣'], ['post', '背打'], ['hnd', '控球'], ['spd', '速度'], ['str', '力量'], ['def', '外防'], ['intD', '内防'], ['stl', '抢断'], ['blk', '盖帽'], ['dreb', '篮板']];
  function kingTop(a) { return KING_AT.filter(([k]) => Number.isFinite(a[k])).map(([k, n]) => [n, A99(a[k])]).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([n, v]) => '<span>' + n + '<i class="' + vcl(v) + '">' + v + '</i></span>').join(''); }
  function kingLifeFx(left) {
    const o = document.createElement('div'); o.className = 'klfx' + (left ? '' : ' last'); o.setAttribute('data-testid', 'king-life-fx');
    o.innerHTML = '<div class="klfx-b"><i></i><em>-1</em></div><b>' + (left ? '还剩 ' + left + ' 次机会' : '最后一搏 · 再输出局') + '</b>';
    document.body.appendChild(o); setTimeout(() => PH.audio.play('rebound'), 450); setTimeout(() => o.remove(), 2600);
  }
  function kingTopHid() { return '<span>??<i>??</i></span>'.repeat(6); }
  function kingLives(left, brk, cls) { let h = '<span class="klives' + (cls ? ' ' + cls : '') + '" data-testid="king-lives" data-left="' + left + '">'; for (let i = 0; i < KING_LIVES; i++) h += '<i class="' + (i >= left ? 'x' : '') + (i === brk ? ' brk' : '') + '"></i>'; return h + '</span>'; }
  function kingNew() { kingLadderView(); KR = { arch: opts.arch0, ladder: kingLadder.slice(), tags: kingTags(kingLadder), target: opts.ktarget, open: opts.kreveal === 'show', stage: 0, lives: KING_LIVES, res: [], retry: 0, from: -1, last: null, done: false }; kingVS(); }
  function kingShow() {
    tuneClose(); screen = 'king'; paused = false; clearPf(); stage.classList.remove('intro', 'panel');
    for (const id of ['menu', 'picker', 'pause', 'over', 'help', 'hud', 'touch', 'shotcard', 'train', 'cutin', 'banner', 'qvol']) show(id, false);
    show('king', true);
  }
  function kingFace(sel, k, side) { const cv = $('king-panel').querySelector(sel); if (cv) portrait(cv, GM.ARCH[k], GM.TEAMS[side]); }
  function kingVS() {
    const s = KR.stage, me = GM.ARCH[KR.arch], op = GM.ARCH[KR.ladder[s]], boss = s === 4;
    const still = FIG_REDUCED.matches, draw = !still && !KR.retry && !KR.open;
    const panel = $('king-panel'), label = boss ? '王座之战' : KING_STAGE[s];
    const line = KR.retry ? ['又来了？', '这次能过我吗？'] : boss ? ['王座就在我身后。', '有本事就来拿！'] :
      op.three >= .88 ? ['再退一步试试。', '我在这儿就能投。'] : op.dunk >= .88 ? ['篮下给我留点地儿。', '我要起飞了！'] :
      op.blk >= .82 ? ['尽管往里突。', '我在篮下等你。'] : op.hnd >= .86 ? ['盯紧我的脚步。', '可别晃倒了！'] :
      [['先让你选边。','球可不会让你。'],['跑得挺快啊。','跟得上我吗？'],['前两关算热身。','现在来真的！'],['想见最后那位？','先过我这关。']][s];
    const track = KR.ladder.map((key,i) => {
      const a = GM.ARCH[key], hide = !KR.open && (i > s || i === s && draw);
      return `<div class="kd-slot ${i<s?'won':i===s?'now':''}" ${i===s?'aria-current="step"':''}>
        <em>0${i+1}</em><span>${hide ? (i===s?'抽取中':KR.tags[i]) : a.name}</span><b>${hide?'?':i<s?'✓':a.ovr}</b></div>`;
    }).join('');
    function bio(a, side) {
      return `<small>${side ? KR.tags[s] : '挑战者'}</small><strong ${side?'data-testid="king-opp"':''}>${a.full}</strong>
        <div class="kd-ovr ${vcl(a.ovr)}"><b>${a.ovr}</b> ${a.pos}</div>
        <div class="kat" data-testid="king-${side?'opp':'me'}-attrs">${kingTop(a)}</div>`;
    }
    const pack = Array.from({length:9},(_,i)=>`<i style="--tone:${[192,262,32,345,212][i%5]}"><canvas width="105" height="180"></canvas>?</i>`).join('');
    panel.innerHTML = `<div class="kv-top"><b>斗牛之王</b><span data-testid="king-stage">第 ${s+1} / 5 关 · ${label}</span>${kingLives(KR.lives,-1,'lg')}</div>
      <div class="kd-road">${track}</div>
      <div class="kd-stage ${draw?'drawing':''}">
        <div class="kd-info">${bio(me,0)}</div>
        <div class="kd-floor"><canvas width="216" height="360" aria-label="${me.full}全身像"></canvas></div>
        <div class="kd-center"><b>VS</b><span aria-live="polite"></span></div>
        <div class="kd-floor rival"><div class="kd-pack" aria-hidden="true"><div>${pack}</div></div>
        <div class="kd-burst" aria-hidden="true">${Array.from({length:18},(_,i)=>`<i style="--angle:${i*20}deg;--reach:${80+i%4*22}px"></i>`).join('')}</div>
        <canvas width="216" height="360"></canvas></div>
        <div class="kd-info rival">${draw?'<small>第 '+(s+1)+' 关</small><strong data-testid="king-opp">神秘对手</strong><div class="kd-ovr">???</div><div class="kat hid" data-testid="king-opp-attrs">'+kingTopHid()+'</div>':''}</div>
      </div>
      <div class="actions"><span>先到 ${KR.target} 分 · ${KR.retry?'再战本关':'五关称王'}</span><button id="kv-menu" data-testid="king-menu">返回主菜单</button>
      <button class="primary" id="kv-go" data-testid="king-go">${boss?'挑战王座':'开始第 '+(s+1)+' 关'} ▶</button></div>`;
    $('king').className = 'overlay kvs-on' + (boss ? ' boss' : '');
    $('king-fx').innerHTML = '';
    kingShow();
    const arena = panel.querySelector('.kd-stage'), [left,right] = arena.querySelectorAll('.kd-floor > canvas');
    if (draw) {
      const used = new Set([KR.arch, ...KR.ladder].map(kingId));
      const pool = kingPool(s).filter(a => !used.has(a.id));
      arena.querySelectorAll('.kd-pack canvas').forEach((cv,i) => {
        const key = i === 8 ? op.key : pool[(s*47+i*61) % pool.length].key;
        R.playerPreview(cv,GM.ARCH[key] || op,1);
      });
    }
    const talk = arena.querySelector('.kd-center span'), slot = panel.querySelector('.now');
    const active = () => screen === 'king' && arena.isConnected && !$('king').classList.contains('hidden');
    function reveal() {
      arena.querySelector('.kd-info.rival').innerHTML = bio(op,1);
      slot.querySelector('span').textContent = op.name;
      slot.querySelector('b').textContent = op.ovr;
      right.setAttribute('aria-label', op.full + '全身像');
      arena.classList.remove('drawing');
      if (draw) { arena.classList.add('impact'); PH.audio.play('drawImpact'); }
    }
    let opened = false, beat = 0, last = -100;
    const start = performance.now();
    function play(now) {
      if (!active()) return;
      const t = still ? 5 : (now-start)/1000, enter = t - (draw ? 1.48 : 0);
      if (t-last < .03) { requestAnimationFrame(play); return; }
      last = t;
      R.playerShow(left, me, 0, GM.showPose(null), .26, 1.19);
      if (enter < 0) {
        if (t >= [0,.13,.28,.46,.69,.96,1.29][beat]) { PH.audio.play('ui'); beat++; }
      } else {
        if (!opened) { reveal(); opened = true; }
        // 从卡面向前走两步，落脚后再做招手动作。定向明牌和重试省去抽取。
        const walk = draw ? Math.min(1, enter/1.24) : 1;
        const phase = walk*Math.PI*2, stride = Math.sin(phase), lift = Math.sin(phase)**2;
        const talkTime = enter - (draw ? 1.24 : 0);
        const pose = GM.showPose(talkTime>0 && talkTime<1.6?'wag':null,talkTime,1.6);
        if (walk<1) {
          pose.lA += .46*stride; pose.rA -= .46*stride;
          pose.lB += .52*Math.max(0,stride); pose.rB += .52*Math.max(0,-stride);
          pose.aLp -= .38*stride; pose.aRp += .38*stride; pose.bob += .04*lift;
          pose.yaw = .09*stride;
        }
        R.playerShow(right,op,1,pose,-.24*walk,1.19 + 1.32*(1-walk)**1.5);
        if (talkTime >= 0 && !talk.firstChild) talk.textContent = line[0];
        if (talkTime >= .66 && !talk.querySelector('br')) talk.append(document.createElement('br'),line[1]);
        if (talkTime >= 1.65) return;
      }
      requestAnimationFrame(play);
    }
    arena.addEventListener('contextrestored', () => {
      if (active() && opened) {
        R.playerShow(left,me,0,GM.showPose(null),.26,1.19);
        R.playerShow(right,op,1,GM.showPose(null),-.24,1.19);
      }
    },true);
    play(start);
    $('kv-go').addEventListener('click', kingPlay); $('kv-menu').addEventListener('click', toMenu);
    PH.audio.play(boss ? 'horn' : s ? 'badge' : 'ui');
  }
  function kingPlay() { if (!KR || KR.done) return; KR.last = null; show('king', false); startMatch(true, true); }
  function kingGo(same) {
    if (!same && kingSaved()) { KR = kingSave; kingSave = null; return kingVS(); }
    if (!same || !KR || KR.done) { kingSave = null; return kingNew(); }
    if (screen === 'play' && G.phase === 'over' && KR.last) { const w = KR.last.win; if (w) { KR.stage++; KR.from = KR.stage - 1; KR.retry = 0; } else { KR.retry++; KR.from = KR.stage; } KR.last = null; return kingVS(); }
    kingPlay();
  }
  function kingOver() {
    const s = KR.stage, win = G.winner === 0, sc = G.score.slice();
    KR.last = { win: win };
    const brk = win ? -1 : KR.lives - 1, dead = !win && KR.lives <= 0;
    if (!win && !dead) { KR.lives--; kingLifeFx(KR.lives); }
    if (dead) { KR.done = true; KR.dead = true; }
    if (win) KR.res[s] = { k: KR.ladder[s], sc: sc, retry: KR.retry };
    if (win && s === 4) { setTimeout(kingVictory, 200); return true; }
    $('over-title').textContent = win ? '第 ' + (s + 1) + ' 关 胜利！' : dead ? '闯关结束 · 止步第 ' + (s + 1) + ' 关' : '第 ' + (s + 1) + ' 关 失利';
    $('over-title').style.color = win ? 'var(--gold, #ffd34d)' : 'var(--red)';
    $('over-king').innerHTML = '<div class="ok-dots">' + KR.ladder.map((x, i) => '<i class="' + (KR.res[i] ? 'w' : i === s ? 'l' : '') + '"></i>').join('') + '</div>' + kingLives(KR.lives, brk) + '<span>' + (win ? '已击败 ' + (s + 1) + ' / 5 · 下一关：<b>' + (KR.open ? GM.ARCH[KR.ladder[s + 1]].name : '???') + '</b> · ' + KR.tags[s + 1] : '') + '</span>';
    show('over-king', true);
    $('btn-again').textContent = win ? '下一关 ▶' : dead ? '原班对手再战' : '重打本关';
    show('btn-kreroll', dead);
    return false;
  }
  function kingVictory() {
    KR.done = true;
    let n = 1; try { n = (+localStorage.getItem('ph_king_titles') || 0) + 1; localStorage.setItem('ph_king_titles', n); } catch (e) {}
    const me = GM.ARCH[KR.arch], tot = KR.res.reduce((t, r) => [t[0] + r.sc[0], t[1] + r.sc[1]], [0, 0]), rt = KR.res.reduce((t, r) => t + r.retry, 0);
    const crown = '<svg class="kw-crown" viewBox="0 0 16 10" shape-rendering="crispEdges"><path fill="#ffd34d" d="M1 3h1v1h1v1h1v-1h1v-1h1v-2h1v-1h2v1h1v2h1v1h1v1h1v-1h1v-1h1v7h-14z"/><path fill="#c88a12" d="M1 8h14v2h-14z"/><path fill="#ff4b5c" d="M7 5h2v2h-2z"/><path fill="#5ad1ff" d="M3 6h1v1h-1zM12 6h1v1h-1z"/></svg>';
    $('king-panel').innerHTML = '<div class="kw-rays"></div>' + crown + '<canvas width="64" height="64" class="kf0 kw-face"></canvas><h2 class="kw-title" data-testid="king-title">斗牛之王</h2><p class="kw-sub">KING OF THE COURT · ' + me.name + ' 五连胜登顶</p>' +
      '<ol class="kw-list">' + KR.res.map((r, i) => '<li style="--d:' + (0.9 + i * 0.18) + 's"><em>' + (i + 1) + '</em><canvas width="32" height="32" data-k="' + r.k + '"></canvas><span>' + GM.ARCH[r.k].name + ' <small>' + GM.ARCH[r.k].ovr + '</small></span><b>' + r.sc[0] + ' : ' + r.sc[1] + '</b></li>').join('') + '</ol>' +
      '<p class="kw-stat">总比分 ' + tot[0] + ' : ' + tot[1] + ' · ' + kingLives(KR.lives) + ' · 第 ' + n + ' 次称王</p>' +
      '<div class="actions"><button class="primary" id="kw-again" data-testid="king-again">再闯一次</button><button id="kw-menu" data-testid="king-menu">返回主菜单</button></div>';
    $('king').className = 'overlay kw-on';
    const C = ['#ffd34d', '#ff4b5c', '#5ad1ff', '#7dff8a', '#ffffff'];
    $('king-fx').innerHTML = Array.from({ length: 60 }, (_, i) => '<i style="left:' + ((i * 37) % 100) + '%;background:' + C[i % 5] + ';--d:' + ((i * 0.13) % 2.6).toFixed(2) + 's;--x:' + (((i * 53) % 40) - 20) + 'px"></i>').join('');
    kingShow();
    kingFace('.kf0', KR.arch, 0);
    $('king-panel').querySelectorAll('.kw-list canvas').forEach((cv) => portrait(cv, GM.ARCH[cv.getAttribute('data-k')], GM.TEAMS[1]));
    $('kw-again').addEventListener('click', () => { kingLadder = null; kingNew(); }); $('kw-menu').addEventListener('click', toMenu);
    PH.audio.play('horn'); setTimeout(() => PH.audio.play('win'), 500); setTimeout(() => PH.audio.play('cheer'), 1100);
  }
  function kingOk() { const b = $('king-panel').querySelector('.actions .primary'); if (b) b.click(); }
  function startMatch(same, go) {
    if (screen === 'menu' && $('menu').dataset.view === 'manager') { $('manager-board').querySelector('[data-gm-main]')?.click(); return; }
    if (same && managerMatch && screen === 'play') {
      if (G.winner >= 0) continueManager(); else playManager();
      return;
    }
    if (screen === 'menu' && $('menu').dataset.view === 'circuit') { PH.circuitView.primary(); return; }
    if (same && circuitMatch && screen === 'play') { if (G.winner >= 0) circuitRoute(); else playCircuit(); return; }
    if (screen === 'menu' && !PH.frontend.canStart()) return;
    if (room.role === 'guest') return;
    if (opts.mode === 'king' && !go) { tuneClose(); kingGo(same); return; }
    if (opts.mode === 't3' || opts.mode === 'online') {
      const t3 = opts.mode === 't3';
      if (!t3 && !room.links.has(1)) return;
      const seats = t3 && room.role === 'host' ? PH.frontend.seats() : null;
      const config = same && !t3 && matchConfig ? { ...matchConfig, intro: opts.intro, court: pickCourt() } : { mode: opts.mode, court: pickCourt(), clock: opts.clock, target: opts.target, diff: opts.diff, fb: opts.fb, glen: opts.glen, travel: opts.travel === 'on', fouls: opts.fouls === 'on',
        ...(t3 ? { brain:opts.brain, ...(seats ? { seats, introRound: ++nextIntroRound, intro: opts.intro } : {}),
          slots: lobby3.map((s, i) => ({ arch: s.arch, role: seats && room.links.has(seats.indexOf(i)) ? 'remote' : s.role === 'waiting' ? 'cpu' : s.role })) }
          : { arch0: opts.arch0, arch1: pickArch(opts.arch1, opts.arch0), intro: opts.intro }) };
      if (room.role === 'host') {
        if (!room.code) return;
        room.active = true;
        rooms.broadcast({ type: 'start', config });
      }
      const teamControl = t3 && !room.role && opts.opponent !== 'online' && control3 === 'team';
      const slot = teamControl ? localTeamSide() * 3 : t3 ? (seats ? seats[0] : localControlSlot()) : 0;
      launchRoomMatch(config, slot, teamControl);
      return;
    }
    tuneClose();
    PH.audio.ensure(); PH.audio.play('start'); PH.audio.startMusic();
    if (opts.mode === 't5') { start5(); return; }
    if (PH.T5) { PH.T5.stop(); PH.render5.restore(); } show('hud5', false); show('over5', false); show('btn-cam', true); show('btn-disp', true); show('btn-box5', false); if (PH.box5 && PH.box5.isOpen()) PH.box5.close();
    const kg = opts.mode === 'king' && KR, tr = opts.mode === 'train';
    if (!kg && !tr && (!same || !lastArch || opts.arch1 === 'random')) lastArch = { a0: opts.arch0, a1: pickArch(opts.arch1, opts.arch0) };
    const pair = tr ? practicePicks() : kg ? null : [lastArch.a0, lastArch.a1];
    R.setScene(tr ? practiceCourt : pickCourt());
    if (!tr) CFG.shotClock = opts.clock;
    if (kg) GM.newGame({ mode: 'cpu', king:true, diff: Math.min(2, KING_T[KR.stage]), target: KR.target, arch0: KR.arch, arch1: KR.ladder[KR.stage], fb: opts.fb, glen: 0, cpuD: kingD(KR.stage), fouls: opts.fouls === 'on', travel: opts.travel === 'on' });
    else GM.newGame({ mode: opts.mode, diff: opts.diff, target: opts.target, arch0: pair[0], arch1: pair[1], fb: opts.fb, glen: opts.glen, fouls: opts.fouls === 'on', travel: opts.travel === 'on' });
    replaySaveReset();
    if (opts.intro !== 'off') GM.introStart();
    voWarm();
    if (!tr) PH.audio.play('crowdIn');
    stage.classList.toggle('intro', !!G.intro);
    screen = 'play'; paused = false; PH.input.clearSys(); PH.input.flush(); clearPf();
    show('tbpass', false); show('tbscreen', false); show('tbbounce', false); show('tblob', false); show('tballey', false); show('tbshow', false);
    show('btn-restart', true); show('btn-again', true);
    show('menu', false); show('king', false); show('picker', false); show('pause', false); show('over', false); show('help', false); show('hud', true); show('touch', isTouch); show('shotcard', false);
    show('scorebar', !tr); show('trainbar', tr); show('btn-panel', tr);
    panelOpen = tr && !narrow(); show('train', panelOpen); stage.classList.toggle('panel', panelOpen); camShift();
    if (tr) { trTab = 'dummy'; buildPanel(); }
    const p = G.players;
    scoreboardName(0, (opts.mode === '2p' ? '玩家 1 · ' : '你 · ') + p[0].arch.name);
    scoreboardName(1, (kg ? '第 ' + (KR.stage + 1) + ' 关 · ' : opts.mode === '2p' ? '玩家 2 · ' : '电脑 · ') + p[1].arch.name);
    $('btn-restart').textContent = tr ? '重置训练' : '重新开始'; $('btn-resume').textContent = tr ? '继续训练' : '继续比赛';
    touchHudKey = ''; cardId = -1; lastClock = null; pcards();
  }
  function resetPassHold() {
    if (screen === 'play5') PH.T5.T.passRange = PH.T5.T.yPass = null;
    else if (G.mode === 't3') {
      const s = PH.T3.T.k3?.[localSlot];
      if (s) s.range = s.yPass = s.aimHold = s.aimTrail = null;
    }
  }
  function setPause(on) {
    if (managerBox || !$('gm-break').classList.contains('hidden')) return;
    if (screen === 'play5') {
      if (PH.T5.T.phase === 'over') return;
      if (PH.box5.isOpen()) { PH.box5.close(); b5Pause = false; }
    } else if (screen !== 'play' || (on && G.phase === 'over')) return;
    if (room.active) PH.netDiag?.event(on ? 'menu-open' : 'menu-close');
    if (on) { replaySavedUntil = 0; resetPassHold(); }
    paused = on; clearPf(); setView('main'); show('pause', on);
    if (!on) show('help', false);
  }
  // 首页和暂停共用一级设置；比赛中优先显示继续比赛，重开和退出留在末尾。
  let setV = 'main';
  function setView(v) {
    setV = v; for (const k of ['main', 'rules', 'sound', 'disp', 'forfeit']) show('set-' + k, k === v);
    $('pause').classList.toggle('inmenu', screen === 'menu');
    $('pause').querySelector('.panel').classList.toggle('wide-sub', v === 'rules');
    show('btn-thoughts', screen === 'menu' || screen === 'play' && !!managerMatch);
    // 5V5 的显示设置只有球员信息（入场动画/投篮反馈/回放/特写/热区是 1V1/3V3 的）
    for (const id of ['btn-intro', 'btn-fb', 'btn-hz', 'btn-stamina', 'btn-arrow', 'btn-poss']) show(id, screen !== 'play5');
    $('set-title').textContent = v === 'forfeit' ? '放弃本场？' : v === 'rules' ? '比赛规则' : v === 'sound' ? '声音' : v === 'disp' ? '显示' : '设置';
    if (v === 'main' && screen === 'play' && G.mode === 't3')
      $('set-title').textContent += PH.T3.T.brain ? ' · AI 大脑' : ' · 原版';
    setLabels(); clearPf();
  }
  function setLabels() {
    $('btn-music').textContent = '音乐 ' + (PH.audio.musicOn ? '开' : '关');
    $('btn-sfx').textContent = '音效 ' + (PH.audio.sfxOn ? '开' : '关');
    $('btn-info').textContent = '球员信息 ' + (opts.info === 'show' ? '显示' : '隐藏');
    $('btn-thoughts').textContent = (screen === 'menu' ? '经理人 · ' : '') + '球员想法 ' + (G.vopt.thoughts ? '开' : '关');
    $('btn-thoughts').setAttribute('aria-pressed', String(!!G.vopt.thoughts));
    $('btn-intro').textContent = '入场动画 ' + (opts.intro !== 'off' ? '开' : '关');
    $('btn-fb').textContent = '投篮反馈 ' + (opts.fb === 'detail' ? '详细' : '精简');
    $('btn-hz').textContent = '热区显示 ' + (G.vopt.hz !== false ? '开' : '关');
    $('btn-stamina').textContent = '体力条 ' + (G.vopt.stamina !== false ? '开' : '关');
    $('btn-arrow').textContent = '操作箭头 ' + (G.vopt.arrow !== false ? '开' : '关');
    $('btn-poss').textContent = '球权提示 ' + (G.vopt.poss === 'off' ? '关' : '开');
    $('btn-netstat').textContent = '帧数与延迟 ' + (opts.netstat !== 'off' ? '开' : '关');
    $('btn-fs').textContent = '自动全屏 ' + (FS.on ? '开' : '关');
    $('btn-vo').textContent = '球员配音 ' + (PH.audio.voOn ? '开' : '关');
    $('btn-callvo').textContent = '要球喊声 ' + (PH.audio.callOn ? '开' : '关');
  }
  function togglePanel(on) { if (screen !== 'play' || G.mode !== 'train') return; panelOpen = on == null ? !panelOpen : on; show('train', panelOpen); stage.classList.toggle('panel', panelOpen); camShift(); if (panelOpen) buildPanel(); }

  // ---------- 操作说明（竖排：动作 → 按键） ----------
  const K = (t, c) => '<kbd' + (c ? ' class="' + c + '"' : '') + '>' + t + '</kbd>';
  const or = '<span>或</span>';
  const HELP = {
    k1: { move: K('W') + K('A') + K('S') + K('D'), sprint: K('左 Shift'), a1: K('J') + or + K('空格'), a2: K('K'), a3: K('L'), hesi: K('H'), post: K('U'), pause: K('Esc') + or + K('P'), music: K('M') },
    k2: { move: K('↑') + K('←') + K('↓') + K('→'), sprint: K('小键盘 0') + or + K('右 Shift'), a1: K('小键盘 1') + or + K(','), a2: K('小键盘 2') + or + K('.'), a3: K('小键盘 3') + or + K('/'), hesi: K('小键盘 5'), post: K('O'), pause: K('Esc'), music: K('M') },
    pad: { move: K('左摇杆', 'g'), sprint: K('RT', 'g'), a1: K('X', 'x'), a2: K('RT', 'g') + '+' + K('X', 'x'), a3: K('B', 'b'), hesi: K('右摇杆按下 (R3)', 'g'), a3r: K('B', 'b') + or + K('拨右摇杆', 'g'), post: K('LT', 'g'), blk: K('Y', 'y'), stl: K('X', 'x'), stance: K('LT', 'g'), pause: K('Menu ≡', 'g'), music: '<span>键盘 M</span>' },
  };
  // 说明行：有演示的动作后面带“演示”按钮
  const TIPN = { 原地犹豫: 'prep', 体前变向: 'cross', 胯下运球: 'legs', 背后运球: 'behind', 内外假晃: 'inout', 转身过人: 'spin', 后撤步: 'stepback', 犹豫步: 'hesi', 双重变向: 'dbl', 遛狗过人: 'sham', 拽回后撤: 'snatch', 犹豫爆发: 'hgo',
    定点跳投: 'set', 急停跳投: 'pullup', 漂移跳投: 'drift', 后仰跳投: 'fade', 后撤步跳投: 'sbshot', 假动作: 'pump', 冲刺扣篮: 'sdunk', 三步上篮: 'lay', 跳步上篮: 'hop', 欧洲步: 'euro', 抛投: 'floater', 顶人: 'post', 勾手: 'hook', 背身后仰: 'postfade' };
  const tipB = (id, nm, ds) => GM.TIPS[id] ? '<button class="tipb" data-tip="' + id + '" data-tn="' + nm + '" data-td="' + String(ds).replace(/<[^>]+>/g, '').replace(/"/g, '') + '" data-testid="tip-' + id + '">' + IC.svg('play', 'hi') + '演示</button>' : '';
  // 帮助面板里徽章说明的措辞（覆盖 game.js 的简短描述）
  // V3.9o 团队徽章说明（数值依次为 铜 / 银 / 金 / 名人堂）
  const BDESC = {
    cs: '接球 0.6 秒内出手，命中 +2 / 3.5 / 5.5 / 7.5%，绿区 +8 / 15 / 25 / 36%，出手提前 0.02 / 0.035 / 0.05 / 0.065 秒。战术跑出、掩护后或空位接球时再加成',
    dimer: '队友接到你的传球后 1.5 秒内跳投或上篮，命中 ×1.01 / 1.015 / 1.025 / 1.035，绿区 ×1.03 / 1.05 / 1.07 / 1.10',
    needle: '你的传球被截概率 ×0.88 / 0.80 / 0.70 / 0.60，防守人够球范围 ×0.95 / 0.92 / 0.88 / 0.84',
    bailout: '投篮、上篮或扣篮中改传时更快稳住球。跳传和篮下分球的落点误差 ×0.75 / 0.6 / 0.45 / 0.3，被截概率 ×0.85 / 0.75 / 0.65 / 0.55',
    breaker: '球权转换后 4 秒内传出 9 米以上的长传，球速 +8 / 12 / 16 / 22%，误差 ×0.7 / 0.55 / 0.4 / 0.25，被截 ×0.8 / 0.7 / 0.6 / 0.5',
    postpm: '背打中（或背身接球后）传出，被截 ×0.8 / 0.7 / 0.6 / 0.5；接球人 1.5 秒内出手，命中 ×1.02 / 1.03 / 1.045 / 1.06，绿区 ×1.05 / 1.08 / 1.12 / 1.16',
    brick: '掩护撞击分数 ×1.16 / 1.29 / 1.46 / 1.64（更容易挡出“好掩护”或“挡倒”），你被撞的晃动减半',
    dodger: '被掩护时撞击分数 ×0.9 / 0.83 / 0.75 / 0.67，被挡时间同比例缩短',
    intercept: '截传够球范围 ×1.06 / 1.1 / 1.15 / 1.2，截下概率 ×1.12 / 1.2 / 1.3 / 1.4',
    anchor: '对手在离筐 3 米内终结、你在他 2.5 米内（协防也算）时，干扰 ×1.06 / 1.1 / 1.15 / 1.2，被盖概率 ×1.1 / 1.17 / 1.25 / 1.35',
    chaser: '投篮篮板的抓取范围 ×1.06 / 1.1 / 1.15 / 1.2',
    boxout: '对方出手后，你离篮筐比贴身的进攻人更近（1.6 米内）时，他的篮板范围 ×0.88 / 0.8 / 0.7 / 0.6',
  };
  const TIER_ROWS = [['四档', '铜 / 银 / 金 / 名人堂。档位按球员能力自动分配，徽章说明里的数值是金档'],
    ['常规徽章', '持有名单不变，档位按对应能力算。铜档效果约为金档的 65%，银档约 85%，名人堂约 125%。例：神射手（金）跳投受干扰 -25%，铜 -16%，银 -21%，名人堂 -31%；无限射程（金）9.4 米，铜 8.8 米，银 9.1 米，名人堂 9.85 米'],
    ['团队徽章', '按能力全自动分配，不占球员卡上的 4 个徽章位。触发时屏幕两侧弹出徽章，颜色代表档位']];
  const TEAMSK_ROWS = [['和 1V1 专属', '1V1 专属在 5V5 照样生效（触发时插屏冻结约 1 秒）。下面 5 种团队专属只在 5V5 生效，触发时不冻结比赛：LED 横幅、本人头顶浮字，再加一个徽章芯片。你这一方触发传球大师、空位创造或掩护大师后，如果这一回合得分，进球后补一个 0.6 秒的短插屏特写（这时已是死球）'],
    ['传球大师', '约基奇“约老师手术刀”、哈利伯顿“哈利长传”、特雷·杨“冰吹高吊”。传出创造性传球时触发：跳传、突破分球、击地、高吊 / 空接、9 米以上长传、传给空切的队友。这记球不会被截、落点零误差；接球人 1.6 秒内的跳投或上篮干扰减半、不会被盖、绿区 ×1.7。冷却较长，每人每场大约 4 次'],
    ['组织核心', '东契奇“魔术指挥”、詹姆斯“国王视野”。本人持球发起战术或挡拆时触发：之后 10 秒全队传球被截概率 ×0.6；队友接球 2 秒内出手，命中 ×1.06、绿区 ×1.3'],
    ['空位创造', '哈登“大胡子突分”、坎宁安“凯德突分”。本人突破到离筐 4.5 米内，把球分给外线或中距离的队友时触发：这记球不会被截；接球人 1.5 秒内跳投，干扰 ×0.35、绿区 ×1.5、命中 ×1.08'],
    ['掩护大师', '萨博尼斯“萨博人墙”、戈贝尔“巨闸顺下”。本人的挡拆或无球掩护撞上防守人时触发：至少挡出“好掩护”，40% 直接“挡倒”；之后 2.5 秒内，掩护人顺下 / 外弹的出手和被掩护持球人的出手，干扰减半、绿区 ×1.5'],
    ['防守指挥', '追梦格林“追梦指挥”、文班亚马“外星指挥”。本人在场防守、对方发起挡拆或战术时触发：之后 8 秒，全队被掩护撞击分数 ×0.7、干扰 ×1.15、截传范围 ×1.15']];
  const SK1_ROWS = [['哈利超远', '哈利伯顿：7.5 米外定点或急停三分。无视干扰、不可被盖，绿区 ×1.7，完美出手必进'],
    ['冰吹深三', '特雷·杨：运球动作后 0.85 秒内，在 7.5 米外急停或后撤步三分。无视干扰、不可被盖，绿区 ×1.7，完美出手必进'],
    ['大胡子后撤', '哈登：三分线外后撤步跳投。无视干扰、不可被盖，绿区 ×1.7，完美出手必进'],
    ['追梦掏球', '追梦格林：抢断判定时距持球人小于 1.4 米，伸手碰到球时必定掏下（对方正在上篮、扣篮或护球时除外），冷却 20 秒'],
    ['立陶宛背打', '萨博尼斯：背打累计 0.6 秒以上后出手勾手或转身跳投。无视干扰、不可被盖，绿区 ×1.7，完美出手必进'],
    ['法国巨闸', '戈贝尔：对手在篮下 3.4 米内出手、你在他 2.4 米内起跳封盖，只要手碰到球就必定盖帽'],
    ['外星封锁', '文班亚马：对手在篮下 3.4 米内出手、你在他 2.4 米内起跳封盖']];
  const gT = (t, rows) => '<div class="mgroup"><h3>' + t + '</h3>' + rows.map((r) => { const id = r[2] || TIPN[r[0]]; return '<div class="mrow"><b>' + r[0] + '</b><span>' + r[1] + (id ? tipB(id, r[0].replace(/<[^>]+>/g, ''), r[1]) : '') + '</span></div>'; }).join('') + '</div>';
  function helpBody(tab) {
    if (tab === 't5a') {
      // V3.9b：5V5 专用能力（数值来自 NBA 2K 能力值）。和 1V1 共用的能力不重复计算
      const row = (a, note, eff) => '<div class="krow"><div class="kact">' + a + (note ? '<small>' + note + '</small>' : '') + '</div><div class="kkeys a5e">' + eff + '</div></div>';
      const head = (t, r) => '<div class="khead"><b>' + t + '</b><span>' + r + '</span></div>';
      return '<div class="klist">' +
        head('5V5 专用能力', '影响什么') +
        row('传球准确', 'Pass Accuracy', '球速快慢（±10%）、落点偏差（0~0.6 米，长传 / 高吊更大）、被截的机会（±30%）') +
        row('传球意识', 'Pass IQ', '读秒传球的快慢、会不会避开被卡住的传球线路、传球方式选得对不对') +
        row('传球视野', 'Vision', '看得到多宽的队友、会不会转移到弱侧、多看重“谁空着”；你控球时自动选人也会更偏向空位') +
        row('投篮意识', 'Shot IQ', '被贴防、位置不好时放弃强投改去找传球；意识低的人更爱单干') +
        row('球商', 'Intangibles', '无球空切的频率和时机、拉开空间的距离') +
        row('协防意识', 'Help Defense IQ', '补防反应快慢（0.05~0.45 秒）、往篮下收缩多少、绕掩护快慢、换防判断') +
        row('传球预判', 'Pass Perception', '截传范围（±20%）和成功率（±30%）、抢先移向传球落点') +
        row('手感', 'Hands', '低于平均的人接快球 / 偏球可能脱手') +
        head('和 1V1 共用', '不重复计算') +
        row('投篮 / 上篮 / 扣篮', '', '出手命中、投篮条宽度，和 1V1 完全一样') +
        row('抢断 / 盖帽 / 防守', '', '贴身抢断、盖帽、干扰投篮；截传距离也算一部分抢断') +
        row('进攻 / 防守篮板', '', '抢篮板、卡位，和 1V1 一样（弹跳、力量也有影响）') +
        row('力量 / 体重', '', '掩护质量：卡人范围和卡人时长') +
        '<p class="hnote">能力中位数的球员表现和平均水平一样；高于或低于中位数越多，差别越大。数据：NBA 2KLab 球员能力值。</p>' +
        '</div>';
    }
    if (tab === 't3') {
      const row = (act, note, keys) => '<div class="krow"><div class="kact">' + act + '<small>' + note + '</small></div><div class="kkeys">' + keys.map(k => K(k)).join(or) + '</div></div>';
      const head = t => '<div class="khead"><b>' + t + '</b><span>键盘</span></div>';
      return '<div class="klist">' +
        head('与 1V1 共用') +
        row('移动', '按住左 Shift 加速', ['WASD', '方向键']) +
        row('投篮 / 盖帽 / 篮板', '轻点假投，长按蓄力，在绿区松手', ['J', '空格']) +
        row('终结 / 抢断', '向篮筐突破时扣篮或上篮，散球时飞扑', ['K']) +
        row('运球 / 贴防', '持球配方向做动作，防守时按住', ['L']) +
        row('犹豫步', '松开时配方向突破', ['H']) +
        row('背打 / 贴防', '按住', ['U']) +
        row('右摇杆', '快拨做动作，长推投篮，防守向上举手', ['右 Shift + 方向键']) +
        head('3V3 团队配合') +
        row('传球 / 要球 / 防守切人', '同方向点按选近、长按选远。传出后按住做传切。全队模式接球自动切人，防守可手动切人', ['O']) +
        row('假传真上', '持球时朝队友点按假传，随后继续突破或按 K 终结。收步时也能做，想真传随时按 O。手柄按下左摇杆', ['G', 'L3']) +
        row('假投真传', '按住 J 起投，球离手前按传球。轻点 J 做假动作时也能传，方向回中自动选队友', ['O', 'N', 'I']) +
        row('击地 / 手递手', '贴近队友时手递手。无球按住掩护，防守按住站定', ['N']) +
        row('高吊 / 空接', '单击高吊，双击抛空接。无球切入时单击要空接', ['I']) +
        row('指定传球', '按住 E，再按队友头顶的 O 或 N。手柄按住 RB，再按 A 或 B', ['E + O', 'E + N']) +
        row('自动转头观察', '开启 AI 大脑时全员自动观察。持球时看筐、看接应，侧翼防守时兼顾对位人和球。无需按键', []) +
        row('看人假传（可选）', '持球时按住 E，朝队友点一下方向。手柄按住 RB 轻拨左摇杆。看到转头送肩后松开，往另一侧突破。方向仍会带动脚步', ['E + 方向', 'RB + 左杆']) +
        row('叫挡拆 / 包夹', '持球叫挡后，接触前再按 R / LB 提前顺下，加按左 Shift / RT 让射手提前外弹。无球叫掩护，防守包夹', ['R']) +
        row('叫投 / 接空接', '无球叫队友投篮。接空接时跑向金圈，等头顶双圈变绿后轻点', ['J', '空格']) +
        row('空切', '无球时拨动右摇杆', ['右 Shift + 方向键']) +
        row('球员信息', '显示或隐藏两侧球员卡', ['B']) +
        '<p class="tnote">Xbox 手柄沿用球队布局。X 投篮或抢断，RT + X 终结，Y 盖帽，LT 背打或贴防，右摇杆运球。A 传球、要球或切人，B 击地或掩护，Y 高吊、双击抛空接，无球按 Y 要空接、X 接空接或叫投。RB 指定传球，LB 叫掩护或包夹。</p></div>';
    }
    if (tab === 't5') {
      // V3.9：5V5 按键完全对照 NBA 2K 的 Xbox 默认布局；键盘是同一套键的镜像
      const row = (a, note, keys) => '<div class="krow"><div class="kact">' + a + (note ? '<small>' + note + '</small>' : '') + '</div><div class="kkeys">' + keys + '</div></div>';
      const head = (t) => '<div class="khead"><b>' + t + '</b><span>Xbox 手柄 · 键盘</span></div>';
      const kb = (p, k) => p + '<span>·</span>' + k;
      const X = K('X', 'x'), A = K('A', 'a'), B = K('B', 'b'), Y = K('Y', 'y'), G2 = (t) => K(t, 'g');
      return '<div class="klist">' +
        head('通用') + row('移动', '方向跟着镜头：转播镜头里推上 = 往屏幕上方跑', kb(G2('左摇杆'), K('W') + K('A') + K('S') + K('D'))) + row('加速', '按住，消耗体力', kb(G2('RT'), K('左 Shift'))) +
        row('暂停 / 镜头设置', '暂停菜单 → 镜头：2K 镜头 / 转播、远近、高度', kb(G2('Menu ≡'), K('Esc') + or + K('P'))) +
        row('数据面板', '比赛暂停；双方 Box（含替补）、球队对比、传球 / 组织、换人；暂停菜单 → 数据 也能打开', kb(G2('View ⧉'), K('Tab'))) +
        row('换人', '直接打开数据面板的换人页', kb(G2('十字键↓'), K('B') + or + K('4'))) +
        row('面板切页签', '', kb(G2('LB') + G2('RB'), K('←') + K('→'))) +
        row('面板换人', '先选场上一人，再选一名替补，下个死球生效（显示“待换”）；再选一次“待换”的人取消；最下面是自动换人开关', kb(G2('十字键') + '+' + A, K('↑') + K('↓') + '+' + K('J'))) +
        row('关闭面板', '', kb(B, K('Tab') + or + K('Esc'))) +
        head('进攻') + row('投篮', '按住蓄力、条涨到绿区松手；轻点 = 假投；突破中按 = 上篮', kb(X, K('J') + or + K('空格'))) +
        row('拉杆上篮', '轻点起手，起跳后、球离手前再按投篮；条涨到蓝区松手', kb(X, K('J') + or + K('空格'))) +
        row('扣篮', '突破中按住加速再按投篮', kb(G2('RT') + '+' + X, K('左 Shift') + '+' + K('J'))) +
        row('专业摇杆（Pro Stick）', '推杆立即运球，快拨只做动作；持续长推转投篮，回中松手出手。假投后推杆立即上下步，长推接后续投篮；突破终结按住计时', kb(G2('右摇杆'), K('↑') + K('←') + K('↓') + K('→'))) +
        row('正前快拨：犹豫 / 转身', GM.spinHelp() + ' 科比另有斜前招牌。', kb(G2('快拨右摇杆'), K('方向键'))) +
        row('犹豫步', '按住双臂向两侧展开，单手托球假突，松手按左摇杆方向接招', kb(G2('R3'), K('H'))) +
        row('运球接急停', '高控球或脚踝终结者/运球如丝可随时接干拔，后撤步大师仅限后撤步；其他球员等动作做完', kb(X, K('J'))) +
        row('传球', '左摇杆从持球人脚下指向画面中的队友，回中时自动选人。方向明确按下即传；两名队友几乎同向时，点按松开选近，按住选远。', kb(A, K('K'))) +
        row('击地传球 / 手递手', '按下立即击地传球；贴着队友（2.2 米内）按 = 直接手递手', kb(B, K('L'))) + row('高吊 / 空接', '单按高吊；双击抛空接。接应时看头顶双圈贴合，轻点 X / J。', kb(Y, K('I'))) +
        row('背打 / 护球', '按住', kb(G2('LT'), K('U'))) + row('叫挡拆', '按住到掩护结束外弹，松开顺下。接触前再按一次提前顺下，加按左 Shift / RT 提前外弹', kb(G2('LB'), K('R'))) +
        row('图标传球', '按住 RB，队友头顶出现 A / B / X / Y / LT，再按对应键传给他（键盘显示 K / L / J / I / U）', kb(G2('RB') + '+图标', K('E') + '+图标')) +
        row('接球即投 / 即传 / 即招式', '传球飞来时提前按：X 接球即投 / A 接球即传 / 右摇杆 接球即招式（键盘 J / K / 方向键）', kb(X + A + G2('右摇杆'), K('J') + K('K') + K('↑') + K('←') + K('↓') + K('→'))) +
        row('假投真传', '起投后、球离手前按传球，轻点假投时也能传。方向回中自动选队友，传球高手能更晚改传', kb(A + B + Y, K('K') + K('L') + K('I'))) +
        row('空中分球', '上篮或扣篮出手前按传球，越晚越容易失误', kb(A + B + Y, K('K') + K('L') + K('I'))) +
        head('战术呼叫 · 进攻') +
        row('快速战术', '本队风格最常用的 4 个', kb(G2('十字键↑'), K('1'))) +
        row('战术库', '再按一次翻页：牛角、西班牙挡拆、手递手、电梯门、Floppy、低位单打、Pistol，以及“交给教练 / 自己叫”', kb(G2('十字键←'), K('2'))) +
        row('挡拆呼叫', '选一名队友上来挡拆；也可以叫手递手、无球掩护', kb(G2('十字键→'), K('3'))) +
        row('选择', '弹出选择条后按对应键；4 秒不选、同一方向再按一次、被抢断或球权转换时自动收起；进攻时间剩不到 5 秒时战术自动中止，改为单打', kb(A + B + X + Y, K('K') + K('L') + K('J') + K('I'))) +
        head('防守') + row('切换球员', '切到离球最近的队友', kb(A, K('K'))) + row('换防', '长按：把离你最近的进攻人换成你的对位', kb(A + '（长按）', K('K') + '（长按）')) +
        row('图标换人', '按住 RB，再按队友头顶的图标', kb(G2('RB') + '+图标', K('E') + '+图标')) +
        row('抢断', '右摇杆往下 / 左右也是抢断', kb(X, K('J'))) + row('盖帽 / 篮板', '', kb(Y, K('I'))) +
        row('强硬防守（Intense-D）/ 卡位', '按住；投篮出手后按住 = 卡位', kb(G2('LT'), K('U'))) + row('举手', '右摇杆往上', kb(G2('右摇杆↑'), K('↑'))) +
        row('站定挡人（造犯规）', '按住原地站死，靠身体挡突破；本作不吹犯规，只是更不容易被撞开', kb(B + '（按住）', K('L') + '（按住）')) +
        row('包夹', '叫一个队友去夹持球人，再按一次取消', kb(G2('LB'), K('R'))) +
        head('战术呼叫 · 防守') +
        row('防守策略', '包夹 / 紧盯外线 / 收缩禁区 / 自动', kb(G2('十字键↑'), K('1'))) +
        row('防守阵型', '人盯人 / 2-3 联防 / 全场紧逼 / 自动', kb(G2('十字键←'), K('2'))) +
        row('挡拆对策', '换防 / 挤过 / 下沉 / 夹击', kb(G2('十字键→'), K('3'))) +
        '</div>' + gT('战术简介', [
          ['牛角', '两名大个站在罚球线两侧，持球人选一边打挡拆，另一个大个拉开或者下顺'],
          ['西班牙挡拆', '挡拆的同时，第三个人给挡拆人做背掩护'],
          ['手递手', '大个在外线接球，递给绕过来的射手'],
          ['电梯门', '射手从两名掩护人中间穿出，两人随即合拢，挡住追防的人'],
          ['Floppy', '射手从底线出发，借两侧的掩护选一边跑出来接球'],
          ['低位单打', '把球送进低位，其余人拉开空间'],
          ['Pistol', '快攻落位之前，后卫和侧翼在弧顶快速打手递手和挡拆'],
          ['高位策应', '遇到联防时，把球交给罚球线附近的人分球']]) +
        '<p class="tnote">和 2K 一样，控制权会自动跟着球走：传球后切到接球人，球权转换后切到离球最近的防守人。和 2K 一样，你控制的球员脚下有一圈队色细圈，下面是金色体力条和带星号的名字；对方持球人只显示名字。左上角信息卡是你控制的球员，右上角是他的直接对位（设置 → 显示 → 球员信息 可关闭）；防守时脚下的黄色箭头指向你该防的人（Who To Guard）。1V1 里的所有动作（运球包、连招、后撤步、转身、背打顶人、勾手、后仰、投篮条绿区、上篮扣篮包、高阶上篮、盖帽手球判定、抢断、身体对抗、体力、徽章、热区、配音）在 5V5 里都一样。</p>' +
        '<p class="tnote">各队会按阵容采用不同的默认进攻风格（五外、挡拆、低位、无球跑动、球星单打），队友会自动拉开空间。</p>' +
        '<p class="tnote">规则：全场 5 对 5，四节；24 秒进攻（前场篮板重置为 14 秒）；不吹犯规、不罚球、不判回场，出界由另一队边线发球；平局打加时。体力低的球员在死球时自动换下，屏幕上方会出现队色换人条（下 谁 体力% ↔ 上 谁）；数据面板 → 换人 可以手动换人，或关掉自动换人（只管你的球队，电脑队始终自动）。左上 / 右上信息卡底部的体力条和场上脚下的金色体力条是同一个体力值，25 以下变红。数据面板里每列最高值绿色高亮，达到精英线为金色，失误最多为红色；★ 是你当前控制的球员。镜头默认是 2K 镜头：机位在进攻方向后上方、对着进攻篮筐，左右对称；球在后场时镜头拉远拉高看全前场，过半场后连续推近压低到半场取景；攻防转换时镜头快速转 180 度（转身期间摇杆方向不变）；摇杆往上推就是朝进攻篮筐跑。镜头这一侧的篮架会变成半透明，挡不住球员。第一节和加时赛先跳球（场边低机位，拨球后升起转到 2K 镜头），第二、三节由输掉开场跳球的一队发边线球，第四节由赢得跳球的一队发球。发球时镜头会保证看得到发球人和球。2K 镜头下比分条在底部正中。暂停 → 镜头可以换成转播镜头（侧面），并调远近 0~10、高度（2K 镜头 0~20，转播 0~10；2K 镜头默认远近 5、高度 10，就是实机取景），和 2K 的镜头设置一样。</p>';
    }
    if (tab === 'stars') {
      const g = gT;
      const st = GM.ROSTER.filter((k) => GM.ARCH[k].star && GM.ARCH[k].skill).map((k) => { const a = GM.ARCH[k]; return [a.name + ' · ' + a.skill.name, '条件：' + a.skill.cond + '。效果：' + a.skill.eff + '。', 'sk-' + a.skill.id]; });
      return '<p class="tnote" style="margin:0 0 8px">必杀技不需要额外按键：满足苛刻条件后脚下出现金色光圈，再用正常操作做出对应动作就会自动释放，全屏插画并短暂定格。每次释放后冷却 18 秒。</p>' +
        g('球星必杀技', st) +
        (() => { const AT = {}; GM.ATTRS.forEach((t) => { AT[t[0]] = t[2]; }); Object.assign(AT, R5TIP); return AGRP.map((x) => g('属性 · ' + x[0], x[2].map((k) => [k[1], AT[k[0]] || '']))).join(''); })() +
        (() => { const have = new Set(st.map((r) => r[0].split(' · ')[1])), add = SK1_ROWS.filter((r) => !have.has(r[0])); return add.length ? g('新增 1V1 专属', add) : ''; })() +
        g('5V5 团队专属（只在 5V5 生效）', TEAMSK_ROWS) +
        g('徽章等级', TIER_ROWS) +
        g('徽章', Object.keys(GM.BADGES).filter((k) => !GM.BADGES[k].five).map((k) => [IC.svg(k, 'hi') + GM.BADGES[k].name, GM.BADGES[k].desc])) +
        g('团队徽章（数值依次为 铜 / 银 / 金 / 名人堂）', Object.keys(GM.BADGES).filter((k) => GM.BADGES[k].five).map((k) => [(IC.has(k) ? IC.svg(k, 'hi') : '') + GM.BADGES[k].name, BDESC[k] || GM.BADGES[k].desc]).concat([['合计上限', '同一次出手，所有团队徽章加成合计最多命中 ×1.15、绿区 ×1.6（团队专属触发时绿区最多 ×1.9）；传球被截概率最低降到原来的 35%']]));
    }
    if (tab === 'moves') {
      const g = gT;
      return '<p class="tnote" style="margin:0 0 8px">按键只有几个，游戏会根据你当时的方向、速度和位置自动出对应动作。下面“前 / 后”指朝向篮筐 / 远离篮筐。</p>' +
        g('投篮键（三分线内外）', [['定点跳投', '站定、移动杆回中出手'], ['急停跳投', '跑动中松开移动杆出手'], ['漂移跳投', '横推移动杆再按投篮：站定时侧蹬，同向横跑时漂得更远，无需加速键'], ['后仰跳投', '按住“后”出手，干扰和被盖概率大幅降低'], ['后撤步跳投', '做完后撤步立刻出手'], ['假动作', '轻点投篮键，能骗防守人起跳']]) +
        g('完美出手（绿区）', [['必进', '投篮条卡在绿区松手：空位、轻度干扰都必进，大多是空心；只有被严重封堵（贴脸 50% 以上）才可能不进'], ['非完美', '稍早稍晚也能进，但多是磕筐、颠框、打板这类运气球'], ['绿区宽度', '跳投绿区比以前更宽一些，上篮扣篮不变'], ['出手弧度', '每人不同：低平弧线（詹姆斯、字母哥、内线）进球多是磕前沿滚进；高抛弧线（库里、东契奇）空心更多']]) +
        g('投篮包（每个球员不同，选人界面可看）', [['出手速度', '快的投篮条走得快、防守人来不及扑上来，但更难卡准绿区；慢的反过来'], ['出手点', '高出手点更难被盖，低起手也要先提球再伸臂'], ['跳投节奏', '一段式在上升中顺势送球，1.5 段式在眉前短顿，二段式额前定球后再伸臂'], ['代表', '库里一段式快投、科比高点后仰带踢腿、东契奇慢速短顿、哈登左手额前推射、约基奇单腿金鸡、杜兰特长臂高点、奥尼尔低起肩推'], ['左手球员', '哈登、布伦森、福克斯、萨博尼斯、锡安、兰德尔等左手出手，默认左手运球']]) +
        '<p class="tnote" style="margin:0 0 8px">上篮和扣篮按真实规则：收球（0 步）后再走两步起跳。跑得越快步子越大，所以冲刺时离篮筐五六米就能启动。持球冲向篮筐时，脚下会提示“可扣篮 / 可上篮 / 抛投”。</p>' +
        g('扣篮怎么出（提示“可扣篮”时按终结键）', [['扣篮包', '每人只会自己扣篮包里的动作（选人详情里能看到）：力量型（奥尼尔这类大体重内线）双手 / 挂筐 / 隔扣为主，不会风车 360 拉弓；运动型（跑扣 + 弹跳都高）才有风车 / 360 / 拉弓 / 战斧；常规型以单双手、背扣为主；贴地型基本只能上篮'], ['轻按', '在自己的扣篮包里按情况选：底线杀入多出背扣；防守人正面堵着且身体明显占优才会隔扣；慢速收球多出双手；空位且是运动型会混进花式'], ['按住不放', '一直按到起跳，出扣篮包里最花的那几种；力量型按住是挂筐暴扣 / 大鲨鱼暴扣'], ['奥尼尔专属', '大鲨鱼暴扣：双手砸进去挂在筐上把篮架拉晃；有小概率直接把篮板扣碎'], ['沉底暴扣', '背打把防守人顶开后（他会踉跄一下），马上按扣篮键原地双手暴扣；被顶开的人这时很难盖到'], ['补篮 / 补扣', '自己或对手没投进，进攻篮板强的人起跳在篮筐附近碰到球，会直接空中补进'], ['连按两下', '双手暴扣（最稳，最不容易被盖）'], ['加速+右摇杆', '或加速 + 运球键 + 方向：推前双手扣，推左右侧身单手扣，推后花式扣'], ['隔扣能不能成', '看扣篮 + 弹跳 + 力量 + 身高，对比防守人的内线防守 + 盖帽 + 力量 + 身高；不占优硬扣容易被直接扇下'], ['长距离起跳', '全速冲刺时最后一步离筐更远，扣篮能力高的人能在 2.5 米外起跳滑翔扣进'], ['花式扣篮库', '运动型额外会滑翔单手扣、摇篮扣、空中双抽、剪刀腿，起跳时按扣篮包随机抽'], ['上篮库', '普通上篮随机出擦板 / 打板转身 / 挑篮 / 滑翔挑篮 / 高抛挑篮 / 错步上篮；离筐很近时不走三步，直接收球起跳'], ['盖帽判定', '必须防守人起跳后手真正碰到球才算盖帽，起跳太晚、太低或手差一点都盖不到，不会隔空盖'], ['自动改上篮', '起跳点够不到、扣篮能力不足或没体力时，自动改成上篮或抛投']]) +
        g('普通上篮会自动变成哪种', [['强吃上篮', '面前有人，但你更重、力量 75 以上：用肩膀扛开出手'], ['低手挑篮', '面前是更长的防守人，上篮 75 以上：手放低从侧下方挑，躲开封盖'], ['打板上篮', '从 45 度角切入：侧身擦板'], ['挑篮', '高速冲到篮下：直臂把球往前上方送'], ['单手上篮', '其余情况']]) +
        g('投篮键（突破中 / 靠近篮筐）', [['冲刺扣篮', '按住加速朝篮筐冲，按投篮键：能扣就扣，够不着自动上篮'], ['三步上篮', '朝篮筐跑动中按，提示“可上篮”时就能出；左侧用左手，右侧用右手'], ['上篮出手时机', '按住投篮键，条涨到顶（绿区）时松手；轻点会自动出手，长按不会触发拉杆'], ['转身上篮', '突破中在起跳前快速连按两下投篮键'], ['抛投', '面朝篮筐时轻拉“后”再按；或冲刺中离篮筐 3 到 4.5 米时按，很难被盖。背对篮筐往外跑时按出的是后仰跳投'], ['转身跳投', '背打刚松开、或转身过人后背对篮筐时按投篮键，转身面框跳投；按住不放直到条到顶'], ['捡地板球', '球在地上时靠近就会自动捡起，手长、控球好、拼抢积极的人够得更远；捡到时球会闪一下并有轻响'], ['反篮', '从底线一侧杀到篮下时自动使用'], ['双脚强起', '篮下慢速时按，跳停双脚起跳'], ['拉杆', '先轻点投篮起手，起跳后、球离手前再按投篮，按下就开始拉杆；等条涨到蓝区再松手']]) +
        g('高阶上篮（突破到篮下时，运球动作键 + 方向，以篮筐为前）', [['普通上篮', '推前'], ['跳步上篮', '推左或右，双脚跳向那一侧'], ['欧洲步', '推斜后左或斜后右，先反向跨一步，再落到推的那一侧'], ['抛投', '推正后'], ['出手时机', '按住不放，到绿区松开']]) +
        g('体力（脚下的条：黄 → 橙 40 以下 → 红闪 15 以下）', [['消耗', '加速跑、运球动作（连招越连越贵）、背打、上篮/扣篮、起跳封盖、抢断；耐力属性和“永动机”徽章让消耗变少'], ['恢复', '不加速时慢慢回，站着回得最快'], ['40 以下逐步变差', '跑速和加速变慢、过人变慢更难晃开人、投篮绿区变窄命中下降、起跳变低扣篮起跳点变近、防守干扰变弱、更容易被抢断'], ['见底', '体力 3 以下不能加速（跑不动），8 以下不能做运球动作（没体力），5 以下不能起跳封盖（跳不动），12 以下不能扣篮（没体力 改上篮）'], ['表现', '越累身体越前倾、喘气起伏越大，嘴边冒白气、流汗；见底时没球站着会双手撑膝；按了做不出来会弯腰喘一下并提示原因']]) +
        g('身体对抗（吨位 = 体重 + 身高 + 力量）', [['冲撞', '碰撞看吨位、速度和防守站姿，也有发力时机的差异。势均力敌时双方各退一步；力量接近时，即使扛住也会收肩、屈膝或让出身位，仍可继续操作；完全压制时胜方只小幅让位。输的一方会随冲撞程度踉跄、被撞开或倒地'], ['背打', '每顶一下都有撞击，吨位占优会把防守人一步步顶退'], ['上篮', '收球途中被更重的人撞到，路线被撞偏、命中下降'], ['扣篮', '吨位压过对手的隔扣会把人扣倒；小个子硬扣大个子更容易扣丢']]) +
        g('身体对抗与体力', [['每次碰撞', '双方都会掉体力，输的一方掉得更多'], ['体力影响', '体力越低越顶不动人；双方体力都很低时，碰撞多半是互相弹开'], ['终结路线有人', '上篮或扣篮途中撞上防守人：按吨位、体力、速度、终结和防守能力判定——顶开继续、扣篮改上篮 / 上篮被挤偏，或直接被挡下']]) +
        g('灵活度（运球动作的快慢和位移）', [['怎么算', '控球、加速、体重、身高一起决定。小个高控球后卫同一个动作做得更快、蹬得更远；笨重中锋动作更慢、位移更短'], ['大概差多少', '库里、欧文这类做变向比奥尼尔快约一倍，位移多出四成左右']]) +
        g('运球键 + 方向', [['行进换手', '持续向另一侧运球，球在低拍时自然换到外侧手。直跑或轻微修正方向会保留原手'], ['同侧悬停', '向持球手同侧横拨，先挂球再蹬出去；库里站定有胯下接背后，欧文和詹姆斯跑动中各有自己的出口'], ['体前变向', '反手斜前，或跑动中向反侧横拨：踩住一脚，球从身前低运换手，横向蹬出'], ['胯下运球', '站定时向非持球手一侧横拨，快而省体力，适合起手'], ['背后运球', '向非持球手一侧斜后快拨；贴防跑动时反侧横拨也可出。球从背后换到另一手'], ['原地犹豫', '站定或慢挪时正前快拨：前脚踩住，持球侧脚撤半步并单手提球。对手迎面扑来或掏空时可能失去重心；不接招就收回来'], ['内外假晃', '普通包向持球手一侧斜前快拨：同手往内点，再向外带出；其他球员看运球包'], ['转身过人', GM.spinHelp() + ' 1V1 也可以用运球键配方向；科比另有斜前招牌，具体入口看球员动作包。'], ['后撤步', '按“后”：前脚刹住，向后跳一步双脚落地，球收到胸前，接着按投篮'], ['犹豫步', '按住右摇杆按下 (R3) / H（玩家 2：小键盘 5），移动中也能起手；运球键回中按住仍可起手。刹停抖肩并向两侧展开双臂，单手托球假突；松手时推向持球手的反侧出体前变向，同侧或正前出突破，向后出后撤步，不推方向或不会对应动作则原地收招'], ['连招', '连续做不同的动作，晃人概率逐次提高'], ['灵活度（看控球）', '控球越好：动作越快、越早能接下一个动作、收招停顿越短、晃人越容易。真实控球达到干拔门槛（默认 88%），或有脚踝终结者/运球如丝，任何运球中按投篮都能立即干拔；后撤步大师仅限后撤步。其他球员须等动作完整结束才出手']]) +
        g('运球包（参考 2K：每个人同一个方向 + 运球键出的招不一样，选人界面能看到并点开演示）', [['斜前 / 斜后', '有些运球包把斜前、斜后单独设成招牌招；没有的就和横推一样'], ['好不好用', '有的招什么时候都好用，有的只在特定情况下才强：贴身、对手扑上来、对手伸手、对手比你轻']].concat(Object.keys(GM.MVX).map((k) => { const X = GM.MVX[k]; return [X.name, X.how + (X.req ? '（' + X.req.t + '）' : ''), k]; })).concat(Object.keys(GM.DPKG).map((k) => { const P = GM.DPKG[k], who = GM.featuredRoster.filter((a) => (GM.DPK_OF[a] || 'std') === k).map((a) => GM.ARCH[a].name); return who.length ? [P.name, P.desc + '。' + who.join('、')] : null; }).filter(Boolean))) +
        g('搓招连招（以篮筐为前，左右可对调。单挑和 3v3 末拨同时按 L，5v5 末拨用方向键，手柄末拨用右杆）', Object.keys(GM.CB).map((k) => { const C = GM.CB[k]; return [C.name, Math.round((C.keys ? GM.pairWindow() : GM.K.cbWin) * 1000) + ' 毫秒内完成 ' + C.seq + (C.req ? '。控球 ' + Math.round(C.req * 99) + ' 以上才能出（主宰·控球类无门槛），不够就出普通动作。' : '。全员可用。') + '晃人概率 ×' + C.bite + (C.stun > 1 ? '，晃倒和晃晕时间更长' : '') + '，体力消耗 ×1.3', k]; }).concat([['举例', '右 → 左 → 左斜后 + 运球键 = 拽回后撤（先往右骗，再拉回左边后撤，拉开空间直接投）']])) +
        g('热区（参考 2K，选人详情里有小地图）', [['分区', '半场分 12 区：篮下、禁区、左右底线 / 侧翼中投、罚球线、左右底角 / 侧翼三分、弧顶三分'], ['冷 / 普通 / 热 / 致命', '每人初始热区由属性和招牌位置决定；本场同一区连中 2 球升一级，连铁 2 次降一级'], ['效果', '热区绿区 +18%、能力 +2.5；致命区绿区 +32%、能力 +4.5；冷区绿区 -12%、能力 -2.5。上篮和勾手只吃一半'], ['地板提示', '持球站在热区地板淡橙、致命区淡红、冷区淡蓝；设置里可关']]) +
        g('手感（火热 / 冰冷）', [['手感火热', '连续得分 3 球：投篮轨迹带火焰，三分和中投 +5，信息卡数字旁显示 ↑'], ['手感冰冷', '跳投连续 3 次不进（含被盖）：脚下出现蓝色光圈，三分和中投 -6，信息卡数字变蓝并显示 ↓；投进一球立刻解除'], ['主宰加成', '主宰期间信息卡上被加成的数字旁显示 ↑ 和加了多少']]) +
        g('背打（按住 LT / U；本地双人玩家 2 按 O）', [['顶人', '按“前”把防守人往篮下挤，内线力量大更容易'], ['勾手', '背打中按投篮键（离篮筐近）；默认朝禁区中路侧身，用离篮筐远的那只手勾；同时推左或右可自己选方向'], ['转身跳投', '背打中按投篮键（离篮筐远）'], ['背身后仰', '背打中按住“后”再按投篮键'], ['背身转身', '按住背打，左摇杆向侧面选边后松开背打键；也可松键后马上选边。或按住背打，向侧面快拨右摇杆后回中；长推接投篮。侧面以球员到篮筐的方向为准'], ['转过', '没晃住也没撞开时还会再判一次能不能转过防守人：脚步、速度差占优更容易，力量比对手小也有机会'], ['转身撞开', '转身贴着人时，吨位占优或有“梦幻舞步”“推土机”徽章，会把防守人撞开'], ['转身晃人', '背身转身能不能把人转晕，看你的背打、力量、加速和吨位，对比防守人的内线防守、灵活度和吨位；防守人越往你身上顶，越容易被转身甩掉，不看运球属性'], ['转身终结', '背打中靠近篮筐按扣篮键']]) +
        g('盖帽（防守时无球按投篮键）', [['起跳方向', '自动跳向出手点：跳投扑向对手身前，上篮扣篮跳到他去篮筐的路线上；同时按方向可以微调'], ['被盖的球', '约 2 成落在进攻人身边；其余往外场两侧飞出 3~5 米，进攻人 0.8 秒、盖帽人 0.35 秒内捡不到，变成争球，可以飞身去扑'], ['起跳时机', '人在最高点时碰到球最容易盖，起跳太早落下来了、太晚还没升起来都会掉成功率；正好最高点盖掉会提示“完美时机”'], ['站位', '要在对手和篮筐之间、正面封；从背后起跳基本盖不到（詹姆斯的追身大帽是例外）'], ['博弈', '跳投可以先举手干扰，看清真出手再跳，别吃假动作；后仰、高点出手、快出手更难盖'], ['盖帽样式', '自动按情况出：单手大帽；盖帽极强且时机好会直接抓帽，球权归你；正面封且身体占优会呼脸大帽；从身后追上去是追身封盖'], ['倒地与无碰撞', '倒地、起身和被晃转身的一瞬间不占体积，可以直接穿过去；被晃晕、死球时不触发身体碰撞']]) +
        g('篮板（球出手后按投篮键起跳抢）', [['起跳时机', '球从篮筐弹下来、落到你头顶附近时跳，在最高点碰到球够得最远'], ['提前按', '还在落地或做动作时按下去也算，落地后自动起跳，不会丢键'], ['卡位', '投篮出手后按住防守姿态键：张开手臂挡在对手和球之间，用身体把他往外挤，被卡住的人很难抢到；吨位大挤得更动'], ['防守方优势', '防守方离篮筐近、抢板范围更大；进攻方要靠绕开卡位或冲抢'], ['不跳够不到高球', '站在地上只能接到头顶附近的球，球越高能够到的范围越小；高过头顶的球一定要起跳']]) +
        gT('鱼跃扑球（散球落地或低弹时按抢断键）', [['鱼跃扑球', '只有持有“鱼跃扑球”徽章的球员能扑球；没有徽章时跑过去捡球。扑空要趴在地上一会儿才起来', 'dive'], ['扑多远', '档位越高，扑得越远、抓球范围越大、争球胜率越高；距离也受拼劲、吨位和疲劳影响'], ['徽章档位', '2K 拼抢／防守稳定性门槛：铜 90／50，银 90／75，金 90／85，名人堂 95／95'], ['起身', '体重大起得慢，拼劲高起得快'], ['消耗', '体力消耗按徽章档位减免，体力不足时不能扑球']]) +
        g('防守', [['举手干扰', '按住防守姿态贴近对手，不起跳也能降低对方命中，不会吃假动作'], ['起跳封盖', '干扰更强且能盖帽，但会被假动作骗起来'], ['顶防背打', '对方背打时按住防守姿态，更不容易被挤开'], ['抢断', '对方做变向、站定投篮或体力不足时成功率高']]) +
        g('动作包（看属性，选人页可查）', [['运球', '胯下、内外晃需要控球 50；背后运球控球 60；后撤步控球 50 或中投 70；转身控球 45 或力量 80。不会的动作按了会自动换成体前变向或犹豫步'], ['上篮', '反篮需要突破上篮 70；跳步突破上篮 70 + 控球 50；欧洲步突破上篮 78 + 控球 60 + 速度 70；转身上篮突破上篮 80 + 控球 70。不会的改成普通上篮或强起'], ['招牌动作', '字母哥欧洲步 / 跳步、詹姆斯欧洲步 / 跳步 / 转身、奥尼尔转身，不受属性限制'], ['体重', '越重起步、变向越慢，运球动作也更沉'], ['怎么看', '选人详情页“运球 / 上篮”一栏，划线的是不会的，鼠标移上去显示需要多少属性；属性汇总条移上去显示由哪些细项组成']]) +
        g('主宰（信息卡下方的橙色条）', [['怎么攒', '进球、完美出手、晃倒/晃晕、盖帽、抢断、强干扰逼铁、抢篮板都会涨；被打进、失误、被盖、被晃会掉；不打球时缓慢回落'], ['以弱胜强', '总评越低攒得越快（最多 1.5 倍），球星攒得慢'], ['满了自动进入', '持续 24 秒（参考 2K 的主宰）：全部属性 +5，自己最强那一类再 +20（封顶 99），体力消耗 -30%。左上角信息卡会变橙并列出加成，属性数字旁边的 +N 就是加了多少'], ['五种主宰', '按球员最强的一项自动决定：投篮（绿区 +40%、被干扰影响 -40%）/ 终结（上篮扣篮被盖 -50%、内线被干扰 -30%）/ 内线（每次顶人都能顶开、背打出手被干扰 -50%）/ 运球（晃人成功率 ×1.6、运球动作体力 -60%）/ 防守（盖帽抢断成功率 ×1.4、干扰 +30%）'], ['提前结束', '主宰中被对手得分、失误会缩短时间'], ['攻防都算', '防守端的盖帽、抢断、逼铁同样能攒满']]) +
        g('庆祝与配音', [['进球庆祝', '扣篮、三分、晃倒后得分、关键球一定会庆祝，其它进球随机；镜头拉近，进攻方按自己性格做动作，防守方抱头 / 叉腰 / 摊手'], ['球员配音', '扣篮、三分、晃人、盖帽、抢断、打铁、主宰、获胜都有台词，每人每类多条随机，风格按球员性格；设置里可以关'], ['声音说明', '配音是 AI 合成的不同声线，不是球员本人原声']]) +
        g('属性颜色', PH.arcade.ratingBands.map(({name, min, max}) => [name + '色', min + '–' + max + ' 分'])) +
        g('比赛规则', [['目标分', '11 / 21 / 33 / 50 分，默认 21；必须领先 2 分才算赢，没拉开就一直打下去'], ['赛点', '某一方这一回合进一个三分就能赢时进入赛点：广告屏打出 MATCH POINT，观众起立，广告带上下沿按该队颜色闪，比分牌下方显示“赛点”'], ['比赛时间', '限时 1V1 和 5V5 每节最后 10 秒每秒响一声，最后 3 秒加急，归零鸣笛。球已经出手就等它落地（压哨球算）。限时 1V1 平分时进入加时，下一球定胜负'], ['进攻时间', '最后 5 秒每秒提示，最后 3 秒响两下，违例时响蜂鸣。两只表都在读秒时，先到期的那只优先'], ['三分线外清球', '弧内抢断或抢到防守篮板后，先把球运出三分线或传给线外队友。红线闪烁表示还没出线，闪绿就可以进攻。普通 3V3 只提示己方，街区经理人会提示双方。进攻篮板无需出线。3V3 被抢断、被抢到篮板时会响一声提示，新持球人脚下出现光环，并标出“球权转换”（显示 → 球权提示 可换样式或关闭）。没出线也可以投篮、突破，但进了不算，判违例，球权交给对方']]) +
        g('3V3 罚球', [['投篮犯规', '出手没进，按原本的两分或三分罚两球或三球；打进则加罚一球。每罚进一球得 1 分，罚球期间进攻表停走'], ['罚球操作', '和投篮一样，按住投篮键，在绿区松手。最后一罚打铁才有活球篮板，罚进则由对方弧顶洗球']]) +
        g('声音（设置 → 声音）', [['音量', '总音量、音乐、音效、语音四个滑条，50 是默认；默认值按离线测出来的响度配平，语音和普通音效差不多响，音乐垫在下面，球员说话时音乐自动压低'], ['动作演示', '选人界面右侧的运球、上篮动作和必杀技都能点，用这名球员本人演示']]) +
        g('精彩回放与特写（设置 → 显示 里可关）', [['特写', '精彩瞬间镜头推近；越精彩推得越近、停得越久'], ['回放', '每个回合里最精彩的一球，等进球画面播完再切入慢放；播满 ' + REPLAY_MIN + ' 秒后，按键盘任意键、手柄任意按钮或点画面跳过'], ['精彩度', '按档位打分，再加分：隔扣、花式扣、钉板、完美时机、晃倒、晃人或假投后得分、改传助攻、接球就投命中、关键球、致胜球、超远三分']]) +
        g('进攻节奏博弈（对电脑）', [['电脑会记你的打法', '电脑会记住你最近几回合靠什么得分（背打转身、背打勾手、突破、三分、后撤步、中投），下回合可能提前针对：防背身转身就退一步等你转、防突破就退后放投、防三分就贴身。它猜中了很难打，猜错了反而更好打，换打法就能反制'], ['看防守反应', '你做完一个动作，电脑会选择：扑上来（压低身体、举手贴近）、后撤（退一步防突破）或者不动'], ['它扑上来', '重心在前、转身慢，这时变向或直接突破最容易过'], ['它后撤', '给出了投篮空间，接着投'], ['常用骗法', '犹豫步 / 内外晃引它后撤再投；后撤步引它扑出来再突破。投射好的人，电脑更愿意扑，防守好的电脑更常选不动']]);
    }
    const D = HELP[tab], pad = tab === 'pad';
    const row = (a, note, keys) => '<div class="krow"><div class="kact">' + a + (note ? '<small>' + note + '</small>' : '') + '</div><div class="kkeys">' + keys + '</div></div>';
    const head = (t) => '<div class="khead"><b>' + t + '</b><span>动作 → 按键</span></div>';
    return '<div class="klist">' +
      head('通用') + row('移动', '', D.move) + row('加速', '消耗体力', D.sprint) + row('暂停', '', D.pause) + row('音乐开关', '', D.music) +
      head('进攻（持球时）') + row('投篮 / 上篮', '按住蓄力，条往上涨，涨到顶（绿区）松手最准；过了顶条会往下掉，越掉越偏晚。朝篮筐突破中按出三步上篮', D.a1) + row('假动作', '轻点一下投篮键', D.a1) + row('扣篮 / 上篮（终结键）', pad ? '冲向篮筐时按住 RT 再按 X（和 2K 一样）；够不着自动改上篮' : '冲向篮筐时，提示“可扣篮”就扣，够不着自动改上篮', D.a2) +
      row('自抛空接', pad ? '向筐跑动时自抛或打板，接球自动终结；单按 Y 不再终结，终结用 RT+X' : '向筐跑动时自抛或打板，接球自动终结', pad ? K('双击 Y', 'y') : tab === 'k1' ? K('V') : K('小键盘 4')) +
      row('运球过人/终结', '持续向另一侧运球会自然换手。右杆快拨：同侧横拨蹬出，反侧横拨换手，反侧斜后背运；招牌看个人动作包。正前站定试探、跑动转身。单挑可用手柄 B，1V1 和 3V3 都可用键盘 L 配方向。', pad ? D.a3r : D.a3) +
      (pad ? row('专业摇杆（Pro Stick）', '推杆立即运球，快拨只做动作；持续长推转投篮，回中松手出手。假投后推杆立即上下步，长推接后续投篮；突破终结按住计时', K('右摇杆', 'g')) : '') +
      row('上下步', '假投后推方向再按投篮：朝筐突篮、背筐后撤、左右侧跨；按住接投篮，松开定时出手；跨步中提前松开不自动投篮', D.move + '+' + D.a1) +
      row('犹豫步', '按住右摇杆按下 (R3) / H（玩家 2：小键盘 5），移动中也可起手；双臂展开单手假突，松开时反侧变向、同侧突破、向后后撤、不推原地收招；运球键回中按住仍可起手', D.hesi) + row('背打', '按住', D.post) +
      head('防守（对方持球时）') + row('起跳封盖 / 抢篮板', '', pad ? D.blk : D.a1) + row('抢断', '', pad ? D.stl : D.a2) + row('飞身扑球（散球时）', '', pad ? D.stl : D.a2) + row('防守姿态 / 举手干扰', '按住', pad ? D.stance : D.a3 + or + D.post) +
      (pad ? '<p class="tnote">菜单里用十字键或左摇杆选择，A 确认，B 返回；滑条 / 下拉左右拨动调整，LB / RB 或右摇杆左右切页签，右摇杆上下滚动；调参台里 X 恢复当前参数默认值。单人模式用第一个手柄；本地双人时第二个手柄控制玩家 2。训练场里 View 键开关参数面板。</p>' : tab === 'k1' ? '<p class="tnote">B 切换球员信息。单人和联机可用方向键移动，右 Shift + 方向键模拟右摇杆。本地双人时方向键和右 Shift 留给玩家 2。训练场里 Tab 开关参数面板，R 重置站位。</p>' : '<p class="tnote">玩家 2 只在本地双人模式使用。</p>') + '</div>';
  }
  let helpTab = 'k1';
  function openHelp() { if (screen === 'play' && G.mode === 't3') helpTab = 't3'; else if (helpTab === 't3') helpTab = hasPad ? 'pad' : 'k1'; else if (hasPad && helpTab === 'k1') helpTab = 'pad'; renderHelp(); clearPf(); show('help', true); }
  function renderHelp() { $('help-body').innerHTML = helpBody(helpTab); $('help-tabs').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.getAttribute('data-h') === helpTab)); }
  $('help-tabs').addEventListener('click', (e) => { const h = e.target.getAttribute && e.target.getAttribute('data-h'); if (h) { helpTab = h; renderHelp(); $('help-body').scrollTop = 0; } });

  $('btn-start').addEventListener('click', () => startMatch(false));
  $('btn-help').addEventListener('click', openHelp);
  // ---------- V4.0 调参台（js/tuneui.js 面板 + js/cfgstore.js 云端配置） ----------
  const TUI = PH.TUNEUI;
  function tuneClose() { if (TUI && TUI.isOpen()) TUI.open(false, { silent: true }); }
  if (TUI && PH.CS && PH.TUNE) {
    TUI.wire();
    // 设置菜单里打开：先收起设置面板，关掉调参台后回到设置
    $('btn-tune2').addEventListener('click', () => {
      const fromMenu = screen === 'menu';
      PH.audio.play('ui');
      show('pause', false);
      TUI.open(true, {
        ctx: fromMenu ? 'menu' : 'pause',
        onClose: () => {
          if ((fromMenu && screen === 'menu') || (!fromMenu && paused && (screen === 'play' || screen === 'play5'))) show('pause', true);
        }
      });
    });
    // 训练场：调参台替换训练面板的位置（地板上画触发区域），关掉后恢复训练面板
    $('tr-tune').addEventListener('click', () => { show('train', false); TUI.open(true, { ctx: 'train', onClose: () => { if (screen === 'play' && G.mode === 'train' && panelOpen) { show('train', true); buildPanel(); } } }); });
  } else { for (const id of ['btn-tune2', 'tr-tune']) { const e = $(id); if (e) e.classList.add('hidden'); } }
  $('btn-help2').addEventListener('click', openHelp);
  $('btn-rules').addEventListener('click', () => setView('rules'));
  $('btn-sound').addEventListener('click', () => setView('sound'));
  $('btn-disp').addEventListener('click', () => setView('disp'));
  for (const b of document.querySelectorAll('#pause [data-back]')) b.addEventListener('click', () => setView('main'));
  $('btn-sfx').addEventListener('click', () => { PH.audio.setSfx(!PH.audio.sfxOn); setLabels(); });
  let qvLast = 50;
  // 低音量下静音并重新打开后，取消静音仍回到原来的档位。
  try {
    const saved = +localStorage.getItem('ph_volume_before_mute');
    if (saved > 0 && saved <= 100) qvLast = saved;
  } catch (_) {}
  // 总音量、音乐、音效默认 50，语音默认 60。
  let mixSync = () => {};
  { const MX = [['master', '总音量'], ['music', '音乐'], ['sfx', '音效'], ['vo', '语音']];
    $('mixer').innerHTML = MX.map((m) => '<label class="mx"><span>' + m[1] + '</span><input type="range" min="0" max="100" step="1" data-mx="' + m[0] + '" data-testid="mx-' + m[0] + '"><b></b></label>').join('');
    mixSync = () => { $('mixer').querySelectorAll('input').forEach((i) => { const k = i.getAttribute('data-mx'), v = Math.round((k === 'master' ? PH.audio.MIX.master / 0.8 * 50 : PH.audio.MIX[k] * 100)); i.value = v; i.nextElementSibling.textContent = v; }); qvSync(); };
    $('mixer').addEventListener('input', (e) => { const i = e.target, k = i.getAttribute('data-mx'); if (!k) return; const v = +i.value; PH.audio.setMix(k, k === 'master' ? v / 50 * 0.8 : v / 100); i.nextElementSibling.textContent = v; if (k === 'master') qvSync(); });
    $('mixer').addEventListener('change', (e) => { const k = e.target.getAttribute('data-mx'); PH.audio.play(k === 'vo' ? 'ui' : k === 'music' ? 'ui' : 'swish'); if (k === 'vo' && G.players[0]) PH.audio.vo(G.players[0].arch.key, 'three', 'pri'); });
    mixSync(); }
  // 主菜单右上角：快捷音量（总音量滑条 + 静音）和设置入口（声音 / 显示）
  function qvGet() { return Math.round(PH.audio.MIX.master / 0.8 * 50); }
  function qvSet(v) { PH.audio.setMix('master', v / 50 * 0.8); mixSync(); }
  function qvSync() {
    const v = qvGet(); if (v) qvLast = v; $('qv-range').value = v; $('qv-val').textContent = v;
    $('btn-qvol').innerHTML = IC.svg(v ? 'vol' : 'mute') + '<span>' + (v || '静音') + '</span>'; $('btn-qvol').title = '音量 ' + v;
    $('qv-mute').textContent = v ? '静音' : '取消静音';
  }
  function qvOpen(on) { if (on == null) on = $('qvol').classList.contains('hidden'); show('qvol', on); $('btn-qvol').setAttribute('aria-expanded', String(on)); if (on) qvSync(); }
  function menuSet(on) { if (on && screen !== 'menu') return; qvOpen(false); clearPf(); if (on) setView('main'); show('pause', on); }
  $('btn-qvol').addEventListener('click', () => { PH.audio.play('ui'); qvOpen(); });
  $('qv-range').addEventListener('input', (e) => { const v = +e.target.value; if (v) qvLast = v; qvSet(v); });
  $('qv-range').addEventListener('change', () => PH.audio.play('swish'));
  $('qv-mute').addEventListener('click', () => { const v = qvGet(); if (v) { qvLast = v; qvSet(0); } else { qvSet(qvLast || 50); PH.audio.play('ui'); } });
  document.addEventListener('pointerdown', (e) => { if (!$('qvol').classList.contains('hidden') && !$('menutop').contains(e.target)) qvOpen(false); });
  $('btn-set').addEventListener('click', () => { PH.audio.play('ui'); menuSet(true); });
  $('btn-set-close').addEventListener('click', () => menuSet(false));
  $('btn-info').addEventListener('click', () => { toggleInfo(); setLabels(); });
  $('btn-intro').addEventListener('click', () => { opts.intro = opts.intro === 'off' ? 'on' : 'off'; setLabels(); refreshMenu(); });
  const saveV = () => setLabels();
  $('btn-thoughts').addEventListener('click', () => {
    G.vopt.thoughts = !G.vopt.thoughts;
    try { localStorage.setItem('ph_manager_thoughts', G.vopt.thoughts ? 'on' : 'off'); } catch (e) { /* 仅本次生效 */ }
    saveV();
  });
  $('btn-hz').addEventListener('click', () => { G.vopt.hz = G.vopt.hz === false; saveV(); });
  $('btn-stamina').addEventListener('click', () => { G.vopt.stamina = G.vopt.stamina === false; saveV(); });
  $('btn-arrow').addEventListener('click', () => { G.vopt.arrow = G.vopt.arrow === false; saveV(); });
  $('btn-poss').addEventListener('click', () => { G.vopt.poss = G.vopt.poss === 'off' ? 'on' : 'off'; saveV(); });
  for (const b of document.querySelectorAll('.netdiag-export')) {
    const inline = b.id === 'btn-netdiag', label = b.textContent;
    const msg = inline ? b : b.nextElementSibling;
    let restore;
    b.addEventListener('click', async () => {
      clearTimeout(restore); b.disabled = true;
      try {
        const storage = await PH.netDiag.download();
        if (!storage) msg.textContent = inline ? '暂无联机记录' : '本浏览器还没有联机记录。';
        else if (storage === 'memory-fallback') msg.textContent = inline ? '已导出，请留存' : '已导出。浏览器未允许持久保存，请保留下载文件。';
        else msg.textContent = inline ? '日志已导出' : '诊断文件已导出到本机。';
      } catch { msg.textContent = inline ? '导出失败，重试' : '未能导出诊断，请重试。'; }
      finally {
        b.disabled = false;
        if (inline) restore = setTimeout(() => { b.textContent = label; }, 2500);
      }
    });
  }
  $('btn-netstat').addEventListener('click', () => { opts.netstat = opts.netstat === 'off' ? 'on' : 'off'; setLabels(); updateNetstat(true); });
  $('btn-vo').addEventListener('click', () => { PH.audio.setVo(!PH.audio.voOn); saveV(); });
  $('btn-callvo').addEventListener('click', () => { PH.audio.setCall(!PH.audio.callOn); saveV(); });
  // ---------- 自动全屏：浏览器只允许在用户操作里进全屏，所以第一次点击 / 触摸 / 按键 / 手柄按键时进入；开关记在本机 ----------
  const docEl = document.documentElement, fsReq = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  // 手机优先横屏。部分浏览器只允许在全屏中锁定方向，失败时保留自适应布局。
  const phoneOrientation = isTouch && matchMedia('(pointer:coarse)').matches &&
    Math.min(window.screen.width, window.screen.height) <= 600 && window.screen.orientation;
  async function preferLandscape() {
    if (!FS.on || !phoneOrientation?.lock) return;
    try { await phoneOrientation.lock('landscape'); } catch (_) { /* 可手动旋转 */ }
  }
  preferLandscape();
  function fsEnter() {
    if (!fsReq || fsEl()) return Promise.resolve();
    // 全屏后锁住 Esc，Esc 仍是暂停键（长按 Esc 退出全屏）
    return Promise.resolve(fsReq.call(docEl, { navigationUI: 'hide' })).then(() => { if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock(['Escape']).catch(() => {}); });
  }
  function fsAuto() {
    // 片头和 PRESS START 会截获按键，必须在同一次输入的捕获阶段请求整页全屏。
    if (!FS.on || FS.done || !fsReq) return;
    FS.done = true;
    try { fsEnter().catch(fsFail); } catch (e) { fsFail(); }
  }
  // 进入失败（不算用户操作的手柄按键等）就等下一次输入再试；带前缀的 WebKit 接口不返回 Promise，只发 error 事件
  function fsFail() { if (FS.on && !fsEl()) FS.done = false; }
  for (const ev of ['fullscreenerror', 'webkitfullscreenerror']) document.addEventListener(ev, fsFail);
  // 没有键盘锁时，Esc 可能只退出全屏。详情返回选人，比赛则照常暂停。
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => {
    if (fsEl()) {
      if (fsEl() === docEl) preferLandscape();
      return;
    }
    if (PD.root()) PD.close();
    else if (!paused && !room.active) setPause(true);
  });
  for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, fsAuto, true);
  show('btn-fs', !!fsReq);
  $('btn-fs').addEventListener('click', () => {
    FS.on = !FS.on; FS.done = true;
    try { localStorage.setItem('ph_autofs', FS.on ? 'on' : 'off'); } catch (e) { /* 隐私模式 */ }
    if (FS.on) fsEnter().catch(fsFail);
    else {
      try { if (phoneOrientation) phoneOrientation.unlock?.(); } catch (_) { /* 浏览器接管方向 */ }
      if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    }
    saveV();
  });
  function skipReplay() { if (screen === 'play' && !paused && G.replay && G.replay.age >= REPLAY_MIN) G.replay.skip = true; }
  canvas.addEventListener('pointerdown', () => { if (skipScene()) skipPress(); else skipReplay(); });
  $('btn-fb').addEventListener('click', () => { opts.fb = opts.fb === 'detail' ? 'simple' : 'detail'; G.fb = opts.fb; if (typeof refreshMenu === 'function') refreshMenu(); setLabels(); });
  // ---------- 动作演示 ----------
  let tipsSave = null;
  const TIPS_VIS = ['menu', 'hud', 'touch', 'train', 'shotcard', 'pause', 'help', 'campanel', 'picker'];
  function tipsEnter(id, nm, ds, who) {
    if (!GM.TIPS[id]) return;
    if (room.active) { netToast('联机比赛进行中，请在赛后查看动作演示。'); return; }
    if (!tipsSave) tipsSave = { G: Object.assign({}, G), train: JSON.parse(JSON.stringify(G.train)), screen: screen, paused: paused, cam: Object.assign({}, R.CAMV), vis: TIPS_VIS.map((k) => !$(k).classList.contains('hidden')), panel: stage.classList.contains('panel'), sc: $('help-body').scrollTop };
    if (tipsSave) { tipsSave.from = $('picker').classList.contains('hidden') ? 'help' : 'picker'; tipsSave.pkShown = pkShown; }
    GM.tipsStart(id, who); screen = 'tips'; paused = false; clearPf();
    for (const k of TIPS_VIS) show(k, false); stage.classList.remove('panel');
    // 演示镜头固定取景：正对篮筐，人和篮筐都完整在画面里
    R.setCam({ zoom: 1.5, dist: 12, height: 6.2, follow: 0.5 }); camShift(); { const p0 = G.players[0], C = R.CAMV; G.focus.cx = p0.x * C.follow; G.focus.cy = Math.min(Math.max(Math.min(p0.y, 9) - C.dist, 2 - C.dist), 9 - C.dist); G.camK = 0; }
    $('tips-n').textContent = nm || ''; $('tips-d').textContent = ds || ''; show('tipsbar', true);
  }
  function tipsExit() {
    const S = tipsSave; if (!S) return; tipsSave = null; GM.tipsStop();
    for (const k of Object.keys(G)) if (!(k in S.G)) delete G[k];
    Object.assign(G, S.G); Object.assign(G.train, S.train); G.tips = null;
    screen = S.screen; paused = S.paused;
    if (screen === 'menu') PH.CS?.applyDefault?.();
    R.setCam(R.camTuned ? R.camTuned() : S.cam);
    TIPS_VIS.forEach((k, i) => show(k, S.vis[i])); stage.classList.toggle('panel', S.panel); camShift();
    show('tipsbar', false); if (S.from === 'picker') { pkDetail(S.pkShown || pkSel); } else { show('help', true); renderHelp(); $('help-body').scrollTop = S.sc; } clearPf();
  }
  $('help-body').addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-tip]'); if (b) tipsEnter(b.getAttribute('data-tip'), b.getAttribute('data-tn'), b.getAttribute('data-td')); });
  $('tips-back').addEventListener('click', () => tipsExit());
  $('pk-detail').addEventListener('click', (e) => { const t = e.target.closest && e.target.closest('[data-pkt]'); if (t) { pkTab = t.getAttribute('data-pkt'); pkDetail(pkShown || pkSel); $('pk-detail').scrollTop = 0; PH.audio.play('ui'); return; } const b = e.target.closest && e.target.closest('[data-ptip]'); const k = pkShown; if (!b || !GM.ARCH[k]) return; tipsEnter(b.getAttribute('data-ptip'), b.getAttribute('data-tn'), GM.ARCH[k].full, k); });
  $('btn-help-close').addEventListener('click', () => { show('help', false); clearPf(); });
  $('btn-pause').addEventListener('click', () => setPause(true));
  $('btn-resume').addEventListener('click', () => setPause(false));
  $('btn-restart').addEventListener('click', () => startMatch(true));
  $('btn-quit').addEventListener('click', toMenu);
  $('btn-again').addEventListener('click', () => startMatch(true));
  $('lk-quit').addEventListener('click', () => { PH.audio.play('ui'); kingSave = null; kingLadder = null; refreshMenu(); });
  $('btn-kreroll').addEventListener('click', () => { PH.audio.play('ui'); kingLadder = null; kingNew(); });
  $('btn-menu').addEventListener('click', toMenu);
  $('btn-panel').addEventListener('click', () => togglePanel());
  $('tr-fold').addEventListener('click', () => togglePanel(false));
  $('tr-exit').addEventListener('click', toMenu);
  $('tr-reset-pos').addEventListener('click', () => GM.trainReset());
  // ---------- 球员信息卡 ----------
  const PC_SPEED = ['spd', '速度'];
  const PC_OFF = [['three', '三分'], ['mid', '中投'], ['dunk', '跑扣'], ['lay', '上篮'], ['hnd', '控球'], PC_SPEED];
  const PC_DEF = [['def', '外防'], ['intD', '内防'], ['stl', '抢断'], ['blk', '盖帽'], ['dreb', '后板'], PC_SPEED];
  const PC_OFF_5 = [
    ['three', '三分'], ['mid', '中投'], AT_CLOSE,
    ['lay', '上篮'], ['dunk', '跑扣'], ['flo', '抛投'],
    ['pac', '传球'], ['hnd', '控球'], PC_SPEED,
  ];
  const PC_DEF_5 = [
    ['def', '外防'], ['intD', '内防'], ['hlp', '协防'],
    ['stl', '抢断'], ['blk', '盖帽'], ['lat', '横移'],
    ['oreb', '前板'], ['dreb', '后板'], PC_SPEED,
  ];
  const PC_OFF_DUEL = PC_OFF_5.map((attr) => attr[0] === 'pac' ? ['post', '背打'] : attr);
  const PC_DEF_DUEL = PC_DEF_5.map((attr) => attr[0] === 'hlp' ? ['str', '力量'] : attr);
  function pcRating(key, r, raw, heat) {
    const v = raw && Number.isFinite(raw[key]) ? raw[key] : Number.isFinite(r[key]) ? A99(r[key]) : null;
    if (!Number.isFinite(v)) return null;
    return Math.min(99, Math.max(0, Math.round(v) + (key === 'three' || key === 'mid' ? heat : 0)));
  }
  function pcCell(name, v, d) {
    const change = d > 0 ? '<sup>↑' + d + '</sup>' : d < 0 ? '<sup>↓' + (-d) + '</sup>' : '';
    return '<span>' + name + '<i class="' + vcl(v) + (d > 0 ? ' up' : d < 0 ? ' dn' : '') + '">' + (v == null ? '—' : v) + change + '</i></span>';
  }
  function pcRatings(pl, isOff, is5) {
    const base = pl.rBase || pl.r, raw = is5 && pl.r5 ? pl.r5.raw : null;
    const heat = is5 ? 0 : Math.round(GM.hcMod(pl) * 99);
    const duel = G.mode === 'cpu' || G.mode === '2p';
    const keys = is5 ? (isOff ? PC_OFF_5 : PC_DEF_5) : duel ? (isOff ? PC_OFF_DUEL : PC_DEF_DUEL) : (isOff ? PC_OFF : PC_DEF);
    const cells = keys.map(([k, name]) => {
      if (k === 'spd') return pcCell(name, pcRating(k, base, null, 0), 0);
      const v = pcRating(k, pl.r, raw, heat);
      const original = base !== pl.r || heat ? pcRating(k, base, raw, 0) : v;
      return pcCell(name, v, v != null && original != null ? v - original : 0);
    }).join('');
    if (G.mode !== 't3' || !pl.tendency) return cells;
    const { accuracy, vision, passIQ } = pl.tendency;
    return cells + [['传球', accuracy], ['视野', vision], ['决策', passIQ]].map(([name, v]) => pcCell(name, Math.round(v * 100), 0)).join('');
  }
  // 信息卡专属技能：并在主宰条末尾的一块小图标（不单占一行），紫框就绪 / 金框可释放 / 灰底冷却 + 秒数 + 紫色回填；库里的蓄力格贴在图标底边
  function skRow(pl, is5) {
    const S = pl.arch.skill, k = pl.sk;
    if (!S || is5 || !k || typeof k.cd !== 'number' || k.cd > 99 || G.mode === 'demo') return '';
    const cd = Math.ceil(k.cd), go = !cd && k.hint === 'ready', need = S.id === 'curry' && !cd && !k.ready ? Math.round(GM.K.skCurryN) : 0;
    const fill = cd ? Math.round(Math.max(0, Math.min(1, 1 - cd / (k.cdMax || cd))) * 100) : 0;
    const pips = need ? '<i class="skp">' + Array.from({ length: need }, (_, i) => '<u' + (i < (k.streak || 0) ? ' class="on"' : '') + '></u>').join('') + '</i>' : '';
    const tip = S.name + ' · ' + (cd ? '冷却 ' + cd + ' 秒' : go ? '可释放' : need ? '蓄力 ' + (k.streak || 0) + '/' + need : '就绪');
    return '<span class="skt ' + (cd ? 'cd' : go ? 'go' : 'rdy') + '" data-testid="pc-skill" title="' + tip + '">' + IC.svg(IC.has('sk_' + S.id) ? 'sk_' + S.id : 'takeover') + (cd ? '<i class="skm" style="height:' + fill + '%"></i><b>' + cd + '</b>' : '') + pips + '</span>';
  }
  function cardHTML(pl, isOff, st, is5 = false) {
    const a = pl.arch, tkOn = pl.tkOn > 0;
    const cells = pcRatings(pl, isOff, is5);
    const TD = tkOn && pl.tkT ? GM.TKD[pl.tkT] : null;
    const tkl = TD ? '<div class="pctki"><div class="tkh"><b>主宰 · ' + TD.n + '</b><span>' + Math.ceil(pl.tkOn) + '秒</span></div><div class="tkg">' + ['全属性 +5', TD.n + '类 +20'].concat(TD.ab, ['体力消耗 -30%']).map((x) => '<i>' + x + '</i>').join('') + '</div></div>' : '';
    const sl = st && (is5 || G.mode === 't3') ? '<div class="pcs pcs5">' + [[st.pts, '分'], [st.fg + '/' + st.fga, '投'], [st.reb, '板'], [st.ast, '助'], [st.stl, '断'], [st.blk, '帽'], [st.tov, '误']].map((x) => '<b' + (x[0] === 0 ? ' class="z"' : '') + '>' + x[0] + '</b>' + x[1]).join('') + '</div>' : st ? '<div class="pcs"><b>' + st.pts + '</b>分<b>' + st.fg + '/' + st.fga + '</b>投<b>' + st.reb + '</b>板<b>' + st.blk + '</b>帽<b>' + st.stl + '</b>断</div>' : '';
    // V4.5 信息卡徽章行：档位配色的六边形图标，正在触发的徽章高亮；3V3/5V5 信息卡只显示属性（徽章触发时照常弹出）
    const bl = is5 || G.mode === 't3' ? [] : bList(pl, false), hot = new Set((G.bpops || []).filter((x) => badgeActive(x) && G.players[x.pid] === pl).map((x) => x.key));
    const sk = skRow(pl, is5);
    const brow = bl.length ? '<div class="pcb" data-testid="pc-badges">' + bl.map((x) => '<span class="tr' + x[1] + (hot.has(x[0]) ? ' hot' : '') + '" title="' + GM.BADGES[x[0]].name + '">' + bHex(x[0], x[1]) + '</span>').join('') + '</div>' : '';
    const name = '<canvas class="pc-face" width="48" height="48" aria-hidden="true"></canvas><b>' + a.name + '</b>', ovr = '<em class="' + vcl(a.ovr) + '">' + a.ovr + '</em>';
    const intent = G.mode === 't3' && PH.T3.T.manager && isOff && PH.managerView.role(pl);
    const role = '<u class="' + (isOff ? 'ro' : 'rd') + '">' + (intent || (isOff ? '进攻' : '防守')) + '</u>';
    const head = '<span class="pc-id">' + name + ovr + (G.mode === 't3' ? positionBadge(a) : '') + '</span>' + role;
    return '<div class="pch">' + head + '</div>' + sl + '<div class="pcg">' + cells + '</div>' + brow + tkl + '<div class="pctk' + (tkOn ? ' on' : '') + '"><span>主宰</span><s><b style="width:' + Math.round(pl.tk) + '%"></b></s>' + sk + '</div>';
  }
  function drawCard(el, html, pl) {
    el._h = html; el._arch = pl.arch;
    el.dataset.grade = vcl(pl.arch.ovr).slice(7);
    el.style.setProperty('--card-tier', 'var(--' + vcl(pl.arch.ovr) + ')');
    el.innerHTML = html;
    portrait(el.querySelector('.pc-face'), pl.arch, null, pl);
    // 联机不能冻结全场，比赛内资料入口仅用于本地对局。
    if (!room.active) {
      el.setAttribute('role', 'button'); el.tabIndex = 0;
      el.setAttribute('aria-label', '查看' + pl.arch.full + '的球员详情');
      el.setAttribute('aria-haspopup', 'dialog');
    } else {
      for (const attr of ['role','tabindex','aria-label','aria-haspopup']) el.removeAttribute(attr);
    }
  }
  for (const el of document.querySelectorAll('.pcard')) {
    const open = () => {
      if (!el._arch || paused || room.active || G.intro || PD.root() || PH.tapeView.open ||
          !(screen === 'play' || screen === 'play5')) return;
      PH.input.clearSys(); PH.input.flush(); resetPassHold();
      PD.show(el._arch, Number(el.classList.contains('p1')), '比赛中', el, '返回比赛');
    };
    el.addEventListener('click', open);
    el.addEventListener('keydown', e => {
      if (['Enter', ' '].includes(e.key)) { e.preventDefault(); if (!e.repeat) open(); }
    });
  }
  function fitBadgePops(cardPrefix, ...colPrefixes) {
    // 用实际球员卡的内边界限制教练名牌向外移动的距离。
    const manager = cardPrefix === 'pc' && G.mode === 't3' && PH.T3.T.manager;
    let side = 0;
    const bottoms = [0, 1].map((i) => {
      const card = $(cardPrefix + i), height = card.offsetHeight;
      if (manager && height) side = Math.max(side, card.offsetWidth + 4 * scale);
      return height ? card.offsetTop + height + 'px' : '';
    });
    if (manager) {
      const bar = $('scorebar'), span = stage.clientWidth;
      // 两侧名牌的中心分别在场宽的 28% 和 72%，窄屏向中间收。讲话逐句轮换。
      const width = Math.max(136, Math.min(272, Math.round(span * .176)));
      const space = span / 2 - side - 8;
      const stacked = space < width * .85;
      bar.classList.toggle('ml-stack', stacked);
      const reach = Math.floor(Math.min(span * .22 + width / 2, stacked ? span / 2 - 6 : space));
      if (bar._reach !== reach) { bar._reach = reach; bar.style.setProperty('--call-reach', reach + 'px'); }
      if (bar._width !== width) { bar._width = width; stage.style.setProperty('--call-width', width + 'px'); }
    }
    bottoms.forEach((bottom, i) => {
      for (const prefix of colPrefixes) {
        const col = $(prefix + i);
        if (col._bottom !== bottom) { col._bottom = bottom; col.style.setProperty('--pcard-bottom', bottom); }
      }
    });
    const five = cardPrefix === 'pc5';
    for (let i = 0; i < 2; i++) {
      const col = $(colPrefixes[0] + i);
      if (!col.childElementCount) { col._fit = col._first = col._last = null; continue; }
      const stats = !five && $('scol' + i);
      // 数据提示退场会下移自身高度的 30%，预留完整轨迹。
      const statsEnd = stats?.childElementCount ? stats.offsetTop + stats.offsetHeight + Math.ceil(stats.lastElementChild.offsetHeight * .3) + 2 : 0;
      const board = $(five ? 'sb5' : 'scorebar');
      const start = Math.max(statsEnd, board.offsetTop + board.offsetHeight + 2, (parseFloat(bottoms[i]) || 0) + 2 * scale);
      const buttons = $(five ? 'topbtns5' : 'topbtns');
      const end = Math.min(stage.clientHeight, buttons.offsetTop > stage.clientHeight / 2 ? buttons.offsetTop : Infinity,
        manager && $('gm-live').offsetHeight ? $('gm-live').offsetTop : Infinity) - 4;
      const key = [start, end, stage.clientWidth, stage.clientHeight, scale, col.childElementCount].join('/');
      if (key === col._fit && col._first === col.firstElementChild && col._last === col.lastElementChild) continue;
      col._fit = key; col._first = col.firstElementChild; col._last = col.lastElementChild;
      layoutBadgeColumn(col, start, end);
    }
  }
  // 球员卡下方空间不足时，先将球员名移到图标旁，再分列。
  function layoutBadgeColumn(col, start, end) {
    const room = end - start, width = stage.clientWidth * .45;
    col.classList.remove('dense', 'icons-only');
    col.style.transform = '';
    col.style.top = '';
    const top = col.offsetTop;
    if (col.offsetHeight > room || col.offsetWidth > width) {
      col.classList.add('dense');
      col.style.setProperty('--rows', col.childElementCount);
      const gap = parseFloat(getComputedStyle(col).rowGap);
      const row = (col.offsetHeight + gap) / col.childElementCount;
      const rows = Math.max(1, Math.floor((room + gap) / row));
      col.style.setProperty('--rows', Math.min(rows, col.childElementCount));
      if (col.offsetWidth > width) col.classList.add('icons-only');
    }
    const ratio = Math.min(1, width / col.offsetWidth, Math.max(1, room) / col.offsetHeight);
    if (ratio < 1) col.style.transform = 'scale(' + ratio + ')';
    col.style.top = Math.max(start, Math.min(top, end - col.offsetHeight * ratio)) + 'px';
  }
  function pcards() {
    const t3 = G.mode === 't3', me = t3 && G.players[localSlot];
    const opponent = me ? PH.T3.cardOpponent(me) : null;
    pcards.local = me; pcards.opponent = opponent;
    for (let i = 0; i < 2; i++) {
      const pl = t3 ? (i ? opponent : me) : G.players[i], el = $('pc' + i);
      const on = screen === 'play' && opts.info === 'show' && pl && !pl.dummy && (G.mode !== 'train' || !pl.off);
      el.classList.toggle('hidden', !on); if (!on) continue;
      const S = G.stats && G.stats[pl.id];
      const html = cardHTML(pl, G.off === (t3 ? pl.tm : i), S && G.mode !== 'train' ? { pts: t3 ? S.pts || 0 : G.score[i], fg: S.fg, fga: S.fga, reb: S.reb, blk: S.blk, stl: S.stl, ast: S.ast, tov: S.tov } : null);
      el.classList.toggle('tk', pl.tkOn > 0);
      if (el._h !== html || el._arch !== pl.arch) drawCard(el, html, pl);
    }
    if (screen === 'play') fitBadgePops('pc', 'bcol', 'scol');
    pcards5();
  }
  // V3.9g 5V5 信息卡：左上 = 我当前控制的球员，右上 = 他的直接对位（进攻时防我的人，防守时我防的人；没有就取最近的对手）
  function opp5(me) {
    const T = PH.T5.T, them = T.tm[1 - me.tm].on;
    let o = me.tm === T.off ? them.find((d) => d.mark === me) : me.mark;
    if (!o || them.indexOf(o) < 0) { let bd = 1e9; for (const d of them) { const dd = Math.hypot(d.x - me.x, d.y - me.y); if (dd < bd) { bd = dd; o = d; } } }
    return o;
  }
  // 5V5 数据 = rk.st（换下场时已结算的部分）+ G.stats（这次在场还没结算的部分），和数据面板 PH.T5.box() 同一算法
  function st5(pl) {
    const r = pl.rk && pl.rk.st, g = G.stats && G.stats[pl.id]; if (!r) return null;
    return { pts: r.pts, fg: r.fgm + (g ? g.fg : 0), fga: r.fga + (g ? g.fga : 0), reb: r.reb + (g ? g.reb : 0), blk: r.blk + (g ? g.blk : 0), stl: r.stl + (g ? g.stl : 0), ast: r.ast, tov: r.tov + (g ? g.tov : 0) };
  }
  function pcards5() {
    const T = screen === 'play5' && PH.T5 ? PH.T5.T : null, K = PH.render5 && PH.render5.k2;
    // 观战（CPU 对 CPU）时左卡跟持球人
    let me = T && T.tm ? (T.hum >= 0 ? T.ctl : PH.T5.holder() || pcards5.last) : null;
    if (T && T.tm && me && T.tm[me.tm].on.indexOf(me) < 0) me = null; pcards5.last = me;
    const on = !!me && opts.info === 'show' && T.phase !== 'over' && !PH.box5.isOpen() && !(T.cam.preset === '2k' && K && K.tip && K.tipE < 0.5);
    const ps = on ? [me, opp5(me)] : [null, null];
    for (let i = 0; i < 2; i++) {
      const el = $('pc5' + i), pl = ps[i], show1 = !!pl;
      el.classList.toggle('hidden', !show1); if (!show1) continue;
      // V3.9h：信息卡底部加体力条（和场上脚下金色体力条同一套体力值、同样配色，25 以下变红）
      const sv = Math.round(Math.max(0, Math.min(100, pl.stam))), fv = Math.round(Math.max(0, Math.min(60, (pl.rk && pl.rk.fat) || 0))), html = cardHTML(pl, pl.tm === T.off, st5(pl), true) + '<div class="pcst' + (sv > 25 ? '' : ' lo') + '" data-testid="pcst-' + i + '"><span>体力</span><s><b style="width:' + sv + '%"></b>' + (fv ? '<u style="width:' + fv + '%"></u>' : '') + '</s><i>' + sv + '</i></div>';
      el.classList.toggle('tk', pl.tkOn > 0);
      const c = T.tm[pl.tm].col.ui; if (el._c !== c) { el._c = c; el.style.setProperty(i ? 'border-right-color' : 'border-left-color', c); }
      if (el._h !== html || el._arch !== pl.arch) drawCard(el, html, pl);
    }
  }
  function toggleInfo() { opts.info = opts.info === 'show' ? 'hide' : 'show'; pcards(); refreshMenu(); camBody(); }
  // 主菜单可选模式；暂停时绑定正在玩的模式。沿用云档已有的键，编辑、重置和保存使用同一份清单。
  const CAM_NAMES = { '1v1':'1V1', t3:'3V3', t5:'5V5', manager:'经理人' };
  const SOLO_PLAY = [['camTrackBall','跟随目标'],['camZoom','拉近'],['camHeight','机位高度'],['camDist','跟随距离'],['camFollow','横向跟随'],
    ['camPush','禁区推近'],['camPin','推近力度'],['camPlow','压低程度'],['l1_camCloseOn','高光特写']];
  const SOLO_FOLLOW = [['camFolK','跟随速度'],['camRimD','推近起点'],['camRimW','过渡距离'],['camRimK','推近速度'],['camRimOut','拉远速度']];
  const INTRO = {
    '1v1': [['camInZ','机位高度'],['camInDist','机位距离'],['camInPitch','仰俯角'],['camInTalkZ','对话高度'],['camInTalkDist','对话距离'],['camInTalkPitch','对话仰俯角']],
    t3: [['camIn3Far','远景停留'],['camIn3Pull','推近速度'],['camIn3Z','机位高度'],['camIn3Dist','机位距离'],['camIn3Pitch','仰俯角'],['camIn3TalkAng','对话侧角']]
  };
  const REPLAY_ROWS = [['0° 身后 · 90° 同侧 · 180° 反打 · 270° 对侧', [['rpAngle','环绕角度']]],
    ['负值下俯 · 正值上仰 · 0° 自动', [['rpPitch','俯仰角']]],
    ['焦点 0 主角、1 篮筐 · 跟随 2 横向居中', [['rpCamMid','焦点位置'],['rpCamFollow','横向跟随']]],
    ['距离基准', [['rpAnchor','距离基准'],['rpDistance','距离（米）'],['rpHeight','高度（米）'],['rpLens','焦距']]],
    ['时长与慢放', [['rpPre','高光前长度'],['rpPost','高光后长度'],['rpSpN','平时速度'],['rpSpH','高光速度'],['rpSpM','顶翻速度']]]];
  const FIVE_PLAY = [['2K 镜头',[['t5_cam2kZ','远近'],['t5_cam2kH','高度']]],['转播镜头',[['t5_camBcZ','远近'],['t5_camBcH','高度']]]];
  const prefixRows = (rows, prefix) => rows.map(([key, label]) => [prefix + key, label]).filter(([key]) => PH.TUNE.has(key));
  function camGroups(mode, tab, all = false) {
    const prefix = GM.cameraPrefix(mode);
    if (tab === 'intro') return [['', mode === 'manager' ? prefixRows(INTRO.t3,prefix) : prefixRows(INTRO[mode] || [], 'l1_')]];
    if (tab === 'rp') {
      const groups = mode === 't5' ? [['沿用比赛机位 · ' + (PH.TUNE.get('t5_camBc') ? '转播' : '2K'), [['t5_rpLens','焦距倍率'],['t5_rpLift','机位抬高'],['t5_rpPush','特写推近'],['t5_rpSpeed','速度倍率']]]] :
        REPLAY_ROWS.map(([title,rows]) => [title, prefixRows(rows,prefix)]);
      return [['', [[prefix + 'camReplayOn','自动精彩回放']]], ...groups];
    }
    const groups = mode === 't5' ? (all ? FIVE_PLAY : [['', FIVE_PLAY[PH.TUNE.get('t5_camBc') ? 1 : 0][1]]]) :
      mode === 't3' || mode === 'manager' ? [['', (mode === 'manager' ? PH.MANAGER_CAM : PH.CAM3ALL).map(c => [c.k, c.label.replace('3V3 镜头 ', '')])]] :
        [['', SOLO_PLAY],['跟随与禁区', prefixRows(SOLO_FOLLOW, 'l1_')]];
    const s = PH.CAM_IMPACT;
    const rows = all ? [...s.rows, ...s.dollyRows] : [s.rows[0], ...(PH.TUNE.get(prefix + 'camImpactOn')
      ? (PH.TUNE.get(prefix + 'camDollyOn') ? s.dollyRows : s.rows).slice(1) : [])];
    return [...groups, ['动作镜头', prefixRows(rows, prefix)]];
  }
  function camKeys(mode, tabs) {
    const keys = tabs.flatMap(tab => camGroups(mode,tab,true).flatMap(([,rows]) => rows.map(([k]) => k)));
    if (mode === 't5' && tabs.includes('play')) keys.push('t5_camBc');
    return keys;
  }
  let camMode = '1v1', camOpen = false, camWasPaused = false, camTab = 'play', camPv = false, camFromSet = false;
  const matchCamMode = () => screen === 'play5' ? 't5' : GM.cameraMode(G.mode);
  const canPreview = L => screen === 'play' && !room.active && L &&
    (L.camera || (L.mode === 't3' ? 't3' : '1v1')) === camMode;
  const camTabs = mode => mode === 't5' ? ['play','rp'] : ['play','intro','rp'];
  function camPvSet(on) {
    const L = GM.rpPreview.last();
    camPv = !!on && canPreview(L);
    if (camPv) GM.rpPreview.start(L.fr, L.q);
    else if (G.replay?.preview) GM.rpPreview.stop();
  }
  const camButtons = (attr, names, active) => '<div class="cam-tabs">' + Object.entries(names).map(([id,label]) =>
    '<button type="button" class="cam-tab' + (id === active ? ' on' : '') + '" aria-pressed="' + (id === active) + '" data-' + attr + '="' + id + '" data-testid="cam-' + attr + '-' + id + '">' + label + '</button>').join('') + '</div>';
  function camValue(key) {
    const v = +PH.TUNE.get(key);
    if (key.endsWith('_rpPitch')) return (v > 0 ? '+' : '') + (+v.toFixed(1)) + '°';
    return v.toFixed(PH.TUNE.meta(key).step >= 1 ? 0 : 2) + (key.endsWith('_rpAngle') ? '°' : '');
  }
  function camRow([key,label]) {
    const T = PH.TUNE, m = T.meta(key), val = +T.get(key);
    if (key.includes('_camDolly')) label = label.replace('最大行程','').replace('推进时长倍率','时长倍率');
    if (key.endsWith('_camImpactPace')) label = '时长倍率';
    if (key === 'camTrackBall') {
      if (screen === 'play' && G.mode === 'train') return '';
      return '<small class="cam-note">' + label + ' · 跟人时优先跟随自己</small>' +
        camButtons('target', {self:'跟人', ball:'跟球'}, val ? 'ball' : 'self');
    }
    if (key.endsWith('_rpAnchor')) return camButtons('anchor', {player:'跟随主角', rim:'固定篮筐'}, val ? 'rim' : 'player');
    if (key.endsWith('camImpactOn')) return camButtons('impact', {off:'关闭', zoom:'触点缩放', dolly:'机位推进'},
      !val ? 'off' : T.get(key.replace('camImpactOn','camDollyOn')) ? 'dolly' : 'zoom');
    if (m.mode === 'bool' || m.min === 0 && m.max === 1 && m.step === 1) return '<button class="cam-push" data-toggle="' + key + '" aria-pressed="' + !!val + '" data-testid="cam-' + key + '">' + label + ' ' + (val ? '开' : '关') + '</button>';
    return '<label class="crow"><span>' + label + '</span><input type="range" data-key="' + key + '" min="' + Math.min(m.min,val) + '" max="' + Math.max(m.max,val) + '" step="' + m.step + '" value="' + val + '" data-testid="cam-' + key + '"><b>' + camValue(key) + '</b></label>';
  }
  function actionTimes() {
    const prefix = GM.cameraPrefix(camMode), move = !!PH.TUNE.get(prefix+'camDollyOn');
    const times = $(camMode + (move ? '-dolly-times' : '-zoom-times'));
    if (!times) return;
    const control = prefix + (move ? 'camDolly' : 'camImpact');
    times.textContent = (move ? '推近到回稳　' : '放大到回稳　') + [['Dunk','扣篮'],['Block','盖帽'],['Steal','抢断']].map(([key,label]) => {
      const seconds = PH.CAM_IMPACT.duration(prefix,key,move);
      return label + (PH.TUNE.get(control+key) ? ' ' + seconds.toFixed(2)+' 秒' : ' 关');
    }).join(' · ');
  }
  let camDrag = null, camRefreshPending = false;
  function camBody() {
    if (!camOpen) return;
    // 保存完成会重载整份配置，拖动中替换 input 会让浏览器丢失正在进行的拖动。
    if (camDrag != null) { camRefreshPending = true; return; }
    $('campanel').querySelector('.thead b').textContent = '镜头 · ' + CAM_NAMES[camMode];
    const names = {play:'比赛',intro:'入场',rp:'精彩回放'};
    const tabs = Object.fromEntries(camTabs(camMode).map(k => [k,names[k]]));
    let body = (screen === 'menu' ? camButtons('mode',CAM_NAMES,camMode) : '') + camButtons('tab',tabs,camTab);
    if (camMode === 't5' && camTab === 'play') body += camButtons('preset',{'2k':'2K 镜头',broadcast:'转播'},PH.TUNE.get('t5_camBc') ? 'broadcast' : '2k');
    for (const [title,rows] of camGroups(camMode,camTab)) {
      body += (title ? '<small class="cam-note">' + title + '</small>' : '') + rows.map(camRow).join('');
      if (rows.some(([k]) => k.endsWith('_camDollyPace'))) body += '<small class="cam-note" id="'+camMode+'-dolly-times"></small><small class="cam-note">行程为上限，近景会留出看球空间。抢断后出球会提前退镜。</small>';
      if (rows.some(([k]) => k.endsWith('_camImpactPace'))) body += '<small class="cam-note" id="'+camMode+'-zoom-times"></small>';
      if (rows.some(([k]) => k.endsWith('_rpCamFollow'))) {
        body += '<div class="cam-tabs"><button type="button" class="cam-push" data-center data-testid="cam-rp-center" title="跟随主角，焦点归零，横向跟随拉满，俯仰角恢复自动">主角居中</button>';
        if (canPreview(GM.rpPreview.last())) body += '<button class="cam-push" data-preview data-testid="cam-rp-preview">' + (camPv ? '停止预览' : '预览上一次回放') + '</button>';
        body += '</div>';
      }
    }
    $('cam-body').innerHTML = body;
    actionTimes();
    camCloud();
  }
  function toggleCam(on) {
    if (!['play','play5','menu'].includes(screen)) return;
    const next = on ?? !camOpen;
    if (next === camOpen) return;
    camOpen = next; show('campanel',next); $('campanel').classList.toggle('front',screen !== 'play');
    if (next) {
      if (screen !== 'menu') camMode = matchCamMode();
      camTab = 'play'; camWasPaused = paused;
      if (screen !== 'menu' && G.mode !== 'train') { paused = true; resetPassHold(); }
      $('cam-close').textContent = camFromSet ? '返回' : '关闭'; camBody();
    } else {
      camPvSet(false);
      if (camFromSet) { camFromSet = false; setView('main'); show('pause',true); }
      else if (screen !== 'menu' && G.mode !== 'train') paused = camWasPaused;
    }
  }
  $('btn-cam').addEventListener('click', () => { show('pause',false); camFromSet = true; toggleCam(true); });
  $('cam-close').addEventListener('click', () => toggleCam(false));
  let camDefPend = '';
  function camCloud() {
    if (!camOpen) return;
    const CS = PH.CS, button = $('cam-save'), status = $('cam-cs'), S = CS?.S, cur = CS?.cur();
    const changed = !!CS && CS.dirty(camKeys(camMode, camTabs(camMode))), pending = !!camDefPend && camDefPend === cur?.id && S.def !== cur.id;
    const idle = !!S?.ready && S.online && !S.loading && !S.busy;
    button.disabled = !idle || !(changed || pending);
    const saved = idle && !changed && !pending && cur.id !== 'official';
    button.textContent = S?.busy ? '保存中…' : saved ? '✓ 已保存到云端' : '保存到云端';
    button.classList.toggle('saved',saved); button.classList.toggle('dirty',!button.disabled);
    status.textContent = !S?.ready || S.loading ? '连接云端…' : !S.online ? '云端离线' : S.status === 'error' ? S.err :
      (cur.id === 'official' && changed ? '保存后创建默认配置' : cur.name + (cur.id === S.def ? ' · 默认配置' : ''));
  }
  $('cam-save').addEventListener('click', async () => {
    const CS = PH.CS; if (!CS || CS.S.busy) return;
    const keys = camKeys(camMode, camTabs(camMode));
    if (CS.cur().id === 'official') {
      if (await CS.saveAs('我的配置',keys)) { camDefPend = CS.cur().id; await CS.setDefault(camDefPend); }
    } else if (!CS.dirty(keys) || await CS.save(keys)) {
      if (camDefPend === CS.cur().id && CS.S.def !== camDefPend) await CS.setDefault(camDefPend);
    }
    if (CS.S.def === camDefPend) camDefPend = '';
    camCloud();
  });
  if (PH.CS) PH.CS.on(camCloud);
  if (PH.TUNE) PH.TUNE.on(ks => {
    if (!ks) camBody(); else camCloud();
  });
  $('cam-reset').addEventListener('click', () => { for (const k of camKeys(camMode,[camTab])) PH.TUNE.reset(k); camBody(); });
  // 鼠标或触屏接手滑条时，手柄上未松开的方向不能继续改写选中的值。
  $('cam-body').addEventListener('pointerdown', e => {
    if (e.target.type !== 'range' || !e.isPrimary || e.button !== 0) return;
    camDrag = e.pointerId;
    if (adj.el === e.target) { clearTimeout(adj.timer); adj.el = null; }
    PH.input.stopNavRepeat();
  });
  function endCamDrag(e) {
    if (camDrag == null || e.pointerId != null && camDrag !== e.pointerId) return;
    camDrag = null;
    if (camRefreshPending) { camRefreshPending = false; requestAnimationFrame(camBody); }
  }
  for (const event of ['pointerup','pointercancel']) window.addEventListener(event,endCamDrag,true);
  window.addEventListener('blur',endCamDrag);
  $('cam-body').addEventListener('input', e => {
    const k = e.target.dataset.key;
    if (!k) return;
    PH.TUNE.set(k,+e.target.value);
    e.target.nextElementSibling.textContent = camValue(k);
    if (k.includes('_camDolly') || k.includes('_camImpact')) actionTimes();
  });
  $('cam-body').addEventListener('change', e => e.target.blur?.());
  $('cam-body').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const {mode,tab,preset,toggle,impact,anchor,target} = b.dataset;
    if (mode && screen === 'menu' && CAM_NAMES[mode]) { camPvSet(false); camMode = mode; if (!camTabs(mode).includes(camTab)) camTab = 'play'; }
    else if (tab) { camPvSet(false); camTab = tab; }
    else if (preset) PH.T5.setCam({preset});
    else if (target) PH.TUNE.set('camTrackBall', +(target === 'ball'));
    else if (anchor) PH.TUNE.set(GM.cameraPrefix(camMode) + 'rpAnchor', +(anchor === 'rim'));
    else if (b.hasAttribute('data-center')) {
      const prefix = GM.cameraPrefix(camMode);
      for (const [k,v] of Object.entries({rpAnchor:0, rpCamMid:0, rpCamFollow:2, rpPitch:0})) PH.TUNE.set(prefix + k, v);
    }
    else if (impact) {
      const prefix = GM.cameraPrefix(camMode);
      PH.TUNE.set(prefix + 'camImpactOn', +(impact !== 'off'));
      if (impact !== 'off') PH.TUNE.set(prefix + 'camDollyOn', +(impact === 'dolly'));
    }
    else if (toggle) PH.TUNE.set(toggle, PH.TUNE.get(toggle) ? 0 : 1);
    else if (b.hasAttribute('data-preview')) camPvSet(!camPv);
    camBody();
  });
  function toggleMusic() { PH.audio.setMusic(!PH.audio.musicOn); setLabels(); }
  $('btn-music').addEventListener('click', () => toggleMusic());
  document.addEventListener('click', (e) => { if (e.target.tagName === 'BUTTON') e.target.blur(); });

  // ---------- 训练场面板 ----------
  let trTab = 'dummy', ctl = [];
  const pct = (v) => Math.round(v * 100) + '', m2 = (v) => v.toFixed(2), m1 = (v) => v.toFixed(1);
  function sld(label, get, set, min, max, step, fmt, note) {
    const rating = fmt === A99, cl = rating ? vcl(A99(get())) : '';
    const i = ctl.length; ctl.push({ get: get, set: set, fmt: fmt, rating: rating });
    return '<div class="sl"><label>' + label + '</label><output class="' + cl + '" id="o' + i + '">' + fmt(get()) + '</output><input class="' + cl + '" type="range" data-c="' + i + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + get() + '"' + ' aria-label="' + label + '">' + (note ? '<small>' + note + '</small>' : '') + '</div>';
  }
  // 球员下拉：按球队分组（全名单太长，按钮放不下）
  function selArch(label, cur, key) {
    const N = GM.NBA || {}, grp = {}; [...new Set([...GM.featuredRoster,cur])].filter(k=>GM.ARCH[k]).forEach((k) => { const a = GM.ARCH[k], g = a.team === 'FA' ? '离队球员' : PH.arcade.rookie(a) ? '新秀' : a.team && N[a.team] ? (a.team === 'LEG' ? PH.history.title(a) || '传奇' : N[a.team].city + N[a.team].name) : '其他'; (grp[g] = grp[g] || []).push(k); });
    const o = (k) => '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + GM.ARCH[k].name + ' ' + GM.ARCH[k].ovr + '</option>';
    return '<div class="tl">' + label + '</div><select class="tsel" data-sel="' + key + '" data-testid="tr-' + key + '">' + Object.keys(grp).map((g) => '<optgroup label="' + g + '">' + grp[g].map(o).join('') + '</optgroup>').join('') + '</select>';
  }
  function segb(label, cur, list, key) { return '<div class="tl">' + label + '</div><div class="tseg" data-k="' + key + '">' + list.map((o) => '<button data-v="' + o[0] + '" data-testid="tr-' + key + '-' + o[0] + '"' + (String(cur) === String(o[0]) ? ' class="on"' : '') + '>' + o[1] + '</button>').join('') + '</div>'; }
  const RULES = [
    ['shotClock', '进攻时间（秒，0 为不限）', 0, 35, 1, (v) => (v ? v + '' : '不限'), '比赛模式生效；训练进攻时不计时'],
    ['shotIdeal', '投篮条到绿区用时（秒）', 0.3, 0.9, 0.01, m2, '越大出手越慢'],
    ['greenBase', '绿区基础宽度', 0.04, 0.3, 0.01, m2, '完美出手的时间窗口'],
    ['greenRating', '能力值对绿区的加成', 0, 0.3, 0.01, m2, ''],
    ['greenContest', '干扰对绿区的压缩', 0, 0.3, 0.01, m2, ''],
    ['greenHeavy', '严重干扰下完美出手命中率', 0.3, 1, 0.01, pct, '%'],
    ['lateSlope', '时机偏差的惩罚力度', 0.3, 1.5, 0.05, m2, '越大，早了晚了越难进'],
    ['contestRange', '干扰生效距离（米）', 1.5, 4, 0.1, m1, ''],
    ['contestShot', '干扰对跳投命中的影响', 0, 1, 0.05, m2, ''],
    ['contestLay', '干扰对上篮命中的影响', 0, 1, 0.05, m2, ''],
    ['blockMul', '盖帽概率倍率', 0, 2.5, 0.1, m1, ''],
    ['stealMul', '抢断概率倍率', 0, 3, 0.1, m1, ''],
    ['ankle', '晃开防守人概率倍率', 0, 3, 0.1, m1, ''],
    ['stunMul', '被晃后的硬直时长倍率', 0, 3, 0.1, m1, ''],
    ['speedMul', '移动速度倍率', 0.6, 1.5, 0.05, m2, ''],
    ['sprintDrain', '加速每秒体力消耗', 0, 40, 1, m1, ''],
    ['moveCost', '运球动作体力消耗', 0, 20, 1, m1, ''],
    ['stamRegen', '体力恢复倍率', 0, 3, 0.1, m1, ''],
  ];
  const ATTR = GM.ATTRS;
  // 专项训练的设置面板：每个 drill 一个；改设置立刻重开当前回合
  const dcSeg = (label, C, key, list) => segb(label, C[key], list, 'dc-' + key);
  const dcSld = (label, C, key, min, max, step, fmt, note) => sld(label, () => C[key], (v) => { C[key] = v; GM.drillRep(); }, min, max, step, fmt, note);
  const DRILL_UI = {
    block(C, me, dm) {
      let h = '<p class="tnote">电脑持球反复出手，你按 <b>投篮键</b> 起跳封盖。每回合结束告诉你没盖到的原因：<b style="color:#ffd24a">盖率没过</b>（碰到球但概率没过）、<b style="color:#ff8a5a">物理没判定</b>（手没碰到球 / 位置不算）、<b style="color:#5ee0ff">起跳时机</b>。按 R 立即重来。</p>';
      h += dcSeg('电脑出手方式', C, 'kind', [['jump', '跳投'], ['lay', '上篮'], ['dunk', '冲筐扣篮'], ['mix', '随机']]);
      h += dcSeg('出手位置', C, 'side', [['L', '左侧'], ['M', '正面'], ['R', '右侧']]);
      h += dcSld('出手 / 起步距离（米）', C, 'dist', 2.6, 8.5, 0.1, m1, '上篮和扣篮至少从 4.5 米起步');
      h += dcSeg('我的站位', C, 'pos', [['front', '正面封堵'], ['side', '侧面协防'], ['back', '身后追帽'], ['rim', '篮下护框']]);
      h += dcSld('站位距离（米）', C, 'gap', 0.4, 2.5, 0.1, m1, '你和投篮人之间的距离（篮下护框时不用）');
      h += dcSld('每回合准备时间（秒）', C, 'prep', 0.4, 3, 0.1, m1, '摆好位置后多久开始出手');
      h += selArch('进攻球员', dm.arch.key, 'cpuarch');
      h += sld('进攻球员身高（米）', () => dm.h, (v) => { dm.h = v; }, 1.7, 2.25, 0.01, m2, '影响臂展比');
      h += sld('进攻球员力量', () => dm.r.str, (v) => { dm.r.str = v; }, 0, 1, 0.01, A99, '上篮 / 扣篮的终结对抗');
      h += selArch('我（防守）', me.arch.key, 'myarch');
      h += sld('我的盖帽', () => me.r.blk, (v) => { me.r.blk = v; }, 0, 1, 0.01, A99, '直接乘进盖帽概率');
      h += sld('我的弹跳', () => me.r.vert, (v) => { me.r.vert = v; }, 0, 1, 0.01, A99, '起跳高度和速度');
      h += sld('我的身高（米）', () => me.h, (v) => { me.h = v; }, 1.7, 2.25, 0.01, m2, '');
      return h;
    },
    pass(C, me, dm) {
      let h = '<p class="tnote">电脑持球反复传给接球人，你移动到线路上截球（靠近球就自动判定，跟 3V3 规则一样）。每回合结束告诉你没截到的原因：<b style="color:#ffd24a">截下概率没过</b>（够到球但概率没过）、<b style="color:#ff8a5a">没够到</b>（离球太远 / 球从头顶过 / 硬直中）。按 R 立即重来。</p>';
      h += dcSeg('传球方式', C, 'kind', [['chest', '胸前传球'], ['bounce', '击地传球'], ['lob', '高吊传球'], ['mix', '随机']]);
      h += dcSeg('传球人位置', C, 'from', [['top', '弧顶'], ['wing', '侧翼']]);
      h += dcSeg('接球人位置', C, 'to', [['wing', '侧翼'], ['corner', '底角'], ['post', '低位'], ['top', '弧顶']]);
      h += dcSeg('哪一侧', C, 'side', [['L', '左侧'], ['R', '右侧']]);
      h += dcSeg('我的站位', C, 'pos', [['deny', '贴近接球人'], ['lane', '线路中间'], ['help', '篮下协防']]);
      h += dcSld('偏离线路（米）', C, 'gap', 0, 2.5, 0.1, m1, '你的起始位置离传球线路多远（往篮筐那侧）');
      h += dcSld('每回合准备时间（秒）', C, 'prep', 0.4, 3, 0.1, m1, '摆好位置后多久传球');
      h += dcSld('传球随机延迟（秒）', C, 'jit', 0, 2, 0.1, m1, '越大传球时机越难预判');
      h += selArch('传球球员', dm.arch.key, 'cpuarch');
      h += sld('传球人传球准确', () => dm.tendency ? dm.tendency.accuracy : 0.69, (v) => { if (dm.tendency) dm.tendency.accuracy = v; }, 0, 1, 0.01, A99, '越大球越快越准、你的够球范围越小');
      h += selArch('接球球员', C.rcv, 'dc-rcv');
      h += selArch('我（防守）', me.arch.key, 'myarch');
      h += sld('我的抢断', () => me.r.stl, (v) => { me.r.stl = v; }, 0, 1, 0.01, A99, '越大够球范围越大、截下概率越高');
      h += sld('我的传球预判', () => me.tendency ? me.tendency.read : 0.67, (v) => { if (me.tendency) me.tendency.read = v; }, 0, 1, 0.01, A99, '越大够球范围越大、截下概率越高');
      h += sld('我的身高（米）', () => me.h, (v) => { me.h = v; }, 1.7, 2.25, 0.01, m2, '越高越够得到高吊球');
      return h;
    },
    dribble(C, me, dm) {
      let h = '<p class="tnote">你持球，电脑按正常防守贴着你。每做一个运球动作都告诉你结果：<b style="color:#7dff8a">过掉了</b>（晃开 / 晃晕 / 晃飞 / 晃倒，或直接突破过去）、<b style="color:#ffd24a">晃开率没过</b>（进了判定但概率没过）、<b style="color:#9aa3c0">被读到</b>（电脑读到了你的套路）、<b style="color:#ff8a5a">不在判定里</b>（离太远 / 他还在硬直 / 他在起跳）。过掉、丢球、出手或时间到自动重来，按 R 立即重来。晃人参数在调参台「晃人」组。</p>';
      h += '<p class="tnote"><b>练定向转身</b>　' + GM.moveSet(me).pk.spin + ' 静态试探回中会出现两个斜前出口；跑起来的正前箭头表示可以一拨转身。</p>';
      h += dcSeg('起步位置', C, 'side', [['L', '左侧'], ['M', '正面'], ['R', '右侧']]);
      h += dcSld('起步距离（米）', C, 'dist', 5, 8.5, 0.1, m1, '离篮筐多远开始');
      h += dcSld('防守距离（米）', C, 'gap', 0.6, 3.5, 0.1, m1, '开局防守人离你多远（超过「晃人 有效距离」晃不到）');
      h += dcSeg('电脑防守难度', C, 'diff', [[0, '简单'], [1, '普通'], [2, '困难']]);
      h += dcSld('每回合时长（秒）', C, 'len', 3, 20, 1, m1, '没过掉也没丢球时多久重来');
      h += selArch('我（进攻）', me.arch.key, 'myarch');
      h += sld('我的控球', () => me.r.hnd, (v) => { me.r.hnd = v; }, 0, 1, 0.01, A99, '运球动作速度与晃人效果');
      h += sld('我的持球速度', () => me.r.spdB, (v) => { me.r.spdB = v; }, 0, 1, 0.01, A99, '带球跑动的速度上限');
      h += sld('我的加速', () => me.r.acc, (v) => { me.r.acc = v; }, 0, 1, 0.01, A99, '启动和重新提速');
      h += sld('我的敏捷', () => me.r.agi, (v) => { me.r.agi = v; }, 0, 1, 0.01, A99, '急停和反向制动');
      h += selArch('防守球员', dm.arch.key, 'cpuarch');
      h += sld('防守人外线防守', () => dm.r.def, (v) => { dm.r.def = v; }, 0, 1, 0.01, A99, '越高越难被晃');
      h += sld('防守人速度', () => dm.r.spd, (v) => { dm.r.spd = v; }, 0, 1, 0.01, A99, '转身后直线追赶的速度上限');
      h += sld('防守人加速', () => dm.r.acc, (v) => { dm.r.acc = v; }, 0, 1, 0.01, A99, '启动和重新提速');
      h += sld('防守人敏捷', () => dm.r.agi, (v) => { dm.r.agi = v; }, 0, 1, 0.01, A99, '急停、反向和转身追赶');
      h += sld('防守人横移', () => dm.r.lat, (v) => { dm.r.lat = v; }, 0, 1, 0.01, A99, '跟防横移速度');
      return h;
    },
    steal(C, me, dm) {
      let h = '<p class="tnote">电脑持球反复运球 / 做招式 / 突破，你按 <b>抢断键</b> 伸手。每回合结束告诉你没掏到的原因：<b style="color:#ffd24a">概率没过</b>（够得着但抢断概率没过）、<b style="color:#ff8a5a">够不着</b>（离持球人太远）、<b style="color:#5ee0ff">伸手时机</b>（没在露球窗口 / 安全招式护球 / 没伸手）。按 R 立即重来。</p>';
      h += dcSeg('电脑持球方式', C, 'kind', [['stand', '原地运球'], ['move', '运球招式'], ['drive', '突破上篮'], ['fake', '连续假投'], ['mix', '随机']]);
      h += dcSeg('持球位置', C, 'side', [['L', '左侧'], ['M', '正面'], ['R', '右侧']]);
      h += dcSld('离篮筐距离（米）', C, 'dist', 4.5, 8.5, 0.1, m1, '');
      h += dcSeg('我的站位', C, 'pos', [['front', '正面贴防'], ['ball', '持球侧'], ['help', '隔身侧'], ['back', '身后']]);
      h += dcSld('站位距离（米）', C, 'gap', 0.4, 2.5, 0.1, m1, '你和持球人之间的距离；超过抢断够得着距离就掏不到');
      h += dcSld('招式间隔（秒）', C, 'every', 0.5, 2, 0.1, m1, '运球招式 / 连续假投模式下每隔多久做一个招式或假投');
      h += dcSld('每回合时长（秒）', C, 'dur', 2, 8, 0.5, m1, '这么久没伸手就记一次没伸手');
      h += dcSld('每回合准备时间（秒）', C, 'prep', 0.4, 3, 0.1, m1, '摆好位置后多久开始运球');
      h += selArch('持球球员', dm.arch.key, 'cpuarch');
      h += sld('持球球员控球', () => dm.r.hnd, (v) => { dm.r.hnd = v; }, 0, 1, 0.01, A99, '从抢断概率里扣');
      h += selArch('我（防守）', me.arch.key, 'myarch');
      h += sld('我的抢断', () => me.r.stl, (v) => { me.r.stl = v; }, 0, 1, 0.01, A99, '直接加进抢断概率');
      return h;
    },
  };
  const PRACTICE_BASIC = [['off', '我进攻'], ['def', '我防守']];
  const PRACTICE_DRILLS = Object.entries(GM.DRILLS).map(([k, d]) => [k, d.name]);
  const PRACTICE_DUMMIES = [['none', '无人'], ['stand', '站桩'], ['hands', '举手干扰'], ['follow', '贴身跟防'], ['block', '跟防并封盖'], ['ai', '全力防守']];
  const PRACTICE_NOTES = {
    off: '从弧顶持球开始。选「无人」练出手，或加一名陪练练对抗。',
    def: '陪练持球进攻。进球、抢断或拿下篮板后，会开下一回合。',
    block: '陪练反复出手，练习判断起跳和封盖时机。',
    steal: '陪练反复运球，练习看准球离手的时机伸手。',
    pass: '陪练传球给另一人，练习站进传球线路完成拦截。',
    dribble: '面对陪练反复运球，观察过人动作能否制造空位。',
  };
  function refreshPractice() {
    $('ma-practice-modes').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.practiceRole === TR.role)));
    $('ma-practice-dummies').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.practiceDummy === TR.dummy)));
    show('ma-practice-partner', TR.role === 'off');
    $('ma-practice-note').textContent = PRACTICE_NOTES[TR.role];
  }
  // 训练专用。切换只更新渲染缓存，站位、练习统计和下一场比赛的随机池互不干扰。
  let practiceCourt = 'gym';
  function initPractice() {
    const courts = PH.COURTS.list;
    // 保持训练馆默认和首尾循环，新增室外场紧接默认场地。
    const choices = [courts.find(c => c.id === 'gym'), ...courts.filter(c => c.category),
      ...courts.filter(c => !c.category && c.id !== 'gym'), {id:'arena', name:'主场球馆'}];
    const menu = $('ma-court'), panel = $('tr-court');
    function choose(id) {
      if (!choices.some(c => c.id === id)) return;
      menu.value = panel.value = practiceCourt = id;
      if (screen === 'play' && G.mode === 'train') R.setScene(id);
    }
    for (const select of [menu,panel]) {
      let group;
      for (const {id,name,category='经典球场'} of choices) {
        if (id === 'gym') { select.add(new Option(name,id)); continue; }
        if (group?.label !== category) {
          group = document.createElement('optgroup');
          group.label = category;
          select.append(group);
        }
        group.append(new Option(name,id));
      }
      select.value = practiceCourt;
      select.addEventListener('change', () => choose(select.value));
    }
    for (const [button,step] of [['tr-court-prev',-1],['tr-court-next',1]]) {
      $(button).addEventListener('click', () => {
        choose(choices[(panel.selectedIndex+step+choices.length)%choices.length].id);
        PH.audio.play('ui');
      });
    }
    const buttons = (list, key) => list.map(([id, n]) => '<button type="button" data-practice-' + key + '="' + id + '">' + n + '</button>').join('');
    $('ma-practice-modes').innerHTML = buttons(PRACTICE_BASIC.concat(PRACTICE_DRILLS), 'role');
    $('ma-practice-dummies').innerHTML = buttons(PRACTICE_DUMMIES, 'dummy');
    $('ma-practice').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || opts.mode !== 'train') return;
      if (b.dataset.practiceRole) TR.role = b.dataset.practiceRole;
      if (b.dataset.practiceDummy) TR.dummy = b.dataset.practiceDummy;
      refreshMenu(); PH.audio.play('ui');
    });
  }
  function buildPanel() {
    if (G.mode !== 'train') return;
    // V4.0 判定参数已迁入调参台（规则组），训练面板不再重复
    { const mv = !!(PH.TUNE && PH.TUNE.list('rules').length), rb = $('tr-tabs').querySelector('[data-t="rules"]'); if (rb) rb.classList.toggle('hidden', mv); if (mv && trTab === 'rules') trTab = 'dummy'; }
    ctl = [];
    const me = G.players[0], dm = G.players[1]; let h = '';
    if (trTab === 'dummy') {
      h += segb('练习内容', TR.role, PRACTICE_BASIC, 'role');
      h += segb('专项训练', TR.role, PRACTICE_DRILLS, 'role');
      const DR = GM.drillOf();
      if (DR) h += (DRILL_UI[TR.role] || (() => ''))(GM.drillCfg(TR.role), me, dm);
      else if (TR.role === 'off') {
        h += segb('假人防守方式', TR.dummy, PRACTICE_DUMMIES, 'dummy');
        h += '<div class="tbtns"><button id="tr-place" data-testid="tr-place">假人移到我面前</button></div>';
        h += sld('防守距离（米）', () => TR.gap, (v) => { TR.gap = v; if (TR.dummy === 'stand' || TR.dummy === 'hands') GM.placeDummy(); }, 0.6, 3, 0.1, m1, '假人和你之间保持的距离');
        h += sld('反应时间（秒）', () => TR.react, (v) => { TR.react = v; GM.applyTrain(); }, 0.05, 0.6, 0.01, m2, '跟防的迟滞和起跳封盖的延迟');
        h += sld('吃晃概率', () => TR.bite, (v) => { TR.bite = v; GM.applyTrain(); }, 0, 1, 0.05, pct, '% 被假动作骗起跳、被运球晃开的概率');
        h += sld('假人身高（米）', () => dm.h, (v) => { dm.h = v; }, 1.7, 2.25, 0.01, m2, '');
        h += sld('假人外线防守', () => dm.r.def, (v) => { dm.r.def = v; }, 0, 1, 0.01, A99, '影响干扰强度');
        h += sld('假人盖帽', () => dm.r.blk, (v) => { dm.r.blk = v; }, 0, 1, 0.01, A99, '影响盖帽概率');
        h += sld('假人力量', () => dm.r.str, (v) => { dm.r.str = v; }, 0, 1, 0.01, A99, '影响背打时能否顶开');
      } else {
        h += segb('电脑难度', G.diff, [[0, '简单'], [1, '普通'], [2, '困难']], 'diff');
        h += selArch('电脑球员', dm.arch.key, 'cpuarch');
        h += '<p class="tnote">电脑每回合从弧顶开始进攻，你来防守。进球、抢断或抢到篮板后自动重新开始。</p>';
      }
    } else if (trTab === 'player') {
      h += selArch('套用球员', me.arch.key, 'myarch');
      h += '<p class="tnote">套用后属性、徽章、必杀技和外形一起换；下面的滑块只改属性。</p>';
      for (const a of ATTR) h += sld(a[1], () => me.r[a[0]], (v) => { me.r[a[0]] = v; }, 0, 1, 0.01, A99, a[2]);
      h += sld('身高（米）', () => me.h, (v) => { me.h = v; }, 1.7, 2.25, 0.01, m2, '');
      h += segb('体力', TR.infStam ? 1 : 0, [[0, '正常消耗'], [1, '无限体力']], 'stam');
    } else if (trTab === 'rules') {
      h += '<p class="tnote" style="margin-top:0">这些参数立即生效，并且在本次打开网页期间对正式比赛同样生效；刷新网页后恢复默认。</p>';
      for (const r of RULES) h += sld(r[1], () => CFG[r[0]], (v) => { CFG[r[0]] = v; }, r[2], r[3], r[4], r[5], r[6] === '%' ? '' : r[6]);
      h += '<div class="tbtns"><button id="tr-default" data-testid="tr-default">恢复默认</button><button id="tr-exp" data-testid="tr-exp">导出当前参数</button></div><textarea id="tr-export" class="hidden" readonly aria-label="导出的参数"></textarea>';
    } else {
      h += '<div id="tr-dyn"></div><div class="tbtns"><button id="tr-clear" data-testid="tr-clear">统计清零</button></div>';
    }
    $('tr-body').innerHTML = h;
    $('tr-tabs').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.getAttribute('data-t') === trTab));
    if (trTab === 'stats') statsDyn();
  }
  function drillStats() {
    const D = GM.drillOf(), S = TR.dr && TR.dr.st; if (!S) return '';
    let h = '<div class="tl">' + D.name + ' · 共 ' + S.n + ' 次</div>';
    for (const c of D.cats) { const n = S.cats[c[0]] || 0; h += '<div class="st-row dr"><span style="color:' + c[2] + '">' + c[1] + '</span><div class="st-bar"><i style="background:' + c[2] + ';width:' + (S.n ? (n / S.n) * 100 : 0) + '%"></i></div><b>' + n + ' 次 · ' + (S.n ? Math.round((n / S.n) * 100) : 0) + '%</b></div>'; }
    const cn = D.chNote || ['碰到球的', '盖帽概率'];
    if (S.nCh) h += '<p class="tnote">' + cn[0] + ' ' + S.nCh + ' 次里，平均' + cn[1] + ' <b>' + Math.round((S.sumCh / S.nCh) * 100) + '%</b></p>';
    h += '<div class="tl">最近几次</div>';
    for (const e of S.last) { const c = D.cats.find((x) => x[0] === e.cat) || D.cats[0]; h += '<div class="dr-log"><b style="color:' + c[2] + '">#' + e.n + ' ' + e.why + '</b><span>' + e.name + '</span><em>' + e.det + '</em></div>'; }
    return h;
  }
  function statsDyn() {
    const el = $('tr-dyn'); if (!el) return;
    if (GM.drillOf()) { el.innerHTML = drillStats(); return; }
    const S = TR.stats, me = G.players[0], dm = G.players[1], p = (m, a) => (a ? Math.round((m / a) * 100) + '%' : '—');
    const bar = (lab, m, a, cls) => '<div class="st-row"><span>' + lab + '</span><div class="st-bar"><i class="' + (cls || '') + '" style="width:' + (a ? (m / a) * 100 : 0) + '%"></i></div><b>' + m + ' / ' + a + ' · ' + p(m, a) + '</b></div>';
    const tb = (lab, n, cls) => '<div class="st-row"><span>' + lab + '</span><div class="st-bar"><i class="' + cls + '" style="width:' + (S.n ? (n / S.n) * 100 : 0) + '%"></i></div><b>' + n + ' 次</b></div>';
    const pressure = GM.contestFeedback(GM.contestInfo(me, dm).c), d = GM.distHoop(me);
    el.innerHTML = '<div class="st-big">' + p(S.made, S.n) + ' <small>命中率 · ' + S.made + ' / ' + S.n + '</small></div>' +
      '<div class="tl">当前位置</div><div class="st-last"><span>距篮筐 ' + d.toFixed(1) + ' 米 · ' + (GM.isThree(me.x, me.y) ? '三分区' : d < 3.7 ? '篮下' : '中距离') + '</span><span>站位干扰 ' + pressure.pct + '% · ' + pressure.label + '</span></div>' +
      '<div class="tl">分区命中</div>' + bar('三分', S.zones.three[0], S.zones.three[1]) + bar('中投', S.zones.mid[0], S.zones.mid[1]) + bar('篮下', S.zones.lay[0], S.zones.lay[1]) +
      '<div class="tl">出手时机分布</div>' + tb('过早', S.timing[0], 'r') + tb('稍早', S.timing[1], 'y') + tb('完美', S.timing[2], 'g') + tb('稍晚', S.timing[3], 'y') + tb('过晚', S.timing[4], 'r') +
      '<div class="tl">其他</div><div class="st-last"><span>平均受干扰 ' + (S.n ? Math.round((S.sumC / S.n) * 100) : 0) + '%</span><span>被盖 ' + S.blocked + ' 次</span></div>' +
      '<div class="tl">最近出手</div>' + (S.last.length ? S.last.map((x) => '<div class="st-last ' + (x.made ? 'ok' : 'no') + '"><span>' + x.name + ' · ' + x.tl + '</span><span>' + (x.made ? '命中' : '未进') + ' ' + Math.round(x.prob * 100) + '%</span></div>').join('') : '<div class="tnote">还没有出手</div>');
  }
  function copyArch(pl, key) { const a = GM.ARCH[key]; Object.assign(pl.r, a, { badges: a.badges.slice(), sig: Object.assign({}, a.sig) }); pl.h = a.h; pl.arch = a; pl.sk.cd = 0; pl.sk.ready = false; pl.sk.streak = 0; Object.assign(pl.sk, { jtD: null, jtOn: 0, jtLast: '', jtS: null }); Object.assign(pl.col, GM.lookOf(a)); GM.applyMatchKits(G.players); }
  $('tr-tabs').addEventListener('click', (e) => { const t = e.target.getAttribute && e.target.getAttribute('data-t'); if (t) { trTab = t; buildPanel(); $('tr-body').scrollTop = 0; } });
  $('tr-body').addEventListener('input', (e) => {
    const i = e.target.getAttribute('data-c'); if (i == null) return;
    const c = ctl[+i], v = +e.target.value; c.set(v); $('o' + i).textContent = c.fmt(v);
    if (c.rating) {
      const cl = vcl(A99(v));
      for (const el of [$('o' + i), e.target]) {
        for (const name of Array.from(el.classList)) if (name.startsWith('rating-')) el.classList.remove(name);
        el.classList.add(cl);
      }
    }
  });
  $('tr-body').addEventListener('change', (e) => {
    const sk = e.target.getAttribute && e.target.getAttribute('data-sel'), v = e.target.value;
    if (sk === 'cpuarch') { copyArch(G.players[1], v); practicePicks()[1] = v; }
    else if (sk === 'myarch') { copyArch(G.players[0], v); practicePicks()[0] = v; scoreboardName(0, '你 · ' + GM.ARCH[v].name); }
    else if (sk && sk.startsWith('dc-')) GM.drillCfg(TR.role)[sk.slice(3)] = v;
    if (sk && GM.drillOf()) GM.drillRep();   // 换人后立刻重开回合，面板读到新球员的传球倾向
    if (sk) { PH.audio.play('ui'); buildPanel(); }
    if (e.target.blur) e.target.blur(); });
  $('tr-body').addEventListener('click', (e) => {
    const t = e.target; if (t.tagName !== 'BUTTON') return;
    const seg = t.parentElement.getAttribute('data-k'), v = t.getAttribute('data-v');
    if (seg) {
      if (seg === 'role') { TR.role = v; GM.applyTrain(); GM.trainReset(); G.lastShot = null; }
      else if (seg === 'dummy') { const was = TR.dummy; TR.dummy = v; GM.applyTrain(); if (was === 'none' || v === 'stand' || v === 'hands') GM.placeDummy(); }
      else if (seg === 'diff') G.diff = +v;
      else if (seg === 'cpuarch') { copyArch(G.players[1], v); practicePicks()[1] = v; }
      else if (seg === 'myarch') { copyArch(G.players[0], v); practicePicks()[0] = v; scoreboardName(0, '你 · ' + GM.ARCH[v].name); }
      else if (seg === 'stam') TR.infStam = v === '1';
      else if (seg.startsWith('dc-')) { const C = GM.drillCfg(TR.role), k = seg.slice(3); C[k] = typeof C[k] === 'number' ? +v : v; GM.drillRep(); }
      PH.audio.play('ui'); buildPanel(); return;
    }
    if (t.id === 'tr-place') GM.placeDummy();
    else if (t.id === 'tr-default') { Object.assign(CFG, GM.CFG_DEF); buildPanel(); }
    else if (t.id === 'tr-clear') { if (GM.drillOf()) GM.drillReset(); else TR.stats = GM.newTrainStats(); statsDyn(); }
    else if (t.id === 'tr-exp') {
      const me = G.players[0], dm = G.players[1], r3 = (v) => Math.round(v * 1000) / 1000, pk = (pl) => { const o = { 身高: r3(pl.h) }; for (const a of ATTR) o[a[1]] = Math.round(pl.r[a[0]] * 100); return o; };
      const diff = {}; for (const k in CFG) if (CFG[k] !== GM.CFG_DEF[k]) diff[k] = r3(CFG[k]);
      const ta = $('tr-export'); ta.classList.remove('hidden');
      ta.value = JSON.stringify({ 判定参数_全部: CFG, 判定参数_已改动: diff, 我的球员: pk(me), 假人: Object.assign(pk(dm), { 方式: TR.dummy, 距离: TR.gap, 反应: TR.react, 吃晃概率: TR.bite }) }, null, 1);
      ta.focus(); ta.select();
    }
  });

  // ---------- HUD ----------
  const floatsEl = $('floats'), fpool = [];
  for (let i = 0; i < 6; i++) { const d = document.createElement('div'); d.style.display = 'none'; floatsEl.appendChild(d); fpool.push(d); }
  let touchHudKey = '', overShown = false, lastS0 = -1, lastS1 = -1, lastClock = null, cardId = -1, frameN = 0, lastTB = '';
  function who(id) { return G.mode === '2p' ? '玩家 ' + (id + 1) : G.players[id].ctrl === 'cpu' ? (G.players[id].dummy ? '假人' : '电脑') : '你'; }
  function drillBar(D, S) {
    let h = '<span>' + D.name + ' · 第 <b>' + S.n + '</b> 次';
    for (const c of D.cats) h += ' · <i style="color:' + c[2] + ';font-style:normal">' + (c[3] || c[1]) + '</i> <b>' + (S.cats[c[0]] || 0) + '</b>';
    h += '</span>';
    const e = S.last[0];
    if (e) { const c = D.cats.find((x) => x[0] === e.cat) || D.cats[0]; h += '<div class="dr-last"><b style="color:' + c[2] + '">#' + e.n + ' ' + e.why + '</b> · ' + e.name + '<br><em>' + e.det + '</em></div>'; }
    return h;
  }
  function shotCard() {
    const L = G.lastShot, el = $('shotcard');
    const winInFlight = G.ball?.state === 'shot' && G.ball.shot?.winTry;
    if (!L || winInFlight || G.mode === 'demo' || opts.fb !== 'detail' || (G.mode !== 'train' && G.time - L.time > 3.6) || G.phase === 'over' || G.phase === 'ft') { el.classList.add('hidden'); cardId = -1; return; }
    // 离手后仍可能被盖，出手编号不变时也要更新结果。
    const key = L.blocked ? L.id + '-blocked' : L.id;
    if (key === cardId) return;
    cardId = key;
    if (L.dropped) {
      el.innerHTML = '<div class="sc-h"><span>' + who(L.who) + '</span></div><div class="sc-res">空中对抗脱手</div>';
      el.className = 'miss'; return;
    }
    const res = L.blocked ? '被盖帽' : L.made ? '命中' : '未进', pc = Math.round(L.prob * 100);
    let h = '<div class="sc-h" style="color:' + G.players[L.who].team.css + '"><span>' + who(L.who) + ' · ' + L.name + '</span><em>' + L.pts + ' 分</em></div><div class="sc-res">' + res + '</div>';
    if (L.e != null && !L.blocked) {
      const gw = Math.min(1, L.gw || 0.1);
      h += '<div class="sc-track"><i style="left:' + (50 - gw * 50) + '%;width:' + gw * 100 + '%"></i><u style="left:' + ((L.e + 1) * 50) + '%"></u></div><div class="sc-ends"><span>早</span><span>绿区</span><span>晚</span></div>';
      h += '<div class="sc-r"><span>时机</span><b class="' + (L.green ? 'good' : Math.abs(L.e) > 0.6 ? 'bad' : 'mid') + '">' + L.tl + '</b></div>';
    }
    const feedback = GM.contestFeedback(L.effectiveContest ?? L.contest);
    h += '<div class="sc-r"><span>干扰</span><b style="color:' + feedback.color + '">' + feedback.pct + '% · ' + feedback.label + '</b></div>';
    h += '<div class="sc-r"><span>距离</span><b>' + L.dist.toFixed(1) + ' 米</b></div>';
    h += '<div class="sc-r"><span>体力</span><b class="' + (L.stamLow ? 'bad' : 'good') + '">' + (L.stamLow ? '不足' : '正常') + '</b></div>';
    if (!L.blocked) h += '<div class="sc-r"><span>命中率</span><b class="' + (pc >= 60 ? 'good' : pc >= 35 ? 'mid' : 'bad') + '">' + pc + '%</b></div>';
    if (L.reason) h += '<div class="sc-why"><span>' + (L.made ? '结果：' : '原因：') + '</span>' + L.reason + '</div>';
    el.innerHTML = h; el.className = L.made ? 'made' : 'miss';
  }
  // V3.9r 徽章档位只用颜色区分（.bchip.tr1–tr4 = 铜 / 银 / 金 / 名人堂），名字不带档位文字。
  // 档位：x.tier → 名字后缀「·铜/银/金/名人堂」（去掉）→ 1V1 徽章按持有者能力算（同 game.js btier）→ 默认金
  const TRN = ['铜', '银', '金', '名人堂'];
  function bTier(x) {
    let n = String(x.name || ''), t = x.tier | 0; const m = n.match(/·(铜|银|金|名人堂)$/);
    if (m) { n = n.slice(0, m.index); if (!t) t = TRN.indexOf(m[1]) + 1; }
    if (!t) { const pl = G.players[x.pid], f = GM.BADGE_TIER && GM.BADGE_TIER[x.key], a = pl && pl.arch; if (f && a && pl.r && pl.r.badges && pl.r.badges.indexOf(x.key) >= 0) t = Math.max(1, Math.min(4, f(a) | 0)); }
    return { n: n, t: t >= 1 && t <= 4 ? t : 3 };
  }
  // V4.5 徽章统一显示：弹出芯片、信息卡徽章行、选人能力卡共用 bHex / bLv / bList
  // bLv(o, k)：o = 球员（1V1 / 5V5）或 ARCH 条目 → 0 没有 / 1 铜 / 2 银 / 3 金 / 4 名人堂（同 game.js btier、b5.js tiersOf、team5 csT）
  function bLv(o, k) {
    const a = (o && o.arch) || o, B = GM.BADGES[k], F = GM.BADGE_TIER || {}; if (!a || !B) return 0;
    if (k === 'cs') return o.csT != null ? o.csT | 0 : F.cs ? F.cs(a) | 0 : 0;
    if (B.five) return PH.B5 && PH.B5.tiersOf ? PH.B5.tiersOf(a)[k] | 0 : 0;
    const L = (o.r && o.r.badges) || a.badges || []; if (L.indexOf(k) < 0) return 0;
    return F[k] ? Math.max(1, Math.min(4, F[k](a) | 0)) : 3;
  }
  // bList(o, five)：[[key, 档位]]，常规徽章在前；five = 加上 团队徽章（接球投篮 + b5.js 的 11 个）
  function bList(o, five) {
    const a = (o && o.arch) || o, out = []; if (!a) return out;
    for (const k of (o.r && o.r.badges) || a.badges || []) { const t = bLv(o, k); if (t) out.push([k, t]); }
    if (five) for (const k of ['cs'].concat((PH.B5 && PH.B5.KEYS) || [])) { const t = bLv(o, k); if (t && !out.some(([id]) => id === k)) out.push([k, t]); }
    return out;
  }
  const bHex = (k, t) => '<i class="bhex tr' + (t || 3) + '">' + (IC.has(k) ? IC.svg(k) : String((GM.BADGES[k] || {}).name || k)[0]) + '</i>';
  // 徽章提示只读比赛时钟。保留同一徽章 2.5 秒的触发间隔。
  const bEls = new Map();
  const BADGE_LIFE = 2.4, BADGE_FADE = .3;
  const badgeActive = x => G.time >= x.t0 && G.time - x.t0 < BADGE_LIFE;
  function badgeFade(el, x) {
    const left = BADGE_LIFE - (G.time - x.t0);
    if (left < BADGE_FADE) el.style.opacity = String(left / BADGE_FADE);
    else if (el.style.opacity) el.style.opacity = '';
  }
  function bpops() {
    const L = (G.bpops || []).filter(badgeActive), live = new Set();
    let changed = false;
    for (const x of L) {
      const pl = G.players[x.pid], t3 = G.mode === 't3';
      const col = $('bcol' + (t3 ? pl?.tm : x.pid));
      if (!col) continue;
      const id = x.pid + x.key + x.t0.toFixed(3); live.add(id);
      let el = bEls.get(id);
      if (!el) {
        changed = true;
        el = document.createElement('div');
        const special = x.key === 'signature';
        const badge = special ? { t: 3, n: x.name } : bTier(x);
        el.className = 'bchip tr' + badge.t;
        const player = t3 ? '<em class="btab">' + pl.arch.name + '</em>' : '';
        const icon = special ? '<small>★ 专属</small>' : bHex(x.key, badge.t);
        if (special) el.dataset.testid = 'skill-cue';
        el.innerHTML = player + icon + '<span>' + (special ? escH(badge.n) : badge.n) + '</span>';
        col.appendChild(el); bEls.set(id, el);
      }
      badgeFade(el, x);
    }
    for (const [id, el] of bEls) if (!live.has(id)) { changed = true; el.remove(); bEls.delete(id); }
    return changed;
  }
  // 数据大字反馈：信息卡下方弹「图标 +N」，约 1.8 秒
  const SPK = { pts: '分', reb: '板', ast: '助', stl: '断', blk: '帽' }, sEls = new Map();
  function spops() {
    // 经理人模式只停画弹标，保留事件、统计以及旧节点清理。
    const events = G.mode === 't3' && PH.T3.T.manager ? [] : G.spops || [];
    const L = events.filter((x) => G.time - x.t0 < 1.8 && G.time >= x.t0), live = new Set();
    let changed = false;
    for (const x of L) {
      const pl = G.players[x.pid], me = G.players[localSlot], col = pl && $('scol' + (G.mode === 't3' ? +(!!me && pl.tm !== me.tm) : x.pid));
      if (!col || !SPK[x.k]) continue;
      const id = x.pid + x.k + x.t0.toFixed(3); live.add(id);
      let el = sEls.get(id);
      if (!el) {
        changed = true;
        el = document.createElement('div'); el.className = 'spop k-' + x.k; el.innerHTML = '<i>' + SPK[x.k] + '</i><b>+' + x.n + '</b>'; col.appendChild(el); sEls.set(id, el);
      }
      el.classList.toggle('out', G.time - x.t0 > 1.5);
    }
    for (const [id, el] of sEls) if (!live.has(id)) { changed = true; el.remove(); sEls.delete(id); }
    return changed;
  }
  // V3.9h 5V5 徽章弹出：按球员所属队放左右两列，芯片前带名字
  const bEls5 = new Map();
  function bpops5() {
    const T = PH.T5.T, L = (G.bpops || []).filter((x) => badgeActive(x) && G.players[x.pid]), live = new Set();
    let changed = false;
    for (const x of L) {
      const id = x.pid + x.key + x.t0.toFixed(3), pl = G.players[x.pid], t = pl.tm === 1 ? 1 : 0; live.add(id);
      let el = bEls5.get(id);
      if (!el) {
        changed = true;
        el = document.createElement('div'); el.className = 'bchip'; el.style.setProperty(t ? 'border-right-color' : 'border-left-color', T.tm && T.tm[t] ? T.tm[t].col.ui : ''); const b = bTier(x); el.className = 'bchip tr' + b.t; el.innerHTML = bHex(x.key, b.t) + '<span><small>' + ((pl.a || pl.arch).name) + '</small>' + b.n + '</span>'; $('bcol5' + t).appendChild(el); bEls5.set(id, el);
      }
      badgeFade(el, x);
    }
    for (const [id, el] of bEls5) if (!live.has(id)) { changed = true; el.remove(); bEls5.delete(id); }
    return changed;
  }
  function drawFloats() {
    // 浮字（互相避让，避开 LED 横幅）
    const placed = [], ly = R.ledY, sbE = $('scorebar');
    // 比分条在画布上的区域（逻辑坐标），浮字压到上面时挪到比分条下方
    let sb = null;
    if (sbE && sbE.offsetParent && screen === 'play') { const cv = stage.getBoundingClientRect(), r = sbE.getBoundingClientRect(); if (r.width) sb = { x0: (r.left - cv.left) / scale, x1: (r.right - cv.left) / scale, y1: (r.bottom - cv.top) / scale }; }
    for (let i = fpool.length - 1; i >= 0; i--) {
      const f = G.floats[i], d = fpool[i];
      // 局内不再用小字解释动作；保留投篮反馈和明确标记的关键事件。
      // 操作说明的演示仍显示动作标签，便于对照学习。
      if (!f || screen !== 'tips' && !f.shot && !f.prominent) { d.style.display = 'none'; continue; }
      const p = R.proj(f.x, f.y, f.z + f.t * 0.5), pw = (f.shot ? 44 : f.text.length * 7 + 6) / 2, ph = f.shot ? 26 : 13;
      let y = p.y;
      const inSb = (yy) => sb && p.x + pw > sb.x0 && p.x - pw < sb.x1 && yy - ph < sb.y1 + 1;
      if (inSb(y)) y = sb.y1 + 2 + ph;
      for (let g = 0; g < 4; g++) { const hit = placed.find((q) => Math.abs(q.x - p.x) < q.w + pw && y > q.y - q.h - 1 && y - ph < q.y + 1); if (!hit) break; y = hit.y - hit.h - 2; if (inSb(y)) y = hit.y + ph + 2; }
      if (ly > -50 && y > ly - 1 && y - ph < ly + 21) y = y - ph / 2 < ly + 10 ? ly - 1 : ly + 21 + ph;
      if (inSb(y)) y = sb.y1 + 2 + ph;
      placed.push({ x: p.x, y: y, w: pw, h: ph }); p.y = y;
      d.style.display = 'block';
      if (f.shot) { d.className = 'sfb'; d.style.display = 'flex'; d.innerHTML = '<b style="color:' + f.color + '">' + f.text + '</b><span style="color:' + f.subColor + '">' + f.sub + '</span>'; d.style.color = ''; }
      else { d.className = ''; d.textContent = f.text; d.style.color = f.color; }
      d.style.left = Math.max(40, Math.min(R.W - 40, p.x)) * scale + 'px'; d.style.top = Math.max(26, Math.min(R.H - 2, p.y)) * scale + 'px';
      d.style.opacity = f.t > 1 ? String(Math.max(0, 1 - (f.t - 1) / 0.3)) : '1';
    }
  }

  // 手机横屏时球员卡会移到比分牌下方。球员想法最后排版，给现有界面和投篮反馈让位。
  const thoughtObstacles = ['scorebar', 'pc0', 'pc1', 'notice', 'bcol0', 'bcol1', 'scol0', 'scol1'].map($).concat(fpool);
  function drawThoughts(courtTags) {
    const bounds = stage.getBoundingClientRect();
    for (const el of thoughtObstacles) {
      if (el.style.display === 'none') continue;
      const r = el.getBoundingClientRect();
      if (r.width && r.height) courtTags.push({
        x0: (r.left - bounds.left) / scale, x1: (r.right - bounds.left) / scale,
        y0: (r.top - bounds.top) / scale, y1: (r.bottom - bounds.top) / scale
      });
    }
    PH.managerThoughts.draw(G, PH.T3.T, courtTags);
  }
  // 同一组粒子反复使用。两轮爆点分别跟随出字和碎裂尾音，不影响比赛随机数。
  function winShards(layer) {
    if (FIG_REDUCED.matches || layer.querySelector('.win-shard')) return;
    const pieces = document.createDocumentFragment();
    for (let i = 0; i < 96; i++) {
      const angle = i * 2.39996, radius = .62 + (i * 37 % 71) / 100;
      const piece = document.createElement('div');
      piece.className = 'win-shard';
      const x = (Math.cos(angle) * radius * 1.48).toFixed(3);
      const y = (Math.sin(angle) * radius).toFixed(3);
      piece.style.cssText = `--dx:${x};--dy:${y};--lag:${i%2 ? 602 : 500}ms;--life:${740 + (i*79)%780}ms;--size:${2+i%5}px`;
      pieces.append(piece);
    }
    layer.append(pieces);
  }
  function hud(foulWipe, courtTags) {
    frameN++;
    stage.classList.toggle('replay', !!(G.replay?.view && screen === 'play'));
    if (frameN % 30 === 0) padScan();
    if (screen === 'tips') { drawFloats(); return; }
    if (screen !== 'play') { for (const d of fpool) d.style.display = 'none'; return; }
    const train = G.mode === 'train', t3 = G.mode === 't3', local = G.players[matchConfig ? localSlot : 0];
    if (frameN % 10 === 0 || t3 && opts.info === 'show' && (pcards.local !== local || pcards.opponent !== PH.T3.cardOpponent(local))) pcards();
    const badgesChanged = bpops();
    if (spops() || badgesChanged) fitBadgePops('pc', 'bcol', 'scol');
    if (G.score[0] !== lastS0) { lastS0 = G.score[0]; $('s0').textContent = lastS0; }
    if (G.score[1] !== lastS1) { lastS1 = G.score[1]; $('s1').textContent = lastS1; }
    const ft = G.phase === 'ft' ? G.ft : null;
    const c = t3 && ft ? '' : !ft && CFG.shotClock > 0 ? String(Math.max(0, Math.ceil(G.shotClock))) : '--';
    if (c !== lastClock) { lastClock = c; $('clock').textContent = c; $('clock').classList.toggle('low', !ft && CFG.shotClock > 0 && G.shotClock <= 5); }
    const timed = G.glen > 0 && !train;
    show('game-clock', timed);
    if (timed) {
      const gc = Math.max(0, Math.ceil(G.gclock || 0)), text = Math.floor(gc / 60) + ':' + String(gc % 60).padStart(2, '0'), el = $('game-clock');
      if (el.textContent !== text) el.textContent = text;
      el.classList.toggle('low', gc <= 10);
    }
    const clear3 = t3 && PH.T3.clearCueFor(G) === 'pending';
    const pc = t3 && !clear3 && local && G.poss && G.vopt.poss !== 'off' && G.phase === 'live' && !G.replay?.view ? possMark(G.poss, local.tm) : null;
    show('poss', !!pc);
    const notice = $('notice'), clearing = t3 ? clear3 : G.needClear && G.phase === 'live' && G.ball.state === 'held' && G.players[G.off].ctrl !== 'cpu';
    if (clearing) {
      const text = clear3 && managerMatch ? (G.off === 0 ? '我方' : '对方') + ' · 先出三分线' : '先把球带出三分线';
      if (notice.textContent !== text) notice.textContent = text;
    }
    show('notice', clearing);
    notice.classList.toggle('clear3', clear3);
    notice.classList.toggle('ping', G.time - (G.clearPing ?? -9) < 0.45);
    if (train && frameN % 12 === 0) {
      const S = TR.stats, DRs = GM.drillOf() && TR.dr && TR.dr.st, t = DRs ? drillBar(GM.drillOf(), DRs) : TR.role === 'def' ? '自由训练 · 练防守 · 电脑得分 <b>' + G.score[1] + '</b>' : '自由训练 · 出手 <b>' + S.n + '</b> 命中 <b>' + S.made + '</b> 命中率 <b>' + (S.n ? Math.round((S.made / S.n) * 100) + '%' : '—') + '</b>';
      if (t !== lastTB) { lastTB = t; $('trainbar').innerHTML = DRs ? t : '<span>' + t + '</span>'; $('trainbar').classList.toggle('drill', !!DRs); }
      if (panelOpen && trTab === 'stats') statsDyn();
    }
    if (isTouch) {
      const off = t3 ? local?.tm === G.off : matchConfig ? !!local?.hasBall : G.off === 0;
      const offBall = t3 && off && !local.hasBall, oop = offBall && G.ball.state === 'pass' && !!local.oopCue?.manual;
      const mine = !!ft && ft.id === local?.id, switchPlayer = t3 && PH.T3.T.control && !off;
      const key = [t3, off, offBall, oop, !!ft, mine, !!switchPlayer].join('|');
      if (key !== touchHudKey) {
        touchHudKey = key;
        $('tb1').textContent = oop ? '接空接' : mine ? '罚球' : offBall ? '篮板' : off ? '投篮' : '盖帽'; $('tb2').textContent = offBall ? '扑球' : off ? '终结' : '抢断'; $('tb3').textContent = offBall ? '卡位' : off ? '运球' : '姿态'; $('tbalt').textContent = '背打';
        $('tbpass').textContent = switchPlayer ? '切人' : '传球';
        show('tbalt', off && !offBall); show('tbscreen', offBall);
        for (const id of ['tbbounce', 'tblob']) show(id, t3 && off && !offBall);
        $('tballey').textContent = offBall ? '要空接' : '空接';
        show('tbshow', t3 && off && !offBall && !ft);
        show('tballey', t3 && off && !oop && !ft);
      }
    }
    drawFloats();
    if (managerMatch && G.vopt.thoughts && courtTags && !foulWipe && G.phase === 'live' && !G.intro && !PH.tapeView.open)
      drawThoughts(courtTags);
    const b = !foulWipe && G.banner, be = $('banner');
    if (b) { if (be.classList.contains('hidden') || be.firstElementChild.textContent !== b.text) { be.classList.remove('hidden'); be.style.animation = 'none'; void be.offsetWidth; be.style.animation = ''; } be.firstElementChild.textContent = b.text; be.firstElementChild.style.color = b.color; be.lastElementChild.textContent = /^入场/.test(b.sub || '') ? '' : b.sub; be.lastElementChild.style.display = !b.sub || /^入场/.test(b.sub) ? 'none' : ''; be.style.borderLeftColor = b.color; be.classList.toggle('top', !!b.top); }
    else be.classList.add('hidden');
    const hr = G.hero, he = $('hero');
    if (hr && G.time - hr.t0 < hr.T && G.time >= hr.t0) {
      if (he.classList.contains('hidden') || he.dataset.k !== String(hr.t0)) {
        he.dataset.k = String(hr.t0); he.classList.remove('hidden', 'out', 'win-cue');
        he.style.animation = 'none'; void he.offsetWidth; he.style.animation = '';
        he.querySelector('b').textContent = hr.text; he.querySelector('span').textContent = hr.sub; he.style.setProperty('--hc', hr.col);
        he.classList.toggle('lite', !!hr.lite); he.classList.toggle('win-cue', !!hr.winCue || hr.text === '绝杀');
        if (he.classList.contains('win-cue')) winShards(he.querySelector('.hero-sparks'));
      }
      he.classList.toggle('out', G.time - hr.t0 > hr.T - 0.4);
    } else if (!he.classList.contains('hidden')) he.classList.add('hidden');
    shotCard();
    if (G.phase === 'over' && !overShown && G.phaseT > 1.6) { overShown = true; showOver(); }
    if (G.phase !== 'over') overShown = false;
  }
  // 3V3 球权转换标记：和"先把球带出三分线"同一位置，丢球红色、得球蓝色；显示 → 球权提示 可关
  let possKey = '';
  function possMark(P, myTm) {
    const age = G.time - P.t;
    if (!(age >= 0 && age < 1.6)) return null;
    const el = $('poss'), key = P.t + '|' + P.tm;
    if (key !== possKey) {
      possKey = key;
      el.className = P.tm === myTm ? 'gain' : 'lost';
      el.textContent = '球权转换';
      el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    }
    el.classList.toggle('out', age > 1.3);
    return el;
  }
  // ---------- 结算面板（参考赛况台：Box / 9-Cat / 11-Cat，可叠加高阶数据与高亮） ----------
  const BX = { view: 'box', adv: false, heat: true, teamScope: 'game' };
  const pc = (m, a) => (a > 0 ? m / a : null), fp = (v) => (v == null ? '-' : (v * 100).toFixed(v >= 1 ? 0 : 1) + '%');
  function bxStat(i) { return statOf(G.stats[i], G.score[i]); }
  function statOf(x, pts) {
    const fta = x.fta || 0, ftm = x.ftm || 0, pf = x.pf || 0, poss = Math.max(1, x.fga + 0.44 * fta - x.oreb + x.tov);
    return Object.assign({}, x, { pts: pts, poss: poss, two: x.fg - x.tp, twoa: x.fga - x.tpa,
      fta, ftm, pf, ftp: pc(ftm, fta), fgp: pc(x.fg, x.fga), tpp: pc(x.tp, x.tpa), inp: pc(x.inm, x.ina), ts: pc(pts, 2 * (x.fga + 0.44 * fta)), efg: pc(x.fg + 0.5 * x.tp, x.fga), tpar: pc(x.tpa, x.fga), ppp: pts / poss,
      gms: pts + 0.4 * x.fg - 0.7 * x.fga - 0.4 * (fta - ftm) + 0.7 * x.oreb + 0.3 * x.dreb + x.stl + 0.7 * x.blk - 0.4 * pf - x.tov + 0.7 * (x.ast || 0) });
  }
  // 各队按合计的助攻和失误相除。零失误与一次失误区分开，双方都没数据时不比较。
  const assistRatio = p => p.tov > 0 ? (p.ast || 0) / p.tov : p.ast > 0 ? Infinity : null;
  function ratioText(p) {
    const value = assistRatio(p);
    return value == null ? '—' : value === Infinity ? '∞' : value.toFixed(1);
  }
  // 列：[标题, 取值, 显示, 说明, 选项]  选项 low = 越少越好；el = 精英阈值；bad = 拖后腿阈值；q = 样本门槛
  const C = {
    PTS: ['得分', (p) => p.pts, null, '得分', { el: (p) => p.pts >= 21 && p.fgp >= 0.55 }],
    FG: ['投篮', (p) => p.fgp, (p) => p.fg + '/' + p.fga, '投篮命中 / 出手', { el: (p) => p.fga >= 8 && p.fgp >= 0.65, bad: (p) => p.fga >= 6 && p.fgp < 0.35 ? (p.fgp < 0.25 ? 2 : 1) : 0 }],
    '3P': ['三分', (p) => p.tpp, (p) => p.tp + '/' + p.tpa, '三分命中 / 出手', { el: (p) => p.tpa >= 4 && p.tpp >= 0.5, bad: (p) => p.tpa >= 4 && p.tpp < 0.2 ? 1 : 0 }],
    FT: ['罚球', (p) => p.ftp, (p) => p.ftm + '/' + p.fta + (p.ftAbility == null ? '' : '<br><small>能力 ' + p.ftAbility + '</small>'), '罚球命中 / 出手；下方为罚球能力，不是命中率', {}],
    PF: ['犯规', (p) => p.pf, null, '个人犯规', { low: true }],
    IN: ['内线', (p) => p.inp, (p) => p.inm + '/' + p.ina, '上篮 / 扣篮 / 补篮 命中 / 出手', { el: (p) => p.ina >= 5 && p.inp >= 0.75 }],
    REB: ['篮板', (p) => p.reb, (p) => p.reb + '<small>' + p.oreb + '前</small>', '篮板（其中前场板）', { el: (p) => p.reb >= 10 }],
    AST: ['助攻', (p) => p.ast || 0, null, '助攻（直接促成队友进球的最后一传。默认接球后 3 秒内起手、最多运球 3 拍，含变向。低位短暂护球后直接得分也算，背身单打和补篮不算）', { el: (p) => p.ast >= 3 }],
    ASTTO: ['助失比', assistRatio, ratioText, '助攻 ÷ 失误。∞ 表示有助攻且零失误，— 表示两项均为零', { q: p => (p.ast || 0) + (p.tov || 0) >= 2 }],
    OOP: ['空接', (p) => p.alley || 0, (p) => p.alleyFga ? (p.alley || 0) + '/' + p.alleyFga : '—', '空接命中 / 出手', { neutral: true }],
    OOPP: ['送空接', (p) => p.alleyPass || 0, null, '发出空接传球的次数，包括被断和没接到', { neutral: true }],
    OOPC: ['接空接', (p) => p.alleyCatch || 0, (p) => p.alleyTarget ? (p.alleyCatch || 0) + '/' + p.alleyTarget : '—', '接稳 / 作为空接目标；接住落地也算接稳', { neutral: true }],
    OOPT: ['按准起跳', (p) => p.alleyTimed || 0, null, '角色模式在完美窗口起跳并接到空接', { neutral: true }],
    OOPD: ['空接扣篮', (p) => p.alleyDunk || 0, null, '空接扣篮命中', { neutral: true }],
    OOPL: ['空接上篮', (p) => p.alleyLay || 0, null, '空接上篮命中', { neutral: true }],
    OOPA: ['空接助攻', (p) => p.alleyAst || 0, null, '空接直接得分的助攻，已经计入普通助攻，不重复加分', { neutral: true }],
    STL: ['抢断', (p) => p.stl, null, '抢断', { el: (p) => p.stl >= 4 }],
    BLK: ['盖帽', (p) => p.blk, null, '盖帽', { el: (p) => p.blk >= 4 }],
    TO: ['失误', (p) => p.tov, null, '失误（被断、违例、进攻时间到）', { low: true, bad: (p) => p.tov >= 8 ? 2 : p.tov >= 5 ? 1 : 0 }],
    DNK: ['扣篮', (p) => p.dunk, null, '扣篮命中', { el: (p) => p.dunk >= 5 }],
    ANK: ['晃倒', (p) => p.ankle, null, '晃倒 / 晃晕对手', { el: (p) => p.ankle >= 3 }],
    PRF: ['完美', (p) => p.green, null, '完美出手（绿区）', { el: (p) => p.green >= 4 }],
    SK: ['必杀', (p) => p.sk || 0, null, '必杀技发动', {}],
    'FG%': ['FG%', (p) => p.fgp, (p) => fp(p.fgp), '投篮命中率', { el: (p) => p.fga >= 8 && p.fgp >= 0.65, bad: (p) => p.fga >= 6 && p.fgp < 0.35 ? (p.fgp < 0.25 ? 2 : 1) : 0 }],
    'FT%': ['FT%', (p) => p.ftp, (p) => fp(p.ftp), '罚球命中率', {}],
    '3P%': ['3P%', (p) => p.tpp, (p) => fp(p.tpp), '三分命中率', { el: (p) => p.tpa >= 4 && p.tpp >= 0.5, bad: (p) => p.tpa >= 4 && p.tpp < 0.2 ? 1 : 0 }],
    '3PM': ['3PM', (p) => p.tp, null, '三分命中数', { el: (p) => p.tp >= 5 }],
    OREB: ['OREB', (p) => p.oreb, null, '前场篮板', { el: (p) => p.oreb >= 4 }],
    'TS%': ['TS%', (p) => p.ts, (p) => fp(p.ts), '真实命中率 PTS / (2×(FGA + 0.44×FTA))', { el: (p) => p.fga >= 8 && p.ts >= 0.7, bad: (p) => p.fga >= 6 && p.ts < 0.42 ? 1 : 0 }],
    'eFG%': ['eFG%', (p) => p.efg, (p) => fp(p.efg), '有效命中率 (FGM + 0.5×3PM) / FGA', { el: (p) => p.fga >= 8 && p.efg >= 0.68 }],
    '3PAr': ['3PAr', (p) => p.tpar, (p) => fp(p.tpar), '三分出手占比 3PA / FGA', { neutral: true }],
    PPP: ['PPP', (p) => p.ppp, (p) => p.ppp.toFixed(2), '每回合得分 = 得分 / (FGA + 0.44×FTA − OREB + TO)', { el: (p) => p.poss >= 6 && p.ppp >= 1.4 }],
    'USG%': ['USG%', (p) => p.usg, (p) => fp(p.usg), '球权使用率 (FGA + TO) / 全队 (FGA + TO)', { neutral: true }],
    GmSc: ['GmSc', (p) => p.gms, (p) => p.gms.toFixed(1), 'Hollinger 单场综合表现分（含 0.7×助攻）', { el: (p) => p.gms >= 20 }],
  };
  // 结算行按参赛卡的完整键打开详情，排名、换人和同名的历史赛季都不影响定位。
  function boxPlayer(key, side, content) {
    const a = GM.ARCH[key];
    if (!a) return content;
    return '<button type="button" class="bx-player" data-nonav data-bx-player="' + escH(key) + '" data-side="' + side +
      '" aria-haspopup="dialog" aria-label="查看' + escH(a.full || a.name) + '的球员详情">' + content + '</button>';
  }
  PH.BXH = { C, renderCircuitTotals, managerRows, boxPlayer };
  // 11-Cat 与 Yahoo 联盟同序。球队命中率、助失比均由合计的原始数据计算。
  const CAT11 = ['FG%', 'FT%', '3PM', 'PTS', 'OREB', 'REB', 'AST', 'STL', 'BLK', 'TO', 'ASTTO'];
  const CAT11_LABELS = { 'FG%': '投篮%', 'FT%': '罚球%', '3PM': '三分命中', OREB: '前板' };
  const boxLabel = (k, c) => (BX.view === '11cat' && CAT11_LABELS[k]) || c[0];
  const soloAssist = k => G.mode !== 't3' && (k === 'AST' || k === 'ASTTO');
  function boxValue(k, p, c) {
    if (BX.view === '11cat') {
      // 单挑没有队友，助攻及助失比均不适用。
      if (soloAssist(k)) return '—';
      if (k === 'REB') return p.reb;
      if ((k === 'FG%' || k === 'FT%') && c[1](p) == null) return '—';
    }
    return c[2] ? c[2](p) : c[1](p);
  }
  const VIEWS = { box: ['PTS', 'FG', '3P', 'IN', 'REB', 'STL', 'BLK', 'TO', 'DNK', 'ANK', 'PRF', 'SK'], '9cat': ['FG%', '3P%', '3PM', 'PTS', 'REB', 'STL', 'BLK', 'TO', 'DNK'], '11cat': CAT11 };
  // 前板和总篮板放一起；再看助攻、投篮、防守与失误，专项靠后。
  const VIEWS3 = { box: ['PTS', 'REB', 'OREB', 'AST', 'ASTTO', 'FG', '3P', 'FT', 'STL', 'BLK', 'TO', 'PF', 'OOP'], '9cat': ['FG%', '3P%', '3PM', 'PTS', 'REB', 'AST', 'STL', 'BLK', 'TO'], '11cat': CAT11 };
  const ADVC = ['TS%', 'eFG%', '3PAr', 'PPP', 'GmSc'];
  function heatCls(k, P, i) {
    if (soloAssist(k)) return '';
    const c = C[k], o = c[4], v = c[1](P[i]), w = c[1](P[1 - i]);
    if (o.bad) { const b = o.bad(P[i]); if (b) return 'b' + b; }
    if (o.el && o.el(P[i])) return 'g3';
    if (o.neutral || v == null) return '';
    const better = w == null ? v > 0 : o.low ? v < w : v > w; if (!better) return '';
    const big = o.low ? (w - v >= 3) : (w != null && w > 0 ? v >= w * 1.8 && v - w >= (v < 1.5 ? 0.15 : 2) : v >= 2);
    return big ? 'g2' : 'g1';
  }
  function catWin(k, P) {
    if (soloAssist(k)) return -1;
    const c = C[k], a = c[1](P[0]), b = c[1](P[1]);
    if (a === b || (a == null && b == null)) return -1; // 包括两边均为 ∞
    if (a == null) return 1;
    if (b == null) return 0;
    if (Math.abs(a - b) < 1e-9) return -1;
    return (c[4].low ? a < b : a > b) ? 0 : 1;
  }
  // 3V3 结算：仿 NBA 赛况台 / MyLEGEND，两队各一段（头像 + 球员 + 合计），Box / 9-Cat / 11-Cat，可叠加高阶
  const ADV3 = ['OREB', 'GmSc', 'TS%', 'eFG%', '3PAr', 'USG%', 'PPP'];
  const OOP_ADV3 = ['OOPP', 'OOPC', 'OOPT', 'OOPD', 'OOPL', 'OOPA'];
  const COL3 = {
    FT: ['罚球', C.FT[1], (p) => p.ftm + '/' + p.fta, '罚球命中 / 出手'],
    REB: ['篮板', C.REB[1], null, '总篮板'],
    OREB: ['前板', C.OREB[1], null, '前场篮板，已计入总篮板', C.OREB[4]],
    GmSc: ['评分', ...C.GmSc.slice(1)],
  };
  const col3 = (k) => COL3[k] || C[k];
  const val3 = (k, p) => { const c = col3(k); return c[2] ? c[2](p) : c[1](p); };
  const head3 = (cols, cat = false) => '<thead><tr><th class="pcol" scope="col">球员</th>' +
    cols.map((k) => '<th scope="col" data-stat="' + k + '" title="' + col3(k)[3] + (BX.view === '9cat' && k === 'ASTTO' ? '。仅供参考，不计胜项' : '') + '">' + boxLabel(k, col3(k)) + '</th>').join('') +
    (cat ? '<th class="cw" scope="col">胜项</th>' : '') + '</tr></thead>';
  const boxCols3 = (fouls, alley) => VIEWS3.box.filter(k => k === 'OOP' ? alley : fouls || (k !== 'FT' && k !== 'PF'));
  const teamName3 = (t) => $('n' + t).textContent || (t ? '红队' : '蓝队');
  const SHOOT3 = { FG: ['fg', 'fga'], '3P': ['tp', 'tpa'], FT: ['ftm', 'fta'], OOP: ['alley', 'alleyFga'] };
  const TEAM_SHOT_MIN3 = { FG: 6, '3P': 4, FT: 4, OOP: 3 };
  // 出色 / 良好 / 偏差 / 很差；计数按 21 分制的场均折算，负号用于越少越好的项目。
  // 抢断、盖帽和篮板受机会数影响，只标亮突出的数据。
  const TEAM_GRADE3 = {
    PTS: [21, 17, 12, 8], REB: [12, 8], OREB: [5, 3], AST: [8, 5], STL: [7, 4], BLK: [4, 2],
    TO: [-1, -3, -6, -9], PF: [null, null, -4, -6],
    FG: [0.64, 0.52, 0.38, 0.28], '3P': [0.50, 0.37, 0.26, 0.16], FT: [0.90, 0.76, 0.59, 0.44], OOP: [0.80, 0.65, 0.45, 0.25],
  };
  const TEAM_GRADE_LABEL3 = { g3: '出色', g2: '良好', b1: '偏差', b2: '很差' };
  function teamValue3(k, stats) {
    if (k === 'ASTTO') return C.ASTTO[4].q(stats) ? assistRatio(stats) : null;
    const shot = SHOOT3[k];
    if (shot) return stats[shot[1]] >= TEAM_SHOT_MIN3[k] ? pc(stats[shot[0]] || 0, stats[shot[1]]) : null;
    return val3(k, stats) * (C[k][4].low ? -1 : 1);
  }
  function teamLeader3(k, teams) {
    const [a, b] = teams.map(t => teamValue3(k, t));
    return a == null || b == null || a === b || Math.abs(a - b) < 1e-9 ? -1 : a > b ? 0 : 1;
  }
  function teamGrade3(k, stats, games, target) {
    const v = teamValue3(k, stats);
    if (v == null || !TEAM_GRADE3[k]) return '';
    const rate = SHOOT3[k] ? v : v / games * (21 / (target || 21));
    const [gold, good, bad, poor] = TEAM_GRADE3[k];
    return gold != null && rate >= gold ? 'g3' : good != null && rate >= good ? 'g2' :
      poor != null && rate <= poor ? 'b2' : bad != null && rate <= bad ? 'b1' : '';
  }
  const teamHeading3 = (name, side, win = false) => '<th scope="col" class="b3-team-side" data-team="' + side +
    '" style="--tc:' + GM.TEAMS[side].css + '"><span class="b3-total-name"><i aria-hidden="true"></i><b>' + escH(name) + '</b>' +
    (win ? '<em>胜</em>' : '') + '</span></th>';
  function teamMetric3(k, leader = -1) {
    const [label, , , desc] = col3(k);
    const lead = leader < 0 ? '' : teamName3(leader) + '占优';
    const detail = [desc, TEAM_SHOT_MIN3[k] ? '至少 ' + TEAM_SHOT_MIN3[k] + ' 次出手才评定命中率' :
      C[k][4].low ? '越少越好' : '', lead].filter(Boolean).join(' · ');
    const mark = lead ? ' data-advantage="' + leader + '" aria-label="' + escH(label + '，' + lead) + '"' : '';
    return '<th scope="row" class="b3-team-metric" title="' + escH(detail) + '"' + mark + '>' + label + '</th>';
  }
  function teamCell3(k, stats, side, grade = '') {
    const shot = SHOOT3[k], a = shot && (stats[shot[1]] || 0);
    const pct = a ? fp(pc(stats[shot[0]] || 0, a)) : '';
    const detail = [pct && '命中率 ' + pct, grade && '表现：' + TEAM_GRADE_LABEL3[grade]].filter(Boolean).join(' · ');
    return '<td class="b3-team-val' + (grade ? ' ' + grade : '') + '" data-team="' + side + '"' + (detail ? ' title="' + detail + '"' : '') +
      '><span>' + (shot && !a ? '—' : val3(k, stats)) + '</span>' +
      (pct && k !== 'OOP' ? '<span class="b3-team-pct">' + pct + '</span>' : '') + '</td>';
  }
  function circuitTotalsLabel(run) {
    const { games } = run.teamTotals, played = PH.circuit.gamesPlayed(run);
    if (!played) return '本届累计';
    return '本届累计 · ' + run.stage + ' 胜 ' + (played - run.stage) + ' 负' +
      (games < played ? ' · 已统计 ' + games + ' / ' + played + ' 场' : '');
  }
  function renderCircuitTotals(table, run, heat = true) {
    const { games, stats } = run.teamTotals;
    table.dataset.b3View = 'totals';
    table.dataset.teamScope = 'run';
    const scope = '<caption>' + circuitTotalsLabel(run) + '</caption>';
    if (!games) {
      table.innerHTML = scope + '<tbody><tr><td class="b3-empty">' +
        (PH.circuit.gamesPlayed(run) ? '旧比赛没有保存球队数据' : '打完第一场后显示球队数据') + '</td></tr></tbody>';
      return;
    }
    const cols = boxCols3(true, stats.alleyFga);
    table.innerHTML = scope + '<thead><tr><th scope="col" class="b3-team-metric">数据项</th>' +
      teamHeading3(PH.circuit.team(run).name, 0) + '</tr></thead><tbody>' +
      cols.map(k => '<tr data-stat="' + k + '">' + teamMetric3(k) +
        teamCell3(k, stats, 0, heat ? teamGrade3(k, stats, games, PH.circuit.rules.target) : '') + '</tr>').join('') + '</tbody>';
  }
  const Q3 = { FG: (p) => p.fga >= 4, 'FG%': (p) => p.fga >= 4, 'TS%': (p) => p.fga >= 4, 'eFG%': (p) => p.fga >= 4, '3P': (p) => p.tpa >= 3, '3P%': (p) => p.tpa >= 3, IN: (p) => p.ina >= 3, PPP: (p) => p.poss >= 4 };
  function heat3(k, P, i) {
    const c = C[k], o = c[4], p = P[i], q = o.q || Q3[k] || (() => true);
    if (o.bad) { const b = o.bad(p); if (b) return 'b' + b; }
    if (o.el && o.el(p)) return 'g3';
    const v = c[1](p);
    if (o.neutral || o.low || v == null || v <= 0 || !q(p)) return '';
    const rest = P.filter((x, j) => j !== i && q(x)).map(c[1]).filter((w) => w != null);
    return rest.every((w) => v > w + 1e-9) ? 'g2' : rest.every((w) => v >= w - 1e-9) ? 'g1' : '';
  }
  function box3Data() {
    // 曾出场的替补单列一行，绝不把其数据算在当前占用该位置的人身上。
    const extras=managerMatch?.bench.rotation.extras() || [];
    const players=G.players.concat(extras.map(({arch},i)=>({id:G.players.length+i,tm:0,arch:GM.ARCH[arch],team:GM.TEAMS[0]})));
    const stats=G.stats.concat(extras.map(p=>p.stats));
    const use = (x) => x.fga + x.tov, sum = (L) => { const s = {}; for (const p of L) for (const k in stats[p.id]) if (typeof stats[p.id][k] === 'number') s[k] = (s[k] || 0) + stats[p.id][k]; return s; };
    const tm = [0, 1].map((t) => players.filter((p) => p.tm === t));
    const tot = tm.map((L) => { const r = sum(L); return statOf(r, r.pts || 0); });
    const P = players.map((p) => { const s = statOf(stats[p.id], stats[p.id].pts || 0), T = tot[p.tm]; s.usg = use(T) ? use(s) / use(T) : null; return s; });
    tot.forEach((t) => { t.usg = null; });
    const win = managerBox ? -1 : G.winner >= 0 ? G.winner : G.score[0] >= G.score[1] ? 0 : 1;
    const mvp = win < 0 ? null : tm[win].reduce((b, p) => (!b || P[p.id].gms > P[b.id].gms ? p : b), null);
    return { tm, tot, P, win, mvp, players, stats };
  }
  // 临场指挥只展示我方，比较样本仍包含双方全部出过场的人，和结算表相同。
  function managerRows() {
    const { tm, P, stats } = box3Data();
    const keys = [...boxCols3(G.fouls, stats.some(s => s.alleyPass || s.alleyFga)), 'GmSc'];
    const columns = keys.map(key => ({ key, name:col3(key)[0], hint:col3(key)[3] }));
    const rows = new Map(tm[0].map(p => [p.arch.key, keys.map(k => ({
      value:val3(k, P[p.id]), heat:BX.heat ? heat3(k, P, p.id) : ''
    }))]));
    return { columns, rows, heat:BX.heat };
  }
  function renderTeamOverview() {
    const table = $('over-stats'), { tot, win } = box3Data(), cols = boxCols3(G.fouls, tot.some(t => t.alleyFga));
    const teams = tot.map((t, i) => ({ ...t, pts: G.score[i] }));
    table.dataset.b3View = 'totals';
    table.dataset.teamScope = 'game';
    table.innerHTML = '<thead><tr>' + teamHeading3(teamName3(0), 0, win === 0) +
      '<th scope="col" class="b3-team-metric">本场对比</th>' + teamHeading3(teamName3(1), 1, win === 1) + '</tr></thead><tbody>' +
      cols.map(k => {
        const cell = (t) => teamCell3(k, teams[t], t, BX.heat && !managerBox ? teamGrade3(k, teams[t], 1, G.target) : '');
        return '<tr data-stat="' + k + '">' + cell(0) + teamMetric3(k, BX.heat ? teamLeader3(k, teams) : -1) + cell(1) + '</tr>';
      }).join('') +
      '</tbody>';
  }
  function renderBox3() {
    const view = VIEWS3[BX.view] ? BX.view : 'box', cat = view !== 'box';
    const D = box3Data(), alley = !cat && D.stats.some(s => s.alleyPass || s.alleyFga);
    const base = cat ? VIEWS3[view] : boxCols3(G.fouls, alley);
    // 仅 9-Cat 额外附带助失比。11-Cat 已将其列入胜项。
    const cols = [...base];
    if (view === '9cat') cols.splice(cols.indexOf('AST') + 1, 0, 'ASTTO');
    if (BX.adv) cols.push(...ADV3.filter(k => !cols.includes(k)), ...(alley ? OOP_ADV3 : []));
    const P = D.P, n = cols.length + 1 + (cat ? 1 : 0);
    const winners = cat ? new Map(base.map(k => [k, catWin(k, D.tot)])) : null;
    const face = (p, cls) => '<canvas class="' + cls + '" width="32" height="32" data-pid="' + p.id + '"></canvas>';
    let h = head3(cols, cat);
    for (const t of [0, 1]) {
      const L = D.tm[t].slice().sort((a, b) => P[b.id].pts - P[a.id].pts || P[b.id].gms - P[a.id].gms);
      const team = teamName3(t);
      h += '<tbody class="b3t" data-testid="b3-team-' + t + '" style="--tc:' + GM.TEAMS[t].css + '"><tr class="b3h"><th class="pcol" colspan="' + n + '"><span class="b3-team"><i></i>' + escH(team) + ' <b>' + G.score[t] + '</b>' + (D.win === t ? '<em>胜</em>' : '') + '</span></th></tr>';
      for (const p of L) {
        const role = BX.adv ? '<small>' + escH(p.arch.pos || '') + (p.arch.ovr ? ' · ' + p.arch.ovr : '') + '</small>' : '';
        const player = '<span class="b3p">' + face(p, 'b3f') + '<span><b>' + escH(p.arch.name) + (p === D.mvp ? '<em data-testid="b3-mvp" aria-label="全场最佳">MVP</em>' : '') + '</b>' + role + '</span></span>';
        h += '<tr class="b3r' + (p.id === localSlot && !PH.T3?.T?.manager ? ' me' : '') + '" data-testid="b3-row-' + p.id + '"><td class="pcol">' + (managerBox ? player : boxPlayer(p.arch.key, t, player)) + '</td>' +
          cols.map((k) => '<td data-stat="' + k + '" class="' + (BX.heat ? heat3(k, P, p.id) : '') + '">' + boxValue(k, P[p.id], col3(k)) + '</td>').join('') + (cat ? '<td class="cw"></td>' : '') + '</tr>';
      }
      const T = D.tot[t];
      h += '<tr class="b3s"><td class="pcol">合计</td>' + cols.map(k => '<td data-stat="' + k + '" class="' + (winners?.get(k) === t ? 'cwin' : '') + '">' + (k === 'USG%' || k === 'GmSc' ? '' : boxValue(k, T, col3(k))) + '</td>').join('');
      if (cat) { const cw = [...winners.values()], w = cw.filter((x) => x === t).length, e = cw.filter((x) => x === -1).length; h += '<td class="cw"><b>' + w + '</b><small>-' + (cw.length - w - e) + (e ? '-' + e : '') + '</small></td>'; }
      h += '</tr></tbody>';
    }
    $('over-stats').innerHTML = h;
    $('over-stats').dataset.b3View = view;
    $('bx-note').textContent = '';
    document.querySelectorAll('#over canvas.b3f').forEach((cv) => { const p = D.players[+cv.getAttribute('data-pid')]; if (p) portrait(cv, p.arch, p.team, p.col ? p : null); });
  }
  function renderBoxBar(hasRun = false) {
    const bar = $('bx-bar');
    bar.dataset.view = BX.view;
    const pressed = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };
    bar.querySelectorAll('[data-bv]').forEach(b => pressed(b, b.dataset.bv === BX.view));
    bar.querySelectorAll('[data-bo]').forEach(b => pressed(b, !!BX[b.dataset.bo]));
    bar.querySelector('[data-bx-team-scope]')?.classList.toggle('hidden', !hasRun);
    bar.querySelectorAll('[data-br]').forEach(b => pressed(b, b.dataset.br === BX.teamScope));
  }
  function renderBox() {
    $('over').classList.toggle('gm-scoreboard',!!managerMatch);
    show('gm-stars',!!managerMatch);
    if (G.mode === 't3') {
      if (managerMatch) PH.managerStats.render($('gm-stars'),box3Data(),{
        live:!!managerBox,teamNames:[teamName3(0),teamName3(1)],heat:BX.heat
      });
      let hasRun = false;
      if (BX.view === 'totals') {
        const run = circuitMatch?.result && !circuitMatch.result.conflict ? PH.circuit.get() : null;
        hasRun = !!run?.teamTotals.games;
        if (BX.teamScope === 'run' && hasRun) renderCircuitTotals($('over-stats'), run, BX.heat);
        else renderTeamOverview();
        $('bx-note').textContent = '';
      } else renderBox3();
      renderBoxBar(hasRun);
      return;
    }
    const P = G.players.map((pl, i) => Object.assign(bxStat(i), { ftAbility: A99(pl.r.ft) })), cols = VIEWS[BX.view].concat(BX.adv ? ADVC : []), cat = BX.view !== 'box';
    if (!cat && G.fouls) cols.splice(3, 0, 'FT', 'PF');
    const nm = [0, 1].map((i) => G.players[i].arch.name), cw = cat ? VIEWS[BX.view].map((k) => catWin(k, P)) : null;
    let h = '<thead><tr><th class="pcol">球员</th>' + cols.map((k) => '<th data-stat="' + k + '" title="' + C[k][3] + '">' + boxLabel(k, C[k]) + '</th>').join('') + (cat ? '<th class="cw">胜项</th>' : '') + '</tr></thead><tbody>';
    for (const i of [0, 1]) {
      const p = P[i];
      h += '<tr class="' + (i === G.winner ? 'win' : '') + '"><td class="pcol ' + (i ? 'r' : 'b') + '">' + boxPlayer(G.players[i].arch.key, i, escH(nm[i])) + '</td>';
      cols.forEach((k, j) => { const c = C[k], v = boxValue(k, p, c), hc = BX.heat ? heatCls(k, P, i) : '', won = cat && j < cw.length && cw[j] === i; h += '<td class="' + hc + (won ? ' cwin' : '') + '">' + v + '</td>'; });
      if (cat) { const n = cw.filter((x) => x === i).length, t = cw.filter((x) => x === -1).length; h += '<td class="cw"><b>' + n + '</b><small>-' + (cw.length - n - t) + (t ? '-' + t : '') + '</small></td>'; }
      h += '</tr>';
    }
    const table = $('over-stats');
    delete table.dataset.b3View;
    table.innerHTML = h + '</tbody>';
    const L = P.map((p, i) => p.lead), R = P.map((p) => p.run);
    const ld = L[0] === L[1] ? '最大领先 ' + L[0] : '最大领先 ' + nm[L[0] > L[1] ? 0 : 1] + ' ' + Math.max(L[0], L[1]);
    const rn = '最长连得 ' + nm[R[0] >= R[1] ? 0 : 1] + ' ' + Math.max(R[0], R[1]) + '-0';
    $('bx-note').textContent = ld + ' · ' + rn + (G.sd ? ' · 加时决胜' : '');
    renderBoxBar();
  }
  $('bx-bar').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.classList.contains('hidden')) return;
    const { bv, bo, br } = b.dataset;
    if (bv) BX.view = bv;
    if (bo) BX[bo] = !BX[bo];
    if (br) BX.teamScope = br;
    PH.audio.play('ui'); renderBox();
    if (bv || br) $('over-stats').parentElement.scrollLeft = 0;
  });
  function showOver() {
    $('netdiag-over')?.classList.toggle('hidden', !room.active);
    if (room.active) {
      PH.netDiag?.over();
      if (paused) { if (camOpen) toggleCam(false); setPause(false); }
    }
    const w = G.winner, t3 = G.mode === 't3', two = G.mode === '2p';
    $('over').classList.toggle('t3', t3); $('over').classList.remove('circuit-result');
    $('over-title').textContent = t3 ? (w ? '红队获胜' : '蓝队获胜') : two && !matchConfig ? '玩家 ' + (w + 1) + ' 获胜' : w === (matchConfig ? localSlot : 0) ? '你赢了' : matchConfig ? '对手获胜' : '电脑获胜';
    $('over-title').style.color = w === 0 ? 'var(--blue)' : 'var(--red)';
    $('over-score').innerHTML = '<span class="b">' + G.score[0] + '</span> : <span class="r">' + G.score[1] + '</span>';
    show('over-king', false); show('btn-kreroll', false); $('btn-again').textContent = '再来一局';
    if (opts.mode === 'king' && KR && !matchConfig && kingOver()) return;
    if (circuitMatch) circuitOver();
    if (managerMatch) managerOver();
    show('bx-totals', t3);
    BX.view = 'box'; BX.teamScope = 'game'; renderBox();
    $('over-stats').parentElement.scrollLeft = 0;
    clearPf(); show('over', true); show('touch', false);
    if (managerMatch?.result?.champion) PH.managerView.celebrate(true);
  }

  // ---------- 5V5 球队模式 ----------
  const T5 = PH.T5;
  const tnm = (ab) => (PH.history.historic(ab) ? ab.slice(2,4)+' ' : '') + PH.RX.teams[ab].name;
  function teamBtn(id, ab, side) {
    const el = $(id), N = PH.RX.teams[ab], five = T5.lineup(ab).start.map((k) => GM.ARCH[k]);
    const ovr = Math.round(five.reduce((s, a) => s + a.ovr, 0) / five.length);
    const rows = five.map((a) => attrGroups(a, a));
    const ratings = AGRP.map((_, gi) => Math.round(rows.reduce((s, g) => s + g[gi][2], 0) / rows.length));
    const slots = ['PG', 'SG', 'SF', 'PF', 'C'];
    el.style.setProperty('--ma-kit', N.jersey);
    el.setAttribute('aria-label', (side ? '客队' : '主队') + ' ' + N.city + N.name + '，首发：' + five.map((a) => a.name).join('、') + '。更换球队');
    el.innerHTML = '<span class="ma-team-side">' + (side ? 'AWAY / 客队' : 'HOME / 主队') + '</span>' +
      '<span class="ma-identity">' + PH.history.emblem(ab) + '<span><small>' + N.city + ' / ' + (N.year ? PH.history.season(N.year) : ab) + '</small><strong>' + N.name + '</strong></span></span>' +
      '<span class="ma-roster-head"><span>首发五人</span><small>总评 ' + ovr + '</small></span>' +
      '<span class="ma-five">' + five.map((a, i) => '<span title="' + a.full + '"><i>' + slots[i] + '</i><b>' + a.full + '</b><em class="' + vcl(a.ovr) + '">' + a.ovr + '</em></span>').join('') + '</span>' +
      '<span class="ma-swap">更换球队 <i aria-hidden="true">→</i></span>';
    return ratings;
  }
  function refresh5() {
    const h = teamBtn('team0', opts.home, 0), a = teamBtn('team1', opts.away, 1);
    $('ma-comparison').innerHTML = '<h3><small>SCOUTING</small>首发对比<span class="ma-legend"><i>' + tnm(opts.home) + '</i> / <i>' + tnm(opts.away) + '</i></span></h3><div class="ma-meters">' + AGRP.map((g, i) => '<div class="ma-meter"><span>' + g[1] + '</span><div><b>' + h[i] + '</b><i aria-hidden="true"><s style="width:' + (100 * h[i] / (h[i] + a[i])).toFixed(1) + '%"></s></i><b>' + a[i] + '</b></div></div>').join('') + '</div>';
    $('btn-start').textContent = '开始比赛';
    $('menu-foot').textContent = '规则：全场 5 对 5，四节，每节 ' + Math.round(opts.qlen / 60) + ' 分钟，24 秒进攻，不吹犯规；平局打加时。';
    $('arch-desc').textContent = PH.RX.teams[opts.home].city + PH.RX.teams[opts.home].name + ' 对阵 ' + PH.RX.teams[opts.away].city + PH.RX.teams[opts.away].name + '。首发按位置和总评自动排好，体力不足会自动换人。';
  }
  for (const i of [0, 1]) $('team' + i).addEventListener('click', () => PH.matchSelect.target(i, true));
  let over5Shown = false, h5 = {};
  function start5() {
    R.setScene(null);
    T5.start({ home: opts.home, away: opts.away, qlen: opts.qlen, diff: opts.diff, human: opts.side, travel: opts.travel === 'on' });
    replaySaveReset();
    screen = 'play5'; paused = false; over5Shown = false; h5 = {}; fdReset(); PH.input.clearSys(); clearPf();
    show('menu', false); show('picker', false); show('pause', false); show('over', false); show('over5', false); show('help', false);
    show('hud', false); show('hud5', true); show('touch', isTouch && opts.side >= 0); show('shotcard', false); show('train', false); show('banner', false); show('campanel', false); stage.classList.remove('panel');
    show('tbscreen', false); show('tbbounce', false); show('tblob', false); show('tballey', false); show('tbshow', false);
    show('btn-cam', true); show('btn-disp', true); show('btn-box5', true); show('box5', false); PH.box5.reset(); b5Pause = false;
    $('btn-restart').textContent = '重新开始'; $('btn-resume').textContent = '继续比赛';
    for (let i = 0; i < 2; i++) { const tm = T5.T.tm[i]; $('h5n' + i).textContent = tm.name; $('h5t' + i).style.setProperty('--tc', tm.col.ui); $('h5t' + i).classList.toggle('me', opts.side === i); }
  }
  const mmss = (s) => { s = Math.max(0, s); if (s < 60) return s.toFixed(1); const m = Math.floor(Math.ceil(s) / 60), r = Math.ceil(s) % 60; return m + ':' + String(r).padStart(2, '0'); };
  function set5(id, v) { if (h5[id] !== v) { h5[id] = v; $(id).textContent = v; } }
  let frameN5 = 0;
  // 比分条和左右信息卡不重叠：依次尝试 正常 → 紧凑（队名缩窄）→ 极简（只留比分和时间）
  function sbFit() {
    const hd = $('hud5'), sb = $('sb5'), a = $('pc50'), b = $('pc51'), u = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) || 2;
    hd.style.removeProperty('--pc5-width');
    const vis = (e) => { if (e.classList.contains('hidden')) return null; const r = e.getBoundingClientRect(); return r.width > 0 ? r : null; }, ra = vis(a), rb = vis(b);
    const cardWidth = Math.max(ra ? ra.width : 0, rb ? rb.width : 0);
    if (cardWidth) hd.style.setProperty('--pc5-width', cardWidth + 'px');
    fitBadgePops('pc5', 'bcol5');
    let lv = 0;
    for (; lv < 2; lv++) {
      hd.classList.toggle('sbt1', lv === 1); hd.classList.toggle('sbt2', lv === 2);
      const r = sb.getBoundingClientRect();
      if ((!ra || r.bottom <= ra.top || r.left >= ra.left + cardWidth + u * 3) && (!rb || r.bottom <= rb.top || r.right <= rb.right - cardWidth - u * 3)) break;
    }
    hd.classList.toggle('sbt1', lv === 1); hd.classList.toggle('sbt2', lv === 2);
    // 换人提示放在比分条正下方
    const st = $('subtoast'), top = Math.round(sb.getBoundingClientRect().bottom - hd.getBoundingClientRect().top + u * 2) + 'px'; if (st._top !== top) { st._top = top; st.style.top = top; }
  }
  function hud5() {
    const T = T5.T; if (!T.tm) return;
    // 比分条在顶部正中；2K 镜头跳球特写时隐藏、转到 2K 机位时淡入
    const k2 = T.cam.preset === '2k', K = PH.render5.k2, hd = $('hud5');
    hd.classList.toggle('k2', k2); hd.classList.toggle('tiphide', k2 && !!K && K.tip && K.tipE < 0.5);
    // 画布上被 DOM 盖住的区域（比分条、信息卡），换算成画布逻辑坐标给镜头取景和球员标签避让
    { const cv = $('game').getBoundingClientRect(), sx = R.W / (cv.width || 1), sy = R.H / (cv.height || 1), av = [];
      const rc = (el) => { if (!el || el.classList.contains('hidden')) return null; const r = el.getBoundingClientRect(); return r.width ? { x0: (r.left - cv.left) * sx, x1: (r.right - cv.left) * sx, y0: (r.top - cv.top) * sy, y1: (r.bottom - cv.top) * sy } : null; };
      // V4.3 比分条移到顶部正中（两张信息卡之间），不再挡底部球员；作为顶部遮挡区交给镜头和标签避让
      if (frameN5++ % 10 === 0) { pcards5(); sbFit(); }
      PH.render5.sbRect = null; const sb = rc($('sb5')); PH.render5.sbTop = sb && !hd.classList.contains('tiphide') ? sb : null; if (PH.render5.sbTop) av.push(sb);   // sbTop：镜头顶部安全区（画布坐标）
      for (const id of ['pc50', 'pc51', 'feed5']) { const r = rc($(id)); if (r) av.push(r); }
      PH.render5.avoid = av; }
    set5('h5s0', String(T.tm[0].score)); set5('h5s1', String(T.tm[1].score));
    set5('h5q', T.q <= 4 ? '第' + T.q + '节' : '加时' + (T.q > 5 ? T.q - 4 : ''));
    set5('h5c', mmss(T.gclock));
    set5('h5sc', T.phase === 'live' && T.sclock <= T.gclock ? String(Math.max(0, Math.ceil(T.sclock))) : T.phase === 'inb' ? '24' : '--');
    $('h5sc').classList.toggle('low', T.phase === 'live' && T.sclock < 5 && T.sclock <= T.gclock);
    for (let i = 0; i < 2; i++) $('h5t' + i).classList.toggle('ball', T.off === i && T.phase !== 'over');
    PH.box5.toast(T.time);
    if (bpops5()) fitBadgePops('pc5', 'bcol5');
    fdRender();
    if (isTouch && T.hum >= 0) { const off = T.off === T.hum; set5('tb1', off ? '投篮' : '抢断'); set5('tb2', off ? '传球' : '切人'); set5('tb3', off ? '背打' : '防守'); set5('tbalt', '犹豫步'); show('tbalt', !!(off && T.ctl && T.ctl.hasBall)); }
    if (T.phase === 'over' && !over5Shown && T.phaseT > 2) { over5Shown = true; showOver5(); }
  }
  function showOver5() {
    const T = T5.T, w = T.winner, t0 = T.tm[0], t1 = T.tm[1];
    $('o5-title').textContent = T.hum < 0 ? (w === 0 ? t0 : t1).name + ' 获胜' : w === T.hum ? '你赢了' : '你输了';
    $('o5-score').innerHTML = '<span style="color:' + t0.col.ui + '">' + t0.name + ' ' + t0.score + '</span> : <span style="color:' + t1.col.ui + '">' + t1.score + ' ' + t1.name + '</span>';
    const q = (tm) => tm.qs.join(' · ') + (T.q > 4 ? ' · 加时 ' + (tm.score - tm.qs.reduce((a, b) => a + b, 0)) : '');
    $('o5-qs').textContent = t0.name + ' ' + q(t0) + '　｜　' + t1.name + ' ' + q(t1);
    PH.box5.S.otab = T.hum === 1 ? 'box1' : 'box0'; PH.box5.renderOver($('o5-box'), $('o5-tabs'));
    clearPf(); show('over5', true); show('touch', false);
  }
  for (const table of [$('over-stats'), $('o5-box')]) {
    table.addEventListener('click', e => {
      const button = e.target.closest('tr')?.querySelector('[data-bx-player]');
      if (!button || PD.root()) return;
      const keys = table === $('o5-box') ? T5.T.tm.flatMap(tm => tm.ros.map(r => r.key)) :
        [...table.querySelectorAll('[data-bx-player]')].map(b => b.dataset.bxPlayer);
      PD.show(GM.ARCH[button.dataset.bxPlayer], Number(button.dataset.side), '赛后数据', button, '返回赛后数据', { keys });
    });
    // 保留按钮的原生激活行为，避免回车同时触发再来一局。
    table.addEventListener('keydown', e => {
      if (e.target.matches('[data-bx-player]') && (e.key === 'Enter' || e.key === ' ')) e.stopPropagation();
    });
  }
  $('o5-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-o5]'); if (!b) return; const id = b.getAttribute('data-o5'), f = b.classList.contains('pf'); PH.box5.overTab(id, $('o5-box'), $('o5-tabs')); PH.audio.play('ui'); const nb = $('o5-tabs').querySelector('[data-o5="' + id + '"]'); if (nb && f) nb.classList.add('pf'); });
  // V3.9h 5V5 数据面板：比赛中打开即暂停；从暂停菜单打开的，关闭后回到暂停菜单
  let b5Pause = false, d13 = false;
  function open5(tab, fromPause) { if (screen !== 'play5' || PH.T5.T.phase === 'over') return; if (!PH.box5.open(tab)) return; b5Pause = !!fromPause; paused = true; resetPassHold(); show('pause', false); show('help', false); clearPf(); }
  function close5() { PH.box5.close(); if (b5Pause) { b5Pause = false; setView('main'); show('pause', true); } else paused = false; }
  PH.box5.onClose = close5;
  $('btn-box5').addEventListener('click', () => open5(null, true));
  $('o5-again').addEventListener('click', () => startMatch(true));
  $('o5-menu').addEventListener('click', toMenu);
  $('btn-pause5').addEventListener('click', () => setPause(true));

  // ---------- 手柄菜单导航 ----------
  const NAV_SEL = 'button, a[href], select, input:not([type=hidden]), summary, [data-tip][tabindex="0"], [data-nav-scroll-x]';
  const navList = (root) => Array.prototype.filter.call(root.querySelectorAll(NAV_SEL), (b) => b.offsetParent !== null && !b.disabled && !b.hasAttribute('data-nonav') && !b.closest('[inert]'));
  const navPri = (root) => root.id === 'cc-draft-dialog' ? root.querySelector('[data-cc-main]') :
    root.id === 'menu' && root.dataset.view === 'manager' ? root.querySelector('[data-gm-main]') :
    root.id === 'menu' && root.dataset.view === 'circuit' ? root.querySelector('#circuit-board [data-cc-main]') :
    root.id === 'pause' && setV === 'main' ? navList(root)[0] :
    Array.prototype.find.call(root.querySelectorAll('button.primary'), (b) => b.offsetParent !== null);
  const trainPanelOn = () => screen === 'play' && G.mode === 'train' && panelOpen && !paused && !G.replay && !$('train').classList.contains('hidden');
  // 当前能用手柄操作的界面（从上到下优先）：调参台 / 镜头面板 / 说明 / 选队 / 选人 / 设置 / 结算 / 主菜单 / 训练面板
  function navRoot() {
    const detail = PD.root(); if (detail) return detail;
    if ($('gm-scout')?.open) return $('gm-scout');
    if (!$('replay-name').classList.contains('hidden')) return $('replay-name');
    if (TUI && TUI.isOpen()) return $('tune');
    if (camOpen && !$('campanel').classList.contains('hidden')) return $('campanel');
    if (!$('gm-break').classList.contains('hidden')) return $('gm-break');
    if ($('cc-draft-dialog')?.open) return $('cc-draft-dialog');
    for (const id of ['help', 'picker', 'pause', 'over5', 'over', 'king', 'menu']) if (!$(id).classList.contains('hidden')) return $(id);
    return trainPanelOn() ? $('train') : null;
  }
  const NAV_SCROLL = { 'pd-dialog': '#pd-page', 'pc-compare': '#pc-scroll', picker: '#pk-detail', help: '#help-body', tune: '#tn-body', train: '#tr-body', over5: '#o5-box', over: '', king: '', pause: '', menu: '' };
  const NAV_TABS = { help: '#help-tabs', tune: '#tn-cats', train: '#tr-tabs', over5: '#o5-tabs' };
  function scrollBox(root, dy) {
    const isScrollBox = (e) => e && e.getClientRects().length && /auto|scroll/.test(getComputedStyle(e).overflowY);
    const canScroll = (e) => isScrollBox(e) && (dy > 0 ? e.scrollTop + e.clientHeight < e.scrollHeight - 1 : e.scrollTop > 1);
    const sel = NAV_SCROLL[root.id], target = sel && root.querySelector(sel);
    // Explicit detail panes own the gesture even at their scroll boundaries.
    if (isScrollBox(target) && target.scrollHeight > target.clientHeight) return target;
    const focused = root.querySelector('.pf');
    if (root.id === 'menu' && focused) for (const e of focused.querySelectorAll('*')) if (canScroll(e)) return e;
    for (let e = focused; e && e !== root; e = e.parentElement) if (canScroll(e)) return e;
    if (canScroll(root)) return root;
    if (root.id === 'menu') return null;
    for (const e of root.querySelectorAll('*')) if (canScroll(e)) return e;
    return null;
  }
  let adj = { el: null, n: 0, t: 0, timer: 0 };
  // 滑条 / 下拉：左右调整；长按越调越快；松手后才触发 change（避免每一格都播声音 / 重建面板）
  function navAdjust(el, dir) {
    const now = performance.now(); adj.n = adj.el === el && now - adj.t < 220 ? adj.n + 1 : 0; adj.el = el; adj.t = now;
    if (el.tagName === 'SELECT') {
      const n = el.options.length; let i = el.selectedIndex; for (let k = 0; k < n; k++) { i = (i + dir + n) % n; if (!el.options[i].disabled) break; }
      if (i !== el.selectedIndex) { el.selectedIndex = i; el.dispatchEvent(new Event('change', { bubbles: true })); PH.audio.play('ui'); }
      return;
    }
    const st = +el.step || 1, mn = +el.min, mx = +el.max, dec = (String(el.step || '1').split('.')[1] || '').length, mult = adj.n < 6 ? 1 : adj.n < 16 ? 4 : 12;
    let v = +el.value + dir * st * mult; v = Math.min(mx, Math.max(mn, +(Math.round(v / st) * st).toFixed(dec)));
    if (v === +el.value) return;
    el.value = v; el.dispatchEvent(new Event('input', { bubbles: true }));
    clearTimeout(adj.timer); adj.timer = setTimeout(() => el.dispatchEvent(new Event('change', { bubbles: true })), 260);
  }
  const managerTable = root => managerMatch && root.id === 'over' ? $('over-stats').parentElement : null;
  function navSet(root, el, s = 0) {
    clearPf(CUR[s]); el.classList.add(CUR[s]); el.scrollIntoView({ block: 'nearest' });
    // 经理人用真实焦点触发预览，避免旧按钮的 :focus-visible 和新光标同时亮起。
    const manager = root.id === 'menu' && ['solo','manager'].includes(root.dataset.view) || root.id === 'gm-break' ||
      managerMatch && (root.id === 'pause' || root.id === 'over');
    if (el === managerTable(root) && !el.hasAttribute('tabindex')) {
      el.tabIndex = -1;
      el.addEventListener('blur', () => el.removeAttribute('tabindex'), { once: true });
    }
    const classic = !s && el.closest('.classic-flow')?.offsetHeight;
    if (manager || classic || ['cc-draft-dialog', 'pd-dialog', 'pc-compare', 'gm-scout'].includes(root.id)) el.focus({ preventScroll: true });
    if (root.id === 'tune') el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  }
  // 面板被重建（切页签 / 选项）后，焦点落回原来的位置
  function navRefocus(root, list, idx, b, s = 0) {
    const r2 = navRoot(); if (r2 !== root) return;
    if (root.querySelector('.' + CUR[s])) return;
    if (b.isConnected && b.offsetParent !== null) { b.classList.add(CUR[s]); return; }
    const l2 = navList(root), n = l2[Math.min(Math.max(0, idx), l2.length - 1)]; if (n) navSet(root, n, s);
  }
  function navMove(dx, dy, s = 0) {
    const root = navRoot(); if (!root) return;
    const list = navList(root); if (!list.length) return;
    // 只有横向溢出时才在数据视图与底部按钮间加入表格，左右滚动，上下离开。
    const table = managerTable(root);
    if (dy && table && table.scrollWidth > table.clientWidth) list.push(table);
    let cur = root.querySelector('.' + CUR[s]);
    if (!cur || cur.offsetParent === null || cur !== table && !cur.matches(NAV_SEL)) {
      // P2 的光标第一次出现时落在自己当前选的球员上
      const desk = root.id === 'menu' && root.dataset.view === 'select' && root.dataset.ma;
      cur = desk && s ? $('ma-list').querySelector('[data-ma-pick="' + opts.arch1 + '"]:not(:disabled)') || $('ma-list').querySelector('[data-ma-pick]:not(:disabled)') :
        s ? $('front-grid').querySelector('[data-pk="' + opts.arch1 + '"]') || $('front-grid').querySelector('[data-pk]') : root.id === 'menu' ? root.querySelector('.menu-modes .on') : navPri(root);
      if (!list.includes(cur)) cur = list[0]; navSet(root, cur, s); return;
    }
    if (dx && cur.type === 'range') { navAdjust(cur, dx); return; }
    if (dx && (cur === table || cur.hasAttribute('data-nav-scroll-x')) && cur.scrollWidth > cur.clientWidth) { cur.scrollLeft += dx * 74; return; }
    const r0 = cur.getBoundingClientRect(), cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
    // 经理人上下键沿当前列移动，左右键仍可跨到球员、预演和战术。
    const column = dy && cur.closest('.mb-desk :is(.mt-panel,.mg-rotation,.mb-lineup)');
    const verticalPicker = dy !== 0 && (cur.hasAttribute('data-pk') || cur.hasAttribute('data-ma-pick'));
    // 经典选队和名单在同一个滚动区。框外不能命中被裁掉的行，框内则先逐行走完。
    const browser = root.id === 'menu' && root.dataset.view === 'select' &&
      $(root.dataset.format === 'king' ? 'king-flow' : 'ma-flow');
    const bounds = browser?.offsetHeight ? browser.getBoundingClientRect() : null;
    const inside = bounds && browser.contains(cur);
    let best = null, bs = 1e9, bestIsPlayer = false;
    for (const b of list) {
      if (b === cur) continue;
      const r = b.getBoundingClientRect(), ex = r.left + r.width / 2 - cx, ey = r.top + r.height / 2 - cy;
      const samePanel = bounds && browser.contains(b);
      if (samePanel && !inside && (r.bottom <= bounds.top || r.top >= bounds.bottom)) continue;
      let sc;
      if (dy) {
        // 上下：先找最近的一行，再在该行里找横向最近的（按钮宽度不同也不会被跳过）
        const along = ey * dy; if (along < 6) continue;
        const gx = cx < r.left ? r.left - cx : cx > r.right ? cx - r.right : 0;
        sc = along * 4 + gx;
      } else {
        const along = ex * dx; if (along < 4 || Math.abs(ey) > Math.max(r.height, r0.height) * 0.8) continue;
        sc = along + Math.abs(ey) * 3;
      }
      if (column && !column.contains(b) && b.closest('.mb-desk')) sc += 1e5;
      if (inside && !samePanel) sc += 1e6;
      const isPlayer = verticalPicker && (b.hasAttribute('data-pk') || b.hasAttribute('data-ma-pick'));
      if ((isPlayer && !bestIsPlayer) || (isPlayer === bestIsPlayer && sc < bs)) {
        bs = sc; best = b; bestIsPlayer = isPlayer;
      }
    }
    if (best) { navSet(root, best, s); PH.audio.play('ui'); if (best.hasAttribute('data-pk')) pkDetail(best.getAttribute('data-pk')); }
    else if (dx && cur.tagName === 'SELECT') navAdjust(cur, dx);   // 下拉：左右旁边没有别的控件时才左右切选项（A 也能切下一项）
  }
  function navClick(s = 0) {
    const root = navRoot(); if (!root) return false;
    // 保存后按钮会在光标下变为禁用；再次确认不应误触默认的「继续比赛」。
    const cur = root.querySelector('.' + CUR[s]); if (cur?.disabled && cur.offsetParent !== null) return true;
    if (cur && cur === managerTable(root)) return true;
    // 战术图头像和赛后球员行不打断方向导航。已有焦点时，确认键仍应操作当前球员。
    if (cur?.matches('.mg-tactic-host [data-nonav], [data-bx-player]')) { cur.click(); return true; }
    if (!cur && (root.id === 'gm-break' || root.id === 'menu' && root.dataset.view === 'manager')) {
      const tab = root.querySelector('[data-mt-tab][aria-pressed=true]');
      if (tab) { navSet(root, tab); return true; }
    }
    const list = navList(root), b = list.find((el) => el.classList.contains(CUR[s])) || (s ? null : navPri(root) || list[0]);
    if (!b) { if (s) navMove(0, 0, s); else if (list[0]) navSet(root, list[0]); return true; }
    // 双人选人：哪个手柄按 A，就给哪一边选人（随机只给 P2）
    if (dualSelect() && (b.closest('#front-grid') || b.hasAttribute('data-ma-pick'))) { if (!s && b.dataset.pk === 'random') return true; inlineSide = s; }
    if (dualSelect() && b.id === 'ma-random' && !s) return true;
    if (b.tagName === 'SELECT') { navAdjust(b, 1); return true; }
    if (isTextInput(b) || b.hasAttribute('data-nav-scroll-x')) { b.focus({ preventScroll: true }); return true; }
    if (b.type === 'range') return true;
    const o = dualSelect() && root.querySelector('.' + CUR[1 - s]);
    const idx = list.indexOf(b);
    b.click();
    // A / 回车逐级进入当前赛季、球队和候选名单。另一只手柄保留自己的光标。
    const next = root.id === 'menu' && PH.arcade.classicNext(b);
    if (next) navSet(root, next, s);
    else navRefocus(root, list, idx, b, s);
    // 全局 click 会让按钮失焦，键盘和手柄切换统计页后仍应停在该页签。
    if (b.matches('#over.gm-scoreboard .bx-bar .pf')) b.focus({ preventScroll: true });
    // 选人会重画卡片：另一位玩家的光标跟着丢了，就放回同一张卡；卡被筛掉就不放，下次移动再落到默认位置
    if (o && !root.querySelector('.' + CUR[1 - s])) {
      const t = o.isConnected ? o : o.id ? $(o.id) : o.dataset.pk && root.querySelector('[data-pk="' + o.dataset.pk + '"]');
      if (t && t.offsetParent !== null) t.classList.add(CUR[1 - s]);
    }
    return true;
  }
  // LB / RB / 右摇杆左右：切页签；X：把当前参数恢复默认（调参台）；右摇杆上下：滚动
  function navTab(root, d) {
    if (root.id === 'pc-compare') { PH.playerCompare.step(d); return; }
    if (root.id === 'pd-dialog') { PD.step(d); return; }
    if (root.id === 'picker') { pkTabStep(d); return; }
    const g = NAV_TABS[root.id] && root.querySelector(NAV_TABS[root.id]); if (!g) return;
    const L = Array.prototype.filter.call(g.querySelectorAll('button'), (b) => b.offsetParent !== null), i = L.findIndex((b) => b.classList.contains('on'));
    const n = L[(i + d + L.length) % L.length]; if (n && L.length) { n.click(); PH.audio.play('ui'); const cur = root.querySelector('.pf'); if (cur && !cur.isConnected) clearPf(); }
  }
  let rsT = 0;
  function navAct(root, k) {
    if (k.up) navMove(0, -1); else if (k.dn) navMove(0, 1); else if (k.lf) navMove(-1, 0); else if (k.rt) navMove(1, 0);
    if (k.lb || k.rl) navTab(root, -1); else if (k.rb || k.rr) navTab(root, 1);
    if (k.px && root.id === 'tune') { const cur = root.querySelector('.pf'), row = cur && cur.closest('[data-row]'), rs = row && row.querySelector('[data-rs]'); if (rs) rs.click(); }
    const now = performance.now(), dt = Math.min(60, now - rsT || 16); rsT = now;
    const r = PH.input.rstick(); if (r.y) { const sb = scrollBox(root, r.y); if (sb) sb.scrollTop += r.y * dt * 1.1; }
    const table = r.x && managerTable(root);
    if (table) table.scrollLeft += r.x * dt * 1.1;
  }
  const isTextInput = (el) => !!(el && ((el.tagName === 'INPUT' && el.type !== 'range') || el.tagName === 'TEXTAREA'));
  // Native Tab/pointer focus and controller focus must activate the same control.
  document.addEventListener('focusin', (e) => {
    const root = navRoot(), el = e.target;
    if (root && root.contains(el) && el.matches(NAV_SEL) && el.offsetParent !== null && !el.disabled) {
      clearPf('pf'); el.classList.add('pf');
    }
  });
  document.addEventListener('pointerdown', (e) => {
    const t = e.target && e.target.closest && e.target.closest(NAV_SEL);
    if (t && (t.closest('#pause') || t.closest('#tune'))) clearPf();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Enter' || isTextInput(e.target)) return;
    const root = navRoot();
    if (root && (root.id === 'pause' || root.id === 'gm-break' || managerTable(root) || root.id === 'tune' || screen === 'menu' && (root.id === 'menu' || root.id === 'picker'))) e.preventDefault();
  });

  let replaySaving = false, replaySaveTape = null, replaySaveFrom = null, replaySaveGeneration = 0;
  let replaySavedFrame = null, replaySavedUntil = 0, replayFailed = false, replayButtonState = '';
  const replayButtons = document.querySelectorAll('.replay-save');
  const replayLabels = { empty: '暂无录像', ready: '保存录像', saving: '保存中…', saved: '已保存', retry: '保存失败，重试' };
  function replaySaveReset() {
    replaySaveGeneration++; replaySaving = false; replaySaveTape = null; replaySaveFrom = null;
    replaySavedFrame = null; replaySavedUntil = 0; replayFailed = false;
    show('replay-name', false); $('replay-input').value = '';
    replaySaveState();
  }
  function replaySaveState() {
    const tape = PH.TAPE.current(), last = tape && tape.frames[tape.frames.length - 1];
    const saved = replaySavedFrame && (last === replaySavedFrame || performance.now() < replaySavedUntil);
    const state = replaySaving ? 'saving' : !last ? 'empty' : saved ? 'saved' : replayFailed ? 'retry' : 'ready';
    if (state === replayButtonState) return;
    replayButtonState = state;
    for (const b of replayButtons) {
      b.textContent = replayLabels[state]; b.disabled = state === 'empty' || state === 'saving' || state === 'saved';
      b.classList.toggle('saved', state === 'saved');
    }
  }
  function replayNameClose() { replaySaveTape = null; show('replay-name', false); if (replaySaveFrom) replaySaveFrom.focus(); }
  for (const b of replayButtons) b.addEventListener('click', () => {
    const tape = PH.TAPE.current(); if (b.disabled || !tape?.frames.length) return;
    replaySaveTape = tape; replaySaveFrom = b;
    const m = replaySaveTape.meta, d = new Date(m.date), pad = n => String(n).padStart(2, '0');
    const mode = m.camera==='manager' ? '经理人' : { cpu: '1V1', '2p': '1V1', train: '训练', t3: '3V3', t5: '5V5' }[m.mode] || m.mode;
    const players = m.players.length === 2 ? m.players.join('vs') : m.players[0] + '等';
    $('replay-input').value = Array.from(mode + ' ' + players + ' ' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())).slice(0, 40).join('');
    show('replay-name', true); $('replay-input').focus(); $('replay-input').select();
  });
  $('replay-cancel').addEventListener('click', replayNameClose);
  $('replay-input').addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); $('replay-ok').click(); }
    if (e.key === 'Escape') { e.preventDefault(); replayNameClose(); }
  });
  $('replay-ok').addEventListener('click', async () => {
    if (replaySaving || !replaySaveTape || replaySaveTape !== PH.TAPE.current()) return;
    const name = $('replay-input').value.trim(); if (!name) { $('replay-input').focus(); return; }
    // 联机时菜单里比赛还在继续。按确认时截取录像，只把实际上传的最后一帧标为已保存。
    const tape = PH.TAPE.finish(), snapshot = { ...tape, meta: { ...tape.meta }, frames: tape.frames.slice() };
    if (tape.inputs) { snapshot.inputs = tape.inputs.slice(); snapshot.passes = tape.passes.slice(); }
    const generation = replaySaveGeneration;
    replaySaving = true; replayFailed = false; replayNameClose(); replaySaveState();
    try {
      await PH.TAPE.save(name, snapshot);
      if (generation === replaySaveGeneration) {
        replaySavedFrame = snapshot.frames[snapshot.frames.length - 1]; replaySavedUntil = performance.now() + 2000;
      }
    } catch { if (generation === replaySaveGeneration) replayFailed = true; }
    finally { if (generation === replaySaveGeneration) { replaySaving = false; replaySaveState(); } }
  });

  // ---------- 循环 ----------
  function localAlleyPace() { return screen === 'play' && !paused && !room.active && !room.role && !PH.tapeView.open; }
  function sysKeys() {
    const I = PH.input, replay = screen === 'play' && G.replay && !paused;
    const key = replay && I.sysAny(); // 先读键盘，避免把手柄导航连发当成新按键
    const detail = PD.root(), dual = dualSelect(); I.split.on = !detail && dual && navRoot() === $('menu');
    if (!detail && dual !== $('menu').hasAttribute('data-dual')) { $('menu').toggleAttribute('data-dual', dual); if (!dual) clearPf('pf2'); renderInlinePicker(); }
    const cue = localAlleyPace() && G.mode === 't3' && G.phase === 'live' && !G.replay ? G.players[localSlot]?.oopCue : null;
    const home = screen === 'menu' && $('menu').dataset.view === 'home' && navRoot() === $('menu') &&
      $('front-quit-box').classList.contains('hidden') && $('qvol').classList.contains('hidden');
    const button = I.pollPads(cue, home), padSlot = I.pressSlot();
    if (camOpen && camDrag != null) { I.stopNavRepeat(); I.clearSys(); return; }
    const ceremony = $('gm-ceremony');
    if (ceremony?.open) {
      if (['PadA','PadB','Enter','NumpadEnter','Space','Escape'].some(k=>I.sysPressed(k))) ceremony.close();
      I.clearSys(); return;
    }
    if (managerMatch && PH.managerCutin.active) {
      if (button || I.sysAny()) PH.managerCutin.skip();
      I.clearSys(); return;
    }
    if (button) fsAuto();
    // 独立详情接管导航，返回、换页与确认不能传给下方阵容。
    if (detail) {
      const p = (k) => I.sysPressed('Pad' + k);
      if (p('B') || I.sysPressed('Escape')) PD.close();
      else {
        navAct(detail, { up: p('Up'), dn: p('Down'), lf: p('Left'), rt: p('Right'), lb: p('LB'), rb: p('RB'), rl: p('RLeft'), rr: p('RRight') });
        if (p('A')) navClick();
      }
      I.clearSys(); return;
    }
    const scout = $('gm-scout');
    if (scout?.open) {
      const pad = k => I.sysPressed('Pad' + k);
      if (pad('B') || pad('Start') || I.sysPressed('Escape') || I.sysPressed('KeyP')) scout.close();
      else {
        navAct(scout, { up:pad('Up') || I.sysPressed('ArrowUp'), dn:pad('Down') || I.sysPressed('ArrowDown'),
          lf:pad('Left') || I.sysPressed('ArrowLeft'), rt:pad('Right') || I.sysPressed('ArrowRight') });
        if (pad('A')) navClick();
      }
      I.clearSys(); return;
    }
    if (!dual && padSlot >= 0 && padSlot < 2 && padSlot !== inlineSide && screen === 'menu' && opts.mode === '2p' && $('menu').dataset.view === 'select' && $('picker').classList.contains('hidden')) {
      const f = document.activeElement, focused = f && f.closest && f.closest('#front-grid [data-pk]');
      const cur = $('front-grid').querySelector('[data-pk].pf') || focused, pk = cur ? cur.getAttribute('data-pk') : null;
      inlineSide = padSlot; renderInlinePicker();
      const again = pk && $('front-grid').querySelector('[data-pk="' + pk + '"]');
      if (again) { navSet($('menu'), again); if (focused) again.focus({ preventScroll: true }); }
    }
    if (PH.tapeView.open) { PH.tapeView.keys(I); return; }
    replaySaveState();
    if (!$('replay-name').classList.contains('hidden')) {
      if (I.sysPressed('Escape') || I.sysPressed('PadB')) replayNameClose();
      else if (I.sysPressed('Enter')) $('replay-ok').click();
      else if (I.sysPressed('PadA')) { if (document.activeElement === $('replay-cancel')) replayNameClose(); else $('replay-ok').click(); }
      else if (I.sysPressed('PadLeft') || I.sysPressed('PadUp')) $('replay-ok').focus();
      else if (I.sysPressed('PadRight') || I.sysPressed('PadDown')) $('replay-cancel').focus();
      I.clearSys(); return;
    }
    if (replay) { I.clearSys(); if (key || button) { if (skipScene()) skipPress(); else skipReplay(); } return; }
    if (skipScene() && !paused) { if (G.intro && room.role === 'host' && matchConfig.mode !== 't3' && (I.introPressed('Escape') || I.introPressed('PadStart'))) GM.introEnd(); else if (I.introPressed() || I.introPressed('Escape') || I.introPressed('PadStart')) skipPress(); I.clearSys(); return; }
    if (screen === 'play' && G.intro && !paused) { if (I.introPressed('Escape') || I.introPressed('PadStart')) GM.introEnd(); else if (I.introPressed()) GM.introPress(); I.clearSys(); return; }
    if (I.sysPressed('KeyM')) toggleMusic();
    if (screen === 'play' && (I.sysPressed('KeyB') || (G.mode !== 't3' && I.sysPressed('KeyI')))) toggleInfo();
    if (!managerBox && setV !== 'forfeit' && I.sysPressed('KeyC') && $('gm-break').classList.contains('hidden') && (screen === 'play' || screen === 'play5') && G.phase !== 'over' && (screen !== 'play5' || PH.T5.T.phase !== 'over')) {
      if (paused && !camOpen) { show('pause',false); camFromSet = true; }
      toggleCam();
    }
    if (I.sysPressed('F3')) { debug = !debug; }
    const tab = I.sysPressed('Tab') || I.sysPressed('PadBack'), rk = I.sysPressed('KeyR');
    if (screen === 'play' && G.mode === 'train' && !paused && !(TUI && TUI.isOpen())) { if (tab) togglePanel(); if (rk) GM.trainReset(); }
    let up = I.sysPressed('PadUp'), dn = I.sysPressed('PadDown'), lf = I.sysPressed('PadLeft'), rt = I.sysPressed('PadRight');
    const pa = I.sysPressed('PadA'), pb = I.sysPressed('PadB'), ps = I.sysPressed('PadStart');
    const esc = I.sysPressed('Escape') || I.sysPressed('KeyP') || ps;
    const ok = I.sysPressed('Enter');
    const lb = I.sysPressed('PadLB'), rb = I.sysPressed('PadRB'), rl = I.sysPressed('PadRLeft'), rr = I.sysPressed('PadRRight'), px = I.sysPressed('PadX');
    if (screen === 'tips') { if (esc || pb || ok) tipsExit(); I.clearSys(); return; }
    const root = navRoot();
    if (I.split.on) {
      const q = (k) => I.sysPressed('P2' + k), u = q('PadUp'), d = q('PadDown'), l = q('PadLeft'), r = q('PadRight'), a = q('PadA'), st = q('PadStart');
      for (const k of ['PadB', 'PadBack', 'PadX', 'PadY', 'PadLB', 'PadRB', 'PadRLeft', 'PadRRight']) q(k);
      if (root && root.id === 'menu') {
        if (u) navMove(0, -1, 1); else if (d) navMove(0, 1, 1); else if (l) navMove(-1, 0, 1); else if (r) navMove(1, 0, 1);
        if (a) navClick(1); else if (st) startMatch(false);
      }
    }
    if (root && (root.id === 'pause' || root.id === 'campanel' || root.id === 'gm-break' || managerTable(root) || screen === 'menu' && (root.id === 'menu' || root.id === 'picker' || root.id === 'cc-draft-dialog'))) {
      up = I.sysPressed('ArrowUp') || up; dn = I.sysPressed('ArrowDown') || dn; lf = I.sysPressed('ArrowLeft') || lf; rt = I.sysPressed('ArrowRight') || rt;
      if (home) {
        PH.frontend.homeKeys({ up, dn, lf, rt, lb, rb, back: pb || (esc && !ps), confirm: pa || ok || ps });
        I.clearSys(); return;
      }
      const focused = document.activeElement;
      if ((ok || pa || up || dn || lf || rt) && root.contains(focused) && focused.matches(NAV_SEL) && focused.id !== 'room-code' && focused.offsetParent !== null && !root.querySelector('.pf')) navSet(root, focused);
    }
    if (TUI && TUI.isOpen()) {
      const typing = isTextInput(document.activeElement);
      if (!typing) {
        up = I.sysPressed('ArrowUp') || up; dn = I.sysPressed('ArrowDown') || dn; lf = I.sysPressed('ArrowLeft') || lf; rt = I.sysPressed('ArrowRight') || rt;
        const focused = document.activeElement;
        if ((ok || pa || up || dn || lf || rt) && root && root.contains(focused) && focused.matches(NAV_SEL) && focused.offsetParent !== null && !root.querySelector('.pf')) navSet(root, focused);
      }
      navAct(root, { up: up, dn: dn, lf: lf, rt: rt, lb: lb, rb: rb, rl: rl, rr: rr, px: px });
      if (pa || (ok && !typing)) navClick();
      else if (esc || pb) { const sub = ['tn-name', 'tn-pastebox'].map($).find((e) => e && !e.classList.contains('hidden')); if (sub) { const c = sub.querySelector('#tn-cancel,#tn-pastecancel'); if (c) c.click(); } else TUI.open(false); }
      I.clearSys(); return;
    }
    if (root) navAct(root, { up: up, dn: dn, lf: lf, rt: rt, lb: lb, rb: rb, rl: rl, rr: rr, px: px });
    if (!$('help').classList.contains('hidden')) { if (esc || ok || pb) { show('help', false); clearPf(); } else if (pa) navClick(); }
    else if (camOpen && screen !== 'play') { if (esc || pb) toggleCam(false); else if (pa) navClick(); }
    else if (!$('picker').classList.contains('hidden')) { if (pb || esc) closePicker(false); else if (pa || ok) { const b = $('picker').querySelector('.pf'); if (b && b.hasAttribute('data-pk') && b.getAttribute('data-pk') === pkSel) closePicker(true); else navClick(); } }
    else if (screen === 'menu' && !$('pause').classList.contains('hidden')) { if (setV !== 'main' && (esc || pb)) setView('main'); else if (esc || pb) menuSet(false); else if (pa || ok) navClick(); }
    else if (screen === 'menu' && !$('qvol').classList.contains('hidden') && (esc || pb)) {
      qvOpen(false);
      if ($('menu').dataset.view === 'home') $('btn-qvol').focus({ preventScroll: true });
    }
    else if (screen === 'menu') { if (ps) startMatch(false); else if (esc || pb) PH.frontend.back(); else if (pa || ok) navClick(); }
    else if (screen === 'king') { if (ok || ps) kingOk(); else if (esc || pb) toMenu(); else if (pa) navClick(); }
    else if (screen === 'play5') {
      // 手柄十字键下（只认十字键，不认左摇杆）= 换人页；View = 数据面板；键盘 Tab = 数据面板、B / 4 = 换人页
      const gp0 = PH.input.pads()[0], dd = !!(gp0 && gp0.buttons[13] && gp0.buttons[13].pressed), dD = dd && !d13; d13 = dd;
      const kb = I.sysPressed('KeyB') | I.sysPressed('Digit4'); // 键盘 4 = 十字键↓（1/2/3 = 十字键 ↑/←/→ 战术呼叫，由 team5 处理）
      if (PH.box5.isOpen()) {
        if (PH.T5.T.phase === 'over') PH.box5.close();
        else if (esc || pb || tab || (kb && PH.box5.S.tab === 'sub')) close5();
        else if (kb) { PH.box5.S.tab = 'sub'; PH.box5.S.sel = 0; PH.box5.render(); }
        else { PH.box5.keys(I, { up: up, dn: dn, lf: lf, rt: rt, pa: pa }); const r = PH.input.rstick(), now = performance.now(), dt = Math.min(60, now - rsT || 16); rsT = now; if (r.y) $('b5-body').scrollTop += r.y * dt * 1.1; }
      }
      else if (PH.T5.T.phase === 'over') { if (over5Shown) { if (ok) startMatch(true); else if (esc || pb) toMenu(); else if (pa) navClick(); } }
      else if (!paused && (tab || kb || dD)) open5(kb || dD ? 'sub' : null, false);
      else if (paused && setV !== 'main' && (esc || pb)) setView('main');
      else if (esc) setPause(!paused); else if (paused) { if (pb) setPause(false); else if (pa || ok) navClick(); }
    }
    else if (screen === 'play') {
      if (G.phase === 'over') { if (overShown) { if (ok && !managerMatch) startMatch(true); else if (esc || pb) toMenu(); else if (pa || ok) navClick(); } }
      else if (managerBox) { if (esc || pb || I.sysPressed('Digit4') || I.sysPressed('PadY')) closeManagerBox(); else if (pa || ok) navClick(); }
      else if (root?.id === 'pause' && setV === 'forfeit') {
        if (esc || pb || ps) cancelForfeit(); else if (pa || ok) navClick();
      }
      else if (root?.id === 'gm-break') { if (esc || pb) { if (!PH.managerView.cancelLiveDrag()) managerResume(); } else if (pa || ok) navClick(); }
      else if (managerMatch && (!root || root.id === 'pause' && setV === 'main') && (I.sysPressed('Digit4') || I.sysPressed('PadY'))) openManagerBox();
      else if (managerMatch && !paused && !root && tab) managerTimeout();
      else if (managerMatch && !paused && !root && px) $('gm-speed').click();
      else if (root && root.id === 'train' && (pa || pb)) { if (pa) navClick(); else togglePanel(false); }
      else if (camOpen && (esc || pb)) toggleCam(false);
      else if (camOpen && pa) navClick();
      else if (paused && setV !== 'main' && (esc || pb)) setView('main');
      else if (esc) setPause(!paused); else if (paused) { if (pb) setPause(false); else if (pa || ok) navClick(); }
    }
    I.clearSys();
  }
  function tick5(dt) {
    PH.T5.tick(dt); fdScan();
  }
  // ---------- V3.9k 5V5 文字播报（左侧，信息卡下方；同时最多 3 条，2.5 秒淡出，同类事件合并） ----------
  // 事件来源（不改 team5）：得分 = 包一层 G.h5.score（取 b.shot 的出手名 / 距离、得分前后助攻数差得出助攻人）；
  // 抢断 / 截传 / 盖帽 / 进攻篮板 / 失误 / 晃倒 = 每步比较 G.stats 增量；24 秒违例 / 出界 = T.cnt 增量；晃飞（四档里次重，晃晕 / 晃开不播）/ 挡倒 / 鱼跃 = 新出现的 G.floats
  const FD = { L: [], seq: 0, st: {}, cnt: null, fl: new WeakSet(), last: {} };
  const FD_DUR = 2.5, FD_MAX = 3;
  const escH = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pnm = (p) => (p ? escH((p.a || p.arch).name) : '');
  function fdPush(kind, p, html, extra) {
    const T = PH.T5.T, now = T.time, k = kind + ':' + (p ? p.id : '');
    if (FD.last[k] != null && now - FD.last[k] < 4) return;   // 同人同类 4 秒内不重复
    FD.last[k] = now;
    FD.L.push({ id: ++FD.seq, kind: kind, tm: p ? p.tm : -1, html: '<b>' + pnm(p) + '</b>' + html + (extra || ''), t0: now });
    while (FD.L.length > FD_MAX) FD.L.shift();
  }
  function fdReset() { FD.L = []; FD.st = {}; FD.cnt = null; FD.fl = new WeakSet(); FD.last = {}; const el = $('feed5'); if (el) el.innerHTML = ''; fdEls.clear(); }
  function fdShotName(pl, pts, kind, name) {
    const s = G.ball.shot && G.ball.shot.shooter === pl.id ? G.ball.shot : null, d = s ? s.d || 0 : 0;
    if (kind === 'dunk') return name || '暴扣';
    if (kind === 'lay') return !name || name === '上篮' ? '上篮' : name;
    if (pts === 3) { if (d > 8.8) return '超远三分'; const n = (name || '').replace(/跳投$/, ''); return n && n !== '定点' && n !== '接球投篮' ? n + '三分' : '三分'; }
    if (!name || name === '定点跳投') return '中投';
    return name;
  }
  function fdHook() {
    const H = G.h5; if (!H || H.__fd) return; H.__fd = true;
    const orig = H.score;
    H.score = function (pl, pts, kind, name) {
      const T = PH.T5.T, bz = !!(T.endPend && T.bzOn);
      const all = []; for (const t of T.tm) for (const q of t.on) all.push([q, q.rk ? q.rk.st.ast : 0]);
      const nm = fdShotName(pl, pts, kind, name);
      const r = orig.apply(this, arguments);
      try {
        fdPush('score', pl, ' ' + (bz ? '压哨 · ' : '') + escH(nm), '<em>+' + pts + '</em>');
        const a = all.find((x) => x[0].rk && x[0].rk.st.ast > x[1]);
        if (a && a[0] !== pl) { FD.last['ast:' + a[0].id] = -99; fdPush('ast', a[0], ' 助攻 <b>' + pnm(pl) + '</b>'); }
      } catch (e) { /* 播报失败不影响比赛 */ }
      return r;
    };
  }
  function fdScan() {
    const T = PH.T5.T; if (!T || !T.tm || G.mode === 'demo') return;
    fdHook();
    const on = []; for (const t of T.tm) for (const q of t.on) on.push(q);
    const d = {};   // 本步增量 pid → {stl, blk, oreb, dreb, tov, ankle}
    for (const p of on) {
      const g = G.stats[p.id]; if (!g) continue;
      const o = FD.st[p.id];
      if (!o || o.ref !== g || o.key !== p.rk) { FD.st[p.id] = { ref: g, key: p.rk, v: Object.assign({}, g) }; continue; }
      const x = {}; let any = false; for (const k of ['stl', 'blk', 'oreb', 'dreb', 'tov', 'ankle']) { const v = (g[k] || 0) - (o.v[k] || 0); if (v > 0) { x[k] = v; any = true; } }
      o.v = Object.assign({}, g); if (any) d[p.id] = { p: p, x: x };
    }
    const c = T.cnt || {}, c0 = FD.cnt || c; FD.cnt = Object.assign({}, c);
    const dv = (k) => (c[k] || 0) - (c0[k] || 0);
    const viol = dv('viol') > 0, oob = dv('oob') > 0, intc = dv('intc') > 0;
    const D = Object.values(d), stl = D.filter((e) => e.x.stl), tov = D.filter((e) => e.x.tov);
    for (const e of stl) { const v = tov.find((t) => t.p.tm !== e.p.tm); fdPush('stl', e.p, intc ? ' 截传' : ' 抢断', v ? ' <b>' + pnm(v.p) + '</b>' : ''); }
    for (const e of D) {
      if (e.x.blk) fdPush('blk', e.p, ' 盖帽');
      if (e.x.oreb) fdPush('oreb', e.p, ' 进攻篮板');
      else if (e.x.dreb && T.q >= 4 && T.gclock < 30 && Math.abs(T.tm[0].score - T.tm[1].score) <= 5) fdPush('dreb', e.p, ' 关键篮板');
      if (e.x.ankle) { const v = T.tm[1 - e.p.tm].on.find((q) => q.mark === e.p); fdPush('ankle', e.p, ' 晃倒', v ? ' <b>' + pnm(v) + '</b>' : ''); }
    }
    for (const e of tov) {
      if (stl.some((s) => s.p.tm !== e.p.tm)) continue;
      fdPush('tov', e.p, viol ? ' 24 秒违例' : oob ? ' 出界' : ' 失误');
    }
    if (viol && !tov.length) { const h = G.players[G.ball.lastTouch]; FD.L.push({ id: ++FD.seq, kind: 'viol', tm: h ? h.tm : -1, html: '<b>' + escH(h ? T.tm[h.tm].name : '') + '</b> 24 秒违例', t0: T.time }); while (FD.L.length > FD_MAX) FD.L.shift(); }
    for (const f of G.floats || []) {
      if (FD.fl.has(f)) continue; FD.fl.add(f);
      const p = f.pid >= 0 ? G.players[f.pid] : null; if (!p || p.tm == null) continue;
      if (f.text === '晃飞') { const v = T.tm[1 - p.tm].on.find((q) => q.mark === p); fdPush('shake', p, ' 晃飞', v ? ' <b>' + pnm(v) + '</b>' : ''); }
      else if (f.text === '挡倒') { const v = p.scrImp ? T.tm[1 - p.tm].on.find((q) => q.scrHit && q.scrHit.t === p.scrImp.t) : null; fdPush('scr', p, ' 挡倒', v ? ' <b>' + pnm(v) + '</b>' : ''); }
      else if (f.text === '扑到了') fdPush('dive', p, ' 鱼跃扑球');
    }
  }
  const fdEls = new Map();
  function fdRender() {
    let el = $('feed5');
    if (!el) { el = document.createElement('div'); el.id = 'feed5'; el.setAttribute('data-testid', 'feed5'); $('hud5').appendChild(el); }
    const T = PH.T5.T, now = T && T.time != null ? T.time : 0, hide = !T || !T.tm || T.phase === 'over' || PH.box5.isOpen();
    el.classList.toggle('hidden', hide);
    // 位置：左卡显示时贴在左卡下方，否则固定在左上
    const pc = $('pc50'), st = $('stage').getBoundingClientRect();
    const top = pc && !pc.classList.contains('hidden') ? pc.getBoundingClientRect().bottom - st.top + 6 : null;
    const tv = top == null ? '' : Math.round(top) + 'px'; if (el._top !== tv) { el._top = tv; el.style.top = tv; }
    const live = new Set();
    for (const x of FD.L) {
      const age = now - x.t0; if (age < 0 || age > FD_DUR) continue;
      live.add(x.id); let e = fdEls.get(x.id);
      if (!e) { e = document.createElement('div'); e.className = 'f5i'; e.innerHTML = x.html; if (x.tm >= 0 && T.tm[x.tm]) e.style.borderLeftColor = T.tm[x.tm].col.ui; el.appendChild(e); fdEls.set(x.id, e); }
      e.classList.toggle('out', age > FD_DUR - 0.35);
    }
    for (const [id, e] of fdEls) if (!live.has(id)) { e.remove(); fdEls.delete(id); }
  }
  function matchInput(p, t3) {
    const onBall = p.hasBall || ['shot', 'layup', 'dunk', 'fake'].includes(p.action?.type);
    return t3 ? PH.input.read3(onBall, p.tm === G.off, p.oopCue) : PH.input.read(0, onBall, true);
  }
  // 本地三人场的扣篮入账后约一秒就会洗球。长镜头把原有死球帧均匀铺到退镜结束，
  // 中间只走镜头，保留原有物理步、计分、录像和回放切入点。联机、活球不等镜头。
  function dunkCameraStep(cameraDt) {
    if (G.mode !== 't3' || G.phase !== 'dead' || G.winner >= 0 || G.replay || G.cutin || G.intro) return false;
    const q = G.fx.actionZoom?.find(hit => hit.kind === 'Dunk' && hit.id === G.lastScorer);
    if (!q || G.fx.hit > 0 || G.fx.slow > 0) return false;
    const prefix = GM.cameraPrefix(GM.cameraMode(G.mode)), T = PH.TUNE, move = !!T.get(prefix+'camDollyOn');
    if (!T.get(prefix+'camImpactOn') || !T.get(prefix+(move ? 'camDollyDunk' : 'camImpactDunk'))) return false;
    const duration = PH.CAM_IMPACT.duration(prefix,'Dunk',move);
    if (duration <= 1-DT || q.t >= duration) return false;
    const elapsed = G.time - G.lastMakeAt;
    const available = Math.min(elapsed + G.phaseT, GM.replayFlow.makeBeat);
    if (elapsed + DT < available * (q.t + cameraDt) / duration) return false;
    GM.advanceActionCamera(cameraDt);
    return true;
  }
  function tickMatch(cameraDt = DT) {
    if (PH.tapeView.open || managerMatch && PH.managerCutin.active) return;
    if (screen === 'play5') { if (!paused) tick5(DT); return; }
    if (screen === 'play' && !paused && !room.active && dunkCameraStep(cameraDt)) { PH.input.endTick(); return; }
    skipTick();
    if (G.intro) { GM.introTick(DT); PH.input.endTick(); roomAudio.length = 0; return; }
    if (!matchConfig) {
      if (screen === 'menu' && PH.courtside.previewing) PH.input.endTick();
      else GM.tick(DT);
      return;
    }
    if (!room.active && managerMatch) {
      if (!paused) {
        PH.T3.tick(DT,{},cameraDt);
        const focus = PH.managerView.focus(G,G.players[localSlot]);
        if (focus?.tm === 0) localSlot = focus.id;
        settleManager();
      }
      PH.input.endTick(); return;
    }
    const t3 = G.mode === 't3', I = PH.input, ctl = t3 && PH.T3.T.control, off = G.off;
    let p = G.players[localSlot], local = !p || paused || (room.active && document.hidden) ? GM.t5.zeroInp() : matchInput(p, t3);
    if (ctl && PH.T3.switchDefense(!!(local.k3?.A || local.pass))) {
      I.rearm3();
      p = ctl.p; localSlot = p.id;
      local = matchInput(p, true);
    }
    const hadBall = p?.hasBall;
    if (t3 && p?.hasBall && (local.k3?.A || local.k3?.B || local.k3?.Y || local.k3?.RB || local.pass)) {
      const view = R.passView3(p);
      if (view) local.passView = view;
    }
    if (aiOn && aiPadPressed()) aiSet(false);
    if (room.role === 'guest') {
      if (room.fxRound) GM.roomParticles.step(DT);
      rooms.input(aiOn && !paused ? { ...GM.t5.zeroInp(), ai: true } : local); I.endTick(); return;
    }
    const inputs = rooms.inputs(matchConfig.seats);
    if (p) inputs[localSlot] = local;
    aiSync();
    if (t3) {
      PH.T3.tick(DT, inputs);
      if (ctl && (ctl.p !== p || off !== G.off || !hadBall && ctl.p.hasBall)) { localSlot = ctl.p.id; I.rearm3(); }
      I.endTick();
      if (G.winner >= 0 && circuitMatch && !circuitMatch.result) settleCircuit();
    }
    else GM.tick(DT, (pl) => inputs[pl.id] || GM.t5.zeroInp());
    if (room.active) netFrame++;
  }
  function flushRoomState() {
    if (room.role !== 'host' || !room.active || !room.links.size) return;
    const stride = rooms.relaying() || room.route === 'turn' ? 3 : 2, due = netFrame - netSent;
    if (due < stride) return;
    if (room.fxRound && (roomAudio.length || roomParticles.length)) {
      rooms.broadcast({ type: 'effects', audio: roomAudio.splice(0), particles: roundNet(roomParticles.splice(0)) });
    }
    if (!roomAudio.length && rooms.congested()) return;
    // 卡顿时同一批会补跑多个逻辑帧；只发批次结束时的状态，音效一起发。
    netSent = netFrame - due % stride;
    rooms.broadcast({ type: 'state', state: netDelta(roomSnapshot(), rooms.deltaOk()) });
  }
  function aiAllowed() { return screen === 'play' && !managerMatch && !circuitMatch && !!matchConfig && localSlot >= 0 && !G.intro && !G.replay && G.phase !== 'over' && !PH.tapeView.open; }
  function aiSet(on) {
    on = !!on && aiAllowed();
    if (on === aiOn) return;
    aiOn = on;
    aiPadBase = on ? PH.input.pads().map((gp) => gp.buttons.map((b) => b.pressed)) : null;
    PH.input.flush();
    aiLabel();
  }
  function aiLabel() {
    const b = $('btn-ai');
    b.classList.toggle('on', aiOn);
    b.textContent = aiOn ? '托管中 · 按任意键接管' : '托管';
    b.setAttribute('aria-pressed', aiOn ? 'true' : 'false');
  }
  function aiReset() {
    for (const k in aiTk) delete aiTk[k];
    aiOn = false; aiPadBase = null; aiLabel();
  }
  // 托管时手柄按下新按键或推摇杆 → 收回控制（托管开始时已按住的键要先松开才算）
  function aiPadPressed() {
    let hit = false;
    PH.input.pads().forEach((gp, i) => {
      const base = aiPadBase && aiPadBase[i] || [];
      gp.buttons.forEach((b, j) => { if (!b.pressed) base[j] = false; else if (!base[j]) hit = true; });
      if (gp.axes.some((a) => Math.abs(a) > 0.5)) hit = true;
    });
    return hit;
  }
  // 主机：本机与各客机的托管状态 → 球员 ctrl
  function aiSync() {
    const remote = rooms.aiSlots(matchConfig.seats), connected = Array.from(room.links.keys(), courtSlot);
    const slots = new Set([localSlot, ...connected, ...Object.keys(aiTk).map(Number)]);
    for (const s of slots) {
      const p = G.players[s]; if (!p) continue;
      const want = s === localSlot ? aiOn && !paused : remote.has(s) && connected.includes(s);
      if (want && !(s in aiTk) && p.ctrl !== 'cpu') { aiTk[s] = p.ctrl; p.ctrl = 'cpu'; }
      else if (!want && s in aiTk) {
        // 全队模式托管中也会换控，旧位置不能恢复为真人。
        if (!(G.mode === 't3' && PH.T3.T.control) || s === localSlot) {
          p.ctrl = aiTk[s]; p.prev.a1 = p.prev.a2 = p.prev.a3 = true;
        }
        delete aiTk[s];
      }
    }
  }
  $('btn-ai').addEventListener('click', (e) => { e.stopPropagation(); aiSet(!aiOn); e.currentTarget.blur(); });
  window.addEventListener('keydown', (e) => { if (aiOn && !e.repeat && e.code !== 'Escape' && !isTextInput(e.target)) aiSet(false); });
  $('touch').addEventListener('touchstart', () => { if (aiOn) aiSet(false); });
  let bgTimer = null, bgWorker = null;
  function syncBackgroundMatch() {
    clearInterval(bgTimer); bgTimer = null;
    if (bgWorker) { bgWorker.terminate(); bgWorker = null; }
    if (room.role !== 'host' || !room.active) return;
    last = performance.now(); acc = 0;
    if (!document.hidden) return;
    let then = performance.now(), carry = 0;
    const stepBg = () => {
      if (!document.hidden || !room.active || room.role !== 'host') return;
      const now = performance.now();
      if (!manual) {
        carry += Math.min(0.25, (now - then) / 1000);
        while (carry >= DT) { tickMatch(); carry -= DT; }
        flushRoomState();
      }
      then = now;
    };
    if (typeof Worker === 'function' && typeof Blob === 'function' && typeof URL?.createObjectURL === 'function') {
      try {
        const blob = new Blob(['setInterval(() => postMessage(0), 16);'], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        try { bgWorker = new Worker(url); } finally { URL.revokeObjectURL(url); }
        bgWorker.onerror = () => {
          if (!bgWorker) return;
          bgWorker.terminate(); bgWorker = null;
          bgTimer = setInterval(stepBg, 33);
        };
        bgWorker.onmessage = stepBg;
        return;
      } catch { /* Fall back to setInterval when Worker creation is unavailable. */ }
    }
    bgTimer = setInterval(stepBg, 33);
  }
  function step(n) { for (let i = 0; i < n; i++) tickMatch(); flushRoomState(); }
  function advanceMatch(d) {
    // 只改变每秒走多少个固定步。收球、高光和近框慢镜保留原时长，精彩回放不叠加手动慢放。
    // 两句喊话用真实秒播放，经理人倍速不能让哨声抢在第二句前面。
    const slow = () => G.fx?.slowScale != null || G.fx?.slow > 0 || GM.rimSlowActive(G) ||
      (managerMatch && G.h5?.jump?.stage === 'tug');
    const speed = managerMatch?.speed ?? 1;
    const stealSlow = G.fx?.slowScale != null;
    const rate = speed !== 1 && !G.intro && G.winner < 0 && !slow() && !(G.replay && speed < 1) ? speed : 1;
    const limit = 5 * Math.max(1, rate);
    acc += d * rate * (localAlleyPace() ? GM.alleyPace() : 1);
    let n = 0;
    while (acc >= DT && n < limit) {
      // 快进时只给动作镜头分摊真实时间，不改变物理步长。手动慢放仍可逐帧看完整动作。
      tickMatch(DT / Math.max(1,rate)); acc -= DT; n++;
      if (rate > 1 && (G.winner >= 0 || slow())) { acc /= rate; break; }
      // 30 帧或偶发卡顿时，一帧会走多步。经理人截传、掏球第一次停顿先画出来，余下时间留给下一帧。
      if (managerMatch && !stealSlow && G.fx?.slowScale != null) break;
    }
    if (n === limit) acc = 0;
  }
  function frame(ts) {
    requestAnimationFrame(frame);
    if (PH.managerProfile.open) {
      last = ts; PH.managerProfile.pad(); return;
    }
    if ($('rating-guide').open) {
      last = ts;
      const pad = PH.input.pollPads();
      if (pad) $('rating-guide').close();
      PH.input.clearSys(); return;
    }
    if (opening?.open) {
      last = ts;
      if (PH.input.pollPads()) $(opening.classList.contains('title') ? 'press-start' : 'opening-skip').click();
      return;
    }
    if (PH.formView.open) {
      last = ts;
      if (PD.root()) sysKeys();
      else PH.formView.pad();
      return;
    }
    if (PD.root() && !room.active && (screen === 'play' || screen === 'play5')) {
      last = ts; sysKeys(); PH.input.endTick(); return;
    }
    if (room.role) PH.netDiag?.frame(ts);
    const d = Math.max(0, Math.min(0.1, (ts - last) / 1000 || 0)); last = ts;
    if (d > 0) fps = fps * 0.95 + (1 / d) * 0.05;
    sysKeys();
    { const nr = navRoot(); PH.input.lock.on = !!nr && (nr.id === 'tune' || nr.id === 'campanel' || nr.id === 'train'); }
    // 联机菜单只暂停本机操作；房主必须继续推进比赛。隐藏时由唯一的后台时钟接管。
    if (!manual && (!paused || room.active) && bgTimer == null && !bgWorker) {
      advanceMatch(d);
      flushRoomState();
    }
    draw(d);
  }
  // 分场景音乐：每帧按当前界面 / 比赛状态选曲（audio.js 内部去重，切换时交叉淡入淡出）
  const currentReplay = () => screen === 'play' ? G.replay : screen === 'play5' && PH.render5.rpl.on ? PH.render5.rpl : null;
  function musicPick() {
    const A = PH.audio; if (!A.scene) return;
    let sc = PH.tapeView.open ? 'calm' : 'menu', hot = 0;
    if (screen === 'tips') sc = 'calm';
    else if (screen === 'king') sc = KR && KR.done ? 'win' : 'menu';
    else if (screen === 'play') {
      if (G.phase === 'over' && G.mode !== 'train') {
        const p = G.players[localSlot], side = !matchConfig ? 0 : G.mode === 't3' ? p ? p.tm : G.winner : localSlot;
        sc = G.phaseT < 1.4 ? null : (!matchConfig && G.mode === '2p' || G.winner === side ? 'win' : 'lose');
      }
      else { sc = 'p1'; if (G.mode !== 'train') { const d = Math.abs(G.score[0] - G.score[1]); hot = G.sd || G.mp >= 0 || (G.glen > 0 && G.gclock <= 24) || (Math.max(G.score[0], G.score[1]) >= G.target - 2 && d <= 3) ? 1 : 0; } }
    } else if (screen === 'play5') {
      const T = PH.T5.T;
      if (T.phase === 'over') sc = T.phaseT < 1.4 ? null : (T.hum < 0 || T.winner === T.hum ? 'win' : 'lose');
      else { sc = 'p5'; const d = Math.abs(T.tm[0].score - T.tm[1].score); hot = T.q > 4 || (T.q === 4 && ((T.gclock <= 24 && d <= 6) || (T.gclock <= 60 && d <= 3))) ? 1 : 0; }
    }
    if (!$('help').classList.contains('hidden') || (PH.TUNEUI && PH.TUNEUI.isOpen())) { sc = 'calm'; hot = 0; }
    const replay = currentReplay();
    A.scene(sc, !!replay && !replay.preview && replay.returnT == null && !PH.tapeView.open); A.intensity(hot);
  }
  // 浏览器要求用户操作后才能出声：第一次点击 / 按键时启动音乐（主菜单就有音乐）
  const musKick = () => { if (!opening?.open && PH.audio.ensure()) { PH.audio.startMusic(); musicPick(); } };
  window.addEventListener('pointerdown', musKick, true); window.addEventListener('keydown', musKick, true);
  window.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') musKick(); }, true);
  let lastWipeCover = 0, lastWipeTitle = replayTitle;
  let netstatAt = 0, pingAt = 0, lastFpsText = '', lastPingText = '', lastPingCls = '';
  function updateNetstat(force) {
    const now = performance.now();
    if ((room.role === 'host' && room.links.size) || (room.role === 'guest' && room.code)) {
      if (now - pingAt >= 2000) { pingAt = now; rooms.ping(); }
    }
    const on = opts.netstat !== 'off';
    show('netstat', on);
    if (!on) return;
    if (!force && now - netstatAt < 250) return;
    netstatAt = now;
    const fpsText = Math.round(fps) + ' FPS';
    const p = room.ping;
    const via = room.transport === 'local' ? ' 本地' : room.hostPath ? ' P2P·局域网' : room.direct ? (room.transport === 'p2p' ? ' P2P·强制直连' : room.transport ? ' 直连中…' : '')
      : room.transport === 'p2p' ? (room.route === 'turn' ? ' P2P/TURN' + netRelayProto(room.relayProto) : ' P2P') : room.transport === 'relay' ? ' 中继' : '';
    const ice = room.transport === 'p2p' && Number.isFinite(room.iceRtt) ? ' · ICE ' + room.iceRtt + 'ms' : '';
    const pingText = (p != null ? 'PING ' + p + 'ms' : 'PING --') + via + ice;
    const pingCls = p == null ? '' : p < 60 ? 'good' : p < 120 ? 'warn' : 'bad';
    if (fpsText !== lastFpsText) { $('netstat-fps').textContent = fpsText; lastFpsText = fpsText; }
    if (pingText !== lastPingText) { $('netstat-ping').textContent = pingText; lastPingText = pingText; }
    if (pingCls !== lastPingCls) { $('netstat-ping').className = pingCls; lastPingCls = pingCls; }
    const sync = $('netstat-sync'), withSync = room.active && room.role === 'guest' && netArrivals.length > 1;
    show('netstat-sync', withSync);
    if (withSync) {
      while (netArrivals.length > 2 && now - netArrivals[1] > 2000) netArrivals.shift();
      const times = netArrivals, age = now - times.at(-1);
      let maxGap = age;
      for (let i = 1; i < times.length; i++) maxGap = Math.max(maxGap, times[i] - times[i - 1]);
      const hz = Math.round((times.length - 1) * 1000 / Math.max(1, now - times[0]));
      const text = '同步 ' + hz + '/s · 最长 ' + Math.round(maxGap) + 'ms';
      if (sync.textContent !== text) sync.textContent = text;
      sync.className = maxGap >= 140 ? 'warn' : '';
    }
  }
  let heardTeam = new Map(), teamPlayers, quietTeamAt = -Infinity;
  function playTeamAsk() {
    const five = screen === 'play5' && G.mode === 't5';
    const playing = () => five ? screen === 'play5' && G.mode === 't5' : screen === 'play' && G.mode === 't3';
    if (!playing()) return;
    const players = G.players;
    if (teamPlayers !== players) { teamPlayers = players; heardTeam.clear(); quietTeamAt = -Infinity; }
    const silent = () => paused || G.intro || G.replay || PH.tapeView?.open || PH.managerCutin?.active || five && PH.render5?.rpl?.on;
    if (silent()) {
      const s = five ? PH.T5.T : G;
      quietTeamAt = Math.max(quietTeamAt, s.teamAsk?.at ?? -1, s.pickAsk?.at ?? -1, s.defCall?.at ?? -1,
        ...(G.courtTalk || []).map(c => c?.at ?? -1));
      return;
    }
    const asking = () => five ? PH.T5.teamAskFor() || PH.T5.defCallFor() :
      PH.T3.teamAskFor(G, localSlot, true) || PH.T3.defCallFor(G, localSlot);
    const talking = () => PH.game.t5.courtTalkFor(G, five ? PH.T5.T.ctl?.id : localSlot);
    let current = asking, ask = current();
    const id = c => c && c.from + ':' + c.to + ':' + c.at;
    const fresh = c => c && c.at > quietTeamAt && heardTeam.get(c.kind) !== id(c);
    if (!fresh(ask)) { current = talking; ask = current(); }
    if (!fresh(ask)) return;
    heardTeam.set(ask.kind, id(ask));
    const valid = () => {
      const c = G.players === players && ask.at > quietTeamAt && playing() && !silent() && current();
      return c?.at === ask.at && c.from === ask.from && c.to === ask.to && c.kind === ask.kind;
    };
    const p = G.players[ask.from];
    if (!p) return;
    const d = PH.game.distHoop(p), three = PH.game.isThree(p.x, p.y) && d < 9.5;
    const open = G.players.every(q => q.off || q.tm === p.tm || Math.hypot(p.x - q.x, p.y - q.y) >= 1.8);
    const x = Math.abs(p.x), elbow = x >= 1.4 && x <= 3.5 && p.y >= 6.8 && p.y <= 8.4;
    const spot = three ? (p.y >= 11.01 ? 'corner' : 'arc') : elbow ? 'elbow' :
      x <= 2.7 && p.y >= 5.6 && p.y <= 8.4 ? 'high' : d < 3.2 && open ? 'seal' : null;
    PH.audio.pickVoice(p.arch.key, ask.kind, valid, { open, spot, from: ask.from, to: ask.to });
  }
  // 客机也用本地按键和插值后的队友位置，不把接球选项广播给其他玩家。
  function passHud3() {
    if (G.mode !== 't3' || screen !== 'play' || paused || aiOn || G.intro || G.replay || G.phase !== 'live') return null;
    const me = G.players[localSlot];
    if (!me?.hasBall || me.off || me.action?.type === 'airPass') return null;
    const keys = PH.input.passKeys3();
    if (!keys) return null;
    const cv = canvas.getBoundingClientRect(), avoid = [];
    for (const id of ['scorebar', 'pc0', 'pc1']) {
      const r = $(id).getBoundingClientRect();
      if (r.width && r.height) avoid.push({ x0: (r.left - cv.left) / scale, x1: (r.right - cv.left) / scale, y1: (r.bottom - cv.top) / scale });
    }
    return { keys, mates: PH.T3.passMates(me), avoid };
  }
  function draw(dt) {
    const courtside = PH.courtside.prepare(screen === 'menu' && !room.role && !PH.tapeView.open);
    if(managerMatch && paused && !PH.audio.paused) PH.managerTalk.clear();
    PH.audio.setPaused(((screen === 'play' || screen === 'play5') && paused) || !!(PH.frontend && PH.frontend.quitting));
    playTeamAsk();
    musicPick();
    updateNetstat(false);
    if (aiOn && !aiAllowed()) aiSet(false);
    show('btn-ai', aiAllowed() && !paused);
    skipUi();
    const replay = currentReplay();
    const progress = screen === 'play' && !paused && !replay ? GM.replayFlow.foulProgress(G.banner) : 1;
    const foulLabel = progress < 1 ? G.banner.text : '';
    const andOne = replay?.q?.andOne;
    const title = foulLabel || replayTitle;
    const cover = foulLabel ? GM.replayFlow.wipeCover(progress) : GM.replayFlow.cover(replay);
    if (cover !== lastWipeCover) { replayWipe.style.setProperty('--cover', cover); lastWipeCover = cover; }
    if (title !== lastWipeTitle) { wipeTitle.textContent = title; lastWipeTitle = title; }
    show('replay-badge', !!replay?.view && !paused && !PH.tapeView.open);
    if (PH.tapeView.open) { PH.tapeView.render(dt); return; }
    // Keep the last frame on screen until the wipe covers the change in position.
    if (!paused && (foulLabel && progress < 0.5 || andOne && replay.wipeIn < 0.5)) return;
    if (screen === 'play5') { PH.render5.render(PH.T5.T, manual ? 0.05 : 1 / Math.max(30, fps)); hud5(); cutin(); return; }
    let oopLead = 0, impactLead = 0;
    if (room.role === 'guest' && room.active) {
      const now = performance.now();
      applyGuestInterp(now);
      if (!paused && netInterp) impactLead = Math.max(0, (now - netInterp.recv) / 1000);
      // 指针从最近一份主机快照往前预测到按键能抵达的时间；起跳判定仍走主机。
      if (G.players[localSlot]?.oopCue?.manual) oopLead = Math.min(0.14, ((room.ping || 0) + Math.min(45, Math.max(0, now - (netInterp?.recv ?? now))) + 16) / 1000);
    }
    if (camPv && screen === 'play') { if (!camOpen || camTab !== 'rp') camPvSet(false); else if (!GM.rpPreview.tick(dt)) camPvSet(true); }
    const score = screen === 'play' && !G.replay?.view && (GM.rimSlowActive(G) || G.fx.actionZoom?.length || G.phase === 'tip') ? $('scorebar') : null;
    const scoreY = score?.offsetHeight ? (score.offsetTop + score.offsetHeight) / scale : 0;
    const halfScore = scoreY ? score.offsetWidth / (2*scale) : 0;
    const impactHud = halfScore ? {x0:R.W/2-halfScore, x1:R.W/2+halfScore, y1:scoreY} : null;
    const oopFocus = !courtside && localAlleyPace() && GM.alleyPace(true) < 1;
    const courtTags = R.render(courtside ? PH.courtside.scene(dt) : G, dt, courtside ? PH.courtside.frameCamera : null, scoreY, oopLead, oopFocus, impactHud, impactLead, matchConfig ? localSlot : 0, passHud3());
    if (courtside) PH.courtside.paint(canvas, dt);
    hud(!!foulLabel, courtTags); cutin(); talkBox();
    const dbg = $('debug');
    if (debug) { dbg.classList.remove('hidden'); dbg.textContent = 'FPS ' + fps.toFixed(0) + ' · ' + G.phase + ' · 进攻 ' + G.off + ' · 球 ' + G.ball.state + (G.mode === 't3' && PH.T3?.T.on ? ' · 模式 ' + PH.T3.modes().map((x) => x.name + ' ' + x.label + ' ' + Math.round(x.P[x.m] * 100) + '%').join(' / ') : ''); } else dbg.classList.add('hidden');
  }

  let ciSeq = 0;
  // 开场对话框：G.intro 当前这句台词逐字打出，左右按队伍站边
  let talkLine = null, talkPair = null;
  function talkBox() {
    const I = G.intro, on = screen === 'play' && !!I, L = on && I.li >= 0 ? I.lines[I.li] : null;
    stage.classList.toggle('intro', on); show('talk', !!L);
    if (on) {
      const el = $('intro-skip'), unlock = !!PH.audio?.voiceNeedsGesture?.();
      const tip = unlock ? '点击开启声音 · ' + (hasPad ? 'Start / Esc' : 'Esc') + ' 跳过 ▶▶' :
        hasPad ? 'A / 空格 下一句 · Start / Esc 跳过 ▶▶' : '空格 / 点击 下一句 · Esc 跳过 ▶▶';
      if (el.textContent !== tip) el.textContent = tip;
      el.dataset.unlock = unlock ? '1' : '';
    }
    if (!L) { talkLine = talkPair = null; return; }
    const box = $('talk'), side = (pl) => (pl.tm == null ? pl.id : pl.tm);
    if (talkLine !== L) {
      if (talkPair !== L.pair) {
        talkPair = L.pair;
        for (const id of talkPair) { const q = G.players.find((z) => z.id === id); portrait($(side(q) === 1 ? 'talk-fr' : 'talk-fl'), q.arch, q.team, q); }
      }
      const p = G.players.find((q) => q.id === L.id);
      talkLine = L; $('talk-name').textContent = p.arch.full;
      box.style.setProperty('--tc', p.team.css); box.classList.toggle('sp-r', side(p) === 1); box.classList.toggle('sp-l', side(p) !== 1);
      box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
    }
    // 字幕有自己的起笔时间；配音醒来只启动手势和读秒，不让已经显示的字退回去。
    const n = L.done ? L.t.length : Math.min(L.t.length, Math.max(1, Math.floor((G.time - (L.textAt ?? I.lt)) * 30)));
    $('talk-text').textContent = L.t.slice(0, n); box.classList.toggle('done', n >= L.t.length);
  }
  $('talk').addEventListener('pointerdown', (e) => { e.stopPropagation(); if (G.intro?.waitPeers && room.role === 'host' && G.mode !== 't3') GM.introEnd(); else if (skipScene()) skipPress(); else GM.introPress(); });
  // 联机 3V3 片头以连接编号去重。未到半数继续正常播放，不把一张票当作本机播放结束。
  const SKIP = { scene: '', votes: new Set(), n: 0, need: 2, mine: false, endIn: 0, resend: 0, ack: false, seq: 0 };
  function skipScene() {
    if (screen !== 'play' || !matchConfig || !room.active || PH.tapeView.open) return '';
    if (matchConfig.mode === 't3') return G.intro ? 'intro' : '';
    if (matchConfig.mode !== 'online') return '';
    return G.intro ? 'intro' : G.replay ? 'replay' : '';
  }
  function skipReset(sc = '') {
    const humans = matchConfig?.slots?.filter(s => s.role === 'human' || s.role === 'remote').length || 1;
    const need = sc && matchConfig.mode === 't3' ? Math.max(1, Math.ceil(humans / 2)) : 2;
    Object.assign(SKIP, { scene: sc, n: 0, need, mine: false, endIn: 0, resend: 0, ack: false, seq: 0 });
    SKIP.votes.clear();
  }
  function skipSync() {
    const sc = skipScene();
    if (sc !== SKIP.scene) skipReset(sc);
    return sc;
  }
  function skipPress() {
    const sc = skipSync(); if (!sc || SKIP.mine) return;
    SKIP.mine = true;
    if (room.role === 'host') skipVote({ scene: sc, round: matchConfig.introRound }, 0);
    else {
      if (matchConfig.mode !== 't3') SKIP.n = Math.max(SKIP.n, 1);
      rooms.skip(sc, matchConfig.introRound);
    }
  }
  function updateRoomVotes() {
    if (room.role !== 'host' || skipSync() !== 'intro' || matchConfig.mode !== 't3') return;
    for (const id of SKIP.votes) if (id !== 0 && !room.links.has(id)) SKIP.votes.delete(id);
    SKIP.need = Math.ceil((1 + room.links.size) / 2);
    SKIP.n = SKIP.votes.size;
    const passed = SKIP.n >= SKIP.need;
    rooms.broadcast({ type: 'skip', scene: 'intro', round: matchConfig.introRound, seq: ++SKIP.seq,
      n: SKIP.n, need: SKIP.need, voters: [...SKIP.votes], passed });
    if (passed) GM.introEnd();
  }
  function skipVote(msg, slot) {
    const sc = skipSync(); if (!sc || !msg || msg.scene !== sc) return;
    if (matchConfig.mode === 't3') {
      if (msg.round !== matchConfig.introRound) return;
      if (room.role === 'host') {
        if (slot !== 0 && !room.links.has(slot)) return;
        SKIP.votes.add(slot); updateRoomVotes();
      } else {
        if (!Number.isSafeInteger(msg.seq) || msg.seq <= SKIP.seq || !Number.isInteger(msg.need) ||
            msg.need < 1 || msg.need > 3 || !Array.isArray(msg.voters)) return;
        SKIP.seq = msg.seq; SKIP.need = msg.need; SKIP.n = msg.voters.length;
        SKIP.ack = msg.voters.includes(roomSlot);
        if (msg.passed && SKIP.n >= SKIP.need) GM.introEnd();
      }
      return;
    }
    if (room.role !== 'host') { SKIP.n = Math.max(SKIP.mine ? 1 : 0, Math.min(2, msg.n | 0)); return; }
    SKIP.votes.add(slot); SKIP.n = Math.min(2, SKIP.votes.size);
    rooms.broadcast({ type: 'skip', scene: sc, n: SKIP.n });
    if (SKIP.n >= 2 && !SKIP.endIn) SKIP.endIn = 24;
  }
  function skipTick() {
    const sc = skipSync(); if (!sc) return;
    if (room.role === 'guest') {
      if (SKIP.mine && !SKIP.ack && SKIP.n < SKIP.need && ++SKIP.resend % 30 === 0) rooms.skip(sc, matchConfig.introRound);
      return;
    }
    if (SKIP.endIn && --SKIP.endIn === 0) { if (sc === 'intro') GM.introEnd(); else G.replay.skip = true; }
  }
  function skipUi() {
    const sc = skipSync(), el = $('skipvote');
    stage.classList.toggle('vote', !!sc); show('skipvote', !!sc);
    if (!sc) return;
    const t3 = matchConfig.mode === 't3', cls = 's' + SKIP.n;
    const state = [sc, t3, SKIP.n, SKIP.need, SKIP.mine].join(':');
    if (el.dataset.s === state) return;
    el.dataset.s = state; el.className = cls;
    $('skipvote-label').textContent = t3 ? (SKIP.mine ? '已投跳过' : '投票跳过') : '跳过';
    $('skipvote-n').textContent = SKIP.n + '/' + SKIP.need;
    el.classList.toggle('team-vote', t3);
    el.style.setProperty('--vote-progress', 100 * SKIP.n / SKIP.need + '%');
  }
  $('skipvote').addEventListener('pointerdown', (e) => { e.stopPropagation(); if (skipScene()) skipPress(); });
  $('intro-skip').addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.currentTarget?.dataset.unlock === '1') { PH.audio.ensure(); return; } if (G.mode === 't3' && skipScene()) skipPress(); else GM.introEnd(); });
  function cutin() {
    const c = G.cutin, el = $('cutin');
    for (let i = 0; i < 2; i++) { const pl = G.players[i], n = $('n' + i); if (n && pl) n.classList.toggle('skr', !!(pl.sk && pl.sk.hint === 'ready')); }
    if (!c || (G.mode === 'demo' && screen !== 'play5') || (screen !== 'play' && screen !== 'tips' && screen !== 'play5')) { if (!el.classList.contains('hidden')) el.classList.add('hidden'); return; }
    if (c.seq === ciSeq) { if (PH.ci) PH.ci.frame(c, el, screen); return; }   // V3.9o 半屏面板：每帧按游戏时间驱动
    ciSeq = c.seq; const pl = G.players[c.pid];
    el.style.setProperty('--tc', c.col); el.classList.toggle('right', screen === 'play5' || G.mode === 't3' ? pl.tm === 1 : c.pid === 1);
    el.querySelector('.ci-name').textContent = c.full;
    el.querySelector('.ci-skill').textContent = c.skill;
    el.querySelector('.ci-en').textContent = c.en;
    const PF = portrait($('ci-face'), pl.arch, pl.team, pl);
    { const ec = $('ci-eyes'), x = ec.getContext('2d'), k = 4, y0 = (PF.eyeY - 3.2) * k; x.imageSmoothingEnabled = false; x.clearRect(0, 0, 160, 72); x.drawImage($('ci-face'), 4 * k, y0, 24 * k, 7.2 * k, 0, 0, 160, 48);
      x.fillStyle = 'rgba(0,0,0,0)'; }
    el.classList.remove('hidden'); el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    el.querySelectorAll('.ci-band,.ci-lines').forEach((e) => { e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; });
    if (PH.ci) PH.ci.frame(c, el, screen);
  }
  window.advanceTime = function (ms) { manual = true; const n = Math.max(1, Math.round(ms / (1000 / 60))); step(n); draw(n * DT); };
  window.resumeRealtime = function () { manual = false; };
  window.render_game_to_text = function () { const o = JSON.parse(GM.toText()); o.screen = screen; if (screen === 'play5') o.t5 = PH.T5.state(); o.paused = paused; o.panelOpen = panelOpen; o.cfg = CFG; return JSON.stringify(o); };
  function syncCircuitView(force) {
    const changed = PH.circuit.sync();
    if ((force || changed) && screen === 'menu' && $('menu').dataset.view === 'circuit') PH.frontend.openCircuit();
  }
  window.addEventListener('storage', (e) => { if (e.key === null || e.key === PH.circuit.storageKey) syncCircuitView(true); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncCircuitView(false);
    syncBackgroundMatch();
    if (document.hidden && !room.active && (screen === 'play' || screen === 'play5')) setPause(true);
  });
  // 手柄识别：浏览器要在手柄上按过任意键才会把它交给网页；按识别顺序分配 手柄 1 = 玩家 1，手柄 2 = 玩家 2
  function padToast(html) {
    const el = $('padtoast'); el.innerHTML = html; show('padtoast', true);
    clearTimeout(padToastT); padToastT = setTimeout(() => show('padtoast', false), 2600);
  }
  function padScan() {
    // 浏览器可能先报告手柄连接，再挂载选人菜单。等提示栏就绪后一起更新连接状态。
    const hint = $('home-hint');
    if (!hint) return;
    const ps = PH.input.pads(), ids = ps.map((gp) => gp.index + ':' + gp.id);
    if (ids.join('|') === padIds.join('|')) return;
    const prev = padIds; padIds = ids; padN = ps.length;
    hasPad = padN > 0;
    hint.textContent = hasPad ? '↑↓ 选择　A 确认　B 返回　LB 设置　RB 球场' : '↑ ↓ 选择　　回车 确认';
    const gained = ids.findIndex((id) => !prev.includes(id)), lost = prev.length > ids.length;
    if (gained >= 0) padToast('<b>手柄 ' + (gained + 1) + '</b> 已连接 · 控制玩家 ' + (gained + 1) + (padN === 1 ? '　第 2 个手柄按任意键即可加入' : ''));
    else if (lost) padToast('手柄已断开 · 当前 <b>' + padN + '</b> 个手柄');
    $('padchip').textContent = padN >= 2 ? '手柄 1 · 手柄 2 已连接' : '手柄 1 已连接';
    show('padchip', padN > 0); show('padtag', padN > 0);
    $('padtag').textContent = (padN >= 2 ? '已连接 2 个手柄：手柄 1 = 玩家 1，手柄 2 = 玩家 2；1V1 自动切到本地双人，哪个手柄按键就给哪位玩家选球员。' : '已连接 Xbox 手柄（第 2 个手柄按任意键即可加入本地双人）。') + '十字键 / 左摇杆选择，A 确认，B 返回，LB / RB 切页，右摇杆滚动';
    if (padN >= 2 && prev.length < 2 && screen === 'menu' && $('menu').dataset.view === 'select' && opts.format === 'duel' && opts.opponent === 'cpu' && !room.role) { opts.opponent = '2p'; refreshMenu(); }
  }
  window.addEventListener('gamepadconnected', padScan);
  window.addEventListener('gamepaddisconnected', padScan);

  // 只在普通首页首次进入时播放；与每场比赛的入场对话独立。
  function playOpening(query) {
    if (!opening?.showModal || query.get('opening') === '0') return;
    const requested = query.get('opening') === '1';
    if (!requested) {
      if (query.has('debug') || matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return;
      try { if (sessionStorage.getItem('ph_opening')) return; } catch (_) {}
    }
    const video = opening.querySelector('video'), sound = $('opening-sound');
    if (!video.canPlayType('video/mp4')) return;
    const events = new AbortController(), opts = { signal: events.signal };
    const buffer = $('opening-buffer'), skip = $('opening-skip'), start = $('press-start');
    let timer, labelTimer, lastTime = 0, waiting = false;
    function hideBuffer() {
      clearTimeout(labelTimer);
      waiting = false;
      buffer.hidden = true;
    }
    function showBuffer() {
      if (!waiting) return;
      const ranges = video.buffered;
      const end = ranges.length && ranges.end(ranges.length - 1);
      const percent = video.duration > 0 ? Math.floor(100 * end / video.duration) : 0;
      const text = percent > 0 ? '片头缓冲中 · ' + percent + '%' : '片头加载中…';
      if (buffer.textContent !== text) buffer.textContent = text;
      buffer.hidden = false;
    }
    function waitForVideo() {
      if (waiting || !start.hidden) return;
      waiting = true;
      labelTimer = setTimeout(showBuffer, 700);
    }
    function finish() {
      if (!opening.open) return;
      clearTimeout(timer);
      hideBuffer();
      events.abort();
      cancelAnimationFrame(fadeFrame);
      video.pause();
      video.removeAttribute('src');
      video.removeAttribute('poster');
      video.load();
      opening.classList.remove('title');
      start.hidden = true; opening.close();
      PH.input.clearSys();
      PH.input.flush();
      try { sessionStorage.setItem('ph_opening', '1'); } catch (_) {}
    }
    function enter() {
      if (!opening.open) return;
      finish();
      if (phoneOrientation) fsAuto();
      PH.audio.play('start'); musKick();
    }
    function title() {
      if (!opening.open || !start.hidden) return;
      clearTimeout(timer); hideBuffer(); cancelAnimationFrame(fadeFrame);
      video.pause();
      // 将同一视频停在完整标题帧，避免另一次下载。
      video.currentTime = Math.max(0, video.duration - 1.15);
      opening.classList.add('title');
      start.hidden = false; start.focus({ preventScroll: true });
    }
    function watchdog() {
      if (!start.hidden) return;
      clearTimeout(timer);
      // 普通首访遇到弱网要尽快进菜单。主动点播允许缓冲，只在停滞时退出。
      timer = setTimeout(finish, requested ? 30000 : 5000);
    }
    const level = PH.audio.masterLevel();
    // 跟随片头时间，首包等待和中途缓冲不会消耗淡入。重新开声时也留一个短渐强。
    let fadeFrame, unmutedAt = -1, autoMuted = false;
    function ease(x) {
      const t = Math.max(0, Math.min(1, x));
      return t * t * (3 - 2 * t);
    }
    function fadeIn() {
      cancelAnimationFrame(fadeFrame);
      const t = video.currentTime, gain = Math.min(ease(t / 1.8), ease((t - unmutedAt) / .45));
      video.style.opacity = ease((t - .12) / 1.46);
      // 总音量为零时仍保持静音，主动试听才使用备用音量。
      video.volume = (level || .5) * (.1 + .9 * gain);
      if (!video.paused && gain < 1) fadeFrame = requestAnimationFrame(fadeIn);
    }
    function mute(value) {
      video.muted = value;
      sound.textContent = value ? (level ? '开启声音' : '仅本次片头开声') : '静音';
    }
    function play() {
      watchdog();
      waitForVideo();
      const muted = video.muted;
      video.play().catch(error => {
        if (!opening.open || muted !== video.muted) return;
        // 只在有声自动播放被拦时改为静音续播，临时静音不写入偏好。
        if (error.name !== 'NotAllowedError' || muted) return finish();
        autoMuted = true;
        mute(true);
        play();
      });
    }
    function toggleSound() {
      autoMuted = false;
      if (video.muted) {
        unmutedAt = video.currentTime;
        fadeIn();
      }
      mute(!video.muted);
      try {
        if (video.muted) localStorage.setItem('ph_opening_muted', '1');
        else if (level) localStorage.removeItem('ph_opening_muted');
      } catch (_) { /* 存储不可用时仅本次生效 */ }
      if (video.paused) play();
    }
    let savedMute = false;
    try { savedMute = localStorage.getItem('ph_opening_muted') === '1'; } catch (_) {}
    mute(savedMute || level === 0);
    fadeIn();
    video.poster = 'assets/opening-cover.png?v=rivals48-impact5';
    opening.showModal();
    opening.addEventListener('cancel', finish, opts);
    skip.addEventListener('click', enter, opts);
    start.addEventListener('click', enter, opts);
    video.addEventListener('click', () => { if (!start.hidden) enter(); else if (autoMuted) toggleSound(); }, opts);
    sound.addEventListener('click', toggleSound, opts);
    window.addEventListener('keydown', e => {
      e.stopImmediatePropagation();
      if (!start.hidden && !e.ctrlKey && !e.metaKey && !e.altKey && !['Shift','Tab','Control','Meta','Alt'].includes(e.key)) {
        e.preventDefault(); if (!e.repeat) enter(); return;
      }
      if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        if (e.repeat) return;
        if (e.code !== 'Escape' && e.target === sound) toggleSound();
        else enter();
      }
    }, { ...opts, capture: true });
    video.addEventListener('error', finish, opts);
    video.addEventListener('ended', title, opts);
    video.addEventListener('waiting', waitForVideo, opts);
    video.addEventListener('playing', () => { hideBuffer(); fadeIn(); }, opts);
    video.addEventListener('progress', () => {
      if (!buffer.hidden) showBuffer();
      if (requested && waiting) watchdog();
    }, opts);
    video.addEventListener('timeupdate', () => {
      if (video.currentTime <= lastTime) return;
      lastTime = video.currentTime;
      if (!video.paused && video.readyState >= 3) hideBuffer();
      if (video.duration > 0) opening.style.setProperty('--played', video.currentTime / video.duration);
      watchdog();
    }, opts);
    video.src = 'assets/opening.mp4?v=rivals48-classic1';
    play();
  }

  function boot() {
    layout(); R.init(canvas); PH.input.initTouch(document);
    PH.frontend.mount({ opts, room, rooms, get lobby() { return lobby3; }, slot: () => roomSlot, slotLabel: lobbySlotName,
      focusSeat: i => { inlineSlot = i; inlineSide = Number(i >= 3); menuStatus('你的位置 · ' + lobbySlotName(i)); },
      redraw: refreshMenu, status: menuStatus, action: roomAction,
      managerStart:startManager, managerResume, managerForfeit,
      circuitStart: startCircuit, control3: () => control3, setControl3, circuitSlot: () => circuitSlot, setCircuitSlot });
    PH.formView.mount(portrait);
    PH.courtside.attach($('menu'), camShift);
    PD.connect({ attrGroups, teamHints: R5TIP, bList, bHex, listedHeight, BCAT, bustMoves });
    PH.matchSelect.init({ opts, face: portrait, conferences: PK_CONFERENCES, posNames: PK_POSITIONS, playerPositions,
      chosen: kind => kind === 't3' ? lobby3.map(s => s.arch) : kind === 'teams' ? [opts.home, opts.away] : [pickKey(0, null), pickKey(1, null)],
      humanSlot: localControlSlot, slotLabel: lobbySlotName, teamSide: () => control3 === 'team' ? localTeamSide() : null,
      getTarget: kind => kind === 't3' ? inlineSlot ?? localControlSlot() : inlineSide,
      setTarget: (kind, i) => {
        inlineSlot = kind === 't3' ? i : null;
        inlineSide = inlineSlot === null ? i : Number(i >= 3);
        if (kind === 't3') lobbyCard();
      }, dual: dualSelect,
      detail: showPlayerDetail,
      choose: (kind, i, k) => {
        if (kind === 'teams') opts[i ? 'away' : 'home'] = k;
        else if (kind === 't3') setPick(Number(i >= 3), i, k);
        else setPick(i, null, k);
        refreshMenu(); PH.audio.play('ui');
      } });
    initPractice();
    installInlinePicker();
    refreshMenu(); renderHelp(); toMenu();
    requestAnimationFrame(frame);
    PH.tapeView.enter = () => { screen = 'tape'; paused = true; for (const id of ['menu', 'hud', 'hud5', 'pause', 'over', 'over5', 'touch', 'banner', 'train', 'talk', 'cutin']) show(id, false); };
    PH.tapeView.leave = toMenu;
    const query = new URLSearchParams(location.search);
    if ((query.get('menu') === 't3' || query.get('mode') === 'street-circuit') && query.get('brain') === '0') opts.brain = false;
    if (query.has('replay')) PH.tapeView.load(query.get('replay'), Number(query.get('t')) || 0, false);
    else if (query.get('mode') === 'manager' || (['1','0'].includes(query.get('brain')) && !query.has('mode') && !query.has('menu'))) {
      PH.frontend.openManager();
      if (query.get('brain') === '0') PH.managerView.setBrain(false);
    }
    else if (query.get('mode') === 'street-circuit') PH.frontend.openCircuit();
    else if (query.has('menu')) PH.frontend.openLocal(query.get('menu'));
    else {
      if (query.get('form') !== '1') playOpening(query);
      const announce = () => PH.formView.announce(query);
      if (opening?.open) opening.addEventListener('close', announce, { once:true });
      else announce();
    }
  }
  const fontReady = document.fonts && document.fonts.load ? Promise.race([Promise.all([12, 10, 8].map((px) => document.fonts.load(px + "px 'Fusion Pixel " + px + "px Proportional SC'", 'PIXEL 像素斗牛'))), new Promise((r) => setTimeout(r, 2500))]) : Promise.resolve();
  Promise.all([fontReady.catch(() => {}), PH.formView.prepare(window.formRequest)]).then(boot);
})();
