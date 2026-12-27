// 球队、赛前战术板和暂停共用一套拖动手势，具体换人规则由各自的名单决定。
(function () {
  const PH=window.PH, M=PH.manager;
  const selector='button[data-mb-reserve],button[data-slot],button[data-mb-slot]';
  const player=k=>PH.game.ARCH[k];
  function position(button) {
    const d=button.dataset;
    return d.mbReserve ? {key:d.mbReserve} : {slot:+(d.slot ?? d.mbSlot)};
  }
  function mount(root,getDraft,drop) {
    const menu=root.closest('#menu') || root;
    const live=root.id==='gm-break';
    function eligible(button) {
      if (!button || button.disabled || !root.contains(button) || button===drag.button) return false;
      const to=position(button);
      if (live) return !!to.key!==!!drag.from.key && drag.draft.available(to);
      return drag.from.slot!==to.slot;
    }
    let drag, suppressClick=false, scrollFrame;
    function targetAt(x,y) {
      const b=document.elementFromPoint(x,y)?.closest(selector);
      return eligible(b)?b:null;
    }
    function preview(x,y) {
      const {ghost,from,draft,who}=drag, target=targetAt(x,y);
      if (target!==drag.target) {
        drag.target?.classList.remove('mdr-over');
        drag.target=target;
        target?.classList.add('mdr-over');
        const text=ghost.querySelector('small');
        if (!target) text.textContent=live?'拖动场上球员和替补配对':'拖到另一名球员上';
        else {
          const to=position(target), sub=from.key || to.key, slot=from.slot ?? to.slot;
          if (live) {
            text.textContent=`下次开球 · ${player(sub).name} 换下 ${player(draft.team[slot]).name}`;
          } else if (sub) {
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
      const button=e.target.closest(selector);
      if (!e.isPrimary || e.button!==0) return;
      suppressClick=false;
      if (!button || button.disabled) return;
      const draft=getDraft();
      if (!draft || draft.stale) return;
      const from=position(button), who=from.key || draft.team[from.slot];
      if (!who || (live && !draft.available(from))) return;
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
          if (eligible(b)) b.classList.add('mdr-eligible');
          else if (b===drag.button) b.classList.add('mdr-source');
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
        drop(from,position(target));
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
