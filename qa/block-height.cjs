// 自然局每场独立进程。下列命令不改游戏设置。
// seq 0 159 | xargs -P 6 -n 1 sh -c 'node qa/block-height.cjs "$0" --clock 18' > matches.jsonl
// node qa/block-height.cjs --summary matches.jsonl
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const arg=(key,fallback)=>process.argv.includes(key)?process.argv[process.argv.indexOf(key)+1]:fallback;
const file=arg('--summary');
if(file){
  const rows=fs.readFileSync(file,'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line));
  assert.equal(new Set(rows.map(g=>g.index)).size,rows.length,'场次重复');
  assert.equal(rows.length, Number(arg('--expect',160)), '采样场数与预期不符');
  assert.equal(new Set(rows.map(g=>g.clock)).size,1,'时钟不同不可合并');
  if(rows.length===160)for(let i=0;i<160;i++)assert(rows.some(g=>g.index===i));
  const caps=rows.flatMap(g=>g.caps),fga=rows.reduce((n,g)=>n+g.fga,0);
  const high=c=>c.z>=2.90;
  const total=caps.length,n=caps.filter(high).length;
  const rate=(a,b)=>b?+(100*a/b).toFixed(2):null;
  console.log({clock:rows[0].clock,games:rows.length,zero:rows.filter(g=>!g.caps.length).length,fga,total,high:n,highPct:rate(n,total),
    per100:rate(total,fga),highPer100:rate(n,fga),spikes:caps.filter(c=>c.path==='spike').length,
    rising5:caps.filter(c=>high(c)&&c.rising&&c.flight>=5).length});
} else {
  const index=Number(process.argv[2]),root=path.resolve(arg('--root',path.join(__dirname,'..')));
  if(!arg('--profile'))process.argv.push('--profile',path.join(__dirname,'block-swat-c1.json'));
  const {reviewGame}=require('./brain-possession-review.cjs');
  const {start}=require(path.join(root,'qa/brain-teamwork.cjs'));
  require(path.join(root,'js/managerjump.js'));
  PH.T3.onJump=()=>{};
  const caps=[],seen=Array(6).fill(0);
  let release=null,rising=false;
  const clock=Number(arg('--clock',18));
  assert([18,24].includes(clock));
  const begin=(keys,attack,seed,target)=>{
    start(keys,attack,seed,target,false,clock);
    assert.equal(PH.T3.T.clock,clock,'请用支持所选进攻时钟的测试入口');
  };
  const g=reviewGame(PH,begin,index,(frame,G)=>{
    const b=G.ball;
    for(const p of G.players){
      const id=p.id,count=G.stats[id].blk;
      if(count===seen[id])continue;
      assert.equal(count,++seen[id]);
      const a=p.action;
      caps.push({frame,key:p.arch.key,z:b.z,flight:release==null?0:frame-release,rising,
        path:a?.swatPath||(a?.pinQ?'pin':a?.bst)||'other'});
    }
    if(b.state==='shot')release??=frame;
    else release=null;
    rising=release!=null&&b.vz>0&&b.shot.t<b.shot.T;
  });
  assert.equal(g.box.reduce((n,p)=>n+p.blk,0),caps.length);
  // flight 是 60 Hz 画面步进数，rising 取触球前一帧，主指标用计入盖帽当帧的球心。
  // 单行输出以便并行收集。只保留实际记帽，不按提示文字或动作名称补算。
  const {seed,lineup,attack,score}=g;
  process.stdout.write(JSON.stringify({index,clock,seed,lineup,attack,score,fga:g.shots.length,caps})+'\n');
}
