// 街区经理人 · 赛前换首发，临场查阅球员表现并安排同一次死球的换人。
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
      ${active?`<button type="button" class="mb-swap" ${action(key,slot)} aria-label="${swap}${a.name}">${swap}</button>`:''}
      <button type="button" class="mb-player" data-mb-detail="${key}" aria-haspopup="dialog"
        title="${a.full} · 查看属性" aria-label="查看${a.full}的属性">
        <span class="mb-who">${face(key)}<span class="mb-name">${a.name}</span><span aria-hidden="true">↗</span></span>
        <span class="mb-energy" data-level="${energy<30?'low':energy<60?'mid':'high'}" aria-label="体力 ${energy}%">
          <svg viewBox="0 0 12 16" aria-hidden="true"><path d="M6 0H12L7 6H11L1 16L4 9H0Z"/></svg>${energy}%</span>
        <span class="${bench?'mb-role':'mg-task'}" title="${task}">${bench?'替补<span>·'+task+'</span>':task}</span>
        <span class="mb-stats">${values}</span>
      </button>
    </div>`;
  }
  // 只有配好的组合送进比赛。先选多个场上球员或多个替补时，按点击顺序逐组配对。
  function substitutions(el,team,reserves,rotation,onSub) {
    const buttons=[...el.querySelectorAll('.mb-swap')], waiting=[];
    const cancel=el.querySelector('[data-mb-cancel]'), pairs=el.querySelector('.mb-pairs');
    const status=el.querySelector('[role=status]'), resume=el.closest('.mg-desk')?.querySelector('[data-act=resume]');
    const selected=()=>[...(rotation.pending || []), ...waiting];
    const label=s=>s.key && s.slot!=null ? star(s.key).name+' 换下 '+star(team[s.slot]).name :
      s.key ? star(s.key).name+' 上，选谁下场' : star(team[s.slot]).name+' 下，选谁上场';
    const entry=b=>b.dataset.mbSlot!=null ? {slot:+b.dataset.mbSlot} : {key:b.dataset.mbReserve};
    const index=(list,b)=>list.findIndex(s=>b.dataset.mbSlot!=null ? s.slot===+b.dataset.mbSlot : s.key===b.dataset.mbReserve);
    function refresh(failed=false) {
      const list=selected(), count=rotation.pending?.length || 0;
      const needBench=waiting[0]?.slot!=null, full=list.length===reserves.length;
      status.textContent=failed ? '换人未成功，请重试' :
        waiting.length ? '第 '+(count+1)+' 组，点「'+(needBench?'换上':'换下')+'」' :
        count ? (full?'已选好 '+count+' 组':'可再换 1 人') :
        '先点「换下」，再点「换上」'+(reserves.length>1?'，可连选 2 人':'');
      cancel.hidden=!list.length;
      cancel.textContent=list.length>1?'全部撤销':'取消换人';
      if (resume) resume.textContent=count ? (waiting.length?'仅换 ':'换 ')+count+' 人并继续 →' :
        waiting.length?'不换人，继续 →':'继续比赛 →';
      pairs.replaceChildren(...list.map((s,i)=>{
        const chip=document.createElement('button');
        chip.type='button'; chip.dataset.mbUndo=i;
        chip.setAttribute('aria-label','撤销第'+(i+1)+'组，'+label(s));
        chip.innerHTML=`<b>${i+1}</b><span class="mb-in">${s.key?star(s.key).name:'选谁上场'}</span>
          换下<span class="mb-out">${s.slot!=null?star(team[s.slot]).name:'选谁下场'}</span><span aria-hidden="true">×</span>`;
        return chip;
      }));
      for (const b of buttons) {
        const i=index(list,b), out=b.dataset.mbSlot!=null, chosen=i>=0;
        const verb=out?'换下':'换上', name=star(out?team[+b.dataset.mbSlot]:b.dataset.mbReserve).name;
        const target=waiting.length>0 && needBench!==out && !chosen;
        b.disabled=!chosen && full && !target;
        b.classList.toggle('mb-next',target);
        b.setAttribute('aria-pressed',String(chosen));
        b.setAttribute('aria-label',chosen?'撤销第'+(i+1)+'组，'+label(list[i]):verb+name);
        b.innerHTML=chosen?`<b>${i+1}</b>${verb}<span aria-hidden="true">×</span>`:(out?'↓ ':'↑ ')+verb;
      }
    }
    refresh();
    return b=>{
      const list=selected(), count=rotation.pending?.length || 0;
      if (b===cancel) {
        if (count && !onSub(null,null)) return refresh(true);
        waiting.length=0;
        refresh();
        buttons[0].focus({preventScroll:true});
        return;
      }
      const i=b.dataset.mbUndo!=null ? +b.dataset.mbUndo : index(list,b);
      if (i>=0) {
        const s=list[i];
        if (i<count) {
          if (!onSub(s.slot,null)) return refresh(true);
        } else waiting.splice(i-count,1);
        refresh();
        if (b.dataset.mbUndo!=null) buttons[s.slot??team.length+reserves.indexOf(s.key)].focus({preventScroll:true});
        return;
      }
      const next=entry(b);
      if (waiting.length && (next.slot!=null)!==(waiting[0].slot!=null)) {
        const {slot,key}={...waiting[0],...next};
        if (!onSub(slot,key)) return refresh(true);
        waiting.shift();
      } else waiting.push(next);
      refresh();
    };
  }
  function mount(el,{team,reserves,rotation,onSub,onPick}) {
    const active=reserves.length>0, live=!!rotation;
    el.onclick=null;
    el.hidden=!active && !live;
    if (el.hidden) { el.replaceChildren(); return; }
    const box=live && PH.BXH.managerRows();
    const list=(keys,bench)=>keys.map((k,i)=>live ? line(k,bench?-1:i,rotation,box,active) : starter(k,bench?-1:i)).join('');
    const controls=!active ? '' : live ? `<div class="mb-order">
      <span role="status"></span><div class="mb-pairs"></div>
      <button type="button" data-mb-cancel hidden>取消换人</button><span class="mb-time">下次开球时生效</span>
    </div>` : '<div class="mb-action"><span class="mb-title">默认首发</span><span role="status"></span></div>';
    const legend=live && box.heat ? '<span class="mb-legend"><span>领先</span><span>突出</span><span>低效</span></span>' : '';
    const toggle=active ? '<button type="button" data-mb-stats aria-expanded="false">展开数据</button>' : '';
    const hint=active?'点球员查看属性 ↗':'暂无替补，赛后补强可签入新援';
    const top=live ? `<div class="mb-titlebar"><h2>临场指挥</h2>${toggle}<span class="mb-hint">${hint}</span>${legend}<em>${PH.game.G.score.join(' – ')}</em></div>` : '';
    const head=live ? `<div class="mb-line mb-columns" aria-hidden="true">${active?'<span>换人</span>':''}<div>
      <span>我方球员</span><span>体力</span><span>场上任务</span>
      <span class="mb-stats">${box.columns.map(c=>`<span title="${c.hint}">${c.name}</span>`).join('')}</span>
      </div></div>` : controls;
    el.innerHTML=`${top}<div class="mb-row${live?' mb-live':''}${active?' mb-subs':''}" style="--mb-share:${reserves.length}fr;--mb-count:${live?box.columns.length:0};--mb-half:${live?Math.ceil(box.columns.length/2):0}">
      ${head}<div class="mb-floor" role="group" aria-label="${live?'场上':'首发'}">${list(team,false)}</div>
      ${active?`<div class="mb-bench" role="group" aria-label="替补">${list(reserves,true)}</div>`:''}
    </div>${live?controls:''}`;
    el.querySelectorAll('canvas').forEach(c=>window.__portrait(c,c.dataset.gmFace,0));

    const swap=live && active && substitutions(el,team,reserves,rotation,onSub);
    const players=[...el.querySelectorAll('[data-mb-slot],[data-mb-reserve]')];
    let slot=-1, key=null;
    function refresh(failed=false) {
      el.querySelector('[role=status]').textContent=failed ? '操作失败，请重试' :
        slot>=0 ? '点替补或另一首发' : key ? '点首发换下' : '点替补，再点首发';
      for (const b of players) {
        const out=b.dataset.mbSlot!=null;
        const selected=out ? +b.dataset.mbSlot===slot : b.dataset.mbReserve===key;
        b.setAttribute('aria-pressed',String(selected));
        b.querySelector('.mb-mark').textContent=selected ? (out?'换下':'换上') : '';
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
      if (b.hasAttribute('data-mb-stats')) {
        const expand=b.getAttribute('aria-expanded')!=='true';
        b.setAttribute('aria-expanded',String(expand));
        b.textContent=expand?'收起数据':'展开数据';
        return;
      }
      if (live) return swap && swap(b);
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
      if (accepted) return;
      slot=-1; key=null;
      refresh(!accepted);
    };
    if (active && !live) refresh();
    if (onPick) return (nextSlot,nextKey)=>{ slot=nextSlot; key=nextKey; refresh(); };
  }
  PH.managerBench={mount};
})();
