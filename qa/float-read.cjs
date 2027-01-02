// node qa/float-read.cjs --profile C1.json
// 同一站位、同一随机种子。只在起手后第 3–19 帧改变领防输入，进攻交给经理人。
function checkFloatRead(PH,trial) {
  const {G,t5:A}=PH.game, rows=[];
  function replay(arch,defense,mx,my,vx=.8) {
    const step=A.step, reads=[], prefix=[];
    const check=(ok,msg)=>{if(!ok)throw Error([arch,defense,msg].join(' '))};
    let f=0, move, exit, inputs=0, shot, bounce;
    A.step=function(ins,...args){
      const h=G.players[0], b=G.ball, cmd=ins[0];
      f++;
      if(f>=3 && f<=19)ins[3]={...A.zeroInp(),mx,my,sprint:true};
      if(!exit && cmd.a3)inputs++;
      if(cmd.floatExit) {
        check(h.action===move && A.floatWindow(h) && !move.handleHits && !move.dropping,'读防时已失球或下拍');
        const rig=PH.dishRig(h),hand=move.h0>0?rig.handR:rig.handL;
        check(Math.hypot(b.x-hand[0],b.y-hand[1],b.z-hand[2])<.155,'高点手球分离');
        reads.push({f,pick:cmd.floatExit.pick});
      }
      const result=step.call(this,ins,...args);
      if(f===1)move=h.action;
      if(!reads.length && !exit)prefix.push([h.x,h.y,b.x,b.y,b.z]);
      if(!exit && h.action!==move)exit={f,x:h.x,y:h.y,hand:h.hand,action:h.action};
      if(!exit && move?.handleHits && !bounce)bounce={f,z:b.z};
      if(!shot && b.state==='shot')shot=f;
      return result;
    };
    let r;
    try{r=trial({arch,vx,y:1.92,pace:3.4,depth:6.5,big:'portis'})}
    finally{A.step=step}
    if(defense==='open') {
      check(move?.kind==='cross' && !move.floatCross && !reads.length,'已打开的方向仍停步');
      return;
    }
    check(inputs===1 && move?.floatCross && reads.length===1 && exit,'重复起手、漏读或没有退出动作');
    const {pick,f:at}=reads[0];
    check(at>2 && at<=exit.f && move.floatCross.lock===pick,'读防未锁定');
    if(pick==='pull') {
      check(exit.f===at && !bounce && exit.action?.v==='pullup' && exit.action.shotPickup?.arm &&
        shot>at && r.result==='shot','干拔必须从实际球位接投并离手');
    } else {
      const side=pick==='drive'?1:-1;
      check(bounce?.f>at && bounce.z===.13 && move.handleHits===1 && exit.hand===side &&
        side*exit.x>.55,'实际触地、换手或蹬出与选择不符');
    }
    rows.push({arch,defense,at,pick,hit:bounce?.f,end:exit.f,x:exit.x,y:exit.y,shot,result:r.result});
    return {pick,prefix:JSON.stringify(prefix)};
  }
  for(const arch of ['kyrie','luka','holiday']){
    const a=replay(arch,'left',-1,0), b=replay(arch,'right',1,0);
    const c=replay(arch,'back',0,1), d=replay(arch,'stay',0,0);
    if([b,c,d].some(x=>x.prefix!==a.prefix))throw Error(arch+' 读防前已改变起手');
    if(a.pick!=='drive'||b.pick!=='cross'||d.pick!=='cross')throw Error(arch+' 未按封堵方向选边');
    if(c.pick!==(arch==='kyrie'?'pull':'cross'))throw Error(arch+' 沉退后没有区分急停出手窗口');
    replay(arch,'open',0,1,2.2);
  }
  return rows;
}
if(typeof module==='object'){
  const {trial}=require('./brain-handles.cjs');
  // 默认使用仓库已有的 C1 快照，保持与录像回合同一套起手和晃开规则。
  if(!process.argv.includes('--profile'))global.PH.TUNE.load(require('./block-swat-c1.json'));
  console.table(checkFloatRead(global.PH,trial));
}
