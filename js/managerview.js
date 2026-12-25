// 经理人专用选秀、补强、赛前布阵和临场指挥。
(function () {
  const PH = window.PH, M = PH.manager, $ = id => document.getElementById(id);
  const star = k => PH.game.ARCH[k], type = k => PH.PT.of(star(k));
  const hints = {
    allstar:'可担任核心，突投结合。', sniper:'传切找空位，接球投三分。', creator:'拉开空间，持球创造投篮。', slasher:'借掩护加速冲击篮筐。',
    playmaker:'持球叫挡拆，给队友喂球。', post:'低位要球，背身单打。', pointC:'高位策应，找空切队友。', rim:'留在篮下，协防护筐。',
    lockdown:'贴防对方的外线持球人。', threeD:'底角接投，回防紧盯外线。', stretch:'掩护后外弹，拉开禁区。', glass:'镇守篮下，争抢二次进攻。',
    lob:'掩护后顺下，寻找空接。', twoway:'切入得分，内外换防。'
  };
  const hint = k => hints[type(k).id] || star(k).pos;
  const face = (k,side=0) => `<canvas width="32" height="32" data-gm-face="${k}" data-side="${side}" aria-hidden="true"></canvas>`;
  const grade = k => `<b class="${PH.vcl(star(k).ovr)}">${star(k).ovr}</b>`;
  const pad = n => String(n).padStart(2,'0');
  let root, actions, selected = null, out = -1, confirmReset = false;
  function portraits(el) {
    el.querySelectorAll('[data-gm-face]').forEach(c => window.__portrait(c,c.dataset.gmFace,+c.dataset.side));
    el.querySelectorAll('[data-gm-figure]').forEach(c => PH.render.playerPreview(c,star(c.dataset.gmFigure),0));
  }
  function header(r) {
    const n = r.wins.length;
    return `<header class="mg-head">
      <button data-act="back">← 本地开打</button><span class="mg-brand">NIGHT LEAGUE　/　3V3</span>
      </header><div class="mg-title"><div><small>霓虹联赛　·　五站夺冠</small><h1>街区经理人</h1></div>
      <div class="mg-route">${M.stages.map((o,i) => `<div class="${i<n?'won':i===n?'next':''}">
        <span><i>${i<n?'✓':pad(i+1)}　</i>${o.name}</span><small>${i<n?r.wins[i].score.join(' – '):'总评 '+M.average(o.keys)}</small></div>`).join('')}</div></div>`;
  }
  function stats(a) {
    const s = [['三分',a.three],['终结',Math.max(a.lay,a.dunk)],['传球',PH.game.t5.passTend({arch:a}).accuracy],
      ['外防',a.def],['内防',a.intD],['篮板',a.dreb]];
    return s.map(([n,v]) => `<span>${n} <b>${Number.isFinite(v)?Math.round(v*99):'—'}</b></span>`).join('');
  }
  function card(k,i,draft) {
    const a = star(k), chosen = selected === k;
    return `<article class="mg-card ${chosen?'chosen':''}" style="--i:${i}">
      <div class="mg-art"><div>${grade(k)}<small>${a.pos}</small></div><i>${a.num??''}</i>
        <canvas width="180" height="208" data-gm-figure="${k}" aria-hidden="true"></canvas></div>
      <div class="mg-info"><h3>${a.full}</h3><strong>${type(k).name}</strong><p>${hint(k)}</p><div class="mg-stats">${stats(a)}</div></div>
      <div class="mg-acts"><button data-detail="${k}">详情 ↗</button>
        <button class="mg-sign" data-card="${k}" ${i===0&&!selected?'data-gm-main':''} ${draft?'':'aria-pressed="'+chosen+'"'}>${draft?'签下球员':chosen?'已选中 ✓':'选择补强'}</button></div>
    </article>`;
  }
  function roster(team,side=0,replace=false) {
    return `<div class="mg-roster">${team.map((k,i) => {
      const a = star(k);
      return `<button ${replace?'data-out="'+i+'" aria-pressed="'+(out===i)+'"':'data-detail="'+k+'"'}>${face(k,side)}
        <span>${a.name} ${grade(k)}<small>${type(k).name}</small></span>${replace?'<em>'+(out===i?'替出':'换下')+'</em>':''}</button>`;
    }).join('')}</div>`;
  }
  function pack(r) {
    const draft = r.team.length<3, n = r.wins.length;
    const title = draft ? '第 '+(r.team.length+1)+' 席 · '+M.positions[r.team.length] : n===5?'冠军补强':'第 '+n+' 站获胜 · 补强';
    const rules = draft ? '每席三选一。选满三人后布置战术，全程由球员自动比赛。' :
      n===5 ? '最后一次补强。带着冠军阵容挑战传奇明星队。' : '每站首胜一次，选一位新援替换任意队员，或放弃本次机会。';
    const swap = selected && out>=0, after = swap && r.team.map((k,i)=>i===out?selected:k);
    return `<section class="mg-deal"><div class="mg-intro"><h2>${title}</h2><p>${rules}</p></div>
      <div class="mg-cards">${r.pack.map((k,i)=>card(k,i,draft)).join('')}</div>
      <div class="mg-bench"><div><small>${draft?'已签约 '+r.team.length+' / 3':'我的球队 · 总评 '+M.average(r.team)}</small>
       <h3>${draft?'首发阵容':swap?'新总评 '+M.average(after):selected?'选择换下谁':'选择新援'}</h3></div>
       ${draft?`<div class="mg-roster">${M.positions.map((p,i)=>r.team[i]?`<button data-detail="${r.team[i]}">${face(r.team[i])}<span>${star(r.team[i]).name} ${grade(r.team[i])}<small>${type(r.team[i]).name}</small></span></button>`:`<span class="mg-empty">${pad(i+1)}　${p}</span>`).join('')}</div>`:roster(r.team,0,!!selected)}
       ${draft?'':`<div class="mg-acts"><button data-act="skip">保留原阵容</button><button data-act="swap" class="mg-primary" ${swap?'data-gm-main':'disabled'}>${swap?star(selected).name+' 换下 '+star(r.team[out]).name:'确认换人'}</button></div>`}
      </div></section>`;
  }
  function coreHint(team,i) {
    if (i<0) return '轮流发起进攻，优先寻找好机会。';
    return star(team[i]).name+' 优先开球和接球，遇到包夹仍会分球。';
  }
  function tactics(plan,team) {
    function group(key,label,entries,tip) {
      return `<section class="mg-group"><h3>${label}</h3><div>${entries.map(([v,text])=>`<button data-plan="${key}" data-choice="${v}" aria-pressed="${plan[key]===v}">${text}</button>`).join('')}</div><p>${tip}</p></section>`;
    }
    const opts = o => Object.entries(o).map(([k,t])=>[k,t[0]]);
    return group('core','进攻核心',[[-1,'均衡发起'],...team.map((k,i)=>[i,star(k).name])],
      coreHint(team,plan.core)) +
      group('attack','进攻打法',opts(M.attack),M.attack[plan.attack][1]) +
      group('defense','防守策略',opts(M.defense),M.defense[plan.defense][1]);
  }
  function office(r) {
    const n = r.wins.length, champ = n===5, o = M.opponent(r), current = M.average(r.team);
    return `<div class="mg-office">
      <section class="mg-squad"><small>${champ?'联赛冠军':'我的球队'}　/　${n} 胜 ${r.losses} 负</small>
        <h2>${champ?'冠军阵容':'首发阵容'} <em>总评 ${current}</em></h2>
        ${r.team.map(k=>`<button data-detail="${k}">${face(k)}<span>${star(k).name} ${grade(k)} <small>${type(k).name}</small><p>${hint(k)}</p></span></button>`).join('')}
        <p>${n?'首战总评 '+M.average(r.wins[0].team)+'　→　当前 '+current:'点击球员查看能力和徽章。'}</p>
      </section>
      <section class="mg-opponent"><small>${champ?'冠军表演赛':'第 '+(n+1)+' 站'}　/　对手情报</small><h2>${o.name} <em>总评 ${M.average(o.keys)}</em></h2>
        ${roster(o.keys,1)}<p>${o.tip}</p></section>
      <div class="mg-plans">${tactics(r.plan,r.team)}</div>
      <div class="mg-go"><p>满 21 分且领先 2 分获胜。全自动比赛，可暂停调整战术。</p>
        <button class="mg-primary" data-gm-main data-act="start">${champ?'挑战传奇':r.last&&!r.last.win?'再战本关':'开始比赛'}　→</button></div></div>`;
  }
  function history(r) {
    if (!r.wins.length) return '';
    const opening = M.average(r.wins[0].team);
    return `<details class="mg-history" ${r.wins.length===5&&!r.pack?'open':''}>
      <summary>晋级记录　·　球队总评 ${opening} → ${M.average(r.team)}</summary>
      <div>${r.wins.map((w,i)=>`<section><small>${pad(i+1)}　${M.stages[i].name}</small>
        <b>${w.score.join(' – ')}</b><span>我方 ${M.average(w.team)}　对手 ${M.average(M.stages[i].keys)}</span>
        <p>${w.team.map(k=>star(k).name).join(' / ')}</p></section>`).join('')}</div>
    </details>`;
  }
  function render(deal = false) {
    const r = M.get();
    root.classList.toggle('mg-reveal',deal && !!r.pack);
    root.innerHTML = header(r) + (r.pack?pack(r):office(r)) + history(r) +
      `<footer><small>${M.persistent?'进度已保存在本机':'进度仅在此页面保留'}<i>　·　每站首胜可抽一次补强卡</i></small>
      ${confirmReset?'<span>清空本届进度？ <button data-act="cancel">取消</button> <button data-act="reset">确认重选</button></span>':'<button data-act="ask">重新选秀</button>'}</footer>`;
    portraits(root);
  }
  function open() { M.sync(); selected = null; out = -1; confirmReset = false; render(true); }
  function back() {
    if (!confirmReset && !selected) return false;
    open(); return true;
  }
  function updatePlan(b,live) {
    const {plan,choice}=b.dataset;
    const next = {...M.get().plan,[plan]:plan==='core'?+choice:choice};
    if (!M.plan(next)) {
      if (live) $('gm-status').textContent='其他窗口更新了存档，请退出本场后重新进入。';
      else open();
      return;
    }
    const group = b.closest('.mg-group');
    for (const x of group.querySelectorAll('button')) x.setAttribute('aria-pressed',String(x===b));
    group.querySelector('p').textContent = plan==='core' ? coreHint(M.get().team,next.core) : M[plan][choice][1];
  }
  function click(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const {act,card,detail,out:slot,plan} = b.dataset, r = M.get();
    PH.audio.play('ui');
    if (detail) {
      const side = M.opponent(r).keys.includes(detail)?1:0;
      PH.playerDetail.show(star(detail),side,'街区经理人',b,'返回球队',{keys:side?M.opponent(r).keys:[...r.team,...(r.pack||[])],draft:true});
      return;
    }
    if (act==='back') { actions.back(); return; }
    if (act==='start') { actions.start(); return; }
    if (plan) { updatePlan(b,false); return; }
    if (card && r.team.length===3) { selected = card; out = -1; render(); root.querySelector('[data-out]')?.scrollIntoView({block:'nearest'}); return; }
    if (slot!=null) { out = +slot; render(); root.querySelector('[data-act=swap]').scrollIntoView({block:'nearest'}); return; }
    if (act==='ask') { confirmReset=true; render(); return; }
    if (act==='reset') M.reset();
    if (card) M.choose(card);
    if (act==='swap') M.choose(selected,out);
    if (act==='skip') M.choose(null);
    open();
    if (card || act==='swap' || act==='skip' || act==='reset') { $('menu').scrollTop=0; PH.audio.play('draftTurn'); }
  }
  function timeout(plan) {
    const g = PH.game.G, el = $('gm-break'), team = g.players.slice(0,3).map(p=>p.arch.key);
    function assignment(p) {
      if (g.phase!=='live') return '';
      if (g.off===0) return p.m3 ? '进攻意图 · '+PH.T3.M_NAME[p.m3.m] : '';
      return p.opp ? '防守 · '+p.opp.arch.name : '';
    }
    el.innerHTML = `<div class="mg-desk"><small>霓虹联赛　/　暂停</small><h2>临场指挥 <em>${g.score.join(' – ')}</em></h2>
      <div class="mg-box">${team.map((k,i)=>`<div>${face(k)}<span>${star(k).name} · ${type(k).name}<small>${g.stats[i].pts||0} 分　${g.stats[i].fga||0} 出手　${g.stats[i].ast||0} 助攻</small><small class="mg-task">${assignment(g.players[i])}</small></span></div>`).join('')}</div>
      ${tactics(plan,team)}<div class="mg-go"><p id="gm-status">调整后，球员会在后续决策中执行新战术。</p><button class="mg-primary primary" data-act="resume">继续比赛 →</button></div></div>`;
    el.scrollTop=0; portraits(el); el.querySelector('[data-act=resume]').focus({preventScroll:true});
  }
  // HUD 直接读本回合正在执行的角色，保持与引擎一致。
  function read(g,plan) {
    const h=PH.T3.holder(), info=$('gm-read');
    const text = g.off ? '防守 · '+M.defense[plan.defense][0] :
      h?.tm===0 && h.m3?.on ? h.arch.name+' · '+PH.T3.M_NAME[h.m3.m] : '进攻 · '+M.attack[plan.attack][0];
    if (info.textContent!==text) info.textContent=text;
  }
  function mount(el,hooks) {
    root=el; actions=hooks;
    el.onclick=click;
    $('gm-break').onclick=e=>{
      const b=e.target.closest('button');
      if (b?.dataset.plan) updatePlan(b,true);
      if (b?.dataset.act==='resume') hooks.resume();
    };
    window.addEventListener('storage',e=>{
      if ((e.key===null || e.key===M.key) && !$('menu').classList.contains('hidden') && $('menu').dataset.view==='manager') open();
    });
  }
  PH.managerView = { mount, open, back, timeout, read };
})();
