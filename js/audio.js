// PIXEL HOOPS - 音频：程序化音效与芯片音乐
(function () {
  const PH = (window.PH = window.PH || {});
  let ac = null, master = null, musicGain = null, pauseGain = null, sfxGain = null, sfxDuck = null, ballGain = null, clockGain = null, voGain = null, noiseBuf = null;
  // 混音总线：音乐 / 音效 / 语音分别一路，再进总线。默认值是离线渲染测响度后定的（见 qa/mix.js）
  const MIX = { master: 0.8, music: 0.5, sfx: 0.5, vo: 0.5 };
  const MASTER_KEY = 'ph_master_volume';
  try {
    const saved = localStorage.getItem(MASTER_KEY);
    if (saved && +saved >= 0 && +saved <= 1.6) MIX.master = +saved;
  } catch (_) { /* 存储不可用时使用默认值 */ }
  const masterLevel = () => MIX.master * 0.625;
  const BASE = { music: 0.28, sfx: 0.85, vo: 0.52 };
  const BALL_BOOST = 1.2, BALL_MAX = 2.1;
  let musicDuck, speechMusic;
  let musicOn = true, sfxOn = true, timer = null;

  function ensure() {
    if (ac) { if (ac.state === 'suspended' || ac.state === 'interrupted') ac.resume().catch(() => {}); return true; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    try { ac = new AC(); } catch (e) { return false; }
    buildBus(ac.destination);
    if (window.document) { loadSound('kit'); loadSound('dunks'); }
    syncStands();
    return true;
  }
  function buildBus(out) {
    master = ac.createGain();
    // 仅在多个大声事件叠加时平滑限制峰值。低于 0.75 的波形和静音原样通过。
    if (ac.createWaveShaper) {
      const peak = ac.createWaveShaper();
      peak.curve = Float32Array.from({ length: 1025 }, (_, i) => {
        const x = i / 512 - 1, over = Math.abs(x) - 0.75;
        return over <= 0 ? x : Math.sign(x) * (0.75 + 0.20 * Math.tanh(over / 0.20));
      });
      master.connect(peak); peak.connect(out);
    } else master.connect(out);
    // 暂停压低 BGM 用独立的一级增益，不碰混音滑条
    pauseGain = ac.createGain(); pauseGain.connect(master); pauseGain.gain.value = ac === offAc ? 1 : (pauseOn ? PAUSE_LV : 1);
    musicDuck = ac.createGain(); musicDuck.connect(pauseGain);
    // 读秒和台词各自控制音乐衰减，后响的提示不会提前恢复另一条总线。
    speechMusic = ac.createGain(); speechMusic.connect(musicDuck);
    musicGain = ac.createGain(); musicGain.connect(speechMusic);
    // 语音期间降低球声、看台和普通音效。倒计时仍走独立总线。
    sfxDuck = ac.createGain(); sfxDuck.connect(master);
    sfxGain = ac.createGain(); sfxGain.connect(sfxDuck);
    ballGain = ac.createGain(); ballGain.connect(sfxGain);   // 球声单独提响度，仍跟随音效音量和语音避让
    clockGain = ac.createGain(); clockGain.connect(master);   // 跟着音效滑条，但读秒不被解说或场上喊话盖住
    voGain = ac.createGain(); voGain.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    applyMix();
  }
  // 滑条 0~1，0.5 = 默认；按分贝感知映射（0.5 → ×1，1 → ×2 约 +6dB，0 → 静音）
  const curve = (v) => v <= 0 ? 0 : Math.pow(v / 0.5, 1.6);
  let pauseOn = false, offAc = null;
  const PAUSE_LV = 0.3, PAUSE_FADE = 0.3;
  // 暂停时 BGM 平滑降到约 30%，恢复时平滑回来；暂停时停掉正在播的配音
  function setPaused(on) {
    on = !!on; if (on === pauseOn) return; pauseOn = on;
    if (on) voStop();
    syncStands();
    if (!pauseGain || !ac) return;
    const g = pauseGain.gain, t = ac.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(on ? PAUSE_LV : 1, t + PAUSE_FADE);
  }
  function applyMix() {
    if (!master) return;
    master.gain.value = masterLevel();
    musicGain.gain.value = BASE.music * curve(MIX.music);
    sfxGain.gain.value = clockGain.gain.value = BASE.sfx * curve(MIX.sfx);
    // 总音量和音效都拉满时为球声的瞬态保留余量。
    ballGain.gain.value = Math.min(BALL_BOOST, BALL_MAX / (master.gain.value * sfxGain.gain.value));
    voGain.gain.value = BASE.vo * curve(MIX.vo);
  }
  function tone(f, dur, type, vol, t0, f2, dest) {
    const t = t0 || ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol || 0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(dest || sfxGain); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, freq, q, t0, f2, type, dest) {
    const t = t0 || ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = type || 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = q || 1;
    if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(dest || sfxGain); s.start(t); s.stop(t + dur + 0.02);
  }
  function catchSnap(t, vol, dest) { noise(0.075, 0.30 * vol, 2600, 1.2, t, 750, 'bandpass', dest); tone(174, 0.085, 'sine', 0.34 * vol, t, 76, dest); }
  const FOUL_WHISTLE_DUR = 0.46;
  const SFX = {
    pass: () => { // 音库还没就绪时也只用风声，不敲击。
      const t = ac.currentTime, g = ac.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + .054);
      g.connect(ballGain); noise(.23, .28, 1850, .74, t, 540, 'bandpass', g);
    },
    catch: () => { catchSnap(ac.currentTime, 0.82, ballGain); },   // 接稳：比离手多一层低频，不带截传的提示音
    fumble: () => { const t = ac.currentTime; noise(0.043, 0.17, 2080, 1.35, t, 1100, 'bandpass', ballGain); },
    // 球擦出手掌：皮球短拍和下坠尾音，不带篮筐的金属声。
    dunkDrop: () => {
      const t = ac.currentTime;
      noise(0.080, 0.32, 1950, 0.9, t, 660, 'bandpass', ballGain);
      tone(178, 0.11, 'triangle', 0.29, t, 85, ballGain);
      noise(0.105, 0.11, 820, 0.7, t + 0.042, 460, 'bandpass', ballGain);
    },
    dish: () => { const t = ac.currentTime; noise(0.045, 0.23, 1450, 0.85, t, 720); tone(175, 0.055, 'sine', 0.16, t, 102); },   // 掌指将球送出去的一声轻拍
    badge: () => { tone(880, 0.09, 'square', 0.12, 0, 1320); tone(1320, 0.16, 'triangle', 0.16, 0.08, 1760); },
    bump: () => { tone(80, 0.14, 'sine', 0.34, 0, 45); noise(0.07, 0.17, 420, 1); },
    bump2: () => { tone(58, 0.26, 'sine', 0.30, 0, 32); tone(110, 0.12, 'square', 0.06, 0, 50); noise(0.16, 0.19, 300, 0.8); },
    hardBody: () => { const t = ac.currentTime; noise(0.088, 0.24, 1650, 1.05, t, 560); noise(0.12, 0.16, 370, 0.75, t, 230); tone(105, 0.15, 'sine', 0.34, t, 49); },
    hardLand: () => { const t = ac.currentTime; noise(0.055, 0.18, 960, 0.8, t, 370); tone(152, 0.105, 'triangle', 0.09, t, 85); tone(81, 0.15, 'sine', 0.32, t, 44); },
    bigsteal: () => { const t = ac.currentTime; noise(0.14, 0.32, 4200, 1.2, t, 900); tone(620, 0.06, 'square', 0.16, t, 1500); tone(1320, 0.09, 'square', 0.12, t + 0.06); tone(1760, 0.12, 'square', 0.1, t + 0.12); noise(0.9, 0.2, 800, 0.6, t + 0.1); },
    bigblock: () => { const t = ac.currentTime; noise(0.07, 0.23, 2000, 0.9, t); tone(72, 0.32, 'sine', 0.27, t, 34); tone(190, 0.12, 'square', 0.09, t, 70); noise(0.2, 0.125, 380, 0.7, t + 0.02); noise(1.4, 0.125, 1100, 0.45, t + 0.08); },
    oreb: () => { const t = ac.currentTime; tone(150, 0.1, 'sine', 0.45, t, 85); noise(0.05, 0.22, 1600, 2, t); tone(523, 0.06, 'square', 0.1, t + 0.05); tone(784, 0.06, 'square', 0.1, t + 0.1); tone(1047, 0.1, 'square', 0.1, t + 0.15); },
    rebound: () => { const t = ac.currentTime; tone(784, 0.08, 'triangle', 0.18, t); tone(1047, 0.11, 'triangle', 0.2, t + 0.055); tone(1319, 0.16, 'sine', 0.18, t + 0.11); },
    pant: () => { const t = ac.currentTime; noise(0.16, 0.07, 1100, 0.9, t, 500); noise(0.2, 0.06, 900, 0.9, t + 0.24, 450); },
    gasp: () => { const t = ac.currentTime; noise(0.28, 0.16, 1300, 0.8, t, 600); tone(170, 0.2, 'sine', 0.1, t, 120); },
    bounce: () => { tone(150, 0.09, 'sine', 0.23, 0, 60, ballGain); noise(0.03, 0.052, 900, 1, 0, 0, 'bandpass', ballGain); },
    swoosh: () => { const t = ac.currentTime; noise(0.35, 0.22, 900, 0.7, t, 4200); tone(330, 0.08, 'square', 0.08, t + 0.28); tone(660, 0.12, 'square', 0.08, t + 0.36); },
    swish: () => { noise(0.32, 0.3, 5200, 0.8, 0, 1400, 'highpass'); },
    rim: () => { tone(310, 0.18, 'square', 0.14); tone(467, 0.22, 'triangle', 0.18); noise(0.05, 0.12, 2500, 3); },
    board: () => { tone(120, 0.1, 'square', 0.16, 0, 70); },
    dunk: (strength = 1) => {
      const slot = strength === 3 ? 2 : strength === 2 ? 1 : 0;
      const hits = bank.get('dunks');
      if (hits) {
        source(hits, sfxGain, .53).src.start(0, slot + .058, .907);
        return;
      }
      // 音库未就绪时保留短促的接触声和低频主体。
      const f = 85 - 12 * slot;
      tone(f, .38 + .06 * slot, 'sine', .21, 0, f * .9);
      tone(f * 1.85, .22, 'sine', .14, 0, f * 1.74);
      noise(.19, .36, 390, .65);
    },
    buzzer: () => { const t = ac.currentTime; tone(196, 0.7, 'sawtooth', 0.17, t, 0, clockGain); tone(198, 0.7, 'square', 0.092, t, 0, clockGain); },
    whistle: () => { tone(2300, 0.22, 'square', 0.1); tone(2350, 0.22, 'sine', 0.1); },
    foulWhistle: () => {
      const t = ac.currentTime, end = t + FOUL_WHISTLE_DUR, breath = ac.createGain();
      breath.gain.setValueAtTime(0, t);
      breath.gain.linearRampToValueAtTime(1, t + 0.012);
      breath.gain.exponentialRampToValueAtTime(0.33, end - 0.11);
      breath.gain.exponentialRampToValueAtTime(0.001, end);
      breath.connect(sfxGain);
      for (const [type, from, to, volume] of [['sine', 2750, 3100, 0.105], ['triangle', 3120, 3260, 0.024]]) {
        const osc = ac.createOscillator(), layer = ac.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(from, t);
        osc.frequency.exponentialRampToValueAtTime(to, end);
        layer.gain.value = volume;
        osc.connect(layer).connect(breath);
        osc.start(t); osc.stop(end);
      }
      noise(FOUL_WHISTLE_DUR, 0.022, 3050, 4, t, 3400, 'bandpass', breath);
    },
    squeak: () => { tone(1900, 0.07, 'sine', 0.07, 0, 2600); },
    steal: () => { tone(500, 0.06, 'square', 0.16, 0, 900); noise(0.05, 0.15, 3000, 2); },
    poke: () => {
      const t = ac.currentTime, v = PH.game?.K.stlPokeVol ?? 1;
      if (v <= 0) return;
      noise(0.1, 0.45 * v, 2200, 0.8, t, 700);
      tone(600, 0.1, 'square', 0.2 * v, t, 1200);
      tone(1450, 0.16, 'triangle', 0.22 * v, t + 0.04);
      tone(2200, 0.18, 'sine', 0.16 * v, t + 0.1);
    },
    interceptGood: () => { const t = ac.currentTime; catchSnap(t, 1); tone(660, 0.09, 'triangle', 0.23, t + 0.043); tone(1047, 0.125, 'triangle', 0.22, t + 0.105); },
    possLost: () => { const t = ac.currentTime; tone(988, 0.1, 'square', 0.13, t, 740); tone(587, 0.16, 'square', 0.13, t + 0.1, 440); tone(294, 0.22, 'triangle', 0.16, t + 0.2, 220); noise(0.12, 0.1, 700, 1, t + 0.18); },
    interceptBad: () => { const t = ac.currentTime; catchSnap(t, 0.95); tone(330, 0.095, 'triangle', 0.25, t + 0.044, 294); tone(196, 0.132, 'triangle', 0.25, t + 0.106, 146); },
    interceptRecover: () => { catchSnap(ac.currentTime, 0.63); },
    interceptSlow: () => { const t = ac.currentTime + 0.018; noise(0.18, 0.12, 780, 0.85, t, 310); tone(114, 0.19, 'sine', 0.18, t, 56); },
    block: () => { noise(0.12, 0.35, 500, 0.8); tone(110, 0.12, 'square', 0.2, 0, 60); },
    jump: () => { tone(220, 0.08, 'triangle', 0.08, 0, 420); },
    grab: () => { const t = ac.currentTime; tone(240, 0.06, 'triangle', 0.16, t, 160); tone(660, 0.06, 'square', 0.09, t + 0.04); tone(990, 0.08, 'square', 0.08, t + 0.09); },
    ui: () => { tone(880, 0.05, 'square', 0.1); },
    draftCoin: () => { const t = ac.currentTime; tone(1080, 0.12, 'triangle', 0.12, t, 810); tone(1810, 0.16, 'sine', 0.07, t + 0.015, 1525); },
    draftTear: () => { const t = ac.currentTime; noise(0.18, 0.22, 2450, 1.1, t, 930); tone(116, 0.13, 'sine', 0.16, t + 0.027, 67); },
    draftTurn: () => { const t = ac.currentTime; noise(0.065, 0.12, 1650, 1, t, 740); tone(515, 0.089, 'triangle', 0.09, t + 0.022, 710); },
    start: () => { const t = ac.currentTime; [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.12, 'square', 0.12, t + i * 0.08)); },
    green: () => { const t = ac.currentTime; tone(1047, 0.07, 'square', 0.1, t); tone(1568, 0.12, 'square', 0.1, t + 0.06); },
    cheer2: () => { const t = ac.currentTime; noise(1.8, 0.235, 1200, 0.45, t); noise(1.5, 0.14, 2800, 0.6, t + 0.08); noise(0.5, 0.14, 500, 0.6, t); [784, 988, 1175].forEach((f, i) => tone(f, 0.1, 'square', 0.048, t + i * 0.07)); },
    cheerSoft: () => { const t = ac.currentTime; noise(0.65, 0.14, 1350, 0.55, t, 1650); noise(0.45, 0.08, 2500, 0.7, t + 0.06); },
    combo: () => { const t = ac.currentTime; tone(660, 0.05, 'square', 0.08, t); tone(990, 0.07, 'square', 0.08, t + 0.05); },
    // 进场：看台由远及近的欢呼 + 开场气笛 + 跺脚拍手 + 口哨
    crowdIn: () => {
      const t = ac.currentTime;
      const swell = (dur, vol, freq, q, t0, att, f2) => {
        const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
        s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
        if (f2) f.frequency.linearRampToValueAtTime(f2, t0 + att);
        g.gain.setValueAtTime(0.001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + att); g.gain.setValueAtTime(vol, t0 + att + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
        s.connect(f).connect(g).connect(sfxGain); s.start(t0); s.stop(t0 + dur + 0.05);
      };
      swell(4.8, 0.14, 900, 0.4, t, 0.9, 1400); swell(4.4, 0.095, 2400, 0.6, t + 0.15, 1.1, 3000); swell(3.8, 0.075, 380, 0.5, t, 0.7);
      tone(233, 0.9, 'sawtooth', 0.08, t + 0.05, 233); tone(311, 0.9, 'sawtooth', 0.06, t + 0.05, 311);
      [0, 0.42, 0.84, 1.05, 1.26].forEach((d) => { noise(0.09, 0.11, 1900, 1.4, t + 1.3 + d); tone(90, 0.1, 'sine', 0.18, t + 1.3 + d, 55); });
      [1568, 1976, 2349, 1760].forEach((f, i) => tone(f, 0.35, 'sine', 0.03, t + 0.9 + i * 0.55, f * 1.25));
    },
    cheer: () => { noise(1.1, 0.22, 1300, 0.5); noise(0.9, 0.12, 2600, 0.7, ac.currentTime + 0.1); },
    win: () => { const t = ac.currentTime; [523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'square', 0.13, t + i * 0.13)); noise(1.8, 0.2, 1400, 0.5, t); },
    // 进攻表是高而短的电子音，最后 3 秒两下；比赛表是低一些、尾音更长的场馆提示音。
    tick: () => { const t = ac.currentTime; tone(1220, 0.13, 'triangle', 0.30, t, 0, clockGain); tone(2440, 0.067, 'sine', 0.09, t, 0, clockGain); },
    tick2: () => { const t = ac.currentTime; tone(1420, 0.108, 'triangle', 0.32, t, 0, clockGain); tone(1560, 0.12, 'triangle', 0.28, t + 0.092, 0, clockGain); tone(1420, 0.058, 'square', 0.08, t, 0, clockGain); },
    gtick: () => { const t = ac.currentTime; tone(480, 0.24, 'triangle', 0.28, t, 0, clockGain); tone(720, 0.16, 'sine', 0.14, t, 0, clockGain); },
    gtick2: () => { const t = ac.currentTime; tone(480, 0.22, 'triangle', 0.32, t, 0, clockGain); tone(690, 0.21, 'triangle', 0.28, t + 0.15, 0, clockGain); tone(960, 0.11, 'sine', 0.10, t, 0, clockGain); },
    clockHorn: () => { const t = ac.currentTime; tone(392, 0.92, 'square', 0.135, t, 0, clockGain); tone(587, 0.88, 'triangle', 0.135, t + 0.04, 0, clockGain); },
    horn: () => { tone(220, 1.3, 'sawtooth', 0.105); tone(277, 1.3, 'square', 0.043); tone(110, 1.3, 'triangle', 0.12); },
    mpoint: () => { const t = ac.currentTime; noise(1.8, 0.11, 900, 0.5, t, 2400); tone(98, 0.22, 'sine', 0.25, t, 60); tone(98, 0.22, 'sine', 0.25, t + 0.32, 60); tone(131, 0.3, 'sine', 0.23, t + 0.64, 70); },
    lose: () => { const t = ac.currentTime; [392, 349, 311, 262].forEach((f, i) => tone(f, 0.22, 'triangle', 0.16, t + i * 0.2)); },
  };
  let callOn = true;
  // 完整声轨按场景解码。只保留当前曲目，其他场景复用浏览器的 HTTP 缓存。
  const loops = { menu: 'roof', train: 'training', p3: 'corner', p5: 'arena' };
  const slots = ['ui','bounce','pass','catch','squeak','green','swish','rim',null,'interceptGood','interceptBad','badge','gtick','tick2'];
  // 根据 100 / 400 ms 窗口和峰值逐类校准。四个落地采样共用衰减，保留传球提示。
  const kitLevel = { bounce: .40, pass: .96, catch: .77, rim: .90, gtick: 1.42, tick2: 1.68 };
  const bank = new Map(), loading = new Map();
  let stands = null, cheer = null, bounce = 0, pass = 0, lastAward = -Infinity;
  function loadSound(name) {
    if (bank.has(name)) return Promise.resolve(bank.get(name));
    if (loading.has(name)) return loading.get(name);
    const context = ac;
    const task = (async () => {
      const response = await fetch('assets/sound/' + name + '.mp3?v=2');
      if (!response.ok) throw Error(name);
      const data = await context.decodeAudioData(await response.arrayBuffer());
      if (data && (!Object.values(loops).includes(name) || loops[curName] === name)) bank.set(name, data);
      return data;
    })().catch(() => null).finally(() => loading.delete(name));
    loading.set(name, task);
    return task;
  }
  function source(buffer, dest, volume, loop = false) {
    const src = ac.createBufferSource(), level = ac.createGain();
    src.buffer = buffer; src.loop = loop; level.gain.value = volume;
    src.connect(level).connect(dest);
    return { src, level };
  }
  function releaseSound(sound, fade) {
    if (!sound) return;
    ramp(sound.level.gain, 0.0001, fade);
    sound.src.stop(ac.currentTime + fade + .01);
  }
  function syncStands() {
    const court = want === 'p1' || want === 'p3' || want === 'p5';
    if (!ac || !sfxOn || pauseOn || !court) {
      if (stands) releaseSound(stands, .18);
      stands = null;
      if (cheer && (pauseOn || !sfxOn || want === 'menu' || want === 'train')) {
        releaseSound(cheer, .12); cheer = null;
      }
      return;
    }
    const name = want;
    loadSound('roar');
    loadSound('stands').then(buf => {
      if (!buf || want !== name || !sfxOn || pauseOn) return;
      if (!stands) {
        stands = source(buf, sfxGain, 0, true);
        stands.src.start();
      }
      ramp(stands.level.gain, name === 'p5' ? 1.1 : name === 'p3' ? .9 : .52, .5);
    });
  }
  function playCrowd(n) {
    const buffer = bank.get('roar');
    if (!buffer) return false;
    const volume = n === 'cheer2' ? .84 : n === 'cheer' ? .62 : .33;
    const now = ac.currentTime;
    // 同一球只起一次欢呼，连续进球时交叉淡化，避免人声越叠越响。
    if (cheer && now - cheer.start < 1.25) {
      if (volume > cheer.level.gain.value) ramp(cheer.level.gain, volume, .12);
      return true;
    }
    releaseSound(cheer, .35);
    const hit = cheer = source(buffer, sfxGain, volume);
    hit.start = now;
    hit.src.onended = () => { if (cheer === hit) cheer = null; };
    hit.src.start(now + .09);
    return true;
  }
  function playKit(n) {
    const kit = bank.get('kit');
    let slot = slots.indexOf(n);
    if (!kit || slot < 0) return false;
    if (n === 'bounce') slot = [1,14,15,16][bounce++ % 4];
    if (n === 'pass' && pass++ % 2) slot = 17;
    const ball = n === 'bounce' || n === 'catch' || n === 'pass';
    const clock = n === 'tick2' || n === 'gtick';
    // 每格一秒，首部留 60 ms 编码余量。读秒直达专用总线。
    const { src } = source(kit, clock ? clockGain : ball ? ballGain : sfxGain,
      kitLevel[n] ?? 1.34);
    src.start(0, slot + .058, .907);
    return true;
  }
  function play(n, strength) {
    if (!sfxOn || !ensure() || !SFX[n]) return;
    if (n === 'badge' || n === 'combo') {
      if (ac.currentTime - lastAward < .15) return;
      lastAward = ac.currentTime;
    }
    if (n === 'tick2' || n === 'gtick2') lowerMusic(.67, .68);
    if ((n === 'cheerSoft' || n === 'cheer' || n === 'cheer2') && playCrowd(n)) return;
    if (!playKit(n)) SFX[n](strength);
  }
  function lowerMusic(gain, hold) {
    const p = musicDuck?.gain;
    if (!p?.cancelScheduledValues) return;
    const t = ac.currentTime;
    p.cancelScheduledValues(t); p.setValueAtTime(p.value, t);
    p.linearRampToValueAtTime(gain, t + .055);
    p.setValueAtTime(gain, t + Math.max(.06, hold));
    p.linearRampToValueAtTime(1, t + hold + .32);
  }


  // ---------- 分场景音乐：保留芯片配乐，同时为网络失败提供本地合成回退 ----------
  // 每套曲子 = 速度 + 调式 + 和弦进行 + 音色 + 鼓组；按「段落表」轮换 A/B/C 变奏；切场景时交叉淡入淡出
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  // 一个音：起音 a 秒线性上升，之后 d 秒指数衰减
  function vox(m, t, d, type, vol, dest, a, det) {
    const o = ac.createOscillator(), g = ac.createGain(); a = a || 0.005;
    o.type = type; o.frequency.setValueAtTime(mtof(m), t); if (det) o.detune.setValueAtTime(det, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    o.connect(g).connect(dest); o.start(t); o.stop(t + a + d + 0.05);
  }
  const kick = (t, v, d, lo) => tone(lo ? 110 : 150, lo ? 0.26 : 0.17, 'sine', v, t, lo ? 38 : 44, d);
  const snare = (t, v, d, f) => { noise(0.13, v, f || 1800, 0.8, t, 0, 'bandpass', d); tone(190, 0.07, 'triangle', v * 0.5, t, 140, d); };
  const hat = (t, v, d, open) => noise(open ? 0.14 : 0.03, v, 8200, 1, t, 0, 'highpass', d);
  const clap = (t, v, d) => { for (let k = 0; k < 3; k++) noise(0.02, v * 0.7, 1300, 1.2, t + k * 0.011, 0, 'bandpass', d); noise(0.14, v * 0.8, 1300, 1, t + 0.033, 0, 'bandpass', d); };
  const tom = (t, v, d, f) => tone(f, 0.22, 'sine', v, t, f * 0.55, d);
  const crash = (t, v, d) => noise(1.4, v, 6000, 0.4, t, 3000, 'highpass', d);
  // 和弦（MIDI 音）
  const C = {
    Gm7: [55, 58, 62, 65], C9: [48, 52, 58, 62], Fmaj7: [53, 57, 60, 64], Dm7: [50, 53, 57, 60], Bbmaj7: [46, 50, 53, 57], Am7: [45, 48, 52, 55], C7s: [48, 53, 55, 58], FA: [45, 53, 57, 60],
    Dm9: [50, 53, 57, 60, 64], G6: [43, 50, 52, 55, 59], Bbm7: [46, 50, 53, 57, 62], C6: [48, 52, 55, 57, 62], Am9: [45, 52, 55, 59, 60], Dd: [38, 45, 50, 57],
    Am: [45, 48, 52], F: [41, 45, 48], Cj: [48, 52, 55], G: [43, 47, 50], Em: [40, 43, 47], Dm: [50, 53, 57], E: [40, 44, 47],
    eEm: [40, 43, 47], eC: [36, 40, 43], eG: [43, 47, 50], eD: [38, 42, 45], eB: [35, 39, 42]
  };
  const root = (c, lo) => lo + (((c[0] - lo) % 12) + 12) % 12;
  const pick = (a, k) => a[((k % a.length) + a.length) % a.length];
  // 段落内第 sb 小节用哪个和弦
  const TRK = {
    // 主菜单 / 选人：F 大调 lo-fi，80 BPM，三连感摇摆，低通闷一点，带黑胶底噪
    menu: {
      bpm: 80, swing: 0.3, lp: 1900, vol: 0.85, fade: 2.2, form: ['A', 'A', 'B', 'A', 'C', 'B'],
      sec: { A: [C.Gm7, C.C9, C.Fmaj7, C.Dm7], B: [C.Bbmaj7, C.Am7, C.Gm7, C.C7s], C: [C.Dm7, C.Bbmaj7, C.FA, C.Gm7] },
      play(I, t, x) {
        const o = I.in, c = x.c, i = x.i, drums = x.sec !== 'C';
        if (i === 0 || i === 6 || (x.sec === 'C' && i === 10)) c.forEach((m, k) => { vox(m + 12, t + k * 0.012, x.spb * (i === 0 ? 7 : 4), 'sine', 0.06, o, 0.012, 0); vox(m + 12, t + k * 0.012, x.spb * 3, 'triangle', 0.022, o, 0.01, 7); });
        if (i === 0 || i === 7 || i === 10) vox(root(c, 33), t, x.spb * (i === 0 ? 5 : 2.5), 'sine', drums ? 0.32 : 0.2, o, 0.01);
        if (drums) {
          if (i === 0 || i === 7 || (i === 10 && x.sb % 2)) kick(t, 0.42, o, true);
          if (i === 4 || i === 12) snare(t, 0.16, o, 1500);
          if (i % 2 === 0) hat(t, i % 4 === 2 ? 0.05 : 0.03, o);
        }
        if (x.sec === 'B' && [2, 5, 8, 11, 14].includes(i) && ((x.s * 7 + x.sb) % 3)) vox(pick([65, 67, 69, 72, 74, 72, 69], x.s >> 1) + 12, t, x.spb * 2.5, 'triangle', 0.05, o, 0.01);
        if (Math.random() < 0.18) noise(0.008, 0.05 + Math.random() * 0.05, 3000 + Math.random() * 4000, 2, t + Math.random() * x.spb, 0, 'bandpass', o);
      },
      init(I) { I.bed.push(bed(I.out, 0.012, 5000, 0.4, 'highpass', 0)); }
    },
    // 操作说明 / 调参台：D 多利亚氛围，60 BPM，无鼓，慢起音铺底 + 零星钟声
    calm: {
      bpm: 60, lp: 2600, vol: 0.9, fade: 2.0, form: ['A', 'B', 'A', 'C'],
      sec: { A: [C.Dm9, C.G6, C.Dm9, C.G6], B: [C.Bbm7, C.C6, C.Dm9, C.Am9], C: [C.Dd, C.Dd, C.G6, C.Dd] },
      play(I, t, x) {
        const o = I.in, c = x.c, i = x.i;
        if (i === 0) c.forEach((m, k) => { vox(m, t, x.spb * 18, 'sine', 0.05, o, 1.6, -5); vox(m, t, x.spb * 18, 'sine', 0.04, o, 1.9, 6); });
        if (i === 0 && x.sb % 2 === 0) vox(root(c, 36), t, x.spb * 30, 'sine', 0.12, o, 2.5);
        if ((i === 4 || i === 10) && ((x.s * 13 + x.sb * 5) % 7) < (x.sec === 'C' ? 4 : 2)) { const m = pick([74, 76, 77, 79, 81, 83, 86], (x.s * 5 + x.sb * 3) >> 1); vox(m, t, 2.6, 'sine', 0.035, o, 0.005); vox(m + 12, t, 1.2, 'sine', 0.01, o, 0.005); }
      }
    },
    // 1V1：A 小调 chiptune + hip-hop 鼓点，96 BPM，轻摇摆；关键时刻提速 8% 并加 16 分音符琶音和开镲
    p1: {
      bpm: 96, swing: 0.16, vol: 1.25, fade: 1.4, hotBpm: 0.08, form: ['A', 'A', 'B', 'B', 'A', 'C', 'B'],
      sec: { A: [C.Am, C.F, C.Cj, C.G], B: [C.F, C.G, C.Em, C.Am], C: [C.Dm, C.Em, C.F, C.E] },
      play(I, t, x) {
        const o = I.in, c = x.c, i = x.i, r = root(c, 36);
        if (i === 0 || i === 7 || i === 10 || (x.sb === 3 && i === 14)) kick(t, 0.6, o);
        if (i === 4 || i === 12) snare(t, 0.32, o);
        if (x.sec !== 'C' || i % 4 === 0) hat(t, i % 4 === 2 ? 0.09 : 0.05, o, i === 14 && x.sb % 2 === 1);
        if ([0, 3, 6, 10, 14].includes(i)) vox(r + (i === 6 || i === 14 ? 12 : 0), t, x.spb * 1.5, 'triangle', 0.42, o, 0.004);
        if (x.sec !== 'C' && (i === 2 || i === 9)) c.forEach((m) => vox(m + 24, t, x.spb * 0.8, 'square', 0.028, o, 0.003));
        if (x.sec === 'B') { const H = [76, 0, 72, 0, 74, 76, 0, 79, 0, 76, 0, 74, 72, 0, 69, 0]; const m = H[i] && H[i] + (x.sb === 2 ? -3 : 0); if (m) vox(m, t, x.spb * 1.1, 'square', 0.05, o, 0.003); }
        if (x.sec === 'C') vox(c[(i >> 1) % c.length] + 24 + (i % 2 ? 12 : 0), t, x.spb * 0.9, 'triangle', 0.08, o, 0.003);
        if (I.hot > 0.02) { const L = I.lay; vox(c[i % c.length] + 36 + (i >= 8 ? 12 : 0), t, x.spb * 0.6, 'square', 0.03, L, 0.002); if (i % 4 === 2) hat(t, 0.08, L, true); if (i % 4 === 0) kick(t, 0.3, L); }
      }
    },
    // 5V5：E 小调竞技场电子，128 BPM，四拍底鼓 + 拍手 + 锯齿贝斯 + 观众声床；B 段带观众「防守」拍手；C 段通鼓过门
    p5: {
      bpm: 128, vol: 1.3, fade: 1.4, hotBpm: 0.06, form: ['A', 'B', 'A', 'B', 'C', 'B'],
      sec: { A: [C.eEm, C.eC, C.eG, C.eD], B: [C.eEm, C.eC, C.eD, C.eB], C: [C.eC, C.eD, C.eEm, C.eEm] },
      play(I, t, x) {
        const o = I.in, c = x.c, i = x.i, brk = x.sec === 'C' && x.sb < 2;
        if (!brk && i % 4 === 0) kick(t, 0.62, o);
        if (!brk && (i === 4 || i === 12)) clap(t, 0.3, o);
        if (i % 4 === 2) hat(t, 0.08, o, true); else if (!brk) hat(t, 0.04, o);
        if (x.sec === 'C' && x.sb === 1 && i >= 8) tom(t, 0.4, o, [196, 196, 165, 165, 131, 131, 110, 98][i - 8]);
        if (!brk && i % 2 === 0) vox(root(c, 28) + (i % 4 === 2 ? 12 : 0), t, x.spb * 1.4, 'sawtooth', 0.11, o, 0.003);
        vox(c[(i * 2) % c.length] + 24 + (i % 4 === 3 ? 12 : 0), t, x.spb * 0.7, 'square', brk ? 0.05 : 0.032, o, 0.002);
        if (x.sec === 'B' && (i === 0 || i === 3 || i === 6)) c.forEach((m) => vox(m + 12, t, x.spb * 1.6, 'sawtooth', 0.026, o, 0.004));
        if (x.sec === 'B' && x.sb % 2 === 1 && (i === 8 || i === 12)) clap(t, 0.16, I.out);
        if (x.sec === 'B' && x.sb % 2 === 1 && i === 0) noise(0.9, 0.05, 900, 0.5, t, 1300, 'bandpass', I.out);
        if (I.hot > 0.02) { const L = I.lay; vox(c[i % c.length] + 36, t, x.spb * 0.5, 'square', 0.045, L, 0.002); if (i % 4 === 2) kick(t, 0.28, L); if (i % 2 === 1) hat(t, 0.05, L); if (x.sb === 3 && i >= 8) snare(t, 0.1 + (i - 8) * 0.02, L); if (i === 0 && x.sb === 0) noise(2.2, 0.09, 800, 0.5, t, 1500, 'bandpass', I.out); if (i === 0) vox(c[0] + 48, t, x.spb * 14, 'sine', 0.015, L, x.spb * 8); }
      },
      init(I) { I.bed.push(bed(I.out, 0.05, 750, 0.6, 'bandpass', 0.13)); I.bed.push(bed(I.lay, 0.09, 1100, 0.7, 'bandpass', 0.31)); }
    },
    // 结算：胜利 C 大调号角 140 BPM（约 3 秒）；失败 A 小调下行 70 BPM（约 4 秒）
    win: {
      bpm: 140, vol: 1.25, fade: 0.05, once: 32,
      play(I, t, x) {
        const o = I.in, s = x.s, M = { 0: 67, 2: 72, 4: 76, 6: 79, 8: 84, 12: 81, 14: 83, 16: 84 };
        if (M[s]) { vox(M[s], t, s >= 16 ? 1.8 : x.spb * 1.8, 'square', 0.07, o, 0.003); vox(M[s] - 12, t, s >= 16 ? 1.8 : x.spb * 1.8, 'triangle', 0.1, o, 0.003); }
        if (s === 8 || s === 16) { kick(t, 0.6, o); crash(t, 0.12, o); }
        if (s === 12) [53, 57, 60].forEach((m) => vox(m, t, x.spb * 3, 'square', 0.03, o, 0.005));
        if (s === 14) [55, 59, 62].forEach((m) => vox(m, t, x.spb * 2, 'square', 0.03, o, 0.005));
        if (s === 16) [48, 52, 55, 60].forEach((m) => vox(m, t, 2.2, 'triangle', 0.09, o, 0.01));
        if (s < 8 && s % 2 === 0) snare(t, 0.06 + s * 0.02, o);
      }
    },
    lose: {
      bpm: 70, lp: 2200, vol: 0.9, fade: 0.05, once: 24,
      play(I, t, x) {
        const o = I.in, s = x.s, M = { 0: 64, 4: 62, 8: 60, 12: 59 };
        if (M[s] != null) { vox(M[s], t, x.spb * 3.6, 'triangle', 0.14, o, 0.01); vox(M[s] - 24, t, x.spb * 3.6, 'sine', 0.2, o, 0.01); }
        if (s === 16) { [45, 52, 57, 60, 64].forEach((m, k) => vox(m, t + k * 0.04, 3, 'sine', 0.06, o, 0.05)); vox(33, t, 3.2, 'sine', 0.25, o, 0.02); }
        if (s === 0 || s === 8) kick(t, 0.25, o, true);
      }
    }
  };
  TRK.p3 = TRK.p1; TRK.train = TRK.calm;
  // 连续噪声床（黑胶底噪 / 观众声），可选慢 LFO 起伏
  function bed(dest, vol, f, q, type, lfo) {
    const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
    s.buffer = noiseBuf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = vol;
    s.connect(fl).connect(g).connect(dest); s.start(t); const r = [s];
    if (lfo) { const o = ac.createOscillator(), lg = ac.createGain(); o.frequency.value = lfo; lg.gain.value = vol * 0.45; o.connect(lg).connect(g.gain); o.start(t); r.push(o); }
    return r;
  }
  let insts = [], want = null, curName = null, hotWant = 0;
  function mkInst(name) {
    const D = TRK[name], out = ac.createGain(); out.gain.value = 0.0001; out.connect(musicGain);
    const synth = ac.createGain(); synth.connect(out);
    let inp = synth; if (D.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = D.lp; f.Q.value = 0.5; f.connect(synth); inp = f; }
    const tg = ac.createGain(); tg.gain.value = D.vol || 1; tg.connect(inp);
    const lay = ac.createGain(); lay.gain.value = 0; lay.connect(tg);
    const I = { name, D, out, synth, in: tg, lay, step: 0, nextT: ac.currentTime + 0.08, end: Infinity, hot: 0, hotTgt: 0, bed: [] };
    if (D.init) D.init(I);
    return I;
  }
  function ramp(p, v, dur) { const t = ac.currentTime; p.cancelScheduledValues(t); p.setValueAtTime(Math.max(0.0001, p.value), t); p.linearRampToValueAtTime(v, t + dur); }
  function fadeOut(I, f) { if (I.end !== Infinity && I.end < ac.currentTime + f) return; ramp(I.out.gain, 0.0001, f); I.end = ac.currentTime + f + 0.05; }
  function kill(I) { for (const b of I.bed) for (const n of b) { try { n.stop(); } catch (e) { /* 已停 */ } } try { I.out.disconnect(); } catch (e) { /* 已断 */ } }
  function startLoop(I, buffer) {
    if (!buffer || I.end !== Infinity || !musicOn || curName !== I.name) return;
    const song = source(buffer, I.out, .0001, true);
    // 慢网下已经响起的合成伴奏独立淡出，不和录制循环长期叠播。
    ramp(I.synth.gain, .0001, .32);
    ramp(song.level.gain, I.name === 'train' ? .54 : .8, .48);
    const start = ac.currentTime + .02;
    song.src.start(start);
    I.bed.push([song.src]);
    I.loop = true;
    I.nextT = start; I.step = 0;
    I.bpm = I.name === 'p5' ? 124 : I.name === 'p3' ? 104 : 88;
    // 琶音沿用旧调式会与新曲冲突。紧张段仅叠加同速打击乐。
    I.lay.disconnect(); I.lay.connect(I.out);
  }
  function loopBeat(I, until) {
    if (I.end !== Infinity) return;
    const step = 15 / I.bpm;
    if (I.nextT < ac.currentTime) {
      const lost = Math.ceil((ac.currentTime - I.nextT) / step);
      I.step += lost; I.nextT += lost * step;
    }
    while (I.nextT < until) {
      const i = I.step++ % 16;
      if (I.hotTgt && (i === 3 || i === 7 || i === 11 || i === 14)) hat(I.nextT, .065, I.lay);
      I.nextT += step;
    }
  }
  function schedInst(I, until) {
    if (I.loop) { loopBeat(I, until); return; }
    const D = I.D;
    while (I.nextT < until && I.nextT < I.end) {
      if (D.once && I.step >= D.once) { I.end = Math.min(I.end, I.nextT + 3); break; }
      const s = I.step, i = s % 16, bar = s >> 4, n = D.form ? D.form.length * 4 : 1, b = bar % n, sec = D.form ? D.form[b >> 2] : 'A', sb = b & 3;
      if (i === 0 || i === 8) I.hot += Math.max(-0.5, Math.min(0.5, I.hotTgt - I.hot));
      const spb = 60 / (D.bpm * (1 + (D.hotBpm || 0) * I.hot)) / 4, t = I.nextT + (i % 2 ? (D.swing || 0) * spb : 0);
      try { D.play(I, t, { s, i, bar, sec, sb, c: D.sec ? D.sec[sec][sb] : null, spb }); } catch (e) { /* 忽略单步出错 */ }
      I.nextT += spb; I.step++;
    }
  }
  function sched() {
    if (!ac) return;
    const now = ac.currentTime;
    for (const I of insts) schedInst(I, now + 0.2);
    insts = insts.filter((I) => { if (now > I.end + 0.3) { kill(I); return false; } return true; });
    if (!insts.length && timer) { clearInterval(timer); timer = null; }
  }
  function apply() {
    if (!ac || !musicOn || want === curName) return;
    const D = TRK[want], f = D ? D.fade : 1.4;
    for (const I of insts) fadeOut(I, D && D.once ? 0.5 : f);
    curName = want;
    if (D) { const I = mkInst(want); I.hotTgt = I.hot = D.hotBpm ? hotWant : 0; I.lay.gain.value = I.hot; ramp(I.out.gain, 1, f); insts.push(I); }
    const track = loops[want];
    for (const id of Object.values(loops)) if (id !== track) bank.delete(id);
    if (track && window.document) {
      const current = insts[insts.length - 1];
      current.nextT += .48;
      loadSound(track).then(buffer => startLoop(current, buffer));
    }
    if (!timer) timer = setInterval(sched, 50);
    sched();
  }
  // 场景：menu / calm / train / p1 / p3 / p5 / win / lose / null(静音)；重复调用同一场景不会重启
  function scene(n) {
    const previous = want;
    want = n && TRK[n] ? n : null;
    if (previous !== want) syncStands();
    apply();
  }
  // 关键时刻强度 0~1：提速 + 叠一层
  function intensity(v) {
    v = v > 0.5 ? 1 : 0; if (v === hotWant) return; hotWant = v;
    const I = insts.find((x) => x.name === curName && x.end === Infinity); if (!I || !I.D.hotBpm) return;
    I.hotTgt = v; ramp(I.lay.gain, v, v ? 1.2 : 2.5);
  }
  function startMusic() { if (!musicOn || !ensure()) return; if (want == null && curName == null) want = 'menu'; apply(); }
  function stopMusic() { if (!ac) return; for (const I of insts) fadeOut(I, 0.3); curName = null; }
  function setMusic(on) { musicOn = on; if (on) startMusic(); else stopMusic(); }
  function setSfx(on) { sfxOn = on; syncStands(); if (!on) { stopPickVoice(); stopContactVoice(); } }

  // 球员配音：vo/manifest.json 列出每名球员每类事件的若干条语音，随机选、不连播同一条
  let voM = null, voOn = true, voCur = null, voLast = {}, voBusy = 0, voLocked = false, voOutcome = false;
  // 手柄轮询不会给网页提供浏览器要求的首次音频交互。
  const voiceNeedsGesture = () => voOn && sfxOn && MIX.vo > 0 && MIX.master > 0 &&
    ac?.state === 'suspended' && window.navigator?.userActivation?.hasBeenActive === false;
  const VO_WALK = { barkley: 'shaq_dunk_2.mp3' };
  const VO_FOUL = { foulCharge: 'daniels_hurt_1.mp3', foulShot: 'edwards_hurt_1.mp3', foulAndOne: 'chet_hurt_1.mp3' };
  const FOUL_VO_DELAY = FOUL_WHISTLE_DUR + 0.03;
  const VO_INTRO = {
    barkley: [['shaq_make_1.mp3', 'shaq_make_0.mp3'], ['shaq_dom_1.mp3', 'shaq_block_0.mp3']],
    yao: [['sengun_dom_0.mp3', 'sengun_dom_2.mp3'], ['sengun_taunt_1.mp3', 'sengun_make_0.mp3']],
    mutombo: [['gobert_taunt_2.mp3', 'gobert_dom_1.mp3'], ['gobert_taunt_0.mp3', 'gobert_block_2.mp3']]
  };
  // 每名球员的全部语音合成一个文件（vo/p/<球员>.mp3，40kbps 定长帧，每帧 120 字节、24ms），清单里记每句的起始帧 o 和帧数 n
  const voIdx = {}, voSpr = {};
  async function voRetry(run, n = 0) {
    try { return await run(); } catch (e) {
      if (n >= 2) throw e;
      await new Promise((ok) => setTimeout(ok, 250 * Math.pow(2, n)));
      return voRetry(run, n + 1);
    }
  }
  let voReady = null;
  function voManifest() {
    if (voM) return Promise.resolve(voM);
    if (!voReady) voReady = voRetry(async () => {
      const r = await fetch('vo/manifest.json' + (window.__V__ !== undefined ? '?v=' + window.__V__ : ''));
      if (!r.ok) throw new Error('VO manifest');
      const j = await r.json(); if (!j?.voices) throw new Error('VO manifest');
      voM = j.voices;
      for (const k in voM) {
        const V = voM[k];
        for (const ev in V.lines) for (const it of V.lines[ev]) if (V.s && it.n > 0) voIdx[it.f] = { s: V.s, it, voice: V.voice };
        for (const C of [V.pick, V.court]) if (C?.s && C.voice === V.voice) for (const it of Object.values(C.lines || {})) if (it.n > 0) voIdx[it.f] = { s: C.s, it, voice: V.voice };
      }
      return voM;
    }).catch(() => { voReady = null; return null; });
    return voReady;
  }
  voManifest();
  function voFile(s, priority = 'auto') {
    if (!voSpr[s]) voSpr[s] = voRetry(async () => {
      const r = await fetch('vo/' + s, { priority }); if (!r.ok) throw new Error('VO sprite');
      return r.arrayBuffer();
    }).catch(() => { delete voSpr[s]; return null; });
    return voSpr[s];
  }
  // 语音解码成缓冲走 WebAudio，和音乐、音效同一套总线
  const voCache = {}, voSlices = {};
  async function fetchVoiceSlice(s, from, to, priority) {
    const r = await fetch('vo/' + s, { priority, cache: 'no-store', headers: { Range: 'bytes=' + from + '-' + (to - 1) } });
    if (!r.ok) throw new Error('VO slice');
    const ab = await r.arrayBuffer();
    if (r.status === 206) {
      if (!r.headers.get('content-range')?.startsWith('bytes ' + from + '-' + (to - 1) + '/') ||
          ab.byteLength !== to - from) throw new Error('VO slice size');
      return { ab, from };
    }
    // 部分静态站会忽略 Range。已收到的整包照常复用，不再下载一遍。
    voSpr[s] ||= Promise.resolve(ab);
    return { ab, from: 0 };
  }
  function voPrepareWalk(keys) {
    const plans = keys.map(key => ({ key, line: null }));
    const run = () => {
      if (!voM || !voOn || !sfxOn || !ensure()) return false;
      return Promise.all(plans.map((p, i) => {
        const explicit = voIdx[VO_WALK[p.key]];
        const lines = explicit ? [explicit.it] : voLines(p.key, 'taunt');
        if (!lines?.length) return null;
        const it = p.line = voChoose(lines, p.key, explicit ? 'walk' : 'taunt'), X = voIdx[it.f];
        if (X && !voCache[it.f] && !voSpr[X.s] && !voSlices[it.f]) {
          const slice = fetchVoiceSlice(X.s, it.o * 120, (it.o + it.n) * 120, i === 0 ? 'high' : 'auto');
          voSlices[it.f] = slice;
          const clear = () => { if (voSlices[it.f] === slice) delete voSlices[it.f]; };
          slice.then(clear, clear);
        }
        return voBuf(it.f);
      })).then(buffers => buffers.every(Boolean));
    };
    return { plans, ready: voM ? Promise.resolve(run()) : voManifest().then(run) };
  }
  function voBuf(f) {
    const X = voIdx[f]; if (!X) return Promise.resolve(null);
    const { o, n } = X.it;
    if (!voCache[f]) {
      const decode = (ab, from) => voRetry(() => new Promise((ok, no) => ac.decodeAudioData(ab.slice(o * 120 - from, (o + n) * 120 - from), ok, no)));
      const full = () => voFile(X.s).then(ab => ab ? decode(ab, 0).catch(e => { delete voSpr[X.s]; throw e; }) : null);
      const raw = voSlices[f] ? voSlices[f].then(({ ab, from }) => decode(ab, from)).catch(full) : full();
      voCache[f] = raw.catch(() => null).then(buf => { if (!buf) delete voCache[f]; return buf; });
    }
    return voCache[f];
  }
  const CONTACT_TAKES = ['light', 'mid', 'low'];
  const CONTACT_OWN = { herro: 'light', kat: 'mid', zion: 'low', kessler: 'kessler' };
  const contactBuffers = {};
  let contactSrc = null, contactAt = -Infinity;
  function stopContactVoice() {
    contactAt = -Infinity;
    if (contactSrc) { try { contactSrc.stop(); } catch (e) { /* 已停 */ } contactSrc = null; }
  }
  function contactBuffer(take) {
    if (!contactBuffers[take]) contactBuffers[take] = voFile('contact/' + take + '.mp3').then(data => data ?
      new Promise((ok, no) => ac.decodeAudioData(data.slice(0), ok, no)) : null)
      .then(buf => { if (!buf) delete contactBuffers[take]; return buf; }).catch(() => { delete contactBuffers[take]; return null; });
    return contactBuffers[take];
  }
  function contactVoice(key, soft) {
    const now = performance.now(), scene = PH.game?.G?.players;
    const ready = () => voOn && sfxOn && MIX.vo > 0 && MIX.master > 0 && !pauseOn &&
      !PH.game?.G?.intro && !PH.game?.G?.replay && !PH.render5?.rpl?.on && !PH.tapeView?.open &&
      !pickPlaying() && !((voLocked || voOutcome) && performance.now() < voBusy);
    if (!ready() || now - contactAt < 390 || !ensure()) return;
    contactAt = now;
    const take = CONTACT_OWN[key] || CONTACT_TAKES[(key?.charCodeAt(0) || 0) % CONTACT_TAKES.length];
    contactBuffer(take).then(buf => {
      // 裁判哨和战术喊话优先，错过碰撞这一拍就不补喊。
      if (!buf || contactAt !== now || performance.now() - now > 165 || scene !== PH.game?.G?.players || !ready() || ac.state !== 'running') return;
      const src = ac.createBufferSource(), level = ac.createGain();
      const talking = performance.now() < voBusy;
      // 对抗发力声共用语音滑条，但不跟着台词一起放大。
      src.buffer = buf; level.gain.value = soft ? (talking ? 0.27 : 0.49) : (talking ? 0.42 : 0.75);
      src.connect(level).connect(voGain);
      src.onended = () => { if (contactSrc === src) contactSrc = null; };
      src.start(); contactSrc = src;
    }).catch(() => {});
  }
  // 跳过 TTS 音频开头的长静音/低噪（保留 50ms 气口），避免台词字幕已出完语音才响
  function voLead(buf) {
    if (!buf || !buf.getChannelData) return 0.1;
    if (buf._voLead != null) return buf._voLead;
    const ch = buf.getChannelData(0), sr = buf.sampleRate || 48000, win = Math.max(1, Math.floor(sr * 0.05));
    const maxI = Math.min(ch.length, Math.floor(sr * Math.max(0, (buf.duration || ch.length / sr) - 0.35)));
    let lead = 0.1;
    for (let i = 0; i + win <= maxI; i += win) {
      let s = 0;
      for (let j = i; j < i + win; j++) s += ch[j] * ch[j];
      if (Math.sqrt(s / win) >= 0.02) { lead = Math.max(0.1, i / sr - 0.05); break; }
    }
    return (buf._voLead = lead);
  }
  function voPreload(keys, decode, priority) {
    const run = () => {
      if (!voM || !ensure()) return false;
      if (voOn && sfxOn) {
        for (const take of CONTACT_TAKES) contactBuffer(take);
        if (keys.includes('kessler')) contactBuffer('kessler');
      }
      const files = new Set();
      for (const k of keys) {
        const V = voM[k], alias = voM[VO_ALIAS[k]?.key];
        if (V?.s) voFile(V.s, priority);
        for (const s of [V?.pick?.s, V?.court?.s]) if (s) voFile(s, priority);
        if (alias?.s) voFile(alias.s, priority);
        for (const ev of ['intro', 'reply', 'taunt', 'dom', 'win']) for (const it of voLines(k, ev) || []) files.add(it.f);
        const fall = dunkFallLine(k); if (fall) files.add(fall.f);
        if (voIdx[VO_WALK[k]]) files.add(VO_WALK[k]);
        if (!voM[k]?.lines?.intro?.length) for (const f of VO_INTRO[k]?.flat() || []) if (voIdx[f]) files.add(f);
      }
      for (const f of files) if (voIdx[f]) voFile(voIdx[f].s, priority);
      return decode ? Promise.all(Array.from(files, voBuf)).then((bufs) => bufs.every(Boolean)) : true;
    };
    if (decode) return voM ? Promise.resolve(run()) : voManifest().then(run);
    if (voM) run(); else voManifest().then(run);
  }
  // 新事件没有录到时退回到相近的事件
  const VO_FB = { poster: 'dunk', fall: 'ankle', pin: 'block', clutch: 'make', hot: 'make', stop: 'taunt', rejected: 'hurt', dropped: 'hurt', posterized: 'hurt', stolen: 'hurt' };
  // 只借用审核过的通用台词；球员自己的语音（尤其 intro/reply）始终优先。
  const VO_ALIAS = {
    ginobili: { key: 'white', events: { dunk: 1, three: 2, make: 1, ankle: 0, block: 2, steal: 1, taunt: 1, dom: 2, win: 1, miss: 1, hurt: 0, poster: 0, fall: 2, pin: 0, clutch: 0, hot: 0, stop: 2, rejected: 1, dropped: 2, posterized: 2, stolen: 0 } },
    iverson: { key: 'kyrie', events: { dunk: 0, three: 1, make: 2, ankle: 1, block: 1, steal: 0, taunt: 2, dom: 1, win: 0, miss: 1, hurt: 0, poster: 0, fall: 1, pin: 0, clutch: 2, hot: 0, stop: 0, rejected: 1, dropped: 1, posterized: 1, stolen: 0 } },
    carter: { key: 'lavine', events: { dunk: 1, three: 0, make: 1, ankle: 2, block: 1, steal: 0, taunt: 1, dom: 1, win: 1, miss: 1, hurt: 0, poster: 0, fall: 0, pin: 0, clutch: 0, hot: 1, stop: 1, rejected: 0, dropped: 0, posterized: 0, stolen: 0 } }
  };
  function voLines(key, ev) {
    const own = voM && voM[key]?.lines?.[ev];
    if (own && own.length) return own;
    const alias = VO_ALIAS[key], i = alias?.events[ev];
    const it = i != null && voM && voM[alias.key]?.lines?.[ev]?.[i];
    return it ? [it] : null;
  }
  // 从球员原有录音中选不向裁判抱怨、也不声称被盖的句子；其余人落地用短呼声。
  const DUNK_FALL_LINES = { jjj: ['dropped', 2], curry: ['hurt', 0], lebron: ['hurt', 0],
    shaq: ['hurt', 0], jgreen: ['hurt', 1], kessler: ['hurt', 0], wemby: ['hurt', 0], giannis: ['hurt', 0], jokic: ['hurt', 0] };
  function dunkFallLine(key) { const l = DUNK_FALL_LINES[key]; return l && voLines(key, l[0])?.[l[1]]; }
  let pickSrc = null, pickReq = 0, pickSpoken = null;
  let askBook = null, askLoad = null, outcomeCasts = [];
  const lastRequestLine = new Map();
  const pickPlaying = () => !!pickSrc && voCur === pickSrc && performance.now() < voBusy;
  const CHAT_LINES = ['passReply', 'catchReply', 'clearBall', 'breakRun', 'getBack', 'screenWarn', 'boxCall'];
  const PICK_LINES = ['call', 'pickComing', 'screenReady', 'roll', 'pop', 'open', 'corner', 'seal', 'cut', 'switch', ...CHAT_LINES];
  const OUTCOME_LINES = ['contestStop', 'bodyHold', 'bodyDrive'];
  const OUTCOME_CAST_ALIAS = { wade: 'dwade' };
  function requestBook() {
    if (!askLoad) askLoad = voRetry(async () => {
      const r = await fetch('vo/requests/catalog.json' + (window.__V__ ? '?v=' + window.__V__ : ''));
      if (!r.ok) throw new Error('Request voices');
      const book = await r.json();
      if (!book?.shared?.call?.length) throw new Error('Request voice lines');
      for (const [f, it] of Object.entries(book.clips || {})) voIdx[f] = { s: it.s, it, voice: it.voice };
      outcomeCasts = Object.keys(book.outcomes || {}).sort();
      askBook = book;
    }).catch(() => { askLoad = null; });
    return askLoad;
  }
  function pickLine(key, kind) {
    const V = voM?.[key];
    if (kind === 'screenReady') kind = 'screen';
    return [V?.court?.lines?.[kind], V?.pick?.lines?.[kind]].find(it => it && voIdx[it.f]?.it === it);
  }
  function requestRole(key) {
    const a = PH.game?.ARCH?.[key], type = a && PH.PT?.of(a)?.id;
    if (['sniper','threeD','stretch','creator'].includes(type)) return 'shooter';
    if (['playmaker','pointC'].includes(type)) return 'creator';
    if (['post','rim','glass','lob'].includes(type)) return 'big';
    return 'runner';
  }
  function requestPool(key, kind, ctx) {
    const star = askBook?.stars?.[key], role = askBook?.roles?.[requestRole(key)], common = askBook?.shared;
    const request = kind === 'call' || kind === 'open' || kind === 'corner' || kind === 'seal';
    const situation = request && (kind !== 'call' || ctx?.open || ctx?.spot === 'elbow' || ctx?.spot === 'high') ? ctx?.spot : null;
    const action = kind === 'call' && ctx?.open ? (situation === 'corner' || situation === 'seal' ? situation : 'open') : kind;
    const line = k => k && pickLine(key, k)?.f;
    // 优先真正合适的球星句；没有合适的跑位梗时，报本人的动作或用本人的中性要球句。
    const exact = [situation && star?.[situation], star?.[action], star?.[kind]];
    if (request) {
      if (kind === 'call') exact.push(star?.call, line(action));
      else exact.push([line(action), ...(star?.call || [])].filter(Boolean));
    } else exact.push(line(kind));
    const first = lists => {
      for (const list of lists) {
        const ids = (Array.isArray(list) ? list : list ? [list] : []).filter(id => voIdx[id]);
        if (ids.length) return ids;
      }
      return [];
    };
    const contextual = [role?.[action], common?.[action]];
    const shared = first(contextual).length || kind === 'screenReady' || kind === 'switch' || CHAT_LINES.includes(kind) ?
      contextual : [role?.[kind], common?.[kind], common?.call];
    const voice = voM?.[key]?.voice;
    const sameVoice = voice ? first(shared.map(list => list?.filter(id => voIdx[id]?.voice === voice))) : [];
    return [first(exact), sameVoice.length ? sameVoice : first(shared)];
  }
  function outcomeCast(key) {
    const voice = voM?.[key]?.voice || voM?.[OUTCOME_CAST_ALIAS[key]]?.voice;
    if (askBook?.outcomes?.[voice]) return voice;
    if (!outcomeCasts.length) return null;
    // 暂无个人录音的球员按球员键固定音色，防守、突破和投丢都不会换人。
    let h = 2166136261;
    for (const c of key || '') h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return outcomeCasts[(h >>> 0) % outcomeCasts.length];
  }
  function outcomeLines(key, kind) {
    const voice = outcomeCast(key);
    if (!voice) return [];
    const sameCast = list => (list || []).filter(f => voIdx[f]?.voice === voice);
    const own = sameCast(askBook?.stars?.[key]?.[kind]);
    const base = sameCast(askBook?.outcomes?.[voice]?.[kind]);
    return (own.length ? own : base).map(f => {
      const it = voIdx[f].it;
      return it.f ? it : { ...it, f, d: it.n * 0.024 };
    });
  }
  function warmOutcomeVoices(keys) {
    if (!voOn || !sfxOn) return;
    return Promise.all([voManifest(), requestBook()]).then(() => {
      if (!voOn || !sfxOn || !ensure()) return;
      const files = new Set();
      for (const k of new Set(keys)) for (const e of [...OUTCOME_LINES, 'miss']) {
        if (e === 'miss' && voLines(k, e)?.length) continue;
        for (const it of outcomeLines(k, e)) files.add(it.f);
      }
      return Promise.all(Array.from(files, voBuf));
    });
  }
  function warmPickVoices(keys) {
    const run = () => {
      if (!voM || !callOn || !sfxOn || !voOn || !ensure()) return;
      const files = new Set();
      const add = list => { for (const f of list || []) if (voIdx[f]) files.add(f); };
      for (const k of new Set(keys)) {
        for (const kind of PICK_LINES) { const it = pickLine(k, kind); if (it) files.add(it.f); }
        for (const [e, list] of Object.entries(askBook?.stars?.[k] || {})) if (!OUTCOME_LINES.includes(e)) add(list);
        for (const list of Object.values(askBook?.roles?.[requestRole(k)] || {})) add(list);
      }
      for (const list of Object.values(askBook?.shared || {})) add(list);
      return Promise.all(Array.from(files, voBuf));
    };
    return Promise.all([voManifest(), requestBook()]).then(run);
  }
  function stopPickVoice() {
    pickReq++;
    const src = pickSrc; pickSrc = null; pickSpoken = null;
    if (!src) return;
    if (voCur === src) { voCur = null; voBusy = 0; voSeq++; sfxDuckTo(1); }
    try { src.stop(); } catch (e) { /* 已停 */ }
  }
  // 战术短句要赶在接球窗口里播，可以接替赛中闲话；入场、犯规和终场语音仍优先。
  function pickVoice(key, kind, stillValid, ctx) {
    if (typeof stillValid !== 'function' || !PICK_LINES.includes(kind) || !callOn || !sfxOn ||
        !voOn || MIX.vo <= 0 || MIX.master <= 0 || pauseOn || !stillValid() || !ensure()) return false;
    const playing = pickPlaying(), same = pickSpoken?.key === key;
    const run = kind === 'pop' || kind === 'roll';
    const handoff = same && run && ['pickComing', 'screenReady'].includes(pickSpoken.kind);
    // 刚听到「来挡」就站稳时，等这一句说完；如果已经拆开，新动作会让等待失效。
    const answering = kind === 'passReply' && ctx?.to != null && ctx.to === pickSpoken?.from &&
      ['call', 'open', 'corner', 'seal', 'cut', 'roll', 'pop'].includes(pickSpoken.kind);
    const wait = playing && (same && kind === 'screenReady' && pickSpoken.kind === 'pickComing' ||
      answering || kind === 'switch' && pickSpoken.kind === 'screenWarn') && pickSpoken.ended;
    const manual = kind === 'call' && pickSpoken?.kind !== 'call';
    const screen = ['pickComing', 'roll', 'pop'].includes(kind) && ['open', 'corner', 'seal', 'cut', 'catchReply'].includes(pickSpoken?.kind);
    const urgent = ['screenWarn', 'getBack', 'clearBall', 'boxCall', 'switch'].includes(kind) &&
      ['catchReply', 'passReply', 'breakRun'].includes(pickSpoken?.kind);
    if (playing && !wait && !handoff && !manual && !screen && !urgent) return false;
    const req = ++pickReq;
    const here = () => req === pickReq && callOn && sfxOn && voOn && MIX.vo > 0 && MIX.master > 0 &&
      !pauseOn && !(voLocked && performance.now() < voBusy) && stillValid();
    if (!here()) return false;
    const playLine = (f, buf) => {
      if (!buf || !here() || ac.state && ac.state !== 'running') return false;
      const previous = voCur;
      const src = ac.createBufferSource(), level = ac.createGain(); src.buffer = buf;
      // 叫球、掩护和换防在最前，仍跟随语音滑条和静音。
      level.gain.value = 1.86; src.connect(level).connect(voGain);
      const ended = new Promise(resolve => {
        src.onended = () => {
          if (pickSrc === src) pickSrc = null;
          if (voCur === src) { voCur = null; voBusy = 0; }
          resolve();
        };
      });
      src.start();
      pickSpoken = { key, kind, ended, from: ctx?.from };
      lastRequestLine.set(key + ':' + kind, f);
      pickSrc = voCur = src; voSeq++; voLocked = voOutcome = false; voBusy = performance.now() + buf.duration * 1000;
      sfxDuckTo(PLAY_DUCK, 0, buf.duration);
      if (voQTimer) { clearTimeout(voQTimer); voQTimer = null; }
      if (previous) { try { previous.stop(); } catch (e) { /* 已停 */ } }
      return true;
    };
    const speak = async () => {
      if (wait) await wait;
      if (!voM || !askBook) await Promise.all([voManifest(), requestBook()]);
      if (!here()) return;
      const [own, shared] = requestPool(key, kind, ctx), last = lastRequestLine.get(key + ':' + kind);
      const next = pool => pool[(pool.indexOf(last) + 1) % pool.length];
      const primary = next(own.length ? own : shared);
      if (!primary) return;
      const backup = shared.find(f => f !== primary);
      if (!backup) { playLine(primary, await voBuf(primary)); return; }
      // 已预热的专属句先说；第一次进场网络慢时，用同一场景的短句及时应答。过了窗口就不再补喊。
      let timer, started = false;
      const backupReady = voBuf(backup);
      const fallback = async () => { const buf = await backupReady; if (!started) started = playLine(backup, buf); };
      timer = setTimeout(fallback, 350);
      try {
        const buf = await voBuf(primary);
        if (!started) { started = playLine(primary, buf); if (!started && here()) await fallback(); }
      } finally { clearTimeout(timer); }
    };
    speak().catch(() => {});
    return true;
  }
  function voChoose(L, key, ev) {
    const lk = key + ev; let i = Math.floor(Math.random() * L.length);
    if (L.length > 1 && i === voLast[lk]) i = (i + 1) % L.length;
    voLast[lk] = i;
    return L[i];
  }
  function vo(key, ev, mode, onStart, prepared) {
    if (ev === 'contactEffort') { contactVoice(key, mode === 'soft'); return null; }
    const fall = ev === 'dunkFall', fallLine = fall && dunkFallLine(key);
    if (fall && !fallLine) { contactVoice(key, true); return null; }
    if (!voOn || !sfxOn || !voM || pauseOn) return null;
    const outcome = fall || OUTCOME_LINES.includes(ev), now = performance.now(), busy = now < voBusy, scene = PH.game?.G?.players;
    const obscured = () => PH.game?.G?.intro || PH.game?.G?.replay || PH.render5?.rpl?.on || PH.tapeView?.open;
    if (outcome && (MIX.vo <= 0 || MIX.master <= 0 || obscured() || busy && (voLocked || voOutcome)) ||
        mode === 'q' && busy && voOutcome) return null;
    // 防住这球可以抢普通闲话，但不截掉战术口令、判罚或刚响起的对抗短句。
    const pri = mode === 'pri' || ev === 'contestStop';
    const locked = ev === 'walk' || ev === 'win' || !!VO_FOUL[ev];
    if (!locked && pickPlaying()) return null;
    if (mode === 'q' && performance.now() < voBusy) {
      const w = voBusy - performance.now();
      if (w < 6000) {
        if (voQTimer) clearTimeout(voQTimer);
        const qSeq = voSeq;
        voQTimer = setTimeout(() => { voQTimer = null; if (voSeq === qSeq) vo(key, ev, 'pri'); }, Math.max(80, w - 120));
      }
      return null;
    }
    const foul = voIdx[VO_FOUL[ev]];
    const delay = foul ? FOUL_VO_DELAY : 0;
    const intro = ev === 'walk', walk = intro ? voIdx[VO_WALK[key]] : null;
    if (ev === 'walk' && !walk) ev = 'taunt';
    let L = fall ? [fallLine] : foul ? [foul.it] : walk ? [walk.it] : outcome ? outcomeLines(key, ev) : voLines(key, ev);
    if (!L?.length && ev === 'miss') L = outcomeLines(key, ev);
    if (!L || !L.length) L = voLines(key, VO_FB[ev]);
    if (!L || !L.length) return null;
    if (busy && !pri) return null;
    const it = intro && prepared || voChoose(L, key, ev);
    if (!ensure()) return null;
    if (voQTimer) { clearTimeout(voQTimer); voQTimer = null; }
    if (voCur && pri) { try { voCur.stop(); } catch (e) { /* 已停 */ } voCur = null; sfxDuckTo(1); }
    const seq = ++voSeq, start = ac.currentTime + delay;
    voBuf(it.f).then(async (buf) => {
      if (!buf || !await voRunning(seq) || !voOn || !sfxOn || pauseOn) { if (onStart) onStart(0); return; }
      if (outcome && (performance.now() - now > 550 || scene !== PH.game?.G?.players || obscured())) {
        voOutcome = false; voBusy = 0;
        return;
      }
      const lead = voLead(buf), src = ac.createBufferSource(); src.buffer = buf;
      if (outcome) { const gain = ac.createGain(); gain.gain.value = 1.4; src.connect(gain).connect(voGain); }
      else src.connect(voGain);
      const ended = new Promise((ok) => {
        src.onended = () => {
          if (outcome && voCur === src) { voCur = null; voBusy = 0; voOutcome = false; }
          ok();
        };
      });
      src.start(delay ? start : 0, lead); voCur = src;
      const playDur = Math.max(0.3, (buf.duration || it.d || 1.5) - lead);
      sfxDuckTo(intro ? VO_DUCK : PLAY_DUCK, Math.max(0, start - ac.currentTime), playDur);
      if (outcome) voBusy = performance.now() + playDur * 1000 + 80;
      if (lead > 0.1) voBusy = Math.min(voBusy, performance.now() + (delay + playDur) * 1000 + 250);
      if (onStart) onStart(playDur, ended);
    }).catch(() => { if (onStart) onStart(0); });
    voLocked = locked; voOutcome = outcome; voBusy = now + (delay + (it.d || 1.5)) * 1000 + 250;
    return onStart ? Object.assign({}, it, { pending: true }) : it;
  }
  // 指定一条语音（开场对话用）：voLine 按序号取条目，voSay 打断当前语音直接播
  function voLine(key, ev, i, skip) {
    const text = {
      tmac: { dom: '半步就行。剩下的是出手。', taunt: '我不后仰，你也得先跟上。' },
      nash: { dom: '你盯我，顺下的那位谁管？', taunt: '你没跟出来？那这球我自己投。' },
      rip: { dom: '你跟我跑就好。一会儿还有一圈。', taunt: '我在肘区等你，别迟到。' }
    };
    if (text[key] && text[key][ev] && !(voM && voM[key])) return { f: key + '_' + ev + '_text', t: text[key][ev], d: 3 };
    const lines = voM && voM[key] && voM[key].lines;
    if (ev === 'intro' && !lines?.intro?.length) {
      for (const f of VO_INTRO[key]?.[i] || []) { if (voIdx[f] && !skip?.has(f)) return voIdx[f].it; }
      return null;
    }
    if (!lines) return null;
    const pick = (e) => {
      const L = voLines(key, e);
      if (!L || !L.length) return null;
      for (let k = 0; k < L.length; k++) {
        const it = L[((i || 0) + k) % L.length];
        if (!skip || !skip.has(it.f)) return it;
      }
      return null;
    };
    const hit = pick(ev);
    if (hit || !skip) return hit;
    for (const fb of ['taunt', 'dom', 'win']) {
      if (fb === ev) continue;
      const alt = pick(fb);
      if (alt) return alt;
    }
    const L = voLines(key, ev);
    return L && L.length ? L[(i || 0) % L.length] : null;
  }
  function voHas(key, ev) { return !!voM?.[key]?.lines?.[ev]?.length; }
  const VO_DUCK = 0.1, PLAY_DUCK = 0.32;
  function sfxDuckTo(v, at, hold) {
    if (!sfxDuck || (v < 1 && !(MIX.vo > 0 && MIX.master > 0))) return;
    const now = ac.currentTime, t = now + (at || 0);
    function rampVoice(g, level) {
      if (!g.cancelScheduledValues) return;
      const current = g.value;
      g.cancelScheduledValues(now); g.setValueAtTime(current, now);
      if (at) g.setValueAtTime(current, t);
      g.linearRampToValueAtTime(level, t + (hold ? 0.045 : 0.18));
      if (hold) { g.setValueAtTime(level, t + hold); g.linearRampToValueAtTime(1, t + hold + 0.38); }
    }
    rampVoice(sfxDuck.gain, v);
    rampVoice(speechMusic.gain, v < 1 ? 0.45 : 1);
  }
  function voStop() { stopPickVoice(); stopContactVoice(); voSeq++; voSayF = ''; if (voQTimer) { clearTimeout(voQTimer); voQTimer = null; } if (voCur) { try { voCur.stop(); } catch (e) { /* 已停 */ } voCur = null; } voBusy = 0; voLocked = false; sfxDuckTo(1); }
  async function voRunning(seq) {
    // Chrome 在等第一次交互时 resume() 可能一直不兑现；仍继续观察状态和这句是否已取消。
    if (seq === voSeq && ac.state && ac.state !== 'running' && ac.state !== 'closed') ac.resume().catch(() => {});
    while (seq === voSeq && ac.state && ac.state !== 'running' && ac.state !== 'closed') await new Promise((ok) => setTimeout(ok, 100));
    return seq === voSeq && ac.state !== 'closed';
  }
  function voSay(it, onStart) {
    if (!it || !voIdx[it.f] || !voOn || !sfxOn || pauseOn || !ensure()) return false;
    voStop(); const want = it.f, seq = ++voSeq; voSayF = want;
    voBuf(it.f).then(async (buf) => {
      if (!buf || !await voRunning(seq) || !voOn || !sfxOn || pauseOn || voSayF !== want) { if (onStart) onStart(0); return; }
      const lead = voLead(buf), src = ac.createBufferSource(); src.buffer = buf; src.connect(voGain);
      const ended = new Promise((ok) => { src.onended = ok; });
      src.start(0, lead); voCur = src;
      const playDur = Math.max(0.3, (buf.duration || it.d || 1.5) - lead);
      sfxDuckTo(VO_DUCK, 0, playDur);
      if (lead > 0.1) voBusy = Math.min(voBusy, performance.now() + playDur * 1000 + 250);
      if (onStart) onStart(playDur, ended);
    }).catch(() => { if (onStart) onStart(0); });
    voLocked = true; voBusy = performance.now() + ((it.d || 1.5) * 1000) + 250;
    return true;
  }
  function voWhenReady(cb) { if (voM) cb(true); else voManifest().then((m) => cb(!!m)); }
  let voSayF = '', voSeq = 0, voQTimer = null;
  // 离线混音测量：用 OfflineAudioContext 按当前总线增益渲染一段（音乐 / 某个音效 / 某条语音），返回采样
  // name 为音乐场景名（加 '!' 后缀 = 关键时刻强度全开）；空名 = 1V1 比赛音乐
  async function mixRender(kind, name, secs) {
    const sr = 48000, off = new OfflineAudioContext(1, Math.ceil(sr * (secs || 3)), sr);
    const save = { ac, musicDuck, speechMusic, master, pauseGain, musicGain, sfxGain, sfxDuck, ballGain, clockGain, voGain, noiseBuf };
    if (!ac) ensure();
    const buf = kind === 'vo' ? await voBuf(name) : null;
    ac = off; offAc = off; buildBus(off.destination);
    try {
      if (kind === 'music') { const hot = /!$/.test(name || ''), n = (name || 'p1').replace('!', ''), I = mkInst(TRK[n] ? n : 'p1'); I.out.gain.value = 1; I.nextT = 0.01; if (hot) { I.hot = I.hotTgt = 1; I.lay.gain.value = 1; } schedInst(I, secs); }
      else if (kind === 'sfx') SFX[name]();
      else if (kind === 'vo' && buf) { const src = off.createBufferSource(); src.buffer = buf; src.connect(voGain); src.start(0.01); }
    } finally { offAc = null; ({ ac, musicDuck, speechMusic, master, pauseGain, musicGain, sfxGain, sfxDuck, ballGain, clockGain, voGain, noiseBuf } = save); }
    const out = await off.startRendering();
    return Array.from(out.getChannelData(0));
  }
  function setMix(k, v) {
    if (k === 'master') {
      try {
        localStorage.setItem(MASTER_KEY, String(v));
        if (!v && MIX.master) localStorage.setItem('ph_volume_before_mute', String(Math.round(masterLevel() * 100)));
      } catch (_) {}
    }
    MIX[k] = v;
    applyMix();
    if ((k === 'vo' || k === 'master') && v <= 0) { stopPickVoice(); stopContactVoice(); sfxDuckTo(1); }
  }
  PH.audio = { pickVoice, warmPickVoices, warmOutcomeVoices, voiceNeedsGesture, voHas: voHas, setPaused: setPaused, get paused() { return pauseOn; }, get pauseLevel() { return pauseGain ? pauseGain.gain.value : 1; }, mixRender: mixRender, MIX: MIX, BASE: BASE, setMix: setMix, voPreload: voPreload, voLine: voLine, voSay: voSay, voStop: voStop, voWhenReady: voWhenReady, sfxNames: () => Object.keys(SFX), vo: vo, setVo: (v) => { voOn = v; if (!v) { stopPickVoice(); stopContactVoice(); } }, setCall: (v) => { callOn = v; if (!v) stopPickVoice(); }, get callOn() { return callOn; }, get voOn() { return voOn; }, play: play, ensure: ensure, startMusic: startMusic, stopMusic: stopMusic, scene: scene, intensity: intensity, get scene_() { return curName; }, get hot() { return hotWant; }, tracks: () => Object.keys(TRK), setMusic: setMusic, setSfx: setSfx, get musicOn() { return musicOn; }, get sfxOn() { return sfxOn; } };
  PH.audio.voPrepareWalk = voPrepareWalk;
  PH.audio.masterLevel = masterLevel;
})();
