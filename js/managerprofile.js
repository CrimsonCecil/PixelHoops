// 本机经理人档案。头像和姓名独立于单届球队保存，重新选秀不改个人资料。
(function () {
  const PH=window.PH, M=PH.manager, art=PH.managerPortrait, key='ph_manager_profiles_v1';
  let active=null, dialog, sessionOnly=false;
  const current=()=>active;
  const validName=name=>typeof name==='string' && !!name.trim() && Array.from(name).length<=8;
  function read() {
    let data;
    try { data=JSON.parse(localStorage.getItem(key)); } catch {}
    const profiles=Array.isArray(data?.profiles) ? data.profiles.filter(p=>p && typeof p.id==='string' &&
      /^[a-z0-9-]+$/.test(p.id) && validName(p.name) && Number.isInteger(p.avatar) && art.labels[p.avatar]) : [];
    return {profiles, selected:profiles.find(p=>p.id===data.active) || profiles[0]};
  }
  function firstVisit() {
    try { return !active && !localStorage.getItem(M.key) && !read().selected; } catch { return !active; }
  }
  function bind() {
    // 已打开的标签页沿用自己的经理人，避免别处切换档案影响正在进行的赛季。
    if (sessionOnly) return;
    const {profiles,selected}=read();
    const next=active ? profiles.find(p=>p.id===active.id) : selected;
    if (next && M.useProfile(next.id)) active=next;
  }
  function badge(button) {
    art.draw(button.querySelector('canvas'),active?.avatar);
    button.querySelector('span').textContent=active?.name || '创建档案';
    button.querySelector('small').hidden=!active;
    button.title=active ? active.name+' · 编辑或切换本机档案' : '创建本机档案，保留当前球队';
  }
  function show() {
    if (dialog?.open) return;
    const el=dialog=document.createElement('dialog');
    el.id='gm-profile';
    el.setAttribute('aria-labelledby','mp-heading');
    el.innerHTML=`<form>
      <header><h2 id="mp-heading"></h2><span>街区经理人</span></header>
      <nav aria-label="切换档案"></nav>
      <section>
        <div class="mp-preview"><canvas width="40" height="40" aria-hidden="true"></canvas><strong></strong></div>
        <div class="mp-edit">
          <label for="mp-name">档案昵称</label>
          <input id="mp-name" type="text" maxlength="8" placeholder="输入姓名，最多 8 个字" autocomplete="off" required>
          <div class="mp-collection"><span id="mp-label">档案头像</span>
            <div class="mp-series" role="group" aria-label="头像系列"></div>
          </div>
          <div class="mp-faces" role="group" aria-labelledby="mp-label"></div>
        </div>
      </section>
      <p role="status"></p>
      <footer><button type="button" data-cancel>返回</button><button type="submit"></button></footer>
    </form>`;
    const $=s=>el.querySelector(s);
    const nav=$('nav'), input=$('input'), note=$('p'), save=$('[type=submit]'), preview=$('.mp-preview canvas');
    const profiles=sessionOnly ? [active] : read().profiles;
    let id, avatar;
    const series=art.collections.map((name,i)=>{
      const b=document.createElement('button');
      b.type='button'; b.textContent=name; b.dataset.series=i;
      b.onclick=()=>{ browse(i); PH.audio.play('ui'); };
      $('.mp-series').append(b);
      return b;
    });
    const faces=art.labels.map((label,i)=>{
      const b=document.createElement('button');
      b.type='button'; b.title=label; b.setAttribute('aria-label',label); b.dataset.avatar=i;
      b.innerHTML='<canvas width="40" height="40" aria-hidden="true"></canvas>';
      art.draw(b.firstChild,i);
      b.onclick=()=>{ pick(i); PH.audio.play('ui'); };
      $('.mp-faces').append(b);
      return b;
    });
    function browse(index) {
      series.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
      faces.forEach((b,i)=>b.hidden=Math.floor(i/8)!==index);
    }
    function pick(i) {
      avatar=i;
      faces.forEach((b,k)=>b.setAttribute('aria-pressed',String(i===k)));
      art.draw(preview,i);
    }
    function name() {
      input.setCustomValidity('');
      $('strong').textContent=input.value.trim() || '我的档案';
    }
    function edit(p) {
      const first=!profiles.length;
      id=p?.id || '';
      const switching=p && id!==active?.id;
      $('h2').textContent=p ? '个人资料' : '创建档案';
      save.textContent=switching ? '切换并保存' : p ? '保存资料' : '确认创建';
      $('[data-cancel]').textContent=first?'稍后再说':'返回';
      note.textContent=sessionOnly || !M.persistent ? '当前资料仅在本页面保留。' : first ?
        '本机档案保留球队和战绩。选满三名首发后，再抽本届经理人。' :
        p ? '档案保存在本机。重新选秀会保留姓名和头像。' : '新档案从选秀开始，原球队和战绩会保留在原档案。';
      for(const b of nav.children) b.setAttribute('aria-pressed',String(b.dataset.id===id));
      input.value=p?.name || ''; name(); pick(p?.avatar ?? 0);
      browse(Math.floor(avatar/8));
    }
    nav.hidden=!profiles.length;
    if (profiles.length) for (const p of [...profiles,...(sessionOnly ? [] : [null])]) {
      const b=document.createElement('button');
      b.type='button'; b.dataset.id=p?.id || '';
      b.textContent=p ? (p.id===active?.id?'✓ ':'')+p.name : '＋ 新建';
      b.onclick=()=>{edit(p); PH.audio.play('ui');};
      nav.append(b);
    }
    edit(active);
    input.oninput=name;
    $('form').onsubmit=e=>{
      e.preventDefault();
      const value=input.value.trim();
      if (!validName(value) || profiles.some(p=>p.name===value && p.id!==id)) {
        input.setCustomValidity(validName(value)?'本机已有同名档案，请换个姓名。':'请输入 1 至 8 个字。');
        input.reportValidity(); return;
      }
      const next={id:id || (!profiles.length?'local':crypto.randomUUID?.() || Date.now().toString(36)),name:value,avatar};
      const previous=active?.id || 'local';
      const latest=read().profiles;
      if (!sessionOnly && (JSON.stringify(profiles)!==JSON.stringify(latest) || !M.useProfile(next.id))) {
        note.textContent='档案已变化或暂时无法切换，请返回后重试。'; return;
      }
      const list=id ? profiles.map(p=>p.id===id?next:p) : [...profiles,next];
      try {
        if (!sessionOnly) localStorage.setItem(key,JSON.stringify({active:next.id,profiles:list}));
      } catch {
        if (profiles.length) {
          M.useProfile(previous);
          note.textContent='本机存储不可用，未更改档案。'; return;
        }
        sessionOnly=true;
      }
      active=next;
      el.close();
      if (previous!==next.id) {
        PH.managerView.open();
        document.getElementById('menu').scrollTop=0;
      } else badge(document.querySelector('#manager-board [data-act=profile]'));
    };
    $('[data-cancel]').onclick=()=>el.close();
    el.addEventListener('close',()=>{
      el.remove(); PH.input.clearSys();
      document.querySelector('#manager-board [data-act=profile]')?.focus({preventScroll:true});
    });
    el.onkeydown=e=>{
      e.stopPropagation();
      if (e.target===input || e.isComposing || !e.key.startsWith('Arrow')) return;
      e.preventDefault(); move(e.key.slice(5));
    };
    document.body.append(el); el.showModal();
    (nav.querySelector('[aria-pressed=true]') || input).focus({preventScroll:true});
  }

  function move(dir) {
    const items=[...dialog.querySelectorAll('input,button')].filter(b=>b.offsetWidth);
    const here=items.indexOf(document.activeElement);
    const step=dir==='Right'?1:dir==='Left'?-1:dir==='Up'?-1:1;
    const current=items[here], series=dialog.querySelector('[data-series][aria-pressed=true]');
    const first=items.find(b=>b.hasAttribute('data-avatar'));
    if (dir==='Up'||dir==='Down') {
      if (current?.hasAttribute('data-series')) {
        (dir==='Down'?first:dialog.querySelector('input')).focus(); return;
      }
      if (current?.hasAttribute('data-avatar')) {
        const across=items[here+step*4];
        const edge=dir==='Up'?series:dialog.querySelector('[type=submit]');
        (across?.hasAttribute('data-avatar')?across:edge).focus(); return;
      }
      if (current?.matches('input') && dir==='Down') { first.focus(); return; }
    }
    items[(here+step+items.length)%items.length].focus();
  }
  function changeSeries(step) {
    const tabs=[...dialog.querySelectorAll('[data-series]')];
    const i=tabs.findIndex(b=>b.getAttribute('aria-pressed')==='true');
    const tab=tabs[(i+step+tabs.length)%tabs.length];
    tab.click(); tab.focus();
  }
  function pad() {
    const I=PH.input;
    I.pollPads();
    if (I.sysPressed('PadB') || I.sysPressed('PadBack')) dialog.close();
    else if (I.sysPressed('PadLB')) changeSeries(-1);
    else if (I.sysPressed('PadRB')) changeSeries(1);
    else if (I.sysPressed('PadA')) document.activeElement?.click();
    else if (I.sysPressed('PadStart')) dialog.querySelector('form').requestSubmit();
    else for (const dir of ['Up','Down','Left','Right']) if (I.sysPressed('Pad'+dir)) { move(dir); break; }
    I.clearSys();
  }
  PH.managerProfile={current,firstVisit,bind,badge,show,pad,get open(){return !!dialog?.open;}};
})();
