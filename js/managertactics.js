// 街区经理人 · 赛前布阵与临场指挥共用一块战术板。示意轨迹不参与比赛 AI。
(function () {
  const PH = window.PH, M = PH.manager, star = k => PH.game.ARCH[k];
  const face = (k,side=0) => `<canvas width="32" height="32" data-gm-face="${k}" data-side="${side}" aria-hidden="true"></canvas>`;
  const label = k => `<span class="mt-name" title="${star(k).full}">${star(k).name}</span>`;
  const drawFaces = el => el.querySelectorAll('[data-gm-face]').forEach(c => window.__portrait(c,c.dataset.gmFace,+c.dataset.side));
  const groups = {core:'进攻核心',attack:'进攻打法',defense:'防守策略'};
  // 箭头按战术含义区分。球随虚线移动，实线表示球员移动。
  const moves = {
    auto:   { pass:'M263 292 L120 198', run:'M426 98 Q375 72 338 80' },
    pick:   { ball:'M281 274 Q251 193 367 145', run:'M433 126 Q390 176 335 204', screen:'M329 190 L342 218' },
    iso:    { ball:'M299 273 Q240 164 302 97', run:'M94 146 L74 71 M486 95 L546 64' },
    paint:  { pass:'M327 277 L419 142', run:'M421 94 Q374 104 337 80' },
    cut:    { pass:'M269 281 L118 195', run:'M324 277 Q257 207 224 101 M422 114 Q385 144 389 217' }
  };
  const guards = {
    auto: { spots:[[300,224],[157,140],[435,125]], run:'M194 144 L235 154 M402 122 L362 145' },
    arc:  { spots:[[300,240],[134,171],[445,137]], run:'M221 146 L166 159 M366 101 L414 125' },
    rim:  { spots:[[300,218],[220,103],[383,103]], run:'M131 165 Q149 127 185 116 M469 142 L417 116' }
  };
  const attackSpots = [[300,308],[92,182],[460,105]];
  const rivals = [[300,337],[70,210],[515,156]];
  const markings = `<svg class="mt-floor" viewBox="0 0 600 400" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
    <path d="M13 12 H587 V388 H13 Z M42 12 V114 A274 274 0 0 0 558 114 V12"/>
    <path d="M207 12 V222 H393 V12" fill="currentColor" fill-opacity=".11"/>
    <path d="M237 12 V222 H363 V12 M202 61 H212 M202 99 H212 M202 137 H212 M202 174 H212 M388 61 H398 M388 99 H398 M388 137 H398 M388 174 H398"/>
    <path d="M233 222 A67 67 0 0 0 367 222 M253 70 A47 47 0 0 0 347 70 M225 388 A75 75 0 0 1 375 388"/>
    <path d="M233 222 A67 67 0 0 1 367 222" stroke-dasharray="10 9"/>
    <path d="M265 46 H335 M300 46 V54" stroke="#f7e3af" stroke-width="6"/>
    <circle cx="300" cy="63" r="10" stroke="#ffb05c" stroke-width="4"/>
  </svg>`;
  const ink = {run:'#86ffdf',pass:'#ffcf65',ball:'#ffcf65'};
  function route(id,scheme) {
    return `<svg class="mt-routes" viewBox="0 0 600 400" fill="none" aria-hidden="true">${Object.keys(ink).map(kind => {
      const color = ink[kind], arrow = id+'-'+kind;
      if (!scheme[kind]) return '';
      const paths = scheme[kind].split(/ (?=M)/);
      return `<defs><marker id="${arrow}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto">
        <path d="M0 0 L10 5 0 10 2 5Z" fill="${color}"/></marker></defs>
        ${paths.map(d=>`
        <path d="${d}" stroke="${color}" stroke-width="4.5" stroke-linecap="round" ${kind==='pass'?'stroke-dasharray="9 10"':''} marker-end="url(#${arrow})"/>
        <circle class="mt-shuttle" r="${kind==='run'?5:8}" fill="${color}" stroke="#122537" stroke-width="2">
          <animateMotion dur="2.4s" path="${d}" repeatCount="indefinite" keyPoints="0;0;1;1" keyTimes="0;0.1;0.8;1" calcMode="linear"/>
        </circle>`).join('')}`;
    }).join('')}${scheme.screen?'<path stroke="#fff9dc" stroke-width="7" d="'+scheme.screen+'"/>':''}</svg>`;
  }

  // 小战术符号与大图一一对应。
  const symbols = {
    balance:'M16 4 V22 M7 10 H25 M4 17 L7 10 10 17Z M22 17 L25 10 28 17Z M8 23 H24',
    auto:'M4 21 V5 H28 V21Z M11 5 V12 H21 V5 M7 9 Q16 26 25 9',
    pick:'M6 22 Q6 6 26 6 M21 2 L26 6 21 11 M11 10 L17 17 M24 14 L18 21',
    iso:'M7 22 L12 16 8 12 24 4 M16 3 L24 4 22 12',
    paint:'M6 4 H26 M10 4 V17 H22 V4 M16 23 V10 M12 14 L16 10 20 14',
    cut:'M5 21 L26 4 M19 4 H26 V11 M27 21 L6 4 M6 11 V4 H13',
    arc:'M3 6 Q16 34 29 6 M4 13 L3 6 10 8 M22 8 L29 6 28 13',
    switch:'M3 7 H9 L23 19 H29 M24 14 L29 19 24 24 M3 19 H9 L23 7 H29 M24 2 L29 7 24 12',
    stay:'M7 10 H25 V23 H7 Z M11 10 V6 A5 5 0 0 1 21 6 V10 M16 14 V19',
    rim:'M16 3 L26 6 V14 L23 19 16 23 9 19 6 14 V6Z M11 12 H21 M14 15 H18'
  };
  const glyph = value => `<svg class="mt-icon" viewBox="0 0 32 26" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="${symbols[value]}"/></svg>`;
  function slot(team,i,bench=false) {
    const k = team[i], a = star(k);
    return `<span class="mt-pos">${bench?'替补':M.positions[i]} <b class="${PH.vcl(a.ovr)}">${a.ovr}</b></span>
      ${face(k)}${label(k)}<span class="mt-natural">${a.pos}</span>`;
  }
  function group(team,plan,g) {
    const entries = g==='core' ? [-1,0,1,2] : Object.keys(M[g]);
    return `<section class="mt-group mt-${g}"><h3>${groups[g]}</h3><div class="mt-grid">
      ${entries.map(v => `<button type="button" data-plan="${g}" data-choice="${v}" aria-pressed="${plan[g]===v}">
        ${g==='core' ? v===-1 ? glyph('balance')+'均衡发起' : face(team[v])+label(team[v]) : glyph(v)+M[g][v][0]}</button>`).join('')}
    </div></section>`;
  }
  function token(k,i,live) {
    const inner = face(k)+label(k);
    return live ? `<div data-token="${i}">${inner}</div>` :
      `<button type="button" data-token="${i}" data-nonav tabindex="-1" title="换位 · ${star(k).name}">${inner}</button>`;
  }
  const cover = {
    auto:['自动','根据掩护发生时的站位判断是否换防。'],
    switch:['逢挡换防','遇到掩护，两名防守人交换防守对象。'],
    stay:['坚持原对位','绕过掩护，继续追防原来的对手。']
  };
  const marks = [[300,142],[98,110],[502,110]];
  const threats = [[300,314],[98,275],[502,275]];
  const linkColors = ['#86ffdf','#ffda72','#d8afff'];
  function player(k,side) {
    const a=star(k);
    return `${face(k,side)}<span>${label(k)}<small>${a.pos} <b class="${PH.vcl(a.ovr)}">${a.ovr}</b></small></span>`;
  }
  function assignments() {
    return `<div class="mt-duels" hidden>
      <section class="mt-group mt-assign">
        <div><h3>盯人分配</h3><button type="button" data-match-auto>自动对位</button></div>
        <div class="mt-pairs">${marks.map((_,i)=>`<div class="mt-pair" style="--pair:${linkColors[i]}">
          <button type="button" data-defender="${i}"></button><i aria-hidden="true"></i>
          <button type="button" data-rival=""></button>
        </div>`).join('')}</div>
      </section>
      <section class="mt-group mt-cover"><h3>挡拆防守</h3><div class="mt-grid">
        ${Object.entries(cover).map(([v,[name]])=>`<button type="button" data-plan="switchRule" data-choice="${v}">${glyph(v)}${name}</button>`).join('')}
      </div></section>
    </div>`;
  }
  function html(team,plan,{live,scout,reserves}) {
    const starters=live?'':`<section class="mt-group mt-lineup"><h3>首发位置 <span class="mt-instruct" role="status"></span></h3>
      <div class="mt-grid">${team.map((k,i)=>`<button type="button" data-slot="${i}" aria-pressed="false">${slot(team,i)}</button>`).join('')}</div></section>`;
    const court=`<div class="mt-board${live?' mt-live':reserves?' mt-roster':''}">
      <section class="mt-preview" aria-label="战术预演">
        <div class="mt-head"><span></span><h3></h3><em></em></div>
        <div class="mt-map"><div class="mt-pitch">${markings}<div class="mt-traces"></div><div class="mt-links" hidden></div>
          ${team.map((k,i)=>token(k,i,live)).join('')}
        </div></div>
        <div class="mt-caption"><div class="mt-legend"></div><p aria-live="polite"></p></div>
      </section>`;
    if (reserves) return court+`<div class="mt-controls">${starters}
      <section class="mt-group mt-subs"><h3>替补席</h3>
        <div class="mt-grid">${reserves.map((k,i)=>`<button type="button" data-mb-reserve="${k}" aria-pressed="false">${slot(reserves,i,true)}</button>`).join('')}</div>
      </section></div></div>`;
    return court+`<div class="mt-panel">
        <div class="mt-tabs mt-grid" role="group" aria-label="战术分类">
          <button type="button" data-mt-tab="tactics" aria-pressed="true">攻防战术</button>
          <button type="button" data-mt-tab="matchups" aria-pressed="false">防守对位</button>
          ${scout?`<button type="button" data-scout aria-haspopup="dialog">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="8" cy="8" r="6"/><path d="M12 12L19 19M5 10V8M8 10V5M11 10V7"/></svg>对手属性</button>`:''}
        </div>
        <div class="mt-controls">
        ${starters}
        ${Object.keys(groups).map(g=>group(team,plan,g)).join('')}
        </div>${assignments()}
      </div></div>`;
  }
  const xy = ([x,y]) => `left:${x/6}%;top:${y/4}%`;
  function mount(container,keys,initial,{live,opponent,onChange,onScout,onSelect,onSub,lineup}) {
    let team = [...keys], plan = {...initial}, source = -1, reserve = null, active = lineup?'lineup':'attack', last = '';
    const root = container.querySelector('.mt-board'), el = sel=>root.querySelector(sel);
    const buttons = [...root.querySelectorAll('.mt-controls .mt-grid button')];
    const tokens = new Map(keys.map((k,i)=>[k,el(`[data-token="${i}"]`)]));
    const id = live?'mt-pause':'mt-before';
    let matching=false, defender=-1, rival=-1;
    const owners = () => plan.matchups || PH.T3.autoMatchups(team,opponent.keys);
    function assign(map, i, j) {
      const next = [...map], previous = map.indexOf(j);
      [next[i],next[previous]] = [j,map[i]];
      return next;
    }
    function refreshPairs() {
      const pairs=owners();
      root.querySelectorAll('.mt-pair').forEach((row,i)=>{
        const own=row.querySelector('[data-defender]'), other=row.querySelector('[data-rival]');
        own.innerHTML=player(team[i],0);
        other.dataset.rival=pairs[i];
        other.innerHTML=player(opponent.keys[pairs[i]],1);
        own.setAttribute('aria-label','我方 '+star(team[i]).full);
        other.setAttribute('aria-label','对手 '+star(opponent.keys[pairs[i]]).full);
      });
      drawFaces(el('.mt-pairs'));
      const links=el('.mt-links');
      links.innerHTML='<svg class="mt-routes" viewBox="0 0 600 400" fill="none" aria-hidden="true"></svg>'+
        [marks,threats].map((spots,side)=>spots.map((pos,n)=>{
          const k=side?opponent.keys[n]:team[n];
          return `<button type="button" data-${side?'threat':'mark'}="${n}" data-nonav tabindex="-1"
            style="${xy(pos)}">${face(k,side)}${label(k)}</button>`;
        }).join('')).join('');
      drawFaces(links);
      el('[data-match-auto]').setAttribute('aria-pressed',!plan.matchups);
      for (const b of root.querySelectorAll('[data-plan=switchRule]')) b.setAttribute('aria-pressed',b.dataset.choice===(plan.switchRule||'auto'));
    }
    function previewPairs(b) {
      const d=b?.dataset||{};
      const i=+(d.defender??d.mark??defender), j=+(d.rival??d.threat??rival);
      const preview=i>=0 && j>=0, map=preview?assign(owners(),i,j):owners();
      const rule=d.choice||plan.switchRule||'auto';
      const active=i>=0?i:j>=0?map.indexOf(j):-1;
      const key=['match',...map,active,rule,defender,rival,preview,!!plan.matchups].join(':');
      if (key===last) return;
      last=key;
      const board=el('.mt-preview');
      board.dataset.preview='matchups'; board.dataset.scheme=rule;
      el('.mt-head span').textContent='防守';
      el('.mt-head h3').textContent=(plan.matchups?'指定对位':'自动对位')+' · '+(rule==='auto'?'灵活换防':cover[rule][0]);
      el('.mt-head em').textContent=preview || rule!==(plan.switchRule||'auto')?'预览中':live?'执行中':'已选中';
      el('.mt-legend').innerHTML='<span>我方</span><span class="mt-other">对手</span>';
      el('.mt-caption p').textContent=active>=0 ? star(team[active]).name+' 防守 '+star(opponent.keys[map[active]]).name+
        (preview?'':defender>=0?' · 选择对手':rival>=0?' · 选择我方球员':'') : cover[rule][1];
      for(const node of root.querySelectorAll('.mt-pair button')) {
        const own=node.dataset.defender;
        node.setAttribute('aria-pressed',own!=null?defender===+own:rival===+node.dataset.rival);
      }
      el('.mt-links svg').innerHTML=map.map((to,n)=>`<path data-link="${n}-${to}" d="M${marks[n]} L${threats[to]}" stroke="${linkColors[n]}" stroke-width="${active===n?7:4}" opacity="${active<0||active===n?1:.28}"/>`).join('');
      map.forEach((to,n)=>{
        for(const player of [el('[data-mark="'+n+'"]'),el('[data-threat="'+to+'"]')]) {
          player.classList.toggle('mt-lit',n===active);
          player.style.setProperty('--pair',linkColors[n]);
        }
      });
    }
    function chooseMatch(b) {
      const d=b.dataset, a=d.defender??d.mark, o=d.rival??d.threat;
      const p={...plan};
      if (d.plan==='switchRule') p.switchRule=d.choice;
      else if (d.matchAuto!=null) p.matchups=null;
      else if (a!=null && rival<0) {
        defender=defender===+a?-1:+a; previewPairs(); return;
      } else if (o!=null && defender<0) {
        rival=rival===+o?-1:+o; previewPairs(); return;
      } else if (a!=null || o!=null) p.matchups=assign(owners(),+(a??defender),+(o??rival));
      else return;
      if (onChange([...team],p)!==false) plan=p;
      defender=rival=-1; last='';
      refreshPairs(); previewPairs();
    }
    function setTab(matches) {
      matching=matches; defender=rival=source=-1; reserve=null; last='';
      for (const tab of root.querySelectorAll('[data-mt-tab]')) tab.setAttribute('aria-pressed',(tab.dataset.mtTab==='matchups')===matches);
      el('.mt-controls').hidden=el('.mt-traces').hidden=matches;
      el('.mt-duels').hidden=el('.mt-links').hidden=!matches;
      if (matching) { onSelect?.(-1,null); refreshPairs(); previewPairs(); }
      else { update(); show(); }
    }
    function update() {
      for (const b of buttons) {
        const {slot,plan:g,choice,mbReserve} = b.dataset;
        b.setAttribute('aria-pressed', g ? String(plan[g])===choice : mbReserve ? reserve===mbReserve : source===+slot);
      }
      onSelect?.(source,reserve);
      if (!live) el('.mt-instruct').textContent = reserve ? '为 '+star(reserve).name+' 选择首发位置' :
        source<0 ? '拖动换位，或依次点两人' :
        '已选 '+star(team[source]).name+'，再点一人换位';
    }
    function show(b) {
      if (matching) { previewPairs(b); return; }
      const {plan:g,choice,slot} = b?.dataset || {};
      const group = reserve || slot!=null || (!g && source>=0) ? 'lineup' : g || active;
      const defend = group==='defense', lineup = group==='lineup';
      const p = g ? {...plan,[g]:g==='core'?+choice:choice} : plan;
      const focus = slot==null ? source : +slot;
      const key = [group,p.core,p.attack,p.defense,focus,source,reserve,...team].join(':');
      if (key===last) return;
      last = key;
      const lead = p.core<0?0:p.core, wing = lead===0?1:0, big = 3-lead-wing;
      const scheme = defend ? guards[p.defense] : moves[p.attack];
      const title = defend ? M.defense[p.defense][0] : M.attack[p.attack][0];
      const core = p.core<0?'均衡发起':star(team[p.core]).name;
      const tip = reserve ? '已选 '+star(reserve).name+'，点首发卡或场上头像换人。' :
        lineup ? source<0 ? (onSub?'拖到首发卡或场上头像，松手换人。':'点选场上头像或位置卡，安排持球手、侧翼和内线。') :
        '已选 '+star(team[source]).name+'。再选一人互换位置，重选本人取消。' :
        group==='core' ? p.core<0?'三人轮流发起进攻，按场上机会分配球权。':
        core+' 优先开球和接球，遭遇包夹仍会分球。' : M[group][p[group]][1];
      const preview = !!g && p[g]!==plan[g];
      const board = el('.mt-preview');
      board.dataset.preview = group; board.dataset.scheme = defend?p.defense:p.attack;
      el('.mt-head span').textContent = lineup?'阵容':defend?'防守':'进攻';
      el('.mt-head h3').textContent = lineup ? '场上站位' : defend ? title : title+' · '+core;
      el('.mt-head em').textContent = lineup ? reserve?'选择换下谁':source<0?'首发三人':'选择换位' : preview ? '预览中' : live ? '执行中' : '已选中';
      el('.mt-caption p').textContent = tip;
      el('.mt-legend').innerHTML = lineup ? '<span>球队总评 '+M.average(team)+'</span><span class="mt-handle">'+core+'</span>' :
        defend ? '<span class="mt-other">对手</span> <span>协防路线</span>' :
        '<span class="mt-handle">'+(scheme.pass?'传球':'持球突破')+'</span> <span>无球跑动</span>';
      el('.mt-traces').innerHTML = lineup?'':route(id,scheme) + (defend ? rivals.map((pos,i)=>{
        const a=star(opponent.keys[i]);
        return `<span class="mt-opp" style="${xy(pos)}" title="${a.full}">${a.num??a.name.slice(0,1)}</span>`;
      }).join(''):'');
      const assignmentsNow=defend ? owners() : null;
      team.forEach((k,i)=>{
        const token = tokens.get(k);
        token.dataset.token = i;
        token.dataset.role = M.positions[i];
        token.style.cssText = xy(lineup?attackSpots[i]:defend?scheme.spots[assignmentsNow[i]]:attackSpots[[lead,wing,big].indexOf(i)]);
        token.classList.toggle('mt-lead',!defend && !lineup && i===lead);
        token.classList.toggle('mt-highlight',lineup && (focus===i || source===i));
      });
    }
    function choose(b) {
      const {plan:g,choice} = b.dataset, i=b.dataset.slot??b.dataset.token;
      const next = [...team], p = {...plan};
      if (g) {
        p[g] = g==='core'?+choice:choice;
      } else if (!live && i!=null) {
        if (reserve) { onSub(+i,reserve); return; }
        if (source<0 || source===+i) {
          source = source===+i ? -1 : +i;
          update(); show(); return;
        }
        [next[source],next[i]] = [next[i],next[source]];
        if (p.core>=0) p.core = next.indexOf(team[p.core]);
        if (p.matchups) p.matchups = next.map(k=>plan.matchups[team.indexOf(k)]);
      } else return;
      if (onChange(next,p)===false) return;
      team = next; plan = p; source = -1; reserve = null; active = g || 'lineup'; last = '';
      if (!g) {
        team.forEach((k,index)=>{
          el(`[data-slot="${index}"]`).innerHTML = slot(team,index);
          if (!lineup) el(`[data-plan=core][data-choice="${index}"]`).innerHTML = face(k)+label(k);
        });
        drawFaces(el('.mt-controls'));
      }
      update(); show();
    }
    root.onclick = e=>{
      e.stopPropagation();
      const b=e.target.closest('button');
      if (!b) return;
      PH.audio.play('ui');
      if (b.hasAttribute('data-scout')) onScout(b,team,owners(),!!plan.matchups);
      else if (b.dataset.mtTab) setTab(b.dataset.mtTab==='matchups');
      else if (b.dataset.mbReserve) pick(null,b.dataset.mbReserve);
      else if (matching) chooseMatch(b);
      else choose(b);
    };
    for (const b of [...buttons,...root.querySelectorAll('.mt-duels button')]) {
      b.onpointerenter = e=>{ if (e.pointerType==='mouse') show(b); };
      b.onpointerleave = e=>{ if (e.pointerType==='mouse') show(); };
      b.addEventListener('focusin',()=>show(b));
      b.onblur = ()=>show();
    }
    drawFaces(root); update(); show();
    // 赛前名单、位置卡与球场共用同一组选人状态。
    function pick(slot,key) {
      if (matching) setTab(false);
      if (slot!=null) { choose(el(`[data-slot="${slot}"]`)); return; }
      if (source>=0) { onSub(source,key); return; }
      reserve = reserve===key ? null : key;
      update(); show();
    }
    if (!live) return {pick,drop(from,to) {
      if (matching) setTab(false);
      source=-1; reserve=null;
      if (from.key || to.key) { onSub(from.slot ?? to.slot, from.key || to.key); return; }
      source=from.slot;
      choose(el(`[data-slot="${to.slot}"]`));
    }};
  }
  PH.managerTactics = { html, mount };
})();
