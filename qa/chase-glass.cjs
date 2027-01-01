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
  const dx=p.p.x-p.a.x, dy=p.p.y-p.a.y, dz=p.p.z-p.a.z;
  assert(dy>0 && Math.abs(dx)<=.21*dy && Math.hypot(dx,dz)<=.62*dy);
  assert(Math.sin(d.face)>.7 && d.y<p.a.y,'追身时不可背对板面或冲过球');
  assert(p.out.vy<0 && Math.abs(p.out.vx)<=-.22*p.out.vy+1e-8);
  if(p.swat) assert(d.action.glassSwat && !d.action.pin && p.T<=.2);
  const t=G.time, hand=d.action.hitArm===1?'handR':'handL';
  let frames=0, landed, prev=b.y;
  while(b.pin && frames++<2*hz){
    const before=G.time;
    T3.tick(1/hz,{});
    if(before===G.time || !b.pin)continue;
    assert(b.y>=prev-1e-7 && b.y<=plane && b.holder===-1);
    prev=b.y;
    if(p.presser!=null) {
      const h=PH.dishRig(d)[hand];
      assert(Math.hypot(h[0]-b.x,h[1]-b.y,h[2]-b.z)<=R.BALL_R+.12,'离掌后仍判压板');
    }
    if(!p.hit) {
      assert(b.y<plane);
      assert(Math.hypot(b.x-R.HOOP.x,b.y-R.HOOP.y)>=.39 || b.z>=R.HOOP.z+.16);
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
const far={key:'lebron',sh:'luka',lag:1.4,lat:1.4,sd:83102}, near={key:'wemby',sh:'luka',lag:1.2,lat:1.2,sd:82131};
for(const side of [-1,1])for(const hz of [30,60,120]){
  // 默认和 C1 均用同一长追站位，旧窄角站位单独核对。
  // 原低手上篮路径在更低处先遭侧扇。另验真实高球触板，球路限制不变。
  if(!c1)for(const old of [{...far,lag:1.3},{...near,lat:1.3}])
    assert.equal(check({...old,sh:'curry',side},hz).path,'side');
  const point=far;
  const fly=check({...point,side},hz), press=check({...near,side},hz);
  console.log(side,hz,fly.path,press.path);
  assert.equal(fly.path,'swat');
  assert.equal(press.path,'pin');
}
assert.equal(check({...far,lag:3.7}).path,'miss');
if(!c1){
  for(const side of [-1,1]){
    const narrow=check({key:'lebron',lag:1.5,lat:side<0?.5:.9,side,sd:82131,depth:3.1});
    assert.equal(narrow.path,'miss');
    assert(narrow.jump===15 && narrow.rel<0 && !narrow.touch && !narrow.foul);
  }
  assert.equal(check({key:'lebron',lag:1.523,lat:-1.39,depth:3.052,side:-1,speed:6.346,pace:4.076,sd:7969292}).path,'side');
  for(const lag of [1.2,1.3]) assert.equal(check({...near,lag,checkPalm:true}).path,'pin');
}
if(c1){
  assert.equal(check({...far,key:'kgeorge'}).path,'miss');
  for (const sh of ['peterson','curry']) assert.equal(check({...near,key:'holiday',sh}).path,'miss');
  const guard={key:'holiday',lag:.892,lat:1.328,depth:3.029,side:-1,speed:6.073,pace:3.967,sd:2896916};
  assert.equal(check({...guard,sh:'peterson'}).path,'miss');
  assert.equal(check({...guard,sh:'curry'}).path,'miss');
  const shoulder={key:'lebron',lag:.966,lat:1.086,depth:3.039,speed:6.389,pace:4.104,sd:4820570};
  assert.equal(check({...shoulder,sh:'curry'}).path,'side');
  assert.equal(check({...shoulder,sh:'peterson'}).path,'side');
  assert.equal(check({...far,sh:'curry'}).path,'side');
}
console.log('PASS 追板落点、离手回弹、同位换人和超距保护');
