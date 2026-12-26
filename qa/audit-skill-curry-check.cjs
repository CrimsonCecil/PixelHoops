// Verify the same successful three is only counted once in all three scoring paths.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const main=fs.readFileSync(path.join(__dirname,'../js/main.js'),'utf8');
const formatSkill=new Function('GM','G','IC',main.slice(main.indexOf('function skRow('),main.indexOf('function cardHTML('))+' return skRow;');
function start(mode){
  const w={PH:{},performance,setTimeout(){},clearTimeout(){},addEventListener(){}};
  w.window=w;
  for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','team3','b5','team5']){
    let text=fs.readFileSync(path.join(__dirname,'../js/'+n+'.js'),'utf8');
    if(n==='game')text=text.replace('PH.game = {','PH.audit={skTick,fireSkill}; PH.game = {');
    new Function('window','PH',text)(w,w.PH);
  }
  const {game:g,T3,T5,audit}=w.PH,{G}=g;
  g.seed(7);
  if(mode==='t5')T5.start({home:'GSW',away:'BOS',human:-1,qlen:720});
  else if(mode==='t3')T3.start({target:99,diff:1,clock:24,replay:false,local:-1,
    slots:['curry','bam','booker','white','sga','ingram'].map(arch=>({arch,role:'cpu'}))});
  else g.newGame({mode:'2p',arch0:'curry',arch1:'bam',target:99});
  const p=G.players.find(x=>x.arch.key==='curry');
  function score(points,clear=true){
    G.phase='live';G.needClear=!clear;G.illId=-1;
    if(mode==='t5')T5.T.phase='live';
    g.t5.scoreBy(p.id,points,'shot','投篮');
    audit.skTick(p,0);
  }
  return {G,g,p,score,audit};
}
for(const mode of ['2p','t3','t5']){
  const {G,g,p,score,audit}=start(mode),st=G.stats[p.id];
  const charge=()=>[p.sk.streak,!!p.sk.ready];
  const html=()=>formatSkill(g,G,{has(){return false;},svg(){return '';}})(p,mode==='t5');
  score(3);assert.deepEqual(charge(),[1,false]);assert.equal(st.tp,1);
  if(mode==='t3'){
    assert.match(html(),/蓄力 1\/2/);
    assert.equal((html().match(/<u class="on">/g)||[]).length,1);
  }
  score(2);assert.deepEqual(charge(),[1,false]);assert.equal(st.tp,1);
  g.t5.cold(p.id);assert.deepEqual(charge(),[0,false]);
  score(3);assert.deepEqual(charge(),[1,false]);
  score(3);assert.deepEqual(charge(),[2,true]);assert.equal(st.tp,3);
  if(mode==='t3')assert.match(html(),/可释放/);
  audit.fireSkill(p);G.ball.lastSk={id:p.id,sk:'curry'};
  score(3);assert.deepEqual(charge(),[0,false]);assert.equal(G.ball.lastSk,null);
  assert.equal(p.sk.cd,g.K.skCurryCd);assert.equal(st.sk,1);assert.equal(st.tp,4);assert.equal(st.fg,5);
  assert.equal(g.K.skCurryN,2);assert.equal(g.K.skCurryD,7);assert.equal(g.K.skCurryCd,20);
}
const {G,p,score}=start('t3');
score(3,false);assert.equal(p.sk.streak,0);assert.equal(G.stats[p.id].tp,0);
console.log('Curry 1v1 / 3v3 / 5v5 charging, misses, signature exclusion, invalid 3v3 basket and scoring stats OK');
