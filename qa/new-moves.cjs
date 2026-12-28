// node qa/new-moves.cjs。方向键和运球键走正常比赛输入，浏览器可复用同一回合逐帧对照。
(function (root) {
  const rows = {
    twinLeg: 'RFR', crossWrap: 'RFL', twinWrap: 'RBR', wrapCross: 'RBL',
    crossLeg: 'FBR', legCross: 'BFR', probePull: 'FRB', wrapLeg: 'BRB',
    braceOut:'RFB', hipShift:'FRL', rockSwitch:'BRL', gatePull:'RLB'
  };
  function game5(PH,key,dt,hand) {
    const {T5,game:gm}=PH, G=gm.G, A=gm.t5;
    T5.start({home:gm.ARCH[key].team,away:'GSW',human:0});
    const p=T5.T.tm[0].on.find(q=>q.arch.key===key);
    T5.setCtl(p);
    Object.assign(T5.T,{phase:'live',time:10,phaseT:1,trans:false,gclock:150,sclock:20});
    Object.assign(G,{time:10,phase:'live',intro:null,off:0,needClear:false});
    G.players.forEach((q,i)=>Object.assign(q,{x:i%2?6:-6,y:i,z:0,vx:0,vy:0,vz:0,stun:0,cd:0,action:null,hasBall:p===q}));
    Object.assign(p,{x:0,y:5.6,face:Math.PI/2,hand,gather:false,gaUsed:true,dribDead:false,stam:100});
    Object.assign(G.ball,{state:'held',holder:p.id,x:0,y:p.y,z:1,dead:false});
    return {p,G,tick:(_,deg,o)=>A.step(G.players.map(q=>q===p?{...A.zeroInp(),...o}:A.zeroInp()),dt)};
  }
  function trial(PH,keys,{key='kyrie',hz=120,mode='t3',mirror=1,hand=1,hold=.065,press=true,overlap=0,stick=mode==='t5',corner=0,y=5.6}={}) {
    PH.T3.stop(); PH.T5.stop();
    const stage = root.SpinReview?.stage || require('./spin-footwork.cjs').stage;
    const s = mode==='t5'?game5(PH,key,1/hz,hand):stage(PH,key,{gap:5,angle:0,dt:1/hz,train:mode==='train',hand});
    Object.assign(s.p,{x:corner*6,y:corner?11:y});
    Object.assign(s.G.ball,{x:s.p.x,y:s.p.y});
    const move = (dir,a3=false) => {
      const side=mirror*(dir.includes('R')-dir.includes('L')),forward=dir.includes('F')-dir.includes('B');
      const a=corner?Math.atan2(s.p.x,PH.render.HOOP.y-s.p.y):0, c=Math.cos(a),u=Math.sin(a);
      const mx=side*c-forward*u,my=forward*c+side*u;
      s.tick(false,0,a3&&stick?{rs:true,rsPad:true,a3,dx:mx,dy:my}:{mx,my,a3});
    };
    for (let k=0;k<keys.length-1;k++) {
      for (let i=0;i<Math.ceil(hold*hz);i++) move(keys[k]);
      if (!/FB|BF/.test(keys[k]+keys[k+1])) for(let i=0;i<overlap;i++) move(keys[k]+keys[k+1]);
    }
    move(keys.at(-1),press);
    // 快拨只有松开才能与长推终结分流。底角前冲再反拨会进入这个等待状态。
    if (press && stick && !s.p.action && s.p.rsGesture?.wait) s.tick(false);
    return s;
  }
  if (typeof module==='object') module.exports={rows,trial};
  else root.PairReview={rows,trial};
})(typeof window==='undefined'?globalThis:window);

if (typeof module==='object' && require.main===module) {
  const assert=require('node:assert/strict'), PH=require('./replay-record.cjs').load(null,()=>.36,true);
  const {rows,trial}=module.exports, gm=PH.game;
  assert.equal(Object.keys(gm.CB).length,16);
  let cases=0;
  for (const [id,keys] of Object.entries(rows)) {
    const c=gm.CB[id];
    assert.equal(c.keys,keys);
    assert.equal(trial(PH,keys,{hz:60,overlap:1}).p.action?.cb,id,'两键交叠 '+id);
    assert.equal(trial(PH,keys,{stick:true}).p.action?.cb,id,'右杆 '+id);
    for (const y of [7.5,8.8]) assert.equal(trial(PH,keys,{hz:60,hold:.08,y}).p.action?.cb,id,'冲框区 '+id);
    for (const corner of [-1,1]) assert.equal(trial(PH,keys,{mode:'t5',corner}).p.action?.cb,id,'底角 '+id);
    assert.equal(c.seq,[...keys].map(k=>({R:'右',F:'前',B:'后',L:'左'})[k]).join(' → '));
    for (const mode of ['t3','train','t5']) for (const mirror of [1,-1]) for (const hand of [1,-1]) {
      const {p,tick}=trial(PH,keys,{mode,mirror,hand});
      const a=p.action,label=[id,mode,mirror,hand].join('/');
      assert.equal(a?.cb,id,label+' '+[p.arch.key,p.ctrl,p.r.hnd,p.dh]);
      const start=[p.x,p.y];
      for(let i=0;i<130 && p.action===a;i++)tick(false);
      assert.equal(a.handleHits,2,label);
      assert.equal(p.hand,a.h0,label);
      assert.equal(p.action,null,label);
      assert((p.x-start[0])*a.dx+(p.y-start[1])*a.dy>.45,label+' 按末方向收步');
      cases++;
    }
    for (const opts of [{press:false},{key:'shaq'},{hold:.56}]) {
      const {p}=trial(PH,keys,opts);
      if (opts.key==='shaq' && c.req===0) assert.equal(p.action?.cb,id,'低控球也可用');
      else assert(!p.action?.cb,id+' 不应触发 '+JSON.stringify(opts));
    }
  }
  for(const [keys,cb] of [['RLR','dbl'],[['R','L','FL'],'sham'],[['R','L','BL'],'snatch']]){
    const {p}=trial(PH,keys);
    assert.equal(p.action?.cb,cb);
  }
  // 广州现用 120 毫秒衔接。两次各 5 帧需要 167 毫秒，正常按键必须能完成双拍。
  const old=gm.K.cbWin;
  try {
    gm.K.cbWin=.12;
    assert.equal(gm.pairWindow(),.35);
    for(const [id,keys] of Object.entries(rows)){
      assert.equal(trial(PH,keys,{hz:60,hold:.08}).p.action?.cb,id,'短接招配置 '+id);
      assert(!trial(PH,keys,{hz:60,hold:.19}).p.action?.cb,'双拍不能超时 '+id);
    }
    assert(!trial(PH,'RLR',{hz:60,hold:.08}).p.action?.cb,'原双变向保持短窗口');
    assert.equal(trial(PH,'RLR',{hz:60,hold:.03}).p.action?.cb,'dbl');
    gm.K.cbWin=.52;
    assert.equal(gm.pairWindow(),.52);
    assert.equal(trial(PH,'RFR',{hz:60,hold:.21}).p.action?.cb,'twinLeg');
  } finally { gm.K.cbWin=old; }
  console.log('PASS',cases,'3v3 / 训练 / 5v5，低控球基础双拍，旧横拨组合保留，120 和 520 毫秒配置');
}
