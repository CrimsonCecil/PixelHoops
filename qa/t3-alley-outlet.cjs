// 「吹杨等 12-07 20:18」两次传球前的六人站位、速度、朝向。用真实持球决策和手柄输入，不替游戏指定 AI 的传球结果。
(() => {
  const looks = [
    [[-6.992,11.883,0,0,.09],[4.832,6.689,-4.383,-2.414,3.647],[-3.942,10.133,1.637,6.187,1.463],[-5.749,11.951,0,0,3.194],[-2.798,8.299,-1.288,4.495,-4.281],[4.721,8.071,-2.952,-1.155,3.122]],
    [[-2.596,6.152,-3.864,-1.577,-2.217],[5.702,10.463,3.071,3.570,.869],[-3.393,9.794,3.088,.638,6.571],[-2.380,7.743,2.691,-4.155,-1.482],[-3.184,10.601,.513,.018,-8.947],[4.326,9.945,2.162,4.015,1.142]],
  ];
  function stage(PH, { look = 1, seed = 7, mirror = 1, policy = 'cpu' } = {}) {
    const { game: gm, T3 } = PH, { G, t5: A } = gm;
    T3.stop(); gm.seed(31);
    T3.start({ local: 2, replay: false, clock: 24, slots: ['trae','reggiemiller','jjj','white','zion','kessler'].map((arch,i) =>
      ({ arch, role: i === 0 && policy !== 'manual' ? 'cpu' : 'human' })) });
    A.checkStep(2);
    Object.assign(G, { phase:'live', time: look === 1 ? 5.383 : 7.25, off:0, intro:null, chk:null, replay:null, needClear:false, shotClock:18 });
    for (const [i,p] of G.players.entries()) {
      const [x,y,vx,vy,face] = looks[look-1][i];
      Object.assign(p, { x:mirror*x,y,vx:mirror*vx,vy,speed:Math.hypot(vx,vy),face:mirror===1?face:Math.PI-face,
        z:0,vz:0,prev:{},cd:0,stun:0,action:null,off:false,hasBall:i===0,gather:i===0,cutUntil:0 });
    }
    const [h,,p,w] = G.players, b = G.ball;
    if (policy === 'behind') Object.assign(w,{x:h.x-mirror*.8,y:h.y-.3,vx:0,vy:0,speed:0});
    if (policy === 'leaving') Object.assign(w,{vx:0,vy:-6,speed:6});
    Object.assign(b,{state:'held',holder:0,lastTouch:0,dead:false,wasShot:false,x:mirror*(look===1?-6.638:-3.163),y:look===1?11.763:5.865,z:look===1?1.025:.659});
    Object.assign(T3.T,{acquired:G.time-.7,nextPass:G.time-.1,nextPick:99});gm.seed(seed*7919);
    return { PH,gm,T3,G,A,h,p,mirror,policy,look };
  }
  function offer(S) {
    const {A,T3,p,policy,mirror,look} = S;
    for (let i=0;i<3;i++) {
      const from = policy==='manual' && i===0 ? {pass:true,passKind:'alley',to:p} : {};
      const to = {mx:mirror*(look===1?.16:.946),my:look===1?.84:.172,sprint:true,k3:{Y:policy==='ask'&&i===0}};
      T3.tick(1/60,{0:{...A.zeroInp(),...from},2:{...A.zeroInp(),...to}});
      if (T3.T.pass) break;
    }
    const P=T3.T.pass; return P?.oop && P.to===p ? P : null;
  }
  function receive(S,P,press,dt=1/60,observe) {
    const {T3,p,A,G,mirror}=S, origin=[P.tx,P.ty], before=G.score[p.tm];
    let tapped=false,matched=true,fixed=true,greenShown=false,jump=false;
    let release=null, adjustment=0, cueAligned=true, greenAtTap=false, tapMatched=true;
    // 送臂时可以根据接应人的新路线修正。以球真正离手的那一帧锁定实际落点，独立核对提示和球路。
    function checkTarget() {
      if (!release) {
        adjustment=Math.max(adjustment,Math.hypot(P.tx-origin[0],P.ty-origin[1]));
        if (P.faced) release=[P.tx,P.ty];
      } else {
        fixed &&= P.tx===release[0] && P.ty===release[1];
      }
    }
    checkTarget();
    const gap = pl => {
      const {handL,handR}=S.PH.dishRig(pl), b=G.ball;
      return Math.min(...[handL,handR].map(h=>Math.hypot(h[0]-b.x,h[1]-b.y,h[2]-b.z)));
    };
    let throwGap=null, holdGap=0;
    for (let i=0;i<Math.ceil(1.4/dt)&&T3.T.pass===P;i++) {
      const q=p.oopCue, left=P.duration-P.t;
      if (left>0 && !q) matched=false;
      if (q) {
        matched &&= Math.abs(q.left-left)<1e-6 && q.width===P.oop.width && q.lead===P.oop.lead &&
          q.manual && q.released===(P.t>=0);
        cueAligned &&= q.x===P.tx && q.y===P.ty;
      }
      const green=!!q && q.released && !q.used && Math.abs(q.left-q.lead)<=q.width;
      greenShown ||= green;
      const dx=P.tx-p.x,dy=P.ty-p.y,l=Math.hypot(dx,dy);
      const offset=typeof press==='number'?press:0;
      const tap=!tapped && (press==='tap' || typeof press==='number') && left<=P.oop.lead-offset+.001;
      if (tap) { tapped=true; greenAtTap=green; }
      observe?.(S,P,tap?'press':'flight');
      T3.tick(dt,{2:{...A.zeroInp(),mx:press==='away'?.65*mirror:l>.16?dx/l:0,my:press==='away'?-.76:l>.16?dy/l:0,sprint:l>1,k3:{X:tap}}});
      checkTarget();
      // 按键判断在当前帧完成，alleyTimed 要到接稳时才入账。
      if (tap) tapMatched=P.oop.tapGreen===green && Math.abs(P.oop.tapLeft-left)<1e-6;
      jump ||= p.action?.type==='alleyReach' && p.z>0;
      if(P.faced && P.t===0 && G.ball.state==='pass')throwGap=gap(S.h);
    }
    const caught=!!G.stats[2].alleyCatch,finish=p.action?.alley ? p.action.type : null, intercepted=G.ball.state==='held'&&G.players[G.ball.holder]?.tm===1;
    observe?.(S,P,'receive');
    if(caught)holdGap=gap(p);
    for(let i=0;finish&&(!G.lastShot||G.ball.state==='shot')&&i<Math.ceil(2/dt);i++){
      T3.tick(dt,{}); if(G.ball.state==='held'&&G.ball.holder===p.id)holdGap=Math.max(holdGap,gap(p));
    }
    return { tapped,matched,fixed:!!release&&fixed,adjustment,cueAligned,greenAtTap,tapMatched,greenShown,jump,throwGap,holdGap,
      grade:P.finish?.grade,timed:G.stats[2].alleyTimed||0,caught,finish,intercepted,attempt:G.stats[2].alleyFga||0,
      made:!!G.stats[2].alley && G.score[p.tm]>before };
  }
  const api={stage,offer,receive};
  if(typeof module==='object')module.exports=api;else window.alleyOutletQA=api;
})();
if(typeof require==='function'&&require.main===module){
  const assert=require('node:assert/strict'),fs=require('node:fs'), {stage,offer,receive}=module.exports;
  let random=41;const PH=require('./replay-record.cjs').load(null,()=>((random=(Math.imul(random,1664525)+1013904223)>>>0)/4294967296));
  if(process.argv[2])PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));
  const got={closed:0,asked:0,human:0,behind:0,leaving:0,open:0,adjusted:0,caught:0,attempt:0,away:0,land:0,gather:0,save:0,early:0,late:0};
  for(let i=0;i<12;i++){
    const opt={seed:i+1,mirror:i%2?-1:1},dt=[1/30,1/60,1/120][i%3];
    for(const [policy,k] of [['cpu','closed'],['ask','asked'],['manual','human'],['behind','behind'],['leaving','leaving']]){
      const S=stage(PH,{...opt,look:1,policy});if(offer(S))got[k]++;
    }
    for(const press of ['tap',-.22,.15,'away','none']){
      const S=stage(PH,{...opt,look:2}), P=offer(S); if(!P)continue;
      const r=receive(S,P,press,dt);
      const scene=`seed=${opt.seed}, fps=${1/dt}, press=${press}`;
      assert(r.adjustment<=PH.game.K.t3AlleyAim+1e-6,'离手前修正量超过设定上限 '+scene);
      assert(r.fixed,'球离手后实际落点必须锁定 '+scene);
      assert(r.cueAligned,'提示位置必须跟随本帧实际落点 '+scene);
      assert(r.matched,'空接提示与本帧输入必须使用同一时间轴 '+scene);
      assert(r.tapMatched,'按键当帧的提示和实际判定不符 '+scene);
      assert(r.throwGap!=null && r.throwGap<=PH.render.BALL_R+.002 && r.holdGap<=PH.render.BALL_R+.002,'从抛球人离手到接应人持球，各自的手掌必须碰到球面');
      if(press==='tap'){
        got.open++;
        if(r.adjustment>1e-6) got.adjusted++;
        assert(r.tapped && r.greenAtTap && r.grade==='green' && r.timed===1,'正确按键应判为一次绿窗 '+scene);
        assert(r.jump && r.caught && r.finish && r.attempt===1,'空位按准后应起跳、接稳并完成一次出手 '+scene);
        got.caught+=+r.caught;got.attempt+=r.attempt;
      }
      else if(press==='away'){assert(!r.attempt&&!r.caught&&!r.jump,'跑离落点不吸人救球');got.away++;}
      else {
        assert(!r.timed,'宽限和无按键补救都不记按准');
        if(r.finish){assert(r.jump && r.finish==='layup' && r.attempt===1 && r.grade===(r.tapped?'ok':'save'));
          got[press==='none'?'save':press<0?'early':'late']++;}
        else if(press==='none'&&r.caught){
          got.land++;
          if(r.grade==='gather'){assert(r.jump && !r.timed && !r.attempt,'自动起跳摘稳不计按准或出手');got.gather++;}
        }
      }
    }
  }
  assert(!got.closed&&!got.asked&&got.human===12,'出口被封会劝退电脑，但不禁止真人强传');
  assert(got.behind>=8&&got.leaving>=8&&got.open>=8,'只封住真正挡在低弧线路上的人');
  if(!process.argv[2]) assert(got.adjusted>0 && got.adjusted<got.open,'默认配置应同时覆盖修正与保持原落点');
  assert(got.caught>=got.attempt&&got.attempt>got.save&&got.save>0&&got.gather>0&&got.away>0&&got.early>0&&got.late>0);
  console.log('PASS 3V3 alley outlet / receiver timing:', JSON.stringify(got));
}
