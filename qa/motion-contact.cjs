// 真实按键走收球、起跳、出手，逐帧测量最终画出的手。浏览器可注入后调用 MotionContactQA.run(PH)。
(() => {
  function run(PH) {
    const { game: gm, T3, T5, render: { BALL_R } } = PH, { G, t5: A } = gm, H = A.HOOP;
    const check = (ok, label) => { if (!ok) throw Error(label); };
    const xyz = p => [p.x,p.y,p.z], dist = (a,b) => Math.hypot(...a.map((v,i) => v-b[i]));
    const stats = {};
    function observe(label, p, b, two) {
      const k = PH.dishRig(p), gap = s => dist(k['hand'+s], xyz(b));
      const g = (two ? Math.max : Math.min)(gap('L'),gap('R'));
      const row = stats[label] ||= { frames: 0, peak: 0, detached: 0 };
      row.frames++; row.peak = Math.max(row.peak,g);
      if (g > BALL_R + .002) row.detached++;
      const free = PH.dishRig({ ...p, grip: null, hasBall: false });
      for (const s of ['L','R']) {
        const length = r => dist(r['el'+s],r['sh'+s]) + dist(r['hand'+s],r['el'+s]);
        check(Math.abs(length(k)-length(free)) < .001, label+' 不能拉长手臂');
      }
    }
    function solo(key, style, hz, deny = false) {
      gm.newGame({ mode:'2p', arch0:key, arch1:'joe', target:99 });
      gm.seed(7*7919);
      Object.assign(G,{phase:'live',time:10,off:0,needClear:false,chk:null,intro:null});
      G.vopt.replay = false;
      const [p,d] = G.players, b = G.ball, stand = style==='stand', self = style==='self', v = stand?0:4;
      Object.assign(p,{x:0,y:H.y-(stand?.75:3.5),z:0,vz:0,vx:0,vy:v,speed:v,face:Math.PI/2,hasBall:true,
        action:null,stun:0,prev:{},ctrl:'p1'});
      Object.assign(d,{x:-6,y:3,off:true,hasBall:false,action:null});
      Object.assign(b,{state:'held',holder:0,x:.2,y:p.y,z:1.4,dead:false});
      let count=0, caught=0, rise=false;
      for (let i=0;i<2*hz && !G.lastShot;i++) {
        gm.tick(1/hz, q => ({...A.zeroInp(),...(q!==p?{}:self?{selfAlley:!i}:{a1:true,sprint:style!=='lay',my:stand?0:1})}));
        if (self && b.state==='pass' && p.action?.type==='alleyReach') {
          rise ||= p.z > .2;
          if (deny) Object.assign(d,{off:false,x:b.x,y:b.y,z:1,stun:0});
        }
        if (deny && b.state==='held' && b.holder===d.id) {
          check(!p.pose.passHands?.oop && !p.hasBall && !G.lastShot,'自抛被截后不残留虚空接球');
          return;
        }
        const a=p.action;
        if (b.state==='held' && b.holder===p.id && (a?.type==='layup' || a?.type==='dunk')) {
          if (!count) caught=p.z;
          observe(style, p,b, false); count++;
        }
      }
      check(!deny && count>=3 && G.lastShot?.who===0, [style,key,hz,'必须实际出手'].join(' '));
      if (self) check(rise && caught>.2 && G.lastShot.name==='空接','接球前起跳并接续同次腾空');
    }
    function relay(home,hz,miss=false) {
      T5.stop();
      gm.seed(15);
      T5.start({home,away:'BOS',human:-1});
      Object.assign(T5.T,{phase:'live',time:30,off:0,gclock:155,phaseT:2});
      Object.assign(G,{phase:'live',time:30,off:0,shotClock:19,gclock:155,chk:null,intro:null,needClear:false});
      const b=G.ball, [h,,,,p]=T5.T.tm[0].on;
      const spots=[[0,6.5],[-5.7,7.5],[5.7,7.5],[-5.7,12.3],[1,11],[2,4.5],[3,4.5],[4,4.5],[5,4.5],[6,4.5]];
      for (const [i,q] of G.players.entries()) {
        const [x,y]=spots[i];
        Object.assign(q,{x,y,face:Math.atan2(H.y-y,-x),vx:0,vy:0,vz:0,z:0,speed:0,
          off:false,hasBall:false,action:null,stun:0,cd:0,prev:A.zeroInp(),m3:null});
      }
      Object.assign(b,{state:'loose',holder:-1,x:h.x,y:h.y,z:1.1,dead:false,wasShot:false});
      A.pickup(h); G.needClear=false;
      if (miss) p.stun=2;
      check(T5.doPass(h,p,'alley'),'5V5 必须传出高球');
      let count=0, rise=false;
      for(let i=0;i<3*hz && !G.stats[p.id].fga;i++) {
        const before=xyz(b);
        T5.tick(1/hz);
        rise ||= b.state==='pass' && p.action?.type==='alleyReach' && p.z>.2;
        if(miss && b.state==='loose') {
          check(b.looseAlley && b.lastTouch===h.id && b.vz<0 && !p.hasBall && !p.pose.passHands?.oop,'空接失败应继续下落，原传球人为最后触球人');
          return;
        }
        if(b.state==='held' && b.holder===p.id && p.action?.alley) {
          if(!count) check(rise && p.z>.2 && dist(before,xyz(b))*hz<18,home+' 接球前先起跳，球沿原传球曲线到手');
          observe('relay',p,b,false); count++;
          if (count===1) stats.relay.catchSpeed=Math.max(stats.relay.catchSpeed||0,dist(before,xyz(b))*hz);
        }
      }
      check(!miss && count>=3 && G.stats[p.id].fga===1 && G.lastShot?.who===p.id,home+' 接力实际出手');
    }
    function board(key, side, hz, cover=false, seed=10, height='normal') {
      T3.stop();
      T3.start({slots:['curry','lebron',key,'booker','durant','zubac'].map(arch=>({arch,role:'human'})),local:2,replay:false});
      A.checkStep(2);
      Object.assign(G,{phase:'live',time:20,off:0,needClear:false,chk:null,intro:null,shotClock:16});
      const b=G.ball,p=G.players[2],x=1.2*side;
      G.players.forEach((q,i)=>Object.assign(q,{x:-5+i,y:4,hasBall:false}));
      if (cover) Object.assign(G.players[5],{x:x-.84*side,y:H.y-.06,face:side===1?0:Math.PI});
      const high = height === 'high', far = height === 'far';
      Object.assign(p,{x,y:H.y,z:far ? .52 : high ? .58 : 1.05,vz:high||far?-.2:3.2,
        vx:high||far?0:-4.6*side,vy:0,face:side===1 ? Math.PI : 0});
      Object.assign(b,{state:'loose',wasShot:true,dead:false,x,y:p.y,z:far ? 3.18 : high ? 2.83 : 3.05,
        vx:far?2.5*side:0,vy:0,vz:-.4,lk:null,noPick:0,holder:-1,lastTouch:0});
      gm.seed(seed);
      if (far) {
        G.needClear=true;
        T3.tick(1/hz,{});
        const st=G.stats[p.id];
        check(!st.reb && !st.oreb && !st.fga && !st.ina && !st.sk && !G.lastShot, '未触球不得计篮板、出手或技能');
        check(b.lastTouch===0 && b.state==='loose' && !b.shot && G.needClear, '未触球继续自由弹跳');
        return;
      }
      const rim=.23, radius=([x,y])=>Math.hypot(x-H.x,y-H.y);
      const clearance = pt => Math.hypot(radius(pt)-rim,pt[2]-H.z)-BALL_R;
      let s, count=0, lastZ=0, prev, above=false;
      for (let i=0;i<hz;i++) {
        T3.tick(1/hz,{});
        if (!s) s=b.shot;
        check(s?.pb && s.kind===(high?'lay':'dunk'),[key,side,hz,cover,height,i,s?.name,s?.kind].join(' ')+' 真正抢到前场板并按惯性终结');
        if (high && i<=1) check(p.z<=.58 && p.vz<=0 && Math.abs(p.x-x)<.001,'下落摘板不能空中二次起跳或凭空吸向篮筐');
        if (!high || i===0) observe(high?'tip':'putback',p,b,true);
        if (!high) {
          const now=xyz(b);
          if (prev) for (let j=1;j<=16;j++) {
            const pt=now.map((n,k)=>prev[k]+(n-prev[k])*j/16);
            check(clearance(pt)>=-.0005,[key,side,hz,seed,i,'补扣穿过框沿',clearance(pt)].join(' '));
            above ||= radius(pt)<=rim && pt[2]>=H.z+BALL_R;
            if (radius(pt)<rim-BALL_R) check(above,'球体必须先越过上沿，不能从下方进入篮筐');
          }
          prev=now;
        }
        count++; lastZ=Math.max(lastZ,b.z);
        if (b.state!=='shot') break;
        check(!G.score[0],'持球时不能提前得分');
      }
      if (high) {
        check(G.lastShot.name==='补篮' && !b.slam && count>3,'下落摘到球应改补篮，球独立飞行');
      } else if (G.lastShot.reason==='补扣没够到篮筐') {
        check(cover && !G.score[0] && !b.slam && !G.lastShot.made && G.lastShot.prob===0,'被顶开后必须真实掉球');
      } else check(count>=3 && lastZ>H.z,'补扣必须合球后送到筐上');
      check(G.stats[p.id].oreb===1 && G.stats[p.id].fga===1,'只计一板一投');
      check(b.state==='loose' && !p.hasBall && G.score[0]===(G.lastShot.made?2:0),'补扣得分与实际结算一致');
      if (!high) check(G.lastShot.made?!!b.slam:b.wasShot,'进球从手位落网，打铁产生可争抢球');
      if (!high && G.lastShot.made) check(above && radius(xyz(b))<=rim-BALL_R,'从框沿上方进入筐内后压球');
      if (!high && G.lastShot.reason==='补扣打铁') {
        check(!G.lastShot.made && Math.abs(clearance(xyz(b)))<.0001,'打铁必须接触框沿');
        if (seed===16 && side===1) check(radius(xyz(b))>rim+.06,'短扣停在近沿外侧');
        if (seed===40 && side===1) check(b.z-H.z>BALL_R-.01,'打偏磕到框沿上方');
        T3.tick(1/hz,{});
        check(clearance(xyz(b))>0 && b.state==='loose','撞击后向外弹出');
      }
      return G.lastShot;
    }
    for (const hz of [30,60,120]) {
      for (const key of ['giannis','zion','jallen']) {
        for (const style of ['run','stand','lay','self']) solo(key,style,hz);
      }
      for (const side of [-1,1]) {
        const open = board('jallen',side,hz), covered = board('jallen',side,hz,true);
        check(open.made,'空位冲抢越过前沿扣进');
        check(covered.contest>open.contest && covered.prob<open.prob,'同一人同一落点，护框应降低成功率');
        board('ighodaro',side,hz);
        board('jallen',side,hz,false,10,'high');
        board('jallen',side,hz,false,10,'far');
      }
      for (const seed of [16,40]) check(board('jallen',1,hz,true,seed).reason==='补扣打铁','短扣和偏扣均须真实碰到框沿');
    }
    check(board('jallen',1,60,true,6).reason==='补扣打铁','真实打铁保留');
    T3.stop();
    solo('giannis','self',60,true);
    for(const hz of [30,60,120]) {
      relay('CLE',hz); relay('ORL',hz); relay('CLE',hz,true);
    }
    T5.stop();
    for (const [label,row] of Object.entries(stats)) check(!row.detached,label+' 手球脱节 '+JSON.stringify(row));
    return stats;
  }
  if (typeof module==='object') module.exports = { run };
  else window.MotionContactQA = { run };
})();
if (typeof require==='function' && require.main===module) {
  console.log('PASS',module.exports.run(require('./replay-record.cjs').load(null,()=>.42)));
}
