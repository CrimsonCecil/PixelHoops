// 3V3 真人与 AI 同场。经由正式输入、动作及球路，分别核对两档 AI。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const option = k => process.argv.includes(k) ? process.argv[process.argv.indexOf(k)+1] : null;
const root = path.resolve(option('--root') || path.join(__dirname,'..'));
const ctx = vm.createContext({performance:{now:()=>0}, addEventListener(){}, setTimeout(){}, clearTimeout(){}, navigator:{getGamepads:()=>[]}});
ctx.window = ctx;
for (const name of ['tune','ptype','render','input','roster','measurements','r5','r2k','game','b5','tape','team3','brain3']) {
  vm.runInContext(fs.readFileSync(path.join(root,'js',name+'.js'),'utf8'),ctx,{filename:name+'.js'});
}
const {game,T3,TUNE} = ctx.PH, {G,t5:A} = game, {T} = T3, dt=1/60;
if (option('--profile')) TUNE.load(JSON.parse(fs.readFileSync(option('--profile'),'utf8')));
const lineup = ['jokic','kessler','gp2','lebron','durant','giannis'];
const open = [[-2,6.25],[3.2,8.5],[-5,9.3],[-5.5,10],[3.2,11.15],[5.9,11.3]];
const dist = (p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
function start(brain,{humans=[0,2,3,4,5],team=false,keys=lineup,seed=13}={}) {
  T3.stop(); game.seed(seed);
  T3.start({slots:keys.map((arch,i)=>({arch,role:humans.includes(i)?'human':'cpu'})),
    local:humans[0],teamControl:team,...(brain===undefined?{}:{brain}),target:21,clock:24,replay:false});
  assert.equal(!!T.brain,brain!==false,'手动局依开关启用大脑');
  assert(!T.manager);
  return G.players;
}
function scene(brain,{spots=open, ...opts}={}) {
  const P=start(brain,opts),h=P[0];
  Object.assign(G,{time:10,phase:'live',intro:null,off:0,needClear:false,shotClock:20,chk:null});
  P.forEach((p,i)=>Object.assign(p,{x:spots[i][0],y:spots[i][1],z:0,vx:0,vy:0,vz:0,stun:0,cd:0,speed:0,
    action:null,hasBall:i===0,off:false,prev:{},face:(p.tm?-1:1)*Math.PI/2,cutUntil:0,screen3:false}));
  Object.assign(G.ball,{state:'held',holder:h.id,x:h.x,y:h.y,z:1.2,dead:false,noPick:0});
  const marks = new Map(P.slice(3).map((q,i)=>[q,P[i]]));
  marks.forEach((p,q)=>{ p.opp=q; q.opp=p; });
  Object.assign(T,{marks,defTeam:1,cover:null,swap:null,pick:null,acquired:8,nextPass:9.8,nextPick:99});
  return P;
}
function tick(input={}) {
  const cmds={};
  for (const [id,q] of Object.entries(input)) cmds[id]={...A.zeroInp(),...q};
  T3.tick(dt,cmds);
}
function run(n,input={}) { for(let i=0;i<n;i++) tick(input); }
function wait(n,done,input={}) { for(let i=0;i<n && !done();i++) tick(input); return done(); }
const all=[0,1,2,3,4,5], cpuBall=[1,2,3,4,5];
const tests = {
  '多人输入与托管交还'(b) {
    const [h,p,s,a,d,q]=scene(b,{humans:all});
    run(35);
    assert(G.players.every((v,i)=>v.x===open[i][0]&&v.y===open[i][1]&&!v.action)&&h.hasBall,'无人输入须静止且无替打');
    run(25,{0:{mx:1},1:{mx:-1},5:{mx:-1}});
    assert(h.x>-1 && p.x<2.2 && q.x<4.9 && h.hasBall && !h.action,'持球、无球和防守输入各自独立');
    assert(s.x===-5 && a.x===-5.5 && d.x===3.2,'不得带动未操作的队友或对手');
    // 复现主机托管和收回时的控制权切换，保留物理速度。
    const ctrl=s.ctrl; s.ctrl='cpu';
    run(24);
    assert(dist(s,{x:-5,y:9.3})>.25,'托管只接手指定人');
    s.ctrl=ctrl; Object.assign(s.prev,{a1:true,a2:true,a3:true});
    const from=s.x;
    run(30,{2:{mx:1}});
    assert(s.x>from+.55 && !s.action && h.hasBall,'收回托管后真人决定移动');
  },
  '手动持球与真人接球'(b) {
    const [h,p]=scene(b,{humans:[0,1,3,4,5]});
    run(24,{1:{k3:{A:true}}});
    assert(h.hasBall&&!h.action&&!T.pass&&!T.request,'队友叫球不能替真人传球');
    tick({0:{pass:true,to:p,passKind:'chest'}});
    assert(T.pass?.to===p);
    assert(wait(60,()=>p.hasBall),'真人接到手动传球');
    run(20,{1:{my:-1}});
    assert(p.y<7.8 && p.hasBall && !p.action,'接球者执行自己的输入');
    tick({1:{a1:true,k3:{X:true}}});
    assert(p.action?.type==='shot','真人按键发起出手');
  },
  '指定角色与整队换控'(b) {
    for(const team of [false,true]){
      const [h,p]=scene(b,{team,humans:[0]});
      tick({0:{pass:true,to:p,passKind:'chest'}});
      assert(T.pass?.to===p);
      assert(wait(60,()=>p.hasBall),'电脑接到真人传球');
      if(!team) {assert(!T.control && h.ctrl!=='cpu' && p.ctrl==='cpu' && !T3.switchDefense(true));continue;}
      assert(T.control.p===p && h.ctrl==='cpu' && p.ctrl!=='cpu' && p.ring);
      // 接球前仍向右冲，接管后要先刹车、再向左移动。
      run(24,{1:{mx:-1}});
      const x=p.x;
      assert(p.vx < -1 && p.hasBall && !p.action,'接管后实际改变运球方向');
      run(6,{1:{mx:-1}});
      assert(p.x<x-.15 && p.hasBall,'接管后向摇杆方向移动');
      G.h5.turnover(3,'换边',p);
      assert(wait(150,()=>G.phase==='live') && G.off===1);
      const prev=T.control.p;
      assert(T3.switchDefense(true));
      const now=T.control.p;
      assert(now!==prev && prev.ctrl==='cpu' && !prev.ring && now.ring && !T3.switchDefense(true) && now===T.control.p,'长按不重复切人');
      const x0=now.x,dir=-Math.sign(x0);
      run(14,{[now.id]:{mx:dir}});
      assert(dir*(now.x-x0)>.3 && G.players.filter(v=>v.ctrl!=='cpu').length===1,'换控后防守人按摇杆走');
      T3.switchDefense(false);
      assert(T3.switchDefense(true) && T.control.p!==now);
    }
  },
  '手递手接应'(b) {
    const [h,p]=scene(b,{humans:[0]});
    tick({0:{mx:1,my:.43,handoff:true,k3:{}}});
    assert(T.handoff?.to===p && T.handoff.h===h);
    assert(wait(115,()=>p.hasBall) && dist(h,p)<1.9,'接应人跑向持球人并完成交接');
  },
  '真人要球与封线'(b) {
    for(const blocked of [true,false]){
      const [h,p,,a]=scene(b,{humans:cpuBall});
      T.acquired=G.time; T.nextPass=G.time+1.4;
      if(blocked) Object.assign(a,{x:(h.x+p.x)/2,y:(h.y+p.y)/2});
      tick({1:{k3:{A:true}}});
      if(blocked){assert(T.pass?.to!==p && T.request?.p===p,'封线时等待窗口');continue;}
      assert(T.pass?.from===h && T.pass.to===p && G.tape.passes.some(e=>e.via==='call'&&e.to===p.id),'安全要球可越过普通传球冷却');
      assert(wait(60,()=>p.hasBall),'要球落到本人手里');
    }
  },
  '长按传切并交还'(b) {
    const [h,p]=scene(b);
    tick({0:{mx:1,my:.43,k3:{A:true}}});
    assert(T.pass?.from===h && T.pass.to===p);
    run(28,{0:{my:1,k3:{A:true}}});
    assert(T.giveGo?.p===h && T.giveGo.to===p && h.y>7.75);
    const go={0:{my:1,k3:{}}};
    assert(wait(44,()=>T.pass?.from===p && T.pass.to===h,go),'松键后空切者接应回传');
    assert(wait(64,()=>h.hasBall,{0:{k3:{}}}),'回传实际到手');
  },
  '呼叫持球掩护'(b) {
    const [h,p]=scene(b,{spots:[[0,4.75],[3.8,7.5],[-6.7,9.3],[.05,6.25],[.5,9],[-5.8,9.4]]});
    run(24,{0:{k3:{LB:true}}});
    assert(T.pick?.h===h && T.pick.s===p && T.pick.called && T.pick.wantPop && p.x<2.9,'长按 LB 发起外弹指令');
    assert(wait(50,()=>p.screen3) && p.x<2 && h.hasBall && !h.action,'掩护人跑到位，持球人仍由真人控制');
  },
  '呼叫无球掩护'(b) {
    const [,p,s]=scene(b,{humans:[1,0,3,4,5]});
    tick({1:{k3:{LB:true}}});
    assert(T.pick?.offball && T.pick.s===s && T.pick.h===p);
    run(30);
    assert(s.x>-3 && p.x===3.2,'电脑挡人、真人未输入时不自动切入');
  },
  '包夹和取消'(b) {
    const [h,,,a,d]=scene(b,{humans:[3,0,1,2,5]});
    const before=dist(d,h);
    tick({3:{k3:{LB:true}}});
    assert(T.dbl?.p===d && T.dbl.h===h);
    run(20,{3:{k3:{}}});
    assert(before-dist(d,h)>1.25 && a.x===-5.5 && h.hasBall);
    tick({3:{k3:{LB:true}}});
    assert(!T.dbl);
  },
  '真人给队友掩护'(b) {
    const [h,p]=scene(b,{keys:['nash','bwallace','rallen','white','kessler','zion'],humans:[1,2,4,5],seed:7,
      spots:[[0,4.75],[.82,6.25],[-6.7,9.3],[.05,6.25],[.5,9],[-5.8,9.4]]});
    run(14,{1:{mx:1,k3:{B:true}}});
    assert(T.pick?.s===p && p.screen3 && Math.abs(p.x-.82)<.08,'B 站定优先于移动摇杆');
    assert(T.pick.manualUse?.h===h && h.x>.35 && h.y>5,'电脑主动绕向掩护侧');
    run(20,{1:{mx:1,k3:{}}});
    assert(!p.screen3 && p.x>1.1,'松开 B 恢复控制');
  },
  '呼叫投篮'(b) {
    const [h]=scene(b,{humans:cpuBall});
    tick({1:{k3:{X:true}}});
    assert(wait(22,()=>h.action?.type==='shot'),'空位队友回应投篮指令');
    assert(wait(68,()=>G.stats[h.id].fga>0),'实际出手');
  },
  '空接呼叫与禁区保护'(b) {
    for(const cover of [true,false]){
      const y=A.HOOP.y;
      const [h,p]=scene(b,{humans:cpuBall,seed:6*7919,keys:['nash','carter','kat','white','ad','zion'],
        spots:[[-4.8,y-5.7],[.85,y-2.45],[6.4,5.4],[-6.6,1.8],cover?[1.3,y-.22]:[5.7,6.2],[-5.1,10]]});
      Object.assign(p,{vy:2,speed:2,cutUntil:12});
      tick({1:{my:1,k3:{Y:true}}});
      wait(55,()=>T.pass?.oop,{1:{my:1}});
      if(cover){assert(!G.stats[h.id].alleyPass && !T.pass?.oop,'护筐已落位时不硬吊');continue;}
      const pass=T.pass;
      assert(pass?.oop?.manual && pass.to===p && G.tape.passes.some(e=>e.via==='alley-call'),'空接需真人掌握起跳时机');
      let pressed=false;
      for(let i=0;i<135 && T.pass===pass;i++){
        const tap=!pressed && pass.t>=0 && pass.duration-pass.t<=pass.oop.lead;
        pressed ||= tap;
        tick({1:{k3:{X:tap},my:p.y<pass.ty-.25?1:0}});
      }
      assert(pressed && p.action?.alley?.manual && wait(120,()=>G.lastShot?.alley?.manual),'接球人实际完成手动空接出手');
    }
  }
};
for (const b of [false,true]) {
  for (const [name,test] of Object.entries(tests)) {
    try { test(b); }
    catch (err) { err.message = (b ? '大脑' : '原版')+' · '+name+' · '+err.message; throw err; }
  }
}
// 只按真实的掩护和移动键。相同挡拆下让协防人守在不同的位置，观察实际出球和接稳。
for (const blocked of [false,true]) {
  const [h,s,,d,big] = scene(true, {
    keys:['nash','bwallace','jjj','white','kessler','zion'], humans:[1,2,4,5], seed:61,
    spots:[[0,4.75],[.82,6.25],[-6.7,9.3],[.05,6.25],[.5,9],[-5.8,9.4]]
  });
  assert(wait(90, () => T.pick?.hit && h.y>=s.y && dist(h,s)<1.25, {1:{screen:true}}));
  Object.assign(d,{ctrl:'p1',x:s.x-.29,y:s.y-.83,vx:0,vy:0});
  Object.assign(big,{x:h.x+(blocked?-.3:.25),y:h.y+(blocked?1.7:.9),vx:0,vy:0});
  const mx=blocked?-.6:-.28, move={1:{mx,my:Math.sqrt(1-mx*mx),sprint:true}};
  const before=dist(h,s);
  tick(move);
  assert.equal(T.manualRoll?.s,s);
  assert.equal(T.brain.last[0].route,'spaceRoll');
  run(8,move);
  assert(dist(h,s)>before,'持球人不逆向切入真人顺下通道');
  wait(60,()=>T.pass||h.action?.type==='shot',move);
  if(blocked) {
    assert(!T.pass && h.action?.type==='shot','协防人站在提前量线路上，放弃危险击地，持球人已得到出手机会');
    continue;
  }
  const pass=T.pass;
  assert(pass?.to===s && pass.delivery && !pass.oop,'顺下线路打开后送到跑动中的真人');
  for(let i=0;i<80 && T.pass===pass;i++) {
    const dx=pass.tx-s.x,dy=pass.ty-s.y,l=Math.max(.16,Math.hypot(dx,dy));
    tick({1:{mx:dx/l,my:dy/l,sprint:l>1}});
  }
  assert(s.hasBall && T.lastPass?.from===h,'实际球路可接，接球人控制权不变');
  assert.notEqual(s.ctrl,'cpu');
}
// 从真实洗球进入比赛。未指定档位时启用大脑，切回原版、再开局不继承上场状态。
for (const b of [undefined,false,undefined]) {
  const P=start(b,{humans:[0]});
  assert(wait(150,()=>G.phase==='live') && T3.holder()===P[0]);
  run(12);
  assert(P[0].hasBall && !P[0].action && !T.pass);
  if (T.brain) {
    assert(!T.brain.last?.[0] && (T.brain.last?.[1] || T.brain.last?.[2]),'大脑只为电脑队友安排进攻');
    assert(T.brain.coverage,'大脑参与对手防守');
  }
  T3.stop();
  assert(!T.brain && !T.control && !T.on);
}
console.log('PASS 3V3 真人控制，原版和大脑各 '+Object.keys(tests).length+' 项，另含默认开局、切回与重开');
