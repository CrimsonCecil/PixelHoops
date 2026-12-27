// 三人场大脑。相同按键和站位轮换防守人，再让同一人从迎击换到后追或超距。
// node qa/chase-isolation.cjs --root /path/to/base --out /tmp/ref.json [--profile file]
// node qa/chase-isolation.cjs --root . --against /tmp/ref.json [--profile file]
// 比较时要使用同一份配置。追帽占比用自然比赛的 brain-chase.cjs，这里仅测能力与普通盖帽是否受影响。
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const opt=(k,d)=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:d;
const root=path.resolve(opt('--root',path.join(__dirname,'..')));
const {trial}=require('./chase-drill.cjs');
if(opt('--against')&&opt('--out'))assert.notEqual(path.resolve(opt('--against')),path.resolve(opt('--out')),'对照数据不可覆盖');
const digest=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const profile=opt('--profile')?digest(opt('--profile')):null;
const hashes=Object.fromEntries(['game','team3','brain3'].map(k=>[k,digest(path.join(root,'js',k+'.js'))]));
const keys=['lebron','wemby','jjj','robwilliams','holiday','kgeorge'];
// 沿冲筐方向落后距离、横向距离、初速度。前五组在合球时均在身前或侧前。
const scenes={front:[-1.8,.05,-2.4],swipe:[-1.45,.48,-1.4],crowd:[-1.15,.35,-1.7],
  side:[-.4,1.4,4],step:[-.75,-1.1,4.5],rear:[1.3,1.4,6.4],near:[.8,1.4,6.4],
  slow:[.8,1.4,0],far:[3.7,1.4,6.4]};
const rows=[];
const {T3,game:{G,t5:{HOOP}}}=PH, tick=T3.tick;
const point=p=>({x:p.x,y:p.y});
function play(args){
  let begin;
  // 固定合球时的篮筐轴。与整场统计一样，不能把脚下交叉算成从后追上。
  T3.tick=function(...ins){
    const result=tick.apply(this,ins);
    const [p,,,d]=G.players;
    if(!begin&&p.action?.type==='layup')begin=[point(p),point(d)];
    return result;
  };
  let x;
  try{x=trial({...args,wings:['nurkic','portis']});}finally{T3.tick=tick;}
  assert(begin&&x.action==='layup'&&x.start===4&&x.air&&x.resolved&&x.fg+x.foul>=1,JSON.stringify(x));
  const [a,b]=begin,[p,,,d]=G.players;
  const dx=HOOP.x-a.x,dy=HOOP.y-a.y;
  const advance=(u,v)=>((v.x-u.x)*dx+(v.y-u.y)*dy)/Math.hypot(dx,dy);
  const lag=advance(b,a),behind=lag>Math.max(.25,.3*Math.hypot(a.x-b.x,a.y-b.y));
  const attack=advance(a,p),defend=advance(b,d);
  const chase=!!x.blk&&behind&&attack>=.35&&defend>=.6&&defend-attack>=.25;
  const round=v=>Math.round(v*1000)/1000;
  return {...x,behind,chase,startLag:round(lag),attack:round(attack),defend:round(defend),pinBall:!!G.ball.pin};
}
for(const [scene,[lag,lat,speed]] of Object.entries(scenes)){
  for(const key of keys)for(const side of [-1,1])for(let i=0;i<4;i++){
    const x=play({key,side,lag,lat,speed,sd:82131+971*i});
    rows.push({scene,...x});
    const m=scene+' '+key+' '+side+' '+x.sd;
    assert.equal(x.behind,lag>0,m+' 合球身位');
    assert.equal(!!x.block,!!x.blk,m+' 盖帽必须记账');
    assert(!x.lateTouch,m+' 触板或筐后不能摸球记帽');
    if(x.blk)assert(x.blk===1&&x.touch&&x.jump&&x.jump<=x.touch&&x.touch===x.block&&!x.made&&!x.foul,m+' 真触球只记帽一次');
    if(x.foul)assert(x.whistle&&x.contact&&x.ft===(x.made?1:2)&&x.and===(x.made?2:0)&&x.fg===+x.made,m+' 犯规与罚球');
    if(!x.behind)assert(!x.pursuit&&!x.chase&&x.style!=='chase',m+' 迎击者不能借用追帽');
    if(x.label==='追身钉板')assert(x.pinBall&&x.pin,m+' 追身钉板需要真球路');
    if(scene==='far')assert(!x.touch&&!x.blk,m+' 超出臂展不能碰球');
  }
}
function stats(r){
  const n=k=>r.filter(x=>x[k]).length;
  return {n:r.length,jump:n('jump'),touch:n('touch'),block:n('blk'),trail:n('chase'),made:n('made'),foul:n('foul'),and:n('and')};
}
const front=rows.filter(x=>x.lag<0),rear=rows.filter(x=>x.lag>0&&x.scene!=='far');
assert.equal(front.length,240);
assert(front.some(x=>x.blk)&&front.some(x=>x.touch&&!x.blk)&&front.some(x=>x.foul&&x.and)&&front.some(x=>x.foul&&!x.and));
const byPlayer=Object.fromEntries(keys.map(k=>[k,stats(rear.filter(x=>x.key===k))]));
const summary={front:stats(front),rear:stats(rear),far:stats(rows.filter(x=>x.scene==='far'))};
console.table(summary);console.table(byPlayer);
for(const key of ['lebron','wemby']){
  assert(byPlayer[key].trail>byPlayer.kgeorge.trail,key+' 同点位追帽应体现球员能力');
  for(const side of [-1,1])assert(rear.some(x=>x.key===key&&x.side===side&&x.chase),key+' 左右均可完成真实追帽');
}
const snapshot=JSON.stringify({profile,hashes,summary,byPlayer,rows});
if(opt('--against')){
  const base=JSON.parse(fs.readFileSync(opt('--against'),'utf8')),now=JSON.parse(snapshot);
  assert.equal(base.profile,profile,'请使用相同配置');
  assert.equal(base.rows.length,rows.length);
  // 要求每球原封保留，包括未进、造犯规、只触到球而未盖出。不能用另一回合的新增盖帽抵消。
  for(const [i,x] of now.rows.entries())if(x.lag<0)assert.deepEqual(x,base.rows[i],'普通防守发生变化 '+i+' '+x.scene+' '+x.key+' '+x.sd);
  console.log('普通护筐逐球一致',front.length);
}
if(opt('--out'))fs.writeFileSync(opt('--out'),snapshot+'\n');
