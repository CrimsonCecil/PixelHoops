// 同一扣篮过程下对照防守落位、移动与两侧手位。浏览器可加载同样的用例。
(() => {
  const cases = {
    open: { name: '单侧有出手空间', key: 'edwards' },
    closed: { name: '两侧都被协防占住', key: 'edwards' },
    set: { name: '合理冲撞区外提前站定', key: 'jjj' },
    late: { name: '起跳后横移补防', key: 'jjj' },
    arc: { name: '合理冲撞区内提前站定', key: 'jjj' },
  };
  function stage(P, name, seed, fouls = true, shooter, {guard='shaq',angle=0,allowSwitch=false}={}) {
    const { game, T3, TUNE, airDkQA: Q } = P, { G, t5: A } = game, H = P.render.HOOP, C = cases[name];
    T3.stop();
    T3.start({ slots: ['trae','reggiemiller',shooter || C.key,'lebron','curry',guard].map(arch=>({arch,role:'human'})),
      local:2, replay:false, fouls, target:21 });
    game.introEnd(); if (!allowSwitch) TUNE.set('l1_cvD2L', 0); // 从起跳开始比较，排除起跳前就改上篮。
    Object.assign(G,{off:0,phase:'live',time:15,chk:null,needClear:false,shotClock:15,lastShot:null});
    const [g,w,p,c,l,d]=G.players, y0=name==='arc'?10.56:8.75, u=0.43, E=u*u*(3-2*u);
    const yp=y0+(H.y-0.5-y0)*E, yd=yp+0.52;
    const positions=[[-4.65,8.75],[5,8.6],[0,y0],[-4,10],[4,10],[0,yd]];
    G.players.forEach((q,i)=>{
      const [u,v]=positions[i], x=u*Math.cos(angle)-(v-H.y)*Math.sin(angle), y=H.y+u*Math.sin(angle)+(v-H.y)*Math.cos(angle);
      Object.assign(q,{x,y,z:0,vx:0,vy:0,vz:0,face:(i<3?Math.PI/2:-Math.PI/2)+angle,stam:100,off:false,action:null,
        hasBall:i===2,cd:0,stun:0,knock:null,bodyGuardUntil:-1});
    });
    if(name==='late')d.x=1.14;
    if(name==='open'||name==='closed') { d.x=0.44; d.y=yp+0.39; d.face=0; }
    if(name==='closed') { c.x=-0.73;c.y=yp+0.78;l.x=0.73;l.y=yp+0.78; }
    Object.assign(p,{vx:-5.2*Math.sin(angle),vy:5.2*Math.cos(angle),speed:5.2,opp:d});
    d.opp=p;c.opp=g;l.opp=w;g.opp=c;w.opp=l;
    const marks=new Map([[d,p],[c,g],[l,w]]);Object.assign(T3.T,{marks,defTeam:1,cover:null});
    Object.assign(G.ball,{state:'held',holder:p.id,x:p.x,y:p.y,z:1.04,dead:false,noPick:0,wasShot:false});
    G.forceDunk='one'; game.seed(seed);
    game._dbg.startDunk(p,game._dbg.finPlan(p),'a2','side',1);
    const a=p.action;Q.dunkTakeoff(p,a);
    a.t=u*a.T*0.8;Q.updateAction(p,A.zeroInp(),0);
    if(name==='late') { d.x=.22; d.y=yd; d.vx=-1.9; d.vy=-1.05; d.face=Math.atan2(p.y-d.y,p.x-d.x); }
    const z=p.z;
    game.seed(seed);
    const events=[];game.setAudioSink((...e)=>events.push(e));
    function contact() { Q.finContact(p,d); }
    function step() { T3.tick(1/60,{}); }
    return {G,A,p,d,a,z,events,contact,step,mode:name};
  }
  function run(P, name, seed, fouls = true) {
    const S=stage(P,name,seed,fouls),{ G,p,a,d }=S; S.contact();
    const switched=p.action?.type==='layup', hand=switched?p.action.hand:null;
    let kind, atRelease;
    for(let i=0;i<55;i++){
      if(G.foulStop?.charge){kind='charge';break;}
      if(G.foulStop && G.ft){kind='defense';break;}
      if(G.lastShot){
        atRelease={z:p.z,t:G.time};
        kind=G.lastShot.dropped?'drop':G.lastShot.blocked?'block':G.lastShot.made?'made':'miss';
        break;
      }
      S.step();
    }
    P.game.setAudioSink(null);
    return {...S,kind,read:a.airBody?.kind,blocking:!!G.ft?.blocking,switched,hand,atRelease};
  }
  const QA={cases,stage,run};
  if(typeof module==='object') module.exports=QA; else window.AirDunkQA=QA;
})();

if (typeof require==='function' && require.main===module) {
  const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
  const before=process.argv[2]==='--before', ref=process.argv[3]||'HEAD';
  const ctx=vm.createContext({console,performance:{now:()=>0},setTimeout(){},clearTimeout(){},navigator:{getGamepads:()=>[]}});
  ctx.window=ctx;ctx.Math=Object.assign(Object.create(Math),{random:()=>0.475});
  ctx.PH={input:{endTick(){},read:()=>ctx.PH.game.t5.zeroInp()}};
  for(const name of ['tape','tune','ptype','render','roster','measurements','r5','r2k','game','team3','b5']){
    const file='js/'+name+'.js';
    let src=before?execFileSync('git',['show',ref+':'+file],{encoding:'utf8',maxBuffer:8e6}):fs.readFileSync(file,'utf8');
    if(name==='game')src=src.replace('PH.game = {','PH.airDkQA = { dunkTakeoff, finContact, updateAction, startBlock }; PH.game = {');
    vm.runInContext(src,ctx,{filename:file});
  }
  const {cases,run}=module.exports, P=ctx.PH, runs=160, result={};
  const profile=process.argv.indexOf('--profile');
  if(profile>=0) P.TUNE.load(JSON.parse(fs.readFileSync(process.argv[profile+1],'utf8').replace(/^﻿/,'')));
  if (!before) {
    // 同一站位换扣将，同一扣将换站定/起跳防守。先由真实身体接触判定挡停。
    for (const key of ['edwards','gobert']) {
      for (const jump of [false,true]) {
        const s=module.exports.stage(P,'closed',8092,false,key), {G,p,d,a,step}=s;
        s.contact();
        assert.equal(a.stall?.defender,d.id);
        const helper=jump && key==='gobert' && G.players[0];
        let dropped=false, landed=false, attacker=false, looseFrames=0, caught=false;
        for (let j=0;j<90;j++) {
          if (jump && j===18) P.airDkQA.startBlock(d,s.A.zeroInp());
          step();
          if (!G.lastShot) continue;
          assert(G.lastShot.dropped && !G.lastShot.blocked);
          if (!dropped) {
            assert.equal(G.ball.dunkDropFrom,p.id);
            assert.equal(d.z>0,jump);
            // 固定接应站位，不修改散球轨迹或触球时间。
            if (helper) Object.assign(helper,{x:G.ball.x,y:G.ball.y+.60,face:-Math.PI/2});
            dropped=true;
          }
          if (d.z>0) {
            assert.equal(d.contactFall?.kind,'dropGuard');
            assert(!s.A.chaseDunkDrop(d,G.ball));
          } else if (!landed) {
            assert(d.stun>0 && d.knock==='stagger');
            assert(!s.A.chaseDunkDrop(d,G.ball));
            landed=true;
          }
          if (!p.z && p.stun>0 && p.knock==='fall') attacker=true;
          if (G.ball.state==='loose') looseFrames++;
          if (helper && !caught && G.ball.state==='held') {
            assert.equal(G.ball.scoop?.id,helper.id);
            assert(d.z>0 || d.stun>0);
            assert.equal(G.stats[p.id].tov,0);
            caught=true;
          }
          if (jump && (!landed || d.stun>0)) assert(!d.hasBall,'起跳者恢复前不得捡球');
          if (landed && attacker && !d.stun) break;
        }
        assert(dropped && landed && attacker && looseFrames>13);
        if (helper) assert(caught,'两人还未恢复时，第三人可以捡回球');
        assert.equal(G.stats[d.id].blk,0);
        assert.equal(G.stats[p.id].fga,0);
        P.game.setAudioSink(null);
      }
    }
  }
  for(const name in cases){
    const r={layup:0,charge:0,defense:0,drop:0,other:0};
    let observed={};
    for(let i=0;i<runs;i++){
      const s=run(P,name,7919*(i+1)+173);
      assert(s.kind,name+' resolves the attempt');
      const k=s.kind==='charge'||s.kind==='defense'?s.kind:s.switched?'layup':s.kind==='drop'?'drop':'other';
      r[k]++;observed[k]=7919*(i+1)+173;
      if(!before && s.kind==='charge') assert.equal(s.G.foulStop.offender,s.p.id);
    }
    result[name]={...r,seeds:observed};
  }
  if(!before){
    const {open,closed,set,late,arc}=result;
    assert(open.layup>runs*0.5&&open.drop>0&&open.charge===0,'开放侧有机会改上篮，仍留脱手概率');
    assert(closed.layup===0&&closed.drop===runs,'两侧都堵住，无犯规时仍落为脱手');
    assert(set.charge>0&&set.drop>0&&set.defense===0,'提前占位只可吹进攻犯规或不吹');
    assert(late.defense>0&&late.drop>0&&late.charge===0,'晚到撞实只可吹阻挡或不吹');
    assert(arc.charge===0&&arc.defense===0,'合理冲撞区不吹进攻犯规，站定也不会自动变成阻挡');
    const lay=run(P,'open',open.seeds.layup);
    assert(lay.switched&&lay.hand===-1&&lay.atRelease.z>0,'沿远离防守的那一侧换手并在落地前出球');
    const off=run(P,'set',set.seeds.charge);
    assert.equal(off.read,'set');assert.equal(off.G.stats[off.p.id].pf,1);
    assert.equal(off.G.stats[off.p.id].tov,0);
    P.game.setAudioSink((...ev)=>off.events.push(ev));
    for(let i=0;i<150&&off.G.phase!=='check';i++)off.step();
    assert.equal(off.G.off,1);assert.equal(off.G.banner.text,'进攻犯规');
    assert.equal(off.G.stats[off.p.id].tov,1);assert.equal(off.G.stats[off.p.id].fga,0);
    assert.equal(off.G.stats[off.d.id].pf||0,0);assert(!off.G.ft);
    assert.equal(off.events.filter(e=>e[1]==='foulWhistle').length,1);
    assert(off.events.some(e=>e[0]==='vo'&&e[1]==='jjj'&&e[2]==='foulCharge'),'进攻犯规配音给真实撞人者');
    const def=run(P,'late',late.seeds.defense);
    assert(def.read==='late'&&def.blocking);
    P.game.setAudioSink((...ev)=>def.events.push(ev));
    for(let i=0;i<180&&def.G.phase!=='ft';i++)def.step();
    assert.equal(def.G.phase,'ft');assert.equal(def.G.banner.text,'防守阻挡');
    assert.equal(def.G.ft.id,def.p.id);assert.equal(def.G.ft.total,2);
    assert.equal(def.G.stats[def.d.id].pf,1);assert.equal(def.G.stats[def.p.id].tov,0);
    assert.equal(def.G.stats[def.p.id].fga,0);assert.equal(def.G.stats[def.d.id].blk,0);
    assert.equal(def.events.filter(e=>e[1]==='foulWhistle').length,1);
    assert(!run(P,'set',set.seeds.charge,false).G.foulStop);
    assert(!run(P,'late',late.seeds.defense,false).G.foulStop);
    P.TUNE.set('l1_foulAirBlock',0);
    assert(!run(P,'late',late.seeds.defense).G.foulStop,'阻挡概率关闭就不补吹第二次');
    P.TUNE.reset('l1_foulAirBlock');
  }
  console.log(JSON.stringify(result,null,2));
}
