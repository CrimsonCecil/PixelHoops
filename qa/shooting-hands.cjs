// node qa/shooting-hands.cjs --all 逐张基础卡跑到离手。浏览器使用同一回合检查。
(function (root) {
  function run(PH, all = false) {
    const gm = PH.game, G = gm.G, A = gm.ARCH;
    const check = (ok, msg) => { if (!ok) throw Error(msg); };
    const distance = (u, v) => Math.hypot(...u.map((n, i) => n - v[i]));
    const pos = () => [G.ball.x, G.ball.y, G.ball.z];
    const left = ['harden','ginobili','kennard','conley','bensimmons','krismurray','gp2','russell','admiral',
      'hwillije02','hmullich01','hboshch01','hplumlma01','hthomptr01','y2013CLE_hthomptr01','y2023CHO_hplumlma01'];
    const right = ['knueppel','poole','hpaulch01','avdija','curry','wemby','shaq','hwillina01',
      'y2014CLE_hthomptr01','y2022CHO_hplumlma01'];
    for (const k of left.concat(right)) check(A[k]?.lefty === left.includes(k), k + ' 投篮手');
    const report = { left:0, right:0, editions:0, shots:0, ft:0, fake:0, gap:0, fakeSeam:0 };
    for (const a of Object.values(A)) report[a.lefty ? 'left' : 'right']++;
    if (all) {
      for (const id of PH.history.clubIds) for (const key of PH.history.eraRoster(id)) {
        const a = A[key], k = a.baseKey;
        const expect = k === 'hplumlma01' ? a.year >= 2023 : k === 'hthomptr01' ? a.year <= 2013 : A[k].lefty;
        check(a.lefty === expect, key + ' 赛季投篮手');
        report.editions++;
      }
    }
    function stage(key, hz) {
      gm.seed(7);
      gm.newGame({ mode:'2p', arch0:key, arch1:'gobert', target:9999 });
      const [p, d] = G.players, sign = A[key].lefty ? -1 : 1;
      check(p.arch.key === key && p.hand === sign, key + ' 初始控球');
      Object.assign(G, { phase:'live', needClear:false, off:0 });
      // 特意换到非投篮侧控球，验证举球和出手不跟着运球手切换。
      Object.assign(p, { x:0, y:7.4, face:Math.PI/2, hasBall:true, hand:-sign, handX:-sign*.33, drib:0 });
      d.off = true;
      Object.assign(G.ball, { state:'held', holder:0, dead:false, cT:0, x:p.x-sign*.3, y:p.y+.25, z:1 });
      const tick = a1 => gm.tick(1/hz, q => ({...gm.t5.zeroInp(), a1:q === p && a1}));
      return {p,tick,sign};
    }
    function checkHands(p, sign, key) {
      const k = PH.dishRig(p), main = sign > 0 ? k.handR : k.handL, guide = sign > 0 ? k.handL : k.handR;
      const target = main.map((n,i) => n*.86 + guide[i]*.14 + (i===2 ? .12 : 0));
      const gap = Math.max(distance(main,pos()),distance(guide,pos()));
      report.gap = Math.max(report.gap,gap);
      check(gap <= PH.render.BALL_R + 1e-6 && distance(target,pos()) < 1e-6, key + ' 手位 ' + gap);
      return target;
    }
    const keys = all ? Object.keys(A).concat(left.concat(right).filter(k=>A[k].edition)) : left.concat(right);
    for (const key of keys) {
      const {p, tick, sign} = stage(key, 30);
      gm._dbg.startShot(p, {...gm.t5.zeroInp(),a1:true}, 'a1','set');
      const a = p.action;
      check(a?.type === 'shot' && a.lefty === A[key].lefty, key + ' 起手');
      for (let i=0; i<60 && a.t+1/30<a.ideal; i++) tick(true);
      check(p.action === a && !a.released && !p.pose.shotGather, key + ' 收球');
      const target = checkHands(p,sign,key);
      gm._dbg.releaseShot(p,0,'shot');
      check(a.released && distance(target,pos()) < 1e-6, key + ' 离手');
      report.shots++;
    }
    for (const hz of [30,60,120]) for (const key of ['knueppel','avdija','harden','ginobili','wemby','shaq','russell','admiral']) {
      const {p,tick,sign} = stage(key,hz);
      gm.awardFreeThrows(0,2,false);
      for (let i=0; i<hz*1.2; i++) tick(false);
      let held = 0;
      for (let i=0; i<2*hz; i++) {
        tick(!p.action || p.action.t+1/hz < p.action.ideal);
        if (p.action?.released || !p.hasBall) break;
        if (p.action?.ftCatch?.done) { checkHands(p,sign,key+' FT'); held++; }
      }
      check(held > 0 && G.ball.shot?.kind === 'ft', key + ' 罚球');
      report.ft++;
      const s = stage(key,hz);
      for (let i=0; i<Math.ceil(hz*.025); i++) s.tick(false);
      let peak = 0, ended = false;
      for (let i=0; i<hz; i++) {
        const was = s.p.action?.type === 'fake', before = pos();
        s.tick(i<Math.ceil(hz*.05));
        const fake = s.p.action?.type === 'fake';
        if (was !== fake) report.fakeSeam = Math.max(report.fakeSeam,distance(before,pos()));
        if (fake) {
          peak = Math.max(peak,G.ball.z);
          check(Math.sign(s.p.pose.shotSupport) === s.sign, key+' 假投手');
        }
        if (was && !fake) { ended = true; break; }
      }
      check(ended && s.p.hasBall && s.p.gather && peak > G.ball.z+.3 && report.fakeSeam < .12, key+' 假投衔接 '+report.fakeSeam);
      report.fake++;
    }
    return report;
  }
  if (typeof module === 'object') {
    module.exports = {run};
    if (require.main === module) console.log(run(require('./replay-record.cjs').load(null,()=>.36,true),process.argv.includes('--all')));
  } else root.HandQA = {run};
})(typeof window === 'object' ? window : globalThis);
