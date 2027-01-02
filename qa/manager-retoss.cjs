// node qa/manager-retoss.cjs [--profile C1.json]。从双方各一手碰到地板球开始。
// 按当帧实际手位采样，先记两个人，等碰球后再按触球人回看迎球手型。
function palmFrame(PH,p) {
  const k = PH.dishRig(p), side = p.hand === 1 ? 'R' : 'L';
  return {el:k['el'+side], hand:k['wrist'+side], contact:k['hand'+side], cup:k['cup'+side], tip:k['fg'+side]};
}
// 以触球时的脸朝向为正，检查画面中的主手和球是否同时越过肩后。
function observeHook(PH, p, row, prior) {
  const c = Math.cos(p.face), s = Math.sin(p.face), side = p.hand === 1 ? 'R' : 'L';
  const along = (a,b) => (a[0]-b[0])*c + (a[1]-b[1])*s;
  const b = PH.game.G.ball;
  const contact = palmFrame(PH,p);
  // 直腕时应顺着肘腕轴上伸，向自己的微屈也相对此轴测，不能强迫指尖越过腕的垂线。
  const unit = (a,b) => {
    const d = b.map((x,i) => x-a[i]);
    return d.map(x => x/Math.hypot(...d));
  };
  const degrees = (u,v) => Math.acos(Math.max(-1,Math.min(1,u.reduce((t,x,i)=>t+x*v[i],0))))*180/Math.PI;
  for (const f of [prior,contact]) {
    if (!f?.cup || !f.hand) throw Error('缺少跳球腕和指根');
    const arm = unit(f.el,f.hand), palm = unit(f.hand,f.cup), finger = unit(f.cup,f.tip);
    const bend = degrees(arm,unit(f.hand,f.tip));
    if (!(bend < 20 && degrees(arm,palm) < 16 && degrees(palm,finger) < 12 &&
          f.tip[2] > f.cup[2] && f.cup[2] > f.hand[2] && along(finger,arm) < 0)) {
      throw Error('迎球须向上顺臂微屈 '+JSON.stringify({row,bend,f}));
    }
    if (f === prior) row.beforeBend = bend;
    else row.contactBend = bend;
  }
  const gap = Math.hypot(...contact.tip.map((v,i)=>v-contact.contact[i]));
  if (!(gap < 1e-6)) throw Error('触球点须与画面指端重合');
  let last = unit(contact.hand,contact.tip);
  let prevTip = contact.tip;
  row.maxStep = 0;
  row.forward = b.vx*c + b.vy*s;
  row.reachBack = 0;
  row.curl = 0;
  return () => {
    const k = PH.dishRig(p), hand = k['wrist'+side] || k['hand'+side], sh = k['sh'+side];
    const dir = unit(hand,k['fg'+side]);
    row.maxStep = Math.max(row.maxStep,degrees(last,dir));
    if (row.maxStep > 55 && (row.hz || 60) === 60) throw Error('回勾收腕单帧突变 '+JSON.stringify(row));
    const step = Math.hypot(...k['fg'+side].map((v,i) => v-prevTip[i]));
    if (k['cup'+side] && (row.hz || 60) === 60 && step > .50) {
      throw Error('收手指尖单帧跳变 '+JSON.stringify({row,step}));
    }
    prevTip = k['fg'+side];
    last = dir;
    // 最初离手阶段，掌面和末节都不能穿球。触球本身沿用引擎的掌距判定。
    const cup = k['cup'+side];
    if (cup && p.pose.board.hook > 0 && p.pose.board.hook < 1) {
      for (const end of [hand,k['fg'+side]]) {
        const d = end.map((v,i) => v-cup[i]), q = [b.x-cup[0],b.y-cup[1],b.z-cup[2]];
        const t = Math.max(0,Math.min(1,d.reduce((n,v,i) => n+v*q[i],0)/Math.hypot(...d)**2));
        const gap = Math.hypot(...q.map((v,i) => v-d[i]*t));
        if (!(gap >= PH.render.BALL_R-1e-6)) throw Error('离手时掌指穿球 '+JSON.stringify({row,gap}));
      }
    }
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
  function trial(hz, guard, close, seed=28697, first=2, second=4, roster=keys) {
    const lineup = roster.slice();
    lineup[3] = guard;
    T3.onJump = null;
    start(lineup,'auto',seed,21);
    for (let i=0; i<900 && T3.T.jump.active(); i++) T3.tick(1/60,{});
    check(G.phase === 'live','开场');
    const prior = [];
    const pair = [G.players[first],G.players[second]], wings = G.players.filter(p => !pair.includes(p));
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
        check(!x.opening && x.ids.join() === [first,second].join(),'应由原抱球人重跳');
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
        observe = observeHook(PH,by,row,prior[x.id]);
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
      for (const p of pair) prior[p.id] = palmFrame(PH,p);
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
      const left=trial(60,'y2022OKC_dort',false,13637,1,4,
        ['trae','ginobili','kat','y2022OKC_dort','y1995SEA_hkempsh01','chet']);
      check(left.by==='ginobili' && left.back, '左手迎球回勾');
      const closeBall=trial(60,'holiday',false,11127,2,3,
        ['curry','jgreen','markkanen','holiday','lebron','robwilliams']);
      check(closeBall.by==='markkanen' && closeBall.back, '球往主手侧走时需压腕让球');
      const clear=trial(60,'magicjohnson',false,11127,1);
      check(!clear.miss && clear.by==='jordan' && clear.back && clear.target==='magicjohnson' &&
        clear.secure===clear.target,'初次跳球身后有合球时间，应回拨');
    }
    return rows;
  } finally { T3.onJump = prev; }
}
if(typeof module !== 'undefined') module.exports = {observeHook,palmFrame};
if(typeof module !== 'undefined' && require.main === module) {
  const {start}=require('./brain-teamwork.cjs');
  require('../js/managerjump.js');
  console.log(JSON.stringify(checkRetoss(PH,start)));
}
