// node qa/jumper-elevation.cjs [C1.json] [--base=8bcf2ec]
// 浏览器中先载入 qa/new-shots.cjs。只布置起手，跑动、急停、接球与松键都走实机输入。
(function(root) {
'use strict';
const heightPairs=[['ryannembhard','bensimmons'],['bridges','chet'],['garland','rasheerfleming']];
function trial(PH, shots, options, draw) {
  const {key,kind='set',hz=120,guard=false,error=0}=options;
  let jump,launch,apex=0,peak,landing,release,vert,flight;
  const {a,when,done}=shots.play(PH,kind==='lob'?'crown':kind==='bounce'?'sweep':'stride',
    {key,run:kind==='stop',hz,guard,error,follow:.62}, frame=>{
      const {n,p,a,G}=frame;
      if (a && !release && vert==null) {
        vert=p.r.vert;
        let value=a.released;
        Object.defineProperty(a,'released',{configurable:true,get(){return value;},set(v){
          if(v&&!value) release={z:p.z,t:a.relT??a.t};
          value=v;
        }});
      }
      if(a?.jumped && jump==null){jump=n;launch=(p.z-.01)*hz;}
      if(jump!=null && landing==null){
        if(p.z>apex){apex=p.z;peak=n;}
        if(!p.z)landing=n;
      }
      if(a?.released&&!flight&&G.lastShot){
        const {contest,prob,green,made,blocked}=G.lastShot;
        flight={contest,prob,green,made,blocked};
      }
      if(draw)draw(frame);
    });
  if(!(a && when>=0 && done>when && release && flight && jump<=done && peak>=jump && landing>done))
    throw Error('跳投未完整落地 '+JSON.stringify({options,when,done,jump,peak,landing,release,flight}));
  return {key,kind,hz,guard,error,height:PH.game.ARCH[key].h,form:PH.game.ARCH[key].form,vert,variant:a.v,route:a.shotVariant||null,
    jT:a.jT,ideal:a.ideal,beats:{...a.meter.beats},gw:a.meter.gw,when,jump,done,launch,apex,peak,landing,release,flight};
}
function scenarios(){
  const rows=[];
  for(const key of ['curry','herb','jordan','harden','jokic','kenrich','ausar'])
    for(const kind of ['set','stop'])for(const guard of [false,true])rows.push({key,kind,guard});
  rows.push({key:'klay',kind:'lob'},{key:'harden',kind:'bounce'});
  for(const key of ['curry','herb','jordan'])for(const error of [-.075,0,.075])rows.push({key,error,hz:60});
  for(const key of heightPairs.flat())
    for(const kind of ['set','stop'])for(const guard of [false,true])rows.push({key,kind,guard});
  return rows;
}
if(typeof module!=='object'){root.JumpHeight={trial,scenarios};return;}
module.exports={trial,scenarios};
if(require.main!==module)return;
const shots=require('./new-shots.cjs'),assert=require('node:assert/strict'),fs=require('node:fs');
const rev=process.argv.find(v=>v.startsWith('--base='))?.slice(7);
if(rev)assert(/^[a-f0-9]{7,40}$/.test(rev));
const file=process.argv.slice(2).find(v=>!v.startsWith('--'));
const PH=shots.loadVersion(), previous=rev&&shots.loadVersion(rev);
for(const ctx of [PH,previous])if(ctx&&file)ctx.TUNE.load(JSON.parse(fs.readFileSync(file)));
for(const f of Object.values(PH.game.SF))assert(Number.isFinite(f.motion.impulse),f.name+' 没有蹬地力度');
const rows=scenarios().map(opts=>{
  const r=trial(PH,shots,opts);
  assert.equal(r.variant,opts.kind==='stop'?'pullup':'set');
  if(opts.kind==='lob'||opts.kind==='bounce')assert.equal(r.route,opts.kind==='lob'?'crown':'sweep');
  assert(r.apex>0 && r.apex<1 && r.release.z>0);
  if(previous){
    const old=trial(previous,shots,opts);
    for(const k of ['jT','ideal','beats','gw','when','jump','done','variant','route'])
      assert.deepEqual(r[k],old[k],JSON.stringify(opts)+' '+k);
    assert.equal(r.release.t,old.release.t);
    if(rev.startsWith('b40d748') || rev.startsWith('3477f99')){
      assert(Math.abs(r.launch-old.launch-.14)<1e-8,'离地时仅加一次蹬地初速');
      assert(r.apex-old.apex>.025 && r.apex-old.apex<.055,'峰值应小幅抬高');
      assert(r.release.z>old.release.z && r.landing>old.landing,'同一放球帧更高，落地稍晚');
    }
    assert(r.apex>old.apex && r.apex-old.apex<.13,JSON.stringify({opts,r,old}));
  }
  return r;
});
for(const r of rows.filter(x=>x.hz===120&&x.kind==='set'&&!x.guard)){
  const near=rows.find(x=>x.key===r.key&&x.kind==='set'&&x.guard);
  assert(near.flight.contest>r.flight.contest);
  for(const k of ['jump','done','apex','landing'])assert.equal(near[k],r[k],r.key+' 换防守 '+k);
}
for(const pair of heightPairs)for(const kind of ['set','stop'])for(const guard of [false,true]){
  const [short,tall]=pair.map(key=>rows.find(r=>r.key===key&&r.kind===kind&&r.guard===guard));
  assert.equal(short.form,tall.form);
  assert.equal(short.vert,tall.vert);
  assert(short.height<tall.height && short.apex>tall.apex && short.launch>tall.launch,JSON.stringify({short,tall}));
}
const [weak,strong]=['kenrich','ausar'].map(key=>rows.find(x=>x.key===key));
assert.equal(weak.form,strong.form);
assert(weak.vert<strong.vert && weak.apex<strong.apex,'同包换人，弹跳更高者要跳得更高');
// 在测试环境只换定球时间，保留同一人的蹬地力度。前后时钟应不同，腾空曲线应相同。
for(const key of ['curry','jordan']){
  const ref=rows.find(x=>x.key===key);
  const forms=PH.game.SF, original=forms[ref.form];
  try {
    forms[ref.form]={...original,two:!original.two,motion:{...original.motion,top:original.two?1:.45}};
    const other=trial(PH,shots,{key});
    assert.notEqual(ref.beats.stages,other.beats.stages);
    assert.notEqual(ref.jump,other.jump);
    assert.equal(other.done,ref.done);
    for(const k of ['launch','apex'])assert.equal(ref[k],other[k],key+' 定球节奏不控制高度');
    assert.equal(ref.landing-ref.jump,other.landing-other.jump);
  } finally { forms[ref.form]=original; }
}
console.log('PASS',rows.length,'次定点、急停、接投、早晚松键，另测两次定球节奏互换',rev||'');
})(typeof window==='object'?window:globalThis);
