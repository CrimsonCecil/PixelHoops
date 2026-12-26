const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'vo/manifest.json')));
const dispatch = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8').split('\n').find(s => s.includes("screen === 'play' && G.intro && !paused"));
const read = name => fs.readFileSync(path.join(root, 'js', name + '.js'), 'utf8');

async function scenario(name, options = {}) {
  let now = 0, clock = 0, serial = 0, ac, tasks = [], round = 0, advanced = false, hidden = false;
  const log = [], sources = [], fetches = {}, decodes = {}, walkMotions = new Set(), slices = [];
  const emit = (event, f) => log.push({ t: +(now / 1000).toFixed(3), event, f });
  const later = (fn, ms) => { const id = ++serial; tasks.push({ id, at: now + ms, fn }); return id; };
  const gain = () => ({ connect() {}, gain: {} });
  class AudioContext {
    constructor() { ac = this; this.state = options.unlockAt ? 'suspended' : 'running'; this.sampleRate = 24000; }
    get currentTime() { return clock; }
    resume() {
      if (options.resumePending) return new Promise(() => {});
      if (now >= (options.unlockAt || 0)) this.state = 'running';
      return options.resumeReject && this.state !== 'running' ? Promise.reject(new Error('gesture required')) : Promise.resolve();
    }
    createGain() { return gain(); }
    createBuffer() { return { getChannelData: () => new Float32Array(24000) }; }
    createBufferSource() {
      const src = { connect() {}, start: (_when, offset) => {
        assert.equal(ac.state, 'running', 'source must not start before resume');
        src.end = clock + src.buffer.duration - offset; sources.push(src); emit('start', src.buffer.f);
      }, stop: () => {
        if (src.end > clock && !src.stopped) { emit('cut', src.buffer.f); src.stopped = true; src.onended?.(); }
      } };
      return src;
    }
    decodeAudioData(it, ok, no) {
      decodes[it.f] = (decodes[it.f] || 0) + 1;
      later(() => {
        if (options.failDecode && decodes[it.f] <= options.failDecode) { no(new Error('decode')); return; }
        ok({ f: it.f, duration: it.n * 0.024 });
      }, options.decodeDelay || 0);
    }
  }
  const ctx = vm.createContext({ AudioContext, performance: { now: () => now }, setTimeout: later,
    clearTimeout: id => { tasks = tasks.filter(t => t.id !== id); }, addEventListener() {},
    navigator: { getGamepads: () => [{ index: 0, connected: true, buttons: Array.from({ length: 16 }, () => ({ pressed: false })), axes: [options.held ? 0.8 : 0, 0, 0, 0] }],
      ...(options.controllerOnly ? { userActivation: { get hasBeenActive() { return now >= options.unlockAt; } } } : {}) },
    fetch: (url, init) => new Promise(resolve => {
      const isManifest = url.includes('manifest');
      const slice = options.rangeDelay != null && /^bytes=(\d+)-(\d+)$/.exec(init?.headers?.Range || '');
      fetches[url] = (fetches[url] || 0) + 1;
      if (options.hangManifest && isManifest || options.hangSprite && !isManifest) return;
      later(() => {
        if (fetches[url] <= (isManifest ? options.failManifest || 0 : options.failSprite || 0)) { resolve({ ok: false }); return; }
        if (isManifest) { resolve({ ok: true, json: async () => manifest }); return; }
        const pack = Object.values(manifest.voices).find(p => 'vo/' + p.s === url);
        if (slice) {
          const from = +slice[1], to = +slice[2], byteLength = to - from + 1;
          const it = Object.values(pack.lines).flat().find(it => it.o * 120 === from && it.n * 120 === byteLength);
          assert.ok(it, 'range must contain exactly one recorded line'); slices.push(it.f);
          resolve({ ok: true, status: 206, headers: { get: () => 'bytes ' + from + '-' + to + '/1000000' },
            arrayBuffer: async () => ({ byteLength, slice: (a, b) => { assert.equal(a, 0); assert.equal(b, byteLength); return it; } }) });
          return;
        }
        resolve({ ok: true, arrayBuffer: async () => ({ slice: (a, b) => {
          const it = Object.values(pack.lines).flat().find(it => it.o * 120 === a && (it.o + it.n) * 120 === b);
          assert.ok(it, 'valid sprite slice'); return it;
        } }) });
      }, slice ? options.rangeDelay : isManifest ? options.manifestDelay || 0 : options.spriteDelay || 0);
    })
  });
  ctx.window = ctx;
  vm.runInContext('let seed=7; Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)', ctx);
  for (const file of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'team3', 'input', 'audio']) vm.runInContext(read(file), ctx, { filename: file + '.js' });
  const A = ctx.PH.audio, GM = ctx.PH.game, G = GM.G;
  if (options.voicesOff) A.setVo(false);
  if (options.sfxOff) A.setSfx(false);
  if (options.muted) A.setMix('vo', 0);
  A.play = () => {}; A.scene = () => {};
  Object.assign(ctx, { screen: 'play', G, GM, paused: false });
  const input = new vm.Script('(function(){const I=PH.input,button=I.pollPads();' + dispatch + '})()');
  const captions = new Map();
  let prevCaption = null, sawLoadingCaption = false, sawUnlockHint = false;
  const elem = id => {
    if (!captions.has(id)) captions.set(id, { textContent: '', dataset: {}, style: { setProperty() {} }, classList: { toggle() {}, add() {}, remove() {} } });
    return captions.get(id);
  };
  let drawCaption;
  if (options.checkCaption) {
    Object.assign(ctx, { $: elem, stage: elem('stage'), hasPad: true, show() {}, portrait() {} });
    const main = read('main'), start = main.indexOf('  let talkLine =');
    vm.runInContext(main.slice(start, main.indexOf("  $('talk').addEventListener('pointerdown'", start)), ctx);
    drawCaption = new vm.Script('talkBox()');
  }
  const press = GM.introPress;
  GM.introPress = () => { emit('advance'); press(); };
  for (const method of ['vo', 'voSay']) {
    const original = A[method];
    A[method] = (...args) => {
      const idx = method === 'vo' ? 3 : 1, onStart = args[idx];
      if (options.mode === 't3' && onStart) args[idx] = (dur, ended) => {
        const I = G.intro, now = G.time;
        onStart(dur, ended);
        if (dur > 0 && I === G.intro) {
          const walk = method === 'vo', L = I?.lines[I.li], motion = walk ? I?.entry?.motion : L?.motion;
          emit('sync', { walk, now, pose: motion?.t0, speaker: walk ? motion?.id : L?.id, focus: I?.foc?.id, far: !!I?.foc?.far });
        }
      };
      const it = original(...args);
      if (method === 'voSay' ? it : it?.f) emit('request', method === 'voSay' ? args[0].f : it.f);
      if (method === 'vo' && it?.f) emit('walk-player', args[0]);
      return it;
    };
  }
  const settle = async () => { for (let i = 0; i < 24; i++) await Promise.resolve(); };
  async function step() {
    now += 1000 / 60;
    if (options.hiddenAt && !hidden && now >= options.hiddenAt) { hidden = true; now += 30000; }
    if (ac?.state === 'running') clock += 1 / 60;
    if (options.unlockAt && now >= options.unlockAt) ac.state = 'running';
    for (const src of sources) if (!src.stopped && src.end <= clock) { src.stopped = true; emit('end', src.buffer.f); if (!options.noEnded) src.onended?.(); }
    const due = tasks.filter(t => t.at <= now); tasks = tasks.filter(t => t.at > now);
    due.forEach(t => t.fn()); await settle();
    if (options.dialogueAt && !advanced && G.intro && now >= options.dialogueAt) { advanced = true; GM.introPress(); }
    if (options.dialogueAt && now > 6000 && now < 8000) {
      assert.equal(G.intro?.li, 0, 'loading dialogue is not skipped by the former 4s escape');
      assert.equal(G.intro.usedVo.size, 0, 'pending lines are not counted as voiced');
    }
    input.runInContext(ctx);
    if (options.peer) ctx.step(1); else if (G.intro) GM.introTick(1 / 60);
    for (const S of G.intro?.walk || []) if (S.sync && Number.isFinite(S.t0)) walkMotions.add(S.id);
    if ((options.voicesOff || options.sfxOff) && G.intro) {
      assert.ok(!G.intro.loading && !G.intro.walkWait && !G.intro.lines[G.intro.li]?.waitVo, 'disabled voices never wait for assets');
      assert.equal(G.intro.usedVo.size, 0, 'disabled voices are not counted as spoken');
    }
    await settle();
    if (drawCaption) {
      drawCaption.runInContext(ctx);
      const I = G.intro, L = I?.lines[I.li], visible = elem('talk-text').textContent;
      if (options.controllerOnly && I && now < options.unlockAt) {
        sawUnlockHint ||= elem('intro-skip').dataset.unlock === '1';
        assert(!I.walkWait && !L?.waitVo, 'confirmed browser lock does not stall entry or reading');
      }
      if (L) {
        assert(visible.length > 0, 'the visible speaker always has a caption even while audio is loading');
        if (prevCaption?.line === L && prevCaption.full === L.t)
          assert(visible.length >= prevCaption.shown, 'voice playback cannot rewind text already revealed');
        if (L.waitVo && !L.motion) sawLoadingCaption = true;
        prevCaption = { line: L, full: L.t, shown: visible.length };
      }
    }
  }
  if (options.peer) {
    const main = read('main'), gate = main.slice(main.indexOf('  const ROOM_INTRO_WAIT'), main.indexOf('  const roomAudio'));
    const room = { role: options.peer, active: true, links: new Map(options.peer === 'host' ? [[1, {}]] : []) };
    const rooms = { introDone: () => options.onDone?.(), input() {}, inputs: () => ({}), relaying: () => true, deltaOk: () => false, congested: () => false, broadcast() {} };
    Object.assign(ctx, { room, rooms, managerMatch: null, matchConfig: { mode: options.mode || 'online' }, localSlot: options.peer === 'host' ? 0 : 1, netFrame: 0, netSent: 0,
      DT: 1 / 60, roomAudio: [], skipTick() {}, aiOn: false, aiSync() {}, document: { hidden: false }, roomSnapshot: () => ({ players: G.players }), netDelta: (state) => state });
    ctx.PH.tapeView = { open: false };
    vm.runInContext(gate + main.slice(main.indexOf('  function matchInput('), main.indexOf('  function aiAllowed()')) + main.split('\n').find(s => s.includes('function step(n)')), ctx);
    GM.tick = ctx.PH.T3.tick = dt => { G.time += dt; emit('gameplay'); };
    Object.assign(ctx, { CFG: GM.CFG, opts: { intro: options.introOff ? 'off' : 'on' }, replaySaveReset() {},
      launchConfig: { mode: options.mode || 'online', arch0: 'lebron', arch1: 'curry', clock: 24,
        slots: ['curry', 'lebron', 'jokic', 'edwards', 'durant', 'giannis'].map(arch => ({ arch, role: 'human' })) } });
    const launchStart = main.indexOf("    if (config.mode === 't3')", main.indexOf('  function launchRoomMatch'));
    A.ensure();
    vm.runInContext(main.slice(main.indexOf('  function voWarm()'), main.indexOf('  function pickBtn(')), ctx);
    vm.runInContext('(function(config,slot,teamControl=false){' + main.slice(launchStart, main.indexOf('    stage.classList.toggle', launchStart)) + '})(launchConfig,localSlot)', ctx);
    ctx.PH.input.flush();
    const snapshotStart = main.indexOf('  function roomState(state)');
    const snapshot = main.slice(snapshotStart, main.indexOf('    const now = performance.now();', snapshotStart)) + '\n}';
    return { G, GM, room, rooms, log, step, now: () => now, receive: slot => ctx.roomIntroDone({ round: ctx.matchConfig.introRound }, slot),
      snapshot: () => vm.runInContext(snapshot + ';roomState({players:G.players});', ctx),
      reset: () => { ctx.resetRoomIntro(); GM.newGame({ mode: '2p', arch0: 'lebron', arch1: 'curry' }); GM.introStart(); },
      skip: key => {
        if (key === 'pointer' || key.startsWith('talk-')) {
          let handler;
          const id = key === 'pointer' ? 'intro-skip' : 'talk';
          ctx.$ = () => ({ addEventListener: (name, fn) => { handler = fn; } });
          ctx.skipScene = () => 'intro'; ctx.skipPress = () => { throw new Error('host wait override must not become a vote'); };
          vm.runInContext(main.split('\n').find(s => s.includes("$('" + id + "').addEventListener('pointerdown'")), ctx);
          handler({ pointerType: key === 'talk-touch' ? 'touch' : 'mouse', stopPropagation() {} }); return;
        }
        const original = ctx.PH.input.introPressed;
        ctx.PH.input.introPressed = code => code === key;
        if (options.mode === 't3') {
          // 这个场景有一台主机、一台客机，主机一票已达半数。实际走投票逻辑。
          ctx.screen = 'play'; ctx.matchConfig.introRound = 1; ctx.matchConfig.slots = [{ role: 'human' }, { role: 'remote' }];
          vm.runInContext(main.slice(main.indexOf('  const SKIP ='), main.indexOf('  function skipUi()')), ctx);
        } else {
          ctx.skipScene = () => 'intro'; ctx.skipPress = () => { throw new Error('1V1 host explicit skip must not become a vote'); };
        }
        vm.runInContext('(function(){const I=PH.input,button=false;' + main.split('\n').find(s => s.includes('if (skipScene() && !paused)')) + '})()', ctx);
        ctx.PH.input.introPressed = original;
      }
    };
  }
  for (let i = 0; i < (options.exhausted || 0); i++) {
    let done = false, result;
    A.voPreload(options.keys || ['lebron', 'curry'], true).then(value => { result = value; done = true; });
    const limit = now + 10000;
    while (!done && now < limit) await step();
    assert.ok(done, 'failed preload has bounded retries');
    assert.equal(result, false, 'exhausted preload reports failure');
  }
  let expected = 0;
  for (round = 0; round < (options.repeat ? 2 : 1); round++) {
    A.ensure();
    const keys = options.keys || (options.mode === 't3' ? ['curry', 'lebron', 'jokic', 'edwards', 'durant', 'giannis'] : ['lebron', 'curry']);
    if (options.mode === 't3') ctx.PH.T3.start({ slots: keys.map(arch => ({ arch, role: 'human' })), local: 0 });
    else GM.newGame({ mode: 'cpu', arch0: keys[0], arch1: keys[1] });
    if (options.rangeDelay == null) A.voPreload(keys);
    GM.introStart();
    if (options.rangeDelay != null) A.voPreload(keys);
    ctx.PH.input.flush();
    if (options.walkOrder) {
      const expectedOrder = G.intro.walk.filter(s => s.vo).slice().sort((a, b) => a.voAt - b.voAt).map(s => G.players.find(p => p.id === s.id).arch.key);
      assert.notDeepEqual(Array.from(expectedOrder), keys, 'fixture entrance order differs from roster order');
      options.walkOrder = Array.from(expectedOrder);
    }
    assert.equal(A.voSay({ f: 'tmac_dom_text' }), false, 'text is not voiced success');
    assert.equal(A.voSay(null), false, 'empty voice is safe');
    expected += options.voicesOff || options.sfxOff ? 0 : (options.dialogueAt ? 0 : 2) + G.intro.lines.length;
    const limit = now + 90000;
    while (G.intro && now < limit) await step();
    assert.equal(G.intro, null, name + ': intro finishes');
  }
  const requests = log.filter(r => r.event === 'request').length;
  const starts = log.filter(r => r.event === 'start').length;
  const cuts = log.filter(r => r.event === 'cut').length;
  if (options.sharedWalk) {
    const players = log.filter(r => r.event === 'walk-player').map(r => manifest.voices[r.f]);
    assert.equal(players.length, 2);
    assert.equal(players[0].lines.walk[0].t, players[1].lines.walk[0].t, 'fixture shares a walk-in phrase');
    const clips = log.filter(r => r.event === 'start').slice(0, 2).map(r => {
      const pack = Object.values(manifest.voices).find(v => Object.values(v.lines).flat().some(it => it.f === r.f));
      return { voice: pack.voice, text: Object.values(pack.lines).flat().find(it => it.f === r.f).t };
    });
    assert.deepEqual(clips.map(c => c.voice), players.map(p => p.voice), 'both players retain their cast');
    assert.notEqual(clips[0].text, clips[1].text, 'both players speak distinct lines');
  }
  if (options.walkOrder) assert.deepEqual(log.filter(r => r.event === 'walk-player').map(r => r.f), options.walkOrder, 'delayed walk voices retain entrance order');
  if (options.rangeDelay != null) {
    const starts = log.filter(r => r.event === 'start');
    assert.deepEqual(starts.slice(0, 2).map(r => r.f), slices, 'the two requested slices are the two clips that play');
    assert.match(starts[0].f, /^kat_taunt_/);
    assert(starts[0].t < 2.1 && starts[1].t < 8, 'the entrance plays at the original cues without waiting for full sprites');
  }
  if (!options.fallback) {
    assert.equal(starts, expected, name + ': every entrance/dialogue line starts');
    assert.equal(requests, starts, name + ': no requested line lost');
    assert.equal(cuts, 0, name + ': no unintended interruption');
  }
  assert.equal(log.filter(r => r.event === 'advance').length, options.dialogueAt ? 1 : 0, 'only explicit fresh input advances');
  if (options.failSprite && !options.fallback) assert.ok(Object.entries(fetches).filter(([url]) => !url.includes('manifest')).every(([, n]) => n > options.failSprite));
  if (options.failManifest && !options.fallback) assert.ok(fetches['vo/manifest.json'] > options.failManifest);
  if (options.failDecode) assert.ok(log.filter(r => r.event === 'start').every(r => decodes[r.f] > options.failDecode));
  if (options.noEnded) assert.ok(now < 80000, 'missing completion signals have bounded waits');
  if (options.voicesOff || options.sfxOff) assert.ok(now < (options.mode === 't3' ? 35000 : 25000), 'text-only intro finishes without audio readiness delays');
  if (options.mode === 't3' && !options.dialogueAt) assert.equal(walkMotions.size, 2, 'both signature gestures play even without voices');
  if (options.checkCaption && !options.controllerOnly) assert(sawLoadingCaption, 'subtitle observed before the audio and motion could start');
  if (options.controllerOnly) {
    assert(sawUnlockHint, 'use the existing intro hint to offer an audio unlock');
    assert(now < 36000, 'a cold controller-only intro can finish at normal reading pace');
  }
  if (options.fallback) {
    assert.ok(now < 80000, name + ': bounded finish without input');
    if (!options.hiddenAt) assert.equal(starts, 0, 'unavailable audio never reports success');
    const count = starts;
    ac.state = 'running';
    for (let i = 0; i < 60; i++) await step();
    assert.equal(log.filter(r => r.event === 'start').length, count, 'expired speech cannot start after the intro');
    console.log(`PASS ${name}: bounded fallback finished within 80s without input; no late playback`);
  } else console.log(`PASS ${name}: ${requests} requests, ${starts} starts, ${cuts} cuts, 0 missing`);
  return log;
}

function inputEdges() {
  let now = 0;
  const listeners = {}, pad = { index: 0, connected: true, axes: [0.8, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) };
  const c = vm.createContext({ performance: { now: () => now }, navigator: { getGamepads: () => [pad] }, addEventListener: (name, fn) => { listeners[name] = fn; } });
  c.window = c; vm.runInContext(read('input'), c);
  const I = c.PH.input;
  listeners.keydown({ code: 'KeyW', repeat: false });
  pad.buttons[0].pressed = true; I.flush(); I.pollPads();
  assert.equal(I.introPressed(), false, 'launch key/button/stick blocked');
  for (let i = 0; i < 20; i++) { now += 100; I.pollPads(); assert.equal(I.introPressed(), false); I.clearSys(); }
  listeners.keyup({ code: 'KeyW' }); pad.axes[0] = 0; pad.buttons[0].pressed = false; I.pollPads(); I.clearSys();
  for (const code of ['KeyW', 'KeyD', 'ArrowLeft', 'KeyJ', 'KeyK', 'KeyL', 'ShiftLeft']) { listeners.keydown({ code, repeat: false, preventDefault() {} }); listeners.keyup({ code }); }
  assert.equal(I.introPressed(), false, 'movement and action keys do not advance'); I.clearSys();
  listeners.keydown({ code: 'Enter', repeat: false }); assert.equal(I.introPressed(), true, 'fresh confirm key advances'); I.clearSys();
  listeners.keydown({ code: 'Enter', repeat: true }); assert.equal(I.introPressed(), false, 'key repeat ignored'); listeners.keyup({ code: 'Enter' });
  pad.axes[0] = 0.8; I.pollPads(); assert.equal(I.introPressed(), false, 'stick does not advance'); I.clearSys();
  now += 500; I.pollPads(); assert.equal(I.sysAny(), true, 'menu navigation still repeats'); assert.equal(I.introPressed(), false); I.clearSys();
  for (const i of [1, 2, 3, 5, 7]) pad.buttons[i].pressed = true;
  I.pollPads(); assert.equal(I.introPressed(), false, 'action buttons do not advance'); I.clearSys();
  pad.buttons[0].pressed = true; I.pollPads(); assert.equal(I.introPressed(), true, 'fresh A advances');
  for (const i of [0, 1, 2, 3, 5, 7]) pad.buttons[i].pressed = false;
  pad.axes[0] = 0; I.pollPads();
  I.clearSys(); pad.buttons[9].pressed = true; I.pollPads();
  listeners.keydown({ code: 'Escape', repeat: false });
  const slot = I.pressSlot();
  I.flush();
  assert.equal(I.pressSlot(), slot, 'flush does not repoll or change pressSlot');
  assert.equal(I.sysPressed('Escape'), true, 'flush preserves a queued pause key');
  assert.equal(I.sysPressed('PadStart'), true, 'flush preserves a queued menu button');
  assert.equal(I.introPressed('PadStart'), false, 'held launch Start does not skip intro');
  I.pollPads(); I.clearSys();
  pad.buttons[9].pressed = false; I.pollPads(); I.clearSys();
  pad.buttons[9].pressed = true; I.pollPads(); assert.equal(I.introPressed('PadStart'), true, 'fresh Start still skips'); I.clearSys();
  pad.buttons[0].pressed = true; I.flush();
  assert.equal(I.pollPads(), true, 'flush does not consume an unpolled menu button edge');
  assert.equal(I.introPressed(), false, 'unpolled launch hold remains blocked for intro');
  console.log('PASS intro input: launch holds, movement, stick and action buttons ignored; fresh confirm key / A advance');
  console.log('PASS flush: queued pause/menu events, unpolled edges and pressSlot preserved');
}

function pointerAdvance() {
  const handlers = {};
  let stopped = 0, online = false, votes = 0;
  const c = vm.createContext({ performance: { now: () => 0 }, setTimeout() {},
    $: id => ({ addEventListener: (name, fn) => { handlers[id + ':' + name] = fn; } }),
    skipScene: () => online, skipPress: () => { votes++; }
  });
  c.window = c;
  for (const file of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'team3']) vm.runInContext(read(file), c);
  c.PH.audio = { play() {}, voLine: () => null, voStop() {} };
  c.GM = c.PH.game;
  c.G = c.GM.G; c.room = { role: 'guest' };
  const main = read('main').split('\n');
  for (const id of ['talk', 'intro-skip']) vm.runInContext(main.find(s => s.includes("$('" + id + "').addEventListener('pointerdown'")), c);
  const event = pointerType => ({ pointerType, stopPropagation() { stopped++; } });
  c.GM.newGame({ mode: 'cpu', arch0: 'lebron', arch1: 'curry' }); c.GM.introStart(); c.GM.introPress();
  const I = c.GM.G.intro;
  handlers['talk:pointerdown'](event('touch'));
  assert.equal(I.li, 0); assert.equal(I.lines[0].done, true, 'tap completes typing');
  handlers['talk:pointerdown'](event('touch')); assert.equal(I.li, 1, 'fresh mobile tap advances');
  I.lines[1].done = true;
  handlers['talk:pointerdown'](event('mouse')); assert.equal(I.li, 2, 'mouse click advances');
  online = true; I.waitPeers = true; handlers['talk:pointerdown'](event('touch'));
  assert.equal(votes, 1); assert.equal(I.li, 2, 'online tap retains skip voting');
  c.room.role = 'host'; I.waitPeers = false; handlers['talk:pointerdown'](event('mouse'));
  assert.equal(votes, 2); assert.equal(c.G.intro, I, 'host taps before waiting retain voting');
  I.waitPeers = true; handlers['talk:pointerdown'](event('touch'));
  assert.equal(c.G.intro, null, 'host talk tap overrides peer wait'); assert.equal(votes, 2);
  c.GM.newGame({ mode: 'cpu', arch0: 'lebron', arch1: 'curry' }); c.GM.introStart();
  handlers['intro-skip:pointerdown'](event('mouse')); assert.equal(c.GM.G.intro, null, 'pointer skip still exits');
  assert.equal(stopped, 7, 'pointer events do not bubble into other controls');
  console.log('PASS intro pointer input: touch tap and mouse click advance; typing, online voting and explicit skip preserved');
  console.log('PASS intro pointer wait override: host talk tap exits wait; guest taps and normal host taps retain voting');
}

async function onlineScenario(name, options = {}) {
  let messages = 0, host, firstSnapshot = 0, waitingAt = 0, frozenState, acted = false, guestDoneAt = 0;
  let guest;
  host = await scenario('host', { peer: 'host', mode: options.mode });
  guest = await scenario('guest', { peer: 'guest', mode: options.mode, introOff: options.introOff, spriteDelay: 18000, onDone: () => { messages++; guestDoneAt = guest ? guest.now() : 0; host.receive(1); } });
  if (options.introOff) { assert.equal(guest.G.intro, null); assert.equal(messages, 1, 'intro-disabled guest acknowledges immediately'); }
  if (options.old) host.GM.introEndGate = undefined;
  if (options.noAck) guest.GM.introEndGate = undefined;
  if (options.extraGuest) host.room.links.set(2, {});
  host.rooms.broadcast = () => { if (!firstSnapshot) firstSnapshot = host.now(); guest.snapshot(); };
  const frame = () => JSON.stringify([host.G.time, host.G.shotClock, host.G.gclock, host.G.phaseT, host.G.players.map(p => [p.x, p.y, p.face])]);
  const skipAt = options.skipAt ?? 1000;
  while (host.now() < 65000) {
    if (!acted && (options.skip && (options.skipWait ? waitingAt && host.now() >= waitingAt + 1000 : host.now() >= skipAt) || options.disconnect && waitingAt && host.now() >= waitingAt + 1000 || options.extraGuest && guestDoneAt && host.now() >= guestDoneAt + 1000)) {
      acted = true;
      if (options.skip) host.skip(options.skip);
      if (options.disconnect) host.room.links.delete(1);
      if (options.extraGuest) host.receive(2);
    }
    await host.step(); await guest.step();
    if (host.G.intro?.waitPeers) {
      if (!waitingAt) { waitingAt = host.now(); frozenState = frame(); }
      assert.equal(frame(), frozenState, 'host clocks and players are frozen at intro end-frame');
      assert.equal(host.log.filter(r => r.event === 'gameplay').length, 0, 'no host gameplay while waiting');
      assert.equal(firstSnapshot, 0, 'no gameplay snapshots while waiting');
    }
    if (!host.G.intro && host.log.some(r => r.event === 'gameplay') && (firstSnapshot || !host.room.links.size)) break;
  }
  assert.equal(host.G.intro, null, 'host tip-off is bounded');
  const cuts = guest.log.filter(r => r.event === 'cut').length, starts = guest.log.filter(r => r.event === 'start').length;
  if (options.introOff) {
    assert.equal(messages, 1, 'intro-disabled guest acknowledges once per match'); assert.equal(starts, 0);
    assert.equal(waitingAt, 0, 'intro-disabled guest never delays the host');
    assert.ok(firstSnapshot > 0 && firstSnapshot < 30000);
    console.log(`PASS online ${name}: guest intros off sends introDone immediately; host never waits`);
  } else if (options.old) {
    assert.ok(cuts > 0 && starts < 6, 'old ungated snapshot cuts guest speech and loses remaining lines');
    console.log('PASS online negative control: old ungated first snapshot cuts guest speech and drops dialogue');
  } else if (options.noAck) {
    assert.equal(messages, 0, 'legacy guest sends no completion message');
    assert.ok(firstSnapshot - waitingAt >= 20000 && firstSnapshot - waitingAt < 20100, 'legacy timeout releases host at 20s');
    console.log('PASS online timeout: guest never sends introDone; host releases after 20s');
  } else if (options.skip) {
    if (options.skipWait) assert.ok(firstSnapshot - waitingAt >= 1000 && firstSnapshot - waitingAt < 1100, 'explicit skip immediately releases an existing wait');
    else assert.ok(firstSnapshot >= skipAt && firstSnapshot < skipAt + 100 && !waitingAt, 'host explicit skip bypasses the gate');
    assert.equal(guest.G.intro, null, 'first snapshot still ends guest intro');
    assert.equal(messages, 1, 'snapshot-induced guest exit sends completion once');
    if (options.mode === 't3') {
      while (guest.now() < 20000) await guest.step();
      assert.equal(guest.log.filter(r => r.event === 'start').length, starts, 'an entry voice completing its load after skip stays cancelled');
    }
    console.log(`PASS online host ${options.skip}: explicit skip bypasses wait and first snapshot ends guest intro`);
  } else if (options.disconnect) {
    assert.ok(host.now() - waitingAt < 1100, 'disconnected peer no longer blocks host');
    console.log('PASS online disconnect: removing the waiting guest releases host immediately');
  } else {
    assert.equal(guest.G.intro, null); assert.equal(messages, 1);
    assert.equal(starts, options.mode === 't3' ? 8 : 6, 'all guest entrance/dialogue voices start'); assert.equal(cuts, 0, 'guest finishes without cuts');
    if (options.mode === 't3') {
      const sync = guest.log.filter(x => x.event === 'sync').map(x => x.f);
      assert.equal(sync.length, 8, 'both entrance poses and all six dialogue beats have a real start');
      assert.equal(sync.filter(x => x.walk).length, 2);
      assert(sync.every(x => x.pose === x.now && x.speaker === x.focus && !x.far),
        'even delayed audio starts each gesture on its own speaker camera');
    }
    assert.ok(firstSnapshot > waitingAt && firstSnapshot - waitingAt < 20000, 'guest completion releases host before timeout');
    if (options.extraGuest) assert.ok(firstSnapshot - guestDoneAt >= 1000, 'host waits for every connected guest');
    else assert.ok(firstSnapshot - guestDoneAt < 100, 'completion releases host immediately');
    console.log(`PASS online ${name}: 18s guest load, ${starts} starts, 0 cuts; host waits for guest and releases before 20s`);
  }
}

async function guestCompletion() {
  let messages = 0;
  const guest = await scenario('guest-watchdog', { peer: 'guest', unlockAt: Infinity, onDone: () => { messages++; } });
  while (guest.G.intro && guest.now() < 80000) await guest.step();
  assert.equal(guest.G.intro, null); assert.equal(messages, 1, 'watchdog fallback sends completion once');
  guest.GM.introEnd(); assert.equal(messages, 1);
  guest.reset(); guest.GM.introEnd(); guest.GM.introEnd(); assert.equal(messages, 2, 'new match resets once-only completion');
  console.log('PASS online guest completion: watchdog and explicit exits send once; rematch resets completion');
}

(async () => {
  inputEdges();
  pointerAdvance();
  await scenario('normal-back-to-back', { repeat: true });
  await scenario('held-pad-right', { held: true });
  await scenario('held-pad-right-sprite-2s', { held: true, spriteDelay: 2000 });
  await scenario('reversed-roster-sprite-5s', { keys: ['curry', 'lebron'], spriteDelay: 5000, walkOrder: true });
  await scenario('reversed-roster-manifest-9s', { keys: ['curry', 'lebron'], manifestDelay: 9000, walkOrder: true });
  await scenario('sprite-18s', { spriteDelay: 18000 });
  await scenario('manifest-9s', { manifestDelay: 9000, keys: ['tmac', 'nash'] });
  await scenario('manifest-18s', { manifestDelay: 18000 });
  await scenario('dialogue-sprite-loading-18s', { spriteDelay: 18000, dialogueAt: 1000 });
  await scenario('dialogue-placeholder-manifest-9s', { manifestDelay: 9000, dialogueAt: 1000, keys: ['tmac', 'nash'] });
  await scenario('HTTP-failure-retry', { failSprite: 1, failManifest: 1, repeat: true });
  await scenario('exhausted-cache-recovery', { failSprite: 3, failManifest: 3, exhausted: 2, repeat: true });
  await scenario('decode-failure-retry', { failDecode: 3 });
  await scenario('gordon-risacher-long-walk', { keys: ['gordon', 'risacher'], repeat: true });
  await scenario('suspended-until-18s', { unlockAt: 18000 });
  await scenario('resume-rejected-until-gesture', { unlockAt: 18000, resumeReject: true });
  await scenario('suspended-forever-no-gesture', { unlockAt: Infinity, fallback: true });
  await scenario('ended-never-resolves', { noEnded: true });
  await scenario('manifest-never-resolves', { hangManifest: true, fallback: true });
  await scenario('sprite-never-resolves', { hangSprite: true, fallback: true });
  await scenario('all-retries-exhausted', { failSprite: Infinity, failManifest: Infinity, fallback: true });
  await scenario('Yao and Hakeem share a walk-in', { sharedWalk: true, keys: ['yao', 'hakeem'] });
  await scenario('Wilt and Mutombo share a walk-in', { sharedWalk: true, keys: ['wilt', 'mutombo'] });
  await scenario('3V3 shared walk-in', { sharedWalk: true, mode: 't3', keys: ['hakeem','bird','wade','yao','payton','mcconnell'] });
  await scenario('Jordan and Yao with independent entrances', { keys: ['jordan', 'yao'] });
  await scenario('3V3 base voices', { mode: 't3', keys: ['jordan','kareem','wade','hakeem','bird','magicjohnson'] });
  await scenario('muted-voice-volume', { muted: true });
  await scenario('voices-off-manifest-18s', { voicesOff: true, manifestDelay: 18000 });
  await scenario('voices-off-manifest-never-resolves', { voicesOff: true, hangManifest: true });
  await scenario('sfx-off-manifest-never-resolves', { sfxOff: true, hangManifest: true });
  await scenario('3V3 muted entrance', { mode: 't3', voicesOff: true, hangManifest: true });
  await scenario('3V3 timed entrance reads two lines before full sprites', { mode: 't3', rangeDelay: 250, spriteDelay: 12000,
    keys: ['kat', 'reaves', 'white', 'kessler', 'zion', 'herb'] });
  await scenario('3V3 cold subtitles before voice', { mode: 't3', checkCaption: true, spriteDelay: 9000, dialogueAt: 1000 });
  await scenario('3V3 controller only before browser activation', { mode: 't3', checkCaption: true, controllerOnly: true, unlockAt: Infinity, fallback: true });
  await scenario('Chrome resume promise stays pending until gesture', { mode: 't3', unlockAt: 6500, resumePending: true });
  await scenario('hidden-tab-resume', { hiddenAt: 1000, fallback: true });
  await onlineScenario('negative', { old: true });
  await onlineScenario('completion');
  await onlineScenario('3V3 six speakers', { mode: 't3' });
  await onlineScenario('3V3 skip during pending entry voice', { mode: 't3', skip: 'Escape', skipAt: 2500 });
  await onlineScenario('intro-off', { introOff: true });
  await onlineScenario('intro-off-3V3', { introOff: true, mode: 't3' });
  await onlineScenario('legacy', { noAck: true });
  for (const skip of ['Escape', 'PadStart']) await onlineScenario('skip', { skip });
  await onlineScenario('skip-during-wait', { skip: 'pointer', skipWait: true });
  for (const skip of ['talk-touch', 'talk-mouse']) await onlineScenario('talk-override', { skip, skipWait: true });
  await onlineScenario('disconnect', { disconnect: true });
  await onlineScenario('all-guests', { extraGuest: true });
  await guestCompletion();
})().catch(e => { console.error(e); process.exitCode = 1; });
