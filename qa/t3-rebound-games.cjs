// node qa/t3-rebound-games.cjs --pairs 4 --opponents shaq,barkley [--start 0] [--seed 431207] [--target 11] [--profile C1.json] [--root 旧版目录] [--json]
// 一组打两场。同种子、同队友槽，交换两名内线、首攻方和教练，按真实技术统计记账。
// --json 包括每场完整技术统计和逐球记录。回放某组用相同 seed、对应 start 和 --pairs 1。
// close 指收球瞬间双方都在球旁 1.5 米内，duel 指同一记投失两名内线都实际起跳，均允许第三人拿到。
// 一次投失为一个争板回合。按本人实际点球次数统计，不算最后收球。每场分布含零次，回合分布仅含本人点过球的回合。
// tips[].n 是同次争板中所有人的点球顺序。landed / rejump 只记本次争板结束前观察到的落地、再起跳帧。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {values:opt} = require('node:util').parseArgs({options:{
  pairs:{type:'string',default:'4'}, start:{type:'string',default:'0'}, seed:{type:'string',default:'431207'},
  opponents:{type:'string',default:'shaq,barkley'}, target:{type:'string',default:'11'},
  root:{type:'string'}, profile:{type:'string'}, json:{type:'boolean'},common:{type:'boolean'}
}});
const pairs=+opt.pairs, start=+opt.start, base=+opt.seed, target=+opt.target;
assert([pairs,start,base,target].every(Number.isSafeInteger) && pairs>0 && start>=0 && base>0 && target>=3);
const opponents=opt.opponents.split(','), root=path.resolve(opt.root||path.join(__dirname,'..'));
assert(new Set(opponents).size===opponents.length && !opponents.includes('rodman'));
global.window=global;
let seed=83;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
const storage=new Map();
global.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history',
  'game','b5','team3','brain3','manager','managercoach','managerrotation']) require(path.join(root,'js',name+'.js'));
const {game,manager:m,T3}=PH, {G}=game;
if (opt.profile) PH.TUNE.load(JSON.parse(fs.readFileSync(opt.profile,'utf8')));
for (let i=0;i<3;i++) m.choose(m.get().pack[0]);
const guards=[
  ['curry','klay','trae','booker'], ['holiday','ingram','mccollum','daniels'],
  ['sga','bridges','brunson','white'], ['nash','mpj','harden','herb']
];
const round=x=>Math.round(x*1000)/1000;
// --common --pairs 48 跑 96 场。每组三人互换攻守，含无猎手/弹簧腿的阵容和小阵容。
const common=[
  ['pritchard','mcdaniels','horford','nembhard','mbridges','blopez'],
  ['daniels','dbrooks','kornet','white','bridges','istewart'],
  ['trejones','huerter','hayes','tyusjones','okoro','nickrichards'],
  ['giddey','kennard','vucevic','cwhite','mosesmoody','okongwu'],
  ['caruso','herb','gafford','mccollum','kuminga','portis'],
  ['schroder','dort','kevonlooney','alvarado','strus','achiuwa'],
  ['ajgreen','drobinson','mwagner','bogdan','kcp','jovic'],
  ['npowell','hbarnes','ejiofor','jgreen','toppin','bamba']
];
const xy=p=>[round(p.x),round(p.y),round(p.z)];
const sum=(rows,key)=>rows.reduce((s,row)=>s+(row[key]||0),0);
function play(opponent,index,side) {
  const [a,b,c,d]=guards[index%guards.length], slot=(index+2)%3;
  const lineup=common[index%common.length], keys=opt.common ?
    (side?lineup.slice(3).concat(lineup.slice(0,3)):lineup.slice()):[a,b,c,d];
  if (!opt.common) {
    keys.splice(slot,0,side?opponent:'rodman');
    keys.splice(3+slot,0,side?'rodman':opponent);
  }
  assert.equal(new Set(keys).size,6,'请选用与固定队友不同的对照内线');
  const n=base+index*7919;
  T3.stop(); m.cancel();
  game.seed(seed=n);
  assert(m.plan({core:-1,attack:'auto',defense:'auto',switchRule:'auto'}));
  const {config,bench}=m.begin();
  T3.start({...config,brain:true,target,clock:24,replay:false,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
  assert(T3.T.manager && T3.T.brain && G.off===0 && G.players.every(p=>p.ctrl==='cpu'));
  const boards=[],possessions=[],actors=opt.common?[0,1,2,3,4,5]:[slot,slot+3],counts=keys.map(()=>0);
  const cards=opt.common?G.players.map(p=>({name:p.arch.name,pos:p.r.pos,ovr:p.r.ovr,
    chaser:PH.B5.tier(p,'chaser'),pogo:game.btier(p,'pogo')})):undefined;
  const checkRoster=()=>assert.deepEqual(G.players.map(p=>p.arch.key),keys);
  checkRoster();
  let current,poss,frame=0,oldTip=0;
  const seenJump=new WeakSet(),seenTap=new WeakSet();
  function beginBoard(off) {
    return {from:frame,off,ball:xy(G.ball),start:actors.map(id=>xy(G.players[id])),jumps:[],tips:[],otherTaps:[]};
  }
  while (G.phase!=='over' && frame<72000) {
    const off=G.off;
    T3.tick(1/60,{});
    frame++;
    const ball=G.ball, live=G.phase==='live', loose=live && ball.state==='loose' && ball.wasShot && !ball.dead;
    // 球权按洗球后首次控球或活球换权记。末罚不进、前板和点板不重开一攻。
    if (G.phase==='check') poss=null;
    const h=live && T3.holder();
    if (h && (!poss || poss.tm!==G.off)) {
      poss={frame,tm:G.off,id:h.id};
      possessions.push(poss);
    }
    const tips=loose && ball.boardTip!=null ? (ball.boardTips||1) : 0;
    if (loose) {
      current??=beginBoard(G.off);
      if (tips>oldTip) {
        const id=ball.boardTip;
        assert(Number.isInteger(id) && keys[id] && ball.holder===-1 && ball.lastTouch===id && G.off===current.off,'点球必须保持无主，不得换权');
        assert.equal(tips,oldTip+1,'一帧最多点一次');
        const p=G.players[id], reason=p.action?.tipReason??(p.action?.rodTapped?'skill':'unknown');
        current.tips.push({frame,id,n:tips,reason,ball:xy(ball),p:xy(p),landed:null,rejump:null});
      }
      for (const p of G.players) {
        const a=p.action;
        if (a?.reb && p.z>0 && !seenJump.has(a)) {
          seenJump.add(a);
          current.jumps.push({frame,id:p.id,p:xy(p),second:!!a.rodSecond});
        }
        // 区分上版的大虫二跳拨球、普通失手拨球和主动点板。
        if (a?.rbS==='tip' && !seenTap.has(a)) {
          seenTap.add(a);
          if (tips===oldTip || ball.boardTip!==p.id)
            current.otherTaps.push({frame,id:p.id,skill:!!a.rodTapped});
        }
      }
    }
    // 点完球后须先双脚回到地面，再进入新的争板跳跃。收球当帧也可能发生再起跳。
    if (current) for (const t of current.tips) {
      if (t.frame===frame || t.rejump!=null) continue;
      const p=G.players[t.id];
      if (t.landed==null) {
        if (p.z<=0) t.landed=frame;
      } else if (p.z>0 && p.action?.reb) t.rejump=frame;
    }
    for (let id=0;id<6;id++) {
      const s=G.stats[id];
      if (s.reb===counts[id]) continue;
      assert(!loose && s.reb===counts[id]+1 && s.reb===s.dreb+s.oreb,'提前或重复记板');
      counts[id]=s.reb;
      current??=beginBoard(off);
      const p=G.players[id],attack=p.tm===current.off;
      const dist=actors.map(i=>round(Math.hypot(G.players[i].x-ball.x,G.players[i].y-ball.y)));
      Object.assign(current,{winner:id,attack,dist,putback:!!ball.shot?.pb});
    }
    if (!loose && current) {
      for (let i=1;i<current.tips.length;i++) {
        const t=current.tips[i],prev=current.tips.slice(0,i).findLast(q=>q.id===t.id);
        if (prev) assert(prev.rejump!=null && prev.rejump<=t.frame,
          '同一球员连续点板之间未落地再起跳 '+[opponent,index,side,t.id,prev.frame,t.frame]);
      }
      boards.push({...current,to:frame,time:round(G.time),end:ball.state});
      current=null;
    }
    oldTip=tips;
  }
  checkRoster();
  assert(G.phase==='over' && G.winner>=0 && G.score[G.winner]>=target && possessions.length,'比赛未完成 '+[opponent,index,side]);
  const stats=G.stats.map((s,id)=>({id,key:keys[id],...s}));
  assert(boards.filter(r=>r.winner!=null).length===sum(stats,'reb'),'两人同时记板');
  for (const s of stats) {
    const won=boards.filter(r=>r.winner===s.id);
    assert.equal(won.filter(r=>r.attack).length,s.oreb,'前场板必须属于原进攻方');
    assert.equal(won.filter(r=>!r.attack).length,s.dreb,'后场板必须属于原防守方');
  }
  for (const tm of [0,1]) assert.equal(sum(stats.slice(tm*3,tm*3+3),'pts'),G.score[tm]);
  return {opponent,index,side,seed:n,keys,cards,score:G.score.slice(),winner:G.winner,frame,time:round(G.time),stats,possessions,boards};
}
function player(g,key) {
  const s=g.stats[g.keys.indexOf(key)], tm=Math.floor(s.id/3);
  const boards=g.boards.filter(r=>r.winner!=null), close=boards.filter(r=>r.dist.every(d=>d<=1.5));
  const foe=g.keys.indexOf(key==='rodman'?g.opponent:'rodman');
  const duel=boards.filter(r=>r.jumps.some(j=>j.id===s.id) && r.jumps.some(j=>j.id===foe));
  const crash=duel.filter(r=>r.off===tm);
  const tips=g.boards.filter(r=>r.tips.some(t=>t.id===s.id));
  return {reb:s.reb,oreb:s.oreb,dreb:s.dreb,available:boards.length,oChances:boards.filter(r=>r.off===tm).length,
    close:close.length,closeWins:close.filter(r=>r.winner===s.id).length,
    duel:duel.length,duelWins:duel.filter(r=>r.winner===s.id).length,
    oDuel:crash.length,oDuelWins:crash.filter(r=>r.winner===s.id).length,
    tips:tips.reduce((n,r)=>n+r.tips.filter(t=>t.id===s.id).length,0),tipPlays:tips.length,
    multi:tips.filter(r=>r.tips.filter(t=>t.id===s.id).length>=2).length,own:tips.filter(r=>r.winner===s.id).length,
    skillTaps:g.boards.reduce((n,r)=>n+r.otherTaps.filter(t=>t.id===s.id&&t.skill).length,0),
    second:g.boards.filter(r=>r.jumps.filter(j=>j.id===s.id).length>=2).length,
    jumpPlays:g.boards.filter(r=>r.jumps.some(j=>j.id===s.id)).length,
    fga:s.fga,fg:s.fg,tov:s.tov,poss:g.possessions.filter(p=>p.tm===tm).length,wins:+(g.winner===tm)};
}
function summary(games,key) {
  const rows=games.map(g=>player(g,key));
  const t=Object.fromEntries(Object.keys(rows[0]).map(k=>[k,sum(rows,k)]));
  const rate=(x,n)=>n?round(x/n):null;
  const plays=games.flatMap(g=>{
    const id=g.keys.indexOf(key);
    return g.boards.map(r=>({won:r.winner===id,taps:r.tips.filter(q=>q.id===id)})).filter(p=>p.taps.length);
  });
  const taps=plays.flatMap(p=>p.taps), recontest=plays.filter(p=>p.taps.some(q=>q.rejump!=null));
  const hist=values=>{
    const bins={};
    for (const v of values) bins[v]=(bins[v]||0)+1;
    return bins;
  };
  assert.equal(plays.length,t.tipPlays);
  assert.equal(taps.length,t.tips);
  return {...t,perGame:rate(t.reb,games.length),oRate:rate(t.oreb,t.oChances),dRate:rate(t.dreb,t.available-t.oChances),
    tipPlaysPerGame:rate(t.tipPlays,games.length),tipsPerGame:rate(t.tips,games.length),tipsPerPlay:rate(t.tips,t.tipPlays),
    tipReasons:hist(taps.map(q=>q.reason??'unknown')),
    landed:taps.filter(q=>q.landed!=null).length,rejumps:taps.filter(q=>q.rejump!=null).length,
    recontest:recontest.length,recontestWins:recontest.filter(p=>p.won).length,
    multiWins:plays.filter(p=>p.won&&p.taps.length>=2).length,
    tipDistribution:{playsPerGame:hist(rows.map(r=>r.tipPlays)),tipsPerGame:hist(rows.map(r=>r.tips)),
      tipsPerPlay:hist(plays.map(p=>p.taps.length))}};
}
const games=[],total={};
if (opt.common) {
  for (let i=start;i<start+pairs;i++) for (const side of [0,1]) games.push(play('common',i,side));
  const all=games.flatMap(g=>g.boards), plays=all.filter(r=>r.tips.length);
  total.games=games.length;
  total.tipPlays=plays.length;
  total.tips=plays.flatMap(r=>r.tips).length;
  total.perGame=round(plays.length/games.length);
  total.none=games.filter(g=>g.boards.every(r=>!r.tips.length)).length;
  total.players={};
  for (const k of new Set(games.flatMap(g=>g.keys))) {
    const rows=games.filter(g=>g.keys.includes(k)), card=rows[0].cards[rows[0].keys.indexOf(k)];
    const {tipPlays,tips,own,reb,jumpPlays}=summary(rows,k);
    total.players[k]={...card,games:rows.length,jumpPlays,tipPlays,tips,own,reb};
  }
  assert.equal(sum(Object.values(total.players),'tips'),total.tips);
} else for (const opponent of opponents) {
  const part=[],pairDelta=[];
  for (let index=start;index<start+pairs;index++) {
    const duo=[play(opponent,index,0),play(opponent,index,1)];
    part.push(...duo);
    pairDelta.push(duo.reduce((n,g)=>n+player(g,'rodman').reb-player(g,opponent).reb,0));
  }
  assert(part.some(g=>g.boards.length),'对局无篮板样本');
  total[opponent]={rodman:summary(part,'rodman'),[opponent]:summary(part,opponent),pairDelta};
  games.push(...part);
}
if (opt.json) console.log(JSON.stringify({pairs,start,seed:base,target,total,games}));
else console.log(JSON.stringify(total,null,2));
