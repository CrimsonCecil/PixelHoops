// 选人、选秀与球员详情共用同一份只读对比。切换参照不写回任何名单。
(() => {
  'use strict';
  const PH = window.PH;
  let dialog, source, tiers, esc, keys, pool, draft, ref, group, opener;
  const root = () => dialog?.open ? dialog : null;
  const close = () => { if (root()) { dialog.close(); PH.audio.play('ui'); } };
  const player = key => PH.game.ARCH[key];
  const groups = a => source.attrGroups(a, a);
  const title = a => a.full + ' · ' + a.pos + ' · ' + a.ovr;
  const tabs = () => ['综合', ...PH.attrGN, '徽章'];

  function connect(readers, names, escape, bindTips) {
    source = readers; tiers = names; esc = escape;
    dialog = document.createElement('dialog');
    dialog.id = 'pc-compare';
    dialog.className = 'pd-dialog';
    dialog.setAttribute('aria-labelledby', 'pc-title');
    dialog.innerHTML = `<header class="pd-head"><h2 id="pc-title">球星对比</h2>
      <span>高亮为单项最高分，差值与参照球星相比</span>
      <button type="button" class="pd-compare" data-exit>返回 ×</button></header>
      <section class="pc-body"><div id="pc-head"></div>
        <nav aria-label="对比项目"></nav><div id="pc-scroll" tabindex="0"></div></section>`;
    document.body.append(dialog);
    bindTips(dialog);
    dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dialog.addEventListener('close', () => {
      if (opener?.isConnected) opener.focus({ preventScroll:true });
    });
    dialog.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-exit')) return close();
      if (b.hasAttribute('data-ref')) {
        ref = Number(b.dataset.ref);
        render('[data-ref="' + ref + '"]', b);
      } else if (b.hasAttribute('data-count')) {
        if (keys.length === 3) {
          if (ref === 2) { keys = [keys[2], keys[0]]; ref = 0; }
          else keys.pop();
        } else keys.push(pool.find(k => !keys.includes(k)));
        render('[data-count]', b);
      } else if (b.hasAttribute('data-group')) {
        group = Number(b.dataset.group);
        switchGroup(b);
      }
    });
    dialog.addEventListener('change', e => {
      const i = Number(e.target.dataset.column);
      if (!Number.isInteger(i) || !pool.includes(e.target.value)) return;
      keys[i] = e.target.value;
      render('[data-column="' + i + '"]', e.target);
    });
    window.addEventListener('keydown', e => {
      if (!root()) return;
      e.stopImmediatePropagation();
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.target.hasAttribute('data-group') && ['ArrowLeft','ArrowRight'].includes(e.key)) {
        e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1);
      }
    }, true);
  }

  function show(candidates, button, limited = false) {
    if (root()) return;
    const chosen = [...new Set(candidates.filter(k => player(k)))];
    if (!chosen.length) return;
    draft = limited;
    pool = draft ? chosen : [...new Set([...chosen, ...PH.game.ROSTER])];
    if (pool.length < 2) return;
    keys = pool.slice(0, draft ? 3 : 2);
    ref = group = 0;
    opener = button;
    dialog.showModal();
    render('[data-group="0"]', button);
    PH.audio.play('ui');
  }

  function render(focus, previous) {
    const pad = previous?.classList.contains('pf');
    dialog.style.setProperty('--columns', keys.length);
    const options = i => pool.filter(k => k === keys[i] || !keys.includes(k)).map(k =>
      `<option value="${esc(k)}"${keys[i] === k ? ' selected' : ''}>${esc(title(player(k)))}</option>`).join('');
    const axis = pool.length < 3 ? '球星对比' : !draft ? '选择球星' :
      `<button type="button" data-count>${keys.length === 3 ? '只比两人' : '对比三人'}</button>`;
    dialog.querySelector('#pc-head').innerHTML = `<div class="pc-axis">${axis}</div>` +
      keys.map((k, i) => {
        const a = player(k);
        return `<div class="pc-star ${PH.vcl(a.ovr)}">
          <canvas data-face="${esc(k)}" width="32" height="32" aria-hidden="true"></canvas>
          <div><b>${esc(a.full)}</b><span>${esc(a.pos)} · ${a.ovr} OVR</span></div>
          <button type="button" data-ref="${i}" aria-pressed="${ref === i}" aria-label="以${esc(a.full)}为参照">${ref === i ? '参照' : '设为参照'}</button>
          ${keys.length < pool.length ? `<select data-column="${i}" aria-label="更换第 ${i + 1} 位球星">${options(i)}</select>` : ''}
        </div>`;
      }).join('');
    dialog.querySelectorAll('canvas').forEach(c => window.__portrait(c, c.dataset.face, 0));
    dialog.querySelector('nav').innerHTML = tabs().map((name, i) =>
      `<button type="button" data-group="${i}" aria-pressed="${i === group}">${name}</button>`).join('');
    drawRows();
    const target = dialog.querySelector(focus);
    target.focus({ preventScroll:true });
    if (pad) target.classList.add('pf');
  }

  function drawRows() {
    const players = keys.map(player), lists = players.map(groups);
    const badgeMode = group === tabs().length - 1;
    const line = (label, values, help, badge) => {
      const best = Math.max(...values.filter(Number.isFinite));
      const base = values[ref];
      const name = help ? `<button type="button" data-tip="${esc(help)}" aria-description="${esc(help)}">${esc(label)}</button>` : `<span>${esc(label)}</span>`;
      return `<div class="pc-row">${name}${values.map((v,i) => {
        if (v == null || (badge && v === 0)) return '<div>—</div>';
        const diff = base == null ? null : v - base;
        const value = badge ? source.bHex(badge, v) + tiers[v] : v;
        return `<div class="${v === best && values.some(x => x != null && x < best) ? 'pc-lead' : ''}">
          <b>${value}</b>${!badge && i !== ref && diff != null ?
          `<small class="${diff > 0 ? 'pd-trend-up' : diff < 0 ? 'pd-trend-down' : ''}">${diff > 0 ? '+' + diff : diff || '持平'}</small>` : ''}
          ${badge ? '' : `<i style="width:${v}%"></i>`}</div>`;
      }).join('')}</div>`;
    };
    let html = '';
    if (badgeMode) {
      const maps = players.map(a => new Map(source.bList(a, true)));
      const ids = new Set(maps.flatMap(m => [...m.keys()]));
      for (const k of ids) {
        const b = PH.game.BADGES[k];
        if (b) html += line(b.name, maps.map(m => m.get(k) || 0), b.desc, k);
      }
      if (!html) html = '<p>所选球星暂无徽章</p>';
    } else if (!group) {
      html = line('总评', players.map(a => a.ovr));
      lists[0].forEach(([label], i) => {
        html += line(label, lists.map(l => l[i][2]), label === '终结' ? '取最强打法的得分，切到终结查看各项能力。' : '');
      });
    } else {
      const entries = lists.map(l => l[group - 1]);
      const fields = new Map(entries.flatMap(g => g[3].map(r => [r[0], r])));
      for (const [k, [,label,,five]] of fields) {
        const hint = source.teamHints[k] || PH.game.ATTRS.find(r => r[0] === k)?.[2];
        html += line(label + (five ? ' · 5V5' : ''), entries.map(g => g[3].find(r => r[0] === k)?.[2]), hint);
      }
      for (const path of entries[ref][4]) {
        html += line(path.name, entries.map(g => g[4].find(p => p.name === path.name)?.score),
          path.pair.map(r => r[1]).join('和') + '的平均分');
      }
    }
    const scroll = dialog.querySelector('#pc-scroll');
    scroll.innerHTML = html;
    scroll.scrollTop = 0;
  }
  function switchGroup(button) {
    dialog.querySelectorAll('[data-group]').forEach(b => {
      b.setAttribute('aria-pressed', String(b === button));
      b.classList.remove('pf');
    });
    button.classList.add('pf');
    button.focus({ preventScroll:true });
    drawRows();
  }
  function step(d) {
    group = (group + d + tabs().length) % tabs().length;
    const button = dialog.querySelector('[data-group="' + group + '"]');
    switchGroup(button);
  }
  PH.playerCompare = { connect, show, root, close, step };
})();
