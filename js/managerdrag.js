// 只绑定赛前名单。用同一套位置索引识别名单、位置卡和球场头像。
(function () {
  const PH=window.PH, M=PH.manager;
  const selector='button[data-mb-slot],button[data-mb-reserve],button[data-token],button[data-slot]';
  const player=k=>PH.game.ARCH[k];
  function position(button) {
    const d=button.dataset;
    return d.mbReserve ? {key:d.mbReserve} : {slot:+(d.slot ?? d.token ?? d.mbSlot)};
  }
  function mount(root,getDraft) {
    const menu=root.closest('#menu');
    let drag, suppressClick=false, scrollFrame;
    function targetAt(x,y) {
      const b=document.elementFromPoint(x,y)?.closest(selector);
      if (!b || !root.contains(b)) return null;
      const to=position(b), from=drag.from;
      return from.slot===to.slot ? null : b; // 同位置的多个入口、两张替补卡均不可交换。
    }
    function preview(x,y) {
      const {ghost,from,draft,who}=drag, target=targetAt(x,y);
      if (target!==drag.target) {
        drag.target?.classList.remove('mdr-over');
        drag.target=target;
        target?.classList.add('mdr-over');
        const text=ghost.querySelector('small');
        if (!target) text.textContent='拖到另一名球员上';
        else {
          const to=position(target), sub=from.key || to.key, slot=from.slot ?? to.slot;
          if (sub) {
            const next=draft.team.map((k,i)=>i===slot?sub:k);
            text.textContent=`${player(sub).name} 换下 ${player(draft.team[slot]).name} · 总评 ${M.average(draft.team)} → ${M.average(next)}`;
          } else text.textContent=player(who).name+' ⇄ '+player(draft.team[to.slot]).name+' · 互换位置';
        }
      }
      // 更新文案后再量尺寸，避免靠屏幕边缘时截掉总评。
      const left=Math.max(5,Math.min(innerWidth-ghost.offsetWidth-5,x-ghost.offsetWidth/2));
      const edge=target?.getBoundingClientRect().top ?? y;
      const top=edge>ghost.offsetHeight+12 ? Math.min(y-16,edge-8)-ghost.offsetHeight
        : y<ghost.offsetHeight+30 ? y+30 : y-ghost.offsetHeight-30;
      ghost.style.transform=`translate(${left}px,${top}px)`;
    }
    function scroll() {
      scrollFrame=0;
      if (!drag?.ghost) return;
      const {x,y}=drag;
      const delta=y<40 ? -9 : y>innerHeight-40 ? 9 : 0;
      if (!delta) return;
      const before=menu.scrollTop;
      menu.scrollTop+=delta;
      if (before===menu.scrollTop) return;
      preview(x,y);
      scrollFrame=requestAnimationFrame(scroll);
    }
    function cancel() {
      if (!drag) return false;
      const {ghost,button,id}=drag;
      drag=null;
      cancelAnimationFrame(scrollFrame);
      scrollFrame=0;
      if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
      if (!ghost) return false;
      ghost.remove();
      root.classList.remove('mdr-active');
      for (const b of root.querySelectorAll('.mdr-over,.mdr-source,.mdr-eligible')) b.classList.remove('mdr-over','mdr-source','mdr-eligible');
      return true;
    }
    root.addEventListener('pointerdown',e=>{
      const draft=getDraft(), button=e.target.closest(selector);
      if (!e.isPrimary || e.button!==0) return;
      suppressClick=false;
      if (!button || !draft || draft.stale) return;
      const from=position(button), who=from.key || draft.team[from.slot];
      drag={button,from,who,draft,id:e.pointerId,x:e.clientX,y:e.clientY};
      button.setPointerCapture(e.pointerId);
    });
    root.addEventListener('pointermove',e=>{
      if (e.pointerId!==drag?.id) return;
      const {clientX:x,clientY:y}=e;
      if (!drag.ghost) {
        if (Math.hypot(x-drag.x,y-drag.y)<(e.pointerType==='touch'?10:6)) return;
        suppressClick=true;
        const a=player(drag.who), ghost=document.createElement('div');
        ghost.className='mdr-ghost';
        ghost.setAttribute('aria-hidden','true');
        ghost.innerHTML=`<canvas width="32" height="32"></canvas><div>${a.name} <b class="${PH.vcl(a.ovr)}">${a.ovr}</b><small></small></div>`;
        window.__portrait(ghost.querySelector('canvas'),drag.who,0);
        document.body.append(ghost);
        drag.ghost=ghost;
        root.classList.add('mdr-active');
        for (const b of root.querySelectorAll(selector)) {
          const pos=position(b);
          if (pos.slot!==drag.from.slot) b.classList.add('mdr-eligible');
          else if (pos.key===drag.from.key) b.classList.add('mdr-source');
        }
      }
      drag.x=x; drag.y=y;
      preview(x,y);
      if (!scrollFrame) scrollFrame=requestAnimationFrame(scroll);
    });
    root.addEventListener('pointerup',e=>{
      if (e.pointerId!==drag?.id) return;
      const {draft,from,ghost}=drag;
      const target=ghost && targetAt(e.clientX,e.clientY);
      cancel();
      if (target && draft===getDraft() && !draft.stale) {
        PH.audio.play('ui');
        draft.panel.drop(from,position(target));
      }
    });
    for (const type of ['lostpointercapture','pointercancel']) root.addEventListener(type,e=>{
      if (e.pointerId===drag?.id) cancel();
    });
    window.addEventListener('blur',cancel);
    root.addEventListener('click',e=>{
      if (!suppressClick || !e.detail) return;
      suppressClick=false;
      e.preventDefault(); e.stopPropagation();
    },true);
    return cancel;
  }
  PH.managerDrag={mount};
})();
