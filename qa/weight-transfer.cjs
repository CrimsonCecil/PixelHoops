// node qa/weight-transfer.cjs [--profile C1.json] [--all] [--root 前版目录 --baseline]
// 浏览器直接加载后 WeightTransfer.run(PH)。半场双人固定输入，记录速度过零、首拍和 300 毫秒累计位移。
(function(root) {
'use strict';
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const rd=x=>+x.toFixed(6);
function run(PH,{all=false,baseline=false,quick=false}={}) {
  const gm=PH.game,{G,t5:A}=gm, rows=[];
  function sample(key,ball,hz,mode) {
    gm.seed(123);
    gm.newGame({mode:'2p',arch0:ball?key:'trae',arch1:ball?'shaq':key,diff:1,target:21,clock:24,fouls:false,replay:false});
    gm.introEnd(); A.checkStep(2);
    Object.assign(G,{phase:'live',off:0,time:30,shotClock:20,needClear:false,chk:null,freeze:0});
    const [h,d]=G.players,p=ball?h:d;
    const label=[p.arch.key,ball,hz,mode].join('/');
    check(p.arch.key===key,label+' 名单错位 '+key);
    for(const q of [h,d]) Object.assign(q,{x:0,y:q===d?9:3,z:0,face:q===d?-Math.PI/2:Math.PI/2,
      vx:0,vy:0,vz:0,speed:0,stam:100,stun:0,action:null,cd:0,hasBall:q===h,gotT:28,gaUsed:true,gather:false});
    Object.assign(G.ball,{state:'held',holder:h.id,x:.1,y:3,z:1,dead:false,noPick:0,wasShot:false,cT:0});
    const dt=1/hz;
    function step(dir) {
      // 复用足够长的无接触直道，累计真实每步位移。持球横向换手侧，防守沿前后方向回扑。
      p.x=0; p.y=ball?3:9;
      if(ball) Object.assign(G.ball,{x:.1,y:3});
      gm.tick(dt,q=>q===p?{...A.zeroInp(),mx:ball?dir:0,my:ball?0:dir,a3:!ball,sprint:true}:A.zeroInp());
      check(!p.action && G.phase==='live' && h.hasBall && Number.isFinite(p.speed),label+' 意外动作');
      check(!p.loadShift || Math.hypot(p.loadShift.x,p.loadShift.y)<=1.000001,label+' 承重越界');
      return -(ball?p.vx:p.vy);
    }
    const idle=mode==='ready';
    for(let i=0;i<Math.round(.2*hz);i++) step(idle?0:1);
    let stop=0;
    if(mode!=='moving' && !idle) {
      while(p.speed>.000001 && stop<hz) {step(0);stop++;}
      check(stop<hz,label+' 无法刹停');
    }
    if(mode==='rested') for(let i=0;i<Math.ceil(hz*.30);i++) step(0);
    p.stam=100;
    const load=Math.hypot(p.loadShift?.x||0,p.loadShift?.y||0),at=-(ball?p.vx:p.vy);
    const lean=!!p.pose.weightShift;
    let first,positive,one,dist=0,peak=0;
    for(let i=1;i<=Math.round(.3*hz);i++) {
      const v=step(mode==='same'?1:-1)*(mode==='same'?-1:1);
      if(i===1) first=v;
      if(v>0) positive??=i;
      if(v>=1) one??=i;
      peak=Math.max(peak,p.loadShift?.turn||0);
      dist+=v*dt;
    }
    check(mode==='moving'? first>at:first>0,label+' 首拍未响应');
    if(!baseline && mode==='stopped') check(load>0 && lean && peak>0,label+' 反向缺少承重 '+[load,lean,peak]);
    if(mode==='rested') check(load<1e-5,label+' 站稳仍残留承重');
    return {key,ball,hz,mode,agi:rd(p.r.agi),bw:rd(p.r.bw),braking:stop,load:rd(load),lean,at:rd(at),first:rd(first),
      positive,one,cm:rd(dist*100),turn:rd(peak)};
  }
  const keys=all?Object.values(gm.ARCH).filter(a=>!a.baseKey).map(a=>a.key):['caruso','giannis','bam','jokic','shaq','kyrie'];
  for(const hz of quick||all?[60]:[30,60,120]) for(const key of keys)for(const ball of [false,true]) {
    const read=mode=>{const r=sample(key,ball,hz,mode);rows.push(r);return r};
    const base=read('ready'), stop=read('stopped');
    if(!baseline) {
      check(stop.first>=.4399*base.first && stop.first<base.first,key+' 切向推力越界 '+[base.first,stop.first]);
      check(stop.cm<base.cm && stop.one!=null && stop.one-base.one<=Math.ceil(.05*hz),key+' 换向迟滞');
    }
    if(!all) {
      const settled=read('rested'), same=read('same');
      check(settled.first===base.first && settled.cm===base.cm,key+' 站稳恢复不全');
      check(same.first===base.first,key+' 顺势启动被减速');
      read('moving');
    }
  }
  return rows;
}
if(typeof module==='object') {
  module.exports={run};
  if(require.main===module){
    const path=require('node:path'),fs=require('node:fs');
    const arg=k=>process.argv[process.argv.indexOf(k)+1];
    const dir=path.resolve(process.argv.includes('--root')?arg('--root'):path.join(__dirname,'..'));
    global.window=global;
    let seed=83;
    Math.random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    for(const name of ['tune','ptype','bound-defaults','bound-ink','render','roster','measurements','r5','r2k','history-data','history-skills',
      'history-looks','history','game','b5','team3']) require(path.join(dir,'js',name+'.js'));
    if(process.argv.includes('--profile')) PH.TUNE.load(JSON.parse(fs.readFileSync(arg('--profile'),'utf8')));
    const has=k=>process.argv.includes(k);
    const rows=run(PH,{baseline:has('--baseline'),all:has('--all')});
    if(has('--compare')){
      const before=JSON.parse(fs.readFileSync(arg('--compare'),'utf8'));
      check(before.length===rows.length,'样本数不同');
      for(let i=0;i<rows.length;i++){
        const a=before[i], b=rows[i];
        const tag=[a.key,a.ball,a.hz,a.mode].join('/');
        const eq=fields=>fields.every(k=>a[k]===b[k]);
        check(eq(['key','ball','hz','mode','agi','bw','at','braking']),tag+' 样本或刹车步数发生变化');
        if(['same','ready','rested'].includes(a.mode))
          check(eq(['first','positive','one','cm']),tag+' 平衡或顺势响应发生变化');
        if(a.mode==='moving')check(eq(['first','positive']),tag+' 旧速度制动受到影响');
        if(a.mode==='stopped')check(b.first>0 && b.cm<a.cm && b.one>=a.one,tag+' 缺少反向换脚');
      }
    }
    if(has('--json')) console.log(JSON.stringify(rows));
    else console.log('PASS 攻防换脚',rows.length,rows.filter(r=>r.mode==='stopped'&&r.hz===60&&!r.ball));
  }
} else root.WeightTransfer={run};
})(typeof window==='undefined'?globalThis:window);
