// PIXEL HOOPS - 本地选人、选队共用的名单：搜索、筛选和即时换边。
(function () {
  const PH = window.PH, GM = PH.game, $ = id => document.getElementById(id);
  const normal = v => PH.arcade.normalize(v);
  const metric = (a, k) => k === 'ovr' ? a.ovr : Math.round(a[k] * 99);
  const sortNames = { ovr: '总评', three: '三分', def: '外防', spd: '速度' };
  const flags = ['P1', 'P2'], playerIndex = new Map(), clubs = new Map();
  let ctx, kind = '', side = 0, lastList = '', portraits;
  let pool = 'pro', sort = 'ovr', conf = 'all', beforeSearch = null;
  let playerQ = '', teamQ = '';
  const positions = new Set(), H = PH.history;
  const featured = ('1996CHI 2001LAL 2017GSW 2013MIA 2016CLE 2008BOS 2004DET 2011DAL 1995HOU 2014SAS 1986BOS 1987LAL 2001PHI 1998UTA 2000TOR 1996SEA 1972LAL 1965BOS 1983PHI 1995ORL 2005PHO 2019TOR 2021MIL 2023DEN 2025OKC').split(' ').filter(H.historic);
  const decades = [...new Set([...H.periods.keys()].map(y => Math.floor(y/10)*10))];
  let era = 'best', season = '', club = featured[0], page = 0;
  const classic = () => players() ? pool === 'classic' : conf === 'classic';
  const option = (v,n) => '<option value="' + v + '">' + n + '</option>';
  const years = () => [...H.periods.keys()].filter(y => Math.floor(y/10)*10 === +era);
  const eraTeams = () => era === 'best' ? featured : season ? H.periods.get(+season) : years().flatMap(y => H.periods.get(y));
  function setEra() {
    const ids = eraTeams();
    if (!ids.includes(club)) club = ids[0];
    $('ma-era').value = era;
    $('ma-season').hidden = era === 'best';
    $('ma-season').innerHTML = option('', '全部赛季') + years().map(y => option(y,H.season(y))).join('');
    $('ma-season').value = season;
    $('ma-club').hidden = !players();
    $('ma-club').innerHTML = ids.map(id => option(id, H.describe(id))).join('');
    $('ma-club').value = club;
  }
  // 赛季从实际出场名单检索，不把代表卡的巅峰球队当成该年球队。
  let scope = 'auto', editionNames, clubTerms;
  const fullNames = new Map();
  function findEditions(query) {
    if (!editionNames) {
      editionNames = new Map(GM.ROSTER.map(k => [k, PH.arcade.nameFields(GM.ARCH[k]).map(normal).filter(Boolean)]));
      for (const [k, fields] of editionNames) for (const n of fields) {
        if (!fullNames.has(n)) fullNames.set(n, new Set());
        fullNames.get(n).add(k);
      }
      clubTerms = new Map(H.clubIds.map(id => {
        const {city,name,code} = GM.NBA[id];
        return [id, [city,name,city+name,code].map(normal)];
      }));
    }
    // 年份可放在人名或球队前后。两位数使用赛季结束年。
    // 保留 76 人队名、括号里的同名区分年份，以及球员索引后缀。
    const masked = query.replace(/76人|ak47|地表最强175|\(\d{4}\)/g, part => '·'.repeat(part.length));
    const date = !fullNames.has(query) && !editionNames.has(query) && masked.match(/(\d{8}|\d{6}|\d{4}|\d{2})(?:赛季|年)?/);
    const term = date ? query.slice(0,date.index)+query.slice(date.index+date[0].length) : query;
    const exactTeams = new Set();
    for (const [id, terms] of clubTerms) if (terms.includes(term)) exactTeams.add(id);
    // 完整队码 SAS 和人名 Dee Brown 优先，避免把别人的名字片段当成命中。
    const matches = new Map();
    function names(q) {
      if (fullNames.has(q)) return fullNames.get(q);
      if (!matches.has(q)) {
        const partial = new Set();
        for (const [k, fields] of editionNames) {
          if (k === q || fields.some(n => n.includes(q))) partial.add(k);
        }
        matches.set(q, partial);
      }
      return matches.get(q);
    }
    const found = new Map();
    for (const [id, terms] of clubTerms) {
      const year = H.yearOf(id);
      if (date && ![String(year), id.slice(2,4), normal(H.season(year)), String(year-1)+year].includes(date[1])) continue;
      const roster = PH.historyData.clubs[id];
      if (!term || exactTeams.has(id)) { found.set(id, roster); continue; }
      // 铁人、喷气机既是历史队名也是绰号，两类结果都保留。
      if (fullNames.has(term)) {
        const rows = roster.filter(([k]) => fullNames.get(term).has(k));
        if (rows.length) found.set(id, rows);
        continue;
      }
      if (exactTeams.size) continue;
      const candidates = [names(term)];
      for (const t of terms) {
        if (term.startsWith(t)) candidates.push(names(term.slice(t.length)));
        if (term.endsWith(t)) candidates.push(names(term.slice(0,-t.length)));
      }
      if (!players() && terms.some(t => t.includes(term))) found.set(id, roster);
      else {
        const rows = roster.filter(([k]) => candidates.some(set => set.has(k)));
        if (rows.length) found.set(id, rows);
      }
    }
    return found;
  }
  function classicResults(query) {
    const found = findEditions(query);
    const matches = [], local = [];
    for (const [id, rows] of found) for (const row of rows) {
      const info = H.editionPreview(GM.ARCH,id,row,sort);
      if (positions.size && !ctx.playerPositions(info).some(p => positions.has(p))) continue;
      matches.push(info);
      if (id === club) local.push(info);
    }
    const here = scope === 'local' || (scope === 'auto' && local.length > 0);
    put('ma-local', H.yearOf(club) + GM.NBA[club].name + ' · ' + local.length);
    put('ma-archive', '所有赛季 · ' + matches.length);
    $('ma-local').setAttribute('aria-pressed', String(here));
    $('ma-archive').setAttribute('aria-pressed', String(!here));
    return (here ? local : matches).sort((a,b) => metric(b,sort)-metric(a,sort) || b.ovr-a.ovr).map(x=>x.key);
  }
  const bySignature = () => pool.startsWith('skill-');
  const legendary = () => pool === 'LEG' || bySignature();
  function member(a) {
    if (bySignature()) return H.legend(a) && H.legendGroup(a)===pool.slice(6);
    switch (pool) {
      case 'pro': return H.active(a);
      case 'rook': return PH.arcade.rookie(a);
      case 'LEG': return H.legend(a);
      case '75': return H.top.has(a.key);
      case 'all': case 'classic': return true;
      default: return a.team === pool;
    }
  }
  const duel = () => kind === 'duel';
  const trio = () => kind === 't3';
  const players = () => kind !== 'teams';
  const sides = () => ctx.chosen(kind);
  function sideNames() {
    if (trio()) return sides().map((_, i) => ctx.slotLabel(i));
    if (kind === 'train') return ['自己', '陪练'];
    return duel() ? (ctx.opts.mode === '2p' ? ['玩家 1', '玩家 2'] : ['我方', '对手']) : ['主队', '客队'];
  }
  const nameOf = k => players() ? GM.ARCH[k]?.full || '随机球星' : H.historic(k) ? H.season(H.yearOf(k))+' '+GM.NBA[k].name : GM.NBA[k].name;
  function put(id, value) { const el = $(id); if (el.textContent !== value) el.textContent = value; }
  function paint(cv) {
    const a = GM.ARCH[cv.dataset.portrait]; if (a) ctx.face(cv, a, GM.TEAMS[0]);
  }
  function teamInfo(ab) {
    if (!clubs.has(ab)) {
      const t = GM.NBA[ab], five = PH.T5.lineup(ab).start.map(k => GM.ARCH[k]);
      clubs.set(ab, { name: t.name, city: t.city, season: t.year && H.season(t.year), overall: Math.round(five.reduce((s, a) => s + a.ovr, 0) / five.length),
        fields: [ab, t.city, t.name, t.city + t.name, ...five.flatMap(a => [a.name, a.full, a.key, PH.arcade.english(a)])].map(normal) });
    }
    return clubs.get(ab);
  }
  function results() {
    const query = normal(players() ? playerQ : teamQ);
    if (players() && classic() && query) return classicResults(query);
    if (players()) return (classic() ? H.eraRoster(club) : GM.ROSTER).filter(k => {
      const a = GM.ARCH[k];
      return member(a) &&
        (!positions.size || ctx.playerPositions(a).some(p => positions.has(p))) && (!query || playerIndex.get(a.baseKey || k).some(f => f.includes(query)));
    }).sort((a, b) => metric(GM.ARCH[b], sort) - metric(GM.ARCH[a], sort) || GM.ARCH[b].ovr - GM.ARCH[a].ovr);
    if (classic()) return query ? [...findEditions(query).keys()] : eraTeams();
    const teams = conf === 'all' ? PH.T5.teamList() : ctx.conferences[conf === 'east' ? '东部' : '西部'];
    return teams.filter(k => !query || teamInfo(k).fields.some(f => f.includes(query)));
  }
  function tile(k) {
    const a = players() ? GM.ARCH[k] : teamInfo(k);
    const sub = players() && legendary() ? a.skill.name+' · '+a.pos :
      players() ? ((H.title(a) || GM.NBA[a.team]?.name || (a.team === 'FA' ? '离队球员' : '')) + ' · ' + a.pos) : (a.season || k) + ' · ' + a.city;
    return '<button type="button" class="ma-tile ' + PH.vcl(players() ? a.ovr : a.overall) + '" data-ma-pick="' + k + '"' + (players() ? '' : ' data-testid="tp-' + k + '"') + '>' +
      (players() ? '<canvas aria-hidden="true" width="32" height="32" data-portrait="' + k + '"></canvas>' : H.emblem(k)) +
      '<span class="ma-tile-name"><b>' + (players() ? a.full : a.name) + '</b><small>' + sub + '</small></span>' +
      '<span class="ma-value ' + PH.vcl(players() ? metric(a, sort) : a.overall) + '"><strong>' + (players() ? metric(a, sort) : a.overall) + '</strong><small>' + (players() ? sortNames[sort] : '总评') + '</small></span>' +
      '<span class="ma-mark"></span></button>';
  }
  function mark() {
    const picked = sides(), labels = sideNames(), both = duel() && ctx.dual();
    const left = trio() ? picked.slice(0, 3) : picked.slice(0, 1), right = picked.slice(left.length);
    const badges = trio() ? ['蓝队', '红队'] : labels;
    for (const btn of $('ma-list').querySelectorAll('[data-ma-pick]')) {
      const k = btn.dataset.maPick, h = left.includes(k), a = right.includes(k), i = picked[side] === k, locked = !players() && picked[1 - side] === k;
      btn.classList.toggle('is-home', h); btn.classList.toggle('is-away', a);
      btn.setAttribute('aria-pressed', String(i)); btn.disabled = locked;
      const mark = btn.querySelector('.ma-mark'), tag = h && a ? '双方' : h ? badges[0] : a ? badges[1] : '';
      if (mark.textContent !== tag) mark.textContent = tag;
      btn.title = (players() ? GM.ARCH[k].full : H.historic(k) ? H.describe(k) : GM.NBA[k].city + GM.NBA[k].name) + (locked ? ' · 已被' + labels[1 - side] + '选用' : '');
    }
    for (let i = 0; i < picked.length; i++) {
      const card = $((trio() ? 'pick3-' : players() ? 'pick' : 'team') + i);
      card.classList.toggle('ma-editing', i === side); card.setAttribute('aria-pressed', String(i === side));
      if (!trio()) {
        const b = $('ma-targets').children[i], who = nameOf(picked[i]), s = duel() ? flags[i] : i ? 'AWAY' : 'HOME';
        const html = (kind === 'train' ? '' : '<small>' + s + '</small>') + '<b>' + labels[i] + '</b><span>' + who + '</span>';
        if (b.innerHTML !== html) b.innerHTML = html;
        b.setAttribute('aria-label', '为' + labels[i] + '选择' + (players() ? '球员' : '球队') + '，当前为' + who);
        b.setAttribute('aria-pressed', String(i === side));
      }
    }
    const human = trio() ? ctx.humanSlot() : 0, team = trio() ? ctx.teamSide() : null;
    if (trio()) {
      put('ma-seat-label', '正在更换 · ' + labels[side]);
      put('ma-seat-player', nameOf(picked[side]));
      $('ma-desk').dataset.control = (team ?? Number(human >= 3)) ? 'away' : 'home';
    }
    $('ma-desk').dataset.side = side >= (trio() ? 3 : 1) ? 'away' : 'home';
    const press = (id, sel, on) => $(id).querySelectorAll(sel).forEach(b => b.setAttribute('aria-pressed', String(on(b))));
    press('ma-pool', 'button', b => b.dataset.pool === (pool === '75' || legendary() ? 'LEG' : pool in GM.NBA && pool !== 'LEG' || pool === 'rook' ? 'pro' : pool));
    press('ma-pos', 'button', b => b.dataset.position ? positions.has(b.dataset.position) : !positions.size);
    press('ma-team-filters', 'button', b => b.dataset.conf === conf);
    const searching = classic() && players() && !!normal(playerQ);
    $('ma-edition-scope').hidden = !searching;
    $('ma-era-tools').hidden = !classic() || searching;
    $('ma-team-filter').hidden = classic();
    $('ma-team-filter').value = bySignature() || pool in GM.NBA || ['FA','rook','75'].includes(pool) ? pool : '';
    $('ma-search').placeholder = classic() ? (players() ? '搜球员、年份或球队，如 麦迪 马刺' : '跨年代搜球员或球队，如 96公牛') : players() && legendary() ? '搜传奇姓名或专属招式' : players() ? '搜中英文名、球队或简称' : '搜球队、城市、简称或首发球员';
    $('ma-search').setAttribute('aria-label', $('ma-search').placeholder);
    $('ma-sort').value = sort;
    $('ma-clear').hidden = !(players() ? playerQ : teamQ);
    $('ma-compare').hidden = !players();
    $('ma-detail').hidden = !players() || picked[side] === 'random';
    $('ma-random').hidden = !duel() || !side;
    $('ma-random').setAttribute('aria-pressed', String(picked[1] === 'random'));
    const foot = trio() ? (team === null ? '主控 · ' + labels[human] + ' · ' + nameOf(picked[human]) : '全队 · ' + badges[team]) :
      kind === 'train' ? (side ? '正在选择陪练' : '正在选择练习球员') :
      both ? '双手柄 · 各自确认自己的球员' : duel() ? '正在为' + labels[side] + '选人' :
        nameOf(picked[0]) + ' 对 ' + nameOf(picked[1]) + ' · 四节，每节 ' + Math.round(ctx.opts.qlen / 60) + ' 分钟';
    put('ma-current', foot);
  }
  function draw() {
    if (!kind) return;
    const q = players() ? playerQ : teamQ;
    if ($('ma-search').value !== q) $('ma-search').value = q;
    if (!classic() || !normal(q)) scope = 'auto';
    const key = JSON.stringify([kind,q,pool,[...positions],sort,conf,era,season,club,scope]);
    if (key !== lastList) page = 0;
    if (key !== lastList || page !== +$('ma-list').dataset.page) {
      const list = $('ma-list'), items = results();
      list.classList.toggle('ma-classic',classic());
      list.classList.toggle('ma-legends', players() && legendary());
      list.classList.toggle('ma-featured', players() && legendary() && !normal(q) && !positions.size);
      const focused = document.activeElement?.closest('#ma-list [data-ma-pick]')?.dataset.maPick;
      const cursors = ['pf','pf2'].map(c => list.querySelector('.' + c)?.dataset.maPick);
      if (portraits) portraits.disconnect();
      const size = items.length <= 550 ? 550 : 150, pages = Math.ceil(items.length / size);
      list.dataset.page = page;
      const pager = pages > 1 ? '<div class="ma-pages"><button type="button" data-step="-1" '+(!page?'disabled':'')+'>上一页</button><span>'+(page+1)+' / '+pages+'</span><button type="button" data-step="1" '+(page+1>=pages?'disabled':'')+'>下一页</button></div>' : '';
      list.innerHTML = items.length ? pager + items.slice(page*size,(page+1)*size).map(tile).join('') + pager : '<div class="ma-empty"><b>没有找到' + (players() ? '球员' : '球队') + '</b><button type="button" data-ma-reset>清除搜索和筛选</button></div>';
      list.scrollTop = 0;
      list.querySelectorAll('canvas').forEach(cv => portraits ? portraits.observe(cv) : paint(cv));
      lastList = key;
      for (let i = 0; i < 2; i++) if (cursors[i]) list.querySelector('[data-ma-pick="' + cursors[i] + '"]')?.classList.add(i ? 'pf2' : 'pf');
      if (focused) list.querySelector('[data-ma-pick="' + focused + '"]')?.focus({ preventScroll: true });
      put('ma-count', String(items.length).padStart(2, '0') + (!players() ? ' 支球队' : classic() && normal(q) ? ' 张赛季卡' : ' 名球员'));
    }
    mark();
  }
  function target(i, reveal) {
    if (!kind || !Number.isInteger(i) || i < 0 || i >= sides().length) return;
    side = i;
    if (players()) ctx.setTarget(kind, side);
    draw();
    if (reveal) {
      const b = trio() ? $('ma-seat') : $('ma-targets').children[side];
      if (!trio()) b.focus({ preventScroll: true });
      b.scrollIntoView({ block: 'nearest' });
    }
  }
  function sync(type) {
    if (!ctx) return;
    if (!type) { kind = ''; lastList = ''; return; }
    if (kind !== type) {
      kind = type; side = trio() ? (ctx.teamSide() === null ? ctx.humanSlot() : ctx.teamSide() * 3) : 0;
      if (players()) ctx.setTarget(kind, side);
      playerQ = teamQ = ''; pool = 'pro'; positions.clear(); conf = 'all'; beforeSearch = null; sort = 'ovr'; lastList = '';
      setEra();
      put('ma-title', players() ? '球员名单' : '球队名单'); put('ma-kicker', players() ? 'PLAYER SELECT' : 'TEAM SELECT');
      const label = players() ? '搜中英文名、球队或简称' : '搜球队、城市、简称或首发球员';
      $('ma-search').placeholder = label; $('ma-search').setAttribute('aria-label', label);
      $('ma-list').setAttribute('aria-label', players() ? '可选球员' : '可选球队');
    }
    if (players()) side = ctx.getTarget(kind);
    draw();
  }
  function init(context) {
    ctx = context;
    for (const k of GM.ROSTER) { const a = GM.ARCH[k]; playerIndex.set(k, PH.arcade.searchFields(a).map(normal)); }
    $('ma-era').innerHTML = option('best','精选阵容') + decades.map(d=>option(d,d+' 年代')).join('');
    $('ma-era').onchange = e => { era=e.target.value; season=''; playerQ=teamQ=''; setEra(); draw(); };
    $('ma-season').onchange = e => { season=e.target.value; playerQ=teamQ=''; setEra(); draw(); };
    $('ma-club').onchange = e => { club=e.target.value; playerQ=''; draw(); };
    const legends = GM.ROSTER.map(k=>GM.ARCH[k]).filter(H.legend);
    const groups = Object.entries(H.legendGroups).map(([group,[label]]) =>
      option('skill-'+group, label+' · '+legends.filter(a=>H.legendGroup(a)===group).length)).join('');
    $('ma-team-filter').setAttribute('aria-label','按球队、名单或传奇专属筛选');
    $('ma-team-filter').innerHTML = '<option value="">球队 / 名单</option><option value="rook">新秀</option><option value="75">NBA 75 周年</option><option value="FA">离队球员</option>' +
      '<optgroup label="传奇专属">'+option('LEG','全部专属')+groups+'</optgroup>' + Object.entries(ctx.conferences).map(([n, l]) =>
      '<optgroup label="' + n + '">' + l.map(k => '<option value="' + k + '">' + GM.NBA[k].name + ' · ' + k + '</option>').join('') + '</optgroup>').join('');
    $('ma-pos').innerHTML = '<button type="button" data-position="">全部位置</button>' + Object.entries(ctx.posNames).map(([k,n]) =>
      '<button type="button" data-position="' + k + '" title="' + n + '" aria-label="' + n + '">' + k + '</button>').join('');
    if (window.IntersectionObserver) portraits = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) { paint(e.target); portraits.unobserve(e.target); }
    }, { root: $('ma-list'), rootMargin: '90px' });
    $('ma-search').addEventListener('input', e => {
      if (!kind) return;
      const value = e.target.value;
      if (players()) {
        if (!classic() && !legendary() && !playerQ.trim() && value.trim()) { beforeSearch = pool; pool = 'all'; }
        if (playerQ.trim() && !value.trim() && beforeSearch !== null) { pool = beforeSearch; beforeSearch = null; }
        if (playerQ !== value) scope = 'auto';
        playerQ = value;
      } else teamQ = value;
      draw();
    });
    $('ma-sort').onchange = e => { sort = e.target.value; draw(); };
    $('ma-team-filter').onchange = e => { pool = e.target.value || 'pro'; beforeSearch = null; draw(); };
    $('ma-desk').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || b.disabled || !kind) return;
      if (b.hasAttribute('data-step')) { page += Number(b.dataset.step); draw(); $('ma-list').querySelector('[data-ma-pick]')?.focus({preventScroll:true}); return; }
      if (b.hasAttribute('data-ma-side')) { target(+b.dataset.maSide, false); return; }
      if (b.hasAttribute('data-ma-pick')) {
        const i = players() ? ctx.getTarget(kind) : side, k = b.dataset.maPick;
        if (!players() && k === sides()[1 - i]) return;
        if (duel() && sides()[i] === k) { ctx.detail(kind, i, b); return; }
        side = i; ctx.choose(kind, i, k); return;
      }
      if (b.id === 'ma-random') { if (duel() && side === 1) ctx.choose(kind, 1, 'random'); return; }
      if (b.id === 'ma-compare' && players()) {
        const keys = sides();
        PH.playerCompare.show([keys[side], ...keys], b);
        return;
      }
      if (b.id === 'ma-detail') { if (players()) ctx.detail(kind, side, b); return; }
      if (b.id === 'ma-clear') {
        $('ma-search').value = ''; $('ma-search').dispatchEvent(new Event('input')); $('ma-search').focus(); return;
      }
      if (b.hasAttribute('data-pool')) { pool = b.dataset.pool; playerQ = ''; beforeSearch = null; setEra(); }
      else if (b.hasAttribute('data-edition-scope')) scope = b.dataset.editionScope;
      else if (b.hasAttribute('data-position')) { const p = b.dataset.position; if (!p) positions.clear(); else if (positions.has(p)) positions.delete(p); else positions.add(p); }
      else if (b.hasAttribute('data-conf')) { conf = b.dataset.conf; teamQ = ''; setEra(); }
      else if (b.hasAttribute('data-ma-reset')) { playerQ = teamQ = ''; pool = 'pro'; beforeSearch = null; positions.clear(); conf = 'all'; $('ma-search').focus(); }
      else return;
      draw();
    });
  }
  PH.matchSelect = { init, sync, target };
})();
