// node qa/finish-variety.cjs [调参.json] 或浏览器调用 FinishVariety.run(PH)。
(function(root){
  const dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
  function check(ok,msg,ctx) {if(!ok)throw Error(msg+' '+JSON.stringify(ctx));}
  function play(PH,key,opts={}){
    const {mode='t3',speed=4.8,side=1,lateral=.18,kind='floater',gap=5,hz=120,seed=17,dead=false,fake=false,manual=false,offset=0,switchHelp=false}=opts;
    const {game:gm,T3,render:{HOOP:H}}=PH,{G,t5:A}=gm,dt=1/hz,zero=A.zeroInp(),team=mode==='t3',cpu=mode==='cpu';
    T3.stop();gm.seed(7);
    if(team){
      T3.start({local:0,replay:false,clock:24,slots:[key,'herb','jokic','white','joe','kessler'].map(arch=>({arch,role:'human'}))});
      A.checkStep(2);
    } else gm.newGame({mode,king:cpu,arch0:cpu?'turner':key,arch1:cpu?key:'white',diff:1,target:21,fouls:false});
    const p=G.players[cpu?1:0],d=G.players[team?3:cpu?0:1],b=G.ball;
    Object.assign(G,{phase:'live',time:30,off:p.id,intro:null,chk:null,replay:null,tips:null,needClear:false,shotClock:18,lastShot:null});
    G.vopt.replay=false;
    G.players.forEach((q,i)=>Object.assign(q,{x:i%2?6:-6,y:9+i/3,vx:0,vy:0,speed:0,z:0,vz:0,hasBall:q===p,action:null,cd:0,stun:0}));
    const y=H.y-(cpu?3.45:3.35);
    Object.assign(p,{x:0,y,vy:speed,speed,opp:d,face:Math.PI/2,hand:side,gather:dead,gaUsed:true,dribDead:dead,stam:100});
    Object.assign(d,{x:cpu?0:side*lateral,y:y+gap,vy:cpu?.8:0,speed:cpu?.8:0,face:cpu?Math.PI/2:-Math.PI/2,opp:p,off:gap>=5});
    Object.assign(b,{state:'held',holder:p.id,x:side*.2,y:y+.3,z:1,lastTouch:p.id,dead:false,cT:0});
    const tick=(inp=zero,def=zero)=>team?T3.tick(dt,{0:inp,4:def}):gm.tick(dt,q=>q===p?inp:def);
    if(switchHelp)Object.assign(G.players[4],{x:-1.3,y:y+1.5,opp:p,face:-1});
    gm.seed(seed);
    if(cpu) {
      const at=G.time-.61;
      Object.assign(p,{gotT:at,gaCatch:at,catchDribbled:true});
      Object.assign(p.ai,{t:2,plan:'drive',call:'drive',driveAt:G.time-1,su:{end:0,t0:G.time-2,st:'simple',min:0}});
      tick();
    } else if(manual) {
      if(fake){
        tick({...zero,a1:true});tick({...zero,a1:true});
        for(let i=0;i<hz&&p.action;i++)tick();
        check(p.dribDead&&p.gather&&!p.action&&p.hasBall,'假投后应已收球',{key,opts,dead:p.dribDead,gather:p.gather});
      }
      // 先过上下步的输入窗口，再由方向和投篮键明确选择抛投。
      if(fake)for(let n=0;n<Math.round(hz*.45);n++)tick();
      tick({...zero,a1:true,my:-1});
    } else gm._dbg.startFinish(p,{...zero,a1:true},kind,'a1');
    const a=p.action;
    check(a?.type==='layup'&&a.v===(kind==='lay'?'normal':'floater'),'未进入终结',{key,opts,a:a?.type,v:a?.v,kind:a?.kind,variant:a?.mv});
    const result={key,hz,form:a.floatForm||a.touch||a.carryStyle,style:a.sty,planned:a.planned,label:gm.moveSet(p).pk.floater,goal:a.wp.at(-1).y-y,launchSpeed:a.floatSpeed,hand:a.hand,main:0,head:1,replay:0,stretch:0,travel:0,cover:0};
    for(let n=0;n<3*hz;n++){
      const hold=a.inSteps||a.t+dt<a.ideal+offset;
      tick({...zero,a1:hold},switchHelp ? {...zero,mx:.8,my:-.6} : zero);
      if(a.inSteps)continue;
      if(result.takeoff==null){result.takeoff=p.y-y;result.vy=p.vy;}
      if(!a.released&&p.hasBall&&p.action===a){
        const k=PH.dishRig(p),c=[b.x,b.y,b.z],u=a.t/a.ideal;
        const hand=a.hand>0?'R':'L',guide=hand==='R'?'L':'R';
        const clean=PH.dishRig({...p,grip:null,hasBall:false});
        result.main=Math.max(result.main,dist(k['hand'+hand],c));result.head=Math.min(result.head,dist(k.head,c));
        for(const s of ['R','L']){
          for(const pair of [['sh','el'],['el','hand']]){
            const len=j=>dist(j[pair[0]+s],j[pair[1]+s]);
            result.stretch=Math.max(result.stretch,Math.abs(len(clean)-len(k)));
          }
        }
        // 用实际录像帧重建，不能借用现场的 action 或 grip。
        const f=G.tape?.frames.at(-1),snap=f?.p[p.id];
        if(snap?.grip&&snap.z>.05){
          const rig=PH.dishRig({...p,...snap,action:null});
          result.replay=Math.max(result.replay,dist(rig['hand'+hand],[f.b.x,f.b.y,f.b.z]));
          result.samples=(result.samples||0)+1;
        }
        if(!result.mid&&u>=.47){
          result.mid=[p.pose.lean,p.pose.yaw*a.hand,p.pose.tilt*a.hand,p.pose['a'+hand+'p'],p.pose['a'+hand+'e'],p.pose[hand.toLowerCase()+'A']];
          result.guard=dist(k['hand'+guide],c);result.carry=[(b.x-p.x)*a.hand,b.y-p.y,b.z-p.z];
        }
        result.lastTravel=p.y-y;result.end=dist(k['hand'+guide],c);
      }
      if(result.hitAt==null&&a.impact)result.hitAt=p.y-y;
      if(result.release==null && (a.released||p.action!==a)){
        result.release=n;result.travel=p.y-y;result.cv=a.cv;result.cover=a.floatGuard||0;
        result.bump=a.bump;result.hit=a.cAir;result.impact=a.impact?.id;result.hitId=a.bodyBy;
      }
      if(result.release!=null&&b.state!=='shot')break;
    }
    return Object.assign(result,{released:a.released,contest:G.lastShot?.contest,made:G.lastShot?.made,reason:G.lastShot?.reason,pts:G.score[p.id],fga:G.stats[p.id].fga,blk:G.stats[d.id].blk});
  }
  function run(PH) {
    const reports=[];
    for(const hz of [60,120]) {
      const all=[],R=PH.render.BALL_R;
      const take=(key,options={})=>{
        const r=play(PH,key,{hz,...options});
        check(r.released&&r.fga===1&&r.pts===(r.made?2:0),'一次出手与终局得分必须一致',r);
        check(r.main<=R&&r.samples>0&&r.replay<=R&&r.stretch<.0001,'实战和录像都应握球且臂长不变',r);
        all.push(r);return r;
      };
      const open={},lay={};
      for(const key of ['kyrie','lebron','durant','curry','klay']){
        for(const kind of ['floater','lay']) {
          const opts={kind,manual:kind==='floater'};
          const right=take(key,opts),left=take(key,{...opts,side:-1});
          check(right.hand===1&&left.hand===-1&&dist(right.mid,left.mid)<.001&&dist(right.carry,left.carry)<.001,
            '左右手的实际肩、肘、提膝和球路应镜像',{right,left});
          check(right.head>.25&&right.end>.3&&right.pts===2,'空位抬球应留出头部净空，送球前分手',right);
          (opts.manual?open:lay)[key]=right;
        }
      }
      const run=Object.values(open);
      check(new Set(run.map(r=>r.label)).size===5&&run.every(r=>r.label),'详情应复用实际的五种抛投手法',run);
      for(const [i,a] of run.entries())for(const b of run.slice(i+1))
        check(dist(a.mid,b.mid)>.25&&dist(a.carry,b.carry)>.04,'同一脚步下，抛投姿势和实际球位都应有差异',{a,b});
      check(lay.lebron.guard<=R&&open.lebron.guard<=R&&lay.durant.guard>.4&&open.durant.guard>.4,'抱球与探篮应按阶段分手',{lay,open});
      const hang=take('kyrie',{kind:'lay',seed:7919,gap:1.8});
      check(hang.cv==='hang'&&hang.guard<=R&&hang.end>.3,'滞空阶段双手护球，离手前单手送球',hang);
      const glass=take('lebron',{kind:'lay',seed:1972}),high=take('lebron',{kind:'lay',seed:55433});
      const strong=take('lebron',{kind:'lay',gap:1.8,seed:39595});
      check(high.style==='high'&&glass.style==='glass'&&strong.style==='strong'&&strong.guard<=R&&
        high.guard>glass.guard&&glass.guard>strong.guard&&high.mid[3]>strong.mid[3]+.5,
        '高举提前抬手，打板过渡早于对抗强起',{high,glass,strong});
      for(const side of [-1,1]) {
        const pair=[.7,-.7].map(lateral=>take('kyrie',{gap:1.85,lateral,side,manual:true}));
        const [same,far]=pair;
        check(same.hand===side&&far.hand===side&&same.cover>0&&same.contest>open.kyrie.contest&&
          same.carry[0]<far.carry[0]-.1&&same.release===far.release&&same.travel===far.travel,
          '同侧来防收球转肩，保留脚步、出手手和时钟',pair);
      }
      for(const mode of ['2p','t3']) for(const fake of [true,false]) {
        const stop=take('jerome',{speed:0,manual:true,mode,fake});
        check(stop.style==='setFloat'&&stop.goal===0&&stop.vy===0&&stop.travel===0,'真人原地或假投收球后应原地抛投',stop);
      }
      const slow=take('jerome',{speed:1.2});
      check(slow.goal>0&&slow.goal<.15&&slow.vy===0&&slow.travel===slow.goal,'小步收停后不能凭空加速',slow);
      const plan={mode:'cpu',gap:2.35,seed:8092},running=take('jerome',plan),dead=take('jerome',{...plan,speed:0,dead:true});
      check(running.planned&&running.goal>.4&&running.travel>running.goal&&running.vy>2&&running.vy<=running.launchSpeed&&
        dead.planned&&dead.goal===0&&dead.travel===0,'电脑真实选择的落点和起跳速度必须保留',{running,dead});
      const miss=take('jerome',{gap:1.5,offset:-.13});
      check(!miss.made&&!miss.pts&&miss.contest>0,'提前松手仍可受干扰投失',miss);
      const free=take('jerome');
      check(free.style==='runner'&&free.travel>.65&&free.vy>2,'跑抛要保留水平动量',free);
      // 同一落点只改变防守人的距离。用实际离手前最后一帧区分空中接触和球出手后的接触。
      const radius=PH.game.K.bdR;
      try {
        for(const r of [.78,.64]){
          PH.TUNE.set('l1_bdR',r);
          const gap=free.lastTravel+r;
          const touch=take('jerome',{gap:gap-.01,lateral:0}),outside=take('jerome',{gap:gap+.03,lateral:0});
          check(touch.hit&&touch.impact===3&&touch.bump>0&&!outside.hit&&touch.contest>outside.contest,
            '空中接触应严格按实体半径判定',{r,touch,outside});
        }
      } finally { PH.TUNE.set('l1_bdR',radius); }
      const help=take('jerome',{gap:2.35,switchHelp:true,seed:2197});
      check(help.hitAt>help.takeoff&&help.impact===4&&help.hitId===4&&help.travel>help.hitAt&&help.travel<free.travel,
        '先起跳，补防者再从侧面接触，沿肩侧保留剩余动量',help);
      reports.push({hz,plays:all.length,forms:run.map(r=>r.label),maxHand:Math.max(...all.map(r=>r.main)),
        maxReplay:Math.max(...all.map(r=>r.replay)),minHead:Math.min(...all.map(r=>r.head)),runner:free.travel,help:help.travel});
    }
    return reports;
  }
  if(typeof module==='object')module.exports={play,run};else root.FinishVariety={play,run};
})(typeof window==='undefined'?globalThis:window);

if(typeof require==='function'&&require.main===module) {
  const PH=require('./replay-record.cjs').load(null,()=>.42,true);
  if(process.argv[2])PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8')));
  console.log('PASS',module.exports.run(PH));
}
