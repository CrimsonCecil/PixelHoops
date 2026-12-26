// 街区经理人 · 赛前换首发，临场查阅球员表现并单独预约换人。
(function () {
  const PH = window.PH;
  const star = key => PH.game.ARCH[key];
  const face = key => `<canvas width="32" height="32" data-gm-face="${key}" data-side="0" aria-hidden="true"></canvas>`;
  const action = (key,slot) => slot < 0 ? `data-mb-reserve="${key}"` : `data-mb-slot="${slot}"`;
  function assignment(p) {
    const g = PH.game.G;
    if (g.phase !== 'live') return '';
    if (g.off === 0) return p.m3 ? PH.T3.M_NAME[p.m3.m] : '';
    return p.opp?.arch.name || '';
  }
  function starter(key,slot) {
    const a=star(key), bench=slot<0;
    return `<button class="mb-player${bench?' mb-reserve':''}" type="button" ${action(key,slot)}
      title="${bench?'替补':'首发'} · ${a.full} · ${a.pos} · ${PH.PT.of(a).name}">
      ${face(key)}<span class="mb-name">${a.name}</span>
      <span class="mb-info">${bench?'替补 · '+a.pos:PH.manager.positions[slot]}</span><b class="${PH.vcl(a.ovr)}">${a.ovr}</b>
      <span class="mb-mark"></span></button>`;
  }
  function line(key,slot,rotation,box,active) {
    const a=star(key), bench=slot<0, stats=box.rows.get(key);
    const task=bench ? a.pos : assignment(PH.game.G.players[slot]) || PH.PT.of(a).name;
    const energy=Math.round(rotation.energy(key)), swap=bench?'换上':'换下';
    const values=stats ? stats.map(({value,heat},i)=>{
      const c=box.columns[i];
      return `<span class="mb-stat ${heat}" data-stat="${c.key}" title="${c.hint}" aria-label="${c.name} ${value}"><small>${c.name}</small>${value}</span>`;
    }).join('') : '<span class="mb-idle">未上场</span>';
    return `<div class="mb-line${bench?' mb-reserve':''}">
      <button type="button" class="mb-player" data-mb-detail="${key}" aria-haspopup="dialog"
        title="${a.full} · 查看属性" aria-label="查看${a.full}的属性">
        <span class="mb-who">${face(key)}<span class="mb-name">${a.name}</span><span aria-hidden="true">↗</span></span>
        <span class="mb-energy" data-level="${energy<30?'low':energy<60?'mid':'high'}" aria-label="体力 ${energy}%">
          <svg viewBox="0 0 12 16" aria-hidden="true"><path d="M6 0H12L7 6H11L1 16L4 9H0Z"/></svg>${energy}%</span>
        <span class="${bench?'mb-role':'mg-task'}" title="${task}">${bench?'替补<span>·'+task+'</span>':task}</span>
        <span class="mb-stats">${values}</span>
      </button>
      ${active?`<button type="button" class="mb-swap" ${action(key,slot)} aria-label="${swap}${a.name}">${swap}</button>`:''}
    </div>`;
  }
  function mount(el,{team,reserves,rotation,onSub,onPick}) {
    const active=reserves.length>0, live=!!rotation;
    el.onclick=null;
    el.hidden=!active && !live;
    if (el.hidden) { el.replaceChildren(); return; }
    const box=live && PH.BXH.managerRows();
    const list=(keys,bench)=>keys.map((k,i)=>live ? line(k,bench?-1:i,rotation,box,active) : starter(k,bench?-1:i)).join('');
    const controls=active ? `<div class="mb-action">
      ${live?'':'<span class="mb-title">默认首发</span>'}
      <span role="status"></span><button type="button" data-mb-cancel hidden>取消换人</button>
    </div>`:'';
    const legend=live && box.heat ? '<span class="mb-legend"><span>领先</span><span>突出</span><span>低效</span></span>' : '';
    const top=live ? `<div class="mb-titlebar"><h2>临场指挥</h2><span class="mb-hint">点球员查看属性 ↗</span>${legend}${controls}<em>${PH.game.G.score.join(' – ')}</em></div>` : '';
    const head=live ? `<div class="mb-line mb-columns" aria-hidden="true"><div>
      <span>我方球员</span><span>体力</span><span>场上任务</span>
      <span class="mb-stats">${box.columns.map(c=>`<span title="${c.hint}">${c.name}</span>`).join('')}</span>
      </div>${active?'<span>换人</span>':''}</div>` : controls;
    el.innerHTML=`${top}<div class="mb-row${live?' mb-live':''}${active?' mb-subs':''}" style="--mb-share:${reserves.length}fr;--mb-count:${live?box.columns.length:0};--mb-half:${live?Math.ceil(box.columns.length/2):0}">
      ${head}<div class="mb-floor" role="group" aria-label="${live?'场上':'首发'}">${list(team,false)}</div>
      ${active?`<div class="mb-bench" role="group" aria-label="替补">${list(reserves,true)}</div>`:''}
    </div>`;
    el.querySelectorAll('canvas').forEach(c=>window.__portrait(c,c.dataset.gmFace,0));

    const players=[...el.querySelectorAll('[data-mb-slot],[data-mb-reserve]')], cancel=el.querySelector('[data-mb-cancel]');
    const status=el.querySelector('[role=status]');
    let slot=-1, key=null;
    function refresh(failed=false) {
      const pending=rotation?.pending;
      cancel.hidden=!pending;
      status.textContent=failed ? '操作失败，请重试' : pending ? '下次死球生效' :
        slot>=0 ? (live?'选择替补':'点替补或另一首发') : key ? (live?'选择换下谁':'点首发换下') : live ? '死球时换人' : '点替补，再点首发';
      for (const b of players) {
        const out=b.dataset.mbSlot!=null;
        const selected=out ? +b.dataset.mbSlot===(pending?.slot??slot) : b.dataset.mbReserve===(pending?.key??key);
        b.disabled=!!pending;
        b.setAttribute('aria-pressed',String(selected));
        if (!live) b.querySelector('.mb-mark').textContent=selected ? (out?'换下':'换上') : '';
      }
    }
    el.onclick=e=>{
      e.stopPropagation();
      const b=e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.mbDetail) {
        const keys=[...team,...reserves,...PH.game.G.players.slice(3).map(p=>p.arch.key)];
        PH.playerDetail.show(star(b.dataset.mbDetail),0,'临场指挥',b,'返回指挥',{keys,draft:true},'attributes');
        return;
      }
      PH.audio.play('ui');
      const pending=rotation?.pending;
      if (b===cancel) {
        if (!pending) return;
        if (!onSub(pending.slot,null)) { refresh(true); return; }
        refresh();
        players[pending.slot].focus({preventScroll:true});
        return;
      }
      if (pending) return;
      if (onPick) {
        onPick(b.dataset.mbSlot,b.dataset.mbReserve);
        return;
      }
      if (b.dataset.mbSlot!=null) {
        const i=+b.dataset.mbSlot;
        slot=slot===i ? -1 : i;
      } else {
        const k=b.dataset.mbReserve;
        key=key===k ? null : k;
      }
      if (slot<0 || !key) { refresh(); return; }
      const accepted=onSub(slot,key);
      if (accepted && !live) return;
      slot=-1; key=null;
      refresh(!accepted);
      if (accepted && !cancel.hidden) cancel.focus({preventScroll:true});
    };
    if (active) refresh();
    if (onPick) return (nextSlot,nextKey)=>{ slot=nextSlot; key=nextKey; refresh(); };
  }
  PH.managerBench={mount};
})();
