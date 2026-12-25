// 经理人全场数据。复用 3V3 表格的球员数据和 MVP，赛中不判胜负。
(function () {
  const PH = window.PH;
  const fields = [['pts','得分'],['reb','篮板'],['ast','助攻'],['stl','抢断'],['blk','盖帽']];
  const face = p => `<canvas data-ms-pid="${p.id}" width="32" height="32" aria-hidden="true"></canvas>`;
  function highlights(s) {
    // 有防守贡献时，优先用抢断或盖帽代替零篮板、零助攻。
    const shown = fields.filter(([key])=>key==='pts' || s[key]>0);
    const rest = fields.filter(([key])=>key!=='pts' && !s[key]);
    return shown.concat(rest).slice(0,3);
  }
  function focal(players,{P,mvp},live) {
    // 开场和只有出手失败的回合展示全队，避免把没有上场表现的球员评为焦点。
    const active = players.filter(({id})=>{
      const s=P[id];
      return s.pts || s.reb || s.ast || s.stl || s.blk;
    });
    if (!live && mvp && active.includes(mvp)) return mvp;
    return active.reduce((best,p)=>!best || P[p.id].gms>P[best.id].gms ? p : best,null);
  }
  function render(el,box,{live,teamNames,heat}) {
    const {tm,P,mvp} = box;
    el.innerHTML = tm.map((players,t)=>{
      const p = focal(players,box,live);
      const badge = !p ? '首发阵容' : !live && p===mvp ? 'MVP' : '队内焦点';
      const headline = `<div class="ms-team"><span></span><em${badge==='MVP'?' class="ms-best"':''}>${badge}</em></div>`;
      const line = p ? highlights(P[p.id]).map(([key,label])=>{
        const n=P[p.id][key]||0;
        const lead = heat && n>0 && P.every(s=>n>=(s[key]||0));
        return `<span data-key="${key}"${lead?' class="ms-high"':''}><b>${n}</b>${label}</span>`;
      }).join('') : '';
      const content = p ?
        `<div class="ms-photo">${face(p)}</div><strong></strong><div class="ms-line">${line}</div>` :
        `<div class="ms-three">${players.slice(0,3).map(q=>`<span>${face(q)}<b></b></span>`).join('')}</div>`;
      return `<section class="ms-team-card" data-side="${t}" ${p?'data-focus="'+p.id+'"':''}>${headline}${content}</section>`;
    }).join('');
    el.querySelectorAll('.ms-team-card').forEach((card,i)=>{
      card.querySelector('.ms-team span').textContent = teamNames[i];
      const title=card.querySelector('strong');
      if (title) title.textContent=box.players[+card.dataset.focus].arch.name;
      card.querySelectorAll('canvas').forEach(c=>{
        const a=box.players[+c.dataset.msPid].arch;
        window.__portrait(c,a.key,i);
        if (!title) c.nextElementSibling.textContent=a.name;
      });
    });
  }
  PH.managerStats = {render};
})();
