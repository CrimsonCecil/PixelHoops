// 右杆同手斜前。记录实际球位、骨骼手、音效、位移与收招后的第一帧，避免仅检验动作名称。
// 浏览器先加载 qa/spin-footwork.cjs，再执行 MotionHandles.run(PH, SpinReview.stage)。
(function (root) {
  function run(PH, stage) {
    const gm = PH.game, assert = (ok, msg) => { if (!ok) throw Error(msg); };
    const roster = {}, clips = {};
    let played = 0;
    function play(key, hand, hz, gap = 4, angle = 0, phase = 1.4) {
      const { p, d, tick, start, G } = stage(PH, key, { stick: hand * 45, gap, angle, hand, dt: 1/hz });
      const b = G.ball, x0 = p.x, y0 = p.y, sound = [], id = [key, hand, hz, gap, angle, phase].join('/');
      // 起招前既可能在手边，也可能刚拍地。保留防守人，完整模拟身体接触。
      d.stun = 0; p.handX = hand * .33; p.drib = phase;
      Object.assign(b, { x: p.x + p.handX, y: p.y + .34, z: .13 + .65 * Math.sin(phase) });
      gm.setAudioSink((type, name) => { if (type === 'play' && name === 'bounce') sound.push(b.z); });
      const a = start();
      assert(a.kind === 'inout' && a.h0 === hand && a.h1 === hand, id + ' 同手斜前');
      const style = a.inout;
      let peak = 0, lean = 0, hit, offset, toward, last, catchGap, frames = 0, low = 9;
      while (p.action === a && ++frames < 150) {
        const u = a.t / a.T, dx = b.x - p.x, dy = b.y - p.y;
        assert(p.hasBall && b.holder === p.id && p.hand === hand && a.inout === style, id + ' 不换手、不中途换招');
        if (u > .19 && u < .41) { peak = Math.max(peak, b.z); lean = p.pose.lean; }
        if (b.z < low) {
          low = b.z; hit = u;
          offset = hand * (dx * Math.sin(p.face) - dy * Math.cos(p.face));
          toward = dx * Math.cos(p.face) + dy * Math.sin(p.face);
        }
        const h = PH.dishRig(p)[hand > 0 ? 'handR' : 'handL'];
        catchGap = Math.hypot(h[0] - b.x, h[1] - b.y, h[2] - b.z);
        last = [b.x, b.y, b.z]; tick(false);
      }
      gm.setAudioSink(null);
      assert(frames < 150 && p.hasBall && b.state === 'held' && p.hand === hand, id + ' 原手控球收招');
      assert(sound.length === 1 && sound[0] === .13 && low === .13 && offset > .35, id + ' 外侧低拍一次且声画同步');
      assert(Math.abs(catchGap - PH.render.BALL_R) < .025, id + ' 回手时球面贴掌');
      const exit = Math.hypot(last[0]-b.x, last[1]-b.y, last[2]-b.z);
      assert(exit < .08 + 10/hz, id + ' 收招跳球 ' + exit);
      const distance = Math.hypot(p.x-x0, p.y-y0);
      assert(distance > .6 && p.hand === hand && (p.x-x0)*hand > 0 && p.y > y0, id + ' 斜前位移');
      played++;
      return { style, peak, lean, hit, toward, distance, catchGap, exit, duration: a.T };
    }
    for (const hz of [30, 60, 120]) for (const hand of [-1, 1]) {
      const snap = play('kyrie', hand, hz), lift = play('luka', hand, hz), sweep = play('joe', hand, hz);
      const guard = play('kyrie', hand, hz, 1.1), trail = play('kyrie', hand, hz, 1.1, 180);
      const lowStart = play('luka', hand, hz, 4, 0, 0);
      assert(snap.style === 'snap' && lift.style === 'lift' && sweep.style === 'sweep', '同一站位按球员分型');
      assert(lift.peak > snap.peak + .25 && snap.lean > sweep.lean + .08 && sweep.lean > lift.lean + .08, '实际抬球高度与俯身幅度');
      assert(lift.hit > snap.hit + .10 && lowStart.hit === lift.hit, '提肩后晚拍，起拍相位不改节奏');
      assert(guard.style === 'guard' && trail.style === 'snap' && guard.toward < snap.toward - .2, '同人换防守，贴身时回到髋侧，身后追防不改招');
      assert(guard.duration === snap.duration && Math.abs(trail.distance-snap.distance) < .02, '不改时长与无阻位移');
      if (hand === 1 && hz === 120) Object.assign(clips, { snap, lift, sweep, guard });
      const strong = stage(PH, 'lebron', { stick: hand * 45, hand, gap: 4, dt: 1/hz }).start();
      assert(strong.mv === 'shoulder' && !strong.inout, '力量包保留肩扛');
    }
    for (const arch of Object.values(gm.ARCH)) {
      const player = { arch, r: arch }, id = gm.dribbleSlot(player, 'FD');
      if (id !== 'inout') continue;
      const entry = gm.moveSet(player).mv.find(x => x[3] === id);
      assert(entry?.[1] && entry[6]?.includes('低拍护球'), '实际会内外晃的卡须展示对应说明 ' + arch.key);
      const note = entry[6].split('。')[0]; roster[note] = (roster[note] || 0) + 1;
    }
    assert(Object.keys(roster).length === 4, '全员内外晃分型不应趋同');
    return { played, roster, clips };
  }
  if (typeof module === 'object') {
    module.exports = { run };
    if (require.main === module) {
      const PH = require('./replay-record.cjs').load(undefined, undefined, true);
      const { played, roster, clips } = run(PH, require('./spin-footwork.cjs').stage);
      console.table(clips); console.log('PASS', played, roster);
    }
  } else root.MotionHandles = { run };
})(typeof window === 'undefined' ? globalThis : window);
