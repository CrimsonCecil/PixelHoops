// node qa/brain-swipe-pair.cjs --input swipes.json [--profile C1.json] [--lineup swipe]
// 输入来自相同版本、参数与阵容的 brain-swipe-live.cjs --json。仅比较这一次上篮或扣篮。
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {run}=require('./brain-variety.cjs'),{G}=PH.game;
const input=process.argv.indexOf('--input');
assert(input>=0 && process.argv[input+1],'请提供 --input 文件');
const {games}=JSON.parse(fs.readFileSync(process.argv[input+1],'utf8'));
function replay(g,shot,row,decline){
  let h,d,a,base,old,started=false;
  const stop={},result={};
  const tally=()=>({
    own:G.stats[d.id].blk,
    blk:G.stats.reduce((n,v,j)=>n+(G.players[j].tm===d.tm?v.blk:0),0),
    fg:G.stats[h.id].fg, fga:G.stats[h.id].fga, tov:G.stats[h.id].tov
  });
  try {
    run(g.i,f=>{
      if(f===row.try-1){
        h=G.players[shot.shooter];d=G.players[row.id];a=h.action;
        assert(h.arch.key===shot.player&&a?.type===(shot.kind||'layup')&&d.arch.key===row.def,JSON.stringify({i:g.i,f,row}));
        base=tally();old=d.arch.tend;
        // 只在做选择的这一帧将该人的切球倾向归零，不代按盖帽键。
        if(decline)d.arch.tend={...old,play:{...old?.play,finishSwipe:0}};
      }
      if(f<row.try)return;
      if(f===row.try){
        if(decline)d.arch.tend=old;
        assert.equal(d.ai.cutRead,a,'没有复现同一次读球');
        assert.equal(d.action?.type==='steal',!decline,JSON.stringify({i:g.i,f,row}));
        started=true;
      }
      if(d.action?.type==='block'&&!d.action.reb)result.jump=1;
      const u=tally(),b=G.ball;
      if(b.poke?.from===h.id&&b.poke?.by===d.id&&b.poke.t===G.time)result.poke=1;
      // 慢放期间仿真会跳帧。超时必须明示失败，不能把还在空中的球当作投丢。
      assert(f-row.try<=600,'等待原动作结果超时 '+JSON.stringify({i:g.i,f,row}));
      if(result.poke||u.blk>base.blk||u.fg>base.fg||u.tov>base.tov||G.phase!=='live'||
         (h.action!==a&&b.state!=='shot'&&!h.hasBall)){
        for(const k in u)result[k]=u[k]-base[k];
        result.t=f-row.try;
        throw stop;
      }
    });
  } catch(e){
    if(e!==stop)throw e;
  } finally {
    if(decline&&d)d.arch.tend=old;
  }
  assert(started&&result.t!=null,'未复现起手或终点');
  return result;
}
for(const g of games)for(const s of g.looks)for(const r of s.defenders){
  if(r.try==null)continue;
  const actual=replay(g,s,r,false),skip=replay(g,s,r,true);
  assert.equal(!!actual.poke,!!r.poke);
  if(r.cutBlock)assert.equal(actual.own,1);
  console.log(JSON.stringify({i:g.i,r,s,actual,skip}));
}
