// 经理人变阵分镜。只负责表现与结束通知，不推进比赛，也不消耗比赛随机数。
(function () {
  const PH = window.PH;
  let current = null;
  // 确定性分镜线，隔开角色轮廓和赛场。
  function rays() {
    let d = '';
    for (let i=0;i<42;i++) {
      const y=(i*97)%320, end=80+(i*73)%328;
      d+='M0 '+y+' L'+end+' '+(y+(160-y)*end/760)+' V'+(y+(160-y)*end/760+1)+' L0 '+(y+2+i%5)+'Z';
    }
    return `<svg class="mc-speed" viewBox="0 0 640 320" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
  }
  function panel(event) {
    const red=event.side===1;
    const section=document.createElement('section');
    section.className='mc-panel'; section.dataset.side=red?'1':'0';
    section.innerHTML=`<div class="mc-ink">${rays()}<canvas class="mc-coach" width="40" height="40" aria-hidden="true"></canvas><div class="mc-stripes"></div></div>
      <div class="mc-words"><span class="mc-tag">${red?'对手':'我方'}变阵</span><strong></strong>
      </div>`;
    const title=section.querySelector('strong');
    title.textContent=event.title;
    title.style.setProperty('--mc-len',Math.max(4,Array.from(title.textContent).length));
    for (const {key,detail} of event.plays || [event]) {
      const play=document.createElement('div');
      play.className='mc-play';
      if (PH.game.ARCH[key]) {
        play.innerHTML='<canvas width="32" height="32" aria-hidden="true"></canvas>';
        window.__portrait(play.firstChild,key,+red);
      }
      const sub=document.createElement('span');
      sub.textContent=detail;
      sub.style.setProperty('--mc-len',Math.max(8,Array.from(sub.textContent).length));
      play.append(sub);
      title.parentNode.append(play);
    }
    const signed=PH.T3?.T.manager?.signature?.info;
    const coach=signed ? {name:signed.name,avatar:signed.id} : PH.managerProfile?.current();
    PH.managerPortrait.draw(section.querySelector('.mc-coach'),coach?.avatar,red);
    if (!red && coach) section.querySelector('.mc-tag').textContent=coach.name+' · 变阵';
    return section;
  }
  function stop() {
    if (!current) return;
    clearTimeout(current.impact); clearTimeout(current.end);
    current.layer.remove(); current=null;
  }
  function skip() {
    if (!current) return;
    const {done} = current;
    stop(); done();
  }
  function show(events,done) {
    stop();
    const list=events.slice(0,2).sort((a,b)=>a.side-b.side);
    if (!list.length) { done(); return; }
    const layer=document.createElement('div');
    layer.id='gm-cutin'; layer.setAttribute('role','status');
    layer.innerHTML='<div class="mc-strip"></div>';
    const strip=layer.firstElementChild;
    for (const item of list) strip.append(panel(item));
    if (list.length===2) {
      layer.classList.add('mc-duel');
      const spark=document.createElement('div');
      spark.className='mc-bolt'; spark.setAttribute('aria-hidden','true');
      strip.append(spark);
    }
    layer.onclick=e=>{ e.stopPropagation(); if (current?.layer===layer) skip(); };
    document.getElementById('stage').append(layer);
    const reduced=window.matchMedia('(prefers-reduced-motion:reduce)').matches;
    current={layer,done,end:setTimeout(skip,1450)};
    if (reduced) PH.audio.play('draftTurn');
    else {
      PH.audio.play('swoosh');
      current.impact=setTimeout(()=>PH.audio.play('drawImpact'),172);
    }
  }
  PH.managerCutin={show,stop,skip,get active(){return !!current;}};
})();
