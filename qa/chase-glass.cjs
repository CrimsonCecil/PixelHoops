// node qa/chase-glass.cjs [--profile C1.json]。走实机追防、触球和掉球流程。
'use strict';
const assert=require('node:assert/strict');
const {trial}=require('./chase-drill.cjs');
const {game:{G},render:R,T3}=PH, plane=R.BOARD_Y-R.BALL_R;
function check(opts, hz=60) {
  const row=trial({wings:['nurkic','portis'],...opts}), b=G.ball, d=G.players[3], p=b.pin;
  if (!p) return {...row,path:row.blk?'side':'miss'};
  assert(row.pursuit && row.blk===1 && row.touch===row.block && !row.foul && !row.lateTouch);
  assert.equal(G.stats[0].fga,1);
  assert.equal(row.label,'追身钉板');
  assert.equal(p.p.y,plane);
  assert(Math.abs(p.p.x)<=.9 && p.p.z<=3.95 && p.p.z>R.HOOP.z);
  assert(!p.hit && b.y<plane && b.state==='loose' && !d.hasBall);
  if(p.swat) assert(d.action.glassSwat && !d.action.pin && p.T<=.2);
  const t=G.time, hand=d.action.hitArm===1?'handR':'handL';
  let frames=0, landed, prev=b.y;
  while(b.pin && frames++<2*hz){
    const before=G.time;
    T3.tick(1/hz,{});
    if(before===G.time || !b.pin)continue;
    assert(b.y>=prev-1e-7 && b.y<=plane && b.holder===-1);
    prev=b.y;
    if(!p.hit) {
      assert(b.y<plane);
      if (p.swat) assert(Math.hypot(b.x-R.HOOP.x,b.y-R.HOOP.y)>=.39 || b.z>=R.HOOP.z+.16);
    } else {
      assert.equal(b.y,plane);
      if (!p.swat && opts.checkPalm) assert(PH.dishRig(d)[hand][1]<=R.BOARD_Y,'掌心穿板');
      if(!landed){
        landed=G.time;
        assert(G.fx.board>0 && G.fx.rings.some(q=>q.y===plane && q.x===p.p.x));
      } else if (!p.swat) {
        const h=PH.dishRig(d)[hand];
        assert(Math.hypot(h[0]-b.x,h[1]-b.y,h[2]-b.z)<=R.BALL_R+.12,'追身人离手后仍悬停');
      }
    }
  }
  assert(landed>t && !b.pin && b.y<plane && b.vy<0 && b.state==='loose');
  assert.equal(G.stats[3].blk,1);
  assert.equal(G.stats[0].fga,1);
  return {...row,path:p.swat?'swat':'pin',travel:landed-t};
}
const c1=process.argv.includes('--profile');
const far={key:'lebron',lag:1.3,lat:1.4,sd:83102}, near={key:'wemby',lag:1.2,lat:1.3,sd:82131};
for(const side of [-1,1])for(const hz of [30,60,120]){
  // 默认步幅与广州不同。默认档另外固定同一次侧扇，和两侧能迎球拍板的站位。
  const point=c1 ? far : {key:'lebron',lag:1.5,lat:side<0?.5:.9,sd:82131,depth:3.1};
  const fly=check({...point,side},hz), press=check({...near,side},hz);
  console.log(side,hz,fly.path,press.path);
  assert.equal(fly.path,'swat');
  assert.equal(press.path,'pin');
}
assert.equal(check({...far,lag:3.7}).path,'miss');
if(!c1){
  assert.equal(check(far).path,'side');
  for(const lag of [1.2,1.3]) assert.equal(check({...near,lag,checkPalm:true}).path,'pin');
}
if(c1){
  assert.equal(check({...far,key:'kgeorge'}).path,'miss');
  assert.equal(check({...near,key:'holiday',sh:'peterson'}).path,'side');
  assert.equal(check({...near,key:'holiday',sh:'curry'}).path,'swat');
}
console.log('PASS 追板落点、离手回弹、同位换人和超距保护');
