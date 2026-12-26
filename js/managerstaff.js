// 经理人招募、球队签约栏和场边的专属技能提示。
(function () {
  const PH=window.PH, S=PH.managerSkills;
  const portrait=d=>`<canvas width="40" height="40" data-coach-face="${d.id}" aria-hidden="true"></canvas>`;
  const tier=d=>['灰','白','绿','蓝','橙','金','紫'][PH.ratingIndex(d.ovr)]+'卡';
  const bolt='<svg aria-hidden="true" viewBox="0 0 16 18"><path fill="currentColor" d="M6 0h9L9 7h5L3 18l2-8H1z"/></svg>';
  const trigger=d=>d.when+(d.condition && d.boost?' · 持续至终场':'');
  function card(d,i,team) {
    const fit=S.fit(d,team);
    const match=fit ? `${fit.name}　${fit.label} <b class="${PH.vcl(fit.value)}">${fit.value}</b>` :
      d.flavor ? '仅供娱乐' : '首胜补强　每包一次';
    const kind=i===0?'阵容推荐':d.flavor?'气氛组':d.redraw?'补强':'实战';
    return `<article class="mh-card ${PH.vcl(d.ovr)}" data-coach-card="${d.id}" style="--order:${i}">
      <div class="mh-photo">
        <span class="mh-rating"><b>${d.ovr}</b>${tier(d)}</span>
        <span class="mh-type">${kind}</span>${portrait(d)}
        ${PH.vcl(d.ovr)==='rating-purple'?'<i class="purple-foil" aria-hidden="true"></i>':''}
      </div>
      <div class="mh-bio"><h3>${d.name}<small>${PH.managerLines[d.role].name}</small></h3><p>「${d.line}」</p></div>
      <div class="mh-power">
        <strong>${bolt}${d.skill}</strong>
        <small>${trigger(d)}</small>
        <p>${d.effect}</p>${d.risk?`<small class="mh-risk">${d.risk}</small>`:''}
      </div>
      <div class="mh-match"><small>${fit?'队内最高':d.flavor?'趣味专属':'可用时机'}</small><span>${match}</span></div>
      <button type="button" data-hire="${d.id}" ${i?'':'data-gm-main'} aria-label="签约${d.name}">签约　${d.name} →</button>
    </article>`;
  }
  function draft(r,face) {
    return `<section class="mh-draft" aria-labelledby="mh-title">
      <div class="mh-top">
        <div><span>三选一</span><h2 id="mh-title">签约经理人</h2></div>
        <div class="mh-team"><small>我的首发</small>${r.team.map(k=>`<span>${face(k)}${PH.game.ARCH[k].name}</span>`).join('')}</div>
      </div>
      <div class="mh-list">${r.coachPack.map((id,i)=>card(S.get(id),i,r.team)).join('')}</div>
      <p class="mh-rule">本届签约，重赛换人均保留。加成受属性上限限制。</p>
    </section>`;
  }
  function summary(r) {
    const d=S.get(r.coachId);
    if(!d) return '';
    return `<div class="mh-signed ${PH.vcl(d.ovr)}">${portrait(d)}
      <div><div class="mh-line"><strong>${d.name}　${d.ovr}</strong><span>${bolt}${d.skill}</span></div>
        <p>${d.when}<i>　·　</i><span>${d.effect}</span></p>${d.risk?`<small class="mh-risk">${d.risk}</small>`:''}</div>
    </div>`;
  }
  function paint(el) {
    el.querySelectorAll('[data-coach-face]').forEach(c=>PH.managerPortrait.draw(c,+c.dataset.coachFace));
  }
  function timeout(el,skill) {
    if(!skill) return;
    const d=skill.info, host=el.querySelector('.mb-titlebar');
    const state=skill.technical?'已吃技犯':d.redraw?'补强时可用':!skill.active?d.when:d.refill||d.flavor?'已触发':'生效中';
    host.insertAdjacentHTML('beforeend',`<details class="mh-live ${PH.vcl(d.ovr)}">
      <summary>${portrait(d)}${d.name} · ${d.skill}<em>${state}</em></summary>
      <p>${PH.managerLines[d.role].name}　·　${trigger(d)}　·　${d.effect}
        ${d.risk?`<br><span class="mh-risk">${skill.technical?'本场已吃技犯，对手加罚一球':d.risk}</span>`:''}</p>
    </details>`);
    paint(host);
  }
  let timer;
  function clear() {
    clearTimeout(timer);
    document.getElementById('mh-trigger')?.remove();
  }
  function notify(d) {
    clear();
    const el=document.createElement('div');
    el.id='mh-trigger'; el.className=PH.vcl(d.ovr);
    el.setAttribute('role','status');
    el.innerHTML=`${portrait(d)}<div><strong>${d.name} · ${d.skill}</strong><p>${d.flavor?d.line:d.effect}</p></div>`;
    document.getElementById('stage').append(el);
    paint(el);
    timer=setTimeout(clear,3000);
  }
  PH.managerStaff={draft,summary,paint,timeout,notify,clear};
})();
