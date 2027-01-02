// 经理人选秀和赛后补强共用一副卡。只记本次会话的翻面进度，不影响抽卡和比赛存档。
(function () {
  const PH = window.PH, M = PH.manager;
  const star = k => PH.game.ARCH[k], pad = n => String(n).padStart(2, '0');
  const ninth = [['dunk','跑扣'], ['pac','传球'], ['lay','上篮']];
  const revealed = new Set();
  let current, deck, timer, turning, auto;

  function ratings(a, seat) {
    // 与街区之王相同的八项能力和换算，按位置补足第九项。
    return [...PH.circuit.roles[seat].stats, ninth[seat]].map(([key, name]) => {
      const value = key === 'pac' ? Math.round(PH.game.t5.passTend({ arch:a }).accuracy * 100) : Math.round(a[key] * 99);
      return {key,name,value};
    });
  }
  function stats(a, seat) {
    return ratings(a, seat).map(({key,name,value:n}) => {
      return `<span class="${PH.vcl(n)}" data-attr="${key}"><small>${name}</small><b>${Number.isFinite(n) ? n : '—'}</b></span>`;
    }).join('');
  }

  // 像素篮球和桂冠。卡背只在悬停时借用卡面的总评色。
  const seal = `<svg viewBox="0 0 100 88" aria-hidden="true" shape-rendering="crispEdges" fill="none">
    <g fill="currentColor">
      <path d="M8 35h6v12h6v8h-6v-5H8zM4 54h8v5h7v7h-7v-4H4zm10 13h10v5h6v5H20v-4h-6zm15 10h12v5H29zM92 35h-6v12h-6v8h6v-5h6zm4 19h-8v5h-7v7h7v-4h8zM86 67H76v5h-6v5h10v-4h6zM71 77H59v5h12z"/>
      <path d="M20 19h4v4h4v4h-4v4h-4v-4h-4v-4h4zM76 19h4v4h4v4h-4v4h-4v-4h-4v-4h4z"/>
    </g>
    <path fill="#ffdb80" d="M34 6h4v4h4v3h3V8h3V3h4v5h3v5h3v-3h4V6h4v7h-3v7H37v-7h-3z"/>
    <path fill="#eafaff" d="M39 25h22v3h6v4h5v6h4v7h3v17h-4v6h-4v5h-7v4H36v-4h-7v-5h-4v-6h-4V45h3v-7h4v-6h5v-4h6z"/>
    <path fill="#fb9754" d="M40 29h20v3h5v4h4v5h3v6h3v13h-4v6h-4v4h-6v3H39v-3h-6v-4h-4v-6h-4V47h3v-6h3v-5h4v-4h5z"/>
    <path fill="#ffdd84" d="M40 29h20v3H45v3H35v-3h5zM31 36h4v5h-4zM28 41h3v6h-3z"/>
    <path fill="#d45d42" d="M67 41h5v6h3v13h-4v6h-4v4h-6v3H39v-3h-6v-4h18v-3h8v-5h5v-6h3z"/>
    <g stroke="#142038" stroke-width="3.5"><path d="M26 51h48M50 29v44M32 35l3 8v16l-3 8m36-32-3 8v16l3 8"/></g></svg>`;
  function back(i, grade) {
    return `<button class="md-back ${grade}" data-reveal="${i}" aria-label="翻开第 ${i+1} 张球星卡">
      <span class="md-stamp"><span>NIGHT LEAGUE</span><b>0${i+1}</b></span>
      <span class="md-badge">${seal}</span>
      <span class="md-open">点击翻牌 <i aria-hidden="true"></i></span>
    </button>`;
  }
  function card(k, i, seat, draft, {selected, hint}) {
    const a = star(k), grade = PH.vcl(a.ovr), open = revealed.has(k), chosen = k === selected;
    const special = grade === 'rating-orange' || grade === 'rating-purple';
    const mark = special ? `<span class="md-stars" aria-hidden="true">${grade === 'rating-purple' ? '✦ ✦ ✦' : '✦ ✦'}</span>` : '';
    return `<article class="mg-card${chosen?' chosen':''}" data-state="${open?'open':'sealed'}" style="--slot:${i}">
      ${open?'':back(i,grade)}
      <div class="md-face ${grade}" ${open?'':'inert'}>
        <div class="mg-art">
          <i class="md-number" aria-hidden="true">${String(a.num ?? '').replace(/[?？]/g,'')}</i>
          <div class="md-grade"><b>${a.ovr}</b><small>OVR</small>${mark}</div>
          <span class="md-position">${a.team==='LEG'?'历史':a.team==='FA'?'离队':'现役'} · ${a.pos}</span>
          <canvas width="180" height="208" data-gm-figure="${k}" aria-hidden="true"></canvas>
          ${special?'<div class="md-prism" aria-hidden="true"></div>':''}
          ${grade==='rating-purple'?'<i class="purple-foil" aria-hidden="true"></i>':''}
        </div>
        <div class="mg-info">
          <div class="md-name"><h3>${a.full}</h3><strong>${PH.PT.of(a).name}</strong></div>
          <p>${hint(k)}</p>
          <div class="mg-stats">${stats(a,seat)}</div>
        </div>
        <div class="mg-acts">
          <button data-detail="${k}" aria-haspopup="dialog" ${open?'':'disabled'}>详情 ↗</button>
          <button class="mg-sign" data-card="${k}" ${open?'':'disabled'} ${draft?'':'aria-pressed="'+chosen+'"'}>${draft?'签下球员':chosen?'已选中 ✓':'选择补强'}</button>
        </div>
      </div>
    </article>`;
  }
  function bench(r, draft, {selected, out, face, grade}) {
    const roster = [...r.team,...(r.reserves || [])], full = roster.length===5;
    function seat(pos,i) {
      const k = roster[i];
      if (selected && !full && i===roster.length) {
        const reserve = out==='reserve';
        return `<button class="md-vacancy" data-out="reserve" aria-pressed="${reserve}">
          ${reserve ? face(selected)+'<span>'+star(selected).name+'<small>签入替补</small></span>' : '＋ 改签替补'}</button>`;
      }
      if (!k) return `<span class="mg-empty" ${draft && r.team.length===i?'aria-current="step"':''}>${i<3?pad(i+1)+'　'+pos:pos+' · 空席'}</span>`;
      const change = selected && (i<3 || full);
      return `<button ${change?'data-out="'+i+'" aria-pressed="'+(out===i)+'"':'data-detail="'+k+'"'}>
        ${face(k)}<span>${star(k).name}<small>${pos} ${grade(k)}</small></span>
        ${change && out===i?'<em>'+(full?'离队':'转替补')+'</em>':''}</button>`;
    }
    const starters = `<div class="mg-roster">${M.positions.map(seat).join('')}</div>`;
    if (draft) return `<div class="mg-bench"><div class="md-bench-label"><small>已签约 ${r.team.length} / 3</small>
      <h3>首发阵容</h3></div>${starters}</div>`;
    const old = roster[out], reserve = out==='reserve';
    const after = old && out<3 ? M.average(r.team.map((k,i)=>i===out?selected:k)) : null;
    const name = selected && star(selected).name;
    const preview = !selected ? (full?'阵容已满，选择一名新援再换人。':'选一名新援，默认加入替补席。')
      : reserve ? name+' 加入替补，点首发可换人。'
      : !old ? '选择一人离队，为 '+name+' 腾出位置。'
      : name+(out<3?' 首发，':' 加入替补，')+star(old).name+(full?' 将离队':' 转替补');
    return `<div class="mg-bench md-market">
      <div class="md-five">${starters}<div class="mg-roster md-reserves">${seat('替补',3)}${seat('替补',4)}</div></div>
      <div class="md-market-line">
        <div class="md-bench-label"><small>首发总评 ${M.average(r.team)}${after?' → '+after:''}</small>
          <h3>${preview}</h3></div>
        ${selected?`<div class="mg-acts">
          <button data-act="reselect">重选球员</button>
          ${reserve || old ? `<button class="mg-primary" data-act="swap">${reserve?'确认签入':'确认换人'}</button>` : ''}
        </div>`:full?'<button data-act="skip">放弃本次补强</button>':''}
      </div>
    </div>`;
  }
  function html(r, state) {
    if (r.pack !== current) { current = r.pack; revealed.clear(); }
    const draft = r.team.length < 3, n = r.wins.length;
    const retry = !draft && r.last?.win === false;
    const title = retry ? '第 '+(n+1)+' 站 · 再战补强' : draft ? M.positions[r.team.length] + ' · 三选一' : n===5 ? '冠军补强' : '第 '+n+' 站 · 补强';
    const boost = draft ? r.draftBoost : M.maxLives-r.lives;
    const source = draft ? '选秀　'+pad(r.team.length+1)+' / 03' :
      retry ? (r.last.forfeit?'放弃本场':'本场失利')+' · 剩 '+r.lives+' 条命' : '自由市场';
    return `<section class="mg-deal">
      <div class="md-top">
        <div><small>${source}${boost?'　·　卡池总评 +'+boost:''}</small><h2>${title}</h2></div>
        <p>${draft?'每张有 50% 概率抽到现役球员。每个位置签一人。':r.reserves?.length===2?'翻牌后可选一人替换队员，也可放弃本次补强。':'翻牌后选一名新援。换下的首发会转入替补席。'}</p>
        <div class="md-draw-actions">${M.canRedraw(r)?'<button data-act="redraw" title="保留当前球队，重新抽取三位候选人">再捞一网 · 重抽</button>':''}<button data-reveal="all">全部翻开</button></div>
      </div>
      <div class="mg-cards">${r.pack.map((k,i)=>card(k,i,draft?r.team.length:i,draft,state)).join('')}</div>
      ${bench(r,draft,state)}
    </section>`;
  }

  function stop() {
    clearTimeout(timer);
    // 补强时选择替出球员会重建视图。已经点过的卡不能变回未翻开。
    if (auto) current.forEach(k=>revealed.add(k));
    else if (turning) revealed.add(turning.closest('.mg-card').querySelector('[data-card]').dataset.card);
    turning = deck = null;
    auto = false;
  }
  function mainButton() {
    const all = deck.querySelector('[data-reveal=all]'), next = deck.querySelector('[data-state=sealed] .md-back');
    all.disabled = auto || !next;
    all.textContent = auto ? '翻牌中' : next ? '全部翻开' : '已翻开 3 / 3';
    const primary = deck.querySelector('[data-act=swap]') || deck.querySelector('[data-out]') ||
      next || deck.querySelector('.mg-card [data-detail]:enabled') || deck.querySelector('.md-back');
    deck.querySelector('[data-gm-main]')?.removeAttribute('data-gm-main');
    primary?.setAttribute('data-gm-main','');
  }
  function finish() {
    const b = turning;
    const article = b.closest('.mg-card');
    const front = article.querySelector('.md-face'), sign = front.querySelector('.mg-sign');
    revealed.add(sign.dataset.card);
    PH.playerDetail?.refreshDraft?.();
    article.dataset.state = 'open';
    front.inert = false;
    for (const action of front.querySelectorAll('button')) action.disabled = false;
    const padFocus = b.classList.contains('pf'), keyboard = b === document.activeElement;
    b.remove();
    turning = null;
    const next = deck.querySelector('.md-back');
    const all = deck.querySelector('[data-reveal=all]');
    const fromAll = auto && !next && all.classList.contains('pf');
    if (auto && !next) auto = false;
    mainButton();
    // 全开按钮已禁用，不能让手柄停在那里。末张翻面后先指向详情，防止连按误签。
    const target = fromAll ? deck.querySelector('.mg-card [data-detail]') : next || front.querySelector('[data-detail]');
    if (fromAll) all.classList.remove('pf');
    if (padFocus || fromAll) {
      target.classList.add('pf');
      if (keyboard || fromAll) target.focus({preventScroll:true});
      target.scrollIntoView({block:'nearest'});
    }
    if (auto) turn(next);
  }
  function turn(b) {
    clearTimeout(timer);
    turning = b;
    const card = b.closest('.mg-card');
    card.dataset.state = 'opening';
    PH.draftFigures.reveal(card, +b.dataset.reveal);
    // 窄屏未翻牌时只占一条，点开后把展开的卡面带入视野。
    if (!auto && matchMedia('(max-width:740px)').matches) {
      card.scrollIntoView({ block:'nearest' });
    }
    mainButton();
    const face = card.querySelector('.md-face'), purple = face.classList.contains('rating-purple'), orange = face.classList.contains('rating-orange');
    const duration = purple ? 740 : orange ? 580 : 420;
    card.style.setProperty('--flip',duration+'ms');
    PH.audio.play(purple?'draftSigned':orange?'draftCoin':'draftTurn');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
    else timer = setTimeout(finish,duration);
  }
  function reveal(button) {
    if (!deck?.contains(button) || button.disabled) return;
    if (button.dataset.reveal === 'all') {
      auto = true;
      if (turning) mainButton();
      else turn(deck.querySelector('.md-back'));
      return;
    }
    // 连点时先翻完上一张。全开始终按顺序揭晓，不并发播放音效。
    if (turning) {
      clearTimeout(timer);
      const same = turning === button;
      finish();
      if (same || turning) return;
    }
    turn(button);
  }
  function mount(root, r) {
    stop();
    if (!r.pack) return;
    deck = root.querySelector('.mg-deal');
    // 减弱动态下会立即翻面。同一落点的第二击仍属于翻牌手势，不应穿透到签约按钮。
    let tap;
    deck.addEventListener('click', e=>{
      const button=e.target.closest('button');
      if (!button) return;
      if (button.classList.contains('md-back')) {
        if (!e.detail) button.focus({preventScroll:true});
        else tap={x:e.clientX,y:e.clientY,time:e.timeStamp};
      } else if (button.hasAttribute('data-card') && e.detail && tap &&
          e.timeStamp-tap.time<500 && Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<14) {
        e.stopPropagation();
        e.preventDefault();
      }
    });
    mainButton();
    if (!revealed.size) deck.classList.add('md-dealing');
  }
  PH.managerDraft = { html, mount, stop, reveal, ratings, opened:k=>!current?.includes(k) || revealed.has(k) };
})();
