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
  const hint = k => star(k).catchZone === 'mid' ? '绕掩护跑到肘区，接球投中距离。' : hints[type(k).id] || star(k).pos;
  const face = (k,side=0) => `<canvas width="32" height="32" data-gm-face="${k}" data-side="${side}" aria-hidden="true"></canvas>`;
  const grade = k => `<b class="${PH.vcl(star(k).ovr)}">${star(k).ovr}</b>`;
  const pad = n => String(n).padStart(2,'0');
  let root, actions, selected = null, out = -1, confirmReset = false, editing = null;
  let lastSign = null, cancelDrag, cancelLiveDrag, liveRoster, officeUndo, bonusRun = null;
  // 只属于这次经理人选择，不写入赛季存档。切换时不要重绘已翻开的选秀卡。
  let brain = true;
  function setBrain(on) {
    brain = on;
    root.querySelectorAll('[data-gm-brain]').forEach(b =>
      b.setAttribute('aria-pressed', (b.dataset.gmBrain === '1') === brain));
  }
  function portraits(el) {
    el.querySelectorAll('[data-gm-face]').forEach(c => {
      if (!c.closest('.mg-tactic-host')) window.__portrait(c,c.dataset.gmFace,+c.dataset.side);
    });
  }
  function lives(left, lost = false) {
    const label = '剩余 ' + left + ' 条命，共 ' + M.maxLives + ' 条';
    const balls = Array.from({length:M.maxLives},(_,i) =>
      '<i class="' + (i>=left?'x':'') + (lost && i===left?' brk':'') + '"></i>').join('');
    return `<span class="klives mg-lives" role="img" aria-label="${label}" title="${label}" data-left="${left}">${balls}</span>`;
  }
  function header(r) {
    const n = r.wins.length;
    return `<header class="mg-head mg-entry">
      <button data-act="back">← 本地开打</button><span class="mg-brand">街区经理人　/　霓虹联赛</span>
      <button data-act="profile" aria-haspopup="dialog"><canvas width="40" height="40" aria-hidden="true"></canvas><span></span><small>资料</small></button>
      <div class="mg-brain" role="group" aria-label="两队半场攻防 AI">
        <span>攻防 AI</span>
        <button data-gm-brain="0" aria-pressed="${!brain}" title="两队半场攻防沿用原版判断">原版</button>
        <button data-gm-brain="1" aria-pressed="${brain}" title="进攻看视野和接球威胁，防守按对位、预判和回防能力选择协防">AI 大脑</button>
        <small>两队半场攻防${n<M.stages.length&&r.lives?'<span>计入战绩</span>':''}</small>
      </div>
      <span class="mg-season">${n} 胜　${r.losses} 负</span>
      ${n<M.stages.length?lives(r.lives):''}
      </header>`;
  }
  function route(r) {
    return `<div class="mg-route" aria-label="五站赛程">${M.stages.map((o,i) => `<div class="${i<r.wins.length?'won':i===r.wins.length?(r.lives?'next':'lost'):''}">
        <span><i>${i<r.wins.length?'✓':pad(i+1)}</i> ${o.name}</span><small>${i<r.wins.length?r.wins[i].score.join(' – '):i>r.wins.length?'待定':'总评 '+M.average(o.keys)}</small></div>`).join('')}</div>`;
  }
  function era(k) {
    const a = star(k);
    if (a.edition) return `<span class="mg-era" title="${PH.history.describe(a.edition)}">${a.year}</span>`;
    return PH.history.active(a) ? '<span class="mg-era mg-current">现役</span>' : '';
  }
  function squad(team,title,side,core) {
    return `<section class="mg-squad ${side?'mg-opponent':''}">
      <h2>${title}${side?'':'<button data-act="lineup">换人 / 战术</button>'}<em>总评 ${M.average(team)}</em></h2>
      ${team.map((k,i)=>`<button data-detail="${k}" ${side?'':`data-slot="${i}"`}>
        <span class="mg-photo">${face(k,side)}</span>
        <span class="mg-player"><small>${side?era(k):''}<span>${M.positions[i]}</span>　<span>${type(k).name}</span></small>
          <strong>${star(k).name}</strong>${i===core?'<em>发起</em>':''}</span>
        ${grade(k)}
      </button>`).join('')}
    </section>`;
  }
  function seasonEnd(r) {
    const i=r.wins.length, o=M.opponent(r);
    return `${route(r)}
      <section class="mg-ended" data-testid="gm-ended">
        <small>霓虹联赛　/　本届结束</small>
        <h2>止步第 ${i+1} 站 · ${o.name}</h2>
        <p>${r.last?.forfeit?'本场已放弃':'本场失利'}　·　${i} 胜 ${r.losses} 负</p>
        <p>下届选秀卡池总评 +${Math.min(2,(r.draftBoost||0)+1)}</p>
        <button class="mg-primary" data-gm-main data-act="reset">重新选秀　→</button>
      </section>`;
  }
  // 决赛首发与比分从第五站读取，表演赛换人和赛果不能覆盖夺冠记录。
  const cup = `<svg class="mc-cup" viewBox="0 0 64 58" shape-rendering="crispEdges" aria-hidden="true">
    <path fill="none" stroke="#ed9821" stroke-width="5" d="M18 10H5v10h4v5h5v3h10m22-18h13v10h-4v5h-5v3H40"/>
    <path fill="none" stroke="#ffe880" stroke-width="2" d="M18 8H3v12m43-12h11v12h-4v4h-4"/>
    <path fill="#aa5024" d="M12 3h40v6h-3v14h-3v6h-4v4h-6v8h4v3h5v5H19v-5h5v-3h4v-8h-6v-4h-4v-6h-3V9h-3z"/>
    <path fill="#f7981b" d="M15 7h32v15h-3v5h-4v4h-6v11h4v2H25v-2h4V31h-6v-4h-4v-5h-4z"/>
    <path fill="#ffce32" d="M16 8h26v14h-3v5h-4v2h-9v-2h-4v-4h-3v-3h-3zM29 34h3v8h-3zM20 44h23v3H20z"/>
    <path fill="#fff395" d="M12 3h40v3H12zM18 9h4v11h-4zM22 20h2v4h-2zM26 32h11v2H26z"/>
    <path fill="#ffe692" d="M32 10l3 6h7l-5 5 1 7-6-3-6 3 1-7-5-5h7z"/>
    <path fill="#bb511b" d="M32 12l2 5h5l-4 3 1 5-4-3-4 3 1-5-4-3h5z"/>
    <path fill="#372047" d="M18 47h28v6h3v4H15v-4h3z"/><path fill="#ffbf44" d="M24 49h16v4H24zM15 55h34v2H15z"/>
    <path fill="#fffce1" d="M13 0h2v4h4v2h-4v4h-2V6H9V4h4zM54 26h2v3h3v2h-3v3h-2v-3h-3v-2h3z"/>
  </svg>`;
  function champions(r) {
    const final=r.wins.at(-1);
    return `<div class="mc-result">
      <small>霓虹联赛　/　${r.wins.length} 胜 ${r.losses} 负</small>
      <h2>恭喜通关</h2>
      <p>决赛　我的球队 <b>${final.score.join(' – ')}</b> ${M.stages.at(-1).name}</p>
      <div class="mc-trio">${final.team.map(k=>`<span>${face(k)}${star(k).name}</span>`).join('')}</div>
    </div>`;
  }
  function celebrate(postgame=false) {
    const r=M.get();
    if (r.wins.length!==M.stages.length || $('gm-ceremony')) return;
    const panel=document.createElement('dialog');
    panel.id='gm-ceremony';
    panel.setAttribute('aria-label','霓虹联赛通关庆典');
    const pieces=Array.from({length:84},(_,i)=>
      `<i style="left:${i*37%101}%;animation-delay:${.58+i*83%211/100}s"></i>`).join('');
    panel.innerHTML=`<div class="mc-stage">
      <div class="mc-rain" aria-hidden="true">${pieces}</div>
      <div class="mc-prize">${cup}<strong>★　总冠军　★</strong></div>
      ${champions(r)}
      <button autofocus>${postgame?'查看赛后数据':'返回冠军档案'}　→</button>
    </div>`;
    document.body.append(panel);
    portraits(panel);
    panel.querySelector('button').onclick=()=>panel.close();
    panel.onkeydown=e=>{
      if (['Escape','Enter','NumpadEnter','Space'].includes(e.code)) e.preventDefault();
    };
    panel.onclose=()=>panel.remove();
    panel.showModal();
    PH.audio.play('win');
  }
  function trophy(r) {
    const played=r.exhibitions>0;
    return `<section class="mc-archive">
      <div class="mc-prize">${cup}<strong>★　总冠军　★</strong></div>
      ${champions(r)}
      <div class="mc-actions">
        <button data-act="celebrate" data-gm-main>重看夺冠庆典</button>
        ${played ? `<small>传奇表演赛已结束${r.last?.exhibition?' · '+(r.last.forfeit?'已放弃':r.last.score.join(' – ')):''}</small>` :
          `<button data-act="bonus">${r.pack?'领取冠军补强':'备战传奇表演赛'}</button><small>可选表演赛 · 仅一场，不计战绩</small>`}
      </div>
    </section>${route(r)}`;
  }
  function office(r) {
    const n = r.wins.length, champ = n===M.stages.length, o = M.opponent(r), p=r.plan;
    const core = p.core < 0 ? '均衡发起' : star(r.team[p.core]).name;
    return `${route(r)}
      <div class="mg-office">
        ${squad(r.team,champ?'冠军阵容':'我的首发',0,p.core)}
        <section class="mg-scout">
          <div class="mg-venue"><canvas aria-hidden="true"></canvas><b>VS</b></div>
          <div><small>${champ?'冠军表演赛':'第 '+pad(n+1)+' 站'}　/　球探报告</small><p>${o.tip}</p></div>
        </section>
        ${squad(o.keys,o.name,1)}
      </div>
      <div class="mg-reserves"><small>${r.reserves.length?'替补席':'暂无替补 · 可互换首发位置'}</small>${r.reserves.map(k=>
        `<button data-detail="${k}" data-mb-reserve="${k}">${face(k)} ${star(k).name} ${grade(k)}</button>`).join('')}
        <span class="mb-direct" role="status">${r.reserves.length?'拖动换位或换人 · 点击看属性':'拖动首发换位 · 点击看属性'}</span>
      </div>
      <button class="mg-summary" data-act="tactics">
        <span><svg aria-hidden="true" viewBox="0 0 24 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 1h22v18H1zM5 6l5 5m0-5-5 5m11 4V6l-3 3m3-3 3 3"/></svg>调整战术</span>
        <span><small>优先发起人</small><strong>${core}</strong></span>
        <span><small>进攻打法</small><strong>${M.attack[p.attack][0]}</strong></span>
        <span><small>防守策略</small><strong>${M.defense[p.defense][0]}</strong></span>
      </button>
      <div class="mg-go mh-start">${PH.managerStaff.summary(r)}<p>21 分制　·　领先 2 分获胜</p>
        <button class="mg-primary" data-gm-main data-act="start">${champ?'开始表演赛':r.last&&!r.last.win?'再战本关':'开始比赛'}　→</button></div>`;
  }
  function scoutCard(k,slot,guard) {
    const a=star(k), attrs=PH.managerDraft.ratings(a,slot);
    const ranked=[...attrs].sort((x,y)=>y.value-x.value), best=ranked[0], weak=ranked.at(-1);
    const diff=a.ovr-star(guard).ovr;
    return `<article class="ms-card" data-scout-key="${k}">
      <div class="ms-star"><span>${face(k,1)}</span>
        <div><small>${era(k)}${M.positions[slot]} · ${type(k).name}</small><h3>${a.full}</h3></div>
        ${grade(k)}</div>
      <div class="ms-points"><span>强项 <b>${best.name} ${best.value}</b></span>
        <span>弱项 <b>${weak.name} ${weak.value}</b></span></div>
      <div class="ms-grid">${attrs.map(({key,name,value})=>
        `<div data-ms-attr="${key}" class="${PH.vcl(value)}" style="--level:${value}%"><span>${name}</span><b>${value}</b></div>`
      ).join('')}</div>
      <div class="ms-mark">${face(guard)}<div><small>我方盯防</small><strong>${star(guard).name} ${grade(guard)}</strong></div>
        <span>${diff?'总评 · '+(diff>0?'对手':'我方')+'高 '+Math.abs(diff):'总评持平'}</span></div>
      <div class="ms-actions">
        <button type="button" data-ms-compare aria-haspopup="dialog" ${k===guard?'disabled':''}>对比双方</button>
        <button type="button" data-ms-detail aria-haspopup="dialog">球员详情 ↗</button>
      </div></article>`;
  }
  // 保留战术板与换人控件原节点，包括尚未完成的换位和盯人选择。
  function scout(el,button,opponent,team,pairs,manual,live) {
    if ($('gm-scout')?.open) return;
    const panel=document.createElement('dialog'), rivals=opponent.keys;
    const guards=rivals.map((k,i)=>team[pairs.indexOf(i)]);
    panel.id='gm-scout';
    panel.setAttribute('aria-labelledby','ms-title');
    panel.innerHTML=`<header>
      <div><h2 id="ms-title">对手属性</h2><span>${live?PH.game.G.score.join(' – '):opponent.name}</span></div>
      <small>对手总评 ${M.average(rivals)}　·　${manual?'指定':'自动'}对位</small>
      <button type="button" data-ms-return autofocus>返回战术 ×</button>
    </header><div class="ms-cards">${rivals.map((k,i)=>scoutCard(k,i,guards[i])).join('')}</div>`;
    el.append(panel);
    portraits(panel);
    panel.onclose=()=>{
      panel.remove();
      if (button.isConnected) button.focus({preventScroll:true});
      PH.audio.play('ui');
    };
    // 不让原生返回键再触发下层的取消布阵或继续比赛。方向键仍由游戏导航处理。
    panel.onkeydown=e=>{
      if (e.key==='Escape' || e.key==='Enter' || e.key==='Tab') e.stopPropagation();
    };
    panel.onclick=e=>{
      e.stopPropagation();
      const b=e.target.closest('button');
      if (b?.hasAttribute('data-ms-return')) { panel.close(); return; }
      if (!b) {
        const box=panel.getBoundingClientRect();
        if (e.target===panel && (e.clientX<box.left || e.clientX>box.right || e.clientY<box.top || e.clientY>box.bottom)) panel.close();
        return;
      }
      const key=b.closest('.ms-card').dataset.scoutKey, guard=guards[rivals.indexOf(key)];
      PH.audio.play('ui');
      if (b.hasAttribute('data-ms-compare')) PH.playerCompare.show([key,guard],b,true);
      else PH.playerDetail.show(star(key),1,'对手属性',b,'返回对手属性',{keys:[guard,...rivals,...team],draft:true});
    };
    panel.showModal();
  }
  function tactics(team,plan,live) {
    return `<div class="mg-tactic-host">${PH.managerTactics.html(team,plan,{live,scout:true})}</div>`;
  }
  function bindTactics(el,team,plan,live,o,matching=false) {
    function showLead(next) {
      for (const button of el.querySelectorAll('[data-lead]')) {
        const i=+button.dataset.lead;
        button.hidden=live && !!PH.T3.T.manager.rotation.pending?.some(s=>s.slot===i);
        button.setAttribute('aria-pressed',i===next.core);
        button.setAttribute('aria-label',star(team[i]).name+'优先发起');
      }
    }
    showLead(plan);
    PH.managerTactics.mount(el.querySelector('.mg-tactic-host'),team,plan,{
      live, opponent:o, matching, pending:live && !!PH.T3.T.manager.rotation.pending,
      onScout:(button,players,pairs,manual)=>scout(el,button,o,players,pairs,manual,live),
      onChange(_,nextPlan) {
        if (!live) {
          if (editing.stale) return false;
          if (JSON.stringify(editing.plan)===JSON.stringify(nextPlan)) return true;
          rememberAdjustment();
          editing.plan=M.copyPlan(nextPlan);
          editing.notice='';
          root.querySelector('.mg-go [role=status]').textContent='';
          editing.panel.refresh();
          showLead(nextPlan);
          return true;
        }
        if (M.plan(nextPlan)) {
          showLead(nextPlan);
          PH.managerBench.refreshTasks(el);
          return true;
        }
        $('gm-status').textContent='其他窗口更新了存档，请退出本场后重新进入。';
        return false;
      }
    });
  }
  function snapshot({team,reserves,plan,notice}) {
    return {team:[...team],reserves:[...reserves],plan:M.copyPlan(plan),notice};
  }
  function rememberAdjustment() {
    editing.undo.push(snapshot(editing));
    root.querySelector('[data-act=undo]').disabled=false;
  }
  function planning(r) {
    cancelDrag?.();
    const o=M.opponent(r), {team,plan,undo}=editing;
    const matching=!!root.querySelector('[data-mt-tab=matchups][aria-pressed=true]');
    root.innerHTML = `<header class="mg-head"><button data-act="cancel-plan">← 返回球队</button><h1>换人 / 战术</h1>
      <span class="mg-brand">对阵 ${o.name}</span></header>
      <div class="mb-desk"><div class="mb-lineup"></div>${tactics(team,plan,false)}</div>
      <div class="mg-go"><p role="status">${editing.notice || ''}</p>
        <div class="mg-acts"><button data-act="undo" ${undo.length?'':'disabled'}>撤销</button>
        <button data-act="cancel-plan">取消</button>
        <button class="mg-primary" data-act="apply" data-gm-main>保存调整　✓</button></div></div>`;
    editing.panel=PH.managerBench.lineup(root.querySelector('.mb-lineup'),editing,swapStarter);
    bindTactics(root,team,plan,false,o,matching);
    if (editing.stale) showConflict();
  }
  function showConflict() {
    cancelDrag?.();
    editing.stale=true;
    root.querySelector('.mg-go [role=status]').textContent='其他窗口已更新球队。返回球队查看最新阵容。';
    root.querySelector('[data-act=apply]').disabled=true;
    root.querySelector('[data-act=undo]')?.setAttribute('disabled','');
    root.querySelector('[data-act=cancel-plan]').focus();
  }
  // 主页直接保存，战术板只改草稿。两种入口使用完全相同的换位和对位规则。
  function swapStarter(from,to) {
    const draft=editing || snapshot(M.get());
    if (draft.stale) return;
    const {team,reserves,plan}=draft;
    const slot=from.slot ?? to.slot, key=from.key || to.key;
    if (key) {
      const i=reserves.indexOf(key);
      if (i<0 || !team[slot]) return;
      if (editing) rememberAdjustment();
      [reserves[i],team[slot]]=[team[slot],reserves[i]];
      const resetCore=plan.core===slot;
      if (resetCore) plan.core=-1;
      draft.notice=star(key).name+' 换下 '+star(reserves[i]).name+(resetCore?'，进攻改为均衡发起。':'。');
    } else {
      const i=to.slot;
      if (!team[slot] || !team[i] || slot===i) return;
      if (editing) rememberAdjustment();
      [team[i],team[slot]]=[team[slot],team[i]];
      if (plan.core===slot) plan.core=i;
      else if (plan.core===i) plan.core=slot;
      if (plan.matchups) [plan.matchups[i],plan.matchups[slot]]=[plan.matchups[slot],plan.matchups[i]];
      draft.notice=star(team[i]).name+' 和 '+star(team[slot]).name+' 已互换位置。';
    }
    if (editing) planning(M.get());
    else applyDirect(draft,snapshot(M.get()));
    root.querySelector(`[data-slot="${slot}"]`)?.focus({preventScroll:true});
  }
  function applyDirect(draft,previous) {
    const saved=M.arrange(draft.team,draft.plan,draft.reserves);
    render();
    const status=root.querySelector('.mb-direct');
    if (!status) return;
    status.textContent=saved ? previous?draft.notice:'已撤销调整' : '球队已经更新，请重新调整。';
    if (saved && previous) {
      officeUndo=previous;
      status.insertAdjacentHTML('beforeend','<button data-act="undo-office">撤销</button>');
    }
  }
  function history(r) {
    if (!r.wins.length) return '';
    const opening = M.average(r.wins[0].team), end = r.wins.length===M.stages.length ? r.wins.at(-1).team : r.team;
    return `<details class="mg-history" ${r.wins.length===5&&!r.pack?'open':''}>
      <summary>晋级记录　·　球队总评 ${opening} → ${M.average(end)}</summary>
      <div>${r.wins.map((w,i)=>`<section><small>${pad(i+1)}　${M.stages[i].name}</small>
        <b>${w.score.join(' – ')}</b><span>我方 ${M.average(w.team)}　对手 ${M.average(M.stages[i].keys)}</span>
        <p>${w.team.map(k=>star(k).name).join(' / ')}</p></section>`).join('')}</div>
    </details>`;
  }
  function leave() { brain=true; clearBoard(); }
  function clearBoard() {
    officeUndo=null;
    cancelDrag?.();
    cancelLiveDrag?.();
    PH.managerTalk.clear();
    PH.managerDraft.stop();
    PH.draftFigures.stop(root);
  }
  function render() {
    const r = M.get();
    clearBoard();
    if (bonusRun!==r) bonusRun=null;
    const cleared=r.wins.length===M.stages.length, archive=cleared && !bonusRun;
    root.classList.toggle('mg-packing', !archive && !!r.pack);
    root.classList.toggle('mg-planning', !!editing);
    if (editing) { planning(r); return; }
    const content = archive ? trophy(r) : !r.lives ? seasonEnd(r) : r.pack ? PH.managerDraft.html(r,{selected,out,hint,face,grade}) :
      r.coachPack ? PH.managerStaff.draft(r,face) : office(r);
    root.innerHTML = header(r) + (bonusRun===r?'<div><button data-act="archive">← 冠军档案</button></div>':'') + content + history(r) +
      `<footer><small>${M.persistent?'进度已保存在本机':'进度仅在此页面保留'}<i>　·　${cleared?'已通关 · 重新选秀将开启新一届':'每站首胜可补强。前两败各提升卡池 1 分，第三败出局'}</i></small>
      ${!r.lives?'':confirmReset?'<span>清空进度，重抽五队？ <button data-act="reset">确认重选</button> <button data-act="cancel">取消</button></span>':`<button data-act="ask" class="${archive?'mg-primary':''}">${archive?'开启新一届':'重新选秀'}</button>`}</footer>`;
    portraits(root);
    PH.managerStaff.paint(root);
    PH.managerProfile.badge(root.querySelector('[data-act=profile]'));
    if (archive) return;
    if (r.pack) {
      PH.managerDraft.mount(root,r);
      PH.draftFigures.mount(root);
    } else if (r.lives && !r.coachPack) PH.circuitView.postcard(root.querySelector('.mg-venue canvas'),Math.min(4,r.wins.length),M.opponent(r).court);
  }
  function open() { bonusRun=null; refresh(); }
  function refresh() { PH.managerProfile.bind(); M.sync(); selected = null; out = -1; confirmReset = false; editing = null; render(); }
  function closePlan(apply) {
    const {origin}=editing;
    const conflict = apply && !M.arrange(editing.team,editing.plan,editing.reserves);
    refresh();
    $('menu').scrollTop=0;
    root.querySelector(origin)?.focus({preventScroll:true});
    if (conflict) {
      const msg=document.createElement('p');
      msg.setAttribute('role','status');
      msg.textContent='其他窗口更新了存档，已载入最新阵容。';
      root.querySelector('.mg-head').after(msg);
    } else if (apply) PH.audio.play('draftSigned');
  }
  function back() {
    if (cancelDrag?.()) return true;
    if (editing) { closePlan(false); return true; }
    if (confirmReset) { confirmReset=false; render(); root.querySelector('[data-act=ask]').focus(); return true; }
    if (!selected && bonusRun===M.get()) { open(); root.querySelector('[data-act=bonus]')?.focus(); return true; }
    if (!selected) return false;
    const previous = selected;
    refresh();
    root.querySelector(`[data-card="${previous}"]`)?.focus();
    return true;
  }
  function click(e) {
    const b = e.target.closest('button');
    if (!b || b.disabled || b.closest('.mg-tactic-host')) return;
    const {act,card,detail,out:slot,reveal} = b.dataset, r = M.get();
    if ((card || b.hasAttribute('data-hire')) && e.detail && lastSign && e.timeStamp-lastSign.t<460 &&
        Math.hypot(e.clientX-lastSign.x,e.clientY-lastSign.y)<16) return;
    if (reveal!=null) { PH.managerDraft.reveal(b); return; }
    PH.audio.play('ui');
    if (detail) {
      const opponent=M.opponent(r).keys, side=opponent.includes(detail)?1:0;
      const getKeys=()=>{
        const shown=(r.pack||[]).filter(k=>PH.managerDraft.opened(k)), team=[...r.team,...r.reserves];
        return side ? opponent : shown.includes(detail)? [...shown,...team] : [...team,...shown];
      };
      const keys=getKeys();
      if (!keys.includes(detail)) return;
      PH.playerDetail.show(star(detail),side,'街区经理人',b,'返回球队',{keys,getKeys,draft:true});
      return;
    }
    if (b.hasAttribute('data-gm-brain')) { setBrain(b.dataset.gmBrain==='1'); return; }
    if (act==='profile') { PH.managerProfile.show(); return; }
    if (act==='back') { actions.back(); return; }
    if (act==='celebrate') { celebrate(); return; }
    if (act==='bonus' || act==='archive') {
      bonusRun=act==='bonus'?r:null;
      refresh(); $('menu').scrollTop=0;
      root.querySelector('[data-gm-main]')?.focus({preventScroll:true});
      return;
    }
    if (act==='start') { actions.start(bonusRun===r,brain); return; }
    if (act==='undo-office' && officeUndo) { applyDirect(officeUndo); return; }
    if (act==='tactics' || act==='lineup') {
      editing={origin:`[data-act="${act}"]`,undo:[],...snapshot(r)};
      render(); $('menu').scrollTop=0;
      root.querySelector(act==='tactics'?'[data-plan=core][aria-pressed=true]':'[data-slot="0"]')?.focus({preventScroll:true});
      if (act==='tactics') PH.managerTalk.plan(PH.managerSkills.get(r.coachId));
      return;
    }
    if (act==='undo' && editing?.undo.length && !editing.stale) {
      Object.assign(editing,editing.undo.pop());
      planning(r);
      (root.querySelector('[data-act=undo]:enabled') || root.querySelector('[data-slot]'))?.focus({preventScroll:true});
      return;
    }
    if (act==='cancel-plan' || act==='apply') { closePlan(act==='apply'); return; }
    if (card && !PH.managerDraft.opened(card)) return;
    if (act==='reselect' && selected) { confirmReset=false; back(); return; }
    if ((card && r.team.length===3) || slot!=null) {
      if (card) {
        selected = card;
        out = r.reserves.length<2 ? 'reserve' : -1;
      } else out = slot==='reserve' ? slot : +slot;
      render();
      root.querySelector('.md-market').scrollIntoView({block:'nearest'});
      if (!e.detail) root.querySelector('[data-gm-main]')?.focus({preventScroll:true});
      return;
    }
    if (act==='ask' || act==='cancel') {
      confirmReset=act==='ask'; render();
      root.querySelector(confirmReset?'[data-act=cancel]':'[data-act=ask]').focus();
      return;
    }
    if (b.hasAttribute('data-hire')) {
      const hired=M.hire(+b.dataset.hire);
      refresh();
      $('menu').scrollTop=0;
      root.querySelector('[data-gm-main]')?.focus({preventScroll:true});
      if (hired) PH.audio.play('draftSigned');
      return;
    }
    if (act==='reset') { bonusRun=null; M.reset(); }
    else if (act==='redraw') M.redraw();
    else if (card) {
      lastSign={x:e.clientX,y:e.clientY,t:e.timeStamp};
      M.choose(card);
    }
    else if (act==='swap') M.choose(selected,out);
    else if (act==='skip' && r.reserves.length===2) M.choose(null);
    else return;
    refresh();
    $('menu').scrollTop=0;
    root.querySelector('[data-gm-main]')?.focus({preventScroll:true});
    PH.audio.play(card || act==='swap' ? 'draftSigned' : 'draftTurn');
  }
  function timeout(plan) {
    const g = PH.game.G, el = $('gm-break'), team = g.players.slice(0,3).map(p=>p.arch.key);
    // 暂停画面展示这场实际对阵的球员，不随其他标签页的进度跳关。
    const opponent={keys:g.players.slice(3).map(p=>p.arch.key)};
    const {rotation,foe}=PH.T3.T.manager;
    // 轮换仍由比赛在开球时执行。战术、对位和球探报告先用已配好的阵容。
    const projected=()=>team.map((k,i)=>rotation.pending?.find(s=>s.slot===i)?.key || k);
    el.innerHTML = `<div class="mg-desk">
      <div class="mb-titlebar"><h2>临场指挥</h2><em>${g.score.join(' – ')}</em></div>
      <div class="mb-desk"><div class="mg-rotation"></div>${tactics(projected(),plan,true)}</div>
      <div class="mg-go"><p id="gm-status">对手　${M.attack[foe.plan.attack][0]} · ${M.defense[foe.plan.defense][0]}</p>
        <button data-act="forfeit">放弃本场</button><button class="mg-primary primary" data-act="resume">继续比赛 →</button>
      </div></div>`;
    el.scrollTop=0;
    liveRoster=PH.managerBench.mount(el.querySelector('.mg-rotation'),{
      team,reserves:rotation.reserves,rotation,
      onSub(slot,key) {
        if (!rotation.request(slot,key)) return false;
        const matching=!!el.querySelector('[data-mt-tab=matchups][aria-pressed=true]');
        const next=projected(), current=PH.T3.T.manager.plan;
        el.querySelector('.mg-tactic-host').outerHTML=tactics(next,current,true);
        bindTactics(el,next,current,true,opponent,matching);
        return true;
      }
    });
    PH.managerStaff.timeout(el,PH.T3.T.manager.signature);
    bindTactics(el,projected(),plan,true,opponent);
    el.querySelector('[data-act=resume]').focus({preventScroll:true});
  }
  // 左卡跟随我方持球人或实际对位防守人。出手、传球飞行时保留上一个焦点。
  function focus(g,previous) {
    const h=PH.T3.holder();
    return (h && (h.tm===0 ? h : PH.T3.matchup(h))) ||
      (previous?.tm===0 && g.players.includes(previous) ? previous : g.players[0]);
  }
  function role(p) {
    if (PH.game.G.phase!=='live' || p.tm!==0 || p!==PH.T3.holder() || !p.m3?.on) return '';
    return PH.T3.M_NAME[p.m3.m];
  }
  function mount(el,hooks) {
    root=el; actions=hooks;
    el.onclick=click;
    cancelDrag=PH.managerDrag.mount(el,()=>editing || M.get(),swapStarter);
    cancelLiveDrag=PH.managerDrag.mount($('gm-break'),()=>liveRoster,(from,to)=>liveRoster.drop(from,to));
    $('gm-break').onclick=e=>{
      const b=e.target.closest('button');
      if (b?.dataset.act==='resume') hooks.resume();
      if (b?.dataset.act==='forfeit') hooks.forfeit();
    };
    window.addEventListener('storage',e=>{
      if ((e.key===null || e.key===M.key) && !$('menu').classList.contains('hidden') && $('menu').dataset.view==='manager') {
        if (editing) {
          showConflict();
        } else {
          open();
          root.querySelector('[data-act=back]')?.focus({preventScroll:true});
        }
      }
    });
  }
  PH.managerView = { cancelLiveDrag:()=>cancelLiveDrag?.(), celebrate, lives, mount, open, leave, setBrain, back, timeout, focus, role };
})();
