// node qa/pullup-pocket.cjs [C1.json]。用 3V3 输入从运球冲刺到急停，两组防守用同一套按键。
(function (root) {
'use strict';
const gap=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
function run(PH,shots) {
  const keys=['og','ausar','wiggins','oliviermaxenceprosper','curry','harden','herb','jordan'];
  const out=[];
  for (const guard of [false,true]) {
    const tracks=[];
    for (const key of keys) {
      const track=[], tag=key+(guard?' guard':' open');
      let maxPalm=0, maxStep=0, weak=0, previous, running, entry, minGather=Infinity;
      const shot=shots.play(PH,'stride',{key,hz:120,guard},({p,b,k,a,n,when})=>{
        // 从运球最后一步开始量。只从 shoot 第一步采样，会漏掉护球手突然抢到球上的一拍。
        if (!a || n===when) {
          const points=['handL','handR','elL','elR'].map(j=>k[j].map((x,i)=>x-k.chest[i]));
          if(n===when && running) entry=Math.max(...points.map((pt,i)=>gap(pt,running[i])));
          running=p.anim==='run'?points:null;
        }
        if (!a || !p.hasBall || a.released) return;
        if (p.pose.shotGather) {
          const hand=k[a.lefty?'handL':'handR'];
          minGather=Math.min(minGather,gap(hand,[b.x,b.y,b.z]));
          return;
        }
        const main=a.lefty?'L':'R', other=a.lefty?'R':'L', ball=[b.x,b.y,b.z];
        const pos=[ball,k['hand'+main],k['hand'+other],k['el'+main],k['el'+other]];
        maxPalm=Math.max(maxPalm,gap(ball,pos[1]),gap(ball,pos[2]));
        const frame=pos.map(pt=>pt.map((x,i)=>x-k.chest[i]));
        // 沿面向篮筐的横轴测量，肩膀自身的转动不能抵消横跨头部的问题。
        const [x,y]=frame[0];
        weak=Math.max(weak,(a.lefty?1:-1)*(x*Math.sin(p.face)-y*Math.cos(p.face)));
        if(previous)maxStep=Math.max(maxStep,...frame.map((pt,i)=>gap(pt,previous[i])));
        previous=frame;
        if(n-when>=15 && n-when<=29)track.push(frame);
      });
      const a=shot.a;
      check(a?.v==='pullup' && a.shotVariant && a.released && shot.done>shot.when,tag+' 未按急停离手');
      check(Number.isFinite(minGather) && minGather>.09,tag+' 运球手穿过球心 '+minGather);
      check(entry<.03,tag+' 运球转急停首步跳手 '+entry);
      check(track.length===15,tag+' 举球窗口不完整 '+track.length);
      check(maxPalm<=.135 && maxStep<=.10,tag+' 合球后离掌或跳帧 '+JSON.stringify({maxPalm,maxStep}));
      check(weak<.28,tag+' 绕到弱侧肩外 '+weak);
      out.push({key,guard,entry,minGather,weak,variant:a.shotVariant,ms:Math.round((shot.done-shot.when)*1000/120),maxPalm,maxStep});
      tracks.push(track);
    }
    // 同位置四名锋线。只量同一举球时间窗内相对胸口的球、双掌与双肘，排除球场位置和外观，保留每人实际节奏。
    const spread=Array.from({length:5},(_,i)=>{
      const pairs=[];
      for(let a=0;a<4;a++)for(let b=0;b<a;b++)
        pairs.push(Math.sqrt(tracks[a].reduce((s,f,n)=>s+gap(f[i],tracks[b][n][i])**2,0)/15));
      pairs.sort((a,b)=>a-b);
      return (pairs[2]+pairs[3])/2;
    });
    check(spread.every(d=>d>=.15),'同位置急停球路、手或肘过于相似 '+JSON.stringify(spread));
    out.push({guard,spread});
  }
  // 同一急停改成假投和跳传。检查接管首步和完整的假投过渡，按骨盆去掉移动与腾空。
  for(const key of ['booker','harden','giannis','jordan'])for(const dish of [false,true]){
    const opts={key,hz:120,dish,follow:.1};
    let previous, first;
    shots.play(PH,'stride',opts,({p,b,k,a,n,when})=>{
      if(!a || first && (dish || n-first.n>10))return;
      if(n===when)opts.error=(dish?a.jT+.008:.15)-a.ideal;
      const frame=['handL','handR','elL','elR'].map(j=>k[j].map((x,i)=>x-k.pelvis[i]));
      if(previous && !first && p.action!==a){
        const step=frame.map((pt,i)=>gap(pt,previous[i])), ball=[b.x,b.y,b.z];
        first={key,n,next:p.action?.type,maxElbow:0,palm:Math.max(...step.slice(0,2)),elbow:Math.max(...step.slice(2)),
          contact:Math.min(gap(k.handL,ball),gap(k.handR,ball))};
      }
      if(first && !dish) {
        for(const i of [2,3]) first.maxElbow=Math.max(first.maxElbow,gap(frame[i],previous[i]));
        check(first.maxElbow<=.11,key+' 假投过渡翻肘 '+first.maxElbow);
      }
      previous=frame;
    });
    check(first?.next===(dish?'airPass':'fake') && first.contact<=.135 &&
      first.palm<=.04 && first.elbow<=(dish ? .04 : .11),key+' 急停中断首步 '+JSON.stringify(first));
    out.push(first);
  }
  return out;
}
if (typeof module!=='object') {root.PullupPocket={run};return;}
module.exports={run};
if (require.main!==module) return;
const shots=require('./new-shots.cjs'), PH=shots.loadVersion();
if (process.argv[2]) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8')));
console.log(JSON.stringify(run(PH,shots)));
})(globalThis);
