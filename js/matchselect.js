// PIXEL HOOPS - 本地选人、选队共用的名单：搜索、筛选和即时换边。
(function () {
  const PH = window.PH, GM = PH.game, $ = id => document.getElementById(id);
  const normal = v => String(v || '').normalize('NFKC').toLowerCase().replace(/[\s·.'’_-]+/g, '');
  const metric = (a, k) => k === 'ovr' ? a.ovr : Math.round(a[k] * 99);
  const sortNames = { ovr: '总评', three: '三分', def: '外防', spd: '速度' };
  const flags = ['P1', 'P2'], playerIndex = new Map(), clubs = new Map();
  let ctx, kind = '', side = 0, lastList = '', portraits;
  let pool = 'LEG', sort = 'ovr', conf = 'all', beforeSearch = null;
  let playerQ = '', teamQ = '';
  const positions = new Set();
  const duel = () => kind === 'duel';
  const sides = () => duel() ? [ctx.opts.arch0, ctx.opts.arch1] : [ctx.opts.home, ctx.opts.away];
  function sideNames() {
    return duel() ? (ctx.opts.mode === '2p' ? ['玩家 1', '玩家 2'] : ['我方', '对手']) : ['主队', '客队'];
  }
  const nameOf = k => duel() ? GM.ARCH[k]?.name || '随机球星' : GM.NBA[k].name;
  function put(id, value) { const el = $(id); if (el.textContent !== value) el.textContent = value; }
  function paint(cv) {
    const a = GM.ARCH[cv.dataset.portrait]; if (a) ctx.face(cv, a, GM.TEAMS[0]);
  }
  function teamInfo(ab) {
    if (!clubs.has(ab)) {
      const t = GM.NBA[ab], five = PH.T5.lineup(ab).start.map(k => GM.ARCH[k]);
      clubs.set(ab, { name: t.name, city: t.city, overall: Math.round(five.reduce((s, a) => s + a.ovr, 0) / five.length),
        fields: [ab, t.city, t.name, t.city + t.name, ...five.flatMap(a => [a.name, a.full, a.key])].map(normal) });
    }
    return clubs.get(ab);
  }
  function results() {
    const query = normal(duel() ? playerQ : teamQ);
    if (duel()) return GM.ROSTER.filter(k => {
      const a = GM.ARCH[k];
      return (pool === 'all' || (pool === 'rook' ? a.tier === 'rook' : a.team === pool)) &&
        (!positions.size || ctx.playerPositions(a).some(p => positions.has(p))) && (!query || playerIndex.get(k).some(f => f.includes(query)));
    }).sort((a, b) => metric(GM.ARCH[b], sort) - metric(GM.ARCH[a], sort) || GM.ARCH[b].ovr - GM.ARCH[a].ovr);
    const teams = conf === 'all' ? PH.T5.teamList() : ctx.conferences[conf === 'east' ? '东部' : '西部'];
    return teams.filter(k => !query || teamInfo(k).fields.some(f => f.includes(query)));
  }
  function tile(k) {
    const a = duel() ? GM.ARCH[k] : teamInfo(k);
    const sub = duel() ? ((GM.NBA[a.team]?.name || '') + ' · ' + a.pos) : a.city + ' · ' + k;
    return '<button type="button" class="ma-tile" data-ma-pick="' + k + '"' + (duel() ? '' : ' data-testid="tp-' + k + '"') + '>' +
      (duel() ? '<canvas aria-hidden="true" width="32" height="32" data-portrait="' + k + '"></canvas>' : '<img src="assets/teams/' + k + '.svg" alt="">') +
      '<span class="ma-tile-name"><b>' + a.name + '</b><small>' + sub + '</small></span>' +
      '<span class="ma-value"><strong>' + (duel() ? metric(a, sort) : a.overall) + '</strong><small>' + (duel() ? sortNames[sort] : '总评') + '</small></span>' +
      '<span class="ma-mark"></span></button>';
  }
  function mark() {
    const picked = sides(), labels = sideNames(), both = duel() && ctx.dual();
    for (const btn of $('ma-list').querySelectorAll('[data-ma-pick]')) {
      const k = btn.dataset.maPick, h = picked[0] === k, a = picked[1] === k, i = picked[side] === k, locked = !duel() && picked[1 - side] === k;
      btn.classList.toggle('is-home', h); btn.classList.toggle('is-away', a);
      btn.setAttribute('aria-pressed', String(i)); btn.disabled = locked;
      btn.querySelector('.ma-mark').textContent = h && a ? '双方' : h ? labels[0] : a ? labels[1] : '';
      btn.title = (duel() ? GM.ARCH[k].full : GM.NBA[k].city + GM.NBA[k].name) + (locked ? ' · 已被' + labels[1 - side] + '选用' : '');
    }
    for (let i = 0; i < 2; i++) {
      const b = $('ma-targets').children[i], card = $((duel() ? 'pick' : 'team') + i);
      const who = nameOf(picked[i]), s = (duel() ? flags[i] : i ? 'AWAY' : 'HOME');
      const html = '<small>' + s + '</small><b>' + labels[i] + '</b><span>' + who + '</span>';
      if (b.innerHTML !== html) b.innerHTML = html;
      b.setAttribute('aria-label', '为' + labels[i] + '选择' + (duel() ? '球员' : '球队') + '，当前为' + who);
      b.setAttribute('aria-pressed', String(i === side));
      card.classList.toggle('ma-editing', i === side); card.setAttribute('aria-pressed', String(i === side));
    }
    $('ma-desk').dataset.side = side ? 'away' : 'home';
    const press = (id, sel, on) => $(id).querySelectorAll(sel).forEach(b => b.setAttribute('aria-pressed', String(on(b))));
    press('ma-pool', 'button', b => b.dataset.pool === pool);
    press('ma-pos', 'button', b => b.dataset.position ? positions.has(b.dataset.position) : !positions.size);
    press('ma-team-filters', 'button', b => b.dataset.conf === conf);
    $('ma-team-filter').value = pool in GM.NBA && pool !== 'LEG' ? pool : '';
    $('ma-sort').value = sort;
    $('ma-clear').hidden = !(duel() ? playerQ : teamQ);
    $('ma-detail').hidden = !duel() || picked[side] === 'random';
    $('ma-random').hidden = !duel() || !side;
    $('ma-random').setAttribute('aria-pressed', String(picked[1] === 'random'));
    put('ma-current', both ? '双手柄 · 各自确认自己的球员' : duel() ? '正在为' + labels[side] + '选人' :
      nameOf(picked[0]) + ' 对 ' + nameOf(picked[1]) + ' · 四节，每节 ' + Math.round(ctx.opts.qlen / 60) + ' 分钟');
  }
  function draw() {
    if (!kind) return;
    const q = duel() ? playerQ : teamQ;
    if ($('ma-search').value !== q) $('ma-search').value = q;
    const key = JSON.stringify(duel() ? [kind, q, pool, [...positions], sort] : [kind, q, conf]);
    if (key !== lastList) {
      const list = $('ma-list'), items = results();
      list.classList.toggle('ma-featured', duel() && pool === 'LEG' && !normal(q) && !positions.size);
      const focused = document.activeElement?.closest('#ma-list [data-ma-pick]')?.dataset.maPick;
      const cursors = ['pf','pf2'].map(c => list.querySelector('.' + c)?.dataset.maPick);
      if (portraits) portraits.disconnect();
      list.innerHTML = items.length ? items.map(tile).join('') : '<div class="ma-empty"><b>没有找到' + (duel() ? '球员' : '球队') + '</b><button type="button" data-ma-reset>清除搜索和筛选</button></div>';
      list.scrollTop = 0;
      list.querySelectorAll('canvas').forEach(cv => portraits ? portraits.observe(cv) : paint(cv));
      lastList = key;
      for (let i = 0; i < 2; i++) if (cursors[i]) list.querySelector('[data-ma-pick="' + cursors[i] + '"]')?.classList.add(i ? 'pf2' : 'pf');
      if (focused) list.querySelector('[data-ma-pick="' + focused + '"]')?.focus({ preventScroll: true });
      put('ma-count', String(items.length).padStart(2, '0') + (duel() ? ' 名球员' : ' 支球队'));
    }
    mark();
  }
  function target(i, reveal) {
    if (!kind) return;
    side = i ? 1 : 0; if (duel()) ctx.setSide(side);
    draw();
    if (reveal) {
      const b = $('ma-targets').children[side]; b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest' });
    }
  }
  function sync(type) {
    if (!ctx) return;
    if (!type) { kind = ''; lastList = ''; return; }
    if (kind !== type) {
      kind = type; side = 0; if (duel()) ctx.setSide(side);
      playerQ = teamQ = ''; pool = 'LEG'; positions.clear(); conf = 'all'; beforeSearch = null; sort = 'ovr'; lastList = '';
      put('ma-title', duel() ? '球员名单' : '球队名单'); put('ma-kicker', duel() ? 'PLAYER SELECT' : 'TEAM SELECT');
      const label = duel() ? '搜球员、球队或简称' : '搜球队、城市、简称或首发球员';
      $('ma-search').placeholder = label; $('ma-search').setAttribute('aria-label', label);
      $('ma-list').setAttribute('aria-label', duel() ? '可选球员' : '可选球队');
    }
    if (duel()) side = ctx.getSide();
    draw();
  }
  function init(context) {
    ctx = context;
    for (const k of GM.ROSTER) { const a = GM.ARCH[k]; playerIndex.set(k, [a.name, a.full, a.key, a.team, GM.NBA[a.team]?.name].map(normal)); }
    $('ma-team-filter').innerHTML = '<option value="">按球队筛选</option>' + Object.entries(ctx.conferences).map(([n, l]) =>
      '<optgroup label="' + n + '">' + l.map(k => '<option value="' + k + '">' + GM.NBA[k].name + ' · ' + k + '</option>').join('') + '</optgroup>').join('');
    $('ma-pos').innerHTML = '<button type="button" data-position="">全部位置</button>' + Object.entries(ctx.posNames).map(([k,n]) =>
      '<button type="button" data-position="' + k + '" title="' + n + '" aria-label="' + n + '">' + k + '</button>').join('');
    if (window.IntersectionObserver) portraits = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) { paint(e.target); portraits.unobserve(e.target); }
    }, { root: $('ma-list'), rootMargin: '90px' });
    $('ma-search').addEventListener('input', e => {
      if (!kind) return;
      const value = e.target.value;
      if (duel()) {
        if (!playerQ.trim() && value.trim()) { beforeSearch = pool; pool = 'all'; }
        if (playerQ.trim() && !value.trim() && beforeSearch !== null) { pool = beforeSearch; beforeSearch = null; }
        playerQ = value;
      } else teamQ = value;
      draw();
    });
    $('ma-sort').onchange = e => { sort = e.target.value; draw(); };
    $('ma-team-filter').onchange = e => { pool = e.target.value || 'all'; beforeSearch = null; draw(); };
    $('ma-desk').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || b.disabled || !kind) return;
      if (b.hasAttribute('data-ma-side')) { target(+b.dataset.maSide, false); return; }
      if (b.hasAttribute('data-ma-pick')) {
        const i = duel() ? ctx.getSide() : side, k = b.dataset.maPick;
        if (!duel() && k === sides()[1 - i]) return;
        side = i; ctx.choose(kind, i, k); return;
      }
      if (b.id === 'ma-random') { if (duel() && side === 1) ctx.choose(kind, 1, 'random'); return; }
      if (b.id === 'ma-detail') { if (duel()) ctx.detail(side); return; }
      if (b.id === 'ma-clear') {
        $('ma-search').value = ''; $('ma-search').dispatchEvent(new Event('input')); $('ma-search').focus(); return;
      }
      if (b.hasAttribute('data-pool')) { pool = b.dataset.pool; beforeSearch = null; }
      else if (b.hasAttribute('data-position')) { const p = b.dataset.position; if (!p) positions.clear(); else if (positions.has(p)) positions.delete(p); else positions.add(p); }
      else if (b.hasAttribute('data-conf')) conf = b.dataset.conf;
      else if (b.hasAttribute('data-ma-reset')) { playerQ = teamQ = ''; pool = 'all'; beforeSearch = null; positions.clear(); conf = 'all'; $('ma-search').focus(); }
      else return;
      draw();
    });
  }
  PH.matchSelect = { init, sync, target };
})();
