// node qa/manager-tip-hands.cjs [--clip 录像接口的本地JSON副本]。只读，默认用实机样本构造旧版快照。
'use strict';
const assert = require('node:assert/strict');
const { start } = require('./brain-teamwork.cjs');
require('../js/managerjump.js');
const tape = require('../js/tape.js');
const { T3, game, dishRig } = PH, { G, t5:A } = game;
const fastJump = game.K.bkVz0 > 5;
// 默认档原班人马由迪亚瓦拉本人跳球。另用更高的跳球人验证他的接球过渡。
const keys = ['naw','dontedivincenzo','gordon','y1982NYK_hrichami01','mohameddiawara','y1978NYK_hsheltlo01'];
const gap = (a,b) => Math.hypot(...a.map((v,i) => v-b[i]));
const pos = b => [b.x,b.y,b.z];
const palms = p => {
  const k = dishRig(p);
  return [k.handL,k.handR];
};
function open(seed, hz, lineup = keys) {
  start(lineup, 'auto', seed);
  let n = 0;
  while (T3.T.jump.active() && ++n < 12*hz) T3.tick(1/hz, {});
  const p = T3.holder();
  assert.equal(G.phase,'live');
  assert.equal(p.id,G.ball.holder);
  assert(p.hasBall && p.gather && !p.passCatchT && !p.catchHold);
  assert(G.stats.every(s => !s.stl && !s.reb && !s.tov));
  assert(palms(p).every(h => gap(h,pos(G.ball)) <= PH.render.BALL_R + .001),'接稳帧双手仍贴球');
  return p;
}
function play(seed, hz) {
  const p = open(seed,hz,receivers), old = p.pose.passHands, hands = palms(p);
  let ran = false, off = false, jump = 0;
  for (let n = 1; n <= 2*hz; n++) {
    T3.tick(1/hz,{});
    const current = palms(p);
    assert(current.flat().every(Number.isFinite));
    if (n === 1) jump = Math.max(...current.map((h,i) => gap(h,hands[i])));
    if (n > .1 * hz || !p.hasBall || p.action) assert(!p.pose.passHands?.tip,'松手须跟随接球过渡结束');
    if (p.anim === 'run') ran = true;
    if (!p.hasBall) off = true;
    if (p.gather && p.hasBall && !p.action) continue;
    assert.notEqual(p.pose.passHands,old,'接稳时的世界坐标不得留在运球或无球姿势里');
    for (const g of p.ghosts || []) assert.notEqual(g.pose.passHands,old);
  }
  assert(ran);
  return {key:p.arch.key,off,jump};
}
async function read(row) {
  const previous = global.fetch;
  try {
    global.fetch = async (url,opts) => {
      assert.equal(opts.method,'GET');
      return {ok:true,json:async()=>row};
    };
    return (await tape.get('local')).tape;
  } finally { global.fetch = previous; }
}
async function checkLegacy(saved) {
  const original = await tape.decode(saved.data);
  const restored = await read(saved);
  let corrected = 0, ghosts = 0;
  for (let i = 0; i < original.frames.length; i++) {
    const f = original.frames[i], g = restored.frames[i];
    for (const [slot,p] of f.p.entries()) {
      const next = g.p[slot];
      if (p.pose.passHands && !next.pose.passHands) {
        assert(p.pose.passHands.secured && p.key==='mohameddiawara');
        delete p.pose.passHands;
        corrected++;
      }
      for (const [j,ghost] of (p.ghosts || []).entries()) {
        if (ghost.pose.passHands && !next.ghosts[j].pose.passHands) {
          delete ghost.pose.passHands; ghosts++;
        }
      }
    }
  }
  assert.deepEqual(restored,original,'其余手势、球路、比分和回合时间均保持');
  assert(corrected>0 && ghosts>0);
  return {corrected,ghosts};
}
const receivers = fastJump ? keys : [...keys.slice(0,5),'wemby'];
async function main() {
  // 原回合继续用自然站位检查双手。另取三档同一人接稳且录像采到接稳帧的回合。
  for (const hz of [30,60,120]) open(20,hz);
  open(22,60);
  // 原第 84 组现在优先回拨。先验证自然路线，再重放 1fadd75 被卡位后的离手输入，单独复测原接应人急转。
  const previous = T3.onJump;
  assert.equal(open(84,60,receivers).arch.key,'y1982NYK_hrichami01');
  let hz;
  const deny = (type,data) => {
    previous?.(type,data);
    if (type === 'setup') Object.assign(G.players[1], {x:2.32, y:3.95, face:Math.atan2(.55,-2.32)});
    if (type === 'tap') {
      const [vx, vy, vz] = fastJump
        ? hz === 120 ? [-3.71076272,1.86489346,1.44861339] : [-3.71210824,1.86621751,1.49872869]
        : hz === 120 ? [-3.80233674,2.09205511,.88054042] : [-3.80384928,2.09199449,.91704310];
      Object.assign(G.ball, {vx, vy, vz});
    }
  };
  T3.onJump = deny;
  const replay = rate => { hz = rate; return play(84,rate); };
  const fast = replay(120), normal = replay(60), slow = replay(30);
  for (const sample of [fast,normal,slow]) assert.equal(sample.key,'mohameddiawara');
  assert(normal.off && fast.off && normal.jump<.12 && fast.jump<.1 && slow.jump<.35,'直接运走后自然过渡到无球');
  T3.onJump = previous;
  // C1 第 20 组重抛后改由另一边接稳，保留自然回合的持球和过渡检查。
  // 再还原 14891d2 同组离手瞬间的站位和球速，独立测原接球人急转后传出。
  if (fastJump) {
    const kept = play(20,60);
    assert(kept.key === 'naw' && !kept.off && kept.jump < .2);
  }
  if (fastJump) T3.onJump = (type, data) => {
    previous?.(type,data);
    if (type !== 'tap') return;
    Object.assign(G.players[4], {x:-2.609055, y:4.929895});
    Object.assign(G.ball, {vx:3.76857749, vy:-2.16187809, vz:1.50364380});
  };
  const other = play(fastJump ? 20 : 22,60);
  T3.onJump = previous;
  assert.equal(other.key, 'y1982NYK_hrichami01');
  assert(other.off && other.key !== normal.key && other.jump < .2,'急转身不能把手从球边瞬移到体侧');
  // 先停住一段，再起步。持续合球时不能为了清理残留而提前松手。
  T3.onJump = deny;
  hz = 60;
  const p = open(84,60,receivers);
  T3.onJump = previous;
  const hold = G.players.map(() => A.zeroInp());
  for (let i=0; i<12; i++) {
    A.step(hold,1/60,null,null,true);
    assert(p.gather && palms(p).every(h => gap(h,pos(G.ball)) <= PH.render.BALL_R + .001));
  }
  hold[p.id].my=1;
  A.step(hold,1/60,null,null,true);
  assert(!p.gather && !p.pose.passHands);

  // 用录像真实读取入口，对比新版原样往返、旧版固定手位和正常传接手势。
  const fresh = await tape.encode(tape.current());
  assert.deepEqual(await read({data:fresh}),await tape.decode(fresh));
  const legacy = await tape.decode(fresh);
  const i = legacy.frames.findIndex((f,j,a) => a[j-1]?.s.phase==='tip' && f.s.phase==='live');
  assert(i>0);
  const first = legacy.frames[i], slot=first.b.holder;
  const {L,R} = first.p[slot].pose.passHands;
  const hand = {secured:true,L,R};
  first.p[slot].pose.passHands = hand;
  const run = structuredClone(first), holder = run.p[slot];
  run.t+=1/30; run.b.z=.2; holder.anim='run';
  holder.ghosts=[{pose:{passHands:hand}}];
  const pass=structuredClone(run);
  pass.b.state='pass'; pass.b.holder=-1;
  pass.p[slot].hasBall=false; pass.p[slot].ghosts=null;
  const next = structuredClone(pass);
  next.p[slot].pose.passHands = {...hand,send:'chest',follow:.12};
  legacy.frames = [legacy.frames[i-1],first,run,pass,next];
  assert.deepEqual(await checkLegacy({data:await tape.encode(legacy)}),{corrected:2,ghosts:1});
  for (const mutate of [
    t=>t.meta.camera='player', t=>t.meta.mode='t5', t=>t.frames[0].s.phase='check',
    t=>t.frames[1].p[slot].pose.passHands.intercept=true,
    t=>t.frames[2].p[slot].pose.passHands.L[0]+=1,
    t=>t.frames[2].p[slot].key='other'
  ]) {
    const copy=structuredClone(legacy);
    copy.frames[2].p[slot].ghosts=null;
    mutate(copy);
    const data=await tape.encode(copy);
    assert.deepEqual(await read({data}),await tape.decode(data),'非同一跳球人的原地旧手位，保留原录像');
  }
  const arg=process.argv.indexOf('--clip');
  if(arg>=0) console.log('原录像',await checkLegacy(JSON.parse(require('fs').readFileSync(process.argv[arg+1],'utf8'))));
  console.log('PASS 跳球接稳、运球、传出、跑位和旧录像', {fast,normal,slow,other});
}
main().catch(e=>{ console.error(e); process.exitCode=1; });
