// node qa/brain-spacing.cjs [--profile file]
// 沿用真实经理人比赛夹具，只布置初始站位，随后逐帧走比赛引擎。
'use strict';
const assert=require('node:assert/strict');
const {stage}=require('./brain-teamwork.cjs');
const {game,T3}=PH, {G,t5:A}=game;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const corner=p=>game.isThree(p.x,p.y)&&p.y>11.01&&Math.abs(p.x)>6.6;
function probe(at,side,wing='klay',stopped=false){
  const tick=T3.tick, trace={still:0,advance:0,cross:0,other:0,space:9,helpers:[],out:0};
  let frame=0,start;
  T3.tick=function(...args){
    const [h,p,q]=G.players, before=T3.T.brain.last, pass=T3.T.pass;
    if(frame===0){
      if(stopped)h.dribDead=true;
      start=G.players.map(t=>({x:t.x,y:t.y}));
    }
    const result=tick.apply(this,args), after=T3.T.brain.last;
    if(h.action && trace.firstGap==null && ['shot','layup','dunk'].includes(h.action.type))
      trace.firstGap=Math.min(...G.players.slice(3).map(d=>dist(h,d)));
    if(pass&&pass!==T3.T.pass&&pass.to.hasBall&&pass.to===p){
      trace.received=frame;
      trace.corner=corner(p);
      trace.depth=dist(p,A.HOOP);
    }
    // 早传后仍在跑向落点，计到接球为止。不能把出球后的站稳、反切和横移全截掉。
    if(after!==before&&after?.[1]&&h.hasBall || pass?.to===p && (T3.T.pass===pass || p.hasBall)){
      if(corner(p)&&p.speed<1)trace.still++;
      trace.advance=Math.max(trace.advance,dist(start[1],A.HOOP)-dist(p,A.HOOP));
      trace.cross=Math.max(trace.cross,p.x*side);
      trace.other=Math.min(trace.other,q.x*side);
      trace.space=Math.min(trace.space,dist(h,p));
      if(!frame)trace.helpers=[p,q].filter(t=>after[t.id].route==='outlet').map(t=>t.id);
      for(const id of trace.helpers)trace.out=Math.max(trace.out,dist(G.players[id],start[id]));
    }
    frame++;
    return result;
  };
  try{
    const keys=[stopped?'gobert':'haliburton',wing,'strus','kgeorge','nurkic','jjj'];
    const r=stage({keys,side,at,seed0:7164});
    trace.first=r.passes[0];
    trace.action=r.actions[0];
    trace.threes=G.stats[1].tpa;
  }finally{T3.tick=tick}
  return trace;
}
const cases=[];
for(const side of [-1,1]){
  // 保留原防守。领防一旦被甩开，持球人的空位跳投或攻筐也是合理选择。
  const cornerRead=(mark,help)=>probe([[0,5.6],[-6.55,11.48],[5.5,8.6],mark,help,[5.3,9.3]],side);
  const single=cornerRead([.6,6.75],[-3,10]);
  // 进攻方不变。领防贴近，第二人缩到中路挡突破，此时底角才是更好的机会。
  const spot=cornerRead([.3,6.55],[0,9]);
  // 领防封球侧，外侧防守人绕前，给反切留下跑道。
  const same=[[0,7.8],[-1.85,6],[-5.2,8.7],[-.5,8.8],[-2.65,5.85],[-4.4,9]];
  const cross=probe(same,side),big=probe(same,side,'robwilliams');
  const mark=y=>probe([[1.5,6.4],[-5.2,9],[5.4,9.8],[1.9,7.6],[-4.4,y],[4.6,9.5]],side);
  const deny=mark(8.1),drop=mark(10.1);
  const help=probe([[0,8.2],[-5.4,8.4],[5.3,9.1],[.4,9.15],[-3.9,8.3],[3.9,8.65]],side,'klay',true);
  cases.push({side,single,spot,cross,big,deny,drop,help});
}
console.log(JSON.stringify(cases,null,2));

for(const {single,spot,cross,big,deny,drop,help} of cases){
  assert(single.still>=16,'队友突破时，弱侧射手仍要退到底角线外接应');
  if(single.action?.[1]===0&&!single.first)
    assert(single.firstGap>1.8,'选择自己终结时，应已摆脱领防');
  assert(spot.still>=16&&spot.corner&&spot.first?.to===1&&spot.first.catch>spot.first.f,
    '克莱要从线内退到底角外站稳，真实接到球');
  assert(spot.action?.[1]===1&&spot.action[2]==='shot'&&spot.action[0]-spot.received<12,
    '接稳、无人压迫时直接起跳投篮');
  assert(spot.threes===1,'技术统计应真实记录底角三分出手');
  assert(cross.cross>1.1&&cross.other< -3.5&&cross.space>1.5,
    '同侧站位过密，外侧射手穿到另一边，避开突破人');
  assert(big.cross<.4&&big.advance>1.5,'同一站位换成罗威，应更多往篮下接应');
  assert(deny.advance>1.7&&deny.advance>drop.advance+1.1,'同一射手遭绕前封线时选择反切');
  assert(help.helpers.length===1&&help.out>.25&&help.first?.to===help.helpers[0]&&help.first.catch>help.first.f,
    '停球后两条线都被挡，应立即有一人跑开并接到解围球');
}
assert(cases.some(({big})=>big.depth<3&&big.first?.to===1),'内切后实际在近筐接稳');
