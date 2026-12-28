// 12-28 20:54 经理人。用起跳前的站位和离手后的球路重建两次传球。
// 录像没有保存随机数和时机评分，指定窗口内外的起跳偏差，实际触球、出手与判分走比赛逻辑。
(() => {
  const roster = ['hcoopemi01','mccollum','bwallace','y2013MIA_wade','y2013MIA_rallen','y2013MIA_lebron'];
  const scenes = {
    4154: { id:2, t:6/60, ball:[2.566,10.549,1.476,-.7303,11.2532,3.0578], err:-.13,
      spots:[[-3.344,6.123,0,0,-6.294,88.84],[2.626,10.868,-1.051,.623,-3.591,80.15],
        [-.112,10.009,-3.024,6.081,2.033,83.406],[-2.894,8.321,-1.039,-4.717,4.496,89.541],
        [.58,10.755,-2.258,4.449,2.04,86.836],[2.615,9.645,-.712,4.933,1.714,87.64]] },
    6225: { id:0, t:17/60, ball:[-1.391,8.516,1.483,-.671,11.7877,2.9224], err:.07,
      spots:[[-.902,11.376,.696,1.156,-5.289,82.871],[-1.431,8.659,0,0,1.222,70.302],
        [3.318,6.107,-.719,-.602,2.839,83.737],[-1.988,10.212,.955,1.018,7.1,80.552],
        [-2.06,8.165,-.423,.693,-4.976,69.487],[2.716,8.217,-3.372,-2.931,4.159,83.044]] }
  };
  function replay(PH,frame,{side=1,seed=721,arch,mode='',onStep}={}) {
    const {game,T3,manager:m}=PH,{G,t5:A}=game,S=scenes[frame];
    T3.stop();m.cancel();game.seed(seed);
    m.plan({core:-1,attack:'auto',defense:'auto'});
    const {config,bench}=m.begin();
    const slots=roster.map(key=>({arch:key,role:'cpu'}));
    if(arch){
      const other=roster.indexOf(arch);
      if(other>=0)slots[other].arch=roster[S.id];
      slots[S.id].arch=arch;
    }
    T3.start({...config,clock:24,target:21,brain:true,replay:false,slots},bench);
    A.checkStep(2);
    Object.assign(G,{time:frame/30+4.333,phase:'live',off:0,needClear:false,shotClock:14,chk:null,intro:null,banner:null,lastShot:null});
    S.spots.forEach(([x,y,vx,vy,face,stam],i)=>Object.assign(G.players[i],{x:x*side,y,vx:vx*side,vy,z:0,vz:0,
      face:side===1?face:Math.PI-face,stam,speed:Math.hypot(vx,vy),hasBall:false,action:null,stun:0,cd:0,prev:A.zeroInp(),off:false}));
    const p=G.players[S.id],from=G.players[1], [x,y,z,tx,ty,tz]=S.ball;
    const P=T3.T.pass={kind:'alley',from,to:p,x:x*side,y,z,tx:tx*side,ty,tz,ap:.26,duration:.44,t:S.t,windup:.1,faced:true,error:.18,
      oop:{manual:false,lead:game.K.t3AlleyLead+.025*(.78-A.alleyProfile(p).lift),width:mode==='good'?.085:.032,
        autoErr:S.err,quality:mode==='weak'?.12:.67,pressure:.32,run:p.speed}};
    Object.assign(G.ball,T3.passPoint(P),{state:'pass',holder:-1,dead:false,lastTouch:from.id,wasShot:false});
    if(mode==='low')P.tz-=.62;
    if(mode==='away')P.tx+=3*side;
    if(mode==='block'){
      const d=G.players[4];
      Object.assign(d,{x:side*.12,y:12,vx:0,vy:0,speed:0,z:.26,vz:5.1,stun:0,
        action:{type:'block',t:.04,targetId:p.id,zmax:1.18,rel:1}});
    }
    const r={frame,side,mode};
    for(let i=1;i<=58;i++){
      T3.tick(1/60,{});
      if(onStep)onStep(i,G,p,P);
      if(!r.catch && p.hasBall){
        Object.assign(r,{catch:i,z:p.z,x:p.x,y:p.y,vz:p.vz,bz:G.ball.z,grade:P.finish?.grade,quality:P.oop.caught,act:p.action?.type,finish:p.action?.alley?.grade,pressure:P.oop.pressure});
      }
      if(r.catch && p.z<=0 && !r.shot){r.landed=i;break;}
      if(G.lastShot){r.shot={name:G.lastShot.name,made:G.lastShot.made,prob:G.lastShot.prob,who:G.lastShot.who};if(G.ball.state!=='shot')break;}
    }
    const st=G.stats[p.id];
    return {...r,caught:st.alleyCatch||0,timed:st.alleyTimed||0,shots:st.alleyFga||0,dunk:st.alleyDunk||0,lay:st.alleyLay||0,ast:G.stats[from.id].alleyAst||0};
  }
  function run(PH){
    const rows=[];
    for(const frame of [4154,6225])for(const side of [-1,1]){
      const test=(mode,check,arch)=>{
        const row=replay(PH,frame,{side,mode,arch});
        if(!check(row))throw Error('空接终结 '+JSON.stringify(row));
        rows.push(row);
        return row;
      };
      const id=scenes[frame].id, want=id===2?'dunk':'layup';
      const shot=r=>r.caught===1&&!r.timed&&!r.landed&&r.shots===1&&r.shot?.who===id&&r.shot.name==='空接'&&
        r.shot.prob>0&&r.shot.prob<1&&r.ast===+r.shot.made&&r.dunk+r.lay===r.ast;
      const saved=test('mistimed',r=>shot(r)&&r.grade==='bad'&&r.finish==='save'&&r.act===want&&r.vz>0&&r.bz>2.8);
      // 只改评分窗口，接球帧、触球位置和球权不变，补救不能享受更高的命中率。
      test('good',r=>shot(r)&&r.grade!=='bad'&&r.finish===r.grade&&r.act===want&&r.catch===saved.catch&&
        r.x===saved.x&&r.y===saved.y&&r.z===saved.z&&r.shot.prob>=saved.shot.prob);
      test('swap',r=>shot(r)&&r.finish==='save'&&r.act===(id===2?'layup':'dunk'),id===2?'hcoopemi01':'bwallace');
      for(const mode of ['weak','low','block'])test(mode,r=>r.caught===1&&r.act==='alleyReach'&&r.landed&&!r.shots&&!r.timed);
      test('away',r=>!r.caught&&!r.shots&&!r.timed);
    }
    PH.T3.stop();PH.manager.cancel();
    return rows;
  }
  if(typeof module!=='undefined'&&module.exports){
    module.exports={replay,run};
    if(require.main===module){
      require('./brain-teamwork.cjs');
      if(process.argv.includes('--seeds')){
        for(const frame of [4154,6225]){
          const rows=Array.from({length:32},(_,i)=>replay(PH,frame,{seed:(i+1)*7919,side:i%2?1:-1}));
          const totals={};
          for(const key of ['caught','shots','dunk','lay','ast','timed'])totals[key]=rows.reduce((n,r)=>n+r[key],0);
          console.log(frame,totals);
        }
      }else{
        const rows=run(PH);
        console.log('PASS',rows.length,'组空接，错拍高接、正常时机、交换接球人、接球不稳、低球、起跳补防和传偏');
      }
    }
  }else window.AlleyFinishQA={replay,run};
})();
