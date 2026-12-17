// Keep the actual touch input mapping and gameplay engine in the test, including the cooldown buffer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ctx = vm.createContext({navigator:{getGamepads:()=>[]},performance:{now:()=>0},setTimeout(){},addEventListener(){}});
ctx.window = ctx;
for (const key of ['tune','render','input','roster','r5','game','b5','team5','team3'])
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../js',key+'.js'),'utf8'),ctx,{filename:key+'.js'});
const {input,game,render:{HOOP}} = ctx.PH;
function drive({key, sprint, buffered=false, hold=65, distance=2.8}) {
  input.resetTouch();
  for (const k of ['a1','a2','a3']) input.touch[k] = false;
  input.keys.KeyL = false;
  game.seed(7);
  game.newGame({mode:'cpu',arch0:'lebron',arch1:'joe',intro:'off'});
  const G=game.G, [p,def] = G.players;
  Object.assign(G,{phase:'live',intro:null,off:0,needClear:false});
  Object.assign(G.ball,{state:'held',holder:0,dead:false,wasShot:false});
  Object.assign(p,{x:HOOP.x,y:HOOP.y-9.5,hasBall:true,stam:100,stun:0,cd:0,action:null,vx:0,vy:0,speed:0});
  Object.assign(def,{x:-7,y:1,hasBall:false,stun:30});
  Object.assign(input.touch,{on:true,mx:0,my:1,sprint});
  let start=-1, types=new Set();
  for (let tick=0; tick<350; tick++) {
    if (start===-1 && HOOP.y-p.y<=distance) {
      start=tick;
      if (buffered) p.cd=.065;
    }
    const pressed=start>=0 && tick-start<hold;
    if (key==='keyboard') input.keys.KeyL=pressed;
    else input.touch[key]=pressed;
    game.tick(1/60);
    if (start===-1) continue;
    if (buffered && tick===start) assert(p.ib?.touchDribble);
    if (p.action) types.add(p.action.type);
    if (tick-start>hold+12) break;
  }
  assert(start>=0);
  return [...types];
}
for(const sprint of [false,true]) {
  const desktop=drive({key:'keyboard',sprint});
  assert(desktop.includes(sprint?'dunk':'layup'),JSON.stringify({sprint,desktop}));
  for(const distance of [2.8,5,7.2]) for(const hold of [1,65]) for(const buffered of [false,true]) {
    const r=drive({key:'a3',sprint,buffered,hold,distance});
    assert.deepEqual(r,['move'],JSON.stringify({sprint,buffered,hold,distance,r}));
  }
  const manual=drive({key:'a2',sprint});
  assert(manual.some(t=>t==='layup'||t==='dunk'),manual);
}
assert(drive({key:'a1',sprint:false,distance:8}).includes('shot'));
console.log('PASS touch dribble on tap, hold and queued moves, sprint and regular drives, manual shooting and keyboard finishes');
