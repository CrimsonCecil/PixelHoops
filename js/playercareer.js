// PIXEL HOOPS - NBA 真实赛季数据和生涯荣誉。
(() => {
  'use strict';
  const PH = (window.PH = window.PH || {}), DB = PH.careerData;
  const fmt = new Intl.NumberFormat('zh-CN');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SPLITS = [['regular', '常规赛'], ['postseason', '季后赛']];
  const MODES = [['avg', '场均'], ['total', '总计']];
  const COLS = [['GP','出场'], ['PTS','得分'], ['REB','篮板'], ['AST','助攻'], ['STL','抢断'], ['BLK','盖帽'], ['FG%','投篮%'], ['3P%','三分%'], ['FT%','罚球%']];
  const SUMMARY = [['PTS','得分'], ['REB','篮板'], ['AST','助攻'], ['GP','出场数']];
  const ALWAYS_TOTAL = new Set(['GP']);
  const GROUPS = ['冠军与奖项', '阵容与全明星', '其他荣誉'];
  const AWARDS = [
    ['NBA Champion', 'NBA 总冠军', 0, 'cup'],
    ['NBA Most Valuable Player', '常规赛 MVP', 0, 'award'],
    ['NBA Finals Most Valuable Player', '总决赛 MVP', 0, 'cup'],
    ['Hall of Fame Inductee', '篮球名人堂', 0, 'hall'],
    ['NBA All-Star', '全明星入选', 1, 'star'],
    ['All-NBA', '最佳阵容', 1, 'list'],
    ['All-Defensive Team', '最佳防守阵容', 1, 'list'],
    ['NBA Defensive Player of the Year', '最佳防守球员', 0, 'award'],
    ['NBA Rookie of the Year', '年度最佳新秀', 0, 'award'],
    ['NBA Most Improved Player', '进步最快球员', 0, 'award'],
    ['NBA Clutch Player of the Year', '年度关键球员', 0, 'award'],
    ['NBA All-Star Most Valuable Player', '全明星赛 MVP', 1, 'star'],
    ['All-Rookie Team', '最佳新秀阵容', 1, 'list'],
    ['NBA Cup Most Valuable Player', 'NBA 杯 MVP', 0, 'cup'],
    ['NBA Cup All-Tournament Team', 'NBA 杯最佳阵容', 1, 'list'],
    ['Eastern Conference Finals Most Valuable Player', '东部决赛 MVP', 0, 'cup'],
    ['Western Conference Finals Most Valuable Player', '西部决赛 MVP', 0, 'cup'],
    ['Olympic Gold Medal', '奥运金牌', 2, 'award'],
    ['Olympic Silver Medal', '奥运银牌', 2, 'award'],
    ['Olympic Bronze Medal', '奥运铜牌', 2, 'award'],
    ['Olympic Appearance', '奥运会参赛', 2, 'star'],
    ['NBA Sportsmanship', 'NBA 体育道德风尚奖', 2, 'award'],
    ['NBA Sporting News Most Valuable Player of the Year', '《体育新闻》年度 MVP', 2, 'award'],
    ['NBA Sporting News Rookie of the Year', '《体育新闻》最佳新秀', 2, 'award'],
    ['IBM Award', 'IBM 奖', 2, 'award'],
    ['NBA Player of the Month', '月最佳球员', 2, 'award'],
    ['NBA Player of the Week', '周最佳球员', 2, 'award'],
    ['NBA Defensive Player of the Month', '月最佳防守球员', 2, 'award'],
    ['NBA Rookie of the Month', '月最佳新秀', 2, 'award'],
  ];
  const GLYPHS = {
    court: '<path d="M2 4h12v8H2zM8 4v8M2 6h2v4H2m12-4h-2v4h2"/><circle cx="8" cy="8" r="2"/>',
    cup: '<path d="M5 2.5h6v5a3 3 0 1 1-6 0zm0 2H2.5V7a2.5 2.5 0 0 0 2.5 2.5m6-5h2.5V7A2.5 2.5 0 0 1 11 9.5M8 10.5v3m-3 0h6"/>',
    award: '<circle cx="8" cy="6.1" r="3.5"/><path d="m5.5 9-1 4.7 3.5-1.3 3.5 1.3-1-4.7"/>',
    hall: '<path d="M2 6l6-4 6 4H2zm1.5 7h9M2 14h12M5 6v7m3-7v7m3-7v7"/>',
    star: '<path d="m8 2 1.65 3.8 4.1.4-3.1 2.75.9 4.05L8 10.87 4.45 13l.9-4.05-3.1-2.75 4.1-.4Z"/>',
    list: '<rect x="3" y="2.5" width="10" height="11"/><path d="M5.5 6h5M5.5 9h4"/>',
  };
  const icon = key => `<svg class="pd-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="square" aria-hidden="true">${GLYPHS[key]}</svg>`;

  function build(key) {
    const a = PH.game?.ARCH[key], base = a?.baseKey || key;
    const p = DB?.players[base];
    const named = new Map(p?.awards || []);
    const awards = AWARDS.filter(([id]) => named.has(id)).map(([id, name, group, glyph]) => {
      const count = named.get(id); named.delete(id); return { name, group, glyph, count };
    }).concat([...named].map(([name, count]) => ({ name, group: 2, glyph: 'award', count })));
    // 优先展示大项与阵容；月奖、周奖等仍保留在完整荣誉里。
    const visible = awards.filter(a => a.group < 2).slice(0, 4);
    if (!visible.length) visible.push(...awards.slice(0, 4));
    return { p, a, base, awards, visible, split: a?.playoffs && p?.postseason ? 'postseason' : 'regular', mode: 'avg', honors: false, allYears: false, teams: new Set() };
  }

  function number(row, key, mode) {
    const v = key === 'GP' ? row?.gp : row?.[mode]?.[key];
    if (v == null) return '—';
    if (key.endsWith('%')) return v.toFixed(1) + '%';
    return mode === 'avg' && !ALWAYS_TOTAL.has(key) ? v.toFixed(1) : fmt.format(v);
  }
  const segmented = (name, values, on, label) => `<div class="pd-career-segment" role="group" aria-label="${label}">${values.map(([id, text]) => `<button type="button" aria-pressed="${id === on}" data-career-action="${name}" data-value="${id}">${text}</button>`).join('')}</div>`;
  const fold = (action, label, expanded, id, value = '') => `<button type="button" class="pd-career-fold" data-career-action="${action}" data-value="${value}" aria-expanded="${expanded}" aria-controls="${id}">${label}<i aria-hidden="true">${expanded ? '−' : '+'}</i></button>`;

  function metrics(state, split) {
    const splitName = SPLITS.find(([key]) => key === state.split)[1];
    const sum = split.career;
    return `<section class="pd-career-metrics" aria-label="生涯数据汇总">
      <header class="pd-career-subhead"><h4>${splitName} · 生涯${state.mode === 'avg' ? '场均' : '总计'}</h4>${sum ? segmented('mode', MODES, state.mode, '得分、篮板和助攻的统计口径') : ''}</header>
      ${sum ? `<div class="pd-career-kpis">${SUMMARY.map(([k, label]) => `<div><span>${label}</span><b>${number(sum, k, state.mode)}</b></div>`).join('')}</div>` : `<p class="pd-career-empty">暂无${splitName}出场数据</p>`}
    </section>`;
  }

  function honorWall(s) {
    const rest = s.awards.filter(a => !s.visible.includes(a));
    const extra = s.honors && rest.length ? GROUPS.map((name, group) => {
      const list = rest.filter(a => a.group === group);
      return list.length ? `<div class="pd-honor-group"><h5>${name}</h5><ul>${list.map(a => `<li><span>${esc(a.name)}</span><b>${a.count} 次</b></li>`).join('')}</ul></div>` : '';
    }).join('') : '';
    return `<section class="pd-honors" aria-label="生涯荣誉">
      <header class="pd-career-subhead"><h4>${icon('cup')} 生涯荣誉 <small>${s.awards.length ? s.awards.length + ' 类' : ''}</small></h4>${rest.length ? fold('honors', s.honors ? '收起荣誉' : `更多荣誉 ${rest.length}`, s.honors, 'pd-awards-extra') : ''}</header>
      ${s.visible.length ? `<div class="pd-honor-wall">${s.visible.map(a => `<article data-honor-group="${a.group}"><span class="pd-honor-icon">${icon(a.glyph)}</span><div><b>${a.count}<small> 次</small></b><span>${esc(a.name)}</span></div></article>`).join('')}</div>` : '<p class="pd-career-empty">NBA 官方档案暂未列出荣誉</p>'}
      <div id="pd-awards-extra"${!s.honors ? ' hidden' : ''}>${extra}</div>
    </section>`;
  }

  function bySeason(rows) {
    const years = new Map();
    for (const row of rows) {
      if (!years.has(row.year)) years.set(row.year, []);
      years.get(row.year).push(row);
    }
    return [...years.values()];
  }
  const cells = (r, mode) => COLS.map(([key]) => `<td${['PTS','REB','AST'].includes(key) ? ' class="pd-season-key"' : ''}>${number(r, key, mode)}</td>`).join('');
  function yearly(s, split) {
    const years = bySeason(split.seasons);
    if (!years.length) return '';
    const modeName = s.mode === 'avg' ? '场均' : '总计';
    const visible = s.allYears ? years : years.slice(0, 4);
    const rows = visible.map(group => {
      const main = group.find(row => row.team === '合计') || group[0];
      const multi = group.length > 1, detailed = s.teams.has(main.year);
      const showActive = s.p.active && main.year === DB.season;
      const included = multi ? group.filter(r => r !== main) : [];
      const team = multi && main.team === '合计' ? '合计' : esc(main.team);
      const lines = detailed ? included.map(r => `<tr class="pd-team-split"><th scope="row"><span class="pd-sr">${esc(r.season)} </span>↳ <b>${esc(r.team)}</b></th>${cells(r, s.mode)}</tr>`).join('') : '';
      return `<tbody id="pd-year-${main.year}"><tr${multi ? ' class="pd-season-trade"' : ''}>
        <th scope="row"><div class="pd-year-line"><span>${esc(main.season)}</span>${showActive ? '<i title="赛季进行中" aria-label="赛季进行中"></i>' : ''}<b>${team}</b>${multi ? fold('season', `${included.length} 队`, detailed, `pd-year-${main.year}`, main.year) : ''}</div></th>${cells(main, s.mode)}
      </tr>${lines}</tbody>`;
    }).join('');
    return `<section class="pd-yearly" aria-label="逐季比赛数据">
      <header class="pd-career-subhead"><h4>逐季数据 <small>${modeName} · ${years.length} 季</small></h4>${years.length > 4 ? fold('years', s.allYears ? '仅看近 4 季' : `展开全部 ${years.length} 季`, s.allYears, 'pd-yearly-data') : ''}</header>
      <div id="pd-yearly-data" class="pd-season-scroll" tabindex="0" role="region" data-nav-scroll-x aria-label="${modeName}赛季表，可横向滚动"><table>
        <thead><tr><th scope="col">赛季 · 球队</th>${COLS.map(([, label]) => `<th scope="col">${label}</th>`).join('')}</tr></thead>${rows}
      </table></div><p class="pd-career-mobilehint">左右滑动查看命中率等数据</p>
    </section>`;
  }

  function archive(s) {
    const H = PH.history;
    const rows = (H.stops.get(s.base) || []).map(id => {
      const [, , , , g, mp, pts, reb, ast, , phase] = PH.historyData.clubs[id].find(r=>r[0] === s.base);
      return {id,g,mp,pts,reb,ast,playoffs:phase==='po'};
    });
    if (!rows.length && s.a.stats) {
      const [g,mp,pts,reb,ast] = s.a.stats;
      rows.push({id:s.a.peakTeam,g,mp,pts,reb,ast});
    }
    const selected = rows.find(r=>r.id === s.a.peakTeam) || rows[0];
    const value = (r,k) => r[k] == null ? '—' : k === 'g' || s.mode === 'total' ? fmt.format(r[k]) : (r[k]/Math.max(r.g,1)).toFixed(1);
    const title = id => H.historic(id) ? H.describe(id) : H.season(H.yearOf(id))+' '+id.slice(4);
    const summary = [['pts','得分'],['reb','篮板'],['ast','助攻'],['g','出场数']];
    return `<section class="pd-career">
      <header class="pd-career-top"><div><h3>${icon('court')} 生涯 · ${selected.playoffs?'季后赛':'常规赛'}</h3><p>${esc(title(selected.id))}</p></div>${segmented('mode', MODES, s.mode, '数据类型')}</header>
      <div class="pd-career-kpis">${summary.map(([k,n])=>`<div><span>${n}</span><b>${value(selected,k)}</b></div>`).join('')}</div>
      <section class="pd-yearly"><header class="pd-career-subhead"><h4>逐季数据 <small>${rows.some(r=>r.playoffs)&&rows.some(r=>!r.playoffs)?'未标注的为常规赛':'按效力球队分列'}</small></h4></header>
      <div class="pd-season-scroll" tabindex="0" role="region" data-nav-scroll-x aria-label="逐季比赛数据"><table>
      <thead><tr><th>赛季 · 球队</th><th>出场</th><th>分钟</th><th>得分</th><th>篮板</th><th>助攻</th></tr></thead>
      <tbody>${rows.map(r=>`<tr><th scope="row">${r===selected?'★ ':''}${esc(title(r.id))}${r.playoffs?' · 季后赛':''}</th>${['g','mp','pts','reb','ast'].map(k=>`<td>${value(r,k)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div></section><p class="pd-career-source">★ 选用赛季 · 未记录的数据以 — 表示</p></section>`;
  }
  function render(s) {
    const p = s.p;
    if (!p && s.a?.historical) return archive(s);
    if (!p) return `<section class="pd-career"><header class="pd-career-top"><h3>${icon('court')} NBA 生涯数据</h3></header><div class="pd-career-empty pd-career-placeholder"><b>暂无可核实的 NBA 出场数据</b><p>完整赛季记录收录后，场均数据和各赛季表现会显示在这里。</p></div></section>`;
    const split = p[s.split];
    // 有些球员在首季或末季只参加过季后赛，生涯区间要包含这些年份。
    const seasons = [...p.regular.seasons, ...(p.postseason?.seasons || [])].sort((a,b)=>a.year-b.year);
    const start = seasons[0]?.season, end = seasons.at(-1)?.season;
    const span = start === end ? end : `${start} 至 ${end}`;
    const stats = p.statsSource || { label: 'ESPN', url: p.espn };
    return `<div class="pd-career" data-stat-mode="${s.mode}">
      <header class="pd-career-top"><div><h3>${icon('court')} NBA 生涯数据</h3><p>${span}${p.active ? ' · 现役' : ''}</p></div>${segmented('split', SPLITS, s.split, '赛事类型')}</header>
      ${metrics(s, split)}${p.nba ? honorWall(s) : ''}${yearly(s, split)}
      <p class="pd-career-source">资料快照 ${esc(p.captured || DB.captured)} <span>·</span> 数据：<a href="${esc(stats.url)}" target="_blank" rel="noopener noreferrer">${esc(stats.label)}</a> ${p.nba ? `<span>·</span> 荣誉：<a href="${esc(p.nba)}" target="_blank" rel="noopener noreferrer">NBA 官方</a>` : ''}</p>
    </div>`;
  }
  function update(s, action, value) {
    if (action === 'split') { s.split = value; s.allYears = false; s.teams.clear(); }
    if (action === 'mode') s.mode = value;
    if (action === 'honors') s.honors = !s.honors;
    if (action === 'years') s.allYears = !s.allYears;
    if (action === 'season') { const year = Number(value); if (s.teams.has(year)) s.teams.delete(year); else s.teams.add(year); }
  }
  PH.playerCareer = { build, render, update };
})();
