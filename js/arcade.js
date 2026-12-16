// 主菜单与球员卡共用的交互和评分色阶。球员、比赛和房间状态仍由各自模块管理。
(function () {
  const PH = window.PH, $ = id => document.getElementById(id);
  const bands = [
    [0, 'grey', '灰'], [55, 'white', '白'], [64, 'green', '绿'], [72, 'blue', '蓝'],
    [80, 'purple', '紫'], [88, 'orange', '橙'], [95, 'gold', '金']
  ];
  PH.ratingIndex = n => {
    for (let i = bands.length - 1; i > 0; i--) if (n >= bands[i][0]) return i;
    return 0;
  };
  const ratingClass = n => 'rating-' + bands[PH.ratingIndex(n)][1];
  function init() {
    const menu = $('menu'), guide = $('rating-guide');
    guide.querySelector('.rating-bands').innerHTML = bands.map(([min, key, name], i) => {
      const max = (bands[i + 1]?.[0] ?? 100) - 1;
      return '<div class="rating-' + key + '"><span>' + name + '</span><b>' + min + '–' + max +
        '</b><i style="--pct:' + max + '%"></i></div>';
    }).reverse().join('');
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
    const paths = {
      local: 'M4 5h16v2h2v10h-2v2H4v-2H2V7h2zM6 12h5m-2.5-2.5v5M15 11h1m1 2h1',
      online: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m0 0q-8 10 0 20 8-10 0-20M2 12h20',
      friends: 'M3 21V5h10v16H3zm7-8v-2M15 11h7m-3-3 3 3-3 3'
    };
    const icon = path => '<svg aria-hidden="true" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" d="' + path + '"/></svg>';
    const choices = Array.from(menu.querySelectorAll('.arc-main button'));
    function highlight(b) { for (const item of choices) item.classList.toggle('active', item === b); }
    for (const b of choices) {
      b.insertAdjacentHTML('afterbegin', icon(paths[b.dataset.icon]));
      b.insertAdjacentHTML('beforeend', icon('M4 12h16m-7-7 7 7-7 7'));
      b.addEventListener('pointerenter', () => highlight(b));
      b.addEventListener('focus', () => highlight(b));
    }
    highlight(choices[0]);
  }
  PH.arcade = { init, ratingClass };
})();
