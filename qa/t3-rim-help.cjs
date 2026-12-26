// 经理人 12-26 22:07。相同篮下站位换进攻人、换护框人，在 Node 和浏览器中运行同一段比赛。
function rimSeries(PH, count = 32) {
  const {game, manager, T3} = PH, {G, t5: A} = game;
  const keys = ['edwards', 'kennard', 'zion', 'y2008BOS_rallen', 'y2008BOS_pierce', 'y2008BOS_garnett'];
  const low = [
    [.07,5.367,0,0,7.89,98.999], [6.242,10.088,2.006,5.057,1.194,97.109],
    [-.328,11.332,.041,.136,-8.145,80.16], [.127,6.783,0,0,-2.57,98.994],
    [5.132,9.993,1.899,4.58,7.461,98.987], [-.099,12.098,.494,1.652,4.422,97.148]
  ];
  const cut = [
    [.346,5.41,-4.565,-1.451,3.407,93.173], [-5.454,7.739,0,0,.596,99.911],
    [.048,10.773,-6.251,1.497,2.906,89.911], [.799,7.842,-.01,1.261,1.555,96.904],
    [-4.218,7.836,.139,-1.037,-2.854,99.901], [3.61,10.596,-6.458,2.603,-3.525,98.297]
  ];
  for (let i = 0; i < 3; i++) manager.choose(manager.get().pack[0]);
  if (manager.get().coachPack) manager.hire(manager.get().coachPack[0]);
  function play(spot, scorer, defender, front = false) {
    const stats = {start:0, dunk:0, block:0, lay:0, switched:0, pass:0, made:0, travel:0};
    const post = spot === low;
    for (let i = 0; i < count; i++) {
      T3.stop(); manager.cancel(); manager.plan({core:-1, attack:'auto', defense:'auto'});
      const {config, bench} = manager.begin();
      bench.signature = null;   // 只比较基础能力，排除随机教练技能。
      const slots = keys.map((arch,j) => ({arch:j === 2 ? scorer : j === 5 ? defender : arch, role:'cpu'}));
      game.seed(101 + i * 1372);
      T3.start({...config,slots,replay:false,target:21}, bench);
      A.checkStep(2);
      Object.assign(G, {time:post ? 19.317 : 6.683, phase:'live', off:0, score:[post ? 2 : 0,0],
        shotClock:14, chk:null, tape:null, intro:null, banner:null, needClear:false, lastShot:null});
      const M = G.players, h = M[2], T = T3.T;
      M.forEach((p,j) => {
        const [x,y,vx,vy,face,stam] = spot[j];
        Object.assign(p,{x,y,vx,vy,face,stam,action:null,speed:Math.hypot(vx,vy),z:0,vz:0,stun:0,cd:0,hasBall:false,prev:{}});
      });
      if (front) {
        const {x,y} = A.HOOP, k = .93 / game.distHoop(h);
        Object.assign(M[5], {x:h.x+(x-h.x)*k,y:h.y+(y-h.y)*k,face:Math.atan2(h.y-y,h.x-x),vx:0,vy:0,speed:0,stance:true});
      }
      Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
      A.pickup(h); G.needClear = false;
      Object.assign(h,{post,gotT:G.time-(post?2:0),passCatchT:post?null:G.time,gather:!post,gaUsed:post,passQuality:.85,dribDead:false,catchDribbled:post});
      const marks = new Map(M.slice(3).map((q,j) => [q,M[j]]));
      marks.forEach((p,q) => {q.opp=p; p.opp=q;});
      Object.assign(T,{marks,defTeam:1,nextPass:G.time+(post?0:.35),acquired:h.gotT,nextPick:G.time+1,cover:null,swap:null,
        lastPass:post ? null : {from:M[0],to:h,at:G.time,catchGap:Math.min(...M.slice(3).map(d=>Math.hypot(d.x-h.x,d.y-h.y))),fromSpot:{x:M[0].x,y:M[0].y}}});
      game.seed(101 + i * 12734);
      let start = false, lay = false, switched = false;
      for (let j = 0; j < 240; j++) {
        T3.tick(1/60,{});
        if (h.action?.type === 'dunk') start = true;
        if (h.action?.type === 'layup') lay = true;
        if (h.action?.cv === 'dunk2lay') switched = true;
        if (T.pass?.from === h || T.dish?.from === h) { stats.pass++; break; }
        if ((G.lastShot && G.ball.state !== 'shot') || G.phase !== 'live') break;
      }
      stats.start += +start;
      stats.lay += +lay;
      stats.switched += +switched;
      stats.block += +(G.lastShot?.who === 2 && !!G.lastShot.blocked);
      stats.dunk += G.stats[2].dunk;
      stats.made += G.stats[2].fg;
      stats.travel += Math.hypot(h.x-spot[2][0],h.y-spot[2][1]);
    }
    stats.travel = +(stats.travel/count).toFixed(2);
    return stats;
  }
  return {post:play(low,'zion',keys[5]), front:play(low,'zion',keys[5],true), open:play(cut,'zion',keys[5]),
    touch:play(low,'siakam',keys[5]), size:play(low,'zion','shaq')};
}

if (typeof module !== 'undefined') {
  const assert = require('node:assert/strict');
  const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
  const store = new Map();
  const ctx = vm.createContext({console,setTimeout(){},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},performance:{now:()=>0}});
  ctx.window = ctx;
  vm.runInContext('let seed=83; Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;',ctx);
  for (const n of ['tune','ptype','bound-defaults','render','roster','measurements','r5','r2k','history-data','history-skills','history-looks','history','game','b5','team3','manager','managercoach','managerrotation']) {
    let code = fs.readFileSync(path.resolve(__dirname,'../js/'+n+'.js'),'utf8');
    if (n === 'game') code = code.replace('PH.game = {','PH.rimQA = {finishGuard,thruProb,d2l,rimWall}; PH.game = {');
    vm.runInContext(code,ctx,{filename:n+'.js'});
  }
  if (process.argv[2]) ctx.PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));
  const {game, rimQA} = ctx.PH;
  const {post,front,open,touch,size} = rimSeries(ctx.PH);
  console.log({post,front,open,touch,size});
  assert.ok(open.dunk >= 20 && !open.block, '无人卡位仍能直接扣篮');
  assert.ok(post.block > 0 && post.dunk > 0 && post.dunk < open.dunk, '到位护框与强扣均有成功回合');
  assert.ok(front.switched > 0 && front.dunk < open.dunk, '正面封堵时可以改上篮');
  assert.ok(post.start > touch.start && post.start > size.start, '保留球员和对位差异');
  const {G} = game, [,,h,d,,help] = G.players;
  Object.assign(h,{x:0,y:11,z:0,face:Math.PI/2,opp:d,action:{type:'dunk',thru:'fall',thruId:d.id}});
  Object.assign(d,{x:0,y:11.2,stun:1,stunK:'fall'});
  Object.assign(help,{x:0,y:11.8,face:-Math.PI/2,stance:true,z:0,vx:0,vy:0,action:null,seal:0,stun:0});
  assert.equal(rimQA.finishGuard(h,h.action),help);
  assert.ok(rimQA.rimWall(h,help)>0);
  for (const dk of [true,false]) {
    const chance = (q,c) => rimQA.thruProb(h,h.action,.35,dk,q,c);
    assert.ok(chance(help,.8) <= .35 && chance(d,0) > chance(help,.8));
  }
  help.y = 10.3;
  assert.equal(rimQA.rimWall(h,help),0);
  const a = h.action = {type:'dunk',btn:'a2',blockRolls:{5:true},jpRead:2,jpB:true};
  assert.ok(rimQA.d2l(h,a,0,true));
  assert.ok(h.action.blockRolls[5] && h.action.jpRead === 2 && h.action.jpB);
  console.log('PASS: 3V3 低位、空切、补防、顶翻保底与扣改上篮');
}
