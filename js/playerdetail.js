// PIXEL HOOPS - 只读球员详情：查看选中的人，关闭回到原选人位置。
(() => {
  'use strict';
  const TABS = [['overview', '概览'], ['attributes', '属性'], ['tendencies', '倾向'], ['badges', '徽章'], ['moves', '动作 · 热区', '动作热区'], ['career', '生涯数据', '生涯']];
  const TIER = ['', '铜', '银', '金', '名人堂'];
  const HEAT = { '-1': '冷', 0: '普通', 1: '热', 2: '致命' };
  const KEY_RATINGS = new Set('close mid three lay dunk sdunk hnd spd vert str def intD stl blk dreb oreb'.split(' '));
  const DUNKS = { two: '双手', one: '单手', rimpull: '挂筐', reverse: '背扣', tomahawk: '战斧', poster: '隔扣', cock: '拉弓', windmill: '风车', 360: '360', glide: '滑翔', cradle: '摇篮', pump: '双抽', scissor: '剪刀腿', shaq: '大鲨鱼' };
  const ICONS = {
    ball: '<circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2v12M3.8 3.8c5.2 3.4 5.2 5 0 8.4m8.4-8.4c-5.2 3.4-5.2 5 0 8.4"/>',
    overview: '<rect x="2.5" y="3" width="11" height="10"/><path d="M5 6h6M5 10h4"/>',
    attributes: '<path d="M3.5 13V9h2v4m1.5 0V6h2v7m1.5 0V3h2v10"/>',
    tendencies: '<path d="M2 3.5h3m3 0h6M2 8h7m3 0h2M2 12.5h2m3 0h7M5 2h3v3H5zM9 6.5h3v3H9zM4 11h3v3H4z"/>',
    badges: '<path d="m8 2 5 3v6l-5 3-5-3V5Z"/><path d="m5.7 8 1.5 1.5L10.5 6"/>',
    moves: '<path d="M2 3h12v10H2zm0 3h12M6 3v4h4V3m-6 9a4 4 0 0 1 8 0"/>',
    career: '<path d="M2 13h12M3 10l3-3 3 2 4-5m-3 0h3v3"/><path d="M3 13v-1m3 1v-3m3 3v-1m3 1V9"/>',
    play: '<path fill="currentColor" stroke="none" d="M5 3v10l8-5z"/>',
    close: '<path d="m4 4 8 8m0-8-8 8"/>',
    back: '<path d="M13 8H3l4-4M3 8l4 4"/>',
    arrow: '<path d="M3 8h10L9 4m4 4-4 4"/>',
    star: '<path fill="currentColor" stroke="none" d="M8 1.5 10 6l4.8.4-3.6 3.2 1.1 4.7L8 11.8l-4.3 2.5 1.1-4.7L1.2 6.4 6 6Z"/>'
  };
  const svgIcon = id => `<svg class="pd-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" aria-hidden="true">${ICONS[id]}</svg>`;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const grade = v => PH.ratingIndex(v);
  const pad = n => String(n).padStart(2, '0');
  const PH = (window.PH = window.PH || {});
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let source, GM, dialog, body, portrait, model, tab, attr, filter, zone, trigger;
  let tick = 0, last = 0, gesture = 0, started = 0, due = 0, until = 0;
  let mapPaths;

  function connect(readers) {
    GM = PH.game; source = readers;
    PH.playerCompare.connect(readers, TIER, esc, bindTips);
    dialog = document.createElement('dialog');
    dialog.id = 'pd-dialog';
    dialog.className = 'pd-dialog';
    dialog.setAttribute('aria-labelledby', 'pd-title pd-name');
    dialog.innerHTML = `
      <header class="pd-head">
        <div class="pd-brand"><span class="pd-brand-icon">${svgIcon('ball')}</span><h1 id="pd-title">球员详情</h1><span class="pd-english" aria-hidden="true">PLAYER PROFILE</span></div>
        <div class="pd-head-right"><span class="pd-context" id="pd-context"></span><button type="button" class="pd-compare" data-compare aria-haspopup="dialog">球星对比</button><button type="button" class="pd-close" data-close aria-label="关闭球员详情">${svgIcon('close')}</button></div>
      </header>
      <div class="pd-layout">
        <section class="pd-identity" aria-label="球员资料">
          <div class="pd-art" aria-hidden="true">
            <div class="pd-watermark" id="pd-jersey"></div>
            <svg class="pd-orbit" viewBox="0 0 480 330" preserveAspectRatio="none" fill="none"><ellipse cx="240" cy="262" rx="176" ry="43"/><ellipse cx="240" cy="262" rx="114" ry="28"/><path d="M12 262h456M240 218v87M54 329l72-99m300 99-72-99M10 314h460"/></svg>
            <div class="pd-art-frame"><canvas width="256" height="288" id="pd-portrait"></canvas></div>
          </div>
          <div class="pd-id-stage">
            <div class="pd-team" id="pd-team"></div>
            <div class="pd-ovr" id="pd-ovr"></div>
          </div>
          <button type="button" class="pd-motion" data-motion>${svgIcon('play')}<span>播放动作</span></button>
          <div class="pd-id-text"><h2 id="pd-name"></h2><dl class="pd-bio" id="pd-bio"></dl></div>
        </section>
        <section class="pd-info" aria-label="球员数据">
          <nav class="pd-tabs" role="tablist" aria-label="详情页签">${TABS.map(([id, name, short]) => `<button type="button" id="pd-tab-${id}" role="tab" aria-label="${name}" aria-controls="pd-page" data-tab="${id}">${svgIcon(id)}<span${short ? ' class="pd-tab-long"' : ''}>${name}</span>${short ? `<span class="pd-tab-short" aria-hidden="true">${short}</span>` : ''}</button>`).join('')}</nav>
          <div class="pd-content" id="pd-page" role="tabpanel" tabindex="0"></div>
        </section>
      </div>
      <footer class="pd-foot"><button type="button" class="pd-back" data-close>${svgIcon('back')} <span id="pd-back-label"></span></button><span class="pd-keyhint" id="pd-keyhint"></span></footer>`;
    document.body.append(dialog);
    bindTips(dialog);
    body = get('pd-page'); portrait = get('pd-portrait');
    dialog.addEventListener('click', click);
    dialog.addEventListener('change', e => {
      if (e.target.id === 'pd-zone') { zone = e.target.value; updateZone(); }
    });
    dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      cancelAnimationFrame(tick); tick = 0;
      // close 异步派发，用户可能已经开始下一次搜索。保留刚获得焦点的编辑框。
      if (document.activeElement?.matches('input, textarea, [contenteditable="true"]')) return;
      if (trigger?.isConnected && !trigger.hidden) trigger.focus({ preventScroll: true });
    });
    get('pc-compare').addEventListener('close', () => {
      if (dialog.open && !PH.playerCompare.root()) play(false);
    });
    window.addEventListener('keydown', keyboard, true);
    reduce.addEventListener('change', () => { if (dialog.open && !PH.playerCompare.root()) play(false); });
    if (window.ResizeObserver) new ResizeObserver(() => {
      if (dialog.open && fitPortrait() && !PH.playerCompare.root()) paint(performance.now());
    }).observe(portrait.parentElement);
  }

  // 放在当前对话框的顶层，避免被属性列表的滚动区域裁掉。
  function bindTips(root) {
    const tip = document.createElement('div');
    tip.className = 'pd-tip';
    tip.setAttribute('role', 'tooltip');
    tip.hidden = true;
    root.append(tip);
    let owner;
    function hide() { owner = null; tip.hidden = true; }
    function showTip(e) {
      const el = e.target.closest('[data-tip]');
      if (!el || !root.open) return hide();
      if (owner === el) return;
      owner = el;
      tip.textContent = el.dataset.tip;
      tip.hidden = false;
      const rect = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      const x = Math.max(8, Math.min(innerWidth - w - 8, rect.left + (rect.width - w) / 2));
      const y = rect.bottom + 9 + h <= innerHeight - 8 ? rect.bottom + 9 : rect.top - h - 9;
      tip.style.left = x + 'px';
      tip.style.top = Math.max(8, y) + 'px';
    }
    for (const type of ['pointerover', 'focusin', 'click']) root.addEventListener(type, showTip);
    for (const type of ['pointerout', 'focusout']) root.addEventListener(type, e => {
      if (!owner?.contains(e.relatedTarget)) hide();
    });
    root.addEventListener('scroll', hide, true);
    root.addEventListener('close', hide);
    window.addEventListener('resize', hide);
  }

  const get = id => document.getElementById(id);
  function refreshDraft() {
    if (!dialog?.open || !model.compare.draft || !model.compare.getKeys || !trigger?.isConnected) return;
    // 只取调用方已揭晓的名单，翻牌时不重建详情或打断当前动作。
    model.compare.keys = model.compare.getKeys();
    dialog.querySelector('[data-compare]').hidden = !model.compare.keys.some(k => k !== model.a.key);
  }
  function show(a, side, context, button, backLabel = '返回选人', compare = {}, initialTab = 'overview') {
    if (!a || dialog.open) return;
    const tm = GM.NBA[a.team], heat = GM.hzBase(a);
    const bestZones = GM.HZ.filter(z => heat[z] > 0).sort((x, y) => heat[y] - heat[x]);
    const badgeCategory = new Map(source.BCAT.flatMap(([name, keys]) => keys.map(k => [k, name])));
    const badges = source.bList(a, true).filter(([k]) => GM.BADGES[k]).map(([k, tier]) => ({ k, tier, cat: badgeCategory.get(k) || '其他', five: k === 'cs' || !!GM.BADGES[k].five, ...GM.BADGES[k] }));
    model = { a, side, compare: { ...compare }, groups: source.attrGroups(a, a), badges, heat, bestZones, moves: source.bustMoves(a), career: PH.playerCareer.build(a.key) };
    dialog.querySelector('[data-compare]').hidden = context === '比赛中' ||
      !!compare.draft && !(compare.keys || []).some(k => k !== a.key);
    trigger = button; attr = 0; filter = '全部'; zone = bestZones[0] || GM.HZ[0]; gesture = 0;
    const club = a.team === 'LEG' ? PH.history?.title(a) || '传奇球员' : a.team === 'FA' ? '离队球员' : tm ? tm.city + tm.name : GM.TIERS[a.tier];
    const logo = GM.NBA[a.peakTeam] ? PH.history.emblem(a.peakTeam) : tm && a.team !== 'LEG' ? `<img src="assets/teams/${esc(a.team)}.svg" alt="">` : svgIcon('star');
    get('pd-team').innerHTML = `<span class="pd-logo">${logo}</span><span><small>${a.edition ? 'CLASSIC' : a.historical && !a.legend ? 'HISTORY' : a.team === 'LEG' ? 'LEGENDS' : esc(a.team || 'PIXEL HOOPS')}</small><strong>${esc(club)}</strong></span>`;
    get('pd-name').textContent = a.full;
    get('pd-jersey').textContent = a.num == null ? '' : pad(a.num);
    get('pd-ovr').innerHTML = `<span>总评</span><strong class="pd-grade-${grade(a.ovr)}">${a.ovr}</strong><small>${esc(GM.TIERS[a.tier])}</small>`;
    const bio = [['位置', a.pos], ['身高', source.listedHeight(a) + ' 米'], ['球衣', a.num == null ? '—' : a.num + ' 号']];
    if (a.peakYear) bio.push(['选用赛季', PH.history.season(a.peakYear)]);
    else if (a.peakSeason) bio.push(['选用赛季', a.peakSeason]);
    get('pd-bio').innerHTML = bio.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
    get('pd-context').textContent = context;
    get('pd-back-label').textContent = backLabel;
    get('pd-keyhint').innerHTML = PH.input.pads().length ? '<kbd>LB / RB</kbd> 切页 <kbd>B</kbd> 返回' : '<kbd>Esc</kbd> 返回';
    dialog.dataset.side = String(model.side);
    dialog.className = 'pd-dialog ' + PH.vcl(a.ovr);
    dialog.showModal();
    refreshDraft();
    setTab(initialTab, true, false);
    PH.audio.play('ui');
    fitPortrait();
    play(false);
  }

  const jump = (id, label) => `<button type="button" class="pd-link" data-tab="${id}">${label}${svgIcon('arrow')}</button>`;
  function badge(b, compact) {
    return `<div class="pd-badge" data-tier="${b.tier}" tabindex="0" data-tip="${esc(b.name + ' · ' + TIER[b.tier] + '　' + b.desc)}">
      <span class="pd-badge-icon" aria-hidden="true">${source.bHex(b.k, b.tier)}</span>
      <div class="pd-badge-text"><strong>${esc(b.name)}</strong><span class="${compact ? 'pd-sr' : 'pd-rank'}"> · ${esc(TIER[b.tier])}</span>${compact ? '' : `<p>${esc(b.desc)}</p>`}</div>
    </div>`;
  }
  function recentLine(a) {
    if (!PH.RX?.recent || a.team === 'LEG') return '';
    const { games = 0, minutes = 0, changes = {} } = a.recent || {};
    const period = PH.RX.recent.end.slice(5).replace('-', '/');
    const delta = Object.entries(changes).map(([key, value]) =>
      `<span>${PH.form.labels[key]} <b class="pd-trend-${value > 0 ? 'up' : 'down'}">${value > 0 ? '+' : ''}${value}</b></span>`).join('');
    const summary = games ? `${games} 场 · ${minutes} 分钟` : '暂无出场记录';
    const held = PH.RX.recent.schema === 2 && (games < 3 || minutes < 48);
    const note = held ? ' · 出场较少，沿用上期能力' : '';
    return `<div class="pd-form"><div><strong>近 14 天</strong> 截至 ${esc(period)} · ${summary}${note}</div>${delta ? `<div><span>本季累计调整</span>${delta}</div>` : ''}</div>`;
  }
  function stat([key, name, value, team], featured = false) {
    const hint = source.teamHints[key] || GM.ATTRS.find(row => row[0] === key)?.[2];
    const tip = esc((team ? '仅全场比赛 · ' : '') + hint);
    return `<button type="button" class="${featured ? 'pd-key-stat' : 'pd-stat'} pd-grade-${grade(value)}" data-tip="${tip}" aria-description="${tip}">
      <span>${esc(name)}</span><b>${value}</b><i aria-hidden="true" style="--value:${value}%"></i></button>`;
  }

  function overview() {
    const { a, groups, badges, heat, bestZones } = model;
    const top = groups.map(g => g[3].filter(r => KEY_RATINGS.has(r[0])).sort((x, y) => y[2] - x[2])[0]).filter(Boolean).sort((x, y) => y[2] - x[2]).slice(0, 3);
    const primary = badges.filter(b => !b.five).sort((x, y) => y.tier - x.tier).slice(0, 3);
    const pt = PH.PT.of(a);
    return `<div class="pd-overview">
      <article class="pd-playstyle">
        <div class="pd-overline"><span></span> 球员打法</div><h3>${esc(a.desc || pt.name)}</h3>
        <div class="pd-role"><canvas width="${PH.PT.SIZE}" height="${PH.PT.SIZE}" id="pd-role-icon" aria-hidden="true"></canvas><div><b>${esc(pt.name)}</b><p>${esc(pt.desc)}</p></div></div>
        ${recentLine(a)}
      </article>
      <section class="pd-block pd-standouts">
        <div class="pd-section-head"><h3>招牌能力</h3>${jump('attributes', '查看属性')}</div>
        <div class="pd-key-stats">${top.map(row => stat(row, true)).join('')}</div>
      </section>
      <section class="pd-block pd-scout">
        <div class="pd-section-head"><h3>六项能力</h3><span>终结按最强打法评分</span></div>
        <div class="pd-scout-stats">${groups.map(([g, , v, , paths], i) => {
          return `<button type="button" class="pd-grade-${grade(v)}" data-tab="attributes" data-start-attr="${i}" aria-label="查看${g}属性，评分 ${v}"><span>${g}${paths.length ? '<small> · ' + paths[0].name + '</small>' : ''}</span><b>${v}</b><i aria-hidden="true" style="--value:${typeof v === 'number' ? v : 0}%"></i></button>`;
        }).join('')}</div>
      </section>
      <div class="pd-overview-end">
        <section class="pd-block pd-mini"><div class="pd-section-head"><h3>关键徽章</h3>${jump('badges', '查看全部')}</div>
          <div class="pd-badge-mini">${primary.length ? primary.map(b => badge(b, true)).join('') : '<p class="pd-empty">暂无基础徽章</p>'}</div>
        </section>
        <section class="pd-block pd-mini"><div class="pd-section-head"><h3>出手热区</h3>${jump('moves', '看球场')}</div>
          <div class="pd-heat-mini"><div class="pd-court-mini" aria-hidden="true">${court(true)}</div><div class="pd-heat-preview">${bestZones.length ? bestZones.slice(0, 3).map(z => `<span><i class="pd-heat-${heat[z]}"></i>${esc(GM.HZN[z])}</span>`).join('') : '<p class="pd-empty">暂无热区</p>'}</div></div>
        </section>
      </div>
      ${a.skill ? `<details class="pd-skill"><summary>${svgIcon('star')}<span>必杀技</span><b>${esc(a.skill.name)}</b></summary><p><span>条件</span>${esc(a.skill.cond)}</p><p><span>效果</span>${esc(a.skill.eff)}</p></details>` : ''}</div>`;
  }
  function attributes() {
    const { groups } = model;
    const [name, , , rows, paths] = groups[attr];
    const teamStats = rows.filter(row => row[3]).map(row => row[1]);
    return `<div class="pd-section-head pd-page-head"><h3>能力分组</h3><span>选中属性查看作用</span></div>
      <div class="pd-groups" role="group" aria-label="能力分组">${groups.map(([g, , mean], i) => {
        return `<button type="button" data-attr="${i}" aria-pressed="${i === attr}"><span>${g}</span><b class="pd-grade-${grade(mean)}">${mean}</b></button>`;
      }).join('')}</div>
      <div class="pd-section-head pd-attr-head"><h3>${name}明细</h3><span>${rows.length} 项</span></div>
      <div class="pd-stats">${rows.map(row => stat(row)).join('')}</div>
      ${paths.length ? `<section class="pd-paths"><h3>最强打法 · ${paths[0].name}</h3>
        <div>${paths.map(p => `<article><strong>${p.name}</strong><b>${p.score}</b><span>${p.pair.map(r => r[1] + ' ' + r[2]).join(' ＋ ')}</span></article>`).join('')}</div>
        <p>每种打法取两项能力的平均分，最高的一组作为终结评分。</p></section>` :
        `<p class="pd-note">${name}评分取本组平均值。${teamStats.length ? teamStats.join('、') + '仅用于全场比赛。' : ''}</p>`}
      ${recentLine(model.a)}`;
  }
  function tendencies() {
    const profile = GM.playProfile(model.a), sample = GM.chargeSample(model.a);
    const skill = Math.round(100 * GM.stripSkill({arch:model.a, r:model.a}));
    return `<div class="pd-section-head pd-tendency-head"><h3>打法倾向 <b>0–100</b></h3><span>权重越高，偏好越强。数值不代表命中率。</span></div>
      <div class="pd-tendencies">${GM.playGroups.map(([name, items]) =>
        `<section><h4>${esc(name)}</h4><dl>${items.map(([key, label]) => {
          const value = Number.isFinite(profile[key]) ? Math.round(profile[key] * 100) : null;
          return `<dt>${esc(label)}</dt><dd data-tendency="${esc(key)}"><i aria-hidden="true" style="--value:${value ?? 0}%"></i><span>${value ?? '—'}</span></dd>`;
        }).join('')}</dl></section>`
      ).join('')}</div>
      <p class="pd-note">切上篮技术 <b data-strip-skill>${skill}</b> / 100　倾向决定是否伸手，技术影响手速和碰球后能否切掉。</p>
      <p class="pd-note">造进攻犯规 · 经理人领防时提前站定接撞。NBA 常规赛 2016–17 至 2025–26，${sample ? '累计 ' + sample[2] + ' 次 / ' + sample[1] + ' 分钟，各赛季卡共用。' : '无样本，默认 50。'}</p>`;
  }
  function badges() {
    const all = model.badges;
    const cats = source.BCAT.map(([label]) => label);
    if (all.some(b => b.cat === '其他')) cats.push('其他');
    return `<div class="pd-section-head pd-page-head"><h3>已拥有 <b>${pad(all.length)}</b></h3><span>效果数值以金档为例</span></div>
      <div class="pd-tiers">${TIER.slice(1).map((name, i) => `<span data-tier="${i + 1}"><i></i>${name}<b>${all.filter(x => x.tier === i + 1).length}</b></span>`).join('')}</div>
      <div class="pd-filter" role="group" aria-label="徽章分类">${['全部', ...cats].map(c => `<button type="button" aria-pressed="${c === filter}" data-badge-filter="${c}">${c}</button>`).join('')}</div>
      ${all.some(b => filter === '全部' || b.cat === filter) ? (filter === '全部' ? cats : [filter]).map(cat => {
        const list = all.filter(b => b.cat === cat).sort((a, b) => b.tier - a.tier);
        return list.length ? `<section class="pd-block pd-badge-group"><div class="pd-section-head"><h3>${cat}</h3><span>${pad(list.length)}</span></div><div class="pd-badges">${list.map(b => badge(b, false)).join('')}</div></section>` : '';
      }).join('') : '<p class="pd-empty pd-empty-box">该分类暂无徽章</p>'}`;
  }

  function court(mini = false) {
    if (!mapPaths) {
      mapPaths = Object.fromEntries(GM.HZ.map(z => [z, '']));
      for (let y = 0; y < 56; y++) {
        let first = 0, current = '';
        for (let x = 0; x <= 60; x++) {
          const mark = x === 60 ? '' : GM.zoneOf((x + 0.5) / 4 - 7.5, 14 - (y + 0.5) / 4);
          if (mark === current) continue;
          if (current) mapPaths[current] += `M${first * 5} ${y * 5}h${(x - first) * 5}v5h-${(x - first) * 5}Z`;
          first = x; current = mark;
        }
      }
    }
    return `<svg class="pd-court" viewBox="-2 -2 304 284"${mini ? ' aria-hidden="true"' : ' role="img" aria-label="半场投篮热区示意图"'}>
      ${GM.HZ.map(z => `<path${mini ? '' : ` data-zone="${z}"`} class="pd-heat-${model.heat[z] || 0}${!mini && z === zone ? ' pd-zone-current' : ''}" d="${mapPaths[z]}">${mini ? '' : `<title>${esc(GM.HZN[z])} · ${HEAT[model.heat[z] || 0]}</title>`}</path>`).join('')}
      <g class="pd-court-lines" fill="none" stroke-width="1.45"><path d="M0 1h300v278H0ZM18 1v59a135 135 0 0 0 264 0V1M101 1v115h98V1M124 17h52"/><circle cx="150" cy="31.5" r="8"/><path d="M114 116a36 36 0 0 0 72 0M114 279a36 36 0 0 1 72 0"/></g>
    </svg>`;
  }
  function moves() {
    const { a, heat } = model, f = GM.SF[a.form] || GM.SF.std, d = GM.dunkPkg(a), m = GM.moveSet({ r: a, arch: a });
    const shot = GM.personalShot(a), handles = GM.personalHandles(a), finishes = GM.personalFinishes(a);
    const dish = PH.AirPass.profile(a);
    // 按改传时收球、送臂的快慢命名，毫秒数只在说明里展示。
    const passStyle = dish.quality >= 0.65 ? '抬手快传' : dish.quality >= 0.4 ? '转肩分球' : '收球再传';
    const gallery = (id,title,list,hint) => list.length ? `<details id="pd-${id}" class="pd-move-list pd-routes">
      <summary>${title}<small>${list.length} 种</small></summary>
      <div><p class="pd-input">${hint}</p>${list.map(item => `<p data-route="${esc(item.id)}"><span>${esc(item.name)}</span><b>${esc(item.trigger)}</b></p>`).join('')}</div>
    </details>` : '';
    const pairs = Object.values(GM.CB).filter(c => c.keys);
    const speed = GM.shotSpeedLabel(a);
    const height = f.blk <= 0.85 ? '高' : f.blk >= 1.1 ? '低' : '中';
    const finishNames = [m.pk.floater, m.pk.hook].filter(Boolean).join(' · ');
    const cards = [
      ['投篮节奏', f.name, `${m.pk.shot} · 出手${speed} · 出手点${height} · ${shot.rhythm} · ${a.lefty ? '左手' : '右手'}` +
        (f.motion ? `。${shot.parts===1 ? '蹬地连着举球，上升中顺势伸臂' : shot.parts===1.5 ? '眉前短顿，接着伸臂' : '额前定球，接近跳跃顶点时伸臂'}。定点约 ${GM.standingShotMs(a)} 毫秒。短刻度起跳，长刻度送球，指针到顶松手。` : '')],
      ['传球包', passStyle, `假投真传 · 起投后、球离手前按传球。超过最佳出手点 ${Math.round(dish.grace * 1000)} 毫秒，改传准度才会逐渐下降。`],
      ['上篮包', m.pk.lay, (finishNames ? finishNames + '。' : '') + '遇到封堵时可改用远端手或拉杆。'],
      ['扣篮包', d.name, Object.keys(DUNKS).filter(k => d.S[k]).map(k => DUNKS[k]).join(' / ') || '以上篮为主'],
      ['运球包', m.pk.name, [m.pk.desc + '。', m.pk.spin, m.mv.find(x => x[3] === 'inout' && x[1])?.[6]].filter(Boolean).join(' ')]
    ];
    const group = (name, list) => `<details class="pd-move-list"><summary>${name}<small>${list.filter(x => x[1]).length} / ${list.length} 可用</small></summary><div>${list.map(([n, ok, gate, , rating]) => `<p><span>${esc(n)}</span><b class="${ok ? 'pd-grade-' + grade(Math.round(rating * 99)) : ''}">${ok ? '熟练度 ' + Math.round(rating * 99) : '需要 ' + esc(gate || '对应属性')}</b></p>`).join('')}</div></details>`;
    return `<div class="pd-move-heat">
      <section class="pd-heat-card"><div class="pd-section-head"><h3>基础热区</h3></div>${court()}
        <div class="pd-legend">${[2, 1, 0, -1].map(n => `<span><i class="pd-heat-${n}"></i>${HEAT[n]}</span>`).join('')}</div>
        <label class="pd-zone-label"><span>查看区域</span><select id="pd-zone">${GM.HZ.map(z => `<option value="${z}"${z === zone ? ' selected' : ''}>${esc(GM.HZN[z])}</option>`).join('')}</select><strong class="pd-heat-text-${heat[zone] || 0}" id="pd-zone-level" aria-live="polite">${HEAT[heat[zone] || 0]}</strong></label>
      </section>
      <section class="pd-packages"><div class="pd-section-head"><h3>球员动作包</h3></div>
        <article class="pd-personal" data-shot="${esc(shot.id)}">
          <strong>个人跳投</strong><b>${esc(shot.baseName)}</b>
          <p><span>举球</span>${esc(shot.upperName)}<span>随挥</span>${esc(shot.finishName)}</p>
        </article>
        ${gallery('moving','移动跳投',GM.movingShots(a),'侧推方向投篮可漂移，向后推可后仰。后撤步后立即投篮可衔接撤步跳投。')}
        ${gallery('handles','个人运球',handles,'同手指持球一侧，反手指另一侧。单挑和 3v3 用方向配 L，5v5 用方向键。单独快拨右杆前要先运一拍。')}
        ${gallery('lays','收步上篮',finishes.filter(x=>x.type==='layup'),'朝筐按投篮，收步后再拨新方向，保持到起跳。按住至少 65 毫秒。')}
        ${gallery('dunks','收步跑扣',finishes.filter(x=>x.type==='dunk'),'空道冲刺，轻点投篮。收步后横斜拨或后拨至起跳，至少 65 毫秒。需先满足跑扣条件，单手或双手由原扣篮包决定。')}
        ${cards.map(([name, pack, desc]) => `<article class="pd-pack"><span>${name}</span><b>${esc(pack)}</b><p>${esc(desc)}</p></article>`).join('')}
        <details class="pd-move-list" id="pd-control"><summary>移动与换手<small>${m.pk.control.length} 种自动变化</small></summary>
          <div>${m.pk.control.map(x => `<p><span>${esc(x.name)}</span><b>${esc(x.trigger)}</b></p>`).join('')}</div>
        </details>
        <details class="pd-move-list" id="pd-pairs"><summary>双拍连招<small>${pairs.filter(c => a.hnd >= c.req).length} / ${pairs.length} 可用</small></summary>
          <div><p>以篮筐为前，${Math.round(GM.pairWindow() * 1000)} 毫秒内依次拨三个方向，左右可对调。键盘用 WASD，单挑和 3v3 最后一下同时按 L，5v5 最后一下点方向键。手柄前两下用左杆，最后快拨右杆。</p>
            ${pairs.map(c => `<p><span>${esc(c.name)}</span><b>${esc(c.seq)}${!c.req ? ' · 基础' : a.hnd >= c.req ? '' : ' · 需控球 ' + Math.round(c.req * 99)}</b></p>`).join('')}
          </div>
        </details>
        <details class="pd-move-list" id="pd-situations"><summary>接投与终结<small>触发方式</small></summary>
          <div>
            ${f.motion ? `<p><span>高接翻腕</span><b>接高吊后 0.18 秒内投篮</b></p>
            <p><span>低接横兜</span><b>接击地后 0.18 秒内投篮</b></p>
            <p><span>${f.two ? '拉弓急停' : '提膝前送'}</span><b>快速推进后回中急停跳投</b></p>` : ''}
            <p><span>空中换手挑篮</span><b>正面上篮收步时横推到反手侧</b></p>
            <p><span>绕肩托篮</span><b>正面上篮收步时横推到持球侧</b></p>
            ${d.S.one || d.S.tomahawk || d.S.glide ? '<p><span>背后换手扣篮</span><b>空道单手跑扣，收步时横推到反手侧</b></p>' : ''}
          </div>
        </details>
        ${group('运球动作', m.mv)}${group('上篮动作', m.lay)}
      </section>
    </div><p class="pd-note">这里显示开赛时的基础热区，局内同一区域连中或连失会改变热度。</p>`;
  }
  function updateZone() {
    const level = model.heat[zone] || 0, out = get('pd-zone-level');
    get('pd-zone').value = zone;
    out.textContent = HEAT[level]; out.className = 'pd-heat-text-' + level;
    body.querySelectorAll('[data-zone]').forEach(p => p.classList.toggle('pd-zone-current', p.dataset.zone === zone));
  }

  function render(keepScroll = false) {
    const scroll = body.scrollTop;
    const slide = keepScroll && body.querySelector('.pd-season-scroll')?.scrollLeft;
    body.innerHTML = tab === 'career' ? PH.playerCareer.render(model.career) : ({ overview, attributes, tendencies, badges, moves }[tab])();
    if (tab === 'overview') PH.PT.draw(get('pd-role-icon').getContext('2d'), PH.PT.of(model.a).id, 0, 0);
    const table = body.querySelector('.pd-season-scroll');
    if (table && slide) table.scrollLeft = slide;
    body.scrollTop = keepScroll ? scroll : 0;
  }
  function setTab(key, focus = false, sound = true) {
    const changed = tab !== key; tab = key;
    for (const button of dialog.querySelectorAll('[role=tab]')) {
      const on = tab === button.dataset.tab;
      button.setAttribute('aria-selected', String(on)); button.tabIndex = on ? 0 : -1;
    }
    get('pd-ovr').firstElementChild.textContent = key === 'career' ? '游戏总评' : '总评';
    body.setAttribute('aria-labelledby', 'pd-tab-' + key);
    render();
    if (focus) get('pd-tab-' + key).focus({ preventScroll: true });
    if (sound && changed) PH.audio.play('ui');
  }
  function step(delta) {
    const n = TABS.findIndex(([key]) => key === tab);
    setTab(TABS[(n + delta + TABS.length) % TABS.length][0], true);
  }
  function close() {
    if (PH.playerCompare.root()) return PH.playerCompare.close();
    if (dialog.open) { dialog.close(); PH.audio.play('ui'); } }
  function click(e) {
    const dest = e.target.closest('[data-close], [data-compare], [data-tab], [data-attr], [data-badge-filter], [data-zone], [data-motion], [data-career-action]');
    if (!dest) {
      if (e.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (e.clientY < rect.top || e.clientY > rect.bottom || e.clientX < rect.left || e.clientX > rect.right) close();
      return;
    }
    if (dest.hasAttribute('data-close')) close();
    else if (dest.hasAttribute('data-compare')) {
      refreshDraft();
      if (dest.hidden) return;
      const { keys = [], draft } = model.compare;
      PH.playerCompare.show([model.a.key, ...keys], dest, draft);
      if (PH.playerCompare.root()) { cancelAnimationFrame(tick); tick = 0; }
    }
    else if (dest.dataset.tab) {
      if (dest.hasAttribute('data-start-attr')) attr = Number(dest.dataset.startAttr);
      setTab(dest.dataset.tab, true);
    }
    else if (dest.hasAttribute('data-motion')) play(true);
    else if (dest.dataset.zone) { zone = dest.dataset.zone; updateZone(); }
    else if (dest.dataset.careerAction) {
      const { careerAction, value } = dest.dataset;
      PH.playerCareer.update(model.career, careerAction, value);
      render(true);
      body.querySelector(`[data-career-action="${CSS.escape(careerAction)}"][data-value="${CSS.escape(value)}"]`)?.focus({ preventScroll: true });
    }
    else {
      const attribute = dest.hasAttribute('data-attr'), key = attribute ? 'data-attr' : 'data-badge-filter', value = dest.getAttribute(key);
      if (attribute) attr = Number(value); else filter = value;
      render(true);
      body.querySelector(`[${key}="${CSS.escape(value)}"]`)?.focus({ preventScroll: true });
    }
  }
  function keyboard(e) {
    if (!dialog.open || PH.playerCompare.root()) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (!e.target.closest?.('[role=tab]')) return;
    const n = TABS.findIndex(([key]) => key === tab);
    const next = ({ ArrowLeft: (n + TABS.length - 1) % TABS.length, ArrowRight: (n + 1) % TABS.length, Home: 0, End: TABS.length - 1 })[e.key];
    if (next != null) { e.preventDefault(); setTab(TABS[next][0], true); }
  }

  const MOVE_TIME = 1.55;
  // 高屏延伸到可容纳双脚的全身比例，再交给 CSS 居中，避免小腿悬空截断。
  function fitPortrait() {
    const frame = portrait.parentElement;
    if (!frame.clientWidth) return false;
    const height = Math.max(288, Math.min(432, Math.round(portrait.width * frame.clientHeight / frame.clientWidth)));
    if (portrait.height === height) return false;
    portrait.height = height;
    return true;
  }
  function play(manual) {
    const now = performance.now();
    if (manual) gesture++;
    started = manual ? now : 0;
    due = now + (manual ? 6200 : 900);
    until = manual ? now + MOVE_TIME * 1000 : 0;
    cancelAnimationFrame(tick); last = 0;
    const button = dialog.querySelector('[data-motion]');
    button.hidden = reduce.matches;
    paint(now);
    if (!button.hidden) tick = requestAnimationFrame(animate);
  }
  function paint(now) {
    const doing = until > now;
    const moves = model.moves;
    const move = doing ? moves[(gesture - 1 + moves.length) % moves.length] : null;
    const pose = PH.render.cardPose(move, doing ? (now - started) / 1000 : 0, MOVE_TIME);
    const running = !reduce.matches;
    if (running) { pose.bob += Math.sin(now / 560) * 0.009; pose.lean += Math.cos(now / 780) * 0.012; }
    PH.render.playerShow(portrait, model.a, model.side, pose, -0.06 + (running ? 0.032 * Math.sin(now / 1200) : 0), 0, true);
  }
  function animate(now) {
    if (!dialog.open || PH.playerCompare.root()) return;
    if (now >= due) { gesture++; started = now; until = now + MOVE_TIME * 1000; due = now + 6200; }
    if (!document.hidden && now - last >= 34) { last = now; paint(now); }
    tick = requestAnimationFrame(animate);
  }

  PH.playerDetail = { connect, show, close, step, refreshDraft, root: () => PH.playerCompare.root() || (dialog?.open ? dialog : null) };
})();
