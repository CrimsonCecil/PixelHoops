// 经理人换人区。赛前交换交给战术草稿，比赛中只提交预约，不改动场上名单。
(function () {
  const PH = window.PH;
  const star = key => PH.game.ARCH[key];
  function assignment(p) {
    const g = PH.game.G;
    if (g.phase !== 'live') return '';
    if (g.off === 0) return p.m3 ? PH.T3.M_NAME[p.m3.m] : '';
    return p.opp?.arch.name || '';
  }
  function card(key, slot, rotation, interactive) {
    const a = star(key), bench = slot < 0, playing = rotation && !bench;
    const role = bench ? '替补' : rotation ? '场上' : '首发';
    const info = bench ? '替补<span class="mb-long"> · </span>' + a.pos : PH.manager.positions[slot];
    const stat = playing && PH.game.G.stats[slot];
    const task = playing && assignment(PH.game.G.players[slot]);
    const prefix = playing && PH.game.G.off === 0 ? '进攻意图 · ' : '防守 · ';
    const energy = rotation && Math.round(rotation.energy(key));
    const action = bench ? 'data-mb-reserve="' + key + '"' : 'data-mb-slot="' + slot + '"';
    const tag = interactive ? 'button' : 'div';
    return `<${tag} class="mb-player${bench?' mb-reserve':''}" ${interactive?'type="button" '+action:''}
      title="${role} · ${a.full} · ${a.pos} · ${PH.PT.of(a).name}">
      <canvas width="32" height="32" data-gm-face="${key}" data-side="0" aria-hidden="true"></canvas>
      <span class="mb-name">${a.name}</span>
      ${rotation ? `<span class="mb-energy" aria-label="体力 ${energy}%" title="体力 ${energy}%" data-level="${energy<30?'low':energy<60?'mid':'high'}">
        <svg viewBox="0 0 12 16" aria-hidden="true"><path d="M6 0H12L7 6H11L1 16L4 9H0Z"/></svg>${energy}%</span>` : ''}
      ${playing ? `<span class="mg-task" title="${task?prefix+task:''}">${task?`<span class="mb-long">${prefix}</span>${task}`:PH.PT.of(a).name}</span>
        <span class="mb-stats"><span>${stat.pts||0}分</span><span>${stat.fga||0}出手</span><span>${stat.ast||0}助攻</span></span>` :
        `<span class="mb-info">${info}</span><b class="${PH.vcl(a.ovr)}">${a.ovr}</b>`}
      <span class="mb-mark"></span>
    </${tag}>`;
  }
  function mount(el, {team, reserves, rotation, onSub}) {
    const active = reserves.length > 0, live = !!rotation;
    el.onclick = null;
    el.hidden = !active && !live;
    if (el.hidden) { el.replaceChildren(); return; }
    const list = (keys, bench) => keys.map((k,i)=>card(k,bench?-1:i,rotation,active)).join('');
    el.innerHTML = `<div class="mb-row${live?' mb-live':''}${active?' mb-subs':''}" style="--mb-share:${reserves.length}fr">
      ${active ? `<div class="mb-action">
        <span class="mb-title"><svg viewBox="0 0 22 18" aria-hidden="true"><path d="M1 5H19L15 1M21 13H3L7 17"/></svg>${live?'换人':'调整首发'}</span>
        <button type="button" data-mb-cancel hidden>取消换人</button>
        <span role="status"></span></div>` : ''}
      <div class="mb-floor" role="group" aria-label="${live?'场上':'首发'}">${list(team,false)}</div>
      ${active ? `<div class="mb-bench" role="group" aria-label="替补">${list(reserves,true)}</div>` : ''}
    </div>`;
    el.querySelectorAll('canvas').forEach(c=>window.__portrait(c,c.dataset.gmFace,0));
    if (!active) return;

    const players = [...el.querySelectorAll('.mb-player')], cancel = el.querySelector('[data-mb-cancel]');
    const status = el.querySelector('[role=status]');
    let slot = -1, key = null;
    function refresh(failed = false) {
      const pending = rotation?.pending;
      cancel.hidden = !pending;
      el.querySelector('.mb-title').hidden = !!pending;
      status.textContent = failed ? '操作失败，请重试' : pending ? '下次死球生效' :
        slot >= 0 ? '选择替补' : key ? (live?'选择换下谁':'选择首发') :
        live ? '下次死球生效' : '首发 ⇄ 替补';
      for (const b of players) {
        const out = b.dataset.mbSlot != null;
        const selected = out ? +b.dataset.mbSlot === (pending?.slot ?? slot) : b.dataset.mbReserve === (pending?.key ?? key);
        b.disabled = !!pending;
        b.setAttribute('aria-pressed',String(selected));
        b.querySelector('.mb-mark').textContent = selected ? (out?'换下':'换上') : '';
      }
    }
    el.onclick = e=>{
      e.stopPropagation();
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      PH.audio.play('ui');
      const pending = rotation?.pending;
      if (b === cancel) {
        if (!pending) return;
        if (!onSub(pending.slot,null)) { refresh(true); return; }
        refresh();
        players[pending.slot].focus({preventScroll:true});
        return;
      }
      if (pending) return;
      if (b.dataset.mbSlot != null) {
        const i = +b.dataset.mbSlot;
        slot = slot === i ? -1 : i;
      } else {
        const k = b.dataset.mbReserve;
        key = key === k ? null : k;
      }
      if (slot < 0 || !key) { refresh(); return; }
      const accepted = onSub(slot,key);
      // 赛前成功后由外层重建面板，不能再修改旧的节点。
      if (accepted && !live) return;
      slot = -1; key = null;
      refresh(!accepted);
      if (accepted && !cancel.hidden) cancel.focus({preventScroll:true});
    };
    refresh();
  }
  PH.managerBench = { mount };
})();
