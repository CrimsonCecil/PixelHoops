// 球星调整。只在启动时接受一个完整版本，对局途中不刷新能力。
(function () {
  const PH = window.PH, $ = id => document.getElementById(id);
  const dialog = $('form-dialog'), list = $('form-list'), search = $('form-search');
  const cacheKey = 'ph_form_snapshot_v1', seenKey = 'ph_form_seen_v1';
  const count = 6;
  let report, portrait, all = false;
  const md = date => date.slice(5,10).replace('-', '.');
  const storage = (key, value) => {
    for (const store of ['localStorage','sessionStorage']) {
      try {
        if (value !== undefined) { window[store].setItem(key,value); return; }
        const saved = window[store].getItem(key);
        if (saved) return saved;
      } catch { /* 禁用存储仍可继续游戏 */ }
    }
  };
  async function prepare(request) {
    let issue;
    try {
      if (request) {
        const received = await Promise.race([request, new Promise(resolve => setTimeout(resolve, 2500))]);
        if (PH.form.valid(PH,received)) {
          issue = received;
          storage(cacheKey,JSON.stringify(issue));
        } else {
          const saved = JSON.parse(storage(cacheKey) || 'null');
          if (PH.form.valid(PH,saved)) issue = saved;
        }
      }
    } catch { /* 离线或无效数据使用随游戏发布的版本 */ }
    report = PH.form.apply(PH,issue);
  }

  function stat(s) {
    const up = s.delta > 0;
    return '<span class="fw-stat ' + (up ? 'fw-up' : 'fw-down') + '"><span>' + PH.form.labels[s.field] +
      '</span><span class="fw-pair">' + s.before + ' <i>→</i> <b>' + s.after +
      '</b></span><em>' + (up ? '+' : '−') + Math.abs(s.delta) + '</em></span>';
  }
  // 已离队的卡仍可出现在上期周报中，不能把 FA 当作一支五对五球队。
  const club = ab => PH.game.NBA[ab] || { city:'', name:'离队球员', jersey:'#384358', trim:'#d7e0ef' };
  function render() {
    const q = all ? search.value.trim().toLowerCase() : '';
    const items = all ? report.rows.filter(r => {
      const team = club(r.team);
      return [r.name, PH.game.ARCH[r.key].full, PH.arcade.english(PH.game.ARCH[r.key]), r.key, r.team, team.city + team.name]
        .some(v => v && v.toLowerCase().includes(q));
    }) : report.rows.slice(0,count);
    items.sort((a,b) => Number(b.name.toLowerCase() === q)-Number(a.name.toLowerCase() === q));
    const fragment = document.createDocumentFragment();
    for (const r of items) {
      const a = PH.game.ARCH[r.key], team = club(r.team);
      const first = r.changes[0];
      const second = r.changes.find(s => first.delta*s.delta < 0) || r.changes[1];
      const extra = r.changes.filter(s => s !== first && s !== second);
      const entry = document.createElement(extra.length ? 'details' : 'div');
      entry.dataset.player = r.key;
      const row = extra.length ? document.createElement('summary') : entry;
      row.className = 'fw-row';
      row.innerHTML = '<button type="button" class="fw-person" aria-haspopup="dialog"><canvas width="32" height="32" aria-hidden="true"></canvas>' +
        '<span><strong></strong><small></small></span></button><div class="fw-values">'+stat(first)+(second ? stat(second) : '') +
        '</div>' + (extra.length ? '<span class="fw-more" aria-label="更多属性"></span>' : '');
      if (extra.length) {
        entry.append(row);
        entry.insertAdjacentHTML('beforeend', '<div class="fw-extra">'+extra.map(stat).join('')+'</div>');
      }
      const person = row.querySelector('.fw-person');
      person.setAttribute('aria-label', '查看' + a.full + '的球员详情');
      person.title = '球员详情';
      row.querySelector('strong').textContent = a.name;
      row.querySelector('small').textContent = team.name;
      const pos = document.createElement('span');
      pos.textContent = ' · '+a.pos;
      row.querySelector('small').append(pos);
      const face = entry.querySelector('canvas');
      face.style.setProperty('--kit',team.jersey);
      face.style.setProperty('--trim',team.trim);
      portrait(face, a, PH.game.TEAMS[0]);
      fragment.append(entry);
    }
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'fw-empty';
      empty.textContent = '没有符合条件的球员';
      fragment.append(empty);
    }
    list.replaceChildren(fragment);
    list.scrollTop = 0;
  }
  function switchList(everyone) {
    all = everyone;
    $('form-stars').setAttribute('aria-pressed', String(!all));
    $('form-all').setAttribute('aria-pressed', String(all));
    search.hidden = !all;
    search.value = '';
    render();
  }
  function show(manual) {
    if (!report?.rows.length || !dialog.showModal || dialog.open || $('opening')?.open) return;
    const start = new Date(report.end+'T00:00:00Z');
    start.setUTCDate(start.getUTCDate()-13);
    $('form-period').textContent = md(start.toISOString())+' — '+md(report.end)+'  /  近 14 天 · '+report.games+' 场比赛';
    const comparison = $('form-comparison');
    comparison.textContent = report.previousEnd ? '对比 '+md(report.previousEnd)+' 期' : '首期 · 与初始能力相比';
    const rule = document.createElement('span');
    rule.textContent = (report.previousEnd ? '每项' : '下期起') + '每周 ±1 · 累计 ±6';
    comparison.append(rule);
    $('form-all').querySelector('span').textContent = report.rows.length;
    $('form-done').firstChild.nodeValue = manual ? '返回首页 ' : '进入游戏 ';
    switchList(false);
    PH.input.clearSys();
    dialog.showModal();
    if ((storage(seenKey) || '') < report.end) storage(seenKey,report.end);
  }
  function close() {
    PH.input.clearSys();
    PH.input.flush();
    dialog.close();
  }
  function mount(face) {
    portrait = face;
    if (!report?.rows.length || !dialog.showModal) return;
    $('btn-form').hidden = false;
    $('btn-form').onclick = () => show(true);
    $('form-close').onclick = $('form-done').onclick = close;
    $('form-stars').onclick = () => switchList(false);
    $('form-all').onclick = () => switchList(true);
    search.oninput = render;
    list.addEventListener('click', e => {
      const button = e.target.closest('.fw-person');
      if (!button) return;
      e.preventDefault(); // 头像和名字打开详情，保留本行展开状态。
      button.focus({ preventScroll: true });
      const player = PH.game.ARCH[button.closest('[data-player]').dataset.player];
      PH.playerDetail.show(player, 0, '球星调整', button, '返回调整表');
    });
    dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dialog.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); close(); }
    });
    dialog.addEventListener('keyup', e => e.stopPropagation());
  }
  function announce(query) {
    if (query.get('form') === '1') { show(true); return; }
    if (query.get('form') === '0' || query.get('opening') === '1' || query.has('debug')) return;
    if (report?.rows.length && (storage(seenKey) || '') < report.end) show(false);
  }
  function pad() {
    const input = PH.input;
    input.pollPads();
    const pressed = key => input.sysPressed('Pad'+key);
    if (pressed('A') || pressed('B') || pressed('Start')) close();
    else if (pressed('Right') || pressed('RB')) switchList(true);
    else if (pressed('Left') || pressed('LB')) switchList(false);
    else if (pressed('Up') || pressed('Down')) list.scrollBy(0,pressed('Up') ? -90 : 90);
    input.clearSys();
  }
  PH.formView = { prepare, mount, announce, pad, get open() { return dialog.open; } };
})();
