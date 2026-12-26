// 用比赛真正的要球和客户端绘制入口验声。小目录固定选句预期，所有比较都取磁盘上的真实 MP3 帧。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { load } = require('./replay-record.cjs');
const PH = load(null, () => 0.42), { game, T3 } = PH, { G, t5: A } = game, { T } = T3;
const file = f => fs.readFileSync(path.join(__dirname, '..', f)), manifest = JSON.parse(file('vo/manifest.json'));
const V = manifest.voices, neutral = V.gobert.pick.lines.roll, star = V.curry.court;
const release = JSON.parse(file('vo/requests/catalog.json')), sig = release.stars.curry.call[0], alt = release.clips[sig];
const sw = release.stars.bam.switch[0], switchLine = release.clips[sw];
const reply = release.shared.passReply[0], replyLine = release.clips[reply];
const outcomeKinds = ['contestStop', 'bodyHold', 'bodyDrive'];
const reactions = [['bam', 'contestStop'], ['luka', 'bodyHold'], ['pjw', 'bodyDrive']].map(([key, kind]) => [key, kind, release.stars[key][kind][0]]);
const book = {
  clips: { [sig]: alt, [sw]: switchLine, [reply]: replyLine },
  stars: { curry: { call: [sig], corner: [star.lines.corner.f] }, bam: { switch: [sw] } },
  outcomes: release.outcomes,
  shared: { call: [neutral.f], open: [V.durant.court.lines.open.f], roll: [neutral.f], screenReady: [V.durant.court.lines.screen.f], passReply: [reply] }
};
for (const [key, g] of Object.entries(release.stars)) for (const kind of outcomeKinds) {
  if (g[kind]) (book.stars[key] ||= {})[kind] = g[kind];
  for (const id of g[kind] || []) if (release.clips[id]) book.clips[id] = release.clips[id];
}
for (const g of Object.values(book.outcomes)) for (const id of Object.values(g).flat()) book.clips[id] = release.clips[id];
const bytes = (pack, row) => file('vo/' + pack.s).subarray(row.o * 120, (row.o + row.n) * 120);
let at = 10;
function scene(cpuId, caller = 'curry') {
  T3.stop(); game.seed(7);
  T3.start({ slots: ['jokic', caller, 'gp2', 'lebron', 'durant', 'giannis'].map((arch, i) => ({ arch, role: i === cpuId ? 'cpu' : 'human' })),
    local: cpuId === 0 ? 1 : 0, replay: false, clock: 24 });
  const [h, s, mate, d, weak, help] = G.players;
  Object.assign(G, { time: at += 2, intro: null, phase: 'live', off: 0, needClear: false, shotClock: 18 });
  G.players.forEach((p, i) => Object.assign(p, { x: [0, 6.96, -6, -6, -6.3, -7][i], y: [4.8, 11.9, 8, 5, 7, 11][i],
    z: 0, hasBall: i === 0, vx: 0, vy: 0, speed: 0, stun: 0, cd: 0, action: null }));
  Object.assign(G.ball, { x: h.x, y: h.y, z: 1.1, state: 'held', holder: h.id, dead: false });
  Object.assign(T, { acquired: G.time - 2, nextPass: 0, callAt: 0, nextPick: 99, defTeam: 1, marks: new Map([[d, h], [weak, s], [help, mate]]) });
  return { h, s, mate, weak };
}
const tick = p => T3.tick(1 / 60, p ? { [p.id]: { ...A.zeroInp(), k3: { A: true } } } : {});
let time = 0, freeRodman;
const played = [], decoded = [], oscillators = [], ticks = new Map(), flush = () => new Promise(setImmediate);
const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
const node = props => ({ ...props, connect(next) { return next; } });
class AudioContext {
  state = 'running'; currentTime = 1; sampleRate = 24000;
  createGain() { return node({ gain: param() }); }
  createBuffer() { return { getChannelData: () => new Float32Array(24000) }; }
  createBiquadFilter() { return node({ Q: {}, frequency: param() }); }
  createOscillator() { return node({ frequency: param(), start() { oscillators.push(this); }, stop() {} }); }
  createBufferSource() { return node({ start() { if (this.buffer.data) played.push(this); }, stop() { this.stopped = true; this.onended?.(); } }); }
  decodeAudioData(bytes, done) { const data = Buffer.from(bytes); decoded.push(data); done({ data, duration: bytes.byteLength / 5000 }); }
}
const ctx = vm.createContext({ AudioContext, performance: { now: () => time },
  setTimeout(fn, ms) { ticks.set(fn, time + ms); return fn; }, clearTimeout(fn) { ticks.delete(fn); },
  fetch: async url => {
    const f = url.split('?')[0];
    if (f === 'vo/manifest.json' || f === 'vo/requests/catalog.json') return { ok: true, json: async () => f === 'vo/manifest.json' ? manifest : book };
    if (f === 'vo/' + V.rodman.court.s && !freeRodman) await new Promise(ok => { freeRodman = ok; });
    const data = file(f);
    return { ok: true, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
  }
});
ctx.window = ctx; ctx.PH = { game, T3, T5: PH.T5, PT: PH.PT, render5: PH.render5 };
vm.runInContext(file('js/audio.js').toString(), ctx);
const client = file('js/main.js').toString();
Object.assign(ctx, { G, screen: 'play', paused: false, localSlot: 0 });
vm.runInContext(client.slice(client.indexOf('  let heardTeam'), client.indexOf('  function draw(dt)')), ctx);
const frame = () => vm.runInContext('playTeamAsk()', ctx);
const next = (kind, from) => { G.time += 0.02; G.teamAsk = { kind, from, to: 0, at: G.time }; };
function wait(ms) {
  time += ms;
  for (const [f, when] of ticks) if (when <= time) { ticks.delete(f); f(); }
}
const last = () => played.at(-1);
async function expectLine(pack, row, msg) {
  const n = played.length;
  frame(); frame(); await flush();
  assert.equal(played.length, n + 1, msg + '（只出声一次）');
  assert.deepEqual(last().buffer.data, bytes(pack, row), msg);
}
(async () => {
  const audio = ctx.PH.audio;
  await audio.warmPickVoices(['curry', 'lebron']);
  assert.equal(played.length, 0);
  assert(decoded.some(b => b.equals(bytes(V.gobert.pick, neutral))), '通用口令也在入场前预解码');
  {
    const { s } = scene(1); s.m3 = { m: 'spot', at: G.time }; tick();
    const c = T3.teamAskFor(G, 0);
    assert.equal(c?.kind, 'corner'); assert.equal(c.from, s.id); assert.equal(T3.teamAskFor(G, 2), c);
    tick(); assert.equal(G.teamAsk, c); assert.equal(T3.teamAskFor(G, 3), null);
    assert.equal(T3.teamAskFor({ ...G, time: c.at + 1 }, 0, true), null);
    await expectLine(star, star.lines.corner, '真正的电脑底角机会播库里的位置词'); last().onended();
  }
  {
    const { h, s } = scene(0); ctx.localSlot = s.id; tick(s);
    assert.equal(G.ball.state, 'pass'); assert.equal(T.pass.to, s); assert.equal(T.pass.from, h);
    assert(G.teamAsk.answered); assert.equal(T3.teamAskFor(G, s.id), null, '已经出球，画面提示收起');
    assert.equal(T3.teamAskFor(G, s.id, true), G.teamAsk, '同一拍电脑真的传球，仍保留起声机会');
    assert.equal(T3.teamAskFor({ ...G, time: G.time + 0.4 }, s.id, true), null);
    await expectLine(star, star.lines.corner, '真人库里要球获应答时仍听到对应位置的专属录音');
    const askVoice = last(), before = played.length;
    assert.equal(G.courtTalk[0], null, '收球时没有答话');
    for (let i = 0; i < 20 && !G.courtTalk[0]; i++) tick();
    assert.equal(A.courtTalkFor(G, s.id)?.kind, 'passReply', '真正传给刚开口的球员才答话');
    assert.equal(A.courtTalkFor(G, 3), null);
    frame(); await flush(); assert.equal(played.length, before); assert(!askVoice.stopped, '回应等要球者说完');
    askVoice.onended();
    await expectLine(replyLine, replyLine, '传球人用真实短音频接话');
    last().onended();
  }
  {
    const { s, weak } = scene(-1); ctx.localSlot = 0;
    Object.assign(s, { x: 3.8, y: 7 }); Object.assign(weak, { x: 4.1, y: 7 });
    tick(s); await expectLine(alt, alt, '手动要球被贴防时选库里的招牌接应词，不冒称空位'); last().onended();
  }
  for (const [pack, row] of [[star, star.lines.seal], [alt, alt]]) {
    const { s } = scene(1);
    Object.assign(s, { x: 1, y: 10.8 }); tick(); assert.equal(G.teamAsk?.kind, 'seal');
    await expectLine(pack, row, '自然内线要位缺专项梗时，本人的位置词和招牌要球词都能轮到'); last().onended();
  }
  {
    const { mate } = scene(-1);
    tick(mate); await expectLine(V.gobert.pick, neutral, '没有专属词的真人在贴防下能说出完整通用要球短句'); last().onended();
  }
  for (const kind of ['pickComing', 'pop']) {
    next(kind, 1); await expectLine(star, star.lines[kind], '库里' + kind + '用他的真实 MP3');
  }
  assert(played.at(-2).stopped, '同一人的外弹能接替行动已结束的来挡语音');
  const ai = last();
  next('call', 2); await expectLine(V.gobert.pick, neutral, '手动要球会及时接替 AI 的语音');
  assert(ai.stopped);
  let n = played.length;
  next('call', 2); frame(); await flush(); assert.equal(played.length, n); assert(!last().stopped, '同一人连按不打断第一句');
  next('open', 1); frame(); await flush(); assert.equal(played.length, n); assert(!last().stopped, '电脑插话不打断手动语音');
  last().onended();
  G.players[1].arch = game.ARCH.rodman;
  next('roll', 1); frame(); await flush(); assert.equal(typeof freeRodman, 'function');
  wait(349); await flush(); assert.equal(played.length, n);
  wait(2); await flush(); assert.equal(played.length, n + 1);
  assert.deepEqual(last().buffer.data, bytes(V.gobert.pick, neutral), '冷加载 350 毫秒后换已到的请求录音');
  freeRodman(); await flush(); assert.equal(played.length, n + 1, '迟到的专属词不叠播'); last().onended();
  n = played.length;
  ctx.localSlot = 3; next('call', 2); frame(); await flush(); assert.equal(played.length, n);
  ctx.localSlot = 0;
  for (const toggle of [audio.setCall, audio.setVo, audio.setSfx]) {
    toggle(false); next('call', 2); frame(); await flush(); toggle(true); assert.equal(played.length, n);
  }
  ctx.paused = true; next('call', 2); frame(); ctx.paused = false; frame(); await flush(); assert.equal(played.length, n);
  {
    const { s } = scene(1); ctx.localSlot = 0;
    next('pickComing', 1); await expectLine(star, star.lines.pickComing, '挡拆开始报来挡');
    const coming = last(), before = played.length;
    s.screen3 = true; next('screenReady', 1); frame(); await flush();
    assert.equal(played.length, before); assert(!coming.stopped, '站稳口令等前一句说完');
    coming.onended();
    await expectLine(star, star.lines.screen, '仍站稳就用库里原来的挡好了');
    const ready = last();
    s.screen3 = false; next('pop', 1); await expectLine(star, star.lines.pop, '拆开后的外弹优先于站稳提示');
    assert(ready.stopped); last().onended();

    next('pickComing', 1); await expectLine(star, star.lines.pickComing, '下一次挡拆');
    s.screen3 = true; next('screenReady', 1); frame();
    s.screen3 = false; next('roll', 1); await expectLine(star, star.lines.roll, '人已顺下就跳过等待中的站稳提示');
    last().onended();
  }
  {
    scene(-1); const [h, s, , d, , big] = G.players;
    big.arch = game.ARCH.bam; big.opp = h; d.opp = s;
    const swap = () => { G.defCall = { kind: 'switch', from: big.id, to: d.id, marks: [h.id, s.id], at: G.time += .02 }; };
    swap(); const before = played.length;
    frame(); await flush(); assert.equal(played.length, before);
    ctx.localSlot = d.id;
    G.replay = {}; frame(); G.replay = null; frame(); await flush();
    assert.equal(played.length, before, '回放结束不补播当时的交接口令');
    swap(); await expectLine(switchLine, switchLine, '换防方听到阿德巴约自己的短句'); last().onended();
    ctx.localSlot = 0;
  }
  {
    scene(-1); audio.setCall(false);
    await audio.warmOutcomeVoices(reactions.map(([key]) => key));
    for (const [key, kind, id] of reactions) {
      const before = played.length, clip = book.clips[id];
      assert(audio.vo(key, kind), '球员反应不随要球开关关闭');
      await flush(); assert.equal(played.length, before + 1);
      assert.deepEqual(last().buffer.data, bytes(clip, clip), '播放正确球员的防守或对抗录音');
      assert.equal(audio.vo('bam', 'contestStop'), null, '同一时间不打断正在说的反应');
      last().onended();
    }
    const roster = Object.keys(game.ARCH), unrecorded = new Set();
    // 名单补齐后，仍用没有个人录音的临时键验证固定音色和投失兜底。
    const noPack = ['fixture_alpha', 'fixture_beta', 'fixture_gamma'];
    assert(noPack.every(k => !V[k]));
    for (const key of roster.concat(noPack)) {
      let cast = V[key]?.voice || (key === 'wade' ? V.dwade.voice : null);
      for (const kind of [...outcomeKinds, 'miss']) {
        const before = played.length, row = audio.vo(key, kind);
        assert(row, key + ' / ' + kind + ' has an audible line');
        cast ||= book.clips[row.f]?.voice;
        if (kind === 'miss' && V[key]?.lines.miss?.length) {
          assert(V[key].lines.miss.some(it => it.f === row.f), key + ' plays its own miss');
        } else if (kind === 'miss' && V[key] && !book.clips[row.f]) {
          assert.equal(row.f, audio.voLine(key, 'miss', 0)?.f, key + ' uses its assigned miss');
        } else {
          const eligible = release.stars[key]?.[kind] || book.outcomes[cast]?.[kind];
          assert(eligible?.includes(row.f), key + ' uses the same cast for every outcome and prefers its signature');
        }
        await flush();
        assert.equal(played.length, before + 1, key + ' / ' + kind + ' played');
        audio.voStop();
      }
      if (!V[key]) unrecorded.add(cast);
    }
    assert(unrecorded.size > 1, '球员没有专属包也有多种固定声音');
    console.log('PASS: all ' + roster.length + ' players audibly resolve every shot and contact outcome.');
    G.replay = {};
    assert.equal(audio.vo('bam', 'contestStop'), null, '精彩回放不再播实况反应');
    G.replay = null;
    audio.setCall(true);
  }
  G.players[1].arch = game.ARCH.lebron;
  assert(audio.vo('curry', 'taunt', 'pri')); await flush(); const chatter = last(), earlierDecoded = decoded.length;
  audio.vo('curry', 'dom', 'q');
  next('roll', 1); await expectLine(V.lebron.court, V.lebron.court.lines.roll, '赛中闲话让位给詹姆斯顺下录音');
  assert.equal(decoded.length, earlierDecoded); assert(chatter.stopped && !ticks.size);
  assert.equal(audio.vo('curry', 'taunt', 'pri'), null);
  const talking = last(); assert(audio.vo('curry', 'foulShot', 'pri')); await flush(); const foul = last();
  assert.notEqual(foul, talking); assert(talking.stopped);
  next('pop', 1); frame(); await flush(); assert.equal(last(), foul); assert(!foul.stopped);
  assert.equal(audio.vo('bam', 'contestStop'), null, '判罚语音优先于防成反应');
  {
    audio.voStop();
    const { h, s } = scene(1); ctx.localSlot = 0;
    for (const p of G.players) p.ctrl = 'cpu';
    next('pickComing', 1);
    assert.equal(T3.teamAskFor(G, 0, true), null, '普通电脑对局保持安静');
    T.manager = {};
    assert.equal(T3.teamAskFor(G, 0), null, '经理人不显示操作提示');
    assert.equal(T3.teamAskFor(G, 3, true), null, '不监听对方球员');
    assert.equal(T3.teamAskFor({...G}, 0, true), null, '回放快照不放行');
    await expectLine(star, star.lines.pickComing, '经理人听到我方挡拆口令');
    last().onended();
    G.teamAsk = null;
    Object.assign(G.ball,{state:'pass',lastTouch:h.id});
    assert(A.courtTalk('passReply',h,s));
    assert.equal(A.courtTalkFor(G, 0)?.kind,'passReply');
    assert.equal(A.courtTalkFor(G, 3),null);
    await expectLine(replyLine, replyLine, '经理人听到我方传球应答');
    last().onended();
    G.off=1; h.opp=G.players[4]; s.opp=G.players[3];
    G.defCall={kind:'switch',from:h.id,to:s.id,marks:[4,3],at:G.time};
    assert.equal(T3.defCallFor(G,0),G.defCall);
    T.manager=null;
    assert.equal(T3.defCallFor(G,0),null);
    assert.equal(A.courtTalkFor(G,0),null);
  }
  assert.equal(oscillators.length, 0, '所有要球都不触发合成声');
  console.log('PASS: live 3V3 requests use real recordings; screen and switch routing, no stale playback, and action priority.');
})().catch(err => { console.error(err); process.exitCode = 1; });
