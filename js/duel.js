// 手机首页与电脑在线大厅共用选人、匹配和私人房间。
(function () {
  const PH = window.PH, $ = id => document.getElementById(id);
  const menu = $('menu'), arch = PH.game.ARCH;
  const quickTarget = 21;
  const isLocal = mode => mode === 'cpu' || mode === 'king';
  const titles = { cpu: '人机对战', king: '斗牛之王', quick: '在线匹配', host: '创建房间', join: '加入房间' };
  let ctx, view, kind = 'cpu', invite = '', opponent = 'random', ready = false, paired = false;
  let timer, deadline, error = '';

  function go(next) {
    view = menu.dataset.view = next;
    menu.dataset.format = 'duel';
    menu.dataset.duel = kind;
    menu.scrollTop = 0;
    $('qvol').classList.add('hidden');
    $('btn-qvol').setAttribute('aria-expanded', 'false');
    menu.querySelectorAll('.pf,.pf2').forEach(el => el.classList.remove('pf', 'pf2'));
    menu.focus({ preventScroll: true });
    ctx.redraw();
    refresh();
  }
  function choose(mode, code = '') {
    PH.frontend = PH.duel;
    $('duel-styles').media = 'all';
    ctx.opts.format = mode === 'king' ? 'king' : 'duel';
    ctx.targetSelf();
    kind = mode;
    invite = code;
    ctx.opts.opponent = isLocal(mode) ? 'cpu' : 'online';
    if (!isLocal(mode)) {
      opponent = ctx.opts.arch1;
      ctx.opts.arch1 = 'random';
      ctx.rooms.prepareIce();
    }
    $('front-select-title').textContent = titles[mode];
    go('select');
  }
  function stop() {
    clearInterval(timer);
    clearTimeout(deadline);
    ctx.rooms.close();
    ctx.status('');
    ready = paired = false;
    error = '';
    if (!isLocal(kind)) ctx.opts.arch1 = opponent;
    if (kind === 'king') ctx.opts.format = 'duel';
    ctx.opts.opponent = 'cpu';
    kind = 'cpu';
  }
  function exit(lobby) {
    if (PH.mobile) { go('home'); return; }
    view = null;
    delete menu.dataset.duel;
    $('duel-styles').media = 'not all';
    $('duel-note').textContent = '';
    $('ma-targets').children[1].disabled = false;
    PH.frontend = PH.desktop;
    if (lobby) PH.desktop.lobby();
    else PH.desktop.reset();
  }
  function reset() { stop(); exit(false); }
  function back() {
    if (view === 'home') return false;
    const prev = view, mode = kind;
    stop();
    if (prev === 'wait') choose(mode, invite);
    else if (PH.mobile && prev === 'select' && ['host','join'].includes(mode)) go('friends');
    else exit(true);
    return true;
  }
  const canStart = () => (view === 'select' && isLocal(kind)) ||
    (view === 'wait' && ready && ctx.room.role === 'host' && ctx.room.links.has(1));
  function refresh() {
    if (view === 'select') {
      // 主菜单根据闯关进度设置「开始闯关」或「继续闯关」。
      if (kind !== 'king') $('btn-start').textContent = kind === 'quick' ? '开始匹配' : kind === 'cpu' ? '开始比赛' : titles[kind];
      $('btn-start').disabled = false;
      $('pick1').disabled = kind !== 'cpu';
      $('ma-targets').children[1].disabled = kind !== 'cpu';
      $('duel-note').textContent = kind === 'quick' ? quickTarget + ' 分制 · 匹配成功后自动开赛' :
        kind === 'king' ? '五关挑战 · 每关 ' + ctx.kingTarget() + ' 分' :
        kind === 'host' ? ctx.opts.target + ' 分制 · 建房后分享房间码' : kind === 'join' ? '房间 ' + invite : '';
      return;
    }
    if (view !== 'wait') return;
    const r = ctx.room, host = r.role === 'host', quick = kind === 'quick';
    const sharing = !error && !quick && host && !!r.code && !r.links.size;
    $('duel-invite').hidden = !sharing;
    $('duel-code').textContent = sharing ? r.code : '';
    $('duel-play').hidden = quick || !canStart();
    $('duel-retry').hidden = !error;
    $('duel-elapsed').hidden = !quick || !!error;
    $('duel-cancel').textContent = error ? '返回选人' : quick ? '取消匹配' : '离开房间';
    $('duel-heading').textContent = error ? '连接中断' : quick ? (paired ? '已匹配对手' : '正在匹配') :
      sharing ? '等待好友加入' : !r.code ? titles[kind] : host ? '好友已加入' : '已加入房间';
    $('duel-state').textContent = error || (quick ? (paired ? '正在同步球员…' : '正在寻找另一名在线玩家') :
      sharing ? '把房间码或邀请链接发给好友' : !r.code ? '正在连接…' :
      host ? (ready ? arch[ctx.opts.arch1].name + ' 已准备' : '正在同步球员…') : '等待房主开始比赛');
  }
  function failed(reason) {
    if (view !== 'wait') return;
    clearInterval(timer);
    clearTimeout(deadline);
    ctx.rooms.close();
    ready = false;
    error = reason;
    refresh();
  }
  function matched(code) {
    paired = true;
    // The second player switches from their temporary queue socket to the first player's room.
    deadline = setTimeout(() => failed('对手未能连接，请重新匹配。'), 15000);
    if (code) ctx.action(code);
    refresh();
  }
  function connect() {
    error = '';
    paired = ready = false;
    $('duel-link').hidden = true;
    $('duel-copy').textContent = '复制邀请链接';
    $('duel-player').textContent = arch[ctx.opts.arch0].name;
    ctx.face($('duel-face'), arch[ctx.opts.arch0], PH.game.TEAMS[0]);
    go('wait');
    if (kind === 'quick') {
      const start = Date.now();
      const tick = () => {
        const sec = Math.floor((Date.now() - start) / 1000);
        $('duel-elapsed').textContent = [Math.floor(sec / 60), sec % 60].map(n => String(n).padStart(2,'0')).join(':');
      };
      tick();
      timer = setInterval(tick, 1000);
    }
    ctx.action(invite, kind === 'quick' ? matched : null);
  }
  function message(msg, slot) {
    if (ctx.room.role !== 'host' || slot !== 1 || !ctx.room.links.has(slot) || !Object.hasOwn(arch, msg.arch)) return;
    ctx.opts.arch1 = msg.arch;
    ready = true;
    refresh();
    if (kind === 'quick' && paired) ctx.start();
  }
  function changed(left) {
    if (left != null) {
      ready = false;
      if (kind === 'quick') { failed('对手已离开，请重新匹配。'); return; }
    }
    refresh();
  }
  async function copyLink() {
    const link = new URL(location.pathname, location.origin);
    link.searchParams.set('room', ctx.room.code);
    const field = $('duel-link');
    field.value = link.href;
    try {
      await navigator.clipboard.writeText(link.href);
      $('duel-copy').textContent = '邀请链接已复制';
    } catch {
      // A plain HTTP Wi-Fi preview may not have the clipboard API.
      field.hidden = false;
      field.focus(); field.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch {}
      field.hidden = copied;
      $('duel-copy').textContent = copied ? '邀请链接已复制' : '长按下方链接复制';
    }
  }
  function openInvite(code) {
    const clean = code.trim().toUpperCase();
    if (ctx.rooms.valid(clean)) { choose('join', clean); return; }
    go('friends');
    $('duel-invalid').textContent = '请输入正确的 5 位房间码';
    $('front-direct-code').focus();
  }
  function mountMobile() {
    document.querySelectorAll('#help-tabs [data-h="t5"], #help-tabs [data-h="t5a"], #help-tabs [data-h="k2"]').forEach(el => el.remove());
    const rules = $('set-rules');
    rules.querySelector('.set-sec').textContent = '半场规则 · 1V1';
    rules.querySelectorAll('#row-kreveal ~ div').forEach(el => el.remove());
    menu.querySelector('.menu-actions').prepend($('lobbyK'));
    menu.tabIndex = -1;
    menu.insertAdjacentHTML('afterbegin', `
      <section class="front-home" data-view-panel="home">
        <canvas id="home-live" data-cs-live data-cs-court="sunset" data-cs-home="curry" data-cs-away="lebron" aria-hidden="true"></canvas>
        <div class="arc-shade"></div>
        <div class="arc-main">
          <h1>PIXEL<span>HOOPS</span></h1>
          <nav aria-label="1V1 半场斗牛">
            <button id="front-online" data-testid="home-online" data-icon="online"><b>在线匹配</b></button>
            <button id="front-solo" data-testid="home-solo" data-icon="local"><b>人机对战</b></button>
            <button id="front-king" data-testid="home-king" data-icon="king"><b>斗牛之王</b></button>
            <button id="front-friends" data-testid="home-friends" data-icon="friends"><b>好友房间</b></button>
          </nav>
        </div>
        <div class="arc-tools"><strong>1V1 像素斗牛</strong><button data-tool="help">操作说明</button><button data-tool="set">设置</button></div>
        <div class="arc-bottom"><span>↑ ↓ 选择　　回车 确认</span>
          <button id="home-place">落日天台</button><button id="home-lens">近景</button><button id="home-motion">暂停背景</button>
        </div>
      </section>
      <section class="duel-box" data-view-panel="friends">
        <small>PIXEL HOOPS　/　1V1</small><h2>好友房间</h2>
        <button id="front-create-open" class="primary">创建房间</button>
        <form id="duel-join">
          <label for="front-direct-code">已有房间码</label>
          <div><input id="front-direct-code" maxlength="5" placeholder="5 位房间码" autocomplete="off" autocapitalize="characters" spellcheck="false">
          <button id="front-direct-join" type="submit">加入房间</button></div>
          <p id="duel-invalid" role="alert"></p>
        </form>
        <button class="duel-back">← 返回主页</button>
      </section>`);
    menu.querySelector('.menu-panel').insertAdjacentHTML('afterbegin', `
      <header class="front-select-head"><button id="front-back">← 返回</button><div><h2 id="front-select-title"></h2></div></header>`);
    $('front-back').onclick = back;
    menu.querySelector('.duel-back').onclick = back;
    $('front-online').onclick = () => choose('quick');
    $('front-solo').onclick = () => choose('cpu');
    $('front-king').onclick = () => choose('king');
    $('front-friends').onclick = () => { $('duel-invalid').textContent = ''; go('friends'); };
    $('front-create-open').onclick = () => choose('host');
    $('duel-join').onsubmit = e => { e.preventDefault(); openInvite($('front-direct-code').value); };
    $('front-direct-code').oninput = () => { $('duel-invalid').textContent = ''; };
    menu.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => $('btn-' + b.dataset.tool).click());
    for (const type of ['keydown','keyup']) menu.addEventListener(type, e => {
      if (e.key !== 'Tab' && !e.target.matches('input,select')) return;
      e.stopPropagation();
      if (type === 'keydown' && e.key === 'Escape') e.target.blur();
    });
  }
  function mount(context) {
    ctx = context;
    if (PH.mobile) mountMobile();
    else $('help-tabs').querySelector('[data-h="touch"]').remove();
    menu.querySelector('.front-select-head').insertAdjacentHTML('afterend', '<p id="duel-note"></p>');
    menu.insertAdjacentHTML('beforeend', `
      <section class="duel-box" data-view-panel="wait">
        <small>PIXEL HOOPS　/　1V1</small>
        <div class="duel-player"><canvas width="40" height="40" id="duel-face"></canvas><b id="duel-player"></b></div>
        <h2 id="duel-heading"></h2><strong id="duel-elapsed"></strong>
        <p id="duel-state" role="status"></p>
        <div id="duel-invite" hidden>
          <strong id="duel-code" aria-label="房间码"></strong>
          <button id="duel-copy" class="primary">复制邀请链接</button>
          <input id="duel-link" aria-label="邀请链接" readonly hidden>
        </div>
        <button id="duel-play" class="primary" hidden>开始比赛</button>
        <button id="duel-retry" class="primary" hidden>重试</button>
        <button class="duel-back" id="duel-cancel"></button>
      </section>`);
    $('duel-copy').onclick = copyLink;
    $('duel-play').onclick = ctx.start;
    $('duel-retry').onclick = connect;
    $('duel-cancel').onclick = back;
    window.addEventListener('pagehide', () => { if (view === 'wait' && !ctx.room.active) reset(); });
  }
  PH.duel = {
    quickTarget, choose, mount, refresh, reset, back, openInvite, changed, message, failed, canStart,
    beforeStart() {
      if (view !== 'select' || isLocal(kind)) return false;
      connect();
      return true;
    },
    get quick() { return kind === 'quick'; },
    get accepting() { return view === 'wait' && (kind === 'host' || paired); },
    allowed: side => side === 0 || kind === 'cpu',
    joined() { ctx.rooms.sendLobby({ arch: ctx.opts.arch0 }); refresh(); },
    started() { clearInterval(timer); clearTimeout(deadline); },
  };
  PH.frontend = PH.mobile ? PH.duel : PH.desktop;
})();
