// node qa/new-shots.cjs。也可以作为普通脚本注入已加载游戏的页面。
(function(root) {
'use strict';
const cases={crown:{key:'klay',pass:'lob'},sweep:{key:'harden',pass:'bounce'},stride:{key:'curry'},bow:{key:'jokic'}};

// 双方使用正常 3V3 输入。接球、选择投篮类型、实际出手和弹道都由比赛引擎处理。
function play(PH,kind,options={},sample) {
  const {game:gm,T3}=PH,{G,t5:A}=gm, opts=cases[kind], key=options.key||opts.key;
  const hz=options.hz||120, dt=1/hz, pass=options.pass??opts.pass, run=options.run??!pass;
  T3.stop(); PH.T5.stop(); gm.seed(7);
  T3.start({slots:['trae',key,'jokic','white','joe','kessler'].map(arch=>({arch,role:'human'})),clock:24,replay:false});
  A.checkStep(2);
  Object.assign(G,{phase:'live',off:0,needClear:false,time:5,shotClock:20,chk:null,intro:null,tips:null});
  const [q,p]=G.players,b=G.ball,z=A.zeroInp();
  for (const r of G.players) Object.assign(r,{x:r.id%2?6:-6,y:10+r.id*.5,z:0,vz:0,vx:0,vy:0,speed:0,stun:0,cd:0,action:null,post:false,hasBall:false,gather:false});
  const y=PH.render.HOOP.y-6;
  Object.assign(q,{x:-4.8,y:y-.7,face:0,gather:!!pass,hasBall:!!pass});
  Object.assign(p,{x:0,y:run?y-1.3:y,face:Math.PI/2,hasBall:!pass,hand:p.arch.lefty?-1:1});
  const h=pass?q:p;
  Object.assign(b,A.catchPt(h),{holder:h.id,state:'held',dead:false,cT:0,lastTouch:h.id});
  let a,when=-1,done=-1;
  for(let n=0;n<hz*3;n++){
    if(!a && when<0 && p.hasBall && (!pass || G.time-p.passCatchT>=(options.delay||0)) && (!run || p.speed>(options.speed||4.1))) when=n;
    if(n===when && options.neck!=null) p.pose.neckYaw=options.neck;
    if(options.guard && n===when)
      Object.assign(G.players[3],{x:.22,y:p.y+1.1,face:-Math.PI/2,stun:.85,stance:true});
    const down=when>=0 && (!a || a.t+dt+1e-9<a.ideal+(options.error||0));
    const dish=options.dish && a && !down && p.action===a ? {pass:true,to:q} : {};
    T3.tick(dt,{0:{...z,...(pass&&n===0?{pass:true,to:p,passKind:pass}:{})},1:{...z,my:run&&when<0?1:0,a1:down,...dish}});
    if(!a&&p.action?.type==='shot')a=p.action;
    if(a?.released&&done<0)done=n;
    if(sample)sample({n,hz,when,done,G,p,b,a,k:PH.dishRig(p)});
    if(done>=0 && n-done>=(options.follow??.24)*hz)break;
  }
  return {a,when,done};
}

function loadVersion(old=false) {
  const {load}=require('./replay-record.cjs');
  if (!old) return load(null,()=>.36,true);
  const fs=require('node:fs'), path=require('node:path'), {execFileSync}=require('node:child_process');
  const read=fs.readFileSync;
  const rev=old===true?'699544c':old;
  const version=name=>execFileSync('git',['show',rev+':js/'+name],{cwd:__dirname,encoding:'utf8',maxBuffer:8e6});
  const src=version('game.js'), render=['944a624','306fd33','8bcf2ec'].includes(rev) && version('render.js');
  try {
    fs.readFileSync=function(file,...args){
      if(render && path.basename(file)==='render.js') return render;
      return path.basename(file)==='game.js' ? src : read.call(this,file,...args);
    };
    return load(null,()=>.36,true);
  } finally { fs.readFileSync=read; }
}

if (typeof module!=='object') { root.NewShots={play,cases}; return; }
// 起跳时刻是这轮有意调整的量。逐项核对余下的输入与结算，再独立检查腾空用时。
function sameRelease(before,after,label) {
  const assert=require('node:assert/strict');
  const {jT:prior,...base}=before, {jT,...current}=after;
  assert.deepEqual(current,base,label+' 松手、干扰与结果');
  assert(jT>=prior-1e-9 && current.ideal-jT>=.12-1e-9 && current.ideal-jT<=.283,label+' 起跳没有对准上升段');
}
// 先锁定上一版的历史回归。新时钟另按动作包、起跳、输入采样和真实放球拍逐项验证。
function tempoRelease(before,after,a,style,hz,error=0) {
  const assert=require('node:assert/strict'), air=after.ideal-after.jT, m=a.F.motion;
  const span=style.parts===1 ? .056+.067*m.lift : style.parts===1.5 ? .153+.050*m.lift : .250-.105*(m.top-.34);
  const expected=style.tempo===1 ? before.ideal : Math.round(before.ideal*style.tempo*60)/60;
  assert(Math.abs(after.ideal-expected)<1e-8,style.id+' 个人时钟');
  assert(air>0 && air<=span+1e-8 && after.jT>=.18,style.id+' 上升段');
  assert.equal(after.when,before.when,style.id+' 输入拍');
  const change=(after.ideal-before.ideal)*hz;
  const delta=(after.n??after.done)-(before.n??before.done);
  assert(Math.abs(delta-change)<1+1e-7,style.id+' 放球帧');
  assert(Math.abs(after.relT-after.ideal-error)<=1/hz+1e-7,style.id+' 松键');
  assert.equal(after.hit,Math.abs(after.relT-after.ideal)<=after.gw*.2,style.id+' 真实绿区');
  if(style.tempo===1) {
    const {jT:old,...was}=before, {jT:now,...actual}=after;
    assert.deepEqual(actual,was,style.id+' 原时钟的出手与判定');
  }
}
module.exports={play,cases,loadVersion,sameRelease,tempoRelease};
if(require.main!==module) return;
const assert=require('node:assert/strict');
const prev=loadVersion(true), scene=loadVersion('1cec278'), planted=loadVersion('944a624'), cadence=loadVersion('306fd33'), next=loadVersion(), dist=(x,y)=>Math.hypot(...x.map((v,i)=>v-y[i]));
const stat={runs:0,forms:0,positive:0,negative:0,roster:{crown:0,sweep:0,stride:0,bow:0},
  minFace:1,maxPalm:0,maxStep:0,maxOrigin:0,minSplit:1};
const frames=[];
for(const PH of [prev,scene,planted,cadence,next]) PH.render.init({getContext:()=>({fillRect(x,y,w,h){frames.push({y,h,c:this.fillStyle});}})});

function trial(PH,id,options) {
  const label=id+' '+JSON.stringify(options), trace=[], poses=[];
  let result, launch, last, split;
  const {when,done,a}=play(PH,id,options,({n,hz,p,b,G,k,a,when,done})=>{
    if(!a)return;
    const m=a.meter, main=a.lefty?'L':'R', other=a.lefty?'R':'L';
    if(n===when){
      let value=a.released;
      Object.defineProperty(a,'released',{configurable:true,get(){return value},set(v){
        if(v&&!value){
          const h=PH.dishRig(p);
          launch=h['hand'+main].map((x,i)=>.86*x+.14*h['hand'+other][i]+(i===2?.12:0));
        }
        value=v;
      }});
    }
    frames.length=0;
    PH.render.drawMeter(p,{x:100,y:120,s:60});
    const tip=frames.find(f=>f.c==='#ffffff'), green=frames.find(f=>f.c==='#1f8a3c');
    if(!a.released){
      const pos=[b.x,b.y,b.z], local=[b.x-p.x,b.y-p.y,b.z-p.z];
      trace.push({pos,tip:tip?.y??0});
      poses.push([p.pose.rA,p.pose.lA,p.pose.lean,p.pose.tilt,p.pose.yaw]);
      if(PH===next && !p.pose.shotGather) {
        const palm=Math.max(dist(pos,k.handL),dist(pos,k.handR)), face=dist(pos,k.head);
        assert(palm<=PH.render.BALL_R+1e-6 && face>.21 && dist(k['hand'+other],k.head)>.165,label+' 掌距 / 净空 '+[palm,face]);
        stat.maxPalm=Math.max(stat.maxPalm,palm);stat.minFace=Math.min(stat.minFace,face);
        if(last&&hz===120){
          const step=dist(local,last);
          assert(step<.10,label+' 球位突变 '+step);
          stat.maxStep=Math.max(stat.maxStep,step);
        }
        last=local;
      }
      return;
    }
    if(n===done){
      const {ideal,jT,relT}=a,{green:hit,e,gw,contest,made,prob}=G.lastShot;
      assert(launch && b.state==='shot' && m.done && tip && green,label+' 出手');
      assert.equal(tip.y<green.y+green.h,hit,label+' 实际投篮条');
      assert.equal(hit,Math.abs(relT-ideal)<=gw*.2,label+' 绿窗');
      assert(Math.abs(m.v*m.span+m.t0-relT)<1e-8,label+' 停表');
      const t=b.shot.t, air=b.shot.air||b.shot.mk?.ty==='bank';
      const from=[b.x-b.vx*t,b.y-b.vy*t,b.z-b.vz*t-12.5*t*t*(air?.5:1)];
      const gap=dist(from,launch);
      assert(gap<1e-7,label+' 弹道起点 '+gap);
      stat.maxOrigin=Math.max(stat.maxOrigin,gap);
      result={when,done,ideal,jT,relT,hit,e,gw,contest,made,prob};
    }
    if(n-done===Math.ceil(hz*.13)) {
      split=k['hand'+main][2]-k['hand'+other][2];
      if(PH===next){
        stat.minSplit=Math.min(stat.minSplit,split);
        assert(split>.09 && k['fg'+main][2]<k['hand'+main][2]-.025,label+' 撤手、压腕 '+split);
      }
    }
  });
  assert(when>=0 && done>when && result && split!=null,label+' 未完成');
  stat.runs++;
  return {a,trace,poses,result,launch};
}

function compare(id,options={},expected=id) {
  const left=trial(prev,id,options), right=trial(next,id,options);
  const label=id+' '+JSON.stringify(options);
  assert.equal(left.a.shotVariant,undefined);
  assert.equal(right.a.shotVariant,expected||undefined,label+' 触发');
  const original=trial(planted,id,options);
  assert.deepEqual(original.result,left.result,label+' 计时、干扰与结果');
  const priorClock=trial(cadence,id,options);
  sameRelease(original.result,priorClock.result,label);
  const style=next.game.personalShot(next.game.ARCH[options.key||cases[id].key]);
  tempoRelease(priorClock.result,right.result,right.a,style,options.hz||120,options.error);
  assert(right.a.meter.beats.stages===next.game.personalShot(next.game.ARCH[options.key||cases[id].key]).parts,label+' 场景继承段式');
  assert.notDeepEqual(right.trace,original.trace,label+' 实际举球路径必须变化');
  // 保留此前三版逐帧不变的检查。新节奏按真实离手点、掌距与球路检查。
  const prior=trial(scene,id,options), same=expected?original:left;
  assert.equal(prior.a.shotVariant,expected||undefined,label+' 情境版触发');
  assert.deepEqual(prior.result,left.result,label+' 情境版时钟与结果');
  assert.deepEqual(prior.trace,same.trace,label+' 原球路与条');
  assert.deepEqual(prior.poses,same.poses,label+' 原姿势');
  assert.equal(dist(prior.launch,same.launch),0,label+' 原离手点');
  if(!expected){
    const key=options.key||cases[id].key;
    assert.equal(right.a.personalShot?.id,next.game.personalShot(next.game.ARCH[key]).id,label+' 个人包');
    assert.notDeepEqual(right.trace,left.trace,label+' 新举球路径');
    assert.notDeepEqual(right.poses,left.poses,label+' 新脚步');
    assert(dist(right.launch,left.launch)>.001,label+' 新离手点');
    stat.negative++;
    return;
  }
  stat.positive++;
  assert.equal(right.result.hit,!options.error,label+' 早晚判定');
  const path=Math.max(...right.trace.slice(0,left.trace.length).map((f,i)=>dist(f.pos,left.trace[i].pos)));
  const meter=Math.max(...right.trace.slice(0,left.trace.length).map((f,i)=>Math.abs(f.tip-left.trace[i].tip)));
  const body=Math.max(...right.poses.slice(0,left.poses.length).map((f,i)=>dist(f,left.poses[i])));
  const release=dist(right.launch,left.launch);
  if(!options.error){
    if(!options.guard && !options.delay)
      console.log(id,right.a.F.name,{path,meter,body,release,when:right.result.when,done:right.result.done});
    assert(path>.1 && meter>=1 && body>.05 && release>.04,label+' 动作差异');
  }
  return right.result;
}

for(const id of Object.keys(cases)){
  const open=compare(id), guarded=compare(id,{guard:true});
  assert(guarded.contest>open.contest && guarded.gw<open.gw && guarded.relT===open.relT,id+' 贴防收窄判定窗');
  for(const error of [-.065,.065]) compare(id,{error});
  if(cases[id].pass){
    compare(id,{delay:.08,hz:60});
    compare(id,{delay:.26},null);
    compare(id,{pass:'chest'},null);
  } else compare(id,{speed:3.45},null);
}
for(const form of Object.keys(next.game.SF)){
  const key=Object.values(next.game.ARCH).find(a=>a.form===form).key;
  compare('stride',{key,run:false},null);
  for(const id of ['crown','sweep',next.game.SF[form].two?'bow':'stride']){
    const {a}=trial(next,id,{key});
    assert.equal(a.shotVariant,id,form+' '+key+' '+id);
    stat.roster[id]++;
  }
  stat.forms++;
}
console.log(stat);
})(globalThis);
