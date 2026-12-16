// 1V1 双方分别点开麦后建立独立语音通道。房间只传递协商消息，不记录或转发音频。
(function () {
  const PH = window.PH, rooms = PH.rooms, room = rooms.room;
  const button = document.getElementById('btn-mic'), play = document.getElementById('btn-listen'), speaker = document.getElementById('voice-remote');
  let active = false, notify, local = '', remote = '', stream, pc, alarm, generation = 0;
  let candidates = [], blocked = false, talking = false;
  const send = data => rooms.voice({ ...data, from:local, to:remote });
  const connected = () => pc?.connectionState === 'connected' || ['connected','completed'].includes(pc?.iceConnectionState);
  function draw() {
    button.classList.toggle('hidden', !active);
    button.setAttribute('aria-pressed', String(!!stream));
    button.classList.toggle('invited', !!remote && !local);
    play.classList.toggle('hidden', !blocked);
    button.textContent = stream ? '关麦' : local ? '取消' : '开麦';
    const label = stream ? (connected() ? '语音已连接，点击关麦' : '等待连接，点击关麦')
      : local ? '取消开麦' : remote ? '对方邀请你开麦' : '开麦与对手通话';
    button.title = label;
    button.setAttribute('aria-label',label);
  }
  function disconnect() {
    clearTimeout(alarm);
    const old = pc; pc = null; talking = false;
    old?.close();
    candidates = [];
    blocked = false;
    speaker.pause(); speaker.srcObject = null;
  }
  function stop(tell = true) {
    generation++;
    if (tell && stream) {
      send({kind:'off'});
      remote = '';
    }
    local = '';
    if (stream) for (const t of stream.getTracks()) t.stop();
    stream = null;
    disconnect(); draw();
  }
  function end() {
    active = false; remote = '';
    stop(false);
  }
  function fail(message) {
    stop();
    notify(message);
  }
  async function listen(link) {
    try {
      await speaker.play();
      if (pc === link) { blocked = false; draw(); }
    } catch {
      if (pc !== link) return;
      blocked = true; draw(); notify('请点「听音」播放对方语音');
    }
  }
  function watch(link) {
    if (pc !== link) return;
    if (connected()) {
      if (!talking && !blocked) notify('语音已连接',2500);
      talking = true; clearTimeout(alarm); draw();
    } else if (link.connectionState === 'failed' || link.iceConnectionState === 'failed') {
      fail('语音未连通，已关麦。比赛可继续。');
    } else if (link.connectionState === 'disconnected') {
      clearTimeout(alarm);
      alarm = setTimeout(() => { if (pc === link && !connected()) fail('语音中断，已关麦'); }, 7000);
    }
  }
  async function describe(link, offer) {
    const desc = await (offer ? link.createOffer() : link.createAnswer());
    if (pc !== link) return;
    await link.setLocalDescription(desc);
    if (pc === link) send({kind:desc.type, sdp:desc.sdp});
  }
  async function connect() {
    if (!remote || !stream || pc) return;
    let link;
    try {
      link = pc = new RTCPeerConnection({iceServers:rooms.iceServers()});
      notify('正在连接语音…');
      link.ontrack = e => {
        if (pc !== link || e.track.kind !== 'audio') return;
        speaker.srcObject = new MediaStream([e.track]);
        listen(link);
      };
      link.onicecandidate = e => { if (pc === link && e.candidate) send({kind:'ice', candidate:e.candidate.toJSON()}); };
      link.onconnectionstatechange = link.oniceconnectionstatechange = () => watch(link);
      link.addTrack(stream.getAudioTracks()[0],stream);
      alarm = setTimeout(() => { if (pc === link && !connected()) fail('语音连接超时，已关麦'); }, 18000);
      if (room.role === 'host') await describe(link,true);
    } catch { if (!link || pc === link) fail('语音连接失败，已关麦'); }
  }
  async function receive(msg) {
    if (!active || !room.active || !/^[a-f0-9]{16}$/.test(msg.from)) return;
    if (msg.kind === 'ready') {
      if (remote === msg.from) return;
      disconnect();
      remote = msg.from;
      if (!local) notify('对方邀请你语音，点「开麦」加入');
      draw(); await connect(); return;
    }
    if (msg.from !== remote) return;
    if (msg.kind === 'off') {
      remote = '';
      if (local) fail('对方已关麦，语音已结束');
      else { draw(); notify('对方已取消语音'); }
      return;
    }
    const link = pc;
    if (!link || msg.to !== local) return;
    try {
      if (msg.kind === 'ice' && typeof msg.candidate?.candidate === 'string') {
        if (link.remoteDescription) await link.addIceCandidate(msg.candidate);
        else if (candidates.length < 64) candidates.push(msg.candidate);
      } else if (msg.kind === (room.role === 'host' ? 'answer' : 'offer') && typeof msg.sdp === 'string' && msg.sdp.length < 32768) {
        await link.setRemoteDescription({type:msg.kind,sdp:msg.sdp});
        if (pc !== link) return;
        for (const item of candidates.splice(0)) await link.addIceCandidate(item);
        if (pc === link && msg.kind === 'offer') await describe(link,false);
      }
    } catch { if (pc === link) fail('语音协商失败，已关麦'); }
  }
  play.onclick = () => { if (blocked && pc) listen(pc); };
  button.onclick = async () => {
    if (!active || !room.active) return;
    if (local) { stop(); notify('已关麦'); return; }
    if (!isSecureContext) { notify('当前地址无法开麦，请使用 HTTPS 或电脑本机 localhost'); return; }
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) { notify('当前浏览器不支持语音，请用系统浏览器打开'); return; }
    const ticket = ++generation;
    local = Array.from(crypto.getRandomValues(new Uint8Array(8)), n => n.toString(16).padStart(2,'0')).join('');
    draw();
    try {
      const audio = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
      if (ticket !== generation) { audio.getTracks().forEach(t=>t.stop()); return; }
      stream = audio;
      audio.getAudioTracks()[0].onended = () => { if (stream === audio) fail('麦克风已断开'); };
      send({kind:'ready'}); draw();
      if (!remote) {
        notify('已开麦，等待对方加入。45 秒无人加入将自动关麦。');
        alarm = setTimeout(() => { if (stream === audio && !remote) fail('对方未加入，已关麦'); },45000);
      }
      await connect();
    } catch (e) {
      if (ticket === generation) fail(e.name === 'NotAllowedError' ? '未获得麦克风权限，已关麦' : '麦克风不可用，已关麦');
    }
  };
  function background() { if (local) stop(); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) background(); });
  window.addEventListener('pagehide',background);
  PH.voice = { start(toast) { end(); active = true; notify = toast; draw(); }, receive, end };
})();
