// 3V3 吹杨等 12-07 20:18 (3)，录像 0:43.73 和 2:53.23 按 B 时的六人站位。
// 录像不存战术状态：重建持球和对位，挡墙接触、运球、传接球和出手都由比赛循环产生。
(() => {
  const dt = 1/60, keys = ['trae','reggiemiller','jjj','white','zion','kessler'];
  const clips = {
    chain: { age:0.633, hold:0.85, marks:[0,1,2], score:[2,4], pos:[
      [-0.095,5.373,0,0,1.557,100], [2.758,6.112,-6.517,0.819,-3.21,77.575],
      [0.606,6.747,-2.547,-5.999,-2.102,89.461], [-0.131,7.057,-0.101,-0.562,-1.559,99.984],
      [2.92,7.512,-3.257,-1.269,-2.47,100], [1.054,8.824,-2.371,-3.896,-14.691,100]
    ] },
    split: { age:0.134, hold:1.1, marks:[0,2,1], score:[12,12], pos:[
      [-5.956,7.313,0,0,0.543,100], [3.503,5.97,0,0,3.881,100], [-4.275,7.625,0,0,2.146,89.326,0.103],
      [-4.72,8.303,0,0,-2.521,97.108,0.103], [-3.315,8.145,-3.163,3.936,-4.039,100], [3.106,6.872,-0.219,2.662,-3.822,100]
    ] }
  };
  function stage(PH,scene,seed=43) {
    const clip = scene==='chain' ? clips.chain : clips.split, {game,T3}=PH, {G,t5:A}=game, T=T3.T;
    T3.stop(); game.seed(seed);
    T3.start({ slots:keys.map((arch,i)=>({arch,role:i===2?'human':'cpu'})),clock:24,local:2,replay:false });
    A.checkStep(2);
    Object.assign(G,{ time:30, phase:'live', off:0, score:clip.score.slice(), shotClock:17, tape:null, chk:null, intro:null, banner:null, needClear:false, clearOk:null });
    const [h,w,s]=G.players;
    G.players.forEach((p,i)=>{
      const [x,y,vx,vy,face,stam,stun=0]=clip.pos[i];
      Object.assign(p,{x,y,vx,vy,face,stam,stun,cd:0,z:0,vz:0,speed:Math.hypot(vx,vy),action:null,hasBall:false});
    });
    Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
    A.pickup(h); G.needClear=false;
    Object.assign(h,{gather:false,dribDead:false,gotT:G.time-Math.max(0.3,clip.age),gaUsed:true,catchDribbled:true,m3:{m:'org',on:true}});
    const marks=new Map(clip.marks.map((id,i)=>[G.players[i+3],G.players[id]]));
    marks.forEach((p,q)=>{q.opp=p;p.opp=q;});
    Object.assign(T,{marks,acquired:h.gotT,defTeam:1,nextPass:0,nextPick:G.time+3,cover:null,swap:null});
    const angle=Math.atan2(s.x,A.HOOP.y-s.y)-0.32, target={x:7.03*Math.sin(angle),y:A.HOOP.y-7.03*Math.cos(angle)};
    const tick=T3.tick, at=G.time, out={moves:[]};
    let frame=0, seen=null, heldShots=0, leave=false;
    function step() {
      const pop = scene==='pop' || scene==='deny', B=pop ? !leave : frame*dt<clip.hold;
      const dx=target.x-s.x,dy=target.y-s.y,n=Math.hypot(dx,dy),len=Math.max(0.65,n);
      const drive=!B && pop && !s.hasBall, shoot=pop && s.hasBall && out.catch!=null && ++heldShots<=22;
      const input={2:{...A.zeroInp(), mx:drive?dx/len:0, my:drive?dy/len:0,sprint:drive&&n>1.7,a1:shoot,k3:{B,X:shoot}}};
      if (pop && !B) {
        // 同样的起点和小贾的摇杆：怀特追后卫，锡安选择上提延误或跟外弹。
        const f=A.finPlan(h);
        for(const guard of G.players.slice(3,5)){
          guard.ctrl='p1';
          const trail=guard.id===3, offset=trail?-0.6:1.35;
          const defense=!trail&&scene==='deny'?target:{x:h.x+f.h.x*offset,y:h.y+f.h.y*offset};
          const x=defense.x-guard.x,y=defense.y-guard.y,k=Math.max(0.6,Math.hypot(x,y));
          input[guard.id]={...A.zeroInp(),mx:x/k,my:y/k,sprint:k>1.2,a3:k<1.2};
        }
      }
      tick(dt,input);
      const t=G.time-at;
      if (T.pick?.contact?.target===h) out.hit??=t;
      if (out.hit!=null && frame>=22 && t+1e-8>=out.hit+4*dt) leave=true;
      if (!B) out.release??=t;
      const move=h.action?.type==='move' ? h.action : null;
      if(move && move!==seen) out.moves.push({key:move.mv||move.kind,at:t});
      seen=move;
      if(T.pass?.from===h && !out.pass) out.pass={to:T.pass.to.arch.key,at:t,pop:!!T.pass.manualPop};
      if(s.hasBall && !out.catch && T.lastPass?.from===h)out.catch={at:t,arc:game.isThree(s.x,s.y),pop:T.lastPass.pop};
      if(!out.shot && [h.id,s.id].includes(G.lastShot?.who)) {
        const shot=G.lastShot;
        out.shot={at:t,who:G.players[shot.who].arch.key,pts:shot.pts,zone:shot.zone,style:shot.shotStyle,contest:shot.contest};
      }
      frame++;
    }
    return {G,T,h,w,s,at,step,out};
  }
  // 真人持球：LB 松在分拆前；电脑持球：让大个用移动输入上提延误，测试自己找外弹。
  function popDrill(PH, human, showAt=38) {
    const {game,T3}=PH,{G,t5:A}=game,T=T3.T,dt=1/60;
    T3.stop(); game.seed(7);
    const keys=['trae','reggiemiller',human?'jjj':'kat','white','zion','kessler'];
    T3.start({slots:keys.map((arch,i)=>({arch,role:i===1||i>=3||human&&i===0?'human':'cpu'})),
      local:human?0:1,clock:24,replay:false});
    A.checkStep(2); Object.assign(G,{time:30,phase:'live',off:0,score:[12,12],shotClock:17,tape:null,chk:null,intro:null,banner:null});
    const [h,w,s,d,weak,big]=G.players;
    const pos=[[-.4,4.85],[-6.75,10.9],[1.1,8.5],[.05,6.25],[-5.95,10.6],human?[.15,9.4]:[-1.4,8.4]];
    G.players.forEach((p,i)=>{const [x,y]=pos[i];Object.assign(p,{x,y,vx:0,vy:0,z:0,vz:0,speed:0,action:null,hasBall:false,stun:0,cd:0});});
    Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false}); A.pickup(h); G.needClear=false;
    Object.assign(h,{gotT:28.3,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,m3:{m:'pnr',on:true}});
    s.m3={m:'screen',on:false};
    const marks=new Map([[d,h],[weak,w],[big,s]]);
    marks.forEach((q,p)=>{p.opp=q;q.opp=p;}); Object.assign(T,{marks,defTeam:1,acquired:h.gotT,nextPick:0,nextPass:29});
    let wall, asked=false, ready=null, reason;
    const out={};
    T.decisionTest=e=>{if(e.player===h.id)reason=e.reason;};
    for(let i=0;i<220;i++){
      const inputs={},z=A.zeroInp();
      if(human) {
        const use=wall?.planted&&i<60;
        inputs[h.id]={...z,mx:use?-.68:0,my:use?.74:0,sprint:!!use,k3:{LB:i<20}};
        if(ready!=null&&i>=ready+2&&!asked){inputs[h.id].k3={RB:true,B:true};asked=true;}
      } else if(i>=showAt&&!T.pass&&h.hasBall) {
        const hx=A.HOOP.x-h.x,hy=A.HOOP.y-h.y,l=Math.hypot(hx,hy)||1;
        const dx=h.x+1.25*hx/l-big.x,dy=h.y+1.25*hy/l-big.y,k=Math.max(.5,Math.hypot(dx,dy));
        inputs[big.id]={...z,mx:dx/k,my:dy/k,sprint:k>1.25,a3:k<1};
      }
      T3.tick(dt,inputs);
      wall??=T.pick;
      if(wall?.wantPop)out.held=true;
      if(wall?.phase==='roll'&&wall.pop) {
        out.split??=i*dt;
        if(Math.hypot(s.x-wall.spot.x,s.y-wall.spot.y)<.5&&s.speed<2.1) ready??=i;
      }
      if(T.pass?.from===h && !out.pass)out.pass={to:T.pass.to.arch.key,pop:!!T.pass.route?.pop,reason};
      if(T.lastPass?.to===s && s.hasBall)out.caught=true;
      if(G.lastShot){out.shot={who:G.lastShot.who,pts:G.lastShot.pts,contest:G.lastShot.contest};break;}
    }
    delete T.decisionTest;
    return out;
  }
  const api={stage,popDrill};
  if(typeof module==='object')module.exports=api;
  else window.ScreenReadsQA=api;
})();

if(typeof require==='function' && require.main===module) {
  const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
  const opt=k=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:null;
  const root=opt('--root')||path.resolve(__dirname,'..');
  let rand=43;
  const ph=require(path.join(root,'qa/replay-record.cjs')).load(null,()=>((rand=(Math.imul(rand,1664525)+1013904223)>>>0)/2**32));
  if(opt('--profile'))ph.TUNE.load(JSON.parse(fs.readFileSync(opt('--profile'),'utf8')));
  const results={};
  for(const scene of ['chain','keep','pop','deny']) {
    const S=module.exports.stage(ph,scene,rand=43);
    for(let i=0;i<244;i++){
      S.step();
      if(S.out.shot || S.out.pass && !S.T.pass && !S.s.hasBall) break;
    }
    results[scene]=S.out;
  }
  for(const human of [true,false]){
    rand=7;
    results[human?'called':'ai']=module.exports.popDrill(ph,human);
  }
  // 同站位内线早四帧上提，检查持球人有挡投和被封回传两种结果。
  rand=7;
  results.show=module.exports.popDrill(ph,false,34);
  console.log(JSON.stringify(results,(_,v)=>typeof v==='number'?+v.toFixed(3):v));
  if(!process.argv.includes('--report')){
    const {chain,keep,pop,deny}=results;
    assert(chain.hit && chain.moves.filter(m=>m.at>=chain.hit).length>=2 && (!chain.pass || chain.pass.at>chain.moves[1].at),'真实借挡后完成两段运球，再读出球或自己进攻');
    assert(keep.hit && !keep.pass && keep.shot?.who==='trae','小贾继续做墙、中路打开，持球人自己终结');
    assert(pop.hit && pop.pass?.pop && pop.pass.to==='jjj' && pop.catch?.arc && pop.catch.pop &&
      pop.shot?.who==='jjj' && pop.shot.pts===3,'小贾松 B 向外跑，不按要球键也能接稳并由玩家投三分');
    assert(deny.hit && !deny.pass?.pop,'同一外弹路线被跟住时不强塞');
    assert(!results.ai.pass && results.ai.shot?.who===0 && results.ai.shot.pts===3 && results.ai.shot.contest<.22,
      '延误没赶上，持球人利用借挡空位投三分');
    for (const r of [results.called,results.show]) assert(r.pass?.pop && r.caught && r.shot?.who===2 && r.shot.pts===3,
      '真人传给叫来外弹的射手、双电脑挡拆遇到延误，都能接到并完成三分');
    assert(results.called.held && results.called.split>20/60,'长按 LB 的意图能保留到松键以后的分拆');
  }
}
