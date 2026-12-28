// node qa/bank-angle.cjs。浏览器先加载 winning-shot-slow.cjs，再调 BankAngleQA.run(PH, WinningShotQA)。
(() => {
  const check = (ok, note) => { if (!ok) throw Error(note); };
  const near = (x, y) => Math.abs(x - y) < 1e-7;
  // 只替换离手瞬间的骨架球心，出手判定、飞行、反弹和计分全部走比赛代码。
  function release(PH, fixture, x, y, seed, error, body = .213, mode = 'ordinary') {
    const { G, p, A, tick } = fixture.stage(PH, mode, seed), b = G.ball;
    Object.assign(p, { x: body, y: 10.68, vx: 0, vy: 3, speed: 3, face: Math.PI / 2 });
    Object.assign(b, { x: p.x, y: p.y, z: 1 });
    PH.game._dbg.startFinish(p, { ...A.zeroInp(), a1: true }, 'lay', 'a1');
    const a = p.action;
    Object.assign(a, { v: 'normal', sty: 'glass', cv: false, inSteps: false, t: a.ideal });
    p.z = .879;
    const { rig, dishRig } = PH;
    const place = fn => (...args) => {
      const pose = fn(...args);
      return args[0] === p ? { ...pose, ball: [x, y, 2.91] } : pose;
    };
    PH.rig = place(rig); PH.dishRig = place(dishRig);
    try { PH.game._dbg.releaseShot(p, error, 'lay'); }
    finally { PH.rig = rig; PH.dishRig = dishRig; }
    check(b.shot && near(b.x, x) && near(b.y, y), '没有从指定球心离手');
    return { G, b, s: b.shot, tick };
  }

  function run(PH, fixture) {
    const { HOOP: H, BOARD_Y, BALL_R } = PH.render, plane = BOARD_Y - BALL_R;
    let made = 0, missed = 0, direct = 0, nearest = Infinity, last;
    // 经理人录像约 236.93 秒，身体在右，球已经从左手侧离开。另两球分别是正面和真侧面。
    const cases = [[-.104, 10.814], [0, 10.9], [.013, 11.278], [.525, 12.226],
      [1.86, 11.1], [1.52, 12.48], [2.7, 12.53], [.4, 12.665], [-.7, 12.87]];
    for (const [px, y] of cases) for (const [seed, error] of [[1, 0], [3, .8]]) {
      let opposite;
      for (const sign of [1, -1]) {
        const x = sign * px;
        const { G, b, s, tick } = release(PH, fixture, x, y, seed, error);
        check(s.made === (error === 0), '固定种子命中结果改变');
        const m = s.mk, bank = m?.ty === 'bank';
        if (y >= plane - 1e-6 || Math.abs(x) > 2) {
          check(!bank && (s.made ? !m : m.ty === 'front'), '不可达的板面仍在反弹');
          direct++;
        } else {
          check(bank, '合法打板被取消');
          const [gx, gy] = m.p0, [tx, ty] = m.seg[0][0];
          check(near(gy, plane) && Math.abs(gx) <= .9, '触板点超界');
          check(near((gx - x) / (gy - y), (tx - gx) / (gy - ty)), '反射角错误');
          if (sign === 1) opposite = -gx;
          else check(near(gx, opposite), '镜像出手落点不对称');
          if (Math.abs(x) < .12) check(Math.abs(gx) < .02, '正面球打到侧边');
          else check(gx * x > 0 && Math.abs(gx) > .15, '斜侧出手丢失同侧落点');
          if (s.made) made++; else missed++;
          if (x === -.104 && s.made) last = gx;
        }
        let contact = 0;
        for (let i = 0; i < 120 && b.state === 'shot'; i++) {
          tick();
          if (!bank || b.state !== 'shot') continue;
          if (near(b.y, plane)) {
            contact++;
            check(near(b.x, m.p0[0]) && near(b.z, m.p0[2]), '跨帧跳过触板点');
          }
          if (contact) {
            check(b.vy < 0 && b.y <= plane, '触板后没有按反弹方向更新速度');
            if (s.made) nearest = Math.min(nearest, Math.hypot(Math.hypot(b.x - H.x, b.y - H.y) - .23, b.z - H.z));
          }
        }
        check(contact === Number(bank) && b.state !== 'shot', '重复碰板或结算未结束');
        check(G.score[0] === (s.made ? 7 : 5), '计分不符');
      }
    }
    check(nearest >= BALL_R, '侧板反弹穿过筐沿');
    for (const side of [-1, 1]) {
      const { G, tick, p } = fixture.stage(PH, 'ordinary', 3);
      p.hasBall = false;
      const b = G.ball;
      Object.assign(b, { state: 'loose', holder: -1, x: .1, y: plane + side * .025, z: 3.5, vx: 2, vy: 3, vz: 0 });
      tick();
      if (side < 0) check(near(b.y, plane) && near(b.x, .1 + .05 / 3) && b.vy < 0, '未按实际穿越时刻碰板');
      else check(b.y > plane && b.vy > 0, '板后的散球被拉回');
    }
    for (const body of [-.213, .213]) {
      const { s } = release(PH, fixture, -.104, 10.814, 1, 0, body, 't3');
      check(s.made && near(s.mk?.p0[0], last), '三人场改站位不应改变同一离手点的落点');
    }
    return { made, missed, direct, last, nearest };
  }
  if (typeof module === 'object') module.exports = { release, run };
  else window.BankAngleQA = { release, run };
})();
if (typeof require === 'function' && require.main === module)
  console.log('PASS', module.exports.run(require('./replay-record.cjs').load(), require('./winning-shot-slow.cjs')));
