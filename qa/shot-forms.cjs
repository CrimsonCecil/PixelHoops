// node qa/shot-forms.cjs [调参.json]。与浏览器共用真实投篮、最终骨架和按键路径。
(function (root) {
  function run(PH, stage, trial, full = false) {
    const gm = PH.game, { ARCH, SF, K, G, t5: A } = gm, players = Object.values(ARCH);
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const report = { forms:0, editions:0, pairs:0, earliest:0, palm:0, face:1, guide:1, knee:0, high:{}, jumpFrames:[] };
    const subjects = [], jumps = new Set();
    for (const [id, form] of Object.entries(SF)) {
      const p = players.find(a => a.form === id);
      check(p && form.motion, id+' 动作未使用');
      if (form.family) for (const k of ['sp','jmp','dip','blk','ct','two']) {
        check(form[k] === SF[form.family][k], id+' 不应改变 '+k);
      }
      subjects.push(p.key);
    }
    report.forms = subjects.length;
    check(report.forms >= 40 && players.every(p => SF[p.form]), '全库动作覆盖');
    if (full) for (const id of PH.history.clubIds) for (const key of PH.history.eraRoster(id)) {
      const a = ARCH[key];
      check(a.form === ARCH[a.baseKey].form, key+' 赛季包继承');
      report.editions++;
    }
    const distance = (a,b) => Math.hypot(...a.map((v,i) => v-b[i]));
    function shoot(key, kind, gap, hz, override) {
      let jump, release, skill, trace = [];
      const setup = (...args) => {
        const f = stage(...args);
        if (override) f.p.arch = { ...f.p.arch, form:override };
        return f;
      };
      const r = trial(PH,setup,key,kind,hz,gap,({a,p,b,k,n,done}) => {
        if (!n) skill = a.skill;
        if (!jump && p.z > 0) jump = n+1;
        if (done === n) release = n+1;
        if (done != null || p.pose.shotGather) return;
        const ball = [b.x,b.y,b.z];
        const face = distance(ball,k.head), guide = distance(k[a.lefty?'handR':'handL'],k.head);
        check(face > .21 && guide > .165, key+' '+kind+' 持球穿头 '+[face,guide]);
        report.face = Math.min(report.face,face);
        report.guide = Math.min(report.guide,guide);
        if (kind === 'catch' && p.z>.05 && a.t-a.jT<.07 && !a.softSkill)
          report.knee = Math.max(report.knee,p.pose.lB,p.pose.rB);
        if (override) trace.push([ball,k.elR,k.handL,k.footL,k.footR]);
      });
      check(jump && release>jump && r.frames && r.max <= PH.render.BALL_R+1e-6, key+' '+kind+' 贴球/起跳');
      report.palm = Math.max(report.palm,r.max);
      return {...r, jump, release, skill, trace};
    }
    // 固定站位和防守人，换进攻人，再让同一防守人上前。
    for (const key of subjects) for (const kind of full ? ['set','catch','pullup'] : ['set']) {
      const free = shoot(key,kind,5,120), guarded = shoot(key,kind,.9,120);
      check(guarded.contest > free.contest, key+' 贴防未增加干扰');
      if (free.skill === guarded.skill) check(free.ideal === guarded.ideal && free.release === guarded.release, key+' 误改出手时钟');
      else check(kind === 'pullup' && guarded.skill === 'tmac' && guarded.ideal < free.ideal, key+' 意外更换专属');
      if (kind === 'set') jumps.add(free.jump);
      report.pairs++;
    }
    check(!full || report.knee>0 && report.knee<.8,'接投离地后仍在深蹲 '+report.knee);
    report.jumpFrames = [...jumps].sort((a,b)=>a-b);
    if (K.shotJump <= .18) check(jumps.size >= 3, '起跳时钟趋同');
    // 同体型、同一理想点。必须有实际关节或持球路径差异。
    for (const [a,b] of [['jordan','kobe'],['dirk','jokic'],['knueppel','klay'],['bird','tmac'],['std','high']]) {
      const x = shoot('knueppel','set',5,120,a), y = shoot('knueppel','set',5,120,b);
      const delta = Math.max(...x.trace.slice(0,y.trace.length).map((frame,i) =>
        Math.max(...frame.map((joint,j) => distance(joint,y.trace[i][j])))));
      check(x.ideal === y.ideal && delta>.07, a+'/'+b+' 姿态差异 '+delta);
    }
    for (const key of ['knueppel','klay']) for (const z of [1.15,1.7]) {
      const {p,d,tick} = stage(PH,key,{angle:0,gap:5,dt:1/120});
      d.off=true;
      Object.assign(p,{x:0,y:PH.render.HOOP.y-5.6,passCatchT:G.time-.12,passQuality:.92,catchDribbled:false});
      Object.assign(G.ball,{x:p.x+.2,y:p.y+.3,z});
      gm._dbg.startShot(p,{...A.zeroInp(),a1:true},'a1','set');
      const a=p.action;
      let min=z;
      for (let i=0;i<120;i++) {
        tick(false,0,{a1:a.t+1/120<a.ideal});
        if (a.released) break;
        min=Math.min(min,G.ball.z);
      }
      check(a.released && a.plant==='catch' && (z>1.5 ? min>1.63 && a.highCatch : !a.highCatch),key+' 接球高度 '+min);
      report.high[key+'@'+z]=min;
    }
    // 只有单腿后仰用抬膝，本来的后坐动作继续保留异侧抬腿。
    for (const key of ['dirk','jokic']) {
      const {p,d,tick}=stage(PH,key,{angle:0,gap:5,dt:1/120});
      d.off=true;
      gm._dbg.startShot(p,{...A.zeroInp(),a1:true},'a1','postfade1');
      const a=p.action;
      for (let i=0;i<120 && a.t<.85*a.ideal;i++) tick(false,0,{a1:true});
      const k=PH.dishRig(p), delta=k.kneeR[2]-k.kneeL[2];
      check(a.v==='postfade1' && a.jumped && !a.released && (key==='dirk' ? delta>.2 : delta<-.1),key+' 单腿后仰 '+delta);
    }
    PH.T3.stop();
    if (full) for (const key of subjects) for (const hz of [30,60,120]) {
      gm.seed(7); gm.newGame({mode:'2p',arch0:key,arch1:'gobert',target:99});
      const [p,d]=G.players;
      Object.assign(G,{phase:'live',time:20,off:0,shotClock:16,gclock:180,chk:null,replay:null,needClear:false});
      Object.assign(p,{x:0,y:7.4,z:0,face:Math.PI/2,hasBall:true,drib:.2,passCatchT:null,catchDribbled:false});
      d.off=true;
      Object.assign(G.ball,{state:'held',holder:p.id,dead:false,x:.3,y:7.7,z:.7,cT:0});
      const tick = down => gm.tick(1/hz,q=>({...A.zeroInp(),a1:q===p && down}));
      tick(true);
      const a=p.action;
      const window=Math.max(K.fkFloor,Math.min(a.ideal-a.meter.gw*a.meter.span-K.fkGap,Math.max(K.fkMin,K.fkFrac*a.ideal)));
      for(let i=1;i<Math.ceil(window*hz);i++) tick(true);
      const heldZ=G.ball.z;
      tick(false);
      check(a.jumped && p.z>0 && a.released && G.stats[0].fga===1 && heldZ>.75*p.h,key+' '+hz+' Hz 提早松手 '+heldZ);
      report.earliest++;
    }
    return report;
  }
  if (typeof module === 'object') {
    module.exports = {run};
    if (require.main === module) {
      const PH = require('./replay-record.cjs').load(null,()=>.36,true);
      if (process.argv[2]) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8')));
      console.log(run(PH,require('./spin-footwork.cjs').stage,require('./motion-release.cjs').trial,true));
    }
  } else root.ShotFormQA = {run};
})(typeof window === 'object' ? window : globalThis);
