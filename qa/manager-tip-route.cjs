// node qa/manager-tip-route.cjs [--profile C1.json]。只改站位或名单，不指定拨球选择和接球人。
const {observeHook,palmFrame} = require('./manager-retoss.cjs');
function checkTip(PH, start) {
  const {game, T3, dishRig} = PH, {G} = game;
  const check = (yes, msg) => { if (!yes) throw Error(msg); };
  const keys = ['jmurray','knueppel','barkley','magicjohnson','jordan','shaq'];
  const other = ['trae','ginobili','kat','y2022OKC_dort','y1995SEA_hkempsh01','chet'];
  const log = [], prior = T3.onJump;
  function run(seed, roster = keys, pressure = false) {
    const priorHands = [];
    let observe, pair, wings, tap, startPos, secure, last, turn = 0, step = 0, follow = false;
    T3.onJump = (type, e) => {
      const P = G.players;
      if (type === 'setup') {
        pair = e.ids.map(id => P[id]);
        wings = P.filter(p => !pair.includes(p));
        if (pressure) {
          const defender = wings.find(p => p.tm === 0 && p.x > 0);
          Object.assign(defender, {x:2.32,y:3.95,face:Math.atan2(.55,-2.32)});
        }
        tap = null;
      }
      if (type === 'tap') {
        const by = P[e.id], target = P[e.target];
        check(e.dist <= PH.render.BALL_R && by.tm === target.tm, '拨球手与接应方');
        check(e.back === (G.ball.vx * by.x > 0) && G.ball.vx * target.x > 0, '实际球路');
        tap = {by:roster[e.id], aim:roster[e.target], back:e.back, side:Math.sign(G.ball.vx)};
        observe = observeHook(PH, by, tap, priorHands[e.id]);
        startPos = wings.map(p => p.y);
        last = null;
      }
      if (type === 'catch') {
        check(e.two >= .08 && wings.includes(P[e.id]), '双手定权');
        check(wings.every((p,i) => p.x*tap.side > 0 || p.y > startPos[i]+.45), '弱侧应已回收');
        secure = roster[e.id];
      }
    };
    start(roster,'auto',seed,21);
    for (let i=0; i<500 && T3.T.jump.active(); i++) {
      T3.tick(1/60,{});
      if (!tap) {
        for (const p of pair) priorHands[p.id] = palmFrame(PH,p);
        continue;
      }
      const frame = {hands:pair.flatMap(p => {
        const k = dishRig(p);
        return [k.handL, k.handR];
      }), faces:wings.map(p => p.face)};
      if (last) {
        frame.faces.forEach((v,n) => {
          const d = v-last.faces[n];
          turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(d),Math.cos(d))));
        });
        frame.hands.forEach((v,n) => {
          step = Math.max(step,Math.hypot(...v.map((x,k) => x-last.hands[n][k])));
        });
      }
      observe();
      follow = tap.reachBack > .20 && tap.curl > .02;
      last = frame;
    }
    check(tap.back && tap.forward < 0 && follow, '开场须向后勾腕 '+JSON.stringify(tap));
    check(secure && G.phase === 'live' && T3.holder().arch.key === secure, '原地接稳');
    check(turn <= 10/60+1e-6 && step < .5, '单帧翻身或收手跳变 '+JSON.stringify({seed,turn,step}));
    const row = {seed, pressure, ...tap, secure, turn, step, follow};
    log.push(row);
    return row;
  }
  try {
    const free = run(7141), denied = run(7141, keys, true);
    check(free.back && free.secure === 'magicjohnson' && free.follow, '回拨及收手分开');
    check(free.by === denied.by && denied.back && denied.aim === free.aim && denied.secure === denied.aim && denied.forward < free.forward, '后侧被封往接应人外侧勾');
    const swap = keys.slice();
    [swap[3],swap[5]] = [swap[5],swap[3]];
    check(run(7141,swap).secure === free.secure, '接应职责不能绑定报名顺序');
    run(6530,other);
    for (const seed of [328541,368131]) run(seed,other);
    run(201853);
    const lost = run(209771);
    if (game.K.bkVz0 > 5) check(lost.back && lost.aim === 'jmurray' && lost.secure === 'shaq', '拨偏仍能被抢');
    return log;
  } finally { T3.onJump = prior; }
}
if(typeof module !== 'undefined' && require.main === module) {
  const {start} = require('./brain-teamwork.cjs');
  require('../js/managerjump.js');
  console.log(JSON.stringify(checkTip(PH,start)));
}
