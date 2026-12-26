// 主菜单与球员卡共用的交互和评分色阶。球员、比赛和房间状态仍由各自模块管理。
(function () {
  const PH = window.PH, $ = id => document.getElementById(id);
  const bands = [
    [0, 'grey', '灰'], [55, 'white', '白'], [64, 'green', '绿'], [72, 'blue', '蓝'],
    [80, 'gold', '金'], [88, 'orange', '橙'], [95, 'purple', '紫']
  ];
  PH.ratingIndex = n => {
    for (let i = bands.length - 1; i > 0; i--) if (n >= bands[i][0]) return i;
    return 0;
  };
  const ratingName = n => bands[PH.ratingIndex(n)][2];
  const ratingBands = bands.map(([min, key, name], i) => ({
    key, name, min, max: (bands[i + 1]?.[0] ?? 100) - 1
  })).reverse();
  const ratingClass = n => 'rating-' + bands[PH.ratingIndex(n)][1];
  // 新秀是赛季身份，不改变原有能力档位、经理人抽卡或成长逻辑。
  const rookie = a => PH.RX?.directory?.[a.key]?.[1] === 1 || (!PH.RX?.directory?.[a.key] && a.tier === 'rook');
  const english = a => PH.RX?.directory?.[a.baseKey || a.key]?.[0] || PH.careerData?.players?.[a.baseKey || a.key]?.en;
  const shortcuts = { tmac:['T-Mac'], isiah:['Isiah Thomas'] };
  const nameFields = a => {
    const key = a.baseKey || a.key;
    return [a.name, a.full, english(a), ...(shortcuts[key] || []), ...(PH.history?.aliases.get(key) || [])];
  };
  const searchFields = a => {
    const t = PH.game.NBA[a.edition || a.peakTeam || a.team];
    return [...nameFields(a), a.skill?.name, a.skill?.en, a.key, a.team, a.pos, t?.name, t?.city,
      t && t.city + t.name, a.team === 'FA' ? '离队球员 自由球员' : '', rookie(a) ? '新秀' : ''];
  };
  const normalize = s => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s·.'’_–—-]+/g, '');
  let query = '', pool = 'pro';
  // 斗牛之王和对阵页共用年代、赛季和队徽。5V5 自己的名单就是选队区。
  function classicPicker(prefix, list, featured, onChange) {
    const H = PH.history, king = prefix === 'king';
    const decades = new Map();
    for (const y of H.periods.keys()) {
      const d = String(Math.floor(y / 10) * 10);
      if (!decades.has(d)) decades.set(d, []);
      decades.get(d).push(y);
    }
    const wrap = document.createElement('div'), bar = document.createElement('div');
    wrap.className = 'classic-flow';
    wrap.id = prefix + '-flow';
    bar.id = king ? 'king-classic' : 'ma-era-tools';
    bar.className = 'classic-picker';
    bar.hidden = true;
    list.before(wrap);
    wrap.append(bar, list);
    const group = (key, title) => {
      const el = document.createElement('div');
      el.id = prefix + '-' + key;
      el.className = 'classic-' + key;
      el.setAttribute('role','group');
      el.setAttribute('aria-label', title);
      bar.append(el);
      return el;
    };
    const eras = group('era','年代'), seasons = group('season','赛季'), teams = group('club','经典球队');
    const button = (key, value, label, html) => '<button type="button" data-' + key + '="' + value +
      '" title="' + label + '" aria-label="' + label + '">' + html + '</button>';
    const mark = (group, key, value) => {
      for (const b of group.children) b.setAttribute('aria-pressed', String(b.dataset[key] === value));
    };
    eras.innerHTML = (featured.length ? button('era','best','精选阵容','精选') : '') +
      [...decades.keys()].map(d => button('era', d, d + ' 年代', d + 's')).join('');
    const state = { era: king ? '1990' : 'best', season: king ? '1996' : '', club: king ? '1996CHI' : featured[0] };
    let individual = true;
    function render(pickPlayer, yearOnly = false) {
      individual = pickPlayer;
      const best = state.era === 'best', years = decades.get(state.era) || [];
      if (!best && individual && !state.season) {
        const currentYear = H.yearOf(state.club);
        state.season = String(years.includes(currentYear) ? currentYear : years[0]);
      }
      state.ids = best ? featured : state.season ? H.periods.get(+state.season) : years.flatMap(y => H.periods.get(y));
      // 换赛季时优先留在同一支球队。只使用该年真实存在的球队编号。
      if (!state.ids.includes(state.club)) state.club = state.ids.find(id => id.slice(4) === state.club.slice(4)) || state.ids[0];
      mark(eras, 'era', state.era);
      seasons.hidden = best;
      if (!yearOnly) seasons.innerHTML = (individual || best ? '' : button('season','','全部赛季','全部')) + years.map(y =>
        button('season', y, H.season(y) + ' 赛季', '<span>' + H.season(y) + '</span><b>' + y + '</b>')).join('');
      mark(seasons, 'season', state.season);
      teams.hidden = !individual;
      teams.classList.toggle('featured', best);
      teams.classList.toggle('wide-names', individual && state.ids.some(id => PH.game.NBA[id].name.length > 4));
      teams.innerHTML = individual ? state.ids.map(id => {
        const name = PH.game.NBA[id].name;
        return button('club', id, H.describe(id),
          H.emblem(id) + (best ? '<small>' + id.slice(2,4) + '</small>' : '') +
          '<span' + (name.length >= 4 ? ' class="long"' : '') + '>' + name + '</span>');
      }).join('') : '';
      mark(teams, 'club', state.club);
      wrap.scrollTop = 0;
    }
    bar.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-club')) {
        state.club = b.dataset.club;
        mark(teams,'club',state.club);
      } else {
        if (b.hasAttribute('data-era')) {
          if (state.era !== b.dataset.era) state.season = '';
          state.era = b.dataset.era;
        } else state.season = b.dataset.season;
        render(individual, b.hasAttribute('data-season'));
      }
      onChange();
      if (b.hasAttribute('data-club')) {
        // 小屏选完队直接露出名单，同时保留上滑返回队徽的路径。
        const first = list.firstElementChild;
        const box = wrap.getBoundingClientRect();
        if (first && first.getBoundingClientRect().bottom > box.bottom)
          wrap.scrollTop += Math.max(bar.getBoundingClientRect().bottom - box.top, first.getBoundingClientRect().bottom - box.bottom);
      }
    };
    return { state, bar, render };
  }
  function classicNext(button) {
    if (button.matches('[data-pool=classic],[data-conf=classic],[data-scope=classic]')) {
      const bar = $(button.hasAttribute('data-scope') ? 'king-classic' : 'ma-era-tools');
      return bar.querySelector('[data-era][aria-pressed=true]');
    }
    const flow = button.closest('.classic-picker')?.parentElement;
    if (!flow) return;
    if (button.hasAttribute('data-era') && button.dataset.era !== 'best')
      return flow.querySelector('[data-season][aria-pressed=true]');
    if (!button.hasAttribute('data-club')) {
      const club = flow.querySelector('[data-club][aria-pressed=true]');
      if (club) return club;
    }
    return flow.querySelector('[data-pk], [data-ma-pick]:not(:disabled), [data-ma-reset]');
  }
  let kingPicker;
  const classicTeam = () => pool === 'classic' ? kingPicker.state.club : '';
  function matches(a) {
    if (pool === 'pro' && (a.team === 'LEG' || a.team === 'FA') || pool === 'leg' && !(PH.history?.legend(a) ?? (a.team === 'LEG'))) return false;
    return !query || searchFields(a).some(s => s && normalize(s).includes(query));
  }
  function count(n) {
    const id = classicTeam();
    $('king-count').textContent = (id ? PH.history.describe(id) + ' · ' : '') + n + ' 人';
    $('king-search').placeholder = id ? '搜索队内球员' : '搜索球员';
    $('king-random').disabled = !n;
  }
  function init(handlers) {
    const menu = $('menu'), guide = $('rating-guide');
    guide.querySelector('.rating-bands').innerHTML = ratingBands.map(({ min, max, key, name }) => {
      return '<div class="rating-' + key + '"><span>' + name + '</span><b>' + min + '–' + max +
        '</b><i style="--pct:' + max + '%"></i></div>';
    }).join('');
    guide.addEventListener('close', () => { PH.input.clearSys(); PH.input.flush(); });
    guide.addEventListener('click', e => {
      if (e.target !== guide) return;
      const b = guide.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) guide.close();
    });

    menu.querySelector('.front-select-head').insertAdjacentHTML('beforeend', `
      <div class="arc-options">
        <button id="rating-button" aria-haspopup="dialog">评分色阶</button>
        <button class="density-tight" aria-pressed="false" title="切换标准和紧凑排列">紧凑</button>
      </div>`);
    $('rating-button').onclick = () => { PH.input.clearSys(); guide.showModal(); };
    const density = menu.querySelector('.density-tight');
    function compact(on) {
      menu.toggleAttribute('data-compact', on);
      density.setAttribute('aria-pressed', String(on));
      density.textContent = on ? '标准' : '紧凑';
    }
    try { compact(localStorage.getItem('ph_compact') === '1'); } catch {}
    density.onclick = () => {
      const on = !menu.hasAttribute('data-compact');
      compact(on);
      try { localStorage.setItem('ph_compact', on ? '1' : '0'); } catch {}
    };
    $('front-roster').insertAdjacentHTML('afterbegin', `
      <div class="king-tools">
        <div class="king-pool" role="group" aria-label="球员范围">
          <button data-scope="pro" aria-pressed="true">现役</button><button data-scope="classic" aria-pressed="false">经典</button><button data-scope="leg" aria-pressed="false">传奇</button><button data-scope="all" aria-pressed="false">全部</button>
        </div>
        <input id="king-search" type="search" aria-label="搜索球员或球队" autocomplete="off" placeholder="搜索球员" maxlength="48">
        <button id="king-filters" aria-expanded="false" aria-controls="front-teams front-positions">筛选</button>
        <button id="king-random">随机</button>
      </div>`);
    const grid = $('front-grid');
    kingPicker = classicPicker('king', grid, [], () => {
      $('king-search').value = query = '';
      handlers.filter();
    });
    $('king-search').insertAdjacentHTML('beforebegin', '<span id="king-count"></span>');
    $('king-random').onclick = handlers.random;
    $('king-filters').onclick = e => {
      const expanded = $('front-roster').classList.toggle('filters-open');
      e.currentTarget.setAttribute('aria-expanded', String(expanded));
      e.currentTarget.textContent = expanded ? '收起' : '筛选';
    };
    $('king-search').oninput = e => {
      query = normalize(e.target.value);
      handlers.filter(); grid.scrollTop = 0;
    };
    menu.querySelector('.king-pool').onclick = e => {
      const b = e.target.closest('[data-scope]'); if (!b) return;
      pool = b.dataset.scope;
      if (pool === 'classic') kingPicker.render(true);
      $('king-filters').setAttribute('aria-controls', pool === 'classic' ? 'front-positions' : 'front-teams front-positions');
      $('king-search').value = query = '';
      for (const item of b.parentElement.children) item.setAttribute('aria-pressed', String(item === b));
      handlers.filter(); grid.scrollTop = 0;
    };
    const paths = {
      local: 'M4 5h16v2h2v10h-2v2H4v-2H2V7h2zM6 12h5m-2.5-2.5v5M15 11h1m1 2h1',
      online: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m0 0q-8 10 0 20 8-10 0-20M2 12h20',
      practice: 'M12 3a9 9 0 1 0 9 9M12 8a4 4 0 1 0 4 4M12 12l9-9m-5 1v4h4'
    };
    const icon = path => '<svg aria-hidden="true" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" d="' + path + '"/></svg>';
    const choices = Array.from(menu.querySelectorAll('.arc-main button'));
    function highlight(b) { for (const item of choices) item.classList.toggle('active', item === b); }
    for (const b of choices) {
      b.insertAdjacentHTML('afterbegin', icon(paths[b.dataset.icon]));
      b.insertAdjacentHTML('beforeend', icon('M4 12h16m-7-7 7 7-7 7'));
      b.addEventListener('focus', () => highlight(b));
    }
    highlight(choices[0]);
  }
  PH.arcade = { init, classicPicker, classicNext, classicTeam, matches, count, ratingClass, ratingName, ratingBands, rookie, english, nameFields, searchFields, normalize };
})();
