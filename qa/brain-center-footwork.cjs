// 经理人三对三。node qa/brain-center-footwork.cjs --profile C1.json
// 在同一点贴防，比较开启和关闭偏好加权后的实际动作。只摆初态，不指定任何选招、守将反应或命中。
'use strict';
const assert = require('node:assert/strict');
const {setup,game}=require('./brain-post.cjs');
const {K}=game, saved=K.poMix;
function play(key,i,mix,scene='low') {
  K.poMix=mix;
  const {h,id,mark,tick,M}=setup(scene,key,'shaq',i);
  if (scene==='low') M[mark].y=h.y+.82;
  for(let j=0;j<100;j++){
    tick(j);
    const a=h.action;
    if(a?.postFake && a.beat===1) {
      assert.equal(h.id,id);
      assert(a.postStep && a.postStep.pivot);
      return 'dream';
    }
    if(!h.hasBall) return 'out';
    if(a?.type==='move'||a?.type==='dunk'||a?.type==='layup'||a?.type==='shot'&&!a.postFakeBeat)
      return a.kind||a.v||a.type;
  }
  return 'wait';
}
try {
  let added=0;
  const cases={jokic:[7,18,33],embiid:[0,3],sabonis:[10,16],hcouside01:[0,14],
    hmikange01:[12,14],kat:[15,29],hewingpa01:[28,29],shaq:[0,7,17],mchale:[0,7,17],duncan:[0,7,17]};
  for(const [key,seeds] of Object.entries(cases)){
    const control=['shaq','mchale','duncan'].includes(key);
    const results=seeds.map(i=>{
      const prev=play(key,i,0), next=play(key,i,1.65);
      if (control) assert.equal(next,prev,key+' '+i);
      if (next!==prev) {
        assert.equal(next,'dream',key+' '+i);
        ++added;
      }
      return {i,prev,next};
    });
    if (!control && process.argv.includes('--profile'))
      assert(results.some(o=>o.prev!=='dream' && o.next==='dream'),JSON.stringify({key,results}));
    console.log(JSON.stringify({key,results}));
  }
  assert(added>0,'同位贴防下须有新增的实际起晃');
  for(const scene of ['open','help','clock'])
    assert.equal(play('jokic',17,1.65,scene),play('jokic',17,0,scene));
} finally { K.poMix=saved; }
