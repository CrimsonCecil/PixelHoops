window.PH = window.PH || {};
(function () {
  // 每人一个主打法。个人效果由比赛引擎共用，团队赛指 3V3 和 5V5。
  const types = {
    allstar: { name: '全能明星', desc: '体力不足时，能力衰减减半', pixels: ['...#...', '..###..', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'] },
    sniper: { name: '三分射手', desc: '拿球后 0.6 秒内起手，三分绿区 +8%。团队赛偏好跑空位接球', pixels: ['.#####.', '.....##', '.....##', '..####.', '.....##', '.....##', '.#####.'] },
    creator: { name: '持球射手', desc: '持球招式后 0.9 秒内，中远投所受干扰 −8%', pixels: ['..#.#..', '.#####.', '##...##', '#..#..#', '##...##', '.#####.', '..#.#..'] },
    slasher: { name: '突破手', desc: '持球启动加速度 +6%，对抗终结更强', pixels: ['...###.', '..###..', '.###...', '#######', '...###.', '..###..', '.###...'] },
    playmaker: { name: '组织大师', desc: '运球招式冷却 −10%。团队赛接他传球 1 秒内起手，投篮和上篮命中倍率 ×1.03', pixels: ['...#...', '...##..', '...###.', '#######', '...###.', '...##..', '...#...'] },
    post: { name: '低位背打', desc: '背打顶人更有力。团队赛倾向低位要球', pixels: ['.#.#.#.', '.#####.', '.#####.', '######.', '#######', '.#####.', '..###..'] },
    pointC: { name: '策应中锋', desc: '距筐 4 到 7 米中投绿区 +5%。团队赛高位传球更难被截', pixels: ['#..#..#', '.#.#.#.', '..###..', '#######', '..###..', '.#.#.#.', '#..#..#'] },
    rim: { name: '护框者', desc: '距筐 3.5 米内，防守移速 +4%，加速度 +10%', pixels: ['.#####.', '##...##', '#.....#', '#.....#', '.#...#.', '..#.#..', '...#...'] },
    lockdown: { name: '防守大闸', desc: '防守横移 +5%，更难被运球晃倒。团队赛自动对位优先盯防强手', pixels: ['..###..', '.##.##.', '.#...#.', '.#####.', '.##.##.', '.##.##.', '.#####.'] },
    threeD: { name: '3D 侧翼', desc: '防守回位加速度 +6%，底角三分绿区 +5%', pixels: ['###.##.', '..#.#.#', '.##.#.#', '..#.#.#', '###.##.', '.......', '#######'] },
    stretch: { name: '空间型内线', desc: '跳投免受大个出手点的额外封盖惩罚，三分绿区 +5%。团队赛挡拆后偏好外弹', pixels: ['#######', '#.....#', '#.###.#', '#.#.#.#', '#.###.#', '#.....#', '#######'] },
    glass: { name: '篮板怪', desc: '抢投篮篮板范围 +0.3 米。团队赛电脑会主动冲抢前场篮板', pixels: ['..###..', '.#####.', '..###..', '.......', '#.....#', '##...##', '.#####.'] },
    lob: { name: '空接终结者', desc: '补扣范围 +0.3 米，站扣和前场板要求降低。团队赛偏好顺下，空接窗口更宽', pixels: ['..###..', '..###..', '.......', '...#...', '..###..', '.#.#.#.', '...#...'] },
    twoway: { name: '锋线攻防', desc: '防守投篮时，内外线干扰都按内防和外防中较高的一项计算', pixels: ['..#.#..', '.##.##.', '#######', '.##.##.', '..#.#..', '.......', '.......'] }
  };
  // 接投射手仍共用接球时钟和动作包，卡面与比赛读取同一个主攻区域。
  types.sniper.mid = { name:'跑动中投', desc:'拿球后 0.6 秒内起手，中投绿区 +8%。团队赛偏好跑到肘区接球' };
  const SIZE = 13;
  function score(a) {
    const r = (k, d) => Number.isFinite(a[k]) ? Math.max(0, Math.min(1, a[k])) : (d == null ? 0 : d);
    const h = a.h || 2, pos = a.pos || '', big = h >= 2.06, guard = /后卫/.test(pos), ctr = /中锋/.test(pos), inner = /中锋|大前/.test(pos), fwd = !guard && !inner;
    const R5 = PH.R5, row = R5 && R5.P && R5.P[a.key], pass = row ? (row[0] + row[1] + row[2]) / 300 : 0.55 + 0.35 * r('hnd') - 0.2;
    const shoot = (r('three') + r('mid')) / 2, inside = Math.max(r('lay'), r('dunk')), hk = Math.max(r('hook'), r('fade'));
    return {
      sniper: r('three') * 0.9 + r('mid') * 0.1 - 0.4 * Math.max(0, r('hnd') - 0.75) - 0.02 - (inner ? 0.1 : 0),
      creator: shoot * 0.55 + r('hnd') * 0.35 + r('fade') * 0.1 - 0.05 * pass - (inner ? 0.15 : 0),
      slasher: inside * 0.45 + r('spdB', r('spd')) * 0.2 + r('acc') * 0.25 + r('leap', r('vert')) * 0.1 - 0.03 - (ctr ? 0.15 : 0) - 0.1 * Math.max(0, shoot - 0.8),
      playmaker: r('hnd') * 0.4 + pass * 0.55 + (guard ? 0.04 : -0.2) - 0.04,
      post: r('str') * 0.3 + r('post') * 0.4 + hk * 0.15 + r('close') * 0.15 + (big ? 0.03 : -0.2),
      pointC: inner ? r('hnd') * 0.3 + pass * 0.5 + r('post') * 0.1 + r('mid') * 0.1 + 0.05 : 0,
      rim: r('blk') * 0.55 + r('intD') * 0.3 + Math.max(0, Math.min(1, (h - 1.8) / 0.35)) * 0.15 + (big ? 0.02 : -0.2) - (ctr ? 0 : 0.04),
      lockdown: r('def') * 0.45 + r('lat', r('def')) * 0.3 + r('stl') * 0.25 + 0.01 - 0.1 * Math.max(0, shoot - 0.8),
      threeD: Math.min(r('three'), r('def')) * 0.8 + 0.1 * r('lat', r('def')) + 0.1 * r('three') + (inner ? -0.1 : 0.06) - 0.2 * Math.max(0, r('hnd') - 0.8) - 0.2 * Math.max(0, inside - 0.82),
      stretch: inner && big ? r('three') * 0.65 + r('blk') * 0.1 + r('str') * 0.15 + r('intD') * 0.1 + 0.03 : 0,
      glass: (r('oreb') * 0.45 + r('dreb') * 0.35 + r('str') * 0.2) + (big || (inner && r('oreb') >= 0.95 && r('dreb') >= 0.95) ? 0.04 : -0.1) - 0.15 * shoot,
      lob: r('dunk') * 0.35 + r('leap', r('vert')) * 0.25 + r('sdunk') * 0.2 + r('rej', r('vert')) * 0.2 + (big ? 0.1 : -0.15) - 0.3 * r('three') - 0.4 * Math.max(0, r('hnd') - 0.65),
      twoway: fwd ? (r('def') + r('intD')) * 0.22 + (shoot + inside) * 0.22 + r('hnd') * 0.08 + 0.07 : 0
    };
  }
  function of(a) {
    if (!a || typeof a !== 'object') return null;
    if (Object.prototype.hasOwnProperty.call(a, 'ptype')) return a.ptype;
    const r = (k) => Number.isFinite(a[k]) ? Math.max(0, Math.min(1, a[k])) : 0;
    const shoot = (r('three') + r('mid')) / 2, inside = Math.max(r('lay'), r('dunk'));
    let id;
    if (Object.hasOwn(types, a.roleType)) id = a.roleType;
    else if (a.ovr >= 94 && shoot >= 0.76 && inside >= 0.87 && r('hnd') >= 0.84 && r('def') >= 0.62 && (shoot + inside + r('hnd') + r('def')) / 4 >= 0.83) id = 'allstar';
    else { const s = score(a); id = Object.keys(s).reduce((best, k) => s[k] > s[best] ? k : best, 'sniper'); }
    const t = id === 'sniper' && a.catchZone === 'mid' ? types.sniper.mid : types[id];
    a.ptype = { id: id, name: t.name, desc: t.desc, col: '#fff9e8' };
    return a.ptype;
  }
  // size：13（默认）/ 11 / 9（9 只留深色外框）；7×7 图案居中
  function draw(ctx, id, x, y, size = SIZE) {
    const t = types[id]; if (!t) return 0;
    x = Math.round(x); y = Math.round(y);
    const h = (size - 1) / 2, o = (size - 7) / 2, lite = size >= 11;
    ctx.save();
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      const hex = Math.max(Math.abs(c - h), Math.abs(r - h) + Math.abs(c - h) * 0.5);
      if (hex > h) continue;
      ctx.fillStyle = hex > h - 1 ? '#15101f' : lite && hex > h - 2 ? '#b9c4d0' : '#202334';
      ctx.fillRect(x + c, y + r, 1, 1);
    }
    ctx.fillStyle = '#fff9e8';
    t.pixels.forEach((row, r) => { for (let c = 0; c < row.length; c++) if (row[c] === '#') ctx.fillRect(x + c + o, y + r + o, 1, 1); });
    ctx.restore();
    return size;
  }
  PH.PT = { of: of, draw: draw, SIZE: SIZE, types: types, score: score };
})();
