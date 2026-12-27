// node qa/rim-foul-contact.cjs   固定攻防人和站位，比较侧向起跳与正面碰撞。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ctx = vm.createContext({console, setTimeout(){}, performance:{now:()=>0}});
ctx.window = ctx;
for (const n of ['tune','ptype','bound-defaults','render','roster','measurements','r5','r2k','game','b5']) {
  vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../js/'+n+'.js'),'utf8'),ctx,{filename:n+'.js'});
}
const {game} = ctx.PH, {G,t5:A,_dbg:dbg} = game;
game.setAudioSink(()=>{});
G.vopt.replay=false;
const dt=1/60;
function series(mode,v,side,probe=null) {
  let calls=0, andOne=0, changed=0, tookOff=0, nearest=9;
  for (let i=0;i<(probe?1:24);i++) {
    if (mode==='2p') {
      A.end();
      game.newGame({mode,arch0:'ad',arch1:'ad'});
      A.checkStep(9);
    } else {
      A.begin([A.makePlayer(0,'ad','p1'),A.makePlayer(1,'ad','p2')],{half:true,clock:14,target:21});
    }
    Object.assign(G,{time:1,phase:'live',off:0,fouls:true,travel:true,chk:null,intro:null,needClear:false});
    const [p,d]=G.players, speed=v==='stand'?0:5.5;
    Object.assign(p,{x:0,y:A.HOOP.y-(v==='stand' ? .95:v==='dunk'?3.6:3),z:0,vx:0,vy:speed,speed,face:Math.PI/2,hasBall:true,opp:d});
    Object.assign(d,{x:probe?.x??(side?2:0),y:A.HOOP.y-(probe?.dy??.32),z:0,vx:0,vy:0,face:-Math.PI/2,hasBall:false,opp:p,stance:true});
    p.sk.cd=d.sk.cd=99;
    Object.assign(G.ball,{state:'held',holder:0,x:p.x,y:p.y,z:1,dead:false});
    game.seed(101+(probe?.lead??i)*12734);
    assert.ok(dbg.startFinish(p,{mx:0,my:1,finishPick:{v}},'planned',v==='normal'?'a1':'a2'));
    nearest=Math.min(nearest,Math.hypot(p.x-d.x,p.y-d.y));
    let air=0, converted=false, jumped=false, last;
    for(let f=0;f<160;f++) {
      const a=p.action, o=A.zeroInp(), g=A.zeroInp();
      if (a?.type==='dunk'||a?.type==='layup') {
        last=a;
        if (!a.inSteps) air++;
        if (a.dk0) converted=true;
        o[a.btn]=a.inSteps || (a.type==='layup' && a.t+dt/2<a.ideal);
      }
      g.a3=true;
      g.a1=side && air===(probe?.lead??11);
      if (mode==='2p') game.tick(dt,q=>q===p?o:g);
      else A.step([o,g],dt);
      if (d.action?.type==='block' && d.z>.18) jumped=true;
      if (p.hasBall) nearest=Math.min(nearest,Math.hypot(p.x-d.x,p.y-d.y));
      if (G.phase!=='live' || G.lastShot && G.ball.state!=='shot') break;
    }
    const fouls=G.stats[1].pf||0;
    assert.ok(fouls<=1 && !(fouls && G.stats[1].blk),'一次接触只结算一次');
    if(probe) return {touch:last.shotTouches?.[d.id],fouls,ft:G.ft?.total||0,blk:G.stats[d.id].blk||0};
    if (G.ft) {
      assert.equal(fouls,1);
      assert.equal(G.ft.total,G.stats[0].fg?1:2);
      if (G.stats[0].fg && converted) andOne++;
      calls++;
    }
    if (converted) changed++;
    if (jumped) tookOff++;
  }
  return {calls,andOne,changed,tookOff,nearest};
}
for (const mode of ['2p','t3']) {
  for (const [v,x,dy,lead] of [['normal',.75,1.1,9],['stand',.75,.32,3],['normal',-.75,1.1,3],['stand',.75,.7,1]]) {
    const r=series(mode,v,true,{x,dy,lead});
    assert(!r.touch?.side && !r.ft && !r.fouls && (r.touch?.ball || r.blk), '防守手先碰球不能记打手');
    if(lead===1) assert.equal(r.blk,1,'站扣先触球只记一次封盖');
  }
  const body=series(mode,'stand',false);
  assert.ok(body.nearest<.74 && body.changed && body.calls && body.andOne,'站扣接触后改上篮仍可二加一');
  for (const v of ['normal','dunk','stand']) {
    const away=series(mode,v,true);
    assert.ok(away.tookOff && away.nearest>1,'侧向起跳，未发生身体碰撞');
    assert.equal(away.calls,0,mode+' '+v+' 不得只看干扰值吹犯规');
  }
}
console.log('PASS: 侧向无接触不吹，真实站扣转上篮保留二加一');
