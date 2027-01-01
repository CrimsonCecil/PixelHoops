// node qa/manager-retoss.cjs [--profile C1.json]。从双方各一手碰到地板球开始。
// 以触球时的脸朝向为正，检查画面中的主手和球是否同时越过肩后。
function observeHook(PH, p, row) {
  const c = Math.cos(p.face), s = Math.sin(p.face), side = p.hand === 1 ? 'R' : 'L';
  const along = (a,b) => (a[0]-b[0])*c + (a[1]-b[1])*s;
  const b = PH.game.G.ball;
  row.forward = b.vx*c + b.vy*s;
  row.reachBack = 0;
  row.curl = 0;
  return () => {
    const k = PH.dishRig(p), hand = k['hand'+side], sh = k['sh'+side];
    if (hand[2] <= sh[2] || along([b.x,b.y],sh) >= 0) return;
    const back = -along(hand,sh), curl = -along(k['fg'+side],hand);
    if (back > row.reachBack && curl > 0) {
      row.reachBack = back;
      row.curl = curl;
    }
  };
}
function checkRetoss(PH, start) {
  const {T3, game, dishRig} = PH, {G, t5:A} = game;
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  const prev = T3.onJump, rows = [];
  const keys = ['jmurray','knueppel','barkley','magicjohnson','jordan','shaq'];
  function trial(hz, guard, close, seed=28697, first=2) {
    const lineup = keys.slice();
    lineup[3] = guard;
    T3.onJump = null;
    start(lineup,'auto',seed,21);
    for (let i=0; i<900 && T3.T.jump.active(); i++) T3.tick(1/60,{});
    check(G.phase === 'live','开场');
    const pair = [G.players[first],G.players[4]], wings = G.players.filter(p => !pair.includes(p));
    G.time = 5;
    G.off = 0;
    G.shotClock = 9;
    const b = G.ball = {state:'loose',holder:-1,x:0,y:8,z:1.24,vx:0,vy:0,vz:-2,spin:0,wasShot:false,dead:false};
    for(const p of G.players) {
      p.hasBall = p.gather = false;
      p.action = p.grip = null;
      for(const k of ['board','passHands','scoopHand','stealHand']) delete p.pose[k];
    }
    const hands = pair.map((p,i) => {
      Object.assign(p,{face:i?Math.PI:0,x:i?.44:-.44,y:8,z:0,vz:0});
      p.pose.scoopHand = {side:'R',local:A.scoopLocal(p,[0,8,b.z])};
      const [x,y,z] = dishRig(p).handR, d = Math.hypot(x,y-8,z-b.z);
      check(d <= PH.render.BALL_R,'初始手位');
      return {p,side:'R',d};
    });
    const row = {seed,hz,guard,close,held:0,whistle:0,miss:0,taps:0,restarts:0,step:0,refStep:0,drift:0};
    let observe, old, spots, clock, at, down, bounce = false;
    T3.onJump = (e,x) => {
      if(e==='held'){row.held++; clock=G.shotClock;}
      if(e==='whistle') row.whistle++;
      if(e==='setup'){
        check(!x.opening && x.ids.join() === [first,4].join(),'应由原抱球人重跳');
        spots ??= wings.map(p => [p.x,p.y]);
        if(row.miss){
          check(bounce && G.time-at > .5,'裁判须收回落球再抛');
          down=false;
        }
      }
      if(e==='retoss'){row.miss++; at=G.time;}
      // 先验证站位连续性，另在重抛出手时给一组后侧被封的对照。
      if(e==='toss' && row.miss && close) Object.assign(G.players[1],{x:2.32,y:3.95,face:Math.atan2(.55,-2.32)});
      if(e==='tap'){
        check(x.dist<=PH.render.BALL_R,'实际手位拨球');
        const by = G.players[x.id], to = G.players[x.target];
        check(by.tm===to.tm && G.ball.vx*to.x>0 && x.back===(G.ball.vx*by.x>0),'实际拨球方向');
        observe = observeHook(PH,by,row);
        row.taps++; row.by=lineup[x.id]; row.target=lineup[x.target]; row.back=x.back;
      }
      if(e==='catch'){check(x.two>=.08,'双手接稳');row.secure=lineup[x.id];}
      if(e==='restart'){row.restarts++;check(!x.opening && x.now === (x.tm ? 24 : clock),'原攻方保留时间，换权重置');}
    };
    T3.T.jump.probe('drop',b,hands,pair[0]);
    for(let i=0; i<14*hz && T3.T.jump.active(); i++){
      T3.tick(1/hz,{});
      if (row.taps) observe();
      if (G.phase !== 'tip' || row.taps) continue;
      check(G.shotClock === clock && !T3.T.pass,'等待期间停钟、无在途传球');
      if(G.ball.vz<0 && G.ball.z<2.5) down=true;
      if(row.miss && G.ball.z<.3) bounce=true;
      if (!row.miss || down || !close) wings.forEach((p,k) => {
        row.drift=Math.max(row.drift,Math.hypot(p.x-spots[k][0],p.y-spots[k][1]));
      });
      const curr = pair.map(p => dishRig(p)[p.hand===1?'handR':'handL']);
      curr.push([G.jumpRef.x,G.jumpRef.y,G.jumpRef.z]);
      if(old && down) curr.forEach((v,k) => {
        const key=k===2?'refStep':'step';
        row[key]=Math.max(row[key],Math.hypot(...v.map((x,i)=>x-old[k][i])));
      });
      old=curr;
    }
    check(row.held===1 && row.whistle===1 && row.taps===1 && row.restarts===1 && row.secure===T3.holder()?.arch.key,'单次争球只定权一次');
    check(row.drift===0 && row.step*hz<20 && row.refStep*hz<6,'扑空时跳变 '+JSON.stringify(row));
    check(row.forward < 0 && row.reachBack > .20 && row.curl > .02, '局中手腕与球须越过肩后 '+JSON.stringify(row));
    rows.push(row);
    return row;
  }
  try {
    for(const hz of [30,60,120]) {
      const r=trial(hz,'magicjohnson',false);
      if(game.K.bkVz0>5) check(r.miss===1 && r.back,'扑空一次后回拨 '+JSON.stringify(r));
    }
    const alt=trial(60,'nash',false), covered=trial(60,'magicjohnson',true);
    check(alt.back && alt.target==='nash' && alt.secure===alt.target,'同站换接应人');
    check(alt.by===covered.by && covered.back && covered.target==='magicjohnson' && covered.secure===covered.target && covered.forward < rows[1].forward,'后方被堵仍向后勾到接应人外侧 '+JSON.stringify(covered));
    if (game.K.bkVz0>5) {
      const clear=trial(60,'magicjohnson',false,11127,1);
      check(!clear.miss && clear.by==='jordan' && clear.back && clear.target==='magicjohnson' &&
        clear.secure===clear.target,'初次跳球身后有合球时间，应回拨');
    }
    return rows;
  } finally { T3.onJump = prev; }
}
if(typeof module !== 'undefined') module.exports = {observeHook};
if(typeof module !== 'undefined' && require.main === module) {
  const {start}=require('./brain-teamwork.cjs');
  require('../js/managerjump.js');
  console.log(JSON.stringify(checkRetoss(PH,start)));
}
