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
  // 暂停调战术可即时重排攻防分工。只更新当前在场者，避免清空待配对的换人。
  function refreshTasks(el) {
    el.querySelectorAll('.mb-floor .mg-task').forEach((node,i)=>{
      const p=PH.game.G.players[i];
      node.title=node.textContent=assignment(p) || PH.PT.of(p.arch).name;
    });
  }
  // 赛前直接在球员卡片上配对。待机卡只做标记，动词和亮色留给第二次点击。
  function shortcut(el,button) {
    const slot=button.dataset.lead, desk=el.closest('.mb-desk');
    const selected=button.getAttribute('aria-pressed')==='true';
    desk.querySelector('[data-mt-tab=tactics][aria-pressed=false]')?.click();
    desk.querySelector(`[data-plan=core][data-choice="${selected?-1:slot}"]`).click();
  }
  function lead(i,name) {
    return `<button type="button" data-lead="${i}" aria-label="${name}优先发起" title="优先发起，再点恢复均衡"><span>★</span>发起</button>`;
  }
  function lineup(el,draft,drop) {
    const {team,reserves}=draft;
    const card=(key,i)=>{
      const a=star(key), bench=i<0;
      return `<button type="button" ${bench?action(key,i):`data-slot="${i}"`} title="${a.full} · ${a.pos}">
        <span class="mb-position">${bench?a.pos:PH.manager.positions[i]}<b class="${PH.vcl(a.ovr)}">${a.ovr}</b></span>
        ${face(key)}<span class="mb-name">${a.name}</span>
        <span class="mb-intent"></span></button>`;
    };
    el.innerHTML=`<div class="mb-guide"><span role="status"></span><small>首发总评 <b>${PH.manager.average(team)}</b></small></div>
      <section><h2>首发</h2><div>${team.map((k,i)=>`<div class="mb-person">${card(k,i)}${lead(i,star(k).name)}</div>`).join('')}</div></section>
      ${reserves.length?`<section class="mb-spares"><h2>替补</h2><div>${reserves.map(k=>card(k,-1)).join('')}</div></section>`:''}`;
    const buttons=[...el.querySelectorAll('[data-slot],[data-mb-reserve]')];
    const save=el.closest('#manager-board').querySelector('[data-act=apply]');
    const position=b=>b.dataset.mbReserve?{key:b.dataset.mbReserve}:{slot:+b.dataset.slot};
    let waiting=null;
    function refresh() {
      save.disabled=!!waiting || !draft.undo.length || !!draft.stale;
      const source=waiting && position(waiting);
      const name=source && star(source.key || team[source.slot]).name;
      el.querySelector('[role=status]').textContent=!source ?
        (reserves.length?'拖动或依次点两人换人、换位。':'拖动或点两名首发换位。') :
        source.key ? name+' 待上场，点一名亮起的首发。' :
        reserves.length ? name+' 待下场，点一名亮起的替补。' : name+' 待换位，再点另一名首发。';
      for (const b of buttons) {
        const {key,slot}=position(b), chosen=waiting===b;
        const target=source && !chosen && (!!key!==!!source.key || !reserves.length);
        const otherSlot=source && !chosen && !key && !source.key;
        const verb=chosen?(key?'待上场':reserves.length?'待下场':'待换位'):
          otherSlot?'⇄ 换位':target?(key?'↑ 换上':'↓ 换下'):key?'换上':reserves.length?'换下':'换位';
        b.classList.toggle('mb-next',!!target);
        b.setAttribute('aria-pressed',String(chosen));
        b.setAttribute('aria-label',star(key || team[slot]).full+'，'+verb+(chosen?'，再点取消':''));
        b.querySelector('.mb-intent').textContent=verb;
      }
    }
    el.querySelectorAll('canvas').forEach(c=>window.__portrait(c,c.dataset.gmFace,0));
    el.onclick=e=>{
      const b=e.target.closest('button');
      if (!b || draft.stale) return;
      e.stopPropagation();
      if (b.dataset.lead!=null) return shortcut(el,b);
      PH.audio.play('ui');
      if (waiting && b!==waiting && !(b.dataset.mbReserve && waiting.dataset.mbReserve)) {
        drop(position(waiting),position(b));
        return;
      }
      waiting=b===waiting?null:b;
      refresh();
    };
    refresh();
    return {refresh};
  }
  function line(key,slot,rotation,box,active) {
    const a=star(key), bench=slot<0, stats=box.rows.get(key);
    const task=bench ? a.pos : assignment(PH.game.G.players[slot]) || PH.PT.of(a).name;
    const energy=Math.round(rotation.energy(key));
    const values=stats ? stats.map(({value,heat},i)=>{
      const c=box.columns[i];
      return `<span class="mb-stat ${heat}" data-stat="${c.key}" title="${c.hint}" aria-label="${c.name} ${value}"><small>${c.name}</small>${value}</span>`;
    }).join('') : '<span class="mb-idle">未上场</span>';
    return `<div class="mb-line${bench?' mb-reserve':''}">
      <button type="button" class="mb-player${active?' mb-swap':''}" ${active?action(key,slot):`data-mb-detail="${key}" aria-haspopup="dialog" aria-label="查看${a.full}的属性"`}>
        ${active?'<span class="mb-verb"></span>':''}
        <span class="mb-who">${face(key)}<span class="mb-name">${a.name}</span></span>
        <span class="mb-energy" data-level="${energy<30?'low':energy<60?'mid':'high'}" aria-label="体力 ${energy}%">
          <svg viewBox="0 0 12 16" aria-hidden="true"><path d="M6 0H12L7 6H11L1 16L4 9H0Z"/></svg>${energy}%</span>
        <span class="${bench?'mb-role':'mg-task'}" title="${task}">${bench?'替补<span>·'+task+'</span>':task}</span>
        <span class="mb-stats">${values}</span>
      </button>
      ${bench?'':lead(slot,a.name)}
      ${active?`<button class="mb-detail" type="button" data-mb-detail="${key}" aria-haspopup="dialog" aria-label="查看${a.full}的属性">属性</button>`:''}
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
        waiting.length ? (needBench?'点亮起的替补换上':'点亮起的场上球员换下') :
        count ? (full?'已选好 '+count+' 组':'可再换 1 人') :
        '拖动或点选两人换人';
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
        const idle=chosen && i>=count;
        b.classList.toggle('mb-waiting',idle);
        b.setAttribute('aria-label',chosen?'撤销第'+(i+1)+'组，'+label(list[i]):verb+name);
        b.querySelector('.mb-verb').innerHTML=idle?(out?'待下场':'待上场'):
          chosen?`<b>${i+1}</b>${verb}`:(out?'↓':'↑')+verb;
      }
    }
    refresh();
    function select(b) {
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
    }
    // 拖动明确指定一组，不消耗排在前面的其他待选球员。
    function available({slot,key}) {
      return !rotation.pending?.some(s=>s.slot===slot || s.key===key);
    }
    function drop(from,to) {
      if (!available(from) || !available(to)) return;
      const {slot,key}={...from,...to};
      if (!onSub(slot,key)) return refresh(true);
      const i=waiting.findIndex(s=>s.slot===slot || s.key===key);
      if (i>=0) waiting.splice(i,1);
      refresh();
    }
    return {team,select,available,drop};
  }
  function mount(el,{team,reserves,rotation,onSub}) {
    const active=reserves.length>0, box=PH.BXH.managerRows();
    const list=(keys,bench)=>keys.map((k,i)=>line(k,bench?-1:i,rotation,box,active)).join('');
    const controls=active ? `<div class="mb-order">
      <span role="status"></span><div class="mb-pairs"></div>
      <button type="button" data-mb-cancel hidden>取消换人</button><span class="mb-time">下次开球换人</span>
    </div>` : '';
    const legend=box.heat ? '<span class="mb-legend"><span>领先</span><span>突出</span><span>低效</span></span>' : '';
    const hint=active?'场上 / 替补':'暂无替补，赛后补强可签入新援';
    el.innerHTML=`<div class="mb-options"><span class="mb-hint">${hint}</span>${legend}
        <button type="button" data-mb-stats aria-expanded="false">展开数据</button></div>
      <div class="mb-row mb-live${active?' mb-subs':''}" style="--mb-count:${box.columns.length};--mb-half:${Math.ceil(box.columns.length/2)}">
        <div class="mb-line mb-columns" aria-hidden="true"><div>
          ${active?'<span>换人</span>':''}<span>我方球员</span><span>体力</span><span>场上任务</span>
          <span class="mb-stats">${box.columns.map(c=>`<span title="${c.hint}">${c.name}</span>`).join('')}</span>
        </div></div>
        <div class="mb-floor" role="group" aria-label="场上">${list(team,false)}</div>
        ${active?`<div class="mb-bench" role="group" aria-label="替补">${list(reserves,true)}</div>`:''}
      </div>${controls}`;
    el.querySelectorAll('canvas').forEach(c=>window.__portrait(c,c.dataset.gmFace,0));
    const swap=active && substitutions(el,team,reserves,rotation,onSub);
    el.onclick=e=>{
      e.stopPropagation();
      const b=e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.mbDetail) {
        const keys=[...team,...reserves,...PH.game.G.players.slice(3).map(p=>p.arch.key)];
        PH.playerDetail.show(star(b.dataset.mbDetail),0,'临场指挥',b,'返回指挥',{keys,draft:true},'attributes');
        return;
      }
      if (b.dataset.lead!=null) return shortcut(el,b);
      PH.audio.play('ui');
      if (b.hasAttribute('data-mb-stats')) {
        const expand=b.getAttribute('aria-expanded')!=='true';
        b.setAttribute('aria-expanded',String(expand));
        b.textContent=expand?'收起数据':'展开数据';
        return;
      }
      if (swap) swap.select(b);
    };
    return swap;
  }
  PH.managerBench={lineup,mount,refreshTasks};
})();
